import type { VehicleDef } from '../types';

export type VehicleArchCategory = 'car' | 'suv' | 'sports' | 'luxury' | 'truck' | 'bus' | 'auto' | 'police' | 'motorcycle' | 'aircraft';

export type DamageComponentId =
  | 'frontBumper'
  | 'rearBumper'
  | 'hood'
  | 'trunk'
  | 'doorFL'
  | 'doorFR'
  | 'doorRL'
  | 'doorRR'
  | 'roof'
  | 'windshield'
  | 'rearWindow'
  | 'sideWindows'
  | 'headlightL'
  | 'headlightR'
  | 'taillightL'
  | 'taillightR'
  | 'mirrorL'
  | 'mirrorR'
  | 'wheelFL'
  | 'wheelFR'
  | 'wheelRL'
  | 'wheelRR'
  | 'engine';

export type DamageTier = 'pristine' | 'minor' | 'moderate' | 'severe' | 'heavy' | 'critical';

export interface SeatAnchorConfig {
  id: 'driver' | 'passenger_front' | 'passenger_rl' | 'passenger_rr' | 'rider' | 'pillion';
  localPos: [number, number, number];
  exitOffset: [number, number, number];
  pose: 'drive_car' | 'sit_car' | 'ride_bike' | 'pillion_bike';
}

export interface DoorHingeConfig {
  id: 'doorFL' | 'doorFR' | 'doorRL' | 'doorRR';
  hingePos: [number, number, number];
  openAngleRad: number;
  side: 'left' | 'right';
}

export interface VehicleModularConfig {
  id: string;
  displayName: string;
  archCategory: VehicleArchCategory;
  modelPaths: string[];
  massKg: number;
  enginePowerHp: number;
  maxSpeedKmh: number;
  acceleration: number;
  braking: number;
  steering: number;
  wheelRadius: number;
  wheelbase: number;
  dimensions: { width: number; height: number; length: number };
  seatAnchors: SeatAnchorConfig[];
  doorHinges: DoorHingeConfig[];
  detachableComponents: DamageComponentId[];
  defaultComponentHealth: Record<DamageComponentId, number>;
  damageThresholds: {
    minor: number; // 0-20%
    moderate: number; // 21-45%
    severe: number; // 46-70%
    heavy: number; // 71-89%
    critical: number; // 90-100%
  };
  supportedAnimations: string[];
  hasSteeringWheel: boolean;
  isTwoWheeler: boolean;
}

export const ALL_DAMAGE_COMPONENTS: DamageComponentId[] = [
  'frontBumper',
  'rearBumper',
  'hood',
  'trunk',
  'doorFL',
  'doorFR',
  'doorRL',
  'doorRR',
  'roof',
  'windshield',
  'rearWindow',
  'sideWindows',
  'headlightL',
  'headlightR',
  'taillightL',
  'taillightR',
  'mirrorL',
  'mirrorR',
  'wheelFL',
  'wheelFR',
  'wheelRL',
  'wheelRR',
  'engine',
];

export const DEFAULT_DAMAGE_THRESHOLDS = {
  minor: 20,
  moderate: 45,
  severe: 70,
  heavy: 89,
  critical: 90,
};

function createBaseHealth(scale = 1): Record<DamageComponentId, number> {
  const s = (v: number) => Math.round(v * scale);
  return {
    frontBumper: s(100),
    rearBumper: s(100),
    hood: s(100),
    trunk: s(100),
    doorFL: s(100),
    doorFR: s(100),
    doorRL: s(100),
    doorRR: s(100),
    roof: s(120),
    windshield: s(65),
    rearWindow: s(65),
    sideWindows: s(60),
    headlightL: s(50),
    headlightR: s(50),
    taillightL: s(50),
    taillightR: s(50),
    mirrorL: s(35),
    mirrorR: s(35),
    wheelFL: s(100),
    wheelFR: s(100),
    wheelRL: s(100),
    wheelRR: s(100),
    engine: s(120),
  };
}

