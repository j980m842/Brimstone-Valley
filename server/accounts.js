// Accounts and cloud saves.
//
// Anyone can play as a guest: a duel player is just a random id and secret
// kept on the device (see asyncMatches.js). Creating an account adds a
// username and password to that same player, so signing in on another device
// hands that device the same player: same duels, same name. Games against
// the computer, and how far into a round the player had watched, are kept in
// the player's "cloud" (one JSON file per player) so they move along too.
//
// No email is involved. A recovery code, shown once when the account is
// made, is the way back in after a forgotten password.
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import express from 'express';

const USERNAME_RE = /^[A-Za-z0-9_-]{3,20}$/;
const PASSWORD_MIN = 6;
const PASSWORD_MAX = 200;
const MAX_SESSIONS = 12; // devices signed in at once
const CLOUD_ITEM_MAX = 1.5 * 1024 * 1024; // one match's saved parts
const CLOUD_TOTAL_MAX = 12 * 1024 * 1024; // all of one player's
const CLOUD_ITEMS_MAX = 24;
const CLOUD_PARTS = ['save', 'round', 'progress', 'log'];
const CLOUD_KEY_RE = /^(sp|duel):[A-Za-z0-9_-]{1,64}$/;

const RECOVERY_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const newRecoveryCode = () => {
  const c = Array.from({ length: 12 }, () => RECOVERY_ALPHABET[crypto.randomInt(RECOVERY_ALPHABET.length)]).join('');
  return `${c.slice(0, 4)}-${c.slice(4, 8)}-${c.slice(8)}`;
};
const normRecovery = (code) => String(code || '').toUpperCase().replace(/[^A-Z0-9]/g, '');

const scrypt = (password, salt) => new Promise((resolve, reject) => {
  crypto.scrypt(String(password), salt, 64, { N: 16384, r: 8, p: 1 }, (err, key) => (err ? reject(err) : resolve(key)));
});
const hashPassword = async (password) => {
  const salt = crypto.randomBytes(16);
  const key = await scrypt(password, salt);
  return `scrypt$${salt.toString('base64')}$${key.toString('base64')}`;
};
const checkPassword = async (password, stored) => {
  const [kind, saltB64, keyB64] = String(stored || '').split('$');
  if (kind !== 'scrypt' || !saltB64 || !keyB64) return false;
  const key = await scrypt(password, Buffer.from(saltB64, 'base64'));
  const want = Buffer.from(keyB64, 'base64');
  return want.length === key.length && crypto.timingSafeEqual(want, key);
};

// Slows down password guessing: a few tries per name and per address.
const makeLimiter = (max, windowMs) => {
  const hits = new Map();
  return {
    blocked(key) {
      const h = hits.get(key);
      if (!h) return false;
      if (Date.now() - h.start > windowMs) { hits.delete(key); return false; }
      return h.count >= max;
    },
    fail(key) {
      const h = hits.get(key);
      if (!h || Date.now() - h.start > windowMs) hits.set(key, { start: Date.now(), count: 1 });
      else h.count += 1;
    },
    clear(key) { hits.delete(key); },
  };
};

