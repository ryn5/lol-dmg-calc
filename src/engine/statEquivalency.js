import { ITEMS, ITEMS_BY_ID } from '../data/items.js';
import { calculateAutoAttack, calculateSpell } from './calculator.js';

/**
 * Default editable stat definitions modeled after MapleStory's Stat Equivalency table,
 * pre-filled with iconic League of Legends Patch 26.24 component quantities so players
 * can immediately compare Pickaxe (+25 AD) vs Cloak of Agility (+15% Crit) vs Dagger, etc.
 */
export const STAT_EQUIVALENCY_DEFS = [
  {
    key: 'ad',
    label: 'Attack Damage',
    shortLabel: 'AD',
    unit: '',
    defaultAmount: 25,
    step: 5,
    min: 1,
    componentRef: 'Pickaxe (875g)',
    goldPerUnit: 35, // Long Sword: 350g / 10 AD
    accent: 'phys',
    group: 'ad',
  },
  {
    key: 'critChance',
    label: 'Crit Chance',
    shortLabel: 'Crit %',
    unit: '%',
    defaultAmount: 15,
    step: 5,
    min: 1,
    componentRef: 'Cloak of Agility (600g)',
    goldPerUnit: 40, // Cloak of Agility: 600g / 15%
    accent: 'crit',
    group: 'ad',
  },
  {
    key: 'bonusAs',
    label: 'Attack Speed',
    shortLabel: 'AS %',
    unit: '%',
    defaultAmount: 10,
    step: 5,
    min: 1,
    componentRef: 'Dagger (250g)',
    goldPerUnit: 25, // Dagger: 250g / 10% AS
    accent: 'gold',
    group: 'ad',
  },
  {
    key: 'lethality',
    label: 'Lethality',
    shortLabel: 'Leth',
    unit: '',
    defaultAmount: 10,
    step: 1,
    min: 1,
    componentRef: 'Serrated Dirk (+10)',
    goldPerUnit: 30, // Dirk: (1000g - 20*35g) / 10
    accent: 'phys',
    group: 'ad',
  },
  {
    key: 'armorPenPct',
    label: '% Armor Pen',
    shortLabel: '% AR Pen',
    unit: '%',
    defaultAmount: 18,
    step: 1,
    min: 1,
    componentRef: 'Last Whisper (18%)',
    goldPerUnit: 41.67, // Last Whisper: (1450g - 20*35g) / 18%
    accent: 'phys',
    group: 'ad',
  },
  {
    key: 'critDamage',
    label: 'Crit Damage',
    shortLabel: 'Crit Dmg',
    unit: '%',
    defaultAmount: 30,
    step: 5,
    min: 1,
    componentRef: 'Infinity Edge (+30%)',
    goldPerUnit: null,
    accent: 'crit',
    group: 'ad',
  },
  {
    key: 'ap',
    label: 'Ability Power',
    shortLabel: 'AP',
    unit: '',
    defaultAmount: 45,
    step: 5,
    min: 1,
    componentRef: 'Blasting Wand (850g)',
    goldPerUnit: 20, // Amplifying Tome: 400g / 20 AP
    accent: 'magic',
    group: 'ap',
  },
  {
    key: 'magicPenFlat',
    label: 'Flat Magic Pen',
    shortLabel: 'Flat MPen',
    unit: '',
    defaultAmount: 12,
    step: 1,
    min: 1,
    componentRef: "Sorcerer's Shoes (12)",
    goldPerUnit: 46.67,
    accent: 'magic',
    group: 'ap',
  },
  {
    key: 'magicPenPct',
    label: '% Magic Pen',
    shortLabel: '% MPen',
    unit: '%',
    defaultAmount: 13,
    step: 1,
    min: 1,
    componentRef: 'Blighting Jewel (13%)',
    goldPerUnit: 46.15, // Blighting Jewel: (1100g - 25*20g) / 13%
    accent: 'magic',
    group: 'ap',
  },
  {
    key: 'damageAmpPct',
    label: '% Damage Amp',
    shortLabel: 'Dmg Amp',
    unit: '%',
    defaultAmount: 10,
    step: 1,
    min: 1,
    componentRef: 'Universal Multiplier',
    goldPerUnit: null,
    accent: 'gold',
    group: 'both',
  },
];

