import * as THREE from 'three';
import type { ProceduralTextureSet } from '../textures';
import { assetManager, type LoadedAssetRecord } from './assetManager';
import type { ColliderBox } from './cityBuilder';
import type { DistrictStreamState } from './worldStreaming';

export const DOWNTOWN_ORIGIN = { x: -165, y: 0.08, z: 330 } as const;
export const DOWNTOWN_BOUNDS = {
  minX: DOWNTOWN_ORIGIN.x - 130,
  maxX: DOWNTOWN_ORIGIN.x + 130,
  minZ: DOWNTOWN_ORIGIN.z - 110,
  maxZ: DOWNTOWN_ORIGIN.z + 110,
} as const;

export const DOWNTOWN_ASSETS = {
  districtGlb: '/assets/districts/downtown/raven_city_downtown_district_v1.glb',
  // 9 distinct CC0 1.0 architectural GLBs by Mint (zero repetitive skyline cubes!)
  realisticCityBuilding: '/assets/buildings/downtown/realistic_city_building.glb',
  glassSkyscraperTower: '/assets/buildings/downtown/glass_skyscraper_tower.glb',
  apartmentTowerBlock: '/assets/buildings/downtown/apartment_tower_block.glb',
  glassOfficeBuilding: '/assets/buildings/downtown/glass_office_building.glb',
  hotelBuilding: '/assets/buildings/downtown/hotel_building.glb',
  modernShoppingMall: '/assets/buildings/downtown/modern_shopping_mall.glb',
  concreteParkingGarage: '/assets/buildings/downtown/concrete_parking_garage.glb',
  artDecoSkyscraper: '/assets/buildings/downtown/art_deco_skyscraper.glb',
  neoclassicalBankBuilding: '/assets/buildings/downtown/neoclassical_bank_building.glb',
  // 4 distinct CC0 1.0 street furniture & transit infrastructure GLBs
  doubleArmStreetLamp: '/assets/props/downtown/double_arm_street_lamp.glb',
  hangingTrafficLight: '/assets/props/downtown/hanging_traffic_light.glb',
  blankRoadsideBillboard: '/assets/props/downtown/blank_roadside_billboard.glb',
  busStopShelter: '/assets/props/downtown/bus_stop_shelter.glb',
  // 1 authentic Indian boulevard vegetation GLB
  neemTree: '/assets/vegetation/downtown/neem_tree.glb',
} as const;

export interface DowntownBuildStatus {
  districtLoaded: boolean;
  districtMeshCount: number;
  externalBuildingModelsLoaded: string[];
  externalPropsLoaded: string[];
  externalInstancesPlaced: number;
}

export interface DowntownDistrictResult {
  root: THREE.Group;
  colliders: ColliderBox[];
  getStatus: () => DowntownBuildStatus;
  setStreamState: (state: DistrictStreamState) => void;
  update: (time: number, nightFactor: number, wetness: number, playerX: number, playerZ: number) => void;
  dispose: () => void;
}

/**
 * Decodes a Base64-encoded GLB string (whitespace-tolerant) into a raw binary ArrayBuffer.
 */
export function decodeBase64ToArrayBuffer(base64Text: string): ArrayBuffer {
  const clean = base64Text.replace(/\s+/g, '');
  const binary = atob(clean);
  const len = binary.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes.buffer;
}

/**
 * Verified simplified building AABBs extracted directly from raven_city_downtown_district_v1.glb
 * (y >= 10.5m, connected components merged cleanly, keeping both main avenues Z=-68..-26 & Z=+6..+66
 * and all cross-streets 100% open and drivable).
 */
const DOWNTOWN_LOCAL_COLLIDERS: ColliderBox[] = [
  { minX: 8, maxX: 36, minZ: -90, maxZ: -68 },
  { minX: -96, maxX: -68, minZ: -88, maxZ: -70 },
  { minX: -60, maxX: -38, minZ: -88, maxZ: -70 },
  { minX: 44, maxX: 94, minZ: -88, maxZ: -68 },
  { minX: -84, maxX: -42, minZ: -26, maxZ: -2 },
  { minX: 16, maxX: 40, minZ: -20, maxZ: 0 },
  { minX: 54, maxX: 74, minZ: -18, maxZ: 2 },
  { minX: -24, maxX: 0, minZ: -16, maxZ: 6 },
  { minX: -96, maxX: -68, minZ: 66, maxZ: 84 },
  { minX: -62, maxX: -36, minZ: 66, maxZ: 88 },
  { minX: 46, maxX: 94, minZ: 66, maxZ: 88 },
  { minX: -30, maxX: -2, minZ: 68, maxZ: 86 },
  { minX: 8, maxX: 36, minZ: 68, maxZ: 86 },
];

export type MintBuildingKey =
  | 'realistic_city'
  | 'glass_skyscraper'
  | 'apartment_tower'
  | 'glass_office'
  | 'hotel'
  | 'modern_mall'
  | 'concrete_parking'
  | 'art_deco_skyscraper'
  | 'neoclassical_bank';

