import * as THREE from 'three';
import { assetManager } from './assetManager';
import type { VehicleDef } from './types';
import type { DrivableVehicleRig } from './vehicleBuilder';

const WHEEL_EXACT_RE = /^(wheel_fl|wheel_fr|wheel_rl|wheel_rr|wheel_l|wheel_r|wheel_nose)$/i;
const STEER_EXACT_RE = /^(steer_fl|steer_fr|steer_l|steer_r)$/i;
const PROPELLER_EXACT_RE = /^propeller$/i;
const SEAT_ANCHOR_RE = /^(seat_driver|seat_pilot|seat_fl|driverseat|driver_seat)$/i;
const WHEEL_INCLUDE_RE = /(wheel|tyre|tire|rim)/i;
const WHEEL_EXCLUDE_RE = /(fender|mudguard|guard|arch|cover|steering|handle|axle|bolt|shadow|hubcap_static)/i;
const FRONT_RE = /(front|_fl\b|_fr\b|\.fl\b|\.fr\b|-fl\b|-fr\b|_f\b|nose)/i;
const REAR_RE = /(rear|back|_rl\b|_rr\b|\.rl\b|\.rr\b|-rl\b|-rr\b|_r\b)/i;
const PAINT_INCLUDE_RE = /(paint|body|chassis|shell)/i;
const PAINT_EXCLUDE_RE = /(glass|window|tyre|tire|rubber|chrome|trim|black|leather|lamp|light|red|wheel|steer|mirror|handle|interior|seat|prop)/i;
const HEADLIGHT_RE = /(headlight|head_light|headlamp|frontlight|\blamp\b|_lamp$)/i;
const TAILLIGHT_RE = /(taillight|tail_light|brakelight|brake_light|rearlight|backlight)/i;

/**
 * Resolves external GLB path for drivable cars, airplanes, taxis, autos, buses, and police vehicles.
 * Returns null for vehicles without a mapped external GLB slot.
 */
export function resolveExternalVehicleUrl(def: VehicleDef, isPolice = false): string | null {
  const idLow = def.id.toLowerCase();
  const nameLow = def.name.toLowerCase();
  if (def.category === 'Airplane' || idLow.includes('plane')) {
    return '/models/drivable_plane.glb';
  }
  if (def.category === 'Helicopter' || def.category === 'Motorcycle' || def.category === 'Sports Bike' || def.category === 'Scooter') {
    return null;
  }
  if (isPolice || def.category === 'Police Vehicle') {
    return '/models/police.glb';
  }
  if (def.category === 'Auto-Rickshaw' || idLow.includes('auto')) {
    return '/models/auto.glb';
  }
  if (def.category === 'Bus' || idLow.includes('bus')) {
    return '/models/bus.glb';
  }
  if (idLow.includes('taxi') || nameLow.includes('taxi')) {
    return '/models/taxi.glb';
  }
  if (
    def.engineStyle === 'car' ||
    def.category === 'Car' ||
    def.category === 'SUV' ||
    def.category === 'Supercar'
  ) {
    return '/models/drivable_car.glb';
  }
  return null;
}

function findWheelCandidates(root: THREE.Object3D): THREE.Object3D[] {
  const exactMatches: THREE.Object3D[] = [];
  root.traverse((obj) => {
    if (obj === root) return;
    if (WHEEL_EXACT_RE.test((obj.name || '').trim())) {
      exactMatches.push(obj);
    }
  });
  if (exactMatches.length > 0) {
    return exactMatches;
  }

  const matches: THREE.Object3D[] = [];
  root.traverse((obj) => {
    if (obj === root) return;
    const name = obj.name || '';
    if (!name) return;
    if (WHEEL_INCLUDE_RE.test(name) && !WHEEL_EXCLUDE_RE.test(name)) {
      matches.push(obj);
    }
  });
  const matchSet = new Set(matches);
  return matches.filter((obj) => {
    let p = obj.parent;
    while (p && p !== root) {
      if (matchSet.has(p)) return false;
      p = p.parent;
    }
    return true;
  });
}

function findNamedNodes(root: THREE.Object3D, pattern: RegExp): THREE.Object3D[] {
  const hits: THREE.Object3D[] = [];
  root.traverse((obj) => {
    if (obj === root) return;
    if (pattern.test((obj.name || '').trim())) {
      hits.push(obj);
    }
  });
  return hits;
}

function isContactShadowOrLight(obj: THREE.Object3D, headlightSpot: THREE.SpotLight | null): boolean {
  if (headlightSpot && (obj === headlightSpot || obj === headlightSpot.target)) return true;
  if ((obj as THREE.Mesh).isMesh) {
    const m = obj as THREE.Mesh;
    if (m.geometry instanceof THREE.PlaneGeometry && m.position.y < 0.08) return true;
  }
  return false;
}

