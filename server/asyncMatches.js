// Async ("play by turns") matches.
//
// A challenger creates a match and gets a short code to send as a link. The
// friend who opens the link joins as player 2. Neither player needs to stay
// connected: every ban, pick and move is sent over HTTP, the server keeps the
// match on disk, and a round is computed the moment the last move of a
// movement phase arrives. Each player then watches that round whenever they
// next open the game, and the server tells the player whose turn it is
// (live over the socket when the app is open, by push notification when not).
//
// Players are identified by a random id and secret kept on their device; no
// account is needed. Everything is stored as JSON files under DATA_DIR (a Fly
// volume in production).

import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import express from 'express';
import { makeEmptyMain, makeReserve, processMove, indexToRow, firstPriority } from '../shared/gameLogic.js';
import { cloneForWire, createStepEncoder } from '../shared/statePatch.js';
import { HEROES } from '../src/heroes.js';
import { trialHeroes, TRIAL_POOL_SIZE } from '../src/trial/trialHeroes.js';
import { createAccounts } from './accounts.js';
import { createFriends } from './friends.js';
import { draftActions, teamSize, tooFewForBans, pickMap, checkMarketTeam, teamCost, MAP_IDS } from '../shared/maps.js';
import { applyMapToNewGame } from '../shared/mapSetup.js';
import { towerBestOf, betterTowerRun, towerLevelReached, addGame, addProgress, compareProgress, mergeRivals, levelFor, totalPoints, titlesUnlocked, GAME_LIMITS } from '../shared/achievements.js';
import { challengeForDay, completes, addDaily, isDayKey, dayNumber, COUNTING_MODES, currentStreak, COMPUTER_NAMES, RIVAL_COUNT, openRivalLevel, RIVAL_LADDER_FROM, levelSinceMerge } from '../shared/dailyChallenges.js';
import { rivalsBeatenIn, unlockedMapIds, unlockedHeroNames, isHeroUnlocked, givenHeroes, withLentHeroes, currentHeroName, renameHeroes } from '../shared/heroUnlocks.js';
import { completeQuests, questState, keepOldHeroes } from '../shared/heroQuests.js';
import { buy, boughtBy, heroGold, augmentGold } from '../shared/gold.js';
import { AUGMENTS } from '../src/tower/augments.js';
import { tidyName, isBadName, BAD_NAME_MESSAGE, limit, ipOf, adminGuard } from './moderation.js';
import { TIMER_CHOICES, turnId } from '../shared/challenge.js';
import { newTimer, timeoutBurn, settleBurns, LATE_MS } from './duelClock.js';
import { rateMatch, ratePair, leaderboard, ratingOf, PAIR_LIMIT_PER_WEEK } from './ratings.js';

const DRAFT_POOL_SIZE = 30;
const KEEP_ROUNDS = 2;
const MAX_ROUNDS = 80;
const OPEN_CHALLENGE_TTL_MS = 30 * 24 * 60 * 60 * 1000;
const NAME_MAX = 20;
// Push services of Chrome/Edge/Android, Firefox, Safari/iOS and Windows.
const PUSH_HOSTS = ['fcm.googleapis.com', 'android.googleapis.com', 'updates.push.services.mozilla.com', 'web.push.apple.com', '.push.apple.com', '.notify.windows.com'];
// Open matches per player (challenges waiting to be accepted count too), so
// games don't pile up and hang.
export const MAX_OPEN_MATCHES = 5;
const capMessage = (n) => `You have ${n} open matches. Finish or give up one before starting another.`;

// Same order as the draft screen: before each pick, the other player bans.
const PICK_ORDER = [
  'player1', 'player2', 'player2', 'player1', 'player1', 'player2', 'player2',
  'player1', 'player1', 'player2', 'player2', 'player1', 'player1', 'player2'
];
export const DRAFT_ACTIONS = PICK_ORDER.flatMap((p) => [
  { type: 'ban', player: p === 'player1' ? 'player2' : 'player1' },
  { type: 'pick', player: p }
]);
// Trial by Fire (the guided first game) has no bans.
const TRIAL_ACTIONS = PICK_ORDER.map((p) => ({ type: 'pick', player: p }));
export const actionsFor = (state) => (state && state.trial ? TRIAL_ACTIONS : (state && state.mapId && (state.mapId !== 'grand' || state.noBans) ? draftActions(state.mapId, { noBans: !!state.noBans }) : DRAFT_ACTIONS));
// Map choices sent with a challenge: the maps the player has turned on, and
// their Mercenary Market team (hero names) if they have a valid one.
const HERO_NAME_SET = new Set(HEROES.map((h) => h && h.name).filter(Boolean));
const cleanMapList = (v) => (Array.isArray(v) ? [...new Set(v.filter((id) => MAP_IDS.includes(id)))] : null);
const cleanMarketTeam = (v) => (Array.isArray(v) && v.length <= 10 && v.every((n) => typeof n === 'string') && checkMarketTeam(v.map(currentHeroName), HERO_NAME_SET).ok ? v.map(currentHeroName) : null);
// The heroes a player says they have unlocked (guests' progress is only on
// their device).
const cleanHeroList = (v) => (Array.isArray(v) ? [...new Set(v.map(currentHeroName).filter((n) => HERO_NAME_SET.has(n)))] : []);
// Finished duels kept in each player's list (the newest ones).
const HISTORY_LIMIT = 20;

