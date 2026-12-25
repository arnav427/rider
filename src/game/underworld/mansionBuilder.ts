import * as THREE from 'three';
import type { ProceduralTextureSet } from '../textures';
import type { ColliderBox } from './cityBuilder';

export interface FloorAwareCollider extends ColliderBox {
  minY?: number;
  maxY?: number;
  tag?: 'garage_door' | 'main_gate';
}

export interface MansionRig {
  root: THREE.Group;
  colliders: FloorAwareCollider[];
  interiorLights: THREE.PointLight[];
  exteriorBulbs: THREE.MeshBasicMaterial[];
  garageDoor: THREE.Mesh;
  gateLeft: THREE.Mesh;
  gateRight: THREE.Mesh;
  spawnPos: { x: number; y: number; z: number; heading: number };
  garagePos: { x: number; z: number };
  gatePos: { x: number; z: number };
  garageSlots: Array<{ defId: string; x: number; z: number; heading: number }>;
  getFloorHeight: (x: number, z: number, currentY: number) => number;
  update: (dt: number, garageOpen: boolean, gateOpen: boolean, nightFactor: number) => void;
  dispose: () => void;
}

export function buildLuxuryMansion(textures?: ProceduralTextureSet): MansionRig {
  const root = new THREE.Group();
  const colliders: FloorAwareCollider[] = [];
  const interiorLights: THREE.PointLight[] = [];
  const exteriorBulbs: THREE.MeshBasicMaterial[] = [];
  const ownGeos: THREE.BufferGeometry[] = [];
  const ownMats: THREE.Material[] = [];

  const tg = <T extends THREE.BufferGeometry>(g: T): T => {
    ownGeos.push(g);
    return g;
  };
  const tm = <T extends THREE.Material>(m: T): T => {
    ownMats.push(m);
    return m;
  };

  const cloneTex = (t: THREE.CanvasTexture | undefined, rx: number, ry: number): THREE.CanvasTexture | undefined => {
    if (!t) return undefined;
    const c = t.clone();
    c.needsUpdate = true;
    c.repeat.set(rx, ry);
    return c;
  };

  const addBox = (
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    mat: THREE.Material,
    collide = false,
    tag?: FloorAwareCollider['tag'],
    cast = true
  ): THREE.Mesh => {
    const m = new THREE.Mesh(tg(new THREE.BoxGeometry(w, h, d)), mat);
    m.position.set(x, y, z);
    m.castShadow = cast;
    m.receiveShadow = true;
    root.add(m);
    if (collide) {
      colliders.push({
        minX: x - w * 0.5,
        maxX: x + w * 0.5,
        minZ: z - d * 0.5,
        maxZ: z + d * 0.5,
        minY: y - h * 0.5,
        maxY: y + h * 0.5,
        tag,
      });
    }
    return m;
  };

  // PBR Materials backed by procedural textures + bump maps
  const stuccoWhite = tm(
    new THREE.MeshStandardMaterial({
      color: 0xf6f1e8,
      map: cloneTex(textures?.stucco, 3, 1.5),
      bumpMap: cloneTex(textures?.stuccoBump, 3, 1.5),
      bumpScale: 0.04,
      roughness: 0.72,
      metalness: 0.04,
    })
  );
  const warmStone = tm(
    new THREE.MeshStandardMaterial({
      color: 0xcab699,
      map: cloneTex(textures?.concrete, 2, 2),
      bumpMap: cloneTex(textures?.concreteBump, 2, 2),
      bumpScale: 0.06,
      roughness: 0.8,
    })
  );
  const darkTrim = tm(new THREE.MeshStandardMaterial({ color: 0x20242c, roughness: 0.42, metalness: 0.4 }));
  const woodFloor = tm(
    new THREE.MeshStandardMaterial({
      color: 0x8a5a36,
      map: cloneTex(textures?.wood, 4, 4),
      bumpMap: cloneTex(textures?.woodBump, 4, 4),
      bumpScale: 0.03,
      roughness: 0.48,
      metalness: 0.05,
    })
  );
  const marbleFloor = tm(
    new THREE.MeshStandardMaterial({
      color: 0xeee9df,
      map: cloneTex(textures?.marble, 4, 4),
      bumpMap: cloneTex(textures?.marbleBump, 4, 4),
      bumpScale: 0.02,
      roughness: 0.18,
      metalness: 0.14,
    })
  );
  const bathTile = tm(
    new THREE.MeshStandardMaterial({
      color: 0xdbeafe,
      map: cloneTex(textures?.marble, 3, 3),
      roughness: 0.16,
      metalness: 0.12,
    })
  );
  const garageEpoxy = tm(
    new THREE.MeshStandardMaterial({
      color: 0x2e3540,
      map: cloneTex(textures?.concrete, 5, 5),
      bumpMap: cloneTex(textures?.concreteBump, 5, 5),
      bumpScale: 0.03,
      roughness: 0.28,
      metalness: 0.26,
    })
  );
  const teakWood = tm(
    new THREE.MeshStandardMaterial({
      color: 0x62391d,
      map: cloneTex(textures?.wood, 2, 1),
      bumpMap: cloneTex(textures?.woodBump, 2, 1),
      bumpScale: 0.04,
      roughness: 0.56,
    })
  );
  const goldAccent = tm(new THREE.MeshStandardMaterial({ color: 0xd4af37, roughness: 0.24, metalness: 0.88 }));
  const glassMat = tm(
    new THREE.MeshPhysicalMaterial({
      color: 0x9bd2f2,
      transparent: true,
      opacity: 0.34,
      roughness: 0.08,
      metalness: 0.25,
      clearcoat: 1.0,
    })
  );
  const lawnMat = tm(
    new THREE.MeshStandardMaterial({
      color: 0x3b863e,
      map: cloneTex(textures?.grass, 10, 10),
      bumpMap: cloneTex(textures?.grassBump, 10, 10),
      bumpScale: 0.08,
      roughness: 0.94,
    })
  );
  const drivewayMat = tm(
    new THREE.MeshStandardMaterial({
      color: 0x3e444e,
      map: cloneTex(textures?.concrete, 6, 4),
      bumpMap: cloneTex(textures?.concreteBump, 6, 4),
      bumpScale: 0.05,
      roughness: 0.86,
    })
  );
  const fabricCream = tm(new THREE.MeshStandardMaterial({ color: 0xf1ece1, roughness: 0.88 }));
  const fabricCrimson = tm(new THREE.MeshStandardMaterial({ color: 0x8b1e24, roughness: 0.86 }));
  const fabricTeal = tm(new THREE.MeshStandardMaterial({ color: 0x0f766e, roughness: 0.82 }));
  const metalSilver = tm(
    new THREE.MeshStandardMaterial({
      color: 0xcbd5e1,
      map: cloneTex(textures?.metal, 3, 2),
      bumpMap: cloneTex(textures?.metalBump, 3, 2),
      bumpScale: 0.03,
      roughness: 0.26,
      metalness: 0.84,
    })
  );
  const gateIron = tm(new THREE.MeshStandardMaterial({ color: 0x16191f, roughness: 0.34, metalness: 0.82 }));
  const waterNormalTex = cloneTex(textures?.waterNormal, 3, 2);
  const poolWaterMat = tm(
    new THREE.MeshPhysicalMaterial({
      color: 0x0ea5e9,
      emissive: 0x0369a1,
      emissiveIntensity: 0.16,
      roughness: 0.08,
      metalness: 0.12,
      transparent: true,
      opacity: 0.78,
      clearcoat: 1.0,
      bumpMap: waterNormalTex,
      bumpScale: 0.08,
    })
  );
  const poolTileMat = tm(new THREE.MeshStandardMaterial({ color: 0x0284c7, roughness: 0.32, metalness: 0.1 }));

  // =========================================================
  // ESTATE LOT, COMPOUND WALLS, GATE, DRIVEWAY & GARDEN
  // Lot: x [-304 .. -216], z [96 .. 184]
  // =========================================================
  const lotLawn = new THREE.Mesh(tg(new THREE.PlaneGeometry(90, 90)), lawnMat);
  lotLawn.rotation.x = -Math.PI / 2;
  lotLawn.position.set(-260, 0.04, 140);
  lotLawn.receiveShadow = true;
  root.add(lotLawn);

  // Paved Driveway from East Gate (-215) to Garage (-266)
  const driveway = new THREE.Mesh(tg(new THREE.PlaneGeometry(54, 30)), drivewayMat);
  driveway.rotation.x = -Math.PI / 2;
  driveway.position.set(-241, 0.07, 149);
  driveway.receiveShadow = true;
  root.add(driveway);

  // Driveway stone border strips
  addBox(-241, 0.09, 134, 54, 0.08, 0.65, warmStone, false, undefined, false);
  addBox(-241, 0.09, 164, 54, 0.08, 0.65, warmStone, false, undefined, false);

  // Marble walkway to front porch
  const walkway = new THREE.Mesh(tg(new THREE.PlaneGeometry(46, 8)), marbleFloor);
  walkway.rotation.x = -Math.PI / 2;
  walkway.position.set(-242, 0.08, 118);
  walkway.receiveShadow = true;
  root.add(walkway);

  // Perimeter compound walls (height 2.8m) + coping caps
  addBox(-260, 1.4, 96, 88, 2.8, 0.7, stuccoWhite, true);
  addBox(-260, 2.9, 96, 88.4, 0.22, 0.95, warmStone, false);
  addBox(-260, 1.4, 184, 88, 2.8, 0.7, stuccoWhite, true);
  addBox(-260, 2.9, 184, 88.4, 0.22, 0.95, warmStone, false);
  addBox(-304, 1.4, 140, 0.7, 2.8, 88, stuccoWhite, true);
  addBox(-304, 2.9, 140, 0.95, 0.22, 88.4, warmStone, false);
  // East wall split for grand entrance gate (opening z: 136..158)
  addBox(-216, 1.4, 116, 0.8, 2.8, 40, stuccoWhite, true);
  addBox(-216, 2.9, 116, 1.0, 0.22, 40, warmStone, false);
  addBox(-216, 1.4, 171, 0.8, 2.8, 26, stuccoWhite, true);
  addBox(-216, 2.9, 171, 1.0, 0.22, 26, warmStone, false);

  // Gate pillars + decorative bronze lanterns
  for (const pz of [136, 158]) {
    addBox(-216, 2.35, pz, 1.9, 4.7, 1.9, warmStone, true);
    addBox(-216, 4.78, pz, 2.2, 0.24, 2.2, darkTrim, false);
    const bm = tm(new THREE.MeshBasicMaterial({ color: 0xffdf99 }));
    exteriorBulbs.push(bm);
    const globe = new THREE.Mesh(tg(new THREE.SphereGeometry(0.42, 12, 10)), bm);
    globe.position.set(-216, 5.2, pz);
    root.add(globe);
  }
  addBox(-216, 4.6, 147, 1.25, 0.72, 24.4, darkTrim, false);

  // Animated sliding iron double gate with vertical spears
  const gateLeft = addBox(-216, 1.8, 141.5, 0.25, 3.6, 10.6, gateIron, true, 'main_gate');
  const gateRight = addBox(-216, 1.8, 152.5, 0.25, 3.6, 10.6, gateIron, true, 'main_gate');
  for (const gl of [gateLeft, gateRight]) {
    for (let z = -4.8; z <= 4.8; z += 1.2) {
      const bar = new THREE.Mesh(tg(new THREE.BoxGeometry(0.32, 3.8, 0.14)), goldAccent);
      bar.position.set(0, 0.1, z);
      gl.add(bar);
    }
  }

  // Front Yard Tiered Fountain (-238, 111)
  const fBase = new THREE.Mesh(tg(new THREE.CylinderGeometry(3.8, 4.3, 0.8, 22)), warmStone);
  fBase.position.set(-238, 0.4, 111);
  fBase.castShadow = true;
  root.add(fBase);
  const fWater = new THREE.Mesh(tg(new THREE.CylinderGeometry(3.25, 3.25, 0.18, 22)), poolWaterMat);
  fWater.position.set(-238, 0.72, 111);
  root.add(fWater);
  const fSpire = new THREE.Mesh(tg(new THREE.CylinderGeometry(0.28, 0.62, 2.2, 14)), marbleFloor);
  fSpire.position.set(-238, 1.5, 111);
  root.add(fSpire);
  const fBowl = new THREE.Mesh(tg(new THREE.CylinderGeometry(1.5, 0.6, 0.42, 16)), marbleFloor);
  fBowl.position.set(-238, 2.1, 111);
  root.add(fBowl);

  // =========================================================
  // LUXURY SWIMMING POOL & DECK (South lawn: x -254..-228, z 166..180)
  // =========================================================
  addBox(-242, 0.08, 173, 30, 0.12, 15.5, marbleFloor, false, undefined, false); // Deck apron
  addBox(-241, 0.18, 173, 21.5, 0.24, 10.6, poolTileMat, false, undefined, false); // Mosaic basin rim
  const poolWater = new THREE.Mesh(tg(new THREE.PlaneGeometry(19.8, 9.0)), poolWaterMat);
  poolWater.rotation.x = -Math.PI / 2;
  poolWater.position.set(-241, 0.31, 173);
  root.add(poolWater);
  // Pool uses emissive water shader/rim rather than a global dynamic PointLight
  // Pool loungers + umbrella on west deck edge
  for (const lz of [170.5, 175.5]) {
    addBox(-254.2, 0.32, lz, 2.4, 0.24, 0.9, teakWood, false);
    addBox(-254.2, 0.48, lz, 2.25, 0.12, 0.82, fabricCream, false);
    const back = addBox(-255.2, 0.72, lz, 0.85, 0.12, 0.82, fabricTeal, false);
    back.rotation.z = -0.58;
  }
  const umbPole = new THREE.Mesh(tg(new THREE.CylinderGeometry(0.06, 0.08, 2.8, 8)), metalSilver);
  umbPole.position.set(-254.2, 1.4, 173);
  root.add(umbPole);
  const umbCanopy = new THREE.Mesh(tg(new THREE.ConeGeometry(2.2, 0.7, 8)), fabricCream);
  umbCanopy.position.set(-254.2, 2.85, 173);
  umbCanopy.castShadow = true;
  root.add(umbCanopy);

  // Lush Courtyard Trees (multi-puff crowns) & Hedges
  const trunkMat = tm(new THREE.MeshStandardMaterial({ color: 0x623d1e, roughness: 0.92 }));
  const leafDark = tm(new THREE.MeshStandardMaterial({ color: 0x1e5c28, roughness: 0.86 }));
  const leafBright = tm(new THREE.MeshStandardMaterial({ color: 0x2f7d36, roughness: 0.82 }));
  const gardenTrees: Array<[number, number]> = [
    [-225, 103], [-251, 102], [-226, 128], [-223, 176], [-264, 176], [-284, 176], [-298, 105],
  ];
  gardenTrees.forEach(([tx, tz], i) => {
    const h = 4.6 + (i % 3) * 0.7;
    const tr = new THREE.Mesh(tg(new THREE.CylinderGeometry(0.2, 0.36, h, 8)), trunkMat);
    tr.position.set(tx, h * 0.5, tz);
    tr.castShadow = true;
    root.add(tr);
    const c1 = new THREE.Mesh(tg(new THREE.DodecahedronGeometry(1.9, 1)), i % 2 === 0 ? leafDark : leafBright);
    c1.position.set(tx, h + 0.5, tz);
    c1.castShadow = true;
    root.add(c1);
    const c2 = new THREE.Mesh(tg(new THREE.DodecahedronGeometry(1.35, 1)), leafBright);
    c2.position.set(tx + 0.9, h + 1.0, tz + 0.6);
    root.add(c2);
    const c3 = new THREE.Mesh(tg(new THREE.DodecahedronGeometry(1.25, 1)), leafDark);
    c3.position.set(tx - 0.85, h + 0.8, tz - 0.5);
    root.add(c3);
  });
  addBox(-240, 0.55, 101, 24, 1.1, 1.4, leafDark, false);
  addBox(-238, 0.55, 127, 20, 1.1, 1.4, leafDark, false);

  // Garden warm bollard lights
  for (const [bx, bz] of [[-222, 114], [-222, 122], [-248, 114], [-248, 122], [-256, 137], [-256, 161], [-228, 167], [-252, 167]]) {
    addBox(bx, 0.45, bz, 0.22, 0.9, 0.22, darkTrim, false, undefined, false);
    const bm = tm(new THREE.MeshBasicMaterial({ color: 0xffe49a }));
    exteriorBulbs.push(bm);
    const b = new THREE.Mesh(tg(new THREE.SphereGeometry(0.14, 8, 8)), bm);
    b.position.set(bx, 0.96, bz);
    root.add(b);
  }

  // =========================================================
  // MAIN LUXURY MANSION (x: -292 .. -268, z: 106 .. 132)
  // Floors: Ground = 0m, Second (Bedroom) = 4.2m, Rooftop = 8.4m
  // =========================================================
  const addPointLight = (x: number, y: number, z: number, color: number, intensity: number, dist: number) => {
    const pl = new THREE.PointLight(color, intensity, dist, 1.6);
    pl.position.set(x, y, z);
    root.add(pl);
    interiorLights.push(pl);
    return pl;
  };

  // --- GROUND FLOOR (y = 0 .. 4.2) ---
  addBox(-274, 0.06, 119, 12, 0.12, 26, marbleFloor, false, undefined, false);
  addBox(-286, 0.06, 112, 12, 0.12, 12, marbleFloor, false, undefined, false);
  addBox(-286, 0.06, 125, 12, 0.12, 14, bathTile, false, undefined, false);

  // Front Entrance Porch (East: x = -268..-262, z = 112..124)
  addBox(-265, 0.08, 118, 6, 0.16, 14, marbleFloor, false, undefined, false);
  addBox(-262.4, 2.1, 112, 0.65, 4.2, 0.65, warmStone, true);
  addBox(-262.4, 2.1, 124, 0.65, 4.2, 0.65, warmStone, true);
  // Porch soffit overhang wood ceiling
  addBox(-265, 4.08, 118, 6.4, 0.18, 14.4, teakWood, false);

  // Exterior Ground Walls
  addBox(-292, 2.1, 119, 0.45, 4.2, 26, stuccoWhite, true);
  addBox(-280, 2.1, 106, 24, 4.2, 0.45, stuccoWhite, true);
  addBox(-280, 2.1, 132, 24, 4.2, 0.45, stuccoWhite, true);
  addBox(-268, 2.1, 110, 0.45, 4.2, 8, stuccoWhite, true);
  addBox(-268, 2.1, 127, 0.45, 4.2, 10, stuccoWhite, true);
  // Framed entrance glass panels
  addBox(-267.9, 2.0, 110, 0.1, 2.5, 4.5, glassMat, false, undefined, false);
  addBox(-267.85, 3.3, 110, 0.16, 0.14, 4.7, darkTrim, false);
  addBox(-267.85, 0.72, 110, 0.16, 0.14, 4.7, darkTrim, false);

  // Interior Ground Partitions
  addBox(-280, 2.1, 109.5, 0.35, 4.2, 7, warmStone, true);
  addBox(-280, 2.1, 125.5, 0.35, 4.2, 5, warmStone, true);
  addBox(-286, 2.1, 118, 12, 4.2, 0.35, warmStone, true);

  // Living Room Furniture
  addBox(-274, 0.15, 113, 6.4, 0.05, 5.4, fabricCrimson, false, undefined, false);
  addBox(-274, 0.48, 110, 5.4, 0.72, 1.35, fabricCream, false);
  addBox(-276.5, 0.48, 112.4, 1.35, 0.72, 3.6, fabricCream, false);
  addBox(-273.5, 0.44, 113, 2.4, 0.14, 1.25, teakWood, false);
  addBox(-273.5, 0.2, 113, 1.85, 0.35, 0.85, darkTrim, false);
  addBox(-274, 0.55, 106.7, 4.2, 0.65, 0.65, teakWood, false);
  addBox(-274, 2.0, 106.45, 3.6, 1.92, 0.12, darkTrim, false);
  const ch = new THREE.Mesh(tg(new THREE.OctahedronGeometry(0.58, 1)), goldAccent);
  ch.position.set(-274, 3.4, 114);
  root.add(ch);
  addPointLight(-277, 5.0, 114, 0xffe4b5, 28, 26);

  // Kitchen (Island + Range Hood + Cabinets + Dining)
  addBox(-290.8, 0.55, 112, 1.4, 1.1, 8.8, darkTrim, false);
  addBox(-290.8, 1.13, 112, 1.5, 0.08, 9.0, marbleFloor, false);
  addBox(-290.8, 3.1, 112, 0.9, 1.0, 8.6, teakWood, false); // Upper cabinets
  addBox(-286.5, 1.15, 107.2, 1.4, 2.3, 1.2, metalSilver, false); // Fridge
  addBox(-285, 0.82, 113, 2.8, 0.1, 1.8, teakWood, false);
  for (const [cx, cz] of [[-285, 111.7], [-285, 114.3], [-283.6, 113], [-286.4, 113]]) {
    addBox(cx, 0.45, cz, 0.6, 0.9, 0.6, fabricTeal, false);
  }


  // Bathroom
  addBox(-290.6, 0.52, 122, 1.2, 1.0, 2.8, teakWood, false);
  addBox(-290.6, 1.05, 122, 1.26, 0.08, 2.9, marbleFloor, false);
  addBox(-291.5, 1.85, 122, 0.1, 1.15, 2.25, glassMat, false);
  addBox(-289.2, 0.45, 129, 3.2, 0.9, 1.8, stuccoWhite, false);
  addBox(-283, 1.6, 129.5, 2.4, 3.2, 2.4, glassMat, false, undefined, false);


  // --- STAIRCASE 1 (Ground 0 -> Floor 2 4.2m) ---
  for (let i = 0; i < 12; i++) {
    const sx = -270.4 - i * (9.2 / 11);
    const sy = (i + 1) * (4.2 / 12) - 0.15;
    addBox(sx, sy, 125.5, 0.9, 0.3, 3.9, teakWood, false);
  }

  // --- SECOND FLOOR (y = 4.2 .. 8.4) ---
  addBox(-280, 4.15, 114.75, 24, 0.25, 17.5, woodFloor, false);
  addBox(-286, 4.15, 127.75, 12, 0.25, 8.5, woodFloor, false);
  addBox(-274, 4.15, 129.75, 12, 0.25, 4.5, woodFloor, false);

  // Balcony slab (East overlooking garden/city)
  addBox(-264.5, 4.15, 114, 7, 0.25, 16, marbleFloor, false);
  addBox(-261.2, 4.85, 114, 0.15, 1.2, 16, glassMat, true);
  addBox(-264.5, 4.85, 106.2, 7, 1.2, 0.15, glassMat, true);
  addBox(-264.5, 4.85, 121.8, 7, 1.2, 0.15, glassMat, true);
  addBox(-261.2, 5.45, 114, 0.22, 0.12, 16.2, goldAccent, false);
  addBox(-264, 4.65, 109.5, 1.1, 0.9, 1.1, fabricTeal, false);
  addBox(-264, 4.65, 118.5, 1.1, 0.9, 1.1, fabricTeal, false);

  // Second Floor Exterior Walls
  addBox(-292, 6.3, 119, 0.45, 4.2, 26, stuccoWhite, true);
  addBox(-280, 6.3, 106, 24, 4.2, 0.45, stuccoWhite, true);
  addBox(-280, 6.3, 132, 24, 4.2, 0.45, stuccoWhite, true);
  addBox(-268, 6.3, 108.5, 0.45, 4.2, 5, stuccoWhite, true);
  addBox(-268, 6.3, 125, 0.45, 4.2, 14, stuccoWhite, true);

  // Master Bedroom (Player Spawns at -276, 4.2, 114)
  addBox(-285.5, 4.3, 114, 7.2, 0.06, 6.8, fabricTeal, false, undefined, false);
  addBox(-288.2, 4.65, 114, 4.0, 0.72, 3.2, fabricCream, false);
  addBox(-290.1, 5.35, 114, 0.35, 1.65, 3.5, teakWood, false);
  addBox(-287.2, 4.72, 114, 2.2, 0.2, 3.25, fabricCrimson, false);
  addBox(-289.2, 5.05, 113.2, 0.6, 0.22, 1.0, fabricCream, false);
  addBox(-289.2, 5.05, 114.8, 0.6, 0.22, 1.0, fabricCream, false);
  for (const nz of [111.3, 116.7]) {
    addBox(-289.4, 4.6, nz, 0.9, 0.75, 0.9, teakWood, false);
    const lShade = new THREE.Mesh(tg(new THREE.CylinderGeometry(0.18, 0.28, 0.34, 10)), tm(new THREE.MeshBasicMaterial({ color: 0xffe4a0 })));
    lShade.position.set(-289.4, 5.2, nz);
    root.add(lShade);
  }
  addBox(-280, 5.55, 107.2, 4.8, 2.6, 1.3, teakWood, false);
  addBox(-280, 6.5, 106.35, 3.2, 1.5, 0.08, goldAccent, false);


  // --- STAIRCASE 2 (Floor 2 4.2m -> Rooftop 8.4m) ---
  for (let i = 0; i < 12; i++) {
    const sx = -279.6 + i * (9.2 / 11);
    const sy = 4.2 + (i + 1) * (4.2 / 12) - 0.15;
    addBox(sx, sy, 129.5, 0.9, 0.3, 3.9, teakWood, false);
  }

  // --- ROOFTOP (y = 8.4) with Cantilevered Architectural Overhang ---
  addBox(-280, 8.35, 116.75, 25.4, 0.32, 22.8, marbleFloor, false);
  addBox(-286, 8.35, 129.75, 12, 0.28, 4.5, marbleFloor, false);
  addBox(-280, 8.15, 116.75, 25.6, 0.12, 23.0, teakWood, false); // Warm wood soffit under overhang

  addBox(-280, 9.0, 106.2, 24, 1.15, 0.45, stuccoWhite, true);
  addBox(-280, 9.0, 131.8, 24, 1.15, 0.45, stuccoWhite, true);
  addBox(-291.8, 9.0, 119, 0.45, 1.15, 26, stuccoWhite, true);
  addBox(-268.2, 9.0, 116.8, 0.3, 1.15, 21.5, glassMat, true);

  // Rooftop Pergola & Lounge
  for (const px of [-288, -274]) {
    for (const pz of [109, 121]) {
      addBox(px, 9.9, pz, 0.35, 3.0, 0.35, teakWood, false);
    }
  }
  for (let i = 0; i < 6; i++) {
    addBox(-281, 11.45, 109 + i * 2.4, 15, 0.2, 0.38, teakWood, false);
  }
  addBox(-282, 8.85, 115, 4.2, 0.7, 1.2, fabricCream, false);
  addBox(-282, 8.85, 119, 4.2, 0.7, 1.2, fabricTeal, false);
  addBox(-282, 8.75, 117, 2.2, 0.35, 1.4, teakWood, false);
  for (let i = 0; i < 5; i++) {
    const bm = tm(new THREE.MeshBasicMaterial({ color: 0xffdf9a }));
    exteriorBulbs.push(bm);
    const bulb = new THREE.Mesh(tg(new THREE.SphereGeometry(0.18, 8, 8)), bm);
    bulb.position.set(-287 + i * 3, 11.2, 115);
    root.add(bulb);
  }

  // Modern architectural facade fins
  for (const fz of [108, 114, 122, 128]) {
    addBox(-268, 4.2, fz, 1.05, 8.4, 0.45, warmStone, false);
  }

  // =========================================================
  // CONNECTED PERSONAL VEHICLE GARAGE (x: -292..-266, z: 136..162)
  // =========================================================
  addBox(-279, 0.08, 149, 26, 0.16, 26, garageEpoxy, false, undefined, false);
  addBox(-279, 4.65, 149, 27.6, 0.48, 27.6, darkTrim, false);
  addBox(-279, 4.38, 149, 26.8, 0.12, 26.8, teakWood, false);
  addBox(-292, 2.35, 149, 0.5, 4.7, 26, stuccoWhite, true);
  addBox(-279, 2.35, 136, 26, 4.7, 0.5, stuccoWhite, true);
  addBox(-279, 2.35, 162, 26, 4.7, 0.5, stuccoWhite, true);
  addBox(-266, 2.35, 137.2, 0.6, 4.7, 2.4, warmStone, true);
  addBox(-266, 2.35, 160.8, 0.6, 4.7, 2.4, warmStone, true);
  // Bay parking lines & LED ceiling strip bars
  for (const bz of [143.5, 149.5, 154.5]) {
    addBox(-276, 0.17, bz, 8.5, 0.02, 0.12, goldAccent, false, undefined, false);
  }
  const ledStripMat = tm(new THREE.MeshBasicMaterial({ color: 0xe0f2fe }));
  for (const lz of [143, 155]) {
    addBox(-277, 4.28, lz, 14, 0.08, 0.35, ledStripMat, false, undefined, false);
  }
  // Tool chest, wall shelves & tire rack
  addBox(-290.5, 0.85, 143, 1.2, 1.7, 4.2, fabricCrimson, false);
  addBox(-290.5, 1.2, 154, 1.2, 2.4, 5.2, darkTrim, false);
  for (let i = 0; i < 4; i++) {
    const spTire = new THREE.Mesh(tg(new THREE.TorusGeometry(0.36, 0.13, 8, 14)), gateIron);
    spTire.position.set(-290.5, 2.6, 149 + i * 0.42);
    spTire.rotation.y = Math.PI / 2;
    root.add(spTire);
  }
  addPointLight(-277, 4.1, 149, 0xe8f4ff, 26, 28);

  const garageDoor = addBox(-266, 2.1, 149, 0.3, 4.1, 21.4, metalSilver, true, 'garage_door');

  // --- Multi-Floor Height Resolver (unchanged exact geometry) ---
  const getFloorHeight = (x: number, z: number, currentY: number): number => {
    if (x < -292.2 || x > -261 || z < 106 || z > 132) return 0;
    if (x > -268) {
      if (z >= 106 && z <= 122 && currentY >= 3.0) return 4.2;
      return 0;
    }
    if (z >= 123.5 && z <= 127.5 && x >= -280.5 && x <= -269.5 && currentY < 6.4) {
      const t = THREE.MathUtils.clamp((-270 - x) / 10, 0, 1);
      return t * 4.2;
    }
    if (z > 127.5 && z <= 131.8 && x >= -280.5 && x <= -269.5 && currentY >= 3.2) {
      const t = THREE.MathUtils.clamp((x - -280) / 10, 0, 1);
      return 4.2 + t * 4.2;
    }
    if (currentY >= 7.0) return 8.4;
    if (currentY >= 2.8) return 4.2;
    return 0;
  };

  let gOpenLerp = 0;
  let gateOpenLerp = 1;
  const update = (dt: number, garageOpen: boolean, gateOpen: boolean, nightFactor: number) => {
    gOpenLerp = THREE.MathUtils.damp(gOpenLerp, garageOpen ? 1 : 0, 3.2, dt);
    gateOpenLerp = THREE.MathUtils.damp(gateOpenLerp, gateOpen ? 1 : 0, 3.0, dt);

    garageDoor.position.y = 2.1 + gOpenLerp * 4.1;
    gateLeft.position.z = 141.5 - gateOpenLerp * 9.8;
    gateRight.position.z = 152.5 + gateOpenLerp * 9.8;

    // Gentle shimmering ripple on pool & fountain water
    if (waterNormalTex) {
      waterNormalTex.offset.x = (waterNormalTex.offset.x + dt * 0.04) % 1;
      waterNormalTex.offset.y = (waterNormalTex.offset.y + dt * 0.025) % 1;
    }

    for (const c of colliders) {
      if (c.tag === 'garage_door') {
        c.minY = garageDoor.position.y - 2.05;
        c.maxY = garageDoor.position.y + 2.05;
      } else if (c.tag === 'main_gate') {
        if (gateOpenLerp > 0.65) {
          c.minY = 999;
          c.maxY = 1000;
        } else {
          c.minY = 0;
          c.maxY = 3.6;
        }
      }
    }

    const boost = 0.75 + nightFactor * 0.9;
    for (const l of interiorLights) {
      l.intensity = (l.color.r > 0.95 ? 26 : 24) * boost;
    }
    for (const bm of exteriorBulbs) {
      bm.color.setHex(nightFactor > 0.2 ? 0xffdf99 : 0xc4b082);
    }
  };

  const dispose = () => {
    for (const g of ownGeos) g.dispose();
    for (const m of ownMats) m.dispose();
  };

  return {
    root,
    colliders,
    interiorLights,
    exteriorBulbs,
    garageDoor,
    gateLeft,
    gateRight,
    spawnPos: { x: -276, y: 4.2, z: 114, heading: -Math.PI / 2 },
    garagePos: { x: -266, z: 149 },
    gatePos: { x: -216, z: 147 },
    garageSlots: [
      { defId: 'vayu_super', x: -276, z: 140.5, heading: -Math.PI / 2 },
      { defId: 'fortuner_suv', x: -276, z: 146.5, heading: -Math.PI / 2 },
      { defId: 'bullet_350', x: -276, z: 152.0, heading: -Math.PI / 2 },
      { defId: 'ninja_zx10r', x: -276, z: 156.5, heading: -Math.PI / 2 },
    ],
    getFloorHeight,
    update,
    dispose,
  };
}
