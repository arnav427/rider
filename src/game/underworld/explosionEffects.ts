import * as THREE from 'three';

interface ActiveProjectile {
  kind: 'rpg' | 'grenade' | 'sticky';
  mesh: THREE.Group;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  fuse: number;
  age: number;
  stuck: boolean;
  stuckTarget?: { x: number; y: number; z: number } | null;
  stuckOffX?: number;
  stuckOffY?: number;
  stuckOffZ?: number;
  damage: number;
  blastRadius: number;
  smokeAccum: number;
  ledMat?: THREE.MeshStandardMaterial;
}

interface ExplosionVfx {
  fireball: THREE.Mesh;
  shockwave: THREE.Mesh;
  light: THREE.PointLight;
  age: number;
  duration: number;
  radius: number;
}

interface ParticleVfx {
  mesh: THREE.Mesh;
  vx: number;
  vy: number;
  vz: number;
  age: number;
  life: number;
  scale0: number;
  grow: number;
  gravity: number;
}

interface TracerVfx {
  line: THREE.Line;
  age: number;
  life: number;
}

interface ScorchDecal {
  mesh: THREE.Mesh;
  age: number;
}

export interface ExplosionImpact {
  x: number;
  y: number;
  z: number;
  radius: number;
  damage: number;
  source: 'rpg' | 'grenade' | 'sticky';
}

const SHARED_SMOKE_GEO = new THREE.SphereGeometry(0.45, 7, 6);
const SHARED_SPARK_GEO = new THREE.BoxGeometry(0.16, 0.16, 0.16);
const SHARED_SCORCH_GEO = new THREE.CircleGeometry(1, 16);
SHARED_SCORCH_GEO.rotateX(-Math.PI / 2);

/**
 * Arcade-style fictional projectile, tracer, and explosion VFX manager.
 * Properly disposes transient meshes and materials when effects finish or on dispose().
 */
export class ExplosionEffectsManager {
  private scene: THREE.Scene;
  private projectiles: ActiveProjectile[] = [];
  private explosions: ExplosionVfx[] = [];
  private particles: ParticleVfx[] = [];
  private tracers: TracerVfx[] = [];
  private scorches: ScorchDecal[] = [];
  private onExplode: (impact: ExplosionImpact) => void;
  private onBeep: () => void;
  private checkSolid: (x: number, z: number, r: number, y: number) => boolean;

  constructor(
    scene: THREE.Scene,
    opts: {
      onExplode: (impact: ExplosionImpact) => void;
      onBeep: () => void;
      checkSolid: (x: number, z: number, r: number, y: number) => boolean;
    }
  ) {
    this.scene = scene;
    this.onExplode = opts.onExplode;
    this.onBeep = opts.onBeep;
    this.checkSolid = opts.checkSolid;
  }

  public getStickyCount(): number {
    let c = 0;
    for (const p of this.projectiles) if (p.kind === 'sticky') c += 1;
    return c;
  }

  public spawnTracer(from: THREE.Vector3, to: THREE.Vector3, color = 0xfef08a): void {
    const geo = new THREE.BufferGeometry().setFromPoints([from.clone(), to.clone()]);
    const mat = new THREE.LineBasicMaterial({ color, transparent: true, opacity: 0.9 });
    const line = new THREE.Line(geo, mat);
    this.scene.add(line);
    this.tracers.push({ line, age: 0, life: 0.085 });
  }

  public spawnRpgRocket(origin: THREE.Vector3, dir: THREE.Vector3, damage: number, blastRadius: number): void {
    const g = new THREE.Group();
    const body = new THREE.Mesh(
      new THREE.CylinderGeometry(0.08, 0.08, 0.65, 8),
      new THREE.MeshStandardMaterial({ color: 0x3f4f36, roughness: 0.55, metalness: 0.45 })
    );
    body.rotation.x = Math.PI / 2;
    g.add(body);
    const tip = new THREE.Mesh(
      new THREE.ConeGeometry(0.095, 0.24, 8),
      new THREE.MeshStandardMaterial({ color: 0xef4444, emissive: 0xdc2626, emissiveIntensity: 0.6 })
    );
    tip.rotation.x = -Math.PI / 2;
    tip.position.z = -0.42;
    g.add(tip);
    const flame = new THREE.Mesh(
      new THREE.SphereGeometry(0.14, 7, 6),
      new THREE.MeshBasicMaterial({ color: 0xfb923c })
    );
    flame.position.z = 0.36;
    g.add(flame);

    g.position.copy(origin);
    const look = origin.clone().add(dir);
    g.lookAt(look);
    g.rotateY(Math.PI);
    this.scene.add(g);

    const speed = 56;
    this.projectiles.push({
      kind: 'rpg',
      mesh: g,
      x: origin.x,
      y: origin.y,
      z: origin.z,
      vx: dir.x * speed,
      vy: dir.y * speed,
      vz: dir.z * speed,
      fuse: 4.5,
      age: 0,
      stuck: false,
      damage,
      blastRadius,
      smokeAccum: 0,
    });
  }

