import React from 'react';
import { EFFECTS } from './effects.js';

// Combat log: turns battle steps into short, grouped lines.
//
// A cast and everything it causes (damage, healing, effects) is one line.
// Consecutive energy gains, effect ticks and effect applications are merged
// into one line each, so a round reads as a short list of what happened.
//
// Entries are plain objects so the log can be built up with a pure reducer:
//   { kind: 'round', round }
//   { kind: 'cast', caster, spell, targets: [{ who, dmg, heal, effects }], open }
//   { kind: 'pulse', effect, action, items: [{ who, amount }] }
//   { kind: 'energy', effect, items: [{ who, amount }] }
//   { kind: 'applied', effect, whos: [who] }
//   { kind: 'trigger', who, effect }
//   { kind: 'defeated', who }
// where `who` is { name, side } and side is 'p1', 'p2' or 'p3'.

export const COMBAT_LOG_LIMIT = 150;

const sameWho = (a, b) => !!a && !!b && a.name === b.name && a.side === b.side;

function replaceLast(entries, entry) {
  const next = entries.slice(0, -1);
  next.push(entry);
  return next;
}

function push(entries, entry) {
  const next = [...entries, entry];
  return next.length > COMBAT_LOG_LIMIT ? next.slice(-COMBAT_LOG_LIMIT) : next;
}

// Index of the cast line that is still collecting results, if any.
function openCastIndex(entries) {
  for (let i = entries.length - 1; i >= 0 && i >= entries.length - 4; i--) {
    if (entries[i].kind === 'cast') return entries[i].open ? i : -1;
  }
  return -1;
}

function updateCastTarget(entries, castIdx, who, change) {
  const cast = entries[castIdx];
  const targets = cast.targets.slice();
  let ti = targets.findIndex(t => sameWho(t.who, who));
  if (ti < 0) {
    targets.push({ who, dmg: 0, heal: 0, effects: [] });
    ti = targets.length - 1;
  }
  targets[ti] = change({ ...targets[ti], effects: targets[ti].effects.slice() });
  const next = entries.slice();
  next[castIdx] = { ...cast, targets };
  return next;
}

// event: a step already resolved to names, see toCombatEvent in BattlePhase.
export function reduceCombatLog(entries, event) {
  if (!event) return entries;
  const last = entries[entries.length - 1];
  switch (event.type) {
    case 'round':
      if (last && last.kind === 'round' && last.round === event.round) return entries;
      return push(entries.map(e => (e.kind === 'cast' && e.open ? { ...e, open: false } : e)), { kind: 'round', round: event.round });

    case 'cast': {
      const closed = entries.map(e => (e.kind === 'cast' && e.open ? { ...e, open: false } : e));
      const targets = [];
      (event.targets || []).forEach(({ who, effects, armor }) => {
        if (!who) return;
        const existing = targets.find(t => sameWho(t.who, who));
        if (existing) {
          (effects || []).forEach(n => { if (!existing.effects.includes(n)) existing.effects.push(n); });
        } else {
          targets.push({ who, dmg: 0, heal: 0, effects: [...new Set(effects || [])], armor });
        }
      });
      return push(closed, { kind: 'cast', caster: event.caster, spell: event.spell, desc: event.desc || null, slot: event.slot || null, targets, open: true });
    }

    case 'castDone': {
      const ci = openCastIndex(entries);
      if (ci < 0) return entries;
      const next = entries.slice();
      next[ci] = { ...next[ci], open: false };
      return next;
    }

    case 'pulse': {
      const amount = Number(event.amount || 0);
      if (!event.who || amount <= 0) return entries;
      const ci = event.effect === 'Spell' ? openCastIndex(entries) : -1;
      if (ci >= 0) {
        return updateCastTarget(entries, ci, event.who, t => (
          event.action === 'heal' ? { ...t, heal: t.heal + amount } : { ...t, dmg: t.dmg + amount }
        ));
      }
      if (last && last.kind === 'pulse' && last.effect === event.effect && last.action === event.action) {
        return replaceLast(entries, { ...last, items: [...last.items, { who: event.who, amount }] });
      }
      return push(entries, { kind: 'pulse', effect: event.effect, action: event.action, items: [{ who: event.who, amount }] });
    }

    case 'energy': {
      const amount = Number(event.amount || 0);
      if (!event.who || amount === 0) return entries;
      const effect = event.effect || null;
      if (last && last.kind === 'energy' && last.effect === effect) {
        return replaceLast(entries, { ...last, items: [...last.items, { who: event.who, amount }] });
      }
      return push(entries, { kind: 'energy', effect, items: [{ who: event.who, amount }] });
    }

    case 'applied': {
      if (!event.who || !event.effect) return entries;
      const ci = openCastIndex(entries);
      if (ci >= 0) {
        return updateCastTarget(entries, ci, event.who, t => (
          t.effects.includes(event.effect) ? t : { ...t, effects: [...t.effects, event.effect] }
        ));
      }
      if (last && last.kind === 'applied' && last.effect === event.effect) {
        if (last.whos.some(w => sameWho(w, event.who))) return entries;
        return replaceLast(entries, { ...last, whos: [...last.whos, event.who] });
      }
      return push(entries, { kind: 'applied', effect: event.effect, whos: [event.who] });
    }

    case 'trigger':
      return push(entries, { kind: 'trigger', who: event.who, effect: event.effect });

    case 'defeated':
      return push(entries, { kind: 'defeated', who: event.who });

    default:
      return entries;
  }
}

