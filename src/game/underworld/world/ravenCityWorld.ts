import * as THREE from 'three';
import { assetManager, type LoadedAssetRecord } from '../assetManager';
import {
  addBaseRavenCityColliders,
  COLLISION_MASK,
  computeRotatedGateLeafAabb,
  extractBuildingCollidersFromGlb,
  extractTreeTrunkCollidersFromGlb,
  RAVEN_CITY_BOUNDS,
  SpatialColliderGrid,
  type GateOpenState,
} from './ravenCityCollisions';
import { RAVEN_CITY_V3_HINGES, type CityGateHingeSpec } from './ravenCityV3Data';

export const RAVEN_CITY_V3_URL = '/assets/world/raven_city_v3.glb';

export interface RavenCityLoadStats {
  loaded: boolean;
  sourceUrl: string;
  meshCount: number;
  instancedGroups: number;
  instancedTotal: number;
  removedStaticCars: number;
  gateHingesBound: number;
  extractedBuildingColliders: number;
  treeTrunkColliders: number;
  bounds: { min: [number, number, number]; max: [number, number, number] } | null;
  error?: string;
}

/**
 * Matches static non-drivable demo cars baked inside `raven_city_v3.glb` (e.g. `car_red_red_0`).
 * Never matches `Parking_*`, `Parks_*`, `Train_*`, or gate/building nodes.
 */
export function isStaticParkedCarNode(name: string): boolean {
  return /^car_/i.test(name);
}

export interface RavenCityWorldResult {
  root: THREE.Group;
  colliderGrid: SpatialColliderGrid;
  ready: Promise<RavenCityLoadStats>;
  stats: RavenCityLoadStats;
  checkCollision: (x: number, z: number, r: number, y: number) => boolean;
  checkCollisionSweep: (
    x1: number,
    z1: number,
    x2: number,
    z2: number,
    r: number,
    y: number,
    maxStep?: number
  ) => { hit: boolean; safeX: number; safeZ: number };
  findSafeClearPosition: (x: number, z: number, r: number, y: number, maxRadius?: number) => { x: number; z: number };
  update: (
    dt: number,
    elapsed: number,
    nightFactor: number,
    gates: GateOpenState,
    playerX?: number,
    playerZ?: number,
    cullDist?: number
  ) => void;
  dispose: () => void;
}

interface ManagedGateHinge {
  spec: CityGateHingeSpec;
  node: THREE.Object3D;
  baseY: number;
  currentRad: number;
  openRad: number;
  localMinX: number;
  localMaxX: number;
}

interface CullableMeshEntry {
  obj: THREE.Object3D;
  cx: number;
  cz: number;
  radius: number;
}

const _tmpMat = new THREE.Matrix4();
const _tmpBox = new THREE.Box3();
const _tmpCenter = new THREE.Vector3();
const _tmpSphere = new THREE.Sphere();

/**
 * Generates a seamless tileable canvas bump texture for animated pool, fountain, and pond ripples.
 */
