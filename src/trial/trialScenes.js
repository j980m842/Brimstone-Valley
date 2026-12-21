// The little battles Trial by Fire plays inside its bubbles (TrialScene.jsx
// explains the format). Rows: 0 Front, 1 Middle, 2 Back. Lanes 0-2.
// A scene can be a function of the hero you just picked.
import { HEROES } from '../heroes.js';
import { SPELLS } from '../spells.js';

const spellOf = (hero, slot) => {
  const s = hero && hero.spells && hero.spells[slot];
  const sp = s && SPELLS[s.id];
  return { name: (sp && sp.name) || 'its spell', cost: Number(s && s.cost) || 0, casts: Number(s && s.casts) || 0 };
};
const heroNamed = (name) => HEROES.find(h => h && h.name === name);

// Every scene uses the SAME two teams in the same spots, so the bubbles
// teach that you set a board once and those heroes fight the whole game.
// Heroes that don't matter to a scene fade back (`focus` lists the ones
// that do). Numbers are the real ones from heroes.js and spells.js.
//
//   Their board          front: Paladin(0) Thief(1) Ice Mage(2)
//                        middle: Drunkard(1)   back: Blacksmith(2)
//   Your board           front: Warrior(0)
//                        middle: Axeman(0) Archer(1) Prisoner(2)   back: Sorceress(1)
const CAST = {
  w: { side: 'me', row: 0, lane: 0, name: 'Warrior' },
  pr: { side: 'me', row: 1, lane: 2, name: 'Prisoner' },
  ax: { side: 'me', row: 1, lane: 0, name: 'Axeman' },
  ar: { side: 'me', row: 1, lane: 1, name: 'Archer' },
  so: { side: 'me', row: 2, lane: 1, name: 'Sorceress' },
  pa: { side: 'them', row: 0, lane: 0, name: 'Paladin' },
  th: { side: 'them', row: 0, lane: 1, name: 'Thief' },
  im: { side: 'them', row: 0, lane: 2, name: 'Ice Mage' },
  dr: { side: 'them', row: 1, lane: 1, name: 'Drunkard' },
  bs: { side: 'them', row: 2, lane: 2, name: 'Blacksmith' },
};
const MINE = ['w', 'pr', 'ax', 'ar', 'so'];
const THEIRS = ['pa', 'th', 'im', 'dr', 'bs'];
// The whole cast with real Health/Armor/Speed, Energy 0, plus any changes.
const board = (changes = {}) => {
  const out = {};
  Object.entries(CAST).forEach(([k, c]) => {
    const h = heroNamed(c.name) || {};
    out[k] = { ...c, hp: h.health, armor: h.armor, speed: h.speed, en: 0, ...(changes[k] || {}) };
  });
  return out;
};
const stat = (k, field) => { const h = heroNamed(CAST[k].name) || {}; return h[field]; };

// Archer's middle-row Arrow: 5 Attack Power at the most Health (Drunkard, 10, no Armor).
export const HEALTH = {
  show: ['hp'], focus: ['ar', 'dr'],
  heroes: board(),
  steps: [
    { ms: 900, say: 'Drunkard has 10 Health.' },
    { ms: 1500, shot: { from: 'ar', to: 'dr', power: 5 }, float: [{ at: 'dr', text: '−5', kind: 'dmg' }], set: { dr: { hp: 5 } }, say: 'A hit for 5: 10 → 5' },
    { ms: 1900, shot: { from: 'ar', to: 'dr', power: 5 }, float: [{ at: 'dr', text: '−5', kind: 'dmg' }], set: { dr: { hp: 0, fallen: true } }, say: '0 Health: Drunkard falls.' },
  ],
};

// Axeman's Axe Throw (5, a projectile down its column) meets Paladin's 4
// Armor; then Prisoner's Usurp (6 at the most Armor, ignores Armor).
export const ARMOR = {
  show: ['hp', 'armor'], focus: ['ax', 'pr', 'pa'],
  heroes: board(),
  steps: [
    { ms: 1000, say: 'Paladin has 4 Armor (grey).' },
    { ms: 2000, shot: { from: 'ax', to: 'pa', power: 5 }, float: [{ at: 'pa', text: '−1', kind: 'dmg' }], set: { pa: { hp: 7 } }, say: 'A 5 Attack Power hit: Armor blocks 4, so 1 gets through.' },
    { ms: 2000, shot: { from: 'pr', to: 'pa', power: 6 }, float: [{ at: 'pa', text: '−6', kind: 'dmg' }], set: { pa: { hp: 1 } }, say: 'A spell that ignores Armor: all 6 get through.' },
  ],
};

