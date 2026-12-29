// A full record of a game against a rival, sent to the server when the game
// ends (or is left), so it can be reviewed for bugs and odd rival play.
// The server keeps only the 30 most recent games (server/gameReviews.js;
// read them with scripts/reviews.mjs).
//
// The record is written by the local game engine (src/offline/
// LocalGameEngine.js), so it holds what the game actually did: the draft,
// each round's boards and events, every move as applied (or why it was
// turned into a skip), plus what the rival's AI chose and how long it took
// (noted by the battle screen).
import { SERVER_URL } from '../utils/serverUrl.js';
import { APP_BUILD } from '../versionCheck.js';
import { getIdentity } from '../online/asyncApi.js';
import { indexToRow } from '../../shared/gameLogic.js';
import { draftActions } from '../../shared/maps.js';

const URL_REVIEWS = `${SERVER_URL}/reviews`;
// The server takes up to 1.5 MB; leave room.
const MAX_BYTES = 1300 * 1024;

const num = (v) => (typeof v === 'number' ? Math.round(v * 100) / 100 : v);
const isAlive = (t) => !!(t && t.hero && !t._dead && !(typeof t.currentHealth === 'number' && t.currentHealth <= 0));

// A hero on a tile, in brief.
export function tileBrief(t) {
  if (!t || !t.hero) return null;
  const fx = (Array.isArray(t.effects) ? t.effects : []).filter(Boolean).map((e) => {
    const o = { n: e.name || e.id || e.type };
    if (e.duration != null) o.d = e.duration;
    for (const k of ['amount', 'value', 'stacks', 'armorChange', 'speedChange', 'spellPowerChange']) if (typeof e[k] === 'number') o[k] = e[k];
    return o;
  });
  const o = {
    n: t.hero.name,
    hp: num(t.currentHealth ?? t.hero.health),
    ar: num(t.currentArmor ?? t.hero.armor),
    en: num(t.currentEnergy ?? t.hero.energy ?? 0),
    sp: num(t.currentSpeed ?? t.hero.speed),
    pw: num(t.currentSpellPower ?? 0),
  };
  if (fx.length) o.fx = fx;
  if (!isAlive(t)) o.dead = 1;
  if (t.hero.isMinion) o.minion = 1;
  if (t._revivedExtra) o.revived = 1;
  return o;
}

// Both boards: [side][slot] -> brief; main tiles keyed by index, reserve as R0/R1.
export function boards(s) {
  const out = {};
  for (const k of ['p1', 'p2']) {
    const b = {};
    (s && s[`${k}Main`] || []).forEach((t, i) => { const x = tileBrief(t); if (x) b[i] = { ...x, row: indexToRow(i, k) }; });
    (s && s[`${k}Reserve`] || []).forEach((t, i) => { const x = tileBrief(t); if (x) b[`R${i}`] = x; });
    out[k] = b;
  }
  return out;
}

// Who stands where (names only), to spot a board changed between two moments.
const layout = (b) => JSON.stringify(Object.fromEntries(['p1', 'p2'].map((k) => [k, Object.fromEntries(Object.entries(b[k] || {}).map(([slot, t]) => [slot, t.n]))])));

// One round event without the full state it carries.
const DROP = new Set(['state', 'image', 'description', 'passives', '_passives', 'spells', 'spellCasts', 'timeline']);
function brief(v, depth = 0, seen = new WeakSet()) {
  if (v === null || typeof v !== 'object') return num(v);
  if (seen.has(v)) return null;
  seen.add(v);
  if (Array.isArray(v)) return v.slice(0, 40).map((x) => brief(x, depth + 1, seen));
  if (v.hero && (v.currentHealth != null || v.hero.health != null)) return tileBrief(v);
  if (depth > 5) return null;
  const o = {};
  for (const [k, x] of Object.entries(v)) {
    if (DROP.has(k) || typeof x === 'function') continue;
    if (k === 'tile' || k === 'hero') { const t = k === 'tile' ? tileBrief(x) : (x && x.name ? x.name : null); if (t) o[k] = t; continue; }
    const b = brief(x, depth + 1, seen);
    if (b !== undefined && b !== null && !(typeof b === 'object' && !Array.isArray(b) && Object.keys(b).length === 0)) o[k] = b;
  }
  return o;
}

const heroAt = (s, token) => {
  if (!s || typeof token !== 'string') return null;
  const [b, i] = token.split(':');
  const key = /reserve/i.test(b) ? `${b.slice(0, 2).toLowerCase()}Reserve` : `${b.slice(0, 2).toLowerCase()}Main`;
  const t = (s[key] || [])[Number(i)];
  return t && t.hero ? t.hero.name : null;
};

export class GameRecorder {
  // opts: { level, mode ('cpu' | 'daily' | 'trial'), resumed }
  constructor(opts = {}) {
    const who = (() => { try { return getIdentity(); } catch (e) { return null; } })();
    const w = typeof window !== 'undefined' ? window : null;
    this.sent = false;
    this.rec = {
      v: 1,
      build: APP_BUILD,
      at: Date.now(),
      mode: opts.mode || 'cpu',
      level: opts.level || null,
      map: null,
      resumed: !!opts.resumed,
      player: who && who.username ? { name: who.name || null, username: who.username } : null,
      device: w ? { w: w.innerWidth, h: w.innerHeight, touch: 'ontouchstart' in w, ua: String((w.navigator && w.navigator.userAgent) || '').slice(0, 200) } : null,
      pool: [],
      draft: [],
      rounds: [],
      problems: [],
    };
    this.round = null; // the round being played (moves come after its battle)
    this.boardsAfterMoves = null;
  }

