import {
  TFT_DDRAGON_VERSION,
  TFT_ITEM_ICON_BASE,
  TFT_ITEMS,
  TFT_ITEMS_BY_ID,
  TFT_ROLES,
  TFT_SEARCH_ALIASES,
  TFT_PRESETS,
  TFT_CARRY_DUMMY_PRESETS,
  TFT_LOBBY_PRESETS,
  FIGHTER_STAGE_AS,
  formatTftItemStatLines,
} from '../data/tftItems.js';
import {
  simulateTftCarry,
  simulateTftTank,
  optimizeTftItems,
} from '../engine/tftCalculator.js';

const $ = (id) => document.getElementById(id);

function fmt(n, decimals = 1) {
  if (!Number.isFinite(n)) return '0';
  return decimals === 0
    ? Math.round(n).toLocaleString('en-US')
    : n.toLocaleString('en-US', { minimumFractionDigits: decimals, maximumFractionDigits: decimals });
}

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function tftItemImgHtml(item, cls = '') {
  const initials = item.name
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0])
    .join('')
    .toUpperCase();
  return `<img src="${TFT_ITEM_ICON_BASE}${item.icon}" alt="${escapeHtml(item.name)}" class="${cls}" loading="lazy" onerror="this.style.display='none';this.nextElementSibling&&(this.nextElementSibling.hidden=false);" /><span class="slot-fallback" hidden>${escapeHtml(initials)}</span>`;
}

function deepClone(obj) {
  return JSON.parse(JSON.stringify(obj));
}

function createInitialTftState() {
  const baseCarry = deepClone(TFT_PRESETS.apCaster);
  const baseTank = deepClone(TFT_PRESETS.mainTank);
  return {
    mode: 'carry', // 'carry' | 'tank'
    unit: baseCarry.unit,
    spell: baseCarry.spell,
    carryScenario: baseCarry.carryScenario,
    tankScenario: baseTank.tankScenario,
    bis: {
      view: 'trio', // 'trio' | 'single'
      allowDuplicates: false,
      rolePoolOnly: false,
      lastResult: null,
    },
    armory: {
      open: false,
      slotIndex: 0,
      filter: 'all',
      query: '',
      previewItemId: null,
    },
  };
}

const TFT_ARMORY_FILTERS = [
  { id: 'all', label: `All (${TFT_ITEMS.length})` },
  { id: 'ad', label: 'AD' },
  { id: 'ap', label: 'AP' },
  { id: 'as', label: 'Attack Speed' },
  { id: 'mana', label: 'Mana' },
  { id: 'crit', label: 'Crit' },
  { id: 'tank', label: 'Tank' },
  { id: 'fighter', label: 'Fighter' },
  { id: 'utility', label: 'Utility' },
];

