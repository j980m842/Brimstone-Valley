// src/tower/towerState.js
// State management for Tower of Shattered Champions runs

import { bossSummons } from './bossMinions.js';
import { HEROES } from '../heroes.js';
import { getSpellById } from '../spells.js';
import { AUGMENTS, getRandomAugments, applyAugmentsToHero } from './augments.js';
import { indexToColumn, indexToRow, indexToTowerPosition } from '../targeting.js';
import { 
  getEnemyAugmentCount, 
  getAIDifficultyForLevel,
  getBossForLevel,
  isBossLevel,
  BOSS_SPELLS
} from './towerLevels.js';
import { getFixedBattleForLevel } from './fixedBattles.js';
import { offerHeroes } from '../unlocks/heroOffers.js';
import { GAME_LIMITS } from '../../shared/achievements.js';
import { recordProgress } from '../achievements/achievementsClient.js';

// Re-export isBossLevel for convenience
export { isBossLevel } from './towerLevels.js';

const TOWER_STORAGE_KEY = 'brimstone_tower_run';
export const TOWER_MAX_LIVES = 5;
const BASE_AUGMENT_CAP = 2;
const AUGMENT_ID_MIGRATIONS = {
  counter: 'thornsStrong',
  deletedCounter: 'thornsStrong',
  earlySpark: 'earlySparkI',
  earlySparkIII: 'earlySparkII',
  earlySparkIV: 'earlySparkII',
  earlySparkV: 'earlySparkII'
};

function buildEnemyDraftPool() {
  return HEROES.filter(hero => hero && hero.id && hero.isMinion !== true && hero.draftable !== false);
}

function stripTowerRuntimeState(hero) {
  if (!hero || typeof hero !== 'object') return hero;
  Object.keys(hero).forEach((key) => {
    if (key.startsWith('_tower')) delete hero[key];
  });
  delete hero._passives;
  delete hero.effects;
  delete hero.spellCasts;
  delete hero._dead;
  delete hero._startingEffectsApplied;
  delete hero._reserveBonusApplied;
  return hero;
}

function draftRandomEnemyHeroIds(enemyCount) {
  const pool = buildEnemyDraftPool();
  const targetCount = Math.min(Math.max(0, Number(enemyCount || 0)), pool.length);
  if (targetCount <= 0) return [];

  const shuffled = [...pool].sort(() => Math.random() - 0.5);
  return shuffled.slice(0, targetCount).map(hero => hero.id);
}

function buildPlayerThreatByColumn(playerMainBoard = []) {
  const threatByColumn = [0, 0, 0];
  (playerMainBoard || []).forEach((tile, index) => {
    if (!tile || !tile.hero || tile._dead) return;
    const col = indexToColumn(index, 'p1');
    const health = Number(tile.currentHealth != null ? tile.currentHealth : tile.hero.health || 0);
    const armor = Number(tile.currentArmor != null ? tile.currentArmor : tile.hero.armor || 0);
    const speed = Number(tile.currentSpeed != null ? tile.currentSpeed : tile.hero.speed || 0);
    const spellPower = Number(tile.currentSpellPower != null ? tile.currentSpellPower : tile.hero.spellPower || 0);
    threatByColumn[col] += health + (armor * 3) + (speed * 1.5) + (spellPower * 1.25);
  });
  return threatByColumn;
}

function evaluateEnemyBattleSlot(hero, battleIndex, playerMainBoard = [], occupiedEnemyMain = [], threatByColumn = [0, 0, 0]) {
  if (!hero) return -Infinity;
  if (occupiedEnemyMain[battleIndex]) return -Infinity;

  const row = indexToRow(battleIndex, 'p2');
  const col = indexToColumn(battleIndex, 'p2');
  const rowKey = row === 0 ? 'front' : (row === 1 ? 'middle' : 'back');

  const health = Number(hero.currentHealth != null ? hero.currentHealth : hero.health || 0);
  const armor = Number(hero.currentArmor != null ? hero.currentArmor : hero.armor || 0);
  const speed = Number(hero.currentSpeed != null ? hero.currentSpeed : hero.speed || 0);
  const spellPower = Number(hero.currentSpellPower != null ? hero.currentSpellPower : hero.spellPower || 0);
  const durability = health + (armor * 4);

  const slotSpell = hero.spells?.[rowKey];
  const spellCasts = Number(slotSpell?.casts || 0);
  const spellCost = Number(slotSpell?.cost || 0);
  const offense = (spellCasts * 2.6) + (speed * 0.8) + (spellPower * 1.5) - (spellCost * 1.2);

  const playerColumnThreat = Number(threatByColumn[col] || 0);
  const exposureMultiplier = row === 0 ? 1.2 : (row === 1 ? 1.0 : 0.75);
  const survivabilityScore = durability - (playerColumnThreat * exposureMultiplier);

  let sameColumnAllies = 0;
  for (let i = 0; i < occupiedEnemyMain.length; i++) {
    if (!occupiedEnemyMain[i]) continue;
    if (indexToColumn(i, 'p2') === col) sameColumnAllies += 1;
  }
  const stackingPenalty = sameColumnAllies * 5;
  const frontlineBonus = row === 0 ? (durability * 0.12) : 0;

  return offense + (survivabilityScore * 0.35) + frontlineBonus - stackingPenalty;
}

