import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as THREE from 'three';
import { getVehicleDef } from '../../catalog';
import { formatPursuitTimer, getMaxPursuitSeconds, PURSUIT_SECONDS_PER_STAR } from '../../policeAI';
import { resolveExternalVehicleUrl } from '../../vehicleModelLoader';
import {
  buildVehicleModularConfig,
  CarjackingSystem,
  createNpcReactionRecord,
  applyFirearmHitToNpc,
  applyVehicleCollisionToNpc,
  stepNpcReaction,
  NPC_CORPSE_DESPAWN_SECONDS,
  NPC_INITIAL_HEALTH,
  MAX_CARJACK_SPEED_MS,
  mapVehicleNodes,
  validateVehicleAsset,
  VehicleComponentManager,
  VehicleDamageManager,
  VehicleDoorManager,
  VehicleWheelManager,
  VehicleSeatManager,
  solveVehicleCollision,
  resolveImpactSide,
} from '../index';

let passed = 0;
function test(name: string, fn: () => void): void {
  try {
    fn();
    passed += 1;
    console.log(`PASS: ${name}`);
  } catch (err) {
    console.error(`FAIL: ${name}`);
    console.error(err);
    process.exitCode = 1;
  }
}

function makeMockModularCarRoot(): THREE.Group {
  const root = new THREE.Group();
  const names = [
    'FrontBumper',
    'RearBumper',
    'Hood',
    'Trunk',
    'DoorHinge_FL',
    'DoorHinge_FR',
    'Door_FL',
    'Door_FR',
    'Windshield',
    'RearWindow',
    'Headlight_L',
    'Headlight_R',
    'Taillight_L',
    'Taillight_R',
    'Mirror_L',
    'Mirror_R',
    'Wheel_FL',
    'Wheel_FR',
    'Wheel_RL',
    'Wheel_RR',
    'SteeringWheel',
    'DriverSeat',
    'PassengerSeat',
  ];
  for (const name of names) {
    const obj = name.startsWith('DoorHinge_') ? new THREE.Group() : new THREE.Mesh();
    obj.name = name;
    root.add(obj);
  }
  return root;
}

// 1. Vehicle modular configs across categories
test('Vehicle configurations cover sedans, motorcycles, buses, trucks, and police', () => {
  const sedan = buildVehicleModularConfig(getVehicleDef('civic_sedan'));
  const bike = buildVehicleModularConfig({
    id: 'test_bike', name: 'Sports Bike', category: 'Sports Bike', topSpeedKmh: 210, acceleration: 12, braking: 18, handling: 1.2, maxHealth: 80, price: 5000, engineStyle: 'bike', color: 0xff0000,
  } as never);
  const bus = buildVehicleModularConfig({
    id: 'test_bus', name: 'City Bus', category: 'Bus', topSpeedKmh: 95, acceleration: 4, braking: 12, handling: 0.7, maxHealth: 240, price: 30000, engineStyle: 'truck', color: 0x0088ff,
  } as never);
  const truck = buildVehicleModularConfig({
    id: 'test_truck', name: 'Cargo Truck', category: 'Truck', topSpeedKmh: 105, acceleration: 4.5, braking: 13, handling: 0.75, maxHealth: 220, price: 25000, engineStyle: 'truck', color: 0x885522,
  } as never);
  const police = buildVehicleModularConfig({
    id: 'police_car', name: 'Police Interceptor', category: 'Police Vehicle', topSpeedKmh: 195, acceleration: 16, braking: 28, handling: 1.15, maxHealth: 220, price: 0, engineStyle: 'car', color: 0xffffff,
  } as never);

  assert.equal(bike.isTwoWheeler, true);
  assert.equal(bike.hasSteeringWheel, false);
  assert.equal(police.archCategory, 'police');
  assert.ok(bike.massKg < sedan.massKg);
  assert.ok(police.massKg > sedan.massKg);
  assert.ok(truck.massKg > sedan.massKg);
  assert.ok(bus.massKg > truck.massKg);
  assert.ok(sedan.seatAnchors.some((s) => s.id === 'driver'));
  assert.ok(bike.seatAnchors.some((s) => s.id === 'rider'));
  assert.ok(bus.doorHinges.length >= 2);
});

