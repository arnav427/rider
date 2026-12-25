import * as THREE from 'three';
import type { DamageComponentId, VehicleModularConfig } from './VehicleConfiguration';
import { NODE_ROLE_TO_DAMAGE_ID, mapVehicleNodes, type VehicleNodeRole } from './VehicleNodeMapper';
import { VehicleDamageManager, type ComponentDamageResult, type ImpactSide } from './VehicleDamageManager';
import { VehicleDetachmentManager } from './VehicleDetachmentManager';
import { VehicleDoorManager, type DoorId } from './VehicleDoorManager';

/**
 * Connects VehicleDamageManager to actual named 3D meshes in a vehicle rig so
 * impacts visibly dent/tilt components, crack glass, break lights, and detach
 * independently modeled parts (bumpers, hood, mirrors, doors) instead of
 * simply tinting the whole body.
 */
export class VehicleComponentManager {
  public readonly damage: VehicleDamageManager;
  public readonly doors = new VehicleDoorManager();
  public steeringWheel: THREE.Object3D | null = null;
  private parts = new Map<DamageComponentId, THREE.Object3D[]>();
  private baseTransforms = new Map<THREE.Object3D, { pos: THREE.Vector3; rot: THREE.Euler }>();

  constructor(root: THREE.Object3D, config: VehicleModularConfig) {
    this.damage = new VehicleDamageManager(config);
    this.bindHierarchy(root, config);
  }

  public bindHierarchy(root: THREE.Object3D, config: VehicleModularConfig): void {
    this.parts.clear();
    this.doors.closeAll();
    const mapped = mapVehicleNodes(root);
    this.steeringWheel = mapped.steeringWheel ?? null;

    // Register individual component meshes by damage ID
    for (const [role, obj] of Object.entries(mapped) as Array<[VehicleNodeRole, THREE.Object3D | undefined]>) {
      if (!obj) continue;
      const dmgId = NODE_ROLE_TO_DAMAGE_ID[role];
      if (!dmgId) continue;
      const list = this.parts.get(dmgId) ?? [];
      list.push(obj);
      this.parts.set(dmgId, list);
      if (!this.baseTransforms.has(obj)) {
        this.baseTransforms.set(obj, { pos: obj.position.clone(), rot: obj.rotation.clone() });
      }
    }

    // Register all front and rear door hinge pivots (`Hinge_Door_L`, `Hinge_Door_RL`, `Hinge_Door_R`, `Hinge_Door_RR`)
    // Left doors always open negative Y (-X outward) and right doors open positive Y (+X outward).
    const explicitNames: Record<DoorId, string[]> = {
      doorFL: ['Hinge_Door_L', 'Hinge_Door_FL', 'DoorHinge_FL'],
      doorFR: ['Hinge_Door_R', 'Hinge_Door_FR', 'DoorHinge_FR'],
      doorRL: ['Hinge_Door_RL', 'DoorHinge_RL'],
      doorRR: ['Hinge_Door_RR', 'DoorHinge_RR'],
    };
    const seen = new Set<DoorId>();
    for (const doorCfg of config.doorHinges) {
      const id = doorCfg.id as DoorId;
      seen.add(id);
      let hinge: THREE.Object3D | undefined = undefined;
      for (const nm of explicitNames[id]) {
        const hit = root.getObjectByName(nm);
        if (hit) {
          hinge = hit;
          break;
        }
      }
      hinge = hinge ?? mapped[id];
      if (hinge) {
        this.doors.registerDoor(id, hinge, doorCfg.side, Math.abs(doorCfg.openAngleRad));
      }
    }
    // Also auto-register any rear/front Hinge_Door_* nodes discovered even if omitted from config
    const extraDoors: Array<{ id: DoorId; side: 'left' | 'right'; openRad: number }> = [
      { id: 'doorFL', side: 'left', openRad: 1.15 },
      { id: 'doorFR', side: 'right', openRad: 1.15 },
      { id: 'doorRL', side: 'left', openRad: 1.05 },
      { id: 'doorRR', side: 'right', openRad: 1.05 },
    ];
    for (const d of extraDoors) {
      if (seen.has(d.id)) continue;
      let hinge: THREE.Object3D | undefined = undefined;
      for (const nm of explicitNames[d.id]) {
        const hit = root.getObjectByName(nm);
        if (hit) {
          hinge = hit;
          break;
        }
      }
      hinge = hinge ?? mapped[d.id];
      if (hinge) {
        this.doors.registerDoor(d.id, hinge, d.side, d.openRad);
      }
    }
  }

