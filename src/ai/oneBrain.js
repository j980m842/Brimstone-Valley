// The one brain: a small neural network that makes every choice in a game,
// from the first ban to the last move, the same way. Each map has its own,
// since the maps play so differently: they learned from about 90,000 recorded
// games and then from playing themselves on their own map.
//
// Its network looks at one moment (both boards as they stand, both boards
// after the rules have been played forward, the map, who acts first, what is
// left to pick) and says who wins from there. A second output says which hero
// and spot usually comes next in a draft.
//
// Draft: a first impression of every hero in every open spot, then the best
// ones with both teams filled out the way drafts usually go and the first two
// rounds played, over and over, dropping the weakest options as it goes. The
// last few are then judged by the other side's best answer to them as well, so
// it doesn't take a hero the next pick would punish.
// Battle: every legal move with the next round played, then the best ones
// against the next mover's best answer.
//
// Works for either side ('p1' or 'p2'). The networks are in oneBrainWeights/,
// one file per map, each loaded the first time its map is played.
import { executeRound } from '../battleEngine.js';
import { HEROES } from '../heroes.js';
import { processMove, makeEmptyMain, makeReserve, recomputeModifiers, keepMapEffect } from '../../shared/gameLogic.js';
import { draftActions, teamSize, omensForRound, OMEN_EFFECTS } from '../../shared/maps.js';
import { applyMapToNewGame } from '../../shared/mapSetup.js';
import { legalMoves, applyMove } from './extraHardAI.js';

const inBrowser = typeof window !== 'undefined';
const clockNow = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());
const other = (side) => (side === 'p1' ? 'p2' : 'p1');
const sideOf = (player) => (player === 'player2' || player === 'p2' ? 'p2' : 'p1');
const heroByName = new Map(HEROES.map((h) => [h.name, h]));

// Keeps the page responsive while it thinks, and says when time is up.
function makeClock(limitMs) {
  const start = clockNow();
  let rested = start;
  return {
    out: () => clockNow() - start > limitMs,
    async rest() {
      if (!inBrowser || clockNow() - rested < 16) return;
      await new Promise((resolve) => setTimeout(resolve, 0));
      rested = clockNow();
    },
  };
}

// ---- describing a moment (must match how the network was trained) ----

const MAPS = ['grand', 'skirmish', 'omens', 'queen', 'market'];
const ROWS = ['front', 'middle', 'back'];
const NUMBERS = 13; // numbers per hero
const EFFECTS_SHOWN = 6; // effects per hero
const PER = 1 + NUMBERS + EFFECTS_SHOWN;
const SLOTS = 22; // 9 tiles and 2 reserve spots a side
const GLOBALS = 20;
const POOL_BYTES = 16;
const SIZE = SLOTS * 2 * PER + GLOBALS + 2 * POOL_BYTES;

// Where a tile sits: own 0-8 as column * 3 + row (0 front), 9-10 reserve,
// then the enemy's the same way.
function slotOf(side, reserve, index, me) {
  const base = side === me ? 0 : 11;
  if (reserve) return base + 9 + Math.min(index, 1);
  return base + Math.floor(index / 3) * 3 + (side === 'p1' ? 2 - (index % 3) : index % 3);
}
const clamp8 = (v) => Math.max(-127, Math.min(127, Math.round(v)));

// A tile in brief.
function brief(tile) {
  if (!tile || !tile.hero) return null;
  const hero = tile.hero;
  const health = tile.currentHealth ?? hero.health;
  return {
    name: hero.name,
    health: Math.max(0, health),
    armor: tile.currentArmor ?? hero.armor,
    energy: tile.currentEnergy ?? hero.energy ?? 0,
    speed: tile.currentSpeed ?? hero.speed,
    power: tile.currentSpellPower ?? 0,
    casts: ROWS.map((r) => (tile._castsRemaining && typeof tile._castsRemaining[r] === 'number' ? tile._castsRemaining[r] : hero.spells?.[r]?.casts ?? 0)),
    effects: (tile.effects || []).filter(Boolean).map((e) => e.name),
    dead: !!tile._dead || health <= 0,
    minion: !!hero.isMinion,
    queen: !!hero._queen,
  };
}