export interface Cc0BuildingPlacement {
  key: MintBuildingKey;
  x: number;
  z: number;
  targetHeight: number;
  rotY: number;
  footprintW: number;
  footprintD: number;
  /** Optional index in cityBuilder generic skyscraper blocks replaced cleanly once loaded. */
  replacesCityBlockIdx?: number;
}

/**
 * Varied placements across all 9 distinct CC0 1.0 Mint architectural GLBs:
 * 1) Replaces ALL 13 generic procedural box skyscrapers in cityBuilder.ts (zero duplication!).
 * 2) Adds 6 flagship Downtown Raven perimeter landmarks along clear west/south skyline pads
 *    without blocking NH-44 Highway (X=0), avenues (Z=290, Z=370), Airport, or Mansion.
 */
export const CC0_BUILDING_PLACEMENTS: Cc0BuildingPlacement[] = [
  // Replacing all 13 existing generic cityBuilder.ts procedural skyscrapers (diverse silhouettes!)
  { key: 'glass_skyscraper', x: -75, z: -148, targetHeight: 42, rotY: 0, footprintW: 24, footprintD: 20, replacesCityBlockIdx: 0 },
  { key: 'art_deco_skyscraper', x: 52, z: -148, targetHeight: 58, rotY: Math.PI / 2, footprintW: 24, footprintD: 22, replacesCityBlockIdx: 1 },
  { key: 'glass_office', x: 85, z: -148, targetHeight: 32, rotY: -Math.PI / 2, footprintW: 22, footprintD: 20, replacesCityBlockIdx: 2 },
  { key: 'hotel', x: -162, z: -64, targetHeight: 36, rotY: Math.PI / 2, footprintW: 26, footprintD: 24, replacesCityBlockIdx: 3 },
  { key: 'concrete_parking', x: -162, z: 68, targetHeight: 16, rotY: Math.PI / 2, footprintW: 24, footprintD: 22, replacesCityBlockIdx: 4 },
  { key: 'apartment_tower', x: -152, z: -148, targetHeight: 40, rotY: 0, footprintW: 24, footprintD: 22, replacesCityBlockIdx: 5 },
  { key: 'modern_mall', x: 152, z: -64, targetHeight: 20, rotY: -Math.PI / 2, footprintW: 26, footprintD: 22, replacesCityBlockIdx: 6 },
  { key: 'realistic_city', x: 152, z: -148, targetHeight: 30, rotY: 0, footprintW: 22, footprintD: 20, replacesCityBlockIdx: 7 },
  { key: 'apartment_tower', x: -68, z: 152, targetHeight: 30, rotY: Math.PI, footprintW: 26, footprintD: 22, replacesCityBlockIdx: 8 },
  { key: 'glass_office', x: 68, z: 152, targetHeight: 40, rotY: Math.PI, footprintW: 24, footprintD: 22, replacesCityBlockIdx: 9 },
  { key: 'neoclassical_bank', x: 18, z: 155, targetHeight: 20, rotY: Math.PI, footprintW: 24, footprintD: 18, replacesCityBlockIdx: 10 },
  { key: 'realistic_city', x: 76, z: -86, targetHeight: 26, rotY: -Math.PI / 2, footprintW: 20, footprintD: 16, replacesCityBlockIdx: 11 },
  { key: 'concrete_parking', x: -72, z: -96, targetHeight: 14, rotY: Math.PI / 2, footprintW: 19, footprintD: 14, replacesCityBlockIdx: 12 },

  // 6 flagship CC0 Mint landmarks framing Downtown Raven City (outside both avenues Z=290, Z=370)
  { key: 'art_deco_skyscraper', x: -322, z: 256, targetHeight: 64, rotY: Math.PI / 2, footprintW: 22, footprintD: 22 },
  { key: 'hotel', x: -322, z: 330, targetHeight: 44, rotY: Math.PI / 2, footprintW: 26, footprintD: 22 },
  { key: 'modern_mall', x: -322, z: 404, targetHeight: 22, rotY: Math.PI / 2, footprintW: 26, footprintD: 22 },
  { key: 'glass_skyscraper', x: -62, z: 466, targetHeight: 58, rotY: Math.PI, footprintW: 22, footprintD: 22 },
  { key: 'glass_office', x: -165, z: 466, targetHeight: 44, rotY: Math.PI, footprintW: 26, footprintD: 20 },
  { key: 'neoclassical_bank', x: -245, z: 466, targetHeight: 24, rotY: Math.PI, footprintW: 26, footprintD: 22 },
];

const MODEL_KEY_TO_URL: Record<MintBuildingKey, string> = {
  realistic_city: DOWNTOWN_ASSETS.realisticCityBuilding,
  glass_skyscraper: DOWNTOWN_ASSETS.glassSkyscraperTower,
  apartment_tower: DOWNTOWN_ASSETS.apartmentTowerBlock,
  glass_office: DOWNTOWN_ASSETS.glassOfficeBuilding,
  hotel: DOWNTOWN_ASSETS.hotelBuilding,
  modern_mall: DOWNTOWN_ASSETS.modernShoppingMall,
  concrete_parking: DOWNTOWN_ASSETS.concreteParkingGarage,
  art_deco_skyscraper: DOWNTOWN_ASSETS.artDecoSkyscraper,
  neoclassical_bank: DOWNTOWN_ASSETS.neoclassicalBankBuilding,
};

