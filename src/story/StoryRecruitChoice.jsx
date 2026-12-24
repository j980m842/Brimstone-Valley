// src/story/StoryRecruitChoice.jsx
// Post-battle recruit reward screen for Relic Hunt.

import React, { useEffect, useMemo, useState } from 'react';
import { HEROES } from '../heroes.js';
import {
  generateRecruitChoices,
  normalizeStoryPartySelections,
  setStoryPartySelections,
  STORY_MAIN_MAX,
  STORY_PARTY_MAX,
  STORY_RESERVE_MAX
} from './storyState.js';
import { getStoryArc } from './storyData.js';
import { RunScreen, RunPanel, RunActions, RunButton, HeroRow, HeroPick, PartyBoard, HOLD_HINT } from '../components/RunParts.jsx';

const DISPLAY_TO_BOARD = [0, 3, 6, 1, 4, 7, 2, 5, 8];

const displayIndexToBoardIndex = (displayIndex) => (
  typeof DISPLAY_TO_BOARD[displayIndex] === 'number' ? DISPLAY_TO_BOARD[displayIndex] : displayIndex
);

function buildInitialLayout(heroSelections) {
  const boardPositions = Array(9).fill(null);
  const reserveHeroes = Array(STORY_RESERVE_MAX).fill(null);
  const normalizedSelections = normalizeStoryPartySelections(heroSelections);

  normalizedSelections.forEach(entry => {
    if (Number.isInteger(entry?.position) && entry.position >= 0 && entry.position <= 8) {
      boardPositions[entry.position] = entry.heroId;
      return;
    }

    const openReserveIndex = reserveHeroes.findIndex(id => !id);
    if (openReserveIndex >= 0) reserveHeroes[openReserveIndex] = entry.heroId;
  });

  return {
    boardPositions,
    reserveHeroes
  };
}

