import * as THREE from 'three';
import type { CharacterRig } from './characterBuilder';
import type { CharacterDef, OutfitDef } from './types';

function seededNoise(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function makeCanvasTexture(
  width: number,
  height: number,
  draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void,
  isColor = true
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;
  draw(ctx, width, height);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Generates distressed black biker leather with subtle pebble grain, stitched seams,
 * and optional silver/bone-white winged skull emblem across the upper back.
 */
function createLeatherTextures(withBackSkull: boolean): { map: THREE.CanvasTexture; bump: THREE.CanvasTexture } {
  const map = makeCanvasTexture(512, 512, (ctx, w, h) => {
    const rng = seededNoise(withBackSkull ? 401 : 109);
    ctx.fillStyle = '#1b1b1f';
    ctx.fillRect(0, 0, w, h);

    // Subtle leather scuff & sheen patches
    for (let i = 0; i < 42; i++) {
      const x = rng() * w;
      const y = rng() * h;
      const r = 24 + rng() * 88;
      const g = ctx.createRadialGradient(x, y, 2, x, y, r);
      const tone = Math.floor(24 + rng() * 28);
      g.addColorStop(0, `rgba(${tone},${tone},${tone + 3},0.28)`);
      g.addColorStop(1, 'rgba(20,20,24,0)');
      ctx.fillStyle = g;
      ctx.fillRect(x - r, y - r, r * 2, r * 2);
    }

    // Fine pebble grain & micro creases
    for (let i = 0; i < 2400; i++) {
      const x = rng() * w;
      const y = rng() * h;
      const v = Math.floor(18 + rng() * 44);
      ctx.fillStyle = `rgba(${v},${v},${v + 2},0.22)`;
      ctx.fillRect(x, y, 2, 2);
    }

    ctx.strokeStyle = 'rgba(72,72,78,0.28)';
    ctx.lineWidth = 1.6;
    for (let i = 0; i < 28; i++) {
      const x = rng() * w;
      const y = rng() * h;
      const len = 24 + rng() * 72;
      const ang = (rng() - 0.5) * 0.9;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.quadraticCurveTo(x + Math.cos(ang) * len * 0.5, y + Math.sin(ang) * len * 0.5 + (rng() - 0.5) * 14, x + Math.cos(ang) * len, y + Math.sin(ang) * len);
      ctx.stroke();
    }

    // Panel seam lines & double top-stitching
    ctx.strokeStyle = 'rgba(12,12,14,0.85)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(w * 0.14, 0);
    ctx.lineTo(w * 0.2, h);
    ctx.moveTo(w * 0.86, 0);
    ctx.lineTo(w * 0.8, h);
    ctx.moveTo(0, h * 0.28);
    ctx.lineTo(w, h * 0.28);
    ctx.stroke();

    ctx.save();
    ctx.strokeStyle = 'rgba(155,155,165,0.25)';
    ctx.lineWidth = 1.4;
    ctx.setLineDash([5, 5]);
    ctx.beginPath();
    ctx.moveTo(w * 0.15, 0);
    ctx.lineTo(w * 0.21, h);
    ctx.moveTo(w * 0.85, 0);
    ctx.lineTo(w * 0.79, h);
    ctx.stroke();
    ctx.restore();

    if (withBackSkull) {
      drawWingedSkullEmblem(ctx, w * 0.5, h * 0.44, 1.0);
    }
  });

  const bump = makeCanvasTexture(
    256,
    256,
    (ctx, w, h) => {
      const rng = seededNoise(777);
      ctx.fillStyle = '#808080';
      ctx.fillRect(0, 0, w, h);
      for (let i = 0; i < 3200; i++) {
        const v = Math.floor(96 + rng() * 64);
        ctx.fillStyle = `rgb(${v},${v},${v})`;
        ctx.fillRect(rng() * w, rng() * h, 2, 2);
      }
      ctx.strokeStyle = '#555555';
      ctx.lineWidth = 2;
      for (let i = 0; i < 18; i++) {
        const x = rng() * w;
        const y = rng() * h;
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x + (rng() - 0.5) * 48, y + (rng() - 0.5) * 32);
        ctx.stroke();
      }
    },
    false
  );

  return { map, bump };
}

function drawWingedSkullEmblem(ctx: CanvasRenderingContext2D, cx: number, cy: number, s: number): void {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(s, s);

  // Subtle distressed bone-silver glow behind emblem
  const halo = ctx.createRadialGradient(0, -10, 14, 0, -10, 165);
  halo.addColorStop(0, 'rgba(214,211,205,0.12)');
  halo.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = halo;
  ctx.beginPath();
  ctx.arc(0, -10, 165, 0, Math.PI * 2);
  ctx.fill();

  const drawWing = (dir: -1 | 1) => {
    ctx.save();
    ctx.scale(dir, 1);

    // Outer primary feathers fanning upward & outward
    const featherData: Array<[number, number, number, number, number]> = [
      [34, -4, 178, -96, 20],
      [36, 6, 172, -62, 18],
      [35, 16, 160, -32, 17],
      [32, 26, 142, -6, 16],
      [28, 36, 120, 18, 15],
      [24, 46, 98, 38, 13],
      [20, 56, 78, 56, 12],
      [16, 64, 58, 72, 10],
    ];

    for (let i = 0; i < featherData.length; i++) {
      const [sx, sy, ex, ey, th] = featherData[i];
      ctx.fillStyle = i % 2 === 0 ? '#d8d5ce' : '#bab7b0';
      ctx.strokeStyle = '#1f1f22';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.quadraticCurveTo((sx + ex) * 0.55, sy - 22 + i * 4, ex, ey);
      ctx.quadraticCurveTo((sx + ex) * 0.58, (sy + ey) * 0.5 + th, sx + 4, sy + th * 0.72);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Feather shaft accent
      ctx.strokeStyle = 'rgba(30,30,34,0.6)';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(sx + 6, sy + 5);
      ctx.quadraticCurveTo((sx + ex) * 0.5, (sy + ey) * 0.5 - 4, ex - 10, ey + 5);
      ctx.stroke();
    }

    // Upper shoulder covert feathers
    ctx.fillStyle = '#e5e2db';
    ctx.strokeStyle = '#1b1b1e';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(30, -10);
    ctx.quadraticCurveTo(78, -56, 118, -52);
    ctx.quadraticCurveTo(88, -22, 42, 14);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Small decorative lower bone flourish
    ctx.strokeStyle = '#ccc9c2';
    ctx.lineWidth = 5;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(20, 74);
    ctx.quadraticCurveTo(44, 90, 62, 108);
    ctx.stroke();

    ctx.restore();
  };

  drawWing(-1);
  drawWing(1);

  // Central crossed bones behind skull jaw
  ctx.strokeStyle = '#cfccc5';
  ctx.lineWidth = 10;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-48, 86);
  ctx.lineTo(48, 42);
  ctx.moveTo(48, 86);
  ctx.lineTo(-48, 42);
  ctx.stroke();

  // Skull cranium silhouette
  ctx.fillStyle = '#e2dfd8';
  ctx.strokeStyle = '#161619';
  ctx.lineWidth = 3.2;
  ctx.beginPath();
  ctx.moveTo(0, -68);
  ctx.bezierCurveTo(46, -68, 56, -24, 48, 12);
  ctx.bezierCurveTo(44, 28, 34, 34, 30, 44);
  ctx.lineTo(26, 68);
  ctx.quadraticCurveTo(0, 78, -26, 68);
  ctx.lineTo(-30, 44);
  ctx.bezierCurveTo(-34, 34, -44, 28, -48, 12);
  ctx.bezierCurveTo(-56, -24, -46, -68, 0, -68);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Subtle shading across cheekbones & temples
  ctx.fillStyle = 'rgba(72,70,68,0.28)';
  ctx.beginPath();
  ctx.ellipse(-28, 18, 12, 18, 0.3, 0, Math.PI * 2);
  ctx.ellipse(28, 18, 12, 18, -0.3, 0, Math.PI * 2);
  ctx.fill();

  // Hollow eye sockets
  ctx.fillStyle = '#18181b';
  ctx.beginPath();
  ctx.ellipse(-18, -4, 14, 12, 0.18, 0, Math.PI * 2);
  ctx.ellipse(18, -4, 14, 12, -0.18, 0, Math.PI * 2);
  ctx.fill();

  // Fierce brow ridge crease
  ctx.strokeStyle = '#1f1f22';
  ctx.lineWidth = 3.5;
  ctx.beginPath();
  ctx.moveTo(-36, -16);
  ctx.quadraticCurveTo(0, -6, 36, -16);
  ctx.stroke();

  // Inverted heart nasal cavity
  ctx.fillStyle = '#18181b';
  ctx.beginPath();
  ctx.moveTo(0, 8);
  ctx.lineTo(-8, 28);
  ctx.lineTo(-1, 24);
  ctx.lineTo(1, 24);
  ctx.lineTo(8, 28);
  ctx.closePath();
  ctx.fill();

  // Teeth row
  ctx.strokeStyle = '#1b1b1e';
  ctx.lineWidth = 2.6;
  ctx.beginPath();
  ctx.moveTo(-22, 48);
  ctx.lineTo(22, 48);
  for (let x = -18; x <= 18; x += 9) {
    ctx.moveTo(x, 38);
    ctx.lineTo(x, 62);
  }
  ctx.stroke();

  // Light distress scratches across emblem so it reads screen-printed on leather
  const rng = seededNoise(999);
  ctx.strokeStyle = 'rgba(27,27,31,0.42)';
  ctx.lineWidth = 1.6;
  for (let i = 0; i < 45; i++) {
    const x = -160 + rng() * 320;
    const y = -80 + rng() * 170;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + (rng() - 0.5) * 28, y + (rng() - 0.5) * 14);
    ctx.stroke();
  }

  ctx.restore();
}

