import { executeRound } from '../src/battleEngine.js';
import { EFFECTS } from '../src/effects.js';
import { BOSSES, BOSS_SPELLS } from '../src/tower/towerLevels.js';
import { BOSS_MINIONS, createMinion } from '../src/tower/bossMinions.js';
import { HEROES } from '../src/heroes.js';
import { traceLines, drawStep, iconSpots } from '../src/battle/roundTraces.js';
import { castNotes, noteText } from '../src/battle/castNotes.js';
import { makeEmptyMain, makeReserve } from '../shared/gameLogic.js';

function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

function heroById(id, { castsBySlot = null } = {}) {
  const base = HEROES.find(h => h.id === id);
  if (!base) throw new Error(`Hero not found: ${id}`);
  const hero = clone(base);
  if (castsBySlot && hero.spells) {
    ['front', 'middle', 'back'].forEach((slot) => {
      if (!hero.spells[slot]) return;
      if (typeof castsBySlot[slot] === 'number') {
        hero.spells[slot].casts = castsBySlot[slot];
      }
    });
  }
  return hero;
}

async function testQuicknessTargetUsesPostSpendEnergy() {
  const p1Board = makeEmptyMain('p1');
  const p2Board = makeEmptyMain('p2');
  const p1Reserve = makeReserve('p1');
  const p2Reserve = makeReserve('p2');

  const priest = heroById('priestID', { castsBySlot: { front: 1, middle: 0, back: 0 } });
  const allySpirit = heroById('tetheredSpiritID', { castsBySlot: { front: 0, middle: 0, back: 0 } });
  const enemyDummy = heroById('executionerID', { castsBySlot: { front: 0, middle: 0, back: 0 } });

  // P1 front row indices: [2,5,8]
  p1Board[2].hero = priest;
  p1Board[2].currentEnergy = 3;

  p1Board[5].hero = allySpirit;
  p1Board[5].currentEnergy = 4;

  p2Board[0].hero = enemyDummy;
  p2Board[0].currentEnergy = 0;

  const logs = [];
  const result = await executeRound({
    p1Board,
    p2Board,
    p1Reserve,
    p2Reserve,
    addLog: (line) => logs.push(String(line || '')),
    priorityPlayer: 'player1',
    roundNumber: 1
  }, {
    quiet: true,
    castDelayMs: 0,
    reactionDelayMs: 0,
    postCastDelayMs: 0,
    postEffectDelayMs: 0,
    speedMultiplier: 100
  });

  const casterEffects = (result.p1Board[2]?.effects || []).map(e => e?.name).filter(Boolean);
  const allyEffects = (result.p1Board[5]?.effects || []).map(e => e?.name).filter(Boolean);
  const passed = !casterEffects.includes('Quickness') && allyEffects.includes('Quickness');

  return {
    passed,
    details: {
      casterEffects,
      allyEffects,
      casterEnergyAfter: result.p1Board[2]?.currentEnergy,
      allyEnergyAfter: result.p1Board[5]?.currentEnergy
    },
    logs
  };
}

async function testReapExecutesAlreadyAtTwoHealthWhenActivated() {
  const p1Board = makeEmptyMain('p1');
  const p2Board = makeEmptyMain('p2');
  const p1Reserve = makeReserve('p1');
  const p2Reserve = makeReserve('p2');

  const reaper = heroById('reaperID', { castsBySlot: { front: 0, middle: 1, back: 0 } });
  const enemyTarget = heroById('priestID', { castsBySlot: { front: 0, middle: 0, back: 0 } });

  // P1 middle row indices: [1,4,7]
  p1Board[1].hero = reaper;
  p1Board[1].currentEnergy = 2;

  p2Board[0].hero = enemyTarget;
  p2Board[0].currentHealth = 2;
  p2Board[0].currentEnergy = 0;

  const logs = [];
  const result = await executeRound({
    p1Board,
    p2Board,
    p1Reserve,
    p2Reserve,
    addLog: (line) => logs.push(String(line || '')),
    priorityPlayer: 'player1',
    roundNumber: 1
  }, {
    quiet: true,
    castDelayMs: 0,
    reactionDelayMs: 0,
    postCastDelayMs: 0,
    postEffectDelayMs: 0,
    speedMultiplier: 100
  });

  const enemyTile = result.p2Board[0];
  const passed = !!enemyTile && (enemyTile._dead === true || Number(enemyTile.currentHealth || 0) <= 0);

  return {
    passed,
    details: {
      enemyDead: enemyTile?._dead,
      enemyHealthAfter: enemyTile?.currentHealth,
      enemyEffectsAfter: (enemyTile?.effects || []).map(e => e?.name).filter(Boolean)
    },
    logs
  };
}

