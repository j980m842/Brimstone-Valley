/**
 * Easy AI - Makes basic strategic decisions using point-based evaluation
 * 
 * Evaluation Formula:
 * Hero Points = Effective_Combat_Value + (Tile_Value × Expected_Turns_Alive)
 * Where:
 *   Effective_Combat_Value = √(HP × (HP + Armor × 4))
 *   Expected_Turns_Alive = Effective_Combat_Value / 4
 */

import { getSpellById } from '../spells.js';
import { getEffectByName } from '../effects.js';
import { HEROES } from '../heroes.js';
import { indexToRow, indexToColumn, resolveTargets, columnIndicesForBoard } from '../targeting.js';
import { evaluateEffectValue } from './effectValue.js';

const EASY_AI_DEBUG = (() => {
  try {
    if (typeof window !== 'undefined' && window?.localStorage) {
      const explicit = window.localStorage.getItem('easyAiDebug');
      if (explicit != null) {
        const normalized = String(explicit).trim().toLowerCase();
        return normalized === '1' || normalized === 'true' || normalized === 'on';
      }
      // Default to enabled in local dev for easier AI diagnostics.
      if (typeof import.meta !== 'undefined' && import.meta?.env?.DEV) {
        return true;
      }
    }
  } catch (_) {
    // Ignore localStorage access issues and fall through.
  }
  return typeof process !== 'undefined' && process?.env?.EASY_AI_DEBUG === '1';
})();
const aiLog = (...args) => {
  if (EASY_AI_DEBUG) console.log(...args);
};

/**
 * Calculate the effective combat value (ECV) of a hero
 * ECV models the synergy between health and armor
 * @param {Object} hero - Hero object with health, armor properties
 * @returns {number} Effective combat value
 */
function calculateEffectiveCombatValue(hero, tile = null) {
  const health = tile
    ? Number(tile.currentHealth ?? hero.currentHealth ?? hero.health ?? 0)
    : (hero.currentHealth || hero.health || 0);
  const armor = tile
    ? Number(tile.currentArmor ?? hero.currentArmor ?? hero.armor ?? 0)
    : (hero.currentArmor || hero.armor || 0);
  
  // ECV = √(HP × (HP + Armor × 6))
  // This creates multiplicative scaling where armor and health synergize
  return Math.sqrt(Math.max(0, health) * (Math.max(0, health) + armor * 6));
}

/**
 * Calculate the base stats value of a hero (for ban decisions)
 * @param {Object} hero - Hero object with health, armor properties
 * @returns {number} Base value (health + armor*3)
 */
function calculateBaseStats(hero) {
  const health = hero.currentHealth || hero.health || 0;
  const armor = hero.currentArmor || hero.armor || 0;
  return health + (armor * 5);
}

/**
 * Estimate spell damage/healing based on actual board positions
 * Simulates casting the spell from a specific tile position
 * @param {Object} spell - Spell object
 * @param {number} tileIndex - Index of tile on main board (0-8) or -1/-2 for reserve
 * @param {boolean} isP2 - Whether this is P2's perspective
 * @param {Array} enemyBoard - Enemy main board (9 tiles)
 * @param {Array} enemyReserve - Enemy reserve board (2 tiles)
 * @param {Array} allyBoard - Ally main board (9 tiles)
 * @param {Array} allyReserve - Ally reserve board (2 tiles)
 * @returns {number} Estimated total impact of the spell
 */
const getFormulaBaseValue = (formula = {}, casterSpellPower = 0, casterHero = null, targetRef = null) => {
  if (!formula) return 0;
  const baseValue = Number(formula.value || 0);
  const casterCurrentHealth = Number(casterHero?.currentHealth ?? casterHero?.health ?? 0);
  const casterMaxHealth = Number(casterHero?.health ?? casterHero?.maxHealth ?? casterCurrentHealth);
  const casterMissingHealth = Math.max(0, casterMaxHealth - casterCurrentHealth);
  const targetTile = targetRef?.tile;
  const targetHero = targetRef?.hero ?? targetTile?.hero ?? null;
  const targetSpeed = Math.max(1, Number(targetTile?.currentSpeed ?? targetHero?.currentSpeed ?? targetHero?.speed ?? 3));
  if (formula.type === 'roll') {
    const die = Number(formula.die || 6);
    const base = Number(formula.base || 0);
    const avgRoll = (die + 1) / 2;
    return (formula.ignoreSpellPower ? (base + avgRoll) : (base + avgRoll + casterSpellPower));
  }
  if (formula.type === 'attackPower') {
    let total = formula.ignoreSpellPower ? baseValue : (baseValue + casterSpellPower);
    if (formula.addCasterMissingHealthHalf) {
      total += Math.floor(casterMissingHealth / 2);
    }
    if (formula.addCasterMissingHealth) {
      total += casterMissingHealth;
    }
    if (formula.divideByTargetSpeed) {
      const quotient = total / targetSpeed;
      total = formula.roundUp ? Math.ceil(quotient) : Math.floor(quotient);
    }
    return total;
  }
  if (formula.type === 'healPower') {
    return baseValue + casterSpellPower;
  }
  return baseValue;
};

const getArmorAdjustedDamage = (formula = {}, rawDamage = 0, targetArmor = 0) => {
  if (formula.ignoreArmor || formula.type === 'damage') return Math.max(0, Number(rawDamage || 0));
  const armorMultiplier = Math.max(0, Number(formula.armorMultiplier || 1));
  return Math.max(0, Number(rawDamage || 0) - (Number(targetArmor || 0) * armorMultiplier));
};

const getTileEffects = (tile) => {
  if (Array.isArray(tile?.effects)) return tile.effects;
  if (Array.isArray(tile?.hero?.effects)) return tile.hero.effects;
  return [];
};

const createTargetRef = (tile, index, side, reserve = false) => {
  if (!tile || !tile.hero) return null;
  return { hero: tile.hero, tile, index, side, reserve };
};

const createVirtualTargetRef = (hero, index, side) => {
  if (!hero) return null;
  return {
    hero,
    tile: {
      hero,
      effects: Array.isArray(hero.effects) ? hero.effects : []
    },
    index,
    side,
    reserve: index < 0
  };
};

const pushTargetRef = (list, targetRef) => {
  if (targetRef && targetRef.hero) list.push(targetRef);
};

const countEffectsByKind = (tile, kind) => getTileEffects(tile).filter(effect => effect && effect.kind === kind).length;
const countEffectsByName = (tile, effectName) => getTileEffects(tile).filter(effect => effect && effect.name === effectName).length;
const countMissingHealth = (tile) => {
  const hero = tile?.hero;
  if (!hero) return 0;
  const currentHealth = Number(tile?.currentHealth ?? hero.currentHealth ?? hero.health ?? 0);
  const maxHealth = Number(hero.health ?? hero.maxHealth ?? currentHealth);
  return Math.max(0, maxHealth - currentHealth);
};

const getEffectScore = (effect) => {
  const resolved = typeof effect === 'string' ? getEffectByName(effect) : effect;
  if (!resolved) return 0;
  let score = 0;
  if (resolved.pulse && typeof resolved.pulse.value === 'number') {
    score += Math.abs(resolved.pulse.value);
  }
  if (resolved.modifiers && typeof resolved.modifiers === 'object') {
    score += Object.values(resolved.modifiers)
      .reduce((sum, val) => sum + Math.abs(Number(val) || 0), 0);
  }
  if (resolved.onTargeted && typeof resolved.onTargeted.value === 'number') {
    score += Math.abs(resolved.onTargeted.value);
  }
  if (resolved.onDamaged && typeof resolved.onDamaged.value === 'number') {
    score += Math.abs(resolved.onDamaged.value);
  }
  if (resolved.onDeath && typeof resolved.onDeath.value === 'number') {
    score += Math.abs(resolved.onDeath.value);
  }
  return score > 0 ? score : 1;
};

const getAdvancedEffectScore = (effect, targetTile, evaluationOptions = {}) => {
  return evaluateEffectValue(effect, {
    useOverrides: evaluationOptions.useEffectEvaluationOverrides !== false,
    targetArmor: targetTile?.currentArmor ?? targetTile?.hero?.currentArmor ?? targetTile?.hero?.armor,
  });
};

const getRemovedEffectValue = (effect, targetTile, evaluationOptions = {}) => {
  const resolved = typeof effect === 'string' ? getEffectByName(effect) : effect;
  return Math.max(
    getEffectScore(resolved),
    getAdvancedEffectScore(resolved, targetTile, evaluationOptions),
  );
};

const getConditionalDamageBranch = (post, casterTile, targetRef) => {
  const casterHealth = getRuntimeHealth(casterTile);
  const targetHealth = getRuntimeHealth(targetRef?.tile);
  if (post.conditionalOnCasterVsTargetHealth) {
    return casterHealth < targetHealth
      ? post.conditionalOnCasterVsTargetHealth.lessThan
      : post.conditionalOnCasterVsTargetHealth.greaterOrEqual;
  }
  if (post.conditionalOnTargetVsCasterHealth) {
    return targetHealth < casterHealth
      ? post.conditionalOnTargetVsCasterHealth.targetLessThanCaster
      : post.conditionalOnTargetVsCasterHealth.otherwise;
  }
  return null;
};

const estimatePositionalPostValue = (post, targetRef) => {
  if (!targetRef) return 0;
  if (post.moveAllToCasterRightmostAvailableAndDamageByDistance) return 1.5;
  if (post.moveAllBack || post.moveRowBack) return 1.25;
  if (post.moveToFurthestFromCaster || post.moveToFrontmostAvailable) return 1.5;
  if (post.moveToFirstOpenReverseBook || post.swapWithReserve) return 1;
  return 0;
};

const getEffectThreatScore = (effect) => {
  const resolved = typeof effect === 'string' ? getEffectByName(effect) : effect;
  if (!resolved) return 0;
  if (resolved.kind !== 'debuff' && !(resolved.pulse && resolved.pulse.type === 'damage')) return 0;
  return Math.max(0, evaluateEffectValue(resolved));
};

const estimateIncomingDamagePerTurn = (hero, tileIndex, isP2, enemyBoard = [], enemyReserve = [], allyBoard = [], allyReserve = []) => {
  const threat = estimateIncomingThreat(hero, tileIndex, isP2, enemyBoard, enemyReserve, allyBoard, allyReserve);
  return threat.damage + threat.effects;
};

