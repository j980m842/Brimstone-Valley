// Which maps can come up in a normal game, and your Mercenary Market team.
import { MAP_IDS, checkMarketTeam, teamCost, pickMap, randomMarketTeam, HERO_PRICES } from '../../shared/maps.js';
import { HEROES } from '../heroes.js';
import { currentHeroName } from '../../shared/heroUnlocks.js';
import { unlockedHeroes, unlockedMaps } from '../unlocks/heroUnlocksClient.js';

const ENABLED_KEY = 'bv-maps-enabled';
const MARKET_KEY = 'bv-market-team';
export const MAPS_EVENT = 'bv-maps-changed';

const heroNames = () => new Set(HEROES.filter((h) => h && h.draftable !== false).map((h) => h.name));
const tell = () => { try { window.dispatchEvent(new Event(MAPS_EVENT)); } catch (e) { /* ignore */ } };

// Turned on in Maps (all by default), and only maps the player has unlocked.
export function getEnabledMaps() {
  const have = unlockedMaps();
  try {
    const v = JSON.parse(localStorage.getItem(ENABLED_KEY) || 'null');
    if (Array.isArray(v)) return v.filter((id) => MAP_IDS.includes(id) && have.has(id));
  } catch (e) { /* ignore */ }
  return MAP_IDS.filter((id) => have.has(id));
}
// Maps for duels with a friend: the unlocked ones, and Grand Battlefield
// from the very start.
export const playableMapIds = () => { const have = unlockedMaps(); return MAP_IDS.filter((id) => id === 'grand' || have.has(id)); };
// The map Random uses when every map is turned off.
export const fallbackMapId = () => (unlockedMaps().has('grand') ? 'grand' : 'skirmish');
export function setMapEnabled(id, on) {
  let saved = null;
  try { saved = JSON.parse(localStorage.getItem(ENABLED_KEY) || 'null'); } catch (e) { /* ignore */ }
  // Keep the choices for maps still locked (so they come on when unlocked).
  const now = new Set(Array.isArray(saved) ? saved : MAP_IDS);
  if (on) now.add(id); else now.delete(id);
  const list = MAP_IDS.filter((m) => now.has(m));
  try { localStorage.setItem(ENABLED_KEY, JSON.stringify(list)); } catch (e) { /* ignore */ }
  tell();
}

// Heroes in a team that are locked (hired while the skeleton key was unlocked).
const lockedIn = (names) => { const have = unlockedHeroes(); return names.filter((n) => !have.has(n)); };

const savedMarketTeam = () => { const v = JSON.parse(localStorage.getItem(MARKET_KEY) || 'null'); return Array.isArray(v) ? v.map(currentHeroName) : v; };

export function getMarketTeam() {
  try {
    const v = savedMarketTeam();
    if (Array.isArray(v) && checkMarketTeam(v, heroNames()).ok && !lockedIn(v).length) return v;
  } catch (e) { /* ignore */ }
  return null;
}
// A saved team that no longer passes (e.g. prices changed): why, or null.
export function savedMarketTeamProblem() {
  try {
    const v = savedMarketTeam();
    if (!Array.isArray(v)) return null;
    const check = checkMarketTeam(v, heroNames());
    const locked = check.ok ? lockedIn(v) : [];
    if (locked.length) return `Your saved team has heroes you haven't unlocked: ${locked.join(', ')}. Hire it again.`;
    return check.ok ? null : `Hero prices changed, so your saved team no longer fits: ${check.error}. Hire it again.`;
  } catch (e) { return null; }
}
export function setMarketTeam(names) {
  try {
    if (names && names.length) localStorage.setItem(MARKET_KEY, JSON.stringify(names));
    else localStorage.removeItem(MARKET_KEY);
  } catch (e) { /* ignore */ }
  tell();
}

// The map for a new normal game, and what it needs.
export function chooseMapForNewGame() {
  const team = getMarketTeam();
  const enabled = getEnabledMaps();
  // Only the Market turned on and no team hired leaves nothing to pick from.
  const usable = enabled.filter((id) => id !== 'market' || team);
  const mapId = pickMap(usable.length ? usable : [fallbackMapId()], { marketReady: !!team });
  return gameSetupForMap(mapId);
}

// A new game on this map (the Market needs your hired team; null without one).
export function gameSetupForMap(mapId) {
  const team = getMarketTeam();
  if (mapId !== 'market') return { mapId };
  if (!team) return null;
  // The computer hires from the heroes the player has unlocked too, or takes
  // the same team when those can't make another.
  const have = unlockedHeroes();
  const hired = randomMarketTeam(Object.keys(HERO_PRICES).filter((n) => heroNames().has(n) && have.has(n)));
  const ai = hired.length === team.length ? hired : [...team];
  return { mapId, marketTeams: { player1: team, player2: ai, cost: { player1: teamCost(team), player2: teamCost(ai) } } };
}
