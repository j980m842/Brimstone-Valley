// The board drafter: instead of judging a pick by numbers alone, it puts every
// available hero in every open spot and plays the first two rounds with the
// real battle engine, to see what the pick would actually do on this board.
//
// 1. Every hero in every open spot: two rounds, nobody moving, both ways the
//    first priority could go.
// 2. The best 8 again: against the other side's best reply, and in the way the
//    rest of the draft would likely go.
//
// How good a board is after those rounds is learned from who won about 12,000
// complete games (boardDrafterWeights.js). Its bans, and its pick when the
// other side has no heroes yet, look ahead through the rest of the draft with
// the team scoring below, without playing rounds.
//
// The Throne and Mercenary Market have their own scoring, each learned from
// about 14,500 complete games there. On The Throne it also watches both Queens,
// since losing yours loses the game. On the Market each side places its own
// hired team, so replies come from the other side's team.
import { executeRound } from '../battleEngine.js';
import { HEROES } from '../heroes.js';
import { EFFECTS } from '../effects.js';
import { processMove, makeEmptyMain, makeReserve, indexToRow, deepClone, recomputeModifiers, keepMapEffect } from '../../shared/gameLogic.js';
import { draftActions, teamSize, omensForRound, OMEN_EFFECTS } from '../../shared/maps.js';
import { applyMapToNewGame } from '../../shared/mapSetup.js';
import { FULL_MAP_JUDGES } from './draftMapJudgesFull.js';
import { MAP_JUDGES } from './draftMapJudges.js';
import { BOARD_DRAFTER_WEIGHTS as W } from './boardDrafterWeights.js';

export const BOARD_DRAFT_MAPS = Object.keys(W.strength);
const judgeFor = (mapId) => FULL_MAP_JUDGES[mapId] || MAP_JUDGES[mapId];
const scoringFor = (mapId) => W.scoring[W.scoringFor[mapId]];
const RESERVE = 3;
const FINALISTS = 8;
const REPLIES = 14;

const inBrowser = typeof window !== 'undefined';
const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());
const other = (side) => (side === 'p1' ? 'p2' : 'p1');
const heroByName = new Map(HEROES.map((h) => [h.name, h]));
const effectKind = new Map(Object.values(EFFECTS).filter((e) => e && e.name).map((e) => [e.name, e.kind]));

// Keeps the page responsive while it thinks, and says when time is up.
function makeClock(limitMs) {
  const start = now();
  let rested = start;
  return {
    past: (share) => now() - start > limitMs * share,
    async rest() {
      if (!inBrowser || now() - rested < 16) return;
      await new Promise((resolve) => setTimeout(resolve, 0));
      rested = now();
    },
  };
}

// ---- playing the opening rounds ----

// A hero as it stands on a tile when the battle starts (kept, since the same
// hero and tile come up many times in one draft).
const startingTiles = new Map();
const newDraft = () => ({
  phase: 'draft', step: 0, roundNumber: 0, mapId: 'grand', availableHeroes: [], bans: [], priorityPlayer: 'player1', gameMode: 'classic',
  p1Main: makeEmptyMain('player1'), p1Reserve: makeReserve('player1'), p2Main: makeEmptyMain('player2'), p2Reserve: makeReserve('player2'),
});
async function startingTile(name, side, spot) {
  const key = `${spot.queen ? 'throne ' : ''}${name}|${side}|${spot.type}|${spot.index}`;
  if (spot.queen && !startingTiles.has(key)) {
    // The Throne's own Queen, as the map sets her up.
    const s = await processMove(applyMapToNewGame(newDraft(), 'queen'), { type: 'startBattle' });
    startingTiles.set(key, JSON.stringify(s[`${side}Main`][spot.index]));
  }
  if (!startingTiles.has(key)) {
    const hero = deepClone(heroByName.get(name));
    if (hero.fixedPositional) hero._startingRow = spot.type === 'reserve' ? 'reserve' : ['front', 'middle', 'back'][spot.row];
    let s = newDraft();
    s = await processMove(s, { type: 'draftHero', hero, player: side === 'p1' ? 'player1' : 'player2', tileIndex: spot.index, tileType: spot.type });
    s = await processMove(s, { type: 'startBattle' });
    startingTiles.set(key, JSON.stringify(s[`${side}${spot.type === 'reserve' ? 'Reserve' : 'Main'}`][spot.index]));
  }
  return JSON.parse(startingTiles.get(key));
}

