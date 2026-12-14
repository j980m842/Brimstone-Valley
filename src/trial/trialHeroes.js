// Trial by Fire (the guided first game) drafts from this fixed list of 16
// heroes, picked by hand as the beginner set. Change it here.
import { HEROES } from '../heroes.js';

export const TRIAL_HERO_NAMES = [
  'Lancer',
  'Axeman',
  'Archer',
  'Drunkard',
  'Blacksmith',
  'Alchemist',
  'Paladin',
  'Sorceress',
  'Angel',
  'Thief',
  'Inn Keeper',
  'Prisoner',
  'Elder',
  'Dark Mage',
  'Ice Mage',
  'Warrior',
];

export const TRIAL_POOL_SIZE = TRIAL_HERO_NAMES.length;

export function trialHeroes() {
  return TRIAL_HERO_NAMES
    .map((name) => HEROES.find((h) => h && h.name === name))
    .filter(Boolean)
    .map((h) => JSON.parse(JSON.stringify(h)));
}
