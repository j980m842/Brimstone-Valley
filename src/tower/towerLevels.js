// src/tower/towerLevels.js
// Level definitions and boss configurations for Tower of Shattered Champions

import { EFFECTS } from '../effects.js';
import { SPELLS } from '../spells.js';

/**
 * Hero pools for different level ranges
 * Pool expands as player progresses
 */

// Levels 1-5: Starting pool of 15 balanced heroes
export const HERO_POOL_TIER_1 = [
  'knightID',        // Tanky, moderate damage
  'archerID',        // Low health, good damage spread
  'clericID',        // Healer support
  'fireMageID',      // AoE damage dealer
  'axemanID',        // Row damage
  'druidID',         // Flexible healer/damage
  'blacksmithID',    // Buffer/armor support
  'lancerID',        // Single target damage
  'iceMageID',       // Control/AoE
  'assassinID',      // Execute style
  'enchantressID',   // Buffer
  'bountyHunterID',  // Single target
  'dragonlingID',    // Scaling damage
  'alchemistID',     // Utility
  'elderID'          // Debuff remover
];

// Levels 6-10: Add 5 more heroes
export const HERO_POOL_TIER_2 = [
  ...HERO_POOL_TIER_1,
  'battleMageID',    // High damage
  'lightningMageID', // Multi-target
  'huntressID',      // Stealth/damage
  'geishaID',        // Control
  'bloodmageID'      // Life steal theme
];

// Levels 11-15: Add 5 more
export const HERO_POOL_TIER_3 = [
  ...HERO_POOL_TIER_2,
  'arcaneMageID',    // Buff removal
  'demonID',         // Risk/reward
  'drunkardID',      // Random damage
  'executionerID',   // Execute
  'darkMageID'       // Armor ignore
];

// Levels 16-20: Add 5 more
export const HERO_POOL_TIER_4 = [
  ...HERO_POOL_TIER_3,
  'angelID',         // Column damage
  'nephilimID',      // Duality/column hybrid
  'jesterID',        // Copy abilities
  'fallenAngelID',   // Curse/counter
  'darkKnightID',    // Armor scaling
  'greenDragonID'    // Poison/control
];

// Levels 21-30: Add remaining
export const HERO_POOL_TIER_5 = [
  ...HERO_POOL_TIER_4,
  'behemothID',      // Monster tank
  'bloodGolemID',    // Monster drain
  'bileCreatureID',  // Monster DoT
  'fireGolemID',     // Monster burn
  'berserkerID'      // Monster damage
];

/**
 * Get hero pool for a given level
 */
export function getHeroPoolForLevel(level) {
  if (level <= 5) return HERO_POOL_TIER_1;
  if (level <= 10) return HERO_POOL_TIER_2;
  if (level <= 15) return HERO_POOL_TIER_3;
  if (level <= 20) return HERO_POOL_TIER_4;
  return HERO_POOL_TIER_5;
}

/**
 * How many random augments the enemy team shares on each level (index = level;
 * boss levels don't use it). Hand-built teams can set their own (fixedBattles.js).
 */
export const ENEMY_AUGMENTS = [
  0,
  0, 0, 1, 2, 2,
  4, 6, 8, 9, 9,
  9, 10, 9, 11, 13,
  14, 16, 18, 22, 22,
  22, 23, 24, 25, 26,
  27, 30, 33, 35, 37,
  38, 39, 40, 42, 44,
  45, 46, 48, 50, 50,
];

export function getEnemyAugmentCount(level) {
  const at = Math.max(0, Math.min(ENEMY_AUGMENTS.length - 1, Math.floor(Number(level) || 0)));
  return ENEMY_AUGMENTS[at];
}

/**
 * From here up the enemy brings one hero more than you can: six on the board.
 */
export const OUTNUMBERED_LEVEL = 11;

/**
 * Which rival (src/ai/computers.js) plays the enemy team, and the first level
 * it plays: one level each at first (two for Randor and Gearhart), three each
 * from the level 9 rival (cpu9). Teams get better too (enemyTeams.js).
 */
const TOWER_RIVALS = [
  [1, 'cpu1'], [2, 'super-easy'], [4, 'easy'], [6, 'cpu4'], [7, 'cpu5'], [8, 'cpu6'], [9, 'cpu7'],
  [10, 'cpu8'], [11, 'cpu9'], [14, 'cpu10'], [17, 'cpu11'], [20, 'seer'], [23, 'floren'], [26, 'cpu12'],
];
export function getTowerRival(level) {
  const at = Math.max(1, Number(level) || 1);
  return TOWER_RIVALS.filter(([from]) => at >= from).pop()[1];
}


// ============================================
// BOSS DEFINITIONS
// ============================================

/**
 * Boss-specific enhanced effects
 * These are stronger versions of normal effects for boss fights
 */
