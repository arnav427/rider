import * as THREE from 'three';
import {
  NPC_CIVILIAN_ROSTER,
  NPC_DRIVER_SEAT_OFFSET_Y,
  NPC_POLICE_ROSTER,
  NpcActor,
  NpcModelPool,
  type NpcRosterEntry,
} from '../npc';
import type { SeatAnchorConfig, VehicleModularConfig } from './VehicleConfiguration';

export interface VehicleOccupant {
  seatId: SeatAnchorConfig['id'];
  pose: SeatAnchorConfig['pose'];
  actor: NpcActor;
  rosterEntry: NpcRosterEntry;
  isPolice: boolean;
}

const SEAT_NODE_PATTERNS: Array<{ seatId: SeatAnchorConfig['id']; re: RegExp }> = [
  { seatId: 'driver', re: /^(seat_driver|seat_pilot|seat_fl|driverseat|driver_seat)$/i },
  { seatId: 'passenger_front', re: /^(seat_passenger|seat_fr|passengerseat|passenger_seat)$/i },
  { seatId: 'passenger_rl', re: /^(seat_rl|seat_passenger_rl|seat_rear_left)$/i },
  { seatId: 'passenger_rr', re: /^(seat_rr|seat_passenger_rr|seat_rear_right)$/i },
];

const EXIT_NODE_PATTERNS: Array<{ seatId: SeatAnchorConfig['id']; re: RegExp }> = [
  { seatId: 'driver', re: /^(exit_driver|exit_pilot|exit_fl|exit_l)$/i },
  { seatId: 'passenger_front', re: /^(exit_passenger|exit_fr|exit_r)$/i },
  { seatId: 'passenger_rl', re: /^(exit_rl|exit_rear_left)$/i },
  { seatId: 'passenger_rr', re: /^(exit_rr|exit_rear_right)$/i },
];

const _tmpWorld = new THREE.Vector3();
const _tmpLocal = new THREE.Vector3();

/**
 * Manages vehicle seat/exit anchors and visible rigged GLB NPC occupants (`NpcActor` pool).
 * Reads live `Seat_*` and `Exit_*` nodes straight from loaded GLB rigs (e.g. `drivable_car.glb`).
 * Places driver NPC origin at `Seat_Driver` minus 0.5 m in Y facing the car's forward direction (-Z),
 * plays the looping `Drive` clip, and hides feet if they clip below the car floor.
 */
export class VehicleSeatManager {
  public readonly config: VehicleModularConfig;
  private root: THREE.Object3D;
  private occupants = new Map<SeatAnchorConfig['id'], VehicleOccupant>();
  private seatNodes = new Map<SeatAnchorConfig['id'], THREE.Object3D>();
  private exitNodes = new Map<SeatAnchorConfig['id'], THREE.Object3D>();
  private pool: NpcModelPool;

  constructor(root: THREE.Object3D, config: VehicleModularConfig, pool?: NpcModelPool) {
    this.root = root;
    this.config = config;
    this.pool = pool ?? NpcModelPool.getShared();
    this.syncAnchorsFromHierarchy(root);
  }

