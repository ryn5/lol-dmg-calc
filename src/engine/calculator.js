import { ITEMS_BY_ID } from '../data/items.js';
import { getDefaultEffectState, SPELLBLADE_PRIORITY } from './effects.js';

export const BASE_CRIT_DAMAGE = 2.0; // Season 2026: 200% base crit damage
export const ATTACK_SPEED_CAP = 3.0; // Patch 25.S1.3 - 26.24 Summoner's Rift cap

function clamp(val, min, max) {
  return Math.max(min, Math.min(max, val));
}

function num(val, fallback = 0) {
  const n = Number(val);
  return Number.isFinite(n) ? n : fallback;
}

/**
 * Exact League of Legends resistance penetration pipeline:
 * 1. Flat Reduction (can go below 0)
 * 2. Percentage Reduction (only if > 0)
 * 3. Percentage Penetration (only if > 0, multiplicative across sources)
 * 4. Flat Penetration / Lethality (only if > 0, cannot reduce below 0)
 */
export function computeEffectiveResist({
  totalResist,
  flatReduction = 0,
  pctReduction = 0,
  pctPen = 0,
  flatPen = 0,
}) {
  const afterFlatShred = totalResist - flatReduction;
  const afterPctShred = afterFlatShred > 0 ? afterFlatShred * (1 - pctReduction) : afterFlatShred;
  const afterPctPen = afterPctShred > 0 ? afterPctShred * (1 - pctPen) : afterPctShred;
  const effective = afterPctPen > 0 ? Math.max(0, afterPctPen - flatPen) : afterPctPen;

  const multiplier =
    effective >= 0 ? 100 / (100 + effective) : 2 - 100 / (100 - effective);

  return {
    base: totalResist,
    flatReduction,
    pctReduction,
    pctPen,
    flatPen,
    afterFlatShred,
    afterPctShred,
    afterPctPen,
    effective,
    multiplier,
    reductionPct: (1 - multiplier) * 100,
  };
}

function combineMultiplicativePct(values) {
  let remain = 1;
  for (const v of values) {
    const frac = clamp(v, 0, 100) / 100;
    remain *= 1 - frac;
  }
  return 1 - remain;
}

function getUniqueIds(itemIds) {
  return new Set((itemIds || []).filter(Boolean));
}

/**
 * Computes full attacker stats from equipped items (up to 6), manual stats,
 * and active item effect states.
 */
