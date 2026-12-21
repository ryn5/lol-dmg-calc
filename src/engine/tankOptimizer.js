import { ITEMS, ITEMS_BY_ID } from '../data/items.js';
import { calculateAutoAttack, calculateSpell } from './calculator.js';

/**
 * Core tank & defensive boot item IDs for the clean "Tank Items" filter,
 * excluding pure carry/mage hybrids (like Zhonya's, Banshee's, Wit's End, Maw, GA)
 * unless the user switches to the "All Defensive" pool.
 */
const PURE_TANK_COMPLETED_IDS = new Set([
  '3143', // Randuin's Omen
  '3110', // Frozen Heart
  '3075', // Thornmail
  '6665', // Jak'Sho, The Protean
  '4401', // Force of Nature
  '2504', // Kaenic Rookern
  '3083', // Warmog's Armor
  '3065', // Spirit Visage
  '3068', // Sunfire Aegis
  '6664', // Hollow Radiance
  '2502', // Unending Despair
  '3742', // Dead Man's Plate
  '6662', // Iceborn Gauntlet
  '3084', // Heartsteel
  '3119', // Winter's Approach
  '3121', // Fimbulwinter
  '2525', // Protoplasm Harness
  '2524', // Bandlepipes
  '3109', // Knight's Vow
  '3190', // Locket of the Iron Solari
  '3050', // Zeke's Convergence
  '8020', // Abyssal Mask
]);

const DEFENSIVE_BOOT_IDS = new Set([
  '3047', // Plated Steelcaps
  '3111', // Mercury's Treads
]);

const TANK_COMPONENT_IDS = new Set([
  '3082', // Warden's Mail
  '3076', // Bramble Vest
  '1031', // Chain Vest
  '1029', // Cloth Armor
  '1057', // Negatron Cloak
  '1033', // Null-Magic Mantle
  '3211', // Spectre's Cowl
  '1011', // Giant's Belt
  '1028', // Ruby Crystal
  '3067', // Kindlegem
  '3024', // Glacial Buckler
  '6660', // Bami's Cinder
  '3801', // Crystalline Bracer
  '3066', // Winged Moonplate
  '3803', // Catalyst of Aeons
]);

function getCandidateTankItems(equippedIds, pool = 'tank') {
  const owned = new Set(equippedIds.filter(Boolean));
  const hasBoots = equippedIds.some((id) => id && ITEMS_BY_ID[id]?.tier === 'boots');

  return ITEMS.filter((item) => {
    if (!item.gold || item.gold <= 0) return false;

    // Respect Summoner's Rift uniqueness: skip owned legendaries & skip boots if already wearing boots
    if (item.tier === 'boots' && hasBoots) return false;
    if (item.tier === 'completed' && owned.has(item.id)) return false;

    if (pool === 'tank') {
      return PURE_TANK_COMPLETED_IDS.has(item.id) || DEFENSIVE_BOOT_IDS.has(item.id);
    }
    if (pool === 'tankNoBoots') {
      return PURE_TANK_COMPLETED_IDS.has(item.id);
    }
    if (pool === 'components') {
      return (
        PURE_TANK_COMPLETED_IDS.has(item.id) ||
        DEFENSIVE_BOOT_IDS.has(item.id) ||
        TANK_COMPONENT_IDS.has(item.id)
      );
    }
    // 'allDefensive': all completed/boot items tagged isTank (includes Death's Dance, Sterak's, Maw, Zhonya's, etc.)
    return item.isTank && (item.tier === 'completed' || item.tier === 'boots');
  });
}

function summarizeKeyBenefit(item) {
  const s = item.stats || {};
  const bits = [];
  if (s.health) bits.push(`+${s.health} HP`);
  if (s.armor) bits.push(`+${s.armor} AR`);
  if (s.mr) bits.push(`+${s.mr} MR`);

  const tags = {
    '3143': '-30% Crit',
    '3110': '-20% Enemy AS',
    '3047': '-10% AA',
    '3174': '-10% AA',
    '3082': 'Rock Solid',
    '6665': '+30% Bonus AR/MR',
    '4401': '+70 Bonus MR',
    '2504': '15% HP Magic Shield',
    '3083': '+12% Item HP',
    '3869': '-35%/25% Burst',
    '3075': 'Thorns Reflect',
    '6333': '30%/10% Bleed',
  };
  if (tags[item.id]) bits.push(tags[item.id]);
  return bits.join(' · ');
}