// Fire Golem's Smolder burns whoever targets it; that Burn is Fire Golem's, so
// removing it with Exorcism damages Fire Golem, not the burned hero.
async function testSmolderBurnBelongsToItsOwner() {
  const run = async (withMonk) => {
    const p1Board = makeEmptyMain('p1');
    const p2Board = makeEmptyMain('p2');
    const none = { front: 0, middle: 0, back: 0 };
    p1Board[2].hero = heroById('executionerID', { castsBySlot: { ...none, front: 1 } });
    p1Board[2].currentEnergy = 9;
    p1Board[2].currentSpeed = 9;
    p1Board[2].hero.speed = 9;
    p1Board[4].hero = heroById('monkID', { castsBySlot: { ...none, middle: withMonk ? 1 : 0 } });
    p1Board[4].currentEnergy = 9;
    p1Board[4].hero.speed = 1;
    p2Board[0].hero = heroById('fireGolemID', { castsBySlot: none });
    p2Board[0].currentEnergy = 0;
    let burn = null;
    const result = await executeRound({
      p1Board, p2Board, p1Reserve: makeReserve('p1'), p2Reserve: makeReserve('p2'), addLog: () => {}, priorityPlayer: 'player1', roundNumber: 1
    }, {
      quiet: true, castDelayMs: 0, reactionDelayMs: 0, postCastDelayMs: 0, postEffectDelayMs: 0, speedMultiplier: 100,
      onStep: (st) => { const b = (st.p1Board[2].effects || []).find(e => e && e.name === 'Burn'); if (b) burn = { by: b.by && b.by.name, hero: b.appliedByHeroId, board: b.appliedByBoardName }; }
    });
    return { burn, golem: result.p2Board[0].currentHealth, attacker: result.p1Board[2].currentHealth, burned: (result.p1Board[2].effects || []).some(e => e && e.name === 'Burn') };
  };
  const plain = await run(false);
  const exorcised = await run(true);
  const pass = plain.burned && plain.burn.hero === 'fireGolemID' && plain.burn.by === 'Fire Golem'
    && !exorcised.burned && exorcised.golem === plain.golem - 4 && exorcised.attacker === plain.attacker;
  return { passed: pass, details: { plain, exorcised } };
}

