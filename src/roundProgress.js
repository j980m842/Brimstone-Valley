// How far into a round's playback the player got, so leaving mid-round and
// coming back picks up at the same step instead of skipping or replaying it.
// Kept on this device, one entry per match.

import { markDirty } from './online/cloudSync.js';

const PREFIX = 'bv_round_progress:';

export function loadRoundProgress(key) {
  if (!key) return null;
  try {
    const p = JSON.parse(localStorage.getItem(PREFIX + key));
    return p && Number.isFinite(p.index) ? p : null;
  } catch (e) {
    return null;
  }
}

export function saveRoundProgress(key, round, index) {
  if (!key) return;
  try { localStorage.setItem(PREFIX + key, JSON.stringify({ round, index, at: Date.now() })); } catch (e) { /* ignore */ }
  markDirty(key);
}

export function clearRoundProgress(key) {
  if (!key) return;
  try { localStorage.removeItem(PREFIX + key); } catch (e) { /* ignore */ }
  markDirty(key);
}

// The board as it stood after `count` steps of the round had played.
export function stateAfterSteps(preState, steps, count) {
  const last = count > 0 ? steps[Math.min(count, steps.length) - 1] : null;
  if (!last || !last.state) return preState;
  const s = last.state;
  const pick = {};
  ['p1Main', 'p2Main', 'p3Main', 'p1Reserve', 'p2Reserve', 'p3Reserve', 'priorityPlayer'].forEach((k) => {
    if (s[k] !== undefined) pick[k] = s[k];
  });
  return { ...preState, ...pick };
}
