import * as THREE from 'three';

export type ArjunClipName =
  | 'Idle'
  | 'Walk'
  | 'Run'
  | 'CrouchIdle'
  | 'CrouchWalk'
  | 'Jump'
  | 'PistolAim'
  | 'PistolShoot'
  | 'Punch'
  | 'HitReact'
  | 'Death'
  | 'Wave';

export interface ArjunAnimFrameInput {
  /** Frame delta time in seconds (from engine clock). */
  dt: number;
  /** Horizontal ground speed in m/s. */
  speed: number;
  sprinting: boolean;
  crouching: boolean;
  airborne: boolean;
  aiming: boolean;
  /** Character is seated inside a vehicle. */
  seated?: boolean;
  /** Whether the equipped weapon is a firearm (not fists). */
  hasFirearm?: boolean;
  /** Expected total jump air time in seconds (2 * v0 / g) to match Jump clip duration. */
  jumpAirTimeSec?: number;
}

const LOOPING_CLIPS: ArjunClipName[] = ['Idle', 'Walk', 'Run', 'CrouchIdle', 'CrouchWalk', 'PistolAim'];
const ONE_SHOT_CLIPS: ArjunClipName[] = ['Jump', 'PistolShoot', 'Punch', 'HitReact', 'Death', 'Wave'];
const CROSS_FADE_SEC = 0.2;
const DEFAULT_JUMP_AIR_TIME_SEC = (2 * 7.4) / 19.5; // ~0.759s matching UnderworldEngine jump physics

/** Reference ground speeds (m/s) where each locomotion clip plays at 1.0x speed. */
const WALK_REF_SPEED = 2.6;
const RUN_REF_SPEED = 6.2;
const CROUCH_WALK_REF_SPEED = 1.9;

/** Bones driven by upper-body pistol overlays when moving and aiming/shooting. */
const UPPER_BODY_BONE_RE =
  /^(spine_0[123]|clavicle_[lr]|neck_01|head|upperarm_[lr]|lowerarm_[lr]|hand_[lr]|(index|middle|pinky|ring|thumb)_0[123]_[lr])$/i;

function extractTrackNodeName(trackName: string): string {
  // Handle both "spine_01.quaternion" and "Armature/spine_01.quaternion" or ".bones[spine_01].quaternion"
  const bracketMatch = trackName.match(/\.bones\[([^\]]+)\]/);
  if (bracketMatch) return bracketMatch[1];
  const beforeProp = trackName.split('.')[0] ?? trackName;
  const segments = beforeProp.split('/');
  return segments[segments.length - 1] ?? beforeProp;
}

function filterClipByBones(clip: THREE.AnimationClip, nameSuffix: string, keepUpperBody: boolean): THREE.AnimationClip {
  const filteredTracks = clip.tracks.filter((track) => {
    const boneName = extractTrackNodeName(track.name);
    const isUpper = UPPER_BODY_BONE_RE.test(boneName);
    return keepUpperBody ? isUpper : !isUpper;
  });
  return new THREE.AnimationClip(`${clip.name}${nameSuffix}`, clip.duration, filteredTracks);
}

/**
 * Dedicated animation controller for arjun_animated.glb.
 * Uses a single THREE.AnimationMixer with smooth ~0.2s cross-fades, exact state
 * priority (Death > HitReact > PistolShoot/Punch > Jump > aiming > crouching > Run > Walk > Idle),
 * LoopOnce one-shots returning automatically to locomotion, Death clamp/lock until respawn,
 * speed-matched locomotion playback, jump air-time matching, and split upper/lower body
 * clip blending so moving + aiming never causes legs and torso to fight.
 */
export class ArjunAnimationController {
  private mixer: THREE.AnimationMixer | null = null;
  private root: THREE.Object3D;
  private fullActions = new Map<ArjunClipName, THREE.AnimationAction>();
  private lowerActions = new Map<ArjunClipName, THREE.AnimationAction>();
  private upperActions = new Map<'PistolAim' | 'PistolShoot', THREE.AnimationAction>();
  private clipDurations = new Map<ArjunClipName, number>();

