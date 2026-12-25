export type CarjackPhase =
  | 'idle'
  | 'approaching'
  | 'opening_door'
  | 'pulling_driver'
  | 'driver_falling'
  | 'player_entering'
  | 'closing_door'
  | 'complete';

export interface ActiveCarjackSequence {
  vehicleId: string;
  isOccupied: boolean;
  isTwoWheeler: boolean;
  phase: CarjackPhase;
  phaseTimer: number;
  startX: number;
  startZ: number;
  doorX: number;
  doorZ: number;
  driverPulled: boolean;
  doorOpened: boolean;
}

export const MAX_CARJACK_SPEED_MS = 11.5;

const PHASE_DURATIONS: Record<Exclude<CarjackPhase, 'idle' | 'complete'>, number> = {
  approaching: 0.34,
  opening_door: 0.28,
  pulling_driver: 0.42,
  driver_falling: 0.28,
  player_entering: 0.36,
  closing_door: 0.24,
};

/**
 * Pure, animated non-teleporting carjacking state machine for both cars/trucks/buses
 * (door open -> pull driver -> driver fall -> player enter -> door close) and motorcycles
 * (approach -> pull rider -> mount). Rejects vehicles moving faster than MAX_CARJACK_SPEED_MS.
 */
export class CarjackingSystem {
  public active: ActiveCarjackSequence | null = null;

  public canStart(vehicleSpeedMs: number): boolean {
    return this.active === null && Math.abs(vehicleSpeedMs) <= MAX_CARJACK_SPEED_MS;
  }

  public start(params: {
    vehicleId: string;
    vehicleSpeedMs: number;
    isOccupied: boolean;
    isTwoWheeler: boolean;
    playerX: number;
    playerZ: number;
    doorX: number;
    doorZ: number;
  }): boolean {
    if (!this.canStart(params.vehicleSpeedMs)) return false;
    this.active = {
      vehicleId: params.vehicleId,
      isOccupied: params.isOccupied,
      isTwoWheeler: params.isTwoWheeler,
      phase: 'approaching',
      phaseTimer: PHASE_DURATIONS.approaching,
      startX: params.playerX,
      startZ: params.playerZ,
      doorX: params.doorX,
      doorZ: params.doorZ,
      driverPulled: false,
      doorOpened: false,
    };
    return true;
  }

  public cancel(): void {
    this.active = null;
  }

  public update(dt: number): {
    phase: CarjackPhase;
    playerPos: { x: number; z: number } | null;
    shouldOpenDoor: boolean;
    shouldPullDriver: boolean;
    shouldCloseDoor: boolean;
    finishedVehicleId: string | null;
  } {
    if (!this.active) {
      return {
        phase: 'idle',
        playerPos: null,
        shouldOpenDoor: false,
        shouldPullDriver: false,
        shouldCloseDoor: false,
        finishedVehicleId: null,
      };
    }

    const seq = this.active;
    seq.phaseTimer -= dt;
    let shouldOpenDoor = false;
    let shouldPullDriver = false;
    let shouldCloseDoor = false;
    let finishedVehicleId: string | null = null;

    if (seq.phase === 'approaching') {
      const t = 1 - Math.max(0, seq.phaseTimer) / PHASE_DURATIONS.approaching;
      const x = seq.startX + (seq.doorX - seq.startX) * t;
      const z = seq.startZ + (seq.doorZ - seq.startZ) * t;
      if (seq.phaseTimer <= 0) {
        seq.phase = seq.isTwoWheeler ? (seq.isOccupied ? 'pulling_driver' : 'player_entering') : 'opening_door';
        seq.phaseTimer = PHASE_DURATIONS[seq.phase];
        if (seq.phase === 'opening_door') {
          shouldOpenDoor = true;
          seq.doorOpened = true;
        }
      }
      return { phase: seq.phase, playerPos: { x, z }, shouldOpenDoor, shouldPullDriver, shouldCloseDoor, finishedVehicleId };
    }

    if (seq.phase === 'opening_door' && seq.phaseTimer <= 0) {
      if (seq.isOccupied) {
        seq.phase = 'pulling_driver';
        seq.phaseTimer = PHASE_DURATIONS.pulling_driver;
      } else {
        seq.phase = 'player_entering';
        seq.phaseTimer = PHASE_DURATIONS.player_entering;
      }
    } else if (seq.phase === 'pulling_driver' && seq.phaseTimer <= 0) {
      if (!seq.driverPulled) {
        seq.driverPulled = true;
        shouldPullDriver = true;
      }
      seq.phase = 'driver_falling';
      seq.phaseTimer = PHASE_DURATIONS.driver_falling;
    } else if (seq.phase === 'driver_falling' && seq.phaseTimer <= 0) {
      seq.phase = 'player_entering';
      seq.phaseTimer = PHASE_DURATIONS.player_entering;
    } else if (seq.phase === 'player_entering' && seq.phaseTimer <= 0) {
      if (seq.isTwoWheeler) {
        finishedVehicleId = seq.vehicleId;
        this.active = null;
        return { phase: 'complete', playerPos: null, shouldOpenDoor, shouldPullDriver, shouldCloseDoor, finishedVehicleId };
      }
      seq.phase = 'closing_door';
      seq.phaseTimer = PHASE_DURATIONS.closing_door;
      shouldCloseDoor = true;
    } else if (seq.phase === 'closing_door' && seq.phaseTimer <= 0) {
      finishedVehicleId = seq.vehicleId;
      this.active = null;
      return { phase: 'complete', playerPos: null, shouldOpenDoor, shouldPullDriver, shouldCloseDoor, finishedVehicleId };
    }

    return {
      phase: seq.phase,
      playerPos: { x: seq.doorX, z: seq.doorZ },
      shouldOpenDoor,
      shouldPullDriver,
      shouldCloseDoor,
      finishedVehicleId,
    };
  }
}
