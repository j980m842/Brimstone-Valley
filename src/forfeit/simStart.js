import { processMove } from '../../shared/gameLogic.js';
import { cloneForWire } from '../../shared/statePatch.js';
import { finishDraft, decideMove, applySwap } from '../ai/playAnySide.js';

// After a forfeit, the computer plays the rest of the game for both sides at
// hyper speed, then shows how it would have ended. Nothing is recorded.
export const SIM_MOVE_MS = 500;   // thinking time per move
export const SIM_SPEED = 24;      // battle animation speed
export const SIM_PLAY_SPEED = 16; // spell animations and pauses

const sideOf = (m) => (m === 'player1' ? 'p1' : m === 'player2' ? 'p2' : m);

// The game brought to the start of a round: the draft finished, the move
// phase being played finished; a round that was playing starts over.
export async function prepareSimStart(state, level, moveMs = SIM_MOVE_MS) {
  let s = cloneForWire(state);
  if (s.winner) return s;
  if (s.phase === 'draft') {
    s = await finishDraft(s, level, moveMs);
    s = await processMove(s, { type: 'startBattle' });
  } else if (s.phase === 'movement' && s.movementPhase && Array.isArray(s.movementPhase.sequence)) {
    const sequence = s.movementPhase.sequence.map(sideOf);
    for (let index = Number(s.movementPhase.index || 0); index < sequence.length; index += 1) {
      const side = sequence[index];
      let move = null;
      try { move = await decideMove(level, side, s, { sequence, index }, moveMs); } catch (e) { move = null; }
      s = applySwap(s, side, move);
      await new Promise((r) => setTimeout(r, 0));
    }
    // Priority passes to the other side after the moves, as in the game.
    s.priorityPlayer = sideOf(s.priorityPlayer) === 'p1' ? 'player2' : 'player1';
  }
  s.phase = 'battle';
  s.movementPhase = null;
  s.lastAction = null;
  return s;
}