  private activeBaseAction: THREE.AnimationAction | null = null;
  private activeBaseName: string | null = null;
  private activeUpperAction: THREE.AnimationAction | null = null;
  private activeUpperName: string | null = null;

  private activeOneShot: Exclude<ArjunClipName, 'Idle' | 'Walk' | 'Run' | 'CrouchIdle' | 'CrouchWalk' | 'PistolAim'> | null = null;
  private dead = false;
  private disposed = false;

  private loadedClipNames: string[] = [];

  private handleFinished = (event: { action: THREE.AnimationAction }) => {
    if (this.disposed || this.dead) return;
    const finished = event.action;

    if (finished === this.upperActions.get('PistolShoot')) {
      this.activeUpperAction = null;
      this.activeUpperName = null;
      return;
    }

    if (finished === this.activeBaseAction && this.activeOneShot && this.activeOneShot !== 'Death') {
      // Jump stays clamped briefly only while still airborne; update() clears it on landing
      if (this.activeOneShot === 'Jump') return;
      this.activeOneShot = null;
      this.activeBaseName = null;
    }
  };

  constructor(root: THREE.Object3D, clips: THREE.AnimationClip[], onStatus?: (msg: string) => void) {
    this.root = root;
    this.loadedClipNames = clips.map((c) => c.name);

    if (clips.length === 0) {
      console.info('[ArjunAnim] Model has 0 animation clips; controller running in safe no-op mode.');
      return;
    }

    console.info('[ArjunAnim] Loaded clips:', this.loadedClipNames);

    const mixer = new THREE.AnimationMixer(root);
    mixer.addEventListener('finished', this.handleFinished);
    this.mixer = mixer;

    const byName = new Map<string, THREE.AnimationClip>();
    for (const c of clips) {
      byName.set(c.name, c);
    }

    // Register full-body looping clips
    for (const name of LOOPING_CLIPS) {
      const clip = byName.get(name);
      if (!clip) continue;
      this.clipDurations.set(name, clip.duration);
      const act = mixer.clipAction(clip);
      act.setLoop(THREE.LoopRepeat, Infinity);
      act.clampWhenFinished = false;
      this.fullActions.set(name, act);
    }

    // Register full-body one-shot clips
    for (const name of ONE_SHOT_CLIPS) {
      const clip = byName.get(name);
      if (!clip) continue;
      this.clipDurations.set(name, clip.duration);
      const act = mixer.clipAction(clip);
      act.setLoop(THREE.LoopOnce, 1);
      act.clampWhenFinished = name === 'Death' || name === 'Jump';
      this.fullActions.set(name, act);
    }

    // Build filtered lower-body copies of locomotion clips so upper-body PistolAim/PistolShoot
    // don't average/fight with arm or spine tracks inside Three.js AnimationMixer.
    for (const name of ['Idle', 'Walk', 'Run', 'CrouchIdle', 'CrouchWalk'] as ArjunClipName[]) {
      const clip = byName.get(name);
      if (!clip) continue;
      const lowerClip = filterClipByBones(clip, '_Lower', false);
      if (lowerClip.tracks.length === 0) continue;
      const act = mixer.clipAction(lowerClip);
      act.setLoop(THREE.LoopRepeat, Infinity);
      act.clampWhenFinished = false;
      this.lowerActions.set(name, act);
    }

    // Build filtered upper-body copies of PistolAim (loop) & PistolShoot (one-shot)
    const aimClip = byName.get('PistolAim');
    if (aimClip) {
      const upperAim = filterClipByBones(aimClip, '_Upper', true);
      if (upperAim.tracks.length > 0) {
        const act = mixer.clipAction(upperAim);
        act.setLoop(THREE.LoopRepeat, Infinity);
        act.clampWhenFinished = false;
        this.upperActions.set('PistolAim', act);
      }
    }

    const shootClip = byName.get('PistolShoot');
    if (shootClip) {
      const upperShoot = filterClipByBones(shootClip, '_Upper', true);
      if (upperShoot.tracks.length > 0) {
        const act = mixer.clipAction(upperShoot);
        act.setLoop(THREE.LoopOnce, 1);
        act.clampWhenFinished = false;
        this.upperActions.set('PistolShoot', act);
      }
    }

    // Start smoothly on Idle if present
    const idle = this.fullActions.get('Idle');
    if (idle) {
      idle.reset().play();
      this.activeBaseAction = idle;
      this.activeBaseName = 'Idle';
    }

    onStatus?.(`Arjun animated rig ready (${clips.length} clips).`);
  }

