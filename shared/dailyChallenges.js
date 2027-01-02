import { STARTER_HEROES } from './heroUnlocks.js';
// Daily challenges: one puzzle a day, the same for everyone, picked from the
// date. Finish it in any game that counts (vs the computer, a duel, or an
// online match) to keep your streak going.
//
// Shared by the game (to show and check it) and the server (which saves the
// streak for accounts and checks the game itself).

import { MAPS, goldText, marketGold } from './maps.js';

// ---- days ----

// A day is its date where the player is: 'YYYY-MM-DD'.
export const dayKey = (date = new Date()) => {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
};
const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;
export const isDayKey = (key) => typeof key === 'string' && DAY_RE.test(key);
// Whole days since 1970 for a day key (the same everywhere).
export const dayNumber = (key) => Math.round(Date.UTC(+key.slice(0, 4), +key.slice(5, 7) - 1, +key.slice(8, 10)) / 86400000);
export const addDays = (key, n) => {
  const t = new Date((dayNumber(key) + n) * 86400000);
  return `${t.getUTCFullYear()}-${String(t.getUTCMonth() + 1).padStart(2, '0')}-${String(t.getUTCDate()).padStart(2, '0')}`;
};

// A small seeded random number source, so a day always gives the same challenge.
function seeded(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const choose = (rand, list) => list[Math.floor(rand() * list.length)];

// ---- the computers (levels 1-13), named in src/ai/computers.js ----
// The server can't import the game's computer code, so the names live here too.
export const COMPUTER_NAMES = { 1: 'Dimwick', 2: 'Randor', 3: 'Gearhart', 4: 'Brassmind', 5: 'Crankton', 6: 'Perplexa', 7: 'Sapiento', 8: 'Mnemos', 9: 'Thomas', 10: 'Sir Hokmash', 11: 'The Magi Karedin', 12: 'Lady Floren', 13: 'Prof. Lockte' };
// How many rivals there are (the top level).
export const RIVAL_COUNT = Object.keys(COMPUTER_NAMES).length;
export const COMPUTER_LEVEL_BY_ID = { cpu1: 1, 'super-easy': 2, easy: 3, cpu4: 4, medium: 4, cpu5: 5, cpu6: 6, cpu7: 6, cpu8: 7, cpu9: 8, cpu10: 9, cpu11: 10, seer: 11, floren: 12, cpu12: 13 };
// In January 2027 Vaultmind (level 7 of 14) joined Perplexa (6), and everyone
// above moved down one. Progress says which numbers it uses: rivalSet is how
// many rivals there were (none noted: 14). See mergeRivals in achievements.js.
export const levelSinceMerge = (old) => (old <= 6 ? old : old - 1);
export const levelBeforeMerge = (level) => (level <= 6 ? level : level + 1);
const cpuName = (level) => `${COMPUTER_NAMES[level]} (level ${level})`;
const mapName = (id) => (MAPS.find((m) => m.id === id) || {}).name || id;

// ---- the kinds of challenge ----
// Each: text(params), check(game, params) -> true when this game completes it.
// `game` is a gameSummary (shared/gameStats.js) plus:
//   mode: 'cpu' | 'duel' | 'online', cpuLevel: 1-RIVAL_COUNT (vs the computer),
//   milestone: true when the game reached a new achievement milestone.
const won = (g) => !!(g && g.won);
const score = (g) => Number(g && g.score) || 0;
const heroesLeft = (g) => Number(g && g.scoreParts && g.scoreParts.heroes) || 0;

export const KINDS = {
  heroWin: {
    text: (p) => `Win any game with ${p.hero} on your team.`,
    check: (g, p) => won(g) && Array.isArray(g.heroes) && g.heroes.includes(p.hero),
  },
  cpuLevel: {
    text: (p) => `Beat a rival of level ${p.level} or higher.`,
    check: (g, p) => won(g) && g.mode === 'cpu' && (g.cpuLevel || 0) >= p.level,
  },
  cpuScore: {
    text: (p) => `Beat ${cpuName(p.level)} with a score of at least ${p.score}.`,
    check: (g, p) => won(g) && g.mode === 'cpu' && g.cpuLevel === p.level && score(g) >= p.score,
  },
  score: {
    text: (p) => `Win any game with a score of at least ${p.score}.`,
    check: (g, p) => won(g) && score(g) >= p.score,
  },
  milestone: {
    text: () => 'Reach any new achievement milestone.',
    check: (g) => !!g.milestone,
  },
  bigCast: {
    text: (p) => `Cast a single spell that deals at least ${p.amount} damage (everything that one cast causes counts).`,
    check: (g, p) => !!(g.bestCast && Number(g.bestCast.amount) >= p.amount),
  },
  mapWin: {
    text: (p) => `Win a game on ${mapName(p.map)}.`,
    check: (g, p) => won(g) && (g.mapId || 'grand') === p.map,
  },
  mapFlawless: {
    text: (p) => `Win a game on ${mapName(p.map)} without losing a single hero.`,
    check: (g, p) => won(g) && (g.mapId || 'grand') === p.map && Number(g.lost || 0) === 0,
  },
  cpuFlawless: {
    text: (p) => `Beat a rival of level ${p.level} or higher without losing a single hero.`,
    check: (g, p) => won(g) && g.mode === 'cpu' && (g.cpuLevel || 0) >= p.level && Number(g.lost || 0) === 0,
  },
  swift: {
    text: (p) => `Win a game in ${p.rounds} rounds or fewer.`,
    check: (g, p) => won(g) && Number(g.rounds || 99) <= p.rounds,
  },
  lastStand: {
    text: () => 'Win a game with only one of your heroes left standing.',
    check: (g) => won(g) && heroesLeft(g) === 1,
  },
  slayer: {
    text: (p) => `Defeat at least ${p.slain} enemy heroes in one game.`,
    check: (g, p) => Number(g.slain || 0) >= p.slain,
  },
  damage: {
    text: (p) => `Deal at least ${p.damage} damage in one game.`,
    check: (g, p) => Number(g.damage || 0) >= p.damage,
  },
  priorityThief: {
    text: (p) => `Win priority through a tie ${p.times} times in one game.`,
    check: (g, p) => Number(g.tieFlips || 0) >= p.times,
  },
  budget: {
    text: (p) => `Win a Mercenary Market game with a team that cost ${goldText(p.gold)} gold or less.`,
    check: (g, p) => won(g) && g.mapId === 'market' && g.marketCost != null && marketGold(g.marketCost) <= p.gold,
  },
};

// How often each kind comes up (out of the total).
const KIND_WEIGHTS = [
  ['heroWin', 5], ['cpuLevel', 3], ['cpuScore', 3], ['score', 3], ['milestone', 1],
  ['bigCast', 2], ['mapWin', 3], ['mapFlawless', 2], ['cpuFlawless', 2], ['swift', 1],
  ['lastStand', 1], ['slayer', 1], ['damage', 1], ['priorityThief', 1], ['budget', 1],
];

function paramsFor(kind, rand, heroNames) {
  switch (kind) {
    case 'heroWin': return { hero: choose(rand, heroNames) };
    case 'cpuLevel': return { level: choose(rand, [4, 5, 5, 6]) };
    case 'cpuScore': return { level: choose(rand, [2, 3, 3, 4, 5]), score: choose(rand, [125, 130, 135]) };
    case 'score': return { score: choose(rand, [130, 135, 140, 145]) };
    case 'bigCast': return { amount: choose(rand, [10, 12, 15]) };
    case 'mapWin': return { map: choose(rand, ['queen', 'skirmish', 'omens', 'grand']) };
    case 'mapFlawless': return { map: choose(rand, ['queen', 'skirmish', 'grand']) };
    case 'cpuFlawless': return { level: choose(rand, [3, 4]) };
    case 'swift': return { rounds: choose(rand, [3, 4]) };
    case 'slayer': return { slain: 7 };
    case 'damage': return { damage: choose(rand, [80, 100]) };
    case 'priorityThief': return { times: 2 };
    case 'budget': return { gold: 29000 }; // new players' cheapest team is 28,500
    default: return {};
  }
}

// The rival ladder (src/ai/rivalLadder.js): accounts made from this time
// beat rivals in order, so only some are open to them.
export const RIVAL_LADDER_FROM = Date.parse('2026-12-19T22:46:00Z');
// The highest rival level open to a player: the top one off the ladder, else one past
// the run of rivals beaten in order from Dimwick.
export function openRivalLevel(beaten, onLadder = true) {
  if (!onLadder) return RIVAL_COUNT;
  const b = new Set([...(beaten || [])].map(Number));
  let lv = 1;
  while (lv < RIVAL_COUNT && b.has(lv)) lv += 1;
  return lv;
}

// The challenge for a day. heroNames: the heroes that can be drafted.
// The hero to win with is always one of the starting heroes (everyone has
// them), and a rival to beat is never above maxRival, the highest one the
// player has open, so the same day can read differently for two players.
export function challengeForDay(key, heroNames = [], { maxRival = RIVAL_COUNT, maps = null } = {}) {
  const rand = seeded(dayNumber(key) * 2654435761);
  const total = KIND_WEIGHTS.reduce((n, [, w]) => n + w, 0);
  let roll = rand() * total;
  let kind = KIND_WEIGHTS[0][0];
  for (const [k, w] of KIND_WEIGHTS) {
    if (roll < w) { kind = k; break; }
    roll -= w;
  }
  if (kind === 'heroWin' && !heroNames.length) kind = 'score';
  // maps: the map ids the player has unlocked (null: all). The Market
  // challenge needs the Market; other map challenges fall back to Grand, or Skirmish before that.
  const mapOk = (id) => !maps || maps.includes(id);
  if (kind === 'budget' && !mapOk('market')) kind = 'score';
  const starters = STARTER_HEROES.filter((n) => !heroNames.length || heroNames.includes(n)).sort();
  const params = paramsFor(kind, rand, starters.length ? starters : [...heroNames].sort());
  const cap = Math.max(1, Math.min(RIVAL_COUNT, Math.floor(Number(maxRival) || RIVAL_COUNT)));
  if (typeof params.level === 'number' && params.level > cap) params.level = cap;
  if (params.map && !mapOk(params.map)) params.map = mapOk('grand') ? 'grand' : 'skirmish';
  return { day: key, kind, params, text: KINDS[kind].text(params) };
}

// Does this game complete the challenge? Only games against the computer,
// duels and online matches count.
export const COUNTING_MODES = ['cpu', 'duel', 'online'];
export function completes(challenge, game) {
  if (!challenge || !game || !COUNTING_MODES.includes(game.mode)) return false;
  const kind = KINDS[challenge.kind];
  try { return !!(kind && kind.check(game, challenge.params || {})); } catch (e) { return false; }
}

// ---- the streak ----
// progress.daily = { last: day key, streak, best, total }

// Adds a finished challenge for `key`. Returns the new progress.
export function addDaily(progress, key) {
  const p = JSON.parse(JSON.stringify(progress || {}));
  const d = p.daily && typeof p.daily === 'object' ? { ...p.daily } : { last: null, streak: 0, best: 0, total: 0 };
  if (d.last === key) return p; // already done today
  if (d.last && dayNumber(key) < dayNumber(d.last)) return p; // an older day: ignore
  d.streak = d.last && dayNumber(key) - dayNumber(d.last) === 1 ? (d.streak || 0) + 1 : 1;
  d.best = Math.max(d.best || 0, d.streak);
  d.total = (d.total || 0) + 1;
  d.last = key;
  p.daily = d;
  return p;
}

// The streak as it stands on `today` (it's broken once a whole day is missed).
export function currentStreak(progress, today) {
  const d = progress && progress.daily;
  if (!d || !d.last || !isDayKey(today)) return 0;
  const gap = dayNumber(today) - dayNumber(d.last);
  return gap === 0 || gap === 1 ? (d.streak || 0) : 0;
}
export const doneToday = (progress, today) => !!(progress && progress.daily && progress.daily.last === today);
