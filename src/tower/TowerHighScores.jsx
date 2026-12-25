// The Tower's high scores on its own menu (the same list as the Leaderboard).
import React, { useEffect, useState } from 'react';
import { getLeaderboard } from '../online/asyncApi.js';
import { flushPending } from '../achievements/achievementsClient.js';
import TowerScoreTable from './TowerScoreTable.jsx';
import { RunPanel } from '../components/RunParts.jsx';

export default function TowerHighScores() {
  const [board, setBoard] = useState(null);
  useEffect(() => {
    let live = true;
    // The run just played first, then the list.
    flushPending().catch(() => {})
      .then(() => getLeaderboard())
      .then((d) => { if (live) setBoard(d.tower || null); })
      .catch(() => { /* offline: no list */ });
    return () => { live = false; };
  }, []);
  if (!board) return null;
  return (
    <RunPanel title="High Scores">
      <TowerScoreTable board={board} />
    </RunPanel>
  );
}
