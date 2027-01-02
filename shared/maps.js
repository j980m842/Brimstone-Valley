// Maps: the same game with a twist. Shared by the game and the server.
//
// Tile numbers below are seat-relative and follow book order: 1-3 is your
// Front row, 4-6 the Middle, 7-9 the Back; 5 is the center.

export const MAPS = [
  {
    id: 'grand',
    name: 'Grand Battlefield',
    short: 'The standard game.',
    about: 'The classic draft and battle: 5 heroes on the board, 2 in reserve, bans before every pick.',
    tint: null,
  },
  {
    id: 'omens',
    name: 'Shrine of Omens',
    short: 'A blessed tile and a cursed tile on each board, moving in a fixed pattern.',
    about: 'Each round, the hero on your glowing Blessing tile gets +2 Spell Power, and the hero on your Curse tile gets -2 Spell Power and -2 Armor (Armor can\u2019t go below 0), for that round. These are map effects: they take the hero\u2019s first effect slot (counting toward the 4-effect limit) and spells can\u2019t remove them. The tiles move in the same 15-round pattern every game (it repeats after round 15). The next round\u2019s tiles are lightly shaded, so you can plan your moves.',
    tint: 'rgba(120, 80, 200, 0.28)',
  },
  {
    id: 'skirmish',
    name: 'Skirmish',
    short: '4 heroes each, no reserves.',
    about: 'A short draft of 4 heroes each, all on the board, with no reserve tiles. Every hero counts.',
    tint: 'rgba(40, 120, 70, 0.26)',
  },
  {
    id: 'queen',
    name: 'The Throne',
    short: 'Protect your Queen. Slay theirs to win.',
    about: 'Both sides start with a Queen on the center tile, with Armor Up (+2 Armor). Draft 4 more heroes, no reserves. The first side to kill the other Queen wins.',
    tint: 'rgba(200, 150, 40, 0.24)',
  },
  {
    id: 'market',
    name: 'Mercenary Market',
    short: 'Hire your team beforehand, then place it.',
    about: 'Build your team of 7 in the Maps menu with a fixed budget of gold. When the game starts there is no draft, only placement: you take turns placing your own heroes in the usual draft order. Both sides can have the same hero.',
    tint: 'rgba(170, 110, 40, 0.26)',
  },
];
export const MAP_IDS = MAPS.map((m) => m.id);
export const getMap = (id) => MAPS.find((m) => m.id === id) || MAPS[0];

// ---- team size and draft order ----

const SNAKE = ['player1', 'player2', 'player2', 'player1', 'player1', 'player2', 'player2', 'player1', 'player1', 'player2', 'player2', 'player1', 'player1', 'player2'];

// How many heroes each side places: { main, reserve, total }.
export function teamSize(mapId) {
  if (mapId === 'skirmish') return { main: 4, reserve: 0, total: 4 };
  if (mapId === 'queen') return { main: 5, reserve: 0, total: 5, preplaced: 1 };
  return { main: 5, reserve: 2, total: 7 };
}
export const hasReserves = (mapId) => teamSize(mapId).reserve > 0;

// With this many heroes to draft from, there aren't enough for bans as well as picks.
export function tooFewForBans(heroCount, mapId) {
  const size = teamSize(mapId);
  const picks = 2 * (size.total - (size.preplaced || 0));
  return heroCount < 2 * picks + 2;
}

// The draft as a list of { type: 'ban'|'pick', player }.
export function draftActions(mapId, { noBans = false } = {}) {
  const size = teamSize(mapId);
  const picks = SNAKE.slice(0, 2 * (size.total - (size.preplaced || 0)));
  const bans = !noBans && mapId !== 'market';
  const out = [];
  for (const p of picks) {
    if (bans) out.push({ type: 'ban', player: p === 'player1' ? 'player2' : 'player1' });
    out.push({ type: 'pick', player: p });
  }
  return out;
}

// ---- The Throne ----
export const QUEEN_NAME = 'Queen';
export const QUEEN_TILE_INDEX = 4; // the center, for both sides

