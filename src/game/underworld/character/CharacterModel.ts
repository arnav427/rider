import * as THREE from 'three';
import { assetManager } from '../assetManager';
import type { CharacterRig } from '../characterBuilder';
import type { WeaponId, WeaponKind } from '../types';
import { ArjunAnimationController } from './ArjunAnimationController';
import { CharacterAnimationManager } from './CharacterAnimationManager';
import { characterAssetManager } from './CharacterAssetManager';
import { PROTAGONIST_CONFIG } from './CharacterConfig';
import { CharacterCustomization, type CharacterAppearancePatch } from './CharacterCustomization';
import { CharacterWeaponAttachment } from './CharacterWeaponAttachment';

export interface ProtagonistStatus {
  usingExternalModel: boolean;
  modelUrl: string | null;
  isRigged: boolean;
  hasRightHandBone: boolean;
  hasEmbeddedPistol: boolean;
  meshCount: number;
  loadedAnimations: string[];
  animationNote: string;
}

const ARJUN_ANIMATED_CLIP_SET = new Set([
  'Idle',
  'Walk',
  'Run',
  'CrouchIdle',
  'CrouchWalk',
  'PistolAim',
  'Jump',
  'PistolShoot',
  'Punch',
  'HitReact',
  'Death',
  'Wave',
]);

/**
 * Orchestrates the main protagonist character on top of the existing CharacterRig.
 * Keeps 100% compatibility with UnderworldEngine's controller, camera, collisions,
 * vehicles, and weapons. Supports:
 * - arjun_animated.glb (12 skinned meshes, 53 bones, 12 clips) via ArjunAnimationController.
 * - Static unrigged GLB prototypes (arjun_realistic.glb, arjun_malhotra_character_prototype.glb) without fake AnimationMixer distortion.
 * - Generic rigged humanoid GLBs via CharacterAnimationManager fallback.
 */
export class ProtagonistController {
  private rig: CharacterRig;
  private origAnimate: CharacterRig['animate'];
  private customization = new CharacterCustomization();
  private weaponAttachment: CharacterWeaponAttachment;
  private arjunAnim: ArjunAnimationController | null = null;
  private animManager: CharacterAnimationManager | null = null;
  private externalWrapper: THREE.Group | null = null;
  private embeddedWeaponMeshes: THREE.Mesh[] = [];
  private activeUrl: string | null = null;
  private isRigged = false;
  private hasRightHandBone = false;
  private meshCount = 0;
  private lastAnimTime = 0;
  private animationNote = 'Using built-in procedural rig until external GLB finishes loading.';
  private currentWeaponId: WeaponId = 'pistol';
  private currentWeaponKind: WeaponKind = 'handgun';
  private disposed = false;

  constructor(rig: CharacterRig, options?: { onStatus?: (msg: string) => void; initialAppearance?: CharacterAppearancePatch }) {
    this.rig = rig;
    this.origAnimate = rig.animate;
    this.weaponAttachment = new CharacterWeaponAttachment(rig.weaponMount);

    // Intercept appearance updates so outfits apply to whichever rig is active
    const prevApplyAppearance = rig.applyAppearance;
    rig.applyAppearance = (patch) => {
      prevApplyAppearance(patch);
      if (this.isRigged) {
        this.customization.apply(patch);
      }
    };

    void this.initExternalModel(options?.onStatus, options?.initialAppearance);
  }

