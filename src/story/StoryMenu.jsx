// src/story/StoryMenu.jsx
// Menu for Relic Hunt story mode.

import React, { useState } from 'react';
import { HEROES } from '../heroes.js';
import { STORY_MAX_LIVES } from './storyState.js';
import { STORY_ARCS } from './storyData.js';
import { RunScreen, RunPanel, RunButton, RunStats, RunConfirm, HeroRow, HeroPick } from '../components/RunParts.jsx';

// Kingdoms without a story yet stay off the page until theirs is written.
const playableArcs = Object.values(STORY_ARCS).filter(arc => arc.map?.start && arc.map.nodes?.length > 0);

export default function StoryMenu({ runState, summary, onContinue, onNewRun, onClear, onExit }) {
  const [confirmAbandon, setConfirmAbandon] = useState(false);
  return (
    <RunScreen mode="hunt" title="Relic Hunt" lead="A story campaign set in Brimstone Valley" onExit={onExit} exitLabel="Back to Main Menu">
      {runState && summary ? (
        <RunPanel title={STORY_ARCS[summary.kingdomId]?.name || 'Unknown'}>
          <RunStats stats={[[summary.relics, 'Relics'], [summary.completedNodes, 'Stops cleared'], [`${summary.lives}/${STORY_MAX_LIVES}`, 'Lives']]} />
          <RunButton onClick={onContinue}>Continue</RunButton>
          <RunButton className="bv-menu-btn--ember" onClick={() => setConfirmAbandon(true)}>Abandon Run</RunButton>
        </RunPanel>
      ) : null}

      <div className="run-kingdoms">
        {playableArcs.map(arc => (
          <RunPanel key={arc.id} title={arc.name}>
            <HeroRow>
              {arc.bannerHeroes.map(id => <HeroPick key={id} hero={HEROES.find(h => h.id === id)} />)}
            </HeroRow>
            <RunButton onClick={() => onNewRun(arc.id)}>Start Story</RunButton>
          </RunPanel>
        ))}
      </div>
      <button className="bv-menu-back" onClick={onExit}>← Back</button>

      {confirmAbandon ? (
        <RunConfirm
          title="Abandon Run?"
          text="This permanently deletes your current Relic Hunt."
          yes="Abandon"
          onYes={() => { setConfirmAbandon(false); onClear(); }}
          onNo={() => setConfirmAbandon(false)}
        />
      ) : null}
    </RunScreen>
  );
}
