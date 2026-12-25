// Today's daily challenge, and the player's streak.
// Accounts: the server keeps the streak (in their achievements). Guests: kept
// on this device only.
import { HEROES } from '../heroes.js';
import { challengeForDay, dayKey, completes, addDaily, currentStreak, doneToday } from '../../shared/dailyChallenges.js';
import { isSignedIn, cachedAchievements } from '../achievements/achievementsClient.js';
import { earnedOpenLevel } from '../ai/rivalLadder.js';
import { unlockedMaps } from '../unlocks/heroUnlocksClient.js';

const GUEST_KEY = 'bv-daily-guest';
export const DAILY_EVENT = 'bv-daily';

export const draftableHeroNames = () => HEROES.filter((h) => h && h.name && h.draftable !== false).map((h) => h.name);
// Rivals above the highest one this player has reached aren't asked for. The
// skeleton key doesn't change the challenge (the server works it out the same way).
const maxRival = () => { try { return earnedOpenLevel(); } catch (e) { return 8; } };
const maps = () => { try { return [...unlockedMaps({ earnedOnly: true })]; } catch (e) { return null; } };
export const todaysChallenge = (date = new Date()) => challengeForDay(dayKey(date), draftableHeroNames(), { maxRival: maxRival(), maps: maps() });

const readGuest = () => { try { return JSON.parse(localStorage.getItem(GUEST_KEY) || 'null') || {}; } catch (e) { return {}; } };
const writeGuest = (p) => { try { localStorage.setItem(GUEST_KEY, JSON.stringify(p)); } catch (e) { /* ignore */ } };
const tell = () => { try { window.dispatchEvent(new Event(DAILY_EVENT)); } catch (e) { /* ignore */ } };

// { daily } progress: the account's (last copy from the server) or the guest's.
export function dailyProgress() {
  if (isSignedIn()) return ((cachedAchievements() || {}).progress) || {};
  return readGuest();
}

// What to show: today's challenge, whether it's done, and the streak.
export function dailyStatus(date = new Date()) {
  const today = dayKey(date);
  const p = dailyProgress();
  return {
    challenge: todaysChallenge(date),
    done: doneToday(p, today),
    streak: currentStreak(p, today),
    best: (p.daily && p.daily.best) || 0,
    total: (p.daily && p.daily.total) || 0,
    guest: !isSignedIn(),
  };
}

// After a game: does it finish today's challenge? (For accounts the server
// decides and saves it; this is the guest's copy and the offline guess.)
export function checkGameLocally(game, { milestone = false, save = false } = {}) {
  const today = game && game.day ? game.day : dayKey();
  const challenge = challengeForDay(today, draftableHeroNames(), { maxRival: maxRival(), maps: maps() });
  const before = dailyProgress();
  const wasDone = doneToday(before, today);
  const done = completes(challenge, { ...game, milestone });
  let after = before;
  if (done && !wasDone) after = addDaily(before, today);
  if (save && done && !wasDone) { writeGuest(after); tell(); }
  return {
    day: today, text: challenge.text, done: done || wasDone, justDone: done && !wasDone,
    streak: (after.daily && after.daily.streak) || 0, best: (after.daily && after.daily.best) || 0,
  };
}

export const notifyDailyChanged = tell;