// Inn Keeper: Herbs (front) heals him 2 for each negative effect removed; a quest's
// killing blow gives Iron Forge and Energy equal to Speed, and no healing.
async function testInnKeeperSpells() {
  const run = async (setup) => {
    const s = { p1Board: makeEmptyMain('p1'), p2Board: makeEmptyMain('p2'), p1Reserve: makeReserve('p1'), p2Reserve: makeReserve('p2') };
    const steps = [];
    setup(s);
    const result = await executeRound({ ...s, priorityPlayer: 'player1', roundNumber: 2 }, {
      quiet: true, castDelayMs: 0, reactionDelayMs: 0, postCastDelayMs: 0, postEffectDelayMs: 0, speedMultiplier: 100,
      onStep: (step) => { if (step.lastAction) steps.push(step.lastAction); }
    });
    return { result, steps };
  };
  const none = { front: 0, middle: 0, back: 0 };
  const weak = () => ({ ...EFFECTS.Weaken, kind: 'debuff', duration: 5 });
  const still = () => ({ ...heroById('executionerID', { castsBySlot: none }), speed: 0, allowZeroSpeed: true, armor: 0 });
  const herbs = async (debuffs) => {
    const { result } = await run((s) => {
      const innKeeper = heroById('innKeeperID', { castsBySlot: { front: 1, middle: 0, back: 0 } });
      Object.assign(s.p1Board[2], { hero: innKeeper, currentHealth: 3, currentEnergy: 0 });
      [5, 8].forEach((i, n) => Object.assign(s.p1Board[i], { hero: { ...heroById('executionerID', { castsBySlot: none }), speed: 0, allowZeroSpeed: true }, currentHealth: 5, currentEnergy: 0, effects: n < debuffs ? [weak()] : [] }));
      Object.assign(s.p2Board[0], { hero: { ...heroById('executionerID', { castsBySlot: none }), speed: 0, allowZeroSpeed: true }, currentEnergy: 0 });
    });
    return { innKeeper: result.p1Board[2].currentHealth, allies: [5, 8].map((i) => result.p1Board[i].currentHealth), left: [5, 8].reduce((n, i) => n + result.p1Board[i].effects.filter((e) => e.kind === 'debuff').length, 0) };
  };
  // Werewolf in the back row: Maul costs 6, hits the lowest Health and heals him 2.
  const quest = async (foeHealth, energy) => {
    const { result, steps } = await run((s) => {
      Object.assign(s.p1Board[0], { hero: heroById('werewolfID'), currentHealth: 9, currentEnergy: energy, effects: [{ ...EFFECTS.GiveAQuest }] });
      Object.assign(s.p2Board[0], { hero: still(), currentHealth: foeHealth, currentEnergy: 0 });
      Object.assign(s.p2Board[7], { hero: { ...still(), health: 60 }, currentHealth: 60, currentEnergy: 0 });
    });
    const t = result.p1Board[0];
    return { health: t.currentHealth, speed: t.currentSpeed, energy: t.currentEnergy, forges: t.effects.filter((e) => e.name === 'Iron Forge').length, mauls: steps.filter((a) => a.type === 'cast').length, shown: steps.filter((a) => a.type === 'energyIncrement' && a.effectName === 'Give A Quest').map((a) => a.amount) };
  };
  const two = await herbs(2);
  const zero = await herbs(0);
  const kill = await quest(1, 3);
  const again = await quest(1, 6);
  const noKill = await quest(50, 3);
  const rows = HEROES.find((h) => h.id === 'innKeeperID').spells;
  const passed = rows.front.id === 'herbs' && rows.back.id === 'giveAQuest'
    && two.innKeeper === 7 && two.left === 0 && two.allies.every((h) => h === 5) && zero.innKeeper === 3
    && kill.forges === 1 && kill.health === 11 && kill.mauls === 1 && kill.energy === 3 && kill.shown.join() === '3'
    && again.mauls === 2 && again.forges === 1
    && noKill.forges === 0 && noKill.energy === 0 && noKill.shown.length === 0;
  return { passed, details: { two, zero, kill, again, noKill } };
}

// Time Mage: Time Warp also deals 3 Attack Power, Energy Blast 2.
async function testTimeMageDamage() {
  const cast = async (index, slot, armor) => {
    const s = { p1Board: makeEmptyMain('p1'), p2Board: makeEmptyMain('p2'), p1Reserve: makeReserve('p1'), p2Reserve: makeReserve('p2') };
    const only = { front: 0, middle: 0, back: 0, [slot]: 1 };
    Object.assign(s.p1Board[index], { hero: heroById('timeMageID', { castsBySlot: only }), currentEnergy: 0 });
    Object.assign(s.p2Board[0], { hero: { ...heroById('werewolfID', { castsBySlot: { front: 0, middle: 0, back: 0 } }), armor }, currentHealth: 18, currentEnergy: slot === 'back' ? 3 : 0, currentArmor: armor });
    const first = [];
    await executeRound({ ...s, priorityPlayer: 'player1', roundNumber: 2 }, { quiet: true, castDelayMs: 0, reactionDelayMs: 0, postCastDelayMs: 0, postEffectDelayMs: 0, speedMultiplier: 100,
      onStep: (step) => { if (step.lastAction) first.push([step.lastAction, step.p2Board[0].currentHealth, step.p2Board[0].currentEnergy, step.p2Board[0].currentSpeed]); } });
    const last = first[first.length - 1];
    return { health: last[1], energy: last[2], speed: last[3] };
  };
  const warp = await cast(2, 'front', 0);
  const warpArmor = await cast(2, 'front', 2);
  const blast = await cast(0, 'back', 0);
  const passed = HEROES.find((h) => h.id === 'timeMageID').health === 9 && warp.health === 15 && warp.speed === 1 && warpArmor.health === 17 && warpArmor.speed === 1 && blast.health === 16 && blast.speed === 3;
  return { passed, details: { warp, warpArmor, blast } };
}