// ---- Shrine of Omens ----
// [blessing tile, curse tile] for rounds 1-15, then it repeats.
export const OMENS_PATTERN = [
  [5, 1], [2, 9], [3, 7], [6, 4], [9, 2],
  [8, 3], [7, 5], [4, 6], [1, 8], [2, 5],
  [5, 3], [8, 1], [9, 4], [6, 7], [3, 8],
];
const P1_TILE_TO_INDEX = [2, 5, 8, 1, 4, 7, 0, 3, 6]; // tile n -> index
const P2_TILE_TO_INDEX = [6, 3, 0, 7, 4, 1, 8, 5, 2];
export const tileToIndex = (tile, side) => (side === 'player2' || side === 'p2' ? P2_TILE_TO_INDEX : P1_TILE_TO_INDEX)[tile - 1];

// The omen tiles for a round (1-based): { blessing, curse } as board indexes per side.
export function omensForRound(round) {
  const r = Math.max(1, Number(round) || 1);
  const [b, c] = OMENS_PATTERN[(r - 1) % OMENS_PATTERN.length];
  return {
    round: r,
    tiles: { blessing: b, curse: c },
    player1: { blessing: tileToIndex(b, 'player1'), curse: tileToIndex(c, 'player1') },
    player2: { blessing: tileToIndex(b, 'player2'), curse: tileToIndex(c, 'player2') },
  };
}

export const OMEN_EFFECTS = {
  blessing: { name: 'Blessing', image: '/images/effects/Holy Fervor.webp', kind: 'buff', duration: 1, modifiers: { spellPower: 2 }, description: 'Map effect (Shrine of Omens): +2 Spell Power this round. Takes your first effect slot and can\u2019t be removed.', _omen: 'blessing', _mapEffect: true },
  curse: { name: 'Omen Curse', image: '/images/effects/Curse.webp', kind: 'debuff', duration: 1, modifiers: { spellPower: -2, armor: -2 }, description: 'Map effect (Shrine of Omens): -2 Spell Power and -2 Armor this round (Armor can\u2019t go below 0). Takes your first effect slot and can\u2019t be removed.', _omen: 'curse', _mapEffect: true },
};

