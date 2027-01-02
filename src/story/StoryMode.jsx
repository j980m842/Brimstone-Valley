// src/story/StoryMode.jsx
// Main Relic Hunt mode orchestrator.

import React, { useEffect, useMemo, useState } from 'react';
import StoryMenu from './StoryMenu.jsx';
import StoryTeamSelect from './StoryTeamSelect.jsx';
import StoryMap from './StoryMap.jsx';
import StoryBattle from './StoryBattle.jsx';
import StoryRelicChoice from './StoryRelicChoice.jsx';
import StoryRecruitChoice from './StoryRecruitChoice.jsx';
import StoryGuestSelect from './StoryGuestSelect.jsx';
import StoryRosterTransition from './StoryRosterTransition.jsx';
import {
  createNewStoryRun,
  loadStoryRun,
  saveStoryRun,
  clearStoryRun,
  getStorySummary,
  setStoryPartySelections,
  setStoryTeam,
  getStoryMercenaryChoices,
  replaceStoryPartyHero,
  getCurrentNode,
  advanceToNextNode,
  resolveChoice,
  loseStoryLife,
  storyBattleId,
  STORY_MAX_LIVES
} from './storyState.js';
import { getStoryArc } from './storyData.js';
import { openRunBattle, clearRunBattle } from '../offline/runBattle.js';
import { clearStartingOffer } from '../unlocks/heroOffers.js';
import { RunScreen, RunPanel, RunButton } from '../components/RunParts.jsx';

const SCREEN = {
  MENU: 'menu',
  TEAM: 'team',
  MAP: 'map',
  GUEST: 'guest',
  ROSTER: 'roster',
  BATTLE: 'battle',
  RELIC: 'relic',
  RECRUIT: 'recruit',
  VICTORY: 'victory',
  DEFEAT: 'defeat',
  DRAW: 'draw'
};

