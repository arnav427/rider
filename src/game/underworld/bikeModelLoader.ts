import * as THREE from 'three';
import { assetManager } from './assetManager';
import type { DrivableVehicleRig } from './vehicleBuilder';

const BIKE_GLB_URL = '/models/bike.glb';

const WHEEL_INCLUDE_RE = /(wheel|tyre|tire|rim)/i;
const WHEEL_EXCLUDE_RE = /(fender|mudguard|guard|fork|caliper|chain|handle|bar|steering|steer|arch|cover|housing|stand|kick|pedal|axle|bolt|screw|shadow)/i;
const HANDLEBAR_RE = /(handlebarassembly|handlebar|handlebars|frontsteering|front_steering|steering_assembly|triple_tree)/i;
const FRONT_RE = /(front|_f\b|\.f\b|-f\b|fw\b)/i;
const REAR_RE = /(rear|back|_r\b|\.r\b|-r\b|rw\b)/i;
const PAINT_RE = /(paint|body|tank|fairing|cowl|fender)/i;
const HEADLIGHT_RE = /(headlight|head_light|headlamp|frontlight)/i;
const TAILLIGHT_RE = /(taillight|tail_light|brakelight|brake_light|rearlight|backlight)/i;

let warnedNoWheels = false;
let warnedNoHandlebar = false;

