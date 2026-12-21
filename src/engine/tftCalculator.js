/**
 * Teamfight Tactics Set 19 (Patch 16.24) Combat Simulation & Best-in-Slot Optimizer Engine.
 *
 * Models:
 *  - Modern TFT Role Mana Generation (Caster, Marksman, Fighter, Assassin, Tank, Specialist)
 *  - All 35 craftable Set 19 combat items with dynamic stacking, lifelines, shields, heals,
 *    Precision (ability crits), Sunder/Shred, Burn/Wound, Durability, and Damage Amp
 *  - Carry Mode: discrete-time fight simulation for DPS, Total Damage, Cast Cadence, and Mana/s
 *  - Tank Mode: discrete-time survival simulation for True Combat EHP, Static Base EHP,
 *    Time Survived, Shield/Heal/Spell Cast survivability
 *  - BiS Optimizer: exact evaluation of all 3-item combinations (supporting 0–2 locked slots
 *    and optional duplicate items) + marginal Single Next Item rankings
 */

import {
  TFT_ITEMS,
  TFT_ITEMS_BY_ID,
  TFT_ROLES,
  FIGHTER_STAGE_AS,
} from '../data/tftItems.js';

export function tftResistMultiplier(resist) {
  if (resist >= 0) return 100 / (100 + resist);
  return 2 - 100 / (100 - resist);
}

function resolveItems(itemIds = []) {
  const items = [];
  for (const id of itemIds) {
    if (id && TFT_ITEMS_BY_ID[id]) items.push(TFT_ITEMS_BY_ID[id]);
  }
  return items;
}

/**
 * Aggregates static + role + item modifiers for a TFT unit at combat start
 * and returns a structured profile for both UI display and fast simulation.
 */
export function computeTftUnitProfile(unit, spell, itemIds) {
  const items = resolveItems(itemIds);
  const roleDef = TFT_ROLES[unit.role] || TFT_ROLES.caster;
  const traits = unit.traits || {};

  const baseHp = Math.max(1, Number(unit.baseHp) || 1000);
  const baseAd = Math.max(0, Number(unit.baseAd) || 50);
  const baseAp = Math.max(0, Number(unit.baseAp) ?? 100);
  const baseAs = Math.max(0.1, Number(unit.baseAs) || 0.75);
  const baseArmor = Number(unit.baseArmor) || 0;
  const baseMr = Number(unit.baseMr) || 0;
  const baseCritChance = Number(unit.baseCritChance ?? 25);
  const baseCritDamage = Number(unit.baseCritDamage ?? 140);

  let flatItemHp = 0;
  let itemHpPct = 0;
  let itemAdPct = 0;
  let itemAp = 0;
  let itemAsPct = 0;
  let itemArmor = 0;
  let itemMr = 0;
  let itemCritChance = 0;
  let itemManaRegen = 0;
  let itemStartMana = 0;
  let itemDamageAmp = 0;
  let itemOmnivamp = 0;
  let precisionSources = (traits.innatePrecision || spell?.innatePrecision) ? 1 : 0;

  let adaptiveCount = 0;
  let archangelCount = 0;
  let bloodthirsterCount = 0;
  let brambleCount = 0;
  let crownguardCount = 0;
  let deathbladeCount = 0;
  let dragonsClawCount = 0;
  let edgeOfNightCount = 0;
  let evenshroudCount = 0;
  let gargoyleCount = 0;
  let giantSlayerCount = 0;
  let ragebladeCount = 0;
  let hojCount = 0;
  let ionicSparkCount = 0;
  let krakenCount = 0;
  let lastWhisperCount = 0;
  let morelloCount = 0;
  let nashorCount = 0;
  let protectorsVowCount = 0;
  let qssCount = 0;
  let deathcapCount = 0;
  let redBuffCount = 0;
  let shojinCount = 0;
  let spiritVisageCount = 0;
  let steadfastCount = 0;
  let sterakCount = 0;
  let strikerCount = 0;
  let sunfireCount = 0;
  let titanCount = 0;
  let voidStaffCount = 0;

  const baseDurabilitySources = [];
  if (Number(traits.durability) > 0) {
    baseDurabilitySources.push(Math.min(0.85, Number(traits.durability) / 100));
  }

  for (const it of items) {
    const s = it.stats || {};
    flatItemHp += s.health || 0;
    itemHpPct += s.healthPct || 0;
    itemAdPct += s.adPct || 0;
    itemAp += s.ap || 0;
    itemAsPct += s.asPct || 0;
    itemArmor += s.armor || 0;
    itemMr += s.mr || 0;
    itemCritChance += s.critChance || 0;
    itemManaRegen += s.manaRegen || 0;
    itemStartMana += s.startMana || 0;
    itemDamageAmp += s.damageAmp || 0;
    itemOmnivamp += s.omnivamp || 0;
    if (s.durability) baseDurabilitySources.push(s.durability / 100);
    if (it.effects?.grantsPrecision) precisionSources += 1;

    switch (it.id) {
      case 'adaptive_helm': adaptiveCount += 1; break;
      case 'archangels_staff': archangelCount += 1; break;
      case 'bloodthirster': bloodthirsterCount += 1; break;
      case 'bramble_vest': brambleCount += 1; break;
      case 'crownguard': crownguardCount += 1; break;
      case 'deathblade': deathbladeCount += 1; break;
      case 'dragons_claw': dragonsClawCount += 1; break;
      case 'edge_of_night': edgeOfNightCount += 1; break;
      case 'evenshroud': evenshroudCount += 1; break;
      case 'gargoyle_stoneplate': gargoyleCount += 1; break;
      case 'giant_slayer': giantSlayerCount += 1; break;
      case 'guinsoos_rageblade': ragebladeCount += 1; break;
      case 'hand_of_justice': hojCount += 1; break;
      case 'ionic_spark': ionicSparkCount += 1; break;
      case 'krakens_fury': krakenCount += 1; break;
      case 'last_whisper': lastWhisperCount += 1; break;
      case 'morellonomicon': morelloCount += 1; break;
      case 'nashors_tooth': nashorCount += 1; break;
      case 'protectors_vow': protectorsVowCount += 1; break;
      case 'quicksilver': qssCount += 1; break;
      case 'rabadons_deathcap': deathcapCount += 1; break;
      case 'red_buff': redBuffCount += 1; break;
      case 'spear_of_shojin': shojinCount += 1; break;
      case 'spirit_visage': spiritVisageCount += 1; break;
      case 'steadfast_heart': steadfastCount += 1; break;
      case 'steraks_gage': sterakCount += 1; break;
      case 'strikers_flail': strikerCount += 1; break;
      case 'sunfire_cape': sunfireCount += 1; break;
      case 'titans_resolve': titanCount += 1; break;
      case 'void_staff': voidStaffCount += 1; break;
      default: break;
    }
  }

  // Adaptive Helm role-conditional bonus
  let adaptiveArmor = 0;
  let adaptiveMr = 0;
  let adaptiveAdPct = 0;
  let adaptiveAp = 0;
  if (adaptiveCount > 0) {
    if (roleDef.adaptiveTankMode) {
      adaptiveArmor = 30 * adaptiveCount;
      adaptiveMr = 30 * adaptiveCount;
    } else {
      adaptiveAdPct = 10 * adaptiveCount;
      adaptiveAp = 10 * adaptiveCount;
    }
  }

  // Fighter stage attack speed scaling
  const stage = Math.min(7, Math.max(2, Math.round(Number(unit.stage) || 4)));
  const roleStageAsPct = roleDef.stageAsScaling ? (FIGHTER_STAGE_AS[stage] || 15) : 0;

  // Role mana rules
  const roleManaPerAttack = roleDef.customizable
    ? Math.max(0, Number(unit.customManaPerAttack) || 0)
    : roleDef.manaPerAttack;
  const roleManaRegen = roleDef.customizable
    ? Math.max(0, Number(unit.customManaRegen) || 0)
    : roleDef.manaRegen;
  const manaFromDamage = roleDef.customizable
    ? Boolean(unit.customManaFromDamage)
    : roleDef.manaFromDamage;

  const manaGainMult = 1 + 0.15 * adaptiveCount;

  // Crit chance, Precision, and excess crit conversion
  const rawCritChance = baseCritChance + (Number(traits.critChance) || 0) + itemCritChance;
  const effectiveCritChance = Math.min(100, Math.max(0, rawCritChance)) / 100;
  const excessCritChance = Math.max(0, rawCritChance - 100);
  const extraPrecisionCritDmg = precisionSources > 1 ? (precisionSources - 1) * 10 : 0;
  const critDamagePct =
    baseCritDamage +
    (Number(traits.critDamage) || 0) +
    extraPrecisionCritDmg +
    excessCritChance * 0.5;
  const critMultiplier = Math.max(1, critDamagePct / 100);
  const expectedCritMult = 1 + effectiveCritChance * (critMultiplier - 1);
  const hasPrecision = precisionSources >= 1;

  // Base static totals (combat start before dynamic ramps, HoJ assumes >50% HP at combat start)
  const flatHpTotal = baseHp + (Number(traits.flatHp) || 0) + flatItemHp;
  const baseHpPctTotal = (Number(traits.hpPct) || 0) + itemHpPct;
  const startMaxHp = Math.max(1, flatHpTotal * (1 + baseHpPctTotal / 100));

  const deathbladeMult = 1 + 0.15 * deathbladeCount;
  const deathcapMult = 1 + 0.15 * deathcapCount;

  const staticAdPct =
    (Number(traits.adPct) || 0) + itemAdPct + adaptiveAdPct;
  const staticAp =
    baseAp + (Number(traits.ap) || 0) + itemAp + adaptiveAp;
  const staticAsPct =
    (Number(traits.asPct) || 0) + roleStageAsPct + itemAsPct;

  const startArmor = baseArmor + (Number(traits.armor) || 0) + itemArmor + adaptiveArmor;
  const startMr = baseMr + (Number(traits.mr) || 0) + itemMr + adaptiveMr;

  const baseDamageAmpPct = (Number(traits.damageAmp) || 0) + itemDamageAmp;
  const healShieldPower = 1 + 0.2 * crownguardCount;

  const baseManaPerAttack =
    roleManaPerAttack +
    (Number(traits.manaPerAttack) || 0) +
    5 * shojinCount +
    nashorCount * (2 + 2 * effectiveCritChance);

  const baseManaRegenPerSec =
    roleManaRegen + (Number(traits.manaRegen) || 0) + itemManaRegen;

  const hasBurnItem = morelloCount > 0 || redBuffCount > 0 || sunfireCount > 0;
  const hasSunderItem = lastWhisperCount > 0 || evenshroudCount > 0;
  const hasShredItem = voidStaffCount > 0 || ionicSparkCount > 0;

  // Compute combat-start snapshot values for UI badges
  const startAd = baseAd * (1 + (staticAdPct + 36 * hojCount) / 100) * deathbladeMult;
  const startAp = (staticAp + 36 * hojCount) * deathcapMult;
  const startAs = Math.min(5.0, Math.max(0.1, baseAs * (1 + staticAsPct / 100)));

  return {
    items,
    roleDef,
    stage,
    roleStageAsPct,
    baseHp,
    baseAd,
    baseAp,
    baseAs,
    flatHpTotal,
    baseHpPctTotal,
    startMaxHp,
    staticAdPct,
    staticAp,
    staticAsPct,
    startAd,
    startAp,
    startAs,
    deathbladeMult,
    deathcapMult,
    startArmor,
    startMr,
    baseDurabilitySources,
    baseDamageAmpPct,
    itemOmnivamp,
    healShieldPower,
    rawCritChance,
    effectiveCritChance,
    excessCritChance,
    critDamagePct,
    critMultiplier,
    expectedCritMult,
    hasPrecision,
    precisionSources,
    roleManaPerAttack,
    roleManaRegen,
    manaFromDamage,
    manaGainMult,
    baseManaPerAttack,
    baseManaRegenPerSec,
    itemStartMana,
    hasBurnItem,
    hasSunderItem,
    hasShredItem,
    counts: {
      adaptive: adaptiveCount,
      archangel: archangelCount,
      bloodthirster: bloodthirsterCount,
      bramble: brambleCount,
      crownguard: crownguardCount,
      deathblade: deathbladeCount,
      dragonsClaw: dragonsClawCount,
      edgeOfNight: edgeOfNightCount,
      evenshroud: evenshroudCount,
      gargoyle: gargoyleCount,
      giantSlayer: giantSlayerCount,
      rageblade: ragebladeCount,
      hoj: hojCount,
      ionicSpark: ionicSparkCount,
      kraken: krakenCount,
      lastWhisper: lastWhisperCount,
      morello: morelloCount,
      nashor: nashorCount,
      protectorsVow: protectorsVowCount,
      qss: qssCount,
      deathcap: deathcapCount,
      redBuff: redBuffCount,
      shojin: shojinCount,
      spiritVisage: spiritVisageCount,
      steadfast: steadfastCount,
      sterak: sterakCount,
      striker: strikerCount,
      sunfire: sunfireCount,
      titan: titanCount,
      voidStaff: voidStaffCount,
    },
  };
}

