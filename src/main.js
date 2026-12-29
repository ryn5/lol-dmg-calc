import { ITEMS, ITEMS_BY_ID, ITEM_ICON_BASE, DDRAGON_VERSION } from './data/items.js';
import {
  ATTACKER_EFFECT_CONTROLS,
  ENEMY_EFFECT_CONTROLS,
  getDefaultEffectState,
  getActiveControlsForItems,
} from './engine/effects.js';
import { calculateAutoAttack, calculateSpell } from './engine/calculator.js';
import { rankTankItems } from './engine/tankOptimizer.js';
import {
  STAT_EQUIVALENCY_DEFS,
  STAT_AMOUNT_PRESETS,
  FEATURED_BUILD_TARGETS,
  getDefaultStatAmounts,
  calculateStatEquivalencies,
  compareBuildComponents,
} from './engine/statEquivalency.js';
import {
  ITEM_SEARCH_ALIASES,
  BUILD_PRESETS,
  DUMMY_PRESETS,
  formatItemStatLines,
} from './ui/presets.js';
import { initTftView } from './ui/tftView.js';

function createInitialState() {
  return {
    mode: 'auto', // 'auto' | 'spell'
    attacker: {
      rangeType: 'ranged',
      level: 18,
      items: ['3031', '3032', '3036', '3006', null, null],
      manual: {
        ad: 100,
        ap: 0,
        baseAs: 0.658,
        bonusAs: 0,
        lethality: 0,
        armorPenPct: 0,
        magicPenFlat: 0,
        magicPenPct: 0,
        critChance: 0,
        critDamage: 0,
        damageAmpPct: 0,
        baseHealth: 2200,
        baseMana: 1000,
        baseAdOverride: '',
      },
    },
    enemy: {
      items: ['3047', '3143', null, null, null, null],
      manual: {
        health: 2200,
        armor: 80,
        mr: 50,
        currentHpPct: 100,
      },
    },
    spell: {
      baseDamage: 250,
      adScaling: 0,
      adScalingMode: 'total', // 'total' | 'bonus'
      apScaling: 80,
      damageType: 'magic', // 'physical' | 'magic' | 'true'
      triggerItemProcs: true,
      appliesOnHit: false,
      canCrit: false,
    },
    empoweredBonus: {
      baseDamage: 0,
      adScaling: 0,
      apScaling: 0,
      damageType: 'physical',
    },
    effects: getDefaultEffectState(),
    statEquiv: {
      view: 'table', // 'table' | 'components'
      metric: 'dps', // 'dps' | 'single'
      equivBase: 'auto', // 'auto' | 'ad' | 'ap'
      preset: 'ieCompare', // 'ieCompare' | 'bigComponents' | 'perUnit' | 'custom'
      amounts: getDefaultStatAmounts(),
      targetItemId: '3031', // Infinity Edge
      compSortBy: 'goldValue', // 'goldValue' | 'damage'
    },
    tankAdvisor: {
      sortBy: 'survivability', // 'survivability' | 'goldValue'
      pool: 'tank', // 'tank' | 'components' | 'allDefensive'
      replaceSlot: 5,
      showAll: false,
    },
    armory: {
      open: false,
      target: 'attacker', // 'attacker' | 'enemy'
      slotIndex: 0,
      filter: 'all',
      query: '',
      previewItemId: null,
    },
  };
}

let state = createInitialState();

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

function itemImgHtml(item, cls = '') {
  const initials = item.name
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0])
    .join('')
    .toUpperCase();
  return `<img src="${ITEM_ICON_BASE}${item.icon}" alt="${escapeHtml(item.name)}" class="${cls}" loading="lazy" onerror="this.style.display='none';this.nextElementSibling&&(this.nextElementSibling.hidden=false);" /><span class="slot-fallback" hidden>${escapeHtml(initials)}</span>`;
}

// =========================================================================
// Armory Filter Definitions
// =========================================================================

const ATTACKER_FILTERS = [
  { id: 'all', label: 'All (198)' },
  { id: 'completed', label: 'Completed' },
  { id: 'ad', label: 'AD' },
  { id: 'ap', label: 'AP' },
  { id: 'crit', label: 'Crit' },
  { id: 'as', label: 'Attack Speed' },
  { id: 'onhit', label: 'On-Hit' },
  { id: 'armorPen', label: 'Lethality / AR Pen' },
  { id: 'magicPen', label: 'Magic Pen' },
  { id: 'tank', label: 'Tank' },
  { id: 'boots', label: 'Boots' },
  { id: 'component', label: 'Components' },
];

const ENEMY_FILTERS = [
  { id: 'tank', label: 'Tank & Defense' },
  { id: 'armor', label: 'Armor' },
  { id: 'mr', label: 'Magic Resist' },
  { id: 'health', label: 'Health' },
  { id: 'boots', label: 'Boots' },
  { id: 'all', label: 'All Items' },
];

function getFilteredArmoryItems() {
  const { filter, query } = state.armory;
  const q = query.trim().toLowerCase();

  return ITEMS.filter((item) => {
    // Filter category
    if (filter === 'completed' && item.tier !== 'completed') return false;
    if (filter === 'boots' && item.tier !== 'boots') return false;
    if (filter === 'component' && item.tier !== 'component' && item.tier !== 'starter') return false;
    if (filter === 'tank' && !item.isTank) return false;
    if (
      ['ad', 'ap', 'crit', 'as', 'onhit', 'armorPen', 'magicPen', 'armor', 'mr', 'health'].includes(
        filter
      ) &&
      !item.categories.includes(filter)
    ) {
      return false;
    }

    if (!q) return true;
    const alias = ITEM_SEARCH_ALIASES[item.id] || '';
    const haystack = `${item.name} ${item.passive} ${alias}`.toLowerCase();
    return q.split(/\s+/).every((token) => haystack.includes(token));
  });
}

// =========================================================================
// Armory Modal Rendering & Interaction
// =========================================================================

function openArmory(target, slotIndex) {
  state.armory.open = true;
  state.armory.target = target;
  state.armory.slotIndex = slotIndex;
  state.armory.query = '';
  state.armory.filter = target === 'enemy' ? 'tank' : 'completed';

  const currentId = state[target].items[slotIndex];
  state.armory.previewItemId = currentId || null;

  $('armory-title').textContent =
    target === 'enemy'
      ? `Select Enemy Tank Item — Slot ${slotIndex + 1}`
      : `Select Champion Item — Slot ${slotIndex + 1}`;
  $('armory-search').placeholder =
    target === 'enemy'
      ? "Search tank & defensive items (e.g. Randuin, Frozen Heart, Jak'Sho, Force of Nature, Steelcaps)..."
      : 'Search Summoner\'s Rift items or nicknames (e.g. IE, Rabadon, Liandry, BotRK, LDR, Sheen)...';
  $('armory-search').value = '';
  $('armory-modal').hidden = false;

  renderArmoryFilters();
  renderArmoryGrid();
  renderArmoryPreview();
  setTimeout(() => $('armory-search').focus(), 20);
}

function closeArmory() {
  state.armory.open = false;
  $('armory-modal').hidden = true;
}

function equipItem(target, slotIndex, itemId) {
  const item = ITEMS_BY_ID[itemId];
  if (!item) return;
  const list = state[target].items;

  // Enforce Summoner's Rift 1-Boots rule and Unique Completed/Legendary rule
  if (item.tier === 'boots') {
    for (let i = 0; i < 6; i += 1) {
      if (i !== slotIndex && list[i] && ITEMS_BY_ID[list[i]]?.tier === 'boots') {
        list[i] = null;
      }
    }
  } else if (item.tier === 'completed') {
    const existingIdx = list.findIndex((id, idx) => id === itemId && idx !== slotIndex);
    if (existingIdx !== -1) {
      list[existingIdx] = null;
    }
  }

  list[slotIndex] = itemId;
  closeArmory();
  renderAll();
}

