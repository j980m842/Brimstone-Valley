// Everything Trial by Fire says, in order. Edit the words here.
//   title  : small heading on the panel (optional)
//   text   : the instruction
//   focus  : on the hero card, which part to light up
//            (health, armor, speed, energy, spells, cost, passive)
//   at     : where the panel sits on screen: 'top' or 'bottom'
// {hero} is replaced with the hero's name.

export const TRIAL_NAME = 'Trial by Fire';
export const TRIAL_NOTE = 'Your first battle starts here';

// Draft: before the first pick.
export const DRAFT_INTRO = [
  { title: TRIAL_NAME, text: 'Draft a team of seven heroes, then send them to war. We’ll show you how it all works as you go.' },
  { title: 'The draft', text: 'You and your opponent take turns picking from these 16 heroes until each of you has seven. No bans this time.' },
];
export const DRAFT_PICK_PROMPT = { title: 'Your first pick', text: 'Pick a hero to send into battle: tap any hero below.' };

// The hero card, one part at a time.
export const CARD_STEPS = [
  { title: '{hero}', text: 'This is {hero}’s card. Everything a hero can do is on it.', at: 'bottom' },
  { title: 'Health', focus: 'health', at: 'bottom', text: 'Damage takes Health away. At 0 the hero falls.' },
  { title: 'Armor', focus: 'armor', at: 'bottom', text: 'Every Attack Power hit on this hero is reduced by its Armor. A few spells ignore Armor.' },
  { title: 'Speed', focus: 'speed', at: 'bottom', text: 'At the start of every round, this hero gains Energy equal to its Speed.' },
  { title: 'Energy', focus: 'energy', at: 'bottom', text: 'The Energy the hero has right now. Spells cost Energy, and whatever isn’t spent carries over to the next round.' },
  { title: 'Spells', focus: 'spells', at: 'bottom', text: 'Every hero has three spells: Front, Middle and Back. The row you place the hero in decides which one it casts.' },
  { title: 'Cost and casts', focus: 'cost', at: 'bottom', text: 'Each spell shows its Energy cost and how many casts it has. As soon as the hero has enough Energy, it casts on its own and the cost is spent. When that row’s casts run out, the hero spends its Energy on basic attacks instead.' },
  { title: 'Passive', focus: 'passive', at: 'bottom', onlyIfPassive: true, text: 'A passive is always on, wherever the hero stands.' },
  { title: 'That’s the card', at: 'bottom', text: 'You can read any hero’s card at any time: just hold the hero. Now let’s place {hero}.' },
];

// Placing the first hero.
export const PLACE_STEPS = [
  { title: 'Combat area', text: 'Five of your heroes fight in the 3×3 Combat area. The row nearest the enemy is your Front row, then Middle, then Back.' },
  { title: 'Reserve area', text: 'Two more wait in the Reserve area. They don’t gain Energy, can’t cast and can’t be hit. You can bring them in between rounds.' },
  { title: 'Then, battle', text: 'Once both sides have placed all seven heroes, the battle begins.' },
];
export const PLACE_PROMPT = { title: 'Place {hero}', text: 'Tap a glowing slot to place {hero}.' };
export const PLACE_PROMPT_NO_HERO = { title: 'Your first pick', text: 'Tap a hero, then a glowing slot.' };

// After the first hero is down.
export const DRAFT_AFTER = [
  { title: 'Nice', text: 'Now the draft plays out. You and your opponent take turns until each has seven. Tap a hero to pick it, or hold one to read its card first.' },
];

// Battle: before the first round.
export const BATTLE_INTRO = [
  { title: 'Rounds', text: 'The battle is fought in rounds. Nobody takes turns: once a round starts, it plays itself out.' },
  { title: 'Energy', text: 'Every round starts with Energy. Each hero in the Combat area gains Energy equal to its Speed. Reserve heroes gain none.' },
  { title: 'The Energy cascade', text: 'Then every hero with enough Energy for its row’s spell casts it: the hero with the most Energy first, then the next most, and so on down, across both sides.' },
  { title: 'Saving up', text: 'Casting spends Energy, and leftover Energy carries into the next round. A slow hero with a costly spell may need a few rounds to save up.' },
  { title: 'Ties', text: 'When heroes on both sides have the same Energy, the side holding the priority arrow goes first. Then the arrow passes to the other side.' },
  { title: 'Between rounds', text: 'Between rounds, each side gets two moves: shift heroes around, or bring one in from Reserve. A hero in a new row casts that row’s spell.' },
  { title: 'Winning', text: 'Knock out every hero in your opponent’s Combat area to win. Heroes in Reserve don’t count, so bring yours in before it’s too late.' },
];
export const BATTLE_GO_SWIPE = { title: 'To battle', text: 'Swipe left to play the battle one action at a time. You can switch to automatic play in the ⚙ menu. Swipe to begin!' };
export const BATTLE_GO_AUTO = { title: 'To battle', text: 'Swipe to begin!' };

// The first time it's your move between rounds.
export const MOVE_STEP_PHONE = { title: 'Your move', text: 'Tap one of your heroes, then any of your tiles to move it there or swap places. Bringing a Reserve hero in works the same way. Hold the bar to skip a move.' };
export const MOVE_STEP_DESKTOP = { title: 'Your move', text: 'Drag one of your heroes onto any of your tiles to move it there or swap places. Bringing a Reserve hero in works the same way. Hold the bar to skip a move.' };

export const fill = (s, hero) => String(s || '').replace(/\{hero\}/g, hero || 'your hero');
