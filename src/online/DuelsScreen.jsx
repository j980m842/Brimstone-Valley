import React, { useCallback, useEffect, useState } from 'react';
import { getMarketTeam, playableMapIds } from '../maps/mapSettings.js';
import { unlockedHeroList } from '../unlocks/heroUnlocksClient.js';
// Games against other players use every map (the Maps menu only shapes
// Random against the computer).
import * as api from './asyncApi.js';
import { alertSupport, enableTurnAlerts, syncSubscription } from './pushAlerts.js';
import { TRIAL_NAME } from '../trial/trialScript.js';
import TimerPicker from '../challenge/TimerPicker.jsx';
import { clockText } from '../../shared/challenge.js';
import ExitButton from '../components/ExitButton.jsx';

// Both players draft from the heroes of whoever has fewer unlocked.
const myHeroes = () => unlockedHeroList().map((h) => h.name);

// "Duels": async matches against friends. Challenge someone with a link,
// see whose turn it is in each duel, and turn on alerts.

export const timeAgo = (ts) => {
  if (!ts) return '';
  const s = Math.max(0, Math.round((Date.now() - ts) / 1000));
  if (s < 60) return 'just now';
  const m = Math.round(s / 60);
  if (m < 60) return `${m}m ago`;
  const h = Math.round(m / 60);
  if (h < 48) return `${h}h ago`;
  return `${Math.round(h / 24)}d ago`;
};

export const shareChallenge = async (code, name) => {
  const url = api.challengeLink(code);
  const text = `${name || 'I'} challenge${name ? 's' : ''} you to a duel in Brimstone Valley! Tap to accept:`;
  if (navigator.share) {
    try {
      await navigator.share({ title: 'A duel in Brimstone Valley', text, url });
      return 'shared';
    } catch (e) {
      if (e && e.name === 'AbortError') return 'canceled';
    }
  }
  try {
    await navigator.clipboard.writeText(`${text} ${url}`);
    return 'copied';
  } catch (e) {
    return 'failed';
  }
};

export function NameForm({ initial = '', label, onDone, busyLabel = 'Saving…', buttonLabel = 'Continue', bare = false }) {
  const [name, setName] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const submit = async (e) => {
    e.preventDefault();
    const clean = name.trim();
    if (!clean) { setError('Enter a name'); return; }
    setBusy(true);
    setError('');
    try {
      await onDone(clean);
    } catch (err) {
      setError(err.message || 'Something went wrong');
      setBusy(false);
    }
  };
  return (
    <form className={bare ? 'duel-form' : 'bv-menu-panel duel-panel'} onSubmit={submit}>
      <div className="duel-label">{label}</div>
      <input
        className="bv-menu-input duel-input"
        value={name}
        maxLength={20}
        autoFocus
        placeholder="Your name"
        onChange={(e) => setName(e.target.value)}
      />
      {error ? <div className="duel-error">{error}</div> : null}
      <button type="submit" className="bv-menu-btn bv-menu-btn--crimson duel-wide" disabled={busy}>
        {busy ? busyLabel : buttonLabel}
      </button>
    </form>
  );
}

function AlertsPanel() {
  const [support, setSupport] = useState(() => alertSupport());
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (support.permission === 'granted') syncSubscription(true).catch(() => {});
  }, [support.permission]);

  const turnOn = async () => {
    setBusy(true);
    setStatus('');
    try {
      await enableTurnAlerts();
      setStatus('Alerts are on.');
      api.sendTestPush().catch(() => {});
    } catch (e) {
      setStatus(e.message);
    }
    setBusy(false);
    setSupport(alertSupport());
  };

  let body;
  if (support.permission === 'granted') {
    body = <div className="duel-note">Turn alerts are on for this device. You'll get one when it's your move.</div>;
  } else if (support.needsHomeScreen) {
    body = (
      <div className="duel-note">
        To get turn alerts on iPhone: tap <b>Share</b> <span aria-hidden="true">⎋</span>, then <b>Add to Home Screen</b>.
        Open Brimstone Valley from your home screen and turn alerts on here.
      </div>
    );
  } else if (!support.supported) {
    body = <div className="duel-note">This browser can't show turn alerts. Open the game now and then to check your duels.</div>;
  } else if (support.permission === 'denied') {
    body = <div className="duel-note">Alerts are blocked for this site. Allow notifications in your browser settings to get them.</div>;
  } else {
    body = (
      <>
        <div className="duel-note">Get a notification when it's your turn, even with the game closed.</div>
        <button className="bv-menu-btn bv-menu-btn-small duel-wide" disabled={busy} onClick={turnOn}>
          {busy ? 'Turning on…' : 'Turn on turn alerts'}
        </button>
      </>
    );
  }
  return (
    <div className="bv-menu-panel duel-panel">
      <div className="duel-label">Turn alerts</div>
      {body}
      {status ? <div className="duel-note duel-status">{status}</div> : null}
    </div>
  );
}

