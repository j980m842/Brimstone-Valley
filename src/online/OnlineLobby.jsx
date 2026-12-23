// Multiplayer Online: live matchmaking. Players use the same player record
// as the duels: a guest (a name kept on this device) or a signed-in account.
import { getMarketTeam, playableMapIds } from '../maps/mapSettings.js';
// Games against other players use every map (the Maps menu only shapes
// Random against the computer).
import React, { useEffect, useState } from 'react';
import * as api from './asyncApi.js';
import { NameForm } from './DuelsScreen.jsx';
import { SERVER_URL } from '../utils/serverUrl.js';
import ExitButton from '../components/ExitButton.jsx';

const MODES = [
  { key: 'classic', need: 1, payload: {}, label: 'Find a 1v1 Match', note: 'Live, against one player', tint: 'crimson', searching: 'Looking for an opponent…' },
  { key: 'ffa3', need: 2, payload: { gameMode: 'ffa3' }, label: 'Find a 1v1v1 Match', note: 'Three players, last one standing', tint: 'ember', searching: 'Looking for two opponents…' },
  { key: 'league4', need: 3, payload: { gameMode: 'league4' }, label: '4-Player League', note: 'Four players, two teams', tint: 'arcane', searching: 'Looking for three more players…' },
];

const getStats = (socket) => new Promise((resolve) => {
  let done = false;
  const t = setTimeout(() => { if (!done) { done = true; resolve(null); } }, 8000);
  socket.emit('getPlayerStats', (res) => {
    if (done) return;
    done = true;
    clearTimeout(t);
    resolve(res && res.ok ? res.stats : null);
  });
});

// Players online now, refreshed while the lobby is open.
const ONLINE_POLL_MS = 10000;
// After this long searching with no match, suggest other ways to play.
const LONG_WAIT_MS = 45000;