export function computeAttackerStats(attacker, effectState = {}) {
  const fx = { ...getDefaultEffectState(), ...effectState };
  const equippedIds = (attacker.items || []).filter(Boolean).slice(0, 6);
  const uniqueIds = getUniqueIds(equippedIds);
  const isMelee = attacker.rangeType !== 'ranged';
  const level = clamp(Math.round(num(attacker.level, 18)), 1, 18);

  const manual = {
    ad: Math.max(0, num(attacker.manual?.ad, 0)),
    ap: Math.max(0, num(attacker.manual?.ap, 0)),
    baseAs: clamp(num(attacker.manual?.baseAs, 0.658), 0.2, 2.5),
    bonusAs: Math.max(0, num(attacker.manual?.bonusAs, 0)),
    lethality: Math.max(0, num(attacker.manual?.lethality, 0)),
    armorPenPct: clamp(num(attacker.manual?.armorPenPct, 0), 0, 100),
    magicPenFlat: Math.max(0, num(attacker.manual?.magicPenFlat, 0)),
    magicPenPct: clamp(num(attacker.manual?.magicPenPct, 0), 0, 100),
    critChance: clamp(num(attacker.manual?.critChance, 0), 0, 100),
    critDamage: num(attacker.manual?.critDamage, 0), // bonus % on top of 200% base + items
    damageAmpPct: num(attacker.manual?.damageAmpPct, 0),
    baseHealth: Math.max(100, num(attacker.manual?.baseHealth, 2200)),
    baseMana: Math.max(0, num(attacker.manual?.baseMana, 1000)),
    baseAdOverride:
      attacker.manual?.baseAdOverride !== '' &&
      attacker.manual?.baseAdOverride !== null &&
      attacker.manual?.baseAdOverride !== undefined
        ? Math.max(0, num(attacker.manual.baseAdOverride, 0))
        : null,
  };

  // 1. Sum raw item stats
  const itemStats = {
    ad: 0,
    ap: 0,
    as: 0,
    critChance: 0,
    critDamage: 0,
    lethality: 0,
    armorPenSources: [],
    magicPenFlat: 0,
    magicPenSources: [],
    health: 0,
    mana: 0,
    armor: 0,
    mr: 0,
    abilityHaste: 0,
    moveSpeed: 0,
    moveSpeedPct: 0,
    baseManaRegen: 0,
    gold: 0,
  };

  // Track unique-stat items where Riot prevents stacking identical unique passives/stats
  let ieCritDmgApplied = false;
  for (const id of equippedIds) {
    const item = ITEMS_BY_ID[id];
    if (!item) continue;
    const s = item.stats || {};
    itemStats.gold += item.gold || 0;
    itemStats.ad += s.ad || 0;
    itemStats.ap += s.ap || 0;
    itemStats.as += s.as || 0;
    itemStats.critChance += s.critChance || 0;
    if (s.critDamage) {
      if (id === '3031') {
        if (!ieCritDmgApplied) {
          itemStats.critDamage += s.critDamage;
          ieCritDmgApplied = true;
        }
      } else {
        itemStats.critDamage += s.critDamage;
      }
    }
    itemStats.lethality += s.lethality || 0;
    if (s.armorPenPct) itemStats.armorPenSources.push(s.armorPenPct);
    itemStats.magicPenFlat += s.magicPenFlat || 0;
    if (s.magicPenPct) itemStats.magicPenSources.push(s.magicPenPct);
    itemStats.health += s.health || 0;
    itemStats.mana += s.mana || 0;
    itemStats.armor += s.armor || 0;
    itemStats.mr += s.mr || 0;
    itemStats.abilityHaste += s.abilityHaste || 0;
    itemStats.moveSpeed += s.moveSpeed || 0;
    itemStats.moveSpeedPct += s.moveSpeedPct || 0;
    itemStats.baseManaRegen += s.baseManaRegen || 0;
  }

  // 2. Stacking item passive stat bonuses
  const passiveNotes = [];
  let bonusHealthFromPassives = 0;
  let bonusManaFromPassives = 0;
  let passiveAd = 0;
  let passiveAp = 0;
  let passiveAs = 0;
  let passiveCritChance = 0;
  let passiveLethality = 0;
  let passiveArmorPenSources = [];
  let passiveMagicPenSources = [];

  // Rod of Ages Timeless
  if (uniqueIds.has('6657')) {
    const stacks = clamp(num(fx.roaStacks, 10), 0, 10);
    if (stacks > 0) {
      bonusHealthFromPassives += stacks * 10;
      bonusManaFromPassives += stacks * 30;
      passiveAp += stacks * 3;
      passiveNotes.push(`Rod of Ages (${stacks} stacks): +${stacks * 10} HP, +${stacks * 30} Mana, +${stacks * 3} AP`);
    }
  }

  // Tear Manaflow stacks (only on un-transformed Tear items)
  if (uniqueIds.has('3070') || uniqueIds.has('3003') || uniqueIds.has('3004') || uniqueIds.has('3119')) {
    const tearMana = clamp(num(fx.tearStacks, 360), 0, 360);
    if (tearMana > 0) {
      bonusManaFromPassives += tearMana;
      passiveNotes.push(`Manaflow: +${tearMana} Bonus Mana`);
    }
  }

  const rawItemBonusHealth = itemStats.health + bonusHealthFromPassives;
  const totalBonusMana = itemStats.mana + bonusManaFromPassives;
  const totalMaxMana = manual.baseMana + totalBonusMana;

  // Warmog's Vitality (+12% of item bonus HP)
  if (uniqueIds.has('3083') && rawItemBonusHealth > 0) {
    const wHp = rawItemBonusHealth * 0.12;
    bonusHealthFromPassives += wHp;
    passiveNotes.push(`Warmog's Vitality: +${wHp.toFixed(0)} Bonus HP`);
  }

  // Winter's Approach / Fimbulwinter Awe (+15% bonus Mana as HP)
  if ((uniqueIds.has('3119') || uniqueIds.has('3121')) && totalBonusMana > 0) {
    const fHp = totalBonusMana * 0.15;
    bonusHealthFromPassives += fHp;
    passiveNotes.push(`Awe: +${fHp.toFixed(0)} Bonus HP (15% bonus Mana)`);
  }

  const totalBonusHealth = itemStats.health + bonusHealthFromPassives;
  const totalMaxHealth = manual.baseHealth + totalBonusHealth;

  // Base AD determination (for Spellblade, Sterak's, Dead Man's, Hullbreaker)
  const baseAd =
    manual.baseAdOverride !== null
      ? manual.baseAdOverride
      : manual.ad > 0
      ? manual.ad
      : 80;

  // Dark Seal & Mejai's Glory
  if (uniqueIds.has('3041')) {
    const stacks = clamp(num(fx.mejaisStacks, 15), 0, 25);
    if (stacks > 0) {
      passiveAp += stacks * 5;
      passiveNotes.push(`Mejai's Glory (${stacks}): +${stacks * 5} AP`);
    }
  } else if (uniqueIds.has('1082')) {
    const stacks = clamp(num(fx.darkSealStacks, 6), 0, 10);
    if (stacks > 0) {
      passiveAp += stacks * 4;
      passiveNotes.push(`Dark Seal Glory (${stacks}): +${stacks * 4} AP`);
    }
  }

  // Hubris Eminence
  if (uniqueIds.has('6697') && fx.hubrisActive) {
    const stacks = clamp(num(fx.hubrisStacks, 3), 1, 50);
    const hubAd = 15 + 2 * stacks;
    passiveAd += hubAd;
    passiveNotes.push(`Hubris Eminence (${stacks} kills): +${hubAd} AD`);
  }

  // Staff of Flowing Water
  if (uniqueIds.has('6616') && fx.staffActive) {
    passiveAp += 40;
    passiveNotes.push(`Staff of Flowing Water Rapids: +40 AP`);
  }

  // Dawncore First Light (+15 AP per 100% Base Mana Regen)
  if (uniqueIds.has('6621') && itemStats.baseManaRegen > 0) {
    const dawnAp = (itemStats.baseManaRegen / 100) * 15;
    passiveAp += dawnAp;
    passiveNotes.push(`Dawncore First Light: +${dawnAp.toFixed(1)} AP`);
  }

  // Yun Tal Wildarrows
  if (uniqueIds.has('3032')) {
    const critSt = clamp(num(fx.yunTalCritStacks, 25), 0, 25);
    if (critSt > 0) {
      passiveCritChance += critSt;
      passiveNotes.push(`Yun Tal Practice Makes Lethal: +${critSt}% Crit Chance`);
    }
    if (fx.yunTalFlurry) {
      passiveAs += 30;
      passiveNotes.push(`Yun Tal Flurry: +30% Bonus AS`);
    }
  }

  // Guinsoo's Rageblade Seething Strike
  if (uniqueIds.has('3124')) {
    const gStacks = clamp(num(fx.guinsooStacks, 4), 0, 4);
    if (gStacks > 0) {
      passiveAs += gStacks * 8;
      passiveNotes.push(`Guinsoo's Seething Strike (${gStacks}): +${gStacks * 8}% AS${gStacks === 4 ? ' + Phantom Hit' : ''}`);
    }
  }

  // Terminus Juxtaposition Dark Stacks
  if (uniqueIds.has('3302')) {
    const dark = clamp(num(fx.terminusDarkStacks, 3), 0, 3);
    if (dark > 0) {
      passiveArmorPenSources.push(dark * 10);
      passiveMagicPenSources.push(dark * 10);
      passiveNotes.push(`Terminus Dark (${dark}): +${dark * 10}% AR & MR Pen`);
    }
  }

  // Experimental Hexplate Overdrive
  if (uniqueIds.has('3073') && fx.hexplateActive) {
    passiveAs += 50;
    passiveNotes.push(`Experimental Hexplate Overdrive: +50% Bonus AS`);
  }

  // Ardent Censer Sanctify
  if (uniqueIds.has('3504') && fx.ardentActive) {
    passiveAs += 25;
    passiveNotes.push(`Ardent Censer Sanctify: +25% Bonus AS & +20 Magic On-Hit`);
  }

  // Bandlepipes Fanfare
  if (uniqueIds.has('2524') && fx.bandlepipesActive) {
    const bpAs = isMelee ? 30 : 20;
    passiveAs += bpAs;
    passiveNotes.push(`Bandlepipes Fanfare: +${bpAs}% Bonus AS`);
  }

  // Voltaic Cyclosword Firmament Lethality
  if (uniqueIds.has('6699') && fx.energizedReady) {
    const vLeth = isMelee ? 15 : 12;
    passiveLethality += vLeth;
    passiveNotes.push(`Voltaic Cyclosword Firmament: +${vLeth} Lethality`);
  }

  // 3. Stat-conversion passives
  // Sterak's Gage (+45% Base AD)
  if (uniqueIds.has('3053')) {
    const stAd = baseAd * 0.45;
    passiveAd += stAd;
    passiveNotes.push(`Sterak's Gage: +${stAd.toFixed(1)} Bonus AD (45% Base AD)`);
  }

  // Manamune / Muramana Awe (+2% Max Mana as Bonus AD)
  if ((uniqueIds.has('3004') || uniqueIds.has('3042')) && totalMaxMana > 0) {
    const mAd = totalMaxMana * 0.02;
    passiveAd += mAd;
    passiveNotes.push(`Awe: +${mAd.toFixed(1)} Bonus AD (2% Max Mana)`);
  }

  // Overlord's Bloodmail Tyranny (+2.5% Bonus HP as Bonus AD)
  if (uniqueIds.has('2501') && totalBonusHealth > 0) {
    const tyAd = totalBonusHealth * 0.025;
    passiveAd += tyAd;
    passiveNotes.push(`Overlord's Tyranny: +${tyAd.toFixed(1)} Bonus AD (2.5% Bonus HP)`);
  }

  // Archangel's Staff (1% Bonus Mana -> AP) / Seraph's Embrace (2% Bonus Mana -> AP)
  if (uniqueIds.has('3040') && totalBonusMana > 0) {
    const sAp = totalBonusMana * 0.02;
    passiveAp += sAp;
    passiveNotes.push(`Seraph's Awe: +${sAp.toFixed(1)} AP (2% Bonus Mana)`);
  } else if (uniqueIds.has('3003') && totalBonusMana > 0) {
    const aAp = totalBonusMana * 0.01;
    passiveAp += aAp;
    passiveNotes.push(`Archangel's Awe: +${aAp.toFixed(1)} AP (1% Bonus Mana)`);
  }

  // Riftmaker Void Infusion (+2% Bonus HP as AP)
  if (uniqueIds.has('4633') && totalBonusHealth > 0) {
    const rAp = totalBonusHealth * 0.02;
    passiveAp += rAp;
    passiveNotes.push(`Riftmaker Void Infusion: +${rAp.toFixed(1)} AP (2% Bonus HP)`);
  }

  // Swiftmarch Noxian Fervor (5% Total MS -> Adaptive Force)
  if (uniqueIds.has('3170')) {
    const totalMs = (335 + itemStats.moveSpeed) * (1 + itemStats.moveSpeedPct / 100);
    const adaptive = totalMs * 0.05;
    const preAdBonus = itemStats.ad + passiveAd;
    const preApTotal = manual.ap + itemStats.ap + passiveAp;
    if (preApTotal >= preAdBonus) {
      passiveAp += adaptive;
      passiveNotes.push(`Swiftmarch Noxian Fervor: +${adaptive.toFixed(1)} AP`);
    } else {
      const adaptAd = adaptive * 0.6;
      passiveAd += adaptAd;
      passiveNotes.push(`Swiftmarch Noxian Fervor: +${adaptAd.toFixed(1)} AD`);
    }
  }

  // 4. Percentage Stat Multipliers
  let preMultAd = manual.ad + itemStats.ad + passiveAd;
  if (uniqueIds.has('2501')) {
    const missingPct = clamp(num(fx.bloodmailMissingHp, 0), 0, 70);
    const amp = (missingPct / 70) * 0.10;
    if (amp > 0) {
      const retAd = preMultAd * amp;
      passiveAd += retAd;
      preMultAd += retAd;
      passiveNotes.push(`Overlord's Retribution (${missingPct}% missing HP): +${retAd.toFixed(1)} AD (+${(amp * 100).toFixed(1)}%)`);
    }
  }

  const totalAd = preMultAd;
  const bonusAd = Math.max(0, totalAd - baseAd);

  let preMultAp = manual.ap + itemStats.ap + passiveAp;
  let apMultiplier = 1;

  // Blackfire Torch (+4% AP per burning champion)
  if (uniqueIds.has('2503')) {
    const targets = clamp(num(fx.blackfireTargets, 1), 0, 5);
    if (targets > 0) {
      const bfMult = 1 + targets * 0.04;
      apMultiplier *= bfMult;
      passiveNotes.push(`Blackfire Torch (${targets} burning): +${targets * 4}% AP`);
    }
  }

  // Rabadon's Deathcap (+30% Total AP)
  let rabadonBonusAp = 0;
  if (uniqueIds.has('3089')) {
    const beforeRab = preMultAp * apMultiplier;
    apMultiplier *= 1.3;
    rabadonBonusAp = beforeRab * 0.3;
    passiveNotes.push(`Rabadon's Magical Opus (+30% AP): +${rabadonBonusAp.toFixed(1)} AP`);
  }

  const totalAp = preMultAp * apMultiplier;

  // 5. Penetration, Crit, Attack Speed
  const allArmorPenSources = [
    ...itemStats.armorPenSources,
    ...passiveArmorPenSources,
    ...(manual.armorPenPct > 0 ? [manual.armorPenPct] : []),
  ];
  const allMagicPenSources = [
    ...itemStats.magicPenSources,
    ...passiveMagicPenSources,
    ...(manual.magicPenPct > 0 ? [manual.magicPenPct] : []),
  ];

  const armorPenPct = combineMultiplicativePct(allArmorPenSources);
  const magicPenPct = combineMultiplicativePct(allMagicPenSources);
  const totalLethality = manual.lethality + itemStats.lethality + passiveLethality;
  const totalMagicPenFlat = manual.magicPenFlat + itemStats.magicPenFlat;

  const totalCritChance = clamp(manual.critChance + itemStats.critChance + passiveCritChance, 0, 100);
  const critMultiplier = Math.max(1.0, BASE_CRIT_DAMAGE + (itemStats.critDamage + manual.critDamage) / 100);

  const totalBonusAs = manual.bonusAs + itemStats.as + passiveAs;
  const rawAttackSpeed = manual.baseAs * (1 + totalBonusAs / 100);

  // Resistance shreds from attacker items
  let armorPctShred = 0;
  if (uniqueIds.has('3071')) {
    const stacks = clamp(num(fx.cleaverStacks, 5), 0, 5);
    armorPctShred = stacks * 0.06;
    if (stacks > 0) passiveNotes.push(`Black Cleaver Carve (${stacks}): -${stacks * 6}% Target Armor`);
  }

  let mrPctShred = 0;
  if (uniqueIds.has('8010')) {
    const stacks = clamp(num(fx.bloodletterStacks, 4), 0, 4);
    mrPctShred = stacks * 0.075;
    if (stacks > 0) passiveNotes.push(`Bloodletter's Curse (${stacks}): -${(stacks * 7.5).toFixed(1)}% Target MR`);
  }

  let mrFlatShred = 0;
  if (uniqueIds.has('3118') && fx.malignanceActive) {
    mrFlatShred = 10;
  }

  return {
    equippedIds,
    uniqueIds,
    isMelee,
    level,
    manual,
    itemStats,
    baseAd,
    bonusAd,
    totalAd,
    totalAp,
    preMultAp,
    rabadonBonusAp,
    totalLethality,
    armorPenPct,
    totalMagicPenFlat,
    magicPenPct,
    totalCritChance,
    critMultiplier,
    baseAs: manual.baseAs,
    totalBonusAs,
    rawAttackSpeed,
    totalMaxHealth,
    totalBonusHealth,
    totalMaxMana,
    totalBonusMana,
    armorPctShred,
    mrPctShred,
    mrFlatShred,
    damageAmpPct: manual.damageAmpPct,
    passiveNotes,
    gold: itemStats.gold,
  };
}

