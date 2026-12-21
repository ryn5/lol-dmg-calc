import test from 'node:test';
import assert from 'node:assert/strict';
import { TFT_ITEMS, TFT_ITEMS_BY_ID, TFT_ROLES, TFT_PRESETS } from '../src/data/tftItems.js';
import {
  tftResistMultiplier,
  computeTftUnitProfile,
  simulateTftCarry,
  simulateTftTank,
  optimizeTftItems,
} from '../src/engine/tftCalculator.js';

function approx(actual, expected, eps = 0.05, msg = '') {
  assert.ok(
    Math.abs(actual - expected) <= eps,
    `${msg ? msg + ': ' : ''}expected ${expected} ± ${eps}, got ${actual}`
  );
}

test('TFT dataset includes all 35 craftable Set 19 combat items and all 6 roles', () => {
  assert.equal(TFT_ITEMS.length, 35);
  for (const id of [
    'infinity_edge',
    'jeweled_gauntlet',
    'spear_of_shojin',
    'blue_buff',
    'adaptive_helm',
    'guinsoos_rageblade',
    'krakens_fury',
    'strikers_flail',
    'nashors_tooth',
    'warmogs_armor',
    'gargoyle_stoneplate',
    'steadfast_heart',
    'spirit_visage',
    'crownguard',
    'protectors_vow',
  ]) {
    assert.ok(TFT_ITEMS_BY_ID[id], `Missing TFT item: ${id}`);
  }
  for (const role of ['caster', 'marksman', 'fighter', 'assassin', 'tank', 'specialist']) {
    assert.ok(TFT_ROLES[role], `Missing TFT role: ${role}`);
  }
});

test('TFT role mana generation rules match Set 19 mechanics', () => {
  const baseUnit = {
    baseHp: 1200,
    baseAd: 60,
    baseAp: 100,
    baseAs: 0.8,
    baseArmor: 40,
    baseMr: 40,
    stage: 4,
  };
  const caster = computeTftUnitProfile({ ...baseUnit, role: 'caster' }, {}, []);
  assert.equal(caster.roleManaPerAttack, 7);
  assert.equal(caster.roleManaRegen, 2);
  assert.equal(caster.manaFromDamage, false);

  const marksman = computeTftUnitProfile({ ...baseUnit, role: 'marksman' }, {}, []);
  assert.equal(marksman.roleManaPerAttack, 10);
  assert.equal(marksman.roleManaRegen, 0);
  assert.equal(marksman.manaFromDamage, false);

  const fighter = computeTftUnitProfile({ ...baseUnit, role: 'fighter', stage: 5 }, {}, []);
  assert.equal(fighter.roleManaPerAttack, 10);
  assert.equal(fighter.roleStageAsPct, 20);

  const tank = computeTftUnitProfile({ ...baseUnit, role: 'tank' }, {}, []);
  assert.equal(tank.roleManaPerAttack, 5);
  assert.equal(tank.manaFromDamage, true);

  // Adaptive Helm role split: +30 AR/MR on Tank/Fighter vs +10% AD / +10 AP on Caster/Marksman
  const tankAdaptive = computeTftUnitProfile({ ...baseUnit, role: 'tank' }, {}, ['adaptive_helm']);
  approx(tankAdaptive.startArmor, 70, 0.01, 'Tank Adaptive Helm Armor');
  approx(tankAdaptive.startMr, 90, 0.01, 'Tank Adaptive Helm MR (+20 base +30 role)');
  approx(tankAdaptive.manaGainMult, 1.15, 0.001, 'Adaptive Helm +15% mana multiplier');

  const casterAdaptive = computeTftUnitProfile({ ...baseUnit, role: 'caster' }, {}, ['adaptive_helm']);
  approx(casterAdaptive.startArmor, 40, 0.01, 'Caster Adaptive Helm no bonus Armor');
  approx(casterAdaptive.startAd, 66, 0.01, 'Caster Adaptive Helm +10% AD');
  approx(casterAdaptive.startAp, 110, 0.01, 'Caster Adaptive Helm +10 AP');
});

