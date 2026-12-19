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
const otherThan = (name, a, b) => (name === a ? b : a);

export const HEALTH = {
  orient: 'h', lanes: [1], show: ['hp'],
  heroes: { a: { side: 'me', row: 1, lane: 1, name: 'Archer' }, b: { side: 'them', row: 0, lane: 1, name: 'Warrior', hp: 10 } },
  steps: [
    { ms: 900, say: 'Warrior has 10 Health.' },
    { ms: 1300, shot: { from: 'a', to: 'b' }, float: [{ at: 'b', text: '−4', kind: 'dmg' }], set: { b: { hp: 6 } }, say: 'A hit for 4: 10 → 6' },
    { ms: 1300, shot: { from: 'a', to: 'b' }, float: [{ at: 'b', text: '−4', kind: 'dmg' }], set: { b: { hp: 2 } }, say: 'Another: 6 → 2' },
    { ms: 1700, shot: { from: 'a', to: 'b' }, float: [{ at: 'b', text: '−4', kind: 'dmg' }], set: { b: { hp: 0, fallen: true } }, say: '0 Health: Warrior falls.' },
  ],
};

export const ARMOR = {
  orient: 'h', lanes: [1], show: ['hp', 'armor'],
  heroes: { a: { side: 'me', row: 1, lane: 1, name: 'Archer' }, b: { side: 'them', row: 0, lane: 1, name: 'Paladin', hp: 8, armor: 4 } },
  steps: [
    { ms: 1000, say: 'Paladin has 4 Armor (grey).' },
    { ms: 2000, shot: { from: 'a', to: 'b' }, float: [{ at: 'b', text: '−1', kind: 'dmg' }], set: { b: { hp: 7 } }, say: 'A 5 Attack Power hit: Armor blocks 4, so 1 gets through.' },
    { ms: 2000, shot: { from: 'a', to: 'b', kind: 'magic' }, float: [{ at: 'b', text: '−5', kind: 'dmg' }], set: { b: { hp: 2 } }, say: 'A spell that ignores Armor: all 5 get through.' },
  ],
};

export const SPEED = {
  sides: ['me'], show: ['en'],
  heroes: {
    a: { side: 'me', row: 0, lane: 0, name: 'Archer', en: 0 },
    b: { side: 'me', row: 1, lane: 1, name: 'Paladin', en: 0 },
    c: { side: 'me', row: 0, lane: 2, name: 'Lancer', en: 0 },
  },
  steps: [
    { ms: 800, say: 'Round 1 starts.' },
    { ms: 1700, float: [{ at: 'a', text: '+5', kind: 'en' }, { at: 'b', text: '+2', kind: 'en' }, { at: 'c', text: '+3', kind: 'en' }], set: { a: { en: 5 }, b: { en: 2 }, c: { en: 3 } }, say: 'Speed 5, 2 and 3: each gains that much Energy.' },
    { ms: 700, say: 'Round 2 starts.' },
    { ms: 1700, float: [{ at: 'a', text: '+5', kind: 'en' }, { at: 'b', text: '+2', kind: 'en' }, { at: 'c', text: '+3', kind: 'en' }], set: { a: { en: 10 }, b: { en: 4 }, c: { en: 6 } }, say: 'Again, every round.' },
  ],
};