/**
 * Computes enemy Target Dummy effective stats & defensive item passives.
 */
export function computeEnemyStats(enemy, effectState = {}, attackerStats = null, { includeMalignanceShred = false } = {}) {
  const fx = { ...getDefaultEffectState(), ...effectState };
  const equippedIds = (enemy.items || []).filter(Boolean).slice(0, 6);
  const uniqueIds = getUniqueIds(equippedIds);

  const manual = {
    health: Math.max(1, num(enemy.manual?.health, 2200)),
    armor: num(enemy.manual?.armor, 80),
    mr: num(enemy.manual?.mr, 50),
    currentHpPct: clamp(num(enemy.manual?.currentHpPct, 100), 1, 100),
    manualBonusHealth: Math.max(0, num(enemy.manual?.manualBonusHealth, 0)),
  };

  let itemHealth = 0;
  let itemArmor = 0;
  let itemMr = 0;
  let itemMana = 0;
  let gold = 0;

  for (const id of equippedIds) {
    const item = ITEMS_BY_ID[id];
    if (!item) continue;
    const s = item.stats || {};
    gold += item.gold || 0;
    itemHealth += s.health || 0;
    itemArmor += s.armor || 0;
    itemMr += s.mr || 0;
    itemMana += s.mana || 0;
  }

  const passiveNotes = [];
  let passiveHealth = 0;
  let passiveArmor = 0;
  let passiveMr = 0;

  if (uniqueIds.has('6657')) {
    const stacks = clamp(num(fx.enemyRoaStacks, 10), 0, 10);
    passiveHealth += stacks * 10;
    itemMana += stacks * 30;
  }

  // Warmog's Vitality (+12% of item HP)
  if (uniqueIds.has('3083') && itemHealth + passiveHealth > 0) {
    const wHp = (itemHealth + passiveHealth) * 0.12;
    passiveHealth += wHp;
    passiveNotes.push(`Warmog's Vitality: +${wHp.toFixed(0)} Bonus HP`);
  }

  // Winter's Approach / Fimbulwinter (+15% bonus Mana -> HP)
  if ((uniqueIds.has('3119') || uniqueIds.has('3121')) && itemMana > 0) {
    const fHp = itemMana * 0.15;
    passiveHealth += fHp;
    passiveNotes.push(`Fimbulwinter Awe: +${fHp.toFixed(0)} Bonus HP`);
  }

  // Force of Nature Steadfast (+70 MR)
  if (uniqueIds.has('4401') && fx.enemyFonStacked) {
    passiveMr += 70;
    passiveNotes.push(`Force of Nature Steadfast: +70 Bonus MR`);
  }

  // Jak'Sho Voidborn Resilience (+30% Bonus Armor & Bonus MR)
  const rawBonusArmor = itemArmor + passiveArmor;
  const rawBonusMr = itemMr + passiveMr;
  if (uniqueIds.has('6665') && fx.enemyJakshoStacked) {
    const jAr = rawBonusArmor * 0.3;
    const jMr = rawBonusMr * 0.3;
    passiveArmor += jAr;
    passiveMr += jMr;
    passiveNotes.push(`Jak'Sho Voidborn Resilience: +${jAr.toFixed(1)} AR, +${jMr.toFixed(1)} MR`);
  }

  const bonusHealth = itemHealth + passiveHealth + manual.manualBonusHealth;
  const totalMaxHealth = manual.health + itemHealth + passiveHealth;
  const currentHealth = totalMaxHealth * (manual.currentHpPct / 100);
  const missingHealthFrac = 1 - manual.currentHpPct / 100;

  const bonusArmor = itemArmor + passiveArmor;
  const bonusMr = itemMr + passiveMr;
  const totalArmor = manual.armor + bonusArmor;
  const totalMr = manual.mr + bonusMr;

  // Defensive damage-reduction flags
  const hasSteelcaps = uniqueIds.has('3047') || uniqueIds.has('3174');
  const hasRanduins = uniqueIds.has('3143');
  const hasWardens = uniqueIds.has('3082');
  const hasFrozenHeart = uniqueIds.has('3110') && fx.enemyFrozenHeartAura;
  const hasCelestial = uniqueIds.has('3869') && fx.enemyCelestialBlessed;
  const hasDeathsDance = uniqueIds.has('6333');
  const hasKaenic = uniqueIds.has('2504') && fx.enemyKaenicShield;
  const kaenicShield = hasKaenic ? totalMaxHealth * 0.15 : 0;
  const hasSpellShield =
    (uniqueIds.has('3102') || uniqueIds.has('3814') || uniqueIds.has('4632')) && fx.enemySpellShield;

  let thornsReflect = 0;
  if (uniqueIds.has('3075')) {
    thornsReflect = 20 + 0.1 * bonusArmor;
    passiveNotes.push(`Thornmail Thorns: reflects ${thornsReflect.toFixed(1)} pre-mit magic dmg/AA`);
  } else if (uniqueIds.has('3076')) {
    thornsReflect = 10;
    passiveNotes.push(`Bramble Vest Thorns: reflects 10 pre-mit magic dmg/AA`);
  }

  if (hasSteelcaps) passiveNotes.push(`Plating: -10% Basic Attack damage`);
  if (hasRanduins) passiveNotes.push(`Randuin's Resilience: -30% Critical Strike damage`);
  if (hasWardens) passiveNotes.push(`Warden's Rock Solid: -15 flat Basic Attack dmg (max 20%)`);
  if (hasFrozenHeart) passiveNotes.push(`Frozen Heart Aura: -20% Attacker Attack Speed`);
  if (hasCelestial) passiveNotes.push(`Celestial Opposition: -35% (Melee) / -25% (Ranged) dmg taken`);
  if (hasDeathsDance) passiveNotes.push(`Death's Dance: staggers 30%/10% dmg into 3s true bleed`);
  if (hasKaenic) passiveNotes.push(`Kaenic Rookern Shield: absorbs ${kaenicShield.toFixed(0)} magic dmg`);

  // Compute effective Armor & MR against attacker
  const armorMit = computeEffectiveResist({
    totalResist: totalArmor,
    flatReduction: 0,
    pctReduction: attackerStats?.armorPctShred || 0,
    pctPen: attackerStats?.armorPenPct || 0,
    flatPen: attackerStats?.totalLethality || 0,
  });

  const mrMit = computeEffectiveResist({
    totalResist: totalMr,
    flatReduction: includeMalignanceShred ? attackerStats?.mrFlatShred || 0 : 0,
    pctReduction: attackerStats?.mrPctShred || 0,
    pctPen: attackerStats?.magicPenPct || 0,
    flatPen: attackerStats?.totalMagicPenFlat || 0,
  });

  const effectivePhysicalHp = totalMaxHealth / armorMit.multiplier;
  const effectiveMagicHp = totalMaxHealth / mrMit.multiplier;

  return {
    equippedIds,
    uniqueIds,
    manual,
    itemHealth,
    itemArmor,
    itemMr,
    bonusHealth,
    totalMaxHealth,
    currentHealth,
    currentHpPct: manual.currentHpPct,
    missingHealthFrac,
    bonusArmor,
    bonusMr,
    totalArmor,
    totalMr,
    armorMit,
    mrMit,
    effectivePhysicalHp,
    effectiveMagicHp,
    hasSteelcaps,
    hasRanduins,
    hasWardens,
    hasFrozenHeart,
    hasCelestial,
    hasDeathsDance,
    hasKaenic,
    kaenicShield,
    hasSpellShield,
    thornsReflect,
    passiveNotes,
    gold,
  };
}

/**
 * Computes multiplicative damage amplifiers for a specific damage source.
 */