const isAlive = (t) => !!(t && t.hero && !t._dead && !(typeof t.currentHealth === 'number' && t.currentHealth <= 0));

function applyOmens(boards, roundNumber) {
  const omens = omensForRound(roundNumber);
  for (const key of ['p1Main', 'p2Main', 'p1Reserve', 'p2Reserve']) {
    for (const tile of boards[key]) {
      if (tile && tile.hero && tile.hero._mapEffect) delete tile.hero._mapEffect;
      if (tile && Array.isArray(tile.effects) && tile.effects.some((e) => e && e._mapEffect)) {
        tile.effects = tile.effects.filter((e) => !(e && e._mapEffect));
        try { recomputeModifiers(tile); } catch (e) { /* ignore */ }
      }
    }
  }
  for (const [player, key] of [['player1', 'p1Main'], ['player2', 'p2Main']]) {
    for (const kind of ['blessing', 'curse']) {
      const tile = boards[key][omens[player][kind]];
      if (!isAlive(tile)) continue;
      tile.effects = (tile.effects || []).filter((e) => !(e && e._mapEffect));
      tile.hero._mapEffect = { ...OMEN_EFFECTS[kind] };
      keepMapEffect(tile);
    }
  }
}

// The Throne: this side's Queen, while she stands.
const queenOf = (boards, side) => boards[`${side}Main`].find((t) => isAlive(t) && t.hero._queen) || null;

// Plays rounds 1 and 2 and returns the boards after each.
async function playOpening(teams, first, mapId) {
  let boards = { p1Main: makeEmptyMain('player1'), p1Reserve: makeReserve('player1'), p2Main: makeEmptyMain('player2'), p2Reserve: makeReserve('player2') };
  for (const side of ['p1', 'p2']) {
    for (const h of teams[side]) boards[`${side}${h.type === 'reserve' ? 'Reserve' : 'Main'}`][h.index] = await startingTile(h.name, side, h);
  }
  let priority = first;
  let last = null;
  const scoring = scoringFor(mapId).afterRound;
  const after = [];
  for (let n = 1; n <= 2; n++) {
    // A Queen fell last round: the game is over, and the board stays as it is.
    const over = mapId === 'queen' && n > 1 && !(queenOf(boards, 'p1') && queenOf(boards, 'p2'));
    if (!over) {
      if (mapId === 'omens') applyOmens(boards, n);
      const r = await executeRound({
        p1Board: boards.p1Main, p2Board: boards.p2Main, p1Reserve: boards.p1Reserve, p2Reserve: boards.p2Reserve,
        addLog: null, priorityPlayer: priority, roundNumber: n, lastCastActionBySide: last, gameMode: 'classic',
      }, {
        castDelayMs: 0, postEffectDelayMs: 0, reactionDelayMs: 0, postCastDelayMs: 0, speedMultiplier: 1, onStep: null, quiet: true, realtimeDelays: false,
      });
      boards = { p1Main: r.p1Board, p2Main: r.p2Board, p1Reserve: r.p1Reserve, p2Reserve: r.p2Reserve };
      last = r.lastCastActionBySide || last;
      priority = priority === 'player1' ? 'player2' : 'player1';
    }
    // Scored now: the next round may change these same tiles.
    after.push({ p1: sideScore(boards, 'p1', mapId, scoring[n - 1]), p2: sideScore(boards, 'p2', mapId, scoring[n - 1]) });
  }
  return after;
}

