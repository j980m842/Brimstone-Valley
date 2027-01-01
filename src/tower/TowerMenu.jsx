// src/tower/TowerMenu.jsx
// Main menu component for Tower of Shattered Champions

import React, { useState, useEffect } from 'react';
import { TOWER_BOSSES, TOWER_LIVES, AUGMENT_COST, LIFE_COST, getRunSummary } from './towerState.js';
import { openRunBattle } from '../offline/runBattle.js';
import TowerHighScores from './TowerHighScores.jsx';
import { AccountBadge } from '../gold/Gold.jsx';
import { RunScreen, RunPanel, RunButton, RunStats, RunConfirm } from '../components/RunParts.jsx';

export default function TowerMenu({ runState, onContinue, onNewRun, onAbandon, onViewTeam, onShop, onExit }) {
  const [summary, setSummary] = useState(null);
  const [showClearConfirm, setShowClearConfirm] = useState(false);

  useEffect(() => {
    if (runState) {
      setSummary(getRunSummary(runState));
    } else {
      setSummary(null);
    }
  }, [runState]);

  const battleOpen = !!(runState && openRunBattle('tower', `${runState.startedAt}:${runState.currentLevel}`));

  const handleContinue = () => {
    if (onContinue) onContinue();
  };

  const handleNewRun = () => {
    if (onNewRun) onNewRun();
  };

  const handleClearRun = () => {
    if (onAbandon) onAbandon();
    setShowClearConfirm(false);
  };

  const handleViewTeam = () => {
    if (onViewTeam) onViewTeam();
  };

  const handleBack = () => {
    if (onExit) onExit();
  };

  const formatDate = (timestamp) => {
    if (!timestamp) return 'N/A';
    return new Date(timestamp).toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit'
    });
  };

  return (
    <RunScreen mode="tower" title="Tower of Shattered Champions" lead="Ascend 40 levels of increasing challenge" onExit={handleBack} exitLabel="Back to Main Menu">
      <AccountBadge />
      <RunPanel title={summary?.hasTeam ? `Level ${summary.currentLevel}` : null}>
        {summary?.hasTeam ? (
          <>
            <RunStats stats={[[summary.lives, 'Lives'], [summary.points.toLocaleString(), 'Points'], [`${summary.bossesDefeated}/${TOWER_BOSSES}`, 'Bosses'], [summary.totalAugments, 'Augments'], [summary.score.toLocaleString(), 'Score']]} />
            <div className="run-note">Last played {formatDate(summary.lastPlayedAt)}</div>
          </>
        ) : null}
        {runState ? (
          <>
            <RunButton onClick={handleContinue}>{summary?.hasTeam ? (battleOpen ? 'Resume Battle' : 'Continue') : 'Start Draft'}</RunButton>
            {summary?.hasTeam ? <RunButton quiet onClick={handleViewTeam}>Team &amp; Augments</RunButton> : null}
            <RunButton className="bv-menu-btn--ember" onClick={() => setShowClearConfirm(true)}>Abandon Run</RunButton>
          </>
        ) : (
          <RunButton onClick={handleNewRun}>Start New Run</RunButton>
        )}
      </RunPanel>

      <RunPanel title="Augments">
        <div className="run-note">Buy stronger augments with gold you win from rivals and duels.</div>
        <RunButton quiet onClick={onShop}>Buy Augments</RunButton>
      </RunPanel>

      <TowerHighScores />

      <RunPanel title="How to Play">
        <ul className="run-list">
          <li>Draft 3 of your unlocked heroes to begin your run</li>
          <li>Every battle earns its score in points, even a loss</li>
          <li>Between battles, {AUGMENT_COST} points buy an augment and {LIFE_COST} buy a life</li>
          <li>After each battle, recruit or swap a hero</li>
          <li>Every 5 levels, face a boss that summons minions to fight beside it</li>
          <li>You start with {TOWER_LIVES} lives, and a loss costs 1; defeating a boss brings you back to {TOWER_LIVES}</li>
          <li>Leave a battle any time and pick it up where you stopped</li>
          <li>Reach level 40 to claim victory!</li>
        </ul>
      </RunPanel>
      <button className="bv-menu-back" onClick={handleBack}>← Back</button>

      {showClearConfirm ? (
        <RunConfirm
          title="Abandon Run?"
          text={`This permanently deletes your run: Level ${summary?.currentLevel}, with ${summary?.totalAugments} augments collected.`}
          yes="Abandon"
          onYes={handleClearRun}
          onNo={() => setShowClearConfirm(false)}
        />
      ) : null}
    </RunScreen>
  );
}
