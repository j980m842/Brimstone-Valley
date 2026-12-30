import React, { useEffect, useState } from 'react';
import { ClockFace } from './ChallengeTimer.jsx';
import { turnId } from '../../shared/challenge.js';

// The server says how long is left on a turn; keep when that will be, by this
// device's own clock.
export const stampClock = (clock) => (clock ? { ...clock, endsAt: clock.left == null ? null : Date.now() + clock.left } : null);

// The clock of a timed duel, for whichever player's turn it is. The server runs
// it (server/duelClock.js); this only shows it.
export function duelTimerFor({ clock, state, names }) {
  if (!clock || !state || clock.turn !== turnId(state)) return null;
  return <DuelTimer key={clock.turn} clock={clock} names={names} />;
}

function DuelTimer({ clock, names }) {
  const total = clock.seconds * 1000;
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    setNow(Date.now());
    if (!clock.endsAt) return undefined;
    const t = setInterval(() => setNow(Date.now()), 200);
    return () => clearInterval(t);
  }, [clock.endsAt]);
  const left = clock.endsAt ? Math.min(total, Math.max(0, clock.endsAt - now)) : total;
  const away = !clock.endsAt && clock.waitingFor ? (names?.[clock.waitingFor === 'player1' ? 'p1' : 'p2'] || 'your friend') : null;
  return <ClockFace left={left} total={total} note={away ? `Starts when ${away} joins` : null} />;
}

// What to say when a player's time has run out (state.timer.last), or null.
export function burnNotice(last, localSide, names) {
  if (!last) return null;
  const mine = last.player === (localSide === 'p2' ? 'player2' : 'player1');
  const who = names?.[last.player === 'player1' ? 'p1' : 'p2'] || 'Your opponent';
  const hero = last.hero ? `${last.hero} is burned` : (mine ? 'Your next hero will be burned' : 'Their next hero will be burned');
  return mine ? `Time’s up. ${hero}.` : `${who} ran out of time. ${hero}.`;
}