// What one side's board is worth after a round.
function sideScore(boards, side, mapId, w) {
  const strength = W.strength[mapId];
  let v = 0;
  const add = (t, row) => {
    if (!t || !t.hero || t._dead) return;
    const health = Math.max(0, t.currentHealth ?? t.hero.health);
    if (health <= 0) return;
    if (t.hero.isMinion || t._revivedExtra) { v += w.minion; return; }
    const known = strength[t.hero.name];
    v += (row < RESERVE ? w.alive : w.reserve)
      + w.health * Math.min(health, 15)
      + w.armor * Math.min(t.currentArmor ?? t.hero.armor, 8)
      + w.energy * Math.min(t.currentEnergy ?? t.hero.energy ?? 0, 6)
      + w.speed * Math.min(t.currentSpeed ?? t.hero.speed, 6)
      + w.power * (t.currentSpellPower ?? 0)
      + (known ? w.worth * known[row] : 0)
      + (health <= 4 ? w.hurt : 0);
    for (const e of t.effects || []) {
      const kind = e && effectKind.get(e.name);
      if (kind === 'buff') v += w.buff;
      else if (kind === 'debuff') v += w.debuff;
    }
  };
  boards[`${side}Main`].forEach((t, i) => add(t, indexToRow(i, side)));
  boards[`${side}Reserve`].forEach((t) => add(t, RESERVE));
  const queen = mapId === 'queen' ? queenOf(boards, side) : null;
  if (queen) v += w.queen + w.queenHealth * Math.min(queen.currentHealth ?? queen.hero.health, 15) + w.queenArmor * Math.min(queen.currentArmor ?? queen.hero.armor, 8);
  return v;
}

const startWorth = (team, start) => team.reduce((v, h) => v + (!h.queen && start[h.name] ? start[h.name][h.row] : 0), 0);

// How good these two teams look for `side` after two rounds.
async function look(teams, side, mapId, firsts, clock) {
  await clock.rest();
  let v = 0;
  for (const first of firsts) for (const r of await playOpening(teams, first, mapId)) v += r.p1 - r.p2;
  v = v / firsts.length + startWorth(teams.p1, scoringFor(mapId).start) - startWorth(teams.p2, scoringFor(mapId).start);
  return side === 'p1' ? v : -v;
}

// ---- thinking through the rest of the draft ----
// A quick team score: each hero's row, plus role-tag synergy and match-ups.

const makeTeam = () => ({ value: 0, tags: null, rowsLeft: [3, 3, 3], mainLeft: 0, reserveLeft: 0, size: 0 });
const cloneTeam = (t) => ({ ...t, tags: t.tags.slice(), rowsLeft: t.rowsLeft.slice() });

function put(team, mapId, name, row, sign = 1) {
  const known = W.strength[mapId][name];
  const info = judgeFor(mapId).heroes[name];
  if (known) team.value += sign * known[row];
  if (known && info) for (const [i, w] of info.tags) team.tags[i] += sign * w;
  if (row === RESERVE) team.reserveLeft -= sign;
  else { team.mainLeft -= sign; team.rowsLeft[row] -= sign; }
  team.size += sign;
}

function compare(a, b, mapId) {
  const { synergy, cross } = judgeFor(mapId);
  const n = a.tags.length;
  let own = 0;
  let against = 0;
  for (let i = 0; i < n; i++) {
    const x = a.tags[i], y = b.tags[i];
    if (!x && !y) continue;
    for (let j = 0; j < n; j++) {
      const c = cross[i][j];
      if (c) against += c * (x * b.tags[j] - y * a.tags[j]);
      if (j >= i && synergy[i][j]) own += synergy[i][j] * (x * a.tags[j] - y * b.tags[j]);
    }
  }
  return a.value - b.value + own * W.synergyWeight + against * W.crossWeight;
}

const openRows = (team) => {
  const rows = team.mainLeft > 0 ? [0, 1, 2].filter((r) => team.rowsLeft[r] > 0) : [];
  if (team.reserveLeft > 0) rows.push(RESERVE);
  return rows;
};

// The best score a pick could give `me` against `them`: { name, row, v }.
function bestPick(me, them, pool, mapId) {
  let best = null;
  const rows = openRows(me);
  for (const name of pool) {
    for (const row of rows) {
      put(me, mapId, name, row);
      const v = compare(me, them, mapId);
      put(me, mapId, name, row, -1);
      if (!best || v > best.v) best = { name, row, v };
    }
  }
  return best;
}