interface CachedGlbMetrics {
  record: LoadedAssetRecord;
  box: THREE.Box3;
  size: THREE.Vector3;
  center: THREE.Vector3;
}

/**
 * Builds Downtown Raven City from the user-supplied GLB (`raven_city_downtown_district_v1.glb`)
 * plus 14 verified CC0 1.0 Mint GLBs (9 distinct buildings, 4 street/transit props, Indian Neem tree)
 * with THREE.LOD, streaming states, PBR tuning, illuminated Indian billboards, rain puddles,
 * night emissive neon, simplified building colliders, and wide avenue connectors to NH-44 Highway.
 */
export function buildDowntownRavenCity(
  textures: ProceduralTextureSet,
  options?: {
    onCityBlocksReplaced?: (indices: number[]) => void;
    onStatus?: (msg: string) => void;
  }
): DowntownDistrictResult {
  const root = new THREE.Group();
  root.name = 'DowntownRavenCityDistrict';

  const colliders: ColliderBox[] = [];
  const ownGeos: THREE.BufferGeometry[] = [];
  const ownMats: THREE.Material[] = [];
  const ownTex: THREE.Texture[] = [];
  const roadMats: THREE.MeshStandardMaterial[] = [];
  const neonAmberMats: THREE.MeshStandardMaterial[] = [];
  const neonCyanMats: THREE.MeshStandardMaterial[] = [];
  const poolMats: THREE.MeshBasicMaterial[] = [];
  const bulbMats: THREE.MeshBasicMaterial[] = [];
  const beaconMats: THREE.MeshBasicMaterial[] = [];
  const lodNodes: THREE.LOD[] = [];
  const billboardAdMats: THREE.MeshStandardMaterial[] = [];

  const streetDetailGroup = new THREE.Group();
  streetDetailGroup.name = 'DowntownStreetDetails';
  root.add(streetDetailGroup);

  const fallbackLampGroup = new THREE.Group();
  streetDetailGroup.add(fallbackLampGroup);
  const fallbackTreeGroup = new THREE.Group();
  streetDetailGroup.add(fallbackTreeGroup);

  let districtRoot: THREE.Object3D | null = null;
  let streamState: DistrictStreamState = 'active';
  let districtLoaded = false;
  let districtMeshCount = 0;
  const externalBuildingModelsLoaded: string[] = [];
  const externalPropsLoaded: string[] = [];
  let externalInstancesPlaced = 0;
  let disposed = false;

  const tg = <T extends THREE.BufferGeometry>(g: T): T => {
    ownGeos.push(g);
    return g;
  };
  const tm = <T extends THREE.Material>(m: T): T => {
    ownMats.push(m);
    return m;
  };
  const cloneTex = (t: THREE.CanvasTexture, rx: number, ry: number) => {
    const c = t.clone();
    c.needsUpdate = true;
    c.repeat.set(rx, ry);
    ownTex.push(c);
    return c;
  };

  // --- 1. REGISTER VERIFIED COLLIDERS (translated to world coordinates) ---
  for (const b of DOWNTOWN_LOCAL_COLLIDERS) {
    colliders.push({
      minX: DOWNTOWN_ORIGIN.x + b.minX - 0.3,
      maxX: DOWNTOWN_ORIGIN.x + b.maxX + 0.3,
      minZ: DOWNTOWN_ORIGIN.z + b.minZ - 0.3,
      maxZ: DOWNTOWN_ORIGIN.z + b.maxZ + 0.3,
    });
  }
  for (const p of CC0_BUILDING_PLACEMENTS) {
    if (p.replacesCityBlockIdx !== undefined) continue;
    colliders.push({
      minX: p.x - p.footprintW * 0.5 - 0.3,
      maxX: p.x + p.footprintW * 0.5 + 0.3,
      minZ: p.z - p.footprintD * 0.5 - 0.3,
      maxZ: p.z + p.footprintD * 0.5 + 0.3,
    });
  }

  // --- 2. BASE PLAZA APRON + CONNECTOR AVENUES TO NH-44 HIGHWAY (x = 0) ---
  const plazaMat = tm(
    new THREE.MeshStandardMaterial({
      color: 0x52504b,
      map: cloneTex(textures.concrete, 18, 16),
      normalMap: cloneTex(textures.concreteNormal, 18, 16),
      normalScale: new THREE.Vector2(0.42, 0.42),
      roughness: 0.9,
      metalness: 0.04,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    })
  );
  const plazaPad = new THREE.Mesh(tg(new THREE.PlaneGeometry(316, 290)), plazaMat);
  plazaPad.rotation.x = -Math.PI / 2;
  plazaPad.position.set(DOWNTOWN_ORIGIN.x - 16, 0.025, DOWNTOWN_ORIGIN.z + 18);
  plazaPad.receiveShadow = true;
  root.add(plazaPad);

  const addConnectorRoad = (x: number, z: number, width: number, length: number, rotZ = Math.PI / 2) => {
    const repY = Math.max(1, length / 22);
    const mat = tm(
      new THREE.MeshStandardMaterial({
        map: cloneTex(textures.cityRoad, 1, repY),
        normalMap: cloneTex(textures.cityRoadNormal, 1, repY),
        normalScale: new THREE.Vector2(0.65, 0.65),
        roughnessMap: cloneTex(textures.cityRoadRoughness, 1, repY),
        roughness: 0.88,
        metalness: 0.06,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -2,
      })
    );
    roadMats.push(mat);
    const mesh = new THREE.Mesh(tg(new THREE.PlaneGeometry(width, length)), mat);
    mesh.rotation.x = -Math.PI / 2;
    mesh.rotation.z = rotZ;
    mesh.position.set(x, 0.088, z);
    mesh.receiveShadow = true;
    root.add(mesh);
  };
  addConnectorRoad(-24, 290, 15, 58, Math.PI / 2);
  addConnectorRoad(-24, 370, 15, 58, Math.PI / 2);
  addConnectorRoad(-304, 330, 11, 210, 0);

  // Subtle pedestrian zebra crossings at Downtown gateway intersections
  const stripeMat = tm(
    new THREE.MeshBasicMaterial({
      color: 0xeae6dc,
      transparent: true,
      opacity: 0.72,
      polygonOffset: true,
      polygonOffsetFactor: -4,
      polygonOffsetUnits: -4,
    })
  );
  const stripeGeo = tg(new THREE.PlaneGeometry(3.2, 0.7));
  for (const gz of [290, 370]) {
    for (let s = -5; s <= 5; s += 2) {
      const st = new THREE.Mesh(stripeGeo, stripeMat);
      st.rotation.x = -Math.PI / 2;
      st.position.set(-14, 0.098, gz + s);
      streetDetailGroup.add(st);
    }
  }

  // --- 3. GATEWAY SIGNAGE & STREET INFRASTRUCTURE (FALLBACKS HIDDEN WHEN CC0 GLBs LOAD) ---
  const poleMat = tm(new THREE.MeshStandardMaterial({ color: 0x262a30, metalness: 0.72, roughness: 0.36 }));
  const signGantryPositions: Array<[number, number]> = [
    [-16, 290],
    [-16, 370],
  ];
  for (const [gx, gz] of signGantryPositions) {
    const tex = textures.createSignTexture(
      'DOWNTOWN RAVEN CITY',
      'डाउनटाउन रेवन सिटी · CENTRAL HUB',
      '#111827',
      '#f9fafb',
      '#f59e0b'
    );
    ownTex.push(tex);
    const signBoard = new THREE.Mesh(
      tg(new THREE.BoxGeometry(0.45, 2.35, 11.4)),
      tm(new THREE.MeshStandardMaterial({ map: tex, roughness: 0.45, metalness: 0.15 }))
    );
    signBoard.position.set(gx, 6.8, gz);
    signBoard.castShadow = true;
    streetDetailGroup.add(signBoard);
    for (const dz of [-8.2, 8.2]) {
      const col = new THREE.Mesh(tg(new THREE.CylinderGeometry(0.24, 0.3, 7.2, 8)), poleMat);
      col.position.set(gx, 3.6, gz + dz);
      col.castShadow = true;
      streetDetailGroup.add(col);
    }
    const cross = new THREE.Mesh(tg(new THREE.BoxGeometry(0.4, 0.38, 16.8)), poleMat);
    cross.position.set(gx, 7.9, gz);
    streetDetailGroup.add(cross);
  }

  // Lamp positions (shared between warm sodium night glow pools & CC0 double_arm_street_lamp.glb!)
  const lampCoords: Array<[number, number, number]> = [
    [-30, 280, Math.PI / 2],
    [-14, 280, Math.PI / 2],
    [-30, 300, Math.PI / 2],
    [-14, 300, Math.PI / 2],
    [-30, 360, Math.PI / 2],
    [-14, 360, Math.PI / 2],
    [-30, 380, Math.PI / 2],
    [-14, 380, Math.PI / 2],
  ];
  const lampPoleInst = new THREE.InstancedMesh(tg(new THREE.CylinderGeometry(0.1, 0.16, 7.2, 8)), poleMat, lampCoords.length);
  const lampBulbMat = tm(new THREE.MeshBasicMaterial({ color: 0xffdf9e }));
  bulbMats.push(lampBulbMat);
  const lampBulbInst = new THREE.InstancedMesh(tg(new THREE.BoxGeometry(0.65, 0.14, 0.35)), lampBulbMat, lampCoords.length);
  const poolMat = tm(
    new THREE.MeshBasicMaterial({
      color: 0xffcc70,
      map: textures.contactShadow,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -3,
    })
  );
  poolMats.push(poolMat);
  const poolInst = new THREE.InstancedMesh(tg(new THREE.PlaneGeometry(15, 15)), poolMat, lampCoords.length);
  const dummy = new THREE.Object3D();
  lampCoords.forEach(([lx, lz], i) => {
    dummy.position.set(lx, 3.6, lz);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    lampPoleInst.setMatrixAt(i, dummy.matrix);

    dummy.position.set(lx, 7.1, lz);
    dummy.updateMatrix();
    lampBulbInst.setMatrixAt(i, dummy.matrix);

    dummy.position.set(lx, 0.13, lz);
    dummy.rotation.set(-Math.PI / 2, 0, 0);
    dummy.updateMatrix();
    poolInst.setMatrixAt(i, dummy.matrix);
  });
  lampPoleInst.instanceMatrix.needsUpdate = true;
  lampBulbInst.instanceMatrix.needsUpdate = true;
  poolInst.instanceMatrix.needsUpdate = true;
  lampPoleInst.computeBoundingSphere();
  lampBulbInst.computeBoundingSphere();
  poolInst.computeBoundingSphere();
  fallbackLampGroup.add(lampPoleInst, lampBulbInst);
  streetDetailGroup.add(poolInst);

  // Boulevard tree coordinates (shared by fallback & real CC0 neem_tree.glb!)
  const treeCoords: Array<[number, number, number]> = [
    [-22, 276, 1.0], [-22, 304, 1.05], [-22, 356, 0.96], [-22, 384, 1.08],
    [-312, 286, 1.1], [-312, 304, 0.95], [-312, 358, 1.12], [-312, 378, 1.0],
    [-112, 450, 1.06], [-136, 450, 0.98], [-204, 450, 1.08], [-220, 450, 0.95],
  ];
  const trunkInst = new THREE.InstancedMesh(
    tg(new THREE.CylinderGeometry(0.22, 0.36, 4.2, 8)),
    tm(new THREE.MeshStandardMaterial({ color: 0x5c4033, roughness: 0.92 })),
    treeCoords.length
  );
  const crownInst = new THREE.InstancedMesh(
    tg(new THREE.DodecahedronGeometry(2.2, 1)),
    tm(new THREE.MeshStandardMaterial({ color: 0x2f6f36, roughness: 0.86 })),
    treeCoords.length
  );
  treeCoords.forEach(([tx, tz, sc], i) => {
    dummy.position.set(tx, 2.0 * sc, tz);
    dummy.rotation.set(0, i * 0.9, 0);
    dummy.scale.setScalar(sc);
    dummy.updateMatrix();
    trunkInst.setMatrixAt(i, dummy.matrix);
    dummy.position.set(tx, 4.6 * sc, tz);
    dummy.scale.set(sc * 1.1, sc * 0.9, sc);
    dummy.updateMatrix();
    crownInst.setMatrixAt(i, dummy.matrix);
  });
  trunkInst.instanceMatrix.needsUpdate = true;
  crownInst.instanceMatrix.needsUpdate = true;
  trunkInst.computeBoundingSphere();
  crownInst.computeBoundingSphere();
  fallbackTreeGroup.add(trunkInst, crownInst);

  // Rooftop aviation warning beacons on tallest Downtown Raven spires
  const beaconMat = tm(new THREE.MeshBasicMaterial({ color: 0xff3b30 }));
  beaconMats.push(beaconMat);
  for (const [bx, by, bz] of [
    [DOWNTOWN_ORIGIN.x - 12, 83.9, DOWNTOWN_ORIGIN.z - 5],
    [DOWNTOWN_ORIGIN.x - 63, 57.6, DOWNTOWN_ORIGIN.z - 14],
    [DOWNTOWN_ORIGIN.x + 28, 61.9, DOWNTOWN_ORIGIN.z - 10],
    [-322, 64.9, 256],
    [-62, 58.9, 466],
    [52, 58.9, -148],
  ]) {
    const b = new THREE.Mesh(tg(new THREE.SphereGeometry(0.45, 8, 8)), beaconMat);
    b.position.set(bx, by, bz);
    root.add(b);
  }

  // --- 4. LOAD USER-SUPPLIED DOWNTOWN DISTRICT GLB (5.68 MB binary) ---
  const applyDistrictPbrMaterials = (sceneRoot: THREE.Object3D): number => {
    let count = 0;
    sceneRoot.traverse((obj) => {
      if (!(obj as THREE.Mesh).isMesh) return;
      count += 1;
      const mesh = obj as THREE.Mesh;
      const name = (mesh.name || '').toLowerCase();
      const geo = mesh.geometry;
      if (geo && !geo.attributes.normal) {
        geo.computeVertexNormals();
      }
      const hasVertexColors = Boolean(geo?.attributes.color);
      const isGroundSlab = name === 'asphalt' || name === 'lane';
      mesh.castShadow = !isGroundSlab && name !== 'concrete_dark';
      mesh.receiveShadow = true;
      mesh.frustumCulled = true;

      let mat: THREE.Material;
      if (name === 'glass_blue' || name === 'glass_reflect' || name === 'glass_light') {
        mat = tm(
          new THREE.MeshPhysicalMaterial({
            color: 0xffffff,
            vertexColors: hasVertexColors,
            roughness: name === 'glass_light' ? 0.1 : 0.14,
            metalness: name === 'glass_reflect' ? 0.72 : 0.62,
            clearcoat: 1.0,
            clearcoatRoughness: 0.08,
            envMapIntensity: 1.35,
          })
        );
      } else if (name === 'asphalt') {
        const am = tm(
          new THREE.MeshStandardMaterial({
            color: 0xffffff,
            vertexColors: hasVertexColors,
            roughness: 0.88,
            metalness: 0.06,
            normalMap: cloneTex(textures.cityRoadNormal, 16, 12),
            normalScale: new THREE.Vector2(0.45, 0.45),
            roughnessMap: cloneTex(textures.cityRoadRoughness, 16, 12),
          })
        );
        roadMats.push(am);
        mat = am;
      } else if (name === 'lane') {
        mat = tm(
          new THREE.MeshStandardMaterial({
            color: 0xffffff,
            vertexColors: hasVertexColors,
            roughness: 0.75,
            metalness: 0.04,
            polygonOffset: true,
            polygonOffsetFactor: -3,
            polygonOffsetUnits: -3,
          })
        );
      } else if (name === 'neon_amber') {
        const nm = tm(
          new THREE.MeshStandardMaterial({
            color: 0xffffff,
            vertexColors: hasVertexColors,
            emissive: new THREE.Color('#ffaa38'),
            emissiveIntensity: 0.65,
            roughness: 0.25,
            metalness: 0.1,
          })
        );
        neonAmberMats.push(nm);
        mat = nm;
      } else if (name === 'neon_cyan') {
        const nm = tm(
          new THREE.MeshStandardMaterial({
            color: 0xffffff,
            vertexColors: hasVertexColors,
            emissive: new THREE.Color('#22d3ee'),
            emissiveIntensity: 0.7,
            roughness: 0.22,
            metalness: 0.1,
          })
        );
        neonCyanMats.push(nm);
        mat = nm;
      } else if (name === 'metal_light' || name === 'metal' || name === 'chrome') {
        mat = tm(
          new THREE.MeshStandardMaterial({
            color: 0xffffff,
            vertexColors: hasVertexColors,
            metalness: name === 'chrome' ? 0.94 : 0.78,
            roughness: name === 'chrome' ? 0.16 : name === 'metal_light' ? 0.34 : 0.42,
            envMapIntensity: 1.15,
          })
        );
      } else if (name === 'leaf' || name === 'leaf_light' || name === 'green') {
        mat = tm(
          new THREE.MeshStandardMaterial({
            color: 0xffffff,
            vertexColors: hasVertexColors,
            roughness: 0.86,
            metalness: 0.02,
            envMapIntensity: 0.4,
          })
        );
      } else if (name === 'rubber') {
        mat = tm(
          new THREE.MeshStandardMaterial({
            color: 0xffffff,
            vertexColors: hasVertexColors,
            roughness: 0.94,
            metalness: 0.04,
          })
        );
      } else if (name === 'concrete' || name === 'concrete_dark' || name === 'warm_stone' || name === 'cream') {
        mat = tm(
          new THREE.MeshStandardMaterial({
            color: 0xffffff,
            vertexColors: hasVertexColors,
            roughness: name === 'warm_stone' ? 0.82 : 0.86,
            metalness: 0.05,
            envMapIntensity: 0.48,
          })
        );
      } else {
        mat = tm(
          new THREE.MeshStandardMaterial({
            color: 0xffffff,
            vertexColors: hasVertexColors,
            roughness: name === 'red' || name === 'black' ? 0.35 : 0.72,
            metalness: name === 'red' || name === 'black' ? 0.28 : 0.08,
          })
        );
      }
      mesh.material = mat;
    });
    return count;
  };

  void assetManager.load(DOWNTOWN_ASSETS.districtGlb).then((record) => {
    if (!record || disposed) return;
    const districtClone = assetManager.cloneStatic(record);
    districtClone.name = 'RavenCityDowntownGLB';
    districtClone.position.set(DOWNTOWN_ORIGIN.x, DOWNTOWN_ORIGIN.y, DOWNTOWN_ORIGIN.z);
    districtMeshCount = applyDistrictPbrMaterials(districtClone);
    districtClone.updateMatrixWorld(true);
    root.add(districtClone);
    districtRoot = districtClone;
    districtClone.visible = streamState !== 'culled';
    districtLoaded = true;
    options?.onStatus?.('Downtown Raven City district GLB loaded');
  });

  // --- 5. LOAD ALL 9 VERIFIED CC0 1.0 MINT BUILDINGS & REPLACE GENERIC CITY BLOCKS ---
  const loadGlbMetrics = async (url: string): Promise<CachedGlbMetrics | null> => {
    const record = await assetManager.load(url);
    if (!record || disposed) return null;
    record.scene.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(record.scene);
    const size = box.getSize(new THREE.Vector3());
    const center = box.getCenter(new THREE.Vector3());
    return { record, box, size, center };
  };

  const proxyMat = tm(new THREE.MeshStandardMaterial({ color: 0x4b5563, roughness: 0.78, metalness: 0.22 }));

  const buildingKeys = Object.keys(MODEL_KEY_TO_URL) as MintBuildingKey[];
  void Promise.all(buildingKeys.map((k) => loadGlbMetrics(MODEL_KEY_TO_URL[k]).then((m) => [k, m] as const))).then(
    (entries) => {
      if (disposed) return;
      const loadedMap: Partial<Record<MintBuildingKey, CachedGlbMetrics>> = {};
      for (const [k, m] of entries) {
        if (m) {
          loadedMap[k] = m;
          externalBuildingModelsLoaded.push(MODEL_KEY_TO_URL[k]);
        }
      }

      const replacedBlockIndices: number[] = [];
      for (const p of CC0_BUILDING_PLACEMENTS) {
        const asset = loadedMap[p.key];
        if (!asset) continue;

        const highGroup = new THREE.Group();
        const cloned = assetManager.cloneStatic(asset.record);
        cloned.scale.set(
          p.footprintW / Math.max(0.05, asset.size.x),
          p.targetHeight / Math.max(0.05, asset.size.y),
          p.footprintD / Math.max(0.05, asset.size.z)
        );
        cloned.position.set(
          -asset.center.x * cloned.scale.x,
          -asset.box.min.y * cloned.scale.y,
          -asset.center.z * cloned.scale.z
        );
        cloned.rotation.y = p.rotY;
        cloned.traverse((obj) => {
          if (!(obj as THREE.Mesh).isMesh) return;
          const m = obj as THREE.Mesh;
          m.castShadow = true;
          m.receiveShadow = true;
          m.frustumCulled = true;
          const tune = (mat: THREE.Material) => {
            if (!(mat instanceof THREE.MeshStandardMaterial)) return;
            if (p.key === 'glass_skyscraper' || p.key === 'glass_office') {
              mat.metalness = Math.max(0.45, mat.metalness);
              mat.roughness = Math.min(0.3, mat.roughness);
              mat.envMapIntensity = 1.28;
            } else if (p.key === 'art_deco_skyscraper' || p.key === 'neoclassical_bank') {
              mat.envMapIntensity = 0.85;
            } else {
              mat.envMapIntensity = 0.72;
            }
          };
          if (Array.isArray(m.material)) m.material.forEach(tune);
          else if (m.material) tune(m.material);
        });
        highGroup.add(cloned);

        const proxy = new THREE.Mesh(
          tg(new THREE.BoxGeometry(p.footprintW * 0.92, p.targetHeight, p.footprintD * 0.92)),
          proxyMat
        );
        proxy.position.y = p.targetHeight * 0.5;

        const lod = new THREE.LOD();
        lod.position.set(p.x, 0, p.z);
        lod.addLevel(highGroup, 0);
        lod.addLevel(proxy, 260);
        root.add(lod);
        lodNodes.push(lod);

        externalInstancesPlaced += 1;
        if (p.replacesCityBlockIdx !== undefined) {
          replacedBlockIndices.push(p.replacesCityBlockIdx);
        }
      }

      if (replacedBlockIndices.length > 0) {
        options?.onCityBlocksReplaced?.(replacedBlockIndices);
      }
      if (externalInstancesPlaced > 0) {
        options?.onStatus?.(`Loaded ${externalInstancesPlaced} CC0 Mint buildings (${externalBuildingModelsLoaded.length} unique styles)`);
      }
    }
  );

  // --- 6. LOAD CC0 STREET FURNITURE, TRANSIT SHELTERS, BILLBOARDS & INDIAN NEEM TREES ---
  const placeScaledClone = (
    asset: CachedGlbMetrics,
    targetH: number,
    x: number,
    y: number,
    z: number,
    rotY: number,
    castShadow = true
  ): THREE.Group => {
    const holder = new THREE.Group();
    const cloned = assetManager.cloneStatic(asset.record);
    const s = targetH / Math.max(0.05, asset.size.y);
    cloned.scale.setScalar(s);
    cloned.position.set(-asset.center.x * s, -asset.box.min.y * s, -asset.center.z * s);
    cloned.traverse((obj) => {
      if (!(obj as THREE.Mesh).isMesh) return;
      const m = obj as THREE.Mesh;
      m.castShadow = castShadow;
      m.receiveShadow = true;
      m.frustumCulled = true;
    });
    holder.position.set(x, y, z);
    holder.rotation.y = rotY;
    holder.add(cloned);
    return holder;
  };

  void Promise.all([
    loadGlbMetrics(DOWNTOWN_ASSETS.doubleArmStreetLamp),
    loadGlbMetrics(DOWNTOWN_ASSETS.hangingTrafficLight),
    loadGlbMetrics(DOWNTOWN_ASSETS.blankRoadsideBillboard),
    loadGlbMetrics(DOWNTOWN_ASSETS.busStopShelter),
    loadGlbMetrics(DOWNTOWN_ASSETS.neemTree),
  ]).then(([lamp, signal, billboard, busStop, neem]) => {
    if (disposed) return;

    if (lamp) {
      externalPropsLoaded.push(DOWNTOWN_ASSETS.doubleArmStreetLamp);
      fallbackLampGroup.visible = false;
      for (const [lx, lz, rotY] of lampCoords) {
        streetDetailGroup.add(placeScaledClone(lamp, 7.6, lx, 0.05, lz, rotY, false));
        externalInstancesPlaced += 1;
      }
    }

    if (signal) {
      externalPropsLoaded.push(DOWNTOWN_ASSETS.hangingTrafficLight);
      for (const [sx, sz, rotY] of [
        [-16, 286, Math.PI / 2],
        [-16, 294, -Math.PI / 2],
        [-16, 366, Math.PI / 2],
        [-16, 374, -Math.PI / 2],
      ]) {
        streetDetailGroup.add(placeScaledClone(signal, 2.2, sx, 5.4, sz, rotY, false));
        externalInstancesPlaced += 1;
      }
    }

    if (billboard) {
      externalPropsLoaded.push(DOWNTOWN_ASSETS.blankRoadsideBillboard);
      const ads: Array<{ x: number; z: number; rotY: number; title: string; sub: string; bg: string; accent: string }> = [
        { x: -24, z: 266, rotY: Math.PI * 0.35, title: 'SAFFRON TOWERS', sub: 'LUXURY LIVING · DOWNTOWN RAVEN', bg: '#1e1b4b', accent: '#f59e0b' },
        { x: -24, z: 394, rotY: Math.PI * 0.65, title: 'VAYU GT-X', sub: '296 KM/H · BOOK AT GARAGE', bg: '#0f172a', accent: '#ef4444' },
        { x: -165, z: 446, rotY: Math.PI, title: 'RAVEN METRO', sub: 'EXPRESS CONNECT · DOWNTOWN CORE', bg: '#0c4a6e', accent: '#38bdf8' },
      ];
      for (const ad of ads) {
        const bGroup = placeScaledClone(billboard, 10.5, ad.x, 0.05, ad.z, ad.rotY, true);
        const adTex = textures.createSignTexture(ad.title, ad.sub, ad.bg, '#ffffff', ad.accent);
        ownTex.push(adTex);
        const adMat = tm(
          new THREE.MeshStandardMaterial({
            map: adTex,
            emissive: new THREE.Color('#ffffff'),
            emissiveMap: adTex,
            emissiveIntensity: 0.28,
            roughness: 0.32,
            metalness: 0.05,
          })
        );
        billboardAdMats.push(adMat);
        const adPlane = new THREE.Mesh(tg(new THREE.PlaneGeometry(7.2, 3.8)), adMat);
        adPlane.position.set(0, 7.6, 1.05);
        bGroup.add(adPlane);
        streetDetailGroup.add(bGroup);
        externalInstancesPlaced += 1;
      }
    }

    if (busStop) {
      externalPropsLoaded.push(DOWNTOWN_ASSETS.busStopShelter);
      for (const [bx, bz, rotY] of [
        [-26, 279, Math.PI],
        [-26, 381, 0],
      ]) {
        streetDetailGroup.add(placeScaledClone(busStop, 3.6, bx, 0.08, bz, rotY, true));
        externalInstancesPlaced += 1;
      }
    }

    if (neem) {
      externalPropsLoaded.push(DOWNTOWN_ASSETS.neemTree);
      fallbackTreeGroup.visible = false;
      treeCoords.forEach(([tx, tz, sc], i) => {
        streetDetailGroup.add(placeScaledClone(neem, 8.2 * sc, tx, 0.02, tz, i * 1.17, true));
        externalInstancesPlaced += 1;
      });
    }
  });

  const setStreamState = (state: DistrictStreamState) => {
    streamState = state;
    if (districtRoot) {
      districtRoot.visible = state !== 'culled';
    }
    streetDetailGroup.visible = state === 'active';
  };

  const update = (time: number, nightFactor: number, wetness: number, playerX: number, playerZ: number) => {
    const nf = Math.max(0, Math.min(1, nightFactor));
    for (const m of neonAmberMats) m.emissiveIntensity = 0.35 + nf * 1.45;
    for (const m of neonCyanMats) m.emissiveIntensity = 0.38 + nf * 1.55;
    for (const am of billboardAdMats) am.emissiveIntensity = 0.2 + nf * 0.95;
    for (const bm of bulbMats) bm.color.setHex(nf > 0.2 ? 0xffd982 : 0x6f6c66);
    for (const pm of poolMats) pm.opacity = nf * 0.42;
    for (const rm of roadMats) {
      rm.roughness = Math.max(0.28, 0.88 - wetness * 0.54);
      rm.metalness = 0.06 + wetness * 0.32;
    }
    const pulse = Math.sin(time * 3.1) > 0.35;
    for (const bm of beaconMats) {
      bm.color.setHex(pulse || nf < 0.2 ? 0xff3b30 : 0x450a0a);
    }

    if (streamState === 'active') {
      const distSq = (playerX - DOWNTOWN_ORIGIN.x) ** 2 + (playerZ - DOWNTOWN_ORIGIN.z) ** 2;
      streetDetailGroup.visible = distSq <= 560 * 560;
    }
  };

  const getStatus = (): DowntownBuildStatus => ({
    districtLoaded,
    districtMeshCount,
    externalBuildingModelsLoaded: [...externalBuildingModelsLoaded],
    externalPropsLoaded: [...externalPropsLoaded],
    externalInstancesPlaced,
  });

  const dispose = () => {
    disposed = true;
    for (const g of ownGeos) g.dispose();
    for (const m of ownMats) m.dispose();
    for (const t of ownTex) t.dispose();
    lodNodes.length = 0;
  };

  return { root, colliders, getStatus, setStreamState, update, dispose };
}
