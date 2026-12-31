// src/spell.js
// src/spell.js
// Utilities to build runtime payloads from hero spell `spec` objects

import { resolveTargets, indexToRow } from './targeting.js';
import { EFFECTS, getEffectByName } from './effects.js';
import { getSpellById } from './spells.js';
import { recomputeModifiers, ensureHeroInstanceId } from '../shared/gameLogic.js';

export const HEALING_DURATION_CAP_ROUNDS = 7;

const hasHealingInSpellSpec = (spec) => {
  if (!spec || typeof spec !== 'object') return false;
  try {
    if (spec.formula && (spec.formula.type === 'heal' || spec.formula.type === 'healPower')) return true;
    if (spec.post && spec.post.secondaryHeal) return true;
    const extras = Array.isArray(spec.perTargetExtras) ? spec.perTargetExtras : (Array.isArray(spec.perTargetPayloadExtras) ? spec.perTargetPayloadExtras : []);
    if (extras.some(extra => extra && (extra.action === 'heal' || (extra.formula && (extra.formula.type === 'heal' || extra.formula.type === 'healPower'))))) return true;
  } catch (e) {}
  return false;
};

export function effectCanHeal(effect) {
  if (!effect || typeof effect !== 'object') return false;
  try {
    if (effect.pulse && effect.pulse.type === 'heal') return true;
    if (effect.healApplierOnPulse) return true;
    if (effect.healPerDamagedEnemy || effect.healPerEnemyTargetWithEffect) return true;
    if (effect.onDamaged && /^heal/i.test(String(effect.onDamaged.type || ''))) return true;
    if (effect.onDeath && /^heal/i.test(String(effect.onDeath.type || ''))) return true;
    if (effect.onKill && typeof effect.onKill.heal === 'number' && effect.onKill.heal > 0) return true;
    if (effect.post && typeof effect.post.healCasterAmount === 'number' && effect.post.healCasterAmount > 0) return true;
    if (effect.trigger === 'onRoundStart' && hasHealingInSpellSpec(effect.spellSpec)) return true;
  } catch (e) {}
  return false;
}

export function capHealingEffectDuration(effect, capRounds = HEALING_DURATION_CAP_ROUNDS) {
  if (!effect || typeof effect !== 'object') return effect;
  if (!effectCanHeal(effect)) return effect;
  const capped = { ...effect };
  const cap = Math.max(1, Number(capRounds || HEALING_DURATION_CAP_ROUNDS));
  if (typeof capped.duration === 'number' && Number.isFinite(capped.duration)) {
    capped.duration = Math.max(1, Math.min(cap, Math.floor(Number(capped.duration))));
  } else {
    capped.duration = cap;
  }
  return capped;
}