export const STAT_AMOUNT_PRESETS = {
  ieCompare: {
    label: 'IE Components',
    amounts: {
      ad: 25, // Pickaxe
      critChance: 15, // Cloak of Agility
      bonusAs: 10, // Dagger
      lethality: 10, // Serrated Dirk
      armorPenPct: 18, // Last Whisper
      critDamage: 30, // IE Passive
      ap: 45, // Blasting Wand
      magicPenFlat: 12, // Sorcs
      magicPenPct: 13, // Blighting Jewel
      damageAmpPct: 10,
    },
  },
  bigComponents: {
    label: '1.2k–1.3k Components',
    amounts: {
      ad: 40, // B.F. Sword (1300g)
      critChance: 20, // Noonquiver crit
      bonusAs: 25, // Berserker's / Zeal-tier
      lethality: 15,
      armorPenPct: 35, // LDR / Serylda
      critDamage: 30,
      ap: 65, // Needlessly Large Rod (1200g)
      magicPenFlat: 15, // Shadowflame
      magicPenPct: 40, // Void Staff
      damageAmpPct: 15, // Giant Slayer max
    },
  },
  perUnit: {
    label: 'Per 10 / 10%',
    amounts: {
      ad: 10,
      critChance: 10,
      bonusAs: 10,
      lethality: 10,
      armorPenPct: 10,
      critDamage: 10,
      ap: 10,
      magicPenFlat: 10,
      magicPenPct: 10,
      damageAmpPct: 10,
    },
  },
};

export function getDefaultStatAmounts() {
  return Object.fromEntries(STAT_EQUIVALENCY_DEFS.map((d) => [d.key, d.defaultAmount]));
}

/**
 * Curated popular completed items for the quick Build Path Component dropdown.
 * Any completed item in ITEMS with offensive components is also supported.
 */
export const FEATURED_BUILD_TARGETS = [
  '3031', // Infinity Edge (B.F. Sword, Pickaxe, Cloak)
  '3032', // Yun Tal Wildarrows
  '3036', // Lord Dominik's Regards
  '6676', // The Collector
  '6672', // Kraken Slayer
  '3153', // Blade of the Ruined King
  '3124', // Guinsoo's Rageblade
  '3078', // Trinity Force
  '3046', // Phantom Dancer
  '3089', // Rabadon's Deathcap
  '4645', // Shadowflame
  '6653', // Liandry's Torment
  '2503', // Blackfire Torch
  '3135', // Void Staff
  '6655', // Luden's Echo
  '3115', // Nashor's Tooth
];

function evaluateMetric({ mode, metric, attacker, enemy, spell, effectState, empoweredBonus }) {
  if (mode === 'auto') {
    const res = calculateAutoAttack({ attacker, enemy, effectState, empoweredBonus });
    const value = metric === 'single' ? res.expected.total : res.dps.total;
    return { value, res };
  }
  const res = calculateSpell({ attacker, enemy, spell, effectState });
  return { value: res.combined.total, res };
}

function combinePctMultiplicative(existingPct, addedPct) {
  const e = Math.min(100, Math.max(0, Number(existingPct) || 0)) / 100;
  const a = Math.min(100, Math.max(0, Number(addedPct) || 0)) / 100;
  return (1 - (1 - e) * (1 - a)) * 100;
}

function cloneAttackerWithManualPatch(attacker, patch, lockedBaseAd) {
  const nextManual = {
    ...(attacker.manual || {}),
    ...patch,
  };
  // Preserve Base AD so adding Bonus AD (e.g. Pickaxe) never inflates Spellblade / Sterak's Base AD
  if (
    nextManual.baseAdOverride === '' ||
    nextManual.baseAdOverride === null ||
    nextManual.baseAdOverride === undefined
  ) {
    nextManual.baseAdOverride = lockedBaseAd;
  }
  return {
    ...attacker,
    items: [...(attacker.items || [])],
    manual: nextManual,
  };
}

