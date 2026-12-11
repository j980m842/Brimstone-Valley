// Checks battle step patching (shared/statePatch.js): every board the client
// rebuilds from patches must equal the full snapshot the server would have
// sent, including after a missed step and resync.
import assert from 'node:assert/strict';
import {
  applyPatch, cloneForWire, createStepDecoder, createStepEncoder, diffState, toWireJson,
} from './shared/statePatch.js';
import { makeEmptyMain, makeReserve, processMove } from './shared/gameLogic.js';
import { HEROES } from './src/heroes.js';

// --- Edge cases -----------------------------------------------------------
const roundTrip = (a, b) => {
  const ops = diffState(a, b);
  const rebuilt = applyPatch(JSON.parse(JSON.stringify(a)), JSON.parse(JSON.stringify(ops)));
  assert.deepEqual(rebuilt, b);
  return ops;
};
assert.equal(roundTrip({ a: 1 }, { a: 1 }).length, 0, 'identical -> no ops');
roundTrip({ a: 1, b: { c: [1, 2, 3] } }, { a: 2, b: { c: [1, 5, 3] } });
roundTrip({ list: [1, 2] }, { list: [1, 2, 3] });
roundTrip({ x: { y: 1 }, gone: true }, { x: null, added: { z: [] } });
roundTrip({ x: null }, { x: { deep: { er: 1 } } });
roundTrip([1, { a: 1 }], [1, { a: 2 }]);
roundTrip({ v: 'str' }, { v: 0 });
const polluted = roundTrip({}, JSON.parse('{"__proto__": {"polluted": 1}}'));
assert.equal({}.polluted, undefined, 'no prototype pollution');
assert.equal(polluted.length, 1);
assert.throws(() => applyPatch({}, [[['missing', 'deep'], 1]]), /missing path/);
// Key order must match exactly, not just values.
const sameOrder = (a, b) => assert.equal(JSON.stringify(applyPatch(JSON.parse(JSON.stringify(a)), diffState(a, b))), JSON.stringify(b));
sameOrder({ a: 1, b: 2 }, { b: 2, a: 1 });
sameOrder({ a: 1, b: 2 }, { a: 1, c: 3, b: 2 });
sameOrder({ a: 1, b: 2, c: 3 }, { a: 1, c: 3, d: 4 });
sameOrder({ t: { x: 1, y: 2 } }, { t: { y: 2, x: 5 } });
assert.deepEqual(toWireJson({ a: undefined, b: NaN, c: () => 1 }), { b: null });

// --- Replay real battles --------------------------------------------------
const draftable = HEROES.filter((h) => h && h.draftable !== false);
const pick = (n) => [...draftable].sort(() => Math.random() - 0.5).slice(0, n).map((h) => JSON.parse(JSON.stringify(h)));
const mute = async (fn) => {
  const { log, warn } = console;
  console.log = () => {}; console.warn = () => {};
  try { return await fn(); } finally { console.log = log; console.warn = warn; }
};

async function draftedState() {
  let state = {
    phase: 'draft', step: 0, roundNumber: 0, gameMode: 'classic', priorityPlayer: 'player1', bans: [],
    availableHeroes: pick(14),
    p1Main: makeEmptyMain('player1'), p1Reserve: makeReserve('player1'),
    p2Main: makeEmptyMain('player2'), p2Reserve: makeReserve('player2'),
  };
  for (const player of ['player1', 'player2']) {
    const slots = [0, 1, 2, 3, 4, 5, 6, 7, 8].sort(() => Math.random() - 0.5).slice(0, 5);
    for (let i = 0; i < 7; i += 1) {
      const hero = state.availableHeroes[0];
      const main = i < 5;
      state = await mute(() => processMove(state, {
        type: 'draftHero', hero, player, tileIndex: main ? slots[i] : i - 5, tileType: main ? 'main' : 'reserve',
      }));
    }
  }
  return mute(() => processMove(state, { type: 'startBattle' }));
}

const GAMES = Number(process.env.STATE_PATCH_GAMES || 8);
let checked = 0, patched = 0, fullBytes = 0, sentBytes = 0, resyncs = 0;
for (let g = 0; g < GAMES; g += 1) {
  let state = await draftedState();
  const encoder = createStepEncoder();
  const decoder = createStepDecoder();
  for (let round = 0; round < 30; round += 1) {
    const res = await mute(() => processMove(state, { type: 'startRound', speedMultiplier: 100000 }, null, { returnSteps: true }));
    state = res.state;
    const steps = res.steps || [];
    // Drop one mid-round step in odd games to exercise resync.
    const dropAt = g % 2 === 1 && steps.length > 4 ? Math.floor(steps.length / 2) : -1;
    steps.forEach((raw, i) => {
      const wire = cloneForWire({ ...raw, matchId: 'm' });
      const expected = toWireJson(wire.state);
      const encoded = encoder.encode(wire, { full: i === 0 });
      const onWire = JSON.stringify(encoded);
      fullBytes += JSON.stringify(wire).length;
      sentBytes += onWire.length;
      if (encoded.statePatch) patched += 1;
      if (i === dropAt) return; // client never receives this one
      const { step, needsResync } = decoder.decode(JSON.parse(onWire));
      if (needsResync) {
        resyncs += 1;
        assert.equal(step.state, undefined);
        decoder.acceptSnapshot(JSON.parse(JSON.stringify(encoder.latest())));
        return;
      }
      if (expected !== undefined) {
        assert.equal(JSON.stringify(step.state), JSON.stringify(expected), `game ${g} round ${round} step ${i} (${raw.type})`);
        checked += 1;
      }
      const { state: _s, snapId: _id, ...restOut } = step;
      const { state: _w, ...restWire } = JSON.parse(JSON.stringify(wire));
      assert.deepEqual(restOut, restWire, 'action fields unchanged');
    });
    if (steps.some((s) => s && s.winner) || res.state?.lastAction?.winner) break;
  }
}

assert.ok(checked > 100, `expected many checked steps, got ${checked}`);
assert.ok(patched > checked / 2, 'most steps should be patches');
if (GAMES > 1) assert.ok(resyncs > 0, 'resync path exercised');
console.log(`state patch OK: ${checked} rebuilt boards matched, ${resyncs} resyncs, `
  + `${(fullBytes / 1e6).toFixed(1)} MB -> ${(sentBytes / 1e6).toFixed(2)} MB uncompressed (${(100 - (sentBytes / fullBytes) * 100).toFixed(1)}% smaller)`);
