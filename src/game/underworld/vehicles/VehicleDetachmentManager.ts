import * as THREE from 'three';

interface DetachedDebris {
  obj: THREE.Object3D;
  vx: number;
  vy: number;
  vz: number;
  rx: number;
  ry: number;
  rz: number;
  life: number;
  groundY: number;
  ownsResources: boolean;
}

const MAX_ACTIVE_DEBRIS = 24;

/**
 * Transfers independently modeled detached vehicle parts (bumpers, hoods, doors, mirrors)
 * into world space with physics impulse, bounce, ground clamping, finite lifetime,
 * and safe geometry/material cleanup.
 */
export class VehicleDetachmentManager {
  private scene: THREE.Scene;
  private items: DetachedDebris[] = [];

  constructor(scene: THREE.Scene) {
    this.scene = scene;
  }

  public detach(
    part: THREE.Object3D,
    impulseDirX: number,
    impulseDirZ: number,
    impactSpeed: number
  ): boolean {
    if (!part.parent) return false;

    // Enforce debris cap so heavy pileups remain smooth
    while (this.items.length >= MAX_ACTIVE_DEBRIS) {
      this.removeAt(0);
    }

    part.updateWorldMatrix(true, false);
    const worldPos = new THREE.Vector3();
    const worldQuat = new THREE.Quaternion();
    const worldScale = new THREE.Vector3();
    part.matrixWorld.decompose(worldPos, worldQuat, worldScale);

    // Clone geometry/material visually so original vehicle rig can cleanly dispose or reset later
    const cloned = part.clone(true);
    cloned.traverse((child) => {
      if ((child as THREE.Mesh).isMesh) {
        const m = child as THREE.Mesh;
        m.geometry = m.geometry.clone();
        if (Array.isArray(m.material)) m.material = m.material.map((mat) => mat.clone());
        else if (m.material) m.material = m.material.clone();
        m.castShadow = true;
        m.receiveShadow = true;
      }
    });

    // Hide the original part on the vehicle rig
    part.visible = false;

    cloned.position.copy(worldPos);
    cloned.quaternion.copy(worldQuat);
    cloned.scale.copy(worldScale);
    this.scene.add(cloned);

    const spd = Math.max(2.5, Math.min(14, impactSpeed * 0.65));
    const jitter = () => (Math.random() - 0.5) * 2.2;
    this.items.push({
      obj: cloned,
      vx: impulseDirX * spd + jitter(),
      vy: 3.4 + Math.random() * 2.6,
      vz: impulseDirZ * spd + jitter(),
      rx: (Math.random() - 0.5) * 7.5,
      ry: (Math.random() - 0.5) * 6.0,
      rz: (Math.random() - 0.5) * 7.5,
      life: 16,
      groundY: 0.12,
      ownsResources: true,
    });
    return true;
  }

  public update(dt: number): void {
    for (let i = this.items.length - 1; i >= 0; i--) {
      const d = this.items[i];
      d.life -= dt;
      if (d.life <= 0) {
        this.removeAt(i);
        continue;
      }
      d.vy -= 18.5 * dt;
      d.obj.position.x += d.vx * dt;
      d.obj.position.y += d.vy * dt;
      d.obj.position.z += d.vz * dt;
      d.obj.rotation.x += d.rx * dt;
      d.obj.rotation.y += d.ry * dt;
      d.obj.rotation.z += d.rz * dt;

      if (d.obj.position.y <= d.groundY) {
        d.obj.position.y = d.groundY;
        if (Math.abs(d.vy) > 1.2) {
          d.vy = -d.vy * 0.34;
        } else {
          d.vy = 0;
        }
        d.vx *= 0.82;
        d.vz *= 0.82;
        d.rx *= 0.72;
        d.ry *= 0.72;
        d.rz *= 0.72;
      }
    }
  }

  public getActiveCount(): number {
    return this.items.length;
  }

  private removeAt(idx: number): void {
    const d = this.items[idx];
    this.items.splice(idx, 1);
    this.scene.remove(d.obj);
    if (d.ownsResources) {
      d.obj.traverse((child) => {
        if ((child as THREE.Mesh).isMesh) {
          const m = child as THREE.Mesh;
          m.geometry.dispose();
          if (Array.isArray(m.material)) m.material.forEach((mat) => mat.dispose());
          else m.material?.dispose();
        }
      });
    }
  }

  public dispose(): void {
    while (this.items.length > 0) this.removeAt(0);
  }
}
