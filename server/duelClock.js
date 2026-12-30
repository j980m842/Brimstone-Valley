// Move timers for duels between players. The clock runs here, in real time,
// whether or not a player has the game open. Each time it runs out, a random
// hero of theirs is burned and their clock starts again. When none of their
// heroes can hold another burn, they lose the duel.
//
// A timed game's state carries `timer`:
//   { seconds, burns, owed, last }  burns taken by each player; burns waiting
//     for a hero to land on (nobody drafted yet); and the latest one.
import { teamSize } from '../shared/maps.js';
import { burnRandomHero } from '../src/challenge/burnHero.js';

const BURNS_PER_HERO = 4;
// A move sent in the last moment still counts if it arrives this late.
export const LATE_MS = 800;

export const newTimer = (seconds) => ({
  seconds,
  burns: { player1: 0, player2: 0 },
  owed: { player1: 0, player2: 0 },
  last: null,
});

// The player's time ran out. Returns true when they are out of the duel.
export function timeoutBurn(state, playerKey) {
  const timer = state.timer;
  const hero = burnRandomHero(state, playerKey === 'player1' ? 'p1' : 'p2', { roomOnly: true });
  if (!hero && state.phase !== 'draft') return true;
  const burns = { ...timer.burns, [playerKey]: timer.burns[playerKey] + 1 };
  const owed = hero ? timer.owed : { ...timer.owed, [playerKey]: timer.owed[playerKey] + 1 };
  state.timer = { ...timer, burns, owed, last: { player: playerKey, hero, n: burns.player1 + burns.player2 } };
  return burns[playerKey] >= teamSize(state.mapId || 'grand').total * BURNS_PER_HERO;
}

// Burns taken before a player had a hero land once one is drafted.
export function settleBurns(state) {
  if (!state.timer || state.phase !== 'draft') return;
  const owed = { ...state.timer.owed };
  for (const key of ['player1', 'player2']) {
    while (owed[key] > 0 && burnRandomHero(state, key === 'player1' ? 'p1' : 'p2')) owed[key] -= 1;
  }
  state.timer = { ...state.timer, owed };
}