// 2. Node mapping & honest asset validation
test('Node mapper and asset validator detect full modular car rig and partial rigs honestly', () => {
  const fullCar = makeMockModularCarRoot();
  const mapped = mapVehicleNodes(fullCar);
  assert.ok(mapped.frontBumper);
  assert.ok(mapped.doorFL);
  assert.ok(mapped.wheelFL);
  assert.ok(mapped.steeringWheel);

  const report = validateVehicleAsset(fullCar, false);
  assert.equal(report.isModular, true);
  assert.equal(report.isDamageReady, true);
  assert.equal(report.wheelCount, 4);
  assert.equal(report.doorCount, 2);
  assert.equal(report.hasSeats, true);
  assert.equal(report.hasSteeringWheel, true);

  const emptyRig = new THREE.Group();
  const badReport = validateVehicleAsset(emptyRig, false);
  assert.equal(badReport.isModular, false);
  assert.equal(badReport.isDamageReady, false);
  assert.ok(badReport.missingCriticalRoles.length > 0);
});

// 3. Seat anchor positions & driver exit world coordinates
test('Seat manager spawns driver occupant and computes rotated exit world coordinates', () => {
  const carDef = {
    id: 'test_sedan', name: 'Sedan', category: 'Sedan', topSpeedKmh: 160, acceleration: 8, braking: 16, handling: 1, maxHealth: 100, price: 8000, engineStyle: 'car', color: 0xffffff,
  } as never;
  const carCfg = buildVehicleModularConfig(carDef);
  const root = new THREE.Group();
  const seats = new VehicleSeatManager(root, carCfg);
  seats.spawnDefaultOccupants(false, 1, true);
  assert.equal(seats.hasDriver(), true);
  assert.equal(seats.getOccupantCount(), 2);

  const exit0 = seats.getDriverExitWorldPos(10, 20, 0);
  assert.ok(exit0.x < 10); // driver door on left side (-X) at heading 0
  assert.ok(Math.hypot(exit0.x - 10, exit0.z - 20) > 1.2);

  const exitRot = seats.getDriverExitWorldPos(10, 20, Math.PI / 2);
  assert.ok(exitRot.z > 20); // rotated 90 deg counter-clockwise -> left side moves toward +Z

  const removed = seats.removeDriver();
  assert.ok(removed);
  assert.equal(seats.hasDriver(), false);
  seats.dispose();

  const bikeCfg = buildVehicleModularConfig({
    id: 'test_bike', name: 'Bike', category: 'Sports Bike', topSpeedKmh: 210, acceleration: 12, braking: 18, handling: 1.2, maxHealth: 80, price: 5000, engineStyle: 'bike', color: 0xff0000,
  } as never);
  const bikeSeats = new VehicleSeatManager(new THREE.Group(), bikeCfg);
  bikeSeats.spawnDefaultOccupants(false, 2, true);
  assert.equal(bikeSeats.getOccupantCount(), 2);
  bikeSeats.dispose();
});

// 4. Door hinge manager smooth open/close around true hinge pivot
test('Door manager swings left and right hinges outward and closes back to 0', () => {
  const hingeL = new THREE.Group();
  const hingeR = new THREE.Group();
  const dm = new VehicleDoorManager();
  dm.registerDoor('doorFL', hingeL, 'left', 1.15);
  dm.registerDoor('doorFR', hingeR, 'right', 1.15);

  dm.setDoorOpen('doorFL', true);
  dm.setDoorOpen('doorFR', true);
  for (let i = 0; i < 60; i++) dm.update(0.05);
  assert.ok(hingeL.rotation.y < -0.9);
  assert.ok(hingeR.rotation.y > 0.9);
  assert.equal(dm.isDoorOpen('doorFL'), true);

  dm.closeAll();
  for (let i = 0; i < 80; i++) dm.update(0.05);
  assert.ok(Math.abs(hingeL.rotation.y) < 0.05);
  assert.ok(Math.abs(hingeR.rotation.y) < 0.05);
});