// [side, reserve, index, brief] for everyone on both boards.
function boardOf(s) {
  const out = [];
  for (const side of ['p1', 'p2']) {
    (s[`${side}Main`] || []).forEach((t, i) => { const b = brief(t); if (b) out.push([side, false, i, b]); });
    (s[`${side}Reserve`] || []).forEach((t, i) => { const b = brief(t); if (b) out.push([side, true, i, b]); });
  }
  return out;
}

function writeTile(buf, at, t, row, ids) {
  const hero = heroByName.get(t.name);
  buf[at] = ids.hero.get(t.name) || 1;
  const spell = row < 3 && hero && hero.spells ? hero.spells[ROWS[row]] : null;
  const canCast = spell && t.casts[row] > 0 && t.energy + t.speed >= spell.cost;
  const numbers = [
    t.dead ? 0 : 1, t.dead ? 0 : t.health, t.armor, t.energy, t.speed, t.power * 4,
    t.casts[0], t.casts[1], t.casts[2], canCast ? 1 : 0, spell ? Math.max(0, spell.cost - t.energy) : 9,
    t.minion ? 1 : 0, t.queen ? 1 : 0,
  ];
  for (let i = 0; i < NUMBERS; i += 1) buf[at + 1 + i] = clamp8(numbers[i]) & 255;
  for (let i = 0; i < t.effects.length && i < EFFECTS_SHOWN; i += 1) buf[at + 1 + NUMBERS + i] = ids.effect.get(t.effects[i]) || 1;
}

// now / next: boards before and after looking ahead. info: { map, draft,
// first, round, looked, picks, bans, moves (left, by side), turn }.
function describe(now, next, info, pools, me, buf, ids) {
  buf.fill(0);
  [now, next].forEach((board, k) => {
    for (const [side, reserve, index, t] of board) {
      const row = reserve ? 3 : side === 'p1' ? 2 - (index % 3) : index % 3;
      writeTile(buf, (slotOf(side, reserve, index, me) * 2 + k) * PER, t, row, ids);
    }
  });
  let at = SLOTS * 2 * PER;
  buf[at + MAPS.indexOf(info.map)] = 1;
  buf[at + 5] = info.draft ? 1 : 0;
  buf[at + 6] = info.round;
  buf[at + 7] = info.looked;
  [me, other(me)].forEach((side, j) => {
    buf[at + 8 + j] = info.first === side ? 1 : 0;
    buf[at + 10 + j] = info.picks?.[side] || 0;
    buf[at + 12 + j] = info.bans?.[side] || 0;
    buf[at + 14 + j] = info.moves?.[side] || 0;
    buf[at + 16 + j] = info.turn === side ? 1 : 0;
  });
  at += GLOBALS;
  if (pools) {
    [me, other(me)].forEach((side, j) => {
      for (const name of pools[side] || []) {
        const i = (ids.hero.get(name) || 0) - 2;
        if (i >= 0) buf[at + j * POOL_BYTES + (i >> 3)] |= 1 << (i & 7);
      }
    });
  }
  return buf;
}

// ---- the network ----

function unpack({ data, scale }) {
  const raw = atob(data);
  const out = new Float32Array(raw.length / 2);
  for (let i = 0; i < out.length; i += 1) {
    const v = raw.charCodeAt(2 * i) | (raw.charCodeAt(2 * i + 1) << 8);
    out[i] = (v > 32767 ? v - 65536 : v) * scale;
  }
  return out;
}