  public syncAnchorsFromHierarchy(searchRoot: THREE.Object3D): void {
    this.root.updateMatrixWorld(true);
    searchRoot.updateMatrixWorld(true);

    searchRoot.traverse((obj) => {
      const name = (obj.name || '').trim();
      if (!name) return;

      for (const p of SEAT_NODE_PATTERNS) {
        if (p.re.test(name)) {
          this.seatNodes.set(p.seatId, obj);
          obj.getWorldPosition(_tmpWorld);
          _tmpLocal.copy(_tmpWorld);
          this.root.worldToLocal(_tmpLocal);

          let anchor = this.getSeatAnchor(p.seatId);
          if (!anchor) {
            anchor = {
              id: p.seatId,
              localPos: [_tmpLocal.x, _tmpLocal.y, _tmpLocal.z],
              exitOffset: [_tmpLocal.x < 0 ? _tmpLocal.x - 1.35 : _tmpLocal.x + 1.35, 0, _tmpLocal.z],
              pose: p.seatId === 'driver' ? 'drive_car' : 'sit_car',
            };
            this.config.seatAnchors.push(anchor);
          } else {
            anchor.localPos = [_tmpLocal.x, _tmpLocal.y, _tmpLocal.z];
          }

          const occ = this.occupants.get(p.seatId);
          if (occ) {
            occ.actor.root.position.set(
              _tmpLocal.x,
              _tmpLocal.y + NPC_DRIVER_SEAT_OFFSET_Y,
              _tmpLocal.z
            );
            occ.actor.root.rotation.set(0, 0, 0);
            occ.actor.setSeated(true, this.root.position.y);
          }
          break;
        }
      }

      for (const p of EXIT_NODE_PATTERNS) {
        if (p.re.test(name)) {
          this.exitNodes.set(p.seatId, obj);
          obj.getWorldPosition(_tmpWorld);
          _tmpLocal.copy(_tmpWorld);
          this.root.worldToLocal(_tmpLocal);

          let anchor = this.getSeatAnchor(p.seatId);
          if (!anchor) {
            anchor = {
              id: p.seatId,
              localPos: [0, 0.9, 0],
              exitOffset: [_tmpLocal.x, _tmpLocal.y, _tmpLocal.z],
              pose: p.seatId === 'driver' ? 'drive_car' : 'sit_car',
            };
            this.config.seatAnchors.push(anchor);
          } else {
            anchor.exitOffset = [_tmpLocal.x, _tmpLocal.y, _tmpLocal.z];
          }
          break;
        }
      }
    });
  }

  public hasSeatNode(seatId: SeatAnchorConfig['id']): boolean {
    return this.seatNodes.has(seatId);
  }

  public hasExitNode(seatId: SeatAnchorConfig['id']): boolean {
    return this.exitNodes.has(seatId);
  }

  public getSeatAnchor(seatId: SeatAnchorConfig['id']): SeatAnchorConfig | undefined {
    return this.config.seatAnchors.find((s) => s.id === seatId);
  }

  private getLocalFromNodeOrAnchor(
    node: THREE.Object3D | undefined,
    fallback: [number, number, number]
  ): [number, number, number] {
    if (node) {
      this.root.updateMatrixWorld(true);
      node.getWorldPosition(_tmpWorld);
      _tmpLocal.copy(_tmpWorld);
      this.root.worldToLocal(_tmpLocal);
      return [_tmpLocal.x, _tmpLocal.y, _tmpLocal.z];
    }
    return fallback;
  }

  public getDriverExitWorldPos(vehX: number, vehZ: number, heading: number): { x: number; z: number } {
    const driver = this.getSeatAnchor('driver') ?? this.getSeatAnchor('rider') ?? this.config.seatAnchors[0];
    const [lx, , lz] = this.getLocalFromNodeOrAnchor(
      this.exitNodes.get('driver') ?? this.exitNodes.get('rider'),
      driver ? driver.exitOffset : [-1.9, 0, 0]
    );
    const cos = Math.cos(heading);
    const sin = Math.sin(heading);
    return {
      x: vehX + lx * cos + lz * sin,
      z: vehZ - lx * sin + lz * cos,
    };
  }

  public getSeatLocalPos(seatId: SeatAnchorConfig['id']): [number, number, number] {
    const seat = this.getSeatAnchor(seatId) ?? this.config.seatAnchors[0];
    return this.getLocalFromNodeOrAnchor(
      this.seatNodes.get(seatId),
      seat ? seat.localPos : [0, 0.92, 0]
    );
  }

  public getSeatWorldPos(seatId: SeatAnchorConfig['id'], vehX: number, vehZ: number, heading: number): { x: number; y: number; z: number } {
    const [lx, ly, lz] = this.getSeatLocalPos(seatId);
    const cos = Math.cos(heading);
    const sin = Math.sin(heading);
    return {
      x: vehX + lx * cos + lz * sin,
      y: ly,
      z: vehZ - lx * sin + lz * cos,
    };
  }

