import * as THREE from 'three';
import {
  FLYOVER,
  RAMPS,
  getDesertFactor,
  getFlyoverHeight,
  getMountainFactor,
  getTerrainHeight,
} from './data/world';
import type { ProceduralTextureSet } from './textures';

export interface ColliderBox {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  minY?: number;
  maxY?: number;
}

export interface TrafficSignalController {
  x: number;
  z: number;
  nsRed: THREE.MeshBasicMaterial;
  nsYellow: THREE.MeshBasicMaterial;
  nsGreen: THREE.MeshBasicMaterial;
  ewRed: THREE.MeshBasicMaterial;
  ewYellow: THREE.MeshBasicMaterial;
  ewGreen: THREE.MeshBasicMaterial;
}

export interface PedestrianAgent {
  group: THREE.Group;
  leftLeg: THREE.Mesh;
  rightLeg: THREE.Mesh;
  x1: number;
  z1: number;
  x2: number;
  z2: number;
  t: number;
  dir: number;
  speed: number;
}

export interface BuiltWorld {
  root: THREE.Group;
  colliders: ColliderBox[];
  signals: TrafficSignalController[];
  buildingEmissiveMats: THREE.MeshStandardMaterial[];
  lampBulbMats: THREE.MeshBasicMaterial[];
  roadMaterials: THREE.MeshStandardMaterial[];
  pedestrians: PedestrianAgent[];
  beaconGroup: THREE.Group;
  updateAtmosphere: (nightFactor: number, wetness: number) => void;
  updateTrafficSignals: (time: number) => 'ns_green' | 'ns_yellow' | 'ew_green' | 'ew_yellow';
  updatePedestrians: (dt: number) => void;
  dispose: () => void;
}

