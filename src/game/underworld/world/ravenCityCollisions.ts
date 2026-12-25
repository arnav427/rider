import * as THREE from 'three';
import {
  getZoneLabelFromKey,
  RAVEN_CITY_V3_HINGES,
  RAVEN_CITY_V3_STATION_PIERS,
  RAVEN_CITY_V3_ZONES,
} from './ravenCityV3Data';
import { isOnRavenRoadCorridor } from './ravenRoadNetwork';

export type CollisionLayer =
  | 'boundary'
  | 'building'
  | 'wall'
  | 'gate'
  | 'station'
  | 'mansion'
  | 'interior'
  | 'tree'
  | 'water'
  | 'prop'
  | 'interactive';

export const COLLISION_MASK = {
  BOUNDARY: 1 << 0,
  BUILDING: 1 << 1,
  WALL: 1 << 2,
  GATE: 1 << 3,
  STATION: 1 << 4,
  MANSION: 1 << 5,
  INTERIOR: 1 << 6,
  TREE: 1 << 7,
  WATER: 1 << 8,
  PROP: 1 << 9,
  INTERACTIVE: 1 << 10,
  ALL: 0xffff,
} as const;

export function layerToBit(layer: CollisionLayer): number {
  switch (layer) {
    case 'boundary': return COLLISION_MASK.BOUNDARY;
    case 'building': return COLLISION_MASK.BUILDING;
    case 'wall': return COLLISION_MASK.WALL;
    case 'gate': return COLLISION_MASK.GATE;
    case 'station': return COLLISION_MASK.STATION;
    case 'mansion': return COLLISION_MASK.MANSION;
    case 'interior': return COLLISION_MASK.INTERIOR;
    case 'tree': return COLLISION_MASK.TREE;
    case 'water': return COLLISION_MASK.WATER;
    case 'prop': return COLLISION_MASK.PROP;
    case 'interactive': return COLLISION_MASK.INTERACTIVE;
  }
}

export interface WorldBoxCollider {
  id: string;
  layer: CollisionLayer;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  minY?: number;
  maxY?: number;
  /** Optional dynamic gate leaf ID whose AABB rotates in sync with its GLB hinge. */
  dynamicGateId?: 'Hinge_CityGate_L' | 'Hinge_CityGate_R' | 'Hinge_MansionGate_L' | 'Hinge_MansionGate_R';
}

/** Exact 360 x 360 m bounds of `raven_city_v3.glb` centered at (0, 0). */
export const RAVEN_CITY_BOUNDS = {
  minX: -180.0,
  maxX: 180.0,
  minY: -1.0,
  maxY: 60.0,
  minZ: -180.0,
  maxZ: 180.0,
  // WireNet perimeter sits right at +/- 180.0 m on all 4 sides
  fenceMinX: -179.4,
  fenceMaxX: 179.4,
  fenceMinZ: -179.4,
  fenceMaxZ: 179.4,
} as const;

export const RAVEN_KEY_LOCATIONS = {
  playerSpawn: { x: -112.0, y: 0.6, z: 133.0, heading: 0 }, // inside mansion gate, facing north (-Z) toward porch
  carSpawn: { x: 0.0, y: 0.1, z: 168.0, heading: Math.PI / 2 }, // on south road, facing west (-X) along road
  mansionFrontPorch: { x: -112.0, y: 1.2, z: 100.0, heading: Math.PI }, // faces +Z south toward fountain/gate
  mansionFrontDoor: { x: -112.0, z: 100.0 },
  mansionFountain: { x: -112.0, z: 123.0 },
  mansionPool: { x: -142.0, z: 122.0 },
  mansionGarageCenter: { x: -78.5, z: 111.0 },
  mansionGate: { x: -112.0, z: 139.0 },
  cityGate: { x: 0.0, z: 180.0 },
  station: { x: 24.0, z: -26.0 },
  centralPark: { x: -28.0, z: -84.0 },
  westPark: { x: -84.0, z: 28.0 },
  southPark: { x: 28.0, z: 84.0 },
  industrialYard: { x: 140.0, z: -112.0 },
  parkingPlaza: { x: 140.0, z: -28.0 },
  downtownCenter: { x: 0.0, z: -112.0 },
  /** Starter driveway vehicles parked inside mansion compound / south road (clear of fountain & walls). */
  mansionDrivewaySlots: [
    { defId: 'thar_suv', x: -102.0, z: 114.0, heading: Math.PI },
    { defId: 'bullet_350', x: -96.0, z: 120.0, heading: Math.PI },
  ],
} as const;

