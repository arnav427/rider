# Raven City — Master World Design & Technical Plan

**Game:** *Indian Underworld: Rise of the Gangster*  
**Primary City:** **Raven City** (Living Indian Metropolitan Open World)  
**Scale:** `1 world unit = 1 meter`, `Y+ = vertical up`, `-Z = character forward`  
**Protagonist Reference:** **Arjun Malhotra** (`public/assets/characters/protagonist/arjun_realistic.glb`, `1.80 m` standing height, static unrigged, 215,793 tris, 12 PBR materials)

---

## 1. Phase 1 — Complete Project Audit (Actual Source Code)

| System | Active File(s) | Status & Integration Notes |
|---|---|---|
| Core Game Engine | `src/game/underworld/UnderworldEngine.ts` | Single active Three.js engine (`ACESFilmicToneMapping`, `RoomEnvironment` PMREM, `PCFSoftShadowMap`, software-WebGL guard, fixed `dt <= 0.05`). **No duplicate engine created.** |
| Legacy Engine | `src/game/GameEngine.ts` | Unused legacy engine — left untouched. |
| Core City Builder | `src/game/underworld/cityBuilder.ts` | Roads (NH-44 + grid), sidewalks, traffic signals, streetlamps, 8 interactive landmark buildings (`Police Station`, `City Hospital`, `Saffron Mall`, `Custom Garage`, `Safe House`, `Gold Reserve`, `Dhaba`, `Red Cobra Yard`), `Bharat Fuel`, village houses, and 13 `GenericCityBlock_*` slots (now hidden cleanly when CC0 Mint GLBs replace them). |
| Expanded World Zones | `src/game/underworld/worldZonesBuilder.ts` | Existing Military Base (`-340, -260`), International Airport (`270, 345`), NH-44 Toll Plaza (`0, -340`), Industrial Zone (`315, -270`), Indian Village upgrades (`255, 0`). All preserved intact. |
| Luxury Mansion | `src/game/underworld/mansionBuilder.ts` | West Hills Luxury Mansion (`-260, 135`) with player spawn in Master Bedroom, animated garage door/gate, 4-car garage. Preserved intact. |
| Downtown Raven | `src/game/underworld/downtownBuilder.ts` | User-supplied `raven_city_downtown_district_v1.glb` (`5.68 MB`) + **14 verified CC0 1.0 Mint GLBs** (9 distinct buildings, 4 street/transit props, 1 Indian Neem tree) with `THREE.LOD`, instanced props, beacons, signage, and simplified AABB colliders. |
| Coastal Boundary | `src/game/underworld/boundaryBuilder.ts` | Chain-link perimeter fence (`±620 m`), barbed wire, bilingual warning signs, 12 watchtowers, sandy beach, palm trees, basalt rocks, animated ocean shader. |
| Player Controller & Rig | `UnderworldEngine.ts`, `character/CharacterModel.ts`, `CharacterConfig.ts`, `CharacterAssetManager.ts`, `CharacterWeaponAttachment.ts` | Loads `arjun_realistic.glb` first (fallback: `arjun_malhotra_character_prototype.glb`, then procedural rig). Oriented `-Z`, scaled `1.80 m`, centered on `belt`, grounded flush at `y = 0`, weapon mount aligned to computed right-hand palm centroid. |
| Vehicle Physics | `UnderworldEngine.ts`, `vehicleBuilder.ts`, `bikeModelLoader.ts`, `vehicleModelLoader.ts` | 60+ vehicles (bikes, scooters, autos, cars, SUVs, supercars, trucks, buses, tractor, JCB, police, army, helicopters, airplane), speed-sensitive steering, suspension pitch/roll, active AI lane traffic. |
| Camera | `UnderworldEngine.ts` | 5 camera modes (`THIRD PERSON`, `CLOSE TP`, `FIRST PERSON`, `CINEMATIC`, `VEHICLE REAR`), orbit + spring-arm damping, pointer drag, wheel zoom, gentle auto-follow. |
| NPC & Police AI | `UnderworldEngine.ts`, `policeAI.ts` | Pedestrians, crew buddies, shopkeepers, guards, gangs, 5-star police pursuit system with roadblocks & helicopters. Distance activation pauses non-mission/non-crew ambient NPCs past `195 m`. |
| Collisions | `UnderworldEngine.ts` (`checkCollision`) | Unified AABB check across `city.colliders`, `worldZones.colliders`, `downtown.colliders`, `mansion.colliders`, and `isOutsideFence`. Bypassed cleanly when flying (`y > 28 m`). |
| Asset Management | `assetManager.ts`, `assetManifest.ts` | Shared cached `GLTFLoader` singleton with HEAD existence check, `SRGBColorSpace` / `NoColorSpace` normalization, max anisotropy, `cloneStatic`/`cloneSkinned`, `createLodWrapper`, `createInstancedFromMesh`, and honest missing-asset warnings. |
| Streaming & Quality | `worldStreaming.ts` *(new)* + `UnderworldEngine.ts` (`applyQualityPixelRatio`) | 9-district masterplan registry, `400 m × 400 m` streaming cells, active/proxy/culled distance bands, and `low` / `medium` / `high` / `ultra` graphics presets controlling DPR, shadow resolution, shadow bounds, fog/LOD distances, and NPC activation radius. |
| Save System | `saveManager.ts`, `storage.ts` | Offline-first schema-validated `localStorage` save (v2) with cash, rep, outfits, vehicles, properties, garage level, saved vehicle positions, completed missions, stats, weapons, settings, JSON export/import. |
| Map & HUD | `src/components/WorldMapModal.tsx`, `MinimapCanvas.tsx`, `GameHud.tsx` | Interactive fast-travel map, radar dots, mission tracker, garage/outfit/property/weapon modals, touch + keyboard + mouse controls. |