function evaluateScenario({ mode, attacker, enemy, spell, effectState, empoweredBonus }) {
  if (mode === 'auto') {
    const res = calculateAutoAttack({ attacker, enemy, effectState, empoweredBonus });
    return {
      metric: res.killSimulation.continuousTtk,
      ttk: res.killSimulation.timeToKill,
      continuousTtk: res.killSimulation.continuousTtk,
      autosToKill: res.killSimulation.autosToKill,
      dps: res.dps.total,
      singleHit: res.expected.total,
      maxHp: res.enemyStats.totalMaxHealth,
      kaenicShield: res.enemyStats.kaenicShield,
      effectivePhysHp: res.enemyStats.effectivePhysicalHp,
      effectiveMagicHp: res.enemyStats.effectiveMagicHp,
    };
  }

  const res = calculateSpell({ attacker, enemy, spell, effectState });
  const spellDmg = res.combined.total;
  const maxHp = res.enemyStats.totalMaxHealth;
  const shield = res.enemyStats.kaenicShield;
  const nonMagicDmg = res.combined.physical + res.combined.trueDmg;

  let castsToKill = 999;
  if (spellDmg > 0) {
    const withFullShield = (maxHp + shield) / spellDmg;
    const withoutBreakingShield = nonMagicDmg > 0 ? maxHp / nonMagicDmg : Infinity;
    castsToKill = Math.min(withFullShield, withoutBreakingShield);
  }

  return {
    metric: castsToKill,
    castsToKill,
    spellDmg,
    hpDmgAfterShield: res.combined.hpDamageTotal,
    pctMaxHpTaken: res.combined.percentMaxHp,
    maxHp,
    kaenicShield: shield,
    effectivePhysHp: res.enemyStats.effectivePhysicalHp,
    effectiveMagicHp: res.enemyStats.effectiveMagicHp,
  };
}

/**
 * Ranks all candidate tank items for the Target Dummy against the current Attacker
 * configuration, supporting both Auto Attack (TTK & DPS) and Spell (Casts to Kill & % Max HP) modes.
 *
 * @param {object} params
 * @param {'auto'|'spell'} params.mode
 * @param {object} params.attacker
 * @param {object} params.enemy
 * @param {object} params.spell
 * @param {object} params.effectState
 * @param {object} [params.empoweredBonus]
 * @param {'tank'|'tankNoBoots'|'components'|'allDefensive'} [params.pool='tank']
 * @param {'survivability'|'goldValue'} [params.sortBy='survivability']
 * @param {number|null} [params.replaceSlot=null] If enemy has 6 items, which slot (0-5) to evaluate replacing
 * @param {number} [params.limit=8]
 */
export function rankTankItems({
  mode,
  attacker,
  enemy,
  spell,
  effectState = {},
  empoweredBonus = null,
  pool = 'tank',
  sortBy = 'survivability',
  replaceSlot = null,
  limit = 8,
}) {
  const currentItems = [...(enemy.items || [null, null, null, null, null, null])];
  while (currentItems.length < 6) currentItems.push(null);

  const firstEmpty = currentItems.findIndex((id) => !id);
  const isFull = firstEmpty === -1;
  const targetSlot = isFull ? (replaceSlot !== null ? replaceSlot : 5) : firstEmpty;

  // Baseline for comparison: if replacing a full slot, compare against the build WITHOUT that slot
  // so every candidate (including the currently equipped item) is evaluated on equal footing!
  const baselineItems = [...currentItems];
  const replacedItemId = isFull ? baselineItems[targetSlot] : null;
  if (isFull) baselineItems[targetSlot] = null;

  const baseEval = evaluateScenario({
    mode,
    attacker,
    enemy: { ...enemy, items: baselineItems },
    spell,
    effectState,
    empoweredBonus,
  });

  const candidates = getCandidateTankItems(baselineItems, pool);

  const ranked = candidates.map((item) => {
    const testItems = [...baselineItems];
    testItems[targetSlot] = item.id;

    const after = evaluateScenario({
      mode,
      attacker,
      enemy: { ...enemy, items: testItems },
      spell,
      effectState,
      empoweredBonus,
    });

    const survGainPct =
      baseEval.metric > 0 ? ((after.metric - baseEval.metric) / baseEval.metric) * 100 : 0;
    const survGainPer1kGold = item.gold > 0 ? survGainPct / (item.gold / 1000) : 0;

    let dmgReductionPct = 0;
    if (mode === 'auto') {
      dmgReductionPct = baseEval.dps > 0 ? ((baseEval.dps - after.dps) / baseEval.dps) * 100 : 0;
    } else {
      dmgReductionPct =
        baseEval.pctMaxHpTaken > 0
          ? ((baseEval.pctMaxHpTaken - after.pctMaxHpTaken) / baseEval.pctMaxHpTaken) * 100
          : 0;
    }

    return {
      item,
      summary: summarizeKeyBenefit(item),
      isCurrentlyEquippedInSlot: item.id === replacedItemId,
      survGainPct,
      survGainPer1kGold,
      dmgReductionPct,
      before: baseEval,
      after,
    };
  });

  ranked.sort((a, b) => {
    if (sortBy === 'goldValue') {
      return b.survGainPer1kGold - a.survGainPer1kGold || b.survGainPct - a.survGainPct;
    }
    return b.survGainPct - a.survGainPct || b.survGainPer1kGold - a.survGainPer1kGold;
  });

  return {
    mode,
    isFull,
    targetSlot,
    replacedItemId,
    baseline: baseEval,
    totalEvaluated: ranked.length,
    results: limit > 0 ? ranked.slice(0, limit) : ranked,
  };
}
