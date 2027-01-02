// Sends game results and story progress for signed-in players, keeping them
// on the device until the server has them (no signal, server asleep...).
// Guests' progress is kept on this device only (for their level and heroes).
import { getIdentity, getAchievements, sendGameResult, sendStoryProgress, buyWithGold, enterSkeletonKey, setSkeletonKey } from '../online/asyncApi.js';
import { addGame, addProgress, compareProgress, currentProgress } from '../../shared/achievements.js';
import { renameHeroes } from '../../shared/heroUnlocks.js';
import { completeQuests, questResults, keepOldHeroes } from '../../shared/heroQuests.js';
import { buy, goldFor, heroGold, augmentGold, boughtBy } from '../../shared/gold.js';
import { AUGMENTS } from '../tower/augments.js';
import { HEROES } from '../heroes.js';
import { earnedOpenLevel } from '../ai/rivalLadder.js';
import { checkGameLocally, notifyDailyChanged, dailyProgress } from '../daily/dailyClient.js';

const PENDING_KEY = 'bv-achievements-pending';
const GUEST_KEY = 'bv-guest-progress';
const CACHE_KEY = 'bv-achievements-cache';
export const ACHIEVEMENTS_EVENT = 'bv-achievements';

export const isSignedIn = () => { const who = getIdentity(); return !!(who && who.username); };

const readJson = (key, fallback) => { try { const v = JSON.parse(localStorage.getItem(key) || 'null'); return v == null ? fallback : v; } catch (e) { return fallback; } };
const writeJson = (key, v) => { try { localStorage.setItem(key, JSON.stringify(v)); } catch (e) { /* ignore */ } };

// Last progress the server sent, per account (shown while offline).
export const cachedAchievements = () => {
  const who = getIdentity();
  const c = readJson(CACHE_KEY, null);
  if (!c || !who || c.username !== who.username || !c.view) return null;
  // Copies saved before the skeleton key could be locked have no hasKey: locked.
  const view = { ...c.view, progress: currentProgress(c.view.progress) };
  return view.hasKey ? view : { ...view, unlockAll: false };
};
const remember = (view) => {
  const who = getIdentity();
  if (!who || !view || !view.progress) return;
  const before = cachedAchievements();
  const createdAt = typeof view.createdAt === 'number' ? view.createdAt : (before && typeof before.createdAt === 'number' ? before.createdAt : null);
  writeJson(CACHE_KEY, { username: who.username, view: { progress: view.progress, level: view.level, titles: view.titles, title: view.title, createdAt, unlockAll: !!view.unlockAll, hasKey: !!view.hasKey } });
  try { window.dispatchEvent(new Event(ACHIEVEMENTS_EVENT)); } catch (e) { /* ignore */ }
};

// Once per device: a guest who played when everyone started with 14 heroes keeps
// the heroes they had.
const START_KEY = 'bv-start-8';
if (!readJson(START_KEY, null)) {
  writeJson(START_KEY, 1);
  const old = readJson(GUEST_KEY, null);
  if (old && old.games) writeJson(GUEST_KEY, keepOldHeroes(renameHeroes(old)));
}

// A guest's progress on this device, with their daily challenge streak.
export const guestProgress = () => {
  const p = currentProgress(readJson(GUEST_KEY, {}) || {});
  let daily = null;
  try { daily = (dailyProgress() || {}).daily || null; } catch (e) { /* ignore */ }
  return daily ? { ...p, daily } : p;
};

// The skeleton key (Settings), for testers: while it's unlocked every hero, map,
// rival and mode is open. An account has to enter the key once; after that it
// can be locked and unlocked freely. Both throw with the server's message.
export const skeletonKeyOpen = () => !!(isSignedIn() && (cachedAchievements() || {}).unlockAll);
export const hasSkeletonKey = () => !!(isSignedIn() && (cachedAchievements() || {}).hasKey);
export async function applyUnlockKey(key) { remember(await enterSkeletonKey(key)); }
export async function setSkeletonKeyOpen(open) { remember(await setSkeletonKey(open)); }

// This player's progress: the account's last copy, or the guest's on this device.
export const myProgress = () => (isSignedIn() ? ((cachedAchievements() || {}).progress || {}) : guestProgress());

