import * as THREE from 'three';
import { assetManager } from '../assetManager';
import type { WeaponKind } from '../types';
import { ANIM_CLIP_PATTERNS, PROTAGONIST_CONFIG, type ProtagonistAnimState } from './CharacterConfig';
import { characterAssetManager } from './CharacterAssetManager';

export interface CharacterAnimInput {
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
}

const ONE_SHOT_STATES = new Set<ProtagonistAnimState>([
  'jump',
  'land',
  'fire',
  'reload',
  'punch',
  'enter_vehicle',
  'exit_vehicle',
]);

/**
 * Full humanoid AnimationMixer state machine supporting smooth crossfading,
 * movement-matched playback speed (anti foot-sliding), embedded + standalone
 * Mixamo-compatible animation clips, and honest missing-clip reporting.
 */
export class CharacterAnimationManager {
  private mixer: THREE.AnimationMixer;
  private root: THREE.Object3D;
  private actions = new Map<ProtagonistAnimState, THREE.AnimationAction>();
  private activeState: ProtagonistAnimState | null = null;
  private lastTime: number | null = null;
  private wasAirborne = false;
  private wasPunching = false;
  private wasReloading = false;
  private wasFiring = false;
  private idleLookTimer = 0;
  private landTimer = 0;
  private disposed = false;

  constructor(root: THREE.Object3D, embeddedClips: THREE.AnimationClip[], onStatus?: (msg: string) => void) {
    this.root = root;
    this.mixer = new THREE.AnimationMixer(root);
    this.registerEmbeddedClips(embeddedClips);
    void this.loadMissingStandaloneClips(onStatus);
  }

  private registerClip(state: ProtagonistAnimState, clip: THREE.AnimationClip): void {
    if (this.actions.has(state) || this.disposed) return;
    const action = this.mixer.clipAction(clip);
    if (ONE_SHOT_STATES.has(state)) {
      action.setLoop(THREE.LoopOnce, 1);
      action.clampWhenFinished = state === 'jump';
    } else {
      action.setLoop(THREE.LoopRepeat, Infinity);
    }
    this.actions.set(state, action);
  }

  private registerEmbeddedClips(clips: THREE.AnimationClip[]): void {
    const states = Object.keys(ANIM_CLIP_PATTERNS) as ProtagonistAnimState[];
    for (const st of states) {
      const re = ANIM_CLIP_PATTERNS[st];
      const match = clips.find((c) => re.test(c.name || ''));
      if (match) this.registerClip(st, match);
    }
    if (this.actions.has('idle')) {
      this.actions.get('idle')!.play();
      this.activeState = 'idle';
    }
  }

  private async loadMissingStandaloneClips(onStatus?: (msg: string) => void): Promise<void> {
    const states = Object.keys(PROTAGONIST_CONFIG.externalAnimationUrls) as ProtagonistAnimState[];
    await Promise.all(
      states.map(async (st) => {
        if (this.actions.has(st) || this.disposed) return;
        const clip = await characterAssetManager.loadExternalAnimationClip(st);
        if (clip && !this.disposed) {
          this.registerClip(st, clip);
          if (!this.activeState && st === 'idle') {
            this.actions.get('idle')!.play();
            this.activeState = 'idle';
          }
        }
      })
    );

    if (this.disposed) return;
    const missingCore = PROTAGONIST_CONFIG.coreAnimations.filter((s) => !this.actions.has(s));
    if (missingCore.length > 0) {
      const msg = `Protagonist model missing animation clip(s): ${missingCore.join(', ')}`;
      assetManager.recordWarning(msg);
      onStatus?.(msg);
    }
  }

  public getLoadedStates(): ProtagonistAnimState[] {
    return Array.from(this.actions.keys());
  }

  private resolveAvailable(candidates: ProtagonistAnimState[]): ProtagonistAnimState | null {
    for (const c of candidates) {
      if (this.actions.has(c)) return c;
    }
    return null;
  }

  private fadeTo(next: ProtagonistAnimState, fadeSec = 0.16, forceRestart = false): void {
    const nextAct = this.actions.get(next);
    if (!nextAct) return;
    if (this.activeState === next && !forceRestart) return;
    const prevAct = this.activeState ? this.actions.get(this.activeState) : undefined;
    if (prevAct && prevAct !== nextAct) prevAct.fadeOut(fadeSec);
    nextAct.reset().fadeIn(fadeSec).play();
    this.activeState = next;
  }

