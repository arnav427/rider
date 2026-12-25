import * as THREE from 'three';
import { assetManager, type LoadedAssetRecord } from '../assetManager';
import {
  getNpcModelUrl,
  NPC_MODEL_FILES,
  type NpcModelFile,
  type NpcRosterEntry,
  type NpcRosterRole,
} from './npcRoster';

export type NpcAnimClipName = 'Idle' | 'Walk' | 'Run' | 'Drive' | 'HitReact' | 'Death';

export const NPC_CROSSFADE_SEC = 0.2;
export const NPC_ACTIVE_LIMIT = 12;
export const NPC_DESPAWN_DIST_M = 80;
export const NPC_THROTTLE_DIST_M = 30;
export const NPC_THROTTLE_STEP_SEC = 0.1; // 10 fps mixer updates beyond 30 m
export const NPC_NAMEPLATE_DIST_M = 8;
export const NPC_NO_CULL_DIST_M = 22; // frustumCulled = false ONLY on NPCs near player
export const NPC_RESPAWN_AFTER_DEATH_SEC = 20;
export const NPC_DRIVER_SEAT_OFFSET_Y = -0.5;

const FOOT_BONE_RE = /^(foot_l|foot_r|ball_l|ball_r)$/i;
const _footWorld = new THREE.Vector3();

function createNameplateTexture(name: string, role: NpcRosterRole): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 64;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.clearRect(0, 0, canvas.width, canvas.height);
  const bg = role === 'police' ? 'rgba(15, 23, 42, 0.86)' : 'rgba(10, 12, 18, 0.78)';
  const border = role === 'police' ? '#3b82f6' : 'rgba(255,255,255,0.28)';

  ctx.fillStyle = bg;
  ctx.strokeStyle = border;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.roundRect(12, 10, 232, 44, 10);
  ctx.fill();
  ctx.stroke();

  ctx.font = 'bold 24px system-ui, -apple-system, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = role === 'police' ? '#bfdbfe' : '#f8fafc';
  ctx.fillText(name, 128, 33, 212);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Self-contained rigged NPC instance cloned once via `SkeletonUtils.clone` with its own
 * `AnimationMixer`, cross-fading state machine, floating 8 m nameplate, feet-clipping guard,
 * and near-player `frustumCulled` control.
 */
export class NpcActor {
  public readonly root: THREE.Group;
  public readonly model: NpcModelFile;
  public rosterId: string;
  public name: string;
  public role: NpcRosterRole;

  private cloned: THREE.Object3D | null = null;
  private mixer: THREE.AnimationMixer | null = null;
  private actions = new Map<NpcAnimClipName, THREE.AnimationAction>();
  private meshes: THREE.Mesh[] = [];
  private footBones: THREE.Object3D[] = [];
  private currentClip: NpcAnimClipName | null = null;
  private moveTargetClip: 'Idle' | 'Walk' | 'Run' = 'Idle';
  private moveSpeed = 0;
  private hitReactTimer = 0;
  private isDead = false;
  private isSeated = false;
  private feetHidden = false;
  private throttleAccum = 0;
  private seatedFootCheckTimer = 0;
  private nearNoCull = false;

  private shadowMesh: THREE.Mesh | null = null;
  private nameSprite: THREE.Sprite | null = null;
  private nameMat: THREE.SpriteMaterial | null = null;
  private nameTex: THREE.CanvasTexture | null = null;
  private onFinishedBound: (e: { action: THREE.AnimationAction }) => void;

  public inUse = false;