function renderArmoryFilters() {
  const defs = state.armory.target === 'enemy' ? ENEMY_FILTERS : ATTACKER_FILTERS;
  const el = $('armory-filters');
  el.innerHTML = defs
    .map(
      (f) =>
        `<button type="button" class="filter-pill ${state.armory.filter === f.id ? 'active' : ''}" data-filter="${f.id}">${escapeHtml(f.label)}</button>`
    )
    .join('');
}

function renderArmoryGrid() {
  const list = getFilteredArmoryItems();
  const owned = new Set(state[state.armory.target].items.filter(Boolean));
  const el = $('armory-grid');

  if (list.length === 0) {
    el.innerHTML = `<div class="empty-state">No Summoner's Rift items match "${escapeHtml(state.armory.query)}". Try switching filter to All Items.</div>`;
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
        <button type="button" class="armory-item ${isOwned ? 'already-owned' : ''}" data-item-id="${item.id}">
          ${itemImgHtml(item)}
          <span class="armory-item-info">
            <span class="armory-item-name" title="${escapeHtml(item.name)}">${escapeHtml(item.name)}</span>
            <span class="armory-item-meta">${item.gold}g${isOwned ? ' · Equipped' : ''}</span>
          </span>
        </button>`;
    })
    .join('');
}

function renderArmoryPreview() {
  const el = $('armory-preview');
  const item = ITEMS_BY_ID[state.armory.previewItemId];
  if (!item) {
    el.innerHTML = `<p class="panel-subtitle">Hover or click any item to inspect its exact Patch 26.24 stats and active passives.</p>`;
    return;
  }

  const statLines = formatItemStatLines(item.stats);
  el.innerHTML = `
    <div class="preview-head">
      ${itemImgHtml(item)}
      <div>
        <h4 class="preview-title">${escapeHtml(item.name)}</h4>
        <div class="gold-readout">${item.gold}g · ${escapeHtml(item.tier)}</div>
      </div>
    </div>
    <div class="preview-stats">
      ${statLines.length ? statLines.map((l) => `<div>${escapeHtml(l)}</div>`).join('') : '<div class="panel-subtitle">Passive / utility item</div>'}
    </div>
    ${item.passive ? `<div class="preview-passive">${escapeHtml(item.passive)}</div>` : ''}
  `;
}

// =========================================================================
// Render Slots & Dynamic Equipped Item Effects
// =========================================================================

function renderItemSlots(target) {
  const slotsEl = $(`${target}-slots`);
  const tagsEl = $(`${target}-equipped-tags`);
  const countEl = $(`${target}-item-count`);
  const items = state[target].items;
  const filled = items.filter(Boolean);
  countEl.textContent = String(filled.length);

  slotsEl.innerHTML = items
    .map((id, idx) => {
      const item = id ? ITEMS_BY_ID[id] : null;
      if (!item) {
        return `
          <button type="button" class="item-slot" data-target="${target}" data-slot="${idx}" title="Add item to slot ${idx + 1}" aria-label="Empty ${target} item slot ${idx + 1}">
            <span class="slot-plus">+</span>
          </button>`;
      }
      return `
        <div class="item-slot filled" role="listitem" data-target="${target}" data-slot="${idx}" title="${escapeHtml(item.name)} (${item.gold}g)${item.passive ? ' — ' + escapeHtml(item.passive) : ''}">
          ${itemImgHtml(item)}
          <button type="button" class="slot-remove" data-remove-target="${target}" data-remove-slot="${idx}" aria-label="Remove ${escapeHtml(item.name)}" title="Remove">×</button>
        </div>`;
    })
    .join('');

  tagsEl.innerHTML = filled
    .map((id) => {
      const item = ITEMS_BY_ID[id];
      return `<span class="equipped-tag"><strong>${escapeHtml(item.name)}</strong></span>`;
    })
    .join('');
}

const renderedEffectSig = { attacker: '', enemy: '' };

function renderEffectControls(target, passiveNotes) {
  const section = $(`${target}-effects-section`);
  const controlsEl = $(`${target}-effects-controls`);
  const notesEl = $(`${target}-passive-notes`);
  const map = target === 'attacker' ? ATTACKER_EFFECT_CONTROLS : ENEMY_EFFECT_CONTROLS;
  const groups = getActiveControlsForItems(state[target].items, map);

  const hasControls = groups.length > 0;
  const hasNotes = passiveNotes.length > 0;
  section.hidden = !hasControls && !hasNotes;

  controlsEl.hidden = !hasControls;
  const sig = groups.map((g) => g.itemId).join(',');

  if (renderedEffectSig[target] !== sig) {
    renderedEffectSig[target] = sig;
    controlsEl.innerHTML = groups
      .map(({ itemId, controls }) => {
        const item = ITEMS_BY_ID[itemId];
        const rows = controls
          .map((ctrl) => {
            const val = state.effects[ctrl.key];
            if (ctrl.type === 'toggle') {
              return `
                <label class="effect-control-row" style="cursor:pointer;">
                  <span>${escapeHtml(ctrl.label)}</span>
                  <input type="checkbox" data-effect-key="${ctrl.key}" ${val ? 'checked' : ''} />
                </label>`;
            }
            return `
              <div class="effect-slider-row">
                <div class="effect-slider-top">
                  <span>${escapeHtml(ctrl.label)}</span>
                  <span class="effect-slider-val" data-effect-val="${ctrl.key}" data-unit="${escapeHtml(ctrl.unit || '')}">${val}${escapeHtml(ctrl.unit || '')}</span>
                </div>
                <input type="range" data-effect-key="${ctrl.key}" min="${ctrl.min}" max="${ctrl.max}" step="${ctrl.step}" value="${val}" />
              </div>`;
          })
          .join('');

        return `
          <div class="effect-item-group">
            <div class="effect-item-header">
              <img src="${ITEM_ICON_BASE}${item.icon}" alt="" />
              <span>${escapeHtml(item.name)}</span>
            </div>
            ${rows}
          </div>`;
      })
      .join('');
  } else if (hasControls) {
    // Sync slider labels & control values in-place without breaking active drag focus
    controlsEl.querySelectorAll('[data-effect-key]').forEach((input) => {
      const key = input.dataset.effectKey;
      const val = state.effects[key];
      if (input.type === 'checkbox') {
        input.checked = !!val;
      } else {
        if (document.activeElement !== input) input.value = val;
        const valEl = controlsEl.querySelector(`[data-effect-val="${key}"]`);
        if (valEl) valEl.textContent = `${val}${valEl.dataset.unit || ''}`;
      }
    });
  }

  notesEl.innerHTML = passiveNotes
    .map((n) => `<div class="passive-note ${target === 'enemy' ? 'enemy-note' : ''}">${escapeHtml(n)}</div>`)
    .join('');
}

// =========================================================================
// Sync Form Inputs & Render Calculation Output
// =========================================================================

function syncInputsFromState() {
  // Range toggle
  $('range-melee').classList.toggle('active', state.attacker.rangeType === 'melee');
  $('range-ranged').classList.toggle('active', state.attacker.rangeType === 'ranged');
  $('attacker-level').value = state.attacker.level;

  // Attacker manual stats
  const m = state.attacker.manual;
  $('stat-ad').value = m.ad;
  $('stat-ap').value = m.ap;
  $('stat-base-as').value = m.baseAs;
  $('stat-bonus-as').value = m.bonusAs;
  $('stat-lethality').value = m.lethality;
  $('stat-armor-pen').value = m.armorPenPct;
  $('stat-mpen-flat').value = m.magicPenFlat;
  $('stat-mpen-pct').value = m.magicPenPct;
  $('stat-crit-chance').value = m.critChance;
  $('stat-crit-damage').value = m.critDamage;
  $('stat-dmg-amp').value = m.damageAmpPct;
  $('stat-base-hp').value = m.baseHealth;
  $('stat-base-mana').value = m.baseMana;
  $('stat-base-ad-override').value = m.baseAdOverride;

  // Enemy manual stats
  const e = state.enemy.manual;
  $('enemy-hp').value = e.health;
  $('enemy-armor').value = e.armor;
  $('enemy-mr').value = e.mr;
  $('enemy-cur-hp-pct').value = e.currentHpPct;

  // Mode & Spell config
  const isAuto = state.mode === 'auto';
  $('tab-auto').classList.toggle('active', isAuto);
  $('tab-auto').setAttribute('aria-selected', String(isAuto));
  $('tab-spell').classList.toggle('active', !isAuto);
  $('tab-spell').setAttribute('aria-selected', String(!isAuto));
  $('spell-config-panel').hidden = isAuto;
  $('aa-bonus-panel').hidden = !isAuto;

  $('spell-base').value = state.spell.baseDamage;
  $('spell-ad-scaling').value = state.spell.adScaling;
  $('spell-ap-scaling').value = state.spell.apScaling;
  $('btn-ad-scaling-mode').textContent =
    state.spell.adScalingMode === 'bonus' ? 'Bonus AD' : 'Total AD';
  $('spell-procs').checked = state.spell.triggerItemProcs;
  $('spell-onhit').checked = state.spell.appliesOnHit;
  $('spell-crit').checked = state.spell.canCrit;

  document.querySelectorAll('[data-type]').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.type === state.spell.damageType);
  });

  $('aa-bonus-base').value = state.empoweredBonus.baseDamage;
  $('aa-bonus-ad').value = state.empoweredBonus.adScaling;
  $('aa-bonus-ap').value = state.empoweredBonus.apScaling;
  document.querySelectorAll('[data-aa-type]').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.aaType === state.empoweredBonus.damageType);
  });
}

function renderDamageSplit(physical, magic, trueDmg) {
  const total = physical + magic + trueDmg;
  const pPct = total > 0 ? (physical / total) * 100 : 0;
  const mPct = total > 0 ? (magic / total) * 100 : 0;
  const tPct = total > 0 ? (trueDmg / total) * 100 : 0;

  $('damage-split-container').innerHTML = `
    <div class="split-bar" role="img" aria-label="Damage composition: ${fmt(pPct, 0)}% physical, ${fmt(mPct, 0)}% magic, ${fmt(tPct, 0)}% true">
      <div class="split-seg-phys" style="width:${pPct}%"></div>
      <div class="split-seg-magic" style="width:${mPct}%"></div>
      <div class="split-seg-true" style="width:${tPct}%"></div>
    </div>
    <div class="split-legend">
      <span class="legend-item"><span class="legend-dot" style="background:var(--dmg-physical)"></span>Physical: <strong class="mono">${fmt(physical)}</strong> (${fmt(pPct, 0)}%)</span>
      <span class="legend-item"><span class="legend-dot" style="background:var(--dmg-magic)"></span>Magic: <strong class="mono">${fmt(magic)}</strong> (${fmt(mPct, 0)}%)</span>
      <span class="legend-item"><span class="legend-dot" style="background:var(--dmg-true)"></span>True: <strong class="mono">${fmt(trueDmg)}</strong> (${fmt(tPct, 0)}%)</span>
    </div>
  `;
}

function renderBreakdownRows(lines) {
  const tbody = $('breakdown-tbody');
  if (!lines || lines.length === 0) {
    tbody.innerHTML = `<tr><td colspan="5" style="text-align:center;color:var(--ink-muted);padding:16px;">No damage dealt</td></tr>`;
    return;
  }

  tbody.innerHTML = lines
    .map((line) => {
      const ampStr =
        Math.abs(line.ampMult - 1) > 0.0005
          ? `×${line.ampMult.toFixed(2)}`
          : '—';
      const extraBadges = line.enemyReductions?.length
        ? ` · ${line.enemyReductions.join(', ')}`
        : '';
      return `
        <tr>
          <td>
            <span class="line-name">${escapeHtml(line.name)}</span>
            <span class="line-formula">${escapeHtml(line.formula || '')}${escapeHtml(extraBadges)}</span>
          </td>
          <td><span class="type-chip ${line.type}">${line.type}</span></td>
          <td class="num">${fmt(line.raw)}</td>
          <td class="num" style="color:var(--gold);">${ampStr}</td>
          <td class="num" style="font-weight:600;color:var(--dmg-${line.type});">${fmt(line.postMit)}</td>
        </tr>`;
    })
    .join('');
}

function renderResistPipeline(enemyStats) {
  const ar = enemyStats.armorMit;
  const mr = enemyStats.mrMit;

  const formatSteps = (m, flatLabel) => {
    const parts = [`${fmt(m.base, 0)} base`];
    if (m.flatReduction > 0) parts.push(`-${fmt(m.flatReduction, 0)} shred`);
    if (m.pctReduction > 0) parts.push(`-${fmt(m.pctReduction * 100, 1)}% shred`);
    if (m.pctPen > 0) parts.push(`-${fmt(m.pctPen * 100, 1)}% pen`);
    if (m.flatPen > 0) parts.push(`-${fmt(m.flatPen, 0)} ${flatLabel}`);
    parts.push(`= ${fmt(m.effective, 1)} eff`);
    return parts.join(' → ');
  };

  $('resist-pipeline').innerHTML = `
    <div class="resist-card">
      <div class="resist-card-top">
        <span style="color:var(--stat-armor);font-weight:600;">Effective Armor</span>
        <strong>${fmt(ar.effective, 1)} <span style="font-size:0.72rem;color:var(--ink-secondary);font-weight:400;">(${fmt(ar.multiplier * 100, 1)}% taken)</span></strong>
      </div>
      <div class="resist-steps">${escapeHtml(formatSteps(ar, 'lethality'))}</div>
    </div>
    <div class="resist-card">
      <div class="resist-card-top">
        <span style="color:var(--dmg-magic);font-weight:600;">Effective Magic Resist</span>
        <strong>${fmt(mr.effective, 1)} <span style="font-size:0.72rem;color:var(--ink-secondary);font-weight:400;">(${fmt(mr.multiplier * 100, 1)}% taken)</span></strong>
      </div>
      <div class="resist-steps">${escapeHtml(formatSteps(mr, 'flat pen'))}</div>
    </div>
  `;
}

function renderAlerts(result) {
  const alerts = [];
  const enemy = result.enemyStats;
  const summary = result.mode === 'auto' ? result.nonCrit : result.combined;

  if (result.blockedBySpellShield) {
    alerts.push({
      cls: 'alert-shield',
      text: 'Blocked by Enemy Spell Shield (Annul) — spell deals 0 damage. Toggle off Enemy Spell Shield to calculate damage.',
    });
  } else {
    if (summary.collectorExecuted) {
      alerts.push({
        cls: 'alert-execute',
        text: `The Collector EXECUTES target (<5% HP threshold), adding +${fmt(summary.collectorBonusDamage)} execute true damage!`,
      });
    }
    if (summary.kaenicAbsorbed > 0) {
      alerts.push({
        cls: 'alert-shield',
        text: `Enemy Kaenic Rookern shield (${fmt(enemy.kaenicShield, 0)} max) absorbs ${fmt(summary.kaenicAbsorbed)} magic damage (${fmt(summary.hpDamageTotal)} HP damage after shield).`,
      });
    }
    if (summary.deathsDanceStaggered > 0) {
      alerts.push({
        cls: '',
        text: `Enemy Death's Dance staggers ${fmt(summary.deathsDanceStaggered)} damage into a 3s true bleed (Immediate hit: ${fmt(summary.immediateDamage)} · Full 3s total: ${fmt(summary.hpDamageTotal)}).`,
      });
    }
    if (result.mode === 'auto' && enemy.thornsReflect > 0) {
      alerts.push({
        cls: '',
        text: `Enemy Thorns reflects ${fmt(enemy.thornsReflect)} pre-mitigation magic damage back per auto attack and inflicts 40% Grievous Wounds.`,
      });
    }
    if (
      result.mode === 'spell' &&
      result.attackerStats.uniqueIds.has('4646') &&
      !result.burnAndDelayed.lines.some((l) => l.name.includes('Stormsurge'))
    ) {
      alerts.push({
        cls: '',
        text: `Stormsurge Squall did not trigger (requires ≥25% target max HP = ${fmt(enemy.totalMaxHealth * 0.25)} damage; spell dealt ${fmt(result.combined.total)}). Toggle "Force Squall" to preview.`,
      });
    }
  }

  $('combat-alerts').innerHTML = alerts
    .map((a) => `<div class="alert-banner ${a.cls}">${escapeHtml(a.text)}</div>`)
    .join('');
}