function createWaterRippleBumpTexture(): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  const img = ctx.createImageData(size, size);
  for (let y = 0; y < size; y++) {
    const v = (y / size) * Math.PI * 2;
    for (let x = 0; x < size; x++) {
      const u = (x / size) * Math.PI * 2;
      const wave =
        Math.sin(u * 4 + Math.cos(v * 3)) * 0.35 +
        Math.sin(v * 5 - u * 2) * 0.30 +
        Math.cos((u + v) * 6) * 0.20 +
        Math.sin(u * 9 - v * 7) * 0.15;
      const g = Math.max(0, Math.min(255, Math.round(128 + wave * 90)));
      const idx = (y * size + x) * 4;
      img.data[idx] = g;
      img.data[idx + 1] = g;
      img.data[idx + 2] = g;
      img.data[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.NoColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(4, 3);
  tex.needsUpdate = true;
  return tex;
}

/**
 * Generates a crisp luxury blue mosaic tile texture visible beneath the translucent swimming pool water.
 */
function createPoolTileTexture(): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.fillStyle = '#0e6d91';
  ctx.fillRect(0, 0, size, size);
  const cells = 8;
  const step = size / cells;
  for (let r = 0; r < cells; r++) {
    for (let c = 0; c < cells; c++) {
      const shade = ((r * 7 + c * 13) % 5) * 6;
      ctx.fillStyle = `rgb(${14 + shade}, ${112 + shade * 2}, ${152 + shade * 2})`;
      ctx.fillRect(c * step + 2, r * step + 2, step - 4, step - 4);
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(9, 6);
  tex.needsUpdate = true;
  return tex;
}

/**
 * Loads `raven_city_v3.glb` (360 x 360 m, centered at 0, 0, Y-up, 1 unit = 1 m):
 * - Preserves original GLB textures & colours while calibrating PBR roughness/metalness.
 * - Upgrades Swimming Pool, Fountain, and Park water to translucent reflective physical materials
 *   with animated ripple bump maps, mosaic pool tiles, and fountain spray mist.
 * - Removes all static parked demo car meshes (`car_*`) baked into the city GLB.
 * - Converts ALL remaining shared static meshes (trees, palms) to `THREE.InstancedMesh`.
 * - Extracts tight trunk-only colliders for all 553 tree/palm trunks (never canopy spheres).
 * - Animates `Hinge_CityGate_L/R` and `Hinge_MansionGate_L/R` using `raven_city_v3_hinges.json`
 *   and rotates their box colliders live in sync with each hinge angle.
 */
export function buildRavenCityWorld(opts?: {
  onStatus?: (msg: string) => void;
  onLoaded?: (stats: RavenCityLoadStats) => void;
}): RavenCityWorldResult {
  const root = new THREE.Group();
  root.name = 'RavenCityV3World';

  const colliderGrid = new SpatialColliderGrid(24);
  addBaseRavenCityColliders(colliderGrid);

  const stats: RavenCityLoadStats = {
    loaded: false,
    sourceUrl: RAVEN_CITY_V3_URL,
    meshCount: 0,
    instancedGroups: 0,
    instancedTotal: 0,
    removedStaticCars: 0,
    gateHingesBound: 0,
    extractedBuildingColliders: 0,
    treeTrunkColliders: 0,
    bounds: null,
  };

  let loadedModel: THREE.Group | null = null;
  const extraGeos: THREE.BufferGeometry[] = [];
  const extraMats: THREE.Material[] = [];
  const extraTextures: THREE.Texture[] = [];
  const instancedMeshes: THREE.InstancedMesh[] = [];
  const managedHinges: ManagedGateHinge[] = [];
  const cullables: CullableMeshEntry[] = [];
  const waterBumpMaps: THREE.Texture[] = [];
  const lampMats: THREE.MeshStandardMaterial[] = [];
  const windowMats: THREE.MeshStandardMaterial[] = [];
  let fountainSpray: THREE.Points | null = null;
  let fountainSprayBase: Float32Array | null = null;
  let mansionGlowLight: THREE.PointLight | null = null;
  let lastCullX = Number.NaN;
  let lastCullZ = Number.NaN;
  let lastCullDist = -1;
  let cullAccum = 1;
  let lastNightFactor = -1;
  const gateSettled = new WeakSet<ManagedGateHinge>();

  // Subtle horizon ground skirt beyond the +/-180 m wire net so no void shows in the distance
  const skirtGeo = new THREE.PlaneGeometry(1600, 1600);
  const skirtMat = new THREE.MeshStandardMaterial({ color: '#5c6652', roughness: 0.96, metalness: 0.0 });
  const skirtMesh = new THREE.Mesh(skirtGeo, skirtMat);
  skirtMesh.rotation.x = -Math.PI / 2;
  skirtMesh.position.set(0, -0.35, 0);
  skirtMesh.receiveShadow = true;
  skirtMesh.name = 'RavenV3HorizonSkirt';
  root.add(skirtMesh);
  extraGeos.push(skirtGeo);
  extraMats.push(skirtMat);

  // Temporary ground plane visible only while the GLB streams in
  const loadingGroundGeo = new THREE.PlaneGeometry(364, 364);
  const loadingGroundMat = new THREE.MeshStandardMaterial({ color: '#475569', roughness: 0.95 });
  const loadingGround = new THREE.Mesh(loadingGroundGeo, loadingGroundMat);
  loadingGround.rotation.x = -Math.PI / 2;
  loadingGround.position.set(0, -0.05, 0);
  loadingGround.name = 'TemporaryLoadingGround';
  root.add(loadingGround);
  extraGeos.push(loadingGroundGeo);
  extraMats.push(loadingGroundMat);

  const isInsideHingeSubtree = (obj: THREE.Object3D, hingeSet: Set<THREE.Object3D>): boolean => {
    let cur: THREE.Object3D | null = obj;
    while (cur) {
      if (hingeSet.has(cur)) return true;
      cur = cur.parent;
    }
    return false;
  };

  const removeStaticParkedCars = (cityRoot: THREE.Group): number => {
    const toRemove: THREE.Object3D[] = [];
    cityRoot.traverse((obj) => {
      if (isStaticParkedCarNode(obj.name || '')) {
        toRemove.push(obj);
      }
    });
    for (let i = 0; i < toRemove.length; i++) {
      toRemove[i].visible = false;
      toRemove[i].removeFromParent();
    }
    return toRemove.length;
  };

  /**
   * Converts every mesh reused >= 2 times (trees, palms) into `THREE.InstancedMesh`
   * to drastically reduce draw calls without losing transforms or materials.
   */
  const convertSharedMeshesToInstanced = (
    cityRoot: THREE.Group,
    hingeSet: Set<THREE.Object3D>
  ): { groups: number; total: number } => {
    cityRoot.updateMatrixWorld(true);
    const buckets = new Map<
      string,
      { geo: THREE.BufferGeometry; mat: THREE.Material | THREE.Material[]; nodes: THREE.Mesh[]; matrices: THREE.Matrix4[]; nameHint: string }
    >();

    cityRoot.traverse((obj) => {
      if (!(obj as THREE.Mesh).isMesh) return;
      if (isStaticParkedCarNode(obj.name || '')) return;
      if (isInsideHingeSubtree(obj, hingeSet)) return;
      const mesh = obj as THREE.Mesh;
      const matUuid = Array.isArray(mesh.material)
        ? mesh.material.map((m) => m.uuid).join('|')
        : mesh.material.uuid;
      const key = `${mesh.geometry.uuid}::${matUuid}`;
      let b = buckets.get(key);
      if (!b) {
        b = { geo: mesh.geometry, mat: mesh.material, nodes: [], matrices: [], nameHint: mesh.name || 'Shared' };
        buckets.set(key, b);
      }
      b.nodes.push(mesh);
      b.matrices.push(mesh.matrixWorld.clone());
    });

    let groups = 0;
    let total = 0;
    for (const b of buckets.values()) {
      if (b.nodes.length < 2) continue;
      const inst = new THREE.InstancedMesh(b.geo, b.mat, b.nodes.length);
      inst.name = `Instanced_${b.nameHint}_${groups}`;
      const isTinyPart = /(lamp|red|trim|road|white)$/.test(b.nameHint);
      inst.castShadow = !isTinyPart;
      inst.receiveShadow = true;
      inst.frustumCulled = true;
      for (let i = 0; i < b.matrices.length; i++) {
        _tmpMat.copy(b.matrices[i]);
        inst.setMatrixAt(i, _tmpMat);
      }
      inst.instanceMatrix.needsUpdate = true;
      inst.computeBoundingSphere();
      root.add(inst);
      instancedMeshes.push(inst);

      for (const n of b.nodes) n.visible = false;
      groups += 1;
      total += b.nodes.length;
    }
    return { groups, total };
  };

  const bindGateHinges = (cityRoot: THREE.Group): Set<THREE.Object3D> => {
    const hingeSet = new Set<THREE.Object3D>();
    for (const spec of RAVEN_CITY_V3_HINGES) {
      const node = cityRoot.getObjectByName(spec.node);
      if (!node) continue;
      hingeSet.add(node);
      const isLeft = spec.node.endsWith('_L');
      managedHinges.push({
        spec,
        node,
        baseY: node.rotation.y,
        currentRad: 0,
        openRad: THREE.MathUtils.degToRad(spec.openDegrees),
        localMinX: isLeft ? 0 : -6.95,
        localMaxX: isLeft ? 6.95 : 0,
      });
    }
    return hingeSet;
  };

  const addMansionWaterDecor = (): void => {
    // 1. Luxury mosaic tile pool bed safely beneath translucent water (avoids z-fighting)
    const tileTex = createPoolTileTexture();
    if (tileTex) extraTextures.push(tileTex);
    const poolBedGeo = new THREE.PlaneGeometry(23.2, 15.2);
    const poolBedMat = new THREE.MeshStandardMaterial({
      color: '#1b99bf',
      map: tileTex ?? undefined,
      roughness: 0.42,
      metalness: 0.06,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    const poolBed = new THREE.Mesh(poolBedGeo, poolBedMat);
    poolBed.rotation.x = -Math.PI / 2;
    poolBed.position.set(-142.0, 0.72, 122.0);
    poolBed.receiveShadow = true;
    poolBed.name = 'MansionPoolMosaicBed';
    root.add(poolBed);
    extraGeos.push(poolBedGeo);
    extraMats.push(poolBedMat);

    // 2. Animated fountain spray droplets centered on MansionFountain (-112, 123)
    const count = 90;
    const pos = new Float32Array(count * 3);
    const base = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      const ang = (i / count) * Math.PI * 2;
      const ring = 0.25 + (i % 5) * 0.28;
      const phase = (i * 0.37) % 1;
      base[i * 3] = ang;
      base[i * 3 + 1] = phase;
      base[i * 3 + 2] = ring;
      pos[i * 3] = -112.0 + Math.cos(ang) * ring;
      pos[i * 3 + 1] = 2.0 + phase * 1.6;
      pos[i * 3 + 2] = 123.0 + Math.sin(ang) * ring;
    }
    const sprayGeo = new THREE.BufferGeometry();
    sprayGeo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const sprayMat = new THREE.PointsMaterial({
      color: 0xdff6ff,
      size: 0.24,
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    fountainSpray = new THREE.Points(sprayGeo, sprayMat);
    fountainSpray.name = 'MansionFountainSpray';
    fountainSprayBase = base;
    root.add(fountainSpray);
    extraGeos.push(sprayGeo);
    extraMats.push(sprayMat);

    // 3. Single soft warm courtyard accent light (no shadows — zero FPS impact) active at dusk/night
    mansionGlowLight = new THREE.PointLight('#ffdfaa', 0, 58, 1.4);
    mansionGlowLight.position.set(-112, 9.5, 114);
    mansionGlowLight.castShadow = false;
    root.add(mansionGlowLight);
  };

  const tagMaterialsAndCullables = (cityRoot: THREE.Group, hingeSet: Set<THREE.Object3D>): void => {
    const seenLamp = new Set<string>();
    const seenWindow = new Set<string>();
    const tunedMats = new Set<string>();
    const baseRipple = createWaterRippleBumpTexture();
    if (baseRipple) extraTextures.push(baseRipple);

    const makeWaterMaterial = (
      kind: 'pool' | 'fountain' | 'park',
      origColor: THREE.Color | null
    ): THREE.MeshPhysicalMaterial => {
      const bump = baseRipple ? baseRipple.clone() : null;
      if (bump) {
        bump.needsUpdate = true;
        bump.wrapS = THREE.RepeatWrapping;
        bump.wrapT = THREE.RepeatWrapping;
        if (kind === 'pool') bump.repeat.set(5, 3.5);
        else if (kind === 'fountain') bump.repeat.set(3, 3);
        else bump.repeat.set(8, 8);
        waterBumpMaps.push(bump);
        extraTextures.push(bump);
      }

      const mat = new THREE.MeshPhysicalMaterial({
        color:
          kind === 'pool'
            ? new THREE.Color('#1ca9d4')
            : kind === 'fountain'
            ? new THREE.Color('#35bfe6')
            : origColor
            ? origColor.clone().lerp(new THREE.Color('#1f7a8c'), 0.65)
            : new THREE.Color('#1f7a8c'),
        roughness: kind === 'pool' ? 0.05 : kind === 'fountain' ? 0.08 : 0.12,
        metalness: 0.08,
        clearcoat: 1.0,
        clearcoatRoughness: 0.04,
        reflectivity: 0.92,
        envMapIntensity: kind === 'pool' ? 1.8 : 1.45,
        transparent: true,
        opacity: kind === 'pool' ? 0.68 : kind === 'fountain' ? 0.72 : 0.78,
        depthWrite: false,
        bumpMap: bump ?? undefined,
        bumpScale: kind === 'pool' ? 0.035 : kind === 'fountain' ? 0.055 : 0.025,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -1,
      });
      extraMats.push(mat);
      return mat;
    };

    cityRoot.traverse((obj) => {
      if (!(obj as THREE.Mesh).isMesh) return;
      if (isStaticParkedCarNode(obj.name || '')) return;
      const mesh = obj as THREE.Mesh;
      const nm = mesh.name || '';
      const isFlatGround = /^(Ground|Markings|Sidewalks|Parks_lawn|Parks_walk|Parking_white|Parking_lawn|MansionLawn|MansionDrive)/.test(nm);
      const isDecal = /^(Markings|Parking_white|MansionDrive)/.test(nm);
      const isWaterMesh = nm === 'MansionPool_water' || nm === 'MansionFountain_water' || nm === 'Parks_water';

      if (mesh.geometry && !mesh.geometry.getAttribute('normal')) {
        mesh.geometry.computeVertexNormals();
      }

      if (isWaterMesh) {
        mesh.castShadow = false;
        mesh.receiveShadow = true;
        mesh.renderOrder = 2;
        if (nm === 'MansionPool_water') {
          mesh.position.y += 0.03; // lift slightly above rim seam to stop flickering
          mesh.material = makeWaterMaterial('pool', null);
        } else if (nm === 'MansionFountain_water') {
          mesh.position.y += 0.02;
          mesh.material = makeWaterMaterial('fountain', null);
        } else {
          const origStd = !Array.isArray(mesh.material) && mesh.material instanceof THREE.MeshStandardMaterial ? mesh.material : null;
          mesh.material = makeWaterMaterial('park', origStd?.color ?? null);
        }
      } else if (isFlatGround) {
        mesh.castShadow = false;
        mesh.receiveShadow = true;
      } else {
        mesh.castShadow = !/(lamp|glass)/i.test(nm);
        mesh.receiveShadow = true;
      }
      mesh.frustumCulled = true;

      if (!isFlatGround && !isWaterMesh && !isInsideHingeSubtree(mesh, hingeSet) && !/^WireNet/.test(nm)) {
        _tmpBox.setFromObject(mesh);
        if (!_tmpBox.isEmpty()) {
          _tmpBox.getBoundingSphere(_tmpSphere);
          _tmpCenter.copy(_tmpSphere.center);
          cullables.push({
            obj: mesh,
            cx: _tmpCenter.x,
            cz: _tmpCenter.z,
            radius: _tmpSphere.radius,
          });
        }
      }

      if (isWaterMesh) return;

      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      for (const m of mats) {
        if (!(m instanceof THREE.MeshStandardMaterial)) continue;

        if (!tunedMats.has(m.uuid)) {
          tunedMats.add(m.uuid);
          const mn = (m.name || '').toLowerCase();

          // Calibrate PBR roughness/metalness while preserving ALL original GLB textures & colours!
          if (mn === 'gold' || nm.includes('_gold')) {
            m.metalness = 0.92;
            m.roughness = 0.22;
            m.envMapIntensity = 1.45;
          } else if (mn === 'metal' || nm.includes('_metal')) {
            m.metalness = 0.84;
            m.roughness = 0.34;
            m.envMapIntensity = 1.25;
          } else if (mn === 'marble' || nm.includes('_marble')) {
            m.metalness = 0.06;
            m.roughness = 0.28;
            m.envMapIntensity = 1.15;
          } else if (mn === 'f_villa' || nm.includes('f_villa')) {
            m.metalness = 0.02;
            m.roughness = 0.62;
            m.envMapIntensity = 0.9;
          } else if (mn === 'f_glassa' || mn === 'f_glassb' || mn === 'f_dark') {
            m.metalness = 0.32;
            m.roughness = 0.14;
            m.envMapIntensity = 1.5;
          } else if (mn === 'f_brick' || mn === 'f_stone' || mn === 'stone' || mn === 'wall' || mn === 'shop') {
            m.metalness = 0.0;
            m.roughness = 0.84;
            m.envMapIntensity = 0.72;
          } else if (mn === 'tile' || mn === 'roof') {
            m.metalness = 0.04;
            m.roughness = 0.68;
            m.envMapIntensity = 0.85;
          } else if (mn === 'wood') {
            m.metalness = 0.0;
            m.roughness = 0.58;
          } else if (mn === 'road' || mn === 'walk' || mn === 'lawn' || mn === 'leaf' || mn === 'trunk') {
            m.metalness = 0.0;
            m.roughness = Math.max(m.roughness, 0.88);
            m.envMapIntensity = 0.65;
          }
          if (isDecal) {
            m.polygonOffset = true;
            m.polygonOffsetFactor = -1;
            m.polygonOffsetUnits = -1;
          }
          m.needsUpdate = true;
        }

        if (nm.includes('lamp') && !seenLamp.has(m.uuid)) {
          seenLamp.add(m.uuid);
          m.emissive = new THREE.Color('#ffd27d');
          m.emissiveIntensity = 0.15;
          lampMats.push(m);
        }
        if (/f_glass|f_dark/.test(nm) && !seenWindow.has(m.uuid)) {
          seenWindow.add(m.uuid);
          if (m.map) m.emissiveMap = m.map;
          m.emissive = new THREE.Color('#ffcf86');
          m.emissiveIntensity = 0.0;
          windowMats.push(m);
        }
      }
    });

    addMansionWaterDecor();
  };

  const ready = assetManager.load(RAVEN_CITY_V3_URL).then((rec: LoadedAssetRecord | null) => {
    if (!rec) {
      stats.error = `Failed to load ${RAVEN_CITY_V3_URL}`;
      opts?.onStatus?.(`Error loading Raven City v3 (${RAVEN_CITY_V3_URL}).`);
      return stats;
    }

    const cloned = assetManager.cloneStatic(rec);
    cloned.name = 'RavenCityV3_GLB';
    cloned.position.set(0, 0, 0);
    cloned.rotation.set(0, 0, 0);
    cloned.scale.set(1, 1, 1);
    root.add(cloned);
    loadedModel = cloned;

    loadingGround.visible = false;
    const removedStaticCars = removeStaticParkedCars(cloned);
    const hingeSet = bindGateHinges(cloned);
    const treeTrunkColliders = extractTreeTrunkCollidersFromGlb(cloned, colliderGrid);
    const instInfo = convertSharedMeshesToInstanced(cloned, hingeSet);
    tagMaterialsAndCullables(cloned, hingeSet);
    const extractedCount = extractBuildingCollidersFromGlb(cloned, colliderGrid);

    const box = new THREE.Box3().setFromObject(cloned);
    stats.loaded = true;
    stats.meshCount = rec.meshCount;
    stats.instancedGroups = instInfo.groups;
    stats.instancedTotal = instInfo.total;
    stats.removedStaticCars = removedStaticCars;
    stats.gateHingesBound = managedHinges.length;
    stats.extractedBuildingColliders = extractedCount;
    stats.treeTrunkColliders = treeTrunkColliders;
    stats.bounds = {
      min: [+box.min.x.toFixed(2), +box.min.y.toFixed(2), +box.min.z.toFixed(2)],
      max: [+box.max.x.toFixed(2), +box.max.y.toFixed(2), +box.max.z.toFixed(2)],
    };

    opts?.onStatus?.('Raven City v3 loaded!');
    opts?.onLoaded?.(stats);
    return stats;
  });

  const update = (
    dt: number,
    elapsed: number,
    nightFactor: number,
    gates: GateOpenState,
    playerX = 0,
    playerZ = 0,
    cullDist = 360
  ): void => {
    // 1. Animate Hinge_CityGate_L/R and Hinge_MansionGate_L/R & update their live box colliders (skip once settled)
    for (let i = 0; i < managedHinges.length; i++) {
      const h = managedHinges[i];
      const isCityGate = h.spec.node.startsWith('Hinge_CityGate');
      const isOpen = isCityGate ? gates.cityGate : gates.mansionGate;
      const targetRad = isOpen ? h.openRad : 0;
      const diff = Math.abs(h.currentRad - targetRad);
      if (diff < 0.0005 && gateSettled.has(h)) continue;
      if (diff < 0.0005) {
        h.currentRad = targetRad;
        gateSettled.add(h);
      } else {
        gateSettled.delete(h);
        h.currentRad = THREE.MathUtils.damp(h.currentRad, targetRad, 5.2, dt);
      }
      h.node.rotation.y = h.baseY + h.currentRad;

      const aabb = computeRotatedGateLeafAabb(
        h.spec.position,
        h.localMinX,
        h.localMaxX,
        -0.25,
        0.25,
        h.currentRad
      );
      colliderGrid.updateBox(h.spec.node, aabb.minX, aabb.maxX, aabb.minZ, aabb.maxZ);
    }

    // 2. Distance culling for non-ground meshes (throttled: runs when player moves > 2 m, cullDist changes, or every 0.2 s)
    cullAccum += dt;
    const movedSq =
      Number.isNaN(lastCullX)
        ? Infinity
        : (playerX - lastCullX) * (playerX - lastCullX) + (playerZ - lastCullZ) * (playerZ - lastCullZ);
    if (movedSq > 4 || cullDist !== lastCullDist || cullAccum >= 0.2) {
      lastCullX = playerX;
      lastCullZ = playerZ;
      lastCullDist = cullDist;
      cullAccum = 0;
      for (let i = 0; i < cullables.length; i++) {
        const c = cullables[i];
        const dx = playerX - c.cx;
        const dz = playerZ - c.cz;
        const reach = cullDist + c.radius;
        const vis = dx * dx + dz * dz <= reach * reach;
        if (c.obj.visible !== vis) c.obj.visible = vis;
      }
    }

    // 3. Animated pool/fountain/park water ripples, fountain spray mist & dusk/night courtyard glow
    for (let i = 0; i < waterBumpMaps.length; i++) {
      const speed = i === 1 ? 0.085 : 0.032;
      waterBumpMaps[i].offset.x = (elapsed * speed + i * 0.13) % 1;
      waterBumpMaps[i].offset.y = (elapsed * speed * 0.65) % 1;
    }
    if (fountainSpray && fountainSprayBase) {
      const fdx = playerX + 112.0;
      const fdz = playerZ - 123.0;
      const nearFountain = fdx * fdx + fdz * fdz <= 75 * 75;
      fountainSpray.visible = nearFountain;
      if (nearFountain) {
        const attr = fountainSpray.geometry.getAttribute('position') as THREE.BufferAttribute;
        const arr = attr.array as Float32Array;
        const count = fountainSprayBase.length / 3;
        for (let i = 0; i < count; i++) {
          const ang = fountainSprayBase[i * 3] + elapsed * 0.45;
          const t = (fountainSprayBase[i * 3 + 1] + elapsed * 0.85) % 1;
          const ring = fountainSprayBase[i * 3 + 2] + t * 1.45;
          arr[i * 3] = -112.0 + Math.cos(ang) * ring;
          arr[i * 3 + 1] = 2.0 + Math.sin(t * Math.PI) * 1.95;
          arr[i * 3 + 2] = 123.0 + Math.sin(ang) * ring;
        }
        attr.needsUpdate = true;
      }
    }
    if (Math.abs(nightFactor - lastNightFactor) > 0.002) {
      lastNightFactor = nightFactor;
      if (mansionGlowLight) {
        mansionGlowLight.intensity = 1.5 + nightFactor * 28.0;
      }
      const lampEm = 0.14 + nightFactor * 2.15;
      for (let i = 0; i < lampMats.length; i++) lampMats[i].emissiveIntensity = lampEm;
      const winEm = nightFactor * 0.56;
      for (let i = 0; i < windowMats.length; i++) windowMats[i].emissiveIntensity = winEm;
    }
  };

  return {
    root,
    colliderGrid,
    ready,
    stats,
    checkCollision: (x, z, r, y) => colliderGrid.query(x, z, r, y, COLLISION_MASK.ALL),
    checkCollisionSweep: (x1, z1, x2, z2, r, y, maxStep = 0.45) => {
      const res = colliderGrid.querySweep(x1, z1, x2, z2, r, y, maxStep, COLLISION_MASK.ALL);
      return { hit: res.hit, safeX: res.safeX, safeZ: res.safeZ };
    },
    findSafeClearPosition: (x, z, r, y, maxRadius = 10) =>
      colliderGrid.findSafeClearPosition(x, z, r, y, maxRadius, COLLISION_MASK.ALL),
    update,
    dispose: () => {
      for (const inst of instancedMeshes) {
        inst.removeFromParent();
        inst.dispose();
      }
      instancedMeshes.length = 0;
      managedHinges.length = 0;
      cullables.length = 0;
      waterBumpMaps.length = 0;
      fountainSpray = null;
      fountainSprayBase = null;
      mansionGlowLight = null;
      if (loadedModel) {
        loadedModel.removeFromParent();
        loadedModel = null;
      }
      extraGeos.forEach((g) => g.dispose());
      extraMats.forEach((m) => m.dispose());
      extraTextures.forEach((t) => t.dispose());
      colliderGrid.clear();
    },
  };
}

export function verifyWorldBounds(bounds: { min: [number, number, number]; max: [number, number, number] }): boolean {
  return (
    Math.abs(bounds.min[0] - RAVEN_CITY_BOUNDS.minX) < 10 &&
    Math.abs(bounds.max[0] - RAVEN_CITY_BOUNDS.maxX) < 10 &&
    Math.abs(bounds.min[2] - RAVEN_CITY_BOUNDS.minZ) < 10 &&
    Math.abs(bounds.max[2] - RAVEN_CITY_BOUNDS.maxZ) < 10
  );
}
