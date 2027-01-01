import { summonsText } from './tower/bossMinions.js';
import React, { useCallback, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { getSpellById } from './spells.js';
import { getEffectByName } from './effects.js';
import getAssetPath from './utils/assetPath';
import { effectColor, SIDE_COLORS } from './combatLog.jsx';

// A hero's card blown up to fill most of the screen, with everything about
// the hero written on top of the art. Tap anywhere to close.

export const STAT_COLORS = {
  health: '#ff69b4',
  armor: '#b0bec5',
  speed: '#64b5f6',
  energy: '#ffd54f',
  spellPower: '#ce93d8',
  front: '#8c5cff',
  middle: '#a98bff',
  back: '#d9ccff',
};

// Long press (about half a second) on touch or mouse. Spread the returned
// handlers on the element. A click that ends a long press is swallowed so it
// does not also count as a tap.
export function useLongPress(onLongPress, ms = 450) {
  const callbackRef = useRef(onLongPress);
  callbackRef.current = onLongPress;
  const timer = useRef(null);
  const start = useRef(null);
  const fired = useRef(false);

  const clear = () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
  };
  useEffect(() => clear, []);

  return {
    onPointerDown: (e) => {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      fired.current = false;
      start.current = { x: e.clientX, y: e.clientY };
      clear();
      timer.current = setTimeout(() => {
        timer.current = null;
        fired.current = true;
        try { if (navigator.vibrate) navigator.vibrate(12); } catch (err) { /* not supported */ }
        if (callbackRef.current) callbackRef.current();
      }, ms);
    },
    onPointerMove: (e) => {
      if (!timer.current || !start.current) return;
      if (Math.abs(e.clientX - start.current.x) + Math.abs(e.clientY - start.current.y) > 12) clear();
    },
    onPointerUp: clear,
    onPointerCancel: clear,
    onPointerLeave: clear,
    onContextMenu: (e) => { if (fired.current || timer.current) e.preventDefault(); },
    onClickCapture: (e) => {
      if (fired.current) {
        fired.current = false;
        e.stopPropagation();
        e.preventDefault();
      }
    },
  };
}

function spellText(spellRef) {
  const sd = spellRef ? getSpellById(spellRef.id) : null;
  return {
    name: (sd && sd.name) || (spellRef && (spellRef.name || spellRef.id)) || '—',
    desc: (sd && (sd.description || (sd.spec && sd.spec.description))) || '',
  };
}

function effectInfo(ef) {
  if (!ef) return null;
  const def = typeof ef === 'string' ? getEffectByName(ef) : (ef.name ? getEffectByName(ef.name) : null);
  const name = (typeof ef === 'string' ? ef : ef.name) || (def && def.name) || 'Effect';
  const desc = (ef && ef.description) || (def && def.description) || '';
  const duration = ef && typeof ef.duration === 'number' && ef.duration > 0 && ef.duration < 99 ? ef.duration : null;
  // Who cast it, then the hero who stole or spread it here, if any.
  const by = (ef && ef.by) || null;
  const moved = by && ef.movedBy && !(ef.movedBy.name === by.name && ef.movedBy.side === by.side) ? ef.movedBy : null;
  return { name, desc, duration, from: [by, moved].filter(Boolean) };
}

function EffectFrom({ from }) {
  if (!from || !from.length) return null;
  return (
    <div className="hc-from">
      From {from.map((w, i) => (
        <React.Fragment key={i}>{i ? ' - ' : null}<strong style={{ color: SIDE_COLORS[w.side] }}>{w.name}</strong></React.Fragment>
      ))}
    </div>
  );
}

function Stat({ label, value, color, on = false }) {
  return (
    <div className={`hc-stat${on ? ' hc-guide-on' : ''}`}>
      <div className="hc-stat-value" style={{ color }}>{value}</div>
      <div className="hc-stat-label">{label}</div>
    </div>
  );
}

