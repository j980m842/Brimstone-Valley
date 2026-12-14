// Trial by Fire (the guided first game) drafts from the heroes with the least
// text on their cards. Rules: no passives (or Shapeshift), no monster types,
// and none of the heroes named in TRIAL_EXCLUDED.
// Worked out from the live card text, so it follows any card changes.
import { HEROES } from '../heroes.js';
import { getSpellById } from '../spells.js';
import { getEffectByName } from '../effects.js';

export const TRIAL_POOL_SIZE = 16;

const words = (s) => String(s || '').split(/\s+/).filter(Boolean).length;

export function cardWordCount(hero) {
  let n = 0;
  ['front', 'middle', 'back'].forEach((slot) => {
    const ref = hero.spells && hero.spells[slot];
    if (!ref) return;
    const sd = getSpellById(ref.id);
    n += words(sd && (sd.description || (sd.spec && sd.spec.description)));
  });
  (hero.passives || []).forEach((p) => {
    const eff = typeof p === 'string' ? getEffectByName(p) : (p && p.name ? p : getEffectByName(p && p.effect));
    n += words((eff && eff.description) || (p && p.description));
  });
  if (hero.positionalModifiers) n += 6; // shown as a "Shapeshift" line
  return n;
}

// Kept out on purpose: heroes with a passive (or a row-based Shapeshift),
// monster types, and these by name.
const TRIAL_EXCLUDED = new Set(['Huntress', 'Rider', 'Time Mage', 'Samurai', 'Lightning Mage']);
// Always in, whatever the rules above say (Warrior has a passive).
const TRIAL_INCLUDED = new Set(['Warrior']);
const hasPassive = (h) => (Array.isArray(h.passives) && h.passives.length > 0) || !!h.positionalModifiers;

export function trialHeroes() {
  const always = HEROES.filter((h) => h && TRIAL_INCLUDED.has(h.name));
  const rest = HEROES
    .filter((h) => h && h.draftable !== false && !hasPassive(h) && !h.monster
      && !TRIAL_EXCLUDED.has(h.name) && !TRIAL_INCLUDED.has(h.name))
    .slice();
  return always.concat(rest)
    .map((h) => ({ h, n: cardWordCount(h), pinned: TRIAL_INCLUDED.has(h.name) }))
    .sort((a, b) => (b.pinned - a.pinned) || a.n - b.n || String(a.h.name).localeCompare(String(b.h.name)))
    .slice(0, TRIAL_POOL_SIZE)
    .sort((a, b) => a.n - b.n || String(a.h.name).localeCompare(String(b.h.name)))
    .map(({ h }) => JSON.parse(JSON.stringify(h)));
}
