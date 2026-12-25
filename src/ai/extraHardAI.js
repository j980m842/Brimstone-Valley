/**
 * Extra Hard computer.
 *
 * Instead of guessing with a formula, it plays the real battle engine forward:
 * for each move it is thinking about, it runs the coming round exactly as the
 * game would (same spells, targeting, effects and priority) and looks at who
 * is left standing and how hurt they are. It assumes the other player answers
 * with their best reply when they still have a move to make.
 *
 * Every function works for either side ('p1' or 'p2'); the exported
 * functions used by the game play as player 2.
 */

import { executeRound } from '../battleEngine.js';
import { deepClone, keepMapEffect, recomputeModifiers, indexToRow } from '../../shared/gameLogic.js';
import { omensForRound, OMEN_EFFECTS, teamSize } from '../../shared/maps.js';
import { evaluateHeroPoints } from './easyAI.js';
import { HERO_WIN_RATES } from './heroWinRates.js';
import { MNEMOS_WEIGHTS } from './mnemosWeights.js';
import { brainPick, brainBan } from './draftBrain.js';
import { boardPick, boardBan, BOARD_DRAFT_MAPS } from './boardDrafter.js';

// ---- tuning ----
const WIN_SCORE = 10000;
// How hard it thinks. Each computer level passes its own copy (see computers.js).
export const DEFAULT_SETTINGS = {
  rootKeep: 6,          // own moves kept after the first look at every move (0 = first look only)
  replyKeep: 4,         // opponent replies tried for each of those (plus skipping)
  laterOwnKeep: 2,      // own later moves this phase tried (plus skipping)
  secondRoundWeight: 0.5, // also play the round after (nobody moving) and blend it in
  lookRounds: 1,        // how many rounds after that to play (nobody moving)
  timeLimitMs: 2500,    // stop thinking deeper after this long
  draftHeroKeep: 8,
  draftSlotKeep: 3,
  draftSimulate: true,  // play out the opening rounds when choosing picks
};
export const SETTINGS = DEFAULT_SETTINGS;
const cfgOf = (options) => ({ ...DEFAULT_SETTINGS, ...(options || {}) });
// options.onMap: { mapId: { ...settings } } changes the settings on one map
// only (used to keep each rival stronger than the one below it on every map).
const forMap = (cfg, mapId) => (cfg.onMap && mapId && cfg.onMap[mapId] ? { ...cfg, ...cfg.onMap[mapId] } : cfg);

const inBrowser = typeof window !== 'undefined';
const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());
const yieldToPage = () => new Promise((resolve) => setTimeout(resolve, 0));

const other = (side) => (side === 'p1' ? 'p2' : 'p1');
const playerOf = (side) => (side === 'p1' ? 'player1' : 'player2');
const sideOf = (player) => (player === 'player2' || player === 'p2' ? 'p2' : 'p1');

const isAlive = (tile) => !!(tile && tile.hero && !tile._dead
  && !(typeof tile.currentHealth === 'number' && tile.currentHealth <= 0));
const countsTowardMainLimit = (tile) => !!(tile && tile.hero && !tile._dead && !tile._revivedExtra && tile.hero.isMinion !== true);
const isShackled = (tile) => !!(tile && Array.isArray(tile.effects) && tile.effects.some((e) => e && e.preventMovement));

// ---- how much a hero is worth ----

const winRateOf = (hero) => {
  const rate = HERO_WIN_RATES[hero?.name];
  return typeof rate === 'number' ? rate : 0.5;
};

// A living hero is worth a base amount (higher for heroes that win more),
// plus its remaining health and armor.
const heroWorth = (hero) => 12 + 30 * (winRateOf(hero) - 0.5);

function tileValue(tile) {
  if (!isAlive(tile)) return 0;
  const hero = tile.hero;
  const health = Number(tile.currentHealth ?? hero.health ?? 0);
  const armor = Number(tile.currentArmor ?? hero.armor ?? 0);
  let value = heroWorth(hero) + health + armor * 2;
  if (hero.isMinion || tile._revivedExtra) value *= 0.3;
  if (hero._queen) value *= 3; // The Throne: losing her loses the game
  return value;
}