// Your picked hero saving up for its Front spell and casting it.
export const ENERGY = (hero) => {
  const name = (hero && hero.name) || 'Lancer';
  const speed = Math.max(1, Number(hero && hero.speed) || 3);
  const sp = spellOf(hero || heroNamed(name), 'front');
  const cost = Math.max(1, sp.cost || 2);
  const steps = [{ ms: 1100, say: `${sp.name} costs ${cost} Energy.` }];
  let en = 0; let round = 1;
  while (en < cost && round < 6) {
    en += speed;
    steps.push({ ms: 1300, float: [{ at: 'a', text: `+${speed}`, kind: 'en' }], set: { a: { en } }, say: `Round ${round}: +${speed} Energy (its Speed).${en < cost ? ' Not enough yet.' : ''}` });
    round++;
  }
  en -= cost;
  steps.push({ ms: 1700, glow: ['a'], shot: { from: 'a', to: 'b', kind: 'magic' }, set: { a: { en } }, say: `Casts ${sp.name}: −${cost}, ${en} left.` });
  steps.push({ ms: 1700, float: [{ at: 'a', text: `+${speed}`, kind: 'en' }], set: { a: { en: en + speed } }, say: `Leftover Energy carries over: ${en} + ${speed} = ${en + speed}.` });
  return {
    orient: 'h', lanes: [1], show: ['en'],
    heroes: { a: { side: 'me', row: 0, lane: 1, name, en: 0 }, b: { side: 'them', row: 0, lane: 1, name: otherThan(name, 'Warrior', 'Axeman') } },
    steps,
  };
};

// Your picked hero in each row, casting that row's spell.
export const SPELLS_ROWS = (hero) => {
  const name = (hero && hero.name) || 'Ice Mage';
  const h = hero || heroNamed(name);
  return {
    sides: ['me'], orient: 'h', lanes: [1], rowLabels: true,
    heroes: { a: { side: 'me', row: 0, lane: 1, name } },
    steps: [
      { ms: 1600, glow: ['a'], set: { a: { row: 0 } }, say: `In the Front row it casts ${spellOf(h, 'front').name}.` },
      { ms: 1600, glow: ['a'], set: { a: { row: 1 } }, say: `In the Middle row: ${spellOf(h, 'middle').name}.` },
      { ms: 1600, glow: ['a'], set: { a: { row: 2 } }, say: `In the Back row: ${spellOf(h, 'back').name}.` },
    ],
  };
};

// An example play with Warrior, the same enemy board each time: three in
// front (so Cleave hits all of them), a tank in the middle, a monster at the back. The card lights the
// row's spell, the row lights up, Warrior drops in and the spell picks its
// own target (the real rules: Slash = most Health, Cleave = frontmost enemy
// row, Armor Break = most Armor; Monster Slayer adds 1 against the Giant).
export const WARRIOR_ROWS = (() => {
  const fresh = { w: { hidden: true }, m: { hp: 7, armor: 1 }, m2: { hp: 7, armor: 2 }, m3: { hp: 6, armor: 1 }, t: { hp: 8, armor: 4 }, d: { hp: 19, armor: 0 } };
  const play = (card, row, lane, say, hit) => [
    { ms: 1400, card, row: null, set: fresh, say },
    { ms: 900, row },
    { ms: 900, set: { w: { hidden: false, row, lane } } },
    { ms: 2300, glow: ['w'], ...hit },
  ];
  return {
    show: ['hp', 'armor'],
    heroes: {
      w: { side: 'me', row: 0, lane: 0, name: 'Warrior', hidden: true },
      m: { side: 'them', row: 0, lane: 0, name: 'Ice Mage', hp: 7, armor: 1 },
      m2: { side: 'them', row: 0, lane: 1, name: 'Thief', hp: 7, armor: 2 },
      m3: { side: 'them', row: 0, lane: 2, name: 'Archer', hp: 6, armor: 1 },
      t: { side: 'them', row: 1, lane: 1, name: 'Paladin', hp: 8, armor: 4 },
      d: { side: 'them', row: 2, lane: 2, name: 'Giant', hp: 19, armor: 0 },
    },
    steps: [
      ...play('front', 0, 0, 'Front: Slash, the most Health', { shot: { from: 'w', to: 'd' }, float: [{ at: 'd', text: '−6', kind: 'dmg' }], set: { d: { hp: 13 } } }),
      ...play('middle', 1, 2, 'Middle: Cleave, their whole front row', { glow: ['w', 'm', 'm2', 'm3'], shot: [{ from: 'w', to: 'm' }, { from: 'w', to: 'm2' }, { from: 'w', to: 'm3' }], float: [{ at: 'm', text: '−4', kind: 'dmg' }, { at: 'm2', text: '−3', kind: 'dmg' }, { at: 'm3', text: '−4', kind: 'dmg' }], set: { m: { hp: 3 }, m2: { hp: 4 }, m3: { hp: 2 } } }),
      ...play('back', 2, 1, 'Back: Armor Break, the most Armor', { shot: { from: 'w', to: 't' }, float: [{ at: 't', text: '−2 Armor', kind: 'dmg' }], set: { t: { armor: 2 } } }),
      { ms: 900, card: null, row: null },
    ],
  };
})();

