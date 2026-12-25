import * as THREE from 'three';
import type { WorldBoxCollider } from './ravenCityCollisions';

export const INTERIOR_ORIGIN = {
  x: -112,
  y: -26, // Cleanly isolated underground chamber directly beneath the v3 Mansion
  z: 90,
} as const;

export interface MansionInteriorResult {
  root: THREE.Group;
  spawnPos: { x: number; y: number; z: number; heading: number };
  exitDoorPos: { x: number; y: number; z: number };
  colliders: WorldBoxCollider[];
  bounds: { minX: number; maxX: number; minZ: number; maxZ: number; floorY: number };
  isInside: (x: number, y: number, z: number) => boolean;
  update: (elapsed: number) => void;
  dispose: () => void;
}

/**
 * Playable Luxury Mansion Interior Suite (Bedroom -> Hallway -> Living Room -> Staircase Landing -> Front Exit Door).
 * Anchored directly beneath the Raven City v3 Mansion at y = -26, linked to the porch entrance at (-112, 1.2, 100).
 */
export function buildMansionInteriorSuite(): MansionInteriorResult {
  const root = new THREE.Group();
  root.name = 'MansionInteriorSuite';
  const ox = INTERIOR_ORIGIN.x;
  const oy = INTERIOR_ORIGIN.y;
  const oz = INTERIOR_ORIGIN.z;
  root.position.set(ox, oy, oz);

  const geos: THREE.BufferGeometry[] = [];
  const mats: THREE.Material[] = [];
  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geos.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    mats.push(m);
    return m;
  };

  const floorMat = trackMat(new THREE.MeshStandardMaterial({ color: '#e5dac6', roughness: 0.26, metalness: 0.08 }));
  const wallMat = trackMat(new THREE.MeshStandardMaterial({ color: '#efe6d5', roughness: 0.78, metalness: 0.02 }));
  const trimGold = trackMat(new THREE.MeshStandardMaterial({ color: '#d4af37', roughness: 0.25, metalness: 0.85 }));
  const darkWood = trackMat(new THREE.MeshStandardMaterial({ color: '#3b2416', roughness: 0.55, metalness: 0.05 }));
  const rugMat = trackMat(new THREE.MeshStandardMaterial({ color: '#7f1d1d', roughness: 0.92, metalness: 0.0 }));
  const bedSheet = trackMat(new THREE.MeshStandardMaterial({ color: '#f8fafc', roughness: 0.85, metalness: 0.0 }));
  const sofaMat = trackMat(new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.72, metalness: 0.06 }));
  const glassMat = trackMat(new THREE.MeshStandardMaterial({ color: '#0f172a', roughness: 0.14, metalness: 0.65, emissive: '#1e293b', emissiveIntensity: 0.3 }));
  const ceilMat = trackMat(new THREE.MeshStandardMaterial({ color: '#f5efe3', roughness: 0.85 }));
  const doorMat = trackMat(new THREE.MeshStandardMaterial({ color: '#5b331b', roughness: 0.45, metalness: 0.12 }));
  const glowMat = trackMat(new THREE.MeshStandardMaterial({ color: '#fef08a', emissive: '#fde047', emissiveIntensity: 1.5, roughness: 0.2 }));

  const addBox = (
    w: number,
    h: number,
    d: number,
    x: number,
    y: number,
    z: number,
    mat: THREE.Material,
    name?: string
  ): THREE.Mesh => {
    const m = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(w, h, d)), mat);
    m.position.set(x, y, z);
    m.receiveShadow = true;
    m.castShadow = false;
    if (name) m.name = name;
    root.add(m);
    return m;
  };

  const W = 24;
  const D = 18;
  const H = 4.6;

  addBox(W, 0.3, D, 0, -0.15, 0, floorMat, 'InteriorFloor');
  addBox(W, 0.3, D, 0, H + 0.15, 0, ceilMat, 'InteriorCeiling');

  addBox(W, H, 0.4, 0, H / 2, -D / 2, wallMat, 'WallNorth');
  addBox(W, H, 0.4, 0, H / 2, D / 2, wallMat, 'WallSouth');
  addBox(0.4, H, D, -W / 2, H / 2, 0, wallMat, 'WallWest');
  addBox(0.4, H, D, W / 2, H / 2, 0, wallMat, 'WallEast');

  addBox(W - 0.6, 0.16, 0.16, 0, 0.12, -D / 2 + 0.24, trimGold);
  addBox(W - 0.6, 0.16, 0.16, 0, 0.12, D / 2 - 0.24, trimGold);
  addBox(W - 0.6, 0.14, 0.16, 0, H - 0.18, -D / 2 + 0.24, trimGold);
  addBox(W - 0.6, 0.14, 0.16, 0, H - 0.18, D / 2 - 0.24, trimGold);

  addBox(0.35, H, 6.8, -2, H / 2, -5.6, wallMat, 'BedroomPartitionN');
  addBox(0.35, H, 6.2, -2, H / 2, 5.9, wallMat, 'BedroomPartitionS');
  addBox(0.5, 0.9, 5.0, -2, H - 0.45, 0.4, trimGold);

  addBox(4.8, 0.04, 5.8, -7.2, 0.02, -1.8, rugMat, 'BedroomRug');
  addBox(2.6, 0.62, 3.0, -8.4, 0.31, -4.6, darkWood, 'BedFrame');
  addBox(2.36, 0.38, 2.75, -8.4, 0.72, -4.6, bedSheet, 'Mattress');
  addBox(2.6, 1.55, 0.22, -8.4, 0.85, -6.05, trimGold, 'Headboard');
  addBox(0.95, 0.22, 0.55, -8.95, 1.0, -5.55, bedSheet);
  addBox(0.95, 0.22, 0.55, -7.85, 1.0, -5.55, bedSheet);
  addBox(0.7, 0.62, 0.65, -10.3, 0.31, -5.4, darkWood);
  addBox(0.7, 0.62, 0.65, -6.5, 0.31, -5.4, darkWood);
  addBox(0.28, 0.35, 0.28, -10.3, 0.8, -5.4, glowMat);
  addBox(0.28, 0.35, 0.28, -6.5, 0.8, -5.4, glowMat);
  addBox(1.1, 2.8, 3.6, -11.1, 1.4, 2.2, darkWood, 'Wardrobe');
  addBox(0.06, 2.2, 1.4, -10.52, 1.4, 2.2, trimGold);

  addBox(6.4, 0.04, 4.6, 4.6, 0.02, -0.5, rugMat, 'LivingRug');
  addBox(4.4, 0.52, 1.25, 4.6, 0.26, -3.2, sofaMat, 'SofaMain');
  addBox(4.4, 0.95, 0.28, 4.6, 0.68, -3.72, sofaMat);
  addBox(1.25, 0.52, 3.2, 7.2, 0.26, -1.6, sofaMat, 'SofaReturn');
  addBox(2.2, 0.42, 1.2, 4.6, 0.21, -0.6, darkWood, 'CoffeeTable');
  addBox(2.0, 0.05, 1.0, 4.6, 0.44, -0.6, glassMat);
  addBox(4.2, 0.62, 0.75, 4.6, 0.31, 4.2, darkWood, 'TvConsole');
  addBox(3.4, 1.85, 0.14, 4.6, 2.05, 4.42, glassMat, 'WallTV');

  for (let i = 0; i < 8; i++) {
    addBox(2.4, 0.34, 0.56, 10.0, 0.17 + i * 0.34, -7.2 + i * 0.56, darkWood, `StairStep_${i}`);
  }
  addBox(0.14, 1.15, 4.8, 8.85, 1.65, -5.0, trimGold, 'StairRail');

  addBox(2.6, 3.2, 0.22, 0, 1.6, D / 2 - 0.25, doorMat, 'MansionExitDoor');
  addBox(3.0, 3.4, 0.18, 0, 1.7, D / 2 - 0.22, trimGold);
  const exitRing = new THREE.Mesh(
    trackGeo(new THREE.RingGeometry(0.95, 1.28, 32)),
    trackMat(new THREE.MeshBasicMaterial({ color: '#f59e0b', side: THREE.DoubleSide, transparent: true, opacity: 0.78 }))
  );
  exitRing.rotation.x = -Math.PI / 2;
  exitRing.position.set(0, 0.04, D / 2 - 1.5);
  root.add(exitRing);

  const bedLight = new THREE.PointLight('#ffdf9c', 26, 20, 1.3);
  bedLight.position.set(-7.0, 3.8, -1.5);
  root.add(bedLight);

  const livingLight = new THREE.PointLight('#ffe8bd', 32, 24, 1.2);
  livingLight.position.set(4.5, 4.0, 0.0);
  root.add(livingLight);

  const exitLight = new THREE.PointLight('#fbbf24', 18, 12, 1.4);
  exitLight.position.set(0, 3.1, D / 2 - 1.4);
  root.add(exitLight);

  addBox(1.8, 0.18, 1.8, 4.5, H - 0.35, 0.0, trimGold, 'ChandelierBase');
  addBox(1.1, 0.22, 1.1, 4.5, H - 0.52, 0.0, glowMat, 'ChandelierGlow');

  const colliders: WorldBoxCollider[] = [
    { id: 'int_wall_n', layer: 'interior', minX: ox - W / 2, maxX: ox + W / 2, minZ: oz - D / 2 - 0.4, maxZ: oz - D / 2 + 0.5, minY: oy, maxY: oy + H + 1 },
    { id: 'int_wall_s', layer: 'interior', minX: ox - W / 2, maxX: ox + W / 2, minZ: oz + D / 2 - 0.5, maxZ: oz + D / 2 + 0.4, minY: oy, maxY: oy + H + 1 },
    { id: 'int_wall_w', layer: 'interior', minX: ox - W / 2 - 0.4, maxX: ox - W / 2 + 0.5, minZ: oz - D / 2, maxZ: oz + D / 2, minY: oy, maxY: oy + H + 1 },
    { id: 'int_wall_e', layer: 'interior', minX: ox + W / 2 - 0.5, maxX: ox + W / 2 + 0.4, minZ: oz - D / 2, maxZ: oz + D / 2, minY: oy, maxY: oy + H + 1 },
    { id: 'int_div_n', layer: 'interior', minX: ox - 2.35, maxX: ox - 1.65, minZ: oz - D / 2, maxZ: oz - 2.1, minY: oy, maxY: oy + H },
    { id: 'int_div_s', layer: 'interior', minX: ox - 2.35, maxX: ox - 1.65, minZ: oz + 2.7, maxZ: oz + D / 2, minY: oy, maxY: oy + H },
    { id: 'int_bed', layer: 'interior', minX: ox - 9.9, maxX: ox - 6.9, minZ: oz - 6.2, maxZ: oz - 3.0, minY: oy, maxY: oy + 1.5 },
    { id: 'int_wardrobe', layer: 'interior', minX: ox - 11.7, maxX: ox - 10.4, minZ: oz + 0.3, maxZ: oz + 4.1, minY: oy, maxY: oy + 2.8 },
    { id: 'int_sofa', layer: 'interior', minX: ox + 2.3, maxX: ox + 7.9, minZ: oz - 3.9, maxZ: oz - 2.5, minY: oy, maxY: oy + 1.0 },
    { id: 'int_coffee', layer: 'interior', minX: ox + 3.4, maxX: ox + 5.8, minZ: oz - 1.3, maxZ: oz + 0.1, minY: oy, maxY: oy + 0.6 },
    { id: 'int_tv', layer: 'interior', minX: ox + 2.4, maxX: ox + 6.8, minZ: oz + 3.7, maxZ: oz + 4.7, minY: oy, maxY: oy + 2.5 },
  ];

  return {
    root,
    spawnPos: { x: ox - 6.2, y: oy, z: oz - 1.4, heading: -Math.PI / 2 },
    exitDoorPos: { x: ox, y: oy, z: oz + D / 2 - 1.5 },
    colliders,
    bounds: {
      minX: ox - W / 2,
      maxX: ox + W / 2,
      minZ: oz - D / 2,
      maxZ: oz + D / 2,
      floorY: oy,
    },
    isInside: (x: number, y: number, z: number) =>
      y < oy + H + 2 && x >= ox - W / 2 - 1 && x <= ox + W / 2 + 1 && z >= oz - D / 2 - 1 && z <= oz + D / 2 + 1,
    update: (elapsed: number) => {
      exitRing.rotation.z = elapsed * 0.8;
    },
    dispose: () => {
      geos.forEach((g) => g.dispose());
      mats.forEach((m) => m.dispose());
    },
  };
}
