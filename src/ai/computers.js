/**
 * The computer opponents (rivals), weakest to strongest.
 *
 * `id` is what saved games store, so it never changes; the older levels keep
 * their old ids ('super-easy', 'easy', 'medium').
 * Names, titles and lines are placeholders to be finished.
 */

import * as superEasyAI from './superEasyAI.js';
import * as easyAI from './easyAI.js';
import * as mediumAI from './mediumAI.js';
import { createComputer } from './extraHardAI.js';
import { legalMoves } from './extraHardAI.js';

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
  // Mnemos: Sapiento's battle play, drafting with the draft brain (src/ai/draftBrain.js)
  // (learned from Grand Battlefield games; used on every map). Beat Sapiento
  // 73-29 over 102 complete Grand Battlefield games.
  cpu8: { rootKeep: 8, replyKeep: 6, laterOwnKeep: 3, secondRoundWeight: 0.6, lookRounds: 5, timeLimitMs: 6000, draftHeroKeep: 12, draftSlotKeep: 4, draftBrain: {} },
  // Hokmash: Mnemos with draft judges for each map learned from ~10,000 games
  // each (draftMapJudgesFull.js). On The Throne it drafts the way Sapiento
  // does, which did better there. Beat Mnemos 324-176 over all five maps.
  cpu9: { rootKeep: 8, replyKeep: 6, laterOwnKeep: 3, secondRoundWeight: 0.6, lookRounds: 5, timeLimitMs: 6000, draftHeroKeep: 12, draftSlotKeep: 4, draftBrain: { judges: 'full', notOn: ['queen'] } },
  // The Magi: Hokmash's battle play with the board drafter (boardDrafter.js),
  // which plays the opening rounds for every pick it could make. Beat Hokmash
  // 974-356 over all five maps.
  cpu10: { rootKeep: 8, replyKeep: 6, laterOwnKeep: 3, secondRoundWeight: 0.6, lookRounds: 5, timeLimitMs: 6000, draftHeroKeep: 12, draftSlotKeep: 4, draftBrain: { judges: 'full', notOn: ['queen'] }, boardDraft: { timeLimitMs: 5000 } },
};

export const COMPUTERS = [
  { id: 'cpu1', level: 1, name: 'Dimwick', title: 'The Sputtering Automaton', blurb: "Not sure which side it's on. Losing to it takes real effort.", ai: stillAI, variant: 'jade' },
  { id: 'super-easy', level: 2, name: 'Randor', title: 'The Wheel of Whims', blurb: "Makes every choice on a whim. Every so often, a lucky one.", ai: superEasyAI, variant: 'jade' },
  { id: 'easy', level: 3, name: 'Gearhart', title: 'The Rulebook Golem', blurb: "Knows the rules. Mostly. A good first real opponent.", ai: easyAI, variant: 'tide' },
  { id: 'cpu4', level: 4, name: 'Brassmind', title: 'The Counting Engine', blurb: "Getting the hang of this. Don't get cocky.", ai: createComputer(SEARCH_LEVELS.cpu4), variant: 'tide' },
  { id: 'cpu5', level: 5, name: 'Perplexa', title: 'The Puzzling Construct', blurb: "Crafty and hard to read. You'll wonder what just happened.", ai: createComputer(SEARCH_LEVELS.cpu5), variant: 'ember' },
  { id: 'cpu6', level: 6, name: 'Vaultmind', title: 'The Grand Artificer', blurb: "A match for the best players in the valley.", ai: createComputer(SEARCH_LEVELS.cpu6), variant: 'ember' },
  { id: 'cpu7', level: 7, name: 'Sapiento', title: 'The All-Seeing Engine', blurb: "Rarely makes a mistake. Bring your very best.", ai: createComputer(SEARCH_LEVELS.cpu7), variant: 'crimson' },
  { id: 'cpu8', level: 8, name: 'Mnemos', title: 'The Remembering Engine', blurb: "Remembers thousands of games, and drafts to beat yours.", ai: createComputer(SEARCH_LEVELS.cpu8), variant: 'crimson' },
  { id: 'cpu9', level: 9, name: 'Hokmash', title: 'The Wellspring of Wisdom', blurb: "Its wisdom runs deeper than any well. It has learned something from every game ever played.", ai: createComputer(SEARCH_LEVELS.cpu9), variant: 'crimson' },
  { id: 'cpu10', level: 10, name: 'The Magi', title: 'The Reader of Prophecies', blurb: "The prophecies have already taught him who will win.", ai: createComputer(SEARCH_LEVELS.cpu10), variant: 'crimson' },
];

export const computerById = (id) => COMPUTERS.find((c) => c.id === id) || (LEGACY_COMPUTERS[id] ? { id, ...LEGACY_COMPUTERS[id] } : null);
export const computerLevel = (id) => computerById(id)?.level || null;
export { legalMoves };
