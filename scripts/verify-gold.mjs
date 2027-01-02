// Checks gold: what games pay, what things cost, and buying them, by the
// shared rules and through a real server started on a temporary data folder.
// Also that a duel uses the heroes both players have, bought ones included.
//   node scripts/verify-gold.mjs
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { addGame, totalPoints } from '../shared/achievements.js';
import { goldFor, goldOf, heroGold, augmentGold, HERO_GROUPS, buy } from '../shared/gold.js';
import { HERO_UNLOCKS, STARTER_HEROES, unlockedHeroNames, givenHeroes, withLentHeroes } from '../shared/heroUnlocks.js';
import { activeQuests } from '../shared/heroQuests.js';
import { AUGMENTS, getRandomAugments } from '../src/tower/augments.js';
import { AUGMENT_LOOKS, SHOP_STATS } from '../src/tower/augmentLooks.js';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const game = (over = {}) => ({ mode: 'cpu', cpuLevel: 1, won: true, score: 134, damage: 50, slain: 7, rounds: 5, lost: 3, heroes: ['Axeman'], mapId: 'grand', ...over });

// ---- rules ----
assert.deepEqual(HERO_GROUPS.map((g) => g.length), [26, 26, 26]);
assert.ok(HERO_UNLOCKS.every((u) => HERO_GROUPS.some((g) => g.includes(u.hero))), 'every hero has a price');
assert.equal(goldFor(game()), 134);
assert.equal(goldFor(game({ won: false, score: 71 })), 71);
assert.equal(goldFor(game({ mode: 'tower' })), 0);
assert.equal(goldFor(game({ mode: null })), 0);
let p = addGame(addGame({}, game()), game({ mode: 'duel', won: false, score: 60 }));
assert.equal(goldOf(p), 194);
assert.ok(buy(p, 'heroes', 'Rider', 2000).error);
p = buy({ ...p, gold: 2500 }, 'heroes', 'Rider', 2000).progress;
assert.equal(p.gold, 500);
assert.ok(unlockedHeroNames({ given: givenHeroes(p) }).has('Rider') && !unlockedHeroNames({}).has('Rider'));
// A bought hero stops asking for their quest.
const quester = { quests: { from: 1, done: [] }, xpCarry: 1e6 };
const asks = activeQuests(quester)[0];
assert.ok(asks && !activeQuests({ ...quester, bought: { heroes: [asks] } }).includes(asks));
// What the Tower offers: free ones plus the ones bought; the enemy's stay as they were.
const owned = (a) => !augmentGold(a) || a.id === 'vampiric';
const seen = new Set();
for (let i = 0; i < 1500; i += 1) for (const a of getRandomAugments(30, 3, [], { owned })) { assert.ok(owned(a), a.id); seen.add(a.id); }
assert.ok(seen.has('vampiric'));
assert.ok(Array.from({ length: 200 }, () => getRandomAugments(30, 3)).flat().some((a) => augmentGold(a)));
assert.deepEqual(['common', 'uncommon', 'rare', 'epic', 'legendary'].map((tier) => augmentGold({ tier })), [0, 0, 300, 400, 500]);
// The shop can show every augment for sale: under a stat, with art that exists.
const forSale = Object.values(AUGMENTS).filter((a) => augmentGold(a) && !a.bossExclusive).map((a) => a.id);
assert.deepEqual([...AUGMENT_LOOKS.keys()].sort(), forSale.sort());
for (const { art, stats = [] } of [...AUGMENT_LOOKS.values(), ...SHOP_STATS]) {
  assert.ok(fs.existsSync(path.join(root, `src/public/images/effects/${art}.webp`)), art);
  assert.ok(stats.every((s) => SHOP_STATS.some((x) => x.id === s)), art);
}
assert.ok([...AUGMENT_LOOKS.values()].every((l) => l.stats.length));
console.log('Rules: PASS');

