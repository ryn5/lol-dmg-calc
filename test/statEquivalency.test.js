import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateStatEquivalencies,
  compareBuildComponents,
  getDefaultStatAmounts,
} from '../src/engine/statEquivalency.js';

function approx(actual, expected, eps = 0.05, msg = '') {
  assert.ok(
    Math.abs(actual - expected) <= eps,
    `${msg ? msg + ': ' : ''}expected ${expected} ± ${eps}, got ${actual}`
  );
}

test('Pickaxe (+25 AD) vs Cloak of Agility (+15% Crit) exact marginal % gain and crossover', () => {
  // Scenario A: Low AD (100 AD, 0% Crit, 200% base Crit Dmg)
  // +25 AD -> +25.0% damage (100 -> 125)
  // +15% Crit -> +15.0% damage (1.00 -> 1.15)
  // So Pickaxe (+25 AD) beats Cloak (+15% Crit) in raw damage AND per gold (25/875 = 28.57%/1k vs 15/600 = 25.0%/1k)
  const lowAd = calculateStatEquivalencies({
    mode: 'auto',
    metric: 'dps',
    attacker: {
      rangeType: 'ranged',
      level: 18,
      items: [],
      manual: { ad: 100, baseAs: 0.658, bonusAs: 0, critChance: 0 },
    },
    enemy: {
      items: [],
      manual: { health: 2000, armor: 80, mr: 50, currentHpPct: 100 },
    },
    amounts: getDefaultStatAmounts(),
  });

  const adRowLow = lowAd.rows.find((r) => r.key === 'ad');
  const critRowLow = lowAd.rows.find((r) => r.key === 'critChance');
  approx(adRowLow.gainPct, 25.0, 0.01, 'Low AD: +25 AD = +25%');
  approx(critRowLow.gainPct, 15.0, 0.01, 'Low AD: +15% Crit = +15%');
  approx(adRowLow.equivUnits, 25.0, 0.05, 'AD row identity = 25 AD');
  approx(critRowLow.equivUnits, 15.0, 0.05, '15% Crit = 15 AD at 100 AD');
  assert.ok(adRowLow.gainPct > critRowLow.gainPct);

  // Scenario B: High AD (250 AD, 0% Crit, 200% base Crit Dmg — e.g. building IE 2nd/3rd item)
  // +25 AD -> +10.0% damage (250 -> 275)
  // +15% Crit -> +15.0% damage (1.00 -> 1.15) -> equivalent to 37.5 AD!
  // Cloak beats Pickaxe BOTH in raw % damage (+15% vs +10%) AND gold efficiency (+25%/1k vs +11.43%/1k)!
  const highAd = calculateStatEquivalencies({
    mode: 'auto',
    metric: 'dps',
    attacker: {
      rangeType: 'ranged',
      level: 18,
      items: [],
      manual: { ad: 250, baseAs: 0.658, bonusAs: 0, critChance: 0 },
    },
    enemy: {
      items: [],
      manual: { health: 2000, armor: 80, mr: 50, currentHpPct: 100 },
    },
    amounts: getDefaultStatAmounts(),
  });

  const adRowHigh = highAd.rows.find((r) => r.key === 'ad');
  const critRowHigh = highAd.rows.find((r) => r.key === 'critChance');
  approx(adRowHigh.gainPct, 10.0, 0.01, 'High AD: +25 AD = +10%');
  approx(critRowHigh.gainPct, 15.0, 0.01, 'High AD: +15% Crit = +15%');
  approx(critRowHigh.equivUnits, 37.5, 0.05, '15% Crit = 37.5 AD at 250 AD');
  assert.ok(critRowHigh.gainPct > adRowHigh.gainPct);
});

test('Adding AD in stat equivalency locks Base AD so Trinity Force Spellblade is not inflated', () => {
  // Attacker with Trinity Force (36 AD, 30% AS, 200% Base AD Spellblade) and 100 manual Base AD
  // Single AA with Spellblade ready = 136 AD + 200 Spellblade = 336 total raw physical.
  // Adding +25 Bonus AD should give +25 raw (not +25 + 50 = +75!), i.e. 25 / 336 = +7.44%
  const res = calculateStatEquivalencies({
    mode: 'auto',
    metric: 'single',
    attacker: {
      rangeType: 'melee',
      level: 18,
      items: ['3078'], // Trinity Force
      manual: { ad: 100, baseAs: 0.658, bonusAs: 0, critChance: 0, baseAdOverride: '' },
    },
    enemy: {
      items: [],
      manual: { health: 2000, armor: 0, mr: 0, currentHpPct: 100 },
    },
    effectState: { spellbladeReady: true },
    amounts: { ad: 25 },
  });

  const adRow = res.rows.find((r) => r.key === 'ad');
  approx(adRow.gainRaw, 25.0, 0.05, 'Trinity Force +25 Bonus AD adds exactly 25 raw damage');
  approx(adRow.gainPct, (25 / 336) * 100, 0.05, 'Trinity Force +25 AD % gain');
});