  problem(kind, detail) {
    if (this.rec.problems.length < 200) this.rec.problems.push({ kind, round: this.round ? this.round.n : 0, ...detail });
  }

  noteSetup(state) {
    this.rec.map = (state && state.mapId) || 'grand';
    this.rec.pool = ((state && state.availableHeroes) || []).map((h) => h && h.name).filter(Boolean);
    if (state && state.challenge) {
      this.rec.challenge = { on: !!state.challenge.on, burns: [] };
      // Stays true if the game is later changed to a normal duel.
      if (state.challenge.on || state.challenge.burns > 0) this.rec.timed = true;
    }
    if (state && state.starter) this.rec.starter = true;
    if (state && state.marketTeams) this.rec.market = { p1: (state.marketTeams.player1 || []).map((h) => h.name), p2: (state.marketTeams.player2 || []).map((h) => h.name) };
  }

  // Challenge Rival: a burn taken for running out of time (no spell caused
  // it), or the switch to a normal duel.
  noteChallenge(what, hero = null) {
    const c = this.rec.challenge;
    if (!c) return;
    const round = this.round ? this.round.n : 0;
    if (what === 'burn') {
      const burn = { round, side: 'p1', hero }; // round 0: during the draft
      c.burns.push(burn);
      // With the round whose moves it came in; it first hurts in the next round.
      if (this.round) (this.round.timeoutBurns = this.round.timeoutBurns || []).push(burn);
    }
    else { c.on = false; c.changedToNormal = round; }
  }

  // step: the draft step this action was for (who bans comes from the map's draft order).
  noteDraft(action, step = null) {
    if (!action) return;
    let by = null;
    try { const a = draftActions(this.rec.map)[Number(step)]; by = a ? (a.player === 'player2' ? 'p2' : 'p1') : null; } catch (e) { /* unknown */ }
    if (action.type === 'banHero') this.rec.draft.push({ t: 'ban', side: by, hero: action.hero && action.hero.name });
    else if (action.type === 'advanceDraft') this.rec.draft.push({ t: 'ban', side: by, hero: null });
    else if (action.type === 'draftHero') {
      const side = action.player === 'player2' ? 'p2' : 'p1';
      this.rec.draft.push({ t: 'pick', side, hero: action.hero && action.hero.name, slot: action.tileType === 'reserve' ? `R${action.tileIndex}` : action.tileIndex, row: action.tileType === 'reserve' ? 'R' : indexToRow(action.tileIndex, side) });
    }
  }

  noteBattleStart(state) {
    if (!this.rec.map && state) this.rec.map = state.mapId || 'grand';
    this.rec.start = boards(state);
    this.rec.firstPriority = state && state.priorityPlayer;
  }

  // A round's battle is about to be worked out from this state.
  roundStart(state) {
    const before = boards(state);
    // The boards should be just as the last movement phase left them.
    if (this.boardsAfterMoves && layout(before) !== layout(this.boardsAfterMoves)) {
      this.problem('boardsChangedBeforeRound', { afterMoves: this.boardsAfterMoves, atRoundStart: before });
    }
    this.boardsAfterMoves = null;
    this.round = { n: this.rec.rounds.length + 1, priority: state && state.priorityPlayer, before, moves: [], ai: [] };
    this.rec.rounds.push(this.round);
  }

  roundEnd(steps, state) {
    if (!this.round) return;
    this.round.events = (steps || []).map((st) => brief(st));
    this.round.after = boards(state);
  }

  // A move the game engine received, and what it did with it.
  noteMove(state, mover, srcId, dstId, outcome) {
    if (!this.round) return;
    const m = { side: mover, from: srcId, to: dstId, hero: heroAt(state, srcId), outcome };
    if (srcId !== dstId) m.swappedWith = heroAt(state, dstId);
    this.round.moves.push(m);
    if (outcome !== 'applied' && outcome !== 'skip') this.problem('moveRefused', { side: mover, from: srcId, to: dstId, hero: m.hero, outcome });
  }

  noteMovesDone(state) {
    this.boardsAfterMoves = boards(state);
    if (this.round) this.round.afterMoves = this.boardsAfterMoves;
  }

  // From the battle screen: what the rival's AI chose for one of its moves.
  noteAi(info) {
    const entry = { ...info, at: Date.now() };
    if (this.round) this.round.ai.push(entry);
    if (info && info.error) this.problem('aiError', { error: info.error, index: info.index });
    if (info && info.dropped) this.problem('aiMoveDropped', { reason: info.dropped, index: info.index, chosen: info.chosen });
  }

  // The game is over (winner) or was left (no winner). Sent once.
  finish({ winner = null, left = false, state = null } = {}) {
    if (this.sent) return;
    // A game left before any round was played isn't worth one of the 30 places.
    if (!this.rec.rounds.length) return;
    this.sent = true;
    this.rec.result = { winner, left, rounds: this.rec.rounds.length, final: state ? boards(state) : null, endedAt: Date.now() };
    send(this.rec);
  }
}

function send(rec) {
  let body = JSON.stringify(rec);
  // Too big: drop the events of the earliest rounds first.
  for (let i = 0; body.length > MAX_BYTES && i < rec.rounds.length; i += 1) {
    if (rec.rounds[i].events) { rec.rounds[i].events = null; rec.rounds[i].eventsDropped = true; }
    body = JSON.stringify(rec);
  }
  if (body.length > MAX_BYTES) return;
  try {
    fetch(URL_REVIEWS, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body }).catch(() => {});
  } catch (e) { /* offline: the record is just not kept */ }
}
