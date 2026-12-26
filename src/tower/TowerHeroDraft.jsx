// src/tower/TowerHeroDraft.jsx
// Initial draft: pick 3 heroes from 10 and place them, like the draft in a
// normal game: choose a hero, then the tile they stand on.

import React, { useMemo, useState } from 'react';
import { HEROES } from '../heroes.js';
import { setSelectedHeroes, saveTowerRun } from './towerState.js';
import { startingOffer } from '../unlocks/heroOffers.js';
import { indexToTowerPosition } from '../targeting.js';
import { RunScreen, RunPanel, RunSplit, RunActions, RunButton, HeroRow, HeroPick, PartyBoard, HOLD_HINT } from '../components/RunParts.jsx';

const TEAM = 3;
const RESERVE = 9; // spots 0-8 are the board, 9 and 10 the reserve

export default function TowerHeroDraft({ runState, onConfirm, onBack }) {
  const [spots, setSpots] = useState(() => Array(11).fill(null));
  const [chosenId, setChosenId] = useState(null);

  // Your unlocked heroes. The same ones stay on offer until a team is chosen.
  const heroOptions = useMemo(() => startingOffer('tower', 10), [runState?.startedAt]);

  const getHeroById = (id) => HEROES.find(h => h.id === id);
  const placed = spots.filter(Boolean).length;
  const full = placed >= TEAM;
  const chosenIsPlaced = chosenId !== null && spots.includes(chosenId);
  const chosen = chosenId !== null ? getHeroById(chosenId) : null;

  // A hero on the board swaps places; a new one takes the spot, and whoever
  // stood there goes back to the choices.
  const canPlace = (heroId, spot) => heroId !== null && (spots.includes(heroId) || !full || !!spots[spot]);
  const place = (heroId, spot) => {
    if (!canPlace(heroId, spot)) return;
    const next = [...spots];
    const from = next.indexOf(heroId);
    if (from >= 0) next[from] = next[spot];
    next[spot] = heroId;
    setSpots(next);
    setChosenId(null);
  };

  const tapOption = (heroId) => {
    if (spots.includes(heroId)) {
      // Already placed: take them back off.
      setSpots(spots.map(id => (id === heroId ? null : id)));
      setChosenId(null);
    } else setChosenId(chosenId === heroId ? null : heroId);
  };

  const tapSpot = (spot) => {
    if (chosenId === null) { if (spots[spot]) setChosenId(spots[spot]); return; }
    if (spots[spot] === chosenId) { setChosenId(null); return; }
    place(chosenId, spot);
  };

  const dragFrom = (heroId) => ({
    draggable: !!heroId,
    onDragStart: (e) => {
      if (!heroId) return;
      setChosenId(heroId);
      if (e.dataTransfer) { e.dataTransfer.setData('text/plain', String(heroId)); e.dataTransfer.effectAllowed = 'move'; }
    },
    onDragEnd: () => setChosenId(null),
  });

  const cellFor = (spot) => {
    const hero = spots[spot] ? getHeroById(spots[spot]) : null;
    return {
      hero,
      picked: !!hero && chosenId === hero.id,
      lit: chosenId !== null && chosenId !== spots[spot] && canPlace(chosenId, spot) && (!hero || (full && !chosenIsPlaced)),
      onClick: () => tapSpot(spot),
      dnd: {
        ...dragFrom(spots[spot]),
        onDragOver: (e) => { if (canPlace(chosenId, spot)) e.preventDefault(); },
        onDrop: (e) => { e.preventDefault(); if (chosenId !== null) place(chosenId, spot); },
      },
    };
  };

  const onBoard = spots.slice(0, RESERVE).some(Boolean);
  const ready = full && onBoard;

  const handleConfirm = () => {
    if (!ready) return;
    const heroSelections = spots
      .map((heroId, spot) => ({ heroId, position: spot < RESERVE ? spot : null }))
      .filter(s => s.heroId);
    const updatedRun = setSelectedHeroes(runState, heroSelections);
    saveTowerRun(updatedRun);
    onConfirm && onConfirm(updatedRun);
  };

  let hint = `Choose hero ${placed + 1} of ${TEAM}`;
  if (chosen && full && !chosenIsPlaced) hint = `Tap who ${chosen.name} replaces`;
  else if (chosen) hint = `Tap a tile for ${chosen.name}`;
  else if (full && !onBoard) hint = 'At least one hero must be on the board';
  else if (full) hint = 'Your team is ready';

  return (
    <RunScreen mode="tower" title="Choose 3 Champions" lead={HOLD_HINT} onExit={onBack}>
      <RunSplit>
        <RunPanel>
          <HeroRow>
            {heroOptions.map(hero => (
              <HeroPick key={hero.id} hero={hero} picked={chosenId === hero.id && !spots.includes(hero.id)} dim={spots.includes(hero.id)} onClick={() => tapOption(hero.id)} dnd={spots.includes(hero.id) ? null : dragFrom(hero.id)} />
            ))}
          </HeroRow>
        </RunPanel>

        <RunPanel>
          <div className="run-hint" aria-live="polite">{hint}</div>
          <PartyBoard
            cells={[0, 1, 2, 3, 4, 5, 6, 7, 8].map(displayIndex => cellFor(indexToTowerPosition(displayIndex, 'p1')))}
            reserve={[cellFor(RESERVE), cellFor(RESERVE + 1)]}
          />
        </RunPanel>
      </RunSplit>

      <RunActions>
        <RunButton onClick={handleConfirm} disabled={!ready}>Begin Ascent</RunButton>
      </RunActions>
    </RunScreen>
  );
}