test('100% Crit cap and 3.00 AS cap report accurate marginal gains and status notes', () => {
  const res = calculateStatEquivalencies({
    mode: 'auto',
    metric: 'dps',
    attacker: {
      rangeType: 'ranged',
      level: 18,
      items: ['3031'], // IE: 25% crit
      manual: { ad: 150, baseAs: 1.0, bonusAs: 250, critChance: 75 }, // 100% crit, 3.5 raw -> 3.00 capped AS
    },
    enemy: {
      items: [],
      manual: { health: 2000, armor: 80, mr: 50, currentHpPct: 100 },
    },
    amounts: { critChance: 15, bonusAs: 15 },
  });

  const critRow = res.rows.find((r) => r.key === 'critChance');
  const asRow = res.rows.find((r) => r.key === 'bonusAs');
  approx(critRow.gainPct, 0, 0.001, 'Capped crit yields 0% gain');
  assert.match(critRow.statusNote, /100%/);
  approx(asRow.gainPct, 0, 0.001, 'Capped AS yields 0% gain');
  assert.match(asRow.statusNote, /3\.00/);
});

test('Spell mode auto-selects AP equivalency and reflects Rabadon Deathcap ×1.30 AP amplification', () => {
  const res = calculateStatEquivalencies({
    mode: 'spell',
    attacker: {
      rangeType: 'ranged',
      level: 18,
      items: ['3089'], // Rabadon's Deathcap (+130 AP, ×1.30 total AP = 169 AP)
      manual: { ad: 80, ap: 0 },
    },
    enemy: {
      items: [],
      manual: { health: 2200, armor: 80, mr: 100, currentHpPct: 100 },
    },
    spell: {
      baseDamage: 200,
      adScaling: 0,
      apScaling: 100,
      damageType: 'magic',
      triggerItemProcs: false,
      appliesOnHit: false,
      canCrit: false,
    },
    amounts: { ap: 45, magicPenFlat: 12, magicPenPct: 13 },
  });

  assert.equal(res.equivBase, 'ap');
  const apRow = res.rows.find((r) => r.key === 'ap');
  const flatMpenRow = res.rows.find((r) => r.key === 'magicPenFlat');
  const pctMpenRow = res.rows.find((r) => r.key === 'magicPenPct');

  // Base spell raw = 200 + 169 = 369 -> against 100 MR (0.5x) = 184.5
  // +45 AP with Rabadon = +58.5 AP -> raw 427.5 -> post 213.75 -> +15.854%
  approx(apRow.gainPct, (58.5 / 369) * 100, 0.05, 'Rabadon amplifies +45 AP to +58.5 AP');
  assert.match(apRow.statusNote, /Rabadon/);
  approx(apRow.equivUnits, 45.0, 0.1, 'AP row identity = 45 AP');

  // +12 Flat MPen on 100 MR: 100/188 vs 100/200 -> 200/188 - 1 = +6.383%
  approx(flatMpenRow.gainPct, (200 / 188 - 1) * 100, 0.05, '+12 Flat MPen on 100 MR');
  // +13% MPen on 100 MR -> 87 MR: 200/187 - 1 = +6.952%
  approx(pctMpenRow.gainPct, (200 / 187 - 1) * 100, 0.05, '+13% MPen on 100 MR');
});

test('Component Buy Order compares Infinity Edge recipe (B.F. Sword, Pickaxe, Cloak of Agility) accurately', () => {
  // With 220 AD and 0% crit, building Infinity Edge:
  // B.F. Sword (40 AD, 1300g): +18.18% -> +13.99% / 1k g
  // Pickaxe (25 AD, 875g): +11.36% -> +12.99% / 1k g
  // Cloak of Agility (15% Crit, 600g): +15.00% -> +25.00% / 1k g (Best per gold AND beats Pickaxe raw!)
  const byGold = compareBuildComponents({
    mode: 'auto',
    metric: 'dps',
    attacker: {
      rangeType: 'ranged',
      level: 18,
      items: ['3072', null, null, null, null, null], // Bloodthirster (+80 AD)
      manual: { ad: 140, baseAs: 0.658, bonusAs: 0, critChance: 0 },
    },
    enemy: {
      items: [],
      manual: { health: 2200, armor: 80, mr: 50, currentHpPct: 100 },
    },
    targetItemId: '3031', // Infinity Edge
    sortBy: 'goldValue',
  });

  assert.equal(byGold.results.length, 3);
  assert.equal(byGold.results[0].item.id, '1018', 'Cloak of Agility #1 per 1k gold at 220 AD');
  const bf = byGold.results.find((r) => r.item.id === '1038');
  const pickaxe = byGold.results.find((r) => r.item.id === '1037');
  const cloak = byGold.results.find((r) => r.item.id === '1018');
  assert.ok(bf && pickaxe && cloak);
  assert.ok(cloak.gainPct > pickaxe.gainPct, 'At 220 AD, Cloak (+15%) beats Pickaxe (+11.4%) raw too');
  assert.ok(bf.gainPct > cloak.gainPct, 'B.F. Sword (+18.2%) has highest raw damage gain');

  const byDamage = compareBuildComponents({
    mode: 'auto',
    metric: 'dps',
    attacker: {
      rangeType: 'ranged',
      level: 18,
      items: ['3072', null, null, null, null, null],
      manual: { ad: 140, baseAs: 0.658, bonusAs: 0, critChance: 0 },
    },
    enemy: {
      items: [],
      manual: { health: 2200, armor: 80, mr: 50, currentHpPct: 100 },
    },
    targetItemId: '3031',
    sortBy: 'damage',
  });
  assert.equal(byDamage.results[0].item.id, '1038', 'B.F. Sword #1 by raw damage gain');
  assert.equal(byDamage.results[1].item.id, '1018', 'Cloak #2 by raw damage gain ahead of Pickaxe');
  assert.equal(byDamage.results[2].item.id, '1037', 'Pickaxe #3 by raw damage gain at 220 AD');
});
