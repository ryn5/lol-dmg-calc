/**
 * Structured definitions for all interactive / conditional item passives & actives
 * in League of Legends Patch 26.24 (Summoner's Rift).
 *
 * Each entry defines the UI control shown ONLY when that item is equipped,
 * along with its default active value so calculations work immediately out of the box.
 */

export const ATTACKER_EFFECT_CONTROLS = {
  // Stat-scaling & stacking passives
  '1082': [
    { key: 'darkSealStacks', label: 'Glory Stacks', type: 'range', min: 0, max: 10, step: 1, default: 6, unit: ' stacks (+4 AP each)' },
  ],
  '3041': [
    { key: 'mejaisStacks', label: 'Glory Stacks', type: 'range', min: 0, max: 25, step: 1, default: 15, unit: ' stacks (+5 AP each)' },
  ],
  '6657': [
    { key: 'roaStacks', label: 'Timeless Stacks', type: 'range', min: 0, max: 10, step: 1, default: 10, unit: ' min (+10 HP/+30 MP/+3 AP)' },
  ],
  '3070': [
    { key: 'tearStacks', label: 'Manaflow Bonus Mana', type: 'range', min: 0, max: 360, step: 30, default: 360, unit: ' mana' },
  ],
  '3003': [
    { key: 'tearStacks', label: 'Manaflow Bonus Mana', type: 'range', min: 0, max: 360, step: 30, default: 360, unit: ' mana' },
  ],
  '3004': [
    { key: 'tearStacks', label: 'Manaflow Bonus Mana', type: 'range', min: 0, max: 360, step: 30, default: 360, unit: ' mana' },
  ],
  '3119': [
    { key: 'tearStacks', label: 'Manaflow Bonus Mana', type: 'range', min: 0, max: 360, step: 30, default: 360, unit: ' mana' },
  ],
  '6697': [
    { key: 'hubrisActive', label: 'Eminence Active (Takedown)', type: 'toggle', default: true },
    { key: 'hubrisStacks', label: 'Eminence Stacks', type: 'range', min: 1, max: 25, step: 1, default: 3, unit: ' (+15 + 2/stack AD)' },
  ],
  '2501': [
    { key: 'bloodmailMissingHp', label: 'Attacker Missing HP %', type: 'range', min: 0, max: 70, step: 5, default: 0, unit: '% (up to +10% AD)' },
  ],
  '3032': [
    { key: 'yunTalCritStacks', label: 'Practice Makes Lethal Crit', type: 'range', min: 0, max: 25, step: 5, default: 25, unit: '%' },
    { key: 'yunTalFlurry', label: 'Flurry Active (+30% AS)', type: 'toggle', default: true },
  ],
  '3124': [
    { key: 'guinsooStacks', label: 'Seething Strike Stacks', type: 'range', min: 0, max: 4, step: 1, default: 4, unit: ' (+8% AS each; Phantom Hit at 4)' },
  ],
  '3302': [
    { key: 'terminusDarkStacks', label: 'Juxtaposition Dark Stacks', type: 'range', min: 0, max: 3, step: 1, default: 3, unit: ' (+10% AR/MR Pen each)' },
  ],
  '3073': [
    { key: 'hexplateActive', label: 'Overdrive Active (+50% AS)', type: 'toggle', default: true },
  ],
  '2512': [
    { key: 'fiendhunterActive', label: 'Opening Barrage (+50% AS, Crit/True)', type: 'toggle', default: true },
  ],
  '3504': [
    { key: 'ardentActive', label: 'Sanctify Buff (+25% AS, +20 Magic On-Hit)', type: 'toggle', default: true },
  ],
  '6616': [
    { key: 'staffActive', label: 'Rapids Buff (+40 AP)', type: 'toggle', default: true },
  ],
  '2524': [
    { key: 'bandlepipesActive', label: 'Fanfare Buff (+30%/20% AS)', type: 'toggle', default: true },
  ],

  // Resistance shred & amplifiers
  '3071': [
    { key: 'cleaverStacks', label: 'Carve Stacks', type: 'range', min: 0, max: 5, step: 1, default: 5, unit: ' (-6% Armor each)' },
  ],
  '8010': [
    { key: 'bloodletterStacks', label: 'Vile Decay Stacks', type: 'range', min: 0, max: 4, step: 1, default: 4, unit: ' (-7.5% MR each)' },
  ],
  '6653': [
    { key: 'liandrySeconds', label: 'Suffering Combat Time', type: 'range', min: 0, max: 3, step: 1, default: 3, unit: 's (+2% dmg/s)' },
  ],
  '4633': [
    { key: 'riftmakerSeconds', label: 'Void Corruption Time', type: 'range', min: 0, max: 4, step: 1, default: 4, unit: 's (+2% dmg/s)' },
  ],
  '3147': [
    { key: 'guiseSeconds', label: 'Madness Combat Time', type: 'range', min: 0, max: 3, step: 1, default: 3, unit: 's (+2% dmg/s)' },
  ],
  '2503': [
    { key: 'blackfireTargets', label: 'Burning Champions (Blackfire)', type: 'range', min: 1, max: 5, step: 1, default: 1, unit: ' (+4% AP each)' },
  ],
  '4628': [
    { key: 'horizonActive', label: 'Hypershot Active (+10% Dmg)', type: 'toggle', default: true },
  ],
  '3161': [
    { key: 'shojinStacks', label: 'Focused Will Stacks', type: 'range', min: 0, max: 4, step: 1, default: 4, unit: ' (+3% Spell Dmg each)' },
  ],
  '2522': [
    { key: 'actualizerActive', label: 'Mana Made Real Active (+15%+ Spell Dmg)', type: 'toggle', default: true },
  ],
  '2523': [
    { key: 'hexopticsRange', label: 'Distance to Target', type: 'range', min: 0, max: 500, step: 50, default: 500, unit: ' range (up to +10% AA)' },
  ],
  '3168': [
    { key: 'immortalPathAboveHalf', label: 'Above 50% HP (+4% Dmg)', type: 'toggle', default: true },
  ],
  '8020': [
    { key: 'abyssalAura', label: 'Unmake Aura (+12% Magic Dmg)', type: 'toggle', default: true },
  ],
  '4005': [
    { key: 'mandateActive', label: 'Command Mark (+7% Dmg)', type: 'toggle', default: true },
  ],

  // Spellblade family
  '3078': [{ key: 'spellbladeReady', label: 'Spellblade Ready (200% Base AD)', type: 'toggle', default: true }],
  '3100': [{ key: 'spellbladeReady', label: 'Spellblade Ready (75% Base AD + 40% AP)', type: 'toggle', default: true }],
  '3508': [{ key: 'spellbladeReady', label: 'Spellblade Ready (125% Base AD + Crit)', type: 'toggle', default: true }],
  '2510': [{ key: 'spellbladeReady', label: 'Spellblade Ready (75% Base AD + 10% AP, 2x On-Hit)', type: 'toggle', default: true }],
  '6662': [{ key: 'spellbladeReady', label: 'Spellblade Ready (150% Base AD)', type: 'toggle', default: true }],
  '3877': [
    { key: 'spellbladeReady', label: 'Spellblade Ready (100% Base AD)', type: 'toggle', default: true },
    { key: 'bloodsongExposed', label: 'Expose Weakness (+8%/5% Dmg)', type: 'toggle', default: true },
  ],
  '3057': [{ key: 'spellbladeReady', label: 'Spellblade Ready (100% Base AD)', type: 'toggle', default: true }],

  // Energized family
  '3095': [{ key: 'energizedReady', label: 'Energized Attack Ready (+100 Magic)', type: 'toggle', default: true }],
  '3087': [{ key: 'energizedReady', label: 'Energized Attack Ready (+60 Magic)', type: 'toggle', default: true }],
  '3094': [{ key: 'energizedReady', label: 'Energized Attack Ready (+40 Magic)', type: 'toggle', default: true }],
  '6699': [{ key: 'energizedReady', label: 'Energized Ready (+8%/6% Cur HP & +15/12 Lethality)', type: 'toggle', default: true }],

  // Periodic & burst single-hit procs
  '6672': [{ key: 'krakenProcSingle', label: 'Trigger 3rd-Hit Proc on Single AA', type: 'toggle', default: true }],
  '3181': [{ key: 'hullbreakerProcSingle', label: 'Trigger 5th-Hit Skipper on Single AA', type: 'toggle', default: false }],
  '3748': [{ key: 'titanicActive', label: 'Titanic Crescent Active (4%/2% Max HP)', type: 'toggle', default: false }],
  '3742': [{ key: 'deadmansReady', label: '100 Momentum Shipwrecker Ready', type: 'toggle', default: true }],
  '3084': [{ key: 'heartsteelReady', label: 'Colossal Consumption Ready', type: 'toggle', default: true }],
  '3179': [{ key: 'umbralReady', label: 'Nightstalker Unseen Proc Ready', type: 'toggle', default: true }],
  '6610': [{ key: 'sunderedSkyReady', label: 'Lightshield Strike First Hit (80% Crit)', type: 'toggle', default: true }],
  '6692': [{ key: 'eclipseProc', label: 'Ever Rising Moon 2-Hit Proc (6%/4% Max HP)', type: 'toggle', default: true }],
  '6655': [{ key: 'ludenTargets', label: 'Targets in Range (Solo = 6 Echoes)', type: 'range', min: 1, max: 6, step: 1, default: 1, unit: ' target(s)' }],
  '3118': [{ key: 'malignanceActive', label: 'Hatefog Active (Ultimate Burn & -10 MR)', type: 'toggle', default: true }],
  '4646': [{ key: 'stormsurgeForce', label: 'Force Squall Trigger (Auto if >=25% HP)', type: 'toggle', default: false }],
  '2520': [{ key: 'bastionbreakerReady', label: 'Shaped Charge True Dmg Ready', type: 'toggle', default: true }],
  '3145': [{ key: 'alternatorReady', label: 'Revved Proc Ready (+65 Magic)', type: 'toggle', default: true }],
  '3144': [{ key: 'slingshotReady', label: 'Bullseye Proc Ready (+40 Magic)', type: 'toggle', default: true }],
  '3871': [{ key: 'zazzakReady', label: 'Void Explosion Ready', type: 'toggle', default: true }],

  // Damage actives
  '3146': [{ key: 'gunbladeActive', label: 'Include Lightning Bolt Active', type: 'toggle', default: false }],
  '3152': [{ key: 'rocketbeltActive', label: 'Include Supersonic Active', type: 'toggle', default: false }],
  '6698': [{ key: 'hydraActive', label: 'Include Heretical Cleave Active (80% AD)', type: 'toggle', default: false }],
  '3074': [{ key: 'hydraActive', label: 'Include Ravenous Crescent Active (80% AD)', type: 'toggle', default: false }],
  '6631': [{ key: 'hydraActive', label: 'Include Breaking Shockwave Active (80% AD)', type: 'toggle', default: false }],
  '3077': [{ key: 'hydraActive', label: 'Include Crescent Active (75% AD)', type: 'toggle', default: false }],
  '3107': [{ key: 'redemptionActive', label: 'Include Intervention Active (10% Max HP True)', type: 'toggle', default: false }],
};