function pickEnemyBattleIndex(hero, occupiedEnemyMain = [], playerMainBoard = []) {
  const openSlots = [];
  for (let i = 0; i < 9; i++) {
    if (!occupiedEnemyMain[i]) openSlots.push(i);
  }
  if (openSlots.length === 0) return null;

  const threatByColumn = buildPlayerThreatByColumn(playerMainBoard);
  const scored = openSlots
    .map(index => ({
      index,
      score: evaluateEnemyBattleSlot(hero, index, playerMainBoard, occupiedEnemyMain, threatByColumn)
    }))
    .sort((a, b) => b.score - a.score);

  const topCount = Math.min(4, scored.length);
  const topCandidates = scored.slice(0, topCount);
  return topCandidates[Math.floor(Math.random() * topCandidates.length)]?.index ?? scored[0]?.index ?? openSlots[0];
}

function createEnemyHero(heroId) {
  const baseHero = HEROES.find(h => h.id === heroId);
  if (!baseHero) {
    console.error(`Enemy hero ${heroId} not found`);
    return null;
  }

  const hero = JSON.parse(JSON.stringify(baseHero));
  stripTowerRuntimeState(hero);
  hero.towerNoHealthCap = true;
  hero.currentHealth = hero.health;
  hero.currentEnergy = hero.energy;
  hero.currentSpeed = hero.speed;
  hero.currentArmor = hero.armor;
  hero.currentSpellPower = hero.spellPower || 0;
  return hero;
}

function formatAppliedAugmentForDisplay(augment, value, augmentIdFallback = null) {
  if (!augment && !augmentIdFallback) return null;
  const id = augment?.id || augmentIdFallback;
  const name = augment?.name || augmentIdFallback || id;
  const description = augment?.description
    ? augment.description.replace('{value}', value != null ? value : '')
    : '';
  return { id, name, rolledValue: value, description };
}

function getFixedAugmentValue(augment, providedValue = null) {
  if (providedValue != null) return providedValue;
  if (!augment?.valueRange) return null;
  const [min, max] = augment.valueRange;
  if (!Number.isFinite(min) || !Number.isFinite(max)) return null;
  return Math.max(min, max);
}

function applyFixedAugment(hero, augmentEntry, appliedAugments = []) {
  const augmentId = augmentEntry?.augmentId;
  const augment = AUGMENTS[augmentId];
  if (!augment || !augment.apply) return;

  const repeat = Math.max(1, Number(augmentEntry?.count || 1));
  for (let i = 0; i < repeat; i++) {
    const value = getFixedAugmentValue(augment, augmentEntry?.rolledValue ?? null);
    augment.apply(hero, value);
    const display = formatAppliedAugmentForDisplay(augment, value, augmentId);
    if (display) appliedAugments.push(display);
  }
}

function buildFixedEnemyTeam(level, difficulty, augmentCount, playerMainBoard, fixedBattleConfig) {
  const entries = Array.isArray(fixedBattleConfig?.heroes) ? fixedBattleConfig.heroes : [];
  if (entries.length === 0) return null;

  // A hand-built team can set how many random augments it gets.
  const randomCount = Number.isInteger(fixedBattleConfig.randomAugments) ? fixedBattleConfig.randomAugments : augmentCount;
  const perHeroAugments = Array(entries.length).fill(0);
  for (let i = 0; i < randomCount; i++) {
    perHeroAugments[i % perHeroAugments.length] += 1;
  }
  for (let i = perHeroAugments.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [perHeroAugments[i], perHeroAugments[j]] = [perHeroAugments[j], perHeroAugments[i]];
  }

  const drafted = entries
    .map((entry, idx) => {
      const hero = createEnemyHero(entry.heroId);
      if (!hero) return null;

      const displayAugments = [];

      const randomAugments = getRandomAugments(level, perHeroAugments[idx] || 0);
      randomAugments.forEach(aug => {
        if (!aug || !aug.apply) return;
        aug.apply(hero, aug.rolledValue);
        const display = formatAppliedAugmentForDisplay(aug, aug.rolledValue, aug.id);
        if (display) displayAugments.push(display);
      });

      (entry.fixedAugments || []).forEach(fixedAug => {
        applyFixedAugment(hero, fixedAug, displayAugments);
      });

      hero._towerAugments = displayAugments;
      return { hero, slot: Number(entry.slot), heroId: entry.heroId };
    })
    .filter(Boolean);

  const occupiedEnemyMain = Array(9).fill(null);
  const reserveSlots = [null, null];
  const overflow = [];

  drafted.forEach(entry => {
    if (!entry || !entry.hero) return;
    const slot = Number(entry.slot);
    if (Number.isFinite(slot) && slot >= 0 && slot <= 8 && !occupiedEnemyMain[slot]) {
      occupiedEnemyMain[slot] = entry.hero;
      return;
    }
    if (Number.isFinite(slot) && slot >= 9 && slot <= 10) {
      const reserveIndex = slot - 9;
      if (!reserveSlots[reserveIndex]) {
        reserveSlots[reserveIndex] = entry.hero;
        return;
      }
    }
    overflow.push(entry.hero);
  });

  overflow.forEach(hero => {
    const pickedIndex = pickEnemyBattleIndex(hero, occupiedEnemyMain, playerMainBoard);
    if (pickedIndex != null && !occupiedEnemyMain[pickedIndex]) {
      occupiedEnemyMain[pickedIndex] = hero;
      return;
    }

    const fallbackMain = occupiedEnemyMain.findIndex(tileHero => !tileHero);
    if (fallbackMain >= 0) {
      occupiedEnemyMain[fallbackMain] = hero;
      return;
    }

    const reserveOpen = reserveSlots.findIndex(tileHero => !tileHero);
    if (reserveOpen >= 0) reserveSlots[reserveOpen] = hero;
  });

  const mainBoard = occupiedEnemyMain
    .map((hero, battleIndex) => {
      if (!hero) return null;
      return {
        hero,
        position: indexToTowerPosition(battleIndex, 'p2')
      };
    })
    .filter(Boolean);

  const reserve = reserveSlots.filter(Boolean);

  return {
    mainBoard,
    reserve,
    difficulty,
    fixedBattle: {
      level,
      title: fixedBattleConfig.title || `Fixed Encounter ${level}`,
      dialogue: Array.isArray(fixedBattleConfig.dialogue) ? fixedBattleConfig.dialogue : [],
      enemyHeroIds: entries.map(entry => entry.heroId).filter(Boolean)
    }
  };
}

