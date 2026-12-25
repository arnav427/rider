import * as THREE from 'three';

export interface ProceduralTextureSet {
  cityRoad: THREE.CanvasTexture;
  cityRoadBump: THREE.CanvasTexture;
  cityRoadNormal: THREE.CanvasTexture;
  cityRoadRoughness: THREE.CanvasTexture;
  highwayRoad: THREE.CanvasTexture;
  highwayRoadBump: THREE.CanvasTexture;
  highwayRoadNormal: THREE.CanvasTexture;
  highwayRoadRoughness: THREE.CanvasTexture;
  dirtRoad: THREE.CanvasTexture;
  sandRoad: THREE.CanvasTexture;
  asphaltBump: THREE.CanvasTexture;
  concrete: THREE.CanvasTexture;
  concreteBump: THREE.CanvasTexture;
  concreteNormal: THREE.CanvasTexture;
  marble: THREE.CanvasTexture;
  marbleBump: THREE.CanvasTexture;
  wood: THREE.CanvasTexture;
  woodBump: THREE.CanvasTexture;
  grass: THREE.CanvasTexture;
  grassBump: THREE.CanvasTexture;
  soil: THREE.CanvasTexture;
  sand: THREE.CanvasTexture;
  stucco: THREE.CanvasTexture;
  stuccoBump: THREE.CanvasTexture;
  stuccoNormal: THREE.CanvasTexture;
  brick: THREE.CanvasTexture;
  brickNormal: THREE.CanvasTexture;
  metal: THREE.CanvasTexture;
  metalBump: THREE.CanvasTexture;
  waterNormal: THREE.CanvasTexture;
  buildingAlbedo: THREE.CanvasTexture[];
  buildingEmissive: THREE.CanvasTexture[];
  buildingBump: THREE.CanvasTexture[];
  buildingNormal: THREE.CanvasTexture[];
  contactShadow: THREE.CanvasTexture;
  rampStripes: THREE.CanvasTexture;
  truckBackSign: THREE.CanvasTexture;
  createSignTexture: (title: string, subtitle: string, bg: string, fg: string, accent?: string) => THREE.CanvasTexture;
  dispose: () => void;
}

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  return [c, ctx];
}