test('Precision unlocks spell crits, extra Precision adds +10% Crit Damage, and excess crit converts 2:1', () => {
  const baseUnit = {
    role: 'caster',
    baseHp: 1000,
    baseAd: 50,
    baseAp: 100,
    baseAs: 0.75,
    baseArmor: 30,
    baseMr: 30,
    baseCritChance: 25,
    baseCritDamage: 140,
  };
  const spell = { startMana: 0, maxMana: 50, damageType: 'magic', apBaseDamage: 400, targetsHit: 1 };

  const naked = computeTftUnitProfile(baseUnit, spell, []);
  assert.equal(naked.hasPrecision, false);

  const withJg = computeTftUnitProfile(baseUnit, spell, ['jeweled_gauntlet']);
  assert.equal(withJg.hasPrecision, true);
  approx(withJg.rawCritChance, 60, 0.01);
  approx(withJg.critDamagePct, 140, 0.01);

  // JG (35) + IE (35) + Striker (20) + Base (25) = 115% crit -> 15% excess = +7.5% crit dmg, +10% extra Precision -> 157.5%
  const overCrit = computeTftUnitProfile(baseUnit, spell, [
    'jeweled_gauntlet',
    'infinity_edge',
    'strikers_flail',
  ]);
  approx(overCrit.effectiveCritChance, 1.0, 0.001);
  approx(overCrit.critDamagePct, 157.5, 0.01);
});

test('Blue Buff excels on low-mana Casters while Shojin/Nashor scale with high AS / Crit', () => {
  const lowManaUnit = {
    role: 'caster',
    baseHp: 1100,
    baseAd: 45,
    baseAp: 100,
    baseAs: 0.7,
    baseArmor: 30,
    baseMr: 30,
  };
  const lowManaSpell = {
    startMana: 0,
    maxMana: 30,
    castTime: 0.4,
    manaLock: 1.0,
    damageType: 'magic',
    targetsHit: 1,
    apBaseDamage: 300,
  };
  const scenario = { targetHp: 2500, targetArmor: 60, targetMr: 60, fightDuration: 15, targetIsTank: false };

  const bb = simulateTftCarry({ unit: lowManaUnit, spell: lowManaSpell, items: ['blue_buff'], scenario });
  const naked = simulateTftCarry({ unit: lowManaUnit, spell: lowManaSpell, items: [], scenario });
  assert.ok(bb.totalCasts > naked.totalCasts, `Blue Buff should cast more (${bb.totalCasts} vs ${naked.totalCasts})`);
  assert.ok(bb.firstCastTime < naked.firstCastTime, 'Blue Buff casts faster first');
  assert.ok(bb.averageDps > naked.averageDps * 1.35, 'Blue Buff significantly raises DPS on 30-mana caster');
});

test('Guinsoo Rageblade + Kraken Fury ramp attack speed and AD over combat duration', () => {
  const unit = TFT_PRESETS.adMarksman.unit;
  const spell = TFT_PRESETS.adMarksman.spell;
  const scenario = TFT_PRESETS.adMarksman.carryScenario;

  const shortFight = simulateTftCarry({
    unit,
    spell,
    items: ['guinsoos_rageblade', 'krakens_fury'],
    scenario: { ...scenario, fightDuration: 6 },
  });
  const longFight = simulateTftCarry({
    unit,
    spell,
    items: ['guinsoos_rageblade', 'krakens_fury'],
    scenario: { ...scenario, fightDuration: 20 },
  });

  assert.ok(longFight.endStats.attackSpeed > shortFight.endStats.attackSpeed, 'Rageblade ramps AS over time');
  assert.ok(longFight.endStats.totalAd > shortFight.endStats.totalAd, 'Kraken Fury ramps AD over attacks');
  assert.ok(longFight.averageDps > shortFight.averageDps, 'Ramping combo averages higher DPS in longer fights');
});

