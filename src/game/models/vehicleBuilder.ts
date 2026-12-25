import * as THREE from 'three';

export type TrafficVehicleKind = 'auto' | 'car' | 'taxi' | 'bus' | 'truck' | 'police';

export interface BuiltTrafficVehicle {
  group: THREE.Group;
  wheels: THREE.Object3D[];
  sirenRed?: THREE.Mesh;
  sirenBlue?: THREE.Mesh;
  length: number;
  width: number;
  height: number;
}

const wheelGeoCache = new Map<string, THREE.CylinderGeometry>();
function getWheelGeo(r: number, w: number): THREE.CylinderGeometry {
  const key = `${r.toFixed(2)}_${w.toFixed(2)}`;
  let g = wheelGeoCache.get(key);
  if (!g) {
    g = new THREE.CylinderGeometry(r, r, w, 10);
    g.rotateZ(Math.PI / 2);
    wheelGeoCache.set(key, g);
  }
  return g;
}

const sharedTireMat = new THREE.MeshStandardMaterial({ color: 0x16181c, roughness: 0.9, metalness: 0.04 });
const sharedGlassMat = new THREE.MeshStandardMaterial({ color: 0x1f2e3f, roughness: 0.14, metalness: 0.65 });
const sharedHeadMat = new THREE.MeshStandardMaterial({ color: 0xfff3c4, emissive: 0xffe49e, emissiveIntensity: 1.1 });
const sharedTailMat = new THREE.MeshStandardMaterial({ color: 0xb91c1c, emissive: 0xef4444, emissiveIntensity: 0.85 });

