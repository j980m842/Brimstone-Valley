// Bug reports: the "Report a bug" form, and errors the game sends by itself.
//
// Screens that know about a game in progress (the battle, the draft) register
// a function that describes it; a report sent while that screen is open
// carries the whole picture: boards, the last round's steps and the log.
// Reports go to the duel server (server/bugReports.js).
import { SERVER_URL } from '../utils/serverUrl.js';
import { APP_BUILD } from '../versionCheck.js';
import { getIdentity } from '../online/asyncApi.js';
import { getPlayMode, getPlaySpeed, getLogDetail } from '../playbackSettings.js';

const URL_BUGS = `${SERVER_URL}/bugs`;
// The server takes up to 1.5 MB; leave room.
const MAX_GAME_BYTES = 1100 * 1024;

// ---- What the current screen can tell us ----
const contexts = new Map(); // name -> () => object
let screenName = 'menu';

export function registerBugContext(name, describe) {
  contexts.set(name, describe);
  return () => { if (contexts.get(name) === describe) contexts.delete(name); };
}
export function setBugScreen(name) { screenName = name || 'menu'; }
export function hasGameContext() { return contexts.size > 0; }

// ---- Recent errors, kept for the next report ----
const recentErrors = [];
const remember = (kind, message, stack) => {
  recentErrors.push({ at: Date.now(), kind, message: String(message || '').slice(0, 500), stack: String(stack || '').slice(0, 1500) });
  if (recentErrors.length > 20) recentErrors.shift();
};

function clientInfo() {
  const w = typeof window !== 'undefined' ? window : null;
  let uiScale = null;
  try { uiScale = localStorage.getItem('uiScale'); } catch (e) { /* ignore */ }
  return {
    build: APP_BUILD,
    page: w ? `${w.location.origin}${w.location.pathname}` : null,
    userAgent: typeof navigator !== 'undefined' ? navigator.userAgent : null,
    language: typeof navigator !== 'undefined' ? navigator.language : null,
    screen: w ? { w: w.screen?.width, h: w.screen?.height, vw: w.innerWidth, vh: w.innerHeight, dpr: w.devicePixelRatio } : null,
    standalone: !!(w && w.matchMedia && w.matchMedia('(display-mode: standalone)').matches),
    electron: !!(w && w.electronAPI && w.electronAPI.isElectron),
    uiScale,
    playMode: getPlayMode(),
    playSpeed: getPlaySpeed(),
    logDetail: getLogDetail(),
    mode: screenName,
    time: new Date().toISOString(),
  };
}

function playerInfo() {
  const who = getIdentity();
  return who ? { id: who.id, name: who.name || null } : null; // never the secret
}

// Everything the open screens know about the game, trimmed to fit.
export function collectGame() {
  if (!contexts.size) return null;
  const out = {};
  for (const [name, describe] of contexts) {
    try { out[name] = describe(); } catch (e) { out[name] = { failed: String(e && e.message) }; }
  }
  return fitGame(out);
}

// Big reports lose the board copies inside each replayed step first, then
// older log lines; the step list itself (what happened, in order) is kept.
function fitGame(game) {
  const size = (v) => { try { return JSON.stringify(v).length; } catch (e) { return Infinity; } };
  if (size(game) <= MAX_GAME_BYTES) return game;
  const slim = JSON.parse(JSON.stringify(game));
  const notes = [];
  Object.values(slim).forEach((g) => {
    const steps = g && g.lastRound && Array.isArray(g.lastRound.steps) ? g.lastRound.steps : null;
    if (steps) {
      steps.forEach((s, i) => { if (i > 0 && i < steps.length - 1 && s && s.state) delete s.state; });
      notes.push('board copies inside last-round steps removed (first and last kept)');
    }
  });
  if (size(slim) > MAX_GAME_BYTES) {
    Object.values(slim).forEach((g) => { if (g && Array.isArray(g.combatLog)) g.combatLog = g.combatLog.slice(-60); });
    notes.push('combat log cut to the last 60 lines');
  }
  if (size(slim) > MAX_GAME_BYTES) {
    Object.values(slim).forEach((g) => { if (g && g.lastRound && Array.isArray(g.lastRound.steps)) g.lastRound.steps.forEach((s) => { if (s) delete s.state; }); });
    notes.push('all board copies inside steps removed');
  }
  slim._trimmed = notes;
  return slim;
}

async function post(body) {
  const r = await fetch(URL_BUGS, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
  let data = null;
  try { data = await r.json(); } catch (e) { /* not json */ }
  if (!r.ok || !data || !data.ok) throw new Error((data && data.error) || `Could not send (${r.status})`);
  return data;
}

// The form. includeGame: attach the game on screen (if any).
export async function sendBugReport({ description, contact = '', includeGame = true }) {
  return post({
    kind: 'player',
    description: String(description || '').slice(0, 4000),
    contact: String(contact || '').slice(0, 200),
    player: playerInfo(),
    client: clientInfo(),
    game: includeGame ? collectGame() : null,
    recentErrors: recentErrors.slice(),
  });
}

// ---- Errors the game sends by itself ----
// A few per session at most, the same one only once, never while developing.
const MAX_AUTO_PER_SESSION = 5;
let autoSent = 0;
const autoSeen = new Set();
const isDev = (() => { try { return !!import.meta.env.DEV; } catch (e) { return false; } })();

// Noise that isn't the game's fault.
const IGNORED = [/ResizeObserver loop/i, /Script error\.?$/i, /Load failed$/i, /Failed to fetch/i, /NetworkError/i, /play\(\) request was interrupted/i, /The play\(\) request/i, /NotAllowedError/i, /AbortError/i];

export function reportError(error, source = '') {
  const message = String((error && error.message) || error || 'Unknown error');
  const stack = String((error && error.stack) || '');
  remember('error', message, stack);
  if (isDev || IGNORED.some((re) => re.test(message))) return;
  const key = `${message}|${stack.slice(0, 300)}`;
  if (autoSeen.has(key) || autoSent >= MAX_AUTO_PER_SESSION) return;
  autoSeen.add(key);
  autoSent += 1;
  let game = null;
  try { game = collectGame(); } catch (e) { /* keep going without it */ }
  post({
    kind: 'error',
    error: { message, stack, source: String(source || '').slice(0, 300) },
    player: playerInfo(),
    client: clientInfo(),
    game,
    recentErrors: recentErrors.slice(),
  }).catch(() => { /* offline: nothing to do */ });
}

let installed = false;
export function installErrorReporting() {
  if (installed || typeof window === 'undefined') return;
  installed = true;
  window.addEventListener('error', (e) => {
    // Missing images and sounds also fire here, without an error object.
    if (!e || !e.error) return;
    reportError(e.error, `${e.filename || ''}:${e.lineno || ''}:${e.colno || ''}`);
  });
  window.addEventListener('unhandledrejection', (e) => {
    const r = e && e.reason;
    if (!r) return;
    reportError(r instanceof Error ? r : new Error(String(r)), 'unhandled promise');
  });
  // console.error lines go into the next report, but aren't sent alone.
  const orig = console.error.bind(console);
  console.error = (...args) => {
    try { remember('console', args.map((a) => (a instanceof Error ? a.message : (typeof a === 'string' ? a : (() => { try { return JSON.stringify(a); } catch (e) { return String(a); } })()))).join(' ')); } catch (e) { /* ignore */ }
    orig(...args);
  };
}
