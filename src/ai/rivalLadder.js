import { RIVAL_LADDER_FROM, levelSinceMerge } from '../../shared/dailyChallenges.js';
// The rival ladder: new players unlock the rivals one at a time, by beating
// the one below in Challenge Rival mode (shared/challenge.js). Level 1 (Dimwick)
// is always open.
//
// Who climbs the ladder:
//   - accounts created from LADDER_FROM on (the server says when an account
//     was made);
//   - guests on a device that had never played before LADDER_FROM.
// Everyone else keeps every rival open, as before.
//
// Wins that count: Challenge Rival games (normal duels and Trial by Fire don't
// conquer a rival). Accounts' wins are on the server (achievements); this device also
// remembers them, per account and for its guest, so unlocks show at once
// and offline.
import { COMPUTERS } from './computers.js';
import { getIdentity } from '../online/asyncApi.js';
import { cachedAchievements } from '../achievements/achievementsClient.js';

export const LADDER_FROM = RIVAL_LADDER_FROM;
const DEVICE_KEY = 'bv-rival-ladder'; // 'open' or 'ladder', decided once per device
const BEATEN_KEY = 'bv-rivals-conquered'; // { [username or '#guest']: [levels] }
const BEATEN_OF_14 = 'bv-rivals-beaten'; // the same, by the numbers from when there were 14 rivals
export const LADDER_EVENT = 'bv-rival-ladder';

const read = (k) => { try { return localStorage.getItem(k); } catch (e) { return null; } };
const write = (k, v) => { try { localStorage.setItem(k, v); } catch (e) { /* ignore */ } };

// Once per device: carry the old list over to today's numbers.
try {
  if (!read(BEATEN_KEY) && read(BEATEN_OF_14)) {
    const old = JSON.parse(read(BEATEN_OF_14)) || {};
    write(BEATEN_KEY, JSON.stringify(Object.fromEntries(Object.entries(old).map(([name, levels]) => [name, [...new Set(levels.map((lv) => levelSinceMerge(Number(lv))))]]))));
  }
} catch (e) { /* ignore */ }

// Decided the first time this version runs on a device: a device that has
// played before (finished games, Trial by Fire, saves, achievements, its
// experience choice) keeps every rival open.
const deviceMode = () => {
  let mode = read(DEVICE_KEY);
  if (mode === 'open' || mode === 'ladder') return mode;
  const played = (Number(read('bv-games-finished')) || 0) > 0
    || read('bv-trial-done') === '1'
    || !!read('bv-experience')
    || !!read('bv_single_player_saves_v2')
    || !!read('bv-achievements-cache')
    || !!read('bv_async_identity');
  mode = played ? 'open' : 'ladder';
  write(DEVICE_KEY, mode);
  return mode;
};
// Run once at start-up, before the first game can change any of the above.
deviceMode();

const who = () => {
  const id = getIdentity();
  return id && id.username ? id.username : null;
};

export function onLadder() {
  const name = who();
  if (name) {
    const view = cachedAchievements();
    // Until the server has said when the account was made, go by the device.
    if (view && typeof view.createdAt === 'number') return view.createdAt >= LADDER_FROM;
  }
  return deviceMode() === 'ladder';
}

const localBeaten = () => {
  try {
    const all = JSON.parse(read(BEATEN_KEY) || '{}') || {};
    return new Set((all[who() || '#guest'] || []).map(Number));
  } catch (e) { return new Set(); }
};

export function beatenLevels() {
  const out = localBeaten();
  if (who()) {
    const cpu = ((cachedAchievements() || {}).progress || {}).cpu || {};
    Object.keys(cpu).forEach((lv) => { if (cpu[lv] && cpu[lv].wins > 0) out.add(Number(lv)); });
  }
  return out;
}

// The highest level this player has earned (the top one when not on the ladder).
export function earnedOpenLevel() {
  if (!onLadder()) return COMPUTERS.length;
  const beaten = beatenLevels();
  let lv = 1;
  while (lv < COMPUTERS.length && beaten.has(lv)) lv += 1;
  return lv;
}

// The highest level open to play: all of them while the skeleton key is unlocked.
export const highestOpenLevel = () => (who() && (cachedAchievements() || {}).unlockAll ? COMPUTERS.length : earnedOpenLevel());

// A win that conquers a rival. Rivals
// not reached yet (played with the skeleton key) don't count.
export function noteRivalBeaten(level) {
  const lv = Number(level);
  if (!(lv >= 1 && lv <= earnedOpenLevel())) return;
  try {
    const all = JSON.parse(read(BEATEN_KEY) || '{}') || {};
    const key = who() || '#guest';
    const list = new Set((all[key] || []).map(Number));
    if (list.has(lv)) return;
    list.add(lv);
    all[key] = [...list].sort((a, b) => a - b);
    write(BEATEN_KEY, JSON.stringify(all));
  } catch (e) { return; }
  try { window.dispatchEvent(new Event(LADDER_EVENT)); } catch (e) { /* ignore */ }
}
