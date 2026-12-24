// Which heroes Tower and Relic Hunt may offer: only ones this player has
// unlocked, the same rule as a game against a rival.
import { unlockedHeroList } from './heroUnlocksClient.js';

// `count` heroes to choose from. Heroes already offered (savedIds) are kept,
// so leaving the page and coming back doesn't deal a new set.
export function offerHeroes(count, { savedIds = [], excludeIds = [] } = {}) {
  const blocked = new Set(excludeIds);
  const pool = unlockedHeroList().filter((h) => !blocked.has(h.id));
  const kept = (savedIds || []).map((id) => pool.find((h) => h.id === id)).filter(Boolean).slice(0, count);
  const rest = pool.filter((h) => !kept.includes(h)).sort(() => Math.random() - 0.5);
  return [...kept, ...rest.slice(0, Math.max(0, count - kept.length))];
}

// The heroes on offer before a run starts, kept until a team is chosen.
const KEY = 'bv_run_offers';
const read = () => { try { return JSON.parse(localStorage.getItem(KEY) || '{}') || {}; } catch (e) { return {}; } };
const write = (all) => { try { localStorage.setItem(KEY, JSON.stringify(all)); } catch (e) { /* ignore */ } };

export function startingOffer(name, count, excludeIds = []) {
  const all = read();
  const heroes = offerHeroes(count, { savedIds: all[name], excludeIds });
  write({ ...all, [name]: heroes.map((h) => h.id) });
  return heroes;
}
export function clearStartingOffer(name) {
  const all = read();
  delete all[name];
  write(all);
}
