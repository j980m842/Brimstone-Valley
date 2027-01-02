// Talks to the server's async (play-by-turns) match API.
// This device's player identity (a random id and secret) is kept in
// localStorage so duels survive closing the app. A guest has just that; a
// player with an account also has a username and can sign in elsewhere.
import { SERVER_URL } from '../utils/serverUrl.js';
import { levelBeforeMerge } from '../../shared/dailyChallenges.js';

const IDENTITY_KEY = 'bv_async_identity';
const API = `${SERVER_URL}/async`;

export const appUrl = () => {
  if (typeof window === 'undefined') return null;
  return `${window.location.origin}${window.location.pathname}`;
};

export const getIdentity = () => {
  try {
    const raw = localStorage.getItem(IDENTITY_KEY);
    const v = raw ? JSON.parse(raw) : null;
    return v && v.id && v.secret ? v : null;
  } catch (e) {
    return null;
  }
};

export const IDENTITY_EVENT = 'bv-duel-identity';

const saveIdentity = (v) => {
  try { localStorage.setItem(IDENTITY_KEY, JSON.stringify(v)); } catch (e) {}
  try { window.dispatchEvent(new Event(IDENTITY_EVENT)); } catch (e) {}
};

export const identityToken = (who = getIdentity()) => (who ? `${who.id}.${who.secret}` : null);

export class AsyncApiError extends Error {
  constructor(message, status) {
    super(message);
    this.status = status;
  }
}

const call = async (method, path, body, { auth = true } = {}) => {
  const headers = { 'Content-Type': 'application/json' };
  if (auth) {
    const token = identityToken();
    if (!token) throw new AsyncApiError('Choose a name first', 401);
    headers.Authorization = `Bearer ${token}`;
  }
  let res;
  try {
    res = await fetch(`${API}${path}`, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body)
    });
  } catch (e) {
    throw new AsyncApiError('Can’t reach the game server right now', 0);
  }
  let data = null;
  try { data = await res.json(); } catch (e) {}
  // Not the game server answering (e.g. no server configured for this site).
  if (!data) throw new AsyncApiError('Can\u2019t reach the game server right now', 0);
  if (!res.ok || data.ok === false) {
    throw new AsyncApiError((data && data.error) || `Server error (${res.status})`, res.status);
  }
  return data;
};

// ---------- friends (accounts only) ----------
export const getFriends = () => call('GET', '/friends');
export const requestFriend = (username) => call('POST', '/friends/request', { username });
export const acceptFriend = (id) => call('POST', '/friends/accept', { id });
// Declines a request, cancels your own, or removes a friend.
export const removeFriend = (id) => call('POST', '/friends/remove', { id });

// ---------- accounts ----------
const fromSession = (data) => ({ id: data.id, secret: data.secret, name: data.name, username: data.username });

// Makes this device's player (or a new one) into an account.
export const registerAccount = async (username, password) => {
  const data = await call('POST', '/account/register', { username, password, ageOk: true }, { auth: !!getIdentity() });
  saveIdentity(fromSession(data));
  return { who: getIdentity(), recoveryCode: data.recoveryCode };
};

// Signs this device in; its guest duels join the account.
export const signIn = async (username, password) => {
  const guestToken = identityToken();
  const data = await call('POST', '/account/login', { username, password, guestToken }, { auth: false });
  saveIdentity(fromSession(data));
  return { who: getIdentity(), merged: data.merged || 0 };
};

export const resetPassword = async (username, recoveryCode, password) => {
  const guestToken = identityToken();
  const data = await call('POST', '/account/reset', { username, recoveryCode, password, guestToken }, { auth: false });
  saveIdentity(fromSession(data));
  return { who: getIdentity() };
};

export const changePassword = (current, password) => call('POST', '/account/password', { current, password });

// Deletes this player on the server for good (accounts confirm with their
// password), then this device starts over as a fresh guest.
export const deletePlayer = async (password = '') => {
  await call('POST', '/account/delete', { password });
  try { localStorage.removeItem(IDENTITY_KEY); } catch (e) {}
  try { window.dispatchEvent(new Event(IDENTITY_EVENT)); } catch (e) {}
};

// This device goes back to being a fresh guest.
export const signOut = async () => {
  try { await call('POST', '/account/logout', {}); } catch (e) { /* signed out here either way */ }
  try { localStorage.removeItem(IDENTITY_KEY); } catch (e) {}
  try { window.dispatchEvent(new Event(IDENTITY_EVENT)); } catch (e) {}
};

export const createPlayer = async (name) => {
  const data = await call('POST', '/players', { name, appUrl: appUrl() }, { auth: false });
  const who = { id: data.id, secret: data.secret, name: data.name };
  saveIdentity(who);
  return who;
};