function sideValue(state, side) {
  let total = 0;
  for (const tile of state[`${side}Main`] || []) total += tileValue(tile);
  for (const tile of state[`${side}Reserve`] || []) total += tileValue(tile);
  return total;
}

const sideHasLivingHero = (state, side) => [...(state[`${side}Main`] || []), ...(state[`${side}Reserve`] || [])].some(isAlive);

// Learned scoring (Mnemos): what each hero is worth alive in each row, plus
// health, armor, minions and priority, fitted to thousands of recorded games.
function learnedSideValue(state, side) {
  const W = MNEMOS_WEIGHTS;
  let total = 0;
  const add = (tile, rowIndex) => {
    if (!isAlive(tile)) return;
    const hero = tile.hero;
    if (hero.isMinion || tile._revivedExtra) { total += W.minion; return; }
    const rows = W.rows[hero.name];
    total += rows ? Number(rows[rowIndex] || 0) : 0;
    total += W.health * Number(tile.currentHealth ?? hero.health ?? 0);
    total += W.armor * Number(tile.currentArmor ?? hero.armor ?? 0);
    if (hero._queen) total += 2; // The Throne: losing her loses the game
  };
  (state[`${side}Main`] || []).forEach((tile, i) => add(tile, indexToRow(i, side)));
  (state[`${side}Reserve`] || []).forEach((tile) => add(tile, 3));
  return total;
}

export function evaluate(state, side, cfg = null) {
  const winner = state.winner || null;
  if (winner) {
    if (winner === 'draw') return 0;
    return sideOf(winner) === side ? WIN_SCORE : -WIN_SCORE;
  }
  if (cfg && cfg.learned) {
    const prio = state.priorityPlayer ? (sideOf(state.priorityPlayer) === side ? 1 : -1) : 0;
    return learnedSideValue(state, side) - learnedSideValue(state, other(side)) + MNEMOS_WEIGHTS.priority * prio;
  }
  return sideValue(state, side) - sideValue(state, other(side));
}

// ---- moves ----

const SKIP = { skip: true };

export function legalMoves(state, side) {
  const main = state[`${side}Main`] || [];
  const reserve = state[`${side}Reserve`] || [];
  const spots = [
    ...main.map((tile, index) => ({ id: `${side}:${index}`, tile, reserve: false })),
    ...reserve.map((tile, index) => ({ id: `${side}Reserve:${index}`, tile, reserve: true })),
  ];
  const mainCount = main.filter(countsTowardMainLimit).length;
  const moves = [];
  const seen = new Set();
  for (const src of spots) {
    if (!isAlive(src.tile) || isShackled(src.tile)) continue;
    for (const dst of spots) {
      if (dst.id === src.id || isShackled(dst.tile)) continue;
      if (dst.reserve && src.tile.hero.isBoss) continue;
      if (src.reserve && !dst.reserve && !countsTowardMainLimit(dst.tile) && mainCount >= 5) continue;
      // Swapping two heroes is the same move whichever one is dragged.
      const key = isAlive(dst.tile) ? [src.id, dst.id].sort().join('|') : `${src.id}>${dst.id}`;
      if (seen.has(key)) continue;
      seen.add(key);
      moves.push({ sourceId: src.id, destinationId: dst.id });
    }
  }
  moves.push(SKIP);
  return moves;
}

function parseId(id) {
  const [board, index] = String(id).split(':');
  const reserve = board.endsWith('Reserve');
  return { key: reserve ? `${board.slice(0, 2)}Reserve` : `${board}Main`, index: Number(index) };
}