export function computeDamageModifiers({
  attackerStats,
  enemyStats,
  effectState,
  damageType, // 'physical' | 'magic' | 'true'
  isBasicAttack = false,
  isAbility = false,
  isItemProc = false,
  currentHpPctOverride = null,
}) {
  const fx = { ...getDefaultEffectState(), ...effectState };
  const ids = attackerStats.uniqueIds;
  const factors = [];

  // Manual % damage bonus (applies to both physical & magic, and true)
  if (attackerStats.damageAmpPct !== 0) {
    factors.push({
      label: 'Manual % Damage',
      pct: attackerStats.damageAmpPct,
      mult: 1 + attackerStats.damageAmpPct / 100,
    });
  }

  // Unique Madness/Suffering/Void Corruption group (takes highest active)
  let madnessPct = 0;
  let madnessName = '';
  if (ids.has('4633')) {
    const pct = clamp(num(fx.riftmakerSeconds, 4), 0, 4) * 2;
    if (pct > madnessPct) {
      madnessPct = pct;
      madnessName = 'Riftmaker Void Corruption';
    }
  }
  if (ids.has('6653')) {
    const pct = clamp(num(fx.liandrySeconds, 3), 0, 3) * 2;
    if (pct > madnessPct) {
      madnessPct = pct;
      madnessName = "Liandry's Suffering";
    }
  }
  if (ids.has('3147')) {
    const pct = clamp(num(fx.guiseSeconds, 3), 0, 3) * 2;
    if (pct > madnessPct) {
      madnessPct = pct;
      madnessName = 'Haunting Guise Madness';
    }
  }
  if (madnessPct > 0) {
    factors.push({ label: madnessName, pct: madnessPct, mult: 1 + madnessPct / 100 });
  }

  // Lord Dominik's Regards Giant Slayer (up to +15% based on enemy bonus HP, max at 1500)
  if (ids.has('3036') && enemyStats.bonusHealth > 0) {
    const gsPct = clamp((enemyStats.bonusHealth / 1500) * 15, 0, 15);
    if (gsPct > 0) {
      factors.push({
        label: `LDR Giant Slayer (${Math.round(enemyStats.bonusHealth)} bonus HP)`,
        pct: gsPct,
        mult: 1 + gsPct / 100,
      });
    }
  }

  // Horizon Focus Hypershot (+10%)
  if (ids.has('4628') && fx.horizonActive) {
    factors.push({ label: 'Horizon Focus Hypershot', pct: 10, mult: 1.1 });
  }

  // Spear of Shojin Focused Will (+3% per stack to non-item champion ability damage)
  if (ids.has('3161') && isAbility && !isItemProc) {
    const stacks = clamp(num(fx.shojinStacks, 4), 0, 4);
    if (stacks > 0) {
      factors.push({
        label: `Spear of Shojin (${stacks} stacks)`,
        pct: stacks * 3,
        mult: 1 + (stacks * 3) / 100,
      });
    }
  }

  // Actualizer Mana Made Real (+15% + 0.5% per 100 bonus mana on abilities)
  if (ids.has('2522') && fx.actualizerActive && isAbility && !isItemProc) {
    const actPct = 15 + (attackerStats.totalBonusMana / 100) * 0.5;
    factors.push({
      label: 'Actualizer Mana Made Real',
      pct: actPct,
      mult: 1 + actPct / 100,
    });
  }

  // Hexoptics C44 Magnification (0-10% basic attack damage by range)
  if (ids.has('2523') && isBasicAttack && !isItemProc) {
    const range = clamp(num(fx.hexopticsRange, 500), 0, 500);
    const hexPct = (range / 500) * 10;
    if (hexPct > 0) {
      factors.push({
        label: `Hexoptics C44 (${range} range)`,
        pct: hexPct,
        mult: 1 + hexPct / 100,
      });
    }
  }

  // Immortal Path (+4% above half HP)
  if (ids.has('3168') && fx.immortalPathAboveHalf) {
    factors.push({ label: 'Immortal Path (>50% HP)', pct: 4, mult: 1.04 });
  }

  // Abyssal Mask Unmake (+12% magic damage taken)
  if (ids.has('8020') && fx.abyssalAura && damageType === 'magic') {
    factors.push({ label: 'Abyssal Mask Unmake', pct: 12, mult: 1.12 });
  }

  // Bloodsong Expose Weakness (+8% melee / +5% ranged)
  if (ids.has('3877') && fx.bloodsongExposed) {
    const bsPct = attackerStats.isMelee ? 8 : 5;
    factors.push({ label: 'Bloodsong Expose Weakness', pct: bsPct, mult: 1 + bsPct / 100 });
  }

  // Imperial Mandate Command (+7% vulnerable)
  if (ids.has('4005') && fx.mandateActive) {
    factors.push({ label: 'Imperial Mandate Command', pct: 7, mult: 1.07 });
  }

  // Shadowflame Cinderbloom (Magic & True damage crit for 120% below 40% HP)
  const hpPct = currentHpPctOverride !== null ? currentHpPctOverride : enemyStats.currentHpPct;
  if (ids.has('4645') && hpPct < 40 && (damageType === 'magic' || damageType === 'true')) {
    factors.push({ label: 'Shadowflame Cinderbloom (<40% HP)', pct: 20, mult: 1.2 });
  }

  // Enemy Celestial Opposition reduction (-35% melee / -25% ranged, non-true)
  if (enemyStats.hasCelestial && damageType !== 'true') {
    const celPct = attackerStats.isMelee ? -35 : -25;
    factors.push({
      label: 'Enemy Celestial Opposition',
      pct: celPct,
      mult: 1 + celPct / 100,
    });
  }

  let totalMult = 1;
  for (const f of factors) totalMult *= f.mult;

  return { totalMult, factors };
}

function getMitigationMultiplier(enemyStats, damageType) {
  if (damageType === 'physical') return enemyStats.armorMit.multiplier;
  if (damageType === 'magic') return enemyStats.mrMit.multiplier;
  return 1.0;
}

/**
 * Helper to compute Kraken Slayer single proc raw physical damage at a given missing HP fraction.
 */
export function getKrakenRawDamage(attackerStats, missingHpFrac) {
  const lvl = attackerStats.level;
  const meleeBase = lvl <= 8 ? 150 : 150 + ((lvl - 8) / 10) * 50;
  const base = attackerStats.isMelee ? meleeBase : meleeBase * 0.8;
  return base * (1 + 0.75 * clamp(missingHpFrac, 0, 1));
}

/**
 * Collects per-hit on-hit effects (every attack) and one-shot attack procs (Spellblade, Energized, etc.).
 */
