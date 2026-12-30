import React, { useState, useMemo, useEffect, useRef, useLayoutEffect, useCallback } from 'react';
import ChallengeTimer from './challenge/ChallengeTimer.jsx';
import { duelTimerFor } from './challenge/DuelTimer.jsx';
import { challengeSeconds } from '../shared/challenge.js';
import { computerById } from './ai/computers.js';
import { DndProvider, useDrag, useDrop } from 'react-dnd';
import { HTML5Backend } from 'react-dnd-html5-backend';
import { HEROES } from './heroes.js';
import { indexToRow } from './targeting';
import { getAI } from './ai';
import getAssetPath from './utils/assetPath';
import { getSpellById } from './spells.js';
import { getEffectByName } from './effects.js';
import { usePhonePortrait, portraitTileOrder } from './phoneLayout.js';
import { useFitTileSize } from './useFitTileSize.js';
import { HeroCardOverlay, useLongPress } from './HeroCardOverlay.jsx';
import OptionsModal, { GearIcon } from './OptionsModal.jsx';
import { registerBugContext } from './bugReport/bugReport.js';
import GuidePanel from './trial/GuidePanel.jsx';
import { marksFor } from './trial/boardMarks.js';
import { draftActions, teamSize } from '../shared/maps.js';
import MapBadge, { omenClass } from './maps/MapBadge.jsx';
import { useGameRelay } from './online/gameRelay.js';
import { PriorityArrow } from './BattlePhase.jsx';
import { DRAFT_INTRO, DRAFT_PICK_PROMPT, DRAFT_WAIT_PROMPT, CARD_STEPS, PLACE_STEPS, PLACE_PROMPT, PLACE_PROMPT_NO_HERO, DRAFT_AFTER, fill } from './trial/trialScript.js';
import { iceDraftScript } from './trial/iceScript.js';
import { unlockedHeroes, watchUnlocks } from './unlocks/heroUnlocksClient.js';

/* --- SVG Icons --- */
function HeartIcon() {
  return (
    <svg width="12" height="12" viewBox="0 0 14 14" style={{ display: 'inline', marginRight: 1 }}>
      <path d="M7 12L1 7C-1 5 -1 2 1 0C3 -2 5 0 7 2C9 0 11 -2 13 0C15 2 15 5 13 7L7 12Z" fill="#ff69b4" />
    </svg>
  );
}

function ShieldIcon() {
  return (
    <svg width="12" height="12" viewBox="0 0 14 14" style={{ display: 'inline', marginRight: 1 }}>
      <path d="M7 1L2 3V8C2 11 7 13 7 13C7 13 12 11 12 8V3L7 1Z" fill="#999999" />
    </svg>
  );
}

function ShoeIcon() {
  return (
    <svg width="12" height="12" viewBox="0 0 14 14" style={{ display: 'inline', marginRight: 1 }}>
      <ellipse cx="7" cy="8" rx="5" ry="3" fill="#4a90e2" />
      <path d="M3 8L2 12H12L11 8" fill="#4a90e2" opacity="0.7" />
    </svg>
  );
}

function LightningIcon() {
  return (
    <svg width="12" height="12" viewBox="0 0 14 14" style={{ display: 'inline', marginRight: 1 }}>
      <path d="M7 1L10 7H8L12 13L5 8H7L7 1Z" fill="#ffd54f" />
    </svg>
  );
}

/* A lock swung wide open: a hero to use this game without having unlocked it. */
function OpenLockIcon({ size = 13 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 16 16" aria-hidden="true">
      <path d="M9 8V4.6a2.9 2.9 0 0 1 5.8 0V6" fill="none" stroke="#fff1c4" strokeWidth="1.9" strokeLinecap="round" />
      <rect x="1" y="7.6" width="10" height="7.4" rx="1.6" fill="#ffd36b" />
      <circle cx="6" cy="11.2" r="1.3" fill="#4a3208" />
    </svg>
  );
}

/* Front row icon (sword) */
function SwordIcon() {
  return (
    <svg width="10" height="10" viewBox="0 0 14 14" style={{ display: 'inline', marginRight: 2 }}>
      <rect x="6" y="0" width="2" height="10" fill="#e8a87c" />
      <polygon points="4,10 10,10 7,13" fill="#c0a080" />
      <rect x="5" y="10" width="4" height="1" fill="#8b7355" />
    </svg>
  );
}

/* Middle row icon (staff) */
function StaffIcon() {
  return (
    <svg width="10" height="10" viewBox="0 0 14 14" style={{ display: 'inline', marginRight: 2 }}>
      <rect x="6" y="0" width="2" height="12" fill="#a78bfa" />
      <circle cx="7" cy="2" r="2.5" fill="#ddd6fe" />
      <circle cx="7" cy="13" r="1" fill="#8b5cf6" />
    </svg>
  );
}

/* Back row icon (book) */
function BookIcon() {
  return (
    <svg width="10" height="10" viewBox="0 0 14 14" style={{ display: 'inline', marginRight: 2 }}>
      <path d="M2 1H7V12H2Z" fill="#f59e0b" />
      <path d="M7 1H12V12H7Z" fill="#f97316" />
      <line x1="7" y1="1" x2="7" y2="12" stroke="#d97706" strokeWidth="0.5" />
    </svg>
  );
}

