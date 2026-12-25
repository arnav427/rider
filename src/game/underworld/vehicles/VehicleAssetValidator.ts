import type * as THREE from 'three';
import { mapVehicleNodes, type VehicleNodeRole } from './VehicleNodeMapper';

export interface VehicleValidationReport {
  isModular: boolean;
  isDamageReady: boolean;
  meshCount: number;
  foundRoles: VehicleNodeRole[];
  missingCriticalRoles: VehicleNodeRole[];
  wheelCount: number;
  doorCount: number;
  hasInterior: boolean;
  hasSeats: boolean;
  hasSteeringWheel: boolean;
  notes: string;
}

const CRITICAL_CAR_ROLES: VehicleNodeRole[] = [
  'frontBumper',
  'rearBumper',
  'hood',
  'doorFL',
  'doorFR',
  'windshield',
  'headlightL',
  'headlightR',
  'wheelFL',
  'wheelFR',
  'wheelRL',
  'wheelRR',
];

export function validateVehicleAsset(root: THREE.Object3D, isTwoWheeler = false): VehicleValidationReport {
  let meshCount = 0;
  root.traverse((obj) => {
    if ((obj as THREE.Mesh).isMesh) meshCount += 1;
  });

  const mapped = mapVehicleNodes(root);
  const foundRoles = Object.keys(mapped) as VehicleNodeRole[];
  const expected: VehicleNodeRole[] = isTwoWheeler
    ? ['wheelFL', 'wheelRL', 'headlightL', 'steeringWheel']
    : CRITICAL_CAR_ROLES;
  const missingCriticalRoles = expected.filter((r) => !mapped[r]);

  const wheelCount = (['wheelFL', 'wheelFR', 'wheelRL', 'wheelRR'] as VehicleNodeRole[]).filter((r) => Boolean(mapped[r])).length;
  const doorCount = (['doorFL', 'doorFR', 'doorRL', 'doorRR'] as VehicleNodeRole[]).filter((r) => Boolean(mapped[r])).length;
  const hasInterior = Boolean(mapped.interior);
  const hasSeats = Boolean(mapped.driverSeat || mapped.passengerSeat);
  const hasSteeringWheel = Boolean(mapped.steeringWheel);
  const isModular = foundRoles.length >= (isTwoWheeler ? 3 : 6);
  const isDamageReady = missingCriticalRoles.length <= (isTwoWheeler ? 1 : 3);

  const notes = isDamageReady
    ? `Validated modular rig (${foundRoles.length} roles, ${wheelCount} wheels, ${doorCount} doors, ${meshCount} meshes).`
    : `Partial rig (${foundRoles.length} roles, missing: ${missingCriticalRoles.join(', ')}). Only mapped nodes can detach/deform.`;

  return {
    isModular,
    isDamageReady,
    meshCount,
    foundRoles,
    missingCriticalRoles,
    wheelCount,
    doorCount,
    hasInterior,
    hasSeats,
    hasSteeringWheel,
    notes,
  };
}
