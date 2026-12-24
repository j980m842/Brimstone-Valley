// src/story/storyState.js
// State helpers for Relic Hunt story mode.

import { getStoryArc } from './storyData.js';
import { getRandomAugments, AUGMENTS } from '../tower/augments.js';
import { HEROES } from '../heroes.js';
import { offerHeroes } from '../unlocks/heroOffers.js';
import { recordProgress } from '../achievements/achievementsClient.js';

const STORY_STORAGE_KEY = 'brimstone_story_run';
export const STORY_PARTY_MAX = 7;
export const STORY_MAIN_MAX = 5;
export const STORY_RESERVE_MAX = 2;
export const STORY_MAX_LIVES = 5;

function migrateLoadedStoryRun(runState) {
  if (runState && !Number.isInteger(runState.lives)) runState.lives = STORY_MAX_LIVES;
  if (!runState || runState.kingdomId !== 'brave') return runState;

  let changed = false;
  const completedNodeIds = Array.isArray(runState.completedNodeIds)
    ? runState.completedNodeIds
    : [];
  const restoredBranchNodeIds = new Set(['fork_of_oaths', 'warcamp', 'watchtower', 'iron_regent']);
  const hasRestoredBranchProgress = completedNodeIds.some(nodeId => restoredBranchNodeIds.has(nodeId))
    || restoredBranchNodeIds.has(runState.currentNodeId);

  if (
    runState.currentNodeId === 'lightning_road'
    && !completedNodeIds.includes('lightning_road')
    && completedNodeIds.includes('vault_of_echoes')
    && !hasRestoredBranchProgress
  ) {
    runState.currentNodeId = 'fork_of_oaths';
    changed = true;
  }

  if (changed) {
    runState.lastPlayedAt = Date.now();
    saveStoryRun(runState);
  }

  return runState;
}

export function normalizeStoryPartySelections(heroSelections) {
  const normalized = [];
  const usedBoardPositions = new Set();
  let boardCount = 0;
  let reserveCount = 0;

  (heroSelections || []).slice(0, STORY_PARTY_MAX).forEach(selection => {
    if (!selection?.heroId) return;

    const requestedPosition = selection.position;
    const canUseBoardPosition = Number.isInteger(requestedPosition)
      && requestedPosition >= 0
      && requestedPosition <= 8
      && !usedBoardPositions.has(requestedPosition)
      && boardCount < STORY_MAIN_MAX;

    if (canUseBoardPosition) {
      usedBoardPositions.add(requestedPosition);
      boardCount += 1;
      normalized.push({
        heroId: selection.heroId,
        position: requestedPosition,
        augments: selection.augments || []
      });
      return;
    }

    if (reserveCount < STORY_RESERVE_MAX) {
      reserveCount += 1;
      normalized.push({
        heroId: selection.heroId,
        position: null,
        augments: selection.augments || []
      });
    }
  });

  return normalized;
}

export function createNewStoryRun(kingdomId) {
  const arc = getStoryArc(kingdomId);
  if (!arc) return null;
  return {
    kingdomId,
    currentNodeId: arc.map.start,
    completedNodeIds: [],
    selectedHeroes: [],
    lives: STORY_MAX_LIVES,
    pendingAdvance: null,
    pendingRelicChoice: null,
    pendingRecruitChoice: null,
    relics: [],
    startedAt: Date.now(),
    lastPlayedAt: Date.now(),
    completed: false
  };
}

export function saveStoryRun(runState) {
  try {
    localStorage.setItem(STORY_STORAGE_KEY, JSON.stringify(runState));
    return true;
  } catch (e) {
    console.error('Failed to save story run:', e);
    return false;
  }
}

export function loadStoryRun() {
  try {
    const saved = localStorage.getItem(STORY_STORAGE_KEY);
    if (saved) return migrateLoadedStoryRun(JSON.parse(saved));
  } catch (e) {
    console.error('Failed to load story run:', e);
  }
  return null;
}

export function clearStoryRun() {
  try {
    localStorage.removeItem(STORY_STORAGE_KEY);
    return true;
  } catch (e) {
    console.error('Failed to clear story run:', e);
    return false;
  }
}

