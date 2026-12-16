#!/usr/bin/env node
// Computer vs computer: full games (draft, then battle) with the game's real
// rules, to measure how strong a computer level is.
//
//   node scripts/ai-match.mjs --p1 cpu6 --p2 medium --games 20 [--map grand|random] [--out file.json]
//
// Levels are the computer ids in src/ai/computers.js (cpu1, super-easy, easy,
// medium, cpu5, cpu6, cpu7). The older computers only know how to play as
// player 2, so when they play player 1 the board is shown to them mirrored
// (same tiles and rows, sides swapped) and their answers are mirrored back.

import { HEROES } from '../src/heroes.js';
import * as extra from '../src/ai/extraHardAI.js';
import { computerById, SEARCH_LEVELS } from '../src/ai/computers.js';
import { processMove, makeEmptyMain, makeReserve, deepClone, indexToRow } from '../shared/gameLogic.js';
import { draftActions, MAP_IDS } from '../shared/maps.js';
import { applyMapToNewGame } from '../shared/mapSetup.js';
import { writeFileSync, appendFileSync } from 'fs';

const args = Object.fromEntries(process.argv.slice(2).reduce((acc, a, i, arr) => {
  if (a.startsWith('--')) acc.push([a.slice(2), arr[i + 1] && !arr[i + 1].startsWith('--') ? arr[i + 1] : 'true']);
  return acc;
}, []));
const P1 = args.p1 || 'cpu6';
const P2 = args.p2 || 'medium';
for (const id of [P1, P2]) if (!computerById(id)) throw new Error(`Unknown computer ${id}`);
const GAMES = Number(args.games || 10);
const MAP = args.map || 'grand';
const MAX_ROUNDS = 40;
// Thinking time per decision: each computer's own limit from the game, unless --time is given.
const TIME_LIMIT = args.time ? Number(args.time) : null;
// --p1cfg / --p2cfg '{"rootKeep":8}' override a search computer's settings for experiments.
const CFG = {
  p1: { ...(SEARCH_LEVELS[P1] || {}), ...(args.p1cfg ? JSON.parse(args.p1cfg) : {}), ...(TIME_LIMIT ? { timeLimitMs: TIME_LIMIT } : {}) },
  p2: { ...(SEARCH_LEVELS[P2] || {}), ...(args.p2cfg ? JSON.parse(args.p2cfg) : {}), ...(TIME_LIMIT ? { timeLimitMs: TIME_LIMIT } : {}) },
};
const isSearch = (id) => !!SEARCH_LEVELS[id];

const quietLog = console.log;
console.log = () => {};
console.warn = () => {};
const say = (...a) => quietLog(...a);

const isDraftable = (h) => h && h.draftable !== false;
const POOL = HEROES.filter(isDraftable);
const sample = (n) => [...POOL].sort(() => Math.random() - 0.5).slice(0, n);
const isAlive = (t) => !!(t && t.hero && !t._dead && !(typeof t.currentHealth === 'number' && t.currentHealth <= 0));
const sideAlive = (s, side) => [...(s[`${side}Main`] || []), ...(s[`${side}Reserve`] || [])].some(isAlive);
const boardsFor = (s) => ({ p1Main: s.p1Main, p1Reserve: s.p1Reserve, p2Main: s.p2Main, p2Reserve: s.p2Reserve });

// ---- mirroring for the older computers (they only play player 2) ----
const P1_TILE = [7, 4, 1, 8, 5, 2, 9, 6, 3];
const P2_TILE = [3, 6, 9, 2, 5, 8, 1, 4, 7];
const P1_TO_P2 = P1_TILE.map((t) => P2_TILE.indexOf(t));
const P2_TO_P1 = P2_TILE.map((t) => P1_TILE.indexOf(t));
const remap = (board, map) => { const out = []; (board || []).forEach((t, i) => { out[map[i]] = t; }); return out; };
// What an older computer playing `side` is shown: its own team as player 2.
function viewFor(s, side) {
  if (side === 'p2') return { p1Main: s.p1Main, p1Reserve: s.p1Reserve, p2Main: s.p2Main, p2Reserve: s.p2Reserve };
  return { p2Main: remap(s.p1Main, P1_TO_P2), p2Reserve: s.p1Reserve, p1Main: remap(s.p2Main, P2_TO_P1), p1Reserve: s.p2Reserve };
}
function unmirrorToken(token, side) {
  if (side === 'p2' || typeof token !== 'string') return token;
  if (token.startsWith('p2Reserve:')) return token.replace('p2Reserve:', 'p1Reserve:');
  if (token.startsWith('p2:')) return `p1:${P2_TO_P1[Number(token.slice(3))]}`;
  return token;
}