// Plays out the remaining bans and picks. Returns the finished teams and the picks made.
// pool: { p1, p2 }, the names each side can pick from (the same list, unless
// each side has its own hired team).
function finishDraft(teams, pool, actions, mapId) {
  const t = { p1: cloneTeam(teams.p1), p2: cloneTeam(teams.p2) };
  const p1Left = new Set(pool.p1);
  const left = { p1: p1Left, p2: pool.p2 === pool.p1 ? p1Left : new Set(pool.p2) };
  const picks = [];
  for (const action of actions) {
    const me = action.player === 'player1' ? 'p1' : 'p2';
    if (action.type === 'ban') {
      const wanted = bestPick(t[other(me)], t[me], left[other(me)], mapId);
      if (wanted) left[other(me)].delete(wanted.name);
      continue;
    }
    const p = bestPick(t[me], t[other(me)], left[me], mapId);
    if (!p) continue;
    put(t[me], mapId, p.name, p.row);
    left[me].delete(p.name);
    picks.push({ side: me, name: p.name, row: p.row });
  }
  return { teams: t, picks };
}

// The heroes drafted so far, by side: { name, type, index, row }.
function heroesFrom(state) {
  const read = (side, type) => (state[`${side}${type === 'main' ? 'Main' : 'Reserve'}`] || [])
    .map((t, index) => (t && t.hero ? { name: t.hero.name, type, index, row: type === 'main' ? indexToRow(index, side) : RESERVE, ...(t.hero._queen ? { queen: true } : {}) } : null))
    .filter(Boolean);
  return { p1: [...read('p1', 'main'), ...read('p1', 'reserve')], p2: [...read('p2', 'main'), ...read('p2', 'reserve')] };
}

function teamsFrom(heroes, mapId) {
  const size = teamSize(mapId);
  const out = {};
  for (const side of ['p1', 'p2']) {
    const team = makeTeam();
    team.tags = new Float64Array(judgeFor(mapId).tags.length);
    team.mainLeft = size.main - (size.preplaced || 0);
    team.reserveLeft = size.reserve;
    for (const h of heroes[side]) {
      // The Throne's Queen takes her tile but isn't a pick.
      if (h.queen) team.rowsLeft[h.row] -= 1;
      else put(team, mapId, h.name, h.row);
    }
    out[side] = team;
  }
  return out;
}

// The bans and picks still to come after this one.
function actionsAfter(heroes, mapId, type, noBans) {
  const all = draftActions(mapId, { noBans });
  const done = [...heroes.p1, ...heroes.p2].filter((h) => !h.queen).length;
  let seen = 0;
  for (let i = 0; i < all.length; i++) {
    if (all[i].type !== 'pick') continue;
    if (seen === done) return all.slice((type === 'ban' ? i - 1 : i) + 1);
    seen += 1;
  }
  return [];
}

// Open tiles this side may still draft to.
function openSpots(heroes, side, mapId) {
  const size = teamSize(mapId);
  const mine = heroes[side];
  const used = new Set(mine.map((h) => h.type + h.index));
  const spots = [];
  if (mine.filter((h) => h.type === 'main').length < size.main) {
    for (let index = 0; index < 9; index++) if (!used.has(`main${index}`)) spots.push({ type: 'main', index, row: indexToRow(index, side) });
  }
  if (mine.filter((h) => h.type === 'reserve').length < size.reserve) {
    for (let index = 0; index < 2; index++) if (!used.has(`reserve${index}`)) spots.push({ type: 'reserve', index, row: RESERVE });
  }
  return spots;
}

// What each side can still pick: `names` for this side, and for the other
// side the same list, or what's left of its own hired team on the Market.
function poolsFor(names, state, heroes, side) {
  const foe = other(side);
  const hired = state.marketTeams && state.marketTeams[foe === 'p1' ? 'player1' : 'player2'];
  if (!Array.isArray(hired)) return { p1: names, p2: names };
  const placed = new Set(heroes[foe].map((h) => h.name));
  return { [side]: names, [foe]: hired.filter(Boolean).map((h) => h.name).filter((n) => !placed.has(n)) };
}
const without = (pools, side, name) => {
  const mine = pools[side].filter((n) => n !== name);
  return pools.p1 === pools.p2 ? { p1: mine, p2: mine } : { ...pools, [side]: mine };
};

