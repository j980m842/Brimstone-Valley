// The full-information brain: one small neural network per map that makes every
// choice in a game, from the first ban to the last move. Unlike oneBrain.js it
// is told everything the rules go by: who cast each effect and how long it
// lasts, who acts first and how ties fall, who each next spell will hit, mines,
// starting rows, the last spells cast and what is left to pick.
//
// Draft: a search in which each side keeps going back to the reply that hurts
// the other most, so a pick is only as good as what the other side can make of
// it. A quick one finds the likely lines; a second plays each finished draft on
// through a round and a movement phase before judging it.
// Battle: every legal move with the next round played, then the best few played
// on through the rest of the phase, the round and the whole next phase.
//
// Works for either side ('p1' or 'p2').
import { executeRound } from '../battleEngine.js';
import { HEROES } from '../heroes.js';
import { SPELLS } from '../spells.js';
import { resolveTargets } from '../targeting.js';
import { processMove, makeEmptyMain, makeReserve, recomputeModifiers, keepMapEffect } from '../../shared/gameLogic.js';
import { draftActions, teamSize, omensForRound, OMEN_EFFECTS } from '../../shared/maps.js';
import { applyMapToNewGame } from '../../shared/mapSetup.js';
import { legalMoves, applyMove } from './extraHardAI.js';

const inBrowser = typeof window !== 'undefined';
const clockNow = () => performance.now();
const other = (side) => (side === 'p1' ? 'p2' : 'p1');
const playerOf = (side) => (side === 'p1' ? 'player1' : 'player2');
const sideOf = (player) => (player === 'player2' || player === 'p2' ? 'p2' : 'p1');
const heroByName = new Map(HEROES.map((h) => [h.name, h]));

// Keeps the page responsive while it thinks.
let rested = 0;
async function rest() {
  if (!inBrowser || clockNow() - rested < 16) return;
  await new Promise((resolve) => setTimeout(resolve, 0));
  rested = clockNow();
}

// ---- describing a moment (must match how the network was trained) ----

const MAPS = ['grand', 'skirmish', 'omens', 'queen', 'market'];
const ROWS = ['front', 'middle', 'back'];
const NUM = 34; // numbers per hero
const EFFECTS_SHOWN = 6;
const EFFECT_BYTES = 4; // which, how long, who from, cast from where
const PER = 2 + NUM + EFFECTS_SHOWN * EFFECT_BYTES;
const SLOTS = 22; // 9 tiles and 2 reserve spots a side
const POOL_BYTES = 16;
const GLOBALS = 26;
const LASTS = 4;
const AT_GLOBALS = SLOTS * 2 * PER;
const AT_POOL = AT_GLOBALS + GLOBALS;
const AT_LAST = AT_POOL + 2 * POOL_BYTES;
const AT_AIM = AT_LAST + LASTS;
const AIM = 54; // for each of 18 tiles, 18 bits: who its next spell will hit
const SIZE = AT_AIM + AIM;

// Where a tile sits: own 0-8 as column * 3 + row (0 front), 9-10 reserve,
// then the enemy's the same way.
const rowOf = (side, reserve, i) => (reserve ? 3 : side === 'p1' ? 2 - (i % 3) : i % 3);
function slotOf(side, reserve, i, me) {
  const base = side === me ? 0 : 11;
  return reserve ? base + 9 + Math.min(i, 1) : base + Math.floor(i / 3) * 3 + rowOf(side, false, i);
}
const clamp8 = (v) => Math.max(-127, Math.min(127, Math.round(v))) & 255;
const TILE_ORDER = { p1: [2, 5, 8, 1, 4, 7, 0, 3, 6], p2: [6, 3, 0, 7, 4, 1, 8, 5, 2] };
const PLACE_IN_ORDER = { p1: [], p2: [] };
for (const side of ['p1', 'p2']) TILE_ORDER[side].forEach((i, n) => { PLACE_IN_ORDER[side][i] = n; });
const BOARD_LIST = [['p1', false, 'p1Main'], ['p2', false, 'p2Main'], ['p1', true, 'p1Reserve'], ['p2', true, 'p2Reserve']];

const isDown = (t) => !!t._dead || (t.currentHealth != null && t.currentHealth <= 0);
const energyNextRound = (t) => (t.currentEnergy ?? t.hero.energy ?? 0) + Math.max(0, t.currentSpeed ?? t.hero.speed ?? 0);
const castsLeft = (t, row, card) => (t._castsRemaining ? t._castsRemaining[ROWS[row]] : card?.casts || 0);

// Who acts when the round starts, as far as the board tells, and which are tied.
function actingOrder(s, arrow) {
  const list = [];
  for (const side of ['p1', 'p2']) {
    s[`${side}Main`].forEach((t, i) => {
      if (!t?.hero || isDown(t)) return;
      const row = rowOf(side, false, i);
      const card = t.hero.spells?.[ROWS[row]];
      const own = card && castsLeft(t, row, card) > 0;
      const energy = energyNextRound(t);
      if (own ? energy < card.cost : energy < 1) return;
      const tier = (own ? SPELLS[card.id]?.castPriority : SPELLS.basicAttack.castPriority) || 0;
      list.push({ side, i, energy, tier, place: PLACE_IN_ORDER[side][i], tie: false });
    });
  }
  list.sort((a, b) => b.tier - a.tier || b.energy - a.energy || a.place - b.place || (a.side === arrow ? -1 : 1));
  for (let j = 0; j + 1 < list.length; j += 1) {
    const [a, b] = [list[j], list[j + 1]];
    if (a.tier === b.tier && a.energy === b.energy && a.place === b.place) { a.tie = true; b.tie = true; }
  }
  return list;
}

// What a turret keeps from the hero that built it.
const effectsOn = (t) => [...(t?.effects || []), ...(t?._passives || [])].filter(Boolean);
const pierces = (t) => effectsOn(t).some((e) => e.casterSpellsIgnoreArmor === true || e.name === 'Field Upgrade' || e.name === 'Ghost');
const forced = (t) => effectsOn(t).some((e) => e.forceSingleTargetLowestArmor);

