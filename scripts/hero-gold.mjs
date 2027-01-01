// Sorts the heroes into three equal price groups by how many words are on
// their card (name, spell names and texts, passives), fewest first, and
// checks that shared/gold.js still matches.
//
//   node scripts/hero-gold.mjs          # check, exits 1 if the groups are out of date
//   node scripts/hero-gold.mjs --print  # the groups, to paste into shared/gold.js
//   node scripts/hero-gold.mjs --words  # every hero's word count
import { HEROES } from '../src/heroes.js';
import { getSpellById } from '../src/spells.js';
import { getEffectByName } from '../src/effects.js';
import { HERO_GROUPS, GOLD_PRICES } from '../shared/gold.js';

// The same text src/HeroCardOverlay.jsx writes for a hero before a battle.
export function cardText(hero) {
  const out = [hero.name];
  for (const row of ['front', 'middle', 'back']) {
    const ref = hero.spells && hero.spells[row];
    const spell = ref && getSpellById(ref.id);
    if (!ref) continue;
    out.push((spell && spell.name) || ref.name || ref.id, (spell && (spell.description || (spell.spec && spell.spec.description))) || '');
  }
  for (const [row, stats] of Object.entries(hero.positionalModifiers || {})) {
    for (const [stat, v] of Object.entries(stats || {})) out.push(`${row} ${v} ${stat}`);
  }
  if (hero.positionalModifiers) out.push('Shapeshift');
  for (const p of hero.passives || []) {
    const eff = typeof p === 'string' ? getEffectByName(p) : p && (p.name ? p : getEffectByName(p.effect));
    out.push((eff && eff.name) || String(p), (eff && eff.description) || (p && p.description) || '');
  }
  return out.join(' ');
}
const wordsOn = (hero) => cardText(hero).split(/\s+/).filter((w) => /[A-Za-z0-9]/.test(w)).length;

const heroes = HEROES.filter((h) => h && h.name && h.draftable !== false && h.isMinion !== true)
  .map((h) => ({ name: h.name, words: wordsOn(h), letters: cardText(h).length }))
  .sort((a, b) => a.words - b.words || a.letters - b.letters || a.name.localeCompare(b.name));
const size = heroes.length / GOLD_PRICES.length;
const groups = GOLD_PRICES.map((_, i) => heroes.slice(Math.round(i * size), Math.round((i + 1) * size)));

if (process.argv.includes('--words')) {
  groups.forEach((g, i) => console.log(`${GOLD_PRICES[i]} (${g.length}): ${g.map((h) => `${h.name} ${h.words}`).join(', ')}\n`));
} else if (process.argv.includes('--print')) {
  groups.forEach((g) => console.log(`  [${g.map((h) => (h.name.includes("'") ? JSON.stringify(h.name) : `'${h.name}'`)).sort().join(', ')}],`));
} else {
  const now = HERO_GROUPS.map((g) => [...g].sort().join());
  const want = groups.map((g) => g.map((h) => h.name).sort().join());
  if (now.join('|') !== want.join('|')) { console.error('Hero price groups are out of date: run with --print and paste them into shared/gold.js'); process.exit(1); }
  console.log(`Hero price groups match the cards (${groups.map((g) => g.length).join(' / ')}).`);
}