export function applyMove(state, side, move) {
  if (!move || move.skip || move.sourceId === move.destinationId) return state;
  const src = parseId(move.sourceId);
  const dst = parseId(move.destinationId);
  const next = { ...state };
  next[src.key] = [...state[src.key]];
  if (dst.key !== src.key) next[dst.key] = [...state[dst.key]];
  const a = next[src.key][src.index] ? deepClone(next[src.key][src.index]) : next[src.key][src.index];
  const b = next[dst.key][dst.index] ? deepClone(next[dst.key][dst.index]) : next[dst.key][dst.index];
  next[src.key][src.index] = b;
  next[dst.key][dst.index] = a;
  // The game marks both heroes as moved (Pay The Toll hurts heroes that moved).
  if (a && a.hero) a.hero._movedThisMovementPhase = true;
  if (b && b.hero) b.hero._movedThisMovementPhase = true;
  return next;
}

// What the game sends for "skip this move".
export function skipDecision(state, side) {
  const main = state[`${side}Main`] || [];
  const reserve = state[`${side}Reserve`] || [];
  const mainIndex = main.findIndex((tile) => tile && tile.hero && !tile._dead);
  if (mainIndex !== -1) return { sourceId: `${side}:${mainIndex}`, destinationId: `${side}:${mainIndex}` };
  const reserveIndex = reserve.findIndex((tile) => tile && tile.hero && !tile._dead);
  if (reserveIndex !== -1) return { sourceId: `${side}Reserve:${reserveIndex}`, destinationId: `${side}Reserve:${reserveIndex}` };
  return { sourceId: `${side}:0`, destinationId: `${side}:0` };
}

// ---- playing a round forward ----

function applyOmens(boards, roundNumber) {
  const omens = omensForRound(roundNumber);
  for (const key of ['p1Main', 'p2Main', 'p1Reserve', 'p2Reserve']) {
    (boards[key] || []).forEach((tile) => {
      if (tile && tile.hero && tile.hero._mapEffect) delete tile.hero._mapEffect;
      if (tile && Array.isArray(tile.effects) && tile.effects.some((e) => e && e._mapEffect)) {
        tile.effects = tile.effects.filter((e) => !(e && e._mapEffect));
        try { recomputeModifiers(tile); } catch (e) { /* ignore */ }
      }
    });
  }
  for (const [player, key] of [['player1', 'p1Main'], ['player2', 'p2Main']]) {
    for (const kind of ['blessing', 'curse']) {
      const tile = (boards[key] || [])[omens[player][kind]];
      if (!isAlive(tile)) continue;
      tile.effects = (tile.effects || []).filter((e) => !(e && e._mapEffect));
      tile.hero._mapEffect = { ...OMEN_EFFECTS[kind] };
      keepMapEffect(tile);
    }
  }
}

let simulatedRounds = 0;
export const simulatedRoundCount = () => simulatedRounds;
// How much of the deeper search finishes in time (for testing).
export const searchStats = { deep: 0, finishedRoots: 0, keptRoots: 0 };

// Play one round. state.priorityPlayer is who has priority in this round.
async function playRound(state) {
  const boards = {
    p1Main: deepClone(state.p1Main || []),
    p2Main: deepClone(state.p2Main || []),
    p1Reserve: deepClone(state.p1Reserve || []),
    p2Reserve: deepClone(state.p2Reserve || []),
  };
  const roundNumber = Number(state.roundNumber || 0) + 1;
  if (state.mapId === 'omens') applyOmens(boards, roundNumber);
  simulatedRounds += 1;
  const result = await executeRound({
    p1Board: boards.p1Main,
    p2Board: boards.p2Main,
    p1Reserve: boards.p1Reserve,
    p2Reserve: boards.p2Reserve,
    addLog: null,
    priorityPlayer: state.priorityPlayer || 'player1',
    roundNumber,
    lastCastActionBySide: state.lastCastActionBySide || null,
    gameMode: 'classic',
  }, {
    castDelayMs: 0, postEffectDelayMs: 0, reactionDelayMs: 0, postCastDelayMs: 0,
    speedMultiplier: 1, onStep: null, quiet: true, realtimeDelays: false,
  });
  const next = {
    p1Main: result.p1Board,
    p2Main: result.p2Board,
    p1Reserve: result.p1Reserve,
    p2Reserve: result.p2Reserve,
    priorityPlayer: result.priorityPlayer || state.priorityPlayer,
    lastCastActionBySide: result.lastCastActionBySide || state.lastCastActionBySide || null,
    roundNumber,
    mapId: state.mapId || null,
    winner: result.winner || null,
  };
  if (!next.winner) {
    const a = sideHasLivingHero(next, 'p1');
    const b = sideHasLivingHero(next, 'p2');
    if (!a || !b) next.winner = a ? 'player1' : (b ? 'player2' : 'draw');
  }
  return next;
}

