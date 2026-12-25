# Raven City HD & Arjun Mansion — World Asset Record

Both supplied GLB files are staged verbatim (unmodified) from the uploaded root files:

| File | Path | Bytes | Nodes | Meshes | Materials | Textures/Images | Animations | Bounds (Y-up) |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `raven_city_hd.glb` | `/assets/world/raven_city_hd.glb` | ~14 MB | 2,048 | 224 | 38 | 21 embedded PNGs | 0 | X: `[-313.86, 310.00]`, Y: `[-1.00, 53.75]`, Z: `[-300.00, 330.00]` |
| `arjun_mansion.glb` | `/assets/world/arjun_mansion.glb` | ~877 KB | 182 | 46 | 15 | 8 embedded PNGs | 0 | X: `[186.35, 287.65]`, Y: `[-0.60, 16.80]`, Z: `[119.35, 187.00]` |

## Mansion Comparison Decision
- `raven_city_hd.glb` mansion region (`Mansion*` nodes inside `X: 186..288, Z: 119..187`): **182 nodes, 76,850 triangles, 230,550 vertices**.
- Standalone `arjun_mansion.glb`: **182 nodes, 76,850 triangles, 230,550 vertices**.
- Node name difference: **0 unique nodes in standalone**, **0 unique nodes in embedded city mansion**.
- **Decision**: Retain the mansion already embedded inside `raven_city_hd.glb` so zero geometry is duplicated. `arjun_mansion.glb` is staged as a verified replacement source.

## Structural Findings (Honest Audit)
1. **Interior geometry**: Neither GLB contains interior rooms (no bedroom, living room, hallway, stairs, or furniture meshes). The playable interior suite (`src/game/underworld/world/mansionInterior.ts`) is an explicit, portal-linked interior chamber accessed through the Mansion Front Door at `(237, 0.25, 149.5)`.
2. **Gates & barriers**: `MansionGate_dark/gold`, `MansionGarage_metal`, `BarrierArm_white/red`, and `TollBarriers_white/red` are merged static meshes with no separate hinge pivot nodes. When toggled open, they animate smoothly by vertical retraction/lift along Y (not invented hinge pivots) and disable their corresponding collision boxes.
3. **Decorative vehicles/aircraft**: All `car_*`, `PoliceCars_*`, `Ambulances_*`, and `Aircraft_*` meshes inside `raven_city_hd.glb` are static merged decorative props without wheel/steering/seat hierarchy and are NOT converted into drivable vehicles. Playable vehicles are spawned through the game's existing modular vehicle system.
4. **Instancing optimization**: `tree0` (388×2 meshes), `tree1` (432×2 meshes), and `palm` (35×2 meshes) share 6 base geometry+material pairs and are consolidated into 6 `THREE.InstancedMesh` draw calls at load time while preserving exact positions, transforms, materials, and shadows.
