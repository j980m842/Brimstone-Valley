// The lines a round leaves on the board: one entry per move (a spell going
// off, or an effect one hero owns acting on another), with a line from the
// caster to every hero it reached. Red = done to the enemy, green = to allies.
// A line whose spell placed effects ends at those effects instead: `fx` lists
// them ({ id, bad }). `stats` lists the numbers it raised without an effect.
// `mark` is how the spell aims: 'arrow' (a projectile), 'lance' (a whole
// column) or 'scythe' (a whole row; `at` is the tile it crossed, should the
// hero have been knocked off it since), 'dagger' (this hero was picked out) or
// 'blast' (the whole board, a splash, or Cone of Cold's two rows). `hurt`: it
// dealt damage. `miss`: it went past everyone, and `to` is the last tile of the
// column it flew down.
import { columnIndicesForBoard } from '../targeting.js';

const MARKS = { projectile: 'arrow', projectilePlus1: 'arrow', column: 'lance', board: 'blast', adjacent: 'blast', cornerTiles: 'blast', frontTwoRows: 'blast' };
const markOf = (type) => MARKS[type] || (/row/i.test(type || '') ? 'scythe' : /empty/i.test(type || '') ? null : 'dagger');

export const tokenOf = (ref) => {
  if (!ref) return null;
  const name = String(ref.boardName || ref.board || '');
  const index = Number(ref.index);
  if (!/^p[123]/.test(name) || !Number.isInteger(index) || index < 0) return null;
  return `${name.slice(0, 2)}:${/reserve/i.test(name) ? 'reserve:' : ''}${index}`; // as the tiles are labelled
};

// `moves`: heroes that changed tile while the spell was being cast, so a line
// ends where the hero stands now.
const afterMoves = (token, moves) => (moves || []).reduce((at, m) => (tokenOf(m.from) === at ? tokenOf(m.to) || at : at), token);

// An effect going off, or the Energy one gives: drawn small.
export const isMini = (step) => !!step && (step.type === 'effectPulse' || step.type === 'energyIncrement');
const PULSE_STATS = { heal: 'health', energy: 'energy' };

export function traceLines(step, moves = []) {
  if (!step) return [];
  if (step.type === 'energyIncrement') { // the round's own Energy has no effect name
    const to = step.effectName ? tokenOf(step.target) : null;
    return to ? [{ from: to, to, kind: 'ally', stats: ['energy'] }] : [];
  }
  let from = null;
  let targets = [];
  const aimed = {}, misses = [];
  if (step.type === 'cast') {
    from = tokenOf(step.caster);
    targets = [
      ...(step.primaryTargets || []),
      ...(step.results || []).map((r) => r && r.target),
      ...(step.secondaryTargets || []),
    ].map((t) => afterMoves(tokenOf(t), moves));
    // How each target was aimed at, and the shots that hit nobody.
    const aim = (step.why && step.why.aim && step.why.aim.targets) || [];
    const farEnd = (a) => `${a.board}:${columnIndicesForBoard(a.col, a.board)[2]}`;
    (step.results || []).forEach((r) => {
      const a = r && aim[r.descriptorIndex];
      const to = a ? afterMoves(tokenOf(r.target), moves) : null;
      // Bomb Toss: the hero behind the one it hit is caught in the blast.
      const behind = to && a.type === 'projectilePlus1' && (a.picked || []).findIndex((p) => tokenOf(p) === tokenOf(r.target)) > 0;
      const mark = behind ? 'blast' : to ? markOf(a.type) : null;
      if (!mark) { if (to && !aimed[to]) aimed[to] = {}; return; }
      const dodged = !!r.applied && r.applied.type === 'miss';
      if (dodged && mark === 'arrow' && a.col != null) { targets = targets.filter((t) => t !== to); misses.push({ mark, to: farEnd(a) }); }
      else if ((!aimed[to] || ['dagger', 'blast', undefined].includes(aimed[to].mark)) && (!dodged || mark !== 'arrow')) aimed[to] = { mark, ...(mark === 'scythe' ? { at: tokenOf(r.target) } : {}), ...(a.forcedBy ? { forced: true } : {}), ...(dodged ? { dodged } : {}) };
    });
    // Blocked (Palace Guard's Defend): it flew to him and did nothing.
    aim.forEach((a) => {
      const to = a && markOf(a.type) === 'arrow' && a.picked && a.picked[0] && tokenOf(a.picked[0]);
      if (to && !targets.includes(to) && !(step.results || []).some((r) => tokenOf(r.target) === to)) { targets = [...targets, to]; aimed[to] = { mark: 'arrow' }; }
    });
    // A column where everyone blocked it still draws its line.
    aim.forEach((a) => { if (a && a.col != null && (markOf(a.type) === 'lance' ? !(a.picked || []).some((p) => targets.includes(tokenOf(p))) : !(a.picked || []).length)) misses.push({ mark: markOf(a.type), to: farEnd(a) }); });
    // No word on how it was aimed (an older record, a counter, a follow-up
    // blow): one hero was picked out, several were not.
    const rest = [...new Set(targets.filter((t) => t && !aimed[t] && t.slice(0, 2) !== from.slice(0, 2)))];
    rest.forEach((to) => { aimed[to] = { mark: rest.length > 1 ? 'blast' : 'dagger' }; });
  } else if (step.type === 'effectPulse') {
    // An effect going off: from the hero it belongs to, or the one who cast it.
    from = step.ownerBoardName ? tokenOf({ boardName: step.ownerBoardName, index: step.ownerIndex }) : tokenOf(step.by || step.source);
    targets = [tokenOf(step.target)];
    if (!from && PULSE_STATS[step.action] && step.effectName !== 'Spell') from = targets[0];
  }
  if (!from) return [];
  const kind = (to) => (to.slice(0, 2) === from.slice(0, 2) ? 'ally' : 'enemy');
  const stat = step.type === 'effectPulse' && Number(step.amount) > 0 ? PULSE_STATS[step.action] : null;
  return [
    ...[...new Set(targets.filter(Boolean))].map((to) => ({ from, to, kind: kind(to), ...aimed[to], ...(stat ? { stats: [stat] } : {}) })),
    ...misses.map((m) => ({ from, ...m, kind: kind(m.to), miss: true })),
  ];
}