  private pickOccupantRoster(isPolice: boolean, seed: number): NpcRosterEntry {
    if (isPolice) {
      return NPC_POLICE_ROSTER[Math.abs(seed) % NPC_POLICE_ROSTER.length];
    }
    // Spread across the 7 distinct civilian models so adjacent traffic drivers look varied
    const modelIdx = Math.abs(seed) % 7;
    const personOffset = Math.floor(Math.abs(seed) / 7) % 5;
    return NPC_CIVILIAN_ROSTER[modelIdx * 5 + personOffset] ?? NPC_CIVILIAN_ROSTER[0];
  }

  public spawnDefaultOccupants(isPolice: boolean, seed = 0, includePassenger = false): void {
    const primarySeat = this.config.isTwoWheeler
      ? this.getSeatAnchor('rider')
      : this.getSeatAnchor('driver');
    if (primarySeat) {
      this.attachOccupant(primarySeat, isPolice, seed);
    }

    if (includePassenger) {
      const paxSeat = this.config.isTwoWheeler
        ? this.getSeatAnchor('pillion')
        : this.getSeatAnchor('passenger_front') ?? this.getSeatAnchor('passenger_rl');
      if (paxSeat) {
        this.attachOccupant(paxSeat, isPolice, seed + 3);
      }
    }
  }

  private attachOccupant(seat: SeatAnchorConfig, isPolice: boolean, seed: number): void {
    if (this.occupants.has(seat.id)) return;
    const rosterEntry = this.pickOccupantRoster(isPolice, seed);
    const actor = this.pool.acquire(rosterEntry);

    const [lx, ly, lz] = this.getSeatLocalPos(seat.id);
    // Exact spec: NPC origin at Seat_Driver minus 0.5 m in Y, facing car forward (-Z)
    actor.root.position.set(lx, ly + NPC_DRIVER_SEAT_OFFSET_Y, lz);
    actor.root.rotation.set(0, 0, 0);
    actor.root.visible = true;
    actor.setSeated(true, this.root.position.y);

    this.root.add(actor.root);
    this.occupants.set(seat.id, {
      seatId: seat.id,
      pose: seat.pose,
      actor,
      rosterEntry,
      isPolice,
    });
  }

  public hasDriver(): boolean {
    return this.occupants.has('driver') || this.occupants.has('rider');
  }

  public getDriver(): VehicleOccupant | null {
    return this.occupants.get('driver') ?? this.occupants.get('rider') ?? null;
  }

  public removeDriver(): VehicleOccupant | null {
    const key: SeatAnchorConfig['id'] = this.occupants.has('driver') ? 'driver' : 'rider';
    const occ = this.occupants.get(key);
    if (!occ) return null;
    occ.actor.setSeated(false);
    occ.actor.root.removeFromParent();
    this.occupants.delete(key);
    return occ;
  }

  public removeAllOccupants(): VehicleOccupant[] {
    const list = Array.from(this.occupants.values());
    for (const occ of list) {
      occ.actor.setSeated(false);
      occ.actor.root.removeFromParent();
    }
    this.occupants.clear();
    return list;
  }

  public update(dt: number, _steerAngle = 0, distToPlayer = 12): void {
    const floorWorldY = this.root.position.y;
    for (const occ of this.occupants.values()) {
      occ.actor.update({
        dt: Math.min(0.1, Math.max(0.001, dt)),
        speed: 0,
        sprinting: false,
        distToPlayer,
        carFloorWorldY: floorWorldY,
      });
    }
  }

  public getOccupantCount(): number {
    return this.occupants.size;
  }

  public dispose(): void {
    for (const occ of this.occupants.values()) {
      occ.actor.setSeated(false);
      this.pool.release(occ.actor);
    }
    this.occupants.clear();
    this.seatNodes.clear();
    this.exitNodes.clear();
  }
}
