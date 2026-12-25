import * as THREE from 'three';

export type DoorId = 'doorFL' | 'doorFR' | 'doorRL' | 'doorRR';

interface ManagedDoor {
  hinge: THREE.Object3D;
  baseY: number;
  targetAngle: number;
  currentAngle: number;
  openSign: number; // -1 for left doors swinging outward (-X), +1 for right doors swinging outward (+X)
  maxOpenRad: number;
}

/**
 * Smoothly animates front and rear vehicle doors around their true hinge pivots
 * (`Hinge_Door_L`, `Hinge_Door_RL`, `Hinge_Door_R`, `Hinge_Door_RR`).
 * Left doors and right doors always rotate in opposite Y directions.
 */
export class VehicleDoorManager {
  private doors = new Map<DoorId, ManagedDoor>();

  public registerDoor(id: DoorId, hinge: THREE.Object3D, side: 'left' | 'right', maxOpenRad = 1.15): void {
    this.doors.set(id, {
      hinge,
      baseY: hinge.rotation.y,
      targetAngle: 0,
      currentAngle: 0,
      openSign: side === 'left' ? -1 : 1,
      maxOpenRad: Math.abs(maxOpenRad),
    });
  }

  public setDoorOpen(id: DoorId, open: boolean): void {
    const d = this.doors.get(id);
    if (!d) return;
    d.targetAngle = open ? d.openSign * d.maxOpenRad : 0;
  }

  public isDoorOpen(id: DoorId): boolean {
    const d = this.doors.get(id);
    return d ? Math.abs(d.currentAngle) > 0.15 : false;
  }

  public hasDoor(id: DoorId): boolean {
    return this.doors.has(id);
  }

  public getDoorAngle(id: DoorId): number {
    return this.doors.get(id)?.currentAngle ?? 0;
  }

  public getDoorIds(): DoorId[] {
    return Array.from(this.doors.keys());
  }

  public closeAll(): void {
    for (const d of this.doors.values()) d.targetAngle = 0;
  }

  public setAllDoorsOpen(open: boolean): void {
    for (const id of this.doors.keys()) {
      this.setDoorOpen(id, open);
    }
  }

  public update(dt: number): void {
    for (const d of this.doors.values()) {
      d.currentAngle = THREE.MathUtils.damp(d.currentAngle, d.targetAngle, 7.5, dt);
      d.hinge.rotation.y = d.baseY + d.currentAngle;
    }
  }
}
