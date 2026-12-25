# Phase 1: Protagonist Character — External Asset Record

> **Current Status (Honest Report)**: **Animated user-supplied GLB actively integrated (`arjun_animated.glb`)!**
> Primary file: `arjun_animated.glb` (`9,361,048` bytes, copied byte-for-byte to `public/assets/characters/protagonist/arjun_animated.glb`).
> - **glTF Inspection**: 1 scene, 65 nodes, 12 skinned meshes (`tank`, `jeans`, `belt`, `shoes`, `buckle57`, `buckle52`, `buckle75`, `buckle25`, `buckle55`, `skin`, `eye_l`, `eye_r`), 1 skin with **53 bones**, 12 PBR materials, **12 animation clips** (`Idle`, `Walk`, `Run`, `CrouchIdle`, `CrouchWalk`, `Jump`, `PistolAim`, `PistolShoot`, `Punch`, `HitReact`, `Death`, `Wave`).
> - **Orientation & Scale**: Authored facing `+Z`, height `1.827m`. Rotated `180°` (`rotation.y = Math.PI`) to face `-Z`, scaled uniformly to `1.80m`, centered horizontally around `belt`, and grounded flush at `y = 0`.
> - **Weapon Attachment**: Parented directly to the `hand_r` bone with inherited world-scale compensation and tunable offsets (`ARJUN_HAND_R_WEAPON_POSITION` / `ARJUN_HAND_R_WEAPON_ROTATION` in `CharacterConfig.ts`) aligned to point forward during `PistolAim`.
> - **Animations**: Driven by `ArjunAnimationController` (`src/game/underworld/character/ArjunAnimationController.ts`) using one `THREE.AnimationMixer`, `0.2s` cross-fades, `LoopOnce` one-shots, `Death` clamp & input lock until respawn, speed/air-time matching, and split upper/lower body blending for moving + aiming/shooting.
> - **Controls**: `Z`/`Left Ctrl` toggle crouch, `T` wave, right-click aim, left-click shoot, `Q` punch, `Space` jump.
> - **Fallbacks**: `arjun_realistic.glb` (fallback #1, static), `arjun_malhotra_character_prototype.glb` (fallback #2, static), followed by procedural `protagonistBuilder.ts`.

## Exact Drop-In File Locations

### 1. Main Protagonist Character
Active animated path:
- `public/assets/characters/protagonist/arjun_animated.glb`
  *(Fallbacks also auto-detected: `public/assets/characters/protagonist/arjun_realistic.glb`, `public/assets/characters/protagonist/arjun_malhotra_character_prototype.glb`, `public/assets/characters/protagonist/model/protagonist.glb`, `public/models/player.glb`)*

Optional standalone PBR texture overrides (if not embedded in the GLB):
- `public/assets/characters/protagonist/textures/`

### 2. Optional Standalone Humanoid Animations (Mixamo-compatible GLB)
If animations are **not** embedded inside `protagonist.glb`, drop individual single-clip GLBs here:
- `public/assets/animations/humanoid/idle.glb`
- `public/assets/animations/humanoid/walk.glb`
- `public/assets/animations/humanoid/run.glb`
- `public/assets/animations/humanoid/sprint.glb`
- `public/assets/animations/humanoid/jump.glb`
- `public/assets/animations/humanoid/land.glb`
- `public/assets/animations/humanoid/crouch.glb`
- `public/assets/animations/humanoid/aim.glb`
- `public/assets/animations/humanoid/fire.glb`
- `public/assets/animations/humanoid/reload.glb`
- `public/assets/animations/humanoid/sit_bike.glb`
- `public/assets/animations/humanoid/drive_car.glb`
- `public/assets/animations/humanoid/punch.glb`

### 3. Optional External Firearm Props (GLB/glTF)
Drop firearm GLBs named by weapon ID (grip centered at origin, barrel pointing forward along `-Z`):
- `public/assets/weapons/firearms/pistol.glb`
- `public/assets/weapons/firearms/revolver.glb`
- `public/assets/weapons/firearms/shotgun.glb`
- `public/assets/weapons/firearms/smg.glb`
- `public/assets/weapons/firearms/assault_rifle.glb`
- `public/assets/weapons/firearms/sniper_rifle.glb`
- `public/assets/weapons/firearms/rpg.glb`

## Skeleton & Naming Requirements
- **Height**: Automatically scaled to `1.78m` and grounded at `y = 0`.
- **Right-Hand Bone**: Named matching `RightHand`, `mixamorig:RightHand`, `hand_r`, `hand.r`, or `WristR`.
- **Customization Material/Mesh Slots**: Names containing `skin`/`face`/`head`, `hair`/`beard`, `jacket`/`shirt`/`top`, `pants`/`trousers`/`jeans`, `watch`/`chain`/`accent`, `cap`/`hat`.
- **Recommended Polygon Budget**: 15,000 – 45,000 triangles for protagonist (with 1K–2K embedded albedo, normal, roughness, and metallic maps).

## Asset License Record (Fill in upon upload)

| Asset File | Asset Name | Source Library | Creator | License | Status |
|---|---|---|---|---|---|
| `protagonist.glb` | *Pending upload* | Sketchfab / Fab / CGTrader / Mixamo | — | — | Pending manual upload |
| `pistol.glb` | *Pending upload* | Sketchfab / Fab / CGTrader | — | — | Pending manual upload |
| `assault_rifle.glb` | *Pending upload* | Sketchfab / Fab / CGTrader | — | — | Pending manual upload |
| `humanoid/*.glb` | *Pending upload* | Mixamo / compatible library | — | — | Pending manual upload |

*(Note: Verify commercial/project license terms on each asset's download page before bundling.)*