  public hasClips(): boolean {
    return this.mixer !== null && this.fullActions.size > 0;
  }

  public getLoadedClipNames(): string[] {
    return this.loadedClipNames;
  }

  public isDead(): boolean {
    return this.dead;
  }

  public getDebugLabel(): string {
    if (!this.hasClips()) return 'none (no clips)';
    if (this.dead) return 'Death (locked)';
    const base = this.activeBaseName ?? 'Idle';
    if (this.activeUpperName) return `${base} + ${this.activeUpperName} (upper)`;
    return base;
  }

  public triggerDeath(): void {
    if (this.disposed || this.dead) return;
    this.dead = true;
    this.activeOneShot = 'Death';
    this.fadeOutUpper(0.1);
    const deathAct = this.fullActions.get('Death');
    if (deathAct) {
      this.transitionBase(deathAct, 'Death', 0.12, true);
    }
  }

  public resetFromDeath(): void {
    if (this.disposed) return;
    this.dead = false;
    this.activeOneShot = null;
    this.fadeOutUpper(0.05);
    const deathAct = this.fullActions.get('Death');
    if (deathAct) {
      deathAct.stop();
      deathAct.reset();
    }
    const idleAct = this.fullActions.get('Idle');
    if (idleAct) {
      if (this.activeBaseAction && this.activeBaseAction !== idleAct) {
        this.activeBaseAction.stop();
      }
      idleAct.reset().setEffectiveWeight(1).fadeIn(CROSS_FADE_SEC).play();
      this.activeBaseAction = idleAct;
      this.activeBaseName = 'Idle';
    } else {
      this.activeBaseAction = null;
      this.activeBaseName = null;
    }
  }

  public triggerHitReact(): void {
    if (this.disposed || this.dead || !this.fullActions.has('HitReact')) return;
    this.activeOneShot = 'HitReact';
    this.fadeOutUpper(0.08);
    this.transitionBase(this.fullActions.get('HitReact')!, 'HitReact', 0.08, true);
  }

  public triggerPunch(): void {
    if (this.disposed || this.dead) return;
    if (this.activeOneShot === 'HitReact' || !this.fullActions.has('Punch')) return;
    this.activeOneShot = 'Punch';
    this.fadeOutUpper(0.08);
    this.transitionBase(this.fullActions.get('Punch')!, 'Punch', 0.1, true);
  }

  public triggerShoot(isMoving: boolean): void {
    if (this.disposed || this.dead) return;
    if (this.activeOneShot === 'HitReact') return;

    // When moving (or crouching/airborne), fire as an upper-body overlay so legs keep moving smoothly.
    if (isMoving && this.upperActions.has('PistolShoot')) {
      this.transitionUpper(this.upperActions.get('PistolShoot')!, 'PistolShoot', 0.06, true);
      return;
    }

    if (this.fullActions.has('PistolShoot')) {
      this.fadeOutUpper(0.06);
      this.activeOneShot = 'PistolShoot';
      this.transitionBase(this.fullActions.get('PistolShoot')!, 'PistolShoot', 0.06, true);
    } else if (this.upperActions.has('PistolShoot')) {
      this.transitionUpper(this.upperActions.get('PistolShoot')!, 'PistolShoot', 0.06, true);
    }
  }

