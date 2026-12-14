// Everything First Blood (the guided first game, once called Trial by Fire) says, in order. Edit the words here.
//   title  : small heading on the panel (optional)
//   text   : the instruction
//   focus  : on the hero card, which part to light up
//            (health, armor, speed, energy, spells, cost, passive)
//   anchor : what the bubble points at (CSS selector); without one, or when
//            it isn't on screen, the bubble sits at `at`
//   place  : 'above', 'below' or 'auto' (below if it fits) the anchor
//   ring   : false to skip the gold ring around the anchor
//   at     : where it sits with no anchor: 'top', 'bottom' or 'center'
// {hero} is replaced with the hero's name.

const POOL = ['.db-portrait-pool', '.db-hero-pool'];
const COMBAT_FRAME = '.db-team-mine .db-area-frame:not(.db-area-narrow)';
const RESERVE_FRAME = '.db-team-mine .db-area-narrow';
const MY_BOARD = '[data-guide="board-p1"]';
const MY_RESERVE = '[data-guide="board-p1-reserve"]';
const THEIR_BOARD = '[data-guide="board-p2"]';

export const TRIAL_NAME = 'First Blood';
export const TRIAL_NOTE = 'Start here';

// Draft: before the first pick.
export const DRAFT_INTRO = [
  { title: TRIAL_NAME, at: 'center', text: 'Draft seven heroes straight into battle formation: each hero you pick goes onto your board, in the spot where it will fight. We’ll show you how it all works as you go.' },
  { title: 'The draft', anchor: POOL, place: 'above', text: 'You and your opponent take turns picking from these 16 heroes until each of you has seven. No bans this time.' },
];
export const DRAFT_PICK_PROMPT = { title: 'Your first pick', anchor: POOL, place: 'above', text: 'Pick your first hero: tap any hero below.' };
export const DRAFT_WAIT_PROMPT = { title: 'Your opponent picks first', anchor: POOL, place: 'above', text: 'When it’s your turn, tap any hero below to pick it.' };

// The hero card, one part at a time.
export const CARD_STEPS = [
  { title: '{hero}', anchor: '.hc-name', place: 'below', ring: false, text: 'This is {hero}’s card. Everything a hero can do is on it.', at: 'bottom' },
  { title: 'Health', focus: 'health', anchor: '.hc-guide-on', place: 'below', ring: false, at: 'bottom', text: 'Damage takes Health away. At 0 the hero falls.' },
  { title: 'Armor', focus: 'armor', anchor: '.hc-guide-on', place: 'below', ring: false, at: 'bottom', text: 'Every Attack Power hit on this hero is reduced by its Armor. A few spells ignore Armor.' },
  { title: 'Speed', focus: 'speed', anchor: '.hc-guide-on', place: 'below', ring: false, at: 'bottom', text: 'At the start of every round, all heroes gain Energy equal to their Speed.' },
  { title: 'Energy', focus: 'energy', anchor: '.hc-guide-on', place: 'below', ring: false, at: 'bottom', text: 'The Energy the hero has right now. Spells cost Energy, and whatever isn’t spent carries over to the next round.' },
  { title: 'Spells', focus: 'spells', anchor: '.hc-spells', place: 'above', ring: false, at: 'bottom', text: 'Every hero has three spells: Front, Middle and Back. The row you place the hero in decides which one it casts.' },
  { title: 'Cost and casts', focus: 'cost', anchor: '.hc-spell-meta', place: 'above', ring: false, at: 'bottom', text: 'Each spell shows its Energy cost and how many casts it has. A hero with enough Energy casts on its own once its turn comes up in the round\u2019s Energy cascade (more on that before the battle), and the cost is spent. When that row’s casts run out, the hero spends its Energy on basic attacks instead.' },
  { title: 'Passive', focus: 'passive', anchor: '.hc-guide-on', place: 'above', ring: false, at: 'bottom', onlyIfPassive: true, text: 'A passive is always on, wherever the hero stands.' },
  { title: 'That’s the card', at: 'bottom', text: 'You can read any hero’s card at any time: just hold the hero. Now let’s place {hero}.' },
];

