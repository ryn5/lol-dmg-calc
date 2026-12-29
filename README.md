# LoL & TFT Damage Calculator

An interactive **League of Legends (Patch 26.24 / Data Dragon 16.24.1)** and **Teamfight Tactics (Set 19 / Patch 16.24)** damage, DPS, Effective HP, and Best-in-Slot item calculator built with zero runtime dependencies.

## Features

### League of Legends Tab (Summoner's Rift — Patch 26.24)

- **All 198 Patch 26.24 Summoner's Rift Items**: Completed items, boots (including Season 2026 Role Quest upgrades), starters, and components synced directly from Riot Data Dragon with official icons, stats, and search nicknames (`IE`, `BotRK`, `LDR`, `Deathcap`, `Randuin`, etc.).
- **Functioning Offensive & Defensive Item Passives**:
  - **Crit & Scaling**: Infinity Edge (+30% crit damage on top of Season 2026's 200% base), Rabadon's Deathcap (+30% total AP), Blackfire Torch (+4% AP per burning target + 3s burn), Overlord's Bloodmail, Riftmaker, Sterak's Gage, Muramana, Seraph's Embrace, Dark Seal / Mejai's, Hubris, Rod of Ages, Yun Tal Wildarrows.
  - **Spell Procs & Burns**: Liandry's Torment (2% max HP/s × 3s burn + Suffering ramp), Luden's Echo, Malignance Hatefog (+ -10 MR shred), Stormsurge Squall, Shadowflame (<40% HP crit), Horizon Focus, Spear of Shojin, Actualizer, Bastionbreaker, Zaz'Zak's Realmspike, Eclipse, Voltaic Cyclosword (Galvanize + Firmament).
  - **On-Hit & Auto Attacks**: Blade of the Ruined King, Kraken Slayer, Guinsoo's Rageblade (with Phantom Hit in DPS), Wit's End, Nashor's Tooth, Terminus, Titanic Hydra, Hullbreaker, Sundered Sky, Fiendhunter Bolts, Hexoptics C44, all Spellblade items (including Dusk & Dawn's double on-hit), and all Energized items (Stormrazor, Statikk Shiv, RFC, Voltaic Cyclosword).
  - **Enemy Tank Items**: Plated Steelcaps / Armored Advance (-10% AA), Randuin's Omen (-30% crit), Frozen Heart (-20% attacker AS), Warden's Mail (Rock Solid), Jak'Sho (+30% bonus resists), Force of Nature (+70 MR), Warmog's Vitality, Kaenic Rookern magic shield, Death's Dance stagger, Celestial Opposition, Thornmail reflect, and Spell Shields.
- **Manual Stats on Top of Items**: Add flat AD, AP, Attack Speed, Lethality, % Armor Pen, Flat/% Magic Pen, Crit Chance, Bonus Crit Damage %, and universal % Damage Amp (for both AD & AP), plus enemy Health, Current HP %, Armor, and Magic Resist.
- **Auto Attack + Continuous DPS & Spell Output**:
  - **Auto Attack Mode**: Non-crit, Critical Strike, Expected Single Hit, Sustained Continuous Auto-Attack DPS (up to 3.00 AS cap), and a full 100% → 0% HP Kill Simulation (TTK & Autos to Kill).
  - **Spell Mode**: Configurable Base Damage, AD Scaling (Total or Bonus), AP Scaling, Physical / Magic / True damage type, item procs, on-hit, and crit toggles.
  - **Stat Equivalencies & Component Buy Order**: Interactive editable stat equivalency table showing exact `% Damage Gain`, `AD / AP` equivalency, and `Gain / 1k Gold` for every offensive stat (e.g. Pickaxe `+25 AD` vs Cloak of Agility `+15% Crit`), plus a **Components** tab that compares the exact Patch 26.24 recipe components of any completed item (like Infinity Edge) side by side.
- **Best Next Tank Item Optimizer**: Automatically simulates every candidate tank item (or defensive component / hybrid item) against the configured attacker and ranks them by **Max Survivability Gain** (TTK increase vs. autos or Casts-to-Kill vs. spells) or **Best Value per 1,000 Gold**, with 1-click Equip/Swap directly into the Target Dummy.

### Teamfight Tactics Tab (Set 19 / Patch 16.24)

- **All 35 Craftable Set 19 Combat Items**: Official Riot Data Dragon 16.24.1 item icons, recipes, stats, and dynamic combat passives (Guinsoo's +7% AS/s, Archangel's +20 AP/5s, Kraken's Fury 15-attack ramp, Striker's Flail crit amp, Nashor's crit mana, Adaptive Helm role bonuses +15% all mana, Deathblade/Rabadon's ×1.15 total scaling, Precision ability crits, Crownguard +20% heal/shield amp, Spirit Visage 10% Durability + missing HP regen, Steadfast Heart HP-threshold Durability, Gargoyle per-attacker resists, Protector's Vow / Sterak's / Bloodthirster / Edge of Night Lifelines, Sunder/Shred, Burn/Wound).
- **Modern TFT Role Mana Generation**: Caster (`7/atk + 2/s`), Marksman (`10/atk`), Fighter (`10/atk + 5–30% Stage AS`), Assassin (`10/atk + 15% non-target DR`), Tank (`5/atk + 1% pre-mit / 3% post-mit damage taken as Mana`), and Specialist (customizable mana rules).
- **Carry Mode (DPS) & Tank Mode (Effective HP)**:
  - **Carry Mode**: Full discrete-time fight simulation computing Average DPS, Total Damage, Cast Cadence (cast count, 1st cast, cycle interval, timestamps), Auto vs Spell split, and end-of-fight ramped stats.
  - **Tank Mode**: Full survival simulation computing True Combat Effective HP (incorporating HP, Armor/MR, Durability, Item Shields, Item Regen/Omnivamp, and Tank Spell Shields/Heals/Buffs), Time Survived, Static Base EHP, and multiplicative EHP Buckets against customizable enemy lobby damage splits & Sunder/Shred/Wound/Burn debuffs.
- **Exact Best-in-Slot (BiS) 3-Item & Next-Item Optimizer**: Evaluates all 3-item combinations across the 35 craftable items (supporting 0–2 locked slammed items, duplicate-item toggle, and role-pool filter) with 1-click Equip.

## Run Locally

```bash
npm run dev
```

Then open `http://localhost:4173` (or `http://localhost:4173/#tft` for the TFT tab).

## Run Tests

```bash
npm test
```

## Refresh Item Data from Riot Data Dragon

```bash
npm run sync-items
```