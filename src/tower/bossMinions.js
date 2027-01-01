// The minions each Tower boss fights with. A boss starts with its board
// filled, and between rounds calls new ones for those that fell, so there are
// always 3 to 5 enemies to play around until the boss itself is down.
//
// Minions work like Necromancer's Skeleton: weak, but with stats and a spell
// in every row, they take up a tile, and they leave no corpse.
// Pure data and rules (no browser code), so battles can be simulated.

// row: where it likes to stand. health / armor / speed are at the first boss;
// later bosses' minions are sturdier (minionStats).
// spells: [id, energy cost, casts] for front, middle, back.
const MINIONS = {
  imp: { name: 'Imp', row: 'front', health: 6, armor: 0, speed: 3, spells: [['siphon', 3, 5], ['curse', 3, 5], ['acid', 3, 4]] },
  hellhound: { name: 'Hellhound', row: 'front', health: 7, armor: 1, speed: 2, spells: [['wolfClaw', 2, 6], ['towerEmberBreath', 3, 4], ['howl', 2, 4]] },
  cinderling: { name: 'Cinderling', row: 'middle', health: 5, armor: 0, speed: 3, spells: [['towerEmberBreath', 3, 5], ['fireBolt', 3, 5], ['consumedByFlames', 3, 5]] },
  emberHulk: { name: 'Ember Hulk', row: 'front', health: 8, armor: 1, speed: 2, spells: [['rockSmash', 2, 6], ['towerEmberBreath', 3, 4], ['throwRock', 2, 4]] },
  shade: { name: 'Shade', row: 'back', health: 5, armor: 0, speed: 3, spells: [['darkSlash', 2, 6], ['spook', 2, 5], ['sneakAttack', 3, 5]] },
  cutthroat: { name: 'Cutthroat', row: 'front', health: 6, armor: 1, speed: 2, spells: [['cut', 2, 6], ['stab', 2, 6], ['blowDart', 2, 4]] },
  stormWisp: { name: 'Storm Wisp', row: 'back', health: 5, armor: 0, speed: 3, spells: [['energyWave', 4, 4], ['vortex', 3, 5], ['lightningBolt', 4, 4]] },
  stormGuard: { name: 'Storm Guard', row: 'front', health: 7, armor: 2, speed: 2, spells: [['engage', 2, 6], ['throwRock', 2, 4], ['armorUp', 2, 4]] },
  thrall: { name: 'Blood Thrall', row: 'front', health: 7, armor: 0, speed: 2, spells: [['bite', 2, 6], ['bloodyFangs', 2, 6], ['leech', 3, 4]] },
  bloodBat: { name: 'Blood Bat', row: 'middle', health: 4, armor: 0, speed: 3, spells: [['bite', 2, 6], ['batSwarm', 3, 4], ['bloodyFangs', 2, 5]] },
  frozenBones: { name: 'Frozen Skeleton', row: 'front', health: 6, armor: 1, speed: 2, spells: [['slash', 2, 5], ['slash', 2, 5], ['mudSling', 2, 5]] },
  frostWolf: { name: 'Frost Wolf', row: 'front', health: 7, armor: 0, speed: 2, spells: [['wolfClaw', 2, 6], ['coneOfCold', 4, 3], ['howl', 2, 4]] },
  brute: { name: 'Brute', row: 'front', health: 9, armor: 0, speed: 2, spells: [['clubSmash', 3, 5], ['rockSmash', 2, 5], ['throwRock', 2, 4]] },
  calf: { name: 'Behemoth Calf', row: 'front', health: 7, armor: 2, speed: 2, spells: [['claw', 2, 5], ['engage', 3, 4], ['howl', 2, 4]] },
  whelp: { name: 'Dragon Whelp', row: 'middle', health: 6, armor: 1, speed: 2, spells: [['towerWhelpsClaw', 2, 6], ['poisonBreath', 3, 4], ['poison', 2, 5]] },
  bogSpawn: { name: 'Bog Spawn', row: 'front', health: 7, armor: 0, speed: 2, spells: [['bite', 2, 6], ['spores', 2, 5], ['acid', 3, 4]] },
  fallenSquire: { name: 'Fallen Squire', row: 'front', health: 7, armor: 2, speed: 2, spells: [['slash', 2, 6], ['engage', 2, 5], ['armorUp', 2, 4]] },
  acolyte: { name: 'Fallen Acolyte', row: 'back', health: 5, armor: 0, speed: 3, spells: [['darkSlash', 2, 6], ['curse', 2, 5], ['clericHeal', 4, 3]] },
  sentinel: { name: 'Arcane Sentinel', row: 'front', health: 8, armor: 1, speed: 2, spells: [['rockSmash', 2, 6], ['throwRock', 2, 4], ['armorUp', 2, 4]] },
  apprentice: { name: 'Bound Apprentice', row: 'middle', health: 5, armor: 0, speed: 3, spells: [['energyWave', 4, 4], ['arcaneBolt', 3, 6], ['holyFervor', 3, 4]] },
  graveGuard: { name: 'Grave Guard', row: 'front', health: 6, armor: 2, speed: 2, spells: [['slash', 2, 6], ['darkSlash', 2, 6], ['throwRock', 2, 4]] },
  graveKnight: { name: 'Grave Knight', row: 'middle', health: 7, armor: 1, speed: 2, spells: [['darkSlash', 2, 6], ['pierce', 2, 5], ['curse', 2, 5]] },
  flameling: { name: 'Flame Elemental', row: 'middle', health: 6, armor: 0, speed: 3, spells: [['towerEmberBreath', 3, 5], ['fireBolt', 3, 5], ['acid', 3, 4]] },
  frostling: { name: 'Frost Elemental', row: 'front', health: 8, armor: 0, speed: 2, spells: [['coneOfCold', 4, 4], ['iceBolt', 3, 5], ['mudSling', 2, 5]] },
  voidling: { name: 'Voidling', row: 'front', health: 6, armor: 0, speed: 3, spells: [['darkSlash', 2, 6], ['spook', 2, 5], ['vortex', 3, 5]] },
  cultist: { name: 'Void Cultist', row: 'back', health: 6, armor: 0, speed: 2, spells: [['siphon', 2, 5], ['darkBolt', 3, 5], ['hex', 2, 6]] },
  clot: { name: 'Lesser Blood Golem', row: 'front', health: 9, armor: 0, speed: 2, spells: [['siphon', 2, 6], ['rockSmash', 2, 5], ['leech', 3, 4]] },
  templeGuard: { name: 'Temple Guard', row: 'front', health: 7, armor: 2, speed: 2, spells: [['hammer', 2, 6], ['engage', 3, 5], ['armorUp', 2, 4]] },
  scribe: { name: 'Scribe', row: 'back', health: 5, armor: 0, speed: 3, spells: [['stab', 2, 5], ['lightPillar', 3, 4], ['hex', 2, 6]] },
  zealot: { name: 'Zealot', row: 'front', health: 7, armor: 0, speed: 3, spells: [['slash', 3, 6], ['holyFervor', 3, 4], ['clericHeal', 4, 3]] },
  lightborn: { name: 'Lightborn', row: 'middle', health: 6, armor: 0, speed: 2, spells: [['lightPillar', 2, 5], ['lightPillar', 2, 5], ['searingLight', 4, 3]] },
  skeleton: { name: 'Skeleton', row: 'front', health: 6, armor: 0, speed: 2, spells: [['slash', 2, 5], ['slash', 2, 5], ['slash', 2, 5]] },
  boneThrower: { name: 'Bone Thrower', row: 'back', health: 5, armor: 0, speed: 3, spells: [['stab', 2, 5], ['shuriken', 2, 6], ['javelin', 3, 5]] },
  ashWhelp: { name: 'Ash Whelp', row: 'middle', health: 6, armor: 1, speed: 2, spells: [['towerWhelpsClaw', 2, 6], ['towerEmberBreath', 3, 5], ['fireBolt', 3, 4]] },
  flameCultist: { name: 'Flame Cultist', row: 'back', health: 6, armor: 0, speed: 2, spells: [['stab', 2, 5], ['fireBolt', 3, 5], ['consumedByFlames', 3, 5]] },
  duskborn: { name: 'Duskborn', row: 'front', health: 7, armor: 1, speed: 3, spells: [['darkSlash', 2, 6], ['pierce', 3, 5], ['curse', 2, 5]] },
  dawnborn: { name: 'Dawnborn', row: 'back', health: 6, armor: 0, speed: 3, spells: [['lightPillar', 3, 5], ['searingLight', 4, 4], ['clericHeal', 4, 4]] },
  shattered: { name: 'Shattered Warrior', row: 'front', health: 8, armor: 2, speed: 2, spells: [['slash', 2, 6], ['pierce', 2, 5], ['throwRock', 2, 4]] },
  shatteredArcher: { name: 'Shattered Archer', row: 'back', health: 6, armor: 0, speed: 3, spells: [['stab', 2, 5], ['multishot', 4, 4], ['arrow', 3, 6]] },
};

