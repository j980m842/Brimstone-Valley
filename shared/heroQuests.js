// Hero quests: a hero that unlocks at an account level doesn't join on its
// own. When the player reaches the level the hero offers a quest, and joins
// once a game finishes it. Heroes unlocked by beating rivals have no quest.
//
// Quests are played against rivals only (never online or duels). Shared by the
// game (to show them) and the server (which decides for accounts).
//
// Kept in progress.quests: { from, done, foes }. Heroes up to level `from` came
// without a quest (players from before quests keep what they had); `done`
// lists the heroes whose quest is finished; `foes` has the rival level each
// open quest was given with: { hero: level }.
import { currentHeroName, HERO_UNLOCKS, rivalsBeatenIn, givenHeroes, heroesBefore2027, mapsBefore2027 } from './heroUnlocks.js';
import { levelFor, totalPoints } from './achievements.js';
import { COMPUTER_NAMES, RIVAL_COUNT } from './dailyChallenges.js';
import { getMap, goldText, marketGold } from './maps.js';

// Kinds of hero a quest can ask for several of. `is` reads the hero's card.
export const QUEST_GROUPS = {
  armored: { text: (n) => `${n} heroes with 2 or more Armor`, is: (h) => (h.armor || 0) >= 2 },
  slow: { text: (n) => `${n} heroes with 2 or less Speed`, is: (h) => (h.speed || 0) <= 2 },
  fast: { text: (n) => `${n} heroes with 4 or more Speed`, is: (h) => (h.speed || 0) >= 4 },
  monster: { text: (n) => `${n} monsters`, is: (h) => !!h.monster },
  mage: { text: (n) => `${n} heroes with Mage in their name`, is: (h) => /\bMage\b/.test(h.name || '') },
};