// 5. Wheel manager spin, steering, suspension & wobble on damaged wheel
test('Wheel manager spins, steers front axle, and wobbles damaged wheel', () => {
  const wheels = [new THREE.Group(), new THREE.Group(), new THREE.Group(), new THREE.Group()];
  const steer = [new THREE.Group(), new THREE.Group()];
  const wm = new VehicleWheelManager(wheels, steer, 0.36);

  wm.update({ speed: 12, steerAngle: 0.35, dt: 0.1, damagedWheelMask: [true, false, false, false], suspensionOffset: 0.02 });
  assert.ok(wheels[0].rotation.x < 0);
  assert.equal(steer[0].rotation.y, 0.35);
  assert.ok(wheels[0].position.y > 0);
  assert.equal(wheels[1].rotation.z, 0);
});

// 6. Vehicle collision solver (mass ratio, impulse, localized side, stability clamps)
test('Vehicle collision solver respects mass ratio and clamps yaw kicks', () => {
  const carA = { x: 0, z: 0, heading: 0, speed: 20, massKg: 1480, width: 1.9, length: 4.4 };
  const truckB = { x: 0.05, z: -2.2, heading: 0, speed: 0, massKg: 8200, width: 2.45, length: 7.6 };

  const res = solveVehicleCollision(carA, truckB);
  assert.ok(res);
  assert.equal(res.collided, true);
  assert.ok(res.overlap > 0);
  assert.ok(res.impulseA > res.impulseB); // lighter car absorbs greater velocity change
  assert.ok(res.massRatioForA > res.massRatioForB);
  assert.ok(Math.abs(res.yawKickA) <= 0.22);
  assert.ok(Math.abs(res.yawKickB) <= 0.22);
  assert.equal(resolveImpactSide(0, 0, 1), 'front');
  assert.equal(resolveImpactSide(0, 0, -1), 'rear');
});

// 7. Localized component damage, detachment, glass/light breaks, and critical failure
test('VehicleDamageManager handles localized impact, detachment, smoke/fire, and critical shutdown', () => {
  const cfg = buildVehicleModularConfig({
    id: 'test_sedan', name: 'Sedan', category: 'Sedan', topSpeedKmh: 160, acceleration: 8, braking: 16, handling: 1, maxHealth: 100, price: 8000, engineStyle: 'car', color: 0xffffff,
  } as never);
  const dmg = new VehicleDamageManager(cfg);

  assert.equal(dmg.tier, 'pristine');
  const first = dmg.applyImpact('front', 14, 1.0);
  assert.ok(first.totalDamagePct > 0);
  assert.ok(dmg.getComponentPct('frontBumper') > dmg.getComponentPct('rearBumper'));
  assert.ok(dmg.getComponentPct('rearBumper') === 0);

  // Heavy repeated front impacts shatter lights/glass and detach bumper
  const detached = new Set<string>(first.newlyDetached);
  const brokenLights = new Set<string>(first.brokenLights);
  for (let i = 0; i < 6; i++) {
    const r = dmg.applyImpact('front', 24, 1.2, 20);
    for (const d of r.newlyDetached) detached.add(d);
    for (const l of r.brokenLights) brokenLights.add(l);
  }

  assert.ok(detached.has('frontBumper'));
  assert.ok(brokenLights.has('headlightL') || brokenLights.has('headlightR'));
  assert.equal(dmg.tier, 'critical');

  const perf = dmg.getPerformanceMultipliers();
  assert.equal(perf.isDrivable, false);
  assert.equal(perf.speedMult, 0);
  assert.equal(perf.emitSmoke, true);
  assert.equal(perf.emitFire, true);
});