export interface GateOpenState {
  cityGate: boolean;
  mansionGate: boolean;
}

/**
 * Computes the world-space XZ bounding box of a single gate leaf rotating around its Y hinge.
 */
export function computeRotatedGateLeafAabb(
  hingePos: [number, number, number],
  localMinX: number,
  localMaxX: number,
  localMinZ: number,
  localMaxZ: number,
  angleYRad: number
): { minX: number; maxX: number; minZ: number; maxZ: number } {
  const cos = Math.cos(angleYRad);
  const sin = Math.sin(angleYRad);
  const corners: Array<[number, number]> = [
    [localMinX, localMinZ],
    [localMaxX, localMinZ],
    [localMaxX, localMaxZ],
    [localMinX, localMaxZ],
  ];
  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  for (const [lx, lz] of corners) {
    // Three.js right-handed rotation around +Y
    const wx = hingePos[0] + lx * cos + lz * sin;
    const wz = hingePos[2] - lx * sin + lz * cos;
    if (wx < minX) minX = wx;
    if (wx > maxX) maxX = wx;
    if (wz < minZ) minZ = wz;
    if (wz > maxZ) maxZ = wz;
  }
  return { minX, maxX, minZ, maxZ };
}

/**
 * Spatial hash grid indexing static & dynamically rotating gate AABB collision boxes.
 */
export class SpatialColliderGrid {
  private readonly cellSize: number;
  private cells = new Map<string, WorldBoxCollider[]>();
  private byId = new Map<string, WorldBoxCollider>();
  public readonly all: WorldBoxCollider[] = [];

  constructor(cellSize = 24) {
    this.cellSize = cellSize;
  }

  private key(cx: number, cz: number): string {
    return `${cx},${cz}`;
  }

  private insertCells(box: WorldBoxCollider): void {
    const minCx = Math.floor(box.minX / this.cellSize);
    const maxCx = Math.floor(box.maxX / this.cellSize);
    const minCz = Math.floor(box.minZ / this.cellSize);
    const maxCz = Math.floor(box.maxZ / this.cellSize);
    for (let cx = minCx; cx <= maxCx; cx++) {
      for (let cz = minCz; cz <= maxCz; cz++) {
        const k = this.key(cx, cz);
        let list = this.cells.get(k);
        if (!list) {
          list = [];
          this.cells.set(k, list);
        }
        list.push(box);
      }
    }
  }

  private removeCells(box: WorldBoxCollider): void {
    const minCx = Math.floor(box.minX / this.cellSize);
    const maxCx = Math.floor(box.maxX / this.cellSize);
    const minCz = Math.floor(box.minZ / this.cellSize);
    const maxCz = Math.floor(box.maxZ / this.cellSize);
    for (let cx = minCx; cx <= maxCx; cx++) {
      for (let cz = minCz; cz <= maxCz; cz++) {
        const list = this.cells.get(this.key(cx, cz));
        if (!list) continue;
        const idx = list.indexOf(box);
        if (idx !== -1) list.splice(idx, 1);
      }
    }
  }

  public add(box: WorldBoxCollider): void {
    this.all.push(box);
    this.byId.set(box.id, box);
    this.insertCells(box);
  }

  /**
   * Moves an existing gate collider in the spatial grid so its hitbox rotates & opens with the GLB hinge.
   */
  public updateBox(id: string, minX: number, maxX: number, minZ: number, maxZ: number): void {
    const box = this.byId.get(id);
    if (!box) return;
    if (
      Math.abs(box.minX - minX) < 1e-3 &&
      Math.abs(box.maxX - maxX) < 1e-3 &&
      Math.abs(box.minZ - minZ) < 1e-3 &&
      Math.abs(box.maxZ - maxZ) < 1e-3
    ) {
      return;
    }
    this.removeCells(box);
    box.minX = minX;
    box.maxX = maxX;
    box.minZ = minZ;
    box.maxZ = maxZ;
    this.insertCells(box);
  }

  public clear(): void {
    this.cells.clear();
    this.byId.clear();
    this.all.length = 0;
  }

