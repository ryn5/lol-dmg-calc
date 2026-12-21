import test from 'node:test';
import assert from 'node:assert/strict';
import { ITEMS, ITEMS_BY_ID } from '../src/data/items.js';
import {
  computeEffectiveResist,
  computeAttackerStats,
  computeEnemyStats,
  calculateAutoAttack,
  calculateSpell,
} from '../src/engine/calculator.js';

function approx(actual, expected, eps = 0.05, msg = '') {
  assert.ok(
    Math.abs(actual - expected) <= eps,
    `${msg ? msg + ': ' : ''}expected ${expected} ± ${eps}, got ${actual}`
  );
}

test('Dataset includes all current Summoner\'s Rift items including Season 2026 additions', () => {
  assert.ok(ITEMS.length >= 190, `Expected >=190 SR items, got ${ITEMS.length}`);
  for (const requiredId of ['3031', '3089', '6653', '3153', '6672', '3143', '3110', '3047', '2510', '2523', '2512', '2522', '3095']) {
    assert.ok(ITEMS_BY_ID[requiredId], `Missing item ID ${requiredId}`);
  }
});

test('Penetration order: flat shred -> % shred -> % pen -> flat pen (Lethality)', () => {
  // 200 Armor, Black Cleaver 30% shred -> 140, LDR 35% pen -> 91, Lethality 18 -> 73
  const res = computeEffectiveResist({
    totalResist: 200,
    flatReduction: 0,
    pctReduction: 0.3,
    pctPen: 0.35,
    flatPen: 18,
  });
  approx(res.effective, 73, 0.01);
  approx(res.multiplier, 100 / 173, 0.0001);

  // Flat reduction CAN drive MR below 0 (e.g. Malignance -10 MR on 5 MR dummy -> -5 MR)
  const neg = computeEffectiveResist({
    totalResist: 5,
    flatReduction: 10,
    pctReduction: 0,
    pctPen: 0.4,
    flatPen: 15,
  });
  approx(neg.effective, -5, 0.01);
  approx(neg.multiplier, 2 - 100 / 105, 0.0001);

  // Flat pen CANNOT drive armor below 0
  const floorZero = computeEffectiveResist({
    totalResist: 20,
    flatReduction: 0,
    pctReduction: 0,
    pctPen: 0,
    flatPen: 50,
  });
  approx(floorZero.effective, 0, 0.001);
  approx(floorZero.multiplier, 1.0, 0.0001);
});

test('Infinity Edge grants +30% Crit Damage (200% base -> 230%) and adds 75 AD + 25% Crit', () => {
  const res = calculateAutoAttack({
    attacker: {
      items: ['3031'],
      rangeType: 'ranged',
      level: 18,
      manual: { ad: 80, baseAs: 0.658, bonusAs: 0, critChance: 75, critDamage: 0 },
    },
    enemy: {
      items: [],
      manual: { health: 2000, armor: 100, mr: 50, currentHpPct: 100 },
    },
  });

  // Total AD = 80 manual + 75 IE = 155
  approx(res.attackerStats.totalAd, 155, 0.01, 'Total AD');
  approx(res.attackerStats.totalCritChance, 100, 0.01, 'Crit Chance');
  approx(res.attackerStats.critMultiplier, 2.3, 0.001, 'Crit Multiplier');

  // Against 100 Armor (50% mitigation): non-crit = 155 * 0.5 = 77.5; crit = 155 * 2.3 * 0.5 = 178.25
  approx(res.nonCrit.total, 77.5, 0.01, 'Non-crit hit');
  approx(res.crit.total, 178.25, 0.01, 'Crit hit');
  approx(res.expected.total, 178.25, 0.01, 'Expected hit at 100% crit');
  approx(res.dps.total, 178.25 * 0.658, 0.05, 'Continuous DPS');
});

test("Rabadon's Deathcap multiplies total AP (items + manual) by 1.30", () => {
  // Manual 100 AP + Rabadon's 130 AP = 230 -> × 1.30 = 299 AP
  const stats = computeAttackerStats({
    items: ['3089'],
    manual: { ap: 100 },
  });
  approx(stats.totalAp, 299, 0.01, 'Rabadon total AP');
  approx(stats.rabadonBonusAp, 69, 0.01, 'Rabadon bonus AP');
});

