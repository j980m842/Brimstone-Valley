// A tiny looping battle shown inside a Trial by Fire bubble, so the guide can
// SHOW a rule instead of only describing it. Scenes are plain data (see
// trialScenes.js):
//   heroes : { key: { side: 'me'|'them', row: 0 front|1 middle|2 back,
//                     lane: 0-2, name, hp, armor, en, casts } }
//   show   : which numbers to draw on the tiles: 'hp', 'armor', 'en', 'casts'
//   focus  : [keys] the heroes that matter here; the rest fade back
//   Both full boards are always drawn, in the game's own layout for the screen.
//   steps  : played in order, then the scene loops. Each step:
//     ms    : how long it stays (default 1100)
//     say   : the caption under the scene (stays until the next say)
//     set   : { key: { hp, en, casts, row, lane, fallen, ... } } (lasting)
//     shot  : { from, to, kind: 'hit'|'heal'|'magic', power, heal } a projectile (or a
//             list of them); `power` rides beside the spell as it flies (orange
//             for Attack Power, green with `heal: true` for Heal Power)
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
import { HEROES } from '../heroes.js';
import { SPELLS } from '../spells.js';
import { SPELL_CONFIG } from '../spellConfigs';
import SpellAnimation from '../animations/Slash.jsx';
import { UPRIGHT_ART } from '../animations/uprightArt.js';

// Tiles look like the real board's: the hero's own art and its stat numbers
// in the real colors and spots (Health, Armor, Speed, Energy across the top;
// casts down the left). Shots play the spell's real animation: the spell the
// caster's row gives it (or shot.spell / shot.basic for a basic attack).
const heroArt = (name) => {
  const h = HEROES.find((x) => x && x.name === name);
  return getAssetPath((h && h.image) || `/images/heroes/${name}.webp`);
};
const ROW_SLOT = ['front', 'middle', 'back'];
function spellAnim(casterName, row, sh) {
  let id = sh.spell || null;
  if (!id && !sh.basic) {
    const h = HEROES.find((x) => x && x.name === casterName);
    id = h && h.spells && h.spells[ROW_SLOT[row] || 'front'] ? h.spells[ROW_SLOT[row] || 'front'].id : null;
  }
  const def = id ? SPELLS[id] : null;
  const name = (def && def.animation && SPELL_CONFIG[def.animation]) ? def.animation : 'Basic Attack_2x2_4frames';
  const heal = sh.kind === 'heal' || !!(def && def.spec && def.spec.formula && def.spec.formula.type === 'heal');
  return { name, cfg: SPELL_CONFIG[name], inplace: heal || (def && def.animationPlacement === 'inplace') };
}
const noop = () => {};

