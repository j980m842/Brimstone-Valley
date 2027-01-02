// Hero unlocks: everyone starts with STARTER_HEROES and unlocks the rest in a
// set order, one hero for each level gained and one for beating each rival
// for the first time. Shared by the game and the server.
import { teamSize } from './maps.js';

// Heroes who were renamed. Saved progress from before still says the old name:
// it's turned into the new one wherever it's read.
const RENAMED = { Dragon: 'Black Dragon' }; // January 2027
export const currentHeroName = (name) => (Object.hasOwn(RENAMED, name) ? RENAMED[name] : name);
const currentNames = (list) => (Array.isArray(list) ? [...new Set(list.map(currentHeroName))] : list);
export function renameHeroes(progress) {
  if (!progress || typeof progress !== 'object') return progress;
  const p = { ...progress };
  if (p.heroWins) {
    p.heroWins = {};
    for (const [name, n] of Object.entries(progress.heroWins)) p.heroWins[currentHeroName(name)] = (p.heroWins[currentHeroName(name)] || 0) + n;
  }
  if (p.bought) p.bought = { ...p.bought, ...(p.bought.heroes ? { heroes: currentNames(p.bought.heroes) } : {}) };
  if (p.kept) p.kept = currentNames(p.kept);
  if (p.quests) {
    p.quests = { ...p.quests };
    if (p.quests.done) p.quests.done = currentNames(p.quests.done);
    if (p.quests.foes) p.quests.foes = Object.fromEntries(Object.entries(p.quests.foes).map(([name, v]) => [currentHeroName(name), v]));
  }
  return p;
}

export const STARTER_HEROES = ['Warrior', 'Drunkard', 'Archer', 'Ice Mage', 'Paladin', 'Palace Guard', 'Apothecary', 'Angel'];

// Everyone else, in the order they unlock.
const ORDER = [
  'Fire Mage', 'Lancer', 'Cleric', 'Alchemist', 'Poison Mage', 'Thief',
  'Dragonling', 'Axeman', 'Inn Keeper', 'Berserker', 'Elementalist', 'Blacksmith',
  'Elder', 'Time Mage', 'Tinkerer', 'Behemoth', 'Assassin', 'Water Golem',
  'Bounty Hunter', 'Prisoner', 'Arcane Mage', 'Black Dragon', 'Lightning Mage', 'Troll',
  'Fallen Angel', 'Knight', 'Dark Knight', 'Sorceress', 'Nymph', 'Dark Mage',
  'Vampire', 'Shield Maiden', 'Priest', 'Druid', 'Pyro', 'Werewolf',
  'Prince', 'Monk', 'Giant', 'Queen', 'Jester', 'Rock Golem',
  'Battle Mage', 'Witch Doctor', 'Stonecased King', 'King', 'Rogue', 'Ninja',
  'Tethered Spirit', 'Enchantress', 'Demon', 'Reaper', 'Blood Mage', 'Iron Golem',
  'Nature Golem', 'Green Dragon', 'Titan', 'Necromancer', 'Geisha', 'Mud Golem',
  'Executioner', 'Nephilim', 'Bile Creature', 'Fire Golem', 'Summoner', 'Specter',
  'Blood Golem', 'Rider', 'Huntress', 'Samurai',
];
const RIVALS = 13; // 1 Dimwick ... 13 Prof. Lockte; a new rival adds one here

// Who unlocks when: two heroes by level, then one by rival, and so on until the
// rivals run out; the rest by level. { level: n } is reaching account level n;
// { rival: n } is the first win against the rival of level n.
const schedule = (names, rivals = RIVALS) => names.map((hero, i) => {
  const rival = Math.floor(i / 3) + 1;
  if (rival > rivals) return { hero, level: 2 + i - rivals };
  return i % 3 === 2 ? { hero, rival } : { hero, level: 2 + i - (rival - 1) };
});
export const HERO_UNLOCKS = schedule(ORDER);

