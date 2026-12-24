// src/story/StoryRelicChoice.jsx
// Relic choice screen for Relic Hunt.

import React, { useEffect, useState } from 'react';
import { HEROES } from '../heroes.js';
import { applyRelicToHero, generateRelicChoices, describeAugment } from './storyState.js';
import { RunScreen, RunPanel, RunActions, RunButton, HeroRow, HeroPick, BoonCard, HOLD_HINT } from '../components/RunParts.jsx';

export default function StoryRelicChoice({ runState, onConfirm, onExit }) {
  const [choices, setChoices] = useState(() => runState?.pendingRelicChoice || []);
  const [selectedAugmentId, setSelectedAugmentId] = useState(null);
  const [selectedHeroIndex, setSelectedHeroIndex] = useState(null);

  useEffect(() => {
    if (!runState) return;
    const pending = Array.isArray(runState.pendingRelicChoice) ? runState.pendingRelicChoice : [];
    if (pending.length > 0) {
      setChoices(pending);
      return;
    }
    const generated = generateRelicChoices(runState, 3);
    setChoices(generated || []);
  }, [runState]);

  const heroEntries = runState?.selectedHeroes || [];
  const getHero = (id) => HEROES.find(h => h.id === id);

  const handleConfirm = () => {
    if (selectedAugmentId == null || selectedHeroIndex == null) return;
    const augment = choices.find(a => a.id === selectedAugmentId);
    if (!augment) return;
    const updated = applyRelicToHero(runState, selectedHeroIndex, augment.id, augment.rolledValue);
    onConfirm && onConfirm(updated);
  };

  return (
    <RunScreen mode="hunt" title="Relic Unearthed" lead="Choose a relic and the hero who will carry it." onExit={onExit} exitLabel="Save & Exit">
      <div className="run-boons">
        {choices.map(choice => (
          <BoonCard key={choice.id} name={choice.name} text={describeAugment(choice.id, choice.rolledValue)} picked={selectedAugmentId === choice.id} onClick={() => setSelectedAugmentId(choice.id)} />
        ))}
      </div>

      <RunPanel>
        <HeroRow>
          {heroEntries.map((entry, idx) => (
            <HeroPick key={entry.heroId} hero={getHero(entry.heroId)} augments={entry.augments} picked={selectedHeroIndex === idx} onClick={() => setSelectedHeroIndex(idx)} />
          ))}
        </HeroRow>
        <div className="run-note">{HOLD_HINT}</div>
      </RunPanel>

      <RunActions>
        <RunButton quiet onClick={onExit}>Save &amp; Exit</RunButton>
        <RunButton onClick={handleConfirm} disabled={selectedAugmentId == null || selectedHeroIndex == null}>Bind Relic</RunButton>
      </RunActions>
    </RunScreen>
  );
}