export function buildPayloadFromSpec(spec = {}, casterRef = {}, boards = {}, ownerRef = null, options = {}) {
  if (!spec) return null;
  const payload = {};

  const resolvedSpec = (typeof spec === 'string') ? getSpellById(spec)?.spec : spec;
  const useSpec = resolvedSpec || spec;


  // targets left as descriptors for resolution step
  payload.rawTargets = useSpec.targets || [];

  // allow passing animation duration on the spec (many spell specs may include this)
  payload.animationMs = (typeof useSpec.animationMs === 'number') ? useSpec.animationMs : (typeof useSpec.animationms === 'number' ? useSpec.animationms : (typeof useSpec.animation_ms === 'number' ? useSpec.animation_ms : undefined));

  // include any post hooks for engine to interpret
  payload.post = useSpec.post || null;

  // effects: allow referencing by effect object or by effect name (default applied to all targets)
  payload.effects = (useSpec.effects || []).map(e => (typeof e === 'string' ? getEffectByName(e) : e));

  // Precompute caster spellPower for formula adjustments
  const bonusSpellPower = (options && typeof options.bonusSpellPower === 'number') ? Number(options.bonusSpellPower) : 0;
  const bonusDamage = (options && typeof options.bonusDamage === 'number') ? Number(options.bonusDamage) : 0;
  const casterSpellPower = (casterRef && casterRef.tile && typeof casterRef.tile.currentSpellPower === 'number')
    ? Number(casterRef.tile.currentSpellPower) + bonusSpellPower
    : bonusSpellPower;
  const casterEffectsAndPassives = (
    casterRef && casterRef.tile
      ? [
          ...((Array.isArray(casterRef.tile.effects) ? casterRef.tile.effects : [])),
          ...((Array.isArray(casterRef.tile._passives)
            ? casterRef.tile._passives
            : ((casterRef.tile.hero && Array.isArray(casterRef.tile.hero.passives)) ? casterRef.tile.hero.passives : [])))
        ]
      : []
  );
  const casterIgnoresArmor = !!(
    (casterRef && casterRef.tile && casterRef.tile.hero && casterRef.tile.hero._towerIgnoreArmor)
    || casterEffectsAndPassives.some(e => e && (e.casterSpellsIgnoreArmor === true || e.name === 'Field Upgrade' || e.name === 'Ghost'))
  );
  // Where the caster's Spell Power comes from, for the detailed combat log.
  // Each part: { l: label, v: amount }.
  const spellPowerParts = (() => {
    if (!casterSpellPower) return [];
    const parts = [];
    let counted = 0;
    casterEffectsAndPassives.forEach(e => {
      const v = Number((e && e.modifiers && e.modifiers.spellPower) || 0);
      if (!v || (e && e._hidden)) return;
      parts.push({ l: e.name || 'effect', v });
      counted += v;
    });
    if (bonusSpellPower) { parts.push({ l: 'Tower bonus', v: bonusSpellPower }); counted += bonusSpellPower; }
    if (casterSpellPower - counted) parts.push({ l: parts.length ? 'other Spell Power' : 'Spell Power', v: casterSpellPower - counted });
    return parts;
  })();
  const ignoreArmorWhy = (() => {
    if (!casterIgnoresArmor) return null;
    if (casterRef && casterRef.tile && casterRef.tile.hero && casterRef.tile.hero._towerIgnoreArmor) return 'Tower upgrade';
    const e = casterEffectsAndPassives.find(x => x && (x.casterSpellsIgnoreArmor === true || x.name === 'Field Upgrade' || x.name === 'Ghost'));
    return (e && e.name) || 'caster';
  })();
  const spellPowerVsMonster = casterEffectsAndPassives.reduce((sum, effect) => {
    return sum + Number((effect && effect.spellPowerVsMonster) || 0);
  }, 0);
  const formulaUsesSpellPowerForDamage = !!(
    useSpec
    && useSpec.formula
    && (useSpec.formula.type === 'attackPower' || useSpec.formula.type === 'roll')
    && !useSpec.formula.ignoreSpellPower
  );
  const getTargetTile = (targetToken) => {
    if (!targetToken || typeof targetToken.index !== 'number') return null;
    const boardArr = targetToken.board === 'p1'
      ? (boards.p1Board || [])
      : (targetToken.board === 'p2')
        ? (boards.p2Board || [])
        : (boards.p3Board || []);
    return (boardArr || [])[targetToken.index] || null;
  };
  const applyMonsterSlayerBonus = (frag, targetToken) => {
    if (!frag || frag.action !== 'damage') return frag;
    if (!spellPowerVsMonster || !formulaUsesSpellPowerForDamage) return frag;
    const targetTile = getTargetTile(targetToken);
    const isMonsterTarget = !!(targetTile && targetTile.hero && targetTile.hero.monster === true);
    if (!isMonsterTarget) return frag;
    const slayer = casterEffectsAndPassives.find(e => e && e.spellPowerVsMonster);
    return { ...frag, value: Number(frag.value || 0) + Number(spellPowerVsMonster), why: [...(frag.why || []), { l: `${(slayer && slayer.name) || 'bonus'} vs monster`, v: Number(spellPowerVsMonster) }] };
  };

  // Build canonical attack/heal payload fragments to be used per-target
  const buildAttackFragment = () => {
    if (!useSpec.formula) return null;
    if (useSpec.formula.type === 'attackPower') {
      let baseVal = useSpec.formula.value || 0;
      let val = (useSpec.formula && useSpec.formula.ignoreSpellPower) ? baseVal : (baseVal + casterSpellPower);
      const why = [{ l: 'base', v: Number(baseVal) }];
      if (useSpec.formula && useSpec.formula.ignoreSpellPower) { if (casterSpellPower) why.push({ l: 'Spell Power not counted', v: 0 }); }
      else why.push(...spellPowerParts);
      // Special formula modifier: add half of caster's missing health rounded down
      if (useSpec.formula && useSpec.formula.addCasterMissingHealthHalf && casterRef && casterRef.tile) {
        try {
          const casterTile = casterRef.tile;
          const maxHp = casterTile.hero && typeof casterTile.hero.health === 'number' ? Number(casterTile.hero.health) : 0;
          const curHp = typeof casterTile.currentHealth === 'number' ? Number(casterTile.currentHealth) : maxHp;
          const missing = Math.max(0, maxHp - curHp);
          const add = Math.floor(missing / 2);
          val = Number(val) + Number(add);
          if (add) why.push({ l: "half the caster's missing Health", v: add });
        } catch (err) { /* ignore and keep base val */ }
      }
      // Special formula modifier: add caster's current armor
      if (useSpec.formula && useSpec.formula.addCasterArmor && casterRef && casterRef.tile) {
        try {
          const casterArmor = (typeof casterRef.tile.currentArmor === 'number')
            ? Number(casterRef.tile.currentArmor)
            : (casterRef.tile.hero && typeof casterRef.tile.hero.armor === 'number' ? Number(casterRef.tile.hero.armor) : 0);
          val = Number(val) + Number(casterArmor);
          if (casterArmor) why.push({ l: "caster's Armor", v: Number(casterArmor) });
        } catch (err) { /* ignore and keep base val */ }
      }
      if (bonusDamage) why.push({ l: 'bonus damage', v: bonusDamage });
      const frag = { action: 'damage', value: Number(val) + bonusDamage, why };
      frag.armorMultiplier = typeof useSpec.formula.armorMultiplier === 'number' ? useSpec.formula.armorMultiplier : 1;
      if (useSpec.formula.ignoreArmor || casterIgnoresArmor) { frag.ignoreArmor = true; frag.ignoreArmorWhy = useSpec.formula.ignoreArmor ? 'spell' : ignoreArmorWhy; }
      // Mark if we need to add target's missing health per-target (for Execute spell)
      if (useSpec.formula.addTargetMissingHealth) frag.addTargetMissingHealth = true;
      return frag;
    }
    if (useSpec.formula.type === 'damage') {
      // 'damage' type represents flat damage (like pulse effects) - ignores armor and spell power by default
      const baseVal = useSpec.formula.value || 0;
      const why = [{ l: 'flat', v: Number(baseVal) }];
      if (bonusDamage) why.push({ l: 'bonus damage', v: bonusDamage });
      const frag = { action: 'damage', value: Number(baseVal) + bonusDamage, ignoreArmor: true, ignoreArmorWhy: 'spell', why };
      return frag;
    }
    if (useSpec.formula.type === 'roll') {
      const die = Number(useSpec.formula.die || 6);
      const base = Number(useSpec.formula.base || 0);
      const roll = Math.floor(Math.random() * die) + 1;
      const val = (useSpec.formula && useSpec.formula.ignoreSpellPower) ? (base + roll) : (base + roll + casterSpellPower);
      const why = [{ l: 'base', v: base }, { l: `d${die} roll`, v: roll }];
      if (!(useSpec.formula && useSpec.formula.ignoreSpellPower)) why.push(...spellPowerParts);
      if (bonusDamage) why.push({ l: 'bonus damage', v: bonusDamage });
      const frag = {
        action: 'damage',
        value: val + bonusDamage,
        why,
        ...(casterIgnoresArmor ? { ignoreArmor: true, ignoreArmorWhy } : {}),
      };
      if (!(useSpec.formula.suppressRollInfo === true || useSpec.formula.showRollInfo === false)) {
        frag.rollInfo = { die, base, roll, total: val + bonusDamage };
      }
      return frag;
    }
    // healPower: healing that scales with spell power (used by most healing spells)
    if (useSpec.formula.type === 'healPower') {
      const baseHeal = useSpec.formula.value || 0;
      const val = baseHeal + casterSpellPower;
      return { action: 'heal', value: val, why: [{ l: 'base', v: baseHeal }, ...spellPowerParts] };
    }
    // heal: flat healing that ignores spell power (used by effects, passives, dragonling self-heals)
    if (useSpec.formula.type === 'heal') {
      const baseHeal = useSpec.formula.value || 0;
      return { action: 'heal', value: baseHeal, why: [{ l: 'flat', v: baseHeal }] };
    }
    return null;
  };

  const attackFrag = buildAttackFragment();

  // resolve concrete target tokens now (returns [{board:'p1', index}])
  // Pass ownerRef if provided so adjacentToSelf can use owner's position
  // Pass bypassTriggers option if spell has post.bypassTriggers (e.g., basicAttack)
  const resolveOptions = {
    bypassTriggers: !!(useSpec.post && useSpec.post.bypassTriggers),
    isEffectDriven: !!ownerRef,
    ...(options && options.forceEnemySide ? { forceEnemySide: options.forceEnemySide } : {}),
    ...(options && options.forceAllySide ? { forceAllySide: options.forceAllySide } : {})
  };
  // Resolve all descriptors together (so 'adjacent' can find the anchor from previous descriptors),
  // but track which targets came from which descriptor for proper perTargetExtras mapping.
  payload.targets = [];
  const aimWhy = [];
  let aimRedirects = [];
  const descriptorIndexForTarget = []; // Track which descriptor index each target came from
  try {
    const descs = Array.isArray(payload.rawTargets) ? payload.rawTargets : (payload.rawTargets ? [payload.rawTargets] : []);
    
    // Resolve each descriptor individually to track which targets came from which descriptor
    // We need to accumulate the 'out' array so that adjacent targeting can anchor to previous targets
    let accumulatedTargets = [];
    for (let descIdx = 0; descIdx < descs.length; descIdx++) {
      const d = descs[descIdx];
      try {
        // For 'adjacent' type, we need to temporarily inject the previously resolved targets
        // into the targeting resolution context. We'll do this by resolving all descriptors
        // up to this point together, then taking only the new ones.
        const descsUpToNow = descs.slice(0, descIdx + 1);
        const explain = [];
        const allTargetsUpToNow = resolveTargets(descsUpToNow, casterRef, boards, ownerRef, { ...resolveOptions, explain }) || [];
        // How this descriptor's target was chosen (the earlier ones were
        // explained on their own turn), plus any redirects, for the log.
        const own = explain.filter(e => e && !e.redirect);
        if (own.length) aimWhy[descIdx] = own[own.length - 1];
        aimRedirects = explain.filter(e => e && e.redirect).map(e => e.redirect);
        
        // New targets are those beyond what we had before
        const newTargets = allTargetsUpToNow.slice(accumulatedTargets.length);
        
        if (newTargets.length > 0) {
          payload.targets.push(...newTargets);
          for (let j = 0; j < newTargets.length; j++) {
            descriptorIndexForTarget.push(descIdx);
          }
        } else {
          // No targets from this descriptor, push null placeholder
          payload.targets.push(null);
          descriptorIndexForTarget.push(descIdx);
        }
        
        accumulatedTargets = allTargetsUpToNow;
      } catch (e) {
        payload.targets.push(null);
        descriptorIndexForTarget.push(descIdx);
      }
    }
  } catch (e) {
    // Fallback: resolve whole array if anything goes wrong
    payload.targets = resolveTargets(payload.rawTargets, casterRef, boards, ownerRef, resolveOptions);
    // Can't track descriptor indices in fallback, so just use sequential indices
    for (let i = 0; i < payload.targets.length; i++) {
      descriptorIndexForTarget.push(i);
    }
  }

  if (descriptorIndexForTarget.length > 0) {
    payload._descriptorIndexForTarget = descriptorIndexForTarget.slice();
  }

  const resolvedTargetCount = (payload.targets || []).filter(t => t && typeof t.index === 'number' && !!t.board).length;
  const addResolvedTargetCountMultiplier = (useSpec && useSpec.formula && typeof useSpec.formula.addResolvedTargetCountMultiplier === 'number')
    ? Number(useSpec.formula.addResolvedTargetCountMultiplier)
    : 0;

  // Build per-target payloads: if a target is an ally and a post.secondaryHeal exists,
  // create a heal fragment for that target; otherwise use the attack fragment.
  payload.perTargetPayloads = [];
  // allow per-target extras (e.g., perTargetExtras[0] = { post: { removeTopPositiveEffect: true } })
  const perTargetExtras = Array.isArray(useSpec.perTargetExtras) ? useSpec.perTargetExtras : (Array.isArray(useSpec.perTargetPayloadExtras) ? useSpec.perTargetPayloadExtras : []);
  const secondary = (useSpec.post && useSpec.post.secondaryHeal) ? useSpec.post.secondaryHeal : null;
  const secondaryTargetsSelf = !!(secondary && String(secondary.target || '').toLowerCase() === 'self');
  const casterBoard = casterRef && casterRef.boardName && casterRef.boardName.startsWith('p1') ? 'p1' : (casterRef && casterRef.boardName && casterRef.boardName.startsWith('p2') ? 'p2' : 'p3');
  const hasResolvedAllyTarget = !!((payload.targets || []).some(t => t && t.board === casterBoard));
  const needsSecondarySelfFallback = secondaryTargetsSelf && !hasResolvedAllyTarget;
  let secondarySelfApplied = false;
  
  // Blood Drain conditional: compare caster health to target health
  const conditionalHealthCheck = useSpec.post && useSpec.post.conditionalOnCasterVsTargetHealth;
  const conditionalTargetVsCasterHealth = useSpec.post && useSpec.post.conditionalOnTargetVsCasterHealth;
  const casterHealth = casterRef && casterRef.tile ? (casterRef.tile.currentHealth != null ? casterRef.tile.currentHealth : (casterRef.tile.hero && casterRef.tile.hero.health) || 0) : 0;
  const rollPerTarget = !!(useSpec.formula && useSpec.formula.type === 'roll' && (useSpec.formula.rollPerTarget || useSpec.formula.perTarget));
  for (let i = 0; i < (payload.targets || []).length; i++) {
    const t = payload.targets[i];
    const targetBoard = t && t.board ? t.board : null;
    const isAlly = targetBoard === casterBoard;
    
    // Blood Drain: conditional damage/heal based on caster vs target health
    if (conditionalHealthCheck && t && !isAlly) {
      try {
        const boardArr = t.board === 'p1' ? (boards.p1Board || []) : (t.board === 'p2' ? (boards.p2Board || []) : (boards.p3Board || []));
        const targetTile = (boardArr || [])[t.index];
        const targetHealth = targetTile ? (targetTile.currentHealth != null ? targetTile.currentHealth : (targetTile.hero && targetTile.hero.health) || 0) : 0;
        
        if (casterHealth < targetHealth) {
          // Caster has less health: deal lessThan damage and optional heal for caster
          const lessThanDamage = (conditionalHealthCheck.lessThan && (conditionalHealthCheck.lessThan.damage ?? conditionalHealthCheck.lessThan.attackPower)) ?? 3;
          const healCaster = conditionalHealthCheck.lessThan ? conditionalHealthCheck.lessThan.healCaster : undefined;
          const dmg = lessThanDamage + casterSpellPower;
          const frag = { action: 'damage', value: dmg, armorMultiplier: 1 };
          if (typeof healCaster === 'number' && healCaster > 0) {
            frag.post = { healCasterAmount: healCaster + casterSpellPower }; // signal to engine to heal caster
          }
          payload.perTargetPayloads.push(frag);
        } else {
          // Caster has equal or more health: deal greaterOrEqual damage
          const greaterOrEqualDamage = (conditionalHealthCheck.greaterOrEqual && (conditionalHealthCheck.greaterOrEqual.damage ?? conditionalHealthCheck.greaterOrEqual.attackPower)) ?? 5;
          const dmg = greaterOrEqualDamage + casterSpellPower;
          const frag = { action: 'damage', value: dmg, armorMultiplier: 1 };
          payload.perTargetPayloads.push(frag);
        }
        continue;
      } catch (e) {
        // Fallback to default attack fragment on error
        payload.perTargetPayloads.push({ ...attackFrag });
        continue;
      }
    }

    // Conditional damage where bonus applies if target health is less than caster health (Titan - Flex)
    if (conditionalTargetVsCasterHealth && t && !isAlly) {
      try {
        const boardArr = t.board === 'p1' ? (boards.p1Board || []) : (t.board === 'p2' ? (boards.p2Board || []) : (boards.p3Board || []));
        const targetTile = (boardArr || [])[t.index];
        const targetHealth = targetTile ? (targetTile.currentHealth != null ? targetTile.currentHealth : (targetTile.hero && targetTile.hero.health) || 0) : 0;
        const targetLessThanCaster = targetHealth < casterHealth;

        const selected = targetLessThanCaster
          ? (conditionalTargetVsCasterHealth.targetLessThanCaster || conditionalTargetVsCasterHealth.lessThan)
          : (conditionalTargetVsCasterHealth.otherwise || conditionalTargetVsCasterHealth.greaterOrEqual);

        const baseDamage = (selected && (selected.damage ?? selected.attackPower))
          ?? (targetLessThanCaster ? 5 : 3);
        const frag = { action: 'damage', value: Number(baseDamage) + casterSpellPower, armorMultiplier: 1 };
        if (typeof selected?.healCaster === 'number' && selected.healCaster > 0) {
          frag.post = { healCasterAmount: Number(selected.healCaster) + casterSpellPower };
        }
        payload.perTargetPayloads.push(frag);
        continue;
      } catch (e) {
        payload.perTargetPayloads.push({ ...attackFrag });
        continue;
      }
    }
    
    if (isAlly && secondary) {
      // build heal fragment from secondary specification
      // Secondary heals use spell power by default (like healPower formula type)
      // Set ignoreSpellPower: true to make a flat heal (e.g., Dragonling self-heals)
      const secAmt = Number(secondary.amount || 0);
      const addSpellPower = (secondary.ignoreSpellPower === true) ? 0 : casterSpellPower;
      const frag = { action: 'heal', value: secAmt + addSpellPower, why: [{ l: 'base', v: secAmt }, ...(addSpellPower ? spellPowerParts : [])] };
      payload.perTargetPayloads.push(frag);
    } else if (attackFrag) {
      const attackFragForTarget = rollPerTarget ? buildAttackFragment() : attackFrag;
      // If the formula requests adding the target's missing health, compute it per-target
      if (attackFragForTarget && attackFragForTarget.addTargetMissingHealth) {
        const maxFormulaValue = (useSpec && useSpec.formula && typeof useSpec.formula.maxValue === 'number')
          ? Number(useSpec.formula.maxValue)
          : null;
        try {
          const tgt = payload.targets[i];
          const boardArr = (tgt && tgt.board === 'p1') ? (boards.p1Board || []) : (tgt && tgt.board === 'p2') ? (boards.p2Board || []) : (boards.p3Board || []);
          const tile = (boardArr || [])[tgt && typeof tgt.index === 'number' ? tgt.index : -1];
          if (tile && tile.hero) {
            const maxHp = tile.hero.health || 0;
            const curHp = (tile.currentHealth != null) ? tile.currentHealth : maxHp;
            const missingHp = Math.max(0, maxHp - curHp);
            const fragCopy = { ...attackFragForTarget };
            fragCopy.value = Number(fragCopy.value || 0) + missingHp;
            fragCopy.why = [...(fragCopy.why || []), { l: "target's missing Health", v: missingHp }];
            delete fragCopy.addTargetMissingHealth; // Remove the marker
            if (maxFormulaValue != null && fragCopy.value > maxFormulaValue) {
              fragCopy.why.push({ l: `capped at ${maxFormulaValue}`, v: maxFormulaValue - fragCopy.value });
              fragCopy.value = maxFormulaValue;
            }
            payload.perTargetPayloads.push(fragCopy);
          } else {
            // No valid target, use base damage
            const fragCopy = { ...attackFragForTarget };
            delete fragCopy.addTargetMissingHealth;
            if (maxFormulaValue != null) {
              fragCopy.value = Math.min(Number(fragCopy.value || 0), maxFormulaValue);
            }
            payload.perTargetPayloads.push(fragCopy);
          }
        } catch (err) {
          // Fallback to base damage on error
          const fragCopy = { ...attackFragForTarget };
          delete fragCopy.addTargetMissingHealth;
          if (maxFormulaValue != null) {
            fragCopy.value = Math.min(Number(fragCopy.value || 0), maxFormulaValue);
          }
          payload.perTargetPayloads.push(fragCopy);
        }
      } else if (useSpec.formula && useSpec.formula.addTargetArmor) {
        try {
          const tgt = payload.targets[i];
          const boardArr = (tgt && tgt.board === 'p1') ? (boards.p1Board || []) : (tgt && tgt.board === 'p2') ? (boards.p2Board || []) : (boards.p3Board || []);
          const tile = (boardArr || [])[tgt && typeof tgt.index === 'number' ? tgt.index : -1];
          const targetArmor = (tile && typeof tile.currentArmor === 'number') ? Number(tile.currentArmor) : 0;
          const fragCopy = { ...attackFragForTarget };
          fragCopy.value = Number(fragCopy.value || 0) + targetArmor;
          if (targetArmor) fragCopy.why = [...(fragCopy.why || []), { l: "target's Armor", v: targetArmor }];
          payload.perTargetPayloads.push(fragCopy);
        } catch (e) {
          payload.perTargetPayloads.push({ ...attackFragForTarget });
        }
      } else if (useSpec.formula && typeof useSpec.formula.addTargetCurrentHealthDivisor === 'number') {
        try {
          const tgt = payload.targets[i];
          const boardArr = (tgt && tgt.board === 'p1') ? (boards.p1Board || []) : (tgt && tgt.board === 'p2') ? (boards.p2Board || []) : (boards.p3Board || []);
          const tile = (boardArr || [])[tgt && typeof tgt.index === 'number' ? tgt.index : -1];
          const currentHealth = (tile && typeof tile.currentHealth === 'number')
            ? Number(tile.currentHealth)
            : (tile && tile.hero && typeof tile.hero.health === 'number' ? Number(tile.hero.health) : 0);
          const divisor = Math.max(1, Number(useSpec.formula.addTargetCurrentHealthDivisor || 1));
          const added = Math.floor(Math.max(0, currentHealth) / divisor);
          const fragCopy = { ...attackFragForTarget };
          fragCopy.value = Number(fragCopy.value || 0) + added;
          if (added) fragCopy.why = [...(fragCopy.why || []), { l: `target's Health ÷ ${divisor}`, v: added }];
          payload.perTargetPayloads.push(fragCopy);
        } catch (e) {
          payload.perTargetPayloads.push({ ...attackFragForTarget });
        }
      } else if (useSpec.formula && useSpec.formula.addTargetCurrentRowCasts) {
        try {
          const tgt = payload.targets[i];
          const boardArr = (tgt && tgt.board === 'p1') ? (boards.p1Board || []) : (tgt && tgt.board === 'p2') ? (boards.p2Board || []) : (boards.p3Board || []);
          const tile = (boardArr || [])[tgt && typeof tgt.index === 'number' ? tgt.index : -1];
          const targetSide = (tgt && tgt.board) || null;
          const rowKey = (typeof tgt?.index === 'number' && targetSide) ? indexToRow(tgt.index, targetSide) : null;
          const rowCastsRemaining = (rowKey && tile && tile._castsRemaining && typeof tile._castsRemaining[rowKey] === 'number')
            ? Number(tile._castsRemaining[rowKey])
            : (rowKey && tile && tile.hero && tile.hero.spells && tile.hero.spells[rowKey] && typeof tile.hero.spells[rowKey].casts === 'number')
              ? Number(tile.hero.spells[rowKey].casts)
              : 0;
          const fragCopy = { ...attackFragForTarget };
          fragCopy.value = Number(fragCopy.value || 0) + Math.max(0, rowCastsRemaining);
          if (rowCastsRemaining > 0) fragCopy.why = [...(fragCopy.why || []), { l: "target's casts left in its row", v: rowCastsRemaining }];
          payload.perTargetPayloads.push(fragCopy);
        } catch (e) {
          payload.perTargetPayloads.push({ ...attackFragForTarget });
        }
      } else if (useSpec.formula && useSpec.formula.addTargetSpeed) {
        try {
          const tgt = payload.targets[i];
          const boardArr = (tgt && tgt.board === 'p1') ? (boards.p1Board || []) : (tgt && tgt.board === 'p2') ? (boards.p2Board || []) : (boards.p3Board || []);
          const tile = (boardArr || [])[tgt && typeof tgt.index === 'number' ? tgt.index : -1];
          const targetSpeed = (tile && typeof tile.currentSpeed === 'number')
            ? Number(tile.currentSpeed)
            : (tile && tile.hero && typeof tile.hero.speed === 'number' ? Number(tile.hero.speed) : 0);
          const fragCopy = { ...attackFragForTarget };
          fragCopy.value = Number(fragCopy.value || 0) + targetSpeed;
          if (targetSpeed) fragCopy.why = [...(fragCopy.why || []), { l: "target's Speed", v: targetSpeed }];
          payload.perTargetPayloads.push(fragCopy);
        } catch (e) {
          payload.perTargetPayloads.push({ ...attackFragForTarget });
        }
      } else if (useSpec.formula && useSpec.formula.divideByTargetSpeed) {
        try {
          const tgt = payload.targets[i];
          const boardArr = (tgt && tgt.board === 'p1') ? (boards.p1Board || []) : (tgt && tgt.board === 'p2') ? (boards.p2Board || []) : (boards.p3Board || []);
          const tile = (boardArr || [])[tgt && typeof tgt.index === 'number' ? tgt.index : -1];
          const targetSpeedRaw = (tile && typeof tile.currentSpeed === 'number')
            ? Number(tile.currentSpeed)
            : (tile && tile.hero && typeof tile.hero.speed === 'number' ? Number(tile.hero.speed) : 0);
          const targetSpeed = Math.max(1, targetSpeedRaw);
          const numerator = Number(attackFragForTarget.value || 0);
          const quotient = numerator / targetSpeed;
          const fragCopy = { ...attackFragForTarget };
          fragCopy.value = useSpec.formula.roundUp ? Math.ceil(quotient) : Math.floor(quotient);
          fragCopy.why = [{ l: `${numerator} ÷ target's Speed ${targetSpeed}${targetSpeedRaw < 1 ? ' (minimum 1)' : ''}, rounded ${useSpec.formula.roundUp ? 'up' : 'down'}`, v: fragCopy.value }];
          payload.perTargetPayloads.push(fragCopy);
        } catch (e) {
          payload.perTargetPayloads.push({ ...attackFragForTarget });
        }
      } else if (useSpec.formula && useSpec.formula.addTargetEffectNameCount) {
        try {
          const tgt = payload.targets[i];
          const boardArr = (tgt && tgt.board === 'p1') ? (boards.p1Board || []) : (tgt && tgt.board === 'p2') ? (boards.p2Board || []) : (boards.p3Board || []);
          const tile = (boardArr || [])[tgt && typeof tgt.index === 'number' ? tgt.index : -1];
          const effectName = useSpec.formula.addTargetEffectNameCount;
          const mult = (typeof useSpec.formula.addTargetEffectCountMultiplier === 'number') ? Number(useSpec.formula.addTargetEffectCountMultiplier) : 1;
          const count = (tile && tile.effects) ? tile.effects.filter(e => e && e.name === effectName).length : 0;
          const fragCopy = { ...attackFragForTarget };
          fragCopy.value = Number(fragCopy.value || 0) + (count * mult);
          if (count) fragCopy.why = [...(fragCopy.why || []), { l: `${count} × ${effectName}${mult !== 1 ? ` × ${mult}` : ''}`, v: count * mult }];
          payload.perTargetPayloads.push(fragCopy);
        } catch (e) {
          payload.perTargetPayloads.push({ ...attackFragForTarget });
        }
      } else if (useSpec.formula && useSpec.formula.addTargetAugmentCount) {
        try {
          const tgt = payload.targets[i];
          const boardArr = (tgt && tgt.board === 'p1') ? (boards.p1Board || []) : (tgt && tgt.board === 'p2') ? (boards.p2Board || []) : (boards.p3Board || []);
          const tile = (boardArr || [])[tgt && typeof tgt.index === 'number' ? tgt.index : -1];
          const multiplier = (typeof useSpec.formula.addTargetAugmentMultiplier === 'number')
            ? Number(useSpec.formula.addTargetAugmentMultiplier)
            : 1;
          const augmentCount = Array.isArray(tile && tile.hero && tile.hero._towerAugments)
            ? tile.hero._towerAugments.length
            : (Array.isArray(tile && tile.hero && tile.hero.augments) ? tile.hero.augments.length : 0);
          const fragCopy = { ...attackFragForTarget };
          fragCopy.value = Number(fragCopy.value || 0) + (Number(augmentCount || 0) * multiplier);
          if (augmentCount) fragCopy.why = [...(fragCopy.why || []), { l: `${augmentCount} augments × ${multiplier}`, v: augmentCount * multiplier }];
          payload.perTargetPayloads.push(fragCopy);
        } catch (e) {
          payload.perTargetPayloads.push({ ...attackFragForTarget });
        }
      } else if (useSpec.formula && typeof useSpec.formula.addTargetEffectsMultiplier === 'number') {
        try {
          const tgt = payload.targets[i];
          const boardArr = (tgt && tgt.board === 'p1') ? (boards.p1Board || []) : (tgt && tgt.board === 'p2') ? (boards.p2Board || []) : (boards.p3Board || []);
          const tile = (boardArr || [])[tgt && typeof tgt.index === 'number' ? tgt.index : -1];
          const buffCount = (tile && tile.effects) ? (tile.effects.filter(e => e && e.kind === 'buff').length) : 0;
          const fragCopy = { ...attackFragForTarget };
          fragCopy.value = Number(fragCopy.value || 0) + (buffCount * Number(useSpec.formula.addTargetEffectsMultiplier || 0));
          if (buffCount) fragCopy.why = [...(fragCopy.why || []), { l: `${buffCount} buffs × ${useSpec.formula.addTargetEffectsMultiplier}`, v: buffCount * Number(useSpec.formula.addTargetEffectsMultiplier || 0) }];
          payload.perTargetPayloads.push(fragCopy);
        } catch (e) {
          payload.perTargetPayloads.push({ ...attackFragForTarget });
        }
      } else {
        payload.perTargetPayloads.push({ ...attackFragForTarget });
      }

      // Support self secondary heals even when the spec does not include an explicit self target.
      // Example: Siphon should damage enemy target(s) and still heal caster once.
      if (needsSecondarySelfFallback && !secondarySelfApplied) {
        const lastIdx = payload.perTargetPayloads.length - 1;
        const frag = payload.perTargetPayloads[lastIdx];
        if (frag && frag.action === 'damage') {
          const secAmt = Number(secondary.amount || 0);
          const addSpellPower = (secondary.ignoreSpellPower === true) ? 0 : casterSpellPower;
          const healAmount = secAmt + addSpellPower;
          if (healAmount > 0) {
            frag.post = { ...(frag.post || {}), healCasterAmount: healAmount };
            secondarySelfApplied = true;
          }
        }
      }
    } else {
      payload.perTargetPayloads.push({ action: null });
    }

    payload.perTargetPayloads[i] = applyMonsterSlayerBonus(payload.perTargetPayloads[i], t);

    // Merge any per-target extras into the perTargetPayload entry
    // Use the descriptor index (not target index) to look up the correct perTargetExtras entry
    try {
      const descIdx = descriptorIndexForTarget[i];
      const extra = perTargetExtras && typeof descIdx === 'number' && perTargetExtras[descIdx] ? perTargetExtras[descIdx] : null;
      if (extra && typeof extra === 'object') {
        const before = payload.perTargetPayloads[i] || {};
        payload.perTargetPayloads[i] = { ...before, ...extra };
        // addValue: this target's own base damage, added to what the formula
        // gave (Spell Power and other bonuses still count).
        if (typeof extra.addValue === 'number') {
          const merged = payload.perTargetPayloads[i];
          merged.value = Number(before.value || 0) + extra.addValue;
          const rest = (before.why || []).filter(w => !(w.l === 'base' && !w.v));
          merged.why = [{ l: 'base', v: extra.addValue }, ...rest];
          delete merged.addValue;
        }
        // A fixed value for this target replaces the calculated one.
        if (typeof extra.value === 'number' && extra.value !== before.value) payload.perTargetPayloads[i].why = [{ l: 'fixed for this target', v: extra.value }];
      }
    } catch (e) {}
  }

  if (addResolvedTargetCountMultiplier !== 0 && resolvedTargetCount > 0) {
    for (let i = 0; i < (payload.perTargetPayloads || []).length; i++) {
      const frag = payload.perTargetPayloads[i];
      if (!frag || frag.action !== 'damage') continue;
      frag.value = Number(frag.value || 0) + (resolvedTargetCount * addResolvedTargetCountMultiplier);
      frag.why = [...(frag.why || []), { l: `${resolvedTargetCount} targets × ${addResolvedTargetCountMultiplier}`, v: resolvedTargetCount * addResolvedTargetCountMultiplier }];
    }
  }

  // Anything the breakdown missed shows as "other", so it always adds up.
  (payload.perTargetPayloads || []).forEach(frag => {
    if (!frag || !Array.isArray(frag.why) || typeof frag.value !== 'number') return;
    const sum = frag.why.reduce((n, w) => n + Number(w.v || 0), 0);
    if (sum !== frag.value) frag.why = [...frag.why, { l: 'other', v: frag.value - sum }];
  });

  payload.aimWhy = { targets: aimWhy, redirects: aimRedirects };
  payload._spec = useSpec;
  return payload;
}