// Green Dragon: Gale deals 3 Attack Power to the frontmost enemy in each column,
// measured before the push, and the damage follows the heroes as they move back.
async function testGreenDragonGale() {
  const none = { front: 0, middle: 0, back: 0 };
  // player 2's tiles by column, front to back: 6,7,8 / 3,4,5 / 0,1,2.
  const gale = async (place, extra = {}) => {
    const s = { p1Board: makeEmptyMain('p1'), p2Board: makeEmptyMain('p2'), p1Reserve: makeReserve('p1'), p2Reserve: makeReserve('p2') };
    Object.assign(s.p1Board[2], { hero: heroById('greenDragonID', { castsBySlot: { front: 1, middle: 0, back: 0 } }), currentHealth: 20, currentEnergy: 3 });
    place.forEach(([index, tag, armor = 0, health = 10]) => Object.assign(s.p2Board[index], {
      hero: { ...heroById('executionerID', { castsBySlot: none }), tag, speed: 0, allowZeroSpeed: true, armor, health: 10 }, currentHealth: health, currentArmor: armor, currentEnergy: 0, effects: extra[tag] || []
    }));
    const steps = [];
    const result = await executeRound({ ...s, priorityPlayer: 'player1', roundNumber: 2 }, { quiet: true, castDelayMs: 0, reactionDelayMs: 0, postCastDelayMs: 0, postEffectDelayMs: 0, speedMultiplier: 100,
      onStep: (step) => { if (step.lastAction) steps.push({ a: step.lastAction, b: step.p2Board.map((t) => t?.hero && { tag: t.hero.tag, health: t.currentHealth, dead: !!t._dead }) }); } });
    const from = steps.findIndex((x) => x.a.type === 'cast' && x.a.spellId === 'gale');
    const stop = steps.findIndex((x, i) => i > from && (x.a.spellId === 'basicAttack' || (x.a.type === 'preCast')));
    const after = steps.slice(from, stop < 0 ? undefined : stop);
    const pulses = after.filter((x) => x.a.type === 'effectPulse' && x.a.action === 'damage').map((x) => `${x.b[x.a.target.index]?.tag}:${x.a.amount}`).sort();
    const named = (steps[from]?.a.results || []).map((r) => steps[from].b[r.target.index]?.tag).sort();
    return { where: Object.fromEntries(result.p2Board.map((t, i) => [t?.hero?.tag, i]).filter(([t]) => t)), pulses, named };
  };
  const mixed = await gale([[6, 'A'], [7, 'B'], [3, 'C'], [2, 'D', 1], [1, 'E']]);
  const full = await gale([[6, 'A'], [3, 'B'], [0, 'C'], [7, 'D'], [4, 'E'], [1, 'F'], [8, 'G'], [5, 'H'], [2, 'I']]);
  const armored = await gale([[6, 'A', 1], [7, 'B']]);
  const killed = await gale([[6, 'A', 0, 2], [7, 'B']]);
  // A shackled front hero stays put, and still takes the damage.
  const shackled = await gale([[6, 'A'], [7, 'B']], { A: [{ ...EFFECTS.Shackle }] });
  const dragon = HEROES.find((h) => h.id === 'greenDragonID');
  const passed = dragon.health === 20 && dragon.spells.front.casts === 2 && dragon.spells.middle.cost === 2
    && mixed.pulses.join() === 'A:3,C:3,E:3' && mixed.named.join() === 'A,B,C,D,E'
    && JSON.stringify(mixed.where) === JSON.stringify({ E: 1, D: 2, C: 5, A: 7, B: 8 })
    && full.pulses.join() === 'A:3,B:3,C:3'
    && armored.pulses.join() === 'A:2' && killed.pulses.length === 1 && killed.pulses[0].startsWith('A:')
    && shackled.pulses.join() === 'A:3' && shackled.where.A === 6 && shackled.where.B === 8;
  return { passed, details: { mixed, armored, killed, shackled } };
}