// 8. Carjacking sequence phases & speed cap
test('CarjackingSystem enforces max speed cap and sequences occupied car & motorcycle correctly', () => {
  const cj = new CarjackingSystem();
  assert.equal(cj.canStart(MAX_CARJACK_SPEED_MS + 1), false);
  assert.equal(cj.start({
    vehicleId: 'fast_car', vehicleSpeedMs: 18, isOccupied: true, isTwoWheeler: false,
    playerX: 0, playerZ: 0, doorX: 1, doorZ: 1,
  }), false);

  // Occupied car full sequence
  assert.equal(cj.start({
    vehicleId: 'civ_1', vehicleSpeedMs: 3, isOccupied: true, isTwoWheeler: false,
    playerX: 0, playerZ: 0, doorX: 1, doorZ: 0,
  }), true);

  let openedDoor = false;
  let pulledDriver = false;
  let closedDoor = false;
  let finished: string | null = null;
  for (let i = 0; i < 120 && !finished; i++) {
    const step = cj.update(0.05);
    if (step.shouldOpenDoor) openedDoor = true;
    if (step.shouldPullDriver) pulledDriver = true;
    if (step.shouldCloseDoor) closedDoor = true;
    if (step.finishedVehicleId) finished = step.finishedVehicleId;
  }
  assert.equal(openedDoor, true);
  assert.equal(pulledDriver, true);
  assert.equal(closedDoor, true);
  assert.equal(finished, 'civ_1');

  // Parked car skips pulling driver
  assert.equal(cj.start({
    vehicleId: 'parked_1', vehicleSpeedMs: 0, isOccupied: false, isTwoWheeler: false,
    playerX: 0, playerZ: 0, doorX: 1, doorZ: 0,
  }), true);
  let parkedPull = false;
  let parkedFinish: string | null = null;
  for (let i = 0; i < 120 && !parkedFinish; i++) {
    const step = cj.update(0.05);
    if (step.shouldPullDriver) parkedPull = true;
    if (step.finishedVehicleId) parkedFinish = step.finishedVehicleId;
  }
  assert.equal(parkedPull, false);
  assert.equal(parkedFinish, 'parked_1');

  // Motorcycle skips doors
  assert.equal(cj.start({
    vehicleId: 'bike_1', vehicleSpeedMs: 2, isOccupied: true, isTwoWheeler: true,
    playerX: 0, playerZ: 0, doorX: 0.5, doorZ: 0,
  }), true);
  let bikeDoor = false;
  let bikePull = false;
  let bikeFinish: string | null = null;
  for (let i = 0; i < 120 && !bikeFinish; i++) {
    const step = cj.update(0.05);
    if (step.shouldOpenDoor || step.shouldCloseDoor) bikeDoor = true;
    if (step.shouldPullDriver) bikePull = true;
    if (step.finishedVehicleId) bikeFinish = step.finishedVehicleId;
  }
  assert.equal(bikeDoor, false);
  assert.equal(bikePull, true);
  assert.equal(bikeFinish, 'bike_1');
});

// 9. NPC firearm hits: 100 HP, dedup, 1st hit flee, 2nd hit dead, 20s despawn, triggersWanted=true
test('NPC firearm rule: 100 HP, duplicate ignored, 1st hit flee, 2nd hit dead, never reverts, 20s despawn', () => {
  const rec = createNpcReactionRecord('walking');
  assert.equal(rec.hp, NPC_INITIAL_HEALTH);

  const hit1 = applyFirearmHitToNpc(rec, 'proj_1');
  assert.equal(hit1.accepted, true);
  assert.equal(hit1.died, false);
  assert.equal(hit1.flee, true);
  assert.equal(hit1.newState, 'running_away');
  assert.equal(hit1.triggersWanted, true);

  // Duplicate projectile ID must NOT double-hit
  const dup = applyFirearmHitToNpc(rec, 'proj_1');
  assert.equal(dup.accepted, false);
  assert.equal(rec.lifeState, 'running_away');

  // 2nd distinct bullet is ALWAYS fatal
  const hit2 = applyFirearmHitToNpc(rec, 'proj_2');
  assert.equal(hit2.accepted, true);
  assert.equal(hit2.died, true);
  assert.equal(hit2.newState, 'dead');
  assert.equal(hit2.newHealth, 0);
  assert.equal(hit2.corpseTimerSec, NPC_CORPSE_DESPAWN_SECONDS);
  assert.equal(hit2.triggersWanted, true);

  // Further bullets never revert dead NPC back to injured
  const hit3 = applyFirearmHitToNpc(rec, 'proj_3');
  assert.equal(hit3.accepted, false);
  assert.equal(rec.lifeState, 'dead');

  // Corpse remains for 19.5s, despawns at 20s
  assert.equal(NPC_CORPSE_DESPAWN_SECONDS, 20);
  assert.equal(stepNpcReaction(rec, 19.5).shouldDespawn, false);
  assert.equal(stepNpcReaction(rec, 1.0).shouldDespawn, true);
  assert.equal(rec.lifeState, 'despawned');
});

