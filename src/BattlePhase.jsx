/*
 * ==================== BOARD LAYOUT REFERENCE ====================
 * Each board is a 3x3 grid stored as a flat array [0..8]:
 *
 *   P1 Board        P2 Board
 *   [0, 1, 2]       [0, 1, 2]
 *   [3, 4, 5]       [3, 4, 5]
 *   [6, 7, 8]       [6, 7, 8]
 *
 * ROW DEFINITIONS (front/middle/back are relative to each player):
 *   P1: Front = [2,5,8], Middle = [1,4,7], Back = [0,3,6]
 *   P2: Front = [0,3,6], Middle = [1,4,7], Back = [2,5,8]
 *
 * COLUMN DEFINITIONS (vertical slices):
 *   Column 0 = [0,1,2], Column 1 = [3,4,5], Column 2 = [6,7,8]
 *
 * PROJECTILE/COLUMN TARGETING:
 *   - Columns mirror across boards (P1 col 0 targets P2 col 0, etc.)
 *   - Example: P1 casting from column [0,1,2] targets P2's [0,1,2]
 *   - Column attacks hit all 3 tiles in the target column
 *   - Projectiles hit front-most occupied tile first (P2: 0, then 1, then 2)
 *
 * VISUAL NOTE: The boards face each other, so P1's front (2,5,8) is
 * closest to P2's front (0,3,6).
 * ================================================================
 */

import { moveCard, DEBUFF_SHAKE } from './battle/cardMotion.js';
import StatNumber, { StatScene } from './battle/StatNumber.jsx';
import RoundTraces from './battle/RoundTraces.jsx';
import { drawStep, tokenOf, boardsOf, followHeroes, traceLines, isMini } from './battle/roundTraces.js';
import React, { useState, useCallback, useEffect, useRef, useMemo } from 'react';
// Track last pulse/emote seen for deduplication
const lastPulseSeenRef = { current: {} };
import { stripBackgroundFromImageData, BG_TRANSPARENCY_TOLERANCE } from './animations/utils';
import { SPELL_CONFIG } from './spellConfigs';
import { getSpellById } from './spells.js';
import { HEROES } from './heroes.js';
import { useMovement } from './movement';
import { getEffectByName } from './effects.js';
import useAnimations from './animations/useAnimations';
import { getAI } from './ai';
import getAssetPath from './utils/assetPath';
import sfxManager from './SfxManager';
import resolveSpellSoundProfile from './utils/spellAudio';
import { getStepDecoder } from '../shared/statePatch.js';
import { recordProgress } from './achievements/achievementsClient.js';
import GameResults from './achievements/GameResults.jsx';
import { COMPUTER_LEVEL_BY_ID, dayKey } from '../shared/dailyChallenges.js';
import MapBadge, { ModeBadge, omenClass } from './maps/MapBadge.jsx';
import ExitButton from './components/ExitButton.jsx';
// Shrine of Omens: gives each battle tile its glow / next-round shading.
const OmenContext = React.createContext(null);

const keyedSpriteCache = new Map();

// Helper to get current UI scale from CSS variable
function getUiScale() {
  if (typeof document === 'undefined') return 1;
  const value = getComputedStyle(document.documentElement).getPropertyValue('--ui-scale');
  return parseFloat(value) || 1;
}

function ChromaKeyImage({ src, alt, style, enabled = false, tolerance = BG_TRANSPARENCY_TOLERANCE }) {
  const rawSrc = getAssetPath(src || '');
  const [resolvedSrc, setResolvedSrc] = useState(rawSrc);

  useEffect(() => {
    if (!rawSrc) {
      setResolvedSrc(rawSrc);
      return;
    }
    if (!enabled) {
      setResolvedSrc(rawSrc);
      return;
    }

    const cacheKey = `${rawSrc}::${tolerance}`;
    const cached = keyedSpriteCache.get(cacheKey);
    if (cached) {
      setResolvedSrc(cached);
      return;
    }

    let cancelled = false;
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.src = rawSrc;
    img.onload = () => {
      if (cancelled) return;
      try {
        const canvas = document.createElement('canvas');
        canvas.width = img.width;
        canvas.height = img.height;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0);
        const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
        stripBackgroundFromImageData(imageData, tolerance);
        ctx.putImageData(imageData, 0, 0);
        const keyedDataUrl = canvas.toDataURL('image/png');
        keyedSpriteCache.set(cacheKey, keyedDataUrl);
        if (!cancelled) setResolvedSrc(keyedDataUrl);
      } catch (e) {
        if (!cancelled) setResolvedSrc(rawSrc);
      }
    };
    img.onerror = () => {
      if (!cancelled) setResolvedSrc(rawSrc);
    };

    return () => {
      cancelled = true;
    };
  }, [rawSrc, enabled, tolerance]);

  return <img src={resolvedSrc} alt={alt} style={style} />;
}

function boardNameToSide(boardName) {
  const name = String(boardName || '').toLowerCase();
  if (name.startsWith('p1')) return 'p1';
  if (name.startsWith('p2')) return 'p2';
  return 'p3';
}

/* --- Icons (copied from DraftBoard.jsx for visual parity) --- */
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

function SwordIcon() {
  return (
    <svg width="10" height="10" viewBox="0 0 14 14" style={{ display: 'inline', marginRight: 2 }}>
      <rect x="6" y="0" width="2" height="10" fill="#e8a87c" />
      <polygon points="4,10 10,10 7,13" fill="#c0a080" />
      <rect x="5" y="10" width="4" height="1" fill="#8b7355" />
    </svg>
  );
}

function StaffIcon() {
  return (
    <svg width="10" height="10" viewBox="0 0 14 14" style={{ display: 'inline', marginRight: 2 }}>
      <rect x="6" y="0" width="2" height="12" fill="#a78bfa" />
      <circle cx="7" cy="2" r="2.5" fill="#ddd6fe" />
      <circle cx="7" cy="13" r="1" fill="#8b5cf6" />
    </svg>
  );
}

function BookIcon() {
  return (
    <svg width="10" height="10" viewBox="0 0 14 14" style={{ display: 'inline', marginRight: 2 }}>
      <path d="M2 1H7V12H2Z" fill="#f59e0b" />
      <path d="M7 1H12V12H7Z" fill="#f97316" />
      <line x1="7" y1="1" x2="7" y2="12" stroke="#d97706" strokeWidth="0.5" />
    </svg>
  );
}

/* Priority sign: a weathered wooden road-sign plank that points at the
   player with priority. It turns the short way when priority changes (with a
   small pulse so it gets noticed) and spins a few times before settling when
   priority is decided by a coin flip (spinKey changes). */
const SIGN_ANGLES = { right: 0, down: 90, left: 180, up: 270 };
const SIGN_SPIN_MS = 1900;
// tieKey changes when priority is handed over (a tie broken, or the switch
// after each round's moves): the sign grows and glows pointing at who had
// it (tieFrom, or where it points now), then swings round to who has it
// now, with a label (tieLabel), so the hand-over can't be missed.
const SIGN_TIE_HOLD_MS = 550;
const SIGN_TIE_MS = 1700;
export function PriorityArrow({ direction = 'left', spinKey = 0, size = 92, tieKey = 0, tieFrom = null, tieLabel = 'Tie! Priority used' }) {
  const target = SIGN_ANGLES[direction] ?? 0;
  const [angle, setAngle] = useState(target);
  const [mode, setMode] = useState('idle'); // idle | pulse | spin
  const angleRef = useRef(target);
  const spinBaseRef = useRef(null); // angle where the current spin began
  const lastSpinKeyRef = useRef(spinKey);
  const lastTieKeyRef = useRef(tieKey);
  const timerRef = useRef(null);
  const startRef = useRef(0);
  useEffect(() => () => { clearTimeout(timerRef.current); clearTimeout(startRef.current); }, []);
  useEffect(() => {
    const cur = angleRef.current;
    let next = cur;
    let nextMode = null;
    let ms = 0;
    if (tieKey !== lastTieKeyRef.current) {
      lastTieKeyRef.current = tieKey;
      // Point at who had priority first (it may have been showing who moved).
      let from = cur;
      if (tieFrom && SIGN_ANGLES[tieFrom] != null) {
        const d0 = ((((SIGN_ANGLES[tieFrom] - cur) % 360) + 540) % 360) - 180;
        from = cur + d0;
      }
      const delta = ((((target - from) % 360) + 540) % 360) - 180;
      const turn = from + (delta === 0 ? 360 : delta + Math.sign(delta || 1) * 360);
      angleRef.current = turn;
      clearTimeout(timerRef.current); clearTimeout(startRef.current);
      setAngle(from);
      setMode('tieHold');
      startRef.current = setTimeout(() => { setAngle(turn); setMode('tie'); }, SIGN_TIE_HOLD_MS);
      timerRef.current = setTimeout(() => setMode('idle'), SIGN_TIE_MS);
      return;
    }
    if (spinKey !== lastSpinKeyRef.current) {
      lastSpinKeyRef.current = spinKey;
      spinBaseRef.current = cur;
      next = cur + 1080 + (((target - cur) % 360) + 360) % 360;
      nextMode = 'spin'; ms = SIGN_SPIN_MS;
    } else if (spinBaseRef.current !== null) {
      // Priority arrived while spinning: land on it without restarting.
      const base = spinBaseRef.current;
      next = base + 1080 + (((target - base) % 360) + 360) % 360;
    } else {
      const delta = ((((target - cur) % 360) + 540) % 360) - 180;
      if (delta === 0) return;
      next = cur + delta;
      nextMode = 'pulse'; ms = 650;
    }
    angleRef.current = next;
    const apply = () => {
      setAngle(next);
      if (nextMode) {
        setMode(nextMode);
        clearTimeout(timerRef.current);
        timerRef.current = setTimeout(() => { spinBaseRef.current = null; setMode('idle'); }, ms);
      }
    };
    if (nextMode === 'spin') {
      // Let the sign be painted where it is first, or there is nothing to spin from.
      clearTimeout(startRef.current);
      startRef.current = setTimeout(apply, 60);
    } else {
      apply();
    }
  }, [target, spinKey, tieKey]);
  const tie = mode === 'tieHold' || mode === 'tie';
  const scale = mode === 'spin' ? 1.4 : tie ? 1.75 : mode === 'pulse' ? 1.22 : 1;
  const turnTime = mode === 'spin' ? `${SIGN_SPIN_MS}ms cubic-bezier(0.12, 0.75, 0.18, 1)`
    : mode === 'tieHold' ? '0.35s cubic-bezier(0.3, 1.6, 0.5, 1)'
    : mode === 'tie' ? `${SIGN_TIE_MS - SIGN_TIE_HOLD_MS - 250}ms cubic-bezier(0.45, 0, 0.2, 1)`
    : '0.55s cubic-bezier(0.3, 1.4, 0.5, 1)';
  const h = Math.round(size * 0.42);
  // Keep the painted word readable: flip it when the sign points leftward.
  const flipText = Math.cos((angle % 360) * Math.PI / 180) < -0.01;
  return (
    <div className={`bp-sign-slot${tie ? ' bp-sign-tie' : ''}`} style={{ width: Math.round(size * 0.72), height: h }}>
      {tie ? <span key={tieKey} className="bp-sign-tie-label">{tieLabel}</span> : null}
      <svg
        className={`bp-sign${mode !== 'idle' ? ' bp-sign-active' : ''}`}
        width={size}
        height={h}
        viewBox="0 0 120 50"
        style={{
          transform: `rotate(${angle}deg) scale(${scale})`,
          transition: `transform ${turnTime}`,
        }}
        aria-label="Priority"
      >
        <defs>
          {/* Rough brush edges for the painted lettering */}
          <filter id="bpSignPaint" x="-10%" y="-30%" width="120%" height="160%">
            <feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="2" seed="7" result="n" />
            <feDisplacementMap in="SourceGraphic" in2="n" scale="1.4" xChannelSelector="R" yChannelSelector="G" result="d" />
            <feTurbulence type="fractalNoise" baseFrequency="2.2" numOctaves="1" seed="3" result="wear" />
            <feColorMatrix in="wear" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 -1.1 1.45" result="wearMask" />
            <feComposite in="d" in2="wearMask" operator="in" />
          </filter>
          <linearGradient id="bpSignWood" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#a8723f" />
            <stop offset="0.45" stopColor="#87562c" />
            <stop offset="1" stopColor="#5e3a1b" />
          </linearGradient>
        </defs>
        {/* plank with a cut point, slightly uneven like hand-sawn wood */}
        <path d="M7 11 Q30 8.5 58 9.5 L90 8 L115 25 L90 42 L58 40.5 Q30 41.5 7 39 Q3 25 7 11 Z"
          fill="url(#bpSignWood)" stroke="#24150a" strokeWidth="2.6" strokeLinejoin="round" />
        {/* top edge catches the light */}
        <path d="M9 13 Q31 10.6 58 11.6 L89 10.2" fill="none" stroke="rgba(255,225,180,0.35)" strokeWidth="1.4" />
        {/* grain */}
        <path d="M12 19 Q40 16.5 70 18 T104 21" fill="none" stroke="#4a2b12" strokeWidth="1" opacity="0.55" />
        <path d="M10 27 Q35 29 62 26.5 T110 26" fill="none" stroke="#4a2b12" strokeWidth="1" opacity="0.5" />
        <path d="M14 34 Q42 32 72 34.5 T98 35" fill="none" stroke="#4a2b12" strokeWidth="1" opacity="0.45" />
        {/* hand-painted lettering */}
        <text
          x="58" y="25"
          transform={flipText ? 'rotate(180 58 25)' : undefined}
          textAnchor="middle"
          dominantBaseline="central"
          textLength="70"
          lengthAdjust="spacingAndGlyphs"
          fontFamily="'Palatino Linotype', Palatino, 'Book Antiqua', Georgia, serif"
          fontWeight="800"
          fontSize="17"
          fill="#efe4cc"
          stroke="#2a180a"
          strokeWidth="0.6"
          paintOrder="stroke"
          filter="url(#bpSignPaint)"
          style={{ letterSpacing: '0.5px' }}
        >PRIORITY</text>
        {/* iron nails */}
        <circle cx="14" cy="17" r="2.3" fill="#2d2a27" stroke="#120c07" strokeWidth="0.8" />
        <circle cx="13.4" cy="16.4" r="0.8" fill="#8d877f" />
        <circle cx="14" cy="33" r="2.3" fill="#2d2a27" stroke="#120c07" strokeWidth="0.8" />
        <circle cx="13.4" cy="32.4" r="0.8" fill="#8d877f" />
      </svg>
    </div>
  );
}

