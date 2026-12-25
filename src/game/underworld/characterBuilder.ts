import * as THREE from 'three';
import { buildArjunMalhotraRig } from './protagonistBuilder';
import type { CharacterDef, NpcRole, OutfitDef, WeaponKind } from './types';

export interface CharacterRig {
  root: THREE.Group;
  bodyPivot: THREE.Group;
  torso: THREE.Mesh;
  head: THREE.Mesh;
  leftArm: THREE.Group;
  rightArm: THREE.Group;
  weaponMount: THREE.Group;
  leftLeg: THREE.Group;
  rightLeg: THREE.Group;
  cap: THREE.Mesh;
  accentStripe: THREE.Mesh;
  applyAppearance: (opts: { skin?: string; shirt?: string; pants?: string; accent?: string; hair?: string; hasCap?: boolean }) => void;
  animate: (params: {
    speed: number;
    sprinting: boolean;
    crouching: boolean;
    airborne: boolean;
    turning?: boolean;
    punchTimer: number;
    ko: boolean;
    seated?: boolean;
    seatedKind?: 'bike' | 'car' | null;
    aiming?: boolean;
    reloading?: boolean;
    weaponRecoil?: number;
    weaponKind?: WeaponKind;
    time: number;
    dt?: number;
  }) => void;
  dispose: () => void;
}

const SHARED_CHAR_MATS = {
  sclera: new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.35 }),
  iris: new THREE.MeshStandardMaterial({ color: 0x1e1b18, roughness: 0.2 }),
  mouth: new THREE.MeshStandardMaterial({ color: 0x7c4338, roughness: 0.72 }),
  sole: new THREE.MeshStandardMaterial({ color: 0xe5e7eb, roughness: 0.78 }),
  shoeDark: new THREE.MeshStandardMaterial({ color: 0x17181c, roughness: 0.62, metalness: 0.1 }),
  belt: new THREE.MeshStandardMaterial({ color: 0x1c1917, roughness: 0.55, metalness: 0.15 }),
  buckle: new THREE.MeshStandardMaterial({ color: 0xd4af37, roughness: 0.28, metalness: 0.88 }),
  shade: new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.12, metalness: 0.85 }),
};

