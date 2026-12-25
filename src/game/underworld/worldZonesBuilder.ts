import * as THREE from 'three';
import type { ProceduralTextureSet } from '../textures';
import type { ColliderBox } from './cityBuilder';

export interface WorldZonesResult {
  root: THREE.Group;
  colliders: ColliderBox[];
  update: (time: number, nightFactor: number) => void;
  dispose: () => void;
}

export function buildExpandedWorldZones(textures: ProceduralTextureSet): WorldZonesResult {
  const root = new THREE.Group();
  const colliders: ColliderBox[] = [];
  const edgeLights: THREE.MeshBasicMaterial[] = [];
  const ownGeos: THREE.BufferGeometry[] = [];
  const ownMats: THREE.Material[] = [];
  let armyRadar: THREE.Object3D | null = null;
  let airportRadar: THREE.Object3D | null = null;

  const tg = <T extends THREE.BufferGeometry>(g: T): T => {
    ownGeos.push(g);
    return g;
  };
  const tm = <T extends THREE.Material>(m: T): T => {
    ownMats.push(m);
    return m;
  };
  const cloneTex = (t: THREE.CanvasTexture, rx: number, ry: number) => {
    const c = t.clone();
    c.needsUpdate = true;
    c.repeat.set(rx, ry);
    return c;
  };
  const addCollider = (x: number, z: number, w: number, d: number) => {
    colliders.push({ minX: x - w * 0.5, maxX: x + w * 0.5, minZ: z - d * 0.5, maxZ: z + d * 0.5 });
  };

  const addBox = (
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    color: number,
    collide = true,
    rough = 0.72,
    metal = 0.14,
    tex?: THREE.CanvasTexture,
    bump?: THREE.CanvasTexture
  ) => {
    const mat = tm(
      new THREE.MeshStandardMaterial({
        color,
        map: tex ? cloneTex(tex, Math.max(1, Math.round(w / 10)), Math.max(1, Math.round(h / 8))) : undefined,
        bumpMap: bump ? cloneTex(bump, Math.max(1, Math.round(w / 10)), Math.max(1, Math.round(h / 8))) : undefined,
        bumpScale: bump ? 0.06 : 0,
        roughness: rough,
        metalness: metal,
      })
    );
    const m = new THREE.Mesh(tg(new THREE.BoxGeometry(w, h, d)), mat);
    m.position.set(x, y, z);
    m.castShadow = true;
    m.receiveShadow = true;
    root.add(m);
    if (collide) addCollider(x, z, w + 0.5, d + 0.5);
    return m;
  };

  const addSign = (x: number, y: number, z: number, w: number, h: number, title: string, sub: string, bg: string, accent: string, rotY = 0) => {
    const tex = textures.createSignTexture(title, sub, bg, '#ffffff', accent);
    const s = new THREE.Mesh(tg(new THREE.PlaneGeometry(w, h)), tm(new THREE.MeshBasicMaterial({ map: tex })));
    s.position.set(x, y, z);
    s.rotation.y = rotY;
    root.add(s);
  };

  const addRoad = (x: number, z: number, w: number, l: number, rotY: number, tex: THREE.CanvasTexture, bump: THREE.CanvasTexture | null, y = 0.075) => {
    const t = cloneTex(tex, 1, Math.max(1, l / 22));
    const b = bump ? cloneTex(bump, 1, Math.max(1, l / 22)) : undefined;
    const mesh = new THREE.Mesh(
      tg(new THREE.PlaneGeometry(w, l)),
      tm(new THREE.MeshStandardMaterial({ map: t, bumpMap: b, bumpScale: 0.08, roughness: 0.85, polygonOffset: true, polygonOffsetFactor: -1 }))
    );
    mesh.rotation.x = -Math.PI / 2;
    mesh.rotation.z = rotY;
    mesh.position.set(x, y, z);
    mesh.receiveShadow = true;
    root.add(mesh);
  };

  // =========================================================================
  // CONNECTING ROADS
  // =========================================================================
  addRoad(-168, 147, 13, 108, Math.PI / 2, textures.cityRoad, textures.cityRoadBump, 0.085);
  addRoad(0, -260, 15, 620, Math.PI / 2, textures.cityRoad, textures.cityRoadBump, 0.082);
  addRoad(0, -490, 22, 240, 0, textures.highwayRoad, textures.highwayRoadBump, 0.09);
  addRoad(0, 380, 20, 220, 0, textures.cityRoad, textures.cityRoadBump, 0.085);
  addRoad(115, 225, 15, 200, 0, textures.cityRoad, textures.cityRoadBump, 0.082);
  addRoad(185, 312, 14, 155, Math.PI / 2, textures.cityRoad, textures.cityRoadBump, 0.082);
  addRoad(290, -105, 12, 195, 0, textures.dirtRoad, null, 0.08);

  // =========================================================================
  // AREA B: MILITARY ZONE (Army Base: x -440..-240, z -360..-160)
  // =========================================================================
  const milPad = new THREE.Mesh(
    tg(new THREE.PlaneGeometry(205, 205)),
    tm(
      new THREE.MeshStandardMaterial({
        color: 0x4f574a,
        map: cloneTex(textures.concrete, 16, 16),
        bumpMap: cloneTex(textures.concreteBump, 16, 16),
        bumpScale: 0.07,
        roughness: 0.94,
      })
    )
  );
  milPad.rotation.x = -Math.PI / 2;
  milPad.position.set(-340, 0.04, -260);
  milPad.receiveShadow = true;
  root.add(milPad);

  // Perimeter security walls (open East gate at z = -260)
  addBox(-340, 2.2, -360, 200, 4.4, 1.4, 0x5c6257, true, 0.85, 0.1, textures.concrete, textures.concreteBump);
  addBox(-340, 2.2, -160, 200, 4.4, 1.4, 0x5c6257, true, 0.85, 0.1, textures.concrete, textures.concreteBump);
  addBox(-440, 2.2, -260, 1.4, 4.4, 200, 0x5c6257, true, 0.85, 0.1, textures.concrete, textures.concreteBump);
  addBox(-240, 2.2, -318, 1.4, 4.4, 84, 0x5c6257, true, 0.85, 0.1, textures.concrete, textures.concreteBump);
  addBox(-240, 2.2, -202, 1.4, 4.4, 84, 0x5c6257, true, 0.85, 0.1, textures.concrete, textures.concreteBump);
  addBox(-240, 5.4, -260, 2.4, 1.8, 32, 0x3f4f36, false, 0.72, 0.2, textures.metal, textures.metalBump);
  // Guard booth & raised checkpoint barrier arm
  addBox(-246, 1.4, -271, 3.2, 2.8, 3.2, 0x3f4f36, true);
  addBox(-242, 3.2, -252, 0.22, 0.22, 10, 0xef4444, false).rotation.x = 0.2;
  addSign(-238.7, 5.4, -260, 18, 2.8, 'INDIAN ARMY BASE', 'MILITARY ZONE · AUTHORIZED ONLY', '#25311f', '#a3e635', Math.PI / 2);

  // 4 Corner Watchtowers
  for (const [wx, wz] of [[-432, -352], [-248, -352], [-432, -168], [-248, -168]]) {
    for (const dx of [-1.8, 1.8]) {
      for (const dz of [-1.8, 1.8]) {
        addBox(wx + dx, 5.5, wz + dz, 0.45, 11, 0.45, 0x374151, false);
      }
    }
    addBox(wx, 11.2, wz, 5.2, 0.6, 5.2, 0x4b5a3f, false);
    addBox(wx, 13.8, wz, 5.8, 0.4, 5.8, 0x2d3626, false);
    addBox(wx, 11.8, wz, 5.2, 1.2, 0.25, 0x3f4f36, false);
    const bm = tm(new THREE.MeshBasicMaterial({ color: 0xfde047 }));
    edgeLights.push(bm);
    const spot = new THREE.Mesh(tg(new THREE.SphereGeometry(0.38, 8, 8)), bm);
    spot.position.set(wx, 12.6, wz);
    root.add(spot);
  }

  // Barracks, Command HQ & Rotating Radar Dish
  addBox(-365, 3.5, -315, 42, 7, 14, 0x56644c, true, 0.78, 0.12, textures.stucco, textures.stuccoBump);
  addBox(-365, 3.5, -290, 42, 7, 14, 0x56644c, true, 0.78, 0.12, textures.stucco, textures.stuccoBump);
  addBox(-410, 5.5, -260, 22, 11, 32, 0x424d3b, true, 0.72, 0.16, textures.concrete, textures.concreteBump);
  addSign(-398.5, 7.5, -260, 14, 3, 'COMMAND HQ', 'BARRACKS & ARMORY', '#1f291c', '#facc15', Math.PI / 2);

  // Rotating Radar Dish on Command HQ roof
  const rGroup = new THREE.Group();
  rGroup.position.set(-410, 11.8, -260);
  const rMast = new THREE.Mesh(tg(new THREE.CylinderGeometry(0.35, 0.55, 3.8, 10)), tm(new THREE.MeshStandardMaterial({ color: 0x64748b, metalness: 0.7, roughness: 0.35 })));
  rMast.position.y = 1.9;
  rGroup.add(rMast);
  const dish = new THREE.Mesh(tg(new THREE.CylinderGeometry(0.4, 3.4, 1.4, 16, 1, true)), tm(new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.5, roughness: 0.35, side: THREE.DoubleSide })));
  dish.rotation.z = Math.PI / 2 - 0.38;
  dish.position.set(1.2, 4.2, 0);
  rGroup.add(dish);
  root.add(rGroup);
  armyRadar = rGroup;

  // Parade Ground Flagpole (Indian Tricolor)
  const fp = new THREE.Mesh(tg(new THREE.CylinderGeometry(0.14, 0.22, 16, 8)), tm(new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.85, roughness: 0.25 })));
  fp.position.set(-285, 8, -278);
  root.add(fp);
  const flagColors = [0xff9933, 0xffffff, 0x138808];
  flagColors.forEach((col, i) => {
    addBox(-282.5, 15.2 - i * 0.85, -278, 4.8, 0.85, 0.08, col, false, 0.7, 0.05);
  });

  // Military Training Ground obstacle walls
  for (let i = 0; i < 4; i++) {
    addBox(-325 + i * 16, 1.2, -205, 1.4, 2.4, 12, 0x8b6e4e, true, 0.85, 0.05, textures.wood, textures.woodBump);
  }
  addBox(-300, 1.8, -182, 22, 3.6, 1.4, 0x991b1b, true);

  // Arched Ribbed Army Aircraft Hangar
  const hangarArch = new THREE.Mesh(
    tg(new THREE.CylinderGeometry(13.2, 13.2, 34, 18, 1, false, 0, Math.PI)),
    tm(new THREE.MeshStandardMaterial({ color: 0x3f4f36, map: cloneTex(textures.metal, 6, 4), bumpMap: cloneTex(textures.metalBump, 6, 4), bumpScale: 0.08, roughness: 0.55, metalness: 0.55, side: THREE.DoubleSide }))
  );
  hangarArch.rotation.z = Math.PI / 2;
  hangarArch.rotation.y = Math.PI / 2;
  hangarArch.scale.set(0.55, 1, 1);
  hangarArch.position.set(-388, 0.2, -208);
  root.add(hangarArch);
  addBox(-405, 3.4, -208, 0.8, 6.8, 26, 0x3f4f36, true);
  addBox(-388, 3.1, -221, 34, 6.2, 0.6, 0x3f4f36, true);
  addBox(-388, 3.1, -195, 34, 6.2, 0.6, 0x3f4f36, true);

  // Helipad Circle + H Marking (-315, -260)
  const pad = new THREE.Mesh(
    tg(new THREE.CylinderGeometry(12, 12, 0.14, 28)),
    tm(new THREE.MeshStandardMaterial({ color: 0x333b45, map: cloneTex(textures.concrete, 3, 3), roughness: 0.86 }))
  );
  pad.position.set(-315, 0.08, -260);
  root.add(pad);
  const ring = new THREE.Mesh(tg(new THREE.RingGeometry(9.6, 10.6, 28)), tm(new THREE.MeshBasicMaterial({ color: 0xfacc15, side: THREE.DoubleSide })));
  ring.rotation.x = -Math.PI / 2;
  ring.position.set(-315, 0.16, -260);
  root.add(ring);
  addBox(-318, 0.16, -260, 1.1, 0.05, 8.5, 0xfacc15, false);
  addBox(-312, 0.16, -260, 1.1, 0.05, 8.5, 0xfacc15, false);
  addBox(-315, 0.16, -260, 6.5, 0.05, 1.1, 0xfacc15, false);

  // =========================================================================
  // AREA C: INDIAN VILLAGE UPGRADES (Overhead Water Tank + Small Shops)
  // =========================================================================
  for (const dx of [-2.4, 2.4]) {
    for (const dz of [-2.4, 2.4]) {
      addBox(295 + dx, 6, -52 + dz, 0.65, 12, 0.65, 0xcbd5e1, false);
    }
  }
  const tank = new THREE.Mesh(
    tg(new THREE.CylinderGeometry(4.4, 4.4, 5.2, 18)),
    tm(new THREE.MeshStandardMaterial({ color: 0xe2e8f0, map: cloneTex(textures.concrete, 2, 1), roughness: 0.72 }))
  );
  tank.position.set(295, 13.8, -52);
  tank.castShadow = true;
  root.add(tank);
  addBox(295, 16.5, -52, 5.2, 0.5, 5.2, 0x0284c7, false);
  addBox(235, 2.6, -18, 12, 5.2, 8, 0xfef3c7, true, 0.8, 0.05, textures.stucco);
  addSign(235, 4.2, -13.8, 9, 2.2, 'GRAMIN CHAI SHOP', 'VILLAGE GENERAL STORE', '#78350f', '#facc15', 0);

  // =========================================================================
  // AREA D: INTERNATIONAL AIRPORT (x: 60..480, z: 240..460)
  // =========================================================================
  const airportApron = new THREE.Mesh(
    tg(new THREE.PlaneGeometry(420, 220)),
    tm(
      new THREE.MeshStandardMaterial({
        color: 0x3f4752,
        map: cloneTex(textures.concrete, 24, 14),
        bumpMap: cloneTex(textures.concreteBump, 24, 14),
        bumpScale: 0.05,
        roughness: 0.9,
      })
    )
  );
  airportApron.rotation.x = -Math.PI / 2;
  airportApron.position.set(270, 0.04, 345);
  airportApron.receiveShadow = true;
  root.add(airportApron);

  // Runway with aggregate bump texture + threshold stripes
  const runway = new THREE.Mesh(
    tg(new THREE.PlaneGeometry(360, 38)),
    tm(
      new THREE.MeshStandardMaterial({
        color: 0x1e232a,
        bumpMap: cloneTex(textures.asphaltBump, 20, 3),
        bumpScale: 0.08,
        roughness: 0.86,
      })
    )
  );
  runway.rotation.x = -Math.PI / 2;
  runway.position.set(275, 0.09, 390);
  runway.receiveShadow = true;
  root.add(runway);
  for (let rx = 110; rx <= 440; rx += 22) {
    const stripe = new THREE.Mesh(tg(new THREE.PlaneGeometry(11, 1.3)), tm(new THREE.MeshBasicMaterial({ color: 0xf8fafc })));
    stripe.rotation.x = -Math.PI / 2;
    stripe.position.set(rx, 0.11, 390);
    root.add(stripe);
  }
  // Runway edge lights
  for (let rx = 100; rx <= 450; rx += 35) {
    for (const rz of [370, 410]) {
      const bm = tm(new THREE.MeshBasicMaterial({ color: 0xfef08a }));
      edgeLights.push(bm);
      const l = new THREE.Mesh(tg(new THREE.SphereGeometry(0.32, 6, 6)), bm);
      l.position.set(rx, 0.4, rz);
      root.add(l);
    }
  }

  // Modern Glass Terminal Building
  addBox(225, 7, 275, 68, 14, 24, 0xc7e4fa, true, 0.18, 0.52, textures.buildingAlbedo[0]);
  addBox(225, 14.5, 275, 76, 1.4, 32, 0x1e293b, false, 0.4, 0.6, textures.metal, textures.metalBump);
  addSign(225, 11.2, 287.4, 28, 4.2, 'METRO AIRPORT', 'TERMINAL 1 · RUNWAY 09/27', '#0f172a', '#38bdf8', 0);
  addSign(225, 11.2, 262.6, 28, 4.2, 'METRO AIRPORT', 'DEPARTURES & ARRIVALS', '#0f172a', '#38bdf8', Math.PI);

  // Air Traffic Control Tower + Spinning Radar Bar
  addBox(145, 14, 285, 8, 28, 8, 0xe2e8f0, true, 0.65, 0.15, textures.concrete);
  addBox(145, 29.5, 285, 13, 4.2, 13, 0x1e3a5f, false, 0.16, 0.72);
  addBox(145, 32.2, 285, 14.5, 1.0, 14.5, 0x0f172a, false);
  const atcR = new THREE.Group();
  atcR.position.set(145, 33.6, 285);
  atcR.add(new THREE.Mesh(tg(new THREE.BoxGeometry(6.8, 0.65, 0.5)), tm(new THREE.MeshStandardMaterial({ color: 0xf8fafc, metalness: 0.6, roughness: 0.25 }))));
  root.add(atcR);
  airportRadar = atcR;

  // Open Airport Hangars
  for (const hx of [325, 390]) {
    addBox(hx, 9.2, 282, 40, 0.8, 30, 0x64748b, false, 0.5, 0.55, textures.metal, textures.metalBump);
    addBox(hx, 4.6, 267, 40, 9.2, 0.8, 0x475569, true, 0.55, 0.45, textures.metal);
    addBox(hx - 20, 4.6, 282, 0.8, 9.2, 30, 0x475569, true, 0.55, 0.45, textures.metal);
    addBox(hx + 20, 4.6, 282, 0.8, 9.2, 30, 0x475569, true, 0.55, 0.45, textures.metal);
  }
  const cPad = new THREE.Mesh(tg(new THREE.RingGeometry(8.5, 9.5, 28)), tm(new THREE.MeshBasicMaterial({ color: 0x38bdf8, side: THREE.DoubleSide })));
  cPad.rotation.x = -Math.PI / 2;
  cPad.position.set(175, 0.12, 338);
  root.add(cPad);

  // =========================================================================
  // AREA E: HIGHWAY TOLL PLAZA & FUEL STATION
  // =========================================================================
  addBox(0, 7.6, -340, 38, 1.8, 11, 0x1e293b, false, 0.4, 0.5);
  addSign(0, 8.2, -334.2, 24, 3.2, 'NH-44 TOLL PLAZA', 'FASTAG · ALL VEHICLES PASS', '#0f172a', '#facc15', 0);
  addSign(0, 8.2, -345.8, 24, 3.2, 'NH-44 TOLL PLAZA', 'EXPRESSWAY TO CITY', '#0f172a', '#facc15', Math.PI);
  for (const bx of [-14, -5, 5, 14]) {
    addBox(bx, 1.9, -340, 1.6, 3.8, 7.5, 0xf8fafc, true);
    addBox(bx, 4.8, -340, 0.6, 4.2, 0.6, 0x475569, false);
  }
  addBox(-42, 5.4, -415, 16, 1.1, 14, 0x16a34a, false);
  for (const px of [-48, -36]) {
    for (const pz of [-420, -410]) {
      addBox(px, 2.7, pz, 0.6, 5.4, 0.6, 0xe2e8f0, false);
    }
  }
  addSign(-33.8, 6.2, -415, 12, 2.6, 'HIGHWAY PETROL', '24/7 DIESEL · PETROL', '#14532d', '#facc15', Math.PI / 2);

  // =========================================================================
  // AREA F: INDUSTRIAL ZONE (x: 190..440, z: -380..-160)
  // =========================================================================
  const indPad = new THREE.Mesh(
    tg(new THREE.PlaneGeometry(250, 210)),
    tm(
      new THREE.MeshStandardMaterial({
        color: 0x42464e,
        map: cloneTex(textures.concrete, 16, 14),
        bumpMap: cloneTex(textures.concreteBump, 16, 14),
        bumpScale: 0.06,
        roughness: 0.92,
      })
    )
  );
  indPad.rotation.x = -Math.PI / 2;
  indPad.position.set(315, 0.04, -270);
  indPad.receiveShadow = true;
  root.add(indPad);

  for (const [fx, fz] of [[245, -315], [335, -315]]) {
    addBox(fx, 6, fz, 54, 12, 28, 0x6b4f3f, true, 0.72, 0.18, textures.metal, textures.metalBump);
    addBox(fx, 12.6, fz, 56, 1.2, 30, 0x334155, false);
    const stack = new THREE.Mesh(tg(new THREE.CylinderGeometry(1.8, 2.6, 28, 16)), tm(new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.8 })));
    stack.position.set(fx + 18, 20, fz - 8);
    stack.castShadow = true;
    root.add(stack);
    const beacon = new THREE.Mesh(tg(new THREE.SphereGeometry(0.45, 8, 8)), tm(new THREE.MeshBasicMaterial({ color: 0xef4444 })));
    beacon.position.set(fx + 18, 34.4, fz - 8);
    root.add(beacon);
  }
  addSign(245, 9, -300.6, 22, 3.2, 'BHARAT STEEL WORKS', 'INDUSTRIAL SECTOR 4', '#1f2937', '#fb923c', 0);

  addBox(395, 5, -240, 32, 10, 48, 0x64748b, true, 0.56, 0.45, textures.metal, textures.metalBump);
  addSign(378.6, 7.2, -240, 18, 3, 'LOGISTICS DEPOT', 'CARGO & STORAGE', '#0f172a', '#38bdf8', -Math.PI / 2);

  // Corrugated Shipping Container Yard
  const cColors = [0xdc2626, 0x2563eb, 0xea580c, 0x16a34a, 0x0f766e];
  for (let row = 0; row < 3; row++) {
    for (let col = 0; col < 4; col++) {
      const cx = 220 + col * 15;
      const cz = -215 - row * 11;
      const color = cColors[(row * 4 + col) % cColors.length];
      addBox(cx, 1.5, cz, 11.5, 3, 3.4, color, true, 0.58, 0.42, textures.metal, textures.metalBump);
      if ((row + col) % 2 === 0) {
        addBox(cx, 4.5, cz, 11.5, 3, 3.4, cColors[(row + col + 2) % cColors.length], false, 0.58, 0.42, textures.metal, textures.metalBump);
      }
    }
  }

  // Construction sand mound & scaffolding
  const sand = new THREE.Mesh(
    tg(new THREE.ConeGeometry(10, 3.8, 16)),
    tm(new THREE.MeshStandardMaterial({ color: 0xc8a972, map: cloneTex(textures.sand, 4, 4), roughness: 0.96 }))
  );
  sand.position.set(318, 1.9, -205);
  root.add(sand);
  for (let i = 0; i < 4; i++) {
    addBox(335 + i * 5, 4.5, -225, 0.35, 9, 0.35, 0xeab308, false);
  }
  addBox(342.5, 8.8, -225, 16, 0.35, 2.2, 0xeab308, false);
  addBox(342.5, 4.5, -225, 16, 0.35, 2.2, 0xeab308, false);

  const update = (time: number, nightFactor: number) => {
    const pulse = 0.7 + 0.3 * Math.sin(time * 3);
    for (const m of edgeLights) {
      m.color.setHex(nightFactor > 0.2 ? (pulse > 0.8 ? 0xfff7b8 : 0xfacc15) : 0xa3a3a3);
    }
    if (armyRadar) armyRadar.rotation.y = time * 0.9;
    if (airportRadar) airportRadar.rotation.y = time * 1.4;
  };

  const dispose = () => {
    for (const g of ownGeos) g.dispose();
    for (const m of ownMats) m.dispose();
  };

  return { root, colliders, update, dispose };
}
