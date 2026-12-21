// Sends game results and story progress for signed-in players, keeping them
// on the device until the server has them (no signal, server asleep...).
// Guests' progress is kept on this device only (for their level and heroes).
import { getIdentity, getAchievements, sendGameResult, sendStoryProgress, unlockAllHeroes } from '../online/asyncApi.js';
import { addGame, addProgress, compareProgress } from '../../shared/achievements.js';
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
  return c && who && c.username === who.username ? c.view : null;
};
const remember = (view) => {
  const who = getIdentity();
  if (!who || !view || !view.progress) return;
  const before = cachedAchievements();
  const createdAt = typeof view.createdAt === 'number' ? view.createdAt : (before && typeof before.createdAt === 'number' ? before.createdAt : null);
  const unlockAll = !!(view.unlockAll || (before && before.unlockAll));
  writeJson(CACHE_KEY, { username: who.username, view: { progress: view.progress, level: view.level, titles: view.titles, title: view.title, createdAt, unlockAll } });
  try { window.dispatchEvent(new Event(ACHIEVEMENTS_EVENT)); } catch (e) { /* ignore */ }
};

// A guest's progress on this device, with their daily challenge streak.
export const guestProgress = () => {
  const p = readJson(GUEST_KEY, {}) || {};
  let daily = null;
  try { daily = (dailyProgress() || {}).daily || null; } catch (e) { /* ignore */ }
  return daily ? { ...p, daily } : p;
};

// The admin key. Returns the new view (throws with the server's message).
export async function applyUnlockKey(key) {
  const view = await unlockAllHeroes(key);
  remember(view);
  return view;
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
    const r = await sendStoryProgress(p.progress);
    remember(r);
    p = pending(); p.progress = null; savePending(p);
  }
}

// A finished game. Returns what to show: { saved, changes, levelBefore, levelAfter, guest }.
export async function recordGame(game) {
  if (!game || !game.gameId) return null;
  if (!isSignedIn()) {
    // Guests: kept on this device (the daily streak is kept by dailyClient).
    const before = guestProgress();
    const added = addGame(before, game);
    const { daily: _d, ...toSave } = added;
    writeJson(GUEST_KEY, toSave);
    const milestone = compareProgress(before, added).changes.some((c) => c.reached.length > 0);
    const daily = checkGameLocally(game, { milestone, save: true });
    const shown = compareProgress(before, guestProgress());
    try { window.dispatchEvent(new Event(ACHIEVEMENTS_EVENT)); } catch (e) { /* ignore */ }
    return { guest: true, saved: false, daily, ...shown };
  }
  const who = getIdentity();
  const p = pending();
  if (!p.games.some((g) => g.gameId === game.gameId)) p.games.push(game);
  p.username = who.username;
  savePending(p);
  const before = (cachedAchievements() || {}).progress || {};
  try {
    // Anything older first, then this game.
    const older = p.games.filter((g) => g.gameId !== game.gameId);
    for (const g of older) { const r = await sendGameResult(g); remember(r); }
    const r = await sendGameResult(game);
    remember(r);
    savePending({ ...pending(), games: [] });
    notifyDailyChanged();
    return { saved: true, daily: r.daily || null, changes: r.changes, levelBefore: r.levelBefore, levelAfter: r.levelAfter, title: r.title };
  } catch (e) {
    // Shown from the copy on this device; sent next time.
    const shown = compareProgress(before, addGame(before, game));
    const milestone = shown.changes.some((c) => c.reached.length > 0);
    return { saved: false, offline: true, daily: checkGameLocally(game, { milestone }), ...shown };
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