// 10. CRITICAL RULE: Vehicle-caused NPC death NEVER increases wanted level
test('Vehicle-caused NPC collision & death NEVER trigger wanted level and despawn after 20s', () => {
  const minor = createNpcReactionRecord('walking');
  const minorOut = applyVehicleCollisionToNpc(minor, 4.0);
  assert.equal(minorOut.accepted, true);
  assert.equal(minorOut.died, false);
  assert.equal(minorOut.newState, 'falling');
  assert.equal(minorOut.triggersWanted, false);

  const fatal = createNpcReactionRecord('walking');
  const fatalOut = applyVehicleCollisionToNpc(fatal, 14.0);
  assert.equal(fatalOut.accepted, true);
  assert.equal(fatalOut.died, true);
  assert.equal(fatalOut.newState, 'dead');
  assert.equal(fatalOut.newHealth, 0);
  assert.equal(fatalOut.triggersWanted, false);
  assert.equal(fatalOut.corpseTimerSec, NPC_CORPSE_DESPAWN_SECONDS);

  assert.equal(stepNpcReaction(fatal, 19.5).shouldDespawn, false);
  assert.equal(stepNpcReaction(fatal, 1.0).shouldDespawn, true);
});

// 11. Strict 5-minute-per-star pursuit timer
test('Pursuit timer is strictly 300 seconds (5 minutes) per wanted star', () => {
  assert.equal(PURSUIT_SECONDS_PER_STAR, 300);
  assert.equal(getMaxPursuitSeconds(0), 0);
  assert.equal(getMaxPursuitSeconds(1), 300);
  assert.equal(getMaxPursuitSeconds(2), 600);
  assert.equal(getMaxPursuitSeconds(3), 900);
  assert.equal(getMaxPursuitSeconds(4), 1200);
  assert.equal(getMaxPursuitSeconds(5), 1500);
  assert.equal(getMaxPursuitSeconds(9), 1500); // clamped to 5 stars

  assert.equal(formatPursuitTimer(300), '05:00');
  assert.equal(formatPursuitTimer(600), '10:00');
  assert.equal(formatPursuitTimer(1500), '25:00');
  assert.equal(formatPursuitTimer(65), '01:05');
  assert.equal(formatPursuitTimer(0), '00:00');
});