// One board's bytes, seen from p1. round: the one about to be fought on it;
// arrow: who holds priority in it.
function boardBytes(s, round, arrow, map, ids) {
  const tiles = [];
  const where = new Map();
  for (const [side, reserve, key] of BOARD_LIST) {
    (s[key] || []).forEach((t, i) => { if (t?.hero?._instanceId) where.set(t.hero._instanceId, [side, reserve, i]); });
  }
  const acting = new Map(actingOrder(s, arrow).map((x, j) => [x.side + x.i, { nth: j + 1, tie: x.tie }]));
  const omens = map === 'omens' ? [0, 1, 2].map((d) => omensForRound(round + d)) : null;
  for (const [side, reserve, key] of BOARD_LIST) {
    (s[key] || []).forEach((t, i) => {
      const v = new Uint8Array(PER);
      let any = false;
      const set = (j, x) => { v[2 + j] = clamp8(x); if (x) any = true; };
      if (omens && !reserve) {
        omens.forEach((o, d) => {
          const mine = o[playerOf(side)];
          set(16 + d, mine.blessing === i ? 1 : mine.curse === i ? -1 : 0);
        });
      }
      if (t?._mine) set(19, t._mine.ownerSide === side ? 1 : -1);
      if (t?.hero) {
        any = true;
        const hero = t.hero;
        const row = rowOf(side, reserve, i);
        const card = heroByName.get(hero.name);
        const spell = row < 3 ? hero.spells?.[ROWS[row]] : null;
        const health = t.currentHealth ?? hero.health;
        const energy = t.currentEnergy ?? hero.energy ?? 0;
        const speed = t.currentSpeed ?? hero.speed;
        const casts = ROWS.map((r) => (t._castsRemaining ? t._castsRemaining[r] : hero.spells?.[r]?.casts ?? 0));
        const passive = (t._passives || hero.passives || []).filter(Boolean)[0];
        const turn = reserve ? null : acting.get(side + i);
        const effects = (t.effects || []).filter(Boolean);
        v[0] = ids.hero.get(hero.name) || 1;
        v[1] = passive ? ids.passive.get(passive.name) || 0 : 0;
        [t._dead || health <= 0 ? 0 : 1, health, t.currentArmor ?? hero.armor, energy, speed, (t.currentSpellPower ?? 0) * 4,
          casts[0], casts[1], casts[2],
          spell && casts[row] > 0 && energy + speed >= spell.cost ? 1 : 0,
          spell ? Math.max(0, spell.cost - energy) : 9,
          hero.isMinion ? 1 : 0, hero._queen ? 1 : 0,
          turn ? turn.nth : 0, turn?.tie ? 1 : 0, turn?.tie ? (arrow === side ? 1 : -1) : 0,
        ].forEach((x, j) => set(j, x));
        set(20, passive?._used ? 1 : 0);
        set(21, passive?._uses || 0);
        set(22, passive && typeof passive.duration === 'number' ? passive.duration : 0);
        set(23, t._freshCorpse ? 1 : 0);
        set(24, t._revivedExtra ? 1 : 0);
        set(25, t._reserveBonusApplied ? 1 : 0);
        set(26, hero.fixedPositional ? { front: 1, middle: 2, back: 3, reserve: 4 }[hero._startingRow] || 0 : 0);
        set(27, hero._movedThisMovementPhase ? 1 : 0);
        set(28, (hero.armor || 0) - (card?.armor || 0));
        set(29, (hero.speed || 0) - (card?.speed || 0));
        set(30, (hero.health || 0) - (card?.health || 0));
        set(31, effects.length);
        set(32, !t._startingEffectsApplied && hero.startingEffects?.length ? 1 : 0);
        set(33, t._reapThreatActive ? (t._lastReapObservedHealth <= 2 ? 2 : 1) : 0);
        effects.slice(0, EFFECTS_SHOWN).forEach((e, j) => {
          const o = 2 + NUM + j * EFFECT_BYTES;
          const caster = e.appliedBy?.tile;
          v[o] = ids.effect.get(e.name) || 1;
          v[o + 1] = (typeof e.duration === 'number' ? Math.min(e.duration, 63) : 0) + (e.spellSpec && pierces(caster) ? 128 : 0) + (e.spellSpec && forced(caster) ? 64 : 0);
          let from = where.get(e.appliedByHeroInstanceId);
          if (!from && e.appliedByHeroId) {
            for (const [side2, reserve2, key2] of BOARD_LIST) {
              const f = (s[key2] || []).findIndex((u) => u?.hero && !u._dead && u.hero.id === e.appliedByHeroId);
              if (f >= 0) { from = [side2, reserve2, f]; break; }
            }
          }
          v[o + 2] = from ? 1 + slotOf(from[0], from[1], from[2], 'p1') : e.appliedByHeroId ? 23 : 0;
          const board = e.appliedByBoardName || e.appliedBy?.boardName;
          const tile = e.appliedByIndex ?? e.appliedBy?.index;
          v[o + 3] = board && typeof tile === 'number' ? 1 + slotOf(board.slice(0, 2), /Reserve/.test(board), tile, 'p1') : 0;
        });
      }
      if (any) tiles.push([slotOf(side, reserve, i, 'p1'), v]);
    });
  }
  return { tiles, last: ['p1', 'p2'].map((k) => ids.spell.get(s.last?.[k]?.spellId) || 0) };
}

// Who each hero's next spell will hit on a board, seen from p1. Casters and
// targets are numbered own 0-8 as column * 3 + row, then the other side's.
const tileNumber = (side, i) => Math.floor(i / 3) * 3 + rowOf(side, false, i);
function writeAim(s, out) {
  out.fill(0, AT_AIM, SIZE);
  const boards = { p1Reserve: s.p1Reserve, p2Reserve: s.p2Reserve };
  for (const side of ['p1', 'p2']) {
    boards[`${side}Board`] = s[`${side}Main`].map((t) => (t?.hero && !isDown(t) ? { ...t, currentEnergy: energyNextRound(t) } : t));
  }
  ['p1', 'p2'].forEach((side, f) => {
    for (let i = 0; i < 9; i += 1) {
      const t = boards[`${side}Board`][i];
      if (!t?.hero || isDown(t)) continue;
      const row = rowOf(side, false, i);
      const card = t.hero.spells?.[ROWS[row]];
      let spell = card && castsLeft(t, row, card) > 0 ? SPELLS[card.id] : SPELLS.basicAttack;
      if (spell?.id === 'copyCat') spell = SPELLS[s.last?.[other(side)]?.spellId] || null;
      if (!spell?.spec) continue;
      const o = AT_AIM + (f * 9 + tileNumber(side, i)) * 3;
      const targets = resolveTargets(spell.spec.targets || [], { boardName: `${side}Board`, index: i, tile: t }, boards, null, { bypassTriggers: !!spell.spec.post?.bypassTriggers });
      for (const g of targets) {
        if (!g || g.index == null || g.index < 0 || g.index > 8) continue;
        const theirs = g.board === 'p2' ? 'p2' : 'p1';
        const bit = (theirs === 'p2' ? 9 : 0) + tileNumber(theirs, g.index);
        out[o + (bit >> 3)] |= 1 << (bit & 7);
      }
    }
  });
}

