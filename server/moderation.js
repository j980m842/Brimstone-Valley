// Abuse protection for the duel server: rate limits, a filter for
// offensive or misleading player names, and admin tools (rename, block).
import crypto from 'node:crypto';

// ---------- rate limits ----------

// Counts hits per key in a fixed window. hit() says whether this one is
// still allowed. Old keys are swept so the map can't grow without bound.
const allLimits = new Set();
export const makeRate = (max, windowMs, { track = true } = {}) => {
  const hits = new Map();
  const live = (key) => {
    const h = hits.get(key);
    if (h && Date.now() - h.start > windowMs) { hits.delete(key); return null; }
    return h || null;
  };
  const rate = {
    hit(key) {
      const h = live(key);
      if (!h) { hits.set(key, { start: Date.now(), count: 1 }); return true; }
      h.count += 1;
      return h.count <= max;
    },
    blocked(key) { const h = live(key); return !!h && h.count >= max; },
    fail(key) { rate.hit(key); },
    clear(key) { hits.delete(key); },
    sweep() { for (const k of hits.keys()) live(k); },
  };
  if (track) allLimits.add(rate); // short-lived ones (one per connection) aren't swept
  return rate;
};
setInterval(() => { for (const r of allLimits) r.sweep(); }, 10 * 60 * 1000).unref();

export const ipOf = (req) => String(req.headers['fly-client-ip'] || req.ip || '');
export const socketIpOf = (socket) => String(socket.handshake.headers['fly-client-ip'] || socket.handshake.address || '');

// Express middleware: max requests per window, keyed by keyFn(req).
export const limit = (max, windowMs, message, keyFn = ipOf) => {
  const rate = makeRate(max, windowMs);
  return (req, res, next) => {
    if (rate.hit(keyFn(req))) return next();
    res.status(429).json({ ok: false, error: message || 'Too many requests. Wait a few minutes and try again' });
  };
};

// ---------- names ----------

// Matched anywhere in the name, even inside other letters ("xXfuckXx").
// Only words that don't hide inside ordinary words.
const ANYWHERE = [
  'fuck', 'fuk', 'fck', 'shit', 'cunt', 'bitch', 'biatch', 'whore', 'slut', 'bastard', 'asshole', 'arsehole',
  'dickhead', 'motherf', 'wanker', 'bollock', 'pussy', 'penis', 'vagina', 'boob', 'porn', 'hentai', 'blowjob',
  'handjob', 'dildo', 'jizz', 'orgasm', 'masturb', 'erection', 'horny', 'milf', 'nude', 'naked',
  'pedophil', 'paedo', 'rapist', 'molest', 'incest', 'nigger', 'nigga', 'negro', 'faggot', 'retard', 'tranny',
  'chink', 'gook', 'kike', 'wetback', 'beaner', 'raghead', 'towelhead', 'dyke', 'nazi', 'hitler',
  'kkk', 'genocide', 'suicide', 'killyourself', 'jihad',
  // Pretending to run the game.
  'admin', 'moderator', 'official', 'brimstonevalley',
];
// Matched only as a whole word ("ass" but not "Assassin", "Bass").
const WHOLE_WORD = [
  'ass', 'arse', 'butt', 'cum', 'tit', 'tits', 'dick', 'cock', 'fag', 'fags', 'sex', 'sexy', 'rape', 'anal',
  'anus', 'piss', 'twat', 'prick', 'jap', 'spic', 'coon', 'pedo', 'kys', 'heil', 'isis', 'thot', 'hoe', 'hoes',
  'mod', 'mods', 'deleted player',
];

// Ordinary words that contain a blocked one; taken out before checking.
const ALLOWED = ['therapist', 'scunthorpe', 'shitake', 'cocktail', 'cockatiel', 'peacock', 'hancock', 'analys', 'cumber', 'circumst'];

const LEET = { 0: 'o', 1: 'i', 2: 'z', 3: 'e', 4: 'a', 5: 's', 6: 'g', 7: 't', 8: 'b', 9: 'g', '@': 'a', $: 's', '!': 'i', '|': 'i', '+': 't', '€': 'e', '£': 'l' };
const squeeze = (s) => s.replace(/(.)\1+/g, '$1'); // "fuuuck" -> "fuck"
const fold = (s) => String(s || '')
  .normalize('NFKD').replace(/[̀-ͯ]/g, '') // é -> e
  .toLowerCase()
  .replace(/[0-9@$!|+€£]/g, (c) => LEET[c] || c);

// Words without double letters also match squeezed ("fuuuuck"); words
// with them match with long runs cut to two ("faggggot"), so "nigger"
// doesn't catch "Nigeria".
const ANYWHERE_SINGLE = ANYWHERE.filter((w) => squeeze(w) === w);
const WHOLE_SET = new Set(WHOLE_WORD.flatMap((w) => [w, squeeze(w)]));

// Invisible and direction-flipping characters that can hide words or
// make a name look like someone else's.
const HIDDEN_CHARS = /[­͏؜ᅟᅠ឴឵᠋-᠎​-‏‪-‮⁠-⁯ㅤ︀-️﻿]/g;

// Cleans a name for display: no control, hidden or markup characters, no
// runs of spaces, within max length.
export const tidyName = (name, max) => String(name || '')
  .replace(/[\u0000-\u001f\u007f<>]/g, '')
  .replace(HIDDEN_CHARS, '')
  .replace(/\s+/g, ' ')
  .trim()
  .slice(0, max);

// True if the name would be offensive or misleading to show other players.
export const isBadName = (name) => {
  const folded = fold(name);
  let letters = folded.replace(/[^a-z]/g, '');
  for (const w of ALLOWED) letters = letters.split(w).join('');
  if (!letters) return false;
  const sq = squeeze(letters);
  const two = letters.replace(/(.)\1{2,}/g, '$1$1');
  if (ANYWHERE.some((w) => two.includes(w)) || ANYWHERE_SINGLE.some((w) => sq.includes(w))) return true;
  // Whole words: split on anything that isn't a letter, and on camelCase.
  const words = String(name || '').normalize('NFKD').replace(/[̀-ͯ]/g, '')
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .toLowerCase()
    .replace(/[0-9@$!|+€£]/g, (c) => LEET[c] || c)
    .split(/[^a-z]+/)
    .filter(Boolean);
  if (words.some((w) => WHOLE_SET.has(w) || WHOLE_SET.has(squeeze(w)))) return true;
  if (WHOLE_SET.has(words.join(' '))) return true;
  return false;
};

export const BAD_NAME_MESSAGE = 'Please choose a different name';

// ---------- admin ----------

// Admin routes need ADMIN_TOKEN (a Fly secret). Without it they're off.
// BACKUP_TOKEN works the same way for the backup download only.
export const adminGuard = (HttpError, envName = 'ADMIN_TOKEN', header = 'x-admin-token') => {
  const secret = process.env[envName];
  const want = secret && secret.length >= 16 ? crypto.createHash('sha256').update(secret).digest() : null;
  const rate = makeRate(20, 15 * 60 * 1000);
  return (req) => {
    if (!want) throw new HttpError(404, 'Not found');
    const ip = ipOf(req);
    if (rate.blocked(ip)) throw new HttpError(429, 'Too many tries');
    const given = String(req.headers[header] || '');
    const got = crypto.createHash('sha256').update(given).digest();
    if (!given || !crypto.timingSafeEqual(want, got)) {
      rate.fail(ip);
      throw new HttpError(403, 'Not allowed');
    }
  };
};