export function buildTrafficVehicle(
  kind: TrafficVehicleKind,
  truckBackSign?: THREE.Texture,
  shadowTex?: THREE.Texture
): BuiltTrafficVehicle {
  const group = new THREE.Group();
  const wheels: THREE.Object3D[] = [];
  let length = 4;
  let width = 1.9;
  let height = 1.6;
  let sirenRed: THREE.Mesh | undefined;
  let sirenBlue: THREE.Mesh | undefined;

  const addWheel = (x: number, y: number, z: number, r: number, w: number) => {
    const m = new THREE.Mesh(getWheelGeo(r, w), sharedTireMat);
    m.position.set(x, y, z);
    group.add(m);
    wheels.push(m);
  };

  if (kind === 'auto') {
    // Classic Indian yellow & green Auto-Rickshaw
    length = 2.65;
    width = 1.32;
    height = 1.72;
    const greenMat = new THREE.MeshStandardMaterial({ color: 0x15803d, roughness: 0.42, metalness: 0.18 });
    const yellowMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.45, metalness: 0.12 });
    const canopyMat = new THREE.MeshStandardMaterial({ color: 0x171717, roughness: 0.85 });

    const body = new THREE.Mesh(new THREE.BoxGeometry(1.26, 0.72, 2.3), greenMat);
    body.position.set(0, 0.56, 0.08);
    body.castShadow = true;
    group.add(body);

    const upper = new THREE.Mesh(new THREE.BoxGeometry(1.24, 0.28, 2.15), yellowMat);
    upper.position.set(0, 0.96, 0.06);
    group.add(upper);

    const roof = new THREE.Mesh(new THREE.BoxGeometry(1.22, 0.16, 1.95), canopyMat);
    roof.position.set(0, 1.62, 0.14);
    roof.castShadow = true;
    group.add(roof);

    // Pillars
    for (const sx of [-0.56, 0.56]) {
      for (const sz of [-0.74, 0.98]) {
        const p = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.6, 0.06), canopyMat);
        p.position.set(sx, 1.32, sz);
        group.add(p);
      }
    }

    const windshield = new THREE.Mesh(new THREE.BoxGeometry(1.06, 0.46, 0.05), sharedGlassMat);
    windshield.position.set(0, 1.3, -0.84);
    group.add(windshield);

    const head = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.14, 0.06), sharedHeadMat);
    head.position.set(0, 0.62, -1.09);
    group.add(head);

    addWheel(0, 0.22, -0.95, 0.22, 0.14);
    addWheel(-0.56, 0.22, 0.85, 0.22, 0.14);
    addWheel(0.56, 0.22, 0.85, 0.22, 0.14);
  } else if (kind === 'bus') {
    // Tall colorful Indian highway/city bus
    length = 9.4;
    width = 2.48;
    height = 3.25;
    const colors = [0xdc2626, 0xea580c, 0x1d4ed8, 0x0f766e];
    const bodyColor = colors[Math.floor(Math.random() * colors.length)];
    const bodyMat = new THREE.MeshStandardMaterial({ color: bodyColor, roughness: 0.42, metalness: 0.22 });
    const stripeMat = new THREE.MeshStandardMaterial({ color: 0xfde047, roughness: 0.45 });

    const chassis = new THREE.Mesh(new THREE.BoxGeometry(2.42, 2.38, 9.2), bodyMat);
    chassis.position.set(0, 1.65, 0);
    chassis.castShadow = true;
    chassis.receiveShadow = true;
    group.add(chassis);

    const stripe = new THREE.Mesh(new THREE.BoxGeometry(2.46, 0.26, 9.24), stripeMat);
    stripe.position.set(0, 1.15, 0);
    group.add(stripe);

    const winBand = new THREE.Mesh(new THREE.BoxGeometry(2.45, 0.85, 8.2), sharedGlassMat);
    winBand.position.set(0, 2.02, -0.1);
    group.add(winBand);

    const frontGlass = new THREE.Mesh(new THREE.BoxGeometry(2.18, 0.95, 0.08), sharedGlassMat);
    frontGlass.position.set(0, 2.04, -4.62);
    group.add(frontGlass);

    for (const sx of [-0.82, 0.82]) {
      const h = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.16, 0.06), sharedHeadMat);
      h.position.set(sx, 0.85, -4.63);
      group.add(h);
      const t = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.22, 0.06), sharedTailMat);
      t.position.set(sx, 0.88, 4.63);
      group.add(t);
    }

    addWheel(-1.12, 0.46, -2.9, 0.46, 0.3);
    addWheel(1.12, 0.46, -2.9, 0.46, 0.3);
    addWheel(-1.12, 0.46, 2.7, 0.46, 0.34);
    addWheel(1.12, 0.46, 2.7, 0.46, 0.34);
  } else if (kind === 'truck') {
    // Decorated Indian Cargo Truck with "HORN OK PLEASE" back sign
    length = 7.6;
    width = 2.4;
    height = 3.2;
    const cabColors = [0xd97706, 0xb91c1c, 0x0284c7, 0x15803d];
    const cabMat = new THREE.MeshStandardMaterial({
      color: cabColors[Math.floor(Math.random() * cabColors.length)],
      roughness: 0.45,
      metalness: 0.2,
    });
    const cargoMat = new THREE.MeshStandardMaterial({ color: 0x92400e, roughness: 0.78 });

    const bed = new THREE.Mesh(new THREE.BoxGeometry(2.34, 2.05, 5.1), cargoMat);
    bed.position.set(0, 1.95, 1.15);
    bed.castShadow = true;
    group.add(bed);

    const tarp = new THREE.Mesh(
      new THREE.BoxGeometry(2.38, 0.38, 5.16),
      new THREE.MeshStandardMaterial({ color: 0x1d4ed8, roughness: 0.82 })
    );
    tarp.position.set(0, 3.05, 1.15);
    group.add(tarp);

    const cab = new THREE.Mesh(new THREE.BoxGeometry(2.26, 1.85, 2.1), cabMat);
    cab.position.set(0, 1.62, -2.55);
    cab.castShadow = true;
    group.add(cab);

    const windshield = new THREE.Mesh(new THREE.BoxGeometry(1.92, 0.65, 0.08), sharedGlassMat);
    windshield.position.set(0, 2.02, -3.62);
    group.add(windshield);

    if (truckBackSign) {
      const sign = new THREE.Mesh(
        new THREE.PlaneGeometry(2.2, 1.65),
        new THREE.MeshStandardMaterial({ map: truckBackSign, roughness: 0.55 })
      );
      sign.position.set(0, 1.95, 3.72);
      group.add(sign);
    }

    for (const sx of [-0.78, 0.78]) {
      const h = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.16, 0.06), sharedHeadMat);
      h.position.set(sx, 0.88, -3.63);
      group.add(h);
      const t = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.18, 0.06), sharedTailMat);
      t.position.set(sx, 0.82, 3.72);
      group.add(t);
    }

    addWheel(-1.08, 0.48, -2.5, 0.48, 0.32);
    addWheel(1.08, 0.48, -2.5, 0.48, 0.32);
    addWheel(-1.08, 0.48, 2.1, 0.48, 0.36);
    addWheel(1.08, 0.48, 2.1, 0.48, 0.36);
  } else {
    // Car, Taxi, or Police interceptor
    length = 4.25;
    width = 1.88;
    height = 1.48;
    const isTaxi = kind === 'taxi';
    const isPolice = kind === 'police';
    const carColors = [0xf8fafc, 0xcbd5e1, 0x334155, 0x2563eb, 0xdc2626, 0xd97706];
    const color = isPolice ? 0xf8fafc : isTaxi ? 0x111827 : carColors[Math.floor(Math.random() * carColors.length)];
    const bodyMat = new THREE.MeshPhysicalMaterial({
      color,
      metalness: 0.52,
      roughness: 0.28,
      clearcoat: 0.85,
    });

    const lower = new THREE.Mesh(new THREE.BoxGeometry(1.82, 0.62, 4.1), bodyMat);
    lower.position.set(0, 0.62, 0);
    lower.castShadow = true;
    lower.receiveShadow = true;
    group.add(lower);

    const roofMat = isTaxi
      ? new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.35 })
      : isPolice
      ? new THREE.MeshStandardMaterial({ color: 0x1e3a8a, roughness: 0.32 })
      : bodyMat;

    const cabin = new THREE.Mesh(new THREE.BoxGeometry(1.62, 0.56, 2.1), roofMat);
    cabin.position.set(0, 1.18, 0.12);
    cabin.castShadow = true;
    group.add(cabin);

    const glassBand = new THREE.Mesh(new THREE.BoxGeometry(1.66, 0.42, 1.88), sharedGlassMat);
    glassBand.position.set(0, 1.16, 0.12);
    group.add(glassBand);

    if (isPolice) {
      const barBase = new THREE.Mesh(new THREE.BoxGeometry(1.05, 0.08, 0.24), sharedTireMat);
      barBase.position.set(0, 1.5, 0.02);
      group.add(barBase);
      sirenRed = new THREE.Mesh(
        new THREE.BoxGeometry(0.45, 0.12, 0.2),
        new THREE.MeshBasicMaterial({ color: 0xff2b2b })
      );
      sirenRed.position.set(-0.28, 1.57, 0.02);
      group.add(sirenRed);
      sirenBlue = new THREE.Mesh(
        new THREE.BoxGeometry(0.45, 0.12, 0.2),
        new THREE.MeshBasicMaterial({ color: 0x2563eb })
      );
      sirenBlue.position.set(0.28, 1.57, 0.02);
      group.add(sirenBlue);
    }

    for (const sx of [-0.66, 0.66]) {
      const h = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.14, 0.06), sharedHeadMat);
      h.position.set(sx, 0.66, -2.07);
      group.add(h);
      const t = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.14, 0.06), sharedTailMat);
      t.position.set(sx, 0.68, 2.07);
      group.add(t);
    }

    addWheel(-0.88, 0.34, -1.32, 0.34, 0.24);
    addWheel(0.88, 0.34, -1.32, 0.34, 0.24);
    addWheel(-0.88, 0.34, 1.28, 0.34, 0.24);
    addWheel(0.88, 0.34, 1.28, 0.34, 0.24);
  }

  if (shadowTex) {
    const sh = new THREE.Mesh(
      new THREE.PlaneGeometry(width * 1.35, length * 1.22),
      new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, opacity: 0.48, depthWrite: false })
    );
    sh.rotation.x = -Math.PI / 2;
    sh.position.y = 0.03;
    group.add(sh);
  }

  return { group, wheels, sirenRed, sirenBlue, length, width, height };
}