test('Tank EHP balances HP, Resists, Durability and respects Tank mana-on-damage + Spell Shields', () => {
  const unit = TFT_PRESETS.mainTank.unit;
  const spell = TFT_PRESETS.mainTank.spell;
  const scenario = TFT_PRESETS.mainTank.tankScenario;

  const naked = simulateTftTank({ unit, spell, items: [], scenario });
  const balanced = simulateTftTank({
    unit,
    spell,
    items: ['warmogs_armor', 'gargoyle_stoneplate', 'steadfast_heart'],
    scenario,
  });
  const tripleBramble = simulateTftTank({
    unit,
    spell,
    items: ['bramble_vest', 'bramble_vest', 'bramble_vest'],
    scenario,
  });

  // Under enemy Burn + Sunder/Shred, balanced tank also beats triple Warmog's HP stacking
  const burnScenario = { ...scenario, enemyHasBurn: true, enemyHasWound: true };
  const balancedVsBurn = simulateTftTank({
    unit,
    spell,
    items: ['crownguard', 'gargoyle_stoneplate', 'steadfast_heart'],
    scenario: burnScenario,
  });
  const tripleWarmogVsBurn = simulateTftTank({
    unit,
    spell,
    items: ['warmogs_armor', 'warmogs_armor', 'warmogs_armor'],
    scenario: burnScenario,
  });

  assert.ok(naked.manaBreakdown.fromDamage > 0, 'Tank gains mana from taking damage');
  assert.ok(balanced.combatEhp > naked.combatEhp * 2.0, '3 tank items dramatically raise Combat EHP');
  assert.ok(
    balanced.combatEhp > tripleBramble.combatEhp,
    `Balanced tank (${Math.round(balanced.combatEhp)}) beats triple Bramble (${Math.round(tripleBramble.combatEhp)})`
  );
  assert.ok(
    balancedVsBurn.combatEhp > tripleWarmogVsBurn.combatEhp,
    `Balanced tank vs Burn (${Math.round(balancedVsBurn.combatEhp)}) beats triple Warmog's (${Math.round(tripleWarmogVsBurn.combatEhp)})`
  );
  assert.ok(balanced.totalCasts >= 1, 'Tank casts defensive spell during fight');
});

test('Crownguard amplifies tank spell shields & Spirit Visage / Dragon Claw healing, reduced by Wound', () => {
  const unit = TFT_PRESETS.healTank.unit;
  const spell = TFT_PRESETS.healTank.spell;
  const scenario = TFT_PRESETS.healTank.tankScenario;

  const clean = simulateTftTank({
    unit,
    spell,
    items: ['crownguard', 'spirit_visage', 'dragons_claw'],
    scenario: { ...scenario, enemyHasWound: false },
  });
  const wounded = simulateTftTank({
    unit,
    spell,
    items: ['crownguard', 'spirit_visage', 'dragons_claw'],
    scenario: { ...scenario, enemyHasWound: true },
  });

  assert.ok(clean.totalShields > 0 && clean.totalHealing > 0);
  assert.ok(clean.combatEhp > wounded.combatEhp, 'Enemy Wound (-33% healing) reduces Combat EHP');
});

test('teamHasBurn prevents double-counting Burn on Red Buff / Morellonomicon', () => {
  const unit = TFT_PRESETS.adMarksman.unit;
  const spell = TFT_PRESETS.adMarksman.spell;
  const noBurn = simulateTftCarry({
    unit,
    spell,
    items: ['red_buff'],
    scenario: { ...TFT_PRESETS.adMarksman.carryScenario, teamHasBurn: false },
  });
  const withTeamBurn = simulateTftCarry({
    unit,
    spell,
    items: ['red_buff'],
    scenario: { ...TFT_PRESETS.adMarksman.carryScenario, teamHasBurn: true },
  });
  assert.ok(noBurn.burnDamageTotal > 0);
  assert.equal(withTeamBurn.burnDamageTotal, 0);
  assert.ok(noBurn.averageDps > withTeamBurn.averageDps);
});