export const BOSS_MINIONS = {
  boss_infernal_demon: ['imp', 'hellhound'],
  boss_flame_lord: ['emberHulk', 'cinderling'],
  boss_shadow_blade: ['cutthroat', 'shade'],
  boss_storm_queen: ['stormGuard', 'stormWisp'],
  boss_blood_lord: ['thrall', 'bloodBat'],
  boss_ice_king: ['frozenBones', 'frostWolf'],
  boss_behemoth_prime: ['calf', 'brute'],
  boss_dragon_elder: ['whelp', 'bogSpawn'],
  boss_fallen_champion: ['fallenSquire', 'acolyte'],
  boss_arcane_overlord: ['sentinel', 'apprentice'],
  boss_death_knight: ['graveGuard', 'graveKnight'],
  boss_elemental_fury: ['frostling', 'flameling'],
  boss_void_mage: ['voidling', 'cultist'],
  boss_blood_golem_alpha: ['clot', 'thrall'],
  boss_celestial_judge: ['templeGuard', 'scribe'],
  boss_sanctified_hierophant: ['zealot', 'lightborn'],
  boss_necromancer_king: ['skeleton', 'boneThrower'],
  boss_primordial_dragon: ['ashWhelp', 'flameCultist'],
  boss_astral_nephilim: ['duskborn', 'dawnborn'],
  boss_the_boss: ['shattered', 'shatteredArcher'],
};

