import * as THREE from 'three';
import { getVehicleDef } from './catalog';
import { NPC_POLICE_ROSTER, NPC_RESPAWN_AFTER_DEATH_SEC, NpcActor, NpcModelPool } from './npc';
import type { PoliceAlertState, RadarDot } from './types';
import { applyExternalVehicleModel } from './vehicleModelLoader';
import { buildDrivableVehicle, type DrivableVehicleRig } from './vehicleBuilder';
import { buildVehicleModularConfig, VehicleDoorManager, VehicleSeatManager } from './vehicles';

export interface PoliceDamageTarget {
  id: string;
  kind: 'ground' | 'heli' | 'officer';
  x: number;
  y: number;
  z: number;
  radius: number;
}

export interface PoliceUpdateOptions {
  dt: number;
  elapsed: number;
  px: number;
  py: number;
  pz: number;
  pSpeed: number;
  inVehicle: boolean;
  activeVehicleId?: string;
  checkCollision: (x: number, z: number, r: number, y?: number) => boolean;
  onPlayerDamage: (amount: number, msg?: string) => void;
  onStarDecay: (newLvl: number) => void;
  onEscaped: () => void;
}

export type OfficerCombatState =
  | 'exiting_vehicle'
  | 'advancing'
  | 'taking_cover'
  | 'aiming_firing'
  | 'reloading'
  | 'returning_to_vehicle';

interface GroundUnit {
  id: string;
  isArmy: boolean;
  rig: DrivableVehicleRig;
  seats: VehicleSeatManager;
  doors: VehicleDoorManager;
  x: number;
  y: number;
  z: number;
  heading: number;
  speed: number;
  hp: number;
  maxHp: number;
  fireCooldown: number;
  sirenPhase: number;
  radius: number;
  officerDeployed: boolean;
  stopTimer: number;
}

interface OnFootOfficer {
  id: string;
  isArmy: boolean;
  unitId: string;
  actor: NpcActor;
  x: number;
  z: number;
  heading: number;
  hp: number;
  dead: boolean;
  deadTimer: number;
  state: OfficerCombatState;
  stateTimer: number;
  ammo: number;
  fireCooldown: number;
  coverX: number;
  coverZ: number;
}

interface HeliUnit {
  id: string;
  isArmy: boolean;
  rig: DrivableVehicleRig;
  spotCone: THREE.Mesh;
  x: number;
  y: number;
  z: number;
  orbitAngle: number;
  orbitDir: 1 | -1;
  orbitRadius: number;
  altitude: number;
  hp: number;
  fireCooldown: number;
  radius: number;
}

interface RoadblockUnit {
  group: THREE.Group;
  x: number;
  z: number;
  heading: number;
}

/** Explicit design rule: EXACTLY 5 minutes (300 seconds) maximum pursuit per wanted star. */
export const PURSUIT_SECONDS_PER_STAR = 300;

export function getMaxPursuitSeconds(wantedStars: number): number {
  const clamped = Math.max(0, Math.min(5, Math.floor(wantedStars)));
  return clamped * PURSUIT_SECONDS_PER_STAR;
}

