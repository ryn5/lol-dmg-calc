#!/usr/bin/env python3
"""
Generates src/data/items.js from Riot Data Dragon Summoner's Rift item data.
Usage:
    python3 scripts/generate_items.py [path/to/item.json]
If no path is passed, fetches the latest version from ddragon.leagueoflegends.com.
"""
import json
import re
import sys
import urllib.request
from pathlib import Path

VALID_TRANSFORMS = {'2530', '3040', '3042', '3121'}
SKIP_IDS = {
    1101, 1102, 1103, 1104, 1105, 1106, 1107,
    2055, 2138, 2139, 2140, 3340, 3363, 3364, 3865,
}
STARTER_IDS = {'1054', '1055', '1056', '1082', '1083', '1086', '1120', '3070'}
SUPPORT_FINAL_IDS = {'3869', '3870', '3871', '3876', '3877'}

# Exact Patch 26.24 human-readable passive summaries where Data Dragon omits numeric values
PASSIVE_OVERRIDES = {
    '1043': 'Sting: Basic attacks deal 15 bonus physical damage on-hit.',
    '1082': 'Glory: +4 AP per stack (max 10 stacks, +40 AP).',
    '2501': 'Tyranny: +2.5% bonus HP as AD. Retribution: up to +10% increased AD based on missing HP (max at 70% missing HP).',
    '2502': 'Anguish: Every 4s in combat, deal 3% bonus HP magic damage nearby and heal for 250% of damage dealt.',
    '2503': 'Baleful Blaze: Abilities burn for 60 (+6% AP) magic damage over 3s. Blackfire: +4% AP per burning champion.',
    '2504': 'Magebane: Gain a magic damage shield equal to 15% max HP after 15s without taking magic damage.',
    '2508': 'Inflame: Damaging abilities burn for 15 bonus magic damage over 3s.',
    '2510': 'Spellblade: Next attack after an ability deals 75% base AD (+10% AP) bonus magic damage on-hit and triggers on-hit effects twice.',
    '2512': 'Night Vigil: +30 Ultimate Haste. Opening Barrage: Next 3 attacks after Ultimate gain +50% AS and crit for 80% crit damage (if already critting, deals normal crit + 15% bonus true damage).',
    '2517': 'Famine: +5 (+10% bonus AD) Ability Haste. Feast: +15% Omnivamp for 8s on champion takedown.',
    '2520': 'Shaped Charge: Ability deals 30 (+1.5/Lethality) [Melee] or 15 (+0.75/Lethality) [Ranged] bonus true damage.',
    '2522': 'Mana Made Real (Active): Spells deal +15% (+0.5% per 100 bonus mana) increased ability damage for 8s.',
    '2523': 'Magnification: Deal up to +10% increased basic attack damage based on distance (max at 500 range).',
    '2524': 'Fanfare: Slowing or immobilizing grants +30% [Melee] / +20% [Ranged] bonus Attack Speed.',
    '2525': 'Lifeline: Dropping below 30% HP grants 200-300 bonus HP for 5s and heals 200-400 (+175% bonus AR + 175% bonus MR).',
    '3003': 'Awe: Gain AP equal to 1% bonus Mana. Transforms into Seraph\'s Embrace at 360 Manaflow mana.',
    '3004': 'Awe: Gain bonus AD equal to 2% max Mana. Transforms into Muramana at 360 Manaflow mana.',
    '3031': 'Critical strikes deal +30% bonus Critical Strike Damage (200% base -> 230%).',
    '3032': 'Practice Makes Lethal: Gains up to 25% Crit Chance permanently. Flurry: +30% bonus Attack Speed for 6s on champion attack.',
    '3036': 'Giant Slayer: Deal up to +15% bonus damage based on target\'s bonus Health (max at 1500 bonus HP).',
    '3040': 'Awe: Gain AP equal to 2% bonus Mana. Lifeline: Shield equal to 18% max Mana below 30% HP.',
    '3041': 'Glory: +5 AP per stack (max 25 stacks, +125 AP) and +10% Move Speed at 10+ stacks.',
    '3042': 'Awe: +2% max Mana as bonus AD. Shock: Attacks deal 1.2% max Mana bonus physical on-hit; Abilities deal 4% [Melee] / 3% [Ranged] max Mana bonus physical damage.',
    '3047': 'Plating: Reduces incoming basic attack damage by 10%.',
    '3050': 'Frostfire Tempest: Casting Ultimate deals 30 magic damage/sec for 5s (150 total) to nearby enemies.',
    '3053': 'The Claws that Catch: Gain bonus AD equal to 45% Base AD. Lifeline: Shield equal to 60% bonus HP below 30% HP.',
    '3057': 'Spellblade: Next attack after an ability deals 100% Base AD bonus physical damage on-hit.',
    '3068': 'Immolate: Deal 20 (+1% bonus HP) magic damage per second for 3s to nearby enemies.',
    '3071': 'Carve: Physical damage reduces target Armor by 6% per stack for 6s (max 5 stacks = -30% Armor).',
    '3073': 'Hexcharged: +30 Ultimate Haste. Overdrive: +50% bonus Attack Speed for 8s after casting Ultimate.',
    '3074': 'Cleave: Attacks splash 40%/20% AD. Ravenous Crescent (Active): Deal 80% AD physical damage around you.',
    '3075': 'Thorns: When hit by a basic attack, reflect 20 (+10% bonus Armor) magic damage and apply 40% Grievous Wounds.',
    '3076': 'Thorns: When hit by a basic attack, reflect 10 magic damage and apply 40% Grievous Wounds.',
    '3077': 'Cleave: Attacks splash 40%/20% AD. Crescent (Active): Deal 75% AD physical damage around you.',
    '3078': 'Spellblade: Next attack after an ability deals 200% Base AD bonus physical damage on-hit.',
    '3082': 'Rock Solid: Reduce incoming post-mitigation basic attack damage by 15 (max 20% reduction).',
    '3083': 'Warmog\'s Vitality: Gain bonus Health equal to 12% of your Item Health.',
    '3087': 'Electrospark: Energized attacks fire chain lightning dealing 60 bonus magic damage.',
    '3089': 'Magical Opus: Increases your total Ability Power by 30%.',
    '3091': 'Fray: Basic attacks deal 45 bonus magic damage on-hit.',
    '3094': 'Sharpshooter: Energized attacks deal 40 bonus magic damage and gain +35% attack range.',
    '3095': 'Bolt: Energized attacks deal 100 bonus magic damage and grant +45% Move Speed for 1.5s.',
    '3100': 'Spellblade: Next attack after an ability gains +50% AS and deals 75% Base AD (+40% AP) bonus magic damage on-hit.',
    '3102': 'Annul: Grants a Spell Shield that blocks the next enemy ability.',
    '3107': 'Intervention (Active): Deals 10% target max Health as true damage after 2.5s.',
    '3110': 'Winter\'s Caress: Reduces nearby enemy champions\' Attack Speed by 20%.',
    '3115': 'Icathian Bite: Basic attacks deal 15 (+15% AP) bonus magic damage on-hit.',
    '3118': 'Scorn: +20 Ultimate Haste. Hatefog: Ultimate burns ground for 60 (+5% AP) magic/sec for 3s (180 + 15% AP) and shreds 10 MR.',
    '3119': 'Awe: Gain bonus Health equal to 15% bonus Mana.',
    '3121': 'Awe: Gain bonus Health equal to 15% bonus Mana. Everlasting: Grants shield on CC.',
    '3124': 'Wrath: Attacks deal 30 bonus magic damage on-hit. Seething Strike: +8% AS/stack (max 4 = 32%); at max stacks every 3rd attack triggers Phantom Hit (double on-hit).',
    '3143': 'Resilience: Reduces incoming damage from Critical Strikes by 30%.',
    '3144': 'Bullseye: Damaging a champion deals 40 bonus magic damage.',
    '3145': 'Revved: Damaging a champion deals 65 bonus magic damage.',
    '3146': 'Lightning Bolt (Active): Deals 175-253 (by level) (+30% AP) magic damage and slows by 25%.',
    '3147': 'Madness: +2% bonus damage per second in combat, up to +6% (3s).',
    '3152': 'Supersonic (Active): Dash and fire missiles dealing 100 (+10% AP) magic damage.',
    '3153': 'Mist\'s Edge: Basic attacks deal 9% [Melee] / 6% [Ranged] of target\'s current Health as bonus physical damage on-hit.',
    '3156': 'Lifeline: Below 30% HP from magic damage, gain a 200/150 (+150%/112.5% bonus AD) magic shield.',
    '3161': 'Dragonforce: +25 Basic Ability Haste. Focused Will: +3% Ability damage per stack (max 4 = +12%).',
    '3168': 'Now and Forever: While above 50% HP, deal +4% increased damage.',
    '3170': 'Noxian Fervor: Gain 5% of total Move Speed as Adaptive Force (AD or AP).',
    '3173': 'Noxian Persistence: Taking magic damage grants a 100-200 (+8% bonus HP) magic shield.',
    '3174': 'Plating: Reduces incoming basic attack damage by 10%. Noxian Endurance: Physical shield on hit.',
    '3179': 'Nightstalker: Unseen attack deals 50 (+1.5 per Lethality) bonus true damage on-hit.',
    '3181': 'Skipper: Every 5th attack deals 120% [Melee] / 84% [Ranged] Base AD (+5% / 3.5% attacker max HP) bonus physical damage.',
    '3302': 'Shadow: Attacks deal 30 bonus magic on-hit. Juxtaposition: Dark hits grant +10% AR & MR Pen (max 3 = 30%); Light hits grant +6-8 AR & MR (max 3).',
    '3504': 'Sanctify: Healing/shielding an ally grants +25% Attack Speed and 20 bonus magic damage on-hit for 6s.',
    '3508': 'Spellblade: Next attack after an ability deals 125% Base AD (+0.5 per 1% Crit Chance) bonus physical damage on-hit.',
    '3742': 'Shipwrecker: At 100 Momentum, next attack deals 40 (+100% Base AD) bonus physical damage on-hit.',
    '3748': 'Cleave: Attacks deal 1% [Melee] / 0.5% [Ranged] max HP bonus physical on-hit. Active empowers next hit to 4% / 2% max HP.',
    '3814': 'Annul: Grants a Spell Shield that blocks the next enemy ability.',
    '3869': 'Blessing of the Mountain: Reduces incoming champion damage by 35% [Melee] / 25% [Ranged] while Blessed.',
    '3871': 'Void Explosion: Ability damage causes an explosion dealing 10 (+15% AP) (+3% target max HP) magic damage.',
    '3877': 'Spellblade: Next attack deals 100% Base AD physical on-hit and makes target take +8% [Melee] / +5% [Ranged] increased damage.',
    '4005': 'Command: Immobilizing an enemy marks them 7% Vulnerable (+7% damage taken) for 4s.',
    '4401': 'Steadfast: After taking 8 magic damage instances, gain +70 bonus Magic Resist and +6% Move Speed.',
    '4628': 'Hypershot: Ability damage at 600+ range reveals target and increases your damage to them by +10%.',
    '4632': 'Annul: Grants a Spell Shield that blocks the next enemy ability.',
    '4633': 'Void Corruption: +2% damage/sec in combat up to +8% (4s). Void Infusion: +2% bonus HP as AP.',
    '4645': 'Cinderbloom: Magic and true damage critically strike enemies below 40% Health for 120% damage (+20%).',
    '4646': 'Stormraider / Squall: Dealing 25% target max HP within 2.5s strikes after 2s for 125 (+10% AP) magic damage.',
    '6333': 'Ignore Pain: Stores 30% [Melee] / 10% [Ranged] of post-mitigation physical/magic damage taken to be dealt as true bleed over 3s.',
    '6610': 'Lightshield Strike: First attack against a champion critically strikes for 80% normal crit damage.',
    '6616': 'Rapids: Healing/shielding an ally grants +40 AP and +15 Ability Haste for 6s.',
    '6621': 'First Light: Gain +15 AP and +2% Heal & Shield Power per 100% Base Mana Regen.',
    '6631': 'Cleave: Attacks splash 40%/20% AD. Breaking Shockwave (Active): Deal 80% AD physical damage nearby.',
    '6653': 'Torment: Abilities burn for 2% target max HP magic damage per second for 3s (6% total). Suffering: +2% damage/sec in combat up to +6%.',
    '6655': 'Echo: Abilities fire 6 Echoes dealing 75 (+5% AP) magic damage, plus 20% per remaining Echo on primary target (up to 150 + 10% AP solo).',
    '6657': 'Timeless: Gains +10 HP, +30 Mana, and +3 AP per stack (max 10 stacks = +100 HP, +300 Mana, +30 AP).',
    '6660': 'Immolate: Deal 15 magic damage per second for 3s to nearby enemies.',
    '6662': 'Spellblade: Next attack after an ability deals 150% Base AD bonus physical damage on-hit.',
    '6664': 'Immolate: Deal 15 (+1% bonus HP) magic damage per second for 3s to nearby enemies.',
    '6665': 'Voidborn Resilience: After 5s in champion combat, increase bonus Armor and bonus Magic Resist by 30%.',
    '6672': 'Bring It Down: Every 3rd attack deals 150-200 [Melee] / 120-160 [Ranged] bonus physical on-hit, amplified up to +75% by target missing HP.',
    '6673': 'Lifeline: Below 30% HP, gain a 400-700 [Melee] / 320-560 [Ranged] damage shield.',
    '6676': 'Death: Damage that leaves an enemy champion below 5% max Health executes them.',
    '6692': 'Ever Rising Moon: 2 hits within 2s deal 6% [Melee] / 4% [Ranged] target max HP bonus physical damage.',
    '6697': 'Eminence: After a takedown, gain 15 (+2 per stack) bonus AD for 90s.',
    '6698': 'Cleave: Attacks splash 40%/20% AD. Heretical Cleave (Active): Deal 80% AD physical damage nearby.',
    '6699': 'Galvanize: Abilities also trigger Energized. Firmament: Energized hit grants +15/+12 Lethality and deals 8% [Melee] / 6% [Ranged] target current HP bonus physical damage.',
    '8010': 'Vile Decay: Magic ability damage reduces target MR by 7.5% per stack for 6s (max 4 stacks = -30% MR).',
    '8020': 'Unmake: Nearby enemy champions take +12% increased magic damage from all sources.',
}

