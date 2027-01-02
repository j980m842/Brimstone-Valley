import { COMPUTER_NAMES, RIVAL_COUNT, levelSinceMerge } from './dailyChallenges.js';
import { goldFor } from './gold.js';
import { currentHeroName, renameHeroes, heroesWith14Rivals, unlockedHeroNames, givenHeroes, rivalsBeatenIn } from './heroUnlocks.js';
import { MARKET_BUDGET, MARKET_TEAM_SIZE, MIN_PRICE, goldText, marketGold } from './maps.js';
// Achievements: what they are, their milestones, points and account levels.
// Shared by the server (which saves progress for accounts) and the game
// (which shows results after each game, for guests too).
//
// Progress is a plain object:
//   { games, wins, damage, slain, bestScore, bestCast: {amount, spellId, hero},
//     heroWins: {heroName: n}, towerLevel, towerBosses, trial,
//     towerRun: {run, cleared, score} (the latest run), towerBest: the same for
//     the best run before it, towerScore, towerUnbroken, towerFlawless, towerLastStand,
//     story: {arcId: {nodes, done}}, title,
//     cpu: {level: {games, wins}}, rivalSet (which rival numbers cpu uses), daily: {last, streak, best, total},
//     quests: {from, done} (shared/heroQuests.js), xpCarry,
//     gold, goldEarned, bought (shared/gold.js) }
// Every number only goes up, except towerRun's score, xpCarry (which stays put)
// and gold (which is spent).

// XP is measured in wins: winning a game is worth as much as a simple
// achievement, and losing one half as much.
export const XP_PER_WIN = 100;
export const XP_PER_LOSS = 50;
export const XP_PER_DAILY = 100;
// Reaching each milestone of a track: later milestones are worth more.
const TIER_XP = [100, 100, 150, 250, 400, 500, 750, 1000];
// Beating each computer for the first time, by level.
const CPU_XP = [100, 150, 200, 300, 400, 650, 800, 1000, 1250, 1500, 1750, 2000, 2250];
// Five heroes win together, so their first wins add up to one simple achievement.
const HERO_TIER_XP = [20, 50, 100, 150, 250, 400];

