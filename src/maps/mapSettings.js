// Which maps can come up in a normal game, and your Mercenary Market team.
import { MAP_IDS, checkMarketTeam, teamCost, pickMap, randomMarketTeam, HERO_PRICES } from '../../shared/maps.js';
import { HEROES } from '../heroes.js';
import { usesStarterHeroes } from '../experience.js';
import { TRIAL_HERO_NAMES } from '../trial/trialHeroes.js';

const ENABLED_KEY = 'bv-maps-enabled';
const MARKET_KEY = 'bv-market-team';
export const MAPS_EVENT = 'bv-maps-changed';

const heroNames = () => new Set(HEROES.filter((h) => h && h.draftable !== false).map((h) => h.name));
const tell = () => { try { window.dispatchEvent(new Event(MAPS_EVENT)); } catch (e) { /* ignore */ } };

export function getEnabledMaps() {
  try {
    const v = JSON.parse(localStorage.getItem(ENABLED_KEY) || 'null');
    if (Array.isArray(v)) return v.filter((id) => MAP_IDS.includes(id));
  } catch (e) { /* ignore */ }
  return MAP_IDS.slice(); // all on by default
}
export function setMapEnabled(id, on) {
  const now = new Set(getEnabledMaps());
  if (on) now.add(id); else now.delete(id);
  const list = MAP_IDS.filter((m) => now.has(m));
  try { localStorage.setItem(ENABLED_KEY, JSON.stringify(list)); } catch (e) { /* ignore */ }
  tell();
}

export function getMarketTeam() {
  try {
    const v = JSON.parse(localStorage.getItem(MARKET_KEY) || 'null');
    if (Array.isArray(v) && checkMarketTeam(v, heroNames()).ok) return v;
  } catch (e) { /* ignore */ }
  return null;
}
// A saved team that no longer passes (e.g. prices changed): why, or null.
export function savedMarketTeamProblem() {
  try {
    const v = JSON.parse(localStorage.getItem(MARKET_KEY) || 'null');
    if (!Array.isArray(v)) return null;
    const check = checkMarketTeam(v, heroNames());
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
  const mapId = pickMap(getEnabledMaps(), { marketReady: !!team });
  return gameSetupForMap(mapId);
}

// A new game on this map (the Market needs your hired team; null without one).
export function gameSetupForMap(mapId) {
  const team = getMarketTeam();
  if (mapId !== 'market') return { mapId };
  if (!team) return null;
  // New players: the computer hires from the 16 starting heroes too.
  const starter = usesStarterHeroes() ? new Set(TRIAL_HERO_NAMES) : null;
  const ai = randomMarketTeam(Object.keys(HERO_PRICES).filter((n) => heroNames().has(n) && (!starter || starter.has(n))));
  return { mapId, marketTeams: { player1: team, player2: ai, cost: { player1: teamCost(team), player2: teamCost(ai) } } };
}
