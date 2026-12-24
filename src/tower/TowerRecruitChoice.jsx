// src/tower/TowerRecruitChoice.jsx
// Post-battle recruit: add 1 hero or swap if team is full

import React, { useMemo, useState, useEffect } from 'react';
import { HEROES } from '../heroes.js';
import { addHeroToRun, getRecruitChoices, saveTowerRun, updateHeroPositions } from './towerState.js';
import { indexToTowerPosition } from '../targeting.js';
import { RunScreen, RunPanel, RunActions, RunButton, HeroRow, HeroPick, PartyBoard, HOLD_HINT } from '../components/RunParts.jsx';

export default function TowerRecruitChoice({ runState, onConfirm, onSkip, onExit }) {
  const [selectedRecruitId, setSelectedRecruitId] = useState(null);
  const [selectedSwapIndex, setSelectedSwapIndex] = useState(null);
  const [selectedPlacement, setSelectedPlacement] = useState(null);
  const [boardPositions, setBoardPositions] = useState(Array(9).fill(null));
  const [reserveHeroes, setReserveHeroes] = useState([]);
  const [selectedHeroIndex, setSelectedHeroIndex] = useState(null);
  const [draggedHeroIndex, setDraggedHeroIndex] = useState(null);

  const heroEntries = runState.selectedHeroes || [];
  const teamFull = heroEntries.length >= 7;
  const mainCount = boardPositions.filter(idx => idx !== null).length;
  const canPlaceOnBoard = !teamFull && mainCount < 5;

  const recruitOptions = useMemo(() => getRecruitChoices(runState, 3), [runState]);

  const getHeroById = (id) => HEROES.find(h => h.id === id);

  useEffect(() => {
    const board = Array(9).fill(null);
    const reserve = [];
    heroEntries.forEach((entry, idx) => {
      if (entry.position !== null && entry.position >= 0 && entry.position < 9) {
        board[entry.position] = idx;
      } else {
        reserve.push(idx);
      }
    });
    setBoardPositions(board);
    setReserveHeroes(reserve);
  }, [runState]);

  useEffect(() => {
    setSelectedPlacement(null);
  }, [selectedRecruitId, runState]);

  const handlePlacementSelect = (placement) => {
    if (teamFull) return;
    if (!selectedRecruitId) return;
    if (placement?.type === 'board' && !canPlaceOnBoard) return;
    setSelectedHeroIndex(null);
    setSelectedPlacement(placement);
  };

  const clearPlacementIfInvalid = (nextBoard, nextReserve) => {
    if (!selectedPlacement) return;
    if (selectedPlacement.type === 'board') {
      if (nextBoard[selectedPlacement.index] !== null) {
        setSelectedPlacement(null);
      }
    } else if (selectedPlacement.type === 'reserve') {
      const heroIdx = nextReserve[selectedPlacement.index];
      if (heroIdx !== undefined) {
        setSelectedPlacement(null);
      }
    }
  };

  const moveHeroToBoard = (heroIndex, position) => {
    const targetHeroIndex = boardPositions[position];
    const selectedIsOnBoard = boardPositions.includes(heroIndex);
    if (!selectedIsOnBoard && !canPlaceOnBoard && targetHeroIndex === null) return;

    let nextBoard = [...boardPositions];
    let nextReserve = [...reserveHeroes];
    const oldPos = nextBoard.indexOf(heroIndex);
    if (oldPos >= 0) nextBoard[oldPos] = null;

    if (targetHeroIndex !== null && targetHeroIndex !== heroIndex) {
      if (oldPos >= 0) {
        nextBoard[oldPos] = targetHeroIndex;
      } else {
        nextReserve = [...nextReserve.filter(i => i !== heroIndex), targetHeroIndex];
      }
    }

    nextBoard[position] = heroIndex;
    nextReserve = nextReserve.filter(i => i !== heroIndex);
    clearPlacementIfInvalid(nextBoard, nextReserve);
    setBoardPositions(nextBoard);
    setReserveHeroes(nextReserve);
    setSelectedHeroIndex(null);
  };

  const moveHeroToReserve = (heroIndex, reserveIdx) => {
    let nextBoard = [...boardPositions];
    let nextReserve = [reserveHeroes[0], reserveHeroes[1]];
    const reserveHeroIdx = nextReserve[reserveIdx];
    const oldPos = nextBoard.indexOf(heroIndex);
    const selectedWasOnBoard = oldPos >= 0;
    const oldReserveIdx = nextReserve.indexOf(heroIndex);

    if (selectedWasOnBoard) nextBoard[oldPos] = null;

    if (reserveHeroIdx !== undefined && reserveHeroIdx !== heroIndex) {
      if (selectedWasOnBoard) {
        nextBoard[oldPos] = reserveHeroIdx;
      } else if (oldReserveIdx >= 0) {
        nextReserve[oldReserveIdx] = reserveHeroIdx;
      }
      nextReserve[reserveIdx] = heroIndex;
    } else {
      if (oldReserveIdx >= 0) nextReserve[oldReserveIdx] = undefined;
      nextReserve[reserveIdx] = heroIndex;
    }

    const seenReserve = new Set();
    nextReserve = nextReserve.map(idx => {
      if (idx === undefined || idx === null) return undefined;
      if (seenReserve.has(idx)) return undefined;
      seenReserve.add(idx);
      return idx;
    });

    clearPlacementIfInvalid(nextBoard, nextReserve);
    setBoardPositions(nextBoard);
    setReserveHeroes(nextReserve);
    setSelectedHeroIndex(null);
  };

  const handleBoardSlotClick = (position, isEmpty) => {
    if (selectedHeroIndex === null) {
      const heroIdx = boardPositions[position];
      if (heroIdx !== null) {
        setSelectedHeroIndex(heroIdx);
        setSelectedPlacement(null);
        return;
      }
      if (isEmpty) {
        handlePlacementSelect({ type: 'board', index: position });
      }
      return;
    }

    const selectedIsOnBoard = boardPositions.includes(selectedHeroIndex);
    if (!selectedIsOnBoard && !canPlaceOnBoard) {
      const targetHasHero = boardPositions[position] !== null;
      if (!targetHasHero) return;
    }

    moveHeroToBoard(selectedHeroIndex, position);
  };

  const handleReserveSlotClick = (reserveIdx, isEmpty) => {
    if (selectedHeroIndex === null) {
      const heroIdx = reserveHeroes[reserveIdx];
      if (heroIdx !== undefined) {
        setSelectedHeroIndex(heroIdx);
        setSelectedPlacement(null);
        return;
      }
      if (isEmpty) {
        handlePlacementSelect({ type: 'reserve', index: reserveIdx });
      }
      return;
    }

    moveHeroToReserve(selectedHeroIndex, reserveIdx);
  };

  const handleSlotDragStart = (heroIndex, e) => {
    if (heroIndex == null) return;
    setDraggedHeroIndex(heroIndex);
    if (e?.dataTransfer) {
      e.dataTransfer.setData('text/plain', String(heroIndex));
      e.dataTransfer.effectAllowed = 'move';
    }
  };

  const handleBoardDrop = (position) => {
    if (draggedHeroIndex == null) return;
    moveHeroToBoard(draggedHeroIndex, position);
    setDraggedHeroIndex(null);
  };

  const handleReserveDrop = (reserveIdx) => {
    if (draggedHeroIndex == null) return;
    moveHeroToReserve(draggedHeroIndex, reserveIdx);
    setDraggedHeroIndex(null);
  };

  const canDropHeroOnBoard = (heroIndex, position) => {
    if (heroIndex == null || position == null) return false;
    const targetHeroIndex = boardPositions[position];
    const heroIsOnBoard = boardPositions.includes(heroIndex);
    if (!heroIsOnBoard && !canPlaceOnBoard && targetHeroIndex === null) return false;
    return true;
  };

  const canDropHeroOnReserve = (heroIndex) => heroIndex != null;

  const handleConfirm = () => {
    if (!selectedRecruitId) return;
    if (teamFull && (selectedSwapIndex == null)) return;
    const positionUpdates = heroEntries.map((entry, idx) => {
      const boardPos = boardPositions.indexOf(idx);
      return {
        heroIndex: idx,
        position: boardPos >= 0 ? boardPos : null
      };
    });
    const withPositions = updateHeroPositions(runState, positionUpdates);
    const updatedRun = addHeroToRun(withPositions, selectedRecruitId, teamFull ? selectedSwapIndex : null);
    let finalRun = updatedRun;
    if (!teamFull) {
      const newHeroIndex = (finalRun.selectedHeroes || []).length - 1;
      if (selectedPlacement?.type === 'board' && typeof selectedPlacement.index === 'number') {
        const positionUpdates = [{ heroIndex: newHeroIndex, position: selectedPlacement.index }];
        finalRun = updateHeroPositions(finalRun, positionUpdates);
      } else if (selectedPlacement?.type === 'reserve') {
        const positionUpdates = [{ heroIndex: newHeroIndex, position: null }];
        finalRun = updateHeroPositions(finalRun, positionUpdates);
      }
    }
    saveTowerRun(finalRun);
    onConfirm && onConfirm(finalRun);
  };

  const handleExit = () => {
    const positionUpdates = heroEntries.map((entry, idx) => {
      const boardPos = boardPositions.indexOf(idx);
      return {
        heroIndex: idx,
        position: boardPos >= 0 ? boardPos : null
      };
    });
    const updatedRun = updateHeroPositions(runState, positionUpdates);
    saveTowerRun(updatedRun);
    onExit && onExit(updatedRun);
  };

  const handleSkip = () => {
    const positionUpdates = heroEntries.map((entry, idx) => {
      const boardPos = boardPositions.indexOf(idx);
      return {
        heroIndex: idx,
        position: boardPos >= 0 ? boardPos : null
      };
    });
    const updatedRun = updateHeroPositions(runState, positionUpdates);
    saveTowerRun(updatedRun);
    onSkip && onSkip(updatedRun);
  };

  const canConfirm = selectedRecruitId && (!teamFull || selectedSwapIndex != null) && (teamFull || selectedPlacement);

  const dndFor = (heroIdx, onDrop) => ({
    draggable: heroIdx != null,
    onDragStart: (e) => heroIdx != null && handleSlotDragStart(heroIdx, e),
    onDragEnd: () => setDraggedHeroIndex(null),
    onDragOver: (e) => { if (draggedHeroIndex != null) e.preventDefault(); },
    onDrop: (e) => { e.preventDefault(); onDrop(); },
  });

  return (
    <RunScreen
      mode="tower"
      title="Recruit a Champion"
      lead={`${teamFull ? 'Your team is full: choose a recruit and who to swap out.' : 'Choose 1 hero to add to your team.'} ${HOLD_HINT}`}
      onExit={onExit ? handleExit : null}
      exitLabel="Save & Exit"
    >
      <RunPanel>
        <HeroRow>
          {recruitOptions.map(hero => (
            <HeroPick key={hero.id} hero={hero} picked={selectedRecruitId === hero.id} onClick={() => setSelectedRecruitId(hero.id)} />
          ))}
        </HeroRow>
      </RunPanel>

      {teamFull ? (
        <RunPanel title="Swap Out">
          <HeroRow>
            {heroEntries.map((entry, idx) => (
              <HeroPick key={`${entry.heroId}-${idx}`} hero={getHeroById(entry.heroId)} augments={entry.augments} picked={selectedSwapIndex === idx} onClick={() => setSelectedSwapIndex(idx)} />
            ))}
          </HeroRow>
        </RunPanel>
      ) : null}

      <RunPanel title="Your Team">
        <PartyBoard
          cells={[0, 1, 2, 3, 4, 5, 6, 7, 8].map(displayIndex => {
            const towerPos = indexToTowerPosition(displayIndex, 'p1');
            const heroIdx = towerPos != null ? boardPositions[towerPos] : null;
            const entry = heroIdx !== null ? heroEntries[heroIdx] : null;
            const hero = entry ? getHeroById(entry.heroId) : null;
            const isEmpty = !hero;
            const selectedIsOnBoard = selectedHeroIndex !== null && boardPositions.includes(selectedHeroIndex);
            const isValidSwapTarget = selectedHeroIndex !== null && hero && !selectedIsOnBoard;
            const isValidEmptyTarget = selectedHeroIndex !== null && !hero && (canPlaceOnBoard || selectedIsOnBoard);
            const isValidDragTarget = draggedHeroIndex !== null && canDropHeroOnBoard(draggedHeroIndex, towerPos);
            return {
              hero,
              augments: entry?.augments,
              lit: !!((canPlaceOnBoard && selectedRecruitId && isEmpty) || isValidSwapTarget || isValidEmptyTarget || isValidDragTarget),
              picked: (selectedPlacement?.type === 'board' && selectedPlacement.index === towerPos) || (heroIdx !== null && selectedHeroIndex === heroIdx),
              onClick: () => towerPos != null && handleBoardSlotClick(towerPos, isEmpty),
              dnd: dndFor(heroIdx, () => towerPos != null && handleBoardDrop(towerPos)),
            };
          })}
          reserve={[0, 1].map(idx => {
            const heroIdx = reserveHeroes[idx];
            const entry = heroIdx !== undefined ? heroEntries[heroIdx] : null;
            const hero = entry ? getHeroById(entry.heroId) : null;
            const isEmpty = !hero;
            const isValidDragTarget = draggedHeroIndex !== null && canDropHeroOnReserve(draggedHeroIndex);
            return {
              hero,
              augments: entry?.augments,
              lit: !!((!teamFull && selectedRecruitId && isEmpty) || (selectedHeroIndex !== null && isEmpty) || isValidDragTarget),
              picked: (selectedPlacement?.type === 'reserve' && selectedPlacement.index === idx) || (heroIdx !== undefined && selectedHeroIndex === heroIdx),
              onClick: () => handleReserveSlotClick(idx, isEmpty),
              dnd: dndFor(heroIdx, () => handleReserveDrop(idx)),
            };
          })}
        />
        <div className="run-note">
          {teamFull
            ? 'Tap a hero, then a tile, to rearrange your team.'
            : (selectedRecruitId
              ? (canPlaceOnBoard ? 'Tap an empty tile to place your recruit.' : 'The board is full. Place your recruit in reserve.')
              : 'Choose a recruit, then a tile. Tap your own heroes to rearrange them.')}
        </div>
      </RunPanel>

      <RunActions>
        {onSkip ? <RunButton quiet onClick={handleSkip}>Skip Recruit</RunButton> : null}
        {onExit ? <RunButton quiet onClick={handleExit}>Save &amp; Exit</RunButton> : null}
        <RunButton onClick={handleConfirm} disabled={!canConfirm}>Confirm Recruit</RunButton>
      </RunActions>
    </RunScreen>
  );
}