test("Liandry's Torment deals 2% max HP magic/sec for 3s (6% max HP total) + Suffering amp", () => {
  const res = calculateSpell({
    attacker: {
      items: ['6653'], // 60 AP, 300 HP, Torment 6% max HP magic over 3s, Suffering +6% at 3s
      manual: { ap: 100 },
    },
    enemy: {
      items: [],
      manual: { health: 3000, armor: 100, mr: 100, currentHpPct: 100 },
    },
    spell: {
      baseDamage: 200,
      adScaling: 0,
      apScaling: 50,
      damageType: 'magic',
      triggerItemProcs: true,
    },
    effectState: { liandrySeconds: 3 },
  });

  // Total AP = 160 -> Spell base = 200 + 80 = 280. With Suffering +6% = 296.8. Against 100 MR (0.5x) = 148.4
  approx(res.immediate.total, 148.4, 0.05, 'Immediate spell hit with Suffering');

  // Liandry burn: 2% * 3000 * 3 = 180 pre-mit -> with Suffering +6% = 190.8 -> against 100 MR = 95.4
  approx(res.burnAndDelayed.total, 95.4, 0.05, 'Liandry 3s burn post-mit');
  approx(res.combined.total, 243.8, 0.1, 'Combined spell + Liandry burn');
});

test('Manual % damage amp multiplies both physical and magic damage', () => {
  const phys = calculateSpell({
    attacker: { items: [], manual: { ad: 100, damageAmpPct: 10 } },
    enemy: { items: [], manual: { health: 2000, armor: 0, mr: 0 } },
    spell: { baseDamage: 100, adScaling: 100, apScaling: 0, damageType: 'physical' },
  });
  approx(phys.combined.total, 220, 0.01, 'Physical +10% amp');

  const magic = calculateSpell({
    attacker: { items: [], manual: { ap: 100, damageAmpPct: 10 } },
    enemy: { items: [], manual: { health: 2000, armor: 0, mr: 0 } },
    spell: { baseDamage: 100, adScaling: 0, apScaling: 100, damageType: 'magic' },
  });
  approx(magic.combined.total, 220, 0.01, 'Magic +10% amp');
});

test("Enemy Tank Items: Randuin's -30% crit, Plated Steelcaps -10% AA, Frozen Heart -20% AS, Jak'Sho +30% bonus resists", () => {
  const res = calculateAutoAttack({
    attacker: {
      items: ['3031'], // 75 AD, 25% crit, +30% crit dmg (230%)
      rangeType: 'ranged',
      manual: { ad: 125, baseAs: 1.0, bonusAs: 100, critChance: 75 },
    },
    enemy: {
      items: ['3143', '3047', '3110', '6665'],
      // Randuin's (75 AR, 350 HP), Steelcaps (25 AR), Frozen Heart (75 AR), Jak'Sho (45 AR, 45 MR, 350 HP)
      // Bonus AR = 220 -> Jak'Sho +30% = 286 bonus AR! Total AR = 100 manual + 286 = 386
      manual: { health: 2000, armor: 100, mr: 50, currentHpPct: 100 },
    },
    effectState: { enemyJakshoStacked: true, enemyFrozenHeartAura: true },
  });

  approx(res.enemyStats.totalArmor, 386, 0.05, "Enemy Armor with Jak'Sho");
  // Raw AS = 1.0 * (1 + 100%) = 2.0 -> Frozen Heart -20% = 1.60 AS
  approx(res.dps.effectiveAttackSpeed, 1.6, 0.001, 'Frozen Heart crippled AS');

  // Crit hit: 200 AD * 2.30 * 0.70 (Randuin) = 322 pre-mit -> * (100/486) * 0.90 (Steelcaps)
  const expectedCrit = 200 * 2.3 * 0.7 * (100 / 486) * 0.9;
  approx(res.crit.total, expectedCrit, 0.05, "Crit reduced by Randuin's & Steelcaps");
});

test('On-Hit DPS: Blade of the Ruined King + Guinsoo Phantom Hit + Kraken Slayer kill simulation', () => {
  const res = calculateAutoAttack({
    attacker: {
      items: ['3153', '3124', '6672'], // BotRK, Guinsoo, Kraken
      rangeType: 'ranged',
      level: 18,
      manual: { ad: 100, baseAs: 0.658, bonusAs: 0 },
    },
    enemy: {
      items: [],
      manual: { health: 4000, armor: 100, mr: 50, currentHpPct: 100 },
    },
    effectState: { guinsooStacks: 4, krakenProcSingle: true },
  });

  assert.equal(res.dps.phantomHitActive, true);
  assert.ok(res.dps.total > 350, `Expected high on-hit DPS, got ${res.dps.total}`);
  assert.equal(res.killSimulation.killed, true);
  assert.ok(res.killSimulation.autosToKill > 0 && res.killSimulation.autosToKill < 25);
  assert.ok(res.killSimulation.timeToKill > 0);
});

