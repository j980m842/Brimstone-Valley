// Trial by Ice (alpha): the new first experience. Two fights, each explaining
// only what that fight needs:
//   story -> 3v2 (they have a tank) -> story -> 4v4 Skirmish draft -> story
// The 3v2 teaches Health, Armor, rows, columns and moving. Speed, Energy and
// who casts first wait for the 4v4. Ties are never taught up front: the first
// one that happens in a game is explained then (tieLesson.js).
// Edit the stages, heroes and words here. The story screens are placeholders
// for the real narrative, which will be written by hand.
//
// Guide steps use the same fields as Trial by Fire (see trialScript.js):
// title, text, anchor, place, ring, at, scene, marks, focus, cardHero.
import * as I from './iceScenes.js';
import { CARD_STEPS, BATTLE_INTRO, MOVE_STEP_PHONE, MOVE_STEP_DESKTOP } from './trialScript.js';

// Trial by Fire's hero-card lesson, split over the two fights.
const cardStep = (title, changes = {}) => ({ ...CARD_STEPS.find((st) => st.title === title), ...changes });
const FIRST_CARD = [
  cardStep('{hero}'),
  cardStep('Health', { scene: I.TWO_HEALTH }),
  cardStep('Armor', { text: 'Armor blocks that much of every hit. Paladin, their tank, has 4.', cardHero: 'Paladin', scene: I.TWO_ARMOR }),
  cardStep('Spells', { text: 'The row a hero stands in picks its spell. Watch Archer:', cardHero: 'Archer', scene: I.TWO_ROWS }),
  cardStep('That’s the card'),
];
const SECOND_CARD = [cardStep('Speed'), cardStep('Energy'), cardStep('Cost and casts')];

export const ICE_NAME = 'Trial by Ice';
export const ICE_TAG = 'alpha';

// The 8 heroes the 4v4 is drafted from.
export const ICE_HEROES = ['Warrior', 'Drunkard', 'Archer', 'Ice Mage', 'Paladin', 'Thief', 'Lancer', 'Angel'];

const POOL = ['.db-portrait-pool', '.db-hero-pool'];
const COMBAT_FRAME = '.db-team-mine .db-area-frame:not(.db-area-narrow)';
const THEIR_BOARD = '[data-guide="board-p2"]';

const STORY = 'Narrative about your story…';

// Board tiles are numbered from each side's own seat in book order:
// 1-3 Front row, 4-6 Middle, 7-9 Back (5 is the center).
export const ICE_STAGES = [
  { id: 'story1', kind: 'story', text: STORY },

  // ---- Fight 1: three against two, and they have a tank ----
  {
    id: 'fight1', kind: 'fight', title: 'First fight', blurb: '3 against 2',
    mine: ['Warrior', 'Archer', 'Ice Mage'],
    enemy: [['Paladin', 2], ['Thief', 8]],
    draft: {
      intro: [],
      pick: { title: 'Your team', anchor: POOL, place: 'above', text: 'These three fight for you. Tap one to read its card.' },
      card: FIRST_CARD,
      place: [
        { title: 'Rows', anchor: COMBAT_FRAME, place: 'below', ring: false, marks: 'rows', text: 'Three rows. The Front row is nearest the enemy.' },
        { title: 'Columns', anchor: COMBAT_FRAME, place: 'below', ring: false, marks: 'lanes', text: 'Each column faces the enemy column straight across. Some spells stay in their column.', scene: I.TWO_LANES },
      ],
      after: [
        { title: 'Two more', anchor: POOL, place: 'above', text: 'Now place the other two. Hold a hero to read its card.' },
      ],
    },
    battle: [
      { title: 'Rounds', anchor: '.bp-portrait-round', place: 'below', at: 'center', text: 'The fight is played in rounds. Once a round starts, it plays itself out.' },
      { title: 'Winning', anchor: THEIR_BOARD, place: 'below', text: 'Knock out every enemy hero to win.', scene: I.TWO_WINNING },
    ],
    moveStep: {
      phone: { title: 'Two moves', anchor: '.mv-skip-hold', place: 'above', text: 'Between rounds you get two moves. Tap a hero, then a tile to move or swap. Hold the bar to skip.', scene: I.TWO_MOVING },
      desktop: { title: 'Two moves', anchor: '.mv-skip-hold', place: 'above', text: 'Between rounds you get two moves. Drag a hero onto a tile to move or swap. Hold the bar to skip.', scene: I.TWO_MOVING },
    },
  },

  { id: 'story2', kind: 'story', text: STORY },

  // ---- Fight 2: a real 4v4 Skirmish, drafted from all 8 ----
  {
    id: 'skirmish', kind: 'skirmish', title: 'Skirmish', blurb: '4 against 4',
    pool: ICE_HEROES,
    draft: {
      intro: [
        { title: 'The draft', anchor: POOL, place: 'above', text: 'Now a real game. Take turns picking from these 8 heroes: 4 each.' },
        { title: 'Watch them', anchor: THEIR_BOARD, place: 'below', text: 'Every pick goes straight onto the board, so you see their team as it grows. Answer it.' },
      ],
      pick: { title: 'Your pick', anchor: POOL, place: 'above', text: 'Tap a hero to pick it.' },
      card: SECOND_CARD,
      place: [],
      after: [],
    },
    battle: [{ ...BATTLE_INTRO.find((st) => st.title === 'The Energy cascade'), text: 'Heroes cast one at a time, across both sides: most Energy first.' }],
    moveStep: false,
    ties: true,
  },

  { id: 'story3', kind: 'story', text: STORY, last: true },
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
  return { intro: st.battle || [], move, ties: !!st.ties };
}

// Progress (this device): the stage reached, and whether it's been finished.
const KEY = 'bv-ice-stage';
const DONE_KEY = 'bv-ice-done';
export function getIceStage() {
  try { const id = localStorage.getItem(KEY); return iceStage(id) ? id : ICE_STAGES[0].id; } catch (e) { return ICE_STAGES[0].id; }
}
export function setIceStage(id) {
  try { localStorage.setItem(KEY, id); } catch (e) { /* ignore */ }
}
export function markIceDone() {
  try { localStorage.setItem(DONE_KEY, '1'); localStorage.removeItem(KEY); } catch (e) { /* ignore */ }
}
export function isIceDone() {
  try { return localStorage.getItem(DONE_KEY) === '1'; } catch (e) { return false; }
}
