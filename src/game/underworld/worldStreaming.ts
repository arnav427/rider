import type { GameSettings } from './types';

export type QualityTier = GameSettings['quality'];

export interface QualityBudget {
  tier: QualityTier;
  maxDpr: number;
  shadowMapSize: number;
  shadowRadius: number;
  /** Distance (m) within which full PBR GLB geometry & street props stay visible. */
  activeDetailDist: number;
  /** Distance (m) within which lightweight LOD box proxies remain visible. */
  proxyDist: number;
  /** Distance (m) within which non-mission ambient NPCs update AI & animations. */
  npcActiveDist: number;
  /** Fog density multiplier (higher on Low to softly hide shorter draw range). */
  fogScale: number;
  envIntensity: number;
  exposure: number;
}

export const QUALITY_BUDGETS: Record<QualityTier, QualityBudget> = {
  low: {
    tier: 'low',
    maxDpr: 1.0,
    shadowMapSize: 512,
    shadowRadius: 54,
    activeDetailDist: 260,
    proxyDist: 460,
    npcActiveDist: 110,
    fogScale: 1.25,
    envIntensity: 0.45,
    exposure: 1.08,
  },
  medium: {
    tier: 'medium',
    maxDpr: 1.25,
    shadowMapSize: 1024,
    shadowRadius: 68,
    activeDetailDist: 360,
    proxyDist: 680,
    npcActiveDist: 155,
    fogScale: 1.08,
    envIntensity: 0.52,
    exposure: 1.1,
  },
  high: {
    tier: 'high',
    maxDpr: 1.5,
    shadowMapSize: 1024,
    shadowRadius: 76,
    activeDetailDist: 480,
    proxyDist: 980,
    npcActiveDist: 195,
    fogScale: 1.0,
    envIntensity: 0.62,
    exposure: 1.12,
  },
  ultra: {
    tier: 'ultra',
    maxDpr: 2.0,
    shadowMapSize: 2048,
    shadowRadius: 92,
    activeDetailDist: 640,
    proxyDist: 1400,
    npcActiveDist: 245,
    fogScale: 0.88,
    envIntensity: 0.72,
    exposure: 1.16,
  },
};

export type RavenDistrictId =
  | 'downtown_raven'
  | 'old_raven'
  | 'financial_district'
  | 'residential_district'
  | 'industrial_zone'
  | 'riverfront'
  | 'airport_district'
  | 'raven_cantonment'
  | 'raven_hills';

export type DistrictStreamState = 'active' | 'proxy' | 'culled';

export interface RavenDistrictSpec {
  id: RavenDistrictId;
  name: string;
  phase: number;
  status: 'implemented' | 'core_prototype' | 'planned';
  /** Target 3.2km × 3.2km masterplan footprint bounds (meters). */
  masterBounds: { minX: number; maxX: number; minZ: number; maxZ: number };
  /** Current active world anchor inside the existing playable footprint. */
  activeAnchor: { x: number; z: number };
  activeRadius: number;
}

export const RAVEN_CITY_MASTER_SPAN = 3200;
export const STREAM_CELL_SIZE = 400;

