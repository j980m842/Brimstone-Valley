// From COUNTER_LEVEL up, the enemy drafts a team to beat yours. It sees your
// board as it stands, augments and all, and tries teams on it with the real
// battle engine: first some ready-made ones, then changes to the best of them
// (another hero, or the same heroes standing elsewhere).
import { executeRound } from '../battleEngine.js';

export const COUNTER_LEVEL = 15;
// Teams it tries before it settles: more the higher you climb.
export const counterTries = (level) => Math.min(220, 40 + 12 * (level - COUNTER_LEVEL));
const READY_MADE = 10;
const TEST_ROUNDS = 3;
const TIME_LIMIT_MS = 6000; // a slow phone settles for the best so far

const copy = (x) => JSON.parse(JSON.stringify(x));
const pick = (list) => list[Math.floor(Math.random() * list.length)];

function standing(board) {
  let v = 0;
  for (const t of board) {
    if (!t || !t.hero || t._dead) continue;
    const health = Number(t.currentHealth ?? t.hero.health);
    if (health > 0) v += 5 + Math.min(health, 15);
  }
  return v;
}

// How well the enemy (player 2) does over the first rounds, nobody moving.
async function tryOut(player, enemy) {
  let boards = { p1Main: copy(player.main), p1Reserve: copy(player.reserve), p2Main: copy(enemy.p2Main), p2Reserve: copy(enemy.p2Reserve) };
  const before = standing(boards.p1Main) + standing(boards.p1Reserve);
  const own = standing(boards.p2Main) + standing(boards.p2Reserve);
  let last = null;
  for (let n = 1; n <= TEST_ROUNDS; n++) {
    const r = await executeRound({
      p1Board: boards.p1Main, p2Board: boards.p2Main, p1Reserve: boards.p1Reserve, p2Reserve: boards.p2Reserve,
      addLog: null, priorityPlayer: n % 2 ? 'player1' : 'player2', roundNumber: n, lastCastActionBySide: last, gameMode: 'classic',
    }, {
      castDelayMs: 0, postEffectDelayMs: 0, reactionDelayMs: 0, postCastDelayMs: 0, speedMultiplier: 1, onStep: null, quiet: true, realtimeDelays: false,
    });
    boards = { p1Main: r.p1Board, p2Main: r.p2Board, p1Reserve: r.p1Reserve, p2Reserve: r.p2Reserve };
    last = r.lastCastActionBySide || last;
    if (!standing(boards.p1Main) || !standing(boards.p2Main)) break;
  }
  // The share of each team still standing.
  return (standing(boards.p2Main) + standing(boards.p2Reserve)) / Math.max(1, own)
    - (standing(boards.p1Main) + standing(boards.p1Reserve)) / Math.max(1, before);
}

// One change to a team ({ heroes: [{ heroId, slot }] }).
function change(team, heroIds) {
  const heroes = team.heroes.map((h) => ({ ...h }));
  const h = pick(heroes);
  if (Math.random() < 0.65) {
    h.heroId = pick(heroIds.filter((id) => !heroes.some((o) => o.heroId === id)));
  } else {
    const slot = Math.floor(Math.random() * 11);
    const there = heroes.find((o) => o.slot === slot);
    // Five on the board and two in reserve: a hero only trades with a reserve.
    if (!there && (slot > 8 || h.slot > 8)) return change(team, heroIds);
    if (there) there.slot = h.slot;
    h.slot = slot;
  }
  return { heroes };
}

/**
 * @param player   { main, reserve }: your boards, ready for battle
 * @param teams    ready-made teams to start from
 * @param heroIds  heroes it may pick
 * @param toBoards (team) => { p2Main, p2Reserve }
 */
export async function counterDraft({ level, player, teams, heroIds, toBoards, tries = counterTries(level), timeLimitMs = TIME_LIMIT_MS }) {
  const began = Date.now();
  let rested = began;
  const judge = async (team) => {
    if (typeof window !== 'undefined' && Date.now() - rested > 16) {
      await new Promise((resolve) => setTimeout(resolve, 0));
      rested = Date.now();
    }
    return { team, v: await tryOut(player, toBoards(team)) };
  };
  let best = null;
  const first = [...teams].sort(() => Math.random() - 0.5).slice(0, Math.min(READY_MADE, tries));
  for (let n = 0; n < tries; n++) {
    if (best && Date.now() - began > timeLimitMs) break;
    const next = await judge(n < first.length ? first[n] : change(best.team, heroIds));
    if (!best || next.v > best.v) best = next;
  }
  return best && best.team;
}
