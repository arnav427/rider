import * as THREE from 'three';
import { GLTFLoader, type GLTF } from 'three/addons/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';

export type AssetStatus = 'idle' | 'loading' | 'loaded' | 'missing' | 'error';

export interface LoadedAssetRecord {
  url: string;
  gltf: GLTF;
  scene: THREE.Group;
  animations: THREE.AnimationClip[];
  meshCount: number;
}

export interface AssetProgressSnapshot {
  total: number;
  loaded: number;
  failed: number;
  active: number;
  pct: number;
  statuses: Record<string, AssetStatus>;
  warnings: string[];
}

type ProgressListener = (snapshot: AssetProgressSnapshot) => void;

/**
 * Shared GLTF/GLB Asset Manager with caching, progress reporting,
 * texture color-space correction, anisotropy optimization, safe cloning,
 * instancing/LOD helpers, distance checks, and honest missing-asset warnings.
 */
class AssetManager {
  private loader = new GLTFLoader();
  private cache = new Map<string, Promise<LoadedAssetRecord | null>>();
  private resolved = new Map<string, LoadedAssetRecord | null>();
  private statuses = new Map<string, AssetStatus>();
  private warningSet = new Set<string>();
  private warnings: string[] = [];
  private listeners = new Set<ProgressListener>();
  private maxAnisotropy = 4;

  public configureRenderer(renderer: THREE.WebGLRenderer): void {
    try {
      this.maxAnisotropy = Math.min(16, renderer.capabilities.getMaxAnisotropy() || 4);
    } catch {
      this.maxAnisotropy = 4;
    }
  }

  public onProgress(listener: ProgressListener): () => void {
    this.listeners.add(listener);
    listener(this.getSnapshot());
    return () => {
      this.listeners.delete(listener);
    };
  }

  public getSnapshot(): AssetProgressSnapshot {
    let loaded = 0;
    let failed = 0;
    let active = 0;
    const statusObj: Record<string, AssetStatus> = {};
    for (const [k, v] of this.statuses.entries()) {
      statusObj[k] = v;
      if (v === 'loaded') loaded += 1;
      else if (v === 'missing' || v === 'error') failed += 1;
      else if (v === 'loading') active += 1;
    }
    const total = this.statuses.size;
    const done = loaded + failed;
    const pct = total === 0 ? 100 : Math.round((done / total) * 100);
    return {
      total,
      loaded,
      failed,
      active,
      pct,
      statuses: statusObj,
      warnings: [...this.warnings],
    };
  }

  public recordWarning(message: string): void {
    if (this.warningSet.has(message)) return;
    this.warningSet.add(message);
    this.warnings.push(message);
    console.warn(`[AssetManager] ${message}`);
    this.emit();
  }

  private emit(): void {
    const snap = this.getSnapshot();
    for (const fn of this.listeners) {
      fn(snap);
    }
  }

  public isWithinLoadDistance(
    ax: number,
    az: number,
    bx: number,
    bz: number,
    maxDistance: number
  ): boolean {
    return Math.hypot(ax - bx, az - bz) <= maxDistance;
  }

  /**
   * Ensures PBR maps use accurate color spaces, anisotropy, and shadow flags.
   */
  public optimizeObjectMaterials(root: THREE.Object3D): number {
    let meshCount = 0;
    root.traverse((obj) => {
      if (!(obj as THREE.Mesh).isMesh) return;
      meshCount += 1;
      const mesh = obj as THREE.Mesh;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.frustumCulled = true;
      if (mesh.geometry && !mesh.geometry.getAttribute('normal')) {
        mesh.geometry.computeVertexNormals();
      }

      const tuneTex = (tex: THREE.Texture | null | undefined, isColor: boolean) => {
        if (!tex) return;
        const targetSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
        const changedSpace = tex.colorSpace !== targetSpace;
        tex.colorSpace = targetSpace;
        if (tex.anisotropy !== this.maxAnisotropy) tex.anisotropy = this.maxAnisotropy;
        tex.minFilter = THREE.LinearMipmapLinearFilter;
        tex.magFilter = THREE.LinearFilter;
        if (changedSpace) tex.needsUpdate = true;
      };

      const fixMat = (mat: THREE.Material) => {
        if (!(mat instanceof THREE.MeshStandardMaterial)) return;
        tuneTex(mat.map, true);
        tuneTex(mat.emissiveMap, true);
        tuneTex(mat.normalMap, false);
        tuneTex(mat.roughnessMap, false);
        tuneTex(mat.metalnessMap, false);
        tuneTex(mat.aoMap, false);
      };

      if (Array.isArray(mesh.material)) mesh.material.forEach(fixMat);
      else if (mesh.material) fixMat(mesh.material);
    });
    return meshCount;
  }