// Adds a move. Effects going off are `mini`: drawn thin, and once per pair of
// heroes since the last spell, however many times they hit (four Burns are one
// line). Returns the new list and the id of the move the lines belong to.
export const addTrace = (traces, id, lines, mini = false) => {
  if (mini) {
    const [l] = lines;
    for (let i = traces.length - 1; i >= 0; i--) {
      const same = (x) => x.from === l.from && x.to === l.to;
      if (traces[i].lines.some(same)) {
        const more = (l.stats || []).length || (l.fx || []).length;
        const list = more ? traces.map((t, n) => (n === i ? { ...t, lines: t.lines.map((x) => (same(x) ? withFx(withStats(x, l.stats || []), l.fx || []) : x)) } : t)) : traces;
        return { list, id: traces[i].id };
      }
      if (!traces[i].mini) break;
    }
  }
  return { list: [...traces, { id, lines, mini }], id };
};

// How bright each move is, 0 (faint) to 1 (bright): the newest spell is always
// the brightest. Effects go with the spell before them; the ones that open the
// round build up on their own, then dim once spells start.
export const traceStrengths = (traces) => {
  const spells = traces.filter((t) => !t.mini).length;
  let n = 0;
  return traces.map((t, i) => {
    if (!t.mini) n += 1;
    if (!spells) return traces.length > 1 ? i / (traces.length - 1) : 1;
    return spells > 1 ? Math.max(0, n - 1) / (spells - 1) : (n ? 1 : 0);
  });
};

const tileAt = (state, token) => {
  if (!state || !token) return null;
  const parts = token.split(':');
  return (state[`${parts[0]}${parts.length > 2 ? 'Reserve' : 'Main'}`] || [])[Number(parts[parts.length - 1])];
};
const standing = (state, token) => {
  if (!state || !token) return null;
  const tile = tileAt(state, token);
  if (!tile || !tile.hero) return false;
  return !tile._dead && !(typeof tile.currentHealth === 'number' && tile.currentHealth <= 0);
};

// Which heroes a move killed: standing in `before` (the board as the move went
// off), down in `after`. They get a skull at the end of their line.
const markKills = (traces, id, before, after, taken = []) => {
  const move = traces.find((t) => t.id === id);
  if (!move || !before || !after) return traces;
  const died = (l) => !l.killed && !l.miss && !taken.includes(l.to) && standing(before, l.to) === true && standing(after, l.to) === false;
  if (!move.lines.some(died)) return traces;
  return traces.map((t) => (t === move ? { ...t, lines: t.lines.map((l) => (died(l) ? { ...l, killed: true } : l)) } : t));
};