export const BOSS_EFFECTS = {
  // Level 5 Boss Effects
  MightyBurn: {
    ...EFFECTS.Burn,
    name: 'Mighty Burn',
    description: 'Deals 2 damage at the start of each Round.',
    pulse: { type: 'damage', value: 2 }
  },
  
  DeepPoison: {
    ...EFFECTS.Poison,
    name: 'Deep Poison',
    description: 'Deals 4 damage at the start of each Round.',
    pulse: { type: 'damage', value: 4 }
  },

  // Level 10 Boss Effects
  GreaterCurse: {
    ...EFFECTS.Curse,
    name: 'Greater Curse',
    description: 'Reduces Spell Power by 2.',
    statMod: { spellPower: -2 }
  },

  CripplingBleed: {
    ...EFFECTS.Bleed,
    name: 'Crippling Bleed',
    description: 'Deals 2 damage at the start of each Round.',
    pulse: { type: 'damage', value: 2 }
  },

  // Level 15 Boss Effects
  DevastatingBurn: {
    ...EFFECTS.Burn,
    name: 'Devastating Burn',
    description: 'Deals 3 damage at the start of each Round.',
    pulse: { type: 'damage', value: 3 }
  },

  MassiveAcid: {
    ...EFFECTS.Acid,
    name: 'Massive Acid',
    description: 'Deals damage equal to 2× the Round Number at the start of each Round.',
    // Engine would need to check for this multiplier
  },

  // Level 20 Boss Effects
  SupremeCurse: {
    ...EFFECTS.Curse,
    name: 'Supreme Curse',
    description: 'Reduces Spell Power by 3.',
    statMod: { spellPower: -3 }
  },

  DeepSpores: {
    ...EFFECTS.Spores,
    name: 'Deep Spores',
    description: 'Deals 4 damage at the start of each Round and heals the applier for 4.',
    pulse: { type: 'damage', value: 4 },
    healApplierOnPulse: { amount: 4 }
  },

  // Level 25 Boss Effects
  AnnihilatingBurn: {
    ...EFFECTS.Burn,
    name: 'Annihilating Burn',
    description: 'Deals 4 damage at the start of each Round.',
    pulse: { type: 'damage', value: 4 }
  },

  // Level 30 Boss Effects
  DoomCurse: {
    ...EFFECTS.Curse,
    name: 'Doom Curse',
    description: 'Reduces Spell Power by 4.',
    statMod: { spellPower: -4 }
  }
};

/**
 * Boss-specific enhanced spells
 */