export const ACHIEVEMENTS = [
  { id: 'wins', group: 'battle', name: 'Victories', unit: 'wins', one: 'win', icon: '🏆', tiers: [1, 10, 25, 50, 100, 250, 500, 1000], value: (p) => p.wins || 0 },
  { id: 'damage', group: 'battle', name: 'Damage Dealt', unit: 'damage', icon: '⚔️', tiers: [100, 500, 2500, 10000, 25000, 50000, 100000], value: (p) => p.damage || 0 },
  { id: 'slain', group: 'battle', name: 'Heroes Slain', unit: 'slain', icon: '💀', tiers: [10, 50, 150, 500, 1000, 2500], value: (p) => p.slain || 0 },
  { id: 'flawless', group: 'battle', name: 'Flawless', unit: 'wins without losing a hero', one: 'win without losing a hero', icon: '💎', tiers: [1, 5, 10, 25, 50], value: (p) => p.flawless || 0 },
  { id: 'swift', group: 'battle', name: 'Swift Victory', unit: 'wins in 3 rounds or fewer', one: 'win in 3 rounds or fewer', icon: '⚡', tiers: [1, 5, 10, 25, 50], value: (p) => p.swift || 0 },
  { id: 'tieFlips', group: 'battle', name: 'Priority Thief', unit: 'rounds won priority through a tie', one: 'round won priority through a tie', icon: '🔄', tiers: [1, 10, 25, 50, 100, 250], value: (p) => p.tieFlips || 0 },
  { id: 'streak', group: 'records', name: 'Win Streak', unit: 'wins in a row', one: 'win in a row', icon: '🔥', tiers: [3, 5, 10, 15, 20], value: (p) => p.bestStreak || 0, record: true },
  { id: 'budget', group: 'records', name: 'Win on a Budget', unit: 'budget milestones', icon: '🪙', tiers: [1, 2, 3, 4], value: (p) => BUDGET_TIERS.filter((g) => p.budgetWin30 != null && marketGold(p.budgetWin30) <= g).length, budget: true },
  { id: 'bestCast', group: 'records', name: 'Mightiest Cast', unit: 'damage from one cast', icon: '💥', tiers: [10, 20, 30, 45, 60], value: (p) => (p.bestCast && p.bestCast.amount) || 0, record: true },
  { id: 'bestScore', group: 'records', name: 'Best Score', unit: 'points in one game', icon: '⭐', tiers: [110, 125, 140, 160, 180], value: (p) => p.bestScore || 0, record: true },
  { id: 'dailyTotal', group: 'daily', name: 'Daily Challenges', unit: 'daily challenges finished', one: 'daily challenge finished', icon: '📅', tiers: [1, 7, 30, 100, 200, 365], value: (p) => (p.daily && p.daily.total) || 0 },
  { id: 'dailyStreak', group: 'daily', name: 'Daily Streak', unit: 'days in a row', one: 'day in a row', icon: '🗓️', tiers: [3, 7, 14, 30, 60, 100, 200, 365], value: (p) => (p.daily && p.daily.best) || 0, record: true },
  ...Array.from({ length: RIVAL_COUNT }, (_, i) => i + 1).map((level) => ({
    id: `cpu${level}`, group: 'computers', name: `Conquer ${COMPUTER_NAMES[level]}`, unit: `win against ${COMPUTER_NAMES[level]} (level ${level})`, icon: '🤺',
    tiers: [1], xp: [CPU_XP[Math.min(level, CPU_XP.length) - 1]], value: (p) => (p.cpu && p.cpu[level] && p.cpu[level].wins) || 0,
  })),
  { id: 'tower', group: 'tower', name: 'Tower Climber', unit: 'Tower levels cleared', icon: '🗼', tiers: [5, 10, 20, 30, 40], value: (p) => p.towerLevel || 0 },
  { id: 'towerBosses', group: 'tower', name: 'Bossbreaker', unit: 'Tower bosses defeated', one: 'Tower boss defeated', icon: '👑', tiers: [1, 3, 5, 8], value: (p) => p.towerBosses || 0 },
  { id: 'towerScore', group: 'tower', name: 'Tower Score', unit: 'points in one Tower run', icon: '⭐', tiers: [500, 1500, 3000, 4500, 6000], value: (p) => p.towerScore || 0, record: true },
  { id: 'towerUnbroken', group: 'tower', name: 'Unbroken', unit: 'Tower levels cleared before your first loss', one: 'Tower level cleared before your first loss', icon: '🛡️', tiers: [3, 5, 10, 20, 40], value: (p) => p.towerUnbroken || 0, record: true },
  { id: 'towerFlawless', group: 'tower', name: 'No One Left Behind', unit: 'Tower levels won without losing a hero, in one run', one: 'Tower level won without losing a hero', icon: '💎', tiers: [1, 3, 5, 10, 20], value: (p) => p.towerFlawless || 0, record: true },
  { id: 'towerLastStand', group: 'tower', name: 'Last Stand', unit: 'Tower bosses beaten on your last life, in one run', one: 'Tower boss beaten on your last life', icon: '🕯️', tiers: [1, 2, 3], value: (p) => p.towerLastStand || 0, record: true },
  { id: 'relicHunt', hunt: true, group: 'story', name: 'Relic Hunter', unit: 'Relic Hunt battles won', one: 'Relic Hunt battle won', icon: '🗺️', tiers: [1, 4, 8], value: (p) => Math.max(0, ...Object.values(p.story || {}).map((a) => (a && a.nodes) || 0)) },
  { id: 'relics', hunt: true, group: 'story', name: 'Relics Claimed', unit: 'kingdoms finished', one: 'kingdom finished', icon: '🏺', tiers: [1, 2, 3, 4, 5], value: (p) => Object.values(p.story || {}).filter((a) => a && a.done).length },
  { id: 'trial', group: 'story', name: 'Trial by Fire', unit: 'Trial finished', icon: '🔥', tiers: [1], value: (p) => (p.trial ? 1 : 0) },
];