// What a quest can ask for. Everything has to happen in one game.
// The rival is never part of it: it comes from how far the player has got
// (questRival below).
//   map: on this map                           cast: one cast dealing at least
//   score: at least
//   lostMax: lose at most this many heroes     leftMax: win with at most this many standing
//   rounds: win within                         minRounds: a battle at least this long
//   ties: win priority through a tie           gold: Market team costing at most
//   with: these heroes on your team (the draft always has them, and the rival leaves them)
//   team: [group, count] of QUEST_GROUPS
// The comment on each says what ties it to the hero.
export const HERO_QUESTS = {
  'Fire Mage': { cast: 8 }, // Meteor: big spells
  Lancer: { rounds: 7 }, // a quick charge
  Alchemist: { map: 'skirmish', score: 115 }, // Elixir makes one hero of a small team count
  'Poison Mage': { with: ['Apothecary'], score: 115 }, // Poison Dagger feeds Poison Explosion
  Axeman: { cast: 8 }, // Sharpen Axe, then one big swing
  Berserker: { with: ['Inn Keeper'], score: 115 }, // Offer a Room heals what Rage costs him
  Dragonling: { minRounds: 4 }, // grows with every cast, so long battles suit it
  Elementalist: { with: ['Ice Mage'], cast: 10 }, // two whole-board spells
  Elder: { with: ['Ice Mage'], score: 115 }, // Truth hits every slowed enemy
  'Time Mage': { map: 'omens', with: ['Elder'] }, // Haste goes to the slowest ally: Elder
  Behemoth: { team: ['armored', 3], score: 115 }, // an armored bruiser
  Assassin: { map: 'queen', rounds: 5 }, // one target, quickly
  'Bounty Hunter': { map: 'market', gold: 28000 }, // works for gold
  Prisoner: { with: ['Paladin'], cast: 10 }, // Usurp ignores Armor: Paladin is who it hunts
  'Black Dragon': { with: ['Warrior'], score: 115 }, // Warrior's Monster Slayer is its counter
  'Lightning Mage': { with: ['Drunkard'], cast: 12 }, // Special Brew pays for Zeus' Wrath
  'Fallen Angel': { map: 'omens', with: ['Angel'] }, // the one it fell from
  Knight: { map: 'queen', lostMax: 2 }, // guards a Queen
  Sorceress: { with: ['Drunkard'], score: 115 }, // Special Brew pays for Energy Wave
  Nymph: { lostMax: 3 }, // heals whoever is worst off
  Vampire: { with: ['Lancer'], score: 120 }, // Javelin's Bleed feeds every Vampire spell
  'Shield Maiden': { map: 'queen', team: ['armored', 3] }, // a wall in front of the Queen
  Druid: { with: ['Apothecary'], minRounds: 5 }, // slow healing for a long battle
  Pyro: { with: ['Fire Mage', 'Alchemist'], cast: 12 }, // three Burn heroes
  Prince: { map: 'queen', with: ['Ice Mage'] }, // Slowed enemies can't answer his Duel
  Monk: { leftMax: 4 }, // Revive matters once heroes have fallen
  Giant: { with: ['Drunkard', 'Ice Mage'] }, // slowed enemies are what Hard Fall hits
  Queen: { map: 'queen', score: 125 }, // her own map
  Jester: { ties: 1 }, // tricks the turn order
  'Rock Golem': { team: ['armored', 4] }, // 4 Armor itself
  'Battle Mage': { team: ['mage', 3] },
  'Witch Doctor': { map: 'omens', with: ['Poison Mage'] }, // Toads poisons a group, then Poison Explosion
  'Stonecased King': { team: ['slow', 4] }, // starts at 0 Speed
  King: { map: 'queen', with: ['Palace Guard'], score: 115 },
  Rogue: { team: ['fast', 2], rounds: 7 },
  Ninja: { map: 'grand', with: ['Drunkard'], rounds: 7 }, // Swiftness hits slowed enemies hardest
  'Tethered Spirit': { with: ['Elder', 'Inn Keeper'] }, // cheap casters: Link gives Energy per ally cast
  Enchantress: { with: ['Archer'], cast: 12 }, // Spell Power counts three times on Multishot
  Demon: { map: 'omens', with: ['Fallen Angel'] }, // Death Pact and Retribution both hit back
  Reaper: { with: ['Fire Mage', 'Elementalist'], score: 115 }, // board damage brings enemies down to Reap's reach
  'Blood Mage': { with: ['Vampire'], cast: 8 }, // Cut's Bleed for Vampire
  'Iron Golem': { with: ['Dark Knight'] }, // Dark Knight is its hard counter
  'Nature Golem': { with: ['Nymph'], lostMax: 5 }, // both spread Spores
  'Green Dragon': { with: ['Poison Mage', 'Witch Doctor'] }, // poison on everyone
  Titan: { team: ['monster', 3] },
  Necromancer: { map: 'grand', leftMax: 3, minRounds: 5 }, // needs the fallen
  Geisha: { map: 'skirmish', lostMax: 2 }, // control in a small fight
  'Mud Golem': { minRounds: 5 }, // comes back three times
  Executioner: { with: ['Reaper'], cast: 12 }, // both finish the wounded
  Nephilim: { with: ['Angel', 'Fallen Angel'] }, // half of each
  'Bile Creature': { with: ['Pyro'], minRounds: 6 }, // Acid hits for the round number
  'Fire Golem': { with: ['Fire Mage', 'Pyro'], cast: 10 }, // eats Burns
  Summoner: { map: 'grand', lostMax: 5 }, // brings in the reserve
  Specter: { map: 'omens', with: ['Witch Doctor'] }, // curses
  'Blood Golem': { map: 'queen', with: ['Shield Maiden'], lostMax: 2 }, // both take hits for others
  Rider: { with: ['Lancer', 'Knight'], rounds: 7 }, // a cavalry charge
  Huntress: { map: 'skirmish', with: ['Warrior'] }, // monster hunters
  Samurai: { map: 'omens', score: 120 }, // honor: a clean win
};