---

## 2. Raven City Master Map (`3.2 km × 3.2 km` Target Footprint)

**Coordinate Grid:** `X: [-1600 m, +1600 m]`, `Z: [-1600 m, +1600 m]` (`3200 m × 3200 m = 10.24 km²`).  
**Current Playable Core:** `X: [-620 m, +620 m]`, `Z: [-620 m, +620 m]` (`1.24 km × 1.24 km`), preserving 100% of existing missions, save positions, vehicles, and landmarks inside the inner metropolitan footprint. Expansion rings (`±620 m → ±1600 m`) unlock district-by-district without shifting a single existing coordinate.

### Complete 9-District Layout

```
                        NORTH (-Z: -1600m)
        ┌───────────────────┬───────────────────┬───────────────────┐
        │   RAVEN HILLS     │  RAVEN CANTONMENT │  INDUSTRIAL ZONE  │
        │  (-1600..-520,    │   (-520..+520,    │   (+520..+1600,   │
        │   -1600..-520)    │   -1600..-520)    │   -1600..-520)    │
        │ Winding roads,    │ Army HQ, barracks,│ Steel works,      │
        │ viewpoints,       │ checkpoints,      │ freight yards,    │
        │ luxury villas,    │ depots, radar     │ warehouses, docks │
        │ forest canopy     │  [Core: -340,-260]│  [Core: +315,-270]│
        ├───────────────────┼───────────────────┼───────────────────┤
        │    OLD RAVEN      │  DOWNTOWN RAVEN   │ FINANCIAL DISTRICT│
 WEST   │  (-1600..-520,    │   (-520..+520,    │   (+520..+1600,   │  EAST
 (-X)   │   -520..+520)     │   -520..+520)     │   -520..+520)     │  (+X)
        │ Dense bazaars,    │ ★ CENTRAL HUB ★   │ Glass HQ towers,  │
        │ heritage lanes,   │ Skyscrapers, hotel│ metro stations,   │
        │ temples, vendors, │ mall, bank, metro,│ office plazas,    │
        │ overhead cables   │ neon boulevards   │ underground park  │
        │                   │  [Core: -165,+330]│                   │
        ├───────────────────┼───────────────────┼───────────────────┤
        │RESIDENTIAL DIST.  │    RIVERFRONT     │ AIRPORT DISTRICT  │
        │  (-1600..-520,    │   (-520..+520,    │   (+520..+1600,   │
        │   +520..+1600)    │   +520..+1600)    │   +520..+1600)    │
        │ Villas, flats,    │ River bridges,    │ Terminal, runway, │
        │ gated colonies,   │ promenades, docks,│ taxiways, ATC,    │
        │ parks, schools,   │ waterfront dining,│ cargo, hangars    │
        │ hospital, mansion │ boat jetties      │  [Core: +270,+345]│
        │  [Core: -260,+135]│                   │                   │
        └───────────────────┴───────────────────┴───────────────────┘
                        SOUTH (+Z: +1600m)
```

