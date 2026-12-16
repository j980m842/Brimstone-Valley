// Per-game stats for achievements, counted from the boards after each battle
// step. Used by processMove (shared/gameLogic.js), so every mode that runs
// rounds through it (vs computer, Tower, Relic Hunt, duels, live online)
// gets the same numbers, saved with the game state between rounds.
//
// Damage is health actually removed: a hit only counts down to 0, so 200
// damage to a hero with 5 Health counts as 5.
//
// A cast's "cascade" is everything its cast caused: the hits, deaths and
// reactions in the steps after it, plus later ticks of effects it applied
// (they carry the cast's castUid, see battleEngine.js).

const SIDES = ['player1', 'player2', 'player3'];
const BOARDS = {
  p1Main: 'player1', p1Reserve: 'player1',
  p2Main: 'player2', p2Reserve: 'player2',
  p3Main: 'player3', p3Reserve: 'player3',
};
const boardSide = (boardName) => (String(boardName || '').startsWith('p1') ? 'player1' : String(boardName || '').startsWith('p2') ? 'player2' : String(boardName || '').startsWith('p3') ? 'player3' : null);
// Casts kept for later effect ticks; the smallest are dropped past this.
const MAX_TRACKED_CASTS = 80;

const randomId = () => {
  try {
    if (globalThis.crypto && globalThis.crypto.randomUUID) return globalThis.crypto.randomUUID().replace(/-/g, '').slice(0, 16);
  } catch (e) { /* fall through */ }
  return `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`;
};

const emptySide = () => ({ damage: 0, slain: 0, bestCast: null, lost: 0, tieFlips: 0 });

export function createGameStats() {
  return { v: 1, gameId: randomId(), sides: {}, casts: {} };
}

const isAlive = (t) => !!(t && t.hero && !t._dead && !(typeof t.currentHealth === 'number' && t.currentHealth <= 0));
const heroKey = (t, board, i) => (t && t.hero && t.hero._instanceId) || `${board}:${i}`;

// { key: { side, hp, alive, name } } for every hero on the given boards.
function snapshot(boards) {
  const out = {};
  for (const [board, side] of Object.entries(BOARDS)) {
    const arr = boards[board];
    if (!Array.isArray(arr)) continue;
    arr.forEach((t, i) => {
      if (!t || !t.hero) return;
      const hp = typeof t.currentHealth === 'number' ? t.currentHealth : Number(t.hero.health || 0);
      out[heroKey(t, board, i)] = { side, hp: Math.max(0, hp), alive: isAlive(t), name: t.hero.name };
    });
  }
  return out;
}

