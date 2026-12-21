// Trial by Fire (the guided first game) drafts from the starting heroes.
import { HEROES } from '../heroes.js';
import { STARTER_HEROES } from '../../shared/heroUnlocks.js';

// The 14 starting heroes everyone has (shared/heroUnlocks.js).
export const TRIAL_HERO_NAMES = [...STARTER_HEROES];

export const TRIAL_POOL_SIZE = TRIAL_HERO_NAMES.length;

export function trialHeroes() {
  return TRIAL_HERO_NAMES
    .map((name) => HEROES.find((h) => h && h.name === name))
    .filter(Boolean)
    .map((h) => JSON.parse(JSON.stringify(h)));
}