export default function StoryRecruitChoice({ runState, onConfirm, onSkip, onExit }) {
  const [choices, setChoices] = useState([]);
  const [selectedRecruitId, setSelectedRecruitId] = useState(null);
  const [selectedHeroId, setSelectedHeroId] = useState(null);
  const [boardPositions, setBoardPositions] = useState(Array(9).fill(null));
  const [reserveHeroes, setReserveHeroes] = useState([null, null]);
  const [draggedHeroId, setDraggedHeroId] = useState(null);

  useEffect(() => {
    if (!runState) return;
    setChoices(generateRecruitChoices(runState, 3));
  }, [runState]);

  useEffect(() => {
    const { boardPositions: nextBoard, reserveHeroes: nextReserve } = buildInitialLayout(runState?.selectedHeroes || []);
    setBoardPositions(nextBoard);
    setReserveHeroes(nextReserve);
    setSelectedHeroId(null);
  }, [runState]);

  const currentHeroes = useMemo(
    () => (runState?.selectedHeroes || []).map(entry => ({ ...entry })),
    [runState]
  );
  const currentHeroIds = useMemo(() => currentHeroes.map(entry => entry.heroId), [currentHeroes]);
  const teamFull = currentHeroes.length >= STORY_PARTY_MAX;
  // The kingdom's own heroes carry the story, so a recruit can't replace them.
  const bannerIds = getStoryArc(runState?.kingdomId)?.bannerHeroes || [];
  const keptIds = currentHeroIds.filter(id => bannerIds.includes(id));

  const selectedRoster = useMemo(() => {
    const entries = [...currentHeroes];
    if (selectedRecruitId && !entries.some(entry => entry.heroId === selectedRecruitId)) {
      entries.push({ heroId: selectedRecruitId, position: null, augments: [] });
    }
    return entries;
  }, [currentHeroes, selectedRecruitId]);

  const rosterIds = selectedRoster.map(entry => entry.heroId);

  const sanitizeLayoutForCurrentHeroes = (board, reserve) => {
    const nextBoard = board.map(heroId => (heroId && currentHeroIds.includes(heroId) ? heroId : null));
    const nextReserve = Array.from({ length: STORY_RESERVE_MAX }, (_, index) => {
      const heroId = reserve[index] || null;
      return heroId && currentHeroIds.includes(heroId) ? heroId : null;
    });
    const placedHeroIds = new Set([...nextBoard.filter(Boolean), ...nextReserve.filter(Boolean)]);
    let boardCount = nextBoard.filter(Boolean).length;

    currentHeroIds.forEach(heroId => {
      if (placedHeroIds.has(heroId)) return;
      const emptyReserveIndex = nextReserve.findIndex(id => !id);
      if (emptyReserveIndex >= 0) {
        nextReserve[emptyReserveIndex] = heroId;
        placedHeroIds.add(heroId);
        return;
      }

      if (boardCount >= STORY_MAIN_MAX) return;
      const emptyBoardIndex = nextBoard.findIndex(id => !id);
      if (emptyBoardIndex >= 0) {
        nextBoard[emptyBoardIndex] = heroId;
        placedHeroIds.add(heroId);
        boardCount += 1;
      }
    });

    return { nextBoard, nextReserve };
  };

  const handleRecruitPick = (heroId) => {
    const { nextBoard, nextReserve } = sanitizeLayoutForCurrentHeroes(boardPositions, reserveHeroes);
    setBoardPositions(nextBoard);
    setReserveHeroes(nextReserve);
    setSelectedRecruitId(heroId);
    setSelectedHeroId(heroId);
  };

  const getHero = (id) => HEROES.find(hero => hero.id === id);

  const moveHeroToBoard = (heroId, slotIndex) => {
    if (!heroId || slotIndex == null) return;

    const nextBoard = [...boardPositions];
    const nextReserve = Array.from({ length: STORY_RESERVE_MAX }, (_, index) => reserveHeroes[index] || null);
    const sourceBoardIndex = nextBoard.findIndex(id => id === heroId);
    const sourceReserveIndex = nextReserve.findIndex(id => id === heroId);
    const targetHeroId = nextBoard[slotIndex];
    const heroIsPlaced = sourceBoardIndex >= 0 || sourceReserveIndex >= 0;
    const boardCount = nextBoard.filter(Boolean).length;
    const boardCountExcludingHero = boardCount - (sourceBoardIndex >= 0 ? 1 : 0);

    if (targetHeroId === heroId) return;
    if (!heroIsPlaced && teamFull && !targetHeroId) return;
    if (!heroIsPlaced && teamFull && keptIds.includes(targetHeroId)) return;
    if (!targetHeroId && boardCountExcludingHero >= STORY_MAIN_MAX) return;

    if (sourceBoardIndex >= 0) nextBoard[sourceBoardIndex] = null;
    if (sourceReserveIndex >= 0) nextReserve[sourceReserveIndex] = null;

    if (targetHeroId && targetHeroId !== heroId) {
      if (!heroIsPlaced && teamFull) {
        // Full parties can only place an unplaced hero by replacing an existing one.
      } else if (sourceBoardIndex >= 0) {
        nextBoard[sourceBoardIndex] = targetHeroId;
      } else if (sourceReserveIndex >= 0) {
        nextReserve[sourceReserveIndex] = targetHeroId;
      } else {
        const emptyReserveIndex = nextReserve.findIndex(id => !id);
        if (emptyReserveIndex >= 0) {
          nextReserve[emptyReserveIndex] = targetHeroId;
        } else {
          const emptyBoardIndex = nextBoard.findIndex((id, index) => !id && index !== slotIndex);
          if (emptyBoardIndex >= 0) {
            nextBoard[emptyBoardIndex] = targetHeroId;
          } else {
            return;
          }
        }
      }
    }

    nextBoard[slotIndex] = heroId;
    setBoardPositions(nextBoard);
    setReserveHeroes(nextReserve);
    setSelectedHeroId(null);
  };

  const moveHeroToReserve = (heroId, reserveIndex) => {
    if (!heroId || reserveIndex == null) return;

    const nextBoard = [...boardPositions];
    const nextReserve = Array.from({ length: STORY_RESERVE_MAX }, (_, index) => reserveHeroes[index] || null);
    const sourceBoardIndex = nextBoard.findIndex(id => id === heroId);
    const sourceReserveIndex = nextReserve.findIndex(id => id === heroId);
    const targetHeroId = nextReserve[reserveIndex] || null;
    const heroIsPlaced = sourceBoardIndex >= 0 || sourceReserveIndex >= 0;

    if (targetHeroId === heroId) return;
    if (!heroIsPlaced && teamFull && !targetHeroId) return;
    if (!heroIsPlaced && teamFull && keptIds.includes(targetHeroId)) return;

    if (sourceBoardIndex >= 0) nextBoard[sourceBoardIndex] = null;
    if (sourceReserveIndex >= 0) nextReserve[sourceReserveIndex] = null;

    if (targetHeroId && targetHeroId !== heroId) {
      if (!heroIsPlaced && teamFull) {
        // Full parties can only place an unplaced hero by replacing an existing one.
      } else if (sourceBoardIndex >= 0) {
        nextBoard[sourceBoardIndex] = targetHeroId;
      } else if (sourceReserveIndex >= 0) {
        nextReserve[sourceReserveIndex] = targetHeroId;
      } else {
        const emptyBoardIndex = nextBoard.findIndex(id => !id);
        if (emptyBoardIndex >= 0) {
          nextBoard[emptyBoardIndex] = targetHeroId;
        } else {
          return;
        }
      }
    }

    nextReserve[reserveIndex] = heroId;
    setBoardPositions(nextBoard);
    setReserveHeroes(nextReserve);
    setSelectedHeroId(null);
  };

  const handleDragStart = (heroId, event) => {
    if (!heroId) return;
    setDraggedHeroId(heroId);
    if (event?.dataTransfer) {
      event.dataTransfer.setData('text/plain', heroId);
      event.dataTransfer.effectAllowed = 'move';
    }
  };

  const getDraggedHeroId = (event) => draggedHeroId || event?.dataTransfer?.getData('text/plain') || null;

  const handleBoardDrop = (slotIndex, event) => {
    const heroId = getDraggedHeroId(event);
    if (!heroId) return;
    moveHeroToBoard(heroId, slotIndex);
    setDraggedHeroId(null);
  };

  const handleReserveDrop = (reserveIndex, event) => {
    const heroId = getDraggedHeroId(event);
    if (!heroId) return;
    moveHeroToReserve(heroId, reserveIndex);
    setDraggedHeroId(null);
  };

  const handleSlotClick = (slotIndex) => {
    if (!selectedHeroId) return;
    moveHeroToBoard(selectedHeroId, slotIndex);
  };

  const handleReserveClick = (slotIndex) => {
    if (!selectedHeroId) return;
    moveHeroToReserve(selectedHeroId, slotIndex);
  };

  const handleConfirm = () => {
    if (!selectedRecruitId) return;

    const finalHeroIds = [...boardPositions.filter(Boolean), ...reserveHeroes.filter(Boolean)];
    const uniqueHeroIds = Array.from(new Set(finalHeroIds));
    const currentAugments = new Map(currentHeroes.map(entry => [entry.heroId, entry.augments || []]));
    const updatedSelections = uniqueHeroIds.map(heroId => {
      const boardIndex = boardPositions.findIndex(id => id === heroId);
      return {
        heroId,
        position: boardIndex >= 0 ? boardIndex : null,
        augments: currentAugments.get(heroId) || []
      };
    });

    const updated = setStoryPartySelections(runState, updatedSelections);
    onConfirm && onConfirm(updated);
  };

  const handleSkip = () => {
    const finalHeroIds = [...boardPositions.filter(Boolean), ...reserveHeroes.filter(Boolean)];
    const uniqueHeroIds = Array.from(new Set(finalHeroIds));
    const currentAugments = new Map(currentHeroes.map(entry => [entry.heroId, entry.augments || []]));
    const updatedSelections = uniqueHeroIds.map(heroId => {
      const boardIndex = boardPositions.findIndex(id => id === heroId);
      return {
        heroId,
        position: boardIndex >= 0 ? boardIndex : null,
        augments: currentAugments.get(heroId) || []
      };
    });

    const updated = setStoryPartySelections(runState, updatedSelections);
    onSkip && onSkip(updated);
  };

  const currentCount = Array.isArray(runState?.selectedHeroes) ? runState.selectedHeroes.length : 0;
  const boardCount = boardPositions.filter(Boolean).length;
  const reserveCount = reserveHeroes.filter(Boolean).length;
  const placedCount = boardPositions.filter(Boolean).length + reserveHeroes.filter(Boolean).length;
  const placedIds = new Set([...boardPositions.filter(Boolean), ...reserveHeroes.filter(Boolean)]);
  const recruitPlaced = Boolean(selectedRecruitId) && placedIds.has(selectedRecruitId);
  const expectedPlacedCount = teamFull ? STORY_PARTY_MAX : Math.min(currentCount + 1, STORY_PARTY_MAX);
  const canConfirm = Boolean(selectedRecruitId)
    && recruitPlaced
    && boardCount <= STORY_MAIN_MAX
    && reserveCount <= STORY_RESERVE_MAX
    && placedCount === expectedPlacedCount;

  const augmentsOf = (heroId) => currentHeroes.find(entry => entry.heroId === heroId)?.augments;
  const dndFor = (heroId, onDrop) => ({
    draggable: Boolean(heroId),
    onDragStart: (event) => heroId && handleDragStart(heroId, event),
    onDragEnd: () => setDraggedHeroId(null),
    onDragOver: (event) => { if (draggedHeroId || event.dataTransfer?.types?.includes('text/plain')) event.preventDefault(); },
    onDrop: (event) => { event.preventDefault(); if (onDrop) onDrop(event); },
  });
  const cellFor = (heroId, onClick, onDrop) => ({
    hero: heroId ? getHero(heroId) : null,
    augments: augmentsOf(heroId),
    picked: Boolean(heroId) && selectedHeroId === heroId,
    lit: Boolean(selectedHeroId) && !heroId,
    // With nobody chosen yet, tapping a placed hero picks them up.
    onClick: () => (selectedHeroId || !heroId ? onClick() : setSelectedHeroId(heroId)),
    dnd: dndFor(heroId, onDrop),
  });

  return (
    <RunScreen
      mode="hunt"
      title="Reinforcements Arrive"
      lead={`${teamFull ? `Your party is full. Choose a recruit, then tap who they replace.${keptIds.length ? ` ${keptIds.map(id => getHero(id)?.name).join(' and ')} must stay.` : ''}` : 'Choose one hero to join your expedition.'} ${HOLD_HINT}`}
      onExit={onExit}
      exitLabel="Save & Exit"
    >
      <RunPanel>
        <HeroRow>
          {choices.map(hero => (
            <HeroPick
              key={hero.id}
              hero={hero}
              picked={selectedRecruitId === hero.id}
              onClick={() => handleRecruitPick(hero.id)}
              dnd={{ draggable: true, onDragStart: (event) => { handleRecruitPick(hero.id); handleDragStart(hero.id, event); }, onDragEnd: () => setDraggedHeroId(null) }}
            />
          ))}
        </HeroRow>
      </RunPanel>

      <RunPanel title="Your Party">
        {rosterIds.some(id => !placedIds.has(id)) ? (
          <>
            <div className="run-note">{teamFull && recruitPlaced ? 'Leaving your party' : 'Waiting for a tile'}</div>
            <HeroRow>
              {selectedRoster.filter(entry => !placedIds.has(entry.heroId)).map(entry => (
                <HeroPick
                  key={entry.heroId}
                  hero={getHero(entry.heroId)}
                  augments={entry.augments}
                  picked={selectedHeroId === entry.heroId}
                  tag={entry.heroId === selectedRecruitId ? 'Recruit' : null}
                  onClick={() => setSelectedHeroId(entry.heroId)}
                  dnd={dndFor(entry.heroId, null)}
                />
              ))}
            </HeroRow>
          </>
        ) : null}
        <PartyBoard
          cells={[0, 1, 2, 3, 4, 5, 6, 7, 8].map(displayIndex => {
            const boardIndex = displayIndexToBoardIndex(displayIndex);
            return cellFor(boardPositions[boardIndex], () => handleSlotClick(boardIndex), (event) => handleBoardDrop(boardIndex, event));
          })}
          reserve={[0, 1].map(i => cellFor(reserveHeroes[i] || null, () => handleReserveClick(i), (event) => handleReserveDrop(i, event)))}
        />
        <div className="run-note">Tap a hero, then a tile. Up to {STORY_MAIN_MAX} on the board and {STORY_RESERVE_MAX} in reserve.</div>
      </RunPanel>

      <RunActions>
        <RunButton quiet onClick={onExit}>Save &amp; Exit</RunButton>
        {teamFull && onSkip ? <RunButton quiet onClick={handleSkip}>Keep Team</RunButton> : null}
        <RunButton onClick={handleConfirm} disabled={!canConfirm}>Recruit Hero</RunButton>
      </RunActions>
    </RunScreen>
  );
}