function InvitePanel({ code, me, onAccepted, onDismiss, onCreatePlayer, localOpenCount = 0 }) {
  const [info, setInfo] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let live = true;
    api.lookupChallenge(code)
      .then((d) => { if (live) setInfo(d); })
      .catch((e) => { if (live) setError(e.message); });
    return () => { live = false; };
  }, [code]);

  const accept = async (nameIfNew) => {
    setBusy(true);
    setError('');
    try {
      if (!me) await onCreatePlayer(nameIfNew);
      const match = await api.acceptChallenge(code, localOpenCount, { marketTeam: getMarketTeam(), heroes: myHeroes() });
      onAccepted(match.id);
    } catch (e) {
      setError(e.message);
      setBusy(false);
    }
  };

  // Asked for no timer: wait here for the answer.
  const waiting = !!info && info.noTimerAsk === 'waiting' && info.status === 'open';
  useEffect(() => {
    if (!waiting) return undefined;
    const t = setInterval(() => { api.lookupChallenge(code).then(setInfo).catch((e) => { if (e.status === 404) setInfo((i) => ({ ...i, status: 'canceled' })); }); }, 4000);
    return () => clearInterval(t);
  }, [waiting, code]);
  const joinedId = info && info.joined && info.status === 'active' ? info.matchId : null;
  useEffect(() => { if (joinedId) onAccepted(joinedId); }, [joinedId]); // eslint-disable-line react-hooks/exhaustive-deps

  const [askingName, setAskingName] = useState(false);
  const askNoTimer = async (nameIfNew) => {
    if (!me && !nameIfNew) { setAskingName(true); return; }
    setBusy(true);
    setError('');
    try {
      if (!me) await onCreatePlayer(nameIfNew);
      const noTimerAsk = await api.askNoTimer(code, { marketTeam: getMarketTeam(), heroes: myHeroes() });
      setAskingName(false);
      setInfo((i) => ({ ...i, noTimerAsk }));
    } catch (e) { setError(e.message); }
    setBusy(false);
  };
  const decline = async () => {
    setBusy(true);
    try { await api.declineChallenge(code); onDismiss(); } catch (e) { setError(e.message); setBusy(false); }
  };

  if (error && !info) {
    return (
      <div className="bv-menu-panel duel-panel duel-invite">
        <div className="duel-error">{error}</div>
        <button className="bv-menu-btn bv-menu-btn-small" onClick={onDismiss}>OK</button>
      </div>
    );
  }
  if (!info) return <div className="bv-menu-panel duel-panel duel-note">Reading the challenge…</div>;

  const challenger = info.challenger || 'Someone';
  if (info.status !== 'open') {
    return (
      <div className="bv-menu-panel duel-panel duel-invite">
        <div className="duel-invite-title">{challenger}'s challenge</div>
        <div className="duel-note">{info.status === 'canceled' ? 'This challenge was called off.' : 'Someone already accepted this challenge.'}</div>
        {error ? <div className="duel-error">{error}</div> : null}
        <button className="bv-menu-btn bv-menu-btn-small" onClick={onDismiss}>OK</button>
      </div>
    );
  }

  return (
    <div className="duel-invite-wrap">
      <div className="bv-menu-panel duel-panel duel-invite">
        <div className="duel-invite-crest" aria-hidden="true">⚔</div>
        <div className="duel-invite-title">{challenger} challenges you to {info.trial ? TRIAL_NAME : 'a duel'}!</div>
        <div className="duel-note">
          {info.timer ? (
            <>
              <strong className="duel-timer-line">{clockText(info.timer)} per move</strong>
              Timed in real time: you both sit down and play until it’s over. Running out of time burns one of your heroes.
            </>
          ) : (
            <>
              {info.trial ? 'A guided first game: it shows you how everything works as you play. ' : 'Draft your heroes and fight it out at your own pace. '}
              You'll each take your turn whenever you open the game.
            </>
          )}
        </div>
        {error ? <div className="duel-error">{error}</div> : null}
        {waiting ? <div className="duel-note duel-status">You asked for no timer. Waiting for {challenger} to answer…</div> : null}
        {info.timer && info.noTimerAsk === 'refused' ? <div className="duel-note duel-status">{challenger} wants to keep the timer.</div> : null}
        {askingName ? (
          <NameForm
            bare
            label="What should your opponents call you?"
            buttonLabel="Ask for no timer"
            busyLabel="Asking…"
            onDone={(name) => askNoTimer(name)}
          />
        ) : me ? (
          <button className="bv-menu-btn bv-menu-btn--crimson duel-wide" disabled={busy} onClick={() => accept()}>
            {busy ? 'Accepting…' : `Accept as ${me.name}`}
          </button>
        ) : (
          <NameForm
            bare
            label="What should your opponents call you?"
            buttonLabel="Accept the challenge"
            busyLabel="Accepting…"
            onDone={(name) => accept(name)}
          />
        )}
        {info.timer && !info.noTimerAsk && !askingName ? (
          <button className="bv-menu-btn duel-wide" disabled={busy} onClick={() => askNoTimer()}>Ask for no timer</button>
        ) : null}
        {info.timer ? <button className="bv-menu-btn bv-menu-btn--iron duel-wide" disabled={busy} onClick={decline}>Decline</button> : null}
        <button className="bv-menu-back duel-decline" onClick={onDismiss}>Not now</button>
      </div>
    </div>
  );
}

