import * as THREE from 'three';

/**
 * Synchronizes wheel spin, front axle steering, suspension bounce,
 * and damaged-wheel wobble across cars, motorcycles, trucks, and buses.
 */
export class VehicleWheelManager {
  private wheels: THREE.Object3D[];
  private frontSteerNodes: THREE.Object3D[];
  private wheelRadius: number;
  private wheelBasePositions: THREE.Vector3[] = [];
  private spinAngle = 0;

  constructor(wheels: THREE.Object3D[], frontSteerNodes: THREE.Object3D[], wheelRadius: number) {
    this.wheels = wheels;
    this.frontSteerNodes = frontSteerNodes;
    this.wheelRadius = Math.max(0.18, wheelRadius);
    for (const w of wheels) this.wheelBasePositions.push(w.position.clone());
  }

  public syncReferences(wheels: THREE.Object3D[], frontSteerNodes: THREE.Object3D[]): void {
    this.wheels = wheels;
    this.frontSteerNodes = frontSteerNodes;
    this.wheelBasePositions = wheels.map((w) => w.position.clone());
  }

  public update(params: {
    speed: number;
    steerAngle: number;
    dt: number;
    damagedWheelMask?: boolean[];
    suspensionOffset?: number;
  }): void {
    const { speed, steerAngle, dt, damagedWheelMask, suspensionOffset = 0 } = params;
    const angularDelta = (speed / this.wheelRadius) * dt;
    this.spinAngle -= angularDelta;

    for (let i = 0; i < this.wheels.length; i++) {
      const w = this.wheels[i];
      w.rotation.x = this.spinAngle;
      if (damagedWheelMask?.[i]) {
        // Visually wobble a damaged wheel slightly
        w.rotation.z = Math.sin(this.spinAngle * 2.2) * 0.14;
      } else {
        w.rotation.z = 0;
      }
      if (this.wheelBasePositions[i]) {
        w.position.y = this.wheelBasePositions[i].y + suspensionOffset * (i < 2 ? 1 : 0.7);
      }
    }

    for (const s of this.frontSteerNodes) {
      s.rotation.y = steerAngle;
    }
  }
}
