// src/tower/TowerAugmentChoice.jsx
// Post-battle augment selection screen

import React, { useState, useEffect } from 'react';
import { HEROES } from '../heroes.js';
import { getRandomAugments, AUGMENTS } from './augments.js';
import { addAugmentToHero, saveTowerRun, getAugmentCap, removeAugmentFromHero } from './towerState.js';
import { RunScreen, RunPanel, RunActions, RunButton, HeroRow, HeroPick, BoonCard, AugmentList, HOLD_HINT } from '../components/RunParts.jsx';

export default function TowerAugmentChoice({ runState, onConfirm, onSkip, onExit }) {
  const [selectedAugment, setSelectedAugment] = useState(null);
  const [selectedHeroIndex, setSelectedHeroIndex] = useState(null);
  const [augmentApplied, setAugmentApplied] = useState(false);
  const [appliedRunState, setAppliedRunState] = useState(null);
  const [augmentChoices, setAugmentChoices] = useState(() => (
    Array.isArray(runState?.pendingAugmentChoice) ? runState.pendingAugmentChoice : []
  ));
  const [, setRefreshNonce] = useState(0);

  // Generate or restore 3 augment choices based on current level
  useEffect(() => {
    if (!runState) return;
    const pending = Array.isArray(runState.pendingAugmentChoice)
      ? runState.pendingAugmentChoice.filter(Boolean)
      : [];
    if (pending.length > 0) {
      setAugmentChoices(pending);
      return;
    }
    const forceUncommon = Array.isArray(runState.bossesDefeated) && runState.bossesDefeated.length > 0;
    const choices = getRandomAugments(runState.currentLevel, 3, [], { forceUncommonIfAllCommon: forceUncommon });
    runState.pendingAugmentChoice = choices;
    runState.lastPlayedAt = Date.now();
    saveTowerRun(runState);
    setAugmentChoices(choices);
  }, [runState]);

  // selectedHeroes is array of { heroId, augments: [...] }
  const heroEntries = runState.selectedHeroes || [];

  const getHeroById = (id) => HEROES.find(h => h.id === id);

  const getHeroAugmentCount = (heroIndex) => {
    const entry = heroEntries[heroIndex];
    return entry?.augments?.length || 0;
  };

  const canHeroReceiveAugment = (heroIndex) => {
    return getHeroAugmentCount(heroIndex) < getAugmentCap(runState);
  };

  const handleAugmentSelect = (augment) => {
    if (selectedAugment?.id === augment.id) {
      setSelectedAugment(null);
    } else {
      setSelectedAugment(augment);
    }
  };

  const handleHeroSelect = (heroIndex) => {
    if (!canHeroReceiveAugment(heroIndex)) return;
    
    if (selectedHeroIndex === heroIndex) {
      setSelectedHeroIndex(null);
    } else {
      setSelectedHeroIndex(heroIndex);
    }
  };

  const handleConfirm = () => {
    if (selectedAugment === null || selectedHeroIndex === null) return;
    
    const updatedRun = addAugmentToHero(runState, selectedHeroIndex, selectedAugment.id, selectedAugment.rolledValue ?? null);
    saveTowerRun(updatedRun);
    
    // Show continue/exit options
    setAppliedRunState(updatedRun);
    setAugmentApplied(true);
  };

  const handleSkip = () => {
    // Show continue/exit options without applying augment
    setAppliedRunState(runState);
    setAugmentApplied(true);
  };

  const handleRemoveAugment = (heroIndex, augmentIndex) => {
    try {
      const updated = removeAugmentFromHero(runState, heroIndex, augmentIndex);
      setRefreshNonce(v => v + 1);
      setAppliedRunState(updated);
      if (selectedHeroIndex === heroIndex && !canHeroReceiveAugment(heroIndex)) {
        setSelectedHeroIndex(null);
      }
    } catch (e) {
      console.error('Failed to remove augment:', e);
    }
  };

  const handleContinue = () => {
    if (onConfirm) onConfirm(appliedRunState || runState);
  };

  const handleExitToMenu = () => {
    if (onExit) onExit(appliedRunState || runState);
  };

  const formatEffectText = (augment) => {
    const aug = AUGMENTS[augment.id];
    if (!aug) return '';

    if (augment.description) return augment.description;
    if (aug.description) return aug.description;

    return '';
  };

  // Show continue/exit screen after augment applied/skipped
  if (augmentApplied) {
    return (
      <RunScreen mode="tower" center title={`Level ${runState.currentLevel} Complete`} lead={selectedAugment ? `${selectedAugment.name} applied` : 'Augment skipped'}>
        <RunPanel title="Next: recruit a hero">
          <RunButton onClick={handleContinue}>Continue</RunButton>
          <RunButton quiet onClick={handleExitToMenu}>Save &amp; Exit</RunButton>
        </RunPanel>
      </RunScreen>
    );
  }

  // No corner exit here: the only ways on are to take an augment or skip it,
  // and a stray tap must not cost the reward.
  return (
    <RunScreen mode="tower" title="Victory" lead={`Level ${runState.currentLevel} cleared. Choose an augment.`}>
      <div className="run-boons">
        {augmentChoices.map((augment) => (
          <BoonCard
            key={augment.id}
            name={augment.name}
            tier={augment.tier}
            text={formatEffectText(augment)}
            picked={selectedAugment?.id === augment.id}
            onClick={() => handleAugmentSelect(augment)}
          />
        ))}
      </div>

      {selectedAugment ? (
        <RunPanel title={`Who gets ${selectedAugment.name}?`}>
          {heroEntries.map((entry, idx) => {
            const hero = getHeroById(entry.heroId);
            if (!hero) return null;
            const heroAugments = Array.isArray(entry?.augments) ? entry.augments : [];
            return (
              <div key={idx} className="run-carry">
                <HeroRow>
                  <HeroPick hero={hero} augments={heroAugments} picked={selectedHeroIndex === idx} dim={!canHeroReceiveAugment(idx)} onClick={() => handleHeroSelect(idx)} />
                </HeroRow>
                <div className="run-carry-info">
                  <div className="run-carry-head"><span>{hero.name}</span><span>{getHeroAugmentCount(idx)}/{getAugmentCap(runState)}</span></div>
                  <AugmentList augments={heroAugments} onRemove={(augIdx) => handleRemoveAugment(idx, augIdx)} empty="No augments yet" />
                </div>
              </div>
            );
          })}
          <div className="run-note">{HOLD_HINT}</div>
        </RunPanel>
      ) : null}

      <RunActions>
        <RunButton quiet onClick={handleSkip}>Skip Augment</RunButton>
        <RunButton onClick={handleConfirm} disabled={selectedAugment === null || selectedHeroIndex === null}>Apply Augment</RunButton>
      </RunActions>
    </RunScreen>
  );
}