  public update(params: CharacterAnimInput): void {
    if (this.disposed) return;
    const dt = this.lastTime === null ? 0.016 : Math.min(0.1, Math.max(0, params.time - this.lastTime));
    this.lastTime = params.time;

    // Detect landing transition
    if (this.wasAirborne && !params.airborne) {
      this.landTimer = 0.28;
    }
    this.wasAirborne = params.airborne;
    this.landTimer = Math.max(0, this.landTimer - dt);

    const isArmed = Boolean(params.weaponKind && params.weaponKind !== 'none');
    const isPunching = params.punchTimer > 0;
    const isReloading = Boolean(params.reloading && isArmed);
    const isFiring = Boolean(isArmed && (params.weaponRecoil ?? 0) > 0.35);

    let desired: ProtagonistAnimState | null = null;
    let forceRestart = false;
    let fadeSec = 0.16;

    if (params.seated) {
      desired = params.seatedKind === 'bike'
        ? this.resolveAvailable(['sit_bike', 'drive_car', 'idle'])
        : this.resolveAvailable(['drive_car', 'sit_bike', 'idle']);
    } else if (isPunching && this.actions.has('punch')) {
      desired = 'punch';
      forceRestart = !this.wasPunching;
      fadeSec = 0.08;
    } else if (isReloading && this.actions.has('reload')) {
      desired = 'reload';
      forceRestart = !this.wasReloading;
      fadeSec = 0.1;
    } else if (isFiring && this.actions.has('fire')) {
      desired = 'fire';
      forceRestart = !this.wasFiring;
      fadeSec = 0.05;
    } else if (params.airborne) {
      desired = this.resolveAvailable(['jump', 'run', 'idle']);
      fadeSec = 0.1;
    } else if (this.landTimer > 0 && this.actions.has('land')) {
      desired = 'land';
      fadeSec = 0.09;
    } else if (params.crouching) {
      desired = this.resolveAvailable(['crouch', 'walk', 'idle']);
    } else if (params.speed > 0.35) {
      if (params.sprinting) {
        desired = this.resolveAvailable(['sprint', 'run', 'walk', 'idle']);
      } else if (params.speed > 4.2) {
        desired = this.resolveAvailable(['run', 'walk', 'idle']);
      } else {
        desired = this.resolveAvailable(['walk', 'run', 'idle']);
      }
    } else if (params.aiming && isArmed) {
      desired = this.resolveAvailable(['aim', 'hold_firearm', 'idle']);
      fadeSec = 0.12;
    } else if (params.turning && this.actions.has('turn')) {
      desired = 'turn';
    } else if (isArmed && this.actions.has('hold_firearm')) {
      desired = 'hold_firearm';
    } else {
      // Periodically trigger subtle look-around idle variation if clip exists
      this.idleLookTimer += dt;
      if (this.idleLookTimer > 7.5 && this.actions.has('look_around')) {
        this.idleLookTimer = 0;
        desired = 'look_around';
      } else {
        desired = this.resolveAvailable(['idle', 'hold_firearm']);
      }
    }

    if (desired) {
      this.fadeTo(desired, fadeSec, forceRestart);
      const act = this.actions.get(desired);
      if (act) {
        // Match playback speed to ground velocity so feet stay planted and minimize sliding
        if (desired === 'walk') act.timeScale = THREE.MathUtils.clamp(params.speed / 2.8, 0.72, 1.45);
        else if (desired === 'run') act.timeScale = THREE.MathUtils.clamp(params.speed / 5.4, 0.78, 1.38);
        else if (desired === 'sprint') act.timeScale = THREE.MathUtils.clamp(params.speed / 7.6, 0.85, 1.35);
        else act.timeScale = 1.0;
      }
    }

    this.wasPunching = isPunching;
    this.wasReloading = isReloading;
    this.wasFiring = isFiring;

    this.mixer.update(dt);
  }

  public dispose(): void {
    this.disposed = true;
    this.mixer.stopAllAction();
    this.mixer.uncacheRoot(this.root);
    this.actions.clear();
  }
}