function renderCalculation() {
  const result =
    state.mode === 'auto'
      ? calculateAutoAttack({
          attacker: state.attacker,
          enemy: state.enemy,
          effectState: state.effects,
          empoweredBonus: state.empoweredBonus,
        })
      : calculateSpell({
          attacker: state.attacker,
          enemy: state.enemy,
          spell: state.spell,
          effectState: state.effects,
        });

  const a = result.attackerStats;
  const e = result.enemyStats;

  // Update Attacker Total Badges
  $('attacker-gold').textContent = `${a.gold.toLocaleString()}g`;
  $('total-ad').textContent = `${fmt(a.totalAd, 1)} AD`;
  $('total-ap').textContent = `${fmt(a.totalAp, 1)} AP${a.rabadonBonusAp > 0 ? ' (×1.3)' : ''}`;
  const effAs =
    state.mode === 'auto'
      ? result.dps.effectiveAttackSpeed
      : Math.min(3.0, Math.max(0.2, e.hasFrozenHeart ? a.rawAttackSpeed * 0.8 : a.rawAttackSpeed));
  $('total-as').textContent = `${effAs.toFixed(2)}/s`;
  $('total-as').title = `Total Bonus AS: ${fmt(a.totalBonusAs, 0)}%`;
  $('total-lethality').textContent = fmt(a.totalLethality, 0);
  $('total-armor-pen').textContent = `${fmt(a.armorPenPct * 100, 1)}%`;
  $('total-mpen-flat').textContent = fmt(a.totalMagicPenFlat, 0);
  $('total-mpen-pct').textContent = `${fmt(a.magicPenPct * 100, 1)}%`;
  $('total-crit-chance').textContent = `${fmt(a.totalCritChance, 0)}%`;
  $('total-crit-damage').textContent = `${fmt(a.critMultiplier * 100, 0)}%`;
  $('total-dmg-amp').textContent = `${a.damageAmpPct >= 0 ? '+' : ''}${fmt(a.damageAmpPct, 1)}%`;
  $('total-attacker-hp').textContent = `${fmt(a.totalMaxHealth, 0)} HP`;
  $('total-attacker-mana').textContent = `${fmt(a.totalMaxMana, 0)} MP`;
  $('effective-base-ad').textContent = `${fmt(a.baseAd, 0)} base AD`;

  // Update Enemy Total Badges
  $('enemy-gold').textContent = `${e.gold.toLocaleString()}g`;
  $('total-enemy-hp').textContent = `${fmt(e.totalMaxHealth, 0)} HP${e.bonusHealth > 0 ? ` (+${fmt(e.bonusHealth, 0)} bonus)` : ''}`;
  $('total-enemy-armor').textContent = `${fmt(e.totalArmor, 0)} → ${fmt(e.armorMit.effective, 0)}`;
  $('total-enemy-mr').textContent = `${fmt(e.totalMr, 0)} → ${fmt(e.mrMit.effective, 0)}`;
  $('enemy-cur-hp-readout').textContent = `${e.currentHpPct}% (${fmt(e.currentHealth, 0)} HP)`;
  $('enemy-hp-fill').style.width = `${e.currentHpPct}%`;

  $('enemy-ehp-summary').innerHTML = `
    <div class="mini-stat">
      <span class="mini-stat-label">Effective Phys HP</span>
      <span class="mini-stat-value" style="color:var(--stat-armor);">${fmt(e.effectivePhysicalHp, 0)}</span>
      <span class="mini-stat-hint">${fmt(e.armorMit.reductionPct, 1)}% phys reduction</span>
    </div>
    <div class="mini-stat">
      <span class="mini-stat-label">Effective Magic HP</span>
      <span class="mini-stat-value" style="color:var(--dmg-magic);">${fmt(e.effectiveMagicHp, 0)}</span>
      <span class="mini-stat-hint">${fmt(e.mrMit.reductionPct, 1)}% magic reduction</span>
    </div>
  `;

  // Render dynamic item effect panels
  renderEffectControls('attacker', a.passiveNotes);
  renderEffectControls('enemy', e.passiveNotes);

  // Render Center Hero Output
  const heroEl = $('hero-output-container');
  if (result.mode === 'auto') {
    const exp = result.expected;
    const dps = result.dps;
    const sim = result.killSimulation;

    heroEl.innerHTML = `
      <div class="hero-metrics">
        <div class="metric-card primary-highlight">
          <span class="metric-label">Expected Single Auto Attack</span>
          <span class="metric-value is-physical" id="output-single-aa">${fmt(exp.total)}</span>
          <div class="metric-sub">
            <span><strong>${fmt(exp.percentMaxHp, 1)}%</strong> enemy max HP</span>
            <span>Crit: <strong>${fmt(exp.critChance, 0)}%</strong> (${fmt(exp.effectiveCritMult * 100, 0)}%)</span>
          </div>
        </div>

        <div class="metric-card primary-highlight">
          <span class="metric-label">Continuous Auto Attack DPS</span>
          <span class="metric-value is-gold" id="output-dps">${fmt(dps.total)}</span>
          <div class="metric-sub">
            <span><strong>${dps.effectiveAttackSpeed.toFixed(2)}</strong>/s${dps.attackSpeedCapped ? ' (capped)' : ''}${e.hasFrozenHeart ? ' (crippled)' : ''}</span>
            <span><strong>${fmt(dps.avgDamagePerAuto)}</strong> sustained/AA</span>
          </div>
        </div>
      </div>

      <div class="sub-metrics-strip" style="margin-top:10px;">
        <div class="mini-stat">
          <span class="mini-stat-label">Non-Crit Hit</span>
          <span class="mini-stat-value" id="output-noncrit">${fmt(result.nonCrit.total)}</span>
          <span class="mini-stat-hint">${fmt(result.nonCrit.percentMaxHp, 1)}% max HP</span>
        </div>
        <div class="mini-stat">
          <span class="mini-stat-label">Critical Strike Hit</span>
          <span class="mini-stat-value" style="color:var(--stat-crit);" id="output-crit">${fmt(result.crit.total)}</span>
          <span class="mini-stat-hint">${e.hasRanduins ? "Randuin's -30% applied" : `${fmt(a.critMultiplier * 100, 0)}% crit dmg`}</span>
        </div>
        <div class="mini-stat">
          <span class="mini-stat-label">100%→0% Kill Sim</span>
          <span class="mini-stat-value" id="output-ttk">${sim.killed ? `${sim.timeToKill.toFixed(2)}s` : '>250 AAs'}</span>
          <span class="mini-stat-hint">${sim.killed ? `${sim.autosToKill} autos · ${fmt(sim.averageKillDps)} avg DPS` : 'Target survives'}</span>
        </div>
      </div>
    `;

    renderDamageSplit(exp.physical, exp.magic, exp.trueDmg);
    const showingCrit = a.totalCritChance >= 100;
    $('breakdown-heading').textContent = showingCrit
      ? 'Single Auto Attack Breakdown (100% Crit)'
      : 'Single Auto Attack Breakdown (Non-Crit Hit)';
    $('breakdown-subtitle').textContent = dps.phantomHitActive
      ? "Guinsoo's Phantom Hit active in DPS (×1.33 on-hits)"
      : 'Includes active Spellblade / Energized / On-Hit procs';
    renderBreakdownRows(showingCrit ? result.crit.lines : result.nonCrit.lines);
  } else {
    const comb = result.combined;
    const imm = result.immediate;
    const dot = result.burnAndDelayed;
    const typeClass =
      state.spell.damageType === 'magic'
        ? 'is-magic'
        : state.spell.damageType === 'physical'
        ? 'is-physical'
        : 'is-gold';

    heroEl.innerHTML = `
      <div class="hero-metrics">
        <div class="metric-card primary-highlight">
          <span class="metric-label">Total Spell Damage</span>
          <span class="metric-value ${typeClass}" id="output-spell-total">${fmt(comb.total)}</span>
          <div class="metric-sub">
            <span><strong>${fmt(comb.percentMaxHp, 1)}%</strong> enemy max HP</span>
            <span>Pre-mit: <strong>${fmt(comb.preMitTotal)}</strong></span>
          </div>
        </div>

        <div class="metric-card">
          <span class="metric-label">${dot.total > 0 ? 'Immediate vs Burns / Procs' : 'Immediate Spell Hit'}</span>
          <span class="metric-value" id="output-spell-immediate">${fmt(imm.total)}</span>
          <div class="metric-sub">
            ${
              dot.total > 0
                ? `<span>Burns / Delayed: <strong style="color:var(--dmg-magic);">+${fmt(dot.total)}</strong></span>`
                : `<span>Damage Type: <strong>${state.spell.damageType.toUpperCase()}</strong></span>`
            }
          </div>
        </div>
      </div>
    `;

    renderDamageSplit(comb.physical, comb.magic, comb.trueDmg);
    $('breakdown-heading').textContent = 'Spell & Item Proc Breakdown';
    $('breakdown-subtitle').textContent =
      dot.total > 0 ? 'Includes immediate cast + burn / delayed procs' : 'Single spell instance';
    renderBreakdownRows(comb.lines);
  }

  renderAlerts(result);
  renderResistPipeline(e);
  renderStatEquivalencies();
  renderTankAdvisor();
}