export function initTftView() {
  let state = createInitialTftState();
  let bisDebounceTimer = null;

  // =========================================================================
  // Armory Modal
  // =========================================================================

  function getFilteredTftItems() {
    const { filter, query } = state.armory;
    const q = query.trim().toLowerCase();

    return TFT_ITEMS.filter((item) => {
      if (filter !== 'all' && !item.categories.includes(filter)) return false;
      if (!q) return true;
      const alias = TFT_SEARCH_ALIASES[item.id] || '';
      const recipe = (item.recipe || []).join(' ');
      const haystack = `${item.name} ${item.passive} ${recipe} ${alias}`.toLowerCase();
      return q.split(/\s+/).every((token) => haystack.includes(token));
    });
  }

  function openTftArmory(slotIndex) {
    state.armory.open = true;
    state.armory.slotIndex = slotIndex;
    state.armory.query = '';
    state.armory.filter = state.mode === 'tank' ? 'tank' : 'all';
    state.armory.previewItemId = state.unit.items[slotIndex] || TFT_ITEMS[0].id;

    $('tft-armory-title').textContent = `Select TFT Item — Slot ${slotIndex + 1} (Set 19)`;
    $('tft-armory-search').value = '';
    $('tft-armory-modal').hidden = false;

    renderArmoryFilters();
    renderArmoryGrid();
    renderArmoryPreview();
    setTimeout(() => $('tft-armory-search').focus(), 20);
  }

  function closeTftArmory() {
    state.armory.open = false;
    $('tft-armory-modal').hidden = true;
  }

  function equipTftItem(slotIndex, itemId) {
    if (!TFT_ITEMS_BY_ID[itemId]) return;
    state.unit.items[slotIndex] = itemId;
    closeTftArmory();
    renderTftAll();
  }

  function renderArmoryFilters() {
    $('tft-armory-filters').innerHTML = TFT_ARMORY_FILTERS.map(
      (f) =>
        `<button type="button" class="filter-pill ${state.armory.filter === f.id ? 'active' : ''}" data-tft-filter="${f.id}">${escapeHtml(f.label)}</button>`
    ).join('');
  }

  function renderArmoryGrid() {
    const list = getFilteredTftItems();
    const owned = new Set(state.unit.items.filter(Boolean));
    const el = $('tft-armory-grid');

    if (list.length === 0) {
      el.innerHTML = `<div class="empty-state">No TFT items match "${escapeHtml(state.armory.query)}".</div>`;
      return;
    }

    if (!list.some((it) => it.id === state.armory.previewItemId)) {
      state.armory.previewItemId = list[0].id;
      renderArmoryPreview();
    }

    el.innerHTML = list
      .map((item) => {
        const isOwned = owned.has(item.id);
        return `
          <button type="button" class="armory-item" data-tft-item-id="${item.id}">
            ${tftItemImgHtml(item)}
            <span class="armory-item-info">
              <span class="armory-item-name" title="${escapeHtml(item.name)}">${escapeHtml(item.name)}</span>
              <span class="armory-item-meta">${escapeHtml(item.recipe.join(' + '))}${isOwned ? ' · Equipped' : ''}</span>
            </span>
          </button>`;
      })
      .join('');
  }

  function renderArmoryPreview() {
    const el = $('tft-armory-preview');
    const item = TFT_ITEMS_BY_ID[state.armory.previewItemId];
    if (!item) {
      el.innerHTML = `<p class="panel-subtitle">Hover any TFT item to inspect its Set 19 recipe, stats, and passive effect.</p>`;
      return;
    }

    const statLines = formatTftItemStatLines(item.stats);
    el.innerHTML = `
      <div class="preview-head">
        ${tftItemImgHtml(item)}
        <div>
          <h4 class="preview-title">${escapeHtml(item.name)}</h4>
          <div class="gold-readout">Set 19 Craftable</div>
        </div>
      </div>
      <div class="preview-recipe">Recipe: <strong>${escapeHtml(item.recipe.join(' + '))}</strong></div>
      <div class="preview-stats">
        ${statLines.length ? statLines.map((l) => `<div>${escapeHtml(l)}</div>`).join('') : '<div class="panel-subtitle">Passive-driven item</div>'}
      </div>
      <div class="preview-passive">${escapeHtml(item.passive)}</div>
    `;
  }

  // =========================================================================
  // Slots, Role & Form Sync
  // =========================================================================

  function renderItemSlots() {
    const items = state.unit.items;
    const locked = state.unit.locked;
    const filledCount = items.filter(Boolean).length;
    $('tft-item-count').textContent = String(filledCount);

    $('tft-item-slots').innerHTML = items
      .map((id, idx) => {
        const item = id ? TFT_ITEMS_BY_ID[id] : null;
        const isLocked = Boolean(item && locked[idx]);
        if (!item) {
          return `
            <div class="tft-slot-card" role="listitem">
              <button type="button" class="tft-slot-trigger" data-tft-slot="${idx}" title="Equip item in slot ${idx + 1}" aria-label="Empty TFT slot ${idx + 1}">
                <span class="slot-plus">+</span>
              </button>
              <span class="tft-slot-name empty">Empty Slot</span>
              <button type="button" class="slot-lock-btn" disabled title="Equip an item first to lock it for BiS optimization">Open</button>
            </div>`;
        }
        return `
          <div class="tft-slot-card ${isLocked ? 'is-locked' : ''}" role="listitem">
            <div class="tft-slot-trigger" data-tft-slot="${idx}" title="${escapeHtml(item.name)} — ${escapeHtml(item.passive)}">
              ${tftItemImgHtml(item)}
              <button type="button" class="slot-remove" data-tft-remove="${idx}" aria-label="Remove ${escapeHtml(item.name)}" title="Remove">×</button>
            </div>
            <span class="tft-slot-name" title="${escapeHtml(item.name)}">${escapeHtml(item.name)}</span>
            <button type="button" class="slot-lock-btn ${isLocked ? 'locked' : ''}" data-tft-lock="${idx}" title="Lock this item so BiS Optimizer keeps it and optimizes remaining slots">
              ${isLocked ? 'Locked' : 'Lock BiS'}
            </button>
          </div>`;
      })
      .join('');
  }

  function syncInputsFromState() {
    const u = state.unit;
    const t = u.traits;
    const sp = state.spell;
    const cs = state.carryScenario;
    const ts = state.tankScenario;
    const isCarry = state.mode === 'carry';

    // Mode tabs & panels
    $('tft-mode-carry').classList.toggle('active', isCarry);
    $('tft-mode-carry').setAttribute('aria-selected', String(isCarry));
    $('tft-mode-tank').classList.toggle('active', !isCarry);
    $('tft-mode-tank').setAttribute('aria-selected', String(!isCarry));

    $('tft-spell-offense-block').hidden = !isCarry;
    $('tft-spell-defense-block').hidden = isCarry;
    $('tft-carry-scenario-panel').hidden = !isCarry;
    $('tft-tank-scenario-panel').hidden = isCarry;

    $('tft-scenario-title').textContent = isCarry
      ? 'Target & Fight Scenario'
      : 'Enemy Lobby & Pressure';
    $('tft-scenario-subtitle').textContent = isCarry
      ? 'Enemy defenses, fight length & team debuffs'
      : 'Incoming DPS, damage split, targeting & debuffs';

    $('tft-bis-heading').textContent = isCarry
      ? 'Best-in-Slot (BiS) Carry Builds'
      : 'Best-in-Slot (BiS) Tank Builds';
    $('tft-bis-pool-label').textContent = isCarry ? 'Carry Items Only' : 'Tank Items Only';

    // Role selector
    const roleDef = TFT_ROLES[u.role] || TFT_ROLES.caster;
    $('tft-role-badge').textContent = roleDef.label.toUpperCase();
    document.querySelectorAll('[data-tft-role]').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.tftRole === u.role);
    });
    $('tft-stage-wrap').hidden = u.role !== 'fighter';
    $('tft-stage').value = u.stage;
    $('tft-specialist-controls').hidden = u.role !== 'specialist';
    $('tft-custom-mana-atk').value = u.customManaPerAttack;
    $('tft-custom-mana-sec').value = u.customManaRegen;
    $('tft-custom-mana-dmg').checked = Boolean(u.customManaFromDamage);

    if (u.role === 'fighter') {
      const bonusAs = FIGHTER_STAGE_AS[u.stage] || 15;
      $('tft-role-summary').innerHTML = `<strong>Fighter (Stage ${u.stage}):</strong> 10 Mana/attack · <strong>+${bonusAs}% Attack Speed</strong> · Adaptive Helm grants +30 Armor &amp; MR.`;
    } else if (u.role === 'specialist') {
      $('tft-role-summary').innerHTML = `<strong>Specialist (Custom):</strong> ${u.customManaPerAttack} Mana/attack · +${u.customManaRegen} Mana/sec${u.customManaFromDamage ? ' · Gains Mana from damage' : ''}.`;
    } else {
      $('tft-role-summary').innerHTML = `<strong>${escapeHtml(roleDef.label)}:</strong> ${escapeHtml(roleDef.summary)}`;
    }

    // Spell inputs
    $('tft-spell-start-mana').value = sp.startMana;
    $('tft-spell-max-mana').value = sp.maxMana;
    $('tft-spell-cast-time').value = sp.castTime;
    $('tft-spell-mana-lock').value = sp.manaLock;
    $('tft-spell-preview-badge').textContent =
      sp.maxMana > 0 ? `${sp.startMana}/${sp.maxMana} Mana` : 'Passive (No Cast)';

    document.querySelectorAll('[data-tft-spell-type]').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.tftSpellType === sp.damageType);
    });
    $('tft-spell-ap-base').value = sp.apBaseDamage;
    $('tft-spell-ad-ratio').value = sp.adScaling;
    $('tft-spell-targets').value = sp.targetsHit;
    $('tft-spell-flat').value = sp.flatDamage;
    $('tft-spell-precision').checked = Boolean(sp.innatePrecision);
    $('tft-spell-hp-ratio').value = sp.hpScaling;
    $('tft-spell-armor-ratio').value = sp.armorScaling;
    $('tft-spell-mr-ratio').value = sp.mrScaling;

    // Tank defensive spell inputs
    $('tft-spell-shield-base').value = sp.shieldBase;
    $('tft-spell-shield-hp').value = sp.shieldHpPct;
    $('tft-spell-heal-base').value = sp.healBase;
    $('tft-spell-heal-hp').value = sp.healHpPct;
    $('tft-spell-heal-missing').value = sp.healMissingPct;
    $('tft-spell-buff-dur').value = sp.buffDuration;
    $('tft-spell-bonus-res').value = sp.bonusResists;
    $('tft-spell-bonus-dur').value = sp.bonusDurability;

    // Unit base stats
    $('tft-base-hp').value = u.baseHp;
    $('tft-base-ad').value = u.baseAd;
    $('tft-base-ap').value = u.baseAp;
    $('tft-base-as').value = u.baseAs;
    $('tft-base-armor').value = u.baseArmor;
    $('tft-base-mr').value = u.baseMr;

    // Trait bonuses
    $('tft-trait-ad').value = t.adPct;
    $('tft-trait-ap').value = t.ap;
    $('tft-trait-as').value = t.asPct;
    $('tft-trait-amp').value = t.damageAmp;
    $('tft-trait-hp').value = t.flatHp;
    $('tft-trait-hp-pct').value = t.hpPct;
    $('tft-trait-armor').value = t.armor;
    $('tft-trait-mr').value = t.mr;
    $('tft-trait-durability').value = t.durability;
    $('tft-trait-mana-regen').value = t.manaRegen;
    $('tft-trait-crit').value = t.critChance;
    $('tft-trait-crit-dmg').value = t.critDamage;
    $('tft-trait-precision').checked = Boolean(t.innatePrecision);

    // Carry scenario inputs
    $('tft-target-hp').value = cs.targetHp;
    $('tft-target-durability').value = cs.targetDurability;
    $('tft-target-armor').value = cs.targetArmor;
    $('tft-target-mr').value = cs.targetMr;
    $('tft-fight-duration').value = cs.fightDuration;
    $('tft-fight-duration-val').textContent = `${cs.fightDuration}s`;
    $('tft-incoming-hits').value = cs.incomingHitsPerSec;
    $('tft-incoming-hits-val').textContent = `${Number(cs.incomingHitsPerSec).toFixed(1)}/s`;
    $('tft-target-is-tank').checked = Boolean(cs.targetIsTank);
    $('tft-team-sunder').checked = Boolean(cs.teamHasSunder);
    $('tft-team-shred').checked = Boolean(cs.teamHasShred);
    $('tft-team-burn').checked = Boolean(cs.teamHasBurn);
    $('tft-above-half-hp').checked = Boolean(cs.aboveHalfHp);

    // Tank scenario inputs
    $('tft-incoming-dps').value = ts.incomingDps;
    $('tft-incoming-dps-val').textContent = `${fmt(ts.incomingDps, 0)} DPS`;
    $('tft-enemies-targeting').value = ts.enemiesTargeting;
    $('tft-enemies-targeting-val').textContent =
      ts.enemiesTargeting === 1 ? '1 enemy' : `${ts.enemiesTargeting} enemies`;
    $('tft-dmg-phys').value = ts.physicalShare;
    $('tft-dmg-magic').value = ts.magicShare;
    $('tft-dmg-true').value = ts.trueShare;
    $('tft-enemy-sunder').checked = Boolean(ts.enemyHasSunder);
    $('tft-enemy-shred').checked = Boolean(ts.enemyHasShred);
    $('tft-enemy-wound').checked = Boolean(ts.enemyHasWound);
    $('tft-enemy-burn').checked = Boolean(ts.enemyHasBurn);

    // BiS controls
    $('tft-bis-allow-dupes').checked = state.bis.allowDuplicates;
    $('tft-bis-role-pool').checked = state.bis.rolePoolOnly;
    $('tft-bis-tab-trio').classList.toggle('active', state.bis.view === 'trio');
    $('tft-bis-tab-single').classList.toggle('active', state.bis.view === 'single');
  }

  // =========================================================================
  // Simulation Output Rendering
  // =========================================================================

  function renderSimulation() {
    const isCarry = state.mode === 'carry';
    const result = isCarry
      ? simulateTftCarry({
          unit: state.unit,
          spell: state.spell,
          items: state.unit.items,
          scenario: state.carryScenario,
          dt: 0.1,
          includeDetails: true,
        })
      : simulateTftTank({
          unit: state.unit,
          spell: state.spell,
          items: state.unit.items,
          scenario: state.tankScenario,
          dt: 0.1,
          includeDetails: true,
        });

    const p = result.profile;

    // Update left-panel total badges
    $('tft-total-hp').textContent = `${fmt(isCarry ? result.endStats.maxHp : result.effectiveMaxHp, 0)} HP`;
    $('tft-total-ad').textContent = `${fmt(isCarry ? result.endStats.totalAd : p.startAd, 0)} AD`;
    $('tft-total-ap').textContent = `${fmt(isCarry ? result.endStats.totalAp : p.startAp, 0)} AP`;
    $('tft-total-as').textContent = `${(isCarry ? result.endStats.attackSpeed : p.startAs).toFixed(2)}/s`;
    $('tft-total-armor').textContent = `${fmt(isCarry ? result.endStats.armor : result.buckets.totalArmor, 0)}`;
    $('tft-total-mr').textContent = `${fmt(isCarry ? result.endStats.mr : result.buckets.totalMr, 0)}`;

    if (isCarry) {
      renderCarryOutput(result);
    } else {
      renderTankOutput(result);
    }
  }

  function renderCarryOutput(res) {
    const p = res.profile;
    const total = res.totalDamage;
    const spellShare = total > 0 ? (res.spellDamageTotal / total) * 100 : 0;
    const autoShare = total > 0 ? (res.autoDamageTotal / total) * 100 : 0;
    const dominantClass =
      res.magicTotal >= res.physTotal && res.magicTotal >= res.trueTotal
        ? 'is-magic'
        : res.physTotal >= res.trueTotal
        ? 'is-physical'
        : 'is-gold';

    $('tft-hero-output').innerHTML = `
      <div class="hero-metrics">
        <div class="metric-card primary-highlight">
          <span class="metric-label">Average Combat DPS</span>
          <span class="metric-value is-gold" id="tft-output-dps">${fmt(res.averageDps, 1)}</span>
          <div class="metric-sub">
            <span><strong>${fmt(res.totalDamage, 0)}</strong> dmg in ${res.fightDuration}s</span>
            <span>Precision: <strong>${p.hasPrecision ? 'Yes' : 'No'}</strong></span>
          </div>
        </div>

        <div class="metric-card primary-highlight">
          <span class="metric-label">Spell Cast Cadence</span>
          <span class="metric-value ${dominantClass}" id="tft-output-casts">${res.totalCasts} <span style="font-size:1rem;font-weight:500;color:var(--ink-secondary);">casts</span></span>
          <div class="metric-sub">
            <span>First: <strong>${res.firstCastTime !== null ? `${res.firstCastTime.toFixed(1)}s` : '—'}</strong></span>
            <span>Cycle: <strong>${res.avgCastInterval ? `${res.avgCastInterval.toFixed(1)}s` : '—'}</strong></span>
          </div>
        </div>
      </div>

      <div class="sub-metrics-strip" style="margin-top:10px;">
        <div class="mini-stat">
          <span class="mini-stat-label">Auto Attack Share</span>
          <span class="mini-stat-value">${fmt(autoShare, 0)}%</span>
          <span class="mini-stat-hint">${fmt(res.autoDamageTotal / res.fightDuration, 1)} DPS (${res.totalAutos} autos)</span>
        </div>
        <div class="mini-stat">
          <span class="mini-stat-label">Spell Damage Share</span>
          <span class="mini-stat-value" style="color:var(--dmg-${state.spell.damageType});">${fmt(spellShare, 0)}%</span>
          <span class="mini-stat-hint">${fmt(res.spellDamageTotal / res.fightDuration, 1)} DPS</span>
        </div>
        <div class="mini-stat">
          <span class="mini-stat-label">Effective Mana / Sec</span>
          <span class="mini-stat-value" style="color:var(--dmg-magic);">${res.manaBreakdown.effectiveManaPerSec.toFixed(1)}/s</span>
          <span class="mini-stat-hint">${res.manaBreakdown.manaPerAttack.toFixed(1)}/atk · +${res.manaBreakdown.manaRegenPerSec.toFixed(1)}/s</span>
        </div>
      </div>
    `;

    // Split bar
    const pPct = total > 0 ? (res.physTotal / total) * 100 : 0;
    const mPct = total > 0 ? (res.magicTotal / total) * 100 : 0;
    const tPct = total > 0 ? (res.trueTotal / total) * 100 : 0;
    $('tft-split-bar').innerHTML = `
      <div class="split-bar" role="img" aria-label="TFT damage split">
        <div class="split-seg-phys" style="width:${pPct}%"></div>
        <div class="split-seg-magic" style="width:${mPct}%"></div>
        <div class="split-seg-true" style="width:${tPct}%"></div>
      </div>
      <div class="split-legend">
        <span class="legend-item"><span class="legend-dot" style="background:var(--dmg-physical)"></span>Physical: <strong class="mono">${fmt(res.physTotal, 0)}</strong> (${fmt(pPct, 0)}%)</span>
        <span class="legend-item"><span class="legend-dot" style="background:var(--dmg-magic)"></span>Magic: <strong class="mono">${fmt(res.magicTotal, 0)}</strong> (${fmt(mPct, 0)}%)</span>
        <span class="legend-item"><span class="legend-dot" style="background:var(--dmg-true)"></span>True: <strong class="mono">${fmt(res.trueTotal, 0)}</strong> (${fmt(tPct, 0)}%)</span>
      </div>
    `;

    // Breakdown table
    $('tft-breakdown-heading').textContent = 'Carry Damage Breakdown';
    $('tft-breakdown-subtitle').textContent = `${res.fightDuration}s combat simulation · ${res.totalAutos} autos · ${res.totalCasts} casts`;
    $('tft-breakdown-thead').innerHTML = `
      <tr>
        <th>Source</th>
        <th>Type</th>
        <th class="num">Total Dmg</th>
        <th class="num">DPS</th>
        <th class="num">Share</th>
      </tr>`;
    $('tft-breakdown-tbody').innerHTML = res.breakdown
      .map(
        (row) => `
        <tr>
          <td>
            <span class="line-name">${escapeHtml(row.name)}</span>
            <span class="line-formula">${escapeHtml(row.note)}</span>
          </td>
          <td><span class="type-chip ${row.type}">${row.type}</span></td>
          <td class="num">${fmt(row.damage, 0)}</td>
          <td class="num" style="font-weight:600;color:var(--dmg-${row.type});">${fmt(row.dps, 1)}</td>
          <td class="num">${fmt(row.share, 1)}%</td>
        </tr>`
      )
      .join('');

    // Mana pipeline
    const mb = res.manaBreakdown;
    $('tft-mana-rate-summary').textContent = `${mb.effectiveManaPerSec.toFixed(1)} avg Mana/sec · Adaptive ×${p.manaGainMult.toFixed(2)}`;
    const castListStr =
      res.castTimestamps.length > 0
        ? res.castTimestamps
            .slice(0, 8)
            .map((t) => `${t}s`)
            .join(', ') + (res.castTimestamps.length > 8 ? '…' : '')
        : 'No casts in fight window';
    $('tft-mana-pipeline').innerHTML = `
      <div class="resist-card">
        <div class="resist-card-top">
          <span style="color:var(--dmg-magic);font-weight:600;">Mana Sources (${fmt(mb.totalManaGenerated, 0)} total)</span>
          <strong>${mb.effectiveManaPerSec.toFixed(1)}/s</strong>
        </div>
        <div class="resist-steps">Attacks: ${fmt(mb.fromAttacks, 0)} (${mb.manaPerAttack.toFixed(1)}/hit) · Regen: ${fmt(mb.fromRegen, 0)} (+${mb.manaRegenPerSec.toFixed(1)}/s)${mb.fromDamage > 0 ? ` · Taken: ${fmt(mb.fromDamage, 0)}` : ''}</div>
      </div>
      <div class="resist-card">
        <div class="resist-card-top">
          <span style="color:var(--gold-bright);font-weight:600;">Cast Timeline (${mb.startMana.toFixed(0)}/${mb.maxMana})</span>
          <strong>${res.totalCasts} casts</strong>
        </div>
        <div class="resist-steps">Casts at: ${escapeHtml(castListStr)}</div>
      </div>
    `;

    // Right panel target badges & ramped stats
    const ts = res.targetSummary;
    $('tft-target-eff-armor').textContent = ts.sunderActive
      ? `${fmt(ts.baseArmor, 0)} → ${fmt(ts.effectiveArmor, 0)}`
      : `${fmt(ts.baseArmor, 0)}`;
    $('tft-target-eff-mr').textContent = ts.shredActive
      ? `${fmt(ts.baseMr, 0)} → ${fmt(ts.effectiveMr, 0)}`
      : `${fmt(ts.baseMr, 0)}`;

    const es = res.endStats;
    $('tft-carry-ramped-summary').innerHTML = `
      <div class="mini-stat">
        <span class="mini-stat-label">Final AD / AP</span>
        <span class="mini-stat-value">${fmt(es.totalAd, 0)} / ${fmt(es.totalAp, 0)}</span>
        <span class="mini-stat-hint">At ${res.fightDuration}s ramp</span>
      </div>
      <div class="mini-stat">
        <span class="mini-stat-label">Final AS / Amp</span>
        <span class="mini-stat-value" style="color:var(--gold-bright);">${es.attackSpeed.toFixed(2)}/s</span>
        <span class="mini-stat-hint">+${fmt((es.damageAmpMult - 1) * 100, 0)}% Damage Amp</span>
      </div>
      <div class="mini-stat">
        <span class="mini-stat-label">Crit Stats</span>
        <span class="mini-stat-value" style="color:var(--stat-crit);">${fmt(p.effectiveCritChance * 100, 0)}%</span>
        <span class="mini-stat-hint">${fmt(p.critDamagePct, 0)}% dmg (×${p.expectedCritMult.toFixed(2)})</span>
      </div>
      <div class="mini-stat">
        <span class="mini-stat-label">Target Mitigation</span>
        <span class="mini-stat-value">${fmt(ts.armorMitMult * 100, 0)}% / ${fmt(ts.mrMitMult * 100, 0)}%</span>
        <span class="mini-stat-hint">Phys / Magic taken</span>
      </div>
    `;
  }

  function renderTankOutput(res) {
    const p = res.profile;
    const b = res.buckets;
    const extraEhpPct =
      res.staticBaseEhp > 0 ? ((res.combatEhp - res.staticBaseEhp) / res.staticBaseEhp) * 100 : 0;

    $('tft-hero-output').innerHTML = `
      <div class="hero-metrics">
        <div class="metric-card primary-highlight">
          <span class="metric-label">True Combat Effective HP</span>
          <span class="metric-value is-hp" id="tft-output-ehp">${fmt(res.combatEhp, 0)}</span>
          <div class="metric-sub">
            <span>Static Base: <strong>${fmt(res.staticBaseEhp, 0)}</strong></span>
            <span>Shields/Heals: <strong>${extraEhpPct >= 0 ? '+' : ''}${fmt(extraEhpPct, 0)}%</strong></span>
          </div>
        </div>

        <div class="metric-card primary-highlight">
          <span class="metric-label">Time Survived</span>
          <span class="metric-value is-gold" id="tft-output-survive">${res.died ? `${res.timeSurvived.toFixed(1)}s` : `${res.maxFightTime}s+`}</span>
          <div class="metric-sub">
            <span>Casts: <strong>${res.totalCasts}</strong> (${res.firstCastTime !== null ? `1st @ ${res.firstCastTime.toFixed(1)}s` : 'none'})</span>
            <span>Mitigation: <strong>${b.overallMitMult.toFixed(2)}×</strong></span>
          </div>
        </div>
      </div>

      <div class="sub-metrics-strip" style="margin-top:10px;">
        <div class="mini-stat">
          <span class="mini-stat-label">Static Phys EHP</span>
          <span class="mini-stat-value" style="color:var(--stat-armor);">${fmt(res.staticPhysEhp, 0)}</span>
          <span class="mini-stat-hint">${fmt(b.effectiveArmor, 0)} eff. Armor</span>
        </div>
        <div class="mini-stat">
          <span class="mini-stat-label">Static Magic EHP</span>
          <span class="mini-stat-value" style="color:var(--dmg-magic);">${fmt(res.staticMagEhp, 0)}</span>
          <span class="mini-stat-hint">${fmt(b.effectiveMr, 0)} eff. MR</span>
        </div>
        <div class="mini-stat">
          <span class="mini-stat-label">Shields + Healing</span>
          <span class="mini-stat-value" style="color:var(--stat-hp);">${fmt(res.totalShields + res.totalHealing, 0)}</span>
          <span class="mini-stat-hint">${fmt(res.totalShields, 0)} shld · ${fmt(res.totalHealing, 0)} heal</span>
        </div>
      </div>
    `;

    // Tank composition bar (HP Pool vs Shields vs Healing)
    const rawTotal = res.effectiveMaxHp + res.totalShields + res.totalHealing;
    const hpPct = rawTotal > 0 ? (res.effectiveMaxHp / rawTotal) * 100 : 100;
    const shPct = rawTotal > 0 ? (res.totalShields / rawTotal) * 100 : 0;
    const healPct = rawTotal > 0 ? (res.totalHealing / rawTotal) * 100 : 0;
    $('tft-split-bar').innerHTML = `
      <div class="split-bar" role="img" aria-label="Tank survivability pool composition">
        <div class="split-seg-hp" style="width:${hpPct}%"></div>
        <div class="split-seg-shield" style="width:${shPct}%"></div>
        <div class="split-seg-heal" style="width:${healPct}%"></div>
      </div>
      <div class="split-legend">
        <span class="legend-item"><span class="legend-dot" style="background:var(--stat-hp)"></span>Max HP: <strong class="mono">${fmt(res.effectiveMaxHp, 0)}</strong> (${fmt(hpPct, 0)}%)</span>
        <span class="legend-item"><span class="legend-dot" style="background:var(--dmg-magic)"></span>Shields: <strong class="mono">${fmt(res.totalShields, 0)}</strong> (${fmt(shPct, 0)}%)</span>
        <span class="legend-item"><span class="legend-dot" style="background:var(--gold)"></span>Healing: <strong class="mono">${fmt(res.totalHealing, 0)}</strong> (${fmt(healPct, 0)}%)</span>
      </div>
    `;

    // Breakdown table
    $('tft-breakdown-heading').textContent = 'Tank Effective HP Breakdown';
    $('tft-breakdown-subtitle').textContent = `Simulated at ${fmt(state.tankScenario.incomingDps, 0)} pre-mit DPS · ${state.tankScenario.enemiesTargeting} attackers`;
    $('tft-breakdown-thead').innerHTML = `
      <tr>
        <th>Survivability Source</th>
        <th>Bucket</th>
        <th class="num">Raw Pool</th>
        <th class="num">Est. EHP</th>
      </tr>`;
    $('tft-breakdown-tbody').innerHTML = res.breakdown
      .map(
        (row) => `
        <tr>
          <td>
            <span class="line-name">${escapeHtml(row.name)}</span>
            <span class="line-formula">${escapeHtml(row.note)}</span>
          </td>
          <td><span class="type-chip ${row.category}">${row.category}</span></td>
          <td class="num">${fmt(row.rawPool, 0)}</td>
          <td class="num" style="font-weight:600;color:var(--stat-hp);">${fmt(row.ehpValue, 0)}</td>
        </tr>`
      )
      .join('');

    // Mana pipeline
    const mb = res.manaBreakdown;
    $('tft-mana-rate-summary').textContent = `${mb.effectiveManaPerSec.toFixed(1)} Mana/sec · Adaptive ×${p.manaGainMult.toFixed(2)}`;
    $('tft-mana-pipeline').innerHTML = `
      <div class="resist-card">
        <div class="resist-card-top">
          <span style="color:var(--dmg-magic);font-weight:600;">Tank Mana Sources (${fmt(mb.totalManaGenerated, 0)})</span>
          <strong>${mb.effectiveManaPerSec.toFixed(1)}/s</strong>
        </div>
        <div class="resist-steps">Damage Taken: ${fmt(mb.fromDamage, 0)} · Attacks: ${fmt(mb.fromAttacks, 0)} · Regen: ${fmt(mb.fromRegen, 0)}${mb.fromLifeline > 0 ? ` · Lifeline: ${fmt(mb.fromLifeline, 0)}` : ''}</div>
      </div>
      <div class="resist-card">
        <div class="resist-card-top">
          <span style="color:var(--stat-hp);font-weight:600;">Defensive Casts (${mb.startMana.toFixed(0)}/${mb.maxMana})</span>
          <strong>${res.totalCasts} casts</strong>
        </div>
        <div class="resist-steps">1st cast: ${res.firstCastTime !== null ? `${res.firstCastTime.toFixed(1)}s` : '—'} · Heal/Shield Power: ×${p.healShieldPower.toFixed(2)}</div>
      </div>
    `;

    // Right panel EHP Buckets summary
    $('tft-tank-buckets-summary').innerHTML = `
      <div class="mini-stat">
        <span class="mini-stat-label">1. Health Bucket</span>
        <span class="mini-stat-value" style="color:var(--stat-hp);">${fmt(b.maxHp, 0)} HP</span>
        <span class="mini-stat-hint">Base + Flat + % Max HP</span>
      </div>
      <div class="mini-stat">
        <span class="mini-stat-label">2. Resists Bucket</span>
        <span class="mini-stat-value" style="color:var(--stat-armor);">${b.resistMultiplier.toFixed(2)}×</span>
        <span class="mini-stat-hint">${fmt(b.effectiveArmor, 0)} AR / ${fmt(b.effectiveMr, 0)} MR</span>
      </div>
      <div class="mini-stat">
        <span class="mini-stat-label">3. Durability Bucket</span>
        <span class="mini-stat-value" style="color:var(--dmg-magic);">${b.durabilityMultiplier.toFixed(2)}×</span>
        <span class="mini-stat-hint">${fmt(b.durabilityPct, 1)}% Damage Reduction</span>
      </div>
      <div class="mini-stat">
        <span class="mini-stat-label">Combined Mitigation</span>
        <span class="mini-stat-value" style="color:var(--gold-bright);">${b.overallMitMult.toFixed(2)}×</span>
        <span class="mini-stat-hint">Multiplies HP, Shields &amp; Heals</span>
      </div>
    `;
  }

  // =========================================================================
  // Best-in-Slot (BiS) Optimizer Execution & Rendering
  // =========================================================================

  function getLockedItems() {
    const locked = [];
    for (let i = 0; i < 3; i += 1) {
      if (state.unit.items[i] && state.unit.locked[i]) {
        locked.push(state.unit.items[i]);
      }
    }
    return locked;
  }

  function runAndRenderBis() {
    const lockedItems = getLockedItems();
    const scenario = state.mode === 'tank' ? state.tankScenario : state.carryScenario;
    const opt = optimizeTftItems({
      mode: state.mode,
      unit: state.unit,
      spell: state.spell,
      scenario,
      lockedItems,
      currentItems: state.unit.items,
      allowDuplicates: state.bis.allowDuplicates,
      itemPool: state.bis.rolePoolOnly ? 'role' : 'all',
      topN: 8,
    });
    state.bis.lastResult = opt;
    renderBisList(opt);
  }

  function scheduleBisRender() {
    if (bisDebounceTimer) clearTimeout(bisDebounceTimer);
    bisDebounceTimer = setTimeout(() => {
      bisDebounceTimer = null;
      runAndRenderBis();
    }, 55);
  }

  function sameItemMultiset(a, b) {
    const sa = a.filter(Boolean).slice().sort().join(',');
    const sb = b.filter(Boolean).slice().sort().join(',');
    return sa === sb;
  }

  function renderBisList(opt) {
    if (!opt) return;
    const isCarry = opt.mode === 'carry';
    const unitLabel = isCarry ? 'DPS' : 'EHP';
    const lockedSet = new Set(opt.locked);

    $('tft-lock-status').textContent =
      opt.locked.length === 0
        ? 'Optimizing all 3 slots'
        : opt.locked.length === 3
        ? 'All 3 slots locked'
        : `${opt.locked.length} locked · Optimizing ${opt.openSlots} slot${opt.openSlots > 1 ? 's' : ''}`;

    $('tft-bis-meta').textContent = `${opt.combinationsEvaluated.toLocaleString()} combinations evaluated in ${opt.computeMs}ms · Naked baseline: ${fmt(opt.nakedScore, isCarry ? 1 : 0)} ${unitLabel}`;

    const listEl = $('tft-bis-list');

    if (state.bis.view === 'trio') {
      listEl.innerHTML = opt.topBuilds
        .map((build, idx) => {
          const isEquipped = sameItemMultiset(build.items, state.unit.items);
          const lockedLeft = [...opt.locked];
          const chips = build.items
            .map((id) => {
              const item = TFT_ITEMS_BY_ID[id];
              const lockIdx = lockedLeft.indexOf(id);
              const isLockedItem = lockIdx !== -1;
              if (isLockedItem) lockedLeft.splice(lockIdx, 1);
              return `
                <span class="bis-item-chip ${isLockedItem ? 'is-locked' : ''}" title="${escapeHtml(item.name)} — ${escapeHtml(item.passive)}">
                  ${tftItemImgHtml(item)}
                  <span class="bis-item-chip-name">${escapeHtml(item.name)}</span>
                </span>`;
            })
            .join('');

          const vsCurStr =
            Math.abs(build.vsCurrentPct) < 0.2
              ? 'Matches current'
              : `${build.vsCurrentPct > 0 ? '+' : ''}${fmt(build.vsCurrentPct, 1)}% vs cur`;
          const deltaCls = build.vsCurrentPct > 0.2 ? 'bis-delta-pos' : 'bis-delta-neg';
          const detailTag = isCarry
            ? `${build.casts} casts${build.firstCastTime !== null ? ` · 1st ${build.firstCastTime.toFixed(1)}s` : ''}`
            : `${build.timeSurvived.toFixed(1)}s · ${build.casts} casts`;

          return `
            <div class="bis-row ${idx === 0 ? 'rank-top' : ''} ${isEquipped ? 'is-equipped' : ''}">
              <span class="bis-rank">#${idx + 1}</span>
              <div class="bis-items-trio">${chips}</div>
              <div class="bis-score-col">
                <span class="bis-score-val">${fmt(build.score, isCarry ? 1 : 0)} ${unitLabel}</span>
                <span class="bis-score-sub"><span class="${deltaCls}">${escapeHtml(vsCurStr)}</span> · ${escapeHtml(detailTag)}</span>
              </div>
              <button
                type="button"
                class="btn ${isEquipped ? 'btn-gold' : ''} bis-equip-btn"
                data-tft-equip-combo="${build.items.join(',')}"
              >
                ${isEquipped ? 'Equipped' : 'Equip'}
              </button>
            </div>`;
        })
        .join('');
    } else {
      // Single Next Item marginal gain ranking
      const baseDesc =
        opt.baseForSingle.length === 0
          ? 'from 0 items'
          : `added to ${opt.baseForSingle.map((id) => TFT_ITEMS_BY_ID[id].name).join(' + ')}`;
      $('tft-bis-meta').textContent = `Marginal ${unitLabel} gain per item (${baseDesc})`;

      listEl.innerHTML = opt.singleItemRankings
        .slice(0, 10)
        .map((row, idx) => {
          const item = TFT_ITEMS_BY_ID[row.itemId];
          const isOwned = state.unit.items.includes(row.itemId);
          return `
            <div class="bis-row ${idx === 0 ? 'rank-top' : ''}">
              <span class="bis-rank">#${idx + 1}</span>
              <div class="bis-items-trio">
                <span class="bis-item-chip" title="${escapeHtml(item.passive)}">
                  ${tftItemImgHtml(item)}
                  <span class="bis-item-chip-name">${escapeHtml(item.name)}</span>
                </span>
                <span class="panel-subtitle" style="font-size:0.7rem;">${escapeHtml(item.recipe.join(' + '))}</span>
              </div>
              <div class="bis-score-col">
                <span class="bis-score-val">+${fmt(row.gain, isCarry ? 1 : 0)} ${unitLabel}</span>
                <span class="bis-score-sub"><span class="bis-delta-pos">+${fmt(row.gainPct, 1)}%</span> · Total ${fmt(row.score, isCarry ? 1 : 0)}</span>
              </div>
              <button
                type="button"
                class="btn bis-equip-btn"
                data-tft-add-single="${row.itemId}"
              >
                ${isOwned && !state.bis.allowDuplicates ? 'Owned' : '+ Add'}
              </button>
            </div>`;
        })
        .join('');
    }
  }

  function renderTftAll(immediateBis = true) {
    renderItemSlots();
    syncInputsFromState();
    renderSimulation();
    if (immediateBis) {
      if (bisDebounceTimer) {
        clearTimeout(bisDebounceTimer);
        bisDebounceTimer = null;
      }
      runAndRenderBis();
    } else {
      scheduleBisRender();
    }
  }

  function applyPreset(presetKey) {
    const preset = TFT_PRESETS[presetKey];
    if (!preset) return;
    state.mode = preset.mode;
    state.unit = deepClone(preset.unit);
    state.spell = deepClone(preset.spell);
    if (preset.carryScenario) state.carryScenario = deepClone(preset.carryScenario);
    if (preset.tankScenario) state.tankScenario = deepClone(preset.tankScenario);

    document.querySelectorAll('[data-tft-preset]').forEach((b) => {
      b.classList.toggle('btn-gold', b.dataset.tftPreset === presetKey);
    });
    renderTftAll(true);
  }

  // =========================================================================
  // Event Binding
  // =========================================================================

  function bindNum(id, setter) {
    $(id).addEventListener('input', (ev) => {
      setter(Number(ev.target.value) || 0);
      renderTftAll(false);
    });
  }

  function bindCheck(id, setter) {
    $(id).addEventListener('change', (ev) => {
      setter(Boolean(ev.target.checked));
      renderTftAll(true);
    });
  }

  // Presets & Reset
  document.querySelectorAll('[data-tft-preset]').forEach((btn) => {
    btn.addEventListener('click', () => applyPreset(btn.dataset.tftPreset));
  });
  $('tft-btn-reset').addEventListener('click', () => {
    document.querySelectorAll('[data-tft-preset]').forEach((b) => b.classList.remove('btn-gold'));
    state = createInitialTftState();
    state.unit.items = [null, null, null];
    state.unit.locked = [false, false, false];
    renderTftAll(true);
  });

  // Mode switcher (Carry vs Tank)
  document.querySelectorAll('[data-tft-mode]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.mode = btn.dataset.tftMode;
      renderTftAll(true);
    });
  });

  // Role buttons
  document.querySelectorAll('[data-tft-role]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.unit.role = btn.dataset.tftRole;
      renderTftAll(true);
    });
  });

  bindNum('tft-stage', (v) => (state.unit.stage = Math.min(7, Math.max(2, Math.round(v || 4)))));
  bindNum('tft-custom-mana-atk', (v) => (state.unit.customManaPerAttack = Math.max(0, v)));
  bindNum('tft-custom-mana-sec', (v) => (state.unit.customManaRegen = Math.max(0, v)));
  bindCheck('tft-custom-mana-dmg', (v) => (state.unit.customManaFromDamage = v));

  // Item slots delegation (open armory, remove, toggle lock)
  $('tft-item-slots').addEventListener('click', (ev) => {
    const removeBtn = ev.target.closest('[data-tft-remove]');
    if (removeBtn) {
      ev.stopPropagation();
      const idx = Number(removeBtn.dataset.tftRemove);
      state.unit.items[idx] = null;
      state.unit.locked[idx] = false;
      renderTftAll(true);
      return;
    }
    const lockBtn = ev.target.closest('[data-tft-lock]');
    if (lockBtn) {
      ev.stopPropagation();
      const idx = Number(lockBtn.dataset.tftLock);
      if (state.unit.items[idx]) {
        state.unit.locked[idx] = !state.unit.locked[idx];
        renderTftAll(true);
      }
      return;
    }
    const slotTrigger = ev.target.closest('[data-tft-slot]');
    if (slotTrigger) {
      openTftArmory(Number(slotTrigger.dataset.tftSlot));
    }
  });

  $('tft-btn-clear-items').addEventListener('click', () => {
    state.unit.items = [null, null, null];
    state.unit.locked = [false, false, false];
    renderTftAll(true);
  });

  $('tft-btn-equip-bis').addEventListener('click', () => {
    const top = state.bis.lastResult?.topBuilds?.[0];
    if (!top) return;
    equipComboRespectingLocks(top.items);
  });

  function equipComboRespectingLocks(comboItems) {
    const lockedItems = [];
    for (let i = 0; i < 3; i += 1) {
      if (state.unit.items[i] && state.unit.locked[i]) {
        lockedItems.push({ slot: i, id: state.unit.items[i] });
      }
    }
    const remaining = [...comboItems];
    const nextItems = [null, null, null];
    const nextLocked = [false, false, false];
    for (const l of lockedItems) {
      nextItems[l.slot] = l.id;
      nextLocked[l.slot] = true;
      const idx = remaining.indexOf(l.id);
      if (idx !== -1) remaining.splice(idx, 1);
    }
    for (let i = 0; i < 3; i += 1) {
      if (!nextItems[i] && remaining.length > 0) {
        nextItems[i] = remaining.shift();
      }
    }
    state.unit.items = nextItems;
    state.unit.locked = nextLocked;
    renderTftAll(true);
  }

  // Spell inputs
  bindNum('tft-spell-start-mana', (v) => (state.spell.startMana = Math.max(0, v)));
  bindNum('tft-spell-max-mana', (v) => (state.spell.maxMana = Math.max(0, v)));
  bindNum('tft-spell-cast-time', (v) => (state.spell.castTime = Math.max(0, v)));
  bindNum('tft-spell-mana-lock', (v) => (state.spell.manaLock = Math.max(0, v)));
  document.querySelectorAll('[data-tft-spell-type]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.spell.damageType = btn.dataset.tftSpellType;
      renderTftAll(true);
    });
  });
  bindNum('tft-spell-ap-base', (v) => (state.spell.apBaseDamage = Math.max(0, v)));
  bindNum('tft-spell-ad-ratio', (v) => (state.spell.adScaling = Math.max(0, v)));
  bindNum('tft-spell-targets', (v) => (state.spell.targetsHit = Math.max(0.5, v || 1)));
  bindNum('tft-spell-flat', (v) => (state.spell.flatDamage = Math.max(0, v)));
  bindCheck('tft-spell-precision', (v) => (state.spell.innatePrecision = v));
  bindNum('tft-spell-hp-ratio', (v) => (state.spell.hpScaling = Math.max(0, v)));
  bindNum('tft-spell-armor-ratio', (v) => (state.spell.armorScaling = Math.max(0, v)));
  bindNum('tft-spell-mr-ratio', (v) => (state.spell.mrScaling = Math.max(0, v)));

  // Tank spell defensive inputs
  bindNum('tft-spell-shield-base', (v) => (state.spell.shieldBase = Math.max(0, v)));
  bindNum('tft-spell-shield-hp', (v) => (state.spell.shieldHpPct = Math.max(0, v)));
  bindNum('tft-spell-heal-base', (v) => (state.spell.healBase = Math.max(0, v)));
  bindNum('tft-spell-heal-hp', (v) => (state.spell.healHpPct = Math.max(0, v)));
  bindNum('tft-spell-heal-missing', (v) => (state.spell.healMissingPct = Math.max(0, v)));
  bindNum('tft-spell-buff-dur', (v) => (state.spell.buffDuration = Math.max(0.5, v || 4)));
  bindNum('tft-spell-bonus-res', (v) => (state.spell.bonusResists = Math.max(0, v)));
  bindNum('tft-spell-bonus-dur', (v) => (state.spell.bonusDurability = Math.min(75, Math.max(0, v))));

  // Unit base stats
  bindNum('tft-base-hp', (v) => (state.unit.baseHp = Math.max(100, v || 100)));
  bindNum('tft-base-ad', (v) => (state.unit.baseAd = Math.max(1, v || 1)));
  bindNum('tft-base-ap', (v) => (state.unit.baseAp = Math.max(0, v)));
  bindNum('tft-base-as', (v) => (state.unit.baseAs = Math.max(0.1, v || 0.75)));
  bindNum('tft-base-armor', (v) => (state.unit.baseArmor = Math.max(0, v)));
  bindNum('tft-base-mr', (v) => (state.unit.baseMr = Math.max(0, v)));

  // Trait bonuses
  bindNum('tft-trait-ad', (v) => (state.unit.traits.adPct = v));
  bindNum('tft-trait-ap', (v) => (state.unit.traits.ap = v));
  bindNum('tft-trait-as', (v) => (state.unit.traits.asPct = v));
  bindNum('tft-trait-amp', (v) => (state.unit.traits.damageAmp = v));
  bindNum('tft-trait-hp', (v) => (state.unit.traits.flatHp = v));
  bindNum('tft-trait-hp-pct', (v) => (state.unit.traits.hpPct = v));
  bindNum('tft-trait-armor', (v) => (state.unit.traits.armor = v));
  bindNum('tft-trait-mr', (v) => (state.unit.traits.mr = v));
  bindNum('tft-trait-durability', (v) => (state.unit.traits.durability = Math.max(0, v)));
  bindNum('tft-trait-mana-regen', (v) => (state.unit.traits.manaRegen = Math.max(0, v)));
  bindNum('tft-trait-crit', (v) => (state.unit.traits.critChance = v));
  bindNum('tft-trait-crit-dmg', (v) => (state.unit.traits.critDamage = v));
  bindCheck('tft-trait-precision', (v) => (state.unit.traits.innatePrecision = v));

  // Carry scenario presets & inputs
  document.querySelectorAll('[data-tft-dummy]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const preset = TFT_CARRY_DUMMY_PRESETS[btn.dataset.tftDummy];
      if (!preset) return;
      state.carryScenario = { ...state.carryScenario, ...preset };
      renderTftAll(true);
    });
  });
  bindNum('tft-target-hp', (v) => (state.carryScenario.targetHp = Math.max(100, v || 1000)));
  bindNum('tft-target-durability', (v) => (state.carryScenario.targetDurability = Math.max(0, v)));
  bindNum('tft-target-armor', (v) => (state.carryScenario.targetArmor = Math.max(0, v)));
  bindNum('tft-target-mr', (v) => (state.carryScenario.targetMr = Math.max(0, v)));
  bindNum('tft-fight-duration', (v) => (state.carryScenario.fightDuration = Math.max(3, v || 15)));
  bindNum('tft-incoming-hits', (v) => (state.carryScenario.incomingHitsPerSec = Math.max(0, v)));
  bindCheck('tft-target-is-tank', (v) => (state.carryScenario.targetIsTank = v));
  bindCheck('tft-team-sunder', (v) => (state.carryScenario.teamHasSunder = v));
  bindCheck('tft-team-shred', (v) => (state.carryScenario.teamHasShred = v));
  bindCheck('tft-team-burn', (v) => (state.carryScenario.teamHasBurn = v));
  bindCheck('tft-above-half-hp', (v) => (state.carryScenario.aboveHalfHp = v));

  // Tank scenario presets & inputs
  document.querySelectorAll('[data-tft-lobby]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const preset = TFT_LOBBY_PRESETS[btn.dataset.tftLobby];
      if (!preset) return;
      state.tankScenario = { ...state.tankScenario, ...preset };
      renderTftAll(true);
    });
  });
  bindNum('tft-incoming-dps', (v) => (state.tankScenario.incomingDps = Math.max(50, v || 700)));
  bindNum('tft-enemies-targeting', (v) => (state.tankScenario.enemiesTargeting = Math.max(1, v || 1)));
  bindNum('tft-dmg-phys', (v) => (state.tankScenario.physicalShare = Math.max(0, v)));
  bindNum('tft-dmg-magic', (v) => (state.tankScenario.magicShare = Math.max(0, v)));
  bindNum('tft-dmg-true', (v) => (state.tankScenario.trueShare = Math.max(0, v)));
  bindCheck('tft-enemy-sunder', (v) => (state.tankScenario.enemyHasSunder = v));
  bindCheck('tft-enemy-shred', (v) => (state.tankScenario.enemyHasShred = v));
  bindCheck('tft-enemy-wound', (v) => (state.tankScenario.enemyHasWound = v));
  bindCheck('tft-enemy-burn', (v) => (state.tankScenario.enemyHasBurn = v));

  // BiS panel controls & Equip delegation
  document.querySelectorAll('[data-tft-bis-view]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.bis.view = btn.dataset.tftBisView;
      syncInputsFromState();
      renderBisList(state.bis.lastResult);
    });
  });
  bindCheck('tft-bis-allow-dupes', (v) => (state.bis.allowDuplicates = v));
  bindCheck('tft-bis-role-pool', (v) => (state.bis.rolePoolOnly = v));

  $('tft-bis-list').addEventListener('click', (ev) => {
    const equipBtn = ev.target.closest('[data-tft-equip-combo]');
    if (equipBtn) {
      const ids = equipBtn.dataset.tftEquipCombo.split(',').filter(Boolean);
      equipComboRespectingLocks(ids);
      return;
    }
    const addBtn = ev.target.closest('[data-tft-add-single]');
    if (addBtn) {
      const itemId = addBtn.dataset.tftAddSingle;
      const openIdx = state.unit.items.findIndex((x) => !x);
      if (openIdx !== -1) {
        state.unit.items[openIdx] = itemId;
      } else {
        const unlockedIdx = state.unit.locked.findIndex((l) => !l);
        if (unlockedIdx !== -1) state.unit.items[unlockedIdx] = itemId;
      }
      renderTftAll(true);
    }
  });

  // TFT Armory modal events
  $('tft-btn-close-armory').addEventListener('click', closeTftArmory);
  $('tft-armory-modal').addEventListener('click', (ev) => {
    if (ev.target === $('tft-armory-modal')) closeTftArmory();
  });
  document.addEventListener('keydown', (ev) => {
    if (ev.key === 'Escape' && state.armory.open) closeTftArmory();
  });
  $('tft-armory-search').addEventListener('input', (ev) => {
    state.armory.query = ev.target.value;
    if (state.armory.query.trim() && getFilteredTftItems().length === 0 && state.armory.filter !== 'all') {
      state.armory.filter = 'all';
      renderArmoryFilters();
    }
    renderArmoryGrid();
  });
  $('tft-armory-filters').addEventListener('click', (ev) => {
    const pill = ev.target.closest('[data-tft-filter]');
    if (!pill) return;
    state.armory.filter = pill.dataset.tftFilter;
    renderArmoryFilters();
    renderArmoryGrid();
  });
  $('tft-armory-grid').addEventListener('click', (ev) => {
    const btn = ev.target.closest('[data-tft-item-id]');
    if (!btn) return;
    equipTftItem(state.armory.slotIndex, btn.dataset.tftItemId);
  });
  $('tft-armory-grid').addEventListener('mouseover', (ev) => {
    const btn = ev.target.closest('[data-tft-item-id]');
    if (!btn || btn.dataset.tftItemId === state.armory.previewItemId) return;
    state.armory.previewItemId = btn.dataset.tftItemId;
    renderArmoryPreview();
  });

  // Mark default preset active & render once on init
  $('tft-preset-apCaster').classList.add('btn-gold');
  renderTftAll(true);

  return {
    getMetaText: () =>
      `Set 19 (v${TFT_DDRAGON_VERSION}) · ${TFT_ITEMS.length} Craftable Items`,
    onShow: () => {
      renderTftAll(true);
    },
  };
}