function buildOnHitComponents({
  attackerStats,
  enemyStats,
  effectState,
  currentHpOverride = null,
  missingHpFracOverride = null,
  includeOneShots = true,
  includeKraken = false,
  includeHullbreaker = false,
  krakenWeight = 1,
  hullbreakerWeight = 1,
}) {
  const fx = { ...getDefaultEffectState(), ...effectState };
  const ids = attackerStats.uniqueIds;
  const curHp = currentHpOverride !== null ? currentHpOverride : enemyStats.currentHealth;
  const missFrac = missingHpFracOverride !== null ? missingHpFracOverride : enemyStats.missingHealthFrac;
  const isMelee = attackerStats.isMelee;

  const alwaysOnHits = [];
  const oneShotProcs = [];

  // Blade of the Ruined King (9% Melee / 6% Ranged target current HP physical)
  if (ids.has('3153')) {
    const pct = isMelee ? 0.09 : 0.06;
    alwaysOnHits.push({
      name: "Blade of the Ruined King (Mist's Edge)",
      formula: `${isMelee ? '9%' : '6%'} current HP`,
      raw: curHp * pct,
      type: 'physical',
      onHit: true,
    });
  }

  // Wit's End (45 magic)
  if (ids.has('3091')) {
    alwaysOnHits.push({
      name: "Wit's End (Fray)",
      formula: '45 flat magic',
      raw: 45,
      type: 'magic',
      onHit: true,
    });
  }

  // Nashor's Tooth (15 + 15% AP magic)
  if (ids.has('3115')) {
    alwaysOnHits.push({
      name: "Nashor's Tooth (Icathian Bite)",
      formula: '15 + 15% AP',
      raw: 15 + 0.15 * attackerStats.totalAp,
      type: 'magic',
      onHit: true,
    });
  }

  // Guinsoo's Rageblade (30 magic)
  if (ids.has('3124')) {
    alwaysOnHits.push({
      name: "Guinsoo's Rageblade (Wrath)",
      formula: '30 flat magic',
      raw: 30,
      type: 'magic',
      onHit: true,
    });
  }

  // Terminus (30 magic)
  if (ids.has('3302')) {
    alwaysOnHits.push({
      name: 'Terminus (Shadow)',
      formula: '30 flat magic',
      raw: 30,
      type: 'magic',
      onHit: true,
    });
  }

  // Recurve Bow (15 physical)
  if (ids.has('1043')) {
    alwaysOnHits.push({
      name: 'Recurve Bow (Sting)',
      formula: '15 flat physical',
      raw: 15,
      type: 'physical',
      onHit: true,
    });
  }

  // Ardent Censer Sanctify (+20 magic on-hit)
  if (ids.has('3504') && fx.ardentActive) {
    alwaysOnHits.push({
      name: 'Ardent Censer (Sanctify)',
      formula: '20 flat magic',
      raw: 20,
      type: 'magic',
      onHit: true,
    });
  }

  // Titanic Hydra Cleave (1%/0.5% attacker max HP; Active 4%/2% on single hit)
  if (ids.has('3748')) {
    const active = includeOneShots && fx.titanicActive;
    const pct = active ? (isMelee ? 0.04 : 0.02) : (isMelee ? 0.01 : 0.005);
    alwaysOnHits.push({
      name: active ? 'Titanic Hydra (Crescent Active)' : 'Titanic Hydra (Cleave)',
      formula: `${(pct * 100).toFixed(1)}% max HP`,
      raw: attackerStats.totalMaxHealth * pct,
      type: 'physical',
      onHit: true,
    });
  }

  // Muramana Shock (1.2% attacker max Mana physical on-hit)
  if (ids.has('3042')) {
    alwaysOnHits.push({
      name: 'Muramana (Shock AA)',
      formula: '1.2% max Mana',
      raw: attackerStats.totalMaxMana * 0.012,
      type: 'physical',
      onHit: true,
    });
  }

  // Kraken Slayer (3rd hit)
  if (ids.has('6672') && includeKraken) {
    const raw = getKrakenRawDamage(attackerStats, missFrac) * krakenWeight;
    oneShotProcs.push({
      name: krakenWeight < 1 ? 'Kraken Slayer (Avg per AA)' : 'Kraken Slayer (3rd Hit)',
      formula: `${isMelee ? '150-200' : '120-160'} × (1 + 75% missing HP)`,
      raw,
      type: 'physical',
      onHit: true,
    });
  }

  // Hullbreaker Skipper (5th hit)
  if (ids.has('3181') && includeHullbreaker) {
    const mult = isMelee ? 1 : 0.7;
    const raw = (1.2 * mult * attackerStats.baseAd + 0.05 * mult * attackerStats.totalMaxHealth) * hullbreakerWeight;
    oneShotProcs.push({
      name: hullbreakerWeight < 1 ? 'Hullbreaker Skipper (Avg 1/5)' : 'Hullbreaker (5th Hit Skipper)',
      formula: `${isMelee ? '120%' : '84%'} Base AD + ${isMelee ? '5%' : '3.5%'} Max HP`,
      raw,
      type: 'physical',
      onHit: true,
    });
  }

  // One-shot procs (Single Hit only)
  let duskDoubleOnHit = false;
  if (includeOneShots) {
    // Unique Spellblade (highest priority)
    if (fx.spellbladeReady) {
      const sbId = SPELLBLADE_PRIORITY.find((id) => ids.has(id));
      if (sbId === '3078') {
        oneShotProcs.push({
          name: 'Trinity Force (Spellblade)',
          formula: '200% Base AD',
          raw: 2.0 * attackerStats.baseAd,
          type: 'physical',
          onHit: true,
        });
      } else if (sbId === '3100') {
        oneShotProcs.push({
          name: 'Lich Bane (Spellblade)',
          formula: '75% Base AD + 40% AP',
          raw: 0.75 * attackerStats.baseAd + 0.4 * attackerStats.totalAp,
          type: 'magic',
          onHit: true,
        });
      } else if (sbId === '3508') {
        oneShotProcs.push({
          name: 'Essence Reaver (Spellblade)',
          formula: '125% Base AD + 0.5×Crit%',
          raw: 1.25 * attackerStats.baseAd + 0.5 * attackerStats.totalCritChance,
          type: 'physical',
          onHit: true,
        });
      } else if (sbId === '2510') {
        duskDoubleOnHit = true;
        oneShotProcs.push({
          name: 'Dusk and Dawn (Spellblade)',
          formula: '75% Base AD + 10% AP (+2x On-Hit)',
          raw: 0.75 * attackerStats.baseAd + 0.1 * attackerStats.totalAp,
          type: 'magic',
          onHit: true,
        });
      } else if (sbId === '6662') {
        oneShotProcs.push({
          name: 'Iceborn Gauntlet (Spellblade)',
          formula: '150% Base AD',
          raw: 1.5 * attackerStats.baseAd,
          type: 'physical',
          onHit: true,
        });
      } else if (sbId === '3877') {
        oneShotProcs.push({
          name: 'Bloodsong (Spellblade)',
          formula: '100% Base AD',
          raw: 1.0 * attackerStats.baseAd,
          type: 'physical',
          onHit: true,
        });
      } else if (sbId === '3057') {
        oneShotProcs.push({
          name: 'Sheen (Spellblade)',
          formula: '100% Base AD',
          raw: 1.0 * attackerStats.baseAd,
          type: 'physical',
          onHit: true,
        });
      }
    }

    // Dusk and Dawn doubles all regular on-hit effects on the Spellblade hit!
    if (duskDoubleOnHit && alwaysOnHits.length > 0) {
      for (const oh of [...alwaysOnHits]) {
        oneShotProcs.push({
          name: `${oh.name} (Dusk & Dawn 2nd On-Hit)`,
          formula: 'Triggered twice by Dusk & Dawn',
          raw: oh.raw,
          type: oh.type,
          onHit: true,
        });
      }
    }

    // Energized items (stack together)
    if (fx.energizedReady) {
      if (ids.has('3095')) {
        oneShotProcs.push({ name: 'Stormrazor (Bolt)', formula: '100 Energized magic', raw: 100, type: 'magic', onHit: true });
      }
      if (ids.has('3087')) {
        oneShotProcs.push({ name: 'Statikk Shiv (Electrospark)', formula: '60 Energized magic', raw: 60, type: 'magic', onHit: true });
      }
      if (ids.has('3094')) {
        oneShotProcs.push({ name: 'Rapid Firecannon (Sharpshooter)', formula: '40 Energized magic', raw: 40, type: 'magic', onHit: true });
      }
      if (ids.has('6699')) {
        const pct = isMelee ? 0.08 : 0.06;
        oneShotProcs.push({
          name: 'Voltaic Cyclosword (Firmament)',
          formula: `${isMelee ? '8%' : '6%'} current HP`,
          raw: curHp * pct,
          type: 'physical',
          onHit: true,
        });
      }
    }

    // Dead Man's Plate Shipwrecker
    if (ids.has('3742') && fx.deadmansReady) {
      oneShotProcs.push({
        name: "Dead Man's Plate (Shipwrecker)",
        formula: '40 + 100% Base AD',
        raw: 40 + attackerStats.baseAd,
        type: 'physical',
        onHit: true,
      });
    }

    // Heartsteel Colossal Consumption
    if (ids.has('3084') && fx.heartsteelReady) {
      oneShotProcs.push({
        name: 'Heartsteel (Colossal Consumption)',
        formula: '70 + 6% Attacker Max HP',
        raw: 70 + 0.06 * attackerStats.totalMaxHealth,
        type: 'physical',
        onHit: true,
      });
    }

    // Umbral Glaive Nightstalker
    if (ids.has('3179') && fx.umbralReady) {
      oneShotProcs.push({
        name: 'Umbral Glaive (Nightstalker)',
        formula: '50 + 1.5×Lethality',
        raw: 50 + 1.5 * attackerStats.totalLethality,
        type: 'true',
        onHit: true,
      });
    }

    // Eclipse Ever Rising Moon
    if (ids.has('6692') && fx.eclipseProc) {
      const pct = isMelee ? 0.06 : 0.04;
      oneShotProcs.push({
        name: 'Eclipse (Ever Rising Moon)',
        formula: `${isMelee ? '6%' : '4%'} target max HP`,
        raw: enemyStats.totalMaxHealth * pct,
        type: 'physical',
        onHit: false,
      });
    }

    // Hextech Alternator Revved
    if (ids.has('3145') && fx.alternatorReady) {
      oneShotProcs.push({ name: 'Hextech Alternator (Revved)', formula: '65 magic proc', raw: 65, type: 'magic', onHit: false });
    }

    // Scout's Slingshot Bullseye
    if (ids.has('3144') && fx.slingshotReady) {
      oneShotProcs.push({ name: "Scout's Slingshot (Bullseye)", formula: '40 magic proc', raw: 40, type: 'magic', onHit: false });
    }
  }

  return { alwaysOnHits, oneShotProcs };
}

/**
 * Resolves a list of raw damage instances through amps and resistance mitigation.
 */
function resolveDamageLines(lines, attackerStats, enemyStats, effectState, currentHpPctOverride = null) {
  let physical = 0;
  let magic = 0;
  let trueDmg = 0;
  let preMitTotal = 0;

  const detailed = lines.map((line) => {
    const mods = computeDamageModifiers({
      attackerStats,
      enemyStats,
      effectState,
      damageType: line.type,
      isBasicAttack: !!line.isBasicAttack,
      isAbility: !!line.isAbility,
      isItemProc: !!line.isItemProc,
      currentHpPctOverride,
    });

    const ampedRaw = line.raw * mods.totalMult;
    const resistMult = getMitigationMultiplier(enemyStats, line.type);
    let postMit = ampedRaw * resistMult;

    // Enemy Basic Attack specific reductions (Plated Steelcaps & Warden's Mail)
    const enemyReductions = [];
    if (line.isBasicAttack) {
      if (enemyStats.hasSteelcaps) {
        postMit *= 0.9;
        enemyReductions.push('Steelcaps -10%');
      }
      if (enemyStats.hasWardens) {
        const flatRed = Math.min(15, postMit * 0.2);
        postMit = Math.max(0, postMit - flatRed);
        enemyReductions.push(`Warden's -${flatRed.toFixed(1)}`);
      }
    }

    preMitTotal += line.raw;
    if (line.type === 'physical') physical += postMit;
    else if (line.type === 'magic') magic += postMit;
    else trueDmg += postMit;

    return {
      ...line,
      ampMult: mods.totalMult,
      ampFactors: mods.factors,
      resistMult,
      enemyReductions,
      postMit,
    };
  });

  const total = physical + magic + trueDmg;

  // Kaenic Rookern magic shield absorption
  const kaenicAbsorbed = enemyStats.hasKaenic ? Math.min(magic, enemyStats.kaenicShield) : 0;

  // Death's Dance stagger (immediate vs bleed over 3s)
  const ddRatio = enemyStats.hasDeathsDance ? (attackerStats.isMelee ? 0.3 : 0.1) : 0;
  const deathsDanceStaggered = (physical + Math.max(0, magic - kaenicAbsorbed)) * ddRatio;
  const hpDamageTotal = Math.max(0, total - kaenicAbsorbed);
  const immediateDamage = Math.max(0, hpDamageTotal - deathsDanceStaggered);

  // The Collector execute check (5% max HP threshold)
  const remainingHpAfter = Math.max(0, enemyStats.currentHealth - hpDamageTotal);
  const collectorThreshold = enemyStats.totalMaxHealth * 0.05;
  const collectorExecuted =
    attackerStats.uniqueIds.has('6676') &&
    hpDamageTotal > 0 &&
    remainingHpAfter > 0 &&
    remainingHpAfter < collectorThreshold;

  return {
    lines: detailed,
    preMitTotal,
    physical,
    magic,
    trueDmg,
    total,
    hpDamageTotal,
    immediateDamage,
    kaenicAbsorbed,
    deathsDanceStaggered,
    percentMaxHp: (total / enemyStats.totalMaxHealth) * 100,
    collectorExecuted,
    collectorBonusDamage: collectorExecuted ? remainingHpAfter : 0,
  };
}