// Splits incoming pressure into direct damage and one-time effect value.
function estimateIncomingThreat(hero, tileIndex, isP2, enemyBoard = [], enemyReserve = [], allyBoard = [], allyReserve = [], runtimeTile = null) {
  const threat = { damage: 0, effects: 0 };
  if (!hero) return threat;
  if (tileIndex < 0) return threat; // reserve tiles are untargetable

  const heroArmor = runtimeTile
    ? Number(runtimeTile.currentArmor ?? hero.currentArmor ?? hero.armor ?? 0)
    : (hero.currentArmor || hero.armor || 0);
  const allyBoardSim = [...(allyBoard || [])];

  // Simulate the hero being on the evaluated tile.
  allyBoardSim[tileIndex] = allyBoardSim[tileIndex] && allyBoardSim[tileIndex].hero
    ? { ...allyBoardSim[tileIndex], hero }
    : { hero, _dead: false };

  const boards = isP2
    ? { p1Board: enemyBoard, p2Board: allyBoardSim, p1Reserve: enemyReserve, p2Reserve: allyReserve }
    : { p1Board: allyBoardSim, p2Board: enemyBoard, p1Reserve: allyReserve, p2Reserve: enemyReserve };

  const enemySide = isP2 ? 'p1' : 'p2';
  const targetSide = isP2 ? 'p2' : 'p1';

  (enemyBoard || []).forEach((enemyTile, enemyIdx) => {
    if (!enemyTile || !enemyTile.hero || enemyTile._dead) return;
    const enemyHero = enemyTile.hero;

    const row = indexToRow(enemyIdx, enemySide);
    const activeRow = row === 0 ? 'front' : (row === 1 ? 'middle' : 'back');
    const spellData = enemyHero.spells ? enemyHero.spells[activeRow] : null;
    if (!spellData) return;

    const castsRemaining = (enemyTile._castsRemaining && typeof enemyTile._castsRemaining[activeRow] === 'number')
      ? Number(enemyTile._castsRemaining[activeRow])
      : (spellData.casts != null ? Number(spellData.casts) : null);
    if (castsRemaining == null || Number.isNaN(castsRemaining) || castsRemaining <= 0) return;

    const spellId = spellData.spell || spellData.id;
    if (!spellId) return;
    const spell = getSpellById(spellId);
    if (!spell || !spell.spec) return;

    const casterSpellPower = (enemyTile && typeof enemyTile.currentSpellPower === 'number')
      ? Number(enemyTile.currentSpellPower)
      : (typeof enemyHero.spellPower === 'number' ? Number(enemyHero.spellPower) : 0);

    const targets = resolveTargets(
      spell.spec.targets || [],
      { boardName: enemySide, index: enemyIdx, tile: enemyTile },
      boards,
      null,
      { bypassTriggers: !!(spell.spec.post && spell.spec.post.bypassTriggers) }
    );

    const isTargeted = targets.some(t => t && t.board === targetSide && t.index === tileIndex);
    if (!isTargeted) return;

    const formula = spell.spec.formula || {};
    const targetRef = createTargetRef(allyBoardSim[tileIndex], tileIndex, targetSide);
    if (!targetRef) return;
    const post = spell.spec.post || {};
    const targetEffects = getTileEffects(targetRef.tile);
    const isEligible = (!post.onlyApplyIfHasDebuff || targetEffects.some(effect => effect?.kind === 'debuff'))
      && (!post.onlyApplyToWithEffect || targetEffects.some(effect => effect?.name === post.onlyApplyToWithEffect));
    if (!isEligible) return;
    if (post.onlyDamageFrontmostPerColumn && !isFrontmostInItsColumn({ board: targetSide, index: tileIndex }, targets)) return;

    let baseValue = getFormulaBaseValue(formula, casterSpellPower, enemyHero, targetRef);
    const conditionalBranch = getConditionalDamageBranch(post, enemyTile, targetRef);
    if (conditionalBranch) {
      baseValue = Number(conditionalBranch.attackPower ?? conditionalBranch.damage ?? baseValue);
    }

    if (formula.type === 'attackPower' || formula.type === 'damage' || formula.type === 'roll') {
      const effectiveDamage = getArmorAdjustedDamage(formula, baseValue, heroArmor);
      threat.damage += effectiveDamage;
    }

    const effects = spell.spec.effects || [];
    if (effects.length > 0) {
      threat.effects += effects.reduce((sum, effect) => sum + getEffectThreatScore(effect), 0);
    }
  });

  return threat;
}

const getDeltaEnergyAmount = (deltaEnergy) => {
  if (typeof deltaEnergy === 'number') return deltaEnergy;
  if (deltaEnergy && typeof deltaEnergy === 'object' && typeof deltaEnergy.amount === 'number') {
    return deltaEnergy.amount;
  }
  return 0;
};

const estimateIncomingAllyEnergyPerTurn = (
  tileIndex,
  isP2,
  enemyBoard = [],
  enemyReserve = [],
  allyBoard = [],
  allyReserve = []
) => {
  if (tileIndex < 0) return 0;

  const allySide = isP2 ? 'p2' : 'p1';
  const enemySide = isP2 ? 'p1' : 'p2';
  const boards = isP2
    ? { p1Board: enemyBoard, p2Board: allyBoard, p1Reserve: enemyReserve, p2Reserve: allyReserve }
    : { p1Board: allyBoard, p2Board: enemyBoard, p1Reserve: allyReserve, p2Reserve: enemyReserve };

  let totalEnergySupport = 0;

  (allyBoard || []).forEach((allyTile, allyIdx) => {
    if (!allyTile || !allyTile.hero || allyTile._dead) return;
    const allyHero = allyTile.hero;
    const row = indexToRow(allyIdx, allySide);
    const activeRow = row === 0 ? 'front' : (row === 1 ? 'middle' : 'back');
    const spellData = allyHero.spells ? allyHero.spells[activeRow] : null;
    if (!spellData) return;

    const castsRemaining = (allyTile._castsRemaining && typeof allyTile._castsRemaining[activeRow] === 'number')
      ? Number(allyTile._castsRemaining[activeRow])
      : (spellData.casts != null ? Number(spellData.casts) : null);
    if (castsRemaining == null || Number.isNaN(castsRemaining) || castsRemaining <= 0) return;

    const spellId = spellData.spell || spellData.id;
    if (!spellId) return;
    const spell = getSpellById(spellId);
    if (!spell || !spell.spec || !spell.spec.post || !spell.spec.post.deltaEnergy) return;

    const cost = Number(spellData.cost || 0);
    const allySpeed = Number(allyTile.currentSpeed ?? allyHero.speed ?? 0);
    const allyEnergy = Number(allyTile.currentEnergy ?? allyHero.energy ?? 0) + allySpeed;
    if (cost > 0 && allyEnergy < cost) return;

    const targets = resolveTargets(
      spell.spec.targets || [],
      { boardName: allySide, index: allyIdx, tile: allyTile },
      boards,
      null,
      { bypassTriggers: !!(spell.spec.post && spell.spec.post.bypassTriggers) }
    );

    const hitsEvaluatedTile = (targets || []).some(
      t => t && t.board === allySide && t.index === tileIndex
    );
    if (!hitsEvaluatedTile) return;

    const deltaEnergy = getDeltaEnergyAmount(spell.spec.post.deltaEnergy);
    if (deltaEnergy > 0) {
      totalEnergySupport += deltaEnergy;
    }
  });

  return totalEnergySupport;
};

const getRuntimeHealth = (tile) => Number(tile?.currentHealth ?? tile?.hero?.currentHealth ?? tile?.hero?.health ?? 0);
const REVIVE_NO_CORPSE_DISCOUNT = 0.25;

const getResolvedTargetGroups = (targets, casterRef, boards, options) => {
  let previousCount = 0;
  return (targets || []).map((_, descriptorIndex) => {
    const resolved = resolveTargets(targets.slice(0, descriptorIndex + 1), casterRef, boards, null, options);
    const group = resolved.slice(previousCount);
    previousCount = resolved.length;
    return group;
  });
};

const getBoardForTarget = (boards, board) => board === 'p1'
  ? boards.p1Board
  : (board === 'p2' ? boards.p2Board : boards.p3Board);

// Gale only damages the frontmost target in each column.
const isFrontmostInItsColumn = (token, tokens) => {
  const col = indexToColumn(token.index, token.board);
  const row = indexToRow(token.index, token.board);
  return !(tokens || []).some(t => t && t.board === token.board && indexToColumn(t.index, t.board) === col && indexToRow(t.index, t.board) < row);
};

const getTargetReference = (boards, token) => {
  const tile = getBoardForTarget(boards, token?.board)?.[token?.index];
  return tile?.hero ? {
    hero: tile.hero,
    tile,
    index: token.index,
    board: token.board,
    reserve: false,
  } : null;
};

const getSpecialFormulaValue = (formula, casterTile, targetRef, resolvedTargetCount, casterSpellPower, hero) => {
  const targetTile = targetRef?.tile;
  const targetHero = targetRef?.hero;
  let value = formula.type === 'fixed'
    ? Number(formula.value || 0)
    : getFormulaBaseValue(formula, casterSpellPower, hero, targetRef);
  const casterArmor = Number(casterTile?.currentArmor ?? hero?.currentArmor ?? hero?.armor ?? 0);
  const targetArmor = Number(targetTile?.currentArmor ?? targetHero?.currentArmor ?? targetHero?.armor ?? 0);
  const targetSpeed = Number(targetTile?.currentSpeed ?? targetHero?.currentSpeed ?? targetHero?.speed ?? 0);
  const targetMissingHealth = Math.max(0, Number(targetHero?.health ?? targetHero?.maxHealth ?? 0) - getRuntimeHealth(targetTile));

  if (formula.addCasterArmor) value += casterArmor;
  if (formula.addTargetArmor) value += targetArmor;
  if (formula.addTargetSpeed) value += targetSpeed;
  if (formula.addTargetMissingHealth) value += targetMissingHealth;
  if (formula.addResolvedTargetCountMultiplier) {
    value += resolvedTargetCount * Number(formula.addResolvedTargetCountMultiplier);
  }
  if (Number.isFinite(Number(formula.maxValue))) value = Math.min(value, Number(formula.maxValue));
  return Math.max(0, value);
};

const estimateSummonedHeroValue = (summonedHero, targetRef, boards) => {
  if (!summonedHero || !targetRef) return 0;
  const targetBoard = getBoardForTarget(boards, targetRef.board);
  if (!targetBoard) return 0;
  const simulatedBoard = targetBoard.map((tile, index) => (index === targetRef.index
    ? {
      ...tile,
      hero: summonedHero,
      _dead: false,
      currentHealth: Number(summonedHero.health || 0),
      currentArmor: Number(summonedHero.armor || 0),
      currentSpeed: Number(summonedHero.speed || 0),
      currentEnergy: Number(summonedHero.energy || 0),
      currentSpellPower: Number(summonedHero.spellPower || 0),
      effects: [],
    }
    : tile));
  const summonedIsP2 = targetRef.board === 'p2';
  const p1Board = summonedIsP2 ? boards.p1Board : simulatedBoard;
  const p2Board = summonedIsP2 ? simulatedBoard : boards.p2Board;
  const p1Reserve = boards.p1Reserve;
  const p2Reserve = boards.p2Reserve;
  return calculateHeroPoints(
    summonedHero,
    targetRef.index,
    summonedIsP2,
    summonedIsP2 ? p1Board : p2Board,
    summonedIsP2 ? p1Reserve : p2Reserve,
    summonedIsP2 ? p2Board : p1Board,
    summonedIsP2 ? p2Reserve : p1Reserve,
    simulatedBoard[targetRef.index],
  );
};