export function hasActiveStoryRun() {
  return loadStoryRun() !== null;
}

export function getStorySummary(runState) {
  if (!runState) return null;
  return {
    kingdomId: runState.kingdomId,
    completedNodes: (runState.completedNodeIds || []).length,
    relics: (runState.relics || []).length,
    lives: runState.lives,
    lastPlayedAt: runState.lastPlayedAt,
    completed: !!runState.completed
  };
}

export function setStoryTeam(runState, heroSelections) {
  if (!runState) return runState;
  runState.selectedHeroes = normalizeStoryPartySelections(heroSelections);
  runState.lastPlayedAt = Date.now();
  saveStoryRun(runState);
  return runState;
}

export function setStoryPartySelections(runState, heroSelections) {
  if (!runState) return runState;
  runState.selectedHeroes = normalizeStoryPartySelections(heroSelections);
  runState.pendingRecruitChoice = null;
  runState.lastPlayedAt = Date.now();
  saveStoryRun(runState);
  return runState;
}

export function getHeroById(heroId) {
  return HEROES.find(h => h.id === heroId) || null;
}

export function generateRelicChoices(runState, count = 3) {
  const choices = getRandomAugments(1, count);
  runState.pendingRelicChoice = choices;
  runState.lastPlayedAt = Date.now();
  saveStoryRun(runState);
  return choices;
}

// Recruits come from the heroes this player has unlocked.
export function generateRecruitChoices(runState, count = 3) {
  if (!runState) return [];
  const choices = offerHeroes(count, {
    savedIds: runState.pendingRecruitChoice,
    excludeIds: (runState.selectedHeroes || []).map(entry => entry.heroId)
  });
  runState.pendingRecruitChoice = choices.map(hero => hero.id);
  runState.lastPlayedAt = Date.now();
  saveStoryRun(runState);
  return choices;
}

// Replacements for a hero who leaves at a stop on the road. The same ones
// wait if you step back and return.
export function getStoryMercenaryChoices(runState, count = 3, excludeHeroIds = [], nodeId = null) {
  if (!runState) return [];
  const saved = runState.eventOffers || {};
  const choices = offerHeroes(count, {
    savedIds: nodeId ? saved[nodeId] : [],
    excludeIds: [...(runState.selectedHeroes || []).map(entry => entry.heroId), ...excludeHeroIds]
  });
  if (nodeId) {
    runState.eventOffers = { ...saved, [nodeId]: choices.map(hero => hero.id) };
    saveStoryRun(runState);
  }
  return choices;
}

// Lives work as they do in the Tower: a loss costs one, a boss restores them.
export function loseStoryLife(runState) {
  runState.lives = Math.max(0, runState.lives - 1);
  runState.lastPlayedAt = Date.now();
  if (runState.lives > 0) saveStoryRun(runState);
  else clearStoryRun();
  return runState;
}

export const storyBattleId = (runState) => `${runState.startedAt}:${runState.currentNodeId}`;

function getFirstOpenBoardPosition(selectedHeroes) {
  const occupied = new Set(
    (selectedHeroes || [])
      .map(entry => entry?.position)
      .filter(position => Number.isInteger(position) && position >= 0 && position <= 8)
  );

  for (let position = 0; position < 9; position += 1) {
    if (!occupied.has(position)) return position;
  }

  return null;
}

export function applyRelicToHero(runState, heroIndex, augmentId, rolledValue) {
  if (!runState || !Array.isArray(runState.selectedHeroes)) return runState;
  const entry = runState.selectedHeroes[heroIndex];
  if (!entry) return runState;
  entry.augments = entry.augments || [];
  entry.augments.push({ augmentId, rolledValue });
  runState.relics = runState.relics || [];
  runState.relics.push({ augmentId, rolledValue, heroId: entry.heroId, at: Date.now() });
  runState.pendingRelicChoice = null;
  runState.lastPlayedAt = Date.now();
  saveStoryRun(runState);
  return runState;
}

