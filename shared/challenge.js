// Challenge Rival: the timed way to play a rival you haven't conquered. Only a
// win in this mode conquers the rival and opens the next one.
//
// A game's state carries it as `challenge`:
//   { on: true, burns, owed }  timed; burns taken so far, and burns still to
//                              land because no hero was on the board yet
//   { on: false }              a normal duel against an unconquered rival
//   (missing)                  a rival already conquered, or an older game
const SECONDS = [300, 270, 240, 210, 180, 150, 90, 75, 60, 50, 45, 40, 35];
// No rival gives less than this, whatever their level.
const MIN_SECONDS = 30;

// Time for each pick, ban or move against a rival of this level.
export function challengeSeconds(level) {
  const lv = Math.max(1, Math.floor(Number(level) || 1));
  if (lv <= SECONDS.length) return SECONDS[lv - 1];
  return Math.max(MIN_SECONDS, SECONDS[SECONDS.length - 1] - 5 * (lv - SECONDS.length));
}

export const clockText = (seconds) => {
  const s = Math.max(0, Math.ceil(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};

// ---------- duels between players ----------
// The move timers a friend duel can use, longest first: every rival's, 2 minutes, and shorter.
export const TIMER_CHOICES = [...SECONDS, 120, 30, 25, 20, 15, 10].sort((a, b) => b - a);
// Multiplayer Online 1v1 games always use this one.
export const ONLINE_DUEL_SECONDS = 180;

// Names the pick, ban or move a game is waiting on, or null. The server's
// clock carries the same name, so a screen only shows the clock of the turn
// it is showing.
export function turnId(state) {
  if (!state) return null;
  if (state.phase === 'draft') return `draft-${state.step || 0}`;
  if (state.phase === 'movement' && state.movementPhase) return `move-${state.roundNumber || 0}-${state.movementPhase.index}`;
  return null;
}