function applyStatDelta(attacker, key, amount, lockedBaseAd) {
  const m = attacker.manual || {};
  const delta = Math.max(0, Number(amount) || 0);
  switch (key) {
    case 'ad':
      return cloneAttackerWithManualPatch(attacker, { ad: (Number(m.ad) || 0) + delta }, lockedBaseAd);
    case 'critChance':
      return cloneAttackerWithManualPatch(
        attacker,
        { critChance: Math.min(100, (Number(m.critChance) || 0) + delta) },
        lockedBaseAd
      );
    case 'bonusAs':
      return cloneAttackerWithManualPatch(
        attacker,
        { bonusAs: (Number(m.bonusAs) || 0) + delta },
        lockedBaseAd
      );
    case 'lethality':
      return cloneAttackerWithManualPatch(
        attacker,
        { lethality: (Number(m.lethality) || 0) + delta },
        lockedBaseAd
      );
    case 'armorPenPct':
      return cloneAttackerWithManualPatch(
        attacker,
        { armorPenPct: combinePctMultiplicative(m.armorPenPct, delta) },
        lockedBaseAd
      );
    case 'critDamage':
      return cloneAttackerWithManualPatch(
        attacker,
        { critDamage: (Number(m.critDamage) || 0) + delta },
        lockedBaseAd
      );
    case 'ap':
      return cloneAttackerWithManualPatch(attacker, { ap: (Number(m.ap) || 0) + delta }, lockedBaseAd);
    case 'magicPenFlat':
      return cloneAttackerWithManualPatch(
        attacker,
        { magicPenFlat: (Number(m.magicPenFlat) || 0) + delta },
        lockedBaseAd
      );
    case 'magicPenPct':
      return cloneAttackerWithManualPatch(
        attacker,
        { magicPenPct: combinePctMultiplicative(m.magicPenPct, delta) },
        lockedBaseAd
      );
    case 'damageAmpPct':
      return cloneAttackerWithManualPatch(
        attacker,
        { damageAmpPct: (Number(m.damageAmpPct) || 0) + delta },
        lockedBaseAd
      );
    default:
      return attacker;
  }
}

/**
 * Computes the MapleStory-style Stat Equivalency table for the current LoL build & enemy target.
 */
