// The little battles Trial by Ice plays inside its bubbles. Same format as
// trialScenes.js (TrialScene.jsx explains it), but each fight's scenes use
// only the heroes in THAT fight, in the spots they start in, so every lesson
// shows the board you are about to play. Rows: 0 Front, 1 Middle, 2 Back.
// Lanes 0-2 (1 is the center column). Numbers are the real ones from
// heroes.js and spells.js.
import { HEROES } from '../heroes.js';
import { SPELLS } from '../spells.js';

const heroNamed = (name) => HEROES.find((h) => h && h.name === name) || {};
const spellOf = (name, slot) => {
  const s = heroNamed(name).spells && heroNamed(name).spells[slot];
  const sp = s && SPELLS[s.id];
  return { name: (sp && sp.name) || 'its spell', cost: Number(s && s.cost) || 0 };
};
const makeBoard = (cast) => (changes = {}) => {
  const out = {};
  Object.entries(cast).forEach(([k, c]) => {
    const h = heroNamed(c.name);
    out[k] = { ...c, hp: h.health, armor: h.armor, speed: h.speed, en: 0, ...(changes[k] || {}) };
  });
  return out;
};

// ---------------------------------------------------------------------------
// Fight 1: your Warrior against their Drunkard, both in the Front row center
// (Drunkard is on their tile 2).
const ONE = {
  w: { side: 'me', row: 0, lane: 1, name: 'Warrior' },
  dr: { side: 'them', row: 0, lane: 1, name: 'Drunkard' },
};
const one = makeBoard(ONE);
const SLASH = spellOf('Warrior', 'front');

export const ONE_HEALTH = {
  show: ['hp'],
  heroes: one(),
  steps: [
    { ms: 1000, say: 'Drunkard has 10 Health.' },
    { ms: 1500, shot: { from: 'w', to: 'dr', power: 5 }, float: [{ at: 'dr', text: '−5', kind: 'dmg' }], set: { dr: { hp: 5 } }, say: 'Warrior hits for 5: 10 → 5' },
    { ms: 1900, shot: { from: 'w', to: 'dr', power: 5 }, float: [{ at: 'dr', text: '−5', kind: 'dmg' }], set: { dr: { hp: 0, fallen: true } }, say: '0 Health: Drunkard falls.' },
  ],
};

// Drunkard's Barrel Smash (5 Attack Power) against Warrior's 2 Armor.
export const ONE_ARMOR = {
  show: ['hp', 'armor'],
  heroes: one(),
  steps: [
    { ms: 1100, say: 'Warrior has 2 Armor (grey).' },
    { ms: 2100, shot: { from: 'dr', to: 'w', power: 5 }, float: [{ at: 'w', text: '−3', kind: 'dmg' }], set: { w: { hp: 7 } }, say: 'A 5 Attack Power hit: Armor blocks 2, so 3 gets through.' },
    { ms: 1500, say: 'Drunkard has no Armor: every point gets through.' },
  ],
};

export const ONE_SPEED = {
  show: ['speed', 'en'],
  heroes: one(),
  steps: [
    { ms: 800, pop: ['speed'], say: 'Round 1 starts.' },
    { ms: 1700, float: [{ at: 'w', text: '+3', kind: 'en' }, { at: 'dr', text: '+3', kind: 'en' }], set: { w: { en: 3 }, dr: { en: 3 } }, say: 'Each hero gains its Speed (blue) in Energy (yellow).' },
    { ms: 700, say: 'Round 2 starts.' },
    { ms: 1700, float: [{ at: 'w', text: '+3', kind: 'en' }, { at: 'dr', text: '+3', kind: 'en' }], set: { w: { en: 6 }, dr: { en: 6 } }, say: 'Again, every round.' },
  ],
};

// Warrior gains its Speed, casts Slash, keeps the rest.
export const ONE_ENERGY = (() => {
  const speed = heroNamed('Warrior').speed || 3;
  const cost = Math.max(1, SLASH.cost || 2);
  const left = speed - cost;
  return {
    show: ['en'],
    heroes: one(),
    steps: [
      { ms: 1100, say: `Warrior’s ${SLASH.name} costs ${cost} Energy.` },
      { ms: 1300, float: [{ at: 'w', text: `+${speed}`, kind: 'en' }], set: { w: { en: speed } }, say: `Round 1: +${speed} Energy (its Speed).` },
      { ms: 1700, shot: { from: 'w', to: 'dr' }, set: { w: { en: left } }, say: `Casts ${SLASH.name}: −${cost}, ${left} left.` },
      { ms: 1700, float: [{ at: 'w', text: `+${speed}`, kind: 'en' }], set: { w: { en: left + speed } }, say: `Leftover Energy carries over: ${left} + ${speed} = ${left + speed}.` },
    ],
  };
})();