  public spawnThrowable(
    kind: 'grenade' | 'sticky',
    origin: THREE.Vector3,
    dir: THREE.Vector3,
    damage: number,
    blastRadius: number
  ): void {
    const g = new THREE.Group();
    const ledMat = new THREE.MeshStandardMaterial({
      color: kind === 'sticky' ? 0xf43f5e : 0xfacc15,
      emissive: kind === 'sticky' ? 0xf43f5e : 0xfacc15,
      emissiveIntensity: 1.8,
      roughness: 0.25,
    });
    if (kind === 'grenade') {
      const body = new THREE.Mesh(
        new THREE.SphereGeometry(0.16, 10, 8),
        new THREE.MeshStandardMaterial({ color: 0x4d7c0f, roughness: 0.55, metalness: 0.32 })
      );
      g.add(body);
      const led = new THREE.Mesh(new THREE.SphereGeometry(0.055, 6, 6), ledMat);
      led.position.y = 0.17;
      g.add(led);
    } else {
      const body = new THREE.Mesh(
        new THREE.BoxGeometry(0.28, 0.12, 0.34),
        new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.45, metalness: 0.5 })
      );
      g.add(body);
      const led = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.05, 8), ledMat);
      led.position.y = 0.08;
      g.add(led);
    }
    g.position.copy(origin);
    this.scene.add(g);

    const speed = kind === 'grenade' ? 21 : 17;
    this.projectiles.push({
      kind,
      mesh: g,
      x: origin.x,
      y: origin.y,
      z: origin.z,
      vx: dir.x * speed,
      vy: Math.max(4.8, dir.y * speed + 5.2),
      vz: dir.z * speed,
      fuse: kind === 'grenade' ? 2.4 : 999,
      age: 0,
      stuck: false,
      damage,
      blastRadius,
      smokeAccum: 0,
      ledMat,
    });
  }

  public attachStickyNear(targets: Array<{ x: number; y: number; z: number; radius: number }>): void {
    for (const p of this.projectiles) {
      if (p.kind !== 'sticky' || !p.stuck || p.stuckTarget) continue;
      for (const t of targets) {
        if (Math.hypot(p.x - t.x, p.z - t.z) <= t.radius + 1.4 && Math.abs(p.y - t.y) < 3.2) {
          p.stuckTarget = t;
          p.stuckOffX = p.x - t.x;
          p.stuckOffY = p.y - t.y;
          p.stuckOffZ = p.z - t.z;
          break;
        }
      }
    }
  }

  public detonateStickies(): number {
    const stickies = this.projectiles.filter((p) => p.kind === 'sticky');
    if (stickies.length === 0) return 0;
    this.projectiles = this.projectiles.filter((p) => p.kind !== 'sticky');
    for (const p of stickies) {
      this.disposeGroup(p.mesh);
      this.scene.remove(p.mesh);
      this.triggerExplosion(p.x, p.y, p.z, p.blastRadius, p.damage, 'sticky');
    }
    return stickies.length;
  }

  public triggerExplosion(x: number, y: number, z: number, radius: number, damage: number, source: ExplosionImpact['source'] = 'grenade'): void {
    const fireMat = new THREE.MeshBasicMaterial({ color: 0xff8a1f, transparent: true, opacity: 0.95, depthWrite: false });
    const fireball = new THREE.Mesh(new THREE.SphereGeometry(1, 14, 12), fireMat);
    fireball.position.set(x, Math.max(0.8, y + 0.6), z);
    this.scene.add(fireball);

    const ringGeo = new THREE.RingGeometry(0.65, 1.0, 24);
    ringGeo.rotateX(-Math.PI / 2);
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0xfde68a,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.88,
      depthWrite: false,
    });
    const shockwave = new THREE.Mesh(ringGeo, ringMat);
    shockwave.position.set(x, Math.max(0.12, y + 0.12), z);
    this.scene.add(shockwave);

    const light = new THREE.PointLight(0xffa040, 12, radius * 3.8);
    light.position.set(x, Math.max(1.5, y + 1.8), z);
    this.scene.add(light);

    this.explosions.push({ fireball, shockwave, light, age: 0, duration: 0.72, radius });

    // Ground scorch mark
    const scorchMat = new THREE.MeshBasicMaterial({
      color: 0x0f1012,
      transparent: true,
      opacity: 0.58,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
    });
    const scorch = new THREE.Mesh(SHARED_SCORCH_GEO, scorchMat);
    scorch.scale.setScalar(radius * 0.52);
    scorch.position.set(x, 0.06, z);
    this.scene.add(scorch);
    this.scorches.push({ mesh: scorch, age: 0 });
    if (this.scorches.length > 18) {
      const old = this.scorches.shift()!;
      this.scene.remove(old.mesh);
      (old.mesh.material as THREE.Material).dispose();
    }

    // Smoke plumes
    for (let i = 0; i < 12; i++) {
      const ang = (i / 12) * Math.PI * 2 + Math.random() * 0.4;
      const spd = 2.5 + Math.random() * 6.5;
      const mat = new THREE.MeshBasicMaterial({
        color: i % 3 === 0 ? 0x1f2937 : i % 3 === 1 ? 0x475569 : 0xf97316,
        transparent: true,
        opacity: 0.78,
        depthWrite: false,
      });
      const m = new THREE.Mesh(SHARED_SMOKE_GEO, mat);
      m.position.set(x + Math.cos(ang) * 0.8, Math.max(0.5, y + 0.8), z + Math.sin(ang) * 0.8);
      this.scene.add(m);
      this.particles.push({
        mesh: m,
        vx: Math.cos(ang) * spd,
        vy: 5 + Math.random() * 7.5,
        vz: Math.sin(ang) * spd,
        age: 0,
        life: 0.9 + Math.random() * 0.8,
        scale0: 0.8 + Math.random() * 0.7,
        grow: 3.1,
        gravity: -1.5,
      });
    }

    // Bright sparks
    for (let i = 0; i < 14; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = 6 + Math.random() * 14;
      const mat = new THREE.MeshBasicMaterial({
        color: i % 2 === 0 ? 0xfef08a : 0xfb923c,
        transparent: true,
        opacity: 0.95,
      });
      const m = new THREE.Mesh(SHARED_SPARK_GEO, mat);
      m.position.set(x, Math.max(0.6, y + 0.7), z);
      this.scene.add(m);
      this.particles.push({
        mesh: m,
        vx: Math.cos(ang) * spd,
        vy: 6 + Math.random() * 12,
        vz: Math.sin(ang) * spd,
        age: 0,
        life: 0.45 + Math.random() * 0.35,
        scale0: 0.9 + Math.random() * 0.5,
        grow: -0.6,
        gravity: 20,
      });
    }

    this.onExplode({ x, y, z, radius, damage, source });
  }

  public spawnImpactSpark(x: number, y: number, z: number, color = 0xfef08a): void {
    for (let i = 0; i < 4; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = 2 + Math.random() * 5;
      const mat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.9 });
      const m = new THREE.Mesh(SHARED_SPARK_GEO, mat);
      m.scale.setScalar(0.55);
      m.position.set(x, y, z);
      this.scene.add(m);
      this.particles.push({
        mesh: m,
        vx: Math.cos(ang) * spd,
        vy: 2.5 + Math.random() * 4,
        vz: Math.sin(ang) * spd,
        age: 0,
        life: 0.22 + Math.random() * 0.14,
        scale0: 0.55,
        grow: -0.9,
        gravity: 16,
      });
    }
  }

  public update(dt: number, stickyTargets?: Array<{ x: number; y: number; z: number; radius: number }>): void {
    // 1. Update active projectiles
    const surviving: ActiveProjectile[] = [];
    for (const p of this.projectiles) {
      p.age += dt;
      if (p.kind === 'rpg') {
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.z += p.vz * dt;
        p.vy -= 0.45 * dt;
        p.mesh.position.set(p.x, p.y, p.z);
        p.smokeAccum += dt;
        if (p.smokeAccum >= 0.03) {
          p.smokeAccum = 0;
          const mat = new THREE.MeshBasicMaterial({ color: 0xd1d5db, transparent: true, opacity: 0.55, depthWrite: false });
          const m = new THREE.Mesh(SHARED_SMOKE_GEO, mat);
          m.position.set(p.x, p.y, p.z);
          this.scene.add(m);
          this.particles.push({ mesh: m, vx: 0, vy: 0.8, vz: 0, age: 0, life: 0.55, scale0: 0.42, grow: 1.8, gravity: 0 });
        }
        const hitGround = p.y <= 0.25;
        const hitWall = this.checkSolid(p.x, p.z, 0.4, p.y);
        const hitTarget = stickyTargets?.some((t) => Math.hypot(p.x - t.x, p.z - t.z) < t.radius + 0.65 && Math.abs(p.y - (t.y + 1)) < 2.2);
        if (hitGround || hitWall || hitTarget || p.age >= p.fuse) {
          this.disposeGroup(p.mesh);
          this.scene.remove(p.mesh);
          this.triggerExplosion(p.x, Math.max(0.2, p.y), p.z, p.blastRadius, p.damage, 'rpg');
          continue;
        }
      } else if (p.kind === 'grenade') {
        p.fuse -= dt;
        p.vy -= 21 * dt;
        const nx = p.x + p.vx * dt;
        const nz = p.z + p.vz * dt;
        if (this.checkSolid(nx, nz, 0.25, p.y)) {
          p.vx *= -0.42;
          p.vz *= -0.42;
        } else {
          p.x = nx;
          p.z = nz;
        }
        p.y += p.vy * dt;
        if (p.y <= 0.16) {
          p.y = 0.16;
          if (Math.abs(p.vy) > 1.2) {
            p.vy = -p.vy * 0.46;
            p.vx *= 0.72;
            p.vz *= 0.72;
          } else {
            p.vy = 0;
            p.vx *= 0.85;
            p.vz *= 0.85;
          }
        }
        p.mesh.position.set(p.x, p.y, p.z);
        p.mesh.rotation.x += dt * 7;
        p.mesh.rotation.z += dt * 5;
        if (p.ledMat) {
          const blinkRate = p.fuse < 0.8 ? 22 : 8;
          const on = Math.sin(p.age * blinkRate) > 0;
          p.ledMat.emissiveIntensity = on ? 3.2 : 0.2;
          if (on && Math.floor((p.age - dt) * (p.fuse < 0.8 ? 4 : 2)) !== Math.floor(p.age * (p.fuse < 0.8 ? 4 : 2))) {
            this.onBeep();
          }
        }
        if (p.fuse <= 0) {
          this.disposeGroup(p.mesh);
          this.scene.remove(p.mesh);
          this.triggerExplosion(p.x, p.y, p.z, p.blastRadius, p.damage, 'grenade');
          continue;
        }
      } else {
        // Fictional sticky charge
        if (!p.stuck) {
          p.vy -= 20 * dt;
          const nx = p.x + p.vx * dt;
          const nz = p.z + p.vz * dt;
          const hitWall = this.checkSolid(nx, nz, 0.28, p.y);
          const hitVeh = stickyTargets?.find((t) => Math.hypot(nx - t.x, nz - t.z) < t.radius + 0.5 && Math.abs(p.y - (t.y + 1)) < 2.1);
          if (hitVeh) {
            p.stuck = true;
            p.stuckTarget = hitVeh;
            p.stuckOffX = p.x - hitVeh.x;
            p.stuckOffY = Math.max(0.5, p.y - hitVeh.y);
            p.stuckOffZ = p.z - hitVeh.z;
            this.onBeep();
          } else if (hitWall) {
            p.stuck = true;
            this.onBeep();
          } else {
            p.x = nx;
            p.z = nz;
            p.y += p.vy * dt;
            if (p.y <= 0.12) {
              p.y = 0.12;
              p.stuck = true;
              this.onBeep();
            }
          }
        } else if (p.stuckTarget) {
          p.x = p.stuckTarget.x + (p.stuckOffX ?? 0);
          p.y = p.stuckTarget.y + (p.stuckOffY ?? 0.6);
          p.z = p.stuckTarget.z + (p.stuckOffZ ?? 0);
        }
        p.mesh.position.set(p.x, p.y, p.z);
        if (p.ledMat) {
          p.ledMat.emissiveIntensity = Math.sin(p.age * 7) > 0 ? 3.2 : 0.25;
        }
      }
      surviving.push(p);
    }
    this.projectiles = surviving;

    // 2. Update active explosions
    const expAlive: ExplosionVfx[] = [];
    for (const e of this.explosions) {
      e.age += dt;
      const t = e.age / e.duration;
      if (t >= 1) {
        this.scene.remove(e.fireball);
        this.scene.remove(e.shockwave);
        this.scene.remove(e.light);
        e.fireball.geometry.dispose();
        (e.fireball.material as THREE.Material).dispose();
        e.shockwave.geometry.dispose();
        (e.shockwave.material as THREE.Material).dispose();
        continue;
      }
      const easeOut = 1 - Math.pow(1 - t, 3);
      e.fireball.scale.setScalar(0.8 + easeOut * e.radius * 0.68);
      (e.fireball.material as THREE.MeshBasicMaterial).opacity = Math.max(0, 1 - t * 1.15);
      e.shockwave.scale.setScalar(1 + easeOut * e.radius * 1.35);
      (e.shockwave.material as THREE.MeshBasicMaterial).opacity = Math.max(0, (1 - t) * 0.85);
      e.light.intensity = Math.max(0, (1 - t) * 14);
      expAlive.push(e);
    }
    this.explosions = expAlive;

    // 3. Update particles
    const partAlive: ParticleVfx[] = [];
    for (const pt of this.particles) {
      pt.age += dt;
      const t = pt.age / pt.life;
      if (t >= 1) {
        this.scene.remove(pt.mesh);
        (pt.mesh.material as THREE.Material).dispose();
        continue;
      }
      pt.vy -= pt.gravity * dt;
      pt.mesh.position.x += pt.vx * dt;
      pt.mesh.position.y = Math.max(0.08, pt.mesh.position.y + pt.vy * dt);
      pt.mesh.position.z += pt.vz * dt;
      pt.mesh.scale.setScalar(Math.max(0.05, pt.scale0 + t * pt.grow));
      (pt.mesh.material as THREE.MeshBasicMaterial).opacity = Math.max(0, (1 - t) * 0.8);
      partAlive.push(pt);
    }
    this.particles = partAlive;

    // 4. Update bullet tracers
    const trAlive: TracerVfx[] = [];
    for (const tr of this.tracers) {
      tr.age += dt;
      if (tr.age >= tr.life) {
        this.scene.remove(tr.line);
        tr.line.geometry.dispose();
        (tr.line.material as THREE.Material).dispose();
        continue;
      }
      (tr.line.material as THREE.LineBasicMaterial).opacity = Math.max(0, 1 - tr.age / tr.life);
      trAlive.push(tr);
    }
    this.tracers = trAlive;

    // 5. Fade old scorch decals
    const scAlive: ScorchDecal[] = [];
    for (const s of this.scorches) {
      s.age += dt;
      if (s.age > 32) {
        this.scene.remove(s.mesh);
        (s.mesh.material as THREE.Material).dispose();
        continue;
      }
      if (s.age > 24) {
        (s.mesh.material as THREE.MeshBasicMaterial).opacity = 0.58 * (1 - (s.age - 24) / 8);
      }
      scAlive.push(s);
    }
    this.scorches = scAlive;
  }

  private disposeGroup(g: THREE.Group): void {
    g.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        const m = obj as THREE.Mesh;
        m.geometry?.dispose();
        if (Array.isArray(m.material)) m.material.forEach((mm) => mm.dispose());
        else m.material?.dispose();
      }
    });
  }

  public dispose(): void {
    for (const p of this.projectiles) {
      this.disposeGroup(p.mesh);
      this.scene.remove(p.mesh);
    }
    this.projectiles = [];
    for (const e of this.explosions) {
      this.scene.remove(e.fireball);
      this.scene.remove(e.shockwave);
      this.scene.remove(e.light);
      e.fireball.geometry.dispose();
      (e.fireball.material as THREE.Material).dispose();
      e.shockwave.geometry.dispose();
      (e.shockwave.material as THREE.Material).dispose();
    }
    this.explosions = [];
    for (const pt of this.particles) {
      this.scene.remove(pt.mesh);
      (pt.mesh.material as THREE.Material).dispose();
    }
    this.particles = [];
    for (const tr of this.tracers) {
      this.scene.remove(tr.line);
      tr.line.geometry.dispose();
      (tr.line.material as THREE.Material).dispose();
    }
    this.tracers = [];
    for (const s of this.scorches) {
      this.scene.remove(s.mesh);
      (s.mesh.material as THREE.Material).dispose();
    }
    this.scorches = [];
  }
}