export function makeNetwork(file) {
  const w = {};
  for (const name of Object.keys(file.layers)) w[name] = unpack(file.layers[name]);
  const { emb: E, fx: F, tile: T, whole: A, last: H } = file.sizes;
  const { numberScale, globalScale } = file;
  const ids = {
    hero: new Map(file.heroes.map((n, i) => [n, i + 2])), // 0 empty, 1 anyone else
    effect: new Map(file.effects.map((n, i) => [n, i + 2])),
  };
  const IN = 2 * (E + NUMBERS + F);
  const input = new Float32Array(IN);
  const z1 = new Float32Array(T);
  const z2 = new Float32Array(T);
  const whole = new Float32Array(A);
  const pool = new Float32Array(2 * E);
  const hidden = new Float32Array(64);
  // By input, so zeros can be skipped.
  const byInput = new Float32Array(IN * T);
  for (let i = 0; i < T; i += 1) for (let j = 0; j < IN; j += 1) byInput[j * T + i] = w['t1.weight'][i * IN + j];

  // Reads a described moment into `whole`.
  const read = (x) => {
    whole.fill(0);
    for (let s = 0; s < SLOTS; s += 1) {
      const at = s * 2 * PER;
      if (!x[at] && !x[at + PER]) continue;
      input.fill(0);
      for (let b = 0; b < 2; b += 1) {
        const o = at + b * PER;
        const to = b * (E + NUMBERS + F);
        const id = x[o] * E;
        for (let i = 0; i < E; i += 1) input[to + i] = w['emb.weight'][id + i];
        for (let i = 0; i < NUMBERS; i += 1) { const v = x[o + 1 + i]; input[to + E + i] = (v > 127 ? v - 256 : v) * numberScale[i]; }
        for (let k = 0; k < EFFECTS_SHOWN; k += 1) {
          const f = Math.min(x[o + 1 + NUMBERS + k], 127) * F;
          if (f) for (let i = 0; i < F; i += 1) input[to + E + NUMBERS + i] += w['fx.weight'][f + i];
        }
      }
      for (let i = 0; i < T; i += 1) z1[i] = w['t1.bias'][i] + w.pos[s * T + i];
      for (let j = 0; j < IN; j += 1) {
        const v = input[j];
        if (v) { const o = j * T; for (let i = 0; i < T; i += 1) z1[i] += v * byInput[o + i]; }
      }
      for (let i = 0; i < T; i += 1) if (z1[i] < 0) z1[i] = 0;
      for (let i = 0; i < T; i += 1) {
        let v = w['t2.bias'][i];
        const o = i * T;
        for (let j = 0; j < T; j += 1) v += w['t2.weight'][o + j] * z1[j];
        z2[i] = v;
      }
      for (let t = 0; t < T; t += 1) {
        const v = z2[t];
        if (v > 0) { const o = (s * T + t) * A; for (let i = 0; i < A; i += 1) whole[i] += v * w.W[o + i]; }
      }
    }
    let at = SLOTS * 2 * PER;
    for (let i = 0; i < A; i += 1) whole[i] += w['g.bias'][i];
    for (let j = 0; j < GLOBALS; j += 1) {
      const v = x[at + j] * globalScale[j];
      if (v) for (let i = 0; i < A; i += 1) whole[i] += v * w['g.weight'][i * GLOBALS + j];
    }
    at += GLOBALS;
    pool.fill(0);
    let any = false;
    for (let b = 0; b < 2; b += 1) {
      for (let i = 0; i < POOL_BYTES * 8; i += 1) {
        if ((x[at + b * POOL_BYTES + (i >> 3)] >> (i & 7)) & 1) {
          any = true;
          for (let e = 0; e < E; e += 1) pool[b * E + e] += 0.1 * w['emb.weight'][(i + 2) * E + e];
        }
      }
    }
    if (any) for (let i = 0; i < A; i += 1) for (let j = 0; j < 2 * E; j += 1) whole[i] += w['pl.weight'][i * 2 * E + j] * pool[j];
    for (let i = 0; i < A; i += 1) if (whole[i] < 0) whole[i] = 0;
  };

  return {
    ids,
    // How well this moment looks for the side it was described for.
    value(x) {
      read(x);
      let v = w['h2.bias'][0];
      for (let i = 0; i < H; i += 1) {
        let q = w['h1.bias'][i];
        for (let j = 0; j < A; j += 1) q += w['h1.weight'][i * A + j] * whole[j];
        if (q > 0) v += q * w['h2.weight'][i];
      }
      return v;
    },
    // How likely each hero (by number) and place (0-10 own spots, 11 a ban) is next.
    likely(x, heroes, places) {
      read(x);
      for (let i = 0; i < 64; i += 1) {
        let v = w['p1.bias'][i];
        for (let j = 0; j < A; j += 1) v += w['p1.weight'][i * A + j] * whole[j];
        hidden[i] = v > 0 ? v : 0;
      }
      const out = [];
      for (const h of heroes) {
        for (const p of places) {
          let v = w['p2.bias'][h * 12 + p];
          const o = (h * 12 + p) * 64;
          for (let i = 0; i < 64; i += 1) v += w['p2.weight'][o + i] * hidden[i];
          out.push(v);
        }
      }
      return out;
    },
  };
}