// ---- Rendering ----

const SIDE_COLORS = { p1: '#4fc3f7', p2: '#ffb74d', p3: '#ce93d8' };
const C = { dmg: '#ff6b6b', heal: '#5ee08a', effect: '#f0b87a', energy: '#ffd54f', muted: '#b9aa98' };

// Effect names are colored by what they do: helpful (buff) aqua green,
// harmful (debuff) a muddy red-brown, anything else warm tan.
const EFFECT_COLORS = { buff: '#3fd0b0', debuff: '#b25a3c' };
const normName = (n) => String(n || '').toLowerCase().replace(/[^a-z0-9]/g, '');
const EFFECT_KIND_BY_NAME = (() => {
  const map = {};
  Object.entries(EFFECTS || {}).forEach(([key, e]) => {
    if (!e) return;
    map[normName(key)] = e.kind;
    if (e.name) map[normName(e.name)] = e.kind;
  });
  return map;
})();
const EFFECT_BY_NAME = (() => {
  const map = {};
  Object.entries(EFFECTS || {}).forEach(([key, e]) => {
    if (!e) return;
    map[normName(key)] = e;
    if (e.name) map[normName(e.name)] = e;
  });
  return map;
})();
function effectDescription(name) {
  return EFFECT_BY_NAME[normName(name)]?.description || null;
}
export function effectColor(name) {
  return EFFECT_COLORS[EFFECT_KIND_BY_NAME[normName(name)]] || C.effect;
}
function Fx({ name }) {
  return <span style={{ color: effectColor(name) }}>{name}</span>;
}

function Who({ who }) {
  if (!who) return <span>Someone</span>;
  return <span style={{ color: SIDE_COLORS[who.side] || '#e0e0e0', fontWeight: 600 }}>{who.name}</span>;
}

function joinWith(items, render, sep = ', ') {
  const out = [];
  items.forEach((item, i) => {
    if (i > 0) out.push(sep);
    out.push(<React.Fragment key={i}>{render(item, i)}</React.Fragment>);
  });
  return out;
}

function CastTarget({ t }) {
  const bits = [];
  if (t.dmg > 0) bits.push(<span key="d" style={{ color: C.dmg }}>{` −${t.dmg}`}</span>);
  if (t.heal > 0) bits.push(<span key="h" style={{ color: C.heal }}>{` +${t.heal}`}</span>);
  if (t.effects.length) bits.push(<span key="e"> {joinWith(t.effects, n => <Fx name={n} />)}</span>);
  return <><Who who={t.who} />{bits}</>;
}