/* --- Mini Tile for Draft Pool --- */
export function MiniTile({ tile }) {
  const occupied = !!tile.hero;

  const miniScale = 0.65; // Further reduced to ensure hero tiles fit in exactly 2 rows
  const miniTileSize = `calc(120px * var(--ui-scale) * ${miniScale})`; // Now 66px at default scale

  return (
    <div
      className="db-mini-tile"
      style={{
        width: miniTileSize,
        height: miniTileSize,
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'flex-start',
        borderRadius: `calc(6px * var(--ui-scale) * ${miniScale})`,
        padding: `calc(2px * var(--ui-scale) * ${miniScale})`,
        boxSizing: 'border-box',
        overflow: 'hidden',
        position: 'relative',
        background: occupied ? 'transparent' : 'var(--tile-bg, #2b2b2b)',
        border: occupied ? '1px solid #90a4ae' : '1px solid var(--tile-border, #3a3a3a)',
        color: occupied ? '#111111' : '#9e9e9e',
      }}
    >
      {tile.hero ? (
        <>
          {/* hero background image */}
          {tile.hero.image ? (
            <img
              src={getAssetPath(tile.hero.image)}
              alt={tile.hero.name}
              style={{
                position: 'absolute',
                left: 0,
                top: 0,
                width: '100%',
                height: '100%',
                objectFit: 'cover',
                borderRadius: `calc(6px * var(--ui-scale) * ${miniScale})`,
                zIndex: 0,
                opacity: 1,
              }}
            />
          ) : null}

          {/* Mini stats - same layout as every hero card: health, armor,
              speed, energy in one row across the top. Do not rearrange. */}
          <div className="db-mini-stats" style={{
            zIndex: 2,
            position: 'absolute',
            top: `calc(2px * var(--ui-scale) * ${miniScale})`,
            left: `calc(3px * var(--ui-scale) * ${miniScale})`,
            right: `calc(3px * var(--ui-scale) * ${miniScale})`,
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            fontSize: `calc(1.1rem * var(--ui-scale) * ${miniScale})`,
            lineHeight: 1,
            color: '#ffffff',
            textShadow: '0 1px 0 rgba(0,0,0,0.95), 0 3px 6px rgba(0,0,0,0.65)',
          }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: `calc(1px * var(--ui-scale) * ${miniScale})` }}>
              <div style={{ transform: `scale(${miniScale})`, transformOrigin: 'left center' }}><HeartIcon /></div>
              <span>{tile.hero.currentHealth || tile.hero.health}</span>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: `calc(1px * var(--ui-scale) * ${miniScale})` }}>
              <div style={{ transform: `scale(${miniScale})`, transformOrigin: 'left center' }}><ShieldIcon /></div>
              <span>{tile.hero.currentArmor != null ? tile.hero.currentArmor : tile.hero.armor}</span>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: `calc(1px * var(--ui-scale) * ${miniScale})` }}>
              <div style={{ transform: `scale(${miniScale})`, transformOrigin: 'left center' }}><ShoeIcon /></div>
              <span>{tile.hero.currentSpeed != null ? tile.hero.currentSpeed : tile.hero.speed}</span>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: `calc(1px * var(--ui-scale) * ${miniScale})` }}>
              <div style={{ transform: `scale(${miniScale})`, transformOrigin: 'left center' }}><LightningIcon /></div>
              <span>{tile.hero.currentEnergy != null ? tile.hero.currentEnergy : tile.hero.energy}</span>
            </div>
          </div>

          {/* Mini spell counters - front, middle, back going down the left
              side under the stats, like every hero card. Do not rearrange. */}
          <div className="db-mini-spells" style={{
            zIndex: 2,
            position: 'absolute',
            top: `calc(1.1rem * var(--ui-scale) * ${miniScale} + 5px * var(--ui-scale) * ${miniScale})`,
            bottom: `calc(16px * var(--ui-scale) * ${miniScale})`,
            left: `calc(3px * var(--ui-scale) * ${miniScale})`,
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'space-around',
            fontSize: `calc(1.1rem * var(--ui-scale) * ${miniScale})`,
            lineHeight: 1,
            color: '#ffffff',
            textShadow: '0 1px 0 rgba(0,0,0,0.95), 0 3px 6px rgba(0,0,0,0.65)',
            alignItems: 'flex-start',
          }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: `calc(1px * var(--ui-scale) * ${miniScale})` }}>
              <div style={{ transform: `scale(${miniScale})`, transformOrigin: 'center' }}><SwordIcon /></div>
              <span>{tile.hero.spells?.front?.casts || 0}</span>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: `calc(1px * var(--ui-scale) * ${miniScale})` }}>
              <div style={{ transform: `scale(${miniScale})`, transformOrigin: 'center' }}><StaffIcon /></div>
              <span>{tile.hero.spells?.middle?.casts || 0}</span>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: `calc(1px * var(--ui-scale) * ${miniScale})` }}>
              <div style={{ transform: `scale(${miniScale})`, transformOrigin: 'center' }}><BookIcon /></div>
              <span>{tile.hero.spells?.back?.casts || 0}</span>
            </div>
          </div>

          {/* Mini hero name - styled like full tiles */}
          <div style={{
            zIndex: 2,
            position: 'absolute',
            bottom: `calc(2px * var(--ui-scale) * ${miniScale})`,
            left: '50%',
            transform: 'translateX(-50%)',
            fontSize: `calc(0.8rem * var(--ui-scale) * ${miniScale})`,
            fontWeight: 700,
            color: '#ffffff',
            textShadow: '0 1px 0 rgba(0,0,0,0.95), 0 3px 6px rgba(0,0,0,0.65)',
            whiteSpace: 'nowrap',
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            maxWidth: '85%',
            textAlign: 'center',
          }}>
            {tile.hero.name}
          </div>
        </>
      ) : null}
    </div>
  );
}

/* --- Draggable Hero --- */
function HeroCard({ hero, onHover, onUnhover, onSelect, selected = false, onShowCard = null, noDrag = false, borrowed = false }) {
  const longPress = useLongPress(() => { if (onShowCard) onShowCard(hero); });
  const [{ isDragging }, drag] = useDrag({
    type: 'HERO',
    item: { hero },
    collect: (monitor) => ({ isDragging: !!monitor.isDragging() }),
  });

  // Create a mock tile object for rendering
  const mockTile = {
    hero: {
      ...hero,
      currentHealth: hero.health,
      currentEnergy: hero.energy,
      currentSpeed: hero.speed,
      currentArmor: hero.armor,
      currentSpellPower: hero.spellPower || 0,
    },
    id: `draft-${hero.id}`,
    player: 'draft',
    index: 0,
    type: 'draft'
  };

  return (
    <div
      ref={noDrag ? undefined : drag}
      className={`db-pool-hero${selected ? ' db-hero-selected' : ''}`}
      style={{ opacity: isDragging ? 0.6 : 1, cursor: 'pointer' }}
      onMouseEnter={() => onHover && onHover(hero)}
      onMouseLeave={() => onUnhover && onUnhover()}
      onClick={() => onSelect && onSelect(hero)}
      {...(onShowCard ? longPress : {})}
    >
      <MiniTile tile={mockTile} />
      {borrowed ? <span className="db-borrowed" role="img" aria-label="Not unlocked yet, usable this game" title="Not unlocked yet, but you can use it this game"><OpenLockIcon /></span> : null}
    </div>
  );
}

/* --- Droppable Tile --- */
function Tile({ tile, onHeroDrop, disabled, highlightFor, onHover, onUnhover, onTap, tapTarget = false, onShowCard = null, guideSlot = null, omen = '' }) {
  const longPress = useLongPress(() => { if (onShowCard && tile.hero) onShowCard(tile.hero); });
  const [{ isOver, canDrop }, drop] = useDrop({
    accept: 'HERO',
    drop: (item) => onHeroDrop(item.hero, tile.player, tile.index, tile.type),
    canDrop: () => !disabled,
    collect: (monitor) => ({
      isOver: !!monitor.isOver(),
      canDrop: !!monitor.canDrop(),
    }),
  });

  const occupied = !!tile.hero;

  // highlight color per active player
  const highlightColor =
    highlightFor === 'player1' ? '#4fc3f7' : highlightFor === 'player2' ? '#ffb74d' : null;

  // base tile sizing (responsive via CSS variables)
  const baseStyle = {
    width: 'var(--tile-size, 120px)',
    height: 'var(--tile-size, 120px)',
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    justifyContent: 'flex-start',
    borderRadius: 'var(--tile-border-radius, 8px)',
    padding: 'calc(2px * var(--ui-scale, 1))',
    boxSizing: 'border-box',
    overflow: 'hidden',
    position: 'relative',
  };

  // visual states for can-drop / over
  const highlightStyle = (() => {
    if (!highlightColor) return {};
    if (tapTarget && !isOver) {
      return {
        border: `2px solid ${highlightColor}`,
        boxShadow: `0 0 10px 2px ${highlightColor}99`,
      };
    }
    if (isOver && canDrop) {
      return {
        boxShadow: `0 0 6px 3px ${highlightColor}33, 0 0 12px ${highlightColor}`,
        border: `2px solid ${highlightColor}`,
      };
    }
    if (!isOver && canDrop) {
      return {
        border: `2px solid ${highlightColor}99`,
      };
    }
    return {};
  })();

  const stateClass =
    isOver && canDrop ? 'db-tile-highlight-over' : '';

  const disabledClass = disabled ? 'db-tile-disabled' : '';

  return (
    <div style={{ display: 'flex', gap: 0, alignItems: 'flex-start' }}>
      {/* Main tile */}
      <div
        ref={drop}
        className={`db-tile ${occupied ? 'db-tile-occupied' : 'db-tile-empty'} ${stateClass} ${disabledClass} ${tapTarget ? 'db-tile-tap-target' : ''} ${omen}`}
        data-guide-slot={guideSlot || undefined}
        title={occupied ? tile.hero.name : undefined}
        style={{ ...baseStyle, ...highlightStyle, cursor: (occupied || tapTarget) ? 'pointer' : 'default' }}
        onMouseEnter={() => occupied && onHover && onHover(tile)}
        onMouseLeave={() => onUnhover && onUnhover()}
        onClick={() => onTap && onTap(tile)}
        {...(onShowCard && tile.hero ? longPress : {})}
      >
        {tile.hero ? (
          <>
            {/* hero background image (full tile, behind overlays) */}
            {tile.hero && tile.hero.image ? (
              <img
                src={getAssetPath(tile.hero.image)}
                alt={tile.hero.name}
                style={{
                  position: 'absolute',
                  left: 0,
                  top: 0,
                  width: '100%',
                  height: '100%',
                  objectFit: 'cover',
                  borderRadius: 8,
                  zIndex: 0,
                  opacity: 1,
                }}
              />
            ) : null}
            <div className="db-tile-stats" style={{ zIndex: 2 }}>
              <div className="db-stat">
                <HeartIcon /> {tile.currentHealth != null ? tile.currentHealth : (tile.hero && tile.hero.health != null ? tile.hero.health : '')}
              </div>
              <div className="db-stat">
                <ShieldIcon /> {typeof tile.currentArmor === 'number' ? tile.currentArmor : (tile.hero && typeof tile.hero.armor === 'number' ? tile.hero.armor : '')}
              </div>
              <div className="db-stat">
                <ShoeIcon /> {typeof tile.currentSpeed === 'number' ? tile.currentSpeed : (tile.hero && typeof tile.hero.speed === 'number' ? tile.hero.speed : '')}
              </div>
              <div className="db-stat">
                <LightningIcon /> {typeof tile.currentEnergy === 'number' ? tile.currentEnergy : (tile.hero && typeof tile.hero.energy === 'number' ? tile.hero.energy : 0)}
              </div>
            </div>

            {/* Left side: Spell counters spaced evenly vertically */}
            <div className="db-spell-counters" style={{ zIndex: 2 }}>
              <div className="db-spell-item">
                <SwordIcon /> {tile.hero.spells.front.casts}
              </div>
              <div className="db-spell-item">
                <StaffIcon /> {tile.hero.spells.middle.casts}
              </div>
              <div className="db-spell-item">
                <BookIcon /> {tile.hero.spells.back.casts}
              </div>
            </div>

            {/* Bottom center: Hero name */}
            <div className="db-tile-name" style={{ zIndex: 2 }}>
              {tile.hero.name}
            </div>
            {/* Burns taken in a Challenge for running out of time */}
            {tile.effects && tile.effects.length ? (
              <div className="db-tile-burns">
                {tile.effects.filter((e) => e && e.image && !e._hidden).map((e, i) => <img key={i} src={getAssetPath(e.image)} alt={e.name} title={e.name} />)}
              </div>
            ) : null}
          </>
        ) : null}
      </div>

      {/* Effects column */}
    </div>
  );
}