export function calculateStatEquivalencies({
  mode = 'auto',
  metric = 'dps', // 'dps' | 'single' (used in auto mode; spell mode always uses total spell damage)
  attacker,
  enemy,
  spell,
  effectState = {},
  empoweredBonus,
  amounts = {},
  equivBase = 'auto', // 'auto' | 'ad' | 'ap'
}) {
  const effectiveMetric = mode === 'spell' ? 'spell' : metric === 'single' ? 'single' : 'dps';
  const baseEval = evaluateMetric({
    mode,
    metric: effectiveMetric,
    attacker,
    enemy,
    spell,
    effectState,
    empoweredBonus,
  });
  const baseValue = baseEval.value;
  const baseAttackerStats = baseEval.res.attackerStats;
  const baseEnemyStats = baseEval.res.enemyStats;
  const lockedBaseAd = baseAttackerStats.baseAd;

  // Compute smooth marginal slope for +1 AD and +1 AP (using +10 / 10 to stay linear & avoid tiny rounding noise)
  const adSlopeEval = evaluateMetric({
    mode,
    metric: effectiveMetric,
    attacker: applyStatDelta(attacker, 'ad', 10, lockedBaseAd),
    enemy,
    spell,
    effectState,
    empoweredBonus,
  });
  const apSlopeEval = evaluateMetric({
    mode,
    metric: effectiveMetric,
    attacker: applyStatDelta(attacker, 'ap', 10, lockedBaseAd),
    enemy,
    spell,
    effectState,
    empoweredBonus,
  });

  const rawGainPer1Ad = (adSlopeEval.value - baseValue) / 10;
  const rawGainPer1Ap = (apSlopeEval.value - baseValue) / 10;

  let resolvedEquivBase = equivBase;
  if (resolvedEquivBase === 'auto') {
    if (mode === 'spell') {
      resolvedEquivBase = rawGainPer1Ap >= rawGainPer1Ad && rawGainPer1Ap > 0 ? 'ap' : 'ad';
    } else {
      resolvedEquivBase = rawGainPer1Ad > 0 ? 'ad' : rawGainPer1Ap > 0 ? 'ap' : 'ad';
    }
  }
  const refSlope = resolvedEquivBase === 'ap' ? rawGainPer1Ap : rawGainPer1Ad;
  const refLabel = resolvedEquivBase === 'ap' ? 'AP' : 'AD';

  const rows = STAT_EQUIVALENCY_DEFS.map((def) => {
    const rawAmt = amounts[def.key];
    const amount = Number.isFinite(Number(rawAmt)) && Number(rawAmt) >= 0 ? Number(rawAmt) : def.defaultAmount;

    const afterEval = evaluateMetric({
      mode,
      metric: effectiveMetric,
      attacker: applyStatDelta(attacker, def.key, amount, lockedBaseAd),
      enemy,
      spell,
      effectState,
      empoweredBonus,
    });

    const gainRaw = afterEval.value - baseValue;
    const gainPct = baseValue > 0 ? (gainRaw / baseValue) * 100 : 0;
    const equivUnits = refSlope > 1e-6 && gainRaw > 0 ? gainRaw / refSlope : 0;
    const equivPer1Unit = amount > 0 && refSlope > 1e-6 && gainRaw > 0 ? equivUnits / amount : 0;
    const estGold = def.goldPerUnit ? amount * def.goldPerUnit : null;
    const gainPctPer1kGold = estGold && estGold > 0 ? (gainPct / estGold) * 1000 : null;

    let statusNote = '';
    if (def.key === 'critChance') {
      if (baseAttackerStats.totalCritChance >= 100) {
        statusNote = 'Capped at 100% Crit';
      } else if (baseAttackerStats.totalCritChance + amount > 100) {
        const effAdded = Math.max(0, 100 - baseAttackerStats.totalCritChance);
        statusNote = `Only +${effAdded}% before 100% cap`;
      } else if (mode === 'spell' && !spell?.canCrit) {
        statusNote = 'Enable "Can Crit" on spell';
      }
    } else if (def.key === 'critDamage') {
      if (baseAttackerStats.totalCritChance <= 0) {
        statusNote = 'Needs >0% Crit Chance';
      } else if (mode === 'spell' && !spell?.canCrit) {
        statusNote = 'Enable "Can Crit" on spell';
      }
    } else if (def.key === 'bonusAs') {
      if (mode === 'spell') {
        statusNote = 'Applies in Auto DPS mode';
      } else if (effectiveMetric === 'single') {
        statusNote = 'Switch to Continuous DPS';
      } else if (baseEval.res.dps?.attackSpeedCapped) {
        statusNote = 'Attack Speed capped (3.00/s)';
      }
    } else if (def.key === 'lethality' && baseEnemyStats.armorMit.effective <= 0) {
      statusNote = 'Target Armor at 0 floor';
    } else if (def.key === 'magicPenFlat' && baseEnemyStats.mrMit.effective <= 0) {
      statusNote = 'Target MR at 0 floor';
    } else if (def.key === 'ap' && baseAttackerStats.uniqueIds.has('3089') && gainRaw > 0) {
      statusNote = 'Includes Rabadon ×1.30';
    }

    return {
      ...def,
      amount,
      afterValue: afterEval.value,
      gainRaw,
      gainPct,
      equivUnits,
      equivPer1Unit,
      estGold,
      gainPctPer1kGold,
      statusNote,
    };
  });

  const maxGainPct = rows.reduce((m, r) => Math.max(m, r.gainPct), 0);
  const maxGoldEff = rows.reduce((m, r) => Math.max(m, r.gainPctPer1kGold || 0), 0);

  return {
    mode,
    metric: effectiveMetric,
    baseValue,
    equivBase: resolvedEquivBase,
    refLabel,
    rawGainPer1Ad,
    rawGainPer1Ap,
    maxGainPct,
    maxGoldEff,
    rows,
  };
}

