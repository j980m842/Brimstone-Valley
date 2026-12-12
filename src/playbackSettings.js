// Battle playback settings, kept in this browser.
//   mode  'full'  : swipe to advance every event, round-start effects and energy included
//         'smart' : round-start effects and energy play by themselves, then swipe per action
//         'auto'  : plays straight through (the original behavior)
//   speed 0.25x to 5x, scales every wait in the battle animation
export const PLAY_MODES = ['full', 'smart', 'auto'];
export const MIN_PLAY_SPEED = 0.25;
export const MAX_PLAY_SPEED = 5;
const EVENT = 'bv-playback-settings';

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