function estimateSpellValue(spell, tileIndex, isP2, enemyBoard = [], enemyReserve = [], allyBoard = [], allyReserve = [], casterSpellPower = 0, hero = null, slotKey = null, evaluationOptions = {}) {
  if (!spell?.spec || !hero || tileIndex < 0) return 0;

  const boardSide = isP2 ? 'p2' : 'p1';
  const casterTile = {
    ...(allyBoard[tileIndex] || {}),
    hero,
    _dead: false,
    currentSpellPower: Number(casterSpellPower || 0),
  };
  const boards = isP2
    ? { p1Board: enemyBoard, p1Reserve: enemyReserve, p2Board: allyBoard.map((tile, index) => index === tileIndex ? casterTile : tile), p2Reserve: allyReserve }
    : { p1Board: allyBoard.map((tile, index) => index === tileIndex ? casterTile : tile), p1Reserve: allyReserve, p2Board: enemyBoard, p2Reserve: enemyReserve };
  const spec = spell.spec;
  const formula = spec.formula || {};
  const post = spec.post || {};
  const useAdvancedSpellEvaluation = evaluationOptions.advancedSpellEvaluation === true;
  const runtimeCasterHero = {
    ...hero,
    currentHealth: getRuntimeHealth(casterTile),
    currentArmor: Number(casterTile.currentArmor ?? hero.currentArmor ?? hero.armor ?? 0),
    currentSpeed: Number(casterTile.currentSpeed ?? hero.currentSpeed ?? hero.speed ?? 0),
    currentSpellPower: Number(casterSpellPower || 0),
  };
  const targetGroups = getResolvedTargetGroups(
    spec.targets || [],
    { boardName: boardSide, index: tileIndex, tile: casterTile },
    boards,
    { bypassTriggers: !!post.bypassTriggers },
  );
  const resolvedTargetCount = targetGroups.reduce((count, group) => count + group.length, 0);
  let totalImpact = 0;
  let conditionalSecondaryTriggered = false;
  let reviveEvaluated = false;

  targetGroups.forEach((group, descriptorIndex) => {
    const extra = spec.perTargetExtras?.[descriptorIndex] || {};
    group.forEach((token) => {
      const targetRef = getTargetReference(boards, token);
      if (!targetRef) return;
      const targetEffects = getTileEffects(targetRef.tile);
      const targetHasDebuff = targetEffects.some(effect => effect?.kind === 'debuff');
      const requiredEffect = post.onlyApplyToWithEffect;
      const isEligible = (!post.onlyApplyIfHasDebuff || targetHasDebuff)
        && (!requiredEffect || targetEffects.some(effect => effect?.name === requiredEffect))
        && (!post.onlyDamageFrontmostPerColumn || isFrontmostInItsColumn(token, group));
      const isCorpse = !!targetRef.tile._dead || getRuntimeHealth(targetRef.tile) <= 0;

      if (useAdvancedSpellEvaluation && post.raiseDeadToHeroId && isCorpse) {
        const skeleton = HEROES.find(candidate => candidate.id === post.raiseDeadToHeroId);
        totalImpact += estimateSummonedHeroValue(skeleton, targetRef, boards);
        return;
      }
      if (useAdvancedSpellEvaluation && post.revive && isCorpse) {
        reviveEvaluated = true;
        const revivedHero = { ...targetRef.hero, currentHealth: Math.min(
          Number(targetRef.hero.health || 0),
          Number(post.revive.heal ?? post.revive.amount ?? post.revive.value ?? 1) + casterSpellPower,
        ) };
        totalImpact += estimateSummonedHeroValue(revivedHero, targetRef, boards);
        return;
      }
      if (post.removeCorpse && !isCorpse) return;

      const action = extra.action === undefined ? 'formula' : extra.action;
      if (action === 'damage' || (action === 'formula' && isEligible && formula.type !== 'heal' && formula.type !== 'healPower')) {
        let damage = action === 'damage'
          ? (typeof extra.addValue === 'number'
            ? extra.addValue + getSpecialFormulaValue(formula, casterTile, targetRef, resolvedTargetCount, casterSpellPower, runtimeCasterHero)
            : Number(extra.value || 0))
          : getSpecialFormulaValue(formula, casterTile, targetRef, resolvedTargetCount, casterSpellPower, runtimeCasterHero);
        const conditionalBranch = useAdvancedSpellEvaluation
          ? getConditionalDamageBranch(post, casterTile, targetRef)
          : null;
        if (conditionalBranch) {
          damage = Number(conditionalBranch.attackPower ?? conditionalBranch.damage ?? damage);
          if (conditionalBranch.healCaster) {
            totalImpact += Math.min(
              Number(conditionalBranch.healCaster),
              Math.max(0, Number(hero.health || 0) - getRuntimeHealth(casterTile)),
            );
          }
        }
        if (formula.addTargetEffectNameCount) {
          damage += targetEffects.filter(effect => effect?.name === formula.addTargetEffectNameCount).length
            * Number(formula.addTargetEffectCountMultiplier ?? 1);
        }
        if (typeof formula.addTargetEffectsMultiplier === 'number') {
          damage += targetEffects.filter(effect => effect?.kind === 'buff').length * formula.addTargetEffectsMultiplier;
        }
        const effectiveDamage = getArmorAdjustedDamage(
          { ...formula, ignoreArmor: extra.ignoreArmor ?? formula.ignoreArmor },
          damage,
          Number(targetRef.tile.currentArmor ?? targetRef.hero.currentArmor ?? targetRef.hero.armor ?? 0),
        );
        // Damage dealt to our own side is a cost (e.g. OOPS!! hits an ally), not a benefit.
        const damagesOwnSide = useAdvancedSpellEvaluation && targetRef.board === boardSide;
        totalImpact += damagesOwnSide
          ? -Math.min(effectiveDamage, Math.max(0, getRuntimeHealth(targetRef.tile)))
          : effectiveDamage;
        if (useAdvancedSpellEvaluation && post.conditionalSecondaryOnWouldKill && effectiveDamage >= getRuntimeHealth(targetRef.tile)) {
          conditionalSecondaryTriggered = true;
        }
      } else if (action === 'formula' && isEligible && (formula.type === 'heal' || formula.type === 'healPower')) {
        const healing = getSpecialFormulaValue(formula, casterTile, targetRef, resolvedTargetCount, casterSpellPower, runtimeCasterHero);
        totalImpact += Math.min(healing, Math.max(0, Number(targetRef.hero.health ?? 0) - getRuntimeHealth(targetRef.tile)));
      }

      const effects = [...(spec.effects || []), ...(extra.effects || [])];
      if (isEligible) {
        totalImpact += effects.reduce(
          (sum, effect) => sum + (useAdvancedSpellEvaluation
            ? getAdvancedEffectScore(effect, targetRef.tile, evaluationOptions)
            : getEffectScore(effect)),
          0,
        );
      }
      if (post.removeTopDebuff && targetHasDebuff) {
        const removed = targetEffects.find(effect => effect?.kind === 'debuff');
        totalImpact += useAdvancedSpellEvaluation
          ? getRemovedEffectValue(removed, targetRef.tile, evaluationOptions)
          : getEffectScore(removed);
      }
      if (post.healCasterPerRemoved && targetHasDebuff) totalImpact += Number(post.healCasterPerRemoved);
      if (post.removeTopPositiveEffect) {
        const removed = targetEffects.find(effect => effect?.kind === 'buff');
        totalImpact += useAdvancedSpellEvaluation
          ? getRemovedEffectValue(removed, targetRef.tile, evaluationOptions)
          : getEffectScore(removed);
      }
      if (post.removeTopEffectByName?.name) {
        const removedEffect = targetEffects.find(effect => effect?.name === post.removeTopEffectByName.name);
        if (removedEffect) {
          totalImpact += useAdvancedSpellEvaluation
            ? getRemovedEffectValue(removedEffect, targetRef.tile, evaluationOptions)
            : getEffectScore(removedEffect);
          const onRemoved = post.removeTopEffectByName.onRemoved || {};
          if (onRemoved.damageTargetAttackPower) {
            totalImpact += getArmorAdjustedDamage(
              {},
              Number(onRemoved.damageTargetAttackPower),
              Number(targetRef.tile.currentArmor ?? targetRef.hero.currentArmor ?? targetRef.hero.armor ?? 0),
            );
          }
          if (onRemoved.healCaster) {
            totalImpact += useAdvancedSpellEvaluation
              ? Math.min(
                Number(onRemoved.healCaster),
                Math.max(0, Number(hero.health || 0) - getRuntimeHealth(casterTile)),
              )
              : Number(onRemoved.healCaster);
          }
        }
      }
      if (post.healCasterIfRemoved && isCorpse) {
        totalImpact += Math.min(Number(post.healCasterIfRemoved), Math.max(0, Number(hero.health || 0) - getRuntimeHealth(casterTile)));
      }
      if (post.secondaryHeal?.amount) totalImpact += Number(post.secondaryHeal.amount);
      if (post.deltaEnergy) totalImpact += Math.abs(getDeltaEnergyAmount(post.deltaEnergy));
      if (useAdvancedSpellEvaluation) totalImpact += estimatePositionalPostValue(post, targetRef);
    });
  });

  if (useAdvancedSpellEvaluation && conditionalSecondaryTriggered && post.conditionalSecondaryOnWouldKill?.secondarySpec) {
    totalImpact += estimateSpellValue(
      { spec: post.conditionalSecondaryOnWouldKill.secondarySpec },
      tileIndex,
      isP2,
      enemyBoard,
      enemyReserve,
      allyBoard,
      allyReserve,
      casterSpellPower,
      hero,
      slotKey,
      evaluationOptions,
    );
  }

  if (useAdvancedSpellEvaluation && post.summonFromReserveNearest) {
    const reserveHero = allyReserve.find(tile => tile?.hero && !tile._dead)?.hero;
    const openIndex = allyBoard.findIndex(tile => !tile?.hero);
    if (reserveHero && openIndex >= 0) {
      const ref = { board: boardSide, index: openIndex };
      totalImpact += estimateSummonedHeroValue(reserveHero, ref, boards);
    }
  }
  if (useAdvancedSpellEvaluation && post.revive && !reviveEvaluated) {
    // No corpse yet: Revive is a delayed option on whichever ally falls first, so credit a discounted
    // average of what each living ally would be worth revived.
    const reviveHealth = Number(post.revive.heal ?? post.revive.amount ?? post.revive.value ?? 1) + casterSpellPower;
    const candidates = allyBoard
      .map((tile, index) => ({ tile, index }))
      .filter(({ tile, index }) => index !== tileIndex && tile?.hero && !tile._dead && tile.hero.isMinion !== true);
    if (candidates.length) {
      const average = candidates.reduce((sum, { tile, index }) => {
        const revivedHero = { ...tile.hero, currentHealth: Math.min(Number(tile.hero.health || 0), reviveHealth) };
        return sum + estimateSummonedHeroValue(revivedHero, { board: boardSide, index }, boards);
      }, 0) / candidates.length;
      totalImpact += average * REVIVE_NO_CORPSE_DISCOUNT;
    }
  }
  // A mine only pays off when an enemy later moves onto its exact tile.
  if (useAdvancedSpellEvaluation && post.placeMineInOpposingColumn) totalImpact += 1.5;

  return totalImpact;
}

