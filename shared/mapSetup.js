// Sets up a new game's boards for a map (see shared/maps.js). Used when a
// game starts, on the device or on the server.
import { HEROES } from '../src/heroes.js';
import { hasReserves, QUEEN_NAME, QUEEN_TILE_INDEX } from './maps.js';

const clone = (o) => JSON.parse(JSON.stringify(o));
const heroByName = (name) => HEROES.find((h) => h && h.name === name) || null;

// state: a fresh draft state (boards, availableHeroes). marketTeams: hero
// names per side, for Mercenary Market.
export function applyMapToNewGame(state, mapId, { marketTeams = null } = {}) {
  const s = state;
  s.mapId = mapId || 'grand';
  if (!hasReserves(s.mapId)) {
    s.p1Reserve = [];
    s.p2Reserve = [];
  }
  if (s.mapId === 'queen') {
    const queen = heroByName(QUEEN_NAME);
    for (const key of ['p1Main', 'p2Main']) {
      if (!queen || !s[key] || !s[key][QUEEN_TILE_INDEX]) continue;
      const hero = clone(queen);
      hero._queen = true;
      hero.startingEffects = [...(hero.startingEffects || []), 'ArmorUp'];
      s[key][QUEEN_TILE_INDEX] = { ...s[key][QUEEN_TILE_INDEX], hero };
    }
    s.availableHeroes = (s.availableHeroes || []).filter((h) => h && h.name !== QUEEN_NAME);
  }
  if (s.mapId === 'market') {
    const teams = marketTeams || {};
    s.marketTeams = {
      player1: (teams.player1 || []).map(heroByName).filter(Boolean).map(clone),
      player2: (teams.player2 || []).map(heroByName).filter(Boolean).map(clone),
    };
    s.marketCost = { ...(teams.cost || {}) };
    s.availableHeroes = [];
  }
  return s;
}
