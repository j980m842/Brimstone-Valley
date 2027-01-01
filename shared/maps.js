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
export const MARKET_BUDGET = 30;
export const MIN_PRICE = 3;
export const MAX_PRICE = 7;
export const MARKET_TEAM_SIZE = 7;
// Gold per hero, 3-7, set from simulated win rates (scripts/hero-winrates.mjs,
// 100 games per hero): each fifth of heroes by win rate costs 1 more gold.
// Rerun the script with more games to update them.
export const HERO_PRICES = {
  "Alchemist": 5,
  "Angel": 4,
  "Apothecary": 5,
  "Arcane Mage": 4,
  "Archer": 3,
  "Assassin": 5,
  "Axeman": 3,
  "Battle Mage": 7,
  "Behemoth": 5,
  "Berserker": 5,
  "Bile Creature": 7,
  "Blacksmith": 7,
  "Blood Golem": 5,
  "Blood Mage": 6,
  "Bounty Hunter": 3,
  "Cleric": 3,
  "Dark Knight": 3,
  "Dark Mage": 5,
  "Demon": 6,
  "Black Dragon": 6,
  "Dragonling": 6,
  "Druid": 4,
  "Drunkard": 7,
  "Elder": 3,
  "Elementalist": 4,
  "Enchantress": 3,
  "Executioner": 5,
  "Fallen Angel": 6,
  "Fire Golem": 6,
  "Fire Mage": 7,
  "Geisha": 3,
  "Giant": 5,
  "Green Dragon": 5,
  "Huntress": 6,
  "Ice Mage": 6,
  "Inn Keeper": 4,
  "Iron Golem": 5,
  "Jester": 3,
  "King": 3,
  "Knight": 3,
  "Lancer": 5,
  "Lightning Mage": 4,
  "Monk": 5,
  "Mud Golem": 4,
  "Nature Golem": 7,
  "Necromancer": 4,
  "Nephilim": 6,
  "Ninja": 7,
  "Nymph": 4,
  "Palace Guard": 4,
  "Paladin": 3,
  "Poison Mage": 5,
  "Priest": 6,
  "Prince": 3,
  "Prisoner": 6,
  "Pyro": 7,
  "Reaper": 7,
  "Rider": 6,
  "Rock Golem": 4,
  "Rogue": 4,
  "Samurai": 3,
  "Shield Maiden": 7,
  "Sorceress": 6,
  "Specter": 7,
  "Stonecased King": 7,
  "Summoner": 6,
  "Tethered Spirit": 5,
  "Thief": 4,
  "Time Mage": 3,
  "Tinkerer": 4,
  "Titan": 5,
  "Troll": 7,
  "Vampire": 7,
  "Warrior": 6,
  "Water Golem": 3,
  "Werewolf": 7,
  "Witch Doctor": 4,
};
export const DEFAULT_PRICE = 5;
export const priceOf = (heroName) => HERO_PRICES[heroName] || DEFAULT_PRICE;
export const teamCost = (names) => (names || []).reduce((n, name) => n + priceOf(name), 0);

// Checks a market team (hero names): { ok, cost, error }.
export function checkMarketTeam(names, heroNames = null) {
  const list = Array.isArray(names) ? names : [];
  const cost = teamCost(list);
  if (list.length !== MARKET_TEAM_SIZE) return { ok: false, cost, error: `Pick ${MARKET_TEAM_SIZE} heroes` };
  if (new Set(list).size !== list.length) return { ok: false, cost, error: 'Each hero can be hired once' };
  if (heroNames && list.some((n) => !heroNames.has(n))) return { ok: false, cost, error: 'Unknown hero' };
  if (cost > MARKET_BUDGET) return { ok: false, cost, error: `Over budget (${cost}/${MARKET_BUDGET} gold)` };
  return { ok: true, cost };
}

// A team for the computer: the best-rated heroes it can afford, with some variety.
export function randomMarketTeam(heroNames, rnd = Math.random) {
  const pool = [...heroNames].filter((n) => n !== QUEEN_NAME);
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
  return pool.filter((n) => priceOf(n) === 1).slice(0, MARKET_TEAM_SIZE);
}

// ---- which maps come up ----
export function pickMap(enabledIds, { marketReady = false, rnd = Math.random } = {}) {
  const ok = (enabledIds && enabledIds.length ? enabledIds : ['grand'])
    .filter((id) => MAP_IDS.includes(id) && (id !== 'market' || marketReady));
  const list = ok.length ? ok : ['grand'];
  return list[Math.floor(rnd() * list.length)];
}
