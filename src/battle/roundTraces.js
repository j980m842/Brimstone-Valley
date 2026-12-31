// The lines a round leaves on the board: one entry per move (a spell going
// off, or an effect one hero owns acting on another), with a line from the
// caster to every hero it reached. Red = done to the enemy, green = to allies.
// A line whose spell placed effects ends at those effects instead: `fx` lists
// them ({ id, bad }).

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

export function traceLines(step, moves = []) {
  if (!step) return [];
  let from = null;
  let targets = [];
  if (step.type === 'cast') {
    from = tokenOf(step.caster);
    targets = [
      ...(step.primaryTargets || []),
      ...(step.results || []).map((r) => r && r.target),
      ...(step.secondaryTargets || []),
    ].map((t) => afterMoves(tokenOf(t), moves));
  } else if (step.type === 'effectPulse') {
    // An effect going off: from the hero it belongs to, or the one who cast it.
    from = step.ownerBoardName ? tokenOf({ boardName: step.ownerBoardName, index: step.ownerIndex }) : tokenOf(step.by || step.source);
    targets = [tokenOf(step.target)];
  }
  if (!from) return [];
  // An effect it is about to place on itself: its line waits for the effect.
  const places = (to) => to === from && (step.results || []).some((r) => r && (r.effectsApplied || []).length && afterMoves(tokenOf(r.target), moves) === to);
  return [...new Set(targets.filter(Boolean))].map((to) => ({ from, to, kind: to.slice(0, 2) === from.slice(0, 2) ? 'ally' : 'enemy', ...(places(to) ? { fx: [] } : {}) }));
}

// Adds a move. Effects going off are `mini`: drawn thin, and once per pair of
// heroes since the last spell, however many times they hit (four Burns are one
// line). Returns the new list and the id of the move the lines belong to.
export const addTrace = (traces, id, lines, mini = false) => {
  if (mini) {
    const [l] = lines;
    for (let i = traces.length - 1; i >= 0; i--) {
      if (traces[i].lines.some((x) => x.from === l.from && x.to === l.to)) return { list: traces, id: traces[i].id };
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
  const died = (l) => !l.killed && !taken.includes(l.to) && standing(before, l.to) === true && standing(after, l.to) === false;
  if (!move.lines.some(died)) return traces;
  return traces.map((t) => (t === move ? { ...t, lines: t.lines.map((l) => (died(l) ? { ...l, killed: true } : l)) } : t));
};

const effectsOn = (tile) => ((tile && tile.hero && tile.effects) || []).filter((e) => e && e.fx && !e._hidden);
const mark = (e) => ({ id: e.fx, bad: e.kind === 'debuff' });
const withFx = (line, more) => {
  const fresh = more.filter((m) => !(line.fx || []).some((x) => x.id === m.id));
  return fresh.length ? { ...line, fx: [...(line.fx || []), ...fresh] } : line;
};

// The effects a spell placed: on its targets and its caster since `before`, by
// that caster. One it placed on itself gets a line of its own.
const markPlaced = (traces, id, before, after) => {
  const move = traces.find((t) => t.id === id);
  if (!move || move.mini || !move.lines.length || !before || !after) return traces;
  const from = move.lines[0].from;
  const caster = tileAt(before, from);
  if (!caster || !caster.hero) return traces;
  const had = new Set(['p1', 'p2', 'p3'].flatMap((p) => [...(before[`${p}Main`] || []), ...(before[`${p}Reserve`] || [])]).flatMap(effectsOn).map((e) => e.fx));
  const his = (e) => !e.appliedByHeroId || (e.appliedByHeroId === caster.hero.id && String(e.appliedByBoardName || from).slice(0, 2) === from.slice(0, 2));
  const placedOn = (token) => effectsOn(tileAt(after, token)).filter((e) => !had.has(e.fx) && his(e)).map(mark);
  let lines = move.lines.map((l) => withFx(l, placedOn(l.to)));
  if (!lines.some((l) => l.to === from)) {
    const own = placedOn(from);
    if (own.length) lines = [...lines, { from, to: from, kind: own.every((m) => m.bad) ? 'enemy' : 'ally', fx: own }];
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
    const added = addTrace(list, id, markOwn(lines, step, before), step.type === 'effectPulse');
    next = markKills(added.list, added.id, before, step.state);
    open = { id: added.id, type: step.type, before };
    // A death counts once, for the newer of two hits.
    if (next !== added.list) killed = next.find((t) => t.id === added.id).lines.filter((l) => l.killed).map((l) => l.to);
    if (step.type === 'cast') next = markPlaced(next, added.id, before, step.state);
  }
  // An effect's kill can first show on the next spell's step.
  if (landing && (step.type !== 'cast' || landing.type === 'effectPulse')) next = markKills(next, landing.id, landing.before, step.state, killed);
  if (landing && landing.type === 'cast' && step.type !== 'cast') next = markPlaced(next, landing.id, landing.before, step.state);
  if (open === landing && landing && settlesTrace(landing.type, step)) open = null;
  return { list: next, open };
}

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