const MAP_WORDS = { queen: 'on The Throne', skirmish: 'in Skirmish', market: 'in the Mercenary Market' };
const list = (names) => (names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}` : names[0]);
const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const num = (v) => Number(v) || 0;

// The quest as separate lines, each with its own check. `setup` lines are
// about the game that was chosen (rival, map, team), the rest about how it went.
// `rival`: the level to beat (questRival).
export function questLines(hero, rival) {
  const q = HERO_QUESTS[hero];
  if (!q) return [];
  const out = [];
  const add = (text, ok, setup = false) => out.push({ text, ok, setup });
  const names = (g) => (Array.isArray(g.heroes) ? g.heroes : []).map(currentHeroName);
  const foe = `Beat ${COMPUTER_NAMES[rival]}${rival < RIVAL_COUNT ? ' or a stronger rival' : ''}`;
  add(`${foe}${q.map ? ` ${MAP_WORDS[q.map] || `on the ${getMap(q.map).name}`}` : ''}`,
    (g) => g.mode === 'cpu' && num(g.cpuLevel) >= rival && (!q.map || (g.mapId || 'grand') === q.map), true);
  if (q.with) add(`${list(q.with)} on your team`, (g) => q.with.every((n) => names(g).includes(n)), true);
  if (q.team) {
    const [group, count] = q.team;
    add(`At least ${QUEST_GROUPS[group].text(count)} on your team`, (g, heroOf) => names(g).filter((n) => { const h = heroOf(n); return h && QUEST_GROUPS[group].is(h); }).length >= count, true);
  }
  if (q.gold) add(`Team cost ${goldText(q.gold)} gold or less`, (g) => g.marketCost != null && marketGold(g.marketCost) <= q.gold, true);
  if (q.score) add(`Score ${q.score} or more`, (g) => num(g.score) >= q.score);
  if (q.cast) add(`Deal ${q.cast} or more damage with one cast`, (g) => num(g.bestCast && g.bestCast.amount) >= q.cast);
  if (q.lostMax != null) add(`Lose no more than ${plural(q.lostMax, 'hero', 'heroes')}`, (g) => num(g.lost) <= q.lostMax);
  if (q.leftMax) add(`Win with ${q.leftMax} or fewer heroes left standing`, (g) => num(g.scoreParts && g.scoreParts.heroes) <= q.leftMax);
  if (q.rounds) add(`Win by round ${q.rounds}`, (g) => num(g.rounds) > 0 && num(g.rounds) <= q.rounds);
  if (q.minRounds) add(`Battle for at least ${q.minRounds} rounds`, (g) => num(g.rounds) >= q.minRounds);
  if (q.ties) add(`Win priority through a tie${q.ties > 1 ? ` ${q.ties} times` : ''}`, (g) => num(g.tieFlips) >= q.ties);
  return out;
}

const heroFinder = (heroes) => { const by = new Map((heroes || []).filter((h) => h && h.name).map((h) => [h.name, h])); return (n) => by.get(n); };
// ---- where a player stands ----

export function questState(progress) {
  const q = progress && progress.quests;
  if (q && typeof q.from === 'number') return { from: q.from, done: Array.isArray(q.done) ? q.done : [], foes: q.foes || {} };
  // Nothing recorded since quests began: everything up to this level is theirs.
  return { from: levelFor(totalPoints(progress)).level, done: [], foes: {} };
}

// Progress from before the 8-hero start, with the heroes and maps the player had.
export function keepOldHeroes(progress) {
  const who = { level: levelFor(totalPoints(progress)).level, rivals: rivalsBeatenIn(progress), quests: questState(progress) };
  return { ...progress, kept: heroesBefore2027(who), keptMaps: mapsBefore2027(who) };
}

// The rival a quest asks the player to beat: the highest one they had beaten
// when the hero offered it (Dimwick if none), so nobody is stuck behind a rival
// they can't beat. It stays that one while they go on to stronger rivals.
export function questRival(progress, hero) {
  return questState(progress).foes[hero] || Math.max(1, ...rivalsBeatenIn(progress));
}

// How to set up a game for a quest: the heroes the draft must have (`heroes`),
// and the kind it needs plenty of (`group`: [kind, how many]).
export function questSetup(hero, rival) {
  const q = HERO_QUESTS[hero];
  if (!q) return null;
  return { hero, rival, mapId: q.map || null, heroes: q.with || [], group: q.team ? [q.team[0], 2 * q.team[1] + 1] : null };
}

// Heroes offering a quest now, in unlock order. A hero they already have asks for nothing.
export function activeQuests(progress) {
  const { from, done } = questState(progress);
  const level = levelFor(totalPoints(progress)).level;
  const given = givenHeroes(progress);
  return HERO_UNLOCKS.filter((u) => !given.includes(u.hero) && u.level != null && HERO_QUESTS[u.hero] && u.level > from && u.level <= level && !done.includes(u.hero)).map((u) => u.hero);
}

// The quests a finished game bears on: those it completes, and those it was
// set up for but missed (right rival, map and team). Only quests offered
// before the game count, so `before` is the progress going into it.
export function questResults(before, game, heroes) {
  if (!game || game.mode !== 'cpu') return [];
  const heroOf = heroFinder(heroes);
  return activeQuests(before).map((hero) => {
    const all = questLines(hero, questRival(before, hero));
    const fits = all.filter((l) => l.setup).every((l) => l.ok(game, heroOf));
    // "Beat ..." and "Win ..." lines aren't met by a loss, whatever else was.
    const lines = all.map((l) => ({ text: l.text, ok: !!l.ok(game, heroOf) && (!!game.won || !/^(Beat|Win (by|with)) /.test(l.text)) }));
    return { hero, done: !!game.won && lines.every((l) => l.ok), fits, lines };
  }).filter((r) => r.done || r.fits);
}

// `after` with the quests this game finished added, and the rival noted for
// each quest that's open.
export function completeQuests(before, after, game, heroes) {
  const won = questResults(before, game, heroes).filter((r) => r.done).map((r) => r.hero);
  const { from, done } = questState(after);
  const next = { ...after, quests: { from, done: [...new Set([...done, ...won])] } };
  const old = new Set(activeQuests(before));
  const foes = Object.fromEntries(activeQuests(next).map((h) => [h, questRival(old.has(h) ? before : after, h)]));
  return { ...next, quests: { ...next.quests, foes } };
}