function migrateRunAugments(runState) {
  if (!runState || !Array.isArray(runState.selectedHeroes)) return runState;
  let changed = false;

  if (Array.isArray(runState.pendingAugmentChoice)) {
    const updatedPending = runState.pendingAugmentChoice
      .map(entry => {
        if (!entry || !entry.id) return null;
        const migratedId = AUGMENT_ID_MIGRATIONS[entry.id] || entry.id;
        const augmentDef = AUGMENTS[migratedId];
        if (!augmentDef) {
          changed = true;
          return null;
        }
        if (entry.id !== migratedId) {
          changed = true;
        }
        return {
          ...entry,
          id: migratedId,
          tier: augmentDef.tier,
          rolledValue: entry.rolledValue != null ? entry.rolledValue : augmentDef.valueRange?.[0] ?? null
        };
      })
      .filter(Boolean);

    if (updatedPending.length !== runState.pendingAugmentChoice.length || updatedPending.some((entry, index) => entry !== runState.pendingAugmentChoice[index])) {
      runState.pendingAugmentChoice = updatedPending;
      changed = true;
    }
  }

  runState.selectedHeroes.forEach(hero => {
    if (!hero || !Array.isArray(hero.augments)) return;
    const updated = hero.augments
      .map(entry => {
        if (!entry || !entry.augmentId) return null;
        const migratedId = AUGMENT_ID_MIGRATIONS[entry.augmentId];
        if (migratedId && entry.augmentId !== migratedId) {
          changed = true;
          return { ...entry, augmentId: migratedId };
        }
        if (!AUGMENTS[entry.augmentId]) {
          changed = true;
          return null;
        }
        return entry;
      })
      .filter(Boolean);

    if (updated.length !== hero.augments.length) {
      hero.augments = updated;
      changed = true;
    }
  });

  if (changed) {
    runState.lastPlayedAt = Date.now();
    saveTowerRun(runState);
  }

  return runState;
}

/**
 * Tower run state structure:
 * {
 *   currentLevel: number (1-40),
 *   selectedHeroes: [{ heroId, augments: [{ augmentId, rolledValue }], position: number|null }],
 *   pendingAugmentChoice: [augment, augment, augment] | null,
 *   pendingRecruitOptions: [heroId, heroId, heroId] | null,
 *   pendingBossId: string | null,
 *   pendingRecruitChoice: boolean,
 *   completedLevels: number[],
 *   bossesDefeated: string[],
 *   lives: number (0-5),
 *   startedAt: timestamp,
 *   lastPlayedAt: timestamp
 * }
 * 
 * Board positions (3x3 grid):
 *   0 | 1 | 2   (front row)
 *   3 | 4 | 5   (middle row)
 *   6 | 7 | 8   (back row)
 * 
 * Position can be 0-8 (on board) or null (in reserve)
 */

/**
 * Initialize a new tower run
 */
export function createNewRun() {
  return {
    currentLevel: 1,
    selectedHeroes: [], // Will be populated during team selection
    pendingAugmentChoice: null,
    pendingRecruitOptions: null,
    pendingBossId: null,
    pendingRecruitChoice: false,
    completedLevels: [],
    bossesDefeated: [],
    lives: TOWER_MAX_LIVES,
    score: 0, // wins add their score, losses take away 100 minus theirs
    unbroken: 0, // levels cleared before the first loss
    lostOne: false,
    flawless: 0, // levels won without losing a hero
    lastStands: 0, // bosses beaten on the last life
    startedAt: Date.now(),
    lastPlayedAt: Date.now()
  };
}