export const BOSS_SPELLS = {
  // Level 5 Demon Boss
  level5Curse: {
    ...SPELLS.curse,
    id: 'level5Curse',
    name: 'Greater Curse',
    description: 'Targets the enemy with the least effects, dealing 5 Attack Power ignoring Armor and applying Greater Curse (-2 Spell Power).',
    spec: { 
      ...SPELLS.curse.spec, 
      formula: { type: 'attackPower', value: 5, ignoreArmor: true },
      effects: [BOSS_EFFECTS.GreaterCurse]
    }
  },

  // Level 5 Fire Mage Boss  
  level5FireBolt: {
    ...SPELLS.fireBolt,
    id: 'level5FireBolt',
    name: 'Searing Bolt',
    description: 'Targets the enemy with the highest Health, dealing 6 Attack Power and applying Burn.',
    spec: {
      ...SPELLS.fireBolt.spec,
      formula: { type: 'attackPower', value: 6 },
      effects: [EFFECTS.Burn]
    }
  },

  level5ConsumedByFlames: {
    ...SPELLS.consumedByFlames,
    id: 'level5ConsumedByFlames',
    name: 'Inferno Feast',
    description: 'Targets the enemy with the most Burns and deals Attack Power equal to 6 + the number of Burns.',
    spec: {
      ...SPELLS.consumedByFlames.spec,
      formula: { type: 'attackPower', value: 6, addTargetEffectNameCount: 'Burn', addTargetEffectCountMultiplier: 1 }
    }
  },

  // Level 5 Assassin Boss
  level5PoisonDagger: {
    ...SPELLS.poisonDagger,
    id: 'level5PoisonDagger', 
    name: 'Lethal Dagger',
    description: 'Targets the enemy with the highest Health, dealing 6 Attack Power and applying Deep Poison.',
    spec: {
      ...SPELLS.poisonDagger.spec,
      formula: { type: 'attackPower', value: 6 },
      effects: [BOSS_EFFECTS.DeepPoison]
    }
  },

  // Level 10 Lightning Boss
  level10LightningBolt: {
    ...SPELLS.lightningBolt,
    id: 'level10LightningBolt',
    name: 'Thunder Strike',
    description: 'Targets the enemy with the highest Health dealing 12 Attack Power and applies Static Shock.',
    spec: {
      ...SPELLS.lightningBolt.spec,
      formula: { type: 'attackPower', value: 12 }
    }
  },

  // Level 10 Blood Mage Boss
  level10Cut: {
    ...SPELLS.cut,
    id: 'level10Cut',
    name: 'Savage Cut',
    description: 'Targets the enemy with the highest Health, dealing 8 Attack Power and applying Crippling Bleed.',
    spec: {
      ...SPELLS.cut.spec,
      formula: { type: 'attackPower', value: 8 },
      effects: [BOSS_EFFECTS.CripplingBleed]
    }
  },

  // Level 15 Behemoth Boss
  level15BrutalSmash: {
    ...SPELLS.brutalSmash,
    id: 'level15BrutalSmash',
    name: 'Devastating Smash',
    description: 'Targets the enemy with the highest Armor for 12 Attack Power.',
    spec: {
      ...SPELLS.brutalSmash.spec,
      formula: { type: 'attackPower', value: 12 }
    }
  },

  // Level 20 Arcane Mage Boss
  level20ArcaneBlast: {
    ...SPELLS.arcaneBlast,
    id: 'level20ArcaneBlast',
    name: 'Arcane Annihilation',
    description: 'Targets the enemy with the highest Health, dealing 25 Attack Power.',
    spec: {
      ...SPELLS.arcaneBlast.spec,
      formula: { type: 'attackPower', value: 25 }
    }
  },

  level20EntanglingRoots: {
    ...SPELLS.entanglingRoots,
    id: 'level20EntanglingRoots',
    name: 'Entangling Roots',
    description: 'Targets the enemy with the highest Health and deals 8 Attack Power. If the target has 2 or more Armor, applies Deep Spores.',
    spec: {
      ...SPELLS.entanglingRoots.spec,
      formula: { type: 'attackPower', value: 8 },
      post: { applyEffectIfTargetArmorAtLeast: { minArmor: 2, effects: [BOSS_EFFECTS.DeepSpores] } }
    }
  },

  // Level 25 Dark Mage Boss
  level25Gravity: {
    ...SPELLS.gravity,
    id: 'level25Gravity',
    name: 'Crushing Gravity',
    description: "Targets the entire enemy board, dealing 8 + target's Armor (ignores Armor).",
    spec: {
      ...SPELLS.gravity.spec,
      formula: { type: 'attackPower', value: 8, ignoreArmor: true, addTargetArmor: true }
    }
  },

  // Level 30 Elder Boss
  level30Truth: {
    ...SPELLS.truth,
    id: 'level30Truth',
    name: 'Absolute Truth',
    description: 'Targets all enemies with negative effects, dealing 15 Attack Power.',
    spec: {
      ...SPELLS.truth.spec,
      formula: { type: 'attackPower', value: 15 }
    }
  },

  // Level 30 Cleric Boss
  level30SanctifiedPurify: {
    ...SPELLS.purify,
    id: 'level30SanctifiedPurify',
    name: 'Sanctified Purify',
    description: 'Targets the enemy with the most positive effects, dealing 5 Attack Power plus 1 per augment on the target, then removes the top positive effect.',
    spec: {
      ...SPELLS.purify.spec,
      formula: { type: 'attackPower', value: 5, addTargetAugmentCount: true, addTargetAugmentMultiplier: 1 },
      post: { removeTopPositiveEffect: true }
    }
  },

  level30CenserStorm: {
    ...SPELLS.holyFervor,
    id: 'level30CenserStorm',
    name: 'Censer Storm',
    description: 'Targets the enemy row with the most heroes, dealing 6 Attack Power and applying Curse (-1 Spell Power).',
    spec: {
      targets: [{ type: 'rowWithMostHeroes', side: 'enemy' }],
      formula: { type: 'attackPower', value: 6 },
      effects: [EFFECTS.Curse],
      animationMs: 1200
    }
  },

  level30FinalAbsolution: {
    ...SPELLS.holyFervor,
    id: 'level30FinalAbsolution',
    name: 'Null Rite',
    description: 'Targets the enemy with the highest Energy, dealing 8 Attack Power and draining 3 Energy.',
    spec: {
      targets: [{ type: 'highestEnergy', side: 'enemy', max: 1 }],
      formula: { type: 'attackPower', value: 8 },
      post: { deltaEnergy: { amount: -3, side: 'enemy', target: 'target' } },
      animationMs: 1200
    }
  },

  // Level 30 Necromancer Boss
  level30GraveCurse: {
    ...SPELLS.curse,
    id: 'level30GraveCurse',
    name: 'Grave Curse',
    description: 'Targets the enemy with the highest Health, dealing 8 Attack Power ignoring Armor and applying Doom Curse (-4 Spell Power).',
    spec: {
      ...SPELLS.curse.spec,
      targets: [{ type: 'highestHealth', side: 'enemy', max: 1 }],
      formula: { type: 'attackPower', value: 8, ignoreArmor: true },
      effects: [BOSS_EFFECTS.DoomCurse]
    }
  },

  level30SoulHarvest: {
    ...SPELLS.truth,
    id: 'level30SoulHarvest',
    name: 'Soul Harvest',
    description: 'Targets all enemies with negative effects, dealing 9 Attack Power. Also heals the caster for 6.',
    spec: {
      ...SPELLS.truth.spec,
      targets: [{ type: 'board', side: 'enemy' }, { type: 'self' }],
      formula: { type: 'attackPower', value: 9 },
      post: { onlyApplyIfHasDebuff: true, secondaryHeal: { amount: 6, side: 'ally', target: 'self' } }
    }
  },

  // Tower versions of hero spells, with their own numbers so that balancing the
  // heroes leaves the Tower alone. Only the art and sound are shared.
  towerEmberBreath: {
    ...SPELLS.fireBreath,
    id: 'towerEmberBreath',
    name: 'Ember Breath',
    description: 'Column attack dealing 4 Attack Power and applies Burn (1) to affected tiles.',
    spec: { targets: [{ type: 'column', side: 'enemy' }], formula: { type: 'attackPower', value: 4 }, effects: [EFFECTS.Burn], animationMs: 1200 }
  },

  towerWhelpsClaw: {
    ...SPELLS.dragonsClaw,
    id: 'towerWhelpsClaw',
    name: "Whelp's Claw",
    description: 'Targets the Enemy with the lowest Armor and deals 3 Attack Power.',
    spec: { targets: [{ type: 'leastArmor', side: 'enemy', max: 1 }], formula: { type: 'attackPower', value: 3 }, animationMs: 1200 }
  },

  towerElderGale: {
    ...SPELLS.gale,
    id: 'towerElderGale',
    name: 'Elder Gale',
    description: 'Targets the entire enemy board and moves them to the backmost available row.',
    spec: { targets: [{ type: 'board', side: 'enemy' }], post: { moveAllBack: true }, animationMs: 1200 }
  },

  // Level 30 Dragon Boss
  level30DragonFangs: {
    ...SPELLS.dragonFangs,
    id: 'level30DragonFangs',
    name: 'Rending Fangs',
    description: 'Targets the enemy with the highest Health, dealing 10 Attack Power. Deals +2 per Burn on the target and applies Annihilating Burn.',
    spec: {
      ...SPELLS.dragonFangs.spec,
      formula: { type: 'attackPower', value: 10, addTargetEffectNameCount: 'Burn', addTargetEffectCountMultiplier: 2 },
      effects: [BOSS_EFFECTS.AnnihilatingBurn]
    }
  },

  level30SkyRend: {
    ...SPELLS.dragonsClaw,
    id: 'level30SkyRend',
    name: 'Sky Rend',
    description: 'Targets the enemy with the lowest Armor, dealing 7 Attack Power and applying Annihilating Burn.',
    spec: {
      ...SPELLS.dragonsClaw.spec,
      formula: { type: 'attackPower', value: 7 },
      effects: [BOSS_EFFECTS.AnnihilatingBurn]
    }
  },

  level30Worldfire: {
    ...SPELLS.fireBreath,
    id: 'level30Worldfire',
    name: 'Worldfire Breath',
    description: 'Column attack dealing 8 Attack Power and applying Annihilating Burn. Heals the caster for 4 and grants Dragon Year.',
    spec: {
      ...SPELLS.fireBreath.spec,
      formula: { type: 'attackPower', value: 8 },
      effects: [BOSS_EFFECTS.AnnihilatingBurn],
      post: {
        secondaryHeal: { amount: 4, side: 'ally', target: 'self', ignoreSpellPower: true },
        applyEffectToSelf: { effects: ['DragonYear'] }
      }
    }
  },

  // Level 35 Nephilim Boss
  level35AstralLance: {
    ...SPELLS.dualityStrike,
    id: 'level35AstralLance',
    name: 'Astral Lance',
    description: 'Targets the enemy with the highest Health, dealing 10 Attack Power and healing the caster equal to damage dealt.',
    spec: {
      ...SPELLS.dualityStrike.spec,
      formula: { type: 'attackPower', value: 10 },
      post: { healCasterEqualToDamage: true },
      animationMs: 1100
    }
  },

  level35BloodEdict: {
    ...SPELLS.lifeForALife,
    id: 'level35BloodEdict',
    name: 'Blood Edict',
    description: 'Targets the enemy with the lowest Health, dealing 7 Attack Power. If this kills, heal the lowest ally for 8 and gain 1 Energy.',
    spec: {
      ...SPELLS.lifeForALife.spec,
      formula: { type: 'attackPower', value: 7 },
      post: {
        conditionalSecondaryOnWouldKill: {
          secondarySpec: {
            targets: [{ type: 'lowestHealth', side: 'ally', max: 1 }],
            formula: { type: 'healPower', value: 8 }
          }
        },
        deltaEnergy: { amount: 1, side: 'ally', target: 'self' }
      },
      animationMs: 1200
    }
  },

  level35JudgmentOfTwilight: {
    ...SPELLS.lightAndDark,
    id: 'level35JudgmentOfTwilight',
    name: 'Judgment of Twilight',
    description: 'Deals 7 Attack Power to all enemies and heals all allies for 4.',
    spec: {
      targets: [{ type: 'board', side: 'enemy' }, { type: 'board', side: 'ally' }],
      formula: { type: 'attackPower', value: 7 },
      post: { secondaryHeal: { amount: 4, side: 'ally', target: 'board' } },
      animationMs: 1300
    },
    animation: 'Dark Pillar_2x2_4frames',
    animationSecondary: 'Healing_2x2_4frames',
    animationPlacement: 'inplace'
  },

  // Level 40 The Boss (Phase 1)
  level40Overrule: {
    ...SPELLS.duel,
    id: 'level40Overrule',
    name: 'Double Strike',
    description: 'Targets the enemy with the highest Health, dealing 10 Attack Power + one quarter of the target\'s current Health.',
    spec: {
      targets: [{ type: 'highestHealth', side: 'enemy', max: 1 }],
      formula: { type: 'attackPower', value: 13, addTargetCurrentHealthDivisor: 4 },
      animationMs: 1100
    },
    animation: 'Boss Double Strike_2x2_4frames',
    animationPlacement: 'travel',
    hideCasterDuringCast: true,
    animationScaleToCaster: true,
    animationScaleMultiplier: 1.3,
    alignToCasterSpriteCenter: true,
    animationAnchorNudgeX: -10,
    animationAnchorNudgeY: -20
  },

  level40WarMandate: {
    ...SPELLS.avalanche,
    id: 'level40WarMandate',
    name: 'Tremor',
    description: 'Targets each enemy for a random amount of Attack Power between 3 and 18.',
    spec: {
      targets: [{ type: 'board', side: 'enemy' }],
      formula: { type: 'roll', base: 2, die: 16, rollPerTarget: true, suppressRollInfo: true },
      animationMs: 1200
    },
    animation: 'Boss Tremor_2x2_4frames',
    animationSecondary: null,
    animationPlacement: 'travel',
    animationBoardTravel: true,
    animationBoardCenterSingle: true,
    hideCasterDuringCast: true,
    animationScaleToCaster: true,
    animationScaleMultiplier: 1.3,
    showRollAnimation: false,
    alignToCasterSpriteCenter: true,
    animationAnchorNudgeX: -10,
    animationAnchorNudgeY: -20
  },

  level40Kingslaw: {
    ...SPELLS.darkBolt,
    id: 'level40Kingslaw',
    name: 'Dark Energy',
    description: 'Targets the enemy with the most Energy, dealing 9 + target\'s current row casts remaining and ignoring Armor.',
    spec: {
      targets: [{ type: 'highestEnergy', side: 'enemy', max: 1 }],
      formula: { type: 'attackPower', value: 9, ignoreArmor: true, addTargetCurrentRowCasts: true },
      animationMs: 1200
    },
    animation: 'Dark Energy_2x2_4frames',
    animationPlacement: 'travel',
    preCastAnimation: 'Boss Dark Energy_2x2_4frames',
    preCastAnimationPlacement: 'inplace',
    preCastAnimationMs: 700,
    preCastAnimationScaleMultiplier: 1.3,
    hideCasterDuringPreCast: true,
    hideCasterDuringCast: false,
    animationScaleToCaster: true,
    animationScaleMultiplier: 1.45,
    alignToCasterSpriteCenter: true,
    animationAnchorNudgeX: 0,
    animationAnchorNudgeY: 0,
    preCastAnimationAnchorNudgeX: -10,
    preCastAnimationAnchorNudgeY: -20
  },

  // Level 40 The Boss (Ghost Phase)
  level40PhantomOverrule: {
    ...SPELLS.slash,
    id: 'level40PhantomOverrule',
    name: 'Ghostly Attack',
    description: 'Targets the enemy with the highest Speed, dealing 12 Attack Power.',
    spec: {
      targets: [{ type: 'highestSpeed', side: 'enemy', max: 1 }],
      formula: { type: 'attackPower', value: 12 },
      animationMs: 1100
    },
    animation: 'Ghost Ghostly Attack_2x2_4frames',
    animationPlacement: 'travel',
    hideCasterDuringCast: true,
    animationScaleToCaster: true,
    animationScaleMultiplier: 1.3,
    alignToCasterSpriteCenter: true,
    animationAnchorNudgeX: -10,
    animationAnchorNudgeY: -20
  },

  level40HauntingMandate: {
    ...SPELLS.meteor,
    id: 'level40HauntingMandate',
    name: 'Ultimate Devastation',
    description: 'Targets the enemy board and the caster for 10 Attack Power.',
    spec: {
      targets: [{ type: 'board', side: 'enemy' }],
      formula: { type: 'attackPower', value: 10 },
      post: { damageCaster: { amount: 10, asAttackPower: true } },
      animationMs: 1200
    },
    animation: 'Ghost Ultimate Devistation_2x2_4frames',
    animationSecondary: null,
    animationPlacement: 'travel',
    animationBoardTravel: true,
    animationBoardCenterSingle: true,
    hideCasterDuringCast: true,
    animationScaleToCaster: true,
    animationScaleMultiplier: 1.3,
    showRollAnimation: false,
    alignToCasterSpriteCenter: true,
    animationAnchorNudgeX: -10,
    animationAnchorNudgeY: -20
  },

  level40NetherKingslaw: {
    ...SPELLS.avalanche,
    id: 'level40NetherKingslaw',
    name: 'Whirlwind',
    description: 'Targets the enemy board for 2 Attack Power and reduces Energy by 3.',
    spec: {
      targets: [{ type: 'board', side: 'enemy' }],
      formula: { type: 'attackPower', value: 2 },
      post: { deltaEnergy: { amount: -3, side: 'enemy', target: 'target' } },
      animationMs: 1300
    },
    animation: 'Ghost Whirlwind Secondary_2x2_4frames',
    animationSecondary: null,
    animationPlacement: 'inplace',
    preCastAnimation: 'Ghost Whirlwind Primary_2x2_4frames',
    preCastAnimationPlacement: 'inplace',
    preCastAnimationMs: 700,
    preCastAnimationScaleMultiplier: 1.3,
    hideCasterDuringPreCast: true,
    hideCasterDuringCast: true,
    animationScaleToCaster: true,
    animationScaleMultiplier: 1.3,
    alignToCasterSpriteCenter: true,
    animationAnchorNudgeX: -10,
    animationAnchorNudgeY: -20,
    preCastAnimationAnchorNudgeX: -10,
    preCastAnimationAnchorNudgeY: -20
  }
};