  constructor(entry: NpcRosterEntry, shadowTex?: THREE.Texture) {
    this.rosterId = entry.id;
    this.name = entry.name;
    this.model = entry.model;
    this.role = entry.role;

    this.root = new THREE.Group();
    this.root.name = `NpcActor_${entry.id}_${entry.model}`;
    this.root.rotation.order = 'YXZ';

    if (shadowTex) {
      const geo = new THREE.PlaneGeometry(0.95, 0.95);
      const mat = new THREE.MeshBasicMaterial({
        map: shadowTex,
        transparent: true,
        opacity: 0.42,
        depthWrite: false,
      });
      const sm = new THREE.Mesh(geo, mat);
      sm.rotation.x = -Math.PI / 2;
      sm.position.y = 0.03;
      this.root.add(sm);
      this.shadowMesh = sm;
    }

    this.nameMat = new THREE.SpriteMaterial({
      transparent: true,
      depthTest: false,
      depthWrite: false,
    });
    this.nameSprite = new THREE.Sprite(this.nameMat);
    this.nameSprite.position.set(0, 2.08, 0);
    this.nameSprite.scale.set(1.55, 0.39, 1);
    this.nameSprite.visible = false;
    this.nameSprite.renderOrder = 25;
    this.root.add(this.nameSprite);
    this.setIdentity(entry);

    this.onFinishedBound = (e) => {
      const hitAct = this.actions.get('HitReact');
      if (hitAct && e.action === hitAct && !this.isDead) {
        this.hitReactTimer = 0;
        if (this.isSeated) {
          this.playClip('Drive', NPC_CROSSFADE_SEC, true);
        } else {
          this.playClip(this.moveTargetClip, NPC_CROSSFADE_SEC, true);
        }
      }
    };
  }