// Win on a Budget: a Mercenary Market win with a team costing at most this much gold.
// (Out of 30,000 gold. Wins from when prices were 3-7 count as thousands.)
export const BUDGET_TIERS = [28000, 26000, 24000, 22000];

// Wins with each hero: one track per hero. Only your top 5 heroes count.
export const TOP_HEROES = 5;
export const topHeroes = (progress) => Object.entries((progress && progress.heroWins) || {})
  .filter(([, n]) => n > 0)
  .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
  .slice(0, TOP_HEROES)
  .map(([name]) => name);
export const HERO_TIERS = [1, 5, 10, 25, 50, 100];
export const heroTrack = (heroName) => ({ id: `hero:${heroName}`, group: 'heroes', name: heroName, unit: 'wins', one: 'win', tiers: HERO_TIERS, value: (p) => (p.heroWins && p.heroWins[heroName]) || 0, hero: true });

const xpFor = (track, tiersReached) => {
  const table = track.xp || (track.hero ? HERO_TIER_XP : TIER_XP);
  let n = 0;
  for (let i = 0; i < tiersReached; i += 1) n += table[Math.min(i, table.length - 1)];
  return n;
};

// "1 win", "5 wins".
export const unitFor = (track, n) => (Number(n) === 1 && track.one ? track.one : track.unit);

export const tiersReached = (track, value) => track.tiers.filter((t) => value >= t).length;

// Every track that applies to this progress (all fixed ones, plus one per hero won with).
export const tracksFor = (progress) => [
  ...ACHIEVEMENTS,
  ...topHeroes(progress).map(heroTrack),
];

// XP comes from milestones, every game played and every daily challenge
// finished. Levels unlock heroes (shared/heroUnlocks.js).
const earnedXp = (p, tracks = tracksFor(p)) => {
  const wins = Math.max(0, p.wins || 0);
  const losses = Math.max(0, (p.games || 0) - wins);
  return tracks.reduce((n, t) => n + xpFor(t, tiersReached(t, t.value(p))), 0)
    + wins * XP_PER_WIN + losses * XP_PER_LOSS
    + Math.max(0, (p.daily && p.daily.total) || 0) * XP_PER_DAILY;
};

// XP to go from each level to the next, starting at level 1; the last one
// repeats from there on. A first win sets off many first milestones at once, so
// level 3 is a big step; level 5 comes at about 8 games with two rivals beaten.
const LEVEL_COSTS = [450, 650, 400, 300, 600, 700, 800, 900, 1000, 1100, 1200, 1300, 1400, 1500];
export const pointsForLevel = (level) => {
  let total = 0;
  for (let n = 1; n < level; n += 1) total += LEVEL_COSTS[Math.min(n, LEVEL_COSTS.length) - 1];
  return total;
};
export function levelFor(points) {
  let level = 1;
  while (pointsForLevel(level + 1) <= points) level += 1;
  return { level, points, from: pointsForLevel(level), to: pointsForLevel(level + 1) };
}