// Your whole team gains its Speed in Energy every round.
export const SPEED = (() => {
  const gain = (round) => {
    const set = {}; const float = [];
    MINE.forEach((k) => { const sp = stat(k, 'speed'); set[k] = { en: sp * round }; float.push({ at: k, text: `+${sp}`, kind: 'en' }); });
    return { set, float };
  };
  return {
    show: ['speed', 'en'], focus: MINE,
    heroes: board(),
    steps: [
      { ms: 800, pop: MINE.reduce((o, k) => ({ ...o, [k]: ['speed'] }), {}), say: 'Round 1 starts.' },
      { ms: 1700, ...gain(1), say: 'Each hero gains its Speed (blue) in Energy (yellow).' },
      { ms: 700, say: 'Round 2 starts.' },
      { ms: 1700, ...gain(2), say: 'Again, every round.' },
    ],
  };
})();

// Warrior saving up for its Front spell (Slash) and casting it.
export const ENERGY = () => {
  const h = heroNamed('Warrior');
  const speed = h.speed;
  const sp = spellOf(h, 'front');
  const cost = Math.max(1, sp.cost || 2);
  const steps = [{ ms: 1100, say: `Warrior’s ${sp.name} costs ${cost} Energy.` }];
  let en = 0; let round = 1;
  while (en < cost && round < 6) {
    en += speed;
    steps.push({ ms: 1300, float: [{ at: 'w', text: `+${speed}`, kind: 'en' }], set: { w: { en } }, say: `Round ${round}: +${speed} Energy (its Speed).${en < cost ? ' Not enough yet.' : ''}` });
    round++;
  }
  en -= cost;
  steps.push({ ms: 1700, shot: { from: 'w', to: 'dr' }, set: { w: { en } }, say: `Casts ${sp.name}: −${cost}, ${en} left.` });
  steps.push({ ms: 1700, float: [{ at: 'w', text: `+${speed}`, kind: 'en' }], set: { w: { en: en + speed } }, say: `Leftover Energy carries over: ${en} + ${speed} = ${en + speed}.` });
  return { show: ['en'], focus: ['w', 'dr'], heroes: board(), steps };
};

// (Kept for older scripts: your hero in each row.)
export const SPELLS_ROWS = (hero) => {
  const name = (hero && hero.name) || 'Ice Mage';
  const h = hero || heroNamed(name);
  return {
    rowLabels: true,
    heroes: { a: { side: 'me', row: 0, lane: 1, name } },
    steps: [
      { ms: 1600, glow: ['a'], set: { a: { row: 0 } }, say: `In the Front row it casts ${spellOf(h, 'front').name}.` },
      { ms: 1600, glow: ['a'], set: { a: { row: 1 } }, say: `In the Middle row: ${spellOf(h, 'middle').name}.` },
      { ms: 1600, glow: ['a'], set: { a: { row: 2 } }, say: `In the Back row: ${spellOf(h, 'back').name}.` },
    ],
  };
};