/**
 * Save tower run to localStorage
 */
export function saveTowerRun(runState) {
  try {
    localStorage.setItem(TOWER_STORAGE_KEY, JSON.stringify(runState));
    return true;
  } catch (e) {
    console.error('Failed to save tower run:', e);
    return false;
  }
}

/**
 * Load tower run from localStorage
 */
export function loadTowerRun() {
  try {
    const saved = localStorage.getItem(TOWER_STORAGE_KEY);
    if (saved) {
      const run = JSON.parse(saved);
      if (run && typeof run.pendingRecruitChoice !== 'boolean') {
        run.pendingRecruitChoice = false;
      }
      if (run && !Array.isArray(run.pendingRecruitOptions)) {
        run.pendingRecruitOptions = null;
      }
      if (run && typeof run.pendingBossId === 'undefined') {
        run.pendingBossId = null;
      }
      if (run && !Number.isInteger(run.lives)) {
        run.lives = TOWER_MAX_LIVES;
      }
      if (run) {
        run.lives = Math.max(0, Math.min(TOWER_MAX_LIVES, run.lives));
      }
      return migrateRunAugments(run);
    }
  } catch (e) {
    console.error('Failed to load tower run:', e);
  }
  return null;
}

/**
 * Clear tower run data
 */
export function clearTowerRun() {
  try {
    localStorage.removeItem(TOWER_STORAGE_KEY);
    return true;
  } catch (e) {
    console.error('Failed to clear tower run:', e);
    return false;
  }
}

/**
 * Check if a run exists
 */
export function hasActiveRun() {
  return loadTowerRun() !== null;
}

// How many bosses the whole Tower holds (one every 5 levels).
export const TOWER_LEVELS = 40;
export const TOWER_BOSSES = Array.from({ length: TOWER_LEVELS }, (_, i) => i + 1).filter(isBossLevel).length;

/**
 * The last level is won: count its boss, report it, and close the run.
 */
export function finishTower(runState, bossId = null) {
  runState.completedLevels.push(runState.currentLevel);
  if (bossId && !runState.bossesDefeated.includes(bossId)) runState.bossesDefeated.push(bossId);
  reportTowerProgress(runState, TOWER_LEVELS);
  clearTowerRun();
  return runState;
}

/**
 * A battle is over: count it in the run's score and report where the run stands.
 * A win adds its score; a loss takes away 100 minus its score (a forfeit scores
 * 0, so 100). The total never goes below 0. Call before lives change.
 * `result` is the player's gameSummary, or null if it isn't known.
 */
export function noteTowerBattle(runState, winner, result = null) {
  if (!runState) return runState;
  const won = winner === 'player1';
  if (result && result.score != null && Number.isFinite(Number(result.score))) {
    const score = Math.max(0, Math.min(GAME_LIMITS.score, Math.floor(Number(result.score))));
    const change = won ? score : (winner === 'player2' ? Math.min(0, score - 100) : 0);
    runState.score = Math.max(0, (runState.score || 0) + change);
  }
  if (winner === 'player2') runState.lostOne = true;
  if (won) {
    // Runs begun before these were kept have no `unbroken`: their earlier losses aren't known.
    if (Number.isInteger(runState.unbroken) && !runState.lostOne) runState.unbroken += 1;
    if (result && result.lost === 0) runState.flawless = (runState.flawless || 0) + 1;
    if (isBossLevel(runState.currentLevel) && runState.lives === 1) runState.lastStands = (runState.lastStands || 0) + 1;
  }
  saveTowerRun(runState);
  reportTowerProgress(runState, won ? runState.currentLevel : null);
  return runState;
}

/**
 * Consume one life after a lost battle.
 */
export function loseTowerLife(runState) {
  if (!runState) return runState;
  const currentLives = Number.isInteger(runState.lives) ? runState.lives : TOWER_MAX_LIVES;
  runState.lives = Math.max(0, Math.min(TOWER_MAX_LIVES, currentLives) - 1);
  runState.lastPlayedAt = Date.now();
  saveTowerRun(runState);
  return runState;
}

/**
 * Set selected heroes for the run with their board positions
 * @param {Object} runState - Current run state
 * @param {Array} heroSelections - Array of { heroId, position } where position is 0-8 or null for reserve
 */
export function setSelectedHeroes(runState, heroSelections) {
  if (heroSelections.length < 1 || heroSelections.length > 7) {
    throw new Error('Must select between 1 and 7 heroes');
  }
  
  // Validate that at least one hero is on the board
  const onBoard = heroSelections.filter(h => h.position !== null);
  if (onBoard.length === 0) {
    throw new Error('At least one hero must be placed on the board');
  }
  
  runState.selectedHeroes = heroSelections.map(selection => ({
    heroId: selection.heroId,
    position: selection.position,
    augments: []
  }));
  
  runState.lastPlayedAt = Date.now();
  saveTowerRun(runState);
  return runState;
}

/**
 * Add a hero to the run or swap with an existing hero
 * @param {Object} runState - Current run state
 * @param {string} heroId - ID of the hero to add
 * @param {number|null} swapHeroIndex - Index to replace if team is full
 */