export function formatPursuitTimer(seconds: number): string {
  const s = Math.max(0, Math.ceil(seconds));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${String(m).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
}

export class PoliceAIManager {
  private scene: THREE.Scene;
  private shadowTex?: THREE.Texture;

  public wantedLevel = 0;
  /** Remaining seconds on the strict 5-minute-per-star pursuit countdown. */
  public wantedCooldown = 0;
  public pursuitMaxSeconds = 0;
  public policeChasing = false;
  public policeState: PoliceAlertState = 'clear';
  public heliNearby = false;

  private groundUnits: GroundUnit[] = [];
  private officers: OnFootOfficer[] = [];
  private heliUnits: HeliUnit[] = [];
  private roadblocks: RoadblockUnit[] = [];

  private nextUnitId = 1;
  private lastSeenX = 0;
  private lastSeenZ = 0;
  private spawnTimer = 0;
  private roadblockSpawnedForLevel = 0;

  private sharedGeos: THREE.BufferGeometry[] = [];
  private sharedMats: THREE.Material[] = [];

  private npcPool: NpcModelPool;

  constructor(scene: THREE.Scene, shadowTex?: THREE.Texture) {
    this.scene = scene;
    this.shadowTex = shadowTex;
    this.npcPool = NpcModelPool.getShared(shadowTex);
  }

  public getPursuitRemainingSec(): number {
    return this.wantedLevel > 0 ? Math.max(0, this.wantedCooldown) : 0;
  }

  public getPursuitMaxSec(): number {
    return this.wantedLevel > 0 ? Math.max(1, this.pursuitMaxSeconds || getMaxPursuitSeconds(this.wantedLevel)) : 0;
  }

  public getEscapePct(): number {
    if (this.wantedLevel <= 0) return 0;
    const total = this.getPursuitMaxSec();
    return Math.max(0, Math.min(100, ((total - this.wantedCooldown) / total) * 100));
  }

  public getActiveCounts(): { ground: number; helis: number; officers: number; army: boolean } {
    return {
      ground: this.groundUnits.length,
      helis: this.heliUnits.length,
      officers: this.officers.filter((o) => !o.dead).length,
      army: this.wantedLevel >= 5 || this.groundUnits.some((u) => u.isArmy) || this.heliUnits.some((h) => h.isArmy),
    };
  }

  public getNearestPoliceDist(px: number, pz: number): number | null {
    let best = Infinity;
    for (const u of this.groundUnits) best = Math.min(best, Math.hypot(u.x - px, u.z - pz));
    for (const o of this.officers) {
      if (o.dead) continue;
      best = Math.min(best, Math.hypot(o.x - px, o.z - pz));
    }
    for (const h of this.heliUnits) best = Math.min(best, Math.hypot(h.x - px, h.z - pz));
    return Number.isFinite(best) ? Math.round(best) : null;
  }

  public reportDisturbance(px: number, pz: number, minLevel: number): boolean {
    const clamped = Math.max(0, Math.min(5, Math.floor(minLevel)));
    this.lastSeenX = px;
    this.lastSeenZ = pz;
    const prev = this.wantedLevel;
    if (clamped > this.wantedLevel) {
      this.wantedLevel = clamped;
      this.pursuitMaxSeconds = getMaxPursuitSeconds(this.wantedLevel);
      this.wantedCooldown = this.pursuitMaxSeconds;
    } else if (this.wantedLevel > 0 && this.wantedCooldown <= 0) {
      this.pursuitMaxSeconds = getMaxPursuitSeconds(this.wantedLevel);
      this.wantedCooldown = this.pursuitMaxSeconds;
    }
    if (this.wantedLevel > 0) {
      this.policeChasing = true;
      this.policeState = 'pursuit';
    }
    return this.wantedLevel > prev;
  }

  public setWantedLevel(lvl: number, px: number, pz: number): void {
    const clamped = Math.max(0, Math.min(5, Math.floor(lvl)));
    this.wantedLevel = clamped;
    this.lastSeenX = px;
    this.lastSeenZ = pz;
    if (clamped === 0) {
      this.wantedCooldown = 0;
      this.pursuitMaxSeconds = 0;
      this.policeChasing = false;
      this.policeState = 'clear';
      this.heliNearby = false;
      this.clearAllUnits();
    } else {
      this.pursuitMaxSeconds = getMaxPursuitSeconds(clamped);
      this.wantedCooldown = this.pursuitMaxSeconds;
      this.policeChasing = true;
      this.policeState = 'pursuit';
      this.syncUnitCounts(px, pz);
    }
  }

  public getDamageTargets(): PoliceDamageTarget[] {
    const targets: PoliceDamageTarget[] = [];
    for (const u of this.groundUnits) {
      targets.push({ id: u.id, kind: 'ground', x: u.x, y: u.y, z: u.z, radius: u.radius });
    }
    for (const o of this.officers) {
      if (o.dead) continue;
      targets.push({ id: o.id, kind: 'officer', x: o.x, y: 0, z: o.z, radius: 0.9 });
    }
    for (const h of this.heliUnits) {
      targets.push({ id: h.id, kind: 'heli', x: h.x, y: h.y, z: h.z, radius: h.radius });
    }
    return targets;
  }

  public damageUnit(id: string, amount: number): boolean {
    const oIdx = this.officers.findIndex((o) => o.id === id);
    if (oIdx !== -1) {
      const o = this.officers[oIdx];
      if (o.dead) return false;
      o.hp -= amount;
      if (o.hp <= 0) {
        o.dead = true;
        o.deadTimer = NPC_RESPAWN_AFTER_DEATH_SEC;
        o.actor.triggerDeath();
        return true;
      }
      o.actor.triggerHitReact();
      return false;
    }

    const gIdx = this.groundUnits.findIndex((u) => u.id === id);
    if (gIdx !== -1) {
      const u = this.groundUnits[gIdx];
      u.hp -= amount;
      if (u.hp <= 0) {
        this.scene.remove(u.rig.root);
        u.seats.dispose();
        u.rig.dispose();
        this.groundUnits.splice(gIdx, 1);
        return true;
      }
      return false;
    }

    const hIdx = this.heliUnits.findIndex((h) => h.id === id);
    if (hIdx !== -1) {
      const h = this.heliUnits[hIdx];
      h.hp -= amount;
      if (h.hp <= 0) {
        this.scene.remove(h.rig.root);
        this.scene.remove(h.spotCone);
        h.rig.dispose();
        this.heliUnits.splice(hIdx, 1);
        return true;
      }
      return false;
    }

    return false;
  }

  public pushRadarDots(dots: RadarDot[]): void {
    for (const u of this.groundUnits) {
      dots.push({
        x: u.x,
        z: u.z,
        type: u.isArmy ? 'army' : 'police',
        color: u.isArmy ? '#84cc16' : '#3b82f6',
      });
    }
    for (const o of this.officers) {
      if (o.dead) continue;
      dots.push({
        x: o.x,
        z: o.z,
        type: o.isArmy ? 'army' : 'police',
        color: o.isArmy ? '#a3e635' : '#60a5fa',
      });
    }
    for (const h of this.heliUnits) {
      dots.push({
        x: h.x,
        z: h.z,
        type: 'helicopter',
        color: h.isArmy ? '#f97316' : '#ef4444',
      });
    }
    for (const rb of this.roadblocks) {
      dots.push({
        x: rb.x,
        z: rb.z,
        type: 'roadblock',
        color: '#facc15',
      });
    }
  }

  private clearAllUnits(): void {
    for (const u of this.groundUnits) {
      this.scene.remove(u.rig.root);
      u.seats.dispose();
      u.rig.dispose();
    }
    this.groundUnits = [];

    for (const o of this.officers) {
      this.npcPool.release(o.actor);
    }
    this.officers = [];

    for (const h of this.heliUnits) {
      this.scene.remove(h.rig.root);
      this.scene.remove(h.spotCone);
      h.rig.dispose();
    }
    this.heliUnits = [];

    for (const rb of this.roadblocks) {
      this.scene.remove(rb.group);
    }
    this.roadblocks = [];
    this.roadblockSpawnedForLevel = 0;
  }

  private getDesiredGroundCount(): number {
    if (this.wantedLevel <= 0) return 0;
    if (this.wantedLevel === 1) return 2;
    if (this.wantedLevel === 2) return 3;
    if (this.wantedLevel === 3) return 4;
    if (this.wantedLevel === 4) return 5;
    return 6;
  }

  private getDesiredHeliCount(): number {
    if (this.wantedLevel < 4) return 0;
    return this.wantedLevel === 4 ? 1 : 2;
  }

  private hasLineOfSight(
    x1: number,
    z1: number,
    x2: number,
    z2: number,
    checkCollision: (x: number, z: number, r: number, y?: number) => boolean
  ): boolean {
    const dx = x2 - x1;
    const dz = z2 - z1;
    const dist = Math.hypot(dx, dz);
    if (dist < 2.2) return true;
    const steps = Math.min(20, Math.ceil(dist / 3.2));
    for (let i = 1; i < steps; i++) {
      const t = i / steps;
      if (checkCollision(x1 + dx * t, z1 + dz * t, 0.35, 1.2)) {
        return false; // Blocked by solid building or wall!
      }
    }
    return true;
  }

  private spawnGroundUnit(px: number, pz: number): void {
    const isArmy = this.wantedLevel >= 5 && this.groundUnits.filter((u) => u.isArmy).length < 3;
    let defId = 'police_interceptor';
    if (isArmy) {
      defId = Math.random() > 0.4 ? 'army_armoured' : 'army_truck';
    } else if (this.wantedLevel >= 4) {
      defId = Math.random() > 0.45 ? 'police_armoured' : 'police_suv';
    } else if (this.wantedLevel >= 2) {
      defId = Math.random() > 0.5 ? 'police_suv' : 'police_interceptor';
    }

    const def = getVehicleDef(defId);
    const config = buildVehicleModularConfig(def);
    const rig = buildDrivableVehicle(def, {
      isPolice: !isArmy,
      shadowTex: this.shadowTex,
      playerLight: false,
    });
    rig.root.rotation.order = 'YXZ';
    if (!isArmy) {
      applyExternalVehicleModel(rig, def, { isPolice: true });
    }

    const seats = new VehicleSeatManager(rig.root, config, this.npcPool);
    seats.spawnDefaultOccupants(true, this.nextUnitId, this.wantedLevel >= 2);

    const doors = new VehicleDoorManager();
    const hingeFL = rig.root.getObjectByName('DoorHinge_FL');
    if (hingeFL) doors.registerDoor('doorFL', hingeFL, 'left', 1.15);

    const ang = Math.random() * Math.PI * 2;
    const dist = 56 + Math.random() * 28;
    const sx = px + Math.cos(ang) * dist;
    const sz = pz + Math.sin(ang) * dist;
    const heading = Math.atan2(-(px - sx), -(pz - sz));
    rig.root.position.set(sx, 0, sz);
    rig.root.rotation.y = heading;
    this.scene.add(rig.root);

    const hp = isArmy ? 260 : this.wantedLevel >= 4 ? 185 : 120;
    this.groundUnits.push({
      id: `pol_g_${this.nextUnitId++}`,
      isArmy,
      rig,
      seats,
      doors,
      x: sx,
      y: 0,
      z: sz,
      heading,
      speed: 0,
      hp,
      maxHp: hp,
      fireCooldown: 1.5 + Math.random(),
      sirenPhase: Math.random() * Math.PI * 2,
      radius: Math.max(1.8, rig.width * 0.8 + 0.6),
      officerDeployed: false,
      stopTimer: 0,
    });
  }

  private deployOfficerFromUnit(u: GroundUnit, px: number, pz: number): void {
    if (u.officerDeployed || this.officers.filter((o) => !o.dead).length >= Math.min(5, 2 + this.wantedLevel)) return;
    u.officerDeployed = true;
    u.doors.setDoorOpen('doorFL', true);
    const removedDriver = u.seats.removeDriver();

    const exitPos = u.seats.getDriverExitWorldPos(u.x, u.z, u.heading);
    const entry = removedDriver?.rosterEntry ?? NPC_POLICE_ROSTER[this.nextUnitId % NPC_POLICE_ROSTER.length];
    const actor = removedDriver?.actor ?? this.npcPool.acquire(entry);
    actor.setSeated(false);
    const heading = Math.atan2(-(px - exitPos.x), -(pz - exitPos.z));
    actor.root.position.set(exitPos.x, 0, exitPos.z);
    actor.root.rotation.y = heading;
    actor.root.visible = true;
    this.scene.add(actor.root);

    // Pick a slight lateral cover offset near the patrol vehicle
    const sideX = Math.cos(u.heading) * 2.2;
    const sideZ = -Math.sin(u.heading) * 2.2;

    this.officers.push({
      id: `pol_o_${this.nextUnitId++}`,
      isArmy: u.isArmy,
      unitId: u.id,
      actor,
      x: exitPos.x,
      z: exitPos.z,
      heading,
      hp: u.isArmy ? 140 : 100,
      dead: false,
      deadTimer: 0,
      state: 'exiting_vehicle',
      stateTimer: 0.55,
      ammo: 8,
      fireCooldown: 0.9,
      coverX: exitPos.x + sideX,
      coverZ: exitPos.z + sideZ,
    });
  }

  private spawnHeliUnit(px: number, pz: number): void {
    const isArmy = this.wantedLevel >= 5 && this.heliUnits.some((h) => !h.isArmy);
    const def = getVehicleDef(isArmy ? 'army_heli' : 'police_heli');
    const rig = buildDrivableVehicle(def, {
      isPolice: !isArmy,
      playerLight: false,
    });

    const orbitAngle = Math.random() * Math.PI * 2;
    const orbitRadius = 26 + this.heliUnits.length * 10;
    const altitude = 28 + this.heliUnits.length * 7;
    const sx = px + Math.cos(orbitAngle) * orbitRadius;
    const sz = pz + Math.sin(orbitAngle) * orbitRadius;
    rig.root.position.set(sx, altitude, sz);
    this.scene.add(rig.root);

    const coneGeo = new THREE.ConeGeometry(8.5, altitude + 4, 14, 1, true);
    const coneMat = new THREE.MeshBasicMaterial({
      color: isArmy ? 0xffa94d : 0xe0f2fe,
      transparent: true,
      opacity: 0.14,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.sharedGeos.push(coneGeo);
    this.sharedMats.push(coneMat);

    const spotCone = new THREE.Mesh(coneGeo, coneMat);
    spotCone.position.set(sx, altitude / 2, sz);
    this.scene.add(spotCone);

    this.heliUnits.push({
      id: `pol_h_${this.nextUnitId++}`,
      isArmy,
      rig,
      spotCone,
      x: sx,
      y: altitude,
      z: sz,
      orbitAngle,
      orbitDir: Math.random() > 0.5 ? 1 : -1,
      orbitRadius,
      altitude,
      hp: isArmy ? 240 : 165,
      fireCooldown: 2.2,
      radius: 4.2,
    });
  }

  private spawnRoadblocks(px: number, pz: number): void {
    for (const rb of this.roadblocks) {
      this.scene.remove(rb.group);
    }
    this.roadblocks = [];

    const barGeo = new THREE.BoxGeometry(3.8, 1.05, 0.45);
    const barMat = new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.6 });
    const stripeMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.7 });
    const coneGeo = new THREE.ConeGeometry(0.32, 0.85, 8);
    const coneMat = new THREE.MeshStandardMaterial({ color: 0xef4444, roughness: 0.5 });
    this.sharedGeos.push(barGeo, coneGeo);
    this.sharedMats.push(barMat, stripeMat, coneMat);

    const offsets = [
      { x: px + 72, z: pz, heading: Math.PI / 2 },
      { x: px - 72, z: pz, heading: Math.PI / 2 },
      { x: px, z: pz - 76, heading: 0 },
    ];
    for (const off of offsets) {
      const group = new THREE.Group();
      const b1 = new THREE.Mesh(barGeo, barMat);
      b1.position.set(-2.3, 0.52, 0);
      group.add(b1);
      const b2 = new THREE.Mesh(barGeo, stripeMat);
      b2.position.set(2.3, 0.52, 0);
      group.add(b2);
      for (const cx of [-4.5, 0, 4.5]) {
        const cone = new THREE.Mesh(coneGeo, coneMat);
        cone.position.set(cx, 0.42, 0.8);
        group.add(cone);
      }
      group.position.set(off.x, 0, off.z);
      group.rotation.y = off.heading;
      this.scene.add(group);
      this.roadblocks.push({ group, x: off.x, z: off.z, heading: off.heading });
    }
    this.roadblockSpawnedForLevel = this.wantedLevel;
  }

  private syncUnitCounts(px: number, pz: number): void {
    const desiredGround = this.getDesiredGroundCount();
    while (this.groundUnits.length < desiredGround) {
      this.spawnGroundUnit(px, pz);
    }
    const desiredHelis = this.getDesiredHeliCount();
    while (this.heliUnits.length < desiredHelis) {
      this.spawnHeliUnit(px, pz);
    }
    if (this.wantedLevel >= 3 && this.roadblockSpawnedForLevel < 3) {
      this.spawnRoadblocks(px, pz);
    }
  }

  public update(opts: PoliceUpdateOptions): void {
    const { dt, elapsed, px, py, pz, inVehicle, checkCollision, onPlayerDamage, onEscaped } = opts;

    if (this.wantedLevel <= 0) {
      this.policeState = 'clear';
      this.policeChasing = false;
      this.heliNearby = false;
      if (this.groundUnits.length > 0 || this.heliUnits.length > 0 || this.roadblocks.length > 0 || this.officers.length > 0) {
        this.clearAllUnits();
      }
      return;
    }

    // Strict 5-minute-per-star pursuit countdown: terminates pursuit when reaching 0!
    this.wantedCooldown = Math.max(0, this.wantedCooldown - dt);
    if (this.wantedCooldown <= 0) {
      this.wantedLevel = 0;
      this.pursuitMaxSeconds = 0;
      this.policeState = 'clear';
      this.policeChasing = false;
      this.heliNearby = false;
      this.clearAllUnits();
      onEscaped();
      return;
    }

    this.spawnTimer += dt;
    if (this.spawnTimer >= 2.2) {
      this.spawnTimer = 0;
      this.syncUnitCounts(px, pz);
    }

    let playerSpotted = false;
    let nearestHeliDist = Infinity;

    // Update ground pursuit vehicles (with officer exit deployment!)
    for (const u of this.groundUnits) {
      const dx = px - u.x;
      const dz = pz - u.z;
      const dist = Math.hypot(dx, dz);

      if (dist < 64) {
        playerSpotted = true;
        this.lastSeenX = px;
        this.lastSeenZ = pz;
      }

      if (dist > 155) {
        const ang = Math.random() * Math.PI * 2;
        u.x = px + Math.cos(ang) * 76;
        u.z = pz + Math.sin(ang) * 76;
        u.officerDeployed = false;
        u.stopTimer = 0;
        u.doors.closeAll();
      }

      const shouldHoldPosition = u.officerDeployed || (!inVehicle && dist < 24 && this.wantedLevel >= 1);
      if (shouldHoldPosition) {
        u.speed += (0 - u.speed) * Math.min(1, dt * 4.5);
        u.stopTimer += dt;
        if (!u.officerDeployed && u.stopTimer > 0.65 && Math.abs(u.speed) < 2.2) {
          this.deployOfficerFromUnit(u, px, pz);
        }
      } else {
        u.stopTimer = 0;
        const targetX = playerSpotted ? px : this.lastSeenX;
        const targetZ = playerSpotted ? pz : this.lastSeenZ;
        const tdx = targetX - u.x;
        const tdz = targetZ - u.z;
        const tDist = Math.hypot(tdx, tdz);

        const desiredHeading = Math.atan2(-tdx, -tdz);
        let diff = desiredHeading - u.heading;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        u.heading += Math.max(-2.4 * dt, Math.min(2.4 * dt, diff * 3.0 * dt));

        const maxSpd = u.isArmy ? 22 : Math.min(28, 16 + this.wantedLevel * 2.2);
        const desiredSpd = tDist > 16 ? maxSpd : Math.max(0, tDist - 10);
        u.speed += (desiredSpd - u.speed) * Math.min(1, dt * 2.8);
      }

      const nx = u.x - Math.sin(u.heading) * u.speed * dt;
      const nz = u.z - Math.cos(u.heading) * u.speed * dt;
      if (!checkCollision(nx, nz, u.radius * 0.72, 0.8)) {
        u.x = nx;
        u.z = nz;
      } else {
        u.heading += (u.sirenPhase > Math.PI ? 1 : -1) * 1.9 * dt;
        u.speed *= 0.45;
      }

      u.rig.root.position.set(u.x, u.y, u.z);
      u.rig.root.rotation.y = u.heading;
      for (const w of u.rig.wheels) {
        w.rotation.x -= u.speed * dt * 2.1;
      }
      u.doors.update(dt);
      u.seats.update(dt, 0, dist);

      // Flashing police siren bar
      u.sirenPhase += dt * 11;
      const flash = Math.sin(u.sirenPhase) > 0;
      if (u.rig.sirenRed && u.rig.sirenRed.material instanceof THREE.MeshBasicMaterial) {
        u.rig.sirenRed.material.color.setHex(flash ? 0xff2b2b : 0x5c1111);
      }
      if (u.rig.sirenBlue && u.rig.sirenBlue.material instanceof THREE.MeshBasicMaterial) {
        u.rig.sirenBlue.material.color.setHex(flash ? 0x1e3a8a : 0x3b82f6);
      }

      // Close vehicle ram damage when pursuing on road
      u.fireCooldown = Math.max(0, u.fireCooldown - dt);
      if (inVehicle && dist < 14 && u.fireCooldown <= 0 && !u.officerDeployed && this.hasLineOfSight(u.x, u.z, px, pz, checkCollision)) {
        u.fireCooldown = u.isArmy ? 1.35 : 2.1;
        onPlayerDamage(u.isArmy ? 8 : 4, this.wantedLevel >= 5 ? 'Overwhelmed by Army forces!' : 'Busted! Recovered at City Hospital.');
      }
    }

    // Update deployed on-foot police officers (LOS check, cover, aiming, reloading, return to vehicle)
    for (let i = this.officers.length - 1; i >= 0; i--) {
      const o = this.officers[i];
      const dx = px - o.x;
      const dz = pz - o.z;
      const dist = Math.hypot(dx, dz);

      if (o.dead) {
        o.deadTimer -= dt;
        o.actor.update({ dt, speed: 0, sprinting: false, distToPlayer: dist });
        if (o.deadTimer <= 0) {
          this.npcPool.release(o.actor);
          this.officers.splice(i, 1);
        }
        continue;
      }

      const hasLos = dist < 44 && this.hasLineOfSight(o.x, o.z, px, pz, checkCollision);

      if (hasLos) {
        playerSpotted = true;
        this.lastSeenX = px;
        this.lastSeenZ = pz;
      }

      o.stateTimer -= dt;
      o.fireCooldown = Math.max(0, o.fireCooldown - dt);

      if (dist > 62) {
        o.state = 'returning_to_vehicle';
      }

      let moveSpeed = 0;
      let sprinting = false;

      if (o.state === 'exiting_vehicle') {
        moveSpeed = 1.5;
        if (o.stateTimer <= 0) {
          o.state = 'taking_cover';
          o.stateTimer = 1.6;
        }
      } else if (o.state === 'taking_cover') {
        const cdx = o.coverX - o.x;
        const cdz = o.coverZ - o.z;
        const cd = Math.hypot(cdx, cdz);
        if (cd > 0.6) {
          const ch = Math.atan2(-cdx, -cdz);
          o.heading = ch;
          const nx = o.x - Math.sin(ch) * 4.1 * dt;
          const nz = o.z - Math.cos(ch) * 4.1 * dt;
          if (!checkCollision(nx, nz, 0.5, 0)) {
            o.x = nx;
            o.z = nz;
          }
          moveSpeed = 4.1;
          sprinting = true;
        } else {
          o.heading = Math.atan2(-dx, -dz);
          if (o.stateTimer <= 0) {
            o.state = hasLos ? 'aiming_firing' : 'advancing';
            o.stateTimer = 2.4;
          }
        }
      } else if (o.state === 'reloading') {
        if (o.stateTimer <= 0) {
          o.ammo = 8;
          o.state = hasLos ? 'aiming_firing' : 'advancing';
          o.stateTimer = 2.5;
        }
      } else if (o.state === 'aiming_firing') {
        o.heading = Math.atan2(-dx, -dz);
        if (!hasLos) {
          o.state = 'advancing';
        } else if (this.wantedLevel >= 2 && o.fireCooldown <= 0) {
          o.fireCooldown = o.isArmy ? 0.65 : 1.05;
          o.ammo -= 1;
          onPlayerDamage(o.isArmy ? 7 : 5, this.wantedLevel >= 5 ? 'Overwhelmed by Army forces!' : 'Busted! Recovered at Arjun Mansion.');
          if (o.ammo <= 0) {
            o.state = 'reloading';
            o.stateTimer = 1.9;
          }
        } else if (this.wantedLevel === 1 && dist < 2.8 && o.fireCooldown <= 0) {
          o.fireCooldown = 1.3;
          onPlayerDamage(4, 'Busted! Recovered at Arjun Mansion.');
        }
      } else if (o.state === 'returning_to_vehicle') {
        const unit = this.groundUnits.find((u) => u.id === o.unitId);
        if (!unit) {
          this.npcPool.release(o.actor);
          this.officers.splice(i, 1);
          continue;
        }
        const tx = unit.x;
        const tz = unit.z;
        const td = Math.hypot(tx - o.x, tz - o.z);
        if (td < 3.5) {
          unit.officerDeployed = false;
          unit.doors.setDoorOpen('doorFL', false);
          this.npcPool.release(o.actor);
          this.officers.splice(i, 1);
          continue;
        }
        const rh = Math.atan2(-(tx - o.x), -(tz - o.z));
        o.heading = rh;
        o.x -= Math.sin(rh) * 5.2 * dt;
        o.z -= Math.cos(rh) * 5.2 * dt;
        moveSpeed = 5.2;
        sprinting = true;
      } else {
        const ah = Math.atan2(-dx, -dz);
        o.heading = ah;
        const nx = o.x - Math.sin(ah) * 4.6 * dt;
        const nz = o.z - Math.cos(ah) * 4.6 * dt;
        if (!checkCollision(nx, nz, 0.5, 0)) {
          o.x = nx;
          o.z = nz;
        }
        moveSpeed = 4.6;
        sprinting = dist > 18;
        if (hasLos && dist < 24) {
          o.state = 'aiming_firing';
          o.stateTimer = 2.6;
        }
      }

      o.actor.root.position.set(o.x, 0, o.z);
      o.actor.root.rotation.y = o.heading;
      o.actor.update({ dt, speed: moveSpeed, sprinting, distToPlayer: dist });
    }

    // Update helicopter units (4★–5★)
    for (const h of this.heliUnits) {
      h.orbitAngle += h.orbitDir * dt * 0.46;
      const targetX = px + Math.cos(h.orbitAngle) * h.orbitRadius;
      const targetZ = pz + Math.sin(h.orbitAngle) * h.orbitRadius;
      const targetY = Math.max(h.altitude, py + 24);
      h.x += (targetX - h.x) * Math.min(1, dt * 1.9);
      h.z += (targetZ - h.z) * Math.min(1, dt * 1.9);
      h.y += (targetY - h.y) * Math.min(1, dt * 1.6);

      const lookHeading = Math.atan2(-(px - h.x), -(pz - h.z));
      h.rig.root.position.set(h.x, h.y, h.z);
      h.rig.root.rotation.set(0.08, lookHeading, Math.sin(elapsed * 1.2) * 0.06);
      if (h.rig.mainRotor) h.rig.mainRotor.rotation.y += dt * 26;
      if (h.rig.tailRotor) h.rig.tailRotor.rotation.x += dt * 32;

      h.spotCone.position.set((h.x + px) * 0.5, h.y * 0.5, (h.z + pz) * 0.5);
      h.spotCone.lookAt(px, py, pz);
      h.spotCone.rotateX(-Math.PI / 2);

      const d2 = Math.hypot(px - h.x, pz - h.z);
      nearestHeliDist = Math.min(nearestHeliDist, d2);
      if (d2 < 68) {
        playerSpotted = true;
        this.lastSeenX = px;
        this.lastSeenZ = pz;
      }

      h.fireCooldown = Math.max(0, h.fireCooldown - dt);
      if (d2 < 46 && h.fireCooldown <= 0 && this.hasLineOfSight(h.x, h.z, px, pz, checkCollision)) {
        h.fireCooldown = h.isArmy ? 1.5 : 2.5;
        onPlayerDamage(h.isArmy ? 7 : 4, 'Pinned down by air support!');
      }
    }

    this.heliNearby = nearestHeliDist < 95 && this.heliUnits.length > 0;
    this.policeState = playerSpotted ? 'pursuit' : 'searching';
    this.policeChasing = playerSpotted;
  }

  public dispose(): void {
    this.clearAllUnits();
    for (const g of this.sharedGeos) g.dispose();
    for (const m of this.sharedMats) m.dispose();
    this.sharedGeos = [];
    this.sharedMats = [];
  }
}