import * as THREE from 'three';
import { assetManager, type LoadedAssetRecord } from '../assetManager';
import type { WeaponId } from '../types';
import { PROTAGONIST_CONFIG, type ProtagonistAnimState } from './CharacterConfig';

export interface ProtagonistLoadResult {
  url: string;
  record: LoadedAssetRecord;
}

export interface GlbRigInspection {
  isRigged: boolean;
  hasSkeleton: boolean;
  boneNames: string[];
  clipCount: number;
  meshNames: string[];
  embeddedWeaponMeshes: THREE.Mesh[];
  rightHandMesh: THREE.Mesh | null;
  pelvisMesh: THREE.Mesh | null;
  beltMesh: THREE.Mesh | null;
  shoesMesh: THREE.Mesh | null;
  skinMesh: THREE.Mesh | null;
  leftBootMesh: THREE.Mesh | null;
  rightBootMesh: THREE.Mesh | null;
  muzzleMesh: THREE.Mesh | null;
}

const EMBEDDED_PISTOL_NAMES = new Set(['pistol_slide', 'pistol_grip', 'pistol_muzzle']);

/**
 * Protagonist-focused wrapper around the shared AssetManager.
 * Handles ordered fallback probing, GLB rig inspection, vertex-normal recovery,
 * material PBR tuning for skin/fabric/vertex colors, optional external animation GLBs,
 * optional external firearm GLBs, and honest status reporting without duplicate loaders.
 */
export class CharacterAssetManager {
  public async loadProtagonistModel(onStatus?: (msg: string) => void): Promise<ProtagonistLoadResult | null> {
    for (const url of PROTAGONIST_CONFIG.modelUrls) {
      const record = await assetManager.load(url, { silentMissing: true });
      if (record) {
        this.tuneCharacterMaterials(record.scene);
        onStatus?.(`Loaded protagonist model: ${url}`);
        return { url, record };
      }
    }
    assetManager.recordWarning(
      `No external protagonist GLB uploaded yet (expected ${PROTAGONIST_CONFIG.modelUrls[0]} or ${PROTAGONIST_CONFIG.modelUrls[1]}). Using built-in fallback until uploaded.`
    );
    return null;
  }

  public inspectGlbRig(root: THREE.Object3D, animations: THREE.AnimationClip[]): GlbRigInspection {
    const boneNames: string[] = [];
    const meshNames: string[] = [];
    const embeddedWeaponMeshes: THREE.Mesh[] = [];
    let hasSkeleton = false;
    let rightHandMesh: THREE.Mesh | null = null;
    let pelvisMesh: THREE.Mesh | null = null;
    let beltMesh: THREE.Mesh | null = null;
    let shoesMesh: THREE.Mesh | null = null;
    let skinMesh: THREE.Mesh | null = null;
    let leftBootMesh: THREE.Mesh | null = null;
    let rightBootMesh: THREE.Mesh | null = null;
    let muzzleMesh: THREE.Mesh | null = null;

    root.traverse((obj) => {
      if ((obj as THREE.Bone).isBone) {
        hasSkeleton = true;
        boneNames.push(obj.name || 'bone');
      }
      if ((obj as THREE.SkinnedMesh).isSkinnedMesh) {
        hasSkeleton = true;
      }
      if (!(obj as THREE.Mesh).isMesh) return;
      const mesh = obj as THREE.Mesh;
      const name = (mesh.name || '').trim();
      const lower = name.toLowerCase();
      meshNames.push(name);

      if (EMBEDDED_PISTOL_NAMES.has(lower)) {
        embeddedWeaponMeshes.push(mesh);
      }
      if (lower === 'right_hand') rightHandMesh = mesh;
      else if (lower === 'pelvis') pelvisMesh = mesh;
      else if (lower === 'belt') beltMesh = mesh;
      else if (lower === 'shoes') shoesMesh = mesh;
      else if (lower === 'skin') skinMesh = mesh;
      else if (lower === 'left_boot') leftBootMesh = mesh;
      else if (lower === 'right_boot') rightBootMesh = mesh;
      else if (lower === 'pistol_muzzle') muzzleMesh = mesh;
    });

    return {
      isRigged: hasSkeleton && boneNames.length > 0,
      hasSkeleton,
      boneNames,
      clipCount: animations.length,
      meshNames,
      embeddedWeaponMeshes,
      rightHandMesh,
      pelvisMesh,
      beltMesh,
      shoesMesh,
      skinMesh,
      leftBootMesh,
      rightBootMesh,
      muzzleMesh,
    };
  }

