// Gold: saved up from games against rivals and other players (a game pays its
// score, win or lose) and spent on things that are yours for good: heroes you
// haven't unlocked yet, and the Tower's stronger augments. Shared by the
// server (accounts) and the game (guests).
//
// In a player's progress: { gold, goldEarned, bought: { heroes: [names], augments: [ids] } }.
import { COUNTING_MODES } from './dailyChallenges.js';

export const GOLD_PRICES = [2000, 3000, 4000];

// Heroes by how many words are on their card: the third with the fewest costs
// the least. scripts/hero-gold.mjs makes these lists, and checks them after a
// card's text changes.
export const HERO_GROUPS = [
  ['Angel', 'Apothecary', 'Archer', 'Assassin', 'Axeman', 'Behemoth', 'Blacksmith', 'Dark Knight', 'Drunkard', 'Elder', 'Elementalist', 'Fallen Angel', 'Huntress', 'Ice Mage', 'Inn Keeper', 'Knight', 'Lancer', 'Paladin', 'Prisoner', 'Rider', 'Samurai', 'Sorceress', 'Thief', 'Time Mage', 'Troll', 'Water Golem'],
  ['Alchemist', 'Arcane Mage', 'Battle Mage', 'Bounty Hunter', 'Cleric', 'Dark Mage', 'Black Dragon', 'Giant', 'Jester', 'King', 'Lightning Mage', 'Monk', 'Ninja', 'Nymph', 'Poison Mage', 'Priest', 'Prince', 'Pyro', 'Queen', 'Rock Golem', 'Rogue', 'Shield Maiden', 'Vampire', 'Warrior', 'Werewolf', 'Witch Doctor'],
  ['Berserker', 'Bile Creature', 'Blood Golem', 'Blood Mage', 'Demon', 'Dragonling', 'Druid', 'Enchantress', 'Executioner', 'Fire Golem', 'Fire Mage', 'Geisha', 'Green Dragon', 'Iron Golem', 'Mud Golem', 'Nature Golem', 'Necromancer', 'Nephilim', 'Palace Guard', 'Reaper', 'Specter', 'Stonecased King', 'Summoner', 'Tethered Spirit', 'Tinkerer', 'Titan'],
];
const PRICE_BY_HERO = Object.fromEntries(HERO_GROUPS.flatMap((names, i) => names.map((n) => [n, GOLD_PRICES[i]])));
export const heroGold = (name) => (Object.hasOwn(PRICE_BY_HERO, name) ? PRICE_BY_HERO[name] : GOLD_PRICES[1]);

// Tower augments: common and uncommon ones are everyone's.
export const AUGMENT_GOLD = { rare: 300, epic: 400, legendary: 500 };
export const augmentGold = (aug) => AUGMENT_GOLD[aug.tier] || 0; // 0: free

// What a finished game pays. Tower and Relic Hunt battles don't.
export function goldFor(game) {
  if (!game || !COUNTING_MODES.includes(game.mode)) return 0;
  return Math.max(0, Math.floor(Number(game.score) || 0));
}

export const goldOf = (progress) => (progress && progress.gold) || 0;
export const boughtBy = (progress, kind) => {
  const list = progress && progress.bought && progress.bought[kind];
  return Array.isArray(list) ? list : [];
};

// Buys one thing: kind 'heroes' | 'augments'. Returns { progress } with the gold
// taken, or { error }. The caller has checked it exists and isn't owned.
export function buy(progress, kind, id, price) {
  const have = goldOf(progress);
  if (have < price) return { error: `You need ${(price - have).toLocaleString('en-US')} more gold` };
  const bought = (progress && progress.bought) || {};
  return { progress: { ...progress, gold: have - price, bought: { ...bought, [kind]: [...boughtBy(progress, kind), id] } } };
}
