// Friends.
//
// Only accounts (players with a username) have friends. One player sends a
// request by username; the other accepts or declines. Friends see each other's
// status: offline, online, searching for a game, or in a live game, which they
// can then watch (see the watchMatch socket event in server.js).
//
// The lists live on the player records (saved with the players file):
//   friends    : ids of accepted friends (kept on both players)
//   friendsIn  : ids that asked this player
//   friendsOut : ids this player asked
// Ids whose player is gone, or no longer has an account, are dropped
// whenever a list is read.
import express from 'express';
import { limit } from './moderation.js';

export const MAX_FRIENDS = 100;
export const MAX_PENDING = 50;

export function createFriends({ app, players, savePlayers, authPlayer, handler, HttpError }) {
  const router = express.Router();
  // Filled in by the live server: (accountId) => { online, searching, game }.
  let presenceOf = () => ({ online: false });

  const list = (p, key) => (Array.isArray(p[key]) ? p[key] : []);
  const isAccount = (p) => !!(p && p.username && !p.blocked);
  const drop = (p, key, id) => {
    const before = list(p, key);
    const after = before.filter((x) => x !== id);
    if (after.length !== before.length) p[key] = after;
  };
  const add = (p, key, id) => {
    const l = list(p, key);
    if (!l.includes(id)) p[key] = [...l, id];
  };
  // Drop ids that no longer belong to an account. Returns true if it changed.
  const tidy = (p) => {
    let changed = false;
    for (const key of ['friends', 'friendsIn', 'friendsOut']) {
      const before = list(p, key);
      const after = before.filter((id) => isAccount(players.get(id)));
      if (after.length !== before.length) { p[key] = after; changed = true; }
    }
    return changed;
  };
  const needAccount = (req) => {
    const p = authPlayer(req);
    if (!p.username) throw new HttpError(403, 'Make an account to add friends');
    return p;
  };
  const byUsername = (name) => {
    const want = String(name || '').trim().toLowerCase();
    if (!want) return null;
    for (const p of players.values()) {
      if (p.username && p.username.toLowerCase() === want) return p;
    }
    return null;
  };
  const card = (p) => ({ id: p.id, username: p.username, name: p.name || p.username });

  const view = (me) => {
    if (tidy(me)) savePlayers();
    const friends = list(me, 'friends').map((id) => {
      const f = players.get(id);
      let presence = { online: false };
      try { presence = presenceOf(id) || presence; } catch (e) {}
      return { ...card(f), ...presence };
    });
    // Watchable games first, then online, then by name.
    const rank = (f) => (f.game ? 0 : (f.online ? 1 : 2));
    friends.sort((a, b) => rank(a) - rank(b) || String(a.username).localeCompare(String(b.username)));
    return {
      ok: true,
      friends,
      incoming: list(me, 'friendsIn').map((id) => card(players.get(id))),
      outgoing: list(me, 'friendsOut').map((id) => card(players.get(id))),
    };
  };

  router.get('/', handler((req) => view(needAccount(req))));

  router.post('/request', limit(30, 60 * 60 * 1000, 'Too many friend requests. Try again in an hour'), handler((req) => {
    const me = needAccount(req);
    tidy(me);
    const them = byUsername(req.body && req.body.username);
    if (!them || !isAccount(them)) throw new HttpError(404, 'No player has that username');
    if (them.id === me.id) throw new HttpError(400, "That's you");
    if (list(me, 'friends').includes(them.id)) throw new HttpError(409, `${them.username} is already your friend`);
    // They already asked you: asking back makes you friends.
    if (list(me, 'friendsIn').includes(them.id)) {
      if (list(me, 'friends').length >= MAX_FRIENDS || list(them, 'friends').length >= MAX_FRIENDS) throw new HttpError(409, 'Friends list is full');
      drop(me, 'friendsIn', them.id); drop(them, 'friendsOut', me.id);
      add(me, 'friends', them.id); add(them, 'friends', me.id);
      savePlayers();
      return view(me);
    }
    if (list(me, 'friendsOut').includes(them.id)) throw new HttpError(409, `You already asked ${them.username}`);
    if (list(me, 'friends').length >= MAX_FRIENDS) throw new HttpError(409, 'Your friends list is full');
    if (list(me, 'friendsOut').length >= MAX_PENDING) throw new HttpError(409, 'Too many requests waiting. Cancel some first');
    if (list(them, 'friendsIn').length >= MAX_PENDING) throw new HttpError(409, `${them.username} has too many requests waiting`);
    add(me, 'friendsOut', them.id); add(them, 'friendsIn', me.id);
    savePlayers();
    return view(me);
  }));

  const other = (req) => {
    const them = players.get(String((req.body && req.body.id) || ''));
    if (!them) throw new HttpError(404, 'That player is gone');
    return them;
  };

  router.post('/accept', handler((req) => {
    const me = needAccount(req);
    const them = other(req);
    if (!list(me, 'friendsIn').includes(them.id)) throw new HttpError(404, 'That request is gone');
    if (list(me, 'friends').length >= MAX_FRIENDS) throw new HttpError(409, 'Your friends list is full');
    if (list(them, 'friends').length >= MAX_FRIENDS) throw new HttpError(409, `${them.username}'s friends list is full`);
    drop(me, 'friendsIn', them.id); drop(them, 'friendsOut', me.id);
    add(me, 'friends', them.id); add(them, 'friends', me.id);
    savePlayers();
    return view(me);
  }));

  // Decline a request, cancel your own, or remove a friend: all end the link.
  router.post('/remove', handler((req) => {
    const me = needAccount(req);
    const them = other(req);
    for (const key of ['friends', 'friendsIn', 'friendsOut']) { drop(me, key, them.id); drop(them, key, me.id); }
    savePlayers();
    return view(me);
  }));

  app.use('/async/friends', express.json({ limit: '4kb' }), router);

  return {
    setPresence(fn) { presenceOf = typeof fn === 'function' ? fn : presenceOf; },
    // True when a and b are friends (both sides agree).
    areFriends(aId, bId) {
      const a = players.get(String(aId || ''));
      const b = players.get(String(bId || ''));
      return !!(isAccount(a) && isAccount(b) && list(a, 'friends').includes(b.id) && list(b, 'friends').includes(a.id));
    },
  };
}