// Warrior in each row against Drunkard: the card lights the row's spell.
export const ONE_ROWS = {
  show: ['hp', 'armor'],
  heroes: one(),
  steps: [
    { ms: 1400, card: 'front', row: null, say: 'Front: Slash, 5 to the enemy with the most Health' },
    { ms: 900, row: 0 },
    { ms: 2100, shot: { from: 'w', to: 'dr', power: 5 }, float: [{ at: 'dr', text: '−5', kind: 'dmg' }], set: { dr: { hp: 5 } } },
    { ms: 1400, card: 'middle', row: null, say: 'Middle: Cleave, 5 to the enemy’s whole front row' },
    { ms: 900, row: 1 },
    { ms: 900, set: { w: { row: 1 } } },
    { ms: 2100, shot: { from: 'w', to: 'dr', power: 5 }, float: [{ at: 'dr', text: '−5', kind: 'dmg' }], set: { dr: { hp: 0, fallen: true } } },
    { ms: 600, set: { dr: { hp: 10, fallen: false } } },
    { ms: 1400, card: 'back', row: null, say: 'Back: Armor Break, 4 and −2 Armor, but it costs more and casts less often' },
    { ms: 900, row: 2 },
    { ms: 900, set: { w: { row: 2 } } },
    { ms: 2300, shot: { from: 'w', to: 'dr', power: 4 }, float: [{ at: 'dr', text: '−4', kind: 'dmg' }], set: { dr: { hp: 6 } } },
    { ms: 900, card: null, row: null, set: { w: { row: 0 }, dr: { hp: 10 } } },
  ],
};

export const ONE_COST = (() => {
  const cost = Math.max(1, SLASH.cost || 2);
  return {
    show: ['en', 'casts'],
    heroes: one({ w: { en: cost, casts: 2 } }),
    steps: [
      { ms: 1500, say: `Say ${SLASH.name} has 2 casts left (×2).` },
      { ms: 1400, shot: { from: 'w', to: 'dr' }, set: { w: { en: 0, casts: 1 } }, say: `It casts: −${cost} Energy, 1 cast left.` },
      { ms: 1000, float: [{ at: 'w', text: `+${cost}`, kind: 'en' }], set: { w: { en: cost } }, say: 'Next time it has the Energy…' },
      { ms: 1400, shot: { from: 'w', to: 'dr' }, set: { w: { en: 0, casts: 0 } }, say: '…it casts again. No casts left.' },
      { ms: 1000, float: [{ at: 'w', text: `+${cost}`, kind: 'en' }], set: { w: { en: cost } }, say: '' },
      { ms: 1800, shot: { from: 'w', to: 'dr', basic: true }, float: [{ at: 'w', text: 'basic attack', kind: 'info', delay: 1 }], set: { w: { en: 0 } }, say: 'Now its Energy goes on basic attacks.' },
    ],
  };
})();

// Warrior 4 Energy, Drunkard 3: most Energy goes next, every time.
// Slash costs 2, Barrel Smash costs 3.
export const ONE_CASCADE = {
  show: ['en'],
  heroes: one({ w: { en: 4 }, dr: { en: 3 } }),
  steps: [
    { ms: 2000, grow: { w: ['en'] }, glow: ['w'], say: 'Warrior has the most Energy, so it casts first.' },
    { ms: 1400, shot: { from: 'w', to: 'dr' }, set: { w: { en: 2 } } },
    { ms: 2000, grow: { dr: ['en'] }, glow: ['dr'], say: 'Now Drunkard has the most.' },
    { ms: 1400, shot: { from: 'dr', to: 'w' }, set: { dr: { en: 0 } } },
    { ms: 2000, grow: { w: ['en'] }, glow: ['w'], say: 'Warrior still has 2: enough for Slash again.' },
    { ms: 1500, shot: { from: 'w', to: 'dr' }, set: { w: { en: 0 } }, say: 'No one can cast now. The round ends.' },
  ],
};

// Leftover Energy carries over: Warrior in the Back row, Armor Break costs 3.
export const ONE_SAVING = {
  show: ['en'], rowLabels: true,
  heroes: one({ w: { row: 2, en: 1 } }),
  steps: [
    { ms: 1600, say: `In the Back row, Warrior’s ${spellOf('Warrior', 'back').name} costs ${spellOf('Warrior', 'back').cost}. It has 1 left over.` },
    { ms: 1500, float: [{ at: 'w', text: '+3', kind: 'en' }], set: { w: { en: 4 } }, say: 'Next round: +3. Now 4, enough.' },
    { ms: 1900, shot: { from: 'w', to: 'dr' }, set: { w: { en: 1 } }, say: 'It casts: 4 − 3 = 1, saved for later.' },
  ],
};

