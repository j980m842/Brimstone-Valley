import React, { useEffect, useState } from 'react';
import * as api from './asyncApi.js';

// Top players by rating, and where this player stands. Ratings come from
// games between two signed-in players: duels and Multiplayer Online.
export default function LeaderboardScreen({ onBack, onAccount }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    let live = true;
    api.getLeaderboard()
      .then((d) => { if (live) setData(d); })
      .catch((e) => { if (live) setError(e.message || String(e)); });
    return () => { live = false; };
  }, []);

  const me = data && data.me;
  const who = api.getIdentity();
  const signedIn = !!(who && who.username);

  return (
    <div className="bv-menu duel-screen">
      <h1 className="bv-menu-heading">Leaderboard</h1>

      <div className="bv-menu-panel duel-panel lb-me">
        {!signedIn ? (
          <>
            <div>Guests aren’t ranked.</div>
            <button type="button" className="lb-link" onClick={onAccount}>Sign in or create an account</button>
            <div className="lb-small">then play another signed-in player to get a rating.</div>
          </>
        ) : me && me.ranked ? (
          <>
            <div className="lb-me-rank">#{me.rank} <span>of {data.total}</span></div>
            <div className="lb-me-rating">{me.rating} rating</div>
            <div className="lb-small">{me.wins} won · {me.losses} lost{me.draws ? ` · ${me.draws} drawn` : ''}</div>
          </>
        ) : (
          <>
            <div>You’re not ranked yet.</div>
            <div className="lb-small">Finish a game against another signed-in player (a duel or Multiplayer Online) to get your rating. Everyone starts at 1000.</div>
          </>
        )}
      </div>

      {error ? <div className="bv-menu-panel duel-panel duel-error">{error}</div> : null}
      {!data && !error ? <div className="bv-menu-panel duel-panel duel-note">Loading…</div> : null}

      {data && data.top.length ? (
        <div className="lb-table" role="table" aria-label="Top players">
          {data.top.map((r) => (
            <div key={`${r.rank}-${r.name}`} className={`lb-row${r.me ? ' lb-row--me' : ''}${r.rank <= 3 ? ` lb-row--top${r.rank}` : ''}`} role="row">
              <span className="lb-rank">{r.rank}</span>
              <span className="lb-name">{r.name}</span>
              <span className="lb-wl">{r.wins}–{r.losses}{r.draws ? `–${r.draws}` : ''}</span>
              <span className="lb-rating">{r.rating}</span>
            </div>
          ))}
        </div>
      ) : data ? (
        <div className="bv-menu-panel duel-panel duel-note">No one is ranked yet. Be the first: challenge a friend who has an account.</div>
      ) : null}

      <div className="lb-small lb-rules">
        Every game between two signed-in players counts: duels and Multiplayer Online. Games against the computer don’t. Wins against stronger players are worth more.
        Only {data ? data.pairLimit : 3} games a week against the same opponent count.
      </div>

      <button className="bv-menu-back" onClick={onBack}>← Back to Main Menu</button>
    </div>
  );
}