  public query(x: number, z: number, r: number, y: number, mask: number = COLLISION_MASK.ALL): boolean {
    const minCx = Math.floor((x - r) / this.cellSize);
    const maxCx = Math.floor((x + r) / this.cellSize);
    const minCz = Math.floor((z - r) / this.cellSize);
    const maxCz = Math.floor((z + r) / this.cellSize);
    for (let cx = minCx; cx <= maxCx; cx++) {
      for (let cz = minCz; cz <= maxCz; cz++) {
        const list = this.cells.get(this.key(cx, cz));
        if (!list) continue;
        for (let i = 0; i < list.length; i++) {
          const c = list[i];
          if ((layerToBit(c.layer) & mask) === 0) continue;
          if (c.minY !== undefined && c.maxY !== undefined) {
            if (y + 1.65 < c.minY || y + 0.15 > c.maxY) continue;
          }
          if (x + r > c.minX && x - r < c.maxX && z + r > c.minZ && z - r < c.maxZ) {
            return true;
          }
        }
      }
    }
    return false;
  }

  /**
   * Returns the first blocking collider hit at (x, z, r, y) matching `mask`, or null.
   */
  public queryHit(x: number, z: number, r: number, y: number, mask: number = COLLISION_MASK.ALL): WorldBoxCollider | null {
    const minCx = Math.floor((x - r) / this.cellSize);
    const maxCx = Math.floor((x + r) / this.cellSize);
    const minCz = Math.floor((z - r) / this.cellSize);
    const maxCz = Math.floor((z + r) / this.cellSize);
    for (let cx = minCx; cx <= maxCx; cx++) {
      for (let cz = minCz; cz <= maxCz; cz++) {
        const list = this.cells.get(this.key(cx, cz));
        if (!list) continue;
        for (let i = 0; i < list.length; i++) {
          const c = list[i];
          if ((layerToBit(c.layer) & mask) === 0) continue;
          if (c.minY !== undefined && c.maxY !== undefined) {
            if (y + 1.65 < c.minY || y + 0.15 > c.maxY) continue;
          }
          if (x + r > c.minX && x - r < c.maxX && z + r > c.minZ && z - r < c.maxZ) {
            return c;
          }
        }
      }
    }
    return null;
  }

  /**
   * Sub-stepped continuous sweep check from (x1, z1) to (x2, z2) so fast vehicles never tunnel
   * through thin gates, walls, pool rims, or tree trunks.
   */
  public querySweep(
    x1: number,
    z1: number,
    x2: number,
    z2: number,
    r: number,
    y: number,
    maxStep = 0.45,
    mask: number = COLLISION_MASK.ALL
  ): { hit: boolean; safeX: number; safeZ: number; collider: WorldBoxCollider | null } {
    const dist = Math.hypot(x2 - x1, z2 - z1);
    const steps = Math.max(1, Math.ceil(dist / maxStep));
    let safeX = x1;
    let safeZ = z1;
    for (let s = 1; s <= steps; s++) {
      const t = s / steps;
      const sx = x1 + (x2 - x1) * t;
      const sz = z1 + (z2 - z1) * t;
      const hit = this.queryHit(sx, sz, r, y, mask);
      if (hit) {
        return { hit: true, safeX, safeZ, collider: hit };
      }
      safeX = sx;
      safeZ = sz;
    }
    return { hit: false, safeX: x2, safeZ: z2, collider: null };
  }

  /**
   * Finds the nearest unobstructed point around (x, z) if an entity spawns or exits inside a collider.
   */
  public findSafeClearPosition(
    x: number,
    z: number,
    r: number,
    y: number,
    maxRadius = 10,
    mask: number = COLLISION_MASK.ALL
  ): { x: number; z: number } {
    if (!this.query(x, z, r, y, mask) && !isOutsideRavenBoundary(x, z, r)) {
      return { x, z };
    }
    for (let dist = 1.0; dist <= maxRadius; dist += 1.0) {
      for (let i = 0; i < 16; i++) {
        const ang = (i / 16) * Math.PI * 2;
        const tx = x + Math.cos(ang) * dist;
        const tz = z + Math.sin(ang) * dist;
        if (!isOutsideRavenBoundary(tx, tz, r) && !this.query(tx, tz, r, y, mask)) {
          return { x: tx, z: tz };
        }
      }
    }
    return { x, z };
  }
}

