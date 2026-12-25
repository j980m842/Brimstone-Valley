// Tower high scores: rank, name, level reached, total score.
import React from 'react';
import { TOWER_LEVELS } from '../../shared/achievements.js';

const SHOWN = 10; // your own row is added below if lower

export default function TowerScoreTable({ board }) {
  if (!board || !board.top.length) return <div className="lb-small">No scores yet. Clear a Tower level to set the first.</div>;
  const rows = board.top.slice(0, SHOWN);
  if (board.me && board.me.rank > SHOWN) rows.push({ ...board.me, gap: true });
  return (
    <div className="lb-table lb-table--tower" role="table" aria-label="Tower high scores">
      {rows.map((r) => (
        <div key={`t-${r.rank}-${r.name}`} className={`lb-row lb-row--board${r.me ? ' lb-row--me' : ''}${r.rank <= 3 ? ` lb-row--top${r.rank}` : ''}${r.gap ? ' lb-row--gap' : ''}`} role="row">
          <span className="lb-rank">{r.rank}</span>
          <span className="lb-name">{r.name}</span>
          <span className="lb-wl">{r.score.toLocaleString()} pts</span>
          <span className="lb-rating">{r.cleared >= TOWER_LEVELS ? 'Conquered' : `Level ${r.level}`}</span>
        </div>
      ))}
    </div>
  );
}