| # | District | Masterplan Bounds (`m`) | Active Core Anchor (`x, z`) | Current Status |
|---|---|---|---|---|
| 1 | **Downtown Raven** | `x: -520..+520, z: -520..+520` *(core sub-zone active)* | `(-165, 330)` + Core `(0, 0)` | **ACTIVE — Phase 2 Upgraded (15 real GLBs)** |
| 2 | **Old Raven** | `x: -1600..-520, z: -520..+520` | Legacy Bazaar `(0, -12)` | Planned — Phase 3 |
| 3 | **Financial District** | `x: +520..+1600, z: -520..+520` | Central Reserve `(-46, -145)` | Planned — Phase 4 |
| 4 | **Residential District** | `x: -1600..-520, z: +520..+1600` | Safe House `(-72, 66)`, Mansion `(-260, 135)` | Planned — Phase 5 |
| 5 | **Industrial Zone** | `x: +520..+1600, z: -1600..-520` | Steel Works `(315, -270)` | Core Prototype Active — Phase 6 |
| 6 | **Riverfront** | `x: -520..+520, z: +520..+1600` | Coastal South `(0, +610)` | Planned — Phase 7 |
| 7 | **Airport District** | `x: +520..+1600, z: +520..+1600` | Metro Airport `(270, 345)` | Core Prototype Active — Phase 8 |
| 8 | **Raven Cantonment** | `x: -520..+520, z: -1600..-520` | Army Base `(-340, -260)` | Core Prototype Active — Phase 9 |
| 9 | **Raven Hills** | `x: -1600..-520, z: -1600..-520` | West Ridge `(-560, -560)` | Planned — Phase 10 |

---

## 3. Connected Road Network Plan

| Road Tier | Width | Lanes | Speed Limit | Key Corridors |
|---|---|---|---|---|
| **Outer Ring Expressway** | `28 m` | 6-lane divided + shoulders | `120 km/h` | Perimeter loop at `±1420 m` connecting all outer districts with sweeping corner radii (`180 m`). |
| **NH-44 Highway Spine** | `22 m` | 4-lane divided + median | `110 km/h` | North–South spine `x = 0` from Toll Plaza (`z = -340`) through Downtown to Riverfront bridges (existing `x = 0` road preserved!). |
| **Major Arterial Roads** | `18 m` | 4-lane urban | `80 km/h` | East–West `z = -520`, `z = 0`, `z = +520`; North–South `x = -520`, `x = +520`. |
| **Urban Boulevards** | `15 m` | 2-lane + median + `3.2 m` sidewalks | `60 km/h` | Downtown Raven Avenues (`z = 290`, `z = 370`, `z = ±115`, `x = ±115`). |
| **Secondary Roads** | `12 m` | 2-lane striped | `45 km/h` | Service links to Airport, Industrial Depot, Cantonment Gate, Mansion Drive (`z = 147`). |
| **Local Residential / Bazaar Lanes** | `7–9 m` | 1–2 lane tight | `30 km/h` | Old Raven market streets, Residential Colony alleys, Downtown side streets. |
| **Service Roads** | `8–11 m` | Unmarked / concrete | `25 km/h` | West skyline service boulevard (`x = -304`), parking garage ramps, cargo loading aprons. |

### Grade Separations, Intersections & Water Crossings
- **Roundabouts:** Central Chowk (`0, 0`), Downtown Gateway (`0, 290`), Financial Plaza (`+520, 0`), Old Raven Gate (`-520, 0`).
- **Flyovers:** NH-44 Central Overpass (`x = 0, z: -180..+180`, planned `y = +8.5 m` deck when expanding beyond core) & Airport Express Flyover (`x: +115..+520`).
- **Underpasses:** Metro Line Sub-Passage linking Financial Plaza and Downtown concourse; Cantonment Security Underpass.
- **River Bridges:** Twin 4-lane suspension/beam bridges crossing the south Riverfront channel (`x = -165` Downtown South Bridge, `x = 0` NH-44 Bridge, `x = +315` Airport Causeway).
- **Pedestrian Crossings:** High-contrast zebra stripes + overhead traffic signal gantries at every arterial & boulevard junction.

---

## 4. Landmark Coordinates & Functional Gameplay Points

Every existing gameplay landmark remains at its exact current coordinate so zero missions or saves break:

| Landmark | Type | Coordinates `(x, z)` | Functional Interaction |
|---|---|---|---|
| Downtown Raven City | Hub / District | `(-165, 330)` | Real GLB skyline, shops, parking, transit, mission streets |
| Luxury Mansion & Garage | Safe House / Estate | `(-260, 135)` | Spawn, 4-car garage, respray, animated gate |
| Police Station (Thana) | Precinct | `(-72, -64)` | Wanted system hub, Star-3 breakout mission |
| City Hospital | Medical | `(74, 68)` | Health restoration `[F]` |
| Saffron Shopping Centre | Mall / Outfits | `(68, -48)` | Outfits, shops, food `[F]` |
| Metro Custom Garage | Garage | `(-44, 36)` | Vehicle spawn, tuning, paint, repair `[F]` |
| Bharat Petrol Station | Fuel / Repair | `(42, 38)` | Fuel & vehicle repair `[F]` |
| Metro Gold Reserve | Bank / Heist | `(-46, -145)` | Gold Reserve Heist `[F]` |
| Bazaar Safe House | Safe House | `(-72, 66)` | Starter hideout & heist drop-off |
| Sher-e-Punjab Dhaba | Restaurant | `(42, -245)` | Roadside food & mission hub |
| Red Cobra Yard | Gang Territory | `(155, 120)` | Rival combat mission |
| NH-44 Toll Plaza | Infrastructure | `(0, -340)` | Highway checkpoint & superbike race start |
| Military Zone (Army Base) | Cantonment | `(-340, -260)` | Barracks, helipad, radar, APC breakout |
| Industrial Zone | Freight / Steel | `(315, -270)` | Factories, container yard, truck convoy |
| International Airport | Aviation | `(270, 345)` | Terminal, runway `09/27`, ATC, aircraft |
| East Indian Village | Rural Hub | `(255, 0)` | Haveli, crops, village rally |

---

## 5. External 3D Asset Requirements Inventory

### Already Downloaded, Verified & Bundled (CC0 1.0 + User-Supplied)
All 14 Mint GLBs below were downloaded directly from Mint's verified sitemap (`https://mint.gg/free-3d-models/download/<slug>.glb`), verified as **CC0 1.0 Universal Public Domain**, and validated with a binary glTF v2 parser:
- **User-supplied (active):** `arjun_realistic.glb` (`6.53 MB`, protagonist), `arjun_malhotra_character_prototype.glb` (`320 KB`, fallback), `raven_city_downtown_district_v1.glb` (`5.68 MB`, Downtown core mesh).
- **Downtown Buildings (9 unique GLBs, 18.5K–20K tris each, 3 embedded PBR maps each):** `realistic_city_building.glb`, `glass_skyscraper_tower.glb`, `apartment_tower_block.glb`, `glass_office_building.glb`, `hotel_building.glb`, `modern_shopping_mall.glb`, `concrete_parking_garage.glb`, `art_deco_skyscraper.glb`, `neoclassical_bank_building.glb`.
- **Downtown Street & Transit Props (4 unique GLBs):** `double_arm_street_lamp.glb`, `hanging_traffic_light.glb`, `blank_roadside_billboard.glb`, `bus_stop_shelter.glb`.
- **Downtown Vegetation (1 unique GLB):** `neem_tree.glb`.

*Full per-file provenance table lives in `public/assets/buildings/downtown/ASSET_RECORD.md`.*

### Remaining Districts — Assets Needed Before Implementing Phases 3–10
- **Old Raven (Phase 3):** `indian_market_shop_row.glb`, `indian_kirana_grocery_shop.glb`, `indian_tea_stall.glb`, `indian_street_food_cart.glb`, `indian_house.glb`, temple precinct GLB, utility cable poles.
- **Financial District (Phase 4):** `elevated_metro_station.glb`, `blue_metro_train_car.glb`, additional curved glass corporate towers, plaza bollards/fountains.
- **Residential District (Phase 5):** `indian_apartment_building.glb`, `10_marla_house.glb`, `indian_haveli_mansion.glb`, school & clinic buildings, park benches.
- **Industrial Zone (Phase 6):** `abandoned_factory_building.glb`, `abandoned_warehouse_building.glb`, cargo cranes, shipping containers (PBR).
- **Riverfront (Phase 7):** Bridge spans, waterfront piers/bollards, boats/ferries, riverside cafe pavilion.
- **Airport District (Phase 8):** `airport_terminal_building.glb`, `airport_control_tower.glb`, hangars, jet bridges, parked airliners.
- **Raven Cantonment (Phase 9):** Barracks, security guardhouse, watchtower, armoured vehicle depot, `indian_army_soldier.glb`.
- **Raven Hills (Phase 10):** `cliffside_modern_house.glb`, banyan/pine/palm foliage variants, rocky cliff meshes, viewpoint pavilion.
- **Vehicles & Characters:** Rigged `player.glb` (with bones + animation clips to replace static `arjun_realistic.glb` when available), rigged `npc.glb`, `car.glb`, `taxi.glb`, `auto.glb`, `bus.glb`, `police.glb`, `cargo_truck.glb`, `army_truck.glb`.

---

## 6. Environment Asset-Loading & City Streaming Architecture