/**
 * Checks whether (x, z, r) touches or exits the WireNet perimeter on any of the 4 sides (+/-180 m).
 */
export function isOutsideRavenBoundary(x: number, z: number, r = 0): boolean {
  return (
    x - r <= RAVEN_CITY_BOUNDS.fenceMinX ||
    x + r >= RAVEN_CITY_BOUNDS.fenceMaxX ||
    z - r <= RAVEN_CITY_BOUNDS.fenceMinZ ||
    z + r >= RAVEN_CITY_BOUNDS.fenceMaxZ
  );
}

/**
 * District lookup strictly derived from `raven_city_v3_zones.json`.
 */
export function getRavenCityDistrict(x: number, z: number): string {
  for (const [key, b] of Object.entries(RAVEN_CITY_V3_ZONES)) {
    if (x >= b.minX && x <= b.maxX && z >= b.minZ && z <= b.maxZ) {
      return getZoneLabelFromKey(key);
    }
  }
  return 'Raven City Avenue';
}

/**
 * Adds exact box colliders for:
 * - Wire net perimeter on all 4 sides (+/-180 m)
 * - Mansion perimeter walls + Mansion house + Garage + Fountain + Pool rim
 * - All 8 Station piers + Station stone building
 * - 4 rotating gate leaves (`Hinge_CityGate_L/R`, `Hinge_MansionGate_L/R`)
 */