// ---- Mercenary Market ----
export const MARKET_BUDGET = 30000;
export const MIN_PRICE = 2000;
export const MAX_PRICE = 6000;
export const MARKET_TEAM_SIZE = 7;
// Gold per hero, 2,000-6,000, by how strong the hero is in games between two
// Prof. Locktes: the weakest costs 2,000, the strongest 6,000.
export const HERO_PRICES = {
  "Alchemist": 4300,
  "Angel": 4600,
  "Apothecary": 4200,
  "Arcane Mage": 4200,
  "Archer": 4200,
  "Assassin": 4800,
  "Axeman": 4700,
  "Battle Mage": 4600,
  "Behemoth": 4400,
  "Berserker": 4600,
  "Bile Creature": 4600,
  "Black Dragon": 3900,
  "Blacksmith": 5200,
  "Blood Golem": 2500,
  "Blood Mage": 5000,
  "Bounty Hunter": 4200,
  "Cleric": 3900,
  "Dark Knight": 4200,
  "Dark Mage": 4000,
  "Demon": 5100,
  "Dragonling": 4900,
  "Druid": 5000,
  "Drunkard": 4200,
  "Elder": 4200,
  "Elementalist": 5000,
  "Enchantress": 4600,
  "Executioner": 4800,
  "Fallen Angel": 4700,
  "Fire Golem": 5400,
  "Fire Mage": 4000,
  "Geisha": 4000,
  "Giant": 4800,
  "Green Dragon": 3100,
  "Huntress": 4000,
  "Ice Mage": 4000,
  "Inn Keeper": 2600,
  "Iron Golem": 3300,
  "Jester": 4200,
  "King": 2800,
  "Knight": 5000,
  "Lancer": 5100,
  "Lightning Mage": 3600,
  "Monk": 4200,
  "Mud Golem": 4700,
  "Nature Golem": 4300,
  "Necromancer": 3900,
  "Nephilim": 4800,
  "Ninja": 3600,
  "Nymph": 4300,
  "Palace Guard": 4300,
  "Paladin": 4400,
  "Poison Mage": 4000,
  "Priest": 4600,
  "Prince": 4400,
  "Prisoner": 4300,
  "Pyro": 4800,
  "Queen": 5400,
  "Reaper": 5100,
  "Rider": 4000,
  "Rock Golem": 4300,
  "Rogue": 5600,
  "Samurai": 4600,
  "Shield Maiden": 4900,
  "Sorceress": 3900,
  "Specter": 4800,
  "Stonecased King": 6000,
  "Summoner": 3300,
  "Tethered Spirit": 3800,
  "Thief": 4900,
  "Time Mage": 2000,
  "Tinkerer": 3400,
  "Titan": 4800,
  "Troll": 4400,
  "Vampire": 5700,
  "Warrior": 5600,
  "Water Golem": 4200,
  "Werewolf": 5500,
  "Witch Doctor": 4000,
};
export const DEFAULT_PRICE = 4400;
export const priceOf = (heroName) => HERO_PRICES[heroName] || DEFAULT_PRICE;
export const teamCost = (names) => (names || []).reduce((n, name) => n + priceOf(name), 0);
export const goldText = (n) => Number(n || 0).toLocaleString('en-US');
// Costs saved before prices went from 3-7 to 2,000-6,000 (a 28 is now 28,000).
export const marketGold = (cost) => { const n = Number(cost) || 0; return n > 0 && n < 1000 ? n * 1000 : n; };
// The least gold that hires `count` of these heroes.
export const cheapestFill = (names, count) => names.map(priceOf).sort((a, b) => a - b).slice(0, Math.max(0, count)).reduce((n, p) => n + p, 0);

// Checks a market team (hero names): { ok, cost, error }.
export function checkMarketTeam(names, heroNames = null) {
  const list = Array.isArray(names) ? names : [];
  const cost = teamCost(list);
  if (list.length !== MARKET_TEAM_SIZE) return { ok: false, cost, error: `Pick ${MARKET_TEAM_SIZE} heroes` };
  if (new Set(list).size !== list.length) return { ok: false, cost, error: 'Each hero can be hired once' };
  if (heroNames && list.some((n) => !heroNames.has(n))) return { ok: false, cost, error: 'Unknown hero' };
  if (cost > MARKET_BUDGET) return { ok: false, cost, error: `Over budget (${goldText(cost)} / ${goldText(MARKET_BUDGET)} gold)` };
  return { ok: true, cost };
}

// A team for the computer: random heroes it can afford.
export function randomMarketTeam(heroNames, rnd = Math.random) {
  const pool = [...heroNames];
  for (let tries = 0; tries < 400; tries += 1) {
    const shuffled = pool.slice().sort(() => rnd() - 0.5);
    const team = [];
    let gold = MARKET_BUDGET;
    for (const name of shuffled) {
      if (team.length >= MARKET_TEAM_SIZE) break;
      const left = MARKET_TEAM_SIZE - team.length - 1;
      if (priceOf(name) + left * MIN_PRICE <= gold) { team.push(name); gold -= priceOf(name); }
    }
    if (team.length === MARKET_TEAM_SIZE) return team;
  }
  return pool.sort((a, b) => priceOf(a) - priceOf(b)).slice(0, MARKET_TEAM_SIZE);
}

// ---- which maps come up ----
export function pickMap(enabledIds, { marketReady = false, rnd = Math.random } = {}) {
  const ok = (enabledIds && enabledIds.length ? enabledIds : ['grand'])
    .filter((id) => MAP_IDS.includes(id) && (id !== 'market' || marketReady));
  const list = ok.length ? ok : ['grand'];
  return list[Math.floor(rnd() * list.length)];
}