// Enemies on the board, boss included.
export const bossBoardSize = (level) => (level <= 5 ? 4 : 5);
// From here up, minions wait in reserve first: two are there from the start, and
// new ones arrive there, so you can see them coming before they step in.
const RESERVE_LEVEL = 11;
const MINIONS_IN_RESERVE = 2;
// How many fallen minions a boss replaces after each round.
const SUMMONS_PER_ROUND = 1;

export function createMinion(type, level) {
  const m = MINIONS[type];
  const tier = Math.max(0, Math.round(level / 5) - 1);
  const health = m.health + Math.min(8, 2 * tier);
  const spellPower = Math.min(3, Math.ceil(tier / 2));
  const slot = ([id, cost, casts]) => ({ id, cost, casts });
  return {
    id: `minion_${type}`,
    minionType: type,
    name: m.name,
    image: `/images/heroes/minions/${type}.webp`,
    health, armor: m.armor, speed: m.speed, energy: 0, spellPower,
    currentHealth: health, currentArmor: m.armor, currentSpeed: m.speed, currentEnergy: 0, currentSpellPower: spellPower,
    spells: { front: slot(m.spells[0]), middle: slot(m.spells[1]), back: slot(m.spells[2]) },
    passives: [],
    isMinion: true,
    leavesCorpse: false,
    draftable: false,
  };
}

// What a boss carries through the battle, so it goes on summoning after the
// game was closed and reopened.
export function bossSummons(bossId, level) {
  const types = BOSS_MINIONS[bossId];
  return types ? { types, level, size: bossBoardSize(level), perRound: SUMMONS_PER_ROUND, reserve: level >= RESERVE_LEVEL ? MINIONS_IN_RESERVE : 0 } : null;
}