function getArchCategory(def: VehicleDef): VehicleArchCategory {
  if (def.category === 'Helicopter' || def.category === 'Airplane') return 'aircraft';
  if (def.category === 'Police Vehicle') return 'police';
  if (def.category === 'Bus') return 'bus';
  if (def.category === 'Truck' || def.category === 'Army Vehicle' || def.category === 'Tractor' || def.category === 'JCB') return 'truck';
  if (def.category === 'Auto-Rickshaw') return 'auto';
  if (def.category === 'SUV') return 'suv';
  if (def.category === 'Supercar') return 'sports';
  if (def.category === 'Motorcycle' || def.category === 'Sports Bike' || def.category === 'Scooter') return 'motorcycle';
  if (def.id.includes('luxury') || def.price >= 14000) return 'luxury';
  return 'car';
}

function resolveModelPaths(def: VehicleDef, arch: VehicleArchCategory): string[] {
  const paths: string[] = [];
  if (arch === 'aircraft') {
    if (def.category === 'Airplane') paths.push('/models/drivable_plane.glb');
  } else if (arch === 'police') paths.push('/assets/vehicles/police/police_cruiser.glb', '/models/police.glb', '/models/drivable_car.glb');
  else if (arch === 'bus') paths.push('/assets/vehicles/buses/city_bus.glb', '/models/bus.glb');
  else if (arch === 'truck') paths.push('/assets/vehicles/trucks/cargo_truck.glb', '/models/truck.glb');
  else if (arch === 'suv') paths.push('/assets/vehicles/cars/suv/suv.glb', '/models/drivable_car.glb', '/models/car.glb');
  else if (arch === 'sports') paths.push('/assets/vehicles/cars/sports/sports_car.glb', '/models/drivable_car.glb', '/models/car.glb');
  else if (arch === 'luxury') paths.push('/assets/vehicles/cars/luxury/luxury_sedan.glb', '/models/drivable_car.glb', '/models/car.glb');
  else if (arch === 'auto') paths.push('/models/auto.glb');
  else if (arch === 'motorcycle') {
    if (def.category === 'Sports Bike') paths.push('/assets/vehicles/motorcycles/sports/sports_bike.glb', '/models/bike.glb');
    else if (def.id.includes('bullet') || def.id.includes('cruiser')) paths.push('/assets/vehicles/motorcycles/cruiser/cruiser.glb', '/models/bike.glb');
    else paths.push('/assets/vehicles/motorcycles/street/street_bike.glb', '/models/bike.glb');
  } else if (def.id.includes('taxi')) paths.push('/assets/vehicles/cars/sedan/taxi.glb', '/models/taxi.glb', '/models/drivable_car.glb');
  else paths.push('/assets/vehicles/cars/sedan/sedan.glb', '/models/drivable_car.glb', '/models/car.glb');
  return paths;
}