export function addHeroToRun(runState, heroId, swapHeroIndex = null) {
  if (!runState || !heroId) return runState;
  runState.selectedHeroes = runState.selectedHeroes || [];

  const existingIds = runState.selectedHeroes.map(h => h.heroId);
  if (existingIds.includes(heroId)) {
    throw new Error('Hero is already in the run');
  }

  if (runState.selectedHeroes.length >= 7) {
    if (swapHeroIndex == null || swapHeroIndex < 0 || swapHeroIndex >= runState.selectedHeroes.length) {
      throw new Error('Must select a hero to swap');
    }
    const existing = runState.selectedHeroes[swapHeroIndex];
    runState.selectedHeroes[swapHeroIndex] = {
      heroId,
      position: existing?.position ?? null,
      augments: existing?.augments ? [...existing.augments] : []
    };
  } else {
    runState.selectedHeroes.push({
      heroId,
      position: null,
      augments: []
    });
  }

  runState.lastPlayedAt = Date.now();
  saveTowerRun(runState);
  return runState;
}

/**
 * Recruit choices from the player's unlocked heroes, excluding the team
 */
export function getRecruitChoices(runState, count = 3) {
  const choices = offerHeroes(count, {
    savedIds: runState?.pendingRecruitOptions,
    excludeIds: (runState?.selectedHeroes || []).map(h => h.heroId)
  });
  if (runState) {
    runState.pendingRecruitOptions = choices.map(h => h.id);
    runState.lastPlayedAt = Date.now();
    saveTowerRun(runState);
  }
  return choices;
}

/**
 * Update hero positions (for rearranging during augment view)
 * @param {Object} runState - Current run state
 * @param {Array} positions - Array of { heroIndex, position } updates
 */
export function updateHeroPositions(runState, positions) {
  positions.forEach(({ heroIndex, position }) => {
    if (heroIndex >= 0 && heroIndex < runState.selectedHeroes.length) {
      runState.selectedHeroes[heroIndex].position = position;
    }
  });
  
  runState.lastPlayedAt = Date.now();
  saveTowerRun(runState);
  return runState;
}

/**
 * Get augment cap for the current run
 * Starts at 2 and increases by 1 per boss defeated
 */
export function getAugmentCap(runState) {
  const defeatedBosses = Array.isArray(runState?.bossesDefeated) ? runState.bossesDefeated : [];
  const defeatedCount = defeatedBosses.length;
  const pendingBossId = runState?.pendingBossId;
  const pendingBossBonus = (pendingBossId && !defeatedBosses.includes(pendingBossId)) ? 1 : 0;
  return BASE_AUGMENT_CAP + defeatedCount + pendingBossBonus;
}

/**
 * Add an augment to a hero by index
 * @param {Object} runState - Current run state
 * @param {number} heroIndex - Index of the hero in selectedHeroes (0-6)
 * @param {string} augmentId - ID of the augment to add
 */
export function addAugmentToHero(runState, heroIndex, augmentId, rolledValue = null) {
  if (heroIndex < 0 || heroIndex >= runState.selectedHeroes.length) {
    throw new Error(`Invalid hero index ${heroIndex}`);
  }
  
  const heroEntry = runState.selectedHeroes[heroIndex];
  if (!heroEntry) {
    throw new Error(`Hero at index ${heroIndex} not found in run`);
  }
  
  const augmentCap = getAugmentCap(runState);
  if (heroEntry.augments.length >= augmentCap) {
    throw new Error(`Hero has reached max augments (${augmentCap})`);
  }
  
  // Get the augment definition
  const augment = AUGMENTS[augmentId];
  let finalValue = rolledValue ?? augment?.rolledValue ?? null;
  if (finalValue == null && augment?.valueRange) {
    const [min, max] = augment.valueRange;
    finalValue = min + Math.floor(Math.random() * (max - min + 1));
  }
  
  heroEntry.augments.push({
    augmentId: augmentId,
    rolledValue: finalValue
  });
  
  runState.pendingAugmentChoice = null;
  runState.pendingRecruitChoice = true;
  runState.lastPlayedAt = Date.now();
  saveTowerRun(runState);
  return runState;
}

/**
 * Remove an augment from a hero by hero/augment index
 */
export function removeAugmentFromHero(runState, heroIndex, augmentIndex) {
  if (!runState || !Array.isArray(runState.selectedHeroes)) return runState;
  if (heroIndex < 0 || heroIndex >= runState.selectedHeroes.length) {
    throw new Error(`Invalid hero index ${heroIndex}`);
  }

  const heroEntry = runState.selectedHeroes[heroIndex];
  if (!heroEntry || !Array.isArray(heroEntry.augments)) return runState;
  if (augmentIndex < 0 || augmentIndex >= heroEntry.augments.length) {
    throw new Error(`Invalid augment index ${augmentIndex}`);
  }

  heroEntry.augments.splice(augmentIndex, 1);
  runState.lastPlayedAt = Date.now();
  saveTowerRun(runState);
  return runState;
}

