// The draft brain: picks and bans by thinking through the rest of the draft.
//
// For each pick it might make, it plays out every remaining ban and pick of
// the draft (both sides choosing what the team judge likes best, bans taking
// away what the other side wants most) and judges the two finished teams. It
// takes the pick whose finished draft looks best. So it sees that a pick is
// only good if the counters left in the pool can't undo it, and it bans or
// takes what the other side's plan needs.
//
// The judge (draftJudge.js) is learned from complete games only. It scores a
// pair of teams from each hero's row, plus role-tag match-ups (my tag against
// their tag) and role-tag synergy (my tag with my tag). Maps with a judge of
// their own (draftMapJudges.js) use it; the rest use the Grand Battlefield one.
import { DRAFT_JUDGE } from './draftJudge.js';
import { MAP_JUDGES } from './draftMapJudges.js';
import { FULL_MAP_JUDGES } from './draftMapJudgesFull.js';
import { draftActions, teamSize } from '../../shared/maps.js';
import { indexToRow } from '../../shared/gameLogic.js';

// The judge in use. Every judge shares the same role tags. Set at the start
// of each pick or ban; the whole look-ahead runs synchronously after that.
let J = DRAFT_JUDGE;
// options.judges === 'full': the judges learned from ~10,000 games on each map.
const useJudgeFor = (mapId, options) => {
  J = (options && options.judges === 'full' && FULL_MAP_JUDGES[mapId]) || MAP_JUDGES[mapId] || DRAFT_JUDGE;
};
const NT = J.tags.length;
const RESERVE = 3;

const heroInfo = (name) => J.heroes[name] || null;

// A team as the judge sees it: total row value and its role-tag counts.
function emptyTeam() {
  return { value: 0, tags: new Float64Array(NT), rowsLeft: [3, 3, 3], mainLeft: 0, reserveLeft: 0, size: 0 };
}
function cloneTeam(t) {
  return { value: t.value, tags: Float64Array.from(t.tags), rowsLeft: t.rowsLeft.slice(), mainLeft: t.mainLeft, reserveLeft: t.reserveLeft, size: t.size };
}
function addHero(team, name, row) {
  const info = heroInfo(name);
  if (info) {
    team.value += info.rows[row] || 0;
    for (const [i, w] of info.tags) team.tags[i] += w;
  }
  if (row === RESERVE) team.reserveLeft -= 1;
  else { team.mainLeft -= 1; team.rowsLeft[row] -= 1; }
  team.size += 1;
}

// How much better side A's team is than side B's (higher is better for A).
function judge(a, b) {
  let total = a.value - b.value;
  const ta = a.tags, tb = b.tags;
  for (let i = 0; i < NT; i++) {
    const ai = ta[i], bi = tb[i];
    if (!ai && !bi) continue;
    const cross = J.cross[i];
    const syn = J.synergy[i];
    for (let j = 0; j < NT; j++) {
      const c = cross[j];
      if (c) total += c * (ai * tb[j] - bi * ta[j]);
      if (j >= i) {
        const s = syn[j];
        if (s) total += s * (ai * ta[j] - bi * tb[j]);
      }
    }
  }
  return total;
}

const openRows = (team) => {
  const rows = [];
  if (team.mainLeft > 0) for (let r = 0; r < 3; r++) if (team.rowsLeft[r] > 0) rows.push(r);
  if (team.reserveLeft > 0) rows.push(RESERVE);
  return rows;
};

// The pick a side likes best right now (hero and row), judged against the
// other side's team so far.
function bestPick(me, them, pool) {
  let best = null;
  const rows = openRows(me);
  for (const name of pool) {
    for (const row of rows) {
      const t = cloneTeam(me);
      addHero(t, name, row);
      const v = judge(t, them);
      if (!best || v > best.v) best = { name, row, v };
    }
  }
  return best;
}

// Finish the draft from here and return how the finished teams compare, from
// `side`'s point of view.
// `pool` is the heroes both sides draft from, or { p1, p2 } when each side
// has its own (Mercenary Market: each side's hired team).
function finishDraft(teams, pool, actions, side) {
  const t = { p1: cloneTeam(teams.p1), p2: cloneTeam(teams.p2) };
  let left;
  if (Array.isArray(pool)) { const shared = new Set(pool); left = { p1: shared, p2: shared }; }
  else left = { p1: new Set(pool.p1), p2: new Set(pool.p2) };
  for (const action of actions) {
    const actor = action.player === 'player1' ? 'p1' : 'p2';
    const foe = actor === 'p1' ? 'p2' : 'p1';
    if (action.type === 'ban') {
      // Take away what the other side wants most.
      const want = bestPick(t[foe], t[actor], left[foe]);
      if (want) left[foe].delete(want.name);
    } else {
      const pick = bestPick(t[actor], t[foe], left[actor]);
      if (!pick) continue;
      addHero(t[actor], pick.name, pick.row);
      left[actor].delete(pick.name);
    }
  }
  return judge(t[side], t[side === 'p1' ? 'p2' : 'p1']);
}