  public bindRecord(record: LoadedAssetRecord): void {
    if (this.cloned) return;
    const cloned = assetManager.cloneSkinned(record);
    // Models face +Z with feet at y = 0 in metres; rotate PI so local forward aligns with game -Z!
    cloned.rotation.set(0, Math.PI, 0);
    cloned.position.set(0, 0, 0);
    cloned.scale.set(1, 1, 1);

    this.meshes.length = 0;
    this.footBones.length = 0;
    cloned.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        const m = obj as THREE.Mesh;
        m.castShadow = true;
        m.receiveShadow = true;
        m.frustumCulled = true;
        this.meshes.push(m);
      }
      if (FOOT_BONE_RE.test(obj.name || '')) {
        this.footBones.push(obj);
      }
    });

    this.root.add(cloned);
    this.cloned = cloned;

    const mixer = new THREE.AnimationMixer(cloned);
    mixer.addEventListener('finished', this.onFinishedBound);
    this.mixer = mixer;

    this.actions.clear();
    for (const clip of record.animations) {
      const n = clip.name as NpcAnimClipName;
      if (!['Idle', 'Walk', 'Run', 'Drive', 'HitReact', 'Death'].includes(n)) continue;
      const action = mixer.clipAction(clip);
      if (n === 'HitReact') {
        action.setLoop(THREE.LoopOnce, 1);
        action.clampWhenFinished = false;
      } else if (n === 'Death') {
        action.setLoop(THREE.LoopOnce, 1);
        action.clampWhenFinished = true;
      } else {
        action.setLoop(THREE.LoopRepeat, Infinity);
      }
      this.actions.set(n, action);
    }

    // Start immediately in the current intended state
    this.currentClip = null;
    if (this.isDead) {
      this.playClip('Death', 0.0, false);
    } else if (this.isSeated) {
      this.playClip('Drive', 0.0, true);
    } else {
      this.playClip(this.moveTargetClip, 0.0, true);
    }
    this.applyFrustumCullFlag(this.nearNoCull);
  }

  public isLoaded(): boolean {
    return this.cloned !== null;
  }

  public setIdentity(entry: NpcRosterEntry): void {
    this.rosterId = entry.id;
    this.name = entry.name;
    this.role = entry.role;
    this.root.name = `NpcActor_${entry.id}_${this.model}`;

    if (this.nameMat) {
      if (this.nameTex) {
        this.nameTex.dispose();
        this.nameTex = null;
      }
      const tex = createNameplateTexture(entry.name, entry.role);
      if (tex) {
        this.nameTex = tex;
        this.nameMat.map = tex;
        this.nameMat.needsUpdate = true;
      }
    }
  }

  public resetForReuse(entry: NpcRosterEntry): void {
    this.setIdentity(entry);
    this.isDead = false;
    this.isSeated = false;
    this.hitReactTimer = 0;
    this.moveSpeed = 0;
    this.moveTargetClip = 'Idle';
    this.throttleAccum = 0;
    this.seatedFootCheckTimer = 0;
    this.setFeetHidden(false);
    if (this.shadowMesh) this.shadowMesh.visible = true;
    this.root.rotation.set(0, 0, 0);
    this.root.visible = true;

    if (this.mixer) {
      this.mixer.stopAllAction();
    }
    this.currentClip = null;
    this.playClip('Idle', 0.0, true);
  }

  private playClip(name: NpcAnimClipName, fadeSec: number, restartIfDifferentOnly: boolean): void {
    if (!this.mixer) return;
    if (this.isDead && name !== 'Death') return;
    const next = this.actions.get(name);
    if (!next) return;
    if (restartIfDifferentOnly && this.currentClip === name) return;

    const prev = this.currentClip ? this.actions.get(this.currentClip) : undefined;
    next.enabled = true;
    next.setEffectiveWeight(1);
    next.reset();

    if (prev && prev !== next && fadeSec > 0) {
      prev.crossFadeTo(next, fadeSec, false);
    } else if (prev && prev !== next) {
      prev.stop();
    }
    next.play();
    this.currentClip = name;
  }

  public setFeetHidden(hidden: boolean): void {
    if (this.feetHidden === hidden) return;
    this.feetHidden = hidden;
    const s = hidden ? 0.001 : 1.0;
    for (let i = 0; i < this.footBones.length; i++) {
      this.footBones[i].scale.set(s, s, s);
    }
  }

  public setSeated(seated: boolean, carFloorWorldY?: number): void {
    this.isSeated = seated;
    if (this.shadowMesh) this.shadowMesh.visible = !seated && !this.isDead;
    if (seated) {
      this.seatedFootCheckTimer = 0.5;
      if (!this.isDead) this.playClip('Drive', NPC_CROSSFADE_SEC, true);
      if (carFloorWorldY !== undefined && this.footBones.length > 0 && this.cloned) {
        this.root.updateMatrixWorld(true);
        let clipping = false;
        for (let i = 0; i < this.footBones.length; i++) {
          this.footBones[i].getWorldPosition(_footWorld);
          if (_footWorld.y < carFloorWorldY + 0.14) {
            clipping = true;
            break;
          }
        }
        this.setFeetHidden(clipping);
      } else {
        this.setFeetHidden(true);
      }
    } else {
      this.setFeetHidden(false);
    }
  }

  public triggerHitReact(): void {
    if (this.isDead) return;
    this.hitReactTimer = 0.6;
    if (this.actions.has('HitReact')) {
      this.playClip('HitReact', NPC_CROSSFADE_SEC, false);
    }
  }

  public triggerDeath(): void {
    if (this.isDead) return;
    this.isDead = true;
    this.isSeated = false;
    this.hitReactTimer = 0;
    this.setFeetHidden(false);
    if (this.shadowMesh) this.shadowMesh.visible = false;
    if (this.nameSprite) this.nameSprite.visible = false;
    this.playClip('Death', NPC_CROSSFADE_SEC, false);
  }

  public isDeadState(): boolean {
    return this.isDead;
  }

  public getCurrentClipName(): NpcAnimClipName | null {
    return this.currentClip;
  }

  private applyFrustumCullFlag(near: boolean): void {
    const cull = !near;
    for (let i = 0; i < this.meshes.length; i++) {
      this.meshes[i].frustumCulled = cull;
    }
  }

  /**
   * Updates movement animation selection, speed matching (`timeScale`), nameplate visibility (<= 8 m),
   * near-player `frustumCulled = false` toggle, and 10 fps mixer throttling beyond 30 m.
   */
  public update(opts: {
    dt: number;
    speed: number;
    sprinting: boolean;
    distToPlayer: number;
    carFloorWorldY?: number;
  }): void {
    const { dt, speed, sprinting, distToPlayer, carFloorWorldY } = opts;

    // 1. frustumCulled = false ONLY when near player
    const isNear = distToPlayer <= NPC_NO_CULL_DIST_M;
    if (isNear !== this.nearNoCull) {
      this.nearNoCull = isNear;
      this.applyFrustumCullFlag(isNear);
    }

    // 2. Floating nameplate visible ONLY within 8 m while alive & on foot
    if (this.nameSprite) {
      this.nameSprite.visible = !this.isDead && !this.isSeated && distToPlayer <= NPC_NAMEPLATE_DIST_M;
    }

    // 3. Determine clip & match Walk/Run playback speed to avoid sliding
    this.moveSpeed = speed;
    if (!this.isDead && !this.isSeated) {
      if (this.hitReactTimer > 0) {
        this.hitReactTimer = Math.max(0, this.hitReactTimer - dt);
        if (this.hitReactTimer <= 0 && this.currentClip === 'HitReact') {
          this.playClip(this.moveTargetClip, NPC_CROSSFADE_SEC, true);
        }
      }

      if (speed > 3.1 || (sprinting && speed > 0.6)) {
        this.moveTargetClip = 'Run';
      } else if (speed > 0.25) {
        this.moveTargetClip = 'Walk';
      } else {
        this.moveTargetClip = 'Idle';
      }

      if (this.hitReactTimer <= 0 && this.currentClip !== this.moveTargetClip) {
        this.playClip(this.moveTargetClip, NPC_CROSSFADE_SEC, true);
      }

      const walkAct = this.actions.get('Walk');
      if (walkAct) {
        walkAct.setEffectiveTimeScale(Math.max(0.55, Math.min(2.2, speed / 1.45)));
      }
      const runAct = this.actions.get('Run');
      if (runAct) {
        runAct.setEffectiveTimeScale(Math.max(0.65, Math.min(2.0, speed / 4.2)));
      }
    } else if (this.isSeated && !this.isDead && carFloorWorldY !== undefined && this.footBones.length > 0 && this.cloned && distToPlayer <= 25) {
      this.seatedFootCheckTimer -= dt;
      if (this.seatedFootCheckTimer <= 0) {
        this.seatedFootCheckTimer = 0.5;
        this.root.updateMatrixWorld(true);
        let clipping = false;
        for (let i = 0; i < this.footBones.length; i++) {
          this.footBones[i].getWorldPosition(_footWorld);
          if (_footWorld.y < carFloorWorldY + 0.14) {
            clipping = true;
            break;
          }
        }
        this.setFeetHidden(clipping);
      }
    }

    // 4. Throttle mixer updates beyond 30 m to 10 fps (0.1 s step)
    if (!this.mixer) return;
    if (distToPlayer > NPC_THROTTLE_DIST_M && !this.isDead) {
      this.throttleAccum += dt;
      if (this.throttleAccum >= NPC_THROTTLE_STEP_SEC) {
        this.mixer.update(this.throttleAccum);
        this.throttleAccum = 0;
      }
    } else {
      if (this.throttleAccum > 0) {
        this.mixer.update(this.throttleAccum + dt);
        this.throttleAccum = 0;
      } else {
        this.mixer.update(dt);
      }
    }
  }

  public dispose(): void {
    if (this.mixer) {
      this.mixer.removeEventListener('finished', this.onFinishedBound);
      this.mixer.stopAllAction();
      if (this.cloned) this.mixer.uncacheRoot(this.cloned);
      this.mixer = null;
    }
    this.actions.clear();
    if (this.nameTex) {
      this.nameTex.dispose();
      this.nameTex = null;
    }
    this.nameMat?.dispose();
    this.nameMat = null;
    if (this.shadowMesh) {
      this.shadowMesh.geometry.dispose();
      (this.shadowMesh.material as THREE.Material).dispose();
      this.shadowMesh = null;
    }
    this.cloned?.removeFromParent();
    this.cloned = null;
    this.root.removeFromParent();
    this.meshes.length = 0;
    this.footBones.length = 0;
  }
}