const effectsOn = (tile) => ((tile && tile.hero && tile.effects) || []).filter((e) => e && e.fx && !e._hidden);
const mark = (e) => ({ id: e.fx, bad: e.kind === 'debuff' });
const withFx = (line, more) => {
  const fresh = more.filter((m) => !(line.fx || []).some((x) => x.id === m.id));
  return fresh.length ? { ...line, fx: [...(line.fx || []), ...fresh] } : line;
};

const withStats = (line, more) => {
  const fresh = more.filter((s) => !(line.stats || []).includes(s));
  return fresh.length ? { ...line, stats: [...(line.stats || []), ...fresh] } : line;
};

const TILES = (state) => ['p1', 'p2', 'p3'].flatMap((p) => [...(state[`${p}Main`] || []), ...(state[`${p}Reserve`] || [])]);
const numbersOf = (tile) => {
  const h = tile.hero, casts = tile._castsRemaining || {};
  const left = (row) => (casts[row] != null ? casts[row] : (h.spells && h.spells[row] && h.spells[row].casts) || 0);
  return {
    health: tile._dead ? 0 : Number(tile.currentHealth != null ? tile.currentHealth : h.health || 0),
    armor: Number(tile.currentArmor != null ? tile.currentArmor : h.armor || 0),
    speed: Number(tile.currentSpeed != null ? tile.currentSpeed : h.speed || 0),
    energy: Number(tile.currentEnergy != null ? tile.currentEnergy : h.energy || 0),
    front: left('front'), middle: left('middle'), back: left('back'),
  };
};
// The numbers on a hero that went up since `before`. Armor and Speed given by
// an effect that is still there are that effect's doing.
const raised = (tile, before, byEffect) => {
  if (!tile || !tile.hero || tile._dead) return [];
  const was = TILES(before).find((t) => t && t.hero && t.player === tile.player && t.hero.id === tile.hero.id && t.hero._instanceId === tile.hero._instanceId);
  if (!was) return [];
  const a = numbersOf(was), b = numbersOf(tile);
  return Object.keys(b).filter((s) => b[s] > a[s] && !(byEffect && (s === 'armor' || s === 'speed')));
};

// What a spell left: the effects it placed on its targets and its caster since
// `before`, and the numbers it raised. One it placed on itself gets a line of its own.
const markPlaced = (traces, id, before, after) => {
  const move = traces.find((t) => t.id === id);
  if (!move || move.mini || !move.lines.length || !before || !after) return traces;
  const from = move.lines[0].from;
  const caster = tileAt(before, from);
  if (!caster || !caster.hero) return traces;
  const had = new Set(TILES(before).flatMap(effectsOn).map((e) => e.fx));
  const his = (e) => !e.appliedByHeroId || (e.appliedByHeroId === caster.hero.id && String(e.appliedByBoardName || from).slice(0, 2) === from.slice(0, 2));
  const placedOn = (token) => effectsOn(tileAt(after, token)).filter((e) => !had.has(e.fx) && his(e)).map(mark);
  const raisedOn = (token, fx) => raised(tileAt(after, token), before, fx.some((m) => !m.bad));
  let lines = move.lines.map((l) => {
    if (l.miss) return l;
    const fx = placedOn(l.to);
    return withFx(l.kind === 'ally' ? withStats(l, raisedOn(l.to, [...(l.fx || []), ...fx])) : l, fx);
  });
  if (!lines.some((l) => l.to === from)) {
    const own = placedOn(from), stats = raisedOn(from, own);
    if (own.length || stats.length) lines = [...lines, { from, to: from, kind: own.length && !stats.length && own.every((m) => m.bad) ? 'enemy' : 'ally', fx: own, stats }];
  }
  return lines.length === move.lines.length && lines.every((l, i) => l === move.lines[i]) ? traces : traces.map((t) => (t === move ? { ...t, lines } : t));
};

// An effect going off on the hero who owns it: the line is that effect.
const markOwn = (lines, step, before) => lines.map((l) => (l.from !== l.to || step.type !== 'effectPulse' ? l
  : withFx(l, effectsOn(tileAt(before, l.to)).filter((e) => e.name === step.effectName).map(mark))));