  private async initExternalModel(
    onStatus?: (msg: string) => void,
    initialAppearance?: CharacterAppearancePatch
  ): Promise<void> {
    const res = await characterAssetManager.loadProtagonistModel(onStatus);
    if (!res || this.disposed) return;

    const inspection = characterAssetManager.inspectGlbRig(res.record.scene, res.record.animations);
    const cloned = inspection.isRigged
      ? assetManager.cloneSkinned(res.record)
      : assetManager.cloneStatic(res.record);

    // Re-inspect the clone so embedded mesh references point to the live scene instances
    const clonedInfo = characterAssetManager.inspectGlbRig(cloned, res.record.animations);
    characterAssetManager.tuneCharacterMaterials(cloned);

    const wrapper = new THREE.Group();
    wrapper.name = 'ProtagonistExternalGLB';
    wrapper.add(cloned);

    // All Arjun GLBs (arjun_animated.glb, arjun_realistic.glb, prototype) are authored facing +Z; game forward is -Z
    if (!clonedInfo.isRigged || res.url.includes('arjun_')) {
      cloned.rotation.y = Math.PI;
    }

    // Normalize standing height to match Arjun's 1.80m target height
    wrapper.updateMatrixWorld(true);
    const rawBox = new THREE.Box3().setFromObject(cloned);
    const rawSize = rawBox.getSize(new THREE.Vector3());
    const scale = rawSize.y > 0.1 ? PROTAGONIST_CONFIG.targetHeightMeters / rawSize.y : 1;
    cloned.scale.multiplyScalar(scale);

    // Center horizontally around pelvis/belt/shoes (never skewed by outstretched arms/weapons) and ground flush at y = 0
    wrapper.updateMatrixWorld(true);
    const scaledBox = new THREE.Box3().setFromObject(cloned);
    const anchorCenter = new THREE.Vector3();
    if (clonedInfo.pelvisMesh) {
      new THREE.Box3().setFromObject(clonedInfo.pelvisMesh).getCenter(anchorCenter);
    } else if (clonedInfo.beltMesh) {
      new THREE.Box3().setFromObject(clonedInfo.beltMesh).getCenter(anchorCenter);
    } else if (clonedInfo.leftBootMesh && clonedInfo.rightBootMesh) {
      const b = new THREE.Box3().setFromObject(clonedInfo.leftBootMesh);
      b.union(new THREE.Box3().setFromObject(clonedInfo.rightBootMesh));
      b.getCenter(anchorCenter);
    } else if (clonedInfo.shoesMesh) {
      new THREE.Box3().setFromObject(clonedInfo.shoesMesh).getCenter(anchorCenter);
    } else {
      scaledBox.getCenter(anchorCenter);
    }
    cloned.position.x -= anchorCenter.x;
    cloned.position.z -= anchorCenter.z;
    cloned.position.y -= scaledBox.min.y;
    wrapper.updateMatrixWorld(true);

    this.embeddedWeaponMeshes = clonedInfo.embeddedWeaponMeshes;
    this.isRigged = clonedInfo.isRigged;
    this.meshCount = clonedInfo.meshNames.length;
    this.activeUrl = res.url;

    if (clonedInfo.isRigged) {
      this.customization.bindExternalRoot(cloned);
      if (initialAppearance) this.customization.apply(initialAppearance);
      this.hasRightHandBone = this.weaponAttachment.bindToExternalCharacter(cloned, scale);

      const clips = res.record.animations ?? [];
      const hasArjunClips = clips.some((c) => ARJUN_ANIMATED_CLIP_SET.has(c.name));
      if (clips.length > 0 && hasArjunClips) {
        this.arjunAnim = new ArjunAnimationController(cloned, clips, onStatus);
        this.animManager = null;
        this.animationNote = `ArjunAnimationController active (${clips.length} clips, ${clonedInfo.boneNames.length} bones).`;
      } else if (clips.length > 0) {
        this.arjunAnim = null;
        this.animManager = new CharacterAnimationManager(cloned, clips, onStatus);
        this.animationNote = `Skeletal AnimationMixer active (${this.animManager.getLoadedStates().length} clip states).`;
      } else {
        this.arjunAnim = null;
        this.animManager = null;
        this.animationNote = 'Rigged GLB has 0 animation clips; no AnimationMixer attached.';
      }
    } else {
      // Static, unrigged prototype: do NOT attach AnimationMixer or distort vertices with fake bone poses
      this.arjunAnim = null;
      this.animManager = null;
      this.hasRightHandBone = false;
      this.animationNote = `Static unrigged GLB prototype (${clonedInfo.meshNames.length} meshes, 0 bones, 0 animation clips). AnimationMixer not attached.`;

      const handAnchor = new THREE.Vector3(-0.34, 0.97, -0.14);
      if (clonedInfo.rightHandMesh) {
        const handBox = new THREE.Box3().setFromObject(clonedInfo.rightHandMesh);
        handBox.getCenter(handAnchor);
      } else if (clonedInfo.skinMesh) {
        // Compute right-hand palm centroid from vertices in wrapper local space (+X right side, -Z forward after 180° Y rotation)
        const skin = clonedInfo.skinMesh;
        const pos = skin.geometry?.attributes.position;
        if (pos && pos.count > 0) {
          const sum = new THREE.Vector3();
          const tmp = new THREE.Vector3();
          const mat = skin.matrixWorld;
          const step = Math.max(1, Math.floor(pos.count / 12000));
          let hits = 0;
          for (let i = 0; i < pos.count; i += step) {
            tmp.fromBufferAttribute(pos, i).applyMatrix4(mat);
            if (tmp.x > 0.42 && tmp.y > 0.9 && tmp.y < 1.25 && tmp.z < -0.22) {
              sum.add(tmp);
              hits += 1;
            }
          }
          if (hits > 0) {
            handAnchor.copy(sum.multiplyScalar(1 / hits));
          }
        }
      }
      let embeddedMuzzleOffset: THREE.Vector3 | null = null;
      if (clonedInfo.muzzleMesh) {
        const muzzleBox = new THREE.Box3().setFromObject(clonedInfo.muzzleMesh);
        const muzzleCenter = muzzleBox.getCenter(new THREE.Vector3());
        embeddedMuzzleOffset = new THREE.Vector3(
          muzzleCenter.x - handAnchor.x,
          muzzleCenter.y - handAnchor.y,
          muzzleBox.min.z - 0.02 - handAnchor.z
        );
      }
      this.weaponAttachment.bindToStaticHandAnchor(wrapper, handAnchor, embeddedMuzzleOffset);
      assetManager.recordWarning(
        `Loaded static unrigged protagonist GLB "${res.url}" (${clonedInfo.meshNames.length} meshes, 0 bones, 0 clips). Waiting on a rigged GLB for skeletal animations.`
      );
      onStatus?.(
        res.url.includes('arjun_realistic')
          ? 'Arjun Malhotra realistic GLB loaded (static, unrigged)'
          : 'Arjun Malhotra prototype GLB loaded (static, unrigged)'
      );
    }

    // Swap visual root while preserving the contact shadow and existing CharacterRig root transforms
    this.rig.bodyPivot.visible = false;
    this.rig.root.add(wrapper);
    this.externalWrapper = wrapper;

    // Immediately reconcile currently equipped weapon against the GLB's embedded pistol / hand_r bone
    this.syncWeapon(this.currentWeaponId, this.currentWeaponKind);

    const prevAnimate = this.origAnimate;
    this.rig.animate = (params) => {
      if (this.disposed || !this.externalWrapper) {
        prevAnimate(params);
        return;
      }

      const showArmed = !params.seated && !params.ko && !this.arjunAnim?.isDead();
      this.weaponAttachment.setArmedVisible(showArmed);
      this.updateEmbeddedPistolVisibility(showArmed);

      if (this.arjunAnim?.hasClips()) {
        // Native skeletal animations handle crouch and death heights directly; keep wrapper flush at y = 0
        this.externalWrapper.rotation.x = 0;
        this.externalWrapper.position.y = 0;
        const dt = typeof params.dt === 'number'
          ? params.dt
          : this.lastAnimTime > 0
            ? Math.min(0.1, Math.max(0, params.time - this.lastAnimTime))
            : 0.016;
        this.lastAnimTime = params.time;

        this.arjunAnim.update({
          dt,
          speed: params.speed,
          sprinting: params.sprinting,
          crouching: params.crouching,
          airborne: params.airborne,
          aiming: Boolean(params.aiming),
          seated: params.seated,
          hasFirearm: this.currentWeaponId !== 'fists',
        });
      } else {
        if (params.ko) {
          this.externalWrapper.rotation.x = Math.PI * 0.48;
          this.externalWrapper.position.y = 0.16;
        } else {
          this.externalWrapper.rotation.x = 0;
          this.externalWrapper.position.y = params.crouching ? -0.26 : 0;
        }

        if (this.animManager) {
          this.animManager.update(params);
        }
      }
    };
  }