function seededRand(seed: number): () => number {
  let s = seed % 2147483647;
  if (s <= 0) s += 2147483646;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

export function buildOpenWorld(textures: ProceduralTextureSet): BuiltWorld {
  const root = new THREE.Group();
  const colliders: ColliderBox[] = [];
  const signals: TrafficSignalController[] = [];
  const buildingEmissiveMats: THREE.MeshStandardMaterial[] = [];
  const lampBulbMats: THREE.MeshBasicMaterial[] = [];
  const roadMaterials: THREE.MeshStandardMaterial[] = [];
  const pedestrians: PedestrianAgent[] = [];
  const rand = seededRand(19470815);

  const addBoxCollider = (x: number, z: number, w: number, d: number, maxY = 50, minY = -2) => {
    colliders.push({
      minX: x - w * 0.5,
      maxX: x + w * 0.5,
      minZ: z - d * 0.5,
      maxZ: z + d * 0.5,
      minY,
      maxY,
    });
  };

  // --- 1. CONTINUOUS TERRAIN WITH VERTEX COLOR BLENDING ACROSS 5 REGIONS ---
  const terrainSize = 1800;
  const segs = 128;
  const terrainGeo = new THREE.PlaneGeometry(terrainSize, terrainSize, segs, segs);
  terrainGeo.rotateX(-Math.PI / 2);
  const posAttr = terrainGeo.attributes.position as THREE.BufferAttribute;
  const colors = new Float32Array(posAttr.count * 3);
  const cCity = new THREE.Color('#4a5c47');
  const cVillage = new THREE.Color('#4d7c38');
  const cMountain = new THREE.Color('#5f6760');
  const cSnowPeak = new THREE.Color('#cbd5e1');
  const cDesert = new THREE.Color('#d2a25d');
  const tmpColor = new THREE.Color();

  for (let i = 0; i < posAttr.count; i++) {
    const x = posAttr.getX(i);
    const z = posAttr.getZ(i);
    const h = getTerrainHeight(x, z);
    posAttr.setY(i, h);

    const mf = getMountainFactor(x, z);
    const df = getDesertFactor(x, z);
    const vf = Math.max(0, Math.min(1, 1 - Math.hypot(x - 355, z + 20) / 240));

    tmpColor.copy(cCity);
    if (vf > 0) tmpColor.lerp(cVillage, vf * 0.92);
    if (mf > 0) {
      tmpColor.lerp(cMountain, Math.min(1, mf * 1.15));
      if (h > 26) tmpColor.lerp(cSnowPeak, Math.min(1, (h - 26) / 14));
    }
    if (df > 0) tmpColor.lerp(cDesert, Math.min(1, df * 1.25));

    // Rim mountain tint
    const edge = Math.max(Math.abs(x), Math.abs(z));
    if (edge > 620) {
      tmpColor.lerp(cMountain, Math.min(1, (edge - 620) / 140));
    }

    colors[i * 3] = tmpColor.r;
    colors[i * 3 + 1] = tmpColor.g;
    colors[i * 3 + 2] = tmpColor.b;
  }
  terrainGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  terrainGeo.computeVertexNormals();

  const terrainMat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.94,
    metalness: 0.02,
  });
  const terrain = new THREE.Mesh(terrainGeo, terrainMat);
  terrain.receiveShadow = true;
  root.add(terrain);

  // Helper to build road strip with texture repeat
  const addRoadStrip = (
    x: number,
    z: number,
    w: number,
    l: number,
    rotY: number,
    tex: THREE.CanvasTexture,
    yOffset = 0.08,
    repeatLen = 22
  ) => {
    const t = tex.clone();
    t.needsUpdate = true;
    t.repeat.set(1, Math.max(1, l / repeatLen));
    const mat = new THREE.MeshStandardMaterial({
      map: t,
      roughness: 0.84,
      metalness: 0.06,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    roadMaterials.push(mat);
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, l), mat);
    mesh.rotation.x = -Math.PI / 2;
    mesh.rotation.z = rotY;
    mesh.position.set(x, getTerrainHeight(x, z) + yOffset, z);
    mesh.receiveShadow = true;
    root.add(mesh);
  };

  // --- 2. ROAD NETWORK ---
  // Modern City Grid (3 North-South + 3 East-West avenues)
  for (const gx of [-110, 0, 110]) {
    if (gx === 0) continue; // NH-44 handles x=0
    addRoadStrip(gx, 0, 14, 300, 0, textures.cityRoad, 0.1, 20);
  }
  for (const gz of [-110, 0, 110]) {
    addRoadStrip(0, gz, 14, 300, Math.PI / 2, textures.cityRoad, 0.11, 20);
  }

  // NH-44 Multi-Lane Highway (x = 0, running from z = -620 to z = 420)
  addRoadStrip(0, -100, 24, 1040, 0, textures.highwayRoad, 0.12, 26);

  // Village Dirt Road (east from x = 140 to x = 540 along z = 0)
  addRoadStrip(340, 0, 13, 400, Math.PI / 2, textures.dirtRoad, 0.12, 18);
  addRoadStrip(355, -20, 10, 220, 0, textures.dirtRoad, 0.13, 18);

  // Thar Desert Diagonal Highway (from city center SE to x=460, z=460)
  const diagLen = 630;
  const diagMeshMat = new THREE.MeshStandardMaterial({
    map: textures.sandRoad.clone(),
    roughness: 0.88,
    metalness: 0.03,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  diagMeshMat.map!.needsUpdate = true;
  diagMeshMat.map!.repeat.set(1, diagLen / 20);
  roadMaterials.push(diagMeshMat);
  const diagRoad = new THREE.Mesh(new THREE.PlaneGeometry(16, diagLen), diagMeshMat);
  diagRoad.rotation.x = -Math.PI / 2;
  diagRoad.rotation.z = Math.PI / 4;
  diagRoad.position.set(222, 0.14, 222);
  diagRoad.receiveShadow = true;
  root.add(diagRoad);

  // Mountain Pass Ring Road (follows terrain height!)
  const mCenterX = -350;
  const mCenterZ = -320;
  const mRadius = 125;
  const mSegs = 64;
  const mRoadVerts: number[] = [];
  const mRoadUvs: number[] = [];
  const mRoadIndices: number[] = [];
  for (let i = 0; i <= mSegs; i++) {
    const a = (i / mSegs) * Math.PI * 2;
    const cos = Math.cos(a);
    const sin = Math.sin(a);
    const halfW = 7.5;
    const xIn = mCenterX + cos * (mRadius - halfW);
    const zIn = mCenterZ + sin * (mRadius - halfW);
    const xOut = mCenterX + cos * (mRadius + halfW);
    const zOut = mCenterZ + sin * (mRadius + halfW);
    mRoadVerts.push(xIn, getTerrainHeight(xIn, zIn) + 0.35, zIn);
    mRoadVerts.push(xOut, getTerrainHeight(xOut, zOut) + 0.35, zOut);
    mRoadUvs.push(0, (i / mSegs) * 28);
    mRoadUvs.push(1, (i / mSegs) * 28);
    if (i < mSegs) {
      const b = i * 2;
      mRoadIndices.push(b, b + 1, b + 2, b + 1, b + 3, b + 2);
    }
  }
  const mRoadGeo = new THREE.BufferGeometry();
  mRoadGeo.setAttribute('position', new THREE.Float32BufferAttribute(mRoadVerts, 3));
  mRoadGeo.setAttribute('uv', new THREE.Float32BufferAttribute(mRoadUvs, 2));
  mRoadGeo.setIndex(mRoadIndices);
  mRoadGeo.computeVertexNormals();
  const mRoadMat = new THREE.MeshStandardMaterial({
    map: textures.cityRoad,
    roughness: 0.85,
    side: THREE.DoubleSide,
  });
  roadMaterials.push(mRoadMat);
  const mRoad = new THREE.Mesh(mRoadGeo, mRoadMat);
  mRoad.receiveShadow = true;
  root.add(mRoad);

  // Connector road from City (-110, -110) up into Mountain Pass
  const connGeo = new THREE.PlaneGeometry(14, 155);
  connGeo.rotateX(-Math.PI / 2);
  const connMat = new THREE.MeshStandardMaterial({ map: textures.cityRoad, roughness: 0.85 });
  roadMaterials.push(connMat);
  const conn = new THREE.Mesh(connGeo, connMat);
  conn.position.set(-185, 2.1, -185);
  conn.rotation.order = 'YXZ';
  conn.rotation.y = Math.PI / 4;
  conn.rotation.x = 0.04;
  conn.receiveShadow = true;
  root.add(conn);

  // --- 3. MG ROAD ELEVATED FLYOVER (x = -110, z = -120..120) ---
  const flySegs = 24;
  const deckVerts: number[] = [];
  const deckUvs: number[] = [];
  const deckIdx: number[] = [];
  const railMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.55, metalness: 0.25 });
  const concreteMat = new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.88 });
  const deckMat = new THREE.MeshStandardMaterial({
    map: textures.cityRoad.clone(),
    roughness: 0.82,
    side: THREE.DoubleSide,
  });
  deckMat.map!.repeat.set(1, 10);
  roadMaterials.push(deckMat);

  for (let i = 0; i <= flySegs; i++) {
    const z = FLYOVER.zStart + (i / flySegs) * (FLYOVER.zEnd - FLYOVER.zStart);
    const h = getFlyoverHeight(FLYOVER.x, z) ?? 0;
    const hw = FLYOVER.width * 0.5;
    deckVerts.push(FLYOVER.x - hw, h + 0.16, z);
    deckVerts.push(FLYOVER.x + hw, h + 0.16, z);
    deckUvs.push(0, i / flySegs);
    deckUvs.push(1, i / flySegs);
    if (i < flySegs) {
      const b = i * 2;
      deckIdx.push(b, b + 1, b + 2, b + 1, b + 3, b + 2);
      // Side jersey barrier posts
      if (i % 2 === 0) {
        for (const sx of [-hw + 0.35, hw - 0.35]) {
          const barrier = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.9, 10.2), railMat);
          barrier.position.set(FLYOVER.x + sx, h + 0.6, z + 5);
          root.add(barrier);
        }
      }
    }
    if (i % 4 === 0 && h > 2.2) {
      const pillar = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.35, h, 10), concreteMat);
      pillar.position.set(FLYOVER.x, h * 0.5, z);
      pillar.castShadow = true;
      pillar.receiveShadow = true;
      root.add(pillar);
      addBoxCollider(FLYOVER.x, z, 2.5, 2.5, h - 0.5, 0);
    }
  }
  const deckGeo = new THREE.BufferGeometry();
  deckGeo.setAttribute('position', new THREE.Float32BufferAttribute(deckVerts, 3));
  deckGeo.setAttribute('uv', new THREE.Float32BufferAttribute(deckUvs, 2));
  deckGeo.setIndex(deckIdx);
  deckGeo.computeVertexNormals();
  const flyDeck = new THREE.Mesh(deckGeo, deckMat);
  flyDeck.receiveShadow = true;
  flyDeck.castShadow = true;
  root.add(flyDeck);

  // --- 4. MODERN CITY BUILDINGS, MARKETS, GARAGE & PETROL PUMP ---
  const bMats = textures.buildingAlbedo.map((albedo, i) => {
    const m = new THREE.MeshStandardMaterial({
      map: albedo,
      emissive: new THREE.Color('#ffffff'),
      emissiveMap: textures.buildingEmissive[i],
      emissiveIntensity: 0.05,
      roughness: 0.58,
      metalness: i === 0 ? 0.45 : 0.12,
    });
    buildingEmissiveMats.push(m);
    return m;
  });

  const roofMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.9 });
  const citySlots: Array<[number, number, number, number, number]> = [
    // NE block
    [45, -45, 28, 36, 26], [78, -45, 24, 24, 24], [45, -80, 26, 48, 22], [78, -80, 22, 28, 22],
    // NW block
    [-45, -45, 28, 42, 26], [-78, -45, 22, 26, 24], [-45, -80, 26, 56, 24], [-78, -80, 24, 34, 22],
    // SW block
    [-45, 76, 26, 30, 26], [-78, 76, 22, 20, 24],
    // SE block
    [45, 76, 28, 34, 26], [78, 76, 24, 22, 24],
    // Outer ring city skyline
    [-150, -45, 28, 52, 28], [-150, 45, 26, 38, 26], [-150, 145, 28, 28, 28],
    [150, -55, 28, 40, 28], [150, 55, 26, 30, 26], [55, 150, 30, 34, 26], [-55, 150, 30, 44, 26],
    [45, -150, 26, 38, 26], [-45, -150, 28, 46, 26],
  ];

  citySlots.forEach(([x, z, w, h, d], idx) => {
    const mat = bMats[idx % bMats.length];
    const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    b.position.set(x, h * 0.5, z);
    b.castShadow = true;
    b.receiveShadow = true;
    root.add(b);
    addBoxCollider(x, z, w + 0.6, d + 0.6, h);

    // Rooftop AC/water tank & parapet
    const cap = new THREE.Mesh(new THREE.BoxGeometry(w + 0.8, 0.8, d + 0.8), roofMat);
    cap.position.set(x, h + 0.4, z);
    root.add(cap);
    const waterTank = new THREE.Mesh(new THREE.CylinderGeometry(1.4, 1.4, 2.2, 8), concreteMat);
    waterTank.position.set(x + w * 0.22, h + 1.8, z - d * 0.18);
    root.add(waterTank);

    // Colorful Indian market awning at street level
    if (idx % 2 === 0) {
      const awningColors = [0xdc2626, 0xf59e0b, 0x0284c7, 0x16a34a];
      const awning = new THREE.Mesh(
        new THREE.BoxGeometry(w * 0.85, 0.35, 3.2),
        new THREE.MeshStandardMaterial({ color: awningColors[idx % awningColors.length], roughness: 0.7 })
      );
      awning.position.set(x, 3.8, z + (z < 0 ? d * 0.5 + 1.4 : -d * 0.5 - 1.4));
      awning.rotation.x = z < 0 ? 0.25 : -0.25;
      root.add(awning);
    }
  });

  // Helper to build a Fuel Station canopy
  const addPetrolStation = (x: number, z: number, label: string) => {
    const g = new THREE.Group();
    g.position.set(x, getTerrainHeight(x, z), z);
    const canopyMat = new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.4 });
    const canopy = new THREE.Mesh(new THREE.BoxGeometry(16, 1.2, 12), canopyMat);
    canopy.position.set(0, 5.4, 0);
    canopy.castShadow = true;
    g.add(canopy);
    const topBand = new THREE.Mesh(
      new THREE.BoxGeometry(16.2, 0.55, 12.2),
      new THREE.MeshStandardMaterial({ color: 0x0284c7, roughness: 0.35 })
    );
    topBand.position.set(0, 6.1, 0);
    g.add(topBand);

    for (const px of [-6, 6]) {
      for (const pz of [-4, 4]) {
        const col = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 5.4, 10), railMat);
        col.position.set(px, 2.7, pz);
        g.add(col);
      }
    }
    // Pump island
    for (const px of [-3, 3]) {
      const pump = new THREE.Mesh(
        new THREE.BoxGeometry(0.9, 1.9, 0.65),
        new THREE.MeshStandardMaterial({ color: 0xef4444, roughness: 0.35 })
      );
      pump.position.set(px, 0.95, 0);
      g.add(pump);
    }
    const signTex = textures.createSignTexture(label, 'PETROL · REFLEX · REPAIR [E]', '#0f172a', '#f8fafc', '#f59e0b');
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(9.5, 2.6), new THREE.MeshBasicMaterial({ map: signTex }));
    sign.position.set(0, 6.8, 6.15);
    g.add(sign);
    root.add(g);
    addBoxCollider(x - 3, z, 1.4, 1.2, 2.2);
    addBoxCollider(x + 3, z, 1.4, 1.2, 2.2);
  };

  addPetrolStation(38, 42, 'BHARAT FUEL');
  addPetrolStation(-42, -360, 'NH-44 FUEL');
  addPetrolStation(250, 270, 'DUNE OUTPOST');

  // Metro Custom Garage Building (x=-36, z=42)
  {
    const gg = new THREE.Group();
    gg.position.set(-36, 0, 42);
    const body = new THREE.Mesh(new THREE.BoxGeometry(18, 7.5, 14), new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.55 }));
    body.position.set(0, 3.75, 0);
    body.castShadow = true;
    gg.add(body);
    const bay = new THREE.Mesh(new THREE.PlaneGeometry(9.5, 4.8), new THREE.MeshBasicMaterial({ color: 0xf59e0b, transparent: true, opacity: 0.3 }));
    bay.position.set(0, 2.4, 7.06);
    gg.add(bay);
    const signTex = textures.createSignTexture('CUSTOM GARAGE', 'BIKES · UPGRADES · PAINT [E]', '#111827', '#ffffff', '#f59e0b');
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(11, 3.2), new THREE.MeshBasicMaterial({ map: signTex }));
    sign.position.set(0, 6.4, 7.12);
    gg.add(sign);
    root.add(gg);
    addBoxCollider(-36, 42, 18.4, 11, 8);
  }

  // --- 5. HIGHWAY DHABA & OVERHEAD GANTRIES ---
  {
    const dg = new THREE.Group();
    dg.position.set(42, 0, -320);
    const dhabaBody = new THREE.Mesh(new THREE.BoxGeometry(18, 5.2, 12), new THREE.MeshStandardMaterial({ color: 0x9a3412, roughness: 0.78 }));
    dhabaBody.position.set(0, 2.6, 0);
    dhabaBody.castShadow = true;
    dg.add(dhabaBody);
    const signTex = textures.createSignTexture('SHER-E-PUNJAB DHABA', 'CHAI · PARATHA · REST STOP', '#7f1d1d', '#fef08a', '#f59e0b');
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(12, 3.4), new THREE.MeshBasicMaterial({ map: signTex }));
    sign.position.set(-9.1, 4.2, 0);
    sign.rotation.y = -Math.PI / 2;
    dg.add(sign);
    root.add(dg);
    addBoxCollider(42, -320, 18.5, 12.5, 6);
  }

  const addGantry = (z: number, title: string, sub: string) => {
    const mat = new THREE.MeshStandardMaterial({ color: 0x475569, metalness: 0.7, roughness: 0.35 });
    for (const sx of [-13.5, 13.5]) {
      const p = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.5, 9.5, 8), mat);
      p.position.set(sx, 4.75, z);
      root.add(p);
      addBoxCollider(sx, z, 1.2, 1.2, 9.5);
    }
    const beam = new THREE.Mesh(new THREE.BoxGeometry(28, 0.65, 0.65), mat);
    beam.position.set(0, 8.8, z);
    root.add(beam);
    const signTex = textures.createSignTexture(title, sub, '#14532d', '#ffffff', '#facc15');
    const sMat = new THREE.MeshBasicMaterial({ map: signTex, side: THREE.DoubleSide });
    const board = new THREE.Mesh(new THREE.PlaneGeometry(14, 3.8), sMat);
    board.position.set(0, 8.8, z + 0.45);
    root.add(board);
  };
  addGantry(-190, 'NH-44 NORTH', 'HIMALAYAN PASS ◄   THAR DESERT ►');
  addGantry(-430, 'EXPRESSWAY NH-44', 'SPEED LIMIT 140 · DRIVE SAFE');

  // --- 6. INDIAN VILLAGE (Houses, Farms, Temple Arch, Haat Market) ---
  const houseColors = [0xe8dcc4, 0xf2c6a0, 0xd4e6f1, 0xf9e79f, 0xd98880];
  const thatchMat = new THREE.MeshStandardMaterial({ color: 0x9a3412, roughness: 0.9 });
  for (let i = 0; i < 16; i++) {
    const angle = (i / 16) * Math.PI * 2;
    const rad = 52 + (i % 3) * 32;
    const hx = 360 + Math.cos(angle) * rad;
    const hz = -20 + Math.sin(angle) * rad;
    if (Math.abs(hz) < 16 || Math.abs(hx - 355) < 12) continue;
    const hy = getTerrainHeight(hx, hz);
    const w = 9 + rand() * 5;
    const d = 8 + rand() * 4;
    const h = 4.2 + rand() * 2.2;
    const house = new THREE.Mesh(
      new THREE.BoxGeometry(w, h, d),
      new THREE.MeshStandardMaterial({ color: houseColors[i % houseColors.length], roughness: 0.88 })
    );
    house.position.set(hx, hy + h * 0.5, hz);
    house.castShadow = true;
    house.receiveShadow = true;
    root.add(house);
    const roof = new THREE.Mesh(new THREE.ConeGeometry(Math.max(w, d) * 0.72, 2.8, 4), thatchMat);
    roof.position.set(hx, hy + h + 1.35, hz);
    roof.rotation.y = Math.PI / 4;
    root.add(roof);
    addBoxCollider(hx, hz, w + 0.5, d + 0.5, h + 1);
  }

  // Mustard & green farm plots
  const farmMats = [
    new THREE.MeshStandardMaterial({ color: 0xeab308, roughness: 0.96 }), // Mustard
    new THREE.MeshStandardMaterial({ color: 0x65a30d, roughness: 0.95 }), // Paddy
    new THREE.MeshStandardMaterial({ color: 0x4d7c0f, roughness: 0.96 }),
  ];
  for (let i = 0; i < 10; i++) {
    const fx = 260 + (i % 5) * 48;
    const fz = i < 5 ? -105 : 75;
    const plot = new THREE.Mesh(new THREE.PlaneGeometry(38, 44), farmMats[i % farmMats.length]);
    plot.rotation.x = -Math.PI / 2;
    plot.position.set(fx, getTerrainHeight(fx, fz) + 0.16, fz);
    plot.receiveShadow = true;
    root.add(plot);
  }

  // Village Temple Archway landmark
  {
    const tg = new THREE.Group();
    tg.position.set(370, 0, -42);
    const templeMat = new THREE.MeshStandardMaterial({ color: 0xd97706, roughness: 0.7 });
    for (const sx of [-7, 7]) {
      const p = new THREE.Mesh(new THREE.BoxGeometry(2.2, 8.5, 2.2), templeMat);
      p.position.set(sx, 4.25, 0);
      tg.add(p);
      addBoxCollider(370 + sx, -42, 2.4, 2.4, 9);
    }
    const archTop = new THREE.Mesh(new THREE.BoxGeometry(17.5, 2.4, 2.6), templeMat);
    archTop.position.set(0, 8.6, 0);
    tg.add(archTop);
    const dome = new THREE.Mesh(new THREE.ConeGeometry(2.8, 4.8, 8), new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.45 }));
    dome.position.set(0, 12.1, 0);
    tg.add(dome);
    root.add(tg);
  }

  // --- 7. MOUNTAIN REGION TUNNEL (Rohtang Rock Tunnel) ---
  {
    const tx = -360;
    const tz = -320;
    const ty = getTerrainHeight(tx, tz);
    const rockMat = new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.95 });
    const tunnelGroup = new THREE.Group();
    tunnelGroup.position.set(tx, ty, tz);
    tunnelGroup.rotation.y = Math.PI / 4;
    const archGeo = new THREE.CylinderGeometry(11, 11, 38, 16, 1, true, 0, Math.PI);
    archGeo.rotateZ(Math.PI / 2);
    archGeo.rotateY(Math.PI / 2);
    const arch = new THREE.Mesh(archGeo, new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.92, side: THREE.DoubleSide }));
    arch.position.set(0, 0, 0);
    tunnelGroup.add(arch);
    const cap = new THREE.Mesh(new THREE.BoxGeometry(28, 7, 38), rockMat);
    cap.position.set(0, 12.5, 0);
    tunnelGroup.add(cap);
    const signTex = textures.createSignTexture('ROHTANG TUNNEL', 'ALT 3,978m · HIMALAYAN PASS', '#1e293b', '#f8fafc', '#a78bfa');
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(11, 2.8), new THREE.MeshBasicMaterial({ map: signTex }));
    sign.position.set(0, 11.4, 19.2);
    tunnelGroup.add(sign);
    root.add(tunnelGroup);
  }

  // --- 8. DESERT REGION (Sandstone Havelis & Oasis Pool) ---
  {
    const oasisMat = new THREE.MeshStandardMaterial({ color: 0x0284c7, roughness: 0.1, metalness: 0.35 });
    const oasis = new THREE.Mesh(new THREE.CircleGeometry(24, 24), oasisMat);
    oasis.rotation.x = -Math.PI / 2;
    oasis.position.set(365, getTerrainHeight(365, 345) + 0.35, 345);
    root.add(oasis);

    const sandStoneMat = new THREE.MeshStandardMaterial({ color: 0xd4a373, roughness: 0.88 });
    const haveliPositions: Array<[number, number]> = [[310, 360], [395, 305], [335, 295], [405, 375]];
    haveliPositions.forEach(([hx, hz]) => {
      const hy = getTerrainHeight(hx, hz);
      const h = new THREE.Mesh(new THREE.BoxGeometry(12, 6.2, 10), sandStoneMat);
      h.position.set(hx, hy + 3.1, hz);
      h.castShadow = true;
      root.add(h);
      const dome = new THREE.Mesh(new THREE.SphereGeometry(2.2, 10, 8), sandStoneMat);
      dome.position.set(hx, hy + 6.4, hz);
      root.add(dome);
      addBoxCollider(hx, hz, 12.5, 10.5, 7);
    });
  }

  // --- 9. INSTANCED TREES & ROCKS ---
  const treeCount = 260;
  const trunkGeo = new THREE.CylinderGeometry(0.32, 0.48, 4.6, 6);
  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x5c4033, roughness: 0.92 });
  const crownGeo = new THREE.DodecahedronGeometry(2.8, 0);
  const crownMat = new THREE.MeshStandardMaterial({ color: 0x2f6e33, roughness: 0.85 });
  const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, treeCount);
  const crowns = new THREE.InstancedMesh(crownGeo, crownMat, treeCount);
  const dummy = new THREE.Object3D();
  const treeTint = new THREE.Color();
  let placed = 0;
  for (let i = 0; i < 650 && placed < treeCount; i++) {
    const x = (rand() - 0.5) * 1120;
    const z = (rand() - 0.5) * 1120;
    // Keep roads and city center clear
    if (Math.abs(x) < 145 && Math.abs(z) < 145) continue;
    if (Math.abs(x) < 26 && z > -640 && z < 440) continue;
    if (x > 110 && x < 550 && Math.abs(z) < 22) continue;
    if (x > 0 && z > 0 && Math.abs(x - z) < 26) continue;
    if (Math.hypot(x + 350, z + 320) < 148 && Math.hypot(x + 350, z + 320) > 102) continue;
    const df = getDesertFactor(x, z);
    if (df > 0.35 && Math.hypot(x - 365, z - 345) > 45) continue;

    const y = getTerrainHeight(x, z);
    const scale = 0.8 + rand() * 0.7;
    const mf = getMountainFactor(x, z);
    dummy.position.set(x, y + 2.2 * scale, z);
    dummy.scale.set(scale, scale * (mf > 0.3 ? 1.45 : 1), scale);
    dummy.rotation.y = rand() * Math.PI * 2;
    dummy.updateMatrix();
    trunks.setMatrixAt(placed, dummy.matrix);

    dummy.position.set(x, y + 5.2 * scale, z);
    dummy.scale.set(scale * (mf > 0.3 ? 0.72 : 1.05), scale * (mf > 0.3 ? 1.55 : 0.95), scale * (mf > 0.3 ? 0.72 : 1.05));
    dummy.updateMatrix();
    crowns.setMatrixAt(placed, dummy.matrix);

    treeTint.setHSL(mf > 0.3 ? 0.36 : 0.27 + rand() * 0.06, 0.42, 0.32 + rand() * 0.16);
    crowns.setColorAt(placed, treeTint);
    placed++;
  }
  trunks.count = placed;
  crowns.count = placed;
  trunks.instanceMatrix.needsUpdate = true;
  crowns.instanceMatrix.needsUpdate = true;
  if (crowns.instanceColor) crowns.instanceColor.needsUpdate = true;
  trunks.computeBoundingSphere();
  crowns.computeBoundingSphere();
  root.add(trunks, crowns);

  // --- 10. JUMP RAMPS ---
  const rampMat = new THREE.MeshStandardMaterial({ map: textures.rampStripes, roughness: 0.65, side: THREE.DoubleSide });
  const rampSideMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.8 });
  for (const r of RAMPS) {
    const rg = new THREE.Group();
    const baseH = getTerrainHeight(r.x, r.z);
    rg.position.set(r.x, baseH, r.z);
    rg.rotation.y = r.heading;

    const slopeLen = Math.hypot(r.length, r.height);
    const slopeAngle = Math.atan2(r.height, r.length);
    const deck = new THREE.Mesh(new THREE.BoxGeometry(r.width, 0.35, slopeLen), rampMat);
    deck.position.set(0, r.height * 0.5, 0);
    deck.rotation.x = slopeAngle;
    deck.castShadow = true;
    deck.receiveShadow = true;
    rg.add(deck);

    // Support sides
    const wedgeShape = new THREE.Shape();
    wedgeShape.moveTo(-r.length * 0.5, 0);
    wedgeShape.lineTo(r.length * 0.5, 0);
    wedgeShape.lineTo(r.length * 0.5, r.height);
    wedgeShape.closePath();
    const wedgeGeo = new THREE.ExtrudeGeometry(wedgeShape, { depth: r.width * 0.96, bevelEnabled: false });
    wedgeGeo.rotateY(Math.PI / 2);
    wedgeGeo.translate(-r.width * 0.48, 0, 0);
    const wedge = new THREE.Mesh(wedgeGeo, rampSideMat);
    rg.add(wedge);
    root.add(rg);
  }

  // --- 11. WORKING TRAFFIC SIGNALS (4 key city intersections) ---
  const poleMat = new THREE.MeshStandardMaterial({ color: 0x1f2937, metalness: 0.7, roughness: 0.4 });
  const signalCoords: Array<[number, number]> = [[0, 0], [0, -110], [0, 110], [110, 0]];
  for (const [sx, sz] of signalCoords) {
    const nsRed = new THREE.MeshBasicMaterial({ color: 0xef4444 });
    const nsYellow = new THREE.MeshBasicMaterial({ color: 0x332200 });
    const nsGreen = new THREE.MeshBasicMaterial({ color: 0x003311 });
    const ewRed = new THREE.MeshBasicMaterial({ color: 0x330000 });
    const ewYellow = new THREE.MeshBasicMaterial({ color: 0x332200 });
    const ewGreen = new THREE.MeshBasicMaterial({ color: 0x22c55e });

    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.22, 6.2, 8), poleMat);
    pole.position.set(sx + 13.5, 3.1, sz + 9.5);
    root.add(pole);

    const box = new THREE.Mesh(new THREE.BoxGeometry(0.7, 1.8, 0.7), poleMat);
    box.position.set(sx + 13.5, 5.8, sz + 9.5);
    root.add(box);

    const mkLamp = (mat: THREE.MeshBasicMaterial, lx: number, ly: number, lz: number) => {
      const m = new THREE.Mesh(new THREE.SphereGeometry(0.2, 8, 6), mat);
      m.position.set(sx + 13.5 + lx, 5.8 + ly, sz + 9.5 + lz);
      root.add(m);
    };
    mkLamp(nsRed, 0, 0.52, 0.36);
    mkLamp(nsYellow, 0, 0, 0.36);
    mkLamp(nsGreen, 0, -0.52, 0.36);
    mkLamp(ewRed, -0.36, 0.52, 0);
    mkLamp(ewYellow, -0.36, 0, 0);
    mkLamp(ewGreen, -0.36, -0.52, 0);

    signals.push({ x: sx, z: sz, nsRed, nsYellow, nsGreen, ewRed, ewYellow, ewGreen });
  }

  // --- 12. STREET LAMPS ---
  for (let z = -520; z <= 220; z += 56) {
    for (const side of [-14.2, 14.2]) {
      const lp = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.14, 7.2, 6), poleMat);
      lp.position.set(side, 3.6, z);
      root.add(lp);
      const bMat = new THREE.MeshBasicMaterial({ color: 0xffdf9e });
      lampBulbMats.push(bMat);
      const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.26, 6, 6), bMat);
      bulb.position.set(side + (side < 0 ? 0.9 : -0.9), 7.1, z);
      root.add(bulb);
    }
  }

  // --- 13. SAFE SIDEWALK PEDESTRIANS ---
  const shirtColors = [0xf59e0b, 0xef4444, 0x3b82f6, 0x10b981, 0xe2e8f0, 0xec4899];
  const pedPaths: Array<[number, number, number, number]> = [
    [16, -90, 16, 90],
    [-16, 85, -16, -85],
    [22, -16, 100, -16],
    [22, 16, 95, 16],
    [245, -10, 390, -10],
    [260, 10, 385, 10],
  ];
  for (let i = 0; i < 18; i++) {
    const [x1, z1, x2, z2] = pedPaths[i % pedPaths.length];
    const g = new THREE.Group();
    const body = new THREE.Mesh(
      new THREE.BoxGeometry(0.46, 0.68, 0.28),
      new THREE.MeshStandardMaterial({ color: shirtColors[i % shirtColors.length], roughness: 0.85 })
    );
    body.position.y = 1.08;
    g.add(body);
    const head = new THREE.Mesh(
      new THREE.SphereGeometry(0.18, 8, 8),
      new THREE.MeshStandardMaterial({ color: 0xc28e67, roughness: 0.8 })
    );
    head.position.y = 1.62;
    g.add(head);
    const legMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.9 });
    const leftLeg = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.68, 0.16), legMat);
    leftLeg.position.set(-0.12, 0.36, 0);
    g.add(leftLeg);
    const rightLeg = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.68, 0.16), legMat);
    rightLeg.position.set(0.12, 0.36, 0);
    g.add(rightLeg);
    root.add(g);
    pedestrians.push({
      group: g,
      leftLeg,
      rightLeg,
      x1,
      z1,
      x2,
      z2,
      t: rand(),
      dir: rand() > 0.5 ? 1 : -1,
      speed: 0.015 + rand() * 0.016,
    });
  }

  // Dynamic Checkpoint / Delivery / Race beacon container managed by engine
  const beaconGroup = new THREE.Group();
  root.add(beaconGroup);

  const updateAtmosphere = (nightFactor: number, wetness: number) => {
    const nf = Math.max(0, Math.min(1, nightFactor));
    for (const m of buildingEmissiveMats) {
      m.emissiveIntensity = 0.04 + nf * 1.15;
    }
    for (const bm of lampBulbMats) {
      bm.color.setHex(nf > 0.25 ? 0xffe49a : 0x808080);
    }
    const targetRoughness = Math.max(0.22, 0.86 - wetness * 0.58);
    for (const rm of roadMaterials) {
      rm.roughness = targetRoughness;
      rm.metalness = 0.05 + wetness * 0.3;
    }
  };

  const updateTrafficSignals = (time: number): 'ns_green' | 'ns_yellow' | 'ew_green' | 'ew_yellow' => {
    const cycle = time % 18;
    const state: 'ns_green' | 'ns_yellow' | 'ew_green' | 'ew_yellow' =
      cycle < 7 ? 'ns_green' : cycle < 9 ? 'ns_yellow' : cycle < 16 ? 'ew_green' : 'ew_yellow';

    for (const s of signals) {
      s.nsGreen.color.setHex(state === 'ns_green' ? 0x22c55e : 0x052e16);
      s.nsYellow.color.setHex(state === 'ns_yellow' ? 0xfacc15 : 0x3f2e05);
      s.nsRed.color.setHex(state === 'ew_green' || state === 'ew_yellow' ? 0xef4444 : 0x3b0a0a);
      s.ewGreen.color.setHex(state === 'ew_green' ? 0x22c55e : 0x052e16);
      s.ewYellow.color.setHex(state === 'ew_yellow' ? 0xfacc15 : 0x3f2e05);
      s.ewRed.color.setHex(state === 'ns_green' || state === 'ns_yellow' ? 0xef4444 : 0x3b0a0a);
    }
    return state;
  };

  const updatePedestrians = (dt: number) => {
    for (const p of pedestrians) {
      p.t += p.dir * p.speed * dt;
      if (p.t > 1) {
        p.t = 1;
        p.dir = -1;
      } else if (p.t < 0) {
        p.t = 0;
        p.dir = 1;
      }
      const x = p.x1 + (p.x2 - p.x1) * p.t;
      const z = p.z1 + (p.z2 - p.z1) * p.t;
      const y = getTerrainHeight(x, z);
      p.group.position.set(x, y, z);
      p.group.rotation.y = Math.atan2((p.x2 - p.x1) * p.dir, (p.z2 - p.z1) * p.dir);
      const swing = Math.sin(p.t * 110) * 0.45;
      p.leftLeg.rotation.x = swing;
      p.rightLeg.rotation.x = -swing;
    }
  };

  const dispose = () => {
    root.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        const m = obj as THREE.Mesh;
        m.geometry.dispose();
        if (Array.isArray(m.material)) m.material.forEach((mm) => mm.dispose());
        else m.material.dispose();
      }
    });
  };

  return {
    root,
    colliders,
    signals,
    buildingEmissiveMats,
    lampBulbMats,
    roadMaterials,
    pedestrians,
    beaconGroup,
    updateAtmosphere,
    updateTrafficSignals,
    updatePedestrians,
    dispose,
  };
}