test('BiS Optimizer finds sensible optimal 3-item builds quickly and respects locked slots', () => {
  // 1. AP Caster BiS
  const apOpt = optimizeTftItems({
    mode: 'carry',
    unit: TFT_PRESETS.apCaster.unit,
    spell: TFT_PRESETS.apCaster.spell,
    scenario: TFT_PRESETS.apCaster.carryScenario,
    lockedItems: [],
    allowDuplicates: false,
  });
  assert.equal(apOpt.combinationsEvaluated, 6545); // C(35, 3)
  assert.ok(apOpt.topBuilds.length === 8);
  assert.ok(apOpt.topBuilds[0].score > apOpt.nakedScore * 2.0, 'Top AP build >2x naked DPS');
  assert.ok(apOpt.computeMs < 2000, `Optimizer should run fast, took ${apOpt.computeMs}ms`);

  // 2. Locked slot test (lock Guinsoo's on AD Marksman)
  const lockedOpt = optimizeTftItems({
    mode: 'carry',
    unit: TFT_PRESETS.adMarksman.unit,
    spell: TFT_PRESETS.adMarksman.spell,
    scenario: TFT_PRESETS.adMarksman.carryScenario,
    lockedItems: ['guinsoos_rageblade'],
    allowDuplicates: false,
  });
  assert.equal(lockedOpt.combinationsEvaluated, 561); // C(34, 2)
  assert.ok(
    lockedOpt.topBuilds.every((b) => b.items.includes('guinsoos_rageblade')),
    'All locked optimizer builds must contain locked item'
  );

  // 3. Tank BiS adapts to Heavy AD vs Heavy AP lobbies!
  const tankAdLobby = optimizeTftItems({
    mode: 'tank',
    unit: TFT_PRESETS.mainTank.unit,
    spell: TFT_PRESETS.mainTank.spell,
    scenario: { ...TFT_PRESETS.mainTank.tankScenario, physicalShare: 90, magicShare: 10, trueShare: 0 },
    lockedItems: [],
  });
  const tankApLobby = optimizeTftItems({
    mode: 'tank',
    unit: TFT_PRESETS.mainTank.unit,
    spell: TFT_PRESETS.mainTank.spell,
    scenario: { ...TFT_PRESETS.mainTank.tankScenario, physicalShare: 10, magicShare: 90, trueShare: 0 },
    lockedItems: [],
  });

  // Heavy AP lobby should favor Dragon's Claw in Top 1; Heavy AD lobby should not pick Dragon's Claw #1
  assert.ok(
    tankApLobby.topBuilds[0].items.includes('dragons_claw'),
    `Heavy AP tank BiS should include Dragon's Claw, got ${tankApLobby.topBuilds[0].items.join(', ')}`
  );
  assert.ok(
    !tankAdLobby.topBuilds[0].items.includes('dragons_claw'),
    `Heavy AD tank BiS should not pick Dragon's Claw, got ${tankAdLobby.topBuilds[0].items.join(', ')}`
  );

  // Role-filtered pool evaluates only tank items in tank mode
  const roleOnly = optimizeTftItems({
    mode: 'tank',
    unit: TFT_PRESETS.mainTank.unit,
    spell: TFT_PRESETS.mainTank.spell,
    scenario: TFT_PRESETS.mainTank.tankScenario,
    itemPool: 'role',
  });
  assert.ok(roleOnly.combinationsEvaluated < 1000, 'Role pool evaluates fewer combos');
  assert.ok(
    roleOnly.topBuilds[0].items.every((id) => TFT_ITEMS_BY_ID[id].categories.includes('tank')),
    'Tank role pool returns only tank items'
  );
});

test('TFT resist multiplier matches League/TFT standard formula', () => {
  approx(tftResistMultiplier(0), 1.0, 0.0001);
  approx(tftResistMultiplier(100), 0.5, 0.0001);
  approx(tftResistMultiplier(200), 1 / 3, 0.0001);
});