### Asset-Loading Pipeline (`src/game/underworld/assetManager.ts` + `assetManifest.ts`)
1. **Single Cached Loader:** One `GLTFLoader` instance with Promise deduplication (`cache` Map). Repeated buildings/props clone geometry/material references with zero duplicate network fetches.
2. **Pre-Flight Check:** `HEAD` request verifies HTTP 200 and non-HTML MIME type so missing optional assets never crash the engine or hang loaders.
3. **PBR Normalization:** `optimizeObjectMaterials` enforces `THREE.SRGBColorSpace` on albedo/emissive maps, `THREE.NoColorSpace` on normal/roughness/metalness/AO maps, renderer max anisotropy, and frustum culling.
4. **Honest Fallbacks & Records:** Every GLB slot has a registered procedural fallback and explicit `ASSET_RECORD.md` entry.

### Streaming Architecture (`src/game/underworld/worldStreaming.ts`)
- **Cell Grid:** `400 m × 400 m` spatial cells across the `3.2 km × 3.2 km` master grid (`8 × 8 = 64` cells).
- **Ring Tiers:**
  - `active` (full PBR GLB meshes, shadows, street props, NPCs & traffic AI active)
  - `proxy` (lightweight LOD box silhouettes, props hidden, NPCs paused)
  - `culled` (hidden from scene graph beyond quality view radius)
- **Throttled Updates:** Streaming checks run at `~4 Hz` using module-level scratch math — zero GC allocations per frame.
- **Graphics Quality Presets (`low` / `medium` / `high` / `ultra`):**

| Preset | DPR Cap | Shadow Map | Shadow Radius | Active Dist | LOD Proxy Dist | NPC Radius | Fog Density Scale |
|---|---|---|---|---|---|---|---|
| **Low** | `1.0×` | `512²` | `54 m` | `260 m` | `460 m` | `110 m` | `1.25×` |
| **Medium** | `1.25×` | `1024²` | `68 m` | `360 m` | `680 m` | `155 m` | `1.08×` |
| **High** | `1.5×` | `1024²` | `76 m` | `480 m` | `980 m` | `195 m` | `1.0×` |
| **Ultra** | `2.0×` | `2048²` | `92 m` | `640 m` | `1400 m` | `245 m` | `0.88×` |

---

## 7. Downtown Raven Development Plan (Phase 2 — Active Implementation)

1. **Preserve Core Supplied GLB:** Load `raven_city_downtown_district_v1.glb` at `(-165, 0.08, 330)` with vertex colors intact, computed normals, reflective clearcoat glass, wet rain-responsive asphalt, emissive amber/cyan neon, and 13 simplified building AABB colliders.
2. **Replace All Generic City Skyscraper Cubes:** Swap all 13 `cityBuilder.ts` generic procedural blocks cleanly using our **9 unique CC0 1.0 Mint architectural GLBs** (glass skyscraper, Art Deco tower, glass office HQ, luxury hotel, shopping mall, parking garage, neoclassical bank, apartment tower, commercial block) — **zero duplicate cubes**, varied architectural silhouettes!
3. **Frame Downtown Raven Perimeter:** Place flagship unique CC0 landmarks (Hotel, Shopping Mall, Parking Garage, Art Deco Skyscraper, Glass Office HQ, Neoclassical Bank) along Downtown's clear west/south skyline ridge (`x = -322`, `z = 466`) outside all drivable avenues (`Z = 290`, `Z = 370`).
4. **Upgrade Streetscape With Real GLB Props:** Place CC0 `double_arm_street_lamp.glb`, `hanging_traffic_light.glb`, `blank_roadside_billboard.glb` (fitted with glowing Indian city ad textures!), `bus_stop_shelter.glb`, and real `neem_tree.glb` boulevard trees with `THREE.LOD` switching and distance culling.
5. **Maintain Honest Limitations:** Exterior GLB shells do **not** contain walkable building interiors yet; `arjun_realistic.glb` remains static/unrigged until a rigged humanoid GLB is supplied.

---

## 8. Development Order & Verification Gate

1. ✅ **Master Plan & Streaming Architecture** (`RAVEN_CITY_MASTERPLAN.md` + `worldStreaming.ts`)
2. 🔄 **Downtown Raven** (Upgraded with 15 real GLBs — compile, lint, serve & verify before moving on!)
3. ⏳ Old Raven
4. ⏳ Financial District
5. ⏳ Residential District
6. ⏳ Industrial Zone
7. ⏳ Riverfront
8. ⏳ Airport District
9. ⏳ Raven Cantonment
10. ⏳ Raven Hills
11. ⏳ Full 3.2 km Expansion & World Optimization Pass