export function buildCharacterRig(opts: {
  skinColor: string;
  hairColor: string;
  shirtColor: string;
  pantsColor: string;
  accentColor?: string;
  hasCap?: boolean;
  hasBeard?: boolean;
  hasGlasses?: boolean;
  scale?: number;
  shadowTex?: THREE.Texture;
}): CharacterRig {
  const root = new THREE.Group();
  const bodyPivot = new THREE.Group();
  root.add(bodyPivot);

  const scale = opts.scale ?? 1;
  bodyPivot.scale.setScalar(scale);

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

  const skinMat = tm(new THREE.MeshStandardMaterial({ color: opts.skinColor, roughness: 0.66, metalness: 0.04 }));
  const hairMat = tm(new THREE.MeshStandardMaterial({ color: opts.hairColor, roughness: 0.84, metalness: 0.06 }));
  const shirtMat = tm(new THREE.MeshStandardMaterial({ color: opts.shirtColor, roughness: 0.72, metalness: 0.04 }));
  const pantsMat = tm(new THREE.MeshStandardMaterial({ color: opts.pantsColor, roughness: 0.82, metalness: 0.04 }));
  const accentMat = tm(new THREE.MeshStandardMaterial({ color: opts.accentColor ?? '#f59e0b', roughness: 0.44, metalness: 0.18 }));

  // Athletic tapered torso + chest breadth
  const torso = new THREE.Mesh(tg(new THREE.CylinderGeometry(0.24, 0.19, 0.56, 12)), shirtMat);
  torso.scale.set(1.06, 1, 0.66);
  torso.position.y = 1.14;
  torso.castShadow = true;
  torso.receiveShadow = true;
  bodyPivot.add(torso);

  // Shirt collar / neck opening
  const collar = new THREE.Mesh(tg(new THREE.TorusGeometry(0.095, 0.024, 6, 12)), accentMat);
  collar.rotation.x = Math.PI / 2;
  collar.position.set(0, 1.42, 0);
  bodyPivot.add(collar);

  // Jacket/chest accent stripe + center zip placket + shoulder trim
  const accentStripe = new THREE.Mesh(tg(new THREE.BoxGeometry(0.42, 0.06, 0.27)), accentMat);
  accentStripe.position.y = 1.24;
  bodyPivot.add(accentStripe);
  const placket = new THREE.Mesh(tg(new THREE.BoxGeometry(0.032, 0.48, 0.025)), SHARED_CHAR_MATS.buckle);
  placket.position.set(0, 1.15, -0.165);
  bodyPivot.add(placket);
  for (const sx of [-1, 1]) {
    const lapel = new THREE.Mesh(tg(new THREE.BoxGeometry(0.09, 0.16, 0.026)), accentMat);
    lapel.position.set(sx * 0.085, 1.32, -0.156);
    lapel.rotation.z = sx * -0.26;
    bodyPivot.add(lapel);
  }

  // Waist belt + metallic buckle
  const belt = new THREE.Mesh(tg(new THREE.CylinderGeometry(0.198, 0.198, 0.065, 12)), SHARED_CHAR_MATS.belt);
  belt.scale.set(1.05, 1, 0.68);
  belt.position.y = 0.88;
  bodyPivot.add(belt);
  const buckle = new THREE.Mesh(tg(new THREE.BoxGeometry(0.075, 0.055, 0.025)), SHARED_CHAR_MATS.buckle);
  buckle.position.set(0, 0.88, -0.14);
  bodyPivot.add(buckle);

  // Pelvis block so hips connect smoothly to legs
  const pelvis = new THREE.Mesh(tg(new THREE.BoxGeometry(0.36, 0.14, 0.22)), pantsMat);
  pelvis.position.y = 0.81;
  bodyPivot.add(pelvis);

  // Neck
  const neck = new THREE.Mesh(tg(new THREE.CylinderGeometry(0.068, 0.076, 0.14, 10)), skinMat);
  neck.position.y = 1.47;
  bodyPivot.add(neck);

  // Sculpted head group (attached to head mesh so rotations carry face cleanly)
  const head = new THREE.Mesh(tg(new THREE.SphereGeometry(0.165, 16, 14)), skinMat);
  head.scale.set(0.95, 1.08, 1.0);
  head.position.y = 1.66;
  head.castShadow = true;
  bodyPivot.add(head);

  // Subtle nose bridge (facing -Z)
  const nose = new THREE.Mesh(tg(new THREE.BoxGeometry(0.036, 0.06, 0.05)), skinMat);
  nose.position.set(0, -0.01, -0.16);
  head.add(nose);

  // Ears
  for (const sx of [-1, 1]) {
    const ear = new THREE.Mesh(tg(new THREE.SphereGeometry(0.036, 8, 8)), skinMat);
    ear.scale.set(0.55, 1, 0.85);
    ear.position.set(sx * 0.16, 0.0, 0);
    head.add(ear);
  }

  // Eyes (sclera + dark iris) + eyebrows
  for (const sx of [-1, 1]) {
    const sclera = new THREE.Mesh(tg(new THREE.SphereGeometry(0.025, 8, 8)), SHARED_CHAR_MATS.sclera);
    sclera.position.set(sx * 0.058, 0.026, -0.145);
    head.add(sclera);
    const iris = new THREE.Mesh(tg(new THREE.SphereGeometry(0.014, 6, 6)), SHARED_CHAR_MATS.iris);
    iris.position.set(sx * 0.058, 0.026, -0.165);
    head.add(iris);
    const brow = new THREE.Mesh(tg(new THREE.BoxGeometry(0.052, 0.014, 0.02)), hairMat);
    brow.position.set(sx * 0.058, 0.062, -0.148);
    brow.rotation.z = sx * -0.08;
    head.add(brow);
  }

  // Subtle mouth
  const mouth = new THREE.Mesh(tg(new THREE.BoxGeometry(0.068, 0.016, 0.018)), SHARED_CHAR_MATS.mouth);
  mouth.position.set(0, -0.062, -0.15);
  head.add(mouth);

  // Optional beard / mustache
  if (opts.hasBeard) {
    const beard = new THREE.Mesh(tg(new THREE.SphereGeometry(0.155, 10, 8, 0, Math.PI * 2, Math.PI * 0.56, Math.PI * 0.44)), hairMat);
    beard.scale.set(0.96, 0.9, 0.98);
    beard.position.set(0, -0.018, -0.01);
    head.add(beard);
  }

  // Styled hair crown + front quiff
  const hair = new THREE.Mesh(tg(new THREE.SphereGeometry(0.175, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.58)), hairMat);
  hair.position.set(0, 0.025, 0.01);
  head.add(hair);
  const quiff = new THREE.Mesh(tg(new THREE.BoxGeometry(0.22, 0.065, 0.14)), hairMat);
  quiff.position.set(0, 0.13, -0.075);
  quiff.rotation.x = 0.28;
  head.add(quiff);
  for (const sx of [-1, 1]) {
    const burn = new THREE.Mesh(tg(new THREE.BoxGeometry(0.03, 0.095, 0.055)), hairMat);
    burn.position.set(sx * 0.148, 0.015, -0.04);
    head.add(burn);
  }

  // Optional sunglasses
  if (opts.hasGlasses) {
    const shades = new THREE.Mesh(tg(new THREE.BoxGeometry(0.24, 0.054, 0.036)), SHARED_CHAR_MATS.shade);
    shades.position.set(0, 0.026, -0.16);
    head.add(shades);
  }

  // Optional peaked cap (with visor brim)
  const cap = new THREE.Mesh(tg(new THREE.CylinderGeometry(0.175, 0.19, 0.1, 14)), accentMat);
  cap.position.set(0, 0.13, 0.01);
  const brim = new THREE.Mesh(tg(new THREE.BoxGeometry(0.24, 0.022, 0.14)), SHARED_CHAR_MATS.shoeDark);
  brim.position.set(0, -0.04, -0.17);
  cap.add(brim);
  cap.visible = Boolean(opts.hasCap);
  head.add(cap);

  // Articulated Arms (shoulder cap + upper arm + elbow/forearm + hand)
  const buildArm = (side: -1 | 1) => {
    const g = new THREE.Group();
    g.position.set(side * 0.285, 1.36, 0);
    const shoulder = new THREE.Mesh(tg(new THREE.SphereGeometry(0.078, 10, 8)), shirtMat);
    shoulder.castShadow = true;
    g.add(shoulder);
    const upper = new THREE.Mesh(tg(new THREE.CylinderGeometry(0.064, 0.056, 0.3, 10)), shirtMat);
    upper.position.y = -0.15;
    upper.castShadow = true;
    g.add(upper);
    const forearm = new THREE.Mesh(tg(new THREE.CylinderGeometry(0.052, 0.044, 0.28, 10)), skinMat);
    forearm.position.y = -0.4;
    g.add(forearm);
    const hand = new THREE.Mesh(tg(new THREE.SphereGeometry(0.046, 8, 8)), skinMat);
    hand.scale.set(0.85, 1.15, 0.72);
    hand.position.y = -0.56;
    g.add(hand);
    if (side === -1) {
      const watch = new THREE.Mesh(tg(new THREE.CylinderGeometry(0.05, 0.05, 0.032, 10)), SHARED_CHAR_MATS.buckle);
      watch.position.y = -0.49;
      g.add(watch);
    }
    bodyPivot.add(g);
    return g;
  };
  const leftArm = buildArm(-1);
  const rightArm = buildArm(1);

  // Weapon mount socket positioned at right hand, aligned forward (-Z) when arm aims horizontally
  const weaponMount = new THREE.Group();
  weaponMount.position.set(0, -0.56, -0.02);
  weaponMount.rotation.x = Math.PI / 2;
  rightArm.add(weaponMount);

  // Articulated Legs (thigh + knee + calf + sneaker with white sole)
  const buildLeg = (side: -1 | 1) => {
    const g = new THREE.Group();
    g.position.set(side * 0.115, 0.78, 0);
    const thigh = new THREE.Mesh(tg(new THREE.CylinderGeometry(0.088, 0.072, 0.36, 10)), pantsMat);
    thigh.position.y = -0.18;
    thigh.castShadow = true;
    g.add(thigh);
    const calf = new THREE.Mesh(tg(new THREE.CylinderGeometry(0.068, 0.056, 0.34, 10)), pantsMat);
    calf.position.y = -0.5;
    calf.castShadow = true;
    g.add(calf);
    const shoe = new THREE.Mesh(tg(new THREE.BoxGeometry(0.115, 0.085, 0.23)), SHARED_CHAR_MATS.shoeDark);
    shoe.position.set(0, -0.71, -0.045);
    g.add(shoe);
    const sole = new THREE.Mesh(tg(new THREE.BoxGeometry(0.122, 0.028, 0.242)), SHARED_CHAR_MATS.sole);
    sole.position.set(0, -0.755, -0.045);
    g.add(sole);
    const heelTab = new THREE.Mesh(tg(new THREE.BoxGeometry(0.118, 0.038, 0.04)), accentMat);
    heelTab.position.set(0, -0.705, 0.068);
    g.add(heelTab);
    bodyPivot.add(g);
    return g;
  };
  const leftLeg = buildLeg(-1);
  const rightLeg = buildLeg(1);

  if (opts.shadowTex) {
    const sh = new THREE.Mesh(
      tg(new THREE.PlaneGeometry(0.98 * scale, 0.98 * scale)),
      tm(new THREE.MeshBasicMaterial({ map: opts.shadowTex, transparent: true, opacity: 0.48, depthWrite: false }))
    );
    sh.rotation.x = -Math.PI / 2;
    sh.position.y = 0.025;
    root.add(sh);
  }

  const applyAppearance = (p: { skin?: string; shirt?: string; pants?: string; accent?: string; hair?: string; hasCap?: boolean }) => {
    if (p.skin) skinMat.color.set(p.skin);
    if (p.shirt) shirtMat.color.set(p.shirt);
    if (p.pants) pantsMat.color.set(p.pants);
    if (p.accent) accentMat.color.set(p.accent);
    if (p.hair) hairMat.color.set(p.hair);
    if (p.hasCap !== undefined) cap.visible = p.hasCap;
  };

  const animate: CharacterRig['animate'] = ({
    speed,
    sprinting,
    crouching,
    airborne,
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
      bodyPivot.rotation.x = 0.16;
      bodyPivot.position.y = -0.22;
      leftLeg.rotation.x = -1.25;
      rightLeg.rotation.x = -1.25;
      leftArm.rotation.x = -0.85;
      rightArm.rotation.x = -0.85;
      return;
    }

    bodyPivot.rotation.x = crouching ? 0.2 : speed > 1 ? (sprinting ? 0.15 : 0.07) : 0;
    bodyPivot.position.y = crouching ? -0.26 : 0;

    if (airborne) {
      leftLeg.rotation.x = -0.45;
      rightLeg.rotation.x = 0.38;
      leftArm.rotation.x = -0.85;
      rightArm.rotation.x = aiming ? -1.52 : -0.65;
      return;
    }

    if (speed > 0.35) {
      const freq = sprinting ? 13 : 8.5;
      const amp = sprinting ? 0.88 : 0.54;
      const phase = time * freq;
      leftLeg.rotation.x = Math.sin(phase) * amp;
      rightLeg.rotation.x = -Math.sin(phase) * amp;
      leftArm.rotation.x = -Math.sin(phase) * amp * 0.84;
      rightArm.rotation.x = punchTimer > 0 ? -1.68 : Math.sin(phase) * amp * 0.84;
      bodyPivot.position.y += Math.abs(Math.cos(phase)) * 0.065;
      head.rotation.y = Math.sin(phase * 0.5) * 0.06;
    } else {
      const breath = Math.sin(time * 2.1) * 0.028;
      leftLeg.rotation.x = 0;
      rightLeg.rotation.x = 0;
      leftArm.rotation.x = punchTimer > 0 ? -0.55 : breath;
      rightArm.rotation.x = punchTimer > 0 ? -1.72 : -breath;
      head.rotation.y = Math.sin(time * 0.7) * 0.08;
    }

    // Weapon holding, aiming, recoil, and reload overrides
    if (reloading && weaponKind !== 'none') {
      rightArm.rotation.x = -1.15 + Math.sin(time * 10) * 0.12;
      rightArm.rotation.z = 0.25;
      leftArm.rotation.x = -1.18 - Math.sin(time * 10) * 0.12;
      leftArm.rotation.z = -0.45;
      torso.rotation.y = 0.12;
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
          leftArm.rotation.z = -0.58;
        } else {
          leftArm.rotation.x = -1.35 - weaponRecoil * 0.18;
          leftArm.rotation.z = -0.42;
        }
        torso.rotation.y = -0.14;
      } else {
        rightArm.rotation.x = weaponKind === 'heavy' ? -1.35 : weaponKind === 'rifle' ? -0.95 : -0.78 - weaponRecoil * 0.28;
        rightArm.rotation.z = 0.08;
        leftArm.rotation.z = 0;
        torso.rotation.y = 0;
      }
    } else {
      rightArm.rotation.z = 0;
      leftArm.rotation.z = 0;
      torso.rotation.y = 0;
    }
  };

  const dispose = () => {
    for (const g of ownGeos) g.dispose();
    for (const m of ownMats) m.dispose();
  };

  return { root, bodyPivot, torso, head, leftArm, rightArm, weaponMount, leftLeg, rightLeg, cap, accentStripe, applyAppearance, animate, dispose };
}