function findWheelCandidates(root: THREE.Object3D): THREE.Object3D[] {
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

function findHandlebarAssembly(root: THREE.Object3D): THREE.Object3D | null {
  let found: THREE.Object3D | null = null;
  root.traverse((obj) => {
    if (found || obj === root) return;
    if (HANDLEBAR_RE.test(obj.name || '')) {
      found = obj;
    }
  });
  return found;
}

function isDescendantOf(node: THREE.Object3D, ancestor: THREE.Object3D): boolean {
  let p = node.parent;
  while (p) {
    if (p === ancestor) return true;
    p = p.parent;
  }
  return false;
}

function isContactShadowOrLight(obj: THREE.Object3D, headlightSpot: THREE.SpotLight | null): boolean {
  if (headlightSpot && (obj === headlightSpot || obj === headlightSpot.target)) return true;
  if ((obj as THREE.Mesh).isMesh) {
    const m = obj as THREE.Mesh;
    if (m.geometry instanceof THREE.PlaneGeometry && m.position.y < 0.08) return true;
  }
  return false;
}

export interface ExternalBikeOptions {
  colorHex?: string;
  targetLength?: number;
  onStatus?: (msg: string) => void;
}

export function applyExternalBikeModel(rig: DrivableVehicleRig, options?: ExternalBikeOptions): void {
  let isDisposed = false;
  const origDispose = rig.dispose;
  rig.dispose = () => {
    isDisposed = true;
    origDispose();
  };

  void assetManager.load(BIKE_GLB_URL).then((record) => {
    if (!record || isDisposed) return;

    const modelWrapper = new THREE.Group();
    modelWrapper.name = 'ExternalBikeGLB';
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
          } else if (PAINT_RE.test(matName) || PAINT_RE.test(objName)) {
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

    if (rawWheels.length >= 2) {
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
    } else if (rawSize.x > rawSize.z * 1.15) {
      model.rotation.y = Math.PI / 2;
    }

    // 2. Uniformly scale to match the old bike length (2.22m).
    modelWrapper.updateMatrixWorld(true);
    const rotBox = new THREE.Box3().setFromObject(model);
    const rotSize = rotBox.getSize(new THREE.Vector3());
    const targetLength = options?.targetLength ?? rig.length;
    if (rotSize.z > 0.05 && Number.isFinite(targetLength) && targetLength > 0.5) {
      model.scale.multiplyScalar(targetLength / rotSize.z);
    }

    // 3. Center horizontally and ground flush at y = 0.
    modelWrapper.updateMatrixWorld(true);
    const scaledBox = new THREE.Box3().setFromObject(model);
    const scaledCenter = scaledBox.getCenter(new THREE.Vector3());
    model.position.x -= scaledCenter.x;
    model.position.z -= scaledCenter.z;
    model.position.y -= scaledBox.min.y;
    modelWrapper.updateMatrixWorld(true);

    // 4. Wrap handlebar / steering assembly if present so turning turns the handlebars & forks.
    const newSteerNodes: THREE.Object3D[] = [];
    const handlebarNode = findHandlebarAssembly(model);
    if (handlebarNode) {
      const hbPosWorld = new THREE.Vector3();
      handlebarNode.getWorldPosition(hbPosWorld);
      const hbPosInWrapper = modelWrapper.worldToLocal(hbPosWorld.clone());
      const hbSteerPivot = new THREE.Group();
      hbSteerPivot.name = 'HandlebarSteerPivot';
      hbSteerPivot.position.copy(hbPosInWrapper);
      modelWrapper.add(hbSteerPivot);
      modelWrapper.updateMatrixWorld(true);
      hbSteerPivot.attach(handlebarNode);
      newSteerNodes.push(hbSteerPivot);
    } else if (!warnedNoHandlebar) {
      warnedNoHandlebar = true;
      assetManager.recordWarning('bike.glb has no separate HandlebarAssembly node; only front wheel will steer (if separated).');
    }

    // 5. Wrap separate wheel parts in centered pivots aligned to their parent coordinate space.
    const newWheels: THREE.Object3D[] = [];
    const wheelNodes = findWheelCandidates(model);
    if (wheelNodes.length === 0) {
      if (!warnedNoWheels) {
        warnedNoWheels = true;
        const msg = 'bike.glb has no separate wheel parts — keeping bike model static without wheel spin.';
        assetManager.recordWarning(msg);
        options?.onStatus?.(msg);
      }
    } else {
      const wheelData = wheelNodes.map((w) => {
        const box = new THREE.Box3().setFromObject(w);
        return { obj: w, center: box.getCenter(new THREE.Vector3()) };
      });

      const explicitFront = wheelData.find((d) => FRONT_RE.test(d.obj.name));
      const frontWheelObj =
        explicitFront?.obj ??
        wheelData.reduce((best, cur) => (cur.center.z < best.center.z ? cur : best)).obj;

      for (const d of wheelData) {
        const insideHandlebar = Boolean(handlebarNode && isDescendantOf(d.obj, handlebarNode));
        const attachParent = insideHandlebar && handlebarNode ? handlebarNode : modelWrapper;
        attachParent.updateMatrixWorld(true);
        const wCenterLocal = attachParent.worldToLocal(d.center.clone());

        const spinPivot = new THREE.Group();
        spinPivot.name = `${d.obj.name || 'Wheel'}_SpinPivot`;

        if (d.obj === frontWheelObj && !insideHandlebar) {
          const steerPivot = new THREE.Group();
          steerPivot.name = `${d.obj.name || 'FrontWheel'}_SteerPivot`;
          steerPivot.position.copy(wCenterLocal);
          steerPivot.add(spinPivot);
          attachParent.add(steerPivot);
          newSteerNodes.push(steerPivot);
        } else {
          spinPivot.position.copy(wCenterLocal);
          attachParent.add(spinPivot);
        }

        attachParent.updateMatrixWorld(true);
        spinPivot.attach(d.obj);
        newWheels.push(spinPivot);
      }
    }

    // 6. Apply color override only to untextured paint materials.
    if (options?.colorHex) {
      for (const m of paintMats) {
        if (!m.map) m.color.set(options.colorHex);
      }
    }

    // 7. Hide procedural bike meshes while keeping headlight spotlight & contact shadow plane.
    for (const child of rig.root.children) {
      if (isContactShadowOrLight(child, rig.headlightSpot)) continue;
      child.visible = false;
    }

    rig.root.add(modelWrapper);

    // 8. Wire wheel spin, handlebar steering, lights, and paint.
    rig.wheels.length = 0;
    rig.wheels.push(...newWheels);
    rig.frontSteerNodes.length = 0;
    rig.frontSteerNodes.push(...newSteerNodes);

    if (headMats.length > 0) rig.headlightMats.push(...headMats);
    if (tailMats.length > 0) rig.brakeLightMats.push(...tailMats);

    const prevSetColor = rig.setColor;
    rig.setColor = (hex: string) => {
      prevSetColor(hex);
      for (const m of paintMats) m.color.set(hex);
    };

    const prevDispose = rig.dispose;
    rig.dispose = () => {
      modelWrapper.removeFromParent();
      for (const m of ownClonedMats) m.dispose();
      prevDispose();
    };
  });
}