export function summonsText(summons) {
  const names = summons.types.map((t) => MINIONS[t].name).join(' and ');
  const waiting = summons.reserve ? `, and ${summons.reserve} more in reserve` : '';
  return `Starts with ${summons.size - 1} minions (${names})${waiting}. After each round, it summons one to replace a fallen minion${waiting ? ', into reserve' : ''}.`;
}

const alive = (t) => !!(t && t.hero && !t._dead && !(typeof t.currentHealth === 'number' && t.currentHealth <= 0));
const free = (t) => !(t && (t.hero || t._tileState));
// Player 2's tiles by row, front row nearest the player.
const ROW_TILES = { front: [0, 3, 6], middle: [1, 4, 7], back: [2, 5, 8] };
const ROW_ORDER = { front: ['front', 'middle', 'back'], middle: ['middle', 'front', 'back'], back: ['back', 'middle', 'front'] };

function pickTile(board, row, bossIndex) {
  for (const r of ROW_ORDER[row]) {
    const open = ROW_TILES[r].filter((i) => free(board[i]));
    if (!open.length) continue;
    // Front-liners step in front of their boss when they can.
    const guard = open.find((i) => Math.floor(i / 3) === Math.floor(bossIndex / 3));
    if (r === 'front' && guard !== undefined) return guard;
    return open[Math.floor(Math.random() * open.length)];
  }
  return -1;
}

// Puts up to `max` minions on the board (or in reserve) and returns
// [{ name, index }].
function fillBoard(board, summons, bossIndex, max, reserve = [], toReserve = false) {
  const size = summons.size + (toReserve ? summons.reserve : 0);
  const into = toReserve ? reserve : board;
  const placed = [];
  while (placed.length < max) {
    const living = [...board, ...reserve].filter(alive);
    if (living.length >= size) break;
    // The type there are fewest of comes next.
    const count = (type) => living.filter((t) => t.hero.minionType === type).length;
    const type = [...summons.types].sort((a, b) => count(a) - count(b))[0];
    const hero = createMinion(type, summons.level);
    const index = toReserve ? reserve.findIndex((t) => !alive(t)) : pickTile(board, MINIONS[type].row, bossIndex);
    if (index < 0) break;
    into[index] = {
      ...(into[index] || {}),
      hero,
      _dead: false,
      effects: [],
      _passives: [],
      currentHealth: hero.health,
      currentArmor: hero.armor,
      currentSpeed: hero.speed,
      currentEnergy: 0,
      currentSpellPower: hero.spellPower,
      spellCasts: [],
      _castsRemaining: { front: hero.spells.front.casts, middle: hero.spells.middle.casts, back: hero.spells.back.casts },
      _lastAutoCastEnergy: null,
      _heroInstanceId: undefined, // the fallen one's; the round start gives it its own
    };
    placed.push({ name: hero.name, index });
  }
  return placed;
}

const bossOn = (board) => (board || []).findIndex((t) => alive(t) && t.hero._summons);

// The board as the battle starts.
export function fillBossBoard(board, reserve = []) {
  const at = bossOn(board);
  if (at < 0) return board;
  const summons = board[at].hero._summons;
  fillBoard(board, summons, at, summons.size);
  if (summons.reserve) fillBoard(board, summons, at, summons.reserve, reserve, true);
  return board;
}

// After a round: a living boss replaces fallen minions. Changes state.p2Main (or
// state.p2Reserve) and returns { boss, index, summoned, inReserve } or null.
export function summonAfterRound(state) {
  const at = bossOn(state && state.p2Main);
  if (at < 0) return null;
  const { hero } = state.p2Main[at];
  const inReserve = !!hero._summons.reserve;
  const summoned = fillBoard(state.p2Main, hero._summons, at, hero._summons.perRound, state.p2Reserve || [], inReserve);
  return summoned.length ? { boss: hero.name, index: at, summoned, inReserve } : null;
}