// Score a position once everyone has moved: play the round, and (blended in)
// the round after it with nobody moving.
async function scoreAfterRound(state, side, cfg = DEFAULT_SETTINGS) {
  const first = await playRound(state);
  const firstScore = evaluate(first, side, cfg);
  const weight = cfg.secondRoundWeight;
  const extra = Math.max(1, Number(cfg.lookRounds || 1));
  if (first.winner || !(weight > 0)) return firstScore;
  // Keep playing with nobody moving (priority swaps each round) to see where it leads.
  let later = first;
  for (let i = 0; i < extra && !later.winner; i += 1) {
    later = await playRound({ ...later, priorityPlayer: later.priorityPlayer === 'player1' ? 'player2' : 'player1' });
  }
  return (1 - weight) * firstScore + weight * evaluate(later, side, cfg);
}

// ---- quick guess used to order moves before playing them out ----

function quickScore(state, side) {
  const score = (s) => {
    const isP2 = s === 'p2';
    const enemyMain = state[`${other(s)}Main`] || [];
    const enemyReserve = state[`${other(s)}Reserve`] || [];
    const allyMain = state[`${s}Main`] || [];
    const allyReserve = state[`${s}Reserve`] || [];
    let total = 0;
    allyMain.forEach((tile, index) => {
      if (isAlive(tile)) total += evaluateHeroPoints(tile.hero, index, isP2, enemyMain, enemyReserve, allyMain, allyReserve, tile);
    });
    allyReserve.forEach((tile, index) => {
      if (isAlive(tile)) total += evaluateHeroPoints(tile.hero, -1 - index, isP2, enemyMain, enemyReserve, allyMain, allyReserve, tile);
    });
    return total;
  };
  try {
    return score(side) - score(other(side));
  } catch (e) {
    return 0;
  }
}

function bestByQuickScore(state, mover, keep) {
  const moves = legalMoves(state, mover).filter((m) => !m.skip);
  const scored = moves.map((move) => ({ move, score: quickScore(applyMove(state, mover, move), mover) }));
  scored.sort((a, b) => b.score - a.score);
  return [SKIP, ...scored.slice(0, keep).map((entry) => entry.move)];
}

// ---- the search ----

class OutOfTime extends Error {}

// Best score for `side` from here, with movers[index..] still to move.
async function searchRest(state, side, movers, index, clock, cfg) {
  if (clock.out()) throw new OutOfTime();
  if (index >= movers.length) {
    clock.tick();
    if (inBrowser && clock.count % 3 === 0) await yieldToPage();
    return scoreAfterRound(state, side, cfg);
  }
  const mover = movers[index];
  const mine = mover === side;
  const options = bestByQuickScore(state, mover, mine ? cfg.laterOwnKeep : cfg.replyKeep);
  let best = mine ? -Infinity : Infinity;
  for (const move of options) {
    const value = await searchRest(applyMove(state, mover, move), side, movers, index + 1, clock, cfg);
    if (mine ? value > best : value < best) best = value;
  }
  return best;
}

function makeClock(limitMs) {
  const start = now();
  return {
    count: 0,
    tick() { this.count += 1; },
    out() { return now() - start > limitMs; },
  };
}

