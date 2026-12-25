import * as THREE from 'three';
import { assetManager } from './assetManager';
import type { CharacterRig } from './characterBuilder';

const REQUIRED_ANIMS = ['idle', 'walk', 'run', 'punch'] as const;
type AnimKey = (typeof REQUIRED_ANIMS)[number] | 'jump' | 'sit' | 'drive';

const ANIM_PATTERNS: Record<AnimKey, RegExp> = {
  idle: /(idle|stand|breath)/i,
  walk: /(walk|strut)/i,
  run: /(run|sprint|jog)/i,
  punch: /(punch|attack|melee|strike|jab|hit|fight)/i,
  jump: /(jump|leap|hop)/i,
  sit: /(sit|seated)/i,
  drive: /(drive|ride|driving)/i,
};

const RIGHT_HAND_RE = /(righthand|hand_r|hand\.r|hand-r|r_hand|mixamorigrighthand|wristr|bip01.?r.?hand)/i;

const reportedMissing = new Set<string>();

function findClip(clips: THREE.AnimationClip[], key: AnimKey): THREE.AnimationClip | null {
  const re = ANIM_PATTERNS[key];
  return clips.find((c) => re.test(c.name || '')) ?? null;
}

function findRightHandBone(root: THREE.Object3D): THREE.Object3D | null {
  let found: THREE.Object3D | null = null;
  root.traverse((obj) => {
    if (found) return;
    if (RIGHT_HAND_RE.test(obj.name || '')) {
      found = obj;
    }
  });
  return found;
}

export interface ExternalCharacterOptions {
  url: '/models/player.glb' | '/models/npc.glb';
  targetHeight?: number;
  onStatus?: (msg: string) => void;
}

/**
 * Loads player.glb or npc.glb once via AssetManager, clones with SkeletonUtils.clone,
 * normalizes height/ground/shadows, plays idle/walk/run/punch/jump/sit/drive via AnimationMixer,
 * attaches weaponMount to the RightHand bone, and reports any missing animation clips.
 */
