// Which heroes this player has unlocked (shared/heroUnlocks.js has the order),
// and which new ones they haven't been shown yet (the celebration screen).
// Accounts: their level and rival wins from the server, plus rivals beaten on
// this device. Guests: their progress on this device.
import { HEROES } from '../heroes.js';
import { getIdentity } from '../online/asyncApi.js';
import { cachedAchievements, guestProgress, myProgress, isSignedIn, skeletonKeyOpen, ACHIEVEMENTS_EVENT } from '../achievements/achievementsClient.js';
import { beatenLevels, LADDER_EVENT } from '../ai/rivalLadder.js';
import { levelFor, totalPoints } from '../../shared/achievements.js';
import { COMPUTER_NAMES } from '../../shared/dailyChallenges.js';
import { currentHeroName, unlockedHeroNames, givenHeroes, rivalsBeatenIn, HERO_UNLOCKS, UNLOCK_BY_HERO, STARTER_HEROES, STARTER_MAPS, unlockedMapIds, MAP_UNLOCKS, MAP_UNLOCK_BY_ID } from '../../shared/heroUnlocks.js';
import { boughtBy, heroGold } from '../../shared/gold.js';
import { MAP_IDS } from '../../shared/maps.js';
import { HERO_QUESTS, activeQuests, questState, questRival, questLines, questSetup } from '../../shared/heroQuests.js';

export const UNLOCKS_EVENT = 'bv-hero-unlocks';
const SEEN_KEY = 'bv-heroes-seen'; // { [username or '#guest']: [hero names shown] }

const whoKey = () => {
  const id = getIdentity();
  return id && id.username ? id.username : '#guest';
};

export function playerLevel() {
  if (isSignedIn()) {
    const view = cachedAchievements();
    if (view && view.level && typeof view.level.level === 'number') return view.level.level;
    return levelFor(totalPoints((view && view.progress) || {})).level;
  }
  return levelFor(totalPoints(guestProgress())).level;
}

const rivalsBeaten = () => {
  const progress = myProgress();
  return new Set([...beatenLevels(), ...rivalsBeatenIn(progress)]);
};

// Map ids this player has (STARTER_MAPS, then MAP_UNLOCKS).
// earnedOnly: leave out what the skeleton key opens.
export function unlockedMaps({ earnedOnly = false } = {}) {
  const have = unlockedMapIds({ level: playerLevel(), heroes: earnedHeroes().size, kept: myProgress().keptMaps, all: !earnedOnly && skeletonKeyOpen() });
  MAP_IDS.forEach((id) => { if (!MAP_UNLOCK_BY_ID[id] && !STARTER_MAPS.includes(id)) have.add(id); });
  return have;
}
export function mapUnlockNote(id) {
  const u = MAP_UNLOCK_BY_ID[id];
  if (!u) return '';
  return u.heroes != null ? `Own ${u.heroes} heroes to unlock (you have ${earnedHeroes().size})` : `Reach level ${u.level} to unlock`;
}
export function mapUnlockReason(id) {
  const u = MAP_UNLOCK_BY_ID[id];
  if (!u) return '';
  return u.heroes != null ? `For owning ${u.heroes} heroes` : `For reaching level ${u.level}`;
}

// Without what the skeleton key opens.
const earnedHeroes = () => unlockedHeroes({ earnedOnly: true });

export function unlockedHeroes({ earnedOnly = false } = {}) {
  const rivals = rivalsBeaten();
  const have = unlockedHeroNames({ level: playerLevel(), rivals, all: !earnedOnly && skeletonKeyOpen(), quests: questState(myProgress()), given: givenHeroes(myProgress()) });
  // Heroes that aren't in the unlock order at all (added later) are open.
  for (const h of HEROES) {
    if (h && h.name && h.draftable !== false && !UNLOCK_BY_HERO[h.name] && !STARTER_HEROES.includes(h.name)) have.add(h.name);
  }
  return have;
}

// Multiplayer Online opens once you've beaten the level 7 rival (Sapiento) and reached
// level 15 (or unlocked the skeleton key).
export const ONLINE_LEVEL = 15;
export const ONLINE_RIVAL = 7;
export const ONLINE_RIVAL_NAME = COMPUTER_NAMES[ONLINE_RIVAL];
export function onlineStatus() {
  const progress = isSignedIn() ? ((cachedAchievements() || {}).progress || {}) : guestProgress();
  const beatRival = new Set([...beatenLevels(), ...rivalsBeatenIn(progress)]).has(ONLINE_RIVAL);
  const level = playerLevel();
  const open = skeletonKeyOpen() || (beatRival && level >= ONLINE_LEVEL);
  return { open, beatRival, level };
}

