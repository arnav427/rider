import * as THREE from 'three';
import type { ProceduralTextureSet } from '../textures';

export interface ColliderBox {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

export interface SignalGroup {
  nsRed: THREE.MeshBasicMaterial;
  nsYellow: THREE.MeshBasicMaterial;
  nsGreen: THREE.MeshBasicMaterial;
  ewRed: THREE.MeshBasicMaterial;
  ewYellow: THREE.MeshBasicMaterial;
  ewGreen: THREE.MeshBasicMaterial;
}

export interface BuiltUnderworldCity {
  root: THREE.Group;
  colliders: ColliderBox[];
  beaconGroup: THREE.Group;
  setGenericBlocksHidden: (indices: number[]) => void;
  updateAtmosphere: (nightFactor: number, wetness: number, playerX?: number, playerZ?: number) => void;
  updateSignals: (time: number) => 'ns_green' | 'ns_yellow' | 'ew_green' | 'ew_yellow';
  dispose: () => void;
}

export function buildUnderworldCity(textures: ProceduralTextureSet): BuiltUnderworldCity {
  const root = new THREE.Group();
  const colliders: ColliderBox[] = [];
  const emissiveMats: THREE.MeshStandardMaterial[] = [];
  const winGlowMats: THREE.MeshBasicMaterial[] = [];
  const roadMats: THREE.MeshStandardMaterial[] = [];
  const bulbMats: THREE.MeshBasicMaterial[] = [];
  const poolMats: THREE.MeshBasicMaterial[] = [];
  const detailGroups: Array<{ group: THREE.Group; x: number; z: number }> = [];
  const signals: SignalGroup[] = [];
  const ownGeos: THREE.BufferGeometry[] = [];
  const ownMats: THREE.Material[] = [];
  const ownTex: THREE.Texture[] = [];

  const tg = <T extends THREE.BufferGeometry>(g: T): T => {
    ownGeos.push(g);
    return g;
  };
  const tm = <T extends THREE.Material>(m: T): T => {
    ownMats.push(m);
    return m;
  };
  const addCollider = (x: number, z: number, w: number, d: number) => {
    colliders.push({ minX: x - w * 0.5, maxX: x + w * 0.5, minZ: z - d * 0.5, maxZ: z + d * 0.5 });
  };
  const cloneTex = (t: THREE.CanvasTexture, rx: number, ry: number) => {
    const c = t.clone();
    c.needsUpdate = true;
    c.repeat.set(rx, ry);
    ownTex.push(c);
    return c;
  };

  // --- GROUND PLANE (textured grass ending cleanly at ±620 restricted fence!) ---
  const groundMat = tm(
    new THREE.MeshStandardMaterial({
      color: 0x5c6e46,
      map: cloneTex(textures.grass, 38, 38),
      bumpMap: cloneTex(textures.grassBump, 38, 38),
      bumpScale: 0.12,
      roughness: 0.96,
      metalness: 0.02,
    })
  );
  const ground = new THREE.Mesh(tg(new THREE.PlaneGeometry(1240, 1240)), groundMat);
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  root.add(ground);

  // Textured warm weathered city concrete slab
  const cityPad = new THREE.Mesh(
    tg(new THREE.PlaneGeometry(360, 360)),
    tm(
      new THREE.MeshStandardMaterial({
        color: 0x59554e,
        map: cloneTex(textures.concrete, 24, 24),
        normalMap: cloneTex(textures.concreteNormal, 24, 24),
        normalScale: new THREE.Vector2(0.45, 0.45),
        roughness: 0.92,
      })
    )
  );
  cityPad.rotation.x = -Math.PI / 2;
  cityPad.position.y = 0.02;
  cityPad.receiveShadow = true;
  root.add(cityPad);

  // Village farm zone (east)
  const villageGrass = new THREE.Mesh(
    tg(new THREE.PlaneGeometry(240, 260)),
    tm(
      new THREE.MeshStandardMaterial({
        color: 0x6f8d46,
        map: cloneTex(textures.grass, 18, 18),
        bumpMap: cloneTex(textures.grassBump, 18, 18),
        bumpScale: 0.08,
        roughness: 0.95,
      })
    )
  );
  villageGrass.rotation.x = -Math.PI / 2;
  villageGrass.position.set(275, 0.03, 0);
  villageGrass.receiveShadow = true;
  root.add(villageGrass);

  const addRoad = (
    x: number,
    z: number,
    w: number,
    l: number,
    rotY: number,
    tex: THREE.CanvasTexture,
    normal: THREE.CanvasTexture | null,
    roughMap: THREE.CanvasTexture | null,
    y = 0.07
  ) => {
    const repY = Math.max(1, l / 22);
    const t = cloneTex(tex, 1, repY);
    const n = normal ? cloneTex(normal, 1, repY) : undefined;
    const rm = roughMap ? cloneTex(roughMap, 1, repY) : undefined;
    const mat = tm(
      new THREE.MeshStandardMaterial({
        map: t,
        normalMap: n,
        normalScale: new THREE.Vector2(0.65, 0.65),
        roughnessMap: rm,
        roughness: 0.9,
        metalness: 0.06,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -1,
      })
    );
    roadMats.push(mat);
    const mesh = new THREE.Mesh(tg(new THREE.PlaneGeometry(w, l)), mat);
    mesh.rotation.x = -Math.PI / 2;
    mesh.rotation.z = rotY;
    mesh.position.set(x, y, z);
    mesh.receiveShadow = true;
    root.add(mesh);
  };

  // --- ROAD NETWORK (exact same layout, upgraded cracks/patches/puddles/normal maps!) ---
  addRoad(0, -40, 22, 760, 0, textures.highwayRoad, textures.highwayRoadNormal, textures.highwayRoadRoughness, 0.09);
  addRoad(-115, 0, 15, 320, 0, textures.cityRoad, textures.cityRoadNormal, textures.cityRoadRoughness, 0.08);
  addRoad(115, 0, 15, 320, 0, textures.cityRoad, textures.cityRoadNormal, textures.cityRoadRoughness, 0.08);
  addRoad(0, -115, 15, 320, Math.PI / 2, textures.cityRoad, textures.cityRoadNormal, textures.cityRoadRoughness, 0.08);
  addRoad(0, 0, 15, 320, Math.PI / 2, textures.cityRoad, textures.cityRoadNormal, textures.cityRoadRoughness, 0.09);
  addRoad(0, 115, 15, 320, Math.PI / 2, textures.cityRoad, textures.cityRoadNormal, textures.cityRoadRoughness, 0.08);
  addRoad(245, 0, 12, 230, Math.PI / 2, textures.dirtRoad, null, null, 0.09);
  addRoad(-32, 0, 7, 110, 0, textures.cityRoad, textures.cityRoadNormal, textures.cityRoadRoughness, 0.07);
  addRoad(32, 0, 7, 110, 0, textures.cityRoad, textures.cityRoadNormal, textures.cityRoadRoughness, 0.07);

  // Raised concrete sidewalks lining central NH-44 corridor
  const curbMat = tm(
    new THREE.MeshStandardMaterial({
      color: 0x9aa2ad,
      map: cloneTex(textures.concrete, 4, 24),
      roughness: 0.85,
    })
  );
  const swGeo = tg(new THREE.BoxGeometry(3.2, 0.16, 88));
  for (const sx of [-13.2, 13.2]) {
    for (const sz of [-58, 58]) {
      const sw = new THREE.Mesh(swGeo, curbMat);
      sw.position.set(sx, 0.08, sz);
      sw.receiveShadow = true;
      root.add(sw);
    }
  }

  // NH-44 raised median divider (instanced alternating dark & weathered ochre-yellow blocks)
  const divDark = tm(new THREE.MeshStandardMaterial({ color: 0x363638, roughness: 0.84 }));
  const divYellow = tm(new THREE.MeshStandardMaterial({ color: 0xc99c38, roughness: 0.62 }));
  const divGeo = tg(new THREE.BoxGeometry(0.65, 0.48, 8.2));
  const divPositionsDark: number[] = [];
  const divPositionsYellow: number[] = [];
  for (let z = -310; z <= 170; z += 10) {
    if (Math.abs(z) < 16 || Math.abs(z + 115) < 16 || Math.abs(z - 115) < 16 || Math.abs(z + 260) < 16) continue;
    if ((Math.abs(z) / 10) % 2 === 0) divPositionsDark.push(z);
    else divPositionsYellow.push(z);
  }
  const medDummy = new THREE.Object3D();
  const buildMedInst = (zs: number[], mat: THREE.Material) => {
    const inst = new THREE.InstancedMesh(divGeo, mat, zs.length);
    zs.forEach((z, idx) => {
      medDummy.position.set(0, 0.24, z);
      medDummy.updateMatrix();
      inst.setMatrixAt(idx, medDummy.matrix);
    });
    inst.castShadow = true;
    inst.computeBoundingSphere();
    root.add(inst);
  };
  buildMedInst(divPositionsDark, divDark);
  buildMedInst(divPositionsYellow, divYellow);

  // Parking Plaza (x=-148, z=0)
  const parking = new THREE.Mesh(
    tg(new THREE.PlaneGeometry(42, 70)),
    tm(
      new THREE.MeshStandardMaterial({
        color: 0x2b323d,
        map: cloneTex(textures.concrete, 4, 6),
        bumpMap: cloneTex(textures.concreteBump, 4, 6),
        bumpScale: 0.04,
        roughness: 0.88,
      })
    )
  );
  parking.rotation.x = -Math.PI / 2;
  parking.position.set(-148, 0.06, 0);
  parking.receiveShadow = true;
  root.add(parking);

  // --- SHARED BUILDING TRIM, WINDOW, GRILL & CONTACT SHADOW MATERIALS ---
  const trimMat = tm(new THREE.MeshStandardMaterial({ color: 0x3b352f, roughness: 0.65, metalness: 0.22 }));
  const grillMat = tm(new THREE.MeshStandardMaterial({ color: 0x262422, roughness: 0.5, metalness: 0.68 }));
  const frameMat = tm(new THREE.MeshStandardMaterial({ color: 0x2a2623, roughness: 0.62, metalness: 0.28 }));
  const glassFacadeMat = tm(
    new THREE.MeshPhysicalMaterial({ color: 0x5c7f94, roughness: 0.12, metalness: 0.55, clearcoat: 1.0, reflectivity: 0.9 })
  );
  const aoShadowMat = tm(
    new THREE.MeshBasicMaterial({
      map: textures.contactShadow,
      transparent: true,
      opacity: 0.45,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
    })
  );
  const winGlowOff = tm(new THREE.MeshBasicMaterial({ color: 0x1e2b36 }));

  const addWindowRow = (
    x: number,
    z: number,
    w: number,
    h: number,
    d: number,
    face: 'south' | 'north' | 'east' | 'west',
    rows: number,
    cols: number
  ) => {
    const isNS = face === 'south' || face === 'north';
    const span = isNS ? w : d;
    const sign = face === 'south' || face === 'east' ? 1 : -1;
    const winW = Math.min(2.6, (span * 0.72) / cols);
    const winH = 2.1;

    for (let r = 0; r < rows; r++) {
      const wy = 5.4 + r * 3.6;
      if (wy + winH * 0.5 > h - 1.2) continue;
      for (let c = 0; c < cols; c++) {
        const offset = (c - (cols - 1) * 0.5) * (span * 0.78 / Math.max(1, cols));
        const g = new THREE.Group();
        if (isNS) {
          g.position.set(x + offset, wy, z + sign * (d * 0.5 + 0.04));
          if (sign < 0) g.rotation.y = Math.PI;
        } else {
          g.position.set(x + sign * (w * 0.5 + 0.04), wy, z + offset);
          g.rotation.y = sign > 0 ? Math.PI / 2 : -Math.PI / 2;
        }

        // Recessed frame + protruding sill + chajja rain hood
        const frame = new THREE.Mesh(tg(new THREE.BoxGeometry(winW + 0.34, winH + 0.34, 0.22)), frameMat);
        g.add(frame);
        const isLit = ((r * 7 + c * 13 + Math.round(x)) % 5) < 2;
        const paneMat = isLit ? tm(new THREE.MeshBasicMaterial({ color: 0xffd185 })) : glassFacadeMat;
        if (isLit) winGlowMats.push(paneMat as THREE.MeshBasicMaterial);
        const pane = new THREE.Mesh(tg(new THREE.BoxGeometry(winW, winH, 0.08)), paneMat);
        pane.position.z = -0.02;
        g.add(pane);
        const sill = new THREE.Mesh(tg(new THREE.BoxGeometry(winW + 0.44, 0.14, 0.34)), trimMat);
        sill.position.set(0, -winH * 0.5 - 0.14, 0.12);
        g.add(sill);
        const hood = new THREE.Mesh(tg(new THREE.BoxGeometry(winW + 0.5, 0.14, 0.44)), trimMat);
        hood.position.set(0, winH * 0.5 + 0.14, 0.16);
        g.add(hood);
        // Indian iron security grill bars
        const barV = new THREE.Mesh(tg(new THREE.BoxGeometry(0.06, winH, 0.06)), grillMat);
        barV.position.z = 0.06;
        g.add(barV);
        for (const gy of [-0.42, 0.42]) {
          const barH = new THREE.Mesh(tg(new THREE.BoxGeometry(winW, 0.06, 0.06)), grillMat);
          barH.position.set(0, gy, 0.06);
          g.add(barH);
        }
        root.add(g);
        detailGroups.push({ group: g, x: g.position.x, z: g.position.z });
      }
    }
  };

  const addContactShadow = (x: number, z: number, w: number, d: number) => {
    const sh = new THREE.Mesh(tg(new THREE.PlaneGeometry(w + 5.5, d + 5.5)), aoShadowMat);
    sh.rotation.x = -Math.PI / 2;
    sh.position.set(x, 0.045, z);
    root.add(sh);
  };

  const addBuildingWithSign = (
    x: number,
    z: number,
    w: number,
    h: number,
    d: number,
    colorHex: number,
    title: string,
    sub: string,
    signBg: string,
    signAccent: string,
    signFace: 'south' | 'north' | 'east' | 'west' = 'south',
    useBrick = false
  ) => {
    const mat = tm(
      new THREE.MeshStandardMaterial({
        color: colorHex,
        map: cloneTex(useBrick ? textures.brick : textures.stucco, 3, 2),
        normalMap: cloneTex(useBrick ? textures.brickNormal : textures.stuccoNormal, 3, 2),
        normalScale: new THREE.Vector2(0.75, 0.75),
        roughness: useBrick ? 0.88 : 0.76,
        metalness: 0.08,
      })
    );
    const mesh = new THREE.Mesh(tg(new THREE.BoxGeometry(w, h, d)), mat);
    mesh.position.set(x, h * 0.5, z);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    root.add(mesh);
    addContactShadow(x, z, w, d);
    addCollider(x, z, w + 0.6, d + 0.6);

    // Add real 3D recessed framed windows with iron grills on front + side facades
    const rows = Math.max(1, Math.floor((h - 5) / 3.6));
    addWindowRow(x, z, w, h, d, signFace, rows, Math.max(2, Math.floor((signFace === 'south' || signFace === 'north' ? w : d) / 6.5)));
    const sideFace = signFace === 'south' || signFace === 'north' ? 'east' : 'south';
    addWindowRow(x, z, w, h, d, sideFace, rows, Math.max(2, Math.floor((sideFace === 'south' ? w : d) / 7)));

    // Rooftop cornice parapet + mechanical AC unit
    const cornice = new THREE.Mesh(tg(new THREE.BoxGeometry(w + 0.8, 0.65, d + 0.8)), trimMat);
    cornice.position.set(x, h + 0.25, z);
    root.add(cornice);
    const ac = new THREE.Mesh(tg(new THREE.BoxGeometry(3.2, 1.4, 2.4)), trimMat);
    ac.position.set(x + w * 0.2, h + 1.1, z - d * 0.2);
    root.add(ac);

    // Ground floor awning/canopy + storefront reflective glass
    const tex = textures.createSignTexture(title, sub, signBg, '#f4efe6', signAccent);
    const sign = new THREE.Mesh(tg(new THREE.PlaneGeometry(Math.min(w, d) * 0.88, 3.2)), tm(new THREE.MeshBasicMaterial({ map: tex })));
    const canopyMat = tm(new THREE.MeshStandardMaterial({ color: signAccent, roughness: 0.56, metalness: 0.16 }));
    if (signFace === 'south') {
      sign.position.set(x, Math.min(h - 2, 7.6), z + d * 0.5 + 0.2);
      const awning = new THREE.Mesh(tg(new THREE.BoxGeometry(w * 0.86, 0.35, 2.2)), canopyMat);
      awning.position.set(x, 4.1, z + d * 0.5 + 1.0);
      root.add(awning);
      const gl = new THREE.Mesh(tg(new THREE.BoxGeometry(w * 0.72, 3.2, 0.14)), glassFacadeMat);
      gl.position.set(x, 2.0, z + d * 0.5 + 0.08);
      root.add(gl);
    } else if (signFace === 'north') {
      sign.position.set(x, Math.min(h - 2, 7.6), z - d * 0.5 - 0.2);
      sign.rotation.y = Math.PI;
    } else if (signFace === 'east') {
      sign.position.set(x + w * 0.5 + 0.2, Math.min(h - 2, 7.6), z);
      sign.rotation.y = Math.PI / 2;
      const awning = new THREE.Mesh(tg(new THREE.BoxGeometry(2.2, 0.35, d * 0.82)), canopyMat);
      awning.position.set(x + w * 0.5 + 1.0, 4.1, z);
      root.add(awning);
    } else {
      sign.position.set(x - w * 0.5 - 0.2, Math.min(h - 2, 7.6), z);
      sign.rotation.y = -Math.PI / 2;
      const awning = new THREE.Mesh(tg(new THREE.BoxGeometry(2.2, 0.35, d * 0.82)), canopyMat);
      awning.position.set(x - w * 0.5 - 1.0, 4.1, z);
      root.add(awning);
    }
    root.add(sign);
  };
  void winGlowOff;

  // --- KEY LANDMARK BUILDINGS (warm, slightly faded Indian colours!) ---
  addBuildingWithSign(-72, -64, 24, 11, 20, 0xcab89b, 'POLICE STATION', 'THANA · CENTRAL PRECINCT', '#233240', '#c48d44', 'south', false);
  addBuildingWithSign(74, 68, 28, 16, 22, 0xe0d8c9, 'CITY HOSPITAL', 'EMERGENCY · 24/7 CARE [F]', '#7c2d26', '#d67c6a', 'west', false);
  addBuildingWithSign(68, -48, 30, 14, 24, 0xc49c78, 'SAFFRON MALL', 'OUTFITS · SHOPS · FOOD [F]', '#5c2d3e', '#d68973', 'south', false);
  addBuildingWithSign(-44, 36, 20, 8.5, 16, 0x8f8779, 'CUSTOM GARAGE', 'VEHICLES · PAINT · REPAIR [F]', '#24292e', '#6f9eb5', 'south', true);
  addBuildingWithSign(-72, 66, 18, 9, 16, 0xb8a382, 'SAFE HOUSE', 'RESIDENTIAL COLONY · STASH', '#2c4a35', '#8fa876', 'east', true);
  addBuildingWithSign(-46, -145, 22, 13, 18, 0xb59b78, 'GOLD RESERVE', 'FICTIONAL VAULT · HEIST [F]', '#423018', '#cfa042', 'south', false);
  addBuildingWithSign(42, -245, 18, 6.5, 14, 0xb36446, 'SHER-E-PUNJAB DHABA', 'HIGHWAY FOOD · REST STOP', '#6b2820', '#d6a44e', 'west', true);
  addBuildingWithSign(168, 128, 18, 7, 16, 0x8c5646, 'RED COBRA YARD', 'RIVAL GANG TERRITORY', '#421a1a', '#b85c54', 'west', true);

  // Hospital red cross on roof facade
  const crossMat = tm(new THREE.MeshBasicMaterial({ color: 0xef4444 }));
  const cx1 = new THREE.Mesh(tg(new THREE.BoxGeometry(0.4, 4.4, 1.3)), crossMat);
  cx1.position.set(59.8, 12.2, 68);
  root.add(cx1);
  const cx2 = new THREE.Mesh(tg(new THREE.BoxGeometry(0.4, 1.3, 4.4)), crossMat);
  cx2.position.set(59.8, 12.2, 68);
  root.add(cx2);

  // Petrol Station canopy + fuel dispensers
  {
    const g = new THREE.Group();
    g.position.set(42, 0, 38);
    const roof = new THREE.Mesh(tg(new THREE.BoxGeometry(16, 1.15, 12)), tm(new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.38, metalness: 0.2 })));
    roof.position.y = 5.4;
    roof.castShadow = true;
    g.add(roof);
    const colMat = tm(new THREE.MeshStandardMaterial({ color: 0xd1d5db, roughness: 0.4, metalness: 0.45 }));
    for (const px of [-6, 6]) {
      for (const pz of [-4, 4]) {
        const col = new THREE.Mesh(tg(new THREE.CylinderGeometry(0.32, 0.32, 5.4, 10)), colMat);
        col.position.set(px, 2.7, pz);
        g.add(col);
      }
    }
    const pumpMat = tm(new THREE.MeshStandardMaterial({ color: 0x1e3a8a, roughness: 0.4 }));
    for (const px of [-3, 3]) {
      const pump = new THREE.Mesh(tg(new THREE.BoxGeometry(1.1, 1.8, 0.7)), pumpMat);
      pump.position.set(px, 0.9, 0);
      g.add(pump);
    }
    const signTex = textures.createSignTexture('BHARAT FUEL', 'PETROL & REPAIR [F]', '#0f172a', '#ffffff', '#f59e0b');
    const sign = new THREE.Mesh(tg(new THREE.PlaneGeometry(10, 2.6)), tm(new THREE.MeshBasicMaterial({ map: signTex })));
    sign.position.set(0, 6.5, 6.1);
    g.add(sign);
    root.add(g);
    addCollider(42, 38, 1.6, 1.6);
  }

  // --- STEPPED MULTI-TIER SKYSCRAPERS (All 6 Weathered PBR Facade Styles + Normal Maps) ---
  const bMats = textures.buildingAlbedo.map((albedo, i) => {
    const m = tm(
      new THREE.MeshStandardMaterial({
        map: albedo,
        emissive: new THREE.Color('#ffda96'),
        emissiveMap: textures.buildingEmissive[i],
        emissiveIntensity: 0.05,
        normalMap: textures.buildingNormal[i],
        normalScale: new THREE.Vector2(0.85, 0.85),
        roughness: i === 0 ? 0.22 : i === 2 ? 0.86 : 0.72,
        metalness: i === 0 ? 0.62 : i === 5 ? 0.28 : 0.1,
      })
    );
    emissiveMats.push(m);
    return m;
  });

  const blocks: Array<[number, number, number, number, number]> = [
    [-75, -148, 24, 34, 20], [52, -148, 26, 44, 22], [85, -148, 22, 28, 20],
    [-162, -64, 26, 28, 24], [-162, 68, 24, 22, 22], [-152, -148, 24, 36, 22],
    [152, -64, 24, 26, 22], [152, -148, 22, 30, 20],
    [-68, 152, 26, 24, 22], [68, 152, 24, 32, 22], [18, 155, 22, 18, 18],
    [76, -86, 20, 22, 16], [-72, -96, 18, 16, 14],
  ];
  const tankMat = tm(new THREE.MeshStandardMaterial({ color: 0x2c3036, roughness: 0.58, metalness: 0.32 }));
  const genericBlockGroups: THREE.Group[] = [];
  blocks.forEach(([x, z, w, h, d], idx) => {
    const bg = new THREE.Group();
    bg.name = `GenericCityBlock_${idx}`;
    const mat = bMats[idx % bMats.length];
    const b = new THREE.Mesh(tg(new THREE.BoxGeometry(w, h, d)), mat);
    b.position.set(x, h * 0.5, z);
    b.castShadow = true;
    b.receiveShadow = true;
    bg.add(b);
    const sh = new THREE.Mesh(tg(new THREE.PlaneGeometry(w + 5.5, d + 5.5)), aoShadowMat);
    sh.rotation.x = -Math.PI / 2;
    sh.position.set(x, 0.045, z);
    bg.add(sh);
    // Stepped upper crown tier for realistic skyline silhouette
    if (h >= 24) {
      const topH = h * 0.22;
      const crown = new THREE.Mesh(tg(new THREE.BoxGeometry(w * 0.72, topH, d * 0.72)), mat);
      crown.position.set(x, h + topH * 0.5, z);
      crown.castShadow = true;
      bg.add(crown);
      const rim = new THREE.Mesh(tg(new THREE.BoxGeometry(w * 0.76, 0.55, d * 0.76)), trimMat);
      rim.position.set(x, h + topH + 0.2, z);
      bg.add(rim);
    } else {
      const rim = new THREE.Mesh(tg(new THREE.BoxGeometry(w + 0.5, 0.65, d + 0.5)), trimMat);
      rim.position.set(x, h + 0.25, z);
      bg.add(rim);
    }
    // Rooftop water tank (classic Indian skyline detail!)
    const wt = new THREE.Mesh(tg(new THREE.CylinderGeometry(1.1, 1.1, 2.2, 10)), tankMat);
    wt.position.set(x + w * 0.22, (h >= 24 ? h * 1.22 : h) + 1.3, z - d * 0.18);
    bg.add(wt);
    root.add(bg);
    genericBlockGroups.push(bg);
    addCollider(x, z, w + 0.6, d + 0.6);
  });

  const setGenericBlocksHidden = (indices: number[]) => {
    for (const i of indices) {
      if (genericBlockGroups[i]) {
        genericBlockGroups[i].visible = false;
      }
    }
  };

  // --- VILLAGE HOUSES & FARMS ---
  const villageColors = [0xeee0c7, 0xf2c6a0, 0xd4e6f1, 0xd98880];
  const thatchMat = tm(new THREE.MeshStandardMaterial({ color: 0x9a3412, bumpMap: cloneTex(textures.woodBump, 2, 2), bumpScale: 0.08, roughness: 0.92 }));
  for (let i = 0; i < 8; i++) {
    const hx = 215 + (i % 4) * 32;
    const hz = i < 4 ? -36 : 38;
    const house = new THREE.Mesh(
      tg(new THREE.BoxGeometry(10, 4.6, 9)),
      tm(
        new THREE.MeshStandardMaterial({
          color: villageColors[i % villageColors.length],
          map: cloneTex(textures.stucco, 2, 1),
          roughness: 0.88,
        })
      )
    );
    house.position.set(hx, 2.3, hz);
    house.castShadow = true;
    root.add(house);
    const roof = new THREE.Mesh(tg(new THREE.ConeGeometry(7.8, 2.8, 4)), thatchMat);
    roof.position.set(hx, 6, hz);
    roof.rotation.y = Math.PI / 4;
    roof.castShadow = true;
    root.add(roof);
    addCollider(hx, hz, 10.6, 9.6);
  }
  // Mustard & paddy crop plots
  for (let i = 0; i < 4; i++) {
    const plot = new THREE.Mesh(
      tg(new THREE.PlaneGeometry(36, 40)),
      tm(
        new THREE.MeshStandardMaterial({
          color: i % 2 === 0 ? 0xeab308 : 0x65a30d,
          map: cloneTex(textures.soil, 6, 6),
          roughness: 0.96,
        })
      )
    );
    plot.rotation.x = -Math.PI / 2;
    plot.position.set(220 + i * 42, 0.05, 86);
    root.add(plot);
  }

  // --- JUMP RAMPS ---
  const rampMat = tm(new THREE.MeshStandardMaterial({ map: textures.rampStripes, roughness: 0.55 }));
  for (const [rx, rz, rot] of [[12, -165, 0], [-115, 70, Math.PI], [180, 0, Math.PI / 2]]) {
    const deck = new THREE.Mesh(tg(new THREE.BoxGeometry(6.5, 0.4, 14)), rampMat);
    deck.position.set(rx, 1.5, rz);
    deck.rotation.order = 'YXZ';
    deck.rotation.y = rot;
    deck.rotation.x = 0.22;
    root.add(deck);
  }

  // --- WORKING TRAFFIC SIGNALS ---
  const poleMat = tm(new THREE.MeshStandardMaterial({ color: 0x1f2937, metalness: 0.72, roughness: 0.36 }));
  for (const [sx, sz] of [[0, 0], [0, -115], [0, 115]]) {
    const nsRed = tm(new THREE.MeshBasicMaterial({ color: 0xef4444 }));
    const nsYellow = tm(new THREE.MeshBasicMaterial({ color: 0x332200 }));
    const nsGreen = tm(new THREE.MeshBasicMaterial({ color: 0x052e16 }));
    const ewRed = tm(new THREE.MeshBasicMaterial({ color: 0x330000 }));
    const ewYellow = tm(new THREE.MeshBasicMaterial({ color: 0x332200 }));
    const ewGreen = tm(new THREE.MeshBasicMaterial({ color: 0x22c55e }));

    const pole = new THREE.Mesh(tg(new THREE.CylinderGeometry(0.18, 0.24, 6.2, 8)), poleMat);
    pole.position.set(sx + 12.5, 3.1, sz + 9.5);
    root.add(pole);
    const box = new THREE.Mesh(tg(new THREE.BoxGeometry(0.68, 1.75, 0.68)), poleMat);
    box.position.set(sx + 12.5, 5.7, sz + 9.5);
    root.add(box);
    const mkL = (m: THREE.MeshBasicMaterial, lx: number, ly: number, lz: number) => {
      const s = new THREE.Mesh(tg(new THREE.SphereGeometry(0.18, 8, 6)), m);
      s.position.set(sx + 12.5 + lx, 5.7 + ly, sz + 9.5 + lz);
      root.add(s);
    };
    mkL(nsRed, 0, 0.48, 0.36);
    mkL(nsYellow, 0, 0, 0.36);
    mkL(nsGreen, 0, -0.48, 0.36);
    mkL(ewRed, -0.36, 0.48, 0);
    mkL(ewYellow, -0.36, 0, 0);
    mkL(ewGreen, -0.36, -0.48, 0);
    signals.push({ nsRed, nsYellow, nsGreen, ewRed, ewYellow, ewGreen });
  }

  // --- STREET LAMPS WITH OVERHANG ARMS & INSTANCED WARM SODIUM GLOW POOLS ---
  const poolMat = tm(
    new THREE.MeshBasicMaterial({
      color: 0xffd07a,
      map: textures.contactShadow,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -3,
    })
  );
  poolMats.push(poolMat);
  const lampZs: number[] = [];
  for (let z = -300; z <= 180; z += 55) lampZs.push(z);
  const poolInst = new THREE.InstancedMesh(tg(new THREE.PlaneGeometry(16, 16)), poolMat, lampZs.length * 2);
  let pCount = 0;
  for (const z of lampZs) {
    for (const sx of [-13.5, 13.5]) {
      const p = new THREE.Mesh(tg(new THREE.CylinderGeometry(0.1, 0.16, 7.2, 8)), poleMat);
      p.position.set(sx, 3.6, z);
      root.add(p);
      const arm = new THREE.Mesh(tg(new THREE.BoxGeometry(1.7, 0.12, 0.14)), poleMat);
      arm.position.set(sx + (sx < 0 ? 0.85 : -0.85), 7.15, z);
      root.add(arm);
      const bm = tm(new THREE.MeshBasicMaterial({ color: 0xffdf9e }));
      bulbMats.push(bm);
      const bulb = new THREE.Mesh(tg(new THREE.BoxGeometry(0.65, 0.14, 0.32)), bm);
      bulb.position.set(sx + (sx < 0 ? 1.5 : -1.5), 7.05, z);
      root.add(bulb);

      medDummy.position.set(sx + (sx < 0 ? 1.5 : -1.5), 0.12, z);
      medDummy.rotation.set(-Math.PI / 2, 0, 0);
      medDummy.scale.set(1, 1, 1);
      medDummy.updateMatrix();
      poolInst.setMatrixAt(pCount++, medDummy.matrix);
    }
  }
  poolInst.instanceMatrix.needsUpdate = true;
  poolInst.computeBoundingSphere();
  root.add(poolInst);

  // --- MULTI-CLUSTER INSTANCED TREES ---
  const treeCount = 120;
  const trunkInst = new THREE.InstancedMesh(
    tg(new THREE.CylinderGeometry(0.24, 0.42, 4.6, 8)),
    tm(new THREE.MeshStandardMaterial({ color: 0x5c4033, roughness: 0.92 })),
    treeCount
  );
  const crownGeo = tg(new THREE.DodecahedronGeometry(2.35, 1));
  const crownInstA = new THREE.InstancedMesh(
    crownGeo,
    tm(new THREE.MeshStandardMaterial({ color: 0x2a6630, roughness: 0.88 })),
    treeCount
  );
  const crownInstB = new THREE.InstancedMesh(
    crownGeo,
    tm(new THREE.MeshStandardMaterial({ color: 0x3b843f, roughness: 0.84 })),
    treeCount
  );
  const dummy = new THREE.Object3D();
  let tIdx = 0;
  for (let i = 0; i < 260 && tIdx < treeCount; i++) {
    const a = (i / 260) * Math.PI * 2;
    const rad = i < 150 ? 195 + (i % 5) * 44 : 45 + (i % 7) * 28;
    const x = Math.cos(a) * rad + (i % 2 === 0 ? 12 : -12);
    const z = Math.sin(a) * rad;
    if (Math.abs(x) < 22 && z > -420 && z < 260) continue;
    if (Math.abs(x) < 185 && Math.abs(z) < 175) continue;
    if (x > 165 && x < 340 && Math.abs(z) < 55) continue;
    // Keep away from Mansion estate, Military base, Airport & Industrial pads
    if (x > -312 && x < -208 && z > 88 && z < 192) continue;
    if (x > -450 && x < -230 && z > -370 && z < -150) continue;
    if (x > 50 && x < 490 && z > 230 && z < 470) continue;
    if (x > 180 && x < 450 && z > -390 && z < -150) continue;

    const sc = 0.85 + (i % 3) * 0.22;
    dummy.position.set(x, 2.2 * sc, z);
    dummy.scale.setScalar(sc);
    dummy.rotation.set(0, (i * 1.1) % Math.PI, 0);
    dummy.updateMatrix();
    trunkInst.setMatrixAt(tIdx, dummy.matrix);

    dummy.position.set(x, 5.0 * sc, z);
    dummy.scale.set(sc * 1.08, sc * 0.92, sc);
    dummy.updateMatrix();
    crownInstA.setMatrixAt(tIdx, dummy.matrix);

    dummy.position.set(x + 1.1 * sc, 5.8 * sc, z + 0.6 * sc);
    dummy.scale.setScalar(sc * 0.72);
    dummy.updateMatrix();
    crownInstB.setMatrixAt(tIdx, dummy.matrix);
    tIdx++;
  }
  trunkInst.count = tIdx;
  crownInstA.count = tIdx;
  crownInstB.count = tIdx;
  trunkInst.instanceMatrix.needsUpdate = true;
  crownInstA.instanceMatrix.needsUpdate = true;
  crownInstB.instanceMatrix.needsUpdate = true;
  trunkInst.computeBoundingSphere();
  crownInstA.computeBoundingSphere();
  crownInstB.computeBoundingSphere();
  root.add(trunkInst, crownInstA, crownInstB);

  const beaconGroup = new THREE.Group();
  root.add(beaconGroup);

  const updateAtmosphere = (nightFactor: number, wetness: number, playerX?: number, playerZ?: number) => {
    const nf = Math.max(0, Math.min(1, nightFactor));
    for (const m of emissiveMats) m.emissiveIntensity = 0.05 + nf * 1.32;
    for (const wm of winGlowMats) wm.color.setHex(nf > 0.22 ? 0xffd185 : 0x5c7f94);
    for (const b of bulbMats) b.color.setHex(nf > 0.2 ? 0xffd982 : 0x6f6c66);
    for (const pm of poolMats) pm.opacity = nf * 0.38;
    for (const rm of roadMats) {
      // Wet rain lowers base roughness so puddle masks catch bright glossy sky & lamp reflections!
      rm.roughness = Math.max(0.28, 0.9 - wetness * 0.56);
      rm.metalness = 0.06 + wetness * 0.34;
    }
    if (playerX !== undefined && playerZ !== undefined) {
      const maxDistSq = 240 * 240;
      for (let i = 0; i < detailGroups.length; i++) {
        const dg = detailGroups[i];
        const dx = dg.x - playerX;
        const dz = dg.z - playerZ;
        dg.group.visible = dx * dx + dz * dz <= maxDistSq;
      }
    }
  };

  const updateSignals = (time: number): 'ns_green' | 'ns_yellow' | 'ew_green' | 'ew_yellow' => {
    const c = time % 18;
    const state = c < 7 ? 'ns_green' : c < 9 ? 'ns_yellow' : c < 16 ? 'ew_green' : 'ew_yellow';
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

  const dispose = () => {
    for (const g of ownGeos) g.dispose();
    for (const m of ownMats) m.dispose();
    for (const t of ownTex) t.dispose();
  };

  return { root, colliders, beaconGroup, setGenericBlocksHidden, updateAtmosphere, updateSignals, dispose };
}
