// Labels Trial by Fire draws on the real board (see GuidePanel `marks`).
// Board index i: lane = floor(i / 3). Player 1's Front row is i % 3 === 2,
// player 2's is i % 3 === 0. Book order is the engine's own (battleEngine.js).

const BOOK = { p1: [2, 5, 8, 1, 4, 7, 0, 3, 6], p2: [6, 3, 0, 7, 4, 1, 8, 5, 2] };
const ROW_NAMES = ['Front', 'Middle', 'Back'];

const rowOf = (side, i) => (side === 'p2' ? i % 3 : 2 - (i % 3));
const laneOf = (i) => Math.floor(i / 3);
const sideKey = (s) => (s === 'player2' || s === 'p2' ? 'p2' : 'p1');

export function rowMarks(side) {
  const sk = sideKey(side);
  const out = [];
  for (let i = 0; i < 9; i++) {
    const row = rowOf(sk, i);
    out.push({ token: `${sk}:${i}`, tint: `row${row}`, text: laneOf(i) === 1 ? ROW_NAMES[row] : '', size: 'word' });
  }
  return out;
}

export function laneMarks() {
  const out = [];
  ['p1', 'p2'].forEach((sk) => {
    for (let i = 0; i < 9; i++) {
      out.push({ token: `${sk}:${i}`, tint: `lane${laneOf(i)}`, text: rowOf(sk, i) === 0 ? `Column ${laneOf(i) + 1}` : '', size: 'word' });
    }
  });
  return out;
}

export function bookMarks(side) {
  const sk = sideKey(side);
  return BOOK[sk].map((idx, n) => ({ token: `${sk}:${idx}`, text: String(n + 1), tint: 'book' }));
}

// "+Speed" on each living hero in the Combat area.
export function speedMarks(side, board) {
  const sk = sideKey(side);
  return (board || []).map((t, i) => {
    if (!t || !t.hero || t._dead || Number(t.currentHealth) <= 0) return null;
    const sp = Number(t.currentSpeed ?? t.hero.speed ?? 0);
    return { token: `${sk}:${i}`, text: `+${sp}`, tint: 'energy' };
  }).filter(Boolean);
}

export function marksFor(kind, { side = 'p1', board = null } = {}) {
  if (kind === 'rows') return rowMarks(side);
  if (kind === 'lanes') return laneMarks();
  if (kind === 'book') return bookMarks(side);
  // An arrow reads your board 1 to 9, then theirs (each from its own
  // player's seat), numbering the tiles as it goes; then it all fades.
  if (kind === 'bookPath') {
    const mine = sideKey(side); const theirs = mine === 'p1' ? 'p2' : 'p1';
    return [...bookMarks(mine).map((m, n) => ({ ...m, seq: n, group: 0 })), ...bookMarks(theirs).map((m, n) => ({ ...m, seq: n, group: 1 }))];
  }
  // Both boards, each numbered from its own player's seat (stays on).
  if (kind === 'bookBoth') return [...bookMarks('p1'), ...bookMarks('p2')];
  if (kind === 'speed') return speedMarks(side, board);
  return null;
}