export const COST = (hero) => {
  const name = (hero && hero.name) || 'Lancer';
  const sp = spellOf(hero || heroNamed(name), 'front');
  const cost = Math.max(1, sp.cost || 2);
  return {
    orient: 'h', lanes: [1], show: ['en', 'casts'],
    heroes: { a: { side: 'me', row: 0, lane: 1, name, en: cost, casts: 2 }, b: { side: 'them', row: 0, lane: 1, name: otherThan(name, 'Warrior', 'Axeman') } },
    steps: [
      { ms: 1500, say: `Say ${sp.name} has 2 casts left (×2).` },
      { ms: 1400, glow: ['a'], shot: { from: 'a', to: 'b', kind: 'magic' }, set: { a: { en: 0, casts: 1 } }, say: `It casts: −${cost} Energy, 1 cast left.` },
      { ms: 1000, float: [{ at: 'a', text: `+${cost}`, kind: 'en' }], set: { a: { en: cost } }, say: 'Next time it has the Energy…' },
      { ms: 1400, glow: ['a'], shot: { from: 'a', to: 'b', kind: 'magic' }, set: { a: { en: 0, casts: 0 } }, say: '…it casts again. No casts left.' },
      { ms: 1000, float: [{ at: 'a', text: `+${cost}`, kind: 'en' }], set: { a: { en: cost } }, say: '' },
      { ms: 1800, glow: ['a'], shot: { from: 'a', to: 'b' }, float: [{ at: 'a', text: 'basic attack', kind: 'info', delay: 1 }], set: { a: { en: 0 } }, say: 'Now its Energy goes on basic attacks.' },
    ],
  };
};

export const LANES = {
  show: ['hp'], tintLanes: true,
  heroes: {
    a: { side: 'me', row: 1, lane: 1, name: 'Axeman' },
    b: { side: 'them', row: 1, lane: 1, name: 'Warrior', hp: 10 },
    c: { side: 'them', row: 0, lane: 0, name: 'Lancer', hp: 11 },
    d: { side: 'them', row: 0, lane: 2, name: 'Paladin', hp: 8 },
  },
  steps: [
    { ms: 1300, glow: ['a'], say: 'Axe Throw is a projectile.' },
    { ms: 1900, shot: { from: 'a', to: 'b' }, float: [{ at: 'b', text: '−3', kind: 'dmg' }], set: { b: { hp: 7 } }, say: 'It flies straight down its column and hits the first enemy in the way.' },
    { ms: 1700, glow: ['c', 'd'], say: 'Enemies in other columns are out of its reach.' },
  ],
};

export const CASCADE = {
  show: ['en'],
  heroes: {
    a: { side: 'me', row: 0, lane: 0, name: 'Archer', en: 6 },
    b: { side: 'me', row: 0, lane: 2, name: 'Paladin', en: 3 },
    c: { side: 'them', row: 0, lane: 1, name: 'Lancer', en: 5 },
    d: { side: 'them', row: 1, lane: 2, name: 'Axeman', en: 2 },
  },
  // The Energy numbers grow first; then each caster's number grows as it goes.
  steps: [
    { ms: 1600, pop: ['en'], say: 'Most Energy goes first.' },
    { ms: 1500, glow: ['a'], pop: { a: ['en'] }, mark: { a: '1' }, shot: { from: 'a', to: 'c' }, set: { a: { en: 0 } } },
    { ms: 1500, glow: ['c'], pop: { c: ['en'] }, mark: { c: '2' }, shot: { from: 'c', to: 'a' }, set: { c: { en: 0 } } },
    { ms: 1400, glow: ['b'], pop: { b: ['en'] }, mark: { b: '3' }, shot: { from: 'b', to: 'd' }, set: { b: { en: 0 } } },
    { ms: 1600, glow: ['d'], pop: { d: ['en'] }, mark: { d: '4' }, shot: { from: 'd', to: 'b' }, set: { d: { en: 0 } } },
  ],
};

