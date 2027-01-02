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
//   { kind: 'summoned', who, minions: [name] }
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

// A cast's effects are held back until it lands (its first hit, or the end
// of the cast), so the log doesn't run ahead of the animation.
function revealEntry(cast) {
  if (!cast || cast.kind !== 'cast' || !cast.targets.some(t => t.held && t.held.length)) return cast;
  const targets = cast.targets.map(t => (t.held && t.held.length
    ? { ...t, effects: [...new Set([...t.effects, ...t.held])], held: [] }
    : t));
  return { ...cast, targets };
}
function revealCast(entries, castIdx) {
  const cast = entries[castIdx];
  const shown = revealEntry(cast);
  if (shown === cast) return entries;
  const next = entries.slice();
  next[castIdx] = shown;
  return next;
}
const closeCast = (e) => (e.kind === 'cast' && e.open ? { ...revealEntry(e), open: false } : e);

function updateCastTarget(entries, castIdx, who, change, reveal = true) {
  if (reveal) entries = revealCast(entries, castIdx);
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
// The log of a duel or a game vs the computer is kept on this device, so it
// is still there after leaving the match and coming back. The 12 most
// recently played matches keep theirs.
import { markDirty } from './online/cloudSync.js';

const SAVED_LOGS_KEY = 'bv_combat_logs_v1';
const SAVED_LOGS_MAX = 12;
const readSavedLogs = () => {
  try { return JSON.parse(localStorage.getItem(SAVED_LOGS_KEY)) || {}; } catch (e) { return {}; }
};
export function loadSavedCombatLog(key) {
  if (!key) return [];
  const entry = readSavedLogs()[key];
  return entry && Array.isArray(entry.entries) ? entry.entries : [];
}
// Step numbers of the current round already logged, so a step shown again
// after coming back isn't logged twice.
export function loadSavedCombatSeen(key) {
  if (!key) return [];
  const entry = readSavedLogs()[key];
  return entry && Array.isArray(entry.seen) ? entry.seen : [];
}
export function saveCombatLog(key, entries, seen = []) {
  if (!key) return;
  try {
    const all = readSavedLogs();
    all[key] = { at: Date.now(), entries, seen };
    const keys = Object.keys(all).sort((a, b) => (all[b].at || 0) - (all[a].at || 0));
    keys.slice(SAVED_LOGS_MAX).forEach((k) => { delete all[k]; });
    localStorage.setItem(SAVED_LOGS_KEY, JSON.stringify(all));
    markDirty(key);
  } catch (e) { /* storage full: the log just isn't kept */ }
}

export function reduceCombatLog(entries, event) {
  if (!event) return entries;
  // Counters and reactions hang under the cast that caused them.
  if (event.reaction && (event.type === 'pulse' || event.type === 'applied')) {
    for (let i = entries.length - 1; i >= 0; i--) {
      const e = entries[i];
      if (e.kind === 'round') break;
      if (e.kind === 'cast') {
        const next = entries.slice();
        next[i] = { ...e, reactions: reduceCombatLog(e.reactions || [], { ...event, reaction: false }) };
        return next;
      }
    }
  }
  const last = entries[entries.length - 1];
  switch (event.type) {
    case 'round': {
      if (last && last.kind === 'round' && last.round === event.round) return entries;
      // The same round playing again (left partway through watching it and
      // came back): its earlier lines are replaced, not repeated.
      const again = entries.findIndex(e => e.kind === 'round' && e.round === event.round);
      if (again >= 0) entries = entries.slice(0, again);
      return push(entries.map(closeCast), { kind: 'round', round: event.round, priority: event.priority || null });
    }

    case 'cast': {
      const closed = entries.map(closeCast);
      const targets = [];
      (event.targets || []).forEach(({ who, effects, armor }) => {
        if (!who) return;
        const existing = targets.find(t => sameWho(t.who, who));
        if (existing) {
          (effects || []).forEach(n => { if (!existing.held.includes(n)) existing.held.push(n); });
        } else {
          targets.push({ who, dmg: 0, heal: 0, effects: [], held: [...new Set(effects || [])], armor });
        }
      });
      return push(closed, { kind: 'cast', caster: event.caster, spell: event.spell, aim: event.aim || null, note: event.note || null, notes: event.notes || [], detail: event.detail || null, targets, open: true });
    }

    case 'castDone': {
      const ci = openCastIndex(entries);
      if (ci < 0) return entries;
      const next = revealCast(entries, ci).slice();
      next[ci] = { ...next[ci], open: false };
      return next;
    }

    case 'pulse': {
      const amount = Number(event.amount || 0);
      if (!event.who || amount <= 0) return entries;
      const ci = event.effect === 'Spell' ? openCastIndex(entries) : -1;
      if (ci >= 0) {
        // A cost paid before the spell flies (event.pre) doesn't count as it landing.
        const math = Array.isArray(event.why) ? [{ action: event.action, amount, why: event.why }] : [];
        return updateCastTarget(entries, ci, event.who, t => {
          const next = event.action === 'heal' ? { ...t, heal: t.heal + amount } : { ...t, dmg: t.dmg + amount };
          if (math.length) next.math = [...(t.math || []), ...math];
          return next;
        }, !event.pre);
      }
      const cause = event.cause || null;
      const from = event.from || null;
      const sameCause = (!last?.cause && !cause) || (last?.cause && cause && sameWho(last.cause.who, cause.who));
      const sameFrom = (!last?.from && !from) || (last?.from && from && sameWho(last.from, from));
      if (last && last.kind === 'pulse' && last.effect === event.effect && last.action === event.action && sameCause && sameFrom) {
        return replaceLast(entries, { ...last, items: [...last.items, { who: event.who, amount }] });
      }
      return push(entries, { kind: 'pulse', effect: event.effect, action: event.action, cause, from, items: [{ who: event.who, amount }] });
    }

    case 'castEnergy': {
      const amount = Number(event.amount || 0);
      const ci = openCastIndex(entries);
      if (!event.who || !amount || ci < 0) return entries;
      return updateCastTarget(entries, ci, event.who, t => ({ ...t, energy: (t.energy || 0) + amount }));
    }

    case 'castMiss': {
      const ci = openCastIndex(entries);
      if (!event.who || ci < 0) return entries;
      return updateCastTarget(entries, ci, event.who, t => ({ ...t, dodged: { effect: event.effect || 'Ghost', roll: event.roll, faces: event.faces } }));
    }

    case 'castRemoved': {
      const ci = openCastIndex(entries);
      if (!event.who || !Array.isArray(event.effects) || !event.effects.length || ci < 0) return entries;
      return updateCastTarget(entries, ci, event.who, t => ({ ...t, removed: [...(t.removed || []), ...event.effects] }));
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
      const cause = event.cause || null;
      if (last && last.kind === 'applied' && last.effect === event.effect && (last.cause?.name || null) === (cause?.name || null)) {
        if (last.whos.some(w => sameWho(w, event.who))) return entries;
        return replaceLast(entries, { ...last, whos: [...last.whos, event.who] });
      }
      return push(entries, { kind: 'applied', effect: event.effect, cause, whos: [event.who] });
    }

    case 'trigger':
      return push(entries, { kind: 'trigger', who: event.who, effect: event.effect });

    case 'defeated':
      return push(entries, { kind: 'defeated', who: event.who });

    case 'survived':
      return push(entries, { kind: 'survived', note: event.note });

    case 'summoned':
      return push(entries, { kind: 'summoned', who: event.who, minions: event.minions });

    default:
      return entries;
  }
}

// ---- Rendering ----

export const SIDE_COLORS = { p1: '#4fc3f7', p2: '#ffb74d', p3: '#ce93d8' };
const C = { dmg: '#ff6b6b', heal: '#5ee08a', effect: '#f0b87a', energy: '#ffd54f', attack: '#ff9800', muted: '#b9aa98' };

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
// Tapping a hero, spell or effect in the log opens the hero card it belongs
// to, with that part highlighted. The battle screen provides the handler.
export const LogTapContext = React.createContext(null);
function Tap({ open, className, style, children }) {
  const onTap = React.useContext(LogTapContext);
  if (!onTap || !open || !open.who) return <span className={className} style={style}>{children}</span>;
  return (
    <span
      className={`cl-tap${className ? ' ' + className : ''}`}
      style={style}
      role="button"
      onClick={(e) => { e.stopPropagation(); onTap(open); }}
    >{children}</span>
  );
}
// owner: whose card the effect is explained on; spell: the spell that applied it.
function Fx({ name, owner, spell }) {
  return <Tap open={{ who: owner, spell, effect: name }} style={{ color: effectColor(name) }}>{name}</Tap>;
}

function Who({ who }) {
  if (!who) return <span>Someone</span>;
  return <Tap open={{ who }} style={{ color: SIDE_COLORS[who.side] || '#e0e0e0', fontWeight: 600 }}>{who.name}</Tap>;
}
function Cause({ cause }) {
  if (!cause || !cause.who) return null;
  return <><Who who={cause.who} /><span style={{ color: C.muted }}>'s</span> <Tap open={{ who: cause.who, effect: cause.name }} style={{ color: effectColor(cause.name) }}>{cause.name}</Tap></>;
}
function Reactions({ entry }) {
  if (!entry.reactions || !entry.reactions.length) return null;
  return (
    <div className="cl-reacts">
      {entry.reactions.map((r, i) => (
        <div key={i} className="cl-react"><span className="cl-react-mark">↳</span><CombatLogLine entry={r} /></div>
      ))}
    </div>
  );
}
function SpellName({ entry, strong }) {
  const label = strong ? <strong>{entry.spell}</strong> : entry.spell;
  return <Tap open={{ who: entry.caster, spell: entry.spell }}>{label}</Tap>;
}

function joinWith(items, render, sep = ', ') {
  const out = [];
  items.forEach((item, i) => {
    if (i > 0) out.push(sep);
    out.push(<React.Fragment key={i}>{render(item, i)}</React.Fragment>);
  });
  return out;
}

// One note from castNotes.js.
function NoteParts({ parts }) {
  return <>{parts.map((p, i) => (typeof p === 'string' ? <React.Fragment key={i}>{p}</React.Fragment> : p.fx ? <Fx key={i} name={p.fx} owner={p.who} /> : <Who key={i} who={p.who} />))}</>;
}
function CastNotes({ entry }) {
  if (!entry.notes || !entry.notes.length) return null;
  return <div className="cl-notes">{entry.notes.map((n, i) => <div key={i} className="cl-note"><NoteParts parts={n} />.</div>)}</div>;
}

function CastTarget({ t, entry }) {
  const bits = [];
  if (t.dmg > 0) bits.push(<span key="d" style={{ color: C.dmg }}>{` −${t.dmg}`}</span>);
  if (t.heal > 0) bits.push(<span key="h" style={{ color: C.heal }}>{` +${t.heal}`}</span>);
  if (t.energy) bits.push(<span key="n" style={{ color: C.energy }}>{` ${t.energy > 0 ? '+' : '−'}${Math.abs(t.energy)} energy`}</span>);
  if (t.effects.length) bits.push(<span key="e"> {joinWith(t.effects, n => <Fx name={n} owner={entry?.caster} spell={entry?.spell} />)}</span>);
  if (t.removed && t.removed.length) bits.push(<span key="r"><span style={{ color: C.muted }}> cleared </span>{joinWith(t.removed, n => <Fx name={n} />)}</span>);
  if (t.dodged) bits.push(<span key="m" style={{ color: C.muted }}>{` dodged it (${t.dodged.effect}${t.dodged.roll ? `, rolled ${t.dodged.roll} of ${t.dodged.faces || 6}` : ''})`}</span>);
  return <><Who who={t.who} />{bits}</>;
}

// Short "why" for a spell: its targeting rule in a few words.
const AIM = {
  highestHealth: 'highest Health', lowestHealth: 'lowest Health', mostMissingHealth: 'most missing Health',
  highestArmor: 'highest Armor', leastArmor: 'lowest Armor', highestSpeed: 'highest Speed', lowestSpeed: 'lowest Speed',
  highestEnergy: 'highest Energy', lowestEnergy: 'lowest Energy', mostBuffs: 'most buffs', mostDebuffs: 'most debuffs',
  leastEffects: 'fewest effects', mostEffectName: 'most stacks', mostPoisonEffects: 'most Poison',
  leastVoidShields: 'fewest Void Shields', highestSpeedLeastEffects: 'highest Speed', leastSpeedAndArmor: 'lowest Speed + Armor',
  nearest: 'nearest', furthest: 'furthest', projectile: 'first {side} in line', projectilePlus1: 'first {side} in line',
  reverseBook: 'last {side} in reading order', nearestWithEffect: 'nearest Minion', nearestDeadAlly: 'nearest fallen',
  nearestDeadEnemy: 'nearest fallen', adjacentToSelf: 'adjacent',
};
const AIM_AREA = {
  board: 'whole board', column: 'column', frontRow: 'front row', middleRow: 'middle row', backRow: 'back row',
  frontTwoRows: 'front two rows', frontmostRowWithHero: 'front-most row', backmostRowWithHero: 'back-most row',
  rowWithMostHeroes: 'fullest row', rowWithHighestSumArmor: 'most-armored row', rowContainingLowestArmor: 'row of lowest Armor',
  rowContainingHighestArmor: 'row of highest Armor', cornerTiles: 'corners', firstEmptyInOpposingColumn: 'open tile in column',
};
export function aimPhrase(target) {
  if (!target || !target.type) return null;
  const side = target.side === 'ally' ? 'ally' : 'enemy';
  if (target.type === 'self') return 'on itself';
  if (target.type === 'board') return `at the whole ${side} board`;
  if (AIM_AREA[target.type]) return `at the ${side} ${AIM_AREA[target.type]}`;
  if (AIM[target.type] && AIM[target.type].includes('{side}')) return `at the ${AIM[target.type].replace('{side}', side)}`;
  if (AIM[target.type]) {
    const placeWord = /^(nearest|furthest|first|last|adjacent)/.test(AIM[target.type]);
    return placeWord ? `at the ${AIM[target.type]} ${side}` : `at the ${side} with ${AIM[target.type]}`;
  }
  return `at an ${side}`;
}

// ---- Robust detail ----
// Set by the battle screen: true when the player chose the Robust log.
export const LogDetailContext = React.createContext(false);

const signed = (v) => (v < 0 ? ` − ${Math.abs(v)}` : ` + ${v}`);
// "5 Attack Power + 2 Enraged − 4 target's Armor = 3"
function MathLine({ who, m }) {
  const parts = m.why || [];
  const color = m.action === 'heal' ? C.heal : C.dmg;
  return (
    <div className="cl-why-line">
      <Who who={who} />{m.action === 'heal' ? ' healed' : ' took'} <span style={{ color }}>{m.amount}</span>
      <span style={{ color: C.muted }}>{': '}
        {parts.map((p, i) => {
          if (!p.v && i > 0) return <span key={i}>{` (${p.l})`}</span>;
          // A damage spell's base number is its Attack Power (always orange).
          if (i === 0 && p.l === 'base' && m.action !== 'heal') return <span key={i} style={{ color: C.attack }}>{`${p.v} Attack Power`}</span>;
          return <span key={i}>{i === 0 ? `${p.v} ${p.l}` : `${signed(p.v)} ${p.l}`}</span>;
        })}
        {` = ${m.amount}`}
      </span>
    </div>
  );
}
const listWho = (whos) => joinWith(whos, w => <Who who={w} />);
function OrderLine({ order }) {
  if (!order) return null;
  if (order.usedPriority) {
    return (
      <div className="cl-why-line">
        <span style={{ color: C.muted }}>Order: tied with </span>{listWho(order.tiedWith)}
        <span style={{ color: C.muted }}>{` (same ${order.energy} Energy, same board spot). ${order.priorityBefore} had priority, so this went first. `}</span>
        <span className="cl-why-prio">Priority passes to {order.priorityAfter}.</span>
      </div>
    );
  }
  if (order.sameEnergy && order.sameEnergy.length) {
    return (
      <div className="cl-why-line">
        <span style={{ color: C.muted }}>{`Order: same ${order.energy} Energy as `}</span>{listWho(order.sameEnergy)}
        <span style={{ color: C.muted }}>; the one earlier in reading order goes first.</span>
      </div>
    );
  }
  if (!order.waiting) return null;
  return (
    <div className="cl-why-line" style={{ color: C.muted }}>
      {order.lowerTierWaiting ? 'Order: this spell always goes before ordinary spells.' : `Order: most Energy of the spells waiting (${order.energy}).`}
    </div>
  );
}
function AimLine({ a }) {
  if (!a) return null;
  // Taunt, Protective Growth and Loyalty are told in the spell's notes.
  if (!a.values || !a.values.length) return null;
  const word = a.dir === 'max' ? (/Health|Armor|Speed|Energy/.test(a.label) ? 'highest' : 'most') : (/Health|Armor|Speed|Energy/.test(a.label) ? 'lowest' : 'fewest');
  return (
    <div className="cl-why-line">
      <span style={{ color: C.muted }}>{`Target: ${a.side === 'ally' ? 'ally' : 'enemy'} with ${word} ${a.label}${a.forcedBy ? ` (forced by ${a.forcedBy})` : ''}: `}</span>
      {joinWith(a.values, x => <><Who who={x.who} /><span style={{ color: x.v === a.best ? '#f3e6c8' : C.muted }}>{` ${x.v}`}</span></>)}
      {a.tied && a.tied.length > 1 ? (
        <span style={{ color: C.muted }}>{'. Tie between '}{listWho(a.tied)}{', broken by reading order: '}{listWho(a.picked.slice(0, 1))}</span>
      ) : null}
      {a.skipped && a.skipped.length ? (
        <span style={{ color: C.muted }}>{'. Left out: '}{joinWith(a.skipped, x => <><Who who={x.who} />{` (${x.why})`}</>)}</span>
      ) : null}
    </div>
  );
}
function RobustCast({ entry }) {
  const robust = React.useContext(LogDetailContext);
  if (!robust) return null;
  const d = entry.detail || {};
  const maths = entry.targets.flatMap(t => (t.math || []).map((m, i) => <MathLine key={`${t.who.side}${t.who.name}${i}`} who={t.who} m={m} />));
  const aims = (d.aim || []).filter(Boolean);
  if (!d.order && !aims.length && !maths.length) return null;
  return (
    <div className="cl-why">
      <OrderLine order={d.order} />
      {aims.map((a, i) => <AimLine key={i} a={a} />)}
      {maths}
    </div>
  );
}

// The event just played, while stepping by hand: who cast what, why it
// picked its targets (the spell's targeting rule), then the usual shorthand.
function ExpandedEntry({ entry }) {
  if (entry.kind !== 'cast') return <div className="cl-x"><CombatLogLine entry={entry} /></div>;
  const shown = entry.targets.filter(t => t.dmg > 0 || t.heal > 0 || t.effects.length || t.energy || (t.removed && t.removed.length) || t.dodged);
  return (
    <div className="cl-x">
      <div className="cl-line">
        <Who who={entry.caster} /> <span style={{ color: C.muted }}>cast</span> <SpellName entry={entry} strong />
        {entry.aim ? <span className="cl-aim">{` ${entry.aim}`}</span> : null}
        {shown.length ? <>: {joinWith(shown, t => <CastTarget t={t} entry={entry} />)}</> : ((entry.note || entry.open || (entry.notes && entry.notes.length)) ? null : <span style={{ color: C.muted }}>: no effect</span>)}
        {entry.note ? <span style={{ color: C.muted }}>{shown.length ? `; ${entry.note}` : `: ${entry.note}`}</span> : null}
      </div>
      <CastNotes entry={entry} />
      <RobustCast entry={entry} />
      <Reactions entry={entry} />
    </div>
  );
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

function RoundLine({ entry }) {
  const robust = React.useContext(LogDetailContext);
  return (
    <div className="cl-round">
      Round {entry.round}
      {robust && entry.priority ? <span className="cl-round-prio">{` · ${entry.priority} has priority`}</span> : null}
    </div>
  );
}

export function CombatLogLine({ entry, expanded = false }) {
  if (expanded) return <ExpandedEntry entry={entry} />;
  switch (entry.kind) {
    case 'round':
      return <RoundLine entry={entry} />;
    case 'cast': {
      const shown = entry.targets.filter(t => t.dmg > 0 || t.heal > 0 || t.effects.length || t.energy || (t.removed && t.removed.length) || t.dodged);
      return (
        <div className="cl-line">
          <Who who={entry.caster} /> <span style={{ color: C.muted }}>used</span> <SpellName entry={entry} />
          {entry.aim ? <span className="cl-aim cl-aim-quiet">{` ${entry.aim}`}</span> : null}
          {shown.length ? <>: {joinWith(shown, t => <CastTarget t={t} entry={entry} />)}</> : null}
          {entry.note ? <span style={{ color: C.muted }}>{shown.length ? `; ${entry.note}` : `: ${entry.note}`}</span> : null}
          <CastNotes entry={entry} />
          <RobustCast entry={entry} />
          <Reactions entry={entry} />
        </div>
      );
    }
    case 'pulse':
      return (
        <div className="cl-line">
          {entry.cause ? <Cause cause={entry.cause} /> : entry.from ? <Cause cause={{ who: entry.from, name: entry.effect }} /> : <Fx name={entry.effect} owner={entry.items[0]?.who} />}:{' '}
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
          <Fx name={entry.effect} owner={entry.items[0]?.who} />:{' '}
          {joinWith(entry.items, it => (
            <><Who who={it.who} /><span style={{ color: C.energy }}>{` ${it.amount > 0 ? '+' : '−'}${Math.abs(it.amount)} energy`}</span></>
          ))}
        </div>
      );
    case 'applied':
      return (
        <div className="cl-line">
          {joinWith(entry.whos, w => <Who who={w} />)} <span style={{ color: C.muted }}>gained</span>{' '}
          <Fx name={entry.effect} owner={entry.cause?.who || entry.whos[0]} />
          {entry.cause ? <><span style={{ color: C.muted }}> from </span><Cause cause={entry.cause} /></> : null}
        </div>
      );
    case 'trigger':
      return (
        <div className="cl-line">
          <Who who={entry.who} />: <Fx name={entry.effect || 'effect'} owner={entry.who} /> <span style={{ color: C.muted }}>triggered</span>
        </div>
      );
    case 'survived':
      return <div className="cl-line cl-note"><NoteParts parts={entry.note} />.</div>;
    case 'defeated':
      return <div className="cl-line cl-defeated"><Who who={entry.who} /> was defeated</div>;
    case 'summoned':
      return (
        <div className="cl-line">
          <Who who={entry.who} /> <span style={{ color: C.muted }}>summoned</span> {joinWith(entry.minions, name => <Who who={{ name, side: entry.who.side }} />)}
        </div>
      );
    default:
      return null;
  }
}