// King: Benevolence (middle) gives each adjacent ally 1 Energy; Superiority (back)
// deals 3, or 7 when the target has more Health than he does.
async function testKingSpells() {
  const none = { front: 0, middle: 0, back: 0 };
  const still = (health) => ({ ...heroById('executionerID', { castsBySlot: none }), speed: 0, allowZeroSpeed: true, armor: 0, health });
  const cast = async (spellId, slot, kingAt, allies, foeHealth, kingHealth = 10) => {
    const s = { p1Board: makeEmptyMain('p1'), p2Board: makeEmptyMain('p2'), p1Reserve: makeReserve('p1'), p2Reserve: makeReserve('p2') };
    Object.assign(s.p1Board[kingAt], { hero: heroById('kingID', { castsBySlot: { ...none, [slot]: 1 } }), currentHealth: kingHealth, currentEnergy: 4 });
    allies.forEach((i) => Object.assign(s.p1Board[i], { hero: still(9), currentHealth: 9, currentEnergy: 0 }));
    Object.assign(s.p2Board[0], { hero: still(foeHealth), currentHealth: foeHealth, currentEnergy: 0 });
    const steps = [];
    await executeRound({ ...s, priorityPlayer: 'player1', roundNumber: 2 }, { quiet: true, castDelayMs: 0, reactionDelayMs: 0, postCastDelayMs: 0, postEffectDelayMs: 0, speedMultiplier: 100, onStep: (step) => { if (step.lastAction) steps.push(step); } });
    const from = steps.findIndex((x) => x.lastAction.type === 'cast' && x.lastAction.spellId === spellId);
    const next = steps.findIndex((x, i) => i > from && x.lastAction.type === 'preCast');
    const mine = steps.slice(from, next < 0 ? undefined : next);
    return {
      energy: mine.filter((x) => x.lastAction.type === 'effectPulse' && x.lastAction.action === 'energy').map((x) => `${x.lastAction.target.index}:${x.lastAction.amount}`).sort(),
      left: allies.map((i) => mine[mine.length - 1].p1Board[i].currentEnergy),
      damage: mine.filter((x) => x.lastAction.type === 'effectPulse' && x.lastAction.action === 'damage').map((x) => x.lastAction.amount)
    };
  };
  const give = await cast('benevolence', 'middle', 4, [1, 3, 5, 8, 0], 30);
  const alone = await cast('benevolence', 'middle', 4, [0], 30);
  const bigger = await cast('superiority', 'back', 0, [], 11);
  const same = await cast('superiority', 'back', 0, [], 10);
  const passed = HEROES.find((h) => h.id === 'kingID').health === 10 && give.energy.join() === '1:1,3:1,5:1' && give.left.join() === '1,1,1,0,0' && alone.energy.length === 0
    && bigger.damage.join() === '7' && same.damage.join() === '3';
  return { passed, details: { give, alone, bigger, same } };
}

