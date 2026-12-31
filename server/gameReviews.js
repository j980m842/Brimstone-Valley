// Full records of recent games against rivals, for reviewing rival play and
// finding bugs (the game sends them: src/review/gameRecorder.js).
//
// Only the 30 most recent games are kept, each as a gzipped JSON file in
// DATA_DIR/game-reviews. Players can only add records; reading them needs
// the ADMIN_TOKEN secret (scripts/reviews.mjs).
//
// Finished games against the top rivals are also kept for training them, in
// DATA_DIR/training-games: the draft, the boards and the moves, without who
// played or on what device. Games people won and games they lost each have
// their own limit, so losses never push a win out.
import fs from 'fs';
import path from 'path';
import zlib from 'zlib';
import crypto from 'crypto';
import express from 'express';
import { limit, adminGuard } from './moderation.js';
import { COMPUTER_LEVEL_BY_ID } from '../shared/dailyChallenges.js';

const MAX_BODY = '1500kb';
const KEEP = 30;
const TOP_RIVAL = 10; // Hokmash (level 10) and up
const KEEP_WINS = 2000;
const KEEP_LOSSES = 1000;
const KEEP_BYTES = 200 * 1024 * 1024; // of the 1 GB disk, for both together

class HttpError extends Error { constructor(status, message) { super(message); this.status = status; } }

const clip = (v, n) => (typeof v === 'string' ? v.slice(0, n) : null);