export function DuelRow({ m, onOpen, onShare, onCancel, onHide, onResign, onAnswer = null }) {
  const opp = m.opponentName || 'your friend';
  let line;
  let tone = 'wait';
  if (m.status === 'open') {
    line = m.noTimerAsk ? `${m.noTimerAsk} asks to play with no timer` : 'Waiting for someone to accept';
    if (m.noTimerAsk) tone = 'turn';
  } else if (m.status === 'finished') {
    tone = 'done';
    const won = m.winner === m.mySide;
    line = m.winner === 'draw' ? 'Draw' : won ? (m.endReason === 'resign' ? 'Won (they gave up)' : m.endReason === 'timeout' ? 'Won (they ran out of time)' : 'Victory') : (m.endReason === 'resign' ? 'You gave up' : m.endReason === 'timeout' ? 'You ran out of time' : 'Defeat');
    if (typeof m.ratingChange === 'number') {
      line = <>{line} · <span className={`duel-row-rating duel-row-rating--${m.ratingChange >= 0 ? 'up' : 'down'}`}>{m.ratingChange >= 0 ? '+' : '−'}{Math.abs(m.ratingChange)} rating</span></>;
    }
    if (m.unrated === 'limit') line = <>{line} · not rated (weekly limit)</>;
    if (m.unseenRound) line = <>{line} · watch the last round</>;
  } else if (m.yourTurn) {
    tone = 'turn';
    if (m.phase === 'draft') line = 'Your turn to draft';
    else if (m.unseenRound) line = `Round ${m.roundNumber} fought · watch and move`;
    else line = 'Your move';
  } else {
    line = m.phase === 'draft' ? `${opp} is drafting` : `${opp} is moving`;
    if (m.unseenRound) line += ` · round ${m.roundNumber} to watch`;
  }
  const row = (
    <div className={`duel-row duel-row--${tone}`}>
      <button className="duel-row-main" onClick={() => (m.status === 'open' ? onShare(m) : onOpen(m))}>
        <span className="duel-row-name">{m.timer ? `${clockText(m.timer)} · ` : ''}{m.status === 'open' ? (m.trial ? `Open challenge · ${TRIAL_NAME}` : 'Open challenge') : `vs ${opp}${m.trial ? ` · ${TRIAL_NAME}` : ''}`}</span>
        <span className="duel-row-line">{line}</span>
        <span className="duel-row-time">{timeAgo(m.updatedAt)}</span>
      </button>
      {m.status === 'open' ? (
        <button className="duel-row-x" title="Call off this challenge" onClick={() => onCancel(m)}>✕</button>
      ) : m.status === 'finished' ? (
        <button className="duel-row-x" title="Remove from list" onClick={() => onHide(m)}>✕</button>
      ) : onResign ? (
        <button className="duel-row-x duel-row-flag" title="Give up this duel" onClick={() => onResign(m)}>⚑</button>
      ) : null}
    </div>
  );
  if (!m.noTimerAsk || !onAnswer) return row;
  return (
    <div className="duel-ask">
      {row}
      <div className="duel-actions">
        <button className="bv-menu-btn bv-menu-btn-small bv-menu-btn--crimson" onClick={() => onAnswer(m, true)}>Play with no timer</button>
        <button className="bv-menu-btn bv-menu-btn-small" onClick={() => onAnswer(m, false)}>Keep the timer</button>
      </div>
    </div>
  );
}