function summarizeOffensiveStats(item) {
  const s = item.stats || {};
  const parts = [];
  if (s.ad) parts.push(`+${s.ad} AD`);
  if (s.ap) parts.push(`+${s.ap} AP`);
  if (s.critChance) parts.push(`+${s.critChance}% Crit`);
  if (s.as) parts.push(`+${s.as}% AS`);
  if (s.lethality) parts.push(`+${s.lethality} Leth`);
  if (s.armorPenPct) parts.push(`+${s.armorPenPct}% AR Pen`);
  if (s.magicPenFlat) parts.push(`+${s.magicPenFlat} MPen`);
  if (s.magicPenPct) parts.push(`+${s.magicPenPct}% MPen`);
  if (s.abilityHaste) parts.push(`+${s.abilityHaste} AH`);
  if (item.id === '3057') parts.push('Spellblade');
  if (item.id === '1043') parts.push('+15 On-Hit');
  if (item.id === '2508') parts.push('Burn');
  if (item.id === '3144') parts.push('+40 Magic');
  if (item.id === '3145') parts.push('+65 Magic');
  if (item.id === '3147') parts.push('+6% Amp');
  return parts.join(' · ') || item.passive || 'Component';
}

function collectRecipeComponents(targetItemId, includeSubComponents = false) {
  const target = ITEMS_BY_ID[targetItemId];
  if (!target || !target.from || target.from.length === 0) return [];

  const seen = new Set();
  const list = [];

  const addId = (id) => {
    if (seen.has(id)) return;
    const it = ITEMS_BY_ID[id];
    if (!it || !it.gold) return;
    seen.add(id);
    list.push(it);
  };

  for (const cid of target.from) {
    addId(cid);
  }

  // If requested OR if the item only has 1 unique direct component (e.g., Deathcap = 2x Rod), include sub-components
  if (includeSubComponents || list.length <= 1) {
    for (const cid of [...seen]) {
      const child = ITEMS_BY_ID[cid];
      if (child?.from) {
        for (const subId of child.from) addId(subId);
      }
    }
  }

  return list;
}

function isOffensiveComponent(item) {
  if (!item || !item.gold) return false;
  const s = item.stats || {};
  const hasOffStat = Boolean(
    s.ad || s.ap || s.as || s.critChance || s.lethality || s.armorPenPct || s.magicPenFlat || s.magicPenPct
  );
  if (item.tier === 'component') {
    return hasOffStat || item.id === '3057'; // Include Sheen
  }
  if (item.tier === 'boots') {
    return item.id === '3006' || item.id === '3020'; // Berserker's Greaves, Sorcerer's Shoes
  }
  return false;
}

function simulateAddingComponent({
  component,
  mode,
  metric,
  attacker,
  enemy,
  spell,
  effectState,
  empoweredBonus,
  lockedBaseAd,
}) {
  const slots = [...(attacker.items || [null, null, null, null, null, null])];
  while (slots.length < 6) slots.push(null);
  const openIdx = slots.findIndex((id) => !id);

  if (openIdx !== -1) {
    slots[openIdx] = component.id;
    const nextAttacker = {
      ...attacker,
      items: slots,
      manual: { ...(attacker.manual || {}) },
    };
    const ev = evaluateMetric({
      mode,
      metric,
      attacker: nextAttacker,
      enemy,
      spell,
      effectState,
      empoweredBonus,
    });
    return { value: ev.value, simulatedViaStats: false, targetSlot: openIdx };
  }

  // All 6 slots full: apply component raw stats onto manual stats so players can still compare!
  const s = component.stats || {};
  const m = attacker.manual || {};
  const patch = {
    ad: (Number(m.ad) || 0) + (s.ad || 0),
    ap: (Number(m.ap) || 0) + (s.ap || 0),
    bonusAs: (Number(m.bonusAs) || 0) + (s.as || 0),
    critChance: Math.min(100, (Number(m.critChance) || 0) + (s.critChance || 0)),
    lethality: (Number(m.lethality) || 0) + (s.lethality || 0),
    armorPenPct: s.armorPenPct
      ? combinePctMultiplicative(m.armorPenPct, s.armorPenPct)
      : Number(m.armorPenPct) || 0,
    magicPenFlat: (Number(m.magicPenFlat) || 0) + (s.magicPenFlat || 0),
    magicPenPct: s.magicPenPct
      ? combinePctMultiplicative(m.magicPenPct, s.magicPenPct)
      : Number(m.magicPenPct) || 0,
  };
  const nextAttacker = cloneAttackerWithManualPatch(attacker, patch, lockedBaseAd);
  const ev = evaluateMetric({
    mode,
    metric,
    attacker: nextAttacker,
    enemy,
    spell,
    effectState,
    empoweredBonus,
  });
  return { value: ev.value, simulatedViaStats: true, targetSlot: -1 };
}