// Black Dragon: 18 Health; Dragon Fangs 10, Dragon's Claw 6, Fire Breath 6 to the column plus Burn; all cost 2.
async function testDragonSpells() {
  const none = { front: 0, middle: 0, back: 0 };
  const cast = async (index, slot, energy) => {
    const s = { p1Board: makeEmptyMain('p1'), p2Board: makeEmptyMain('p2'), p1Reserve: makeReserve('p1'), p2Reserve: makeReserve('p2') };
    Object.assign(s.p1Board[index], { hero: heroById('dragonID', { castsBySlot: { ...none, [slot]: 1 } }), currentEnergy: energy });
    // player 2's column facing tiles 0-2 of player 1 is 0,1,2 or its mirror; fill every tile so the column is always full.
    for (let i = 0; i < 9; i++) Object.assign(s.p2Board[i], { hero: { ...heroById('executionerID', { castsBySlot: none }), speed: 0, allowZeroSpeed: true, armor: 0, health: 20 }, currentHealth: 20, currentArmor: 0, currentEnergy: 0 });
    const steps = [];
    await executeRound({ ...s, priorityPlayer: 'player1', roundNumber: 2 }, { quiet: true, castDelayMs: 0, reactionDelayMs: 0, postCastDelayMs: 0, postEffectDelayMs: 0, speedMultiplier: 100, onStep: (step) => { if (step.lastAction) steps.push(step); } });
    const from = steps.findIndex((x) => x.lastAction.type === 'cast' && x.lastAction.spellId === HEROES.find((h) => h.id === 'dragonID').spells[slot].id);
    const next = steps.findIndex((x, i) => i > from && x.lastAction.type === 'preCast');
    const mine = steps.slice(from, next < 0 ? undefined : next);
    const end = mine[mine.length - 1].p2Board;
    return { damage: mine.filter((x) => x.lastAction.type === 'effectPulse' && x.lastAction.action === 'damage').map((x) => x.lastAction.amount), burning: end.filter((t) => (t.effects || []).some((e) => e.name === 'Burn')).length };
  };
  const fangs = await cast(2, 'front', 2);
  const claw = await cast(1, 'middle', 2);
  const breath = await cast(0, 'back', 2);
  const passed = HEROES.find((h) => h.id === 'dragonID').health === 18 && Object.values(HEROES.find((h) => h.id === 'dragonID').spells).every((x) => x.cost === 2)
    && fangs.damage.join() === '10' && claw.damage.join() === '6'
    && breath.damage.join() === '6,6,6' && breath.burning === 3;
  return { passed, details: { fangs, claw, breath } };
}

// The Tower's own versions of hero spells keep their numbers when the heroes change,
// and no boss or minion casts the hero version.
function testTowerKeepsItsOwnSpells() {
  const { towerEmberBreath: breath, towerWhelpsClaw: claw, towerElderGale: gale } = BOSS_SPELLS;
  const ids = JSON.stringify([BOSSES, Object.values(BOSS_MINIONS).flat().map((t) => createMinion(t, 5))]).match(/"id":"[^"]+"/g).map((x) => x.slice(6, -1));
  const heroOnes = ids.filter((id) => ['fireBreath', 'dragonsClaw', 'dragonFangs', 'gale'].includes(id));
  const passed = breath.spec.formula.value === 4 && claw.spec.formula.value === 3 && !gale.spec.formula && gale.spec.post.moveAllBack
    && ['towerEmberBreath', 'towerWhelpsClaw', 'towerElderGale'].every((id) => ids.includes(id)) && heroOnes.length === 0;
  return { passed, details: { heroOnes } };
}

// The lines left on the board: how each spell is marked, what it raised, and
// where a shot that hits nobody ends.
// The battle log says what got in a spell's way.
async function testCastNotes() {
  const play = async (id, slot, tile, foes) => {
    const p1Board = makeEmptyMain('p1'), p2Board = makeEmptyMain('p2');
    const quietHero = (h) => Object.assign(heroById(h, { castsBySlot: { front: 0, middle: 0, back: 0 } }), { speed: 0, passives: [] });
    p1Board[tile].hero = heroById(id, { castsBySlot: { front: 0, middle: 0, back: 0, [slot]: 1 } });
    p1Board[tile].currentEnergy = 9;
    foes.forEach(([i, hero, effect, armor]) => {
      p2Board[i].hero = quietHero(hero);
      if (armor != null) p2Board[i].hero.armor = armor;
      if (effect) p2Board[i].effects = [clone(effect)];
    });
    let notes = null;
    await executeRound({ p1Board, p2Board, p1Reserve: makeReserve('p1'), p2Reserve: makeReserve('p2'), addLog: () => {}, priorityPlayer: 'player1', roundNumber: 1 }, {
      quiet: true, castDelayMs: 0, reactionDelayMs: 0, postCastDelayMs: 0, speedMultiplier: 100, rowBasicAttackWhenSlotEmpty: false,
      onStep: (st) => {
        const a = st.lastAction || {};
        if (a.type !== 'cast' || notes) return;
        const tileAt = (t) => { const b = String(t.boardName || t.board); return b.startsWith('p1') ? st.p1Board[t.index] : st.p2Board[t.index]; };
        notes = castNotes(a, (t) => ({ name: t.heroName || tileAt(t).hero.name }), tileAt).map(noteText).join('; ');
      },
    });
    return notes;
  };
  const details = {
    blocked: await play('alchemistID', 'back', 0, [[0, 'jesterID', EFFECTS.Defend], [1, 'knightID']]),
    armor: await play('axemanID', 'middle', 1, [[0, 'knightID', null, 40]]),
    missed: await play('axemanID', 'middle', 7, [[3, 'knightID']]),
    shield: await play('axemanID', 'middle', 1, [[0, 'knightID', EFFECTS.VoidShield, 0]]),
    clear: await play('axemanID', 'middle', 1, [[0, 'knightID', null, 0]]),
  };
  const want = {
    blocked: "Blocked by Jester's Defend; Knight was safe behind the block",
    armor: 'Knight took no damage: Armor stopped all of it',
    missed: 'Nobody was in the way',
    shield: 'Void Shield took 1 off what Knight took',
    clear: '',
  };
  return { passed: Object.keys(want).every((k) => details[k] === want[k]), details };
}

