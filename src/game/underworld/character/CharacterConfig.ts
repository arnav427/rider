import type { WeaponId, WeaponKind } from '../types';

export type ProtagonistAnimState =
  | 'idle'
  | 'look_around'
  | 'walk'
  | 'run'
  | 'sprint'
  | 'jump'
  | 'land'
  | 'crouch'
  | 'turn'
  | 'stop'
  | 'aim'
  | 'hold_firearm'
  | 'fire'
  | 'reload'
  | 'enter_vehicle'
  | 'exit_vehicle'
  | 'sit_bike'
  | 'drive_car'
  | 'punch';

export interface WeaponGripOffset {
  position: [number, number, number];
  rotation: [number, number, number];
  scale: number;
}

export interface ProtagonistConfig {
  /** Primary drop-in path for the external realistic rigged protagonist GLB. */
  modelUrls: string[];
  /** Optional standalone animation clip packs (Mixamo/humanoid GLBs) merged if present. */
  externalAnimationUrls: Partial<Record<ProtagonistAnimState, string>>;
  /** Optional firearm GLB directory (per weapon ID). */
  firearmBasePath: string;
  /** Target standing height in world meters matching existing collision capsule & camera. */
  targetHeightMeters: number;
  /** Expected world forward axis for Three.js character movement. */
  forwardAxis: '-Z';
  /** Animations expected on a full protagonist rig (reported if missing when GLB loads). */
  coreAnimations: ProtagonistAnimState[];
  /** Per-weapon-kind grip transforms relative to the RightHand bone (tuned for -Z forward aiming). */
  gripOffsets: Record<WeaponKind, WeaponGripOffset>;
  /** Optional fine overrides by specific WeaponId. */
  weaponIdOverrides: Partial<Record<WeaponId, Partial<WeaponGripOffset>>>;
  /** Regex aliases for Mixamo, Blender Rigify, Unreal, and standard humanoid hand bones. */
  boneAliases: {
    rightHand: RegExp;
    leftHand: RegExp;
    head: RegExp;
    spine: RegExp;
    hips: RegExp;
  };
}

export const PROTAGONIST_CONFIG: ProtagonistConfig = {
  modelUrls: [
    '/assets/characters/protagonist/arjun_animated.glb',
    '/assets/characters/protagonist/arjun_realistic.glb',
    '/assets/characters/protagonist/arjun_malhotra_character_prototype.glb',
    '/assets/characters/protagonist/model/protagonist.glb',
    '/models/player.glb',
  ],
  externalAnimationUrls: {
    idle: '/assets/animations/humanoid/idle.glb',
    walk: '/assets/animations/humanoid/walk.glb',
    run: '/assets/animations/humanoid/run.glb',
    sprint: '/assets/animations/humanoid/sprint.glb',
    jump: '/assets/animations/humanoid/jump.glb',
    land: '/assets/animations/humanoid/land.glb',
    crouch: '/assets/animations/humanoid/crouch.glb',
    aim: '/assets/animations/humanoid/aim.glb',
    fire: '/assets/animations/humanoid/fire.glb',
    reload: '/assets/animations/humanoid/reload.glb',
    sit_bike: '/assets/animations/humanoid/sit_bike.glb',
    drive_car: '/assets/animations/humanoid/drive_car.glb',
    punch: '/assets/animations/humanoid/punch.glb',
  },
  firearmBasePath: '/assets/weapons/firearms',
  targetHeightMeters: 1.8,
  forwardAxis: '-Z',
  coreAnimations: ['idle', 'walk', 'run', 'jump', 'crouch', 'aim', 'fire', 'reload', 'punch'],
  gripOffsets: {
    none: { position: [0, 0, 0], rotation: [0, 0, 0], scale: 1 },
    // Tuned for arjun_animated.glb `hand_r` local space so the barrel points straight forward (-Z) and upright (+Y) in PistolAim.
    handgun: { position: [-0.028, -0.032, 0.068], rotation: [-2.4644, 0.7078, 2.9734], scale: 1 },
    rifle: { position: [-0.026, -0.03, 0.072], rotation: [-2.4644, 0.7078, 2.9734], scale: 1 },
    heavy: { position: [-0.024, -0.02, 0.078], rotation: [-2.4644, 0.7078, 2.9734], scale: 1 },
    throwable: { position: [-0.028, -0.032, 0.068], rotation: [-2.4644, 0.7078, 2.9734], scale: 0.95 },
  },
  weaponIdOverrides: {
    pistol: { position: [-0.028, -0.032, 0.068], scale: 1.0 },
    revolver: { position: [-0.028, -0.03, 0.068], scale: 1.02 },
    shotgun: { position: [-0.024, -0.024, 0.074], scale: 1.0 },
    assault_rifle: { position: [-0.026, -0.028, 0.072], scale: 1.0 },
    sniper_rifle: { position: [-0.024, -0.024, 0.074], scale: 1.0 },
    rpg: { position: [-0.02, -0.01, 0.082], scale: 1.0 },
  },
  boneAliases: {
    rightHand: /(righthand|hand_r|hand\.r|hand-r|r_hand|mixamorig:?righthand|wristr|bip01.?r.?hand)/i,
    leftHand: /(lefthand|hand_l|hand\.l|hand-l|l_hand|mixamorig:?lefthand|wristl|bip01.?l.?hand)/i,
    head: /(mixamorig:?head|head\b|neck_02)/i,
    spine: /(mixamorig:?spine2|mixamorig:?spine1|spine_02|chest|upperchest)/i,
    hips: /(mixamorig:?hips|hips\b|pelvis|rootmotion)/i,
  },
};

export const ANIM_CLIP_PATTERNS: Record<ProtagonistAnimState, RegExp> = {
  idle: /(idle|stand|breath)/i,
  look_around: /(look|survey|idle_alt|idle2)/i,
  walk: /(walk|strut)/i,
  run: /(run|jog)/i,
  sprint: /(sprint|fast_run|run_fast)/i,
  jump: /(jump|leap|hop)/i,
  land: /(land|landing|fall_end)/i,
  crouch: /(crouch|sneak|duck)/i,
  turn: /(turn|pivot)/i,
  stop: /(stop|brake|halt)/i,
  aim: /(aim|rifle_aim|pistol_aim|ads)/i,
  hold_firearm: /(hold|gun_idle|rifle_idle|pistol_idle)/i,
  fire: /(fire|shoot|recoil|gunshot)/i,
  reload: /(reload|mag)/i,
  enter_vehicle: /(enter|mount|get_in)/i,
  exit_vehicle: /(exit|dismount|get_out)/i,
  sit_bike: /(bike|motorcycle|ride|moto)/i,
  drive_car: /(drive|driving|sit|seated)/i,
  punch: /(punch|melee|attack|strike|jab|fight)/i,
};

/**
 * Easy-to-tune constants for parenting weapons to arjun_animated.glb's `hand_r` bone.
 * Coordinates are in character-normalized meters inside `hand_r`'s local space.
 * The rotation aligns local weapon forward (-Z) and up (+Y) straight along game forward during PistolAim.
 */
export const ARJUN_HAND_R_WEAPON_POSITION: [number, number, number] = [-0.028, -0.032, 0.068];
export const ARJUN_HAND_R_WEAPON_ROTATION: [number, number, number] = [-2.4644, 0.7078, 2.9734];