// 12. drivable_car.glb and drivable_plane.glb staged parity + required node names
test('drivable_car.glb and drivable_plane.glb are staged with exact parity and required nodes', () => {
  const carRoot = fs.readFileSync('drivable_car.glb');
  const carStaged = fs.readFileSync('public/models/drivable_car.glb');
  assert.equal(carStaged.length, carRoot.length);
  assert.equal(carStaged.equals(carRoot), true);

  const carJsonLen = carStaged.readUInt32LE(12);
  const carGltf = JSON.parse(carStaged.subarray(20, 20 + carJsonLen).toString('utf8'));
  const carNodes = new Set<string>((carGltf.nodes ?? []).map((n: { name?: string }) => n.name ?? ''));
  for (const req of [
    'Hinge_Door_L',
    'Hinge_Door_RL',
    'Hinge_Door_R',
    'Hinge_Door_RR',
    'Steer_FL',
    'Steer_FR',
    'Wheel_FL',
    'Wheel_FR',
    'Wheel_RL',
    'Wheel_RR',
    'SteeringWheel',
    'Seat_Driver',
    'Seat_Passenger',
    'Exit_Driver',
  ]) {
    assert.ok(carNodes.has(req), `Missing ${req} in drivable_car.glb`);
  }

  const planeRoot = fs.readFileSync('drivable_plane.glb');
  const planeStaged = fs.readFileSync('public/models/drivable_plane.glb');
  assert.equal(planeStaged.length, planeRoot.length);
  assert.equal(planeStaged.equals(planeRoot), true);

  const planeJsonLen = planeStaged.readUInt32LE(12);
  const planeGltf = JSON.parse(planeStaged.subarray(20, 20 + planeJsonLen).toString('utf8'));
  const planeNodes = new Set<string>((planeGltf.nodes ?? []).map((n: { name?: string }) => n.name ?? ''));
  for (const req of ['Wheel_L', 'Wheel_R', 'Wheel_Nose', 'Propeller', 'Seat_Pilot', 'Exit_Pilot']) {
    assert.ok(planeNodes.has(req), `Missing ${req} in drivable_plane.glb`);
  }

  assert.equal(resolveExternalVehicleUrl(getVehicleDef('city_sedan')), '/models/drivable_car.glb');
  assert.equal(resolveExternalVehicleUrl(getVehicleDef('thar_suv')), '/models/drivable_car.glb');
  assert.equal(resolveExternalVehicleUrl(getVehicleDef('sky_plane')), '/models/drivable_plane.glb');
});

// 13. Front and rear doors (Hinge_Door_L, Hinge_Door_RL, Hinge_Door_R, Hinge_Door_RR) open in opposite Y directions
test('VehicleComponentManager binds front & rear Hinge_Door_* nodes with opposite Y swing', () => {
  const root = new THREE.Group();
  const hingeL = new THREE.Group();
  hingeL.name = 'Hinge_Door_L';
  const hingeRL = new THREE.Group();
  hingeRL.name = 'Hinge_Door_RL';
  const hingeR = new THREE.Group();
  hingeR.name = 'Hinge_Door_R';
  const hingeRR = new THREE.Group();
  hingeRR.name = 'Hinge_Door_RR';
  const steering = new THREE.Group();
  steering.name = 'SteeringWheel';
  root.add(hingeL, hingeRL, hingeR, hingeRR, steering);

  const cfg = buildVehicleModularConfig(getVehicleDef('city_sedan'));
  const comp = new VehicleComponentManager(root, cfg);
  assert.equal(comp.doors.hasDoor('doorFL'), true);
  assert.equal(comp.doors.hasDoor('doorRL'), true);
  assert.equal(comp.doors.hasDoor('doorFR'), true);
  assert.equal(comp.doors.hasDoor('doorRR'), true);
  assert.equal(comp.steeringWheel, steering);

  comp.doors.setAllDoorsOpen(true);
  for (let i = 0; i < 60; i++) comp.update(0.05);

  // Left doors negative Y, right doors positive Y (strictly opposite directions)
  assert.ok(hingeL.rotation.y < -0.9, `Expected Hinge_Door_L < -0.9, got ${hingeL.rotation.y}`);
  assert.ok(hingeRL.rotation.y < -0.8, `Expected Hinge_Door_RL < -0.8, got ${hingeRL.rotation.y}`);
  assert.ok(hingeR.rotation.y > 0.9, `Expected Hinge_Door_R > 0.9, got ${hingeR.rotation.y}`);
  assert.ok(hingeRR.rotation.y > 0.8, `Expected Hinge_Door_RR > 0.8, got ${hingeRR.rotation.y}`);
  assert.ok(Math.sign(hingeL.rotation.y) === -Math.sign(hingeR.rotation.y));
  assert.ok(Math.sign(hingeRL.rotation.y) === -Math.sign(hingeRR.rotation.y));

  comp.doors.closeAll();
  for (let i = 0; i < 80; i++) comp.update(0.05);
  assert.ok(Math.abs(hingeL.rotation.y) < 0.05);
  assert.ok(Math.abs(hingeRL.rotation.y) < 0.05);
  assert.ok(Math.abs(hingeR.rotation.y) < 0.05);
  assert.ok(Math.abs(hingeRR.rotation.y) < 0.05);
});