let equivTableInitialized = false;

function populateBuildTargetDropdown() {
  const sel = $('stat-equiv-target-item');
  if (!sel) return;

  const featuredIds = new Set(FEATURED_BUILD_TARGETS);
  const featuredOptions = FEATURED_BUILD_TARGETS.map((id) => ITEMS_BY_ID[id])
    .filter((it) => it && it.from && it.from.length > 0)
    .map((it) => `<option value="${it.id}">${escapeHtml(it.name)} (${it.gold}g)</option>`)
    .join('');

  const otherCompleted = ITEMS.filter(
    (it) =>
      it.tier === 'completed' &&
      !featuredIds.has(it.id) &&
      it.from &&
      it.from.length > 0 &&
      (it.categories.includes('ad') ||
        it.categories.includes('ap') ||
        it.categories.includes('crit') ||
        it.categories.includes('as') ||
        it.categories.includes('armorPen') ||
        it.categories.includes('magicPen') ||
        it.categories.includes('onhit'))
  )
    .sort((a, b) => a.name.localeCompare(b.name))
    .map((it) => `<option value="${it.id}">${escapeHtml(it.name)} (${it.gold}g)</option>`)
    .join('');

  sel.innerHTML = `
    <optgroup label="Popular Build Paths">
      ${featuredOptions}
    </optgroup>
    <optgroup label="General Comparison">
      <option value="all">All Offensive Components</option>
    </optgroup>
    <optgroup label="Other Completed Items">
      ${otherCompleted}
    </optgroup>
  `;
  sel.value = state.statEquiv.targetItemId;
}