STAT_MAP = {
    'Attack Damage': 'ad',
    'Ability Power': 'ap',
    'Attack Speed': 'as',
    'Critical Strike Chance': 'critChance',
    'Critical Strike Damage': 'critDamage',
    'Lethality': 'lethality',
    'Armor Penetration': 'armorPenPct',
    'Health': 'health',
    'Mana': 'mana',
    'Armor': 'armor',
    'Magic Resist': 'mr',
    'Ability Haste': 'abilityHaste',
    'Life Steal': 'lifesteal',
    'Omnivamp': 'omnivamp',
    'Heal and Shield Power': 'healShieldPower',
    'Tenacity': 'tenacity',
    'Base Mana Regen': 'baseManaRegen',
}


def parse_stats(desc: str) -> dict:
    stats = {}
    m = re.search(r'<stats>(.*?)</stats>', desc, re.S)
    if not m:
        return stats
    parts = re.split(r'<br\s*/?>', m.group(1))
    for part in parts:
        txt = re.sub(r'<[^>]+>', '', part).strip()
        if not txt:
            continue
        match = re.match(r'^([+-]?\d+(?:\.\d+)?)(%?)\s+(.+)$', txt)
        if not match:
            continue
        val = float(match.group(1))
        if val.is_integer():
            val = int(val)
        is_pct = match.group(2) == '%'
        label = match.group(3).strip()
        if label == 'Magic Penetration':
            stats['magicPenPct' if is_pct else 'magicPenFlat'] = val
        elif label == 'Move Speed':
            stats['moveSpeedPct' if is_pct else 'moveSpeed'] = val
        elif label in STAT_MAP:
            stats[STAT_MAP[label]] = val
    return stats