const isDraftableHero = (hero) => hero && hero.draftable !== false;
const sampleHeroes = (n, source = HEROES) => {
  const pool = source.filter(isDraftableHero);
  for (let i = pool.length - 1; i > 0; i -= 1) {
    const j = crypto.randomInt(i + 1);
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  return pool.slice(0, n);
};

const sideOf = (playerKey) => (playerKey === 'player1' ? 'p1' : 'p2');
const keyOf = (side) => (side === 'p1' ? 'player1' : 'player2');
const otherKey = (playerKey) => (playerKey === 'player1' ? 'player2' : 'player1');
const jsonClone = (v) => JSON.parse(JSON.stringify(cloneForWire(v)));
const newId = (bytes = 12) => crypto.randomBytes(bytes).toString('base64url');
const hashSecret = (secret) => crypto.createHash('sha256').update(String(secret)).digest('hex');
const cleanName = (name) => tidyName(name, NAME_MAX);
const checkName = (name) => { if (isBadName(name)) throw new HttpError(400, BAD_NAME_MESSAGE); return name; };

// Short, unambiguous code for links: no 0/O/1/l/I.
const CODE_ALPHABET = 'abcdefghjkmnpqrstuvwxyz23456789';
const newCode = () => Array.from({ length: 8 }, () => CODE_ALPHABET[crypto.randomInt(CODE_ALPHABET.length)]).join('');

const countPicks = (state, playerKey) => {
  const side = sideOf(playerKey);
  return [...(state[`${side}Main`] || []), ...(state[`${side}Reserve`] || [])].filter((t) => t && t.hero).length;
};

const countsTowardMainLimit = (tile) => tile && tile.hero && !tile._dead && !tile._revivedExtra && tile.hero.isMinion !== true;

const isSideAlive = (board) => (board || []).some((t) => {
  if (!t || !t.hero || t._dead) return false;
  if (typeof t.currentHealth === 'number' && t.currentHealth <= 0) return false;
  return true;
});

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

export async function createAsyncMatches({ app, io, dataDir, log = console }) {
  const matchesDir = path.join(dataDir, 'async-matches');
  const playersFile = path.join(dataDir, 'async-players.json');
  fs.mkdirSync(matchesDir, { recursive: true });

  const writeJson = (file, value) => {
    const tmp = `${file}.${process.pid}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(value));
    fs.renameSync(tmp, file);
  };
  const readJson = (file, fallback) => {
    try {
      return JSON.parse(fs.readFileSync(file, 'utf8'));
    } catch (e) {
      return fallback;
    }
  };

  // ---------- storage ----------
  const players = new Map(Object.entries(readJson(playersFile, {})));
  players.forEach((p) => { if (p && p.achievements) p.achievements = renameHeroes(p.achievements); });
  const savePlayers = () => writeJson(playersFile, Object.fromEntries(players));
  // Once per account: players from when everyone started with 14 heroes keep the
  // heroes they had. (A reset account has the mark, so it starts with 8.)
  const EIGHT_HERO_START = Date.UTC(2027, 0, 2);
  const older = [...players.values()].filter((p) => p && !p.eightStart && (p.createdAt || 0) < EIGHT_HERO_START);
  older.forEach((p) => {
    p.eightStart = true;
    if (p.achievements && p.achievements.games) p.achievements = keepOldHeroes(p.achievements);
  });
  // Once per account: 14 rivals became 13 (mergeRivals). Best scores against a
  // rival are 100 points a level, so they move with the numbers.
  let merged = 0;
  players.forEach((p) => {
    if (!p) return;
    if (p.achievements && !p.achievements.rivalSet) { p.achievements = mergeRivals(p.achievements); merged += 1; }
    for (const key of ['topAi', 'topScoreDay']) {
      const best = p[key];
      if (!best || best.rivalSet || !best.level) continue;
      const level = levelSinceMerge(best.level);
      p[key] = { ...best, level, rivalSet: RIVAL_COUNT, ...(best.total != null ? { total: best.total - 100 * (best.level - level) } : {}) };
      merged += 1;
    }
  });
  if (older.length || merged) savePlayers();
  // Rated live (Multiplayer Online) games from the last 8 days, for the weekly
  // limit on rated games between the same two players.
  const liveLogFile = path.join(dataDir, 'live-rated.json');
  const LIVE_LOG_KEEP_MS = 8 * 24 * 60 * 60 * 1000;
  let liveLog = readJson(liveLogFile, []);
  if (!Array.isArray(liveLog)) liveLog = [];
  const saveLiveLog = () => {
    const cutoff = Date.now() - LIVE_LOG_KEEP_MS;
    liveLog = liveLog.filter((g) => (g.at || 0) >= cutoff);
    writeJson(liveLogFile, liveLog);
  };

  const matches = new Map();
  const codes = new Map();
  for (const file of fs.readdirSync(matchesDir)) {
    if (!file.endsWith('.json')) continue;
    const m = readJson(path.join(matchesDir, file), null);
    if (!m || !m.id) continue;
    matches.set(m.id, m);
    if (m.code) codes.set(m.code, m.id);
  }
  log.log(`[Async] Loaded ${matches.size} matches and ${players.size} players from ${dataDir}`);

  const saveMatch = (m) => {
    m.updatedAt = Date.now();
    m.version = (m.version || 0) + 1;
    writeJson(path.join(matchesDir, `${m.id}.json`), m);
  };

  // One change at a time per match (rounds are computed asynchronously).
  const locks = new Map();
  const withMatchLock = (id, fn) => {
    const prev = locks.get(id) || Promise.resolve();
    const next = prev.then(fn, fn);
    const tail = next.catch(() => {});
    locks.set(id, tail);
    tail.then(() => { if (locks.get(id) === tail) locks.delete(id); });
    return next;
  };

  // ---------- push notifications ----------
  let webpush = null;
  let vapid = null;
  try {
    webpush = (await import('web-push')).default;
    vapid = (process.env.VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY)
      ? { publicKey: process.env.VAPID_PUBLIC_KEY, privateKey: process.env.VAPID_PRIVATE_KEY }
      : readJson(path.join(dataDir, 'vapid.json'), null);
    if (!vapid) {
      vapid = webpush.generateVAPIDKeys();
      writeJson(path.join(dataDir, 'vapid.json'), vapid);
      log.log('[Async] Generated push notification keys');
    }
  } catch (e) {
    log.warn('[Async] Push notifications disabled:', e && e.message);
    webpush = null;
  }

  const sendPush = async (playerId, payload) => {
    const player = players.get(playerId);
    if (!webpush || !vapid || !player || !Array.isArray(player.push) || player.push.length === 0) return;
    const body = JSON.stringify(payload);
    const keep = [];
    await Promise.all(player.push.map(async (entry) => {
      try {
        let subject = 'mailto:noreply@brimstone-valley.invalid';
        try { subject = new URL(entry.appUrl).origin; } catch (e) {}
        await webpush.sendNotification(entry.subscription, body, {
          TTL: 60 * 60 * 24,
          urgency: 'normal',
          topic: String(payload.tag || '').replace(/[^A-Za-z0-9_-]/g, '').slice(0, 32) || undefined,
          vapidDetails: { subject, publicKey: vapid.publicKey, privateKey: vapid.privateKey }
        });
        keep.push(entry);
      } catch (e) {
        const code = e && e.statusCode;
        if (code === 404 || code === 410) return; // expired subscription
        log.warn('[Async] Push failed', code || (e && e.message));
        keep.push(entry);
      }
    }));
    if (keep.length !== player.push.length) {
      player.push = keep;
      savePlayers();
    }
  };

  // ---------- match rules ----------
  const turnOf = (m) => {
    if (!m || m.status !== 'active' || !m.state) return null;
    const s = m.state;
    if (s.phase === 'draft') return actionsFor(s)[s.step || 0]?.player || null;
    if (s.phase === 'movement' && s.movementPhase) {
      const mover = s.movementPhase.sequence[s.movementPhase.index];
      return mover === 'p1' ? 'player1' : mover === 'p2' ? 'player2' : null;
    }
    return null;
  };

  const playerKeyFor = (m, playerId) => {
    if (m.players.player1 && m.players.player1.id === playerId) return 'player1';
    if (m.players.player2 && m.players.player2.id === playerId) return 'player2';
    return null;
  };

  const startMovementPhase = (state) => {
    const prio = (state.priorityPlayer === 'player2' || state.priorityPlayer === 'p2') ? 'p2' : 'p1';
    state.movementPhase = { sequence: prio === 'p1' ? ['p1', 'p2', 'p2', 'p1'] : ['p2', 'p1', 'p1', 'p2'], index: 0 };
    state.phase = 'movement';
  };

  const finishMatch = (m, winner, reason) => {
    m.status = 'finished';
    m.winner = winner;
    m.endReason = reason;
    m.finishedAt = Date.now();
    // Duels between two signed-in players move their ratings.
    try {
      if (rateMatch(m, { players, matches, liveLog })) savePlayers();
    } catch (e) {
      log.error('[Async] Rating failed:', e);
    }
  };

  // ---------- move timer ----------
  // The clock of the turn being waited on. It starts once both players have
  // opened the duel, and after a round once the player to move has watched it
  // (or has had plenty of time to).
  const WATCH_BASE_MS = 30 * 1000;
  const WATCH_STEP_MS = 3 * 1000;
  const syncClock = (m, now = Date.now()) => {
    const key = m.state && m.state.timer ? turnOf(m) : null;
    if (!key) { m.clock = null; return; }
    const ready = !!(m.ready && m.ready.player1 && m.ready.player2);
    const turn = turnId(m.state);
    if (!m.clock || m.clock.turn !== turn || (!ready && !m.clock.endsAt)) m.clock = { turn, player: key, since: now, endsAt: null };
    if (m.clock.endsAt || !ready) return;
    const last = (m.rounds || [])[(m.rounds || []).length - 1];
    const watched = !last || ((m.seen && m.seen[key]) || 0) >= last.number;
    if (watched || now >= m.clock.since + WATCH_BASE_MS + WATCH_STEP_MS * last.steps.length) m.clock = { ...m.clock, endsAt: now + m.state.timer.seconds * 1000 };
  };
  const clockView = (m) => {
    if (m.status !== 'active' || !m.clock) return null;
    const { turn, player, endsAt } = m.clock;
    const away = ['player1', 'player2'].find((k) => !(m.ready && m.ready[k]));
    return { turn, player, seconds: m.state.timer.seconds, left: endsAt ? Math.max(0, endsAt - Date.now()) : null, waitingFor: away || null };
  };
  const tellPlayers = (m, extra = {}) => {
    for (const p of Object.values(m.players)) if (p) io.to(`asyncp:${p.id}`).emit('asyncUpdate', { matchId: m.id, version: m.version, ...extra });
  };

  // Runs one battle round and starts the next movement phase.
  const runRound = async (m) => {
    const state = m.state;
    const number = (state.roundNumber || 0) + 1;
    const preState = jsonClone(state);
    delete preState.lastAction;
    delete preState.movementPhase;
    // Round 1 opens with the coin flip; later rounds follow movement.
    preState.phase = number === 1 ? 'battle' : 'ready';

    const result = await processMove(state, {
      type: 'startRound',
      priorityPlayer: state.priorityPlayer || 'player1',
      speedMultiplier: 1
    }, null, { returnSteps: true });

    const encoder = createStepEncoder();
    const steps = (result.steps || []).map((step, i) => encoder.encode(
      jsonClone(step && typeof step === 'object' ? { ...step, matchId: m.id, asyncRound: number } : step),
      { full: i === 0 }
    ));

    const next = jsonClone(result.state);
    next.roundNumber = number;
    m.state = next;
    m.rounds = [...(m.rounds || []), { number, preState, steps }].slice(-KEEP_ROUNDS);

    const endStep = (result.steps || []).find((s) => s && (s.type === 'gameEnd' || (s.type === 'roundComplete' && s.winner)));
    const p1Alive = isSideAlive(next.p1Main);
    const p2Alive = isSideAlive(next.p2Main);
    if (endStep && endStep.winner) {
      finishMatch(m, endStep.winner, 'battle');
    } else if (!p1Alive || !p2Alive) {
      finishMatch(m, p1Alive ? 'player1' : p2Alive ? 'player2' : 'draw', 'battle');
    } else if (number >= MAX_ROUNDS) {
      finishMatch(m, 'draw', 'rounds');
    } else {
      startMovementPhase(next);
    }
  };

  const advanceMovement = (state) => {
    const mp = state.movementPhase;
    const nextIndex = mp.index + 1;
    if (nextIndex >= mp.sequence.length) {
      state.movementPhase = null;
      state.phase = 'ready';
      state.priorityPlayer = (state.priorityPlayer === 'player1' || state.priorityPlayer === 'p1') ? 'player2' : 'player1';
      return true;
    }
    state.movementPhase = { ...mp, index: nextIndex };
    return false;
  };

  const findTile = (state, tileId) => {
    const boards = ['p1Main', 'p2Main', 'p1Reserve', 'p2Reserve'];
    for (const boardName of boards) {
      const idx = (state[boardName] || []).findIndex((t) => t && t.id === tileId);
      if (idx !== -1) return { boardName, index: idx, tile: state[boardName][idx] };
    }
    if (typeof tileId !== 'string') return null;
    const m = tileId.match(/^(player1|player2)-(main|reserve)-(\d+)$/);
    if (m) {
      const boardName = `${sideOf(m[1])}${m[2] === 'main' ? 'Main' : 'Reserve'}`;
      const index = Number(m[3]);
      if (index >= 0 && index < (state[boardName] || []).length) return { boardName, index, tile: state[boardName][index] };
    }
    const parts = tileId.split(':');
    if (parts.length === 2) {
      const map = { p1: 'p1Main', p2: 'p2Main', p1reserve: 'p1Reserve', p2reserve: 'p2Reserve' };
      const boardName = map[parts[0].toLowerCase()];
      const index = Number(parts[1]);
      if (boardName && Number.isInteger(index) && index >= 0 && index < (state[boardName] || []).length) {
        return { boardName, index, tile: state[boardName][index] };
      }
    }
    return null;
  };

  // Same rules as a live match: swap two of your own tiles, or pass by
  // "moving" a tile onto itself. Blocked moves (Shackle, too many heroes on
  // the board) use up the move.
  const applyMovementMove = (state, side, sourceId, targetId) => {
    const src = findTile(state, sourceId);
    const dst = findTile(state, targetId);
    if (!src || !dst) throw new HttpError(400, 'Unknown tile');
    if (!src.boardName.startsWith(side) || !dst.boardName.startsWith(side)) throw new HttpError(400, 'You can only move your own heroes');

    const shackled = (t) => t && Array.isArray(t.effects) && t.effects.some((e) => e && e.preventMovement);
    let blocked = shackled(src.tile) || shackled(dst.tile);
    if (!blocked && src.boardName.includes('Reserve') && dst.boardName.includes('Main')) {
      const mainAlive = (state[`${side}Main`] || []).filter(countsTowardMainLimit).length;
      if (!countsTowardMainLimit(dst.tile) && mainAlive >= 5) blocked = true;
    }
    if (!blocked && !(src.boardName === dst.boardName && src.index === dst.index)) {
      const a = state[src.boardName];
      const b = state[dst.boardName];
      const srcTileState = src.tile && src.tile._tileState ? src.tile._tileState : null;
      const srcMine = src.tile && src.tile._mine ? { ...src.tile._mine } : null;
      const dstTileState = dst.tile && dst.tile._tileState ? dst.tile._tileState : null;
      const dstMine = dst.tile && dst.tile._mine ? { ...dst.tile._mine } : null;
      const tmp = a[src.index];
      a[src.index] = b[dst.index];
      b[dst.index] = tmp;
      if (a[src.index]) { a[src.index]._tileState = srcTileState; a[src.index]._mine = srcMine; }
      if (b[dst.index]) { b[dst.index]._tileState = dstTileState; b[dst.index]._mine = dstMine; }
      [a[src.index], b[dst.index]].forEach((t) => { if (t && t.hero) t.hero._movedThisMovementPhase = true; });
    }
    return advanceMovement(state);
  };

  const startBattle = async (m) => {
    m.state.phase = 'battle';
    // Flipped when the draft started; duels begun before that flip now.
    if (!(m.state.priorityDecided && m.state.priorityPlayer)) m.state.priorityPlayer = crypto.randomInt(2) === 0 ? 'player1' : 'player2';
    await runRound(m);
  };

  const applyDraftAction = (m, playerKey, action) => {
    const state = m.state;
    const current = actionsFor(state)[state.step || 0];
    if (!current || current.player !== playerKey) throw new HttpError(409, 'Not your turn');
    const heroName = String(action.heroName || '');
    const market = state.marketTeams && Array.isArray(state.marketTeams[playerKey]);
    const pool = market ? state.marketTeams[playerKey] : (state.availableHeroes || []);
    const poolHero = pool.find((h) => h && h.name === heroName);
    if (!poolHero) throw new HttpError(400, 'That hero is not available');
    const size = teamSize(state.mapId || 'grand');

    if (action.type === 'banHero') {
      if (current.type !== 'ban') throw new HttpError(409, 'It is time to pick, not ban');
      state.availableHeroes = state.availableHeroes.filter((h) => h.name !== heroName);
      state.bans = [...(state.bans || []), poolHero];
      state.step = (state.step || 0) + 1;
      return;
    }

    if (current.type !== 'pick') throw new HttpError(409, 'It is time to ban, not pick');
    const side = sideOf(playerKey);
    const tileType = action.tileType === 'reserve' ? 'reserve' : 'main';
    const tileIndex = Number(action.tileIndex);
    const board = state[`${side}${tileType === 'main' ? 'Main' : 'Reserve'}`];
    if (!Number.isInteger(tileIndex) || tileIndex < 0 || tileIndex >= board.length) throw new HttpError(400, 'Bad tile');
    if (board[tileIndex].hero) throw new HttpError(400, 'That tile is taken');
    const filled = board.filter((t) => t.hero).length;
    if (tileType === 'main' && filled >= size.main) throw new HttpError(400, 'Your board is full');
    if (tileType === 'reserve' && filled >= size.reserve) throw new HttpError(400, 'Your reserve is full');

    const hero = JSON.parse(JSON.stringify(poolHero));
    delete hero._startingRow;
    if (hero.fixedPositional) {
      if (tileType === 'reserve') hero._startingRow = 'reserve';
      else {
        const row = indexToRow(tileIndex, side);
        hero._startingRow = row === 0 ? 'front' : row === 1 ? 'middle' : 'back';
      }
    }
    board[tileIndex] = { ...board[tileIndex], hero };
    if (market) {
      const i = state.marketTeams[playerKey].findIndex((h) => h && h.name === heroName);
      state.marketTeams[playerKey] = state.marketTeams[playerKey].filter((_, k) => k !== i);
    } else {
      state.availableHeroes = state.availableHeroes.filter((h) => h.name !== heroName);
    }
    state.step = (state.step || 0) + 1;
  };

  const draftDone = (state) => (state.step || 0) >= actionsFor(state).length
    || (countPicks(state, 'player1') >= teamSize(state.mapId || 'grand').total && countPicks(state, 'player2') >= teamSize(state.mapId || 'grand').total);

  // ---------- views ----------
  const summaryFor = (m, playerKey) => {
    const opp = m.players[otherKey(playerKey)];
    const last = (m.rounds || [])[m.rounds.length - 1];
    const seen = (m.seen && m.seen[playerKey]) || 0;
    return {
      id: m.id,
      code: m.code,
      status: m.status,
      mySide: playerKey,
      opponentName: opp ? opp.name : null,
      trial: !!m.trial,
      timer: m.timer || 0,
      noTimerAsk: m.status === 'open' && m.noTimerAsk && m.noTimerAsk.status === 'waiting' ? m.noTimerAsk.name : null,
      mapId: m.state ? (m.state.mapId || null) : null,
      yourTurn: turnOf(m) === playerKey,
      phase: m.state ? m.state.phase : null,
      roundNumber: m.state ? (m.state.roundNumber || 0) : 0,
      unseenRound: !!(last && last.number > seen),
      winner: m.winner || null,
      endReason: m.endReason || null,
      ratingChange: m.rating && m.rating[playerKey] ? m.rating[playerKey].change : null,
      newRating: m.rating && m.rating[playerKey] ? m.rating[playerKey].after : null,
      unrated: m.status === 'finished' ? (m.unrated || null) : null,
      updatedAt: m.updatedAt,
      createdAt: m.createdAt,
      version: m.version
    };
  };

  const viewFor = (m, playerKey) => {
    const seen = (m.seen && m.seen[playerKey]) || 0;
    const unseen = (m.rounds || []).filter((r) => r.number > seen);
    return {
      ...summaryFor(m, playerKey),
      players: {
        player1: m.players.player1 ? m.players.player1.name : null,
        player2: m.players.player2 ? m.players.player2.name : null
      },
      turn: turnOf(m),
      clock: clockView(m),
      seenRound: seen,
      state: m.state && m.state.marketTeams
        ? { ...m.state, marketTeams: { ...m.state.marketTeams, [otherKey(playerKey)]: [] } }
        : m.state,
      // Only the newest unwatched round is replayed; an older one was
      // necessarily followed by this player's own moves.
      round: unseen.length ? unseen[unseen.length - 1] : null
    };
  };

  const notifyPlayers = (m, actorKey, pushFor = null) => {
    for (const key of ['player1', 'player2']) {
      const p = m.players[key];
      if (!p) continue;
      io.to(`asyncp:${p.id}`).emit('asyncUpdate', { matchId: m.id, version: m.version });
    }
    const turnKey = turnOf(m);
    const targets = new Set();
    if (pushFor) pushFor.forEach((k) => targets.add(k));
    else if (turnKey && turnKey !== actorKey) targets.add(turnKey);
    for (const key of targets) {
      const p = m.players[key];
      if (!p) continue;
      const opp = m.players[otherKey(key)];
      const oppName = opp ? opp.name : 'Your opponent';
      let body;
      if (m.status === 'finished') {
        body = m.winner === key ? `You defeated ${oppName}!`
          : m.winner === 'draw' ? `Your duel with ${oppName} ended in a draw.`
            : m.endReason === 'resign' ? `${oppName} gave up the duel.` : `${oppName} won the duel.`;
        if (m.endReason === 'resign' && m.winner === key) body = `${oppName} surrendered. You win!`;
        if (m.endReason === 'timeout') body = m.winner === key ? `${oppName} ran out of time. You win!` : `You ran out of time. ${oppName} won the duel.`;
        const r = m.rating && m.rating[key];
        if (r) body += ` Rating ${r.after} (${r.change >= 0 ? '+' : ''}${r.change}).`;
      } else if (m.state.phase === 'draft') {
        const a = actionsFor(m.state)[m.state.step || 0];
        body = `${oppName} is waiting on your ${a && a.type === 'ban' ? 'ban' : 'pick'}.`;
      } else if (m.state.phase === 'movement') {
        const last = (m.rounds || [])[m.rounds.length - 1];
        const seen = (m.seen && m.seen[key]) || 0;
        body = last && last.number > seen
          ? `Round ${last.number} has been fought. Watch it and make your move.`
          : `${oppName} moved. Your turn.`;
      } else {
        body = `Your duel with ${oppName} has an update.`;
      }
      const url = p.appUrl ? `${p.appUrl}${p.appUrl.includes('?') ? '&' : '?'}match=${encodeURIComponent(m.id)}` : null;
      sendPush(p.id, { title: 'Brimstone Valley', body, tag: m.id, url }).catch(() => {});
    }
  };

  const openCountFor = (playerId) => {
    let n = 0;
    for (const m of matches.values()) {
      if ((m.status === 'open' || m.status === 'active') && playerKeyFor(m, playerId)) n += 1;
    }
    return n;
  };

  // ---------- HTTP ----------
  const router = express.Router();
  // Any one address: at most 10 requests a second on average.
  router.use(limit(600, 60 * 1000));
  router.use(express.json({ limit: '32kb' }));
  // Per-player limits (the token's player id; falls back to the address).
  const byPlayer = (req) => String(req.headers.authorization || '').slice(7).split('.')[0] || ipOf(req);

  // A guest device holds the player's own secret; each device signed in to
  // an account holds a session secret of its own.
  const playerForToken = (token) => {
    const [id, secret] = String(token || '').split('.');
    const player = id ? players.get(id) : null;
    if (!player || !secret || player.blocked) return null;
    const h = hashSecret(secret);
    return (player.secretHash === h || (player.sessions || []).includes(h)) ? player : null;
  };

  const authPlayer = (req) => {
    const header = String(req.headers.authorization || '');
    const token = header.startsWith('Bearer ') ? header.slice(7) : '';
    const player = playerForToken(token);
    if (!player) {
      const p = players.get(token.split('.')[0] || '');
      if (p && p.blocked) throw new HttpError(403, 'This player has been blocked');
      throw new HttpError(401, 'Unknown player');
    }
    return player;
  };

  const handler = (fn) => async (req, res) => {
    try {
      const out = await fn(req, res);
      res.json(out ?? { ok: true });
    } catch (e) {
      const status = e instanceof HttpError ? e.status : 500;
      if (status === 500) log.error('[Async] Error:', e);
      res.status(status).json({ ok: false, error: status === 500 ? 'Server error' : e.message });
    }
  };

  const getMatchFor = (req, player) => {
    const m = matches.get(String(req.params.id || ''));
    if (!m) throw new HttpError(404, 'Match not found');
    const key = playerKeyFor(m, player.id);
    if (!key) throw new HttpError(403, 'Not your match');
    return { m, key };
  };

  const rememberAppUrl = (player, appUrl) => {
    if (typeof appUrl !== 'string') return false;
    try {
      const u = new URL(appUrl);
      if (u.protocol !== 'https:' && u.hostname !== 'localhost' && u.hostname !== '127.0.0.1') return false;
      const clean = `${u.origin}${u.pathname}`;
      if (player.appUrl === clean) return false;
      player.appUrl = clean;
      return true;
    } catch (e) {
      return false;
    }
  };

  router.post('/players', limit(20, 60 * 60 * 1000, 'Too many new players from here. Try again in an hour'), handler((req) => {
    const name = cleanName(req.body && req.body.name);
    if (!name) throw new HttpError(400, 'Choose a name');
    checkName(name);
    const id = newId(9);
    const secret = newId(18);
    const player = { id, secretHash: hashSecret(secret), name, createdAt: Date.now(), push: [], eightStart: true };
    rememberAppUrl(player, req.body && req.body.appUrl);
    players.set(id, player);
    savePlayers();
    return { ok: true, id, secret, name };
  }));

  router.get('/me', handler((req) => {
    const p = authPlayer(req);
    return { ok: true, id: p.id, name: p.name, username: p.username || null, rating: p.username ? ratingOf(p) : null, ratedGames: p.ratedGames || 0, pushCount: (p.push || []).length, experience: p.experience || null };
  }));

  const nameChanges = limit(10, 60 * 60 * 1000, 'Too many name changes. Try again in an hour', byPlayer);
  router.post('/me', (req, res, next) => (req.body && req.body.name ? nameChanges(req, res, next) : next()), handler((req) => {
    const p = authPlayer(req);
    const name = cleanName(req.body && req.body.name);
    let changed = rememberAppUrl(p, req.body && req.body.appUrl);
    if (name && name !== p.name) {
      checkName(name);
      p.name = name;
      changed = true;
      for (const m of matches.values()) {
        const key = playerKeyFor(m, p.id);
        if (key) m.players[key].name = name;
      }
    }
    const experience = req.body && req.body.experience;
    if ((experience === 'new' || experience === 'experienced') && experience !== p.experience) {
      p.experience = experience;
      changed = true;
    }
    if (changed) savePlayers();
    return { ok: true, id: p.id, name: p.name, experience: p.experience || null };
  }));

  // ---------- achievements (accounts only) ----------
  const HERO_NAMES = new Set(HEROES.map((h) => h && h.name).filter(Boolean));
  const DRAFTABLE_NAMES = HEROES.filter((h) => h && h.name && h.draftable !== false).map((h) => h.name);
  // A player's day can be a day either side of the server's (time zones).
  const dayIsCurrent = (key) => {
    if (!isDayKey(key)) return false;
    const now = new Date();
    const today = Math.round(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()) / 86400000);
    return Math.abs(dayNumber(key) - today) <= 1;
  };
  const RECENT_GAMES_KEPT = 300; // game ids remembered so a game counts once
  const needAccount = (p) => {
    if (!p.username) throw new HttpError(403, 'Make an account to save achievements');
  };
  // The skeleton key (testers): p.unlockAll means the account has entered the
  // key; p.skeletonOpen is the setting itself, locked unless turned on.
  const keyOpen = (p) => !!(p.unlockAll && p.skeletonOpen);
  const achievementView = (p) => {
    const progress = p.achievements || {};
    const level = levelFor(totalPoints(progress));
    // createdAt: accounts made from the rival ladder's start climb it (src/ai/rivalLadder.js).
    return { progress, level, titles: titlesUnlocked(level.level), title: p.title || null, createdAt: p.createdAt || null, unlockAll: keyOpen(p), hasKey: !!p.unlockAll };
  };
  // The heroes a player can bring to a duel: the ones their account has
  // unlocked and the ones their device says they have.
  const heroesOf = (p) => {
    const progress = (p && p.achievements) || {};
    return unlockedHeroNames({ level: levelFor(totalPoints(progress)).level, rivals: rivalsBeatenIn(progress), all: !!(p && keyOpen(p)), quests: questState(progress), given: givenHeroes(progress) });
  };
  const duelHeroes = (p, sent) => {
    const have = heroesOf(p);
    const said = new Set(sent || []);
    return HEROES.filter((h) => isDraftableHero(h) && h.name && (isHeroUnlocked(h.name, have) || said.has(h.name)));
  };
  const achievementLimit = limit(120, 60 * 60 * 1000, 'Too many updates. Try again later', byPlayer);

  // Entering the key gives an account the skeleton key and unlocks it. Only the
  // key's SHA-256 is kept here (this code is public).
  const UNLOCK_ALL_KEY_SHA256 = 'b504543539b7c17674d61839c801a5b28254eb251bd8d269b03b6cbfc743448b';
  const unlockKeyLimit = limit(8, 60 * 60 * 1000, 'Too many tries. Try again later', byPlayer);
  router.post('/achievements/unlock-all', unlockKeyLimit, handler((req) => {
    const p = authPlayer(req);
    needAccount(p);
    const key = String((req.body && req.body.key) || '').trim().slice(0, 200);
    const hash = crypto.createHash('sha256').update(key).digest();
    const want = Buffer.from(UNLOCK_ALL_KEY_SHA256, 'hex');
    if (!key || !crypto.timingSafeEqual(hash, want)) throw new HttpError(403, 'That key is not right');
    p.unlockAll = true;
    p.skeletonOpen = true;
    savePlayers();
    return { ok: true, ...achievementView(p) };
  }));

  // Locks or unlocks the skeleton key: { open }. Locking always works.
  router.post('/achievements/skeleton-key', achievementLimit, handler((req) => {
    const p = authPlayer(req);
    needAccount(p);
    const open = !!(req.body && req.body.open === true);
    if (open && !p.unlockAll) throw new HttpError(403, 'Enter the key first');
    if (open) p.skeletonOpen = true; else delete p.skeletonOpen;
    savePlayers();
    return { ok: true, ...achievementView(p) };
  }));

  router.get('/achievements', handler((req) => {
    const p = authPlayer(req);
    needAccount(p);
    return { ok: true, ...achievementView(p) };
  }));

  // One finished game: { game: gameSummary }. Counted once per game id.
  router.post('/achievements/game', achievementLimit, handler((req) => {
    const p = authPlayer(req);
    needAccount(p);
    const game = (req.body && req.body.game) || {};
    const gameId = String(game.gameId || '').slice(0, 80);
    if (!/^[A-Za-z0-9:_-]{8,80}$/.test(gameId)) throw new HttpError(400, 'Bad game');
    const before = p.achievements || {};
    const recent = Array.isArray(p.achievementGames) ? p.achievementGames : [];
    if (recent.includes(gameId)) {
      return { ok: true, duplicate: true, ...compareProgress(before, before), ...achievementView(p) };
    }
    const clean = {
      won: !!game.won,
      score: game.score,
      damage: game.damage,
      slain: game.slain,
      bestCast: game.bestCast,
      rounds: game.rounds,
      lost: game.lost,
      tieFlips: game.tieFlips,
      mapId: typeof game.mapId === 'string' ? game.mapId.slice(0, 20) : null,
      marketCost: game.marketCost,
      scoreParts: game.scoreParts && typeof game.scoreParts === 'object' ? { heroes: Number(game.scoreParts.heroes) || 0 } : null,
      mode: COUNTING_MODES.includes(game.mode) ? game.mode : null,
      ...(typeof game.challenge === 'boolean' ? { challenge: game.challenge } : {}),
      // rival: the level by today's numbers. Without it the app is from when there were 14 (levelSinceMerge).
      cpuLevel: game.mode === 'cpu' ? Math.max(0, Math.min(RIVAL_COUNT, game.rival != null ? Math.floor(Number(game.rival) || 0) : levelSinceMerge(Math.floor(Number(game.cpuLevel) || 0)))) : null,
      heroes: (Array.isArray(game.heroes) ? game.heroes : []).map(currentHeroName).filter((n) => HERO_NAMES.has(n)),
    };
    // Hero quests the player was offered before this game.
    let after = completeQuests(before, addGame(before, clean), clean, HEROES);
    // Today's daily challenge (the day the player played it).
    let daily = null;
    const day = typeof game.day === 'string' ? game.day : null;
    if (day && dayIsCurrent(day)) {
      // Rivals in the challenge go no higher than the player has open (as it stood before this game).
      const ladder = typeof p.createdAt === 'number' && p.createdAt >= RIVAL_LADDER_FROM;
      const maxRival = openRivalLevel(rivalsBeatenIn(before), ladder);
      // The skeleton key doesn't change the challenge (src/daily/dailyClient.js does the same).
      const maps = [...unlockedMapIds({ level: levelFor(totalPoints(before)).level, heroes: heroesOf({ achievements: before }).size, kept: before.keptMaps })];
      const challenge = challengeForDay(day, DRAFTABLE_NAMES, { maxRival, maps });
      const milestone = compareProgress(before, after).changes.some((c) => c.reached.length > 0);
      const done = completes(challenge, { ...clean, milestone });
      const wasDone = !!(after.daily && after.daily.last === day);
      if (done) after = addDaily(after, day);
      daily = { day, text: challenge.text, done: done || wasDone, justDone: done && !wasDone, streak: (after.daily && after.daily.streak) || 0, best: (after.daily && after.daily.best) || 0 };
    }
    p.achievements = after;
    p.achievementGames = [...recent, gameId].slice(-RECENT_GAMES_KEPT);
    // Top score vs the computer: (game score - 100) + 100 x the computer's
    // level, wins only. A player's best game ever is kept.
    if (clean.mode === 'cpu' && clean.won && clean.cpuLevel >= 1
      && clean.score != null && Number.isFinite(Number(clean.score))) {
      const score = Math.max(0, Math.min(GAME_LIMITS.score, Math.floor(Number(clean.score))));
      const total = aiScoreOf(score, clean.cpuLevel);
      if (!p.topAi || total > p.topAi.total) {
        p.topAi = { total, score, level: clean.cpuLevel, rivalSet: RIVAL_COUNT, at: Date.now() };
      }
    }
    savePlayers();
    return { ok: true, daily, ...compareProgress(before, after), ...achievementView(p) };
  }));

  // Story progress: { towerLevel, towerBosses, trial, story: { arc: { nodes, done } } }.
  router.post('/achievements/progress', achievementLimit, handler((req) => {
    const p = authPlayer(req);
    needAccount(p);
    const before = p.achievements || {};
    const after = addProgress(before, (req.body && req.body.progress) || {});
    p.achievements = after;
    savePlayers();
    return { ok: true, ...compareProgress(before, after), ...achievementView(p) };
  }));

  // Buy something with gold, for good: { hero: name } or { augment: id }. Asking
  // again for something already owned changes nothing and costs nothing.
  router.post('/achievements/buy', achievementLimit, handler((req) => {
    const p = authPlayer(req);
    needAccount(p);
    const { hero, augment } = req.body || {};
    const progress = p.achievements || {};
    let kind; let id; let price; let owned;
    if (typeof hero === 'string' && DRAFTABLE_NAMES.includes(hero)) {
      kind = 'heroes'; id = hero; price = heroGold(hero); owned = isHeroUnlocked(hero, heroesOf(p));
    } else if (typeof augment === 'string' && Object.hasOwn(AUGMENTS, augment) && !AUGMENTS[augment].bossExclusive) {
      kind = 'augments'; id = augment; price = augmentGold(AUGMENTS[augment]);
      owned = !price || keyOpen(p) || boughtBy(progress, 'augments').includes(augment);
    } else throw new HttpError(400, 'That is not for sale');
    if (!owned) {
      const r = buy(progress, kind, id, price);
      if (r.error) throw new HttpError(400, r.error);
      p.achievements = r.progress;
      savePlayers();
    }
    return { ok: true, ...achievementView(p) };
  }));

  // Choose a title you've unlocked (or none).
  router.post('/achievements/title', handler((req) => {
    const p = authPlayer(req);
    needAccount(p);
    const want = req.body && req.body.title ? String(req.body.title) : null;
    const view = achievementView(p);
    if (want && !view.titles.includes(want)) throw new HttpError(400, 'That title is still locked');
    p.title = want;
    savePlayers();
    return { ok: true, ...achievementView(p) };
  }));

  // Top players, and where the asking player stands.
  router.get('/leaderboard', handler((req) => {
    let me = null;
    if (req.headers.authorization) {
      try { me = authPlayer(req); } catch (e) { me = null; }
    }
    const ranked = leaderboard(players);
    const row = (p, i) => ({
      rank: i + 1,
      name: p.name,
      rating: ratingOf(p),
      wins: p.wins || 0,
      losses: p.losses || 0,
      draws: p.draws || 0,
      me: !!(me && me.id === p.id),
    });
    const myIndex = me ? ranked.findIndex((p) => p.id === me.id) : -1;
    return {
      ok: true,
      top: ranked.slice(0, 50).map(row),
      total: ranked.length,
      me: me ? {
        signedIn: !!me.username,
        ranked: myIndex >= 0,
        ...(myIndex >= 0 ? row(ranked[myIndex], myIndex) : { rating: me.username ? ratingOf(me) : null }),
      } : null,
      pairLimit: PAIR_LIMIT_PER_WEEK,
      ...boardsFor(req, me),
    };
  }));

  // Daily challenge streaks (longest ever) and top scores vs the computer.
  // `day` is the asking player's own date (for current streaks).
  const BOARD_SIZE = 50;
  const aiScoreOf = (score, level) => (score - 100) + 100 * level;
  const boardsFor = (req, me) => {
    const asked = req.query && typeof req.query.day === 'string' ? req.query.day : null;
    const now = new Date();
    const serverDay = `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, '0')}-${String(now.getUTCDate()).padStart(2, '0')}`;
    const day = asked && dayIsCurrent(asked) ? asked : serverDay;
    const accounts = [...players.values()].filter((p) => p.username);

    const streakers = accounts
      .filter((p) => p.achievements && p.achievements.daily && (p.achievements.daily.best || 0) > 0)
      .map((p) => ({ p, best: p.achievements.daily.best || 0, current: currentStreak(p.achievements, day) }))
      .sort((x, y) => y.best - x.best || y.current - x.current || String(x.p.name).localeCompare(String(y.p.name)));
    const streakRow = (e, i) => ({ rank: i + 1, name: e.p.name, best: e.best, current: e.current, me: !!(me && me.id === e.p.id) });

    // Wins kept by the short-lived daily board (Dec 2026) count too.
    const bestAi = (p) => {
      if (p.topAi) return p.topAi;
      const d = p.topScoreDay;
      return d && d.won && d.level >= 1 ? { total: aiScoreOf(d.score, d.level), score: d.score, level: d.level, at: d.at } : null;
    };
    const scorers = accounts
      .map((p) => ({ p, best: bestAi(p) }))
      .filter((e) => e.best)
      .sort((x, y) => y.best.total - x.best.total || (x.best.at || 0) - (y.best.at || 0));
    const scoreRow = (e, i) => ({
      rank: i + 1,
      name: e.p.name,
      total: e.best.total,
      score: e.best.score,
      level: e.best.level,
      foe: COMPUTER_NAMES[e.best.level] || null,
      me: !!(me && me.id === e.p.id),
    });

    // Tower high scores: most levels cleared, that run's total score breaks ties.
    const climbers = accounts
      .map((p) => ({ p, best: towerBestOf(p.achievements) }))
      .filter((e) => e.best)
      .sort((x, y) => (betterTowerRun(x.best, y.best) ? -1 : betterTowerRun(y.best, x.best) ? 1 : String(x.p.name).localeCompare(String(y.p.name))));
    const towerRow = (e, i) => ({
      rank: i + 1, name: e.p.name, cleared: e.best.cleared, level: towerLevelReached(e.best.cleared), score: e.best.score, me: !!(me && me.id === e.p.id),
    });
    const myTower = me ? climbers.findIndex((e) => e.p.id === me.id) : -1;

    const myStreak = me ? streakers.findIndex((e) => e.p.id === me.id) : -1;
    const myScore = me ? scorers.findIndex((e) => e.p.id === me.id) : -1;
    return {
      streaks: {
        top: streakers.slice(0, BOARD_SIZE).map(streakRow),
        total: streakers.length,
        me: myStreak >= 0 ? streakRow(streakers[myStreak], myStreak) : null,
      },
      tower: {
        top: climbers.slice(0, BOARD_SIZE).map(towerRow),
        total: climbers.length,
        me: myTower >= 0 ? towerRow(climbers[myTower], myTower) : null,
      },
      aiScores: {
        top: scorers.slice(0, BOARD_SIZE).map(scoreRow),
        total: scorers.length,
        me: myScore >= 0 ? scoreRow(scorers[myScore], myScore) : null,
      },
    };
  };

  router.get('/push-key', handler(() => ({ ok: true, publicKey: vapid ? vapid.publicKey : null })));

  router.post('/push', handler((req) => {
    const p = authPlayer(req);
    const sub = req.body && req.body.subscription;
    if (!sub || typeof sub.endpoint !== 'string' || !sub.keys) throw new HttpError(400, 'Bad subscription');
    // Only the browsers' own push services: the server sends to this
    // address, so it mustn't be one a player made up.
    let pushHost = '';
    try { const u = new URL(sub.endpoint); if (u.protocol === 'https:') pushHost = u.hostname; } catch (e) { /* bad url */ }
    if (!PUSH_HOSTS.some((h) => pushHost === h || (h.startsWith('.') && pushHost.endsWith(h)))) throw new HttpError(400, 'Bad subscription');
    if (typeof sub.keys.p256dh !== 'string' || typeof sub.keys.auth !== 'string' || sub.keys.p256dh.length > 200 || sub.keys.auth.length > 100) throw new HttpError(400, 'Bad subscription');
    rememberAppUrl(p, req.body.appUrl);
    p.push = (p.push || []).filter((e) => e.subscription.endpoint !== sub.endpoint);
    p.push.push({ subscription: { endpoint: sub.endpoint, keys: { p256dh: sub.keys.p256dh, auth: sub.keys.auth } }, appUrl: p.appUrl || null, at: Date.now() });
    p.push = p.push.slice(-5);
    savePlayers();
    return { ok: true };
  }));

  router.post('/push/test', limit(5, 60 * 60 * 1000, 'Too many test alerts. Try again later', byPlayer), handler(async (req) => {
    const p = authPlayer(req);
    await sendPush(p.id, { title: 'Brimstone Valley', body: 'Turn alerts are on. You will hear from us when it is your move.', tag: 'test', url: p.appUrl || null });
    return { ok: true, sent: (p.push || []).length };
  }));

  router.post('/challenges', limit(30, 60 * 60 * 1000, 'Too many challenges. Try again in an hour', byPlayer), handler((req) => {
    const p = authPlayer(req);
    // The app also counts games against the computer saved on the device.
    const localOpen = Math.max(0, Math.min(MAX_OPEN_MATCHES, Number(req.body && req.body.localOpen) || 0));
    if (openCountFor(p.id) + localOpen >= MAX_OPEN_MATCHES) throw new HttpError(409, capMessage(MAX_OPEN_MATCHES));
    const id = newId(9);
    let code = newCode();
    while (codes.has(code)) code = newCode();
    const m = {
      id,
      code,
      createdAt: Date.now(),
      status: 'open',
      players: { player1: { id: p.id, name: p.name }, player2: null },
      state: null,
      rounds: [],
      seen: { player1: 0, player2: 0 },
      winner: null,
      trial: !!(req.body && req.body.trial),
      timer: !(req.body && req.body.trial) && TIMER_CHOICES.includes(req.body && req.body.timer) ? req.body.timer : 0,
      mapPrefs: { maps: cleanMapList(req.body && req.body.maps), marketTeam: cleanMarketTeam(req.body && req.body.marketTeam), heroes: cleanHeroList(req.body && req.body.heroes) }
    };
    matches.set(id, m);
    codes.set(code, id);
    saveMatch(m);
    return { ok: true, match: viewFor(m, 'player1') };
  }));

  const codeTries = limit(60, 10 * 60 * 1000, 'Too many tries. Wait a few minutes and try again');
  router.get('/challenges/:code', codeTries, handler((req) => {
    const id = codes.get(String(req.params.code || '').toLowerCase());
    const m = id ? matches.get(id) : null;
    if (!m) throw new HttpError(404, 'This challenge link is not valid');
    let me = null;
    if (req.headers.authorization) { try { me = authPlayer(req); } catch (e) { me = null; } }
    const ask = m.noTimerAsk;
    return {
      ok: true,
      challenger: m.players.player1 ? m.players.player1.name : null,
      trial: !!m.trial,
      timer: m.timer || 0,
      // This player's own request for no timer: 'waiting' or 'refused'.
      noTimerAsk: me && ask && ask.id === me.id ? ask.status : null,
      joined: !!(me && playerKeyFor(m, me.id) === 'player2'),
      status: m.status,
      matchId: m.id
    };
  }));

  // The friend joins: the draft is set up. `prefs2`: their heroes and Market team.
  const startDuel = (m, p, prefs2) => {
    m.players.player2 = { id: p.id, name: p.name };
    m.status = 'active';
    m.acceptedAt = Date.now();
    // Both draft from the heroes they both have, with some lent to fill a bigger map.
    const [theirs, mine] = [duelHeroes(players.get(m.players.player1.id), cleanHeroList((m.mapPrefs || {}).heroes)), duelHeroes(p, cleanHeroList(prefs2.heroes))];
    const cast = theirs.filter((h) => mine.includes(h));
    m.state = {
      phase: 'draft',
      step: 0,
      roundNumber: 0,
      p1Main: makeEmptyMain('player1'),
      p1Reserve: makeReserve('player1'),
      p2Main: makeEmptyMain('player2'),
      p2Reserve: makeReserve('player2'),
      availableHeroes: jsonClone(m.trial ? sampleHeroes(TRIAL_POOL_SIZE, trialHeroes()) : []),
      bans: [],
      ...firstPriority('classic'),
      gameMode: 'classic',
      ...(m.trial ? { trial: true } : {}),
      ...(m.timer ? { timer: newTimer(m.timer) } : {})
    };
    delete m.noTimerAsk;
    // The map: picked at random from the challenger's maps. Shrine of Omens only
    // when the shared heroes fill it, without lent ones, and Mercenary
    // Market only when both players have a team hired from the shared heroes.
    if (!m.trial) {
      const prefs = m.mapPrefs || {};
      const t1 = prefs.marketTeam ? prefs.marketTeam.map(currentHeroName) : null;
      const t2 = cleanMarketTeam(prefs2.marketTeam);
      const castNames = cast.map((h) => h.name);
      const inCast = (team) => !!team && team.every((n) => castNames.includes(n));
      const mapId = pickMap((prefs.maps || ['grand']).filter((id) => id !== 'omens' || castNames.length >= 14), { marketReady: inCast(t1) && inCast(t2), rnd: (n) => crypto.randomInt(1000000) / 1000000 });
      const names = withLentHeroes(castNames, mapId);
      m.state.availableHeroes = jsonClone(sampleHeroes(DRAFT_POOL_SIZE, HEROES.filter((h) => h && names.includes(h.name))));
      applyMapToNewGame(m.state, mapId, mapId === 'market' ? { marketTeams: { player1: t1, player2: t2, cost: { player1: teamCost(t1), player2: teamCost(t2) } } } : {});
      if (mapId !== 'market' && tooFewForBans(names.length, mapId)) m.state.noBans = true;
    }
    syncClock(m);
    saveMatch(m);
    // The challenger hears that the duel is on; the first ban is player 2's.
    const challenger = m.players.player1;
    io.to(`asyncp:${challenger.id}`).emit('asyncUpdate', { matchId: m.id, version: m.version });
    io.to(`asyncp:${p.id}`).emit('asyncUpdate', { matchId: m.id, version: m.version });
    sendPush(challenger.id, {
      title: 'Brimstone Valley',
      body: m.timer ? `${p.name} accepted your timed duel! The timer starts when you open it.` : `${p.name} accepted your challenge! The draft has begun.`,
      tag: m.id,
      url: challenger && players.get(challenger.id)?.appUrl ? `${players.get(challenger.id).appUrl}?match=${encodeURIComponent(m.id)}` : null
    }).catch(() => {});
  };

  router.post('/challenges/:code/accept', codeTries, handler((req) => {
    const p = authPlayer(req);
    const id = codes.get(String(req.params.code || '').toLowerCase());
    if (!id) throw new HttpError(404, 'This challenge link is not valid');
    return withMatchLock(id, () => {
      const m = matches.get(id);
      if (!m) throw new HttpError(404, 'This challenge link is not valid');
      const already = playerKeyFor(m, p.id);
      if (already === 'player1') throw new HttpError(409, 'This is your own challenge. Send the link to a friend.');
      if (already === 'player2') return { ok: true, match: viewFor(m, 'player2') };
      if (m.status !== 'open') throw new HttpError(409, 'Someone already accepted this challenge');
      const localOpen = Math.max(0, Math.min(MAX_OPEN_MATCHES, Number(req.body && req.body.localOpen) || 0));
      if (openCountFor(p.id) + localOpen >= MAX_OPEN_MATCHES) throw new HttpError(409, capMessage(MAX_OPEN_MATCHES));
      startDuel(m, p, req.body || {});
      return { ok: true, match: viewFor(m, 'player2') };
    });
  }));

  const openChallenge = (req) => {
    const id = codes.get(String(req.params.code || '').toLowerCase());
    if (!id) throw new HttpError(404, 'This challenge link is not valid');
    return id;
  };
  // Tells one player something about a challenge: live if the app is open,
  // and as an alert.
  const tellAbout = (playerId, m, text, { link = false } = {}) => {
    io.to(`asyncp:${playerId}`).emit('asyncUpdate', { matchId: m.id, version: m.version, notice: text });
    const base = players.get(playerId) && players.get(playerId).appUrl;
    sendPush(playerId, { title: 'Brimstone Valley', body: text, tag: m.id, url: base ? (link ? `${base}?c=${encodeURIComponent(m.code)}` : base) : null }).catch(() => {});
  };

  // Turning down a duel closes it, and its sender hears about it.
  router.post('/challenges/:code/decline', codeTries, handler((req) => {
    let me = null;
    if (req.headers.authorization) { try { me = authPlayer(req); } catch (e) { me = null; } }
    const id = openChallenge(req);
    return withMatchLock(id, () => {
      const m = matches.get(id);
      if (!m || m.status !== 'open') throw new HttpError(409, 'This challenge is no longer open');
      if (me && playerKeyFor(m, me.id)) throw new HttpError(409, 'This is your own challenge');
      m.status = 'canceled';
      codes.delete(m.code);
      saveMatch(m);
      tellAbout(m.players.player1.id, m, `${me ? me.name : 'Your friend'} declined your duel.`);
      return { ok: true };
    });
  }));

  // Asking to play a timed duel with no timer. The sender agrees (and the duel
  // begins, untimed) or keeps the timer.
  router.post('/challenges/:code/no-timer', codeTries, handler((req) => {
    const p = authPlayer(req);
    const id = openChallenge(req);
    return withMatchLock(id, () => {
      const m = matches.get(id);
      if (!m || m.status !== 'open') throw new HttpError(409, 'This challenge is no longer open');
      if (playerKeyFor(m, p.id)) throw new HttpError(409, 'This is your own challenge');
      if (!m.timer) throw new HttpError(409, 'This duel already has no timer');
      if (m.noTimerAsk && m.noTimerAsk.id === p.id) return { ok: true, noTimerAsk: m.noTimerAsk.status };
      if (m.noTimerAsk && m.noTimerAsk.status === 'waiting') throw new HttpError(409, 'Someone else already asked');
      m.noTimerAsk = { id: p.id, name: p.name, status: 'waiting', heroes: cleanHeroList(req.body && req.body.heroes), marketTeam: cleanMarketTeam(req.body && req.body.marketTeam) };
      saveMatch(m);
      tellAbout(m.players.player1.id, m, `${p.name} asks to play your duel with no timer.`);
      return { ok: true, noTimerAsk: 'waiting' };
    });
  }));
  router.post('/matches/:id/no-timer', handler((req) => {
    const p = authPlayer(req);
    const { m, key } = getMatchFor(req, p);
    return withMatchLock(m.id, () => {
      const ask = m.noTimerAsk;
      if (key !== 'player1' || m.status !== 'open' || !ask || ask.status !== 'waiting') throw new HttpError(409, 'Nobody is asking');
      if (!(req.body && req.body.agree)) {
        m.noTimerAsk = { ...ask, status: 'refused' };
        saveMatch(m);
        tellAbout(ask.id, m, `${p.name} wants to keep the timer.`, { link: true });
        return { ok: true, match: viewFor(m, key) };
      }
      m.timer = 0;
      const asker = players.get(ask.id);
      if (asker && openCountFor(ask.id) < MAX_OPEN_MATCHES) {
        startDuel(m, asker, ask);
        tellAbout(ask.id, m, `${p.name} agreed to no timer. The duel is on!`);
      } else {
        // No free slot for it right now: they can still accept it by its link.
        delete m.noTimerAsk;
        saveMatch(m);
        if (asker) tellAbout(ask.id, m, `${p.name} agreed to no timer. Finish an open match, then accept the duel.`, { link: true });
      }
      return { ok: true, match: viewFor(m, key) };
    });
  }));

  // A player has a timed duel open: its clock starts once both have.
  router.post('/matches/:id/ready', handler((req) => {
    const p = authPlayer(req);
    const { m, key } = getMatchFor(req, p);
    return withMatchLock(m.id, () => {
      if (m.timer && m.status === 'active' && !(m.ready && m.ready[key])) {
        m.ready = { ...(m.ready || {}), [key]: true };
        syncClock(m);
        saveMatch(m);
        tellPlayers(m);
      }
      return { ok: true, match: viewFor(m, key) };
    });
  }));

  // Match history: each player keeps only their newest HISTORY_LIMIT finished
  // duels. Older ones leave their list, and once neither player lists one and
  // it's past the week the rating limit looks back on, its file is deleted.
  const trimHistory = (playerId) => {
    const done = [];
    for (const m of matches.values()) {
      const key = playerKeyFor(m, playerId);
      if (key && m.status === 'finished' && !m.hiddenFor?.[key]) done.push({ m, key });
    }
    if (done.length <= HISTORY_LIMIT) return;
    done.sort((a, b) => (b.m.finishedAt || b.m.updatedAt || 0) - (a.m.finishedAt || a.m.updatedAt || 0));
    for (const { m, key } of done.slice(HISTORY_LIMIT)) {
      m.hiddenFor = { ...(m.hiddenFor || {}), [key]: true };
      writeJson(path.join(matchesDir, `${m.id}.json`), m);
    }
  };
  const HISTORY_KEEP_FILE_MS = 8 * 24 * 60 * 60 * 1000;
  const dropOldHistory = () => {
    const cutoff = Date.now() - HISTORY_KEEP_FILE_MS;
    for (const m of [...matches.values()]) {
      if (m.status !== 'finished' || (m.finishedAt || 0) > cutoff) continue;
      const listed = ['player1', 'player2'].some((k) => m.players[k] && !m.hiddenFor?.[k]);
      if (listed) continue;
      matches.delete(m.id);
      if (m.code) codes.delete(m.code);
      try { fs.unlinkSync(path.join(matchesDir, `${m.id}.json`)); } catch (e) {}
    }
  };

  router.get('/matches', handler((req) => {
    const p = authPlayer(req);
    trimHistory(p.id);
    const list = [];
    for (const m of matches.values()) {
      const key = playerKeyFor(m, p.id);
      if (!key || m.status === 'canceled' || m.hiddenFor?.[key]) continue;
      list.push(summaryFor(m, key));
    }
    list.sort((a, b) => (Number(b.yourTurn) - Number(a.yourTurn)) || (b.updatedAt - a.updatedAt));
    return { ok: true, matches: list };
  }));

  router.get('/matches/:id', handler((req) => {
    const p = authPlayer(req);
    const { m, key } = getMatchFor(req, p);
    // A check that finds nothing new gets a tiny reply instead of the board.
    const since = String(req.query.since || '');
    if (since && since === `${m.version}:${(m.seen && m.seen[key]) || 0}`) return { ok: true, unchanged: true };
    return { ok: true, match: viewFor(m, key) };
  }));

  router.post('/matches/:id/action', handler((req) => {
    const p = authPlayer(req);
    const { m } = getMatchFor(req, p);
    return withMatchLock(m.id, async () => {
      const key = playerKeyFor(m, p.id);
      if (m.status !== 'active') throw new HttpError(409, m.status === 'open' ? 'Waiting for your opponent to accept' : 'This duel is over');
      const action = req.body || {};
      if (turnOf(m) !== key) throw new HttpError(409, 'Not your turn');
      const state = m.state;
      if (action.type === 'banHero' || action.type === 'draftHero') {
        if (state.phase !== 'draft') throw new HttpError(409, 'The draft is over');
        applyDraftAction(m, key, action);
        settleBurns(state);
        if (draftDone(state)) await startBattle(m);
      } else if (action.type === 'movementMove') {
        if (state.phase !== 'movement' || !state.movementPhase) throw new HttpError(409, 'Not the movement phase');
        const done = applyMovementMove(state, sideOf(key), action.sourceId, action.targetId);
        if (done) await runRound(m);
      } else {
        throw new HttpError(400, 'Unknown action');
      }
      syncClock(m);
      saveMatch(m);
      notifyPlayers(m, key, m.status === 'finished' ? [otherKey(key)] : null);
      return { ok: true, match: viewFor(m, key) };
    });
  }));

  router.post('/matches/:id/seen', handler((req) => {
    const p = authPlayer(req);
    const { m, key } = getMatchFor(req, p);
    const round = Number(req.body && req.body.round);
    if (!Number.isInteger(round) || round < 0) throw new HttpError(400, 'Bad round');
    m.seen = m.seen || {};
    const max = m.state ? (m.state.roundNumber || 0) : 0;
    const next = Math.min(max, Math.max(m.seen[key] || 0, round));
    if (next !== m.seen[key]) {
      m.seen[key] = next;
      const waiting = m.clock && !m.clock.endsAt;
      syncClock(m);
      if (waiting && m.clock && m.clock.endsAt) {
        saveMatch(m);
        tellPlayers(m);
      } else writeJson(path.join(matchesDir, `${m.id}.json`), m);
    }
    return { ok: true };
  }));

  router.post('/matches/:id/resign', handler((req) => {
    const p = authPlayer(req);
    const { m } = getMatchFor(req, p);
    return withMatchLock(m.id, () => {
      const key = playerKeyFor(m, p.id);
      if (m.status === 'open') {
        m.status = 'canceled';
        codes.delete(m.code);
        saveMatch(m);
        return { ok: true, match: viewFor(m, key) };
      }
      if (m.status !== 'active') throw new HttpError(409, 'This duel is over');
      finishMatch(m, otherKey(key), 'resign');
      saveMatch(m);
      notifyPlayers(m, key, [otherKey(key)]);
      return { ok: true, match: viewFor(m, key) };
    });
  }));

  router.post('/matches/:id/hide', handler((req) => {
    const p = authPlayer(req);
    const { m, key } = getMatchFor(req, p);
    if (m.status === 'active') throw new HttpError(409, 'Finish or give up the duel first');
    m.hiddenFor = { ...(m.hiddenFor || {}), [key]: true };
    saveMatch(m);
    return { ok: true };
  }));

  // ---------- admin (needs the ADMIN_TOKEN secret; see server/ADMIN.md) ----------
  const requireAdmin = adminGuard(HttpError);
  const adminView = (p) => ({ id: p.id, name: p.name, username: p.username || null, createdAt: p.createdAt, blocked: !!p.blocked, rating: p.username ? ratingOf(p) : null });
  const findForAdmin = (req) => {
    const p = players.get(String((req.body && req.body.id) || ''));
    if (!p) throw new HttpError(404, 'No player with that id');
    return p;
  };
  const renameEverywhere = (p, name) => {
    p.name = name;
    for (const m of matches.values()) {
      const key = playerKeyFor(m, p.id);
      if (key) { m.players[key].name = name; saveMatch(m); }
    }
  };
  router.get('/admin/players', handler((req) => {
    requireAdmin(req);
    const q = String(req.query.q || '').toLowerCase();
    const list = [...players.values()]
      .filter((p) => !q || String(p.name || '').toLowerCase().includes(q) || String(p.username || '').toLowerCase().includes(q) || p.id === q)
      .slice(0, 50)
      .map(adminView);
    return { ok: true, players: list };
  }));
  router.post('/admin/rename', handler((req) => {
    requireAdmin(req);
    const p = findForAdmin(req);
    const name = cleanName(req.body.name) || 'Player';
    renameEverywhere(p, name);
    savePlayers();
    log.log(`[Admin] Renamed ${p.id} to ${name}`);
    return { ok: true, player: adminView(p) };
  }));
  // Blocking signs the player out everywhere and keeps them out; their name
  // is reset so it stops showing. Unblocking lets the same player back in.
  router.post('/admin/block', handler((req) => {
    requireAdmin(req);
    const p = findForAdmin(req);
    const blocked = req.body.blocked !== false;
    p.blocked = blocked || undefined;
    if (blocked) {
      p.sessions = [];
      renameEverywhere(p, 'Player');
      io.in(`asyncp:${p.id}`).disconnectSockets(true);
    }
    savePlayers();
    log.log(`[Admin] ${blocked ? 'Blocked' : 'Unblocked'} ${p.id}`);
    return { ok: true, player: adminView(p) };
  }));

  // Names chosen before the filter existed: reset any it would refuse.
  {
    let renamed = 0;
    for (const p of players.values()) {
      if (p.name && isBadName(p.name)) { renameEverywhere(p, 'Player'); renamed += 1; }
    }
    if (renamed) { savePlayers(); log.log(`[Moderation] Reset ${renamed} name(s) the filter refuses`); }
  }

  createAccounts({ app, dataDir, players, matches, savePlayers, saveMatch, hashSecret, newId, cleanName, authPlayer, playerKeyFor, handler, HttpError, log });
  app.use('/async', router);
  const friends = createFriends({ app, players, savePlayers, authPlayer, handler, HttpError });

  // ---------- live updates ----------
  io.on('connection', (socket) => {
    socket.on('asyncWatch', (payload) => {
      try {
        const player = playerForToken(payload && payload.token);
        if (!player) return;
        socket.join(`asyncp:${player.id}`);
      } catch (e) {}
    });
  });

  // The clocks of timed duels. A turn left running when the server stopped
  // starts again from its full time.
  for (const m of matches.values()) {
    if (m.status === 'active' && m.clock && m.clock.endsAt) m.clock.endsAt = Date.now() + m.state.timer.seconds * 1000;
  }
  const timingOut = new Set();
  const timeOut = (m) => withMatchLock(m.id, () => {
    if (m.status !== 'active' || !m.clock || !m.clock.endsAt || Date.now() < m.clock.endsAt + LATE_MS) return;
    const { player } = m.clock;
    const out = timeoutBurn(m.state, player);
    if (out) finishMatch(m, otherKey(player), 'timeout');
    m.clock = out ? null : { ...m.clock, endsAt: Date.now() + m.state.timer.seconds * 1000 };
    saveMatch(m);
    if (out) notifyPlayers(m, null, ['player1', 'player2']);
    else tellPlayers(m);
  });
  const tickClocks = () => {
    for (const m of matches.values()) {
      if (m.status !== 'active' || !m.clock || locks.has(m.id)) continue;
      if (!m.clock.endsAt) {
        syncClock(m);
        if (m.clock.endsAt) { saveMatch(m); tellPlayers(m); }
      } else if (Date.now() >= m.clock.endsAt + LATE_MS && !timingOut.has(m.id)) {
        timingOut.add(m.id);
        timeOut(m).catch((e) => log.error('[Async] Timer failed:', e)).finally(() => timingOut.delete(m.id));
      }
    }
  };
  setInterval(tickClocks, 500).unref();

  // Drop challenges nobody accepted.
  const sweep = () => {
    const now = Date.now();
    for (const m of matches.values()) {
      if (m.status === 'open' && now - (m.createdAt || now) > OPEN_CHALLENGE_TTL_MS) {
        m.status = 'canceled';
        codes.delete(m.code);
        saveMatch(m);
      }
    }
  };
  sweep();
  setInterval(sweep, 6 * 60 * 60 * 1000).unref();
  dropOldHistory();
  setInterval(dropOldHistory, 24 * 60 * 60 * 1000).unref();

  // Rates a live game result between two players (score is a's: 1, 0 or 0.5).
  const rateLive = (aId, bId, score, { weight = 1, mode = 'live' } = {}) => {
    const a = players.get(String(aId || ''));
    const b = players.get(String(bId || ''));
    const at = Date.now();
    const r = ratePair(a, b, score, { matches, liveLog, at, weight });
    if (r.unrated) return r;
    liveLog.push({ a: a.id, b: b.id, at, mode });
    saveLiveLog();
    savePlayers();
    log.log(`[Ratings] ${mode}: ${a.name} ${r.a.change >= 0 ? '+' : ''}${r.a.change}, ${b.name} ${r.b.change >= 0 ? '+' : ''}${r.b.change}`);
    return r;
  };

  return { matches, players, turnOf, playerForToken, savePlayers, rateLive, friends };
}