// Placing the first hero.
export const PLACE_STEPS = [
  { title: 'Combat area', anchor: COMBAT_FRAME, place: 'below', ring: false, text: 'Five of your heroes fight in the 3×3 Combat area. The row nearest the enemy is your Front row, then Middle, then Back.' },
  { title: 'Lanes', anchor: COMBAT_FRAME, place: 'below', ring: false, text: 'Each column is a lane, lined up with the enemy lane straight across. Some spells stay in their lane: a projectile flies straight across and hits the first enemy in its path. So the column you choose decides who a hero can hit, and who can hit it.' },
  { title: 'Reserve area', anchor: RESERVE_FRAME, place: 'below', ring: false, text: 'Two more wait in the Reserve area. They don’t gain Energy, can’t cast and can’t be hit. You can bring them in between rounds.' },
  { title: 'Then, battle', at: 'center', text: 'Once both sides have placed all seven heroes, the battle begins.' },
];
export const PLACE_PROMPT = { title: 'Place {hero}', anchor: COMBAT_FRAME, place: 'above', ring: false, text: 'Tap a glowing slot to place {hero}.' };
export const PLACE_PROMPT_NO_HERO = { title: 'Your first pick', anchor: POOL, place: 'above', text: 'Tap a hero, then a glowing slot.' };

// After the first hero is down.
export const DRAFT_AFTER = [
  { title: 'Nice', anchor: POOL, place: 'above', text: 'Now the draft plays out. You and your opponent take turns until each has seven. Tap a hero to pick it, or hold one to read its card first.' },
];

// Battle: before the first round.
export const BATTLE_INTRO = [
  { title: 'Rounds', anchor: '.bp-portrait-round', place: 'below', at: 'center', text: 'The battle is fought in rounds. Nobody takes turns: once a round starts, it plays itself out.' },
  { title: 'Energy', anchor: MY_BOARD, place: 'above', text: 'Every round starts with Energy. Each hero in the Combat area gains Energy equal to its Speed. Reserve heroes gain none.' },
  { title: 'The Energy cascade', anchor: '.bp-portrait-middle', place: 'below', ring: false, at: 'center', text: 'Then heroes cast one at a time, in Energy order across both sides: the hero with the most Energy casts first, then the next most, and so on down. A hero casts only when the cascade reaches it.' },
  { title: 'Same Energy: book order', anchor: MY_BOARD, place: 'above', text: 'Heroes with the same Energy go in book order: Front row first, then Middle, then Back, reading each row left to right. Each side reads its own board from its own seat.', textDesktop: 'Heroes with the same Energy go in book order: Front row first, then Middle, then Back, reading each row from the top down. Each side reads its own board from its own seat.' },
  { title: 'Ties', anchor: '.bp-sign-slot', place: 'below', text: 'If heroes on both sides have the same Energy and the same spot in book order, the side holding the priority arrow goes first. Then the arrow passes to the other side.' },
  { title: 'Placing for the cascade', anchor: MY_BOARD, place: 'above', text: 'So a hero’s spot sets more than its spell: it also decides who goes first on a tie. If two of your heroes will often have the same Energy, put the one that should act first earlier in book order.' },
  { title: 'Saving up', anchor: MY_BOARD, place: 'above', text: 'Casting spends Energy, and leftover Energy carries into the next round. A slow hero with a costly spell may need a few rounds to save up.' },
  { title: 'Between rounds', anchor: MY_RESERVE, place: 'above', text: 'Between rounds, each side gets two moves: shift heroes around, or bring one in from Reserve. A hero in a new row casts that row’s spell.' },
  { title: 'Winning', anchor: THEIR_BOARD, place: 'below', text: 'Knock out every hero in your opponent’s Combat area to win. Heroes in Reserve don’t count, so bring yours in before it’s too late.' },
];
export const BATTLE_GO_SWIPE = { title: 'To battle', at: 'center', text: 'Swipe left to play the battle one action at a time. You can switch to automatic play in the ⚙ menu. Swipe to begin!' };
export const BATTLE_GO_AUTO = { title: 'To battle', at: 'center', text: 'Swipe to begin!' };

// The first time it's your move between rounds.
export const MOVE_STEP_PHONE = { title: 'Your move', anchor: '.mv-skip-hold', place: 'above', text: 'Tap one of your heroes, then any of your tiles to move it there or swap places. Bringing a Reserve hero in works the same way. Hold the bar to skip a move.' };
export const MOVE_STEP_DESKTOP = { title: 'Your move', anchor: '.mv-skip-hold', place: 'above', text: 'Drag one of your heroes onto any of your tiles to move it there or swap places. Bringing a Reserve hero in works the same way. Hold the bar to skip a move.' };

export const fill = (s, hero) => String(s || '').replace(/\{hero\}/g, hero || 'your hero');