// ---- server ----
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'bv-gold-'));
const port = 3990 + Math.floor(Math.random() * 9);
const start = async () => {
  const s = spawn(process.execPath, ['server/server.js'], { cwd: root, env: { ...process.env, PORT: String(port), DATA_DIR: dataDir }, stdio: ['ignore', 'ignore', 'inherit'] });
  for (let i = 0; i < 100; i += 1) {
    try { if ((await fetch(`http://127.0.0.1:${port}/health`)).ok) return s; } catch (e) { /* not up yet */ }
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error('server did not start');
};
const stop = (s) => new Promise((r) => { s.on('exit', r); s.kill('SIGTERM'); });
let token = '';
const call = async (method, url, body) => {
  const r = await fetch(`http://127.0.0.1:${port}${url}`, { method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: body && JSON.stringify(body) });
  return { status: r.status, ...(await r.json()) };
};
let server = await start();
try {
  const who = await call('POST', '/async/account/register', { username: `gold${Date.now() % 1e6}`, password: `t-${Math.random()}`, ageOk: true });
  assert.ok(who.id && who.secret, JSON.stringify(who));
  token = `${who.id}.${who.secret}`;
  const send = (n, over) => call('POST', '/async/achievements/game', { game: { ...game(over), gameId: `goldtest-${n}:player1` } });
  assert.equal((await send(0)).progress.gold, 134);
  assert.equal((await send(0)).progress.gold, 134, 'a game pays once');
  assert.equal((await send('t', { mode: 'tower' })).progress.gold, 134, 'the Tower pays nothing');
  const poor = await call('POST', '/async/achievements/buy', { hero: 'Rider' });
  assert.equal(poor.status, 400); assert.match(poor.error, /1,866 more gold/);
  for (let i = 1; i <= 14; i += 1) await send(i, { score: 9999 }); // each counts as 400 at most
  let v = await call('GET', '/async/achievements');
  assert.equal(v.progress.gold, 134 + 14 * 400);
  v = await call('POST', '/async/achievements/buy', { hero: 'Rider' });
  assert.equal(v.progress.gold, 3734); assert.deepEqual(v.progress.bought.heroes, ['Rider']);
  assert.equal((await call('POST', '/async/achievements/buy', { hero: 'Rider' })).progress.gold, 3734, 'never charged twice');
  assert.equal((await call('POST', '/async/achievements/buy', { hero: 'Archer' })).progress.gold, v.progress.gold, 'a hero already unlocked costs nothing');
  v = await call('POST', '/async/achievements/buy', { augment: 'vampiric' });
  assert.equal(v.progress.gold, 3434); assert.deepEqual(v.progress.bought.augments, ['vampiric']);
  for (const bad of [{ hero: 'Nobody' }, { augment: 'nope' }, { augment: 'constructor' }, {}, { augment: Object.values(AUGMENTS).find((a) => a.bossExclusive).id }]) {
    assert.equal((await call('POST', '/async/achievements/buy', bad)).status, 400, JSON.stringify(bad));
  }
  await stop(server); server = await start();
  v = await call('GET', '/async/achievements');
  assert.equal(v.progress.gold, 3434); assert.deepEqual(v.progress.bought, { heroes: ['Rider'], augments: ['vampiric'] });
  // A save from before Dragon became Black Dragon.
  await stop(server);
  const saveFile = fs.readdirSync(dataDir, { recursive: true }).map((f) => path.join(dataDir, String(f))).find((f) => f.endsWith('players.json'));
  const saved = JSON.parse(fs.readFileSync(saveFile, 'utf8'));
  Object.assign(saved[who.id].achievements, { heroWins: { Dragon: 3 }, bought: { heroes: ['Rider', 'Dragon'], augments: ['vampiric'] } });
  fs.writeFileSync(saveFile, JSON.stringify(saved));
  server = await start();
  v = await call('GET', '/async/achievements');
  assert.deepEqual([v.progress.heroWins, v.progress.bought.heroes], [{ 'Black Dragon': 3 }, ['Rider', 'Black Dragon']]);
  assert.equal((await call('POST', '/async/achievements/buy', { hero: 'Black Dragon' })).progress.gold, 3434, 'already owned');
  v = await call('POST', '/async/achievements/game', { game: { ...game({ heroes: ['Dragon'] }), gameId: 'goldtest-old-app:player1' } });
  assert.equal(v.progress.heroWins['Black Dragon'], 4, 'a game from an app not yet updated');
  // A save from when there were 14 rivals, and games from apps before and after.
  await stop(server);
  const older = JSON.parse(fs.readFileSync(saveFile, 'utf8'));
  delete older[who.id].achievements.rivalSet;
  older[who.id].achievements.cpu = { 1: { games: 2, wins: 1 }, 7: { games: 3, wins: 1 }, 14: { games: 4, wins: 1 } };
  older[who.id].topAi = { total: 1434, score: 134, level: 14, at: 5 };
  const xpBefore = totalPoints(older[who.id].achievements);
  fs.writeFileSync(saveFile, JSON.stringify(older));
  for (let i = 0; i < 2; i += 1) { // starting twice changes nothing more
    server = await start();
    v = await call('GET', '/async/achievements');
    assert.deepEqual(v.progress.cpu, { 1: { games: 2, wins: 1 }, 6: { games: 3, wins: 1 }, 13: { games: 4, wins: 1 } });
    assert.equal(v.level.points, xpBefore);
    const mine = (await call('GET', '/async/leaderboard')).aiScores.top.find((r) => r.me);
    assert.deepEqual([mine.level, mine.total, mine.foe], [13, 1334, 'Prof. Lockte']);
    if (!i) await stop(server);
  }
  const against = async (n, over) => (await call('POST', '/async/achievements/game', { game: { ...game(over), gameId: `rivals14-${n}:player1` } })).progress.cpu;
  assert.equal((await against(1, { cpuLevel: 8 }))[7].wins, 1, 'an old app: level 8 of 14 was Sapiento, now 7');
  assert.equal((await against(2, { cpuLevel: 9, rival: 8 }))[8].wins, 1, 'a new app says the new number too');
  console.log('Server: PASS');

  // ---- duels ----
  const signUp = async (tag) => {
    token = '';
    const a = await call('POST', '/async/account/register', { username: `${tag}${Date.now() % 1e6}`, password: `t-${Math.random()}`, ageOk: true });
    token = `${a.id}.${a.secret}`;
    for (let i = 0; i < 16; i += 1) await call('POST', '/async/achievements/game', { game: { ...game({ mode: 'duel', won: false, score: 400 }), gameId: `duel-${tag}-${i}:player1` } });
    return token;
  };
  const [ann, ben] = [await signUp('ann'), await signUp('ben')];
  const as = (who, ...rest) => { token = who; return call(...rest); };
  const duelPool = async (maps = ['grand']) => {
    const { match } = await as(ann, 'POST', '/async/challenges', { maps });
    const r = await as(ben, 'POST', `/async/challenges/${match.code}/accept`, {});
    assert.ok(r.match, JSON.stringify(r));
    return { names: r.match.state.availableHeroes.map((h) => h.name).sort(), noBans: !!r.match.state.noBans };
  };
  const starters = [...STARTER_HEROES];
  const lent = (names) => withLentHeroes(names, 'grand').sort(); // topped up to 14
  const bought = async (who, hero) => assert.ok((await as(who, 'POST', '/async/achievements/buy', { hero })).ok);
  await bought(ann, 'Rider'); await bought(ben, 'Samurai');
  assert.deepEqual(await duelPool(), { names: lent(starters), noBans: true }, 'a hero only one of them has stays out');
  await bought(ben, 'Rider');
  assert.deepEqual(await duelPool(), { names: lent([...starters, 'Rider']), noBans: true }, 'one they both have is in');
  assert.equal((await duelPool(['skirmish'])).names.length, STARTER_HEROES.length + 1);
  console.log('Duels: PASS');
} finally { await stop(server); fs.rmSync(dataDir, { recursive: true, force: true }); }
