// The time left on the current turn, kept on this device so leaving a game and
// coming back doesn't refill it. One entry per saved game.
const PREFIX = 'bv-challenge-clock:';

export function loadClock(gameId, turn) {
  if (!gameId) return null;
  try {
    const c = JSON.parse(localStorage.getItem(PREFIX + gameId) || 'null');
    return c && c.turn === turn && Number.isFinite(c.left) ? Math.max(0, c.left) : null;
  } catch (e) { return null; }
}
export function saveClock(gameId, turn, left) {
  if (!gameId) return;
  try { localStorage.setItem(PREFIX + gameId, JSON.stringify({ turn, left: Math.round(left) })); } catch (e) { /* ignore */ }
}
export function clearClock(gameId) {
  if (!gameId) return;
  try { localStorage.removeItem(PREFIX + gameId); } catch (e) { /* ignore */ }
}