export const TIES = {
  lanes: [0], orient: 'h', show: ['en'], prio: 'me',
  heroes: {
    a: { side: 'me', row: 0, lane: 0, name: 'Lancer', en: 4 },
    b: { side: 'them', row: 0, lane: 0, name: 'Axeman', en: 4 },
  },
  steps: [
    { ms: 1900, glow: ['a', 'b'], mark: { a: '#1', b: '#1' }, say: 'Both have 4 Energy, and both are #1 in book order: a tie.' },
    { ms: 1700, glow: ['a'], shot: { from: 'a', to: 'b' }, say: 'The arrow points at you, so yours goes first…' },
    { ms: 1600, prio: 'them', say: '…and the arrow passes to them.' },
    { ms: 1300, glow: ['b'], shot: { from: 'b', to: 'a' }, say: 'Then theirs.' },
    { ms: 1500, say: 'Next tie, they go first…' },
    { ms: 1700, glow: ['b'], shot: { from: 'b', to: 'a' } },
    { ms: 1600, prio: 'me', say: '…and the arrow comes back to you.' },
  ],
};

export const SAVING = {
  orient: 'h', lanes: [1], show: ['en'], rowLabels: true,
  heroes: { a: { side: 'me', row: 2, lane: 1, name: 'Archer', en: 0 }, b: { side: 'them', row: 0, lane: 1, name: 'Warrior' } },
  steps: [
    { ms: 1300, say: 'In the Back row, Archer’s Dead Eye costs 9.' },
    { ms: 1400, float: [{ at: 'a', text: '+5', kind: 'en' }], set: { a: { en: 5 } }, say: 'Round 1: +5. Not enough.' },
    { ms: 1400, float: [{ at: 'a', text: '+5', kind: 'en' }], set: { a: { en: 10 } }, say: 'Round 2: +5 more. 10.' },
    { ms: 1900, glow: ['a'], shot: { from: 'a', to: 'b' }, set: { a: { en: 1 } }, say: 'Dead Eye! 10 − 9 = 1 left for later.' },
  ],
};

export const MOVING = (() => {
  const h = heroNamed('Ice Mage');
  return {
    sides: ['me'], orient: 'h', lanes: [1], rowLabels: true,
    heroes: { a: { side: 'me', row: 1, lane: 1, name: 'Ice Mage' } },
    steps: [
      { ms: 1500, glow: ['a'], say: `In the Middle row, Ice Mage casts ${spellOf(h, 'middle').name}.` },
      { ms: 1900, glow: ['a'], set: { a: { row: 0 } }, say: `Move it to the Front: now it casts ${spellOf(h, 'front').name}.` },
      { ms: 600, set: { a: { row: 1 } }, say: '' },
    ],
  };
})();

export const WINNING = {
  show: [],
  heroes: {
    a: { side: 'me', row: 0, lane: 1, name: 'Warrior' },
    m: { side: 'me', row: 2, lane: 0, name: 'Sorceress' },
    b: { side: 'them', row: 0, lane: 0, name: 'Lancer' },
    c: { side: 'them', row: 1, lane: 1, name: 'Paladin' },
    d: { side: 'them', row: 2, lane: 2, name: 'Thief' },
  },
  steps: [
    { ms: 1200, say: 'Knock out every enemy in their Combat area.' },
    { ms: 900, shot: { from: 'a', to: 'b' }, set: { b: { fallen: true } } },
    { ms: 900, shot: { from: 'm', to: 'c', kind: 'magic' }, set: { c: { fallen: true } } },
    { ms: 900, shot: { from: 'a', to: 'd' }, set: { d: { fallen: true } } },
    { ms: 1800, big: 'Victory!', say: 'Heroes still in their Reserve don’t count.' },
  ],
};
