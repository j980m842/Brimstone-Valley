import React, { useState } from 'react';
import * as api from './asyncApi.js';
import { DuelRow, shareChallenge, timeAgo } from './DuelsScreen.jsx';
import { SwipeRow, ForfeitConfirm } from './SwipeToForfeit.jsx';
import ExitButton from '../components/ExitButton.jsx';

// Open Matches: every game in progress in one list, games against the
// computer saved on this device and duels with friends, so you can hop into
// whichever one you want to play next. At most MAX_OPEN_MATCHES at a time.
// Swipe a game left to forfeit it (it always asks first).

// Shown names for the computer's internal levels (see DifficultySelect).
const DIFFICULTY_NAMES = { cpu1: 'Dimwick', 'super-easy': 'Randor', easy: 'Gearhart', medium: 'Brassmind', cpu4: 'Brassmind', cpu5: 'Crankton', cpu6: 'Perplexa', cpu7: 'Vaultmind', cpu8: 'Sapiento', cpu9: 'Mnemos', cpu10: 'Thomas', cpu11: 'Sir Hokmash', seer: 'The Magi Karedin', floren: 'Lady Floren', cpu12: 'Prof. Lockte', hard: 'Hard', 'extra-hard': 'Perplexa' };

function LocalRow({ save, onOpen }) {
  const s = save.state || {};
  const line = s.phase === 'draft' ? 'Drafting · your pick' : `Round ${(s.roundNumber || 0) + 1} · your move`;
  return (
    <div className="duel-row duel-row--turn">
      <button className="duel-row-main" onClick={() => onOpen(save.meta.saveId)}>
        <span className="duel-row-name">vs {DIFFICULTY_NAMES[save.meta.aiDifficulty] || 'a rival'}</span>
        <span className="duel-row-line">{s.challenge && s.challenge.on ? 'Challenge · ' : ''}{line}</span>
        <span className="duel-row-time">{timeAgo(save.savedAt)}</span>
      </button>
    </div>
  );
}

export default function OpenMatchesScreen({
  localSaves = [],
  duels = null,
  duelsError = '',
  notice = '',
  onOpenLocal,
  onAbandonLocal,
  onOpenDuel,
  onChanged,
  onNewComputerGame,
  onChallenge,
  onBack,
  onAccount = null
}) {
  const [error, setError] = useState('');
  const [shareMsg, setShareMsg] = useState('');
  const [confirm, setConfirm] = useState(null); // { text, run }
  const me = api.getIdentity();

  const duelList = duels || [];
  const active = duelList.filter((m) => m.status === 'active');
  const pending = duelList.filter((m) => m.status === 'open');
  const finished = duelList.filter((m) => m.status === 'finished');
  const yourTurnDuels = active.filter((m) => m.yourTurn);
  const waitingDuels = active.filter((m) => !m.yourTurn);
  const openCount = localSaves.length + active.length + pending.length;
  const atCap = openCount >= api.MAX_OPEN_MATCHES;

  const act = async (fn) => {
    setError('');
    try { await fn(); } catch (e) { setError(e.message); }
    if (onChanged) onChanged();
  };
  const resign = (m) => setConfirm({
    text: `Your duel against ${m.opponentName || 'your opponent'} ends and they win.`,
    run: () => act(() => api.resignMatch(m.id))
  });
  const cancel = (m) => {
    if (!window.confirm('Call off this challenge? The link will stop working.')) return;
    act(() => api.resignMatch(m.id));
  };
  const answer = (m, agree) => act(async () => {
    const view = await api.answerNoTimer(m.id, agree);
    if (view && view.status === 'active') onOpenDuel(m.id);
  });
  const hide = (m) => act(() => api.hideMatch(m.id));
  const reshare = async (m) => {
    const result = await shareChallenge(m.code, me && me.name);
    setShareMsg(result === 'copied' ? 'Challenge link copied. Paste it in a text.' : result === 'failed' ? api.challengeLink(m.code) : '');
  };
  const abandonLocal = (save) => setConfirm({
    text: `Your game against ${DIFFICULTY_NAMES[save.meta.aiDifficulty] || 'your rival'} ends and is deleted.`,
    run: () => onAbandonLocal(save.meta.saveId)
  });

  const row = (m) => {
    const r = <DuelRow key={m.id} m={m} onOpen={(x) => onOpenDuel(x.id)} onShare={reshare} onCancel={cancel} onHide={hide} onResign={null} onAnswer={answer} />;
    return m.status === 'active' ? <SwipeRow key={m.id} onForfeit={() => resign(m)}>{r}</SwipeRow> : r;
  };

  return (
    <div className="bv-menu duel-screen">
      <ExitButton onClick={onBack} label="Back to Main Menu" />
      <h1 className="bv-menu-heading">Open Matches</h1>
      <div className={`duel-count${atCap ? ' duel-count--full' : ''}`}>
        {openCount} of {api.MAX_OPEN_MATCHES} open
      </div>
      {onAccount && !(me && me.username) ? (
        <div className="om-account-hint">
          Playing as a guest. <button type="button" onClick={onAccount}>Sign in</button> to keep these matches on your other devices.
        </div>
      ) : null}

      {notice ? <div className="bv-menu-panel duel-panel duel-status">{notice}</div> : null}
      {error ? <div className="bv-menu-panel duel-panel duel-error">{error}</div> : null}
      {duelsError && me ? <div className="bv-menu-panel duel-panel duel-note">{duelsError}</div> : null}
      {shareMsg ? <div className="bv-menu-panel duel-panel duel-note duel-link">{shareMsg}</div> : null}

      {localSaves.length || yourTurnDuels.length ? (
        <div className="duel-group">
          <div className="duel-group-title">Your turn</div>
          {localSaves.map((save) => (
            <SwipeRow key={save.meta.saveId} onForfeit={() => abandonLocal(save)}>
              <LocalRow save={save} onOpen={onOpenLocal} />
            </SwipeRow>
          ))}
          {yourTurnDuels.map(row)}
        </div>
      ) : null}

      {waitingDuels.length || pending.length ? (
        <div className="duel-group">
          <div className="duel-group-title">Waiting on others</div>
          {waitingDuels.map(row)}
          {pending.map(row)}
        </div>
      ) : null}

      {localSaves.length + active.length ? (
        <div className="duel-swipe-hint">Swipe a match left to forfeit it.</div>
      ) : null}

      {openCount === 0 ? (
        <div className="duel-note duel-empty">No matches in progress. Start one below.</div>
      ) : null}

      <div className="duel-new">
        <button className="bv-menu-btn bv-menu-btn-small bv-menu-btn--ember" disabled={atCap} onClick={onNewComputerGame}>
          New game vs Rival
        </button>
        <button className="bv-menu-btn bv-menu-btn-small bv-menu-btn--crimson" disabled={atCap} onClick={onChallenge}>
          Challenge a Friend
        </button>
      </div>
      {atCap ? (
        <div className="duel-note duel-empty">
          That's the limit of {api.MAX_OPEN_MATCHES} open matches. Finish one, or swipe it left to forfeit, to start another.
        </div>
      ) : null}

      {finished.length ? (
        <div className="duel-group">
          <div className="duel-group-title">Recently finished</div>
          {finished.map(row)}
        </div>
      ) : null}

      <button className="bv-menu-back" onClick={onBack}>← Back to Main Menu</button>

      {confirm ? (
        <ForfeitConfirm
          text={confirm.text}
          onCancel={() => setConfirm(null)}
          onConfirm={async () => { const run = confirm.run; setConfirm(null); await run(); }}
        />
      ) : null}
    </div>
  );
}