export const ENEMY_EFFECT_CONTROLS = {
  '6665': [{ key: 'enemyJakshoStacked', label: 'Voidborn Resilience (5s: +30% Bonus AR/MR)', type: 'toggle', default: true }],
  '4401': [{ key: 'enemyFonStacked', label: 'Steadfast Maxed (+70 Bonus MR)', type: 'toggle', default: true }],
  '3110': [{ key: 'enemyFrozenHeartAura', label: 'Winter\'s Caress Aura (-20% Attacker AS)', type: 'toggle', default: true }],
  '3869': [{ key: 'enemyCelestialBlessed', label: 'Blessed (-35% Melee / -25% Ranged Dmg)', type: 'toggle', default: true }],
  '2504': [{ key: 'enemyKaenicShield', label: 'Magebane Magic Shield (15% Max HP)', type: 'toggle', default: true }],
  '3102': [{ key: 'enemySpellShield', label: 'Annul Spell Shield Active', type: 'toggle', default: false }],
  '3814': [{ key: 'enemySpellShield', label: 'Annul Spell Shield Active', type: 'toggle', default: false }],
  '4632': [{ key: 'enemySpellShield', label: 'Annul Spell Shield Active', type: 'toggle', default: false }],
  '6657': [{ key: 'enemyRoaStacks', label: 'Timeless Stacks', type: 'range', min: 0, max: 10, step: 1, default: 10, unit: ' min' }],
};

export function getDefaultEffectState() {
  const state = {};
  for (const controls of Object.values(ATTACKER_EFFECT_CONTROLS)) {
    for (const ctrl of controls) {
      state[ctrl.key] = ctrl.default;
    }
  }
  for (const controls of Object.values(ENEMY_EFFECT_CONTROLS)) {
    for (const ctrl of controls) {
      state[ctrl.key] = ctrl.default;
    }
  }
  return state;
}

export function getActiveControlsForItems(itemIds, map) {
  const seen = new Set();
  const grouped = [];
  for (const id of itemIds) {
    if (!id || seen.has(id)) continue;
    seen.add(id);
    if (map[id]) {
      grouped.push({ itemId: id, controls: map[id] });
    }
  }
  return grouped;
}

// Unique groups that cannot be purchased twice in-game
export const BOOTS_GROUP = 'boots';
export const SPELLBLADE_PRIORITY = ['3078', '3100', '3508', '2510', '6662', '3877', '3057'];