const WEIGHT_FILES = {
  grand: () => import('./oneBrainWeights/grand.js'),
  skirmish: () => import('./oneBrainWeights/skirmish.js'),
  omens: () => import('./oneBrainWeights/omens.js'),
  queen: () => import('./oneBrainWeights/queen.js'),
  market: () => import('./oneBrainWeights/market.js'),
};
const networks = {}; // by map, once asked for
export function brainReady(map) {
  const id = WEIGHT_FILES[map] ? map : 'grand';
  if (!networks[id]) {
    networks[id] = WEIGHT_FILES[id]()
      .then((m) => makeNetwork(m.WEIGHTS))
      .catch((error) => { delete networks[id]; throw error; }); // try again next time
  }
  return networks[id];
}

// ---- the rules, played forward ----

const isAlive = (t) => !!(t && t.hero && !t._dead && !(typeof t.currentHealth === 'number' && t.currentHealth <= 0));
const BOARDS = ['p1Main', 'p2Main', 'p1Reserve', 'p2Reserve'];
const emptyBoards = () => ({ p1Main: makeEmptyMain('player1'), p2Main: makeEmptyMain('player2'), p1Reserve: makeReserve('player1'), p2Reserve: makeReserve('player2') });
const copyRow = (row) => (row || []).map((t) => (t && t.hero ? structuredClone(t) : { ...t }));
const copyBoards = (s) => ({ p1Main: copyRow(s.p1Main), p2Main: copyRow(s.p2Main), p1Reserve: copyRow(s.p1Reserve), p2Reserve: copyRow(s.p2Reserve), last: s.last || null });

// A hero as it stands on a tile when the battle starts (kept, since the same
// hero and tile come up many times in one draft).
const startingTiles = new Map();
const newDraft = () => ({ phase: 'draft', step: 0, roundNumber: 0, mapId: 'grand', availableHeroes: [], bans: [], priorityPlayer: 'player1', gameMode: 'classic', ...emptyBoards() });
async function startingTile({ name, reserve, index, queen }, side) {
  const key = `${name}|${side}|${reserve ? 'R' : ''}${index}|${queen ? 'throne' : ''}`;
  if (!startingTiles.has(key)) {
    let s;
    if (queen) {
      s = await processMove(applyMapToNewGame(newDraft(), 'queen'), { type: 'startBattle' });
    } else {
      const hero = structuredClone(heroByName.get(name));
      if (hero.fixedPositional) hero._startingRow = reserve ? 'reserve' : ROWS[side === 'p1' ? 2 - (index % 3) : index % 3];
      s = await processMove(newDraft(), { type: 'draftHero', hero, player: side === 'p1' ? 'player1' : 'player2', tileIndex: index, tileType: reserve ? 'reserve' : 'main' });
      s = await processMove(s, { type: 'startBattle' });
    }
    const tile = s[`${side}${reserve ? 'Reserve' : 'Main'}`][index];
    startingTiles.set(key, { text: JSON.stringify(tile), brief: brief(tile) });
  }
  return startingTiles.get(key);
}

// Both teams standing where they were placed.
async function standing(teams) {
  const out = [];
  for (const side of ['p1', 'p2']) for (const h of teams[side]) out.push([side, h.reserve, h.index, (await startingTile(h, side)).brief]);
  return out;
}

