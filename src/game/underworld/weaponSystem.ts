import * as THREE from 'three';
import { WEAPONS, getWeaponDef } from './catalog';
import type { WeaponDef, WeaponId, WeaponSlotHud } from './types';

interface SlotAmmo {
  mag: number;
  reserve: number;
}

const MAT_STEEL = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.34, metalness: 0.82 });
const MAT_DARK_METAL = new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.42, metalness: 0.72 });
const MAT_POLYMER = new THREE.MeshStandardMaterial({ color: 0x1f2937, roughness: 0.72, metalness: 0.08 });
const MAT_CHROME = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.18, metalness: 0.94 });
const MAT_WOOD = new THREE.MeshStandardMaterial({ color: 0x7c4a24, roughness: 0.78, metalness: 0.04 });
const MAT_BRASS = new THREE.MeshStandardMaterial({ color: 0xd4af37, roughness: 0.28, metalness: 0.86 });
const MAT_OLIVE = new THREE.MeshStandardMaterial({ color: 0x4b5a3f, roughness: 0.68, metalness: 0.15 });
const MAT_GRENADE = new THREE.MeshStandardMaterial({ color: 0x4d7c0f, roughness: 0.58, metalness: 0.28 });
const MAT_STICKY = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.46, metalness: 0.42 });
const MAT_LED_RED = new THREE.MeshStandardMaterial({
  color: 0xff2d55,
  emissive: 0xff2d55,
  emissiveIntensity: 2.2,
  roughness: 0.2,
});
const MAT_LENS = new THREE.MeshStandardMaterial({
  color: 0x38bdf8,
  emissive: 0x0284c7,
  emissiveIntensity: 0.5,
  roughness: 0.1,
  metalness: 0.9,
});