/**
 * Generate augment choices after winning a level
 */
export function generateAugmentChoices(runState) {
  const level = runState.currentLevel;
  
  // Collect all augment IDs already owned by all heroes
  const ownedAugmentIds = [];
  runState.selectedHeroes.forEach(hero => {
    hero.augments.forEach(aug => {
      ownedAugmentIds.push(aug.augmentId);
    });
  });
  
  // Get 3 random augments, excluding already owned ones
  const forceUncommon = Array.isArray(runState.bossesDefeated) && runState.bossesDefeated.length > 0;
  const choices = getRandomAugments(level, 3, ownedAugmentIds, { forceUncommonIfAllCommon: forceUncommon });
  
  runState.pendingAugmentChoice = choices;
  runState.pendingRecruitChoice = false;
  runState.lastPlayedAt = Date.now();
  saveTowerRun(runState);
  
  return choices;
}

/**
 * Mark level as complete and advance
 */
export function completeLevel(runState, bossId = null) {
  runState.completedLevels.push(runState.currentLevel);
  
  if (bossId) {
    runState.bossesDefeated.push(bossId);
    runState.lives = TOWER_MAX_LIVES;
  }
  
  runState.currentLevel += 1;
  runState.pendingAugmentChoice = null;
  runState.pendingRecruitOptions = null;
  runState.pendingBossId = null;
  runState.pendingRecruitChoice = false;
  runState.lastPlayedAt = Date.now();
  saveTowerRun(runState);
  reportTowerProgress(runState);
  
  return runState;
}

/**
 * Advance to the next level after augment selection
 */
export function advanceLevel(runState) {
  runState.completedLevels.push(runState.currentLevel);
  runState.currentLevel += 1;
  runState.pendingAugmentChoice = null;
  runState.pendingRecruitOptions = null;
  runState.pendingBossId = null;
  runState.pendingRecruitChoice = false;
  runState.lastPlayedAt = Date.now();
  saveTowerRun(runState);
  reportTowerProgress(runState);
  return runState;
}

// Achievements and the high score list (signed-in players).
export function reportTowerProgress(runState, clearedLevel = null) {
  try {
    const levels = (runState && runState.completedLevels) || [];
    const cleared = Math.max(clearedLevel || 0, 0, ...levels);
    const bosses = new Set((runState && runState.bossesDefeated) || []).size;
    const score = runState.score || 0;
    recordProgress({
      towerLevel: cleared,
      towerBosses: bosses,
      towerRun: { run: runState.startedAt, cleared, score },
      towerScore: score,
      towerUnbroken: runState.unbroken || 0,
      towerFlawless: runState.flawless || 0,
      towerLastStand: runState.lastStands || 0,
    });
  } catch (e) { /* ignore */ }
}

/**
 * Get full hero objects with augments applied for battle
 * @param {Object} runState - Current run state
 * @returns {Array} Array of hero objects ready for battle
 */
export function getPlayerHeroesForBattle(runState) {
  const heroes = [];
  
  runState.selectedHeroes.forEach(heroEntry => {
    const baseHero = HEROES.find(h => h.id === heroEntry.heroId);
    if (!baseHero) {
      console.error(`Hero ${heroEntry.heroId} not found in HEROES`);
      return;
    }
    
    // Deep clone the hero
    const hero = JSON.parse(JSON.stringify(baseHero));
    stripTowerRuntimeState(hero);
    hero.towerNoHealthCap = true;
    
    // Initialize current stats
    hero.currentHealth = hero.health;
    hero.currentEnergy = hero.energy;
    hero.currentSpeed = hero.speed;
    hero.currentArmor = hero.armor;
    hero.currentSpellPower = hero.spellPower || 0;
    
    // Apply all augments (migrate missing rolledValue if needed)
    let updatedAugments = false;
    heroEntry.augments.forEach(augEntry => {
      const augment = AUGMENTS[augEntry.augmentId];
      if (!augment) return;
      let value = augEntry.rolledValue;
      if (value == null && augment.valueRange) {
        const [min, max] = augment.valueRange;
        value = min + Math.floor(Math.random() * (max - min + 1));
        augEntry.rolledValue = value;
        updatedAugments = true;
      }
      if (augment.apply) {
        augment.apply(hero, value);
      }
    });
    if (updatedAugments) {
      runState.lastPlayedAt = Date.now();
      saveTowerRun(runState);
    }
    
    // Store augment info for display
    hero._towerAugments = heroEntry.augments
      .map(a => {
        const aug = AUGMENTS[a.augmentId];
        if (!aug) return null;
        const value = a.rolledValue;
        return {
          ...aug,
          rolledValue: value,
          description: aug?.description?.replace('{value}', value ?? '') || ''
        };
      })
      .filter(Boolean);
    
    heroes.push(hero);
  });
  
  return heroes;
}

/**
 * Generate enemy team for a regular (non-boss) level
 * @param {number} level - Current tower level
 * @returns {Object} Enemy team configuration
 */