function applyOmens(boards, round) {
  const omens = omensForRound(round);
  for (const key of BOARDS) {
    for (const tile of boards[key]) {
      if (tile && tile.hero && tile.hero._mapEffect) delete tile.hero._mapEffect;
      if (tile && Array.isArray(tile.effects) && tile.effects.some((e) => e && e._mapEffect)) {
        tile.effects = tile.effects.filter((e) => !(e && e._mapEffect));
        try { recomputeModifiers(tile); } catch (e) { /* ignore */ }
      }
    }
  }
  for (const [player, key] of [['player1', 'p1Main'], ['player2', 'p2Main']]) {
    for (const kind of ['blessing', 'curse']) {
      const tile = boards[key][omens[player][kind]];
      if (!isAlive(tile)) continue;
      tile.effects = (tile.effects || []).filter((e) => !(e && e._mapEffect));
      tile.hero._mapEffect = { ...OMEN_EFFECTS[kind] };
      keepMapEffect(tile);
    }
  }
}

// null while the game goes on, else 'p1', 'p2' or 'draw'. The battle engine
// decides: heroes in reserve don't keep a side in the game.
const winnerOf = (s) => s.win || null;

async function playRound(state, round, first, map) {
  const s = copyBoards(state);
  if (map === 'omens') applyOmens(s, round);
  const r = await executeRound({
    p1Board: s.p1Main, p2Board: s.p2Main, p1Reserve: s.p1Reserve, p2Reserve: s.p2Reserve,
    addLog: null, priorityPlayer: first === 'p1' ? 'player1' : 'player2', roundNumber: round, lastCastActionBySide: s.last, gameMode: 'classic',
  }, {
    castDelayMs: 0, postEffectDelayMs: 0, reactionDelayMs: 0, postCastDelayMs: 0, speedMultiplier: 1, onStep: null, quiet: true, realtimeDelays: false,
  });
  return { p1Main: r.p1Board, p2Main: r.p2Board, p1Reserve: r.p1Reserve, p2Reserve: r.p2Reserve, last: r.lastCastActionBySide || s.last,
    win: r.winner === 'player1' ? 'p1' : r.winner === 'player2' ? 'p2' : r.winner ? 'draw' : null };
}

// The first two rounds of a drafted game, nobody moving.
async function playOpening(teams, first, map) {
  const start = { ...emptyBoards(), last: null };
  for (const side of ['p1', 'p2']) {
    for (const h of teams[side]) start[`${side}${h.reserve ? 'Reserve' : 'Main'}`][h.index] = JSON.parse((await startingTile(h, side)).text);
  }
  let s = start;
  for (let n = 1; n <= 2 && !winnerOf(s); n += 1) s = await playRound(s, n, n === 1 ? first : other(first), map);
  return { now: start, next: s };
}

// ---- judging a moment ----

const bufA = new Uint8Array(SIZE);
const bufB = new Uint8Array(SIZE);
// How good a moment is for `me`: seen from both sides, so it is always fair.
function judge(net, now, next, info, pools, me) {
  return (net.value(describe(now, next, info, pools, me, bufA, net.ids)) - net.value(describe(now, next, info, pools, other(me), bufB, net.ids))) / 2;
}
const chance = (v) => 1 / (1 + Math.exp(-v));
const luck = () => -Math.log(-Math.log(Math.random() + 1e-12) + 1e-12);

// ---- drafting ----
// draft: { map, first, actions, i, teams: { p1: [{ name, reserve, index, queen }], p2 }, pools: { p1: [names], p2 }, shared }

const drafter = (d) => sideOf(d.actions[d.i].player);
function draftInfo(d) {
  const info = { map: d.map, draft: true, first: d.first, round: 0, looked: d.i < d.actions.length ? 0 : 2, picks: { p1: 0, p2: 0 }, bans: { p1: 0, p2: 0 }, turn: d.actions[d.i] ? drafter(d) : null };
  for (const a of d.actions.slice(d.i)) info[a.type === 'ban' ? 'bans' : 'picks'][sideOf(a.player)] += 1;
  return info;
}