// Starts counting one round. `boards` is the state before the round:
// { p1Main, p2Main, p3Main?, p1Reserve, ... }.
export function createRoundTracker(stats, boards, { twoPlayer = true } = {}) {
  let prev = snapshot(boards);
  let ctx = null; // { uid, side } the cast (or effect tick) being credited
  stats.rounds = (stats.rounds || 0) + 1;
  // Sides handed priority this round by losing a tie (the other side used it).
  const handedPriority = new Set();
  const sideStats = (side) => {
    if (!stats.sides[side]) stats.sides[side] = emptySide();
    return stats.sides[side];
  };
  const other = (side) => (side === 'player1' ? 'player2' : 'player1');

  const creditCast = (uid, amount) => {
    const c = stats.casts[uid];
    if (!c || amount <= 0) return;
    c.amount += amount;
    const s = sideStats(c.side);
    if (!s.bestCast || c.amount > s.bestCast.amount) {
      s.bestCast = { amount: c.amount, spellId: c.spellId, hero: c.hero };
    }
  };

  const observe = (action, boards) => {
    const type = action && action.type;
    // A cast's own hits land before its step, so it takes credit first.
    if (type === 'cast' && action.caster && action.castUid) {
      const side = boardSide(action.caster.boardName);
      const arr = boards[String(action.caster.boardName).replace('Board', 'Main')];
      const tile = Array.isArray(arr) ? arr[action.caster.index] : null;
      if (side) {
        stats.casts[action.castUid] = { side, amount: 0, spellId: action.copiedSpellId || action.spellId || null, hero: tile && tile.hero ? tile.hero.name : null };
        ctx = { uid: action.castUid, side };
      }
    }

    const now = snapshot(boards);
    for (const [key, after] of Object.entries(now)) {
      const before = prev[key];
      if (!before) continue;
      const lost = before.hp - after.hp;
      const died = before.alive && !after.alive;
      if (lost <= 0 && !died) continue;
      // Who did it: the cast being credited, if the hurt hero is its enemy;
      // otherwise (1 vs 1) the other side.
      let by = null;
      if (ctx && ctx.side !== after.side) by = ctx.side;
      else if (twoPlayer) by = other(after.side);
      if (!by) continue;
      const s = sideStats(by);
      if (lost > 0) {
        s.damage += lost;
        if (ctx && ctx.side === by) creditCast(ctx.uid, lost);
      }
      if (died) {
        s.slain += 1;
        sideStats(after.side).lost = (sideStats(after.side).lost || 0) + 1;
      }
    }
    prev = now;

    // Priority from ties: counted for a side that was handed priority by a
    // tie this round and still holds it when the round ends (so it moves first).
    try {
      const order = type === 'cast' && action.why && action.why.order;
      if (order && order.usedPriority && order.priorityAfter) handedPriority.add(order.priorityAfter);
      if ((type === 'roundComplete' || type === 'gameEnd') && handedPriority.size) {
        const end = action.state && action.state.priorityPlayer;
        if (end && handedPriority.has(end)) sideStats(end).tieFlips = (sideStats(end).tieFlips || 0) + 1;
        handedPriority.clear();
      }
    } catch (e) { /* ignore */ }

    // Who the following steps are credited to.
    if (type === 'effectPulse') {
      // A tick shows before its damage lands, so it applies to the next step.
      if (action.castUid && stats.casts[action.castUid]) ctx = { uid: action.castUid, side: stats.casts[action.castUid].side };
    } else if (type !== 'cast' && type && /^(preCast|energyIncrement|energyApplied|roundComplete|gameEnd|pulsesApplied|onRoundStartTriggered)$/.test(type)) {
      ctx = null;
    }
  };

  const finish = () => {
    // Keep the casts that might still be credited later (by effect ticks),
    // dropping the smallest when there are too many.
    const entries = Object.entries(stats.casts);
    if (entries.length > MAX_TRACKED_CASTS) {
      entries.sort((a, b) => b[1].amount - a[1].amount);
      stats.casts = Object.fromEntries(entries.slice(0, MAX_TRACKED_CASTS));
    }
  };

  return { observe, finish };
}

const teamOf = (state, side) => {
  const pre = side === 'player1' ? 'p1' : side === 'player2' ? 'p2' : 'p3';
  return [...(state[`${pre}Main`] || []), ...(state[`${pre}Reserve`] || [])].filter((t) => t && t.hero);
};

// Health and heroes left standing (main board and reserve).
export function standing(state, side) {
  const alive = teamOf(state, side).filter(isAlive);
  return { heroes: alive.length, health: alive.reduce((n, t) => n + Math.max(0, Number(t.currentHealth || 0)), 0) };
}

// Score: a win is 100 + your health left + 3 per hero standing; a loss is
// 100 minus the same count for the winner.
export function scoreFor(state, side, winner) {
  if (!winner || !SIDES.includes(winner)) return null;
  const w = standing(state, winner);
  const points = w.health + 3 * w.heroes;
  // Scores never go below 0.
  return side === winner
    ? { score: 100 + points, won: true, health: w.health, heroes: w.heroes }
    : { score: Math.max(0, 100 - points), won: false, health: w.health, heroes: w.heroes };
}

// What one side takes from a finished game, for achievements.
export function gameSummary(state, stats, side, winner) {
  const s = (stats && stats.sides && stats.sides[side]) || emptySide();
  const score = scoreFor(state, side, winner);
  return {
    gameId: stats && stats.gameId ? `${stats.gameId}:${side}` : null,
    won: winner === side,
    score: score ? score.score : null,
    scoreParts: score,
    damage: s.damage,
    slain: s.slain,
    bestCast: s.bestCast,
    rounds: (stats && stats.rounds) || 0,
    lost: s.lost || 0,
    tieFlips: s.tieFlips || 0,
    mapId: (stats && stats.mapId) || null,
    marketCost: stats && stats.marketCost && stats.marketCost[side] != null ? stats.marketCost[side] : null,
    heroes: (stats && stats.teams && Array.isArray(stats.teams[side]) && stats.teams[side].length)
      ? stats.teams[side].slice(0, 12)
      : teamOf(state, side).map((t) => t.hero.name).filter(Boolean),
  };
}