async function testRoundTraces() {
  const play = async (id, slot, tile, foes, health) => {
    const p1Board = makeEmptyMain('p1'), p2Board = makeEmptyMain('p2');
    p1Board[tile].hero = heroById(id, { castsBySlot: { front: 0, middle: 0, back: 0, [slot]: 1 } });
    p1Board[tile].hero.speed = 0;
    p1Board[tile].currentEnergy = 9;
    if (health) p1Board[tile].currentHealth = health;
    foes.forEach((i) => { p2Board[i].hero = heroById('knightID', { castsBySlot: { front: 0, middle: 0, back: 0 } }); p2Board[i].hero.speed = 0; });
    let list = [], landing = null, before = null, id0 = 0, move = null;
    await executeRound({ p1Board, p2Board, p1Reserve: makeReserve('p1'), p2Reserve: makeReserve('p2'), addLog: () => {}, priorityPlayer: 'player1', roundNumber: 1 }, {
      quiet: true, castDelayMs: 0, reactionDelayMs: 0, postCastDelayMs: 0, speedMultiplier: 100, rowBasicAttackWhenSlotEmpty: false,
      onStep: (st) => {
        const step = { ...st.lastAction, state: structuredClone({ p1Main: st.p1Board, p2Main: st.p2Board }) };
        ({ list, open: landing } = drawStep(list, landing, { step, lines: traceLines(step), id: ++id0, before }));
        if (step.type === 'cast' && step.spellId !== 'basicAttack' && move == null) move = id0;
        before = step.state;
      },
    });
    return ((list.find((t) => t.id === move) || {}).lines || []).map((l) => [l.to, l.mark || '', l.miss ? 'miss' : '', (l.stats || []).join('+')].join(' ').trim().replace(/ +/g, ' ')).sort();
  };
  const details = {
    hit: await play('axemanID', 'middle', 1, [1, 2, 3]),
    missed: await play('axemanID', 'middle', 7, [1, 3]),
    column: await play('lancerID', 'middle', 4, [3, 5, 0]),
    row: await play('warriorID', 'middle', 4, [1, 4, 5]),
    board: await play('fireMageID', 'back', 0, [1, 5]),
    cone: await play('iceMageID', 'front', 2, [0, 4, 8]),
    bomb: await play('fireMageID', 'front', 2, [0, 3]),
    toss: await play('alchemistID', 'back', 0, [0, 1, 2]),
    drain: await play('demonID', 'front', 2, [3], 3),
  };
  // The spots fill in the order things hit: an arrow, a dagger and the skull it
  // earned. A spell that only placed an effect, and a small effect hit, take none.
  const foe = (mark, more) => [{ from: 'p1:1', to: 'p2:4', kind: 'enemy', mark, ...more }];
  details.spots = Object.values(iconSpots([
    { id: 1, lines: foe('arrow') },
    { id: 2, lines: foe('dagger', { fx: [{ id: 'a', bad: true }] }) },
    { id: 3, lines: foe(undefined), mini: true },
    { id: 4, lines: foe('dagger', { fx: [{ id: 'b', bad: true }], hurt: true, killed: true }) },
  ]));
  // Defend blocks projectiles and columns: nothing is hit, the shot still shows.
  const blocked = (type) => traceLines({ type: 'cast', caster: { boardName: 'p1Board', index: 7 }, results: [], why: { aim: { targets: [{ type, side: 'enemy', board: 'p2', picked: [{ board: 'p2', index: 4 }], col: 1 }] } } }).map((l) => `${l.to} ${l.mark}${l.miss ? ' miss' : ''}`).join();
  details.blocked = [blocked('projectile'), blocked('column')];
  const passed = JSON.stringify(details) === JSON.stringify({
    hit: ['p2:1 arrow'], missed: ['p2:8 arrow miss'], column: ['p2:3 lance', 'p2:5 lance'], row: ['p2:1 scythe', 'p2:4 scythe'], board: ['p2:1 blast', 'p2:5 blast'], cone: ['p2:0 blast', 'p2:4 blast'],
    bomb: ['p2:0 arrow', 'p2:3 blast'], toss: ['p2:0 arrow', 'p2:1 blast'], drain: ['p1:2 health', 'p2:3 dagger'],
    spots: [{ icon: 0 }, {}, {}, { icon: 1, skull: 2 }],
    blocked: ['p2:4 arrow', 'p2:5 lance miss'],
  });
  return { passed, details };
}