/**
 * Choose a move for `side`.
 * state: { p1Main, p1Reserve, p2Main, p2Reserve, roundNumber (rounds played),
 *          mapId, lastCastActionBySide }
 * movementPhase: { sequence: ['p1','p2','p2','p1'], index }
 */
export async function chooseMove(state, side, movementPhase, options = {}) {
  const sequence = (movementPhase?.sequence || [side]).map((m) => sideOf(m));
  const index = Number(movementPhase?.index || 0);
  // After this movement phase, priority passes to the player who moved second.
  const roundPriority = playerOf(other(sequence[0] || side));
  const base = { ...state, priorityPlayer: roundPriority, winner: null };
  const movers = sequence.slice(index + 1);
  const cfg = forMap(cfgOf(options), state && state.mapId);
  const clock = makeClock(cfg.timeLimitMs);

  // First look: every move, with nobody moving after it. Moves are tried in
  // order of a quick guess, so if time runs out (a slow phone) only the
  // least promising are left unchecked.
  const ordered = legalMoves(base, side)
    .map((move) => ({ move, guess: move.skip ? Infinity : quickScore(applyMove(base, side, move), side) }))
    .sort((a, b) => b.guess - a.guess)
    .map((entry) => entry.move);
  const firstLook = [];
  for (const move of ordered) {
    if (firstLook.length >= 6 && clock.out()) break;
    const after = applyMove(base, side, move);
    clock.tick();
    if (inBrowser && clock.count % 3 === 0) await yieldToPage();
    firstLook.push({ move, score: await scoreAfterRound(after, side, cfg) });
  }
  firstLook.sort((a, b) => b.score - a.score);
  let best = firstLook[0];

  // Then: the most promising moves, against the other player's best replies.
  if (movers.length > 0 && firstLook.length > 1 && cfg.rootKeep > 0) {
    const keep = firstLook.slice(0, cfg.rootKeep);
    if (!keep.some((entry) => entry.move.skip)) {
      const skipEntry = firstLook.find((entry) => entry.move.skip);
      if (skipEntry) keep.push(skipEntry);
    }
    let deepBest = null;
    let finished = 0;
    try {
      for (const entry of keep) {
        const value = await searchRest(applyMove(base, side, entry.move), side, movers, 0, clock, cfg);
        finished += 1;
        if (!deepBest || value > deepBest.score) deepBest = { move: entry.move, score: value };
      }
      best = deepBest || best;
    } catch (error) {
      if (!(error instanceof OutOfTime)) throw error;
      // Out of time: the moves checked so far were the most promising ones,
      // so if at least two were finished, choose between them.
      if (finished >= 2) best = deepBest;
    }
    searchStats.deep += 1;
    searchStats.finishedRoots += finished;
    searchStats.keptRoots += keep.length;
  }

  return best.move.skip ? skipDecision(base, side) : { sourceId: best.move.sourceId, destinationId: best.move.destinationId };
}

// ---- draft ----

function validDraftSlots(state, side, mapId) {
  const size = teamSize(mapId);
  const main = state[`${side}Main`] || [];
  const reserve = state[`${side}Reserve`] || [];
  const mainCount = main.filter((tile) => tile && tile.hero).length;
  const reserveCount = reserve.filter((tile) => tile && tile.hero).length;
  const slots = [];
  if (mainCount < size.main) main.forEach((tile, index) => { if (!tile?.hero) slots.push({ type: 'main', index }); });
  if (reserveCount < size.reserve) reserve.forEach((tile, index) => { if (!tile?.hero) slots.push({ type: 'reserve', index }); });
  return slots;
}

function placeHero(state, side, hero, slot) {
  const key = slot.type === 'main' ? `${side}Main` : `${side}Reserve`;
  const next = { ...state, [key]: [...(state[key] || [])] };
  const copy = deepClone(hero);
  // Same as the draft screen: some heroes remember the row they started in.
  if (copy.fixedPositional) {
    if (slot.type === 'reserve') copy._startingRow = 'reserve';
    else copy._startingRow = ['front', 'middle', 'back'][indexToRow(slot.index, side)] || 'front';
  }
  next[key][slot.index] = { ...(next[key][slot.index] || {}), hero: copy };
  return next;
}