function estimateLegacySpellValue(spell, tileIndex, isP2, enemyBoard = [], enemyReserve = [], allyBoard = [], allyReserve = [], casterSpellPower = 0, hero = null, slotKey = null) {
  if (!spell || !spell.spec) return 0;
  
  const spec = spell.spec;
  const formula = spec.formula || {};
  // Don't default to 1 - utility spells with no damage formula should have 0 baseDamage
  const baseValue = getFormulaBaseValue(formula, casterSpellPower, hero);
  const isHealingSpell = formula.type === 'heal' || formula.type === 'healPower';
  const targets = spec.targets || [];
  
  let totalImpact = 0;
  
  // Helper to get tile position info using proper visual row/column mapping
  // The board index 0-8 maps differently to visual rows/cols than simple division
  const boardSide = isP2 ? 'p2' : 'p1';
  const getTileInfo = (idx) => {
    if (idx < 0) return { row: -1, col: -1 }; // Reserve
    const row = indexToRow(idx, boardSide);
    const col = indexToColumn(idx, boardSide);
    return { row, col };
  };
  
  // For enemy board, we need their perspective
  const enemySide = isP2 ? 'p1' : 'p2';
  const getEnemyTileInfo = (idx) => {
    if (idx < 0) return { row: -1, col: -1 };
    const row = indexToRow(idx, enemySide);
    const col = indexToColumn(idx, enemySide);
    return { row, col };
  };

  const getTileInfoBySide = (idx, sideKey) => {
    if (idx < 0) return { row: -1, col: -1 };
    const row = indexToRow(idx, sideKey);
    const col = indexToColumn(idx, sideKey);
    return { row, col };
  };
  
  const casterPos = getTileInfo(tileIndex);

  const isTileAlive = (tile) => (tile && tile.hero && !tile._dead);
  const casterRef = createVirtualTargetRef(hero, tileIndex, boardSide);
  
  // Helper to get the target column when attacking across boards
  // Per targeting.js column targeting: when attacking enemies, columns are INVERTED
  // col 0 -> col 2, col 1 -> col 1, col 2 -> col 0
  const getTargetColumn = (casterCol, targetSide) => {
    if (targetSide === 'enemy') {
      return 2 - casterCol; // Invert for cross-board attacks
    }
    return casterCol; // Same column for ally targets
  };
  
  let lastResolved = null;
  targets.forEach(target => {
    const side = target.side || 'enemy';
    const boardToCheck = side === 'enemy' ? enemyBoard : allyBoard;
    const reserveToCheck = side === 'enemy' ? enemyReserve : allyReserve;
    // Use appropriate tile info getter based on which board we're checking
    const getTileInfoForBoard = side === 'enemy' ? getEnemyTileInfo : getTileInfo;
    
    let affectedTargets = [];
    let damageTargets = null;
    
    // Get the target column (mirrored for cross-board attacks)
    const targetCol = casterPos.col >= 0 ? getTargetColumn(casterPos.col, side) : -1;
    
    switch (target.type) {
      case 'frontRow':
      case 'middleRow':
      case 'backRow':
      case 'frontTwoRows': {
        const rowsToInclude = new Set();
        if (target.type === 'frontRow') rowsToInclude.add(0);
        if (target.type === 'middleRow') rowsToInclude.add(1);
        if (target.type === 'backRow') rowsToInclude.add(2);
        if (target.type === 'frontTwoRows') { rowsToInclude.add(0); rowsToInclude.add(1); }
        for (let i = 0; i < 9; i++) {
          const targetPos = getTileInfoForBoard(i);
          if (rowsToInclude.has(targetPos.row) && isTileAlive(boardToCheck[i])) {
            pushTargetRef(affectedTargets, createTargetRef(boardToCheck[i], i, side));
          }
        }
        break;
      }

      case 'frontmostRowWithHero': {
        let bestRow = null;
        for (let i = 0; i < 9; i++) {
          const targetPos = getTileInfoForBoard(i);
          if (isTileAlive(boardToCheck[i])) {
            if (bestRow == null || targetPos.row < bestRow) bestRow = targetPos.row;
          }
        }
        if (bestRow != null) {
          for (let i = 0; i < 9; i++) {
            const targetPos = getTileInfoForBoard(i);
            if (targetPos.row === bestRow && isTileAlive(boardToCheck[i])) {
              pushTargetRef(affectedTargets, createTargetRef(boardToCheck[i], i, side));
            }
          }
        }
        break;
      }

      case 'rowContainingHighestArmor':
      case 'rowContainingLowestArmor': {
        let bestRow = null;
        let bestArmor = target.type === 'rowContainingHighestArmor' ? -Infinity : Infinity;
        for (let i = 0; i < 9; i++) {
          const tile = boardToCheck[i];
          if (!isTileAlive(tile)) continue;
          const armor = tile.hero.currentArmor || tile.hero.armor || 0;
          const targetPos = getTileInfoForBoard(i);
          if ((target.type === 'rowContainingHighestArmor' && armor > bestArmor) ||
              (target.type === 'rowContainingLowestArmor' && armor < bestArmor)) {
            bestArmor = armor;
            bestRow = targetPos.row;
          }
        }
        if (bestRow != null) {
          for (let i = 0; i < 9; i++) {
            const targetPos = getTileInfoForBoard(i);
            if (targetPos.row === bestRow && isTileAlive(boardToCheck[i])) {
              pushTargetRef(affectedTargets, createTargetRef(boardToCheck[i], i, side));
            }
          }
        }
        break;
      }

      case 'rowWithHighestSumArmor': {
        const rowTotals = { 0: 0, 1: 0, 2: 0 };
        for (let i = 0; i < 9; i++) {
          const tile = boardToCheck[i];
          if (!isTileAlive(tile)) continue;
          const targetPos = getTileInfoForBoard(i);
          const armor = tile.hero.currentArmor || tile.hero.armor || 0;
          rowTotals[targetPos.row] += armor;
        }
        const bestRow = Object.keys(rowTotals)
          .map(r => Number(r))
          .sort((a, b) => rowTotals[b] - rowTotals[a])[0];
        if (bestRow != null) {
          for (let i = 0; i < 9; i++) {
            const targetPos = getTileInfoForBoard(i);
            if (targetPos.row === bestRow && isTileAlive(boardToCheck[i])) {
              pushTargetRef(affectedTargets, createTargetRef(boardToCheck[i], i, side));
            }
          }
        }
        break;
      }

      case 'mostDebuffs': {
        let bestRef = null;
        let bestCount = -1;
        [...boardToCheck, ...reserveToCheck].forEach((tile, idx) => {
          if (!isTileAlive(tile)) return;
          if (target.excludeSelf && side === 'ally' && tileIndex >= 0 && idx === tileIndex) return;
          const debuffCount = countEffectsByKind(tile, 'debuff');
          if (debuffCount > bestCount) {
            const reserve = idx >= boardToCheck.length;
            const boardIndex = reserve ? idx - boardToCheck.length : idx;
            bestCount = debuffCount;
            bestRef = createTargetRef(tile, boardIndex, side, reserve);
          }
        });
        pushTargetRef(affectedTargets, bestRef);
        break;
      }

      case 'mostBuffs': {
        let bestRef = null;
        let bestCount = -1;
        [...boardToCheck, ...reserveToCheck].forEach((tile, idx) => {
          if (!isTileAlive(tile)) return;
          if (target.excludeSelf && side === 'ally' && tileIndex >= 0 && idx === tileIndex) return;
          const buffCount = countEffectsByKind(tile, 'buff');
          if (buffCount > bestCount) {
            const reserve = idx >= boardToCheck.length;
            const boardIndex = reserve ? idx - boardToCheck.length : idx;
            bestCount = buffCount;
            bestRef = createTargetRef(tile, boardIndex, side, reserve);
          }
        });
        pushTargetRef(affectedTargets, bestRef);
        break;
      }

      case 'highestEnergy': {
        let bestRef = null;
        let bestEnergy = -Infinity;
        [...boardToCheck, ...reserveToCheck].forEach((tile, idx) => {
          if (!isTileAlive(tile)) return;
          if (target.excludeSelf && side === 'ally' && tileIndex >= 0 && idx === tileIndex) return;
          const energy = Number(tile.currentEnergy ?? tile.hero?.currentEnergy ?? tile.hero?.energy ?? 0);
          if (energy > bestEnergy) {
            const reserve = idx >= boardToCheck.length;
            const boardIndex = reserve ? idx - boardToCheck.length : idx;
            bestEnergy = energy;
            bestRef = createTargetRef(tile, boardIndex, side, reserve);
          }
        });
        pushTargetRef(affectedTargets, bestRef);
        break;
      }

      case 'leastArmor': {
        let bestRef = null;
        let bestArmor = Infinity;
        [...boardToCheck, ...reserveToCheck].forEach((tile, idx) => {
          if (!isTileAlive(tile)) return;
          if (target.excludeSelf && side === 'ally' && tileIndex >= 0 && idx === tileIndex) return;
          const armor = Number(tile.currentArmor ?? tile.hero?.currentArmor ?? tile.hero?.armor ?? 0);
          if (armor < bestArmor) {
            const reserve = idx >= boardToCheck.length;
            const boardIndex = reserve ? idx - boardToCheck.length : idx;
            bestArmor = armor;
            bestRef = createTargetRef(tile, boardIndex, side, reserve);
          }
        });
        pushTargetRef(affectedTargets, bestRef);
        break;
      }

      case 'mostMissingHealth': {
        let bestRef = null;
        let bestMissingHealth = -1;
        [...boardToCheck, ...reserveToCheck].forEach((tile, idx) => {
          if (!isTileAlive(tile)) return;
          if (target.excludeSelf && side === 'ally' && tileIndex >= 0 && idx === tileIndex) return;
          const missingHealth = countMissingHealth(tile);
          if (missingHealth > bestMissingHealth) {
            const reserve = idx >= boardToCheck.length;
            const boardIndex = reserve ? idx - boardToCheck.length : idx;
            bestMissingHealth = missingHealth;
            bestRef = createTargetRef(tile, boardIndex, side, reserve);
          }
        });
        pushTargetRef(affectedTargets, bestRef);
        break;
      }

      case 'leastEffects': {
        let best = null;
        let bestCount = Infinity;
        [...boardToCheck, ...reserveToCheck].forEach((tile, idx) => {
          if (!isTileAlive(tile)) return;
          if (target.excludeSelf && side === 'ally' && tileIndex >= 0 && idx === tileIndex) return;
          const tileEffects = tile.effects || tile.hero?.effects || [];
          const count = tileEffects.length;
          if (count < bestCount) {
            bestCount = count;
            const reserve = idx >= boardToCheck.length;
            const boardIndex = reserve ? idx - boardToCheck.length : idx;
            best = createTargetRef(tile, boardIndex, side, reserve);
          }
        });
        pushTargetRef(affectedTargets, best);
        break;
      }

      case 'mostEffects': {
        let best = null;
        let bestCount = -1;
        [...boardToCheck, ...reserveToCheck].forEach((tile, idx) => {
          if (!isTileAlive(tile)) return;
          if (target.excludeSelf && side === 'ally' && tileIndex >= 0 && idx === tileIndex) return;
          const tileEffects = tile.effects || tile.hero?.effects || [];
          const count = tileEffects.length;
          if (count > bestCount) {
            bestCount = count;
            const reserve = idx >= boardToCheck.length;
            const boardIndex = reserve ? idx - boardToCheck.length : idx;
            best = createTargetRef(tile, boardIndex, side, reserve);
          }
        });
        pushTargetRef(affectedTargets, best);
        break;
      }

      case 'mostEffectName': {
        let best = null;
        let bestCount = -1;
        const effectName = target.effectName;
        [...boardToCheck, ...reserveToCheck].forEach((tile, idx) => {
          if (!isTileAlive(tile)) return;
          if (target.excludeSelf && side === 'ally' && tileIndex >= 0 && idx === tileIndex) return;
          const tileEffects = tile.effects || tile.hero?.effects || [];
          const count = effectName ? tileEffects.filter(e => e && e.name === effectName).length : 0;
          if (count > bestCount) {
            bestCount = count;
            const reserve = idx >= boardToCheck.length;
            const boardIndex = reserve ? idx - boardToCheck.length : idx;
            best = createTargetRef(tile, boardIndex, side, reserve);
          }
        });
        pushTargetRef(affectedTargets, best);
        break;
      }

      case 'nearest': {
        const candidates = [];
        for (let i = 0; i < boardToCheck.length; i++) {
          const tile = boardToCheck[i];
          if (!isTileAlive(tile)) continue;
          if (target.excludeSelf && side === 'ally' && tileIndex >= 0 && i === tileIndex) continue;
          const pos = getTileInfoForBoard(i);
          const dist = (pos.row < 0 || pos.col < 0 || casterPos.row < 0 || casterPos.col < 0)
            ? Infinity
            : Math.abs(pos.row - casterPos.row) + Math.abs(pos.col - casterPos.col);
          candidates.push({ ref: createTargetRef(tile, i, side), dist, row: pos.row });
        }
        candidates.sort((a, b) => a.dist - b.dist || a.row - b.row);
        const maxTargets = target.max || 1;
        candidates.slice(0, maxTargets).forEach(candidate => pushTargetRef(affectedTargets, candidate.ref));
        break;
      }

      case 'nearestDeadAlly': {
        let best = null;
        let bestDist = Infinity;
        boardToCheck.forEach((tile, i) => {
          if (!tile || !tile.hero || !tile._dead) return;
          const pos = getTileInfoForBoard(i);
          const dist = (pos.row < 0 || pos.col < 0 || casterPos.row < 0 || casterPos.col < 0)
            ? Infinity
            : Math.abs(pos.row - casterPos.row) + Math.abs(pos.col - casterPos.col);
          if (dist < bestDist) {
            bestDist = dist;
            best = createTargetRef(tile, i, side);
          }
        });
        pushTargetRef(affectedTargets, best);
        break;
      }

      case 'nearestDeadEnemy': {
        let bestIdx = null;
        let bestDist = Infinity;
        boardToCheck.forEach((tile, i) => {
          if (!tile || !tile.hero || !tile._dead) return;
          const pos = getTileInfoForBoard(i);
          const dist = (pos.row < 0 || pos.col < 0 || casterPos.row < 0 || casterPos.col < 0)
            ? Infinity
            : Math.abs(pos.row - casterPos.row) + Math.abs(pos.col - casterPos.col);
          if (dist < bestDist) {
            bestDist = dist;
            bestIdx = i;
          }
        });
        if (bestIdx != null) {
          lastResolved = { idx: bestIdx, boardSide: side === 'enemy' ? enemySide : boardSide };
        }
        break;
      }

      case 'projectile': {
        // Find enemy in target column (projectile path)
        if (targetCol >= 0) {
          // Use columnIndicesForBoard to get the actual array indices in this column
          const targetSide = side === 'enemy' ? enemySide : boardSide;
          const columnIndices = columnIndicesForBoard(targetCol, targetSide);
          
          // DEBUG: Log projectile targeting details
          if (hero && (hero.name === 'Lancer' || hero.name?.includes('Boss') || hero.name?.includes('Lord') || hero.name?.includes('King') || hero.name?.includes('Queen'))) {
            aiLog(`[EasyAI Projectile] ${hero.name} at index ${tileIndex} (${casterPos.row},${casterPos.col}) targeting col ${targetCol} on ${side} board, indices: [${columnIndices.join(',')}]`);
          }
          
          // columnIndicesForBoard returns indices in front→back order, so first alive hero is frontmost
          for (const i of columnIndices) {
            if (i < boardToCheck.length && isTileAlive(boardToCheck[i])) {
              pushTargetRef(affectedTargets, createTargetRef(boardToCheck[i], i, side));
              lastResolved = { idx: i, boardSide: side === 'enemy' ? enemySide : boardSide };
              if (hero && (hero.name === 'Lancer' || hero.name?.includes('Boss') || hero.name?.includes('Lord') || hero.name?.includes('King') || hero.name?.includes('Queen'))) {
                aiLog(`  [EasyAI Projectile] Hitting frontmost at idx ${i}`);
              }
              break; // Projectile hits only the frontmost target
            }
          }
          
          if (affectedTargets.length === 0 && hero && (hero.name === 'Lancer' || hero.name?.includes('Boss') || hero.name?.includes('Lord') || hero.name?.includes('King') || hero.name?.includes('Queen'))) {
            aiLog(`  [EasyAI Projectile] No targets found in column ${targetCol}`);
          }
        }
        break;
      }
      
      case 'highestHealth': {
        let highest = null;
        let maxHealth = -1;
        [...boardToCheck, ...reserveToCheck].forEach((tile, idx) => {
          if (isTileAlive(tile)) {
            const hp = tile.hero.currentHealth || tile.hero.health || 0;
            if (hp > maxHealth) {
              maxHealth = hp;
              const reserve = idx >= boardToCheck.length;
              const boardIndex = reserve ? idx - boardToCheck.length : idx;
              highest = createTargetRef(tile, boardIndex, side, reserve);
            }
          }
        });
        pushTargetRef(affectedTargets, highest);
        break;
      }
      
      case 'lowestHealth': {
        let lowest = null;
        let minHealth = Infinity;
        [...boardToCheck, ...reserveToCheck].forEach((tile, idx) => {
          if (isTileAlive(tile)) {
            const hp = tile.hero.currentHealth || tile.hero.health || 0;
            if (hp < minHealth) {
              minHealth = hp;
              const reserve = idx >= boardToCheck.length;
              const boardIndex = reserve ? idx - boardToCheck.length : idx;
              lowest = createTargetRef(tile, boardIndex, side, reserve);
            }
          }
        });
        pushTargetRef(affectedTargets, lowest);
        break;
      }
      
      case 'column': {
        // All tiles in target column (mirrored for cross-board attacks)
        if (targetCol >= 0) {
          // Use columnIndicesForBoard to get the actual array indices in this column
          const targetSide = side === 'enemy' ? enemySide : boardSide;
          const columnIndices = columnIndicesForBoard(targetCol, targetSide);
          
          // DEBUG: Log column targeting details
          if (hero && (hero.name === 'Lancer' || hero.name?.includes('Boss') || hero.name?.includes('Lord') || hero.name?.includes('King') || hero.name?.includes('Queen'))) {
            aiLog(`[EasyAI Column] ${hero.name} at index ${tileIndex} (row=${casterPos.row},col=${casterPos.col}) on ${boardSide} board`);
            aiLog(`  Targeting col ${targetCol} on ${side} board (${targetSide}), indices: [${columnIndices.join(',')}]`);
            aiLog(`  Enemy board has ${boardToCheck.length} slots:`, boardToCheck.map((t,i) => t && t.hero ? `${i}:${t.hero.name}` : `${i}:empty`).join(' '));
          }
          
          // Check only the indices that are actually in the target column
          for (const i of columnIndices) {
            if (i < boardToCheck.length && isTileAlive(boardToCheck[i])) {
              pushTargetRef(affectedTargets, createTargetRef(boardToCheck[i], i, side));
            }
          }
          
          if (hero && (hero.name === 'Lancer' || hero.name?.includes('Boss') || hero.name?.includes('Lord') || hero.name?.includes('King') || hero.name?.includes('Queen'))) {
            aiLog(`  [EasyAI Column] Found ${affectedTargets.length} targets in column ${targetCol}`);
          }
        }
        break;
      }
      
      case 'adjacent': {
        // Adjacent tiles (up, down, left, right) anchored to the last resolved target.
        if (lastResolved && typeof lastResolved.idx === 'number') {
          const anchorBoard = lastResolved.boardSide;
          const boardArr = anchorBoard === enemySide ? enemyBoard : allyBoard;
          const anchorPos = getTileInfoBySide(lastResolved.idx, anchorBoard);
          if (anchorPos.row >= 0 && anchorPos.col >= 0) {
            for (let i = 0; i < 9; i++) {
              const targetPos = getTileInfoBySide(i, anchorBoard);
              const rowDiff = Math.abs(targetPos.row - anchorPos.row);
              const colDiff = Math.abs(targetPos.col - anchorPos.col);
              // Adjacent means exactly 1 step in row OR col, not both (no diagonals)
              if ((rowDiff === 1 && colDiff === 0) || (rowDiff === 0 && colDiff === 1)) {
                if (isTileAlive(boardArr[i])) {
                  pushTargetRef(affectedTargets, createTargetRef(boardArr[i], i, anchorBoard === enemySide ? 'enemy' : 'ally'));
                }
              }
            }
          }
        }
        break;
      }

      case 'nearestToLastTarget': {
        if (lastResolved && typeof lastResolved.idx === 'number') {
          const anchorBoard = lastResolved.boardSide;
          const boardArr = anchorBoard === enemySide ? enemyBoard : allyBoard;
          const anchorPos = getTileInfoBySide(lastResolved.idx, anchorBoard);
          const candidates = [];
          for (let i = 0; i < 9; i++) {
            if (!isTileAlive(boardArr[i])) continue;
            const targetPos = getTileInfoBySide(i, anchorBoard);
            const dist = Math.abs(targetPos.row - anchorPos.row) + Math.abs(targetPos.col - anchorPos.col);
            candidates.push({ idx: i, dist });
          }
          if (candidates.length > 0) {
            const bookOrderP1 = [2,5,8,1,4,7,0,3,6];
            const bookOrderP2 = [6,3,0,7,4,1,8,5,2];
            const order = anchorBoard === 'p2' ? bookOrderP2 : bookOrderP1;
            const priority = {}; order.forEach((v, i) => { priority[v] = i; });
            candidates.sort((a, b) => {
              if (a.dist !== b.dist) return a.dist - b.dist;
              return (priority[a.idx] || 0) - (priority[b.idx] || 0);
            });
            const chosen = candidates[0].idx;
            pushTargetRef(affectedTargets, createTargetRef(boardArr[chosen], chosen, anchorBoard === enemySide ? 'enemy' : 'ally'));
            lastResolved = { idx: chosen, boardSide: anchorBoard };
          }
        }
        break;
      }
      
      case 'all': {
        [...boardToCheck, ...reserveToCheck].forEach(tile => {
          if (isTileAlive(tile)) {
            const tileEffects = tile.effects || tile.hero?.effects || [];
            
            // Check conditional targeting
            const onlyIfHasDebuff = spec.post && spec.post.onlyApplyIfHasDebuff;
            const onlyIfHasEffect = spec.post && spec.post.onlyApplyToWithEffect;
            
            if (onlyIfHasDebuff) {
              const hasDebuff = tileEffects.some(e => e && e.kind === 'debuff');
              if (!damageTargets) damageTargets = [];
              if (hasDebuff) pushTargetRef(damageTargets, createTargetRef(tile, -1, side));
              pushTargetRef(affectedTargets, createTargetRef(tile, -1, side));
            } else if (onlyIfHasEffect) {
              const hasRequiredEffect = tileEffects.some(e => e && e.name === onlyIfHasEffect);
              if (!damageTargets) damageTargets = [];
              if (hasRequiredEffect) pushTargetRef(damageTargets, createTargetRef(tile, -1, side));
              pushTargetRef(affectedTargets, createTargetRef(tile, -1, side));
            } else {
              pushTargetRef(affectedTargets, createTargetRef(tile, -1, side));
            }
          }
        });
        break;
      }
      
      case 'board': {
        // Board-wide effects (like gale's moveAllBack) - targets all heroes on the main board only
        // Also handles spells like Truth that only affect enemies with debuffs
        // And spells like Assassinate that only affect enemies with specific effects
        const boardSideChecked = (side === 'enemy') === !!isP2 ? 'p1' : 'p2';
        const aliveTokens = boardToCheck.map((tile, index) => (isTileAlive(tile) ? { board: boardSideChecked, index } : null)).filter(Boolean);
        boardToCheck.forEach((tile, tileIdx) => {
          if (isTileAlive(tile)) {
            const tileEffects = tile.effects || tile.hero?.effects || [];
            if (spec.post && spec.post.onlyDamageFrontmostPerColumn) {
              if (!damageTargets) damageTargets = [];
              if (isFrontmostInItsColumn({ board: boardSideChecked, index: tileIdx }, aliveTokens)) pushTargetRef(damageTargets, createTargetRef(tile, -1, side));
              pushTargetRef(affectedTargets, createTargetRef(tile, -1, side));
              return;
            }
            
            // Check if spell only applies to targets with debuffs (like Truth)
            const onlyIfHasDebuff = spec.post && spec.post.onlyApplyIfHasDebuff;
            if (onlyIfHasDebuff) {
              // Only add target if they have at least one debuff
              const hasDebuff = tileEffects.some(e => e && e.kind === 'debuff');
              if (!damageTargets) damageTargets = [];
              if (hasDebuff) pushTargetRef(damageTargets, createTargetRef(tile, -1, side));
              pushTargetRef(affectedTargets, createTargetRef(tile, -1, side));
              return; // Skip other checks
            }
            
            // Check if spell only applies to targets with a specific effect (like Assassinate requiring Marked)
            const onlyIfHasEffect = spec.post && spec.post.onlyApplyToWithEffect;
            if (onlyIfHasEffect) {
              // Only add target if they have the required effect
              const hasRequiredEffect = tileEffects.some(e => e && e.name === onlyIfHasEffect);
              if (!damageTargets) damageTargets = [];
              if (hasRequiredEffect) pushTargetRef(damageTargets, createTargetRef(tile, -1, side));
              pushTargetRef(affectedTargets, createTargetRef(tile, -1, side));
              return; // Skip other checks
            }
            
            // No conditions, add all alive targets
            pushTargetRef(affectedTargets, createTargetRef(tile, -1, side));
          }
        });
        break;
      }
      
      case 'self': {
        pushTargetRef(affectedTargets, casterRef);
        break;
      }
      
      default:
        // Generic single target
        if (boardToCheck[0]?.hero) pushTargetRef(affectedTargets, createTargetRef(boardToCheck[0], 0, side));
    }

    const post = spec.post || {};
    const effectTargets = (() => {
      if (post.removeTopDebuff || post.removeDebuffs) {
        return affectedTargets.filter(targetRef => countEffectsByKind(targetRef.tile, 'debuff') > 0);
      }
      if (post.removeTopPositiveEffect) {
        return affectedTargets.filter(targetRef => countEffectsByKind(targetRef.tile, 'buff') > 0);
      }
      if (post.removeTopEffectByName && post.removeTopEffectByName.name) {
        return affectedTargets.filter(targetRef => countEffectsByName(targetRef.tile, post.removeTopEffectByName.name) > 0);
      }
      if (post.removeCorpse) {
        return affectedTargets.filter(targetRef => targetRef?.tile?._dead);
      }
      return affectedTargets;
    })();

    const damageTargetsToUse = damageTargets !== null ? damageTargets : effectTargets;

    // Calculate impact based on targets
    damageTargetsToUse.forEach(targetRef => {
      const targetHero = targetRef?.hero;
      if (!targetHero) return;
      if (isHealingSpell) {
        // For healing spells, value is based on how much health the target is missing
        const currentHealth = targetHero.currentHealth ?? targetRef.tile?.currentHealth ?? targetHero.health ?? 0;
        const maxHealth = targetHero.health || targetHero.maxHealth || currentHealth;
        const missingHealth = maxHealth - currentHealth;
        // Heal value is the minimum of the heal amount and missing health (can't overheal)
        // Add a small base value even at full health so AI doesn't completely ignore heals
        const effectiveHeal = Math.min(baseValue, missingHealth) + (missingHealth > 0 ? 0 : baseValue * 0.2);
        totalImpact += effectiveHeal;
      } else {
        // For damage spells, subtract armor from damage
        const armor = targetRef.tile?.currentArmor || targetHero.currentArmor || targetHero.armor || 0;
        let damageValue = getFormulaBaseValue(formula, casterSpellPower, hero, targetRef);
        const targetEffects = getTileEffects(targetRef.tile);
        if (formula.addTargetEffectNameCount && targetEffects.length > 0) {
          const effectName = formula.addTargetEffectNameCount;
          const mult = (typeof formula.addTargetEffectCountMultiplier === 'number')
            ? Number(formula.addTargetEffectCountMultiplier)
            : 1;
          const count = targetEffects.filter(e => e && e.name === effectName).length;
          damageValue += count * mult;
        }
        if (typeof formula.addTargetEffectsMultiplier === 'number' && targetEffects.length > 0) {
          const buffs = targetEffects.filter(e => e && e.kind === 'buff').length;
          damageValue += buffs * Number(formula.addTargetEffectsMultiplier || 0);
        }
        const effectiveDamage = getArmorAdjustedDamage(formula, damageValue, armor);
        totalImpact += effectiveDamage;
      }
    });
    
    // Add value for effects: each effect adds 2 value per target affected
    // This incentivizes the AI to use spells with debuffs/buffs even if damage is lower
    const baseEffects = spec.effects || [];
    const augmentEffects = (() => {
      if (!hero || !slotKey || !hero._towerDebuffAugments) return [];
      const debuffs = hero._towerDebuffAugments[slotKey] || [];
      return debuffs.map(name => getEffectByName(name)).filter(Boolean);
    })();
    const effects = [...baseEffects, ...augmentEffects];
    if (effects.length > 0 && effectTargets.length > 0) {
      const effectScore = effects.reduce((sum, effect) => sum + getEffectScore(effect), 0);
      totalImpact += effectScore * effectTargets.length;
    }
    
    // Add value for utility post-effects (like moveAllBack, moveRowBack, etc.)
    if (effectTargets.length > 0) {
      // Movement effects are valuable for disruption
      if (post.moveAllBack || post.moveRowBack || post.knockBack) {
        totalImpact += effectTargets.length * 1.5; // Disruption value per target
      }
      // Secondary healing effects (like leech's secondaryHeal)
      if (post.secondaryHeal) {
        totalImpact += (post.secondaryHeal.amount || 0);
      }
      // Immediate heal effects (like blessingOfLife's immediateHeal)
      if (post.immediateHeal) {
        totalImpact += (post.immediateHeal.amount || 0) * effectTargets.length;
      }
      // Energy manipulation
      if (post.deltaEnergy) {
        const energyAmount = typeof post.deltaEnergy === 'number'
          ? Math.abs(post.deltaEnergy)
          : Math.abs(Number(post.deltaEnergy?.amount || 0));
        totalImpact += energyAmount * effectTargets.length;
      }
      if (post.healIfRemoved && typeof post.healIfRemoved.amount === 'number') {
        totalImpact += Number(post.healIfRemoved.amount || 0) * effectTargets.length;
      }
      if (post.healCasterPerRemoved) {
        totalImpact += Number(post.healCasterPerRemoved || 0) * effectTargets.length;
      }
      if (post.healCasterIfRemoved) {
        totalImpact += Number(post.healCasterIfRemoved || 0);
      }
      if (post.removeTopEffectByName && post.removeTopEffectByName.onRemoved) {
        const onRemoved = post.removeTopEffectByName.onRemoved;
        if (typeof onRemoved.damageTargetAttackPower === 'number') {
          totalImpact += Number(onRemoved.damageTargetAttackPower || 0) * effectTargets.length;
        }
        if (typeof onRemoved.healCaster === 'number') {
          totalImpact += Number(onRemoved.healCaster || 0) * effectTargets.length;
        }
      }
      if (post.removeTopDebuff || post.removeDebuffs) {
        totalImpact += effectTargets.length * 1.5;
      }
      if (post.removeTopPositiveEffect || post.removeTopEffectByName || post.removeCorpse) {
        totalImpact += effectTargets.length;
      }
    }
  });
  
  return totalImpact;
}