  public hasPart(id: DamageComponentId): boolean {
    const list = this.parts.get(id);
    return Boolean(list && list.length > 0);
  }

  public applyLocalizedImpact(
    side: ImpactSide,
    impactSpeedMs: number,
    massRatio: number,
    impulseDirX: number,
    impulseDirZ: number,
    detachmentMgr?: VehicleDetachmentManager | null,
    directDamageBonus = 0
  ): ComponentDamageResult {
    const res = this.damage.applyImpact(side, impactSpeedMs, massRatio, directDamageBonus);
    this.syncVisualDamage();

    // Detach only independently modeled parts into world debris
    if (detachmentMgr) {
      for (const compId of res.newlyDetached) {
        const meshes = this.parts.get(compId);
        if (!meshes) continue;
        for (const obj of meshes) {
          if (obj.visible) {
            detachmentMgr.detach(obj, impulseDirX, impulseDirZ, impactSpeedMs);
          }
        }
      }
    }
    return res;
  }

  public syncVisualDamage(): void {
    for (const [compId, objs] of this.parts.entries()) {
      const dmgPct = this.damage.getComponentPct(compId);
      const isDetached = this.damage.isComponentDetached(compId);
      for (const obj of objs) {
        if (isDetached) {
          obj.visible = false;
          continue;
        }
        const base = this.baseTransforms.get(obj);
        if (!base) continue;

        // Progressive physical deformation via slight knock-in & crooked tilt (never color-only faking)
        if (dmgPct > 18 && !compId.startsWith('wheel')) {
          const factor = Math.min(1, (dmgPct - 18) / 72);
          if (compId === 'frontBumper') {
            obj.position.z = base.pos.z + factor * 0.14;
            obj.rotation.x = base.rot.x + factor * 0.16;
            obj.rotation.z = base.rot.z + factor * 0.08;
          } else if (compId === 'rearBumper') {
            obj.position.z = base.pos.z - factor * 0.14;
            obj.rotation.x = base.rot.x - factor * 0.14;
          } else if (compId === 'hood') {
            obj.rotation.x = base.rot.x - factor * 0.22; // popped/bent hood
            obj.position.y = base.pos.y + factor * 0.06;
          } else if (compId === 'trunk') {
            obj.rotation.x = base.rot.x + factor * 0.18;
          } else if (compId.startsWith('door')) {
            obj.rotation.z = base.rot.z + factor * (compId.endsWith('L') ? -0.1 : 0.1);
          } else if (compId === 'roof') {
            obj.position.y = base.pos.y - factor * 0.05;
          }
        }

        // Crack/frost glass or extinguish broken lights using per-instance material clone when needed
        if (obj instanceof THREE.Mesh && obj.material instanceof THREE.MeshStandardMaterial) {
          if ((compId === 'windshield' || compId === 'rearWindow' || compId === 'sideWindows') && dmgPct > 35) {
            if (!obj.userData._dmgMatCloned) {
              obj.material = obj.material.clone();
              obj.userData._dmgMatCloned = true;
            }
            const m = obj.material as THREE.MeshPhysicalMaterial;
            m.roughness = Math.min(0.9, 0.1 + (dmgPct / 100) * 0.78);
            m.opacity = Math.max(0.28, 0.62 - (dmgPct / 100) * 0.28);
            if (dmgPct >= 95) obj.visible = false; // shattered out
          } else if ((compId.startsWith('headlight') || compId.startsWith('taillight')) && dmgPct >= 85) {
            if (!obj.userData._dmgMatCloned) {
              obj.material = obj.material.clone();
              obj.userData._dmgMatCloned = true;
            }
            const m = obj.material as THREE.MeshStandardMaterial;
            m.emissiveIntensity = 0;
            m.color.setHex(0x1f2937);
          }
        }
      }
    }
  }

  public update(dt: number): void {
    this.doors.update(dt);
  }
}
