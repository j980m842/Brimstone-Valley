// Lets the normal draft and battle screens play an async duel.
//
// It looks like the socket those screens already use: they emit bans, picks
// and moves, and receive game states and battle steps. Behind it, moves go to
// the server over HTTP, and a round the server has already fought is played
// back from its stored steps whenever this player hasn't watched it yet.
import * as api from './asyncApi.js';
import { createStepDecoder } from '../../shared/statePatch.js';
import { stampClock } from '../challenge/DuelTimer.jsx';
import { loadRoundProgress, saveRoundProgress, clearRoundProgress, stateAfterSteps } from '../roundProgress.js';

const FIRST_ROUND_START_MS = 2600; // after the coin-flip sign settles
const ROUND_START_MS = 900;
const DRAFT_DONE_PAUSE_MS = 2200;

export default class AsyncMatchSocket {
  constructor(matchId, { onView = null, onError = null } = {}) {
    this.matchId = matchId;
    this.progressKey = `duel:${matchId}`;
    this.resumeIndex = 0;
    this.onView = onView;
    this.onError = onError;
    this.listeners = new Map();
    this.connected = true;
    this.closed = false;
    this.view = null;
    this.shownState = null; // the last state handed to the screens
    this.playback = null; // { round, index, awaitingAck }
    this.pendingRound = null;
    this.startTimer = null;
    this.held = false; // the battle screen asked to wait (Trial by Fire guide)
    this.startWhenFreed = false;
    this.busy = false;
    // Backup for missed live updates: look again now and then while waiting.
    this.pollTimer = setInterval(() => {
      const v = this.view;
      if (!v || v.status === 'finished' || v.yourTurn || this.playback || this.pendingRound) return;
      if (typeof document !== 'undefined' && document.visibilityState !== 'visible') return;
      this.refresh(true);
    }, 20000);
  }

  on(event, cb) {
    if (!this.listeners.has(event)) this.listeners.set(event, []);
    this.listeners.get(event).push(cb);
  }

  off(event, cb) {
    if (!this.listeners.has(event)) return;
    if (!cb) { this.listeners.set(event, []); return; }
    const list = this.listeners.get(event);
    const i = list.indexOf(cb);
    if (i > -1) list.splice(i, 1);
  }

  _emit(event, data) {
    (this.listeners.get(event) || []).slice().forEach((cb) => {
      try { cb(data); } catch (e) { console.error(`[AsyncMatch] ${event} listener failed`, e); }
    });
  }

  _showState(state) {
    if (!state || this.closed) return;
    this.shownState = state;
    this._emit('gameState', JSON.parse(JSON.stringify(state)));
  }

  _fail(e) {
    console.warn('[AsyncMatch]', e && e.message);
    if (this.onError) this.onError(e);
  }

  // Fetch the latest version of the match from the server.
  async refresh(onlyIfChanged = false) {
    if (this.closed) return;
    try {
      const v = this.view;
      const since = onlyIfChanged && v && v.version != null ? `${v.version}:${v.seenRound || 0}` : null;
      const view = await api.getMatch(this.matchId, since);
      if (!view) return; // nothing new
      this.applyView(view);
    } catch (e) {
      this._fail(e);
    }
  }

  applyView(view) {
    if (!view || this.closed) return;
    const prevView = this.view;
    if (prevView && view.version != null && prevView.version != null && view.version < prevView.version) return;
    // Views from the server say how long is left; the ones kept here say when.
    if (view.clock && view.clock.endsAt === undefined) view = { ...view, clock: stampClock(view.clock) };
    this.view = view;
    if (this.onView) this.onView(view, prevView);
    // A timed duel's clock starts once both players have it open.
    if (view.timer && view.status === 'active' && !this.saidReady) {
      this.saidReady = true;
      api.readyMatch(this.matchId).then((v) => this.applyView(v)).catch(() => { this.saidReady = false; });
    }

    // Mid-playback: finish watching first; the new state is shown afterwards.
    if (this.playback || this.pendingRound) return;

    const round = view.round;
    if (round && round.number > (view.seenRound || 0) && Array.isArray(round.steps) && round.steps.length) {
      this._queueRound(round, prevView);
      return;
    }
    this._showState(view.state);
  }