export function applyExternalCharacterModel(
  rig: CharacterRig,
  options: ExternalCharacterOptions
): void {
  let isDisposed = false;
  const origDispose = rig.dispose;
  rig.dispose = () => {
    isDisposed = true;
    origDispose();
  };

  void assetManager.load(options.url, { silentMissing: options.url === '/models/npc.glb' }).then((record) => {
    if (!record || isDisposed) return;

    const cloned = assetManager.cloneSkinned(record);
    const wrapper = new THREE.Group();
    wrapper.name = `ExternalChar_${options.url}`;
    wrapper.add(cloned);

    // Enable shadows and optimize cloned materials
    cloned.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        const m = obj as THREE.Mesh;
        m.castShadow = true;
        m.receiveShadow = true;
        m.frustumCulled = true;
      }
    });

    // Scale uniformly to match old character height (~1.78m) and place feet at y = 0
    wrapper.updateMatrixWorld(true);
    const rawBox = new THREE.Box3().setFromObject(cloned);
    const rawSize = rawBox.getSize(new THREE.Vector3());
    const targetH = options.targetHeight ?? 1.78;
    const scale = rawSize.y > 0.1 ? targetH / rawSize.y : 1;
    cloned.scale.multiplyScalar(scale);
    wrapper.updateMatrixWorld(true);
    const scaledBox = new THREE.Box3().setFromObject(cloned);
    const scaledCenter = scaledBox.getCenter(new THREE.Vector3());
    cloned.position.x -= scaledCenter.x;
    cloned.position.z -= scaledCenter.z;
    cloned.position.y -= scaledBox.min.y;
    wrapper.updateMatrixWorld(true);

    // Set up AnimationMixer & inspect clips for missing required animations
    const mixer = new THREE.AnimationMixer(cloned);
    const actions: Partial<Record<AnimKey, THREE.AnimationAction>> = {};
    const missing: string[] = [];

    for (const key of REQUIRED_ANIMS) {
      const clip = findClip(record.animations, key);
      if (clip) {
        const action = mixer.clipAction(clip);
        if (key === 'punch') {
          action.setLoop(THREE.LoopOnce, 1);
          action.clampWhenFinished = false;
        }
        actions[key] = action;
      } else {
        missing.push(key);
      }
    }
    for (const optKey of ['jump', 'sit', 'drive'] as const) {
      const clip = findClip(record.animations, optKey);
      if (clip) actions[optKey] = mixer.clipAction(clip);
    }

    if (missing.length > 0 && !reportedMissing.has(options.url)) {
      reportedMissing.add(options.url);
      const msg = `${options.url} is missing animation(s): ${missing.join(', ')}`;
      assetManager.recordWarning(msg);
      options.onStatus?.(msg);
    }

    // Attach weaponMount to the RightHand bone if present
    const rightHandBone = findRightHandBone(cloned);
    const prevWeaponParent = rig.weaponMount.parent;
    const prevWeaponPos = rig.weaponMount.position.clone();
    const prevWeaponRot = rig.weaponMount.rotation.clone();
    const prevWeaponScale = rig.weaponMount.scale.clone();

    if (rightHandBone) {
      rightHandBone.add(rig.weaponMount);
      // Compensate bone/character world scale so attached weapons stay true-to-life size
      const inv = 1 / Math.max(0.05, scale);
      rig.weaponMount.position.set(0, 0, 0);
      rig.weaponMount.rotation.set(0, Math.PI, 0);
      rig.weaponMount.scale.setScalar(inv);
    } else {
      // Fallback: mount at right-hand height directly on wrapper facing -Z
      wrapper.add(rig.weaponMount);
      rig.weaponMount.position.set(0.32, 1.05, -0.35);
      rig.weaponMount.rotation.set(0, 0, 0);
      rig.weaponMount.scale.setScalar(1);
      if (!reportedMissing.has(`${options.url}_hand`)) {
        reportedMissing.add(`${options.url}_hand`);
        assetManager.recordWarning(`${options.url} has no RightHand bone; weapons use fallback shoulder-hand offset.`);
      }
    }

    // Hide old procedural character body while keeping contact shadow inside root
    rig.bodyPivot.visible = false;
    rig.root.add(wrapper);

    // Start idle if available
    let activeKey: AnimKey | null = null;
    if (actions.idle) {
      actions.idle.play();
      activeKey = 'idle';
    }

    let lastTime: number | null = null;
    let wasPunching = false;

    const fadeTo = (next: AnimKey, fadeSec = 0.16) => {
      const nextAct = actions[next];
      if (!nextAct) return;
      if (activeKey === next && next !== 'punch') return;
      const prevAct = activeKey ? actions[activeKey] : null;
      if (prevAct && prevAct !== nextAct) prevAct.fadeOut(fadeSec);
      nextAct.reset().fadeIn(fadeSec).play();
      activeKey = next;
    };

    const prevAnimate = rig.animate;
    rig.animate = (params) => {
      const dt = lastTime === null ? 0.016 : Math.min(0.1, Math.max(0, params.time - lastTime));
      lastTime = params.time;

      rig.weaponMount.visible = !params.seated && !params.ko;

      if (params.ko) {
        wrapper.rotation.x = Math.PI * 0.48;
        wrapper.position.y = 0.16;
      } else {
        wrapper.rotation.x = 0;
        wrapper.position.y = params.crouching ? -0.22 : 0;
      }

      const punching = params.punchTimer > 0;
      let target: AnimKey = 'idle';
      if (params.seated) {
        target = actions.drive ? 'drive' : actions.sit ? 'sit' : 'idle';
      } else if (punching && actions.punch) {
        target = 'punch';
      } else if (params.airborne && actions.jump) {
        target = 'jump';
      } else if (params.speed > 0.35) {
        target = params.sprinting && actions.run ? 'run' : actions.walk ? 'walk' : 'idle';
      } else {
        target = 'idle';
      }

      if (target === 'punch') {
        if (!wasPunching) fadeTo('punch', 0.08);
      } else {
        fadeTo(target, 0.16);
      }
      wasPunching = punching;

      mixer.update(dt);

      // Keep procedural rig dormant when external mesh is active
      if (!wrapper.visible) prevAnimate(params);
    };

    const prevDispose = rig.dispose;
    rig.dispose = () => {
      mixer.stopAllAction();
      mixer.uncacheRoot(cloned);
      if (rig.weaponMount.parent !== prevWeaponParent && prevWeaponParent) {
        prevWeaponParent.add(rig.weaponMount);
        rig.weaponMount.position.copy(prevWeaponPos);
        rig.weaponMount.rotation.copy(prevWeaponRot);
        rig.weaponMount.scale.copy(prevWeaponScale);
      }
      wrapper.removeFromParent();
      prevDispose();
    };
  });
}
