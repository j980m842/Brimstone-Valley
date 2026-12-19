// Everything Trial by Fire says, in order. Edit the words here.
//   title  : small heading on the panel (optional)
//   text   : the instruction
//   focus  : on the hero card, which part to light up
//            (health, armor, speed, energy, spells, cost, passive)
//   anchor : what the bubble points at (CSS selector); without one, or when
//            it isn't on screen, the bubble sits at `at`
//   place  : 'above', 'below' or 'auto' (below if it fits) the anchor
//   ring   : false to skip the gold ring around the anchor
//   at     : where it sits with no anchor: 'top', 'bottom' or 'center'
//   scene  : a little battle played in the bubble (trialScenes.js), to SHOW
//            the rule. Can depend on the hero you picked.
//   cardHero : show this hero's card instead of the picked one (the scene
//            can light its spells one at a time)
//   marks  : labels drawn on the real board: 'rows', 'lanes', 'book', 'bookBoth',
//            'bookPath' (an arrow numbers both boards 1-9, then fades)
//            (book-order numbers) or 'speed' (each hero's +Energy)
// {hero} is replaced with the hero's name. Keep the words short: the scene
// and the board do the explaining.
import * as S from './trialScenes.js';

const POOL = ['.db-portrait-pool', '.db-hero-pool'];
const COMBAT_FRAME = '.db-team-mine .db-area-frame:not(.db-area-narrow)';
const RESERVE_FRAME = '.db-team-mine .db-area-narrow';
const MY_BOARD = '[data-guide="board-p1"]';
const MY_RESERVE = '[data-guide="board-p1-reserve"]';
const THEIR_BOARD = '[data-guide="board-p2"]';

export const TRIAL_NAME = 'Trial by Fire';
export const TRIAL_NOTE = 'Start here';

// Draft: before the first pick.
export const DRAFT_INTRO = [
  { title: TRIAL_NAME, at: 'center', text: 'Pick seven heroes. Each one goes straight onto your board, where it will fight. We’ll show you the rest as you go.' },
  { title: 'The draft', anchor: POOL, place: 'above', text: 'You and your opponent take turns picking from these 16 heroes until you each have seven.' },
];
export const DRAFT_PICK_PROMPT = { title: 'Your first pick', anchor: POOL, place: 'above', text: 'Tap any hero below to pick it.' };
export const DRAFT_WAIT_PROMPT = { title: 'Your opponent picks first', anchor: POOL, place: 'above', text: 'When it’s your turn, tap any hero below to pick it.' };

// The hero card, one part at a time.
export const CARD_STEPS = [
  { title: '{hero}', anchor: '.hc-name', place: 'below', ring: false, text: 'This is {hero}’s card. Everything it can do is on it.', at: 'bottom' },
  { title: 'Health', focus: 'health', anchor: '.hc-guide-on', place: 'below', ring: false, at: 'bottom', text: 'Damage takes Health away. At 0, the hero falls.', scene: S.HEALTH },
  { title: 'Armor', focus: 'armor', anchor: '.hc-guide-on', place: 'below', ring: false, at: 'bottom', text: 'Armor blocks that much of every Attack Power hit, unless the spell says it ignores Armor.', scene: S.ARMOR },
  { title: 'Speed', focus: 'speed', anchor: '.hc-guide-on', place: 'below', ring: false, at: 'bottom', text: 'Every round, each hero gains Energy equal to its Speed.', scene: S.SPEED },
  { title: 'Energy', focus: 'energy', anchor: '.hc-guide-on', place: 'below', ring: false, at: 'bottom', text: 'Spells cost Energy. What isn’t spent carries over.', scene: S.ENERGY },
  { title: 'Spells', focus: 'spells', cardHero: 'Warrior', anchor: '.hc-spells', place: 'above', ring: false, at: 'bottom', text: 'The row a hero stands in picks its spell. Watch Warrior:', scene: S.WARRIOR_ROWS },
  { title: 'Cost and casts', focus: 'cost', cardHero: 'Warrior', anchor: '.hc-spell-meta', place: 'above', ring: false, at: 'bottom', text: 'Each spell shows its Energy cost and its casts. Out of casts, the hero makes basic attacks instead.', scene: S.COST },
  { title: 'Passive', focus: 'passive', anchor: '.hc-guide-on', place: 'above', ring: false, at: 'bottom', onlyIfPassive: true, text: 'A passive is always on, wherever the hero stands.' },
  { title: 'That’s the card', at: 'bottom', text: 'Hold any hero to read its card. Now let’s place {hero}.' },
];