function openSpots(d, side) {
  const size = teamSize(d.map);
  const mine = d.teams[side];
  const taken = new Set(mine.map((h) => `${h.reserve ? 'R' : ''}${h.index}`));
  const spots = [];
  if (mine.filter((h) => !h.reserve).length < size.main) for (let i = 0; i < 9; i += 1) if (!taken.has(`${i}`)) spots.push({ reserve: false, index: i });
  if (mine.filter((h) => h.reserve).length < size.reserve) spots.push({ reserve: true, index: taken.has('R0') ? 1 : 0 });
  return spots;
}

function draftOptions(d) {
  const side = drafter(d);
  const pool = d.pools[side];
  const without = (name) => {
    const left = pool.filter((n) => n !== name);
    return d.shared ? { p1: left, p2: left } : { ...d.pools, [side]: left };
  };
  if (d.actions[d.i].type === 'ban') return pool.map((name) => ({ name, after: { ...d, pools: without(name), i: d.i + 1 } }));
  const spots = openSpots(d, side);
  return pool.flatMap((name) => spots.map((spot) => ({
    name, spot, after: { ...d, teams: { ...d.teams, [side]: [...d.teams[side], { name, ...spot }] }, pools: without(name), i: d.i + 1 },
  })));
}

// The rest of the draft, the way it usually goes from here (a little
// different each time): both sides' likely bans, picks and spots.
// It can stop early, at action number `stop`.
async function fillOut(net, start, stop = Infinity) {
  const d = { ...start, teams: { p1: [...start.teams.p1], p2: [...start.teams.p2] } };
  const p1 = [...start.pools.p1];
  d.pools = start.shared ? { p1, p2: p1 } : { p1, p2: [...start.pools.p2] };
  const board = await standing(d.teams);
  for (; d.i < d.actions.length && d.i < stop; d.i += 1) {
    const side = drafter(d);
    const pool = d.pools[side];
    if (!pool.length) continue;
    const ban = d.actions[d.i].type === 'ban';
    const spots = ban ? [null] : openSpots(d, side);
    if (!spots.length) continue;
    const places = spots.map((sp) => (sp ? slotOf(side, sp.reserve, sp.index, side) : 11));
    const scores = net.likely(describe(board, board, draftInfo(d), d.pools, side, bufA, net.ids), pool.map((n) => (net.ids.hero.get(n) || 129) - 2), places);
    let best = 0;
    let bestScore = -Infinity;
    scores.forEach((v, j) => { const q = v + luck(); if (q > bestScore) { bestScore = q; best = j; } });
    const [name] = pool.splice(Math.floor(best / places.length), 1);
    if (ban) continue;
    const hero = { name, ...spots[best % places.length] };
    d.teams[side].push(hero);
    board.push([side, hero.reserve, hero.index, (await startingTile(hero, side)).brief]);
  }
  return d;
}

// How many options stay in, and how many finished drafts each is tried in.
const DRAFT_LOOKS = [[24, 4], [12, 8], [5, 16]];
const FIRST_IMPRESSION_COUNTS = 6; // as much as this many finished drafts

// One finished draft from here with its first two rounds played: `me`'s chance.
async function tryFinish(net, d, me) {
  const end = await fillOut(net, d);
  const { now, next } = await playOpening(end.teams, end.first, end.map);
  return chance(judge(net, boardOf(now), boardOf(next), draftInfo(end), end.pools, me));
}