function createMuzzleFlash(scale = 1): THREE.Mesh {
  const geo = new THREE.ConeGeometry(0.11 * scale, 0.28 * scale, 7);
  geo.rotateX(-Math.PI / 2);
  const mat = new THREE.MeshBasicMaterial({
    color: 0xfde047,
    transparent: true,
    opacity: 0.92,
    depthWrite: false,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.visible = false;
  mesh.userData.isMuzzleFlash = true;
  return mesh;
}

/**
 * Builds a composite procedural 3D weapon mesh oriented forward along -Z
 * with grip positioned at local origin (0, 0, 0) for character right-hand socket mounting.
 */
export function buildWeaponModel(weaponId: WeaponId): {
  group: THREE.Group;
  muzzleFlash: THREE.Mesh | null;
  dispose: () => void;
} {
  const group = new THREE.Group();
  const ownGeos: THREE.BufferGeometry[] = [];
  const addPart = (geo: THREE.BufferGeometry, mat: THREE.Material, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) => {
    ownGeos.push(geo);
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.rotation.set(rx, ry, rz);
    group.add(m);
    return m;
  };

  let muzzleFlash: THREE.Mesh | null = null;
  const attachFlash = (x: number, y: number, z: number, scale: number) => {
    const f = createMuzzleFlash(scale);
    f.position.set(x, y, z);
    group.add(f);
    muzzleFlash = f;
  };

  switch (weaponId) {
    case 'fists':
      break;

    case 'pistol': {
      addPart(new THREE.BoxGeometry(0.044, 0.138, 0.064), MAT_POLYMER, 0, -0.042, 0.016, 0.24); // ergonomic grip
      addPart(new THREE.BoxGeometry(0.042, 0.016, 0.062), MAT_DARK_METAL, 0, -0.112, 0.036, 0.24); // mag baseplate
      addPart(new THREE.BoxGeometry(0.042, 0.034, 0.245), MAT_DARK_METAL, 0, 0.024, -0.082); // lower frame & rail
      addPart(new THREE.BoxGeometry(0.046, 0.042, 0.248), MAT_STEEL, 0, 0.056, -0.072); // beveled gunmetal slide
      addPart(new THREE.BoxGeometry(0.034, 0.018, 0.052), MAT_CHROME, 0.009, 0.06, -0.045); // ejection port
      for (let i = 0; i < 4; i++) {
        addPart(new THREE.BoxGeometry(0.049, 0.032, 0.006), MAT_DARK_METAL, 0, 0.056, -0.002 + i * 0.013); // slide serrations
      }
      addPart(new THREE.CylinderGeometry(0.013, 0.013, 0.09, 10), MAT_DARK_METAL, 0, 0.054, -0.208, Math.PI / 2); // muzzle barrel
      // Trigger guard loop + trigger + hammer spur
      addPart(new THREE.BoxGeometry(0.016, 0.008, 0.064), MAT_POLYMER, 0, -0.016, -0.042);
      addPart(new THREE.BoxGeometry(0.016, 0.034, 0.008), MAT_POLYMER, 0, 0.0, -0.072);
      addPart(new THREE.BoxGeometry(0.01, 0.024, 0.01), MAT_STEEL, 0, 0.002, -0.038, 0.3);
      addPart(new THREE.BoxGeometry(0.018, 0.026, 0.018), MAT_DARK_METAL, 0, 0.06, 0.056, -0.4); // hammer
      // Iron sights
      addPart(new THREE.BoxGeometry(0.014, 0.014, 0.018), MAT_CHROME, 0, 0.082, -0.184);
      addPart(new THREE.BoxGeometry(0.034, 0.014, 0.016), MAT_DARK_METAL, 0, 0.082, 0.034);
      attachFlash(0, 0.054, -0.31, 0.72);
      break;
    }

    case 'revolver': {
      addPart(new THREE.BoxGeometry(0.044, 0.14, 0.065), MAT_WOOD, 0, -0.05, 0.03, 0.34); // wooden grip
      addPart(new THREE.BoxGeometry(0.05, 0.065, 0.16), MAT_CHROME, 0, 0.038, -0.03); // frame
      addPart(new THREE.CylinderGeometry(0.042, 0.042, 0.078, 10), MAT_DARK_METAL, 0, 0.042, -0.03, Math.PI / 2); // cylinder
      addPart(new THREE.CylinderGeometry(0.018, 0.018, 0.26, 8), MAT_CHROME, 0, 0.056, -0.21, Math.PI / 2); // long barrel
      addPart(new THREE.BoxGeometry(0.014, 0.024, 0.03), MAT_BRASS, 0, 0.082, -0.32); // sight
      attachFlash(0, 0.056, -0.4, 1.05);
      break;
    }

    case 'shotgun': {
      addPart(new THREE.BoxGeometry(0.056, 0.09, 0.28), MAT_WOOD, 0, 0.0, 0.15, 0.14); // stock
      addPart(new THREE.BoxGeometry(0.062, 0.075, 0.22), MAT_DARK_METAL, 0, 0.035, -0.04); // receiver
      addPart(new THREE.CylinderGeometry(0.021, 0.021, 0.56, 10), MAT_STEEL, 0, 0.052, -0.38, Math.PI / 2); // barrel
      addPart(new THREE.CylinderGeometry(0.018, 0.018, 0.44, 8), MAT_DARK_METAL, 0, 0.018, -0.32, Math.PI / 2); // mag tube
      addPart(new THREE.CylinderGeometry(0.032, 0.032, 0.18, 10), MAT_WOOD, 0, 0.018, -0.26, Math.PI / 2); // pump grip
      attachFlash(0, 0.052, -0.74, 1.45);
      break;
    }

    case 'smg': {
      addPart(new THREE.BoxGeometry(0.048, 0.13, 0.06), MAT_POLYMER, 0, -0.04, 0.01, 0.18); // grip
      addPart(new THREE.BoxGeometry(0.056, 0.082, 0.28), MAT_DARK_METAL, 0, 0.045, -0.06); // body
      addPart(new THREE.BoxGeometry(0.03, 0.19, 0.042), MAT_STEEL, 0, -0.065, -0.14, -0.12); // vertical mag
      addPart(new THREE.CylinderGeometry(0.016, 0.016, 0.16, 8), MAT_STEEL, 0, 0.048, -0.26, Math.PI / 2); // barrel
      addPart(new THREE.BoxGeometry(0.035, 0.024, 0.16), MAT_POLYMER, 0, 0.045, 0.14); // folding stock
      addPart(new THREE.BoxGeometry(0.028, 0.03, 0.06), MAT_LENS, 0, 0.098, -0.05); // compact optic
      attachFlash(0, 0.048, -0.4, 0.85);
      break;
    }

    case 'assault_rifle': {
      addPart(new THREE.BoxGeometry(0.052, 0.1, 0.25), MAT_POLYMER, 0, 0.015, 0.18); // stock
      addPart(new THREE.BoxGeometry(0.046, 0.13, 0.058), MAT_POLYMER, 0, -0.045, 0.02, 0.2); // grip
      addPart(new THREE.BoxGeometry(0.058, 0.085, 0.34), MAT_DARK_METAL, 0, 0.045, -0.06); // receiver
      addPart(new THREE.BoxGeometry(0.034, 0.2, 0.058), MAT_STEEL, 0, -0.075, -0.13, -0.22); // curved mag
      addPart(new THREE.BoxGeometry(0.054, 0.062, 0.24), MAT_POLYMER, 0, 0.042, -0.34); // handguard
      addPart(new THREE.CylinderGeometry(0.016, 0.016, 0.24, 8), MAT_STEEL, 0, 0.048, -0.54, Math.PI / 2); // barrel
      addPart(new THREE.BoxGeometry(0.034, 0.038, 0.11), MAT_STEEL, 0, 0.105, -0.04); // rail optic
      addPart(new THREE.BoxGeometry(0.026, 0.024, 0.02), MAT_LENS, 0, 0.105, -0.1);
      attachFlash(0, 0.048, -0.72, 1.15);
      break;
    }

    case 'sniper_rifle': {
      addPart(new THREE.BoxGeometry(0.056, 0.11, 0.34), MAT_OLIVE, 0, 0.01, 0.22); // buttstock
      addPart(new THREE.BoxGeometry(0.046, 0.13, 0.055), MAT_POLYMER, 0, -0.04, 0.02, 0.2); // grip
      addPart(new THREE.BoxGeometry(0.06, 0.08, 0.42), MAT_DARK_METAL, 0, 0.045, -0.1); // body
      addPart(new THREE.CylinderGeometry(0.018, 0.021, 0.68, 10), MAT_STEEL, 0, 0.052, -0.62, Math.PI / 2); // long barrel
      addPart(new THREE.CylinderGeometry(0.026, 0.026, 0.12, 10), MAT_DARK_METAL, 0, 0.052, -0.96, Math.PI / 2); // muzzle brake
      addPart(new THREE.CylinderGeometry(0.032, 0.028, 0.28, 12), MAT_DARK_METAL, 0, 0.125, -0.14, Math.PI / 2); // scope body
      addPart(new THREE.CylinderGeometry(0.027, 0.027, 0.02, 12), MAT_LENS, 0, 0.125, -0.28, Math.PI / 2); // scope lens
      attachFlash(0, 0.052, -1.08, 1.25);
      break;
    }

    case 'rpg': {
      addPart(new THREE.CylinderGeometry(0.068, 0.068, 1.15, 12), MAT_OLIVE, 0, 0.09, -0.14, Math.PI / 2); // launcher tube
      addPart(new THREE.CylinderGeometry(0.078, 0.078, 0.22, 12), MAT_WOOD, 0, 0.09, -0.05, Math.PI / 2); // heat shield
      addPart(new THREE.CylinderGeometry(0.088, 0.068, 0.16, 12), MAT_DARK_METAL, 0, 0.09, 0.48, Math.PI / 2); // exhaust flare
      addPart(new THREE.BoxGeometry(0.045, 0.16, 0.06), MAT_WOOD, 0, -0.02, 0.0, 0.12); // grip
      addPart(new THREE.ConeGeometry(0.072, 0.26, 10), MAT_LED_RED, 0, 0.09, -0.82, -Math.PI / 2); // warhead tip
      addPart(new THREE.CylinderGeometry(0.055, 0.072, 0.14, 10), MAT_BRASS, 0, 0.09, -0.68, Math.PI / 2); // collar
      attachFlash(0, 0.09, -0.96, 1.6);
      break;
    }

    case 'grenade': {
      addPart(new THREE.SphereGeometry(0.085, 12, 10), MAT_GRENADE, 0, 0.0, -0.02);
      addPart(new THREE.CylinderGeometry(0.036, 0.042, 0.065, 10), MAT_DARK_METAL, 0, 0.085, -0.02);
      addPart(new THREE.BoxGeometry(0.018, 0.09, 0.022), MAT_CHROME, 0.048, 0.05, -0.02, 0, 0, -0.25);
      addPart(new THREE.SphereGeometry(0.018, 8, 8), MAT_LED_RED, 0, 0.12, -0.02);
      break;
    }

    case 'sticky_bomb': {
      addPart(new THREE.BoxGeometry(0.14, 0.08, 0.18), MAT_STICKY, 0, 0.02, -0.03);
      addPart(new THREE.BoxGeometry(0.15, 0.024, 0.19), MAT_BRASS, 0, 0.05, -0.03);
      addPart(new THREE.CylinderGeometry(0.022, 0.022, 0.03, 10), MAT_LED_RED, 0.035, 0.072, -0.05);
      addPart(new THREE.BoxGeometry(0.055, 0.016, 0.07), MAT_LENS, -0.03, 0.068, -0.02);
      break;
    }
  }

  return {
    group,
    muzzleFlash,
    dispose: () => {
      for (const g of ownGeos) g.dispose();
      if (muzzleFlash) {
        muzzleFlash.geometry.dispose();
        (muzzleFlash.material as THREE.Material).dispose();
      }
    },
  };
}

export class WeaponStateManager {
  public equippedId: WeaponId = 'pistol';
  private ammoMap = new Map<WeaponId, SlotAmmo>();
  public cooldown = 0;
  public reloadTimer = 0;
  public isReloading = false;
  public muzzleFlashTimer = 0;
  public recoil = 0;

  constructor(initialWeapon: WeaponId = 'pistol') {
    this.equippedId = WEAPONS.some((w) => w.id === initialWeapon) ? initialWeapon : 'pistol';
    this.refillAll();
  }

  public refillAll(): void {
    for (const w of WEAPONS) {
      this.ammoMap.set(w.id, {
        mag: w.magSize,
        reserve: w.maxReserve,
      });
    }
  }

  public getDef(id: WeaponId = this.equippedId): WeaponDef {
    return getWeaponDef(id);
  }

  public getAmmo(id: WeaponId = this.equippedId): SlotAmmo {
    const cur = this.ammoMap.get(id);
    if (cur) return cur;
    const def = getWeaponDef(id);
    const fresh = { mag: def.magSize, reserve: def.maxReserve };
    this.ammoMap.set(id, fresh);
    return fresh;
  }

  public equip(id: WeaponId): boolean {
    if (!WEAPONS.some((w) => w.id === id)) return false;
    if (this.equippedId === id) return false;
    this.equippedId = id;
    this.isReloading = false;
    this.reloadTimer = 0;
    this.cooldown = 0.14;
    return true;
  }

  public cycle(dir: 1 | -1 = 1): WeaponId {
    const idx = WEAPONS.findIndex((w) => w.id === this.equippedId);
    const next = WEAPONS[(idx + dir + WEAPONS.length) % WEAPONS.length];
    this.equip(next.id);
    return next.id;
  }

  public startReload(): boolean {
    const def = this.getDef();
    if (def.magSize === 0 || this.isReloading) return false;
    const ammo = this.getAmmo();
    if (ammo.mag >= def.magSize || ammo.reserve <= 0) return false;
    this.isReloading = true;
    this.reloadTimer = def.reloadSec;
    return true;
  }

  public tryFire(): 'fired' | 'empty' | 'busy' | 'reloading' {
    const def = this.getDef();
    if (this.isReloading) return 'reloading';
    if (this.cooldown > 0) return 'busy';
    if (def.id === 'fists') {
      this.cooldown = def.fireRateSec;
      return 'fired';
    }
    const ammo = this.getAmmo();
    if (ammo.mag <= 0) {
      if (ammo.reserve > 0) {
        this.startReload();
        return 'reloading';
      }
      return 'empty';
    }
    ammo.mag -= 1;
    this.cooldown = def.fireRateSec;
    this.muzzleFlashTimer = def.kind === 'throwable' ? 0 : 0.065;
    this.recoil = Math.min(1, this.recoil + (def.id === 'rpg' ? 0.95 : def.id === 'shotgun' || def.id === 'sniper_rifle' ? 0.78 : def.id === 'revolver' ? 0.65 : 0.34));
    if (ammo.mag === 0 && ammo.reserve > 0) {
      this.startReload();
    }
    return 'fired';
  }

  public update(dt: number): { reloadFinished: boolean } {
    this.cooldown = Math.max(0, this.cooldown - dt);
    this.muzzleFlashTimer = Math.max(0, this.muzzleFlashTimer - dt);
    this.recoil = Math.max(0, this.recoil - dt * 5.2);

    let reloadFinished = false;
    if (this.isReloading) {
      this.reloadTimer -= dt;
      if (this.reloadTimer <= 0) {
        const def = this.getDef();
        const ammo = this.getAmmo();
        const needed = def.magSize - ammo.mag;
        const take = Math.min(needed, ammo.reserve);
        ammo.mag += take;
        ammo.reserve -= take;
        this.isReloading = false;
        this.reloadTimer = 0;
        reloadFinished = true;
      }
    }
    return { reloadFinished };
  }

  public getReloadPct(): number {
    if (!this.isReloading) return 0;
    const def = this.getDef();
    if (def.reloadSec <= 0) return 0;
    return Math.min(100, Math.max(0, ((def.reloadSec - this.reloadTimer) / def.reloadSec) * 100));
  }

  public getSlotsHud(): WeaponSlotHud[] {
    return WEAPONS.map((w) => {
      const a = this.getAmmo(w.id);
      return {
        id: w.id,
        name: w.name,
        shortName: w.shortName,
        kind: w.kind,
        mag: a.mag,
        magSize: w.magSize,
        reserve: a.reserve,
        keySlot: w.keySlot,
        color: w.color,
      };
    });
  }
}
