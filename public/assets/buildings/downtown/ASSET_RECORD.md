# Downtown Raven City — External 3D Asset Record

Every external model listed below is physically present on disk, verified as a valid binary glTF v2 (`glTF` magic header), and served locally with zero external runtime fetches.

## 1. User-Supplied District Core

| Local File | Source | License | Bytes | Triangles | Attributes / Notes |
|---|---|---|---|---|---|
| `public/assets/districts/downtown/raven_city_downtown_district_v1.glb` | Decoded from user-supplied `raven_city_downtown_district_v1.glb.base64_41e442a8.txt` | User-supplied | 5,675,968 | 257,440 | 23 mesh groups, `POSITION` + `COLOR_0` vertex colors, normals computed at runtime (`computeVertexNormals()`), tuned PBR/clearcoat/emissive materials. |

## 2. Verified CC0 1.0 Public Domain Assets — Mint (`mint.gg`)

All 14 files below were downloaded directly from Mint's verified sitemap endpoints (`https://mint.gg/free-3d-models/download/<slug>.glb`) under **CC0 1.0 Universal Public Domain** (`https://creativecommons.org/publicdomain/zero/1.0/`).

### Architectural Buildings (9 Distinct GLBs — Zero Repetition)

| Local File | Model Name | Creator / Source | License | Bytes | Tris | Embedded PBR Maps |
|---|---|---|---|---|---|---|
| `public/assets/buildings/downtown/realistic_city_building.glb` | Realistic City Building | Mint (`mint.gg/free-3d-models/realistic-city-building`) | CC0 1.0 | 2,497,736 | 19,750 | 3 JPEG |
| `public/assets/buildings/downtown/glass_skyscraper_tower.glb` | Glass Skyscraper Tower | Mint (`mint.gg/free-3d-models/glass-skyscraper-tower`) | CC0 1.0 | 2,577,020 | 19,172 | 3 JPEG |
| `public/assets/buildings/downtown/apartment_tower_block.glb` | Apartment Tower Block | Mint (`mint.gg/free-3d-models/apartment-tower-block`) | CC0 1.0 | 3,795,088 | 19,944 | 3 JPEG |
| `public/assets/buildings/downtown/glass_office_building.glb` | Glass Office Building | Mint (`mint.gg/free-3d-models/glass-office-building`) | CC0 1.0 | 2,363,808 | 18,558 | 3 JPEG |
| `public/assets/buildings/downtown/hotel_building.glb` | Hotel Building | Mint (`mint.gg/free-3d-models/hotel-building`) | CC0 1.0 | 3,529,196 | 19,330 | 3 JPEG |
| `public/assets/buildings/downtown/modern_shopping_mall.glb` | Modern Shopping Mall | Mint (`mint.gg/free-3d-models/modern-shopping-mall`) | CC0 1.0 | 2,251,716 | 19,466 | 3 JPEG |
| `public/assets/buildings/downtown/concrete_parking_garage.glb` | Concrete Parking Garage | Mint (`mint.gg/free-3d-models/concrete-parking-garage`) | CC0 1.0 | 1,889,840 | 18,960 | 3 JPEG |
| `public/assets/buildings/downtown/art_deco_skyscraper.glb` | Art Deco Skyscraper | Mint (`mint.gg/free-3d-models/art-deco-skyscraper`) | CC0 1.0 | 3,064,872 | 19,358 | 3 JPEG |
| `public/assets/buildings/downtown/neoclassical_bank_building.glb` | Neoclassical Bank Building | Mint (`mint.gg/free-3d-models/neoclassical-bank-building`) | CC0 1.0 | 2,255,636 | 18,748 | 3 JPEG |

### Street Furniture & Transit Infrastructure (4 Distinct GLBs)

| Local File | Model Name | Creator / Source | License | Bytes | Tris | Embedded Maps |
|---|---|---|---|---|---|---|
| `public/assets/props/downtown/double_arm_street_lamp.glb` | Double Arm Street Lamp | Mint (`mint.gg/free-3d-models/double-arm-street-lamp`) | CC0 1.0 | 1,402,272 | 19,954 | 3 JPEG |
| `public/assets/props/downtown/hanging_traffic_light.glb` | Hanging Traffic Light | Mint (`mint.gg/free-3d-models/hanging-traffic-light`) | CC0 1.0 | 18,096 | 230 | 1 WebP (`EXT_texture_webp`) |
| `public/assets/props/downtown/blank_roadside_billboard.glb` | Blank Roadside Billboard | Mint (`mint.gg/free-3d-models/blank-roadside-billboard`) | CC0 1.0 | 3,181,544 | 19,992 | 3 JPEG |
| `public/assets/props/downtown/bus_stop_shelter.glb` | Bus Stop Shelter | Mint (`mint.gg/free-3d-models/bus-stop-shelter`) | CC0 1.0 | 1,947,916 | 18,890 | 3 JPEG |

### Vegetation (1 Distinct GLB)

| Local File | Model Name | Creator / Source | License | Bytes | Tris | Embedded PBR Maps |
|---|---|---|---|---|---|---|
| `public/assets/vegetation/downtown/neem_tree.glb` | Neem Tree | Mint (`mint.gg/free-3d-models/neem-tree`) | CC0 1.0 | 3,904,984 | 19,562 | 3 JPEG |

## Honest Limitations
- All buildings are exterior shells without walkable interiors.
- `hanging_traffic_light.glb` uses `EXT_texture_webp` (supported natively by modern browsers in Three.js `GLTFLoader`).
- `raven_city_downtown_district_v1.glb` uses baked vertex colors (`COLOR_0`) + runtime-computed normals rather than photographic facade maps.
