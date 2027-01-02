// Checks the 8-hero start: who unlocks when, the heroes lent to fill a bigger
// map, that no quest needs something the player can't have yet, and that
// players from the 14-hero start keep their heroes.
//   node scripts/verify-start.mjs
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { HEROES } from '../src/heroes.js';
import { STARTER_HEROES, HERO_UNLOCKS, MAP_UNLOCKS, STARTER_MAPS, unlockedHeroNames, heroesBefore2027, givenHeroes, withLentHeroes, unlockedMapIds, heroesWith14Rivals, rivalsBeatenIn } from '../shared/heroUnlocks.js';
import { HERO_QUESTS, QUEST_GROUPS, activeQuests, keepOldHeroes, questState } from '../shared/heroQuests.js';
import { addGame, mergeRivals, totalPoints, levelFor } from '../shared/achievements.js';
import { RIVAL_COUNT, COMPUTER_LEVEL_BY_ID, COMPUTER_NAMES, levelSinceMerge, levelBeforeMerge } from '../shared/dailyChallenges.js';
import { tooFewForBans, draftActions, randomMarketTeam, checkMarketTeam, cheapestFill, marketGold, HERO_PRICES, MIN_PRICE, MAX_PRICE } from '../shared/maps.js';

const all = HEROES.filter((h) => h && h.draftable !== false).map((h) => h.name).sort();
assert.deepEqual([...STARTER_HEROES, ...HERO_UNLOCKS.map((u) => u.hero)].sort(), all, 'every hero once');
assert.equal(unlockedHeroNames({}).size, 8);
assert.deepEqual(HERO_UNLOCKS.filter((u) => u.rival).map((u) => u.rival), Array.from({ length: RIVAL_COUNT }, (_, i) => i + 1), 'one for each rival');
const levels = HERO_UNLOCKS.filter((u) => u.level).map((u) => u.level);
assert.deepEqual(levels, levels.map((_, i) => 2 + i), 'one for each level');

// ---- lent heroes ----
const lent = (map, names = STARTER_HEROES) => withLentHeroes(names, map);
assert.deepEqual(['skirmish', 'queen', 'grand', 'omens', 'market'].map((m) => lent(m).length), [8, 10, 14, 8, 8]);
assert.deepEqual(lent('grand').slice(8), HERO_UNLOCKS.slice(0, 6).map((u) => u.hero), 'the next to unlock');
assert.equal(withLentHeroes(all, 'grand').length, all.length);
for (const m of ['skirmish', 'queen', 'grand']) {
  assert.ok(tooFewForBans(lent(m).length, m));
  assert.ok(draftActions(m, { noBans: true }).length <= lent(m).length, m);
}
const first = (n) => [...STARTER_HEROES, ...HERO_UNLOCKS.slice(0, n - 8).map((u) => u.hero)];
assert.ok(checkMarketTeam(randomMarketTeam(first(16)), new Set(all)).ok, 'the first 16 heroes can fill a Market team');
const maps = (who) => [...unlockedMapIds(who)];
assert.deepEqual(maps({ level: 1, heroes: 8 }), ['skirmish']);
assert.deepEqual(maps({ level: 9, heroes: 13 }), ['skirmish', 'grand', 'queen']);
assert.deepEqual(maps({ level: 9, heroes: 14 }), ['skirmish', 'grand', 'queen', 'omens']);
assert.deepEqual(maps({ level: 9, heroes: 16 }), ['skirmish', 'grand', 'queen', 'omens', 'market']);

// ---- quests ask for heroes and maps that come earlier ----
const at = (name) => (STARTER_HEROES.includes(name) ? -1 : HERO_UNLOCKS.findIndex((u) => u.hero === name));
const mapAt = (id) => { const m = MAP_UNLOCKS.find((x) => x.map === id); return STARTER_MAPS.includes(id) ? -1 : m.heroes ? m.heroes - 9 : HERO_UNLOCKS.findIndex((u) => u.level === m.level); };
const late = [];
HERO_UNLOCKS.forEach((u, i) => {
  if (u.rival) return;
  const q = HERO_QUESTS[u.hero];
  assert.ok(q, `${u.hero} needs a quest`);
  (q.with || []).forEach((n) => { if (at(n) >= i) late.push(`${u.hero} asks for ${n}`); });
  if (q.map && mapAt(q.map) > i) late.push(`${u.hero} asks for ${q.map}`);
  if (q.team) {
    const have = [...STARTER_HEROES, ...HERO_UNLOCKS.slice(0, i).map((x) => x.hero)].filter((n) => QUEST_GROUPS[q.team[0]].is(HEROES.find((h) => h.name === n)));
    if (have.length < q.team[1]) late.push(`${u.hero} asks for ${q.team[1]} ${q.team[0]}, ${have.length} by then`);
  }
});
assert.deepEqual(late, []);

