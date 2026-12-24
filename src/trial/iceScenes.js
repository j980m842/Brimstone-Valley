// The little battles Trial by Ice plays inside its bubbles. Same format as
// trialScenes.js (TrialScene.jsx explains it), but with only the heroes in the
// 3v2, so every lesson shows the fight you are about to play. Nothing here
// mentions Speed, Energy or ties: those come later (see iceScript.js). Rows: 0 Front, 1 Middle, 2 Back.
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
// The 3v2: Warrior (Front center), Archer and Ice Mage (Middle, the sides)
// against Paladin (their tile 2, Front center) and Thief (tile 8, Back center).
const TWO = {
  w: { side: 'me', row: 0, lane: 1, name: 'Warrior' },
  ar: { side: 'me', row: 1, lane: 0, name: 'Archer' },
  im: { side: 'me', row: 1, lane: 2, name: 'Ice Mage' },
  pa: { side: 'them', row: 0, lane: 1, name: 'Paladin' },
  th: { side: 'them', row: 2, lane: 1, name: 'Thief' },
};
const two = makeBoard(TWO);

export const TWO_HEALTH = {
  show: ['hp'], focus: ['w', 'th'],
  heroes: two({ th: { armor: 0 } }),
  steps: [
    { ms: 1000, say: 'Thief has 7 Health.' },
    { ms: 1500, shot: { from: 'w', to: 'th' }, float: [{ at: 'th', text: '−3', kind: 'dmg' }], set: { th: { hp: 4 } }, say: 'It loses 3: 7 → 4' },
    { ms: 1900, shot: { from: 'w', to: 'th' }, float: [{ at: 'th', text: '−4', kind: 'dmg' }], set: { th: { hp: 0, fallen: true } }, say: '0 Health: Thief falls.' },
  ],
};

// Archer in each row: the card lights the row's spell, then Archer casts it.
export const TWO_ROWS = {
  show: ['hp', 'armor'], focus: ['ar', 'pa', 'th'],
  heroes: two({ ar: { row: 1, lane: 1 } }),
  steps: [
    { ms: 1400, card: 'middle', row: null, say: 'Middle: Arrow, 5 to the enemy with the most Health' },
    { ms: 900, row: 1 },
    { ms: 2100, shot: { from: 'ar', to: 'pa', power: 5 }, float: [{ at: 'pa', text: '−1', kind: 'dmg' }], set: { pa: { hp: 7 } } },
    { ms: 1400, card: 'back', row: null, say: 'Back: Dead Eye, one big shot for 10' },
    { ms: 900, row: 2 },
    { ms: 900, set: { ar: { row: 2 } } },
    { ms: 2300, shot: { from: 'ar', to: 'pa', power: 10 }, float: [{ at: 'pa', text: '−6', kind: 'dmg' }], set: { pa: { hp: 1 } } },
    { ms: 900, card: null, row: null, set: { ar: { row: 1 }, pa: { hp: 8 } } },
  ],
};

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

export const TWO_WINNING = {
  show: [],
  heroes: two(),
  steps: [
    { ms: 1200, say: 'Knock out every enemy hero.' },
    { ms: 900, shot: { from: 'w', to: 'pa' }, set: { pa: { fallen: true } } },
    { ms: 900, shot: { from: 'ar', to: 'th' }, set: { th: { fallen: true } } },
    { ms: 1800, big: 'Victory!', say: '' },
  ],
};