export function createAccounts({ app, dataDir, players, matches, savePlayers, saveMatch, hashSecret, newId, cleanName, authPlayer, playerKeyFor, handler, HttpError, log = console }) {
  const cloudDir = path.join(dataDir, 'async-cloud');
  fs.mkdirSync(cloudDir, { recursive: true });

  const byUsername = new Map();
  for (const p of players.values()) {
    if (p.username) byUsername.set(p.username.toLowerCase(), p.id);
  }

  const nameLimiter = makeLimiter(10, 15 * 60 * 1000);
  const ipLimiter = makeLimiter(40, 15 * 60 * 1000);
  const ipOf = (req) => String(req.headers['fly-client-ip'] || req.ip || '');

  // ---------- cloud files ----------
  const cloudFile = (playerId) => path.join(cloudDir, `${playerId.replace(/[^A-Za-z0-9_-]/g, '')}.json`);
  const readCloud = (playerId) => {
    try { return JSON.parse(fs.readFileSync(cloudFile(playerId), 'utf8')) || {}; } catch (e) { return {}; }
  };
  const writeCloud = (playerId, items) => {
    const file = cloudFile(playerId);
    if (!Object.keys(items).length) {
      try { fs.unlinkSync(file); } catch (e) { /* none */ }
      return;
    }
    const tmp = `${file}.${process.pid}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(items));
    fs.renameSync(tmp, file);
  };
  // Keep a player's cloud within bounds: drop the oldest items first.
  const trimCloud = (items) => {
    const keys = Object.keys(items).sort((a, b) => (items[b].updatedAt || 0) - (items[a].updatedAt || 0));
    let total = 0;
    keys.forEach((k, i) => {
      total += JSON.stringify(items[k]).length;
      if (i >= CLOUD_ITEMS_MAX || total > CLOUD_TOTAL_MAX) delete items[k];
    });
    return items;
  };

  // ---------- sessions ----------
  const startSession = (player) => {
    const secret = newId(18);
    player.sessions = [...(player.sessions || []), hashSecret(secret)].slice(-MAX_SESSIONS);
    return secret;
  };
  const sessionReply = (player, secret, extra = {}) => ({
    ok: true, id: player.id, secret, name: player.name, username: player.username, ...extra,
  });

  // A guest's duels and saves join the account the device signs in to.
  const mergeGuestInto = (guest, account) => {
    if (!guest || guest.id === account.id || guest.username) return 0;
    let moved = 0;
    for (const m of matches.values()) {
      const gk = playerKeyFor(m, guest.id);
      if (!gk) continue;
      // A duel between the guest and the account itself stays as it is.
      if (playerKeyFor(m, account.id)) continue;
      m.players[gk] = { ...m.players[gk], id: account.id, name: account.name };
      saveMatch(m);
      moved += 1;
    }
    const gItems = readCloud(guest.id);
    if (Object.keys(gItems).length) {
      const items = readCloud(account.id);
      for (const [k, v] of Object.entries(gItems)) {
        if (!items[k] || (items[k].updatedAt || 0) < (v.updatedAt || 0)) items[k] = v;
      }
      writeCloud(account.id, trimCloud(items));
      writeCloud(guest.id, {});
    }
    account.push = [...(account.push || []), ...(guest.push || [])].slice(-5);
    players.delete(guest.id);
    return moved;
  };

  const guestFromToken = (token) => {
    const [id, secret] = String(token || '').split('.');
    const p = id ? players.get(id) : null;
    if (!p || !secret) return null;
    const h = hashSecret(secret);
    return (p.secretHash === h || (p.sessions || []).includes(h)) ? p : null;
  };

  // ---------- account routes ----------
  const router = express.Router();
  router.use(express.json({ limit: '16kb' }));

  router.post('/register', handler(async (req) => {
    const username = String((req.body && req.body.username) || '').trim();
    const password = String((req.body && req.body.password) || '');
    if (!USERNAME_RE.test(username)) throw new HttpError(400, 'Usernames are 3 to 20 letters, numbers, _ or -');
    if (password.length < PASSWORD_MIN) throw new HttpError(400, `Passwords need at least ${PASSWORD_MIN} characters`);
    if (password.length > PASSWORD_MAX) throw new HttpError(400, 'That password is too long');
    if (byUsername.has(username.toLowerCase())) throw new HttpError(409, 'That username is taken');
    // Accounts are for players 13 and older (anyone can play as a guest).
    if (!(req.body && req.body.ageOk === true)) throw new HttpError(400, 'Accounts are for players 13 and older. You can keep playing as a guest.');

    // The device's guest player becomes the account (its duels stay), or a
    // new player is made.
    let player = null;
    if (req.headers.authorization) {
      try { player = authPlayer(req); } catch (e) { player = null; }
      if (player && player.username) throw new HttpError(409, 'Sign out first to make another account');
    }
    const passwordHash = await hashPassword(password);
    if (byUsername.has(username.toLowerCase())) throw new HttpError(409, 'That username is taken');
    if (!player) {
      player = { id: newId(9), name: cleanName(username), createdAt: Date.now(), push: [] };
      players.set(player.id, player);
    }
    // From now on only signed-in devices get in: the guest secret (which
    // may have been shared in a device link) stops working.
    player.secretHash = hashSecret(newId(18));
    const recoveryCode = newRecoveryCode();
    player.username = username;
    player.passwordHash = passwordHash;
    player.recoveryHash = hashSecret(normRecovery(recoveryCode));
    player.accountAt = Date.now();
    byUsername.set(username.toLowerCase(), player.id);
    const secret = startSession(player);
    savePlayers();
    log.log(`[Accounts] New account ${username}`);
    return sessionReply(player, secret, { recoveryCode });
  }));

  const signIn = async (req, check) => {
    const username = String((req.body && req.body.username) || '').trim();
    const nameKey = username.toLowerCase();
    const ip = ipOf(req);
    if (nameLimiter.blocked(nameKey) || ipLimiter.blocked(ip)) {
      throw new HttpError(429, 'Too many tries. Wait 15 minutes and try again');
    }
    const id = byUsername.get(nameKey);
    const player = id ? players.get(id) : null;
    const ok = player ? await check(player) : false;
    if (!ok) {
      nameLimiter.fail(nameKey);
      ipLimiter.fail(ip);
      return null;
    }
    nameLimiter.clear(nameKey);
    return player;
  };

  router.post('/login', handler(async (req) => {
    const password = String((req.body && req.body.password) || '');
    const player = await signIn(req, (p) => checkPassword(password, p.passwordHash));
    if (!player) throw new HttpError(401, 'Wrong username or password');
    const merged = mergeGuestInto(guestFromToken(req.body && req.body.guestToken), player);
    const secret = startSession(player);
    savePlayers();
    return sessionReply(player, secret, { merged });
  }));

  // Forgot the password: the recovery code sets a new one.
  router.post('/reset', handler(async (req) => {
    const code = normRecovery(req.body && req.body.recoveryCode);
    const password = String((req.body && req.body.password) || '');
    if (password.length < PASSWORD_MIN) throw new HttpError(400, `Passwords need at least ${PASSWORD_MIN} characters`);
    if (password.length > PASSWORD_MAX) throw new HttpError(400, 'That password is too long');
    const player = await signIn(req, async (p) => !!p.recoveryHash && p.recoveryHash === hashSecret(code));
    if (!player) throw new HttpError(401, 'That username and recovery code don’t match');
    player.passwordHash = await hashPassword(password);
    player.sessions = []; // every other device is signed out
    const merged = mergeGuestInto(guestFromToken(req.body && req.body.guestToken), player);
    const secret = startSession(player);
    savePlayers();
    return sessionReply(player, secret, { merged });
  }));

  router.post('/password', handler(async (req) => {
    const p = authPlayer(req);
    if (!p.username) throw new HttpError(400, 'No account on this player');
    const current = String((req.body && req.body.current) || '');
    const password = String((req.body && req.body.password) || '');
    if (!(await checkPassword(current, p.passwordHash))) throw new HttpError(401, 'Your current password is wrong');
    if (password.length < PASSWORD_MIN) throw new HttpError(400, `Passwords need at least ${PASSWORD_MIN} characters`);
    if (password.length > PASSWORD_MAX) throw new HttpError(400, 'That password is too long');
    p.passwordHash = await hashPassword(password);
    savePlayers();
    return { ok: true };
  }));

  // Deletes this player for good: account, name, rating, saved games and
  // alerts. Their finished duels stay for the other player, under
  // "Deleted player"; unfinished ones end as a win for the other player.
  // Accounts confirm with their password; guests just ask.
  router.post('/delete', handler(async (req) => {
    const p = authPlayer(req);
    if (p.username) {
      const password = String((req.body && req.body.password) || '');
      if (!(await checkPassword(password, p.passwordHash))) throw new HttpError(401, 'That password is wrong');
    }
    const now = Date.now();
    for (const m of matches.values()) {
      const key = playerKeyFor(m, p.id);
      if (!key) continue;
      const other = key === 'player1' ? 'player2' : 'player1';
      if (m.status === 'open') {
        m.status = 'finished';
        m.endReason = 'deleted';
        m.finishedAt = now;
      } else if (m.status === 'active') {
        m.status = 'finished';
        m.winner = other;
        m.endReason = 'resign';
        m.finishedAt = now;
        m.unrated = m.unrated || 'deleted';
      }
      m.players[key] = { id: `deleted-${newId(6)}`, name: 'Deleted player', deleted: true };
      m.hiddenFor = { ...(m.hiddenFor || {}), [key]: true };
      m.updatedAt = now;
      saveMatch(m);
    }
    try { fs.unlinkSync(cloudFile(p.id)); } catch (e) { /* no saved games */ }
    if (p.username) byUsername.delete(p.username.toLowerCase());
    players.delete(p.id);
    savePlayers();
    log.log('[Accounts] Player deleted');
    return { ok: true };
  }));

  router.post('/logout', handler((req) => {
    const p = authPlayer(req);
    const token = String(req.headers.authorization || '').slice(7);
    const h = hashSecret(token.split('.')[1] || '');
    p.sessions = (p.sessions || []).filter((s) => s !== h);
    savePlayers();
    return { ok: true };
  }));

  // ---------- cloud routes ----------
  const cloud = express.Router();
  cloud.use(express.json({ limit: '2mb' }));
  const cloudKey = (req) => {
    const key = String(req.params.key || '');
    if (!CLOUD_KEY_RE.test(key)) throw new HttpError(400, 'Bad key');
    return key;
  };

  // What is stored, without the contents.
  cloud.get('/', handler((req) => {
    const p = authPlayer(req);
    const items = readCloud(p.id);
    return { ok: true, items: Object.entries(items).map(([key, v]) => ({ key, updatedAt: v.updatedAt || 0 })) };
  }));

  cloud.get('/:key', handler((req) => {
    const p = authPlayer(req);
    const key = cloudKey(req);
    const item = readCloud(p.id)[key];
    if (!item) throw new HttpError(404, 'Not saved');
    return { ok: true, key, updatedAt: item.updatedAt || 0, parts: item.parts || {} };
  }));

  // Only the parts sent change; a part sent as null is removed.
  cloud.put('/:key', handler((req) => {
    const p = authPlayer(req);
    const key = cloudKey(req);
    const parts = (req.body && req.body.parts) || {};
    const items = readCloud(p.id);
    const item = items[key] || { parts: {} };
    for (const name of CLOUD_PARTS) {
      if (!(name in parts)) continue;
      if (parts[name] === null) delete item.parts[name];
      else if (typeof parts[name] === 'string') item.parts[name] = parts[name];
    }
    if (JSON.stringify(item.parts).length > CLOUD_ITEM_MAX) throw new HttpError(413, 'Too big to save');
    item.updatedAt = Date.now();
    items[key] = item;
    writeCloud(p.id, trimCloud(items));
    return { ok: true, key, updatedAt: item.updatedAt };
  }));

  cloud.delete('/:key', handler((req) => {
    const p = authPlayer(req);
    const key = cloudKey(req);
    const items = readCloud(p.id);
    if (items[key]) {
      delete items[key];
      writeCloud(p.id, items);
    }
    return { ok: true };
  }));

  app.use('/async/account', router);
  app.use('/async/cloud', cloud);
  log.log(`[Accounts] ${byUsername.size} accounts`);
}