  private updateEmbeddedPistolVisibility(allowArmed: boolean): void {
    if (this.embeddedWeaponMeshes.length === 0) return;
    const showEmbedded = allowArmed && this.currentWeaponId === 'pistol';
    for (const mesh of this.embeddedWeaponMeshes) {
      mesh.visible = showEmbedded;
    }
  }

  public syncWeapon(weaponId: WeaponId, kind: WeaponKind): void {
    this.currentWeaponId = weaponId;
    this.currentWeaponKind = kind;
    const useEmbeddedPistol = this.embeddedWeaponMeshes.length > 0 && weaponId === 'pistol';
    this.weaponAttachment.setEmbeddedPistolActive(useEmbeddedPistol);
    this.updateEmbeddedPistolVisibility(true);
    this.weaponAttachment.syncWeaponProp(weaponId, kind);
  }

  public triggerPunch(): void {
    this.arjunAnim?.triggerPunch();
  }

  public triggerShoot(isMoving: boolean): void {
    this.arjunAnim?.triggerShoot(isMoving);
  }

  public triggerHitReact(): void {
    this.arjunAnim?.triggerHitReact();
  }

  public triggerDeath(): void {
    this.arjunAnim?.triggerDeath();
  }

  public resetFromDeath(): void {
    this.arjunAnim?.resetFromDeath();
  }