// Players from before XP was measured in wins (Dec 2026) stay exactly where
// they were: xpCarry is the difference between the two ways of counting, kept
// the first time anything is added to their progress.
const OLD_TIERS = [10, 20, 35, 50, 75, 100, 150, 200];
const OLD_CPU = [10, 15, 25, 40, 60, 100, 150, 250, 400, 640, 1000];
const OLD_HERO = [5, 10, 20, 30, 50, 75];
function carriedXp(p, tracks = tracksFor(p)) {
  if (typeof p.xpCarry === 'number') return p.xpCarry;
  const wins = Math.max(0, p.wins || 0);
  let old = wins * 10 + Math.max(0, (p.games || 0) - wins) * 3 + 150 * Math.max(0, (p.daily && p.daily.total) || 0);
  for (const t of tracks) {
    const table = t.group === 'computers' ? [OLD_CPU[Math.min(Number(t.id.slice(3)), OLD_CPU.length) - 1]] : (t.hero ? OLD_HERO : OLD_TIERS);
    for (let i = 0; i < tiersReached(t, t.value(p)); i += 1) old += 2 * table[Math.min(i, table.length - 1)];
  }
  if (!old) return 0;
  let level = 1;
  let from = 0;
  let step = 50;
  while (from + step <= old) { from += step; level += 1; step = Math.min(500, 50 * level); }
  const start = pointsForLevel(level);
  return start + Math.floor(((old - from) / step) * (pointsForLevel(level + 1) - start)) - earnedXp(p, tracks);
}

// Progress from when there were 14 rivals (not through mergeRivals yet) counts as it did then.
const CPU_XP_OF_14 = [100, 150, 200, 300, 400, 500, 650, 800, 1000, 1250, 1500, 1750, 2000, 2250];
const tracksOf14 = (p) => [
  ...tracksFor(p).filter((t) => t.group !== 'computers'),
  ...CPU_XP_OF_14.map((xp, i) => ({ id: `cpu${i + 1}`, group: 'computers', tiers: [1], xp: [xp], value: () => (p.cpu && p.cpu[i + 1] && p.cpu[i + 1].wins) || 0 })),
];
export function totalPoints(progress) {
  const p = progress || {};
  const tracks = p.rivalSet || !p.cpu ? tracksFor(p) : tracksOf14(p);
  return earnedXp(p, tracks) + carriedXp(p, tracks);
}

// Progress saved with 14 rivals, in today's numbers: Vaultmind's games join
// Perplexa's and everyone above moves down one. XP, level and heroes stay
// exactly what they were. Once only (rivalSet marks it done).
export function mergeRivals(progress) {
  if (!progress || typeof progress !== 'object' || progress.rivalSet) return progress;
  const p = { ...progress, rivalSet: RIVAL_COUNT };
  if (progress.cpu) {
    p.cpu = {};
    for (const [lv, rec] of Object.entries(progress.cpu)) {
      if (!rec) continue;
      const to = levelSinceMerge(Number(lv));
      const sum = { ...(p.cpu[to] || {}) };
      for (const [k, n] of Object.entries(rec)) sum[k] = (sum[k] || 0) + (Number(n) || 0);
      p.cpu[to] = sum;
    }
  }
  const points = totalPoints(progress);
  if (points) p.xpCarry = points - earnedXp(p);
  const { level } = levelFor(points);
  const saved = progress.quests;
  const quests = saved && typeof saved.from === 'number' ? { from: saved.from, done: Array.isArray(saved.done) ? saved.done : [] } : { from: level, done: [] };
  if (saved && saved.foes) p.quests = { ...saved, foes: Object.fromEntries(Object.entries(saved.foes).map(([h, lv]) => [h, levelSinceMerge(Number(lv))])) };
  const given = givenHeroes(progress);
  const now = unlockedHeroNames({ level, rivals: rivalsBeatenIn(p), quests, given });
  const lost = [...heroesWith14Rivals({ level, rivals: rivalsBeatenIn(progress), quests, given })].filter((h) => !now.has(h));
  if (lost.length) p.kept = [...(progress.kept || []), ...lost];
  return p;
}
// Saved progress as the game uses it now, whenever it was saved.
export const currentProgress = (progress) => mergeRivals(renameHeroes(progress));