/**
 * Full Auto Attack calculation: single hit (non-crit, crit, expected),
 * steady-state continuous DPS, and 100% -> 0% HP Kill Simulation.
 */
export function calculateAutoAttack({
  attacker,
  enemy,
  effectState = {},
  empoweredBonus = null, // optional { baseDamage, adScaling, apScaling, damageType }
}) {
  const fx = { ...getDefaultEffectState(), ...effectState };
  const attackerStats = computeAttackerStats(attacker, fx);
  const enemyStats = computeEnemyStats(enemy, fx, attackerStats, { includeMalignanceShred: false });
  const ids = attackerStats.uniqueIds;

  // Build base AA + optional empowered AA bonus + on-hit & single-hit procs
  const { alwaysOnHits, oneShotProcs } = buildOnHitComponents({
    attackerStats,
    enemyStats,
    effectState: fx,
    includeOneShots: true,
    includeKraken: !!fx.krakenProcSingle,
    includeHullbreaker: !!fx.hullbreakerProcSingle,
  });

  const extraLines = [];
  if (empoweredBonus) {
    const empRaw =
      num(empoweredBonus.baseDamage, 0) +
      (num(empoweredBonus.adScaling, 0) / 100) * attackerStats.totalAd +
      (num(empoweredBonus.apScaling, 0) / 100) * attackerStats.totalAp;
    if (empRaw > 0) {
      extraLines.push({
        name: 'Bonus Attack Modifier',
        formula: 'Custom AA bonus',
        raw: empRaw,
        type: empoweredBonus.damageType || 'physical',
        isItemProc: false,
        isBasicAttack: false,
      });
    }
  }

  // Optional active items (Hydras / Gunblade / Rocketbelt / Redemption)
  const activeLines = buildActiveDamageLines(attackerStats, enemyStats, fx);

  const sharedProcs = [
    ...alwaysOnHits.map((x) => ({ ...x, isItemProc: true })),
    ...oneShotProcs.map((x) => ({ ...x, isItemProc: true })),
    ...extraLines,
    ...activeLines,
  ];

  // Crit multiplier with enemy Randuin's Omen (-30% crit strike damage)
  const randuinMult = enemyStats.hasRanduins ? 0.7 : 1.0;
  const effectiveCritMult = attackerStats.critMultiplier * randuinMult;

  // Check Sundered Sky & Fiendhunter Bolts special single-hit crit overrides
  const sunderedActive = ids.has('6610') && fx.sunderedSkyReady;
  const fiendhunterActive = ids.has('2512') && fx.fiendhunterActive;

  // 1) Non-crit single hit
  const nonCritRawBase = sunderedActive
    ? attackerStats.totalAd * (effectiveCritMult * 0.8)
    : fiendhunterActive
    ? attackerStats.totalAd * (effectiveCritMult * 0.8)
    : attackerStats.totalAd;

  const nonCritLabel = sunderedActive
    ? 'Basic Attack (Sundered Sky 80% Crit)'
    : fiendhunterActive
    ? 'Basic Attack (Fiendhunter 80% Crit)'
    : 'Basic Attack';

  const nonCrit = resolveDamageLines(
    [
      {
        name: nonCritLabel,
        formula: sunderedActive || fiendhunterActive
          ? `100% AD × ${(effectiveCritMult * 80).toFixed(0)}%${enemyStats.hasRanduins ? " (Randuin's)" : ''}`
          : '100% Total AD',
        raw: nonCritRawBase,
        type: 'physical',
        isBasicAttack: true,
        isItemProc: false,
      },
      ...sharedProcs,
    ],
    attackerStats,
    enemyStats,
    fx
  );

  // 2) Critical Strike single hit
  const critLines = [
    {
      name: 'Basic Attack (Critical Strike)',
      formula: `100% AD × ${(attackerStats.critMultiplier * 100).toFixed(0)}%${enemyStats.hasRanduins ? " × 70% (Randuin's)" : ''}`,
      raw: attackerStats.totalAd * effectiveCritMult,
      type: 'physical',
      isBasicAttack: true,
      isItemProc: false,
    },
  ];
  if (fiendhunterActive) {
    // Patch 26.24: If an attack would already critically strike, deals normal crit + 15% of attack dmg as bonus true damage
    critLines.push({
      name: 'Fiendhunter Bolts (Crit True Bonus)',
      formula: '15% of crit attack damage as true',
      raw: attackerStats.totalAd * effectiveCritMult * 0.15,
      type: 'true',
      isItemProc: true,
    });
  }
  const crit = resolveDamageLines([...critLines, ...sharedProcs], attackerStats, enemyStats, fx);

  // 3) Expected Single Auto Attack (weighted by Crit Chance)
  const critFrac = attackerStats.totalCritChance / 100;
  const expectedTotal = nonCrit.total * (1 - critFrac) + crit.total * critFrac;
  const expectedPhysical = nonCrit.physical * (1 - critFrac) + crit.physical * critFrac;
  const expectedMagic = nonCrit.magic * (1 - critFrac) + crit.magic * critFrac;
  const expectedTrue = nonCrit.trueDmg * (1 - critFrac) + crit.trueDmg * critFrac;

  // 4) Continuous Repeated Auto-Attack DPS
  // Base effective AS (with Frozen Heart -20% cripple, capped at 3.00)
  // Note: Fiendhunter's +50% AS only applies to 3 attacks after ult; show steady-state AS cleanly
  const sustainedBonusAs = attackerStats.totalBonusAs;
  const rawSustainedAs = attackerStats.baseAs * (1 + sustainedBonusAs / 100);
  const effectiveAttackSpeed = clamp(
    enemyStats.hasFrozenHeart ? rawSustainedAs * 0.8 : rawSustainedAs,
    0.2,
    ATTACK_SPEED_CAP
  );

  // Burst AS when Fiendhunter Opening Barrage (+50% AS for 3 hits) is toggled
  const burstRawAs = attackerStats.baseAs * (1 + (sustainedBonusAs + (fiendhunterActive ? 50 : 0)) / 100);
  const burstAttackSpeed = clamp(
    enemyStats.hasFrozenHeart ? burstRawAs * 0.8 : burstRawAs,
    0.2,
    ATTACK_SPEED_CAP
  );

  // Steady-state sustained per-auto damage (excludes one-off burst procs like Spellblade/Energized/Heartsteel/Sundered)
  const guinsooMaxed = ids.has('3124') && clamp(num(fx.guinsooStacks, 4), 0, 4) === 4;
  const onHitMult = guinsooMaxed ? 4 / 3 : 1; // Phantom Hit doubles on-hit every 3rd attack
  const krakenWeight = guinsooMaxed ? 4 / 9 : 1 / 3; // 4 stacks per 3 attacks -> 4/9 procs per attack
  const hullWeight = 1 / 5;

  const sustainedOnHits = buildOnHitComponents({
    attackerStats,
    enemyStats,
    effectState: fx,
    includeOneShots: false,
    includeKraken: ids.has('6672'),
    includeHullbreaker: ids.has('3181'),
    krakenWeight,
    hullbreakerWeight: hullWeight,
  });

  const sustainedBaseNonCrit = resolveDamageLines(
    [{ name: 'Basic Attack', raw: attackerStats.totalAd, type: 'physical', isBasicAttack: true }],
    attackerStats,
    enemyStats,
    fx
  );
  const sustainedBaseCrit = resolveDamageLines(
    [{ name: 'Basic Attack (Crit)', raw: attackerStats.totalAd * effectiveCritMult, type: 'physical', isBasicAttack: true }],
    attackerStats,
    enemyStats,
    fx
  );

  const sustainedOnHitLines = [
    ...sustainedOnHits.alwaysOnHits.map((x) => ({ ...x, raw: x.raw * onHitMult, isItemProc: true })),
    ...sustainedOnHits.oneShotProcs.map((x) => ({ ...x, isItemProc: true })),
    ...extraLines,
  ];
  const sustainedOnHitResolved = resolveDamageLines(sustainedOnHitLines, attackerStats, enemyStats, fx);

  const avgSustainedPerAuto = {
    physical:
      sustainedBaseNonCrit.physical * (1 - critFrac) +
      sustainedBaseCrit.physical * critFrac +
      sustainedOnHitResolved.physical,
    magic: sustainedOnHitResolved.magic,
    trueDmg: sustainedOnHitResolved.trueDmg,
  };
  avgSustainedPerAuto.total =
    avgSustainedPerAuto.physical + avgSustainedPerAuto.magic + avgSustainedPerAuto.trueDmg;

  const steadyStateDps = {
    total: avgSustainedPerAuto.total * effectiveAttackSpeed,
    physical: avgSustainedPerAuto.physical * effectiveAttackSpeed,
    magic: avgSustainedPerAuto.magic * effectiveAttackSpeed,
    trueDmg: avgSustainedPerAuto.trueDmg * effectiveAttackSpeed,
    avgDamagePerAuto: avgSustainedPerAuto.total,
    effectiveAttackSpeed,
    burstAttackSpeed,
    attackSpeedCapped: (enemyStats.hasFrozenHeart ? rawSustainedAs * 0.8 : rawSustainedAs) > ATTACK_SPEED_CAP,
    phantomHitActive: guinsooMaxed,
  };

  // 5) Full 100% -> 0% HP Kill Simulation (accounts for BotRK HP decay, Kraken missing HP ramp, Shadowflame <40%, Collector 5% execute)
  const killSimulation = simulateAutoAttackKill({
    attackerStats,
    enemyStats,
    effectState: fx,
    effectiveAttackSpeed,
    effectiveCritMult,
    critFrac,
    guinsooMaxed,
    extraLines,
  });

  return {
    mode: 'auto',
    attackerStats,
    enemyStats,
    nonCrit,
    crit,
    expected: {
      total: expectedTotal,
      physical: expectedPhysical,
      magic: expectedMagic,
      trueDmg: expectedTrue,
      percentMaxHp: (expectedTotal / enemyStats.totalMaxHealth) * 100,
      critChance: attackerStats.totalCritChance,
      critMultiplier: attackerStats.critMultiplier,
      effectiveCritMult,
    },
    dps: steadyStateDps,
    killSimulation,
  };
}