// Placing the first hero.
export const PLACE_STEPS = [
  { title: 'Combat area', anchor: COMBAT_FRAME, place: 'below', ring: false, marks: 'rows', text: 'Five heroes fight here, in three rows. The Front row is nearest the enemy.' },
  { title: 'Columns', anchor: COMBAT_FRAME, place: 'below', ring: false, marks: 'lanes', text: 'Each column lines up with the enemy column straight across. Some spells stay in their column.', scene: S.LANES },
  { title: 'Reserve area', anchor: RESERVE_FRAME, place: 'below', ring: false, text: 'Two more wait in Reserve. They don’t gain Energy, cast or get hit, and can come in between rounds.' },
  { title: 'Then, battle', at: 'center', text: 'Once both sides have placed all seven, the battle begins.' },
];
export const PLACE_PROMPT = { title: 'Place {hero}', anchor: COMBAT_FRAME, place: 'above', ring: false, text: 'Tap a glowing slot to place {hero}.' };
export const PLACE_PROMPT_NO_HERO = { title: 'Your first pick', anchor: POOL, place: 'above', text: 'Tap a hero, then a glowing slot.' };

// After the first hero is down.
export const DRAFT_AFTER = [
  { title: 'Nice', anchor: POOL, place: 'above', text: 'Now finish the draft. Tap a hero to pick it, or hold one to read its card.' },
];

// Battle: before the first round.
export const BATTLE_INTRO = [
  { title: 'Rounds', anchor: '.bp-portrait-round', place: 'below', at: 'center', text: 'The battle is fought in rounds. Once a round starts, it plays itself out.' },
  { title: 'Energy', anchor: MY_BOARD, place: 'above', ring: false, marks: 'speed', text: 'Each round starts with every hero in your Combat area gaining Energy equal to its Speed.' },
  { title: 'The Energy cascade', at: 'center', text: 'Then heroes cast one at a time, across both sides: most Energy first.', scene: S.CASCADE },
  { title: 'Book order', at: 'bottom', ring: false, marks: 'bookPath', text: 'Same Energy? Heroes go in book order: each side reads its own board like a book, from its own seat, Front row first.' },
  { title: 'Ties', anchor: '.bp-sign-slot', place: 'below', text: 'Same Energy and the same number on both sides? The priority arrow decides, then passes over.', scene: S.TIES },
  { title: 'Saving up', at: 'center', text: 'Leftover Energy carries into the next round, so a costly spell may take a few rounds.', scene: S.SAVING },
  { title: 'Between rounds', anchor: MY_RESERVE, place: 'above', text: 'Between rounds you get two moves: shift heroes around or bring one in from Reserve. After the moves, priority switches to the other side.', scene: S.MOVING },
  { title: 'Winning', anchor: THEIR_BOARD, place: 'below', text: 'Knock out every hero in their Combat area to win.', scene: S.WINNING },
];
export const BATTLE_GO_SWIPE = { title: 'To battle', at: 'center', text: 'Swipe left to play the battle one action at a time (automatic play is in the ⚙ menu). Swipe to begin!' };
export const BATTLE_GO_AUTO = { title: 'To battle', at: 'center', text: 'Swipe to begin!' };

// The first time it's your move between rounds.
export const MOVE_STEP_PHONE = { title: 'Your move', anchor: '.mv-skip-hold', place: 'above', text: 'Tap a hero, then a tile to move it there or swap. Reserve heroes come in the same way. Hold the bar to skip a move.' };
export const MOVE_STEP_DESKTOP = { title: 'Your move', anchor: '.mv-skip-hold', place: 'above', text: 'Drag a hero onto a tile to move it there or swap. Reserve heroes come in the same way. Hold the bar to skip a move.' };

export const fill = (s, hero) => String(s || '').replace(/\{hero\}/g, hero || 'your hero');