// Rewards for reaching account levels. Titles work now; the rest need art.
export const LEVEL_REWARDS = [
  { level: 2, type: 'title', name: 'Recruit' },
  { level: 3, type: 'badge', name: 'Bronze Badge' },
  { level: 4, type: 'title', name: 'Sellsword' },
  { level: 5, type: 'frame', name: 'Bronze Card Frame' },
  { level: 6, type: 'title', name: 'Veteran' },
  { level: 7, type: 'background', name: 'New Battlefield' },
  { level: 8, type: 'badge', name: 'Silver Badge' },
  { level: 9, type: 'title', name: 'Champion' },
  { level: 10, type: 'skin', name: 'First Hero Skin' },
  { level: 12, type: 'frame', name: 'Silver Card Frame' },
  { level: 14, type: 'title', name: 'Warlord' },
  { level: 16, type: 'badge', name: 'Gold Badge' },
  { level: 18, type: 'skin', name: 'Second Hero Skin' },
  { level: 20, type: 'title', name: 'Legend of the Valley' },
  { level: 20, type: 'frame', name: 'Gold Card Frame' },
];
export const ART_REWARD_TYPES = ['badge', 'frame', 'background', 'skin'];
export const REWARD_TYPE_NAMES = { title: 'Title', badge: 'Badge', frame: 'Card frame', background: 'Battlefield', skin: 'Hero skin' };

export const titlesUnlocked = (level) => LEVEL_REWARDS.filter((r) => r.type === 'title' && r.level <= level).map((r) => r.name);

// ---- adding things to progress ----

const clampInt = (v, max) => Math.max(0, Math.min(max, Math.floor(Number(v) || 0)));
const cleanName = (s) => String(s || '').slice(0, 60);

// Limits for one game's numbers (the server also checks them).
export const GAME_LIMITS = { damage: 5000, slain: 40, score: 400, bestCast: 1000, heroes: 12, towerScore: 30000 };

// Before XP is first added, note where the player starts: the level hero quests
// count from (heroes up to it are theirs already, shared/heroQuests.js), and
// any XP carried over from the old way of counting.
const noteStart = (p) => {
  if (!p.quests) p.quests = { from: levelFor(totalPoints(p)).level, done: [] };
  if (typeof p.xpCarry !== 'number') p.xpCarry = carriedXp(p);
};

