// Lets signed-in players' friends watch any game they play, including games
// that run only on this device (against the computer, Trial by Fire, duels,
// the Story, the Tower).
//
// The draft and battle screens report what they show here. This module:
//   - tells the server, in a few words, that this player is in a game (so
//     friends see "In a game · vs Dimwick"), and when they leave it;
//   - only while at least one friend is watching (the server says so), sends
//     the game itself: its state, and each battle step, compressed to board
//     changes the same way the server compresses live games.
// The server passes all of it to the watchers' normal draft and battle screens.
import { useEffect } from 'react';
import { cloneForWire, createStepEncoder } from '../../shared/statePatch.js';
import { computerById } from '../ai/computers.js';

let socket = null;
let watchers = 0;
let playing = null; // { label, players, side, mode, phase, round } or null
let lastState = null; // the last game state shown
let encoder = createStepEncoder();
let nextStepFull = true;
let idleTimer = null;
let statusSent = '';

const send = (event, payload) => {
  try {
    if (socket && socket.connected) socket.emit(event, payload);
  } catch (e) { /* never let watching break the game */ }
};

const sendStatus = (force = false) => {
  const key = JSON.stringify(playing);
  if (!force && key === statusSent) return;
  statusSent = key;
  send('playing', playing);
};

const sendState = () => {
  if (!watchers || !playing || !lastState) return;
  send('relayState', { state: cloneForWire(lastState), context: playing });
};

// The online socket (App calls this once it exists).
export function setRelaySocket(s) {
  if (socket === s) return;
  socket = s;
  if (!s) return;
  s.on('connect', () => { statusSent = ''; watchers = 0; sendStatus(true); });
  // The server tells us how many friends are watching right now.
  s.on('watchersChanged', (p) => {
    const before = watchers;
    watchers = Math.max(0, Number((p && p.count) || 0));
    if (watchers > before) { nextStepFull = true; sendState(); }
  });
  // A watcher joined late or lost track: send everything afresh.
  s.on('relayWanted', () => { nextStepFull = true; sendState(); });
}

// A draft or battle screen is showing a game. `info` describes it.
export function relayShowing(info, state) {
  if (idleTimer) { clearTimeout(idleTimer); idleTimer = null; }
  playing = info ? { ...info } : null;
  if (state) lastState = state;
  sendStatus();
}

// The game state the screen is showing changed.
export function relayState(state) {
  if (!state) return;
  lastState = state;
  if (playing && (state.phase !== playing.phase || state.roundNumber != null)) {
    const round = typeof state.roundNumber === 'number' ? state.roundNumber + 1 : null;
    if (playing.phase !== state.phase || playing.round !== round) {
      playing = { ...playing, phase: state.phase || null, round };
      sendStatus();
    }
  }
  sendState();
}

// One battle step, as the battle screen received it (full boards).
export function relayStep(step) {
  if (!watchers || !playing || !step) return;
  try {
    const wire = encoder.encode(cloneForWire(step), { full: nextStepFull });
    nextStepFull = false;
    send('relayStep', wire);
  } catch (e) { /* ignore */ }
}

// The screen closed. Screens hand over to each other (draft to battle), so
// wait a moment before saying the game is over.
export function relayStopped() {
  if (idleTimer) clearTimeout(idleTimer);
  idleTimer = setTimeout(() => {
    idleTimer = null;
    playing = null;
    lastState = null;
    encoder = createStepEncoder();
    nextStepFull = true;
    sendStatus();
  }, 2500);
}

// Short words for what kind of game it is, for friends' lists
// ("Playing Trial by Fire vs Dimwick").
const computerName = (id) => {
  const c = computerById(id);
  return (c && c.name) || 'the computer';
};
export function describeGame({ aiDifficulty = null, trial = false, towerLevel = null, asyncDuel = false, story = false, matchPlayers = null, localSide = null, gameMode = 'classic' } = {}) {
  const side = localSide === 'p2' ? 'p2' : (localSide === 'p3' ? 'p3' : 'p1');
  const names = matchPlayers || {};
  const others = ['p1', 'p2', 'p3', 'p4'].filter((k) => k !== side && names[k]).map((k) => names[k]);
  const foe = aiDifficulty ? computerName(aiDifficulty) : (others.length ? others.join(' & ') : null);
  let label;
  if (towerLevel != null) label = `Tower of Shattered Champions · floor ${towerLevel}`;
  else if (story) label = `Relic Hunt${foe ? ` vs ${foe}` : ''}`;
  else if (trial) label = `Trial by Fire${foe ? ` vs ${foe}` : ''}`;
  else if (asyncDuel) label = `a duel${foe ? ` vs ${foe}` : ''}`;
  else if (gameMode === 'ffa3') label = `a three-player game${foe ? ` vs ${foe}` : ''}`;
  else if (gameMode === 'league4') label = 'a league game';
  else label = foe ? `vs ${foe}` : 'a game';
  const players = { p1: names.p1 || null, p2: names.p2 || null, ...(names.p3 ? { p3: names.p3 } : {}) };
  // Against the computer the other side is the computer.
  const otherSide = side === 'p1' ? 'p2' : 'p1';
  if (aiDifficulty && !players[otherSide]) players[otherSide] = foe;
  return { label, side, players, mode: gameMode || 'classic' };
}

// For the draft and battle screens: report the game while the screen shows
// it. `info` comes from describeGame; pass enabled false for things that
// aren't real games (the forfeit simulation) or when watching someone else.
export function useGameRelay(enabled, info, gameState) {
  const key = enabled && info ? JSON.stringify(info) : '';
  useEffect(() => {
    if (!key) return undefined;
    relayShowing(JSON.parse(key), gameState);
    return () => relayStopped();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  useEffect(() => {
    if (key && gameState) relayState(gameState);
  }, [key, gameState]);
}
