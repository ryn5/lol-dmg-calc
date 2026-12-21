import test from 'node:test';
import assert from 'node:assert/strict';
import { rankTankItems } from '../src/engine/tankOptimizer.js';
import { getDefaultEffectState } from '../src/engine/effects.js';

test("Against 100% Crit ADC (IE + LDR), Randuin's Omen ranks #1 in raw survivability and Plated Steelcaps leads gold value", () => {
  const attacker = {
    rangeType: 'ranged',
    level: 18,
    items: ['3031', '3032', '3036', '3046', '3006', '3072'],
    manual: { ad: 105, baseAs: 0.658, bonusAs: 40 },
  };
  const enemy = {
    items: [null, null, null, null, null, null],
    manual: { health: 2400, armor: 100, mr: 60, currentHpPct: 100 },
  };

  const raw = rankTankItems({
    mode: 'auto',
    attacker,
    enemy,
    effectState: getDefaultEffectState(),
    pool: 'tank',
    sortBy: 'survivability',
    limit: 5,
  });

  assert.equal(raw.results[0].item.id, '3143', `Expected Randuin's Omen #1 vs Crit ADC, got ${raw.results[0].item.name}`);
  assert.ok(raw.results[0].survGainPct > 70, `Expected >70% survivability gain, got ${raw.results[0].survGainPct}`);

  const value = rankTankItems({
    mode: 'auto',
    attacker,
    enemy,
    effectState: getDefaultEffectState(),
    pool: 'tank',
    sortBy: 'goldValue',
    limit: 5,
  });
  const top3ValueIds = value.results.slice(0, 3).map((r) => r.item.id);
  assert.deepEqual(
    top3ValueIds,
    ['3143', '3110', '3047'],
    `Expected Randuin's, Frozen Heart, Plated Steelcaps as top 3 gold value vs Crit ADC, got ${value.results.slice(0, 3).map((r) => r.item.name).join(', ')}`
  );

  // Once Randuin's + Frozen Heart are already equipped, Plated Steelcaps leads gold efficiency!
  const afterTopTwo = rankTankItems({
    mode: 'auto',
    attacker,
    enemy: { ...enemy, items: ['3143', '3110', null, null, null, null] },
    effectState: getDefaultEffectState(),
    pool: 'tank',
    sortBy: 'goldValue',
    limit: 5,
  });
  assert.equal(
    afterTopTwo.results[0].item.id,
    '3047',
    `Expected Plated Steelcaps #1 per gold after Randuin's + Frozen Heart, got ${afterTopTwo.results[0].item.name}`
  );
});

test('Against On-Hit BotRK + Guinsoo + Kraken shredder, Frozen Heart outranks pure HP (Warmog) by crippling AS + armor without feeding BotRK', () => {
  const attacker = {
    rangeType: 'ranged',
    level: 18,
    items: ['3153', '3124', '6672', '3302', '3091', '3006'],
    manual: { ad: 98, baseAs: 0.665, bonusAs: 45 },
  };
  const enemy = {
    items: ['3047', null, null, null, null, null],
    manual: { health: 2500, armor: 100, mr: 65, currentHpPct: 100 },
  };

  const ranked = rankTankItems({
    mode: 'auto',
    attacker,
    enemy,
    effectState: getDefaultEffectState(),
    pool: 'tank',
    sortBy: 'survivability',
    limit: 0,
  });

  const fhIdx = ranked.results.findIndex((r) => r.item.id === '3110');
  const warmogIdx = ranked.results.findIndex((r) => r.item.id === '3083');
  assert.equal(fhIdx, 0, `Expected Frozen Heart #1 vs On-Hit Shredder, got ${ranked.results[0].item.name}`);
  assert.ok(fhIdx < warmogIdx, 'Frozen Heart must outrank Warmog vs BotRK on-hit');
});

test("Against AP Burn Mage (Liandry's + Blackfire + Rabadon's + Void Staff), MR items (Force of Nature / Kaenic Rookern) dominate over armor", () => {
  const attacker = {
    rangeType: 'ranged',
    level: 18,
    items: ['6653', '2503', '3089', '3135', '4645', '3020'],
    manual: { ap: 30 },
  };
  const enemy = {
    items: [null, null, null, null, null, null],
    manual: { health: 2600, armor: 100, mr: 70, currentHpPct: 100 },
  };
  const spell = {
    baseDamage: 260,
    adScaling: 0,
    apScaling: 80,
    damageType: 'magic',
    triggerItemProcs: true,
  };

  const ranked = rankTankItems({
    mode: 'spell',
    attacker,
    enemy,
    spell,
    effectState: getDefaultEffectState(),
    pool: 'tank',
    sortBy: 'survivability',
    limit: 5,
  });

  const topTwoIds = ranked.results.slice(0, 2).map((r) => r.item.id);
  assert.ok(
    topTwoIds.includes('2504') && topTwoIds.includes('4401'),
    `Expected Kaenic Rookern & Force of Nature in top 2 vs AP Burn Mage, got ${ranked.results.slice(0, 3).map((r) => r.item.name).join(', ')}`
  );
});

test('Against pure True Damage spell, high-Health items (Warmog / Heartsteel) rank at the top', () => {
  const attacker = { rangeType: 'melee', level: 18, items: [], manual: { ad: 100 } };
  const enemy = { items: [null, null, null, null, null, null], manual: { health: 2200, armor: 100, mr: 80, currentHpPct: 100 } };
  const spell = { baseDamage: 600, adScaling: 0, apScaling: 0, damageType: 'true', triggerItemProcs: false };

  const ranked = rankTankItems({
    mode: 'spell',
    attacker,
    enemy,
    spell,
    effectState: getDefaultEffectState(),
    pool: 'tank',
    sortBy: 'survivability',
    limit: 3,
  });

  assert.equal(ranked.results[0].item.id, '3083', `Expected Warmog's Armor #1 vs True Damage, got ${ranked.results[0].item.name}`);
  assert.equal(ranked.results[1].item.id, '3084', `Expected Heartsteel #2 vs True Damage, got ${ranked.results[1].item.name}`);
});

test('When all 6 enemy slots are full, optimizer evaluates replacements for target slot', () => {
  const attacker = {
    rangeType: 'ranged',
    level: 18,
    items: ['3031', '3032', '3036', '3046'],
    manual: { ad: 100, baseAs: 0.658 },
  };
  const enemy = {
    items: ['3047', '3075', '3110', '6665', '3083', '4401'], // Slot 6 has Force of Nature vs full physical ADC!
    manual: { health: 2400, armor: 100, mr: 60, currentHpPct: 100 },
  };

  const ranked = rankTankItems({
    mode: 'auto',
    attacker,
    enemy,
    effectState: getDefaultEffectState(),
    pool: 'tank',
    sortBy: 'survivability',
    replaceSlot: 5,
    limit: 5,
  });

  assert.equal(ranked.isFull, true);
  assert.equal(ranked.targetSlot, 5);
  assert.equal(ranked.replacedItemId, '4401');
  assert.equal(ranked.results[0].item.id, '3143', `Expected Randuin's Omen to beat Force of Nature in slot 6 vs Crit ADC, got ${ranked.results[0].item.name}`);
});