/* --- Ban pile drop area --- */
function BanPile({ bans, onBanDrop, active, player }) {
  const [, drop] = useDrop({
    accept: 'HERO',
    drop: (item) => onBanDrop(item.hero),
    canDrop: () => active,
  });

  return (
    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', height: '100%' }}>
      <div style={{ 
        marginBottom: 'var(--gap-medium, 6px)', 
        fontWeight: 700, 
        color: '#ffd54f', 
        fontSize: 'var(--font-lg, 0.95rem)' 
      }}>
        Ban Pile
      </div>

      <div
        ref={drop}
        className="db-ban-pile"
        style={{
          flex: 1,
          minWidth: 'calc(160px * var(--ui-scale, 1))',
          borderRadius: 'var(--tile-border-radius, 8px)',
          padding: 'var(--padding-medium, 8px)',
          background: active ? 'linear-gradient(180deg,#3e2723,#5d4037)' : '#2b2b2b',
          overflowY: 'auto',
          display: 'flex',
          flexDirection: 'column',
          gap: 'var(--gap-small, 4px)',
        }}
        title={active ? `Drag a hero here to BAN (player: ${player})` : 'Ban pile (disabled)'}
      >
        {bans.length === 0 ? (
          <div style={{ color: '#bdbdbd', textAlign: 'center', fontSize: 'var(--font-md, 0.85rem)' }}>No bans</div>
        ) : (
          bans.map((h, i) => (
            <div
              key={`${h.name}-${i}`}
              style={{
                color: '#fff',
                padding: 'var(--padding-small, 4px)',
                fontWeight: 600,
                fontSize: 'var(--font-md, 0.9rem)',
                background: '#3e3e3e',
                borderRadius: 'var(--gap-small, 4px)',
              }}
            >
              {h.name}
            </div>
          ))
        )}
      </div>
    </div>
  );
}

/* --- Helpers & data --- */
function makeEmptyMain(playerId) {
  return Array.from({ length: 9 }).map((_, i) => ({
    id: `${playerId}-main-${i}`,
    player: playerId,
    index: i,
    hero: null,
    type: 'main',
  }));
}
function makeReserve(playerId) {
  return Array.from({ length: 2 }).map((_, i) => ({
    id: `${playerId}-reserve-${i}`,
    player: playerId,
    index: i,
    hero: null,
    type: 'reserve',
  }));
}

/* Draft action builder: extended to 14 picks (7 per player), each preceded by opponent ban */
function buildActionQueue(gameMode = 'classic', { noBans = false } = {}) {
  if (gameMode === 'ffa3') {
    const actions = [];
    // One ban per player in order: P1, P2, P3
    ['player1', 'player2', 'player3'].forEach(p => actions.push({ type: 'ban', player: p }));
    // Snake picks: P1, P2, P3, P3, P2, P1 ... until 7 per player (21 total)
    const pattern = ['player1', 'player2', 'player3', 'player3', 'player2', 'player1'];
    const picks = [];
    while (picks.length < 21) {
      for (const p of pattern) {
        if (picks.length >= 21) break;
        picks.push(p);
      }
    }
    picks.forEach(p => actions.push({ type: 'pick', player: p }));
    return actions;
  }

  const picks = [
    'player1','player2','player2','player1','player1','player2','player2',
    'player1','player1','player2','player2','player1','player1','player2'
  ];
  const actions = [];
  for (const p of picks) {
    const opponent = p === 'player1' ? 'player2' : 'player1';
    if (!noBans) actions.push({ type: 'ban', player: opponent });
    actions.push({ type: 'pick', player: p });
  }
  return actions;
}

/* Simple sampler for initial pool */
const isDraftableHero = (hero) => hero && hero.draftable !== false;
function sampleHeroes(source, n) {
  const arr = Array.isArray(source) ? source.filter(isDraftableHero) : [];
  const k = Math.max(0, Math.min(n, arr.length));
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr.slice(0, k);
}

