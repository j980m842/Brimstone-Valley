/**
 * The computer opponents (rivals), weakest to strongest.
 *
 * `id` is what saved games store, so it never changes; the older levels keep
 * their old ids ('super-easy', 'easy', 'medium').
 * Names, titles and lines are only themes: to add a rival, a new theme can go in
 * at any level and the ones above it move up, while each id keeps its own play.
 * (So cpu12, Prof. Lockte, is level 13: 'seer' and 'floren' came in below him, and
 * Vaultmind and Perplexa, who were even, became one: Perplexa, with Vaultmind's play.)
 */

import * as superEasyAI from './superEasyAI.js';
import * as easyAI from './easyAI.js';
import * as mediumAI from './mediumAI.js';
import { createComputer, skipDecision } from './extraHardAI.js';
import { legalMoves } from './extraHardAI.js';
import { brainBan, brainPick, brainMove } from './oneBrain.js';
import { fullBrainBan, fullBrainPick, fullBrainMove } from './fullBrain.js';

// The old 'medium' computer (Hard before the seven levels) still plays Story
// battles and finishes games saved against it; it isn't offered in the menu.
export const LEGACY_COMPUTERS = { medium: { level: 4, ai: mediumAI } };

// Level 1: picks at random and never moves a hero.
const pick = (list) => list[Math.floor(Math.random() * list.length)];
const stillAI = {
  makeBanDecision: async (availableHeroes) => (availableHeroes?.length ? pick(availableHeroes) : null),
  makePickDecision: async (availableHeroes, boardState) => {
    if (!availableHeroes?.length || !boardState) return null;
    const main = (boardState.p2Main || []).map((t, i) => ({ t, i })).filter((x) => !x.t?.hero);
    const reserve = (boardState.p2Reserve || []).map((t, i) => ({ t, i })).filter((x) => !x.t?.hero);
    const mainCount = (boardState.p2Main || []).filter((t) => t?.hero).length;
    const reserveCount = (boardState.p2Reserve || []).filter((t) => t?.hero).length;
    const slots = [
      ...(mainCount < 5 ? main.map((x) => ({ index: x.i, type: 'main' })) : []),
      ...(reserveCount < 2 ? reserve.map((x) => ({ index: x.i, type: 'reserve' })) : []),
    ];
    if (!slots.length) return null;
    const slot = pick(slots);
    return { hero: pick(availableHeroes), slotIndex: slot.index, slotType: slot.type };
  },
  makeMovementDecision: async (p2Board, p2ReserveBoard) => {
    const i = (p2Board || []).findIndex((t) => t && t.hero && !t._dead);
    if (i !== -1) return { sourceId: `p2:${i}`, destinationId: `p2:${i}` };
    const r = (p2ReserveBoard || []).findIndex((t) => t && t.hero && !t._dead);
    return r !== -1 ? { sourceId: `p2Reserve:${r}`, destinationId: `p2Reserve:${r}` } : { sourceId: 'p2:0', destinationId: 'p2:0' };
  },
  getThinkingDelay: () => 900,
};

