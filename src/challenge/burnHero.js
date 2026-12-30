import { EFFECTS } from '../effects.js';
import { applyEffectsToTile } from '../spell.js';

// Burns one of a side's living heroes at random (for running out of time),
// from the main board if there is one there. A hero holds four effects, so
// heroes with room come first: a burn never just replaces another. Returns the
// hero's name, or null when none can take it. With `roomOnly`, and always in
// the draft, heroes without room are left alone.
export function burnRandomHero(state, side, { roomOnly = false } = {}) {
  const living = (key) => (state[key] || []).map((t, i) => ({ key, i, t }))
    .filter(({ t }) => t && t.hero && !t._dead && !t.hero.isMinion && !(typeof t.currentHealth === 'number' && t.currentHealth <= 0));
  const hasRoom = ({ t }) => (t.effects || []).filter((e) => e && !e._hidden).length < 4;
  const main = living(`${side}Main`);
  const reserve = living(`${side}Reserve`);
  const all = main.length ? main : reserve;
  const room = all.filter(hasRoom);
  const strict = roomOnly || state.phase === 'draft';
  const from = room.length ? room : (roomOnly ? reserve.filter(hasRoom) : strict ? [] : all);
  if (!from.length) return null;
  const { key, i, t } = from[Math.floor(Math.random() * from.length)];
  const tile = { ...t, effects: [...(t.effects || [])] };
  // Before the battle a hero has no live stats yet, so only the effect is added.
  if (state.phase === 'draft') tile.effects.push({ ...EFFECTS.Burn, duration: null });
  else applyEffectsToTile(tile, [EFFECTS.Burn]);
  state[key] = state[key].map((x, n) => (n === i ? tile : x));
  return tile.hero.name;
}