  public triggerWave(): boolean {
    return this.arjunAnim?.triggerWave() ?? false;
  }

  public isDead(): boolean {
    return this.arjunAnim?.isDead() ?? false;
  }

  public getDebugAnimLabel(): string {
    if (this.arjunAnim?.hasClips()) return this.arjunAnim.getDebugLabel();
    if (this.animManager) return `legacy (${this.animManager.getLoadedStates().length} clips)`;
    if (this.externalWrapper) return 'static (no clips)';
    return 'procedural';
  }

  public applyCustomization(patch: CharacterAppearancePatch): void {
    if (this.isRigged) {
      this.customization.apply(patch);
    }
  }

  public getStatus(): ProtagonistStatus {
    return {
      usingExternalModel: Boolean(this.externalWrapper),
      modelUrl: this.activeUrl,
      isRigged: this.isRigged,
      hasRightHandBone: this.hasRightHandBone,
      hasEmbeddedPistol: this.embeddedWeaponMeshes.length > 0,
      meshCount: this.meshCount,
      loadedAnimations: this.arjunAnim?.getLoadedClipNames() ?? this.animManager?.getLoadedStates() ?? [],
      animationNote: this.animationNote,
    };
  }

  public dispose(): void {
    this.disposed = true;
    this.arjunAnim?.dispose();
    this.arjunAnim = null;
    this.animManager?.dispose();
    this.animManager = null;
    this.rig.animate = this.origAnimate;
    this.embeddedWeaponMeshes = [];
    this.weaponAttachment.dispose();
    if (this.externalWrapper) {
      this.externalWrapper.removeFromParent();
      this.externalWrapper = null;
    }
    this.rig.bodyPivot.visible = true;
  }
}