const randomPick = (pool, view) => {
  const mainCount = view.p2Main.filter((t) => t && t.hero).length;
  const resCount = view.p2Reserve.filter((t) => t && t.hero).length;
  const slots = [
    ...(mainCount < 5 ? view.p2Main.map((t, i) => ({ t, i })).filter((x) => !x.t?.hero).map((x) => ({ index: x.i, type: 'main' })) : []),
    ...(resCount < 2 ? view.p2Reserve.map((t, i) => ({ t, i })).filter((x) => !x.t?.hero).map((x) => ({ index: x.i, type: 'reserve' })) : []),
  ];
  const slot = slots[Math.floor(Math.random() * slots.length)];
  return { hero: pool[Math.floor(Math.random() * pool.length)], slotIndex: slot.index, slotType: slot.type };
};

// ---- draft ----
async function decideBan(level, side, s) {
  if (isSearch(level)) return extra.chooseBan(s.availableHeroes, s, side, CFG[side]);
  return computerById(level).ai.makeBanDecision(s.availableHeroes, viewFor(s, side));
}

async function decidePick(level, side, s) {
  const pool = s.marketTeams ? s.marketTeams[side === 'p1' ? 'player1' : 'player2'] : s.availableHeroes;
  if (isSearch(level)) return extra.choosePick(pool, s, side, s.mapId, CFG[side]);
  const view = viewFor(s, side);
  // The game picks at random for Randor (see DraftBoard).
  const d = level === 'super-easy' ? randomPick(pool, view) : await computerById(level).ai.makePickDecision(pool, view, { mapId: s.mapId });
  if (d && side === 'p1' && d.slotType === 'main') return { ...d, slotIndex: P2_TO_P1[d.slotIndex] };
  return d;
}

// --plan "Hero:start:round2[:round3...]" (rows: front|middle|back|reserve) makes player 1
// draft that hero first into the start row and move it to the round-2 row in
// the first movement phase; the computer plays everything else.
// More rows can follow (Hero:start:round2:round3...): one forced move per movement phase.
const PLAN = args.plan ? (() => { const [hero, start, ...moves] = String(args.plan).split(':'); return { hero, start, r2: moves[0], moves }; })() : null;
const ROWS = { front: 0, middle: 1, back: 2 };
function slotsInRow(s, side, row) {
  if (row === 'reserve') return s[`${side}Reserve`].map((t, i) => ({ t, i, type: 'reserve' }));
  return s[`${side}Main`].map((t, i) => ({ t, i, type: 'main' })).filter((x) => indexToRow(x.i, side) === ROWS[row]);
}

async function runDraft(s) {
  let planPicked = false;
  for (const action of draftActions(s.mapId)) {
    const side = action.player === 'player1' ? 'p1' : 'p2';
    const level = side === 'p1' ? P1 : P2;
    if (action.type === 'ban') {
      let hero = await decideBan(level, side, s);
      if (PLAN && hero && hero.name === PLAN.hero) hero = s.availableHeroes.find((h) => h.name !== PLAN.hero) || null;
      if (hero) s = await processMove(s, { type: 'banHero', hero });
    } else if (PLAN && side === 'p1' && !planPicked) {
      planPicked = true;
      const pick = s.availableHeroes.find((h) => h.name === PLAN.hero);
      const open = slotsInRow(s, 'p1', PLAN.start).filter((x) => !x.t?.hero);
      const slot = open[Math.floor(Math.random() * open.length)];
      const hero = JSON.parse(JSON.stringify(pick));
      if (hero.fixedPositional) hero._startingRow = PLAN.start;
      s = await processMove(s, { type: 'draftHero', hero, player: 'player1', tileIndex: slot.i, tileType: slot.type });
    } else {
      const d = await decidePick(level, side, s);
      if (!d || !d.hero) throw new Error(`${level} made no pick`);
      const hero = JSON.parse(JSON.stringify(d.hero));
      if (hero.fixedPositional) {
        hero._startingRow = d.slotType === 'reserve' ? 'reserve' : ['front', 'middle', 'back'][indexToRow(d.slotIndex, side)];
      }
      s = await processMove(s, { type: 'draftHero', hero, player: action.player, tileIndex: d.slotIndex, tileType: d.slotType });
    }
  }
  return s;
}