export const renamePlayer = async (name) => {
  const data = await call('POST', '/me', { name, appUrl: appUrl() });
  const who = { ...getIdentity(), name: data.name };
  saveIdentity(who);
  return who;
};

export const checkIdentity = () => call('GET', '/me');

export const setPlayerExperience = (experience) => call('POST', '/me', { experience });

// The skeleton key (testers): entering it, then locking and unlocking it.
export const enterSkeletonKey = (key) => call('POST', '/achievements/unlock-all', { key });
export const setSkeletonKey = (open) => call('POST', '/achievements/skeleton-key', { open });

// A link that signs this same player in on another device.
export const deviceLink = () => {
  const who = getIdentity();
  if (!who) return null;
  return `${appUrl()}?player=${encodeURIComponent(`${who.id}.${who.secret}`)}&name=${encodeURIComponent(who.name || '')}`;
};

export const adoptIdentityFromToken = (token, name) => {
  const [id, secret] = String(token || '').split('.');
  if (!id || !secret) return null;
  const who = { id, secret, name: name || 'Player' };
  saveIdentity(who);
  return who;
};

// `day`: the player's own date, for today's composite scores.
export const getLeaderboard = (day) => call('GET', `/leaderboard${day ? `?day=${encodeURIComponent(day)}` : ''}`, undefined, { auth: !!getIdentity() });

export const challengeLink = (code) => `${appUrl()}?c=${encodeURIComponent(code)}`;

export const MAX_OPEN_MATCHES = 5;
export const createChallenge = async (localOpen = 0, { trial = false, maps = null, marketTeam = null, heroes = null, timer = 0 } = {}) => (await call('POST', '/challenges', { localOpen, ...(trial ? { trial: true } : { maps, marketTeam, heroes, timer }) })).match;
export const lookupChallenge = (code) => call('GET', `/challenges/${encodeURIComponent(code)}`, undefined, { auth: !!getIdentity() });
export const declineChallenge = (code) => call('POST', `/challenges/${encodeURIComponent(code)}/decline`, {}, { auth: !!getIdentity() });
// Asks a timed duel's sender to play with no timer; answerNoTimer is their reply.
export const askNoTimer = async (code, { marketTeam = null, heroes = null } = {}) => (await call('POST', `/challenges/${encodeURIComponent(code)}/no-timer`, { marketTeam, heroes })).noTimerAsk;
export const answerNoTimer = async (id, agree) => (await call('POST', `/matches/${encodeURIComponent(id)}/no-timer`, { agree })).match;
// This player has a timed duel open.
export const readyMatch = async (id) => (await call('POST', `/matches/${encodeURIComponent(id)}/ready`, {})).match;
export const acceptChallenge = async (code, localOpen = 0, { marketTeam = null, heroes = null } = {}) => (await call('POST', `/challenges/${encodeURIComponent(code)}/accept`, { localOpen, marketTeam, heroes })).match;
export const listMatches = async () => (await call('GET', '/matches')).matches;
// With since ("version:seenRound" of the view you have), returns null when
// nothing changed.
export const getMatch = async (id, since = null) => {
  const res = await call('GET', `/matches/${encodeURIComponent(id)}${since ? `?since=${encodeURIComponent(since)}` : ''}`);
  return res.unchanged ? null : res.match;
};
export const sendAction = async (id, action) => (await call('POST', `/matches/${encodeURIComponent(id)}/action`, action)).match;
export const markSeen = (id, round) => call('POST', `/matches/${encodeURIComponent(id)}/seen`, { round });
export const resignMatch = async (id) => (await call('POST', `/matches/${encodeURIComponent(id)}/resign`, {})).match;
export const hideMatch = (id) => call('POST', `/matches/${encodeURIComponent(id)}/hide`, {});
export const getPushKey = async () => (await call('GET', '/push-key', undefined, { auth: false })).publicKey;
export const savePushSubscription = (subscription) => call('POST', '/push', { subscription, appUrl: appUrl() });
export const sendTestPush = () => call('POST', '/push/test', {});

// ---------- achievements (accounts only) ----------
export const getAchievements = () => call('GET', '/achievements');
// `rival` is the rival's level by today's numbers; cpuLevel keeps the numbers from
// when there were 14, so a server not updated yet reads it right.
export const sendGameResult = (game) => call('POST', '/achievements/game', { game: game && game.rival ? { ...game, cpuLevel: levelBeforeMerge(game.rival) } : game });
export const sendStoryProgress = (progress) => call('POST', '/achievements/progress', { progress });
export const buyWithGold = (what) => call('POST', '/achievements/buy', what); // { hero } or { augment }
export const chooseTitle = (title) => call('POST', '/achievements/title', { title });
