import React, { useCallback, useEffect, useRef, useState } from 'react';
import * as api from './asyncApi.js';
import ExitButton from '../components/ExitButton.jsx';

// Friends: add players by username (they accept or decline), see who is
// online or in a game, and tap a friend's game to watch it.
// Accounts only. The list refreshes every few seconds while it's open.

const REFRESH_MS = 8000;
const MODE_NAMES = { classic: 'a live game', ffa3: 'a three-player game', league4: 'a league game' };

function statusLine(f) {
  if (f.game) {
    const others = (f.game.players || []).filter((n) => n !== f.username);
    const vs = others.length ? ` vs ${others.join(' & ')}` : '';
    const when = f.game.phase === 'draft' ? ' · drafting' : (f.game.round ? ` · round ${f.game.round}` : '');
    if (f.game.label) return `Playing ${f.game.label}${when}`;
    return `In ${MODE_NAMES[f.game.mode] || 'a game'}${vs}${when}`;
  }
  if (f.searching) return 'Looking for a game';
  return f.online ? 'Online' : 'Offline';
}

function FriendRow({ f, onWatch, onRemove }) {
  const [confirm, setConfirm] = useState(false);
  const watchable = !!(f.game && f.game.watchable);
  return (
    <div className={`duel-row${watchable ? ' duel-row--turn' : ''}${!f.online ? ' duel-row--done' : ''}`}>
      <button className="duel-row-main" onClick={() => (watchable ? onWatch(f) : null)} disabled={!watchable} style={watchable ? null : { cursor: 'default' }}>
        <span className="duel-row-name">{f.username}</span>
        <span className={`duel-row-time${f.online ? ' fr-online' : ''}`}>{watchable ? 'Watch ›' : (f.online ? 'Online' : '')}</span>
        <span className="duel-row-line">{statusLine(f)}</span>
      </button>
      {confirm ? (
        <button className="duel-row-x fr-confirm" onClick={() => { setConfirm(false); onRemove(f); }} aria-label={`Remove ${f.username}`}>Remove?</button>
      ) : (
        <button className="duel-row-x" onClick={() => setConfirm(true)} aria-label={`Remove ${f.username} from friends`} title="Remove friend">✕</button>
      )}
    </div>
  );
}

export default function FriendsScreen({ signedIn, onWatch, onBack, onAccount, notice = '' }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState('');
  const liveRef = useRef(true);

  const load = useCallback(() => {
    if (!signedIn) return;
    api.getFriends()
      .then((d) => { if (liveRef.current) { setData(d); setError(''); } })
      .catch((e) => { if (liveRef.current) setError(e.message || String(e)); });
  }, [signedIn]);

  useEffect(() => {
    liveRef.current = true;
    load();
    const t = setInterval(() => {
      if (typeof document !== 'undefined' && document.visibilityState !== 'visible') return;
      load();
    }, REFRESH_MS);
    return () => { liveRef.current = false; clearInterval(t); };
  }, [load]);

  const act = async (fn, okText = '') => {
    setBusy(true);
    setSent('');
    try {
      const d = await fn();
      setData(d);
      setError('');
      if (okText) setSent(okText);
      return true;
    } catch (e) {
      setError(e.message || String(e));
      return false;
    } finally {
      setBusy(false);
    }
  };

  const submit = async (e) => {
    e.preventDefault();
    const who = name.trim();
    if (!who) return;
    if (await act(() => api.requestFriend(who), `Request sent to ${who}`)) setName('');
  };

  if (!signedIn) {
    return (
      <div className="bv-menu duel-screen">
        <ExitButton onClick={onBack} label="Back to Main Menu" />
      <h1 className="bv-menu-heading">Friends</h1>
        <div className="bv-menu-panel duel-panel lb-me">
          <div>Friends are for players with an account.</div>
          <button type="button" className="lb-link" onClick={onAccount}>Sign in or create an account</button>
          <div className="lb-small">to add friends and watch their games.</div>
        </div>
        <button className="bv-menu-back" onClick={onBack}>← Back</button>
      </div>
    );
  }

  const friends = data ? data.friends : [];
  const incoming = data ? data.incoming : [];
  const outgoing = data ? data.outgoing : [];

  return (
    <div className="bv-menu duel-screen">
      <ExitButton onClick={onBack} label="Back to Main Menu" />
      <h1 className="bv-menu-heading">Friends</h1>

      {notice ? <div className="bv-menu-panel duel-panel duel-note">{notice}</div> : null}

      <form className="bv-menu-panel duel-panel" onSubmit={submit}>
        <div className="duel-label">Add a friend</div>
        <input
          className="bv-menu-input duel-input"
          value={name}
          maxLength={20}
          placeholder="Their username"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          onChange={(e) => setName(e.target.value)}
        />
        {error ? <div className="duel-error">{error}</div> : null}
        {sent && !error ? <div className="duel-note duel-status">{sent}</div> : null}
        <button type="submit" className="bv-menu-btn bv-menu-btn--crimson duel-wide" disabled={busy || !name.trim()}>
          Send request
        </button>
      </form>

      {incoming.length ? (
        <div className="duel-group">
          <div className="duel-group-title">Asking to be friends</div>
          {incoming.map((p) => (
            <div key={p.id} className="duel-row duel-row--turn">
              <button className="duel-row-main" onClick={() => act(() => api.acceptFriend(p.id))} disabled={busy}>
                <span className="duel-row-name">{p.username}</span>
                <span className="duel-row-time fr-online">Accept ›</span>
                <span className="duel-row-line">Wants to be your friend</span>
              </button>
              <button className="duel-row-x" onClick={() => act(() => api.removeFriend(p.id))} disabled={busy} aria-label={`Decline ${p.username}`} title="Decline">✕</button>
            </div>
          ))}
        </div>
      ) : null}

      <div className="duel-group">
        <div className="duel-group-title">Friends</div>
        {!data && !error ? <div className="duel-note">Loading…</div> : null}
        {data && !friends.length ? <div className="duel-note">No friends yet. Add one by their username above.</div> : null}
        {friends.map((f) => (
          <FriendRow key={f.id} f={f} onWatch={onWatch} onRemove={(x) => act(() => api.removeFriend(x.id))} />
        ))}
      </div>

      {outgoing.length ? (
        <div className="duel-group">
          <div className="duel-group-title">Waiting for them to accept</div>
          {outgoing.map((p) => (
            <div key={p.id} className="duel-row duel-row--done">
              <div className="duel-row-main" style={{ cursor: 'default' }}>
                <span className="duel-row-name">{p.username}</span>
                <span className="duel-row-line">Request sent</span>
              </div>
              <button className="duel-row-x" onClick={() => act(() => api.removeFriend(p.id))} disabled={busy} aria-label={`Cancel request to ${p.username}`} title="Cancel request">✕</button>
            </div>
          ))}
        </div>
      ) : null}

      <button className="bv-menu-back" onClick={onBack}>← Back</button>
    </div>
  );
}
