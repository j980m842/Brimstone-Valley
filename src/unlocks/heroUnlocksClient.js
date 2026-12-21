// Which heroes this player has unlocked (shared/heroUnlocks.js has the order),
// and which new ones they haven't been shown yet (the celebration screen).
// Accounts: their level and rival wins from the server, plus rivals beaten on
// this device. Guests: their progress on this device.
import { HEROES } from '../heroes.js';
import { getIdentity } from '../online/asyncApi.js';
import { cachedAchievements, guestProgress, isSignedIn, ACHIEVEMENTS_EVENT } from '../achievements/achievementsClient.js';
import { beatenLevels, LADDER_EVENT } from '../ai/rivalLadder.js';
import { levelFor, totalPoints } from '../../shared/achievements.js';
import { COMPUTER_NAMES } from '../../shared/dailyChallenges.js';
import { unlockedHeroNames, rivalsBeatenIn, HERO_UNLOCKS, UNLOCK_BY_HERO, STARTER_HEROES } from '../../shared/heroUnlocks.js';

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

export const hasUnlockAll = () => !!(isSignedIn() && (cachedAchievements() || {}).unlockAll);

export function unlockedHeroes() {
  const progress = isSignedIn() ? ((cachedAchievements() || {}).progress || {}) : guestProgress();
  const rivals = new Set([...beatenLevels(), ...rivalsBeatenIn(progress)]);
  const have = unlockedHeroNames({ level: playerLevel(), rivals, all: hasUnlockAll() });
  // Heroes that aren't in the unlock order at all (added later) are open.
  for (const h of HEROES) {
    if (h && h.name && h.draftable !== false && !UNLOCK_BY_HERO[h.name] && !STARTER_HEROES.includes(h.name)) have.add(h.name);
  }
  return have;
}

// Multiplayer Online opens once you've beaten Mnemos (rival 8) and reached
// level 15 (or used the admin key).
export const ONLINE_LEVEL = 15;
export const ONLINE_RIVAL = 8;
export function onlineStatus() {
  const progress = isSignedIn() ? ((cachedAchievements() || {}).progress || {}) : guestProgress();
  const beatMnemos = new Set([...beatenLevels(), ...rivalsBeatenIn(progress)]).has(ONLINE_RIVAL);
  const level = playerLevel();
  const open = hasUnlockAll() || (beatMnemos && level >= ONLINE_LEVEL);
  return { open, beatMnemos, level };
}

// The draftable heroes this player can use, as hero objects.
export const unlockedHeroList = () => {
  const have = unlockedHeroes();
  return HEROES.filter((h) => h && h.name && h.draftable !== false && have.has(h.name));
};

// Why a hero unlocks: "Reached level 4" / "Beat Dimwick".
export function unlockReason(name) {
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
  const all = readSeen();
  const key = whoKey();
  const have = unlockedHeroes();
  if (!all[key]) {
    all[key] = [...have];
    writeSeen(all);
    return [];
  }
  if (hasUnlockAll()) return [];
  const seen = new Set(all[key]);
  return HERO_UNLOCKS.map((u) => u.hero).filter((n) => have.has(n) && !seen.has(n));
}

// Calls back whenever unlocks may have changed.
export function watchUnlocks(cb) {
  const events = [ACHIEVEMENTS_EVENT, LADDER_EVENT, UNLOCKS_EVENT, 'bv-daily', 'storage'];
  events.forEach((e) => window.addEventListener(e, cb));
  return () => events.forEach((e) => window.removeEventListener(e, cb));
}

export const notifyUnlocksChanged = () => { try { window.dispatchEvent(new Event(UNLOCKS_EVENT)); } catch (e) { /* ignore */ } };