export function addBaseRavenCityColliders(grid: SpatialColliderGrid): void {
  const netMaxY = 12;

  // --- WIRE NET PERIMETER (all 4 sides solid at +/- 180 m) ---
  grid.add({ id: 'net_north', layer: 'boundary', minX: -182, maxX: 182, minZ: -181.2, maxZ: -179.4, minY: 0, maxY: netMaxY });
  grid.add({ id: 'net_west', layer: 'boundary', minX: -181.2, maxX: -179.4, minZ: -182, maxZ: 182, minY: 0, maxY: netMaxY });
  grid.add({ id: 'net_east', layer: 'boundary', minX: 179.4, maxX: 181.2, minZ: -182, maxZ: 182, minY: 0, maxY: netMaxY });
  // South wire net flanks either side of CityGate (X: -7..+7) plus outer safety net right behind gate
  grid.add({ id: 'net_south_w', layer: 'boundary', minX: -182, maxX: -7.0, minZ: 179.4, maxZ: 181.2, minY: 0, maxY: netMaxY });
  grid.add({ id: 'net_south_e', layer: 'boundary', minX: 7.0, maxX: 182, minZ: 179.4, maxZ: 181.2, minY: 0, maxY: netMaxY });
  grid.add({ id: 'net_south_gate_backstop', layer: 'boundary', minX: -8.0, maxX: 8.0, minZ: 180.5, maxZ: 182.0, minY: 0, maxY: netMaxY });

  // --- MANSION WALLS (X: -162..-62, Z: 73..139) with gate opening X: -119..-105 ---
  grid.add({ id: 'mwall_n', layer: 'mansion', minX: -162.6, maxX: -61.4, minZ: 72.4, maxZ: 73.6, minY: 0, maxY: 4.5 });
  grid.add({ id: 'mwall_w', layer: 'mansion', minX: -162.6, maxX: -161.4, minZ: 72.4, maxZ: 139.6, minY: 0, maxY: 4.5 });
  grid.add({ id: 'mwall_e', layer: 'mansion', minX: -62.6, maxX: -61.4, minZ: 72.4, maxZ: 139.6, minY: 0, maxY: 4.5 });
  grid.add({ id: 'mwall_s_left', layer: 'mansion', minX: -162.6, maxX: -119.0, minZ: 138.4, maxZ: 139.6, minY: 0, maxY: 4.5 });
  grid.add({ id: 'mwall_s_right', layer: 'mansion', minX: -105.0, maxX: -61.4, minZ: 138.4, maxZ: 139.6, minY: 0, maxY: 4.5 });

  // Mansion gate stone pillars
  grid.add({ id: 'mgate_pillar_l', layer: 'mansion', minX: -121.2, maxX: -118.8, minZ: 138.0, maxZ: 140.2, minY: 0, maxY: 6.0 });
  grid.add({ id: 'mgate_pillar_r', layer: 'mansion', minX: -105.2, maxX: -102.8, minZ: 138.0, maxZ: 140.2, minY: 0, maxY: 6.0 });

  // Mansion main house (leaves front porch entrance at (-112, 1.2, 100) cleanly walkable!)
  grid.add({ id: 'mansion_main', layer: 'mansion', minX: -145.8, maxX: -78.2, minZ: 80.2, maxZ: 98.4, minY: 0, maxY: 16.5 });
  // Mansion side garage
  grid.add({ id: 'mansion_garage', layer: 'mansion', minX: -91.0, maxX: -66.5, minZ: 105.5, maxZ: 116.5, minY: 0, maxY: 6.0 });
  // Mansion courtyard fountain basin (exact MansionFountain_marble GLB bounds: X -118..-106, Z 117..129)
  grid.add({ id: 'mansion_fountain', layer: 'water', minX: -118.0, maxX: -106.0, minZ: 117.0, maxZ: 129.0, minY: 0, maxY: 3.5 });
  // Mansion swimming pool coping & basin (exact MansionPool_marble GLB bounds: X -156..-128, Z 112..132)
  // Surrounding courtyard, driveway, and front porch stay 100% walkable!
  grid.add({ id: 'mansion_pool', layer: 'water', minX: -156.0, maxX: -128.0, minZ: 112.0, maxZ: 132.0, minY: 0, maxY: 2.5 });

  // --- STATION PIERS (8 exact concrete piers from Station_wall) + STATION BUILDING ---
  RAVEN_CITY_V3_STATION_PIERS.forEach((p, idx) => {
    grid.add({
      id: `station_pier_${idx}`,
      layer: 'station',
      minX: p.minX,
      maxX: p.maxX,
      minZ: p.minZ,
      maxZ: p.maxZ,
      minY: 0,
      maxY: 12.0,
    });
  });
  grid.add({ id: 'station_building', layer: 'station', minX: 9.0, maxX: 31.0, minZ: -41.0, maxZ: -11.0, minY: 0, maxY: 9.0 });

  // --- 4 ROTATING GATE LEAF COLLIDERS (updated live from GLB hinges every frame) ---
  for (const h of RAVEN_CITY_V3_HINGES) {
    const isLeft = h.node.endsWith('_L');
    const localMinX = isLeft ? 0 : -6.95;
    const localMaxX = isLeft ? 6.95 : 0;
    const maxY = h.node.startsWith('Hinge_CityGate') ? 6.2 : 4.6;
    const box = computeRotatedGateLeafAabb(h.position, localMinX, localMaxX, -0.25, 0.25, 0);
    grid.add({
      id: h.node,
      layer: 'gate',
      dynamicGateId: h.node,
      minX: box.minX,
      maxX: box.maxX,
      minZ: box.minZ,
      maxZ: box.maxZ,
      minY: 0,
      maxY,
    });
  }
}

/**
 * Extracts tight XZ AABB building footprints directly from `Towers_*`, `Blocks_*`, and `Industry_*`
 * GLB meshes using a fast 4 m occupancy grid. Never places colliders on streets, mansion grounds,
 * parks, station walkways, or parking lots.
 */