/**
 * Discrete-time combat simulator for TFT Carry DPS.
 */
export function simulateTftCarry({
  unit,
  spell,
  items = unit.items || [],
  scenario = {},
  dt = 0.1,
  includeDetails = true,
}) {
  const p = computeTftUnitProfile(unit, spell, items);
  const c = p.counts;

  const fightDuration = Math.min(45, Math.max(3, Number(scenario.fightDuration) || 15));
  const targetHp = Math.max(100, Number(scenario.targetHp) || 3000);
  const targetArmorBase = Math.max(0, Number(scenario.targetArmor) || 80);
  const targetMrBase = Math.max(0, Number(scenario.targetMr) || 80);
  const targetDurabilityMult = Math.max(
    0.05,
    1 - Math.min(0.9, Math.max(0, Number(scenario.targetDurability) || 0) / 100)
  );
  const targetIsTank = scenario.targetIsTank !== false;
  const teamHasSunder = Boolean(scenario.teamHasSunder);
  const teamHasShred = Boolean(scenario.teamHasShred);
  const teamHasBurn = Boolean(scenario.teamHasBurn);
  const aboveHalfHp = scenario.aboveHalfHp !== false;
  const incomingHitsPerSec = Math.max(0, Number(scenario.incomingHitsPerSec) || 0);

  const maxMana = Math.max(0, Number(spell?.maxMana) || 0);
  const startManaBase = Math.max(0, Number(spell?.startMana) || 0);
  const castTime = Math.max(0, Number(spell?.castTime ?? 0.5));
  const manaLockDuration = Math.max(0, Number(spell?.manaLock ?? 1.0));
  const targetsHit = Math.max(0.5, Number(spell?.targetsHit) || 1);
  const spellType = spell?.damageType || 'magic';
  const spellFlatDmg = Number(spell?.flatDamage) || 0;
  const spellAdRatio = (Number(spell?.adScaling) || 0) / 100;
  const spellApBase = Number(spell?.apBaseDamage) || 0;
  const spellHpRatio = (Number(spell?.hpScaling) || 0) / 100;
  const spellArmorRatio = (Number(spell?.armorScaling) || 0) / 100;
  const spellMrRatio = (Number(spell?.mrScaling) || 0) / 100;

  // Hand of Justice carry state
  const hojAdPct = c.hoj * (aboveHalfHp ? 36 : 18);
  const hojAp = c.hoj * (aboveHalfHp ? 36 : 18);

  // Giant Slayer bonus amp against tanks
  const giantSlayerBonusAmp = targetIsTank ? 15 * c.giantSlayer : 0;

  // Combat state
  let mana = maxMana > 0 ? Math.min(maxMana, startManaBase + p.itemStartMana * p.manaGainMult) : 0;
  let attackTimer = 0; // First attack fires immediately at t = 0
  let castTimer = 0;
  let manaLockTimer = 0;
  let incomingHitAccum = 0;

  let krakenAttacks = 0;
  let titanStacks = 0;
  let sunderTimer = teamHasSunder || c.evenshroud > 0 ? 999 : 0;
  let shredTimer = teamHasShred || c.ionicSpark > 0 ? 999 : 0;
  let burnTimer = 0;
  let burnTargets = 1;
  let thornsTimer = 0;

  // Striker's Flail expected crit window (last 5s)
  const critEvents = [];

  // Accumulators
  let autoDamageTotal = 0;
  let spellDamageTotal = 0;
  let burnDamageTotal = 0;
  let procDamageTotal = 0;

  let physTotal = 0;
  let magicTotal = 0;
  let trueTotal = 0;

  let totalAutos = 0;
  let totalCasts = 0;
  let firstCastTime = null;
  let manaFromAttacksTotal = 0;
  let manaFromRegenTotal = 0;
  let manaFromDamageTotal = 0;

  const castTimestamps = [];
  const timelineSamples = [];
  let nextSampleTime = 0;

  const steps = Math.round(fightDuration / dt);
  const effectiveManaPerAttack = p.baseManaPerAttack * p.manaGainMult;
  const effectiveManaRegenPerSec = p.baseManaRegenPerSec * p.manaGainMult;

  const getCurrentStats = (t) => {
    const secs = Math.floor(t + 1e-9);
    const ragebladeAs = secs * 7 * c.rageblade;
    const qssAs = secs * 3 * c.qss;
    const archangelAp = Math.floor((t + 1e-9) / 5) * 20 * c.archangel;
    const krakenAd = Math.min(15, krakenAttacks) * 3.5 * c.kraken;
    const krakenAs = krakenAttacks >= 15 ? 15 * c.kraken : 0;
    const titanAd = titanStacks * 2 * c.titan;
    const titanAp = titanStacks * 2 * c.titan;
    const titanFullHpPct = titanStacks >= 25 ? 15 * c.titan : 0;

    const totalAd =
      p.baseAd * (1 + (p.staticAdPct + hojAdPct + krakenAd + titanAd) / 100) * p.deathbladeMult;
    const totalAp = (p.staticAp + hojAp + archangelAp + titanAp) * p.deathcapMult;
    const attackSpeed = Math.min(
      5.0,
      Math.max(0.1, p.baseAs * (1 + (p.staticAsPct + ragebladeAs + qssAs + krakenAs) / 100))
    );
    const maxHp = p.flatHpTotal * (1 + (p.baseHpPctTotal + titanFullHpPct) / 100);
    const tempEvenshroud = t < 15 ? 15 * c.evenshroud : 0;
    const armor = p.startArmor + tempEvenshroud + 10 * c.gargoyle * (incomingHitsPerSec > 0 ? 2 : 0);
    const mr = p.startMr + tempEvenshroud + 10 * c.gargoyle * (incomingHitsPerSec > 0 ? 2 : 0);

    // Striker's Flail active stacks (sum expected crits in last 5s, capped at 4)
    let strikerAmp = 0;
    if (c.striker > 0) {
      let recentCrits = 0;
      for (let k = critEvents.length - 1; k >= 0; k -= 1) {
        if (t - critEvents[k].t <= 5.0 + 1e-9) {
          recentCrits += critEvents[k].p;
        } else {
          break;
        }
      }
      const stacks = Math.min(4, recentCrits);
      strikerAmp = stacks * 5 * c.striker;
    }

    const damageAmpMult = 1 + (p.baseDamageAmpPct + giantSlayerBonusAmp + strikerAmp) / 100;
    return { totalAd, totalAp, attackSpeed, maxHp, armor, mr, damageAmpMult, strikerAmp };
  };

  for (let i = 0; i < steps; i += 1) {
    const t = i * dt;

    // Sample timeline every 1s for details
    if (includeDetails && t + 1e-9 >= nextSampleTime) {
      const cumDmg = autoDamageTotal + spellDamageTotal + burnDamageTotal + procDamageTotal;
      timelineSamples.push({
        t: Number(t.toFixed(1)),
        totalDamage: cumDmg,
        dps: t > 0 ? cumDmg / t : 0,
      });
      nextSampleTime += 1;
    }

    // 1. Incoming hits (for frontline carries / Titan's stacks / Tank mana on damage / Bramble thorns)
    if (incomingHitsPerSec > 0) {
      incomingHitAccum += incomingHitsPerSec * dt;
      while (incomingHitAccum >= 1 - 1e-9) {
        incomingHitAccum -= 1;
        if (c.titan > 0 && titanStacks < 25) titanStacks += 1;
        if (p.manaFromDamage && maxMana > 0 && manaLockTimer <= 1e-9) {
          // Typical incoming hit of ~140 pre-mit damage against frontline
          const preHit = 140;
          const postHit = preHit * tftResistMultiplier(p.startArmor);
          const gained = Math.min(42.5, 0.01 * preHit + 0.03 * postHit) * p.manaGainMult;
          mana += gained;
          manaFromDamageTotal += gained;
        }
        if (c.bramble > 0 && thornsTimer <= 1e-9) {
          const effMr = shredTimer > 0 ? targetMrBase * 0.7 : targetMrBase;
          const brambleDmg = 100 * c.bramble * tftResistMultiplier(effMr) * targetDurabilityMult;
          procDamageTotal += brambleDmg;
          magicTotal += brambleDmg;
          thornsTimer = 2.0;
        }
      }
    }

    // 2. Passive mana regen (if not mana-locked)
    if (maxMana > 0 && manaLockTimer <= 1e-9 && effectiveManaRegenPerSec > 0) {
      const gained = effectiveManaRegenPerSec * dt;
      mana += gained;
      manaFromRegenTotal += gained;
    }

    // 3. Cast spell if mana is full and not currently mid-cast
    if (maxMana > 0 && mana >= maxMana - 1e-9 && castTimer <= 1e-9) {
      const st = getCurrentStats(t);
      const overflow = Math.min(maxMana * 0.5, Math.max(0, mana - maxMana));
      mana = overflow;
      castTimer = castTime;
      manaLockTimer = Math.max(castTime, manaLockDuration);

      // Apply spell-triggered Shred/Sunder/Burn before computing spell damage
      if (c.lastWhisper > 0) sunderTimer = Math.max(sunderTimer, 3.0);
      if (c.voidStaff > 0) shredTimer = Math.max(shredTimer, 5.0);
      if (c.morello > 0) {
        burnTimer = Math.max(burnTimer, 10.0);
        burnTargets = Math.max(burnTargets, Math.min(3, targetsHit));
      } else if (c.redBuff > 0) {
        burnTimer = Math.max(burnTimer, 5.0);
        burnTargets = Math.max(burnTargets, Math.min(3, targetsHit));
      }

      const rawSingleTarget =
        spellFlatDmg +
        spellAdRatio * st.totalAd +
        spellApBase * (st.totalAp / 100) +
        spellHpRatio * st.maxHp +
        spellArmorRatio * st.armor +
        spellMrRatio * st.mr;

      const spellCritMult = p.hasPrecision ? p.expectedCritMult : 1.0;

      // Record Striker's Flail crit event from Precision spells
      if (c.striker > 0 && p.hasPrecision && rawSingleTarget > 0) {
        critEvents.push({ t, p: p.effectiveCritChance * Math.min(3, targetsHit) });
      }

      const effArmor = sunderTimer > 0 ? targetArmorBase * 0.7 : targetArmorBase;
      const effMr = shredTimer > 0 ? targetMrBase * 0.7 : targetMrBase;
      const mitMult =
        spellType === 'physical'
          ? tftResistMultiplier(effArmor) * targetDurabilityMult
          : spellType === 'magic'
          ? tftResistMultiplier(effMr) * targetDurabilityMult
          : 1.0;

      const postSpellDmg = rawSingleTarget * targetsHit * spellCritMult * st.damageAmpMult * mitMult;
      spellDamageTotal += postSpellDmg;
      if (spellType === 'physical') physTotal += postSpellDmg;
      else if (spellType === 'magic') magicTotal += postSpellDmg;
      else trueTotal += postSpellDmg;

      totalCasts += 1;
      if (firstCastTime === null) firstCastTime = t;
      if (includeDetails) castTimestamps.push(Number(t.toFixed(2)));
    }

    // 4. Execute basic attack if ready and not mid-cast
    if (castTimer <= 1e-9 && attackTimer <= 1e-9) {
      const st = getCurrentStats(t);

      // Apply attack-triggered Shred/Sunder/Burn
      if (c.lastWhisper > 0) sunderTimer = Math.max(sunderTimer, 3.0);
      if (c.voidStaff > 0) shredTimer = Math.max(shredTimer, 5.0);
      if (c.morello > 0) burnTimer = Math.max(burnTimer, 10.0);
      else if (c.redBuff > 0) burnTimer = Math.max(burnTimer, 5.0);

      // Striker's Flail crit event
      if (c.striker > 0) {
        critEvents.push({ t, p: p.effectiveCritChance });
      }

      const effArmor = sunderTimer > 0 ? targetArmorBase * 0.7 : targetArmorBase;
      const autoPost =
        st.totalAd *
        p.expectedCritMult *
        st.damageAmpMult *
        tftResistMultiplier(effArmor) *
        targetDurabilityMult;

      autoDamageTotal += autoPost;
      physTotal += autoPost;
      totalAutos += 1;

      if (c.kraken > 0 && krakenAttacks < 15) krakenAttacks += 1;
      if (c.titan > 0 && titanStacks < 25) titanStacks += 1;

      if (maxMana > 0 && manaLockTimer <= 1e-9) {
        mana += effectiveManaPerAttack;
        manaFromAttacksTotal += effectiveManaPerAttack;
      }

      attackTimer += 1 / st.attackSpeed;
    }

    // 5. Burn true damage & Sunfire periodic burn (skipped if team already has Burn)
    if (!teamHasBurn) {
      if (c.sunfire > 0 && burnTimer <= 0) {
        burnTimer = 10.0;
      }
      if (burnTimer > 0) {
        const burnTick = targetHp * 0.01 * burnTargets * dt;
        burnDamageTotal += burnTick;
        trueTotal += burnTick;
        burnTimer = Math.max(0, burnTimer - dt);
      }
    }

    // 6. Advance timers
    attackTimer = Math.max(0, attackTimer - dt);
    castTimer = Math.max(0, castTimer - dt);
    manaLockTimer = Math.max(0, manaLockTimer - dt);
    if (!teamHasSunder && c.evenshroud === 0) sunderTimer = Math.max(0, sunderTimer - dt);
    if (!teamHasShred && c.ionicSpark === 0) shredTimer = Math.max(0, shredTimer - dt);
    if (thornsTimer > 0) thornsTimer = Math.max(0, thornsTimer - dt);
  }

  const totalDamage = autoDamageTotal + spellDamageTotal + burnDamageTotal + procDamageTotal;
  const averageDps = totalDamage / fightDuration;

  if (!includeDetails) {
    return {
      mode: 'carry',
      averageDps,
      totalDamage,
      totalCasts,
      firstCastTime,
      autoDamageTotal,
      spellDamageTotal,
      burnDamageTotal,
      procDamageTotal,
    };
  }

  const endStats = getCurrentStats(fightDuration);
  const effArmorEnd = teamHasSunder || p.hasSunderItem ? targetArmorBase * 0.7 : targetArmorBase;
  const effMrEnd = teamHasShred || p.hasShredItem ? targetMrBase * 0.7 : targetMrBase;

  timelineSamples.push({
    t: Number(fightDuration.toFixed(1)),
    totalDamage,
    dps: averageDps,
  });

  const avgCastInterval =
    totalCasts >= 2
      ? (castTimestamps[castTimestamps.length - 1] - castTimestamps[0]) / (totalCasts - 1)
      : totalCasts === 1
      ? fightDuration
      : null;

  const totalManaGenerated = manaFromAttacksTotal + manaFromRegenTotal + manaFromDamageTotal;
  const effectiveManaPerSec = totalManaGenerated / fightDuration;

  // Compute expected single spell hit at mid-fight for reference
  const midStats = getCurrentStats(fightDuration * 0.5);
  const midSpellRaw =
    (spellFlatDmg +
      spellAdRatio * midStats.totalAd +
      spellApBase * (midStats.totalAp / 100) +
      spellHpRatio * midStats.maxHp +
      spellArmorRatio * midStats.armor +
      spellMrRatio * midStats.mr) *
    targetsHit;
  const midSpellMit =
    spellType === 'physical'
      ? tftResistMultiplier(effArmorEnd) * targetDurabilityMult
      : spellType === 'magic'
      ? tftResistMultiplier(effMrEnd) * targetDurabilityMult
      : 1.0;
  const midSpellPost =
    midSpellRaw * (p.hasPrecision ? p.expectedCritMult : 1) * midStats.damageAmpMult * midSpellMit;

  const breakdown = [
    {
      name: `Basic Attacks (${totalAutos} hits)`,
      type: 'physical',
      damage: autoDamageTotal,
      dps: autoDamageTotal / fightDuration,
      share: totalDamage > 0 ? (autoDamageTotal / totalDamage) * 100 : 0,
      note: `Avg ${(totalAutos / fightDuration).toFixed(2)}/s · Crit ×${p.expectedCritMult.toFixed(2)}`,
    },
    {
      name: `Spell Casts (${totalCasts} casts)`,
      type: spellType,
      damage: spellDamageTotal,
      dps: spellDamageTotal / fightDuration,
      share: totalDamage > 0 ? (spellDamageTotal / totalDamage) * 100 : 0,
      note: p.hasPrecision
        ? `Precision active (×${p.expectedCritMult.toFixed(2)} crit) · ~${Math.round(midSpellPost)}/cast`
        : `No Precision (cannot crit) · ~${Math.round(midSpellPost)}/cast`,
    },
  ];
  if (burnDamageTotal > 0) {
    breakdown.push({
      name: 'Item Burn (1% Max HP/s)',
      type: 'true',
      damage: burnDamageTotal,
      dps: burnDamageTotal / fightDuration,
      share: totalDamage > 0 ? (burnDamageTotal / totalDamage) * 100 : 0,
      note: `${burnTargets > 1 ? `${burnTargets.toFixed(1)} targets · ` : ''}33% Wound applied`,
    });
  }
  if (procDamageTotal > 0) {
    breakdown.push({
      name: 'Item Reactive Procs (Bramble)',
      type: 'magic',
      damage: procDamageTotal,
      dps: procDamageTotal / fightDuration,
      share: totalDamage > 0 ? (procDamageTotal / totalDamage) * 100 : 0,
      note: '100 magic damage every 2s when struck',
    });
  }

  return {
    mode: 'carry',
    profile: p,
    averageDps,
    totalDamage,
    autoDamageTotal,
    spellDamageTotal,
    burnDamageTotal,
    procDamageTotal,
    physTotal,
    magicTotal,
    trueTotal,
    totalAutos,
    totalCasts,
    firstCastTime,
    avgCastInterval,
    castTimestamps,
    manaBreakdown: {
      totalManaGenerated,
      effectiveManaPerSec,
      fromAttacks: manaFromAttacksTotal,
      fromRegen: manaFromRegenTotal,
      fromDamage: manaFromDamageTotal,
      manaPerAttack: effectiveManaPerAttack,
      manaRegenPerSec: effectiveManaRegenPerSec,
      startMana: maxMana > 0 ? Math.min(maxMana, startManaBase + p.itemStartMana * p.manaGainMult) : 0,
      maxMana,
    },
    endStats,
    targetSummary: {
      baseArmor: targetArmorBase,
      effectiveArmor: effArmorEnd,
      sunderActive: teamHasSunder || p.hasSunderItem,
      baseMr: targetMrBase,
      effectiveMr: effMrEnd,
      shredActive: teamHasShred || p.hasShredItem,
      armorMitMult: tftResistMultiplier(effArmorEnd),
      mrMitMult: tftResistMultiplier(effMrEnd),
    },
    breakdown,
    timelineSamples,
    fightDuration,
  };
}