// ---- battle ----
function applyMove(s, side, move) {
  const parse = (id) => {
    const [b, i] = String(id || '').split(':');
    const reserve = b.endsWith('Reserve');
    return { side: b.slice(0, 2), key: reserve ? `${b.slice(0, 2)}Reserve` : `${b}Main`, index: Number(i), reserve };
  };
  if (!move || move.sourceId === move.destinationId) return s;
  const a = parse(move.sourceId);
  const b = parse(move.destinationId);
  if (a.side !== side || b.side !== side) return s;
  const src = s[a.key][a.index];
  const dst = s[b.key][b.index];
  if (!src || !dst || !isAlive(src)) return s;
  const shackled = (t) => Array.isArray(t?.effects) && t.effects.some((e) => e && e.preventMovement);
  if (shackled(src) || shackled(dst)) return s;
  if (b.reserve && src.hero?.isBoss) return s;
  if (a.reserve && !b.reserve) {
    const counts = (t) => t && t.hero && !t._dead && !t._revivedExtra && t.hero.isMinion !== true;
    if (!counts(dst) && s[a.key.replace('Reserve', 'Main')].filter(counts).length >= 5) return s;
  }
  const next = { ...s, [a.key]: [...s[a.key]] };
  if (b.key !== a.key) next[b.key] = [...s[b.key]];
  next[a.key][a.index] = dst;
  next[b.key][b.index] = src;
  if (dst && dst.hero) dst.hero._movedThisMovementPhase = true;
  if (src && src.hero) src.hero._movedThisMovementPhase = true;
  return next;
}

async function decideMove(level, side, s, phase) {
  if (isSearch(level)) {
    return extra.chooseMove({ ...boardsFor(s), roundNumber: s.roundNumber, mapId: s.mapId, lastCastActionBySide: s.lastCastActionBySide }, side, phase, CFG[side]);
  }
  const view = viewFor(s, side);
  const flip = (m) => (m === 'p1' ? 'p2' : m === 'p2' ? 'p1' : m);
  const shownPhase = side === 'p2' ? phase : { ...phase, sequence: phase.sequence.map(flip) };
  const d = await computerById(level).ai.makeMovementDecision(view.p2Main, view.p2Reserve, { movementPhase: shownPhase }, view.p1Main, view.p1Reserve,
    { roundNumber: s.roundNumber, mapId: s.mapId, lastCastActionBySide: s.lastCastActionBySide });
  return d ? { sourceId: unmirrorToken(d.sourceId, side), destinationId: unmirrorToken(d.destinationId, side) } : d;
}

// --record file.jsonl: one line per game with a snapshot of both boards after
// the draft and after every round, plus the winner (training data).
function snapshot(s, when) {
  const side = (k) => [...(s[`${k}Main`] || []).map((t, i) => [t, i, 0]), ...(s[`${k}Reserve`] || []).map((t, i) => [t, i, 1])]
    .filter(([t]) => t && t.hero)
    .map(([t, i, r]) => {
      const dead = !!t._dead || (typeof t.currentHealth === 'number' && t.currentHealth <= 0);
      return [t.hero.name, r ? 'R' : indexToRow(i, k), r ? -1 : i, dead ? 0 : Number(t.currentHealth ?? t.hero.health ?? 0), dead ? 0 : Number(t.currentArmor ?? t.hero.armor ?? 0), dead ? 0 : 1, t.hero.isMinion || t._revivedExtra ? 1 : 0, t.hero._queen ? 1 : 0];
    });
  return { when, prio: s.priorityPlayer, p1: side('p1'), p2: side('p2') };
}

