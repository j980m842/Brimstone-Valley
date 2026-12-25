// Hero unlocks: everyone starts with STARTER_HEROES and unlocks the rest in a
// set order, one hero for each level gained and one for beating each rival
// for the first time. Shared by the game and the server.

export const STARTER_HEROES = [
  'Lancer', 'Axeman', 'Archer', 'Drunkard', 'Blacksmith', 'Paladin', 'Sorceress',
  'Angel', 'Thief', 'Inn Keeper', 'Prisoner', 'Elder', 'Ice Mage', 'Warrior',
];

// The order heroes unlock in. { level: n } is reaching account level n;
// { rival: n } is the first win against the rival of level n (1 Dimwick ... 11 The Magi).
export const HERO_UNLOCKS = [
  { hero: 'Fire Mage', level: 2 },
  { hero: 'Apothecary', level: 3 },
  { hero: 'Cleric', rival: 1 },
  { hero: 'Alchemist', level: 4 },
  { hero: 'Poison Mage', level: 5 },
  { hero: 'Palace Guard', rival: 2 },
  { hero: 'Berserker', level: 6 },
  { hero: 'Dragonling', level: 7 },
  { hero: 'Tinkerer', rival: 3 },
  { hero: 'Elementalist', level: 8 },
  { hero: 'Time Mage', level: 9 },
  { hero: 'Water Golem', rival: 4 },
  { hero: 'Behemoth', level: 10 },
  { hero: 'Assassin', level: 11 },
  { hero: 'Arcane Mage', rival: 5 },
  { hero: 'Bounty Hunter', level: 12 },
  { hero: 'Dragon', level: 13 },
  { hero: 'Troll', rival: 6 },
  { hero: 'Lightning Mage', level: 14 },
  { hero: 'Fallen Angel', level: 15 },
  { hero: 'Dark Knight', rival: 7 },
  { hero: 'Knight', level: 16 },
  { hero: 'Nymph', level: 17 },
  { hero: 'Dark Mage', rival: 8 },
  { hero: 'Vampire', level: 18 },
  { hero: 'Shield Maiden', level: 19 },
  { hero: 'Priest', rival: 9 },
  { hero: 'Druid', level: 20 },
  { hero: 'Pyro', level: 21 },
  { hero: 'Werewolf', rival: 10 },
  { hero: 'Prince', level: 22 },
  { hero: 'Monk', level: 23 },
  { hero: 'Giant', rival: 11 },
  // Each new rival takes the next hero in this pattern (level, level, rival),
  // and every later level unlock moves down one.
  ...[
    'Queen', 'Jester', 'Rock Golem', 'Battle Mage', 'Witch Doctor', 'Stonecased King', 'King',
    'Rogue', 'Ninja', 'Tethered Spirit', 'Enchantress', 'Demon', 'Reaper', 'Blood Mage', 'Iron Golem',
    'Nature Golem', 'Green Dragon', 'Titan', 'Necromancer', 'Geisha', 'Mud Golem', 'Executioner', 'Nephilim',
    'Bile Creature', 'Fire Golem', 'Summoner', 'Specter', 'Blood Golem', 'Rider', 'Huntress', 'Samurai',
  ].map((hero, i) => ({ hero, level: 24 + i })),
];

export const UNLOCK_BY_HERO = Object.fromEntries(HERO_UNLOCKS.map((u) => [u.hero, u]));

// The heroes a player has: { level, rivals: iterable of beaten rival levels, all,
// quests: { from, done } }. Heroes that come at a level also need their quest
// finished, unless that level is `from` or lower (shared/heroQuests.js).
// all: every hero (the skeleton key). Heroes not on either list (new ones) are open.
export function unlockedHeroNames({ level = 1, rivals = [], all = false, quests = null } = {}) {
  const beaten = new Set([...(rivals || [])].map(Number));
  const quested = (u) => !quests || u.level <= quests.from || quests.done.includes(u.hero);
  const out = new Set(STARTER_HEROES);
  for (const u of HERO_UNLOCKS) {
    if (all || (u.level != null && level >= u.level && quested(u)) || (u.rival != null && beaten.has(u.rival))) out.add(u.hero);
  }
  return out;
}

export function isHeroUnlocked(name, have) {
  if (!name) return false;
  if (STARTER_HEROES.includes(name)) return true;
  if (!UNLOCK_BY_HERO[name]) return true; // not part of the unlock order
  return have.has(name);
}

// Rival levels beaten according to account progress ({ cpu: { level: { wins } } }).
export function rivalsBeatenIn(progress) {
  const cpu = (progress && progress.cpu) || {};
  return Object.keys(cpu).filter((lv) => cpu[lv] && cpu[lv].wins > 0).map(Number);
}

// Maps unlock on the same events as the first heroes. Everyone starts with
// Grand Battlefield.
export const STARTER_MAPS = ['grand'];
export const MAP_UNLOCKS = [
  { map: 'skirmish', level: 2 },
  { map: 'queen', level: 3 },
  { map: 'omens', rival: 1 },
  { map: 'market', level: 4 },
];
export const MAP_UNLOCK_BY_ID = Object.fromEntries(MAP_UNLOCKS.map((u) => [u.map, u]));

export function unlockedMapIds({ level = 1, rivals = [], all = false } = {}) {
  const beaten = new Set([...(rivals || [])].map(Number));
  const out = new Set(STARTER_MAPS);
  for (const u of MAP_UNLOCKS) {
    if (all || (u.level != null && level >= u.level) || (u.rival != null && beaten.has(u.rival))) out.add(u.map);
  }
  return out;
}