export default function OnlineLobby({ socket, onlineUser, onMatchFound, onSelectMode, onAccount, onBack }) {
  const [who, setWho] = useState(() => api.getIdentity());
  const [connected, setConnected] = useState(() => !!(socket && socket.connected));
  const [stats, setStats] = useState(null);
  const [searching, setSearching] = useState(null); // mode key while in a queue
  const [status, setStatus] = useState('');
  const [pending, setPending] = useState(null); // a mode waiting for sign-in
  const [authFailed, setAuthFailed] = useState(false);
  const [online, setOnline] = useState(null); // players online, this one included
  const [nobody, setNobody] = useState(null); // the mode that found too few players
  const [longWait, setLongWait] = useState(false);

  const authed = !!(who && onlineUser && onlineUser.accountId === who.id);
  const others = online == null ? null : Math.max(0, online - (authed ? 1 : 0));

  useEffect(() => {
    let live = true;
    const load = async () => {
      try {
        const r = await fetch(`${SERVER_URL}/online`, { cache: 'no-store' });
        const j = await r.json();
        if (live && j && typeof j.online === 'number') setOnline(j.online);
      } catch (e) { if (live) setOnline(null); }
    };
    load();
    const t = setInterval(load, ONLINE_POLL_MS);
    return () => { live = false; clearInterval(t); };
  }, [authed]);

  useEffect(() => {
    setLongWait(false);
    if (!searching) return undefined;
    const t = setTimeout(() => setLongWait(true), LONG_WAIT_MS);
    return () => clearTimeout(t);
  }, [searching]);

  useEffect(() => {
    const on = () => setWho(api.getIdentity());
    window.addEventListener(api.IDENTITY_EVENT, on);
    return () => window.removeEventListener(api.IDENTITY_EVENT, on);
  }, []);

  useEffect(() => {
    if (!socket) return undefined;
    const up = () => setConnected(true);
    const down = () => { setConnected(false); setSearching(null); };
    const queued = (p) => {
      const pos = p && typeof p.position === 'number' ? p.position : null;
      setStatus(pos ? `In line: #${pos}` : '');
    };
    const found = (p) => {
      setSearching(null);
      setStatus('Match found!');
      if (onMatchFound) onMatchFound(p || null);
    };
    const err = (p) => { setSearching(null); setStatus((p && p.message) || 'Something went wrong. Try again.'); };
    const canceled = () => { setSearching(null); setStatus(''); };
    const authResult = (r) => {
      setAuthFailed(!(r && r.ok));
      if (!(r && r.ok)) { setPending(null); setStatus(''); }
    };
    socket.on('authResult', authResult);
    socket.on('connect', up);
    socket.on('disconnect', down);
    socket.on('matchQueued', queued);
    socket.on('matchFound', found);
    socket.on('matchError', err);
    socket.on('matchCanceled', canceled);
    setConnected(!!socket.connected);
    return () => {
      socket.off('connect', up);
      socket.off('disconnect', down);
      socket.off('matchQueued', queued);
      socket.off('matchFound', found);
      socket.off('matchError', err);
      socket.off('matchCanceled', canceled);
      socket.off('authResult', authResult);
    };
  }, [socket, onMatchFound]);

  // Make sure the server knows who this is.
  useEffect(() => { setAuthFailed(false); }, [who]);

  useEffect(() => {
    if (!socket || !connected || !who || authed) return;
    socket.emit('auth', { token: api.identityToken(who) });
  }, [socket, connected, who, authed]);

  useEffect(() => {
    let live = true;
    if (!socket || !authed) { setStats(null); return undefined; }
    getStats(socket).then((s) => { if (live) setStats(s); });
    return () => { live = false; };
  }, [socket, authed]);

  const start = (mode) => {
    setNobody(null);
    setStatus('');
    setSearching(mode.key);
    socket.emit('findMatch', { ...(mode.payload || {}), maps: playableMapIds(), marketTeam: getMarketTeam() });
  };

  // A search asked for before the server had signed this player in.
  useEffect(() => {
    if (pending && authed && connected) {
      const mode = pending;
      setPending(null);
      start(mode);
    }
  }, [pending, authed, connected]); // eslint-disable-line react-hooks/exhaustive-deps

  const find = (mode, { anyway = false } = {}) => {
    if (!socket) return;
    if (!anyway && others != null && others < mode.need) {
      setNobody(mode);
      return;
    }
    if (!connected) {
      setStatus('Connecting to the server…');
      setPending(mode);
      try { socket.connect(); } catch (e) { /* the reconnect loop keeps trying */ }
      return;
    }
    if (!authed) {
      setPending(mode);
      setStatus('Signing in…');
      socket.emit('auth', { token: api.identityToken(who) });
      return;
    }
    start(mode);
  };

  const cancel = () => {
    if (socket) socket.emit('cancelMatch');
    setSearching(null);
    setPending(null);
    setStatus('');
  };

  const busy = !!searching || !!pending;
  const leave = () => { if (busy) cancel(); onBack(); };
  const record = stats ? `${stats.Wins} W · ${stats.Losses} L · ${stats.Draws} D` : null;

  return (
    <>
      <ExitButton onClick={leave} />
      <div className="bv-menu-subheading">Multiplayer Online</div>

      {!who ? (
        <>
          <NameForm label="What should other players call you?" onDone={(name) => api.createPlayer(name)} />
          <button className="bv-menu-back online-link" onClick={onAccount}>Have an account? Sign in</button>
        </>
      ) : (
        <>
          <div className="bv-menu-panel duel-panel online-me">
            <div className="online-me-name">Playing as <strong>{who.username || who.name}</strong></div>
            <div className="duel-note">
              {!connected ? 'Connecting to the server…'
                : !authed ? (authFailed ? 'The server doesn’t know this player. Sign in to your account, or sign out and pick a new name.' : 'Signing in…')
                  : stats && stats.rated ? `Rating ${stats.rating}${stats.ratedGames ? ` · ${stats.ratedGames} rated game${stats.ratedGames === 1 ? '' : 's'}` : ''}`
                    : record ? `Live record: ${record}` : 'Live record: no games yet'}
            </div>
            {!who.username ? (
              <div className="duel-note online-guest">
                Guests aren’t rated. <button className="online-inline" onClick={onAccount}>Sign in or make an account</button> to get a rating and keep your record on other devices.
              </div>
            ) : null}
          </div>

          <div className="duel-note online-count">
            {others == null ? '' : others === 0 ? 'No one else is online right now' : `${others} other player${others === 1 ? '' : 's'} online now`}
          </div>

          {nobody ? (
            <div className="bv-menu-panel duel-panel online-nobody">
              <div className="duel-label">
                {others === 0 ? 'No one else is online right now' : `Not enough players online for this (${others} other${others === 1 ? '' : 's'} online)`}
              </div>
              <div className="duel-note">You can still play:</div>
              <button className="bv-menu-btn bv-menu-btn--crimson" onClick={() => onSelectMode('duels')}>
                <span className="bv-menu-btn-stack"><span>Challenge a Friend</span><span className="bv-menu-btn-note">A duel by link, played at your own pace</span></span>
              </button>
              <button className="bv-menu-btn bv-menu-btn--ember" onClick={() => onSelectMode('singlePlayer')}>
                <span className="bv-menu-btn-stack"><span>Play vs Rivals</span><span className="bv-menu-btn-note">Not rated</span></span>
              </button>
              <div className="duel-actions">
                <button className="bv-menu-btn bv-menu-btn-small" onClick={() => find(nobody, { anyway: true })}>Search anyway</button>
                <button className="bv-menu-btn bv-menu-btn-small" onClick={() => setNobody(null)}>Back</button>
              </div>
            </div>
          ) : null}

          {!nobody && MODES.map((m) => (
            <button
              key={m.key}
              className={`bv-menu-btn bv-menu-btn--${m.tint}`}
              disabled={busy || !socket}
              onClick={() => find(m)}
            >
              <span className="bv-menu-btn-stack">
                <span>{searching === m.key ? 'Searching…' : m.label}</span>
                <span className="bv-menu-btn-note">{searching === m.key ? (status || m.searching) : m.note}</span>
              </span>
            </button>
          ))}

          <button
            className="bv-menu-btn bv-menu-btn--tide"
            style={nobody ? { display: 'none' } : undefined}
            disabled={busy || !socket || !authed}
            onClick={() => onSelectMode('bettingOnline')}
          >
            Betting Lobbies
          </button>

          {busy && longWait ? (
            <div className="bv-menu-panel duel-panel online-nobody">
              <div className="duel-note">Still looking. While you wait you could:</div>
              <div className="duel-actions">
                <button className="bv-menu-btn bv-menu-btn-small" onClick={() => { cancel(); onSelectMode('duels'); }}>Challenge a Friend</button>
                <button className="bv-menu-btn bv-menu-btn-small" onClick={() => { cancel(); onSelectMode('singlePlayer'); }}>Play vs Rivals</button>
              </div>
            </div>
          ) : null}
          {busy ? <button className="bv-menu-btn bv-menu-btn-small" onClick={cancel}>Stop searching</button> : null}
          {status && !searching ? <div className="duel-note online-status">{status}</div> : null}
        </>
      )}

      <button className="bv-menu-back" onClick={leave}>← Back</button>
    </>
  );
}