const placedCount = (state, side) => [...(state[`${side}Main`] || []), ...(state[`${side}Reserve`] || [])].filter((t) => t && t.hero).length;

function staticSlotScore(state, side, hero, slot) {
  const isP2 = side === 'p2';
  const idx = slot.type === 'main' ? slot.index : -1 - slot.index;
  try {
    return evaluateHeroPoints(hero, idx, isP2,
      state[`${other(side)}Main`] || [], state[`${other(side)}Reserve`] || [],
      state[`${side}Main`] || [], state[`${side}Reserve`] || []);
  } catch (e) {
    return 0;
  }
}

// What the learned scoring says this hero is worth starting in this slot.
function learnedSlotValue(hero, slot, side) {
  const rows = MNEMOS_WEIGHTS.rows[hero?.name];
  if (!rows) return 0;
  return Number(rows[slot.type === 'reserve' ? 3 : indexToRow(slot.index, side)] || 0);
}

export async function choosePick(pool, state, side, mapId = null, options = {}) {
  const slots = validDraftSlots(state, side, mapId);
  if (!pool?.length || !slots.length) return null;
  const cfg = forMap(cfgOf(options), mapId);
  const inSlot = (hero, row) => {
    const inRow = slots.filter((slot) => (slot.type === 'reserve' ? 3 : indexToRow(slot.index, side)) === row);
    const slot = (inRow.length ? inRow : slots)
      .map((sl) => ({ sl, score: staticSlotScore(state, side, hero, sl) }))
      .sort((x, y) => y.score - x.score)[0].sl;
    return { hero, slotIndex: slot.index, slotType: slot.type };
  };
  // The board drafter plays the opening rounds for every pick it could make.
  // On maps it hasn't learned, the settings below decide.
  if (cfg.boardDraft && BOARD_DRAFT_MAPS.includes(mapId || 'grand')) {
    try {
      const choice = await boardPick(pool.map((h) => h.name), state, side, mapId || 'grand', cfg.boardDraft);
      const hero = choice && pool.find((h) => h.name === choice.name);
      if (hero && choice.type && slots.some((sl) => sl.type === choice.type && sl.index === choice.index)) {
        return { hero, slotIndex: choice.index, slotType: choice.type };
      }
      if (hero) return inSlot(hero, choice.row);
    } catch (error) {
      console.error('[boardDrafter] pick failed, drafting the older way', error);
    }
  }
  // The draft brain learned from Grand Battlefield games; it drafts every map.
  // draftBrain.notOn: maps where it drafts the older way instead.
  if (cfg.draftBrain && !(cfg.draftBrain.notOn || []).includes(mapId)) {
    const choice = brainPick(pool.map((h) => h.name), state, side, mapId, cfg.draftBrain);
    const hero = choice && pool.find((h) => h.name === choice.name);
    if (hero) return inSlot(hero, choice.row);
  }
  const clock = makeClock(cfg.timeLimitMs);
  const bestRow = (h) => Math.max(...((MNEMOS_WEIGHTS.rows[h?.name]) || [0]));
  const heroes = [...pool].sort((a, b) => (cfg.learned ? bestRow(b) - bestRow(a) : winRateOf(b) - winRateOf(a))).slice(0, cfg.draftHeroKeep);
  const enemyPlaced = placedCount(state, other(side));

  let best = null;
  for (const hero of heroes) {
    const ranked = slots
      .map((slot) => ({ slot, score: staticSlotScore(state, side, hero, slot) }))
      .sort((a, b) => b.score - a.score)
      .slice(0, cfg.draftSlotKeep);
    for (const { slot, score } of ranked) {
      let value;
      if (cfg.draftSimulate && enemyPlaced >= 2 && !clock.out()) {
        // Play the opening rounds against what the other player has so far.
        const placed = placeHero(state, side, hero, slot);
        clock.tick();
        if (inBrowser && clock.count % 3 === 0) await yieldToPage();
        value = await scoreAfterRound({ ...placed, priorityPlayer: 'player1', roundNumber: 0, mapId, winner: null }, side, cfg);
        value += cfg.learned ? learnedSlotValue(hero, slot, side) * 0.5 : heroWorth(hero) * 0.5;
      } else {
        value = cfg.learned ? learnedSlotValue(hero, slot, side) * 3 + score * 0.01 : heroWorth(hero) * 3 + score * 0.1;
      }
      if (!best || value > best.value) best = { hero, slot, value };
    }
  }
  return best ? { hero: best.hero, slotIndex: best.slot.index, slotType: best.slot.type } : null;
}

