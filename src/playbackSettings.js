import React from 'react';
// Battle playback settings, kept in this browser.
//   mode  'full'  : swipe to advance every event, round-start effects and energy included
//         'smart' : round-start effects and energy play by themselves, then swipe per action
//         'auto'  : plays straight through (the original behavior)
//   speed 0.25x to 5x, scales every wait in the battle animation
export const PLAY_MODES = ['full', 'smart', 'auto'];
export const MIN_PLAY_SPEED = 0.25;
export const MAX_PLAY_SPEED = 5;
// The battle screen's fast play button: plays straight through at this speed.
export const FAST_PLAY_SPEED = 10;
// How long to hold that button to turn fast play on.
export const FAST_PLAY_HOLD_MS = 2000;
const EVENT = 'bv-playback-settings';

// In the Tower, fast play stays on from battle to battle until it is turned off.
export function getTowerFastPlay() {
  try { return localStorage.getItem('towerFastPlay') === 'on'; } catch (e) { return false; }
}
export function setTowerFastPlay(on) {
  try { localStorage.setItem('towerFastPlay', on ? 'on' : 'off'); } catch (e) { /* ignore */ }
}

export function getPlayMode() {
  try {
    const v = localStorage.getItem('battlePlayMode');
    return PLAY_MODES.includes(v) ? v : 'smart';
  } catch (e) { return 'smart'; }
}

export function getPlaySpeed() {
  try {
    const v = Number(localStorage.getItem('battlePlaySpeed'));
    return Number.isFinite(v) && v > 0 ? Math.min(MAX_PLAY_SPEED, Math.max(MIN_PLAY_SPEED, v)) : 1;
  } catch (e) { return 1; }
}

export function setPlayMode(mode) {
  if (!PLAY_MODES.includes(mode)) return;
  try { localStorage.setItem('battlePlayMode', mode); } catch (e) { /* ignore */ }
  window.dispatchEvent(new Event(EVENT));
}

export function setPlaySpeed(speed) {
  const v = Math.min(MAX_PLAY_SPEED, Math.max(MIN_PLAY_SPEED, Number(speed) || 1));
  try { localStorage.setItem('battlePlaySpeed', String(v)); } catch (e) { /* ignore */ }
  window.dispatchEvent(new Event(EVENT));
}

export function onPlaybackSettingsChange(cb) {
  const handler = () => cb({ mode: getPlayMode(), speed: getPlaySpeed() });
  window.addEventListener(EVENT, handler);
  window.addEventListener('storage', handler);
  return () => {
    window.removeEventListener(EVENT, handler);
    window.removeEventListener('storage', handler);
  };
}

// Combat log detail: 'simple' (one short line per event) or 'robust'
// (also why: damage math, how targets and ties were decided, priority).
export const LOG_DETAILS = ['simple', 'robust'];
const LOG_EVENT = 'bv-log-detail';
export function getLogDetail() {
  try {
    const v = localStorage.getItem('combatLogDetail');
    return LOG_DETAILS.includes(v) ? v : 'simple';
  } catch (e) { return 'simple'; }
}
export function setLogDetail(v) {
  if (!LOG_DETAILS.includes(v)) return;
  try { localStorage.setItem('combatLogDetail', v); } catch (e) { /* ignore */ }
  window.dispatchEvent(new Event(LOG_EVENT));
}
export function useLogDetail() {
  const [v, setV] = React.useState(getLogDetail);
  React.useEffect(() => {
    const h = () => setV(getLogDetail());
    window.addEventListener(LOG_EVENT, h);
    window.addEventListener('storage', h);
    return () => { window.removeEventListener(LOG_EVENT, h); window.removeEventListener('storage', h); };
  }, []);
  return v;
}

// Spell animation traces: the green and red lines that follow each spell on
// the board. On unless the player turns them off.
const TRACES_EVENT = 'bv-spell-traces';
export function getSpellTraces() {
  try { return localStorage.getItem('spellTraces') !== 'off'; } catch (e) { return true; }
}
export function setSpellTraces(on) {
  try { localStorage.setItem('spellTraces', on ? 'on' : 'off'); } catch (e) { /* ignore */ }
  window.dispatchEvent(new Event(TRACES_EVENT));
}
export function useSpellTraces() {
  const [on, setOn] = React.useState(getSpellTraces);
  React.useEffect(() => {
    const h = () => setOn(getSpellTraces());
    window.addEventListener(TRACES_EVENT, h);
    window.addEventListener('storage', h);
    return () => { window.removeEventListener(TRACES_EVENT, h); window.removeEventListener('storage', h); };
  }, []);
  return on;
}