function EffectsColumn({ tileId, effects = [], effectPrecast = null, onEffectHover = null, onEffectOut = null }) {
  const visibleEffects = Array.isArray(effects) ? effects.filter(e => e && !e._hidden) : [];
  return (
    <div className="db-effects-column">
      {Array.from({ length: 4 }).map((_, i) => {
        const ef = visibleEffects[i];
        const highlight = effectPrecast && (effectPrecast.effectIndex === i || (ef && effectPrecast.effectName && ef.name === effectPrecast.effectName));
        // Prefer explicit image path on the effect object; otherwise try a .webp
        // derived from the effect name (keep casing as provided).
        const derivedName = ef && ef.name ? ef.name.replace(/\s+/g, '') : null;
        const src = ef && ef.image ? getAssetPath(ef.image) : (derivedName ? getAssetPath(`/images/effects/${derivedName}.webp`) : null);
        return (
          <div
            key={`${tileId}-effect-${i}`}
            data-fx={ef && ef.fx ? ef.fx : undefined}
            className={`db-effect-slot${highlight ? ' db-effect-precast' : ''}${ef ? '' : ' db-effect-slot-empty'}`}
            style={{ background: ef ? '#1a1a1a' : '#f5f5f5', color: ef ? '#fff' : '#bbb', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
          >
            {ef ? (
              src ? (
                <img
                  src={src}
                  alt={ef.name}
                  style={{ width: 20, height: 20 }}
                  onError={e => { e.currentTarget.style.display = 'none'; }}
                  onMouseEnter={() => onEffectHover && onEffectHover(ef)}
                  onMouseLeave={() => onEffectOut && onEffectOut(ef)}
                />
              ) : (ef.name || 'E')
            ) : '—'}
            {/* If image fails to load it will be hidden by onError; show name fallback */}
            {ef && (!src) ? (ef.name || 'E') : null}
          </div>
        );
      })}
    </div>
  );
}

// JS-driven sprite animator for grid or strip sprite sheets.
function SpellSprite({ spellId, cfg, frameMs = 600 }) {
  const { file, frames = 1, frameWidth = 96, frameHeight = 96, cols = 1, rows = 1, maxDisplaySize = 96 } = cfg || {};
  const canvasRef = useRef(null);
  const imgRef = useRef(null);
  const frameCanvasesRef = useRef([]);
  const [framesLoaded, setFramesLoaded] = useState(false);

  useEffect(() => {
    const img = new Image();
    imgRef.current = img;
    img.crossOrigin = 'anonymous';
    img.src = getAssetPath(file || `/images/spells/${spellId}.webp`);
    setFramesLoaded(false);
    img.onload = () => {
      const sw = img.width;
      const sh = img.height;
      const c = Math.max(1, cols);
      const r = Math.max(1, rows);
      // Frame size comes from the image itself (sheet size / grid), so the
      // shipped sheets can be any size. frameWidth/frameHeight only matter
      // for a single-frame image with no grid.
      const inferredFrameW = (c > 1 || !(frameWidth > 0)) ? Math.round(sw / c) : Math.min(frameWidth, sw);
      const inferredFrameH = (r > 1 || !(frameHeight > 0)) ? Math.round(sh / r) : Math.min(frameHeight, sh);
      const total = Math.min(frames, c * r);

      const tempCanv = document.createElement('canvas');
      const tctx = tempCanv.getContext('2d');
      frameCanvasesRef.current = [];

      for (let fi = 0; fi < total; fi++) {
        const sx = (fi % c) * inferredFrameW;
        const sy = Math.floor(fi / c) * inferredFrameH;
        tempCanv.width = inferredFrameW;
        tempCanv.height = inferredFrameH;
        tctx.clearRect(0,0,tempCanv.width,tempCanv.height);
        tctx.drawImage(img, sx, sy, inferredFrameW, inferredFrameH, 0, 0, inferredFrameW, inferredFrameH);
          try {
          const id = tctx.getImageData(0,0,inferredFrameW,inferredFrameH);
          stripBackgroundFromImageData(id, BG_TRANSPARENCY_TOLERANCE);
          tctx.putImageData(id, 0, 0);
        } catch (e) {
          // ignore if security prevents pixel access
        }

        const displayScale = Math.min(1, (maxDisplaySize || 128) / inferredFrameW);
        const dw = Math.max(24, Math.round(inferredFrameW * displayScale));
        const dh = Math.max(24, Math.round(inferredFrameH * displayScale));
        const fcan = document.createElement('canvas');
        fcan.width = dw; fcan.height = dh;
        const fctx = fcan.getContext('2d');
        fctx.imageSmoothingEnabled = false;
        fctx.clearRect(0,0,dw,dh);
        fctx.drawImage(tempCanv, 0, 0, inferredFrameW, inferredFrameH, 0, 0, dw, dh);
        frameCanvasesRef.current.push(fcan);
      }

      const visible = canvasRef.current;
      if (visible && frameCanvasesRef.current.length) {
        const f0 = frameCanvasesRef.current[0];
        visible.width = f0.width; visible.height = f0.height;
        const vctx = visible.getContext('2d');
        vctx.clearRect(0,0,visible.width,visible.height);
        vctx.drawImage(f0, 0, 0);
        setFramesLoaded(true);
      }
    };
  }, [file, frameWidth, frameHeight, cols, rows, frames, maxDisplaySize, spellId]);

  useEffect(() => {
    if (!framesLoaded) return;
    if (!frameCanvasesRef.current || !frameCanvasesRef.current.length) return;
    const total = frameCanvasesRef.current.length;
    let idx = 0;
    const visible = canvasRef.current;
    const iv = setInterval(() => {
      idx += 1;
      if (idx >= total) { clearInterval(iv); return; }
      const f = frameCanvasesRef.current[idx];
      if (visible && f) {
        const vctx = visible.getContext('2d');
        if (visible.width !== f.width || visible.height !== f.height) { visible.width = f.width; visible.height = f.height; }
        vctx.clearRect(0,0,visible.width,visible.height);
        vctx.drawImage(f, 0, 0);
      }
    }, frameMs);
    return () => clearInterval(iv);
  }, [frameMs, framesLoaded]);

  return <canvas ref={canvasRef} className="bp-spell-sprite" style={{ background: 'transparent' }} />;
}

function SmallTile({ tile, movement, player, index, isReserve = false, events = [], effectPrecastMap = null, onHoverTile = null, onUnhoverTile = null, onEffectHover = null, onEffectOut = null, onTileWheel = null, onShowCard = null }) {
  const omenFor = React.useContext(OmenContext);
  const omen = (!isReserve && omenFor) ? omenFor(player, index) : '';
  const isEmpty = !tile || !tile.hero;
  const isMineTile = !!(isEmpty && tile && tile._tileState === 'mine');
  const token = tile && tile.id ? tile.id : (isReserve ? `${player}:reserve:${index}` : `${player}:${index}`);
  const boardToken = isReserve ? `${player}:reserve:${index}` : `${player}:${index}`;
  const draggable = movement?.canDrag ? movement.canDrag({ ...tile, player }) : false;
  const canDragHero = !!(draggable && tile && tile.hero && !tile._dead);
  const [hover, setHover] = useState(false);
  const effectPrecast = effectPrecastMap ? effectPrecastMap[boardToken] : null;

  // Tap-to-move during the movement phase; otherwise a tap shows the hero's details.
  const tapSelected = !!(movement?.selected && movement.selected.token === token);
  const tapTarget = !!(movement?.selected && movement.selected.side === player && movement.selected.token !== token);
  const tapClasses = `${tapSelected ? 'bp-tile-tap-selected' : ''} ${tapTarget ? 'bp-tile-tap-target' : ''}`;
  const canShowCard = !!(onShowCard && tile && tile.hero && !tile._dead);
  const handleTap = () => {
    if (movement?.onTapTile && movement.onTapTile(token, { ...(tile || {}), player })) return;
    if (canShowCard) { onShowCard(tile, player, index, isReserve); return; }
    if (onHoverTile) onHoverTile(tile, player, index);
  };
  // Holding a hero always opens its card, even mid-move, and even once it
  // has died (a tap on a dead hero does what it did before).
  const longPress = useLongPress(() => { if (onShowCard && tile && tile.hero) onShowCard(tile, player, index, isReserve); });
  const nativeDraggable = draggable && !isPhoneViewport(); // a hold would start a drag on phones

  if (isEmpty) {
    return (
      <div className={`bp-tile-row ${omen}`}>
        <div
          className={`db-tile db-tile-empty ${hover ? 'db-tile-can-drop' : ''} ${tapClasses}`}
          data-token={token}
          data-board-token={boardToken}
          draggable={nativeDraggable}
          onDragStart={e => movement?.onDragStart && movement.onDragStart(e, token)}
          onDragOver={e => { movement?.onDragOver && movement.onDragOver(e); e.preventDefault(); }}
          onDragEnter={e => { setHover(true); e.preventDefault(); onHoverTile && onHoverTile(tile, player, index); }}
          onDragLeave={e => { setHover(false); onUnhoverTile && onUnhoverTile(); }}
          onDrop={e => { setHover(false); movement?.onDrop && movement.onDrop(e, token); }}
          title={isMineTile ? 'Mine' : undefined}
          onMouseEnter={() => { setHover(true); onHoverTile && onHoverTile(tile, player, index); }}
          onMouseLeave={() => { setHover(false); onUnhoverTile && onUnhoverTile(); }}
          onWheel={e => { onTileWheel && onTileWheel(e); }}
          onClick={handleTap}
        >
          {isMineTile ? (
            <div className="db-tile-empty-text" style={{ textAlign: 'center' }}>
              <div style={{ fontSize: 14 }}>Mine</div>
              <div style={{ fontSize: 11, color: '#ff9800', marginTop: 4 }}>Explosive</div>
            </div>
          ) : null}
        </div>
        <EffectsColumn tileId={token} effects={[]} effectPrecast={null} />
      </div>
    );
  }

  const isDead = tile && tile._dead;
  if (isDead) {
    const name = tile.hero?.name || 'Unknown';
    const token = tile && tile.id ? tile.id : `${player}:${index}`;
    return (
      <div className={`bp-tile-row ${omen}`}>
        <div
          className={`db-tile db-tile-dead ${hover ? 'db-tile-can-drop' : ''} ${tapClasses}`}
          data-token={token}
          data-board-token={boardToken}
          draggable={nativeDraggable}
          onDragStart={e => movement?.onDragStart && movement.onDragStart(e, token)}
          onDragOver={e => { movement?.onDragOver && movement.onDragOver(e); e.preventDefault(); }}
          onDragEnter={e => { setHover(true); e.preventDefault(); onHoverTile && onHoverTile(tile, player, index); }}
          onDragLeave={e => { setHover(false); onUnhoverTile && onUnhoverTile(); }}
          onDrop={e => { setHover(false); movement?.onDrop && movement.onDrop(e, token); }}
          title={`Dead: ${name}`}
          onMouseEnter={() => { setHover(true); onHoverTile && onHoverTile(tile, player, index); }}
          onMouseLeave={() => { setHover(false); onUnhoverTile && onUnhoverTile(); }}
          onWheel={e => { onTileWheel && onTileWheel(e); }}
          onClick={handleTap}
          {...longPress}
        >
          {tile.hero?.image ? (
            <img className="db-tile-dead-art" src={getAssetPath(tile.hero.image)} alt="" draggable={false} />
          ) : null}
          <div className="db-tile-dead-tint" />
          <div className="db-tile-name db-tile-dead-name">{name}</div>
        </div>
        <EffectsColumn tileId={token} effects={[]} />
      </div>
    );
  }

  const name = tile.hero?.name || (tile && tile.name) || 'Unknown';
  // derive runtime stats: prefer runtime fields, fall back to hero base stats
  const base = tile.hero || {};
  const hp = tile.currentHealth != null ? tile.currentHealth : (base.health != null ? base.health : null);
  const armor = tile.currentArmor != null ? tile.currentArmor : (base.armor != null ? base.armor : null);
  const energy = tile.currentEnergy != null ? tile.currentEnergy : (base.energy != null ? base.energy : 0);
  const speed = tile.currentSpeed != null ? tile.currentSpeed : (base.speed != null ? base.speed : 0);
  // Display runtime remaining casts if available (tile._castsRemaining).
  // Fall back to the hero's configured base casts from `heroes.js` if not present.
  const spellCasts = {
    front: (tile && tile._castsRemaining && typeof tile._castsRemaining.front === 'number') ? tile._castsRemaining.front : (base?.spells?.front?.casts ?? 0),
    middle: (tile && tile._castsRemaining && typeof tile._castsRemaining.middle === 'number') ? tile._castsRemaining.middle : (base?.spells?.middle?.casts ?? 0),
    back: (tile && tile._castsRemaining && typeof tile._castsRemaining.back === 'number') ? tile._castsRemaining.back : (base?.spells?.back?.casts ?? 0),
  };
  const effects = tile.effects || [];
  const uiScale = getUiScale();
  const spriteOffsetY = Number.isFinite(tile?.hero?.spriteOffsetY) ? tile.hero.spriteOffsetY : 0;
  const spriteOffsetYPx = Number.isFinite(tile?.hero?.spriteOffsetYPx) ? tile.hero.spriteOffsetYPx : 0;
  const spriteScale = Number.isFinite(tile?.hero?.spriteScale) ? tile.hero.spriteScale : 1;
  const spriteFit = tile?.hero?.spriteFit || 'cover';
  const useChromaKey = !!tile?.hero?.spriteChromaKey;
  const spriteTransforms = [];
  if (spriteOffsetY) spriteTransforms.push(`translateY(${spriteOffsetY}%)`);
  if (spriteOffsetYPx) spriteTransforms.push(`translateY(${Math.round(spriteOffsetYPx * uiScale)}px)`);
  if (spriteScale !== 1) spriteTransforms.push(`scale(${spriteScale})`);
  const precastScale = (() => {
    const ev = (events || []).find(e => e && e.kind === 'precast' && typeof e.scale === 'number');
    return ev && typeof ev.scale === 'number' ? ev.scale : 1;
  })();
  // Numbers floating over the stat they change (see StatNumber).
  const floatsOf = (kinds) => (events || []).filter((e) => e && kinds.includes(e.kind)).map((e, i) => ({
    id: e.id || `${e.kind}:${e.amount}:${i}`,
    amount: e.kind === 'damage' ? -Math.abs(Number(e.amount || 0)) : Number(e.amount || 0),
    minus: e.kind === 'damage',
  }));
  const floats = { health: floatsOf(['damage', 'heal']), energy: floatsOf(['energy']) };
  const hideCasterSprite = !!((events || []).some(ev => ev && ev.kind === 'hide-caster'));

    return (
    <div className={`bp-tile-row ${omen}`}>
      <div
        className={`db-tile db-tile-occupied ${canDragHero ? 'db-tile-can-drag' : ''} ${hover ? 'db-tile-highlight-over' : ''} ${((events||[]).some(ev=>ev.kind==='cast' || ev.kind==='precast')) ? 'bp-cast-glow' : ''} ${((events||[]).some(ev=>ev.kind==='heal')) ? 'bp-heal-glow' : ''} ${((events||[]).some(ev=>ev.kind==='effect-glow')) ? 'bp-effect-glow' : ''} ${((events||[]).some(ev=>ev.kind==='augment-glow')) ? 'bp-augment-glow' : ''} ${tapClasses}`}
        data-token={token}
        data-board-token={boardToken}
        draggable={nativeDraggable}
        onDragStart={e => movement?.onDragStart && movement.onDragStart(e, token)}
        onDragOver={e => { movement?.onDragOver && movement.onDragOver(e); e.preventDefault(); }}
        onDragEnter={e => { setHover(true); onHoverTile && onHoverTile(tile, player, index); }}
        onDragLeave={e => { setHover(false); onUnhoverTile && onUnhoverTile(); }}
        onDrop={e => { setHover(false); movement?.onDrop && movement.onDrop(e, token); }}
        onMouseEnter={() => { setHover(true); onHoverTile && onHoverTile(tile, player, index); }}
        onMouseLeave={() => { setHover(false); onUnhoverTile && onUnhoverTile(); }}
        onWheel={e => { onTileWheel && onTileWheel(e); }}
          onClick={handleTap}
        {...longPress}
        title={name}
        style={{ position: 'relative', '--bp-cast-scale': precastScale }}
      >
        <>
          <div className="db-tile-stats" style={{ zIndex: 6 }}>
            <div className="db-stat" data-stat="health"><HeartIcon /><StatNumber value={hp} who={name} floats={floats.health} /></div>
            <div className="db-stat" data-stat="armor"><ShieldIcon /><StatNumber value={armor} who={name} showChange /></div>
            <div className="db-stat" data-stat="speed"><ShoeIcon /><StatNumber value={speed} who={name} showChange /></div>
            <div className="db-stat" data-stat="energy"><LightningIcon /><StatNumber value={energy} who={name} floats={floats.energy} /></div>
          </div>

          <div className="db-spell-counters" style={{ zIndex: 6 }}>
            <div className="db-spell-item" data-stat="front" title={base?.spells?.front?.name || 'Front spell'}>
              <SwordIcon /><StatNumber value={spellCasts.front} who={name} />
            </div>

            <div className="db-spell-item" data-stat="middle" title={base?.spells?.middle?.name || 'Middle spell'}>
              <StaffIcon /><StatNumber value={spellCasts.middle} who={name} />
            </div>

            <div className="db-spell-item" data-stat="back" title={base?.spells?.back?.name || 'Back spell'}>
              <BookIcon /><StatNumber value={spellCasts.back} who={name} />
            </div>
          </div>

          {/* hero background image (full tile, behind overlays) */}
          {tile.hero && tile.hero.image ? (
            <ChromaKeyImage
              src={tile.hero.image}
              alt={name}
              enabled={useChromaKey}
              tolerance={72}
              style={{
                position: 'absolute',
                left: 0,
                top: 0,
                width: '100%',
                height: '100%',
                objectFit: spriteFit,
                objectPosition: 'center',
                transform: spriteTransforms.length ? spriteTransforms.join(' ') : 'none',
                background: 'transparent',
                borderRadius: 6,
                zIndex: 0,
                opacity: hideCasterSprite ? 0 : 1,
              }}
            />
          ) : null}

          {/* Monster type is shown only on the expanded hero card. */}

          <div className="db-tile-name" style={{ zIndex: 6 }}>
            <div style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
              <div className="db-tile-hero" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <div style={{ color: '#111', textShadow: 'none', fontWeight: 700 }}>{name}</div>
              </div>
            </div>
          </div>

          {/* animation overlays (transient) */}
            {(events || []).map((ev, ei) => {
            const key = ev && ev.id ? `ev-${ev.id}` : `ev-${player}-${index}-${ei}`;
            const computePos = (effectIndex) => {
              // Map effect slot 0..3 to top-left, top-right, bottom-left, bottom-right
              switch (effectIndex) {
                case 0: return { left: '30%', top: '30%' };
                case 1: return { left: '70%', top: '30%' };
                case 2: return { left: '30%', top: '70%' };
                case 3: return { left: '70%', top: '70%' };
                default: return { left: '50%', top: '46%' };
              }
            };
            if (ev.kind === 'spell') {
              const spellId = (ev.spellId || 'unknown');
              // try direct match; otherwise find a config key that contains the spellId
              let cfg = SPELL_CONFIG[spellId] || null;
              if (!cfg) {
                const foundKey = Object.keys(SPELL_CONFIG).find(k => k.toLowerCase().includes((spellId || '').toLowerCase()));
                if (foundKey) cfg = SPELL_CONFIG[foundKey];
              }
              if (!cfg) cfg = { file: getAssetPath(`/images/spells/${spellId}.webp`), frames: 1, frameWidth: 96, frameHeight: 96, cols: 1, rows: 1, maxDisplaySize: 96 };
              return <SpellSprite key={key} spellId={spellId} cfg={cfg} frameMs={600 / PLAY_SPEED_NOW} />;
            }
            if (ev.kind === 'effect') {
              return <div key={key} className="bp-effect-badge">{ev.name}</div>;
            }
            if (ev.kind === 'cast') {
              return <div key={key} className="bp-cast-badge">{ev.spellId || 'Cast'}</div>;
            }
            if (ev.kind === 'miss') {
              const pos = (typeof ev.effectIndex === 'number') ? computePos(ev.effectIndex) : computePos(ei % 4);
              return <div key={key} className="bp-float" style={{ color: '#cfd8dc', left: pos.left, top: pos.top, fontWeight: 800 }}>MISS</div>;
            }
              return null;
          })}

        </>
      </div>

      <EffectsColumn tileId={token} effects={effects} effectPrecast={effectPrecast} onEffectHover={onEffectHover} onEffectOut={onEffectOut} />
    </div>
  );
}

function BoardGrid({ label, tiles = [], movement, player, isReserve = false, isEliminated = false, isActive = false, eventsMap = {}, effectPrecastMap = {}, onHoverTile = null, onUnhoverTile = null, onEffectHover = null, onEffectOut = null, onTileWheel = null, order = null, onShowCard = null, hideLabel = false }){
  const playerClass = player === 'p2' ? 'db-player2' : 'db-player1';
  return (
    <div
      data-guide={`board-${player}${isReserve ? '-reserve' : ''}`}
      className={`db-side-${player}${isEliminated ? ' db-board-eliminated' : ''}`}
      style={{
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        gap: 8,
        borderRadius: 12,
        // No green "active side" frame: whose turn it is shows in the instruction spot.
      }}
    >
      {!hideLabel && (
        <div className={`db-player-label ${playerClass}`}>
          {isReserve ? 'Reserve' : label}
        </div>
      )}
      {isReserve ? (
        <div className="db-reserve-column">
          {(tiles || []).slice(0,2).map((t, i) => {
            const reserveKey = `${player}:reserve:${i}`;
            const ev = eventsMap && eventsMap[reserveKey];
            const vkey = `${player}:reserve:${i}`;
            return <SmallTile key={t && t.id ? t.id : `${player}:reserve:${i}`} tile={t} movement={movement} player={player} index={i} isReserve={isReserve} events={ev} effectPrecastMap={effectPrecastMap} onHoverTile={onHoverTile} onUnhoverTile={onUnhoverTile} onEffectHover={onEffectHover} onEffectOut={onEffectOut} onTileWheel={onTileWheel} onShowCard={onShowCard} />
          })}
        </div>
      ) : (
        <div className="db-main-grid">
          {(order || tiles.map((_, i) => i)).map((i) => {
            const t = tiles[i];
            const key = `${player}:${i}`;
            const ev = eventsMap && eventsMap[key];
            return <SmallTile key={t && t.id ? t.id : key} tile={t} movement={movement} player={player} index={i} isReserve={isReserve} events={ev} effectPrecastMap={effectPrecastMap} onHoverTile={onHoverTile} onUnhoverTile={onUnhoverTile} onEffectHover={onEffectHover} onEffectOut={onEffectOut} onTileWheel={onTileWheel} onShowCard={onShowCard} />
          })}
        </div>
      )}
    </div>
  );
}

import { executeRound } from './battleEngine';
import { indexToColumn, indexToRow, columnIndicesForBoard } from './targeting';
import { usePhonePortrait, portraitTileOrder, isPhonePortraitViewport, isPhoneViewport } from './phoneLayout.js';
import { useFitTileSize } from './useFitTileSize.js';
import { castNotes, survivedNote } from './battle/castNotes.js';
import { reduceCombatLog, CombatLogLine, latestEventIndex, aimPhrase, LogTapContext, LogDetailContext, loadSavedCombatLog, saveCombatLog, loadSavedCombatSeen } from './combatLog.jsx';
import { HeroCardOverlay, useLongPress } from './HeroCardOverlay.jsx';
import { getPlayMode, getPlaySpeed, onPlaybackSettingsChange, useLogDetail, setLogDetail, useSpellTraces, FAST_PLAY_SPEED, FAST_PLAY_HOLD_MS, getTowerFastPlay, setTowerFastPlay } from './playbackSettings.js';
import OptionsModal, { GearIcon } from './OptionsModal.jsx';
import { registerBugContext } from './bugReport/bugReport.js';
import { UPRIGHT_ART } from './animations/uprightArt.js';
import GuidePanel from './trial/GuidePanel.jsx';
import { marksFor } from './trial/boardMarks.js';
import { isTieLessonDue, markTieLessonSeen, tieLessonSteps } from './trial/tieLesson.js';
import { decideMove as simDecideMove } from './ai/playAnySide.js';
import { markTrialDone, noteGameFinished } from './experience.js';
import { useGameRelay, relayStep, describeGame } from './online/gameRelay.js';
import { noteRivalBeaten, beatenLevels } from './ai/rivalLadder.js';
import ChallengeTimer from './challenge/ChallengeTimer.jsx';
import { duelTimerFor } from './challenge/DuelTimer.jsx';
import { challengeSeconds } from '../shared/challenge.js';
import { computerById } from './ai/computers.js';
import { BATTLE_INTRO, BATTLE_GO_SWIPE, BATTLE_GO_AUTO, MOVE_STEP_PHONE, MOVE_STEP_DESKTOP } from './trial/trialScript.js';

// Current battle play speed, read by sprite animations rendered outside BattlePhase.
let PLAY_SPEED_NOW = 1;

// Two gold arrows, in the same style as the gear.
function FastForwardIcon({ size = 28 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 26 26" aria-hidden="true">
      <defs>
        <linearGradient id="bv-ff-fill" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#ffd27a" />
          <stop offset="0.55" stopColor="#e39a32" />
          <stop offset="1" stopColor="#9a5a1c" />
        </linearGradient>
      </defs>
      <g fill="url(#bv-ff-fill)" stroke="#3b2208" strokeWidth="1.1" strokeLinejoin="round">
        <path d="M2 5 L13 13 L2 21 Z" />
        <path d="M12 5 L23 13 L12 21 Z" />
      </g>
    </svg>
  );
}

// Spell pictures already asked for (kept so the browser holds them in cache).
const PRELOADED_SPELL_ART = new Map();
function preloadSpellArt(animName) {
  const cfg = animName ? SPELL_CONFIG[animName] : null;
  if (!cfg || !cfg.file || PRELOADED_SPELL_ART.has(cfg.file)) return;
  try {
    const img = new Image();
    img.src = getAssetPath(cfg.file);
    PRELOADED_SPELL_ART.set(cfg.file, img);
  } catch (e) { /* not in a browser */ }
}
const PRELOADED_HEROES = new Set();
function preloadHeroSpellArt(hero) {
  if (!hero || !hero.spells) return;
  const heroKey = hero.id || hero.name;
  if (heroKey && PRELOADED_HEROES.has(heroKey)) return;
  if (heroKey) PRELOADED_HEROES.add(heroKey);
  ['front', 'middle', 'back'].forEach(slot => {
    const id = hero.spells[slot] && hero.spells[slot].id;
    const def = id ? getSpellById(id) : null;
    if (!def) return;
    preloadSpellArt(def.animation);
    preloadSpellArt(def.animationSecondary);
  });
  preloadSpellArt((getSpellById('basicAttack') || {}).animation);
}

// Does nothing while sound effects are off.
function preloadHeroSounds(hero) {
  if (!hero || !hero.spells) return;
  const ids = ['front', 'middle', 'back'].map(slot => hero.spells[slot] && hero.spells[slot].id);
  const defs = [...ids, 'basicAttack'].map(id => (id ? getSpellById(id) : null)).filter(Boolean);
  sfxManager.preload(defs.flatMap(def => [resolveSpellSoundProfile(def).soundFile, resolveSpellSoundProfile(def, null, 'secondary').soundFile])
    .filter(Boolean).map(getAssetPath));
}

// The two ends of a line of tile centers (a row or column), whichever way
// the boards are laid out: bottom to top when the line stands upright (rows
// on desktop), left to right when it lies flat (rows on a phone).
function lineEnds(points) {
  const pts = (points || []).filter(Boolean);
  if (!pts.length) return { start: null, end: null };
  const xs = pts.map(p => p.x);
  const ys = pts.map(p => p.y);
  const upright = (Math.max(...ys) - Math.min(...ys)) >= (Math.max(...xs) - Math.min(...xs));
  const start = pts.reduce((b, p) => (upright ? p.y > b.y : p.x < b.x) ? p : b);
  const end = pts.reduce((b, p) => (upright ? p.y < b.y : p.x > b.x) ? p : b);
  return { start, end };
}
// Which way an attack on a line of tiles faces: from the caster toward the
// line, snapped to the nearest quarter turn (right, down, left, up).
function sweepAimDeg(from, start, end) {
  if (!from || !start || !end) return null;
  const mid = { x: (start.x + end.x) / 2, y: (start.y + end.y) / 2 };
  const dx = mid.x - from.x;
  const dy = mid.y - from.y;
  if (Math.hypot(dx, dy) < 2) return null;
  return Math.abs(dx) >= Math.abs(dy) ? (dx >= 0 ? 0 : 180) : (dy >= 0 ? 90 : -90);
}

export default function BattlePhase({ clock = null, gameId = null, gameState, socket, onGameEnd, onBattleVisualComplete = null, disableBackgroundFastForward = false, aiDifficulty = null, autoPlay: autoPlayProp, localSide = null, matchPlayers = null, showReturnToMenu = true, battleSpeedMultiplier = 1, towerLevel = null, asyncDuel = false, onExitMatch = null, logKey = null, mainMenu = null, onForfeit = null, trial = false, guide = null, resultMode = null, simulation = null, spectating = false, relayKind = null, modeBadge = null, exitLabel = 'Matches', forfeitLabel = null }){
  // Friends can watch this battle (see online/gameRelay.js); not simulations
  // or someone else's game being watched.
  const relayOn = !spectating && !simulation;
  const relayOnRef = useRef(relayOn);
  relayOnRef.current = relayOn;
  const relayInfo = useMemo(() => describeGame({ aiDifficulty, trial, towerLevel, asyncDuel, story: relayKind === 'story', matchPlayers, localSide, gameMode: (gameState && gameState.gameMode) || 'classic' }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [aiDifficulty, trial, towerLevel, asyncDuel, relayKind, JSON.stringify(matchPlayers || null), localSide, gameState && gameState.gameMode]);
  useGameRelay(relayOn, relayInfo, gameState);
  // simulation: { level, moveTimeMs } - the computer plays both sides (the
  // rest of a forfeited game), straight through, nothing recorded.
  // Trial by Fire: explain rounds before the first one starts, and the first
  // move between rounds.
  // In a duel (logKey set) each is shown once, even across visits.
  // guide (Trial by Ice): { intro: steps before the first round, move: the
  // step for the first move, ties: explain the first tie }, instead of Trial by Fire's.
  const guided = trial || !!guide;
  const trialSeen = (what) => {
    if (!guided) return true;
    if (what === 'intro' && guide && !(guide.intro && guide.intro.length)) return true;
    if (!logKey) return false;
    try { return localStorage.getItem(`bv-trial-${what}:${logKey}`) === '1'; } catch (e) { return false; }
  };
  const markTrialSeen = (what) => {
    if (!logKey) return;
    try { localStorage.setItem(`bv-trial-${what}:${logKey}`, '1'); } catch (e) { /* ignore */ }
  };
  const [trialIntroIdx, setTrialIntroIdx] = useState(0);
  const [trialIntroDone, setTrialIntroDoneState] = useState(() => trialSeen('intro'));
  const [trialMoveShown, setTrialMoveShownState] = useState(() => trialSeen('move'));
  const setTrialIntroDone = (v) => { if (v) { markTrialSeen('intro'); if (trial) markTieLessonSeen(); } setTrialIntroDoneState(v); };
  const setTrialMoveShown = (v) => { if (v) markTrialSeen('move'); setTrialMoveShownState(v); };
  // The guide's board anchors name player 1's boards; flip them when this
  // player is player 2.
  const guideAnchor = (a) => (localSide === 'p2' && a
    ? (Array.isArray(a) ? a : [a]).map((x) => String(x).replace(/board-p([12])/g, (m, d) => `board-p${d === '1' ? '2' : '1'}`))
    : a);
  // The first tie after Trial by Ice's 3v2 is explained when it happens: the
  // cast waits until the player has read it.
  const [tieLesson, setTieLesson] = useState(null); // { steps, idx, done }
  const explainTie = async (cast) => {
    // League (chess clock) and betting (time limits) play sped up: no time to read.
    if (spectating || simulation || battleSpeedMultiplier !== 1 || (guide && !guide.ties) || !isTieLessonDue()) return;
    const other = (cast.why.order.tiedWith || []).find((t) => boardNameToSide(t.boardName) !== boardNameToSide(cast.caster.boardName));
    const nameOf = (t) => { const w = t && tokenWho({ board: t.boardName, index: t.index }); return (w && (w.name || w)) || null; };
    const first = nameOf(cast.caster); const second = nameOf(other);
    if (!first || !second) return;
    markTieLessonSeen();
    await new Promise((resolve) => setTieLesson({ steps: tieLessonSteps(first, second, `${boardNameToSide(cast.caster.boardName)}:${cast.caster.index}`), idx: 0, done: resolve }));
    setTieLesson(null);
  };
  // A duel's round replay waits while the guide explains rounds.
  useEffect(() => {
    if (!socket || typeof socket.setHold !== 'function') return undefined;
    socket.setHold(!trialIntroDone);
    return () => socket.setHold(false);
  }, [socket, trialIntroDone]);
  const [menuOpen, setMenuOpen] = useState(false);
  const autoPlay = (typeof autoPlayProp === 'boolean') ? autoPlayProp : !!aiDifficulty;
  const normalizedBattleSpeed = Math.max(1, Number(battleSpeedMultiplier || 1));
  // Playback: play mode (full / smart manual, auto) and speed from the settings.
  // Manual stepping needs this client to pace the steps, so live online
  // matches against another person always play automatically. Duels replay
  // each round separately for each player, so they can step by hand.
  // Fast play (the ⏩ button): plays straight through at FAST_PLAY_SPEED,
  // without sound effects, whatever the settings say. Tap again for the
  // settings' pace. It lasts for this battle; in the Tower it stays on.
  const keepsFastPlay = towerLevel != null && !simulation && !spectating;
  const [fastPlay, setFastPlay] = useState(() => keepsFastPlay && getTowerFastPlay());
  const fastPlayRef = useRef(fastPlay);
  const [playMode, setPlayModeState] = useState(() => (fastPlay ? 'auto' : getPlayMode()));
  const logDetail = useLogDetail();
  const playModeRef = useRef(playMode);
  // The forfeit simulation plays at its own speed, whatever the settings say.
  const playSpeedRef = useRef(simulation ? (simulation.playSpeed || 4) : (fastPlay ? FAST_PLAY_SPEED : getPlaySpeed()));
  PLAY_SPEED_NOW = playSpeedRef.current;
  const manualAllowed = !simulation && (!localSide || !!aiDifficulty || !!asyncDuel);
  const manualAllowedRef = useRef(manualAllowed);
  manualAllowedRef.current = manualAllowed;
  const swipeResolveRef = useRef(null);
  const [awaitingSwipe, setAwaitingSwipe] = useState(false);
  const advanceStep = useCallback(() => {
    const resolve = swipeResolveRef.current;
    swipeResolveRef.current = null;
    setAwaitingSwipe(false);
    if (resolve) resolve();
  }, []);
  useEffect(() => {
    sfxManager.setMuted(fastPlay);
    return () => sfxManager.setMuted(false);
  }, [fastPlay]);
  const applyPlayback = useCallback(() => {
    const fast = fastPlayRef.current && !simulation;
    const mode = fast ? 'auto' : getPlayMode();
    playModeRef.current = mode;
    setPlayModeState(mode);
    playSpeedRef.current = simulation ? (simulation.playSpeed || 4) : (fast ? FAST_PLAY_SPEED : getPlaySpeed());
    PLAY_SPEED_NOW = playSpeedRef.current;
    if (mode === 'auto') advanceStep();
  }, [advanceStep]);
  useEffect(() => onPlaybackSettingsChange(applyPlayback), [applyPlayback]);
  const setFastPlayOn = useCallback((on) => {
    fastPlayRef.current = !!on;
    setFastPlay(!!on);
    if (keepsFastPlay) setTowerFastPlay(!!on);
    applyPlayback();
  }, [applyPlayback, keepsFastPlay]);
  // Touch: hold the button FAST_PLAY_HOLD_MS to turn fast play on (so it
  // can't be turned on by accident); a tap turns it off. A short tap while
  // it's off shows "Hold" as a hint. Mouse and keyboard: a click toggles it.
  const [fastHolding, setFastHolding] = useState(false);
  const [fastHint, setFastHint] = useState(false);
  const fastHoldTimerRef = useRef(null);
  const fastHintTimerRef = useRef(null);
  const fastHoldDoneRef = useRef(false);
  const fastPointerRef = useRef(null); // 'mouse', 'touch' or 'pen': what pressed the button
  const endFastHold = useCallback(() => {
    if (fastHoldTimerRef.current) { clearTimeout(fastHoldTimerRef.current); fastHoldTimerRef.current = null; }
    setFastHolding(false);
  }, []);
  const startFastHold = useCallback(() => {
    fastHoldDoneRef.current = false;
    if (fastPlayRef.current) return; // on: a tap (on release) turns it off
    endFastHold();
    setFastHolding(true);
    fastHoldTimerRef.current = setTimeout(() => {
      fastHoldTimerRef.current = null;
      fastHoldDoneRef.current = true;
      setFastHolding(false);
      setFastHint(false);
      setFastPlayOn(true);
    }, FAST_PLAY_HOLD_MS);
  }, [endFastHold, setFastPlayOn]);
  const releaseFastHold = useCallback(() => {
    const held = fastHoldDoneRef.current;
    fastHoldDoneRef.current = false;
    if (held) return;
    if (fastPlayRef.current) { setFastPlayOn(false); return; }
    if (fastHoldTimerRef.current) {
      endFastHold();
      setFastHint(true);
      if (fastHintTimerRef.current) clearTimeout(fastHintTimerRef.current);
      fastHintTimerRef.current = setTimeout(() => setFastHint(false), 1800);
    }
  }, [endFastHold, setFastPlayOn]);
  useEffect(() => () => {
    if (fastHoldTimerRef.current) clearTimeout(fastHoldTimerRef.current);
    if (fastHintTimerRef.current) clearTimeout(fastHintTimerRef.current);
  }, []);
  useEffect(() => () => { if (swipeResolveRef.current) swipeResolveRef.current(); }, []);
  // Swipe left anywhere (or drag left with the mouse, or press → / space) for the next action.
  useEffect(() => {
    if (!awaitingSwipe) return undefined;
    let start = null;
    const down = (x, y) => { start = { x, y }; };
    const up = (x, y) => {
      if (!start) return;
      const dx = x - start.x; const dy = y - start.y;
      start = null;
      if (dx < -45 && Math.abs(dx) > Math.abs(dy) * 1.3) advanceStep();
    };
    const ts = (e) => { const t = e.changedTouches[0]; down(t.clientX, t.clientY); };
    const te = (e) => { const t = e.changedTouches[0]; up(t.clientX, t.clientY); };
    const md = (e) => down(e.clientX, e.clientY);
    const mu = (e) => up(e.clientX, e.clientY);
    const kd = (e) => { if (e.key === 'ArrowRight' || e.key === ' ' || e.key === 'Enter') { e.preventDefault(); advanceStep(); } };
    window.addEventListener('touchstart', ts, { passive: true });
    window.addEventListener('touchend', te, { passive: true });
    window.addEventListener('mousedown', md);
    window.addEventListener('mouseup', mu);
    window.addEventListener('keydown', kd);
    return () => {
      window.removeEventListener('touchstart', ts);
      window.removeEventListener('touchend', te);
      window.removeEventListener('mousedown', md);
      window.removeEventListener('mouseup', mu);
      window.removeEventListener('keydown', kd);
    };
  }, [awaitingSwipe, advanceStep]);
  // Where the round's steps split into separate actions/events.
  const stepPauseRef = useRef({ prevType: null, castsStarted: false, pausesThisRound: 0, inPreCast: false });
  const shouldPauseBefore = (action) => {
    const st = stepPauseRef.current;
    const type = action?.type;
    if (action?.seq === 1) { st.prevType = null; st.castsStarted = false; st.pausesThisRound = 0; st.inPreCast = false; }
    const prev = st.prevType;
    st.prevType = type;
    // A cast is one action from its preCast through the cast itself.
    let isCast = false;
    if (type === 'preCast') { isCast = !st.inPreCast; st.inPreCast = true; }
    else if (type === 'cast') { isCast = !st.inPreCast; st.inPreCast = false; }
    if (isCast) st.castsStarted = true;
    const mode = playModeRef.current;
    if (mode === 'auto' || !manualAllowedRef.current) return false;
    let boundary = isCast || type === 'roundComplete';
    if (mode === 'full' && !st.castsStarted) {
      if (type === 'effectPulse') boundary = true;
      if (type === 'energyIncrement' && prev !== 'energyIncrement') boundary = true;
    }
    if (!boundary) return false;
    // The round's first event starts on its own; every later one waits for a swipe.
    st.pausesThisRound += 1;
    return st.pausesThisRound > 1;
  };
  const waitForSwipe = () => new Promise((resolve) => {
    swipeResolveRef.current = resolve;
    setAwaitingSwipe(true);
  });
  const gameMode = gameState?.gameMode || 'classic';
  const isPhone = usePhonePortrait();
  const usePortrait = isPhone && gameMode !== 'ffa3';
  // Wide layout: shrink the tiles until both boards and reserves fit the screen.
  const battleRootRef = useRef(null);
  const battleRowRef = useRef(null);
  useFitTileSize(battleRootRef, battleRowRef, { enabled: !usePortrait });
  const p1Main = gameState?.p1Main || [];
  const p2Main = gameState?.p2Main || [];
  const p3Main = gameState?.p3Main || [];
  const p1Reserve = gameState?.p1Reserve || [];
  const p2Reserve = gameState?.p2Reserve || [];
  const p3Reserve = gameState?.p3Reserve || [];
  const [p1Board, setP1Board] = useState(p1Main);
  const [p2Board, setP2Board] = useState(p2Main);
  const [p3Board, setP3Board] = useState(p3Main);
  const [p1ReserveBoard, setP1ReserveBoard] = useState(p1Reserve);
  const [p2ReserveBoard, setP2ReserveBoard] = useState(p2Reserve);
  const [p3ReserveBoard, setP3ReserveBoard] = useState(p3Reserve);
  // Load every spell picture the heroes on the field can use, so a spell's
  // first cast doesn't stall while its picture downloads.
  useEffect(() => {
    [p1Board, p2Board, p3Board, p1ReserveBoard, p2ReserveBoard, p3ReserveBoard].forEach(board => {
      (board || []).forEach(tile => {
        preloadHeroSpellArt(tile && tile.hero);
        preloadHeroSounds(tile && tile.hero);
      });
    });
  }, [p1Board, p2Board, p3Board, p1ReserveBoard, p2ReserveBoard, p3ReserveBoard]);
  const emoteDelayRef = useRef(0);
  const lastEmoteTimeRef = useRef(0);
  const lastAnimationDelayRef = useRef(0);
  const pendingServerGameStateRef = useRef(null);
  const lastAnimMsRef = useRef(1200);
  const animationEndTimeRef = useRef(0);
  const [log, setLog] = useState([]);
  const [combatLog, setCombatLog] = useState(() => loadSavedCombatLog(logKey));
  // Saved with the match so leaving and coming back keeps it.
  const combatLogNowRef = useRef(combatLog);
  combatLogNowRef.current = combatLog;
  const saveLogNow = useCallback(() => {
    if (logKey) saveCombatLog(logKey, combatLogNowRef.current, [...combatSeenSeqRef.current]);
  }, [logKey]);
  useEffect(() => {
    if (!logKey) return undefined;
    const t = setTimeout(saveLogNow, 250);
    return () => clearTimeout(t);
  }, [logKey, combatLog, saveLogNow]);
  useEffect(() => () => saveLogNow(), [saveLogNow]);
  const [showCombatLog, setShowCombatLog] = useState(() => {
    const saved = localStorage.getItem('showBattleCombatLog');
    return saved == null ? true : saved === 'true';
  });
  const [phase, setPhase] = useState('ready');
  const [priorityPlayer, setPriorityPlayer] = useState('player1');
  const [eventsMap, setEventsMap] = useState({});
  const eventsClearTimeoutsRef = useRef({});
  const pendingSecondaryRef = useRef(null);
  // Moves that happen after a spell's preCast but before its cast step (Spook, Charge,
  // Chain Whip, Helping Hand). The cast step still names the target's old tile.
  const preCastMovesRef = useRef([]);
  const lastProcessedSeqRef = useRef(0);
  const recentEmoteRef = useRef({});
  const suppressedDamagePulseRef = useRef({});
  const [effectPrecastMap, setEffectPrecastMap] = useState({});
  const prayerEmoteRef = useRef({});
  const [gameOver, setGameOver] = useState(null);
  const [victoryOverlayVisible, setVictoryOverlayVisible] = useState(false);
  const pendingWinnerRef = useRef(null);
  // Dice roll animation state
  const [diceRoll, setDiceRoll] = useState(null); // { die, base, roll, total }

  useEffect(() => {
    const handleStorage = (event) => {
      if (event.key !== 'showBattleCombatLog') return;
      const value = event.newValue;
      setShowCombatLog(value == null ? true : value === 'true');
    };
    window.addEventListener('storage', handleStorage);
    return () => window.removeEventListener('storage', handleStorage);
  }, []);

  const resolveTileFromToken = useCallback((token) => {
    if (!token || typeof token.index !== 'number') return null;
    const boardName = String(token.boardName || token.board || '');
    if (boardName.startsWith('p1')) return (p1Board || [])[token.index] || null;
    if (boardName.startsWith('p2')) return (p2Board || [])[token.index] || null;
    if (boardName.startsWith('p3')) return (p3Board || [])[token.index] || null;
    return null;
  }, [p1Board, p2Board, p3Board]);

  const formatTokenLabel = useCallback((token) => {
    const tile = resolveTileFromToken(token);
    if (tile && tile.hero && tile.hero.name) return tile.hero.name;
    if (!token || typeof token.index !== 'number') return 'Unknown';
    const boardName = String(token.boardName || token.board || '');
    return `${boardName}[${token.index}]`;
  }, [resolveTileFromToken]);

  // Board snapshot of the step being logged: heroes are looked up there
  // first, so a hero that just died or moved still gets its name.
  const combatStepStateRef = useRef(null);
  const tokenWho = useCallback((token) => {
    const boardName = String(token?.boardName || token?.board || '');
    const side = boardName.slice(0, 2);
    let name = token?.heroName || null;
    const snap = combatStepStateRef.current;
    if (!name && snap && side) {
      const key = /reserve/i.test(boardName) ? `${side}Reserve` : `${side}Main`;
      const t = Array.isArray(snap[key]) ? snap[key][Number(token?.index)] : null;
      if (t && t.hero && t.hero.name) name = t.hero.name;
    }
    if (!name) {
      const tile = resolveTileFromToken(token);
      if (tile && tile.hero && tile.hero.name) name = tile.hero.name;
    }
    return { name: name || formatTokenLabel(token), side };
  }, [resolveTileFromToken, formatTokenLabel]);

  // Steps are numbered from 1 in every round, so seen steps are tracked per round.
  const combatSeenSeqRef = useRef(null);
  if (combatSeenSeqRef.current === null) combatSeenSeqRef.current = new Set(loadSavedCombatSeen(logKey));
  // Heroes already dead when the screen opens were announced before (or
  // fell in an earlier round), so coming back doesn't list them again.
  // Each hero on the board counts once, even two of the same kind.
  const deadKey = (side, tile) => `${side}:${tile.hero._instanceId || tile._heroInstanceId || tile.hero.id || tile.hero.name}`;
  const combatDeadRef = useRef(null);
  const combatMinionsRef = useRef(new Map());
  if (combatDeadRef.current === null) {
    combatDeadRef.current = new Set();
    ['p1', 'p2', 'p3'].forEach(side => (gameState?.[`${side}Main`] || []).forEach(tile => {
      if (tile && tile.hero && tile._dead) combatDeadRef.current.add(deadKey(side, tile));
    }));
  }
  const combatRoundRef = useRef(1);
  // New log lines remember which round and step made them, so a replay of
  // the round can light up each line again as its step replays.
  const currentLogAtRef = useRef(null);
  const logCombat = useCallback((event) => {
    if (!event) return;
    const at = currentLogAtRef.current;
    setCombatLog(prev => {
      const next = reduceCombatLog(prev, event);
      if (next !== prev && at && next.length > prev.length) {
        for (let i = prev.length; i < next.length; i++) {
          if (next[i] && !next[i].at) next[i] = { ...next[i], at };
        }
      }
      return next;
    });
  }, []);

  // Keep the log scrolled to the newest line unless the player scrolled up to read.
  const combatLogRef = useRef(null);
  const combatLogPinnedRef = useRef(true);
  const handleCombatLogScroll = useCallback((e) => {
    const el = e.currentTarget;
    // Pinned while at the bottom, or while the expanded event fills the view.
    const x = el.querySelector('.cl-x');
    const xTop = x ? x.getBoundingClientRect().top - el.getBoundingClientRect().top : null;
    combatLogPinnedRef.current = el.scrollHeight - el.scrollTop - el.clientHeight < 24 || (xTop != null && Math.abs(xTop) < 24);
  }, []);
  // Pinned to the newest line, but never past the start of an expanded event.
  const scrollLogToLatest = (el) => {
    if (!el) return;
    el.scrollTop = el.scrollHeight;
    const x = el.querySelector('.cl-x');
    if (x) {
      const top = x.getBoundingClientRect().top - el.getBoundingClientRect().top + el.scrollTop;
      if (top < el.scrollTop) el.scrollTop = top;
    }
  };
  React.useLayoutEffect(() => {
    const el = combatLogRef.current;
    if (!el) return;
    if (replayingRef.current) {
      // Keep the replayed line in view.
      const x = el.querySelector('.cl-x');
      if (x) {
        const top = x.getBoundingClientRect().top - el.getBoundingClientRect().top + el.scrollTop;
        if (top < el.scrollTop || top + x.offsetHeight > el.scrollTop + el.clientHeight) el.scrollTop = Math.max(0, top - 8);
      }
      return;
    }
    if (combatLogPinnedRef.current) scrollLogToLatest(el);
  });
  // The phone log box shrinks when the movement banner appears; stay at the bottom.
  useEffect(() => {
    const el = combatLogRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return undefined;
    const ro = new ResizeObserver(() => {
      if (combatLogPinnedRef.current) scrollLogToLatest(el);
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [usePortrait, showCombatLog]);

  // ---- Round replay ----
  // The steps of the round in progress are kept; when it completes they
  // become the last round, which can be played again on the board while
  // the players are moving (later: catching up on an async game).
  const currentRoundStepsRef = useRef([]);
  const currentRoundNumberRef = useRef(1);
  const lastRoundRef = useRef(null); // { round, steps, startState }
  const currentRoundStartRef = useRef(null);
  const [replayRound, setReplayRound] = useState(null); // round number offered
  const [replaying, setReplaying] = useState(false);
  const [replayAt, setReplayAt] = useState(null); // step being replayed
  const replayingRef = useRef(false);
  const recordRoundStep = useCallback((step) => {
    if (!step || typeof step.seq !== 'number') return;
    if (step.seq === 1) {
      currentRoundStepsRef.current = [];
      currentRoundNumberRef.current = combatRoundRef.current;
      // The board before the round, for bug reports.
      currentRoundStartRef.current = latestGameStateRef.current;
    }
    currentRoundStepsRef.current.push(step);
    if (step.type === 'roundComplete') {
      lastRoundRef.current = { round: currentRoundNumberRef.current, steps: currentRoundStepsRef.current, startState: currentRoundStartRef.current };
      currentRoundStepsRef.current = [];
      setReplayRound(step.winner ? null : currentRoundNumberRef.current);
    }
  }, []);
  const latestGameStateRef = useRef(gameState);
  latestGameStateRef.current = gameState;
  const stopReplay = useCallback(() => { replayingRef.current = false; }, []);
  // A live update (e.g. the opponent moved) ends the replay.
  useEffect(() => { replayingRef.current = false; }, [gameState]);

  // "Report a bug" during a battle sends everything below (see bugReport.js).
  const bugSnapshotRef = useRef(null);
  bugSnapshotRef.current = () => ({
    screen: 'battle',
    localSide, matchPlayers, aiDifficulty, towerLevel, asyncDuel, trial, logKey,
    phase, priorityPlayer, gameOver, replaying,
    round: combatRoundRef.current,
    boards: { p1: p1Board, p2: p2Board, p3: p3Board, p1Reserve: p1ReserveBoard, p2Reserve: p2ReserveBoard, p3Reserve: p3ReserveBoard },
    gameState: latestGameStateRef.current,
    lastRound: lastRoundRef.current,
    currentRoundSteps: currentRoundStepsRef.current,
    combatLog,
    debugLog: Array.isArray(log) ? log.slice(-200) : [],
  });
  useEffect(() => registerBugContext('battle', () => bugSnapshotRef.current()), []);

  // Log shows whole lines only: the scroller's height is snapped to a
  // multiple of the line height. Tapping the log opens it full screen.
  const LOG_LINE_PX = 20;
  const logPanelRef = useRef(null);
  const [logLines, setLogLines] = useState(0);
  useEffect(() => {
    const panel = logPanelRef.current;
    if (!panel || typeof ResizeObserver === 'undefined') return undefined;
    const measure = () => {
      const cs = getComputedStyle(panel);
      const inner = panel.clientHeight - parseFloat(cs.paddingTop || 0) - parseFloat(cs.paddingBottom || 0);
      setLogLines(Math.max(1, Math.floor(inner / LOG_LINE_PX)));
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(panel);
    return () => ro.disconnect();
  }, [usePortrait, showCombatLog]);
  const [logFull, setLogFull] = useState(false);
  const fullLogRef = useRef(null);
  useEffect(() => {
    if (logFull && fullLogRef.current) fullLogRef.current.scrollTop = fullLogRef.current.scrollHeight;
  }, [logFull, combatLog]);

  // Expanded hero card (phone): opened by tapping or holding a hero.
  const [cardTile, setCardTile] = useState(null); // { tile, player, index, isReserve }
  const openHeroCard = useCallback((tile, player, index, isReserve) => {
    if (tile && tile.hero) setCardTile({ tile, player, index, isReserve: !!isReserve });
  }, []);

  // Why things happened: spell costs paid before a cast, passives that answer
  // a cast (e.g. Smolder burning the attacker), reactions owned by a hero.
  const preCastPulsesRef = useRef(null);
  const castOpenRef = useRef(false);
  // Dodges (Specter's Ghost) arrive just before the cast they dodged.
  const pendingMissRef = useRef([]);
  // Each cast target's visible effects when the cast began, to tell which
  // effects the spell removed (Brimberry Leaves, cleanses).
  const castTargetEffectsRef = useRef([]);
  // Between a cast finishing and the next one starting, anything that happens
  // (counters, reactions, bounties) is shown as a response to that cast.
  const afterCastRef = useRef(false);
  // Effects given by a counter (e.g. Smolder) list the burned hero as their
  // source, so remember who really gave them.
  const givenByRef = useRef(new Map());
  const lastCastTargetsRef = useRef([]);
  // "Player 1" / the player's name, for priority in the detailed log.
  const playerLabelRef = useRef(null);
  playerLabelRef.current = (pk) => {
    const side = String(pk || '').replace('player', 'p');
    return (matchPlayers && matchPlayers[side]) || (String(pk).startsWith('player') ? `Player ${String(pk).slice(6)}` : String(pk));
  };
  // The engine's reasons for a cast (order, targets), with heroes named.
  const castDetail = (why) => {
    if (!why) return null;
    const label = (pk) => playerLabelRef.current(pk);
    const o = why.order;
    const order = o ? {
      energy: o.energy,
      waiting: o.waiting,
      lowerTierWaiting: !!o.lowerTierWaiting,
      usedPriority: !!o.usedPriority,
      sameEnergy: (o.sameEnergy || []).map(tokenWho),
      tiedWith: (o.tiedWith || []).map(tokenWho),
      priorityBefore: label(o.priorityBefore),
      priorityAfter: label(o.priorityAfter),
    } : null;
    const at = (board, index) => tokenWho({ board, index });
    const aim = ((why.aim && why.aim.targets) || []).map(a => (a ? {
      side: a.side, label: a.label, dir: a.dir, best: a.best, forcedBy: a.forcedBy || null,
      values: (a.values || []).map(x => ({ who: at(a.board, x.index), v: x.v })),
      tied: (a.tied || []).map(i => at(a.board, i)),
      skipped: (a.skipped || []).map(x => ({ who: at(a.board, x.index), why: x.why })),
      picked: (a.picked || []).map(tokenWho),
    } : null));
    return { order, aim };
  };
  const appendCombatEntriesForAction = useCallback((action) => {
    if (!action || !(showCombatLog || usePortrait)) return;
    if (action.state) combatStepStateRef.current = action.state;
    if (typeof action.seq === 'number') {
      const seen = combatSeenSeqRef.current;
      if (action.seq === 1 && !(seen.size === 1 && seen.has(1))) {
        seen.clear();
        afterCastRef.current = false;
        const pk = action.state && action.state.priorityPlayer;
        logCombat({ type: 'round', round: combatRoundRef.current, priority: pk ? playerLabelRef.current(pk) : null });
      } else if (seen.has(action.seq)) {
        return;
      }
      seen.add(action.seq);
      currentLogAtRef.current = { round: combatRoundRef.current, seq: action.seq };
    }

    // Hero tiles from this step's snapshot.
    const snapTile = (token) => {
      const snap = combatStepStateRef.current;
      const boardName = String(token?.boardName || '');
      const side = boardName.slice(0, 2);
      if (!snap || !side) return null;
      const key = /reserve/i.test(boardName) ? `${side}Reserve` : `${side}Main`;
      return Array.isArray(snap[key]) ? snap[key][Number(token?.index)] : null;
    };
    const objPassives = (tile) => (tile?.hero?.passives || []).filter(p => p && typeof p === 'object');
    const mentions = (obj, name) => { try { return JSON.stringify(obj).toLowerCase().includes(String(name).toLowerCase()); } catch (e) { return false; } };

    (action.survived || []).forEach(n => logCombat({ type: 'survived', note: survivedNote(n) }));
    if (action.type === 'preCast') {
      preCastPulsesRef.current = [];
      afterCastRef.current = false;
      return;
    }
    if (action.type === 'roundComplete') afterCastRef.current = false;
    const reaction = afterCastRef.current && !castOpenRef.current;
    // Who put an effect on a hero: the effect remembers its caster.
    const effectFrom = (targetToken, effectName, effectIndex) => {
      const tile = snapTile(targetToken);
      const list = (tile && tile.effects) || [];
      const ef = (typeof effectIndex === 'number' && list[effectIndex] && list[effectIndex].name === effectName)
        ? list[effectIndex]
        : list.find(e => e && e.name === effectName);
      if (!ef) return null;
      const name = ef.appliedBy?.tile?.hero?.name
        || (ef.appliedByHeroId ? (HEROES.find(h => h.id === ef.appliedByHeroId)?.name || null) : null);
      if (!name) return null;
      const side = String(ef.appliedByBoardName || ef.appliedBy?.boardName || '').slice(0, 2) || null;
      const holder = tokenWho(targetToken);
      if (name === holder.name && (!side || side === holder.side)) {
        return givenByRef.current.get(`${holder.side}:${holder.name}:${effectName}`) || null;
      }
      return { name, side: side || holder.side };
    };
    // A spell's own cost (e.g. health paid by the caster) arrives before the cast.
    if (action.type === 'effectPulse' && action.effectName === 'Spell' && !castOpenRef.current && Array.isArray(preCastPulsesRef.current)) {
      preCastPulsesRef.current.push(action);
      return;
    }

    if (action.type === 'cast') {
      const results = Array.isArray(action.results) ? action.results : [];
      const spellDef = action.spellId ? getSpellById(action.spellId) : null;
      castOpenRef.current = true;
      lastCastTargetsRef.current = results.filter(r => r && r.target).map(r => r.target);
      castTargetEffectsRef.current = lastCastTargetsRef.current.map(tok => ({
        tok,
        names: ((snapTile(tok)?.effects) || []).filter(e => e && e.name && !e._hidden).map(e => e.name),
      }));
      const post = spellDef?.spec?.post || {};
      const MOVE_NOTES = {
        moveAllBack: 'pushed back', moveRowBack: 'pushed back', swapWithReserve: 'swapped to reserve',
        moveToFurthestFromCaster: 'moved away', moveToFrontmostAvailable: 'pulled forward',
        moveAllToCasterRightmostAvailableAndDamageByDistance: 'pulled over', moveToFirstOpenReverseBook: 'moved',
        summonFromReserveNearest: 'ally summoned', placeMineInOpposingColumn: 'mine placed', raiseDeadToHeroId: 'raised the dead',
      };
      const moveKey = Object.keys(MOVE_NOTES).find(k => post[k]);
      logCombat({
        type: 'cast',
        caster: tokenWho(action.caster),
        spell: spellDef?.name || action.spellId || 'a spell',
        aim: spellDef?.aimText || aimPhrase(spellDef?.spec?.targets?.[0]),
        note: moveKey ? MOVE_NOTES[moveKey] : null,
        notes: castNotes(action, tokenWho, t => snapTile({ ...t, boardName: t.boardName || t.board })),
        detail: castDetail(action.why),
        targets: results.filter(r => r && r.target).map(r => {
          const t = snapTile(r.target);
          const armor = t ? (t.currentArmor != null ? t.currentArmor : t.hero?.armor) : undefined;
          return {
            who: tokenWho(r.target),
            effects: Array.isArray(r.effectsApplied) ? r.effectsApplied.filter(Boolean) : [],
            armor: typeof armor === 'number' ? armor : undefined,
          };
        }),
      });
      pendingMissRef.current.forEach(m => logCombat(m));
      pendingMissRef.current = [];
      (preCastPulsesRef.current || []).forEach(p => {
        if (p.target && (p.action === 'damage' || p.action === 'heal')) {
          logCombat({ type: 'pulse', who: tokenWho(p.target), effect: 'Spell', action: p.action, amount: p.amount, pre: true });
        }
      });
      preCastPulsesRef.current = null;
    } else if (action.type === 'castApplied') {
      // Effects the spell took off its targets.
      castTargetEffectsRef.current.forEach(({ tok, names }) => {
        if (!names.length) return;
        const left = ((snapTile(tok)?.effects) || []).filter(e => e && e.name && !e._hidden).map(e => e.name);
        const removed = [];
        names.forEach(n => {
          const i = left.indexOf(n);
          if (i >= 0) left.splice(i, 1); else removed.push(n);
        });
        if (removed.length) logCombat({ type: 'castRemoved', who: tokenWho(tok), effects: removed });
      });
      castTargetEffectsRef.current = [];
      castOpenRef.current = false;
      afterCastRef.current = true;
      preCastPulsesRef.current = null;
      logCombat({ type: 'castDone' });
    } else if (action.type === 'effectPulse' && action.target && (action.action === 'damage' || action.action === 'heal')) {
      let cause = null;
      if (action.ownerBoardName) {
        cause = { who: tokenWho({ boardName: action.ownerBoardName, index: action.ownerIndex }), name: action.effectName };
      } else if (action.source && (action.source.boardName !== action.target.boardName || action.source.index !== action.target.index)) {
        cause = { who: tokenWho(action.source), name: action.effectName };
      }
      const from = cause ? null : effectFrom(action.target, action.effectName, action.effectIndex);
      logCombat({ type: 'pulse', who: tokenWho(action.target), effect: action.effectName || 'Effect', action: action.action, amount: action.amount, cause, from, reaction, why: action.why });
    } else if (action.type === 'effectPulse' && action.target && action.action === 'energy' && castOpenRef.current && (!action.effectName || action.effectName === 'Spell')) {
      // Energy a spell gives or takes (Brimberry Leaves: +2).
      logCombat({ type: 'castEnergy', who: tokenWho(action.target), amount: action.amount });
    } else if (action.type === 'spellMiss' && action.target) {
      // The target dodged the spell (Specter's Ghost: a 5 or 6 on a die).
      // The engine reports it before the cast, so it's added once the cast is.
      pendingMissRef.current.push({ type: 'castMiss', who: tokenWho(action.target), effect: action.effectName || 'Ghost', roll: action.roll, faces: action.faces });
    } else if (action.type === 'energyIncrement' && action.target) {
      logCombat({ type: 'energy', who: tokenWho(action.target), effect: action.effectName || null, amount: action.amount });
    } else if (action.type === 'effectApplied' && action.target && action.effectName) {
      let cause = null;
      if (!castOpenRef.current) {
        const eff = action.effectName;
        // A passive on a hero the last spell targeted (Smolder: burn the attacker).
        for (const tok of lastCastTargetsRef.current) {
          const p = objPassives(snapTile(tok)).find(x => x.onTargeted && mentions(x.onTargeted, eff));
          if (p) { cause = { who: tokenWho(tok), name: p.name }; break; }
        }
        // Or something on the hero itself (a passive or effect it carries).
        if (!cause) {
          const own = snapTile(action.target);
          const p = objPassives(own).find(x => mentions(x, eff))
            || (own?.effects || []).find(x => x && typeof x === 'object' && x.name !== eff && mentions(x, eff));
          if (p) cause = { who: tokenWho(action.target), name: p.name };
        }
      }
      if (cause) {
        const w = tokenWho(action.target);
        givenByRef.current.set(`${w.side}:${w.name}:${action.effectName}`, cause.who);
      }
      logCombat({ type: 'applied', who: tokenWho(action.target), effect: action.effectName, cause, reaction });
    } else if (action.type === 'bossSummon') {
      logCombat({ type: 'summoned', who: { name: action.boss, side: 'p2' }, minions: action.summoned.map(m => m.name) });
    } else if (action.type === 'onRoundStartTriggered') {
      logCombat({ type: 'trigger', who: action.source ? tokenWho(action.source) : null, effect: action.effectName });
    }

    // Defeats: heroes newly marked dead in this step's board snapshot.
    const st = action.state;
    if (st) {
      const dead = combatDeadRef.current;
      // Minions leave no corpse: one that is gone from the boards has fallen.
      const minions = new Map();
      ['p1', 'p2', 'p3'].forEach(side => {
        [...(st[`${side}Main`] || []), ...(st[`${side}Reserve`] || [])].forEach(tile => {
          if (tile && tile.hero && tile.hero.isMinion && !tile._dead) minions.set(deadKey(side, tile), { name: tile.hero.name, side });
        });
      });
      if (action.seq !== 1) combatMinionsRef.current.forEach((who, key) => { if (!minions.has(key)) logCombat({ type: 'defeated', who }); });
      combatMinionsRef.current = minions;
      ['p1', 'p2', 'p3'].forEach(side => {
        (st[`${side}Main`] || []).forEach((tile, i) => {
          if (!tile || !tile.hero) return;
          const key = deadKey(side, tile);
          if (tile._dead) {
            if (!dead.has(key)) {
              dead.add(key);
              logCombat({ type: 'defeated', who: { name: tile.hero.name, side } });
            }
          } else {
            dead.delete(key);
          }
        });
      });
    }

  }, [showCombatLog, usePortrait, tokenWho, logCombat]);

  useEffect(() => {
    const action = gameState?.lastAction;
    if (!action) return;
    appendCombatEntriesForAction(action);
  }, [gameState?.lastAction?.seq, gameState?.lastAction, appendCombatEntriesForAction]);

  // Sync state with gameState. Apply immediately for actions that represent
  // applied changes so client rendering reflects server-applied state at the
  // correct moments (onRoundStartTriggered, postEffectDelay, energyApplied, castApplied).
  useEffect(() => {
    if (!gameState) return;
    const lastAction = gameState.lastAction || null;
    const winner = lastAction && (lastAction.winner || (lastAction.type === 'gameEnd' ? lastAction.winner : null));
    if (winner && !gameOver) {
      const queueBusy = processingQueueRef.current || (eventQueueRef.current && eventQueueRef.current.length > 0);
      if (socket && queueBusy) {
        pendingWinnerRef.current = winner;
      } else {
        setGameOver(winner);
      }
    }
    const applyState = () => {
      setP1Board(gameState.p1Main || []);
      setP2Board(gameState.p2Main || []);
      if (Object.prototype.hasOwnProperty.call(gameState, 'p3Main')) setP3Board(gameState.p3Main || []);
      setP1ReserveBoard(gameState.p1Reserve || []);
      setP2ReserveBoard(gameState.p2Reserve || []);
      if (Object.prototype.hasOwnProperty.call(gameState, 'p3Reserve')) setP3ReserveBoard(gameState.p3Reserve || []);
      setPriorityPlayer(gameState.priorityPlayer || 'player1');
      if (gameState.phase) {
        
        setPhase(gameState.phase);
      } else if (gameState.lastAction && (gameState.lastAction.type === 'roundComplete' || gameState.lastAction.type === 'gameEnd')) {
        setPhase('ready');
      }
    };

    const lastType = lastAction && lastAction.type;
    const animStepTypes = [
      'onRoundStartTriggered',
      'postEffectDelay',
      'energyApplied',
      'castApplied',
      'pulsesApplied',
      'reactionsApplied',
      'effectApplied'
    ];
    // Don't defer roundComplete - it needs to apply immediately to show final state
    const shouldDeferToAnimation = !!(lastAction && lastAction.state && animStepTypes.includes(lastType));

    // CRITICAL: Phase changes (especially to movement/ready) and roundComplete must apply immediately
    // If the phase is 'movement' or 'ready', or if this is roundComplete, apply state immediately
    const isPhaseTransition = gameState.phase && (gameState.phase === 'movement' || gameState.phase === 'ready');
    const isRoundComplete = lastType === 'roundComplete';
    
    const queueBusy = processingQueueRef.current || (eventQueueRef.current && eventQueueRef.current.length > 0);
    if (socket && queueBusy && (isPhaseTransition || isRoundComplete)) {
      pendingServerGameStateRef.current = gameState;
      return;
    }

    if (isPhaseTransition || isRoundComplete) {
      // Apply phase transitions and round completion immediately - no delay
      
      applyState();
      return;
    }

    if (shouldDeferToAnimation) {
      const expectedSeq = typeof lastAction.seq === 'number' ? lastAction.seq : null;
      const t = setTimeout(() => {
        if (expectedSeq != null && lastProcessedSeqRef.current >= expectedSeq) return;
        applyState();
      }, Math.max(120, Math.floor(1200 / Math.max(1, Number(normalizedBattleSpeed || 1)))));
      return () => clearTimeout(t);
    }

    // Default: apply quickly for non-animation steps
    const t = setTimeout(() => {
      applyState();
    }, Math.max(50, Math.floor(200 / Math.max(1, Number(normalizedBattleSpeed || 1)))));
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gameState, normalizedBattleSpeed]);

  // This game's results for the player's side (score, damage, achievements),
  // carried on the step that ends the game.
  const mySideKey = localSide === 'p2' ? 'player2' : localSide === 'p3' ? 'player3' : 'player1';
  const [gameResult, setGameResult] = useState(null);
  const [resultsOpen, setResultsOpen] = useState(true);
  useEffect(() => {
    const r = gameState && gameState.lastAction && gameState.lastAction.gameResults;
    if (spectating || guide) return; // Trial by Ice fights aren't scored
    if (r && r[mySideKey] && (!gameResult || gameResult.gameId !== r[mySideKey].gameId)) {
      // What kind of game it was (for computer wins and the daily challenge).
      const kind = resultMode ? {
        mode: resultMode,
        cpuLevel: resultMode === 'cpu' ? (COMPUTER_LEVEL_BY_ID[aiDifficulty] || null) : null,
        rival: resultMode === 'cpu' ? (COMPUTER_LEVEL_BY_ID[aiDifficulty] || null) : null,
        day: dayKey(),
        // Challenge Rival or a normal duel (missing: the rival was already conquered).
        ...(resultMode === 'cpu' && gameState.challenge ? { challenge: !!gameState.challenge.on } : {}),
      } : {};
      const rival = kind.cpuLevel ? computerById(aiDifficulty) : null;
      const newRival = !!(rival && r[mySideKey].won && gameState.challenge && !beatenLevels().has(kind.cpuLevel));
      setGameResult({ ...r[mySideKey], ...kind, ...(newRival ? { rivalName: rival.name, conquered: kind.challenge } : {}) });
      // Conquering a rival opens the next one on the ladder.
      if (r[mySideKey].won && resultMode === 'cpu' && kind.challenge !== false && COMPUTER_LEVEL_BY_ID[aiDifficulty]) {
        noteRivalBeaten(COMPUTER_LEVEL_BY_ID[aiDifficulty]);
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gameState?.lastAction, mySideKey]);
  const openAccount = () => { try { window.dispatchEvent(new Event('bv-open-account')); } catch (e) { /* ignore */ } };

  // Finishing a Trial by Fire game takes its "Start here" mark away.
  const countedGameRef = useRef(false);
  useEffect(() => {
    if (!gameOver || countedGameRef.current || simulation || spectating) return;
    countedGameRef.current = true;
    if (guide) return;
    if (trial) {
      markTrialDone();
      recordProgress({ trial: true });
    }
    noteGameFinished();
  }, [gameOver, trial, simulation, spectating]);

  useEffect(() => {
    if (!gameOver) {
      setVictoryOverlayVisible(false);
      return;
    }
    const t = setTimeout(() => {
      setVictoryOverlayVisible(true);
    }, 60);
    return () => clearTimeout(t);
  }, [gameOver]);

  const battleVisualCompleteNotifiedRef = useRef(false);
  useEffect(() => {
    if (!gameOver || !victoryOverlayVisible) {
      battleVisualCompleteNotifiedRef.current = false;
      return;
    }
    if (battleVisualCompleteNotifiedRef.current) return;
    battleVisualCompleteNotifiedRef.current = true;
    if (typeof onBattleVisualComplete === 'function') {
      onBattleVisualComplete(gameOver);
    }
  }, [gameOver, victoryOverlayVisible, onBattleVisualComplete]);

  // Listen for step events from server (ACK-based sequencing).
  // Online steps usually carry only board changes; the decoder rebuilds the
  // full boards so the animation queue sees the same steps as before.
  useEffect(() => {
    if (socket) {
      const decoder = getStepDecoder(socket);
      let lastResyncRequestAt = 0;
      socket.on('step', (action) => {
        const { step, needsResync } = decoder.decode(action);
        if (needsResync && Date.now() - lastResyncRequestAt > 1000) {
          lastResyncRequestAt = Date.now();
          socket.emit('requestStepSnapshot', { matchId: action && action.matchId });
        }
        recordRoundStep(step);
        enqueueAnimation(step);
        if (relayOnRef.current && step && step.state) relayStep(step);
      });
      socket.on('stepSnapshot', (snapshot) => {
        decoder.acceptSnapshot(snapshot);
      });
    }
    return () => {
      if (socket) {
        socket.off('step');
        socket.off('stepSnapshot');
      }
    };
  }, [socket]);

  // Ensure fixed-positional reserve heroes receive their starting reserve energy
  useEffect(() => {
    const applyReserveBonusesTo = (boardArr, setBoard) => {
      if (!boardArr || !setBoard) return;
      const copy = (boardArr || []).map(t => t ? { ...t } : t);
      let changed = false;
      copy.forEach(t => {
        try {
          if (!t || !t.hero) return;
          const h = t.hero;
          if (h.fixedPositional && h.positionalModifiers && h.positionalModifiers.reserve && typeof h.positionalModifiers.reserve.energy === 'number') {
            if (!t._reserveBonusApplied) {
              const bonus = Number(h.positionalModifiers.reserve.energy || 0);
              t.currentEnergy = (typeof t.currentEnergy === 'number' ? t.currentEnergy : (h && h.energy) || 0) + bonus;
              t._reserveBonusApplied = true;
              // Cache starting row on the hero so it remains 'reserve' even after movement
              try { if (!t.hero._startingRow) t.hero._startingRow = 'reserve'; } catch (e) {}
              changed = true;
            }
          }
        } catch (e) {}
      });
      if (changed) setBoard(copy);
    };
    applyReserveBonusesTo(p1ReserveBoard, setP1ReserveBoard);
    applyReserveBonusesTo(p2ReserveBoard, setP2ReserveBoard);
    if (gameMode === 'ffa3') applyReserveBonusesTo(p3ReserveBoard, setP3ReserveBoard);
    // run once on mount
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);


  const addLog = useCallback(msg => setLog(l => [...l, msg]), []);

  const [hoverInfo, setHoverInfo] = useState(null);
  const hoverPanelRef = useRef(null);
  const hoverClearTimeoutRef = useRef(null);
  const hoverPanelActiveRef = useRef(false);

  const clearHoverClearTimeout = useCallback(() => {
    if (hoverClearTimeoutRef.current) {
      clearTimeout(hoverClearTimeoutRef.current);
      hoverClearTimeoutRef.current = null;
    }
  }, []);

  const scheduleHoverClear = useCallback(() => {
    clearHoverClearTimeout();
    hoverClearTimeoutRef.current = setTimeout(() => {
      if (!hoverPanelActiveRef.current) {
        setHoverInfo(null);
      }
      hoverClearTimeoutRef.current = null;
    }, 260);
  }, [clearHoverClearTimeout]);

  useEffect(() => {
    return () => clearHoverClearTimeout();
  }, [clearHoverClearTimeout]);

  const handleHoverTile = useCallback((tile, player, index) => {
    clearHoverClearTimeout();
    if (!tile || !tile.hero) { setHoverInfo(null); return; }
    setHoverInfo({ type: 'tile', tile, player, index });
  }, [clearHoverClearTimeout]);
  const handleUnhoverTile = useCallback(() => scheduleHoverClear(), [scheduleHoverClear]);
  const handleEffectHover = useCallback((effect) => {
    clearHoverClearTimeout();
    setHoverInfo({ type: 'effect', effect });
  }, [clearHoverClearTimeout]);
  const handleEffectOut = useCallback(() => scheduleHoverClear(), [scheduleHoverClear]);
  const handleTileWheel = useCallback((e) => {
    if (!hoverInfo) return;
    const panel = hoverPanelRef.current;
    if (!panel) return;
    const dy = typeof e.deltaY === 'number' ? e.deltaY : 0;
    const dx = typeof e.deltaX === 'number' ? e.deltaX : 0;
    const canScrollY = panel.scrollHeight > panel.clientHeight;
    const canScrollX = panel.scrollWidth > panel.clientWidth;
    if (!canScrollY && !canScrollX) return;
    if (e.cancelable) e.preventDefault();
    e.stopPropagation();
    if (dy) panel.scrollTop += dy;
    if (dx) panel.scrollLeft += dx;
  }, [hoverInfo]);

  const handleScrollablePanelWheel = useCallback((e) => {
    const panel = e.currentTarget;
    if (!panel) return;
    const dy = typeof e.deltaY === 'number' ? e.deltaY : 0;
    const dx = typeof e.deltaX === 'number' ? e.deltaX : 0;
    const canScrollY = panel.scrollHeight > panel.clientHeight;
    const canScrollX = panel.scrollWidth > panel.clientWidth;
    if (!canScrollY && !canScrollX) return;
    if (e.cancelable) e.preventDefault();
    e.stopPropagation();
    if (dy) panel.scrollTop += dy;
    if (dx) panel.scrollLeft += dx;
  }, []);

  const isStepProcessingRef = useRef(false);
  const isHiddenRef = useRef(typeof document !== 'undefined' ? document.hidden : false);
  const [visibilityRevision, setVisibilityRevision] = useState(0);

  useEffect(() => {
    if (typeof document === 'undefined') return undefined;
    const onVisibilityChange = () => {
      isHiddenRef.current = !!document.hidden;
      if (document.hidden) return;

      setVisibilityRevision(prev => prev + 1);

      if (
        firstRoundTimerRef.current
        && autoPlay
        && gameState?.phase === 'battle'
        && !gameState?.lastAction
      ) {
        clearTimeout(firstRoundTimerRef.current);
        firstRoundTimerRef.current = null;
        if (runRoundRef.current) {
          runRoundRef.current();
        }
      }

      if (
        aiDifficulty
        && phase === 'movement'
        && movementRef.current?.movementPhase
      ) {
        aiMoveInProgressRef.current = null;
      }
    };
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => document.removeEventListener('visibilitychange', onVisibilityChange);
  }, [autoPlay, aiDifficulty, gameState?.lastAction, gameState?.phase, phase]);

  const movement = useMovement({
    p1Board, p2Board, p3Board, p1Reserve: p1ReserveBoard, p2Reserve: p2ReserveBoard, p3Reserve: p3ReserveBoard,
    setP1Board, setP2Board, setP3Board, setP1ReserveBoard, setP2ReserveBoard, setP3ReserveBoard,
    priorityPlayer, setPriorityPlayer, addLog, setGameState: setPhase,
    aiDifficulty,
    // A watcher is never the side that moves ('watch' matches no side).
    localSide: spectating ? 'watch' : localSide,
    serverMovementPhase: gameState?.movementPhase || null,
    playerNames: matchPlayers,
    waitingNote: asyncDuel ? 'They’ll be alerted' : null,
    onServerMove: socket ? ((sourceId, targetId) => {
      // The engine only starts a movement phase after its final animation ACK.
      // Do not discard a valid move while the client finishes that animation.
      socket.emit('movementMove', { sourceId, targetId });
    }) : null
  });

  // Notify server when movement completes so it can persist the new boards.
  const prevMovementRef = useRef(null);
  useEffect(() => {
    if (gameState?.movementPhase) return;
    const prev = prevMovementRef.current;
    const current = movement?.movementPhase || null;
    prevMovementRef.current = current;
    if (prev && !current && phase === 'ready' && socket && !spectating) {
      socket.emit('movementComplete', {
        p1Main: p1Board,
        p2Main: p2Board,
        ...(gameMode === 'ffa3' ? { p3Main: p3Board } : {}),
        p1Reserve: p1ReserveBoard,
        p2Reserve: p2ReserveBoard,
        ...(gameMode === 'ffa3' ? { p3Reserve: p3ReserveBoard } : {}),
        priorityPlayer
      });
    }
  }, [gameState?.movementPhase, movement?.movementPhase, phase, socket, p1Board, p2Board, p3Board, p1ReserveBoard, p2ReserveBoard, p3ReserveBoard, priorityPlayer, gameMode]);

  // Fallback: if we receive a full gameState update with roundComplete,
  // ensure movement starts even if animation events were missed.
  useEffect(() => {
    if (!autoPlay) return;
    if (!gameState || !gameState.lastAction) return;
    if (gameState.lastAction.type !== 'roundComplete') return;
    if (gameState.lastAction.winner) return;
    if (gameOver) return;
    if (!movement || movement.movementPhase) return;

    const t = setTimeout(() => {
      if (movement && movement.startMovementPhase && !movement.movementPhase) {
        movement.startMovementPhase();
      }
    }, Math.max(50, Math.floor(200 / Math.max(1, Number(normalizedBattleSpeed || 1)))));
    return () => clearTimeout(t);
  }, [autoPlay, gameState?.lastAction?.type, movement, movement?.movementPhase, normalizedBattleSpeed]);

  // animation API (provided when app is wrapped with <AnimationLayer>)
  const { play } = useAnimations();

  // Event queue to serialise animation events and avoid progressive timing drift
  const eventQueueRef = useRef([]);
  const processingQueueRef = useRef(false);
  const catchupSpeedRef = useRef(1);
  const queueLastProgressAtRef = useRef(Date.now());

  // Every wait in the battle animation runs at the chosen play speed.
  const sleep = ms => new Promise(res => setTimeout(res, Number(ms || 0) / playSpeedRef.current));
  // Play a spell animation at the chosen play speed and wait until it has
  // really finished, so the hit's numbers never show before the hit lands.
  // A picture that has to load first starts late; this waits for that too.
  // If it never reports back (picture failed, tab hidden), go on anyway.
  // What the current cast's animations have covered, so a hero hit by the
  // spell somewhere its animation never went (Exorcism hitting the enemy who
  // cast the debuff) gets the animation too before its number shows.
  const castCoverRef = useRef(null);
  const playAndWait = (opts) => new Promise(resolve => {
    if (castCoverRef.current && opts && opts.from && opts.to) {
      castCoverRef.current.segments.push({ from: opts.from, to: opts.to, size: Number((opts.props && opts.props.size) || 0) });
    }
    const ms = Math.max(simulation ? 20 : 60, Number((opts && opts.duration) || 600) / playSpeedRef.current);
    let settled = false;
    let guard = null;
    const finish = () => {
      if (settled) return;
      settled = true;
      clearTimeout(guard);
      resolve();
    };
    guard = setTimeout(finish, ms + 2500);
    try {
      const started = play({ ...opts, duration: ms, onFinish: finish });
      if (started == null) finish();
    } catch (e) {
      finish();
    }
  });
  const scaleClientDelay = (ms, minMs = 0) => {
    const baseSpeed = Math.max(1, Number(normalizedBattleSpeed || 1));
    const catchup = Math.max(1, Number(catchupSpeedRef.current || 1));
    return Math.max(Number(minMs || 0), Math.floor(Number(ms || 0) / (baseSpeed * catchup)));
  };

  // Health shown early: a damage or heal number changes the hero's Health at
  // the moment it appears, although the step that applies it comes a little
  // later. Keyed 'p1:4'; `snap` is the Health the steps still carried then.
  const hpShownRef = useRef({});
  const lastStepStateRef = useRef(null);
  const lastStepTypeRef = useRef(null);
  const withShownHealth = (board, side) => {
    const shown = hpShownRef.current;
    let out = board;
    Object.keys(shown).forEach(key => {
      const [s, i] = key.split(':');
      if (s !== side) return;
      const idx = Number(i);
      const tile = out && out[idx];
      if (!tile || !tile.hero) return;
      // The steps have moved on (the change landed or something else did): drop it.
      if (tile.currentHealth !== shown[key].snap) { delete shown[key]; return; }
      if (out === board) out = board.slice();
      out[idx] = { ...tile, currentHealth: shown[key].hp };
    });
    return out;
  };
  const showPulseHealth = (action, prevState) => {
    if (!action || !action.target || !action.state) return;
    if (action.action !== 'damage' && action.action !== 'heal') return;
    const boardName = String(action.target.boardName || '');
    if (/reserve/i.test(boardName)) return;
    const side = boardNameToSide(boardName);
    const idx = Number(action.target.index);
    const snapTile = (action.state[`${side}Main`] || [])[idx];
    if (!snapTile || !snapTile.hero || typeof snapTile.currentHealth !== 'number') return;
    // Some pulses come after their change was already applied: nothing to do.
    const prevTile = prevState && (prevState[`${side}Main`] || [])[idx];
    if (prevTile && typeof prevTile.currentHealth === 'number' && prevTile.currentHealth !== snapTile.currentHealth) return;
    const key = `${side}:${idx}`;
    const prior = hpShownRef.current[key];
    const base = (prior && prior.snap === snapTile.currentHealth) ? prior.hp : snapTile.currentHealth;
    const amount = Math.abs(Number(action.amount || 0));
    let hp = action.action === 'damage' ? Math.max(Math.min(0, base), base - amount) : base + amount;
    const uncapped = !!(snapTile.hero.monster === true || snapTile.hero.towerNoHealthCap);
    if (action.action === 'heal' && !uncapped) hp = Math.min(Math.max(15, base), hp);
    hpShownRef.current[key] = { snap: snapTile.currentHealth, hp };
    const setBoard = side === 'p1' ? setP1Board : (side === 'p2' ? setP2Board : setP3Board);
    setBoard(prev => withShownHealth(prev || [], side));
  };
  // Steps after which the boards carry every change made so far.
  const SETTLED_STEP_TYPES = new Set(['castApplied', 'pulsesApplied', 'reactionsApplied', 'energyApplied', 'deathApplied', 'bossSummon', 'roundComplete', 'gameEnd', 'preCast', 'precast', 'cast']);

  const applyStateSnapshot = (snapshot, opts = {}) => {
    if (!snapshot) return;
    if (opts.boardsOnly) {
      setP1Board(withShownHealth(snapshot.p1Main || [], 'p1'));
      setP2Board(withShownHealth(snapshot.p2Main || [], 'p2'));
      if (Object.prototype.hasOwnProperty.call(snapshot, 'p3Main')) setP3Board(withShownHealth(snapshot.p3Main || [], 'p3'));
      setP1ReserveBoard(snapshot.p1Reserve || []);
      setP2ReserveBoard(snapshot.p2Reserve || []);
      if (Object.prototype.hasOwnProperty.call(snapshot, 'p3Reserve')) setP3ReserveBoard(snapshot.p3Reserve || []);
      return;
    }
    
    setP1Board(withShownHealth(snapshot.p1Main || [], 'p1'));
    setP2Board(withShownHealth(snapshot.p2Main || [], 'p2'));
    if (Object.prototype.hasOwnProperty.call(snapshot, 'p3Main')) setP3Board(withShownHealth(snapshot.p3Main || [], 'p3'));
    setP1ReserveBoard(snapshot.p1Reserve || []);
    setP2ReserveBoard(snapshot.p2Reserve || []);
    if (Object.prototype.hasOwnProperty.call(snapshot, 'p3Reserve')) setP3ReserveBoard(snapshot.p3Reserve || []);
    setPriorityPlayer(snapshot.priorityPlayer || 'player1');
    // Use server's phase if available, otherwise default to 'ready'
    if (snapshot.phase) {
      setPhase(snapshot.phase);
    } else {
      setPhase('ready');
    }
  };

  // A spell hit a hero its animation didn't reach: send the animation there
  // first (from where it last landed), so the number follows a hit.
  const playCastFollowUp = async (tileKey, boardName) => {
    const cover = castCoverRef.current;
    if (!cover || !cover.animName || !play || !tileKey) return;
    if (tileKey === cover.casterKey || /reserve/i.test(String(boardName || ''))) return;
    const center = getTileCenter(tileKey);
    if (!center) return;
    const el = getTileElement(tileKey);
    const tileRadius = el ? Math.max(20, el.getBoundingClientRect().width * 0.5) : 40;
    const distToSegment = (p, a, b) => {
      const vx = b.x - a.x, vy = b.y - a.y;
      const len2 = vx * vx + vy * vy;
      const t = len2 > 0 ? Math.max(0, Math.min(1, ((p.x - a.x) * vx + (p.y - a.y) * vy) / len2)) : 0;
      return Math.hypot(p.x - (a.x + t * vx), p.y - (a.y + t * vy));
    };
    const covered = cover.segments.some(seg => distToSegment(center, seg.from, seg.to) <= Math.max(tileRadius, seg.size / 2));
    if (covered) return;
    const last = cover.segments[cover.segments.length - 1];
    const from = last ? last.to : getTileCenter(cover.casterKey);
    if (!from) return;
    await playAndWait({ name: cover.animName, from, to: center, duration: cover.duration, props: cover.props || {} });
  };

  // The round's paths stay on the board (see battle/RoundTraces.jsx): a move's
  // lines appear once it has gone off, and fade 5 seconds after the round ends
  // (or when the next one starts, if that comes first).
  const [traces, setTraces] = useState([]);
  const showTraces = useSpellTraces();
  const tracesRef = useRef({ round: 0, list: [] });
  const [tracesLeaving, setTracesLeaving] = useState(false);
  const traceTimerRef = useRef(null);
  const keepTraces = () => { clearTimeout(traceTimerRef.current); setTracesLeaving(false); };
  const setTraceList = (list) => { tracesRef.current.list = list; setTraces(list); };
  const clearTracesSoon = () => {
    keepTraces();
    traceTimerRef.current = setTimeout(() => {
      setTracesLeaving(true);
      traceTimerRef.current = setTimeout(() => { setTraceList([]); setTracesLeaving(false); }, 500);
    }, 5000);
  };
  useEffect(() => () => clearTimeout(traceTimerRef.current), []);
  const traceIdRef = useRef(0);
  const roundEndRef = useRef(null); // where everyone stood as the round ended
  const openTraceRef = useRef(null); // the move still landing: { id, type, before }
  const handleAnimationAction = async (step, options = {}) => {
    if (step && step.seq === 1 && !options.replay) { tracesRef.current.round += 1; keepTraces(); setTraceList([]); }
    if (step && step.type === 'roundComplete' && !options.replay) roundEndRef.current = boardsOf(step.state || lastStepStateRef.current);
    const lines = traceLines(step, preCastMovesRef.current);
    const mini = isMini(step);
    const before = lastStepStateRef.current;
    const landing = openTraceRef.current;
    const round = tracesRef.current.round;
    const draw = () => {
      if (!step || round !== tracesRef.current.round || (options.replay && !replayingRef.current)) return;
      const { list, open } = drawStep(tracesRef.current.list, landing, { step, lines, id: ++traceIdRef.current, before });
      if (open !== landing && (open || openTraceRef.current === landing)) openTraceRef.current = open;
      if (list !== tracesRef.current.list) setTraceList(list);
    };
    // An effect's line comes with its hit; a spell's, once it has gone off.
    if (mini) draw();
    try {
      await playStep(step, options);
    } finally {
      if (!mini) draw();
      if (step && (step.type === 'roundComplete' || step.type === 'gameEnd') && !options.replay) clearTracesSoon();
    }
  };

  const reactCard = (target, reaction) => {
    const card = document.querySelector(`[data-board-token="${tokenOf(target)}"]`);
    moveCard(card, { ...reaction, speed: playSpeedRef.current * catchupSpeedRef.current });
  };

  const playStep = async (lastAction, options = {}) => {
    const skipVisuals = !!options.skipVisuals;
    const isReplay = !!options.replay;

    if (!lastAction || !lastAction.type) return;

    if (lastAction.type === 'preCast' || lastAction.type === 'precast' || lastAction.type === 'roundComplete') {
      preCastMovesRef.current = [];
    } else if (lastAction.type !== 'cast' && lastAction.from && lastAction.to
      && typeof lastAction.from.index === 'number' && typeof lastAction.to.index === 'number') {
      preCastMovesRef.current.push({ from: lastAction.from, to: lastAction.to });
    }

    if (typeof lastAction.seq === 'number' && !isReplay) {
      lastProcessedSeqRef.current = lastAction.seq;
    }

    // A hit's log line waits for any animation still flying to it (see effectPulse).
    let pulseLogged = lastAction.type !== 'effectPulse' || skipVisuals;
    if (!isReplay && pulseLogged) appendCombatEntriesForAction(lastAction);
    const logPulse = () => {
      if (pulseLogged || isReplay) return;
      pulseLogged = true;
      appendCombatEntriesForAction(lastAction);
    };

    if (lastAction.type === 'onRoundStartTriggered' || lastAction.type === 'roundComplete') {
      lastPulseSeenRef.current = {};
    }

    if (SETTLED_STEP_TYPES.has(lastAction.type) || isReplay || skipVisuals) hpShownRef.current = {};
    if (['castApplied', 'roundComplete', 'gameEnd', 'preCast', 'precast'].includes(lastAction.type)) castCoverRef.current = null;
    const prevStepState = lastStepStateRef.current;
    const prevStepType = lastStepTypeRef.current;
    lastStepTypeRef.current = lastAction.type;
    if (lastAction.state) {
      lastStepStateRef.current = lastAction.state;
      applyStateSnapshot(lastAction.state, { boardsOnly: isReplay });
    }

    if (skipVisuals) {
      if (lastAction.winner) {
        setGameOver(lastAction.winner);
      }
      return;
    }

    // Helper for deduplication: returns a unique key for each emote/pulse
    const getPulseKey = (action) => {
      if (!action) return '';
      if (action.type === 'effectPulse' || action.type === 'energyIncrement') {
        const t = action.target || {};
        if (typeof action.seq === 'number') return `${action.type}:${action.seq}`;
        // Include reactionIndex and owner info for Prayer-type reactions to distinguish sources
        const reactionId = action.reactionIndex != null ? `:rx${action.reactionIndex}` : '';
        const ownerId = action.ownerBoardName && typeof action.ownerIndex === 'number'
          ? `:owner${action.ownerBoardName}:${action.ownerIndex}`
          : '';
        // Include both effectName and source for passives like Frenzy
        const sourceName = action.effectName || action.source || '';
        return `${action.type}:${t.boardName}:${t.index}:${action.action || ''}:${action.amount || ''}:${sourceName}${reactionId}${ownerId}`;
      }
      return `${action.type}:${JSON.stringify(action)}`;
    };

    const playPendingSecondaryForTarget = async (boardName, index) => {
      const pending = pendingSecondaryRef.current;
      if (!pending || !boardName || typeof index !== 'number') return;
      const tside = boardNameToSide(boardName);
      const targetKey = `${tside}:${index}`;
      const targetRowKey = `${tside}:${indexToRow(index, tside)}`;
      const matches = Array.isArray(pending.targets) && pending.targets.length > 0
        ? pending.targets.some(t => t && String(t.boardName).startsWith(tside) && Number(t.index) === Number(index))
        : true;
      if (!matches) return;
      if (pending.mode === 'rowSweep' ? pending.played.has(targetRowKey) : pending.played.has(targetKey)) return;

      if (pending.mode === 'rowSweep') {
        const row = indexToRow(index, tside);
        const rowIndices = [];
        for (let i = 0; i < 9; i++) {
          if (indexToRow(i, tside) === row) rowIndices.push(i);
        }
        const rowAnchors = rowIndices
          .map(idx => ({ idx, center: getTileCenter(`${tside}:${idx}`) }))
          .filter(entry => !!entry.center);
        const { start: startCenter, end: endCenter } = lineEnds(rowAnchors.map(a => a.center));
        if (play && startCenter && endCenter) {
          const pendingRowProps = { ...(pending.props || {}), aimDeg: sweepAimDeg(pending.casterCenter, startCenter, endCenter) };
          if (pending.soundFile) {
            sfxManager.playSound({
              src: getAssetPath(pending.soundFile),
              baseVolume: pending.soundVolume,
              delayMs: pending.soundDelayMs,
              startTime: pending.soundStartTime,
              endTime: pending.soundEndTime
            });
          }
          await playAndWait({ name: pending.name, from: startCenter, to: endCenter, duration: pending.duration, props: pendingRowProps });
        }
        pending.played.add(targetRowKey);
      } else {
        const targetCenter = getTileCenter(targetKey);
        if (play && targetCenter) {
          if (pending.soundFile) {
            sfxManager.playSound({
              src: getAssetPath(pending.soundFile),
              baseVolume: pending.soundVolume,
              delayMs: pending.soundDelayMs,
              startTime: pending.soundStartTime,
              endTime: pending.soundEndTime
            });
          }
          await playAndWait({ name: pending.name, from: targetCenter, to: targetCenter, duration: pending.duration, props: pending.props || {} });
        }
        pending.played.add(targetKey);
      }

      if (Array.isArray(pending.expectedPlays) && pending.expectedPlays.length > 0) {
        if (pending.played.size >= pending.expectedPlays.length) pendingSecondaryRef.current = null;
      } else if (pending.targets && pending.played.size >= pending.targets.length) {
        pendingSecondaryRef.current = null;
      }
    };

    // Deduplicate emotes/pulses
    if (['effectPulse', 'energyIncrement'].includes(lastAction.type)) {
      const pulseKey = getPulseKey(lastAction);
      if (lastPulseSeenRef.current[pulseKey]) {
        logPulse();
        return;
      }
      
      lastPulseSeenRef.current[pulseKey] = Date.now();
    }

    if (lastAction.type === 'roundComplete' || lastAction.type === 'gameEnd') {
      // Handle winner detection from step events (important for local games where
      // gameState isn't emitted until after animations complete)
      const winner = lastAction.winner;
      if (winner && !gameOver) {
        setGameOver(winner);
      }
      
      if (lastAction.type === 'roundComplete' && autoPlay && !lastAction.winner && movement && movement.startMovementPhase) {
        await sleep(scaleClientDelay(300));
        movement.startMovementPhase();
      }
    } else if (lastAction.type === 'bossSummon') {
      // The boss lights up, and its new minions appear glowing.
      const lit = [`p2:${lastAction.index}`, ...lastAction.summoned.map(m => `${lastAction.inReserve ? 'p2Reserve' : 'p2'}:${m.index}`)];
      setEventsMap(prev => ({ ...prev, ...Object.fromEntries(lit.map(k => [k, [...(prev[k] || []), { kind: 'augment-glow' }]])) }));
      await sleep(scaleClientDelay(900));
      setEventsMap(prev => {
        const next = { ...prev };
        lit.forEach(k => { next[k] = (next[k] || []).filter(ev => ev.kind !== 'augment-glow'); if (!next[k].length) delete next[k]; });
        return next;
      });
    } else if (lastAction.type === 'postCastWait') {
      // Wait after each cast (duration provided by server). Right after the
      // cast's animation the hit has just landed, so its numbers follow at
      // once; the full wait stays as the pause between one cast and the next.
      const dur = Number(lastAction.duration || 500) || 500;
      await sleep(prevStepType === 'cast' ? Math.min(dur, 80) : dur);
    } else if (lastAction.type === 'effectApplied') {
      if (lastAction.phase === 'secondary' && lastAction.target && lastAction.target.boardName) {
        await playPendingSecondaryForTarget(lastAction.target.boardName, Number(lastAction.target.index));
      }
      const kind = (getEffectByName(lastAction.effectName) || {}).kind;
      if (kind === 'debuff') reactCard(lastAction.target, { damage: DEBUFF_SHAKE });
      else if (kind === 'buff') reactCard(lastAction.target, { boost: true });
      await sleep(scaleClientDelay(300));
    } else if (lastAction.type === 'effectPreCast') {
      if (lastAction.target && lastAction.target.boardName) {
        const tside = boardNameToSide(lastAction.target.boardName);
        const tkey = `${tside}:${lastAction.target.index}`;
        const isReactionPrecast = lastAction.reactionIndex != null || lastAction.effectName === 'Prayer'
          || (lastAction.ownerBoardName && typeof lastAction.ownerIndex === 'number');
        const isAugmentProc = lastAction.effectName === 'Thorns';
        if (isReactionPrecast && lastAction.ownerBoardName && typeof lastAction.ownerIndex === 'number' && !isAugmentProc) {
          const oSide = boardNameToSide(lastAction.ownerBoardName);
          const ownerKey = `${oSide}:${lastAction.ownerIndex}`;
          setEffectPrecastMap(prev => ({
            ...prev,
            [ownerKey]: { effectName: lastAction.effectName, effectIndex: lastAction.effectIndex }
          }));
          setTimeout(() => {
            setEffectPrecastMap(prev => {
              const next = { ...prev };
              delete next[ownerKey];
              return next;
            });
          }, scaleClientDelay(250, 60));
        } else if (!isAugmentProc) {
          setEventsMap(prev => {
            const next = { ...prev };
            next[tkey] = next[tkey] || [];
            next[tkey].push({ kind: 'precast', spellId: lastAction.effectName || 'Effect', scale: typeof lastAction.scale === 'number' ? lastAction.scale : 1 });
            return next;
          });
        }
        setTimeout(() => {
          setEventsMap(prev => {
            const n = { ...prev };
            if (n[tkey]) {
              n[tkey] = n[tkey].filter(ev => ev.kind !== 'precast');
              if (n[tkey].length === 0) delete n[tkey];
            }
            return n;
          });
          }, isReactionPrecast ? scaleClientDelay(300) : scaleClientDelay(2000));
        await sleep(isReactionPrecast ? 0 : scaleClientDelay(500));
      }
    } else if (lastAction.type === 'preCast' || lastAction.type === 'precast') {
      if (lastAction.caster && lastAction.caster.boardName) {
        const casterSide = boardNameToSide(lastAction.caster.boardName);
        const casterKey = `${casterSide}:${lastAction.caster.index}`;
        const spellDef = getSpellById(lastAction.spellId) || {};
        const hideCasterDuringPreCast = (typeof spellDef.hideCasterDuringPreCast === 'boolean')
          ? spellDef.hideCasterDuringPreCast
          : !!spellDef.hideCasterDuringCast;
        const hideCasterEventId = hideCasterDuringPreCast ? `hide-caster-pre:${Date.now()}-${Math.random().toString(36).slice(2, 6)}` : null;
        setEventsMap(prev => {
          const next = { ...prev };
          next[casterKey] = next[casterKey] || [];
          next[casterKey].push({ kind: 'precast', spellId: lastAction.spellId });
          return next;
        });
        // clear visual after 2s (non-blocking)
        setTimeout(() => {
          setEventsMap(prev => {
            const n = { ...prev };
            if (n[casterKey]) {
              n[casterKey] = n[casterKey].filter(ev => ev.kind !== 'precast' || ev.spellId !== lastAction.spellId);
              if (n[casterKey].length === 0) delete n[casterKey];
            }
            return n;
          });
        }, scaleClientDelay(2000));
        if (play && lastAction.animation) {
          const cfg = SPELL_CONFIG[lastAction.animation] || null;
          const uiScale = getUiScale();
          const casterBoardArr = casterSide === 'p1' ? p1Board : (casterSide === 'p2' ? p2Board : p3Board);
          const casterTile = (casterBoardArr || [])[Number(lastAction.caster.index)] || null;
          const casterSpriteScale = Number(casterTile?.hero?.spriteScale || 1);
          const scaleToCaster = !!spellDef.animationScaleToCaster;
          const scaleMult = Number(spellDef.preCastAnimationScaleMultiplier || spellDef.animationScaleMultiplier || 1);
          const resolvedScale = scaleToCaster ? Math.max(1, casterSpriteScale) * Math.max(0.1, scaleMult) : 1;
          const props = cfg ? {
            sprite: getAssetPath(cfg.file),
            frames: cfg.frames,
            cols: cfg.cols,
            rows: cfg.rows,
            size: Math.round((cfg.maxDisplaySize || 96) * uiScale * resolvedScale)
          } : {};
          const alignToCasterSpriteCenter = !!spellDef.alignToCasterSpriteCenter;
          const preNudgeX = Number(spellDef.preCastAnimationAnchorNudgeX ?? spellDef.animationAnchorNudgeX ?? 0);
          const preNudgeY = Number(spellDef.preCastAnimationAnchorNudgeY ?? spellDef.animationAnchorNudgeY ?? 0);
          const preBaseCenter = alignToCasterSpriteCenter
            ? (getTileVisualSpriteCenter(casterKey, casterTile) || getTileCenter(casterKey))
            : getTileCenter(casterKey);
          const casterCenter = preBaseCenter
            ? { x: Math.round(preBaseCenter.x + preNudgeX), y: Math.round(preBaseCenter.y + preNudgeY) }
            : null;
          const animDuration = scaleClientDelay(Number(lastAction.animationMs || 600), simulation ? 30 : 120);
          if (casterCenter) {
            if (hideCasterDuringPreCast) {
              setEventsMap(prev => {
                const next = { ...prev };
                next[casterKey] = next[casterKey] || [];
                next[casterKey].push({ kind: 'hide-caster', id: hideCasterEventId });
                return next;
              });
            }
            await playAndWait({ name: lastAction.animation, from: casterCenter, to: casterCenter, duration: animDuration, props });
          } else {
            await sleep(scaleClientDelay(500));
          }
        } else {
          // Wait 500ms for precast glow
          await sleep(scaleClientDelay(500));
        }
        if (hideCasterDuringPreCast) {
          setEventsMap(prev => {
            const n = { ...prev };
            if (n[casterKey]) {
              n[casterKey] = n[casterKey].filter(ev => !(ev && ev.kind === 'hide-caster' && ev.id === hideCasterEventId));
              if (n[casterKey].length === 0) delete n[casterKey];
            }
            return n;
          });
        }
      }
    } else if (lastAction.type === 'cast') {
      // A tie with the other side was broken by priority: show the sign
      // hand over before the spell plays.
      const tieOrder = lastAction.why && lastAction.why.order;
      if (tieOrder && tieOrder.usedPriority && tieOrder.priorityAfter) {
        setPriorityPlayer(tieOrder.priorityAfter);
        setPriorityHandoff({ from: null, label: 'Tie! Priority used' });
        setPriorityTieKey(k => k + 1);
        lastHandoffAtRef.current = Date.now();
        await sleep(scaleClientDelay(SIGN_TIE_MS));
        await explainTie(lastAction);
      }
      const casterSide = boardNameToSide(lastAction.caster && lastAction.caster.boardName || '');
      const casterKey = `${casterSide}:${lastAction.caster.index}`;
      const spellId = lastAction.spellId;
      const isAvalanche = spellId === 'avalanche';
      const animationSpellId = lastAction.copiedSpellId || spellId;
      const spellDef = getSpellById(animationSpellId) || {};
      const castAnimationDuration = scaleClientDelay(Number(lastAction.animationMs || 1200), simulation ? 30 : 120);
      const secondaryAnimationDuration = scaleClientDelay(Number(lastAction.secondaryAnimationMs || lastAction.animationMs || 1200), 120);
      pendingSecondaryRef.current = null;
      castCoverRef.current = { casterKey, segments: [], animName: null, props: null, duration: castAnimationDuration };
      const hideCasterDuringCast = !!spellDef.hideCasterDuringCast;
      const hideCasterEventId = hideCasterDuringCast ? `hide-caster-cast:${Date.now()}-${Math.random().toString(36).slice(2, 6)}` : null;

      // Show dice roll animation if this spell has roll info
      if (!isAvalanche && spellDef.showRollAnimation !== false && lastAction.rollInfo && lastAction.rollInfo.die && lastAction.rollInfo.roll) {
        setDiceRoll(lastAction.rollInfo);
        // Keep dice visible for 1.5 seconds before spell animation plays
        await sleep(scaleClientDelay(1500));
        setDiceRoll(null);
      }

      const animName = (spellDef && spellDef.animation) || lastAction.animation || null;
      if (play && animName) {
        // Build token center map from DOM
        const tokenCenterMap = {};
        try {
          Array.from(document.querySelectorAll('[data-board-token],[data-token]')).forEach(el => {
            const v = el.getAttribute('data-board-token') || el.getAttribute('data-token');
            if (!v) return;
            try {
              const r = el.getBoundingClientRect();
              tokenCenterMap[v] = {
                x: Math.round(r.left + r.width / 2 + window.scrollX),
                y: Math.round(r.top + r.height / 2 + window.scrollY)
              };
            } catch (e) {}
          });
        } catch (e) {}

        const targetDescriptors = (spellDef && spellDef.spec && Array.isArray(spellDef.spec.targets)) ? spellDef.spec.targets : [];
        const results = Array.isArray(lastAction.results) ? lastAction.results : [];
        const allTargetTokens = results.map(r => r && r.target).filter(Boolean);
        const secondaryTargetKeys = new Set(
          (Array.isArray(lastAction.secondaryTargets) ? lastAction.secondaryTargets : results
            .filter(r => r && r.phase === 'secondary' && r.target)
            .map(r => r.target)
          )
            .filter(Boolean)
            .map(t => `${boardNameToSide(t.boardName)}:${t.index}`)
        );
        const inferredPrimaryTargets = (spellDef.animationSecondary
          ? allTargetTokens.filter(tgt => !secondaryTargetKeys.has(`${boardNameToSide(tgt.boardName)}:${tgt.index}`))
          : allTargetTokens
        );
        const explicitPrimaryTargets = Array.isArray(lastAction.primaryTargets)
          ? lastAction.primaryTargets.filter(t => t && t.boardName && typeof t.index === 'number')
          : [];
        const primaryTargetTokens = (explicitPrimaryTargets.length > 0 ? explicitPrimaryTargets : inferredPrimaryTargets);
        const firstTarget = (primaryTargetTokens.length > 0 ? primaryTargetTokens[0] : null);
        // Where a single target actually stands now: follow main-board moves made between
        // preCast and this cast step, so the animation lands on the hero, not its old tile.
        const preCastMoves = (preCastMovesRef.current || []).filter(m => {
          const fb = String((m.from && (m.from.board || m.from.boardName)) || '');
          const tb = String((m.to && (m.to.board || m.to.boardName)) || '');
          return fb && tb && !/reserve/i.test(fb) && !/reserve/i.test(tb) && boardNameToSide(fb) === boardNameToSide(tb);
        });
        preCastMovesRef.current = [];
        const keyAfterMoves = (tgt) => {
          const tside = boardNameToSide(tgt.boardName);
          let idx = Number(tgt.index);
          for (const m of preCastMoves) {
            if (boardNameToSide(String(m.from.board || m.from.boardName)) === tside && Number(m.from.index) === idx) idx = Number(m.to.index);
          }
          return `${tside}:${idx}`;
        };
        const descSide = (targetDescriptors[0] && targetDescriptors[0].side) ? targetDescriptors[0].side : 'enemy';
        const inferredSide = descSide === 'ally' ? casterSide : (gameMode === 'ffa3' ? null : (casterSide === 'p1' ? 'p2' : 'p1'));
        const targetSide = firstTarget ? boardNameToSide(firstTarget.boardName) : inferredSide;
        const config = SPELL_CONFIG[animName];
        const uiScale = getUiScale();
        const casterBoardArr = casterSide === 'p1' ? p1Board : (casterSide === 'p2' ? p2Board : p3Board);
        const casterTile = (casterBoardArr || [])[Number(lastAction.caster.index)] || null;
        const casterSpriteScale = Number(casterTile?.hero?.spriteScale || 1);
        const scaleToCaster = !!spellDef.animationScaleToCaster;
        const scaleMult = Number(spellDef.animationScaleMultiplier || 1);
        const alignToCasterSpriteCenter = !!spellDef.alignToCasterSpriteCenter;
        const castNudgeX = Number(spellDef.animationAnchorNudgeX || 0);
        const castNudgeY = Number(spellDef.animationAnchorNudgeY || 0);
        const resolvedScale = scaleToCaster ? Math.max(1, casterSpriteScale) * Math.max(0.1, scaleMult) : 1;
        const props = config ? {
          sprite: getAssetPath(config.file),
          frames: config.frames,
          cols: config.cols,
          rows: config.rows,
          size: Math.round((config.maxDisplaySize || 96) * uiScale * resolvedScale),
          upright: UPRIGHT_ART.has(animName)
        } : {};
        if (castCoverRef.current) {
          castCoverRef.current.animName = animName;
          castCoverRef.current.props = props;
        }
        const castBaseCenter = alignToCasterSpriteCenter
          ? (getTileVisualSpriteCenter(casterKey, casterTile) || tokenCenterMap[casterKey])
          : tokenCenterMap[casterKey];
        const casterCenter = castBaseCenter
          ? { x: Math.round(castBaseCenter.x + castNudgeX), y: Math.round(castBaseCenter.y + castNudgeY) }
          : null;

        const primaryDescriptorIndices = Array.isArray(lastAction.primaryDescriptorIndices)
          ? lastAction.primaryDescriptorIndices.filter(i => Number.isInteger(i) && i >= 0)
          : results
              .filter(r => r && r.phase === 'primary' && Number.isInteger(r.descriptorIndex) && r.descriptorIndex >= 0)
              .map(r => r.descriptorIndex);
        const descriptorSource = (primaryDescriptorIndices.length > 0)
          ? Array.from(new Set(primaryDescriptorIndices)).map(i => targetDescriptors[i]).filter(Boolean)
          : targetDescriptors;
        const targetTypes = descriptorSource.map(t => t && t.type).filter(Boolean);
        const isBoardSpell = targetTypes.includes('board');
        const isColumnSpell = targetTypes.includes('column');
        const secondaryAnimationMode = spellDef && spellDef.secondaryAnimationMode ? spellDef.secondaryAnimationMode : null;
        const boardTravelFromCaster = !!(spellDef && spellDef.animationBoardTravel);
        const boardCenterSingle = !!(spellDef && spellDef.animationBoardCenterSingle);
        // Include rowContainingLowestArmor so spells targeting the lowest-armor row behave like other row spells
        const isRowSpell = targetTypes.some(t => t === 'rowContainingHighestArmor' || t === 'rowContainingLowestArmor' || t === 'frontmostRowWithHero' || t === 'backmostRowWithHero' || t === 'frontTwoRows' || t === 'backRow' || t === 'rowWithHighestSumArmor' || t === 'rowWithMostHeroes');
        const isHealSpell = (spellDef && spellDef.spec && spellDef.spec.formula && spellDef.spec.formula.type === 'heal') || results.some(r => r && r.applied && r.applied.type === 'heal');
        const placement = isHealSpell ? 'inplace' : (spellDef.animationPlacement || 'travel');

        if (hideCasterDuringCast) {
          setEventsMap(prev => {
            const next = { ...prev };
            next[casterKey] = next[casterKey] || [];
            next[casterKey].push({ kind: 'hide-caster', id: hideCasterEventId });
            return next;
          });
        }

        // Play sound effect from action override or spell definition
        const { soundFile, soundVolume, soundDelayMs, soundStartTime, soundEndTime } = resolveSpellSoundProfile(spellDef, lastAction);
        if (soundFile) {
          try {
            sfxManager.playSound({
              src: getAssetPath(soundFile),
              baseVolume: soundVolume,
              delayMs: soundDelayMs,
              startTime: soundStartTime,
              endTime: soundEndTime
            });
          } catch (e) {
          }
        }

        if (animName && firstTarget) {
          if (isBoardSpell && targetSide) {
            // For board-wide spells, cover each targeted board with a single scaled animation
            const tokenSides = Array.from(
              new Set(primaryTargetTokens.map(t => boardNameToSide(t.boardName)).filter(Boolean))
            );
            const sidesToAnimate = tokenSides.length > 0 ? tokenSides : [targetSide];
            for (const side of sidesToAnimate) {
              const topLeftKey = `${side}:0`;
              const bottomRightKey = `${side}:8`;
              const topLeft = tokenCenterMap[topLeftKey];
              const bottomRight = tokenCenterMap[bottomRightKey];
              if (!topLeft || !bottomRight) continue;
              const boardCenterX = (topLeft.x + bottomRight.x) / 2;
              const boardCenterY = (topLeft.y + bottomRight.y) / 2;
              const boardCenter = { x: boardCenterX, y: boardCenterY };
              const boardWidth = Math.abs(bottomRight.x - topLeft.x) + 100;
              const boardHeight = Math.abs(bottomRight.y - topLeft.y) + 100;
              const boardSize = Math.max(boardWidth, boardHeight);
              const boardProps = boardCenterSingle ? { ...props } : { ...props, size: boardSize };
              const boardFrom = (boardTravelFromCaster && casterCenter) ? casterCenter : boardCenter;
              await playAndWait({ name: animName, from: boardFrom, to: boardCenter, duration: castAnimationDuration, props: boardProps });
            }
          } else if (spellId === 'multishot' && casterCenter && primaryTargetTokens.length > 0) {
            for (const tgt of primaryTargetTokens) {
              const tkey = keyAfterMoves(tgt);
              const tcenter = tokenCenterMap[tkey];
              if (!tcenter) continue;
              await playAndWait({ name: animName, from: casterCenter, to: tcenter, duration: castAnimationDuration, props });
            }
          } else if (placement === 'inplace' && !isRowSpell && !isColumnSpell && !isBoardSpell) {
            // Play in-place animation at each target (heal spells use this).
            // Consume Corpse removes its target and heals the caster: show the heal on the caster.
            const healsCasterInstead = !!(spellDef.spec && spellDef.spec.post && spellDef.spec.post.healCasterIfRemoved);
            const inplaceKeys = healsCasterInstead ? [casterKey] : primaryTargetTokens.map(keyAfterMoves);
            const playAt = async (tkey) => {
              const tcenter = tokenCenterMap[tkey];
              if (tcenter) await playAndWait({ name: animName, from: tcenter, to: tcenter, duration: castAnimationDuration, props });
            };
            if (spellDef.animateTargetsTogether) await Promise.all(inplaceKeys.map(playAt));
            else for (const tkey of inplaceKeys) await playAt(tkey);
          } else if (isRowSpell && targetSide && firstTarget) {
            const sortByX = (indices, side) => {
              indices.sort((a, b) => {
                const aPos = tokenCenterMap[`${side}:${a}`];
                const bPos = tokenCenterMap[`${side}:${b}`];
                const ax = aPos ? aPos.x : 0;
                const bx = bPos ? bPos.x : 0;
                if (ax !== bx) return ax - bx;
                return indexToColumn(a, side) - indexToColumn(b, side);
              });
            };
            const getBottomTopAnchors = (indices, side) => {
              const anchors = (indices || [])
                .map(idx => ({ idx, center: tokenCenterMap[`${side}:${idx}`] }))
                .filter(entry => !!entry.center);
              if (anchors.length === 0) return { start: null, end: null };
              const ends = lineEnds(anchors.map(a => a.center));
              return { start: { center: ends.start }, end: { center: ends.end } };
            };
            const primaryTargets = primaryTargetTokens;
            const tokenSides = Array.from(
              new Set(primaryTargets.map(t => boardNameToSide(t.boardName)).filter(Boolean))
            );
            const sidesToAnimate = tokenSides.length > 0 ? tokenSides : [targetSide];
            for (const side of sidesToAnimate) {
              const sideTargets = primaryTargets.filter(t => boardNameToSide(t.boardName) === side);
              if (spellId === 'coneOfCold') {
                const frontRowIndices = [];
                const middleRowIndices = [];
                for (let i = 0; i < 9; i++) {
                  const r = indexToRow(i, side);
                  if (r === 0) frontRowIndices.push(i);
                  if (r === 1) middleRowIndices.push(i);
                }
                const { start: startCenter, end: endCenter } = lineEnds(frontRowIndices.map(i => tokenCenterMap[`${side}:${i}`]));
                const findIndexByRowCol = (row, col) => {
                  for (let i = 0; i < 9; i++) {
                    if (indexToRow(i, side) === row && indexToColumn(i, side) === col) return i;
                  }
                  return null;
                };
                const frontMidIdx = findIndexByRowCol(0, 1);
                const middleMidIdx = findIndexByRowCol(1, 1);
                const frontMidCenter = frontMidIdx != null ? tokenCenterMap[`${side}:${frontMidIdx}`] : null;
                const middleMidCenter = middleMidIdx != null ? tokenCenterMap[`${side}:${middleMidIdx}`] : null;
                if (startCenter && endCenter) {
                  // Halfway between the front and middle rows, whichever way they run.
                  const off = (frontMidCenter && middleMidCenter)
                    ? { x: (middleMidCenter.x - frontMidCenter.x) / 2, y: (middleMidCenter.y - frontMidCenter.y) / 2 }
                    : { x: 0, y: 0 };
                  const rowSpacing = Math.hypot(off.x, off.y) * 2;
                  const rowLength = Math.hypot(endCenter.x - startCenter.x, endCenter.y - startCenter.y) + 100;
                  const coneProps = {
                    ...props,
                    size: Math.max(rowLength, rowSpacing + 100, Number(props?.size || 0)),
                    aimDeg: sweepAimDeg(casterCenter, startCenter, endCenter),
                  };
                  await playAndWait({
                    name: animName,
                    from: { x: startCenter.x + off.x, y: startCenter.y + off.y },
                    to: { x: endCenter.x + off.x, y: endCenter.y + off.y },
                    duration: castAnimationDuration,
                    props: coneProps
                  });
                }
              } else {
                const sideFirst = sideTargets[0];
                if (!sideFirst) continue;
                const row = indexToRow(sideFirst.index, side);
                const rowIndices = [];
                for (let i = 0; i < 9; i++) {
                  if (indexToRow(i, side) === row) rowIndices.push(i);
                }
                const { start, end } = getBottomTopAnchors(rowIndices, side);
                const startCenter = start ? start.center : null;
                const endCenter = end ? end.center : null;
                if (startCenter && endCenter) {
                  const rowProps = { ...props, aimDeg: sweepAimDeg(casterCenter, startCenter, endCenter) };
                  await playAndWait({ name: animName, from: startCenter, to: endCenter, duration: castAnimationDuration, props: rowProps });
                }
              }
            }
          } else if (isColumnSpell && targetSide) {
            const casterCol = indexToColumn(lastAction.caster.index, casterSide);
            const primaryTargets = primaryTargetTokens;
            const tokenSides = Array.from(
              new Set(primaryTargets.map(t => boardNameToSide(t.boardName)).filter(Boolean))
            );
            const sidesToAnimate = tokenSides.length > 0 ? tokenSides : [targetSide];
            const findIndexByRowCol = (row, col, side) => {
              for (let i = 0; i < 9; i++) {
                if (indexToRow(i, side) === row && indexToColumn(i, side) === col) return i;
              }
              return null;
            };
            const getRowSpacing = (side) => {
              const frontMidIdx = findIndexByRowCol(0, 1, side);
              const middleMidIdx = findIndexByRowCol(1, 1, side);
              const frontMidCenter = frontMidIdx != null ? tokenCenterMap[`${side}:${frontMidIdx}`] : null;
              const middleMidCenter = middleMidIdx != null ? tokenCenterMap[`${side}:${middleMidIdx}`] : null;
              if (!frontMidCenter || !middleMidCenter) return null;
              return Math.abs(middleMidCenter.y - frontMidCenter.y);
            };
            for (const side of sidesToAnimate) {
              const sideTargets = primaryTargets.filter(t => boardNameToSide(t.boardName) === side);
              const sideFirst = sideTargets[0];
              const sideCol = (sideFirst && typeof sideFirst.index === 'number')
                ? indexToColumn(sideFirst.index, side)
                : ((side !== casterSide) ? (2 - casterCol) : casterCol);
              const colIndices = columnIndicesForBoard(sideCol, side);
              const colAnchors = colIndices
                .map(idx => ({ idx, center: tokenCenterMap[`${side}:${idx}`] }))
                .filter(entry => !!entry.center);
              if (colAnchors.length === 0) continue;
              const p3CastingToOther = casterSide === 'p3' && side !== 'p3';
              // columnIndicesForBoard is ordered front->middle->back.
              // Use that deterministic order so travel always terminates at the back tile.
              const startBase = colAnchors[0] ? colAnchors[0].center : null;
              const endBase = colAnchors[colAnchors.length - 1] ? colAnchors[colAnchors.length - 1].center : null;
              if (!startBase || !endBase) continue;
              let startCenter = { ...startBase };
              const baseOffset = 120;
              const forceAboveTarget = side === 'p3' && casterSide !== 'p3';
              const rotateForP3Target = side === 'p3' && (casterSide === 'p1' || casterSide === 'p2') && side !== casterSide;
              const travelProps = props; // the sprite turns to face its travel direction
              const rowSpacing = (forceAboveTarget && getRowSpacing(side)) ? getRowSpacing(side) : null;
              const offset = (forceAboveTarget && rowSpacing)
                ? Math.max(40, Math.min(baseOffset, rowSpacing * 0.6))
                : baseOffset;
              if (forceAboveTarget) {
                startCenter = { x: startBase.x, y: startBase.y - offset };
              } else if (p3CastingToOther) {
                const dx = startBase.x - endBase.x;
                const dy = startBase.y - endBase.y;
                const dist = Math.hypot(dx, dy);
                if (dist > 0) {
                  startCenter = {
                    x: startBase.x + (dx / dist) * offset,
                    y: startBase.y + (dy / dist) * offset
                  };
                } else {
                  startCenter = { x: startBase.x, y: startBase.y - offset };
                }
              } else if (casterCenter) {
                const dx = casterCenter.x - startBase.x;
                const dy = casterCenter.y - startBase.y;
                const dist = Math.hypot(dx, dy);
                if (dist > 0) {
                  startCenter = {
                    x: startBase.x + (dx / dist) * offset,
                    y: startBase.y + (dy / dist) * offset
                  };
                } else {
                  startCenter = { x: startBase.x, y: startBase.y - offset };
                }
              } else {
                startCenter = { x: startBase.x, y: startBase.y - offset };
              }
              await playAndWait({ name: animName, from: startCenter, to: endBase, duration: castAnimationDuration, props: travelProps });
            }
          } else {
            if (primaryTargetTokens.length > 1) {
              const primaryTargets = primaryTargetTokens;
              const uniquePrimaryTargets = [];
              const seenPrimaryTargetKeys = new Set();
              for (const tgt of primaryTargets) {
                const key = `${boardNameToSide(tgt.boardName)}:${tgt.index}`;
                if (!seenPrimaryTargetKeys.has(key)) {
                  seenPrimaryTargetKeys.add(key);
                  uniquePrimaryTargets.push(tgt);
                }
              }

              for (const tgt of uniquePrimaryTargets) {
                const tkey = keyAfterMoves(tgt);
                const tcenter = tokenCenterMap[tkey];
                if (casterCenter && tcenter) {
                  await playAndWait({ name: animName, from: casterCenter, to: tcenter, duration: castAnimationDuration, props });
                }
              }
            } else {
              const targetKey = keyAfterMoves(firstTarget);
              const targetCenter = tokenCenterMap[targetKey];
              if (casterCenter && targetCenter) {
                await playAndWait({ name: animName, from: casterCenter, to: targetCenter, duration: castAnimationDuration, props });
              }
            }
          }

          // Defer optional secondary animation (e.g., Arcane Explosion adjacent hits)
          if (lastAction.secondaryAnimation) {
            const secName = lastAction.secondaryAnimation;
            const secCfg = SPELL_CONFIG[secName];
            const secUiScale = getUiScale();
            const secondarySoundProfile = resolveSpellSoundProfile(spellDef, lastAction, 'secondary');
            const secProps = secCfg ? {
              sprite: getAssetPath(secCfg.file),
              frames: secCfg.frames,
              cols: secCfg.cols,
              rows: secCfg.rows,
              size: Math.round((secCfg.maxDisplaySize || 96) * secUiScale)
            } : {};
            pendingSecondaryRef.current = {
              name: secName,
              duration: secondaryAnimationDuration,
              props: secProps,
              ...secondarySoundProfile,
              casterKey,
              casterCenter,
              targets: Array.isArray(lastAction.secondaryTargets) ? lastAction.secondaryTargets : [],
              mode: secondaryAnimationMode,
              expectedPlays: (secondaryAnimationMode === 'rowSweep' && Array.isArray(lastAction.secondaryTargets))
                ? Array.from(new Set((lastAction.secondaryTargets || []).map(t => {
                    const side = boardNameToSide(t && t.boardName);
                    const idx = Number(t && t.index);
                    if (!side || Number.isNaN(idx)) return null;
                    return `${side}:${indexToRow(idx, side)}`;
                  }).filter(Boolean)))
                : null,
              played: new Set()
            };
          }
        }

        // Set up secondary animation even if primary target was null (e.g., projectile missed)
        // This allows spells like "battle" to still play the secondary slash when projectile misses
        if (!firstTarget && lastAction.secondaryAnimation) {
          const secName = lastAction.secondaryAnimation;
          const secCfg = SPELL_CONFIG[secName];
          const secUiScale = getUiScale();
          const secondarySoundProfile = resolveSpellSoundProfile(spellDef, lastAction, 'secondary');
          const secProps = secCfg ? {
            sprite: getAssetPath(secCfg.file),
            frames: secCfg.frames,
            cols: secCfg.cols,
            rows: secCfg.rows,
            size: Math.round((secCfg.maxDisplaySize || 96) * secUiScale)
          } : {};
          pendingSecondaryRef.current = {
            name: secName,
            duration: secondaryAnimationDuration,
            props: secProps,
            ...secondarySoundProfile,
            casterKey,
            casterCenter,
            targets: Array.isArray(lastAction.secondaryTargets) ? lastAction.secondaryTargets : [],
            mode: secondaryAnimationMode,
            expectedPlays: (secondaryAnimationMode === 'rowSweep' && Array.isArray(lastAction.secondaryTargets))
              ? Array.from(new Set((lastAction.secondaryTargets || []).map(t => {
                  const side = boardNameToSide(t && t.boardName);
                  const idx = Number(t && t.index);
                  if (!side || Number.isNaN(idx)) return null;
                  return `${side}:${indexToRow(idx, side)}`;
                }).filter(Boolean)))
              : null,
            played: new Set()
          };
        }

        if (isAvalanche) {
          const rollResults = Array.isArray(lastAction.rollInfos)
            ? lastAction.rollInfos.filter(r => r && r.phase === 'primary' && r.target && r.rollInfo)
            : (Array.isArray(lastAction.results) ? lastAction.results : [])
                .filter(r => r && r.phase === 'primary' && r.target && r.applied && r.applied.rollInfo)
                .map(r => ({
                  target: r.target,
                  rollInfo: r.applied.rollInfo,
                  amount: Number((r.applied && r.applied.amount) || 0),
                  phase: r.phase || 'primary'
                }));
          for (const result of rollResults) {
            const tside = boardNameToSide(result.target.boardName);
            const amount = Number(result.amount || 0);
            if (result.rollInfo) {
              setDiceRoll(result.rollInfo);
              await sleep(scaleClientDelay(1000));
              setDiceRoll(null);
            }
            if (tside && Number.isFinite(amount)) {
              suppressDamagePulse(tside, Number(result.target.index), amount, 5000);
              reactCard(result.target, { damage: amount });
              showTimedTileEmote(
                tside,
                Number(result.target.index),
                { kind: 'damage', amount },
                `avalanche:${lastAction.seq || Date.now()}:${tside}:${result.target.index}`,
                2400
              );
            }
            await sleep(scaleClientDelay(500));
          }
        }
      } else {
        // No animation; tiny pause to keep ordering consistent
        await sleep(scaleClientDelay(50));
      }

      if (lastAction.noEffect && lastAction.caster && typeof lastAction.caster.index === 'number') {
        const missId = (typeof lastAction.seq === 'number')
          ? `seq:${lastAction.seq}:cast-miss`
          : `cast-miss:${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
        showMissEmote(casterSide, Number(lastAction.caster.index), missId);
        await sleep(scaleClientDelay(300));
      }

      if (hideCasterDuringCast) {
        setEventsMap(prev => {
          const n = { ...prev };
          if (n[casterKey]) {
            n[casterKey] = n[casterKey].filter(ev => !(ev && ev.kind === 'hide-caster' && ev.id === hideCasterEventId));
            if (n[casterKey].length === 0) delete n[casterKey];
          }
          return n;
        });
      }

      emoteDelayRef.current = 0;
    } else if (lastAction.type === 'spellMiss' || lastAction.type === 'dodgeRoll') {
      // Specter's Ghost rolls to dodge a spell aimed at it: the die is shown
      // (like Wild Punch's), then the spell misses (5-6) or lands.
      const dodged = lastAction.type === 'spellMiss';
      if (lastAction.roll) {
        const tref = lastAction.target || {};
        const tside = tref.boardName ? boardNameToSide(tref.boardName) : null;
        const tboard = tside && lastAction.state ? (String(tref.boardName).includes('Reserve') ? lastAction.state[`${tside}Reserve`] : lastAction.state[`${tside}Main`]) : null;
        const who = (tboard && tboard[tref.index] && tboard[tref.index].hero && tboard[tref.index].hero.name) || 'Specter';
        setDiceRoll({ dodge: true, dodged, die: lastAction.faces || 6, roll: lastAction.roll, minRoll: lastAction.minRoll || 5, who, effectName: lastAction.effectName || 'Ghost' });
        await sleep(scaleClientDelay(1500));
        setDiceRoll(null);
      }
      const missRef = dodged ? ((lastAction && lastAction.caster) || (lastAction && lastAction.target)) : null;
      if (missRef && missRef.boardName && typeof missRef.index === 'number') {
        const side = boardNameToSide(missRef.boardName);
        const missId = (typeof lastAction.seq === 'number')
          ? `seq:${lastAction.seq}:spell-miss`
          : `spell-miss:${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
        showMissEmote(side, Number(missRef.index), missId);
        await sleep(scaleClientDelay(250));
      }
    } else if (lastAction.type === 'postEffectDelay') {
      const dur = Number(lastAction.duration || 0) || 0;
      // block subsequent events for the duration
      await sleep(dur);
    } else if (lastAction.type === 'effectPulse') {
      if (!(lastAction.target && lastAction.target.boardName)) logPulse();
      if (lastAction.target && lastAction.target.boardName) {
        const tside = boardNameToSide(lastAction.target.boardName);
        const mainKey = `${tside}:${lastAction.target.index}`;

        let evPayload = null;
        if (lastAction.action === 'heal') evPayload = { kind: 'heal', amount: lastAction.amount };
        else if (lastAction.action === 'damage') evPayload = { kind: 'damage', amount: lastAction.amount };
        else if (lastAction.action === 'energy') evPayload = { kind: 'energy', amount: lastAction.amount };

        if (lastAction.phase === 'secondary' && pendingSecondaryRef.current) {
          await playPendingSecondaryForTarget(lastAction.target.boardName, Number(lastAction.target.index));
        }

        if (evPayload && evPayload.kind !== 'energy' && (!lastAction.effectName || lastAction.effectName === 'Spell')) {
          await playCastFollowUp(mainKey, lastAction.target.boardName);
        }
        logPulse();

        if (evPayload) {
          if (evPayload.kind === 'damage' && shouldSuppressDamagePulse(tside, Number(lastAction.target.index), evPayload.amount)) {
            return;
          }
          if (evPayload.kind === 'energy' && shouldSkipEnergyEmote(tside, lastAction.target.index, evPayload.amount)) {
            return;
          }
          const eventId = typeof lastAction.seq === 'number' ? `seq:${lastAction.seq}` : `ts:${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
          evPayload.id = eventId;
          const emoteKey = `${mainKey}:${evPayload.kind}:${evPayload.amount}`;
          if (lastAction.effectName === 'Prayer' && evPayload.kind === 'heal') {
            const prayerKey = `${mainKey}:${evPayload.amount}`;
            const lastPrayer = prayerEmoteRef.current[prayerKey];
            if (lastPrayer && (Date.now() - lastPrayer) < 800) {
              
              return;
            }
            prayerEmoteRef.current[prayerKey] = Date.now();
          }
          const lastSeen = recentEmoteRef.current[emoteKey];
          if (lastSeen && (Date.now() - lastSeen) < 300) {
            
          } else {
            recentEmoteRef.current[emoteKey] = Date.now();
          // The hero's Health changes together with its number.
          showPulseHealth(lastAction, prevStepState);
          if (evPayload.kind === 'damage') reactCard(lastAction.target, { damage: Number(evPayload.amount || 0) });
          else if (evPayload.kind === 'heal' && Number(evPayload.amount) > 0) reactCard(lastAction.target, { boost: true });
          // Add the emote to eventsMap
          setEventsMap(prev => {
            const next = { ...prev };
            next[mainKey] = next[mainKey] || [];
            // Only add if not already present (deduplication at render level)
            if (!next[mainKey].some(ev => ev.id === evPayload.id)) {
              
              next[mainKey].push(evPayload);
            } else {
              
            }
            return next;
          });
          }
          
          const isAugmentProc = lastAction.effectName === 'Thorns';
          // Add effect glow animation (blue glow for 800ms) or augment proc glow
          setEventsMap(prev => {
            const next = { ...prev };
            next[mainKey] = next[mainKey] || [];
            const glowKind = isAugmentProc ? 'augment-glow' : 'effect-glow';
            if (!next[mainKey].some(ev => ev.kind === glowKind)) {
              next[mainKey].push({ kind: glowKind, effectName: lastAction.effectName });
            }
            return next;
          });
          
          // Remove glow after 800ms
          setTimeout(() => {
            setEventsMap(prev => {
              const n = { ...prev };
              if (n[mainKey]) {
                n[mainKey] = n[mainKey].filter(ev => ev.kind !== (isAugmentProc ? 'augment-glow' : 'effect-glow'));
                if (n[mainKey].length === 0) delete n[mainKey];
              }
              return n;
            });
          }, scaleClientDelay(800));
          // keep emote on-screen for a bit; non-blocking clear
          setTimeout(() => {
            setEventsMap(prev => {
              const n = { ...prev };
              if (n[mainKey]) {
                n[mainKey] = n[mainKey].filter(ev => ev.id !== evPayload.id);
                if (n[mainKey].length === 0) delete n[mainKey];
              }
              return n;
            });
          }, scaleClientDelay(2400));
          // small spacing so subsequent emotes/animations don't overlap
          await sleep(scaleClientDelay(500));
        }
      }
    } else if (lastAction.type === 'energyIncrement') {
      if (lastAction.target && lastAction.target.boardName) {
        const tside = boardNameToSide(lastAction.target.boardName);
        const mainKey = `${tside}:${lastAction.target.index}`;
        if (shouldSkipEnergyEmote(tside, lastAction.target.index, lastAction.amount)) {
          return;
        }
        setEventsMap(prev => {
          const next = { ...prev };
          // Only add if not already present (deduplication)
          next[mainKey] = next[mainKey] || [];
          if (!next[mainKey].some(ev => ev.kind === 'energy' && ev.amount === lastAction.amount)) {
            next[mainKey].push({ kind: 'energy', amount: lastAction.amount });
          }
          return next;
        });
        setTimeout(() => {
          setEventsMap(prev => {
            const n = { ...prev };
            if (n[mainKey]) {
              n[mainKey] = n[mainKey].filter(ev => ev.kind !== 'energy' || ev.amount !== lastAction.amount);
              if (n[mainKey].length === 0) delete n[mainKey];
            }
            return n;
          });
        }, scaleClientDelay(2000));
        // Every hero gains energy at the same moment: no pause per hero
        // (that was ~5 s per round); one short pause follows on energyApplied.
      }
    } else if (lastAction.type === 'energyApplied') {
      await sleep(scaleClientDelay(500));
    } else if (lastAction.type === 'onRoundStartTriggered') {
      // no-op or log for now
      
    }
    // other types are intentionally non-blocking
  };

  const processQueue = async () => {
    if (processingQueueRef.current) return;
    processingQueueRef.current = true;
    isStepProcessingRef.current = true;
    queueLastProgressAtRef.current = Date.now();
    try {
      while (eventQueueRef.current.length > 0) {
        const action = eventQueueRef.current.shift();
        queueLastProgressAtRef.current = Date.now();
        if (shouldPauseBefore(action)) {
          await waitForSwipe();
          queueLastProgressAtRef.current = Date.now();
        }

        const emittedAt = Number(action?.timeline?.emittedAt || 0);
        const expectedMs = Math.max(0, Number(action?.timeline?.expectedMs || 0));
        const lagMs = emittedAt > 0 ? Math.max(0, Date.now() - emittedAt - Math.floor(expectedMs * 0.25)) : 0;
        const queueDepth = Number(eventQueueRef.current.length || 0);

        let lagCatchup = 1;
        if (lagMs >= 12000) lagCatchup = 5;
        else if (lagMs >= 6000) lagCatchup = 3.5;
        else if (lagMs >= 2500) lagCatchup = 2.2;

        let depthCatchup = 1;
        if (queueDepth >= 70) depthCatchup = 5;
        else if (queueDepth >= 35) depthCatchup = 3.5;
        else if (queueDepth >= 15) depthCatchup = 2.2;

        catchupSpeedRef.current = Math.max(lagCatchup, depthCatchup);

        const shouldFastForward = !disableBackgroundFastForward
          && typeof document !== 'undefined'
          && document.hidden;
        let actionTimedOut = false;
        const getActionTimeoutMs = (queuedAction) => {
          const speed = Math.max(1, Number(normalizedBattleSpeed || 1));
          let timeoutMs = Math.max(1200, Math.min(7000, Math.floor(4000 / speed)));
          const timelineExpectedMs = Math.max(0, Number(queuedAction?.timeline?.expectedMs || 0));
          if (timelineExpectedMs > 0) {
            timeoutMs = Math.max(timeoutMs, Math.min(10000, Math.floor(timelineExpectedMs * 4) + 400));
          }

          const type = String(queuedAction?.type || '').toLowerCase();
          if (type !== 'cast') {
            return timeoutMs;
          }

          const primaryTargets = Array.isArray(queuedAction?.primaryTargets)
            ? queuedAction.primaryTargets.filter((target) => target && target.boardName && typeof target.index === 'number')
            : [];
          const resultTargets = Array.isArray(queuedAction?.results)
            ? queuedAction.results
                .map((result) => result?.target)
                .filter((target) => target && target.boardName && typeof target.index === 'number')
            : [];
          const uniqueTargetCount = Math.max(1, new Set(
            [...primaryTargets, ...resultTargets].map((target) => `${target.boardName}:${target.index}`)
          ).size || 1);
          const castAnimationMs = Math.max(0, Number(queuedAction?.animationMs || 1200));
          const secondaryAnimationMs = queuedAction?.secondaryAnimation || queuedAction?.secondaryAnimationMs
            ? Math.max(0, Number(queuedAction?.secondaryAnimationMs || queuedAction?.animationMs || 1200))
            : 0;
          const diceRevealMs = queuedAction?.rollInfo?.die && queuedAction?.rollInfo?.roll ? 1500 : 0;
          const scaledEstimateMs = Math.floor(((castAnimationMs * uniqueTargetCount) + secondaryAnimationMs + diceRevealMs + 600) / speed);
          return Math.max(timeoutMs, Math.min(12000, scaledEstimateMs + 500));
        };
        const actionTimeoutMs = getActionTimeoutMs(action) / Math.min(1, playSpeedRef.current);
        try {
          await Promise.race([
            (async () => {
              try {
                await handleAnimationAction(action, { skipVisuals: shouldFastForward });
              } catch (e) {
                console.error('Error handling animation action', e);
              }
            })(),
            new Promise((resolve) => setTimeout(() => {
              actionTimedOut = true;
              resolve();
            }, actionTimeoutMs))
          ]);
        } catch (e) {
          console.error('Error handling animation action', e);
        }
        if (actionTimedOut) {
          console.warn('[BattlePhase] Step processing timeout; continuing playback', {
            type: action?.type,
            seq: action?.seq,
            timeoutMs: actionTimeoutMs
          });
          try {
            if (socket && typeof socket.emit === 'function') {
              socket.emit('forceBattleSync', {
                reason: 'step-timeout',
                seq: action?.seq,
                type: action?.type
              });
            }
          } catch (e) {
            console.warn('[BattlePhase] Failed to request battle sync after timeout', e);
          }
        }
        if (socket && action && typeof action.seq === 'number') {
          socket.emit('stepAck', { seq: action.seq });
        }
        queueLastProgressAtRef.current = Date.now();
      }
    } finally {
      catchupSpeedRef.current = 1;

      if (pendingServerGameStateRef.current && eventQueueRef.current.length === 0) {
        const pendingState = pendingServerGameStateRef.current;
        pendingServerGameStateRef.current = null;
        applyStateSnapshot(pendingState);
      }

      processingQueueRef.current = false;
      isStepProcessingRef.current = false;
      if (!gameOver && pendingWinnerRef.current) {
        setGameOver(pendingWinnerRef.current);
        pendingWinnerRef.current = null;
      }
    }
  };

  const runReplay = async () => {
    const last = lastRoundRef.current;
    if (!last || !last.steps.length || replayingRef.current || processingQueueRef.current) return;
    replayingRef.current = true;
    setReplaying(true);
    setCardTile(null);
    lastPulseSeenRef.current = {};
    pendingSecondaryRef.current = null;
    // The replay draws the round's lines again from the first move.
    const drawn = { round: tracesRef.current.round, list: tracesRef.current.list };
    keepTraces();
    setTraceList([]);
    openTraceRef.current = null;
    lastStepStateRef.current = last.startState || null;
    if (last.steps[0].state) applyStateSnapshot(last.steps[0].state, { boardsOnly: true });
    let finished = false;
    try {
      for (const step of last.steps) {
        if (!replayingRef.current) break;
        if (step.type === 'roundComplete' || step.type === 'gameEnd') continue;
        if (typeof step.seq === 'number') setReplayAt(step.seq);
        try { await handleAnimationAction(step, { replay: true }); } catch (e) { /* keep going */ }
      }
      finished = replayingRef.current;
    } finally {
      replayingRef.current = false;
      // Stopped early: back to the lines that were up, if any still were.
      if (drawn.round === tracesRef.current.round) {
        if (!finished) setTraceList(drawn.list);
        clearTracesSoon();
      }
      lastPulseSeenRef.current = {};
      pendingSecondaryRef.current = null;
      setEventsMap({});
      setDiceRoll(null);
      // Back to the live boards.
      applyStateSnapshot(latestGameStateRef.current, { boardsOnly: true });
      setReplaying(false);
      setReplayAt(null);
      combatLogPinnedRef.current = true;
    }
  };

  const enqueueAnimation = useCallback((action) => {
    eventQueueRef.current.push(action);
    queueLastProgressAtRef.current = Date.now();
    processQueue();
  }, [socket, disableBackgroundFastForward]);

  useEffect(() => {
    const watchdog = setInterval(() => {
      const queueLen = Number(eventQueueRef.current?.length || 0);
      if (!processingQueueRef.current || queueLen <= 0) return;
      if (swipeResolveRef.current) return; // waiting for the player, not stalled
      const stalledMs = Date.now() - Number(queueLastProgressAtRef.current || 0);
      if (stalledMs < 8000 / Math.min(1, playSpeedRef.current)) return;
      console.warn('[BattlePhase] Queue stall watchdog triggered; restarting queue', { stalledMs, queueLen });
      processingQueueRef.current = false;
      isStepProcessingRef.current = false;
      processQueue();
    }, 2000);
    return () => clearInterval(watchdog);
  }, [processQueue]);

  // track last-seen energy per tile to avoid duplicate energy floats
  const lastSeenEnergyRef = useRef({});
  // track recent energy pulses emitted by the engine to avoid duplicate floats
  const lastEnergyPulseRef = useRef({});
  // track if the last spell had secondary animation for delaying heal pulses
  const lastSpellWithSecondaryRef = useRef(false);
  // track the last spell animation duration
  const spellAnimMsRef = useRef(500);
  // track primary frames and per-frame ms so secondary durations scale to primary
  const primaryFramesRef = useRef(0);
  const primaryFrameMsRef = useRef(600);
  // track the secondary animation duration (if any) for two-part spells
  const spellSecondAnimMsRef = useRef(0);
  // track whether the secondary animation was played immediately and when it started
  const lastSecondaryPlayedImmediatelyRef = useRef(false);
  const lastSecondaryStartRef = useRef(0);
  // track the primary dest key for the last-cast so we can identify secondary pulses
  const lastPrimaryDestRef = useRef(null);

  const getTileElement = (token) => {
    try {
      if (!token) return null;
      // Prefer canonical board token attribute when available
      let el = document.querySelector(`[data-board-token="${token}"]`);
      // Try exact match on legacy `data-token` as fallback
      if (!el) el = document.querySelector(`[data-token="${token}"]`);
      // If not found, try common alternate encodings: replace ':' with '-' (e.g. p1:2 -> p1-2 or p1-main-2)
      if (!el && typeof token === 'string') {
        const parts = token.split(':');
        // try joining with '-'
        const dash = parts.join('-');
        el = document.querySelector(`[data-board-token="${dash}"]`) || document.querySelector(`[data-token="${dash}"]`);
        // try patterns that include the index at the end like '-main-<index>' or '-reserve-<index>'
        if (!el && parts.length >= 2) {
          const requestedSide = parts[0];
          const requestedIdx = parts[parts.length - 1];
          // Prefer candidates that match the same side and index exactly to avoid
          // matching reserve or other tokens that merely end with the same index.
          const candidates = Array.from(document.querySelectorAll('[data-board-token],[data-token]')).filter(n => {
            const v = (n.getAttribute('data-board-token') || n.getAttribute('data-token') || '');
            if (!v) return false;
            const pv = v.split(':');
            if (pv.length < 2) return false;
            if (pv[0] !== requestedSide) return false;
            return pv[pv.length - 1] === requestedIdx;
          });
          if (candidates.length) el = candidates[0];
          else {
            // Fallback to the broader heuristic if no exact-side match is found
            const idx = parts[parts.length - 1];
            const loose = Array.from(document.querySelectorAll('[data-board-token],[data-token]')).filter(n => {
              const v = (n.getAttribute('data-board-token') || n.getAttribute('data-token') || '');
              return v.endsWith(`-${idx}`) || v.endsWith(`:${idx}`) || v === token || v === dash;
            });
            if (loose.length) el = loose[0];
          }
        }
      }
      if (!el) return null;
      return el;
    } catch (e) { console.warn('getTileElement error', e); return null; }
  };

  const getTileCenter = (token) => {
    try {
      const el = getTileElement(token);
      if (!el) return null;
      const r = (el.closest('.bp-tile-row') || el).getBoundingClientRect(); // still, even if the card is shaking
      return {
        x: Math.round(r.left + r.width / 2 + window.scrollX),
        y: Math.round(r.top + r.height / 2 + window.scrollY)
      };
    } catch (e) { console.warn('getTileCenter error', e); return null; }
  };

  const getTileVisualSpriteCenter = (token, tile) => {
    try {
      const base = getTileCenter(token);
      if (!base) return null;
      const hero = tile && tile.hero ? tile.hero : null;
      if (!hero) return base;
      const el = getTileElement(token);
      const rect = el ? el.getBoundingClientRect() : null;
      const tileWidth = rect ? Number(rect.width || 0) : 0;
      const tileHeight = rect ? Number(rect.height || 0) : 0;
      const uiScale = getUiScale();

      const spriteOffsetX = Number.isFinite(hero.spriteOffsetX) ? Number(hero.spriteOffsetX) : 0;
      const spriteOffsetXPx = Number.isFinite(hero.spriteOffsetXPx) ? Number(hero.spriteOffsetXPx) : 0;
      const spriteOffsetY = Number.isFinite(hero.spriteOffsetY) ? Number(hero.spriteOffsetY) : 0;
      const spriteOffsetYPx = Number.isFinite(hero.spriteOffsetYPx) ? Number(hero.spriteOffsetYPx) : 0;

      const xShift = (tileWidth * (spriteOffsetX / 100)) + (spriteOffsetXPx * uiScale);
      const yShift = (tileHeight * (spriteOffsetY / 100)) + (spriteOffsetYPx * uiScale);

      return {
        x: Math.round(base.x + xShift),
        y: Math.round(base.y + yShift)
      };
    } catch (e) {
      return getTileCenter(token);
    }
  };

  const shouldSkipEnergyEmote = (side, index, amount) => {
    const key = `${side}:${index}:${amount}`;
    const now = Date.now();
    const last = lastEnergyPulseRef.current[key];
    if (last && (now - last) < 300) return true;
    lastEnergyPulseRef.current[key] = now;
    return false;
  };

  const suppressDamagePulse = (side, index, amount, ttlMs = 5000) => {
    if (!side || typeof index !== 'number') return;
    const key = `${side}:${index}:damage:${Number(amount || 0)}`;
    suppressedDamagePulseRef.current[key] = Date.now() + Number(ttlMs || 5000);
  };

  const shouldSuppressDamagePulse = (side, index, amount) => {
    if (!side || typeof index !== 'number') return false;
    const now = Date.now();
    const store = suppressedDamagePulseRef.current || {};
    Object.keys(store).forEach((k) => {
      if (!store[k] || store[k] <= now) delete store[k];
    });
    const key = `${side}:${index}:damage:${Number(amount || 0)}`;
    if (store[key] && store[key] > now) {
      delete store[key];
      return true;
    }
    return false;
  };

  const showTimedTileEmote = (side, index, evPayload, eventId = null, removeAfterMs = 2400) => {
    if (!side || typeof index !== 'number' || !evPayload || !evPayload.kind) return;
    const tileKey = `${side}:${index}`;
    const id = eventId || `local:${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const payload = { ...evPayload, id };
    setEventsMap(prev => {
      const next = { ...prev };
      next[tileKey] = next[tileKey] || [];
      if (!next[tileKey].some(ev => ev && ev.id === id)) {
        next[tileKey].push(payload);
      }
      return next;
    });
    setTimeout(() => {
      setEventsMap(prev => {
        const next = { ...prev };
        if (next[tileKey]) {
          next[tileKey] = next[tileKey].filter(ev => ev && ev.id !== id);
          if (next[tileKey].length === 0) delete next[tileKey];
        }
        return next;
      });
    }, scaleClientDelay(Number(removeAfterMs || 2400)));
  };

  const showMissEmote = (side, index, eventId = null, durationMs = 1400) => {
    if (!side || typeof index !== 'number') return;
    const tileKey = `${side}:${index}`;
    const dedupeKey = `${tileKey}:miss`;
    const now = Date.now();
    const recent = recentEmoteRef.current[dedupeKey];
    if (recent && (now - recent) < 900) return;
    recentEmoteRef.current[dedupeKey] = now;

    const id = eventId || `miss:${now}-${Math.random().toString(36).slice(2, 6)}`;
    setEventsMap(prev => {
      const next = { ...prev };
      next[tileKey] = next[tileKey] || [];
      if (!next[tileKey].some(ev => ev && ev.id === id)) {
        next[tileKey].push({ kind: 'miss', id });
      }
      return next;
    });

    setTimeout(() => {
      setEventsMap(prev => {
        const next = { ...prev };
        if (next[tileKey]) {
          next[tileKey] = next[tileKey].filter(ev => ev && ev.id !== id);
          if (next[tileKey].length === 0) delete next[tileKey];
        }
        return next;
      });
    }, scaleClientDelay(Number(durationMs || 1400)));
  };

  const runRound = useCallback(async () => {
    const prioritySide = (priorityPlayer === 'player1' || priorityPlayer === 'p1') ? 'p1' : (priorityPlayer === 'player2' || priorityPlayer === 'p2') ? 'p2' : 'p3';
    if (spectating || (localSide && !aiDifficulty && localSide !== prioritySide)) {
      return;
    }
    // Let a priority hand-over on the sign finish before the round starts.
    const handoffLeft = lastHandoffAtRef.current + (simulation ? scaleClientDelay(SIGN_TIE_MS) : SIGN_TIE_MS) - Date.now();
    if (handoffLeft > 0) await new Promise(r => setTimeout(r, handoffLeft));
    setPhase('running');
    addLog && addLog('Starting round...');
    if (socket) {
      const requestId = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      const waitForSync = new Promise((resolve) => {
        const timeout = setTimeout(() => {
          socket.off('syncBattleAck', onAck);
          resolve(false);
        }, 1500);

        const onAck = (payload) => {
          if (!payload || payload.requestId !== requestId) return;
          clearTimeout(timeout);
          socket.off('syncBattleAck', onAck);
          resolve(true);
        };

        socket.on('syncBattleAck', onAck);
      });

      socket.emit('makeMove', {
        type: 'syncBattleState',
        p1Main: p1Board,
        p2Main: p2Board,
        ...(gameMode === 'ffa3' ? { p3Main: p3Board } : {}),
        p1Reserve: p1ReserveBoard,
        p2Reserve: p2ReserveBoard,
        ...(gameMode === 'ffa3' ? { p3Reserve: p3ReserveBoard } : {}),
        priorityPlayer,
        phase: 'battle',
        requestId
      });

      await waitForSync;
      socket.emit('makeMove', { type: 'startRound', priorityPlayer, speedMultiplier: normalizedBattleSpeed });
    }
  }, [
    priorityPlayer,
    localSide,
    spectating,
    aiDifficulty,
    socket,
    p1Board,
    p2Board,
    p3Board,
    p1ReserveBoard,
    p2ReserveBoard,
    p3ReserveBoard,
    gameMode,
    normalizedBattleSpeed,
    addLog
  ]);


  // Auto-play logic for production mode
  const prevGameStateRef = useRef(null);
  const hasStartedRef = useRef(false);
  const firstRoundTimerRef = useRef(null);
  const runRoundRef = useRef(null);
  // Bumped when the battle starts: the priority sign spins and lands on
  // whoever won the coin flip, then the first round begins.
  const [prioritySpinKey, setPrioritySpinKey] = useState(0);
  // Bumped when a cast wins a tie with the other side on priority.
  const [priorityTieKey, setPriorityTieKey] = useState(0);
  // What the last hand-over was: { from: side that had it, label }.
  const [priorityHandoff, setPriorityHandoff] = useState({ from: null, label: 'Tie! Priority used' });
  const lastHandoffAtRef = useRef(0);
  const battleSpeedRef = useRef(normalizedBattleSpeed);

  useEffect(() => {
    runRoundRef.current = runRound;
  }, [runRound]);

  useEffect(() => {
    battleSpeedRef.current = normalizedBattleSpeed;
  }, [normalizedBattleSpeed]);
  
  // Reset hasStartedRef when a fresh battle state arrives.
  useEffect(() => {
    const prev = prevGameStateRef.current;
    const enteringBattle = gameState?.phase === 'battle' && prev?.phase !== 'battle';
    const freshBattleState = gameState?.phase === 'battle' && !gameState?.lastAction;
    if ((enteringBattle || freshBattleState) && hasStartedRef.current) {
      hasStartedRef.current = false;
    }
    prevGameStateRef.current = gameState || null;
  }, [gameState]);
  
  // Trigger first round on mount
  useEffect(() => {
    if (!autoPlay || hasStartedRef.current) return;
    if (!trialIntroDone) return; // Trial by Fire: wait until the rounds are explained
    // Opens with a move phase (the Tower): the first round follows the moves.
    if (gameState && gameState.phase === 'movement') { hasStartedRef.current = true; return; }
    if (!gameState || gameState.phase !== 'battle' || gameState.lastAction) return;
    
    hasStartedRef.current = true;
    // Priority flipped at the start of the draft was shown there: the sign
    // just stays put. Older games flip now, and the sign spins to show it.
    const shownInDraft = !!gameState.priorityDecided;
    if (!shownInDraft) setPrioritySpinKey(k => k + 1);
    firstRoundTimerRef.current = setTimeout(() => {
      if (runRoundRef.current) {
        runRoundRef.current();
      }
      firstRoundTimerRef.current = null;
    }, simulation ? 50 : shownInDraft ? 800 : SIGN_SPIN_MS + 500); // the sign settles, then half a second before the first round
    
    return () => {
      if (firstRoundTimerRef.current) {
        clearTimeout(firstRoundTimerRef.current);
        firstRoundTimerRef.current = null;
      }
    };
  }, [autoPlay, gameState?.phase, gameState?.lastAction, trialIntroDone]);
  
  // Handle state transitions after first round
  const prevPhaseRef = useRef(null);
  const movementCompleteRef = useRef(false);
  const aiMoveInProgressRef = useRef(null); // Track which index the AI is currently processing
  const movementRef = useRef(null); // Ref to access movement without triggering effect re-runs
  movementRef.current = movement;
  
  useEffect(() => {
    if (!autoPlay) return;
    const prev = prevPhaseRef.current;
    const current = phase;
    prevPhaseRef.current = current;
    if (prev == null) return;

    // When entering movement phase, mark as incomplete
    if (current === 'movement') {
      movementCompleteRef.current = false;
    }

    // When leaving movement phase for ready, mark as complete
    if (prev === 'movement' && current === 'ready') {
      movementCompleteRef.current = true;
    }

    // Only start next round if we've been in ready phase AND movement was completed
    if (current === 'ready' && movementCompleteRef.current) {
      // Extra delay to ensure all movement visuals are done
      const timer = setTimeout(() => {
        runRound();
      }, simulation ? 60 : 500); // half a second between movement and the next round
      
      return () => clearTimeout(timer);
    }
  }, [autoPlay, phase, normalizedBattleSpeed, runRound]);

  // AI Movement automation using AI module
  useEffect(() => {
    const phaseState = movement?.movementPhase;
    const phaseIndex = phaseState?.index;
    
    // Only log when we have a real phase to avoid console spam
    if (phaseState) {
      
    }
    
    if (!aiDifficulty) return;
    if (phase !== 'movement') return;
    if (!phaseState) return;

    const currentMover = phaseState.sequence[phaseIndex];
    const moverSide = currentMover === 'player1' ? 'p1' : currentMover === 'player2' ? 'p2' : currentMover;

    // Only automate P2's moves (accept both short and long side names);
    // a simulation moves for both sides.
    if (!(simulation && (moverSide === 'p1' || moverSide === 'p2')) && moverSide !== 'p2') return;
    
    // Guard: prevent multiple AI moves for the same turn index
    // Use a unique key combining phase index and sequence length
    const moveKey = `${phaseIndex}-${phaseState.sequence.length}`;
    if (aiMoveInProgressRef.current === moveKey) {
      
      return;
    }
    aiMoveInProgressRef.current = moveKey;

    if (simulation) {
      // The computer plays this side too, thinking at most moveTimeMs.
      const simTimer = setTimeout(async () => {
        const currentMovement = movementRef.current;
        const currentPhase = currentMovement?.movementPhase;
        if (!currentPhase || currentPhase.index !== phaseIndex) { aiMoveInProgressRef.current = null; return; }
        const boards = { p1Main: p1Board, p1Reserve: p1ReserveBoard, p2Main: p2Board, p2Reserve: p2ReserveBoard,
          roundNumber: Number(gameState?.roundNumber ?? 0), mapId: gameState?.mapId || null, lastCastActionBySide: gameState?.lastCastActionBySide || null };
        let decision = null;
        try {
          decision = await simDecideMove(simulation.level, moverSide, boards, { sequence: currentPhase.sequence.map((m) => (m === 'player1' ? 'p1' : m === 'player2' ? 'p2' : m)), index: currentPhase.index }, simulation.moveTimeMs || 500);
        } catch (e) { decision = null; }
        const latest = movementRef.current;
        if (!latest?.movementPhase || latest.movementPhase.index !== phaseIndex || !latest.handleSwapById) { aiMoveInProgressRef.current = null; return; }
        const own = (id) => typeof id === 'string' && id.startsWith(moverSide);
        if (decision && own(decision.sourceId) && own(decision.destinationId)) {
          latest.handleSwapById(decision.sourceId, decision.destinationId);
          // A swap the rules refuse leaves the turn where it was: skip instead.
          setTimeout(() => {
            const after = movementRef.current?.movementPhase;
            if (after && after.index === phaseIndex && movementRef.current.handleSwapById) {
              const anyOwn = [...(moverSide === 'p1' ? p1Board : p2Board).map((t, i) => (t && t.hero && !t._dead ? `${moverSide}:${i}` : null))].find(Boolean)
                || [...(moverSide === 'p1' ? p1ReserveBoard : p2ReserveBoard).map((t, i) => (t && t.hero && !t._dead ? `${moverSide}Reserve:${i}` : null))].find(Boolean);
              if (anyOwn) movementRef.current.handleSwapById(anyOwn, anyOwn);
            }
          }, 1500);
          return;
        }
        const anyOwn = (moverSide === 'p1' ? p1Board : p2Board).map((t, i) => (t && t.hero && !t._dead ? `${moverSide}:${i}` : null)).find(Boolean)
          || (moverSide === 'p1' ? p1ReserveBoard : p2ReserveBoard).map((t, i) => (t && t.hero && !t._dead ? `${moverSide}Reserve:${i}` : null)).find(Boolean)
          || `${moverSide}:0`;
        latest.handleSwapById(anyOwn, anyOwn);
      }, 30);
      return () => {
        clearTimeout(simTimer);
        if (aiMoveInProgressRef.current === moveKey) aiMoveInProgressRef.current = null;
      };
    }

    const ai = getAI(aiDifficulty);
    const delay = ai.getThinkingDelay();
    console.log('[AI] Movement turn detected', {
      aiDifficulty,
      phaseIndex,
      currentMover,
      delay
    });

    const parseAiTileId = (tileId) => {
      if (typeof tileId !== 'string') return null;
      const parts = tileId.split(':');
      if (parts.length !== 2) return null;
      const board = parts[0];
      const idx = Number(parts[1]);
      if (Number.isNaN(idx)) return null;
      return { board, idx };
    };

    const getP2TileById = (tileId) => {
      const parsed = parseAiTileId(tileId);
      if (!parsed) return null;
      if (parsed.board === 'p2') return (p2Board || [])[parsed.idx] || null;
      if (parsed.board === 'p2Reserve') return (p2ReserveBoard || [])[parsed.idx] || null;
      return null;
    };

    const lockedOpeningHeroIds = new Set(['fireMageID', 'darkMageID', 'drunkardID']);
    const currentRoundNumber = Number(gameState?.roundNumber ?? gameState?.round ?? 0);
    const isTower13OpeningMovementLock = Number(towerLevel) === 13 && currentRoundNumber <= 1;
    const isLockedTile = (tile) => !!(tile && tile.hero && lockedOpeningHeroIds.has(tile.hero.id));
    
    
    
    // Wait a bit then make a move using AI
    const timer = setTimeout(async () => {
      // Double-check we're still on P2's turn and same index
      const currentMovement = movementRef.current;
      const currentPhase = currentMovement?.movementPhase;
      const recorder = socket && socket.recorder;
      const noteAi = (info) => { try { if (recorder) recorder.noteAi({ index: phaseIndex, ...info }); } catch (e) { /* recording only */ } };
      if (!currentPhase || currentPhase.index !== phaseIndex) {
        noteAi({ dropped: 'stale timer: the move phase had moved on before thinking started', nowIndex: currentPhase ? currentPhase.index : null });
        console.log('[AI] Skipping stale movement timer', {
          expectedPhaseIndex: phaseIndex,
          currentPhaseIndex: currentPhase?.index,
          currentMover: currentPhase?.sequence?.[currentPhase?.index]
        });
        
        aiMoveInProgressRef.current = null;
        return;
      }
      
      
      // Pass p1 boards for Easy AI and above to evaluate positioning
      const thinkStart = Date.now();
      const decision = await ai.makeMovementDecision(p2Board, p2ReserveBoard, currentMovement, p1Board, p1ReserveBoard, {
        roundNumber: Number(gameState?.roundNumber ?? 0),
        mapId: gameState?.mapId || null,
        lastCastActionBySide: gameState?.lastCastActionBySide || null,
      });
      const isNoopDecision = !!(decision?.sourceId && decision?.destinationId && decision.sourceId === decision.destinationId);
      {
        const afterPhase = movementRef.current?.movementPhase;
        noteAi({
          level: aiDifficulty,
          chosen: decision ? `${decision.sourceId}->${decision.destinationId}` : null,
          hero: decision ? ((getP2TileById(decision.sourceId) || {}).hero || {}).name || null : null,
          ms: Date.now() - thinkStart,
          ...(decision && decision._error ? { error: decision._error } : {}),
          ...(!afterPhase || afterPhase.index !== phaseIndex ? { dropped: 'the move phase moved on while the rival was thinking', nowIndex: afterPhase ? afterPhase.index : null } : {}),
        });
      }
      console.log('[AI] makeMovementDecision result', {
        decision,
        isNoopDecision,
        phaseIndex,
        mover: currentPhase?.sequence?.[currentPhase?.index]
      });

      if (decision?.sourceId && decision?.destinationId) {
        addLog && addLog(`[AI] Decision ${decision.sourceId} -> ${decision.destinationId}${isNoopDecision ? ' (no-op)' : ''}`);
      }
      
      if (!decision) {
        // Fallback: if AI returns no plan, attempt a visible legal move first.
        const movableHeroes = [];
        for (let i = 0; i < p2Board.length; i++) {
          const tile = p2Board[i];
          if (!tile?.hero || tile._dead) continue;
          if (isTower13OpeningMovementLock && isLockedTile(tile)) continue;
          movableHeroes.push(`p2:${i}`);
        }
        for (let i = 0; i < p2ReserveBoard.length; i++) {
          const tile = p2ReserveBoard[i];
          if (!tile?.hero || tile._dead) continue;
          if (isTower13OpeningMovementLock && isLockedTile(tile)) continue;
          movableHeroes.push(`p2Reserve:${i}`);
        }

        const legalTargets = [];
        for (let i = 0; i < p2Board.length; i++) {
          const tile = p2Board[i];
          if (isTower13OpeningMovementLock && isLockedTile(tile)) continue;
          legalTargets.push(`p2:${i}`);
        }
        for (let i = 0; i < p2ReserveBoard.length; i++) {
          const tile = p2ReserveBoard[i];
          if (isTower13OpeningMovementLock && isLockedTile(tile)) continue;
          legalTargets.push(`p2Reserve:${i}`);
        }

        console.log('[AI] Fallback evaluation', {
          reason: !decision ? 'no-decision' : 'noop-decision',
          movableHeroes,
          legalTargets,
          phaseIndex
        });

        if (currentMovement?.handleSwapById && movableHeroes.length > 0) {
          const sourceId = movableHeroes[0];
          const destinationId = legalTargets.find(id => id !== sourceId) || null;

          if (destinationId) {
            addLog && addLog(`[AI] No scored move. Fallback swap ${sourceId} -> ${destinationId}`);
            noteAi({ dropped: 'no decision: played a fallback swap instead', fallback: `${sourceId}->${destinationId}` });
            console.log('[AI] Dispatching fallback swap', { sourceId, destinationId, phaseIndex });
            currentMovement.handleSwapById(sourceId, destinationId);
            return;
          }
        }

        // Last resort: advance the phase with no-op if absolutely no legal swap exists.
        const anyP2TileId = movableHeroes[0] || null;
        if (anyP2TileId && currentMovement?.handleSwapById) {
          addLog && addLog(`[AI] No legal fallback destination. Skipping with no-op on ${anyP2TileId}`);
          console.log('[AI] Dispatching fallback no-op', { sourceId: anyP2TileId, destinationId: anyP2TileId, phaseIndex });
          currentMovement.handleSwapById(anyP2TileId, anyP2TileId);
        }
        return;
      }

      if (isTower13OpeningMovementLock) {
        const sourceTile = getP2TileById(decision.sourceId);
        const destinationTile = getP2TileById(decision.destinationId);
        if (isLockedTile(sourceTile) || isLockedTile(destinationTile)) {
          let fallbackNoopId = null;
          for (let i = 0; i < p2Board.length; i++) {
            const tile = p2Board[i];
            if (tile?.hero && !tile._dead && !isLockedTile(tile)) {
              fallbackNoopId = `p2:${i}`;
              break;
            }
          }
          if (!fallbackNoopId) {
            for (let i = 0; i < p2ReserveBoard.length; i++) {
              const tile = p2ReserveBoard[i];
              if (tile?.hero && !tile._dead && !isLockedTile(tile)) {
                fallbackNoopId = `p2Reserve:${i}`;
                break;
              }
            }
          }
          if (!fallbackNoopId) {
            for (let i = 0; i < p2Board.length; i++) {
              const tile = p2Board[i];
              if (tile?.hero && !tile._dead) {
                fallbackNoopId = `p2:${i}`;
                break;
              }
            }
          }
          if (!fallbackNoopId) {
            for (let i = 0; i < p2ReserveBoard.length; i++) {
              const tile = p2ReserveBoard[i];
              if (tile?.hero && !tile._dead) {
                fallbackNoopId = `p2Reserve:${i}`;
                break;
              }
            }
          }
          if (fallbackNoopId && currentMovement?.handleSwapById) {
            addLog && addLog(`[AI] Locked opening prevented move ${decision.sourceId} -> ${decision.destinationId}; forcing no-op on ${fallbackNoopId}`);
            currentMovement.handleSwapById(fallbackNoopId, fallbackNoopId);
          }
          return;
        }
      }
      
      
      if (currentMovement?.handleSwapById) {
        console.log('[AI] Dispatching movement decision', {
          sourceId: decision.sourceId,
          destinationId: decision.destinationId,
          phaseIndex,
          mover: currentPhase?.sequence?.[currentPhase?.index]
        });
        currentMovement.handleSwapById(decision.sourceId, decision.destinationId);
      } else {
        console.warn('[AI] Missing handleSwapById during movement turn');
        noteAi({ dropped: 'no move handler on the battle screen', chosen: `${decision.sourceId}->${decision.destinationId}` });
      }
    }, delay);

    return () => {
      clearTimeout(timer);
      // Only clear the ref if we're cleaning up for this specific move
      if (aiMoveInProgressRef.current === moveKey) {
        aiMoveInProgressRef.current = null;
      }
    };
  }, [aiDifficulty, phase, movement?.movementPhase?.index, movement?.movementPhase?.sequence, p2Board, p2ReserveBoard, p1Board, p1ReserveBoard, visibilityRevision]);

  // spell queuing removed (auto-cast handled by engine)

  const startMovement = () => {
    const prioritySide = (priorityPlayer === 'player1' || priorityPlayer === 'p1') ? 'p1' : (priorityPlayer === 'player2' || priorityPlayer === 'p2') ? 'p2' : 'p3';
    if (spectating || (localSide && localSide !== prioritySide)) return;
    if (movement && movement.startMovementPhase) movement.startMovementPhase();
  };

  const hasAliveOnMain = (boardArr) => (boardArr || []).some(t => t && t.hero && !t._dead);
  const p1Eliminated = gameMode === 'ffa3' && !hasAliveOnMain(p1Board);
  const p2Eliminated = gameMode === 'ffa3' && !hasAliveOnMain(p2Board);
  const p3Eliminated = gameMode === 'ffa3' && !hasAliveOnMain(p3Board);
  const prioritySide = (priorityPlayer === 'player1' || priorityPlayer === 'p1') ? 'p1' : (priorityPlayer === 'player2' || priorityPlayer === 'p2') ? 'p2' : 'p3';
  const movementSide = movement?.movementPhase?.sequence?.[movement?.movementPhase?.index];
  // Priority switches sides after each round's moves: when the move phase
  // ends with priority on the other side, show the hand-over on the sign.
  const prioBeforeMovesRef = useRef(null);
  const inMovesNow = phase === 'movement' && !!movementSide;
  const prioSideNow = (priorityPlayer === 'player1' || priorityPlayer === 'p1') ? 'p1' : (priorityPlayer === 'player2' || priorityPlayer === 'p2') ? 'p2' : 'p3';
  useEffect(() => {
    if (inMovesNow) {
      if (prioBeforeMovesRef.current == null) prioBeforeMovesRef.current = prioSideNow;
      return;
    }
    const before = prioBeforeMovesRef.current;
    if (before == null) return;
    if (before !== prioSideNow) {
      prioBeforeMovesRef.current = null;
      setPriorityHandoff({ from: before, label: 'Priority switches' });
      setPriorityTieKey(k => k + 1);
      lastHandoffAtRef.current = Date.now();
    } else if (phase === 'running') {
      prioBeforeMovesRef.current = null;
    }
  }, [inMovesNow, prioSideNow, phase]);
  const activeHighlightSide = phase === 'movement' ? movementSide : null;
  const arrowSide = (phase === 'movement' && movementSide) ? movementSide : prioritySide;
  const canControlRound = !spectating && (!localSide || localSide === prioritySide);
  const hideBattleControls = !!localSide && !aiDifficulty;
  // roundNumber counts finished rounds, so the round being played is one more.
  const displayedRoundNumber = Math.max(1, Number(gameState?.roundNumber ?? gameState?.round ?? 0) + 1);
  combatRoundRef.current = displayedRoundNumber;

  // Horizontal center of the reserve column, for the phone priority sign.
  const portraitMiddleRef = useRef(null);
  const [signLeft, setSignLeft] = useState(null);
  const [signTop, setSignTop] = useState(null);
  useEffect(() => {
    const mid = portraitMiddleRef.current;
    if (!usePortrait || !mid || typeof ResizeObserver === 'undefined') return undefined;
    const boards = mid.parentElement;
    const measure = () => {
      const sides = boards.querySelectorAll(':scope > .bp-portrait-side');
      const lastChild = (el) => el && el.children[el.children.length - 1];
      const reserve = lastChild(sides[sides.length - 1]);
      const topReserve = sides.length > 1 && lastChild(sides[0]);
      if (!reserve) return;
      const r = reserve.getBoundingClientRect();
      const m = mid.getBoundingClientRect();
      setSignLeft(Math.round(r.left + r.width / 2 - m.left));
      // Center it in the open space between the two reserve columns.
      if (topReserve) {
        const t = topReserve.getBoundingClientRect();
        setSignTop(Math.round((t.bottom + r.top) / 2 - m.top));
      }
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(boards);
    return () => ro.disconnect();
  }, [usePortrait]);

  // Challenge Rival: the clock for each of your moves. It keeps running while
  // the round is replayed.
  const challenge = (!simulation && !spectating && resultMode === 'cpu' && gameState && gameState.challenge) || null;
  const challengeFoe = challenge && challenge.on ? computerById(aiDifficulty) : null;
  const moverNow = movement?.movementPhase ? movement.movementPhase.sequence[movement.movementPhase.index] : null;
  const challengeTimer = challengeFoe && phase === 'movement' && !gameOver && (moverNow === 'p1' || moverNow === 'player1') ? (
    <ChallengeTimer
      gameId={gameId}
      turn={`move-${gameState.roundNumber || 0}-${movement.movementPhase.index}-${challenge.burns}`}
      seconds={challengeSeconds(challengeFoe.level)}
      rivalName={challengeFoe.name}
      onTimeUp={stopReplay}
      onBurn={() => socket && socket.emit('challenge', 'burn')}
      onNormal={() => socket && socket.emit('challenge', 'normal')}
    />
  ) : (phase === 'movement' && !gameOver ? duelTimerFor({ clock, state: gameState, names: matchPlayers }) : null);

  const canOfferReplay = !simulation && !!(replayRound && phase === 'movement' && !replaying && !gameOver && lastRoundRef.current);
  // While stepping through by hand, the newest event is shown in full.
  // During a replay the log follows along: the line for the step replaying lights up.
  const replayLogIndex = (() => {
    if (!replaying || replayAt == null || !lastRoundRef.current) return -1;
    const round = lastRoundRef.current.round;
    for (let i = combatLog.length - 1; i >= 0; i--) {
      const at = combatLog[i] && combatLog[i].at;
      if (at && at.round === round && at.seq <= replayAt && combatLog[i].kind !== 'round') return i;
    }
    return -1;
  })();
  const expandedLogIndex = replaying
    ? replayLogIndex
    : ((playMode !== 'auto' && manualAllowed) ? latestEventIndex(combatLog) : -1);
  // A tap on a name, spell or effect in the log: find that hero on the boards
  // (dead heroes too) and open its card with the tapped part highlighted.
  const openCardFromLog = ({ who, spell, effect }) => {
    if (!who || !who.name) return;
    const side = who.side || 'p1';
    const sets = [
      [{ p1: p1Board, p2: p2Board, p3: p3Board }[side], false],
      [{ p1: p1ReserveBoard, p2: p2ReserveBoard, p3: p3ReserveBoard }[side], true],
    ];
    for (const [board, isReserve] of sets) {
      const index = (board || []).findIndex(t => t && t.hero && t.hero.name === who.name);
      if (index >= 0) {
        setCardTile({ tile: board[index], player: side, index, isReserve, highlight: (spell || effect) ? { spell, effect } : null });
        return;
      }
    }
  };
  const renderLogLines = () => (
    <LogDetailContext.Provider value={logDetail === 'robust'}>
    <LogTapContext.Provider value={replaying ? null : openCardFromLog}>
      {combatLog.length === 0 ? (
        <div className="cl-line cl-quiet">The battle log appears here. Tap or hold a hero to see its card.</div>
      ) : (
        combatLog.map((entry, idx) => <CombatLogLine key={`cl-${idx}`} entry={entry} expanded={idx === expandedLogIndex} />)
      )}
      {canOfferReplay && (
        <button
          className="cl-line cl-replay"
          onClick={(e) => { e.stopPropagation(); setLogFull(false); runReplay(); }}
        >
          ▶ Replay round {replayRound}?
        </button>
      )}
      {canOfferReplay && logDetail !== 'robust' && (
        <button
          className="cl-line cl-replay"
          onClick={(e) => { e.stopPropagation(); setLogFull(false); setLogDetail('robust'); runReplay(); }}
        >
          ▶ Replay round {replayRound} with Robust detail
        </button>
      )}
    </LogTapContext.Provider>
    </LogDetailContext.Provider>
  );

  // Phone held upright: opponent's board on top, yours at the bottom, front
  // rows facing each other across the middle. Reserves sit beside each board.
  const renderPortraitBoards = () => {
    const bottom = localSide === 'p2' ? 'p2' : 'p1';
    const top = bottom === 'p1' ? 'p2' : 'p1';
    const order = portraitTileOrder(bottom === 'p2');
    const sides = {
      p1: { label: matchPlayers?.p1 || 'Player 1', tiles: p1Board, reserve: p1ReserveBoard, eliminated: p1Eliminated },
      p2: { label: matchPlayers?.p2 || 'Player 2', tiles: p2Board, reserve: p2ReserveBoard, eliminated: p2Eliminated },
    };
    const common = {
      movement, eventsMap, effectPrecastMap,
      onHoverTile: handleHoverTile, onUnhoverTile: handleUnhoverTile,
      onEffectHover: handleEffectHover, onEffectOut: handleEffectOut, onTileWheel: handleTileWheel,
      onShowCard: openHeroCard,
    };
    // Names run up the left edge of each board (saves two rows of height);
    // both boards are the same size so columns face each other directly.
    const renderSide = (side) => (
      <div className="bp-portrait-side">
        <div className={`bv-side-name db-player-label ${side === 'p2' ? 'db-player2' : 'db-player1'}`}>
          <span className="bv-side-name-text">{sides[side].label}</span>
        </div>
        <BoardGrid label={sides[side].label} hideLabel tiles={sides[side].tiles} player={side} order={order} isEliminated={sides[side].eliminated} isActive={activeHighlightSide === side} {...common} />
        <BoardGrid label="" hideLabel tiles={sides[side].reserve} player={side} isReserve={true} isEliminated={sides[side].eliminated} isActive={activeHighlightSide === side} {...common} />
      </div>
    );
    return (
      <div className="bp-portrait-boards">
        {renderSide(top)}
        <div className="bp-portrait-middle" ref={portraitMiddleRef}>
          {onExitMatch ? <button className="bv-board-exit" onClick={onExitMatch}>‹ {exitLabel}</button> : null}
          <span className="bp-portrait-round">Round {displayedRoundNumber}</span>
          <MapBadge mapId={gameState?.ice?.plan ? null : (gameState?.mapId || null)} round={gameState?.mapId === 'omens' ? displayedRoundNumber : null} inline />
          {modeBadge ? <ModeBadge {...modeBadge} inline /> : null}
          {/* The sign sits off to the side, between the two reserve columns. */}
          <div className="bp-portrait-sign" style={signLeft != null ? { left: signLeft, ...(signTop != null ? { top: signTop } : null) } : { right: 8 }}>
            <PriorityArrow direction={arrowSide === top ? 'up' : 'down'} spinKey={prioritySpinKey} tieKey={priorityTieKey} tieFrom={priorityHandoff.from ? (priorityHandoff.from === top ? 'up' : 'down') : null} tieLabel={priorityHandoff.label} size={84} />
          </div>
          {renderDiceOverlay()}
        </div>
        {renderSide(bottom)}
        {!autoPlay && !hideBattleControls && (
          <div style={{ display: 'flex', justifyContent: 'center', padding: 4 }}>
            <button onClick={() => runRound()} disabled={!canControlRound || gameState === 'running'}>Run Round</button>
          </div>
        )}
      </div>
    );
  };

  // Dice roll overlay, shown between the boards in both layouts.
  const renderDiceOverlay = () => diceRoll && (
            <div style={{
              position: 'absolute',
              top: '50%',
              left: '50%',
              transform: 'translate(-50%, -50%)',
              zIndex: 1000,
              background: 'linear-gradient(135deg, #2d1b4e 0%, #1a0f2e 100%)',
              border: '3px solid #9b59b6',
              borderRadius: 12,
              padding: '16px 24px',
              boxShadow: '0 8px 32px rgba(155, 89, 182, 0.5), inset 0 2px 4px rgba(255,255,255,0.1)',
              minWidth: 120,
              textAlign: 'center',
              animation: 'diceRollIn 0.3s ease-out'
            }}>
              <style>{`
                @keyframes diceRollIn {
                  0% { transform: translate(-50%, -50%) scale(0.5); opacity: 0; }
                  50% { transform: translate(-50%, -50%) scale(1.1); }
                  100% { transform: translate(-50%, -50%) scale(1); opacity: 1; }
                }
                @keyframes diceRoll {
                  0%, 100% { transform: rotate(0deg); }
                  25% { transform: rotate(15deg); }
                  75% { transform: rotate(-15deg); }
                }
                @keyframes diceGlow {
                  0%, 100% { box-shadow: 0 0 10px #f39c12; }
                  50% { box-shadow: 0 0 25px #f39c12, 0 0 40px #f1c40f; }
                }
              `}</style>
              <div style={{ fontSize: 11, color: '#b39ddb', textTransform: 'uppercase', letterSpacing: 1, marginBottom: 8 }}>
                {diceRoll.dodge ? `${diceRoll.who} rolls to dodge` : `Rolling d${diceRoll.die}`}
              </div>
              <div style={{
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                width: 48,
                height: 48,
                background: 'linear-gradient(145deg, #fff, #f0f0f0)',
                borderRadius: 8,
                boxShadow: '0 4px 12px rgba(0,0,0,0.3), inset 0 2px 4px rgba(255,255,255,0.5)',
                fontSize: 28,
                fontWeight: 700,
                color: '#2c3e50',
                animation: 'diceRoll 0.5s ease-in-out, diceGlow 0.8s ease-in-out infinite',
                marginBottom: 8
              }}>
                {diceRoll.roll}
              </div>
              {diceRoll.dodge ? (
                <div style={{ fontSize: 14, color: '#e8e8e8', marginTop: 4 }}>
                  <div style={{ color: '#aaa', fontSize: 12 }}>{`${diceRoll.minRoll}${diceRoll.minRoll < diceRoll.die ? `–${diceRoll.die}` : ''} dodges`}</div>
                  <div style={{ color: diceRoll.dodged ? '#2ecc71' : '#e57373', fontWeight: 700, fontSize: 18 }}>{diceRoll.dodged ? 'Dodged!' : 'No dodge'}</div>
                </div>
              ) : (
              <div style={{ fontSize: 14, color: '#e8e8e8', marginTop: 4 }}>
                <span style={{ color: '#aaa' }}>{diceRoll.base} + </span>
                <span style={{ color: '#f39c12', fontWeight: 700 }}>{diceRoll.roll}</span>
                <span style={{ color: '#aaa' }}> = </span>
                <span style={{ color: '#2ecc71', fontWeight: 700, fontSize: 18 }}>{diceRoll.total}</span>
              </div>
              )}
            </div>
          );

  // Shrine of Omens: this round's tiles glow, next round's are shaded.
  const omenTileClass = gameState?.mapId === 'omens'
    ? (player, index) => omenClass(player === 'p2' ? 'player2' : 'player1', index, displayedRoundNumber)
    : null;
  return (
    <OmenContext.Provider value={omenTileClass}>
    <StatScene.Provider value={{ scene: replaying ? 'replay' : 'live', speed: simulation ? 4 : PLAY_SPEED_NOW }}>
    {showTraces ? <RoundTraces
      traces={traces}
      leaving={tracesLeaving}
      layoutKey={`${usePortrait}:${phase}:${!!gameOver}`}
      moved={traces.length && phase === 'movement' && !replaying
        ? followHeroes(roundEndRef.current, { p1: p1Board, p1Reserve: p1ReserveBoard, p2: p2Board, p2Reserve: p2ReserveBoard, p3: p3Board, p3Reserve: p3ReserveBoard })
        : null}
    /> : null}
    {!usePortrait ? <MapBadge mapId={gameState?.ice?.plan ? null : (gameState?.mapId || null)} round={gameState?.mapId === 'omens' ? displayedRoundNumber : null} /> : null}
    {!usePortrait && modeBadge ? <ModeBadge {...modeBadge} /> : null}
    <div ref={battleRootRef} className={`battle-phase bp-my-${localSide === 'p2' ? 'p2' : (localSide === 'p3' ? 'p3' : 'p1')}${usePortrait ? ' battle-portrait' : ''}${replaying ? ' bp-replaying' : ''}`}>
      {!usePortrait && (
      <div style={{ position: 'fixed', top: 16, right: 16, zIndex: 1200, pointerEvents: 'none' }}>
        <div style={{
          padding: '8px 12px',
          borderRadius: 10,
          background: 'rgba(10, 14, 24, 0.88)',
          border: '1px solid rgba(143, 179, 255, 0.28)',
          boxShadow: '0 10px 30px rgba(0, 0, 0, 0.28)',
          color: '#e8eeff',
          fontSize: 13,
          fontWeight: 700,
          letterSpacing: 0.4,
          textTransform: 'uppercase'
        }}>
          Round {displayedRoundNumber}
        </div>
      </div>
      )}
      {usePortrait ? renderPortraitBoards() : (
      <div ref={battleRowRef} className="bp-wide-row" style={{ display: 'flex', gap: 8, justifyContent: 'center', padding: '52px 16px 16px' }}>
        <div style={{ display: 'flex', flexDirection: 'row', gap: 8, alignItems: 'flex-start' }}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8, alignItems: 'center' }}>
            <BoardGrid label="P1 Reserve" tiles={p1ReserveBoard} movement={movement} player="p1" isReserve={true} isEliminated={p1Eliminated} isActive={activeHighlightSide === 'p1'} eventsMap={eventsMap} effectPrecastMap={effectPrecastMap} onHoverTile={handleHoverTile} onUnhoverTile={handleUnhoverTile} onEffectHover={handleEffectHover} onEffectOut={handleEffectOut} onTileWheel={handleTileWheel} onShowCard={openHeroCard} />
            {!autoPlay && !hideBattleControls && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8, alignItems: 'center', padding: 8 }}>
                <button onClick={() => runRound()} disabled={!canControlRound || gameState === 'running'}>Run Round</button>
              </div>
            )}
          </div>

          <BoardGrid label={matchPlayers?.p1 || 'Player 1'} tiles={p1Board} movement={movement} player="p1" isEliminated={p1Eliminated} isActive={activeHighlightSide === 'p1'} eventsMap={eventsMap} effectPrecastMap={effectPrecastMap} onHoverTile={handleHoverTile} onUnhoverTile={handleUnhoverTile} onEffectHover={handleEffectHover} onEffectOut={handleEffectOut} onTileWheel={handleTileWheel} onShowCard={openHeroCard} />
        </div>

        <div style={{ width: 116, flex: 'none', display: 'flex', flexDirection: 'column', gap: 8, alignItems: 'center', justifyContent: 'center', position: 'relative' }}>
          <PriorityArrow direction={arrowSide === 'p1' ? 'left' : (arrowSide === 'p2' ? 'right' : 'down')} spinKey={prioritySpinKey} tieKey={priorityTieKey} tieFrom={priorityHandoff.from ? (priorityHandoff.from === 'p1' ? 'left' : (priorityHandoff.from === 'p2' ? 'right' : 'down')) : null} tieLabel={priorityHandoff.label} size={104} />
          {renderDiceOverlay()}
        </div>

        <div style={{ display: 'flex', flexDirection: 'row', gap: 8, alignItems: 'flex-start' }}>
          <BoardGrid label={matchPlayers?.p2 || 'Player 2'} tiles={p2Board} movement={movement} player="p2" isEliminated={p2Eliminated} isActive={activeHighlightSide === 'p2'} eventsMap={eventsMap} effectPrecastMap={effectPrecastMap} onHoverTile={handleHoverTile} onUnhoverTile={handleUnhoverTile} onEffectHover={handleEffectHover} onEffectOut={handleEffectOut} onTileWheel={handleTileWheel} onShowCard={openHeroCard} />
          <BoardGrid label="P2 Reserve" tiles={p2ReserveBoard} movement={movement} player="p2" isReserve={true} isEliminated={p2Eliminated} isActive={activeHighlightSide === 'p2'} eventsMap={eventsMap} effectPrecastMap={effectPrecastMap} onHoverTile={handleHoverTile} onUnhoverTile={handleUnhoverTile} onEffectHover={handleEffectHover} onEffectOut={handleEffectOut} onTileWheel={handleTileWheel} onShowCard={openHeroCard} />
        </div>
      </div>
      )}

      {/* Movement Phase UI (or the replay notice while a round replays) */}
      {gameOver && !replaying && gameResult && resultsOpen ? (
        <div className="ach-overlay" role="dialog" aria-label="Game results">
          <div className="ach-card">
            <ExitButton sheet onClick={() => setResultsOpen(false)} label="See the board" />
            {simulation ? (
              <>
                <h2 className="ach-card-title">{gameOver === 'draw' ? 'It would have been a draw' : (gameResult.won ? 'You had a path to victory' : 'No way back')}</h2>
                <div className="sim-result-note">
                  {gameResult.won || gameOver === 'draw'
                    ? 'But you forfeited, so the win isn’t yours.'
                    : 'The simulation agrees: you would have lost this one.'}
                </div>
              </>
            ) : <h2 className="ach-card-title">{gameResult.won ? 'Victory' : 'Defeat'}</h2>}
            <GameResults game={gameResult} onAccount={openAccount} />
            <div className="ach-card-actions">
              <button type="button" className="bv-menu-btn ach-card-btn" onClick={() => setResultsOpen(false)}>See the board</button>
              {showReturnToMenu && onGameEnd ? (
                <button type="button" className="bv-menu-btn ach-card-btn" onClick={() => onGameEnd(gameOver)}>{asyncDuel ? 'Your duels' : 'Continue'}</button>
              ) : null}
            </div>
          </div>
        </div>
      ) : null}
      <div className={challengeTimer ? 'ct-row' : undefined}>
      {challengeTimer}
      {gameOver && !replaying ? (
        <div className="bv-instruction-area mv-phone-bar">
          <button
            className="bv-instruction-btn bv-win-banner"
            onClick={() => { if (showReturnToMenu && onGameEnd) onGameEnd(gameOver); }}
          >
            <div className="bv-instruction">
              {simulation ? 'Simulation: ' : ''}{gameOver === 'draw'
                ? 'The battle ends in a draw'
                : `${gameOver === 'player1' ? (matchPlayers?.p1 || 'Player 1') : (gameOver === 'player2' ? (matchPlayers?.p2 || 'Player 2') : (matchPlayers?.p3 || 'Player 3'))} is victorious`}
            </div>
            <div className="bv-instruction-sub">{showReturnToMenu && onGameEnd ? (guide ? 'Look over the board, then tap here to go on' : spectating ? 'Tap here to stop watching' : (asyncDuel ? 'Look over the board, then tap here for your duels' : 'Look over the board, then tap here for the main menu')) : 'The clash is settled'}</div>
          </button>
        </div>
      ) : awaitingSwipe && !replaying ? (
        <div className="bv-instruction-area mv-phone-bar">
          <button className="bv-instruction-btn bv-step-prompt" onClick={advanceStep}>
            <div className="bv-instruction bv-step-line">{usePortrait ? <>Swipe ← for next <span className="bv-instruction-sub">or tap</span></> : 'Next action →'}</div>
            {usePortrait ? null : <div className="bv-instruction-sub">Click here, drag left, or press →</div>}
          </button>
        </div>
      ) : replaying ? (
        <div className="bv-instruction-area mv-phone-bar">
          <button className="bv-instruction-btn" onClick={stopReplay}>
            <div className="bv-instruction">Replaying round {lastRoundRef.current?.round}</div>
            <div className="bv-instruction-sub">Tap here to stop</div>
          </button>
        </div>
      ) : simulation ? (
        <div className="bv-instruction-area mv-phone-bar">
          <button type="button" className="bv-instruction-btn sim-running-bar" onClick={() => { if (simulation.onLeave) simulation.onLeave(); }}>
            <div className="bv-instruction">Tap to leave</div>
          </button>
        </div>
      ) : (phase === 'movement' && movement && movement.UI && !gameOver && <movement.UI />)}
      </div>

      <div className="bp-menu-anchor">
        {/* Holding the 10x button fills the same line as holding to skip a move. */}
        {fastHolding && !gameOver ? <div className="bp-fast-charge" style={{ '--hold-ms': `${FAST_PLAY_HOLD_MS}ms` }} aria-hidden="true" /> : null}
        {!simulation && !gameOver ? (
          <button
            type="button"
            className={`bp-fast-btn${fastPlay ? ' is-on' : ''}${fastHolding ? ' is-holding' : ''}`}
            onPointerDown={(e) => { fastPointerRef.current = e.pointerType; if (e.pointerType !== 'mouse') startFastHold(); }}
            onPointerUp={(e) => { if (e.pointerType !== 'mouse') releaseFastHold(); }}
            onPointerLeave={(e) => { if (e.pointerType !== 'mouse' && !fastHoldDoneRef.current) endFastHold(); }}
            onPointerCancel={endFastHold}
            onClick={(e) => { if (e.detail === 0 || fastPointerRef.current === 'mouse') setFastPlayOn(!fastPlayRef.current); fastPointerRef.current = null; }}
            onContextMenu={(e) => e.preventDefault()}
            aria-pressed={fastPlay}
            aria-label={fastPlay ? `Fast play on (${FAST_PLAY_SPEED}x). Tap for normal speed` : `Fast play: play the rest of the battle at ${FAST_PLAY_SPEED}x (hold on touch screens)`}
            title={fastPlay ? 'Click for normal speed' : `Fast play (${FAST_PLAY_SPEED}x)`}
          >
            <span className="bp-fast-icon"><FastForwardIcon /></span>
            <span className="bp-fast-label">{fastHint && !fastPlay ? 'Hold' : `${FAST_PLAY_SPEED}x`}</span>
          </button>
        ) : null}
        <button className="bp-menu-btn" onClick={() => setMenuOpen(true)} aria-label="Menu" title="Menu"><GearIcon /></button>
      </div>
      {guided && !trialIntroDone && !menuOpen ? (() => {
        const steps = [...(guide ? guide.intro : BATTLE_INTRO), playMode === 'auto' ? BATTLE_GO_AUTO : BATTLE_GO_SWIPE];
        const st = steps[Math.min(trialIntroIdx, steps.length - 1)];
        return (
          <GuidePanel
            key={`trial-battle-${trialIntroIdx}`}
            title={st.title}
            text={(!isPhonePortraitViewport() && st.textDesktop) || st.text}
            at={st.at || 'bottom'}
            anchor={guideAnchor(st.anchor) || null}
            place={st.place || 'auto'}
            ring={st.ring !== false}
            progress={{ index: trialIntroIdx, total: steps.length }}
            scene={st.scene || null}
            marks={st.marks ? marksFor(st.marks, { side: localSide === 'p2' ? 'p2' : 'p1', board: localSide === 'p2' ? p2Board : p1Board }) : null}
            onNext={() => { if (trialIntroIdx + 1 < steps.length) setTrialIntroIdx(trialIntroIdx + 1); else setTrialIntroDone(true); }}
          />
        );
      })() : null}
      {guided && !(guide && guide.move === false) && trialIntroDone && !trialMoveShown && !menuOpen && phase === 'movement' && !gameOver && (movementSide === (localSide === 'p2' ? 'p2' : 'p1') || movementSide === (localSide === 'p2' ? 'player2' : 'player1')) ? (() => {
        const st = (guide && guide.move) || (isPhoneViewport() ? MOVE_STEP_PHONE : MOVE_STEP_DESKTOP);
        return <GuidePanel title={st.title} text={st.text} at="top" anchor={st.anchor || null} place={st.place || 'auto'} ring={st.ring !== false} scene={st.scene || null} onNext={() => setTrialMoveShown(true)} />;
      })() : null}
      {tieLesson && !menuOpen ? (() => {
        const { steps, idx, done } = tieLesson;
        const st = steps[idx];
        return <GuidePanel key={`tie-${idx}`} title={st.title} text={st.text} at={st.at || 'bottom'} anchor={st.anchor || null} place={st.place || 'auto'} ring={st.ring !== false} marks={st.marks || null} progress={{ index: idx, total: steps.length }} onNext={() => { if (idx + 1 < steps.length) setTieLesson({ ...tieLesson, idx: idx + 1 }); else done(); }} />;
      })() : null}
      {menuOpen && (
        <OptionsModal
          inGame
          onClose={() => { setMenuOpen(false); try { const v = localStorage.getItem('showBattleCombatLog'); setShowCombatLog(v == null ? true : v === 'true'); } catch (e) { /* ignore */ } }}
          onForfeit={onForfeit && !gameOver ? () => { setMenuOpen(false); onForfeit(); } : null}
          forfeitLabel={forfeitLabel || (asyncDuel ? 'Forfeit duel' : (aiDifficulty ? 'Forfeit game' : 'Forfeit match'))}
          forfeitMap={resultMode ? (gameState?.mapId || 'grand') : null}
          {...mainMenu}
        />
      )}
      {(usePortrait || showCombatLog) && (
        <div
          className={usePortrait ? 'bp-portrait-log' : 'bp-portrait-log bp-desktop-log'}
          ref={logPanelRef}
          onClick={() => setLogFull(true)}
          title="Tap to open the full battle log"
        >
          <div
            className="cl-scroll"
            ref={combatLogRef}
            onScroll={handleCombatLogScroll}
            style={logLines ? { height: logLines * LOG_LINE_PX } : undefined}
          >
            {renderLogLines()}
          </div>
        </div>
      )}

      {logFull && (
        <div className="cl-full" onClick={() => setLogFull(false)}>
          <div className="cl-full-head">
            <span className="cl-full-title">Battle Log</span>
            <span className="bv-instruction-sub">Tap anywhere to close</span>
          </div>
          <div className="cl-full-scroll" ref={fullLogRef}>
            {renderLogLines()}
          </div>
        </div>
      )}

      {gameMode === 'ffa3' && (
        <div style={{ display: 'flex', justifyContent: 'center', padding: 16 }}>
          <div style={{ display: 'flex', flexDirection: 'row', gap: 8, alignItems: 'flex-start' }}>
            <BoardGrid label={matchPlayers?.p3 || 'Player 3'} tiles={p3Board} movement={movement} player="p3" isEliminated={p3Eliminated} isActive={activeHighlightSide === 'p3'} eventsMap={eventsMap} effectPrecastMap={effectPrecastMap} onHoverTile={handleHoverTile} onUnhoverTile={handleUnhoverTile} onEffectHover={handleEffectHover} onEffectOut={handleEffectOut} onTileWheel={handleTileWheel} onShowCard={openHeroCard} />
            <BoardGrid label="P3 Reserve" tiles={p3ReserveBoard} movement={movement} player="p3" isReserve={true} isEliminated={p3Eliminated} isActive={activeHighlightSide === 'p3'} eventsMap={eventsMap} effectPrecastMap={effectPrecastMap} onHoverTile={handleHoverTile} onUnhoverTile={handleUnhoverTile} onEffectHover={handleEffectHover} onEffectOut={handleEffectOut} onTileWheel={handleTileWheel} onShowCard={openHeroCard} />
          </div>
        </div>
      )}
      {/* The result shows in the instruction spot (above), so the board stays visible. */}
      {!autoPlay && !hideBattleControls && (
        <div style={{ display: 'flex', justifyContent: 'center', padding: 8 }}>
          <div style={{ width: usePortrait ? '100%' : 760 }}>
            {phase === 'ready' && (
              <div style={{ marginBottom: 12 }}>
                <button onClick={runRound} disabled={!canControlRound} style={{ padding: '8px 16px', fontSize: 14, marginRight: 8 }}>Start Round</button>
                <button onClick={startMovement} disabled={!canControlRound} style={{ padding: '8px 16px', fontSize: 14 }}>Start Movement</button>
              </div>
            )}
            {!usePortrait && (
              <>
                <div style={{ fontWeight: 700, marginBottom: 6 }}>Log</div>
                <div style={{ maxHeight: 160, overflow: 'auto', background: '#111', color: '#fff', padding: 8, borderRadius: 6, fontSize: 13 }}>
                  {log.map((l, i) => <div key={`log-${i}`}>{l}</div>)}
                </div>
              </>
            )}
          </div>
        </div>
      )}
      {cardTile && (() => {
        // Show live stats: look the hero up again on the current boards.
        const boards = cardTile.isReserve
          ? { p1: p1ReserveBoard, p2: p2ReserveBoard, p3: p3ReserveBoard }
          : { p1: p1Board, p2: p2Board, p3: p3Board };
        const live = (boards[cardTile.player] || [])[cardTile.index];
        const tile = live && live.hero && live.hero.name === cardTile.tile.hero.name ? live : cardTile.tile;
        return <HeroCardOverlay tile={tile} highlight={cardTile.highlight || null} onClose={() => setCardTile(null)} />;
      })()}
    </div>
    </StatScene.Provider>
    </OmenContext.Provider>
  );

}
