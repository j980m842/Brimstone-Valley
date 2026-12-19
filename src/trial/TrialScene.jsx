// A tiny looping battle shown inside a Trial by Fire bubble, so the guide can
// SHOW a rule instead of only describing it. Scenes are plain data (see
// trialScenes.js):
//   heroes : { key: { side: 'me'|'them', row: 0 front|1 middle|2 back,
//                     lane: 0-2, name, hp, armor, en, casts } }
//   show   : which numbers to draw on the tiles: 'hp', 'armor', 'en', 'casts'
//   lanes  : which lanes to draw (default all three)
//   sides  : ['me'] for just your own board (default both)
//   orient : 'h' to always draw side by side (default: follow the screen)
//   steps  : played in order, then the scene loops. Each step:
//     ms    : how long it stays (default 1100)
//     say   : the caption under the scene (stays until the next say)
//     set   : { key: { hp, en, casts, row, lane, fallen, ... } } (lasting)
//     shot  : { from, to, kind: 'hit'|'heal'|'magic' } a projectile (or a list of them)
//     float : [{ at, text, kind: 'dmg'|'heal'|'en'|'info' }] rising numbers
//     glow  : [keys] lit up this step
//     mark  : { key: '1' } small badges (lasting; null removes)
//     prio  : 'me' | 'them' where the priority arrow points (lasting)
//     big   : a large word over the scene (this step only)
//     row   : 0-2 or null, light up that row of your board (lasting)
//     card  : 'front'|'middle'|'back' or null, light up that spell on the
//             hero card beside the bubble (lasting; via onCardFocus)
//     pop   : ['en', ...] grow those numbers on every hero this step, or
//             { key: ['en'] } on just those heroes
//   A number that changes grows for a moment by itself, and a hero that
//   appears (set hidden: false) drops into its slot.
import React, { useEffect, useMemo, useState } from 'react';
import getAssetPath from '../utils/assetPath';

const portrait = (name) => getAssetPath(`/images/heroes/${name} Cropped.webp`);

// A step with a shot applies its `set` when the shot lands.
const LAND_MS = 420;

function stateAt(scene, upto, landed) {
  const heroes = {};
  Object.entries(scene.heroes || {}).forEach(([k, h]) => { heroes[k] = { ...h }; });
  let marks = {}; let prio = scene.prio || null; let say = scene.say || '';
  let row = null; let card = null;
  for (let i = 0; i <= upto; i++) {
    const st = scene.steps[i];
    if (!st) break;
    if (st.set && (i < upto || !st.shot || landed)) Object.entries(st.set).forEach(([k, v]) => { heroes[k] = { ...heroes[k], ...v }; });
    if (st.mark) { marks = { ...marks }; Object.entries(st.mark).forEach(([k, v]) => { if (v == null) delete marks[k]; else marks[k] = v; }); }
    if (st.prio) prio = st.prio;
    if (st.row !== undefined) row = st.row;
    if (st.card !== undefined) card = st.card;
    if (typeof st.say === 'string') say = st.say;
    if (st.reset) { marks = {}; }
  }
  return { heroes, marks, prio, say, row, card };
}