/**
 * Loads the matching external GLB once (cached via AssetManager), clones it,
 * preserves native door hinges / steering pivots / seat & exit anchors, aligns
 * size/direction/ground height, enables shadows, and spins detected wheels/propellers.
 * Falls back silently to the procedural vehicle if the GLB file is absent or fails.
 */
export function applyExternalVehicleModel(
  rig: DrivableVehicleRig,
  def: VehicleDef,
  options?: {
    colorHex?: string;
    isPolice?: boolean;
    onLoaded?: (modelWrapper: THREE.Group, rig: DrivableVehicleRig) => void;
  }
): void {
  const url = resolveExternalVehicleUrl(def, options?.isPolice);
  if (!url) return;

  let isDisposed = false;
  const origDispose = rig.dispose;
  rig.dispose = () => {
    isDisposed = true;
    origDispose();
  };

  void assetManager.load(url).then((record) => {
    if (!record || isDisposed) return;

    const modelWrapper = new THREE.Group();
    modelWrapper.name = `ExternalVehicle_${def.id}`;
    const model = assetManager.cloneStatic(record);

    const paintMats: THREE.MeshStandardMaterial[] = [];
    const headMats: THREE.MeshStandardMaterial[] = [];
    const tailMats: THREE.MeshStandardMaterial[] = [];
    const ownClonedMats: THREE.Material[] = [];

    model.traverse((obj) => {
      if (!(obj as THREE.Mesh).isMesh) return;
      const mesh = obj as THREE.Mesh;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.frustumCulled = true;

      const handleMat = (mat: THREE.Material): THREE.Material => {
        const cloned = mat.clone();
        ownClonedMats.push(cloned);
        if (cloned instanceof THREE.MeshStandardMaterial) {
          const matName = cloned.name || '';
          const objName = mesh.name || '';
          if (HEADLIGHT_RE.test(matName) || HEADLIGHT_RE.test(objName)) {
            headMats.push(cloned);
          } else if (TAILLIGHT_RE.test(matName) || TAILLIGHT_RE.test(objName)) {
            tailMats.push(cloned);
          } else if (
            (PAINT_INCLUDE_RE.test(matName) || PAINT_INCLUDE_RE.test(objName)) &&
            !PAINT_EXCLUDE_RE.test(matName) &&
            !PAINT_EXCLUDE_RE.test(objName)
          ) {
            paintMats.push(cloned);
          }
        }
        return cloned;
      };

      if (Array.isArray(mesh.material)) mesh.material = mesh.material.map(handleMat);
      else if (mesh.material) mesh.material = handleMat(mesh.material);
    });

    modelWrapper.add(model);
    modelWrapper.updateMatrixWorld(true);

    // 1. Align forward direction to -Z.
    const rawBox = new THREE.Box3().setFromObject(model);
    const rawSize = rawBox.getSize(new THREE.Vector3());
    const rawWheels = findWheelCandidates(model);
    const isPlane = def.category === 'Airplane' || url.includes('drivable_plane');
    if (!isPlane && rawWheels.length >= 2) {
      const wheelBoxes = rawWheels.map((w) => ({
        obj: w,
        center: new THREE.Box3().setFromObject(w).getCenter(new THREE.Vector3()),
      }));
      const front = wheelBoxes.find((w) => FRONT_RE.test(w.obj.name));
      const rear = wheelBoxes.find((w) => REAR_RE.test(w.obj.name));
      if (front && rear) {
        const dir = new THREE.Vector3().subVectors(front.center, rear.center);
        if (Math.abs(dir.x) > Math.abs(dir.z)) {
          model.rotation.y = dir.x > 0 ? Math.PI / 2 : -Math.PI / 2;
        } else if (dir.z > 0) {
          model.rotation.y = Math.PI;
        }
      } else if (rawSize.x > rawSize.z * 1.15) {
        model.rotation.y = Math.PI / 2;
      }
    } else if (!isPlane && rawSize.x > rawSize.z * 1.15) {
      model.rotation.y = Math.PI / 2;
    }

    // 2. Scale uniformly to match old vehicle length.
    modelWrapper.updateMatrixWorld(true);
    const rotBox = new THREE.Box3().setFromObject(model);
    const rotSize = rotBox.getSize(new THREE.Vector3());
    if (rotSize.z > 0.1 && rig.length > 0.5) {
      model.scale.multiplyScalar(rig.length / rotSize.z);
    }

    // 3. Center X/Z and place tires flush at y = 0.
    modelWrapper.updateMatrixWorld(true);
    const scaledBox = new THREE.Box3().setFromObject(model);
    const scaledCenter = scaledBox.getCenter(new THREE.Vector3());
    model.position.x -= scaledCenter.x;
    model.position.z -= scaledCenter.z;
    model.position.y -= scaledBox.min.y;
    modelWrapper.updateMatrixWorld(true);

    // 4. Bind native steering pivots & wheel nodes directly when already properly pivoted
    //    (e.g. `drivable_car.glb` has `Steer_FL`/`Steer_FR` parents & centered `Wheel_*` nodes;
    //    `drivable_plane.glb` has centered `Wheel_L`/`Wheel_R`/`Wheel_Nose`).
    const newWheels: THREE.Object3D[] = [];
    const newSteerNodes: THREE.Object3D[] = [];
    const nativeSteerNodes = findNamedNodes(model, STEER_EXACT_RE);
    const wheelNodes = findWheelCandidates(model);

    if (nativeSteerNodes.length > 0 && wheelNodes.length > 0) {
      newSteerNodes.push(...nativeSteerNodes);
      newWheels.push(...wheelNodes);
    } else if (isPlane && wheelNodes.length > 0) {
      newWheels.push(...wheelNodes);
    } else if (wheelNodes.length > 0) {
      const wheelData = wheelNodes.map((w) => ({
        obj: w,
        center: new THREE.Box3().setFromObject(w).getCenter(new THREE.Vector3()),
      }));
      const minZ = Math.min(...wheelData.map((d) => d.center.z));
      const maxZ = Math.max(...wheelData.map((d) => d.center.z));
      const midZ = (minZ + maxZ) * 0.5;

      for (const d of wheelData) {
        const wCenterLocal = modelWrapper.worldToLocal(d.center.clone());
        const spinPivot = new THREE.Group();
        spinPivot.name = `${d.obj.name || 'Wheel'}_SpinPivot`;
        const isFront = FRONT_RE.test(d.obj.name) || (maxZ - minZ > 0.4 && d.center.z < midZ);
        if (isFront) {
          const steerPivot = new THREE.Group();
          steerPivot.name = `${d.obj.name || 'FrontWheel'}_SteerPivot`;
          steerPivot.position.copy(wCenterLocal);
          steerPivot.add(spinPivot);
          modelWrapper.add(steerPivot);
          newSteerNodes.push(steerPivot);
        } else {
          spinPivot.position.copy(wCenterLocal);
          modelWrapper.add(spinPivot);
        }
        modelWrapper.updateMatrixWorld(true);
        spinPivot.attach(d.obj);
        newWheels.push(spinPivot);
      }
    }

    // Bind native Propeller node for airplanes (`drivable_plane.glb`)
    const propHits = findNamedNodes(model, PROPELLER_EXACT_RE);
    if (propHits.length > 0) {
      rig.propeller = propHits[0];
    }

    if (options?.colorHex && paintMats.length > 0) {
      for (const m of paintMats) {
        if (!m.map) m.color.set(options.colorHex);
      }
    }

    // 5. Hide procedural meshes (keep contact shadow & headlight spot).
    for (const child of rig.root.children) {
      if (isContactShadowOrLight(child, rig.headlightSpot)) continue;
      child.visible = false;
    }

    rig.root.add(modelWrapper);
    rig.root.updateMatrixWorld(true);
    rig.root.userData.externalModelRoot = modelWrapper;

    // 6. Read live Seat_Driver / Seat_Pilot node into rig.seatOffset (in rig.root local space)
    const seatHits = findNamedNodes(modelWrapper, SEAT_ANCHOR_RE);
    if (seatHits.length > 0) {
      const seatWorld = new THREE.Vector3();
      seatHits[0].getWorldPosition(seatWorld);
      const seatLocal = rig.root.worldToLocal(seatWorld);
      rig.seatOffset.copy(seatLocal);
    }

    if (newWheels.length > 0) {
      rig.wheels.length = 0;
      rig.wheels.push(...newWheels);
    }
    if (newSteerNodes.length > 0) {
      rig.frontSteerNodes.length = 0;
      rig.frontSteerNodes.push(...newSteerNodes);
    }
    if (headMats.length > 0) rig.headlightMats.push(...headMats);
    if (tailMats.length > 0) rig.brakeLightMats.push(...tailMats);

    const prevSetColor = rig.setColor;
    rig.setColor = (hex: string) => {
      prevSetColor(hex);
      for (const m of paintMats) m.color.set(hex);
    };

    const prevDispose = rig.dispose;
    rig.dispose = () => {
      if (rig.root.userData.externalModelRoot === modelWrapper) {
        delete rig.root.userData.externalModelRoot;
      }
      modelWrapper.removeFromParent();
      for (const m of ownClonedMats) m.dispose();
      prevDispose();
    };

    options?.onLoaded?.(modelWrapper, rig);
  });
}
