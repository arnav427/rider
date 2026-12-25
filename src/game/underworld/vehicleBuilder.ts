import * as THREE from 'three';
import type { VehicleDef } from './types';

export interface DrivableVehicleRig {
  root: THREE.Group;
  wheels: THREE.Object3D[];
  frontSteerNodes: THREE.Object3D[];
  headlightMats: THREE.MeshStandardMaterial[];
  brakeLightMats: THREE.MeshStandardMaterial[];
  headlightSpot: THREE.SpotLight | null;
  sirenRed?: THREE.Mesh;
  sirenBlue?: THREE.Mesh;
  mainRotor?: THREE.Object3D;
  tailRotor?: THREE.Object3D;
  propeller?: THREE.Object3D;
  paintMat: THREE.MeshPhysicalMaterial;
  length: number;
  width: number;
  height: number;
  seatOffset: THREE.Vector3;
  isTwoWheeler: boolean;
  isAircraft: boolean;
  setColor: (hex: string) => void;
  setLights: (headlightsOn: boolean, braking: boolean) => void;
  dispose: () => void;
}

// Shared immutable materials (never disposed by individual vehicle instances)
const SH = {
  tire: new THREE.MeshStandardMaterial({ color: 0x15171b, roughness: 0.92, metalness: 0.04 }),
  rim: new THREE.MeshStandardMaterial({ color: 0xd4dde8, roughness: 0.22, metalness: 0.9 }),
  disc: new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.35, metalness: 0.85 }),
  caliperRed: new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.35, metalness: 0.45 }),
  chrome: new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.14, metalness: 0.96 }),
  darkTrim: new THREE.MeshStandardMaterial({ color: 0x1e2229, roughness: 0.56, metalness: 0.32 }),
  carbon: new THREE.MeshStandardMaterial({ color: 0x181a20, roughness: 0.42, metalness: 0.48 }),
  grille: new THREE.MeshStandardMaterial({ color: 0x0f1216, roughness: 0.72, metalness: 0.4 }),
  interior: new THREE.MeshStandardMaterial({ color: 0x20242c, roughness: 0.88, metalness: 0.05 }),
  seatLeather: new THREE.MeshStandardMaterial({ color: 0x2b2523, roughness: 0.74, metalness: 0.08 }),
  seatTan: new THREE.MeshStandardMaterial({ color: 0x6b4a32, roughness: 0.78, metalness: 0.06 }),
  glass: new THREE.MeshPhysicalMaterial({
    color: 0x142436,
    roughness: 0.08,
    metalness: 0.15,
    transparent: true,
    opacity: 0.54,
    clearcoat: 1.0,
    clearcoatRoughness: 0.05,
  }),
  plate: new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.45, metalness: 0.15 }),
  amber: new THREE.MeshStandardMaterial({ color: 0xf59e0b, emissive: 0xd97706, emissiveIntensity: 0.45, roughness: 0.2 }),
  rotorBlade: new THREE.MeshStandardMaterial({ color: 0x11151b, roughness: 0.44, metalness: 0.45 }),
  woodBed: new THREE.MeshStandardMaterial({ color: 0x7c4318, roughness: 0.82, metalness: 0.05 }),
  engineMetal: new THREE.MeshStandardMaterial({ color: 0x4b5563, roughness: 0.38, metalness: 0.78 }),
};

// Orient an XY ExtrudeGeometry profile so +X -> -Z (FRONT of vehicle), +Y -> +Y, extruded width -> X
function createProfileGeo(points: Array<[number, number]>, width: number, bevel = 0.06, segs = 2): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(points[0][0], points[0][1]);
  for (let i = 1; i < points.length; i++) {
    shape.lineTo(points[i][0], points[i][1]);
  }
  shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: Math.max(0.04, width - bevel * 2),
    bevelEnabled: bevel > 0,
    bevelThickness: bevel,
    bevelSize: bevel * 0.85,
    bevelSegments: segs,
    curveSegments: 8,
  });
  geo.translate(0, 0, -(width - bevel * 2) * 0.5);
  geo.rotateY(Math.PI / 2);
  geo.computeVertexNormals();
  return geo;
}

// Create rounded radial tire + multi-spoke alloy rim + brake rotor + caliper
function createDetailedWheel(r: number, w: number, trackGeo: (g: THREE.BufferGeometry) => THREE.BufferGeometry, sportCaliper = false): THREE.Group {
  const g = new THREE.Group();

  // Tire cross-section in LatheGeometry (revolved around Y, then rotated Z by PI/2 so axle is X)
  const hw = w * 0.5;
  const innerR = r * 0.63;
  const shoulderR = r * 0.96;
  const profile: THREE.Vector2[] = [
    new THREE.Vector2(innerR, -hw * 0.86),
    new THREE.Vector2(r * 0.82, -hw),
    new THREE.Vector2(shoulderR, -hw * 0.96),
    new THREE.Vector2(r, -hw * 0.72),
    new THREE.Vector2(r, hw * 0.72),
    new THREE.Vector2(shoulderR, hw * 0.96),
    new THREE.Vector2(r * 0.82, hw),
    new THREE.Vector2(innerR, hw * 0.86),
    new THREE.Vector2(innerR, -hw * 0.86),
  ];
  const tireGeo = trackGeo(new THREE.LatheGeometry(profile, 18));
  const tire = new THREE.Mesh(tireGeo, SH.tire);
  tire.rotation.z = Math.PI / 2;
  tire.castShadow = true;
  g.add(tire);

  // Recessed rim barrel
  const barrel = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(innerR * 1.02, innerR * 1.02, w * 0.76, 16)), SH.darkTrim);
  barrel.rotation.z = Math.PI / 2;
  g.add(barrel);

  // Brake disc rotor inside rim
  const disc = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(innerR * 0.74, innerR * 0.74, w * 0.16, 14)), SH.disc);
  disc.rotation.z = Math.PI / 2;
  g.add(disc);

  // Colored brake caliper
  if (sportCaliper) {
    const cal = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(w * 0.24, innerR * 0.42, innerR * 0.3)), SH.caliperRed);
    cal.position.set(0, innerR * 0.18, innerR * 0.56);
    g.add(cal);
  }

  // Rim outer lip rings (both faces)
  const lipGeo = trackGeo(new THREE.TorusGeometry(innerR * 0.96, r * 0.04, 8, 18));
  for (const sx of [-1, 1]) {
    const lip = new THREE.Mesh(lipGeo, SH.rim);
    lip.rotation.y = Math.PI / 2;
    lip.position.x = sx * hw * 0.78;
    g.add(lip);
  }

  // 5 alloy spokes
  const spokeGeo = trackGeo(new THREE.BoxGeometry(w * 0.88, innerR * 1.88, r * 0.1));
  for (let i = 0; i < 5; i++) {
    const sp = new THREE.Mesh(spokeGeo, SH.rim);
    sp.rotation.x = (i / 5) * Math.PI * 2;
    g.add(sp);
  }

  // Center hub cap
  const hub = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(r * 0.16, r * 0.16, w * 0.94, 10)), SH.chrome);
  hub.rotation.z = Math.PI / 2;
  g.add(hub);

  return g;
}