  _queueRound(storedRound, prevView) {
    // Rebuild every step's full board here, so playback can start at any step.
    const decoder = createStepDecoder();
    const round = { ...storedRound, steps: storedRound.steps.map((s) => decoder.decode(s).step) };
    this.pendingRound = round;
    // Left partway through watching this round: carry on from that step.
    const progress = loadRoundProgress(this.progressKey);
    const resumeAt = progress && progress.round === round.number && progress.index > 0 && progress.index < round.steps.length
      ? progress.index : 0;
    this.resumeIndex = resumeAt;
    const fromDraft = !resumeAt && round.number === 1 && (!this.shownState || this.shownState.phase === 'draft');
    const show = () => {
      if (this.closed) return;
      this._showState(stateAfterSteps(round.preState, round.steps, resumeAt));
      clearTimeout(this.startTimer);
      // The battle screen asks to start the round itself when it holds
      // priority; otherwise start it after a short pause.
      this.startTimer = setTimeout(() => this._startPlayback(), round.number === 1 ? FIRST_ROUND_START_MS : ROUND_START_MS);
    };
    if (fromDraft && this.shownState) {
      // Let the finished draft sit on screen for a moment first.
      const finishedDraft = { ...round.preState, phase: 'draft', step: 999 };
      this._showState(finishedDraft);
      setTimeout(show, DRAFT_DONE_PAUSE_MS);
    } else {
      show();
    }
  }

  // While held, a round that is due to play waits until released.
  setHold(on) {
    this.held = !!on;
    if (!this.held && this.startWhenFreed) {
      this.startWhenFreed = false;
      this._startPlayback();
    }
  }

  _startPlayback() {
    clearTimeout(this.startTimer);
    if (this.held) { this.startWhenFreed = true; return; }
    const round = this.pendingRound;
    if (!round || this.playback || this.closed) return;
    this.pendingRound = null;
    this.playback = { round, index: this.resumeIndex || 0, awaitingAck: false };
    this.resumeIndex = 0;
    this._sendNextStep();
  }

  _sendNextStep() {
    const pb = this.playback;
    if (!pb || this.closed) return;
    if (pb.index >= pb.round.steps.length) {
      this.playback = null;
      clearRoundProgress(this.progressKey);
      api.markSeen(this.matchId, pb.round.number).catch(() => {});
      if (this.view) {
        this.view = { ...this.view, seenRound: Math.max(this.view.seenRound || 0, pb.round.number) };
        if (this.view.round && this.view.round.number <= this.view.seenRound) this.view.round = null;
        if (this.onView) this.onView(this.view);
        this.applyView({ ...this.view, version: this.view.version });
      }
      return;
    }
    pb.awaitingAck = true;
    this._emit('step', JSON.parse(JSON.stringify(pb.round.steps[pb.index])));
  }

  _handleStepAck() {
    const pb = this.playback;
    if (!pb || !pb.awaitingAck) return;
    pb.awaitingAck = false;
    pb.index += 1;
    saveRoundProgress(this.progressKey, pb.round.number, pb.index);
    setTimeout(() => this._sendNextStep(), 30);
  }

  async _send(action) {
    if (this.busy) return;
    this.busy = true;
    try {
      const view = await api.sendAction(this.matchId, action);
      this.busy = false;
      this.applyView(view);
    } catch (e) {
      this.busy = false;
      this._fail(e);
      // Put the screens back in step with the server.
      this.refresh();
    }
  }

  emit(event, data) {
    if (this.closed) return;
    switch (event) {
      case 'makeMove': {
        const type = data && data.type;
        if (type === 'banHero' && data.hero) {
          this._send({ type: 'banHero', heroName: data.hero.name });
        } else if (type === 'draftHero' && data.hero) {
          this._send({ type: 'draftHero', heroName: data.hero.name, tileIndex: data.tileIndex, tileType: data.tileType });
        } else if (type === 'syncBattleState') {
          // The server already holds the boards.
          setTimeout(() => this._emit('syncBattleAck', { requestId: data.requestId || null, ok: true }), 0);
        } else if (type === 'startRound') {
          this._startPlayback();
        }
        // startBattle / advanceDraft: the server does these itself.
        break;
      }
      case 'movementMove':
        if (data && data.sourceId && data.targetId) {
          this._send({ type: 'movementMove', sourceId: data.sourceId, targetId: data.targetId });
        }
        break;
      case 'stepAck':
        this._handleStepAck(data);
        break;
      default:
        // movementComplete, requestStepSnapshot, leaveMatch, forceBattleSync: nothing to do.
        break;
    }
  }

  close() {
    this.closed = true;
    this.connected = false;
    clearTimeout(this.startTimer);
    clearInterval(this.pollTimer);
    this.listeners.clear();
  }

  connect() {}
}
