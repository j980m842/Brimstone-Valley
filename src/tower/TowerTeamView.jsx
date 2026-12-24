// src/tower/TowerTeamView.jsx
// View current team with augments and board positioning

import React, { useState, useEffect } from 'react';
import { HEROES } from '../heroes.js';
import { getAugmentCap, updateHeroPositions, saveTowerRun, removeAugmentFromHero } from './towerState.js';
import { indexToTowerPosition } from '../targeting.js';
import { openRunBattle } from '../offline/runBattle.js';
import { RunScreen, RunPanel, RunActions, RunButton, RunStats, HeroRow, HeroPick, PartyBoard, AugmentList, HOLD_HINT } from '../components/RunParts.jsx';

const ROW_LABELS = ['Back Row', 'Middle Row', 'Front Row'];

function getPositionLabel(position) {
  if (position === null || position === undefined) return 'Reserve';
  const row = Math.floor(position / 3);
  const col = position % 3;
  const colNames = ['Left', 'Center', 'Right'];
  return `${ROW_LABELS[row]} ${colNames[col]}`;
}

export default function TowerTeamView({ runState, onBack, onSave }) {
  const heroEntries = runState.selectedHeroes || [];
  
  // Build board state from hero positions
  const [boardPositions, setBoardPositions] = useState(Array(9).fill(null));
  const [reserveHeroes, setReserveHeroes] = useState([]);
  const [selectedHeroIndex, setSelectedHeroIndex] = useState(null);
  const [hasChanges, setHasChanges] = useState(false);
  const [, setRefreshNonce] = useState(0);

  // Initialize from runState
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

  const totalAugments = heroEntries.reduce(
    (sum, entry) => sum + (entry?.augments?.length || 0), 
    0
  );

  const mainCount = boardPositions.filter(idx => idx !== null).length;
  const canPlaceOnBoard = mainCount < 5;

  const getHeroById = (id) => HEROES.find(h => h.id === id);

  const handleHeroClick = (heroIndex) => {
    if (selectedHeroIndex === heroIndex) {
      setSelectedHeroIndex(null);
    } else {
      setSelectedHeroIndex(heroIndex);
    }
  };

  const handleBoardSlotClick = (position) => {
    if (selectedHeroIndex === null) {
      // Pick up hero from this slot
      const heroIdx = boardPositions[position];
      if (heroIdx !== null) {
        setSelectedHeroIndex(heroIdx);
      }
      return;
    }

    // Prevent placing a reserve hero onto a full main board unless swapping
    const selectedIsOnBoard = boardPositions.includes(selectedHeroIndex);
    if (!selectedIsOnBoard && !canPlaceOnBoard) {
      const targetHasHero = boardPositions[position] !== null;
      if (!targetHasHero) return;
    }
    
    // Place selected hero here
    const currentHeroIdx = boardPositions[position];
    
    setBoardPositions(prev => {
      const newBoard = [...prev];
      // Remove selected hero from old position
      const oldPos = newBoard.indexOf(selectedHeroIndex);
      if (oldPos >= 0) newBoard[oldPos] = null;
      // Swap if there's a hero in target slot
      if (currentHeroIdx !== null) {
        if (oldPos >= 0) {
          newBoard[oldPos] = currentHeroIdx;
        } else {
          // Was in reserve, put displaced hero in reserve
          setReserveHeroes(prev => [...prev.filter(i => i !== selectedHeroIndex), currentHeroIdx]);
        }
      }
      newBoard[position] = selectedHeroIndex;
      return newBoard;
    });
    
    // Remove from reserve if was there
    setReserveHeroes(prev => prev.filter(i => i !== selectedHeroIndex));
    setSelectedHeroIndex(null);
    setHasChanges(true);
  };

  const handleReserveClick = (reserveIdx) => {
    if (selectedHeroIndex === null) {
      // Pick up hero from reserve
      const heroIdx = reserveHeroes[reserveIdx];
      if (heroIdx !== undefined) {
        setSelectedHeroIndex(heroIdx);
      }
      return;
    }

    const reserveHeroIdx = reserveHeroes[reserveIdx];
    const oldPos = boardPositions.indexOf(selectedHeroIndex);
    const selectedWasOnBoard = oldPos >= 0;

    // Swap with reserve hero if slot occupied
    if (reserveHeroIdx !== undefined && selectedWasOnBoard) {
      setBoardPositions(prev => {
        const newBoard = [...prev];
        const oldPos = newBoard.indexOf(selectedHeroIndex);
        if (oldPos >= 0) newBoard[oldPos] = reserveHeroIdx;
        return newBoard;
      });

      setReserveHeroes(prev => {
        const newReserve = [...prev];
        const selectedIdx = newReserve.indexOf(selectedHeroIndex);
        if (selectedIdx >= 0) newReserve[selectedIdx] = reserveHeroIdx;
        newReserve[reserveIdx] = selectedHeroIndex;
        return newReserve;
      });
    } else {
      // Put selected hero in reserve (or move within reserve)
      if (selectedWasOnBoard) {
        setBoardPositions(prev => {
          const newBoard = [...prev];
          const oldPosInBoard = newBoard.indexOf(selectedHeroIndex);
          if (oldPosInBoard >= 0) newBoard[oldPosInBoard] = null;
          return newBoard;
        });
      }

      setReserveHeroes(prev => {
        const newReserve = [prev[0], prev[1]];
        const oldReserveIdx = newReserve.indexOf(selectedHeroIndex);
        const targetHeroIdx = newReserve[reserveIdx];

        if (targetHeroIdx !== undefined && targetHeroIdx !== selectedHeroIndex && oldReserveIdx >= 0) {
          newReserve[oldReserveIdx] = targetHeroIdx;
          newReserve[reserveIdx] = selectedHeroIndex;
        } else {
          if (oldReserveIdx >= 0) newReserve[oldReserveIdx] = undefined;
          newReserve[reserveIdx] = selectedHeroIndex;
        }

        const seenReserve = new Set();
        for (let i = 0; i < newReserve.length; i += 1) {
          const idx = newReserve[i];
          if (idx === undefined || idx === null) continue;
          if (seenReserve.has(idx)) {
            newReserve[i] = undefined;
          } else {
            seenReserve.add(idx);
          }
        }

        return newReserve;
      });
    }
    
    setSelectedHeroIndex(null);
    setHasChanges(true);
  };

  const handleSavePositions = () => {
    // Build position updates
    const positionUpdates = heroEntries.map((entry, idx) => {
      const boardPos = boardPositions.indexOf(idx);
      return {
        heroIndex: idx,
        position: boardPos >= 0 ? boardPos : null
      };
    });
    
    const updatedRun = updateHeroPositions(runState, positionUpdates);
    saveTowerRun(updatedRun);
    setHasChanges(false);
    if (onSave) onSave(updatedRun);
  };

  const handleRemoveAugment = (heroIndex, augmentIndex) => {
    try {
      const updatedRun = removeAugmentFromHero(runState, heroIndex, augmentIndex);
      setRefreshNonce(v => v + 1);
      if (onSave) onSave(updatedRun);
    } catch (e) {
      console.error('Failed to remove augment:', e);
    }
  };

  const midBattle = !!openRunBattle('tower', `${runState.startedAt}:${runState.currentLevel}`)?.state;

  return (
    <RunScreen mode="tower" title="Your Champions" lead={HOLD_HINT} onExit={onBack}>
      <RunPanel title="Starting Positions">
        <RunStats stats={[[runState.currentLevel, 'Level'], [heroEntries.length, 'Heroes'], [totalAugments, 'Augments']]} />
        <PartyBoard
          cells={[0, 1, 2, 3, 4, 5, 6, 7, 8].map(displayIndex => {
            const towerPos = indexToTowerPosition(displayIndex, 'p1');
            const heroIdx = towerPos != null ? boardPositions[towerPos] : null;
            const entry = heroIdx !== null ? heroEntries[heroIdx] : null;
            const hero = entry ? getHeroById(entry.heroId) : null;
            const selectedIsOnBoard = selectedHeroIndex !== null && boardPositions.includes(selectedHeroIndex);
            const isValidSwapTarget = selectedHeroIndex !== null && hero && !selectedIsOnBoard;
            const isValidEmptyTarget = selectedHeroIndex !== null && !hero && (canPlaceOnBoard || selectedIsOnBoard);
            return {
              hero,
              augments: entry?.augments,
              lit: !!(isValidSwapTarget || isValidEmptyTarget),
              picked: heroIdx !== null && selectedHeroIndex === heroIdx,
              onClick: () => towerPos != null && handleBoardSlotClick(towerPos),
            };
          })}
          reserve={[0, 1].map(idx => {
            const heroIdx = reserveHeroes[idx];
            const entry = heroIdx !== undefined ? heroEntries[heroIdx] : null;
            const hero = entry ? getHeroById(entry.heroId) : null;
            return {
              hero,
              augments: entry?.augments,
              lit: selectedHeroIndex !== null && !hero,
              picked: heroIdx !== undefined && selectedHeroIndex === heroIdx,
              onClick: () => handleReserveClick(idx),
            };
          })}
        />
        <div className="run-note">
          {selectedHeroIndex !== null
            ? (canPlaceOnBoard || boardPositions.includes(selectedHeroIndex)
              ? `Tap a tile to place ${getHeroById(heroEntries[selectedHeroIndex]?.heroId)?.name}.`
              : 'The board is full. Swap with a hero on it, or move one to reserve first.')
            : 'Tap a hero, then a tile, to move them.'}
        </div>
        {midBattle ? <div className="run-note">Your current battle carries on as it was. Changes count from the next one.</div> : null}
        {hasChanges ? <RunButton onClick={handleSavePositions}>Save Positions</RunButton> : null}
      </RunPanel>

      <RunPanel title="Augments">
        {heroEntries.map((entry, idx) => {
          const hero = getHeroById(entry.heroId);
          if (!hero) return null;
          const augments = entry.augments || [];
          const position = boardPositions.indexOf(idx);
          return (
            <div key={idx} className="run-carry">
              <HeroRow>
                <HeroPick hero={hero} augments={augments} picked={selectedHeroIndex === idx} onClick={() => handleHeroClick(idx)} />
              </HeroRow>
              <div className="run-carry-info">
                <div className="run-carry-head"><span>{getPositionLabel(position >= 0 ? position : null)}</span><span>{augments.length}/{getAugmentCap(runState)}</span></div>
                <AugmentList augments={augments} onRemove={(augIdx) => handleRemoveAugment(idx, augIdx)} empty="No augments yet" />
              </div>
            </div>
          );
        })}
      </RunPanel>

      <RunActions><RunButton quiet onClick={onBack}>Back</RunButton></RunActions>
    </RunScreen>
  );
}