/**
 * Calculate tile value for a hero in a specific position
 * Tile Value = Sum of (Spell Impact * Hero Speed / Spell Cost) for all spells active at that position
 * @param {Object} hero - Hero object
 * @param {number} tileIndex - Position index (0-8 for main, -1/-2 for reserve)
 * @param {boolean} isP2 - Whether this is P2's perspective
 * @param {Array} enemyBoard - Enemy main board state
 * @param {Array} enemyReserve - Enemy reserve state
 * @param {Array} allyBoard - Ally main board state
 * @param {Array} allyReserve - Ally reserve state
 * @param {Object} tile - Optional tile object containing runtime state like _castsRemaining
 * @returns {number} Tile value
 */
function calculateTileValue(hero, tileIndex, isP2, enemyBoard = [], enemyReserve = [], allyBoard = [], allyReserve = [], tile = null, evaluationOptions = {}) {
  if (!hero || !hero.spells) return 0;

  // Reserve tiles don't contribute to spell output
  if (tileIndex < 0) {
    return 0;
  }
  
  // Determine which row this tile is in to know which spells are active
  // Use proper visual row mapping - indexToRow returns 0=front, 1=middle, 2=back
  const boardSide = isP2 ? 'p2' : 'p1';
  let activeRow = 'middle';
  const row = indexToRow(tileIndex, boardSide);
  if (row === 0) activeRow = 'front';
  else if (row === 1) activeRow = 'middle';
  else if (row === 2) activeRow = 'back';
  
  const speed = hero.speed || 1;
  let totalSpellValue = 0;

  const allyBoardSim = [...(allyBoard || [])];
  allyBoardSim[tileIndex] = allyBoardSim[tileIndex] && allyBoardSim[tileIndex].hero
    ? { ...allyBoardSim[tileIndex], hero }
    : { hero, _dead: false };

  const incomingAllyEnergy = estimateIncomingAllyEnergyPerTurn(
    tileIndex,
    isP2,
    enemyBoard,
    enemyReserve,
    allyBoardSim,
    allyReserve
  );
  
  // Evaluate only the spell(s) active at this position
  // Most heroes have one spell per row, but some might have multiple
  let hasValidSpell = false;
  
  Object.entries(hero.spells).forEach(([position, spellData]) => {
    if (!spellData) return;
    
    // Only evaluate spells that are active from this row
    if (position !== activeRow) return;

    // Heroes define spells using `id` (e.g. front: { id: 'fireball', cost: 3, casts: 2 })
    const spellId = spellData.spell || spellData.id;
    if (!spellId) return;
    
    // Check if spell has casts remaining - use tile._castsRemaining if available (runtime state),
    // otherwise fall back to hero's static spellData.casts
    // If casts is 0, treat as no spell (hero would only be able to do basic attack)
    const castsRemaining = (tile && tile._castsRemaining && typeof tile._castsRemaining[position] === 'number')
      ? Number(tile._castsRemaining[position])
      : (spellData.casts != null ? Number(spellData.casts) : null);
    const hasCasts = !(castsRemaining == null || Number.isNaN(castsRemaining) || castsRemaining <= 0);
    if (!hasCasts) return;

    const spell = getSpellById(spellId);
    if (!spell) return;
    
    hasValidSpell = true;

    const cost = spellData.cost || 1;

    // Simulate casting from this specific position
    const casterSpellPower = (tile && typeof tile.currentSpellPower === 'number')
      ? Number(tile.currentSpellPower)
      : (typeof hero.spellPower === 'number' ? Number(hero.spellPower) : 0);

    const spellImpact = estimateSpellValue(
      spell,
      tileIndex,
      isP2,
      enemyBoard,
      enemyReserve,
      allyBoard,
      allyReserve,
      casterSpellPower,
      hero,
      position,
      evaluationOptions,
    );

    // Compute per-turn impact: (spell damage per cast) × (speed / cost)
    // Clamp by current energy and remaining casts when runtime state is available.
    let perTurnImpact = spellImpact * (speed / cost);
    const currentEnergy = (tile && typeof tile.currentEnergy === 'number')
      ? Number(tile.currentEnergy) + speed + incomingAllyEnergy
      : null;
    if (cost > 0 && castsRemaining != null) {
      let castsThisTurn = Number(castsRemaining);
      if (currentEnergy != null && currentEnergy >= cost) {
        castsThisTurn = Math.min(castsThisTurn, Math.floor(currentEnergy / cost));
      }
      perTurnImpact = spellImpact * Math.min((speed / cost), castsThisTurn);
    }

    // Sum all spell contributions (don't average - a hero with more spells is more versatile)
    totalSpellValue += perTurnImpact;
  });
  
  // If no valid spell for this row, the hero can only do basic attacks
  if (!hasValidSpell) {
    return 1; // Basic attack only
  }
  
  // Add basic attack as fallback value (in case spell has no targets)
  const basicAttackValue = 1;
  
  return totalSpellValue + basicAttackValue;
}