export function buildVehicleModularConfig(def: VehicleDef): VehicleModularConfig {
  const arch = getArchCategory(def);
  const isTwoWheeler = arch === 'motorcycle';
  const isHeavy = arch === 'truck' || arch === 'bus';
  const isAuto = arch === 'auto';

  const massKg =
    arch === 'bus' ? 11500
    : arch === 'truck' ? 8200
    : arch === 'police' ? (def.id.includes('armoured') ? 4400 : def.id.includes('suv') ? 2250 : 1720)
    : arch === 'suv' ? 2150
    : arch === 'sports' ? 1420
    : arch === 'luxury' ? 1850
    : arch === 'auto' ? 420
    : isTwoWheeler ? (def.category === 'Scooter' ? 112 : 192)
    : 1480;

  const dimensions =
    arch === 'bus' ? { width: 2.55, height: 3.1, length: 9.8 }
    : arch === 'truck' ? { width: 2.45, height: 3.2, length: 7.6 }
    : arch === 'suv' ? { width: 2.04, height: 1.88, length: 4.65 }
    : arch === 'auto' ? { width: 1.38, height: 1.72, length: 2.75 }
    : isTwoWheeler ? { width: 0.84, height: 1.24, length: 2.22 }
    : { width: 1.92, height: 1.48, length: 4.45 };

  const wheelRadius =
    arch === 'bus' || arch === 'truck' ? 0.52
    : arch === 'suv' ? 0.42
    : arch === 'auto' ? 0.24
    : isTwoWheeler ? 0.32
    : 0.36;

  const wheelbase = dimensions.length * 0.6;
  const hw = dimensions.width * 0.5;

  const seatAnchors: SeatAnchorConfig[] = isTwoWheeler
    ? [
        { id: 'rider', localPos: [0, 0.72, 0.08], exitOffset: [-0.95, 0, 0.05], pose: 'ride_bike' },
        { id: 'pillion', localPos: [0, 0.78, 0.54], exitOffset: [0.95, 0, 0.48], pose: 'pillion_bike' },
      ]
    : isAuto
      ? [
          { id: 'driver', localPos: [0, 0.52, -0.35], exitOffset: [-1.1, 0, -0.2], pose: 'drive_car' },
          { id: 'passenger_rl', localPos: [-0.34, 0.54, 0.55], exitOffset: [-1.15, 0, 0.5], pose: 'sit_car' },
          { id: 'passenger_rr', localPos: [0.34, 0.54, 0.55], exitOffset: [1.15, 0, 0.5], pose: 'sit_car' },
        ]
      : isHeavy
        ? [
            { id: 'driver', localPos: [-0.62, 1.08, -dimensions.length * 0.36], exitOffset: [-hw - 1.05, 0, -dimensions.length * 0.34], pose: 'drive_car' },
            { id: 'passenger_front', localPos: [0.62, 1.08, -dimensions.length * 0.36], exitOffset: [hw + 1.05, 0, -dimensions.length * 0.34], pose: 'sit_car' },
          ]
        : [
            { id: 'driver', localPos: [-0.42, 0.44, -0.18], exitOffset: [-hw - 0.92, 0, -0.16], pose: 'drive_car' },
            { id: 'passenger_front', localPos: [0.42, 0.44, -0.18], exitOffset: [hw + 0.92, 0, -0.16], pose: 'sit_car' },
            { id: 'passenger_rl', localPos: [-0.42, 0.44, 0.68], exitOffset: [-hw - 0.92, 0, 0.66], pose: 'sit_car' },
            { id: 'passenger_rr', localPos: [0.42, 0.44, 0.68], exitOffset: [hw + 0.92, 0, 0.66], pose: 'sit_car' },
          ];

  const doorHinges: DoorHingeConfig[] = isTwoWheeler || isAuto
    ? []
    : isHeavy
      ? [
          { id: 'doorFL', hingePos: [-hw, 1.05, -dimensions.length * 0.44], openAngleRad: -1.15, side: 'left' },
          { id: 'doorFR', hingePos: [hw, 1.05, -dimensions.length * 0.44], openAngleRad: 1.15, side: 'right' },
        ]
      : [
          { id: 'doorFL', hingePos: [-hw, 0.66, -0.66], openAngleRad: -1.18, side: 'left' },
          { id: 'doorFR', hingePos: [hw, 0.66, -0.66], openAngleRad: 1.18, side: 'right' },
          { id: 'doorRL', hingePos: [-hw, 0.66, 0.24], openAngleRad: -1.05, side: 'left' },
          { id: 'doorRR', hingePos: [hw, 0.66, 0.24], openAngleRad: 1.05, side: 'right' },
        ];

  const detachableComponents: DamageComponentId[] = isTwoWheeler
    ? ['mirrorL', 'mirrorR', 'headlightL', 'taillightL']
    : isAuto
      ? ['frontBumper', 'rearBumper', 'headlightL', 'taillightL', 'mirrorL', 'mirrorR']
      : ['frontBumper', 'rearBumper', 'hood', 'mirrorL', 'mirrorR', 'doorFL', 'doorFR'];

  const healthScale = arch === 'bus' ? 2.4 : arch === 'truck' ? 2.2 : arch === 'police' ? 1.45 : arch === 'suv' ? 1.35 : isTwoWheeler ? 0.72 : 1.0;

  return {
    id: def.id,
    displayName: def.name,
    archCategory: arch,
    modelPaths: resolveModelPaths(def, arch),
    massKg,
    enginePowerHp: Math.round(def.acceleration * (isTwoWheeler ? 6 : 16)),
    maxSpeedKmh: def.topSpeedKmh,
    acceleration: def.acceleration,
    braking: def.braking,
    steering: def.handling,
    wheelRadius,
    wheelbase,
    dimensions,
    seatAnchors,
    doorHinges,
    detachableComponents,
    defaultComponentHealth: createBaseHealth(healthScale),
    damageThresholds: DEFAULT_DAMAGE_THRESHOLDS,
    supportedAnimations: isTwoWheeler ? ['wheel_spin', 'fork_steer', 'lean'] : ['wheel_spin', 'front_steer', 'suspension', 'door_hinge'],
    hasSteeringWheel: !isTwoWheeler && arch !== 'aircraft',
    isTwoWheeler,
  };
}