export const RAVEN_CITY_DISTRICTS: RavenDistrictSpec[] = [
  {
    id: 'downtown_raven',
    name: 'Downtown Raven',
    phase: 2,
    status: 'implemented',
    masterBounds: { minX: -520, maxX: 520, minZ: -520, maxZ: 520 },
    activeAnchor: { x: -165, z: 330 },
    activeRadius: 280,
  },
  {
    id: 'old_raven',
    name: 'Old Raven',
    phase: 3,
    status: 'planned',
    masterBounds: { minX: -1600, maxX: -520, minZ: -520, maxZ: 520 },
    activeAnchor: { x: 0, z: -12 },
    activeRadius: 120,
  },
  {
    id: 'financial_district',
    name: 'Financial District',
    phase: 4,
    status: 'planned',
    masterBounds: { minX: 520, maxX: 1600, minZ: -520, maxZ: 520 },
    activeAnchor: { x: -46, z: -145 },
    activeRadius: 110,
  },
  {
    id: 'residential_district',
    name: 'Residential District',
    phase: 5,
    status: 'planned',
    masterBounds: { minX: -1600, maxX: -520, minZ: 520, maxZ: 1600 },
    activeAnchor: { x: -260, z: 135 },
    activeRadius: 160,
  },
  {
    id: 'industrial_zone',
    name: 'Industrial Zone',
    phase: 6,
    status: 'core_prototype',
    masterBounds: { minX: 520, maxX: 1600, minZ: -1600, maxZ: -520 },
    activeAnchor: { x: 315, z: -270 },
    activeRadius: 180,
  },
  {
    id: 'riverfront',
    name: 'Riverfront',
    phase: 7,
    status: 'planned',
    masterBounds: { minX: -520, maxX: 520, minZ: 520, maxZ: 1600 },
    activeAnchor: { x: 0, z: 580 },
    activeRadius: 180,
  },
  {
    id: 'airport_district',
    name: 'Airport District',
    phase: 8,
    status: 'core_prototype',
    masterBounds: { minX: 520, maxX: 1600, minZ: 520, maxZ: 1600 },
    activeAnchor: { x: 270, z: 345 },
    activeRadius: 230,
  },
  {
    id: 'raven_cantonment',
    name: 'Raven Cantonment',
    phase: 9,
    status: 'core_prototype',
    masterBounds: { minX: -520, maxX: 520, minZ: -1600, maxZ: -520 },
    activeAnchor: { x: -340, z: -260 },
    activeRadius: 165,
  },
  {
    id: 'raven_hills',
    name: 'Raven Hills',
    phase: 10,
    status: 'planned',
    masterBounds: { minX: -1600, maxX: -520, minZ: -1600, maxZ: -520 },
    activeAnchor: { x: -560, z: -560 },
    activeRadius: 160,
  },
];

export interface StreamedZoneHandle {
  id: RavenDistrictId;
  centerX: number;
  centerZ: number;
  radius: number;
  onStateChange: (state: DistrictStreamState) => void;
}

/**
 * Lightweight zero-GC cell & district streaming manager for Raven City.
 * Throttles visibility/state updates to ~4 Hz and applies Low/Medium/High/Ultra budgets.
 */
export class WorldStreamingManager {
  private budget: QualityBudget = QUALITY_BUDGETS.high;
  private handles: StreamedZoneHandle[] = [];
  private states = new Map<RavenDistrictId, DistrictStreamState>();
  private lastCellKey = '';
  private timer = 0;

  public setQuality(tier: QualityTier): QualityBudget {
    this.budget = QUALITY_BUDGETS[tier] ?? QUALITY_BUDGETS.high;
    this.timer = 1; // force refresh on next tick
    return this.budget;
  }

  public getBudget(): QualityBudget {
    return this.budget;
  }

  public registerZone(handle: StreamedZoneHandle): void {
    this.handles.push(handle);
    this.states.set(handle.id, 'active');
  }

  public getCellKey(x: number, z: number): string {
    const cx = Math.floor((x + RAVEN_CITY_MASTER_SPAN * 0.5) / STREAM_CELL_SIZE);
    const cz = Math.floor((z + RAVEN_CITY_MASTER_SPAN * 0.5) / STREAM_CELL_SIZE);
    return `${cx},${cz}`;
  }

  public getZoneState(id: RavenDistrictId): DistrictStreamState {
    return this.states.get(id) ?? 'active';
  }

  public update(dt: number, playerX: number, playerZ: number): void {
    this.timer += dt;
    if (this.timer < 0.25) return;
    this.timer = 0;

    this.lastCellKey = this.getCellKey(playerX, playerZ);
    const activeD = this.budget.activeDetailDist;
    const proxyD = this.budget.proxyDist;

    for (let i = 0; i < this.handles.length; i++) {
      const h = this.handles[i];
      const dx = playerX - h.centerX;
      const dz = playerZ - h.centerZ;
      const dist = Math.max(0, Math.hypot(dx, dz) - h.radius);
      const next: DistrictStreamState =
        dist <= activeD ? 'active' : dist <= proxyD ? 'proxy' : 'culled';
      if (this.states.get(h.id) !== next) {
        this.states.set(h.id, next);
        h.onStateChange(next);
      }
    }
  }

  public getCurrentCell(): string {
    return this.lastCellKey;
  }

  public clear(): void {
    this.handles.length = 0;
    this.states.clear();
    this.lastCellKey = '';
  }
}