export function extractBuildingCollidersFromGlb(root: THREE.Object3D, grid: SpatialColliderGrid): number {
  const TARGET_RE = /^(Towers_shop|Towers_marble|Towers_f_|Blocks_shop|Blocks_marble|Blocks_f_|Industry_f_|Industry_stone|Industry_white)/;
  const cellSize = 4.0;
  const minX = -172;
  const minZ = -172;
  const span = 344;
  const cols = Math.ceil(span / cellSize);
  const rows = Math.ceil(span / cellSize);
  const occupied = new Uint8Array(cols * rows);
  const v = new THREE.Vector3();
  const v1 = new THREE.Vector3();
  const v2 = new THREE.Vector3();

  root.updateMatrixWorld(true);
  root.traverse((obj) => {
    if (!(obj as THREE.Mesh).isMesh) return;
    if (!TARGET_RE.test(obj.name)) return;
    const mesh = obj as THREE.Mesh;
    const pos = mesh.geometry.getAttribute('position');
    if (!pos) return;
    const m = mesh.matrixWorld;
    const index = mesh.geometry.getIndex();
    const triCount = index ? index.count : pos.count;

    for (let i = 0; i < triCount; i += 3) {
      const i0 = index ? index.getX(i) : i;
      const i1 = index ? index.getX(i + 1) : i + 1;
      const i2 = index ? index.getX(i + 2) : i + 2;
      v.fromBufferAttribute(pos, i0).applyMatrix4(m);
      v1.fromBufferAttribute(pos, i1).applyMatrix4(m);
      v2.fromBufferAttribute(pos, i2).applyMatrix4(m);

      const minY = Math.min(v.y, v1.y, v2.y);
      const maxY = Math.max(v.y, v1.y, v2.y);
      if (maxY < 0.8 || minY > 12.0) continue;

      const cx = (v.x + v1.x + v2.x) / 3;
      const cz = (v.z + v1.z + v2.z) / 3;
      const gx = Math.floor((cx - minX) / cellSize);
      const gz = Math.floor((cz - minZ) / cellSize);
      if (gx >= 0 && gx < cols && gz >= 0 && gz < rows) {
        occupied[gz * cols + gx] = 1;
      }
    }
  });

  const mansion = RAVEN_CITY_V3_ZONES.Mansion;
  let added = 0;
  for (let gz = 0; gz < rows; gz++) {
    let gx = 0;
    while (gx < cols) {
      if (!occupied[gz * cols + gx]) {
        gx += 1;
        continue;
      }
      const startX = gx;
      while (gx < cols && occupied[gz * cols + gx]) gx += 1;
      const bMinX = minX + startX * cellSize;
      const bMaxX = minX + gx * cellSize;
      const bMinZ = minZ + gz * cellSize;
      const bMaxZ = bMinZ + cellSize;
      const midX = (bMinX + bMaxX) * 0.5;
      const midZ = (bMinZ + bMaxZ) * 0.5;

      // Never place extracted colliders inside Mansion grounds or on road corridors
      if (midX >= mansion.minX - 1 && midX <= mansion.maxX + 1 && midZ >= mansion.minZ - 1 && midZ <= mansion.maxZ + 1) continue;
      if (isOnRavenRoadCorridor(midX, midZ, 1.0)) continue;

      grid.add({
        id: `v3_bldg_${added}`,
        layer: 'building',
        minX: bMinX + 0.25,
        maxX: bMaxX - 0.25,
        minZ: bMinZ + 0.25,
        maxZ: bMaxZ - 0.25,
        minY: 0,
        maxY: 48,
      });
      added += 1;
    }
  }
  return added;
}

/**
 * Extracts tight trunk-only box colliders directly from `tree0_trunk_*`, `tree1_trunk_*`, and
 * `palm_trunk_*` nodes in `raven_city_v3.glb`.
 * Strictly wraps the solid wooden trunk (~0.24–0.38 m radius), NEVER the leafy canopy.
 */
export function extractTreeTrunkCollidersFromGlb(root: THREE.Object3D, grid: SpatialColliderGrid): number {
  const TRUNK_RE = /^(tree0|tree1|palm)_trunk_/i;
  const _worldPos = new THREE.Vector3();
  const _worldScale = new THREE.Vector3();
  const _quat = new THREE.Quaternion();
  let added = 0;

  root.updateMatrixWorld(true);
  root.traverse((obj) => {
    const nm = obj.name || '';
    if (!TRUNK_RE.test(nm)) return;
    obj.matrixWorld.decompose(_worldPos, _quat, _worldScale);

    const isPalm = nm.toLowerCase().startsWith('palm_');
    const baseRadius = isPalm ? 0.34 : 0.28;
    const scaleXZ = Math.max(0.55, Math.min(1.4, Math.max(Math.abs(_worldScale.x), Math.abs(_worldScale.z))));
    const half = Math.max(0.22, Math.min(0.45, baseRadius * scaleXZ));
    const height = (isPalm ? 8.0 : 3.8) * Math.max(0.5, Math.abs(_worldScale.y));

    grid.add({
      id: `trunk_${added}`,
      layer: 'tree',
      minX: _worldPos.x - half,
      maxX: _worldPos.x + half,
      minZ: _worldPos.z - half,
      maxZ: _worldPos.z + half,
      minY: 0,
      maxY: Math.max(3.5, height),
    });
    added += 1;
  });
  return added;
}