export function buildPlayerFromDef(char: CharacterDef, outfit: OutfitDef, shadowTex: THREE.Texture): CharacterRig {
  if (char.id === 'arjun_malhotra') {
    return buildArjunMalhotraRig(char, outfit, shadowTex);
  }
  return buildCharacterRig({
    skinColor: char.skinColor,
    hairColor: char.hairColor,
    shirtColor: outfit.shirtColor,
    pantsColor: outfit.pantsColor,
    accentColor: outfit.accentColor,
    hasCap: outfit.hasCap,
    hasBeard: true,
    hasGlasses: true,
    scale: 1,
    shadowTex,
  });
}

export function buildNpcRig(role: NpcRole, seedIdx: number, shadowTex?: THREE.Texture): CharacterRig {
  const skinPalette = ['#c68e65', '#ad764d', '#b98359', '#9b653f', '#d29e76'];
  const civShirts = ['#e11d48', '#f59e0b', '#0284c7', '#16a34a', '#f1f5f9', '#9333ea', '#0d9488'];
  const skin = skinPalette[seedIdx % skinPalette.length];

  if (role === 'police') {
    return buildCharacterRig({
      skinColor: skin,
      hairColor: '#111827',
      shirtColor: '#b09a6e',
      pantsColor: '#816f4b',
      accentColor: '#1d4ed8',
      hasCap: true,
      hasBeard: seedIdx % 2 === 0,
      hasGlasses: seedIdx % 3 === 0,
      shadowTex,
    });
  }
  if (role === 'guard') {
    return buildCharacterRig({
      skinColor: skin,
      hairColor: '#111827',
      shirtColor: '#1e3a8a',
      pantsColor: '#0f172a',
      accentColor: '#94a3b8',
      hasCap: true,
      hasBeard: seedIdx % 3 === 0,
      shadowTex,
    });
  }
  if (role === 'gang') {
    return buildCharacterRig({
      skinColor: skin,
      hairColor: '#0f0f10',
      shirtColor: '#991b1b',
      pantsColor: '#18181b',
      accentColor: '#facc15',
      hasCap: seedIdx % 2 === 0,
      hasBeard: true,
      hasGlasses: true,
      shadowTex,
    });
  }
  if (role === 'army') {
    return buildCharacterRig({
      skinColor: skin,
      hairColor: '#111827',
      shirtColor: '#4b5a3f',
      pantsColor: '#36412d',
      accentColor: '#1f2937',
      hasCap: true,
      hasBeard: seedIdx % 2 === 0,
      shadowTex,
    });
  }
  if (role === 'shopkeeper') {
    return buildCharacterRig({
      skinColor: skin,
      hairColor: '#27272a',
      shirtColor: '#f8fafc',
      pantsColor: '#475569',
      accentColor: '#15803d',
      hasBeard: true,
      shadowTex,
    });
  }
  return buildCharacterRig({
    skinColor: skin,
    hairColor: seedIdx % 4 === 0 ? '#3f3f46' : '#18181b',
    shirtColor: civShirts[seedIdx % civShirts.length],
    pantsColor: seedIdx % 2 === 0 ? '#1e293b' : '#334155',
    accentColor: '#cbd5e1',
    hasBeard: seedIdx % 3 === 1,
    hasGlasses: seedIdx % 4 === 2,
    shadowTex,
  });
}