// The full story of one event, shown for the newest event while battles are
// stepped through by hand: what was cast, what the spell does, and what
// happened to each hero it reached. It shrinks to the one-line form after.
function ExpandedEntry({ entry }) {
  const note = (text) => text ? <div className="cl-x-desc">{text}</div> : null;
  switch (entry.kind) {
    case 'cast': {
      return (
        <div className="cl-x">
          <div className="cl-line">
            <Who who={entry.caster} /> <span style={{ color: C.muted }}>cast</span> <strong>{entry.spell}</strong>
            {entry.slot ? <span style={{ color: C.muted }}>{` (${entry.slot}-row spell)`}</span> : null}
          </div>
          {entry.targets.length === 0 ? <div className="cl-x-row cl-quiet">No heroes were affected.</div> : null}
          {entry.targets.map((t, i) => {
            const parts = [];
            if (t.dmg > 0) parts.push(<span key="d"><span style={{ color: C.dmg }}>took {t.dmg} damage</span>{typeof t.armor === 'number' ? <span style={{ color: C.muted }}>{` (armor ${t.armor})`}</span> : null}</span>);
            if (t.heal > 0) parts.push(<span key="h" style={{ color: C.heal }}>healed {t.heal}</span>);
            t.effects.forEach(n => {
              const d = effectDescription(n);
              parts.push(<span key={`e-${n}`}><span style={{ color: C.muted }}>gained </span><Fx name={n} />{d ? <span style={{ color: C.muted }}>{` (${d.replace(/\.$/, '')})`}</span> : null}</span>);
            });
            if (!parts.length) parts.push(<span key="n" style={{ color: C.muted }}>{'was not affected'}</span>);
            return (
              <div key={i} className="cl-x-row">
                → <Who who={t.who} /> {joinWith(parts, p => p, ', ')}
              </div>
            );
          })}
          {note(entry.desc ? `Why: ${entry.desc}` : null)}
        </div>
      );
    }
    case 'pulse':
    case 'energy':
    case 'applied':
    case 'trigger': {
      const d = entry.effect ? effectDescription(entry.effect) : null;
      return (
        <div className="cl-x">
          <CombatLogLine entry={entry} />
          {entry.kind === 'energy' && !entry.effect ? (
            <div className="cl-x-row">{joinWith(entry.items, it => <><Who who={it.who} /><span style={{ color: C.energy }}>{` +${it.amount}`}</span></>)}</div>
          ) : null}
          {note(d)}
        </div>
      );
    }
    default:
      return <CombatLogLine entry={entry} />;
  }
}

// Which entry is "the event just played": the newest event line, if no new
// round has started after it.
export function latestEventIndex(entries) {
  for (let i = entries.length - 1; i >= 0; i--) {
    const k = entries[i].kind;
    if (k === 'round') return -1;
    if (k === 'cast' || k === 'pulse' || k === 'energy' || k === 'applied' || k === 'trigger') return i;
  }
  return -1;
}

export function CombatLogLine({ entry, expanded = false }) {
  if (expanded) return <ExpandedEntry entry={entry} />;
  switch (entry.kind) {
    case 'round':
      return <div className="cl-round">Round {entry.round}</div>;
    case 'cast': {
      const shown = entry.targets.filter(t => t.dmg > 0 || t.heal > 0 || t.effects.length);
      return (
        <div className="cl-line">
          <Who who={entry.caster} /> <span style={{ color: C.muted }}>used</span> {entry.spell}
          {shown.length ? <>: {joinWith(shown, t => <CastTarget t={t} />)}</> : null}
        </div>
      );
    }
    case 'pulse':
      return (
        <div className="cl-line">
          <Fx name={entry.effect} />:{' '}
          {joinWith(entry.items, it => (
            <><Who who={it.who} /><span style={{ color: entry.action === 'heal' ? C.heal : C.dmg }}>{entry.action === 'heal' ? ` +${it.amount}` : ` −${it.amount}`}</span></>
          ))}
        </div>
      );
    case 'energy':
      if (!entry.effect) {
        return <div className="cl-line cl-quiet">Heroes gained <span style={{ color: C.energy }}>energy</span>.</div>;
      }
      return (
        <div className="cl-line">
          <Fx name={entry.effect} />:{' '}
          {joinWith(entry.items, it => (
            <><Who who={it.who} /><span style={{ color: C.energy }}>{` ${it.amount > 0 ? '+' : '−'}${Math.abs(it.amount)} energy`}</span></>
          ))}
        </div>
      );
    case 'applied':
      return (
        <div className="cl-line">
          {joinWith(entry.whos, w => <Who who={w} />)} <span style={{ color: C.muted }}>gained</span>{' '}
          <Fx name={entry.effect} />
        </div>
      );
    case 'trigger':
      return (
        <div className="cl-line">
          <Who who={entry.who} />: <Fx name={entry.effect || 'effect'} /> <span style={{ color: C.muted }}>triggered</span>
        </div>
      );
    case 'defeated':
      return <div className="cl-line cl-defeated"><Who who={entry.who} /> was defeated</div>;
    default:
      return null;
  }
}
