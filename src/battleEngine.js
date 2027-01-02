// Expanded minimal battle engine
// - Increments energy each round
// - Collects simple spell casts from tiles (`tile.spellCasts`)
// - Orders casts by speed (and optional priority tie-break)
// - Resolves simple payloads: damage/heal to target descriptors
// The engine is intentionally simple but provides clear extension points.

/* ==================== BOARD LAYOUT REFERENCE ====================
 * Each board is a 3x3 grid stored as a flat array [0..8]:
 *
 *   P1 Board        P2 Board
 *   [0, 1, 2]       [0, 1, 2]
 *   [3, 4, 5]       [3, 4, 5]
 *   [6, 7, 8]       [6, 7, 8]
 *
 * ROW DEFINITIONS (front/middle/back are relative to each player):
 *   P1: Front = [2,5,8], Middle = [1,4,7], Back = [0,3,6]
 *   P2: Front = [0,3,6], Middle = [1,4,7], Back = [2,5,8]
 *   P3: Front = [0,1,2], Middle = [3,4,5], Back = [6,7,8]
 *
 * COLUMN DEFINITIONS (vertical slices):
 *   Column 0 = [0,1,2], Column 1 = [3,4,5], Column 2 = [6,7,8]
 *
 * PROJECTILE/COLUMN TARGETING:
 *   - Columns mirror across boards (P1 col 0 targets P2 col 0, etc.)
 *   - Example: P1 casting from column [0,1,2] targets P2's [0,1,2]
 *   - Column attacks hit all 3 tiles in the target column
 *   - Projectiles hit front-most occupied tile first (P2: 0, then 1, then 2)
 *
 * VISUAL NOTE: The boards face each other, so P1's front (2,5,8) is
 * closest to P2's front (0,3,6).
 * ================================================================
 */

import { resolveTargets, indexToRow, indexToColumn, columnIndicesForBoard } from './targeting.js';
import { buildPayloadFromSpec, applyEffectsToTile, heroCredit, capHealingEffectDuration, HEALING_DURATION_CAP_ROUNDS } from './spell.js';
import { getSpellById, SPELLS } from './spells.js';
import { EFFECTS } from './effects.js';
import { HEROES } from './heroes.js';
import { incEnergy, findTileInBoards, recomputeModifiers, applyPayloadToTarget, ensureHeroInstanceId, keepMapEffect } from '../shared/gameLogic.js';

// Configurable default reaction animation delay (ms) used when showing reaction pulses
// Increased to 1000ms so reaction procs (e.g., Prayer, Bleed reactions)
// have a visible pause before applying their effects.
const DEFAULT_REACTION_DELAY_MS = 1000;
// How long to display a pulse (damage/heal float) before applying the stat change
const DEFAULT_PULSE_DISPLAY_MS = 0;
// How long to wait after a cast (post-apply) before resolving the next cast
const DEFAULT_POST_CAST_DELAY_MS = 3000;
// Scale a precast glow based on the effect magnitude
const getEffectPrecastScale = (amount) => {
  const v = Math.abs(Number(amount || 0));
  return Math.min(1.8, Math.max(0.85, 0.9 + v / 8));
};
// Global counter for queued cast IDs so we can track/process casts across
// repeated collect calls and avoid duplicate execution when re-collecting.
let _queuedCastCounter = 0;

// Health cap handling: by default non-monster heroes have a hard cap of 15 HP.
function isMonster(tile) {
  return !!(tile && tile.hero && tile.hero.monster === true);
}
function capHealthForTile(tile, health) {
  if (isMonster(tile)) return health;
  if (tile && tile.hero && tile.hero.towerNoHealthCap) return health;
  return Math.min(15, health == null ? 0 : Number(health));
}
function ensureTileHealthInitialized(tile) {
  if (!tile) return;
  if (typeof tile.currentHealth === 'undefined' || tile.currentHealth === null) {
    const base = (tile.hero && typeof tile.hero.health === 'number') ? Number(tile.hero.health) : 0;
    tile.currentHealth = capHealthForTile(tile, base);
  }
}

function indexToVisualColumn(index) {
  const idx = Number(index || 0);
  return ((idx % 3) + 3) % 3;
}

function indexToVisualRow(index) {
  const idx = Number(index || 0);
  return Math.floor(idx / 3);
}

function indexToVisualGlobalX(index, boardShort = 'p1') {
  const col = indexToVisualColumn(index);
  if (boardShort === 'p2') return col + 3;
  if (boardShort === 'p3') return col + 6;
  return col;
}

function findNearestEmptyMainIndex(mainBoard = [], fromIndex = 0) {
  const srcRow = indexToVisualRow(fromIndex);
  const srcCol = indexToVisualColumn(fromIndex);
  const candidates = [];
  for (let i = 0; i < (mainBoard || []).length; i++) {
    const slot = mainBoard[i];
    if (slot && slot.hero) continue;
    const row = indexToVisualRow(i);
    const col = indexToVisualColumn(i);
    const dist = Math.abs(row - srcRow) + Math.abs(col - srcCol);
    candidates.push({ index: i, dist });
  }
  if (!candidates.length) return -1;
  candidates.sort((a, b) => {
    if (a.dist !== b.dist) return a.dist - b.dist;
    return a.index - b.index;
  });
  return Number(candidates[0].index);
}

function isSideAliveMain(boardArr) {
  return (boardArr || []).some(t => t && t.hero && !t._dead && (typeof t.currentHealth !== 'number' || t.currentHealth > 0));
}

function getAliveSidesMain(p1Board, p2Board, p3Board) {
  const alive = [];
  if (isSideAliveMain(p1Board)) alive.push('p1');
  if (isSideAliveMain(p2Board)) alive.push('p2');
  if (isSideAliveMain(p3Board)) alive.push('p3');
  return alive;
}

const BOOK_ORDER_P1 = [2,5,8,1,4,7,0,3,6];
const BOOK_ORDER_P2 = [6,3,0,7,4,1,8,5,2];
const BOOK_ORDER_P3 = [0,1,2,3,4,5,6,7,8];

function sideFromBoardName(boardName = '') {
  const name = String(boardName || '');
  if (name.startsWith('p1')) return 'p1';
  if (name.startsWith('p2')) return 'p2';
  return 'p3';
}

function getVisualBookOrderIndices(boardArr = [], boardName = 'p1Board') {
  const side = sideFromBoardName(boardName);
  const base = side === 'p2' ? BOOK_ORDER_P2 : (side === 'p3' ? BOOK_ORDER_P3 : BOOK_ORDER_P1);
  return base.filter(i => i >= 0 && i < (boardArr || []).length);
}

// Each spell (or basic attack) being resolved gets a fresh token, so a hero
// with Awaken gains Speed once per spell even when that spell hits it twice
// (Combo, follow-up strikes, shoves).
let awakenCastToken = null;
const newAwakenCastToken = () => { awakenCastToken = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`; };

function triggerEnemyTargetedSpeedPassives(attackerRef, targetRef, addLog, options = {}) {
  try {
    // Basic attacks count too: any enemy spell or basic attack aimed at the hero.
    if (!attackerRef || !targetRef || !targetRef.tile || !targetRef.tile.hero) return;
    const attackerSide = String(attackerRef.boardName || '').startsWith('p1')
      ? 'p1'
      : (String(attackerRef.boardName || '').startsWith('p2') ? 'p2' : 'p3');
    const targetSide = String(targetRef.boardName || '').startsWith('p1')
      ? 'p1'
      : (String(targetRef.boardName || '').startsWith('p2') ? 'p2' : 'p3');
    if (attackerSide === targetSide) return;

    const targetTile = targetRef.tile;
    const targetEffects = [
      ...((Array.isArray(targetTile.effects) ? targetTile.effects : [])),
      ...((Array.isArray(targetTile._passives)
        ? targetTile._passives
        : (targetTile.hero && Array.isArray(targetTile.hero.passives) ? targetTile.hero.passives : [])))
    ];
    const passive = targetEffects.find(e => e && (e.onEnemyTargetedGainSpeed || e.name === 'Awaken'));
    if (!passive) return;

    const gain = Math.max(0, Number(passive.onEnemyTargetedGainSpeed || 0));
    if (gain <= 0) return;
    if (awakenCastToken && targetTile._awakenCast === awakenCastToken) return;
    if (awakenCastToken) targetTile._awakenCast = awakenCastToken;

    const currentBase = Number((targetTile.hero && targetTile.hero.speed) || 0);
    const currentRuntime = (typeof targetTile.currentSpeed === 'number')
      ? Number(targetTile.currentSpeed)
      : currentBase;
    let next = currentRuntime + gain;
    if (typeof passive.minSpeed === 'number') next = Math.max(Number(passive.minSpeed), next);
    if (typeof passive.maxSpeed === 'number') next = Math.min(Number(passive.maxSpeed), next);

    targetTile.hero.speed = next;
    targetTile.currentSpeed = next;
    try { recomputeModifiers(targetTile); } catch (e) {}

    addLog && addLog(`  > ${targetTile.hero.name || 'Hero'} ${passive.name || 'passive'}: Speed is now ${Number(targetTile.currentSpeed || 0)}.`);
  } catch (e) {}
}

function triggerAllyCastEnergyPassives(casterRef, spellId, p1Board, p2Board, p3Board, addLog) {
  try {
    if (!casterRef || !casterRef.boardName) return;
    if (spellId === 'basicAttack') return;
    const casterSide = String(casterRef.boardName).startsWith('p1')
      ? 'p1'
      : (String(casterRef.boardName).startsWith('p2') ? 'p2' : 'p3');
    const casterIndex = Number(casterRef.index);
    const boardArr = casterSide === 'p1' ? p1Board : (casterSide === 'p2' ? p2Board : p3Board);
    if (!Array.isArray(boardArr)) return;
    const casterBoardName = String(casterRef.boardName || '');
    const casterTile = Number.isFinite(casterIndex) ? boardArr[casterIndex] : null;
    const casterHero = (casterTile && casterTile.hero)
      ? casterTile.hero
      : ((casterRef && casterRef.tile && casterRef.tile.hero) ? casterRef.tile.hero : null);
    const casterInstanceId = casterHero && casterHero._instanceId ? String(casterHero._instanceId) : null;

    for (let i = 0; i < boardArr.length; i++) {
      const tile = boardArr[i];
      if (!tile || !tile.hero || tile._dead || (typeof tile.currentHealth === 'number' && tile.currentHealth <= 0)) continue;
      const allEffects = [
        ...((Array.isArray(tile.effects) ? tile.effects : [])),
        ...((Array.isArray(tile._passives)
          ? tile._passives
          : (tile.hero && Array.isArray(tile.hero.passives) ? tile.hero.passives : [])))
      ];
      const passive = allEffects.find(e => e && (e.onAllyCastGainEnergy || e.name === 'Link'));
      if (!passive) continue;
      const tileInstanceId = (tile.hero && tile.hero._instanceId) ? String(tile.hero._instanceId) : null;
      const sameBoardAndIndex = (
        String(tile.boardName || (casterSide === 'p1' ? 'p1Board' : (casterSide === 'p2' ? 'p2Board' : 'p3Board'))) === casterBoardName
        && Number(i) === Number(casterIndex)
      );
      const recipientIsCaster =
        sameBoardAndIndex ||
        (Number.isFinite(casterIndex) && i === casterIndex) ||
        (casterTile && tile === casterTile) ||
        (casterHero && tile.hero === casterHero) ||
        (!!casterInstanceId && !!tileInstanceId && casterInstanceId === tileInstanceId);
      const onlyOtherAlliesCast = (passive && passive.name === 'Link')
        ? true
        : (passive.onlyOtherAlliesCast !== false);
      if (onlyOtherAlliesCast && recipientIsCaster) continue;
      const gain = Math.max(0, Number(passive.onAllyCastGainEnergy || 0));
      if (gain <= 0) continue;
      const cur = (tile.currentEnergy != null) ? Number(tile.currentEnergy) : Number((tile.hero && tile.hero.energy) || 0);
      tile.currentEnergy = Math.max(0, cur + gain);
      clampEnergy(tile);
      addLog && addLog(`  > ${tile.hero && tile.hero.name ? tile.hero.name : 'Hero'} Link: gained ${gain} Energy from ally cast.`);
    }
  } catch (e) {}
}

function maybeTriggerCrumblePassive(tile, previousHealth, nextHealth, addLog) {
  if (!tile || !tile.hero) return;
  if (!(Number(previousHealth) >= 7 && Number(nextHealth) < 7)) return;

  if (!tile._passives && tile.hero && Array.isArray(tile.hero.passives)) {
    tile._passives = tile.hero.passives.map(e => ({ ...e }));
  }

  const crumble = Array.isArray(tile._passives)
    ? tile._passives.find(p => p && p.name === 'Crumble' && !p._used)
    : null;
  if (!crumble) return;

  crumble._used = true;
  const currentBaseArmor = Number((tile.hero && tile.hero.armor) || 0);
  tile.hero.armor = Math.max(0, currentBaseArmor - 1);
  try { recomputeModifiers(tile); } catch (e) {}
  addLog && addLog(`  > ${tile.hero.name || 'Rock Golem'} Crumble triggered: base Armor reduced by 1.`);
}

function applyHealthDelta(tile, delta) {
  if (!tile) return;
  ensureTileHealthInitialized(tile);
  if (!tile._passives && tile.hero && Array.isArray(tile.hero.passives)) {
    tile._passives = tile.hero.passives.map(e => ({ ...e }));
  }
  const cur = Number(tile.currentHealth || 0);
  const next = cur + Number(delta || 0);
  tile.currentHealth = capHealthForTile(tile, next);
  maybeTriggerCrumblePassive(tile, cur, tile.currentHealth, null);
}

// A spell that moves a hero onto a corpse swaps the two: the corpse ends up on
// the tile the hero left, instead of disappearing. Spells move heroes in many
// places, so this works around a whole cast: note the corpses and the living
// heroes before it, then afterwards put back any corpse a moved hero landed on.
const SLOT_META_KEYS = new Set(['id', 'player', 'index', 'type']);
function snapshotCorpsesForSwap(boards) {
  return boards.map(arr => {
    const corpses = [];
    const heroAt = new Map();
    (arr || []).forEach((t, i) => {
      if (!t || !t.hero) return;
      // Some moves copy the hero object, so heroes are told apart by instance id.
      try { ensureHeroInstanceId(t); } catch (e) {}
      if (t._dead) {
        const fields = {};
        Object.keys(t).forEach(k => { if (!SLOT_META_KEYS.has(k)) fields[k] = t[k]; });
        corpses.push({ index: i, id: t.hero._instanceId || t.hero, fields });
      } else {
        heroAt.set(t.hero._instanceId || t.hero, i);
      }
    });
    return { corpses, heroAt };
  });
}
function restoreSwappedCorpses(boards, snapshot, addLog) {
  boards.forEach((arr, b) => {
    const snap = snapshot && snapshot[b];
    if (!arr || !snap) return;
    const displaced = [];
    snap.corpses.forEach(c => {
      const tile = arr[c.index];
      // Corpse still there, revived in place, or cleared by a spell: nothing to do.
      if (!tile || !tile.hero || (tile.hero._instanceId || tile.hero) === c.id || tile._dead) return;
      // Only a hero that was standing elsewhere on this board moved onto it
      // (a raised or summoned hero didn't).
      const from = snap.heroAt.get(tile.hero._instanceId || tile.hero);
      if (typeof from !== 'number' || from === c.index) return;
      const dest = arr[from];
      if (dest && !dest.hero) {
        Object.assign(dest, c.fields);
        addLog && addLog(`  > Corpse swapped: hero moved onto corpse at [${c.index}], corpse moved to [${from}]`);
      } else {
        displaced.push(c);
      }
    });
    // Several heroes slid at once (Gale, Table Tilt) and the hero's old tile
    // was taken by the next one: the corpse goes to the nearest tile the
    // slide left empty.
    if (!displaced.length) return;
    const emptied = [];
    snap.heroAt.forEach((i) => { if (arr[i] && !arr[i].hero) emptied.push(i); });
    const rc = (i) => [Math.floor(i / 3), i % 3];
    displaced.forEach(c => {
      if (!emptied.length) return;
      const [r0, c0] = rc(c.index);
      emptied.sort((a, z) => {
        const [ra, ca] = rc(a); const [rz, cz] = rc(z);
        return (Math.abs(ra - r0) + Math.abs(ca - c0)) - (Math.abs(rz - r0) + Math.abs(cz - c0));
      });
      const to = emptied.shift();
      Object.assign(arr[to], c.fields);
      addLog && addLog(`  > Corpse swapped: heroes moved onto corpse at [${c.index}], corpse moved to [${to}]`);
    });
  });
}

// Shackle: "Prevents the affected Hero from being moved between Rounds or by any spells."
function isMovementLocked(tile) {
  return !!(tile && Array.isArray(tile.effects) && tile.effects.some(e => e && e.preventMovement));
}

function clampEnergy(tile) {
  if (!tile) return;
  tile.currentEnergy = Math.max(0, Number(tile.currentEnergy || 0));
}

function getVoidShieldValue(tile) {
  if (!tile) return 0;
  const fromTower = Math.max(0, Number((tile.hero && tile.hero._towerVoidShield) || 0));
  const fromEffects = Array.isArray(tile.effects)
    ? tile.effects.filter(e => e && e.name === 'Void Shield').length
    : 0;
  return Math.max(0, fromTower + fromEffects);
}

function getIncomingPostCalculationDamageBonus(tile) {
  if (!tile) return 0;
  const effects = Array.isArray(tile.effects) ? tile.effects : [];
  const passives = Array.isArray(tile._passives)
    ? tile._passives
    : (tile.hero && Array.isArray(tile.hero.passives) ? tile.hero.passives : []);
  const all = [...effects, ...passives];
  let bonus = 0;
  all.forEach(effect => {
    if (!effect) return;
    const effectBonus = Number(
      effect.increaseIncomingDamageAfterCalculation
      ?? effect.incomingDamageFlatAfterCalculation
      ?? 0
    );
    if (effectBonus > 0) bonus += effectBonus;
  });
  return Math.max(0, bonus);
}

// Names behind getIncomingPostCalculationDamageBonus, for the detailed log.
function incomingBonusParts(tile) {
  if (!tile) return [];
  const effects = Array.isArray(tile.effects) ? tile.effects : [];
  const passives = Array.isArray(tile._passives) ? tile._passives : (tile.hero && Array.isArray(tile.hero.passives) ? tile.hero.passives : []);
  const out = [];
  [...effects, ...passives].forEach(e => {
    const v = Number((e && (e.increaseIncomingDamageAfterCalculation ?? e.incomingDamageFlatAfterCalculation)) || 0);
    if (v > 0) out.push({ l: `${e.name || 'effect'} on target`, v, by: e.name || null });
  });
  return out;
}

function getIncomingDamageMultiplier(tile) {
  if (!tile) return 1;
  const multiplier = Number((tile.hero && tile.hero._towerIncomingDamageMultiplier) || 1);
  if (!Number.isFinite(multiplier) || multiplier <= 0) return 1;
  return Math.max(0, multiplier);
}

function applyVoidShieldReduction(tile, damage, options = {}) {
  const raw = Math.max(0, Number(damage || 0));
  const skipVoidShield = !!options.skipVoidShield;
  const skipIncomingBonus = !!options.skipIncomingBonus;
  const multiplier = getIncomingDamageMultiplier(tile);
  const scaled = raw > 0 ? Math.max(0, Math.round(raw * multiplier)) : raw;
  const vs = skipVoidShield ? 0 : getVoidShieldValue(tile);
  const reduced = (vs > 0 && scaled > 0) ? Math.max(0, scaled - vs) : scaled;
  const incomingBonus = (raw > 0 && !skipIncomingBonus) ? getIncomingPostCalculationDamageBonus(tile) : 0;
  const amplified = Math.max(0, reduced + incomingBonus);
  return {
    damage: amplified,
    reducedBy: Math.max(0, raw - reduced),
    percentReducedBy: Math.max(0, raw - scaled),
    voidShieldReducedBy: Math.max(0, scaled - reduced),
    increasedBy: Math.max(0, amplified - reduced)
  };
}

function getPeriodicPulseBonus(tile) {
  const effect = arguments.length > 1 ? arguments[1] : null;
  if (!tile || !tile.hero) return 0;
  if (effect && effect._hidden) return 0;
  return Math.max(0, Number(tile.hero._towerPeriodicPulseBonus || 0));
}

function cloneArr(arr) { 
  return (arr || []).map(t => {
    if (!t) return null;
    // Deep clone effects array to prevent mutations from affecting queued state snapshots
    const cloned = { ...t };
    if (Array.isArray(t.effects)) {
      cloned.effects = t.effects.map(e => e ? { ...e } : null);
    }
    return cloned;
  });
}

function collectSpellCasts(p1Board, p2Board, p3Board, p1Reserve, p2Reserve, p3Reserve) {
  const out = [];
  const scan = (arr, boardName) => {
          (arr || []).forEach((tile, idx) => {
      if (!tile) return;
      if (tile._dead) return; // dead heroes do not have queued casts
      const casts = tile.spellCasts || [];
      // If casts were not annotated with queuedEnergy at enqueue time, we attempt to reconstruct
      // a sensible queuedEnergy by assuming casts are ordered and were enqueued earliest->latest.
      let simulatedEnergy = (tile.currentEnergy != null ? tile.currentEnergy : (tile.hero && tile.hero.energy) || 0);
      const costs = casts.map(cc => {
        const sid = cc && cc.spellId;
        if (!sid) return 0;
        // Prefer any explicit queuedCost set at enqueue time
        if (cc && typeof cc.queuedCost === 'number') return Number(cc.queuedCost);
        // Prefer slot-specific cost from the caster's hero slot if available
        try {
          if (cc && cc.slot && tile && tile.hero && tile.hero.spells && tile.hero.spells[cc.slot]) {
            const slotSpec = tile.hero.spells[cc.slot];
            if (slotSpec && typeof slotSpec.cost !== 'undefined') return Number(slotSpec.cost) || 0;
          }
          // If slot wasn't provided, try to infer by matching spell id to hero slots
          if (tile && tile.hero && tile.hero.spells) {
            const hs = tile.hero.spells;
            if (hs.front && hs.front.id === sid && typeof hs.front.cost !== 'undefined') return Number(hs.front.cost) || 0;
            if (hs.middle && hs.middle.id === sid && typeof hs.middle.cost !== 'undefined') return Number(hs.middle.cost) || 0;
            if (hs.back && hs.back.id === sid && typeof hs.back.cost !== 'undefined') return Number(hs.back.cost) || 0;
          }
        } catch (e) {}
        // Costs are authoritative from hero slots or queued/runtime payloads; do not fall back to SPELLS definitions here
        return 0;
      });
      // Ensure each queued cast object has a stable `queuedId` so we can track
      // which casts have been processed and avoid duplicates when re-collecting
      // after mid-round auto-cast checks.
      for (let i = 0; i < casts.length; i++) {
        const c = casts[i];
        if (!c) continue;
        if (typeof c.queuedId === 'undefined' || c.queuedId === null) {
          c.queuedId = ++_queuedCastCounter;
        }
      }
      // If any cast already has queuedEnergy (e.g. auto-cast attached it), prefer those values.
      const anyHasQueued = casts.some(c => c && typeof c.queuedEnergy === 'number');
      if (anyHasQueued) {
        for (let i = 0; i < casts.length; i++) {
          const c = casts[i];
          const qEnergy = (c && typeof c.queuedEnergy === 'number') ? c.queuedEnergy : simulatedEnergy;
          out.push({ caster: { boardName, index: idx, tile }, payload: { ...c, queuedEnergy: qEnergy, queuedId: c.queuedId } });
        }
      } else {
        // Assume currentEnergy is the pre-cast visual energy; assign queuedEnergy sequentially and
        // decrement an internal cursor, but do NOT modify the visible tile.currentEnergy here.
        let energyCursor = simulatedEnergy;
        for (let i = 0; i < casts.length; i++) {
          const c = casts[i];
          const qEnergy = energyCursor;
          out.push({ caster: { boardName, index: idx, tile }, payload: { ...c, queuedEnergy: qEnergy, queuedId: c.queuedId } });
          energyCursor = Math.max(0, energyCursor - (costs[i] || 0));
        }
      }
    });
  };
  scan(p1Board, 'p1Board');
  scan(p2Board, 'p2Board');
  scan(p3Board, 'p3Board');
  // Do not collect casts from reserves — reserve heroes should not cast.
  return out;
}

function getCastOrder(casts = [], p1Board = [], p2Board = [], p3Board = [], priorityPlayer = 'player1', addLog) {
  // Cast tier ordering (higher first): default 0, then -1, etc.
  // Within each tier: group by energy (highest first), then book order, then priority tie-break.
  const getCastTier = (c) => {
    try {
      if (c && c.payload && typeof c.payload.castPriority === 'number') return Number(c.payload.castPriority);
      if (c && c.payload && c.payload.spellId) {
        const spell = getSpellById(c.payload.spellId);
        if (spell && typeof spell.castPriority === 'number') return Number(spell.castPriority);
      }
    } catch (e) {}
    return 0;
  };

  const byTier = {};
  casts.forEach(c => {
    const tier = getCastTier(c);
    byTier[tier] = byTier[tier] || [];
    byTier[tier].push(c);
  });

  const tiers = Object.keys(byTier).map(Number).sort((a, b) => b - a);
  const ordered = [];
  // Only the cast that goes next can use priority. Ties further down the
  // list are sorted with a working copy, but they don't hand priority over:
  // they will be decided when their turn comes.
  const startPriority = priorityPlayer;
  let nextPriority = priorityPlayer;
  // Why the next cast goes first, for the detailed combat log.
  let head = null;

  // Book-order positions based on the visual tile numbering used by the UI (tile numbers 1..9):
  // For Player 1, tile numbers 1..9 map to indices: [2,5,8,1,4,7,0,3,6]
  // For Player 2, tile numbers 1..9 map to indices: [6,3,0,7,4,1,8,5,2]
  const bookOrderP1 = [2,5,8,1,4,7,0,3,6];
  const bookOrderP2 = [6,3,0,7,4,1,8,5,2];
  const bookOrderP3 = [0,1,2,3,4,5,6,7,8];
  const boardNameToPlayer = (boardName) => {
    if (boardName && String(boardName).startsWith('p1')) return 'player1';
    if (boardName && String(boardName).startsWith('p2')) return 'player2';
    return 'player3';
  };
  const playerOrder = ['player1', 'player2', 'player3'];
  const activePlayers = playerOrder.filter(player => casts.some(c => boardNameToPlayer(c && c.caster && c.caster.boardName) === player));
  const getBookIndex = (caster) => {
    if (!caster || typeof caster.index !== 'number' || !caster.boardName) return 9999;
    const arr = caster.boardName.startsWith('p1') ? bookOrderP1 : (caster.boardName.startsWith('p2') ? bookOrderP2 : bookOrderP3);
    const pos = arr.indexOf(caster.index);
    return pos === -1 ? 9999 : pos;
  };

  tiers.forEach(tier => {
    const byEnergy = {};
    (byTier[tier] || []).forEach(c => {
      const energy = (c && c.payload && typeof c.payload.queuedEnergy === 'number') ? c.payload.queuedEnergy : ((c.caster && c.caster.tile && (c.caster.tile.currentEnergy != null ? c.caster.tile.currentEnergy : (c.caster.tile.hero && c.caster.tile.hero.energy) || 0)) || 0);
      byEnergy[energy] = byEnergy[energy] || [];
      byEnergy[energy].push(c);
    });
    const energies = Object.keys(byEnergy).map(Number).sort((a, b) => b - a);

    energies.forEach(en => {
      const group = byEnergy[en].slice();
      while (group.length > 0) {
        let minIdx = Infinity;
        group.forEach(g => { const bi = getBookIndex(g.caster); if (bi < minIdx) minIdx = bi; });
        const candidates = group.filter(g => getBookIndex(g.caster) === minIdx);
        let pick = null;
        if (candidates.length === 1) {
          pick = candidates[0];
        } else {
          const casterKeys = new Set(candidates.map(c => `${(c.caster.boardName||'')}:${String(c.caster.index)}`));
          if (casterKeys.size === 1) {
            pick = candidates[0];
          } else {
            const order = activePlayers.length > 0 ? activePlayers : playerOrder;
            const nextPriorityPlayer = (player) => order[(Math.max(0, order.indexOf(player)) + 1) % order.length];
            const startIdx = Math.max(0, order.indexOf(priorityPlayer));
            try {
              const infos = candidates.map(c => ({ board: c.caster.boardName, index: c.caster.index, bookIndex: getBookIndex(c.caster), energy: c.payload?.queuedEnergy, castPriority: getCastTier(c) }));
              addLog && addLog(`  > TIE DETECTED! Tier: ${tier}, Energy: ${en}, Candidates: ${JSON.stringify(infos)}, priorityPlayer: ${priorityPlayer}`);
            } catch (e) {}
            let chosen = null;
            for (let i = 0; i < order.length; i++) {
              const player = order[(startIdx + i) % order.length];
              const cand = candidates.find(c => boardNameToPlayer(c.caster.boardName) === player);
              if (cand) { chosen = cand; priorityPlayer = nextPriorityPlayer(player); break; }
            }
            pick = chosen || candidates[0];
            if (ordered.length === 0) {
              nextPriority = priorityPlayer;
              addLog && addLog(`  > Priority used. New priority: ${priorityPlayer}`);
            }
          }
        }
        if (ordered.length === 0) {
          const key = (c) => `${c.caster.boardName}:${c.caster.index}`;
          const others = casts.filter(c => key(c) !== key(pick));
          const sameEnergy = group.filter(g => key(g) !== key(pick));
          const tied = sameEnergy.filter(g => getBookIndex(g.caster) === getBookIndex(pick.caster));
          head = {
            energy: en,
            tier,
            bookIndex: getBookIndex(pick.caster),
            waiting: others.length,
            sameEnergy: sameEnergy.map(g => ({ boardName: g.caster.boardName, index: g.caster.index })),
            tiedWith: tied.map(g => ({ boardName: g.caster.boardName, index: g.caster.index })),
            priorityBefore: startPriority,
            priorityAfter: nextPriority,
            usedPriority: tied.some(g => boardNameToPlayer(g.caster.boardName) !== boardNameToPlayer(pick.caster.boardName)),
            lowerTierWaiting: others.some(c => getCastTier(c) < tier),
          };
        }
        ordered.push(pick);
        const idx = group.indexOf(pick);
        if (idx !== -1) group.splice(idx, 1);
      }
    });
  });

  return { ordered, priorityPlayer: nextPriority, head };
}

// Every cast gets an id; effects it applies carry it, so later damage from
// those effects (poison ticks and so on) can be credited to the cast.
let castUidSeq = 0;
const clearCastUid = () => { if (activeCastTile) { try { delete activeCastTile._castUid; } catch (e) {} activeCastTile = null; } };
let activeCastTile = null;

export async function executeRound({ p1Board = [], p2Board = [], p3Board = [], p1Reserve = [], p2Reserve = [], p3Reserve = [], addLog, priorityPlayer = 'player1', roundNumber = 1, lastCastActionBySide = null, gameMode = null }, { castDelayMs = 700, onStep, postEffectDelayMs = 0, reactionDelayMs = 1000, postCastDelayMs = 500, quiet = false, speedMultiplier = 1, rowBasicAttackWhenSlotEmpty = true, realtimeDelays = true } = {}) {
  const normalizedSpeedMultiplier = Math.max(1, Number(speedMultiplier || 1));
  // Map effects can't be removed: put them back before each step is shown.
  const keepAllMapEffects = () => { try { for (const arr of [cP1, cP2, cP3]) (arr || []).forEach(keepMapEffect); } catch (e) { /* ignore */ } };
  if (typeof onStep === 'function') {
    const rawOnStep = onStep;
    onStep = (snap) => {
      keepAllMapEffects();
      try { if (snap) for (const arr of [snap.p1Board, snap.p2Board, snap.p3Board]) (arr || []).forEach(keepMapEffect); } catch (e) { /* ignore */ }
      return rawOnStep(snap);
    };
  }
  // What got in a spell's way (Defend, Shackle...) or kept a hero alive, for the
  // combat log: a cast's notes go out on its cast step, survivals on the next step.
  let castNotes = [], survivals = [];
  const noteSurvived = (tile, by) => { const who = tile && tile.hero && heroCredit({ tile, boardName: tile.boardName || tile.player }); if (who) survivals.push({ k: 'survived', who, by, health: Number(tile.currentHealth || 0) }); };
  const heldInPlace = (tile) => {
    const held = isMovementLocked(tile);
    if (held) { const who = heroCredit({ tile, boardName: tile.boardName || tile.player }); if (who && !castNotes.some(n => n.k === 'held' && n.who.name === who.name && n.who.side === who.side)) castNotes.push({ k: 'held', who, by: (tile.effects.find(e => e && e.preventMovement) || {}).name || 'Shackle' }); }
    return held;
  };
  if (typeof onStep === 'function') {
    const passOn = onStep;
    onStep = (snap) => {
      const a = snap && snap.lastAction;
      if (a && survivals.length) { a.survived = survivals; survivals = []; }
      if (a && a.type === 'cast' && castNotes.length) { a.notes = castNotes; castNotes = []; }
      return passOn(snap);
    };
  }
  // When the caller only collects steps to play back later, waiting in real
  // time just delays the first step. The step durations are unchanged.
  const waitMs = (ms) => (realtimeDelays ? new Promise(res => setTimeout(res, ms)) : Promise.resolve());
  const scaleDelay = (ms) => Math.max(0, Math.floor(Number(ms || 0) / normalizedSpeedMultiplier));
  const scaledPostCastDelayMs = scaleDelay(postCastDelayMs);
  const healingAugmentsActive = Number(roundNumber || 1) <= HEALING_DURATION_CAP_ROUNDS;
  const cP1 = cloneArr(p1Board);
  const cP2 = cloneArr(p2Board);
  const cP3 = cloneArr(p3Board);
  const cR1 = cloneArr(p1Reserve);
  const cR2 = cloneArr(p2Reserve);
  const cR3 = cloneArr(p3Reserve);
  const isFfa3 = gameMode === 'ffa3';
  let gameWinner = null;
  // Track last cast actions by side so Copy Cat can reference enemy casts across rounds
  let lastCastBySide = (lastCastActionBySide && typeof lastCastActionBySide === 'object')
    ? { p1: lastCastActionBySide.p1 || null, p2: lastCastActionBySide.p2 || null, p3: lastCastActionBySide.p3 || null }
    : { p1: null, p2: null, p3: null };

  // Initialize runtime fields on each occupied tile so damage/heal math uses proper starting HP/armor/speed
  // NOTE: This function must be defined BEFORE the forEach loops that call it (temporal dead zone).
  const initTileRuntime = (tile) => {
    if (!tile || !tile.hero) return tile;
    try {
      if (roundNumber === 1 && (tile.hero._towerFirstStrike || Number(tile.hero._towerFirstStrikePercent || 0) > 0)) {
        tile._towerFirstStrikeUsed = false;
      }
    } catch (e) {}
    try {
      if (tile.hero && tile.hero._towerWarmUp) tile._towerWarmUpUsedRound = false;
      if (tile.hero && tile.hero._towerEchoCaster) tile._towerEchoCasterUsedRound = false;
      if (tile.hero && (tile.hero._towerAfflictionToll || tile.hero._towerCinderTax || tile.hero._towerHemorrhageTax)) {
        tile._towerAfflictionTollUsedRound = false;
        tile._towerCinderTaxUsedRound = false;
        tile._towerHemorrhageTaxUsedRound = false;
        tile._towerAfflictionTollCastId = null;
        tile._towerAfflictionTollTriggeredTargets = [];
      }
      if (roundNumber === 1 && tile.hero && tile.hero._towerMomentum) tile._towerMomentumGains = 0;
      if (tile._towerArcaneExchangePending) {
        tile._towerArcaneExchangeReady = true;
        tile._towerArcaneExchangePending = false;
      }
    } catch (e) {}
    // initialize baseline runtime fields if missing
    // ensure hidden passives are initialized from hero.passives (do not copy into visible effects)
    if (!tile._passives) tile._passives = (tile.hero && tile.hero.passives) ? (tile.hero.passives.map(e => ({ ...e }))) : [];
    try {
      tile.effects = (tile.effects || []).map(e => capHealingEffectDuration(e));
      tile._passives = (tile._passives || []).map(p => capHealingEffectDuration(p));
    } catch (e) {}
    ensureTileHealthInitialized(tile);
    if (tile.currentArmor == null) tile.currentArmor = (tile.hero && tile.hero.armor) || 0;
    if (tile.currentSpeed == null) tile.currentSpeed = (tile.hero && tile.hero.speed) || 0;
    if (tile.currentEnergy == null) tile.currentEnergy = (tile.hero && tile.hero.energy) || 0;
    try { recomputeModifiers(tile); } catch (e) {}
    try {
      const boardName = String(tile.boardName || '');
      const isReserve = boardName.toLowerCase().includes('reserve');
      if (!isReserve) {
        const side = boardName.startsWith('p1') ? 'p1' : (boardName.startsWith('p2') ? 'p2' : 'p3');
        const row = indexToRow(tile.index, side);
        if (tile._lastRow != null && row !== tile._lastRow) {
          if (tile.hero && tile.hero._towerAttunement) {
            const attunement = (typeof tile.hero._towerAttunement === 'object' && tile.hero._towerAttunement)
              ? tile.hero._towerAttunement
              : { energy: 1, spellPower: 1 };
            const attunementEnergy = Math.max(0, Number(attunement.energy || 0));
            const attunementSpellPower = Math.max(0, Number(attunement.spellPower || 0));
            tile.currentEnergy = (typeof tile.currentEnergy === 'number' ? tile.currentEnergy : (tile.hero && tile.hero.energy) || 0) + attunementEnergy;
            clampEnergy(tile);
            applyEffectsToTile(tile, [{ name: 'Attunement', kind: 'buff', duration: 1, modifiers: { spellPower: attunementSpellPower }, _hidden: true }], addLog, { boardName: tile.boardName, index: tile.index, tile });
          }
          if (tile.hero && tile.hero._towerTacticalSwap) {
            ensureTileHealthInitialized(tile);
            tile.currentHealth = capHealthForTile(tile, Number(tile.currentHealth || 0) + 5);
            applyEffectsToTile(tile, [{ name: 'Tactical Swap', kind: 'buff', duration: 1, modifiers: { armor: 2 }, _hidden: true }], addLog, { boardName: tile.boardName, index: tile.index, tile });
          }
        }
        tile._lastRow = row;
      }
    } catch (e) {}
    try {
      if (!tile._startingEffectsApplied) {
        const starting = (tile.hero && Array.isArray(tile.hero.startingEffects)) ? tile.hero.startingEffects : [];
        const toApply = (starting || []).map(e => (typeof e === 'string' ? EFFECTS[e] : e)).filter(Boolean);
        if (toApply.length > 0) {
          applyEffectsToTile(tile, toApply, addLog, { boardName: tile.boardName, index: tile.index, tile });
        }
        tile._startingEffectsApplied = true;
      }
    } catch (e) {}
    // Safety: if reserve bonus wasn't applied by recomputeModifiers for any reason,
    // apply it here so fixed-positional reserve heroes reliably gain their starting energy.
    try {
      const isReserve = String(tile.boardName || '').toLowerCase().includes('reserve');
      if (isReserve && tile.hero && tile.hero.fixedPositional && tile.hero.positionalModifiers && tile.hero.positionalModifiers.reserve && typeof tile.hero.positionalModifiers.reserve.energy === 'number') {
        if (!tile._reserveBonusApplied) {
          const bonus = Number(tile.hero.positionalModifiers.reserve.energy || 0);
          tile.currentEnergy = (typeof tile.currentEnergy === 'number' ? tile.currentEnergy : (tile.hero && tile.hero.energy) || 0) + bonus;
          tile._reserveBonusApplied = true;
          // Cache the hero's starting row so fixedPositional bonuses remain 'reserve' even after movement
          try { if (tile.hero && !tile.hero._startingRow) tile.hero._startingRow = 'reserve'; } catch (e) {}
        }
      }
    } catch (e) {}
    return tile;
  };

  const tryPhoenixRebirth = (tile, boardName, index) => {
    try {
      if (!tile || !tile.hero || tile.hero._towerPhoenix !== true) return false;
      if (tile.hero._towerPhoenixUsed) return false;
      const base = (tile.hero && typeof tile.hero.health === 'number') ? Number(tile.hero.health) : 0;
      const reviveHealth = Math.max(1, Math.ceil(base * 0.25));
      tile.hero._towerPhoenixUsed = true;
      tile._dead = false;
      tile.currentHealth = Math.max(0, Number(tile.currentHealth || 0));
      tile.currentHealth = capHealthForTile(tile, reviveHealth);
      addLog && addLog(`  > Phoenix Rebirth: ${boardName}[${index}] revived at ${tile.currentHealth} HP`);
      return true;
    } catch (e) {
      return false;
    }
  };

  const tryBossPhaseRevive = (tile, boardName, index) => {
    try {
      if (!tile || !tile.hero) return false;
      const phaseCfg = tile.hero._towerPhaseRevive;
      if (!phaseCfg || tile.hero._towerPhaseReviveUsed) return false;

      tile.hero._towerPhaseReviveUsed = true;

      if (phaseCfg.name) tile.hero.name = phaseCfg.name;
      if (phaseCfg.title != null) tile.hero.title = phaseCfg.title;
      if (phaseCfg.description != null) tile.hero.description = phaseCfg.description;
      if (phaseCfg.imageOverride) tile.hero.image = phaseCfg.imageOverride;

      if (typeof phaseCfg.spriteChromaKey === 'boolean') tile.hero.spriteChromaKey = phaseCfg.spriteChromaKey;
      if (phaseCfg.spriteFit) tile.hero.spriteFit = phaseCfg.spriteFit;
      if (Number.isFinite(Number(phaseCfg.spriteOffsetY))) tile.hero.spriteOffsetY = Number(phaseCfg.spriteOffsetY);
      if (Number.isFinite(Number(phaseCfg.spriteOffsetYPx))) tile.hero.spriteOffsetYPx = Number(phaseCfg.spriteOffsetYPx);
      if (Number.isFinite(Number(phaseCfg.spriteScale))) tile.hero.spriteScale = Number(phaseCfg.spriteScale);

      const nextStats = phaseCfg.stats || {};
      if (Number.isFinite(Number(nextStats.health))) tile.hero.health = Number(nextStats.health);
      if (Number.isFinite(Number(nextStats.armor))) tile.hero.armor = Number(nextStats.armor);
      if (Number.isFinite(Number(nextStats.speed))) tile.hero.speed = Number(nextStats.speed);
      if (Number.isFinite(Number(nextStats.energy))) tile.hero.energy = Number(nextStats.energy);
      if (Number.isFinite(Number(nextStats.spellPower))) tile.hero.spellPower = Number(nextStats.spellPower);

      if (phaseCfg.spells && typeof phaseCfg.spells === 'object') {
        tile.hero.spells = JSON.parse(JSON.stringify(phaseCfg.spells));
      }

      const nextPassives = Array.isArray(phaseCfg.passives)
        ? phaseCfg.passives.map(p => (p ? { ...p } : p)).filter(Boolean)
        : [];
      tile.hero.passives = nextPassives;
      tile._passives = nextPassives.map(p => ({ ...p }));

      const nextEffects = Array.isArray(phaseCfg.startingEffects)
        ? phaseCfg.startingEffects.map(e => {
          if (!e) return null;
          if (typeof e === 'string') return EFFECTS[e] ? { ...EFFECTS[e] } : null;
          return { ...e };
        }).filter(Boolean)
        : [];
      tile.effects = nextEffects;

      tile.spellCasts = [];
      tile._castsRemaining = {
        front: tile.hero.spells && tile.hero.spells.front ? Number(tile.hero.spells.front.casts || 0) : 0,
        middle: tile.hero.spells && tile.hero.spells.middle ? Number(tile.hero.spells.middle.casts || 0) : 0,
        back: tile.hero.spells && tile.hero.spells.back ? Number(tile.hero.spells.back.casts || 0) : 0
      };

      tile._dead = false;

      const reviveHealthFlat = Number(phaseCfg.reviveHealth || 0);
      const reviveHealthPercent = Number(phaseCfg.reviveHealthPercent || 0.6);
      const baseHealth = Math.max(1, Number(tile.hero.health || 1));
      const computedHealth = reviveHealthFlat > 0
        ? reviveHealthFlat
        : Math.max(1, Math.ceil(baseHealth * Math.max(0.1, reviveHealthPercent)));

      tile.currentHealth = capHealthForTile(tile, computedHealth);
      tile.currentArmor = Number(tile.hero.armor || 0);
      tile.currentSpeed = Number(tile.hero.speed || 0);
      tile.currentEnergy = Number(tile.hero.energy || 0);
      tile.currentSpellPower = Number(tile.hero.spellPower || 0);
      tile._startingEffectsApplied = true;

      try { recomputeModifiers(tile); } catch (e) {}
      try { clampEnergy(tile); } catch (e) {}

      addLog && addLog(`  > ${boardName}[${index}] revived into phase 2: ${tile.hero.name} (${tile.currentHealth} HP)`);
      return true;
    } catch (e) {
      return false;
    }
  };

  // Assign `boardName` and `index` to each tile clone and initialize runtime fields
  try {
    (cP1 || []).forEach((t, i) => { if (t) { t.boardName = 'p1Board'; t.index = i; try { initTileRuntime(t); } catch (e) {} } });
    (cP2 || []).forEach((t, i) => { if (t) { t.boardName = 'p2Board'; t.index = i; try { initTileRuntime(t); } catch (e) {} } });
    (cP3 || []).forEach((t, i) => { if (t) { t.boardName = 'p3Board'; t.index = i; try { initTileRuntime(t); } catch (e) {} } });
    (cR1 || []).forEach((t, i) => { if (t) { t.boardName = 'p1Reserve'; t.index = i; try { initTileRuntime(t); } catch (e) {} } });
    (cR2 || []).forEach((t, i) => { if (t) { t.boardName = 'p2Reserve'; t.index = i; try { initTileRuntime(t); } catch (e) {} } });
    (cR3 || []).forEach((t, i) => { if (t) { t.boardName = 'p3Reserve'; t.index = i; try { initTileRuntime(t); } catch (e) {} } });
  } catch (e) {}

  // Corpse-targeting should only see bodies from previous rounds, not fresh deaths
  // created during the current round.
  [cP1, cP2, cP3, cR1, cR2, cR3].forEach((arr) => {
    (arr || []).forEach((tile) => {
      if (!tile) return;
      delete tile._freshCorpse;
    });
  });

  const applyRowPlacementAugments = (tile) => {
    if (!tile || !tile.hero) return;
    const boardName = String(tile.boardName || '').toLowerCase();
    if (!boardName || boardName.includes('reserve')) return;
    if (typeof tile.index !== 'number') return;
    const slot = slotForIndex(tile.boardName, tile.index);
    const frontlineVanguardBonus = Math.max(0, Number(tile.hero._towerFrontlineVanguard || 0));
    if (frontlineVanguardBonus > 0) {
      if (typeof tile.hero._towerFrontlineVanguardActive !== 'boolean') {
        tile.hero._towerFrontlineVanguardActive = slot === 'front';
      }
      if (tile.hero._towerFrontlineVanguardActive) {
        if (!tile.hero._towerFrontlineVanguardCastsApplied && tile._castsRemaining) {
          tile._castsRemaining.front = Number(tile._castsRemaining.front || 0) + frontlineVanguardBonus;
          tile.hero._towerFrontlineVanguardCastsApplied = true;
        }
        if (!tile.hero._towerFrontlineVanguardEnergyApplied) {
          tile.hero._towerFrontlineVanguardEnergyApplied = true;
          tile.currentEnergy = Number(tile.currentEnergy || 0) + frontlineVanguardBonus;
        }
      }
    }
    const rearguardBonus = Math.max(0, Number(tile.hero._towerRearguard || 0));
    if (rearguardBonus > 0) {
      if (typeof tile.hero._towerRearguardActive !== 'boolean') {
        tile.hero._towerRearguardActive = slot === 'back';
      }
      if (tile.hero._towerRearguardActive) {
        if (!tile.hero._towerRearguardCastsApplied && tile._castsRemaining) {
          tile._castsRemaining.back = Number(tile._castsRemaining.back || 0) + rearguardBonus;
          tile.hero._towerRearguardCastsApplied = true;
        }
        if (!tile.hero._towerRearguardEnergyApplied) {
          tile.hero._towerRearguardEnergyApplied = true;
          tile.currentEnergy = Number(tile.currentEnergy || 0) + rearguardBonus;
        }
      }
    }
  };

  // Clear any leftover queued casts from previous rounds and reset per-tile casts-remaining
  // so each round's auto-cast logic starts from the hero's configured casts.
  [cP1, cP2, cP3, cR1, cR2, cR3].forEach(arr => (arr || []).forEach(tile => {
    if (!tile || !tile.hero) return;
    // Clear queued casts (they should not persist between rounds), but preserve
    // the runtime `_castsRemaining` value if already present so casts decrement
    // across rounds rather than reset every round. Initialize it once from
    // the hero's configured values when missing.
    tile.spellCasts = [];
    if (!tile._castsRemaining) {
      tile._castsRemaining = {
        front: tile.hero.spells && tile.hero.spells.front ? (tile.hero.spells.front.casts || 0) : 0,
        middle: tile.hero.spells && tile.hero.spells.middle ? (tile.hero.spells.middle.casts || 0) : 0,
        back: tile.hero.spells && tile.hero.spells.back ? (tile.hero.spells.back.casts || 0) : 0,
      };
    }
    applyRowPlacementAugments(tile);
  }));

  // Apply pending Echo Caster bonuses after _castsRemaining is available
  [cP1, cP2, cP3].forEach(arr => (arr || []).forEach(tile => {
    if (!tile || !tile.hero) return;
    if (tile._towerEchoCasterPending && tile._castsRemaining) {
      const slotKey = tile._towerEchoCasterPending;
      const before = Number(tile._castsRemaining[slotKey] || 0);
      tile._castsRemaining[slotKey] = before + 1;
      tile._towerEchoCasterPending = null;
      addLog && addLog(`  > Echo Caster: increased ${tile.boardName}[${tile.index}]._castsRemaining.${slotKey} ${before} -> ${tile._castsRemaining[slotKey]}`);
    }
  }));

  // Ensure auto-cast energy snapshot does not persist across rounds so heroes
  // will auto-enqueue based on the fresh start-of-round energy value.
  [cP1, cP2, cP3].forEach(arr => (arr || []).forEach(tile => { if (!tile || !tile.hero) return; tile._lastAutoCastEnergy = Number.NEGATIVE_INFINITY; }));

  const resolveEffectApplierForPulse = (effect) => {
    try {
      if (!effect) return null;
      const byInstanceId = effect.appliedByHeroInstanceId;
      const byId = effect.appliedByHeroId;
      const byBoardName = effect.appliedByBoardName;
      const byIndex = typeof effect.appliedByIndex === 'number'
        ? effect.appliedByIndex
        : (effect.appliedBy && typeof effect.appliedBy.index === 'number' ? effect.appliedBy.index : null);
      const checkTile = (boardArr, boardName, idx) => {
        if (!boardArr || typeof idx !== 'number') return null;
        const tile = boardArr[idx];
        if (!tile || !tile.hero || tile._dead) return null;
        if (byInstanceId && tile.hero._instanceId !== byInstanceId) return null;
        if (byId && tile.hero.id !== byId) return null;
        return { boardName, index: idx, tile };
      };
      if (byInstanceId) {
        for (let i = 0; i < (cP1 || []).length; i++) {
          const t = (cP1 || [])[i];
          if (t && t.hero && !t._dead && t.hero._instanceId === byInstanceId) return { boardName: 'p1Board', index: i, tile: t };
        }
        for (let i = 0; i < (cP2 || []).length; i++) {
          const t = (cP2 || [])[i];
          if (t && t.hero && !t._dead && t.hero._instanceId === byInstanceId) return { boardName: 'p2Board', index: i, tile: t };
        }
        for (let i = 0; i < (cP3 || []).length; i++) {
          const t = (cP3 || [])[i];
          if (t && t.hero && !t._dead && t.hero._instanceId === byInstanceId) return { boardName: 'p3Board', index: i, tile: t };
        }
      }
      if (byId) {
        for (let i = 0; i < (cP1 || []).length; i++) {
          const t = (cP1 || [])[i];
          if (t && t.hero && !t._dead && t.hero.id === byId) return { boardName: 'p1Board', index: i, tile: t };
        }
        for (let i = 0; i < (cP2 || []).length; i++) {
          const t = (cP2 || [])[i];
          if (t && t.hero && !t._dead && t.hero.id === byId) return { boardName: 'p2Board', index: i, tile: t };
        }
        for (let i = 0; i < (cP3 || []).length; i++) {
          const t = (cP3 || [])[i];
          if (t && t.hero && !t._dead && t.hero.id === byId) return { boardName: 'p3Board', index: i, tile: t };
        }
      }
      if (byBoardName === 'p1Board') return checkTile(cP1, 'p1Board', byIndex);
      if (byBoardName === 'p2Board') return checkTile(cP2, 'p2Board', byIndex);
      if (byBoardName === 'p3Board') return checkTile(cP3, 'p3Board', byIndex);
    } catch (e) {}
    return null;
  };

  // Helper: apply pulses from effects (DOT/HOT) on their host tile
  const applyEffectPulses = async (boardArr, boardName) => {
    const reactions = [];
    const pulses = [];
    
    // Collect all pulses first in visual book order
    const orderedIndices = getVisualBookOrderIndices(boardArr, boardName);
    orderedIndices.forEach((idx) => {
      const tile = (boardArr || [])[idx];
      if (!tile || !tile.effects) return;
      (tile.effects || []).forEach((effect, ei) => {
        if (!effect || !effect.pulse) return;
        pulses.push({ tile, idx, effect, ei, boardName });
      });
    });
    
    // Process pulses sequentially so they animate one at a time
    for (const p of pulses) {
      const { tile, idx, effect, ei, boardName } = p;
      const pulse = effect.pulse;
      
      if (pulse.type === 'damage') {
            // support dynamic pulses derived from tile stats (e.g., Treachery derives damage from current Armor)
            let v = Number(pulse.value || 0);
            if (pulse.derivedFrom === 'armor') {
              try { v = Number((tile && typeof tile.currentArmor === 'number') ? tile.currentArmor : 0); } catch (e) { v = Number(pulse.value || 0); }
            }
            if (pulse.derivedFrom === 'roundNumber') {
              try { v = Number(roundNumber || 1); } catch (e) { v = Number(pulse.value || 0); }
            }
            const applierRef = resolveEffectApplierForPulse(effect);
            const periodicBonus = getPeriodicPulseBonus((applierRef && applierRef.tile) ? applierRef.tile : tile, effect);
            if (periodicBonus > 0) {
              v = Math.max(0, v + periodicBonus);
            }
            const vsResult = applyVoidShieldReduction(tile, v);
            if (vsResult.reducedBy > 0) {
              addLog && addLog(`  > Incoming damage mitigation reduced effect damage by ${vsResult.reducedBy} on ${boardName}[${idx}]`);
            }
            const finalPulseDamage = vsResult.damage;
            addLog && addLog(`  > ${effect.name || 'Effect'} pulse will deal ${finalPulseDamage} to ${boardName}[${idx}]`);
            
            // Emit UI step BEFORE applying damage (so animation shows pre-damage state)
            try {
              if (typeof onStep === 'function') {
                const lastAction = { type: 'effectPulse', target: { boardName, index: idx }, source: applierRef ? { boardName: applierRef.boardName, index: applierRef.index } : { boardName, index: idx }, effectName: effect.name, action: 'damage', amount: finalPulseDamage, effectIndex: ei, castUid: effect.appliedByCastUid || null };
                onStep({ p1Board: cloneArr(cP1), p2Board: cloneArr(cP2), p3Board: cloneArr(cP3), p1Reserve: cloneArr(cR1), p2Reserve: cloneArr(cR2), p3Reserve: cloneArr(cR3), priorityPlayer, lastAction });
              }
            } catch (e) {}
            
            // Apply damage immediately (so next pulse sees updated state)
            applyHealthDelta(tile, -finalPulseDamage);

            // Optional: after pulse damage, spread a configured effect to adjacent heroes
            // on the same board (used by Wildfire). Order is strictly damage first, then spread.
            try {
              const spreadSpec = effect.spreadEffectToAdjacentOnPulse;
              if (spreadSpec && tile && tile.hero && !tile._dead && Number(tile.currentHealth || 0) > 0) {
                const spreadEffectName = (typeof spreadSpec === 'string')
                  ? spreadSpec
                  : (spreadSpec.effect || spreadSpec.effectName || spreadSpec.name || '');
                const spreadEffect = spreadEffectName ? EFFECTS[spreadEffectName] : null;
                if (spreadEffect) {
                  const ownerRefForSpread = { boardName, index: idx, tile };
                  const sourceRow = indexToRow(idx, boardName.startsWith('p1') ? 'p1' : (boardName.startsWith('p2') ? 'p2' : 'p3'));
                  const sourceCol = indexToColumn(idx, boardName.startsWith('p1') ? 'p1' : (boardName.startsWith('p2') ? 'p2' : 'p3'));
                  for (let ai = 0; ai < (boardArr || []).length; ai++) {
                    if (ai === idx) continue;
                    const targetTile = (boardArr || [])[ai];
                    if (!targetTile || !targetTile.hero || targetTile._dead) continue;
                    const targetRow = indexToRow(ai, boardName.startsWith('p1') ? 'p1' : (boardName.startsWith('p2') ? 'p2' : 'p3'));
                    const targetCol = indexToColumn(ai, boardName.startsWith('p1') ? 'p1' : (boardName.startsWith('p2') ? 'p2' : 'p3'));
                    const isAdjacent = Math.abs(targetRow - sourceRow) + Math.abs(targetCol - sourceCol) === 1;
                    if (!isAdjacent) continue;

                    applyEffectsToTile(targetTile, [spreadEffect], addLog, ownerRefForSpread, effect.by ? { by: effect.by, movedBy: heroCredit(ownerRefForSpread) } : null);
                    addLog && addLog(`  > ${effect.name || 'Effect'} spread ${spreadEffect.name} to ${boardName}[${ai}]`);
                  }
                }
              }
            } catch (e) {}

            // Optional: heal the applier when this effect deals pulse damage
            try {
              const healSpec = effect.healApplierOnPulse;
              if (healSpec) {
                const applierRef = resolveEffectApplierForPulse(effect);
                let healAmount = (typeof healSpec === 'number')
                  ? Number(healSpec || 0)
                  : (healSpec && typeof healSpec.amount === 'number' ? Number(healSpec.amount || 0) : 0);
                const periodicBonus = getPeriodicPulseBonus((applierRef && applierRef.tile) ? applierRef.tile : tile, effect);
                if (periodicBonus > 0) {
                  healAmount = Math.max(0, healAmount + periodicBonus);
                }
                if (applierRef && applierRef.tile && !applierRef.tile._dead && healAmount > 0) {
                  if (typeof onStep === 'function') {
                    const lastAction = { type: 'effectPulse', target: { boardName: applierRef.boardName, index: applierRef.index }, source: { boardName, index: idx }, effectName: effect.name, action: 'heal', amount: healAmount, effectIndex: ei };
                    onStep({ p1Board: cloneArr(cP1), p2Board: cloneArr(cP2), p3Board: cloneArr(cP3), p1Reserve: cloneArr(cR1), p2Reserve: cloneArr(cR2), p3Reserve: cloneArr(cR3), priorityPlayer, lastAction });
                  }
                  applyHealthDelta(applierRef.tile, healAmount);
                  addLog && addLog(`  > ${effect.name || 'Effect'} pulse healed applier ${applierRef.boardName}[${applierRef.index}] for ${healAmount}`);
                }
              }
            } catch (e) {}
            
            // Frenzy passive: add +1 energy when this tile takes damage
            // Only trigger if actual damage dealt is greater than 0
            try {
              if (finalPulseDamage > 0 && tile._passives && Array.isArray(tile._passives)) {
                const frenzy = tile._passives.find(e => e && e.name === 'Frenzy');
                if (frenzy) {
                  // Emit energyIncrement step BEFORE applying energy (so UI can show emote)
                  if (typeof onStep === 'function') {
                    onStep({ p1Board: cloneArr(cP1), p2Board: cloneArr(cP2), p3Board: cloneArr(cP3), p1Reserve: cloneArr(cR1), p2Reserve: cloneArr(cR2), p3Reserve: cloneArr(cR3), priorityPlayer, lastAction: { type: 'energyIncrement', target: { boardName, index: idx }, amount: 1, effectName: 'Frenzy' } });
                  }
                  // Wait for the emote animation to display
                  await waitMs(scaleDelay(800));
                  tile.currentEnergy = (typeof tile.currentEnergy === 'number' ? tile.currentEnergy : (tile.hero && tile.hero.energy) || 0) + 1;
                  clampEnergy(tile);
                  addLog && addLog(`  > ${boardName}[${idx}] gained 1 Energy from Frenzy (now ${tile.currentEnergy})`);
                }
              }
            } catch (e) {}
            
            // Collect onDamaged reactions (e.g., Prayer heals all allies when damaged)
            // Effect damage (from DOTs like Bleed, Burn) triggers onDamaged reactions; heals need real Health loss
            // since there's no caster/spell to bypass triggers
            try {
              const seenOnDamaged = new Set();
              if (tile.effects && Array.isArray(tile.effects)) {
                (tile.effects || []).forEach((eff, effectIdx) => {
                  if (!eff || !eff.onDamaged) return;
                  if (eff.name) seenOnDamaged.add(eff.name);
                  const od = eff.onDamaged;
                  if (od.type === 'healAlliesExceptSelf' && finalPulseDamage > 0) {
                    const healVal = Number(od.value || 0);
                    reactions.push({ type: 'healAlliesExceptSelf', ownerBoardName: boardName, ownerIndex: idx, effectName: eff.name, value: healVal, effectIndex: effectIdx });
                  }
                  if (od.type === 'damage') {
                    reactions.push({ type: 'damageAttacker', value: Number(od.value || 0), effectName: eff.name });
                  }
                });
              }

              const passiveList = (tile._passives && Array.isArray(tile._passives)) ? tile._passives : (tile.hero && Array.isArray(tile.hero.passives) ? tile.hero.passives : []);
              (passiveList || []).forEach((eff) => {
                if (!eff || !eff.onDamaged) return;
                if (eff.name && seenOnDamaged.has(eff.name)) return;
                const od = eff.onDamaged;
                if (od.type === 'healAlliesExceptSelf' && finalPulseDamage > 0) {
                  const healVal = Number(od.value || 0);
                  reactions.push({ type: 'healAlliesExceptSelf', ownerBoardName: boardName, ownerIndex: idx, effectName: eff.name, value: healVal });
                }
                if (od.type === 'damage') {
                  reactions.push({ type: 'damageAttacker', value: Number(od.value || 0), effectName: eff.name });
                }
              });
            } catch (e) {}
          } else if (pulse.type === 'heal') {
            const applierRef = resolveEffectApplierForPulse(effect);
            const periodicBonus = getPeriodicPulseBonus((applierRef && applierRef.tile) ? applierRef.tile : tile, effect);
            const v = Math.max(0, Number(pulse.value || 0) + periodicBonus);
            addLog && addLog(`  > ${effect.name || 'Effect'} pulse will heal ${v} to ${boardName}[${idx}]`);
            
            // Emit UI step BEFORE applying heal
            try {
              if (typeof onStep === 'function') {
                const lastAction = { type: 'effectPulse', target: { boardName, index: idx }, source: applierRef ? { boardName: applierRef.boardName, index: applierRef.index } : { boardName, index: idx }, effectName: effect.name, action: 'heal', amount: v, effectIndex: ei };
                onStep({ p1Board: cloneArr(cP1), p2Board: cloneArr(cP2), p3Board: cloneArr(cP3), p1Reserve: cloneArr(cR1), p2Reserve: cloneArr(cR2), p3Reserve: cloneArr(cR3), priorityPlayer, lastAction });
              }
            } catch (e) {}
            
            // Apply heal immediately
            applyHealthDelta(tile, v);
        }
    }
    
    try { if (typeof onStep === 'function') onStep({ p1Board: cloneArr(cP1), p2Board: cloneArr(cP2), p3Board: cloneArr(cP3), p1Reserve: cloneArr(cR1), p2Reserve: cloneArr(cR2), p3Reserve: cloneArr(cR3), priorityPlayer, lastAction: { type: 'pulsesApplied' } }); } catch (e) {}

    // If any reactions were collected (e.g., Prayer onDamaged), emit precast + pulse events (client handles timing)
    if (reactions.length > 0) {
      // Deduplicate identical reactions within this pulse batch
      const dedupedReactions = [];
      const seenReactionKeys = new Set();
      reactions.forEach(rx => {
        if (!rx) return;
        const key = `${rx.type || ''}:${rx.effectName || ''}:${rx.effectIndex ?? ''}:${rx.attackerBoard || ''}:${rx.attackerIndex || ''}:${rx.ownerBoardName || ''}:${rx.ownerIndex || ''}:${rx.value || ''}`;
        if (seenReactionKeys.has(key)) return;
        seenReactionKeys.add(key);
        dedupedReactions.push(rx);
      });

      // Emit reaction precast + pulses (visual only)
      dedupedReactions.forEach((rx, rxIdx) => {
        if (rx.type === 'healAlliesExceptSelf') {
          const ownerSide = (rx.ownerBoardName || '').startsWith('p1')
            ? 'p1'
            : ((rx.ownerBoardName || '').startsWith('p2') ? 'p2' : 'p3');
          const ownerArr = ownerSide === 'p1' ? cP1 : (ownerSide === 'p2' ? cP2 : cP3);
          (ownerArr || []).forEach((allyTile, ai) => {
            if (!allyTile || !allyTile.hero || allyTile._dead) return;
            if (ai === rx.ownerIndex) return;
            try {
              if (typeof onStep === 'function') {
                const pre = { type: 'effectPreCast', target: { boardName: ownerSide === 'p1' ? 'p1Board' : (ownerSide === 'p2' ? 'p2Board' : 'p3Board'), index: ai }, effectName: rx.effectName, amount: rx.value, scale: getEffectPrecastScale(rx.value), reactionIndex: rxIdx, ownerBoardName: rx.ownerBoardName, ownerIndex: rx.ownerIndex, effectIndex: rx.effectIndex };
                try { onStep({ p1Board: cloneArr(cP1), p2Board: cloneArr(cP2), p3Board: cloneArr(cP3), p1Reserve: cloneArr(cR1), p2Reserve: cloneArr(cR2), p3Reserve: cloneArr(cR3), priorityPlayer, lastAction: pre }); } catch (e) {}
                const lastAction = { type: 'effectPulse', target: { boardName: ownerSide === 'p1' ? 'p1Board' : (ownerSide === 'p2' ? 'p2Board' : 'p3Board'), index: ai }, effectName: rx.effectName, action: 'heal', amount: rx.value, reactionIndex: rxIdx, ownerBoardName: rx.ownerBoardName, ownerIndex: rx.ownerIndex, effectIndex: rx.effectIndex };
                try { onStep({ p1Board: cloneArr(cP1), p2Board: cloneArr(cP2), p3Board: cloneArr(cP3), p1Reserve: cloneArr(cR1), p2Reserve: cloneArr(cR2), p3Reserve: cloneArr(cR3), priorityPlayer, lastAction }); } catch (e) {}
              }
            } catch (e) {}
          });
        }
        if (rx.type === 'damageAttacker') {
          try {
            // best-effort: if attacker info present, show damage pulse; otherwise skip
            if (rx.attackerBoard && typeof rx.attackerIndex === 'number') {
              const aBoard = rx.attackerBoard === 'p1Board' ? cP1 : (rx.attackerBoard === 'p2Board' ? cP2 : cP3);
              const atk = (aBoard || [])[rx.attackerIndex];
              if (atk) {
                if (typeof onStep === 'function') {
                  const reactionEffect = rx.effectName ? (EFFECTS[rx.effectName] || null) : null;
                  const ownerTarget = (rx.ownerBoardName && typeof rx.ownerIndex === 'number')
                    ? { boardName: rx.ownerBoardName, index: rx.ownerIndex }
                    : { boardName: rx.attackerBoard, index: rx.attackerIndex };
                  if (reactionEffect && reactionEffect.triggerAnimationSpellId) {
                    const castAction = {
                      type: 'cast',
                      caster: ownerTarget,
                      spellId: reactionEffect.triggerAnimationSpellId,
                      animationMs: Number(reactionEffect.triggerAnimationMs || 500),
                      results: [{
                        target: { boardName: rx.attackerBoard, index: rx.attackerIndex },
                        applied: null,
                        effectsApplied: [],
                        phase: 'primary',
                        descriptorIndex: null
                      }]
                    };
                    if (reactionEffect.triggerSound) castAction.sound = reactionEffect.triggerSound;
                    if (typeof reactionEffect.triggerSoundVolume === 'number') castAction.soundVolume = Number(reactionEffect.triggerSoundVolume);
                    if (typeof reactionEffect.triggerSoundDelayMs === 'number') castAction.soundDelayMs = Number(reactionEffect.triggerSoundDelayMs);
                    if (typeof reactionEffect.triggerSoundStartTime === 'number') castAction.soundStartTime = Number(reactionEffect.triggerSoundStartTime);
                    if (typeof reactionEffect.triggerSoundEndTime === 'number') castAction.soundEndTime = Number(reactionEffect.triggerSoundEndTime);
                    try { onStep({ p1Board: cloneArr(cP1), p2Board: cloneArr(cP2), p3Board: cloneArr(cP3), p1Reserve: cloneArr(cR1), p2Reserve: cloneArr(cR2), p3Reserve: cloneArr(cR3), priorityPlayer, lastAction: castAction }); } catch (e) {}
                  }
                  const vsResult = applyVoidShieldReduction(atk, Number(rx.value || 0));
                  // effectPreCast should flash the OWNER's effect icon (hero with the effect), not the attacker
                  const pre = { type: 'effectPreCast', target: ownerTarget, effectName: rx.effectName, amount: vsResult.damage, scale: getEffectPrecastScale(vsResult.damage), reactionIndex: rxIdx, ownerBoardName: rx.ownerBoardName, ownerIndex: rx.ownerIndex, effectIndex: rx.effectIndex };
                  try { onStep({ p1Board: cloneArr(cP1), p2Board: cloneArr(cP2), p3Board: cloneArr(cP3), p1Reserve: cloneArr(cR1), p2Reserve: cloneArr(cR2), p3Reserve: cloneArr(cR3), priorityPlayer, lastAction: pre }); } catch (e) {}
                  // effectPulse shows damage on the ATTACKER
                  const lastAction = {
                    type: 'effectPulse',
                    target: { boardName: rx.attackerBoard, index: rx.attackerIndex },
                    effectName: rx.effectName,
                    action: 'damage',
                    amount: vsResult.damage,
                    ownerBoardName: rx.ownerBoardName,
                    ownerIndex: rx.ownerIndex,
                    effectIndex: rx.effectIndex
                  };
                  try { onStep({ p1Board: cloneArr(cP1), p2Board: cloneArr(cP2), p3Board: cloneArr(cP3), p1Reserve: cloneArr(cR1), p2Reserve: cloneArr(cR2), p3Reserve: cloneArr(cR3), priorityPlayer, lastAction }); } catch (e) {}
                }
              }
            }
          } catch (e) {}
        }
      });

      // Apply reactions' effects to the board state now
      dedupedReactions.forEach(rx => {
        if (rx.type === 'healAlliesExceptSelf') {
          const ownerSide = (rx.ownerBoardName || '').startsWith('p1')
            ? 'p1'
            : ((rx.ownerBoardName || '').startsWith('p2') ? 'p2' : 'p3');
          const ownerArr = ownerSide === 'p1' ? cP1 : (ownerSide === 'p2' ? cP2 : cP3);
          (ownerArr || []).forEach((allyTile, ai) => {
            if (!allyTile || !allyTile.hero || allyTile._dead) return;
            if (ai === rx.ownerIndex) return;
            applyHealthDelta(allyTile, Number(rx.value || 0));
            addLog && addLog(`  > ${rx.effectName} applied heal ${rx.value} to ${(ownerSide === 'p1' ? 'p1Board' : (ownerSide === 'p2' ? 'p2Board' : 'p3Board'))}[${ai}]`);
          });
        }
        if (rx.type === 'damageAttacker') {
          if (typeof rx.attackerBoard !== 'undefined' && typeof rx.attackerIndex === 'number') {
            const aBoard = rx.attackerBoard === 'p1Board' ? cP1 : (rx.attackerBoard === 'p2Board' ? cP2 : cP3);
            const atk = (aBoard || [])[rx.attackerIndex];
            if (atk) {
                const dmg = Number(rx.value || 0);
                const vsResult = applyVoidShieldReduction(atk, dmg);
                applyHealthDelta(atk, -vsResult.damage);
                addLog && addLog(`  > ${rx.effectName} applied ${vsResult.damage} damage to ${rx.attackerBoard}[${rx.attackerIndex}]`);
            }
          }
        }
      });

      try { if (typeof onStep === 'function') onStep({ p1Board: cloneArr(cP1), p2Board: cloneArr(cP2), p3Board: cloneArr(cP3), p1Reserve: cloneArr(cR1), p2Reserve: cloneArr(cR2), p3Reserve: cloneArr(cR3), priorityPlayer, lastAction: { type: 'reactionsApplied' } }); } catch (e) {}
    }

    // Round-start deaths are finalized once all pulse and onRoundStart work finishes.
  };

  // Helper: process onRoundStart triggers that have spellSpec and resolve them immediately
  const processOnRoundStart = (boardArr, boardName) => {
    const orderedIndices = getVisualBookOrderIndices(boardArr, boardName);
    for (const idx of orderedIndices) {
      const tile = (boardArr || [])[idx];
      if (!tile || !tile.effects) continue;
      for (let ei = 0; ei < (tile.effects || []).length; ei++) {
        const effect = (tile.effects || [])[ei];
        if (!effect) continue;
        if (effect.trigger === 'onRoundStart' && effect.spellSpec) {
          addLog && addLog(`  > Triggering onRoundStart effect ${effect.name} from ${boardName}[${idx}]`);
          const ownerRef = { boardName, index: idx, tile };
          const applierRef = (effect && effect.appliedBy) ? effect.appliedBy : ownerRef;
          const runtimeList = (() => {
            const boards = { p1Board: cP1, p2Board: cP2, p3Board: cP3, p1Reserve: cR1, p2Reserve: cR2, p3Reserve: cR3 };
            if (!isFfa3 || !effect.spellSpec || !Array.isArray(effect.spellSpec.targets)) {
              return [buildPayloadFromSpec(effect.spellSpec, applierRef, boards, ownerRef)];
            }
            const casterSide = (boardName || '').startsWith('p1') ? 'p1' : ((boardName || '').startsWith('p2') ? 'p2' : 'p3');
            const descs = effect.spellSpec.targets || [];
            const isEnemyDesc = (d) => d && (d.side || 'enemy') === 'enemy' && d.type !== 'self';
            const enemyDescs = descs.filter(d => isEnemyDesc(d));
            const nonEnemyDescs = descs.filter(d => !isEnemyDesc(d));
            const out = [];
            if (nonEnemyDescs.length > 0) {
              out.push(buildPayloadFromSpec({ ...effect.spellSpec, targets: nonEnemyDescs }, applierRef, boards, ownerRef, { forceAllySide: casterSide }));
            }
            if (enemyDescs.length > 0) {
              const aliveSides = getAliveSidesMain(cP1, cP2, cP3).filter(s => s !== casterSide);
              aliveSides.forEach((side) => {
                out.push(buildPayloadFromSpec({ ...effect.spellSpec, targets: enemyDescs }, applierRef, boards, ownerRef, { forceEnemySide: side }));
              });
            }
            return out.length > 0 ? out : [buildPayloadFromSpec(effect.spellSpec, applierRef, boards, ownerRef)];
          })();

          const pendingRoundStartChanges = [];

          runtimeList.forEach((runtime) => {
            if (!runtime) return;
            runtime.source = `${boardName}[${idx}]`;
            const tdescs = runtime && runtime.targets ? runtime.targets : (runtime && runtime.rawTargets ? runtime.rawTargets : []);
            const targetTokens = Array.isArray(tdescs) ? tdescs : [tdescs];

            try {
              if (effect && effect.spellSpec && effect.spellSpec.animateAsCast && typeof onStep === 'function') {
                const castSpellId = effect.spellSpec.spellId || effect.triggerAnimationSpellId || 'basicAttack';
                const castResults = targetTokens
                  .map(tdesc => findTileInBoards(tdesc, cP1, cP2, cP3, cR1, cR2, cR3))
                  .filter(tref => !!(tref && tref.tile))
                  .map(tref => ({
                    target: { boardName: tref.boardName, index: tref.index },
                    applied: null,
                    effectsApplied: [],
                    phase: 'primary',
                    descriptorIndex: null
                  }));
                if (castResults.length > 0) {
                  const effectAnimationMs = Number(
                    effect.spellSpec.animationMs
                    || effect.triggerAnimationMs
                    || runtime.animationMs
                    || 500
                  );
                  const lastAction = {
                    type: 'cast',
                    caster: { boardName, index: idx },
                    spellId: castSpellId,
                    animationMs: effectAnimationMs,
                    results: castResults
                  };
                  if (effect.spellSpec.sound) lastAction.sound = effect.spellSpec.sound;
                  if (effect.spellSpec.soundName) lastAction.soundName = effect.spellSpec.soundName;
                  if (typeof effect.spellSpec.soundVolume === 'number') lastAction.soundVolume = Number(effect.spellSpec.soundVolume);
                  if (typeof effect.spellSpec.soundDelayMs === 'number') lastAction.soundDelayMs = Number(effect.spellSpec.soundDelayMs);
                  if (typeof effect.spellSpec.soundStartTime === 'number') lastAction.soundStartTime = Number(effect.spellSpec.soundStartTime);
                  if (typeof effect.spellSpec.soundEndTime === 'number') lastAction.soundEndTime = Number(effect.spellSpec.soundEndTime);
                  if (effect.spellSpec.secondarySound) lastAction.secondarySound = effect.spellSpec.secondarySound;
                  if (effect.spellSpec.secondarySoundName) lastAction.secondarySoundName = effect.spellSpec.secondarySoundName;
                  if (typeof effect.spellSpec.secondarySoundVolume === 'number') lastAction.secondarySoundVolume = Number(effect.spellSpec.secondarySoundVolume);
                  if (typeof effect.spellSpec.secondarySoundDelayMs === 'number') lastAction.secondarySoundDelayMs = Number(effect.spellSpec.secondarySoundDelayMs);
                  if (typeof effect.spellSpec.secondarySoundStartTime === 'number') lastAction.secondarySoundStartTime = Number(effect.spellSpec.secondarySoundStartTime);
                  if (typeof effect.spellSpec.secondarySoundEndTime === 'number') lastAction.secondarySoundEndTime = Number(effect.spellSpec.secondarySoundEndTime);
                  try { onStep({ p1Board: cloneArr(cP1), p2Board: cloneArr(cP2), p3Board: cloneArr(cP3), p1Reserve: cloneArr(cR1), p2Reserve: cloneArr(cR2), p3Reserve: cloneArr(cR3), priorityPlayer, lastAction }); } catch (e) {}
                }
              }
            } catch (e) {}

            // Emit effectPulse for each target before applying (so UI shows damage floats)
            newAwakenCastToken();
            for (let ti = 0; ti < targetTokens.length; ti++) {
              const tdesc = targetTokens[ti];
              const tref = findTileInBoards(tdesc, cP1, cP2, cP3, cR1, cR2, cR3);
              if (!tref || !tref.tile) continue;
              try { triggerEnemyTargetedSpeedPassives({ boardName }, tref, addLog); } catch (e) {}

              const perPayload = (runtime.perTargetPayloads && runtime.perTargetPayloads[ti]) ? runtime.perTargetPayloads[ti] : runtime;
              const applied = (perPayload && perPayload.action)
                ? applyPayloadToTarget({ ...perPayload, source: runtime.source }, tref, addLog, { p1Board: cP1, p2Board: cP2, p3Board: cP3, p1Reserve: cR1, p2Reserve: cR2, p3Reserve: cR3 }, onStep, false)
                : null;

              if (applied && applied.type === 'damage') pendingRoundStartChanges.push({ boardName: tref.boardName, index: tref.index, deltaHealth: -Number(applied.amount || 0), amount: Number(applied.amount || 0), deltaEnergy: Number(applied.deltaEnergy || 0) });
              if (applied && applied.type === 'heal') pendingRoundStartChanges.push({ boardName: tref.boardName, index: tref.index, deltaHealth: Number(applied.amount || 0), amount: Number(applied.amount || 0), deltaEnergy: Number(applied.deltaEnergy || 0) });

              let pulseAction = null;
              let pulseAmount = 0;
              if (applied && applied.type === 'damage') { pulseAction = 'damage'; pulseAmount = Number(applied.amount || 0); }
              if (applied && applied.type === 'heal') { pulseAction = 'heal'; pulseAmount = Number(applied.amount || 0); }

              if (pulseAction && typeof onStep === 'function') {
                const effectOwner = applierRef && applierRef.boardName && typeof applierRef.index === 'number'
                  ? { boardName: applierRef.boardName, index: applierRef.index }
                  : { boardName, index: idx };
                const lastAction = {
                  type: 'effectPulse',
                  target: { boardName: tref.boardName, index: tref.index },
                  source: effectOwner,
                  effectName: effect.name,
                  action: pulseAction,
                  amount: pulseAmount,
                  effectIndex: ei
                };
                try { onStep({ p1Board: cloneArr(cP1), p2Board: cloneArr(cP2), p3Board: cloneArr(cP3), p1Reserve: cloneArr(cR1), p2Reserve: cloneArr(cR2), p3Reserve: cloneArr(cR3), priorityPlayer, lastAction }); } catch (e) {}
              }
            }

            for (let ti = 0; ti < targetTokens.length; ti++) {
              const tdesc = targetTokens[ti];
              const tref = findTileInBoards(tdesc, cP1, cP2, cP3, cR1, cR2, cR3);
              if (runtime.effects && runtime.effects.length > 0) applyEffectsToTile(tref && tref.tile, runtime.effects, addLog, ownerRef);
            }
          });

          // Apply the actual damage/heal and effects after pulses
          pendingRoundStartChanges.forEach(ch => {
            try {
              const arr = (ch.boardName || '').startsWith('p1')
                ? cP1
                : ((ch.boardName || '').startsWith('p2') ? cP2 : cP3);
              const tile = (arr || [])[ch.index];
              if (!tile) return;
              if (typeof ch.deltaHealth === 'number') applyHealthDelta(tile, Number(ch.deltaHealth || 0));
              if (typeof ch.deltaEnergy === 'number') tile.currentEnergy = (typeof tile.currentEnergy === 'number' ? tile.currentEnergy : (tile.hero && tile.hero.energy) || 0) + Number(ch.deltaEnergy || 0);
            } catch (e) {}
          });
          
          // Emit a state update after all targets processed
          try {
            if (typeof onStep === 'function') {
              const lastAction = { type: 'onRoundStartTriggered', effectName: effect.name, source: { boardName, index: idx } };
              try { onStep({ p1Board: cloneArr(cP1), p2Board: cloneArr(cP2), p3Board: cloneArr(cP3), p1Reserve: cloneArr(cR1), p2Reserve: cloneArr(cR2), p3Reserve: cloneArr(cR3), priorityPlayer, lastAction }); } catch (e) {}
            }
          } catch (e) {}
        }
      }
    }
  };

  const resolveRoundStartMines = () => {
    const boardRefs = [
      { arr: cP1, boardName: 'p1Board' },
      { arr: cP2, boardName: 'p2Board' },
      { arr: cP3, boardName: 'p3Board' }
    ];

    const boardSide = (name) => {
      if ((name || '').startsWith('p1')) return 'p1';
      if ((name || '').startsWith('p2')) return 'p2';
      return 'p3';
    };

    boardRefs.forEach(({ arr, boardName }) => {
      for (let idx = 0; idx < (arr || []).length; idx++) {
        const tile = (arr || [])[idx];
        if (!tile || tile._tileState !== 'mine' || !tile._mine) continue;
        if (!tile.hero || tile._dead) continue;

        const mineMeta = tile._mine || {};
        const ownerSide = mineMeta.ownerSide || null;
        const targetSide = boardSide(boardName);
        if (ownerSide && ownerSide === targetSide) continue;

        const rawDamage = Math.max(0, Number((mineMeta && mineMeta.damage) || 7));
        const armor = Math.max(0, Number((tile.currentArmor != null ? tile.currentArmor : (tile.hero && tile.hero.armor) || 0) || 0));
  const dealt = applyVoidShieldReduction(tile, Math.max(0, Math.round(rawDamage - armor))).damage;
        const source = (mineMeta && mineMeta.source) ? mineMeta.source : { boardName, index: idx };
        const animation = (mineMeta && mineMeta.triggerAnimation) || 'Landmine Explosions_2x2_4frames';

        if (typeof onStep === 'function') {
          const castAction = {
            type: 'cast',
            caster: source,
            spellId: animation,
            animation,
            animationMs: 500,
            results: [{ target: { boardName, index: idx }, effectType: 'damage', amount: dealt }]
          };
          try { onStep({ p1Board: cloneArr(cP1), p2Board: cloneArr(cP2), p3Board: cloneArr(cP3), p1Reserve: cloneArr(cR1), p2Reserve: cloneArr(cR2), p3Reserve: cloneArr(cR3), priorityPlayer, lastAction: castAction }); } catch (e) {}
        }

        if (dealt > 0) applyHealthDelta(tile, -dealt);
        tile._tileState = null;
        tile._mine = null;

        if (typeof onStep === 'function') {
          const pulseAction = {
            type: 'effectPulse',
            target: { boardName, index: idx },
            source,
            effectName: 'Landmine',
            action: 'damage',
            amount: dealt
          };
          try { onStep({ p1Board: cloneArr(cP1), p2Board: cloneArr(cP2), p3Board: cloneArr(cP3), p1Reserve: cloneArr(cR1), p2Reserve: cloneArr(cR2), p3Reserve: cloneArr(cR3), priorityPlayer, lastAction: pulseAction }); } catch (e) {}
        }

        addLog && addLog(`Round-start mine exploded on ${boardName}[${idx}] for ${dealt} damage`);
      }
    });
  };

  const countPayTheTollStacksOnMain = (side) => {
    const board = side === 'p1' ? cP1 : (side === 'p2' ? cP2 : cP3);
    return (board || []).reduce((sum, tile) => {
      if (!tile || !tile.hero || tile._dead) return sum;
      const effectList = Array.isArray(tile.effects) ? tile.effects : [];
      const passiveList = Array.isArray(tile._passives) ? tile._passives : [];
      const combined = effectList.concat(passiveList);
      return sum + combined.filter(e => e && (e.name === 'Pay The Toll' || e.name === 'PayTheToll')).length;
    }, 0);
  };

  const findPayTheTollSourceForSide = (targetSide) => {
    const sideToBoardName = (side) => (side === 'p1' ? 'p1Board' : (side === 'p2' ? 'p2Board' : 'p3Board'));
    const boardForSide = (side) => (side === 'p1' ? cP1 : (side === 'p2' ? cP2 : cP3));
    const enemySides = ['p1', 'p2', 'p3'].filter(side => side !== targetSide);
    for (let si = 0; si < enemySides.length; si++) {
      const side = enemySides[si];
      const board = boardForSide(side);
      for (let idx = 0; idx < (board || []).length; idx++) {
        const tile = (board || [])[idx];
        if (!tile || !tile.hero || tile._dead) continue;
        const effectList = Array.isArray(tile.effects) ? tile.effects : [];
        const passiveList = Array.isArray(tile._passives) ? tile._passives : [];
        const combined = effectList.concat(passiveList);
        const hasPayTheToll = combined.some(e => e && (e.name === 'Pay The Toll' || e.name === 'PayTheToll'));
        if (hasPayTheToll) return { boardName: sideToBoardName(side), index: idx };
      }
    }
    return null;
  };

  // The toll's own animation and sound, played on every hero that has to pay.
  const payTheTollCastAction = (source, targets) => {
    const toll = EFFECTS.PayTheToll || {};
    const castAction = {
      type: 'cast',
      caster: source,
      spellId: toll.triggerAnimationSpellId || 'payTheTollTrigger',
      animationMs: Number(toll.triggerAnimationMs || 500),
      results: targets.map(target => ({ target, applied: null, effectsApplied: [], phase: 'primary', descriptorIndex: null }))
    };
    if (toll.triggerSound) castAction.sound = toll.triggerSound;
    ['Volume', 'DelayMs', 'StartTime', 'EndTime'].forEach(k => {
      if (typeof toll[`triggerSound${k}`] === 'number') castAction[`sound${k}`] = Number(toll[`triggerSound${k}`]);
    });
    return castAction;
  };

  const resolveRoundStartPayTheToll = () => {
    const sides = [
      { side: 'p1', main: cP1, reserve: cR1, boardName: 'p1Board' },
      { side: 'p2', main: cP2, reserve: cR2, boardName: 'p2Board' },
      { side: 'p3', main: cP3, reserve: cR3, boardName: 'p3Board' }
    ];
    const stacksBySide = {
      p1: countPayTheTollStacksOnMain('p1'),
      p2: countPayTheTollStacksOnMain('p2'),
      p3: countPayTheTollStacksOnMain('p3')
    };
    const base = Number(EFFECTS.PayTheToll && EFFECTS.PayTheToll.movementEndEnemyDamage ? EFFECTS.PayTheToll.movementEndEnemyDamage : 2);

    sides.forEach(({ side, main, reserve, boardName }) => {
      const stacks = Object.entries(stacksBySide)
        .filter(([ownerSide]) => ownerSide !== side)
        .reduce((sum, [, count]) => sum + Number(count || 0), 0);
      const damage = Math.max(0, base * stacks);

      (main || []).forEach((tile, idx) => {
        if (!tile || !tile.hero) return;
        if (!tile.hero._movedThisMovementPhase) return;

        delete tile.hero._movedThisMovementPhase;
        if (tile._dead || damage <= 0) return;

        const source = findPayTheTollSourceForSide(side) || { boardName, index: idx };

        if (typeof onStep === 'function') {
          const castAction = payTheTollCastAction(source, [{ boardName, index: idx }]);
          try { onStep({ p1Board: cloneArr(cP1), p2Board: cloneArr(cP2), p3Board: cloneArr(cP3), p1Reserve: cloneArr(cR1), p2Reserve: cloneArr(cR2), p3Reserve: cloneArr(cR3), priorityPlayer, lastAction: castAction }); } catch (e) {}
        }

        const finalDamage = applyVoidShieldReduction(tile, damage).damage;

        if (typeof onStep === 'function') {
          const pulseAction = {
            type: 'effectPulse',
            target: { boardName, index: idx },
            source,
            effectName: 'Pay The Toll',
            action: 'damage',
            amount: finalDamage
          };
          try { onStep({ p1Board: cloneArr(cP1), p2Board: cloneArr(cP2), p3Board: cloneArr(cP3), p1Reserve: cloneArr(cR1), p2Reserve: cloneArr(cR2), p3Reserve: cloneArr(cR3), priorityPlayer, lastAction: pulseAction }); } catch (e) {}
        }

        applyHealthDelta(tile, -finalDamage);
        addLog && addLog(`Round-start Pay The Toll dealt ${finalDamage} to ${boardName}[${idx}]`);
      });

      (reserve || []).forEach((tile) => {
        if (!tile || !tile.hero) return;
        if (tile.hero._movedThisMovementPhase) delete tile.hero._movedThisMovementPhase;
      });
    });
  };

  // Apply pulses and onRoundStart triggers before collecting casts
  // Only main boards process pulses and onRoundStart triggers; reserves are inert
  resolveRoundStartMines();
  resolveRoundStartPayTheToll();
  await applyEffectPulses(cP1, 'p1Board');
  await applyEffectPulses(cP2, 'p2Board');
  await applyEffectPulses(cP3, 'p3Board');

  processOnRoundStart(cP1, 'p1Board');
  processOnRoundStart(cP2, 'p2Board');
  processOnRoundStart(cP3, 'p3Board');

  // Optional short pause after effect pulses/onRoundStart triggers so UI can show damage animations
  if (typeof postEffectDelayMs === 'number' && postEffectDelayMs > 0) {
    const scaledPostEffectDelayMs = scaleDelay(postEffectDelayMs);
    addLog && addLog(`Pausing ${scaledPostEffectDelayMs}ms after onRoundStart effects before casting`);
    try {
      if (typeof onStep === 'function') {
        const pauseAction = { type: 'postEffectDelay', duration: Number(scaledPostEffectDelayMs) };
        try { onStep({ p1Board: cloneArr(cP1), p2Board: cloneArr(cP2), p3Board: cloneArr(cP3), p1Reserve: cloneArr(cR1), p2Reserve: cloneArr(cR2), p3Reserve: cloneArr(cR3), priorityPlayer, lastAction: pauseAction }); } catch (e) {}
      }
    } catch (e) {}
    await waitMs(Number(scaledPostEffectDelayMs));
  }

  // Apply energy increments sequentially (emit event BEFORE applying each increment)
  // Only main boards gain energy after effect pulses/onRoundStart; reserve heroes do not gain energy.
  try {
    const energyBoards = [
      { arr: cP1, boardName: 'p1Board' },
      { arr: cP2, boardName: 'p2Board' },
      { arr: cP3, boardName: 'p3Board' }
    ];
    for (const board of energyBoards) {
      const arr = board.arr || [];
      const orderedIndices = getVisualBookOrderIndices(arr, board.boardName);
      for (const i of orderedIndices) {
        const tile = arr[i];
        if (tile && tile.hero) {
          // Calculate energy gain amount (based on speed)
          const speed = Number(tile.currentSpeed != null ? tile.currentSpeed : (tile.hero && tile.hero.speed) || 0);
          const energyGain = speed;
          
          // Emit energyIncrement event with PRE-INCREMENT state
          if (typeof onStep === 'function') {
            onStep({ p1Board: cloneArr(cP1), p2Board: cloneArr(cP2), p3Board: cloneArr(cP3), p1Reserve: cloneArr(cR1), p2Reserve: cloneArr(cR2), p3Reserve: cloneArr(cR3), priorityPlayer, lastAction: { type: 'energyIncrement', target: { boardName: tile.boardName, index: tile.index }, amount: energyGain } });
          }
          // Now apply the energy increment for this specific hero
          incEnergy(tile);
        }
      }
    }
    // Emit gameState after all energy increments applied
    if (typeof onStep === 'function') {
      onStep({ p1Board: cloneArr(cP1), p2Board: cloneArr(cP2), p3Board: cloneArr(cP3), p1Reserve: cloneArr(cR1), p2Reserve: cloneArr(cR2), p3Reserve: cloneArr(cR3), priorityPlayer, lastAction: { type: 'energyApplied' } });
    }
  } catch (e) {}

  // Finalize any round-start deaths before spell collection so dead heroes cannot be targeted or cast.
  try {
    const allBoardsLocal = [
      { arr: cP1, name: 'p1Board' },
      { arr: cP2, name: 'p2Board' },
      { arr: cP3, name: 'p3Board' },
      { arr: cR1, name: 'p1Reserve' },
      { arr: cR2, name: 'p2Reserve' },
      { arr: cR3, name: 'p3Reserve' }
    ];
    const deadNow = [];
    allBoardsLocal.forEach(b => {
      (b.arr || []).forEach((tile, index) => {
        if (!tile || !tile.hero || tile._dead) return;
        const hp = Number(tile.currentHealth != null ? tile.currentHealth : ((tile.hero && tile.hero.health) || 0));
        if (hp > 0) return;

        let shouldDie = true;
        try {
          if (!tile._passives && tile.hero && Array.isArray(tile.hero.passives)) {
            tile._passives = tile.hero.passives.map(e => ({ ...e }));
          }
          if (Array.isArray(tile._passives)) {
            const ur = tile._passives.find(p => p && (p.name === 'Undying Rage' || p.name === 'UndyingRage') && !p._used);
            if (ur) {
              ur._used = true;
              tile.currentHealth = 1;
              noteSurvived(tile, 'Undying Rage');
              shouldDie = false;
            }
            const rg = tile._passives.find(p => p && (p.name === 'Regeloop' || p.name === 'RegelOOP' || p.name === 'REGLOOP'));
            if (rg && (rg._uses == null || rg._uses < 3)) {
              rg._uses = Number(rg._uses || 0) + 1;
              tile.currentHealth = 4;
              noteSurvived(tile, 'Regeloop');
              tile.effects = (tile.effects || []).filter(e => !(e && (e.kind === 'buff' || e.kind === 'debuff')));
              try { recomputeModifiers(tile); } catch (e) {}
              shouldDie = false;
            }
          }
        } catch (e) {}

        if (shouldDie && tryBossPhaseRevive(tile, b.name, index)) {
          shouldDie = false;
        }
        if (shouldDie && tryPhoenixRebirth(tile, b.name, index)) {
          shouldDie = false;
          noteSurvived(tile, 'Phoenix Rebirth');
        }
        if (!shouldDie) return;

        deadNow.push({ boardName: b.name, index, tile });
      });
    });

    if (deadNow.length > 0 && typeof onStep === 'function') {
      try { onStep({ p1Board: cloneArr(cP1), p2Board: cloneArr(cP2), p3Board: cloneArr(cP3), p1Reserve: cloneArr(cR1), p2Reserve: cloneArr(cR2), p3Reserve: cloneArr(cR3), priorityPlayer, lastAction: { type: 'preDeath' } }); } catch (e) {}
    }

    if (deadNow.length > 0) {
      const pendingOnDeathVisuals = [];
      const pendingOnDeathApplies = [];
      const sideFromBoard = (boardName) => {
        if ((boardName || '').startsWith('p1')) return 'p1';
        if ((boardName || '').startsWith('p2')) return 'p2';
        return 'p3';
      };
      const boardForSide = (side) => (side === 'p1' ? cP1 : (side === 'p2' ? cP2 : cP3));

      deadNow.forEach((dead) => {
        addLog && addLog(`Processing death of ${dead.boardName}[${dead.index}] (round-start)`);
        allBoardsLocal.forEach((ownerBoard) => {
          (ownerBoard.arr || []).forEach((ownerTile, ownerIdx) => {
            if (!ownerTile) return;
            const passiveList = (ownerTile._passives && Array.isArray(ownerTile._passives))
              ? ownerTile._passives
              : (ownerTile.hero && Array.isArray(ownerTile.hero.passives) ? ownerTile.hero.passives : []);
            const effectList = Array.isArray(ownerTile.effects) ? ownerTile.effects : [];
            const extraPassives = (passiveList || []).filter(p => !(effectList || []).some(e => e && p && e.name === p.name));
            const onDeathEffects = (effectList || []).concat(extraPassives || []);
            (onDeathEffects || []).forEach((effect) => {
              if (!effect || !effect.onDeath) return;
              const ownerSide = sideFromBoard(ownerBoard.name);
              const deadSide = sideFromBoard(dead.boardName);
              if (ownerSide !== deadSide) return;
              const od = effect.onDeath;
              if (od && od.onlySelf) {
                if (ownerBoard.name !== dead.boardName) return;
                if (ownerIdx !== dead.index) return;
              }
              if (od.type === 'healAlliesExceptSelf') {
                const healVal = Number(od.value || 0);
                const targetArr = boardForSide(ownerSide);
                (targetArr || []).forEach((allyTile, ai) => {
                  if (!allyTile || !allyTile.hero || allyTile._dead) return;
                  if (ai === ownerIdx) return;
                  pendingOnDeathApplies.push({ type: 'heal', value: healVal, boardName: ownerBoard.name, index: ai, effectName: effect.name });
                  pendingOnDeathVisuals.push({ type: 'pre', target: { boardName: ownerBoard.name, index: ai }, effectName: effect.name, amount: healVal, ownerBoardName: ownerBoard.name, ownerIndex: ownerIdx });
                  pendingOnDeathVisuals.push({ type: 'pulse', target: { boardName: ownerBoard.name, index: ai }, effectName: effect.name, action: 'heal', amount: healVal, ownerBoardName: ownerBoard.name, ownerIndex: ownerIdx });
                });
              } else if (od.type === 'damageEnemiesWithSpeedAtMost') {
                const enemySides = isFfa3
                  ? getAliveSidesMain(cP1, cP2, cP3).filter(s => s !== ownerSide)
                  : [ownerSide === 'p1' ? 'p2' : 'p1'];
                pendingOnDeathVisuals.push({ type: 'pre', target: { boardName: ownerBoard.name, index: ownerIdx }, effectName: effect.name, amount: Number(od.value || 0), ownerBoardName: ownerBoard.name, ownerIndex: ownerIdx });
                enemySides.forEach((side) => {
                  const targetArr = boardForSide(side);
                  const targetBoardName = side === 'p1' ? 'p1Board' : (side === 'p2' ? 'p2Board' : 'p3Board');
                  (targetArr || []).forEach((enemyTile, ei) => {
                    if (!enemyTile || !enemyTile.hero || enemyTile._dead) return;
                    try { recomputeModifiers(enemyTile); } catch (e) {}
                    const speedVal = Number(enemyTile.currentSpeed != null ? enemyTile.currentSpeed : (enemyTile.hero && enemyTile.hero.speed) || 0);
                    if (speedVal <= Number(od.maxSpeed || 0)) {
                      pendingOnDeathVisuals.push({ type: 'pulse', target: { boardName: targetBoardName, index: ei }, effectName: effect.name, action: 'damage', amount: Number(od.value || 0), ownerBoardName: ownerBoard.name, ownerIndex: ownerIdx });
                      pendingOnDeathApplies.push({ type: 'damage', value: Number(od.value || 0), ignoreArmor: !!od.ignoreArmor, boardName: targetBoardName, index: ei, source: `${dead.boardName}[${dead.index}]`, effectName: effect.name });
                    }
                  });
                });
              }
            });
          });
        });
      });

      if (pendingOnDeathVisuals.length > 0 && typeof onStep === 'function') {
        pendingOnDeathVisuals.forEach((v) => {
          if (!v) return;
          if (v.type === 'pre') {
            const pre = { type: 'effectPreCast', target: v.target, effectName: v.effectName, amount: v.amount, scale: getEffectPrecastScale(v.amount), ownerBoardName: v.ownerBoardName, ownerIndex: v.ownerIndex };
            try { onStep({ p1Board: cloneArr(cP1), p2Board: cloneArr(cP2), p3Board: cloneArr(cP3), p1Reserve: cloneArr(cR1), p2Reserve: cloneArr(cR2), p3Reserve: cloneArr(cR3), priorityPlayer, lastAction: pre }); } catch (e) {}
          }
          if (v.type === 'pulse') {
            const pulse = { type: 'effectPulse', target: v.target, effectName: v.effectName, action: v.action, amount: v.amount, ownerBoardName: v.ownerBoardName, ownerIndex: v.ownerIndex };
            try { onStep({ p1Board: cloneArr(cP1), p2Board: cloneArr(cP2), p3Board: cloneArr(cP3), p1Reserve: cloneArr(cR1), p2Reserve: cloneArr(cR2), p3Reserve: cloneArr(cR3), priorityPlayer, lastAction: pulse }); } catch (e) {}
          }
        });
        try { await waitMs(scaleDelay(500)); } catch (e) {}
      }

      pendingOnDeathApplies.forEach((ap) => {
        try {
          if (ap.type === 'heal') {
            const arr = (ap.boardName || '').startsWith('p1') ? cP1 : ((ap.boardName || '').startsWith('p2') ? cP2 : cP3);
            const tile = (arr || [])[ap.index];
            if (!tile) return;
            applyHealthDelta(tile, Number(ap.value || 0));
            addLog && addLog(`  > ${ap.effectName} healed ${ap.value} to ${ap.boardName}[${ap.index}] due to death`);
          } else if (ap.type === 'damage') {
            const arr = (ap.boardName || '').startsWith('p1') ? cP1 : ((ap.boardName || '').startsWith('p2') ? cP2 : cP3);
            const tile = (arr || [])[ap.index];
            if (!tile) return;
            applyPayloadToTarget(
              { action: 'damage', value: Number(ap.value || 0), ignoreArmor: !!ap.ignoreArmor, source: ap.source },
              { boardName: ap.boardName, index: ap.index, tile },
              addLog,
              { p1Board: cP1, p2Board: cP2, p3Board: cP3, p1Reserve: cR1, p2Reserve: cR2, p3Reserve: cR3 },
              null,
              true
            );
            addLog && addLog(`  > ${ap.effectName} damaged ${ap.boardName}[${ap.index}] for ${ap.value} due to death`);
          }
        } catch (e) {}
      });
    }

    deadNow.forEach(({ boardName, index, tile }) => {
      try {
        if (!tile) return;
        if (tile.hero && tile.hero.leavesCorpse === false) {
          const removedName = tile.hero && tile.hero.name ? tile.hero.name : 'minion';
          tile.hero = null;
          tile._dead = false;
          delete tile._freshCorpse;
          tile.effects = [];
          tile.currentHealth = null;
          tile.currentArmor = null;
          tile.currentSpeed = null;
          tile.currentEnergy = null;
          tile.spellCasts = [];
          tile._castsRemaining = null;
          tile._passives = null;
          addLog && addLog(`  > Removed ${removedName} from ${boardName}[${index}] before cast collection`);
          return;
        }
        tile._dead = true;
        tile._freshCorpse = true;
        tile.effects = [];
        tile.spellCasts = [];
        tile.currentEnergy = 0;
        addLog && addLog(`  > Marked ${boardName}[${index}] as dead before cast collection`);
      } catch (e) {}
    });

    if (deadNow.length > 0 && typeof onStep === 'function') {
      try { onStep({ p1Board: cloneArr(cP1), p2Board: cloneArr(cP2), p3Board: cloneArr(cP3), p1Reserve: cloneArr(cR1), p2Reserve: cloneArr(cR2), p3Reserve: cloneArr(cR3), priorityPlayer, lastAction: { type: 'deathApplied' } }); } catch (e) {}
    }
  } catch (e) {}

  // PROCESS PASSIVES: Accept Contract -- if any tile gained more than 4 energy this start,
  // and an enemy tile has the Accept Contract passive effect active, apply Mark to that tile.
  try {
    const applyAcceptContract = (boardArr, enemyArr, boardName) => {
      (boardArr || []).forEach((tile, idx) => {
        if (!tile || !tile.hero) return;
        const gained = Number(tile._energyGainedThisStart || 0);
        // check for threshold crossing: previous energy <=4 and now >4
        const prev = Number(tile._energyBeforeStart || 0);
        const now = Number(tile.currentEnergy || 0);
        if (!(prev <= 4 && now > 4)) return;
        // any enemy with Accept Contract passive should cause this tile to gain Mark
        (enemyArr || []).forEach((etile, eidx) => {
          if (!etile || !etile.hero || etile._dead) return; // dead heroes cannot trigger passives
          const hasAccept = (etile._passives || []).some(e => e && e.name === 'Accept Contract') || (etile.hero && (etile.hero.passives || []).some(e => e && e.name === 'Accept Contract'));
          if (hasAccept) {
            // apply Mark effect to this tile if not already present
            const already = (tile.effects || []).some(e => e && e.name === 'Marked');
            if (!already) {
              tile.effects = tile.effects || [];
              const mark = { ...EFFECTS.Marked, by: heroCredit({ boardName: etile.boardName || (boardName.startsWith('p1') ? 'p2Board' : 'p1Board'), tile: etile }) };
              // ensure proper duration clone
              tile.effects.push(mark);
              addLog && addLog(`  > Accept Contract: applied Mark to ${boardName}[${idx}] because enemy has Accept Contract`);
            }
          }
        });
      });
    };
    applyAcceptContract(cP1, cP2, 'p1Board');
    applyAcceptContract(cP1, cP3, 'p1Board');
    applyAcceptContract(cP2, cP1, 'p2Board');
    applyAcceptContract(cP2, cP3, 'p2Board');
    applyAcceptContract(cP3, cP1, 'p3Board');
    applyAcceptContract(cP3, cP2, 'p3Board');
  } catch (e) {}

  // PROCESS PASSIVES/EFFECTS: Reap -- if a hero's health crosses to 2 or below,
  // and an enemy has Reap active, execute that hero for 999 damage.
  const applyReapExecutions = ({ contextTag = 'round' } = {}) => {
    try {
      const sideData = [
        { side: 'p1', boardName: 'p1Board', arr: cP1 },
        { side: 'p2', boardName: 'p2Board', arr: cP2 },
        { side: 'p3', boardName: 'p3Board', arr: cP3 }
      ];
      const sideHasReap = { p1: false, p2: false, p3: false };
      const reaperAt = {}; // whose Reap it is, for the line drawn on the board

      sideData.forEach(({ side, boardName, arr }) => {
        reaperAt[side] = { boardName, index: (arr || []).findIndex(tile => {
          if (!tile || !tile.hero || tile._dead) return false;
          const effects = Array.isArray(tile.effects) ? tile.effects : [];
          const passives = Array.isArray(tile._passives)
            ? tile._passives
            : (tile.hero && Array.isArray(tile.hero.passives) ? tile.hero.passives : []);
          return [...effects, ...passives].some(e => e && (e.name === 'Reap' || Number(e.executeAtOrBelowHealth || 0) > 0));
        }) };
        sideHasReap[side] = reaperAt[side].index >= 0;
      });

      sideData.forEach(({ side, boardName, arr }) => {
        const enemySides = isFfa3
          ? ['p1', 'p2', 'p3'].filter(s => s !== side && sideHasReap[s])
          : [(side === 'p1' ? 'p2' : 'p1')].filter(s => sideHasReap[s]);

        if (enemySides.length === 0) {
          (arr || []).forEach(tile => {
            if (!tile || !tile.hero || tile._dead) return;
            const hp = Number((typeof tile.currentHealth === 'number') ? tile.currentHealth : ((tile.hero && tile.hero.health) || 0));
            tile._lastReapObservedHealth = hp;
            tile._reapThreatActive = false;
          });
          return;
        }

        (arr || []).forEach((tile, idx) => {
          if (!tile || !tile.hero || tile._dead) return;
          const hp = Number((typeof tile.currentHealth === 'number') ? tile.currentHealth : ((tile.hero && tile.hero.health) || 0));
          const prevHp = Number.isFinite(Number(tile._lastReapObservedHealth)) ? Number(tile._lastReapObservedHealth) : Number.POSITIVE_INFINITY;
          const hadActiveReapThreat = !!tile._reapThreatActive;
          const crossedThreshold = prevHp > 2 && hp <= 2 && hp > 0;
          const alreadyAtThresholdWhenReapBecameActive = !hadActiveReapThreat && hp <= 2 && hp > 0;
          if (crossedThreshold || alreadyAtThresholdWhenReapBecameActive) {
            const executeDamage = Number(EFFECTS.Reap && EFFECTS.Reap.executeDamage ? EFFECTS.Reap.executeDamage : 999);
            const finalExecuteDamage = applyVoidShieldReduction(tile, executeDamage).damage;
            if (typeof onStep === 'function') {
              const lastAction = { type: 'effectPulse', target: { boardName, index: idx }, by: reaperAt[enemySides[0]], effectName: 'Reap', action: 'damage', amount: finalExecuteDamage, phase: 'secondary' };
              try { onStep({ p1Board: cloneArr(cP1), p2Board: cloneArr(cP2), p3Board: cloneArr(cP3), p1Reserve: cloneArr(cR1), p2Reserve: cloneArr(cR2), p3Reserve: cloneArr(cR3), priorityPlayer, lastAction }); } catch (e) {}
            }
            applyHealthDelta(tile, -finalExecuteDamage);
            const reason = crossedThreshold ? 'HP crossed to <= 2' : 'target already at <= 2 when Reap became active';
            addLog && addLog(`  > Reap (${contextTag}) executed ${boardName}[${idx}] for ${finalExecuteDamage} (${reason})`);
          }
          tile._lastReapObservedHealth = Number((typeof tile.currentHealth === 'number') ? tile.currentHealth : hp);
          tile._reapThreatActive = true;
        });
      });
    } catch (e) {}
  };

  applyReapExecutions({ contextTag: 'roundStart' });

// Helper: map tile index to slot ('front','middle','back') for either player's board
function slotForIndex(boardName, idx) {
  const mod = (idx % 3 + 3) % 3;
  if (String(boardName || '').startsWith('p1')) {
    return mod === 0 ? 'back' : (mod === 1 ? 'middle' : 'front');
  }
  if (String(boardName || '').startsWith('p3')) {
    const row = Math.floor(((idx || 0) + 9) % 9 / 3);
    return row === 0 ? 'front' : (row === 1 ? 'middle' : 'back');
  }
  return mod === 0 ? 'front' : (mod === 1 ? 'middle' : 'back');
}

function evaluateGameWinner(p1Board, p2Board, p3Board, priorityPlayer = null) {
  // The Throne map: a side whose Queen has fallen has lost, even with
  // other heroes standing.
  const isAliveTile = (t) => t && t.hero && !t._dead && !(typeof t.currentHealth === 'number' && t.currentHealth <= 0);
  const hasQueen = (b) => (b || []).some(t => t && t.hero && t.hero._queen);
  const queenUp = (b) => (b || []).some(t => isAliveTile(t) && t.hero._queen);
  if (hasQueen(p1Board) || hasQueen(p2Board)) {
    const q1 = queenUp(p1Board);
    const q2 = queenUp(p2Board);
    if (!q1 && !q2) return (priorityPlayer === 'player1' || priorityPlayer === 'player2') ? priorityPlayer : 'draw';
    if (!q1) return 'player2';
    if (!q2) return 'player1';
  }
  const aliveP1 = (p1Board || []).some(t => t && t.hero && !t._dead);
  const aliveP2 = (p2Board || []).some(t => t && t.hero && !t._dead);
  const aliveP3 = (p3Board || []).some(t => t && t.hero && !t._dead);
  const aliveCount = (aliveP1 ? 1 : 0) + (aliveP2 ? 1 : 0) + (aliveP3 ? 1 : 0);
  if (aliveCount === 0) {
    // 1v1 simultaneous wipe: the player holding the priority arrow wins
    const hasP3 = (p3Board || []).some(t => t && t.hero);
    if (!hasP3 && (priorityPlayer === 'player1' || priorityPlayer === 'player2')) return priorityPlayer;
    return 'draw';
  }
  if (aliveCount === 1) return aliveP1 ? 'player1' : (aliveP2 ? 'player2' : 'player3');
  return null;
}

  // Auto-cast: tiles automatically enqueue casts when they have enough energy
  const autoCastFromBoard = (boardArr, boardName) => {
    (boardArr || []).forEach((tile, idx) => {
      if (!tile || !tile.hero) return;
      if (tile._dead) return; // dead heroes do not auto-cast
      // initialize per-tile remaining-casts tracker
      if (!tile._castsRemaining) {
        tile._castsRemaining = {
          front: tile.hero.spells && tile.hero.spells.front ? (tile.hero.spells.front.casts || 0) : 0,
          middle: tile.hero.spells && tile.hero.spells.middle ? (tile.hero.spells.middle.casts || 0) : 0,
          back: tile.hero.spells && tile.hero.spells.back ? (tile.hero.spells.back.casts || 0) : 0,
        };
      }

      const slot = slotForIndex(boardName, idx);
      const spec = tile.hero.spells && tile.hero.spells[slot];
      // Track the last energy value when we auto-cast for this tile so repeated
      // auto-cast passes do not re-enqueue identical casts unless the tile's
      // visible energy has increased since the last pass (e.g. gained from Frenzy).
      if (typeof tile._lastAutoCastEnergy === 'undefined') tile._lastAutoCastEnergy = Number.NEGATIVE_INFINITY;
      let basicQueued = false;
      // compute casts remaining for the current slot at start of this auto-cast pass
      // and total remaining across all slots. Basic attacks should only be
      // considered when the hero has no casts remaining across any slot.
      const slotRemainingAtStart = (tile._castsRemaining && Number(tile._castsRemaining[slot] || 0)) || 0;
      const totalCastsRemaining = (tile._castsRemaining ? (Number(tile._castsRemaining.front || 0) + Number(tile._castsRemaining.middle || 0) + Number(tile._castsRemaining.back || 0)) : 0);
      // prepare locals that we may reuse after enqueuing spec casts
      let cost = 0;
      let remaining = tile._castsRemaining ? Number(tile._castsRemaining[slot] || 0) : 0;
      let energy = tile.currentEnergy || 0;
      // energyCursorForPost represents leftover energy after reserving/enqueuing
      // any new casts for this slot. Use this when deciding whether to enqueue
      // a post-cast basic attack so we don't base it on the pre-enqueue snapshot.
      let energyCursorForPost = energy;
      // Diagnostic log to help trace basic-attack eligibility (report slot remaining)
      addLog && addLog(`Auto-cast check ${boardName}[${idx}] _castsRemaining=${JSON.stringify(tile._castsRemaining)} slotRemainingAtStart=${slotRemainingAtStart}`);
      if (spec && spec.id) {
        cost = Number(spec.cost || 0);
        // allow multiple casts in the same round while energy and remaining allow
        // but only enqueue if the tile's energy increased since the last auto-cast
        // pass. This prevents duplicate enqueues when auto-cast is re-run.
        if (!(Number(tile.currentEnergy || 0) > Number(tile._lastAutoCastEnergy || Number.NEGATIVE_INFINITY))) {
          addLog && addLog(`  > Skipping auto-enqueue for ${boardName}[${idx}] — no energy increase (now ${tile.currentEnergy}, last ${tile._lastAutoCastEnergy})`);
        } else {
          // Prepare queued list and compute how many new entries we should add.
          // If there are already queued entries for this exact spell+slot, update
          // the earliest existing entry's `queuedEnergy` to reflect a higher
          // visible energy snapshot instead of blindly pushing a new entry.
          tile.spellCasts = tile.spellCasts || [];
          const existingEntries = tile.spellCasts.filter(sc => sc && sc.spellId === spec.id && sc.slot === slot);
          // total cost already reserved by existing queued entries of this spell
          const existingReservedCost = (existingEntries.length || 0) * cost;
          // energy available for creating NEW queued entries beyond existing ones

          let energyAvailableForNew = Math.max(0, energy - existingReservedCost);
          energyCursorForPost = energyAvailableForNew;

          // If an existing queued entry exists, merge by bumping its queuedEnergy
          // to the higher snapshot (so it will order correctly) and ensure it has
          // a stable queuedId. This prevents creating duplicate queued entries
          // for the same spell when Frenzy/other effects increase energy mid-round.
          if (existingEntries.length > 0) {
            const firstExisting = existingEntries[0];
            const prevQE = (typeof firstExisting.queuedEnergy === 'number') ? firstExisting.queuedEnergy : 0;
            const newQE = Math.max(prevQE, energy);
            if (newQE !== prevQE) {
              firstExisting.queuedEnergy = newQE;
              addLog && addLog(`Auto-cast merge ${spec.id} for ${boardName}[${idx}] updating queuedEnergy ${prevQE} -> ${newQE}`);
            } else {
              addLog && addLog(`Auto-cast merge ${spec.id} for ${boardName}[${idx}] — existing queuedEnergy ${prevQE} unchanged`);
            }
            if (typeof firstExisting.queuedId === 'undefined' || firstExisting.queuedId === null) firstExisting.queuedId = ++_queuedCastCounter;
          }

          // How many additional casts can we enqueue beyond existing entries
          const alreadyQueuedCount = existingEntries.length;
          let toEnqueue = Math.max(0, remaining - alreadyQueuedCount);
          // Use an energy cursor derived from leftover energy after reserving existing entries
          let energyCursor = energyAvailableForNew;
          while (toEnqueue > 0 && energyCursor >= cost && cost >= 0) {
            const entry = { spellId: spec.id, queuedEnergy: energyCursor, slot };
            entry.queuedId = ++_queuedCastCounter;
            tile.spellCasts.push(entry);
            energyCursor = Math.max(0, energyCursor - cost);
            remaining = remaining - 1;
            toEnqueue = toEnqueue - 1;
            addLog && addLog(`Auto-cast ${spec.id} from ${boardName}[${idx}] (cost ${cost}, remainingAfterEnqueue ${remaining}, queuedEnergy ${Math.max(0, energyCursor + cost)})`);
          }
          // after enqueuing, energyCursor holds the leftover energy available
          energyCursorForPost = energyCursor;
          // record the snapshot energy so subsequent auto-cast passes won't re-enqueue
          tile._lastAutoCastEnergy = Number(tile.currentEnergy || 0);
        }
        // Do NOT modify tile.currentEnergy here; visual energy remains until cast resolves.
      }

      // If we had a spell slot and we consumed all casts for that slot during enqueuing,
      // allow a basic attack with any leftover energy (this supports e.g. 1-slot left + extra energy).
      try {
        if (spec && spec.id) {
          // Only enqueue a post-cast basic when THIS slot started with >0 casts
          // and we consumed them during this auto-enqueue pass (i.e. remaining <= 0).
          // This prevents re-adding a basic attack on subsequent passes when no
          // energy increase occurred.
          if (slotRemainingAtStart > 0 && remaining <= 0 && energyCursorForPost >= 1 && !basicQueued) {
            tile.spellCasts = tile.spellCasts || [];
            const alreadyBasic = tile.spellCasts.some(sc => sc && sc.spellId === 'basicAttack' && sc.slot === 'basic' && sc.queuedEnergy === energyCursorForPost);
            if (!alreadyBasic) {
              const be = { spellId: 'basicAttack', queuedEnergy: energyCursorForPost, queuedCost: energyCursorForPost, slot: 'basic' };
              be.queuedId = ++_queuedCastCounter;
              tile.spellCasts.push(be);
            }
            basicQueued = true;
            addLog && addLog(`Post-cast basicAttack from ${boardName}[${idx}] due to leftover energy ${energyCursorForPost} after exhausting slot ${slot}`);
          }
        }
      } catch (e) {}
      // If the slot has no spell OR casts are exhausted per configured eligibility rule,
      // allow a basic attack while energy permits.
      try {
        let energyForBasic = tile.currentEnergy || 0;
        const slotOutOfCasts = rowBasicAttackWhenSlotEmpty
          ? (slotRemainingAtStart <= 0)
          : (totalCastsRemaining <= 0);
        if ((!spec || !spec.id) || slotOutOfCasts) {
          if (slotOutOfCasts) {
            const scopeText = rowBasicAttackWhenSlotEmpty ? `active row (${slot})` : 'all rows';
            addLog && addLog(`  > ${boardName}[${idx}] no casts remaining in ${scopeText} — basic attack eligible`);
          }
          if (energyForBasic >= 1 && !basicQueued) {
              // basic attack consumes all current energy at resolution time; attach queuedCost
              tile.spellCasts = tile.spellCasts || [];
              const alreadyBasic = tile.spellCasts.some(sc => sc && sc.spellId === 'basicAttack' && sc.slot === 'basic' && sc.queuedEnergy === energyForBasic);
              if (!alreadyBasic) {
                const be = { spellId: 'basicAttack', queuedEnergy: energyForBasic, queuedCost: energyForBasic, slot: 'basic' };
                be.queuedId = ++_queuedCastCounter;
                tile.spellCasts.push(be);
              }
            basicQueued = true;
            addLog && addLog(`Auto-cast basicAttack from ${boardName}[${idx}] (queuedEnergy ${energyForBasic})`);
          } else {
            addLog && addLog(`  > ${boardName}[${idx}] basic attack eligible but insufficient energy (${energyForBasic})`);
          }
        } else {
          addLog && addLog(`  > ${boardName}[${idx}] has casts remaining, skipping basic attack`);
        }
      } catch (e) {}
      // If after auto-cast attempts this tile ended up with no queued casts but has energy,
      // enqueue a basic attack as a fallback. This ensures heroes who are out of casts
      // still perform a basic attack when they have energy.
      try {
        // Only enqueue fallback basic attack when configured cast-eligibility scope
        // is exhausted and nothing else was queued for this tile.
        const fallbackOutOfCasts = rowBasicAttackWhenSlotEmpty
          ? ((tile._castsRemaining ? Number(tile._castsRemaining[slot] || 0) : 0) <= 0)
          : ((tile._castsRemaining
              ? (Number(tile._castsRemaining.front || 0) + Number(tile._castsRemaining.middle || 0) + Number(tile._castsRemaining.back || 0))
              : 0) <= 0);
        if ((tile.spellCasts || []).length === 0 && fallbackOutOfCasts) {
          const eNow = tile.currentEnergy || 0;
          if (eNow >= 1 && !basicQueued) {
            tile.spellCasts = tile.spellCasts || [];
            const alreadyFb = tile.spellCasts.some(sc => sc && sc.spellId === 'basicAttack' && sc.slot === 'basic' && sc.queuedEnergy === eNow);
            if (!alreadyFb) {
              const fe = { spellId: 'basicAttack', queuedEnergy: eNow, queuedCost: eNow, slot: 'basic' };
              fe.queuedId = ++_queuedCastCounter;
              tile.spellCasts.push(fe);
            }
            addLog && addLog(`Fallback basicAttack enqueued for ${boardName}[${idx}] (queuedEnergy ${eNow})`);
          }
        }
      } catch (e) {}
    });
  };

  // Auto-cast only on main boards. Reserve slots should not auto-cast.
  autoCastFromBoard(cP1, 'p1Board');
  autoCastFromBoard(cP2, 'p2Board');
  if (isFfa3) autoCastFromBoard(cP3, 'p3Board');

  // Collect casts initially
  let pendingCasts = collectSpellCasts(cP1, cP2, cP3, cR1, cR2, cR3);
  if (pendingCasts.length > 0) addLog && addLog(`Found ${pendingCasts.length} pending cast(s)`);

  // We will process casts in a dynamic loop. After each cast is resolved we
  // re-run auto-cast collection to allow tiles that gained energy mid-round
  // (e.g. from Frenzy) to enqueue casts and act during the same round.
  const processedQueuedIds = new Set();
  const MAX_CAST_RESOLUTIONS_PER_ROUND = 1200;
  let castResolutions = 0;
  while (pendingCasts.length > 0) {
    clearCastUid();
    keepAllMapEffects();
    castResolutions += 1;
    if (castResolutions > MAX_CAST_RESOLUTIONS_PER_ROUND) {
      addLog && addLog(`Cast resolution safety cap reached (${MAX_CAST_RESOLUTIONS_PER_ROUND}) - ending round early to prevent hang.`);
      break;
    }
    // Order pending casts and pick the next one to resolve
    const priorityBeforeCast = priorityPlayer;
    const go = getCastOrder(pendingCasts, cP1, cP2, cP3, priorityPlayer, addLog);
    const ordered = go.ordered;
    // A tie win only hands priority over if this cast really happens: it is
    // applied below, after the dead-caster and not-enough-Energy checks.
    const priorityIfCast = go.priorityPlayer;
    const castOrderWhy = go.head ? { ...go.head, priorityBefore: priorityBeforeCast, priorityAfter: priorityIfCast } : null;
    if (!ordered || ordered.length === 0) break;
    const cast = ordered[0];
    // recentDamageEvents collects deferred damage applied during this cast
    // so we can attribute kills to their sources (used for passives like Bounty)
    let recentDamageEvents = [];
    const src = cast.caster;
    const casterHero = src && src.tile && src.tile.hero ? src.tile.hero : null;
    const baseBoards = { p1Board: cP1, p2Board: cP2, p3Board: cP3, p1Reserve: cR1, p2Reserve: cR2, p3Reserve: cR3 };
    const isDamageSpec = (spec) => {
      const t = spec && spec.formula && spec.formula.type;
      return t === 'attackPower' || t === 'damage' || t === 'roll';
    };
    let bonusSpellPowerForCast = 0;
    if (roundNumber === 1 && casterHero && casterHero._towerEarlySpark) {
      bonusSpellPowerForCast = Number(casterHero._towerEarlySpark || 0);
    }
    const consumeArcaneExchangeBonus = (spec) => {
      if (src && src.tile && src.tile._towerArcaneExchangeReady && isDamageSpec(spec)) {
        src.tile._towerArcaneExchangeReady = false;
        return 2;
      }
      return 0;
    };
    const getBonusOptions = (spec, spellIdForSpec) => {
      let bonusDamage = 0;
      let bonusSpellPower = bonusSpellPowerForCast;
      const isColumnSpell = !!(spec && Array.isArray(spec.targets) && spec.targets.some(t => t && t.type === 'column'));
      if (casterHero && casterHero._towerFocusedColumn && isColumnSpell) {
        bonusSpellPower += 2;
      }
        if (casterHero && spec && spec.formula && spec.formula.type === 'attackPower' && spellIdForSpec !== 'basicAttack') {
        bonusDamage += Number(casterHero._towerAttackPowerBonus || 0);
      }
      if (casterHero && casterHero._towerKeenStrike && spellIdForSpec === 'basicAttack') {
        bonusDamage += Number(casterHero._towerKeenStrike || 1);
      }
      if (casterHero && Number(casterHero._towerBasicAttackPerEnergy || 0) > 0 && spellIdForSpec === 'basicAttack') {
        const energySpent = Math.max(0, Number((cast && cast.payload && cast.payload.queuedCost) || (cast && cast.payload && cast.payload.queuedEnergy) || 0));
        bonusDamage += Math.round(energySpent * Number(casterHero._towerBasicAttackPerEnergy || 0));
      }
      bonusDamage += consumeArcaneExchangeBonus(spec);
      if (casterHero && casterHero._towerLastStand && isDamageSpec(spec)) {
        try {
          const baseHealth = Number((casterHero && casterHero.health) || 0);
          const curHealth = Number((src && src.tile && typeof src.tile.currentHealth === 'number') ? src.tile.currentHealth : baseHealth);
          if (baseHealth > 0 && curHealth / baseHealth < 0.4) {
            bonusSpellPower += 8;
          }
        } catch (e) {}
      }
      return { bonusSpellPower, bonusDamage };
    };
    newAwakenCastToken();
    addLog && addLog(`Resolving cast from ${src.boardName}[${src.index}] payload=${JSON.stringify(cast.payload)}`);

    // If the caster is dead at resolution time skip the cast entirely.
    // Casts are collected at the start of the round, but should not execute
    // if the caster was killed earlier in the same round.
    try {
      if (!src || !src.tile || !src.tile.hero || src.tile._dead || (typeof src.tile.currentHealth === 'number' && src.tile.currentHealth <= 0)) {
        addLog && addLog(`  > Skipping cast from ${src && src.boardName ? src.boardName : 'unknown'}[${src && typeof src.index === 'number' ? src.index : '?'}] — caster is dead`);
        // Remove this cast from pending list and from the caster's queued list
        try { if (cast && cast.payload && typeof cast.payload.queuedId !== 'undefined' && src && src.tile && Array.isArray(src.tile.spellCasts)) { src.tile.spellCasts = src.tile.spellCasts.filter(sc => sc && sc.queuedId !== cast.payload.queuedId); } } catch(e){}
        pendingCasts = pendingCasts.filter(pc => !(pc.payload && typeof pc.payload.queuedId !== 'undefined' && pc.payload.queuedId === (cast.payload && cast.payload.queuedId)));
        continue;
      }
    } catch (e) {}

    // If payload references a spell id, resolve it to a spec; otherwise support inline spec objects
    let runtimePayload = cast.payload;
    if (cast.payload && cast.payload.spellId) {
      const spell = getSpellById(cast.payload.spellId);
      if (spell && spell.spec) {
        // Special case: ensure Cone of Cold targets front+middle rows (frontTwoRows) to match visual mapping
        if (spell.id === 'coneOfCold') {
          const modifiedSpec = { ...spell.spec, targets: [{ type: 'frontTwoRows', side: 'enemy' }] };
          const bonusOptions = getBonusOptions(modifiedSpec, spell.id);
          runtimePayload = buildPayloadFromSpec(modifiedSpec, src, baseBoards, null, bonusOptions);
          runtimePayload._bonusOptions = bonusOptions;
        } else if (spell.id === 'copyCat') {
          // Special-case: perform the last spell cast by an enemy Hero, as though `src` is the caster.
          // We only do this if there is a previous cast and it was performed by the opposing side.
          try {
            const casterBoard = src && src.boardName && String(src.boardName).startsWith('p1') ? 'p1' : (src && src.boardName && String(src.boardName).startsWith('p2') ? 'p2' : 'p3');
            const enemyBoards = casterBoard === 'p1' ? ['p2', 'p3'] : (casterBoard === 'p2' ? ['p1', 'p3'] : ['p1', 'p2']);
            const lastEnemyCastAction = enemyBoards.map(b => lastCastBySide[b]).filter(Boolean).slice(-1)[0] || null;
            if (lastEnemyCastAction && lastEnemyCastAction.type === 'cast' && lastEnemyCastAction.spellId) {
              const copied = getSpellById(lastEnemyCastAction.spellId);
                if (copied && copied.spec) {
                  const bonusOptions = getBonusOptions(copied.spec, copied.id);
                  runtimePayload = buildPayloadFromSpec(copied.spec, src, baseBoards, null, bonusOptions);
                  runtimePayload._bonusOptions = bonusOptions;
                  runtimePayload._copiedFrom = lastEnemyCastAction.caster || null;
                  runtimePayload._copiedSpellId = copied.id;
                  addLog && addLog(`  > CopyCat: ${src.boardName}[${src.index}] will attempt to perform ${String(lastEnemyCastAction.spellId || '')}`);
                } else {
                  // Nothing to copy — fallback to a no-op payload
                  const bonusOptions = getBonusOptions({ targets: [] }, null);
                  runtimePayload = buildPayloadFromSpec({ targets: [] }, src, baseBoards, null, bonusOptions);
                  runtimePayload._bonusOptions = bonusOptions;
                }
            } else {
              const bonusOptions = getBonusOptions({ targets: [] }, null);
              runtimePayload = buildPayloadFromSpec({ targets: [] }, src, baseBoards, null, bonusOptions);
              runtimePayload._bonusOptions = bonusOptions;
            }
          } catch (e) {
            const bonusOptions = getBonusOptions({ targets: [] }, null);
            runtimePayload = buildPayloadFromSpec({ targets: [] }, src, baseBoards, null, bonusOptions);
            runtimePayload._bonusOptions = bonusOptions;
          }
        } else {
          const bonusOptions = getBonusOptions(spell.spec, spell.id);
          runtimePayload = buildPayloadFromSpec(spell.spec, src, baseBoards, null, bonusOptions);
          runtimePayload._bonusOptions = bonusOptions;
        }
        runtimePayload.source = `${src.boardName}[${src.index}]`;
      }
    } else if (cast.payload && (cast.payload.spec || cast.payload.rawTargets || cast.payload.targets == null)) {
      // allow either payload.spec or payload (if it's already a spec object)
      const spec = cast.payload.spec || cast.payload;
      const bonusOptions = getBonusOptions(spec, null);
      runtimePayload = buildPayloadFromSpec(spec, src, baseBoards, null, bonusOptions);
      runtimePayload._bonusOptions = bonusOptions;
      runtimePayload.source = `${src.boardName}[${src.index}]`;
    }

    if (runtimePayload && typeof runtimePayload.animationMs === 'number') {
      runtimePayload.animationMs = scaleDelay(runtimePayload.animationMs);
    }

    // Debug: log runtime payload for Ice Mage casts
    try {
      const casterId = src && src.tile && src.tile.hero && src.tile.hero.id;
      const spellId = (cast && cast.payload && cast.payload.spellId) || (runtimePayload && runtimePayload.spellId) || null;
      if (casterId === 'iceMageID') {
        const rawTargets = runtimePayload && runtimePayload.rawTargets ? runtimePayload.rawTargets : null;
        const enemyBoard = (src && src.boardName && src.boardName.startsWith('p1')) ? cP2 : cP1;
        const occupiedIndices = [];
        for (let i = 0; i < (enemyBoard || []).length; i++) {
          const s = enemyBoard[i];
          if (s && s.hero && !s._dead && !(typeof s.currentHealth === 'number' && s.currentHealth <= 0)) occupiedIndices.push(i);
        }
        addLog && addLog(`[CastDebug] CASTER ${casterId} at ${src.boardName}[${src.index}] spell=${spellId} rawTargets=${JSON.stringify(rawTargets)} runtimeTargets=${JSON.stringify(runtimePayload.targets || [])} perTargetPayloads=${JSON.stringify(runtimePayload.perTargetPayloads || [])} enemyOccupiedIndices=${JSON.stringify(occupiedIndices)}`);
        // debug output removed
      }
    } catch (e) {}

    const spellId = (cast && cast.payload && cast.payload.spellId) || (runtimePayload && runtimePayload.spellId) || null;
    const spellDef = spellId ? getSpellById(spellId) || {} : {};

    // Resolve spell cost before applying payloads so we can enforce energy requirements.
    let resolvedSpellCost = 0;
    const isTowerBonusCast = !!(cast && cast.payload && cast.payload._towerBonusCast);
    try {
      // prefer an explicit queuedCost attached at enqueue time (used by basicAttack to spend all energy)
      if (cast.payload && typeof cast.payload.queuedCost === 'number') {
        resolvedSpellCost = Number(cast.payload.queuedCost) || 0;
      } else {
        // Prefer hero slot-specific cost when available (cast.payload.slot or infer by spellId)
        try {
          const slotKey = (cast.payload && cast.payload.slot) || null;
          if (slotKey && src && src.tile && src.tile.hero && src.tile.hero.spells && src.tile.hero.spells[slotKey] && typeof src.tile.hero.spells[slotKey].cost !== 'undefined') {
            resolvedSpellCost = Number(src.tile.hero.spells[slotKey].cost) || 0;
          } else if (cast.payload && cast.payload.spellId && src && src.tile && src.tile.hero && src.tile.hero.spells) {
            const sid = cast.payload.spellId;
            const hs = src.tile.hero.spells;
            if (hs.front && hs.front.id === sid && typeof hs.front.cost !== 'undefined') resolvedSpellCost = Number(hs.front.cost) || 0;
            else if (hs.middle && hs.middle.id === sid && typeof hs.middle.cost !== 'undefined') resolvedSpellCost = Number(hs.middle.cost) || 0;
            else if (hs.back && hs.back.id === sid && typeof hs.back.cost !== 'undefined') resolvedSpellCost = Number(hs.back.cost) || 0;
            else {
              // No hero-slot cost found; prefer runtime payload cost if present, otherwise default to 0.
              if (runtimePayload && typeof runtimePayload.cost === 'number') {
                resolvedSpellCost = Number(runtimePayload.cost) || 0;
              } else {
                resolvedSpellCost = 0;
              }
            }
          }
        } catch (e) {
          // Error retrieving costs; default to 0 to enforce hero-slot-only cost policy.
          resolvedSpellCost = 0;
        }
      }
    } catch (e) {
      resolvedSpellCost = 0;
    }

    if (isTowerBonusCast) {
      resolvedSpellCost = 0;
    }

    // Focused Column: reduce energy cost for column spells by 1 (min 1)
    try {
      if (src && src.tile && src.tile.hero && src.tile.hero._towerFocusedColumn) {
        const specForCost = (runtimePayload && runtimePayload._spec) || (spellDef && spellDef.spec) || null;
        const isColumnSpell = !!(specForCost && Array.isArray(specForCost.targets) && specForCost.targets.some(t => t && t.type === 'column'));
        if (isColumnSpell && resolvedSpellCost > 1) {
          resolvedSpellCost = Math.max(1, resolvedSpellCost - 1);
        }
      }
    } catch (e) {}

    // If the caster does not have enough energy for the final resolved cost, skip this cast.
    try {
      const currentEnergy = (src && src.tile && src.tile.currentEnergy != null)
        ? Number(src.tile.currentEnergy)
        : Number((src && src.tile && src.tile.hero && src.tile.hero.energy) || 0);
      if (resolvedSpellCost > 0 && currentEnergy < resolvedSpellCost) {
        addLog && addLog(`  > Skipping cast from ${src && src.boardName ? src.boardName : 'unknown'}[${src && typeof src.index === 'number' ? src.index : '?'}] — insufficient energy (${currentEnergy} < ${resolvedSpellCost})`);
        try { if (cast && cast.payload && typeof cast.payload.queuedId !== 'undefined' && src && src.tile && Array.isArray(src.tile.spellCasts)) { src.tile.spellCasts = src.tile.spellCasts.filter(sc => sc && sc.queuedId !== cast.payload.queuedId); } } catch(e){}
        pendingCasts = pendingCasts.filter(pc => !(pc.payload && typeof pc.payload.queuedId !== 'undefined' && pc.payload.queuedId === (cast.payload && cast.payload.queuedId)));
        continue;
      }
    } catch (e) {}

    // The cast goes ahead: now a tie it won passes priority to the other side.
    priorityPlayer = priorityIfCast;
    const castUid = `${roundNumber}.${++castUidSeq}`;
    castNotes = [];
    try { if (src && src.tile) { src.tile._castUid = castUid; activeCastTile = src.tile; } } catch (e) {}

    // Spend energy before resolving the spell so targeting/priority checks use post-spend energy.
    try {
      if (resolvedSpellCost > 0 && src && src.tile && typeof src.tile.currentEnergy === 'number') {
        src.tile.currentEnergy = Math.max(0, src.tile.currentEnergy - resolvedSpellCost);
        addLog && addLog(`  > ${src.boardName}[${src.index}] spent ${resolvedSpellCost} energy (now ${src.tile.currentEnergy})`);
        try { src.tile._lastAutoCastEnergy = Number(src.tile.currentEnergy || 0); } catch (e) {}
      }
    } catch (e) {}

    // IMPORTANT: buildPayloadFromSpec resolves targets immediately, so rebuild now
    // after spending energy to ensure descriptors like highestEnergy use post-spend state.
    try {
      if (runtimePayload && runtimePayload._spec) {
        const preservedCopiedFrom = runtimePayload._copiedFrom;
        const preservedCopiedSpellId = runtimePayload._copiedSpellId;
        const preservedSpellId = runtimePayload.spellId;
        const bonusOptions = (runtimePayload && runtimePayload._bonusOptions) ? runtimePayload._bonusOptions : {};
        runtimePayload = buildPayloadFromSpec(runtimePayload._spec, src, baseBoards, null, bonusOptions);
        runtimePayload._bonusOptions = bonusOptions;
        runtimePayload.source = `${src.boardName}[${src.index}]`;
        if (preservedSpellId) runtimePayload.spellId = preservedSpellId;
        if (preservedCopiedFrom) runtimePayload._copiedFrom = preservedCopiedFrom;
        if (preservedCopiedSpellId) runtimePayload._copiedSpellId = preservedCopiedSpellId;
      }
    } catch (e) {}

    // Emit a pre-cast visual step so UI can show a glow/charging animation.
    try {
      if (typeof onStep === 'function') {
        const preCastSpellId = cast.payload && cast.payload.spellId ? cast.payload.spellId : null;
        const preCastSpellDef = preCastSpellId ? getSpellById(preCastSpellId) : null;
        const pre = {
          type: 'preCast',
          caster: { boardName: src.boardName, index: src.index },
          spellId: preCastSpellId,
          animation: preCastSpellDef && preCastSpellDef.preCastAnimation ? preCastSpellDef.preCastAnimation : null,
          animationPlacement: preCastSpellDef && preCastSpellDef.preCastAnimationPlacement ? preCastSpellDef.preCastAnimationPlacement : null,
          animationMs: preCastSpellDef && typeof preCastSpellDef.preCastAnimationMs === 'number' ? Number(preCastSpellDef.preCastAnimationMs) : null
        };
        try { onStep({ p1Board: cloneArr(cP1), p2Board: cloneArr(cP2), p3Board: cloneArr(cP3), p1Reserve: cloneArr(cR1), p2Reserve: cloneArr(cR2), p3Reserve: cloneArr(cR3), priorityPlayer, lastAction: pre }); } catch (e) {}
      }
    } catch (e) {}

    const castSpellId = (cast && cast.payload && cast.payload.spellId) || (runtimePayload && runtimePayload.spellId) || null;
    try {
      if (castSpellId && castSpellId !== 'basicAttack') {
        triggerAllyCastEnergyPassives(src, castSpellId, cP1, cP2, cP3, addLog);
      }
    } catch (e) {}

    // If runtimePayload has rawTargets or targets descriptors, resolve to concrete tokens
    const rawDescs = runtimePayload && runtimePayload.rawTargets ? runtimePayload.rawTargets : [];
    const tdescs = (isFfa3 && rawDescs && rawDescs.length > 0)
      ? rawDescs
      : (runtimePayload && runtimePayload.targets ? runtimePayload.targets : rawDescs);
    // Check if targets are already concrete tokens (have 'board' field) or descriptors (have 'type' field)
    const tdescsArray = Array.isArray(tdescs) ? tdescs : [tdescs];
    const needsResolution = tdescsArray.length > 0 && tdescsArray.some(t => t && t.type && !t.board);
    const casterSide = src && src.boardName && String(src.boardName).startsWith('p1') ? 'p1' : (src && src.boardName && String(src.boardName).startsWith('p2') ? 'p2' : 'p3');
    const isEnemyDesc = (d) => d && (d.side || 'enemy') === 'enemy' && d.type !== 'self';
    let targetTokens = needsResolution
      ? (() => {
          if (!isFfa3) {
            return resolveTargets(tdescs, src, { p1Board: cP1, p2Board: cP2, p3Board: cP3, p1Reserve: cR1, p2Reserve: cR2, p3Reserve: cR3 });
          }

          const specForFfa = (runtimePayload && runtimePayload._spec) || (spellDef && spellDef.spec) || null;
          if (!specForFfa) {
            return resolveTargets(tdescs, src, { p1Board: cP1, p2Board: cP2, p3Board: cP3, p1Reserve: cR1, p2Reserve: cR2, p3Reserve: cR3 });
          }

          const enemyDescs = tdescsArray
            .map((d, idx) => ({ desc: d, idx }))
            .filter(d => isEnemyDesc(d.desc));
          const nonEnemyDescs = tdescsArray
            .map((d, idx) => ({ desc: d, idx }))
            .filter(d => !isEnemyDesc(d.desc));
          const enemySides = getAliveSidesMain(cP1, cP2, cP3).filter(s => s !== casterSide);

          const combinedTargets = [];
          const combinedPerTarget = [];
          const combinedDescriptorIndices = [];
          const basePerTargetExtras = Array.isArray(specForFfa.perTargetExtras)
            ? specForFfa.perTargetExtras
            : (Array.isArray(specForFfa.perTargetPayloadExtras) ? specForFfa.perTargetPayloadExtras : []);
          const mapPerTargetExtras = (descs) => (
            basePerTargetExtras.length > 0
              ? descs.map(d => basePerTargetExtras[d.idx] || null)
              : null
          );

          const appendPayload = (payload, descriptorIndexMap) => {
            if (!payload || !Array.isArray(payload.targets)) return;
            const perTargets = Array.isArray(payload.perTargetPayloads) ? payload.perTargetPayloads : [];
            const perDescriptor = Array.isArray(payload._descriptorIndexForTarget) ? payload._descriptorIndexForTarget : [];
            for (let i = 0; i < payload.targets.length; i++) {
              const target = payload.targets[i];
              if (!target) continue;
              combinedTargets.push(target);
              combinedPerTarget.push(perTargets[i] || null);
              const localDescIdx = perDescriptor[i];
              const mapped = (typeof localDescIdx === 'number' && descriptorIndexMap[localDescIdx] != null)
                ? descriptorIndexMap[localDescIdx]
                : descriptorIndexMap[0];
              combinedDescriptorIndices.push(typeof mapped === 'number' ? mapped : localDescIdx);
            }
          };

          const bonusOptions = (runtimePayload && runtimePayload._bonusOptions) ? runtimePayload._bonusOptions : {};

          if (nonEnemyDescs.length > 0) {
            const mappedExtras = mapPerTargetExtras(nonEnemyDescs);
            const nonEnemySpec = {
              ...specForFfa,
              targets: nonEnemyDescs.map(d => d.desc),
              perTargetExtras: mappedExtras || [],
              perTargetPayloadExtras: mappedExtras || []
            };
            const nonEnemyPayload = buildPayloadFromSpec(nonEnemySpec, src, { p1Board: cP1, p2Board: cP2, p3Board: cP3, p1Reserve: cR1, p2Reserve: cR2, p3Reserve: cR3 }, null, { ...bonusOptions, forceAllySide: casterSide });
            appendPayload(nonEnemyPayload, nonEnemyDescs.map(d => d.idx));
          }

          if (enemyDescs.length > 0) {
            const mappedExtras = mapPerTargetExtras(enemyDescs);
            const postForEnemySpec = (() => {
              const basePost = specForFfa.post || null;
              const hasExplicitNonEnemyTarget = nonEnemyDescs.length > 0;
              const secondaryHeal = basePost && basePost.secondaryHeal ? basePost.secondaryHeal : null;
              const secondaryTargetsSelf = secondaryHeal && String(secondaryHeal.target || '').toLowerCase() === 'self';
              if (!hasExplicitNonEnemyTarget || !secondaryTargetsSelf) return basePost;
              return {
                ...basePost,
                secondaryHeal: null
              };
            })();
            const enemySpec = {
              ...specForFfa,
              targets: enemyDescs.map(d => d.desc),
              post: postForEnemySpec,
              perTargetExtras: mappedExtras || [],
              perTargetPayloadExtras: mappedExtras || []
            };
            enemySides.forEach((side) => {
              const enemyPayload = buildPayloadFromSpec(enemySpec, src, { p1Board: cP1, p2Board: cP2, p3Board: cP3, p1Reserve: cR1, p2Reserve: cR2, p3Reserve: cR3 }, null, { ...bonusOptions, forceEnemySide: side });
              appendPayload(enemyPayload, enemyDescs.map(d => d.idx));
            });
          }

          if (combinedPerTarget.length > 0) runtimePayload.perTargetPayloads = combinedPerTarget;
          if (combinedDescriptorIndices.length > 0) runtimePayload._descriptorIndexForTarget = combinedDescriptorIndices;
          return combinedTargets;
        })()
      : tdescsArray;

    // Defend interception rules:
    // - projectile hitting a Defend target nullifies the entire spell
    // - projectilePlus1: primary (first) hit on Defend nullifies entire spell; secondary Defend hit nullifies only that secondary target
    // - column: Defend blocks rows at/behind the defender in that column (front=>all, middle=>middle+back, back=>back only)
    try {
      const hasDefend = (tile) => {
        const effects = Array.isArray(tile && tile.effects) ? tile.effects : [];
        const passives = Array.isArray(tile && tile._passives) ? tile._passives : (tile && tile.hero && Array.isArray(tile.hero.passives) ? tile.hero.passives : []);
        return [...effects, ...passives].some(e => e && (e.blocksProjectileAndColumn || e.name === 'Defend'));
      };

      const defendTargetDescriptors = (() => {
        if (runtimePayload && Array.isArray(runtimePayload.rawTargets) && runtimePayload.rawTargets.length > 0) {
          return runtimePayload.rawTargets;
        }
        if (runtimePayload && runtimePayload._spec && Array.isArray(runtimePayload._spec.targets) && runtimePayload._spec.targets.length > 0) {
          return runtimePayload._spec.targets;
        }
        return tdescsArray;
      })();

      const descriptorIndexForTarget = (() => {
        if (runtimePayload && Array.isArray(runtimePayload._descriptorIndexForTarget) && runtimePayload._descriptorIndexForTarget.length === targetTokens.length) {
          return runtimePayload._descriptorIndexForTarget.slice();
        }
        if (Array.isArray(defendTargetDescriptors) && defendTargetDescriptors.length <= 1) {
          return targetTokens.map(() => 0);
        }
        return targetTokens.map(() => 0);
      })();

      const groupedByDescriptor = new Map();
      descriptorIndexForTarget.forEach((di, i) => {
        const key = Number.isFinite(Number(di)) ? Number(di) : 0;
        if (!groupedByDescriptor.has(key)) groupedByDescriptor.set(key, []);
        groupedByDescriptor.get(key).push(i);
      });

      const blockedTokenIndexes = new Set();
      let nullifyEntireSpell = false;

      groupedByDescriptor.forEach((globalIndexes, descriptorIndex) => {
        const desc = (Array.isArray(defendTargetDescriptors) && defendTargetDescriptors[descriptorIndex]) ? defendTargetDescriptors[descriptorIndex] : null;
        const type = desc && desc.type;
        if (!type) return;

        const defendedInDescriptor = [];
        globalIndexes.forEach((globalIdx, localIdx) => {
          const token = targetTokens[globalIdx];
          if (!token) return;
          const tref = findTileInBoards(token, cP1, cP2, cP3, cR1, cR2, cR3);
          if (tref && tref.tile && hasDefend(tref.tile)) {
            defendedInDescriptor.push({ globalIdx, localIdx, tref });
          }
        });

        if (defendedInDescriptor.length === 0) return;

        if (type === 'projectile') {
          if (groupedByDescriptor.size > 1) {
            defendedInDescriptor.forEach(d => blockedTokenIndexes.add(d.globalIdx));
          } else {
            nullifyEntireSpell = true;
          }
          return;
        }

        if (type === 'projectilePlus1') {
          const primaryWasDefended = defendedInDescriptor.some(d => (d.localIdx % 2) === 0);
          if (primaryWasDefended) {
            nullifyEntireSpell = true;
            return;
          }
          defendedInDescriptor.forEach(d => blockedTokenIndexes.add(d.globalIdx));
          return;
        }

        if (type === 'column') {
          const minProtectedRow = defendedInDescriptor.reduce((minRow, d) => {
            const row = indexToRow(d.tref.index, d.tref.boardName === 'p1Board' ? 'p1' : (d.tref.boardName === 'p2Board' ? 'p2' : 'p3'));
            return Math.min(minRow, row);
          }, 99);
          globalIndexes.forEach(globalIdx => {
            const token = targetTokens[globalIdx];
            if (!token) return;
            const row = indexToRow(token.index, token.board);
            if (row >= minProtectedRow) blockedTokenIndexes.add(globalIdx);
          });
        }
      });

      if (nullifyEntireSpell) {
        for (let i = 0; i < targetTokens.length; i++) blockedTokenIndexes.add(i);
      }

      if (blockedTokenIndexes.size > 0) {
        const targetTokens0 = targetTokens;
        targetTokens = targetTokens.filter((_, idx) => !blockedTokenIndexes.has(idx));
        if (runtimePayload && Array.isArray(runtimePayload.perTargetPayloads)) {
          runtimePayload.perTargetPayloads = runtimePayload.perTargetPayloads.filter((_, idx) => !blockedTokenIndexes.has(idx));
        }
        runtimePayload._descriptorIndexForTarget = descriptorIndexForTarget.filter((_, idx) => !blockedTokenIndexes.has(idx));
        const gone = targetTokens0.filter((_, idx) => blockedTokenIndexes.has(idx)).map(tok => findTileInBoards(tok, cP1, cP2, cP3, cR1, cR2, cR3)).filter(r => r && r.tile && r.tile.hero);
        gone.filter(r => hasDefend(r.tile)).forEach(r => castNotes.push({ k: 'blocked', who: heroCredit(r), by: 'Defend' }));
        const behind = gone.filter(r => !hasDefend(r.tile)).map(heroCredit).filter(Boolean);
        if (behind.length) castNotes.push({ k: 'behind', whos: behind });
        addLog && addLog(`  > Defend nullified ${blockedTokenIndexes.size} target(s) for this cast.`);
      }
    } catch (e) {}

    // Optional post hook: apply an effect to the caster (self) as part of the spell's post processing.
    // Spell specs may set `post.applyEffectToSelf.effects` to an array of effect names or objects.
    const pendingEffects = [];
    const pendingEffectRemovals = [];
    try {
      if (runtimePayload.post && runtimePayload.post.applyEffectToSelf && src && src.tile) {
        const arr = runtimePayload.post.applyEffectToSelf.effects || [];
        const toApply = arr.map(e => (typeof e === 'string' ? EFFECTS[e] : e)).filter(Boolean);
        if (toApply.length > 0) {
          addLog && addLog(`  > Queued post-cast self-effects to ${src.boardName}[${src.index}]`);
          pendingEffects.push({ target: src, effects: toApply, applier: src });
        }
      }
    } catch (e) {}
    const actionResults = [];
    const pendingCastChanges = [];
    const corpsesBeforeCast = snapshotCorpsesForSwap([cP1, cP2, cP3]);
    let conditionalSecondaryQueued = false;
    let deferredConditionalSecondarySpec = null;
    let deferredConditionalSecondaryShouldQueue = false;
    const severanceTriggeredTargetsThisCast = new Set();
    const isEnemyRef = (fromRef, toRef) => {
      const fromSide = String(fromRef && fromRef.boardName || '').startsWith('p1')
        ? 'p1'
        : (String(fromRef && fromRef.boardName || '').startsWith('p2') ? 'p2' : 'p3');
      const toSide = String(toRef && toRef.boardName || '').startsWith('p1')
        ? 'p1'
        : (String(toRef && toRef.boardName || '').startsWith('p2') ? 'p2' : 'p3');
      return fromSide !== toSide;
    };
    const triggerSeveranceOnRemoval = (targetRef, removedEffectName = '', removedEffectKind = '') => {
      try {
        if (!src || !src.tile || !src.tile.hero || !targetRef || !targetRef.tile) return;
        const targetKey = `${targetRef.boardName}[${targetRef.index}]`;
        if (severanceTriggeredTargetsThisCast.has(targetKey)) return;
        const sev = src.tile.hero._towerSeverance;
        if (!sev || String(removedEffectKind || '').toLowerCase() !== 'debuff') return;
        const healAmount = Math.max(0, Number(sev.healAmount || 0));
        if (healAmount <= 0) return;
        pendingCastChanges.push({ boardName: targetRef.boardName, index: targetRef.index, deltaHealth: healAmount, amount: healAmount, phase: 'secondary' });
        severanceTriggeredTargetsThisCast.add(targetKey);
        addLog && addLog(`  > Severance triggered by removing ${removedEffectName || 'a debuff'}: healed ${targetRef.boardName}[${targetRef.index}] for ${healAmount}`);
      } catch (e) {}
    };
    const processPendingEffectRemovals = () => {
      if (!Array.isArray(pendingEffectRemovals) || pendingEffectRemovals.length === 0) return;
      pendingEffectRemovals.forEach(rem => {
        try {
          if (!rem || !rem.target || !rem.target.tile) return;
          const tile = rem.target.tile;
          let removedEffect = false;
          tile.effects = Array.isArray(tile.effects) ? tile.effects : [];
          if (rem.type === 'removeDebuffs') {
            const removedDebuff = tile.effects.some(e => e && e.kind === 'debuff' && !e._hidden);
            tile.effects = tile.effects.filter(e => !(e && e.kind === 'debuff' && !e._hidden));
            if (removedDebuff) {
              removedEffect = true;
              triggerSeveranceOnRemoval(rem.target, rem.effectName || 'debuff', 'debuff');
            }
          } else if (rem.type === 'removeTopDebuff') {
            const idx = (() => {
              for (let i = tile.effects.length - 1; i >= 0; i--) {
                const ef = tile.effects[i];
                if (ef && ef.kind === 'debuff' && !ef._hidden && (!rem.effectName || ef.name === rem.effectName)) return i;
              }
              return -1;
            })();
            if (idx !== -1) {
              const removed = tile.effects[idx];
              tile.effects.splice(idx, 1);
              removedEffect = true;
              triggerSeveranceOnRemoval(rem.target, removed && removed.name || rem.effectName || 'debuff', removed && removed.kind || 'debuff');
            }
          } else if (rem.type === 'removeTopEffectByName') {
            const idx = (() => {
              for (let i = tile.effects.length - 1; i >= 0; i--) {
                const ef = tile.effects[i];
                if (ef && (!rem.effectName || ef.name === rem.effectName)) return i;
              }
              return -1;
            })();
            if (idx !== -1) {
              const removed = tile.effects[idx];
              tile.effects.splice(idx, 1);
              removedEffect = true;
              triggerSeveranceOnRemoval(rem.target, removed && removed.name || rem.effectName || 'effect', removed && removed.kind || '');
            }
          } else if (rem.type === 'removeTopPositiveEffect') {
            const idx = (() => {
              for (let i = tile.effects.length - 1; i >= 0; i--) {
                const ef = tile.effects[i];
                if (ef && ef.kind === 'buff' && !ef._hidden && (!rem.effectName || ef.name === rem.effectName)) return i;
              }
              return -1;
            })();
            if (idx !== -1) {
              const removed = tile.effects[idx];
              tile.effects.splice(idx, 1);
              removedEffect = true;
              triggerSeveranceOnRemoval(rem.target, removed && removed.name || rem.effectName || 'buff', removed && removed.kind || 'buff');
            }
          }
          if (removedEffect) {
            try { recomputeModifiers(tile); } catch (e) {}
          }
        } catch (e) {}
      });
      pendingEffectRemovals.length = 0;
    };
    const getAfflictionToll = () => {
      try {
        if (!src || !src.tile || !src.tile.hero) return null;
        if (src.tile.hero._towerAfflictionToll) return src.tile.hero._towerAfflictionToll;
        const legacyCinder = src.tile.hero._towerCinderTax;
        const legacyHemorrhage = src.tile.hero._towerHemorrhageTax;
        if (!legacyCinder && !legacyHemorrhage) return null;
        return {
          energyDrain: Math.max(Number(legacyCinder?.energyDrain || 0), Number(legacyHemorrhage?.energyDrain || 0)),
          bonusDamage: Math.max(Number(legacyCinder?.bonusDamage || 0), Number(legacyHemorrhage?.bonusDamage || 0))
        };
      } catch (e) {}
      return null;
    };
    const triggerAfflictionTollOnApplied = (effectName, targetRef, phase = 'primary') => {
      try {
        if (!src || !src.tile || !src.tile.hero || !targetRef || !targetRef.tile) return;
        const afflictionToll = getAfflictionToll();
        if (!afflictionToll) return;
        if (!isEnemyRef(src, targetRef)) return;
        const castScopedId = (() => {
          if (cast && cast.payload && typeof cast.payload.queuedId !== 'undefined' && cast.payload.queuedId !== null) {
            return `queued:${cast.payload.queuedId}`;
          }
          const fallbackSpellId = (cast && cast.payload && cast.payload.spellId) || (runtimePayload && runtimePayload.spellId) || 'unknown';
          return `fallback:${src.boardName}:${src.index}:${fallbackSpellId}`;
        })();
        const claimedCastId = src.tile._towerAfflictionTollCastId || null;
        if (src.tile._towerAfflictionTollUsedRound && claimedCastId !== castScopedId) return;
        if (!src.tile._towerAfflictionTollUsedRound) {
          src.tile._towerAfflictionTollUsedRound = true;
          src.tile._towerCinderTaxUsedRound = true;
          src.tile._towerHemorrhageTaxUsedRound = true;
          src.tile._towerAfflictionTollCastId = castScopedId;
          src.tile._towerAfflictionTollTriggeredTargets = [];
        }
        const targetKey = `${targetRef.boardName}:${targetRef.index}`;
        const triggeredTargets = Array.isArray(src.tile._towerAfflictionTollTriggeredTargets)
          ? src.tile._towerAfflictionTollTriggeredTargets
          : [];
        if (triggeredTargets.includes(targetKey)) return;
        triggeredTargets.push(targetKey);
        src.tile._towerAfflictionTollTriggeredTargets = triggeredTargets;
        const energyDrain = Math.max(0, Number(afflictionToll.energyDrain || 0));
        if (energyDrain > 0) {
          pendingCastChanges.push({ boardName: targetRef.boardName, index: targetRef.index, deltaEnergy: -energyDrain, phase });
        }
        const bonusDamage = Math.max(0, Number(afflictionToll.bonusDamage || 0));
        if (bonusDamage > 0) {
          pendingCastChanges.push({ boardName: targetRef.boardName, index: targetRef.index, deltaHealth: -bonusDamage, amount: bonusDamage, source: 'Agony Toll', phase, ignoreArmor: true });
        }
        addLog && addLog(`  > Agony Toll triggered by ${effectName || 'an affliction'} on ${targetRef.boardName}[${targetRef.index}] (energy -${energyDrain}${bonusDamage > 0 ? `, damage ${bonusDamage}` : ''})`);
      } catch (e) {}
    };
    const hasPendingDeathPrevention = (tile) => {
      try {
        if (!tile || !tile.hero) return false;
        const passives = (tile._passives && Array.isArray(tile._passives))
          ? tile._passives
          : ((tile.hero && Array.isArray(tile.hero.passives)) ? tile.hero.passives : []);
        const hasUndying = (passives || []).some(p => p && (p.name === 'Undying Rage' || p.name === 'UndyingRage') && !p._used);
        if (hasUndying) return true;
        const regeloop = (passives || []).find(p => p && (p.name === 'Regeloop' || p.name === 'RegelOOP' || p.name === 'REGLOOP'));
        if (regeloop && (regeloop._uses == null || Number(regeloop._uses || 0) < 3)) return true;
        if (tile.hero && tile.hero._towerPhoenix === true && !tile.hero._towerPhoenixUsed) return true;
      } catch (e) {}
      return false;
    };
    let lifestealDamagedEnemyCount = 0;
    let bloodSuckTargetedEnemyWithBleedCount = 0;
    let removedDebuffCount = 0;
    const moveAllBackApplied = new Set();
    const moveAllToCasterRightApplied = new Set();
    let swapWithReserveApplied = false;
    let summonFromReserveNearestApplied = false;
    let placeMineApplied = false;
    let damageCasterApplied = false;
    let postImpactOccurred = false;
    const movedHeroLocationsThisCast = [];
    const ensureHeroMovementKey = (hero) => {
      try {
        if (!hero) return null;
        if (hero._instanceId) return `inst:${hero._instanceId}`;
        if (!hero._movementKey) {
          hero._movementKey = `mv:${Math.random().toString(36).slice(2, 10)}:${Date.now().toString(36)}`;
        }
        return hero._movementKey;
      } catch (e) { return null; }
    };
    const snapshotHeroLocations = () => {
      const map = new Map();
      const capture = (arr, boardName) => {
        (arr || []).forEach((tile, index) => {
          if (!tile || !tile.hero || tile._dead) return;
          const key = ensureHeroMovementKey(tile.hero);
          if (!key) return;
          map.set(key, { boardName, index: Number(index) });
        });
      };
      capture(cP1, 'p1Board');
      capture(cP2, 'p2Board');
      capture(cP3, 'p3Board');
      capture(cR1, 'p1Reserve');
      capture(cR2, 'p2Reserve');
      capture(cR3, 'p3Reserve');
      return map;
    };
    const countEnemyPayTheTollStacks = (targetSide) => {
      const readStacks = (arr) => (arr || []).reduce((sum, tile) => {
        if (!tile || !tile.hero || tile._dead) return sum;
        const effectList = Array.isArray(tile.effects) ? tile.effects : [];
        const passiveList = Array.isArray(tile._passives) ? tile._passives : [];
        const combined = effectList.concat(passiveList);
        return sum + combined.filter(e => e && (e.name === 'Pay The Toll' || e.name === 'PayTheToll')).length;
      }, 0);

      const stacksBySide = {
        p1: readStacks(cP1),
        p2: readStacks(cP2),
        p3: readStacks(cP3)
      };

      return Object.entries(stacksBySide)
        .filter(([side]) => side !== targetSide)
        .reduce((sum, [, count]) => sum + Number(count || 0), 0);
    };
    const queuePayTheTollDamageForLocation = (location, phase = 'secondary') => {
      try {
        if (!location || !location.boardName || String(location.boardName).includes('Reserve')) return;
        const boardName = String(location.boardName);
        const side = boardName.startsWith('p1') ? 'p1' : (boardName.startsWith('p2') ? 'p2' : 'p3');
        const boardArr = side === 'p1' ? cP1 : (side === 'p2' ? cP2 : cP3);
        const idx = Number(location.index);
        const tile = (boardArr || [])[idx];
        if (!tile || !tile.hero || tile._dead) return;

        const stacks = countEnemyPayTheTollStacks(side);
        const base = Number(EFFECTS.PayTheToll && EFFECTS.PayTheToll.movementEndEnemyDamage ? EFFECTS.PayTheToll.movementEndEnemyDamage : 2);
        const dmg = Math.max(0, base * stacks);
        if (dmg <= 0) return;

        pendingCastChanges.push({
          boardName,
          index: idx,
          deltaHealth: -dmg,
          amount: dmg,
          source: 'Pay The Toll',
          isToll: true,
          phase
        });
        addLog && addLog(`  > Pay The Toll queued ${dmg} damage to moved hero at ${boardName}[${idx}]`);
      } catch (e) {}
    };
    const pruneInvalidQueuedCastsForCurrentSlot = (slotTile, slotBoardKey, slotIndex) => {
      if (!slotTile) return;
      const slotName = slotForIndex(slotBoardKey, slotIndex);
      const remainingForSlot = slotTile._castsRemaining ? Number(slotTile._castsRemaining[slotName] || 0) : 0;
      if (!Array.isArray(slotTile.spellCasts) || slotTile.spellCasts.length === 0) return;
      let allowed = Math.max(0, remainingForSlot);
      const kept = [];
      const removedQueuedIds = new Set();
      slotTile.spellCasts.forEach(sc => {
        if (!sc) return;
        if (sc.slot === 'basic') {
          kept.push(sc);
          return;
        }
        if (allowed > 0) {
          kept.push(sc);
          allowed -= 1;
          return;
        }
        if (typeof sc.queuedId !== 'undefined') removedQueuedIds.add(sc.queuedId);
      });
      if (removedQueuedIds.size > 0) {
        slotTile.spellCasts = kept;
        if (typeof pendingCasts !== 'undefined' && Array.isArray(pendingCasts)) {
          pendingCasts = pendingCasts.filter(pc => {
            if (!pc || !pc.caster || !pc.payload) return true;
            if (pc.caster.boardName !== slotBoardKey || Number(pc.caster.index) !== slotIndex) return true;
            if (pc.payload.slot === 'basic') return true;
            if (typeof pc.payload.queuedId === 'undefined') return true;
            return !removedQueuedIds.has(pc.payload.queuedId);
          });
        }
      }
    };
    const firstStrikeActive = !!(
      src
      && src.tile
      && src.tile.hero
      && !src.tile._towerFirstStrikeUsed
      && ((src.tile.hero._towerFirstStrike) || Number(src.tile.hero._towerFirstStrikePercent || 0) > 0)
    );
    const descriptorIndices = (runtimePayload && Array.isArray(runtimePayload._descriptorIndexForTarget))
      ? runtimePayload._descriptorIndexForTarget
      : [];
    const uniqueDescriptorIndices = new Set(descriptorIndices.filter(d => typeof d === 'number'));
    const hasMultipleDescriptorIndices = uniqueDescriptorIndices.size > 1;
    const hasProjectilePlus1 = (() => {
      const specTargets = (runtimePayload && runtimePayload._spec && Array.isArray(runtimePayload._spec.targets))
        ? runtimePayload._spec.targets
        : (spellDef && spellDef.spec && Array.isArray(spellDef.spec.targets) ? spellDef.spec.targets : []);
      return specTargets.some(t => t && t.type === 'projectilePlus1');
    })();
    const spellTargetDescriptors = (runtimePayload && runtimePayload._spec && Array.isArray(runtimePayload._spec.targets))
      ? runtimePayload._spec.targets
      : (spellDef && spellDef.spec && Array.isArray(spellDef.spec.targets) ? spellDef.spec.targets : []);
    const projectilePlus1SeenByBoard = new Map();
    // When Gale moves heroes, what is already queued for or recorded about them follows.
    // The Tower's Elder Gale is left as it always was: its queued effects stay on the old tile.
    const followMovedHeroes = (boardKey, movedTo) => {
      if (!frontmostPerColumnTokens) return;
      pendingCastChanges.forEach(ch => {
        if (ch && ch.boardName === boardKey && movedTo.has(Number(ch.index))) ch.index = movedTo.get(Number(ch.index));
      });
      actionResults.forEach(r => {
        if (r && r.target && r.target.boardName === boardKey && movedTo.has(Number(r.target.index))) {
          const index = movedTo.get(Number(r.target.index));
          r.target = { ...r.target, index };
        }
        ((r && r.applied && r.applied.reactions) || []).forEach(rx => {
          if (rx && rx.ownerBoardName === boardKey && movedTo.has(Number(rx.ownerIndex))) rx.ownerIndex = movedTo.get(Number(rx.ownerIndex));
        });
      });
    };
    // Gale: only the frontmost target in each column takes the damage. Worked out
    // before anyone moves. A redirected cast hits the hero it was redirected to.
    const frontmostPerColumnTokens = (() => {
      if (!(runtimePayload && runtimePayload.post && runtimePayload.post.onlyDamageFrontmostPerColumn)) return null;
      const best = new Map();
      const picked = new Set();
      targetTokens.forEach((tok, i) => {
        const ref = findTileInBoards(tok, cP1, cP2, cP3, cR1, cR2, cR3);
        if (!ref || !ref.boardName) return;
        if (tok && tok._redirectedMultiTarget) { picked.add(i); return; }
        const side = String(ref.boardName).slice(0, 2);
        const key = `${side}:${indexToColumn(Number(ref.index), side)}`;
        const row = indexToRow(Number(ref.index), side);
        if (!best.has(key) || row < best.get(key).row) best.set(key, { row, i });
      });
      best.forEach(({ i }) => picked.add(i));
      return picked;
    })();

    targetTokens.forEach((_tdesc, tidx) => {
      // Read at this point: an earlier target's move may have updated it.
      const tdesc = targetTokens[tidx];
      const tref = findTileInBoards(tdesc, cP1, cP2, cP3, cR1, cR2, cR3);
      let applied = null;
      try { triggerEnemyTargetedSpeedPassives(src, tref, addLog, { spellId: castSpellId }); } catch (e) {}
      const descriptorIndex = (runtimePayload && Array.isArray(runtimePayload._descriptorIndexForTarget))
        ? runtimePayload._descriptorIndexForTarget[tidx]
        : null;
      let projectilePlus1Secondary = false;
      if (hasProjectilePlus1 && !hasMultipleDescriptorIndices) {
        const tokenBoard = (tdesc && typeof tdesc.board === 'string')
          ? tdesc.board
          : (tref && tref.boardName && String(tref.boardName).startsWith('p1'))
            ? 'p1'
            : (tref && tref.boardName && String(tref.boardName).startsWith('p2'))
              ? 'p2'
              : 'p3';
        const dIdx = (typeof descriptorIndex === 'number') ? descriptorIndex : 0;
        const boardKey = `${dIdx}:${tokenBoard}`;
        const seen = Number(projectilePlus1SeenByBoard.get(boardKey) || 0);
        projectilePlus1Secondary = seen > 0;
        projectilePlus1SeenByBoard.set(boardKey, seen + 1);
      }
      const secondaryAnimationOnPhaseOnly = !!(spellDef && spellDef.secondaryAnimationOnPhaseOnly);
      const isSecondaryTarget = !!(spellDef && spellDef.animationSecondary) && !secondaryAnimationOnPhaseOnly && (
        (typeof descriptorIndex === 'number' && descriptorIndex > 0)
          || projectilePlus1Secondary
      );
      const phaseTag = isSecondaryTarget ? 'secondary' : 'primary';
      // select per-target payload if provided
      const per = (runtimePayload && Array.isArray(runtimePayload.perTargetPayloads) && runtimePayload.perTargetPayloads[tidx]) ? { ...runtimePayload, ...runtimePayload.perTargetPayloads[tidx] } : runtimePayload;
      const movementSnapshotBefore = snapshotHeroLocations();

      // Debug: per-target details for Ice Mage
      try {
        const casterId = src && src.tile && src.tile.hero && src.tile.hero.id;
        if (casterId === 'iceMageID') {
          addLog && addLog(`[CastDebug] targetIndex=${tidx} token=${JSON.stringify(tdesc)} resolved=${JSON.stringify(tref)} per=${JSON.stringify(per)}`);
          if (!(per && per.action)) addLog && addLog(`[CastDebug] Skipping apply for ${casterId} -> target ${tidx} because per.action is missing or null`);
          // debug output removed
        }
      } catch (e) {}

      if (per && per.action) {
        try {
          const bypassForThisPayload = !!((per && per.post && per.post.bypassTriggers) || (runtimePayload && runtimePayload.post && runtimePayload.post.bypassTriggers));
          const sourceSide = (src && src.boardName && String(src.boardName).startsWith('p1'))
            ? 'p1'
            : ((src && src.boardName && String(src.boardName).startsWith('p2')) ? 'p2' : 'p3');
          const targetSide = (tref && tref.boardName && String(tref.boardName).startsWith('p1'))
            ? 'p1'
            : ((tref && tref.boardName && String(tref.boardName).startsWith('p2')) ? 'p2' : 'p3');
          const enemyCast = !!(src && tref && sourceSide !== targetSide);
          const targetEffectsAndPassives = (tref && tref.tile)
            ? [
                ...((Array.isArray(tref.tile.effects) ? tref.tile.effects : [])),
                ...((Array.isArray(tref.tile._passives) ? tref.tile._passives : (tref.tile.hero && Array.isArray(tref.tile.hero.passives) ? tref.tile.hero.passives : [])))
              ]
            : [];
          const ghostPassive = targetEffectsAndPassives.find(e => e && (e.name === 'Ghost' || e.canCauseSpellMissOnTargeted));
          if (!bypassForThisPayload && enemyCast && ghostPassive) {
            const faces = Math.max(2, Number(ghostPassive.spellDodgeRollFaces || 6));
            const minRoll = Math.max(1, Number(ghostPassive.minRollToMissSpell || 5));
            const roll = Math.floor(Math.random() * faces) + 1;
            if (roll >= minRoll) {
              addLog && addLog(`  > Ghost passive: spell missed ${tref.boardName}[${tref.index}] (rolled ${roll}/${faces})`);
              try {
                if (typeof onStep === 'function') {
                  onStep({
                    p1Board: cloneArr(cP1), p2Board: cloneArr(cP2), p3Board: cloneArr(cP3),
                    p1Reserve: cloneArr(cR1), p2Reserve: cloneArr(cR2), p3Reserve: cloneArr(cR3),
                    priorityPlayer,
                    lastAction: {
                      type: 'spellMiss',
                      caster: { boardName: src.boardName, index: src.index },
                      target: { boardName: tref.boardName, index: tref.index },
                      effectName: ghostPassive.name || 'Ghost',
                      roll,
                      faces,
                      minRoll
                    }
                  });
                }
              } catch (e) {}
              actionResults.push({
                target: tref,
                applied: { type: 'miss', amount: 0, effectName: ghostPassive.name || 'Ghost', roll, faces },
                effectsApplied: [],
                phase: phaseTag,
                descriptorIndex: (typeof descriptorIndex === 'number') ? descriptorIndex : null
              });
              return;
            }
            // Rolled too low to dodge: the roll is still shown, then the spell lands.
            try {
              if (typeof onStep === 'function') {
                onStep({
                  p1Board: cloneArr(cP1), p2Board: cloneArr(cP2), p3Board: cloneArr(cP3),
                  p1Reserve: cloneArr(cR1), p2Reserve: cloneArr(cR2), p3Reserve: cloneArr(cR3),
                  priorityPlayer,
                  lastAction: {
                    type: 'dodgeRoll',
                    caster: { boardName: src.boardName, index: src.index },
                    target: { boardName: tref.boardName, index: tref.index },
                    effectName: ghostPassive.name || 'Ghost',
                    roll,
                    faces,
                    minRoll
                  }
                });
              }
            } catch (e) {}
          }
        } catch (e) {}
        try {
          const slotKey = (cast && cast.payload && cast.payload.slot) ? cast.payload.slot : null;
          const isSlotSpell = slotKey && slotKey !== 'basic';
          const specForDamage = (per && per._spec) || (runtimePayload && runtimePayload._spec) || (spellDef && spellDef.spec) || null;
          const executionerPercent = Number((casterHero && (casterHero._towerExecutionerPercent != null)) ? casterHero._towerExecutionerPercent : (casterHero && casterHero._towerExecutioner ? 0.5 : 0));
          if (per.action === 'damage' && isSlotSpell && casterHero && executionerPercent > 0 && isDamageSpec(specForDamage)) {
            const t = tref && tref.tile ? tref.tile : null;
            const maxHp = Number((t && t.hero && typeof t.hero.health === 'number') ? t.hero.health : (t && typeof t.currentHealth === 'number' ? t.currentHealth : 0));
            const curHp = Number((t && typeof t.currentHealth === 'number') ? t.currentHealth : maxHp);
            if (maxHp > 0 && curHp / maxHp <= 0.7) {
              const before = Number(per.value || 0);
              per.value = Math.round(before * (1 + executionerPercent));
              per.why = [...(per.why || [{ l: 'damage', v: before }]), { l: `Executioner +${Math.round(executionerPercent * 100)}%`, v: per.value - before }];
            }
          }
        } catch (e) {}
        if (firstStrikeActive && per.action === 'damage') {
          const base = Number(per.value || 0);
          const firstStrikePercent = Number((src && src.tile && src.tile.hero && src.tile.hero._towerFirstStrikePercent != null)
            ? src.tile.hero._towerFirstStrikePercent
            : ((src && src.tile && src.tile.hero && src.tile.hero._towerFirstStrike) ? 0.5 : 0));
          per.value = Math.max(0, Math.round(base * (1 + firstStrikePercent)));
          if (per.value !== base) per.why = [...(per.why || [{ l: 'damage', v: base }]), { l: `First Strike +${Math.round(firstStrikePercent * 100)}%`, v: per.value - base }];
        }
        // honor optional post-condition: onlyApplyToWithEffect or onlyApplyIfHasDebuff
        const onlyIf = per.post && per.post.onlyApplyToWithEffect;
        const onlyIfHasDebuff = per.post && per.post.onlyApplyIfHasDebuff;
        if (frontmostPerColumnTokens && !frontmostPerColumnTokens.has(tidx)) {
          addLog && addLog(`  > No damage to ${tref && tref.boardName}[${tref && tref.index}] — not the frontmost in its column`);
        } else if (onlyIf) {
          const has = tref && tref.tile && (tref.tile.effects || []).some(e => e && e.name === onlyIf);
          if (!has) {
            if (heroCredit(tref)) castNotes.push({ k: 'lacks', who: heroCredit(tref), what: onlyIf });
            addLog && addLog(`  > Skipping target ${tref && tref.boardName}[${tref && tref.index}] — lacks effect ${onlyIf}`);
          } else {
            applied = applyPayloadToTarget({ ...per, source: per.source || runtimePayload.source }, tref, addLog, { p1Board: cP1, p2Board: cP2, p3Board: cP3, p1Reserve: cR1, p2Reserve: cR2, p3Reserve: cR3 }, onStep, false);
            try {
              if (applied && applied.type === 'damage') pendingCastChanges.push({ why: applied.why, boardName: tref && tref.boardName, index: tref && tref.index, deltaHealth: -Number(applied.amount || 0), amount: Number(applied.amount || 0), deltaEnergy: Number(applied.deltaEnergy || 0), source: (per && per.source) || (runtimePayload && runtimePayload.source), spellId: (runtimePayload && runtimePayload.spellId) || (cast && cast.payload && cast.payload.spellId) || null, phase: phaseTag, voidShieldApplied: !!(applied && applied.voidShieldApplied) });
              if (applied && applied.type === 'heal') pendingCastChanges.push({ why: applied.why, boardName: tref && tref.boardName, index: tref && tref.index, deltaHealth: Number(applied.amount || 0), amount: Number(applied.amount || 0), deltaEnergy: Number(applied.deltaEnergy || 0), phase: phaseTag });
            } catch (e) {}
          }
        } else if (onlyIfHasDebuff) {
          const hasDebuff = tref && tref.tile && (tref.tile.effects || []).some(e => e && e.kind === 'debuff');
          if (!hasDebuff) {
            if (heroCredit(tref)) castNotes.push({ k: 'lacks', who: heroCredit(tref), what: 'negative effect' });
            addLog && addLog(`  > Skipping target ${tref && tref.boardName}[${tref && tref.index}] — lacks any debuff`);
          } else {
            applied = applyPayloadToTarget({ ...per, source: per.source || runtimePayload.source }, tref, addLog, { p1Board: cP1, p2Board: cP2, p3Board: cP3, p1Reserve: cR1, p2Reserve: cR2, p3Reserve: cR3 }, onStep, false);
            try {
              if (applied && applied.type === 'damage') pendingCastChanges.push({ why: applied.why, boardName: tref && tref.boardName, index: tref && tref.index, deltaHealth: -Number(applied.amount || 0), amount: Number(applied.amount || 0), deltaEnergy: Number(applied.deltaEnergy || 0), source: (per && per.source) || (runtimePayload && runtimePayload.source), spellId: (runtimePayload && runtimePayload.spellId) || (cast && cast.payload && cast.payload.spellId) || null, phase: phaseTag, voidShieldApplied: !!(applied && applied.voidShieldApplied) });
              if (applied && applied.type === 'heal') pendingCastChanges.push({ why: applied.why, boardName: tref && tref.boardName, index: tref && tref.index, deltaHealth: Number(applied.amount || 0), amount: Number(applied.amount || 0), deltaEnergy: Number(applied.deltaEnergy || 0), phase: phaseTag });
            } catch (e) {}
          }
          } else {
            applied = applyPayloadToTarget({ ...per, source: per.source || runtimePayload.source }, tref, addLog, { p1Board: cP1, p2Board: cP2, p3Board: cP3, p1Reserve: cR1, p2Reserve: cR2, p3Reserve: cR3 }, onStep, false);
            try {
              if (applied && applied.type === 'damage') {
                pendingCastChanges.push({ why: applied.why, boardName: tref && tref.boardName, index: tref && tref.index, deltaHealth: -Number(applied.amount || 0), amount: Number(applied.amount || 0), deltaEnergy: Number(applied.deltaEnergy || 0), source: (per && per.source) || (runtimePayload && runtimePayload.source), spellId: (runtimePayload && runtimePayload.spellId) || (cast && cast.payload && cast.payload.spellId) || null, phase: phaseTag, voidShieldApplied: !!(applied && applied.voidShieldApplied) });
                // Soul Link: if damage was redirected, queue the redirect damage
                if (applied.soulLinkRedirect) {
                  const redirect = applied.soulLinkRedirect;
                  const linked = heroCredit(findTileInBoards({ board: String(redirect.boardName).slice(0, 2), index: redirect.index }, cP1, cP2, cP3, cR1, cR2, cR3));
                  if (linked && heroCredit(tref)) castNotes.push({ k: 'shared', who: linked, whos: [heroCredit(tref)], by: 'Soul Link', amount: Number(redirect.damage || 0) });
                  pendingCastChanges.push({ boardName: redirect.boardName, index: redirect.index, deltaHealth: -Number(redirect.damage || 0), amount: Number(redirect.damage || 0), source: 'Soul Link', phase: phaseTag });
                  addLog && addLog(`  > Soul Link: queued ${redirect.damage} damage to ${redirect.boardName}[${redirect.index}]`);
                }
                // Blood Drain: if payload requests healing caster after damage
                if (per.post && per.post.healCasterAmount) {
                  const healAmt = Number(per.post.healCasterAmount || 0);
                  pendingCastChanges.push({ boardName: src.boardName, index: src.index, deltaHealth: healAmt, amount: healAmt, phase: 'secondary' });
                  addLog && addLog(`  > Blood Drain: queued heal ${healAmt} to caster ${src.boardName}[${src.index}]`);
                }
                // Optional: heal caster for the exact damage dealt (after armor)
                try {
                  const healForDamage = (per && per.post && per.post.healCasterEqualToDamage)
                    || (runtimePayload && runtimePayload.post && runtimePayload.post.healCasterEqualToDamage);
                  if (healForDamage) {
                    const healAmt = Math.max(0, Number(applied.amount || 0));
                    if (healAmt > 0 && src && src.boardName) {
                      pendingCastChanges.push({ boardName: src.boardName, index: src.index, deltaHealth: healAmt, amount: healAmt, phase: 'secondary' });
                      addLog && addLog(`  > healCasterEqualToDamage: queued heal ${healAmt} to caster ${src.boardName}[${src.index}]`);
                    }
                  }
                } catch (e) {}
                try {
                  const retaliateCfg = (per && per.post && per.post.targetRetaliatesIfSpeedAbove)
                    || (runtimePayload && runtimePayload.post && runtimePayload.post.targetRetaliatesIfSpeedAbove);
                  if (retaliateCfg && tref && tref.tile && src && src.tile && !tref.tile._dead && !src.tile._dead) {
                    const speedThreshold = Number(retaliateCfg.speed ?? retaliateCfg.threshold ?? 0);
                    const retaliateRaw = Number(retaliateCfg.amount ?? retaliateCfg.value ?? 0);
                    const targetSpeed = (typeof tref.tile.currentSpeed === 'number')
                      ? Number(tref.tile.currentSpeed)
                      : Number((tref.tile.hero && tref.tile.hero.speed) || 0);
                    if (retaliateRaw > 0 && targetSpeed > speedThreshold) {
                      const casterArmor = (typeof src.tile.currentArmor === 'number')
                        ? Number(src.tile.currentArmor)
                        : Number((src.tile.hero && src.tile.hero.armor) || 0);
                      const retaliateDamage = Math.max(0, retaliateRaw - casterArmor);
                      if (retaliateDamage > 0) {
                        pendingCastChanges.push({ boardName: src.boardName, index: src.index, deltaHealth: -retaliateDamage, amount: retaliateDamage, source: 'Retaliate', phase: 'secondary' });
                        if (heroCredit(tref)) castNotes.push({ k: 'back', who: heroCredit(tref), amount: retaliateDamage });
                        addLog && addLog(`  > targetRetaliatesIfSpeedAbove: queued ${retaliateDamage} retaliation damage to caster ${src.boardName}[${src.index}]`);
                      }
                    }
                  }
                } catch (e) {}
              }
              if (applied && applied.type === 'heal') pendingCastChanges.push({ why: applied.why, boardName: tref && tref.boardName, index: tref && tref.index, deltaHealth: Number(applied.amount || 0), amount: Number(applied.amount || 0), deltaEnergy: Number(applied.deltaEnergy || 0), phase: phaseTag });
            } catch (e) {}
          }
      }
      try {
        if (
          applied
          && applied.type === 'damage'
          && Number(applied.amount || 0) > 0
          && src && src.boardName
          && tref && tref.tile && tref.tile.hero
        ) {
          const sourceSide = String(src.boardName || '').startsWith('p1') ? 'p1' : (String(src.boardName || '').startsWith('p2') ? 'p2' : 'p3');
          const targetSide = String(tref.boardName || '').startsWith('p1') ? 'p1' : (String(tref.boardName || '').startsWith('p2') ? 'p2' : 'p3');
          const deathPactPercent = Number(tref.tile.hero._towerDeathPactPercent || 0);
          if (sourceSide !== targetSide && deathPactPercent > 0) {
            const reflectDamage = Math.max(0, Math.floor(Number(applied.amount || 0) * deathPactPercent));
            if (reflectDamage > 0) {
              pendingCastChanges.push({ boardName: src.boardName, index: src.index, deltaHealth: -reflectDamage, amount: reflectDamage, source: 'Death Pact', phase: 'secondary' });
              if (heroCredit(tref)) castNotes.push({ k: 'back', who: heroCredit(tref), by: 'Death Pact', amount: reflectDamage });
              addLog && addLog(`  > Death Pact reflected ${reflectDamage} damage to ${src.boardName}[${src.index}]`);
            }
          }
        }
      } catch (e) {}

      // Optional post-processing hooks: e.g. remove debuffs before applying buffs
      if (runtimePayload.post && runtimePayload.post.removeDebuffs) {
        if (tref && tref.tile) {
          // Ensure effects is an array for consistent processing
          const effectsArr = Array.isArray(tref.tile.effects) ? tref.tile.effects : [];
          const before = effectsArr.length;
          const after = effectsArr.filter(e => !(e && e.kind === 'debuff' && !e._hidden)).length;
          const removedCount = Math.max(0, before - after);
          addLog && addLog(`  > Queued removal of ${removedCount} debuff(s) from ${tref.boardName}[${tref.index}] due to post.removeDebuffs`);
          if (removedCount > 0) {
            pendingEffectRemovals.push({ type: 'removeDebuffs', target: tref });
          }
          // Optional conditional heal if a debuff was removed and spec requests it
          try {
            if (removedCount > 0 && runtimePayload.post && runtimePayload.post.healIfRemoved && typeof runtimePayload.post.healIfRemoved.amount === 'number') {
              const amt = Number(runtimePayload.post.healIfRemoved.amount || 0);
              if (amt > 0) {
                // Queue the heal as a pendingCastChange so the UI shows the heal pulse
                pendingCastChanges.push({ boardName: tref && tref.boardName, index: tref && tref.index, deltaHealth: Number(amt), amount: Number(amt), deltaEnergy: 0, phase: phaseTag });
                addLog && addLog(`  > post.removeDebuffs queued heal ${amt} to ${tref.boardName}[${tref.index}] because a debuff was removed`);
              }
            }
            // If spec declares a deltaEnergy for post-remove, queue that energy gain for the target
            try {
              // If spec declares a deltaEnergy for post-remove, queue that energy gain
              // for the target. For brimberryLeaves we want the energy to apply even
              // when no debuffs were removed (i.e. grant +2 to the chosen ally), so
              // don't gate this on removedCount. Other conditional/heal behaviors
              // (like healIfRemoved) remain dependent on removal.
              const postDelta = runtimePayload && runtimePayload.post && typeof runtimePayload.post.deltaEnergy === 'number' ? Number(runtimePayload.post.deltaEnergy) : null;
              if (postDelta && postDelta !== 0) {
                pendingCastChanges.push({ boardName: tref && tref.boardName, index: tref && tref.index, deltaEnergy: Number(postDelta), phase: phaseTag });
                addLog && addLog(`  > post.removeDebuffs queued energy ${postDelta} to ${tref.boardName}[${tref.index}]`);
              }
            } catch (e) {}
          } catch (e) {}
        }
      }
      const resolveEffectApplier = (removedEffect) => {
        if (!removedEffect) return null;
        const byInstanceId = removedEffect.appliedByHeroInstanceId;
        const byId = removedEffect.appliedByHeroId;
        const byBoardName = removedEffect.appliedByBoardName;
        const byIndex = typeof removedEffect.appliedByIndex === 'number' ? removedEffect.appliedByIndex : (removedEffect.appliedBy && typeof removedEffect.appliedBy.index === 'number' ? removedEffect.appliedBy.index : null);
        const checkTile = (boardArr, boardName, idx) => {
          if (!boardArr || typeof idx !== 'number') return null;
          const tile = boardArr[idx];
          if (!tile || !tile.hero || tile._dead) return null;
          if (byInstanceId && tile.hero._instanceId !== byInstanceId) return null;
          if (byId && tile.hero.id !== byId) return null;
          return { boardName, index: idx, tile };
        };
        // Prefer resolving by hero instance id on main boards
        if (byInstanceId) {
          for (let i = 0; i < (cP1 || []).length; i++) {
            const t = (cP1 || [])[i];
            if (t && t.hero && !t._dead && t.hero._instanceId === byInstanceId) return { boardName: 'p1Board', index: i, tile: t };
          }
          for (let i = 0; i < (cP2 || []).length; i++) {
            const t = (cP2 || [])[i];
            if (t && t.hero && !t._dead && t.hero._instanceId === byInstanceId) return { boardName: 'p2Board', index: i, tile: t };
          }
          for (let i = 0; i < (cP3 || []).length; i++) {
            const t = (cP3 || [])[i];
            if (t && t.hero && !t._dead && t.hero._instanceId === byInstanceId) return { boardName: 'p3Board', index: i, tile: t };
          }
        }
        // Fallback: resolve by hero id on main boards
        if (byId) {
          for (let i = 0; i < (cP1 || []).length; i++) {
            const t = (cP1 || [])[i];
            if (t && t.hero && !t._dead && t.hero.id === byId) return { boardName: 'p1Board', index: i, tile: t };
          }
          for (let i = 0; i < (cP2 || []).length; i++) {
            const t = (cP2 || [])[i];
            if (t && t.hero && !t._dead && t.hero.id === byId) return { boardName: 'p2Board', index: i, tile: t };
          }
          for (let i = 0; i < (cP3 || []).length; i++) {
            const t = (cP3 || [])[i];
            if (t && t.hero && !t._dead && t.hero.id === byId) return { boardName: 'p3Board', index: i, tile: t };
          }
        }
        // Fallback to stored board/index if it still points to a living hero
        if (byBoardName === 'p1Board') return checkTile(cP1, 'p1Board', byIndex);
        if (byBoardName === 'p2Board') return checkTile(cP2, 'p2Board', byIndex);
        if (byBoardName === 'p3Board') return checkTile(cP3, 'p3Board', byIndex);
        return null;
      };

      // Optional post-processing: remove the top debuff (oldest negative effect) from the target
      if (runtimePayload.post && runtimePayload.post.removeTopDebuff) {
        if (tref && tref.tile && Array.isArray(tref.tile.effects) && tref.tile.effects.length > 0) {
          // Find from the end (top visual/oldest) the first debuff effect and remove it
          const idx = (() => {
            for (let i = tref.tile.effects.length - 1; i >= 0; i--) {
              const ef = tref.tile.effects[i];
              if (ef && ef.kind === 'debuff' && !ef._hidden) return i;
            }
            return -1;
          })();
          if (idx !== -1) {
            const removed = tref.tile.effects[idx];
            pendingEffectRemovals.push({ type: 'removeTopDebuff', target: tref, effectName: removed && removed.name });
            removedDebuffCount += 1;
            addLog && addLog(`  > Queued removal of top debuff ${removed && removed.name} from ${tref.boardName}[${tref.index}] due to post.removeTopDebuff`);
            try {
              const applyIfRemoved = runtimePayload && runtimePayload.post && runtimePayload.post.applyEffectIfRemoved;
              if (applyIfRemoved) {
                const list = Array.isArray(applyIfRemoved.effects)
                  ? applyIfRemoved.effects
                  : (Array.isArray(applyIfRemoved) ? applyIfRemoved : []);
                const toApply = list.map(e => (typeof e === 'string' ? EFFECTS[e] : e)).filter(Boolean);
                if (toApply.length > 0) {
                  pendingEffects.push({ target: tref, effects: toApply, applier: src, phase: phaseTag });
                  addLog && addLog(`  > post.removeTopDebuff queued effects ${toApply.map(e => e && e.name).filter(Boolean).join(', ')} on ${tref.boardName}[${tref.index}]`);
                }
              }
            } catch (e) {}
            // Optional conditional heal if a debuff was removed and spec requests it
            try {
              if (runtimePayload.post && runtimePayload.post.healIfRemoved && typeof runtimePayload.post.healIfRemoved.amount === 'number') {
                const amt = Number(runtimePayload.post.healIfRemoved.amount || 0);
                if (amt > 0) {
                  pendingCastChanges.push({ boardName: tref && tref.boardName, index: tref && tref.index, deltaHealth: Number(amt), amount: Number(amt), deltaEnergy: 0, phase: phaseTag });
                  addLog && addLog(`  > post.removeTopDebuff queued heal ${amt} to ${tref.boardName}[${tref.index}] because a debuff was removed`);
                }
              }
            } catch (e) {}
            // Optional: damage the original applier of the removed debuff (Exorcism)
            try {
              const dmgCfg = runtimePayload.post && runtimePayload.post.damageEffectApplier ? runtimePayload.post.damageEffectApplier : null;
              if (dmgCfg && typeof dmgCfg.amount === 'number') {
                const applierRef = resolveEffectApplier(removed);
                if (applierRef && applierRef.tile && !applierRef.tile._dead) {
                  const casterSpellPower = (src && src.tile && typeof src.tile.currentSpellPower === 'number') ? Number(src.tile.currentSpellPower) : 0;
                  const addSpellPower = dmgCfg.ignoreSpellPower ? 0 : casterSpellPower;
                  const dmg = Math.max(0, Number(dmgCfg.amount || 0) + addSpellPower);
                  if (dmg > 0) {
                    pendingCastChanges.push({ boardName: applierRef.boardName, index: applierRef.index, deltaHealth: -Math.abs(dmg), amount: Math.abs(dmg), source: (runtimePayload && runtimePayload.source) || (src && src.boardName ? `${src.boardName}[${src.index}]` : undefined), phase: phaseTag });
                    addLog && addLog(`  > post.removeTopDebuff queued ${dmg} damage to debuff applier ${applierRef.boardName}[${applierRef.index}]`);
                  }
                } else {
                  addLog && addLog('  > post.removeTopDebuff: debuff applier not found or dead; skipping damage');
                }
              }
            } catch (e) {}
          }
        }
      }
      // Optional post-processing: revive a dead ally (Revive)
      if (runtimePayload.post && runtimePayload.post.revive) {
        const reviveCfg = runtimePayload.post.revive || {};
        if (tref && tref.tile && tref.tile.hero) {
          const tile = tref.tile;
          const isCorpse = !!tile._dead || (typeof tile.currentHealth === 'number' && tile.currentHealth <= 0);
          if (!isCorpse) return;
          tile._dead = false;
          tile._revivedExtra = true;
          tile.currentHealth = 0;
          if (tile.currentEnergy == null) tile.currentEnergy = 0;
          if (!tile._castsRemaining) {
            tile._castsRemaining = {
              front: tile.hero.spells && tile.hero.spells.front ? (tile.hero.spells.front.casts || 0) : 0,
              middle: tile.hero.spells && tile.hero.spells.middle ? (tile.hero.spells.middle.casts || 0) : 0,
              back: tile.hero.spells && tile.hero.spells.back ? (tile.hero.spells.back.casts || 0) : 0,
            };
          }
          tile.spellCasts = [];
          tile._lastAutoCastEnergy = Number.NEGATIVE_INFINITY;
          try { recomputeModifiers(tile); } catch (e) {}
          const casterSpellPower = (src && src.tile && typeof src.tile.currentSpellPower === 'number') ? Number(src.tile.currentSpellPower) : 0;
          const baseHeal = Number(reviveCfg.heal ?? reviveCfg.amount ?? reviveCfg.value ?? 0);
          const healAmt = baseHeal + (reviveCfg.ignoreSpellPower ? 0 : casterSpellPower);
          if (healAmt > 0) {
            try { applyHealthDelta(tile, Number(healAmt)); } catch (e) {}
            pendingCastChanges.push({ boardName: tref && tref.boardName, index: tref && tref.index, deltaHealth: Number(healAmt), amount: Number(healAmt), deltaEnergy: 0, phase: phaseTag, _skipApply: true });
            addLog && addLog(`  > post.revive healed ${tref.boardName}[${tref.index}] for ${healAmt}`);
          } else {
            try { tile.currentHealth = Math.max(1, Number(tile.currentHealth || 0)); } catch (e) {}
          }
        }
      }
      // Optional post-processing: replace a dead ally with a specific hero (Raise Dead)
      if (runtimePayload.post && runtimePayload.post.raiseDeadToHeroId) {
        const summonId = runtimePayload.post.raiseDeadToHeroId;
        if (tref && tref.tile && tref.tile.hero) {
          const tile = tref.tile;
          const isCorpse = !!tile._dead || (typeof tile.currentHealth === 'number' && tile.currentHealth <= 0);
          if (!isCorpse) return;
          const template = HEROES.find(h => h && h.id === summonId);
          if (template) {
            const summoned = JSON.parse(JSON.stringify(template));
            tile.hero = summoned;
            tile._dead = false;
            delete tile._freshCorpse;
            tile.effects = [];
            tile._passives = Array.isArray(summoned.passives) ? summoned.passives.map(e => ({ ...e })) : [];
            tile.currentHealth = Number(summoned.health || 0);
            tile.currentArmor = Number(summoned.armor || 0);
            tile.currentSpeed = Number(summoned.speed || 0);
            tile.currentEnergy = Number(summoned.energy || 0);
            tile.currentSpellPower = Number(summoned.spellPower || 0);
            tile.spellCasts = [];
            tile._castsRemaining = {
              front: summoned.spells && summoned.spells.front ? (summoned.spells.front.casts || 0) : 0,
              middle: summoned.spells && summoned.spells.middle ? (summoned.spells.middle.casts || 0) : 0,
              back: summoned.spells && summoned.spells.back ? (summoned.spells.back.casts || 0) : 0,
            };
            tile._lastAutoCastEnergy = Number.NEGATIVE_INFINITY;
            try { ensureHeroInstanceId(tile); } catch (e) {}
            try { recomputeModifiers(tile); } catch (e) {}
            pendingCastChanges.push({ boardName: tref.boardName, index: tref.index, deltaHealth: 0, deltaEnergy: 0, phase: phaseTag, _skipApply: true });
            addLog && addLog(`  > post.raiseDeadToHeroId replaced corpse with ${summoned.name} at ${tref.boardName}[${tref.index}]`);
            postImpactOccurred = true;
          }
        }
      }
      // Optional post-processing: remove the top effect by name (e.g., Burn for Consume Burn)
      const removeTopByName = (per && per.post && per.post.removeTopEffectByName) || (runtimePayload && runtimePayload.post && runtimePayload.post.removeTopEffectByName);
      if (removeTopByName) {
        const removeName = (typeof removeTopByName === 'string') ? removeTopByName : (removeTopByName.name || removeTopByName.effect || removeTopByName.effectName);
        const onRemoved = (typeof removeTopByName === 'object' && removeTopByName.onRemoved) ? removeTopByName.onRemoved : (runtimePayload && runtimePayload.post && runtimePayload.post.onRemoved);
        if (removeName && tref && tref.tile && Array.isArray(tref.tile.effects) && tref.tile.effects.length > 0) {
          const idx = (() => {
            for (let i = tref.tile.effects.length - 1; i >= 0; i--) {
              const ef = tref.tile.effects[i];
              if (ef && ef.name === removeName) return i;
            }
            return -1;
          })();
          if (idx !== -1) {
            pendingEffectRemovals.push({ type: 'removeTopEffectByName', target: tref, effectName: removeName });
            addLog && addLog(`  > Queued removal of top effect ${removeName} from ${tref.boardName}[${tref.index}] due to post.removeTopEffectByName`);
            if (onRemoved) {
              const casterSpellPower = (src && src.tile && typeof src.tile.currentSpellPower === 'number') ? Number(src.tile.currentSpellPower) : 0;
              const hasAttackPowerDamage = typeof onRemoved.damageTargetAttackPower === 'number';
              if (hasAttackPowerDamage || typeof onRemoved.damageTarget === 'number') {
                const damageBase = hasAttackPowerDamage
                  ? Number(onRemoved.damageTargetAttackPower || 0)
                  : Number(onRemoved.damageTarget || 0);
                let dmg = damageBase + casterSpellPower;
                if (hasAttackPowerDamage && tref && tref.tile) {
                  const casterPassivesAndEffects = (src && src.tile)
                    ? [
                        ...((Array.isArray(src.tile.effects) ? src.tile.effects : [])),
                        ...((Array.isArray(src.tile._passives)
                          ? src.tile._passives
                          : ((src.tile.hero && Array.isArray(src.tile.hero.passives)) ? src.tile.hero.passives : [])))
                      ]
                    : [];
                  const casterIgnoresArmor = !!(
                    (src && src.tile && src.tile.hero && src.tile.hero._towerIgnoreArmor)
                    || casterPassivesAndEffects.some(e => e && (e.casterSpellsIgnoreArmor === true || e.name === 'Field Upgrade' || e.name === 'Ghost'))
                  );
                  if (!casterIgnoresArmor) {
                    const armor = Math.max(0, Number((tref.tile.currentArmor != null ? tref.tile.currentArmor : (tref.tile.hero && tref.tile.hero.armor) || 0) || 0));
                    dmg = Math.max(0, Math.round(dmg - armor));
                  }
                }
                if (dmg !== 0) {
                  pendingCastChanges.push({ boardName: tref.boardName, index: tref.index, deltaHealth: -Math.abs(dmg), amount: Math.abs(dmg), source: (runtimePayload && runtimePayload.source) || (src && src.boardName ? `${src.boardName}[${src.index}]` : undefined), phase: phaseTag });
                  addLog && addLog(`  > post.removeTopEffectByName queued damage ${dmg} to ${tref.boardName}[${tref.index}]`);
                }
              }
              if (typeof onRemoved.healCaster === 'number') {
                const heal = Number(onRemoved.healCaster || 0) + casterSpellPower;
                if (heal !== 0 && src) {
                  pendingCastChanges.push({ boardName: src.boardName, index: src.index, deltaHealth: Math.abs(heal), amount: Math.abs(heal), phase: phaseTag });
                  addLog && addLog(`  > post.removeTopEffectByName queued heal ${heal} to caster ${src.boardName}[${src.index}]`);
                }
              }
            }
          }
        }
      }
      // Optional post-processing: remove the top positive (buff) effect from the target
      // and optionally transfer it to the caster or the ally with the highest Health.
      const removeTop = (per && per.post && per.post.removeTopPositiveEffect) || (runtimePayload && runtimePayload.post && runtimePayload.post.removeTopPositiveEffect);
      const stealTopToCaster = (per && per.post && per.post.stealTopPositiveEffectToCaster) || (runtimePayload && runtimePayload.post && runtimePayload.post.stealTopPositiveEffectToCaster);
      const stealTopToHighestHealthAlly = (per && per.post && per.post.stealTopPositiveEffectToHighestHealthAlly) || (runtimePayload && runtimePayload.post && runtimePayload.post.stealTopPositiveEffectToHighestHealthAlly);
      const cloneTransferredEffect = (effect) => {
        try {
          if (typeof structuredClone === 'function') {
            const cloned = structuredClone(effect);
            if (cloned && typeof cloned === 'object') delete cloned.appliedBy;
            return cloned;
          }
        } catch (e) {}
        const fallback = { ...(effect || {}) };
        try { if (effect && effect.modifiers && typeof effect.modifiers === 'object') fallback.modifiers = { ...effect.modifiers }; } catch (e) {}
        try { if (effect && effect.pulse && typeof effect.pulse === 'object') fallback.pulse = { ...effect.pulse }; } catch (e) {}
        try { if (effect && effect.spellSpec && typeof effect.spellSpec === 'object') fallback.spellSpec = { ...effect.spellSpec }; } catch (e) {}
        try { delete fallback.appliedBy; } catch (e) {}
        return fallback;
      };
      if (removeTop || stealTopToCaster || stealTopToHighestHealthAlly) {
        if (tref && tref.tile && Array.isArray(tref.tile.effects) && tref.tile.effects.length > 0) {
          // Find from the end (top visual) the first buff effect and remove it
          const idx = (() => {
            for (let i = tref.tile.effects.length - 1; i >= 0; i--) {
              const ef = tref.tile.effects[i];
              if (ef && ef.kind === 'buff' && !ef._hidden) return i;
            }
            return -1;
          })();
          if (idx !== -1) {
            const removed = tref.tile.effects[idx];
            pendingEffectRemovals.push({ type: 'removeTopPositiveEffect', target: tref, effectName: removed && removed.name });
            addLog && addLog(`  > Queued removal of top positive effect ${removed && removed.name} from ${tref.boardName}[${tref.index}] due to post.removeTopPositiveEffect`);

            if (stealTopToCaster && removed && src && src.tile && !src.tile._dead) {
              try {
                const transferred = cloneTransferredEffect(removed);
                pendingEffects.push({ target: src, effects: [transferred], applier: src, phase: 'secondary' });
                addLog && addLog(`  > Queued transfer of ${removed.name} from ${tref.boardName}[${tref.index}] to caster ${src.boardName}[${src.index}]`);
              } catch (e) {}
            } else if (stealTopToHighestHealthAlly && removed && src && src.boardName) {
              try {
                const allyTokens = resolveTargets(
                  [{ type: 'highestHealth', side: 'ally', max: 1 }],
                  src,
                  { p1Board: cP1, p2Board: cP2, p3Board: cP3, p1Reserve: cR1, p2Reserve: cR2, p3Reserve: cR3 }
                );
                const allyToken = Array.isArray(allyTokens) ? allyTokens[0] : null;
                const allyRef = allyToken ? findTileInBoards(allyToken, cP1, cP2, cP3, cR1, cR2, cR3) : null;
                if (allyRef && allyRef.tile && allyRef.tile.hero && !allyRef.tile._dead) {
                  const transferred = cloneTransferredEffect(removed);
                  pendingEffects.push({ target: allyRef, effects: [transferred], applier: src, phase: 'secondary' });
                  addLog && addLog(`  > Queued transfer of ${removed.name} from ${tref.boardName}[${tref.index}] to ${allyRef.boardName}[${allyRef.index}]`);
                } else {
                  addLog && addLog('  > stealTopPositiveEffectToHighestHealthAlly: no valid ally target found');
                }
              } catch (e) {}
            }
          }
        }
      }
      let effectsApplied = [];
      
      // Consume Corpse: if spell targets dead allies and requests corpse removal
      if (runtimePayload.post && runtimePayload.post.removeCorpse) {
        let corpseRemoved = false;
        if (tref && tref.tile && tref.tile.hero && tref.tile._dead) {
          // Remove the corpse by clearing the tile
          addLog && addLog(`  > Consume Corpse: removing ${tref.tile.hero.name} from ${tref.boardName}[${tref.index}]`);
          tref.tile.hero = null;
          tref.tile._dead = false;
          tref.tile.effects = [];
          tref.tile.currentHealth = null;
          tref.tile.currentArmor = null;
          tref.tile.currentSpeed = null;
          tref.tile.currentEnergy = null;
          tref.tile.spellCasts = [];
          corpseRemoved = true;
          postImpactOccurred = true;
        }
        // If corpse was removed, heal the caster
        if (corpseRemoved && runtimePayload.post.healCasterIfRemoved) {
          const healAmt = Number(runtimePayload.post.healCasterIfRemoved || 0) + (src.tile && typeof src.tile.currentSpellPower === 'number' ? src.tile.currentSpellPower : 0);
          pendingCastChanges.push({ boardName: src.boardName, index: src.index, deltaHealth: healAmt, amount: healAmt, phase: 'primary' });
          addLog && addLog(`  > Consume Corpse: healed caster for ${healAmt}`);
        }
      }
      
      let effectsToApply = (per && Array.isArray(per.effects) && per.effects.length > 0)
        ? per.effects
        : (runtimePayload.effects || []);
      try {
        const armorSpec = (per && per.post && per.post.applyEffectIfTargetArmorAtLeast)
          ? per.post.applyEffectIfTargetArmorAtLeast
          : (runtimePayload && runtimePayload.post ? runtimePayload.post.applyEffectIfTargetArmorAtLeast : null);
        if (armorSpec) {
          const minArmor = Number(armorSpec.minArmor ?? armorSpec.amount ?? 0);
          const targetArmor = (tref && tref.tile)
            ? (typeof tref.tile.currentArmor === 'number' ? Number(tref.tile.currentArmor) : Number((tref.tile.hero && tref.tile.hero.armor) || 0))
            : 0;
          if (targetArmor < minArmor) {
            effectsToApply = [];
          } else if (Array.isArray(armorSpec.effects) && armorSpec.effects.length > 0) {
            effectsToApply = armorSpec.effects.map(e => (typeof e === 'string' ? EFFECTS[e] : e)).filter(Boolean);
          }
        }
      } catch (e) {}
      if (effectsToApply && effectsToApply.length > 0) {
        const targetHero = tref && tref.tile ? tref.tile.hero : null;
        if (targetHero && targetHero.isBoss) {
          effectsToApply = effectsToApply.filter(e => {
            if (!e) return false;
            if (typeof e === 'string') return e !== 'Shackle';
            return e.name !== 'Shackle';
          });
        }
        if (effectsToApply.length > 0) {
          pendingEffects.push({ target: tref, effects: effectsToApply, applier: src, phase: phaseTag });
          if ((effectsToApply || []).some(e => (typeof e === 'string' ? e : (e && e.name)) === 'Burn')) {
            triggerAfflictionTollOnApplied('Burn', tref, phaseTag);
          }
          if ((effectsToApply || []).some(e => (typeof e === 'string' ? e : (e && e.name)) === 'Bleed')) {
            triggerAfflictionTollOnApplied('Bleed', tref, phaseTag);
          }
        }
        effectsApplied = (effectsToApply || []).map(e => e && e.name).filter(Boolean);
      }

      const bypassCastTriggers = !!((per && per.post && per.post.bypassTriggers) || (runtimePayload && runtimePayload.post && runtimePayload.post.bypassTriggers));
      let targetedReactions = [];
      try {
        if (!bypassCastTriggers && tref && tref.tile && src && src.boardName) {
          const attackerBoard = String(src.boardName || '').startsWith('p1')
            ? 'p1Board'
            : (String(src.boardName || '').startsWith('p2') ? 'p2Board' : 'p3Board');
          const attackerSide = attackerBoard.startsWith('p1') ? 'p1' : (attackerBoard.startsWith('p2') ? 'p2' : 'p3');
          const targetSide = String(tref.boardName || '').startsWith('p1')
            ? 'p1'
            : (String(tref.boardName || '').startsWith('p2') ? 'p2' : 'p3');
          const attackerIsEnemy = attackerSide !== targetSide;
          if (attackerIsEnemy) {
            const targetEffects = [
              ...((tref.tile && Array.isArray(tref.tile.effects)) ? tref.tile.effects : []),
              ...((tref.tile && Array.isArray(tref.tile._passives)) ? tref.tile._passives : [])
            ];
            targetEffects.forEach((eff, effectIdx) => {
              if (!eff || !eff.onTargeted) return;
              const ot = eff.onTargeted;
              if (ot.type === 'damage') {
                targetedReactions.push({
                  type: 'damageAttacker',
                  value: Number(ot.value || 0),
                  effectName: eff.name,
                  attackerBoard,
                  attackerIndex: Number(src.index),
                  ownerBoardName: tref.boardName,
                  ownerIndex: tref.index,
                  effectIndex: effectIdx
                });
              }
              if (ot.type === 'applyEffectToAttacker') {
                const effectName = ot.effect || ot.effectName || ot.name;
                if (!effectName) return;
                targetedReactions.push({
                  type: 'applyEffectToAttacker',
                  effectName,
                  attackerBoard,
                  attackerIndex: Number(src.index),
                  ownerBoardName: tref.boardName,
                  ownerIndex: tref.index,
                  effectIndex: effectIdx
                });
              }
            });
          }
        }
      } catch (e) {}
      // Apply caster on-cast effects to targeted enemies (e.g., Heating Up -> Burn)
      try {
        if (!bypassCastTriggers) {
          const casterEffects = (src && src.tile && Array.isArray(src.tile.effects)) ? src.tile.effects : [];
          const casterSide = (src && src.boardName && String(src.boardName).startsWith('p1'))
            ? 'p1'
            : ((src && src.boardName && String(src.boardName).startsWith('p2')) ? 'p2' : 'p3');
          for (const ce of casterEffects) {
            if (!ce || !ce.onCastApplyEffectToTargets) continue;
            const cfg = ce.onCastApplyEffectToTargets;
            const effectName = cfg.effect || cfg.effectName || cfg.name;
            if (!effectName) continue;
            const side = cfg.side || 'enemy';
            const targetSide = (tref && tref.boardName && String(tref.boardName).startsWith('p1'))
              ? 'p1'
              : ((tref && tref.boardName && String(tref.boardName).startsWith('p2')) ? 'p2' : 'p3');
            const isEnemy = targetSide !== casterSide;
            if ((side === 'enemy' && !isEnemy) || (side === 'ally' && isEnemy)) continue;
            const eff = EFFECTS[effectName] || null;
            if (eff) {
              pendingEffects.push({ target: tref, effects: [eff], applier: src, phase: phaseTag });
              effectsApplied.push(eff.name);
              if (eff.name === 'Burn') triggerAfflictionTollOnApplied('Burn', tref, phaseTag);
              if (eff.name === 'Bleed') triggerAfflictionTollOnApplied('Bleed', tref, phaseTag);
            }
          }
        }
      } catch (e) {}

      // Apply Tower debuff augments tied to the caster's spell slot (e.g., Scorching Front -> Burn)
      try {
        if (!bypassCastTriggers) {
          const casterHero = src && src.tile && src.tile.hero ? src.tile.hero : null;
          const debuffAugments = casterHero && casterHero._towerDebuffAugments ? casterHero._towerDebuffAugments : null;
          if (debuffAugments && tref && tref.tile && tref.tile.hero) {
            const casterSide = (src && src.boardName && String(src.boardName).startsWith('p1'))
              ? 'p1'
              : ((src && src.boardName && String(src.boardName).startsWith('p2')) ? 'p2' : 'p3');
            const targetSide = (tref && tref.boardName && String(tref.boardName).startsWith('p1'))
              ? 'p1'
              : ((tref && tref.boardName && String(tref.boardName).startsWith('p2')) ? 'p2' : 'p3');
            if (!(casterSide && targetSide && casterSide === targetSide)) {
              const targetDescriptor = (typeof descriptorIndex === 'number' && Array.isArray(spellTargetDescriptors))
                ? spellTargetDescriptors[descriptorIndex] || null
                : null;
              const isRepeatHitDescriptor = !!(targetDescriptor && targetDescriptor.type === 'lastResolvedTarget');
              let slotKey = (cast && cast.payload && cast.payload.slot) || null;
              if (!slotKey) {
                const sid = (cast && cast.payload && cast.payload.spellId) || (runtimePayload && runtimePayload.spellId) || null;
                const hs = casterHero && casterHero.spells ? casterHero.spells : null;
                if (sid && hs) {
                  if (hs.front && hs.front.id === sid) slotKey = 'front';
                  else if (hs.middle && hs.middle.id === sid) slotKey = 'middle';
                  else if (hs.back && hs.back.id === sid) slotKey = 'back';
                }
              }
              const debuffsForSlot = slotKey ? (debuffAugments[slotKey] || []) : [];
              if (!isRepeatHitDescriptor && Array.isArray(debuffsForSlot) && debuffsForSlot.length > 0) {
                debuffsForSlot.forEach((effectName) => {
                  const eff = effectName && (EFFECTS[effectName] || null);
                  if (eff) {
                    pendingEffects.push({ target: tref, effects: [eff], applier: src, phase: phaseTag });
                    effectsApplied.push(eff.name);
                    if (eff.name === 'Burn') triggerAfflictionTollOnApplied('Burn', tref, phaseTag);
                    if (eff.name === 'Bleed') triggerAfflictionTollOnApplied('Bleed', tref, phaseTag);
                  }
                });
              }
            }
          }
        }
      } catch (e) {}

      // Optional post hook: apply an effect to this target with a probability.
      try {
        const chanceSpec = (per && per.post && per.post.applyEffectWithChance) || (runtimePayload && runtimePayload.post && runtimePayload.post.applyEffectWithChance);
        if (chanceSpec) {
          const specs = Array.isArray(chanceSpec) ? chanceSpec : [chanceSpec];
          for (const cs of specs) {
            try {
              const effectName = cs && cs.effect;
              const chance = typeof cs.chance === 'number' ? Number(cs.chance) : (typeof cs.probability === 'number' ? Number(cs.probability) : 0);
              const eff = effectName && (EFFECTS[effectName] || null);
                if (eff && Math.random() < chance) {
                  addLog && addLog(`  > applyEffectWithChance: queued ${eff.name} on ${tref && tref.boardName}[${tref && tref.index}] (chance ${chance})`);
                  pendingEffects.push({ target: tref, effects: [eff], applier: src, phase: phaseTag });
                  effectsApplied.push(eff.name);
                  if (eff.name === 'Burn') triggerAfflictionTollOnApplied('Burn', tref, phaseTag);
                  if (eff.name === 'Bleed') triggerAfflictionTollOnApplied('Bleed', tref, phaseTag);
                } else {
                addLog && addLog(`  > applyEffectWithChance: roll failed for ${effectName} (chance ${chance})`);
              }
            } catch (e) {}
          }
        }
      } catch (e) {}

      let appliedResult = applied;
      if (targetedReactions.length > 0) {
        if (!appliedResult || typeof appliedResult !== 'object') {
          appliedResult = { reactions: [] };
        }
        const existingReactions = Array.isArray(appliedResult.reactions) ? appliedResult.reactions : [];
        appliedResult.reactions = [...existingReactions, ...targetedReactions];
      }

      try {
        if (appliedResult && appliedResult.type === 'damage' && Number(appliedResult.amount || 0) > 0 && src && src.boardName && tref && tref.boardName) {
          const casterSide = String(src.boardName || '').startsWith('p1')
            ? 'p1'
            : (String(src.boardName || '').startsWith('p2') ? 'p2' : 'p3');
          const targetSide = String(tref.boardName || '').startsWith('p1')
            ? 'p1'
            : (String(tref.boardName || '').startsWith('p2') ? 'p2' : 'p3');
          if (casterSide !== targetSide) lifestealDamagedEnemyCount += 1;
        }
      } catch (e) {}

      try {
        if (src && src.boardName && tref && tref.boardName && tref.tile) {
          const passiveList = (src && src.tile && Array.isArray(src.tile._passives))
            ? src.tile._passives
            : (src && src.tile && src.tile.hero && Array.isArray(src.tile.hero.passives) ? src.tile.hero.passives : []);
          const bloodSuck = (passiveList || []).find(p => p && (p.name === 'Blood Suck' || p.healPerEnemyTargetWithEffect));
          if (bloodSuck) {
            const casterSide = String(src.boardName || '').startsWith('p1')
              ? 'p1'
              : (String(src.boardName || '').startsWith('p2') ? 'p2' : 'p3');
            const targetSide = String(tref.boardName || '').startsWith('p1')
              ? 'p1'
              : (String(tref.boardName || '').startsWith('p2') ? 'p2' : 'p3');
            if (casterSide !== targetSide) {
              const requiredEffectName = String(bloodSuck.requiredTargetEffectName || 'Bleed');
              const targetEffects = Array.isArray(tref.tile.effects) ? tref.tile.effects : [];
              const hasRequiredEffect = targetEffects.some(e => e && !e._hidden && e.name === requiredEffectName);
              if (hasRequiredEffect) bloodSuckTargetedEnemyWithBleedCount += 1;
            }
          }
        }
      } catch (e) {}

      actionResults.push({ target: tref, applied: appliedResult, effectsApplied, phase: phaseTag, descriptorIndex: (typeof descriptorIndex === 'number') ? descriptorIndex : null });

      // Arcane Exchange: when you heal an ally, gain +1 Energy and charge next-round damage bonus
      try {
        const isAllyTarget = src && tref && src.boardName && tref.boardName && src.boardName === tref.boardName;
        if (isAllyTarget && applied && applied.type === 'heal' && src && src.tile && src.tile.hero && src.tile.hero._towerArcaneExchange) {
          pendingCastChanges.push({ boardName: src.boardName, index: src.index, deltaEnergy: 1, phase: 'secondary' });
          src.tile._towerArcaneExchangePending = true;
          addLog && addLog(`  > Arcane Exchange: queued +1 energy for ${src.boardName}[${src.index}]`);
        }
      } catch (e) {}

      // If spec declares a deltaEnergy for this target (post.deltaEnergy),
      // queue it as a pendingCastChange so the UI shows the energy pulse and
      // the engine applies the energy at the same time as other pending changes.
      try {
        const postDeltaSpec = (per && per.post && typeof per.post.deltaEnergy !== 'undefined')
          ? per.post.deltaEnergy
          : (runtimePayload && runtimePayload.post ? runtimePayload.post.deltaEnergy : null);

        let deltaAmount = null;
        let targetRef = tref;

        if (typeof postDeltaSpec === 'number') {
          deltaAmount = Number(postDeltaSpec);
        } else if (postDeltaSpec && typeof postDeltaSpec === 'object') {
          const amt = Number(postDeltaSpec.amount || 0);
          if (amt !== 0) deltaAmount = amt;
          const target = String(postDeltaSpec.target || '').toLowerCase();
          const side = String(postDeltaSpec.side || '').toLowerCase();
          if (target === 'self' || target === 'caster') {
            targetRef = src || tref;
          } else if (target === 'target') {
            targetRef = tref;
          } else if (side === 'ally') {
            targetRef = src || tref;
          } else if (side === 'enemy') {
            targetRef = tref;
          }
        }

        if (deltaAmount && deltaAmount !== 0 && targetRef && targetRef.boardName) {
          const already = pendingCastChanges.some(ch =>
            ch && ch.boardName === targetRef.boardName &&
            Number(ch.index) === Number(targetRef.index) &&
            Number(ch.deltaEnergy || 0) === Number(deltaAmount)
          );
          if (!already) {
            pendingCastChanges.push({ boardName: targetRef.boardName, index: targetRef.index, deltaEnergy: Number(deltaAmount), phase: phaseTag });
            addLog && addLog(`  > post.deltaEnergy queued ${deltaAmount} to ${targetRef.boardName}[${targetRef.index}]`);
          }
        }
      } catch (e) {}

      // Conditional secondary hook: if this cast declared a `conditionalSecondaryOnWouldKill`
      // and the current target would be killed by the deferred damage we just queued, run the
      // `secondarySpec` as an additional deferred cast (using the original caster as source).
      try {
        const cond = runtimePayload && runtimePayload.post && runtimePayload.post.conditionalSecondaryOnWouldKill;
        if (cond && cond.secondarySpec && applied && applied.type === 'damage') {
          try {
            // find the pending deferred change we just queued for this target
            const targetPendingChanges = pendingCastChanges.filter(ch => ch && ch.boardName === (tref && tref.boardName) && Number(ch.index) === Number(tref && tref.index) && typeof ch.deltaHealth === 'number');
            const matchPending = targetPendingChanges[targetPendingChanges.length - 1];
            if (matchPending) {
              const arr = (matchPending.boardName || '').startsWith('p1') ? cP1 : ((matchPending.boardName || '').startsWith('p2') ? cP2 : cP3);
              const tile = (arr || [])[matchPending.index];
              const projectedDeltaHealth = targetPendingChanges.reduce((sum, change) => sum + Number(change.deltaHealth || 0), 0);
              const newHealth = (tile && typeof tile.currentHealth === 'number' ? tile.currentHealth : (tile && tile.hero && tile.hero.health) || 0) + projectedDeltaHealth;
              const preventedByDeathPassive = hasPendingDeathPrevention(tile);
              if (newHealth <= 0 && !preventedByDeathPassive && cond.deferConditionalSecondaryUntilAllTargets) {
                deferredConditionalSecondarySpec = cond.secondarySpec;
                deferredConditionalSecondaryShouldQueue = true;
              } else if (newHealth <= 0 && !preventedByDeathPassive && !conditionalSecondaryQueued) {
                addLog && addLog(`  > conditionalSecondaryOnWouldKill: target ${matchPending.boardName}[${matchPending.index}] would die — queuing secondary`);
                const bonusOptions = (runtimePayload && runtimePayload._bonusOptions) ? runtimePayload._bonusOptions : {};
                const secRuntime = buildPayloadFromSpec(cond.secondarySpec, src, { p1Board: cP1, p2Board: cP2, p3Board: cP3, p1Reserve: cR1, p2Reserve: cR2, p3Reserve: cR3 }, null, bonusOptions);
                secRuntime.source = `${src.boardName}[${src.index}]`;
                // Apply per-target resolution for the secondary spec (deferred)
                for (let si = 0; si < (secRuntime.targets || []).length; si++) {
                  const st = secRuntime.targets[si];
                  const stRef = findTileInBoards(st, cP1, cP2, cP3, cR1, cR2, cR3);
                  try { triggerEnemyTargetedSpeedPassives(src, stRef, addLog); } catch (e) {}
                  const sper = (secRuntime && Array.isArray(secRuntime.perTargetPayloads) && secRuntime.perTargetPayloads[si]) ? { ...secRuntime, ...secRuntime.perTargetPayloads[si] } : secRuntime;
                  if (sper && sper.action) {
                    const applied2 = applyPayloadToTarget({ ...sper, source: sper.source || secRuntime.source }, stRef, addLog, { p1Board: cP1, p2Board: cP2, p3Board: cP3, p1Reserve: cR1, p2Reserve: cR2, p3Reserve: cR3 }, onStep, false);
                    if (applied2 && applied2.type === 'damage') pendingCastChanges.push({ why: applied2.why, boardName: stRef && stRef.boardName, index: stRef && stRef.index, deltaHealth: -Number(applied2.amount || 0), amount: Number(applied2.amount || 0), deltaEnergy: Number(applied2.deltaEnergy || 0), source: sper && sper.source || secRuntime.source, phase: 'secondary', voidShieldApplied: !!(applied2 && applied2.voidShieldApplied) });
                    if (applied2 && applied2.type === 'heal') pendingCastChanges.push({ why: applied2.why, boardName: stRef && stRef.boardName, index: stRef && stRef.index, deltaHealth: Number(applied2.amount || 0), amount: Number(applied2.amount || 0), deltaEnergy: Number(applied2.deltaEnergy || 0), phase: 'secondary' });
                    actionResults.push({ target: stRef, applied: applied2, effectsApplied: [], phase: 'secondary' });
                  }
                }
                conditionalSecondaryQueued = true;
              }
            }
          } catch (e) {}
        }
      } catch (e) {}

      // Optional post-processing: move first living reserve ally into nearest available main tile.
      try {
        const summonSpec = (per && per.post && per.post.summonFromReserveNearest) || (runtimePayload && runtimePayload.post && runtimePayload.post.summonFromReserveNearest);
        if (!summonFromReserveNearestApplied && summonSpec && src && src.tile && src.tile.hero && tref && tref.boardName === src.boardName && Number(tref.index) === Number(src.index)) {
          const sideKey = String(src.boardName || '').startsWith('p1') ? 'p1' : (String(src.boardName || '').startsWith('p2') ? 'p2' : 'p3');
          const mainBoard = sideKey === 'p1' ? cP1 : (sideKey === 'p2' ? cP2 : cP3);
          const reserveBoard = sideKey === 'p1' ? cR1 : (sideKey === 'p2' ? cR2 : cR3);
          const mainBoardName = sideKey === 'p1' ? 'p1Board' : (sideKey === 'p2' ? 'p2Board' : 'p3Board');
          const reserveBoardName = sideKey === 'p1' ? 'p1Reserve' : (sideKey === 'p2' ? 'p2Reserve' : 'p3Reserve');
          const casterIdx = Number(src.index);
          const reserveIdx = (reserveBoard || []).findIndex(slot => slot && slot.hero && !slot._dead && (typeof slot.currentHealth !== 'number' || slot.currentHealth > 0));
          const mainIdx = findNearestEmptyMainIndex(mainBoard, casterIdx);

          if (mainIdx >= 0 && reserveIdx >= 0 && reserveBoard[reserveIdx] && reserveBoard[reserveIdx].hero) {
            const reserveSlot = reserveBoard[reserveIdx];
            const mainSlot = mainBoard[mainIdx] || {};

            const reserveSnapshot = {
              hero: reserveSlot.hero,
              effects: Array.isArray(reserveSlot.effects) ? reserveSlot.effects.map(e => ({ ...e })) : [],
              _passives: Array.isArray(reserveSlot._passives) ? reserveSlot._passives.map(e => ({ ...e })) : [],
              _castsRemaining: reserveSlot._castsRemaining ? { ...reserveSlot._castsRemaining } : undefined,
              currentEnergy: reserveSlot.currentEnergy,
              currentHealth: reserveSlot.currentHealth,
              currentArmor: reserveSlot.currentArmor,
              currentSpeed: reserveSlot.currentSpeed,
              currentSpellPower: reserveSlot.currentSpellPower,
              spellCasts: Array.isArray(reserveSlot.spellCasts) ? reserveSlot.spellCasts.map(c => ({ ...c })) : []
            };

            mainSlot.hero = reserveSnapshot.hero;
            mainSlot._dead = false;
            mainSlot.effects = reserveSnapshot.effects || [];
            mainSlot._passives = reserveSnapshot._passives || [];
            mainSlot._castsRemaining = reserveSnapshot._castsRemaining ? { ...reserveSnapshot._castsRemaining } : undefined;
            mainSlot.currentEnergy = reserveSnapshot.currentEnergy;
            mainSlot.currentHealth = reserveSnapshot.currentHealth;
            mainSlot.currentArmor = reserveSnapshot.currentArmor;
            mainSlot.currentSpeed = reserveSnapshot.currentSpeed;
            mainSlot.currentSpellPower = reserveSnapshot.currentSpellPower;
            mainSlot.spellCasts = reserveSnapshot.spellCasts || [];
            mainSlot._lastAutoCastEnergy = Number.NEGATIVE_INFINITY;
            if ((typeof summonSpec === 'object' && summonSpec && summonSpec.markRevivedExtra !== false) || summonSpec === true) {
              mainSlot._revivedExtra = true;
            }
            mainSlot.boardName = mainBoardName;
            mainSlot.index = mainIdx;

            reserveSlot.hero = null;
            reserveSlot._dead = false;
            reserveSlot.effects = [];
            reserveSlot._passives = [];
            reserveSlot._castsRemaining = undefined;
            reserveSlot.currentEnergy = undefined;
            reserveSlot.currentHealth = undefined;
            reserveSlot.currentArmor = undefined;
            reserveSlot.currentSpeed = undefined;
            reserveSlot.currentSpellPower = undefined;
            reserveSlot.spellCasts = [];
            reserveSlot._lastAutoCastEnergy = Number.NEGATIVE_INFINITY;
            reserveSlot.boardName = reserveBoardName;
            reserveSlot.index = reserveIdx;

            let gainEnergy = 0;
            if (typeof summonSpec === 'object' && summonSpec && summonSpec.gainEnergy === 'currentSpeed') {
              gainEnergy = Number(mainSlot.currentSpeed != null ? mainSlot.currentSpeed : (mainSlot.hero && mainSlot.hero.speed) || 0);
            } else if (typeof summonSpec === 'object' && summonSpec && summonSpec.gainEnergy != null) {
              gainEnergy = Number(summonSpec.gainEnergy || 0);
            }
            if (gainEnergy !== 0) {
              mainSlot.currentEnergy = Number(mainSlot.currentEnergy || 0) + gainEnergy;
              clampEnergy(mainSlot);
            }

            try { recomputeModifiers(mainSlot); } catch (e) {}

            addLog && addLog(`  > post.summonFromReserveNearest moved ${mainSlot.hero && mainSlot.hero.name ? mainSlot.hero.name : 'ally'} from ${reserveBoardName}[${reserveIdx}] to ${mainBoardName}[${mainIdx}]`);
            if (gainEnergy !== 0) {
              addLog && addLog(`  > post.summonFromReserveNearest granted ${gainEnergy} energy to ${mainBoardName}[${mainIdx}]`);
            }
            postImpactOccurred = true;

            try {
              if (typeof onStep === 'function') {
                onStep({
                  p1Board: cloneArr(cP1), p2Board: cloneArr(cP2), p3Board: cloneArr(cP3),
                  p1Reserve: cloneArr(cR1), p2Reserve: cloneArr(cR2), p3Reserve: cloneArr(cR3),
                  priorityPlayer,
                  lastAction: {
                    type: 'summonFromReserveNearest',
                    from: { board: reserveBoardName, index: reserveIdx },
                    to: { board: mainBoardName, index: mainIdx },
                    source: runtimePayload.source || null
                  }
                });
              }
            } catch (e) {}
          } else {
            addLog && addLog('  > post.summonFromReserveNearest miss: no living reserve hero or no available board tile');
          }
          summonFromReserveNearestApplied = true;
        }
      } catch (e) {}

      // Optional post-processing: place a mine on the first empty tile in the mirrored enemy column
      try {
        const placeMineSpec = (per && per.post && per.post.placeMineInOpposingColumn) || (runtimePayload && runtimePayload.post && runtimePayload.post.placeMineInOpposingColumn);
        if (!placeMineApplied && placeMineSpec && src && src.tile && src.tile.hero) {
          const casterSide = String(src.boardName || '').startsWith('p1')
            ? 'p1'
            : (String(src.boardName || '').startsWith('p2') ? 'p2' : 'p3');
          const enemySide = casterSide === 'p1' ? 'p2' : (casterSide === 'p2' ? 'p1' : 'p1');
          const casterCol = indexToColumn(Number(src.index || 0), casterSide);
          const enemyCol = 2 - casterCol;
          const targetIndices = columnIndicesForBoard(enemyCol, enemySide);
          const enemyBoard = enemySide === 'p1' ? cP1 : (enemySide === 'p2' ? cP2 : cP3);
          const placementIdx = (targetIndices || []).find(i => {
            const slot = (enemyBoard || [])[i];
            return !!slot && !slot.hero;
          });

          if (typeof placementIdx === 'number') {
            const slot = enemyBoard[placementIdx];
            slot._tileState = 'mine';
            slot._mine = {
              ownerSide: casterSide,
              damage: Number((typeof placeMineSpec === 'object' && placeMineSpec.damage != null) ? placeMineSpec.damage : 7) || 7,
              placementAnimation: (typeof placeMineSpec === 'object' && placeMineSpec.placementAnimation) ? placeMineSpec.placementAnimation : 'Landmine Placement_2x2_4frames',
              triggerAnimation: (typeof placeMineSpec === 'object' && placeMineSpec.triggerAnimation) ? placeMineSpec.triggerAnimation : 'Landmine Explosions_2x2_4frames'
            };
            addLog && addLog(`  > post.placeMineInOpposingColumn placed mine at ${(enemySide === 'p1' ? 'p1Board' : (enemySide === 'p2' ? 'p2Board' : 'p3Board'))}[${placementIdx}]`);
            try {
              if (typeof onStep === 'function') {
                onStep({
                  p1Board: cloneArr(cP1), p2Board: cloneArr(cP2), p3Board: cloneArr(cP3),
                  p1Reserve: cloneArr(cR1), p2Reserve: cloneArr(cR2), p3Reserve: cloneArr(cR3),
                  priorityPlayer,
                  lastAction: {
                    type: 'minePlaced',
                    source: runtimePayload.source || null,
                    target: { boardName: enemySide === 'p1' ? 'p1Board' : (enemySide === 'p2' ? 'p2Board' : 'p3Board'), index: placementIdx },
                    animation: slot && slot._mine ? slot._mine.placementAnimation : 'Landmine Placement_2x2_4frames'
                  }
                });
              }
            } catch (e) {}
            postImpactOccurred = true;
          } else {
            addLog && addLog('  > post.placeMineInOpposingColumn miss: no empty tile in mirrored enemy column');
          }
          placeMineApplied = true;
        }
      } catch (e) {}

      // Optional post-processing: swap caster with first living reserve hero (top to bottom)
      try {
        const swapSpec = (per && per.post && per.post.swapWithReserve) || (runtimePayload && runtimePayload.post && runtimePayload.post.swapWithReserve);
        if (!swapWithReserveApplied && swapSpec && src && src.tile && src.tile.hero && !heldInPlace(src.tile) && tref && tref.boardName === src.boardName && Number(tref.index) === Number(src.index)) {
          const sideKey = String(src.boardName || '').startsWith('p1') ? 'p1' : (String(src.boardName || '').startsWith('p2') ? 'p2' : 'p3');
          const mainBoard = sideKey === 'p1' ? cP1 : (sideKey === 'p2' ? cP2 : cP3);
          const reserveBoard = sideKey === 'p1' ? cR1 : (sideKey === 'p2' ? cR2 : cR3);
          const mainBoardName = sideKey === 'p1' ? 'p1Board' : (sideKey === 'p2' ? 'p2Board' : 'p3Board');
          const reserveBoardName = sideKey === 'p1' ? 'p1Reserve' : (sideKey === 'p2' ? 'p2Reserve' : 'p3Reserve');
          const mainIdx = Number(src.index);
          const reserveIdx = (reserveBoard || []).findIndex(slot => slot && slot.hero && !slot._dead && (typeof slot.currentHealth !== 'number' || slot.currentHealth > 0));

          if (mainIdx >= 0 && reserveIdx >= 0 && mainBoard[mainIdx] && reserveBoard[reserveIdx]) {
            const mainSlot = mainBoard[mainIdx];
            const reserveSlot = reserveBoard[reserveIdx];
            const mainSnapshot = {
              hero: mainSlot.hero,
              effects: Array.isArray(mainSlot.effects) ? mainSlot.effects.map(e => ({ ...e })) : [],
              _passives: Array.isArray(mainSlot._passives) ? mainSlot._passives.map(e => ({ ...e })) : [],
              _castsRemaining: mainSlot._castsRemaining ? { ...mainSlot._castsRemaining } : undefined,
              currentEnergy: mainSlot.currentEnergy,
              currentHealth: mainSlot.currentHealth,
              currentArmor: mainSlot.currentArmor,
              currentSpeed: mainSlot.currentSpeed,
              currentSpellPower: mainSlot.currentSpellPower,
              spellCasts: Array.isArray(mainSlot.spellCasts) ? mainSlot.spellCasts.map(c => ({ ...c })) : []
            };
            const reserveSnapshot = {
              hero: reserveSlot.hero,
              effects: Array.isArray(reserveSlot.effects) ? reserveSlot.effects.map(e => ({ ...e })) : [],
              _passives: Array.isArray(reserveSlot._passives) ? reserveSlot._passives.map(e => ({ ...e })) : [],
              _castsRemaining: reserveSlot._castsRemaining ? { ...reserveSlot._castsRemaining } : undefined,
              currentEnergy: reserveSlot.currentEnergy,
              currentHealth: reserveSlot.currentHealth,
              currentArmor: reserveSlot.currentArmor,
              currentSpeed: reserveSlot.currentSpeed,
              currentSpellPower: reserveSlot.currentSpellPower,
              spellCasts: Array.isArray(reserveSlot.spellCasts) ? reserveSlot.spellCasts.map(c => ({ ...c })) : []
            };

            mainSlot.hero = reserveSnapshot.hero;
            mainSlot._dead = false;
            mainSlot.effects = reserveSnapshot.effects || [];
            mainSlot._passives = reserveSnapshot._passives || [];
            mainSlot._castsRemaining = reserveSnapshot._castsRemaining ? { ...reserveSnapshot._castsRemaining } : undefined;
            mainSlot.currentEnergy = reserveSnapshot.currentEnergy;
            mainSlot.currentHealth = reserveSnapshot.currentHealth;
            mainSlot.currentArmor = reserveSnapshot.currentArmor;
            mainSlot.currentSpeed = reserveSnapshot.currentSpeed;
            mainSlot.currentSpellPower = reserveSnapshot.currentSpellPower;
            mainSlot._lastAutoCastEnergy = Number.NEGATIVE_INFINITY;
            mainSlot.spellCasts = reserveSnapshot.spellCasts || [];

            reserveSlot.hero = mainSnapshot.hero;
            reserveSlot._dead = false;
            reserveSlot.effects = mainSnapshot.effects || [];
            reserveSlot._passives = mainSnapshot._passives || [];
            reserveSlot._castsRemaining = mainSnapshot._castsRemaining ? { ...mainSnapshot._castsRemaining } : undefined;
            reserveSlot.currentEnergy = mainSnapshot.currentEnergy;
            reserveSlot.currentHealth = mainSnapshot.currentHealth;
            reserveSlot.currentArmor = mainSnapshot.currentArmor;
            reserveSlot.currentSpeed = mainSnapshot.currentSpeed;
            reserveSlot.currentSpellPower = mainSnapshot.currentSpellPower;
            reserveSlot._lastAutoCastEnergy = Number.NEGATIVE_INFINITY;
            reserveSlot.spellCasts = [];

            const incomingSlot = slotForIndex(mainBoardName, mainIdx);
            if (Array.isArray(mainSlot.spellCasts) && mainSlot.spellCasts.length > 0) {
              mainSlot.spellCasts = mainSlot.spellCasts.map(sc => {
                if (!sc) return sc;
                const next = { ...sc };
                if (next.slot && next.slot !== 'basic') {
                  next.slot = incomingSlot;
                  try {
                    if (mainSlot.hero && mainSlot.hero.spells && mainSlot.hero.spells[incomingSlot] && mainSlot.hero.spells[incomingSlot].id) {
                      next.spellId = mainSlot.hero.spells[incomingSlot].id;
                    }
                  } catch (e) {}
                }
                return next;
              });
            }
            pruneInvalidQueuedCastsForCurrentSlot(mainSlot, mainBoardName, mainIdx);

            const gainEnergy = Number((typeof swapSpec === 'object' && swapSpec && swapSpec.gainEnergy != null) ? swapSpec.gainEnergy : 3) || 0;
            if (gainEnergy !== 0) {
              mainSlot.currentEnergy = Number(mainSlot.currentEnergy || 0) + gainEnergy;
              clampEnergy(mainSlot);
              addLog && addLog(`  > post.swapWithReserve granted ${gainEnergy} energy to ${mainBoardName}[${mainIdx}]`);
            }

            try {
              if (typeof pendingCasts !== 'undefined' && Array.isArray(pendingCasts)) {
                pendingCasts = pendingCasts.filter(pc => !(pc && pc.caster && pc.caster.boardName === mainBoardName && Number(pc.caster.index) === mainIdx));
              }
            } catch (e) {}

            src.boardName = reserveBoardName;
            src.index = reserveIdx;
            src.tile = reserveSlot;

            try { recomputeModifiers(mainSlot); } catch (e) {}
            try { recomputeModifiers(reserveSlot); } catch (e) {}
            addLog && addLog(`  > post.swapWithReserve moved caster from ${mainBoardName}[${mainIdx}] to ${reserveBoardName}[${reserveIdx}]`);
            postImpactOccurred = true;
            try {
              if (typeof onStep === 'function') {
                onStep({
                  p1Board: cloneArr(cP1), p2Board: cloneArr(cP2), p3Board: cloneArr(cP3),
                  p1Reserve: cloneArr(cR1), p2Reserve: cloneArr(cR2), p3Reserve: cloneArr(cR3),
                  priorityPlayer,
                  lastAction: { type: 'swapWithReserve', from: { board: mainBoardName, index: mainIdx }, to: { board: reserveBoardName, index: reserveIdx }, source: runtimePayload.source || null }
                });
              }
            } catch (e) {}
          } else {
            addLog && addLog('  > post.swapWithReserve miss: no living reserve hero available');
          }
          swapWithReserveApplied = true;
        }
      } catch (e) {}

      // Optional post-processing: damage the caster if requested
      try {
        const damageCaster = (per && per.post && per.post.damageCaster) || (runtimePayload && runtimePayload.post && runtimePayload.post.damageCaster);
        if (damageCaster && !damageCasterApplied && src && src.tile && src.tile.hero) {
          damageCasterApplied = true;
          const amount = Number(typeof damageCaster === 'object' ? damageCaster.amount : damageCaster) || 1;
          const asAttackPower = !!(typeof damageCaster === 'object' && damageCaster.asAttackPower);
          let dealt = amount;
          if (asAttackPower) {
            const casterSpellPower = (typeof src.tile.currentSpellPower === 'number')
              ? Number(src.tile.currentSpellPower)
              : (src.tile.hero && typeof src.tile.hero.spellPower === 'number' ? Number(src.tile.hero.spellPower) : 0);
            const raw = Number(amount) + Number(casterSpellPower || 0);
            const armor = (typeof src.tile.currentArmor === 'number')
              ? Number(src.tile.currentArmor)
              : (src.tile.hero && typeof src.tile.hero.armor === 'number' ? Number(src.tile.hero.armor) : 0);
            dealt = Math.max(0, raw - Math.max(0, armor));
          }
          const finalCasterDamage = applyVoidShieldReduction(src.tile, Number(dealt)).damage;
          if (finalCasterDamage > 0 && typeof onStep === 'function') {
            const lastAction = {
              type: 'effectPulse',
              target: { boardName: src.boardName, index: src.index },
              effectName: 'Spell',
              action: 'damage',
              amount: finalCasterDamage,
              phase: 'primary'
            };
            onStep({ p1Board: cloneArr(cP1), p2Board: cloneArr(cP2), p3Board: cloneArr(cP3), p1Reserve: cloneArr(cR1), p2Reserve: cloneArr(cR2), p3Reserve: cloneArr(cR3), priorityPlayer, lastAction });
          }
          applyHealthDelta(src.tile, -finalCasterDamage);
          addLog && addLog(`  > post.damageCaster dealt ${finalCasterDamage} damage to caster ${src.boardName}[${src.index}]`);
        }
      } catch (e) {}

      // Optional post-processing: move the target hero back by one row if requested
      try {
        const moveBack = (per && per.post && per.post.moveRowBack) || (runtimePayload && runtimePayload.post && runtimePayload.post.moveRowBack);
        if (moveBack && tref && tref.boardName) {
          const boardName = (tref.boardName === 'p1Board') ? 'p1' : (tref.boardName === 'p2Board' ? 'p2' : 'p3');
          const boardArr = (boardName === 'p1') ? cP1 : (boardName === 'p2' ? cP2 : cP3);
          const boardKey = boardName === 'p1' ? 'p1Board' : (boardName === 'p2' ? 'p2Board' : 'p3Board');
          const row = indexToRow(tref.index, boardName);
          addLog && addLog(`  > post.moveRowBack triggered on ${tref.boardName}[${tref.index}] (row ${row})`);
          const pruneInvalidQueuedCasts = (slotTile, slotBoardKey, slotIndex) => {
            if (!slotTile) return;
            const slotName = slotForIndex(slotBoardKey, slotIndex);
            const remainingForSlot = slotTile._castsRemaining ? Number(slotTile._castsRemaining[slotName] || 0) : 0;
            if (!Array.isArray(slotTile.spellCasts) || slotTile.spellCasts.length === 0) return;
            let allowed = Math.max(0, remainingForSlot);
            const kept = [];
            const removedQueuedIds = new Set();
            slotTile.spellCasts.forEach(sc => {
              if (!sc) return;
              if (sc.slot === 'basic') {
                kept.push(sc);
                return;
              }
              if (allowed > 0) {
                kept.push(sc);
                allowed -= 1;
                return;
              }
              if (typeof sc.queuedId !== 'undefined') removedQueuedIds.add(sc.queuedId);
            });
            if (removedQueuedIds.size > 0) {
              slotTile.spellCasts = kept;
              if (typeof pendingCasts !== 'undefined' && Array.isArray(pendingCasts)) {
                pendingCasts = pendingCasts.filter(pc => {
                  if (!pc || !pc.caster || !pc.payload) return true;
                  if (pc.caster.boardName !== slotBoardKey || Number(pc.caster.index) !== slotIndex) return true;
                  if (pc.payload.slot === 'basic') return true;
                  if (typeof pc.payload.queuedId === 'undefined') return true;
                  return !removedQueuedIds.has(pc.payload.queuedId);
                });
              }
            }
          };
          // Only move the specific targeted hero, not all heroes in the row
          const fromIdx = tref.index;
          // Use indexToColumn to get the correct visual column (accounts for P1/P2 board orientation)
          const col = indexToColumn(fromIdx, boardName);
          const indices = columnIndicesForBoard(col, boardName);
          const pos = indices.indexOf(fromIdx);
          if (pos !== -1) {
            const toPos = pos + 1;
            if (toPos < indices.length) { // there is a row behind
              const toIdx = indices[toPos];
              const toSlot = boardArr[toIdx];
              if (toSlot && toSlot.hero && !toSlot._dead) {
                addLog && addLog(`  > post.moveRowBack blocked: ${boardName}[${fromIdx}] cannot move because ${boardName}[${toIdx}] is occupied`);
              }
              
              // Now move the original hero
              const fromSlot = boardArr[fromIdx];
              const finalToSlot = boardArr[toIdx];
              if (fromSlot && fromSlot.hero && !heldInPlace(fromSlot) && (!finalToSlot || !finalToSlot.hero || finalToSlot._dead)) {
                // Ensure destination slot exists (defensive - boards should always have 9 slot objects)
                if (!boardArr[toIdx]) {
                  console.error('[moveRowBack] Destination slot is null - cannot move hero', { boardName, toIdx, boardArrLength: boardArr?.length });
                  return; // Skip this spell cast in the forEach loop
                }
                addLog && addLog(`  > Moving hero from ${boardName}[${fromIdx}] to ${boardName}[${toIdx}] due to moveRowBack`);
                // move hero and runtime fields - access board directly to ensure slot exists
                const toSlot = boardArr[toIdx];
                toSlot.hero = fromSlot.hero;
                toSlot._dead = false;
                toSlot.effects = fromSlot.effects || [];
                toSlot._castsRemaining = fromSlot._castsRemaining ? { ...fromSlot._castsRemaining } : undefined;
                // Reset _lastAutoCastEnergy so auto-cast will re-evaluate the moved hero
                // at their new position (new row = new spell slot with potentially different cost)
                toSlot._lastAutoCastEnergy = Number.NEGATIVE_INFINITY;
                toSlot.currentEnergy = fromSlot.currentEnergy;
                toSlot.currentHealth = fromSlot.currentHealth;
                toSlot.currentArmor = fromSlot.currentArmor;
                toSlot.currentSpeed = fromSlot.currentSpeed;
                toSlot.currentSpellPower = fromSlot.currentSpellPower;
                // Move any queued casts with the hero so the cast order reflects the new position
                try {
                  const movedCasts = (Array.isArray(fromSlot.spellCasts) ? fromSlot.spellCasts.map(c => ({ ...c })) : []);
                  // Update moved casts to match the hero's new slot mapping (e.g., front->middle when moved back one row)
                  try {
                    const newSlot = slotForIndex(boardKey, toIdx);
                    for (const mc of movedCasts) {
                      if (!mc) continue;
                      // Only remap non-basic entries
                      if (mc.slot && mc.slot !== 'basic') {
                        mc.slot = newSlot;
                        // Update spellId to the hero's spell at the new slot, if possible
                        try {
                          if (toSlot && toSlot.hero && toSlot.hero.spells && toSlot.hero.spells[newSlot] && toSlot.hero.spells[newSlot].id) {
                            mc.spellId = toSlot.hero.spells[newSlot].id;
                          }
                        } catch (e) {}
                      }
                    }
                  } catch (e) {}

                  toSlot.spellCasts = (Array.isArray(toSlot.spellCasts) ? toSlot.spellCasts : []).concat(movedCasts);
                  if (movedCasts.length > 0) addLog && addLog(`  > Moved ${movedCasts.length} queued cast(s) from ${boardName}[${fromIdx}] to ${boardName}[${toIdx}] due to moveRowBack`);
                  pruneInvalidQueuedCasts(toSlot, boardKey, toIdx);

                  // Update in-memory pending cast references so already-collected casts point to the new index
                  try {
                    if (typeof pendingCasts !== 'undefined' && Array.isArray(pendingCasts)) {
                      for (const pc of pendingCasts) {
                        if (!pc || !pc.caster || typeof pc.caster.index !== 'number' || !pc.caster.boardName) continue;
                        const pcBoard = pc.caster.boardName;
                        const expectedBoard = boardKey;
                        if (pcBoard === expectedBoard && Number(pc.caster.index) === fromIdx) {
                          // If this pending cast matches one of the moved casts by queuedId, update its payload and caster ref
                          try {
                            const match = movedCasts.find(mc => mc && mc.queuedId === (pc.payload && pc.payload.queuedId));
                            if (match) {
                              if (match.slot && match.slot !== 'basic') {
                                pc.payload.slot = match.slot;
                                pc.payload.spellId = match.spellId;
                              }
                            }
                          } catch (e) {}
                          pc.caster.index = toIdx;
                          pc.caster.tile = toSlot;
                          addLog && addLog(`  > Updated pending cast caster ref from ${boardName}[${fromIdx}] to ${boardName}[${toIdx}]`);
                        }
                      }
                    }
                  } catch (e) {}
                  // Update pendingCastChanges so health/energy deltas target the moved hero's new index
                  try {
                    if (typeof pendingCastChanges !== 'undefined' && Array.isArray(pendingCastChanges)) {
                      const expectedBoardName = boardKey;
                      for (const ch of pendingCastChanges) {
                        if (!ch || ch.boardName !== expectedBoardName || Number(ch.index) !== fromIdx) continue;
                        ch.index = toIdx;
                        addLog && addLog(`  > Updated pendingCastChange index from ${expectedBoardName}[${fromIdx}] to ${expectedBoardName}[${toIdx}]`);
                      }
                    }
                  } catch (e) {}
                } catch (e) {}
                // clear source slot - access board directly in case reference was invalidated
                if (boardArr[fromIdx]) {
                  boardArr[fromIdx].hero = null;
                  boardArr[fromIdx]._dead = false;
                  boardArr[fromIdx].effects = [];
                  boardArr[fromIdx]._castsRemaining = undefined;
                  boardArr[fromIdx]._lastAutoCastEnergy = undefined;
                  boardArr[fromIdx].currentEnergy = undefined;
                  boardArr[fromIdx].currentHealth = undefined;
                  boardArr[fromIdx].currentArmor = undefined;
                  boardArr[fromIdx].currentSpeed = undefined;
                  boardArr[fromIdx].currentSpellPower = undefined;
                  // Clear any queued casts left on the source slot since the hero moved
                  try { boardArr[fromIdx].spellCasts = []; } catch (e) {}
                }
                try { recomputeModifiers(toSlot); } catch (e) {}
                try { if (boardArr[fromIdx]) recomputeModifiers(boardArr[fromIdx]); } catch (e) {}
                postImpactOccurred = true;
                // Emit an onStep movement event so UI can animate reposition
                try { if (typeof onStep === 'function') onStep({ p1Board: cloneArr(cP1), p2Board: cloneArr(cP2), p3Board: cloneArr(cP3), p1Reserve: cloneArr(cR1), p2Reserve: cloneArr(cR2), p3Reserve: cloneArr(cR3), priorityPlayer, lastAction: { type: 'moveRowBack', source: runtimePayload.source || null, from: { board: boardName, index: fromIdx }, to: { board: boardName, index: toIdx } } }); } catch (e) {}
                // Update targetTokens for all remaining unprocessed targets that reference the moved hero
                try {
                  const expectedBoardName = boardKey;
                  const expectedBoardShort = boardName;
                  for (let i = tidx + 1; i < targetTokens.length; i++) {
                    const tok = targetTokens[i];
                    if (!tok) continue;
                    // Handle string format like "p1:5"
                    if (typeof tok === 'string' && tok.includes(':')) {
                      const [b, idx] = tok.split(':');
                      const tokIdx = parseInt(idx, 10);
                      if (b === expectedBoardShort && tokIdx === fromIdx) {
                        targetTokens[i] = `${b}:${toIdx}`;
                        addLog && addLog(`  > Updated targetToken ${i} from ${tok} to ${targetTokens[i]} due to moveRowBack`);
                      }
                    }
                    // Handle object format like {board: 'p1', index: 5}
                    else if (typeof tok === 'object' && tok.board === expectedBoardShort && tok.index === fromIdx) {
                      tok.index = toIdx;
                      addLog && addLog(`  > Updated targetToken ${i} index from ${fromIdx} to ${toIdx} due to moveRowBack`);
                    }
                  }
                } catch (e) {}
              }
            } else {
            }
          } else {
          }
        }
      } catch (e) {
        console.error('[moveRowBack] Error:', e);
      }

      // Optional post-processing: move the targeted hero to the frontmost available row in their column
      try {
        const moveFront = (per && per.post && per.post.moveToFrontmostAvailable) || (runtimePayload && runtimePayload.post && runtimePayload.post.moveToFrontmostAvailable);
        if (moveFront && tref && tref.boardName) {
          const boardName = (tref.boardName === 'p1Board') ? 'p1' : (tref.boardName === 'p2Board' ? 'p2' : 'p3');
          const boardArr = (boardName === 'p1') ? cP1 : (boardName === 'p2' ? cP2 : cP3);
          const boardKey = boardName === 'p1' ? 'p1Board' : (boardName === 'p2' ? 'p2Board' : 'p3Board');
          const fromIdx = Number(tref.index);
          const fromSlot = boardArr[fromIdx];
          if (fromSlot && fromSlot.hero && !fromSlot._dead && !heldInPlace(fromSlot)) {
            const col = indexToColumn(fromIdx, boardName);
            const indices = columnIndicesForBoard(col, boardName); // front->middle->back
            let toIdx = fromIdx;
            for (const idx of indices) {
              const slot = boardArr[idx];
              const occupiedByOther = idx !== fromIdx && slot && slot.hero && !slot._dead;
              if (!occupiedByOther) {
                toIdx = idx;
                break;
              }
            }

            if (toIdx !== fromIdx && boardArr[toIdx] && (!boardArr[toIdx].hero || boardArr[toIdx]._dead)) {
              const toSlot = boardArr[toIdx];
              addLog && addLog(`  > post.moveToFrontmostAvailable moving hero from ${boardName}[${fromIdx}] to ${boardName}[${toIdx}]`);

              toSlot.hero = fromSlot.hero;
              toSlot._dead = false;
              toSlot.effects = fromSlot.effects || [];
              toSlot._castsRemaining = fromSlot._castsRemaining ? { ...fromSlot._castsRemaining } : undefined;
              toSlot._lastAutoCastEnergy = Number.NEGATIVE_INFINITY;
              toSlot.currentEnergy = fromSlot.currentEnergy;
              toSlot.currentHealth = fromSlot.currentHealth;
              toSlot.currentArmor = fromSlot.currentArmor;
              toSlot.currentSpeed = fromSlot.currentSpeed;
              toSlot.currentSpellPower = fromSlot.currentSpellPower;

              try {
                const movedCasts = (Array.isArray(fromSlot.spellCasts) ? fromSlot.spellCasts.map(c => ({ ...c })) : []);
                const newSlot = slotForIndex(boardKey, toIdx);
                for (const mc of movedCasts) {
                  if (!mc || !mc.slot || mc.slot === 'basic') continue;
                  mc.slot = newSlot;
                  try {
                    if (toSlot && toSlot.hero && toSlot.hero.spells && toSlot.hero.spells[newSlot] && toSlot.hero.spells[newSlot].id) {
                      mc.spellId = toSlot.hero.spells[newSlot].id;
                    }
                  } catch (e) {}
                }
                toSlot.spellCasts = (Array.isArray(toSlot.spellCasts) ? toSlot.spellCasts : []).concat(movedCasts);

                if (typeof pendingCasts !== 'undefined' && Array.isArray(pendingCasts)) {
                  const expectedBoard = boardKey;
                  for (const pc of pendingCasts) {
                    if (!pc || !pc.caster || typeof pc.caster.index !== 'number' || pc.caster.boardName !== expectedBoard || Number(pc.caster.index) !== fromIdx) continue;
                    pc.caster.index = toIdx;
                    pc.caster.tile = toSlot;
                    try {
                      const match = movedCasts.find(mc => mc && mc.queuedId === (pc.payload && pc.payload.queuedId));
                      if (match && match.slot && match.slot !== 'basic') {
                        pc.payload.slot = match.slot;
                        pc.payload.spellId = match.spellId;
                      }
                    } catch (e) {}
                  }
                }

                if (typeof pendingCastChanges !== 'undefined' && Array.isArray(pendingCastChanges)) {
                  const expectedBoardName = boardKey;
                  for (const ch of pendingCastChanges) {
                    if (!ch || ch.boardName !== expectedBoardName || Number(ch.index) !== fromIdx) continue;
                    ch.index = toIdx;
                  }
                }
              } catch (e) {}

              fromSlot.hero = null;
              fromSlot._dead = false;
              fromSlot.effects = [];
              fromSlot._castsRemaining = undefined;
              fromSlot._lastAutoCastEnergy = undefined;
              fromSlot.currentEnergy = undefined;
              fromSlot.currentHealth = undefined;
              fromSlot.currentArmor = undefined;
              fromSlot.currentSpeed = undefined;
              fromSlot.currentSpellPower = undefined;
              try { fromSlot.spellCasts = []; } catch (e) {}

              try { recomputeModifiers(toSlot); } catch (e) {}
              try { recomputeModifiers(fromSlot); } catch (e) {}
              postImpactOccurred = true;

              try {
                if (typeof onStep === 'function') {
                  onStep({
                    p1Board: cloneArr(cP1), p2Board: cloneArr(cP2), p3Board: cloneArr(cP3),
                    p1Reserve: cloneArr(cR1), p2Reserve: cloneArr(cR2), p3Reserve: cloneArr(cR3),
                    priorityPlayer,
                    lastAction: {
                      type: 'moveToFrontmostAvailable',
                      source: runtimePayload.source || null,
                      from: { board: boardName, index: fromIdx },
                      to: { board: boardName, index: toIdx }
                    }
                  });
                }
              } catch (e) {}

              try {
                const expectedBoardShort = boardName;
                for (let i = tidx + 1; i < targetTokens.length; i++) {
                  const tok = targetTokens[i];
                  if (!tok) continue;
                  if (typeof tok === 'string' && tok.includes(':')) {
                    const [b, idx] = tok.split(':');
                    const tokIdx = parseInt(idx, 10);
                    if (b === expectedBoardShort && tokIdx === fromIdx) {
                      targetTokens[i] = `${b}:${toIdx}`;
                    }
                  } else if (typeof tok === 'object' && tok.board === expectedBoardShort && tok.index === fromIdx) {
                    tok.index = toIdx;
                  }
                }
              } catch (e) {}
            }
          }
        }
      } catch (e) {
        console.error('[moveToFrontmostAvailable] Error:', e);
      }

      // Optional post-processing: move the targeted hero to the furthest available tile from caster
      try {
        const moveFurthest = (per && per.post && per.post.moveToFurthestFromCaster) || (runtimePayload && runtimePayload.post && runtimePayload.post.moveToFurthestFromCaster);
        if (moveFurthest && tref && tref.boardName && src && src.boardName) {
          const boardName = (tref.boardName === 'p1Board') ? 'p1' : (tref.boardName === 'p2Board' ? 'p2' : 'p3');
          const casterBoardName = (src.boardName === 'p1Board') ? 'p1' : (src.boardName === 'p2Board' ? 'p2' : 'p3');
          const boardArr = (boardName === 'p1') ? cP1 : (boardName === 'p2' ? cP2 : cP3);
          const boardKey = boardName === 'p1' ? 'p1Board' : (boardName === 'p2' ? 'p2Board' : 'p3Board');
          const fromIdx = Number(tref.index);
          const fromSlot = boardArr[fromIdx];

          if (fromSlot && fromSlot.hero && !fromSlot._dead && !heldInPlace(fromSlot)) {
            const casterIndex = Number(src.index);
            const casterX = indexToVisualGlobalX(casterIndex, casterBoardName);
            const casterY = indexToVisualRow(casterIndex);

            const candidates = [];
            for (let idx = 0; idx < (boardArr || []).length; idx++) {
              const slot = boardArr[idx];
              if (!slot) continue;
              const occupiedByOther = idx !== fromIdx && slot.hero && !slot._dead;
              if (occupiedByOther) continue;
              const tx = indexToVisualGlobalX(idx, boardName);
              const ty = indexToVisualRow(idx);
              const distance = Math.abs(tx - casterX) + Math.abs(ty - casterY);
              candidates.push({ idx, distance });
            }

            candidates.sort((a, b) => (b.distance - a.distance) || (a.idx - b.idx));
            const toIdx = candidates.length > 0 ? Number(candidates[0].idx) : fromIdx;

            if (toIdx !== fromIdx && boardArr[toIdx] && (!boardArr[toIdx].hero || boardArr[toIdx]._dead)) {
              const toSlot = boardArr[toIdx];
              addLog && addLog(`  > post.moveToFurthestFromCaster moving hero from ${boardName}[${fromIdx}] to ${boardName}[${toIdx}]`);

              toSlot.hero = fromSlot.hero;
              toSlot._dead = false;
              toSlot.effects = fromSlot.effects || [];
              toSlot._castsRemaining = fromSlot._castsRemaining ? { ...fromSlot._castsRemaining } : undefined;
              toSlot._lastAutoCastEnergy = Number.NEGATIVE_INFINITY;
              toSlot.currentEnergy = fromSlot.currentEnergy;
              toSlot.currentHealth = fromSlot.currentHealth;
              toSlot.currentArmor = fromSlot.currentArmor;
              toSlot.currentSpeed = fromSlot.currentSpeed;
              toSlot.currentSpellPower = fromSlot.currentSpellPower;

              try {
                const movedCasts = (Array.isArray(fromSlot.spellCasts) ? fromSlot.spellCasts.map(c => ({ ...c })) : []);
                const newSlot = slotForIndex(boardKey, toIdx);
                for (const mc of movedCasts) {
                  if (!mc || !mc.slot || mc.slot === 'basic') continue;
                  mc.slot = newSlot;
                  try {
                    if (toSlot && toSlot.hero && toSlot.hero.spells && toSlot.hero.spells[newSlot] && toSlot.hero.spells[newSlot].id) {
                      mc.spellId = toSlot.hero.spells[newSlot].id;
                    }
                  } catch (e) {}
                }
                toSlot.spellCasts = (Array.isArray(toSlot.spellCasts) ? toSlot.spellCasts : []).concat(movedCasts);

                if (typeof pendingCasts !== 'undefined' && Array.isArray(pendingCasts)) {
                  const expectedBoard = boardKey;
                  for (const pc of pendingCasts) {
                    if (!pc || !pc.caster || typeof pc.caster.index !== 'number' || pc.caster.boardName !== expectedBoard || Number(pc.caster.index) !== fromIdx) continue;
                    pc.caster.index = toIdx;
                    pc.caster.tile = toSlot;
                    try {
                      const match = movedCasts.find(mc => mc && mc.queuedId === (pc.payload && pc.payload.queuedId));
                      if (match && match.slot && match.slot !== 'basic') {
                        pc.payload.slot = match.slot;
                        pc.payload.spellId = match.spellId;
                      }
                    } catch (e) {}
                  }
                }

                if (typeof pendingCastChanges !== 'undefined' && Array.isArray(pendingCastChanges)) {
                  const expectedBoardName = boardKey;
                  for (const ch of pendingCastChanges) {
                    if (!ch || ch.boardName !== expectedBoardName || Number(ch.index) !== fromIdx) continue;
                    ch.index = toIdx;
                  }
                }
              } catch (e) {}

              fromSlot.hero = null;
              fromSlot._dead = false;
              fromSlot.effects = [];
              fromSlot._castsRemaining = undefined;
              fromSlot._lastAutoCastEnergy = undefined;
              fromSlot.currentEnergy = undefined;
              fromSlot.currentHealth = undefined;
              fromSlot.currentArmor = undefined;
              fromSlot.currentSpeed = undefined;
              fromSlot.currentSpellPower = undefined;
              try { fromSlot.spellCasts = []; } catch (e) {}

              try { recomputeModifiers(toSlot); } catch (e) {}
              try { recomputeModifiers(fromSlot); } catch (e) {}
              postImpactOccurred = true;

              try {
                if (typeof onStep === 'function') {
                  onStep({
                    p1Board: cloneArr(cP1), p2Board: cloneArr(cP2), p3Board: cloneArr(cP3),
                    p1Reserve: cloneArr(cR1), p2Reserve: cloneArr(cR2), p3Reserve: cloneArr(cR3),
                    priorityPlayer,
                    lastAction: {
                      type: 'moveToFurthestFromCaster',
                      source: runtimePayload.source || null,
                      from: { board: boardName, index: fromIdx },
                      to: { board: boardName, index: toIdx }
                    }
                  });
                }
              } catch (e) {}

              try {
                const expectedBoardShort = boardName;
                for (let i = tidx + 1; i < targetTokens.length; i++) {
                  const tok = targetTokens[i];
                  if (!tok) continue;
                  if (typeof tok === 'string' && tok.includes(':')) {
                    const [b, idx] = tok.split(':');
                    const tokIdx = parseInt(idx, 10);
                    if (b === expectedBoardShort && tokIdx === fromIdx) {
                      targetTokens[i] = `${b}:${toIdx}`;
                    }
                  } else if (typeof tok === 'object' && tok.board === expectedBoardShort && tok.index === fromIdx) {
                    tok.index = toIdx;
                  }
                }
              } catch (e) {}
            }
          }
        }
      } catch (e) {
        console.error('[moveToFurthestFromCaster] Error:', e);
      }

      // Optional post-processing: move targeted hero to first open tile in reverse book order
      try {
        const moveReverseBook = (per && per.post && per.post.moveToFirstOpenReverseBook) || (runtimePayload && runtimePayload.post && runtimePayload.post.moveToFirstOpenReverseBook);
        if (moveReverseBook && tref && tref.boardName) {
          const boardName = (tref.boardName === 'p1Board') ? 'p1' : (tref.boardName === 'p2Board' ? 'p2' : 'p3');
          const boardArr = (boardName === 'p1') ? cP1 : (boardName === 'p2' ? cP2 : cP3);
          const boardKey = boardName === 'p1' ? 'p1Board' : (boardName === 'p2' ? 'p2Board' : 'p3Board');
          const fromIdx = Number(tref.index);
          const fromSlot = boardArr[fromIdx];
          if (fromSlot && fromSlot.hero && !fromSlot._dead && !heldInPlace(fromSlot)) {
            const reverseOrder = boardName === 'p2'
              ? [2, 5, 8, 1, 4, 7, 0, 3, 6]
              : (boardName === 'p3' ? [8, 7, 6, 5, 4, 3, 2, 1, 0] : [6, 3, 0, 7, 4, 1, 8, 5, 2]);
            let toIdx = fromIdx;
            for (const idx of reverseOrder) {
              const slot = boardArr[idx];
              if (idx !== fromIdx && slot && (!slot.hero || slot._dead)) {
                toIdx = idx;
                break;
              }
            }

            if (toIdx !== fromIdx && boardArr[toIdx] && (!boardArr[toIdx].hero || boardArr[toIdx]._dead)) {
              const toSlot = boardArr[toIdx];
              addLog && addLog(`  > post.moveToFirstOpenReverseBook moving hero from ${boardName}[${fromIdx}] to ${boardName}[${toIdx}]`);

              toSlot.hero = fromSlot.hero;
              toSlot._dead = false;
              toSlot.effects = fromSlot.effects || [];
              toSlot._castsRemaining = fromSlot._castsRemaining ? { ...fromSlot._castsRemaining } : undefined;
              toSlot._lastAutoCastEnergy = Number.NEGATIVE_INFINITY;
              toSlot.currentEnergy = fromSlot.currentEnergy;
              toSlot.currentHealth = fromSlot.currentHealth;
              toSlot.currentArmor = fromSlot.currentArmor;
              toSlot.currentSpeed = fromSlot.currentSpeed;
              toSlot.currentSpellPower = fromSlot.currentSpellPower;

              try {
                const movedCasts = (Array.isArray(fromSlot.spellCasts) ? fromSlot.spellCasts.map(c => ({ ...c })) : []);
                const newSlot = slotForIndex(boardKey, toIdx);
                for (const mc of movedCasts) {
                  if (!mc || !mc.slot || mc.slot === 'basic') continue;
                  mc.slot = newSlot;
                  try {
                    if (toSlot && toSlot.hero && toSlot.hero.spells && toSlot.hero.spells[newSlot] && toSlot.hero.spells[newSlot].id) {
                      mc.spellId = toSlot.hero.spells[newSlot].id;
                    }
                  } catch (e) {}
                }
                toSlot.spellCasts = (Array.isArray(toSlot.spellCasts) ? toSlot.spellCasts : []).concat(movedCasts);

                if (typeof pendingCasts !== 'undefined' && Array.isArray(pendingCasts)) {
                  const expectedBoard = boardKey;
                  for (const pc of pendingCasts) {
                    if (!pc || !pc.caster || typeof pc.caster.index !== 'number' || pc.caster.boardName !== expectedBoard || Number(pc.caster.index) !== fromIdx) continue;
                    pc.caster.index = toIdx;
                    pc.caster.tile = toSlot;
                    try {
                      const match = movedCasts.find(mc => mc && mc.queuedId === (pc.payload && pc.payload.queuedId));
                      if (match && match.slot && match.slot !== 'basic') {
                        pc.payload.slot = match.slot;
                        pc.payload.spellId = match.spellId;
                      }
                    } catch (e) {}
                  }
                }

                if (typeof pendingCastChanges !== 'undefined' && Array.isArray(pendingCastChanges)) {
                  const expectedBoardName = boardKey;
                  for (const ch of pendingCastChanges) {
                    if (!ch || ch.boardName !== expectedBoardName || Number(ch.index) !== fromIdx) continue;
                    ch.index = toIdx;
                  }
                }
              } catch (e) {}

              fromSlot.hero = null;
              fromSlot._dead = false;
              fromSlot.effects = [];
              fromSlot._castsRemaining = undefined;
              fromSlot._lastAutoCastEnergy = undefined;
              fromSlot.currentEnergy = undefined;
              fromSlot.currentHealth = undefined;
              fromSlot.currentArmor = undefined;
              fromSlot.currentSpeed = undefined;
              fromSlot.currentSpellPower = undefined;
              try { fromSlot.spellCasts = []; } catch (e) {}

              try { recomputeModifiers(toSlot); } catch (e) {}
              try { recomputeModifiers(fromSlot); } catch (e) {}
              postImpactOccurred = true;

              try {
                if (typeof onStep === 'function') {
                  onStep({
                    p1Board: cloneArr(cP1), p2Board: cloneArr(cP2), p3Board: cloneArr(cP3),
                    p1Reserve: cloneArr(cR1), p2Reserve: cloneArr(cR2), p3Reserve: cloneArr(cR3),
                    priorityPlayer,
                    lastAction: {
                      type: 'moveToFirstOpenReverseBook',
                      source: runtimePayload.source || null,
                      from: { board: boardName, index: fromIdx },
                      to: { board: boardName, index: toIdx }
                    }
                  });
                }
              } catch (e) {}

              try {
                const expectedBoardShort = boardName;
                for (let i = tidx + 1; i < targetTokens.length; i++) {
                  const tok = targetTokens[i];
                  if (!tok) continue;
                  if (typeof tok === 'string' && tok.includes(':')) {
                    const [b, idx] = tok.split(':');
                    const tokIdx = parseInt(idx, 10);
                    if (b === expectedBoardShort && tokIdx === fromIdx) {
                      targetTokens[i] = `${b}:${toIdx}`;
                    }
                  } else if (typeof tok === 'object' && tok.board === expectedBoardShort && tok.index === fromIdx) {
                    tok.index = toIdx;
                  }
                }
              } catch (e) {}
            }
          }
        }
      } catch (e) {
        console.error('[moveToFirstOpenReverseBook] Error:', e);
      }

      // Optional post-processing: move all heroes in each column back as far as possible
      try {
        const moveAll = (per && per.post && per.post.moveAllBack) || (runtimePayload && runtimePayload.post && runtimePayload.post.moveAllBack);
        const boardName = (tref && tref.boardName === 'p1Board') ? 'p1' : (tref && tref.boardName === 'p2Board' ? 'p2' : 'p3');
        if (moveAll && tref && tref.boardName && !moveAllBackApplied.has(boardName)) {
          moveAllBackApplied.add(boardName);
          const boardArr = (boardName === 'p1') ? cP1 : (boardName === 'p2' ? cP2 : cP3);
          const boardKey = boardName === 'p1' ? 'p1Board' : (boardName === 'p2' ? 'p2Board' : 'p3Board');
          const redirectedSingleTarget = !!(tdesc && typeof tdesc === 'object' && tdesc._redirectedMultiTarget);
          addLog && addLog(`  > post.moveAllBack triggered on ${tref.boardName}[${tref.index}]`);
          if (redirectedSingleTarget) {
            const fromIdx = Number(tref.index);
            const fromSlot = boardArr[fromIdx];
            if (fromSlot && fromSlot.hero && !fromSlot._dead && !heldInPlace(fromSlot)) {
              const col = indexToColumn(fromIdx, boardName);
              const indices = columnIndicesForBoard(col, boardName);
              let toIdx = fromIdx;
              for (let i = indices.length - 1; i >= 0; i--) {
                const candidate = indices[i];
                const slot = boardArr[candidate];
                if (candidate === fromIdx || !slot || !slot.hero || slot._dead) {
                  toIdx = candidate;
                  break;
                }
              }
              if (toIdx !== fromIdx && boardArr[toIdx] && (!boardArr[toIdx].hero || boardArr[toIdx]._dead)) {
                const toSlot = boardArr[toIdx];
                toSlot.hero = fromSlot.hero;
                toSlot._dead = false;
                toSlot.effects = fromSlot.effects || [];
                toSlot._castsRemaining = fromSlot._castsRemaining ? { ...fromSlot._castsRemaining } : undefined;
                toSlot._lastAutoCastEnergy = Number.NEGATIVE_INFINITY;
                toSlot.currentEnergy = fromSlot.currentEnergy;
                toSlot.currentHealth = fromSlot.currentHealth;
                toSlot.currentArmor = fromSlot.currentArmor;
                toSlot.currentSpeed = fromSlot.currentSpeed;
                toSlot.currentSpellPower = fromSlot.currentSpellPower;
                try {
                  const movedCasts = (Array.isArray(fromSlot.spellCasts) ? fromSlot.spellCasts.map(c => ({ ...c })) : []);
                  const newSlot = slotForIndex(boardKey, toIdx);
                  for (const mc of movedCasts) {
                    if (mc && mc.slot && mc.slot !== 'basic') mc.slot = newSlot;
                    try { if (toSlot && toSlot.hero && toSlot.hero.spells && toSlot.hero.spells[newSlot] && toSlot.hero.spells[newSlot].id) mc.spellId = toSlot.hero.spells[newSlot].id; } catch (e) {}
                  }
                  toSlot.spellCasts = movedCasts;
                  pruneInvalidQueuedCastsForCurrentSlot(toSlot, boardKey, toIdx);
                } catch (e) {}
                followMovedHeroes(boardKey, new Map([[fromIdx, toIdx]]));
                fromSlot.hero = null;
                fromSlot._dead = false;
                fromSlot.effects = [];
                fromSlot._castsRemaining = undefined;
                fromSlot._lastAutoCastEnergy = undefined;
                fromSlot.currentEnergy = undefined;
                fromSlot.currentHealth = undefined;
                fromSlot.currentArmor = undefined;
                fromSlot.currentSpeed = undefined;
                fromSlot.currentSpellPower = undefined;
                try { fromSlot.spellCasts = []; } catch (e) {}
                postImpactOccurred = true;
                addLog && addLog(`  > post.moveAllBack redirected: moved ${boardName}[${fromIdx}] -> ${boardName}[${toIdx}]`);
              } else {
                addLog && addLog(`  > post.moveAllBack redirected: ${boardName}[${fromIdx}] already at backmost available tile`);
              }
            }
          } else {
            for (let col = 0; col < 3; col++) {
              const indices = columnIndicesForBoard(col, boardName); // front->middle->back
              const heroIndices = indices.filter(i => boardArr[i] && boardArr[i].hero && !boardArr[i]._dead && !heldInPlace(boardArr[i]));
              // Shackled heroes keep their tile; the others pack around them.
              const movableTiles = indices.filter(i => !(boardArr[i] && boardArr[i].hero && !boardArr[i]._dead && heldInPlace(boardArr[i])));
              const n = heroIndices.length;
              if (n === 0) continue;
              const dest = movableTiles.slice(movableTiles.length - n);
              const columnMoved = heroIndices.some((idx, pos) => idx !== dest[pos]);
              // capture entries
              const entries = heroIndices.map(i => {
                const s = boardArr[i];
                return {
                  fromIdx: i,
                  data: {
                    hero: s.hero && { ...s.hero },
                    effects: Array.isArray(s.effects) ? s.effects.map(e => ({ ...e })) : [],
                    _castsRemaining: s._castsRemaining ? { ...s._castsRemaining } : undefined,
                    _lastAutoCastEnergy: s._lastAutoCastEnergy,
                    currentEnergy: s.currentEnergy,
                    currentHealth: s.currentHealth,
                    currentArmor: s.currentArmor,
                    currentSpeed: s.currentSpeed,
                    currentSpellPower: s.currentSpellPower,
                    spellCasts: Array.isArray(s.spellCasts) ? s.spellCasts.map(c => ({ ...c })) : []
                  }
                };
              });
              // clear sources
              for (const e of entries) {
                try {
                  const fs = boardArr[e.fromIdx];
                  fs.hero = null; fs._dead = false; fs.effects = []; fs._castsRemaining = undefined; fs._lastAutoCastEnergy = undefined;
                  fs.currentEnergy = undefined; fs.currentHealth = undefined; fs.currentArmor = undefined; fs.currentSpeed = undefined; fs.currentSpellPower = undefined;
                  try { fs.spellCasts = []; } catch (ee) {}
                  try { recomputeModifiers(fs); } catch (ee) {}
                } catch (ee) {}
              }
              // place into destinations preserving order
              for (let j = 0; j < entries.length; j++) {
                const toIdx = dest[j];
                const ent = entries[j];
                const toSlot = boardArr[toIdx];
                const d = ent.data;
                toSlot.hero = d.hero;
                toSlot._dead = false;
                toSlot.effects = d.effects || [];
                toSlot._castsRemaining = d._castsRemaining ? { ...d._castsRemaining } : undefined;
                // Reset _lastAutoCastEnergy so auto-cast will re-evaluate the moved hero
                // at their new position (new row = new spell slot with potentially different cost)
                toSlot._lastAutoCastEnergy = Number.NEGATIVE_INFINITY;
                toSlot.currentEnergy = d.currentEnergy;
                toSlot.currentHealth = d.currentHealth;
                toSlot.currentArmor = d.currentArmor;
                toSlot.currentSpeed = d.currentSpeed;
                toSlot.currentSpellPower = d.currentSpellPower;
                try {
                  const movedCasts = (Array.isArray(d.spellCasts) ? d.spellCasts.map(c => ({ ...c })) : []);
                  const newSlot = slotForIndex(boardKey, toIdx);
                  for (const mc of movedCasts) {
                    if (mc && mc.slot && mc.slot !== 'basic') mc.slot = newSlot;
                    try { if (toSlot && toSlot.hero && toSlot.hero.spells && toSlot.hero.spells[newSlot] && toSlot.hero.spells[newSlot].id) mc.spellId = toSlot.hero.spells[newSlot].id; } catch (e) {}
                  }
                  toSlot.spellCasts = (Array.isArray(toSlot.spellCasts) ? toSlot.spellCasts : []).concat(movedCasts);
                  pruneInvalidQueuedCastsForCurrentSlot(toSlot, boardKey, toIdx);
                  if (movedCasts.length > 0) addLog && addLog(`  > Moved ${movedCasts.length} queued cast(s) into ${boardName}[${toIdx}] due to moveAllBack`);
                  try {
                    if (typeof pendingCasts !== 'undefined' && Array.isArray(pendingCasts)) {
                      for (const pc of pendingCasts) {
                        if (!pc || !pc.caster || typeof pc.caster.index !== 'number' || !pc.caster.boardName) continue;
                        const expectedBoard = boardKey;
                        if (pc.caster.boardName === expectedBoard && Number(pc.caster.index) === ent.fromIdx) {
                          const match = movedCasts.find(mc => mc && mc.queuedId === (pc.payload && pc.payload.queuedId));
                          if (match) {
                            if (match.slot && match.slot !== 'basic') {
                              pc.payload.slot = match.slot; pc.payload.spellId = match.spellId;
                            }
                          }
                          pc.caster.index = toIdx; pc.caster.tile = toSlot;
                          addLog && addLog(`  > Updated pending cast caster ref from ${boardName}[${ent.fromIdx}] to ${boardName}[${toIdx}]`);
                        }
                      }
                    }
                  } catch (e) {}
                } catch (e) {}
                try { recomputeModifiers(toSlot); } catch (e) {}
              }
              // Damage already queued, and targets still to come, follow the heroes to their new tiles.
              const movedTo = new Map(entries.map((ent, j) => [Number(ent.fromIdx), dest[j]]));
              followMovedHeroes(boardKey, movedTo);
              for (let i = tidx + 1; frontmostPerColumnTokens && i < targetTokens.length; i++) {
                const tok = targetTokens[i];
                if (typeof tok === 'string' && tok.includes(':')) {
                  const [b, idx] = tok.split(':');
                  if (b === boardName && movedTo.has(Number(idx))) targetTokens[i] = `${b}:${movedTo.get(Number(idx))}`;
                } else if (tok && typeof tok === 'object' && tok.board === boardName && movedTo.has(Number(tok.index))) {
                  targetTokens[i] = { ...tok, index: movedTo.get(Number(tok.index)) };
                }
              }
              if (columnMoved) postImpactOccurred = true;
              try { if (typeof onStep === 'function') onStep({ p1Board: cloneArr(cP1), p2Board: cloneArr(cP2), p3Board: cloneArr(cP3), p1Reserve: cloneArr(cR1), p2Reserve: cloneArr(cR2), p3Reserve: cloneArr(cR3), priorityPlayer, lastAction: { type: 'moveAllBack', source: runtimePayload.source || null, column: col } }); } catch (e) {}
            }
          }
        }
      } catch (e) {}

      // Optional post-processing: shift entire target board to caster's right (Table Tilt)
      // P1 caster rightward == visual down, P2 caster rightward == visual up.
      try {
        const tableTiltMove = (per && per.post && per.post.moveAllToCasterRightmostAvailableAndDamageByDistance)
          || (runtimePayload && runtimePayload.post && runtimePayload.post.moveAllToCasterRightmostAvailableAndDamageByDistance);
        const boardName = (tref && tref.boardName === 'p1Board') ? 'p1' : (tref && tref.boardName === 'p2Board' ? 'p2' : 'p3');
        if (tableTiltMove && tref && tref.boardName && !moveAllToCasterRightApplied.has(boardName)) {
          moveAllToCasterRightApplied.add(boardName);
          const boardArr = (boardName === 'p1') ? cP1 : (boardName === 'p2' ? cP2 : cP3);
          const boardKey = boardName === 'p1' ? 'p1Board' : (boardName === 'p2' ? 'p2Board' : 'p3Board');
          const casterSide = (src && src.boardName === 'p1Board') ? 'p1' : ((src && src.boardName === 'p2Board') ? 'p2' : 'p3');
          const direction = casterSide === 'p2' ? -1 : 1;

          addLog && addLog(`  > post.moveAllToCasterRightmostAvailableAndDamageByDistance triggered on ${tref.boardName}[${tref.index}] direction=${direction > 0 ? 'down' : 'up'}`);

          for (let visualCol = 0; visualCol < 3; visualCol++) {
            const indices = [visualCol, visualCol + 3, visualCol + 6]; // visual top -> bottom
            const heroIndices = indices.filter(i => boardArr[i] && boardArr[i].hero && !boardArr[i]._dead && !heldInPlace(boardArr[i]));
            // Shackled heroes keep their tile; the others pack around them.
            const movableTiles = indices.filter(i => !(boardArr[i] && boardArr[i].hero && !boardArr[i]._dead && heldInPlace(boardArr[i])));
            const n = heroIndices.length;
            if (n === 0) continue;

            const dest = direction > 0
              ? movableTiles.slice(movableTiles.length - n)
              : movableTiles.slice(0, n);

            const columnMoved = heroIndices.some((idx, pos) => idx !== dest[pos]);

            const entries = heroIndices.map(i => {
              const s = boardArr[i];
              return {
                fromIdx: i,
                data: {
                  hero: s.hero && { ...s.hero },
                  effects: Array.isArray(s.effects) ? s.effects.map(e => ({ ...e })) : [],
                  _castsRemaining: s._castsRemaining ? { ...s._castsRemaining } : undefined,
                  _lastAutoCastEnergy: s._lastAutoCastEnergy,
                  currentEnergy: s.currentEnergy,
                  currentHealth: s.currentHealth,
                  currentArmor: s.currentArmor,
                  currentSpeed: s.currentSpeed,
                  currentSpellPower: s.currentSpellPower,
                  spellCasts: Array.isArray(s.spellCasts) ? s.spellCasts.map(c => ({ ...c })) : []
                }
              };
            });

            for (const e of entries) {
              try {
                const fs = boardArr[e.fromIdx];
                fs.hero = null;
                fs._dead = false;
                fs.effects = [];
                fs._castsRemaining = undefined;
                fs._lastAutoCastEnergy = undefined;
                fs.currentEnergy = undefined;
                fs.currentHealth = undefined;
                fs.currentArmor = undefined;
                fs.currentSpeed = undefined;
                fs.currentSpellPower = undefined;
                try { fs.spellCasts = []; } catch (ee) {}
                try { recomputeModifiers(fs); } catch (ee) {}
              } catch (ee) {}
            }

            for (let j = 0; j < entries.length; j++) {
              const toIdx = dest[j];
              const ent = entries[j];
              const toSlot = boardArr[toIdx];
              const d = ent.data;

              toSlot.hero = d.hero;
              toSlot._dead = false;
              toSlot.effects = d.effects || [];
              toSlot._castsRemaining = d._castsRemaining ? { ...d._castsRemaining } : undefined;
              toSlot._lastAutoCastEnergy = Number.NEGATIVE_INFINITY;
              toSlot.currentEnergy = d.currentEnergy;
              toSlot.currentHealth = d.currentHealth;
              toSlot.currentArmor = d.currentArmor;
              toSlot.currentSpeed = d.currentSpeed;
              toSlot.currentSpellPower = d.currentSpellPower;

              try {
                const movedCasts = (Array.isArray(d.spellCasts) ? d.spellCasts.map(c => ({ ...c })) : []);
                const newSlot = slotForIndex(boardKey, toIdx);
                for (const mc of movedCasts) {
                  if (mc && mc.slot && mc.slot !== 'basic') mc.slot = newSlot;
                  try { if (toSlot && toSlot.hero && toSlot.hero.spells && toSlot.hero.spells[newSlot] && toSlot.hero.spells[newSlot].id) mc.spellId = toSlot.hero.spells[newSlot].id; } catch (e) {}
                }
                toSlot.spellCasts = (Array.isArray(toSlot.spellCasts) ? toSlot.spellCasts : []).concat(movedCasts);
                pruneInvalidQueuedCastsForCurrentSlot(toSlot, boardKey, toIdx);
                if (movedCasts.length > 0) addLog && addLog(`  > Moved ${movedCasts.length} queued cast(s) into ${boardName}[${toIdx}] due to Table Tilt`);
                try {
                  if (typeof pendingCasts !== 'undefined' && Array.isArray(pendingCasts)) {
                    for (const pc of pendingCasts) {
                      if (!pc || !pc.caster || typeof pc.caster.index !== 'number' || !pc.caster.boardName) continue;
                      const expectedBoard = boardKey;
                      if (pc.caster.boardName === expectedBoard && Number(pc.caster.index) === ent.fromIdx) {
                        const match = movedCasts.find(mc => mc && mc.queuedId === (pc.payload && pc.payload.queuedId));
                        if (match && match.slot && match.slot !== 'basic') {
                          pc.payload.slot = match.slot;
                          pc.payload.spellId = match.spellId;
                        }
                        pc.caster.index = toIdx;
                        pc.caster.tile = toSlot;
                      }
                    }
                  }
                } catch (e) {}
              } catch (e) {}

              try { recomputeModifiers(toSlot); } catch (e) {}

              const movedTiles = Math.abs(Math.floor(toIdx / 3) - Math.floor(ent.fromIdx / 3));
              if (movedTiles > 0) {
                pendingCastChanges.push({
                  boardName: boardKey,
                  index: toIdx,
                  deltaHealth: -movedTiles,
                  amount: movedTiles,
                  source: 'Table Tilt',
                  phase: 'secondary'
                });
                addLog && addLog(`  > Table Tilt queued ${movedTiles} movement damage to ${boardKey}[${toIdx}]`);
                try { triggerEnemyTargetedSpeedPassives(src, { boardName: boardKey, index: toIdx, tile: toSlot }, addLog); } catch (e) {}
              }
            }

            if (columnMoved) postImpactOccurred = true;
            try {
              if (typeof onStep === 'function') {
                onStep({
                  p1Board: cloneArr(cP1), p2Board: cloneArr(cP2), p3Board: cloneArr(cP3),
                  p1Reserve: cloneArr(cR1), p2Reserve: cloneArr(cR2), p3Reserve: cloneArr(cR3),
                  priorityPlayer,
                  lastAction: { type: 'tableTiltMove', source: runtimePayload.source || null, column: visualCol, direction: direction > 0 ? 'down' : 'up' }
                });
              }
            } catch (e) {}
          }
        }
      } catch (e) {}

      // Optional post-processing: reduce the number of casts for the row containing the target
      try {
        const reduceBy = (per && per.post && typeof per.post.reduceRowCastsBy === 'number') ? Number(per.post.reduceRowCastsBy) : (runtimePayload && runtimePayload.post && typeof runtimePayload.post.reduceRowCastsBy === 'number' ? Number(runtimePayload.post.reduceRowCastsBy) : 0);
        if (reduceBy && tref && tref.boardName) {
          const boardName = (tref.boardName === 'p1Board') ? 'p1' : (tref.boardName === 'p2Board' ? 'p2' : 'p3');
          const boardArr = (boardName === 'p1') ? cP1 : (boardName === 'p2' ? cP2 : cP3);
          const row = indexToRow(tref.index, boardName);
          const slotKey = row === 0 ? 'front' : (row === 1 ? 'middle' : 'back');
          addLog && addLog(`  > post.reduceRowCastsBy ${reduceBy} on ${tref.boardName}[${tref.index}] (row ${row}, slot ${slotKey})`);
          const pruneQueuedCastsForSlot = (slotTile, slotBoardKey, slotIndex, slotName) => {
            if (!slotTile || !Array.isArray(slotTile.spellCasts) || slotTile.spellCasts.length === 0) return;
            let allowed = Math.max(0, Number(slotTile._castsRemaining ? slotTile._castsRemaining[slotName] || 0 : 0));
            const kept = [];
            const removedQueuedIds = new Set();
            slotTile.spellCasts.forEach(sc => {
              if (!sc) return;
              if (sc.slot !== slotName) {
                kept.push(sc);
                return;
              }
              if (allowed > 0) {
                kept.push(sc);
                allowed -= 1;
                return;
              }
              if (typeof sc.queuedId !== 'undefined') removedQueuedIds.add(sc.queuedId);
            });
            if (removedQueuedIds.size > 0) {
              slotTile.spellCasts = kept;
              if (typeof pendingCasts !== 'undefined' && Array.isArray(pendingCasts)) {
                pendingCasts = pendingCasts.filter(pc => {
                  if (!pc || !pc.caster || !pc.payload) return true;
                  if (pc.caster.boardName !== slotBoardKey || Number(pc.caster.index) !== slotIndex) return true;
                  if (pc.payload.slot !== slotName) return true;
                  if (typeof pc.payload.queuedId === 'undefined') return true;
                  return !removedQueuedIds.has(pc.payload.queuedId);
                });
              }
            }
          };
          // Only the hero hit loses the cast, for the row it stands in (Slap).
          for (const idx of [Number(tref.index)]) {
            const slot = boardArr[idx];
            if (!slot || !slot.hero || slot._dead) continue;
            if (!slot._castsRemaining) {
              const sp = slot.hero.spells || {};
              slot._castsRemaining = {
                front: sp.front ? (sp.front.casts || 0) : 0,
                middle: sp.middle ? (sp.middle.casts || 0) : 0,
                back: sp.back ? (sp.back.casts || 0) : 0,
              };
            }
            const before = Number(slot._castsRemaining[slotKey] || 0);
            slot._castsRemaining[slotKey] = Math.max(0, before - reduceBy);
            addLog && addLog(`  > Reduced ${boardName}[${idx}]._castsRemaining.${slotKey} ${before} -> ${slot._castsRemaining[slotKey]}`);
            pruneQueuedCastsForSlot(slot, (boardName === 'p1') ? 'p1Board' : (boardName === 'p2' ? 'p2Board' : 'p3Board'), idx, slotKey);
            // Emit a small onStep to update visuals
            try { if (typeof onStep === 'function') onStep({ p1Board: cloneArr(cP1), p2Board: cloneArr(cP2), p3Board: cloneArr(cP3), p1Reserve: cloneArr(cR1), p2Reserve: cloneArr(cR2), p3Reserve: cloneArr(cR3), priorityPlayer, lastAction: { type: 'reduceRowCasts', board: boardName, index: idx, slot: slotKey, before, after: slot._castsRemaining[slotKey] } }); } catch (e) {}
          }
        }
      } catch (e) {}

      // Optional post-processing: increase the number of casts for the row containing the target
      try {
        const increaseBy = (per && per.post && typeof per.post.increaseRowCastsBy === 'number') ? Number(per.post.increaseRowCastsBy) : (runtimePayload && runtimePayload.post && typeof runtimePayload.post.increaseRowCastsBy === 'number' ? Number(runtimePayload.post.increaseRowCastsBy) : 0);
        if (increaseBy && tref && tref.boardName) {
          const boardName = (tref.boardName === 'p1Board') ? 'p1' : (tref.boardName === 'p2Board' ? 'p2' : 'p3');
          const boardArr = (boardName === 'p1') ? cP1 : (boardName === 'p2' ? cP2 : cP3);
          const row = indexToRow(tref.index, boardName);
          const slotKey = row === 0 ? 'front' : (row === 1 ? 'middle' : 'back');
          addLog && addLog(`  > post.increaseRowCastsBy ${increaseBy} on ${tref.boardName}[${tref.index}] (row ${row}, slot ${slotKey})`);
          const map = (boardName === 'p1') ? [2,5,8,1,4,7,0,3,6] : (boardName === 'p2' ? [6,3,0,7,4,1,8,5,2] : [0,1,2,3,4,5,6,7,8]);
          for (const idx of map) {
            const r = indexToRow(idx, boardName);
            if (r !== row) continue;
            const slot = boardArr[idx];
            if (!slot || !slot.hero) continue;
            if (!slot._castsRemaining) slot._castsRemaining = { front: 0, middle: 0, back: 0 };
            const before = Number(slot._castsRemaining[slotKey] || 0);
            slot._castsRemaining[slotKey] = before + increaseBy;
            slot.spellCasts = [];
            slot._lastAutoCastEnergy = Number.NEGATIVE_INFINITY;
            addLog && addLog(`  > Increased ${boardName}[${idx}]._castsRemaining.${slotKey} ${before} -> ${slot._castsRemaining[slotKey]}`);
            try { if (typeof onStep === 'function') onStep({ p1Board: cloneArr(cP1), p2Board: cloneArr(cP2), p3Board: cloneArr(cP3), p1Reserve: cloneArr(cR1), p2Reserve: cloneArr(cR2), p3Reserve: cloneArr(cR3), priorityPlayer, lastAction: { type: 'increaseRowCasts', board: boardName, index: idx, slot: slotKey, before, after: slot._castsRemaining[slotKey] } }); } catch (e) {}
          }
        }
      } catch (e) {}

      // Optional post-processing: increase casts for only the targeted hero's active row slot
      try {
        const increaseBySingle = (per && per.post && typeof per.post.increaseCastsBy === 'number') ? Number(per.post.increaseCastsBy) : (runtimePayload && runtimePayload.post && typeof runtimePayload.post.increaseCastsBy === 'number' ? Number(runtimePayload.post.increaseCastsBy) : 0);
        if (increaseBySingle && tref && tref.boardName && tref.tile && tref.tile.hero) {
          const boardName = (tref.boardName === 'p1Board') ? 'p1' : (tref.boardName === 'p2Board' ? 'p2' : 'p3');
          const row = indexToRow(tref.index, boardName);
          const slotKey = row === 0 ? 'front' : (row === 1 ? 'middle' : 'back');
          if (!tref.tile._castsRemaining) tref.tile._castsRemaining = { front: 0, middle: 0, back: 0 };
          const before = Number(tref.tile._castsRemaining[slotKey] || 0);
          tref.tile._castsRemaining[slotKey] = before + increaseBySingle;
          tref.tile.spellCasts = [];
          tref.tile._lastAutoCastEnergy = Number.NEGATIVE_INFINITY;
          addLog && addLog(`  > post.increaseCastsBy ${increaseBySingle} on ${tref.boardName}[${tref.index}] slot ${slotKey}: ${before} -> ${tref.tile._castsRemaining[slotKey]}`);
          try { if (typeof onStep === 'function') onStep({ p1Board: cloneArr(cP1), p2Board: cloneArr(cP2), p3Board: cloneArr(cP3), p1Reserve: cloneArr(cR1), p2Reserve: cloneArr(cR2), p3Reserve: cloneArr(cR3), priorityPlayer, lastAction: { type: 'increaseCasts', board: boardName, index: tref.index, slot: slotKey, before, after: tref.tile._castsRemaining[slotKey] } }); } catch (e) {}
        }
      } catch (e) {}

      try {
        const movementSnapshotAfter = snapshotHeroLocations();
        movementSnapshotBefore.forEach((beforeLoc, key) => {
          const afterLoc = movementSnapshotAfter.get(key);
          if (!afterLoc) return;
          if (beforeLoc.boardName === afterLoc.boardName && Number(beforeLoc.index) === Number(afterLoc.index)) return;
          if (!movedHeroLocationsThisCast.some(loc => loc && loc.boardName === afterLoc.boardName && Number(loc.index) === Number(afterLoc.index))) {
            movedHeroLocationsThisCast.push({ boardName: afterLoc.boardName, index: Number(afterLoc.index) });
          }
          queuePayTheTollDamageForLocation(afterLoc, 'secondary');
        });
      } catch (e) {}
    });

    // Optional deferred conditional secondary: queue after all primary targets resolve.
    try {
      if (!conditionalSecondaryQueued && deferredConditionalSecondaryShouldQueue && deferredConditionalSecondarySpec && src) {
        addLog && addLog('  > conditionalSecondaryOnWouldKill (deferred): queuing secondary after primary sequence');
        const bonusOptions = (runtimePayload && runtimePayload._bonusOptions) ? runtimePayload._bonusOptions : {};
        const secRuntime = buildPayloadFromSpec(deferredConditionalSecondarySpec, src, { p1Board: cP1, p2Board: cP2, p3Board: cP3, p1Reserve: cR1, p2Reserve: cR2, p3Reserve: cR3 }, null, bonusOptions);
        secRuntime.source = `${src.boardName}[${src.index}]`;
        for (let si = 0; si < (secRuntime.targets || []).length; si++) {
          const st = secRuntime.targets[si];
          const stRef = findTileInBoards(st, cP1, cP2, cP3, cR1, cR2, cR3);
          try { triggerEnemyTargetedSpeedPassives(src, stRef, addLog); } catch (e) {}
          const sper = (secRuntime && Array.isArray(secRuntime.perTargetPayloads) && secRuntime.perTargetPayloads[si]) ? { ...secRuntime, ...secRuntime.perTargetPayloads[si] } : secRuntime;
          if (sper && sper.action) {
            const applied2 = applyPayloadToTarget({ ...sper, source: sper.source || secRuntime.source }, stRef, addLog, { p1Board: cP1, p2Board: cP2, p3Board: cP3, p1Reserve: cR1, p2Reserve: cR2, p3Reserve: cR3 }, onStep, false);
            if (applied2 && applied2.type === 'damage') pendingCastChanges.push({ why: applied2.why, boardName: stRef && stRef.boardName, index: stRef && stRef.index, deltaHealth: -Number(applied2.amount || 0), amount: Number(applied2.amount || 0), deltaEnergy: Number(applied2.deltaEnergy || 0), source: sper && sper.source || secRuntime.source, phase: 'secondary', voidShieldApplied: !!(applied2 && applied2.voidShieldApplied) });
            if (applied2 && applied2.type === 'heal') pendingCastChanges.push({ why: applied2.why, boardName: stRef && stRef.boardName, index: stRef && stRef.index, deltaHealth: Number(applied2.amount || 0), amount: Number(applied2.amount || 0), deltaEnergy: Number(applied2.deltaEnergy || 0), phase: 'secondary' });
            actionResults.push({ target: stRef, applied: applied2, effectsApplied: [], phase: 'secondary' });
          }
        }
        conditionalSecondaryQueued = true;
      }
    } catch (e) {}

    try {
      const passiveList = (src && src.tile && Array.isArray(src.tile._passives))
        ? src.tile._passives
        : (src && src.tile && src.tile.hero && Array.isArray(src.tile.hero.passives) ? src.tile.hero.passives : []);
      const lifesteal = (passiveList || []).find(p => p && p.name === 'Lifesteal');
      if (lifesteal && lifestealDamagedEnemyCount > 0) {
        const healPer = Math.max(1, Number(lifesteal.healPerDamagedEnemy || 1));
        const totalHeal = lifestealDamagedEnemyCount * healPer;
        pendingCastChanges.push({ boardName: src.boardName, index: src.index, deltaHealth: totalHeal, amount: totalHeal, phase: 'secondary' });
        addLog && addLog(`  > Lifesteal: queued heal ${totalHeal} to ${src.boardName}[${src.index}] (${lifestealDamagedEnemyCount} damaged enemies)`);
      }

      const bloodSuck = (passiveList || []).find(p => p && (p.name === 'Blood Suck' || p.healPerEnemyTargetWithEffect));
      if (bloodSuck && bloodSuckTargetedEnemyWithBleedCount > 0) {
        const healPer = Math.max(1, Number(bloodSuck.healPerEnemyTargetWithEffect || 2));
        const totalHeal = bloodSuckTargetedEnemyWithBleedCount * healPer;
        pendingCastChanges.push({ boardName: src.boardName, index: src.index, deltaHealth: totalHeal, amount: totalHeal, phase: 'secondary' });
        addLog && addLog(`  > Blood Suck: queued heal ${totalHeal} to ${src.boardName}[${src.index}] (${bloodSuckTargetedEnemyWithBleedCount} bleeding enemy targets)`);
      }
    } catch (e) {}

    // Herbs: the caster heals for each negative effect removed
    try {
      const healPer = Number((runtimePayload && runtimePayload.post && runtimePayload.post.healCasterPerRemoved) || 0);
      if (healPer > 0 && removedDebuffCount > 0) {
        const totalHeal = removedDebuffCount * healPer;
        pendingCastChanges.push({ boardName: src.boardName, index: src.index, deltaHealth: totalHeal, amount: totalHeal, phase: 'secondary' });
        addLog && addLog(`  > Queued heal ${totalHeal} to ${src.boardName}[${src.index}] (${removedDebuffCount} negative effects removed)`);
      }
    } catch (e) {}

    if (firstStrikeActive && src && src.tile) {
      src.tile._towerFirstStrikeUsed = true;
    }

    // Warm-Up: after first cast each round, gain +1 Energy
    try {
      if (src && src.tile && src.tile.hero && src.tile.hero._towerWarmUp && !src.tile._towerWarmUpUsedRound) {
        pendingCastChanges.push({ boardName: src.boardName, index: src.index, deltaEnergy: 1, phase: 'secondary' });
        src.tile._towerWarmUpUsedRound = true;
        addLog && addLog(`  > Warm-Up: queued +1 energy to ${src.boardName}[${src.index}]`);
      }
    } catch (e) {}

    // Momentum: each cast grants +1 Speed, max +2 per battle
    try {
      if (src && src.tile && src.tile.hero && src.tile.hero._towerMomentum) {
        const gains = Number(src.tile._towerMomentumGains || 0);
        if (gains < 2) {
          src.tile._towerMomentumGains = gains + 1;
          src.tile.hero.speed = (src.tile.hero.speed || 0) + 1;
          src.tile.currentSpeed = (src.tile.currentSpeed || src.tile.hero.speed || 0) + 1;
          try { recomputeModifiers(src.tile); } catch (e) {}
          addLog && addLog(`  > Momentum: ${src.boardName}[${src.index}] speed +1 (${src.tile._towerMomentumGains}/2)`);
        }
      }
    } catch (e) {}

    // Echo Caster: first cast each round grants +1 casts for that row next round
    try {
      if (src && src.tile && src.tile.hero && src.tile.hero._towerEchoCaster && !src.tile._towerEchoCasterUsedRound) {
        const side = String(src.boardName || '').startsWith('p1') ? 'p1' : (String(src.boardName || '').startsWith('p2') ? 'p2' : 'p3');
        const row = indexToRow(src.index, side);
        const slotKey = row === 0 ? 'front' : (row === 1 ? 'middle' : 'back');
        src.tile._towerEchoCasterPending = slotKey;
        src.tile._towerEchoCasterUsedRound = true;
        addLog && addLog(`  > Echo Caster: queued +1 ${slotKey} casts next round for ${src.boardName}[${src.index}]`);
      }
    } catch (e) {}

    // Apply tower special augments (e.g., Vampiric) based on damage dealt this cast.
    try {
      const casterHero = src && src.tile && src.tile.hero ? src.tile.hero : null;
      const sourceKey = runtimePayload && runtimePayload.source ? runtimePayload.source : null;
      const vampiricPercent = healingAugmentsActive
        ? Number((casterHero && (casterHero._towerVampiricPercent != null)) ? casterHero._towerVampiricPercent : (casterHero && casterHero._towerVampiric ? 0.25 : 0))
        : 0;
      if (casterHero && vampiricPercent > 0 && sourceKey && Array.isArray(pendingCastChanges)) {
        const totalDamage = pendingCastChanges
          .filter(ch => ch && ch.source === sourceKey && typeof ch.deltaHealth === 'number' && Number(ch.deltaHealth) < 0)
          .reduce((sum, ch) => sum + Math.abs(Number(ch.amount || ch.deltaHealth || 0)), 0);
        const healAmt = Math.floor(totalDamage * vampiricPercent);
        if (healAmt > 0 && src && src.boardName) {
          pendingCastChanges.push({ boardName: src.boardName, index: src.index, deltaHealth: healAmt, amount: healAmt, phase: 'secondary' });
        }
      }
    } catch (e) {}

    // Decrement the caster's remaining-casts for the slot at resolution time.
    try {
      const isTowerBonusCast = !!(cast && cast.payload && cast.payload._towerBonusCast);
      if (!isTowerBonusCast && src && src.tile && src.tile._castsRemaining) {
        // Prefer explicit slot annotated on the queued payload (set at enqueue time)
        let resolvedSlot = (cast.payload && cast.payload.slot) || null;
        // Fallback: infer from caster's hero spell slots if spellId present and slot missing
        if (!resolvedSlot && cast.payload && cast.payload.spellId && src.tile.hero && src.tile.hero.spells) {
          const sid = cast.payload.spellId;
          const hs = src.tile.hero.spells;
          if (hs.front && hs.front.id === sid) resolvedSlot = 'front';
          else if (hs.middle && hs.middle.id === sid) resolvedSlot = 'middle';
          else if (hs.back && hs.back.id === sid) resolvedSlot = 'back';
        }
        if (resolvedSlot && resolvedSlot !== 'basic' && typeof src.tile._castsRemaining[resolvedSlot] === 'number') {
          src.tile._castsRemaining[resolvedSlot] = Math.max(0, Number(src.tile._castsRemaining[resolvedSlot]) - 1);
          addLog && addLog(`  > ${src.boardName}[${src.index}] ${resolvedSlot} casts remaining -> ${src.tile._castsRemaining[resolvedSlot]}`);
        }
      }
    } catch (e) {}

    // Double-cast augments: enqueue an extra cast if eligible.
    try {
      const basePayload = cast && cast.payload ? cast.payload : null;
      const resolvedSlot = basePayload && basePayload.slot ? basePayload.slot : null;
      const baseSpellId = basePayload && basePayload.spellId ? basePayload.spellId : null;
      const isBonusCast = !!(basePayload && basePayload._towerBonusCast);
      const canDouble = !isBonusCast && resolvedSlot && resolvedSlot !== 'basic' && baseSpellId;

      if (canDouble && src && src.tile && src.tile.hero) {
        let shouldEcho = false;
        const echoSlot = src.tile.hero._towerSpellEcho;
        const hasEcho = echoSlot && resolvedSlot === echoSlot;
        if (hasEcho) {
          shouldEcho = true;
        }

        let shouldDoubleStrike = false;
        if (!shouldEcho && typeof src.tile.hero._towerDoubleStrike === 'number') {
          const chance = Number(src.tile.hero._towerDoubleStrike || 0);
          if (chance > 0 && Math.random() < chance) shouldDoubleStrike = true;
        }

        if (shouldEcho || shouldDoubleStrike) {
          const bonusPayload = {
            spellId: baseSpellId,
            slot: resolvedSlot,
            queuedEnergy: (typeof basePayload.queuedEnergy === 'number') ? basePayload.queuedEnergy : Number(src.tile.currentEnergy || 0),
            queuedCost: 0,
            _towerBonusCast: true,
            _towerBonusCastReason: shouldEcho ? 'spellEcho' : 'doubleStrike'
          };
          bonusPayload.queuedId = ++_queuedCastCounter;
          src.tile.spellCasts = src.tile.spellCasts || [];
          src.tile.spellCasts.push({ ...bonusPayload });
          addLog && addLog(`  > Bonus cast queued (${bonusPayload._towerBonusCastReason}) for ${src.boardName}[${src.index}] ${baseSpellId}`);
        }
      }
    } catch (e) {}

    // A hero this cast moved onto a corpse swaps places with it.
    try { restoreSwappedCorpses([cP1, cP2, cP3], corpsesBeforeCast, addLog); } catch (e) {}

    // After processing this cast, mark it processed and remove it from the caster's queued list
    try {
      if (cast && cast.payload && typeof cast.payload.queuedId !== 'undefined' && src && src.tile && Array.isArray(src.tile.spellCasts)) {
        // remove the matching queued entry so it won't be re-collected
        src.tile.spellCasts = src.tile.spellCasts.filter(sc => !(sc && sc.queuedId === cast.payload.queuedId));
        processedQueuedIds.add(cast.payload.queuedId);
      }
    } catch (e) {}

    // Immediate death processing after each cast: handle onDeath triggers and mark dead tiles
    const immediateDeathProcessing = async () => {
      const allBoardsLocal = [
        { arr: cP1, name: 'p1Board' },
        { arr: cP2, name: 'p2Board' },
        { arr: cP3, name: 'p3Board' },
        { arr: cR1, name: 'p1Reserve' },
        { arr: cR2, name: 'p2Reserve' },
        { arr: cR3, name: 'p3Reserve' }
      ];

      const deadNow = [];
      allBoardsLocal.forEach(b => {
        (b.arr || []).forEach((t, i) => {
          if (!t || !t.hero) return;
          const hp = (t.currentHealth != null ? t.currentHealth : (t.hero && t.hero.health) || 0);
          if (hp <= 0) {
            // Check for Undying Rage passive before marking as dead
            let shouldDie = true;
            try {
              if (!t._passives && t.hero && t.hero.passives) {
                t._passives = t.hero.passives.map(e => ({ ...e }));
              }
              if (t._passives && Array.isArray(t._passives)) {
                const ur = t._passives.find(p => p && (p.name === 'Undying Rage' || p.name === 'UndyingRage') && !p._used);
                if (ur) {
                  ur._used = true;
                  t.currentHealth = 1;
                  noteSurvived(t, 'Undying Rage');
                  shouldDie = false;
                  addLog && addLog(`  > ${b.name}[${i}] Undying Rage triggered! Survived with 1 HP.`);
                }
                const rg = t._passives.find(p => p && (p.name === 'Regeloop' || p.name === 'RegelOOP' || p.name === 'REGLOOP'));
                if (rg && (rg._uses == null || rg._uses < 3)) {
                  rg._uses = Number(rg._uses || 0) + 1;
                  t.currentHealth = 4;
                  noteSurvived(t, 'Regeloop');
                  t.effects = (t.effects || []).filter(e => !(e && (e.kind === 'buff' || e.kind === 'debuff')));
                  try { recomputeModifiers(t); } catch (e) {}
                  shouldDie = false;
                  addLog && addLog(`  > ${b.name}[${i}] Regeloop triggered (${rg._uses}/3)! Restored to 4 HP and cleansed buffs/debuffs.`);
                }
              }
            } catch (e) {}
            if (shouldDie && tryBossPhaseRevive(t, b.name, i)) {
              shouldDie = false;
            }
            if (shouldDie && tryPhoenixRebirth(t, b.name, i)) {
              shouldDie = false;
              noteSurvived(t, 'Phoenix Rebirth');
            }
            if (shouldDie) {
              deadNow.push({ boardName: b.name, index: i, tile: t });
            }
          }
        });
      });

      if (deadNow.length === 0) return;

      // process onDeath effects immediately
      const pendingOnDeathVisuals = [];
      const pendingOnDeathApplies = [];
      deadNow.forEach(dead => {
        addLog && addLog(`Processing death of ${dead.boardName}[${dead.index}]`);
        allBoardsLocal.forEach(ownerBoard => {
          (ownerBoard.arr || []).forEach((ownerTile, ownerIdx) => {
            if (!ownerTile) return;
            const passiveList = (ownerTile._passives && Array.isArray(ownerTile._passives))
              ? ownerTile._passives
              : (ownerTile.hero && Array.isArray(ownerTile.hero.passives) ? ownerTile.hero.passives : []);
            const effectList = Array.isArray(ownerTile.effects) ? ownerTile.effects : [];
            const extraPassives = (passiveList || []).filter(p => !(effectList || []).some(e => e && p && e.name === p.name));
            const onDeathEffects = (effectList || []).concat(extraPassives || []);
            (onDeathEffects || []).forEach(effect => {
              if (!effect || !effect.onDeath) return;
              const ownerIsP1 = ownerBoard.name.startsWith('p1');
              const deadIsP1 = dead.boardName.startsWith('p1');
              if (ownerIsP1 !== deadIsP1) return;
              const od = effect.onDeath;
              if (od && od.onlySelf) {
                if (ownerBoard.name !== dead.boardName) return;
                if (ownerIdx !== dead.index) return;
              }
              if (od.type === 'healAlliesExceptSelf') {
                const healVal = Number(od.value || 0);
                const targetArr = ownerIsP1 ? cP1 : cP2;
                (targetArr || []).forEach((allyTile, ai) => {
                  if (!allyTile || !allyTile.hero || allyTile._dead) return;
                  if (ai === ownerIdx) return;
                  pendingOnDeathApplies.push({ type: 'heal', value: Number(healVal || 0), boardName: ownerBoard.name, index: ai, effectName: effect.name });
                  pendingOnDeathVisuals.push({ type: 'pre', target: { boardName: ownerBoard.name, index: ai }, effectName: effect.name, amount: healVal, ownerBoardName: ownerBoard.name, ownerIndex: ownerIdx });
                  pendingOnDeathVisuals.push({ type: 'pulse', target: { boardName: ownerBoard.name, index: ai }, effectName: effect.name, action: 'heal', amount: healVal, ownerBoardName: ownerBoard.name, ownerIndex: ownerIdx });
                });
              } else if (od.type === 'damageEnemiesWithSpeedAtMost') {
                const targetArr = ownerIsP1 ? cP2 : cP1;
                pendingOnDeathVisuals.push({ type: 'pre', target: { boardName: ownerBoard.name, index: ownerIdx }, effectName: effect.name, amount: Number(od.value || 0), ownerBoardName: ownerBoard.name, ownerIndex: ownerIdx });
                (targetArr || []).forEach((enemyTile, ei) => {
                  if (!enemyTile || !enemyTile.hero || enemyTile._dead) return;
                  try { recomputeModifiers(enemyTile); } catch (e) {}
                  const speedVal = Number(enemyTile.currentSpeed != null ? enemyTile.currentSpeed : (enemyTile.hero && enemyTile.hero.speed) || 0);
                  if (speedVal <= Number(od.maxSpeed || 0)) {
                    pendingOnDeathVisuals.push({ type: 'pulse', target: { boardName: ownerIsP1 ? 'p2Board' : 'p1Board', index: ei }, effectName: effect.name, action: 'damage', amount: Number(od.value || 0), ownerBoardName: ownerBoard.name, ownerIndex: ownerIdx });
                    pendingOnDeathApplies.push({ type: 'damage', value: Number(od.value || 0), ignoreArmor: !!od.ignoreArmor, boardName: ownerIsP1 ? 'p2Board' : 'p1Board', index: ei, source: `${dead.boardName}[${dead.index}]`, effectName: effect.name });
                  }
                });
              }
            });
          });
        });
      });

      if (pendingOnDeathVisuals.length > 0 && typeof onStep === 'function') {
        pendingOnDeathVisuals.forEach(v => {
          if (!v) return;
          if (v.type === 'pre') {
            const pre = { type: 'effectPreCast', target: v.target, effectName: v.effectName, amount: v.amount, scale: getEffectPrecastScale(v.amount), ownerBoardName: v.ownerBoardName, ownerIndex: v.ownerIndex };
            try { onStep({ p1Board: cloneArr(cP1), p2Board: cloneArr(cP2), p3Board: cloneArr(cP3), p1Reserve: cloneArr(cR1), p2Reserve: cloneArr(cR2), p3Reserve: cloneArr(cR3), priorityPlayer, lastAction: pre }); } catch (e) {}
          }
          if (v.type === 'pulse') {
            const pulse = { type: 'effectPulse', target: v.target, effectName: v.effectName, action: v.action, amount: v.amount, ownerBoardName: v.ownerBoardName, ownerIndex: v.ownerIndex };
            try { onStep({ p1Board: cloneArr(cP1), p2Board: cloneArr(cP2), p3Board: cloneArr(cP3), p1Reserve: cloneArr(cR1), p2Reserve: cloneArr(cR2), p3Reserve: cloneArr(cR3), priorityPlayer, lastAction: pulse }); } catch (e) {}
          }
        });
        try { await waitMs(scaleDelay(500)); } catch (e) {}
      }

      pendingOnDeathApplies.forEach(ap => {
        try {
          if (ap.type === 'heal') {
            const arr = (ap.boardName || '').startsWith('p1') ? cP1 : cP2;
            const tile = (arr || [])[ap.index];
            if (!tile) return;
            applyHealthDelta(tile, Number(ap.value || 0));
            addLog && addLog(`  > ${ap.effectName} healed ${ap.value} to ${ap.boardName}[${ap.index}] due to death`);
          } else if (ap.type === 'damage') {
            const arr = (ap.boardName || '').startsWith('p1') ? cP1 : cP2;
            const tile = (arr || [])[ap.index];
            if (!tile) return;
            applyPayloadToTarget(
              { action: 'damage', value: Number(ap.value || 0), ignoreArmor: !!ap.ignoreArmor, source: ap.source },
              { boardName: ap.boardName, index: ap.index, tile },
              addLog,
              { p1Board: cP1, p2Board: cP2, p3Board: cP3, p1Reserve: cR1, p2Reserve: cR2, p3Reserve: cR3 },
              null,
              true
            );
            addLog && addLog(`  > ${ap.effectName} damaged ${ap.boardName}[${ap.index}] for ${ap.value} due to death`);
          }
        } catch (e) {}
      });

      // mark dead tiles immediately
      deadNow.forEach(dead => {
        try {
          const { boardName, index, tile } = dead;
          if (!tile) return;
          if (tile.hero && tile.hero.leavesCorpse === false) {
            const removedName = tile.hero && tile.hero.name ? tile.hero.name : 'minion';
            tile.hero = null;
            tile._dead = false;
            delete tile._freshCorpse;
            tile.effects = [];
            tile.currentHealth = null;
            tile.currentArmor = null;
            tile.currentSpeed = null;
            tile.currentEnergy = null;
            tile.spellCasts = [];
            tile._castsRemaining = null;
            tile._passives = null;
            addLog && addLog(`  > Removed ${removedName} from ${boardName}[${index}] on death`);
            return;
          }
          tile._dead = true;
          tile._freshCorpse = true;
          tile.effects = [];
          tile.spellCasts = [];
          tile.currentEnergy = 0;
          addLog && addLog(`  > Marked ${boardName}[${index}] as dead and cleared effects`);
        } catch (e) {}
      });

      // After marking deaths, check main boards (reserves excluded) for a game end
      try {
        const winner = evaluateGameWinner(cP1, cP2, cP3, priorityPlayer);
        if (winner) {
          gameWinner = winner;
          addLog && addLog(`Game end detected: ${winner}`);
        }
      } catch (e) {}
    };
    await immediateDeathProcessing();

    // build a concise lastAction payload for UI to animate (caster, spell, per-target results)
    const lastAction = {
      type: 'cast',
      caster: { boardName: src.boardName, index: src.index },
      spellId: cast.payload && cast.payload.spellId ? cast.payload.spellId : (runtimePayload && runtimePayload.spellId ? runtimePayload.spellId : null),
      results: actionResults.map(r => ({ target: r.target, applied: (r.applied && r.applied.deferred) ? null : r.applied, effectsApplied: r.effectsApplied, phase: r.phase, descriptorIndex: (typeof r.descriptorIndex === 'number') ? r.descriptorIndex : null })),
      castUid
    };
    if (runtimePayload && runtimePayload._copiedSpellId) {
      lastAction.copiedSpellId = runtimePayload._copiedSpellId;
    }
    // Why this cast went now and picked these targets (detailed combat log).
    try {
      const why = {};
      if (castOrderWhy) why.order = castOrderWhy;
      if (runtimePayload && runtimePayload.aimWhy) why.aim = runtimePayload.aimWhy;
      if (why.order || why.aim) lastAction.why = why;
    } catch (e) {}
    // Damage that came to nothing: Armor or a Void Shield took all of it.
    actionResults.forEach(r => {
      const d = r && r.applied;
      if (!d || d.type !== 'damage' || !r.target || !r.target.tile || !r.target.tile.hero) return;
      const basic = lastAction.spellId === 'basicAttack';
      const vs = d.voidShieldApplied ? null : applyVoidShieldReduction(r.target.tile, Number(d.amount || 0), { skipVoidShield: basic, skipIncomingBonus: basic });
      if ((vs ? vs.damage : Number(d.amount || 0)) > 0) {
        // Some got through, but less or more than the spell deals.
        const who = heroCredit(r.target);
        const shielded = (vs && vs.voidShieldReducedBy) || (Array.isArray(d.why) ? d.why : []).filter(x => x && x.l === 'Void Shield').reduce((n, x) => n - x.v, 0);
        if (shielded > 0) castNotes.push({ k: 'less', who, by: 'Void Shield', amount: shielded });
        if (vs && vs.increasedBy > 0) incomingBonusParts(r.target.tile).forEach(x => castNotes.push({ k: 'more', who, by: x.by, amount: x.v }));
        return;
      }
      const why = (Array.isArray(d.why) ? d.why : []).filter(x => x && x.v < 0);
      castNotes.push({ k: 'absorbed', who: heroCredit(r.target), armor: why.some(x => x.armor), shield: why.some(x => x.l === 'Void Shield') || !!(vs && vs.voidShieldReducedBy) });
    });
    // Include dice roll info if any result has rollInfo (for spells like Wild Punch)
    try {
      const rollResult = actionResults.find(r => r && r.applied && r.applied.rollInfo);
      if (rollResult && rollResult.applied && rollResult.applied.rollInfo) {
        lastAction.rollInfo = rollResult.applied.rollInfo;
      }
      const perTargetRolls = (actionResults || [])
        .filter(r => r && r.target && r.applied && r.applied.rollInfo)
        .map(r => ({
          target: r.target,
          rollInfo: r.applied.rollInfo,
          amount: Number((r.applied && r.applied.amount) || 0),
          phase: r.phase || 'primary'
        }));
      if (perTargetRolls.length > 0) {
        lastAction.rollInfos = perTargetRolls;
      }
    } catch (e) {}
    // Include animationMs in lastAction so UI can schedule sprite timing consistently
    try { if (runtimePayload && typeof runtimePayload.animationMs === 'number') lastAction.animationMs = Number(runtimePayload.animationMs || 0); } catch (e) {}
    // Include secondary animation metadata if defined on the spell
    try {
      const animationSpellId = (runtimePayload && runtimePayload._copiedSpellId) ? runtimePayload._copiedSpellId : lastAction.spellId;
      const spellDef = getSpellById(animationSpellId) || {};
      // Prefer actionResults ordering (descriptor/target order at cast time) for animation targets.
      // pendingCastChanges can be index-mutated by movement post-effects and should only be a fallback
      // when no actionable result exists for a phase.
      const primaryFromResults = (actionResults || [])
        .filter(r => r && r.phase === 'primary' && r.target && r.target.boardName && typeof r.target.index === 'number')
        .map(r => ({ boardName: r.target.boardName, index: r.target.index }));
      const primaryFromChanges = (pendingCastChanges || [])
        .filter(ch => ch && ch.phase === 'primary' && ch.boardName && typeof ch.index === 'number')
        .map(ch => ({ boardName: ch.boardName, index: ch.index }));
      const allPrimary = primaryFromResults.length > 0
        ? primaryFromResults
        : primaryFromChanges;
      const primaryDedup = new Map();
      allPrimary.forEach(t => {
        const key = `${t.boardName}:${t.index}`;
        if (!primaryDedup.has(key)) primaryDedup.set(key, t);
      });
      const primaryTargets = Array.from(primaryDedup.values());
      lastAction.primaryTargets = primaryTargets;

      const primaryDescriptorIndices = Array.from(new Set((actionResults || [])
        .filter(r => r && r.phase === 'primary' && typeof r.descriptorIndex === 'number')
        .map(r => Number(r.descriptorIndex))));
      if (primaryDescriptorIndices.length > 0) {
        lastAction.primaryDescriptorIndices = primaryDescriptorIndices;
      }

      const secondaryFromResults = (actionResults || [])
        .filter(r => r && r.phase === 'secondary' && r.target && r.target.boardName && typeof r.target.index === 'number')
        .map(r => ({ boardName: r.target.boardName, index: r.target.index }));
      const secondaryFromChanges = (pendingCastChanges || [])
        .filter(ch => ch && ch.phase === 'secondary' && ch.boardName && typeof ch.index === 'number')
        .map(ch => ({ boardName: ch.boardName, index: ch.index }));
      const allSecondary = secondaryFromResults.length > 0
        ? secondaryFromResults
        : secondaryFromChanges;
      const dedup = new Map();
      allSecondary.forEach(t => {
        const key = `${t.boardName}:${t.index}`;
        if (!dedup.has(key)) dedup.set(key, t);
      });
      const secondaryTargets = Array.from(dedup.values());
      const secondaryDescriptorIndices = Array.from(new Set((actionResults || [])
        .filter(r => r && r.phase === 'secondary' && typeof r.descriptorIndex === 'number')
        .map(r => Number(r.descriptorIndex))));
      if (secondaryDescriptorIndices.length > 0) {
        lastAction.secondaryDescriptorIndices = secondaryDescriptorIndices;
      }

      if (spellDef.animationSecondary && (!spellDef.secondaryAnimationOnPhaseOnly || secondaryTargets.length > 0)) {
        lastAction.secondaryAnimation = spellDef.animationSecondary;
        lastAction.secondaryAnimationMs = (typeof runtimePayload.animationMs === 'number') ? Number(runtimePayload.animationMs || 0) : 0;
        lastAction.secondaryTargets = secondaryTargets;
      }
    } catch (e) {}

    try {
      const hasResultImpact = (actionResults || []).some(r => {
        if (!r) return false;
        const effectsApplied = Array.isArray(r.effectsApplied) ? r.effectsApplied : [];
        if (effectsApplied.length > 0) return true;
        const applied = r.applied;
        if (!applied || typeof applied !== 'object') return false;
        if (Array.isArray(applied.reactions) && applied.reactions.length > 0) return true;
        if (applied.type === 'damage') {
          return true;
        }
        if (applied.type === 'heal') {
          return Math.abs(Number(applied.amount || 0)) > 0;
        }
        if (applied.type === 'miss') return false;
        return true;
      });
      const hasRowCastPostImpact = (() => {
        const post = (runtimePayload && runtimePayload.post) ? runtimePayload.post : null;
        if (!post) return false;
        const inc = Number(post.increaseRowCastsBy || 0);
        const dec = Number(post.reduceRowCastsBy || 0);
        const incSingle = Number(post.increaseCastsBy || 0);
        if (inc === 0 && dec === 0 && incSingle === 0) return false;
        return Array.isArray(targetTokens) && targetTokens.length > 0;
      })();
      const hasPendingCastImpact = Array.isArray(pendingCastChanges) && pendingCastChanges.some(ch => {
        if (!ch) return false;
        const dh = Number(ch.deltaHealth || 0);
        const de = Number(ch.deltaEnergy || 0);
        return Math.abs(dh) > 0 || Math.abs(de) > 0;
      });
      const hasPendingEffectsImpact = Array.isArray(pendingEffects) && pendingEffects.length > 0;
      const hasPendingRemovalsImpact = Array.isArray(pendingEffectRemovals) && pendingEffectRemovals.length > 0;
      const hasImpact = hasResultImpact || hasPendingCastImpact || hasPendingEffectsImpact || hasPendingRemovalsImpact || hasRowCastPostImpact || postImpactOccurred;
      lastAction.noEffect = !hasImpact;
    } catch (e) {}

    // invoke visual update callback after processing this cast, before the delay
    try {
      if (typeof onStep === 'function') {
        onStep({ p1Board: cloneArr(cP1), p2Board: cloneArr(cP2), p3Board: cloneArr(cP3), p1Reserve: cloneArr(cR1), p2Reserve: cloneArr(cR2), p3Reserve: cloneArr(cR3), priorityPlayer, lastAction });
      }
    } catch (e) {}
    try {
      if (lastAction && lastAction.type === 'cast') {
        const casterSide = (lastAction.caster && String(lastAction.caster.boardName || '').startsWith('p1')) ? 'p1' : (lastAction.caster && String(lastAction.caster.boardName || '').startsWith('p2') ? 'p2' : 'p3');
        lastCastBySide[casterSide] = lastAction;
      }
    } catch (e) {}

    

    // If a game-winning condition was detected during death processing, notify UI and stop resolving further casts
    if (gameWinner) {
      try {
        if (typeof onStep === 'function') {
          try { onStep({ p1Board: cloneArr(cP1), p2Board: cloneArr(cP2), p3Board: cloneArr(cP3), p1Reserve: cloneArr(cR1), p2Reserve: cloneArr(cR2), p3Reserve: cloneArr(cR3), priorityPlayer, lastAction: { type: 'gameEnd', winner: gameWinner } }); } catch (e) {}
        }
      } catch (e) {}
      return { p1Board: cP1, p2Board: cP2, p3Board: cP3, p1Reserve: cR1, p2Reserve: cR2, p3Reserve: cR3, priorityPlayer, winner: gameWinner, lastCastActionBySide: lastCastBySide };
    }

    // Emit post-cast wait so client can pause before impact pulses
    try {
      if (typeof onStep === 'function') {
        onStep({ p1Board: cloneArr(cP1), p2Board: cloneArr(cP2), p3Board: cloneArr(cP3), p1Reserve: cloneArr(cR1), p2Reserve: cloneArr(cR2), p3Reserve: cloneArr(cR3), priorityPlayer, lastAction: { type: 'postCastWait', duration: scaledPostCastDelayMs } });
      }
    } catch (e) {}

    // Wait here so the client has time to process the `postCastWait` and set up
    // any pending secondary animation state (e.g., `pendingSecondaryRef`) before
    // we emit effect pulses. This keeps secondary visuals in front of their
    // corresponding damage/heal pulses.
    try {
      if (typeof scaledPostCastDelayMs === 'number' && scaledPostCastDelayMs > 0) {
        await waitMs(Number(scaledPostCastDelayMs || 0));
      }
    } catch (e) {}

    processPendingEffectRemovals();

    // Emit pulses and apply changes (client handles animation timing)
    try {
      if (typeof pendingCastChanges !== 'undefined' && Array.isArray(pendingCastChanges) && pendingCastChanges.length > 0) {
        const getBoardByName = (boardName) => {
          if ((boardName || '').startsWith('p1')) return cP1;
          if ((boardName || '').startsWith('p2')) return cP2;
          if ((boardName || '').startsWith('p3')) return cP3;
          return null;
        };
        const applyVoidShieldToChange = (ch) => {
          if (!ch || ch.voidShieldApplied) return;
          if (typeof ch.deltaHealth !== 'number' || Number(ch.deltaHealth) >= 0) return;
          const arr = getBoardByName(ch.boardName);
          const tile = (arr || [])[ch.index];
          if (!tile) return;
          const dmg = Math.abs(Number(ch.amount || ch.deltaHealth || 0));
          const isBasicAttack = String(ch.spellId || '') === 'basicAttack';
          const vsResult = applyVoidShieldReduction(tile, dmg, {
            skipVoidShield: isBasicAttack,
            skipIncomingBonus: isBasicAttack
          });
          if (vsResult.reducedBy > 0 || vsResult.increasedBy > 0) {
            const why = Array.isArray(ch.why) ? ch.why.slice() : [{ l: 'damage', v: dmg }];
            if (vsResult.percentReducedBy) why.push({ l: 'damage taken changed (Tower)', v: -vsResult.percentReducedBy });
            if (vsResult.voidShieldReducedBy) why.push({ l: 'Void Shield', v: -vsResult.voidShieldReducedBy });
            if (vsResult.increasedBy) why.push(...incomingBonusParts(tile));
            ch.why = why;
            ch.deltaHealth = -vsResult.damage;
            ch.amount = vsResult.damage;
            ch.voidShieldApplied = true;
            if (vsResult.reducedBy > 0) {
              addLog && addLog(`  > Incoming damage mitigation reduced deferred damage by ${vsResult.reducedBy} on ${ch.boardName}[${ch.index}]`);
            }
            if (vsResult.increasedBy > 0) {
              addLog && addLog(`  > Post-calculation damage increased by ${vsResult.increasedBy} on ${ch.boardName}[${ch.index}]`);
            }
          }
        };
        // Pay The Toll is shown and applied on its own, right after the spell that moved the hero.
        const spellChanges = pendingCastChanges.filter(ch => !(ch && ch.isToll));
        // Emit one `effectPulse` per change
        spellChanges.forEach(ch => {
          try {
            applyVoidShieldToChange(ch);
            const aBoardName = ch.boardName;
            const idx = ch.index;
            let action = null;
            let amount = 0;
            if (typeof ch.deltaHealth === 'number' && Number(ch.deltaHealth) !== 0) {
              action = Number(ch.deltaHealth) < 0 ? 'damage' : 'heal';
              amount = Math.abs(Number(ch.amount || ch.deltaHealth || 0));
            } else if (typeof ch.deltaEnergy === 'number' && Number(ch.deltaEnergy) !== 0) {
              action = 'energy';
              amount = Number(ch.deltaEnergy || 0);
            }
            if (action && typeof onStep === 'function') {
              const lastAction = { type: 'effectPulse', target: { boardName: aBoardName, index: idx }, effectName: 'Spell', action, amount, phase: ch && ch.phase ? ch.phase : 'primary' };
              if (Array.isArray(ch.why) && (action === 'damage' || action === 'heal')) lastAction.why = ch.why;
              onStep({ p1Board: cloneArr(cP1), p2Board: cloneArr(cP2), p3Board: cloneArr(cP3), p1Reserve: cloneArr(cR1), p2Reserve: cloneArr(cR2), p3Reserve: cloneArr(cR3), priorityPlayer, lastAction });
            }
            // If there's ALSO a deltaEnergy (e.g., from Frenzy passive triggering on damage), emit a separate energyIncrement step
            if (typeof ch.deltaHealth === 'number' && Number(ch.deltaHealth) < 0 && typeof ch.deltaEnergy === 'number' && Number(ch.deltaEnergy) > 0 && typeof onStep === 'function') {
              const energyAction = { type: 'energyIncrement', target: { boardName: aBoardName, index: idx }, amount: Number(ch.deltaEnergy), effectName: 'Frenzy' };
              onStep({ p1Board: cloneArr(cP1), p2Board: cloneArr(cP2), p3Board: cloneArr(cP3), p1Reserve: cloneArr(cR1), p2Reserve: cloneArr(cR2), p3Reserve: cloneArr(cR3), priorityPlayer, lastAction: energyAction });
            }
          } catch (e) {}
        });

        // Apply the pending stat changes
        spellChanges.forEach(ch => {
          try {
            const arr = getBoardByName(ch.boardName);
            const tile = (arr || [])[ch.index];
            if (!tile) return;
            if (ch && ch._skipApply) return;
            if (typeof ch.deltaHealth === 'number') {
              if (Number(ch.deltaHealth) < 0) {
                recentDamageEvents.push({ boardName: ch.boardName, index: ch.index, amount: Math.abs(Number(ch.deltaHealth || 0)), source: ch.source });
              }
              applyHealthDelta(tile, Number(ch.deltaHealth || 0));
              addLog && addLog(`  > Applied deferred health change ${ch.deltaHealth} to ${ch.boardName}[${ch.index}]`);
            }
              if (typeof ch.deltaEnergy === 'number') {
                tile.currentEnergy = (typeof tile.currentEnergy === 'number' ? tile.currentEnergy : (tile.hero && tile.hero.energy) || 0) + Number(ch.deltaEnergy || 0);
                clampEnergy(tile);
                addLog && addLog(`  > Applied deferred energy change ${ch.deltaEnergy} to ${ch.deltaEnergy} to ${ch.boardName}[${ch.index}]`);
              }
          } catch (e) {}
        });

        applyReapExecutions({ contextTag: 'postCast' });
      }

      // Apply any pending effect removals after pulses/changes
      processPendingEffectRemovals();

      // Apply any pending effects after removals
      if (Array.isArray(pendingEffects) && pendingEffects.length > 0) {
        pendingEffects.forEach(pe => {
          try {
            if (!pe || !pe.target || !pe.target.tile) return;
            applyEffectsToTile(pe.target.tile, pe.effects || [], addLog, pe.applier || pe.target);
            try {
              const names = (pe.effects || []).map(e => e && e.name).filter(Boolean);
              names.forEach(name => {
                if (typeof onStep === 'function') {
                  const lastAction = { type: 'effectApplied', target: { boardName: pe.target.boardName, index: pe.target.index }, effectName: name, phase: pe && pe.phase ? pe.phase : 'primary' };
                  try { onStep({ p1Board: cloneArr(cP1), p2Board: cloneArr(cP2), p3Board: cloneArr(cP3), p1Reserve: cloneArr(cR1), p2Reserve: cloneArr(cR2), p3Reserve: cloneArr(cR3), priorityPlayer, lastAction }); } catch (e) {}
                }
              });
            } catch (e) {}
          } catch (e) {}
        });
      }

      // Recompute modifiers for all affected tiles
      if ((Array.isArray(pendingEffectRemovals) && pendingEffectRemovals.length > 0) || (Array.isArray(pendingEffects) && pendingEffects.length > 0)) {
        const touched = new Set();
        (pendingEffectRemovals || []).forEach(r => { try { if (r && r.target) touched.add(`${r.target.boardName}:${r.target.index}`); } catch (e) {} });
        (pendingEffects || []).forEach(e => { try { if (e && e.target) touched.add(`${e.target.boardName}:${e.target.index}`); } catch (e) {} });
        const getBoardByName = (boardName) => {
          if ((boardName || '').startsWith('p1')) return cP1;
          if ((boardName || '').startsWith('p2')) return cP2;
          if ((boardName || '').startsWith('p3')) return cP3;
          return null;
        };
        touched.forEach(key => {
          try {
            const [bn, idxStr] = String(key).split(':');
            const idx = Number(idxStr);
            const arr = getBoardByName(bn);
            const tile = (arr || [])[idx];
            if (tile) recomputeModifiers(tile);
          } catch (e) {}
        });
      }

      // Emit gameState update even for effect-only casts
      if (typeof onStep === 'function') {
        onStep({ p1Board: cloneArr(cP1), p2Board: cloneArr(cP2), p3Board: cloneArr(cP3), p1Reserve: cloneArr(cR1), p2Reserve: cloneArr(cR2), p3Reserve: cloneArr(cR3), priorityPlayer, lastAction: { type: 'castApplied' } });
      }
    } catch (e) {}

    // Pay The Toll: heroes this spell moved now pay, with the toll's own animation and sound.
    try {
      const tolls = pendingCastChanges.filter(ch => ch && ch.isToll).map(ch => {
        const board = ch.boardName.startsWith('p1') ? cP1 : (ch.boardName.startsWith('p2') ? cP2 : cP3);
        return { ch, tile: board[ch.index] };
      }).filter(({ tile }) => tile && tile.hero && !tile._dead && Number(tile.currentHealth ?? tile.hero.health ?? 0) > 0);
      if (tolls.length > 0) {
        const emit = (lastAction) => {
          if (typeof onStep !== 'function') return;
          try { onStep({ p1Board: cloneArr(cP1), p2Board: cloneArr(cP2), p3Board: cloneArr(cP3), p1Reserve: cloneArr(cR1), p2Reserve: cloneArr(cR2), p3Reserve: cloneArr(cR3), priorityPlayer, lastAction }); } catch (e) {}
        };
        const refs = tolls.map(({ ch }) => ({ boardName: ch.boardName, index: ch.index }));
        const sources = refs.map(ref => findPayTheTollSourceForSide(ref.boardName.slice(0, 2)) || ref);
        emit(payTheTollCastAction(sources[0], refs));
        const amounts = tolls.map(({ ch, tile }) => applyVoidShieldReduction(tile, Number(ch.amount)).damage);
        amounts.forEach((amount, i) => emit({ type: 'effectPulse', target: refs[i], source: sources[i], effectName: 'Pay The Toll', action: 'damage', amount }));
        tolls.forEach(({ ch, tile }, i) => {
          recentDamageEvents.push({ boardName: ch.boardName, index: ch.index, amount: amounts[i], source: ch.source });
          applyHealthDelta(tile, -amounts[i]);
          addLog && addLog(`  > Pay The Toll dealt ${amounts[i]} to ${ch.boardName}[${ch.index}]`);
        });
        emit({ type: 'castApplied' });
      }
    } catch (e) { console.error('[Pay The Toll] Error:', e); }

    // Process any reaction effects (collected from damage resolution) AFTER the cast animation
    try {
      const reactions = [];
      actionResults.forEach((r, resultIdx) => {
        if (r && r.applied && Array.isArray(r.applied.reactions)) {
          r.applied.reactions.forEach((rx, rxIdx) => reactions.push({ ...rx, ownerTarget: r.target, _originResultIndex: resultIdx, _originReactionIndex: rxIdx }));
        }
      });
      if (reactions.length > 0) {
        // Deduplicate identical reactions within this cast
        const dedupedReactions = [];
        const seenReactionKeys = new Set();
        reactions.forEach(rx => {
          if (!rx) return;
          const key = `${rx.type || ''}:${rx.effectName || ''}:${rx.effectIndex ?? ''}:${rx.attackerBoard || ''}:${rx.attackerIndex || ''}:${rx.ownerBoardName || ''}:${rx.ownerIndex || ''}:${rx.value || ''}:${rx._originResultIndex ?? ''}`;
          if (seenReactionKeys.has(key)) return;
          seenReactionKeys.add(key);
          dedupedReactions.push(rx);
        });

        // Emit precast + pulses for reactions (client handles timing)
        dedupedReactions.forEach((rx, rxIdx) => {
          if (rx.type === 'healAlliesExceptSelf') {
            const ownerSide = (rx.ownerBoardName || '').startsWith('p1')
              ? 'p1'
              : ((rx.ownerBoardName || '').startsWith('p2') ? 'p2' : 'p3');
            const ownerArr = ownerSide === 'p1' ? cP1 : (ownerSide === 'p2' ? cP2 : cP3);
            (ownerArr || []).forEach((allyTile, ai) => {
              if (!allyTile || !allyTile.hero || allyTile._dead) return;
              if (ai === rx.ownerIndex) return;
              try {
                if (typeof onStep === 'function') {
                  const pre = { type: 'effectPreCast', target: { boardName: ownerSide === 'p1' ? 'p1Board' : (ownerSide === 'p2' ? 'p2Board' : 'p3Board'), index: ai }, effectName: rx.effectName, amount: rx.value, scale: getEffectPrecastScale(rx.value), reactionIndex: rxIdx, ownerBoardName: rx.ownerBoardName, ownerIndex: rx.ownerIndex, effectIndex: rx.effectIndex };
                  try { onStep({ p1Board: cloneArr(cP1), p2Board: cloneArr(cP2), p3Board: cloneArr(cP3), p1Reserve: cloneArr(cR1), p2Reserve: cloneArr(cR2), p3Reserve: cloneArr(cR3), priorityPlayer, lastAction: pre }); } catch (e) {}
                  const lastAction = { type: 'effectPulse', target: { boardName: ownerSide === 'p1' ? 'p1Board' : (ownerSide === 'p2' ? 'p2Board' : 'p3Board'), index: ai }, effectName: rx.effectName, action: 'heal', amount: rx.value, reactionIndex: rxIdx, ownerBoardName: rx.ownerBoardName, ownerIndex: rx.ownerIndex, effectIndex: rx.effectIndex };
                  try { onStep({ p1Board: cloneArr(cP1), p2Board: cloneArr(cP2), p3Board: cloneArr(cP3), p1Reserve: cloneArr(cR1), p2Reserve: cloneArr(cR2), p3Reserve: cloneArr(cR3), priorityPlayer, lastAction }); } catch (e) {}
                }
              } catch (e) {}
            });
          }
          if (rx.type === 'damageAttacker') {
            try {
              const aBoard = rx.attackerBoard === 'p1Board' ? cP1 : (rx.attackerBoard === 'p2Board' ? cP2 : cP3);
              const atk = (aBoard || [])[rx.attackerIndex];
              if (atk) {
                if (typeof onStep === 'function') {
                  const reactionEffect = rx.effectName ? (EFFECTS[rx.effectName] || null) : null;
                  const ownerTarget = (rx.ownerBoardName && typeof rx.ownerIndex === 'number')
                    ? { boardName: rx.ownerBoardName, index: rx.ownerIndex }
                    : { boardName: rx.attackerBoard, index: rx.attackerIndex };
                  if (reactionEffect && reactionEffect.triggerAnimationSpellId) {
                    const castAction = {
                      type: 'cast',
                      caster: ownerTarget,
                      spellId: reactionEffect.triggerAnimationSpellId,
                      animationMs: Number(reactionEffect.triggerAnimationMs || 500),
                      results: [{
                        target: { boardName: rx.attackerBoard, index: rx.attackerIndex },
                        applied: null,
                        effectsApplied: [],
                        phase: 'primary',
                        descriptorIndex: null
                      }]
                    };
                    if (reactionEffect.triggerSound) castAction.sound = reactionEffect.triggerSound;
                    if (typeof reactionEffect.triggerSoundVolume === 'number') castAction.soundVolume = Number(reactionEffect.triggerSoundVolume);
                    if (typeof reactionEffect.triggerSoundDelayMs === 'number') castAction.soundDelayMs = Number(reactionEffect.triggerSoundDelayMs);
                    if (typeof reactionEffect.triggerSoundStartTime === 'number') castAction.soundStartTime = Number(reactionEffect.triggerSoundStartTime);
                    if (typeof reactionEffect.triggerSoundEndTime === 'number') castAction.soundEndTime = Number(reactionEffect.triggerSoundEndTime);
                    try { onStep({ p1Board: cloneArr(cP1), p2Board: cloneArr(cP2), p3Board: cloneArr(cP3), p1Reserve: cloneArr(cR1), p2Reserve: cloneArr(cR2), p3Reserve: cloneArr(cR3), priorityPlayer, lastAction: castAction }); } catch (e) {}
                  }
                  const vsResult = applyVoidShieldReduction(atk, Number(rx.value || 0));
                  const pre = { type: 'effectPreCast', target: ownerTarget, effectName: rx.effectName, amount: vsResult.damage, scale: getEffectPrecastScale(vsResult.damage), reactionIndex: rxIdx, ownerBoardName: rx.ownerBoardName, ownerIndex: rx.ownerIndex, effectIndex: rx.effectIndex };
                  try { onStep({ p1Board: cloneArr(cP1), p2Board: cloneArr(cP2), p3Board: cloneArr(cP3), p1Reserve: cloneArr(cR1), p2Reserve: cloneArr(cR2), p3Reserve: cloneArr(cR3), priorityPlayer, lastAction: pre }); } catch (e) {}
                  const lastAction = { type: 'effectPulse', target: { boardName: rx.attackerBoard, index: rx.attackerIndex }, by: { boardName: rx.ownerBoardName, index: rx.ownerIndex }, effectName: rx.effectName, action: 'damage', amount: vsResult.damage };
                  try { onStep({ p1Board: cloneArr(cP1), p2Board: cloneArr(cP2), p3Board: cloneArr(cP3), p1Reserve: cloneArr(cR1), p2Reserve: cloneArr(cR2), p3Reserve: cloneArr(cR3), priorityPlayer, lastAction }); } catch (e) {}
                }
              }
            } catch (e) {}
          }
          if (rx.type === 'applyEffectToAttacker') {
            try {
              const aBoard = rx.attackerBoard === 'p1Board' ? cP1 : (rx.attackerBoard === 'p2Board' ? cP2 : cP3);
              const atk = (aBoard || [])[rx.attackerIndex];
              if (atk && typeof onStep === 'function') {
                const ownerTarget = (rx.ownerBoardName && typeof rx.ownerIndex === 'number')
                  ? { boardName: rx.ownerBoardName, index: rx.ownerIndex }
                  : { boardName: rx.attackerBoard, index: rx.attackerIndex };
                const pre = { type: 'effectPreCast', target: ownerTarget, effectName: rx.effectName, amount: 0, scale: getEffectPrecastScale(1), reactionIndex: rxIdx, ownerBoardName: rx.ownerBoardName, ownerIndex: rx.ownerIndex, effectIndex: rx.effectIndex };
                try { onStep({ p1Board: cloneArr(cP1), p2Board: cloneArr(cP2), p3Board: cloneArr(cP3), p1Reserve: cloneArr(cR1), p2Reserve: cloneArr(cR2), p3Reserve: cloneArr(cR3), priorityPlayer, lastAction: pre }); } catch (e) {}
                const appliedAction = { type: 'effectApplied', target: { boardName: rx.attackerBoard, index: rx.attackerIndex }, effectName: rx.effectName };
                try { onStep({ p1Board: cloneArr(cP1), p2Board: cloneArr(cP2), p3Board: cloneArr(cP3), p1Reserve: cloneArr(cR1), p2Reserve: cloneArr(cR2), p3Reserve: cloneArr(cR3), priorityPlayer, lastAction: appliedAction }); } catch (e) {}
              }
            } catch (e) {}
          }
        });

        // Then apply reactions' effects to the board state and emit update steps
        dedupedReactions.forEach(rx => {
          if (rx.type === 'healAlliesExceptSelf') {
            const ownerSide = (rx.ownerBoardName || '').startsWith('p1')
              ? 'p1'
              : ((rx.ownerBoardName || '').startsWith('p2') ? 'p2' : 'p3');
            const ownerArr = ownerSide === 'p1' ? cP1 : (ownerSide === 'p2' ? cP2 : cP3);
            (ownerArr || []).forEach((allyTile, ai) => {
              if (!allyTile || !allyTile.hero || allyTile._dead) return;
              if (ai === rx.ownerIndex) return;
              applyHealthDelta(allyTile, Number(rx.value || 0));
              addLog && addLog(`  > ${rx.effectName} applied heal ${rx.value} to ${(ownerSide === 'p1' ? 'p1Board' : (ownerSide === 'p2' ? 'p2Board' : 'p3Board'))}[${ai}]`);
            });
          }
          if (rx.type === 'damageAttacker') {
            const aBoard = rx.attackerBoard === 'p1Board' ? cP1 : (rx.attackerBoard === 'p2Board' ? cP2 : cP3);
            const atk = (aBoard || [])[rx.attackerIndex];
            if (atk) {
              const dmg = Number(rx.value || 0);
              const vsResult = applyVoidShieldReduction(atk, dmg);
              applyHealthDelta(atk, -vsResult.damage);
              addLog && addLog(`  > ${rx.effectName} applied ${vsResult.damage} damage to ${rx.attackerBoard}[${rx.attackerIndex}]`);
              try {
                if (vsResult.damage > 0) {
                  if (!atk._passives && atk.hero && Array.isArray(atk.hero.passives)) {
                    atk._passives = atk.hero.passives.map(e => ({ ...e }));
                  }
                  const frenzy = (atk._passives || []).find(e => e && e.name === 'Frenzy');
                  if (frenzy) {
                    if (typeof onStep === 'function') {
                      onStep({ p1Board: cloneArr(cP1), p2Board: cloneArr(cP2), p3Board: cloneArr(cP3), p1Reserve: cloneArr(cR1), p2Reserve: cloneArr(cR2), p3Reserve: cloneArr(cR3), priorityPlayer, lastAction: { type: 'energyIncrement', target: { boardName: rx.attackerBoard, index: rx.attackerIndex }, amount: 1, effectName: 'Frenzy' } });
                    }
                    atk.currentEnergy = (typeof atk.currentEnergy === 'number' ? atk.currentEnergy : (atk.hero && atk.hero.energy) || 0) + 1;
                    clampEnergy(atk);
                    addLog && addLog(`  > ${rx.attackerBoard}[${rx.attackerIndex}] gained 1 Energy from Frenzy (now ${atk.currentEnergy})`);
                  }
                }
              } catch (e) {}
            }
          }
          if (rx.type === 'applyEffectToAttacker') {
            const aBoard = rx.attackerBoard === 'p1Board' ? cP1 : (rx.attackerBoard === 'p2Board' ? cP2 : cP3);
            const atk = (aBoard || [])[rx.attackerIndex];
            const eff = rx.effectName ? (EFFECTS[rx.effectName] || null) : null;
            if (atk && eff) {
              const ownerArr = rx.ownerBoardName === 'p1Board' ? cP1 : (rx.ownerBoardName === 'p2Board' ? cP2 : cP3);
              applyEffectsToTile(atk, [eff], addLog, { boardName: rx.ownerBoardName, index: rx.ownerIndex, tile: (ownerArr || [])[rx.ownerIndex] });
              addLog && addLog(`  > ${rx.effectName} applied to ${rx.attackerBoard}[${rx.attackerIndex}]`);
            }
          }
        });
        try { if (typeof onStep === 'function') onStep({ p1Board: cloneArr(cP1), p2Board: cloneArr(cP2), p3Board: cloneArr(cP3), p1Reserve: cloneArr(cR1), p2Reserve: cloneArr(cR2), p3Reserve: cloneArr(cR3), priorityPlayer, lastAction: { type: 'reactionsApplied' } }); } catch (e) {}
      }
    } catch (e) {}

    try { applyReapExecutions(); } catch (e) {}

    // Process deaths that resulted from this cast and its reactions (deferred damage)
    try {
      const recent = typeof recentDamageEvents !== 'undefined' ? recentDamageEvents : [];
      const allBoardsLocal = [
        { arr: cP1, name: 'p1Board' },
        { arr: cP2, name: 'p2Board' },
        { arr: cP3, name: 'p3Board' },
        { arr: cR1, name: 'p1Reserve' },
        { arr: cR2, name: 'p2Reserve' },
        { arr: cR3, name: 'p3Reserve' }
      ];
      const deadNow = [];
      allBoardsLocal.forEach(b => {
        (b.arr || []).forEach((t, i) => {
          if (!t || !t.hero) return;
          const hp = (t.currentHealth != null ? t.currentHealth : (t.hero && t.hero.health) || 0);
          if (hp <= 0 && !t._dead) {
            // Check for Undying Rage passive before marking as dead
            let shouldDie = true;
            try {
              if (!t._passives && t.hero && t.hero.passives) {
                t._passives = t.hero.passives.map(e => ({ ...e }));
              }
              if (t._passives && Array.isArray(t._passives)) {
                const ur = t._passives.find(p => p && (p.name === 'Undying Rage' || p.name === 'UndyingRage') && !p._used);
                if (ur) {
                  ur._used = true;
                  t.currentHealth = 1;
                  noteSurvived(t, 'Undying Rage');
                  shouldDie = false;
                  addLog && addLog(`  > ${b.name}[${i}] Undying Rage triggered! Survived with 1 HP.`);
                }
                const rg = t._passives.find(p => p && (p.name === 'Regeloop' || p.name === 'RegelOOP' || p.name === 'REGLOOP'));
                if (rg && (rg._uses == null || rg._uses < 3)) {
                  rg._uses = Number(rg._uses || 0) + 1;
                  t.currentHealth = 4;
                  noteSurvived(t, 'Regeloop');
                  t.effects = (t.effects || []).filter(e => !(e && (e.kind === 'buff' || e.kind === 'debuff')));
                  try { recomputeModifiers(t); } catch (e) {}
                  shouldDie = false;
                  addLog && addLog(`  > ${b.name}[${i}] Regeloop triggered (${rg._uses}/3)! Restored to 4 HP and cleansed buffs/debuffs.`);
                }
              }
            } catch (e) {}
            if (shouldDie && tryBossPhaseRevive(t, b.name, i)) {
              shouldDie = false;
            }
            if (shouldDie && tryPhoenixRebirth(t, b.name, i)) {
              shouldDie = false;
              noteSurvived(t, 'Phoenix Rebirth');
            }
            if (shouldDie) {
              deadNow.push({ boardName: b.name, index: i, tile: t });
            }
          }
        });
      });

      if (deadNow.length > 0) {
        // process onDeath effects immediately (similar to earlier immediateDeathProcessing)
        const pendingOnDeathVisuals = [];
        const pendingOnDeathApplies = [];
        const sideFromBoard = (boardName) => {
          if ((boardName || '').startsWith('p1')) return 'p1';
          if ((boardName || '').startsWith('p2')) return 'p2';
          return 'p3';
        };
        const boardForSide = (side) => (side === 'p1' ? cP1 : (side === 'p2' ? cP2 : cP3));
        deadNow.forEach(dead => {
          addLog && addLog(`Processing death of ${dead.boardName}[${dead.index}] (post-cast)`);
          allBoardsLocal.forEach(ownerBoard => {
            (ownerBoard.arr || []).forEach((ownerTile, ownerIdx) => {
              if (!ownerTile) return;
              const passiveList = (ownerTile._passives && Array.isArray(ownerTile._passives))
                ? ownerTile._passives
                : (ownerTile.hero && Array.isArray(ownerTile.hero.passives) ? ownerTile.hero.passives : []);
              const effectList = Array.isArray(ownerTile.effects) ? ownerTile.effects : [];
              const extraPassives = (passiveList || []).filter(p => !(effectList || []).some(e => e && p && e.name === p.name));
              const onDeathEffects = (effectList || []).concat(extraPassives || []);
              (onDeathEffects || []).forEach(effect => {
                if (!effect || !effect.onDeath) return;
                const ownerSide = sideFromBoard(ownerBoard.name);
                const deadSide = sideFromBoard(dead.boardName);
                if (ownerSide !== deadSide) return;
                const od = effect.onDeath;
                if (od && od.onlySelf) {
                  if (ownerBoard.name !== dead.boardName) return;
                  if (ownerIdx !== dead.index) return;
                }
                if (od.type === 'healAlliesExceptSelf') {
                  const healVal = Number(od.value || 0);
                  const targetArr = boardForSide(ownerSide);
                  (targetArr || []).forEach((allyTile, ai) => {
                    if (!allyTile || !allyTile.hero || allyTile._dead) return;
                    if (ai === ownerIdx) return;
                    pendingOnDeathApplies.push({ type: 'heal', value: Number(healVal || 0), boardName: ownerBoard.name, index: ai, effectName: effect.name });
                    pendingOnDeathVisuals.push({ type: 'pre', target: { boardName: ownerBoard.name, index: ai }, effectName: effect.name, amount: healVal, ownerBoardName: ownerBoard.name, ownerIndex: ownerIdx });
                    pendingOnDeathVisuals.push({ type: 'pulse', target: { boardName: ownerBoard.name, index: ai }, effectName: effect.name, action: 'heal', amount: healVal, ownerBoardName: ownerBoard.name, ownerIndex: ownerIdx });
                  });
                } else if (od.type === 'damageEnemiesWithSpeedAtMost') {
                  const enemySides = isFfa3
                    ? getAliveSidesMain(cP1, cP2, cP3).filter(s => s !== ownerSide)
                    : [ownerSide === 'p1' ? 'p2' : 'p1'];
                  pendingOnDeathVisuals.push({ type: 'pre', target: { boardName: ownerBoard.name, index: ownerIdx }, effectName: effect.name, amount: Number(od.value || 0), ownerBoardName: ownerBoard.name, ownerIndex: ownerIdx });
                  enemySides.forEach((side) => {
                    const targetArr = boardForSide(side);
                    const targetBoardName = side === 'p1' ? 'p1Board' : (side === 'p2' ? 'p2Board' : 'p3Board');
                    (targetArr || []).forEach((enemyTile, ei) => {
                      if (!enemyTile || !enemyTile.hero || enemyTile._dead) return;
                      try { recomputeModifiers(enemyTile); } catch (e) {}
                      const speedVal = Number(enemyTile.currentSpeed != null ? enemyTile.currentSpeed : (enemyTile.hero && enemyTile.hero.speed) || 0);
                      if (speedVal <= Number(od.maxSpeed || 0)) {
                        pendingOnDeathVisuals.push({ type: 'pulse', target: { boardName: targetBoardName, index: ei }, effectName: effect.name, action: 'damage', amount: Number(od.value || 0), ownerBoardName: ownerBoard.name, ownerIndex: ownerIdx });
                        pendingOnDeathApplies.push({ type: 'damage', value: Number(od.value || 0), ignoreArmor: !!od.ignoreArmor, boardName: targetBoardName, index: ei, source: `${dead.boardName}[${dead.index}]`, effectName: effect.name });
                      }
                    });
                  });
                }
              });
            });
          });
        });

        if (pendingOnDeathVisuals.length > 0 && typeof onStep === 'function') {
          pendingOnDeathVisuals.forEach(v => {
            if (!v) return;
            if (v.type === 'pre') {
              const pre = { type: 'effectPreCast', target: v.target, effectName: v.effectName, amount: v.amount, scale: getEffectPrecastScale(v.amount), ownerBoardName: v.ownerBoardName, ownerIndex: v.ownerIndex };
              try { onStep({ p1Board: cloneArr(cP1), p2Board: cloneArr(cP2), p3Board: cloneArr(cP3), p1Reserve: cloneArr(cR1), p2Reserve: cloneArr(cR2), p3Reserve: cloneArr(cR3), priorityPlayer, lastAction: pre }); } catch (e) {}
            }
            if (v.type === 'pulse') {
              const pulse = { type: 'effectPulse', target: v.target, effectName: v.effectName, action: v.action, amount: v.amount, ownerBoardName: v.ownerBoardName, ownerIndex: v.ownerIndex };
              try { onStep({ p1Board: cloneArr(cP1), p2Board: cloneArr(cP2), p3Board: cloneArr(cP3), p1Reserve: cloneArr(cR1), p2Reserve: cloneArr(cR2), p3Reserve: cloneArr(cR3), priorityPlayer, lastAction: pulse }); } catch (e) {}
            }
          });
          try { await waitMs(scaleDelay(500)); } catch (e) {}
        }

        pendingOnDeathApplies.forEach(ap => {
          try {
            if (ap.type === 'heal') {
              const arr = (ap.boardName || '').startsWith('p1') ? cP1 : ((ap.boardName || '').startsWith('p2') ? cP2 : cP3);
              const tile = (arr || [])[ap.index];
              if (!tile) return;
              applyHealthDelta(tile, Number(ap.value || 0));
              addLog && addLog(`  > ${ap.effectName} healed ${ap.value} to ${ap.boardName}[${ap.index}] due to death`);
            } else if (ap.type === 'damage') {
              const arr = (ap.boardName || '').startsWith('p1') ? cP1 : ((ap.boardName || '').startsWith('p2') ? cP2 : cP3);
              const tile = (arr || [])[ap.index];
              if (!tile) return;
              applyPayloadToTarget(
                { action: 'damage', value: Number(ap.value || 0), ignoreArmor: !!ap.ignoreArmor, source: ap.source },
                { boardName: ap.boardName, index: ap.index, tile },
                addLog,
                { p1Board: cP1, p2Board: cP2, p3Board: cP3, p1Reserve: cR1, p2Reserve: cR2, p3Reserve: cR3 },
                null,
                true
              );
              addLog && addLog(`  > ${ap.effectName} damaged ${ap.boardName}[${ap.index}] for ${ap.value} due to death`);
            }
          } catch (e) {}
        });

        // Emit pre-death state so reaction emotes render before removal
        try {
          if (deadNow.length > 0 && typeof onStep === 'function') {
            onStep({ p1Board: cloneArr(cP1), p2Board: cloneArr(cP2), p3Board: cloneArr(cP3), p1Reserve: cloneArr(cR1), p2Reserve: cloneArr(cR2), p3Reserve: cloneArr(cR3), priorityPlayer, lastAction: { type: 'preDeath' } });
          }
        } catch (e) {}

        // Mark dead tiles and clear their state
        deadNow.forEach(dead => {
          try {
            const { boardName, index, tile } = dead;
            if (!tile) return;
            if (tile.hero && tile.hero.leavesCorpse === false) {
              const removedName = tile.hero && tile.hero.name ? tile.hero.name : 'minion';
              tile.hero = null;
              tile._dead = false;
              delete tile._freshCorpse;
              tile.effects = [];
              tile.currentHealth = null;
              tile.currentArmor = null;
              tile.currentSpeed = null;
              tile.currentEnergy = null;
              tile.spellCasts = [];
              tile._castsRemaining = null;
              tile._passives = null;
              addLog && addLog(`  > Removed ${removedName} from ${boardName}[${index}] on death (post-cast)`);
              return;
            }
            tile._dead = true;
            tile._freshCorpse = true;
            tile.effects = [];
            tile.spellCasts = [];
            tile.currentEnergy = 0;
            addLog && addLog(`  > Marked ${boardName}[${index}] as dead and cleared effects (post-cast)`);
            // If we can attribute the kill, check for Bounty passive on the killer
            try {
              // find the most recent damage event for this tile
              const ev = recent.slice().reverse().find(r => r && r.boardName === boardName && Number(r.index) === Number(index) && r.source);
              if (ev && typeof ev.source === 'string') {
                const m = ev.source.match(/^(p[123]Board)\[(\d+)\]$/);
                if (m) {
                  const srcBoardName = m[1];
                  const srcIndex = Number(m[2]);
                  const srcArr = srcBoardName === 'p1Board' ? cP1 : (srcBoardName === 'p2Board' ? cP2 : cP3);
                  const srcTile = (srcArr || [])[srcIndex];
                  if (srcTile && !srcTile._dead) { // dead heroes cannot trigger passives
                    // Check both _passives (runtime) and hero.passives (fallback) for Bounty passive
                    const hasBounty = (srcTile._passives && Array.isArray(srcTile._passives) && srcTile._passives.some(pp => pp && pp.name === 'Bounty'))
                      || (srcTile.hero && srcTile.hero.passives && Array.isArray(srcTile.hero.passives) && srcTile.hero.passives.some(pp => pp && pp.name === 'Bounty'));
                    if (hasBounty) {
                      // apply Bounty: heal 2 and apply Strength effect
                      applyHealthDelta(srcTile, 2);
                      addLog && addLog(`  > Bounty passive: healed ${srcBoardName}[${srcIndex}] for 2 HP`);
                      try { applyEffectsToTile(srcTile, [EFFECTS.Strength], addLog, { boardName: srcBoardName, index: srcIndex, tile: srcTile }); } catch (e) {}
                      try { recomputeModifiers(srcTile); } catch (e) {}
                      // emit UI pulses for the bounty heal and effect application
                      try { if (typeof onStep === 'function') onStep({ p1Board: cloneArr(cP1), p2Board: cloneArr(cP2), p1Reserve: cloneArr(cR1), p2Reserve: cloneArr(cR2), priorityPlayer, lastAction: { type: 'effectPulse', target: { boardName: srcBoardName, index: srcIndex }, effectName: 'Bounty', action: 'heal', amount: 2 } }); } catch (e) {}
                      try { if (typeof onStep === 'function') onStep({ p1Board: cloneArr(cP1), p2Board: cloneArr(cP2), p1Reserve: cloneArr(cR1), p2Reserve: cloneArr(cR2), priorityPlayer, lastAction: { type: 'effectApplied', target: { boardName: srcBoardName, index: srcIndex }, effectName: 'Strength' } }); } catch (e) {}
                      try { if (typeof onStep === 'function') onStep({ p1Board: cloneArr(cP1), p2Board: cloneArr(cP2), p1Reserve: cloneArr(cR1), p2Reserve: cloneArr(cR2), priorityPlayer, lastAction: { type: 'bountyActivated', source: { boardName: srcBoardName, index: srcIndex }, victim: { boardName: boardName, index: index }, heal: 2, appliedEffect: 'Strength' } }); } catch (e) {}
                    }

                    // Predator's Pace: on kill, gain +2 Energy and heal 4 immediately
                    try {
                      if (srcTile.hero && srcTile.hero._towerPredatorPace) {
                        ensureTileHealthInitialized(srcTile);
                        srcTile.currentEnergy = Number(srcTile.currentEnergy != null ? srcTile.currentEnergy : ((srcTile.hero && srcTile.hero.energy) || 0)) + 2;
                        clampEnergy(srcTile);
                        srcTile.currentHealth = capHealthForTile(srcTile, Number(srcTile.currentHealth || 0) + 4);
                        addLog && addLog(`  > Predator's Pace: ${srcBoardName}[${srcIndex}] gained +2 Energy and healed 4 HP`);
                        try { if (typeof onStep === 'function') onStep({ p1Board: cloneArr(cP1), p2Board: cloneArr(cP2), p1Reserve: cloneArr(cR1), p2Reserve: cloneArr(cR2), priorityPlayer, lastAction: { type: 'effectPulse', target: { boardName: srcBoardName, index: srcIndex }, effectName: 'Predator\'s Pace', action: 'heal', amount: 4 } }); } catch (e) {}
                      }
                    } catch (e) {}

                    // Handle on-kill effects from active buffs (e.g., Give A Quest)
                    try {
                      const killEffects = (srcTile.effects && Array.isArray(srcTile.effects)) ? srcTile.effects.filter(eff => eff && eff.onKill) : [];
                      for (const eff of killEffects) {
                        const cfg = eff.onKill || {};
                        const healAmt = Number(cfg.heal || 0);
                        if (healAmt) {
                          applyHealthDelta(srcTile, healAmt);
                          addLog && addLog(`  > ${eff.name} onKill: healed ${srcBoardName}[${srcIndex}] for ${healAmt} HP`);
                          try { if (typeof onStep === 'function') onStep({ p1Board: cloneArr(cP1), p2Board: cloneArr(cP2), p1Reserve: cloneArr(cR1), p2Reserve: cloneArr(cR2), priorityPlayer, lastAction: { type: 'effectPulse', target: { boardName: srcBoardName, index: srcIndex }, effectName: eff.name, action: 'heal', amount: healAmt } }); } catch (e) {}
                        }
                        if (cfg.applyEffect) {
                          const applyKey = cfg.applyEffect;
                          const effectToApply = (typeof applyKey === 'string')
                            ? (EFFECTS[applyKey] || Object.values(EFFECTS).find(e2 => e2 && e2.name === applyKey))
                            : applyKey;
                          if (effectToApply) {
                            try { applyEffectsToTile(srcTile, [effectToApply], addLog, { boardName: srcBoardName, index: srcIndex, tile: srcTile }, { by: eff.by }); } catch (e) {}
                            try { if (typeof onStep === 'function') onStep({ p1Board: cloneArr(cP1), p2Board: cloneArr(cP2), p1Reserve: cloneArr(cR1), p2Reserve: cloneArr(cR2), priorityPlayer, lastAction: { type: 'effectApplied', target: { boardName: srcBoardName, index: srcIndex }, effectName: effectToApply.name } }); } catch (e) {}
                          }
                        }
                        if (cfg.energyEqualToSpeed) {
                          const gain = Math.max(0, Number(srcTile.currentSpeed != null ? srcTile.currentSpeed : (srcTile.hero && srcTile.hero.speed) || 0));
                          if (gain > 0) {
                            try { if (typeof onStep === 'function') onStep({ p1Board: cloneArr(cP1), p2Board: cloneArr(cP2), p3Board: cloneArr(cP3), p1Reserve: cloneArr(cR1), p2Reserve: cloneArr(cR2), p3Reserve: cloneArr(cR3), priorityPlayer, lastAction: { type: 'energyIncrement', target: { boardName: srcBoardName, index: srcIndex }, amount: gain, effectName: eff.name } }); } catch (e) {}
                            srcTile.currentEnergy = Number(srcTile.currentEnergy != null ? srcTile.currentEnergy : (srcTile.hero && srcTile.hero.energy) || 0) + gain;
                            clampEnergy(srcTile);
                            addLog && addLog(`  > ${eff.name} onKill: ${srcBoardName}[${srcIndex}] gained ${gain} Energy`);
                          }
                        }
                        if (cfg.consume && srcTile.effects && Array.isArray(srcTile.effects)) {
                          const idxToRemove = (() => {
                            for (let i = srcTile.effects.length - 1; i >= 0; i--) {
                              if (srcTile.effects[i] && srcTile.effects[i].name === eff.name) return i;
                            }
                            return -1;
                          })();
                          if (idxToRemove !== -1) {
                            const removed = srcTile.effects.splice(idxToRemove, 1)[0];
                            addLog && addLog(`  > ${removed && removed.name} onKill consumed on ${srcBoardName}[${srcIndex}]`);
                          }
                        }
                      }
                    } catch (e) {}
                  }
                }
              }
            } catch (e) {}
          } catch (e) {}
        });

        try {
          if (deadNow.length > 0 && typeof onStep === 'function') {
            onStep({ p1Board: cloneArr(cP1), p2Board: cloneArr(cP2), p3Board: cloneArr(cP3), p1Reserve: cloneArr(cR1), p2Reserve: cloneArr(cR2), p3Reserve: cloneArr(cR3), priorityPlayer, lastAction: { type: 'deathApplied' } });
          }
        } catch (e) {}

        // After marking deaths, check main boards (reserves excluded) for a game end
        try {
          const winner = evaluateGameWinner(cP1, cP2, cP3, priorityPlayer);
          if (winner) {
            gameWinner = winner;
            addLog && addLog(`Game end detected: ${winner}`);
          }
        } catch (e) {}
      }
    } catch (e) {}

    // Post-cast pause and re-collect after each cast, not after all casts
    try {
      // Notify UI that engine is pausing between casts (duration in ms)
      try { if (typeof onStep === 'function') onStep({ p1Board: cloneArr(cP1), p2Board: cloneArr(cP2), p1Reserve: cloneArr(cR1), p2Reserve: cloneArr(cR2), priorityPlayer, lastAction: { type: 'postCastWait', duration: scaledPostCastDelayMs } }); } catch (e) {}
      await waitMs(scaledPostCastDelayMs);
      if (movedHeroLocationsThisCast.length > 0) {
        const getBoardByName = (boardName) => {
          if ((boardName || '').startsWith('p1')) return cP1;
          if ((boardName || '').startsWith('p2')) return cP2;
          if ((boardName || '').startsWith('p3')) return cP3;
          return null;
        };
        movedHeroLocationsThisCast.forEach(({ boardName, index }) => {
          try {
            const arr = getBoardByName(boardName);
            const tile = (arr || [])[index];
            if (!tile || !tile.hero || tile._dead) return;
            tile.spellCasts = [];
            tile._lastAutoCastEnergy = Number.NEGATIVE_INFINITY;
            addLog && addLog(`  > Recalculating queued casts for relocated hero ${boardName}[${index}]`);
          } catch (e) {}
        });
      }
      autoCastFromBoard(cP1, 'p1Board');
      autoCastFromBoard(cP2, 'p2Board');
      if (isFfa3) autoCastFromBoard(cP3, 'p3Board');
      // Rebuild pendingCasts from current tile.spellCasts, excluding any already processed
      pendingCasts = collectSpellCasts(cP1, cP2, cP3, cR1, cR2, cR3).filter(pc => !(pc.payload && typeof pc.payload.queuedId !== 'undefined' && processedQueuedIds.has(pc.payload.queuedId)));
      if (pendingCasts.length > 0) addLog && addLog(`Found ${pendingCasts.length} pending cast(s) after re-collect`);
    } catch (e) {}
  }
  clearCastUid();

  // (Death processing handled immediately after each cast now.)

  // Tick down effect durations and remove expired only on main boards; reserves remain inert
  [cP1, cP2, cP3].forEach(arr => {
    (arr || []).forEach((t, i) => {
      if (!t || !t.hero || !t.effects) return;
      t.effects = (t.effects || []).filter(e => {
        if (!e) return false;
        if (typeof e.duration === 'number' && e.duration > 0) {
          e.duration -= 1;
        }
        return !(typeof e.duration === 'number' && e.duration <= 0);
      });
      if (Array.isArray(t._passives)) {
        t._passives = t._passives.filter(p => {
          if (!p) return false;
          if (typeof p.duration === 'number' && p.duration > 0) {
            p.duration -= 1;
          }
          return !(typeof p.duration === 'number' && p.duration <= 0);
        });
      }
      if (t.hero._mapEffect && !t.effects.some(e => e && e._mapEffect)) delete t.hero._mapEffect;
      // After removing expired effects, recompute modifiers so stats update
      try { recomputeModifiers(t); } catch (e) {}
    });
  });

  // End-of-round tower augment hook: cleanse 1 debuff and heal a flat amount.
  [
    { arr: cP1, boardName: 'p1Board' },
    { arr: cP2, boardName: 'p2Board' },
    { arr: cP3, boardName: 'p3Board' }
  ].forEach(({ arr, boardName }) => {
    (arr || []).forEach((tile, index) => {
      if (!tile || !tile.hero || tile._dead) return;
      if (!healingAugmentsActive) return;
      const healAmount = Number(tile.hero._towerRoundCleanseHeal || 0);
      if (healAmount <= 0) return;

      const effectList = Array.isArray(tile.effects) ? tile.effects : [];
      const debuffIndex = effectList.findIndex(e => e && e.kind === 'debuff');
      if (debuffIndex < 0) return;

      tile.effects = effectList.filter((_, effectIndex) => effectIndex !== debuffIndex);
      if (healAmount > 0) {
        try {
          if (typeof onStep === 'function') {
            onStep({
              p1Board: cloneArr(cP1), p2Board: cloneArr(cP2), p3Board: cloneArr(cP3),
              p1Reserve: cloneArr(cR1), p2Reserve: cloneArr(cR2), p3Reserve: cloneArr(cR3),
              priorityPlayer,
              lastAction: {
                type: 'effectPulse',
                target: { boardName, index },
                effectName: 'Absolving Grace',
                action: 'heal',
                  amount: healAmount,
                phase: 'endRound'
              }
            });
          }
        } catch (e) {}
        applyHealthDelta(tile, healAmount);
      }
      addLog && addLog(`  > Absolving Grace cleansed 1 debuff and healed ${healAmount} on ${boardName}[${index}]`);
      try { recomputeModifiers(tile); } catch (e) {}
    });
  });

  // End-of-round boss augment hook: Astral Dominion.
  // Each debuffed enemy loses 1 Energy and takes true damage; caster gains 1 Energy per affected enemy.
  const boardSide = (boardName) => {
    if ((boardName || '').startsWith('p1')) return 'p1';
    if ((boardName || '').startsWith('p2')) return 'p2';
    return 'p3';
  };
  const enemyMainBoardsForSide = (side) => {
    if (side === 'p1') return [{ arr: cP2, boardName: 'p2Board' }, { arr: cP3, boardName: 'p3Board' }];
    if (side === 'p2') return [{ arr: cP1, boardName: 'p1Board' }, { arr: cP3, boardName: 'p3Board' }];
    return [{ arr: cP1, boardName: 'p1Board' }, { arr: cP2, boardName: 'p2Board' }];
  };

  [
    { arr: cP1, boardName: 'p1Board' },
    { arr: cP2, boardName: 'p2Board' },
    { arr: cP3, boardName: 'p3Board' }
  ].forEach(({ arr, boardName }) => {
    (arr || []).forEach((tile, index) => {
      if (!tile || !tile.hero || tile._dead) return;
      const damagePerTarget = Number(tile.hero._towerAstralDominionDamage || 0);
      if (damagePerTarget <= 0) return;

      const side = boardSide(boardName);
      const enemyBoards = enemyMainBoardsForSide(side);
      let affectedEnemies = 0;

      enemyBoards.forEach(({ arr: enemyArr, boardName: enemyBoardName }) => {
        (enemyArr || []).forEach((enemyTile, enemyIndex) => {
          if (!enemyTile || !enemyTile.hero || enemyTile._dead) return;
          const debuffCount = Array.isArray(enemyTile.effects)
            ? enemyTile.effects.filter(e => e && e.kind === 'debuff').length
            : 0;
          if (debuffCount <= 0) return;

          affectedEnemies += 1;

          enemyTile.currentEnergy = Math.max(0, Number(enemyTile.currentEnergy || 0) - 1);
          clampEnergy(enemyTile);

          try {
            if (typeof onStep === 'function') {
              onStep({
                p1Board: cloneArr(cP1), p2Board: cloneArr(cP2), p3Board: cloneArr(cP3),
                p1Reserve: cloneArr(cR1), p2Reserve: cloneArr(cR2), p3Reserve: cloneArr(cR3),
                priorityPlayer,
                lastAction: {
                  type: 'effectPulse',
                  target: { boardName: enemyBoardName, index: enemyIndex },
                  effectName: 'Astral Dominion',
                  action: 'damage',
                  amount: damagePerTarget,
                  phase: 'endRound'
                }
              });
            }
          } catch (e) {}

          applyPayloadToTarget(
            { action: 'damage', value: damagePerTarget, ignoreArmor: true, source: 'Astral Dominion' },
            { boardName: enemyBoardName, index: enemyIndex, tile: enemyTile },
            addLog,
            { p1Board: cP1, p2Board: cP2, p3Board: cP3, p1Reserve: cR1, p2Reserve: cR2, p3Reserve: cR3 },
            null,
            true
          );
        });
      });

      if (affectedEnemies > 0) {
        tile.currentEnergy = Number(tile.currentEnergy || 0) + affectedEnemies;
        clampEnergy(tile);
        try {
          if (typeof onStep === 'function') {
            onStep({
              p1Board: cloneArr(cP1), p2Board: cloneArr(cP2), p3Board: cloneArr(cP3),
              p1Reserve: cloneArr(cR1), p2Reserve: cloneArr(cR2), p3Reserve: cloneArr(cR3),
              priorityPlayer,
              lastAction: {
                type: 'energyIncrement',
                target: { boardName, index },
                amount: affectedEnemies,
                effectName: 'Astral Dominion'
              }
            });
          }
        } catch (e) {}
        addLog && addLog(`  > Astral Dominion struck ${affectedEnemies} debuffed enemy(ies); ${boardName}[${index}] gained ${affectedEnemies} Energy`);
      }
    });
  });

  // Resolve lethal end-of-round damage (e.g., Astral Dominion) so 0 HP units
  // do not remain alive until the next cast phase.
  const resolveEndRoundDeaths = () => {
    const allBoards = [
      { arr: cP1, name: 'p1Board' },
      { arr: cP2, name: 'p2Board' },
      { arr: cP3, name: 'p3Board' },
      { arr: cR1, name: 'p1Reserve' },
      { arr: cR2, name: 'p2Reserve' },
      { arr: cR3, name: 'p3Reserve' }
    ];

    allBoards.forEach(({ arr, name }) => {
      (arr || []).forEach((tile, index) => {
        if (!tile || !tile.hero || tile._dead) return;
        const hp = (typeof tile.currentHealth === 'number')
          ? Number(tile.currentHealth)
          : Number((tile.hero && tile.hero.health) || 0);
        if (hp > 0) return;

        let shouldDie = true;
        try {
          if (!tile._passives && tile.hero && Array.isArray(tile.hero.passives)) {
            tile._passives = tile.hero.passives.map(e => ({ ...e }));
          }
          if (Array.isArray(tile._passives)) {
            const ur = tile._passives.find(p => p && (p.name === 'Undying Rage' || p.name === 'UndyingRage') && !p._used);
            if (ur) {
              ur._used = true;
              tile.currentHealth = 1;
              noteSurvived(tile, 'Undying Rage');
              shouldDie = false;
            }
            const rg = tile._passives.find(p => p && (p.name === 'Regeloop' || p.name === 'RegelOOP' || p.name === 'REGLOOP'));
            if (rg && (rg._uses == null || rg._uses < 3)) {
              rg._uses = Number(rg._uses || 0) + 1;
              tile.currentHealth = 4;
              noteSurvived(tile, 'Regeloop');
              tile.effects = (tile.effects || []).filter(e => !(e && (e.kind === 'buff' || e.kind === 'debuff')));
              try { recomputeModifiers(tile); } catch (e) {}
              shouldDie = false;
            }
          }
        } catch (e) {}

        if (shouldDie && tryBossPhaseRevive(tile, name, index)) {
          shouldDie = false;
        }
        if (shouldDie && tryPhoenixRebirth(tile, name, index)) {
          shouldDie = false;
          noteSurvived(tile, 'Phoenix Rebirth');
        }
        if (!shouldDie) return;

        if (tile.hero && tile.hero.leavesCorpse === false) {
          tile.hero = null;
          tile._dead = false;
          delete tile._freshCorpse;
          tile.effects = [];
          tile.currentHealth = null;
          tile.currentArmor = null;
          tile.currentSpeed = null;
          tile.currentEnergy = null;
          tile.spellCasts = [];
          tile._castsRemaining = null;
          tile._passives = null;
          addLog && addLog(`  > Removed ${name}[${index}] on end-of-round death`);
          return;
        }

        tile._dead = true;
        tile._freshCorpse = true;
        tile.effects = [];
        tile.spellCasts = [];
        tile.currentEnergy = 0;
        addLog && addLog(`  > Marked ${name}[${index}] as dead (end-of-round)`);
      });
    });
  };

  resolveEndRoundDeaths();

  // End-of-round hooks (placeholder)
  addLog && addLog('end of round');
  // Priority will be switched by server after movement phase completes (see server.js)

  // Final winner check (in case no early detection occurred during casts)
  try {
    if (!gameWinner) {
      gameWinner = evaluateGameWinner(cP1, cP2, cP3, priorityPlayer);
    }
  } catch (e) {}

  // Notify UI that the round is complete
  try {
    if (typeof onStep === 'function') {
      onStep({
        p1Board: cloneArr(cP1),
        p2Board: cloneArr(cP2),
        p1Reserve: cloneArr(cR1),
        p2Reserve: cloneArr(cR2),
        priorityPlayer,
        lastAction: { type: 'roundComplete', winner: gameWinner || null }
      });
    }
  } catch (e) {}

  return {
    p1Board: cP1,
    p2Board: cP2,
    p1Reserve: cR1,
    p2Reserve: cR2,
    priorityPlayer,
    winner: gameWinner,
    lastCastActionBySide: lastCastBySide
  };
}

export default {
  executeRound
};
