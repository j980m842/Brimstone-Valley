import { processMove, indexToRow } from '../../shared/gameLogic.js';
import { cloneForWire } from '../../shared/statePatch.js';
import { finishDraft } from '../ai/playAnySide.js';
import { fullBrainFinishDraft } from '../ai/fullBrain.js';
import { draftActions } from '../../shared/maps.js';

// After a forfeit, the computer plays the rest of the game for both sides at
// hyper speed, straight away, then shows how it would have ended. Nothing is
// recorded.
// Who plays both sides, whoever the game was against: the strongest rival that
// moves well within a second even when he hurries.
export const SIM_LEVEL = 'cpu12';
export const SIM_MOVE_MS = 150;   // thinking time per move
export const SIM_SPEED = 24;      // battle animation speed
export const SIM_PLAY_SPEED = 16; // spell animations and pauses

async function restOfDraft(state) {
  let s = state;
  const actions = draftActions(s.mapId, { noBans: !!s.noBans });
  if (Number(s.step || 0) >= actions.length) return s;
  const picks = await fullBrainFinishDraft(s);
  for (let i = Number(s.step || 0); i < actions.length; i += 1) {
    const { type, player } = actions[i];
    const side = player === 'player1' ? 'p1' : 'p2';
    s = { ...s, step: i };
    if (type === 'ban') { s = await processMove(s, { type: 'advanceDraft' }); continue; }
    const [name, reserve, index] = picks[side].shift();
    const pool = s.marketTeams ? s.marketTeams[player] : s.availableHeroes;
    const hero = cloneForWire(pool.find((h) => h.name === name));
    if (hero.fixedPositional) hero._startingRow = reserve ? 'reserve' : ['front', 'middle', 'back'][indexToRow(index, side)];
    s = await processMove(s, { type: 'draftHero', hero, player, tileIndex: index, tileType: reserve ? 'reserve' : 'main' });
  }
  return s;
}

// The game ready to play on: a draft finished, a move phase carried on from the
// move it was at; a round that was playing starts over.
export async function prepareSimStart(state) {
  let s = cloneForWire(state);
  if (s.winner) return s;
  if (s.phase === 'draft') {
    try {
      s = await restOfDraft(s);
    } catch (e) { // his brain didn't load
      console.error('[ForfeitSim] a rival below finishes the draft', e);
      s = await finishDraft(s, 'cpu7', 20);
    }
    s = await processMove(s, { type: 'startBattle' });
  }
  if (!(s.phase === 'movement' && s.movementPhase && Array.isArray(s.movementPhase.sequence))) {
    s.phase = 'battle';
    s.movementPhase = null;
  }
  s.lastAction = null;
  return s;
}
