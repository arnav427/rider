import * as THREE from 'three';
import type { ProceduralTextureSet } from '../textures';
import { WORLD_BOUND } from './catalog';

export interface RestrictedBoundaryResult {
  root: THREE.Group;
  update: (time: number, nightFactor: number, fogColor: THREE.Color, fogDensity: number, sunDir: THREE.Vector3) => void;
  dispose: () => void;
}

function seededRand(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/**
 * Generates crisp galvanized diamond chain-link wire mesh texture with alpha cutouts
 * and subtle bottom rust/dust weathering.
 */
function createChainLinkTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  ctx.clearRect(0, 0, 256, 256);

  const step = 32;
  ctx.lineWidth = 4.2;
  ctx.strokeStyle = 'rgba(182,190,196,0.94)';
  for (let i = -256; i <= 512; i += step) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i + 256, 256);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(i + 256, 0);
    ctx.lineTo(i, 256);
    ctx.stroke();
  }
  // Thin metallic highlight glint on wire crossings
  ctx.lineWidth = 1.4;
  ctx.strokeStyle = 'rgba(235,240,244,0.65)';
  for (let i = -256; i <= 512; i += step) {
    ctx.beginPath();
    ctx.moveTo(i + 1, 0);
    ctx.lineTo(i + 257, 256);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(160, 2);
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Generates high-contrast warning signage: "RESTRICTED AREA" + Hindi "प्रतिबंधित क्षेत्र".
 */
function createRestrictedSignTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 256;
  const ctx = c.getContext('2d')!;

  // Weathered industrial yellow base
  ctx.fillStyle = '#e5b93a';
  ctx.fillRect(0, 0, 512, 256);

  // Diagonal hazard stripes along top & bottom edges
  ctx.fillStyle = '#1b1d21';
  for (let x = -40; x < 560; x += 48) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x + 24, 0);
    ctx.lineTo(x + 4, 28);
    ctx.lineTo(x - 20, 28);
    ctx.closePath();
    ctx.fill();

    ctx.beginPath();
    ctx.moveTo(x, 228);
    ctx.lineTo(x + 24, 228);
    ctx.lineTo(x + 4, 256);
    ctx.lineTo(x - 20, 256);
    ctx.closePath();
    ctx.fill();
  }

  // Deep red header bar
  ctx.fillStyle = '#991b1b';
  ctx.fillRect(20, 42, 472, 68);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 42px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('RESTRICTED AREA', 256, 77);

  // Hindi warning line
  ctx.fillStyle = '#161618';
  ctx.font = 'bold 44px sans-serif';
  ctx.fillText('प्रतिबंधित क्षेत्र', 256, 152);

  // Subtitle
  ctx.fillStyle = '#7f1d1d';
  ctx.font = 'bold 20px sans-serif';
  ctx.fillText('DO NOT CROSS · सीमा पार करना मना है', 256, 204);

  // Subtle grime border
  ctx.strokeStyle = 'rgba(40,36,30,0.6)';
  ctx.lineWidth = 8;
  ctx.strokeRect(4, 4, 504, 248);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Generates golden Indian coastal beach sand with wind ripples & damp shell speckles.
 */
function createBeachSandTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext('2d')!;
  const rand = seededRand(8881);

  ctx.fillStyle = '#cfb07a';
  ctx.fillRect(0, 0, 512, 512);

  // Soft wind-blown sand ripples
  for (let y = 0; y < 512; y += 16) {
    ctx.fillStyle = y % 32 === 0 ? 'rgba(232,208,162,0.28)' : 'rgba(156,126,78,0.18)';
    ctx.fillRect(0, y, 512, 7);
  }
  for (let i = 0; i < 4200; i++) {
    const v = Math.round((rand() - 0.5) * 34);
    ctx.fillStyle = `rgb(${205 + v},${174 + v},${120 + v})`;
    ctx.fillRect(rand() * 512, rand() * 512, 3, 2);
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(22, 4);
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Builds the complete Restricted Coastal Island Boundary surrounding the existing
 * city at ±WORLD_BOUND (620m) without altering any existing road, mission, or zone:
 *   - Tall chain-link wire mesh fence + galvanized posts + angled barbed wire + 3 strands
 *   - Regular "RESTRICTED AREA / प्रतिबंधित क्षेत्र" warning signs (inward & outward)
 *   - 12 coastal security watchtowers with night beacons
 *   - Sloped golden sandy beach outward from the fence
 *   - Instanced coastal palm trees & basalt shoreline rocks
 *   - Animated sea water extending to the horizon with shoreline foam & fog blending
 */
export function buildRestrictedBoundary(textures: ProceduralTextureSet): RestrictedBoundaryResult {
  const root = new THREE.Group();
  root.name = 'RestrictedCoastalBoundary';
  const B = WORLD_BOUND; // 620
  const BEACH_OUT = B + 122; // 742
  const SEA_OUT = 2400;
  const FENCE_H = 5.2;

  const ownGeos: THREE.BufferGeometry[] = [];
  const ownMats: THREE.Material[] = [];
  const ownTex: THREE.Texture[] = [];
  const beaconMats: THREE.MeshBasicMaterial[] = [];

  const tg = <T extends THREE.BufferGeometry>(g: T): T => {
    ownGeos.push(g);
    return g;
  };
  const tm = <T extends THREE.Material>(m: T): T => {
    ownMats.push(m);
    return m;
  };
  const tt = <T extends THREE.Texture>(t: T): T => {
    ownTex.push(t);
    return t;
  };

  // ==================== 1. CONCRETE PERIMETER APRON UNDER FENCE ====================
  const apronMat = tm(
    new THREE.MeshStandardMaterial({
      color: 0x8f8c84,
      map: textures.concrete,
      normalMap: textures.concreteNormal,
      normalScale: new THREE.Vector2(0.55, 0.55),
      roughness: 0.92,
    })
  );
  const sideLen = B * 2 + 6;
  const apronHoriz = tg(new THREE.BoxGeometry(sideLen, 0.14, 5.2));
  const apronVert = tg(new THREE.BoxGeometry(5.2, 0.14, sideLen));
  for (const z of [-B, B]) {
    const a = new THREE.Mesh(apronHoriz, apronMat);
    a.position.set(0, 0.04, z);
    a.receiveShadow = true;
    root.add(a);
  }
  for (const x of [-B, B]) {
    const a = new THREE.Mesh(apronVert, apronMat);
    a.position.set(x, 0.04, 0);
    a.receiveShadow = true;
    root.add(a);
  }

  // ==================== 2. TALL WIRE MESH FENCE + POSTS + BARBED WIRE ====================
  const chainTex = tt(createChainLinkTexture());
  const meshMat = tm(
    new THREE.MeshStandardMaterial({
      map: chainTex,
      color: 0xc2cacf,
      metalness: 0.65,
      roughness: 0.42,
      transparent: true,
      alphaTest: 0.35,
      side: THREE.DoubleSide,
    })
  );
  const postMat = tm(new THREE.MeshStandardMaterial({ color: 0x5c646b, metalness: 0.72, roughness: 0.48 }));
  const wireMat = tm(new THREE.MeshBasicMaterial({ color: 0x9aa3ab }));

  const panelGeo = tg(new THREE.PlaneGeometry(B * 2, FENCE_H));
  const sides: Array<{ x: number; z: number; rotY: number; nx: number; nz: number }> = [
    { x: 0, z: -B, rotY: 0, nx: 0, nz: -1 },
    { x: 0, z: B, rotY: Math.PI, nx: 0, nz: 1 },
    { x: -B, z: 0, rotY: Math.PI / 2, nx: -1, nz: 0 },
    { x: B, z: 0, rotY: -Math.PI / 2, nx: 1, nz: 0 },
  ];

  // Fence mesh panels + horizontal rails + 3 barbed wire strands
  const railHorizGeo = tg(new THREE.BoxGeometry(B * 2, 0.1, 0.1));
  const wireHorizGeo = tg(new THREE.BoxGeometry(B * 2, 0.045, 0.045));
  for (const s of sides) {
    const panel = new THREE.Mesh(panelGeo, meshMat);
    panel.position.set(s.x, FENCE_H * 0.5, s.z);
    panel.rotation.y = s.rotY;
    root.add(panel);

    for (const ry of [0.22, FENCE_H * 0.52, FENCE_H]) {
      const rail = new THREE.Mesh(railHorizGeo, postMat);
      rail.position.set(s.x, ry, s.z);
      rail.rotation.y = s.rotY;
      root.add(rail);
    }
    // 3 strands of taut barbed wire angled slightly outward on top of fence
    for (let wi = 0; wi < 3; wi++) {
      const outOff = 0.22 + wi * 0.22;
      const wy = FENCE_H + 0.28 + wi * 0.3;
      const wire = new THREE.Mesh(wireHorizGeo, wireMat);
      wire.position.set(s.x + s.nx * outOff, wy, s.z + s.nz * outOff);
      wire.rotation.y = s.rotY;
      root.add(wire);
    }
  }

  // Instanced galvanized steel posts + angled barbed-wire outrigger arms every 8m
  const postStep = 8;
  const countPerSide = Math.floor((B * 2) / postStep) + 1;
  const totalPosts = countPerSide * 4;
  const postGeo = tg(new THREE.CylinderGeometry(0.11, 0.13, FENCE_H + 0.25, 6));
  const armGeo = tg(new THREE.BoxGeometry(0.08, 0.95, 0.08));
  const postInst = new THREE.InstancedMesh(postGeo, postMat, totalPosts);
  const armInst = new THREE.InstancedMesh(armGeo, postMat, totalPosts);
  const dummy = new THREE.Object3D();
  let pi = 0;

  for (const s of sides) {
    const alongX = Math.abs(s.nz) > 0.5;
    for (let p = -B; p <= B; p += postStep) {
      if (pi >= totalPosts) break;
      const px = alongX ? p : s.x;
      const pz = alongX ? s.z : p;
      dummy.position.set(px, (FENCE_H + 0.25) * 0.5, pz);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      postInst.setMatrixAt(pi, dummy.matrix);

      // Angled outrigger arm pointing outward toward beach
      dummy.position.set(px + s.nx * 0.28, FENCE_H + 0.34, pz + s.nz * 0.28);
      dummy.rotation.set(s.nz * 0.65, 0, -s.nx * 0.65);
      dummy.updateMatrix();
      armInst.setMatrixAt(pi, dummy.matrix);
      pi++;
    }
  }
  postInst.count = pi;
  armInst.count = pi;
  postInst.instanceMatrix.needsUpdate = true;
  armInst.instanceMatrix.needsUpdate = true;
  postInst.computeBoundingSphere();
  armInst.computeBoundingSphere();
  root.add(postInst, armInst);

  // ==================== 3. WARNING SIGNS ("RESTRICTED AREA" / "प्रतिबंधित क्षेत्र") ====================
  const signTex = tt(createRestrictedSignTexture());
  const signMat = tm(new THREE.MeshStandardMaterial({ map: signTex, roughness: 0.58, metalness: 0.14 }));
  const signGeo = tg(new THREE.PlaneGeometry(4.6, 2.3));
  const signPositions: Array<{ x: number; y: number; z: number; rotY: number }> = [];
  for (const s of sides) {
    const alongX = Math.abs(s.nz) > 0.5;
    for (let p = -B + 48; p <= B - 48; p += 64) {
      const px = alongX ? p : s.x;
      const pz = alongX ? s.z : p;
      // Inward-facing sign (visible from city!)
      signPositions.push({ x: px - s.nx * 0.18, y: 3.1, z: pz - s.nz * 0.18, rotY: s.rotY });
      // Outward-facing sign (visible from beach)
      signPositions.push({ x: px + s.nx * 0.18, y: 3.1, z: pz + s.nz * 0.18, rotY: s.rotY + Math.PI });
    }
  }
  const signInst = new THREE.InstancedMesh(signGeo, signMat, signPositions.length);
  signPositions.forEach((sp, i) => {
    dummy.position.set(sp.x, sp.y, sp.z);
    dummy.rotation.set(0, sp.rotY, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    signInst.setMatrixAt(i, dummy.matrix);
  });
  signInst.instanceMatrix.needsUpdate = true;
  signInst.computeBoundingSphere();
  root.add(signInst);

  // ==================== 4. 12 COASTAL SECURITY WATCHTOWERS ====================
  const towerWoodMat = tm(new THREE.MeshStandardMaterial({ color: 0x5c5b53, roughness: 0.78, metalness: 0.15 }));
  const towerRoofMat = tm(new THREE.MeshStandardMaterial({ color: 0x3b4440, roughness: 0.55, metalness: 0.42 }));
  const towerGlassMat = tm(new THREE.MeshStandardMaterial({ color: 0x476b85, roughness: 0.18, metalness: 0.65 }));
  const towerCoords: Array<[number, number]> = [
    [-B + 5, -B + 5], [B - 5, -B + 5], [-B + 5, B - 5], [B - 5, B - 5],
    [-210, -B + 5], [210, -B + 5],
    [-210, B - 5], [210, B - 5],
    [-B + 5, -210], [-B + 5, 210],
    [B - 5, -210], [B - 5, 210],
  ];
  const legGeo = tg(new THREE.BoxGeometry(0.45, 11, 0.45));
  const floorGeo = tg(new THREE.BoxGeometry(5.6, 0.55, 5.6));
  const cabinGeo = tg(new THREE.BoxGeometry(4.4, 2.5, 4.4));
  const roofGeo = tg(new THREE.ConeGeometry(4.6, 1.8, 4));
  const railGeo = tg(new THREE.BoxGeometry(5.6, 1.0, 0.18));
  const beaconGeo = tg(new THREE.SphereGeometry(0.42, 8, 8));

  for (const [tx, tz] of towerCoords) {
    const g = new THREE.Group();
    g.position.set(tx, 0, tz);
    for (const dx of [-2.0, 2.0]) {
      for (const dz of [-2.0, 2.0]) {
        const leg = new THREE.Mesh(legGeo, postMat);
        leg.position.set(dx, 5.5, dz);
        leg.castShadow = true;
        g.add(leg);
      }
    }
    const fl = new THREE.Mesh(floorGeo, towerWoodMat);
    fl.position.y = 11.0;
    g.add(fl);
    const cabin = new THREE.Mesh(cabinGeo, towerGlassMat);
    cabin.position.y = 12.55;
    g.add(cabin);
    const rf = new THREE.Mesh(roofGeo, towerRoofMat);
    rf.position.y = 14.7;
    rf.rotation.y = Math.PI / 4;
    g.add(rf);
    for (const side of [-2.7, 2.7]) {
      const r1 = new THREE.Mesh(railGeo, postMat);
      r1.position.set(0, 11.75, side);
      g.add(r1);
      const r2 = new THREE.Mesh(railGeo, postMat);
      r2.position.set(side, 11.75, 0);
      r2.rotation.y = Math.PI / 2;
      g.add(r2);
    }
    const bm = tm(new THREE.MeshBasicMaterial({ color: 0xffd27a }));
    beaconMats.push(bm);
    const beacon = new THREE.Mesh(beaconGeo, bm);
    beacon.position.set(0, 15.8, 0);
    g.add(beacon);
    root.add(g);
  }

  // ==================== 5. SLOPED SANDY BEACH RING (620 -> 742 on all 4 sides) ====================
  const beachTex = tt(createBeachSandTexture());
  const beachMat = tm(
    new THREE.MeshStandardMaterial({
      color: 0xe6d2ab,
      map: beachTex,
      roughness: 0.94,
      metalness: 0.02,
    })
  );

  // Build 4 seamless sloped mitered trapezoid beach quads dropping from y=0.0 at B to y=-1.65 at BEACH_OUT
  const buildRingQuad = (inR: number, outR: number, inY: number, outY: number, mat: THREE.Material, uvScale = 22) => {
    const positions: number[] = [];
    const uvs: number[] = [];
    const indices: number[] = [];
    const addQuad = (
      x0: number, z0: number, u0: number, v0: number,
      x1: number, z1: number, u1: number, v1: number,
      x2: number, z2: number, u2: number, v2: number,
      x3: number, z3: number, u3: number, v3: number
    ) => {
      const base = positions.length / 3;
      positions.push(
        x0, inY, z0,
        x1, inY, z1,
        x2, outY, z2,
        x3, outY, z3
      );
      uvs.push(u0, v0, u1, v1, u2, v2, u3, v3);
      indices.push(base, base + 2, base + 1, base + 1, base + 2, base + 3);
    };
    // North (-Z), South (+Z), West (-X), East (+X)
    addQuad(-inR, -inR, 0, 0, inR, -inR, uvScale, 0, -outR, -outR, 0, 1, outR, -outR, uvScale, 1);
    addQuad(inR, inR, 0, 0, -inR, inR, uvScale, 0, outR, outR, 0, 1, -outR, outR, uvScale, 1);
    addQuad(-inR, inR, 0, 0, -inR, -inR, uvScale, 0, -outR, outR, 0, 1, -outR, -outR, uvScale, 1);
    addQuad(inR, -inR, 0, 0, inR, inR, uvScale, 0, outR, -outR, 0, 1, outR, outR, uvScale, 1);

    const geo = tg(new THREE.BufferGeometry());
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    const m = new THREE.Mesh(geo, mat);
    m.receiveShadow = true;
    return m;
  };
  root.add(buildRingQuad(B - 1, BEACH_OUT, -0.02, -1.75, beachMat, 22));

  // ==================== 6. INSTANCED COASTAL PALM TREES & BASALT ROCKS ====================
  const rng = seededRand(4242);
  const palmCount = 112;
  const trunkMat = tm(new THREE.MeshStandardMaterial({ color: 0x6e543a, roughness: 0.92 }));
  const frondMat = tm(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.82 }));
  const trunkGeo = tg(new THREE.CylinderGeometry(0.2, 0.42, 9.2, 7));
  const frondGeo = tg(new THREE.ConeGeometry(1.15, 5.2, 4));
  const palmTrunks = new THREE.InstancedMesh(trunkGeo, trunkMat, palmCount);
  const palmFronds = new THREE.InstancedMesh(frondGeo, frondMat, palmCount * 5);
  const frondPalette = [new THREE.Color('#3b6e30'), new THREE.Color('#4d8038'), new THREE.Color('#2f5d29')];

  let pIdx = 0;
  let fIdx = 0;
  for (let i = 0; i < palmCount; i++) {
    const side = i % 4;
    const along = (rng() - 0.5) * (B * 2 + 100);
    const out = B + 16 + rng() * 52;
    const px = side === 2 ? -out : side === 3 ? out : along;
    const pz = side === 0 ? -out : side === 1 ? out : along;
    const t = Math.max(0, (out - B) / (BEACH_OUT - B));
    const groundY = -0.02 - t * 1.73;
    const sc = 0.8 + rng() * 0.45;
    const tiltX = (rng() - 0.5) * 0.24;
    const tiltZ = (rng() - 0.5) * 0.24;

    dummy.position.set(px, groundY + 4.3 * sc, pz);
    dummy.rotation.set(tiltX, rng() * Math.PI * 2, tiltZ);
    dummy.scale.setScalar(sc);
    dummy.updateMatrix();
    palmTrunks.setMatrixAt(pIdx++, dummy.matrix);

    const topX = px + Math.sin(tiltZ) * 4.2 * sc;
    const topZ = pz - Math.sin(tiltX) * 4.2 * sc;
    const topY = groundY + 8.6 * sc;
    for (let k = 0; k < 5; k++) {
      const ang = (k / 5) * Math.PI * 2 + rng() * 0.35;
      dummy.position.set(topX + Math.cos(ang) * 1.8 * sc, topY - 0.3 * sc, topZ + Math.sin(ang) * 1.8 * sc);
      dummy.rotation.set(Math.sin(ang) * 1.05, ang, -Math.cos(ang) * 1.05);
      dummy.scale.set(sc * 0.72, sc, sc * 0.28);
      dummy.updateMatrix();
      palmFronds.setMatrixAt(fIdx, dummy.matrix);
      palmFronds.setColorAt(fIdx, frondPalette[(i + k) % frondPalette.length]);
      fIdx++;
    }
  }
  palmTrunks.count = pIdx;
  palmFronds.count = fIdx;
  palmTrunks.instanceMatrix.needsUpdate = true;
  palmFronds.instanceMatrix.needsUpdate = true;
  if (palmFronds.instanceColor) palmFronds.instanceColor.needsUpdate = true;
  palmTrunks.computeBoundingSphere();
  palmFronds.computeBoundingSphere();
  root.add(palmTrunks, palmFronds);

  // Instanced shoreline basalt rocks
  const rockCount = 140;
  const rockGeo = tg(new THREE.DodecahedronGeometry(1.6, 0));
  const rockMat = tm(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9, metalness: 0.06 }));
  const rocks = new THREE.InstancedMesh(rockGeo, rockMat, rockCount);
  const rockPalette = [new THREE.Color('#5a564f'), new THREE.Color('#4a4844'), new THREE.Color('#6b6356')];
  for (let i = 0; i < rockCount; i++) {
    const side = i % 4;
    const along = (rng() - 0.5) * (B * 2 + 170);
    const out = B + 12 + rng() * 90;
    const rx = side === 2 ? -out : side === 3 ? out : along;
    const rz = side === 0 ? -out : side === 1 ? out : along;
    const t = Math.max(0, (out - B) / (BEACH_OUT - B));
    const groundY = -0.02 - t * 1.73;
    const sx = 0.7 + rng() * 1.8;
    const sy = 0.45 + rng() * 0.95;
    const sz = 0.7 + rng() * 1.6;
    dummy.position.set(rx, groundY + sy * 0.35, rz);
    dummy.rotation.set(rng() * 0.4, rng() * Math.PI * 2, rng() * 0.4);
    dummy.scale.set(sx, sy, sz);
    dummy.updateMatrix();
    rocks.setMatrixAt(i, dummy.matrix);
    rocks.setColorAt(i, rockPalette[i % rockPalette.length]);
  }
  rocks.instanceMatrix.needsUpdate = true;
  if (rocks.instanceColor) rocks.instanceColor.needsUpdate = true;
  rocks.computeBoundingSphere();
  root.add(rocks);

  // ==================== 7. ANIMATED SEA WATER TO THE HORIZON + SHORELINE FOAM ====================
  const seaUniforms = {
    uTime: { value: 0 },
    uFogColor: { value: new THREE.Color('#88afc9') },
    uFogDensity: { value: 0.00145 },
    uSunDir: { value: new THREE.Vector3(0.4, 0.5, 0.3).normalize() },
    uNightFactor: { value: 0 },
    uShoreStart: { value: B + 74 }, // where sea meets sloped sandy beach (y ≈ -1.05)
  };
  const seaMat = tm(
    new THREE.ShaderMaterial({
      uniforms: seaUniforms,
      transparent: true,
      depthWrite: true,
      side: THREE.DoubleSide,
      vertexShader: `
        varying vec3 vWorldPos;
        uniform float uTime;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          // Subtle living ocean swell further offshore
          float distShore = max(abs(wp.x), abs(wp.z)) - 690.0;
          float amp = clamp(distShore / 80.0, 0.0, 1.0) * 0.32;
          wp.y += sin(wp.x * 0.045 + uTime * 1.1) * cos(wp.z * 0.038 + uTime * 0.85) * amp;
          vWorldPos = wp.xyz;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: `
        uniform float uTime;
        uniform vec3 uFogColor;
        uniform float uFogDensity;
        uniform vec3 uSunDir;
        uniform float uNightFactor;
        uniform float uShoreStart;
        varying vec3 vWorldPos;
        void main() {
          float shoreDist = max(abs(vWorldPos.x), abs(vWorldPos.z)) - uShoreStart;
          vec2 uv = vWorldPos.xz;
          float w1 = sin(uv.x * 0.14 + uTime * 1.45 + sin(uv.y * 0.09) * 1.8);
          float w2 = cos(uv.y * 0.17 - uTime * 1.2 + sin(uv.x * 0.08) * 1.6);
          float ripple = (w1 + w2) * 0.5;

          vec3 shallowCol = mix(vec3(0.18, 0.52, 0.56), vec3(0.05, 0.12, 0.18), uNightFactor * 0.88);
          vec3 deepCol = mix(vec3(0.06, 0.24, 0.42), vec3(0.02, 0.06, 0.12), uNightFactor * 0.9);
          float depthT = clamp(shoreDist / 95.0, 0.0, 1.0);
          vec3 col = mix(shallowCol, deepCol, depthT);

          // Gentle sunlit wave shimmer
          vec3 viewDir = normalize(cameraPosition - vWorldPos);
          vec3 norm = normalize(vec3(ripple * 0.09, 1.0, (w1 - w2) * 0.08));
          vec3 halfVec = normalize(normalize(uSunDir) + viewDir);
          float spec = pow(max(dot(norm, halfVec), 0.0), 42.0) * (1.0 - uNightFactor * 0.85);
          col += vec3(1.0, 0.92, 0.74) * spec * 0.55;

          // Subtle animated white foam bands lapping at shoreline
          float lap = sin(shoreDist * 0.34 - uTime * 2.1 + ripple * 1.3);
          float foamBand = smoothstep(18.0, 0.0, abs(shoreDist - 6.0)) * smoothstep(0.35, 0.85, lap);
          float edgeFoam = smoothstep(7.5, 0.0, shoreDist) * (0.55 + 0.35 * sin(uTime * 1.8 + uv.x * 0.2));
          float foam = clamp(foamBand * 0.72 + edgeFoam * 0.65, 0.0, 0.92);
          col = mix(col, mix(vec3(0.92, 0.94, 0.94), vec3(0.42, 0.48, 0.56), uNightFactor), foam);

          // Exponential fog blend cleanly into sky horizon
          float camDist = length(cameraPosition - vWorldPos);
          float fogFactor = 1.0 - exp(-pow(camDist * uFogDensity, 2.0));
          col = mix(col, uFogColor, clamp(fogFactor, 0.0, 1.0));

          float alpha = smoothstep(-4.0, 5.0, shoreDist) * 0.96;
          gl_FragColor = vec4(col, clamp(alpha, 0.0, 0.98));
        }
      `,
    })
  );

  // Build sea frame spanning from B+64 (684) cleanly out to ±2400 (horizon!)
  const seaMesh = buildRingQuad(B + 64, SEA_OUT, -0.92, -0.92, seaMat, 1);
  seaMesh.receiveShadow = false;
  root.add(seaMesh);

  const update = (
    time: number,
    nightFactor: number,
    fogColor: THREE.Color,
    fogDensity: number,
    sunDir: THREE.Vector3
  ) => {
    seaUniforms.uTime.value = time;
    seaUniforms.uFogColor.value.copy(fogColor);
    seaUniforms.uFogDensity.value = fogDensity;
    seaUniforms.uSunDir.value.copy(sunDir);
    seaUniforms.uNightFactor.value = nightFactor;

    const beaconHex = nightFactor > 0.2 ? (Math.sin(time * 2.5) > 0 ? 0xffd27a : 0xd97706) : 0x6b7280;
    for (const bm of beaconMats) bm.color.setHex(beaconHex);
  };

  const dispose = () => {
    for (const g of ownGeos) g.dispose();
    for (const m of ownMats) m.dispose();
    for (const t of ownTex) t.dispose();
  };

  return { root, update, dispose };
}