export const evaluateTileValue = calculateTileValue;

/**
 * Calculate total hero points for a hero in a given tile
        const hasCasts = !(castsRemaining == null || Number.isNaN(castsRemaining) || castsRemaining <= 0);
        const castsPenalty = hasCasts ? 1 : 0.15;
        const perTurnImpact = spellImpact * (speed / cost) * castsPenalty;
 * Where:
 *   Effective_Combat_Value = √(HP × (HP + Armor × 4))
 *   Expected_Turns_Alive = Effective_Combat_Value / 4
 * 
 * @param {Object} hero - Hero object
 * @param {number} tileIndex - Tile position index
 * @param {boolean} isP2 - Whether this is P2's perspective
 * @param {Array} enemyBoard - Enemy main board
 * @param {Array} enemyReserve - Enemy reserve
 * @param {Array} allyBoard - Ally main board
 * @param {Array} allyReserve - Ally reserve
 * @param {Object} tile - Optional tile object containing runtime state like _castsRemaining
 * @returns {number} Total hero points
 */
function calculateHeroPoints(hero, tileIndex, isP2, enemyBoard = [], enemyReserve = [], allyBoard = [], allyReserve = [], tile = null, evaluationOptions = {}) {
  // Dead heroes have zero value
  if (tile && tile._dead) return 0;
  
  const advanced = evaluationOptions.advancedSpellEvaluation === true;
  // Runtime health/armor live on the tile; the hero object only carries base stats.
  // Current health and armor live on the tile during a battle; read them so a
  // badly hurt hero is valued as hurt (the hero object only has starting stats).
  const ecv = calculateEffectiveCombatValue(hero, tile);
  const tileValue = calculateTileValue(hero, tileIndex, isP2, enemyBoard, enemyReserve, allyBoard, allyReserve, tile, evaluationOptions);
  const reservePenalty = tileIndex < 0 ? 50 : 0;

  if (advanced) {
    const threat = estimateIncomingThreat(hero, tileIndex, isP2, enemyBoard, enemyReserve, allyBoard, allyReserve, tile);
    // A hero cannot lose more than its own value: under lethal pressure its lifetime shrinks instead of
    // the penalty growing without bound, and one-time effect value is not multiplied by lifetime.
    const lifetime = ecv / Math.max(4, threat.damage);
    const damagePenalty = threat.damage * lifetime;
    const effectPenalty = threat.effects * Math.min(1, lifetime);
    return ecv + tileValue * lifetime - damagePenalty - effectPenalty - reservePenalty;
  }

  const incomingDamage = estimateIncomingDamagePerTurn(hero, tileIndex, isP2, enemyBoard, enemyReserve, allyBoard, allyReserve);
  
  // Expected turns alive = ECV / 4
  const expectedTurnsAlive = ecv / 4;
  
  // Tile contribution weighted by survival expectation
  const tileContribution = tileValue * expectedTurnsAlive;
  const incomingPenalty = incomingDamage * expectedTurnsAlive;

  return ecv + tileContribution - incomingPenalty - reservePenalty;
}