// tile: a board tile ({ hero, currentHealth, ... , effects }) or a draft hero
// wrapped as { hero }. Runtime values win over the hero's base values.
// highlight: { spell, effect } names to light up, e.g. from a combat log tap.
const normHl = (v) => String(v || '').toLowerCase().replace(/[^a-z0-9]/g, '');
// note: a line under the name (what unlocks a locked hero), with its icon.
// action: a button under the note (buying that hero).
// guide: Trial by Fire walking through the card. { focus } lights up one part
// (health, armor, speed, energy, spells, cost, passive) and dims the rest;
// the card can't be closed by tapping while guided.
export function HeroCardOverlay({ tile, onClose, highlight = null, guide = null, note = null, noteIcon = null, action = null }) {
  const downOnOverlay = useRef(false);
  const contentRef = useRef(null);
  const focus = guide ? guide.focus || null : null;
  // guide.spellRow: 'front'|'middle'|'back' lights that one spell (Trial by Fire's example play).
  const spellRow = guide ? guide.spellRow || null : null;
  useEffect(() => {
    const el = contentRef.current && contentRef.current.querySelector('.hc-hl');
    if (el && el.scrollIntoView) el.scrollIntoView({ block: 'nearest' });
  }, [highlight]);
  useEffect(() => {
    const el = contentRef.current && contentRef.current.querySelector('.hc-guide-on');
    if (el && el.scrollIntoView) el.scrollIntoView({ block: 'nearest' });
  }, [focus]);
  const handleClose = useCallback(() => { if (onClose && !guide) onClose(); }, [onClose, guide]);

  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') handleClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [handleClose]);

  const hero = tile && tile.hero;
  if (!hero) return null;

  const pick = (runtime, base) => (typeof runtime === 'number' ? runtime : (typeof base === 'number' ? base : 0));
  const rawHp = pick(tile.currentHealth, pick(hero.currentHealth, hero.health));
  // A dead hero's card shows 0 Health, not the overkill.
  const hp = tile._dead && typeof rawHp === 'number' ? Math.max(0, rawHp) : rawHp;
  const armor = pick(tile.currentArmor, pick(hero.currentArmor, hero.armor));
  const speed = pick(tile.currentSpeed, pick(hero.currentSpeed, hero.speed));
  const energy = pick(tile.currentEnergy, pick(hero.currentEnergy, hero.energy));
  const spellPower = pick(tile.currentSpellPower, pick(hero.currentSpellPower, hero.spellPower));
  const casts = (slot) => {
    const remaining = tile._castsRemaining && tile._castsRemaining[slot];
    return typeof remaining === 'number' ? remaining : (hero.spells && hero.spells[slot] ? (hero.spells[slot].casts ?? 0) : 0);
  };

  const passives = (hero.passives || []).map((p) => {
    if (!p) return null;
    let eff = null;
    if (typeof p === 'string') eff = getEffectByName(p);
    else if (p.name) eff = p;
    else if (p.effect) eff = getEffectByName(p.effect);
    return { name: (eff && eff.name) || (p && p.name) || String(p), desc: (eff && eff.description) || (p && p.description) || '' };
  }).filter(Boolean);

  const posMods = hero.positionalModifiers;
  if (posMods) {
    const parts = [];
    Object.keys(posMods).forEach((row) => {
      Object.keys(posMods[row] || {}).forEach((stat) => {
        const val = posMods[row][stat];
        parts.push(`${row} ${val >= 0 ? '+' + val : val} ${stat.charAt(0).toUpperCase() + stat.slice(1)}`);
      });
    });
    if (parts.length) passives.unshift({ name: 'Shapeshift', desc: parts.join(', ') });
  }

  const augments = Array.isArray(hero._towerAugments) ? hero._towerAugments : [];
  const effects = (tile.effects || []).map(effectInfo).filter(Boolean);
  const image = hero.image ? getAssetPath(hero.image) : null;
  const givingSpell = highlight && highlight.effect && !highlight.spell
    ? ['front', 'middle', 'back'].map(k => hero.spells && hero.spells[k] ? spellText(hero.spells[k]) : null)
        .find(t => t && normHl(t.desc).includes(normHl(highlight.effect)))
    : null;
  const hlSpell = highlight && highlight.spell ? normHl(highlight.spell) : (givingSpell ? normHl(givingSpell.name) : null);
  const hlEffect = highlight && highlight.effect ? normHl(highlight.effect) : null;
  const effectShown = hlEffect && (effects.some(e => normHl(e.name) === hlEffect) || passives.some(p => normHl(p.name) === hlEffect));
  // An effect this hero gave out (or no longer has) is explained in its own box.
  const extraEffect = hlEffect && !effectShown ? effectInfo(highlight.effect) : null;
  const hl = (on) => (on ? ' hc-hl' : '');

  const content = (
    <div
      className="hc-backdrop"
      onPointerDown={() => { downOnOverlay.current = true; }}
      onClick={() => { if (downOnOverlay.current) handleClose(); downOnOverlay.current = false; }}
      role="dialog"
      aria-label={`${hero.name} details`}
    >
      <div className={`hc-card${guide ? ' hc-guided' : ''}${focus ? ' hc-guide-dimming' : ''}`} style={image ? { backgroundImage: `url("${image}")` } : undefined}>
        <div className="hc-shade" />
        <div className="hc-content" ref={contentRef}>
          <div className="hc-name">
            {hero.name}
            {hero.isMinion ? <span className="hc-monster" title="Minion: leaves nothing behind when it falls">Minion</span> : null}
            {hero.monster ? <span className="hc-monster" title="Monster: not limited to 15 Health">Monster</span> : null}
          </div>
          {note ? <div className="hc-lock-note">{noteIcon}{note}</div> : null}
          {action ? <div className="hc-action">{action}</div> : null}
          {hero.monster ? <div className="hc-monster-note">Monster: can grow past the 15 Health cap other heroes have.</div> : null}
          <div className="hc-stats">
            <Stat label="Health" value={hp} color={STAT_COLORS.health} on={focus === 'health'} />
            <Stat label="Armor" value={armor} color={STAT_COLORS.armor} on={focus === 'armor'} />
            <Stat label="Speed" value={speed} color={STAT_COLORS.speed} on={focus === 'speed'} />
            <Stat label="Energy" value={energy} color={STAT_COLORS.energy} on={focus === 'energy'} />
            {spellPower ? <Stat label="Spell Pwr" value={spellPower} color={STAT_COLORS.spellPower} /> : null}
          </div>

          <div className={`hc-section hc-spells${focus === 'spells' || focus === 'cost' ? ' hc-guide-on' : ''}${focus === 'cost' ? ' hc-guide-cost' : ''}${spellRow ? ' hc-row-guided' : ''}`}>
            {['front', 'middle', 'back'].map((slot) => {
              const ref = hero.spells && hero.spells[slot];
              if (!ref) return null;
              const t = spellText(ref);
              return (
                <div key={slot} className={`hc-spell${hl(hlSpell && normHl(t.name) === hlSpell)}${spellRow === slot ? ' hc-spell-lit' : ''}`}>
                  <div className="hc-spell-head">
                    <span className="hc-row-tag" style={{ color: STAT_COLORS[slot] }}>{slot.charAt(0).toUpperCase() + slot.slice(1)}</span>
                    <span className="hc-spell-name">{t.name}</span>
                    <span className="hc-spell-meta">
                      {ref.cost != null ? <span style={{ color: STAT_COLORS.energy }}>{ref.cost} energy</span> : null}
                      <span style={{ color: STAT_COLORS[slot] }}>{casts(slot)} casts</span>
                    </span>
                  </div>
                  {t.desc ? (() => {
                    // In Trial by Fire's example play, the lit spell's targeting words ("Targets ... ,") glow.
                    const m = spellRow === slot ? /^(Targets [^,.]+)(.*)$/s.exec(t.desc) : null;
                    return <div className="hc-desc">{m ? <><span className="hc-target-lit">{m[1]}</span>{m[2]}</> : t.desc}</div>;
                  })() : null}
                  {extraEffect && hlSpell && normHl(t.name) === hlSpell ? (
                    <div className="hc-desc hc-hl-effect"><strong style={{ color: effectColor(extraEffect.name) }}>{extraEffect.name}</strong>{extraEffect.desc ? <>: {extraEffect.desc}</> : null}</div>
                  ) : null}
                </div>
              );
            })}
          </div>

          {hero._summons ? (
            <div className="hc-section">
              <div className="hc-section-title">Minions</div>
              <div className="hc-desc">{summonsText(hero._summons)}</div>
            </div>
          ) : null}

          {passives.length > 0 && (
            <div className={`hc-section${focus === 'passive' ? ' hc-guide-on' : ''}`}>
              <div className="hc-section-title">Passive</div>
              {passives.map((p, i) => (
                <div key={i} className={`hc-desc${hl(hlEffect && normHl(p.name) === hlEffect)}`}><strong>{p.name}:</strong> {p.desc}</div>
              ))}
            </div>
          )}

          {augments.length > 0 && (
            <div className="hc-section">
              <div className="hc-section-title">Augments</div>
              {augments.map((a, i) => (
                <div key={i} className="hc-desc"><strong>{(a && a.name) || 'Augment'}:</strong> {(a && a.description) || ''}</div>
              ))}
            </div>
          )}

          {effects.length > 0 && (
            <div className="hc-section">
              <div className="hc-section-title">Effects on this hero</div>
              {effects.map((ef, i) => (
                <div key={i} className={`hc-desc${hl(hlEffect && normHl(ef.name) === hlEffect)}`}>
                  <strong style={{ color: effectColor(ef.name) }}>{ef.name}</strong>
                  {ef.duration ? <span className="hc-muted"> ({ef.duration} {ef.duration === 1 ? 'round' : 'rounds'} left)</span> : null}
                  {ef.desc ? <>: {ef.desc}</> : null}
                  <EffectFrom from={ef.from} />
                </div>
              ))}
            </div>
          )}

          {extraEffect && !(hlSpell && ['front', 'middle', 'back'].some(k => hero.spells && hero.spells[k] && normHl(spellText(hero.spells[k]).name) === hlSpell)) ? (
            <div className="hc-section">
              <div className="hc-section-title">Effect</div>
              <div className="hc-desc hc-hl"><strong style={{ color: effectColor(extraEffect.name) }}>{extraEffect.name}</strong>{extraEffect.desc ? <>: {extraEffect.desc}</> : null}</div>
            </div>
          ) : null}

          {guide ? null : <div className="hc-hint">Tap anywhere to close</div>}
        </div>
      </div>
    </div>
  );

  return typeof document !== 'undefined' ? createPortal(content, document.body) : content;
}

export default HeroCardOverlay;