// Adds one finished game. `game` is a gameSummary from shared/gameStats.js.
export function addGame(progress, game) {
  const p = mergeRivals(JSON.parse(JSON.stringify(progress || {})));
  noteStart(p);
  const g = game || {};
  p.games = (p.games || 0) + 1;
  p.damage = (p.damage || 0) + clampInt(g.damage, GAME_LIMITS.damage);
  p.slain = (p.slain || 0) + clampInt(g.slain, GAME_LIMITS.slain);
  p.tieFlips = (p.tieFlips || 0) + clampInt(g.tieFlips, 100);
  // Games against the computer, by level (1-RIVAL_COUNT).
  const cpuLevel = clampInt(g.cpuLevel, RIVAL_COUNT);
  if (g.mode === 'cpu' && cpuLevel >= 1) {
    p.cpu = p.cpu || {};
    const rec = p.cpu[cpuLevel] || { games: 0, wins: 0 };
    // A rival is conquered by a win in Challenge Rival mode. Until then, wins in
    // normal duels are kept apart (challenge: false), so `wins` above 0 always
    // means conquered. Games without the field are from before the mode existed.
    const apart = g.won && g.challenge === false && !(rec.wins > 0);
    p.cpu[cpuLevel] = { ...rec, games: rec.games + 1, wins: rec.wins + (g.won && !apart ? 1 : 0), ...(apart ? { normalWins: (rec.normalWins || 0) + 1 } : {}) };
  }
  if (g.won) {
    p.streak = (p.streak || 0) + 1;
    p.bestStreak = Math.max(p.bestStreak || 0, p.streak);
    if (clampInt(g.lost, 99) === 0) p.flawless = (p.flawless || 0) + 1;
    const rounds = clampInt(g.rounds, 999);
    if (rounds > 0 && rounds <= 3) p.swift = (p.swift || 0) + 1;
    if (g.mapId === 'market' && g.marketCost != null && Number.isFinite(Number(g.marketCost))) {
      const cost = clampInt(marketGold(g.marketCost), 999999);
      // budgetWin30: counted under the 30-gold Market (older, 20-gold wins don't carry over).
      if (cost >= MIN_PRICE * MARKET_TEAM_SIZE && cost <= MARKET_BUDGET && (p.budgetWin30 == null || cost < marketGold(p.budgetWin30))) p.budgetWin30 = cost;
    }
  } else {
    p.streak = 0;
  }
  if (g.won) {
    p.wins = (p.wins || 0) + 1;
    p.heroWins = p.heroWins || {};
    const names = [...new Set((Array.isArray(g.heroes) ? g.heroes : []).slice(0, GAME_LIMITS.heroes).map(cleanName).map(currentHeroName).filter(Boolean))];
    for (const name of names) p.heroWins[name] = (p.heroWins[name] || 0) + 1;
  }
  if (g.score != null && Number.isFinite(Number(g.score))) {
    const score = Math.min(GAME_LIMITS.score, Math.floor(Number(g.score)));
    if (p.bestScore == null || score > p.bestScore) p.bestScore = score;
  }
  const gold = Math.min(GAME_LIMITS.score, goldFor(g));
  if (gold) {
    p.gold = (p.gold || 0) + gold;
    p.goldEarned = (p.goldEarned || 0) + gold;
  }
  const cast = g.bestCast;
  if (cast && Number(cast.amount) > ((p.bestCast && p.bestCast.amount) || 0)) {
    p.bestCast = { amount: clampInt(cast.amount, GAME_LIMITS.bestCast), spellId: cast.spellId ? cleanName(cast.spellId) : null, hero: cast.hero ? cleanName(cast.hero) : null };
  }
  return p;
}

// The Tower's high score list: the most levels cleared in a run, with that
// run's total score deciding ties. Runs from before scores were kept count
// their levels with a score of 0.
export const TOWER_LEVELS = 40;
export const betterTowerRun = (a, b) => (!b || a.cleared > b.cleared || (a.cleared === b.cleared && a.score > b.score));
export function towerBestOf(progress) {
  const p = progress || {};
  let best = p.towerBest || null;
  if (p.towerRun && p.towerRun.cleared > 0 && betterTowerRun(p.towerRun, best)) best = p.towerRun;
  const old = { cleared: p.towerLevel || 0, score: 0 };
  return old.cleared > 0 && betterTowerRun(old, best) ? old : best;
}
// The level a run got to: clearing 12 levels reaches level 13.
export const towerLevelReached = (cleared) => Math.min(TOWER_LEVELS, cleared + 1);