export const evaluateHeroPoints = calculateHeroPoints;
export const evaluateHeroPointsWithOptions = calculateHeroPoints;

/**
 * Makes a ban decision - ban the hero with highest base stats
 * @param {Array} availableHeroes - List of heroes that can be banned
 * @returns {Object} The hero to ban, or null if no heroes available
 */
export const makeBanDecision = (availableHeroes) => {
  if (!availableHeroes || availableHeroes.length === 0) return null;
  
  // Ban the hero with highest health + armor*3
  let bestHero = null;
  let bestValue = -1;
  
  availableHeroes.forEach(hero => {
    const value = calculateBaseStats(hero);
    if (value > bestValue) {
      bestValue = value;
      bestHero = hero;
    }
  });
  
  return bestHero;
};

/**
 * Makes a pick decision - pick hero/slot combo with highest points
 * @param {Array} availableHeroes - List of heroes that can be picked
 * @param {Object} boardState - Object with { p2Main, p2Reserve, p1Main, p1Reserve }
 * @returns {Object} { hero, slotIndex, slotType } or null if no valid pick
 */
export const makePickDecision = (availableHeroes, boardState) => {
  if (!availableHeroes || availableHeroes.length === 0) return null;
  if (!boardState) return null;
  
  const { p2Main = [], p2Reserve = [], p1Main = [], p1Reserve = [] } = boardState;
  
  // Count current heroes
  const mainCount = p2Main.filter(t => t && t.hero && !t._dead).length;
  const reserveCount = p2Reserve.filter(t => t && t.hero && !t._dead).length;
  
  // Build list of valid slots
  const validSlots = [];
  
  if (mainCount < 5) {
    p2Main.forEach((tile, idx) => {
      if (!tile.hero) {
        validSlots.push({ index: idx, type: 'main' });
      }
    });
  }
  
  if (reserveCount < 2) {
    p2Reserve.forEach((tile, idx) => {
      if (!tile.hero) {
        validSlots.push({ index: idx, type: 'reserve' });
      }
    });
  }
  
  if (validSlots.length === 0) return null;
  
  // Evaluate each hero in each slot with actual board simulation
  let bestChoice = null;
  let bestPoints = -1;
  
  const enemyBoardFull = [...p1Main, ...Array(Math.max(0, 9 - p1Main.length)).fill(null)];
  const enemyReserve = p1Reserve;
  const allyBoardFull = [...p2Main, ...Array(Math.max(0, 9 - p2Main.length)).fill(null)];
  const allyReserve = p2Reserve;
  
  const choices = [];
  
  availableHeroes.forEach(hero => {
    validSlots.forEach(slot => {
      try {
        const tileIndex = slot.type === 'main' ? slot.index : -1 - slot.index;
        const points = calculateHeroPoints(hero, tileIndex, true, enemyBoardFull, enemyReserve, allyBoardFull, allyReserve);
        
        if (typeof points !== 'number' || isNaN(points)) {
          console.error(`[EasyAI Draft] Invalid points for ${hero.name || hero.id} at ${slot.type}[${slot.index}]:`, points);
          return;
        }
        
        choices.push({
          hero,
          slotIndex: slot.index,
          slotType: slot.type,
          points
        });
      } catch (e) {
        console.error(`[EasyAI Draft] Error evaluating ${hero.name || hero.id} at ${slot.type}[${slot.index}]:`, e);
      }
    });
  });
  
  if (choices.length === 0) {
    console.warn('[EasyAI Draft] No valid choices generated');
    return null;
  }
  
  // Find best points value
  bestPoints = Math.max(...choices.map(c => c.points));
  
  aiLog(`[EasyAI Draft] Evaluated ${choices.length} choices, best points: ${bestPoints}`);
  
  // Get all choices with best points (for randomization)
  const bestChoices = choices.filter(c => c.points === bestPoints);
  
  // Pick randomly among ties to avoid clumping
  if (bestChoices.length > 0) {
    bestChoice = bestChoices[Math.floor(Math.random() * bestChoices.length)];
  }
  
  
  return bestChoice;
};

/**
 * Makes a movement decision - move hero to tile with highest points
 * Returns a noop (same source/dest) if no valid improving move is found.
 * @param {Array} p2Board - P2's main board
 * @param {Array} p2ReserveBoard - P2's reserve board
 * @param {Object} movement - Movement hook with phase info
 * @param {Array} p1Board - P1's main board for evaluation
 * @param {Array} p1ReserveBoard - P1's reserve board for evaluation
 * @returns {Object} { sourceId, destinationId } - always returns a valid move (may be noop)
 */