// A whole moment, seen from p1. looked: the boards after playing on (with who
// holds the arrow by then), or null in an unfinished draft.
function describe(g, s, looked, ids, out) {
  const round = g.draft ? 1 : g.round;
  const now = boardBytes(s, round, g.first, g.map, ids);
  const next = looked ? boardBytes(looked, g.draft ? 3 : round + 1, other(looked.arrow), g.map, ids) : now;
  const left = { pick: { p1: 0, p2: 0 }, ban: { p1: 0, p2: 0 }, move: { p1: 0, p2: 0 } };
  let turn = null;
  if (g.draft) {
    for (const a of g.actions.slice(g.i)) left[a.type][sideOf(a.player)] += 1;
    if (g.i < g.actions.length) turn = sideOf(g.actions[g.i].player);
  } else {
    for (const side of g.sequence.slice(g.i)) left.move[side] += 1;
    turn = g.sequence[g.i] || null;
  }
  out.fill(0);
  [now, next].forEach((b, k) => { for (const [slot, v] of b.tiles) out.set(v, (slot * 2 + k) * PER); });
  const o = AT_GLOBALS;
  out[o + MAPS.indexOf(g.map)] = 1;
  out[o + 5] = g.draft ? 1 : 0;
  out[o + 6] = g.draft ? 0 : g.round;
  out[o + 7] = looked ? (g.draft ? 2 : 1) : 0;
  ['p1', 'p2'].forEach((side, j) => {
    out[o + 8 + j] = g.first === side ? 1 : 0;
    out[o + 10 + j] = left.pick[side];
    out[o + 12 + j] = left.ban[side];
    out[o + 14 + j] = left.move[side];
    out[o + 16 + j] = turn === side ? 1 : 0;
    out[o + 18 + j] = looked && looked.arrow === side ? 1 : 0;
    out[o + 22 + j] = !g.draft && g.sequence[3] === side ? 1 : 0;
    if (g.draft) {
      for (const name of g.pools[side]) {
        const i = (ids.hero.get(name) || 0) - 2;
        if (i >= 0) out[AT_POOL + j * POOL_BYTES + (i >> 3)] |= 1 << (i & 7);
      }
    }
    out[AT_LAST + j] = now.last[j];
    out[AT_LAST + 2 + j] = next.last[j];
  });
  out[o + 24] = looked?.flipped ? 1 : 0;
  out[o + 25] = g.shared === false ? 1 : 0;
  if (looked) writeAim(looked, out);
  return out;
}