export default function TrialScene({ scene, vertical = false, onCardFocus = null }) {
  // Parents re-render often and may rebuild the same scene: key on content.
  const sceneKey = JSON.stringify(scene);
  const steps = scene.steps || [];
  const [i, setI] = useState(0);
  const [landed, setLanded] = useState(false);
  useEffect(() => { setI(0); }, [sceneKey]);
  useEffect(() => {
    if (!steps.length) return undefined;
    const st = steps[i] || {};
    const last = i >= steps.length - 1;
    setLanded(false);
    const l = setTimeout(() => setLanded(true), LAND_MS);
    const t = setTimeout(() => setI(last ? 0 : i + 1), (st.ms || 1100) + (last ? 1400 : 0));
    return () => { clearTimeout(t); clearTimeout(l); };
  }, [i, sceneKey]);

  const { heroes, marks, prio, say, row: litRow, card } = useMemo(() => stateAt(scene, i, landed), [sceneKey, i, landed]);
  // The state one step back: numbers that changed since then grow, heroes
  // that were hidden drop in.
  const before = useMemo(() => (i > 0 ? stateAt(scene, i - 1, true).heroes : null), [sceneKey, i]);
  useEffect(() => { if (onCardFocus) onCardFocus(card || null); }, [card]);
  useEffect(() => () => { if (onCardFocus) onCardFocus(null); }, []);
  const step = steps[i] || {};
  const popAll = new Set(Array.isArray(step.pop) ? step.pop : []);
  const popOne = step.pop && !Array.isArray(step.pop) ? step.pop : {};
  const grew = (k, field) => popAll.has(field) || (popOne[k] || []).includes(field) || !!(before && before[k] && heroes[k] && before[k][field] !== heroes[k][field] && heroes[k][field] != null);
  const vert = scene.orient === 'h' ? false : vertical;
  const sides = scene.sides || ['me', 'them'];
  const lanes = scene.lanes || [0, 1, 2];
  const gap = 4;
  // Fit the bubble (min(90vw, 380px) less its padding).
  const room = (typeof window !== 'undefined' ? Math.min(window.innerWidth * 0.9, 380) : 380) - 40;
  const across = vert ? lanes.length : (sides.length === 2 ? 6.7 : 3);
  const want = vert ? (lanes.length === 1 ? 40 : 34) : (lanes.length === 1 ? 50 : 42);
  const cell = Math.max(26, Math.min(want, Math.floor((room - (Math.ceil(across) - 1) * gap) / across)));
  const mid = sides.length === 2 ? Math.round(cell * 0.7) : 0;

  // Where a slot sits. Side by side: your board on the left, front row
  // nearest the middle. Stacked (phones): theirs on top, yours below.
  const at = (side, row, lane) => {
    const li = lanes.indexOf(lane);
    if (li < 0) return null;
    const step1 = cell + gap;
    if (!vert) {
      const col = side === 'me' ? 2 - row : row;
      const x = side === 'me' ? col * step1 : 3 * step1 + mid + col * step1;
      return { x: sides.length === 1 && side === 'them' ? null : x, y: li * step1 };
    }
    const r = side === 'them' ? 2 - row : row;
    const y = side === 'them' ? r * step1 : (sides.includes('them') ? 3 * step1 + mid : 0) + r * step1;
    return { x: li * step1, y };
  };
  const width = vert ? lanes.length * (cell + gap) - gap : (sides.length === 2 ? 6 * (cell + gap) + mid - gap : 3 * (cell + gap) - gap);
  const height = vert ? (sides.length === 2 ? 6 * (cell + gap) + mid - gap : 3 * (cell + gap) - gap) : lanes.length * (cell + gap) - gap;

  const slots = [];
  sides.forEach((side) => {
    [0, 1, 2].forEach((row) => lanes.forEach((lane) => {
      const p = at(side, row, lane);
      if (p) slots.push(<div key={`s-${side}-${row}-${lane}`} className={`ts-slot ts-slot-${side}${scene.tintLanes ? ` ts-lane${lane}` : ''}${side === 'me' && litRow === row ? ' ts-slot-lit' : ''}`} style={{ left: p.x, top: p.y, width: cell, height: cell }} />);
    }));
  });

  const centre = (k) => {
    const h = heroes[k];
    if (!h) return null;
    const p = at(h.side, h.row, h.lane);
    return p ? { x: p.x + cell / 2, y: p.y + cell / 2 } : null;
  };

  const glow = new Set(step.glow || []);
  const show = new Set(scene.show || []);
  const tiles = Object.entries(heroes).map(([k, h]) => {
    const p = at(h.side, h.row, h.lane);
    if (!p || h.hidden) return null;
    return (
      <div key={k} className={`ts-hero ts-hero-${h.side}${h.fallen ? ' ts-fallen' : ''}${glow.has(k) ? ' ts-glow' : ''}${before && before[k] && before[k].hidden ? ' ts-drop' : ''}`}
        style={{ left: p.x, top: p.y, width: cell, height: cell, backgroundImage: `url("${portrait(h.name)}")` }}>
        {show.has('en') && h.en != null ? <span key={`en-${i}`} className={`ts-n ts-n-en${grew(k, 'en') ? ' ts-n-pop' : ''}`}>{h.en}</span> : null}
        {show.has('casts') && h.casts != null ? <span key={`c-${i}`} className={`ts-n ts-n-casts${grew(k, 'casts') ? ' ts-n-pop' : ''}`}>×{h.casts}</span> : null}
        {show.has('hp') && h.hp != null ? <span key={`hp-${i}`} className={`ts-n ts-n-hp${grew(k, 'hp') ? ' ts-n-pop' : ''}`}>{h.hp}</span> : null}
        {show.has('armor') && h.armor != null ? <span key={`ar-${i}`} className={`ts-n ts-n-armor${grew(k, 'armor') ? ' ts-n-pop' : ''}`}>{h.armor}</span> : null}
        {marks[k] ? <span className="ts-mark">{marks[k]}</span> : null}
        {h.fallen ? <span className="ts-x">✕</span> : null}
      </div>
    );
  });

  // shot can be a list: one spell hitting several heroes at once.
  const shot = (Array.isArray(step.shot) ? step.shot : (step.shot ? [step.shot] : [])).map((sh, n) => {
    const a = centre(sh.from); const b = centre(sh.to);
    if (!a || !b) return null;
    return <span key={`shot-${i}-${n}`} className={`ts-shot ts-shot-${sh.kind || 'hit'}`}
      style={{ left: a.x, top: a.y, '--dx': `${b.x - a.x}px`, '--dy': `${b.y - a.y}px` }} />;
  });
  const floats = (step.float || []).map((f, n) => {
    const c = centre(f.at);
    if (!c) return null;
    return <span key={`f-${i}-${n}`} className={`ts-float ts-float-${f.kind || 'info'}`} style={{ left: c.x, top: c.y - cell / 2, animationDelay: `${f.delay || (step.shot ? LAND_MS : 0)}ms` }}>{f.text}</span>;
  });

  let prioEl = null;
  if (prio && sides.length === 2) {
    const style = vert
      ? { left: width + 24, top: 3 * (cell + gap) - gap / 2 + mid / 2 - 14 }
      : { left: 3 * (cell + gap) - gap / 2 + mid / 2, top: -34 };
    const arrow = vert ? (prio === 'me' ? '▼' : '▲') : (prio === 'me' ? '◀' : '▶');
    const flip = !!step.prio && i > 0;
    prioEl = <span key={`prio-${prio}-${flip ? i : 0}`} className={`ts-prio${vert ? ' ts-prio-v' : ''}${flip ? ' ts-prio-flip' : ''}`} style={style}><b>{arrow}</b><small>{flip ? 'tie: passes' : 'priority'}</small></span>;
  }

  return (
    <div className="ts-wrap">
      <div className="ts-stage" style={{ width, height, marginTop: prio && !vert ? 34 : 0, marginRight: (prio || scene.rowLabels) && vert ? 50 : 0, marginBottom: scene.rowLabels && !vert ? 16 : 0 }}>
        {slots}
        {tiles}
        {shot}
        {floats}
        {prioEl}
        {step.big ? <span key={`big-${i}`} className="ts-big">{step.big}</span> : null}
        {scene.rowLabels && sides.includes('me') ? ['Front', 'Middle', 'Back'].map((w, row) => {
          const p = at('me', row, lanes[lanes.length - 1]);
          if (!p) return null;
          return vert
            ? <span key={w} className="ts-rowlabel ts-rowlabel-v" style={{ left: p.x + cell + 6, top: p.y + cell / 2 }}>{w}</span>
            : <span key={w} className="ts-rowlabel" style={{ left: p.x + cell / 2, top: p.y + cell + 3 }}>{w}</span>;
        }) : null}
      </div>
      <div className="ts-say" aria-live="polite">{say || ' '}</div>
    </div>
  );
}