function ensureStatEquivTableRows() {
  if (equivTableInitialized) return;
  equivTableInitialized = true;
  const tbody = $('stat-equiv-tbody');
  tbody.innerHTML = STAT_EQUIVALENCY_DEFS.map(
    (def) => `
      <tr class="equiv-row" data-equiv-row="${def.key}">
        <td>
          <span class="equiv-stat-name"><span class="equiv-dot ${def.accent}"></span>${escapeHtml(def.label)}</span>
          <span class="equiv-ref-sub" data-equiv-sub="${def.key}">${escapeHtml(def.componentRef)}</span>
        </td>
        <td class="num">
          <span class="equiv-amt-wrap ${def.unit ? 'has-unit' : ''}">
            <input
              type="number"
              class="equiv-amt-input"
              id="equiv-amt-${def.key}"
              data-equiv-amt="${def.key}"
              min="${def.min}"
              step="${def.step}"
              value="${state.statEquiv.amounts[def.key]}"
              aria-label="${escapeHtml(def.label)} test amount"
            />
            ${def.unit ? `<span class="equiv-amt-unit">${def.unit}</span>` : ''}
          </span>
        </td>
        <td class="num equiv-gain-cell">
          <span class="equiv-gain-val" data-equiv-gain="${def.key}">+0.000%</span>
          <div class="equiv-bar-track" aria-hidden="true">
            <div class="equiv-bar-fill" data-equiv-bar="${def.key}" style="width:0%"></div>
          </div>
        </td>
        <td class="num equiv-ref-val" data-equiv-ref="${def.key}">—</td>
        <td class="num equiv-gold-val" data-equiv-gold="${def.key}">—</td>
      </tr>`
  ).join('');
}