// Warrior in each row, against their usual board. The card lights the row's
// spell, the row lights up, Warrior moves there and the spell picks its own
// target by the real rules: Slash = most Health (Drunkard), Cleave = their
// whole front row, Armor Break = most Armor (Paladin: 4 vs 4 Armor, so no
// damage, but −2 Armor).
export const WARRIOR_ROWS = (() => {
  const fresh = board();
  const reset = { w: { row: 0, lane: 0 } };
  THEIRS.forEach((k) => { reset[k] = { hp: fresh[k].hp, armor: fresh[k].armor }; });
  // He stays where the last spell left him and moves straight on to the next
  // row (front → middle → back); only when the scene loops does he return.
  const play = (card, row, lane, say, hit) => [
    { ms: 1400, card, row: null, say },
    { ms: 900, row },
    ...(row === 0 ? [] : [{ ms: 900, set: { w: { row, lane } } }]),
    { ms: 2300, ...hit },
  ];
  return {
    show: ['hp', 'armor'], focus: ['w', ...THEIRS],
    heroes: board(),
    steps: [
      ...play('front', 0, 0, 'Front: Slash targets the enemy with the most Health', { shot: { from: 'w', to: 'dr', power: 5 }, float: [{ at: 'dr', text: '−5', kind: 'dmg' }], set: { dr: { hp: 5 } } }),
      ...play('middle', 1, 2, 'Middle: Cleave targets the enemy’s whole front row', { glow: ['pa', 'th', 'im'], shot: [{ from: 'w', to: 'pa', power: 5 }, { from: 'w', to: 'th', power: 5 }, { from: 'w', to: 'im', power: 5 }], float: [{ at: 'pa', text: '−1', kind: 'dmg' }, { at: 'th', text: '−3', kind: 'dmg' }, { at: 'im', text: '−4', kind: 'dmg' }], set: { pa: { hp: 7 }, th: { hp: 4 }, im: { hp: 3 } } }),
      ...play('back', 2, 0, 'Back: Armor Break targets the enemy with the most Armor', { shot: { from: 'w', to: 'pa', power: 4 }, float: [{ at: 'pa', text: '−2 Armor', kind: 'dmg' }], set: { pa: { armor: 2 } } }),
      { ms: 900, card: null, row: null, set: reset },
    ],
  };
})();

// Warrior's Slash running out of casts, then basic attacks.
export const COST = () => {
  const sp = spellOf(heroNamed('Warrior'), 'front');
  const cost = Math.max(1, sp.cost || 2);
  return {
    show: ['en', 'casts'], focus: ['w', 'dr'],
    heroes: board({ w: { en: cost, casts: 2 } }),
    steps: [
      { ms: 1500, say: `Say ${sp.name} has 2 casts left (×2).` },
      { ms: 1400, shot: { from: 'w', to: 'dr' }, set: { w: { en: 0, casts: 1 } }, say: `It casts: −${cost} Energy, 1 cast left.` },
      { ms: 1000, float: [{ at: 'w', text: `+${cost}`, kind: 'en' }], set: { w: { en: cost } }, say: 'Next time it has the Energy…' },
      { ms: 1400, shot: { from: 'w', to: 'dr' }, set: { w: { en: 0, casts: 0 } }, say: '…it casts again. No casts left.' },
      { ms: 1000, float: [{ at: 'w', text: `+${cost}`, kind: 'en' }], set: { w: { en: cost } }, say: '' },
      { ms: 1800, shot: { from: 'w', to: 'dr', basic: true }, float: [{ at: 'w', text: 'basic attack', kind: 'info', delay: 1 }], set: { w: { en: 0 } }, say: 'Now its Energy goes on basic attacks.' },
    ],
  };
};

// Axeman's Axe Throw flies down its own column and hits the first enemy:
// Paladin (5 against 4 Armor).
export const LANES = {
  show: ['hp', 'armor'], tintLanes: true, focus: ['ax', ...THEIRS],
  heroes: board(),
  steps: [
    { ms: 1300, glow: ['ax'], say: 'Axe Throw is a projectile.' },
    { ms: 1900, shot: { from: 'ax', to: 'pa' }, float: [{ at: 'pa', text: '−1', kind: 'dmg' }], set: { pa: { hp: 7 } }, say: 'It flies straight down its column and hits the first enemy in the way.' },
    { ms: 1700, glow: ['th', 'dr', 'im', 'bs'], say: 'Enemies in other columns are out of its reach.' },
  ],
};

