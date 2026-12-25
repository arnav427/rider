import * as THREE from 'three';

interface PooledParticle {
  mesh: THREE.Mesh;
  active: boolean;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
  scaleStart: number;
  scaleEnd: number;
  gravity: number;
}

/**
 * Pooled particle FX manager for vehicle damage: engine smoke, flames, impact sparks,
 * and shattered glass shards — zero per-frame mesh allocations.
 */
export class VehicleEffectsManager {
  private scene: THREE.Scene;
  private smokePool: PooledParticle[] = [];
  private firePool: PooledParticle[] = [];
  private sparkPool: PooledParticle[] = [];
  private glassPool: PooledParticle[] = [];

  private smokeGeo = new THREE.SphereGeometry(0.24, 6, 6);
  private fireGeo = new THREE.SphereGeometry(0.22, 6, 6);
  private sparkGeo = new THREE.BoxGeometry(0.06, 0.06, 0.18);
  private glassGeo = new THREE.BoxGeometry(0.09, 0.09, 0.02);

  private smokeMat = new THREE.MeshBasicMaterial({ color: 0x374151, transparent: true, opacity: 0.52, depthWrite: false });
  private fireMat = new THREE.MeshBasicMaterial({ color: 0xf97316, transparent: true, opacity: 0.85, depthWrite: false });
  private sparkMat = new THREE.MeshBasicMaterial({ color: 0xfef08a });
  private glassMat = new THREE.MeshBasicMaterial({ color: 0xbae6fd, transparent: true, opacity: 0.78 });

  constructor(scene: THREE.Scene) {
    this.scene = scene;
    this.allocatePool(this.smokePool, 42, this.smokeGeo, this.smokeMat);
    this.allocatePool(this.firePool, 28, this.fireGeo, this.fireMat);
    this.allocatePool(this.sparkPool, 36, this.sparkGeo, this.sparkMat);
    this.allocatePool(this.glassPool, 24, this.glassGeo, this.glassMat);
  }

  private allocatePool(pool: PooledParticle[], count: number, geo: THREE.BufferGeometry, mat: THREE.Material): void {
    for (let i = 0; i < count; i++) {
      const m = new THREE.Mesh(geo, mat);
      m.visible = false;
      this.scene.add(m);
      pool.push({ mesh: m, active: false, vx: 0, vy: 0, vz: 0, life: 0, maxLife: 1, scaleStart: 1, scaleEnd: 1, gravity: 0 });
    }
  }

  private spawnFrom(
    pool: PooledParticle[],
    x: number,
    y: number,
    z: number,
    vx: number,
    vy: number,
    vz: number,
    maxLife: number,
    scaleStart: number,
    scaleEnd: number,
    gravity: number
  ): void {
    const p = pool.find((item) => !item.active);
    if (!p) return;
    p.active = true;
    p.life = maxLife;
    p.maxLife = maxLife;
    p.vx = vx;
    p.vy = vy;
    p.vz = vz;
    p.scaleStart = scaleStart;
    p.scaleEnd = scaleEnd;
    p.gravity = gravity;
    p.mesh.position.set(x, y, z);
    p.mesh.scale.setScalar(scaleStart);
    p.mesh.visible = true;
  }

  public emitSmoke(x: number, y: number, z: number): void {
    this.spawnFrom(
      this.smokePool,
      x + (Math.random() - 0.5) * 0.4,
      y,
      z + (Math.random() - 0.5) * 0.4,
      (Math.random() - 0.5) * 0.9,
      1.8 + Math.random() * 1.4,
      (Math.random() - 0.5) * 0.9,
      1.3,
      0.8,
      2.4,
      -0.4
    );
  }

  public emitFire(x: number, y: number, z: number): void {
    this.spawnFrom(
      this.firePool,
      x + (Math.random() - 0.5) * 0.5,
      y,
      z + (Math.random() - 0.5) * 0.5,
      (Math.random() - 0.5) * 1.1,
      2.5 + Math.random() * 1.8,
      (Math.random() - 0.5) * 1.1,
      0.55,
      1.0,
      0.25,
      -1.2
    );
  }

  public emitSparks(x: number, y: number, z: number, count = 7): void {
    for (let i = 0; i < count; i++) {
      this.spawnFrom(
        this.sparkPool,
        x,
        y,
        z,
        (Math.random() - 0.5) * 8.5,
        2.5 + Math.random() * 5.2,
        (Math.random() - 0.5) * 8.5,
        0.38,
        1.1,
        0.3,
        16
      );
    }
  }

  public emitGlass(x: number, y: number, z: number, count = 8): void {
    for (let i = 0; i < count; i++) {
      this.spawnFrom(
        this.glassPool,
        x + (Math.random() - 0.5) * 0.6,
        y,
        z + (Math.random() - 0.5) * 0.6,
        (Math.random() - 0.5) * 6.5,
        2.2 + Math.random() * 3.8,
        (Math.random() - 0.5) * 6.5,
        0.85,
        1.0,
        0.6,
        18
      );
    }
  }

  public update(dt: number): void {
    const stepPool = (pool: PooledParticle[]) => {
      for (const p of pool) {
        if (!p.active) continue;
        p.life -= dt;
        if (p.life <= 0) {
          p.active = false;
          p.mesh.visible = false;
          continue;
        }
        p.vy -= p.gravity * dt;
        p.mesh.position.x += p.vx * dt;
        p.mesh.position.y = Math.max(0.05, p.mesh.position.y + p.vy * dt);
        p.mesh.position.z += p.vz * dt;
        p.mesh.rotation.x += dt * 4;
        p.mesh.rotation.y += dt * 3;
        const t = 1 - p.life / p.maxLife;
        p.mesh.scale.setScalar(THREE.MathUtils.lerp(p.scaleStart, p.scaleEnd, t));
      }
    };
    stepPool(this.smokePool);
    stepPool(this.firePool);
    stepPool(this.sparkPool);
    stepPool(this.glassPool);
  }

  public dispose(): void {
    for (const pool of [this.smokePool, this.firePool, this.sparkPool, this.glassPool]) {
      for (const p of pool) this.scene.remove(p.mesh);
      pool.length = 0;
    }
    this.smokeGeo.dispose();
    this.fireGeo.dispose();
    this.sparkGeo.dispose();
    this.glassGeo.dispose();
    this.smokeMat.dispose();
    this.fireMat.dispose();
    this.sparkMat.dispose();
    this.glassMat.dispose();
  }
}