  public triggerWave(): boolean {
    if (this.disposed || this.dead) return false;
    if (this.activeOneShot === 'HitReact' || this.activeOneShot === 'PistolShoot' || this.activeOneShot === 'Punch' || this.activeOneShot === 'Jump') {
      return false;
    }
    const wave = this.fullActions.get('Wave');
    if (!wave) return false;
    this.fadeOutUpper(0.12);
    this.activeOneShot = 'Wave';
    this.transitionBase(wave, 'Wave', CROSS_FADE_SEC, true);
    return true;
  }

  private transitionBase(next: THREE.AnimationAction, label: string, fadeSec: number, forceRestart: boolean): void {
    if (this.activeBaseAction === next && !forceRestart) return;
    if (this.activeBaseAction && this.activeBaseAction !== next) {
      this.activeBaseAction.fadeOut(fadeSec);
    }
    next.enabled = true;
    next.setEffectiveWeight(1);
    next.reset().fadeIn(fadeSec).play();
    this.activeBaseAction = next;
    this.activeBaseName = label;
  }

  private transitionUpper(next: THREE.AnimationAction, label: string, fadeSec: number, forceRestart: boolean): void {
    if (this.activeUpperAction === next && !forceRestart) return;
    if (this.activeUpperAction && this.activeUpperAction !== next) {
      this.activeUpperAction.fadeOut(fadeSec);
    }
    next.enabled = true;
    next.setEffectiveWeight(1);
    next.reset().fadeIn(fadeSec).play();
    this.activeUpperAction = next;
    this.activeUpperName = label;
  }

  private fadeOutUpper(fadeSec: number): void {
    if (!this.activeUpperAction) return;
    this.activeUpperAction.fadeOut(fadeSec);
    this.activeUpperAction = null;
    this.activeUpperName = null;
  }

  private getLocomotionClipName(input: ArjunAnimFrameInput): ArjunClipName {
    const isMoving = input.speed > 0.35;
    if (input.crouching) {
      return isMoving ? 'CrouchWalk' : 'CrouchIdle';
    }
    if (!isMoving) return 'Idle';
    if (input.sprinting || input.speed > 7.2) return 'Run';
    return 'Walk';
  }

  private updateLocomotionTimeScale(action: THREE.AnimationAction, clipName: ArjunClipName, speed: number): void {
    if (clipName === 'Walk') {
      action.timeScale = THREE.MathUtils.clamp(speed / WALK_REF_SPEED, 0.65, 1.85);
    } else if (clipName === 'Run') {
      action.timeScale = THREE.MathUtils.clamp(speed / RUN_REF_SPEED, 0.65, 1.6);
    } else if (clipName === 'CrouchWalk') {
      action.timeScale = THREE.MathUtils.clamp(speed / CROUCH_WALK_REF_SPEED, 0.65, 1.75);
    } else {
      action.timeScale = 1.0;
    }
  }