// A move is settled once its spell is applied; an effect's hit, once the next thing happens.
const settlesTrace = (openType, step) => step.type === 'castApplied' || step.type === 'cast' || (openType === 'effectPulse' && step.type === 'effectPulse');

// The list after a step, and the move still landing: { id, type, before }.
// `landing` is the one from the step before; `before`, the board it left.
export function drawStep(list, landing, { step, lines, id, before }) {
  let open = landing;
  let next = list;
  let killed = [];
  if (lines.length) {
    const added = addTrace(list, id, markOwn(lines, step, before), isMini(step));
    next = markKills(added.list, added.id, before, step.state);
    if (step.type !== 'energyIncrement' || !landing) open = { id: added.id, type: step.type, before };
    // A death counts once, for the newer of two hits.
    if (next !== added.list) killed = next.find((t) => t.id === added.id).lines.filter((l) => l.killed).map((l) => l.to);
    if (step.type === 'cast') next = markPlaced(next, added.id, before, step.state);
  }
  if (landing && landing.type === 'cast' && step.type === 'effectPulse' && step.effectName === 'Spell' && step.action === 'damage') next = markHurt(next, landing.id, step);
  // An effect's kill can first show on the next spell's step.
  if (landing && (step.type !== 'cast' || landing.type === 'effectPulse')) next = markKills(next, landing.id, landing.before, step.state, killed);
  if (landing && landing.type === 'cast' && step.type !== 'cast') next = markPlaced(next, landing.id, landing.before, step.state);
  if (open === landing && landing && settlesTrace(landing.type, step)) open = null;
  return { list: next, open };
}

// The heroes a spell dealt damage to, as each hit is counted.
const markHurt = (traces, id, step) => {
  const to = tokenOf(step.target);
  return traces.map((t) => (t.id === id ? { ...t, lines: t.lines.map((l) => (l.to === to && !l.hurt ? { ...l, hurt: true } : l)) } : t));
};

// Each hero has nine spots for icons, filled in the order things hit it: what
// each spell was, then a skull if it fell. Returns { `${move} ${hero}`: { icon,
// skull } }, each a spot from 0. A spell that only placed effects takes none:
// its borders show it. The tenth starts over at the first spot, on top
// of the icon there.
export const iconSpots = (traces) => {
  const count = {}, spots = {};
  const take = (to) => { const n = count[to] || 0; count[to] = n + 1; return n; };
  traces.forEach((t) => t.lines.forEach((l) => {
    const at = {};
    if (showsIcon(t, l)) at.icon = take(l.to);
    if (l.killed) at.skull = take(l.to);
    spots[`${t.id} ${l.to}`] = at;
  }));
  return spots;
};
export const showsIcon = (move, l) => !move.mini && l.kind === 'enemy' && !!l.mark && !l.miss && (!l.dodged || !!l.hurt)
  && (['arrow', 'lance', 'scythe'].includes(l.mark) || !!l.hurt || !!l.killed || !(l.fx || []).length);

const SIDES = ['p1', 'p1Reserve', 'p2', 'p2Reserve', 'p3', 'p3Reserve'];
const heroSpots = (boards) => {
  const at = {}, spots = {};
  SIDES.forEach((side) => (boards[side] || []).forEach((tile, i) => {
    if (!tile || !tile.hero) return;
    const name = `${side.slice(0, 2)}:${tile.hero.name}`;
    const token = tokenOf({ boardName: side, index: i });
    at[token] = name;
    (spots[name] = spots[name] || []).push(token);
  }));
  return { at, spots };
};
export const boardsOf = (state) => (state ? Object.fromEntries(SIDES.map((s) => [s, state[/Reserve$/.test(s) ? s : `${s}Main`]])) : null);

// Heroes moving after the round take their lines with them, so a line never
// points at somebody else. Returns { tile at the end of the round: tile now }.
export function followHeroes(endBoards, boards) {
  if (!endBoards) return {};
  const then = heroSpots(endBoards), now = heroSpots(boards);
  const moved = {};
  Object.entries(then.at).forEach(([token, name]) => {
    const was = then.spots[name], is = now.spots[name];
    if (was.length === 1 && is && is.length === 1 && is[0] !== token) moved[token] = is[0];
  });
  return moved;
}
