import * as THREE from 'three';
import { assetManager } from '../assetManager';
import type { WeaponId, WeaponKind } from '../types';
import { PROTAGONIST_CONFIG } from './CharacterConfig';
import { characterAssetManager } from './CharacterAssetManager';

/**
 * Manages attaching procedural OR external GLB firearm props cleanly to the
 * protagonist's RightHand bone with per-weapon grip transforms and inverse
 * character-scale compensation so weapons never float, shrink, or clip awkwardly.
 */
export class CharacterWeaponAttachment {
  private weaponMount: THREE.Group;
  private originalParent: THREE.Object3D | null;
  private originalPos: THREE.Vector3;
  private originalRot: THREE.Euler;
  private originalScale: THREE.Vector3;

  private boundBone: THREE.Object3D | null = null;
  private isStaticAnchor = false;
  private embeddedPistolActive = false;
  private embeddedMuzzleLocalOffset: THREE.Vector3 | null = null;
  private savedFlashPos = new Map<THREE.Mesh, THREE.Vector3>();
  private charScale = 1;
  private externalProp: THREE.Group | null = null;
  private currentWeaponId: WeaponId = 'pistol';
  private currentWeaponKind: WeaponKind = 'handgun';
  private requestSeq = 0;

  constructor(weaponMount: THREE.Group) {
    this.weaponMount = weaponMount;
    this.originalParent = weaponMount.parent;
    this.originalPos = weaponMount.position.clone();
    this.originalRot = weaponMount.rotation.clone();
    this.originalScale = weaponMount.scale.clone();
  }

  public bindToExternalCharacter(root: THREE.Object3D, charScale: number): boolean {
    this.charScale = Math.max(0.05, charScale);
    this.isStaticAnchor = false;
    let rightHand: THREE.Object3D | null = null;
    root.traverse((obj) => {
      if (rightHand) return;
      if (PROTAGONIST_CONFIG.boneAliases.rightHand.test(obj.name || '')) {
        rightHand = obj;
      }
    });

    if (rightHand) {
      this.boundBone = rightHand;
      (rightHand as THREE.Object3D).add(this.weaponMount);
      this.syncWeaponProp(this.currentWeaponId, this.currentWeaponKind);
      return true;
    }

    // Honest warning + fallback shoulder-hand anchor when a model lacks a standard RightHand bone
    assetManager.recordWarning(
      'Protagonist GLB has no recognized RightHand bone; weapons use a fallback hand anchor.'
    );
    root.add(this.weaponMount);
    this.boundBone = null;
    this.weaponMount.position.set(0.32 / this.charScale, 1.05 / this.charScale, -0.35 / this.charScale);
    this.weaponMount.rotation.set(0, 0, 0);
    this.weaponMount.scale.setScalar(1 / this.charScale);
    return false;
  }

  /**
   * Anchors the weapon mount in world-scaled wrapper coordinates for an unrigged static GLB
   * (no bone skeleton). Keeps external/procedural firearms aligned to the right_hand mesh.
   */
  public bindToStaticHandAnchor(
    wrapper: THREE.Object3D,
    localAnchor: THREE.Vector3,
    embeddedMuzzleLocalOffset?: THREE.Vector3 | null
  ): void {
    this.boundBone = null;
    this.isStaticAnchor = true;
    this.charScale = 1;
    this.embeddedMuzzleLocalOffset = embeddedMuzzleLocalOffset ? embeddedMuzzleLocalOffset.clone() : null;
    wrapper.add(this.weaponMount);
    this.weaponMount.position.copy(localAnchor);
    this.weaponMount.rotation.set(0, 0, 0);
    this.weaponMount.scale.setScalar(1);
    this.syncWeaponProp(this.currentWeaponId, this.currentWeaponKind);
  }

  public setEmbeddedPistolActive(active: boolean): void {
    this.embeddedPistolActive = active;
    this.applyProceduralVisibility(!active);
    this.syncMuzzleFlashPosition();
  }

  private syncMuzzleFlashPosition(): void {
    this.weaponMount.traverse((obj) => {
      if (!(obj as THREE.Mesh).isMesh || !obj.userData?.isMuzzleFlash) return;
      const mesh = obj as THREE.Mesh;
      if (!this.savedFlashPos.has(mesh)) {
        this.savedFlashPos.set(mesh, mesh.position.clone());
      }
      if (this.embeddedPistolActive && this.embeddedMuzzleLocalOffset) {
        mesh.position.copy(this.embeddedMuzzleLocalOffset);
      } else {
        const orig = this.savedFlashPos.get(mesh);
        if (orig) mesh.position.copy(orig);
      }
    });
  }