export function recruitHeroToStoryParty(runState, heroId) {
  if (!runState || !Array.isArray(runState.selectedHeroes) || !heroId) return runState;
  if (runState.selectedHeroes.length >= STORY_PARTY_MAX) return runState;
  if (runState.selectedHeroes.some(entry => entry.heroId === heroId)) return runState;

  const hero = getHeroById(heroId);
  if (!hero || hero.draftable === false) return runState;

  runState.selectedHeroes.push({
    heroId,
    position: getFirstOpenBoardPosition(runState.selectedHeroes),
    augments: []
  });
  runState.pendingRecruitChoice = null;
  runState.lastPlayedAt = Date.now();
  saveStoryRun(runState);
  return runState;
}

export function replaceStoryPartyHero(runState, outgoingHeroId, incomingHeroId, options = {}) {
  if (!runState || !Array.isArray(runState.selectedHeroes) || !outgoingHeroId || !incomingHeroId) return runState;

  const outgoingIndex = runState.selectedHeroes.findIndex(entry => entry?.heroId === outgoingHeroId);
  if (outgoingIndex < 0) return runState;
  if (runState.selectedHeroes.some((entry, index) => index !== outgoingIndex && entry?.heroId === incomingHeroId)) {
    return runState;
  }

  const incomingHero = getHeroById(incomingHeroId);
  if (!incomingHero) return runState;

  const outgoingEntry = runState.selectedHeroes[outgoingIndex];
  const inheritedAugments = options.inheritAugments === false
    ? []
    : (outgoingEntry?.augments || []).map(augment => ({ ...augment }));

  runState.selectedHeroes[outgoingIndex] = {
    heroId: incomingHeroId,
    position: options.preservePosition === false ? null : (outgoingEntry?.position ?? null),
    augments: inheritedAugments
  };

  runState.lastPlayedAt = Date.now();
  saveStoryRun(runState);
  return runState;
}

export function getCurrentNode(runState) {
  if (!runState) return null;
  const arc = getStoryArc(runState.kingdomId);
  if (!arc || !arc.map) return null;
  return (arc.map.nodes || []).find(n => n.id === runState.currentNodeId) || null;
}

export function markNodeComplete(runState, nodeId) {
  if (!runState) return runState;
  runState.completedNodeIds = runState.completedNodeIds || [];
  if (!runState.completedNodeIds.includes(nodeId)) {
    runState.completedNodeIds.push(nodeId);
  }
  runState.lastPlayedAt = Date.now();
  saveStoryRun(runState);
  return runState;
}

export function advanceToNextNode(runState, nodeId, nextId) {
  if (!runState) return runState;
  runState.pendingAdvance = null;
  markNodeComplete(runState, nodeId);
  runState.currentNodeId = nextId || null;
  if (!nextId) runState.completed = true;
  runState.lastPlayedAt = Date.now();
  saveStoryRun(runState);
  reportStoryProgress(runState);
  return runState;
}

// Achievements (signed-in players): battles won in this kingdom, and whether
// its relic hunt is finished.
function reportStoryProgress(runState) {
  try {
    const arcId = runState.kingdomId;
    const arc = getStoryArc(arcId);
    if (!arcId || !arc || !arc.map) return;
    const fights = new Set((arc.map.nodes || []).filter((n) => ['battle', 'miniboss', 'boss'].includes(n.type)).map((n) => n.id));
    const won = (runState.completedNodeIds || []).filter((id) => fights.has(id)).length;
    recordProgress({ story: { [arcId]: { nodes: won, done: !!runState.completed } } });
  } catch (e) { /* ignore */ }
}

export function resolveChoice(runState, choiceNextId) {
  if (!runState) return runState;
  runState.currentNodeId = choiceNextId;
  runState.lastPlayedAt = Date.now();
  saveStoryRun(runState);
  return runState;
}

export function describeAugment(augmentId, rolledValue) {
  const aug = AUGMENTS[augmentId];
  if (!aug) return '';
  const value = rolledValue != null ? rolledValue : '';
  return aug.description ? aug.description.replace('{value}', value) : '';
}