// Story progress: { towerLevel, towerBosses, towerRun, towerScore, ..., trial,
// story: { arcId: { nodes, done } } }.
export function addProgress(progress, update) {
  const p = mergeRivals(JSON.parse(JSON.stringify(progress || {})));
  noteStart(p);
  const u = update || {};
  if (u.towerLevel != null) p.towerLevel = Math.max(p.towerLevel || 0, clampInt(u.towerLevel, 40));
  if (u.towerBosses != null) p.towerBosses = Math.max(p.towerBosses || 0, clampInt(u.towerBosses, 40));
  // Tower runs: news of the latest run replaces what was known of it (a loss
  // lowers its score); when another run starts, the last one is kept if it's the best.
  const keepBest = (r) => { if (r && r.cleared > 0 && betterTowerRun(r, p.towerBest)) p.towerBest = r; };
  for (const [entry, latest] of [[u.towerBest, false], [u.towerRun, true]]) {
    if (!entry || typeof entry !== 'object') continue;
    const run = { run: clampInt(entry.run, Number.MAX_SAFE_INTEGER), cleared: clampInt(entry.cleared, TOWER_LEVELS), score: clampInt(entry.score, GAME_LIMITS.towerScore) };
    if (run.run && p.towerRun && p.towerRun.run === run.run) {
      if (run.cleared >= p.towerRun.cleared) p.towerRun = run;
    } else if (latest && run.run) {
      keepBest(p.towerRun);
      p.towerRun = run;
    } else keepBest(run);
  }
  if (u.towerScore != null) p.towerScore = Math.max(p.towerScore || 0, clampInt(u.towerScore, GAME_LIMITS.towerScore));
  for (const key of ['towerUnbroken', 'towerFlawless', 'towerLastStand']) {
    if (u[key] != null) p[key] = Math.max(p[key] || 0, clampInt(u[key], TOWER_LEVELS));
  }
  if (u.trial) p.trial = true;
  if (u.story && typeof u.story === 'object') {
    p.story = p.story || {};
    for (const [arc, v] of Object.entries(u.story).slice(0, 10)) {
      if (!/^[a-z0-9_-]{1,24}$/i.test(arc) || !v) continue;
      const cur = p.story[arc] || { nodes: 0, done: false };
      p.story[arc] = { nodes: Math.max(cur.nodes || 0, clampInt(v.nodes, 200)), done: !!(cur.done || v.done) };
    }
  }
  return p;
}

// A line of extra detail for some tracks.
export function detailFor(track, p) {
  if (track.id === 'budget') {
    const next = BUDGET_TIERS.find((g) => p.budgetWin30 == null || marketGold(p.budgetWin30) > g);
    const best = p.budgetWin30 != null ? `Cheapest Market win: ${goldText(marketGold(p.budgetWin30))} gold` : 'No Mercenary Market win yet';
    return next != null ? `${best} · next: win with ${goldText(next)} gold or less` : `${best} · every milestone reached`;
  }
  if (track.id === 'streak') return `Best: ${p.bestStreak || 0} in a row · current streak ${p.streak || 0}`;
  const cpu = /^cpu(\d+)$/.exec(track.id);
  if (cpu) {
    const rec = (p.cpu && p.cpu[cpu[1]]) || { games: 0, wins: 0 };
    const wins = rec.wins + (rec.normalWins || 0);
    return rec.games ? `${wins} ${wins === 1 ? 'win' : 'wins'} in ${rec.games} ${rec.games === 1 ? 'game' : 'games'}` : 'Not played yet';
  }
  if (track.id === 'dailyStreak') return `Longest: ${(p.daily && p.daily.best) || 0} days · current streak ${(p.daily && p.daily.streak) || 0}`;
  if (track.id === 'bestCast' && p.bestCast) return null;
  return null;
}

// What changed between two progress objects: tracks that moved, with
// milestones newly reached, and the level before and after.
export function compareProgress(before, after) {
  const b = before || {};
  const a = after || {};
  const changes = [];
  for (const t of tracksFor(a)) {
    const from = t.value(b);
    const to = t.value(a);
    if (to === from) continue;
    const tierFrom = tiersReached(t, from);
    const tierTo = tiersReached(t, to);
    const next = t.tiers[tierTo] != null ? t.tiers[tierTo] : null;
    changes.push({
      id: t.id, name: t.name, icon: t.icon || null, unit: unitFor(t, next != null ? next : to), hero: !!t.hero, record: !!t.record,
      from, to, next, tierFrom, tierTo, tiers: t.tiers.length,
      reached: t.tiers.slice(tierFrom, tierTo),
      detail: detailFor(t, a),
    });
  }
  // New milestones first, then the rest.
  changes.sort((x, y) => (y.reached.length > 0) - (x.reached.length > 0));
  return { changes, levelBefore: levelFor(totalPoints(b)), levelAfter: levelFor(totalPoints(a)) };
}