// 14. Seat and Exit anchors read from live GLB Seat_* / Exit_* nodes even when scaled & shifted
test('VehicleSeatManager reads Seat_* and Exit_* nodes instead of hardcoded fallback offsets', () => {
  const vehRoot = new THREE.Group();
  const wrapper = new THREE.Group();
  // Simulate uniform scaling & vertical centering inside model wrapper
  wrapper.scale.setScalar(0.9);
  wrapper.position.set(0, 0.1, 0);

  const seatDriver = new THREE.Object3D();
  seatDriver.name = 'Seat_Driver';
  seatDriver.position.set(-0.45, 0.92, 0.02);
  const seatPassenger = new THREE.Object3D();
  seatPassenger.name = 'Seat_Passenger';
  seatPassenger.position.set(0.45, 0.92, 0.02);
  const exitDriver = new THREE.Object3D();
  exitDriver.name = 'Exit_Driver';
  exitDriver.position.set(-1.9, 0, 0);

  wrapper.add(seatDriver, seatPassenger, exitDriver);
  vehRoot.add(wrapper);

  const cfg = buildVehicleModularConfig(getVehicleDef('city_sedan'));
  const seats = new VehicleSeatManager(vehRoot, cfg);
  seats.syncAnchorsFromHierarchy(wrapper);

  assert.equal(seats.hasSeatNode('driver'), true);
  assert.equal(seats.hasSeatNode('passenger_front'), true);
  assert.equal(seats.hasExitNode('driver'), true);

  const [dx, dy, dz] = seats.getSeatLocalPos('driver');
  assert.ok(Math.abs(dx - -0.45 * 0.9) < 1e-4);
  assert.ok(Math.abs(dy - (0.92 * 0.9 + 0.1)) < 1e-4);
  assert.ok(Math.abs(dz - 0.02 * 0.9) < 1e-4);

  const exit0 = seats.getDriverExitWorldPos(10, 20, 0);
  assert.ok(Math.abs(exit0.x - (10 - 1.9 * 0.9)) < 1e-4);
  assert.ok(Math.abs(exit0.z - 20) < 1e-4);
  seats.dispose();

  // Plane pilot seat/exit nodes
  const planeRoot = new THREE.Group();
  const seatPilot = new THREE.Object3D();
  seatPilot.name = 'Seat_Pilot';
  seatPilot.position.set(-0.27, 1.4, -0.5);
  const exitPilot = new THREE.Object3D();
  exitPilot.name = 'Exit_Pilot';
  exitPilot.position.set(-2.0, 0, -0.5);
  planeRoot.add(seatPilot, exitPilot);

  const planeCfg = buildVehicleModularConfig(getVehicleDef('sky_plane'));
  const planeSeats = new VehicleSeatManager(planeRoot, planeCfg);
  const [px, py, pz] = planeSeats.getSeatLocalPos('driver');
  assert.ok(Math.abs(px - -0.27) < 1e-4);
  assert.ok(Math.abs(py - 1.4) < 1e-4);
  assert.ok(Math.abs(pz - -0.5) < 1e-4);
  const pExit = planeSeats.getDriverExitWorldPos(0, 0, 0);
  assert.ok(Math.abs(pExit.x - -2.0) < 1e-4);
  assert.ok(Math.abs(pExit.z - -0.5) < 1e-4);
  planeSeats.dispose();
});

console.log(`\nALL TESTS SUMMARY: ${passed} passed.`);