export default function DuelsScreen({ inviteCode = null, onInviteDone, onOpenMatch, onOpenMatches, onBack, refreshKey = 0, onYourTurnCount, localOpenCount = 0, trial = false }) {
  const [me, setMe] = useState(() => api.getIdentity());
  const [matches, setMatches] = useState(null);
  const [error, setError] = useState('');
  const [shareState, setShareState] = useState(null); // { code, result }
  const [busy, setBusy] = useState(false);
  const [renaming, setRenaming] = useState(false);
  const [deviceMsg, setDeviceMsg] = useState('');

  const load = useCallback(async () => {
    if (!api.getIdentity()) return;
    try {
      const list = await api.listMatches();
      setMatches(list);
      setError('');
      if (onYourTurnCount) onYourTurnCount(list.filter((m) => m.yourTurn || m.noTimerAsk).length);
    } catch (e) {
      setError(e.status === 0 ? 'The duel server isn’t reachable right now. Your duels are safe; try again in a bit.' : e.message);
      if (e.status === 401) {
        // This device's player was not found on the server.
        setMatches([]);
      }
    }
  }, [onYourTurnCount]);

  useEffect(() => { load(); }, [load, refreshKey, me]);
  useEffect(() => {
    const onVis = () => { if (document.visibilityState === 'visible') load(); };
    document.addEventListener('visibilitychange', onVis);
    const t = setInterval(load, 30000);
    return () => { document.removeEventListener('visibilitychange', onVis); clearInterval(t); };
  }, [load]);

  const createPlayer = async (name) => {
    const who = await api.createPlayer(name);
    setMe(who);
    return who;
  };

  const [picking, setPicking] = useState(false);
  const newChallenge = async (timer = 0) => {
    setBusy(true);
    setError('');
    try {
      const m = await api.createChallenge(localOpenCount, { trial, maps: playableMapIds(), marketTeam: getMarketTeam(), heroes: myHeroes(), timer });
      setPicking(false);
      const result = await shareChallenge(m.code, me && me.name);
      setShareState({ code: m.code, result });
      load();
    } catch (e) {
      setError(e.message);
    }
    setBusy(false);
  };

  const reshare = async (m) => {
    const result = await shareChallenge(m.code, me && me.name);
    setShareState({ code: m.code, result });
  };

  const cancel = async (m) => {
    if (!window.confirm('Call off this challenge? The link will stop working.')) return;
    try { await api.resignMatch(m.id); } catch (e) { setError(e.message); }
    load();
  };

  const resign = async (m) => {
    if (!window.confirm(`Give up your duel against ${m.opponentName || 'your opponent'}? They win.`)) return;
    try { await api.resignMatch(m.id); } catch (e) { setError(e.message); }
    load();
  };

  const answer = async (m, agree) => {
    try {
      const view = await api.answerNoTimer(m.id, agree);
      if (view && view.status === 'active') { onOpenMatch(m.id); return; }
    } catch (e) { setError(e.message); }
    load();
  };

  const hide = async (m) => {
    try { await api.hideMatch(m.id); } catch (e) { setError(e.message); }
    load();
  };

  const copyDeviceLink = async () => {
    const link = api.deviceLink();
    try {
      await navigator.clipboard.writeText(link);
      setDeviceMsg('Copied. Open that link on your other phone or computer to play your duels there too. Keep it private: it signs in as you.');
    } catch (e) {
      setDeviceMsg(link);
    }
  };

  const pending = (matches || []).filter((m) => m.status === 'open');
  const activeDuels = (matches || []).filter((m) => m.status === 'active');
  const openCount = localOpenCount + pending.length + activeDuels.length;
  const atCap = matches != null && openCount >= api.MAX_OPEN_MATCHES;

  return (
    <div className="bv-menu duel-screen">
      <ExitButton onClick={onBack} label="Back to Main Menu" />
      <h1 className="bv-menu-heading">Duels</h1>
      {trial && !inviteCode ? <div className="bv-menu-subheading">{TRIAL_NAME}</div> : null}

      {inviteCode ? (
        <InvitePanel
          code={inviteCode}
          me={me}
          onCreatePlayer={createPlayer}
          localOpenCount={localOpenCount}
          onAccepted={(id) => { onInviteDone && onInviteDone(); onOpenMatch(id); }}
          onDismiss={() => onInviteDone && onInviteDone()}
        />
      ) : !me ? (
        <NameForm label="What should your opponents call you?" onDone={createPlayer} />
      ) : (
        <>
          {picking && !atCap ? <TimerPicker busy={busy} onSend={newChallenge} onCancel={() => setPicking(false)} /> : (
          <button className="bv-menu-btn bv-menu-btn--crimson" disabled={busy || atCap} onClick={() => { setShareState(null); if (trial) newChallenge(); else setPicking(true); }}>
            <span className="bv-menu-btn-stack">
              <span>{busy ? 'Preparing…' : 'Challenge a Friend'}</span>
              <span className="bv-menu-btn-note">{atCap ? `You have ${api.MAX_OPEN_MATCHES} open matches. Finish one first.` : trial ? 'A guided first game for you both, sent by link' : 'Send a link by text, with a move timer or without'}</span>
            </span>
          </button>
          )}

          {shareState ? (
            <div className="bv-menu-panel duel-panel">
              <div className="duel-label">Challenge ready</div>
              <div className="duel-note">
                {shareState.result === 'copied' ? 'The link is copied. Paste it in a text to your friend.'
                  : shareState.result === 'shared' ? 'Sent! You’ll get an alert when they accept.'
                    : 'Send this link to your friend:'}
              </div>
              <div className="duel-link">{api.challengeLink(shareState.code)}</div>
              <div className="duel-actions">
                <button className="bv-menu-btn bv-menu-btn-small" onClick={() => reshare({ code: shareState.code })}>{shareState.result === 'shared' ? 'Send again' : 'Send'}</button>
                <button className="bv-menu-btn bv-menu-btn-small" onClick={() => setShareState(null)}>Done</button>
              </div>
            </div>
          ) : null}

          {error ? <div className="bv-menu-panel duel-panel duel-error">{error}</div> : null}

          {matches == null && !error ? <div className="duel-note">Loading your duels…</div> : null}

          {pending.length ? (
            <div className="duel-group">
              <div className="duel-group-title">Challenges sent</div>
              {pending.map((m) => <DuelRow key={m.id} m={m} onOpen={(x) => onOpenMatch(x.id)} onShare={reshare} onCancel={cancel} onHide={hide} onResign={resign} onAnswer={answer} />)}
            </div>
          ) : null}

          <button className="bv-menu-btn bv-menu-btn--bronze bv-menu-continue" onClick={onOpenMatches}>
            <span className="bv-menu-btn-stack">
              <span>Open Matches</span>
              <span className="bv-menu-btn-note">{activeDuels.length ? `${activeDuels.length} duel${activeDuels.length === 1 ? '' : 's'} in progress` : 'Your duels and games in progress'}</span>
            </span>
          </button>

          <AlertsPanel />

          <div className="bv-menu-panel duel-panel">
            <div className="duel-label">You are {me.name}</div>
            {renaming ? (
              <NameForm
                initial={me.name}
                label="New name"
                buttonLabel="Save"
                onDone={async (name) => { const who = await api.renamePlayer(name); setMe(who); setRenaming(false); }}
              />
            ) : (
              <div className="duel-actions">
                <button className="bv-menu-btn bv-menu-btn-small" onClick={() => setRenaming(true)}>Change name</button>
                <button className="bv-menu-btn bv-menu-btn-small" onClick={copyDeviceLink}>Play on another device</button>
              </div>
            )}
            {deviceMsg ? <div className="duel-note duel-status">{deviceMsg}</div> : null}
          </div>
        </>
      )}

      <button className="bv-menu-back" onClick={onBack}>← Back to Main Menu</button>
    </div>
  );
}