/**
 * Shared loader + reuse pool for all 8 rigged `npc_*.glb` models.
 * Loads each GLB exactly once via `assetManager`, clones skeletons with `SkeletonUtils.clone`,
 * and recycles released `NpcActor` instances by appearance model to avoid runtime cloning cost.
 */
export class NpcModelPool {
  private static _shared: NpcModelPool | null = null;
  public static getShared(shadowTex?: THREE.Texture): NpcModelPool {
    if (!NpcModelPool._shared) {
      NpcModelPool._shared = new NpcModelPool(shadowTex);
    } else if (shadowTex && !NpcModelPool._shared.shadowTex) {
      NpcModelPool._shared.shadowTex = shadowTex;
    }
    return NpcModelPool._shared;
  }

  private shadowTex?: THREE.Texture;
  private records = new Map<NpcModelFile, LoadedAssetRecord>();
  private loadingStarted = false;
  private idleByModel = new Map<NpcModelFile, NpcActor[]>();
  private pendingActors: NpcActor[] = [];

  constructor(shadowTex?: THREE.Texture) {
    this.shadowTex = shadowTex;
  }

  /** Preloads each of the 8 `npc_*.glb` files once. */
  public preloadAll(onStatus?: (msg: string) => void): Promise<void> {
    if (this.loadingStarted) {
      return Promise.resolve();
    }
    this.loadingStarted = true;
    return Promise.all(
      NPC_MODEL_FILES.map((file) =>
        this.ensureLoaded(file).then((rec) => {
          if (!rec) onStatus?.(`Could not load NPC model ${file}`);
        })
      )
    ).then(() => undefined);
  }