export const ONE_WINNING = {
  show: [],
  heroes: one(),
  steps: [
    { ms: 1200, say: 'Knock out every enemy hero.' },
    { ms: 900, shot: { from: 'w', to: 'dr' }, set: { dr: { fallen: true } } },
    { ms: 1800, big: 'Victory!', say: '' },
  ],
};

// ---------------------------------------------------------------------------
// Fight 2: Warrior (Front center), Archer and Ice Mage (Middle, the sides)
// against Paladin (their tile 2, Front center) and Thief (tile 8, Back center).
const TWO = {
  w: { side: 'me', row: 0, lane: 1, name: 'Warrior' },
  ar: { side: 'me', row: 1, lane: 0, name: 'Archer' },
  im: { side: 'me', row: 1, lane: 2, name: 'Ice Mage' },
  pa: { side: 'them', row: 0, lane: 1, name: 'Paladin' },
  th: { side: 'them', row: 2, lane: 1, name: 'Thief' },
};
const two = makeBoard(TWO);

// Arrow (5) and Ice Bolt (7) both find Paladin, the most Health, and meet
// its 4 Armor.
export const TWO_ARMOR = {
  show: ['hp', 'armor'], focus: ['ar', 'im', 'pa'],
  heroes: two(),
  steps: [
    { ms: 1100, say: 'Paladin has 4 Armor (grey).' },
    { ms: 2000, shot: { from: 'ar', to: 'pa', power: 5 }, float: [{ at: 'pa', text: '−1', kind: 'dmg' }], set: { pa: { hp: 7 } }, say: 'Archer’s Arrow, 5: Armor blocks 4, only 1 gets through.' },
    { ms: 2100, shot: { from: 'im', to: 'pa', power: 7 }, float: [{ at: 'pa', text: '−3', kind: 'dmg' }], set: { pa: { hp: 4 } }, say: 'Ice Mage’s Ice Bolt, 7: 3 gets through. Big hits beat Armor.' },
  ],
};

// Archer moved to the Back row: Dead Eye is a projectile down its column.
export const TWO_LANES = {
  show: ['hp', 'armor'], tintLanes: true, focus: ['ar', 'pa', 'th'],
  heroes: two({ ar: { row: 2, lane: 1 } }),
  steps: [
    { ms: 1400, glow: ['ar'], say: 'In the Back row, Archer’s Dead Eye is a projectile.' },
    { ms: 2000, shot: { from: 'ar', to: 'pa', power: 10 }, float: [{ at: 'pa', text: '−6', kind: 'dmg' }], set: { pa: { hp: 2 } }, say: 'It flies down its column and hits the first enemy in the way.' },
    { ms: 1800, glow: ['th'], say: 'Thief stands behind Paladin, so it is safe.' },
  ],
};

// Warrior and Paladin, both 3 Energy and both #1 in book order.
export const TWO_TIES = {
  show: ['en'], prio: 'me', focus: ['w', 'pa'],
  heroes: two({ w: { en: 3 }, pa: { en: 3 } }),
  steps: [
    { ms: 1900, glow: ['w', 'pa'], mark: { w: '#1', pa: '#1' }, say: 'Both have 3 Energy, and both are #1 in book order: a tie.' },
    { ms: 1700, shot: { from: 'w', to: 'pa' }, say: 'The arrow points at you, so yours goes first…' },
    { ms: 1600, prio: 'them', say: '…and the arrow passes to them.' },
    { ms: 1300, shot: { from: 'pa', to: 'w' }, say: 'Then theirs.' },
    { ms: 1500, say: 'Next tie, they go first…' },
    { ms: 1700, shot: { from: 'pa', to: 'w' } },
    { ms: 1600, prio: 'me', say: '…and the arrow comes back to you.' },
  ],
};

// Between rounds: Archer steps from the Middle row to the Back.
export const TWO_MOVING = {
  rowLabels: true, focus: ['ar'],
  heroes: two(),
  steps: [
    { ms: 1500, glow: ['ar'], say: `In the Middle row, Archer casts ${spellOf('Archer', 'middle').name}.` },
    { ms: 1900, glow: ['ar'], set: { ar: { row: 2 } }, say: `Move it to the Back: now it casts ${spellOf('Archer', 'back').name}.` },
    { ms: 600, set: { ar: { row: 1 } }, say: '' },
  ],
};