// Search settings for levels 4-7 (see DEFAULT_SETTINGS in extraHardAI.js).
export const SEARCH_LEVELS = {
  cpu4: { rootKeep: 0, secondRoundWeight: 0, draftSimulate: true, timeLimitMs: 1500 },
  cpu5: { rootKeep: 0, secondRoundWeight: 0.5, lookRounds: 1, draftSimulate: true, timeLimitMs: 2000 },
  cpu6: { rootKeep: 6, replyKeep: 4, laterOwnKeep: 2, secondRoundWeight: 0.6, lookRounds: 3, timeLimitMs: 3000 },
  cpu7: { rootKeep: 8, replyKeep: 6, laterOwnKeep: 3, secondRoundWeight: 0.6, lookRounds: 5, timeLimitMs: 6000, draftHeroKeep: 12, draftSlotKeep: 4 },
  // cpu8: cpu7's battle play, drafting with the draft brain (src/ai/draftBrain.js)
  // (learned from Grand Battlefield games; used on every map). Beat cpu7
  // 73-29 over 102 complete Grand Battlefield games.
  cpu8: { rootKeep: 8, replyKeep: 6, laterOwnKeep: 3, secondRoundWeight: 0.6, lookRounds: 5, timeLimitMs: 6000, draftHeroKeep: 12, draftSlotKeep: 4, draftBrain: {} },
  // cpu9: cpu8 with draft judges for each map learned from ~10,000 games
  // each (draftMapJudgesFull.js). On The Throne it drafts the way cpu7
  // does, which did better there. Beat cpu8 324-176 over all five maps.
  cpu9: { rootKeep: 8, replyKeep: 6, laterOwnKeep: 3, secondRoundWeight: 0.6, lookRounds: 5, timeLimitMs: 6000, draftHeroKeep: 12, draftSlotKeep: 4, draftBrain: { judges: 'full', notOn: ['queen'] } },
  // cpu10: cpu9's battle play with the board drafter (boardDrafter.js),
  // which plays the opening rounds for every pick it could make. Beat cpu9
  // 974-356 over all five maps.
  cpu10: { rootKeep: 8, replyKeep: 6, laterOwnKeep: 3, secondRoundWeight: 0.6, lookRounds: 5, timeLimitMs: 6000, draftHeroKeep: 12, draftSlotKeep: 4, draftBrain: { judges: 'full', notOn: ['queen'] }, boardDraft: { timeLimitMs: 8000, bestAnswers: { suited: 14, again: 4, weight: 3 } } },
};

// How long the one brain (oneBrain.js) may think, in ms: a slow phone uses it,
// a fast one is done sooner. cpu11 has a brain for each map; it beat cpu10
// 365-120 over all five maps. `answer`: in the draft, its last few choices are
// also judged by the best pick the other side could make against them.
export const BRAIN_LEVELS = {
  cpu11: { draftMs: 10000, moveMs: 3000, answer: { weight: 0.5, top: 5 } },
};
// The same for the full-information brain (fullBrain.js), which also has a
// brain for each map. cpu12 beat cpu11 605-226 over all five maps. floren is
// the same brain thinking less: `light` limits how many drafts she looks at for
// a pick (looks) and how often she plays her best moves on (tries). Halfway
// between the two: won 62% against cpu11 and 38% against cpu12 over 992 games.
// seer looks at fewer drafts still: won 62% against cpu11 (234 games) and 41%
// against floren (260 games).
export const FULL_BRAIN_LEVELS = {
  seer: { draftMs: 5000, moveMs: 3000, light: { looks: 40, tries: 2 } },
  floren: { draftMs: 5000, moveMs: 3000, light: { looks: 150, tries: 2 } },
  cpu12: { draftMs: 5000, moveMs: 3000 },
};
const ONE_BRAIN = { ban: brainBan, pick: brainPick, move: brainMove };
const FULL_BRAIN = { ban: fullBrainBan, pick: fullBrainPick, move: fullBrainMove };
// A rival played by a brain. If its network can't load (no connection), the
// stand-in (the rival below) plays instead.
function createBrainRival({ draftMs, moveMs, answer, light }, brain, standIn) {
  const orStandIn = async (think, instead) => {
    try {
      const choice = await think();
      if (choice) return choice;
    } catch (error) {
      console.error('[brain] could not decide, the rival below steps in', error);
    }
    return instead();
  };
  return {
    makeBanDecision: (pool, boardState) => (pool?.length ? orStandIn(() => brain.ban(pool, boardState, 'p2', draftMs, answer || light), () => standIn.makeBanDecision(pool, boardState)) : null),
    makePickDecision: (pool, boardState, context) => orStandIn(() => brain.pick(pool, boardState, 'p2', draftMs, answer || light), () => standIn.makePickDecision(pool, boardState, context)),
    makeMovementDecision: (p2Main, p2Reserve, movement, p1Main = [], p1Reserve = [], context = {}) => orStandIn(async () => {
      const move = await brain.move({ p1Main, p1Reserve, p2Main, p2Reserve, ...context }, 'p2', movement.movementPhase, moveMs, light);
      return move.skip ? skipDecision({ p2Main, p2Reserve }, 'p2') : move;
    }, () => standIn.makeMovementDecision(p2Main, p2Reserve, movement, p1Main, p1Reserve, context)),
    getThinkingDelay: () => 300,
  };
}

