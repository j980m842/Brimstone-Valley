/**
 * LocalGameEngine - Offline game engine that mimics server socket behavior
 * Allows playing vs AI or local multiplayer without server connection
 */

/*
 * ==================== BOARD LAYOUT REFERENCE ====================
 * Each board is a 3x3 grid stored as a flat array [0..8]:
 *
 *   P1 Board        P2 Board
 *   [0, 1, 2]       [0, 1, 2]
 *   [3, 4, 5]       [3, 4, 5]
 *   [6, 7, 8]       [6, 7, 8]
 *
 * ROW DEFINITIONS (front/middle/back are relative to each player):
 *   P1: Front = [2,5,8], Middle = [1,4,7], Back = [0,3,6]
 *   P2: Front = [0,3,6], Middle = [1,4,7], Back = [2,5,8]
 *
 * COLUMN DEFINITIONS (vertical slices):
 *   Column 0 = [0,1,2], Column 1 = [3,4,5], Column 2 = [6,7,8]
 *
 * PROJECTILE/COLUMN TARGETING:
 *   - Columns mirror across boards (P1 col 0 targets P2 col 0, etc.)
 *   - Example: P1 casting from column [0,1,2] targets P2's [0,1,2]
 *   - Column attacks hit all 3 tiles in the target column
 *   - Projectiles hit front-most occupied tile first (P2: 0, then 1, then 2)
 *
 * VISUAL NOTE: The boards face each other, so P1's front (2,5,8) is
 * closest to P2's front (0,3,6).
 * ================================================================
 */

import { processMove, makeEmptyMain, makeReserve, firstPriority } from '../../shared/gameLogic.js';
import { QUEST_GROUPS } from '../../shared/heroQuests.js';
import { applyMapToNewGame } from '../../shared/mapSetup.js';
import { teamSize, tooFewForBans } from '../../shared/maps.js';
import { HEROES } from '../heroes.js';
import { cloneForWire, createStepEncoder, createStepDecoder } from '../../shared/statePatch.js';
import { loadRoundProgress, saveRoundProgress, clearRoundProgress, stateAfterSteps } from '../roundProgress.js';
import { markDirty, markDeleted } from '../online/cloudSync.js';
import { trialHeroes, TRIAL_POOL_SIZE } from '../trial/trialHeroes.js';
import { summonAfterRound } from '../tower/bossMinions.js';
import { GameRecorder } from '../review/gameRecorder.js';
import { clearClock } from '../challenge/challengeClock.js';
import { EFFECTS } from '../effects.js';
import { applyEffectsToTile } from '../spell.js';

// The round being watched is kept beside the save (its steps stored as
// patches to stay small), so leaving mid-round resumes at the same step.
const ROUND_KEY_PREFIX = 'bv_sp_round:';
const saveRoundSteps = (saveId, preState, steps) => {
  try {
    const encoder = createStepEncoder();
    const encoded = steps.map((s, i) => encoder.encode(cloneForWire(s), { full: i === 0 }));
    localStorage.setItem(ROUND_KEY_PREFIX + saveId, JSON.stringify({ preState: cloneForWire(preState), steps: encoded }));
    markDirty(`sp:${saveId}`);
  } catch (e) { /* too big for storage: the round just won't resume mid-way */ }
};
const loadRoundSteps = (saveId) => {
  try {
    const r = JSON.parse(localStorage.getItem(ROUND_KEY_PREFIX + saveId));
    if (!r || !Array.isArray(r.steps)) return null;
    const decoder = createStepDecoder();
    return { preState: r.preState, steps: r.steps.map((s) => decoder.decode(s).step) };
  } catch (e) { return null; }
};
const clearRoundSteps = (saveId) => {
  try { localStorage.removeItem(ROUND_KEY_PREFIX + saveId); } catch (e) { /* ignore */ }
  clearRoundProgress(`sp:${saveId}`);
  markDirty(`sp:${saveId}`);
};

// Games against the computer are saved on this device at every calm moment
// (each draft step, each move, and as soon as a round is computed), so they
// can be continued after the phone closes the page. Several can be open at
// once; each has its own slot.
const SAVES_KEY = 'bv_single_player_saves_v2';
const OLD_SAVE_KEY = 'bv_single_player_save_v1';

const readSaves = () => {
  try {
    const raw = localStorage.getItem(SAVES_KEY);
    const all = raw ? JSON.parse(raw) : {};
    // One-slot saves from the previous version become a slot here.
    const old = localStorage.getItem(OLD_SAVE_KEY);
    if (old) {
      const save = JSON.parse(old);
      if (save && save.state && save.meta) {
        const id = `sp-${save.savedAt || Date.now()}`;
        all[id] = { ...save, meta: { ...save.meta, saveId: id } };
        localStorage.setItem(SAVES_KEY, JSON.stringify(all));
      }
      localStorage.removeItem(OLD_SAVE_KEY);
    }
    return all && typeof all === 'object' ? all : {};
  } catch (e) {
    return {};
  }
};

const writeSaves = (all) => {
  localStorage.setItem(SAVES_KEY, JSON.stringify(all));
};

