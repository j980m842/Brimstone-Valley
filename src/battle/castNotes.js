// What changed a spell on its way, in plain words for the battle log: who
// blocked it, who it was forced onto, who it couldn't touch. Each note is a
// list of parts: words, { who } for a hero, { fx, who } for an effect or
// passive (and whose it is).
import { EFFECTS } from '../effects.js';

const list = (whos) => whos.flatMap((who, i) => (i ? [i === whos.length - 1 ? ' and ' : ', ', { who }] : [{ who }]));
const passivesOf = (tile) => (tile && (tile._passives || (tile.hero && tile.hero.passives))) || [];
const carried = (tile) => [...((tile && tile.effects) || []), ...passivesOf(tile)].filter((e) => e && typeof e === 'object');
const IN_LINE = ['projectile', 'projectilePlus1', 'column'];

// action: the cast step. whoAt(token) names a hero; tileAt(token) is its tile.
export function castNotes(action, whoAt, tileAt) {
  const notes = [];
  const given = action.notes || [];
  const why = (action.why && action.why.aim) || {};
  const aims = (why.targets || []).filter(Boolean);
  const first = (a) => a.picked && a.picked[0];

  aims.forEach((a) => {
    const to = first(a);
    if (a.forcedBy === 'Taunt' && to) notes.push([{ who: whoAt(to) }, "'s ", { fx: 'Taunt', who: whoAt(to) }, ' drew it in']);
    if (a.forcedBy === 'redirect' && to) notes.push([{ who: whoAt(to) }, "'s ", { fx: 'Protective Growth', who: whoAt(to) }, ' pulled the whole spell onto itself']);
    if (a.forcedBy === 'Subjugation') notes.push([{ fx: 'Subjugation', who: whoAt(action.caster) }, ' aimed it at the lowest Armor']);
    (a.hid || []).forEach((h) => notes.push([{ who: whoAt(h) }, ' couldn’t be targeted (', { fx: h.by || 'an effect', who: whoAt(h) }, ')']));
  });
  (why.redirects || []).forEach((r) => notes.push([{ fx: r.by || 'Loyalty', who: whoAt(r.from) }, ': ', { who: whoAt(r.to) }, ' took it for ', { who: whoAt(r.from) }]));

  // Everyone missing the same thing goes on one line.
  [...new Set(given.filter((n) => n.k === 'lacks').map((n) => n.what))].forEach((what) => {
    const whos = given.filter((n) => n.k === 'lacks' && n.what === what).map((n) => n.who);
    notes.push([...list(whos), whos.length > 1 ? ' have no ' : ' has no ', /^[A-Z]/.test(what) ? { fx: what } : what]);
  });
  given.forEach((n) => {
    if (!n.who && !n.whos) return;
    if (n.k === 'blocked') notes.push(['Blocked by ', { who: n.who }, "'s ", { fx: n.by, who: n.who }]);
    if (n.k === 'behind') notes.push([...list(n.whos), ` ${n.whos.length > 1 ? 'were' : 'was'} safe behind the block`]);
    if (n.k === 'held') notes.push([{ fx: n.by, who: n.who }, ' held ', { who: n.who }, ' in place']);
    if (n.k === 'shared') notes.push([{ fx: n.by, who: n.who }, ': ', { who: n.who }, ` took ${n.amount} of it for `, ...list(n.whos)]);
    if (n.k === 'back') notes.push([{ who: n.who }, ` hit back for ${n.amount}`, ...(n.by ? [' (', { fx: n.by, who: n.who }, ')'] : [])]);
    if (n.k === 'less') notes.push([{ fx: n.by, who: n.who }, ` took ${n.amount} off what `, { who: n.who }, ' took']);
    if (n.k === 'more') notes.push([{ who: n.who }, ` took ${n.amount} more (`, n.by ? { fx: n.by, who: n.who } : 'an effect', ')']);
    if (n.k === 'absorbed') notes.push([{ who: n.who }, ' took no damage', ...(n.armor || n.shield ? [': ', n.armor ? 'Armor' : '', n.armor && n.shield ? ' and ' : '', ...(n.shield ? [{ fx: 'Void Shield', who: n.who }] : []), ' stopped all of it'] : [])]);
  });

  // Nobody was where it went.
  const hit = (action.results || []).some((r) => r && r.target);
  if (!hit && !notes.length && aims.length && aims.every((a) => !first(a))) {
    notes.push([aims.some((a) => IN_LINE.includes(a.type)) ? 'Nobody was in the way' : 'Nobody to target']);
  }

  // Effects that land on a hero whose stats they can't move.
  (action.results || []).forEach((r) => {
    const tile = r && r.target && tileAt(r.target);
    (r && r.effectsApplied ? r.effectsApplied : []).forEach((name) => {
      const mods = (Object.values(EFFECTS).find((e) => e && e.name === name) || {}).modifiers || {};
      [['speed', 'lockSpeedFromEffects', 'Speed'], ['armor', 'lockArmorFromEffects', 'Armor']].forEach(([stat, flag, label]) => {
        const lock = mods[stat] && carried(tile).find((e) => e[flag]);
        if (lock) notes.push([{ fx: name, who: whoAt(r.target) }, ` can’t change `, { who: whoAt(r.target) }, `'s ${label} (`, { fx: lock.name, who: whoAt(r.target) }, ')']);
      });
    });
  });

  const seen = new Set();
  return notes.filter((n) => { const t = noteText(n); if (seen.has(t)) return false; seen.add(t); return true; });
}

// A hero that should have fallen and didn't.
export const survivedNote = (n) => [{ who: n.who }, ` would have fallen, but ${n.by === 'Undying Rage' ? 'held on with' : 'came back with'} ${n.health} Health (`, { fx: n.by, who: n.who }, ')'];

export const noteText = (parts) => parts.map((p) => (typeof p === 'string' ? p : p.fx || (p.who && p.who.name) || '')).join('');
