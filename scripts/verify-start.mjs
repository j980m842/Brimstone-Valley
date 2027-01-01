// Checks the 8-hero start: who unlocks when, the heroes lent to fill a bigger
// map, that no quest needs something the player can't have yet, and that
// players from the 14-hero start keep their heroes.
//   node scripts/verify-start.mjs
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { HEROES } from '../src/heroes.js';
import { STARTER_HEROES, HERO_UNLOCKS, MAP_UNLOCKS, STARTER_MAPS, unlockedHeroNames, heroesBefore2027, givenHeroes, withLentHeroes, unlockedMapIds } from '../shared/heroUnlocks.js';
import { HERO_QUESTS, QUEST_GROUPS, activeQuests, keepOldHeroes } from '../shared/heroQuests.js';
import { addGame } from '../shared/achievements.js';
import { RIVAL_COUNT } from '../shared/dailyChallenges.js';
import { tooFewForBans, draftActions, randomMarketTeam, checkMarketTeam } from '../shared/maps.js';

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
console.log('8-hero start: PASS');
HERO_UNLOCKS.slice(0, 15).forEach((u) => console.log(`  ${u.hero}: ${u.level ? `level ${u.level}` : `beat rival ${u.rival}`}`));