/**
 * Boss configurations
 * Most boss levels have 3 possible bosses; endgame levels can use single bespoke bosses.
 */
export const BOSSES = {
  // ============================================
  // LEVEL 5 BOSSES
  // ============================================
  level5: [
    {
      id: 'boss_infernal_demon',
      name: 'Infernal Demon',
      baseHeroId: 'demonID',
      title: 'The Corruptor',
      description: 'A demon empowered by dark rituals. His curses are twice as potent.',
      stats: {
        health: 17,
        armor: 1,
        speed: 3,
        energy: 1,
        spellPower: 1
      },
      spells: {
        front: { id: 'siphon', cost: 2, casts: 4 },
        middle: { id: 'level5Curse', cost: 1, casts: 4 },
        back: { id: 'acidPool', cost: 3, casts: 5 }
      },
      passives: [],
      augments: ['keenStrikeII', 'thornsStrong', 'randomAugment']
    },
    {
      id: 'boss_flame_lord',
      name: 'Flame Lord',
      baseHeroId: 'fireMageID',
      title: 'Master of Infernos',
      description: 'A fire mage whose flames burn hotter than any forge.',
      stats: {
        health: 16,
        armor: 1,
        speed: 4,
        energy: 0,
        spellPower: 1
      },
      spells: {
        front: { id: 'fireBomb', cost: 6, casts: 1 },
        middle: { id: 'level5FireBolt', cost: 2, casts: 6 },
        back: { id: 'level5ConsumedByFlames', cost: 2, casts: 12 }
      },
      passives: [],
      augments: ['keenStrikeII', 'burningSpellsAll', 'randomAugment']
    },
    {
      id: 'boss_shadow_blade',
      name: 'Shadow Blade',
      baseHeroId: 'assassinID',
      title: 'The Silent Death',
      description: 'An assassin whose poisons are legendarily lethal.',
      stats: {
        health: 15,
        armor: 1,
        speed: 4,
        energy: 1,
        spellPower: 1
      },
      spells: {
        front: { id: 'level5PoisonDagger', cost: 2, casts: 5 },
        middle: { id: 'assassinate', cost: 4, casts: 3 },
        back: { id: 'priorityTarget', cost: 3, casts: 2 }
      },
      passives: [],
      augments: ['keenStrikeII', 'lieInWaitLevel5Augment', 'poisonSpellsAll', 'firstStrikeII', 'randomAugment']
    }
  ],

  // ============================================
  // LEVEL 10 BOSSES
  // ============================================
  level10: [
    {
      id: 'boss_storm_queen',
      name: 'Storm Queen',
      baseHeroId: 'lightningMageID',
      title: 'Herald of Thunder',
      description: 'Commands lightning that strikes with devastating force.',
      stats: {
        health: 18,
        armor: 1,
        speed: 3,
        energy: 1,
        spellPower: 1
      },
      spells: {
        front: { id: 'forkedLightning', cost: 5, casts: 5 },
        middle: { id: 'lightningBolt', cost: 3, casts: 2 },
        back: { id: 'zeusWrath', cost: 12, casts: 1 }
      },
      passives: [],
      augments: ['keenStrikeII', 'randomAugment', 'randomAugment']
    },
    {
      id: 'boss_blood_lord',
      name: 'Blood Lord',
      baseHeroId: 'bloodmageID',
      title: 'The Sanguine',
      description: 'Drains life from enemies to fuel his dark power.',
      stats: {
        health: 17,
        armor: 1,
        speed: 2,
        energy: 1,
        spellPower: 1
      },
      spells: {
        front: { id: 'cut', cost: 2, casts: 5 },
        middle: { id: 'transfusion', cost: 2, casts: 5 },
        back: { id: 'leech', cost: 2, casts: 6 }
      },
      passives: [EFFECTS.Frenzy],
      augments: ['keenStrikeII', 'vampiricII']
    },
    {
      id: 'boss_ice_king',
      name: 'Ice King',
      baseHeroId: 'iceMageID',
      title: 'The Frozen Heart',
      description: 'Her cold magic slows all who oppose her to a crawl.',
      stats: {
        health: 18,
        armor: 2,
        speed: 2,
        energy: 2,
        spellPower: 1
      },
      spells: {
        front: { id: 'coneOfCold', cost: 2, casts: 3 },
        middle: { id: 'iceBolt', cost: 2, casts: 4 },
        back: { id: 'blizzard', cost: 5, casts: 3 }
      },
      passives: [],
      augments: ['keenStrikeII', 'slowSpellsAll', 'randomAugment']
    }
  ],

  // ============================================
  // LEVEL 15 BOSSES
  // ============================================
  level15: [
    {
      id: 'boss_behemoth_prime',
      name: 'Behemoth Prime',
      baseHeroId: 'behemothID',
      title: 'The Unstoppable',
      description: 'A colossal beast that crushes all in its path.',
      stats: {
        health: 34,
        armor: 2,
        speed: 2,
        energy: 1,
        spellPower: 1
      },
      spells: {
        front: { id: 'brutalSmash', cost: 2, casts: 5 },
        middle: { id: 'monstrousClaws', cost: 2, casts: 5 },
        back: { id: 'roar', cost: 2, casts: 3 }
      },
      passives: [EFFECTS.Regen],
      augments: ['keenStrikeII', 'thornsStrong', 'randomAugment', 'randomAugment', 'randomAugment']
    },
    {
      id: 'boss_dragon_elder',
      name: 'Dragon Elder',
      baseHeroId: 'greenDragonID',
      title: 'Ancient Wyrm',
      description: 'An ancient dragon whose breath brings death.',
      stats: {
        health: 34,
        armor: 2,
        speed: 2,
        energy: 1,
        spellPower: 1
      },
      spells: {
        front: { id: 'viciousBite', cost: 2, casts: 5 },
        middle: { id: 'poisonBreath', cost: 2, casts: 4 },
        back: { id: 'towerElderGale', cost: 3, casts: 3 }
      },
      passives: [EFFECTS.Poison],
      augments: ['keenStrikeII', 'poisonSpellsAll', 'randomAugment', 'randomAugment', 'randomAugment']
    },
    {
      id: 'boss_fallen_champion',
      name: 'Fallen Champion',
      baseHeroId: 'fallenAngelID',
      title: 'The Betrayer',
      description: 'Once a hero, now corrupted by darkness.',
      stats: {
        health: 18,
        armor: 1,
        speed: 3,
        energy: 0,
        spellPower: 1
      },
      spells: {
        front: { id: 'slash', cost: 2, casts: 8 },
        middle: { id: 'darkPillar', cost: 2, casts: 5 },
        back: { id: 'retribution', cost: 2, casts: 3 }
      },
      passives: [EFFECTS.Retribution],
      augments: ['keenStrikeII', 'randomAugment']
    }
  ],

  // ============================================
  // LEVEL 20 BOSSES
  // ============================================
  level20: [
    {
      id: 'boss_arcane_overlord',
      name: 'Arcane Overlord',
      baseHeroId: 'arcaneMageID',
      title: 'Master of Magic',
      description: 'Commands arcane forces beyond mortal comprehension.',
      stats: {
        health: 28,
        armor: 1,
        speed: 3,
        energy: 0,
        spellPower: 1
      },
      spells: {
        front: { id: 'arcaneExplosion', cost: 2, casts: 5 },
        middle: { id: 'arcaneBolt', cost: 2, casts: 6 },
        back: { id: 'arcaneBlast', cost: 4, casts: 3 }
      },
      passives: [],
      augments: ['keenStrikeII', 'randomAugment', 'randomAugment']
    },
    {
      id: 'boss_death_knight',
      name: 'Death Knight',
      baseHeroId: 'darkKnightID',
      title: 'The Deathless',
      description: 'An undead warrior whose blade drains life.',
      stats: {
        health: 26,
        armor: 1,
        speed: 2,
        energy: 0,
        spellPower: 1
      },
      spells: {
        front: { id: 'darkSlash', cost: 1, casts: 10 }, 
        middle: { id: 'soulCrush', cost: 2, casts: 5 },
        back: { id: 'treachery', cost: 2, casts: 3 }
      },
      passives: [EFFECTS.Frenzy],
      augments: ['keenStrikeII', 'phoenixRebirth']
    },
    {
      id: 'boss_elemental_fury',
      name: 'Elemental Fury',
      baseHeroId: 'fireMageID',
      title: 'Incarnation of Chaos',
      description: 'A being of pure elemental destruction.',
      stats: {
        health: 28,
        armor: 1,
        speed: 3,
        energy: 0,
        spellPower: 1
      },
      spells: {
        front: { id: 'level20EntanglingRoots', cost: 2, casts: 4 },
        middle: { id: 'blizzard', cost: 4, casts: 4 },
        back: { id: 'meteor', cost: 4, casts: 3 }
      },
      passives: [],
      augments: ['keenStrikeII', 'burningSpellsAll', 'randomAugment', 'randomAugment']
    }
  ],

  // ============================================
  // LEVEL 25 BOSSES
  // ============================================
  level25: [
    {
      id: 'boss_void_mage',
      name: 'Void Mage',
      baseHeroId: 'darkMageID',
      title: 'The Annihilator',
      description: 'Wields the power of the void itself.',
      stats: {
        health: 30,
        armor: 2,
        speed: 3,
        energy: 1,
        spellPower: 1
      },
      spells: {
        front: { id: 'drain', cost: 2, casts: 4 },
        middle: { id: 'darkBolt', cost: 2, casts: 4 },
        back: { id: 'gravity', cost: 6, casts: 4 }
      },
      passives: [],
      augments: ['keenStrikeIII', 'curseSpellsAll', 'executionerII', 'randomAugment']
    },
    {
      id: 'boss_blood_golem_alpha',
      name: 'Blood Golem Alpha',
      baseHeroId: 'bloodGolemID',
      title: 'The Immortal',
      description: 'An ancient golem that cannot be destroyed.',
      stats: {
        health: 32,
        armor: 2,
        speed: 2,
        energy: 1,
        spellPower: 2
      },
      spells: {
        front: { id: 'bloodDrain', cost: 2, casts: 7 },
        middle: { id: 'curse', cost: 2, casts: 4 },
        back: { id: 'soulDrain', cost: 2, casts: 5 }
      },
      passives: [],
      augments: ['keenStrikeIII', 'vampiricII', 'thornsStrong', 'regenAugmentII', 'randomAugment']
    },
    {
      id: 'boss_celestial_judge',
      name: 'Celestial Judge',
      baseHeroId: 'elderID',
      title: 'The Arbiter',
      description: 'Passes divine judgment on all who oppose.',
      stats: {
        health: 30,
        armor: 2,
        speed: 3,
        energy: 1,
        spellPower: 1
      },
      spells: {
        front: { id: 'malign', cost: 2, casts: 8 },
        middle: { id: 'humility', cost: 2, casts: 5 },
        back: { id: 'truth', cost: 3, casts: 4 }
      },
      passives: [],
      augments: ['keenStrikeIII', 'curseSpellsAll', 'bleedSpellsAll', 'randomAugment', 'randomAugment']
    }
  ],

  // ============================================
  // LEVEL 30 BOSSES
  // ============================================
  level30: [
    {
      id: 'boss_sanctified_hierophant',
      name: 'Sanctified Hierophant',
      baseHeroId: 'clericID',
      title: 'The Unyielding Light',
      description: 'A high cleric whose rites purge corruption and punish augmented champions.',
      stats: {
        health: 36,
        armor: 2,
        speed: 3,
        energy: 1,
        spellPower: 2
      },
      spells: {
        front: { id: 'level30SanctifiedPurify', cost: 2, casts: 7 },
        middle: { id: 'level30CenserStorm', cost: 3, casts: 5 },
        back: { id: 'level30FinalAbsolution', cost: 3, casts: 4 }
      },
      passives: [],
      augments: ['keenStrikeIII', 'absolvingGrace', 'randomAugment', 'randomAugment']
    },
    {
      id: 'boss_necromancer_king',
      name: 'Necromancer King',
      baseHeroId: 'necromancerID',
      title: 'Lord of Bones',
      description: 'A deathlord who commands corpses and drains the living.',
      stats: {
        health: 38,
        armor: 2,
        speed: 3,
        energy: 1,
        spellPower: 2
      },
      spells: {
        front: { id: 'level30GraveCurse', cost: 3, casts: 5 },
        middle: { id: 'level30SoulHarvest', cost: 4, casts: 3 },
        back: { id: 'soulDrain', cost: 3, casts: 3 }
      },
      passives: [EFFECTS.Regen],
      augments: ['keenStrikeIII', 'poisonSpellsMiddle', 'randomAugment', 'randomAugment', 'randomAugment']
    },
    {
      id: 'boss_primordial_dragon',
      name: 'Prime Wyrm',
      baseHeroId: 'dragonID',
      title: 'The Worldflame',
      description: 'An ancient dragon whose breath ignites the world itself.',
      stats: {
        health: 38,
        armor: 3,
        speed: 3,
        energy: 1,
        spellPower: 2
      },
      spells: {
        front: { id: 'level30DragonFangs', cost: 2, casts: 6 },
        middle: { id: 'level30SkyRend', cost: 2, casts: 5 },
        back: { id: 'level30Worldfire', cost: 4, casts: 3 }
      },
      passives: [],
      augments: ['keenStrikeIII', 'doubleStrike', 'randomAugment', 'randomAugment', 'randomAugment']
    }
  ],

  // ============================================
  // LEVEL 35 BOSS (BESPOKE)
  // ============================================
  level35: [
    {
      id: 'boss_astral_nephilim',
      name: 'Astral Nephilim',
      baseHeroId: 'nephilimID',
      title: 'Scion of Twilight',
      description: 'The Nephilim\'s final doctrine: life and death are merely tools.',
      preFightDialogue: [
        { speaker: 'Astral Nephilim', side: 'right', text: 'As a Nephilim, I\'ve walked the borders of Heaven and Hell… yet neither realm stirs my blood the way battle on this mortal soil does. These humans—fragile, desperate, burning with that last spark of defiance—they remind me what it means to feel alive.' },
        { speaker: 'Astral Nephilim', side: 'right', text: 'When the master brought me here, he promised challengers worthy of legend. Heroes who would carve their names into these sacred halls. But none came. Not one.' },
        { speaker: 'Astral Nephilim', side: 'right', text: 'And now… this is what finally stands before me. You. The so‑called ‘heroes.’ How utterly disappointing.' },
        { speaker: 'Astral Nephilim', side: 'right', text: 'Still… enough of my rambling. My blade aches for glory, and my heart for the clash that follows. Tell me—will you satisfy my hunger for battle?' }
      ],
      stats: {
        health: 36,
        armor: 2,
        speed: 3,
        energy: 1,
        spellPower: 1
      },
      spells: {
        front: { id: 'level35AstralLance', cost: 2, casts: 8 },
        middle: { id: 'level35BloodEdict', cost: 3, casts: 8 },
        back: { id: 'level35JudgmentOfTwilight', cost: 5, casts: 2 }
      },
      passives: [],
      augments: ['keenStrikeIV', 'absolvingGrace', 'astralDominion', 'curseSpellsAll', 'randomAugment', 'randomAugment']
    }
  ],

  // ============================================
  // LEVEL 40 BOSS (BESPOKE)
  // ============================================
  level40: [
    {
      id: 'boss_the_boss',
      name: 'The Boss',
      baseHeroId: 'warriorID',
      title: 'Lord of the Tower',
      description: 'The final ruler of the Shattered Champions, forged by every floor below.',
      preFightDialogue: [
        { speaker: 'The Boss', side: 'right', text: 'I half expected that arrogant Nephilim to be the first to climb this far. I\'ve never witnessed such swollen pride in a mortal.' },
        { speaker: 'The Boss', side: 'right', text: 'They call me \'the boss\' of this tower, yet all I\'ve done is rot away up here, shackled to these relics. That wretched necromancer\'s curse bound me—unable to leave, unable to die.' },
        { speaker: 'The Boss', side: 'right', text: 'I\'ve dreamed of walking out of this place more times than I can count… but if I\'m to fall, I\'d rather fall in battle. Selfish, I know.' },
        { speaker: 'The Boss', side: 'right', text: 'Still… something else gnaws at me. Ever since the curse took hold, I\'ve felt myself thinning, unraveling—less man, more… something else.' },
        { speaker: 'The Boss', side: 'right', text: 'So tell me, challenger: will our clash awaken whatever humanity I have left… or will it drag the curse to the surface instead?' }
      ],
      stats: {
        health: 44,
        armor: 3,
        speed: 4,
        energy: 1,
        spellPower: 3
      },
      spells: {
        front: { id: 'level40Overrule', cost: 2, casts: 7 },
        middle: { id: 'level40WarMandate', cost: 6, casts: 1 },
        back: { id: 'level40Kingslaw', cost: 3, casts: 4 }
      },
      passives: [],
      augments: ['keenStrikeIV', 'doubleStrike', 'shatteredChampionsCrown'],
      phaseRevive: {
        name: 'The Boss (Ghost)',
        title: 'The Undying Will',
        description: 'His body falls, but his will refuses the grave.',
        imageOverride: '/images/heroes/bosses/boss_the_boss_ghost.webp',
        stats: {
          health: 28,
          armor: 0,
          speed: 4,
          energy: 0,
          spellPower: 3
        },
        spells: {
          front: { id: 'level40PhantomOverrule', cost: 2, casts: 4 },
          middle: { id: 'level40NetherKingslaw', cost: 3, casts: 2 },
          back: { id: 'level40HauntingMandate', cost: 4, casts: 4 }
        },
        passives: [EFFECTS.Ghost],
        reviveHealthPercent: 0.65
      }
    }
  ]
};