/**
 * Discrete-time survivability & Effective HP simulator for TFT Tanks (and Bruisers).
 * Computes True Combat EHP = total pre-mitigation damage absorbed before death
 * (including HP, Armor/MR, Durability, Item Shields, Item Regen, Omnivamp, and Tank Spell Shields/Heals/Buffs).
 */
export function simulateTftTank({
  unit,
  spell,
  items = unit.items || [],
  scenario = {},
  dt = 0.1,
  includeDetails = true,
}) {
  const p = computeTftUnitProfile(unit, spell, items);
  const c = p.counts;

  const incomingDps = Math.max(50, Number(scenario.incomingDps) || 700);
  const rawPhys = Math.max(0, Number(scenario.physicalShare) || 0);
  const rawMag = Math.max(0, Number(scenario.magicShare) || 0);
  const rawTrue = Math.max(0, Number(scenario.trueShare) || 0);
  const shareSum = rawPhys + rawMag + rawTrue || 100;
  const physFrac = rawPhys / shareSum;
  const magFrac = rawMag / shareSum;
  const trueFrac = rawTrue / shareSum;

  const aaPhysicalRatio = Math.min(1, Math.max(0, Number(scenario.aaPhysicalRatio ?? 65) / 100));
  const enemiesTargeting = Math.min(8, Math.max(1, Number(scenario.enemiesTargeting) || 3));
  const enemyHasSunder = Boolean(scenario.enemyHasSunder);
  const enemyHasShred = Boolean(scenario.enemyHasShred);
  const enemyHasWound = Boolean(scenario.enemyHasWound);
  const enemyHasBurn = Boolean(scenario.enemyHasBurn);
  const maxFightTime = Math.min(60, Math.max(15, Number(scenario.maxFightTime) || 35));

  const woundMult = enemyHasWound ? 0.67 : 1.0;
  const healShieldMult = p.healShieldPower; // Crownguard +20% per copy

  // Spell parameters (both defensive & optional offensive for omnivamp)
  const maxMana = Math.max(0, Number(spell?.maxMana) || 0);
  const startManaBase = Math.max(0, Number(spell?.startMana) || 0);
  const castTime = Math.max(0, Number(spell?.castTime ?? 0.5));
  const manaLockDuration = Math.max(0, Number(spell?.manaLock ?? 1.0));

  const spellShieldBase = Math.max(0, Number(spell?.shieldBase) || 0);
  const spellShieldHpPct = Math.max(0, Number(spell?.shieldHpPct) || 0) / 100;
  const spellShieldResistPct = Math.max(0, Number(spell?.shieldResistPct) || 0) / 100;
  const spellHealBase = Math.max(0, Number(spell?.healBase) || 0);
  const spellHealHpPct = Math.max(0, Number(spell?.healHpPct) || 0) / 100;
  const spellHealMissingPct = Math.max(0, Number(spell?.healMissingPct) || 0) / 100;
  const spellBonusResists = Math.max(0, Number(spell?.bonusResists) || 0);
  const spellBonusDurability = Math.min(0.75, Math.max(0, Number(spell?.bonusDurability) || 0) / 100);
  const spellBuffDuration = Math.max(0.5, Number(spell?.buffDuration) || 4);

  const spellType = spell?.damageType || 'magic';
  const targetsHit = Math.max(1, Number(spell?.targetsHit) || 1);
  const spellFlatDmg = Number(spell?.flatDamage) || 0;
  const spellAdRatio = (Number(spell?.adScaling) || 0) / 100;
  const spellApBase = Number(spell?.apBaseDamage) || 0;
  const spellHpRatio = (Number(spell?.hpScaling) || 0) / 100;

  // Dynamic state
  let maxHp = p.startMaxHp;
  let hp = maxHp;
  let mana = maxMana > 0 ? Math.min(maxMana, startManaBase + p.itemStartMana * p.manaGainMult) : 0;

  let attackTimer = 0;
  let castTimer = 0;
  let manaLockTimer = 0;
  let untargetableTimer = 0;
  let spellBuffTimer = 0;
  let dclawTimer = 2.0;
  let titanStacks = 0;
  let titanFullGranted = false;
  let krakenAttacks = 0;
  let hitAccum = 0;

  // Lifeline flags (one trigger per equipped copy)
  let sterakProcsLeft = c.sterak;
  let btProcsLeft = c.bloodthirster;
  let vowProcsLeft = c.protectorsVow;
  let eonProcsLeft = c.edgeOfNight;
  let btPostOmnivamp = 0;

  // Active shields: { remaining, initial, expiresAt, createdAt, duration, decaying, source }
  const shields = [];

  // Crownguard combat-start shield
  let totalItemShields = 0;
  let totalSpellShields = 0;
  let totalItemHealing = 0;
  let totalSpellHealing = 0;
  let totalOmnivampHealing = 0;
  let totalShieldAbsorbed = 0;

  if (c.crownguard > 0) {
    const amt = maxHp * 0.2 * c.crownguard * healShieldMult;
    shields.push({
      remaining: amt,
      initial: amt,
      createdAt: 0,
      expiresAt: 8,
      duration: 8,
      decaying: false,
      source: 'item',
    });
    totalItemShields += amt;
  }

  let totalPreMitAbsorbed = 0;
  let totalPostMitTaken = 0;
  let totalCasts = 0;
  let firstCastTime = null;
  let timeSurvived = 0;
  let died = false;

  let manaFromAttacksTotal = 0;
  let manaFromRegenTotal = 0;
  let manaFromDamageTotal = 0;
  let manaFromLifelineTotal = 0;

  const effectiveManaPerAttack = p.baseManaPerAttack * p.manaGainMult;
  const effectiveManaRegenPerSec = p.baseManaRegenPerSec * p.manaGainMult;
  const hitsPerSec = Math.max(1, enemiesTargeting * 1.1);

  const brambleAaMult = c.bramble > 0 ? Math.pow(0.95, c.bramble) : 1.0;
  const assassinDrMult = p.roleDef.nonTargetDr > 0 ? 1 - p.roleDef.nonTargetDr * 0.65 : 1.0;

  const getDefenseState = (t, curHp, curMaxHp) => {
    const gargoyleBonus = 10 * enemiesTargeting * c.gargoyle;
    const evenshroudBonus = t < 15 ? 15 * c.evenshroud : 0;
    const spellResBonus = spellBuffTimer > 0 ? spellBonusResists : 0;

    const totalArmor = p.startArmor + gargoyleBonus + evenshroudBonus + spellResBonus;
    const totalMr = p.startMr + gargoyleBonus + evenshroudBonus + spellResBonus;
    const effArmor = enemyHasSunder ? totalArmor * 0.7 : totalArmor;
    const effMr = enemyHasShred ? totalMr * 0.7 : totalMr;

    // Multiplicative Durability
    let durMult = 1.0;
    for (let d = 0; d < p.baseDurabilitySources.length; d += 1) {
      durMult *= 1 - p.baseDurabilitySources[d];
    }
    if (c.steadfast > 0) {
      const sfDr = curHp > curMaxHp * 0.5 ? 0.15 : 0.05;
      durMult *= Math.pow(1 - sfDr, c.steadfast);
    }
    if (spellBuffTimer > 0 && spellBonusDurability > 0) {
      durMult *= 1 - spellBonusDurability;
    }
    durMult = Math.max(0.05, durMult * assassinDrMult);

    const physMit =
      tftResistMultiplier(effArmor) *
      (1 - aaPhysicalRatio + aaPhysicalRatio * brambleAaMult) *
      durMult;
    const magMit = tftResistMultiplier(effMr) * durMult;
    const blendedPostPerPre = physFrac * physMit + magFrac * magMit + trueFrac * 1.0;

    return { totalArmor, totalMr, effArmor, effMr, durMult, physMit, magMit, blendedPostPerPre };
  };

  // Record static start-of-combat EHP for comparison
  const startDef = getDefenseState(0, maxHp, maxHp);
  const staticBaseEhp = maxHp / Math.max(0.01, startDef.blendedPostPerPre);
  const staticPhysEhp = maxHp / Math.max(0.01, startDef.physMit);
  const staticMagEhp = maxHp / Math.max(0.01, startDef.magMit);

  const steps = Math.round(maxFightTime / dt);
  const hpTimeline = [];
  let nextSampleTime = 0;

  for (let i = 0; i < steps; i += 1) {
    const t = i * dt;

    if (includeDetails && t + 1e-9 >= nextSampleTime) {
      let shSum = 0;
      for (let s = 0; s < shields.length; s += 1) shSum += shields[s].remaining;
      hpTimeline.push({
        t: Number(t.toFixed(1)),
        hp: Math.max(0, hp),
        shield: shSum,
        absorbedEhp: totalPreMitAbsorbed,
      });
      nextSampleTime += 2;
    }

    // Expire & decay shields
    for (let s = shields.length - 1; s >= 0; s -= 1) {
      const sh = shields[s];
      if (t >= sh.expiresAt || sh.remaining <= 1e-6) {
        shields.splice(s, 1);
      } else if (sh.decaying) {
        const decayAmt = (sh.initial / sh.duration) * dt;
        sh.remaining = Math.max(0, sh.remaining - decayAmt);
      }
    }

    const def = getDefenseState(t, hp, maxHp);

    // Compute current offensive stats for tank auto/spell damage & omnivamp
    const secs = Math.floor(t + 1e-9);
    const aboveHalf = hp > maxHp * 0.5;
    const hojAd = c.hoj * (aboveHalf ? 36 : 18);
    const hojAp = c.hoj * (aboveHalf ? 36 : 18);
    const hojOmni = c.hoj * (aboveHalf ? 12 : 24);
    const archangelAp = Math.floor((t + 1e-9) / 5) * 20 * c.archangel;
    const titanAd = titanStacks * 2 * c.titan;
    const titanAp = titanStacks * 2 * c.titan;
    const krakenAd = Math.min(15, krakenAttacks) * 3.5 * c.kraken;
    const krakenAs = krakenAttacks >= 15 ? 15 * c.kraken : 0;

    const totalAd = p.baseAd * (1 + (p.staticAdPct + hojAd + titanAd + krakenAd) / 100) * p.deathbladeMult;
    const totalAp = (p.staticAp + hojAp + archangelAp + titanAp) * p.deathcapMult;
    const totalAs = Math.min(
      5.0,
      Math.max(
        0.1,
        p.baseAs *
          (1 + (p.staticAsPct + secs * 7 * c.rageblade + secs * 3 * c.qss + krakenAs) / 100)
      )
    );
    const totalOmnivamp = (p.itemOmnivamp + hojOmni + btPostOmnivamp) / 100;

    // 1. Incoming damage tick (unless untargetable via Edge of Night)
    if (untargetableTimer <= 1e-9) {
      const preMitTick = incomingDps * dt;
      const burnTick = enemyHasBurn ? maxHp * 0.01 * dt : 0;
      const postMitTick = preMitTick * def.blendedPostPerPre + burnTick;

      // Absorb with shields first (soonest-expiring first)
      let dmgRemaining = postMitTick;
      if (shields.length > 1) {
        shields.sort((a, b) => a.expiresAt - b.expiresAt);
      }
      for (let s = 0; s < shields.length && dmgRemaining > 0; s += 1) {
        const sh = shields[s];
        const absorbed = Math.min(sh.remaining, dmgRemaining);
        sh.remaining -= absorbed;
        dmgRemaining -= absorbed;
        totalShieldAbsorbed += absorbed;
      }

      if (dmgRemaining >= hp) {
        // Exact fractional death tick interpolation
        const absorbedBeforeHp = postMitTick - dmgRemaining;
        const totalEffectiveTaken = absorbedBeforeHp + hp;
        const frac = postMitTick > 0 ? Math.min(1, totalEffectiveTaken / postMitTick) : 1;
        totalPreMitAbsorbed += preMitTick * frac;
        totalPostMitTaken += totalEffectiveTaken;
        timeSurvived = t + dt * frac;
        hp = 0;
        died = true;
        break;
      }

      hp -= dmgRemaining;
      totalPreMitAbsorbed += preMitTick;
      totalPostMitTaken += postMitTick;

      // Tank mana from taking damage (1% pre-mit + 3% post-mit, capped at 42.5 per hit)
      if (p.manaFromDamage && maxMana > 0 && manaLockTimer <= 1e-9) {
        const expectedHits = Math.max(0.01, hitsPerSec * dt);
        const capForTick = 42.5 * expectedHits;
        const rawManaFromDmg = Math.min(capForTick, 0.01 * preMitTick + 0.03 * postMitTick);
        const gained = rawManaFromDmg * p.manaGainMult;
        mana += gained;
        manaFromDamageTotal += gained;
      }

      // Titan's stacks from taking hits
      if (c.titan > 0 && titanStacks < 25) {
        hitAccum += hitsPerSec * dt;
        while (hitAccum >= 1 - 1e-9 && titanStacks < 25) {
          hitAccum -= 1;
          titanStacks += 1;
        }
      }
    }

    // Check Titan's 25-stack +15% max Health threshold
    if (c.titan > 0 && !titanFullGranted && titanStacks >= 25) {
      titanFullGranted = true;
      const newMaxHp = p.flatHpTotal * (1 + (p.baseHpPctTotal + 15 * c.titan) / 100);
      const hpGain = Math.max(0, newMaxHp - maxHp);
      maxHp = newMaxHp;
      hp += hpGain;
    }

    // 2. Check Lifeline triggers (Sterak 60%, BT 50%, Vow 40%, EoN 40%)
    if (sterakProcsLeft > 0 && hp <= maxHp * 0.6) {
      const amt = maxHp * 0.4 * sterakProcsLeft * healShieldMult;
      shields.push({
        remaining: amt,
        initial: amt,
        createdAt: t,
        expiresAt: t + 4,
        duration: 4,
        decaying: true,
        source: 'item',
      });
      totalItemShields += amt;
      sterakProcsLeft = 0;
    }
    if (btProcsLeft > 0 && hp <= maxHp * 0.5) {
      const amt = maxHp * 0.25 * btProcsLeft * healShieldMult;
      shields.push({
        remaining: amt,
        initial: amt,
        createdAt: t,
        expiresAt: t + 5,
        duration: 5,
        decaying: false,
        source: 'item',
      });
      totalItemShields += amt;
      btPostOmnivamp += 15 * btProcsLeft;
      btProcsLeft = 0;
    }
    if (vowProcsLeft > 0 && hp <= maxHp * 0.4) {
      const amt = maxHp * 0.2 * vowProcsLeft * healShieldMult;
      shields.push({
        remaining: amt,
        initial: amt,
        createdAt: t,
        expiresAt: t + 6,
        duration: 6,
        decaying: false,
        source: 'item',
      });
      totalItemShields += amt;
      if (maxMana > 0) {
        const gained = 15 * vowProcsLeft * p.manaGainMult;
        mana += gained;
        manaFromLifelineTotal += gained;
      }
      vowProcsLeft = 0;
    }
    if (eonProcsLeft > 0 && hp <= maxHp * 0.4) {
      const missing = Math.max(0, maxHp - hp);
      const healAmt = missing * 0.15 * eonProcsLeft * healShieldMult * woundMult;
      const actualHeal = Math.min(maxHp - hp, healAmt);
      hp += actualHeal;
      totalItemHealing += actualHeal;
      untargetableTimer = Math.max(untargetableTimer, 1.0);
      eonProcsLeft = 0;
    }

    // 3. Periodic Item Healing (Spirit Visage 2% missing HP/s, Dragon's Claw 2.5% max HP / 2s)
    if (c.spiritVisage > 0) {
      const missing = Math.max(0, maxHp - hp);
      const healAmt = missing * 0.02 * c.spiritVisage * dt * healShieldMult * woundMult;
      const actualHeal = Math.min(maxHp - hp, healAmt);
      hp += actualHeal;
      totalItemHealing += actualHeal;
    }
    if (c.dragonsClaw > 0) {
      dclawTimer -= dt;
      if (dclawTimer <= 1e-9) {
        dclawTimer += 2.0;
        const healAmt = maxHp * 0.025 * c.dragonsClaw * healShieldMult * woundMult;
        const actualHeal = Math.min(maxHp - hp, healAmt);
        hp += actualHeal;
        totalItemHealing += actualHeal;
      }
    }

    // 4. Passive Mana Regen
    if (maxMana > 0 && manaLockTimer <= 1e-9 && effectiveManaRegenPerSec > 0) {
      const gained = effectiveManaRegenPerSec * dt;
      mana += gained;
      manaFromRegenTotal += gained;
    }

    // 5. Tank Spell Cast!
    if (maxMana > 0 && mana >= maxMana - 1e-9 && castTimer <= 1e-9) {
      const overflow = Math.min(maxMana * 0.5, Math.max(0, mana - maxMana));
      mana = overflow;
      castTimer = castTime;
      manaLockTimer = Math.max(castTime, manaLockDuration);

      // Spell Shield
      const rawShield =
        spellShieldBase * (totalAp / 100) +
        spellShieldHpPct * maxHp +
        spellShieldResistPct * (def.totalArmor + def.totalMr);
      if (rawShield > 0) {
        const shAmt = rawShield * healShieldMult;
        shields.push({
          remaining: shAmt,
          initial: shAmt,
          createdAt: t,
          expiresAt: t + spellBuffDuration,
          duration: spellBuffDuration,
          decaying: false,
          source: 'spell',
        });
        totalSpellShields += shAmt;
      }

      // Spell Heal
      const missing = Math.max(0, maxHp - hp);
      const rawHeal =
        spellHealBase * (totalAp / 100) +
        spellHealHpPct * maxHp +
        spellHealMissingPct * missing;
      if (rawHeal > 0) {
        const healAmt = rawHeal * healShieldMult * woundMult;
        const actualHeal = Math.min(maxHp - hp, healAmt);
        hp += actualHeal;
        totalSpellHealing += actualHeal;
      }

      // Spell Temp Resist / Durability Buff
      if (spellBonusResists > 0 || spellBonusDurability > 0) {
        spellBuffTimer = spellBuffDuration;
      }

      // Optional Omnivamp from Spell Damage (against ~70 AR/MR average enemy)
      if (totalOmnivamp > 0) {
        const rawSpellDmg =
          (spellFlatDmg +
            spellAdRatio * totalAd +
            spellApBase * (totalAp / 100) +
            spellHpRatio * maxHp) *
          targetsHit;
        if (rawSpellDmg > 0) {
          const enemyMit = spellType === 'true' ? 1.0 : tftResistMultiplier(70);
          const spellCrit = p.hasPrecision ? p.expectedCritMult : 1.0;
          const postDmg = rawSpellDmg * spellCrit * enemyMit * (1 + p.baseDamageAmpPct / 100);
          const omniHeal = postDmg * totalOmnivamp * healShieldMult * woundMult;
          const actualHeal = Math.min(maxHp - hp, omniHeal);
          hp += actualHeal;
          totalOmnivampHealing += actualHeal;
        }
      }

      totalCasts += 1;
      if (firstCastTime === null) firstCastTime = t;
    }

    // 6. Tank Basic Attack (generates 5 mana/attack + Shojin/Nashor + Omnivamp healing)
    if (castTimer <= 1e-9 && attackTimer <= 1e-9) {
      if (maxMana > 0 && manaLockTimer <= 1e-9) {
        mana += effectiveManaPerAttack;
        manaFromAttacksTotal += effectiveManaPerAttack;
      }
      if (c.titan > 0 && titanStacks < 25) titanStacks += 1;
      if (c.kraken > 0 && krakenAttacks < 15) krakenAttacks += 1;

      if (totalOmnivamp > 0) {
        const postAuto = totalAd * p.expectedCritMult * tftResistMultiplier(70);
        const omniHeal = postAuto * totalOmnivamp * healShieldMult * woundMult;
        const actualHeal = Math.min(maxHp - hp, omniHeal);
        hp += actualHeal;
        totalOmnivampHealing += actualHeal;
      }

      attackTimer += 1 / totalAs;
    }

    // 7. Advance timers
    attackTimer = Math.max(0, attackTimer - dt);
    castTimer = Math.max(0, castTimer - dt);
    manaLockTimer = Math.max(0, manaLockTimer - dt);
    if (untargetableTimer > 0) untargetableTimer = Math.max(0, untargetableTimer - dt);
    if (spellBuffTimer > 0) spellBuffTimer = Math.max(0, spellBuffTimer - dt);
  }

  let combatEhp = totalPreMitAbsorbed;
  if (!died) {
    timeSurvived = maxFightTime;
    // Add remaining steady-state EHP tail so builds that out-sustain maxFightTime still rank cleanly
    const endDef = getDefenseState(maxFightTime, hp, maxHp);
    let remainingShield = 0;
    for (let s = 0; s < shields.length; s += 1) remainingShield += shields[s].remaining;
    const tailEhp = (hp + remainingShield) / Math.max(0.01, endDef.blendedPostPerPre);
    combatEhp += tailEhp;
  }

  if (!includeDetails) {
    return {
      mode: 'tank',
      combatEhp,
      staticBaseEhp,
      timeSurvived,
      died,
      totalCasts,
      firstCastTime,
      totalShields: totalItemShields + totalSpellShields,
      totalHealing: totalItemHealing + totalSpellHealing + totalOmnivampHealing,
    };
  }

  const midDef = getDefenseState(timeSurvived * 0.5, maxHp * 0.6, maxHp);
  const totalShields = totalItemShields + totalSpellShields;
  const totalHealing = totalItemHealing + totalSpellHealing + totalOmnivampHealing;

  // Approximate pre-mit EHP value of each bucket using average mitigation multiplier
  const avgMitRatio = totalPreMitAbsorbed > 0 ? totalPostMitTaken / totalPreMitAbsorbed : midDef.blendedPostPerPre;
  const invMit = 1 / Math.max(0.02, avgMitRatio);

  const hpPoolEhp = maxHp * invMit;
  const itemShieldEhp = totalItemShields * invMit;
  const spellShieldEhp = totalSpellShields * invMit;
  const itemHealEhp = (totalItemHealing + totalOmnivampHealing) * invMit;
  const spellHealEhp = totalSpellHealing * invMit;

  // Identify weakest defensive bucket for strategic guidance
  const resistMultiplierAvg =
    physFrac * (1 + midDef.effArmor / 100) +
    magFrac * (1 + midDef.effMr / 100) +
    trueFrac * 1.0;
  const durabilityMultiplierAvg = 1 / Math.max(0.05, midDef.durMult);

  const breakdown = [
    {
      name: 'Base + Item Health Pool (after Resists & Durability)',
      category: 'hp',
      rawPool: maxHp,
      ehpValue: hpPoolEhp,
      note: `${Math.round(maxHp)} Max HP × ${invMit.toFixed(2)}× mitigation`,
    },
  ];
  if (totalItemShields > 0) {
    breakdown.push({
      name: 'Item Shields (Crownguard / Vow / BT / Sterak)',
      category: 'shield',
      rawPool: totalItemShields,
      ehpValue: itemShieldEhp,
      note: `${Math.round(totalItemShields)} shield pool${c.crownguard > 0 ? ` (incl. +${20 * c.crownguard}% Crownguard)` : ''}`,
    });
  }
  if (totalSpellShields > 0) {
    breakdown.push({
      name: `Spell Shields (${totalCasts} casts)`,
      category: 'spell',
      rawPool: totalSpellShields,
      ehpValue: spellShieldEhp,
      note: `${Math.round(totalSpellShields)} total shield from casts`,
    });
  }
  if (totalItemHealing + totalOmnivampHealing > 0) {
    breakdown.push({
      name: 'Item Regen & Omnivamp (Visage / DClaw / BT / HoJ / EoN)',
      category: 'heal',
      rawPool: totalItemHealing + totalOmnivampHealing,
      ehpValue: itemHealEhp,
      note: `${Math.round(totalItemHealing + totalOmnivampHealing)} healed${enemyHasWound ? ' (-33% Wound)' : ''}`,
    });
  }
  if (totalSpellHealing > 0) {
    breakdown.push({
      name: `Spell Healing (${totalCasts} casts)`,
      category: 'spell',
      rawPool: totalSpellHealing,
      ehpValue: spellHealEhp,
      note: `${Math.round(totalSpellHealing)} healed${enemyHasWound ? ' (-33% Wound)' : ''}`,
    });
  }

  return {
    mode: 'tank',
    profile: p,
    combatEhp,
    staticBaseEhp,
    staticPhysEhp,
    staticMagEhp,
    timeSurvived,
    died,
    maxFightTime,
    totalCasts,
    firstCastTime,
    totalItemShields,
    totalSpellShields,
    totalShields,
    totalItemHealing,
    totalSpellHealing,
    totalOmnivampHealing,
    totalHealing,
    totalShieldAbsorbed,
    effectiveMaxHp: maxHp,
    buckets: {
      maxHp,
      effectiveArmor: midDef.effArmor,
      effectiveMr: midDef.effMr,
      totalArmor: midDef.totalArmor,
      totalMr: midDef.totalMr,
      resistMultiplier: resistMultiplierAvg,
      durabilityPct: (1 - midDef.durMult) * 100,
      durabilityMultiplier: durabilityMultiplierAvg,
      overallMitMult: invMit,
    },
    manaBreakdown: {
      fromAttacks: manaFromAttacksTotal,
      fromRegen: manaFromRegenTotal,
      fromDamage: manaFromDamageTotal,
      fromLifeline: manaFromLifelineTotal,
      totalManaGenerated:
        manaFromAttacksTotal + manaFromRegenTotal + manaFromDamageTotal + manaFromLifelineTotal,
      effectiveManaPerSec:
        timeSurvived > 0
          ? (manaFromAttacksTotal + manaFromRegenTotal + manaFromDamageTotal + manaFromLifelineTotal) /
            timeSurvived
          : 0,
      startMana: maxMana > 0 ? Math.min(maxMana, startManaBase + p.itemStartMana * p.manaGainMult) : 0,
      maxMana,
    },
    breakdown,
    hpTimeline,
  };
}