/**
 * Compares build-path components of a target completed item (e.g., Infinity Edge ->
 * B.F. Sword vs Pickaxe vs Cloak of Agility) or all offensive Summoner's Rift components,
 * ranked by raw % Damage Gain or % Gain per 1,000 Gold.
 */
export function compareBuildComponents({
  mode = 'auto',
  metric = 'dps',
  attacker,
  enemy,
  spell,
  effectState = {},
  empoweredBonus,
  targetItemId = '3031', // 'all' | completed item ID (default: Infinity Edge)
  includeSubComponents = false,
  sortBy = 'goldValue', // 'goldValue' | 'damage'
}) {
  const effectiveMetric = mode === 'spell' ? 'spell' : metric === 'single' ? 'single' : 'dps';
  const baseEval = evaluateMetric({
    mode,
    metric: effectiveMetric,
    attacker,
    enemy,
    spell,
    effectState,
    empoweredBonus,
  });
  const baseValue = baseEval.value;
  const lockedBaseAd = baseEval.res.attackerStats.baseAd;

  const isAll = targetItemId === 'all';
  const targetItem = !isAll ? ITEMS_BY_ID[targetItemId] || null : null;
  const candidates = isAll
    ? ITEMS.filter(isOffensiveComponent)
    : collectRecipeComponents(targetItemId, includeSubComponents);

  const openSlotIdx = (attacker.items || []).slice(0, 6).findIndex((id) => !id);
  const isFull = openSlotIdx === -1 && (attacker.items || []).filter(Boolean).length >= 6;

  const results = candidates.map((comp) => {
    const sim = simulateAddingComponent({
      component: comp,
      mode,
      metric: effectiveMetric,
      attacker,
      enemy,
      spell,
      effectState,
      empoweredBonus,
      lockedBaseAd,
    });
    const gainRaw = sim.value - baseValue;
    const gainPct = baseValue > 0 ? (gainRaw / baseValue) * 100 : 0;
    const gainPctPer1kGold = comp.gold > 0 ? (gainPct / comp.gold) * 1000 : 0;
    const rawPer1kGold = comp.gold > 0 ? (gainRaw / comp.gold) * 1000 : 0;

    return {
      item: comp,
      summary: summarizeOffensiveStats(comp),
      afterValue: sim.value,
      gainRaw,
      gainPct,
      gainPctPer1kGold,
      rawPer1kGold,
      targetSlot: sim.targetSlot,
      simulatedViaStats: sim.simulatedViaStats,
    };
  });

  results.sort((a, b) => {
    if (sortBy === 'damage') {
      return b.gainPct - a.gainPct || b.gainPctPer1kGold - a.gainPctPer1kGold;
    }
    return b.gainPctPer1kGold - a.gainPctPer1kGold || b.gainPct - a.gainPct;
  });

  return {
    mode,
    metric: effectiveMetric,
    baseValue,
    targetItem,
    isAll,
    isFull,
    openSlotIdx,
    sortBy,
    results,
  };
}
