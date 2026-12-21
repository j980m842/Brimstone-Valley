// Trial by Ice (alpha): the new first experience. It starts with one hero and
// builds up, fight by fight, to a full 4v4 Skirmish draft:
//   story -> 1v1 -> story -> 3v2 (they have a tank) -> story -> 4v4 Skirmish -> story
// Edit the stages, heroes and words here. The story screens are placeholders
// for the real narrative, which will be written by hand.
//
// Guide steps use the same fields as Trial by Fire (see trialScript.js):
// title, text, anchor, place, ring, at, scene, marks, focus, cardHero.
import * as I from './iceScenes.js';
import { CARD_STEPS, MOVE_STEP_PHONE, MOVE_STEP_DESKTOP } from './trialScript.js';

// Trial by Fire's hero-card lesson, with every scene redone as Warrior
// against Drunkard: the one fight you are about to play.
const ONE_CARD_SCENES = {
  Health: I.ONE_HEALTH, Armor: I.ONE_ARMOR, Speed: I.ONE_SPEED, Energy: I.ONE_ENERGY,
  Spells: I.ONE_ROWS, 'Cost and casts': I.ONE_COST,
};
const ICE_CARD_STEPS = CARD_STEPS.map((st) => (ONE_CARD_SCENES[st.title] ? { ...st, scene: ONE_CARD_SCENES[st.title] } : st));

export const ICE_NAME = 'Trial by Ice';
export const ICE_TAG = 'alpha';

// The 8 heroes Trial by Ice is built from: the 6 met in the first two fights,
// plus 2 more for the Skirmish draft.
export const ICE_HEROES = ['Warrior', 'Drunkard', 'Archer', 'Ice Mage', 'Paladin', 'Thief', 'Lancer', 'Angel'];

const POOL = ['.db-portrait-pool', '.db-hero-pool'];
const COMBAT_FRAME = '.db-team-mine .db-area-frame:not(.db-area-narrow)';
const MY_BOARD = '[data-guide="board-p1"]';
const THEIR_BOARD = '[data-guide="board-p2"]';

const STORY = 'Narrative about your story…';