  private applyProceduralVisibility(visible: boolean): void {
    this.weaponMount.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh && !obj.userData?.isMuzzleFlash) {
        if (this.externalProp && (obj === this.externalProp || this.isDescendantOf(obj, this.externalProp))) {
          return;
        }
        obj.visible = visible;
      }
    });
  }

  private isDescendantOf(obj: THREE.Object3D, ancestor: THREE.Object3D): boolean {
    let cur: THREE.Object3D | null = obj.parent;
    while (cur) {
      if (cur === ancestor) return true;
      cur = cur.parent;
    }
    return false;
  }

  public applyGripOffset(kind: WeaponKind, weaponId: WeaponId): void {
    this.currentWeaponId = weaponId;
    this.currentWeaponKind = kind;
    if (!this.boundBone || this.isStaticAnchor) return;
    const base = PROTAGONIST_CONFIG.gripOffsets[kind] ?? PROTAGONIST_CONFIG.gripOffsets.handgun;
    const ov = PROTAGONIST_CONFIG.weaponIdOverrides[weaponId];
    const pos = ov?.position ?? base.position;
    const rot = ov?.rotation ?? base.rotation;

    // Measure actual inherited world scale from the bone chain so weapons remain true 1:1 world size
    this.boundBone.updateWorldMatrix(true, false);
    const inheritedScale = new THREE.Vector3();
    this.boundBone.getWorldScale(inheritedScale);
    const sx = Math.max(0.05, Math.abs(inheritedScale.x || this.charScale));
    const sy = Math.max(0.05, Math.abs(inheritedScale.y || this.charScale));
    const sz = Math.max(0.05, Math.abs(inheritedScale.z || this.charScale));
    const desiredScale = ov?.scale ?? base.scale;

    this.weaponMount.position.set(pos[0] / sx, pos[1] / sy, pos[2] / sz);
    this.weaponMount.rotation.set(rot[0], rot[1], rot[2]);
    this.weaponMount.scale.set(desiredScale / sx, desiredScale / sy, desiredScale / sz);
  }

  /**
   * Attempts to load a matching external firearm GLB from `/assets/weapons/firearms/<weaponId>.glb`.
   * If present, hides the procedural fallback child meshes (while preserving the muzzle flash node!).
   * When an embedded GLB pistol is active, skips loading/showing a duplicate pistol mesh.
   */
  public syncWeaponProp(weaponId: WeaponId, kind: WeaponKind): void {
    this.currentWeaponId = weaponId;
    this.currentWeaponKind = kind;
    this.applyGripOffset(kind, weaponId);
    this.clearExternalProp();
    this.syncMuzzleFlashPosition();

    if (this.embeddedPistolActive) {
      this.applyProceduralVisibility(false);
      return;
    }

    this.applyProceduralVisibility(true);
    if (weaponId === 'fists') return;

    const seq = ++this.requestSeq;
    void characterAssetManager.loadExternalFirearm(weaponId).then((prop) => {
      if (!prop || seq !== this.requestSeq || this.embeddedPistolActive) return;
      this.applyProceduralVisibility(false);
      this.externalProp = prop;
      this.weaponMount.add(prop);
    });
  }

  public setArmedVisible(visible: boolean): void {
    this.weaponMount.visible = visible;
  }

  private clearExternalProp(): void {
    if (this.externalProp) {
      this.externalProp.removeFromParent();
      characterAssetManager.disposeClonedObject(this.externalProp);
      this.externalProp = null;
    }
  }

  public restoreProceduralMount(): void {
    this.clearExternalProp();
    this.embeddedPistolActive = false;
    this.isStaticAnchor = false;
    if (this.originalParent && this.weaponMount.parent !== this.originalParent) {
      this.originalParent.add(this.weaponMount);
      this.weaponMount.position.copy(this.originalPos);
      this.weaponMount.rotation.copy(this.originalRot);
      this.weaponMount.scale.copy(this.originalScale);
    }
    this.applyProceduralVisibility(true);
    this.boundBone = null;
  }

  public dispose(): void {
    this.requestSeq += 1;
    this.restoreProceduralMount();
  }
}