  public async loadExternalAnimationClip(state: ProtagonistAnimState): Promise<THREE.AnimationClip | null> {
    const url = PROTAGONIST_CONFIG.externalAnimationUrls[state];
    if (!url) return null;
    const record = await assetManager.load(url, { silentMissing: true });
    if (!record || record.animations.length === 0) return null;
    return record.animations[0];
  }

  public async loadExternalFirearm(weaponId: WeaponId): Promise<THREE.Group | null> {
    if (weaponId === 'fists') return null;
    const url = `${PROTAGONIST_CONFIG.firearmBasePath}/${weaponId}.glb`;
    const record = await assetManager.load(url, { silentMissing: true });
    if (!record) return null;
    const clone = assetManager.cloneStatic(record);
    clone.traverse((obj) => {
      if (!(obj as THREE.Mesh).isMesh) return;
      const m = obj as THREE.Mesh;
      m.castShadow = true;
      m.receiveShadow = true;
      m.frustumCulled = true;
    });
    return clone;
  }

  /**
   * Adjusts PBR material properties for realistic outdoor/indoor skin and fabric response,
   * computes missing vertex normals on raw trimesh GLBs, and preserves vertex COLOR_0 data.
   */
  public tuneCharacterMaterials(root: THREE.Object3D): void {
    root.traverse((obj) => {
      if (!(obj as THREE.Mesh).isMesh) return;
      const mesh = obj as THREE.Mesh;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      // Skinned meshes deform far from their bind-pose bounding sphere during animations (e.g. Jump/Death/Wave)
      mesh.frustumCulled = !(mesh as THREE.SkinnedMesh).isSkinnedMesh;

      const geo = mesh.geometry;
      if (geo && !geo.attributes.normal) {
        geo.computeVertexNormals();
      }
      const hasVertexColors = Boolean(geo?.attributes.color);

      const tune = (mat: THREE.Material) => {
        if (!(mat instanceof THREE.MeshStandardMaterial)) return;
        const name = `${mat.name || ''} ${mesh.name || ''}`.toLowerCase();

        if (hasVertexColors && !mat.map) {
          mat.vertexColors = true;
          mat.color.setHex(0xffffff);
        }

        if (/(skin|face|head|body|hand|arm|neck|ear|nose)/.test(name)) {
          if (!mat.roughnessMap) mat.roughness = 0.62;
          mat.metalness = 0.02;
          mat.envMapIntensity = 0.68;
        } else if (/(jacket|lapel)/.test(name)) {
          if (!mat.roughnessMap) mat.roughness = 0.48;
          mat.metalness = 0.14;
          mat.envMapIntensity = 0.85;
        } else if (/(tank|shirt|cloth|fabric|pants|trouser|jeans|pelvis|thigh|knee|lower_leg|sleeve)/.test(name)) {
          if (!mat.roughnessMap) mat.roughness = 0.86;
          mat.metalness = 0.02;
          mat.envMapIntensity = 0.42;
        } else if (/(watch|chain|buckle|zipper|button|metal|ring)/.test(name)) {
          mat.metalness = 0.82;
          mat.roughness = 0.28;
          mat.envMapIntensity = 1.15;
        } else if (/(pistol_slide|pistol_muzzle)/.test(name)) {
          mat.metalness = 0.78;
          mat.roughness = 0.34;
          mat.envMapIntensity = 1.1;
        } else if (/(pistol_grip)/.test(name)) {
          mat.metalness = 0.12;
          mat.roughness = 0.78;
          mat.envMapIntensity = 0.5;
        } else if (/(hair|beard|brow)/.test(name)) {
          if (!mat.roughnessMap) mat.roughness = 0.86;
          mat.metalness = 0.03;
          mat.envMapIntensity = 0.38;
        } else if (/(eye)/.test(name)) {
          if (!mat.roughnessMap) mat.roughness = 0.12;
          mat.metalness = 0.08;
          mat.envMapIntensity = 1.25;
        } else if (/(shoe|boot|sneaker|leather|belt)/.test(name)) {
          if (!mat.roughnessMap) mat.roughness = 0.54;
          mat.metalness = 0.06;
          mat.envMapIntensity = 0.72;
        }
        mat.needsUpdate = true;
      };

      if (Array.isArray(mesh.material)) mesh.material.forEach(tune);
      else if (mesh.material) tune(mesh.material);
    });
  }

  public disposeClonedObject(root: THREE.Object3D): void {
    assetManager.disposeObjectResources(root, false);
  }
}

export const characterAssetManager = new CharacterAssetManager();
