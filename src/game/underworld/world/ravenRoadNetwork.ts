import { RAVEN_CITY_V3_ROAD_COORDS } from './ravenCityV3Data';

export interface RoadSegment {
  id: string;
  axis: 'x' | 'z';
  /** Fixed coordinate perpendicular to travel (z if axis='x', x if axis='z'). */
  coord: number;
  /** Start and end coordinate along travel axis (min < max). */
  min: number;
  max: number;
  /** Total asphalt width in meters. */
  width: number;
  kind: 'perimeter' | 'avenue' | 'grid';
}

export interface RoadNode {
  id: string;
  x: number;
  z: number;
  neighbors: string[];
}

export interface TrafficLoop {
  id: string;
  points: Array<{ x: number; z: number }>;
  laneOffset: number;
  speed: number;
}

/**
 * Connected square-grid road network matching `raven_city_v3.glb` (360 x 360 m).
 * All 7 N-S roads and 7 E-W roads are 12 m wide at:
 *   X, Z in {-168, -112, -56, 0, +56, +112, +168}.
 * Note: The Mansion compound occupies X: -162..-62, Z: 73..139, blocking the internal
 * segment of X=-112 (Z: 73..139) and Z=112 (X: -162..-62); those segments are excluded
 * so traffic loops & graph checks strictly reflect drivable streets.
 */
export const RAVEN_ROAD_SEGMENTS: RoadSegment[] = [
  // East-West 12 m roads (split around Mansion compound on Z=112)
  { id: 'ew_-168', axis: 'x', coord: -168, min: -168, max: 168, width: 12, kind: 'perimeter' },
  { id: 'ew_-112', axis: 'x', coord: -112, min: -168, max: 168, width: 12, kind: 'avenue' },
  { id: 'ew_-56', axis: 'x', coord: -56, min: -168, max: 168, width: 12, kind: 'avenue' },
  { id: 'ew_0', axis: 'x', coord: 0, min: -168, max: 168, width: 12, kind: 'avenue' },
  { id: 'ew_56', axis: 'x', coord: 56, min: -168, max: 168, width: 12, kind: 'avenue' },
  { id: 'ew_112_east', axis: 'x', coord: 112, min: -56, max: 168, width: 12, kind: 'grid' },
  { id: 'ew_168', axis: 'x', coord: 168, min: -168, max: 168, width: 12, kind: 'perimeter' },

  // North-South 12 m roads (split around Mansion compound on X=-112)
  { id: 'ns_-168', axis: 'z', coord: -168, min: -168, max: 168, width: 12, kind: 'perimeter' },
  { id: 'ns_-112_north', axis: 'z', coord: -112, min: -168, max: 56, width: 12, kind: 'grid' },
  { id: 'ns_-56', axis: 'z', coord: -56, min: -168, max: 168, width: 12, kind: 'avenue' },
  { id: 'ns_0', axis: 'z', coord: 0, min: -168, max: 168, width: 12, kind: 'avenue' },
  { id: 'ns_56', axis: 'z', coord: 56, min: -168, max: 168, width: 12, kind: 'avenue' },
  { id: 'ns_112', axis: 'z', coord: 112, min: -168, max: 168, width: 12, kind: 'avenue' },
  { id: 'ns_168', axis: 'z', coord: 168, min: -168, max: 168, width: 12, kind: 'perimeter' },
];

/**
 * Returns true if point (x, z) lies inside ANY drivable road corridor (+ optional margin).
 * Used by GLB building collider extraction so extracted AABBs never block streets.
 */
export function isOnRavenRoadCorridor(x: number, z: number, margin = 0): boolean {
  for (let i = 0; i < RAVEN_ROAD_SEGMENTS.length; i++) {
    const seg = RAVEN_ROAD_SEGMENTS[i];
    const halfW = seg.width * 0.5 + margin;
    if (seg.axis === 'x') {
      if (x >= seg.min - margin && x <= seg.max + margin && Math.abs(z - seg.coord) <= halfW) {
        return true;
      }
    } else {
      if (z >= seg.min - margin && z <= seg.max + margin && Math.abs(x - seg.coord) <= halfW) {
        return true;
      }
    }
  }
  // Mansion driveway apron connecting Mansion Gate (-112, 139) to south perimeter road (Z=168)
  if (Math.abs(x - -112) <= 7.5 + margin && z >= 139 - margin && z <= 174 + margin) {
    return true;
  }
  return false;
}

