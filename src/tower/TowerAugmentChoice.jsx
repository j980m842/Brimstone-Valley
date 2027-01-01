// src/tower/TowerAugmentChoice.jsx
// Post-battle augment selection screen

import React, { useState, useEffect } from 'react';
import { HEROES } from '../heroes.js';
import { getRandomAugments, AUGMENTS } from './augments.js';
import { ownsAugment } from './augmentShop.js';
import { addAugmentToHero, saveTowerRun, getAugmentCap, removeAugmentFromHero } from './towerState.js';
import { RunScreen, RunPanel, RunActions, RunButton, RunConfirm, HeroRow, HeroPick, BoonCard, AugmentList, HOLD_HINT } from '../components/RunParts.jsx';

export default function TowerAugmentChoice({ runState, onConfirm, onSkip }) {
  const [selectedAugment, setSelectedAugment] = useState(null);
  const [selectedHeroIndex, setSelectedHeroIndex] = useState(null);
  const [askSkip, setAskSkip] = useState(false);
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
    const choices = getRandomAugments(runState.currentLevel, 3, [], { forceUncommonIfAllCommon: forceUncommon, owned: ownsAugment });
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
    if (onConfirm) onConfirm(updatedRun);
  };

  const handleRemoveAugment = (heroIndex, augmentIndex) => {
    try {
      removeAugmentFromHero(runState, heroIndex, augmentIndex);
      setRefreshNonce(v => v + 1);
      if (selectedHeroIndex === heroIndex && !canHeroReceiveAugment(heroIndex)) {
        setSelectedHeroIndex(null);
      }
    } catch (e) {
      console.error('Failed to remove augment:', e);
    }
  };

  const formatEffectText = (augment) => {
    const aug = AUGMENTS[augment.id];
    if (!aug) return '';

    if (augment.description) return augment.description;
    if (aug.description) return aug.description;

    return '';
  };

  const target = selectedHeroIndex !== null ? getHeroById(heroEntries[selectedHeroIndex]?.heroId) : null;

  // No corner exit here: the only ways on are to take an augment or skip it,
  // and a stray tap must not cost the reward.
  return (
    <RunScreen mode="tower" title="Victory" lead={selectedAugment ? null : `Level ${runState.currentLevel} cleared. Choose an augment.`}>
      {/* Once one is chosen the others step aside; tapping it brings them back. */}
      <div className={`run-boons${selectedAugment ? ' run-boons--chosen' : ''}`}>
        {augmentChoices.filter((a) => !selectedAugment || a.id === selectedAugment.id).map((augment) => (
          <BoonCard
            key={augment.id}
            name={augment.name}
            tier={augment.tier}
            text={formatEffectText(augment)}
            picked={selectedAugment?.id === augment.id}
            onClick={() => handleAugmentSelect(augment)}
          />
        ))}
        {selectedAugment ? <RunButton quiet className="run-boon-change" onClick={() => setSelectedAugment(null)}>Change</RunButton> : null}
      </div>

      {selectedAugment ? (
        <RunPanel title="Who gets it?">
          <div className="run-carries">
            {heroEntries.map((entry, idx) => {
              const hero = getHeroById(entry.heroId);
              if (!hero) return null;
              const heroAugments = Array.isArray(entry?.augments) ? entry.augments : [];
              const open = canHeroReceiveAugment(idx);
              const picked = selectedHeroIndex === idx;
              return (
                <div key={idx} className={`run-carry run-carry--tap${picked ? ' run-carry--picked' : ''}${!open || (target && !picked) ? ' run-carry--dim' : ''}`} onClick={() => handleHeroSelect(idx)}>
                  <HeroRow>
                    <HeroPick hero={hero} augments={heroAugments} picked={picked} onClick={(e) => { e.stopPropagation(); handleHeroSelect(idx); }} />
                  </HeroRow>
                  <div className="run-carry-info">
                    <div className="run-carry-head"><span>{hero.name}</span><span>{open ? '' : 'Full '}{getHeroAugmentCount(idx)}/{getAugmentCap(runState)}</span></div>
                    <AugmentList augments={heroAugments} onRemove={(augIdx) => handleRemoveAugment(idx, augIdx)} empty="No augments yet" />
                  </div>
                </div>
              );
            })}
          </div>
          <div className="run-note">{HOLD_HINT}</div>
        </RunPanel>
      ) : null}

      <RunActions>
        <RunButton quiet onClick={() => setAskSkip(true)}>Skip</RunButton>
        <RunButton onClick={handleConfirm} disabled={!selectedAugment || !target}>{selectedAugment && target ? `Give to ${target.name}` : 'Continue'}</RunButton>
      </RunActions>
      {askSkip ? (
        <RunConfirm title="Skip the Augment?" text="You won't get another until you clear the next level." yes="Skip" no="Back" onYes={() => onSkip && onSkip(runState)} onNo={() => setAskSkip(false)} />
      ) : null}
    </RunScreen>
  );
}