const withHero = (heroes, side, hero) => ({ ...heroes, [side]: [...heroes[side], hero] });

// The pick when there is no enemy board to look at: whose finished draft scores best.
function pickByFinishedDraft(pools, heroes, side, mapId, rest) {
  const names = pools[side];
  const teams = teamsFrom(heroes, mapId);
  const foe = other(side);
  const quick = [];
  for (const name of names) {
    for (const row of openRows(teams[side])) {
      put(teams[side], mapId, name, row);
      quick.push({ name, row, v: compare(teams[side], teams[foe], mapId) });
      put(teams[side], mapId, name, row, -1);
    }
  }
  quick.sort((a, b) => b.v - a.v);
  let best = null;
  for (const c of quick.slice(0, 14)) {
    const t = { ...teams, [side]: cloneTeam(teams[side]) };
    put(t[side], mapId, c.name, c.row);
    const end = finishDraft(t, without(pools, side, c.name), rest, mapId).teams;
    const v = compare(end[side], end[foe], mapId);
    if (!best || v > best.v) best = { name: c.name, row: c.row, v };
  }
  return best;
}

// The hero to ban, or null.
export function boardBan(names, state, side, mapId) {
  const heroes = heroesFrom(state);
  const teams = teamsFrom(heroes, mapId);
  const rest = actionsAfter(heroes, mapId, 'ban', !!state.noBans);
  const foe = other(side);
  const wanted = names.map((name) => ({ name, v: bestPick(teams[foe], teams[side], [name], mapId)?.v ?? -Infinity })).sort((a, b) => b.v - a.v);
  let best = null;
  for (const c of wanted.slice(0, 10)) {
    const end = finishDraft(teams, without({ p1: names, p2: names }, side, c.name), rest, mapId).teams;
    const v = compare(end[side], end[foe], mapId);
    if (!best || v > best.v) best = { name: c.name, v };
  }
  return best && best.name;
}

/**
 * The hero to pick and where: { name, row, type, index }, or null. With no
 * enemy hero to look at, only name and row (the caller picks the tile).
 *
 * bestAnswers: { suited, again, weight } looks harder for the other side's best
 * answer: `suited` more answers that fit these two teams, the `again` most
 * damaging ones on every tile of their row, counting `weight` times in the end.
 */