test("Shadowflame crits magic damage below 40% HP and Lord Dominik's Giant Slayer scales on enemy bonus HP", () => {
  const highHp = calculateSpell({
    attacker: { items: ['4645'], manual: { ap: 100 } },
    enemy: { items: [], manual: { health: 2000, armor: 50, mr: 50, currentHpPct: 80 } },
    spell: { baseDamage: 200, adScaling: 0, apScaling: 100, damageType: 'magic' },
  });
  const lowHp = calculateSpell({
    attacker: { items: ['4645'], manual: { ap: 100 } },
    enemy: { items: [], manual: { health: 2000, armor: 50, mr: 50, currentHpPct: 35 } },
    spell: { baseDamage: 200, adScaling: 0, apScaling: 100, damageType: 'magic' },
  });
  approx(lowHp.combined.total / highHp.combined.total, 1.2, 0.001, 'Shadowflame 1.2x below 40% HP');

  // LDR Giant Slayer against Warmog's (1000 HP + 12% = 1120 bonus HP) + Heartsteel (900 HP) > 1500 bonus HP -> full +15%
  const ldr = calculateAutoAttack({
    attacker: { items: ['3036'], manual: { ad: 100, critChance: 0 } },
    enemy: { items: ['3083', '3084'], manual: { health: 2000, armor: 0, mr: 0 } },
  });
  // Total AD = 135, 0 armor, Giant Slayer max +15% -> 135 * 1.15 = 155.25
  approx(ldr.nonCrit.total, 155.25, 0.05, 'LDR Giant Slayer max +15%');
});

test('Dusk and Dawn Spellblade triggers Nashor\'s Tooth on-hit twice', () => {
  const res = calculateAutoAttack({
    attacker: {
      items: ['2510', '3115'], // Dusk & Dawn (60 AP) + Nashor's Tooth (80 AP) = 140 AP
      manual: { ad: 100, ap: 0 },
    },
    enemy: { items: [], manual: { health: 2000, armor: 0, mr: 0 } },
    effectState: { spellbladeReady: true },
  });
  // Base AA = 100 physical
  // Dusk Spellblade = 75% * 100 + 10% * 140 = 89 magic
  // Nashor's on-hit = 15 + 15% * 140 = 36 magic (triggered TWICE = 72 magic!)
  approx(res.nonCrit.physical, 100, 0.05, 'Physical base AA');
  approx(res.nonCrit.magic, 89 + 72, 0.1, 'Dusk Spellblade + 2x Nashor on-hit');
});

test("Mage combo: Blackfire Torch + Luden's Echo + Malignance (-10 MR shred) + Rabadon's", () => {
  const res = calculateSpell({
    attacker: {
      items: ['2503', '6655', '3118', '3089'],
      manual: { ap: 0 },
    },
    enemy: { items: [], manual: { health: 2200, armor: 80, mr: 60 } },
    spell: { baseDamage: 300, adScaling: 0, apScaling: 80, damageType: 'magic' },
    effectState: { blackfireTargets: 1, ludenTargets: 1, malignanceActive: true },
  });
  // Malignance reduces enemy 60 MR by 10 -> 50 MR
  approx(res.enemyStats.mrMit.effective, 50, 0.01, 'Malignance -10 MR shred');
  assert.ok(res.immediate.lines.some((l) => l.name.includes("Luden's Echo")));
  assert.ok(res.burnAndDelayed.lines.some((l) => l.name.includes('Blackfire Torch')));
  assert.ok(res.burnAndDelayed.lines.some((l) => l.name.includes('Malignance')));
  assert.ok(res.combined.total > 800, `Expected big mage combo damage, got ${res.combined.total}`);
});

test('The Collector executes enemies left below 5% max HP', () => {
  // Enemy 2000 HP, 10% current HP = 200 HP; attacker deals 150 dmg -> leaves 50 HP (< 100 HP = 5%) -> EXECUTES!
  const res = calculateAutoAttack({
    attacker: { items: ['6676'], manual: { ad: 100, critChance: 0 } },
    enemy: { items: [], manual: { health: 2000, armor: 0, mr: 0, currentHpPct: 10 } },
  });
  assert.equal(res.nonCrit.collectorExecuted, true);
  approx(res.nonCrit.collectorBonusDamage, 50, 0.05);
});

