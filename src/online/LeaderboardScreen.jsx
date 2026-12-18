import React, { useEffect, useState } from 'react';
import * as api from './asyncApi.js';
import { dayKey } from '../../shared/dailyChallenges.js';
import RankBadge from './RankBadge.jsx';

const SHOWN = 10; // rows per extra board; your own row is added below if lower

// The top rows, plus your own row when you're further down.
function withMe(board) {
  if (!board) return [];
  const rows = board.top.slice(0, SHOWN);
  if (board.me && board.me.rank > SHOWN) rows.push({ ...board.me, gap: true });
  return rows;
}

// Top players by rating, and where this player stands. Ratings come from
// games between two signed-in players: duels and Multiplayer Online.
export default function LeaderboardScreen({ onBack, onAccount }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    let live = true;
    api.getLeaderboard(dayKey())
      .then((d) => { if (live) setData(d); })
      .catch((e) => { if (live) setError(e.message || String(e)); });
    return () => { live = false; };
  }, []);

  const me = data && data.me;
  const who = api.getIdentity();
  const signedIn = !!(who && who.username);
  const jump = (id) => {
    const el = document.getElementById(id);
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  return (
    <div className="bv-menu duel-screen">
      <h1 className="bv-menu-heading">Leaderboard</h1>

      <div className="rank-badges">
        <RankBadge
          title="Rating"
          rank={me && me.ranked ? me.rank : null}
          value={me && me.ranked ? `${me.rating}` : null}
          onClick={() => jump('lb-sec-rating')}
        />
        <RankBadge
          title="Today’s Score"
          rank={data && data.dailyScores && data.dailyScores.me ? data.dailyScores.me.rank : null}
          value={data && data.dailyScores && data.dailyScores.me ? `${data.dailyScores.me.composite} pts` : null}
          onClick={() => jump('lb-sec-score')}
        />
        <RankBadge
          title="Daily Streak"
          rank={data && data.streaks && data.streaks.me ? data.streaks.me.rank : null}
          value={data && data.streaks && data.streaks.me ? `${data.streaks.me.best} ${data.streaks.me.best === 1 ? 'day' : 'days'}` : null}
          onClick={() => jump('lb-sec-streak')}
        />
      </div>

      {!signedIn ? (
        <div className="bv-menu-panel duel-panel lb-me">
          <div>Guests aren’t ranked.</div>
          <button type="button" className="lb-link" onClick={onAccount}>Sign in or create an account</button>
          <div className="lb-small">to get on the boards.</div>
        </div>
      ) : null}

      {error ? <div className="bv-menu-panel duel-panel duel-error">{error}</div> : null}
      {!data && !error ? <div className="bv-menu-panel duel-panel duel-note">Loading…</div> : null}

      <div className="lb-section" id="lb-sec-rating">
        <div className="duel-group-title lb-section-title">Rating</div>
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
      </div>

      {data && data.dailyScores ? (
        <div className="lb-section" id="lb-sec-score">
          <div className="duel-group-title lb-section-title">Top Composite Score Today</div>
          {data.dailyScores.top.length ? (
            <div className="lb-table" role="table" aria-label="Top composite scores today">
              {withMe(data.dailyScores).map((r) => (
                <div key={`s-${r.rank}-${r.name}`} className={`lb-row lb-row--board${r.me ? ' lb-row--me' : ''}${r.rank <= 3 ? ` lb-row--top${r.rank}` : ''}${r.gap ? ' lb-row--gap' : ''}`} role="row">
                  <span className="lb-rank">{r.rank}</span>
                  <span className="lb-name">{r.name}</span>
                  <span className="lb-wl">{r.score} vs {r.foe || `level ${r.level}`}</span>
                  <span className="lb-rating">{r.composite}</span>
                </div>
              ))}
            </div>
          ) : (
            <div className="bv-menu-panel duel-panel duel-note">No scores yet today. Beat the computer to set the first.</div>
          )}
          <div className="lb-small lb-rules">
            Your best game today against the computer: (game score − 100) × the computer’s level, 1 to 8. Starts over each day. Signed-in players only.
          </div>
        </div>
      ) : null}

      {data && data.streaks ? (
        <div className="lb-section" id="lb-sec-streak">
          <div className="duel-group-title lb-section-title">Longest Daily Challenge Streak</div>
          {data.streaks.top.length ? (
            <div className="lb-table" role="table" aria-label="Longest daily challenge streaks">
              {withMe(data.streaks).map((r) => (
                <div key={`d-${r.rank}-${r.name}`} className={`lb-row lb-row--board${r.me ? ' lb-row--me' : ''}${r.rank <= 3 ? ` lb-row--top${r.rank}` : ''}${r.gap ? ' lb-row--gap' : ''}`} role="row">
                  <span className="lb-rank">{r.rank}</span>
                  <span className="lb-name">{r.name}</span>
                  <span className="lb-wl">{r.current ? `${r.current} now` : ''}</span>
                  <span className="lb-rating">{r.best} {r.best === 1 ? 'day' : 'days'}</span>
                </div>
              ))}
            </div>
          ) : (
            <div className="bv-menu-panel duel-panel duel-note">No streaks yet. Finish today’s Daily Challenge to start one.</div>
          )}
          <div className="lb-small lb-rules">
            Most days in a row with the Daily Challenge finished. Signed-in players only.
          </div>
        </div>
      ) : null}

      <button className="bv-menu-back" onClick={onBack}>← Back to Main Menu</button>
    </div>
  );
}
