# Indian Underworld — External 3D Asset Guide

This folder stores optional drop-in external 3D assets (GLB/GLTF, PBR textures, HDRIs, and audio).
Missing assets automatically fall back to the built-in procedural models with a single deduplicated console warning.

## Currently Bundled Assets
- `public/models/bike.glb` — Active player motorcycle GLB (includes `HandlebarAssembly`, `FrontWheel`, and `RearWheel` pivots for wheel rotation, handlebar steering, corner leaning, and shadows).

## Ready Drop-In Slots (`public/models/`)
Place these GLB files in `public/models/` to immediately upgrade gameplay visuals (no code edits required):
- `car.glb` — Standard sedans/cars (loaded once, cloned per car)
- `taxi.glb` — Heritage taxis
- `auto.glb` — Auto-rickshaws
- `bus.glb` — City/highway buses
- `police.glb` — Police ground pursuit vehicles
- `player.glb` — Rigged player character (`SkeletonUtils.clone` + `AnimationMixer`)
- `npc.glb` — Rigged NPCs & crew companions

### Expected Naming Conventions
- **Vehicles**: Name wheel meshes/groups containing `wheel`, `tyre`, `tire`, or `rim` (with `front`/`_f`/`_fl`/`_fr` for front wheels and `rear`/`_r`/`_rl`/`_rr` for rear wheels). For motorcycles, group forks + handlebars + front wheel inside `HandlebarAssembly`.
- **Characters**: Include animation clips matching `idle`, `walk`, `run`, `punch` (optional: `jump`, `sit`, `drive`) and a right-hand bone matching `RightHand`, `hand_r`, `hand.r`, or `mixamorigRightHand` so weapons mount cleanly.

## Extended Asset Folders (`public/assets/`)
- `characters/` — Additional rigged character GLBs
- `motorcycles/` — Additional bike GLBs
- `cars/` — Additional sports car / SUV GLBs
- `trucks/` — `cargo_truck.glb`
- `buses/` — Additional bus GLBs
- `police/` — Additional police unit GLBs
- `military/` — `army_truck.glb`
- `buildings/` — Modular building GLBs
- `mansion/` — `mansion_furniture.glb`
- `environment/` — Props, streetlamps, barriers
- `vegetation/` — `tree.glb`
- `weapons/` — Weapon GLBs
- `aircraft/` — Helicopter/airplane GLBs
- `textures/` — Seamless PBR texture sets (albedo, normal, roughness, metalness, AO)
- `audio/` — SFX & ambient audio files

## Verified Free CC0 Asset Sources (Commercial-Use Permitted)
Automatic internet downloads are disabled in this workspace. You can download CC0 game-ready GLB/GLTF/PBR packs manually from:
- **Kenney** (CC0 Car Kit, City Kit, modular vehicles/roads): https://kenney.nl
- **Quaternius** (CC0 rigged modular characters, vehicles, environment kits): https://quaternius.com
- **Poly Haven** (CC0 HDRIs, PBR textures, glTF/GLB models): https://polyhaven.com