// Every effect placed gets its own number, so the board can point at it.
let lastFx = Date.now();

// { name, side } of a hero, as an effect remembers it.
export function heroCredit(ref) {
  const hero = ref && ref.tile && ref.tile.hero;
  return hero && hero.name ? { name: hero.name, side: String(ref.boardName || '').slice(0, 2) } : null;
}

// For showing on the hero's card, each effect keeps who first cast it (`by`)
// and, if it was stolen or spread, the hero it last came through (`movedBy`).
// An effect that already has a `by` is being moved by ownerRef; `credit` says
// both outright when ownerRef is not the one to name.
export function applyEffectsToTile(tile, effects = [], addLog, ownerRef = null, credit = null) {
  if (!tile) return;
  tile.effects = tile.effects || [];
  for (const e of effects) {
    // normalize explicit permanent markers to a non-numeric sentinel (null)
    let copy = { ...e, fx: ++lastFx };
    if (copy.duration === 'permanent' || copy.duration === 'forever' || copy.duration === Infinity || copy.duration === -1) {
      copy.duration = null;
    }
    copy = capHealingEffectDuration(copy);
    const owner = heroCredit(ownerRef);
    const by = (credit && credit.by) || e.by || owner;
    const movedBy = credit ? credit.movedBy : (e.by ? owner : null);
    delete copy.movedBy;
    if (by) copy.by = by;
    if (by && movedBy) copy.movedBy = movedBy;
    // annotate who applied this effect when available (used by triggered spellSpecs)
    if (ownerRef) {
      copy.appliedBy = ownerRef;
      try {
        if (ownerRef && ownerRef.tile) ensureHeroInstanceId(ownerRef.tile);
        copy.appliedByHeroId = ownerRef && ownerRef.tile && ownerRef.tile.hero ? ownerRef.tile.hero.id : undefined;
        copy.appliedByHeroInstanceId = ownerRef && ownerRef.tile && ownerRef.tile.hero ? ownerRef.tile.hero._instanceId : undefined;
        copy.appliedByBoardName = ownerRef && ownerRef.boardName ? ownerRef.boardName : undefined;
        copy.appliedByIndex = typeof ownerRef.index === 'number' ? ownerRef.index : undefined;
        // The cast that applied it (see castUid in battleEngine), if any.
        if (ownerRef.tile && ownerRef.tile._castUid) copy.appliedByCastUid = ownerRef.tile._castUid;
      } catch (e) {}
    }
    // push the new effect (newest at end). Enforce the 4-slot limit on
    // visible effects only so hidden effects do not crowd out UI slots.
    tile.effects.push(copy);
    try {
      const visibleCount = tile.effects.filter(ef => ef && !ef._hidden).length;
      if (visibleCount > 4) {
        const oldestVisibleIdx = tile.effects.findIndex(ef => ef && !ef._hidden && !ef._mapEffect);
        if (oldestVisibleIdx !== -1) {
          const removed = tile.effects.splice(oldestVisibleIdx, 1)[0];
          addLog && addLog(`  > Effect ${removed && removed.name} was bumped off due to effect limit`);
        }
      }
    } catch (e) {}
    addLog && addLog(`  > Applied effect ${e.name} to tile`);
  }
  // after applying effects, recompute runtime modifiers so visible stats update
  try { recomputeModifiers(tile); } catch (e) {}
}

// Recompute runtime modifiers (armor, speed, spellPower) for a tile based on
// its hero base stats and current active effects. Call this after applying
// or removing effects so the visible stats reflect modifiers.
// Moved to shared/gameLogic.js

// Helper: return true if this tile's hero is allowed to have zero or negative speed
export function canHaveZeroSpeed(tile) {
  return !!(tile && tile.hero && tile.hero.allowZeroSpeed === true);
}

// Helper: enforce the global speed floor (1) unless an exception is present
export function capSpeedForTile(tile, speed) {
  const s = Number(typeof speed === 'number' ? speed : (speed == null ? 0 : Number(speed)));
  return canHaveZeroSpeed(tile) ? s : Math.max(1, s);
}

export default { buildPayloadFromSpec, applyEffectsToTile };