// The draftable heroes this player can use, as hero objects.
export const unlockedHeroList = () => {
  const have = unlockedHeroes();
  return HEROES.filter((h) => h && h.name && h.draftable !== false && have.has(h.name));
};

// Heroes who have offered this player a quest that isn't finished yet.
export const questHeroes = () => (isSignedIn() && !cachedAchievements() ? [] : activeQuests(myProgress()));
// What this player's quest for a hero asks, and how its game is set up.
export const myQuestLines = (name) => questLines(name, questRival(myProgress(), name));
export const myQuestSetup = (name) => questSetup(name, questRival(myProgress(), name));
// True if this player got (or gets) the hero by finishing its quest.
export function earnedByQuest(name) {
  const u = UNLOCK_BY_HERO[name];
  return !!(u && u.level != null && HERO_QUESTS[name] && questState(myProgress()).done.includes(name));
}

export const isBought = (name) => boughtBy(myProgress(), 'heroes').includes(name);

// Why a hero unlocks: "Reached level 4" / "Beat Dimwick".
export function unlockReason(name) {
  if (isBought(name)) return `Yours for ${heroGold(name).toLocaleString()} gold`;
  const u = UNLOCK_BY_HERO[name];
  if (!u) return '';
  if (u.rival != null) return `For beating ${COMPUTER_NAMES[u.rival]} for the first time`;
  return `For reaching level ${u.level}`;
}

// What unlocks next, for "next hero" hints: [{ hero, level | rival }].
export function nextUnlocks(n = 3) {
  const have = unlockedHeroes();
  return HERO_UNLOCKS.filter((u) => !have.has(u.hero)).slice(0, n);
}

const readSeen = () => { try { return JSON.parse(localStorage.getItem(SEEN_KEY) || '{}') || {}; } catch (e) { return {}; } };
const writeSeen = (all) => { try { localStorage.setItem(SEEN_KEY, JSON.stringify(all)); } catch (e) { /* ignore */ } };

// Mark heroes as shown (no celebration for them).
export function markHeroesSeen(names) {
  const all = readSeen();
  const key = whoKey();
  const list = new Set(all[key] || []);
  names.forEach((n) => list.add(n));
  all[key] = [...list];
  writeSeen(all);
}

// Newly unlocked heroes not shown yet, in unlock order. The first time this
// player is seen, everything they already have counts as shown (no flood of
// screens for heroes they had before unlocks existed).
export function pendingUnlocks() {
  // An account's level isn't known until the server has answered once.
  if (isSignedIn() && !cachedAchievements()) return [];
  // Heroes opened by the skeleton key aren't new. Real unlocks wait until it's locked.
  if (skeletonKeyOpen()) return [];
  // Heroes by name; maps as 'map:<id>'; a hero offering a quest as 'quest:<hero>'. A hero and a map from the same
  // event come in that order.
  const all = readSeen();
  const key = whoKey();
  const have = new Set([...unlockedHeroes(), ...[...unlockedMaps()].map((id) => `map:${id}`), ...questHeroes().map((h) => `quest:${h}`)]);
  if (!all[key]) {
    all[key] = [...have];
    writeSeen(all);
    return [];
  }
  const seen = new Set(all[key].map((n) => (n.startsWith('quest:') ? `quest:${currentHeroName(n.slice(6))}` : currentHeroName(n))));
  // Maps were added after heroes: a player seen before then gets the maps
  // they already have without a screen for each.
  if (![...seen].some((n) => n.startsWith('map:'))) {
    [...have].filter((n) => n.startsWith('map:')).forEach((n) => seen.add(n));
    all[key] = [...seen];
    writeSeen(all);
  }
  // Finished quests first, then what the new level brought.
  const order = HERO_UNLOCKS.map((u) => u.hero).filter(earnedByQuest);
  HERO_UNLOCKS.forEach((u) => {
    if (!order.includes(u.hero)) order.push(u.hero);
    order.push(`quest:${u.hero}`);
    MAP_UNLOCKS.filter((m) => m.level != null && m.level === u.level).forEach((m) => order.push(`map:${m.map}`));
  });
  MAP_UNLOCKS.filter((m) => m.heroes != null).forEach((m) => order.push(`map:${m.map}`));
  return order.filter((n) => have.has(n) && !seen.has(n));
}

// Calls back whenever unlocks may have changed.
export function watchUnlocks(cb) {
  const events = [ACHIEVEMENTS_EVENT, LADDER_EVENT, UNLOCKS_EVENT, 'bv-daily', 'storage'];
  events.forEach((e) => window.addEventListener(e, cb));
  return () => events.forEach((e) => window.removeEventListener(e, cb));
}

export const notifyUnlocksChanged = () => { try { window.dispatchEvent(new Event(UNLOCKS_EVENT)); } catch (e) { /* ignore */ } };