function renderStatEquivalencies() {
  const eq = state.statEquiv;
  const isTable = eq.view === 'table';
  const isAuto = state.mode === 'auto';

  // Sync tab & toolbar active states
  $('stat-equiv-tab-table').classList.toggle('active', isTable);
  $('stat-equiv-tab-table').setAttribute('aria-selected', String(isTable));
  $('stat-equiv-tab-components').classList.toggle('active', !isTable);
  $('stat-equiv-tab-components').setAttribute('aria-selected', String(!isTable));

  $('stat-equiv-table-controls').hidden = !isTable;
  $('stat-equiv-comp-controls').hidden = isTable;
  $('stat-equiv-table-panel').hidden = !isTable;
  $('stat-equiv-comp-panel').hidden = isTable;
  $('stat-equiv-metric-wrap').hidden = !isAuto;

  document.querySelectorAll('[data-equiv-metric]').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.equivMetric === eq.metric);
  });
  document.querySelectorAll('[data-equiv-preset]').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.equivPreset === eq.preset);
  });
  document.querySelectorAll('[data-equiv-base]').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.equivBase === eq.equivBase);
  });
  document.querySelectorAll('[data-comp-sort]').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.compSort === eq.compSortBy);
  });

  const metricLabel = !isAuto
    ? 'Total Spell Dmg'
    : eq.metric === 'single'
    ? 'Expected Auto Hit'
    : 'Continuous DPS';

  if (isTable) {
    ensureStatEquivTableRows();
    const data = calculateStatEquivalencies({
      mode: state.mode,
      metric: eq.metric,
      attacker: state.attacker,
      enemy: state.enemy,
      spell: state.spell,
      effectState: state.effects,
      empoweredBonus: state.empoweredBonus,
      amounts: eq.amounts,
      equivBase: eq.equivBase,
    });

    const unitSuffix = !isAuto ? ' dmg' : eq.metric === 'single' ? ' dmg' : ' DPS';
    $('stat-equiv-context').textContent = `Marginal ${metricLabel} gain · Baseline: ${fmt(data.baseValue, 1)}${unitSuffix}`;
    $('stat-equiv-col-ref').textContent = `${data.refLabel} Equiv`;

    for (const row of data.rows) {
      const tr = document.querySelector(`[data-equiv-row="${row.key}"]`);
      if (!tr) continue;

      const isZero = row.gainPct <= 0.0005;
      const isBest = !isZero && data.maxGainPct > 0 && Math.abs(row.gainPct - data.maxGainPct) < 0.0005;
      tr.classList.toggle('is-zero', isZero);
      tr.classList.toggle('is-best', isBest);

      const input = $(`equiv-amt-${row.key}`);
      if (input && document.activeElement !== input) {
        input.value = String(row.amount);
      }

      const subEl = tr.querySelector(`[data-equiv-sub="${row.key}"]`);
      if (subEl) {
        subEl.textContent = row.statusNote || row.componentRef;
        subEl.classList.toggle('is-note', Boolean(row.statusNote));
      }

      const gainEl = tr.querySelector(`[data-equiv-gain="${row.key}"]`);
      if (gainEl) {
        const sign = row.gainPct > 0.0005 ? '+' : '';
        gainEl.textContent = `${sign}${row.gainPct.toFixed(3)}%`;
        gainEl.title = `${row.gainRaw >= 0 ? '+' : ''}${fmt(row.gainRaw, 1)}${unitSuffix} (${fmt(data.baseValue, 1)} → ${fmt(row.afterValue, 1)})`;
      }

      const barEl = tr.querySelector(`[data-equiv-bar="${row.key}"]`);
      if (barEl) {
        const widthPct = data.maxGainPct > 0 && row.gainPct > 0 ? Math.min(100, (row.gainPct / data.maxGainPct) * 100) : 0;
        barEl.style.width = `${widthPct.toFixed(1)}%`;
      }

      const refEl = tr.querySelector(`[data-equiv-ref="${row.key}"]`);
      if (refEl) {
        if (row.equivUnits > 0.005) {
          refEl.textContent = `${fmt(row.equivUnits, 1)} ${data.refLabel}`;
          refEl.title = `1${row.unit} ${row.shortLabel} = ${row.equivPer1Unit.toFixed(2)} ${data.refLabel}`;
        } else {
          refEl.textContent = '—';
          refEl.title = '';
        }
      }

      const goldEl = tr.querySelector(`[data-equiv-gold="${row.key}"]`);
      if (goldEl) {
        const isTopGold =
          row.gainPctPer1kGold &&
          data.maxGoldEff > 0 &&
          Math.abs(row.gainPctPer1kGold - data.maxGoldEff) < 0.001;
        goldEl.classList.toggle('is-top-gold', Boolean(isTopGold));
        if (row.gainPctPer1kGold !== null && row.gainPct > 0.0005) {
          goldEl.textContent = `+${row.gainPctPer1kGold.toFixed(2)}%`;
          goldEl.title = `Est. stat gold: ~${Math.round(row.estGold)}g (+${row.gainPctPer1kGold.toFixed(2)}% per 1,000g)`;
        } else {
          goldEl.textContent = '—';
          goldEl.title = row.estGold ? `Est. stat gold: ~${Math.round(row.estGold)}g` : 'Passive / non-purchasable stat';
        }
      }
    }
    return;
  }

  // View 2: Component Buy Order
  const compData = compareBuildComponents({
    mode: state.mode,
    metric: eq.metric,
    attacker: state.attacker,
    enemy: state.enemy,
    spell: state.spell,
    effectState: state.effects,
    empoweredBonus: state.empoweredBonus,
    targetItemId: eq.targetItemId,
    sortBy: eq.compSortBy,
  });

  const targetSel = $('stat-equiv-target-item');
  if (targetSel && targetSel.value !== eq.targetItemId) {
    targetSel.value = eq.targetItemId;
  }

  const targetDesc = compData.isAll
    ? 'All offensive components'
    : `${compData.targetItem?.name || 'Item'} recipe`;
  $('stat-equiv-context').textContent = `${targetDesc} · ranked by ${
    eq.compSortBy === 'goldValue' ? 'gold efficiency (%/1k g)' : 'raw % gain'
  } for ${metricLabel}${compData.isFull ? ' (6/6 full — stats simulated)' : ''}`;

  const listEl = $('stat-equiv-comp-list');
  const displayRows = compData.isAll ? compData.results.slice(0, 12) : compData.results;
  const rawSuffix = !isAuto ? ' dmg' : eq.metric === 'single' ? '/AA' : ' DPS';

  if (!displayRows.length) {
    listEl.innerHTML = `<div class="panel-subtitle" style="padding:10px 0;">No recipe components available for this item.</div>`;
    return;
  }

  listEl.innerHTML = displayRows
    .map((entry, idx) => {
      const { item, summary, gainRaw, gainPct, gainPctPer1kGold, targetSlot } = entry;
      const isTop = idx === 0 && gainPct > 0;
      const sign = gainPct > 0 ? '+' : '';
      const rawSign = gainRaw > 0 ? '+' : '';
      const actionHtml =
        targetSlot !== -1
          ? `<button type="button" class="btn ${isTop ? 'btn-gold' : ''} advisor-equip-btn" data-equip-comp="${item.id}" data-equip-comp-slot="${targetSlot}">Equip</button>`
          : `<span class="panel-subtitle" style="padding:0 4px;">Full</span>`;

      return `
        <div class="advisor-row ${isTop ? 'top-pick' : ''}">
          <span class="advisor-rank">#${idx + 1}</span>
          <img src="${ITEM_ICON_BASE}${item.icon}" alt="${escapeHtml(item.name)}" class="advisor-icon" loading="lazy" />
          <div class="advisor-item-meta">
            <span class="advisor-item-name" title="${escapeHtml(item.name)}">${escapeHtml(item.name)} <span class="gold-readout" style="font-size:0.71rem;">${item.gold}g</span></span>
            <span class="advisor-item-sub" title="${escapeHtml(item.passive || summary)}">${escapeHtml(summary)}</span>
          </div>
          <div class="advisor-metric-col">
            <span class="advisor-metric-main">${rawSign}${fmt(gainRaw, 1)}${rawSuffix}</span>
            <span class="advisor-metric-sub">→ ${fmt(entry.afterValue, 1)}${rawSuffix}</span>
          </div>
          <div class="advisor-gain-col">
            <span class="advisor-gain-pct">${eq.compSortBy === 'goldValue' ? `${sign}${gainPctPer1kGold.toFixed(2)}%/1k` : `${sign}${gainPct.toFixed(3)}%`}</span>
            <span class="advisor-gain-gold">${eq.compSortBy === 'goldValue' ? `${sign}${gainPct.toFixed(3)}% total` : `${sign}${gainPctPer1kGold.toFixed(2)}%/1k g`}</span>
          </div>
          ${actionHtml}
        </div>`;
    })
    .join('');
}

function renderTankAdvisor() {
  const { sortBy, pool, replaceSlot, showAll } = state.tankAdvisor;
  const ranking = rankTankItems({
    mode: state.mode,
    attacker: state.attacker,
    enemy: state.enemy,
    spell: state.spell,
    effectState: state.effects,
    empoweredBonus: state.empoweredBonus,
    pool,
    sortBy,
    replaceSlot,
    limit: showAll ? 0 : 6,
  });

  // Update toolbar active states
  document.querySelectorAll('[data-tank-sort]').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.tankSort === sortBy);
  });
  document.querySelectorAll('[data-tank-pool]').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.tankPool === pool);
  });

  const slotWrap = $('tank-replace-slot-wrap');
  slotWrap.hidden = !ranking.isFull;
  if (ranking.isFull) {
    $('tank-replace-slot').value = String(ranking.targetSlot);
  }

  const ctx = $('tank-advisor-context');
  const metricDesc =
    state.mode === 'auto' ? 'by Time-to-Kill vs continuous AAs' : 'by Casts-to-Kill vs this spell';
  if (ranking.isFull) {
    const curName = ITEMS_BY_ID[ranking.replacedItemId]?.name || `Slot ${ranking.targetSlot + 1}`;
    ctx.textContent = `6/6 full · comparing replacements for ${curName} (${metricDesc})`;
  } else {
    ctx.textContent = `Next open Target Dummy slot (#${ranking.targetSlot + 1}) · ${metricDesc}`;
  }

  const listEl = $('tank-advisor-list');
  if (!ranking.results.length) {
    listEl.innerHTML = `<div class="panel-subtitle" style="padding:10px 0;">No remaining candidate tank items in this filter.</div>`;
    return;
  }

  const rowsHtml = ranking.results
    .map((entry, idx) => {
      const { item, summary, survGainPct, survGainPer1kGold, after, before, isCurrentlyEquippedInSlot } =
        entry;
      const isTop = idx === 0;
      const gainSign = survGainPct >= 0 ? '+' : '';
      const valSign = survGainPer1kGold >= 0 ? '+' : '';

      let metricMain = '';
      let metricSub = '';
      if (state.mode === 'auto') {
        const ttkDelta = after.continuousTtk - before.continuousTtk;
        metricMain = `${after.continuousTtk.toFixed(1)}s TTK`;
        metricSub = `${ttkDelta >= 0 ? '+' : ''}${ttkDelta.toFixed(1)}s · ${fmt(after.dps)} DPS`;
      } else {
        metricMain = `${after.castsToKill.toFixed(1)} casts`;
        metricSub = `${fmt(after.pctMaxHpTaken, 1)}% HP/cast`;
      }

      const actionHtml = isCurrentlyEquippedInSlot
        ? `<span class="panel-subtitle" style="padding:0 6px;">Current</span>`
        : `<button type="button" class="btn ${isTop ? 'btn-gold' : ''} advisor-equip-btn" data-equip-tank="${item.id}" data-equip-slot="${ranking.targetSlot}">${ranking.isFull ? 'Swap' : 'Equip'}</button>`;

      return `
        <div class="advisor-row ${isTop ? 'top-pick' : ''}">
          <span class="advisor-rank">#${idx + 1}</span>
          <img src="${ITEM_ICON_BASE}${item.icon}" alt="${escapeHtml(item.name)}" class="advisor-icon" loading="lazy" />
          <div class="advisor-item-meta">
            <span class="advisor-item-name" title="${escapeHtml(item.name)}">${escapeHtml(item.name)} <span class="gold-readout" style="font-size:0.71rem;">${item.gold}g</span></span>
            <span class="advisor-item-sub" title="${escapeHtml(item.passive || summary)}">${escapeHtml(summary)}</span>
          </div>
          <div class="advisor-metric-col">
            <span class="advisor-metric-main">${escapeHtml(metricMain)}</span>
            <span class="advisor-metric-sub">${escapeHtml(metricSub)}</span>
          </div>
          <div class="advisor-gain-col">
            <span class="advisor-gain-pct">${sortBy === 'goldValue' ? `${valSign}${fmt(survGainPer1kGold, 1)}%/1k` : `${gainSign}${fmt(survGainPct, 1)}%`}</span>
            <span class="advisor-gain-gold">${sortBy === 'goldValue' ? `${gainSign}${fmt(survGainPct, 1)}% total` : `${valSign}${fmt(survGainPer1kGold, 1)}%/1k g`}</span>
          </div>
          ${actionHtml}
        </div>`;
    })
    .join('');

  const toggleHtml =
    ranking.totalEvaluated > 6
      ? `<button type="button" class="btn btn-ghost" id="btn-toggle-tank-all" style="align-self:center;margin-top:2px;">${
          showAll ? 'Show Top 6' : `Show All ${ranking.totalEvaluated} Candidates`
        }</button>`
      : '';

  listEl.innerHTML = rowsHtml + toggleHtml;
}

