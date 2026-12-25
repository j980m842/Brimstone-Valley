// The battle being fought in Tower or Relic Hunt, kept on this device so
// leaving (or the page closing) picks up where it stopped, like a game
// against a rival. One battle per mode.
import { createOfflineSocket, loadSinglePlayerSave, clearSinglePlayerSave } from './LocalGameEngine.js';

const keyOf = (mode) => `bv_run_battle:${mode}`;
const saveIdOf = (mode) => `run-${mode}`;

const read = (mode) => { try { return JSON.parse(localStorage.getItem(keyOf(mode))) || null; } catch (e) { return null; } };
const write = (mode, record) => { try { localStorage.setItem(keyOf(mode), JSON.stringify(record)); } catch (e) { /* ignore */ } };

export function clearRunBattle(mode) {
  try { localStorage.removeItem(keyOf(mode)); } catch (e) { /* ignore */ }
  clearSinglePlayerSave(saveIdOf(mode));
}

// `id` names the battle (run + level or stop); `data` is whatever the mode
// needs to bring it back (the enemies, the guest hero).
export function startRunBattle(mode, id, data = {}) {
  clearRunBattle(mode);
  // Each attempt keeps its own battle log.
  const record = { id, data, logKey: `run:${mode}:${Date.now().toString(36)}` };
  write(mode, record);
  return record;
}

// { id, data, logKey, winner, result, state }: `winner` and the player's `result`
// (shared/gameStats.js gameSummary) once the last round is decided,
// `state` once a round has been played.
export function openRunBattle(mode, id) {
  const record = read(mode);
  if (!record || record.id !== id) return null;
  const save = loadSinglePlayerSave(saveIdOf(mode));
  return { ...record, state: save ? save.state : null };
}

export function createRunSocket(mode) {
  return createOfflineSocket({
    saveMeta: { saveId: saveIdOf(mode), run: mode },
    onDecided: (winner, results) => {
      const record = read(mode);
      if (record) write(mode, { ...record, winner, result: (results && results.player1) || null });
    },
  });
}
