// Skill ratings for duels between signed-in players (Elo, like chess).
//
// Everyone starts at 1000. A finished duel moves both ratings: beating a
// stronger player gains more than beating a weaker one. Guests aren't rated.
// Only the first few duels a week between the same two players count, so
// two accounts can't farm rating off each other.
export const START_RATING = 1000;
const K_NEW = 40; // first games move faster, to find a player's level
const K = 24;
const NEW_GAMES = 10;
export const PAIR_LIMIT_PER_WEEK = 3;
const WEEK_MS = 7 * 24 * 60 * 60 * 1000;

const expected = (a, b) => 1 / (1 + 10 ** ((b - a) / 400));

export const ratingOf = (p) => (p && typeof p.rating === 'number' ? p.rating : START_RATING);

// Rates a finished duel once. Returns true if ratings changed.
export function rateMatch(m, { players, matches }) {
  if (!m || m.status !== 'finished' || m.rating || m.unrated) return false;
  const a = m.players.player1 && players.get(m.players.player1.id);
  const b = m.players.player2 && players.get(m.players.player2.id);
  if (!a || !b || a.id === b.id || !a.username || !b.username) {
    m.unrated = 'guest';
    return false;
  }
  // The same two players: only a few rated duels a week.
  const since = (m.finishedAt || Date.now()) - WEEK_MS;
  let recent = 0;
  for (const other of matches.values()) {
    if (other === m || !other.rating || (other.finishedAt || 0) < since) continue;
    const ids = [other.players.player1 && other.players.player1.id, other.players.player2 && other.players.player2.id];
    if (ids.includes(a.id) && ids.includes(b.id)) recent += 1;
  }
  if (recent >= PAIR_LIMIT_PER_WEEK) {
    m.unrated = 'limit';
    return false;
  }

  const ra = ratingOf(a);
  const rb = ratingOf(b);
  const sa = m.winner === 'player1' ? 1 : m.winner === 'player2' ? 0 : 0.5;
  const ka = (a.ratedGames || 0) < NEW_GAMES ? K_NEW : K;
  const kb = (b.ratedGames || 0) < NEW_GAMES ? K_NEW : K;
  const da = Math.round(ka * (sa - expected(ra, rb)));
  const db = Math.round(kb * ((1 - sa) - expected(rb, ra)));

  const record = (p, before, change, score) => {
    p.rating = before + change;
    p.ratedGames = (p.ratedGames || 0) + 1;
    if (score === 1) p.wins = (p.wins || 0) + 1;
    else if (score === 0) p.losses = (p.losses || 0) + 1;
    else p.draws = (p.draws || 0) + 1;
    p.peakRating = Math.max(p.peakRating || START_RATING, p.rating);
    return { before, after: p.rating, change };
  };
  m.rating = {
    player1: record(a, ra, da, sa),
    player2: record(b, rb, db, 1 - sa),
  };
  return true;
}

// Ranked players, best first: those with an account and at least one rated duel.
export function leaderboard(players) {
  return [...players.values()]
    .filter((p) => p.username && (p.ratedGames || 0) > 0)
    .sort((x, y) => ratingOf(y) - ratingOf(x) || (y.ratedGames || 0) - (x.ratedGames || 0) || String(x.name).localeCompare(String(y.name)));
}
