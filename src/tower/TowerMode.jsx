// src/tower/TowerMode.jsx
// Main Tower mode orchestrator component

import React, { useState, useEffect } from 'react';
import TowerMenu from './TowerMenu.jsx';
import TowerShop from './TowerShop.jsx';
import TowerIntro from './TowerIntro.jsx';
import TowerHeroDraft from './TowerHeroDraft.jsx';
import TowerTeamView from './TowerTeamView.jsx';
import TowerBattle from './TowerBattle.jsx';
import musicManager from '../MusicManager.js';
import { clearRunBattle } from '../offline/runBattle.js';
import { clearStartingOffer } from '../unlocks/heroOffers.js';
import { 
  loadTowerRun, 
  saveTowerRun, 
  createNewRun, 
  clearTowerRun,
  isBossLevel
} from './towerState.js';

// Tower mode screens
const SCREEN = {
  MENU: 'menu',
  SHOP: 'shop',
  INTRO: 'intro',
  DRAFT: 'draft',
  TEAM_VIEW: 'team_view',
  BATTLE: 'battle'
};

// The welcome is shown once per device, before the first draft.
const INTRO_SEEN_KEY = 'bv_tower_intro_seen';
const introSeen = () => { try { return localStorage.getItem(INTRO_SEEN_KEY) === '1'; } catch (e) { return true; } };

export default function TowerMode({ onExit }) {
  const [screen, setScreen] = useState(SCREEN.MENU);
  const [runState, setRunState] = useState(null);

  // Load existing run on mount
  useEffect(() => {
    const existingRun = loadTowerRun();
    if (existingRun) setRunState(existingRun);
  }, []);

  // Tower-specific music control
  useEffect(() => {
    let musicPhase = 'menu';

    if (screen === SCREEN.DRAFT) {
      musicPhase = 'draft';
    } else if (screen === SCREEN.BATTLE) {
      const level = runState?.currentLevel || 0;
      musicPhase = isBossLevel(level) ? 'bossBattle' : 'battle';
    }

    musicManager.playPhase(musicPhase);
  }, [screen, runState]);

  // Menu handlers
  const handleContinueRun = () => {
    // selectedHeroes is array of { heroId, augments: [...] }
    if (runState && Array.isArray(runState.selectedHeroes) && runState.selectedHeroes.length >= 1) {
      setScreen(SCREEN.BATTLE);
    } else if (runState) {
      // Has run but no team selected yet, go to draft
      setScreen(SCREEN.DRAFT);
    }
  };

  const beginDraft = () => {
    const newRun = createNewRun();
    clearRunBattle('tower');
    saveTowerRun(newRun);
    setRunState(newRun);
    setScreen(SCREEN.DRAFT);
  };

  const handleNewRun = () => {
    if (!introSeen()) {
      setScreen(SCREEN.INTRO);
      return;
    }
    beginDraft();
  };

  const handleAbandonRun = () => {
    clearTowerRun();
    clearRunBattle('tower');
    setRunState(null);
    // Stay on menu, will now show "Start New Run" option
  };

  const handleViewTeam = () => {
    if (runState) {
      setScreen(SCREEN.TEAM_VIEW);
    }
  };

  // Draft handlers
  const handleDraftBack = () => {
    clearTowerRun();
    setRunState(null);
    setScreen(SCREEN.MENU);
  };

  const handleDraftConfirm = (updatedRun) => {
    saveTowerRun(updatedRun);
    clearStartingOffer('tower');
    setRunState(updatedRun);
    setScreen(SCREEN.BATTLE);
  };

  const handleBeginTowerIntro = () => {
    try { localStorage.setItem(INTRO_SEEN_KEY, '1'); } catch (e) { /* ignore */ }
    beginDraft();
  };

  const handleTowerIntroBack = () => {
    setScreen(SCREEN.MENU);
  };

  // Team view handler
  const handleTeamViewBack = () => {
    setScreen(SCREEN.MENU);
  };

  // Battle handlers
  const handleBattleExit = () => {
    // Reload run state in case it changed
    const currentRun = loadTowerRun();
    setRunState(currentRun);
    setScreen(SCREEN.MENU);
  };

  const handleRunStateChange = (nextRunState) => {
    setRunState(nextRunState);
  };

  // Render appropriate screen
  switch (screen) {
    case SCREEN.INTRO:
      return (
        <TowerIntro
          onBegin={handleBeginTowerIntro}
          onBack={handleTowerIntroBack}
        />
      );

    case SCREEN.SHOP:
      return <TowerShop onBack={() => setScreen(SCREEN.MENU)} />;

    case SCREEN.DRAFT:
      return (
        <TowerHeroDraft
          runState={runState}
          onBack={handleDraftBack}
          onConfirm={handleDraftConfirm}
        />
      );

    case SCREEN.TEAM_VIEW:
      return (
        <TowerTeamView
          runState={runState}
          onBack={handleTeamViewBack}
        />
      );

    case SCREEN.BATTLE:
      return (
        <TowerBattle
          runState={runState}
          onExit={handleBattleExit}
          onMainMenu={onExit}
          onRunStateChange={handleRunStateChange}
        />
      );

    case SCREEN.MENU:
    default:
      return (
        <TowerMenu
          runState={runState}
          onContinue={handleContinueRun}
          onNewRun={handleNewRun}
          onAbandon={handleAbandonRun}
          onViewTeam={handleViewTeam}
          onShop={() => setScreen(SCREEN.SHOP)}
          onExit={onExit}
        />
      );
  }
}