export function chooseBan(pool, state, side, options = {}) {
  if (!pool?.length) return null;
  const cfg = forMap(cfgOf(options), state && (state.mapId || 'grand'));
  if (cfg.boardDraft && state && (state.p1Main || state.p2Main) && BOARD_DRAFT_MAPS.includes(state.mapId || 'grand')) {
    try {
      const name = boardBan(pool.map((h) => h.name), state, side, state.mapId || 'grand');
      const hero = name && pool.find((h) => h.name === name);
      if (hero) return hero;
    } catch (error) {
      console.error('[boardDrafter] ban failed, drafting the older way', error);
    }
  }
  if (cfg.draftBrain && state && (state.p1Main || state.p2Main) && !(cfg.draftBrain.notOn || []).includes(state.mapId || 'grand')) {
    const name = brainBan(pool.map((h) => h.name), state, side, state.mapId || 'grand', cfg.draftBrain);
    const hero = name && pool.find((h) => h.name === name);
    if (hero) return hero;
  }
  const strength = (h) => (cfg.learned ? Math.max(...((MNEMOS_WEIGHTS.rows[h?.name]) || [0])) : winRateOf(h));
  return [...pool].sort((a, b) => strength(b) - strength(a))[0];
}

// ---- what the game calls (the computer is player 2) ----

// A computer that plays with these settings.
export function createComputer(options = {}) {
  const cfg = cfgOf(options);
  return {
    makeBanDecision: async (availableHeroes, boardState = null) => chooseBan(availableHeroes, boardState || {}, 'p2', options),
    makePickDecision: async (availableHeroes, boardState, context = {}) => {
      if (!boardState) return null;
      return choosePick(availableHeroes, boardState, 'p2', context?.mapId || null, cfg);
    },
    makeMovementDecision: async (p2Board, p2ReserveBoard, movement, p1Board = [], p1ReserveBoard = [], context = {}) => {
      const phase = movement?.movementPhase;
      const state = {
        p1Main: p1Board || [],
        p1Reserve: p1ReserveBoard || [],
        p2Main: p2Board || [],
        p2Reserve: p2ReserveBoard || [],
        roundNumber: Number(context?.roundNumber || 0),
        mapId: context?.mapId || null,
        lastCastActionBySide: context?.lastCastActionBySide || null,
      };
      if (!phase || sideOf(phase.sequence?.[phase.index]) !== 'p2') return skipDecision(state, 'p2');
      try {
        return await chooseMove(state, 'p2', phase, cfg);
      } catch (error) {
        // Skips the move; the error goes in the game's review record.
        const skip = skipDecision(state, 'p2');
        return skip ? { ...skip, _error: String((error && (error.stack || error.message)) || error).slice(0, 800) } : skip;
      }
    },
    // It already spends time thinking, so only a short pause on top.
    getThinkingDelay: () => 300,
  };
}

const defaultComputer = createComputer();
export const { makeBanDecision, makePickDecision, makeMovementDecision, getThinkingDelay } = defaultComputer;
