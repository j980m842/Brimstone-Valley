// src/tower/TowerHeroDraft.jsx
// Initial draft: pick 3 heroes from 10 random options

import React, { useMemo, useState } from 'react';
import { HEROES } from '../heroes.js';
import { setSelectedHeroes, saveTowerRun } from './towerState.js';
import { startingOffer } from '../unlocks/heroOffers.js';
import { indexToTowerPosition } from '../targeting.js';
import { RunScreen, RunPanel, RunActions, RunButton, HeroRow, HeroPick, PartyBoard, HOLD_HINT } from '../components/RunParts.jsx';

export default function TowerHeroDraft({ runState, onConfirm, onBack }) {
  const [selectedIds, setSelectedIds] = useState([]);
  const [boardPositions, setBoardPositions] = useState(Array(9).fill(null));
  const [reserveHeroes, setReserveHeroes] = useState([]);
  const [selectedHeroId, setSelectedHeroId] = useState(null);

  // Your unlocked heroes. The same ones stay on offer until a team is chosen.
  const heroOptions = useMemo(() => startingOffer('tower', 10), [runState?.startedAt]);

  const toggleSelect = (heroId) => {
    setSelectedIds(prev => {
      if (prev.includes(heroId)) {
        // Remove hero from selection and any placement
        setBoardPositions(current => current.map(id => (id === heroId ? null : id)));
        setReserveHeroes(current => current.filter(id => id !== heroId));
        if (selectedHeroId === heroId) setSelectedHeroId(null);
        return prev.filter(id => id !== heroId);
      }
      if (prev.length >= 3) return prev;
      setReserveHeroes(current => {
        if (current.length >= 2 && !current.includes(heroId)) {
          setBoardPositions(board => {
            const next = [...board];
            if (next.indexOf(heroId) === -1) {
              const openIdx = next.findIndex(id => id === null);
              if (openIdx >= 0) next[openIdx] = heroId;
            }
            return next;
          });
          return current;
        }
        return current.includes(heroId) ? current : [...current, heroId];
      });
      return [...prev, heroId];
    });
  };

  const getHeroById = (id) => HEROES.find(h => h.id === id);

  const handleBoardSlotClick = (position) => {
    if (selectedHeroId === null) {
      const heroId = boardPositions[position];
      if (heroId) setSelectedHeroId(heroId);
      return;
    }

    const currentHeroId = boardPositions[position];
    setBoardPositions(prev => {
      const next = [...prev];
      const oldPos = next.indexOf(selectedHeroId);
      if (oldPos >= 0) next[oldPos] = null;
      if (currentHeroId && currentHeroId !== selectedHeroId) {
        if (oldPos >= 0) {
          next[oldPos] = currentHeroId;
        } else {
          setReserveHeroes(current => [...current.filter(id => id !== selectedHeroId), currentHeroId]);
        }
      }
      next[position] = selectedHeroId;
      return next;
    });

    setReserveHeroes(prev => prev.filter(id => id !== selectedHeroId));
    setSelectedHeroId(null);
  };

  const handleReserveClick = (slotIndex) => {
    if (selectedHeroId === null) {
      const heroId = reserveHeroes[slotIndex];
      if (heroId) setSelectedHeroId(heroId);
      return;
    }
    if (!reserveHeroes.includes(selectedHeroId) && reserveHeroes.length >= 2) {
      return;
    }

    setBoardPositions(prev => {
      const next = [...prev];
      const oldPos = next.indexOf(selectedHeroId);
      if (oldPos >= 0) next[oldPos] = null;
      return next;
    });

    setReserveHeroes(prev => {
      const next = prev.filter(id => id !== selectedHeroId);
      next.push(selectedHeroId);
      return next.slice(0, 2);
    });

    setSelectedHeroId(null);
  };

  const handleConfirm = () => {
    if (selectedIds.length !== 3) return;
    const heroSelections = selectedIds.map(heroId => ({
      heroId,
      position: boardPositions.indexOf(heroId) >= 0 ? boardPositions.indexOf(heroId) : null
    }));
    const updatedRun = setSelectedHeroes(runState, heroSelections);
    saveTowerRun(updatedRun);
    onConfirm && onConfirm(updatedRun);
  };

  const ready = selectedIds.length === 3 && !boardPositions.every(p => p === null);

  return (
    <RunScreen mode="tower" title="Choose 3 Champions" lead={`${selectedIds.length} of 3 chosen. ${HOLD_HINT}`} onExit={onBack}>
      <RunPanel>
        <HeroRow>
          {heroOptions.map(hero => {
            const isSelected = selectedIds.includes(hero.id);
            const isDisabled = !isSelected && selectedIds.length >= 3;
            return (
              <HeroPick key={hero.id} hero={hero} picked={isSelected} dim={isDisabled} onClick={() => !isDisabled && toggleSelect(hero.id)} />
            );
          })}
        </HeroRow>
      </RunPanel>

      <RunPanel title="Starting Positions">
        <PartyBoard
          cells={[0, 1, 2, 3, 4, 5, 6, 7, 8].map(displayIndex => {
            const towerPos = indexToTowerPosition(displayIndex, 'p1');
            const heroId = towerPos != null ? boardPositions[towerPos] : null;
            const hero = heroId ? getHeroById(heroId) : null;
            return {
              hero,
              picked: !!hero && selectedHeroId === heroId,
              lit: selectedHeroId !== null && !hero,
              onClick: () => towerPos != null && handleBoardSlotClick(towerPos),
            };
          })}
          reserve={[0, 1].map(idx => {
            const heroId = reserveHeroes[idx];
            const hero = heroId ? getHeroById(heroId) : null;
            return {
              hero,
              picked: !!hero && selectedHeroId === heroId,
              lit: selectedHeroId !== null && !hero,
              onClick: () => handleReserveClick(idx),
            };
          })}
        />
        <div className="run-note">
          {selectedHeroId !== null ? 'Now tap a tile to place them.' : 'Tap a hero, then a tile. At least one must be on the board.'}
        </div>
      </RunPanel>

      <RunActions>
        {onBack ? <RunButton quiet onClick={onBack}>Back</RunButton> : null}
        <RunButton onClick={handleConfirm} disabled={!ready}>Begin Ascent</RunButton>
      </RunActions>
    </RunScreen>
  );
}