export const UNLOCK_BY_HERO = Object.fromEntries(HERO_UNLOCKS.map((u) => [u.hero, u]));

// The heroes a player has: { level, rivals: iterable of beaten rival levels, all,
// quests: { from, done } }. Heroes that come at a level also need their quest
// finished, unless that level is `from` or lower (shared/heroQuests.js).
// given: heroes they have anyway (givenHeroes below).
// all: every hero (the skeleton key). Heroes not on either list (new ones) are open.
const namesFrom = (starters, unlocks, { level = 1, rivals = [], all = false, quests = null, given = [] }) => {
  const beaten = new Set([...(rivals || [])].map(Number));
  const quested = (u) => !quests || u.level <= quests.from || quests.done.includes(u.hero);
  const out = new Set([...starters, ...given]);
  for (const u of unlocks) {
    if (all || (u.level != null && level >= u.level && quested(u)) || (u.rival != null && beaten.has(u.rival))) out.add(u.hero);
  }
  return out;
};
export const unlockedHeroNames = (who = {}) => namesFrom(STARTER_HEROES, HERO_UNLOCKS, who);

// Heroes a player has whatever their level: bought with gold (shared/gold.js),
// or kept from before everyone started with 8 heroes.
export const givenHeroes = (progress) => [...((progress && progress.bought && progress.bought.heroes) || []), ...((progress && progress.kept) || [])];

// Until January 2027 everyone started with 14 heroes, the first 6 of ORDER
// among them, and the rest unlocked sooner. Players from then keep what they
// had: this is who that was (there were 13 rivals then), saved once as
// progress.kept.
const OLD_START = [...STARTER_HEROES, ...ORDER.slice(0, 6)];
export const heroesBefore2027 = (who) => [...namesFrom(OLD_START, schedule(ORDER.slice(6), 13), who)];

// Who a player had when there were 14 rivals (until January 2027).
export const heroesWith14Rivals = (who) => namesFrom(STARTER_HEROES, schedule(ORDER, 14), who);

export const ownHeroesOnly = (mapId) => mapId === 'omens' || mapId === 'market';

// The heroes a draft on this map uses: a player's own, or the ones two players
// share. When they can't fill both teams, the next heroes in the unlock order
// are lent for that game. Shrine of Omens and the Market never lend.
export function withLentHeroes(names, mapId) {
  const out = new Set(names);
  const need = ownHeroesOnly(mapId) ? 0 : 2 * teamSize(mapId).total;
  for (const n of [...STARTER_HEROES, ...ORDER]) {
    if (out.size >= need) break;
    out.add(n);
  }
  return [...out];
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

// Everyone starts with Skirmish. Grand Battlefield and The Throne come early and
// lend heroes (withLentHeroes). The last two are played only with heroes of your
// own, so they open at a number of heroes. Duels with a friend can use Grand
// Battlefield from the start.
export const STARTER_MAPS = ['skirmish'];
export const MAP_UNLOCKS = [
  { map: 'grand', level: 2 },
  { map: 'queen', level: 3 },
  { map: 'omens', heroes: 14 },
  { map: 'market', heroes: 16 },
];
export const MAP_UNLOCK_BY_ID = Object.fromEntries(MAP_UNLOCKS.map((u) => [u.map, u]));

// heroes: how many the player has. kept: maps from before these rules (mapsBefore2027).
export function unlockedMapIds({ level = 1, heroes = 0, kept = [], all = false } = {}) {
  const out = new Set([...STARTER_MAPS, ...kept]);
  for (const u of MAP_UNLOCKS) {
    if (all || (u.level != null && level >= u.level) || (u.heroes != null && heroes >= u.heroes)) out.add(u.map);
  }
  return out;
}
export const mapsBefore2027 = ({ level, rivals }) => [...(rivals.includes(1) ? ['omens'] : []), ...(level >= 4 ? ['market'] : [])];
