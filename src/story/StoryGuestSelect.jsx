// Pre-battle guest hero replacement screen for story mode.

import React, { useEffect, useMemo, useState } from 'react';
import { HEROES } from '../heroes.js';
import { indexToColumn, indexToRow, towerPositionToIndex } from '../targeting.js';
import { RunScreen, RunPanel, RunActions, RunButton, HeroRow, HeroPick, HOLD_HINT } from '../components/RunParts.jsx';

function getHeroById(heroId) {
  return HEROES.find(hero => hero.id === heroId) || null;
}

function getPositionLabel(position) {
  if (!Number.isInteger(position)) return 'Reserve';
  const battleIndex = towerPositionToIndex(position, 'p1');
  if (battleIndex == null) return 'Reserve';

  const rowNames = ['Front Row', 'Middle Row', 'Back Row'];
  const columnNames = ['Left Column', 'Middle Column', 'Right Column'];
  const rowLabel = rowNames[indexToRow(battleIndex, 'p1')] || 'Battle Line';
  const columnLabel = columnNames[indexToColumn(battleIndex, 'p1')] || 'Open Column';

  return `${rowLabel}, ${columnLabel}`;
}

export default function StoryGuestSelect({ runState, node, onConfirm, onBack }) {
  const guestConfig = node?.guestHero || null;
  const guestHero = useMemo(() => getHeroById(guestConfig?.heroId), [guestConfig?.heroId]);
  const blockedHeroIds = useMemo(
    () => new Set(guestConfig?.excludedOutgoingHeroIds || []),
    [guestConfig?.excludedOutgoingHeroIds]
  );
  const selectableHeroes = useMemo(
    () => (runState?.selectedHeroes || []).filter(
      entry => Number.isInteger(entry?.position) && !blockedHeroIds.has(entry?.heroId)
    ),
    [runState, blockedHeroIds]
  );
  const [selectedHeroId, setSelectedHeroId] = useState(selectableHeroes[0]?.heroId || null);

  useEffect(() => {
    setSelectedHeroId(selectableHeroes[0]?.heroId || null);
  }, [node?.id, selectableHeroes]);

  if (!guestConfig || !guestHero) return null;

  const canConfirm = !!selectedHeroId;

  return (
    <RunScreen mode="hunt" title="A Guest Joins You" lead={guestConfig.title || `${guestHero.name} will fight with your party in this battle.`} onExit={onBack}>
      <RunPanel title={guestHero.name}>
        <HeroRow><HeroPick hero={guestHero} augments={guestConfig.augments} /></HeroRow>
        {guestConfig.description ? <p className="run-text">{guestConfig.description}</p> : null}
      </RunPanel>

      <RunPanel title="Who steps aside?">
        <div className="run-note">
          {guestConfig.prompt || 'Choose which active hero will step aside for this battle. The guest takes that hero\'s exact slot for this encounter only.'}
        </div>
        <HeroRow>
          {selectableHeroes.map(entry => (
            <HeroPick key={entry.heroId} hero={getHeroById(entry.heroId)} augments={entry.augments} picked={selectedHeroId === entry.heroId} tag={getPositionLabel(entry.position)} onClick={() => setSelectedHeroId(entry.heroId)} />
          ))}
        </HeroRow>
        <div className="run-note">{HOLD_HINT}</div>
      </RunPanel>

      <RunActions>
        <RunButton quiet onClick={onBack}>Back</RunButton>
        <RunButton disabled={!canConfirm} onClick={() => onConfirm && onConfirm({ guestHeroId: guestHero.id, replacedHeroId: selectedHeroId })}>Bring {guestHero.name}</RunButton>
      </RunActions>
    </RunScreen>
  );
}
