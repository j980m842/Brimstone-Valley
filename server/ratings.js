// Skill ratings for games between signed-in players (Elo, like chess).
// One rating covers every human-vs-human game: duels (played by turns) and
// live Multiplayer Online games. Games against the computer aren't rated.
//
// Everyone starts at 1000. A finished game moves both ratings: beating a
// stronger player gains more than beating a weaker one. Guests aren't rated.
// Only the first few rated games a week between the same two players count
// (duels and live games together), so two accounts can't farm rating off
// each other.
export const START_RATING = 1000;
const K_NEW = 40; // first games move faster, to find a player's level
const K = 24;
const NEW_GAMES = 10;
export const PAIR_LIMIT_PER_WEEK = 3;
const WEEK_MS = 7 * 24 * 60 * 60 * 1000;

const expected = (a, b) => 1 / (1 + 10 ** ((b - a) / 400));

export const ratingOf = (p) => (p && typeof p.rating === 'number' ? p.rating : START_RATING);

// How many rated games these two players have had in the last week.
const recentPairGames = (aId, bId, { matches, liveLog = [], since, skip = null }) => {
  let n = 0;
  for (const other of matches.values()) {
    if (other === skip || !other.rating || (other.finishedAt || 0) < since) continue;
    const ids = [other.players.player1 && other.players.player1.id, other.players.player2 && other.players.player2.id];
    if (ids.includes(aId) && ids.includes(bId)) n += 1;
  }
  for (const g of liveLog) {
    if ((g.at || 0) < since) continue;
    if ((g.a === aId && g.b === bId) || (g.a === bId && g.b === aId)) n += 1;
  }
  return n;
};

// Rates one result between two players. score is a's result: 1 win, 0 loss,
// 0.5 draw. weight scales how far it moves (1 for a normal game).
// Returns { unrated: reason } or { a: change, b: change }.
export function ratePair(a, b, score, { matches, liveLog = [], at = Date.now(), weight = 1, skip = null }) {
  if (!a || !b || a.id === b.id || !a.username || !b.username) return { unrated: 'guest' };
  if (recentPairGames(a.id, b.id, { matches, liveLog, since: at - WEEK_MS, skip }) >= PAIR_LIMIT_PER_WEEK) {
    return { unrated: 'limit' };
  }
  const ra = ratingOf(a);
  const rb = ratingOf(b);
  const ka = ((a.ratedGames || 0) < NEW_GAMES ? K_NEW : K) * weight;
  const kb = ((b.ratedGames || 0) < NEW_GAMES ? K_NEW : K) * weight;
  const da = Math.round(ka * (score - expected(ra, rb)));
  const db = Math.round(kb * ((1 - score) - expected(rb, ra)));
  const record = (p, before, change, sc) => {
    p.rating = before + change;
    p.ratedGames = (p.ratedGames || 0) + 1;
    if (sc === 1) p.wins = (p.wins || 0) + 1;
    else if (sc === 0) p.losses = (p.losses || 0) + 1;
    else p.draws = (p.draws || 0) + 1;
    p.peakRating = Math.max(p.peakRating || START_RATING, p.rating);
    return { before, after: p.rating, change };
  };
  return { a: record(a, ra, da, score), b: record(b, rb, db, 1 - score) };
}

// Rates a finished duel once. Returns true if ratings changed.
export function rateMatch(m, { players, matches, liveLog = [] }) {
  if (!m || m.status !== 'finished' || m.rating || m.unrated) return false;
  const a = m.players.player1 && players.get(m.players.player1.id);
  const b = m.players.player2 && players.get(m.players.player2.id);
  const score = m.winner === 'player1' ? 1 : m.winner === 'player2' ? 0 : 0.5;
  const r = ratePair(a, b, score, { matches, liveLog, at: m.finishedAt || Date.now(), skip: m });
  if (r.unrated) {
    m.unrated = r.unrated;
    return false;
  }
  m.rating = { player1: r.a, player2: r.b };
  return true;
}

// Ranked players, best first: those with an account and at least one rated game.
export function leaderboard(players) {
  return [...players.values()]
    .filter((p) => p.username && (p.ratedGames || 0) > 0)
    .sort((x, y) => ratingOf(y) - ratingOf(x) || (y.ratedGames || 0) - (x.ratedGames || 0) || String(x.name).localeCompare(String(y.name)));
}