export async function boardPick(names, state, side, mapId, { timeLimitMs = 6000, bestAnswers = null } = {}) {
  const clock = makeClock(timeLimitMs);
  const foe = other(side);
  const heroes = heroesFrom(state);
  const rest = actionsAfter(heroes, mapId, 'pick', !!state.noBans);
  const pools = poolsFor(names, state, heroes, side);
  const byDraft = pickByFinishedDraft(pools, heroes, side, mapId, rest);
  if (!heroes[foe].some((h) => !h.queen)) return byDraft;
  const strength = W.strength[mapId];
  const worth = (name, row) => (strength[name] ? strength[name][row] : 0);
  const both = ['player1', 'player2'];

  // Every hero in every open spot. The generally strong ones go first, so if
  // time runs out (a slow phone) only the least promising are left unseen.
  // The two reserve tiles are the same, so one is enough.
  const spots = openSpots(heroes, side, mapId);
  const options = [];
  for (const name of names) {
    let reserveSeen = false;
    for (const spot of spots) {
      if (spot.type === 'reserve') { if (reserveSeen) continue; reserveSeen = true; }
      options.push({ name, ...spot });
    }
  }
  options.sort((a, b) => worth(b.name, b.row) - worth(a.name, a.row));
  const bestInRow = new Map();
  for (const hero of options) {
    if (bestInRow.size && clock.past(0.65)) break;
    const teams = withHero(heroes, side, hero);
    const seen = { ...hero, teams, v: await look(teams, side, mapId, both, clock) };
    const key = hero.name + hero.row;
    if (!bestInRow.has(key) || bestInRow.get(key).v < seen.v) bestInRow.set(key, seen);
  }
  const ranked = [...bestInRow.values()].sort((a, b) => b.v - a.v);
  const finalists = ranked.slice(0, FINALISTS);
  const alsoTry = byDraft && bestInRow.get(byDraft.name + byDraft.row);
  if (alsoTry && !finalists.includes(alsoTry)) finalists.push(alsoTry);

  const foePicksAgain = rest.some((a) => a.type === 'pick' && (a.player === 'player1' ? 'p1' : 'p2') === foe);
  let turn = 0; // spreads replies over the tiles of a row, and over who goes first
  let best = null;
  for (const c of finalists) {
    if (best && clock.past(1)) break;
    const pool = without(pools, side, c.name);
    // The other side's best answer to it.
    let reply = Infinity;
    const replies = [];
    let answered = null; // the most damaging one: { name, teams }
    if (foePicksAgain) {
      const theirs = openSpots(c.teams, foe, mapId).filter((s) => s.type === 'main');
      const rows = [...new Set(theirs.map((s) => s.row))];
      let answers = pool[foe].flatMap((name) => rows.map((row) => ({ name, row, w: worth(name, row) }))).sort((a, b) => b.w - a.w);
      if (bestAnswers) {
        // The generally strong answers, plus the ones that suit these two teams best.
        const t = teamsFrom(c.teams, mapId);
        const suits = answers.map((a) => {
          put(t[foe], mapId, a.name, a.row);
          const v = compare(t[foe], t[side], mapId);
          put(t[foe], mapId, a.name, a.row, -1);
          return { ...a, v };
        }).sort((a, b) => b.v - a.v);
        answers = [...new Map([...suits.slice(0, bestAnswers.suited), ...answers.slice(0, REPLIES)].map((a) => [a.name + a.row, a])).values()];
      } else answers = answers.slice(0, REPLIES);
      for (const a of answers) {
        const tiles = theirs.filter((s) => s.row === a.row);
        const spot = tiles[turn++ % tiles.length];
        const v = await look(withHero(c.teams, foe, { name: a.name, ...spot }), side, mapId, [turn % 2 ? 'player1' : 'player2'], clock);
        replies.push({ name: a.name, ...spot, v });
        reply = Math.min(reply, v);
        if (best && clock.past(1)) break;
      }
    }
    if (best && clock.past(1)) break;
    if (reply === Infinity) reply = c.v;
    if (bestAnswers && replies.length) {
      // The most damaging ones again: every tile of the row, whoever goes first.
      replies.sort((a, b) => a.v - b.v);
      reply = Infinity;
      for (const a of replies.slice(0, bestAnswers.again)) {
        for (const spot of openSpots(c.teams, foe, mapId).filter((x) => x.type === 'main' && x.row === a.row)) {
          const teams = withHero(c.teams, foe, { name: a.name, ...spot });
          const v = await look(teams, side, mapId, both, clock);
          if (v < reply) { reply = v; answered = { name: a.name, teams }; }
        }
        if (best && clock.past(1)) break;
      }
      if (best && clock.past(1)) break;
    }
    // The finished draft, with that answer in it.
    let end = c.v;
    const from = answered ? answered.teams : c.teams;
    let toCome = rest;
    if (answered) {
      const taken = rest.findIndex((a) => a.type === 'pick' && (a.player === 'player1' ? 'p1' : 'p2') === foe);
      toCome = rest.filter((_, i) => i !== taken);
    }
    const { picks } = finishDraft(teamsFrom(from, mapId), answered ? without(pool, foe, answered.name) : pool, toCome, mapId);
    if (picks.length || answered) {
      let full = from;
      for (const p of picks) {
        const tiles = openSpots(full, p.side, mapId).filter((s) => s.row === p.row);
        if (tiles.length) full = withHero(full, p.side, { name: p.name, ...tiles[turn++ % tiles.length] });
      }
      end = await look(full, side, mapId, both, clock);
    }
    const replyCounts = answered ? bestAnswers.weight : 1;
    const v = foePicksAgain ? (c.v + replyCounts * reply + end) / (2 + replyCounts) : (c.v + end) / 2;
    if (!best || v > best.v) best = { name: c.name, row: c.row, type: c.type, index: c.index, v };
  }
  return best;
}
