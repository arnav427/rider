export type NpcLifeState =
  | 'walking'
  | 'standing'
  | 'talking'
  | 'driving'
  | 'injured'
  | 'frightened'
  | 'running_away'
  | 'falling'
  | 'dead'
  | 'despawned';

export const NPC_CORPSE_DESPAWN_SECONDS = 20;
export const NPC_INITIAL_HEALTH = 100;

export interface NpcHitOutcome {
  accepted: boolean;
  newState: NpcLifeState;
  newHealth: number;
  died: boolean;
  flee: boolean;
  /** Explicit rule: true for firearm kills, ALWAYS false for vehicle-collision deaths. */
  triggersWanted: boolean;
  corpseTimerSec: number;
  effect: 'none' | 'pain' | 'blood_stylized';
}

export interface NpcReactionRecord {
  hp: number;
  lifeState: NpcLifeState;
  bulletHits: number;
  deathTimer: number;
  fallTimer: number;
  seenProjectiles: Set<string>;
}

export function createNpcReactionRecord(initialState: NpcLifeState = 'walking'): NpcReactionRecord {
  return {
    hp: NPC_INITIAL_HEALTH,
    lifeState: initialState,
    bulletHits: 0,
    deathTimer: 0,
    fallTimer: 0,
    seenProjectiles: new Set<string>(),
  };
}

/**
 * Explicit firearm rule:
 * - Every NPC starts at 100 HP.
 * - One projectile ID can only hit an NPC once.
 * - 1st confirmed bullet hit -> injured + flee/running_away (triggers wanted evaluation).
 * - 2nd confirmed bullet hit -> dead (regardless of firearm category), 60s removal timer, triggers wanted.
 * - Never switches back from dead to injured.
 */
export function applyFirearmHitToNpc(rec: NpcReactionRecord, projectileId: string): NpcHitOutcome {
  if (rec.lifeState === 'dead' || rec.lifeState === 'despawned') {
    return {
      accepted: false,
      newState: rec.lifeState,
      newHealth: 0,
      died: false,
      flee: false,
      triggersWanted: false,
      corpseTimerSec: rec.deathTimer,
      effect: 'none',
    };
  }

  if (rec.seenProjectiles.has(projectileId)) {
    return {
      accepted: false,
      newState: rec.lifeState,
      newHealth: rec.hp,
      died: false,
      flee: false,
      triggersWanted: false,
      corpseTimerSec: 0,
      effect: 'none',
    };
  }
  rec.seenProjectiles.add(projectileId);
  rec.bulletHits += 1;

  if (rec.bulletHits === 1) {
    rec.hp = 50;
    rec.lifeState = 'running_away';
    return {
      accepted: true,
      newState: 'running_away',
      newHealth: rec.hp,
      died: false,
      flee: true,
      triggersWanted: true,
      corpseTimerSec: 0,
      effect: 'pain',
    };
  }

  // 2nd confirmed hit is always fatal regardless of weapon category
  rec.hp = 0;
  rec.lifeState = 'dead';
  rec.deathTimer = NPC_CORPSE_DESPAWN_SECONDS;
  rec.fallTimer = 0.55;
  return {
    accepted: true,
    newState: 'dead',
    newHealth: 0,
    died: true,
    flee: false,
    triggersWanted: true,
    corpseTimerSec: NPC_CORPSE_DESPAWN_SECONDS,
    effect: 'blood_stylized',
  };
}

/**
 * Explicit vehicle-collision rule:
 * - Minor impact (< 6.5 m/s): frightened/falling, recovers.
 * - Heavy impact (>= 6.5 m/s): fatal, dead, removed after 60s.
 * - CRITICAL: NEVER increases wanted level or initiates police pursuit (triggersWanted = false).
 */
export function applyVehicleCollisionToNpc(rec: NpcReactionRecord, impactSpeedMs: number): NpcHitOutcome {
  if (rec.lifeState === 'dead' || rec.lifeState === 'despawned') {
    return {
      accepted: false,
      newState: rec.lifeState,
      newHealth: 0,
      died: false,
      flee: false,
      triggersWanted: false,
      corpseTimerSec: rec.deathTimer,
      effect: 'none',
    };
  }

  if (impactSpeedMs >= 6.5) {
    rec.hp = 0;
    rec.lifeState = 'dead';
    rec.deathTimer = NPC_CORPSE_DESPAWN_SECONDS;
    rec.fallTimer = 0.6;
    return {
      accepted: true,
      newState: 'dead',
      newHealth: 0,
      died: true,
      flee: false,
      triggersWanted: false, // Explicit design rule: vehicle kills NEVER raise wanted level
      corpseTimerSec: NPC_CORPSE_DESPAWN_SECONDS,
      effect: 'blood_stylized',
    };
  }

  rec.hp = Math.max(25, rec.hp - Math.round(impactSpeedMs * 6));
  rec.lifeState = 'falling';
  rec.fallTimer = 1.6;
  return {
    accepted: true,
    newState: 'falling',
    newHealth: rec.hp,
    died: false,
    flee: true,
    triggersWanted: false,
    corpseTimerSec: 0,
    effect: 'pain',
  };
}

export function stepNpcReaction(rec: NpcReactionRecord, dt: number): { shouldDespawn: boolean; recovered: boolean } {
  if (rec.lifeState === 'dead') {
    rec.fallTimer = Math.max(0, rec.fallTimer - dt);
    rec.deathTimer -= dt;
    if (rec.deathTimer <= 0) {
      rec.lifeState = 'despawned';
      return { shouldDespawn: true, recovered: false };
    }
    return { shouldDespawn: false, recovered: false };
  }
  if (rec.lifeState === 'falling') {
    rec.fallTimer -= dt;
    if (rec.fallTimer <= 0) {
      rec.lifeState = 'running_away';
      return { shouldDespawn: false, recovered: true };
    }
  }
  return { shouldDespawn: false, recovered: false };
}