  private ensureLoaded(file: NpcModelFile): Promise<LoadedAssetRecord | null> {
    if (typeof window === 'undefined') return Promise.resolve(null);
    const cached = this.records.get(file);
    if (cached) return Promise.resolve(cached);
    return assetManager.load(getNpcModelUrl(file)).then((rec) => {
      if (rec) {
        this.records.set(file, rec);
        // Bind any actors that were acquired before this GLB finished loading
        for (let i = this.pendingActors.length - 1; i >= 0; i--) {
          const actor = this.pendingActors[i];
          if (actor.model === file) {
            actor.bindRecord(rec);
            this.pendingActors.splice(i, 1);
          }
        }
      }
      return rec;
    });
  }

  public acquire(entry: NpcRosterEntry): NpcActor {
    const bucket = this.idleByModel.get(entry.model);
    if (bucket && bucket.length > 0) {
      const reused = bucket.pop()!;
      reused.inUse = true;
      reused.resetForReuse(entry);
      return reused;
    }

    const actor = new NpcActor(entry, this.shadowTex);
    actor.inUse = true;
    const rec = this.records.get(entry.model);
    if (rec) {
      actor.bindRecord(rec);
    } else {
      this.pendingActors.push(actor);
      void this.ensureLoaded(entry.model);
    }
    return actor;
  }

  public release(actor: NpcActor): void {
    if (!actor.inUse) return;
    actor.inUse = false;
    actor.root.removeFromParent();
    actor.root.visible = false;
    let bucket = this.idleByModel.get(actor.model);
    if (!bucket) {
      bucket = [];
      this.idleByModel.set(actor.model, bucket);
    }
    bucket.push(actor);
  }

  public getPoolStats(): { loadedModels: number; idlePooled: number } {
    let idlePooled = 0;
    for (const arr of this.idleByModel.values()) idlePooled += arr.length;
    return { loadedModels: this.records.size, idlePooled };
  }

  public disposeAll(): void {
    for (const bucket of this.idleByModel.values()) {
      for (const a of bucket) a.dispose();
    }
    this.idleByModel.clear();
    this.pendingActors.length = 0;
    if (NpcModelPool._shared === this) {
      NpcModelPool._shared = null;
    }
  }
}