def clean_passive(desc: str) -> str:
    rest = re.sub(r'<stats>.*?</stats>', '', desc, flags=re.S)
    rest = re.sub(r'<br\s*/?>', ' ', rest)
    rest = re.sub(r'<[^>]+>', '', rest)
    return re.sub(r'\s+', ' ', rest).strip()


def load_ddragon(path_arg=None):
    if path_arg:
        with open(path_arg, 'r', encoding='utf-8') as f:
            return json.load(f)
    with urllib.request.urlopen('https://ddragon.leagueoflegends.com/api/versions.json') as r:
        version = json.loads(r.read().decode())[0]
    url = f'https://ddragon.leagueoflegends.com/cdn/{version}/data/en_US/item.json'
    with urllib.request.urlopen(url) as r:
        return json.loads(r.read().decode())


def main():
    raw = load_ddragon(sys.argv[1] if len(sys.argv) > 1 else None)
    version = raw['version']
    data = raw['data']

    items = []
    for iid, d in sorted(data.items(), key=lambda x: int(x[0])):
        num = int(iid)
        if num >= 10000 or (7000 <= num < 8000) or (1500 <= num < 1600):
            continue
        if not d.get('maps', {}).get('11', False):
            continue
        if d.get('requiredChampion') or d.get('requiredAlly'):
            continue
        if num in SKIP_IDS:
            continue
        if d['name'].startswith("Guardian's "):
            continue
        tags = d.get('tags', [])
        if any(t in tags for t in ['Trinket', 'Consumable']):
            continue
        if d.get('inStore') is False and iid not in VALID_TRANSFORMS:
            continue

        stats = parse_stats(d.get('description', ''))
        sr_into = [
            x for x in d.get('into', [])
            if x in data and int(x) < 7000 and data[x].get('maps', {}).get('11', False)
            and not data[x].get('requiredAlly') and data[x].get('inStore', True) is not False
        ]
        is_boot = ('Boots' in tags) or (iid == '3172')
        if is_boot:
            tier = 'boots'
        elif iid in STARTER_IDS:
            tier = 'starter'
        elif (not sr_into and d['gold']['total'] >= 1500) or iid in VALID_TRANSFORMS or iid in SUPPORT_FINAL_IDS or iid == '2526':
            tier = 'completed'
        else:
            tier = 'component'

        # Compute searchable/filterable categories
        cats = set()
        if stats.get('ad'): cats.add('ad')
        if stats.get('ap'): cats.add('ap')
        if stats.get('as'): cats.add('as')
        if stats.get('critChance') or stats.get('critDamage') or iid == '3032': cats.add('crit')
        if stats.get('lethality') or stats.get('armorPenPct') or iid in ('3071', '3302'): cats.add('armorPen')
        if stats.get('magicPenFlat') or stats.get('magicPenPct') or iid in ('8010', '3302', '3118'): cats.add('magicPen')
        if stats.get('armor'): cats.add('armor')
        if stats.get('mr'): cats.add('mr')
        if stats.get('health'): cats.add('health')
        if is_boot: cats.add('boots')
        if iid in ('3153', '6672', '3091', '3115', '3124', '3302', '1043', '3748', '3042', '2510', '3504'):
            cats.add('onhit')
        if iid in ('6653', '2503', '2508', '3118', '4645', '4646', '6655', '3089', '4633', '4628', '2522', '3871'):
            cats.add('ap')

        is_tank = bool(
            stats.get('armor') or stats.get('mr')
            or (stats.get('health', 0) >= 200 and not stats.get('ap') and not stats.get('ad'))
            or iid in (
                '3047', '3174', '3111', '3173', '3143', '3110', '3075', '3076',
                '3082', '6665', '4401', '2504', '3083', '3065', '3068', '6664',
                '2502', '3742', '6662', '3084', '3119', '3121', '2525', '2524',
                '3109', '3190', '3050', '8020', '3869', '6333', '3053', '3156',
                '3157', '3102', '3814', '6673', '3026', '1028', '1011', '1029',
                '1031', '1033', '1057', '3067', '3211', '3024', '6660', '1120',
                '1054', '3091', '3139', '3140', '4632', '2420'
            )
        )
        if is_tank:
            cats.add('tank')

        passive_text = PASSIVE_OVERRIDES.get(iid) or clean_passive(d.get('description', ''))

        sr_from = [
            x for x in d.get('from', [])
            if x in data and int(x) < 7000 and data[x].get('maps', {}).get('11', False)
        ]

        items.append({
            'id': iid,
            'name': d['name'],
            'gold': d['gold']['total'],
            'tier': tier,
            'isTank': is_tank,
            'categories': sorted(cats),
            'stats': stats,
            'from': sr_from,
            'passive': passive_text,
            'icon': d['image']['full'],
        })

    # Sort: completed first, then boots, then starters, then components; within tier by gold desc, name asc
    tier_order = {'completed': 0, 'boots': 1, 'starter': 2, 'component': 3}
    items.sort(key=lambda x: (tier_order[x['tier']], -x['gold'], x['name']))

    out_path = Path('src/data/items.js')
    out_path.parent.mkdir(parents=True, exist_ok=True)
    header = (
        f'// Auto-generated from Riot Data Dragon {version} (League of Legends Patch 26.24, Summoner\'s Rift)\n'
        f'export const DDRAGON_VERSION = {json.dumps(version)};\n'
        f'export const ITEM_ICON_BASE = `https://ddragon.leagueoflegends.com/cdn/${{DDRAGON_VERSION}}/img/item/`;\n\n'
        f'export const ITEMS = '
    )
    footer = ';\n\nexport const ITEMS_BY_ID = Object.fromEntries(ITEMS.map((item) => [item.id, item]));\n'
    out_path.write_text(header + json.dumps(items, indent=2, ensure_ascii=False) + footer, encoding='utf-8')
    print(f'Wrote {len(items)} Summoner\'s Rift items (Patch {version}) to {out_path}')
    by_tier = {}
    for it in items:
        by_tier[it['tier']] = by_tier.get(it['tier'], 0) + 1
    print('By tier:', by_tier)
    print('Tank items:', sum(1 for it in items if it['isTank']))


if __name__ == '__main__':
    main()