/* --- Main component --- */
export default function DraftBoard({ clock = null, gameId = null, aiDifficulty = null, socket, gameState, localSide = null, matchPlayers = null, onExitMatch = null, onForfeit = null, forfeitLabel = 'Forfeit match', spectating = false, relayInfo = null }) {
  // Friends can watch this game (see online/gameRelay.js).
  useGameRelay(!spectating && !!relayInfo, relayInfo, gameState);
  // "Report a bug" during the draft sends the draft as it stands.
  const bugDraftRef = React.useRef(null);
  bugDraftRef.current = { screen: 'draft', aiDifficulty, localSide, matchPlayers, gameState };
  React.useEffect(() => registerBugContext('draft', () => bugDraftRef.current), []);
  const [menuOpen, setMenuOpen] = useState(false);
  // Use gameState from server, with defaults if not set
  const gameMode = gameState?.gameMode || 'classic';
  const p1Main = gameState?.p1Main || makeEmptyMain('player1');
  const p1Reserve = gameState?.p1Reserve || makeReserve('player1');
  const p2Main = gameState?.p2Main || makeEmptyMain('player2');
  const p2Reserve = gameState?.p2Reserve || makeReserve('player2');
  const p3Main = gameState?.p3Main || makeEmptyMain('player3');
  const p3Reserve = gameState?.p3Reserve || makeReserve('player3');
  // Maps: Mercenary Market places your own hired team instead of drafting.
  const mapId = gameState?.mapId || 'grand';
  const marketTeams = mapId === 'market' ? (gameState?.marketTeams || null) : null;
  const teamTotal = gameMode === 'ffa3' ? 7 : teamSize(mapId).total;
  const draftPool = (gameState?.availableHeroes || sampleHeroes(HEROES, gameMode === 'ffa3' ? 26 : 30)).filter(isDraftableHero);
  const bans = gameState?.bans || [];
  // A new ban is announced for a few seconds in the instruction spot.
  const [banNotice, setBanNotice] = useState(null);
  const seenBansRef = useRef(bans.length);
  useEffect(() => {
    if (bans.length > seenBansRef.current) {
      const hero = bans[bans.length - 1];
      setBanNotice(`${hero?.name || 'A hero'} was banned`);
      const t = setTimeout(() => setBanNotice(null), 3000);
      seenBansRef.current = bans.length;
      return () => clearTimeout(t);
    }
    seenBansRef.current = bans.length;
    return undefined;
  }, [bans.length]);
  const step = gameState?.step || 0;
  // Who has priority in the first round: flipped when the draft starts and
  // shown on the same sign the battle uses (it spins once at the start).
  const priorityKey = gameState && gameState.priorityDecided ? gameState.priorityPlayer : null;
  const [prioritySpin, setPrioritySpin] = useState(0);
  const spunRef = useRef(false);
  useEffect(() => {
    if (!priorityKey || spunRef.current) return undefined;
    spunRef.current = true;
    if (step > 0) return undefined; // came back to a draft already under way
    const t = setTimeout(() => setPrioritySpin(1), 500);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [priorityKey]);
  const isPhone = usePhonePortrait();
  // Phone: the sign sits between the two reserve columns, as in the battle.
  const portraitMiddleRef = useRef(null);
  const [signPos, setSignPos] = useState(null);
  useEffect(() => {
    const mid = portraitMiddleRef.current;
    if (!mid || typeof ResizeObserver === 'undefined') return undefined;
    const boards = mid.parentElement;
    const measure = () => {
      const sides = boards.querySelectorAll(':scope > .db-portrait-side');
      const reserveOf = (side) => { const row = side && side.querySelector('.db-portrait-row'); return row && row.children[row.children.length - 1]; };
      const bottom = reserveOf(sides[sides.length - 1]);
      const top = sides.length > 1 ? reserveOf(sides[0]) : null;
      if (!bottom) return;
      const r = bottom.getBoundingClientRect();
      const m = mid.getBoundingClientRect();
      const t = top ? top.getBoundingClientRect() : null;
      const next = { left: Math.round(r.left + r.width / 2 - m.left), top: t ? Math.round((t.bottom + r.top) / 2 - m.top) : null };
      setSignPos((cur) => (cur && cur.left === next.left && cur.top === next.top ? cur : next));
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(boards);
    return () => ro.disconnect();
  }, [priorityKey, isPhone]);
  const inBattle = gameState?.inBattle || false;
  const localPlayerId = localSide === 'p1' ? 'player1' : (localSide === 'p2' ? 'player2' : (localSide === 'p3' ? 'player3' : (aiDifficulty ? 'player1' : null)));
  // Watching a friend's game: the board faces the friend's side, but it is
  // never this player's turn ('watch' matches no player).
  const actingId = spectating ? 'watch' : localPlayerId;
  // The pool you see: the shared draft pool, or your own market team.
  const availableHeroes = marketTeams ? (marketTeams[localPlayerId || 'player1'] || []) : draftPool;
  // Heroes in this draft the player hasn't unlocked: marked, so it's clear they
  // can be used this game all the same.
  const [myUnlocked, setMyUnlocked] = useState(() => unlockedHeroes());
  useEffect(() => watchUnlocks(() => setMyUnlocked(unlockedHeroes())), []);
  const isBorrowed = (hero) => !spectating && !(gameState && (gameState.trial || gameState.ice)) && !myUnlocked.has(hero.name);
  const borrowedNote = availableHeroes.some(isBorrowed) ? <div className="db-borrowed-note"><OpenLockIcon size={15} /> Not unlocked yet, but you can use them this game</div> : null;
  // The computer's choices.
  // Heroes the player's quest needs are left for the player, by bans and picks.
  const questHeroes = (gameState && gameState.questHeroes) || [];
  const leftForRival = questHeroes.length ? draftPool.filter((h) => !questHeroes.includes(h.name)) : draftPool;
  const aiPool = marketTeams ? (marketTeams.player2 || []) : (leftForRival.length ? leftForRival : draftPool);

  // Track the step that AI has already acted on to prevent double actions
  const aiActedStepRef = useRef(-1);
  // Left the draft while the rival was still thinking: its choice is dropped,
  // so it can't land in the next game.
  const leftRef = useRef(false);
  useEffect(() => {
    leftRef.current = false;
    return () => { leftRef.current = true; };
  }, []);
  
  // Hover info state for showing spell details
  const [hoverInfo, setHoverInfo] = useState(null);
  const handleTileHover = useCallback((tile) => {
    if (tile && tile.hero) setHoverInfo({ tile, hero: tile.hero });
  }, []);
  const handleHeroHover = useCallback((hero) => {
    if (hero) setHoverInfo({ hero });
  }, []);
  const handleTileUnhover = useCallback(() => setHoverInfo(null), []);

  // Tap-to-select: tap a hero in the pool, then tap a glowing slot (pick)
  // or the Ban button (ban). Drag-and-drop still works on desktop.
  const [selectedHero, setSelectedHero] = useState(null);
  const [focusHero, setFocusHero] = useState(null); // last hero tapped anywhere, for details
  const [showDetails, setShowDetails] = useState(false);
  const showHeroCard = useCallback((hero) => {
    if (!hero) return;
    setFocusHero(hero);
    setShowDetails(true);
  }, []);

  // Ref to measure the boards container width for hero pool anchoring
  const boardsContainerRef = useRef(null);
  const draftRootRef = useRef(null);
  const draftRowRef = useRef(null);
  const [boardsWidth, setBoardsWidth] = useState(0);
  

  // Measure boards container width on mount and whenever it changes size
  // (screen resize, or the tiles shrinking to fit).
  useLayoutEffect(() => {
    const el = boardsContainerRef.current;
    if (!el) return undefined;
    const updateWidth = () => setBoardsWidth(el.offsetWidth);
    updateWidth();
    if (typeof ResizeObserver === 'undefined') {
      window.addEventListener('resize', updateWidth);
      return () => window.removeEventListener('resize', updateWidth);
    }
    const ro = new ResizeObserver(updateWidth);
    ro.observe(el);
    return () => ro.disconnect();
  }, [isPhone, gameMode]);

  // Wide layout: shrink the tiles until boards + ban pile fit the screen.
  // The hero pool is as wide as the boards, so fit again when that changes.
  useFitTileSize(draftRootRef, draftRowRef, { enabled: !(isPhone && gameMode !== 'ffa3'), watch: boardsWidth });

  // Trial by Fire's draft (no bans, no map). Someone watching one follows the
  // same draft but sees no lessons (isTrial is the lessons).
  const trialRules = !!(gameState && gameState.trial);
  // Trial by Ice (gameState.ice): its own lessons per stage, and the small
  // fights have their own draft (ice.plan) and team sizes (ice.totals).
  const iceRules = (gameState && gameState.ice) || null;
  const iceScript = iceRules ? iceDraftScript(iceRules.stage) : null;
  const isTrial = !spectating && (trialRules || !!iceScript);
  const noBans = !!(gameState && gameState.noBans);
  const icePlanKey = iceRules && iceRules.plan ? JSON.stringify(iceRules.plan) : '';
  const actions = useMemo(() => (icePlanKey ? JSON.parse(icePlanKey) : (gameMode === 'ffa3' || trialRules) ? buildActionQueue(gameMode, { noBans: trialRules }) : draftActions(mapId, { noBans: !!noBans })), [gameMode, trialRules, mapId, noBans, icePlanKey]);
  const iceTotals = (iceRules && iceRules.totals) || null;
  // The guide's lists: Trial by Fire's, or this Trial by Ice stage's.
  const G = iceScript ? {
    intro: iceScript.intro || [], pick: iceScript.pick || DRAFT_PICK_PROMPT, wait: iceScript.wait || DRAFT_WAIT_PROMPT,
    card: iceScript.card || [], place: iceScript.place || [], placePrompt: PLACE_PROMPT, placeNoHero: PLACE_PROMPT_NO_HERO, after: iceScript.after || [],
  } : { intro: DRAFT_INTRO, pick: DRAFT_PICK_PROMPT, wait: DRAFT_WAIT_PROMPT, card: CARD_STEPS, place: PLACE_STEPS, placePrompt: PLACE_PROMPT, placeNoHero: PLACE_PROMPT_NO_HERO, after: DRAFT_AFTER };
  const currentAction = actions[step] || null;
  const countPicks = (main, reserve) => main.filter(t => t.hero).length + reserve.filter(t => t.hero).length;
  const finished = gameMode === 'ffa3'
    ? (countPicks(p1Main, p1Reserve) >= 7 && countPicks(p2Main, p2Reserve) >= 7 && countPicks(p3Main, p3Reserve) >= 7)
    : iceTotals
      ? (countPicks(p1Main, p1Reserve) >= iceTotals.player1 && countPicks(p2Main, p2Reserve) >= iceTotals.player2)
      : (countPicks(p1Main, p1Reserve) >= teamTotal && countPicks(p2Main, p2Reserve) >= teamTotal);

  // Trial by Fire guide through the draft:
  //   intro -> pick (tap a hero) -> card (its card, part by part) -> place
  //   (combat/reserve explained) -> placeWait (tap a slot) -> after -> done
  const myPickCount = localPlayerId === 'player2' ? countPicks(p2Main, p2Reserve) : countPicks(p1Main, p1Reserve);
  const myTurnToPick = !!(currentAction && currentAction.type === 'pick' && (!actingId || currentAction.player === actingId));
  // Coming back to a duel already under way: the guide has been seen.
  const [trialStage, setTrialStage] = useState(() => (myPickCount >= 1 ? 'done' : 'intro'));
  const [trialIdx, setTrialIdx] = useState(0);
  const [trialHero, setTrialHero] = useState(null);
  // The spell a card step's example play is on (it lights that spell on the card).
  const [trialSpellRow, setTrialSpellRow] = useState(null);
  useEffect(() => {
    if (!isTrial) return;
    // Placed a hero some other way (e.g. dragged on desktop): skip ahead.
    if (myPickCount >= 1 && ['intro', 'pick', 'card', 'place', 'placeWait'].includes(trialStage)) {
      setTrialStage('after');
      setTrialIdx(0);
    }
  }, [isTrial, myPickCount, trialStage]);
  const trialCardSteps = useMemo(() => {
    const hasPassive = !!(trialHero && ((trialHero.passives && trialHero.passives.length) || trialHero.positionalModifiers));
    return G.card.filter(st => !st.onlyIfPassive || hasPassive);
  }, [trialHero, G.card]);
  // A stage with nothing to say is skipped.
  useEffect(() => {
    if (!isTrial) return;
    const skip = { intro: ['pick', G.intro], card: ['place', trialCardSteps], place: ['placeWait', G.place], after: ['done', G.after] }[trialStage];
    if (skip && !(skip[1] && skip[1].length)) { setTrialStage(skip[0]); setTrialIdx(0); }
  }, [isTrial, trialStage, G, trialCardSteps]);
  const trialNext = (list, nextStage) => () => {
    if (trialIdx + 1 < list.length) setTrialIdx(trialIdx + 1);
    else { setTrialStage(nextStage); setTrialIdx(0); }
  };
  let trialPanel = null;
  let trialCard = null;
  if (isTrial && !finished) {
    const heroName = trialHero && trialHero.name;
    const panelFor = (list, nextStage, at) => {
      const st = list[trialIdx] || list[0];
      const scene = typeof st.scene === 'function' ? st.scene(trialHero) : (st.scene || null);
      const marks = st.marks ? marksFor(st.marks, { side: localPlayerId || 'player1' }) : null;
      return <GuidePanel key={`${trialStage}-${trialIdx}`} title={fill(st.title, heroName)} text={fill(st.text, heroName)} at={st.at || at} anchor={st.anchor || null} place={st.place || 'auto'} ring={st.ring !== false} onNext={trialNext(list, nextStage)} progress={{ index: trialIdx, total: list.length }} scene={scene} marks={marks} onCardFocus={setTrialSpellRow} />;
    };
    if (trialStage === 'intro' && G.intro.length) trialPanel = panelFor(G.intro, 'pick', 'bottom');
    else if (trialStage === 'pick') {
      const st = myTurnToPick ? G.pick : G.wait;
      trialPanel = <GuidePanel key={st.title} title={st.title} text={st.text} at="bottom" anchor={st.anchor} place={st.place} />;
    }
    else if (trialStage === 'card' && trialHero && trialCardSteps.length) {
      const st = trialCardSteps[trialIdx] || trialCardSteps[0];
      // A step can show another hero's card for its example (cardHero).
      const cardHero = (st.cardHero && HEROES.find(h => h && h.name === st.cardHero)) || trialHero;
      trialCard = <HeroCardOverlay key={cardHero.name} tile={{ hero: cardHero }} guide={{ focus: st.focus || null, spellRow: st.cardHero ? trialSpellRow : null }} onClose={() => {}} />;
      trialPanel = panelFor(trialCardSteps, 'place', 'bottom');
    } else if (trialStage === 'place' && G.place.length) trialPanel = panelFor(G.place, 'placeWait', 'bottom');
    else if (trialStage === 'placeWait') {
      const st = selectedHero ? G.placePrompt : G.placeNoHero;
      trialPanel = <GuidePanel title={fill(st.title, selectedHero && selectedHero.name)} text={fill(st.text, selectedHero && selectedHero.name)} at="top" anchor={st.anchor || null} place={st.place || 'auto'} ring={st.ring !== false} />;
    } else if (trialStage === 'after' && G.after.length) trialPanel = panelFor(G.after, 'done', 'bottom');
  }

  // Draft done: show "Let the battle begin!" and start on its own. Only one
  // client sends it (player 1's, or the only one) so online games start once.
  const battleStartSentRef = useRef(false);
  useEffect(() => {
    if (!finished || battleStartSentRef.current || !socket || spectating) return undefined;
    if (localPlayerId && localPlayerId !== 'player1' && !aiDifficulty) return undefined;
    const t = setTimeout(() => {
      battleStartSentRef.current = true;
      socket.emit('makeMove', { type: 'startBattle' });
    }, 1600);
    return () => clearTimeout(t);
  }, [finished, socket, localPlayerId, aiDifficulty]);

  const advance = () => {
    if (socket && !spectating) {
      socket.emit('makeMove', { type: 'advanceDraft' });
    }
  };

  // AI auto-play using AI module
  useEffect(() => {
    if (!aiDifficulty || !currentAction) return;
    if (currentAction.player !== 'player2') return; // Only automate P2
    // Prevent double actions on the same step
    if (aiActedStepRef.current >= step) return;

    const ai = getAI(aiDifficulty);
    const delay = ai.getThinkingDelay();

    const timer = setTimeout(async () => {
      // Double-check we haven't already acted on this step (in case of race condition)
      if (aiActedStepRef.current >= step) return;
      aiActedStepRef.current = step;
      
      if (currentAction.type === 'ban') {
        // AI makes ban decision
        const boardState = {
          p2Main,
          p2Reserve,
          p1Main,
          p1Reserve,
          mapId,
          marketTeams,
          noBans: !!(noBans || trialRules),
          actions,
          step,
          priorityPlayer: priorityKey,
        };
        const decision = await ai.makeBanDecision(aiPool, boardState);
        if (leftRef.current) return;
        if (decision) {
          handleBanDrop(decision);
        }
      } else if (currentAction.type === 'pick') {
        // AI makes pick decision
        if (aiPool.length === 0) return;
        
        // For Easy AI and above, use strategic pick; for Super Easy, use random
        let decision;
        
        if (aiDifficulty === 'super-easy') {
          // Super easy: random pick
          const mainCount = p2Main.filter(t => t.hero).length;
          const reserveCount = p2Reserve.filter(t => t.hero).length;
          
          const validMainSlots = mainCount < 5 
            ? p2Main.map((t, i) => ({ index: i, type: 'main', hero: t.hero })).filter(s => !s.hero)
            : [];
          const validReserveSlots = reserveCount < 2
            ? p2Reserve.map((t, i) => ({ index: i, type: 'reserve', hero: t.hero })).filter(s => !s.hero)
            : [];
          
          const allValidSlots = [...validMainSlots, ...validReserveSlots];
          
          if (allValidSlots.length === 0) return;
          
          const randomHero = aiPool[Math.floor(Math.random() * aiPool.length)];
          const randomSlot = allValidSlots[Math.floor(Math.random() * allValidSlots.length)];
          
          decision = {
            hero: randomHero,
            slotIndex: randomSlot.index,
            slotType: randomSlot.type
          };
        } else {
          // Easy and above: use AI module's strategic decision
          const boardState = {
            p2Main,
            p2Reserve,
            p1Main,
            p1Reserve,
            mapId,
            marketTeams,
            noBans: !!(noBans || trialRules),
            actions,
            step,
            priorityPlayer: priorityKey,
          };
          decision = await ai.makePickDecision(aiPool, boardState, { mapId });
        }
        
        if (leftRef.current) return;
        if (decision) {
          
          handleHeroDropToTile(decision.hero, 'player2', decision.slotIndex, decision.slotType);
        }
      }
    }, delay);

    return () => clearTimeout(timer);
  }, [aiDifficulty, currentAction, step]);

  const handleBanDrop = (hero) => {
    
    if (!currentAction || currentAction.type !== 'ban' || spectating) return;
    // Block human player from making opponent's moves, but allow AI moves
    if (localPlayerId && currentAction.player !== localPlayerId && currentAction.player !== 'player2') return;
    if (socket) {
      socket.emit('makeMove', { type: 'banHero', hero });
    }
  };

  const handleHeroDropToTile = (hero, tilePlayer, tileIndex, tileType) => {
    
    if (!currentAction || currentAction.type !== 'pick' || spectating) return;
    if (currentAction.player !== tilePlayer) return;
    // Block human player from making opponent's moves, but allow AI moves
    if (localPlayerId && currentAction.player !== localPlayerId && currentAction.player !== 'player2') return;

    const heroCopy = JSON.parse(JSON.stringify(hero));
    try { if (heroCopy && heroCopy._startingRow) delete heroCopy._startingRow; } catch (e) {}
    let startingRow = null;
    if (heroCopy && heroCopy.fixedPositional) {
      if (tileType === 'reserve') {
        startingRow = 'reserve';
      } else {
        const boardSide = tilePlayer === 'player1' ? 'p1' : (tilePlayer === 'player2' ? 'p2' : 'p3');
        const rowIdx = indexToRow(tileIndex, boardSide);
        startingRow = rowIdx === 0 ? 'front' : (rowIdx === 1 ? 'middle' : 'back');
      }
      heroCopy._startingRow = startingRow;
    }

    // Emit action to server instead of updating local state
    if (socket) {
      socket.emit('makeMove', {
        type: 'draftHero',
        hero: heroCopy,
        player: tilePlayer,
        tileIndex,
        tileType,
        startingRow
      });
    }
  };

  /* Tap-to-select */
  const canActNow = (type) => !!(currentAction && currentAction.type === type && (!actingId || currentAction.player === actingId));

  // Drop the selection once that hero is gone from the pool (picked or banned).
  const availableNames = availableHeroes.map(h => h.name).join('|');
  useEffect(() => {
    if (selectedHero && !availableNames.split('|').includes(selectedHero.name)) {
      setSelectedHero(null);
    }
  }, [availableNames, selectedHero]);

  const handleSelectHero = (hero) => {
    // Trial by Fire: the first hero tapped opens its card and walks through it.
    if (isTrial && trialStage === 'pick' && canActNow('pick')) {
      setFocusHero(hero);
      setSelectedHero(hero);
      setTrialHero(hero);
      setTrialStage('card');
      setTrialIdx(0);
      return;
    }
    setFocusHero(hero);
    setSelectedHero(prev => (prev && prev.name === hero.name ? null : hero));
  };

  const handleTileTap = (tile, isTarget) => {
    if (tile.hero) {
      setFocusHero(tile.hero);
      return;
    }
    if (!selectedHero || !isTarget) return;
    handleHeroDropToTile(selectedHero, tile.player, tile.index, tile.type);
    setSelectedHero(null);
  };

  const handleBanSelected = () => {
    if (!selectedHero || !canActNow('ban')) return;
    handleBanDrop(selectedHero);
    setSelectedHero(null);
  };

  /* Render helpers */
  const renderMainGrid = (mainTiles, playerLabel, playerId, isPickForPlayer, mainCount, opts = {}) => (
    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
      {!opts.hideLabel && (
        <div style={{ fontSize: 'var(--font-lg, 0.95rem)', fontWeight: 700, color: '#bdbdbd', marginBottom: 'calc(var(--gap-small, 4px) + clamp(16px, calc(var(--tile-size, 120px) * 0.24), 24px))' }}>{playerLabel}</div>
      )}
      <div className={`db-team-${(playerId === (localPlayerId || 'player1') ? 'mine' : 'theirs')}`} style={{
        display: 'grid',
        gridTemplateColumns: 'repeat(3, 1fr)',
        gap: 'var(--gap-small, 4px)',
        background: isPickForPlayer ? 'linear-gradient(rgba(76, 200, 80, 0.22), rgba(76, 200, 80, 0.22)), var(--board-bg)' : 'var(--board-bg)',
        padding: 'var(--padding-small, 4px)',
        borderRadius: 'var(--tile-border-radius, 6px)',
        transition: 'background 0.3s ease',
        position: 'relative'
      }}>
        {/* While placing a hero, frame this area and name it, for new players. */}
        {selectedHero && isPickForPlayer && mainCount < 5 ? (
          <div className="db-area-frame"><div className="db-area-header">Combat area</div></div>
        ) : null}
        {(opts.order || (playerId === 'player3' ? [0,1,2,3,4,5,6,7,8] : mainTiles.map((_, i) => i))).map((i) => {
          const tile = mainTiles[i];
          const disabled = !isPickForPlayer || !!tile.hero || mainCount >= 5;
          const highlightFor = isPickForPlayer ? playerId : null;
          const tapTarget = !!selectedHero && !disabled;
          return <Tile key={tile.id} omen={mapId === 'omens' ? omenClass(playerId, i, 1) : ''} tile={tile} guideSlot={playerId === 'player1' ? `p1:${i}` : (playerId === 'player2' ? `p2:${i}` : null)} onHeroDrop={handleHeroDropToTile} disabled={disabled} highlightFor={highlightFor} onHover={handleTileHover} onUnhover={handleTileUnhover} onTap={(t) => handleTileTap(t, tapTarget)} tapTarget={tapTarget} onShowCard={showHeroCard} />;
        })}
      </div>
    </div>
  );

  const renderReserveColumn = (reserveTiles, playerLabel, playerId, isPickForPlayer, reserveCount, opts = {}) => (!reserveTiles || reserveTiles.length === 0) ? null : (
    <div className={`db-team-${(playerId === (localPlayerId || 'player1') ? 'mine' : 'theirs')}`} style={{
      display: 'flex',
      flexDirection: 'column',
      gap: 'var(--gap-small, 4px)',
      alignItems: 'center',
      background: isPickForPlayer ? 'linear-gradient(rgba(76, 200, 80, 0.22), rgba(76, 200, 80, 0.22)), var(--board-bg)' : 'var(--board-bg)',
      padding: 'var(--padding-small, 4px)',
      borderRadius: 'var(--tile-border-radius, 6px)',
      transition: 'background 0.3s ease',
      position: 'relative'
    }}>
      {selectedHero && isPickForPlayer && reserveCount < 2 ? (
        <div className="db-area-frame db-area-narrow"><div className="db-area-header">Reserve area</div></div>
      ) : null}
      {!opts.hideLabel && <div style={{ fontSize: 'var(--font-md, 0.9rem)', fontWeight: 700, color: 'var(--team-label)', visibility: (selectedHero && isPickForPlayer && reserveCount < 2) ? 'hidden' : 'visible' }}>Reserve</div>}
      {reserveTiles.map((tile, index) => {
        const disabled = !isPickForPlayer || !!tile.hero || reserveCount >= 2;
        const highlightFor = isPickForPlayer ? playerId : null;
        const tapTarget = !!selectedHero && !disabled;
        return <Tile key={tile.id || `${playerId}-reserve-${index}`} tile={tile} onHeroDrop={handleHeroDropToTile} disabled={disabled} highlightFor={highlightFor} onHover={handleTileHover} onUnhover={handleTileUnhover} onTap={(t) => handleTileTap(t, tapTarget)} tapTarget={tapTarget} onShowCard={showHeroCard} />;
      })}
    </div>
  );

  const isPickFor = (playerId) => !!(currentAction && currentAction.type === 'pick' && currentAction.player === playerId && (!actingId || actingId === playerId));

  /* Player sections arranged so players face each other horizontally.
     Reserves are on the outer sides (player1 reserve on left, player2 reserve on right). */
  const renderPlayerSection = (mainTiles, reserveTiles, playerLabel, playerId) => {
    const isPickForPlayer = currentAction && currentAction.type === 'pick' && currentAction.player === playerId && (!actingId || actingId === playerId);
    const mainCount = mainTiles.filter(t => t.hero).length;
    const reserveCount = reserveTiles.filter(t => t.hero).length;

    if (playerId === 'player1') {
      return (
        <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--gap-large, 12px)' }}>
          {/* reserve on outer left */}
          {renderReserveColumn(reserveTiles, playerLabel, playerId, isPickForPlayer, reserveCount)}

          {/* main board */}
          {renderMainGrid(mainTiles, playerLabel, playerId, isPickForPlayer, mainCount)}
        </div>
      );
    } else if (playerId === 'player2') {
      // player2: main then reserve on outer right
      return (
        <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--gap-large, 12px)' }}>
          {/* main board */}
          {renderMainGrid(mainTiles, playerLabel, playerId, isPickForPlayer, mainCount)}

          {/* reserve on outer right */}
          {renderReserveColumn(reserveTiles, playerLabel, playerId, isPickForPlayer, reserveCount)}
        </div>
      );
    } else {
      // player3: main then reserve on outer right
      return (
        <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--gap-large, 12px)' }}>
          {renderMainGrid(mainTiles, playerLabel, playerId, isPickForPlayer, mainCount)}
          {renderReserveColumn(reserveTiles, playerLabel, playerId, isPickForPlayer, reserveCount)}
        </div>
      );
    }
  };

  // onGameEnd from battle
  const handleGameEnd = (winner) => {
    // simple behavior: exit battle and show result
    setInBattle(false);
    if (winner === 'player1' || winner === 'player2' || winner === 'player3') {
      const winnerName = winner === 'player1'
        ? (matchPlayers?.p1 || 'Player 1')
        : (winner === 'player2'
          ? (matchPlayers?.p2 || 'Player 2')
          : (matchPlayers?.p3 || 'Player 3'));
      alert(`${winnerName} wins!`);
    } else {
      alert('Game ended: ' + winner);
    }
  };

  if (inBattle) {
    // Lazy-load Battle (production version with auto-play) instead of BattlePhase
    return (
      <React.Suspense fallback={<div style={{ padding: 20, color: '#fff' }}>Loading battle...</div>}>
        <Battle
          p1Main={p1Main}
          p1Reserve={p1Reserve}
          p2Main={p2Main}
          p2Reserve={p2Reserve}
          onGameEnd={handleGameEnd}
          aiDifficulty={aiDifficulty}
        />
      </React.Suspense>
    );
  }

  // Phone held upright: opponent's board on top, yours below it, hero pool at
  // the bottom within thumb reach. Three-player mode keeps the desktop layout.
  // Instructions shown between the boards and the hero list (both layouts):
  // big plain text, no box. On your ban turn a tapped hero turns into
  // "Ban <hero>?", and tapping that confirms.
  const playerLabelOf = (playerId) => ({ player1: matchPlayers?.p1 || 'Player 1', player2: matchPlayers?.p2 || 'Player 2', player3: matchPlayers?.p3 || 'Player 3' }[playerId] || 'Opponent');
  // Challenge Rival: the clock for each of your picks and bans.
  const challenge = (!spectating && gameState && gameState.challenge) || null;
  const foe = aiDifficulty ? computerById(aiDifficulty) : null;
  const challengeTimer = challenge && challenge.on && foe && currentAction && !finished && currentAction.player === 'player1' ? (
    <ChallengeTimer
      gameId={gameId}
      turn={`draft-${step}-${challenge.burns}`}
      seconds={challengeSeconds(foe.level)}
      rivalName={foe.name}
      onBurn={() => socket && socket.emit('challenge', 'burn')}
      onNormal={() => socket && socket.emit('challenge', 'normal')}
    />
  ) : (finished ? null : duelTimerFor({ clock, state: gameState, names: matchPlayers }));
  const renderInstructions = () => (challengeTimer ? <div className="ct-row">{challengeTimer}{renderInstructionText()}</div> : renderInstructionText());
  const renderInstructionText = () => {
    let hint = null;
    if (canActNow('pick')) hint = selectedHero ? `Tap a glowing slot for ${selectedHero.name}` : (marketTeams ? 'Tap one of your heroes to place' : 'Tap a hero to pick');
    else if (canActNow('ban')) hint = selectedHero ? null : 'Tap a hero to ban';
    else if (currentAction) hint = `${playerLabelOf(currentAction.player)} is ${currentAction.type === 'ban' ? 'banning' : 'picking'}…`;
    return (
      <div className="bv-instruction-area">
        {hint && <div className="bv-instruction">{hint}</div>}
        {selectedHero && canActNow('ban') ? (
          <button className="bv-instruction-btn" onClick={handleBanSelected}>
            <div className="bv-instruction">Ban {selectedHero.name}?</div>
            <div className="bv-instruction-sub">Tap here to confirm</div>
          </button>
        ) : banNotice ? (
          <div className="bv-instruction-sub bv-instruction-notice">{banNotice}</div>
        ) : (
          <div className="bv-instruction-sub">Hold any hero to see its card</div>
        )}
      </div>
    );
  };
  const battleIntro = finished ? (
    <div className="bv-battle-intro"><div className="bv-battle-intro-text">Let the battle begin!</div></div>
  ) : null;
  // Menu (options + forfeit), on the right just above the hero pool, same as in battle.
  const menuButton = (
    <div className="bp-menu-anchor">
      <button className="bp-menu-btn" onClick={() => setMenuOpen(true)} aria-label="Menu" title="Menu"><GearIcon /></button>
    </div>
  );
  const menuModal = menuOpen ? (
    <OptionsModal
      inGame
      onClose={() => setMenuOpen(false)}
      onForfeit={onForfeit && !finished ? () => { setMenuOpen(false); onForfeit(); } : null}
      forfeitLabel={forfeitLabel}
    />
  ) : null;
  const heroCardOverlay = showDetails && focusHero ? (
    <HeroCardOverlay tile={{ hero: focusHero }} onClose={() => setShowDetails(false)} />
  ) : null;

  if (isPhone && gameMode !== 'ffa3') {
    const bottomId = localPlayerId === 'player2' ? 'player2' : 'player1';
    const topId = bottomId === 'player1' ? 'player2' : 'player1';
    const order = portraitTileOrder(bottomId === 'player2');
    const sides = {
      player1: { main: p1Main, reserve: p1Reserve, label: matchPlayers?.p1 || 'Player 1', color: bottomId === 'player1' ? '#8299a8' : '#ad7e72' },
      player2: { main: p2Main, reserve: p2Reserve, label: matchPlayers?.p2 || 'Player 2', color: bottomId === 'player2' ? '#8299a8' : '#ad7e72' },
    };
    // Both boards the same size, so each column sits straight across from
    // the opposing one. Names run up the left edge to save height.
    const renderPortraitSide = (playerId) => {
      const side = sides[playerId];
      const isPick = isPickFor(playerId);
      const mainCount = side.main.filter(t => t.hero).length;
      const reserveCount = side.reserve.filter(t => t.hero).length;
      return (
        <div className="db-portrait-side">
          <div className="db-portrait-row">
            <div className={`bv-side-name db-player-label ${playerId === 'player2' ? 'db-player2' : 'db-player1'}`}>
              <span className="bv-side-name-text">{side.label}</span>
              <span className="bv-side-name-count">{mainCount + reserveCount}/{iceTotals ? iceTotals[playerId] : teamTotal}</span>
            </div>
            {renderMainGrid(side.main, side.label, playerId, isPick, mainCount, { order, hideLabel: true })}
            {renderReserveColumn(side.reserve, side.label, playerId, isPick, reserveCount, { hideLabel: true })}
          </div>
        </div>
      );
    };

    // Five pool cards per row across the screen width.
    const poolScale = Math.max(0.6, Math.min(1.2, ((window.innerWidth - 40) / 5) / 78));

    return (
      <DndProvider backend={HTML5Backend}>
        <div className="draft-board-root draft-portrait">
          {renderPortraitSide(topId)}
          {onExitMatch || priorityKey || (gameMode !== 'ffa3' && !trialRules && gameState?.mapId) ? (
            <div className="db-portrait-middle" ref={portraitMiddleRef}>
              {onExitMatch ? <button className="bv-board-exit" onClick={onExitMatch}>‹ Matches</button> : null}
              <MapBadge mapId={gameMode === 'ffa3' || trialRules || (iceRules && iceRules.plan) ? null : (gameState?.mapId || null)} round={1} inline />
              {priorityKey ? (
                <div className="bp-portrait-sign db-priority-sign" style={signPos ? { left: signPos.left, ...(signPos.top != null ? { top: signPos.top } : null) } : { right: 8 }}>
                  <PriorityArrow direction={priorityKey === topId ? 'up' : 'down'} spinKey={prioritySpin} size={96} />
                </div>
              ) : null}
            </div>
          ) : null}
          {renderPortraitSide(bottomId)}

          {!finished && renderInstructions()}

          {menuButton}
          <div className="db-hero-pool db-portrait-pool" style={{ '--ui-scale': poolScale.toFixed(3) }}>
            {borrowedNote}
            {availableHeroes.map(hero => <HeroCard key={hero.name} hero={hero} borrowed={isBorrowed(hero)} onSelect={handleSelectHero} selected={!!selectedHero && selectedHero.name === hero.name} onShowCard={showHeroCard} noDrag />)}
            {availableHeroes.length === 0 && <div style={{ color: '#9e9e9e', padding: 6 }}>No heroes left</div>}
          </div>

          {heroCardOverlay}
          {trialCard}
          {trialPanel}
          {menuModal}
          {battleIntro}
        </div>
      </DndProvider>
    );
  }

  return (
    <DndProvider backend={HTML5Backend}>
      <MapBadge mapId={gameMode === 'ffa3' || trialRules || (iceRules && iceRules.plan) ? null : (gameState?.mapId || null)} round={1} />
      <div className="draft-board-root" ref={draftRootRef} style={{
        display: 'flex', 
        flexDirection: 'column',
        alignItems: 'center',
        gap: 'var(--gap-medium, 8px)', 
        padding: 'var(--gap-medium, 8px)', 
        color: '#fff', 
        minHeight: '100vh', 
        boxSizing: 'border-box', 
        overflow: 'auto' 
      }}>
        {/* Main content area: boards + ban pile in a row */}
        <div ref={draftRowRef} style={{ 
          display: 'flex', 
          gap: 'var(--gap-medium, 12px)', 
          alignItems: 'flex-start',
          justifyContent: 'center',
          width: '100%'
        }}>
          {/* Center column: players facing each other + hero pool below */}
          <div style={{ 
            display: 'flex', 
            flexDirection: 'column', 
            gap: 'var(--gap-small, 4px)',
            alignItems: 'center'
          }}>
            {/* The two players facing each other */}
            <div 
              ref={boardsContainerRef}
              style={{ 
                display: 'flex', 
                justifyContent: 'center', 
                gap: 'calc(32px * var(--ui-scale, 1))', 
                alignItems: 'flex-start' 
              }}
            >
              {renderPlayerSection(p1Main, p1Reserve, matchPlayers?.p1 || 'Player 1', 'player1')}
              {priorityKey && gameMode !== 'ffa3' ? (
                <div className="db-priority-sign" style={{ alignSelf: 'center', flex: 'none' }}>
                  <PriorityArrow direction={priorityKey === 'player1' ? 'left' : 'right'} spinKey={prioritySpin} size={104} />
                </div>
              ) : null}
              {renderPlayerSection(p2Main, p2Reserve, matchPlayers?.p2 || 'Player 2', 'player2')}
            </div>

            {!finished && renderInstructions()}

            {/* Hero pool below the two boards - anchored to boards width */}
            <div style={{ 
              width: boardsWidth > 0 ? boardsWidth : '100%',
              maxWidth: boardsWidth > 0 ? boardsWidth : '100%',
              marginTop: 'var(--gap-small, 4px)'
            }}>
              {menuButton}
              <div 
                className="db-hero-pool" 
                style={{ 
                  display: 'flex', 
                  flexWrap: 'wrap', 
                  gap: 'var(--gap-small, 4px)', 
                  padding: 'var(--padding-small, 6px)', 
                  background: '#111', 
                  borderRadius: 'var(--tile-border-radius, 6px)', 
                  maxHeight: 'calc(380px * var(--ui-scale, 1))', 
                  overflowY: 'auto',
                  width: '100%',
                  boxSizing: 'border-box'
                }}
              >
                {borrowedNote}
                {availableHeroes.map(hero => <HeroCard key={hero.name} hero={hero} borrowed={isBorrowed(hero)} onHover={handleHeroHover} onUnhover={handleTileUnhover} onSelect={handleSelectHero} selected={!!selectedHero && selectedHero.name === hero.name} onShowCard={showHeroCard} />)}
                {availableHeroes.length === 0 && <div style={{ color: '#9e9e9e', padding: 'var(--padding-small, 6px)' }}>No heroes left</div>}
              </div>
            </div>

            {gameMode === 'ffa3' && (
              <div style={{ marginTop: 'var(--gap-medium, 8px)' }}>
                {renderPlayerSection(p3Main, p3Reserve, matchPlayers?.p3 || 'Player 3', 'player3')}
              </div>
            )}

          </div>

          {/* Right: Ban pile */}
          <div style={{ 
            width: 'calc(200px * var(--ui-scale, 1))', 
            minWidth: 'calc(160px * var(--ui-scale, 1))',
            maxWidth: 'calc(220px * var(--ui-scale, 1))',
            minHeight: 'calc(300px * var(--ui-scale, 1))',
            flexShrink: 1
          }}>
            <BanPile
              bans={bans}
              onBanDrop={(hero) => {
                if (currentAction && currentAction.type === 'ban') {
                  handleBanDrop(hero);
                }
              }}
              active={currentAction && currentAction.type === 'ban' && (!actingId || actingId === currentAction.player)}
              player={currentAction && currentAction.type === 'ban' ? currentAction.player : '—'}
            />
          </div>
        </div>
        {heroCardOverlay}
        {trialCard}
        {trialPanel}
        {menuModal}
        {battleIntro}
      </div>
    </DndProvider>
  );
}

// Load Battle (production version) lazily
const Battle = React.lazy(() => import('./Battle'));