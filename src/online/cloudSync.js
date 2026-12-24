// Keeps a signed-in player's matches the same on every device.
//
// Games against the computer live in this browser's storage. For a player
// signed in to an account, each one is also copied to the server as it
// changes, along with how far into the round the player watched and the
// combat log; duels send their round progress and log too (the duel itself
// is already on the server). Opening the app on another device signed in to
// the same account pulls them down, so the game carries on there.
//
// Each match is sent in parts, and only the parts that changed are sent,
// so watching a round sends a few bytes per step, not the whole save.
import { getIdentity, identityToken } from './asyncApi.js';
import { SERVER_URL } from '../utils/serverUrl.js';

const API = `${SERVER_URL}/async/cloud`;
const META_KEY = 'bv_cloud_sync_v1';
const SAVES_KEY = 'bv_single_player_saves_v2';
const ROUND_PREFIX = 'bv_sp_round:';
const PROGRESS_PREFIX = 'bv_round_progress:';
const LOGS_KEY = 'bv_combat_logs_v1';
const SEND_DELAY_MS = 1500;
export const CLOUD_EVENT = 'bv-cloud-sync';

export const isSignedIn = () => {
  const who = getIdentity();
  return !!(who && who.username);
};

// ---------- what this device knows ----------
// known: key -> the server's updatedAt when this device last matched it
// sent:  key -> { part: fingerprint } of what the server holds
const readMeta = () => {
  try {
    const m = JSON.parse(localStorage.getItem(META_KEY)) || {};
    return { known: m.known || {}, sent: m.sent || {} };
  } catch (e) {
    return { known: {}, sent: {} };
  }
};
const writeMeta = (m) => {
  try { localStorage.setItem(META_KEY, JSON.stringify(m)); } catch (e) { /* ignore */ }
};

const fingerprint = (s) => {
  if (s == null) return null;
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = ((h * 33) ^ s.charCodeAt(i)) >>> 0;
  return `${s.length}:${h}`;
};

const readJson = (key, fallback) => {
  try { return JSON.parse(localStorage.getItem(key)) || fallback; } catch (e) { return fallback; }
};

// ---------- the parts of one match, as stored on this device ----------
const partsOf = (key) => {
  const [kind, id] = key.split(/:(.*)/);
  const logs = readJson(LOGS_KEY, {});
  const parts = {
    progress: localStorage.getItem(PROGRESS_PREFIX + key),
    log: logs[key] ? JSON.stringify(logs[key]) : null,
  };
  if (kind === 'sp') {
    const save = readJson(SAVES_KEY, {})[id];
    parts.save = save ? JSON.stringify(save) : null;
    parts.round = localStorage.getItem(ROUND_PREFIX + id);
  }
  return parts;
};

const setOrRemove = (storageKey, value) => {
  try {
    if (value == null) localStorage.removeItem(storageKey);
    else localStorage.setItem(storageKey, value);
  } catch (e) { /* storage full */ }
};

const applyParts = (key, parts) => {
  const [kind, id] = key.split(/:(.*)/);
  setOrRemove(PROGRESS_PREFIX + key, parts.progress ?? null);
  const logs = readJson(LOGS_KEY, {});
  if (parts.log) {
    try { logs[key] = JSON.parse(parts.log); } catch (e) { /* skip */ }
  } else {
    delete logs[key];
  }
  setOrRemove(LOGS_KEY, JSON.stringify(logs));
  if (kind === 'sp') {
    const saves = readJson(SAVES_KEY, {});
    if (parts.save) {
      try { saves[id] = JSON.parse(parts.save); } catch (e) { /* skip */ }
    } else {
      delete saves[id];
    }
    setOrRemove(SAVES_KEY, JSON.stringify(saves));
    setOrRemove(ROUND_PREFIX + id, parts.round ?? null);
  }
};

const removeLocal = (key) => applyParts(key, {});