// One moment of a round. Each hero has just enough for one cast:
// Archer 5 (Arrow costs 3), Paladin 4 (Justice 3), Warrior 3 (Slash 2).
export const CASCADE = {
  show: ['en'],
  // Two of yours cast in a row, then two of theirs: the sides do not take
  // turns, the most Energy simply goes next. Each caster's spell costs all
  // it has, so no one is left able to cast again and there are no ties.
  heroes: board({ so: { en: 5 }, ax: { en: 4 }, pa: { en: 3 }, th: { en: 2 }, w: { en: 1 }, pr: { en: 0 }, ar: { en: 1 }, im: { en: 0 }, dr: { en: 1 }, bs: { en: 0 } }),
  // Whoever casts next has its Energy number grown and its tile lit from the
  // moment it is next, so there is time to see it is the most Energy; then
  // its spell goes off and the Energy drops.
  steps: [
    { ms: 2100, grow: { so: ['en'] }, glow: ['so'], say: 'Most Energy goes first.' },
    { ms: 1400, shot: { from: 'so', to: 'th' }, set: { so: { en: 0 } } },
    { ms: 1500, grow: { ax: ['en'] }, glow: ['ax'] },
    { ms: 1400, shot: { from: 'ax', to: 'pa' }, set: { ax: { en: 0 } } },
    { ms: 1500, grow: { pa: ['en'] }, glow: ['pa'] },
    { ms: 1400, shot: { from: 'pa', to: 'w' }, set: { pa: { en: 0 } } },
    { ms: 1500, grow: { th: ['en'] }, glow: ['th'] },
    { ms: 1600, shot: { from: 'th', to: 'w' }, set: { th: { en: 0 } } },
  ],
};

export const TIES = {
  show: ['en'], prio: 'me', focus: ['w', 'pa'],
  heroes: board({ w: { en: 3 }, pa: { en: 3 } }),
  steps: [
    { ms: 1900, glow: ['w', 'pa'], mark: { w: '#1', pa: '#1' }, say: 'Both have 3 Energy, and both are #1 in book order: a tie.' },
    { ms: 1700, shot: { from: 'w', to: 'dr' }, say: 'The arrow points at you, so yours goes first…' },
    { ms: 1600, prio: 'them', say: '…and the arrow passes to them.' },
    { ms: 1300, shot: { from: 'pa', to: 'w' }, say: 'Then theirs.' },
    { ms: 1500, say: 'Next tie, they go first…' },
    { ms: 1700, shot: { from: 'pa', to: 'w' } },
    { ms: 1600, prio: 'me', say: '…and the arrow comes back to you.' },
  ],
};

// Sorceress (Speed 3, starts with 1) saving for Energy Wave (costs 5),
// a projectile down her column into Thief.
export const SAVING = {
  show: ['en'], rowLabels: true, focus: ['so', 'th'],
  heroes: board({ so: { en: 1 } }),
  steps: [
    { ms: 1300, say: 'In the Back row, Sorceress’s Energy Wave costs 5.' },
    { ms: 1400, float: [{ at: 'so', text: '+3', kind: 'en' }], set: { so: { en: 4 } }, say: 'Round 1: +3. 4, not enough.' },
    { ms: 1400, float: [{ at: 'so', text: '+3', kind: 'en' }], set: { so: { en: 7 } }, say: 'Round 2: +3 more. 7.' },
    { ms: 1900, shot: { from: 'so', to: 'th' }, set: { so: { en: 2 } }, say: 'Energy Wave! 7 − 5 = 2 left for later.' },
  ],
};

// Archer moves from the Middle row to the open Front spot in its column.
export const MOVING = (() => {
  const h = heroNamed('Archer');
  return {
    rowLabels: true, focus: ['ar'],
    heroes: board(),
    steps: [
      { ms: 1500, glow: ['ar'], say: `In the Middle row, Archer casts ${spellOf(h, 'middle').name}.` },
      { ms: 1900, glow: ['ar'], set: { ar: { row: 0 } }, say: `Move it to the Front: now it casts ${spellOf(h, 'front').name}.` },
      { ms: 600, set: { ar: { row: 1 } }, say: '' },
    ],
  };
})();

export const WINNING = {
  show: [],
  heroes: board(),
  steps: [
    { ms: 1200, say: 'Knock out every enemy in their Combat area.' },
    { ms: 800, shot: { from: 'w', to: 'pa' }, set: { pa: { fallen: true } } },
    { ms: 800, shot: { from: 'so', to: 'th' }, set: { th: { fallen: true } } },
    { ms: 800, shot: { from: 'pr', to: 'im' }, set: { im: { fallen: true } } },
    { ms: 800, shot: { from: 'ar', to: 'dr' }, set: { dr: { fallen: true } } },
    { ms: 800, shot: { from: 'ax', to: 'bs' }, set: { bs: { fallen: true } } },
    { ms: 1800, big: 'Victory!', say: 'Heroes still in their Reserve don’t count.' },
  ],
};