/**
 * Generates distressed charcoal/black slim jeans with diagonal twill weave,
 * thigh fades, knee creasing, and torn knee distress marks.
 */
function createDistressedJeansTexture(withKneeRip: boolean): THREE.CanvasTexture {
  return makeCanvasTexture(256, 256, (ctx, w, h) => {
    const rng = seededNoise(withKneeRip ? 512 : 213);
    ctx.fillStyle = '#252529';
    ctx.fillRect(0, 0, w, h);

    // Diagonal denim twill texture
    ctx.strokeStyle = 'rgba(65,65,72,0.16)';
    ctx.lineWidth = 1;
    for (let x = -h; x < w + h; x += 4) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x + h * 0.55, h);
      ctx.stroke();
    }

    // Faded grey thigh wash
    const wash = ctx.createRadialGradient(w * 0.5, h * 0.45, 16, w * 0.5, h * 0.45, 118);
    wash.addColorStop(0, 'rgba(98,98,104,0.34)');
    wash.addColorStop(1, 'rgba(30,30,34,0)');
    ctx.fillStyle = wash;
    ctx.fillRect(0, 0, w, h);

    // Horizontal crease whiskers
    ctx.strokeStyle = 'rgba(130,130,138,0.22)';
    ctx.lineWidth = 2;
    for (let i = 0; i < 12; i++) {
      const y = h * 0.25 + rng() * h * 0.5;
      ctx.beginPath();
      ctx.moveTo(w * 0.15, y);
      ctx.quadraticCurveTo(w * 0.5, y + (rng() - 0.5) * 14, w * 0.85, y + (rng() - 0.5) * 8);
      ctx.stroke();
    }

    // Subtle fabric speckle
    for (let i = 0; i < 900; i++) {
      const v = Math.floor(28 + rng() * 52);
      ctx.fillStyle = `rgba(${v},${v},${v + 2},0.2)`;
      ctx.fillRect(rng() * w, rng() * h, 2, 1);
    }

    if (withKneeRip) {
      // Torn knee distress exposing warm skin & frayed white denim threads
      ctx.save();
      ctx.translate(w * 0.5, h * 0.72);
      ctx.fillStyle = '#9c7051';
      ctx.beginPath();
      ctx.ellipse(0, 0, 26, 12, -0.08, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = '#d4d4d8';
      ctx.lineWidth = 1.6;
      for (let i = -20; i <= 20; i += 4) {
        ctx.beginPath();
        ctx.moveTo(i, -11);
        ctx.lineTo(i + (rng() - 0.5) * 3, 11);
        ctx.stroke();
      }
      ctx.strokeStyle = '#18181b';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.ellipse(0, 0, 28, 13, -0.08, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
  });
}

/**
 * Generates Arjun's warm olive face texture with groomed dark stubble/beard,
 * subtle cheek scar, and natural skin shading.
 */
function createRightForearmTattooTexture(baseSkin: string): THREE.CanvasTexture {
  return makeCanvasTexture(256, 256, (ctx, w, h) => {
    ctx.fillStyle = baseSkin;
    ctx.fillRect(0, 0, w, h);

    // Subtle forearm skin mottling
    const rng = seededNoise(333);
    for (let i = 0; i < 400; i++) {
      ctx.fillStyle = rng() > 0.5 ? 'rgba(255,220,190,0.06)' : 'rgba(60,36,20,0.07)';
      ctx.fillRect(rng() * w, rng() * h, 4, 4);
    }

    // Black tribal/geometric wrist & lower forearm band tattoo
    ctx.strokeStyle = 'rgba(22,22,26,0.72)';
    ctx.fillStyle = 'rgba(22,22,26,0.62)';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(0, h * 0.72);
    ctx.lineTo(w, h * 0.72);
    ctx.moveTo(0, h * 0.8);
    ctx.lineTo(w, h * 0.8);
    ctx.stroke();

    for (let x = 0; x < w; x += 32) {
      ctx.beginPath();
      ctx.moveTo(x, h * 0.72);
      ctx.lineTo(x + 16, h * 0.54);
      ctx.lineTo(x + 32, h * 0.72);
      ctx.closePath();
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(x + 16, h * 0.66, 3.5, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.lineWidth = 3;
    for (let x = 8; x < w; x += 24) {
      ctx.beginPath();
      ctx.moveTo(x, h * 0.8);
      ctx.lineTo(x + 12, h * 0.9);
      ctx.stroke();
    }
  });
}

function createBootTexture(): THREE.CanvasTexture {
  return makeCanvasTexture(256, 256, (ctx, w, h) => {
    const rng = seededNoise(606);
    ctx.fillStyle = '#18181b';
    ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 650; i++) {
      const v = Math.floor(20 + rng() * 32);
      ctx.fillStyle = `rgba(${v},${v},${v},0.35)`;
      ctx.fillRect(rng() * w, rng() * h, 3, 2);
    }
    // Crossed boot lace bars
    ctx.strokeStyle = '#3f3f46';
    ctx.lineWidth = 3;
    for (let y = 40; y < 175; y += 22) {
      ctx.beginPath();
      ctx.moveTo(w * 0.3, y);
      ctx.lineTo(w * 0.7, y + 10);
      ctx.moveTo(w * 0.7, y);
      ctx.lineTo(w * 0.3, y + 10);
      ctx.stroke();
    }
  });
}

/**
 * Builds the bespoke Arjun Malhotra 3D protagonist model matching the user's
 * character design sheet (Indian Underworld: Rise of the Gangster).
 * Faces -Z, height ~1.80m (5'11"), grounded cleanly at y = 0.
 */
export function buildArjunMalhotraRig(
  char: CharacterDef,
  outfit: OutfitDef,
  shadowTex?: THREE.Texture
): CharacterRig {
  const root = new THREE.Group();
  root.name = 'ArjunMalhotraRoot';
  const bodyPivot = new THREE.Group();
  bodyPivot.name = 'ArjunBodyPivot';
  root.add(bodyPivot);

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
  const tt = <T extends THREE.Texture>(t: T): T => {
    ownTex.push(t);
    return t;
  };

  // Textures
  const leatherFront = createLeatherTextures(false);
  const leatherBack = createLeatherTextures(true);
  tt(leatherFront.map);
  tt(leatherFront.bump);
  tt(leatherBack.map);
  tt(leatherBack.bump);
  const jeansRightTex = tt(createDistressedJeansTexture(true));
  const jeansLeftTex = tt(createDistressedJeansTexture(false));
  const tattooTex = tt(createRightForearmTattooTexture(char.skinColor));
  const bootTex = tt(createBootTexture());

  // Core PBR Materials (distinct roughness & metalness variation between materials)
  const skinMat = tm(new THREE.MeshStandardMaterial({ color: char.skinColor, roughness: 0.58, metalness: 0.03 }));
  const tattooSkinMat = tm(new THREE.MeshStandardMaterial({ map: tattooTex, roughness: 0.58, metalness: 0.03 }));
  const hairMat = tm(new THREE.MeshStandardMaterial({ color: char.hairColor, roughness: 0.86, metalness: 0.06 }));
  const beardMat = tm(new THREE.MeshStandardMaterial({ color: '#1b1817', roughness: 0.9, metalness: 0.02 }));
  const teeMat = tm(new THREE.MeshStandardMaterial({ color: '#141417', roughness: 0.88, metalness: 0.02 }));
  const jacketMat = tm(
    new THREE.MeshStandardMaterial({
      color: '#ffffff',
      map: leatherFront.map,
      bumpMap: leatherFront.bump,
      bumpScale: 0.018,
      roughness: 0.44,
      metalness: 0.14,
    })
  );
  const jacketBackMat = tm(
    new THREE.MeshStandardMaterial({
      color: '#ffffff',
      map: leatherBack.map,
      bumpMap: leatherBack.bump,
      bumpScale: 0.018,
      roughness: 0.44,
      metalness: 0.14,
    })
  );
  const jeansRightMat = tm(
    new THREE.MeshStandardMaterial({
      color: '#ffffff',
      map: jeansRightTex,
      roughness: 0.86,
      metalness: 0.03,
    })
  );
  const jeansLeftMat = tm(
    new THREE.MeshStandardMaterial({
      color: '#ffffff',
      map: jeansLeftTex,
      roughness: 0.86,
      metalness: 0.03,
    })
  );
  const silverMat = tm(new THREE.MeshStandardMaterial({ color: '#d4d8df', roughness: 0.2, metalness: 0.92 }));
  const darkMetalMat = tm(new THREE.MeshStandardMaterial({ color: '#27272a', roughness: 0.34, metalness: 0.82 }));
  const beltLeatherMat = tm(new THREE.MeshStandardMaterial({ color: '#141416', roughness: 0.46, metalness: 0.12 }));
  const bootLeatherMat = tm(new THREE.MeshStandardMaterial({ map: bootTex, roughness: 0.56, metalness: 0.12 }));
  const bootSoleMat = tm(new THREE.MeshStandardMaterial({ color: '#9ca3af', roughness: 0.84, metalness: 0.04 }));
  const scleraMat = tm(new THREE.MeshStandardMaterial({ color: '#f1f5f9', roughness: 0.28 }));
  const irisMat = tm(new THREE.MeshStandardMaterial({ color: '#261710', roughness: 0.16 }));
  const lipMat = tm(new THREE.MeshStandardMaterial({ color: '#7e483c', roughness: 0.66 }));
  const watchDialMat = tm(new THREE.MeshStandardMaterial({ color: '#0f172a', roughness: 0.14, metalness: 0.78 }));
  const scarMat = tm(new THREE.MeshStandardMaterial({ color: '#9c6c51', roughness: 0.72 }));

  // Keep reference to outfit tint when switching away from default street jacket
  const isDefaultJacket = () => outfit.id === 'street_default';
  const applyJacketTint = (hex?: string) => {
    if (!hex) return;
    const isDarkStreet = hex.toLowerCase() === '#1e293b' || hex.toLowerCase() === '#1b1b1e' || hex.toLowerCase() === '#17171a';
    if (isDarkStreet) {
      jacketMat.color.set('#ffffff');
      jacketBackMat.color.set('#ffffff');
    } else {
      jacketMat.color.set(hex);
      jacketBackMat.color.set(hex);
    }
  };
  const applyJeansTint = (hex?: string) => {
    if (!hex) return;
    const isDarkJeans = hex.toLowerCase() === '#0f172a' || hex.toLowerCase() === '#26262a' || hex.toLowerCase() === '#18181b';
    if (isDarkJeans) {
      jeansRightMat.color.set('#ffffff');
      jeansLeftMat.color.set('#ffffff');
    } else {
      jeansRightMat.color.set(hex);
      jeansLeftMat.color.set(hex);
    }
  };
  if (!isDefaultJacket()) {
    applyJacketTint(outfit.shirtColor);
    applyJeansTint(outfit.pantsColor);
  }

  // ==================== TORSO (Inner black tee + open leather biker jacket) ====================
  const torso = new THREE.Mesh(tg(new THREE.CylinderGeometry(0.228, 0.176, 0.56, 16)), teeMat);
  torso.name = 'TorsoTee';
  torso.scale.set(1.07, 1, 0.64);
  torso.position.y = 1.16;
  torso.castShadow = true;
  torso.receiveShadow = true;
  bodyPivot.add(torso);

  // Inner crew-neck hem peeking at bottom
  const teeScoop = new THREE.Mesh(tg(new THREE.TorusGeometry(0.088, 0.015, 6, 14)), teeMat);
  teeScoop.rotation.x = Math.PI * 0.56;
  teeScoop.position.set(0, 0.255, -0.055);
  torso.add(teeScoop);

  // Open jacket LEFT & RIGHT front panels (showing black tee down the center!)
  for (const sx of [-1, 1]) {
    const panel = new THREE.Mesh(tg(new THREE.BoxGeometry(0.165, 0.54, 0.11)), jacketMat);
    panel.position.set(sx * 0.132, 0.01, -0.07);
    panel.rotation.y = sx * -0.18;
    panel.castShadow = true;
    panel.receiveShadow = true;
    torso.add(panel);

    // Side rib wrap connecting front panel cleanly to back shell
    const sideWrap = new THREE.Mesh(tg(new THREE.BoxGeometry(0.07, 0.53, 0.21)), jacketMat);
    sideWrap.position.set(sx * 0.195, 0.01, 0.025);
    sideWrap.castShadow = true;
    torso.add(sideWrap);

    // Wide popped biker lapel folding outward
    const lapel = new THREE.Mesh(tg(new THREE.BoxGeometry(0.095, 0.2, 0.028)), jacketMat);
    lapel.position.set(sx * 0.095, 0.195, -0.132);
    lapel.rotation.set(-0.18, sx * -0.35, sx * -0.26);
    torso.add(lapel);

    // Silver front vertical zipper track on open edges
    const zip = new THREE.Mesh(tg(new THREE.BoxGeometry(0.012, 0.48, 0.016)), silverMat);
    zip.position.set(sx * 0.062, -0.02, -0.133);
    torso.add(zip);

    // Chest pocket flap + silver snap button
    const pocket = new THREE.Mesh(tg(new THREE.BoxGeometry(0.088, 0.036, 0.02)), jacketMat);
    pocket.position.set(sx * 0.138, 0.115, -0.132);
    pocket.rotation.y = sx * -0.18;
    torso.add(pocket);
    const snap = new THREE.Mesh(tg(new THREE.CylinderGeometry(0.008, 0.008, 0.012, 8)), silverMat);
    snap.rotation.x = Math.PI / 2;
    snap.position.set(sx * 0.138, 0.115, -0.142);
    torso.add(snap);

    // Subtle slanted lower side zip accent
    const lowZip = new THREE.Mesh(tg(new THREE.BoxGeometry(0.068, 0.012, 0.014)), silverMat);
    lowZip.position.set(sx * 0.155, -0.11, -0.128);
    lowZip.rotation.z = sx * 0.35;
    torso.add(lowZip);
  }

  // Jacket BACK panel with crisp WINGED SKULL emblem CanvasTexture strictly on outer +Z face
  const backShell = new THREE.Mesh(
    tg(new THREE.BoxGeometry(0.415, 0.54, 0.08)),
    [jacketMat, jacketMat, jacketMat, jacketMat, jacketBackMat, jacketMat]
  );
  backShell.name = 'JacketBackWingedSkull';
  backShell.position.set(0, 0.01, 0.098);
  backShell.castShadow = true;
  backShell.receiveShadow = true;
  torso.add(backShell);

  // Subtle curved raised shoulder yoke on jacket back
  const yoke = new THREE.Mesh(tg(new THREE.BoxGeometry(0.425, 0.09, 0.24)), jacketMat);
  yoke.position.set(0, 0.255, 0.01);
  yoke.castShadow = true;
  torso.add(yoke);

  // High popped biker collar around back & sides of neck
  const poppedCollar = new THREE.Mesh(
    tg(new THREE.CylinderGeometry(0.115, 0.108, 0.095, 14, 1, true, Math.PI * 0.15, Math.PI * 1.7)),
    jacketMat
  );
  poppedCollar.position.set(0, 0.295, 0.015);
  torso.add(poppedCollar);

  // Jacket waist hem trim
  const accentStripe = new THREE.Mesh(tg(new THREE.BoxGeometry(0.39, 0.036, 0.245)), darkMetalMat);
  accentStripe.position.set(0, -0.252, 0.008);
  torso.add(accentStripe);

  // Silver CHAIN NECKLACE + small dog-tag pendant draped over the black tee!
  const chainCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.072, 0.275, -0.088),
    new THREE.Vector3(-0.056, 0.155, -0.145),
    new THREE.Vector3(0, 0.112, -0.156),
    new THREE.Vector3(0.056, 0.155, -0.145),
    new THREE.Vector3(0.072, 0.275, -0.088),
  ]);
  const necklace = new THREE.Mesh(tg(new THREE.TubeGeometry(chainCurve, 22, 0.0055, 6, false)), silverMat);
  torso.add(necklace);
  const pendant = new THREE.Mesh(tg(new THREE.BoxGeometry(0.022, 0.036, 0.008)), silverMat);
  pendant.position.set(0, 0.094, -0.157);
  torso.add(pendant);

  // ==================== BELT, BUCKLE & DRAPED WALLET CHAIN ====================
  const belt = new THREE.Mesh(tg(new THREE.CylinderGeometry(0.184, 0.184, 0.058, 16)), beltLeatherMat);
  belt.scale.set(1.06, 1, 0.66);
  belt.position.y = 0.895;
  belt.castShadow = true;
  bodyPivot.add(belt);

  const buckleFrame = new THREE.Mesh(tg(new THREE.BoxGeometry(0.068, 0.052, 0.022)), silverMat);
  buckleFrame.position.set(0, 0.895, -0.13);
  bodyPivot.add(buckleFrame);
  const buckleInner = new THREE.Mesh(tg(new THREE.BoxGeometry(0.044, 0.028, 0.026)), beltLeatherMat);
  buckleInner.position.set(0, 0.895, -0.131);
  bodyPivot.add(buckleInner);

  // Pelvis / upper jeans hip block
  const pelvis = new THREE.Mesh(tg(new THREE.BoxGeometry(0.365, 0.145, 0.22)), jeansLeftMat);
  pelvis.position.y = 0.82;
  pelvis.castShadow = true;
  bodyPivot.add(pelvis);

  // Draped SILVER WALLET CHAIN on left hip (-X) looping from front belt loop to back pocket
  const walletCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.115, 0.875, -0.115),
    new THREE.Vector3(-0.182, 0.745, -0.092),
    new THREE.Vector3(-0.212, 0.675, -0.02),
    new THREE.Vector3(-0.195, 0.715, 0.088),
    new THREE.Vector3(-0.145, 0.805, 0.118),
  ]);
  const walletChain = new THREE.Mesh(tg(new THREE.TubeGeometry(walletCurve, 26, 0.0085, 6, false)), silverMat);
  walletChain.castShadow = true;
  bodyPivot.add(walletChain);

  // ==================== NECK & HEAD (Arjun Malhotra likeness) ====================
  const neck = new THREE.Mesh(tg(new THREE.CylinderGeometry(0.062, 0.072, 0.14, 12)), skinMat);
  neck.position.y = 1.49;
  neck.castShadow = true;
  bodyPivot.add(neck);

  // Sculpted athletic head (strong jaw proportion, facing -Z)
  const head = new THREE.Mesh(tg(new THREE.SphereGeometry(0.15, 20, 16)), skinMat);
  head.name = 'ArjunHead';
  head.scale.set(0.92, 1.12, 0.99);
  head.position.y = 1.675;
  head.castShadow = true;
  bodyPivot.add(head);

  // Strong sculpted jawline / chin block
  const jaw = new THREE.Mesh(tg(new THREE.BoxGeometry(0.16, 0.085, 0.14)), beardMat);
  jaw.position.set(0, -0.082, -0.036);
  jaw.rotation.x = 0.08;
  head.add(jaw);
  const chin = new THREE.Mesh(tg(new THREE.SphereGeometry(0.056, 12, 10)), beardMat);
  chin.scale.set(1.08, 0.85, 0.95);
  chin.position.set(0, -0.118, -0.095);
  head.add(chin);

  // Groomed full beard wrapping cheeks & lower jaw
  const cheekBeard = new THREE.Mesh(
    tg(new THREE.SphereGeometry(0.146, 16, 12, 0, Math.PI * 2, Math.PI * 0.56, Math.PI * 0.44)),
    beardMat
  );
  cheekBeard.scale.set(0.96, 0.92, 1.02);
  cheekBeard.position.set(0, -0.025, -0.012);
  head.add(cheekBeard);

  // Mustache curving naturally above lips
  for (const sx of [-1, 1]) {
    const stache = new THREE.Mesh(tg(new THREE.BoxGeometry(0.044, 0.016, 0.022)), beardMat);
    stache.position.set(sx * 0.024, -0.05, -0.142);
    stache.rotation.z = sx * -0.14;
    head.add(stache);
  }

  // Straight sharp nose bridge
  const nose = new THREE.Mesh(tg(new THREE.BoxGeometry(0.03, 0.068, 0.046)), skinMat);
  nose.position.set(0, -0.004, -0.148);
  nose.rotation.x = 0.16;
  head.add(nose);
  const noseTip = new THREE.Mesh(tg(new THREE.SphereGeometry(0.02, 8, 8)), skinMat);
  noseTip.position.set(0, -0.032, -0.165);
  head.add(noseTip);

  // Subtle cheekbone scar on right cheek (+X)
  const scar = new THREE.Mesh(tg(new THREE.BoxGeometry(0.042, 0.005, 0.006)), scarMat);
  scar.position.set(0.068, -0.006, -0.132);
  scar.rotation.set(0, 0.45, -0.35);
  head.add(scar);

  // Eyes (focused brow, sclera, dark brown iris, subtle catchlight)
  for (const sx of [-1, 1]) {
    const sclera = new THREE.Mesh(tg(new THREE.SphereGeometry(0.021, 10, 8)), scleraMat);
    sclera.scale.set(1.2, 0.72, 0.68);
    sclera.position.set(sx * 0.054, 0.026, -0.136);
    head.add(sclera);

    const iris = new THREE.Mesh(tg(new THREE.SphereGeometry(0.012, 8, 8)), irisMat);
    iris.position.set(sx * 0.054, 0.025, -0.148);
    head.add(iris);

    // Thick sculpted dark eyebrows (slight fierce inward angle)
    const brow = new THREE.Mesh(tg(new THREE.BoxGeometry(0.056, 0.014, 0.02)), hairMat);
    brow.position.set(sx * 0.056, 0.054, -0.138);
    brow.rotation.z = sx * -0.16;
    brow.rotation.y = sx * -0.18;
    head.add(brow);
  }

  // Natural mouth / lips
  const lips = new THREE.Mesh(tg(new THREE.BoxGeometry(0.062, 0.014, 0.018)), lipMat);
  lips.position.set(0, -0.066, -0.14);
  head.add(lips);

  // Ears + small silver HOOP EARRING in right ear (+X, matching portrait close-up!)
  for (const sx of [-1, 1]) {
    const ear = new THREE.Mesh(tg(new THREE.SphereGeometry(0.032, 8, 8)), skinMat);
    ear.scale.set(0.5, 1.05, 0.82);
    ear.position.set(sx * 0.148, -0.002, 0.004);
    head.add(ear);
  }
  const hoopEarring = new THREE.Mesh(tg(new THREE.TorusGeometry(0.013, 0.0028, 6, 12)), silverMat);
  hoopEarring.position.set(0.152, -0.036, 0.002);
  hoopEarring.rotation.y = Math.PI / 2;
  head.add(hoopEarring);

  // Thick MESSY WAVY DARK HAIR (layered sculpted locks, forehead stray waves, nape volume!)
  const hairBase = new THREE.Mesh(
    tg(new THREE.SphereGeometry(0.162, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.6)),
    hairMat
  );
  hairBase.scale.set(1.02, 1.04, 1.06);
  hairBase.position.set(0, 0.036, 0.012);
  hairBase.castShadow = true;
  head.add(hairBase);

  const lockSpecs: Array<[number, number, number, number, number, number, number, number, number]> = [
    // [x, y, z, rx, ry, rz, sx, sy, sz]
    [-0.045, 0.132, -0.088, 0.45, -0.25, 0.2, 0.1, 0.056, 0.12],
    [0.038, 0.138, -0.095, 0.52, 0.28, -0.18, 0.11, 0.054, 0.12],
    [0.0, 0.158, -0.04, 0.28, 0.12, 0.08, 0.14, 0.068, 0.15],
    [-0.088, 0.118, -0.052, 0.3, -0.45, 0.35, 0.08, 0.062, 0.11],
    [0.092, 0.114, -0.048, 0.25, 0.48, -0.32, 0.085, 0.06, 0.11],
    // Forehead messy stray curls
    [-0.062, 0.098, -0.126, 0.9, -0.2, 0.35, 0.042, 0.034, 0.075],
    [0.012, 0.104, -0.138, 0.96, 0.18, -0.25, 0.048, 0.032, 0.078],
    // Back wavy fullness & nape curls
    [-0.05, 0.065, 0.138, -0.3, 0.2, 0.15, 0.11, 0.09, 0.085],
    [0.055, 0.06, 0.136, -0.28, -0.22, -0.12, 0.105, 0.088, 0.082],
    [0.0, 0.018, 0.142, -0.2, 0, 0, 0.135, 0.085, 0.072],
  ];
  const lockGeo = tg(new THREE.SphereGeometry(0.5, 9, 8));
  for (const [lx, ly, lz, rx, ry, rz, sx, sy, sz] of lockSpecs) {
    const lock = new THREE.Mesh(lockGeo, hairMat);
    lock.position.set(lx, ly, lz);
    lock.rotation.set(rx, ry, rz);
    lock.scale.set(sx, sy, sz);
    head.add(lock);
  }

  // Thick textured sideburns framing jaw
  for (const sx of [-1, 1]) {
    const burn = new THREE.Mesh(tg(new THREE.BoxGeometry(0.026, 0.105, 0.052)), hairMat);
    burn.position.set(sx * 0.135, 0.005, -0.042);
    head.add(burn);
  }

  // Optional cap (hidden by default for Arjun's messy hair look!)
  const cap = new THREE.Mesh(tg(new THREE.CylinderGeometry(0.165, 0.178, 0.095, 16)), darkMetalMat);
  cap.position.set(0, 0.135, 0.01);
  const brim = new THREE.Mesh(tg(new THREE.BoxGeometry(0.22, 0.02, 0.14)), beltLeatherMat);
  brim.position.set(0, -0.036, -0.16);
  cap.add(brim);
  cap.visible = Boolean(outfit.hasCap);
  head.add(cap);

  // ==================== ARTICULATED ARMS (Rolled leather sleeves + tattoo + wristwatch!) ====================
  const buildArm = (side: -1 | 1) => {
    const g = new THREE.Group();
    g.position.set(side * 0.278, 1.385, 0);

    // Padded leather biker shoulder cap
    const shoulder = new THREE.Mesh(tg(new THREE.SphereGeometry(0.078, 12, 10)), jacketMat);
    shoulder.scale.set(1.04, 0.96, 0.96);
    shoulder.castShadow = true;
    g.add(shoulder);

    // Upper sleeve (pushed up to mid-forearm/elbow!)
    const upperSleeve = new THREE.Mesh(tg(new THREE.CylinderGeometry(0.066, 0.058, 0.27, 12)), jacketMat);
    upperSleeve.position.y = -0.14;
    upperSleeve.castShadow = true;
    g.add(upperSleeve);

    // Rolled-up leather sleeve cuff ring
    const cuff = new THREE.Mesh(tg(new THREE.TorusGeometry(0.059, 0.016, 8, 14)), jacketMat);
    cuff.rotation.x = Math.PI / 2;
    cuff.position.y = -0.272;
    g.add(cuff);

    // Muscular bare forearm (with crisp tribal/geometric TATTOO on right arm!)
    const forearm = new THREE.Mesh(
      tg(new THREE.CylinderGeometry(0.051, 0.041, 0.29, 12)),
      side === 1 ? tattooSkinMat : skinMat
    );
    forearm.position.y = -0.415;
    forearm.castShadow = true;
    g.add(forearm);

    // Articulated sculpted hand (palm + thumb)
    const hand = new THREE.Mesh(tg(new THREE.BoxGeometry(0.068, 0.088, 0.056)), skinMat);
    hand.position.y = -0.575;
    g.add(hand);
    const thumb = new THREE.Mesh(tg(new THREE.BoxGeometry(0.022, 0.042, 0.024)), skinMat);
    thumb.position.set(side * -0.038, -0.558, -0.024);
    thumb.rotation.z = side * 0.35;
    g.add(thumb);

    // Chunky matte-black tactical WRISTWATCH on left wrist (-X)
    if (side === -1) {
      const band = new THREE.Mesh(tg(new THREE.CylinderGeometry(0.046, 0.046, 0.026, 12)), beltLeatherMat);
      band.position.y = -0.505;
      g.add(band);
      const bezel = new THREE.Mesh(tg(new THREE.CylinderGeometry(0.025, 0.025, 0.014, 14)), silverMat);
      bezel.rotation.z = Math.PI / 2;
      bezel.position.set(-0.046, -0.505, -0.008);
      g.add(bezel);
      const dial = new THREE.Mesh(tg(new THREE.CylinderGeometry(0.02, 0.02, 0.016, 12)), watchDialMat);
      dial.rotation.z = Math.PI / 2;
      dial.position.set(-0.047, -0.505, -0.008);
      g.add(dial);
    }

    bodyPivot.add(g);
    return g;
  };
  const leftArm = buildArm(-1);
  const rightArm = buildArm(1);

  // Weapon socket inside right hand facing -Z when arm aims horizontally
  const weaponMount = new THREE.Group();
  weaponMount.name = 'ArjunRightHandWeaponMount';
  weaponMount.position.set(0, -0.575, -0.02);
  weaponMount.rotation.x = Math.PI / 2;
  rightArm.add(weaponMount);

  // ==================== ARTICULATED LEGS (Distressed jeans + heavy combat boots!) ====================
  const buildLeg = (side: -1 | 1) => {
    const g = new THREE.Group();
    g.position.set(side * 0.114, 0.79, 0);

    const thighMat = side === 1 ? jeansRightMat : jeansLeftMat;
    const thigh = new THREE.Mesh(tg(new THREE.CylinderGeometry(0.088, 0.072, 0.37, 14)), thighMat);
    thigh.position.y = -0.185;
    thigh.castShadow = true;
    thigh.receiveShadow = true;
    g.add(thigh);

    // Subtle knee cap rounding
    const knee = new THREE.Mesh(tg(new THREE.SphereGeometry(0.071, 10, 8)), jeansLeftMat);
    knee.position.set(0, -0.365, -0.004);
    g.add(knee);

    // Slim calf
    const calf = new THREE.Mesh(tg(new THREE.CylinderGeometry(0.068, 0.056, 0.33, 14)), jeansLeftMat);
    calf.position.y = -0.51;
    calf.castShadow = true;
    g.add(calf);

    // Heavy black lace-up COMBAT BOOT with weathered grey/off-white rubber sole trim
    const bootShaft = new THREE.Mesh(tg(new THREE.CylinderGeometry(0.062, 0.062, 0.1, 12)), bootLeatherMat);
    bootShaft.position.set(0, -0.665, -0.006);
    g.add(bootShaft);

    const bootBody = new THREE.Mesh(tg(new THREE.BoxGeometry(0.118, 0.086, 0.24)), bootLeatherMat);
    bootBody.position.set(0, -0.72, -0.048);
    bootBody.castShadow = true;
    g.add(bootBody);

    const bootToe = new THREE.Mesh(tg(new THREE.SphereGeometry(0.058, 10, 8)), bootLeatherMat);
    bootToe.scale.set(1.02, 0.72, 1.0);
    bootToe.position.set(0, -0.724, -0.155);
    g.add(bootToe);

    // Contrasting weathered off-white rubber sole + dark heel step
    const sole = new THREE.Mesh(tg(new THREE.BoxGeometry(0.128, 0.028, 0.268)), bootSoleMat);
    sole.position.set(0, -0.768, -0.05);
    g.add(sole);

    const heelPad = new THREE.Mesh(tg(new THREE.BoxGeometry(0.126, 0.02, 0.082)), beltLeatherMat);
    heelPad.position.set(0, -0.78, 0.04);
    g.add(heelPad);

    bodyPivot.add(g);
    return g;
  };
  const leftLeg = buildLeg(-1);
  const rightLeg = buildLeg(1);

  if (shadowTex) {
    const sh = new THREE.Mesh(
      tg(new THREE.PlaneGeometry(1.04, 1.04)),
      tm(new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, opacity: 0.52, depthWrite: false }))
    );
    sh.rotation.x = -Math.PI / 2;
    sh.position.y = 0.025;
    root.add(sh);
  }

  const applyAppearance: CharacterRig['applyAppearance'] = (p) => {
    if (p.skin) skinMat.color.set(p.skin);
    if (p.hair) {
      hairMat.color.set(p.hair);
      beardMat.color.set(p.hair);
    }
    if (p.shirt) applyJacketTint(p.shirt);
    if (p.pants) applyJeansTint(p.pants);
    if (p.accent) accentStripe.material = p.accent === '#cbd5e1' ? darkMetalMat : accentStripe.material;
    if (p.hasCap !== undefined) cap.visible = p.hasCap;
  };

  const animate: CharacterRig['animate'] = ({
    speed,
    sprinting,
    crouching,
    airborne,
    turning,
    punchTimer,
    ko,
    seated,
    aiming,
    reloading,
    weaponRecoil = 0,
    weaponKind = 'none',
    time,
  }) => {
    if (ko) {
      bodyPivot.rotation.x = Math.PI * 0.48;
      bodyPivot.position.y = 0.16;
      leftArm.rotation.x = 0.4;
      rightArm.rotation.x = -0.35;
      weaponMount.visible = false;
      return;
    }

    weaponMount.visible = !seated;
    if (seated) {
      bodyPivot.rotation.x = 0.15;
      bodyPivot.position.y = -0.22;
      leftLeg.rotation.x = -1.25;
      rightLeg.rotation.x = -1.25;
      leftArm.rotation.x = -0.84;
      rightArm.rotation.x = -0.84;
      return;
    }

    bodyPivot.rotation.x = crouching ? 0.22 : speed > 1 ? (sprinting ? 0.16 : 0.065) : 0;
    bodyPivot.position.y = crouching ? -0.26 : 0;

    if (airborne) {
      leftLeg.rotation.x = -0.48;
      rightLeg.rotation.x = 0.36;
      leftArm.rotation.x = -0.82;
      rightArm.rotation.x = aiming ? -1.52 : -0.62;
      return;
    }

    if (speed > 0.35) {
      const freq = sprinting ? 13.2 : 8.6;
      const amp = sprinting ? 0.92 : 0.56;
      const phase = time * freq;
      leftLeg.rotation.x = Math.sin(phase) * amp;
      rightLeg.rotation.x = -Math.sin(phase) * amp;
      leftArm.rotation.x = -Math.sin(phase) * amp * 0.85;
      rightArm.rotation.x = punchTimer > 0 ? -1.68 : Math.sin(phase) * amp * 0.85;
      bodyPivot.position.y += Math.abs(Math.cos(phase)) * 0.068;
      torso.rotation.y = Math.sin(phase) * 0.085;
      head.rotation.y = -Math.sin(phase) * 0.05;
    } else {
      const breath = Math.sin(time * 2.1) * 0.025;
      leftLeg.rotation.x = 0;
      rightLeg.rotation.x = 0;
      leftArm.rotation.x = punchTimer > 0 ? -0.55 : breath;
      rightArm.rotation.x = punchTimer > 0 ? -1.72 : -breath;
      torso.rotation.y = turning ? Math.sin(time * 6) * 0.08 : 0;
      head.rotation.y = Math.sin(time * 0.72) * 0.1;
    }

    if (reloading && weaponKind !== 'none') {
      rightArm.rotation.x = -1.16 + Math.sin(time * 10) * 0.11;
      rightArm.rotation.z = 0.24;
      leftArm.rotation.x = -1.2 - Math.sin(time * 10) * 0.11;
      leftArm.rotation.z = -0.44;
      torso.rotation.y = 0.14;
    } else if (punchTimer > 0) {
      rightArm.rotation.z = -0.22;
      leftArm.rotation.z = 0;
      torso.rotation.y = 0.36;
    } else if (weaponKind !== 'none') {
      if (aiming) {
        rightArm.rotation.x = -1.56 - weaponRecoil * 0.34;
        rightArm.rotation.z = 0.06;
        if (weaponKind === 'rifle' || weaponKind === 'heavy') {
          leftArm.rotation.x = -1.42 - weaponRecoil * 0.22;
          leftArm.rotation.z = -0.56;
        } else {
          leftArm.rotation.x = -1.36 - weaponRecoil * 0.18;
          leftArm.rotation.z = -0.4;
        }
        torso.rotation.y = -0.16;
      } else {
        // Confident low-ready pistol hold matching Arjun's front hero pose!
        rightArm.rotation.x = weaponKind === 'heavy' ? -1.32 : weaponKind === 'rifle' ? -0.92 : -0.32 - weaponRecoil * 0.28;
        rightArm.rotation.z = 0.08;
        leftArm.rotation.z = 0;
      }
    } else {
      rightArm.rotation.z = 0;
      leftArm.rotation.z = 0;
    }
  };

  const dispose = () => {
    for (const g of ownGeos) g.dispose();
    for (const m of ownMats) m.dispose();
    for (const t of ownTex) t.dispose();
  };

  return {
    root,
    bodyPivot,
    torso,
    head,
    leftArm,
    rightArm,
    weaponMount,
    leftLeg,
    rightLeg,
    cap,
    accentStripe,
    applyAppearance,
    animate,
    dispose,
  };
}