// Board tiles are numbered from each side's own seat in book order:
// 1-3 Front row, 4-6 Middle, 7-9 Back (5 is the center).
export const ICE_STAGES = [
  { id: 'story1', kind: 'story', text: STORY },

  // ---- Fight 1: one hero each ----
  {
    id: 'fight1', kind: 'fight', title: 'First fight', blurb: '1 against 1',
    mine: ['Warrior'],
    enemy: [['Drunkard', 2]],
    draft: {
      intro: [],
      pick: { title: 'Your first hero', anchor: POOL, place: 'above', text: 'Tap Warrior to read its card.' },
      card: ICE_CARD_STEPS,
      place: [
        { title: 'Rows', anchor: COMBAT_FRAME, place: 'below', ring: false, marks: 'rows', text: 'Three rows. The row {hero} stands in picks the spell it casts.' },
      ],
      after: [],
    },
    battle: [
      { title: 'Rounds', anchor: '.bp-portrait-round', place: 'below', at: 'center', text: 'The fight is played in rounds. Once a round starts, it plays itself out.' },
      { title: 'Energy', anchor: MY_BOARD, place: 'above', ring: false, marks: 'speed', text: 'Each round, every hero gains Energy equal to its Speed.' },
      { title: 'Casting', at: 'center', text: 'Most Energy casts first.', scene: I.ONE_CASCADE },
      { title: 'Saving up', at: 'center', text: 'Energy not spent carries into the next round.', scene: I.ONE_SAVING },
      { title: 'Winning', anchor: THEIR_BOARD, place: 'below', text: 'Knock out every enemy hero to win.', scene: I.ONE_WINNING },
    ],
    moveStep: {
      phone: { title: 'Your move', anchor: '.mv-skip-hold', place: 'above', text: 'Between rounds you can move. Tap {hero}, then a tile. Hold the bar to skip.' },
      desktop: { title: 'Your move', anchor: '.mv-skip-hold', place: 'above', text: 'Between rounds you can move. Drag {hero} onto a tile. Hold the bar to skip.' },
    },
  },

  { id: 'story2', kind: 'story', text: STORY },

  // ---- Fight 2: three against two, and they have a tank ----
  {
    id: 'fight2', kind: 'fight', title: 'Outnumbered', blurb: '3 against 2',
    mine: ['Warrior', 'Archer', 'Ice Mage'],
    keep: ['Warrior'], // stays where it stood in fight 1; no redraft
    enemy: [['Paladin', 2], ['Thief', 8]],
    draft: {
      intro: [
        { title: 'Three heroes', anchor: POOL, place: 'above', text: 'Warrior stays where you placed it. Archer and Ice Mage join it. Hold any hero to read its card.' },
        { title: 'Their tank', anchor: THEIR_BOARD, place: 'below', text: 'Paladin has 4 Armor: every Attack Power hit loses 4.', scene: I.TWO_ARMOR },
        { title: 'Columns', anchor: COMBAT_FRAME, place: 'below', ring: false, marks: 'lanes', text: 'Each column faces the enemy column straight across. Some spells stay in their column.', scene: I.TWO_LANES },
      ],
      pick: { title: 'Place your team', anchor: POOL, place: 'above', text: 'Tap a hero, then a glowing slot.' },
      card: [],
      place: [],
      after: [],
    },
    battle: [
      { title: 'Book order', at: 'bottom', ring: false, marks: 'bookPath', text: 'Same Energy? Each side goes in book order: Front row first, from its own seat.' },
      { title: 'Ties', anchor: '.bp-sign-slot', place: 'below', text: 'Same Energy and the same number on both sides? The priority arrow decides, then passes over.', scene: I.TWO_TIES },
      { title: 'Between rounds', at: 'center', text: 'Between rounds you can move your heroes. A new row means a new spell.', scene: I.TWO_MOVING },
    ],
    moveStep: {
      phone: { title: 'Two moves', anchor: '.mv-skip-hold', place: 'above', text: 'Between rounds you get two moves. Tap a hero, then a tile to move or swap. Hold the bar to skip.' },
      desktop: { title: 'Two moves', anchor: '.mv-skip-hold', place: 'above', text: 'Between rounds you get two moves. Drag a hero onto a tile to move or swap. Hold the bar to skip.' },
    },
  },

  { id: 'story3', kind: 'story', text: STORY },

  // ---- Fight 3: a real 4v4 Skirmish, drafted from all 8 ----
  {
    id: 'skirmish', kind: 'skirmish', title: 'Skirmish', blurb: '4 against 4, full draft',
    pool: ICE_HEROES,
    draft: {
      intro: [
        { title: 'The draft', anchor: POOL, place: 'above', text: 'Now a real game. Take turns picking from these 8 heroes: 4 each.' },
        { title: 'Watch them', anchor: THEIR_BOARD, place: 'below', text: 'Every pick goes straight onto the board, so you see their team as it grows. Answer it.' },
      ],
      pick: { title: 'Your pick', anchor: POOL, place: 'above', text: 'Tap a hero, then a glowing slot.' },
      card: [],
      place: [],
      after: [],
    },
    battle: [],
    moveStep: false,
  },

  { id: 'story4', kind: 'story', text: STORY, last: true },
];

export const iceStage = (id) => ICE_STAGES.find((s) => s.id === id) || null;

// The draft board's guide lists for a stage (DraftBoard reads gameState.ice.stage).
export function iceDraftScript(stageId) {
  const st = iceStage(stageId);
  if (!st || !st.draft) return null;
  return st.draft;
}

// The battle's guide for a stage (BattlePhase `guide` prop).
export function iceBattleGuide(stageId, phone) {
  const st = iceStage(stageId);
  if (!st) return null;
 const move = st.moveStep === false ? false : st.moveStep ? (phone ? st.moveStep.phone : st.moveStep.desktop) : (phone ? MOVE_STEP_PHONE : MOVE_STEP_DESKTOP);
  return { intro: st.battle || [], move, hero: st.mine ? st.mine[0] : null };
}

// Progress (this device): the stage reached, and whether it's been finished.
const KEY = 'bv-ice-stage';
const DONE_KEY = 'bv-ice-done';
const KEPT_KEY = 'bv-ice-kept';
// Where your heroes stood when the last fight's battle began ({ name: index }).
export function getIceKept() {
  try { return JSON.parse(localStorage.getItem(KEPT_KEY) || '{}') || {}; } catch (e) { return {}; }
}
export function setIceKept(spots) {
  try { localStorage.setItem(KEPT_KEY, JSON.stringify(spots || {})); } catch (e) { /* ignore */ }
}
export function getIceStage() {
  try { const id = localStorage.getItem(KEY); return iceStage(id) ? id : ICE_STAGES[0].id; } catch (e) { return ICE_STAGES[0].id; }
}
export function setIceStage(id) {
  try { localStorage.setItem(KEY, id); } catch (e) { /* ignore */ }
}
export function markIceDone() {
  try { localStorage.setItem(DONE_KEY, '1'); localStorage.removeItem(KEY); localStorage.removeItem(KEPT_KEY); } catch (e) { /* ignore */ }
}
export function isIceDone() {
  try { return localStorage.getItem(DONE_KEY) === '1'; } catch (e) { return false; }
}