/**
 * Simulates continuous auto attacks from 100% enemy HP down to 0% HP.
 */
function simulateAutoAttackKill({
  attackerStats,
  enemyStats,
  effectState,
  effectiveAttackSpeed,
  effectiveCritMult,
  critFrac,
  guinsooMaxed,
  extraLines,
}) {
  const maxHp = enemyStats.totalMaxHealth;
  let remainingHp = maxHp;
  let remainingKaenic = enemyStats.kaenicShield;
  let autos = 0;
  let krakenStacks = 0;
  let totalDealt = 0;
  const hasCollector = attackerStats.uniqueIds.has('6676');
  const hasKraken = attackerStats.uniqueIds.has('6672');
  const hasHull = attackerStats.uniqueIds.has('3181');
  const maxAutos = 1000;
  let continuousAutos = 0;

  while (remainingHp > 0 && autos < maxAutos) {
    autos += 1;
    const hpBeforeHit = remainingHp;
    const hpPct = (remainingHp / maxHp) * 100;
    const missFrac = 1 - remainingHp / maxHp;
    const isPhantom = guinsooMaxed && autos % 3 === 0;
    const onHitTriggers = isPhantom ? 2 : 1;

    // Determine Kraken triggers this auto
    let krakenProcsThisHit = 0;
    if (hasKraken) {
      for (let t = 0; t < onHitTriggers; t += 1) {
        krakenStacks += 1;
        if (krakenStacks >= 3) {
          krakenProcsThisHit += 1;
          krakenStacks = 0;
        }
      }
    }

    const hullProcsThisHit = hasHull && autos % 5 === 0 ? 1 : 0;

    // Expected base AA physical damage at this hp%
    const expectedRawBase = attackerStats.totalAd * (1 - critFrac + critFrac * effectiveCritMult);
    const { alwaysOnHits, oneShotProcs } = buildOnHitComponents({
      attackerStats,
      enemyStats,
      effectState,
      currentHpOverride: remainingHp,
      missingHpFracOverride: missFrac,
      includeOneShots: false,
      includeKraken: krakenProcsThisHit > 0,
      includeHullbreaker: hullProcsThisHit > 0,
      krakenWeight: krakenProcsThisHit,
      hullbreakerWeight: hullProcsThisHit,
    });

    const hitLines = [
      { name: 'AA', raw: expectedRawBase, type: 'physical', isBasicAttack: true },
      ...alwaysOnHits.map((x) => ({ ...x, raw: x.raw * onHitTriggers, isItemProc: true })),
      ...oneShotProcs.map((x) => ({ ...x, isItemProc: true })),
      ...extraLines,
    ];

    const res = resolveDamageLines(hitLines, attackerStats, enemyStats, effectState, hpPct);

    // Apply Kaenic Rookern shield absorption once
    let magicToHp = res.magic;
    if (remainingKaenic > 0 && magicToHp > 0) {
      const absorbed = Math.min(remainingKaenic, magicToHp);
      remainingKaenic -= absorbed;
      magicToHp -= absorbed;
    }

    const hpDmg = res.physical + magicToHp + res.trueDmg;
    const lethalThreshold = hasCollector ? maxHp * 0.05 : 0;
    const hpNeededToKill = Math.max(0, hpBeforeHit - lethalThreshold);

    if (hpDmg <= 0) {
      continuousAutos = maxAutos;
      break;
    }

    if (hpDmg >= hpNeededToKill) {
      continuousAutos += clamp(hpNeededToKill / hpDmg, 0, 1);
      totalDealt += hpBeforeHit;
      remainingHp = 0;
    } else {
      continuousAutos += 1;
      remainingHp = Math.max(0, hpBeforeHit - hpDmg);
      totalDealt += hpDmg;
    }
  }

  // First auto lands immediately at t = 0; subsequent autos every 1 / AS seconds
  const timeToKill = autos <= 1 ? 0 : (autos - 1) / effectiveAttackSpeed;
  const continuousTtk = continuousAutos / effectiveAttackSpeed;
  const elapsedForDps = autos / effectiveAttackSpeed;
  const averageKillDps = elapsedForDps > 0 ? totalDealt / elapsedForDps : totalDealt;

  return {
    autosToKill: autos,
    continuousAutos,
    killed: remainingHp <= 0,
    timeToKill,
    continuousTtk,
    averageKillDps,
    collectorTriggered: hasCollector && remainingHp <= 0,
  };
}

/**
 * Helper for optional damage actives toggled on by the player.
 */
function buildActiveDamageLines(attackerStats, enemyStats, fx) {
  const ids = attackerStats.uniqueIds;
  const lines = [];
  if (ids.has('3146') && fx.gunbladeActive) {
    const base = 175 + ((253 - 175) / 17) * (attackerStats.level - 1);
    lines.push({
      name: 'Hextech Gunblade (Active)',
      formula: `${base.toFixed(0)} + 30% AP`,
      raw: base + 0.3 * attackerStats.totalAp,
      type: 'magic',
      isItemProc: true,
      isActive: true,
    });
  }
  if (ids.has('3152') && fx.rocketbeltActive) {
    lines.push({
      name: 'Hextech Rocketbelt (Active)',
      formula: '100 + 10% AP',
      raw: 100 + 0.1 * attackerStats.totalAp,
      type: 'magic',
      isItemProc: true,
      isActive: true,
    });
  }
  if (fx.hydraActive) {
    if (ids.has('6698')) {
      lines.push({ name: 'Profane Hydra (Active)', formula: '80% AD', raw: 0.8 * attackerStats.totalAd, type: 'physical', isItemProc: true, isActive: true });
    } else if (ids.has('3074')) {
      lines.push({ name: 'Ravenous Hydra (Active)', formula: '80% AD', raw: 0.8 * attackerStats.totalAd, type: 'physical', isItemProc: true, isActive: true });
    } else if (ids.has('6631')) {
      lines.push({ name: 'Stridebreaker (Active)', formula: '80% AD', raw: 0.8 * attackerStats.totalAd, type: 'physical', isItemProc: true, isActive: true });
    } else if (ids.has('3077')) {
      lines.push({ name: 'Tiamat (Active)', formula: '75% AD', raw: 0.75 * attackerStats.totalAd, type: 'physical', isItemProc: true, isActive: true });
    }
  }
  if (ids.has('3107') && fx.redemptionActive) {
    lines.push({
      name: 'Redemption (Intervention Active)',
      formula: '10% target max HP true',
      raw: enemyStats.totalMaxHealth * 0.1,
      type: 'true',
      isItemProc: true,
      isActive: true,
    });
  }
  return lines;
}

/**
 * Full Spell / Ability single-instance calculation, including all functioning
 * spell passives (Liandry's 2%/s × 3s burn, Blackfire Torch, Luden's Echo,
 * Malignance Hatefog, Stormsurge Squall, Muramana Shock, Bastionbreaker,
 * Shadowflame, Horizon Focus, Shojin, Actualizer, Voltaic Galvanize, etc.).
 */