export const makeMovementDecision = (p2Board, p2ReserveBoard, movement, p1Board = [], p1ReserveBoard = []) => {
  const logBossTileEvaluations = (movable, enemyBoardFull, enemyReserve, allyBoardFull, allyReserve) => {
    if (!movable || !movable.hero) return;
    const heroName = movable.hero.name || movable.hero.id || 'Hero';
    if (!movable.hero.isBoss && heroName !== 'Lancer' && movable.hero.id !== 'lancerID') return;
    const tileRef = movable.tile || null;
    const evalRows = [];
    for (let idx = 0; idx < 9; idx++) {
      const row = indexToRow(idx, 'p2');
      const activeRow = row === 0 ? 'front' : (row === 1 ? 'middle' : 'back');
      const castsRemaining = (tileRef && tileRef._castsRemaining && typeof tileRef._castsRemaining[activeRow] === 'number')
        ? tileRef._castsRemaining[activeRow]
        : (movable.hero.spells && movable.hero.spells[activeRow] ? movable.hero.spells[activeRow].casts : null);
      const tileValue = calculateTileValue(movable.hero, idx, true, enemyBoardFull, enemyReserve, allyBoardFull, allyReserve, tileRef);
      const incomingDamage = estimateIncomingDamagePerTurn(movable.hero, idx, true, enemyBoardFull, enemyReserve, allyBoardFull, allyReserve);
      const heroPoints = calculateHeroPoints(movable.hero, idx, true, enemyBoardFull, enemyReserve, allyBoardFull, allyReserve, tileRef);
      evalRows.push({ idx, activeRow, castsRemaining, tileValue, incomingDamage, heroPoints });
    }
    const label = movable.hero.isBoss ? 'BossAI' : 'EasyAI';
    aiLog(`[${label}] ${heroName} tile evals:`, evalRows);
  };
  const hasPreventMovement = (tile) => {
    if (!tile) return false;
    const effects = Array.isArray(tile.effects) ? tile.effects : (Array.isArray(tile.hero?.effects) ? tile.hero.effects : []);
    return effects.some(e => e && e.preventMovement);
  };
  const countsTowardMainLimit = (tile) => tile && tile.hero && !tile._dead && !tile._revivedExtra && tile.hero.isMinion !== true;
  // Helper: find first available P2 hero for noop fallback
  const getNoopMove = () => {
    for (let i = 0; i < (p2Board || []).length; i++) {
      if (p2Board[i]?.hero && !p2Board[i]._dead) {
        return { sourceId: `p2:${i}`, destinationId: `p2:${i}` };
      }
    }
    for (let i = 0; i < (p2ReserveBoard || []).length; i++) {
      if (p2ReserveBoard[i]?.hero && !p2ReserveBoard[i]._dead) {
        return { sourceId: `p2Reserve:${i}`, destinationId: `p2Reserve:${i}` };
      }
    }
    // Ultimate fallback - shouldn't happen but return something valid
    return { sourceId: 'p2:0', destinationId: 'p2:0' };
  };

  // Validate movement phase exists and it's P2's turn
  if (!movement || !movement.movementPhase) {
    return getNoopMove();
  }
  
  const phase = movement.movementPhase;
  const currentMover = phase.sequence[phase.index];
  
  if (currentMover !== 'p2') {
    return getNoopMove();
  }
  
  // Get all heroes that can move
  const movableHeroes = [];
  
  (p2Board || []).forEach((tile, idx) => {
    if (tile && tile.hero && !tile._dead && !hasPreventMovement(tile)) {
      movableHeroes.push({
        hero: tile.hero,
        tile: tile, // Include tile for runtime state like _castsRemaining
        sourceId: `p2:${idx}`,
        currentIndex: idx,
        isReserve: false
      });
    }
  });
  
  (p2ReserveBoard || []).forEach((tile, idx) => {
    if (tile && tile.hero && !tile._dead && !hasPreventMovement(tile)) {
      movableHeroes.push({
        hero: tile.hero,
        tile: tile, // Include tile for runtime state like _castsRemaining
        sourceId: `p2Reserve:${idx}`,
        currentIndex: idx,
        isReserve: true
      });
    }
  });
  
  if (movableHeroes.length === 0) {
    return getNoopMove();
  }
  
  // Get all possible destination tiles with proper board padding
  const enemyBoardFull = [...(p1Board || []), ...Array(Math.max(0, 9 - (p1Board?.length || 0))).fill(null)];
  const enemyReserve = p1ReserveBoard || [];
  const allyBoardFull = [...(p2Board || []), ...Array(Math.max(0, 9 - (p2Board?.length || 0))).fill(null)];
  const allyReserve = p2ReserveBoard || [];

  const simulateBoardsForMove = (sourceId, destinationId) => {
    const s = parseToken(sourceId);
    const d = parseToken(destinationId);
    if (!s || !d) return { main: [...(p2Board || [])], reserve: [...(p2ReserveBoard || [])] };

    const main = [...(p2Board || [])];
    const reserve = [...(p2ReserveBoard || [])];

    const srcBoard = s.isReserve ? reserve : main;
    const dstBoard = d.isReserve ? reserve : main;

    const srcTile = srcBoard[s.idx];
    const dstTile = dstBoard[d.idx];

    srcBoard[s.idx] = dstTile;
    dstBoard[d.idx] = srcTile;

    return { main, reserve };
  };

  const calculateTeamPoints = (mainBoard, reserveBoard) => {
    let total = 0;
    (mainBoard || []).forEach((tile, idx) => {
      if (tile && tile.hero && !tile._dead) {
        total += calculateHeroPoints(tile.hero, idx, true, enemyBoardFull, enemyReserve, mainBoard, reserveBoard, tile);
      }
    });
    (reserveBoard || []).forEach((tile, idx) => {
      if (tile && tile.hero && !tile._dead) {
        const reserveTileIndex = -1 - idx;
        total += calculateHeroPoints(tile.hero, reserveTileIndex, true, enemyBoardFull, enemyReserve, mainBoard, reserveBoard, tile);
      }
    });
    return total;
  };

  const currentTeamPoints = calculateTeamPoints(allyBoardFull, allyReserve);

  movableHeroes.forEach(movable => {
    logBossTileEvaluations(movable, enemyBoardFull, enemyReserve, allyBoardFull, allyReserve);
  });
  
  aiLog(`[EasyAI Movement] Evaluating ${movableHeroes.length} movable heroes:`, movableHeroes.map(m => `${m.hero.name || m.hero.id}@${m.sourceId}`).join(', '));
  
  // Helper: parse token and legality check
  const parseToken = (token) => {
    if (!token || typeof token !== 'string') return null;
    if (token.startsWith('p2Reserve:')) {
      const idx = Number(token.split(':')[1]);
      return { side: 'p2', isReserve: true, idx };
    }
    if (token.startsWith('p2:')) {
      const idx = Number(token.split(':')[1]);
      return { side: 'p2', isReserve: false, idx };
    }
    return null;
  };

  const isLegalMove = (sourceId, destinationId, logDetails = false) => {
    try {
      const s = parseToken(sourceId);
      const d = parseToken(destinationId);
      if (!s || !d) {
        return false;
      }

      const srcBoard = s.isReserve ? (p2ReserveBoard || []) : (p2Board || []);
      const dstBoard = d.isReserve ? (p2ReserveBoard || []) : (p2Board || []);
      
      const srcTile = srcBoard[s.idx];
      const dstTile = dstBoard[d.idx];

      // Source must exist, have hero, and be alive
      if (!srcTile || !srcTile.hero || srcTile._dead) {
        return false;
      }

      // Respect Shackle/preventMovement on source or destination
      if (hasPreventMovement(srcTile) || hasPreventMovement(dstTile)) {
        return false;
      }

      // Destination index must be valid (within board length)
      if (d.isReserve) {
        if (d.idx < 0 || d.idx >= (p2ReserveBoard || []).length) {
          return false;
        }
      } else {
        if (d.idx < 0 || d.idx >= (p2Board || []).length) {
          return false;
        }
      }

      // If moving from reserve into main, check if it would exceed 5 heroes
      if (s.isReserve && !d.isReserve) {
        // Count current ALIVE heroes on main board
        const mainBoardAlive = (p2Board || []).filter(countsTowardMainLimit).length;
        // Check if destination has a living hero (swap) or is empty/dead (would add to count)
        // A dead tile counts as empty - we can move into it freely
        const destHasLivingHero = countsTowardMainLimit(dstTile);
        
        // If destination has a dead hero or is empty, and we already have 5+ alive heroes, block it
        // If destination has a living hero, this is a swap and doesn't change the count
        if (!destHasLivingHero && mainBoardAlive >= 5) {
          return false;
        }
        // Allow moving into dead/empty slots when we have < 5 heroes
        // (This is already allowed by falling through to return true)
      }

      // All other cases allowed (swapping with occupied tile, moving main->reserve, main->main swap)
      return true;
    } catch (e) {
      return false;
    }
  };

  // Evaluate each hero in each possible position
  const moves = [];
  
  movableHeroes.forEach(movable => {
    // DEBUG: Log which hero is being evaluated for movement
    if (movable.hero && (movable.hero.name?.toLowerCase().includes('lancer') || movable.hero.id === 'lancerID')) {
      aiLog(`[EasyAI Movement] Evaluating ${movable.hero.name || movable.hero.id} at ${movable.sourceId} (currentIdx=${movable.currentIndex})`);
    }
    
    const currentTileIndex = movable.isReserve ? -1 - movable.currentIndex : movable.currentIndex;
    const currentPoints = calculateHeroPoints(movable.hero, currentTileIndex, true, enemyBoardFull, enemyReserve, allyBoardFull, allyReserve, movable.tile);
    const currentTileValue = calculateTileValue(movable.hero, currentTileIndex, true, enemyBoardFull, enemyReserve, allyBoardFull, allyReserve, movable.tile);
    
    // Try moving to main board positions
    const mainBoardHeroCount = (p2Board || []).filter(countsTowardMainLimit).length;
    
    (p2Board || []).forEach((tile, idx) => {
      const destId = `p2:${idx}`;
      
      // Skip same tile
      if (destId === movable.sourceId) return;
      
      // Check legality first
      if (!isLegalMove(movable.sourceId, destId)) return;
      
      // If moving from reserve into an empty main slot and there's room, always consider it
      // This is a high-value move since reserves don't contribute to combat
      if (movable.isReserve && (!tile || !tile.hero || tile._dead) && mainBoardHeroCount < 5) {
        const points = calculateHeroPoints(movable.hero, idx, true, enemyBoardFull, enemyReserve, allyBoardFull, allyReserve, movable.tile);
        const tileVal = calculateTileValue(movable.hero, idx, true, enemyBoardFull, enemyReserve, allyBoardFull, allyReserve, movable.tile);
        const simulated = simulateBoardsForMove(movable.sourceId, destId);
        const teamPoints = calculateTeamPoints(simulated.main, simulated.reserve);
        const teamImprovement = teamPoints - currentTeamPoints;
        // Reserve -> main board is always a big improvement (reserve heroes can't cast)
        const reserveBonus = 50; // Large bonus to prioritize getting reserves on board
        moves.push({
          sourceId: movable.sourceId,
          destinationId: destId,
          points: points + reserveBonus,
          improvement: (points + reserveBonus) - currentPoints,
          tileImprovement: tileVal - currentTileValue,
          teamPoints,
          teamImprovement
        });
        return;
      }

      const points = calculateHeroPoints(movable.hero, idx, true, enemyBoardFull, enemyReserve, allyBoardFull, allyReserve, movable.tile);
      const tileVal = calculateTileValue(movable.hero, idx, true, enemyBoardFull, enemyReserve, allyBoardFull, allyReserve, movable.tile);
      const simulated = simulateBoardsForMove(movable.sourceId, destId);
      const teamPoints = calculateTeamPoints(simulated.main, simulated.reserve);
      const teamImprovement = teamPoints - currentTeamPoints;

      // Consider moves that increase tile impact (targeting) even if total points improvement is small,
      // or moves that improve overall points by >5%.
      const pointImprovement = points - currentPoints;
      const tileImprovement = tileVal - currentTileValue;
      
      // DEBUG: Log Lancer move evaluations
      if (movable.hero && (movable.hero.name === 'Lancer' || movable.hero.id === 'lancerID' || movable.hero.name?.toLowerCase().includes('lancer'))) {
        aiLog(`[EasyAI Movement] ${movable.hero.name || movable.hero.id} ${movable.sourceId} -> ${destId}: currentPts=${currentPoints.toFixed(1)} newPts=${points.toFixed(1)} improvement=${pointImprovement.toFixed(1)} | currentTileVal=${currentTileValue.toFixed(1)} newTileVal=${tileVal.toFixed(1)} tileImprov=${tileImprovement.toFixed(1)} | teamImprov=${teamImprovement.toFixed(1)} threshold=${(currentTeamPoints * 0.01).toFixed(1)} | passesThreshold=${pointImprovement > currentPoints * 0.05 || tileImprovement > 0.1 || teamImprovement > currentTeamPoints * 0.01}`);
      }
      
      if (pointImprovement > currentPoints * 0.05 || tileImprovement > 0.1 || teamImprovement > currentTeamPoints * 0.01) {
        moves.push({
          sourceId: movable.sourceId,
          destinationId: destId,
          points,
          improvement: pointImprovement,
          tileImprovement,
          teamPoints,
          teamImprovement
        });
      }
    });
    
    // Try moving to reserve positions
    (p2ReserveBoard || []).forEach((tile, idx) => {
      const destId = `p2Reserve:${idx}`;
      if (destId === movable.sourceId) return;
      
      // Check legality first
      if (!isLegalMove(movable.sourceId, destId)) return;

      // Avoid subbing heroes off the board into empty reserve slots
      if (!movable.isReserve) {
        const destHasLivingHero = tile && tile.hero && !tile._dead;
        if (!destHasLivingHero) return;
      }
      
      const reserveTileIndex = -1 - idx;
      const points = calculateHeroPoints(movable.hero, reserveTileIndex, true, enemyBoardFull, enemyReserve, allyBoardFull, allyReserve, movable.tile);
      const tileVal = calculateTileValue(movable.hero, reserveTileIndex, true, enemyBoardFull, enemyReserve, allyBoardFull, allyReserve, movable.tile);
      const simulated = simulateBoardsForMove(movable.sourceId, destId);
      const teamPoints = calculateTeamPoints(simulated.main, simulated.reserve);
      const teamImprovement = teamPoints - currentTeamPoints;
      const pointImprovement = points - currentPoints;
      const tileImprovement = tileVal - currentTileValue;

      if (pointImprovement > currentPoints * 0.05 || tileImprovement > 0.1 || teamImprovement > currentTeamPoints * 0.01) {
        moves.push({
          sourceId: movable.sourceId,
          destinationId: destId,
          points,
          improvement: pointImprovement,
          tileImprovement,
          teamPoints,
          teamImprovement
        });
      }
    });
  });

  // Find best legal move
  let bestMove = null;
  if (moves.length > 0) {
    const scored = [...moves].sort((a, b) => {
      const aScore = typeof a.teamImprovement === 'number' ? a.teamImprovement : a.improvement;
      const bScore = typeof b.teamImprovement === 'number' ? b.teamImprovement : b.improvement;
      return bScore - aScore;
    });
    const topCandidates = scored.slice(0, 8).map(m => {
      const score = typeof m.teamImprovement === 'number' ? m.teamImprovement : m.improvement;
      const imp = typeof m.improvement === 'number' ? m.improvement : 0;
      const tileImp = typeof m.tileImprovement === 'number' ? m.tileImprovement : 0;
      return `${m.sourceId}->${m.destinationId} score=${score.toFixed(2)} imp=${imp.toFixed(2)} tile=${tileImp.toFixed(2)}`;
    });
    aiLog(`[EasyAI Movement] Candidate moves: ${moves.length}, teamBase=${currentTeamPoints.toFixed(2)}`);
    if (topCandidates.length > 0) {
      aiLog('[EasyAI Movement] Top candidates:', topCandidates.join(' | '));
    }

    // Sort unique improvements descending
    const improvements = Array.from(new Set(moves.map(m => (typeof m.teamImprovement === 'number' ? m.teamImprovement : m.improvement)))).sort((a, b) => b - a);
    const shuffle = (arr) => arr.sort(() => Math.random() - 0.5);

    outer: for (const imp of improvements) {
      const candidates = shuffle(moves.filter(m => (typeof m.teamImprovement === 'number' ? m.teamImprovement : m.improvement) === imp));
      for (const c of candidates) {
        // Double-check legality before returning with detailed logging
        const legal = isLegalMove(c.sourceId, c.destinationId, true);
        if (legal) {
          bestMove = c;
          break outer;
        }
      }
    }
  }

  // If no improving move found, return a noop (same tile swap)
  if (!bestMove) {
    aiLog('[EasyAI Movement] No valid improving moves found, returning noop');
    return getNoopMove();
  }

  aiLog(`[EasyAI Movement] Selected move: ${bestMove.sourceId} -> ${bestMove.destinationId} (teamImprovement=${bestMove.teamImprovement?.toFixed(1)}, improvement=${bestMove.improvement?.toFixed(1)})`);
  return bestMove;
};

/**
 * Gets the thinking delay for this AI difficulty (in milliseconds)
 */
export const getThinkingDelay = () => {
  return 800; // 0.8 seconds - slightly faster than super easy
};