// Buys { hero } or { augment } for good. Throws with what to tell the player.
export async function buyForGold(what) {
  if (isSignedIn()) {
    await flushPending(); // gold from games not sent yet
    remember(await buyWithGold(what));
    return;
  }
  const [kind, id, price] = what.hero ? ['heroes', what.hero, heroGold(what.hero)] : ['augments', what.augment, augmentGold(AUGMENTS[what.augment])];
  const saved = currentProgress(readJson(GUEST_KEY, {}) || {});
  if (boughtBy(saved, kind).includes(id)) return;
  const r = buy(saved, kind, id, price);
  if (r.error) throw new Error(r.error);
  writeJson(GUEST_KEY, r.progress);
  try { window.dispatchEvent(new Event(ACHIEVEMENTS_EVENT)); } catch (e) { /* ignore */ }
}

export async function loadAchievements() {
  const view = await getAchievements();
  remember(view);
  return view;
}

const pending = () => { const p = readJson(PENDING_KEY, null); return p && typeof p === 'object' ? { games: Array.isArray(p.games) ? p.games : [], progress: p.progress || null, username: p.username || null } : { games: [], progress: null, username: null }; };
const savePending = (p) => writeJson(PENDING_KEY, p);

// Sends whatever is waiting. Safe to call any time.
export async function flushPending() {
  if (!isSignedIn()) return;
  const who = getIdentity();
  let p = pending();
  if (p.username && p.username !== who.username) return; // someone else's; wait for them
  while (p.games.length) {
    const r = await sendGameResult(p.games[0]);
    remember(r);
    p = pending(); p.games.shift(); savePending(p);
  }
  if (p.progress) {
    const sent = JSON.stringify(p.progress);
    const r = await sendStoryProgress(p.progress);
    remember(r);
    // Something newer may have been added while this was on its way.
    p = pending();
    if (JSON.stringify(p.progress) === sent) { p.progress = null; savePending(p); }
  }
}

// A finished game. Returns what to show: { saved, quests, changes, levelBefore, levelAfter, guest }.
export async function recordGame(game) {
  if (!game || !game.gameId) return null;
  // A rival this player hasn't reached (opened with the skeleton key): nothing
  // about the game counts, win or lose, even if it's finished after locking.
  if (game.mode === 'cpu' && game.cpuLevel > earnedOpenLevel()) return { notCounted: true };
  if (!isSignedIn()) {
    // Guests: kept on this device (the daily streak is kept by dailyClient).
    const before = guestProgress();
    const added = completeQuests(before, addGame(before, game), game, HEROES);
    const { daily: _d, ...toSave } = added;
    writeJson(GUEST_KEY, toSave);
    const milestone = compareProgress(before, added).changes.some((c) => c.reached.length > 0);
    const daily = checkGameLocally(game, { milestone, save: true });
    const shown = compareProgress(before, guestProgress());
    try { window.dispatchEvent(new Event(ACHIEVEMENTS_EVENT)); } catch (e) { /* ignore */ }
    return { guest: true, saved: false, gold: goldFor(game), daily, quests: questResults(before, game, HEROES), ...shown };
  }
  const who = getIdentity();
  const p = pending();
  if (!p.games.some((g) => g.gameId === game.gameId)) p.games.push(game);
  p.username = who.username;
  savePending(p);
  const before = (cachedAchievements() || {}).progress || {};
  const quests = questResults(before, game, HEROES);
  try {
    // Anything older first, then this game.
    const older = p.games.filter((g) => g.gameId !== game.gameId);
    for (const g of older) { const r = await sendGameResult(g); remember(r); }
    const r = await sendGameResult(game);
    remember(r);
    savePending({ ...pending(), games: [] });
    notifyDailyChanged();
    return { saved: true, gold: r.duplicate ? 0 : goldFor(game), daily: r.daily || null, quests, changes: r.changes, levelBefore: r.levelBefore, levelAfter: r.levelAfter, title: r.title };
  } catch (e) {
    // Shown from the copy on this device; sent next time.
    const shown = compareProgress(before, addGame(before, game));
    const milestone = shown.changes.some((c) => c.reached.length > 0);
    return { saved: false, offline: true, gold: goldFor(game), quests, daily: checkGameLocally(game, { milestone }), ...shown };
  }
}

// Tower / Relic Hunt / Trial progress. Fire and forget.
export function recordProgress(update) {
  if (!isSignedIn() || !update) return;
  const who = getIdentity();
  const p = pending();
  p.progress = addProgress(p.progress || {}, update);
  p.username = who.username;
  savePending(p);
  flushPending().catch(() => { /* sent next time */ });
}