// A step with a shot applies its `set` when the shot lands.
const LAND_MS = 560;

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
  // Spell art is gone once it lands, as in the game.
  const [shotDone, setShotDone] = useState(false);
  useEffect(() => {
    setShotDone(false);
    const t = setTimeout(() => setShotDone(true), LAND_MS + 120);
    return () => clearTimeout(t);
  }, [i, sceneKey]);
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
  // Always both full boards, laid out the way the game lays them out on this
  // screen (side by side, or theirs above yours on a phone held upright), so
  // the scenes look like the real game. Scenes' old sides/lanes/orient are ignored.
  const vert = vertical;
  const sides = ['me', 'them'];
  const lanes = [0, 1, 2];
  const gap = 4;
  // Fit the bubble (min(90vw, 380px) less its padding).
  const room = (typeof window !== 'undefined' ? Math.min(window.innerWidth * 0.9, 380) : 380) - 40;
  const across = vert ? lanes.length : (sides.length === 2 ? 6.7 : 3);
  const want = vert ? 44 : 42;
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
  // Heroes that don't matter to this scene fade back (the board stays whole).
  const focus = scene.focus ? new Set(scene.focus) : null;
  const shots = Array.isArray(step.shot) ? step.shot : (step.shot ? [step.shot] : []);
  const casters = new Set(shots.map((sh) => sh.from));
  const struck = new Set(landed ? shots.map((sh) => sh.to) : []);
  const fs = Math.max(10, Math.round(cell * 0.32));
  const stat = (k, h, field, cls) => (
    <span key={`${field}-${i}`} className={`ts-stat ${cls}${grew(k, field) ? ' ts-n-pop' : ''}`}
      style={{ visibility: show.has(field) && h[field] != null ? 'visible' : 'hidden' }}>{h[field] != null ? h[field] : 0}</span>
  );
  const tiles = Object.entries(heroes).map(([k, h]) => {
    const p = at(h.side, h.row, h.lane);
    if (!p || h.hidden) return null;
    const lit = glow.has(k) && !casters.has(k);
    const dim = focus && !focus.has(k);
    return (
      <div key={k} className={`ts-hero ts-hero-${h.side}${h.fallen ? ' ts-fallen' : ''}${lit ? ' ts-glow' : ''}${dim ? ' ts-dim' : ''}${casters.has(k) ? ' bp-cast-glow' : ''}${struck.has(k) ? ' bp-damage-shake' : ''}${before && before[k] && before[k].hidden ? ' ts-drop' : ''}`}
        style={{ left: p.x, top: p.y, width: cell, height: cell, fontSize: fs }}>
        <img className="ts-art" src={heroArt(h.name)} alt="" draggable={false} />
        {h.fallen ? null : <div className="ts-stats">
          {stat(k, h, 'hp', 'ts-hp')}
          {stat(k, h, 'armor', 'ts-armor')}
          {stat(k, h, 'speed', 'ts-speed')}
          {stat(k, h, 'en', 'ts-en')}
        </div>}
        {show.has('casts') && h.casts != null ? <span key={`c-${i}`} className={`ts-stat ts-casts${grew(k, 'casts') ? ' ts-n-pop' : ''}`}>{h.casts}</span> : null}
        {marks[k] ? <span className="ts-mark">{marks[k]}</span> : null}
      </div>
    );
  });

  // Each shot plays the spell's real animation: flying from the caster to the
  // target, or on the target for spells that play in place (heals).
  const shot = shotDone ? null : shots.map((sh, n) => {
    const a = centre(sh.from); const b = centre(sh.to);
    if (!a || !b) return null;
    const caster = heroes[sh.from];
    const { name, cfg, inplace } = spellAnim(caster && caster.name, caster && caster.row, sh);
    if (!cfg) return null;
    return <SpellAnimation key={`shot-${i}-${n}`} from={inplace ? b : a} to={b} duration={LAND_MS} onDone={noop}
      sprite={getAssetPath(cfg.file)} frames={cfg.frames} cols={cfg.cols} rows={cfg.rows}
      size={Math.round(cell * 1.25)} upright={UPRIGHT_ART.has(name)} />;
  });
  // The spell's Attack (or Heal) Power travels with it, just above its path.
  // ONE Attack (or Heal) Power number per cast, carried on the spell itself:
  // it rides on the spell art from the caster to the target. A spell that
  // hits several heroes still carries a single number, flying from the
  // caster to the middle of everyone it hits.
  const powers = (() => {
    if (shotDone) return null;
    const withPower = shots.filter((sh) => sh.power != null);
    if (!withPower.length) return null;
    const sh = withPower[0];
    const a = centre(sh.from);
    const ends = withPower.map((x) => centre(x.to)).filter(Boolean);
    if (!a || !ends.length) return null;
    const b = { x: ends.reduce((t, p) => t + p.x, 0) / ends.length, y: ends.reduce((t, p) => t + p.y, 0) / ends.length };
    const caster = heroes[sh.from];
    const { inplace } = spellAnim(caster && caster.name, caster && caster.row, sh);
    // A single spell that plays on its target (a heal, say) holds the number there.
    const start = inplace && withPower.length === 1 ? b : a;
    return (
      <span key={`pw-${i}`} className="ts-power-move"
        style={{ left: start.x, top: start.y, '--dx': `${b.x - start.x}px`, '--dy': `${b.y - start.y}px`, animationDuration: `${LAND_MS}ms` }}>
        <span className={`ts-power${sh.heal ? ' ts-power-heal' : ''}`} style={{ animationDuration: `${LAND_MS + 120}ms`, fontSize: Math.max(14, Math.round(cell * 0.46)) }}>{sh.power}</span>
      </span>
    );
  })();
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
        {powers}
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
