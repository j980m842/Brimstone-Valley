// The lines a round leaves on the board: one entry per move (a spell going
// off, or an effect one hero owns acting on another), with a line from the
// caster to every hero it reached. Red = done to the enemy, green = to allies.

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
  return [...new Set(targets.filter(Boolean))].map((to) => ({ from, to, kind: to.slice(0, 2) === from.slice(0, 2) ? 'ally' : 'enemy' }));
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

const standing = (state, token) => {
  if (!state || !token) return null;
  const parts = token.split(':');
  const tile = (state[`${parts[0]}${parts.length > 2 ? 'Reserve' : 'Main'}`] || [])[Number(parts[parts.length - 1])];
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

// A move is settled once its spell is applied; an effect's hit, once the next thing happens.
const settlesTrace = (openType, step) => step.type === 'castApplied' || step.type === 'cast' || (openType === 'effectPulse' && step.type === 'effectPulse');

// The list after a step, and the move still landing: { id, type, before }.
// `landing` is the one from the step before; `before`, the board it left.
export function drawStep(list, landing, { step, lines, id, before }) {
  let open = landing;
  let next = list;
  let killed = [];
  if (lines.length) {
    const added = addTrace(list, id, lines, step.type === 'effectPulse');
    next = markKills(added.list, added.id, before, step.state);
    open = { id: added.id, type: step.type, before };
    // A death counts once, for the newer of two hits.
    if (next !== added.list) killed = next.find((t) => t.id === added.id).lines.filter((l) => l.killed).map((l) => l.to);
  }
  // An effect's kill can first show on the next spell's step.
  if (landing && (step.type !== 'cast' || landing.type === 'effectPulse')) next = markKills(next, landing.id, landing.before, step.state, killed);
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
