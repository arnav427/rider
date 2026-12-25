import type * as THREE from 'three';
import type { DamageComponentId } from './VehicleConfiguration';

export type VehicleNodeRole =
  | 'chassis'
  | 'bodyShell'
  | 'frontBumper'
  | 'rearBumper'
  | 'hood'
  | 'trunk'
  | 'doorFL'
  | 'doorFR'
  | 'doorRL'
  | 'doorRR'
  | 'windshield'
  | 'rearWindow'
  | 'windowFL'
  | 'windowFR'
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
  | 'steeringWheel'
  | 'driverSeat'
  | 'passengerSeat'
  | 'exitDriver'
  | 'exitPassenger'
  | 'propeller'
  | 'exhaust'
  | 'interior'
  | 'roof';

/** Configurable regex alias patterns supporting standard, Blender, and Sketchfab/CC0 vehicle node names. */
export const VEHICLE_NODE_ALIASES: Record<VehicleNodeRole, RegExp> = {
  chassis: /^(chassis|frame|mainframe|underbody)$/i,
  bodyShell: /(bodyshell|body_shell|^body$|main_body|shell)/i,
  frontBumper: /(frontbumper|front_bumper|bumper_f|bumper_front|f_bumper)/i,
  rearBumper: /(rearbumper|rear_bumper|bumper_r|bumper_rear|r_bumper)/i,
  hood: /(^hood$|bonnet|front_lid)/i,
  trunk: /(^trunk$|boot|tailgate|rear_lid)/i,
  doorFL: /^(hinge_door_l|hinge_door_fl|door_fl|door\.fl|door_front_left|door_l_front|front_left_door|doorhinge_fl)$/i,
  doorFR: /^(hinge_door_r|hinge_door_fr|door_fr|door\.fr|door_front_right|door_r_front|front_right_door|doorhinge_fr)$/i,
  doorRL: /^(hinge_door_rl|door_rl|door\.rl|door_rear_left|door_l_rear|rear_left_door|doorhinge_rl)$/i,
  doorRR: /^(hinge_door_rr|door_rr|door\.rr|door_rear_right|door_r_rear|rear_right_door|doorhinge_rr)$/i,
  windshield: /(windshield|windscreen|front_glass|glass_front)/i,
  rearWindow: /(rearwindow|rear_window|rear_glass|back_glass)/i,
  windowFL: /(window_fl|window\.fl|side_glass_l|window_l)/i,
  windowFR: /(window_fr|window\.fr|side_glass_r|window_r)/i,
  headlightL: /(headlight_l|headlamp_l|front_light_l|headlight\.l)/i,
  headlightR: /(headlight_r|headlamp_r|front_light_r|headlight\.r)/i,
  taillightL: /(taillight_l|brakelight_l|rear_light_l|taillight\.l)/i,
  taillightR: /(taillight_r|brakelight_r|rear_light_r|taillight\.r)/i,
  mirrorL: /(mirror_l|mirror\.l|side_mirror_l|left_mirror)/i,
  mirrorR: /(mirror_r|mirror\.r|side_mirror_r|right_mirror)/i,
  wheelFL: /^(wheel_fl|wheel\.fl|front_left_wheel|tyre_fl|tire_fl|wheel_f|wheel_l|wheel_nose|frontwheel)$/i,
  wheelFR: /^(wheel_fr|wheel\.fr|front_right_wheel|tyre_fr|tire_fr|wheel_r)$/i,
  wheelRL: /^(wheel_rl|wheel\.rl|rear_left_wheel|tyre_rl|tire_rl|rearwheel)$/i,
  wheelRR: /^(wheel_rr|wheel\.rr|rear_right_wheel|tyre_rr|tire_rr)$/i,
  steeringWheel: /^(steeringwheel|steering_wheel|handlebar|wheel_steer)$/i,
  driverSeat: /^(driverseat|driver_seat|seat_fl|seat_driver|seat_pilot)$/i,
  passengerSeat: /^(passengerseat|passenger_seat|seat_fr|seat_passenger)$/i,
  exitDriver: /^(exit_driver|exit_pilot|exit_fl|exit_l)$/i,
  exitPassenger: /^(exit_passenger|exit_fr|exit_r)$/i,
  propeller: /^(propeller|prop|main_prop)$/i,
  exhaust: /(exhaust|muffler|tailpipe)/i,
  interior: /(interior|dashboard|cabin_int|cockpit)/i,
  roof: /(^roof$|cab_roof|top_shell)/i,
};

export const NODE_ROLE_TO_DAMAGE_ID: Partial<Record<VehicleNodeRole, DamageComponentId>> = {
  frontBumper: 'frontBumper',
  rearBumper: 'rearBumper',
  hood: 'hood',
  trunk: 'trunk',
  doorFL: 'doorFL',
  doorFR: 'doorFR',
  doorRL: 'doorRL',
  doorRR: 'doorRR',
  roof: 'roof',
  windshield: 'windshield',
  rearWindow: 'rearWindow',
  windowFL: 'sideWindows',
  windowFR: 'sideWindows',
  headlightL: 'headlightL',
  headlightR: 'headlightR',
  taillightL: 'taillightL',
  taillightR: 'taillightR',
  mirrorL: 'mirrorL',
  mirrorR: 'mirrorR',
  wheelFL: 'wheelFL',
  wheelFR: 'wheelFR',
  wheelRL: 'wheelRL',
  wheelRR: 'wheelRR',
};

export function mapVehicleNodes(root: THREE.Object3D): Partial<Record<VehicleNodeRole, THREE.Object3D>> {
  const mapped: Partial<Record<VehicleNodeRole, THREE.Object3D>> = {};
  const roles = Object.keys(VEHICLE_NODE_ALIASES) as VehicleNodeRole[];

  root.traverse((obj) => {
    const name = (obj.name || '').trim();
    if (!name) return;
    for (const role of roles) {
      if (mapped[role]) continue;
      if (VEHICLE_NODE_ALIASES[role].test(name)) {
        mapped[role] = obj;
        break;
      }
    }
  });
  return mapped;
}