async function playGame() {
  const snaps = [];
  let s = {
    phase: 'draft', step: 0, roundNumber: 0,
    p1Main: makeEmptyMain('player1'), p1Reserve: makeReserve('player1'),
    p2Main: makeEmptyMain('player2'), p2Reserve: makeReserve('player2'),
    availableHeroes: sample(30), bans: [], priorityPlayer: 'player1', gameMode: 'classic',
  };
  const mapId = MAP === 'random' ? ['grand', 'omens', 'skirmish', 'queen'][Math.floor(Math.random() * 4)] : MAP;
  if (mapId !== 'grand') applyMapToNewGame(s, mapId, {});
  if (PLAN && !s.availableHeroes.some((h) => h.name === PLAN.hero)) {
    s.availableHeroes[Math.floor(Math.random() * s.availableHeroes.length)] = HEROES.find((h) => h.name === PLAN.hero);
  }
  s = await runDraft(s);
  s = await processMove(s, { type: 'startBattle' });
  snaps.push(snapshot(s, 0));
  const teams = {
    p1: [...s.p1Main, ...s.p1Reserve].filter((t) => t && t.hero).map((t) => t.hero.name),
    p2: [...s.p2Main, ...s.p2Reserve].filter((t) => t && t.hero).map((t) => t.hero.name),
  };
  let winner = null;
  let rounds = 0;
  while (rounds < MAX_ROUNDS) {
    s = await processMove(s, { type: 'startRound' });
    rounds += 1;
    snaps.push(snapshot(s, rounds));
    const w = s.lastAction && s.lastAction.winner;
    if (w) { winner = w; break; }
    const a = sideAlive(s, 'p1');
    const b = sideAlive(s, 'p2');
    if (!a || !b) { winner = a ? 'player1' : (b ? 'player2' : 'draw'); break; }
    const prio = s.priorityPlayer === 'player2' ? 'p2' : 'p1';
    const sequence = prio === 'p1' ? ['p1', 'p2', 'p2', 'p1'] : ['p2', 'p1', 'p1', 'p2'];
    for (let index = 0; index < sequence.length; index += 1) {
      const side = sequence[index];
      let move = null;
      const planRow = PLAN && PLAN.moves[rounds - 1];
      if (planRow && side === 'p1' && s._planMoved !== rounds) {
        s = { ...s, _planMoved: rounds };
        const all = [...s.p1Main.map((t, i) => ({ t, id: `p1:${i}` })), ...s.p1Reserve.map((t, i) => ({ t, id: `p1Reserve:${i}` }))];
        const me = all.find((x) => x.t && x.t.hero && x.t.hero.name === PLAN.hero && isAlive(x.t));
        const dests = slotsInRow(s, 'p1', planRow).map((x) => ({ ...x, id: x.type === 'reserve' ? `p1Reserve:${x.i}` : `p1:${x.i}` }));
        const already = me && dests.some((d) => d.id === me.id);
        if (me && !already) {
          const order = [...dests.filter((d) => !d.t?.hero), ...dests.filter((d) => d.t?.hero)];
          for (const d of order) {
            const tried = applyMove(s, 'p1', { sourceId: me.id, destinationId: d.id });
            if (tried !== s) { move = { sourceId: me.id, destinationId: d.id }; break; }
          }
        }
      }
      if (!move) move = await decideMove(side === 'p1' ? P1 : P2, side, s, { sequence, index });
      if (planRow && side === 'p1' && move && move.sourceId !== move.destinationId && s._planMovedDone === rounds) {
        // Keep the planned hero where the plan put it for round 2.
        const at = (id) => { const [b, i] = String(id).split(':'); const t = (b === 'p1' ? s.p1Main : s.p1Reserve)[Number(i)]; return t && t.hero && t.hero.name; };
        if (at(move.sourceId) === PLAN.hero || at(move.destinationId) === PLAN.hero) move = { sourceId: move.sourceId, destinationId: move.sourceId };
      }
      if (planRow && side === 'p1') s = { ...s, _planMovedDone: rounds };
      s = applyMove(s, side, move);
    }
    s = { ...s, priorityPlayer: prio === 'p1' ? 'player2' : 'player1' };
    // Where everyone stands for the next round (after the movement phase).
    snaps.push(snapshot(s, rounds + 0.5));
  }
  const gr = (s.lastAction && s.lastAction.gameResults) || {};
  const pick = (g) => (g ? { score: g.score, damage: g.damage, slain: g.slain, bestCast: g.bestCast ? g.bestCast.amount : 0, lost: g.lost, tieFlips: g.tieFlips } : null);
  const result = { winner: winner || 'draw', rounds, teams, mapId, stats: { p1: pick(gr.player1), p2: pick(gr.player2) } };
  if (args.record) appendFileSync(args.record, JSON.stringify({ p1: P1, p2: P2, plan: PLAN, mapId, winner: result.winner, rounds, snaps }) + '\n');
  return result;
}

const results = [];
const started = Date.now();
for (let g = 0; g < GAMES; g += 1) {
  try {
    const r = await playGame();
    results.push(r);
    say(`game ${g + 1}: ${r.winner} in ${r.rounds} rounds`);
  } catch (e) {
    say(`game ${g + 1} failed: ${e.stack || e.message}`);
  }
}
const p1Wins = results.filter((r) => r.winner === 'player1').length;
const p2Wins = results.filter((r) => r.winner === 'player2').length;
const summary = { p1: P1, p2: P2, map: MAP, games: results.length, p1Wins, p2Wins, draws: results.length - p1Wins - p2Wins, seconds: Math.round((Date.now() - started) / 1000), settings: CFG };
say(JSON.stringify(summary));
try { const m = await import('../src/ai/extraHardAI.js'); if (m.searchStats.deep) say('search: ' + JSON.stringify(m.searchStats)); } catch {}
if (args.out) writeFileSync(args.out, JSON.stringify({ summary, results }, null, 1));