function renderAll() {
  renderItemSlots('attacker');
  renderItemSlots('enemy');
  syncInputsFromState();
  renderCalculation();
}

// =========================================================================
// Event Listeners
// =========================================================================

function bindNumberInput(id, setter) {
  $(id).addEventListener('input', (ev) => {
    setter(ev.target.value);
    renderCalculation();
  });
}

function initEvents() {
  $('patch-meta').textContent = `Patch 26.24 (v${DDRAGON_VERSION}) · Summoner's Rift (${ITEMS.length} Items)`;

  // Presets
  const presetBtns = document.querySelectorAll('[data-preset]');
  presetBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      const p = BUILD_PRESETS[btn.dataset.preset];
      if (!p) return;
      presetBtns.forEach((b) => b.classList.toggle('btn-gold', b === btn));
      state.mode = p.mode;
      state.attacker = {
        ...state.attacker,
        ...p.attacker,
        items: [...p.attacker.items],
        manual: { ...state.attacker.manual, ...p.attacker.manual },
      };
      state.enemy = {
        items: [...p.enemy.items],
        manual: { ...state.enemy.manual, ...p.enemy.manual },
      };
      if (p.spell) state.spell = { ...state.spell, ...p.spell };
      state.effects = getDefaultEffectState();
      renderAll();
    });
  });

  $('btn-reset-all').addEventListener('click', () => {
    presetBtns.forEach((b) => b.classList.remove('btn-gold'));
    state = createInitialState();
    state.attacker.items = [null, null, null, null, null, null];
    state.enemy.items = [null, null, null, null, null, null];
    renderAll();
  });

  // Dummy presets
  document.querySelectorAll('[data-dummy]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const d = DUMMY_PRESETS[btn.dataset.dummy];
      if (!d) return;
      state.enemy = {
        items: [...d.items],
        manual: { ...d.manual },
      };
      renderAll();
    });
  });

  // Range & Level
  document.querySelectorAll('[data-range]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.attacker.rangeType = btn.dataset.range;
      syncInputsFromState();
      renderCalculation();
    });
  });
  bindNumberInput('attacker-level', (v) => {
    state.attacker.level = Number(v) || 1;
  });

  // Attacker manual stat inputs
  bindNumberInput('stat-ad', (v) => (state.attacker.manual.ad = Number(v) || 0));
  bindNumberInput('stat-ap', (v) => (state.attacker.manual.ap = Number(v) || 0));
  bindNumberInput('stat-base-as', (v) => (state.attacker.manual.baseAs = Number(v) || 0.658));
  bindNumberInput('stat-bonus-as', (v) => (state.attacker.manual.bonusAs = Number(v) || 0));
  bindNumberInput('stat-lethality', (v) => (state.attacker.manual.lethality = Number(v) || 0));
  bindNumberInput('stat-armor-pen', (v) => (state.attacker.manual.armorPenPct = Number(v) || 0));
  bindNumberInput('stat-mpen-flat', (v) => (state.attacker.manual.magicPenFlat = Number(v) || 0));
  bindNumberInput('stat-mpen-pct', (v) => (state.attacker.manual.magicPenPct = Number(v) || 0));
  bindNumberInput('stat-crit-chance', (v) => (state.attacker.manual.critChance = Number(v) || 0));
  bindNumberInput('stat-crit-damage', (v) => (state.attacker.manual.critDamage = Number(v) || 0));
  bindNumberInput('stat-dmg-amp', (v) => (state.attacker.manual.damageAmpPct = Number(v) || 0));
  bindNumberInput('stat-base-hp', (v) => (state.attacker.manual.baseHealth = Number(v) || 100));
  bindNumberInput('stat-base-mana', (v) => (state.attacker.manual.baseMana = Number(v) || 0));
  bindNumberInput('stat-base-ad-override', (v) => (state.attacker.manual.baseAdOverride = v));

  // Enemy manual stats
  bindNumberInput('enemy-hp', (v) => (state.enemy.manual.health = Number(v) || 100));
  bindNumberInput('enemy-armor', (v) => (state.enemy.manual.armor = Number(v) || 0));
  bindNumberInput('enemy-mr', (v) => (state.enemy.manual.mr = Number(v) || 0));
  bindNumberInput('enemy-cur-hp-pct', (v) => (state.enemy.manual.currentHpPct = Number(v) || 100));

  // Mode tabs
  document.querySelectorAll('[data-mode]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.mode = btn.dataset.mode;
      syncInputsFromState();
      renderCalculation();
    });
  });

  // Spell config
  bindNumberInput('spell-base', (v) => (state.spell.baseDamage = Number(v) || 0));
  bindNumberInput('spell-ad-scaling', (v) => (state.spell.adScaling = Number(v) || 0));
  bindNumberInput('spell-ap-scaling', (v) => (state.spell.apScaling = Number(v) || 0));
  $('btn-ad-scaling-mode').addEventListener('click', () => {
    state.spell.adScalingMode = state.spell.adScalingMode === 'total' ? 'bonus' : 'total';
    syncInputsFromState();
    renderCalculation();
  });
  document.querySelectorAll('[data-type]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.spell.damageType = btn.dataset.type;
      syncInputsFromState();
      renderCalculation();
    });
  });
  $('spell-procs').addEventListener('change', (ev) => {
    state.spell.triggerItemProcs = ev.target.checked;
    renderCalculation();
  });
  $('spell-onhit').addEventListener('change', (ev) => {
    state.spell.appliesOnHit = ev.target.checked;
    renderCalculation();
  });
  $('spell-crit').addEventListener('change', (ev) => {
    state.spell.canCrit = ev.target.checked;
    renderCalculation();
  });

  // Optional empowered auto bonus
  bindNumberInput('aa-bonus-base', (v) => (state.empoweredBonus.baseDamage = Number(v) || 0));
  bindNumberInput('aa-bonus-ad', (v) => (state.empoweredBonus.adScaling = Number(v) || 0));
  bindNumberInput('aa-bonus-ap', (v) => (state.empoweredBonus.apScaling = Number(v) || 0));
  document.querySelectorAll('[data-aa-type]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.empoweredBonus.damageType = btn.dataset.aaType;
      syncInputsFromState();
      renderCalculation();
    });
  });

  // Clear items buttons
  $('btn-clear-attacker-items').addEventListener('click', () => {
    state.attacker.items = [null, null, null, null, null, null];
    renderAll();
  });
  $('btn-clear-enemy-items').addEventListener('click', () => {
    state.enemy.items = [null, null, null, null, null, null];
    renderAll();
  });

  // Slot clicks (delegated)
  for (const target of ['attacker', 'enemy']) {
    $(`${target}-slots`).addEventListener('click', (ev) => {
      const removeBtn = ev.target.closest('[data-remove-slot]');
      if (removeBtn) {
        ev.stopPropagation();
        const t = removeBtn.dataset.removeTarget;
        const idx = Number(removeBtn.dataset.removeSlot);
        state[t].items[idx] = null;
        renderAll();
        return;
      }
      const slot = ev.target.closest('[data-slot]');
      if (slot) {
        openArmory(slot.dataset.target, Number(slot.dataset.slot));
      }
    });

    // Dynamic effect controls (delegated)
    $(`${target}-effects-controls`).addEventListener('input', (ev) => {
      const key = ev.target.dataset.effectKey;
      if (!key) return;
      state.effects[key] =
        ev.target.type === 'checkbox' ? ev.target.checked : Number(ev.target.value);
      renderCalculation();
    });
  }

  // Armory modal events
  $('btn-close-armory').addEventListener('click', closeArmory);
  $('armory-modal').addEventListener('click', (ev) => {
    if (ev.target === $('armory-modal')) closeArmory();
  });
  document.addEventListener('keydown', (ev) => {
    if (ev.key === 'Escape' && state.armory.open) closeArmory();
  });

  $('armory-search').addEventListener('input', (ev) => {
    state.armory.query = ev.target.value;
    // When user starts typing a search query, search across all items if current filter has 0 results
    if (state.armory.query.trim() && getFilteredArmoryItems().length === 0 && state.armory.filter !== 'all') {
      state.armory.filter = 'all';
      renderArmoryFilters();
    }
    renderArmoryGrid();
  });

  $('armory-filters').addEventListener('click', (ev) => {
    const pill = ev.target.closest('[data-filter]');
    if (!pill) return;
    state.armory.filter = pill.dataset.filter;
    renderArmoryFilters();
    renderArmoryGrid();
  });

  $('armory-grid').addEventListener('click', (ev) => {
    const btn = ev.target.closest('[data-item-id]');
    if (!btn) return;
    equipItem(state.armory.target, state.armory.slotIndex, btn.dataset.itemId);
  });

  $('armory-grid').addEventListener('mouseover', (ev) => {
    const btn = ev.target.closest('[data-item-id]');
    if (!btn || btn.dataset.itemId === state.armory.previewItemId) return;
    state.armory.previewItemId = btn.dataset.itemId;
    renderArmoryPreview();
  });

  // Tank Item Advisor events
  document.querySelectorAll('[data-tank-sort]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.tankAdvisor.sortBy = btn.dataset.tankSort;
      renderTankAdvisor();
    });
  });

  document.querySelectorAll('[data-tank-pool]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.tankAdvisor.pool = btn.dataset.tankPool;
      renderTankAdvisor();
    });
  });

  $('tank-replace-slot').addEventListener('change', (ev) => {
    state.tankAdvisor.replaceSlot = Number(ev.target.value) || 0;
    renderTankAdvisor();
  });

  $('tank-advisor-list').addEventListener('click', (ev) => {
    const toggleAll = ev.target.closest('#btn-toggle-tank-all');
    if (toggleAll) {
      state.tankAdvisor.showAll = !state.tankAdvisor.showAll;
      renderTankAdvisor();
      return;
    }
    const equipBtn = ev.target.closest('[data-equip-tank]');
    if (equipBtn) {
      equipItem('enemy', Number(equipBtn.dataset.equipSlot), equipBtn.dataset.equipTank);
    }
  });

  $('btn-jump-tank-advisor').addEventListener('click', () => {
    $('tank-advisor-section').scrollIntoView({ behavior: 'smooth', block: 'start' });
  });

  // Stat Equivalencies & Component Buy Order events
  populateBuildTargetDropdown();

  document.querySelectorAll('[data-equiv-view]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.statEquiv.view = btn.dataset.equivView;
      renderStatEquivalencies();
    });
  });

  document.querySelectorAll('[data-equiv-metric]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.statEquiv.metric = btn.dataset.equivMetric;
      renderStatEquivalencies();
    });
  });

  document.querySelectorAll('[data-equiv-preset]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const presetKey = btn.dataset.equivPreset;
      const preset = STAT_AMOUNT_PRESETS[presetKey];
      if (!preset) return;
      state.statEquiv.preset = presetKey;
      state.statEquiv.amounts = { ...preset.amounts };
      renderStatEquivalencies();
    });
  });

  document.querySelectorAll('[data-equiv-base]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.statEquiv.equivBase = btn.dataset.equivBase;
      renderStatEquivalencies();
    });
  });

  $('stat-equiv-tbody').addEventListener('input', (ev) => {
    const input = ev.target.closest('[data-equiv-amt]');
    if (!input) return;
    const key = input.dataset.equivAmt;
    const parsed = Number(input.value);
    state.statEquiv.amounts[key] = Number.isFinite(parsed) && parsed >= 0 ? parsed : 0;
    state.statEquiv.preset = 'custom';
    renderStatEquivalencies();
  });

  $('stat-equiv-target-item').addEventListener('change', (ev) => {
    state.statEquiv.targetItemId = ev.target.value;
    renderStatEquivalencies();
  });

  document.querySelectorAll('[data-comp-sort]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.statEquiv.compSortBy = btn.dataset.compSort;
      renderStatEquivalencies();
    });
  });

  $('stat-equiv-comp-list').addEventListener('click', (ev) => {
    const equipBtn = ev.target.closest('[data-equip-comp]');
    if (!equipBtn) return;
    equipItem('attacker', Number(equipBtn.dataset.equipCompSlot), equipBtn.dataset.equipComp);
  });
}