export function calculateSpell({ attacker, enemy, spell, effectState = {} }) {
  const fx = { ...getDefaultEffectState(), ...effectState };
  const attackerStats = computeAttackerStats(attacker, fx);
  const includeMalignance =
    attackerStats.uniqueIds.has('3118') && !!fx.malignanceActive;
  const enemyStats = computeEnemyStats(enemy, fx, attackerStats, {
    includeMalignanceShred: includeMalignance,
  });
  const ids = attackerStats.uniqueIds;
  const isMelee = attackerStats.isMelee;

  const baseDamage = Math.max(0, num(spell.baseDamage, 0));
  const adScaling = num(spell.adScaling, 0);
  const apScaling = num(spell.apScaling, 0);
  const adSource = spell.adScalingMode === 'bonus' ? attackerStats.bonusAd : attackerStats.totalAd;
  const damageType = spell.damageType || 'magic';
  const triggerItemProcs = spell.triggerItemProcs !== false;

  // Spell Shield check (Banshee's / Edge of Night / Verdant Barrier)
  if (enemyStats.hasSpellShield) {
    return {
      mode: 'spell',
      blockedBySpellShield: true,
      attackerStats,
      enemyStats,
      immediate: { total: 0, physical: 0, magic: 0, trueDmg: 0, lines: [] },
      burnAndDelayed: { total: 0, physical: 0, magic: 0, trueDmg: 0, lines: [] },
      combined: {
        lines: [],
        preMitTotal: 0,
        physical: 0,
        magic: 0,
        trueDmg: 0,
        total: 0,
        hpDamageTotal: 0,
        immediateDamage: 0,
        kaenicAbsorbed: 0,
        deathsDanceStaggered: 0,
        percentMaxHp: 0,
        collectorExecuted: false,
        collectorBonusDamage: 0,
      },
    };
  }

  let rawSpell = baseDamage + (adScaling / 100) * adSource + (apScaling / 100) * attackerStats.totalAp;
  const formulaParts = [];
  if (baseDamage > 0) formulaParts.push(`${baseDamage}`);
  if (adScaling !== 0) formulaParts.push(`${adScaling}% ${spell.adScalingMode === 'bonus' ? 'Bonus' : 'Total'} AD`);
  if (apScaling !== 0) formulaParts.push(`${apScaling}% AP`);

  // Optional spell crit (if user toggles Can Crit)
  const randuinMult = enemyStats.hasRanduins ? 0.7 : 1.0;
  if (spell.canCrit && attackerStats.totalCritChance > 0) {
    const critMult = attackerStats.critMultiplier * randuinMult;
    const expectedMult = 1 + (attackerStats.totalCritChance / 100) * (critMult - 1);
    rawSpell *= expectedMult;
    formulaParts.push(`× ${expectedMult.toFixed(2)} avg crit`);
  }

  const immediateLines = [
    {
      name: 'Spell Base Hit',
      formula: formulaParts.join(' + ') || '0',
      raw: rawSpell,
      type: damageType,
      isAbility: true,
      isItemProc: false,
    },
  ];

  // If spell applies On-Hit effects (e.g. Ezreal Q, Gangplank Q, Yasuo Q)
  if (spell.appliesOnHit) {
    const { alwaysOnHits, oneShotProcs } = buildOnHitComponents({
      attackerStats,
      enemyStats,
      effectState: fx,
      includeOneShots: true,
      includeKraken: !!fx.krakenProcSingle,
      includeHullbreaker: !!fx.hullbreakerProcSingle,
    });
    for (const line of [...alwaysOnHits, ...oneShotProcs]) {
      immediateLines.push({ ...line, isItemProc: true });
    }
  }

  const delayedLines = [];

  if (triggerItemProcs) {
    // --- Instant Spell Procs ---
    // Luden's Echo (75 + 5% AP + 20% per remaining Echo; 6 Echoes total -> 150 + 10% AP solo)
    if (ids.has('6655')) {
      const targets = clamp(num(fx.ludenTargets, 1), 1, 6);
      const remainingEchoes = 6 - targets;
      const singleEcho = 75 + 0.05 * attackerStats.totalAp;
      const ludenRaw = singleEcho * (1 + remainingEchoes * 0.2);
      immediateLines.push({
        name: `Luden's Echo (${targets === 1 ? '6 Echoes Solo' : `${targets} Targets`})`,
        formula: targets === 1 ? '150 + 10% AP' : `75+5% AP (+${remainingEchoes}×20%)`,
        raw: ludenRaw,
        type: 'magic',
        isItemProc: true,
      });
    }

    // Muramana Shock (Ability: 4% Melee / 3% Ranged max Mana physical)
    if (ids.has('3042')) {
      const pct = isMelee ? 0.04 : 0.03;
      immediateLines.push({
        name: 'Muramana (Shock Ability)',
        formula: `${isMelee ? '4%' : '3%'} max Mana`,
        raw: attackerStats.totalMaxMana * pct,
        type: 'physical',
        isItemProc: true,
      });
    }

    // Bastionbreaker Shaped Charge (30 + 1.5/Lethality Melee | 15 + 0.75/Lethality Ranged true)
    if (ids.has('2520') && fx.bastionbreakerReady) {
      const raw = isMelee
        ? 30 + 1.5 * attackerStats.totalLethality
        : 15 + 0.75 * attackerStats.totalLethality;
      immediateLines.push({
        name: 'Bastionbreaker (Shaped Charge)',
        formula: isMelee ? '30 + 1.5×Lethality' : '15 + 0.75×Lethality',
        raw,
        type: 'true',
        isItemProc: true,
      });
    }

    // Zaz'Zak's Realmspike Void Explosion (10 + 15% AP + 3% target max HP magic)
    if (ids.has('3871') && fx.zazzakReady) {
      immediateLines.push({
        name: "Zaz'Zak's Realmspike (Void Explosion)",
        formula: '10 + 15% AP + 3% target max HP',
        raw: 10 + 0.15 * attackerStats.totalAp + 0.03 * enemyStats.totalMaxHealth,
        type: 'magic',
        isItemProc: true,
      });
    }

    // Hextech Alternator Revved (65 magic)
    if (ids.has('3145') && fx.alternatorReady && !spell.appliesOnHit) {
      immediateLines.push({
        name: 'Hextech Alternator (Revved)',
        formula: '65 magic proc',
        raw: 65,
        type: 'magic',
        isItemProc: true,
      });
    }

    // Scout's Slingshot Bullseye (40 magic)
    if (ids.has('3144') && fx.slingshotReady && !spell.appliesOnHit) {
      immediateLines.push({
        name: "Scout's Slingshot (Bullseye)",
        formula: '40 magic proc',
        raw: 40,
        type: 'magic',
        isItemProc: true,
      });
    }

    // Eclipse Ever Rising Moon (6%/4% target max HP physical)
    if (ids.has('6692') && fx.eclipseProc && !spell.appliesOnHit) {
      const pct = isMelee ? 0.06 : 0.04;
      immediateLines.push({
        name: 'Eclipse (Ever Rising Moon)',
        formula: `${isMelee ? '6%' : '4%'} target max HP`,
        raw: enemyStats.totalMaxHealth * pct,
        type: 'physical',
        isItemProc: true,
      });
    }

    // Voltaic Cyclosword Galvanize (Patch 26.9+: abilities trigger Energized!)
    if (ids.has('6699') && fx.energizedReady && !spell.appliesOnHit) {
      const pct = isMelee ? 0.08 : 0.06;
      immediateLines.push({
        name: 'Voltaic Cyclosword (Galvanize + Firmament)',
        formula: `${isMelee ? '8%' : '6%'} current HP`,
        raw: enemyStats.currentHealth * pct,
        type: 'physical',
        isItemProc: true,
      });
      // Energized companions also fire when Galvanize triggers Energized
      if (ids.has('3095')) {
        immediateLines.push({ name: 'Stormrazor (Bolt via Galvanize)', formula: '100 magic', raw: 100, type: 'magic', isItemProc: true });
      }
      if (ids.has('3087')) {
        immediateLines.push({ name: 'Statikk Shiv (Electrospark via Galvanize)', formula: '60 magic', raw: 60, type: 'magic', isItemProc: true });
      }
      if (ids.has('3094')) {
        immediateLines.push({ name: 'Rapid Firecannon (Sharpshooter via Galvanize)', formula: '40 magic', raw: 40, type: 'magic', isItemProc: true });
      }
    }

    // --- Burn & Delayed Over-Time Procs ---
    // Liandry's Torment (2% target max HP magic/sec for 3s = 6% total!)
    if (ids.has('6653')) {
      const perSec = enemyStats.totalMaxHealth * 0.02;
      delayedLines.push({
        name: "Liandry's Torment (3s Burn)",
        formula: `2% max HP/s × 3s (${perSec.toFixed(1)}/s)`,
        raw: perSec * 3,
        type: 'magic',
        isItemProc: true,
        isDot: true,
        durationSec: 3,
      });
    }

    // Blackfire Torch Baleful Blaze (60 + 6% AP total over 3s)
    if (ids.has('2503')) {
      const totalBurn = 60 + 0.06 * attackerStats.totalAp;
      delayedLines.push({
        name: 'Blackfire Torch (3s Baleful Blaze)',
        formula: `60 + 6% AP over 3s (${(totalBurn / 3).toFixed(1)}/s)`,
        raw: totalBurn,
        type: 'magic',
        isItemProc: true,
        isDot: true,
        durationSec: 3,
      });
    }

    // Fated Ashes Inflame (15 magic over 3s; only if not holding Liandry's or Blackfire)
    if (ids.has('2508') && !ids.has('6653') && !ids.has('2503')) {
      delayedLines.push({
        name: 'Fated Ashes (3s Inflame)',
        formula: '15 magic over 3s (5/s)',
        raw: 15,
        type: 'magic',
        isItemProc: true,
        isDot: true,
        durationSec: 3,
      });
    }

    // Malignance Hatefog (Ultimate: 60 + 5% AP magic/sec for 3s = 180 + 15% AP + -10 MR)
    if (includeMalignance) {
      const perSec = 60 + 0.05 * attackerStats.totalAp;
      delayedLines.push({
        name: 'Malignance (3s Hatefog + -10 MR)',
        formula: `60 + 5% AP/s × 3s (${perSec.toFixed(1)}/s)`,
        raw: perSec * 3,
        type: 'magic',
        isItemProc: true,
        isDot: true,
        durationSec: 3,
      });
    }
  }

  // Active items
  const activeLines = buildActiveDamageLines(attackerStats, enemyStats, fx);
  immediateLines.push(...activeLines);

  // Resolve immediate + burn first so we can check Stormsurge's 25% max HP threshold accurately!
  const immediateResolved = resolveDamageLines(immediateLines, attackerStats, enemyStats, fx);
  const preStormsurgeDelayed = resolveDamageLines(delayedLines, attackerStats, enemyStats, fx);

  // Stormsurge Squall (125 + 10% AP magic if burst deals >= 25% enemy max HP or forced)
  if (triggerItemProcs && ids.has('4646')) {
    const burstTotal = immediateResolved.total + preStormsurgeDelayed.total;
    const thresholdMet = burstTotal >= enemyStats.totalMaxHealth * 0.25;
    if (thresholdMet || fx.stormsurgeForce) {
      delayedLines.push({
        name: `Stormsurge (Squall${thresholdMet ? ' — >=25% HP' : ' — Forced'})`,
        formula: '125 + 10% AP after 2s',
        raw: 125 + 0.1 * attackerStats.totalAp,
        type: 'magic',
        isItemProc: true,
        isDot: true,
        durationSec: 2,
      });
    }
  }

  const burnAndDelayed = resolveDamageLines(delayedLines, attackerStats, enemyStats, fx);
  const combined = resolveDamageLines([...immediateLines, ...delayedLines], attackerStats, enemyStats, fx);

  return {
    mode: 'spell',
    blockedBySpellShield: false,
    attackerStats,
    enemyStats,
    immediate: immediateResolved,
    burnAndDelayed,
    combined,
  };
}