// ---------- talking to the server ----------
const request = async (method, path, body, { keepalive = false } = {}) => {
  const token = identityToken();
  if (!token) throw new Error('Not signed in');
  const res = await fetch(`${API}${path}`, {
    method,
    keepalive,
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const data = await res.json().catch(() => null);
  if (!res.ok || !data || data.ok === false) {
    const err = new Error((data && data.error) || `Server error (${res.status})`);
    err.status = res.status;
    throw err;
  }
  return data;
};

// ---------- sending ----------
const dirty = new Set();
const deleted = new Set();
let timer = null;
let sending = null;

const flush = async ({ keepalive = false } = {}) => {
  clearTimeout(timer);
  timer = null;
  if (!isSignedIn()) { dirty.clear(); deleted.clear(); return; }
  if (sending) { await sending.catch(() => {}); }
  const keys = [...dirty];
  const gone = [...deleted];
  dirty.clear();
  deleted.clear();
  sending = (async () => {
    const meta = readMeta();
    for (const key of gone) {
      try {
        await request('DELETE', `/${encodeURIComponent(key)}`, undefined, { keepalive });
        delete meta.known[key];
        delete meta.sent[key];
      } catch (e) {
        if (e.status !== 400) deleted.add(key);
      }
    }
    for (const key of keys) {
      const parts = partsOf(key);
      const sent = meta.sent[key] || {};
      const change = {};
      Object.entries(parts).forEach(([name, value]) => {
        const fp = fingerprint(value);
        if (fp !== (sent[name] ?? null)) change[name] = value;
      });
      // A computer game whose save is gone here (finished or given up) is
      // removed there too, not kept as a stray log.
      if (key.startsWith('sp:') && !parts.save) {
        if (meta.known[key]) {
          try {
            await request('DELETE', `/${encodeURIComponent(key)}`, undefined, { keepalive });
            delete meta.known[key];
            delete meta.sent[key];
          } catch (e) { dirty.add(key); }
        }
        continue;
      }
      if (!Object.keys(change).length) continue;
      // Small enough to survive the page closing.
      const small = JSON.stringify(change).length < 60000;
      try {
        const out = await request('PUT', `/${encodeURIComponent(key)}`, { parts: change }, { keepalive: keepalive && small });
        const nextSent = { ...sent };
        Object.entries(change).forEach(([name, value]) => { nextSent[name] = fingerprint(value); });
        meta.sent[key] = nextSent;
        meta.known[key] = out.updatedAt;
      } catch (e) {
        if (e.status !== 400 && e.status !== 413) dirty.add(key);
      }
    }
    writeMeta(meta);
  })();
  try { await sending; } finally { sending = null; }
  if (dirty.size || deleted.size) schedule(15000);
};

const schedule = (ms = SEND_DELAY_MS) => {
  if (timer) return;
  timer = setTimeout(() => { flush().catch(() => {}); }, ms);
};

// Matches whose copy here is out of date: nothing from them is sent until
// the newer copy has been pulled.
const stale = new Set();

// Something about this match changed on this device.
// Tower and Relic Hunt runs live on this device only, and so do their battles.
const localOnly = (key) => /^(sp:run-|run:)/.test(String(key));

export function markDirty(key) {
  if (!key || localOnly(key) || !isSignedIn() || stale.has(key)) return;
  deleted.delete(key);
  dirty.add(key);
  schedule();
}

// This match is over or given up here: remove it everywhere.
export function markDeleted(key) {
  if (!key || localOnly(key) || !isSignedIn()) return;
  dirty.delete(key);
  deleted.add(key);
  schedule();
}

// Send everything right away (the page is closing or hiding).
export function flushNow() {
  if (!isSignedIn() || (!dirty.size && !deleted.size)) return;
  flush({ keepalive: true }).catch(() => {});
}

if (typeof window !== 'undefined') {
  window.addEventListener('pagehide', flushNow);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') flushNow();
  });
}

// Was this match played on from another device since this one last saw it?
// (A laptop reopened on a match the phone has carried on with.) If so this
// device stops sending it until it pulls the newer copy.
export async function movedOnElsewhere(key) {
  if (!key || !isSignedIn()) return false;
  if (sending) await sending.catch(() => {});
  const known = readMeta().known[key];
  if (!known) return false;
  const list = await request('GET', '');
  const item = (list.items || []).find((it) => it.key === key);
  const moved = item ? item.updatedAt !== known : true;
  if (moved) {
    stale.add(key);
    dirty.delete(key);
  }
  return moved;
}

// ---------- receiving ----------
let pulling = null;

// Brings this device up to date with the account. Returns true if anything
// here changed.
export function pull() {
  if (!isSignedIn()) return Promise.resolve(false);
  if (pulling) return pulling;
  pulling = (async () => {
    await flush().catch(() => {});
    const list = await request('GET', '');
    const meta = readMeta();
    const onServer = new Map((list.items || []).map((it) => [it.key, it.updatedAt]));
    let changed = false;
    // Gone from the account (finished or given up on another device).
    for (const key of Object.keys(meta.known)) {
      if (!onServer.has(key)) {
        removeLocal(key);
        delete meta.known[key];
        delete meta.sent[key];
        changed = true;
      }
    }
    for (const [key, updatedAt] of onServer) {
      if (meta.known[key] === updatedAt) continue;
      try {
        const item = await request('GET', `/${encodeURIComponent(key)}`);
        const parts = item.parts || {};
        applyParts(key, parts);
        const sent = {};
        ['save', 'round', 'progress', 'log'].forEach((name) => { sent[name] = fingerprint(parts[name] ?? null); });
        meta.sent[key] = sent;
        meta.known[key] = item.updatedAt;
        changed = true;
      } catch (e) { /* try again next time */ }
    }
    writeMeta(meta);
    stale.clear();
    // Computer games started here before signing in join the account.
    const saves = readJson(SAVES_KEY, {});
    Object.keys(saves).forEach((id) => {
      if (!meta.known[`sp:${id}`]) markDirty(`sp:${id}`);
    });
    if (changed) {
      try { window.dispatchEvent(new Event(CLOUD_EVENT)); } catch (e) { /* ignore */ }
    }
    return changed;
  })();
  return pulling.finally(() => { pulling = null; });
}

// Signing out: this device forgets the account's matches (they stay in the
// account).
export function forgetAccountData() {
  const meta = readMeta();
  Object.keys(meta.known).forEach(removeLocal);
  dirty.clear();
  deleted.clear();
  clearTimeout(timer);
  timer = null;
  try { localStorage.removeItem(META_KEY); } catch (e) { /* ignore */ }
}