  /**
   * Loads a GLB/GLTF asset once and caches the result Promise.
   * Returns `null` cleanly if missing or invalid without crashing the game.
   */
  public load(url: string, opts?: { silentMissing?: boolean }): Promise<LoadedAssetRecord | null> {
    const existing = this.cache.get(url);
    if (existing) return existing;

    this.statuses.set(url, 'loading');
    this.emit();

    const loadWithGltf = (resolve: (r: LoadedAssetRecord | null) => void) => {
      this.loader.load(
        url,
        (gltf) => {
          const scene = gltf?.scene;
          if (!scene) {
            this.statuses.set(url, 'error');
            this.resolved.set(url, null);
            this.recordWarning(`Asset "${url}" loaded with no root scene; using fallback.`);
            resolve(null);
            return;
          }
          const meshCount = this.optimizeObjectMaterials(scene);
          if (meshCount === 0) {
            this.statuses.set(url, 'error');
            this.resolved.set(url, null);
            this.recordWarning(`Asset "${url}" contains zero meshes; using fallback.`);
            resolve(null);
            return;
          }
          const rec: LoadedAssetRecord = {
            url,
            gltf,
            scene,
            animations: gltf.animations ?? [],
            meshCount,
          };
          this.statuses.set(url, 'loaded');
          this.resolved.set(url, rec);
          this.emit();
          resolve(rec);
        },
        undefined,
        () => {
          this.statuses.set(url, 'missing');
          this.resolved.set(url, null);
          if (!opts?.silentMissing) {
            this.recordWarning(`Missing or unreadable asset "${url}" — using procedural fallback.`);
          } else {
            this.emit();
          }
          resolve(null);
        }
      );
    };

    const p = new Promise<LoadedAssetRecord | null>((resolve) => {
      fetch(url, { method: 'HEAD' })
        .then((res) => {
          const ct = (res.headers.get('content-type') || '').toLowerCase();
          if (!res.ok || ct.includes('text/html')) {
            this.statuses.set(url, 'missing');
            this.resolved.set(url, null);
            if (!opts?.silentMissing) {
              this.recordWarning(`Missing asset "${url}" — using procedural fallback.`);
            } else {
              this.emit();
            }
            resolve(null);
            return;
          }
          loadWithGltf(resolve);
        })
        .catch(() => {
          loadWithGltf(resolve);
        });
    });

    this.cache.set(url, p);
    return p;
  }

  public cloneStatic(record: LoadedAssetRecord): THREE.Group {
    const clone = record.scene.clone(true);
    return clone;
  }

  public cloneSkinned(record: LoadedAssetRecord): THREE.Object3D {
    return SkeletonUtils.clone(record.scene);
  }

  /**
   * Builds a THREE.LOD wrapper using high-detail mesh near camera and optional simplified proxy at distance.
   */
  public createLodWrapper(highDetail: THREE.Object3D, lowDetail?: THREE.Object3D, switchDist = 65): THREE.LOD {
    const lod = new THREE.LOD();
    lod.addLevel(highDetail, 0);
    if (lowDetail) {
      lod.addLevel(lowDetail, switchDist);
    }
    return lod;
  }

  /**
   * Creates an InstancedMesh for repeated single-geometry environment assets (trees, lamps, props).
   */
  public createInstancedFromMesh(
    mesh: THREE.Mesh,
    transforms: THREE.Matrix4[]
  ): THREE.InstancedMesh {
    const inst = new THREE.InstancedMesh(mesh.geometry, mesh.material, transforms.length);
    inst.castShadow = true;
    inst.receiveShadow = true;
    inst.frustumCulled = true;
    transforms.forEach((m, i) => inst.setMatrixAt(i, m));
    inst.instanceMatrix.needsUpdate = true;
    return inst;
  }

  public disposeObjectResources(root: THREE.Object3D, disposeGeometries = false): void {
    const seenMats = new Set<THREE.Material>();
    const seenGeos = new Set<THREE.BufferGeometry>();
    root.traverse((obj) => {
      if (!(obj as THREE.Mesh).isMesh) return;
      const m = obj as THREE.Mesh;
      if (disposeGeometries && m.geometry && !seenGeos.has(m.geometry)) {
        seenGeos.add(m.geometry);
        m.geometry.dispose();
      }
      if (Array.isArray(m.material)) {
        for (const mat of m.material) {
          if (!seenMats.has(mat)) {
            seenMats.add(mat);
            mat.dispose();
          }
        }
      } else if (m.material && !seenMats.has(m.material)) {
        seenMats.add(m.material);
        m.material.dispose();
      }
    });
  }

  public disposeCache(): void {
    for (const rec of this.resolved.values()) {
      if (rec) this.disposeObjectResources(rec.scene, true);
    }
    this.cache.clear();
    this.resolved.clear();
    this.statuses.clear();
    this.warningSet.clear();
    this.warnings = [];
    this.emit();
  }
}

export const assetManager = new AssetManager();