async function main() {
  const quickness = await testQuicknessTargetUsesPostSpendEnergy();
  const reap = await testReapExecutesAlreadyAtTwoHealthWhenActivated();

  const smolder = await testSmolderBurnBelongsToItsOwner();

  const innKeeper = await testInnKeeperSpells();

  const timeMage = await testTimeMageDamage();

  const gale = await testGreenDragonGale();

  const king = await testKingSpells();

  const dragon = await testDragonSpells();

  const tower = testTowerKeepsItsOwnSpells();

  const lines = await testRoundTraces();
  const notes = await testCastNotes();

  const allPassed = quickness.passed && reap.passed && smolder.passed && innKeeper.passed && timeMage.passed && gale.passed && king.passed && dragon.passed && tower.passed && lines.passed && notes.passed;

  console.log('Quickness post-spend targeting:', quickness.passed ? 'PASS' : 'FAIL');
  console.log('  Details:', JSON.stringify(quickness.details));

  console.log('Reap executes at <=2 when activated:', reap.passed ? 'PASS' : 'FAIL');
  console.log('  Details:', JSON.stringify(reap.details));

  console.log('Smolder Burn belongs to Fire Golem:', smolder.passed ? 'PASS' : 'FAIL');
  console.log('  Details:', JSON.stringify(smolder.details));

  console.log('Inn Keeper Herbs and Quest:', innKeeper.passed ? 'PASS' : 'FAIL');
  console.log('  Details:', JSON.stringify(innKeeper.details));

  console.log('Black Dragon Health and damage:', dragon.passed ? 'PASS' : 'FAIL');
  console.log('  Details:', JSON.stringify(dragon.details));

  console.log('Tower keeps its own spells:', tower.passed ? 'PASS' : 'FAIL');
  console.log('  Details:', JSON.stringify(tower.details));

  console.log('Time Mage damage:', timeMage.passed ? 'PASS' : 'FAIL');
  console.log('  Details:', JSON.stringify(timeMage.details));

  console.log('Green Dragon Gale:', gale.passed ? 'PASS' : 'FAIL');
  console.log('  Details:', JSON.stringify(gale.details));

  console.log('King Benevolence and Superiority:', king.passed ? 'PASS' : 'FAIL');
  console.log('  Details:', JSON.stringify(king.details));

  console.log('Round lines and marks:', lines.passed ? 'PASS' : 'FAIL');
  console.log('  Details:', JSON.stringify(lines.details));

  console.log('What changed a spell, in the log:', notes.passed ? 'PASS' : 'FAIL');
  console.log('  Details:', JSON.stringify(notes.details));

  if (!allPassed) {
    console.log('\n--- Debug excerpts ---');
    if (!quickness.passed) {
      console.log('[Quickness]');
      quickness.logs.slice(-20).forEach(l => console.log(l));
    }
    if (!reap.passed) {
      console.log('[Reap]');
      reap.logs.slice(-20).forEach(l => console.log(l));
    }
    process.exit(1);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