export function createGameReviews({ app, dataDir, log = console }) {
  const dir = path.join(dataDir, 'game-reviews');
  fs.mkdirSync(dir, { recursive: true });
  const requireAdmin = adminGuard(HttpError);

  const index = new Map(); // id -> summary
  const fileFor = (id) => path.join(dir, `${id}.json.gz`);
  const readGame = (id) => JSON.parse(zlib.gunzipSync(fs.readFileSync(fileFor(id))).toString('utf8'));
  const summary = (g, bytes) => ({
    id: g.id,
    at: g.receivedAt,
    level: g.level || null,
    mode: g.mode || null,
    map: g.map || null,
    player: g.player ? (g.player.username || g.player.name || null) : null,
    winner: g.result ? g.result.winner : null,
    left: !!(g.result && g.result.left),
    rounds: g.result ? g.result.rounds : (g.rounds || []).length,
    problems: Array.isArray(g.problems) ? g.problems.length : 0,
    build: g.build || null,
    bytes,
  });

  for (const f of fs.readdirSync(dir)) {
    if (!f.endsWith('.json.gz')) continue;
    const id = f.slice(0, -8);
    try { index.set(id, summary(readGame(id), fs.statSync(fileFor(id)).size)); } catch (e) { log.warn('[Reviews] Unreadable game', f); }
  }
  const prune = () => {
    const list = [...index.values()].sort((a, b) => b.at - a.at);
    for (const old of list.slice(KEEP)) {
      index.delete(old.id);
      try { fs.unlinkSync(fileFor(old.id)); } catch (e) { /* already gone */ }
    }
  };
  prune();
  log.log(`[Reviews] ${index.size} game(s) on disk`);

  // ---------- games for training the top rivals ----------
  const trainDir = path.join(dataDir, 'training-games');
  fs.mkdirSync(trainDir, { recursive: true });
  const training = new Map(); // id -> { id, at, level, map, won, bytes }
  const trainFile = (id) => path.join(trainDir, `${id}.json.gz`);
  const readTraining = (id) => JSON.parse(zlib.gunzipSync(fs.readFileSync(trainFile(id))).toString('utf8'));
  const trainSummary = (g, bytes) => ({ id: g.id, at: g.receivedAt, level: g.level, map: g.map, won: g.result.winner === 'player1', rounds: g.rounds.length, bytes });
  for (const f of fs.readdirSync(trainDir)) {
    if (!f.endsWith('.json.gz')) continue;
    const id = f.slice(0, -8);
    try { training.set(id, trainSummary(readTraining(id), fs.statSync(trainFile(id)).size)); } catch (e) { log.warn('[Reviews] Unreadable training game', f); }
  }
  const dropTraining = (g) => {
    training.delete(g.id);
    try { fs.unlinkSync(trainFile(g.id)); } catch (e) { /* already gone */ }
  };
  const pruneTraining = () => {
    const oldest = (won) => [...training.values()].filter((g) => g.won === won).sort((a, b) => a.at - b.at);
    const wins = oldest(true);
    const losses = oldest(false);
    while (wins.length > KEEP_WINS) dropTraining(wins.shift());
    while (losses.length > KEEP_LOSSES) dropTraining(losses.shift());
    let total = [...training.values()].reduce((sum, g) => sum + g.bytes, 0);
    while (total > KEEP_BYTES && (losses.length || wins.length)) {
      const g = losses.length ? losses.shift() : wins.shift();
      total -= g.bytes;
      dropTraining(g);
    }
  };
  // Only whole games played to the end: not left early, not picked up from a save.
  const forTraining = (g) => {
    const level = Object.hasOwn(COMPUTER_LEVEL_BY_ID, g.level || '') ? COMPUTER_LEVEL_BY_ID[g.level] : 0;
    const winner = g.result && g.result.winner;
    return level >= TOP_RIVAL && !g.resumed && !g.result?.left
      && (winner === 'player1' || winner === 'player2') && g.draft.length > 0 && g.rounds.length > 0 && g.rounds.every((r) => r && typeof r === 'object');
  };
  const keepForTraining = (g) => {
    const { player, device, problems, ...rest } = g;
    const kept = { ...rest, rounds: g.rounds.map(({ events, ai, ...round }) => round) };
    const gz = zlib.gzipSync(Buffer.from(JSON.stringify(kept)));
    const tmp = `${trainFile(g.id)}.tmp`;
    fs.writeFileSync(tmp, gz);
    fs.renameSync(tmp, trainFile(g.id));
    training.set(g.id, trainSummary(kept, gz.length));
    pruneTraining();
  };
  pruneTraining();
  log.log(`[Reviews] ${training.size} training game(s) on disk`);

  const router = express.Router();
  router.use(limit(60, 60 * 1000));
  router.use(express.json({ limit: MAX_BODY }));

  // Sent by the game when a game against a rival ends or is left.
  router.post('/', limit(40, 60 * 60 * 1000, 'Too many games from here'), (req, res) => {
    try {
      const b = req.body || {};
      if (b.v !== 1 || !Array.isArray(b.draft) || !Array.isArray(b.rounds)) throw new HttpError(400, 'Not a game record');
      const now = Date.now();
      const id = `${new Date(now).toISOString().slice(0, 16).replace(/[:T]/g, '-')}-${crypto.randomBytes(3).toString('hex')}`;
      const g = {
        ...b,
        id,
        receivedAt: now,
        level: clip(b.level, 40),
        mode: clip(b.mode, 20),
        map: clip(b.map, 40),
        build: clip(b.build, 40),
        player: b.player && typeof b.player === 'object' ? { name: clip(b.player.name, 64), username: clip(b.player.username, 64) } : null,
      };
      const gz = zlib.gzipSync(Buffer.from(JSON.stringify(g)));
      const tmp = `${fileFor(id)}.tmp`;
      fs.writeFileSync(tmp, gz);
      fs.renameSync(tmp, fileFor(id));
      index.set(id, summary(g, gz.length));
      prune();
      // The review copy is saved by now; a problem here must not lose it.
      try { if (forTraining(g)) keepForTraining(g); } catch (e) { log.error('[Reviews] Training copy failed:', e); }
      res.json({ ok: true, id });
    } catch (e) {
      const status = e instanceof HttpError ? e.status : 500;
      if (status === 500) log.error('[Reviews] Save failed:', e);
      res.status(status).json({ ok: false, error: status === 500 ? 'Server error' : e.message });
    }
  });

  // ---------- reading (ADMIN_TOKEN) ----------
  const adminRoute = (fn) => (req, res) => {
    try { requireAdmin(req); res.json(fn(req)); } catch (e) {
      const status = e.status || 500;
      res.status(status).json({ ok: false, error: status === 500 ? 'Server error' : e.message });
    }
  };
  router.get('/admin', adminRoute(() => ({ ok: true, games: [...index.values()].sort((a, b) => b.at - a.at) })));
  // Before '/admin/:id', which would take "training" for a game's id.
  router.get('/admin/training', adminRoute(() => ({ ok: true, games: [...training.values()].sort((a, b) => b.at - a.at) })));
  router.get('/admin/training/:id', adminRoute((req) => {
    const id = String(req.params.id);
    if (!training.has(id)) throw new HttpError(404, 'No game with that id');
    return { ok: true, game: readTraining(id) };
  }));
  router.get('/admin/:id', adminRoute((req) => {
    const id = String(req.params.id);
    if (!index.has(id)) throw new HttpError(404, 'No game with that id');
    return { ok: true, game: readGame(id) };
  }));

  app.use('/reviews', router);
}