// The other side's most damaging next pick: every hero in every open spot, the
// worst ones for `me` tried in more finished drafts. Returns `me`'s chance
// after it, or null if they don't pick again or time ran out first.
const ANSWER_LOOKS = [[24, 2], [8, 4], [3, 8]];
const ANSWER_IMPRESSION_COUNTS = 4;
async function chanceAfterBestAnswer(net, d, me, clock) {
  const foe = other(me);
  let at = d.i;
  while (at < d.actions.length && !(d.actions[at].type === 'pick' && sideOf(d.actions[at].player) === foe)) at += 1;
  if (at >= d.actions.length) return null;
  // With other choices in between, two likely ways those could go.
  const ways = at === d.i ? 1 : 2;
  let total = 0;
  let count = 0;
  for (let n = 0; n < ways; n += 1) {
    const from = at === d.i ? d : await fillOut(net, d, at);
    let answers = draftOptions(from);
    if (!answers.length) continue;
    for (const o of answers) {
      const board = await standing(o.after.teams);
      o.total = chance(judge(net, board, board, draftInfo(o.after), o.after.pools, foe)) * ANSWER_IMPRESSION_COUNTS;
      o.count = ANSWER_IMPRESSION_COUNTS;
      await clock.rest();
    }
    const byWorth = (a, b) => b.total / b.count - a.total / a.count;
    answers.sort(byWorth);
    for (const [keep, times] of ANSWER_LOOKS) {
      answers = answers.slice(0, Math.ceil(keep / Math.sqrt(ways)));
      for (let t = 0; t < times; t += 1) {
        for (const o of answers) {
          if (clock.out()) return count ? total / count : null;
          o.total += await tryFinish(net, o.after, foe);
          o.count += 1;
          await clock.rest();
        }
      }
      answers.sort(byWorth);
    }
    total += 1 - answers[0].total / answers[0].count;
    count += 1;
  }
  return count ? total / count : null;
}

// answer: { weight, top }: how much the best answer counts, for how many picks.
async function chooseDraft(net, d, timeLimitMs, answer) {
  const me = drafter(d);
  const clock = makeClock(timeLimitMs);
  let options = draftOptions(d);
  if (options.length < 2) return options[0] || null;
  for (const o of options) {
    const board = await standing(o.after.teams);
    o.total = chance(judge(net, board, board, draftInfo(o.after), o.after.pools, me)) * FIRST_IMPRESSION_COUNTS;
    o.count = FIRST_IMPRESSION_COUNTS;
    await clock.rest();
  }
  const byWorth = (a, b) => b.total / b.count - a.total / a.count;
  options.sort(byWorth);
  for (const [keep, times] of DRAFT_LOOKS) {
    options = options.slice(0, keep);
    for (let n = 0; n < times; n += 1) {
      for (const o of options) {
        if (clock.out()) break;
        o.total += await tryFinish(net, o.after, me);
        o.count += 1;
        await clock.rest();
      }
    }
    options.sort(byWorth);
  }
  if (!answer) return options[0];
  options = options.slice(0, answer.top);
  for (const o of options) {
    const after = await chanceAfterBestAnswer(net, o.after, me, clock);
    if (after === null) return options[0];
    o.worth = (1 - answer.weight) * (o.total / o.count) + answer.weight * after;
  }
  return options.sort((a, b) => b.worth - a.worth)[0];
}

// ---- battle ----
// battle: { map, s (boards), round (the next one), first (who acts first in it), sequence, i }

const WON = 9; // surer than the network ever is
function battleOptions(b) {
  const side = b.sequence[b.i];
  return legalMoves(b.s, side).map((move) => ({ move, after: { ...b, s: move.skip ? b.s : { ...applyMove(b.s, side, move), last: b.s.last }, i: b.i + 1 } }));
}
async function worth(net, b, me) {
  const next = await playRound(b.s, b.round, b.first, b.map);
  const winner = winnerOf(next);
  if (winner) return winner === 'draw' ? 0 : winner === me ? WON : -WON;
  const info = { map: b.map, draft: false, first: b.first, round: b.round, looked: 1, moves: { p1: 0, p2: 0 }, turn: b.sequence[b.i] || null };
  for (const side of b.sequence.slice(b.i)) info.moves[side] += 1;
  return judge(net, boardOf(b.s), boardOf(next), info, null, me);
}

