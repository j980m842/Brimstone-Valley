// Any computer level playing either side, for games the computer plays on its
// own (the forfeit simulation). Levels 4-7 search for the side asked; the
// older levels only know how to play player 2, so as player 1 they are shown
// the board mirrored (same tiles and rows, sides swapped) and their answers
// are mirrored back. Same method as scripts/ai-match.mjs.

import * as extra from './extraHardAI.js';
import { computerById, SEARCH_LEVELS, BRAIN_LEVELS, FULL_BRAIN_LEVELS } from './computers.js';
import { brainBan, brainPick, brainMove } from './oneBrain.js';
import { fullBrainBan, fullBrainPick, fullBrainMove } from './fullBrain.js';
import { processMove, indexToRow } from '../../shared/gameLogic.js';
import { draftActions } from '../../shared/maps.js';

const isSearch = (id) => !!SEARCH_LEVELS[id];
// A level's own settings, thinking at most `timeLimitMs` per decision.
const cfgFor = (level, timeLimitMs) => ({ ...(SEARCH_LEVELS[level] || {}), ...(timeLimitMs ? { timeLimitMs } : {}) });

const P1_TILE = [7, 4, 1, 8, 5, 2, 9, 6, 3];
const P2_TILE = [3, 6, 9, 2, 5, 8, 1, 4, 7];
const P1_TO_P2 = P1_TILE.map((t) => P2_TILE.indexOf(t));
const P2_TO_P1 = P2_TILE.map((t) => P1_TILE.indexOf(t));
const remap = (board, map) => { const out = []; (board || []).forEach((t, i) => { out[map[i]] = t; }); return out; };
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
  if (!slots.length || !pool.length) return null;
  const slot = slots[Math.floor(Math.random() * slots.length)];
  return { hero: pool[Math.floor(Math.random() * pool.length)], slotIndex: slot.index, slotType: slot.type };
};

const ONE_BRAIN = { ban: brainBan, pick: brainPick, move: brainMove, below: 'cpu10' };
const FULL_BRAIN = { ban: fullBrainBan, pick: fullBrainPick, move: fullBrainMove, below: 'cpu11' };
const brainOf = (level) => (BRAIN_LEVELS[level] ? { ...ONE_BRAIN, ...BRAIN_LEVELS[level] } : FULL_BRAIN_LEVELS[level] ? { ...FULL_BRAIN, ...FULL_BRAIN_LEVELS[level] } : null);

// A brain plays either side itself; if it can't, the rival below steps in.
async function byBrain(level, think, instead) {
  const brain = brainOf(level);
  try {
    const choice = await think(brain);
    if (choice) return choice;
  } catch (error) {
    console.error('[brain] could not decide, the rival below steps in', error);
  }
  return instead(brain.below);
}

export async function decideBan(level, side, s, timeLimitMs) {
  if (brainOf(level)) return byBrain(level, (b) => b.ban(s.availableHeroes, s, side, timeLimitMs || b.draftMs, b.answer || b.light), (id) => decideBan(id, side, s, timeLimitMs));
  if (isSearch(level)) return extra.chooseBan(s.availableHeroes, s, side, cfgFor(level, timeLimitMs));
  return computerById(level).ai.makeBanDecision(s.availableHeroes, viewFor(s, side));
}

export async function decidePick(level, side, s, timeLimitMs) {
  const pool = s.marketTeams ? s.marketTeams[side === 'p1' ? 'player1' : 'player2'] : s.availableHeroes;
  if (brainOf(level)) return byBrain(level, (b) => b.pick(pool, s, side, timeLimitMs || b.draftMs, b.answer || b.light), (id) => decidePick(id, side, s, timeLimitMs));
  if (isSearch(level)) return extra.choosePick(pool, s, side, s.mapId, cfgFor(level, timeLimitMs));
  const view = viewFor(s, side);
  // The game picks at random for Randor (see DraftBoard).
  const d = level === 'super-easy' ? randomPick(pool, view) : await computerById(level).ai.makePickDecision(pool, view, { mapId: s.mapId });
  if (d && side === 'p1' && d.slotType === 'main') return { ...d, slotIndex: P2_TO_P1[d.slotIndex] };
  return d;
}

// One movement choice for `side`: { sourceId, destinationId }.
export async function decideMove(level, side, s, phase, timeLimitMs) {
  const ctx = { roundNumber: Number(s.roundNumber || 0), mapId: s.mapId || null, lastCastActionBySide: s.lastCastActionBySide || null };
  if (brainOf(level)) {
    return byBrain(level, async (b) => {
      const move = await b.move(s, side, phase, timeLimitMs || b.moveMs, b.light);
      return move.skip ? extra.skipDecision(s, side) : move;
    }, (id) => decideMove(id, side, s, phase, timeLimitMs));
  }
  if (isSearch(level)) {
    return extra.chooseMove({ p1Main: s.p1Main, p1Reserve: s.p1Reserve, p2Main: s.p2Main, p2Reserve: s.p2Reserve, ...ctx }, side, phase, cfgFor(level, timeLimitMs));
  }
  const view = viewFor(s, side);
  const flip = (m) => (m === 'p1' ? 'p2' : m === 'p2' ? 'p1' : m);
  const shownPhase = side === 'p2' ? phase : { ...phase, sequence: phase.sequence.map(flip) };
  const d = await computerById(level).ai.makeMovementDecision(view.p2Main, view.p2Reserve, { movementPhase: shownPhase }, view.p1Main, view.p1Reserve, ctx);
  return d ? { sourceId: unmirrorToken(d.sourceId, side), destinationId: unmirrorToken(d.destinationId, side) } : d;
}

// The rest of a draft, both sides chosen by `level`, from wherever it stands.
export async function finishDraft(state, level, timeLimitMs) {
  let s = state;
  const actions = draftActions(s.mapId, { noBans: !!s.noBans });
  for (let i = Number(s.step || 0); i < actions.length; i += 1) {
    const action = actions[i];
    s = { ...s, step: i };
    const side = action.player === 'player1' ? 'p1' : 'p2';
    if (action.type === 'ban') {
      const hero = await decideBan(level, side, s, timeLimitMs);
      s = await processMove(s, hero ? { type: 'banHero', hero } : { type: 'advanceDraft' });
    } else {
      const d = await decidePick(level, side, s, timeLimitMs);
      if (!d || !d.hero) throw new Error('No pick');
      const hero = JSON.parse(JSON.stringify(d.hero));
      if (hero.fixedPositional) {
        hero._startingRow = d.slotType === 'reserve' ? 'reserve' : ['front', 'middle', 'back'][indexToRow(d.slotIndex, side)];
      }
      s = await processMove(s, { type: 'draftHero', hero, player: action.player, tileIndex: d.slotIndex, tileType: d.slotType });
    }
    // Let the screen breathe between decisions.
    await new Promise((r) => setTimeout(r, 0));
  }
  return s;
}

// A movement swap with the game's rules (what the movement screen allows).
const isAlive = (t) => !!(t && t.hero && !t._dead && !(typeof t.currentHealth === 'number' && t.currentHealth <= 0));
export function applySwap(s, side, move) {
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