/**
 * Get boss configuration for a level
 * @param {number} level - Boss level (5, 10, 15, 20, 25, 30)
 * @returns {Object|null} Random boss config or null if not a boss level
 */
export function getBossForLevel(level) {
  const bossKey = `level${level}`;
  const bossList = BOSSES[bossKey];
  
  if (!bossList || bossList.length === 0) return null;
  
  // Pick random boss from the pool
  const randomIndex = Math.floor(Math.random() * bossList.length);
  return bossList[randomIndex];
}

/**
 * Check if a level is a boss level
 */
export function isBossLevel(level) {
  const normalizedLevel = Number(level || 0);
  if (normalizedLevel % 5 !== 0 || normalizedLevel > 40) return false;
  const bossKey = `level${normalizedLevel}`;
  return Array.isArray(BOSSES[bossKey]) && BOSSES[bossKey].length > 0;
}

export default {
  HERO_POOL_TIER_1,
  HERO_POOL_TIER_2,
  HERO_POOL_TIER_3,
  HERO_POOL_TIER_4,
  HERO_POOL_TIER_5,
  getHeroPoolForLevel,
  getEnemyAugmentCount,
  getTowerRival,
  BOSSES,
  BOSS_EFFECTS,
  BOSS_SPELLS,
  getBossForLevel,
  isBossLevel
};
