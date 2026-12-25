export interface CityZoneBounds {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

export interface CityGateHingeSpec {
  node: 'Hinge_CityGate_L' | 'Hinge_CityGate_R' | 'Hinge_MansionGate_L' | 'Hinge_MansionGate_R';
  axis: 'y';
  openDegrees: number;
  position: [number, number, number];
}

/**
 * Exact zone boundaries from supplied `raven_city_v3_zones.json`.
 * Raven City v3 is 360 x 360 m centered at (0, 0), Y-up, 1 unit = 1 metre.
 */
export const RAVEN_CITY_V3_ZONES: Record<string, CityZoneBounds> = {
  Block_0_0_Downtown: { minX: -162.0, maxX: -118.0, minZ: -162.0, maxZ: -118.0 },
  Block_1_0_Downtown: { minX: -106.0, maxX: -62.0, minZ: -162.0, maxZ: -118.0 },
  Block_2_0_Downtown: { minX: -50.0, maxX: -6.0, minZ: -162.0, maxZ: -118.0 },
  Block_3_0_Downtown: { minX: 6.0, maxX: 50.0, minZ: -162.0, maxZ: -118.0 },
  Block_4_0_Downtown: { minX: 62.0, maxX: 106.0, minZ: -162.0, maxZ: -118.0 },
  Block_5_0_Industrial: { minX: 118.0, maxX: 162.0, minZ: -162.0, maxZ: -118.0 },
  Block_0_1_Residential: { minX: -162.0, maxX: -118.0, minZ: -106.0, maxZ: -62.0 },
  Block_1_1_Residential: { minX: -106.0, maxX: -62.0, minZ: -106.0, maxZ: -62.0 },
  Block_2_1_Park: { minX: -50.0, maxX: -6.0, minZ: -106.0, maxZ: -62.0 },
  Block_3_1_Downtown: { minX: 6.0, maxX: 50.0, minZ: -106.0, maxZ: -62.0 },
  Block_4_1_Downtown: { minX: 62.0, maxX: 106.0, minZ: -106.0, maxZ: -62.0 },
  Block_5_1_Industrial: { minX: 118.0, maxX: 162.0, minZ: -106.0, maxZ: -62.0 },
  Block_0_2_Residential: { minX: -162.0, maxX: -118.0, minZ: -50.0, maxZ: -6.0 },
  Block_1_2_Residential: { minX: -106.0, maxX: -62.0, minZ: -50.0, maxZ: -6.0 },
  Block_2_2_Residential: { minX: -50.0, maxX: -6.0, minZ: -50.0, maxZ: -6.0 },
  Block_3_2_Station: { minX: 6.0, maxX: 50.0, minZ: -50.0, maxZ: -6.0 },
  Block_4_2_Downtown: { minX: 62.0, maxX: 106.0, minZ: -50.0, maxZ: -6.0 },
  Block_5_2_Parking: { minX: 118.0, maxX: 162.0, minZ: -50.0, maxZ: -6.0 },
  Block_0_3_Residential: { minX: -162.0, maxX: -118.0, minZ: 6.0, maxZ: 50.0 },
  Block_1_3_Park: { minX: -106.0, maxX: -62.0, minZ: 6.0, maxZ: 50.0 },
  Block_2_3_Residential: { minX: -50.0, maxX: -6.0, minZ: 6.0, maxZ: 50.0 },
  Block_3_3_Station: { minX: 6.0, maxX: 50.0, minZ: 6.0, maxZ: 50.0 },
  Block_4_3_Parking: { minX: 62.0, maxX: 106.0, minZ: 6.0, maxZ: 50.0 },
  Block_5_3_Residential: { minX: 118.0, maxX: 162.0, minZ: 6.0, maxZ: 50.0 },
  Block_2_4_Residential: { minX: -50.0, maxX: -6.0, minZ: 62.0, maxZ: 106.0 },
  Block_3_4_Park: { minX: 6.0, maxX: 50.0, minZ: 62.0, maxZ: 106.0 },
  Block_4_4_Residential: { minX: 62.0, maxX: 106.0, minZ: 62.0, maxZ: 106.0 },
  Block_5_4_Residential: { minX: 118.0, maxX: 162.0, minZ: 62.0, maxZ: 106.0 },
  Block_2_5_Residential: { minX: -50.0, maxX: -6.0, minZ: 118.0, maxZ: 162.0 },
  Block_3_5_Residential: { minX: 6.0, maxX: 50.0, minZ: 118.0, maxZ: 162.0 },
  Block_4_5_Residential: { minX: 62.0, maxX: 106.0, minZ: 118.0, maxZ: 162.0 },
  Block_5_5_Residential: { minX: 118.0, maxX: 162.0, minZ: 118.0, maxZ: 162.0 },
  Mansion: { minX: -162, maxX: -62, minZ: 73, maxZ: 139 },
};

/**
 * Exact hinge definitions from supplied `raven_city_v3_hinges.json`.
 */
export const RAVEN_CITY_V3_HINGES: CityGateHingeSpec[] = [
  { node: 'Hinge_CityGate_L', axis: 'y', openDegrees: 90, position: [-7.0, 0.1, 180.0] },
  { node: 'Hinge_MansionGate_L', axis: 'y', openDegrees: 90, position: [-119.0, 0.6, 139.0] },
  { node: 'Hinge_CityGate_R', axis: 'y', openDegrees: -90, position: [7.0, 0.1, 180.0] },
  { node: 'Hinge_MansionGate_R', axis: 'y', openDegrees: -90, position: [-105.0, 0.6, 139.0] },
];

/** Exact Station pier footprints inspected from `Station_wall` in `raven_city_v3.glb`. */
export const RAVEN_CITY_V3_STATION_PIERS: CityZoneBounds[] = [
  { minX: 34, maxX: 40, minZ: -54, maxZ: -50 },
  { minX: 34, maxX: 40, minZ: -40, maxZ: -36 },
  { minX: 34, maxX: 40, minZ: -26, maxZ: -22 },
  { minX: 34, maxX: 40, minZ: -12, maxZ: -8 },
  { minX: 34, maxX: 40, minZ: 2, maxZ: 6 },
  { minX: 34, maxX: 40, minZ: 16, maxZ: 20 },
  { minX: 34, maxX: 40, minZ: 30, maxZ: 34 },
  { minX: 34, maxX: 40, minZ: 44, maxZ: 48 },
];

/** Exact coordinate grid of the 12 m wide roads dividing all 44 m blocks in `raven_city_v3.glb`. */
export const RAVEN_CITY_V3_ROAD_COORDS = [-168, -112, -56, 0, 56, 112, 168] as const;

export function getZoneLabelFromKey(zoneKey: string): string {
  if (zoneKey === 'Mansion') return 'Arjun Luxury Mansion';
  if (zoneKey.endsWith('_Downtown')) return 'Downtown Raven City';
  if (zoneKey.endsWith('_Industrial')) return 'Industrial Zone';
  if (zoneKey.endsWith('_Residential')) return 'Residential Colony';
  if (zoneKey.endsWith('_Park')) return 'City Park';
  if (zoneKey.endsWith('_Station')) return 'Raven Central Station';
  if (zoneKey.endsWith('_Parking')) return 'Parking Plaza';
  return 'Raven City Avenue';
}
