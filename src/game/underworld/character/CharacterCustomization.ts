import * as THREE from 'three';

export interface CharacterAppearancePatch {
  skin?: string;
  shirt?: string;
  pants?: string;
  accent?: string;
  hair?: string;
  hasCap?: boolean;
}

interface CustomizableSlots {
  skin: THREE.MeshStandardMaterial[];
  shirt: THREE.MeshStandardMaterial[];
  pants: THREE.MeshStandardMaterial[];
  accent: THREE.MeshStandardMaterial[];
  hair: THREE.MeshStandardMaterial[];
  capNodes: THREE.Object3D[];
}

/**
 * Modular outfit & appearance customization layer for external GLB protagonist models.
 * Discovers named material/mesh slots cleanly and preserves authored albedo textures
 * (only tinting untextured materials or explicit swatch slots).
 */
export class CharacterCustomization {
  private slots: CustomizableSlots = {
    skin: [],
    shirt: [],
    pants: [],
    accent: [],
    hair: [],
    capNodes: [],
  };

  public bindExternalRoot(root: THREE.Object3D): void {
    this.slots = { skin: [], shirt: [], pants: [], accent: [], hair: [], capNodes: [] };
    const seen = new Set<THREE.Material>();

    root.traverse((obj) => {
      const objName = (obj.name || '').toLowerCase();
      if (/(^|[_.-])(cap|hat|beanie|helmet)([_.-]|$)/.test(objName)) {
        this.slots.capNodes.push(obj);
      }

      if (!(obj as THREE.Mesh).isMesh) return;
      const mesh = obj as THREE.Mesh;
      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];

      for (const mat of mats) {
        if (!(mat instanceof THREE.MeshStandardMaterial) || seen.has(mat)) continue;
        seen.add(mat);
        const label = `${mat.name || ''} ${objName}`.toLowerCase();
        if (/(skin|face|body|head|hand|arm)/.test(label) && !/(hair|beard|brow|cloth|shirt|jacket)/.test(label)) {
          this.slots.skin.push(mat);
        } else if (/(hair|beard|brow)/.test(label)) {
          this.slots.hair.push(mat);
        } else if (/(pants|trouser|jeans|shorts|legs)/.test(label)) {
          this.slots.pants.push(mat);
        } else if (/(jacket|shirt|top|hoodie|kurta|coat|torso|vest)/.test(label)) {
          this.slots.shirt.push(mat);
        } else if (/(accent|trim|stripe|watch|chain|tie|cap|hat)/.test(label)) {
          this.slots.accent.push(mat);
        }
      }
    });
  }

  public apply(patch: CharacterAppearancePatch): void {
    const tintUntextured = (mats: THREE.MeshStandardMaterial[], hex?: string) => {
      if (!hex) return;
      for (const m of mats) {
        if (!m.map) m.color.set(hex);
      }
    };

    tintUntextured(this.slots.skin, patch.skin);
    tintUntextured(this.slots.shirt, patch.shirt);
    tintUntextured(this.slots.pants, patch.pants);
    tintUntextured(this.slots.accent, patch.accent);
    tintUntextured(this.slots.hair, patch.hair);

    if (patch.hasCap !== undefined) {
      for (const node of this.slots.capNodes) {
        node.visible = patch.hasCap;
      }
    }
  }
}