export function generateEnemyTeam(level, options = {}) {
  const augmentCount = getEnemyAugmentCount(level);
  const difficulty = getAIDifficultyForLevel(level);
  const playerMainBoard = Array.isArray(options.playerMainBoard) ? options.playerMainBoard : [];

  const fixedBattleConfig = getFixedBattleForLevel(level);
  if (fixedBattleConfig) {
    const fixedTeam = buildFixedEnemyTeam(level, difficulty, augmentCount, playerMainBoard, fixedBattleConfig);
    if (fixedTeam) return fixedTeam;
  }

  // Two enemies on level 1, one more each level, up to a full team.
  const enemyCount = Math.min(7, Math.max(2, level + 1));
  
  // Draft heroes from the full non-minion roster with pure random selection.
  const selectedIds = draftRandomEnemyHeroIds(enemyCount);
  
  // Pre-distribute augment counts across enemies to avoid all-zero rolls
  const perHeroAugments = Array(Math.min(enemyCount, selectedIds.length)).fill(0);
  for (let i = 0; i < augmentCount; i++) {
    perHeroAugments[i % perHeroAugments.length] += 1;
  }
  // Shuffle distribution to randomize which enemies receive augments
  for (let i = perHeroAugments.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [perHeroAugments[i], perHeroAugments[j]] = [perHeroAugments[j], perHeroAugments[i]];
  }

  // Generate heroes with augments
  const enemies = selectedIds.map((heroId, idx) => {
    const hero = createEnemyHero(heroId);
    if (!hero) return null;
    
    // Apply random augments based on level
    const heroAugmentCount = perHeroAugments[idx] || 0;
    const augments = getRandomAugments(level, heroAugmentCount);
    
    augments.forEach(aug => {
      if (aug.apply) {
        aug.apply(hero, aug.rolledValue);
      }
    });

    // Store augment info for hover/debug display
    hero._towerAugments = augments.map(a => ({
      ...a,
      rolledValue: a.rolledValue,
      description: a.description || ''
    }));
    
    return hero;
  }).filter(Boolean);
  
  const mainCount = Math.min(5, enemies.length);
  const mainBoardHeroes = enemies.slice(0, mainCount);
  const reserveHeroes = enemies.slice(mainCount, Math.min(enemies.length, mainCount + 2));

  // Place each drafted hero into a random choice among its top 4 evaluated slots.
  const occupiedEnemyMain = Array(9).fill(null);
  mainBoardHeroes.forEach(hero => {
    const pickedIndex = pickEnemyBattleIndex(hero, occupiedEnemyMain, playerMainBoard);
    if (pickedIndex != null) {
      occupiedEnemyMain[pickedIndex] = hero;
      return;
    }
    const fallback = occupiedEnemyMain.findIndex(slot => !slot);
    if (fallback >= 0) occupiedEnemyMain[fallback] = hero;
  });

  const mainBoard = occupiedEnemyMain
    .map((hero, battleIndex) => {
      if (!hero) return null;
      return {
        hero,
        position: indexToTowerPosition(battleIndex, 'p2')
      };
    })
    .filter(Boolean);
  
  return {
    mainBoard,
    reserve: reserveHeroes,
    difficulty
  };
}

/**
 * Generate boss for a boss level
 * @param {number} level - Boss level (5, 10, 15, etc.)
 * @returns {Object} Boss configuration
 */