export function buildDrivableVehicle(
  def: VehicleDef,
  options?: { colorOverride?: string; isPolice?: boolean; truckSign?: THREE.Texture; shadowTex?: THREE.Texture; playerLight?: boolean }
): DrivableVehicleRig {
  const root = new THREE.Group();
  const wheels: THREE.Object3D[] = [];
  const frontSteerNodes: THREE.Object3D[] = [];
  const headlightMats: THREE.MeshStandardMaterial[] = [];
  const brakeLightMats: THREE.MeshStandardMaterial[] = [];
  const ownGeos: THREE.BufferGeometry[] = [];
  const ownMats: THREE.Material[] = [];

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    ownGeos.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    ownMats.push(m);
    return m;
  };

  let sirenRed: THREE.Mesh | undefined;
  let sirenBlue: THREE.Mesh | undefined;
  let mainRotor: THREE.Object3D | undefined;
  let tailRotor: THREE.Object3D | undefined;
  let propeller: THREE.Object3D | undefined;
  const isPolice = Boolean(options?.isPolice) || def.category === 'Police Vehicle';

  const paintMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: new THREE.Color(isPolice ? '#f8fafc' : options?.colorOverride || def.defaultColor),
      metalness:
        def.category === 'Supercar' || def.category === 'Airplane' || def.category === 'Sports Bike'
          ? 0.78
          : def.category === 'Bus' || def.category === 'Truck' || def.category === 'Army Vehicle'
            ? 0.24
            : 0.56,
      roughness: def.category === 'Supercar' || def.category === 'Sports Bike' ? 0.15 : def.category === 'Army Vehicle' ? 0.66 : 0.28,
      clearcoat: def.category === 'Army Vehicle' ? 0.12 : 0.96,
      clearcoatRoughness: 0.08,
    })
  );
  const secMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: new THREE.Color(isPolice ? '#1e3a8a' : def.secondaryColor),
      roughness: 0.36,
      metalness: 0.42,
      clearcoat: 0.5,
    })
  );

  const mkHead = () => {
    const m = trackMat(new THREE.MeshStandardMaterial({ color: 0xfff8dc, emissive: 0xffe49c, emissiveIntensity: 0.35, roughness: 0.1 }));
    headlightMats.push(m);
    return m;
  };
  const mkBrake = () => {
    const m = trackMat(new THREE.MeshStandardMaterial({ color: 0x991b1b, emissive: 0xef4444, emissiveIntensity: 0.4, roughness: 0.18 }));
    brakeLightMats.push(m);
    return m;
  };

  let length = 4.2;
  let width = 1.9;
  let height = 1.5;
  let seatOffset = new THREE.Vector3(0, 0.9, 0.1);
  let isTwoWheeler = false;
  let isAircraft = false;

  const addSteerWheel = (x: number, y: number, z: number, r: number, w: number, steer: boolean, sportCaliper = false) => {
    const node = new THREE.Group();
    node.position.set(x, y, z);
    const wh = createDetailedWheel(r, w, trackGeo, sportCaliper);
    node.add(wh);
    root.add(node);
    wheels.push(wh);
    if (steer) frontSteerNodes.push(node);
  };

  const addBox = (x: number, y: number, z: number, w: number, h: number, d: number, mat: THREE.Material, cast = false) => {
    const m = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(w, h, d)), mat);
    m.position.set(x, y, z);
    m.castShadow = cast;
    m.receiveShadow = true;
    root.add(m);
    return m;
  };

  // =========================================================================
  // MOTORCYCLES, SCOOTERS & SPORTS BIKES
  // =========================================================================
  if (def.category === 'Motorcycle' || def.category === 'Scooter' || def.category === 'Sports Bike') {
    isTwoWheeler = true;
    const isScooter = def.category === 'Scooter';
    const isSport = def.category === 'Sports Bike';
    length = 2.22;
    width = 0.84;
    height = 1.28;
    seatOffset.set(0, 0.78, 0.22);

    const wr = isScooter ? 0.25 : 0.34;
    addSteerWheel(0, wr, -0.74, wr, isScooter ? 0.12 : 0.14, true, isSport);
    addSteerWheel(0, wr, 0.76, wr, isSport ? 0.2 : 0.16, false, isSport);

    // Front & rear fenders
    const frontFender = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(wr + 0.04, wr + 0.04, 0.18, 12, 1, true, -0.6, 1.8)), paintMat);
    frontFender.rotation.z = Math.PI / 2;
    frontFender.position.set(0, wr, -0.74);
    root.add(frontFender);

    // Twin telescopic front forks
    for (const sx of [-0.11, 0.11]) {
      const fork = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.022, 0.025, 0.78, 8)), isSport ? SH.amber : SH.chrome);
      fork.position.set(sx, wr + 0.34, -0.62);
      fork.rotation.x = -0.34;
      fork.castShadow = true;
      root.add(fork);
    }

    // Handlebars (TubeGeometry curve) + grips + mirrors
    const barCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.36, isSport ? 0.94 : 1.07, -0.4),
      new THREE.Vector3(-0.18, isSport ? 0.98 : 1.04, -0.49),
      new THREE.Vector3(0, isSport ? 0.98 : 1.02, -0.51),
      new THREE.Vector3(0.18, isSport ? 0.98 : 1.04, -0.49),
      new THREE.Vector3(0.36, isSport ? 0.94 : 1.07, -0.4),
    ]);
    root.add(new THREE.Mesh(trackGeo(new THREE.TubeGeometry(barCurve, 12, 0.018, 6, false)), SH.darkTrim));
    for (const sx of [-1, 1]) {
      // Handle grips
      const grip = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.026, 0.026, 0.13, 8)), SH.tire);
      grip.rotation.z = Math.PI / 2;
      grip.position.set(sx * 0.33, isSport ? 0.94 : 1.07, -0.4);
      root.add(grip);
      // Mirror stalks & housings
      const stalk = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.008, 0.008, 0.18, 6)), SH.darkTrim);
      stalk.position.set(sx * 0.28, isSport ? 1.06 : 1.18, -0.46);
      stalk.rotation.z = sx * -0.4;
      root.add(stalk);
      addBox(sx * 0.35, isSport ? 1.13 : 1.25, -0.47, 0.1, 0.06, 0.04, SH.carbon);
    }

    if (isScooter) {
      // Sculpted step-through scooter body profile
      const bodyGeo = createProfileGeo(
        [
          [-0.9, 0.42],
          [0.32, 0.34],
          [0.44, 0.86],
          [0.24, 0.96],
          [0.08, 0.46],
          [-0.36, 0.46],
          [-0.5, 0.72],
          [-0.86, 0.74],
        ],
        0.52,
        0.07,
        2
      );
      const body = new THREE.Mesh(trackGeo(bodyGeo), paintMat);
      body.castShadow = true;
      root.add(body);
      // Floor mat
      addBox(0, 0.47, -0.1, 0.42, 0.03, 0.56, SH.tire);
      // Seat
      addBox(0, 0.78, 0.34, 0.34, 0.11, 0.72, SH.seatLeather, true);
      // Rear grab rail
      const grab = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(0.16, 0.02, 6, 12, Math.PI)), SH.chrome);
      grab.rotation.x = Math.PI / 2;
      grab.position.set(0, 0.8, 0.72);
      root.add(grab);
      // Headlight pod
      const pod = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.09, 0.11, 0.14, 12)), mkHead());
      pod.rotation.x = Math.PI / 2;
      pod.position.set(0, 0.98, -0.52);
      root.add(pod);
    } else {
      // Tubular frame rails
      for (const sx of [-0.14, 0.14]) {
        const frameCurve = new THREE.CatmullRomCurve3([
          new THREE.Vector3(sx, 0.9, -0.44),
          new THREE.Vector3(sx * 1.1, 0.78, -0.05),
          new THREE.Vector3(sx, 0.56, 0.25),
          new THREE.Vector3(sx, 0.38, 0.74),
        ]);
        root.add(new THREE.Mesh(trackGeo(new THREE.TubeGeometry(frameCurve, 10, 0.022, 6, false)), isSport ? secMat : SH.darkTrim));
      }

      // Finned engine block + crankcase
      addBox(0, 0.54, 0.02, 0.28, 0.32, 0.46, SH.engineMetal, true);
      for (let i = 0; i < 4; i++) {
        addBox(0, 0.52 + i * 0.06, -0.02, 0.32, 0.018, 0.28, SH.chrome);
      }

      // Sculpted teardrop fuel tank (beveled profile)
      const tankGeo = createProfileGeo(
        [
          [-0.18, 0.78],
          [0.36, 0.76],
          [0.44, 0.88],
          [0.24, 1.05],
          [-0.08, 0.98],
          [-0.22, 0.86],
        ],
        isSport ? 0.38 : 0.32,
        0.075,
        2
      );
      const tank = new THREE.Mesh(trackGeo(tankGeo), paintMat);
      tank.castShadow = true;
      root.add(tank);

      // Swept chrome exhaust pipe + muffler canister
      const exhCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(0.14, 0.48, -0.18),
        new THREE.Vector3(0.18, 0.32, 0.05),
        new THREE.Vector3(0.22, 0.36, 0.48),
        new THREE.Vector3(0.23, isSport ? 0.52 : 0.42, 0.92),
      ]);
      root.add(new THREE.Mesh(trackGeo(new THREE.TubeGeometry(exhCurve, 12, 0.028, 8, false)), SH.chrome));
      const muffler = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.052, 0.044, 0.54, 10)), isSport ? SH.carbon : SH.chrome);
      muffler.rotation.x = Math.PI / 2 - (isSport ? 0.22 : 0.08);
      muffler.position.set(0.23, isSport ? 0.52 : 0.42, 0.82);
      root.add(muffler);

      if (isSport) {
        // Sculpted side aero fairings
        const fairGeo = createProfileGeo(
          [
            [0.0, 0.46],
            [0.52, 0.42],
            [0.64, 0.76],
            [0.44, 0.98],
            [0.14, 0.82],
          ],
          0.42,
          0.04,
          1
        );
        const fair = new THREE.Mesh(trackGeo(fairGeo), paintMat);
        fair.castShadow = true;
        root.add(fair);
        // Double-bubble tinted windscreen
        const ws = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.16, 0.22, 0.32, 10, 1, true, -0.9, 1.8)), SH.glass);
        ws.rotation.x = -0.65;
        ws.position.set(0, 1.07, -0.5);
        root.add(ws);
        // Sharp tail cowl
        const tailGeo = createProfileGeo(
          [
            [-0.96, 0.88],
            [-0.3, 0.78],
            [-0.3, 0.88],
            [-0.92, 1.0],
          ],
          0.26,
          0.03,
          1
        );
        root.add(new THREE.Mesh(trackGeo(tailGeo), paintMat));
      }

      // Split/padded rider seat
      addBox(0, isSport ? 0.82 : 0.8, 0.34, 0.26, 0.09, 0.52, SH.seatLeather, true);
      addBox(0, isSport ? 0.91 : 0.82, 0.68, 0.22, 0.08, 0.28, SH.seatLeather);

      // Projector headlight cowl
      const cowl = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.12, 12, 10)), isSport ? paintMat : SH.chrome);
      cowl.scale.set(1.1, 0.95, 1.15);
      cowl.position.set(0, isSport ? 0.9 : 0.92, -0.62);
      root.add(cowl);
      const lens = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.08, 0.08, 0.04, 12)), mkHead());
      lens.rotation.x = Math.PI / 2;
      lens.position.set(0, isSport ? 0.9 : 0.92, -0.74);
      root.add(lens);

      // Digital instrument gauge
      addBox(0, isSport ? 1.02 : 1.06, -0.52, 0.16, 0.06, 0.08, SH.darkTrim);
    }

    const tail = addBox(0, isSport ? 0.92 : 0.84, 0.92, 0.16, 0.05, 0.05, mkBrake());
    tail.rotation.x = 0.2;
    addBox(0, 0.72, 0.96, 0.18, 0.11, 0.02, SH.plate);

    // =========================================================================
    // AUTO-RICKSHAW (Indian 3-Wheeler)
    // =========================================================================
  } else if (def.category === 'Auto-Rickshaw') {
    length = 2.75;
    width = 1.42;
    height = 1.82;
    seatOffset.set(0, 0.96, 0.08);

    const bodyGeo = createProfileGeo(
      [
        [-1.24, 0.34],
        [1.12, 0.34],
        [1.22, 0.56],
        [1.06, 0.98],
        [0.45, 0.92],
        [-0.3, 0.92],
        [-0.32, 1.05],
        [-1.24, 1.02],
      ],
      1.34,
      0.06,
      2
    );
    const body = new THREE.Mesh(trackGeo(bodyGeo), paintMat);
    body.castShadow = true;
    root.add(body);
    // Green lower band
    addBox(0, 0.54, 0.08, 1.38, 0.38, 2.28, secMat);
    // Soft curved canopy roof
    const roofGeo = createProfileGeo(
      [
        [-1.24, 1.6],
        [0.84, 1.6],
        [0.92, 1.72],
        [0.6, 1.8],
        [-1.02, 1.8],
        [-1.28, 1.72],
      ],
      1.32,
      0.06,
      2
    );
    const roof = new THREE.Mesh(trackGeo(roofGeo), SH.tire);
    roof.castShadow = true;
    root.add(roof);
    // Windshield + pillars
    const ws = addBox(0, 1.32, -0.84, 1.12, 0.52, 0.05, SH.glass);
    ws.rotation.x = -0.18;
    for (const sx of [-0.6, 0.6]) {
      for (const sz of [-0.76, 0.08, 1.04]) {
        addBox(sx, 1.34, sz, 0.055, 0.66, 0.055, SH.darkTrim, true);
      }
    }
    // Bench seats
    addBox(0, 0.62, 0.68, 1.1, 0.24, 0.45, SH.seatTan);
    addBox(0, 0.88, 0.88, 1.1, 0.42, 0.14, SH.seatTan);
    addBox(0, 0.62, -0.25, 0.42, 0.2, 0.36, SH.seatTan);
    // Front round headlight + plate
    const h = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.11, 0.11, 0.06, 12)), mkHead());
    h.rotation.x = Math.PI / 2;
    h.position.set(0, 0.68, -1.24);
    root.add(h);
    addBox(0, 0.42, -1.25, 0.38, 0.14, 0.03, SH.plate);
    for (const sx of [-0.46, 0.46]) addBox(sx, 0.62, 1.25, 0.22, 0.1, 0.04, mkBrake());

    addSteerWheel(0, 0.24, -0.96, 0.24, 0.15, true);
    addSteerWheel(-0.6, 0.24, 0.84, 0.24, 0.16, false);
    addSteerWheel(0.6, 0.24, 0.84, 0.24, 0.16, false);

    // =========================================================================
    // INDIAN CARGO TRUCK & ARMY TRUCK
    // =========================================================================
  } else if (def.category === 'Truck') {
    length = 7.4;
    width = 2.42;
    height = 3.25;
    seatOffset.set(-0.55, 1.85, -2.55);

    // Steel chassis rails
    addBox(0, 0.72, 0.05, 1.65, 0.28, 7.1, SH.darkTrim, true);
    // Wooden cargo bed with side ribs
    addBox(0, 1.98, 1.1, 2.34, 2.02, 5.05, SH.woodBed, true);
    for (let z = -1.1; z <= 3.3; z += 0.85) {
      addBox(0, 2.0, z, 2.42, 2.0, 0.12, secMat);
    }
    // Arched tarp canopy
    const tarp = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(1.18, 1.18, 5.1, 14, 1, false, 0, Math.PI)), secMat);
    tarp.rotation.z = Math.PI / 2;
    tarp.rotation.x = Math.PI / 2;
    tarp.scale.set(0.32, 1, 1);
    tarp.position.set(0, 2.98, 1.1);
    root.add(tarp);

    // Sculpted cab profile
    const cabGeo = createProfileGeo(
      [
        [1.45, 0.72],
        [3.65, 0.72],
        [3.65, 1.6],
        [3.38, 2.66],
        [1.45, 2.7],
      ],
      2.3,
      0.08,
      2
    );
    const cab = new THREE.Mesh(trackGeo(cabGeo), paintMat);
    cab.castShadow = true;
    root.add(cab);
    // Split windshield + grille + bumper
    addBox(0, 2.1, -3.6, 1.96, 0.72, 0.08, SH.glass);
    addBox(0, 1.24, -3.64, 1.56, 0.56, 0.08, SH.grille);
    for (let i = 0; i < 4; i++) addBox(0, 1.06 + i * 0.13, -3.67, 1.48, 0.04, 0.04, SH.chrome);
    addBox(0, 0.68, -3.68, 2.38, 0.34, 0.24, SH.chrome, true);
    // Side mirrors
    for (const sx of [-1.28, 1.28]) addBox(sx, 2.05, -3.28, 0.14, 0.42, 0.1, SH.darkTrim);

    if (options?.truckSign) {
      const sign = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(2.22, 1.65)), trackMat(new THREE.MeshStandardMaterial({ map: options.truckSign, roughness: 0.55 })));
      sign.position.set(0, 1.98, 3.65);
      root.add(sign);
    }
    for (const sx of [-0.82, 0.82]) {
      addBox(sx, 1.0, -3.66, 0.32, 0.18, 0.06, mkHead());
      addBox(sx, 0.82, 3.66, 0.28, 0.16, 0.06, mkBrake());
    }
    addSteerWheel(-1.08, 0.48, -2.4, 0.48, 0.32, true);
    addSteerWheel(1.08, 0.48, -2.4, 0.48, 0.32, true);
    addSteerWheel(-1.08, 0.48, 1.7, 0.48, 0.36, false);
    addSteerWheel(1.08, 0.48, 1.7, 0.48, 0.36, false);
    addSteerWheel(-1.08, 0.48, 2.75, 0.48, 0.36, false);
    addSteerWheel(1.08, 0.48, 2.75, 0.48, 0.36, false);

    // =========================================================================
    // BUS
    // =========================================================================
  } else if (def.category === 'Bus') {
    length = 9.1;
    width = 2.52;
    height = 3.25;
    seatOffset.set(-0.65, 1.65, -3.6);

    const busGeo = createProfileGeo(
      [
        [-4.45, 0.46],
        [4.45, 0.46],
        [4.48, 2.72],
        [4.22, 3.04],
        [-4.22, 3.04],
        [-4.45, 2.8],
      ],
      2.46,
      0.1,
      2
    );
    const body = new THREE.Mesh(trackGeo(busGeo), paintMat);
    body.castShadow = true;
    root.add(body);
    addBox(0, 1.15, 0, 2.5, 0.3, 8.92, secMat);
    addBox(0, 2.08, -0.05, 2.5, 0.92, 8.15, SH.glass);
    // Window mullions
    for (let z = -3.6; z <= 3.6; z += 1.2) {
      addBox(0, 2.08, z, 2.52, 0.94, 0.09, SH.darkTrim);
    }
    // Roof AC pods
    addBox(0, 3.12, -1.2, 1.5, 0.24, 1.8, SH.plate);
    addBox(0, 3.12, 1.4, 1.5, 0.24, 1.8, SH.plate);
    addBox(0, 0.92, -4.49, 1.5, 0.38, 0.06, SH.grille);
    for (const sx of [-0.88, 0.88]) {
      addBox(sx, 0.92, -4.49, 0.36, 0.18, 0.06, mkHead());
      addBox(sx, 0.92, 4.49, 0.3, 0.26, 0.06, mkBrake());
    }
    addSteerWheel(-1.12, 0.46, -2.75, 0.46, 0.3, true);
    addSteerWheel(1.12, 0.46, -2.75, 0.46, 0.3, true);
    addSteerWheel(-1.12, 0.46, 2.55, 0.46, 0.36, false);
    addSteerWheel(1.12, 0.46, 2.55, 0.46, 0.36, false);

    // =========================================================================
    // TRACTOR
    // =========================================================================
  } else if (def.category === 'Tractor') {
    length = 3.85;
    width = 2.08;
    height = 2.48;
    seatOffset.set(0, 1.48, 0.65);

    const hoodGeo = createProfileGeo(
      [
        [-0.35, 0.85],
        [1.72, 0.85],
        [1.72, 1.52],
        [0.45, 1.66],
        [-0.35, 1.62],
      ],
      1.12,
      0.08,
      2
    );
    const hood = new THREE.Mesh(trackGeo(hoodGeo), paintMat);
    hood.castShadow = true;
    root.add(hood);
    addBox(0, 0.66, 0.05, 1.42, 0.42, 2.75, SH.darkTrim, true);
    addBox(0, 1.24, -1.72, 0.88, 0.56, 0.06, SH.grille);
    addBox(0, 1.32, 0.68, 0.55, 0.22, 0.48, SH.seatLeather);
    // Vertical exhaust stack
    const exh = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.055, 0.07, 1.25, 10)), SH.chrome);
    exh.position.set(0.48, 2.05, -1.05);
    root.add(exh);
    // Rear fenders & canopy
    for (const sx of [-0.92, 0.92]) {
      const f = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.86, 0.86, 0.46, 12, 1, true, -0.3, 1.8)), paintMat);
      f.rotation.z = Math.PI / 2;
      f.position.set(sx, 0.78, 0.85);
      root.add(f);
    }
    addBox(0, 2.42, 0.72, 1.52, 0.1, 1.62, secMat, true);
    for (const sx of [-0.64, 0.64]) {
      addBox(sx, 1.72, 1.32, 0.07, 1.36, 0.07, SH.darkTrim);
      addBox(sx, 1.72, 0.12, 0.07, 1.36, 0.07, SH.darkTrim);
    }
    addBox(0, 1.18, -1.74, 0.68, 0.18, 0.08, mkHead());
    addSteerWheel(-0.74, 0.4, -1.35, 0.4, 0.24, true);
    addSteerWheel(0.74, 0.4, -1.35, 0.4, 0.24, true);
    addSteerWheel(-0.92, 0.78, 0.85, 0.78, 0.44, false);
    addSteerWheel(0.92, 0.78, 0.85, 0.78, 0.44, false);

    // =========================================================================
    // JCB EXCAVATOR
    // =========================================================================
  } else if (def.category === 'JCB') {
    length = 5.6;
    width = 2.34;
    height = 2.95;
    seatOffset.set(0, 1.9, 0.45);

    addBox(0, 1.0, 0, 1.92, 0.96, 3.3, paintMat, true);
    addBox(0, 2.1, 0.45, 1.56, 1.38, 1.68, SH.darkTrim, true);
    addBox(0, 2.16, 0.45, 1.62, 0.96, 1.4, SH.glass);
    addBox(0, 2.84, 0.45, 1.72, 0.14, 1.85, paintMat, true);
    // Amber beacon on roof
    const beacon = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.11, 0.12, 0.2, 10)), SH.amber);
    beacon.position.set(0, 3.0, 0.45);
    root.add(beacon);
    // Front loader arms + hydraulic rams + bucket
    for (const sx of [-0.9, 0.9]) {
      const arm = addBox(sx, 1.05, -1.78, 0.18, 0.26, 2.25, paintMat, true);
      arm.rotation.x = 0.26;
      const ram = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.055, 0.055, 1.35, 8)), SH.chrome);
      ram.rotation.x = Math.PI / 2 - 0.12;
      ram.position.set(sx, 0.82, -1.55);
      root.add(ram);
    }
    addBox(0, 0.62, -2.85, 2.24, 0.84, 0.86, SH.darkTrim, true);
    // Rear articulated backhoe boom
    const boom = addBox(0, 2.18, 2.15, 0.34, 2.5, 0.38, paintMat, true);
    boom.rotation.x = -0.34;
    const stick = addBox(0, 2.25, 3.05, 0.26, 1.8, 0.28, paintMat, true);
    stick.rotation.x = 0.45;
    addBox(0, 1.44, -1.7, 0.92, 0.18, 0.08, mkHead());
    addSteerWheel(-0.98, 0.46, -1.2, 0.46, 0.34, true);
    addSteerWheel(0.98, 0.46, -1.2, 0.46, 0.34, true);
    addSteerWheel(-1.06, 0.68, 1.1, 0.68, 0.44, false);
    addSteerWheel(1.06, 0.68, 1.1, 0.68, 0.44, false);

    // =========================================================================
    // HELICOPTER (Contoured Pod + Cockpit Seats + Dual Spinning Rotors)
    // =========================================================================
  } else if (def.category === 'Helicopter') {
    isAircraft = true;
    length = 7.8;
    width = 2.8;
    height = 3.2;
    seatOffset.set(0, 1.5, -0.75);

    // Landing skids + cross struts
    for (const sx of [-1.08, 1.08]) {
      const skid = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.08, 0.08, 4.4, 10)), SH.darkTrim);
      skid.rotation.x = Math.PI / 2;
      skid.position.set(sx, 0.22, -0.2);
      skid.castShadow = true;
      root.add(skid);
      for (const sz of [-1.15, 0.92]) {
        const strut = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.055, 0.055, 0.95, 8)), SH.darkTrim);
        strut.position.set(sx * 0.82, 0.62, sz);
        strut.rotation.z = sx * 0.24;
        root.add(strut);
      }
    }
    // Contoured fuselage pod
    const podGeo = createProfileGeo(
      [
        [-2.05, 1.12],
        [-0.95, 2.28],
        [1.1, 2.3],
        [2.25, 1.55],
        [2.2, 0.82],
        [-1.35, 0.78],
      ],
      2.12,
      0.22,
      3
    );
    const pod = new THREE.Mesh(trackGeo(podGeo), paintMat);
    pod.castShadow = true;
    root.add(pod);
    // Curved nose canopy glass
    const canopy = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(1.12, 16, 12, 0, Math.PI, 0, Math.PI * 0.58)), SH.glass);
    canopy.rotation.x = -Math.PI / 2 + 0.12;
    canopy.scale.set(0.92, 1.18, 0.85);
    canopy.position.set(0, 1.48, -1.6);
    root.add(canopy);
    // Interior pilot seats
    for (const sx of [-0.46, 0.46]) addBox(sx, 1.28, -0.78, 0.46, 0.64, 0.46, SH.seatLeather);
    // Tapered tail boom
    const boom = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.18, 0.42, 4.4, 12)), paintMat);
    boom.rotation.x = Math.PI / 2;
    boom.position.set(0, 1.78, 3.65);
    boom.castShadow = true;
    root.add(boom);
    // Tail stabilizer & fin
    addBox(0, 1.78, 4.5, 2.1, 0.1, 0.5, secMat);
    const fin = new THREE.Mesh(trackGeo(createProfileGeo([[-0.6, 1.4], [0.4, 1.4], [0.1, 3.1], [-0.45, 3.1]], 0.18, 0.03, 1)), secMat);
    fin.position.set(0, 0.1, 5.4);
    root.add(fin);
    // Main spinning rotor hub + 4 blades
    const mr = new THREE.Group();
    mr.position.set(0, 2.68, -0.1);
    const mast = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.12, 0.16, 0.64, 10)), SH.engineMetal);
    mast.position.y = -0.24;
    mr.add(mast);
    mr.add(new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.32, 0.32, 0.18, 12)), SH.darkTrim));
    for (let i = 0; i < 4; i++) {
      const blade = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(8.8, 0.05, 0.32)), SH.rotorBlade);
      blade.rotation.y = (i / 4) * Math.PI * 2;
      mr.add(blade);
    }
    root.add(mr);
    mainRotor = mr;
    // Tail rotor
    const tr = new THREE.Group();
    tr.position.set(0.34, 2.38, 5.48);
    tr.add(new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.05, 1.5, 0.16)), SH.rotorBlade));
    tr.add(new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.05, 0.16, 1.5)), SH.rotorBlade));
    root.add(tr);
    tailRotor = tr;
    addBox(0, 0.96, -2.35, 0.44, 0.16, 0.08, mkHead());

    // =========================================================================
    // AIRPLANE (Tapered Fuselage + Airfoil Wings + Nose Propeller)
    // =========================================================================
  } else if (def.category === 'Airplane') {
    isAircraft = true;
    length = 8.6;
    width = 11.4;
    height = 2.9;
    seatOffset.set(0, 1.65, -0.5);

    const fusProfile: THREE.Vector2[] = [
      new THREE.Vector2(0.0, -4.1),
      new THREE.Vector2(0.46, -3.7),
      new THREE.Vector2(0.76, -2.6),
      new THREE.Vector2(0.84, -0.6),
      new THREE.Vector2(0.76, 1.4),
      new THREE.Vector2(0.42, 3.2),
      new THREE.Vector2(0.18, 4.1),
      new THREE.Vector2(0.0, 4.2),
    ];
    const fus = new THREE.Mesh(trackGeo(new THREE.LatheGeometry(fusProfile, 16)), paintMat);
    fus.rotation.x = Math.PI / 2;
    fus.position.set(0, 1.4, 0);
    fus.castShadow = true;
    root.add(fus);

    // Bubble cockpit glass
    const canopy = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.78, 14, 10)), SH.glass);
    canopy.scale.set(0.9, 0.72, 1.85);
    canopy.position.set(0, 2.02, -0.55);
    root.add(canopy);
    // Main wings + winglets + stripe
    addBox(0, 1.56, -0.4, 11.6, 0.18, 1.9, paintMat, true);
    addBox(0, 1.57, -0.4, 11.64, 0.2, 0.34, secMat);
    for (const sx of [-5.8, 5.8]) addBox(sx, 1.88, -0.3, 0.12, 0.65, 1.1, secMat);
    // Tailplane & vertical fin
    addBox(0, 1.62, 3.45, 3.9, 0.14, 1.05, secMat);
    const vTail = new THREE.Mesh(trackGeo(createProfileGeo([[-0.8, 1.4], [0.5, 1.4], [0.2, 3.25], [-0.45, 3.25]], 0.18, 0.04, 1)), secMat);
    vTail.position.set(0, 0.1, 3.5);
    root.add(vTail);
    // Nose propeller spinner + 3 blades
    const prop = new THREE.Group();
    prop.position.set(0, 1.4, -4.18);
    const hub = new THREE.Mesh(trackGeo(new THREE.ConeGeometry(0.28, 0.62, 12)), secMat);
    hub.rotation.x = -Math.PI / 2;
    prop.add(hub);
    for (let i = 0; i < 3; i++) {
      const bl = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.2, 2.4, 0.06)), SH.rotorBlade);
      bl.rotation.z = (i / 3) * Math.PI * 2;
      bl.position.set(Math.sin((i / 3) * Math.PI * 2) * -0.5, Math.cos((i / 3) * Math.PI * 2) * 0.5, -0.05);
      prop.add(bl);
    }
    root.add(prop);
    propeller = prop;
    // Landing gear struts + wheels
    addSteerWheel(0, 0.32, -2.55, 0.32, 0.18, true);
    addSteerWheel(-1.45, 0.34, 0.45, 0.34, 0.2, false);
    addSteerWheel(1.45, 0.34, 0.45, 0.34, 0.2, false);
    addBox(0, 0.96, -3.72, 0.32, 0.14, 0.08, mkHead());

    // =========================================================================
    // CARS, SEDANS, SUVs, SUPERCAR, POLICE INTERCEPTOR & ARMY JEEP
    // =========================================================================
  } else {
    const isSuv = def.category === 'SUV' || def.category === 'Army Vehicle';
    const isSuper = def.category === 'Supercar';
    length = isSuper ? 4.56 : isSuv ? 4.72 : 4.32;
    width = isSuper ? 2.08 : isSuv ? 2.04 : 1.92;
    height = isSuper ? 1.18 : isSuv ? 1.9 : 1.48;
    const wr = isSuv ? 0.42 : isSuper ? 0.34 : 0.35;
    seatOffset.set(-0.42, isSuper ? 0.65 : isSuv ? 1.15 : 0.88, isSuv ? -0.1 : 0.0);

    // Sculpted side-profile lower body + curved bonnet + fastback/SUV roofline
    const bodyPts: Array<[number, number]> = isSuper
      ? [
          [-2.24, 0.26],
          [-1.5, 0.22],
          [1.65, 0.2],
          [2.26, 0.28],
          [2.2, 0.56],
          [1.45, 0.72],
          [0.72, 0.78],
          [-1.78, 0.78],
          [-2.18, 0.68],
        ]
      : isSuv
        ? [
            [-2.32, 0.42],
            [2.32, 0.42],
            [2.34, 1.04],
            [1.92, 1.14],
            [1.06, 1.18],
            [-2.2, 1.18],
            [-2.32, 0.96],
          ]
        : [
            [-2.14, 0.32],
            [2.14, 0.32],
            [2.14, 0.72],
            [1.82, 0.88],
            [0.92, 0.94],
            [-1.78, 0.94],
            [-2.12, 0.78],
          ];
    const bodyGeo = createProfileGeo(bodyPts, width - 0.06, 0.08, 2);
    const body = new THREE.Mesh(trackGeo(bodyGeo), paintMat);
    body.castShadow = true;
    body.receiveShadow = true;
    root.add(body);

    // Flared wheel arches (gives real muscular stance!)
    const archGeo = trackGeo(new THREE.CylinderGeometry(wr + 0.09, wr + 0.09, 0.14, 14, 1, false, 0, Math.PI));
    archGeo.rotateZ(Math.PI / 2);
    for (const sx of [-width * 0.48, width * 0.48]) {
      for (const sz of [-length * 0.31, length * 0.31]) {
        const arch = new THREE.Mesh(archGeo, isSuv ? SH.darkTrim : paintMat);
        arch.position.set(sx, wr + 0.02, sz);
        root.add(arch);
      }
    }

    // Cabin greenhouse frame (roof + beveled pillars)
    const cabPts: Array<[number, number]> = isSuper
      ? [
          [-1.36, 0.74],
          [0.98, 0.74],
          [0.24, 1.16],
          [-0.78, 1.16],
        ]
      : isSuv
        ? [
            [-2.14, 1.12],
            [1.04, 1.12],
            [0.64, 1.84],
            [-1.96, 1.84],
          ]
        : [
            [-1.56, 0.88],
            [0.98, 0.88],
            [0.44, 1.44],
            [-0.98, 1.44],
          ];
    const cabGlass = new THREE.Mesh(trackGeo(createProfileGeo(cabPts, width - 0.28, 0.06, 2)), SH.glass);
    root.add(cabGlass);

    // Solid painted roof panel cap on top of greenhouse
    const roofCap = isSuper
      ? addBox(0, 1.16, 0.26, width - 0.46, 0.06, 1.06, SH.carbon, true)
      : isSuv
        ? addBox(0, 1.85, 0.66, width - 0.36, 0.08, 2.58, isPolice ? secMat : paintMat, true)
        : addBox(0, 1.45, 0.28, width - 0.42, 0.07, 1.42, isPolice ? secMat : paintMat, true);
    roofCap.receiveShadow = true;

    // A/B/C dark pillars for crisp window framing
    for (const sx of [-(width * 0.36), width * 0.36]) {
      const pZ = isSuv ? 0.55 : 0.26;
      const pH = isSuper ? 0.42 : isSuv ? 0.7 : 0.54;
      const pY = isSuper ? 0.94 : isSuv ? 1.48 : 1.16;
      addBox(sx, pY, pZ, 0.05, pH, 0.1, SH.darkTrim);
      if (isSuv) addBox(sx, pY, 1.38, 0.05, pH, 0.12, SH.darkTrim);
    }

    // --- VISIBLE INTERIOR (Dashboard, steering wheel, seats, center console) ---
    const floorY = isSuper ? 0.42 : isSuv ? 0.66 : 0.52;
    const seatMat = isSuper ? SH.seatLeather : isSuv ? SH.seatTan : SH.seatLeather;
    // Dashboard & center console
    addBox(0, floorY + 0.44, -0.68, width - 0.48, 0.26, 0.42, SH.interior);
    addBox(0, floorY + 0.22, -0.1, 0.24, 0.24, 1.15, SH.interior);
    // Steering wheel ring
    const sw = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(0.14, 0.022, 6, 14)), SH.darkTrim);
    sw.position.set(-0.42, floorY + 0.52, -0.44);
    sw.rotation.x = 0.55;
    root.add(sw);
    // Front bucket seats + headrests
    for (const sx of [-0.42, 0.42]) {
      addBox(sx, floorY + 0.14, -0.05, 0.44, 0.16, 0.46, seatMat);
      const back = addBox(sx, floorY + 0.42, 0.16, 0.42, 0.52, 0.12, seatMat);
      back.rotation.x = -0.18;
      addBox(sx, floorY + 0.72, 0.21, 0.22, 0.14, 0.1, seatMat);
    }
    // Rear bench seat (for Sedan & SUV)
    if (!isSuper) {
      addBox(0, floorY + 0.16, 0.85, width - 0.56, 0.18, 0.44, seatMat);
      addBox(0, floorY + 0.44, 1.06, width - 0.56, 0.48, 0.14, seatMat);
    }

    // --- EXTERIOR TRIM: Grille, Mirrors, Handles, Exhaust, Plates, Spoiler ---
    const frontZ = -length * 0.5;
    const rearZ = length * 0.5;
    // Recessed radiator grille + chrome bar
    addBox(0, isSuper ? 0.38 : isSuv ? 0.78 : 0.54, frontZ - 0.01, width * 0.52, isSuv ? 0.34 : 0.22, 0.08, SH.grille);
    addBox(0, isSuper ? 0.38 : isSuv ? 0.84 : 0.56, frontZ - 0.04, width * 0.48, 0.04, 0.04, SH.chrome);
    // Lower aero splitter & rear diffuser
    addBox(0, isSuper ? 0.2 : 0.3, frontZ + 0.02, width - 0.12, 0.06, 0.28, SH.carbon);
    addBox(0, isSuper ? 0.24 : 0.34, rearZ - 0.02, width - 0.18, 0.14, 0.2, SH.carbon);
    // Dual chrome exhaust tips
    for (const sx of [-0.46, 0.46]) {
      const tip = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.055, 0.055, 0.24, 10)), SH.chrome);
      tip.rotation.x = Math.PI / 2;
      tip.position.set(sx, isSuper ? 0.26 : 0.34, rearZ + 0.03);
      root.add(tip);
    }
    // Side wing mirrors, door handles, chrome beltline trim & sporty side skirts
    for (const sx of [-1, 1]) {
      addBox(sx * (width * 0.52), isSuper ? 0.74 : isSuv ? 1.18 : 0.96, -0.58, 0.18, 0.11, 0.12, paintMat);
      addBox(sx * (width * 0.49), isSuper ? 0.64 : isSuv ? 1.0 : 0.82, 0.12, 0.04, 0.045, 0.18, SH.chrome);
      addBox(sx * (width * 0.485), isSuper ? 0.71 : isSuv ? 1.12 : 0.9, 0.18, 0.03, 0.032, isSuper ? 1.65 : 2.15, SH.chrome);
      addBox(sx * (width * 0.475), isSuper ? 0.22 : isSuv ? 0.36 : 0.27, 0.0, 0.08, 0.07, length * 0.5, SH.carbon);
    }
    // Roof shark-fin antenna for sleek modern silhouette
    const fin = new THREE.Mesh(trackGeo(new THREE.ConeGeometry(0.06, 0.18, 4)), isSuper ? SH.carbon : SH.darkTrim);
    fin.scale.set(0.55, 1, 1.8);
    fin.position.set(0, isSuper ? 1.24 : isSuv ? 1.94 : 1.54, isSuper ? 0.7 : 0.88);
    root.add(fin);
    // License plates
    addBox(0, isSuper ? 0.32 : isSuv ? 0.52 : 0.4, frontZ - 0.05, 0.46, 0.12, 0.03, SH.plate);
    addBox(0, isSuper ? 0.48 : isSuv ? 0.68 : 0.56, rearZ + 0.04, 0.46, 0.12, 0.03, SH.plate);

    // Headlight lenses, lower fog-light pods & sleek rear tail light bar
    const hMat = mkHead();
    const bMat = mkBrake();
    for (const sx of [-width * 0.35, width * 0.35]) {
      addBox(sx, isSuper ? 0.54 : isSuv ? 0.82 : 0.64, frontZ + 0.04, 0.36, 0.11, 0.08, hMat);
      addBox(sx * 0.98, isSuper ? 0.31 : isSuv ? 0.48 : 0.38, frontZ + 0.03, 0.16, 0.07, 0.06, hMat);
      addBox(sx, isSuper ? 0.62 : isSuv ? 0.88 : 0.72, rearZ - 0.04, 0.4, 0.09, 0.07, bMat);
    }
    if (isSuper) {
      // Full-width supercar rear LED bar + sculpted aero wing
      addBox(0, 0.62, rearZ - 0.02, width * 0.78, 0.045, 0.06, bMat);
      addBox(0, 1.08, rearZ - 0.24, width - 0.08, 0.05, 0.36, SH.carbon, true);
      for (const sx of [-0.52, 0.52]) addBox(sx, 0.9, rearZ - 0.28, 0.06, 0.38, 0.22, SH.carbon);
    }
    if (isSuv) {
      // Roof rack rails + spare wheel on tailgate + front bullbar
      for (const sx of [-0.68, 0.68]) addBox(sx, 1.92, 0.56, 0.06, 0.07, 2.24, SH.chrome);
      addBox(0, 1.96, 1.5, 1.4, 0.05, 0.08, SH.darkTrim);
      const spare = createDetailedWheel(0.36, 0.22, trackGeo, false);
      spare.rotation.y = Math.PI / 2;
      spare.position.set(0, 1.06, rearZ + 0.12);
      root.add(spare);
      addBox(0, 0.66, frontZ - 0.14, 1.28, 0.08, 0.08, SH.darkTrim);
      for (const sx of [-0.46, 0.46]) addBox(sx, 0.72, frontZ - 0.14, 0.08, 0.36, 0.08, SH.darkTrim);
    }
    if (isPolice) {
      // Side stripe decals + roof LED siren bar
      addBox(0, 0.76, 0, width - 0.01, 0.16, 2.8, secMat);
      addBox(0, 1.53, 0.05, 1.06, 0.08, 0.24, SH.darkTrim);
      sirenRed = addBox(-0.28, 1.61, 0.05, 0.42, 0.11, 0.18, trackMat(new THREE.MeshBasicMaterial({ color: 0xff2b2b })));
      sirenBlue = addBox(0.28, 1.61, 0.05, 0.42, 0.11, 0.18, trackMat(new THREE.MeshBasicMaterial({ color: 0x3b82f6 })));
    }

    addSteerWheel(-width * 0.46, wr, -length * 0.31, wr, isSuper ? 0.26 : 0.24, true, isSuper);
    addSteerWheel(width * 0.46, wr, -length * 0.31, wr, isSuper ? 0.26 : 0.24, true, isSuper);
    addSteerWheel(-width * 0.46, wr, length * 0.31, wr, isSuper ? 0.3 : 0.26, false, isSuper);
    addSteerWheel(width * 0.46, wr, length * 0.31, wr, isSuper ? 0.3 : 0.26, false, isSuper);
  }

  let headlightSpot: THREE.SpotLight | null = null;
  if (options?.playerLight) {
    headlightSpot = new THREE.SpotLight(0xfff0c4, 0, 62, Math.PI * 0.22, 0.55, 1.15);
    headlightSpot.position.set(0, 1.0, -length * 0.45);
    headlightSpot.target.position.set(0, 0, -length * 0.45 - 26);
    root.add(headlightSpot);
    root.add(headlightSpot.target);
  }

  if (options?.shadowTex) {
    const sh = new THREE.Mesh(
      trackGeo(new THREE.PlaneGeometry(width * 1.42, length * 1.28)),
      trackMat(new THREE.MeshBasicMaterial({ map: options.shadowTex, transparent: true, opacity: 0.52, depthWrite: false }))
    );
    sh.rotation.x = -Math.PI / 2;
    sh.position.y = 0.025;
    root.add(sh);
  }

  // Name wheels cleanly for modular node mapping & damage tracking
  const wheelLabels = isTwoWheeler ? ['Wheel_FL', 'Wheel_RL'] : ['Wheel_FL', 'Wheel_FR', 'Wheel_RL', 'Wheel_RR'];
  wheels.forEach((w, idx) => {
    if (!w.name) w.name = wheelLabels[idx] ?? `Wheel_${idx}`;
  });

  // Attach explicit modular, detachable, hinged nodes (real door hinge pivots!) for damage/detachment/carjacking
  if (!isAircraft) {
    const hw = width * 0.5;
    const hl = length * 0.5;
    const isHeavy = def.category === 'Bus' || def.category === 'Truck' || def.category === 'Army Vehicle';
    const isAuto = def.category === 'Auto-Rickshaw';

    const addNamedMesh = (name: string, geo: THREE.BufferGeometry, mat: THREE.Material, x: number, y: number, z: number, rx = 0, ry = 0, rz = 0): THREE.Mesh => {
      const m = new THREE.Mesh(trackGeo(geo), mat);
      m.name = name;
      m.position.set(x, y, z);
      m.rotation.set(rx, ry, rz);
      m.castShadow = true;
      m.receiveShadow = true;
      return m;
    };

    if (isTwoWheeler) {
      const mL = addNamedMesh('Mirror_L', new THREE.BoxGeometry(0.11, 0.07, 0.03), SH.darkTrim, -0.34, 1.02, -0.46);
      const mR = addNamedMesh('Mirror_R', new THREE.BoxGeometry(0.11, 0.07, 0.03), SH.darkTrim, 0.34, 1.02, -0.46);
      const hL = addNamedMesh('Headlight_L', new THREE.CylinderGeometry(0.085, 0.085, 0.04, 10), trackMat(new THREE.MeshStandardMaterial({ color: 0xfef3c7, emissive: 0xfff0b3, emissiveIntensity: 0.4 })), 0, 0.82, -hl + 0.14, Math.PI / 2);
      const tL = addNamedMesh('Taillight_L', new THREE.BoxGeometry(0.16, 0.06, 0.04), trackMat(new THREE.MeshStandardMaterial({ color: 0xdc2626, emissive: 0xef4444, emissiveIntensity: 0.35 })), 0, 0.72, hl - 0.08);
      const steer = addNamedMesh('SteeringWheel', new THREE.BoxGeometry(0.66, 0.035, 0.04), SH.chrome, 0, 0.96, -0.42);
      root.add(mL, mR, hL, tL, steer);
    } else if (!isAuto) {
      const bumperY = isHeavy ? 0.56 : 0.36;
      const bumperH = isHeavy ? 0.32 : 0.22;
      root.add(
        addNamedMesh('FrontBumper', new THREE.BoxGeometry(width * 0.98, bumperH, 0.2), SH.darkTrim, 0, bumperY, -hl - 0.03),
        addNamedMesh('RearBumper', new THREE.BoxGeometry(width * 0.98, bumperH, 0.2), SH.darkTrim, 0, bumperY, hl + 0.03),
        addNamedMesh('Hood', new THREE.BoxGeometry(width * 0.86, 0.08, isHeavy ? 1.1 : 1.12), paintMat, 0, isHeavy ? 1.48 : height * 0.56, isHeavy ? -hl + 0.65 : -hl + 0.82, 0.06),
        addNamedMesh('Trunk', new THREE.BoxGeometry(width * 0.84, 0.08, 0.72), paintMat, 0, height * 0.55, hl - 0.56, -0.05),
        addNamedMesh('Windshield', new THREE.BoxGeometry(width * 0.82, isHeavy ? 0.9 : 0.48, 0.04), SH.glass, 0, isHeavy ? 2.02 : height * 0.76, isHeavy ? -hl + 0.14 : -0.62, isHeavy ? 0.05 : -0.45),
        addNamedMesh('RearWindow', new THREE.BoxGeometry(width * 0.78, 0.42, 0.04), SH.glass, 0, height * 0.76, isHeavy ? hl - 0.12 : 0.98, 0.36),
        addNamedMesh('Mirror_L', new THREE.BoxGeometry(0.18, 0.11, 0.08), SH.darkTrim, -hw - 0.09, isHeavy ? 1.72 : height * 0.64, isHeavy ? -hl + 0.42 : -0.48),
        addNamedMesh('Mirror_R', new THREE.BoxGeometry(0.18, 0.11, 0.08), SH.darkTrim, hw + 0.09, isHeavy ? 1.72 : height * 0.64, isHeavy ? -hl + 0.42 : -0.48),
        addNamedMesh('Headlight_L', new THREE.BoxGeometry(0.32, 0.12, 0.08), trackMat(new THREE.MeshStandardMaterial({ color: 0xfef3c7, emissive: 0xfff0b3, emissiveIntensity: 0.45 })), -hw * 0.66, isHeavy ? 0.92 : 0.6, -hl - 0.01),
        addNamedMesh('Headlight_R', new THREE.BoxGeometry(0.32, 0.12, 0.08), trackMat(new THREE.MeshStandardMaterial({ color: 0xfef3c7, emissive: 0xfff0b3, emissiveIntensity: 0.45 })), hw * 0.66, isHeavy ? 0.92 : 0.6, -hl - 0.01),
        addNamedMesh('Taillight_L', new THREE.BoxGeometry(0.32, 0.1, 0.07), trackMat(new THREE.MeshStandardMaterial({ color: 0xb91c1c, emissive: 0xef4444, emissiveIntensity: 0.38 })), -hw * 0.66, isHeavy ? 0.92 : 0.66, hl + 0.01),
        addNamedMesh('Taillight_R', new THREE.BoxGeometry(0.32, 0.1, 0.07), trackMat(new THREE.MeshStandardMaterial({ color: 0xb91c1c, emissive: 0xef4444, emissiveIntensity: 0.38 })), hw * 0.66, isHeavy ? 0.92 : 0.66, hl + 0.01),
        addNamedMesh('SteeringWheel', new THREE.TorusGeometry(0.17, 0.025, 6, 12), SH.darkTrim, isHeavy ? -0.62 : -0.42, isHeavy ? 1.54 : height * 0.6, isHeavy ? -hl + 0.62 : -0.34, 0.4)
      );

      // True hinged front doors (DoorHinge_FL / DoorHinge_FR pivot at front edge, never mesh center!)
      const doorLen = isHeavy ? 0.95 : 1.02;
      const doorH = isHeavy ? 1.25 : 0.56;
      const doorY = isHeavy ? 1.28 : 0.66;
      const doorZ = isHeavy ? -hl + 0.25 : -0.64;

      const hingeFL = new THREE.Group();
      hingeFL.name = 'DoorHinge_FL';
      hingeFL.position.set(-hw - 0.01, doorY, doorZ);
      const doorFL = addNamedMesh('Door_FL', new THREE.BoxGeometry(0.06, doorH, doorLen), paintMat, 0, 0, doorLen * 0.5);
      const winFL = addNamedMesh('Window_FL', new THREE.BoxGeometry(0.03, doorH * 0.55, doorLen * 0.82), SH.glass, 0, doorH * 0.55, doorLen * 0.52);
      hingeFL.add(doorFL, winFL);
      root.add(hingeFL);

      const hingeFR = new THREE.Group();
      hingeFR.name = 'DoorHinge_FR';
      hingeFR.position.set(hw + 0.01, doorY, doorZ);
      const doorFR = addNamedMesh('Door_FR', new THREE.BoxGeometry(0.06, doorH, doorLen), paintMat, 0, 0, doorLen * 0.5);
      const winFR = addNamedMesh('Window_FR', new THREE.BoxGeometry(0.03, doorH * 0.55, doorLen * 0.82), SH.glass, 0, doorH * 0.55, doorLen * 0.52);
      hingeFR.add(doorFR, winFR);
      root.add(hingeFR);

      // Seat anchor markers
      const driverSeat = new THREE.Object3D();
      driverSeat.name = 'DriverSeat';
      driverSeat.position.set(isHeavy ? -0.62 : -0.42, isHeavy ? 1.08 : 0.44, isHeavy ? -hl + 0.9 : -0.18);
      const paxSeat = new THREE.Object3D();
      paxSeat.name = 'PassengerSeat';
      paxSeat.position.set(isHeavy ? 0.62 : 0.42, isHeavy ? 1.08 : 0.44, isHeavy ? -hl + 0.9 : -0.18);
      root.add(driverSeat, paxSeat);
    }
  }

  const setColor = (hex: string) => {
    paintMat.color.set(hex);
  };

  const setLights = (headlightsOn: boolean, braking: boolean) => {
    for (const m of headlightMats) m.emissiveIntensity = headlightsOn ? 3.2 : 0.2;
    for (const m of brakeLightMats) m.emissiveIntensity = braking ? 4.2 : headlightsOn ? 1.2 : 0.28;
    if (headlightSpot) headlightSpot.intensity = headlightsOn ? 22 : 0;
  };

  const dispose = () => {
    for (const g of ownGeos) g.dispose();
    for (const m of ownMats) m.dispose();
  };

  return {
    root,
    wheels,
    frontSteerNodes,
    headlightMats,
    brakeLightMats,
    headlightSpot,
    sirenRed,
    sirenBlue,
    mainRotor,
    tailRotor,
    propeller,
    paintMat,
    length,
    width,
    height,
    seatOffset,
    isTwoWheeler,
    isAircraft,
    setColor,
    setLights,
    dispose,
  };
}