/**
 * Builds the mathematical intersection graph of `RAVEN_ROAD_SEGMENTS` to verify
 * 100% connectivity and zero dead ends (every node has degree >= 2).
 */
export function buildRavenRoadGraph(): {
  nodes: RoadNode[];
  deadEnds: RoadNode[];
  isFullyConnected: boolean;
} {
  const nodeMap = new Map<string, RoadNode>();
  const getOrCreate = (x: number, z: number): RoadNode => {
    const id = `${x},${z}`;
    let node = nodeMap.get(id);
    if (!node) {
      node = { id, x, z, neighbors: [] };
      nodeMap.set(id, node);
    }
    return node;
  };
  const addEdge = (a: RoadNode, b: RoadNode) => {
    if (a.id === b.id) return;
    if (!a.neighbors.includes(b.id)) a.neighbors.push(b.id);
    if (!b.neighbors.includes(a.id)) b.neighbors.push(a.id);
  };

  for (const seg of RAVEN_ROAD_SEGMENTS) {
    const coords = new Set<number>([seg.min, seg.max]);
    for (const other of RAVEN_ROAD_SEGMENTS) {
      if (other.axis === seg.axis) continue;
      if (
        other.coord >= seg.min &&
        other.coord <= seg.max &&
        seg.coord >= other.min &&
        seg.coord <= other.max
      ) {
        coords.add(other.coord);
      }
    }
    const sorted = [...coords].sort((a, b) => a - b);
    for (let i = 0; i < sorted.length - 1; i++) {
      const a =
        seg.axis === 'x'
          ? getOrCreate(sorted[i], seg.coord)
          : getOrCreate(seg.coord, sorted[i]);
      const b =
        seg.axis === 'x'
          ? getOrCreate(sorted[i + 1], seg.coord)
          : getOrCreate(seg.coord, sorted[i + 1]);
      addEdge(a, b);
    }
  }

  const nodes = [...nodeMap.values()];
  const deadEnds = nodes.filter((n) => n.neighbors.length < 2);

  const visited = new Set<string>();
  if (nodes.length > 0) {
    const q: string[] = [nodes[0].id];
    visited.add(nodes[0].id);
    while (q.length > 0) {
      const cur = nodeMap.get(q.shift()!)!;
      for (const nxt of cur.neighbors) {
        if (!visited.has(nxt)) {
          visited.add(nxt);
          q.push(nxt);
        }
      }
    }
  }

  return {
    nodes,
    deadEnds,
    isFullyConnected: visited.size === nodes.length && nodes.length > 0,
  };
}

/**
 * Closed rectangular traffic loops along the exact v3 street grid (zero dead ends, clears Mansion enclosure).
 */
export const RAVEN_TRAFFIC_LOOPS: TrafficLoop[] = [
  {
    id: 'outer_perimeter_loop',
    points: [
      { x: -168, z: 168 },
      { x: 168, z: 168 },
      { x: 168, z: -168 },
      { x: -168, z: -168 },
    ],
    laneOffset: 2.9,
    speed: 12.5,
  },
  {
    id: 'downtown_north_loop',
    points: [
      { x: -112, z: -56 },
      { x: 112, z: -56 },
      { x: 112, z: -168 },
      { x: -112, z: -168 },
    ],
    laneOffset: 2.8,
    speed: 11.5,
  },
  {
    id: 'central_station_loop',
    points: [
      { x: -56, z: 56 },
      { x: 112, z: 56 },
      { x: 112, z: -56 },
      { x: -56, z: -56 },
    ],
    laneOffset: 2.8,
    speed: 11.0,
  },
  {
    id: 'east_residential_loop',
    points: [
      { x: 0, z: 168 },
      { x: 168, z: 168 },
      { x: 168, z: 0 },
      { x: 0, z: 0 },
    ],
    laneOffset: 2.8,
    speed: 11.0,
  },
  {
    id: 'west_avenue_loop',
    points: [
      { x: -168, z: 56 },
      { x: -56, z: 56 },
      { x: -56, z: -112 },
      { x: -168, z: -112 },
    ],
    laneOffset: 2.8,
    speed: 10.5,
  },
  {
    id: 'south_inner_loop',
    points: [
      { x: -56, z: 168 },
      { x: 112, z: 168 },
      { x: 112, z: 112 },
      { x: -56, z: 112 },
    ],
    laneOffset: 2.7,
    speed: 10.0,
  },
];

export { RAVEN_CITY_V3_ROAD_COORDS };
