// src/story/StoryTeamSelect.jsx
// Party selection for Relic Hunt story mode.

import React, { useMemo, useState, useEffect } from 'react';
import { HEROES } from '../heroes.js';
import { startingOffer } from '../unlocks/heroOffers.js';
import { RunScreen, RunPanel, RunActions, RunButton, RunConfirm, HeroRow, HeroPick, PartyBoard, HOLD_HINT } from '../components/RunParts.jsx';

const DISPLAY_TO_BOARD = [0, 3, 6, 1, 4, 7, 2, 5, 8];

const displayIndexToBoardIndex = (displayIndex) => (
  typeof DISPLAY_TO_BOARD[displayIndex] === 'number' ? DISPLAY_TO_BOARD[displayIndex] : displayIndex
);

export default function StoryTeamSelect({ arc, showOverwriteWarning = false, onConfirm, onBack }) {
  const bannerHeroes = arc?.bannerHeroes || [];
  const bannerPositions = arc?.bannerPositions || [];
  const maxMercs = 1;
  const [selectedIds, setSelectedIds] = useState([...bannerHeroes]);
  const [boardPositions, setBoardPositions] = useState(Array(9).fill(null));
  const [reserveHeroes, setReserveHeroes] = useState([]);
  const [selectedHeroId, setSelectedHeroId] = useState(null);
  const [confirmOverwriteOpen, setConfirmOverwriteOpen] = useState(false);

  useEffect(() => {
    setSelectedIds([...bannerHeroes]);
    setBoardPositions(Array(9).fill(null));
    setReserveHeroes([]);
    setSelectedHeroId(null);
    setConfirmOverwriteOpen(false);
  }, [arc?.id]);

  useEffect(() => {
    if (!bannerHeroes.length) return;
    setBoardPositions(prev => {
      const next = [...prev];
      bannerHeroes.forEach((heroId, idx) => {
        const pos = typeof bannerPositions[idx] === 'number' ? bannerPositions[idx] : null;
        if (pos != null && next[pos] == null) next[pos] = heroId;
      });
      return next;
    });
  }, [bannerHeroes, bannerPositions]);

  // Your unlocked heroes. The same ones stay on offer until the hunt begins.
  const heroOptions = useMemo(() => startingOffer(`hunt-${arc?.id}`, 10, bannerHeroes), [arc?.id]);

  const toggleSelect = (heroId) => {
    if (bannerHeroes.includes(heroId)) return;
    setSelectedIds(prev => {
      if (prev.includes(heroId)) {
        setBoardPositions(current => current.map(id => (id === heroId ? null : id)));
        setReserveHeroes(current => current.filter(id => id !== heroId));
        if (selectedHeroId === heroId) setSelectedHeroId(null);
        return prev.filter(id => id !== heroId);
      }
      if (prev.length - bannerHeroes.length >= maxMercs) return prev;
      return [...prev, heroId];
    });
  };

  const handleSlotClick = (slotIndex) => {
    if (!selectedHeroId) return;
    const nextBoard = [...boardPositions];
    const nextReserve = [reserveHeroes[0] || null, reserveHeroes[1] || null];
    const sourceBoardIndex = nextBoard.findIndex(id => id === selectedHeroId);
    const sourceReserveIndex = nextReserve.findIndex(id => id === selectedHeroId);
    const destinationHeroId = nextBoard[slotIndex];

    if (destinationHeroId === selectedHeroId) return;

    if (sourceBoardIndex >= 0) nextBoard[sourceBoardIndex] = null;
    if (sourceReserveIndex >= 0) nextReserve[sourceReserveIndex] = null;

    nextBoard[slotIndex] = selectedHeroId;

    if (destinationHeroId) {
      if (sourceBoardIndex >= 0) {
        nextBoard[sourceBoardIndex] = destinationHeroId;
      } else if (sourceReserveIndex >= 0) {
        nextReserve[sourceReserveIndex] = destinationHeroId;
      } else {
        const emptyReserve = nextReserve.findIndex(id => !id);
        if (emptyReserve >= 0) {
          nextReserve[emptyReserve] = destinationHeroId;
        } else {
          // No legal swap destination available; keep board unchanged.
          nextBoard[slotIndex] = destinationHeroId;
          return;
        }
      }
    }

    setBoardPositions(nextBoard);
    setReserveHeroes(nextReserve);
  };

  const handleReserveClick = (slotIndex) => {
    if (!selectedHeroId) return;
    const nextBoard = [...boardPositions];
    const nextReserve = [reserveHeroes[0] || null, reserveHeroes[1] || null];
    const sourceBoardIndex = nextBoard.findIndex(id => id === selectedHeroId);
    const sourceReserveIndex = nextReserve.findIndex(id => id === selectedHeroId);
    const destinationHeroId = nextReserve[slotIndex] || null;

    if (destinationHeroId === selectedHeroId) return;

    if (sourceBoardIndex >= 0) nextBoard[sourceBoardIndex] = null;
    if (sourceReserveIndex >= 0) nextReserve[sourceReserveIndex] = null;

    nextReserve[slotIndex] = selectedHeroId;

    if (destinationHeroId) {
      if (sourceBoardIndex >= 0) {
        nextBoard[sourceBoardIndex] = destinationHeroId;
      } else if (sourceReserveIndex >= 0) {
        nextReserve[sourceReserveIndex] = destinationHeroId;
      } else {
        const emptyBoard = nextBoard.findIndex(id => !id);
        if (emptyBoard >= 0) {
          nextBoard[emptyBoard] = destinationHeroId;
        } else {
          nextReserve[slotIndex] = destinationHeroId;
          return;
        }
      }
    }

    setBoardPositions(nextBoard);
    setReserveHeroes(nextReserve);
  };

  const totalRequired = bannerHeroes.length + maxMercs;
  const selectedComplete = selectedIds.length === totalRequired;
  const boardCount = boardPositions.filter(Boolean).length;
  const canConfirm = selectedComplete && boardCount >= bannerHeroes.length;

  const confirmSelection = () => {
    if (!canConfirm) return;
    if (showOverwriteWarning) {
      setConfirmOverwriteOpen(true);
      return;
    }

    const heroSelections = selectedIds.map(heroId => {
      const boardPos = boardPositions.findIndex(id => id === heroId);
      const position = boardPos >= 0 ? boardPos : null;
      return { heroId, position, augments: [] };
    });
    onConfirm && onConfirm(heroSelections);
  };

  const finalizeSelection = () => {
    const heroSelections = selectedIds.map(heroId => {
      const boardPos = boardPositions.findIndex(id => id === heroId);
      const position = boardPos >= 0 ? boardPos : null;
      return { heroId, position, augments: [] };
    });
    setConfirmOverwriteOpen(false);
    onConfirm && onConfirm(heroSelections);
  };

  const getHero = (id) => HEROES.find(h => h.id === id);

  const cellFor = (heroId, onPlace) => ({
    hero: heroId ? getHero(heroId) : null,
    picked: Boolean(heroId) && selectedHeroId === heroId,
    lit: Boolean(selectedHeroId) && !heroId,
    onClick: () => {
      // With nobody chosen yet, tapping a placed hero picks them up; tapping
      // the chosen hero again puts them back down.
      if (!selectedHeroId) { if (heroId) setSelectedHeroId(heroId); return; }
      if (selectedHeroId !== heroId) onPlace();
      setSelectedHeroId(null);
    },
  });
  const waiting = selectedIds.filter(id => !boardPositions.includes(id) && !reserveHeroes.includes(id));

  return (
    <RunScreen mode="hunt" title="Assemble Your Expedition" lead={`Choose ${maxMercs} mercenary to join your banner heroes. ${HOLD_HINT}`} onExit={onBack}>
      <RunPanel title="Mercenaries">
        <HeroRow>
          {heroOptions.map(hero => {
            const selected = selectedIds.includes(hero.id);
            return <HeroPick key={hero.id} hero={hero} picked={selected} dim={!selected && selectedIds.length >= totalRequired} onClick={() => toggleSelect(hero.id)} />;
          })}
        </HeroRow>
      </RunPanel>

      <RunPanel title="Your Party">
        {waiting.length ? (
          <>
            <div className="run-note">Waiting for a tile</div>
            <HeroRow>
              {waiting.map(heroId => <HeroPick key={heroId} hero={getHero(heroId)} picked={selectedHeroId === heroId} onClick={() => setSelectedHeroId(selectedHeroId === heroId ? null : heroId)} />)}
            </HeroRow>
          </>
        ) : null}
        <PartyBoard
          cells={[0, 1, 2, 3, 4, 5, 6, 7, 8].map(displayIndex => {
            const boardIndex = displayIndexToBoardIndex(displayIndex);
            return cellFor(boardPositions[boardIndex], () => handleSlotClick(boardIndex));
          })}
          reserve={[0, 1].map(i => cellFor(reserveHeroes[i] || null, () => handleReserveClick(i)))}
        />
        <div className="run-note">Tap a hero, then a tile. At least {bannerHeroes.length} heroes must be on the board.</div>
      </RunPanel>

      <RunActions>
        <RunButton quiet onClick={onBack}>Back</RunButton>
        <RunButton onClick={confirmSelection} disabled={!canConfirm}>Begin Hunt</RunButton>
      </RunActions>

      {confirmOverwriteOpen ? (
        <RunConfirm
          title="Start Over?"
          text="Starting this hunt will erase your current Relic Hunt progress and replace it with this new expedition."
          yes="Continue"
          no="Go Back"
          onYes={finalizeSelection}
          onNo={() => setConfirmOverwriteOpen(false)}
        />
      ) : null}
    </RunScreen>
  );
}
