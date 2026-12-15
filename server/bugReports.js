// Bug reports from players, plus errors the game sends by itself.
//
// Each report is saved as its own gzipped JSON file in DATA_DIR/bug-reports,
// so it is part of the daily backup. Players can only add reports; reading
// them needs the ADMIN_TOKEN secret (see server/ADMIN.md and scripts/bugs.mjs).
import fs from 'fs';
import path from 'path';
import zlib from 'zlib';
import crypto from 'crypto';
import express from 'express';
import { limit, adminGuard } from './moderation.js';

const MAX_BODY = '1500kb';
// Oldest reports are removed past either cap, so they can't fill the disk.
const MAX_FILES = 3000;
const MAX_TOTAL_BYTES = 150 * 1024 * 1024;
const STATUSES = ['new', 'seen', 'fixed', 'wontfix'];

class HttpError extends Error { constructor(status, message) { super(message); this.status = status; } }

const clip = (v, n) => (typeof v === 'string' ? v.slice(0, n) : '');

export function createBugReports({ app, dataDir, log = console }) {
  const dir = path.join(dataDir, 'bug-reports');
  fs.mkdirSync(dir, { recursive: true });
  const requireAdmin = adminGuard(HttpError);

  // id -> { id, at, kind, title, status, bytes }
  const index = new Map();
  const fileFor = (id) => path.join(dir, `${id}.json.gz`);
  const readReport = (id) => JSON.parse(zlib.gunzipSync(fs.readFileSync(fileFor(id))).toString('utf8'));
  const writeReport = (r) => {
    const gz = zlib.gzipSync(Buffer.from(JSON.stringify(r)));
    const tmp = `${fileFor(r.id)}.tmp`;
    fs.writeFileSync(tmp, gz);
    fs.renameSync(tmp, fileFor(r.id));
    return gz.length;
  };
  const summary = (r, bytes) => ({ id: r.id, at: r.at, kind: r.kind, title: r.title, status: r.status, note: r.note || '', version: r.client?.build || null, mode: r.client?.mode || null, count: r.count || 1, bytes });

  for (const f of fs.readdirSync(dir)) {
    if (!f.endsWith('.json.gz')) continue;
    const id = f.slice(0, -8);
    try { index.set(id, summary(readReport(id), fs.statSync(fileFor(id)).size)); } catch (e) { log.warn('[Bugs] Unreadable report', f); }
  }
  log.log(`[Bugs] ${index.size} report(s) on disk`);
  setTimeout(() => prune(), 0);
  setInterval(() => prune(), 24 * 60 * 60 * 1000).unref();

  // Reports older than this are deleted (the Privacy Policy promises it).
  const MAX_AGE_MS = 180 * 24 * 60 * 60 * 1000;
  const prune = () => {
    const cutoff = Date.now() - MAX_AGE_MS;
    for (const sm of [...index.values()]) {
      if (sm.at < cutoff) { index.delete(sm.id); try { fs.unlinkSync(fileFor(sm.id)); } catch (e) { /* already gone */ } }
    }
    const list = [...index.values()].sort((a, b) => a.at - b.at);
    let total = list.reduce((n, s) => n + (s.bytes || 0), 0);
    while (list.length && (list.length > MAX_FILES || total > MAX_TOTAL_BYTES)) {
      const old = list.shift();
      total -= old.bytes || 0;
      index.delete(old.id);
      try { fs.unlinkSync(fileFor(old.id)); } catch (e) { /* already gone */ }
    }
  };

  // The same automatic error from the same build is counted on one report
  // instead of saving a new one each time.
  const errorKey = (body) => crypto.createHash('sha1').update(`${body.client?.build || ''}|${clip(body.error?.message, 300)}|${clip(body.error?.stack, 600)}`).digest('hex').slice(0, 16);
  const recentErrorIds = new Map(); // key -> id

  const router = express.Router();
  router.use(limit(120, 60 * 1000));
  router.use(express.json({ limit: MAX_BODY }));

  // Sent by the "Report a bug" form.
  const manualLimit = limit(10, 60 * 60 * 1000, 'Too many reports from here. Try again in an hour');
  // Sent by the game when something breaks.
  const autoLimit = limit(30, 60 * 60 * 1000, 'Too many reports');

  router.post('/', (req, res, next) => ((req.body && req.body.kind === 'error') ? autoLimit : manualLimit)(req, res, next), (req, res) => {
    try {
      const b = req.body || {};
      const kind = b.kind === 'error' ? 'error' : 'player';
      const description = clip(b.description, 4000).trim();
      if (kind === 'player' && !description && !b.game) throw new HttpError(400, 'Please say what happened');
      const now = Date.now();

      if (kind === 'error') {
        const key = errorKey(b);
        const seenId = recentErrorIds.get(key);
        if (seenId && index.has(seenId)) {
          const r = readReport(seenId);
          r.count = (r.count || 1) + 1;
          r.lastAt = now;
          const bytes = writeReport(r);
          index.set(r.id, summary(r, bytes));
          res.json({ ok: true, id: r.id });
          return;
        }
      }

      const id = `${new Date(now).toISOString().slice(0, 10)}-${crypto.randomBytes(4).toString('hex')}`;
      const title = kind === 'error'
        ? `Error: ${clip(b.error?.message, 120) || 'unknown'}`
        : (clip(description.split('\n')[0], 120) || 'Report from the game');
      const report = {
        id,
        at: now,
        kind,
        status: 'new',
        title,
        description,
        contact: clip(b.contact, 200),
        player: b.player && typeof b.player === 'object' ? { id: clip(b.player.id, 64), name: clip(b.player.name, 64) } : null,
        client: b.client && typeof b.client === 'object' ? b.client : null,
        error: b.error && typeof b.error === 'object' ? { message: clip(b.error.message, 1000), stack: clip(b.error.stack, 6000), source: clip(b.error.source, 300) } : null,
        game: b.game && typeof b.game === 'object' ? b.game : null,
        recentErrors: Array.isArray(b.recentErrors) ? b.recentErrors.slice(-20) : [],
      };
      const bytes = writeReport(report);
      index.set(id, summary(report, bytes));
      if (kind === 'error') recentErrorIds.set(errorKey(b), id);
      if (recentErrorIds.size > 500) recentErrorIds.delete(recentErrorIds.keys().next().value);
      prune();
      log.log(`[Bugs] New ${kind} report ${id}`);
      res.json({ ok: true, id });
    } catch (e) {
      const status = e instanceof HttpError ? e.status : 500;
      if (status === 500) log.error('[Bugs] Save failed:', e);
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
  const mustExist = (id) => {
    if (!index.has(id)) throw new HttpError(404, 'No report with that id');
    return id;
  };
  // ?status=new (default: all), newest first.
  router.get('/admin', adminRoute((req) => {
    const status = String(req.query.status || '');
    const list = [...index.values()]
      .filter((s) => !status || s.status === status)
      .sort((a, b) => b.at - a.at)
      .slice(0, 500);
    return { ok: true, reports: list };
  }));
  router.get('/admin/:id', adminRoute((req) => ({ ok: true, report: readReport(mustExist(String(req.params.id))) })));
  router.post('/admin/:id', adminRoute((req) => {
    const r = readReport(mustExist(String(req.params.id)));
    if (req.body && STATUSES.includes(req.body.status)) r.status = req.body.status;
    if (req.body && typeof req.body.note === 'string') r.note = clip(req.body.note, 2000);
    const bytes = writeReport(r);
    index.set(r.id, summary(r, bytes));
    return { ok: true, report: summary(r, bytes) };
  }));

  app.use('/bugs', router);
}