  public update(input: ArjunAnimFrameInput): void {
    if (this.disposed || !this.mixer) return;
    const dt = Math.min(0.1, Math.max(0, input.dt));

    // When dead, keep advancing only the clamped Death clip and block all other state transitions
    if (this.dead) {
      this.mixer.update(dt);
      return;
    }

    if (input.seated) {
      this.activeOneShot = null;
      this.fadeOutUpper(CROSS_FADE_SEC);
      const seat = this.fullActions.get('CrouchIdle') ?? this.fullActions.get('Idle');
      if (seat) this.transitionBase(seat, this.fullActions.has('CrouchIdle') ? 'CrouchIdle' : 'Idle', CROSS_FADE_SEC, false);
      this.mixer.update(dt);
      return;
    }

    const isMoving = input.speed > 0.35;
    const isAiming = Boolean(input.aiming && (input.hasFirearm ?? true));

    // Priority 1 & 2: HitReact > PistolShoot / Punch (non-interruptible until finished)
    if (this.activeOneShot === 'HitReact' || this.activeOneShot === 'PistolShoot' || this.activeOneShot === 'Punch') {
      this.mixer.update(dt);
      return;
    }

    // Cancel Wave immediately if player moves, jumps, or aims
    if (this.activeOneShot === 'Wave') {
      if (isMoving || input.airborne || isAiming) {
        this.activeOneShot = null;
      } else {
        this.mixer.update(dt);
        return;
      }
    }

    // Priority 3: Jump (match clip duration to air time)
    if (input.airborne) {
      const jumpAct = this.fullActions.get('Jump');
      if (jumpAct) {
        const jumpDur = this.clipDurations.get('Jump') ?? 1.1;
        const targetAirTime = Math.max(0.25, input.jumpAirTimeSec ?? DEFAULT_JUMP_AIR_TIME_SEC);
        jumpAct.timeScale = THREE.MathUtils.clamp(jumpDur / targetAirTime, 0.7, 2.2);
        if (this.activeOneShot !== 'Jump') {
          this.activeOneShot = 'Jump';
          this.fadeOutUpper(0.1);
          this.transitionBase(jumpAct, 'Jump', 0.1, true);
        }
        this.mixer.update(dt);
        return;
      }
    } else if (this.activeOneShot === 'Jump') {
      this.activeOneShot = null;
    }

    // Priority 4..7: Aiming / Crouching / Run / Walk / Idle
    const locoName = this.getLocomotionClipName(input);

    if (isAiming) {
      if (isMoving && this.lowerActions.has(locoName) && this.upperActions.has('PistolAim')) {
        // Split mode: pure lower-body locomotion + pure upper-body PistolAim so legs and torso never fight
        const lowerAct = this.lowerActions.get(locoName)!;
        this.updateLocomotionTimeScale(lowerAct, locoName, input.speed);
        this.transitionBase(lowerAct, locoName, CROSS_FADE_SEC, false);

        // Keep upper-body PistolShoot playing until its 'finished' event fires
        if (this.activeUpperName !== 'PistolShoot') {
          this.transitionUpper(this.upperActions.get('PistolAim')!, 'PistolAim', CROSS_FADE_SEC, false);
        }
      } else if (!isMoving && this.fullActions.has('PistolAim')) {
        // Stationary aiming: use full-body PistolAim combat stance
        if (this.activeUpperName !== 'PistolShoot') {
          this.fadeOutUpper(CROSS_FADE_SEC);
        }
        const aimAct = this.fullActions.get('PistolAim')!;
        aimAct.timeScale = 1.0;
        this.transitionBase(aimAct, 'PistolAim', CROSS_FADE_SEC, false);
      } else {
        // Fallback if filtered tracks unavailable
        const fullLoco = this.fullActions.get(locoName) ?? this.fullActions.get('Idle');
        if (fullLoco) {
          this.updateLocomotionTimeScale(fullLoco, locoName, input.speed);
          this.transitionBase(fullLoco, locoName, CROSS_FADE_SEC, false);
        }
      }
    } else {
      // Not aiming: fade out PistolAim upper-body overlay, leave PistolShoot one-shot to finish cleanly
      if (this.activeUpperName === 'PistolAim') {
        this.fadeOutUpper(CROSS_FADE_SEC);
      }
      const useSplitForShoot = this.activeUpperName === 'PistolShoot' && this.lowerActions.has(locoName);
      const baseAct = useSplitForShoot
        ? this.lowerActions.get(locoName)!
        : this.fullActions.get(locoName) ?? this.fullActions.get('Idle');

      if (baseAct) {
        this.updateLocomotionTimeScale(baseAct, locoName, input.speed);
        this.transitionBase(baseAct, locoName, CROSS_FADE_SEC, false);
      }
    }

    this.mixer.update(dt);
  }

  public dispose(): void {
    this.disposed = true;
    if (this.mixer) {
      this.mixer.removeEventListener('finished', this.handleFinished);
      this.mixer.stopAllAction();
      this.mixer.uncacheRoot(this.root);
      this.mixer = null;
    }
    this.fullActions.clear();
    this.lowerActions.clear();
    this.upperActions.clear();
    this.activeBaseAction = null;
    this.activeUpperAction = null;
  }
}