export default function StoryMode({ onExit }) {
  const [screen, setScreen] = useState(SCREEN.MENU);
  const [runState, setRunState] = useState(null);
  const [draftRunState, setDraftRunState] = useState(null);
  const [activeNode, setActiveNode] = useState(null);
  const [guestAssignment, setGuestAssignment] = useState(null);
  const [pendingRosterEvent, setPendingRosterEvent] = useState(null);

  useEffect(() => {
    const existing = loadStoryRun();
    if (existing) setRunState(existing);
  }, []);

  const arc = useMemo(() => getStoryArc(runState?.kingdomId), [runState?.kingdomId]);
  const teamArc = useMemo(() => getStoryArc((draftRunState || runState)?.kingdomId), [draftRunState, runState]);
  const summary = useMemo(() => getStorySummary(runState), [runState]);

  const handleNewRun = (kingdomId) => {
    const created = createNewStoryRun(kingdomId);
    if (!created) return;
    setDraftRunState(created);
    setPendingRosterEvent(null);
    setGuestAssignment(null);
    setScreen(SCREEN.TEAM);
  };

  const nodeById = (run, id) => (getStoryArc(run?.kingdomId)?.map?.nodes || []).find(n => n.id === id) || null;

  // After a won battle: the relic, then a returning hero or a recruit. The
  // step is kept in the run, so stopping in between never costs the win.
  const showReward = (run) => {
    const step = run.pendingAdvance;
    const node = nodeById(run, step.nodeId);
    setActiveNode(node);
    if (!step.relicTaken) {
      setScreen(SCREEN.RELIC);
      return;
    }
    if (!step.nextId) {
      finalizePendingAdvance(run);
      return;
    }
    const rosterEvent = buildRosterEvent(node, 'post_relic', run);
    if (rosterEvent) {
      setPendingRosterEvent(rosterEvent);
      setScreen(SCREEN.ROSTER);
      return;
    }
    setScreen(SCREEN.RECRUIT);
  };

  const handleContinue = () => {
    if (!runState) return;
    if (runState.pendingAdvance) {
      showReward(runState);
      return;
    }
    if (runState.completed) {
      setScreen(SCREEN.VICTORY);
      return;
    }
    if (!Array.isArray(runState.selectedHeroes) || runState.selectedHeroes.length === 0) {
      setScreen(SCREEN.TEAM);
    } else {
      setScreen(SCREEN.MAP);
    }
  };

  const handleAbandon = () => {
    clearStoryRun();
    clearRunBattle('hunt');
    setRunState(null);
    setDraftRunState(null);
    setPendingRosterEvent(null);
    setGuestAssignment(null);
    setScreen(SCREEN.MENU);
  };

  const handleTeamConfirm = (heroSelections) => {
    const baseRunState = draftRunState || runState;
    if (!baseRunState) return;
    clearRunBattle('hunt');
    clearStartingOffer(`hunt-${baseRunState.kingdomId}`);
    const updated = setStoryTeam(baseRunState, heroSelections);
    saveStoryRun(updated);
    setRunState({ ...updated });
    setDraftRunState(null);
    setScreen(SCREEN.MAP);
  };

  const routeToBattleStart = (node) => {
    if (node?.guestHero?.heroId) {
      setScreen(SCREEN.GUEST);
      return;
    }
    setScreen(SCREEN.BATTLE);
  };

  const buildRosterEvent = (node, phase, sourceRunState = runState) => {
    const config = phase === 'pre_battle' ? node?.preBattleRosterEvent : node?.postRelicRosterEvent;
    if (!config || !sourceRunState) return null;

    if (config.mode === 'choose_incoming') {
      const outgoingExists = (sourceRunState.selectedHeroes || []).some(entry => entry?.heroId === config.outgoingHeroId);
      if (!outgoingExists) return null;
      const mercChoices = getStoryMercenaryChoices(
        sourceRunState,
        config.choiceCount || 3,
        config.excludeHeroIds || [],
        node.id
      );
      if (!mercChoices.length) return null;
      return {
        ...config,
        id: `${node.id}-${phase}-${config.outgoingHeroId}`,
        phase,
        nodeId: node.id,
        incomingChoices: mercChoices.map(hero => hero.id)
      };
    }

    if (config.mode === 'choose_outgoing') {
      const incomingAlreadyPresent = (sourceRunState.selectedHeroes || []).some(entry => entry?.heroId === config.incomingHeroId);
      if (incomingAlreadyPresent) return null;
      const blockedIds = new Set(config.excludedOutgoingHeroIds || []);
      const eligibleOutgoing = (sourceRunState.selectedHeroes || []).filter(
        entry => entry?.heroId && entry.heroId !== config.incomingHeroId && !blockedIds.has(entry.heroId)
      );
      if (!eligibleOutgoing.length) return null;
      return {
        ...config,
        id: `${node.id}-${phase}-${config.incomingHeroId}`,
        phase,
        nodeId: node.id
      };
    }

    return null;
  };

  const handleStartBattle = (node) => {
    setActiveNode(node);
    const open = openRunBattle('hunt', storyBattleId(runState));
    if (open) {
      setGuestAssignment(open.data.guest || null);
      setScreen(SCREEN.BATTLE);
      return;
    }
    setGuestAssignment(null);
    const rosterEvent = buildRosterEvent(node, 'pre_battle');
    if (rosterEvent) {
      setPendingRosterEvent(rosterEvent);
      setScreen(SCREEN.ROSTER);
      return;
    }
    routeToBattleStart(node);
  };

  const handleGuestConfirm = (selection) => {
    setGuestAssignment(selection);
    setScreen(SCREEN.BATTLE);
  };

  const handleRosterEventConfirm = (selectedHeroId) => {
    if (!pendingRosterEvent || !selectedHeroId) return;

    const updated = pendingRosterEvent.mode === 'choose_incoming'
      ? replaceStoryPartyHero(runState, pendingRosterEvent.outgoingHeroId, selectedHeroId)
      : replaceStoryPartyHero(runState, selectedHeroId, pendingRosterEvent.incomingHeroId);

    setRunState({ ...updated });
    const completedEvent = pendingRosterEvent;
    setPendingRosterEvent(null);

    if (completedEvent.phase === 'pre_battle') {
      routeToBattleStart(activeNode || getCurrentNode(updated));
      return;
    }

    finalizePendingAdvance(updated);
  };

  const handleChoosePath = (nextId) => {
    const updated = resolveChoice(runState, nextId);
    setRunState({ ...updated });
    setScreen(SCREEN.MAP);
  };

  const handleBattleEnd = (winner) => {
    if (!activeNode) return;
    setGuestAssignment(null);
    setPendingRosterEvent(null);
    clearRunBattle('hunt');
    if (winner === 'draw') {
      setScreen(SCREEN.DRAW);
      return;
    }
    if (winner !== 'player1') {
      setRunState({ ...loseStoryLife(runState) });
      setScreen(SCREEN.DEFEAT);
      return;
    }
    const nextIds = Array.isArray(activeNode.next) ? activeNode.next : [];
    const nextId = nextIds.length > 0 ? nextIds[0] : null;
    const isCombatNode = ['battle', 'miniboss', 'boss'].includes(activeNode.type);
    const shouldOfferRelic = isCombatNode || activeNode.reward === 'relic';
    if (activeNode.type === 'boss') runState.lives = STORY_MAX_LIVES;

    if (shouldOfferRelic) {
      const won = { ...runState, pendingRelicChoice: null, pendingRecruitChoice: null, pendingAdvance: { nodeId: activeNode.id, nextId, relicTaken: false } };
      saveStoryRun(won);
      setRunState(won);
      setScreen(SCREEN.RELIC);
      return;
    }

    const updated = advanceToNextNode(runState, activeNode.id, nextId);
    setRunState({ ...updated });
    if (!nextId) {
      setScreen(SCREEN.VICTORY);
    } else {
      setScreen(SCREEN.MAP);
    }
  };

  const finalizePendingAdvance = (updatedRun) => {
    if (!updatedRun.pendingAdvance) {
      setRunState({ ...updatedRun });
      setScreen(SCREEN.MAP);
      return;
    }

    const { nodeId, nextId } = updatedRun.pendingAdvance;
    const updated = advanceToNextNode(updatedRun, nodeId, nextId);
    setRunState({ ...updated });
    if (!nextId) {
      setScreen(SCREEN.VICTORY);
    } else {
      setScreen(SCREEN.MAP);
    }
  };

  const handleRelicConfirm = (updatedRun) => {
    const run = { ...updatedRun, pendingAdvance: { ...updatedRun.pendingAdvance, relicTaken: true } };
    saveStoryRun(run);
    setRunState(run);
    showReward(run);
  };

  const handleRecruitConfirm = (updatedRun) => {
    finalizePendingAdvance(updatedRun);
  };

  const handleRecruitSkip = (updatedRun) => {
    const nextRun = updatedRun || setStoryPartySelections(runState, runState?.selectedHeroes || []);
    finalizePendingAdvance(nextRun);
  };

  const handleRelicExit = () => {
    setGuestAssignment(null);
    setPendingRosterEvent(null);
    saveStoryRun(runState);
    setScreen(SCREEN.MENU);
  };

  const handleLeaveBattle = () => {
    setScreen(SCREEN.MAP);
  };

  const handleExpeditionOver = () => {
    setRunState(null);
    setScreen(SCREEN.MENU);
  };

  const handleRetry = () => {
    setGuestAssignment(null);
    setPendingRosterEvent(null);
    setScreen(SCREEN.MAP);
  };

  if (screen === SCREEN.MENU) {
    return (
      <StoryMenu
        runState={runState}
        summary={summary}
        onContinue={handleContinue}
        onNewRun={handleNewRun}
        onClear={handleAbandon}
        onExit={onExit}
      />
    );
  }

  if (screen === SCREEN.TEAM) {
    return (
      <StoryTeamSelect
        arc={teamArc}
        showOverwriteWarning={Boolean(draftRunState && runState)}
        onConfirm={handleTeamConfirm}
        onBack={() => {
          setDraftRunState(null);
          setScreen(SCREEN.MENU);
        }}
      />
    );
  }

  if (screen === SCREEN.MAP) {
    return (
      <StoryMap
        arc={arc}
        runState={runState}
        onStartBattle={handleStartBattle}
        onChoosePath={handleChoosePath}
        onExit={() => setScreen(SCREEN.MENU)}
      />
    );
  }

  if (screen === SCREEN.GUEST) {
    return (
      <StoryGuestSelect
        runState={runState}
        node={activeNode || getCurrentNode(runState)}
        onConfirm={handleGuestConfirm}
        onBack={() => setScreen(SCREEN.MAP)}
      />
    );
  }

  if (screen === SCREEN.ROSTER) {
    return (
      <StoryRosterTransition
        runState={runState}
        event={pendingRosterEvent}
        onConfirm={handleRosterEventConfirm}
        onBack={() => setScreen(pendingRosterEvent?.phase === 'pre_battle' ? SCREEN.MAP : SCREEN.MENU)}
      />
    );
  }

  if (screen === SCREEN.BATTLE) {
    return (
      <StoryBattle
        runState={runState}
        node={activeNode || getCurrentNode(runState)}
        guestAssignment={guestAssignment}
        onBattleEnd={handleBattleEnd}
        onLeave={handleLeaveBattle}
        onMainMenu={onExit}
      />
    );
  }

  if (screen === SCREEN.RELIC) {
    return (
      <StoryRelicChoice
        runState={runState}
        onConfirm={handleRelicConfirm}
        onExit={handleRelicExit}
      />
    );
  }

  if (screen === SCREEN.RECRUIT) {
    return (
      <StoryRecruitChoice
        runState={runState}
        onConfirm={handleRecruitConfirm}
        onSkip={handleRecruitSkip}
        onExit={handleRelicExit}
      />
    );
  }

  if (screen === SCREEN.DEFEAT) {
    return (
      <RunScreen
        mode="hunt"
        center
        title="Defeat"
        lead={runState.lives > 0
          ? `Your expedition has fallen. ${runState.lives} ${runState.lives === 1 ? 'life remains' : 'lives remain'}.`
          : 'Your expedition has fallen, and no lives remain.'}
      >
        <RunPanel>
          {runState.lives > 0
            ? <RunButton onClick={handleRetry}>Return to Map</RunButton>
            : <RunButton onClick={handleExpeditionOver}>Return to Relic Hunt</RunButton>}
        </RunPanel>
      </RunScreen>
    );
  }

  if (screen === SCREEN.DRAW) {
    return (
      <RunScreen mode="hunt" center title="Draw" lead="Both teams fell. No life lost.">
        <RunPanel><RunButton onClick={handleRetry}>Return to Map</RunButton></RunPanel>
      </RunScreen>
    );
  }

  if (screen === SCREEN.VICTORY) {
    return (
      <RunScreen mode="hunt" center title="Relic Claimed">
        <RunPanel>
          {(arc?.outro || []).map((line, idx) => <p key={idx} className="run-text" style={{ textAlign: 'center' }}>{line}</p>)}
          <RunButton onClick={onExit}>Return to Menu</RunButton>
        </RunPanel>
      </RunScreen>
    );
  }

  return null;
}