const cpu11 = createBrainRival(BRAIN_LEVELS.cpu11, ONE_BRAIN, createComputer(SEARCH_LEVELS.cpu10));

export const COMPUTERS = [
  { id: 'cpu1', level: 1, name: 'Dimwick', title: 'The Sputtering Automaton', blurb: "Not sure which side it's on. Losing to it takes real effort.", ai: stillAI, variant: 'jade' },
  { id: 'super-easy', level: 2, name: 'Randor', title: 'The Wheel of Whims', blurb: "Makes every choice on a whim. Every so often, a lucky one.", ai: superEasyAI, variant: 'jade' },
  { id: 'easy', level: 3, name: 'Gearhart', title: 'The Rulebook Golem', blurb: "Knows the rules. Mostly. A good first real opponent.", ai: easyAI, variant: 'tide' },
  { id: 'cpu4', level: 4, name: 'Brassmind', title: 'The Counting Engine', blurb: "Getting the hang of this. Don't get cocky.", ai: createComputer(SEARCH_LEVELS.cpu4), variant: 'tide' },
  { id: 'cpu5', level: 5, name: 'Crankton', title: 'The Stubborn Contraption', blurb: "Knows a handful of good tricks and trusts them completely. Give him a problem they don't solve.", ai: createComputer(SEARCH_LEVELS.cpu5), variant: 'ember' },
  { id: 'cpu7', level: 6, name: 'Perplexa', title: 'The Puzzling Construct', blurb: "Crafty and hard to read. You'll wonder what just happened.", ai: createComputer(SEARCH_LEVELS.cpu7), variant: 'ember' },
  { id: 'cpu8', level: 7, name: 'Sapiento', title: 'The All-Seeing Engine', blurb: "Rarely makes a mistake. Bring your very best.", ai: createComputer(SEARCH_LEVELS.cpu8), variant: 'crimson' },
  { id: 'cpu9', level: 8, name: 'Mnemos', title: 'The Remembering Engine', blurb: "Remembers thousands of games, and drafts to beat yours.", ai: createComputer(SEARCH_LEVELS.cpu9), variant: 'crimson' },
  { id: 'cpu10', level: 9, name: 'Thomas', title: 'The Squire', blurb: "He trains under his master and learns quickly.", ai: createComputer(SEARCH_LEVELS.cpu10), variant: 'crimson' },
  { id: 'cpu11', level: 10, name: 'Sir Hokmash', title: 'The Wellspring of Wisdom', blurb: "Its wisdom runs deeper than any well. It has learned something from every game ever played.", ai: cpu11, variant: 'crimson' },
  { id: 'seer', level: 11, name: 'The Magi Karedin', title: 'The Reader of Prophecies', blurb: "The prophecies have already taught him who will win.", ai: createBrainRival(FULL_BRAIN_LEVELS.seer, FULL_BRAIN, cpu11), variant: 'crimson' },
  { id: 'floren', level: 12, name: 'Lady Floren', title: 'The Velvet Thorn', blurb: "Elegant, calculated cruelty.", ai: createBrainRival(FULL_BRAIN_LEVELS.floren, FULL_BRAIN, cpu11), variant: 'crimson' },
  { id: 'cpu12', level: 13, name: 'Prof. Lockte', title: 'The Lifelong Scholar', blurb: "He has been studying the ancient art of Brimstone Valley since his youth.", ai: createBrainRival(FULL_BRAIN_LEVELS.cpu12, FULL_BRAIN, cpu11), variant: 'crimson' },
];

// Perplexa as she played before Vaultmind joined her: the Tower still uses this,
// and games saved against her finish with it.
LEGACY_COMPUTERS.cpu6 = { ...COMPUTERS.find((c) => c.id === 'cpu7'), ai: createComputer(SEARCH_LEVELS.cpu6) };

export const computerById = (id) => COMPUTERS.find((c) => c.id === id) || (LEGACY_COMPUTERS[id] ? { ...LEGACY_COMPUTERS[id], id } : null);
export const computerLevel = (id) => computerById(id)?.level || null;
export { legalMoves };