export const newSinglePlayerSaveId = () => `sp-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;

// Newest first.
export const listSinglePlayerSaves = () => Object.values(readSaves())
  .filter((s) => s && s.state && s.meta && s.meta.aiDifficulty && s.meta.saveId)
  .sort((a, b) => (b.savedAt || 0) - (a.savedAt || 0));

export const loadSinglePlayerSave = (saveId) => {
  const save = readSaves()[saveId];
  return save && save.state && save.meta ? save : null;
};

export const clearSinglePlayerSave = (saveId) => {
  if (!saveId) return;
  clearClock(saveId);
  clearRoundSteps(saveId);
  try {
    const all = readSaves();
    delete all[saveId];
    writeSaves(all);
  } catch (e) {}
  markDeleted(`sp:${saveId}`);
};

const sideHasLivingHero = (board) => (board || []).some((t) => t && t.hero && !t._dead && !(typeof t.currentHealth === 'number' && t.currentHealth <= 0));

// Sample n heroes from source array (Fisher-Yates shuffle)
const isDraftableHero = (hero) => hero && hero.draftable !== false;
const DRAFTABLE_HEROES = HEROES.filter(isDraftableHero);
const CLASSIC_DRAFT_POOL_SIZE = 30;
const FFA3_DRAFT_POOL_SIZE = 26;
function sampleHeroes(source, n) {
  const pool = Array.isArray(source) ? source.filter(isDraftableHero) : [];
  const shuffled = [...pool].sort(() => Math.random() - 0.5);
  return shuffled.slice(0, Math.max(0, Math.min(n, shuffled.length)));
}

const isSideAlive = (boardArr) => (boardArr || []).some(t => {
  if (!t || !t.hero) return false;
  if (t._dead) return false;
  if (typeof t.currentHealth === 'number' && t.currentHealth <= 0) return false;
  return true;
});

const getAliveSides = (state) => {
  if (!state) return [];
  const alive = [];
  if (isSideAlive(state.p1Main)) alive.push('p1');
  if (isSideAlive(state.p2Main)) alive.push('p2');
  if (state.gameMode === 'ffa3' && isSideAlive(state.p3Main)) alive.push('p3');
  return alive;
};

const getActiveOrder = (state) => {
  const alive = getAliveSides(state);
  const order = ['p1', 'p2', 'p3'];
  return order.filter(side => alive.includes(side));
};

const normalizePrioritySide = (prio) => (
  (prio === 'player1' || prio === 'p1') ? 'p1' : (prio === 'player2' || prio === 'p2') ? 'p2' : 'p3'
);

const sideToPlayerKey = (side) => (side === 'p1' ? 'player1' : (side === 'p2' ? 'player2' : 'player3'));

const markHeroMovedThisPhase = (tile) => {
  try {
    if (tile && tile.hero) tile.hero._movedThisMovementPhase = true;
  } catch (e) {}
};

const getNextPriorityPlayer = (state) => {
  const active = getActiveOrder(state);
  if (active.length === 0) return 'player1';
  const curSide = normalizePrioritySide(state.priorityPlayer);
  const idx = active.indexOf(curSide);
  const nextSide = active[(idx >= 0 ? (idx + 1) % active.length : 0)];
  return sideToPlayerKey(nextSide);
};

class LocalGameEngine {
  constructor(options = {}) {
    // { aiDifficulty } turns saving on for this game.
    this.saveMeta = options.saveMeta || null;
    // Called with the winner as soon as the last round is worked out.
    this.onDecided = options.onDecided || null;
    // { level, mode } records this game for review (src/review/gameRecorder.js).
    this.recordOpts = options.record || null;
    this.recorder = null;
    this.gameState = null;
    this.listeners = new Map();
    this.connected = true; // Always "connected" locally
    this.gameMode = 'classic';
    // Step queue for ACK-based animation sequencing
    this.stepQueue = [];
    this.stepIndex = 0;
    this.awaitingAck = false;
    this.pendingMovementStart = false;
    // Pause between round steps (the forfeit simulation plays them back to back).
    this.stepGapMs = typeof options.stepGapMs === 'number' ? options.stepGapMs : 50;
  }

  // Mimic socket.io's on() method
  on(event, callback) {
    if (!this.listeners.has(event)) {
      this.listeners.set(event, []);
    }
    this.listeners.get(event).push(callback);
  }

  // Mimic socket.io's off() method
  off(event, callback) {
    if (this.listeners.has(event)) {
      if (callback) {
        // Remove specific callback
        const callbacks = this.listeners.get(event);
        const index = callbacks.indexOf(callback);
        if (index > -1) {
          callbacks.splice(index, 1);
        }
      } else {
        // Remove all callbacks for this event (socket.io behavior when no callback specified)
        this.listeners.set(event, []);
      }
    }
  }

  _save(state) {
    if (!this.saveMeta || !this.saveMeta.saveId || !state || this.saveEnded) return;
    try {
      const all = readSaves();
      all[this.saveMeta.saveId] = {
        v: 2,
        createdAt: (all[this.saveMeta.saveId] && all[this.saveMeta.saveId].createdAt) || Date.now(),
        savedAt: Date.now(),
        meta: this.saveMeta,
        state: cloneForWire(state)
      };
      writeSaves(all);
      markDirty(`sp:${this.saveMeta.saveId}`);
    } catch (e) {
      console.warn('[LocalGameEngine] Could not save the game', e);
    }
  }

  // Continue a saved game: show its state as it was. If a round was being
  // watched, show the board at the step reached and play on from there.
  resume(state) {
    this.gameState = JSON.parse(JSON.stringify(state));
    if (this.recordOpts) {
      this.recorder = new GameRecorder({ ...this.recordOpts, resumed: true });
      this.recorder.noteSetup(this.gameState);
    }
    this.gameMode = this.gameState.gameMode || 'classic';
    this.stepQueue = [];
    this.stepIndex = 0;
    this.awaitingAck = false;
    this.pendingMovementStart = false;
    const saveId = this.saveMeta && this.saveMeta.saveId;
    const round = saveId ? loadRoundSteps(saveId) : null;
    if (round && round.steps.length) {
      const progress = loadRoundProgress(`sp:${saveId}`);
      const at = progress ? Math.max(0, Math.min(progress.index, round.steps.length)) : 0;
      if (at < round.steps.length) {
        this.stepQueue = round.steps;
        this.stepIndex = at;
        this.pendingMovementStart = true;
        this.resumingRound = true;
        // The saved state is the next movement phase; show the round as it
        // stood, then play the rest. The screen asks to start the round
        // itself; otherwise it starts after a moment.
        this._emit('gameState', { ...stateAfterSteps(round.preState, round.steps, at) });
        clearTimeout(this.resumeTimer);
        this.resumeTimer = setTimeout(() => this._startResumedRound(), 1200);
        return;
      }
      clearRoundSteps(saveId);
    }
    this._emit('gameState', { ...this.gameState });
  }

  _startResumedRound() {
    clearTimeout(this.resumeTimer);
    if (!this.resumingRound) return;
    this.resumingRound = false;
    this._sendNextStep();
  }

  // Emit event to listeners
  _emit(event, data) {
    if (event === 'gameState' && data && (data.phase === 'draft' || data.phase === 'movement')) {
      this._save(data);
    }
    if (this.listeners.has(event)) {
      this.listeners.get(event).forEach(callback => {
        try {
          callback(data);
        } catch (e) {
          console.error(`[LocalGameEngine] Error in ${event} listener:`, e);
        }
      });
    }
  }

  // Mimic socket.io's emit() method - process actions locally
  async emit(event, data) {
    
    
    switch (event) {
      case 'auth':
        // Local mode doesn't need auth
        this._emit('authResult', { ok: true, user: { username: 'Local Player' } });
        break;

      case 'resetGame':
        this._resetGame(data);
        break;

      case 'makeMove':
        await this._handleMove(data);
        break;

      case 'stepAck':
        // Handle animation step acknowledgement
        this._handleStepAck(data);
        break;

      case 'movementComplete':
        // Handle movement phase completion - transition back to battle phase
        this._handleMovementComplete(data);
        break;

      case 'movementMove':
        // Handle individual movement during movement phase
        this._handleMovementMove(data);
        break;

      case 'setTestState':
        // Handle test state setup (for TestBattle)
        this._handleSetTestState(data);
        break;

      case 'syncBattleState':
        // Handle battle state sync
        this._handleSyncBattleState(data);
        break;

      case 'challenge':
        this._handleChallenge(data);
        break;

      case 'leaveMatch':
        // No-op for local games
        break;

      case 'findMatch':
        // Local mode doesn't do matchmaking
        
        break;

      case 'cancelMatch':
        // No-op for local games
        break;

      default:
        
    }
  }

  // Initialize/reset game state
  _resetGame(payload = null) {
    const nextMode = payload && payload.gameMode ? payload.gameMode : this.gameMode;
    this.gameMode = nextMode || 'classic';
    const isFfa3 = this.gameMode === 'ffa3';
    // Trial by Fire (the guided first game): a fixed pool of the simplest
    // heroes and no bans.
    const isTrial = !!(payload && payload.trial);
    // New players (payload.starter): the same 16 starting heroes on every
    // map, and no bans, since 16 heroes can't cover both bans and picks.
    const isStarter = !isTrial && !isFfa3 && !!(payload && payload.starter);
    // Unlocked heroes (payload.heroPool: names): the draft uses only those.
    // Until there are enough for bans as well as picks, there are no bans.
    const poolNames = !isTrial && !isFfa3 && payload && Array.isArray(payload.heroPool) ? new Set(payload.heroPool) : null;
    const unlockedPool = poolNames ? DRAFTABLE_HEROES.filter((h) => poolNames.has(h.name)) : null;
    const size = teamSize(payload && payload.mapId);
    const picksNeeded = 2 * (size.total - (size.preplaced || 0));
    const useUnlocked = !!(unlockedPool && unlockedPool.length >= picksNeeded);
    const unlockedNoBans = useUnlocked && tooFewForBans(unlockedPool.length, payload && payload.mapId);
    // Sample heroes for the draft pool
    const availableHeroes = (isTrial || isStarter)
      ? sampleHeroes(trialHeroes(), TRIAL_POOL_SIZE)
      : useUnlocked
        ? sampleHeroes(unlockedPool, Math.min(unlockedPool.length, CLASSIC_DRAFT_POOL_SIZE))
        : sampleHeroes(
          DRAFTABLE_HEROES,
          isFfa3 ? FFA3_DRAFT_POOL_SIZE : CLASSIC_DRAFT_POOL_SIZE
        );
    // Daily challenge or hero quest: make sure its heroes are in the pool, each
    // in place of a random hero that isn't needed.
    const quest = (!isTrial && payload && payload.quest) || null;
    const include = !isTrial && payload && Array.isArray(payload.includeHeroes) ? [...payload.includeHeroes] : [];
    const group = quest && quest.group && QUEST_GROUPS[quest.group[0]] ? QUEST_GROUPS[quest.group[0]].is : null;
    const needed = (h) => include.includes(h.name) || (group && group(h));
    const putIn = (hero) => {
      if (!hero || availableHeroes.some((h) => h && h.name === hero.name)) return;
      const spare = availableHeroes.map((h, i) => (h && needed(h) ? -1 : i)).filter((i) => i >= 0);
      if (spare.length) availableHeroes[spare[Math.floor(Math.random() * spare.length)]] = hero;
    };
    include.forEach((name) => putIn(DRAFTABLE_HEROES.find((h) => h && h.name === name)));
    // A quest for several of a kind: enough of them for both sides, the
    // player's own heroes first.
    if (group) {
      const mine = poolNames || new Set();
      const more = sampleHeroes(DRAFTABLE_HEROES.filter((h) => group(h) && h.name !== quest.hero && !availableHeroes.includes(h)), DRAFTABLE_HEROES.length)
        .sort((a, b) => (mine.has(b.name) ? 1 : 0) - (mine.has(a.name) ? 1 : 0));
      const missing = quest.group[1] - availableHeroes.filter((h) => h && group(h)).length;
      more.slice(0, Math.max(0, missing)).forEach(putIn);
    }

    this.gameState = {
      phase: 'draft',
      step: 0,
      roundNumber: 0,
      p1Main: makeEmptyMain('player1'),
      p1Reserve: makeReserve('player1'),
      p2Main: makeEmptyMain('player2'),
      p2Reserve: makeReserve('player2'),
      ...(isFfa3 ? { p3Main: makeEmptyMain('player3'), p3Reserve: makeReserve('player3') } : {}),
      availableHeroes,
      bans: [],
      ...firstPriority(this.gameMode),
      gameMode: this.gameMode,
      ...(isTrial ? { trial: true } : {}),
      ...(isStarter ? { starter: true, noBans: true } : {}),
      // Trial by Ice's Skirmish: which stage's lessons the draft shows.
      ...(payload && payload.ice ? { ice: payload.ice } : {}),
      ...(unlockedNoBans ? { noBans: true } : {}),
      // Challenge Rival or a normal duel (shared/challenge.js).
      ...(payload && typeof payload.challenge === 'boolean' ? { challenge: payload.challenge ? { on: true, burns: 0, owed: 0 } : { on: false } } : {}),
      // The rival leaves these for the player (DraftBoard.jsx).
      ...(quest && quest.heroes && quest.heroes.length ? { questHeroes: quest.heroes } : {})
    };
    // Maps (not for Trial or 3-player games).
    if (!isTrial && !isFfa3 && payload && payload.mapId) {
      applyMapToNewGame(this.gameState, payload.mapId, { marketTeams: payload.marketTeams || null });
    }

    // Reset step queue state
    this.stepQueue = [];
    this.stepIndex = 0;
    this.awaitingAck = false;

    if (this.recordOpts) {
      if (this.recorder) this.recorder.finish({ left: true, state: null });
      this.recorder = new GameRecorder(this.recordOpts);
      this.recorder.noteSetup(this.gameState);
    }

    // Emit the new game state
    this._emit('gameState', { ...this.gameState });
    
  }

  // Challenge Rival, when a turn's time runs out: take a burn and play on
  // ('burn'), or finish the game as a normal duel ('normal').
  _handleChallenge(choice) {
    const gs = this.gameState;
    if (!gs || !gs.challenge || !gs.challenge.on) return;
    if (choice === 'normal') {
      gs.challenge = { ...gs.challenge, on: false, owed: 0 };
      if (this.recorder) this.recorder.noteChallenge('normal');
    } else if (choice === 'burn') {
      const hero = this._burnOne();
      gs.challenge = { ...gs.challenge, burns: gs.challenge.burns + 1, owed: gs.challenge.owed + (hero ? 0 : 1) };
      if (this.recorder && hero) this.recorder.noteChallenge('burn', hero);
    } else return;
    this._emit('gameState', { ...gs });
  }

  // Burns one of the player's living heroes at random, from the main board if
  // there is one there. A hero holds four effects, so heroes with room come
  // first: a burn never just replaces another. Returns the hero's name, or null
  // when none can take it (in the draft it then waits for the next pick).
  _burnOne() {
    const gs = this.gameState;
    const living = (key) => (gs[key] || []).map((t, i) => ({ key, i, t }))
      .filter(({ t }) => t && t.hero && !t._dead && !t.hero.isMinion && !(typeof t.currentHealth === 'number' && t.currentHealth <= 0));
    const main = living('p1Main');
    const all = main.length ? main : living('p1Reserve');
    const room = all.filter(({ t }) => (t.effects || []).filter((e) => e && !e._hidden).length < 4);
    const from = room.length || gs.phase === 'draft' ? room : all;
    if (!from.length) return null;
    const { key, i, t } = from[Math.floor(Math.random() * from.length)];
    const tile = { ...t, effects: [...(t.effects || [])] };
    // Before the battle a hero has no live stats yet, so only the effect is added.
    if (gs.phase === 'draft') tile.effects.push({ ...EFFECTS.Burn, duration: null });
    else applyEffectsToTile(tile, [EFFECTS.Burn]);
    gs[key] = gs[key].map((x, n) => (n === i ? tile : x));
    return tile.hero.name;
  }

  // Start the movement phase after a battle round
  _startMovementPhase() {
    const prio = this.gameState.priorityPlayer || 'player1';
    let prioShort = normalizePrioritySide(prio);
    let sequence;
    if (this.gameState.gameMode === 'ffa3') {
      const order = getActiveOrder(this.gameState);
      if (order.length <= 1) {
        this.gameState.movementPhase = null;
        this.gameState.phase = 'ready';
        this._emit('gameState', { ...this.gameState });
        return;
      }
      if (!order.includes(prioShort)) {
        prioShort = order[0];
        this.gameState.priorityPlayer = sideToPlayerKey(prioShort);
      }
      const prioIdx = order.indexOf(prioShort);
      const forward = prioIdx >= 0
        ? [...order.slice(prioIdx), ...order.slice(0, prioIdx)]
        : order;
      const backward = [...forward].reverse();
      sequence = [...forward, ...backward];
    } else {
      sequence = prioShort === 'p1' ? ['p1', 'p2', 'p2', 'p1'] : ['p2', 'p1', 'p1', 'p2'];
    }
    this.gameState.movementPhase = { sequence, index: 0 };
    this.gameState.phase = 'movement';
    
    this._emit('gameState', { ...this.gameState });
  }

  // Send the next step in the queue (ACK-based like the server)
  _sendNextStep() {
    if (this.awaitingAck) return;
    if (!this.stepQueue || this.stepIndex >= this.stepQueue.length) {
      // All steps complete
      this.stepQueue = [];
      this.stepIndex = 0;
      if (this.saveMeta && this.saveMeta.saveId) clearRoundSteps(this.saveMeta.saveId);
      
      
      // Start movement phase if it was pending (just like the server does)
      if (this.pendingMovementStart) {
        this.pendingMovementStart = false;
        this._startMovementPhase();
      }
      return;
    }
    const step = this.stepQueue[this.stepIndex];
    this.awaitingAck = true;
    
    this._emit('step', step);
  }

  // Handle stepAck from client
  _handleStepAck(data) {
    if (!this.awaitingAck) return;
    this.awaitingAck = false;
    this.stepIndex++;
    if (this.saveMeta && this.saveMeta.saveId && this.pendingMovementStart) {
      saveRoundProgress(`sp:${this.saveMeta.saveId}`, 0, this.stepIndex);
    }
    // Small delay before next step for smoother animations
    setTimeout(() => this._sendNextStep(), this.stepGapMs);
  }

  // Handle movement phase completion - transition back to battle
  _handleMovementComplete(payload) {
    if (!payload || !this.gameState) return;
    
    // Update board state with any movement changes
    if (payload.p1Main) this.gameState.p1Main = payload.p1Main;
    if (payload.p2Main) this.gameState.p2Main = payload.p2Main;
    if (payload.p3Main) this.gameState.p3Main = payload.p3Main;
    if (payload.p1Reserve) this.gameState.p1Reserve = payload.p1Reserve;
    if (payload.p2Reserve) this.gameState.p2Reserve = payload.p2Reserve;
    if (payload.p3Reserve) this.gameState.p3Reserve = payload.p3Reserve;
    if (payload.priorityPlayer) this.gameState.priorityPlayer = payload.priorityPlayer;
    // Transition back to battle phase
    this.gameState.phase = 'battle';
    
    this._emit('gameState', { ...this.gameState });
  }

  // Handle individual movement during movement phase (swap tiles)
  _handleMovementMove(payload) {
    if (!payload || !this.gameState || !this.gameState.movementPhase) return;
    
    const srcId = payload.sourceId;
    const dstId = payload.targetId;
    if (!srcId || !dstId) return;

    const mp = this.gameState.movementPhase;
    const mover = mp.sequence[mp.index];
    if (this.gameState.gameMode === 'ffa3' && !getActiveOrder(this.gameState).includes(mover)) {
      this._advanceMovementPhase();
      return;
    }

    // Helper to find tile by ID
    const findTileById = (tileId) => {
      const findIn = (arr, boardName) => {
        const idx = (arr || []).findIndex(t => t && t.id === tileId);
        if (idx !== -1) return { boardName, index: idx, tile: arr[idx] };
        return null;
      };
      const direct = findIn(this.gameState.p1Main, 'p1Main') || 
             findIn(this.gameState.p2Main, 'p2Main') || 
             findIn(this.gameState.p3Main, 'p3Main') || 
             findIn(this.gameState.p1Reserve, 'p1Reserve') || 
             findIn(this.gameState.p2Reserve, 'p2Reserve') ||
             findIn(this.gameState.p3Reserve, 'p3Reserve');
      if (direct) return direct;

      // Parse string-based tile IDs like "p1:2" or "p1reserve:0"
      if (typeof tileId === 'string') {
        const parts = tileId.split(':');
        if (parts.length === 2) {
          const [p, i] = parts;
          const idx = parseInt(i, 10);
          if (!isNaN(idx)) {
            const plow = p.toLowerCase();
            if (plow === 'p1') return { boardName: 'p1Main', index: idx, tile: (this.gameState.p1Main || [])[idx] };
            if (plow === 'p2') return { boardName: 'p2Main', index: idx, tile: (this.gameState.p2Main || [])[idx] };
            if (plow === 'p3') return { boardName: 'p3Main', index: idx, tile: (this.gameState.p3Main || [])[idx] };
            if (plow === 'p1reserve') return { boardName: 'p1Reserve', index: idx, tile: (this.gameState.p1Reserve || [])[idx] };
            if (plow === 'p2reserve') return { boardName: 'p2Reserve', index: idx, tile: (this.gameState.p2Reserve || [])[idx] };
            if (plow === 'p3reserve') return { boardName: 'p3Reserve', index: idx, tile: (this.gameState.p3Reserve || [])[idx] };
          }
        } else if (parts.length === 3 && parts[1] === 'reserve') {
          const idx = parseInt(parts[2], 10);
          if (!isNaN(idx)) {
            if (parts[0] === 'p1') return { boardName: 'p1Reserve', index: idx, tile: (this.gameState.p1Reserve || [])[idx] };
            if (parts[0] === 'p2') return { boardName: 'p2Reserve', index: idx, tile: (this.gameState.p2Reserve || [])[idx] };
            if (parts[0] === 'p3') return { boardName: 'p3Reserve', index: idx, tile: (this.gameState.p3Reserve || [])[idx] };
          }
        } else if (tileId.includes('player1-main-') || tileId.includes('player2-main-') || tileId.includes('player3-main-') || tileId.includes('player1-reserve-') || tileId.includes('player2-reserve-') || tileId.includes('player3-reserve-')) {
          const m = tileId.match(/(player1|player2|player3)-(main|reserve)-(\d+)/);
          if (m) {
            const side = m[1] === 'player1' ? 'p1' : (m[1] === 'player2' ? 'p2' : 'p3');
            const kind = m[2];
            const idx = parseInt(m[3], 10);
            if (kind === 'main') return { boardName: side === 'p1' ? 'p1Main' : (side === 'p2' ? 'p2Main' : 'p3Main'), index: idx, tile: (side === 'p1' ? this.gameState.p1Main : (side === 'p2' ? this.gameState.p2Main : this.gameState.p3Main))[idx] };
            return { boardName: side === 'p1' ? 'p1Reserve' : (side === 'p2' ? 'p2Reserve' : 'p3Reserve'), index: idx, tile: (side === 'p1' ? this.gameState.p1Reserve : (side === 'p2' ? this.gameState.p2Reserve : this.gameState.p3Reserve))[idx] };
          }
        }
      }
      return null;
    };

    const src = findTileById(srcId);
    const dst = findTileById(dstId);
    const note = (outcome) => { if (this.recorder) this.recorder.noteMove(this.gameState, mover, srcId, dstId, outcome); };
    if (!src || !dst) {
      note('refused: no such tile');
      console.log('[LocalGameEngine] movementMove: Invalid source/target, advancing as skip');
      this._advanceMovementPhase();
      return;
    }

    const srcPlayer = src.boardName.startsWith('p1') ? 'p1' : (src.boardName.startsWith('p2') ? 'p2' : 'p3');
    if (srcPlayer !== mover) {
      note(`refused: ${srcPlayer} tried to move on ${mover}'s turn`);
      console.log('[LocalGameEngine] movementMove: Wrong player trying to move', srcPlayer, 'vs', mover);
      this._advanceMovementPhase();
      return;
    }

    // Prevent bosses from being moved into reserve slots
    const dstIsReserve = dst.boardName.includes('Reserve');
    if (dstIsReserve && src?.tile?.hero?.isBoss) {
      note('refused: boss cannot go to reserve');
      console.log('[LocalGameEngine] movementMove: BLOCKED - boss cannot move to reserve');
      // Advance the phase (treat as skip)
      this._advanceMovementPhase();
      return;
    }

    // Validate: moving from reserve to main should not exceed 5 heroes
    const srcIsReserve = src.boardName.includes('Reserve');
    const dstIsMain = dst.boardName.includes('Main');
    if (srcIsReserve && dstIsMain) {
      const countsTowardMainLimit = (tile) => tile && tile.hero && !tile._dead && !tile._revivedExtra && tile.hero.isMinion !== true;
      const mainBoard = srcPlayer === 'p1' ? this.gameState.p1Main : (srcPlayer === 'p2' ? this.gameState.p2Main : this.gameState.p3Main);
      const mainAliveCount = (mainBoard || []).filter(countsTowardMainLimit).length;
      const dstTile = dst.tile;
      const dstHasLivingHero = countsTowardMainLimit(dstTile);
      
      if (!dstHasLivingHero && mainAliveCount >= 5) {
        note('refused: main board already has 5');
        console.log('[LocalGameEngine] movementMove: BLOCKED - would exceed 5 heroes');
        // Advance the phase (treat as skip)
        this._advanceMovementPhase();
        return;
      }
    }

    note(srcId === dstId ? 'skip' : 'applied');

    // Perform the swap
    const getBoardRef = (name) => {
      if (name === 'p1Main') return this.gameState.p1Main;
      if (name === 'p2Main') return this.gameState.p2Main;
      if (name === 'p3Main') return this.gameState.p3Main;
      if (name === 'p1Reserve') return this.gameState.p1Reserve;
      if (name === 'p2Reserve') return this.gameState.p2Reserve;
      return this.gameState.p3Reserve;
    };

    const boardA = getBoardRef(src.boardName);
    const boardB = getBoardRef(dst.boardName);
    const tmp = boardA[src.index];
    boardA[src.index] = boardB[dst.index];
    boardB[dst.index] = tmp;

    // A skip (a hero "moved" onto its own tile) is not a move: Pay The Toll ignores it.
    if (src.boardName !== dst.boardName || src.index !== dst.index) {
      markHeroMovedThisPhase(boardA[src.index]);
      markHeroMovedThisPhase(boardB[dst.index]);
    }

    this._advanceMovementPhase();
  }

  // Helper to advance movement phase index
  _advanceMovementPhase() {
    const mp = this.gameState.movementPhase;
    const nextIndex = mp.index + 1;
    
    if (nextIndex >= mp.sequence.length) {
      // Movement complete - transition to ready phase
      this.gameState.movementPhase = null;
      this.gameState.phase = 'ready';
      if (this.gameState.gameMode === 'ffa3') {
        this.gameState.priorityPlayer = getNextPriorityPlayer(this.gameState);
      } else {
        this.gameState.priorityPlayer = (this.gameState.priorityPlayer === 'player1' || this.gameState.priorityPlayer === 'p1') ? 'player2' : 'player1';
      }
      if (this.recorder) this.recorder.noteMovesDone(this.gameState);
      console.log('[LocalGameEngine] Movement complete, switching to ready phase, new priority:', this.gameState.priorityPlayer);
    } else {
      this.gameState.movementPhase = { ...mp, index: nextIndex };
      console.log('[LocalGameEngine] Movement advanced to index', nextIndex, 'next mover:', mp.sequence[nextIndex]);
    }
    
    this._emit('gameState', { ...this.gameState });
  }

  // Handle test state setup (for TestBattle component)
  _handleSetTestState(testState) {
    try {
      console.log('[LocalGameEngine] Setting test game state');
      this.gameState = testState || this.gameState;
      if (!this.gameState.phase) this.gameState.phase = 'battle';
      if (!this.gameState.priorityPlayer) this.gameState.priorityPlayer = 'player1';
      
      // Reset round/step state so test battles can start immediately
      this.stepQueue = [];
      this.stepIndex = 0;
      this.awaitingAck = false;
      this.pendingMovementStart = false;
      
      if (this.gameState.movementPhase) delete this.gameState.movementPhase;
      
      this._emit('gameState', { ...this.gameState });
    } catch (error) {
      console.error('[LocalGameEngine] Error setting test state:', error);
    }
  }

  // Handle battle state sync (for visual movement sync)
  _handleSyncBattleState(payload) {
    if (!payload || !this.gameState) return;
    
    if (payload.p1Main) this.gameState.p1Main = payload.p1Main;
    if (payload.p2Main) this.gameState.p2Main = payload.p2Main;
    if (payload.p3Main) this.gameState.p3Main = payload.p3Main;
    if (payload.p1Reserve) this.gameState.p1Reserve = payload.p1Reserve;
    if (payload.p2Reserve) this.gameState.p2Reserve = payload.p2Reserve;
    if (payload.p3Reserve) this.gameState.p3Reserve = payload.p3Reserve;
    if (payload.priorityPlayer) this.gameState.priorityPlayer = payload.priorityPlayer;
    if (payload.phase) this.gameState.phase = payload.phase;
    
    // Emit ack if requested
    if (payload.requestAck) {
      this._emit('syncBattleAck', { ok: true });
    }
    
    this._emit('gameState', { ...this.gameState });
  }

  // Handle game moves
  async _handleMove(action) {
    if (!this.gameState) {
      console.warn('[LocalGameEngine] No game state, resetting...');
      this._resetGame();
      return;
    }

    // While a round plays, its result is already in gameState. The screen only
    // has the board as shown so far (it sends it when a first round is resumed),
    // and taking that would undo whatever the round has left to show.
    if (action && action.type === 'syncBattleState' && this.stepQueue && this.stepQueue.length) {
      this._emit('syncBattleAck', { ok: true, requestId: action.requestId || null });
      return;
    }

    // A round left partway is already worked out: just play the rest.
    if (action && action.type === 'startRound' && this.resumingRound) {
      this._startResumedRound();
      return;
    }
    if (action && action.type === 'startRound' && this.stepQueue && this.stepIndex < this.stepQueue.length) return;

    try {
      const draftStep = this.gameState.step;
      const preRound = action && action.type === 'startRound' ? cloneForWire(this.gameState) : null;
      if (this.recorder && action && action.type === 'startRound') this.recorder.roundStart(this.gameState);
      // Process the move using shared game logic
      const result = await processMove(this.gameState, action, null, { returnSteps: true });
      
      if (result.state) {
        this.gameState = result.state;
      } else {
        this.gameState = result;
      }

      if (action && action.type === 'startRound') this._bossSummons(result.steps);

      // Burns taken before the player had a hero land on their first one.
      if (action && action.type === 'draftHero' && this.gameState.challenge && this.gameState.challenge.owed > 0) {
        let { owed } = this.gameState.challenge;
        while (owed > 0) {
          const hero = this._burnOne();
          if (!hero) break;
          owed -= 1;
          if (this.recorder) this.recorder.noteChallenge('burn', hero);
        }
        this.gameState.challenge = { ...this.gameState.challenge, owed };
      }

      if (this.recorder && action) {
        if (action.type === 'draftHero' || action.type === 'banHero' || action.type === 'advanceDraft') this.recorder.noteDraft(action, draftStep);
        else if (action.type === 'startBattle') this.recorder.noteBattleStart(this.gameState);
        else if (action.type === 'startRound') {
          this.recorder.roundEnd(result.steps, this.gameState);
          const steps = result.steps || [];
          const winner = steps.map((st) => st && st.winner).find(Boolean) || (this.gameState.lastAction && this.gameState.lastAction.winner) || null;
          const ended = !!winner || steps.some((st) => st && st.type === 'gameEnd')
            || !sideHasLivingHero(this.gameState.p1Main) || !sideHasLivingHero(this.gameState.p2Main);
          if (ended) this.recorder.finish({ winner: winner || 'unknown', state: this.gameState });
        }
      }

      // If there are step animations (for battle), queue them for ACK-based delivery
      // For startRound actions, do NOT emit gameState immediately - let step animations
      // drive the state updates to avoid heroes disappearing and premature winner detection.
      // The final state (including winner) will be applied via step events.
      if (action.type === 'startRound' && this.saveMeta) {
        // Save where this round leaves things (the next movement phase), so
        // closing the page mid-round doesn't lose or replay it.
        const ended = (result.steps || []).some((s) => s && (s.type === 'gameEnd' || (s.type === 'roundComplete' && s.winner)))
          || !sideHasLivingHero(this.gameState.p1Main) || !sideHasLivingHero(this.gameState.p2Main);
        if (ended) {
          this.saveEnded = true;
          if (this.onDecided) {
            const p1 = sideHasLivingHero(this.gameState.p1Main);
            const p2 = sideHasLivingHero(this.gameState.p2Main);
            this.onDecided((result.steps || []).map((s) => s && s.winner).find(Boolean)
              || (this.gameState.lastAction && this.gameState.lastAction.winner)
              || (p1 === p2 ? 'draw' : (p1 ? 'player1' : 'player2')),
              (result.steps || []).map((s) => s && s.gameResults).find(Boolean) || null);
          }
          clearSinglePlayerSave(this.saveMeta.saveId);
        } else {
          const after = cloneForWire(this.gameState);
          const prio = normalizePrioritySide(after.priorityPlayer || 'player1');
          after.movementPhase = { sequence: prio === 'p1' ? ['p1', 'p2', 'p2', 'p1'] : ['p2', 'p1', 'p1', 'p2'], index: 0 };
          after.phase = 'movement';
          this._save(after);
          if (preRound && result.steps && result.steps.length) {
            saveRoundSteps(this.saveMeta.saveId, preRound, result.steps);
            saveRoundProgress(`sp:${this.saveMeta.saveId}`, 0, 0);
          }
        }
      }

      if (result.steps && result.steps.length > 0) {
        this.stepQueue = result.steps;
        this.stepIndex = 0;
        this.awaitingAck = false;
        
        // Set pending movement start for battle rounds (like the server does)
        if (action.type === 'startRound') {
          this.pendingMovementStart = true;
        }
        
        // Start sending steps - state will be applied progressively via step events
        this._sendNextStep();
      } else {
        // No steps - emit state immediately (for non-battle actions like draft picks)
        this._emit('gameState', { ...this.gameState });
        // The battle screen waits for this before each round (as the server sends it).
        if (action.type === 'syncBattleState') this._emit('syncBattleAck', { ok: true, requestId: action.requestId || null });
      }

    } catch (error) {
      console.error('[LocalGameEngine] Error processing move:', error);
      this._emit('error', 'Failed to process move: ' + error.message);
    }
  }

  // A Tower boss calls new minions once the round is over: one more step,
  // shown just before the round closes.
  _bossSummons(steps) {
    const last = steps && steps[steps.length - 1];
    if (!last || last.type !== 'roundComplete' || last.winner || !last.state) return;
    if (!sideHasLivingHero(this.gameState.p1Main) || !sideHasLivingHero(this.gameState.p2Main)) return;
    const summon = summonAfterRound(this.gameState);
    if (!summon) return;
    const p2Main = cloneForWire(this.gameState.p2Main);
    const p2Reserve = cloneForWire(this.gameState.p2Reserve);
    steps.splice(steps.length - 1, 0, { type: 'bossSummon', seq: last.seq, ...summon, state: { ...last.state, p2Main, p2Reserve } });
    last.seq += 1;
    last.state = { ...last.state, p2Main, p2Reserve };
    this.gameState.lastAction = last;
  }

  // Close connection (no-op for local)
  close() {
    clearTimeout(this.resumeTimer);
    if (this.recorder) this.recorder.finish({ left: true, state: this.gameState });
    console.log('[LocalGameEngine] Connection closed');
    this.connected = false;
  }

  // Reconnect (no-op for local)
  connect() {
    console.log('[LocalGameEngine] Reconnected');
    this.connected = true;
    this._emit('connect');
  }
}

// Factory function to create local engine or attempt server connection
export function createOfflineSocket(options = {}) {
  return new LocalGameEngine(options);
}

export default LocalGameEngine;
