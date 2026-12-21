// The player's experience level: 'new' (the default, for guests and every
// account) or 'experienced'. While it is 'new', Trial by Fire is highlighted on
// the Play menu with "Start here"; finishing a Trial by Fire game sets it to
// 'experienced'. It can be changed back any time in Options.
// Kept on this device, and on the player's duel-server record when they have
// one, so a signed-in account carries it to other devices.
import { useEffect, useState } from 'react';
import * as asyncApi from './online/asyncApi.js';

const KEY = 'bv-experience';
const EVENT = 'bv-experience';
export const EXPERIENCE_LEVELS = ['new', 'experienced'];

const valid = (v) => EXPERIENCE_LEVELS.includes(v);

export const getExperience = () => {
  try {
    const v = localStorage.getItem(KEY);
    return valid(v) ? v : 'new';
  } catch (e) {
    return 'new';
  }
};

const setLocal = (v) => {
  try { localStorage.setItem(KEY, v); } catch (e) {}
  try { window.dispatchEvent(new Event(EVENT)); } catch (e) {}
};

export const setExperience = (v) => {
  if (!valid(v)) return;
  setLocal(v);
  if (asyncApi.getIdentity()) asyncApi.setPlayerExperience(v).catch(() => {});
};

// Brings this device in line with the player's record: the record wins when
// it has a level; a record without one takes this device's.
export const syncExperience = async () => {
  if (!asyncApi.getIdentity()) return;
  try {
    const me = await asyncApi.checkIdentity();
    if (me && valid(me.experience)) {
      if (me.experience !== getExperience()) setLocal(me.experience);
    } else {
      await asyncApi.setPlayerExperience(getExperience());
    }
  } catch (e) { /* offline: keep this device's level */ }
};

// Signing in picks up the account's level; signing out makes this device a
// fresh guest again, who starts as new.
export const watchIdentityForExperience = () => {
  const onId = () => {
    if (asyncApi.getIdentity()) syncExperience();
    else setLocal('new');
  };
  window.addEventListener(asyncApi.IDENTITY_EVENT, onId);
  return () => window.removeEventListener(asyncApi.IDENTITY_EVENT, onId);
};

export function useExperience() {
  const [level, setLevel] = useState(getExperience);
  useEffect(() => {
    const on = () => setLevel(getExperience());
    window.addEventListener(EVENT, on);
    window.addEventListener('storage', on);
    return () => {
      window.removeEventListener(EVENT, on);
      window.removeEventListener('storage', on);
    };
  }, []);
  return level;
}

// New players draft from the 16 starting heroes (the Trial by Fire set) in
// every game against the computer, until they pick Experienced in Options or
// say yes when asked after a game (from their third finished game on).
export const usesStarterHeroes = () => getExperience() === 'new';

const GAMES_KEY = 'bv-games-finished';
const TRIAL_DONE_KEY = 'bv-trial-done';
export const FULL_CAST_ASK_AFTER = 3;

export const getGamesFinished = () => {
  try { return Math.max(0, Number(localStorage.getItem(GAMES_KEY)) || 0); } catch (e) { return 0; }
};
// Call once when a game ends. Returns the new count.
export const noteGameFinished = () => {
  const n = getGamesFinished() + 1;
  try { localStorage.setItem(GAMES_KEY, String(n)); } catch (e) {}
  return n;
};
// Ask about the full hero cast after this game? Not any more: heroes are
// unlocked by levels and rivals now (src/unlocks), so the setting does nothing.
export const shouldAskFullCast = () => false;

// Finishing Trial by Fire takes the "Start here" mark off it (the hero limit stays).
export const isTrialDone = () => {
  try { return localStorage.getItem(TRIAL_DONE_KEY) === '1'; } catch (e) { return false; }
};
export const markTrialDone = () => {
  try { localStorage.setItem(TRIAL_DONE_KEY, '1'); } catch (e) {}
  try { window.dispatchEvent(new Event(EVENT)); } catch (e) {}
};

// Once played, Trial by Fire leaves the Play menu; Options can bring it back.
const SHOW_TRIAL_KEY = 'bv-show-trial';
export const getShowTrial = () => {
  try { return localStorage.getItem(SHOW_TRIAL_KEY) === '1'; } catch (e) { return false; }
};
export const setShowTrial = (on) => {
  try { localStorage.setItem(SHOW_TRIAL_KEY, on ? '1' : '0'); } catch (e) {}
  try { window.dispatchEvent(new Event(EVENT)); } catch (e) {}
};