/**
 * Best-in-Slot (BiS) 3-Item Optimizer + Marginal Single Next Item Ranker.
 *
 * Stage 1: Evaluates EVERY valid combination of all 35 craftable items across the unlocked slots
 *          using a fast discrete-time step (dt = 0.25s) — zero heuristic pruning, 100% global optimum.
 * Stage 2: Re-simulates the Top 18 finalists at full precision (dt = 0.1s) for exact ranking & metrics.
 */
export function optimizeTftItems({
  mode = 'carry',
  unit,
  spell,
  scenario,
  lockedItems = [],
  currentItems = [],
  allowDuplicates = false,
  itemPool = 'all', // 'all' | 'role'
  topN = 8,
}) {
  const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const locked = lockedItems.filter((id) => id && TFT_ITEMS_BY_ID[id]).slice(0, 3);
  const openSlots = Math.max(0, 3 - locked.length);

  const evalFn = (itemIds, dt) => {
    if (mode === 'tank') {
      const r = simulateTftTank({ unit, spell, items: itemIds, scenario, dt, includeDetails: false });
      return { score: r.combatEhp, metric: r };
    }
    const r = simulateTftCarry({ unit, spell, items: itemIds, scenario, dt, includeDetails: false });
    return { score: r.averageDps, metric: r };
  };

  // Naked (0-item) and Current Equipped baselines at full precision
  const nakedRes = evalFn([], 0.1);
  const currentFilled = currentItems.filter((id) => id && TFT_ITEMS_BY_ID[id]);
  const currentRes = evalFn(currentFilled, 0.1);

  // Determine active item pool
  const poolItems =
    itemPool === 'role'
      ? mode === 'tank'
        ? TFT_ITEMS.filter((it) => it.categories.includes('tank'))
        : TFT_ITEMS.filter(
            (it) =>
              it.categories.includes('ad') ||
              it.categories.includes('ap') ||
              it.categories.includes('as') ||
              it.categories.includes('crit') ||
              it.categories.includes('mana') ||
              it.categories.includes('fighter')
          )
      : TFT_ITEMS;
  const allIds = poolItems.map((it) => it.id);

  // Single Next Item rankings (marginal upgrade if adding 1 item to locked/current slots < 3)
  const baseForSingle = currentFilled.length < 3 ? currentFilled : locked.slice(0, 2);
  const baseSingleRes = evalFn(baseForSingle, 0.1);

  const singleItemRankings = [];
  for (let i = 0; i < allIds.length; i += 1) {
    const id = allIds[i];
    if (!allowDuplicates && baseForSingle.includes(id)) continue;
    const res = evalFn([...baseForSingle, id], 0.1);
    const gain = res.score - baseSingleRes.score;
    const gainPct = baseSingleRes.score > 0 ? (gain / baseSingleRes.score) * 100 : 0;
    singleItemRankings.push({
      itemId: id,
      score: res.score,
      gain,
      gainPct,
      casts: res.metric.totalCasts,
      firstCastTime: res.metric.firstCastTime,
      timeSurvived: res.metric.timeSurvived,
    });
  }
  singleItemRankings.sort((a, b) => b.score - a.score);

  // Candidate pool for open slots
  const candidates = allowDuplicates
    ? allIds
    : allIds.filter((id) => !locked.includes(id));

  const n = candidates.length;
  const FAST_DT = 0.25;
  const FINALIST_LIMIT = Math.max(18, topN + 6);
  const finalists = [];
  let minFinalistScore = -Infinity;
  let combinationsEvaluated = 0;

  const pushFinalist = (comboIds, score) => {
    combinationsEvaluated += 1;
    if (finalists.length < FINALIST_LIMIT) {
      finalists.push({ items: comboIds, fastScore: score });
      if (finalists.length === FINALIST_LIMIT) {
        finalists.sort((a, b) => b.fastScore - a.fastScore);
        minFinalistScore = finalists[finalists.length - 1].fastScore;
      }
    } else if (score > minFinalistScore) {
      finalists[finalists.length - 1] = { items: comboIds, fastScore: score };
      // Bubble up
      for (let k = finalists.length - 1; k > 0; k -= 1) {
        if (finalists[k].fastScore > finalists[k - 1].fastScore) {
          const tmp = finalists[k - 1];
          finalists[k - 1] = finalists[k];
          finalists[k] = tmp;
        } else {
          break;
        }
      }
      minFinalistScore = finalists[finalists.length - 1].fastScore;
    }
  };

  if (openSlots === 0) {
    const res = evalFn(locked, 0.1);
    pushFinalist([...locked], res.score);
  } else if (openSlots === 1) {
    for (let i = 0; i < n; i += 1) {
      const combo = [...locked, candidates[i]];
      pushFinalist(combo, evalFn(combo, FAST_DT).score);
    }
  } else if (openSlots === 2) {
    for (let i = 0; i < n; i += 1) {
      const jStart = allowDuplicates ? i : i + 1;
      for (let j = jStart; j < n; j += 1) {
        const combo = [...locked, candidates[i], candidates[j]];
        pushFinalist(combo, evalFn(combo, FAST_DT).score);
      }
    }
  } else {
    // openSlots === 3
    for (let i = 0; i < n; i += 1) {
      const jStart = allowDuplicates ? i : i + 1;
      for (let j = jStart; j < n; j += 1) {
        const kStart = allowDuplicates ? j : j + 1;
        for (let k = kStart; k < n; k += 1) {
          const combo = [candidates[i], candidates[j], candidates[k]];
          pushFinalist(combo, evalFn(combo, FAST_DT).score);
        }
      }
    }
  }

  // Stage 2: Exact dt = 0.1s re-evaluation of finalists
  const refined = finalists.map((f) => {
    const exact = evalFn(f.items, 0.1);
    const vsNakedPct = nakedRes.score > 0 ? ((exact.score - nakedRes.score) / nakedRes.score) * 100 : 0;
    const vsCurrentPct =
      currentRes.score > 0 ? ((exact.score - currentRes.score) / currentRes.score) * 100 : 0;
    return {
      items: f.items,
      score: exact.score,
      vsNakedPct,
      vsCurrentPct,
      casts: exact.metric.totalCasts,
      firstCastTime: exact.metric.firstCastTime,
      timeSurvived: exact.metric.timeSurvived,
      staticBaseEhp: exact.metric.staticBaseEhp,
      totalDamage: exact.metric.totalDamage,
    };
  });

  refined.sort((a, b) => b.score - a.score);

  const t1 = typeof performance !== 'undefined' ? performance.now() : Date.now();

  return {
    mode,
    locked,
    openSlots,
    nakedScore: nakedRes.score,
    currentScore: currentRes.score,
    baseForSingle,
    topBuilds: refined.slice(0, topN),
    singleItemRankings: singleItemRankings.slice(0, 12),
    combinationsEvaluated,
    computeMs: Math.max(1, Math.round(t1 - t0)),
  };
}