async function chooseBattle(net, b, timeLimitMs) {
  const me = b.sequence[b.i];
  const clock = makeClock(timeLimitMs);
  const options = battleOptions(b);
  if (options.length < 2) return options[0] || null;
  for (const o of options) { o.value = await worth(net, o.after, me); await clock.rest(); }
  options.sort((x, y) => y.value - x.value);

  // The last mover: play the best ones again, since dice can fall differently.
  if (b.i + 1 >= b.sequence.length) {
    const top = options.slice(0, 12).map((o) => ({ ...o, total: o.value, count: 1 }));
    for (let n = 0; n < 2; n += 1) {
      for (const o of top) {
        if (clock.out()) break;
        o.total += await worth(net, o.after, me);
        o.count += 1;
        await clock.rest();
      }
    }
    return top.sort((x, y) => y.total / y.count - x.total / x.count)[0];
  }

  // Otherwise: the best ones, each with the next mover's best answer.
  let best = null;
  for (const o of options.slice(0, 8)) {
    const sign = o.after.sequence[o.after.i] === me ? 1 : -1;
    let answer = -Infinity;
    let unfinished = false;
    for (const a of battleOptions(o.after)) {
      if (clock.out() && best) { unfinished = true; break; }
      answer = Math.max(answer, sign * await worth(net, a.after, me));
      await clock.rest();
      if (sign < 0 && best && -answer < best.value) break; // already worse than the best
    }
    if (unfinished) break;
    const value = sign * answer;
    if (!best || value > best.value) best = { ...o, value };
  }
  return best;
}

// ---- what the game calls ----

// state: the boards, plus { mapId, marketTeams, priorityPlayer, actions, step }
function draftFrom(state, side, type, poolNames) {
  const map = state.mapId || 'grand';
  const teams = { p1: [], p2: [] };
  for (const s of ['p1', 'p2']) {
    (state[`${s}Main`] || []).forEach((t, index) => { if (t && t.hero) teams[s].push({ name: t.hero.name, reserve: false, index, queen: !!t.hero._queen }); });
    (state[`${s}Reserve`] || []).forEach((t, index) => { if (t && t.hero) teams[s].push({ name: t.hero.name, reserve: true, index, queen: false }); });
  }
  const shared = !state.marketTeams;
  let pools = { p1: poolNames, p2: poolNames };
  if (!shared) {
    const left = (s, player) => {
      const placed = new Set(teams[s].map((h) => h.name));
      return (state.marketTeams[player] || []).map((h) => h.name).filter((n) => !placed.has(n));
    };
    pools = { p1: left('p1', 'player1'), p2: left('p2', 'player2') };
  }
  const actions = state.actions || draftActions(map, { noBans: !!state.noBans });
  const i = Number(state.step || 0);
  if (!actions[i] || actions[i].type !== type || sideOf(actions[i].player) !== side) throw new Error('not this side\'s turn in the draft');
  const first = state.priorityPlayer ? sideOf(state.priorityPlayer) : (Math.random() < 0.5 ? 'p1' : 'p2');
  return { map, first, actions, i, teams, pools, shared };
}

export async function brainBan(pool, state, side, timeLimitMs, answer = null) {
  const choice = await chooseDraft(await brainReady(state.mapId), draftFrom(state, side, 'ban', pool.map((h) => h.name)), timeLimitMs, answer);
  return choice && pool.find((h) => h.name === choice.name);
}

export async function brainPick(pool, state, side, timeLimitMs, answer = null) {
  const choice = await chooseDraft(await brainReady(state.mapId), draftFrom(state, side, 'pick', pool.map((h) => h.name)), timeLimitMs, answer);
  const hero = choice && pool.find((h) => h.name === choice.name);
  return hero ? { hero, slotIndex: choice.spot.index, slotType: choice.spot.reserve ? 'reserve' : 'main' } : null;
}

// state: the boards after a round, plus { roundNumber (rounds played), mapId,
// lastCastActionBySide }. Returns { sourceId, destinationId } or { skip: true }.
export async function brainMove(state, side, phase, timeLimitMs) {
  const sequence = phase.sequence.map(sideOf);
  if (sequence[phase.index] !== side) throw new Error('not this side\'s turn to move');
  const choice = await chooseBattle(await brainReady(state.mapId), {
    map: state.mapId || 'grand',
    s: { p1Main: state.p1Main, p2Main: state.p2Main, p1Reserve: state.p1Reserve || [], p2Reserve: state.p2Reserve || [], last: state.lastCastActionBySide || null },
    round: Number(state.roundNumber || 0) + 1,
    first: other(sequence[0]), // priority passes to the other side after this
    sequence,
    i: Number(phase.index || 0),
  }, timeLimitMs);
  return choice ? choice.move : { skip: true };
}