// ---- players from before ----
// The old rule as it was, from git.
const src = execFileSync('git', ['show', `HEAD:shared/heroUnlocks.js`], { encoding: 'utf8' });
const old = src.includes("'Palace Guard',\n];") ? await import(`data:text/javascript,${encodeURIComponent(src)}`) : null;
if (old) {
  for (const who of [{ level: 1 }, { level: 7, rivals: [1, 2, 3] }, { level: 20, rivals: [1, 4, 9], quests: { from: 4, done: ['Black Dragon', 'Elder'] } }, { level: 60, rivals: [12, 13] }]) {
    assert.deepEqual(new Set(heroesBefore2027(who)), old.unlockedHeroNames(who), JSON.stringify(who));
  }
  console.log('Kept heroes match the old rule');
}
const mid = { games: 10, wins: 6, cpu: { 1: { wins: 3 }, 2: { wins: 1 } }, quests: { from: 1, done: ['Dragonling'] } };
const kept = keepOldHeroes(mid);
assert.ok(['Palace Guard', 'Dragonling', 'Blacksmith', 'Inn Keeper'].every((n) => givenHeroes(kept).includes(n)));
assert.deepEqual(keepOldHeroes({ ...mid, wins: 60, games: 60 }).keptMaps, ['omens', 'market']);
assert.deepEqual([addGame(kept, { mode: 'cpu', won: true, cpuLevel: 1, score: 100 })].map((p) => [p.kept.length, p.keptMaps]), [[kept.kept.length, kept.keptMaps]], 'a game keeps them');
assert.ok(activeQuests(kept).every((h) => !givenHeroes(kept).includes(h)));
// A hero's card never speaks of another dragon.
HEROES.filter((h) => h.name !== 'Black Dragon').forEach((h) => assert.ok(!/Black Dragon/.test(JSON.stringify(h)), `${h.name}'s card mentions Black Dragon`));
// ---- 14 rivals became 13: Vaultmind joined Perplexa ----
// (Rock Golem was Prof. Lockte's then, so there was no quest for it.)
const of14 = (beaten, more = {}) => ({ games: 300, wins: 200, xpCarry: 0, quests: { from: 1, done: HERO_UNLOCKS.filter((u) => u.level && u.hero !== 'Rock Golem').map((u) => u.hero), foes: { Ninja: 7, Rogue: 14 } }, cpu: Object.fromEntries(beaten.map((lv) => [lv, { games: lv, wins: 1 }])), ...more });
const have = (p, level) => [...unlockedHeroNames({ level, rivals: rivalsBeatenIn(p), quests: questState(p), given: givenHeroes(p) })].sort();
for (let top = 0; top <= 14; top += 1) {
  const before = of14(Array.from({ length: top }, (_, i) => i + 1));
  const after = mergeRivals(before);
  const { level } = levelFor(totalPoints(before));
  assert.equal(totalPoints(after), totalPoints(before), 'the same XP');
  assert.deepEqual(have(after, level), [...heroesWith14Rivals({ level, rivals: rivalsBeatenIn(before), quests: before.quests })].sort(), `the same heroes, ${top} rivals beaten`);
  assert.equal(rivalsBeatenIn(after).length, top > 6 ? top - 1 : top);
  assert.equal(mergeRivals(after), after, 'once only');
}
const merged = mergeRivals(of14([6, 7, 8, 14]));
assert.deepEqual(merged.cpu, { 6: { games: 13, wins: 2 }, 7: { games: 8, wins: 1 }, 13: { games: 14, wins: 1 } });
assert.deepEqual(merged.quests.foes, { Ninja: 6, Rogue: 13 });
assert.equal(addGame({}, { mode: 'cpu', cpuLevel: 13, won: true }).cpu[13].wins, 1, 'a new player needs no change');
for (let lv = 1; lv <= RIVAL_COUNT; lv += 1) assert.equal(levelSinceMerge(levelBeforeMerge(lv)), lv);
assert.deepEqual([COMPUTER_LEVEL_BY_ID.cpu6, COMPUTER_LEVEL_BY_ID.cpu7, COMPUTER_LEVEL_BY_ID.cpu12], [6, 6, RIVAL_COUNT]);
// ---- Market prices ----
const draftable = HEROES.filter((h) => h.draftable !== false).map((h) => h.name);
assert.deepEqual(new Set(Object.keys(HERO_PRICES)), new Set(draftable), 'every hero has a price');
assert.ok(Object.values(HERO_PRICES).every((p) => p >= MIN_PRICE && p <= MAX_PRICE));
const order = [...STARTER_HEROES, ...HERO_UNLOCKS.map((u) => u.hero)];
const marketAt = MAP_UNLOCKS.find((m) => m.map === 'market').heroes;
assert.ok(cheapestFill(order.slice(0, marketAt), 7) <= 29000, 'a new Market player can do the daily gold challenge');
const bounty = order.slice(0, order.indexOf('Bounty Hunter'));
assert.ok(cheapestFill(bounty, 7) <= HERO_QUESTS['Bounty Hunter'].gold, "Bounty Hunter's quest can be done before owning him");
assert.deepEqual([marketGold(28), marketGold(28000)], [28000, 28000], 'old costs count as thousands');
for (let i = 0; i < 200; i += 1) assert.ok(checkMarketTeam(randomMarketTeam(draftable)).ok);
// A saved Market team is read back, with old hero names updated, and one that no longer fits says so.
const store = new Map();
const realStorage = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) } });
// (Bundled first, since the browser files only run through the build tool.)
const { createRequire } = await import('node:module');
const { fileURLToPath } = await import('node:url');
const esbuild = createRequire(new URL('../src/package.json', import.meta.url))('esbuild');
const bundled = await esbuild.build({ entryPoints: [fileURLToPath(new URL('../src/maps/mapSettings.js', import.meta.url))], bundle: true, write: false, format: 'esm', logLevel: 'silent', define: { 'import.meta.env': '{}' } });
const settings = await import(`data:text/javascript;base64,${Buffer.from(bundled.outputFiles[0].text).toString('base64')}`);
store.set('bv-guest-progress', JSON.stringify({ games: 60, wins: 40, heroWins: {}, kept: draftable, bought: { heroes: draftable }, keptMaps: ['market'] }));
const cheap = ['Dragon', 'Time Mage', 'Blood Golem', 'Inn Keeper', 'King', 'Green Dragon', 'Iron Golem'];
store.set('bv-market-team', JSON.stringify(cheap));
assert.deepEqual(settings.getMarketTeam(), ['Black Dragon', ...cheap.slice(1)], 'a saved team is used, under the new names');
assert.equal(settings.savedMarketTeamProblem(), null);
store.set('bv-market-team', JSON.stringify(['Stonecased King', 'Vampire', 'Werewolf', 'Fire Golem', 'Rogue', 'Warrior', 'Dragon']));
assert.equal(settings.getMarketTeam(), null);
assert.match(settings.savedMarketTeamProblem() || '', /Hero prices changed/);
// The rivals on screen match the names and levels the server uses, and games saved against the old Perplexa still play.
store.clear();
store.set('bv-rivals-beaten', JSON.stringify({ '#guest': [1, 2, 3, 4, 5, 6, 7, 8] }));
const bundle = async (file) => {
  const out = await esbuild.build({ entryPoints: [fileURLToPath(new URL(file, import.meta.url))], bundle: true, write: false, format: 'esm', logLevel: 'silent', define: { 'import.meta.env': '{}', 'import.meta.url': '"http://localhost/"' } });
  return import(`data:text/javascript;base64,${Buffer.from(out.outputFiles[0].text).toString('base64')}`);
};
const rivals = await bundle('../src/ai/computers.js');
assert.deepEqual(rivals.COMPUTERS.map((c) => [c.level, c.name, COMPUTER_LEVEL_BY_ID[c.id]]), Object.entries(COMPUTER_NAMES).map(([lv, name]) => [Number(lv), name, Number(lv)]));
assert.deepEqual([rivals.computerById('cpu6').name, rivals.computerById('cpu6').id, rivals.computerById('cpu6').level, typeof rivals.computerById('cpu6').ai.makePickDecision], ['Perplexa', 'cpu6', 6, 'function']);
const climb = await bundle('../src/ai/rivalLadder.js');
assert.deepEqual([...climb.beatenLevels()], [1, 2, 3, 4, 5, 6, 7], "a device's list of beaten rivals carries over");
if (realStorage) Object.defineProperty(globalThis, 'localStorage', realStorage); else delete globalThis.localStorage;
console.log('8-hero start: PASS');
HERO_UNLOCKS.slice(0, 15).forEach((u) => console.log(`  ${u.hero}: ${u.level ? `level ${u.level}` : `beat rival ${u.rival}`}`));