export function generateBossLevel(level) {
  const bossConfig = getBossForLevel(level);
  if (!bossConfig) {
    console.error(`No boss found for level ${level}`);
    return null;
  }

  // Create boss hero from config
  const bossPassives = bossConfig.passives
    ? bossConfig.passives.map(p => (p ? { ...p } : p))
    : [];

  const boss = {
    id: bossConfig.id,
    name: bossConfig.name,
    title: bossConfig.title,
    description: bossConfig.description,
    image: `/images/heroes/bosses/${bossConfig.id}.webp`,
    health: bossConfig.stats.health,
    armor: bossConfig.stats.armor,
    speed: bossConfig.stats.speed,
    energy: bossConfig.stats.energy,
    spellPower: bossConfig.stats.spellPower,
    currentHealth: bossConfig.stats.health,
    currentArmor: bossConfig.stats.armor,
    currentSpeed: bossConfig.stats.speed,
    currentEnergy: bossConfig.stats.energy,
    currentSpellPower: bossConfig.stats.spellPower,
    spells: JSON.parse(JSON.stringify(bossConfig.spells)),
    passives: bossPassives,
    monster: true,
    isBoss: true,
    towerNoHealthCap: true,
    _summons: bossSummons(bossConfig.id, level)
  };

  if (bossConfig.phaseRevive && typeof bossConfig.phaseRevive === 'object') {
    boss._towerPhaseRevive = JSON.parse(JSON.stringify(bossConfig.phaseRevive));
  }

  // Apply boss augments (fixed + weighted random by level)
  const bossAugments = [];
  const configuredAugments = Array.isArray(bossConfig.augments) ? bossConfig.augments : [];
  const randomAugmentCount = configuredAugments.filter(id => id === 'randomAugment').length;
  const fixedAugmentIds = configuredAugments.filter(id => id !== 'randomAugment');
  const prayerAugmentIds = Object.values(AUGMENTS)
    .filter(aug => aug && (aug.id === 'prayerAugment' || aug.effectName === 'Prayer' || aug.effectName === 'PrayerII'))
    .map(aug => aug.id);
  const bossRandomBlockedAugmentIds = ['lieInWaitAugment']; // Predator Instinct
  const randomExclusions = [...new Set([...fixedAugmentIds, ...prayerAugmentIds, ...bossRandomBlockedAugmentIds])];
  const randomAugments = randomAugmentCount > 0
    ? getRandomAugments(level, randomAugmentCount, randomExclusions)
    : [];

  const applyBossAugment = (augment, valueOverride = null, augmentIdFallback = null) => {
    if (!augment || !augment.apply) return;
    let value = valueOverride;
    if (value == null && augment.valueRange) {
      const [min, max] = augment.valueRange;
      value = min + Math.floor(Math.random() * (max - min + 1));
    }
    augment.apply(boss, value);
    const description = augment.description ? augment.description.replace('{value}', value ?? '') : '';
    bossAugments.push({
      id: augment.id || augmentIdFallback,
      name: augment.name || augmentIdFallback || augment.id,
      rolledValue: value,
      description
    });
  };

  fixedAugmentIds.forEach(augId => {
    applyBossAugment(AUGMENTS[augId], null, augId);
  });

  randomAugments.forEach(aug => {
    applyBossAugment(aug, aug.rolledValue, aug.id);
  });
  if (bossAugments.length > 0) {
    boss._towerAugments = bossAugments;
  }

  // Build boss spell overrides so hover text matches actual behavior
  try {
    const formatBossSpellDescription = (spellDef, slotKey) => {
      if (!spellDef) return '';
      let desc = spellDef.description || '';

      const debuffs = boss._towerDebuffAugments && slotKey ? (boss._towerDebuffAugments[slotKey] || []) : [];
      if (Array.isArray(debuffs) && debuffs.length > 0) {
        const unique = Array.from(new Set(debuffs)).filter(Boolean);
        if (unique.length > 0) {
          const debuffText = unique.join(', ');
          if (!new RegExp(`\\b(${unique.map(d => d.replace(/[.*+?^${}()|[\\]\\]/g, '\\$&')).join('|')})\\b`, 'i').test(desc)) {
            desc = desc ? `${desc} Also applies ${debuffText}.` : `Applies ${debuffText}.`;
          }
        }
      }

      return desc;
    };

    const applySpellOverride = (slotKey) => {
      const slot = boss.spells && boss.spells[slotKey] ? boss.spells[slotKey] : null;
      if (!slot || !slot.id) return;
      const spellDef = getSpellById(slot.id);
      if (!spellDef) return;
      slot.name = spellDef.name || slot.name || slot.id;
      slot.description = formatBossSpellDescription(spellDef, slotKey);
    };

    ['front', 'middle', 'back'].forEach(applySpellOverride);
  } catch (e) {}
  
  return {
    boss,
    bossConfig,
    difficulty: 'hard' // Bosses always use hard AI
  };
}

/**
 * Get current level info
 */
export function getLevelInfo(level) {
  const isBoss = isBossLevel(level);
  
  return {
    level,
    isBoss,
    difficulty: getAIDifficultyForLevel(level),
    heroPoolSize: getHeroPoolForLevel(level).length,
    expectedEnemyAugments: getEnemyAugmentCount(level)
  };
}

/**
 * Get summary of run for display
 */
export function getRunSummary(runState) {
  if (!runState) return null;
  
  const totalAugments = runState.selectedHeroes.reduce(
    (sum, hero) => sum + hero.augments.length, 
    0
  );
  
  return {
    currentLevel: runState.currentLevel,
    levelsCompleted: runState.completedLevels.length,
    bossesDefeated: runState.bossesDefeated.length,
    lives: Number.isInteger(runState.lives) ? runState.lives : TOWER_MAX_LIVES,
    totalAugments,
    score: runState.score || 0,
    heroCount: runState.selectedHeroes.length,
    hasTeam: runState.selectedHeroes.length >= 1,
    hasPendingChoice: runState.pendingAugmentChoice !== null,
    startedAt: runState.startedAt,
    lastPlayedAt: runState.lastPlayedAt
  };
}

/**
 * Register boss spells with the spell registry
 * Call this on game init
 */
export function registerBossSpells(spellRegistry) {
  Object.entries(BOSS_SPELLS).forEach(([id, spell]) => {
    spellRegistry[id] = spell;
  });
}

export default {
  createNewRun,
  saveTowerRun,
  loadTowerRun,
  clearTowerRun,
  hasActiveRun,
  loseTowerLife,
  setSelectedHeroes,
  addHeroToRun,
  getRecruitChoices,
  addAugmentToHero,
  removeAugmentFromHero,
  generateAugmentChoices,
  completeLevel,
  advanceLevel,
  getPlayerHeroesForBattle,
  generateEnemyTeam,
  generateBossLevel,
  getLevelInfo,
  getRunSummary,
  registerBossSpells,
  isBossLevel,
  getAugmentCap,
  updateHeroPositions
};