// The same moment from the other side.
const SIDE_PAIRS = [8, 10, 12, 14, 16, 18, 20, 22];
function turnAround(x, out) {
  const half = 11 * 2 * PER;
  out.set(x.subarray(half, 2 * half), 0);
  out.set(x.subarray(0, half), half);
  for (let s = 0; s < SLOTS * 2; s += 1) {
    for (let k = 0; k < EFFECTS_SHOWN; k += 1) {
      const o = s * PER + 2 + NUM + k * EFFECT_BYTES + 2;
      if (out[o] && out[o] < 23) out[o] += out[o] > 11 ? -11 : 11;
      if (out[o + 1]) out[o + 1] += out[o + 1] > 11 ? -11 : 11;
    }
  }
  for (let i = AT_GLOBALS; i < AT_POOL; i += 1) out[i] = x[i];
  for (const a of SIDE_PAIRS) { out[AT_GLOBALS + a] = x[AT_GLOBALS + a + 1]; out[AT_GLOBALS + a + 1] = x[AT_GLOBALS + a]; }
  out.set(x.subarray(AT_POOL + POOL_BYTES, AT_POOL + 2 * POOL_BYTES), AT_POOL);
  out.set(x.subarray(AT_POOL, AT_POOL + POOL_BYTES), AT_POOL + POOL_BYTES);
  for (const b of [0, 2]) { out[AT_LAST + b] = x[AT_LAST + b + 1]; out[AT_LAST + b + 1] = x[AT_LAST + b]; }
  for (let c = 0; c < 18; c += 1) {
    const from = AT_AIM + c * 3;
    const w = x[from] | (x[from + 1] << 8) | (x[from + 2] << 16);
    const t = (w >> 9) | ((w & 511) << 9);
    const to = AT_AIM + ((c + 9) % 18) * 3;
    out[to] = t & 255;
    out[to + 1] = (t >> 8) & 255;
    out[to + 2] = t >> 16;
  }
  return out;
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
const byColumn = (m, rows, cols) => {
  const out = new Float32Array(rows * cols);
  for (let i = 0; i < rows; i += 1) for (let j = 0; j < cols; j += 1) out[j * rows + i] = m[i * cols + j];
  return out;
};
const addTo = (to, at, m, from, n, v) => { for (let i = 0; i < n; i += 1) to[at + i] += v * m[from + i]; };
// Main board tiles 0-17 to their slots (the reserves sit in between).
const slotOfTile = (c) => (c < 9 ? c : c + 2);

export function makeFullNetwork(file) {
  const w = {};
  for (const name of Object.keys(file.layers)) w[name] = unpack(file.layers[name]);
  const { T, A, h: H, R } = file.sizes;
  const { numberScale, globalScale, counts } = file;
  const ids = {
    hero: new Map(file.heroes.map((n, i) => [n, i + 2])), // 0 empty, 1 anyone else
    effect: new Map(file.effects.map((n, i) => [n, i + 2])),
    passive: new Map(file.passives.map((n, i) => [n, i + 1])),
    spell: new Map(file.spells.map((n, i) => [n, i + 1])),
  };
  const t2 = byColumn(w.t2w, T, T);
  const seenAs = byColumn(w.V, R, T);
  const heard = [0, 1, 2, 3].map((k) => byColumn(w[`U${k}`], T, R));
  const globals = byColumn(w.gw, A, GLOBALS);
  const h1 = byColumn(w.h1w, H, A);
  const p1 = byColumn(w.p1w, 64, A);
  const tiles = new Float32Array(SLOTS * T);
  const casting = new Float32Array(SLOTS * T); // what each has done to others
  const hasCast = new Uint8Array(SLOTS);
  const used = new Uint8Array(SLOTS);
  const said = new Float32Array(SLOTS * R);
  const news = new Float32Array(4 * 18 * R);
  const y = new Float32Array(T);
  const whole = new Float32Array(A);
  const lastLayer = new Float32Array(H);
  const pickLayer = new Float32Array(64);

  const readTile = (x, s) => {
    const at = s * 2 * PER;
    let on = false;
    for (let i = 0; i < 2 * PER && !on; i += 1) on = !!x[at + i];
    used[s] = on ? 1 : 0;
    if (!on) return;
    const z = s * T;
    for (let i = 0; i < T; i += 1) tiles[z + i] = w.bias[z + i];
    for (let b = 0; b < 2; b += 1) {
      const o = at + b * PER;
      addTo(tiles, z, w.HE, (b * counts.heroes + x[o]) * T, T, 1);
      if (x[o + 1]) addTo(tiles, z, w.PS, (b * counts.passives + x[o + 1]) * T, T, 1);
      for (let i = 0; i < NUM; i += 1) {
        const v = x[o + 2 + i];
        if (v) addTo(tiles, z, w.NC, (b * NUM + i) * T, T, (v > 127 ? v - 256 : v) * numberScale[i]);
      }
      for (let k = 0; k < EFFECTS_SHOWN; k += 1) {
        const q = o + 2 + NUM + k * EFFECT_BYTES;
        if (!x[q]) break;
        const f = (b * counts.effects + x[q]) * T;
        addTo(tiles, z, w.FE, f, T, 1);
        const lasts = x[q + 1] & 63;
        if (lasts) addTo(tiles, z, w.FD, f, T, Math.min(lasts, 10) / 7);
        if (x[q + 1] & 64) addTo(tiles, z, w.FL, b * 2 * T, T, 1);
        if (x[q + 1] & 128) addTo(tiles, z, w.FL, (b * 2 + 1) * T, T, 1);
        if (x[q + 3]) addTo(tiles, z, w.SP, (b * 24 + x[q + 3]) * T, T, 1);
        const by = x[q + 2];
        if (by && by < 23) { hasCast[by - 1] = 1; addTo(casting, (by - 1) * T, w.AL, f, T, 1); }
      }
    }
    const hero = Math.max(x[at], x[at + PER]);
    if (hero) addTo(tiles, z, w.SL, (hero * 4 + (s % 11 < 9 ? (s % 11) % 3 : 3)) * T, T, 1);
    const gain = hero ? 1 : w.gh[0];
    for (let i = 0; i < T; i += 1) tiles[z + i] = tiles[z + i] > 0 ? tiles[z + i] * gain : 0;
  };

  // Each hero hears about the ones it will hit, and the ones that will hit it.
  const readAim = (x) => {
    let any = false;
    for (let i = AT_AIM; i < SIZE && !any; i += 1) any = !!x[i];
    if (!any) return false;
    news.fill(0);
    said.fill(0);
    for (let s = 0; s < SLOTS; s += 1) {
      if (!used[s] || s % 11 > 8) continue;
      for (let j = 0; j < T; j += 1) { const q = tiles[s * T + j]; if (q) addTo(said, s * R, seenAs, j * R, R, q); }
    }
    for (let c = 0; c < 18; c += 1) {
      const o = AT_AIM + c * 3;
      let m = x[o] | (x[o + 1] << 8) | (x[o + 2] << 16);
      if (!m || !used[slotOfTile(c)]) continue;
      for (let g = 0; m; g += 1, m >>= 1) {
        if (!(m & 1) || !used[slotOfTile(g)]) continue;
        const same = (c < 9) === (g < 9) ? 1 : 0;
        addTo(news, (same * 18 + c) * R, said, slotOfTile(g) * R, R, 1);
        addTo(news, ((2 + same) * 18 + g) * R, said, slotOfTile(c) * R, R, 1);
      }
    }
    return true;
  };

  // Reads a described moment into `whole`.
  const read = (x) => {
    hasCast.fill(0);
    casting.fill(0);
    for (let s = 0; s < SLOTS; s += 1) readTile(x, s);
    const aimed = readAim(x);
    whole.set(w.gb);
    for (let s = 0; s < SLOTS; s += 1) {
      if (!used[s]) continue;
      y.set(w.t2b);
      for (let j = 0; j < T; j += 1) { const v = tiles[s * T + j]; if (v) addTo(y, 0, t2, j * T, T, v); }
      if (aimed && s % 11 < 9) {
        const c = s < 11 ? s : s - 2;
        for (let k = 0; k < 4; k += 1) for (let r = 0; r < R; r += 1) { const v = news[(k * 18 + c) * R + r]; if (v) addTo(y, 0, heard[k], r * T, T, v); }
      }
      if (hasCast[s]) for (let i = 0; i < T; i += 1) y[i] += casting[s * T + i];
      for (let t = 0; t < T; t += 1) if (y[t] > 0) addTo(whole, 0, w.W, (s * T + t) * A, A, y[t]);
    }
    for (let j = 0; j < GLOBALS; j += 1) { const v = x[AT_GLOBALS + j]; if (v) addTo(whole, 0, globals, j * A, A, v * globalScale[j]); }
    for (let i = 0; i < 2 * POOL_BYTES; i += 1) {
      let m = x[AT_POOL + i];
      for (let k = 0; m; k += 1, m >>= 1) if (m & 1) addTo(whole, 0, w.PL, (i * 8 + k) * A, A, 1);
    }
    for (let k = 0; k < LASTS; k += 1) if (x[AT_LAST + k]) addTo(whole, 0, w.LT, (k * counts.spells + x[AT_LAST + k]) * A, A, 1);
    for (let i = 0; i < A; i += 1) if (whole[i] < 0) whole[i] = 0;
  };

  return {
    ids,
    // How well this moment looks for the side it is seen from.
    value(x) {
      read(x);
      lastLayer.set(w.h1b);
      for (let j = 0; j < A; j += 1) if (whole[j]) addTo(lastLayer, 0, h1, j * H, H, whole[j]);
      let v = w.h2b[0];
      for (let i = 0; i < H; i += 1) if (lastLayer[i] > 0) v += lastLayer[i] * w.h2w[i];
      return v;
    },
    // How likely each hero (by name) and place (0-10 own spots, 11 a ban) is next.
    likely(x, names, places) {
      read(x);
      pickLayer.set(w.p1b);
      for (let j = 0; j < A; j += 1) if (whole[j]) addTo(pickLayer, 0, p1, j * 64, 64, whole[j]);
      const out = [];
      for (const name of names) {
        const hero = (ids.hero.get(name) || 0) - 2;
        for (const place of places) {
          if (hero < 0) { out.push(-20); continue; } // newer than the network
          const o = hero * 12 + place;
          let v = w.p2b[o];
          for (let i = 0; i < 64; i += 1) if (pickLayer[i] > 0) v += w.p2w[o * 64 + i] * pickLayer[i];
          out.push(v);
        }
      }
      return out;
    },
  };
}

const WEIGHT_FILES = {
  grand: () => import('./fullBrainWeights/grand.js'),
  queen: () => import('./fullBrainWeights/queen.js'),
  omens: () => import('./fullBrainWeights/omens.js'),
  skirmish: () => import('./fullBrainWeights/skirmish.js'),
  market: () => import('./fullBrainWeights/market.js'),
};
export const fullBrainKnows = (map) => !!WEIGHT_FILES[map || 'grand'];
const networks = {}; // by map, once asked for
export function fullBrainReady(map) {
  const id = map || 'grand';
  if (!WEIGHT_FILES[id]) return Promise.reject(new Error(`no full brain for ${id}`));
  if (!networks[id]) {
    networks[id] = WEIGHT_FILES[id]()
      .then((m) => makeFullNetwork(m.WEIGHTS))
      .catch((error) => { delete networks[id]; throw error; }); // try again next time
  }
  return networks[id];
}

// ---- the rules, played forward ----

const isAlive = (t) => !!(t && t.hero && !t._dead && !(typeof t.currentHealth === 'number' && t.currentHealth <= 0));
const BOARDS = ['p1Main', 'p2Main', 'p1Reserve', 'p2Reserve'];
// A copy the rules can change freely. What is printed on the cards never
// changes, so that is shared.
const shallow = (o) => (o && typeof o === 'object' ? { ...o } : o);
function copyTile(t) {
  const c = { ...t };
  if (!t || !(t.hero || t._mine)) return c;
  if (t.hero) c.hero = { ...t.hero };
  if (t._mine) c._mine = { ...t._mine };
  if (t.effects) c.effects = t.effects.map(shallow);
  if (t._passives) c._passives = t._passives.map(shallow);
  if (t._castsRemaining) c._castsRemaining = { ...t._castsRemaining };
  if (t.spellCasts) c.spellCasts = t.spellCasts.map(shallow);
  return c;
}

function applyOmens(boards, round) {
  const omens = omensForRound(round);
  for (const key of BOARDS) {
    for (const tile of boards[key]) {
      if (tile?.hero?._mapEffect) delete tile.hero._mapEffect;
      if (Array.isArray(tile?.effects) && tile.effects.some((e) => e && e._mapEffect)) {
        tile.effects = tile.effects.filter((e) => !(e && e._mapEffect));
        recomputeModifiers(tile);
      }
    }
  }
  for (const side of ['p1', 'p2']) {
    for (const kind of ['blessing', 'curse']) {
      const tile = boards[`${side}Main`][omens[playerOf(side)][kind]];
      if (!isAlive(tile)) continue;
      tile.effects = (tile.effects || []).filter((e) => !(e && e._mapEffect));
      tile.hero._mapEffect = { ...OMEN_EFFECTS[kind] };
      keepMapEffect(tile);
    }
  }
}

const ROUND_OPTIONS = { castDelayMs: 0, postEffectDelayMs: 0, reactionDelayMs: 0, postCastDelayMs: 0, speedMultiplier: 1, quiet: true, realtimeDelays: false };
const asIfShown = () => {}; // map effects are put back each time a step is shown
// Plays one round. arrow: who holds priority as it starts; the result says who
// holds it as it ends (a tie hands it over). win: null, 'p1', 'p2' or 'draw'.
async function playRound(s, round, arrow, map) {
  await rest();
  const c = {};
  for (const key of BOARDS) c[key] = (s[key] || []).map(copyTile);
  if (map === 'omens') applyOmens(c, round);
  const r = await executeRound({
    p1Board: c.p1Main, p2Board: c.p2Main, p1Reserve: c.p1Reserve, p2Reserve: c.p2Reserve,
    addLog: null, priorityPlayer: playerOf(arrow), roundNumber: round, lastCastActionBySide: s.last || null, gameMode: 'classic',
  }, { ...ROUND_OPTIONS, onStep: map === 'omens' ? asIfShown : null });
  return {
    p1Main: r.p1Board, p2Main: r.p2Board, p1Reserve: r.p1Reserve, p2Reserve: r.p2Reserve,
    last: r.lastCastActionBySide || s.last || null, arrow: sideOf(r.priorityPlayer),
    win: r.winner === 'player1' ? 'p1' : r.winner === 'player2' ? 'p2' : r.winner ? 'draw' : null,
  };
}

// Teams on their starting tiles. Those are kept and shared, so only ever read
// them; playRound copies.
const blankBoards = {};
function blankFor(map) {
  if (!blankBoards[map]) {
    const s = { phase: 'draft', step: 0, roundNumber: 0, mapId: 'grand', availableHeroes: [], bans: [], priorityPlayer: 'player1', gameMode: 'classic', p1Main: makeEmptyMain('player1'), p1Reserve: makeReserve('player1'), p2Main: makeEmptyMain('player2'), p2Reserve: makeReserve('player2') };
    blankBoards[map] = map === 'grand' ? s : applyMapToNewGame(s, map, {}) || s;
  }
  return blankBoards[map];
}
const startingTiles = new Map();
async function startingTile(name, side, reserve, index) {
  const key = `${name}|${side}|${reserve ? 'R' : ''}${index}`;
  if (!startingTiles.has(key)) {
    const hero = structuredClone(heroByName.get(name));
    if (hero.fixedPositional) hero._startingRow = reserve ? 'reserve' : ROWS[rowOf(side, false, index)];
    const s = await processMove(structuredClone(blankFor('grand')), { type: 'draftHero', hero, player: playerOf(side), tileIndex: index, tileType: reserve ? 'reserve' : 'main' });
    startingTiles.set(key, JSON.parse(JSON.stringify(s[`${side}${reserve ? 'Reserve' : 'Main'}`][index])));
  }
  return startingTiles.get(key);
}
// teams: { p1: [[name, reserve, index, queen]], p2 }. The Throne's Queens stand
// where the map puts them.
async function standing(teams, map) {
  const empty = blankFor(map);
  const s = { last: null };
  for (const key of BOARDS) s[key] = (empty[key] || []).slice();
  for (const side of ['p1', 'p2']) {
    for (const [name, reserve, index, queen] of teams[side]) {
      if (!queen) s[`${side}${reserve ? 'Reserve' : 'Main'}`][index] = await startingTile(name, side, reserve, index);
    }
  }
  return s;
}

// Between rounds the arrow's holder moves first and last, then the arrow passes
// over for the next round.
const moveOrder = (arrow) => [arrow, other(arrow), other(arrow), arrow];
const nextPhase = (g, after) => ({ map: g.map, s: after, round: g.round + 1, first: other(after.arrow), sequence: moveOrder(after.arrow), i: 0 });

// ---- judging a moment ----

const WON = 9; // surer than the network ever is
const outcome = (win, me) => (win === 'draw' ? 0 : win === me ? WON : -WON);
const chance = (v) => 1 / (1 + Math.exp(-v));
const luck = () => -Math.log(-Math.log(Math.random() + 1e-12) + 1e-12);
const bufA = new Uint8Array(SIZE);
const bufB = new Uint8Array(SIZE);

// How good a moment is for `me`: seen from both sides, so it is always fair.
function judge(net, g, s, looked, me) {
  describe(g, s, looked, net.ids, bufA);
  const v = (net.value(bufA) - net.value(turnAround(bufA, bufB))) / 2;
  return me === 'p1' ? v : -v;
}

const turnOf = (g) => (g.draft ? sideOf(g.actions[g.i].player) : g.sequence[g.i]);
const isOver = (g) => g.i >= g.actions.length;
const firstLook = async (net, g, me) => judge(net, g, await standing(g.teams, g.map), null, me);

// A finished draft with its first two rounds played, nobody moving.
async function finishedWorth(net, g, me) {
  const s = await standing(g.teams, g.map);
  let q = await playRound(s, 1, g.first, g.map);
  let flipped = q.arrow !== g.first;
  if (!q.win) {
    const arrow = other(q.arrow);
    q = await playRound(q, 2, arrow, g.map);
    flipped = flipped !== (q.arrow !== arrow);
  }
  q.flipped = flipped;
  return q.win ? outcome(q.win, me) : judge(net, g, s, q, me);
}

// A battle position with the next round played.
async function battleWorth(net, g, me) {
  const q = await playRound(g.s, g.round, g.first, g.map);
  if (q.win) return outcome(q.win, me);
  q.flipped = q.arrow !== g.first;
  return judge(net, g, g.s, q, me);
}

// ---- drafting ----
// g: { draft: true, map, first, actions, i, teams, pools: { p1: [names], p2 }, shared }

function openSpots(g, side) {
  const size = teamSize(g.map);
  const mine = g.teams[side];
  const taken = new Set(mine.map((h) => (h[1] ? 'R' : '') + h[2]));
  const spots = [];
  if (mine.filter((h) => !h[1]).length < size.main) for (let i = 0; i < 9; i += 1) if (!taken.has(`${i}`)) spots.push([false, i]);
  if (mine.filter((h) => h[1]).length < size.reserve) spots.push([true, taken.has('R0') ? 1 : 0]);
  return spots;
}

function draftOptions(g) {
  const side = turnOf(g);
  const pool = g.pools[side];
  const without = (name) => {
    const left = pool.filter((n) => n !== name);
    return g.shared ? { p1: left, p2: left } : { ...g.pools, [side]: left };
  };
  if (g.actions[g.i].type === 'ban') return pool.map((name) => ({ name, place: 11, after: { ...g, pools: without(name), i: g.i + 1 } }));
  const spots = openSpots(g, side);
  return pool.flatMap((name) => spots.map(([reserve, index]) => ({
    name, reserve, index, place: slotOf(side, reserve, index, side),
    after: { ...g, teams: { ...g.teams, [side]: [...g.teams[side], [name, reserve, index]] }, pools: without(name), i: g.i + 1 },
  })));
}

// How likely each hero and spot is to come next.
async function likelyNext(net, g, places) {
  const side = turnOf(g);
  const s = await standing(g.teams, g.map);
  describe(g, s, null, net.ids, bufA);
  return net.likely(side === 'p1' ? bufA : turnAround(bufA, bufB), g.pools[side], places);
}

// The rest of the draft, the way it usually goes, a little different each time.
async function fillOut(net, start, spread) {
  const g = { ...start, teams: { p1: [...start.teams.p1], p2: [...start.teams.p2] } };
  const p1 = [...start.pools.p1];
  g.pools = start.shared ? { p1, p2: p1 } : { p1, p2: [...start.pools.p2] };
  for (; g.i < g.actions.length; g.i += 1) {
    const side = turnOf(g);
    const pool = g.pools[side];
    const ban = g.actions[g.i].type === 'ban';
    const spots = ban ? null : openSpots(g, side);
    const places = ban ? [11] : spots.map(([reserve, i]) => slotOf(side, reserve, i, side));
    if (!pool.length || !places.length) continue;
    const scores = await likelyNext(net, g, places);
    let best = 0;
    let bestScore = -1e9;
    scores.forEach((v, j) => { const q = v + spread * luck(); if (q > bestScore) { bestScore = q; best = j; } });
    const [name] = pool.splice(Math.floor(best / places.length), 1);
    if (!ban) g.teams[side].push([name, ...spots[best % places.length]]);
  }
  return g;
}

// The choices worth looking at from here, each with how much to look at it.
// full: judge every one, not just the usual ones.
async function branches(net, g, wide, full) {
  const me = turnOf(g);
  let options = draftOptions(g);
  if (!options.length) return [];
  const places = [...new Set(options.map((o) => o.place))];
  const scores = await likelyNext(net, g, places);
  let top = -1e9;
  for (const v of scores) top = Math.max(top, v);
  let sum = 0;
  // Options come hero by hero, spot by spot: the same order as the scores.
  options.forEach((o, j) => { o.share = Math.exp(scores[j] - top); sum += o.share; });
  for (const o of options) o.share /= sum;
  options.sort((a, b) => b.share - a.share);
  if (full) {
    for (const o of options) { o.look = await firstLook(net, o.after, me); await rest(); }
    const byLook = [...options].sort((a, b) => b.look - a.look).slice(0, wide);
    options = [...new Set([...byLook, ...options.slice(0, wide >> 1)])];
    let total = 0;
    for (const o of options) { o.pull = Math.exp((o.look - byLook[0].look) * 6); total += o.pull; }
    for (const o of options) o.share = 0.5 * o.share + (0.5 * o.pull) / total;
  } else {
    options = options.slice(0, wide);
    for (const o of options) o.look = null;
  }
  let total = 0;
  for (const o of options) total += o.share + 0.004;
  for (const o of options) Object.assign(o, { share: (o.share + 0.004) / total, tries: 0, wins: 0, next: null, before: null });
  return options;
}

// Walks down to a line not looked at yet. rate: how good an option looks so far
// for the side choosing it.
function walkDown(root, rate, curiosity) {
  const path = [root];
  let node = root;
  while (node.next && node.next.length) {
    const side = turnOf(node.after);
    const reach = Math.sqrt(node.tries + 1);
    let best = null;
    let bestScore = -1e9;
    for (const o of node.next) {
      const score = rate(o, node, side) + (curiosity * o.share * reach) / (1 + o.tries);
      if (score > bestScore) { bestScore = score; best = o; }
    }
    node = best;
    path.push(node);
  }
  return path;
}

const FIRST_WIDTHS = [40, 30, 14, 8];
async function quickSearch(net, g, ms, looks = Infinity) {
  const start = clockNow();
  const me = turnOf(g);
  const root = { after: g, next: await branches(net, g, FIRST_WIDTHS[0], true), tries: 0, wins: 0 };
  if (root.next.length < 2) return root;
  const rate = (o, node, side) => {
    const mine = (x) => (side === me ? x.wins / x.tries : 1 - x.wins / x.tries);
    if (o.tries) return mine(o);
    const usual = node.tries ? mine(node) - 0.08 : 0.5;
    return o.look != null ? 0.5 * usual + 0.5 * chance(o.look) : usual;
  };
  for (let n = 0; n < looks && clockNow() - start < ms; n += 1) {
    const path = walkDown(root, rate, 0.9);
    const node = path[path.length - 1];
    const depth = path.length - 1;
    if (!isOver(node.after) && node.tries >= (depth < 2 ? 2 : 3)) {
      node.next = await branches(net, node.after, FIRST_WIDTHS[Math.min(depth, 3)], depth < 3);
      if (!node.next.length) node.next = null;
    }
    const end = isOver(node.after) ? node.after : await fillOut(net, node.after, 1);
    const won = chance(await finishedWorth(net, end, me));
    for (const o of path) { o.tries += 1; o.wins += won; }
  }
  return root;
}

// The best of a few moves by the next round, for playing lines on quickly.
async function quickMove(net, g, few) {
  const me = turnOf(g);
  let options = battleOptions(g);
  if (few && options.length > few) {
    for (let i = 0; i < few; i += 1) {
      const j = i + Math.floor(Math.random() * (options.length - i));
      [options[i], options[j]] = [options[j], options[i]];
    }
    options = options.slice(0, few);
  }
  let best = null;
  for (const o of options) {
    const v = await battleWorth(net, o.after, me);
    if (!best || v > best.value) best = { ...o, value: v };
  }
  return best;
}

// A finished draft played on through its first round and movement phase, both
// sides moving sensibly, and the round after that.
async function playedWorth(net, d, me, few) {
  let g = { map: d.map, s: await standing(d.teams, d.map), round: 1, first: d.first, sequence: moveOrder(other(d.first)), i: 4 };
  for (let phase = 0; ; phase += 1) {
    const q = await playRound(g.s, g.round, g.first, g.map);
    if (q.win) return chance(outcome(q.win, me));
    if (phase >= 1) { q.flipped = q.arrow !== g.first; return chance(judge(net, g, g.s, q, me)); }
    g = nextPhase(g, q);
    while (g.i < 4) g = (await quickMove(net, g, few)).after;
  }
}

const SECOND_WIDTHS = [10, 10, 6, 4];
const PLAYED_MOVES = 10; // moves looked at each time a line is played on
// Keeps the lines the quick search liked, with at most two spots per hero, and
// starts counting again.
function keepBest(node, depth) {
  if (!node.next) return;
  for (const o of node.next) o.liked = o.tries + o.share * 4;
  node.next.sort((a, b) => b.liked - a.liked);
  const spots = {};
  const kept = [];
  for (const o of node.next) {
    spots[o.name] = (spots[o.name] || 0) + 1;
    if (spots[o.name] > 2) continue;
    kept.push(o);
    if (kept.length >= SECOND_WIDTHS[Math.min(depth, 3)]) break;
  }
  let total = 0;
  for (const o of kept) total += Math.sqrt(o.tries + 0.5);
  for (const o of kept) {
    o.before = o.tries ? o.wins / o.tries : null;
    o.share = (0.5 * Math.sqrt(o.tries + 0.5)) / total + 0.5 / kept.length;
    o.tries = 0;
    o.wins = 0;
    keepBest(o, depth + 1);
  }
  node.next = kept;
}

// light: { looks, tries } for a rival who thinks less (see FULL_BRAIN_LEVELS):
// here only the quick search, stopping after `looks` drafts.
async function chooseDraft(net, g, ms, light = null) {
  const me = turnOf(g);
  if (light) {
    const { next } = await quickSearch(net, g, ms, light.looks);
    const rate = (o) => (o.tries ? o.wins / o.tries : 0);
    return next.sort((a, b) => b.tries - a.tries || rate(b) - rate(a))[0] || null;
  }
  const root = await quickSearch(net, g, ms / 4);
  if (root.next.length < 2) return root.next[0] || null;
  const start = clockNow();
  keepBest(root, 0);
  root.tries = 0;
  root.wins = 0;
  const rate = (o, node, side) => {
    const usual = node.tries ? (side === me ? node.wins / node.tries : 1 - node.wins / node.tries) : 0.5;
    const before = o.before != null ? (side === me ? o.before : 1 - o.before) : usual;
    const wins = side === me ? o.wins : o.tries - o.wins;
    return (wins + 2 * (0.5 * before + 0.5 * usual)) / (o.tries + 2);
  };
  while (clockNow() - start < ms - ms / 4) {
    const path = walkDown(root, rate, 0.6);
    const node = path[path.length - 1];
    const depth = path.length - 1;
    if (!isOver(node.after) && !node.next && node.tries >= 4) {
      node.next = await branches(net, node.after, SECOND_WIDTHS[Math.min(depth, 3)], depth < 3);
      for (const o of node.next) o.before = o.look != null ? (turnOf(node.after) === me ? chance(o.look) : 1 - chance(o.look)) : null;
      if (!node.next.length) node.next = null;
    }
    const end = isOver(node.after) ? node.after : await fillOut(net, node.after, 0.8);
    const won = await playedWorth(net, end, me, PLAYED_MOVES);
    for (const o of path) { o.tries += 1; o.wins += won; }
  }
  return root.next.sort((a, b) => b.tries - a.tries)[0];
}

// ---- battle ----
// g: { map, s (boards), round (the next one), first (who holds priority in it), sequence, i }

function battleOptions(g) {
  const side = turnOf(g);
  return legalMoves(g.s, side).map((move) => ({ move, after: { ...g, s: move.skip ? g.s : { ...applyMove(g.s, side, move), last: g.s.last }, i: g.i + 1 } }));
}

// Both sides moving well through the rest of this phase, the round and the
// whole next phase: `me`'s chance after that.
async function playOn(net, start, me) {
  let g = start;
  for (let phase = 0; ; phase += 1) {
    while (g.i < 4) g = (await quickMove(net, g, 0)).after;
    if (phase >= 1) return chance(await battleWorth(net, g, me));
    const q = await playRound(g.s, g.round, g.first, g.map);
    if (q.win) return chance(outcome(q.win, me));
    g = nextPhase(g, q);
  }
}

const LOOKED_INTO = 5; // moves played on
const MOST_TRIES = 12;
// light.tries: how many times the best moves are played on, at most.
async function chooseBattle(net, g, ms, light = null) {
  const start = clockNow();
  const me = turnOf(g);
  const options = battleOptions(g);
  for (const o of options) o.value = await battleWorth(net, o.after, me);
  options.sort((a, b) => b.value - a.value);
  if (options.length < 2) return options[0] || null;
  let top = options.slice(0, LOOKED_INTO);
  for (const o of top) { o.sum = 0; o.tries = 0; }
  const worth = (o) => (chance(o.value) + o.sum) / (1 + o.tries); // the first look counts as one try
  for (let n = 0; clockNow() - start < ms; n += 1) {
    for (const o of top) {
      if (clockNow() - start > ms && n > 0) break;
      o.sum += await playOn(net, o.after, me);
      o.tries += 1;
    }
    top.sort((a, b) => worth(b) - worth(a));
    if (n === 1) top = top.slice(0, 3);
    if (n >= (light ? light.tries : MOST_TRIES) - 1) break;
  }
  return top[0];
}

// ---- what the game calls ----

// state: the boards, plus { mapId, marketTeams, priorityPlayer, actions, step }
function draftFrom(state, side, type, poolNames) {
  const map = state.mapId || 'grand';
  const teams = { p1: [], p2: [] };
  for (const s of ['p1', 'p2']) {
    (state[`${s}Main`] || []).forEach((t, i) => { if (t?.hero) teams[s].push([t.hero.name, false, i, !!t.hero._queen]); });
    (state[`${s}Reserve`] || []).forEach((t, i) => { if (t?.hero) teams[s].push([t.hero.name, true, i, false]); });
  }
  const shared = !state.marketTeams;
  let pools = { p1: poolNames, p2: poolNames };
  if (!shared) {
    const left = (s) => {
      const placed = new Set(teams[s].map((h) => h[0]));
      return (state.marketTeams[playerOf(s)] || []).map((h) => h.name).filter((n) => !placed.has(n));
    };
    pools = { p1: left('p1'), p2: left('p2') };
  }
  const actions = state.actions || draftActions(map, { noBans: !!state.noBans });
  const i = Number(state.step || 0);
  if (!actions[i] || actions[i].type !== type || sideOf(actions[i].player) !== side) throw new Error('not this side\'s turn in the draft');
  const first = state.priorityPlayer ? sideOf(state.priorityPlayer) : (Math.random() < 0.5 ? 'p1' : 'p2');
  return { draft: true, map, first, actions, i, teams, pools, shared };
}

export async function fullBrainBan(pool, state, side, timeLimitMs, light = null) {
  const choice = await chooseDraft(await fullBrainReady(state.mapId), draftFrom(state, side, 'ban', pool.map((h) => h.name)), timeLimitMs, light);
  return choice && pool.find((h) => h.name === choice.name);
}

export async function fullBrainPick(pool, state, side, timeLimitMs, light = null) {
  const choice = await chooseDraft(await fullBrainReady(state.mapId), draftFrom(state, side, 'pick', pool.map((h) => h.name)), timeLimitMs, light);
  const hero = choice && pool.find((h) => h.name === choice.name);
  return hero ? { hero, slotIndex: choice.index, slotType: choice.reserve ? 'reserve' : 'main' } : null;
}

// state: the boards after a round, plus { roundNumber (rounds played), mapId,
// lastCastActionBySide }. Returns { sourceId, destinationId } or { skip: true }.
export async function fullBrainMove(state, side, phase, timeLimitMs, light = null) {
  const sequence = phase.sequence.map(sideOf);
  if (sequence[phase.index] !== side) throw new Error('not this side\'s turn to move');
  const choice = await chooseBattle(await fullBrainReady(state.mapId), {
    map: state.mapId || 'grand',
    s: { p1Main: state.p1Main, p2Main: state.p2Main, p1Reserve: state.p1Reserve || [], p2Reserve: state.p2Reserve || [], last: state.lastCastActionBySide || null },
    round: Number(state.roundNumber || 0) + 1,
    first: other(sequence[0]), // priority passes to the other side after this
    sequence,
    i: Number(phase.index || 0),
  }, timeLimitMs, light);
  return choice ? choice.move : { skip: true };
}

// The rest of a draft at once, on instinct: the picks he finds likeliest for both
// sides, no thinking ahead. Returns { p1, p2 }: [name, reserve, index] in order.
export async function fullBrainFinishDraft(state) {
  const action = (state.actions || draftActions(state.mapId || 'grand', { noBans: !!state.noBans }))[Number(state.step || 0)];
  const g = draftFrom(state, sideOf(action.player), action.type, state.availableHeroes.map((h) => h.name));
  const { teams } = await fillOut(await fullBrainReady(state.mapId), g, 0);
  return { p1: teams.p1.slice(g.teams.p1.length), p2: teams.p2.slice(g.teams.p2.length) };
}

// For checks against the training code.
export const inside = { describe, turnAround, judge, standing, chooseDraft, chooseBattle, draftFrom };
