// After a battle: its score becomes points, spent here on augments and lives.
// What isn't spent is kept.
import React from 'react';
import { AUGMENT_COST, LIFE_COST, buyAugmentChoice, buyLife } from './towerState.js';
import { RunScreen, RunPanel, RunActions, RunButton, RunStats } from '../components/RunParts.jsx';

export default function TowerSpend({ runState, onBuy, onDone, onExit }) {
  const { won, gained = 0 } = runState.pendingSpend || {};
  const points = runState.points || 0;
  const offer = (name, cost, buy) => (
    <RunButton className="tower-offer" disabled={points < cost} onClick={() => onBuy(buy)}>
      <span>{name}</span>
      <span>{points < cost ? `${points} / ${cost}` : `${cost} points`}</span>
    </RunButton>
  );
  return (
    <RunScreen mode="tower" center title={won ? 'Victory' : 'Defeat'} lead={won ? `Level ${runState.currentLevel} cleared` : `Level ${runState.currentLevel} still stands`} onExit={onExit} exitLabel="Back to the Tower">
      <RunPanel>
        <RunStats stats={[[points.toLocaleString(), gained ? `Points (+${gained})` : 'Points'], [runState.lives, runState.lives === 1 ? 'Life' : 'Lives']]} />
        {offer('Augment', AUGMENT_COST, buyAugmentChoice)}
        {offer('Extra Life', LIFE_COST, buyLife)}
      </RunPanel>
      <RunActions>
        <RunButton onClick={onDone}>{won ? 'Continue' : 'Fight Again'}</RunButton>
      </RunActions>
    </RunScreen>
  );
}