function seededRand(seed: number): () => number {
  let s = seed % 2147483647;
  if (s <= 0) s += 2147483646;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

function configureTex(canvas: HTMLCanvasElement, anisotropy: number, repeatX = 1, repeatY = 1, srgb = true): THREE.CanvasTexture {
  const t = new THREE.CanvasTexture(canvas);
  t.wrapS = THREE.RepeatWrapping;
  t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(repeatX, repeatY);
  t.anisotropy = anisotropy;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.magFilter = THREE.LinearFilter;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.needsUpdate = true;
  return t;
}

export function createProceduralTextures(renderer: THREE.WebGLRenderer): ProceduralTextureSet {
  const maxAniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  const all: THREE.CanvasTexture[] = [];
  const track = (t: THREE.CanvasTexture) => {
    all.push(t);
    return t;
  };

  // --- Helper: fast tangent-space normal map generator from grayscale height canvas ---
  const heightToNormalCanvas = (src: HTMLCanvasElement, strength = 2.0): HTMLCanvasElement => {
    const w = src.width;
    const h = src.height;
    const sCtx = src.getContext('2d')!;
    const srcData = sCtx.getImageData(0, 0, w, h).data;
    const [nC, nCtx] = makeCanvas(w, h);
    const out = nCtx.createImageData(w, h);
    const d = out.data;
    const sample = (x: number, y: number) => {
      const wx = ((x % w) + w) % w;
      const wy = ((y % h) + h) % h;
      return srcData[(wy * w + wx) * 4] / 255;
    };
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const dx = (sample(x + 1, y) - sample(x - 1, y)) * strength;
        const dy = (sample(x, y + 1) - sample(x, y - 1)) * strength;
        const nx = -dx;
        const ny = dy;
        const nz = 1.0;
        const inv = 1 / Math.sqrt(nx * nx + ny * ny + nz * nz);
        const i = (y * w + x) * 4;
        d[i] = Math.max(0, Math.min(255, Math.round((nx * inv * 0.5 + 0.5) * 255)));
        d[i + 1] = Math.max(0, Math.min(255, Math.round((ny * inv * 0.5 + 0.5) * 255)));
        d[i + 2] = Math.max(0, Math.min(255, Math.round((nz * inv * 0.5 + 0.5) * 255)));
        d[i + 3] = 255;
      }
    }
    nCtx.putImageData(out, 0, 0);
    return nC;
  };

  // --- Helper: weathered dark asphalt + cracks + patches + dusty edges + rain puddle roughness ---
  const buildAsphaltPair = (size: number, seed: number, baseShade: number) => {
    const rand = seededRand(seed);
    const [aC, a] = makeCanvas(size, size);
    const [bC, b] = makeCanvas(size, size);
    const [rC, r] = makeCanvas(size, size);
    a.fillStyle = `rgb(${baseShade},${baseShade + 2},${baseShade + 5})`;
    a.fillRect(0, 0, size, size);
    b.fillStyle = '#808080';
    b.fillRect(0, 0, size, size);
    // High roughness dry asphalt base (215 = ~0.84) with glossy dark puddle zones
    r.fillStyle = 'rgb(218,218,218)';
    r.fillRect(0, 0, size, size);

    // Aggregate speckle (tuned for fast startup + clean mipmapped look)
    const speckles = size === 1024 ? 12000 : 4800;
    for (let i = 0; i < speckles; i++) {
      const x = rand() * size;
      const y = rand() * size;
      const d = (rand() - 0.5) * 32;
      const v = Math.max(12, Math.min(86, Math.round(baseShade + d)));
      const sz = rand() > 0.78 ? 3 : 2;
      a.fillStyle = `rgb(${v},${v + 2},${v + 4})`;
      a.fillRect(x, y, sz, sz);
      const bv = Math.max(40, Math.min(220, Math.round(128 + d * 2.2)));
      b.fillStyle = `rgb(${bv},${bv},${bv})`;
      b.fillRect(x, y, sz, sz);
    }

    // Darker repaired asphalt patches
    for (let p = 0; p < 5; p++) {
      const px = 42 + rand() * (size - 160);
      const py = rand() * (size - 90);
      const pw = 42 + rand() * 88;
      const ph = 32 + rand() * 72;
      a.fillStyle = `rgba(${Math.max(10, baseShade - 14)},${Math.max(10, baseShade - 12)},${Math.max(12, baseShade - 10)},0.62)`;
      a.fillRect(px, py, pw, ph);
      a.strokeStyle = 'rgba(10,10,12,0.55)';
      a.lineWidth = 2;
      a.strokeRect(px, py, pw, ph);
      b.fillStyle = '#909090';
      b.fillRect(px, py, pw, ph);
    }

    // Subtle longitudinal tire wear bands
    const drawWear = (ctx: CanvasRenderingContext2D, alpha: number, shade: string) => {
      ctx.fillStyle = shade;
      ctx.globalAlpha = alpha;
      ctx.fillRect(size * 0.16, 0, size * 0.14, size);
      ctx.fillRect(size * 0.7, 0, size * 0.14, size);
      ctx.globalAlpha = 1;
    };
    drawWear(a, 0.18, '#101215');
    drawWear(b, 0.18, '#5a5a5a');

    // Organic puddle spots stored in roughness map (smooth dark = glossy reflection in rain)
    for (let i = 0; i < 6; i++) {
      const cx = 64 + rand() * (size - 128);
      const cy = 48 + rand() * (size - 96);
      const rad = 28 + rand() * 54;
      const pg = r.createRadialGradient(cx, cy, 4, cx, cy, rad);
      pg.addColorStop(0, 'rgb(28,28,28)');
      pg.addColorStop(0.65, 'rgb(58,58,58)');
      pg.addColorStop(1, 'rgba(218,218,218,0)');
      r.fillStyle = pg;
      r.beginPath();
      r.ellipse(cx, cy, rad * 1.15, rad * 0.72, (rand() - 0.5) * 0.5, 0, Math.PI * 2);
      r.fill();

      const ag = a.createRadialGradient(cx, cy, 4, cx, cy, rad);
      ag.addColorStop(0, 'rgba(14,16,20,0.34)');
      ag.addColorStop(1, 'rgba(14,16,20,0)');
      a.fillStyle = ag;
      a.beginPath();
      a.ellipse(cx, cy, rad * 1.15, rad * 0.72, 0, 0, Math.PI * 2);
      a.fill();
    }

    // Branching asphalt cracks
    a.strokeStyle = 'rgba(8,10,13,0.68)';
    b.strokeStyle = 'rgba(30,30,30,0.82)';
    for (let c = 0; c < 18; c++) {
      let cx = rand() * size;
      let cy = rand() * size;
      a.lineWidth = 1.1 + rand() * 1.0;
      b.lineWidth = 1.8;
      a.beginPath();
      b.beginPath();
      a.moveTo(cx, cy);
      b.moveTo(cx, cy);
      for (let s = 0; s < 6; s++) {
        cx += (rand() - 0.5) * 44;
        cy += rand() * 34;
        a.lineTo(cx, cy);
        b.lineTo(cx, cy);
      }
      a.stroke();
      b.stroke();
    }

    // Dusty warm-ochre Indian road edges along both shoulders
    for (const isRight of [false, true]) {
      const gx = isRight ? size : 0;
      const g = a.createLinearGradient(gx, 0, isRight ? size - 48 : 48, 0);
      g.addColorStop(0, 'rgba(156,128,92,0.52)');
      g.addColorStop(0.55, 'rgba(142,118,86,0.22)');
      g.addColorStop(1, 'rgba(142,118,86,0)');
      a.fillStyle = g;
      a.fillRect(isRight ? size - 48 : 0, 0, 48, size);
    }

    return { aC, a, bC, b, rC };
  };

  // Helper to paint scuffed/faded lane markings
  const drawFadedLine = (ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, color: string, rand: () => number) => {
    ctx.fillStyle = color;
    ctx.globalAlpha = 0.78 + rand() * 0.16;
    ctx.fillRect(x, y, w, h);
    ctx.fillStyle = 'rgba(34,36,40,0.45)';
    for (let i = 0; i < 4; i++) {
      ctx.fillRect(x + rand() * w, y + rand() * h, 2 + rand() * 3, 2 + rand() * 6);
    }
    ctx.globalAlpha = 1;
  };

  // 1. Weathered City Asphalt Road (512x512, albedo + bump + normal + rain puddle roughness)
  const cityPair = buildAsphaltPair(512, 101, 40);
  const crRand = seededRand(1101);
  const { a: cr, aC: crC, bC: crBC, rC: crRC } = cityPair;
  drawFadedLine(cr, 20, 0, 8, 512, '#d9d4c7', crRand);
  drawFadedLine(cr, 484, 0, 8, 512, '#d9d4c7', crRand);
  for (let y = 0; y < 512; y += 96) {
    drawFadedLine(cr, 250, y + 13, 12, 56, '#d99e32', crRand);
  }
  const cityRoad = track(configureTex(crC, maxAniso, 1, 1, true));
  const cityRoadBump = track(configureTex(crBC, maxAniso, 1, 1, false));
  const cityRoadNormal = track(configureTex(heightToNormalCanvas(crBC, 2.2), maxAniso, 1, 1, false));
  const cityRoadRoughness = track(configureTex(crRC, maxAniso, 1, 1, false));

  // 2. Weathered NH-44 Highway (512x512, albedo + bump + normal + rain puddle roughness)
  const hwPair = buildAsphaltPair(512, 202, 33);
  const hwRand = seededRand(1202);
  const { a: hw, aC: hwC, bC: hwBC, rC: hwRC } = hwPair;
  drawFadedLine(hw, 15, 0, 8, 512, '#d7d3c8', hwRand);
  drawFadedLine(hw, 489, 0, 8, 512, '#d7d3c8', hwRand);
  drawFadedLine(hw, 245, 0, 7, 512, '#d6972b', hwRand);
  drawFadedLine(hw, 260, 0, 7, 512, '#d6972b', hwRand);
  for (let y = 0; y < 512; y += 96) {
    drawFadedLine(hw, 128, y + 10, 8, 52, '#d9d5cc', hwRand);
    drawFadedLine(hw, 376, y + 10, 8, 52, '#d9d5cc', hwRand);
  }
  const highwayRoad = track(configureTex(hwC, maxAniso, 1, 1, true));
  const highwayRoadBump = track(configureTex(hwBC, maxAniso, 1, 1, false));
  const highwayRoadNormal = track(configureTex(heightToNormalCanvas(hwBC, 2.2), maxAniso, 1, 1, false));
  const highwayRoadRoughness = track(configureTex(hwRC, maxAniso, 1, 1, false));

  // Generic asphalt bump for parking / runways
  const asphaltBump = track(configureTex(hwBC, maxAniso, 4, 4, false));

  // 3. Village Dirt Road (512x512)
  const [drC, dr] = makeCanvas(512, 512);
  const drRand = seededRand(303);
  dr.fillStyle = '#8d6b47';
  dr.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 3800; i++) {
    const warm = drRand() > 0.45;
    dr.fillStyle = warm ? 'rgba(104,72,39,0.34)' : 'rgba(186,149,102,0.28)';
    const s = 2 + drRand() * 5;
    dr.fillRect(drRand() * 512, drRand() * 512, s, s);
  }
  dr.fillStyle = 'rgba(72,49,28,0.35)';
  dr.fillRect(108, 0, 54, 512);
  dr.fillRect(350, 0, 54, 512);
  const dirtRoad = track(configureTex(drC, maxAniso, 1, 1, true));

  // 4. Desert Sand Road (512x512)
  const [srC, sr] = makeCanvas(512, 512);
  const srRand = seededRand(404);
  sr.fillStyle = '#cfa062';
  sr.fillRect(0, 0, 512, 512);
  for (let y = 0; y < 512; y += 12) {
    sr.fillStyle = y % 24 === 0 ? 'rgba(232,193,128,0.3)' : 'rgba(166,118,62,0.22)';
    sr.fillRect(0, y, 512, 6);
  }
  sr.fillStyle = '#7f715d';
  sr.fillRect(52, 0, 408, 512);
  for (let i = 0; i < 1800; i++) {
    sr.fillStyle = 'rgba(220,175,112,0.25)';
    sr.fillRect(52 + srRand() * 408, srRand() * 512, 4, 3);
  }
  sr.fillStyle = '#f5e6c8';
  for (let y = 0; y < 512; y += 128) sr.fillRect(252, y + 20, 8, 56);
  const sandRoad = track(configureTex(srC, maxAniso, 1, 1, true));

  // 5. Concrete & Sidewalk Paving (512x512)
  const [coC, co] = makeCanvas(512, 512);
  const [coBC, coB] = makeCanvas(512, 512);
  const coRand = seededRand(505);
  co.fillStyle = '#9aa0a8';
  co.fillRect(0, 0, 512, 512);
  coB.fillStyle = '#8a8a8a';
  coB.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 3200; i++) {
    const v = 135 + Math.round((coRand() - 0.5) * 44);
    co.fillStyle = `rgb(${v},${v + 1},${v + 3})`;
    co.fillRect(coRand() * 512, coRand() * 512, 3, 3);
    const bv = 110 + Math.round((coRand() - 0.5) * 60);
    coB.fillStyle = `rgb(${bv},${bv},${bv})`;
    coB.fillRect(coRand() * 512, coRand() * 512, 3, 3);
  }
  co.strokeStyle = 'rgba(60,64,70,0.42)';
  co.lineWidth = 4;
  coB.strokeStyle = '#303030';
  coB.lineWidth = 5;
  for (let i = 0; i <= 512; i += 128) {
    co.beginPath();
    co.moveTo(i, 0);
    co.lineTo(i, 512);
    co.moveTo(0, i);
    co.lineTo(512, i);
    co.stroke();
    coB.beginPath();
    coB.moveTo(i, 0);
    coB.lineTo(i, 512);
    coB.moveTo(0, i);
    coB.lineTo(512, i);
    coB.stroke();
  }
  const concrete = track(configureTex(coC, maxAniso, 6, 6, true));
  const concreteBump = track(configureTex(coBC, maxAniso, 6, 6, false));
  const concreteNormal = track(configureTex(heightToNormalCanvas(coBC, 2.0), maxAniso, 6, 6, false));

  // 6. Italian Luxury Marble (512x512)
  const [mbC, mb] = makeCanvas(512, 512);
  const [mbBC, mbB] = makeCanvas(512, 512);
  const mbRand = seededRand(606);
  mb.fillStyle = '#efeae0';
  mb.fillRect(0, 0, 512, 512);
  mbB.fillStyle = '#d8d8d8';
  mbB.fillRect(0, 0, 512, 512);
  // Flowing marble veins
  for (let v = 0; v < 22; v++) {
    let x = mbRand() * 512;
    let y = mbRand() * 512;
    mb.strokeStyle = v % 3 === 0 ? 'rgba(182,164,132,0.38)' : 'rgba(130,126,122,0.22)';
    mb.lineWidth = 1 + mbRand() * 3.2;
    mb.beginPath();
    mb.moveTo(x, y);
    for (let s = 0; s < 10; s++) {
      x += (mbRand() - 0.35) * 65;
      y += (mbRand() - 0.45) * 48;
      mb.lineTo(x, y);
    }
    mb.stroke();
  }
  // Subtle large tile seams
  mb.strokeStyle = 'rgba(120,112,96,0.28)';
  mb.lineWidth = 3;
  mbB.strokeStyle = '#555555';
  mbB.lineWidth = 4;
  for (let i = 0; i <= 512; i += 128) {
    mb.beginPath();
    mb.moveTo(i, 0);
    mb.lineTo(i, 512);
    mb.moveTo(0, i);
    mb.lineTo(512, i);
    mb.stroke();
    mbB.beginPath();
    mbB.moveTo(i, 0);
    mbB.lineTo(i, 512);
    mbB.moveTo(0, i);
    mbB.lineTo(512, i);
    mbB.stroke();
  }
  const marble = track(configureTex(mbC, maxAniso, 3, 3, true));
  const marbleBump = track(configureTex(mbBC, maxAniso, 3, 3, false));

  // 7. Rich Teak Wood Planks (512x512)
  const [wdC, wd] = makeCanvas(512, 512);
  const [wdBC, wdB] = makeCanvas(512, 512);
  const wdRand = seededRand(707);
  for (let p = 0; p < 8; p++) {
    const py = p * 64;
    const tone = Math.round(108 + (wdRand() - 0.5) * 24);
    wd.fillStyle = `rgb(${tone + 20},${tone - 14},${tone - 46})`;
    wd.fillRect(0, py, 512, 64);
    wdB.fillStyle = '#929292';
    wdB.fillRect(0, py, 512, 64);
    for (let g = 0; g < 18; g++) {
      wd.fillStyle = `rgba(52,28,12,${0.08 + wdRand() * 0.14})`;
      wd.fillRect(0, py + wdRand() * 62, 512, 1 + wdRand() * 2);
      wdB.fillStyle = 'rgba(70,70,70,0.28)';
      wdB.fillRect(0, py + wdRand() * 62, 512, 2);
    }
    wd.fillStyle = '#331d0d';
    wd.fillRect(0, py, 512, 3);
    wdB.fillStyle = '#242424';
    wdB.fillRect(0, py, 512, 3);
  }
  const wood = track(configureTex(wdC, maxAniso, 2, 2, true));
  const woodBump = track(configureTex(wdBC, maxAniso, 2, 2, false));

  // 8. Lush Grass (512x512)
  const [grC, gr] = makeCanvas(512, 512);
  const [grBC, grB] = makeCanvas(512, 512);
  const grRand = seededRand(808);
  gr.fillStyle = '#3f6e33';
  gr.fillRect(0, 0, 512, 512);
  grB.fillStyle = '#707070';
  grB.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 4200; i++) {
    const g = 88 + Math.round((grRand() - 0.5) * 52);
    const r = Math.round(g * 0.56);
    const b = Math.round(g * 0.42);
    gr.fillStyle = `rgb(${r},${g},${b})`;
    gr.fillRect(grRand() * 512, grRand() * 512, 3, 6);
    const bv = 90 + Math.round(grRand() * 90);
    grB.fillStyle = `rgb(${bv},${bv},${bv})`;
    grB.fillRect(grRand() * 512, grRand() * 512, 3, 5);
  }
  const grass = track(configureTex(grC, maxAniso, 24, 24, true));
  const grassBump = track(configureTex(grBC, maxAniso, 24, 24, false));

  // 9. Soil & Sand (256x256)
  const [slC, sl] = makeCanvas(256, 256);
  const slRand = seededRand(909);
  sl.fillStyle = '#6f5136';
  sl.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 1800; i++) {
    const v = Math.round((slRand() - 0.5) * 32);
    sl.fillStyle = `rgb(${111 + v},${81 + v},${54 + Math.round(v * 0.7)})`;
    sl.fillRect(slRand() * 256, slRand() * 256, 3, 3);
  }
  const soil = track(configureTex(slC, maxAniso, 6, 6, true));

  const [snC, sn] = makeCanvas(256, 256);
  const snRand = seededRand(1010);
  sn.fillStyle = '#d4b37e';
  sn.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 1600; i++) {
    const v = Math.round((snRand() - 0.5) * 28);
    sn.fillStyle = `rgb(${212 + v},${179 + v},${126 + v})`;
    sn.fillRect(snRand() * 256, snRand() * 256, 3, 2);
  }
  const sand = track(configureTex(snC, maxAniso, 6, 6, true));

  // 10. Weathered Architectural Stucco / Plaster (with monsoon stains & peeling paint!)
  const [stC, st] = makeCanvas(512, 512);
  const [stBC, stB] = makeCanvas(512, 512);
  const stRand = seededRand(1111);
  st.fillStyle = '#e5dccb';
  st.fillRect(0, 0, 512, 512);
  stB.fillStyle = '#888888';
  stB.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 3600; i++) {
    const v = Math.round((stRand() - 0.5) * 20);
    st.fillStyle = `rgb(${229 + v},${220 + v},${203 + v})`;
    st.fillRect(stRand() * 512, stRand() * 512, 4, 4);
    const bv = 132 + Math.round((stRand() - 0.5) * 44);
    stB.fillStyle = `rgb(${bv},${bv},${bv})`;
    stB.fillRect(stRand() * 512, stRand() * 512, 3, 3);
  }
  // Vertical damp monsoon streaks from top & bottom
  for (let s = 0; s < 14; s++) {
    const sx = stRand() * 512;
    const sw = 12 + stRand() * 32;
    const sg = st.createLinearGradient(0, 0, 0, 140 + stRand() * 140);
    sg.addColorStop(0, 'rgba(84,72,58,0.24)');
    sg.addColorStop(1, 'rgba(84,72,58,0)');
    st.fillStyle = sg;
    st.fillRect(sx, 0, sw, 260);
  }
  // Peeling paint patches revealing aged plaster underneath
  for (let p = 0; p < 8; p++) {
    const px = stRand() * 440;
    const py = stRand() * 440;
    const pw = 24 + stRand() * 58;
    const ph = 18 + stRand() * 42;
    st.fillStyle = 'rgba(156,142,122,0.48)';
    st.beginPath();
    st.ellipse(px + pw * 0.5, py + ph * 0.5, pw * 0.5, ph * 0.45, stRand() * 0.6, 0, Math.PI * 2);
    st.fill();
    stB.fillStyle = '#5c5c5c';
    stB.beginPath();
    stB.ellipse(px + pw * 0.5, py + ph * 0.5, pw * 0.5, ph * 0.45, 0, 0, Math.PI * 2);
    stB.fill();
  }
  const stucco = track(configureTex(stC, maxAniso, 2, 2, true));
  const stuccoBump = track(configureTex(stBC, maxAniso, 2, 2, false));
  const stuccoNormal = track(configureTex(heightToNormalCanvas(stBC, 1.8), maxAniso, 2, 2, false));

  // 10b. Aged Indian Terracotta Brick (512x512, albedo + normal)
  const [bkC, bk] = makeCanvas(512, 512);
  const [bkBC, bkB] = makeCanvas(512, 512);
  const bkRand = seededRand(1155);
  bk.fillStyle = '#b4a898'; // weathered lime mortar
  bk.fillRect(0, 0, 512, 512);
  bkB.fillStyle = '#3c3c3c';
  bkB.fillRect(0, 0, 512, 512);
  const rowH = 32;
  const brickW = 64;
  for (let row = 0; row < 512 / rowH; row++) {
    const offset = row % 2 === 0 ? 0 : brickW * 0.5;
    for (let col = -1; col <= 512 / brickW; col++) {
      const bx = col * brickW + offset + 3;
      const by = row * rowH + 3;
      const rTone = Math.round(148 + (bkRand() - 0.5) * 34);
      const gTone = Math.round(80 + (bkRand() - 0.5) * 20);
      const bTone = Math.round(58 + (bkRand() - 0.5) * 16);
      bk.fillStyle = `rgb(${rTone},${gTone},${bTone})`;
      bk.fillRect(bx, by, brickW - 6, rowH - 6);
      const bVal = Math.round(188 + (bkRand() - 0.5) * 36);
      bkB.fillStyle = `rgb(${bVal},${bVal},${bVal})`;
      bkB.fillRect(bx, by, brickW - 6, rowH - 6);
    }
  }
  for (let i = 0; i < 12; i++) {
    const sx = bkRand() * 512;
    const sg = bk.createLinearGradient(0, 0, 0, 220);
    sg.addColorStop(0, 'rgba(42,36,30,0.28)');
    sg.addColorStop(1, 'rgba(42,36,30,0)');
    bk.fillStyle = sg;
    bk.fillRect(sx, 0, 20 + bkRand() * 34, 220);
  }
  const brick = track(configureTex(bkC, maxAniso, 2, 2, true));
  const brickNormal = track(configureTex(heightToNormalCanvas(bkBC, 2.4), maxAniso, 2, 2, false));

  const [mtC, mt] = makeCanvas(256, 256);
  const [mtBC, mtB] = makeCanvas(256, 256);
  const mtRand = seededRand(1212);
  mt.fillStyle = '#9ca3af';
  mt.fillRect(0, 0, 256, 256);
  mtB.fillStyle = '#808080';
  mtB.fillRect(0, 0, 256, 256);
  for (let y = 0; y < 256; y += 2) {
    const v = Math.round((mtRand() - 0.5) * 24);
    mt.fillStyle = `rgb(${156 + v},${163 + v},${175 + v})`;
    mt.fillRect(0, y, 256, 2);
    const bv = 128 + v * 2;
    mtB.fillStyle = `rgb(${bv},${bv},${bv})`;
    mtB.fillRect(0, y, 256, 2);
  }
  const metal = track(configureTex(mtC, maxAniso, 2, 2, true));
  const metalBump = track(configureTex(mtBC, maxAniso, 2, 2, false));

  // 11. Animated Pool Water Normal/Ripple texture
  const [wtC, wt] = makeCanvas(256, 256);
  const wtRand = seededRand(1313);
  wt.fillStyle = '#8080ff';
  wt.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 65; i++) {
    const cx = wtRand() * 256;
    const cy = wtRand() * 256;
    const rad = 12 + wtRand() * 26;
    const g = wt.createRadialGradient(cx, cy, 2, cx, cy, rad);
    g.addColorStop(0, 'rgba(170,190,255,0.45)');
    g.addColorStop(1, 'rgba(128,128,255,0)');
    wt.fillStyle = g;
    wt.beginPath();
    wt.arc(cx, cy, rad, 0, Math.PI * 2);
    wt.fill();
  }
  const waterNormal = track(configureTex(wtC, maxAniso, 3, 2, false));

  // 12. High-detail Weathered Indian Building Facades (512x1024, 6 styles + normal + emissive + bump)
  const buildingAlbedo: THREE.CanvasTexture[] = [];
  const buildingEmissive: THREE.CanvasTexture[] = [];
  const buildingBump: THREE.CanvasTexture[] = [];
  const buildingNormal: THREE.CanvasTexture[] = [];
  const palettes = [
    { wall: '#4a5a68', trim: '#2b3642', win: '#6f9cb8', lit: '#ffd791', style: 'glass', hasGrill: false },
    { wall: '#d6c1a3', trim: '#9c8364', win: '#2a3946', lit: '#ffc970', style: 'apt', hasGrill: true },
    { wall: '#a85c44', trim: '#733827', win: '#263340', lit: '#ffd080', style: 'brick', hasGrill: true },
    { wall: '#d9d2c5', trim: '#8a8275', win: '#314354', lit: '#ffe3a8', style: 'modern', hasGrill: false },
    { wall: '#c7a474', trim: '#876944', win: '#2b333b', lit: '#ffcb74', style: 'heritage', hasGrill: true },
    { wall: '#666b6f', trim: '#3b4045', win: '#6d8394', lit: '#ffe19e', style: 'concrete', hasGrill: false },
  ];

  palettes.forEach((p, pi) => {
    const bRand = seededRand(2000 + pi * 77);
    const [aC, a] = makeCanvas(512, 1024);
    const [eC, e] = makeCanvas(512, 1024);
    const [bmC, bm] = makeCanvas(512, 1024);
    a.fillStyle = p.wall;
    a.fillRect(0, 0, 512, 1024);
    e.fillStyle = '#000000';
    e.fillRect(0, 0, 512, 1024);
    bm.fillStyle = '#b8b8b8';
    bm.fillRect(0, 0, 512, 1024);

    // Subtle material texture base (brick courses for brick style, plaster/concrete mottling for others)
    if (p.style === 'brick') {
      a.fillStyle = 'rgba(180,168,150,0.45)';
      for (let y = 0; y < 1024; y += 16) a.fillRect(0, y, 512, 2);
      for (let row = 0; row < 64; row++) {
        const off = row % 2 === 0 ? 0 : 18;
        for (let x = -18; x < 512; x += 36) {
          a.fillStyle = bRand() > 0.5 ? 'rgba(92,38,24,0.22)' : 'rgba(188,108,74,0.16)';
          a.fillRect(x + off + 2, row * 16 + 2, 32, 12);
          bm.fillStyle = bRand() > 0.5 ? '#c6c6c6' : '#a8a8a8';
          bm.fillRect(x + off + 2, row * 16 + 2, 32, 12);
        }
      }
    } else {
      for (let i = 0; i < 2200; i++) {
        a.fillStyle = bRand() > 0.5 ? 'rgba(255,248,232,0.045)' : 'rgba(26,20,14,0.055)';
        a.fillRect(bRand() * 512, bRand() * 1024, 6, 6);
      }
    }

    // Monsoon water-stain streaks & weathered peeling paint patches on non-glass walls
    if (p.style !== 'glass') {
      for (let s = 0; s < 16; s++) {
        const sx = bRand() * 512;
        const sw = 12 + bRand() * 34;
        const sg = a.createLinearGradient(0, 0, 0, 260 + bRand() * 240);
        sg.addColorStop(0, 'rgba(48,40,32,0.28)');
        sg.addColorStop(1, 'rgba(48,40,32,0)');
        a.fillStyle = sg;
        a.fillRect(sx, 0, sw, 460);
      }
      for (let pp = 0; pp < 10; pp++) {
        const px = bRand() * 440;
        const py = bRand() * 900;
        const pw = 22 + bRand() * 54;
        const ph = 18 + bRand() * 38;
        a.fillStyle = 'rgba(130,118,104,0.34)';
        a.beginPath();
        a.ellipse(px, py, pw * 0.5, ph * 0.45, bRand() * 0.5, 0, Math.PI * 2);
        a.fill();
        bm.fillStyle = '#848484';
        bm.beginPath();
        bm.ellipse(px, py, pw * 0.5, ph * 0.45, 0, 0, Math.PI * 2);
        bm.fill();
      }
    }

    // Bottom grime band rising from street splash
    const grime = a.createLinearGradient(0, 820, 0, 1024);
    grime.addColorStop(0, 'rgba(42,36,28,0)');
    grime.addColorStop(1, 'rgba(42,36,28,0.42)');
    a.fillStyle = grime;
    a.fillRect(0, 820, 512, 204);

    const cols = p.style === 'glass' ? 6 : 4;
    const rows = p.style === 'glass' ? 14 : 10;
    const padX = p.style === 'glass' ? 10 : 28;
    const padY = p.style === 'glass' ? 10 : 26;
    const cw = (512 - padX * (cols + 1)) / cols;
    const ch = (1024 - padY * (rows + 1)) / rows;

    for (let r = 0; r < rows; r++) {
      const floorY = r * (ch + padY) + padY - 10;
      // Floor slab ledge + bump extrusion
      a.fillStyle = p.trim;
      a.fillRect(0, floorY, 512, p.style === 'apt' || p.style === 'heritage' ? 11 : 6);
      // Soft overhang shadow underneath slab
      a.fillStyle = 'rgba(18,16,14,0.28)';
      a.fillRect(0, floorY + (p.style === 'apt' || p.style === 'heritage' ? 11 : 6), 512, 7);
      bm.fillStyle = '#f2f2f2';
      bm.fillRect(0, floorY, 512, 10);

      for (let c = 0; c < cols; c++) {
        const wx = padX + c * (cw + padX);
        const wy = padY + r * (ch + padY);
        const isLit = bRand() > (p.style === 'glass' ? 0.52 : 0.44);

        // Chajja / concrete rain hood above Indian windows
        if (p.style !== 'glass') {
          a.fillStyle = p.trim;
          a.fillRect(wx - 6, wy - 8, cw + 12, 6);
          bm.fillStyle = '#f5f5f5';
          bm.fillRect(wx - 6, wy - 8, cw + 12, 6);
        }

        // Recessed dark window frame & deep reveal shadow
        a.fillStyle = '#1d1c1a';
        a.fillRect(wx - 4, wy - 4, cw + 8, ch + 8);
        a.fillStyle = 'rgba(10,12,16,0.48)';
        a.fillRect(wx, wy, cw, 6); // top interior reveal shadow
        bm.fillStyle = '#303030';
        bm.fillRect(wx, wy, cw, ch);

        // Reflective sky-gradient glass pane
        const wg = a.createLinearGradient(wx, wy, wx, wy + ch);
        wg.addColorStop(0, p.win);
        wg.addColorStop(0.55, '#2b3e50');
        wg.addColorStop(1, '#18212b');
        a.fillStyle = wg;
        a.fillRect(wx, wy, cw, ch);

        // Subtle interior curtain / blind silhouette on half of windows
        if (bRand() > 0.5) {
          a.fillStyle = 'rgba(214,192,160,0.16)';
          a.fillRect(wx, wy, cw * (0.28 + bRand() * 0.25), ch);
        }

        // Window mullion bars + protruding sill
        a.fillStyle = p.trim;
        a.fillRect(wx + cw * 0.5 - 1.5, wy, 3, ch);
        a.fillRect(wx, wy + ch * 0.52, cw, 2.5);
        a.fillRect(wx - 5, wy + ch + 1, cw + 10, 5);
        bm.fillStyle = '#ececec';
        bm.fillRect(wx - 5, wy + ch + 1, cw + 10, 5);

        // Classic Indian iron security grills
        if (p.hasGrill) {
          a.strokeStyle = 'rgba(28,28,30,0.72)';
          a.lineWidth = 1.6;
          for (let gy = wy + 10; gy < wy + ch - 4; gy += 10) {
            a.beginPath();
            a.moveTo(wx + 2, gy);
            a.lineTo(wx + cw - 2, gy);
            a.stroke();
          }
          a.beginPath();
          a.moveTo(wx + cw * 0.25, wy + 2);
          a.lineTo(wx + cw * 0.25, wy + ch - 2);
          a.moveTo(wx + cw * 0.75, wy + 2);
          a.lineTo(wx + cw * 0.75, wy + ch - 2);
          a.stroke();
        }

        // Specular diagonal glass reflection streak
        a.fillStyle = 'rgba(255,250,235,0.2)';
        a.beginPath();
        a.moveTo(wx + 4, wy + 2);
        a.lineTo(wx + cw * 0.44, wy + 2);
        a.lineTo(wx + cw * 0.16, wy + ch - 2);
        a.lineTo(wx + 2, wy + ch - 2);
        a.closePath();
        a.fill();

        // Indian apartment balcony railing & AC outdoor unit box
        if ((p.style === 'apt' || p.style === 'heritage') && r < rows - 1 && bRand() > 0.35) {
          a.fillStyle = '#3f3d3b';
          a.fillRect(wx - 4, wy + ch - 12, cw + 8, 12);
          if (bRand() > 0.52) {
            a.fillStyle = '#dcd7cc';
            a.fillRect(wx + cw + 4, wy + ch * 0.4, 14, 12);
            a.fillStyle = '#303236';
            a.beginPath();
            a.arc(wx + cw + 10, wy + ch * 0.4 + 6, 3.8, 0, Math.PI * 2);
            a.fill();
          }
        }

        // Warm cozy night light glow on subset of windows (masked cleanly inside mullions)
        if (isLit) {
          e.fillStyle = bRand() > 0.2 ? p.lit : '#ffba66';
          e.globalAlpha = 0.52 + bRand() * 0.46;
          e.fillRect(wx + 3, wy + 3, cw * 0.5 - 4.5, ch * 0.52 - 4);
          e.fillRect(wx + cw * 0.5 + 1.5, wy + 3, cw * 0.5 - 4.5, ch * 0.52 - 4);
          e.fillRect(wx + 3, wy + ch * 0.52 + 2, cw * 0.5 - 4.5, ch * 0.48 - 5);
          e.fillRect(wx + cw * 0.5 + 1.5, wy + ch * 0.52 + 2, cw * 0.5 - 4.5, ch * 0.48 - 5);
          e.globalAlpha = 1;
        }
      }
    }
    // Weathered ground-floor shopfront band & rolling shutter lines
    a.fillStyle = '#252629';
    a.fillRect(0, 932, 512, 92);
    a.strokeStyle = 'rgba(255,255,255,0.08)';
    a.lineWidth = 2;
    for (let sy = 942; sy < 1020; sy += 8) {
      a.beginPath();
      a.moveTo(0, sy);
      a.lineTo(512, sy);
      a.stroke();
    }
    a.fillStyle = p.style === 'brick' || p.style === 'heritage' ? '#c98836' : '#8c9ea8';
    a.fillRect(0, 922, 512, 10);

    buildingAlbedo.push(track(configureTex(aC, maxAniso, 1, 1, true)));
    buildingEmissive.push(track(configureTex(eC, maxAniso, 1, 1, true)));
    buildingBump.push(track(configureTex(bmC, maxAniso, 1, 1, false)));
    buildingNormal.push(track(configureTex(heightToNormalCanvas(bmC, 2.6), maxAniso, 1, 1, false)));
  });

  // 13. Soft radial contact shadow
  const [shC, sh] = makeCanvas(256, 256);
  const grad = sh.createRadialGradient(128, 128, 18, 128, 128, 120);
  grad.addColorStop(0, 'rgba(0,0,0,0.72)');
  grad.addColorStop(0.5, 'rgba(0,0,0,0.34)');
  grad.addColorStop(1, 'rgba(0,0,0,0)');
  sh.fillStyle = grad;
  sh.fillRect(0, 0, 256, 256);
  const contactShadow = track(new THREE.CanvasTexture(shC));

  // 14. Jump ramp chevron stripes
  const [rmC, rm] = makeCanvas(512, 512);
  rm.fillStyle = '#272a30';
  rm.fillRect(0, 0, 512, 512);
  rm.fillStyle = '#f59e0b';
  for (let y = 0; y < 512; y += 128) {
    rm.beginPath();
    rm.moveTo(48, y + 108);
    rm.lineTo(256, y + 20);
    rm.lineTo(464, y + 108);
    rm.lineTo(464, y + 72);
    rm.lineTo(256, y - 12);
    rm.lineTo(48, y + 72);
    rm.closePath();
    rm.fill();
  }
  const rampStripes = track(configureTex(rmC, maxAniso, 1, 2, true));

  // 15. Classic Indian truck rear panel
  const [trC, tr] = makeCanvas(512, 384);
  tr.fillStyle = '#d97706';
  tr.fillRect(0, 0, 512, 384);
  tr.strokeStyle = '#7f1d1d';
  tr.lineWidth = 20;
  tr.strokeRect(16, 16, 480, 352);
  tr.fillStyle = '#15803d';
  tr.fillRect(40, 40, 432, 92);
  tr.fillStyle = '#fef08a';
  tr.font = 'bold 54px sans-serif';
  tr.textAlign = 'center';
  tr.fillText('HORN OK PLEASE', 256, 102);
  tr.fillStyle = '#fef3c7';
  tr.font = 'bold 42px sans-serif';
  tr.fillText('ALL INDIA PERMIT', 256, 212);
  tr.fillStyle = '#1e3a8a';
  tr.fillRect(84, 256, 344, 68);
  tr.fillStyle = '#fbbf24';
  tr.font = 'bold 34px sans-serif';
  tr.fillText('USE DIPPER AT NIGHT', 256, 302);
  const truckBackSign = track(new THREE.CanvasTexture(trC));
  truckBackSign.colorSpace = THREE.SRGBColorSpace;
  truckBackSign.anisotropy = maxAniso;

  const createSignTexture = (title: string, subtitle: string, bg: string, fg: string, accent = '#f59e0b') => {
    const [sc, s] = makeCanvas(512, 160);
    s.fillStyle = bg;
    s.fillRect(0, 0, 512, 160);
    s.strokeStyle = accent;
    s.lineWidth = 8;
    s.strokeRect(6, 6, 500, 148);
    s.fillStyle = fg;
    s.font = 'bold 44px sans-serif';
    s.textAlign = 'center';
    s.textBaseline = 'middle';
    s.fillText(title, 256, 64);
    s.fillStyle = accent;
    s.font = 'bold 23px sans-serif';
    s.fillText(subtitle, 256, 118);
    const tex = track(new THREE.CanvasTexture(sc));
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = maxAniso;
    tex.needsUpdate = true;
    return tex;
  };

  return {
    cityRoad,
    cityRoadBump,
    cityRoadNormal,
    cityRoadRoughness,
    highwayRoad,
    highwayRoadBump,
    highwayRoadNormal,
    highwayRoadRoughness,
    dirtRoad,
    sandRoad,
    asphaltBump,
    concrete,
    concreteBump,
    concreteNormal,
    marble,
    marbleBump,
    wood,
    woodBump,
    grass,
    grassBump,
    soil,
    sand,
    stucco,
    stuccoBump,
    stuccoNormal,
    brick,
    brickNormal,
    metal,
    metalBump,
    waterNormal,
    buildingAlbedo,
    buildingEmissive,
    buildingBump,
    buildingNormal,
    contactShadow,
    rampStripes,
    truckBackSign,
    createSignTexture,
    dispose: () => all.forEach((t) => t.dispose()),
  };
}