// The teams drafted so far, as the judge sees them.
function teamsFromState(state, mapId) {
  const size = teamSize(mapId);
  const teams = {};
  for (const side of ['p1', 'p2']) {
    const team = emptyTeam();
    // A hero placed by the map (The Throne's Queen) takes its tile but isn't a pick.
    team.mainLeft = size.main - (size.preplaced || 0);
    team.reserveLeft = size.reserve;
    (state[`${side}Main`] || []).forEach((tile, i) => {
      if (!tile || !tile.hero) return;
      if (tile.hero._queen) { team.rowsLeft[indexToRow(i, side)] -= 1; return; }
      addHero(team, tile.hero.name, indexToRow(i, side));
    });
    (state[`${side}Reserve`] || []).forEach((tile) => { if (tile && tile.hero) addHero(team, tile.hero.name, RESERVE); });
    teams[side] = team;
  }
  return teams;
}

// What is left of the draft after the current action.
function actionsAfterNow(teams, mapId, nowType, noBans = false) {
  const all = draftActions(mapId, { noBans });
  const picksDone = teams.p1.size + teams.p2.size;
  // Each pick comes right after its ban: ban, pick, ban, pick, ...
  let seen = 0;
  for (let i = 0; i < all.length; i++) {
    if (all[i].type !== 'pick') continue;
    if (seen === picksDone) {
      const now = nowType === 'ban' ? i - 1 : i;
      return all.slice(now + 1);
    }
    seen += 1;
  }
  return [];
}

const settings = (options) => ({ candidates: 14, temperature: 0, ...(options || {}) });

// Choose among scored options: the best one, or (with a temperature, for
// training games) sometimes a slightly worse one, so new team ideas get tried.
function chooseScored(scored, temperature) {
  scored.sort((a, b) => b.v - a.v);
  if (!temperature || scored.length < 2) return scored[0];
  const top = scored[0].v;
  const weights = scored.map((s) => Math.exp((s.v - top) / temperature));
  let r = Math.random() * weights.reduce((x, y) => x + y, 0);
  for (let i = 0; i < scored.length; i++) { r -= weights[i]; if (r <= 0) return scored[i]; }
  return scored[0];
}

// The hero and row to pick. Returns { name, row } or null.
export function brainPick(poolNames, state, side, mapId, options) {
  useJudgeFor(mapId, options);
  const cfg = settings(options);
  const teams = teamsFromState(state, mapId);
  const foe = side === 'p1' ? 'p2' : 'p1';
  const rest = actionsAfterNow(teams, mapId, 'pick', !!state.noBans);
  // Mercenary Market: the other side drafts from its own hired team.
  const foeKey = foe === 'p1' ? 'player1' : 'player2';
  const foePool = state.marketTeams && Array.isArray(state.marketTeams[foeKey])
    ? state.marketTeams[foeKey].filter(Boolean).map((h) => h.name)
    : null;
  // First a quick look at every pick, then think through the rest of the
  // draft for the most promising ones.
  const quick = [];
  const rows = openRows(teams[side]);
  for (const name of poolNames) {
    for (const row of rows) {
      const t = cloneTeam(teams[side]);
      addHero(t, name, row);
      quick.push({ name, row, v: judge(t, teams[foe]) });
    }
  }
  quick.sort((a, b) => b.v - a.v);
  const scored = [];
  for (const c of quick.slice(0, cfg.candidates)) {
    const after = { ...teams, [side]: cloneTeam(teams[side]) };
    addHero(after[side], c.name, c.row);
    const mine = poolNames.filter((n) => n !== c.name);
    const pool = foePool ? { [side]: mine, [foe]: foePool } : mine;
    scored.push({ name: c.name, row: c.row, v: finishDraft(after, pool, rest, side) });
  }
  return scored.length ? chooseScored(scored, cfg.temperature) : null;
}

// The hero to ban. Returns a name or null.
export function brainBan(poolNames, state, side, mapId, options) {
  useJudgeFor(mapId, options);
  const cfg = settings(options);
  const teams = teamsFromState(state, mapId);
  const foe = side === 'p1' ? 'p2' : 'p1';
  const rest = actionsAfterNow(teams, mapId, 'ban', !!state.noBans);
  // The heroes the other side would most like to take next.
  const wanted = [];
  for (const name of poolNames) {
    let best = -Infinity;
    for (const row of openRows(teams[foe])) {
      const t = cloneTeam(teams[foe]);
      addHero(t, name, row);
      best = Math.max(best, judge(t, teams[side]));
    }
    wanted.push({ name, v: best });
  }
  wanted.sort((a, b) => b.v - a.v);
  const scored = [];
  for (const c of wanted.slice(0, cfg.candidates)) {
    const pool = poolNames.filter((n) => n !== c.name);
    scored.push({ name: c.name, v: finishDraft(teams, pool, rest, side) });
  }
  const best = scored.length ? chooseScored(scored, cfg.temperature) : null;
  return best ? best.name : null;
}

export const judgeTeams = judge;