initEvents();
renderAll();

const tftView = initTftView();
const lolMetaText = `Patch 26.24 (v${DDRAGON_VERSION}) · Summoner's Rift (${ITEMS.length} Items)`;

function setActiveGameTab(tab, updateHash = true) {
  const isTft = tab === 'tft';
  $('game-tab-lol').classList.toggle('active', !isTft);
  $('game-tab-lol').setAttribute('aria-selected', String(!isTft));
  $('game-tab-tft').classList.toggle('active', isTft);
  $('game-tab-tft').setAttribute('aria-selected', String(isTft));

  $('lol-workbench').hidden = isTft;
  $('tft-workbench').hidden = !isTft;
  $('lol-preset-bar').hidden = isTft;
  $('tft-preset-bar').hidden = !isTft;

  $('patch-meta').textContent = isTft ? tftView.getMetaText() : lolMetaText;

  if (state.armory.open) closeArmory();
  if (isTft) tftView.onShow();

  if (updateHash && typeof history !== 'undefined' && history.replaceState) {
    history.replaceState(null, '', isTft ? '#tft' : '#lol');
  }
}

document.querySelectorAll('[data-game-tab]').forEach((btn) => {
  btn.addEventListener('click', () => setActiveGameTab(btn.dataset.gameTab, true));
});

window.addEventListener('hashchange', () => {
  const hash = window.location.hash.replace('#', '').toLowerCase();
  if (hash === 'tft' || hash === 'lol') {
    setActiveGameTab(hash, false);
  }
});

if (window.location.hash.replace('#', '').toLowerCase() === 'tft') {
  setActiveGameTab('tft', false);
}

