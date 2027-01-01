// Trial by Fire (the guided first game) drafts from the first 14 heroes: the
// starting ones and the next to unlock.
import { HEROES } from '../heroes.js';
import { withLentHeroes, STARTER_HEROES } from '../../shared/heroUnlocks.js';

export const TRIAL_HERO_NAMES = withLentHeroes(STARTER_HEROES, 'grand');

export const TRIAL_POOL_SIZE = TRIAL_HERO_NAMES.length;

export function trialHeroes() {
  return TRIAL_HERO_NAMES
    .map((name) => HEROES.find((h) => h && h.name === name))
    .filter(Boolean)
    .map((h) => JSON.parse(JSON.stringify(h)));
}
