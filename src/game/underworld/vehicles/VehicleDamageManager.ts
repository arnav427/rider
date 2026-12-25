import {
  ALL_DAMAGE_COMPONENTS,
  DEFAULT_DAMAGE_THRESHOLDS,
  type DamageComponentId,
  type DamageTier,
  type VehicleModularConfig,
} from './VehicleConfiguration';

export type ImpactSide = 'front' | 'rear' | 'left' | 'right' | 'top' | 'general';

export interface ComponentDamageResult {
  totalDamagePct: number;
  tier: DamageTier;
  newlyDetached: DamageComponentId[];
  brokenLights: DamageComponentId[];
  brokenGlass: DamageComponentId[];
  becameCritical: boolean;
  becameHeavy: boolean;
  impactDamageApplied: number;
}

const SIDE_COMPONENTS: Record<ImpactSide, Array<{ id: DamageComponentId; weight: number }>> = {
  front: [
    { id: 'frontBumper', weight: 1.0 },
    { id: 'hood', weight: 0.72 },
    { id: 'headlightL', weight: 0.65 },
    { id: 'headlightR', weight: 0.65 },
    { id: 'windshield', weight: 0.42 },
    { id: 'engine', weight: 0.56 },
    { id: 'wheelFL', weight: 0.25 },
    { id: 'wheelFR', weight: 0.25 },
  ],
  rear: [
    { id: 'rearBumper', weight: 1.0 },
    { id: 'trunk', weight: 0.75 },
    { id: 'taillightL', weight: 0.65 },
    { id: 'taillightR', weight: 0.65 },
    { id: 'rearWindow', weight: 0.45 },
    { id: 'wheelRL', weight: 0.22 },
    { id: 'wheelRR', weight: 0.22 },
  ],
  left: [
    { id: 'doorFL', weight: 0.95 },
    { id: 'doorRL', weight: 0.7 },
    { id: 'mirrorL', weight: 0.85 },
    { id: 'sideWindows', weight: 0.6 },
    { id: 'wheelFL', weight: 0.4 },
    { id: 'wheelRL', weight: 0.3 },
    { id: 'headlightL', weight: 0.25 },
  ],
  right: [
    { id: 'doorFR', weight: 0.95 },
    { id: 'doorRR', weight: 0.7 },
    { id: 'mirrorR', weight: 0.85 },
    { id: 'sideWindows', weight: 0.6 },
    { id: 'wheelFR', weight: 0.4 },
    { id: 'wheelRR', weight: 0.3 },
    { id: 'headlightR', weight: 0.25 },
  ],
  top: [
    { id: 'roof', weight: 1.0 },
    { id: 'windshield', weight: 0.65 },
    { id: 'rearWindow', weight: 0.5 },
    { id: 'sideWindows', weight: 0.5 },
  ],
  general: [
    { id: 'frontBumper', weight: 0.45 },
    { id: 'rearBumper', weight: 0.4 },
    { id: 'hood', weight: 0.35 },
    { id: 'engine', weight: 0.5 },
    { id: 'windshield', weight: 0.35 },
  ],
};

const GLASS_COMPONENTS: DamageComponentId[] = ['windshield', 'rearWindow', 'sideWindows'];
const LIGHT_COMPONENTS: DamageComponentId[] = ['headlightL', 'headlightR', 'taillightL', 'taillightR'];

/**
 * Pure, deterministic component-level vehicle damage manager.
 * Tracks individual HP for bumpers, hood, trunk, doors, roof, windows, lights, mirrors,
 * wheels, and engine; computes localized impact damage, progressive tiers, detachment events,
 * and handling/visibility/engine performance multipliers.
 */
export class VehicleDamageManager {
  public readonly maxHealth: Record<DamageComponentId, number>;
  public readonly health: Record<DamageComponentId, number>;
  public readonly detached = new Set<DamageComponentId>();
  public readonly detachableSet: Set<DamageComponentId>;
  public totalDamagePct = 0;
  public tier: DamageTier = 'pristine';
  public exploded = false;
  public criticalTimer = 0;

  constructor(config: VehicleModularConfig) {
    this.maxHealth = { ...config.defaultComponentHealth };
    this.health = { ...config.defaultComponentHealth };
    this.detachableSet = new Set(config.detachableComponents);
  }

  public getComponentPct(id: DamageComponentId): number {
    const maxHp = this.maxHealth[id] || 100;
    return Math.max(0, Math.min(100, (1 - this.health[id] / maxHp) * 100));
  }

  public computeOverallDamagePct(): number {
    // Weighted toward chassis-critical components so minor mirrors alone don't explode a car
    const weights: Partial<Record<DamageComponentId, number>> = {
      engine: 2.8,
      frontBumper: 1.4,
      rearBumper: 1.2,
      hood: 1.4,
      trunk: 0.8,
      doorFL: 1.1,
      doorFR: 1.1,
      doorRL: 0.8,
      doorRR: 0.8,
      roof: 0.9,
      windshield: 0.8,
      rearWindow: 0.5,
      sideWindows: 0.6,
      wheelFL: 0.9,
      wheelFR: 0.9,
      wheelRL: 0.8,
      wheelRR: 0.8,
      headlightL: 0.4,
      headlightR: 0.4,
      taillightL: 0.35,
      taillightR: 0.35,
      mirrorL: 0.25,
      mirrorR: 0.25,
    };
    let sum = 0;
    let totalW = 0;
    for (const id of ALL_DAMAGE_COMPONENTS) {
      const w = weights[id] ?? 0.5;
      sum += this.getComponentPct(id) * w;
      totalW += w;
    }
    return Math.max(0, Math.min(100, totalW > 0 ? sum / totalW : 0));
  }

  public static resolveTier(pct: number): DamageTier {
    if (pct <= 1) return 'pristine';
    if (pct <= DEFAULT_DAMAGE_THRESHOLDS.minor) return 'minor';
    if (pct <= DEFAULT_DAMAGE_THRESHOLDS.moderate) return 'moderate';
    if (pct <= DEFAULT_DAMAGE_THRESHOLDS.severe) return 'severe';
    if (pct <= DEFAULT_DAMAGE_THRESHOLDS.heavy) return 'heavy';
    return 'critical';
  }

  /**
   * Applies localized impact damage proportional to relative speed (m/s) and mass ratio.
   * Returns newly detached parts, newly broken glass/lights, and tier transitions.
   */
  public applyImpact(
    side: ImpactSide,
    impactSpeedMs: number,
    massRatio = 1.0,
    directDamageBonus = 0
  ): ComponentDamageResult {
    const prevTier = this.tier;
    const clampedRatio = Math.max(0.35, Math.min(2.6, massRatio));
    const kinetic = Math.max(0, impactSpeedMs - 1.5);
    const baseDamage = (kinetic * 3.1 + directDamageBonus) * clampedRatio;

    const newlyDetached: DamageComponentId[] = [];
    const brokenLights: DamageComponentId[] = [];
    const brokenGlass: DamageComponentId[] = [];

    if (baseDamage > 0.2) {
      const affected = SIDE_COMPONENTS[side] ?? SIDE_COMPONENTS.general;
      for (const entry of affected) {
        const before = this.health[entry.id];
        const dmg = baseDamage * entry.weight;
        const after = Math.max(0, before - dmg);
        this.health[entry.id] = after;

        if (before > 0 && after <= 0) {
          if (LIGHT_COMPONENTS.includes(entry.id)) brokenLights.push(entry.id);
          if (GLASS_COMPONENTS.includes(entry.id)) brokenGlass.push(entry.id);
        }

        // Detach independently modeled components once heavily broken (>= 78% damage)
        const detachThreshold = this.maxHealth[entry.id] * (entry.id.startsWith('mirror') ? 0.45 : 0.2);
        if (this.detachableSet.has(entry.id) && !this.detached.has(entry.id) && after <= detachThreshold) {
          this.detached.add(entry.id);
          newlyDetached.push(entry.id);
        }
      }
    }

    this.totalDamagePct = Math.max(this.totalDamagePct, this.computeOverallDamagePct());
    // Ensure massive direct impacts always push vehicle toward critical threshold smoothly
    if (directDamageBonus >= 20) {
      this.totalDamagePct = Math.min(100, this.totalDamagePct + directDamageBonus * 0.45);
    }
    this.tier = VehicleDamageManager.resolveTier(this.totalDamagePct);

    return {
      totalDamagePct: this.totalDamagePct,
      tier: this.tier,
      newlyDetached,
      brokenLights,
      brokenGlass,
      becameHeavy: prevTier !== 'heavy' && prevTier !== 'critical' && (this.tier === 'heavy' || this.tier === 'critical'),
      becameCritical: prevTier !== 'critical' && this.tier === 'critical',
      impactDamageApplied: baseDamage,
    };
  }

  public getPerformanceMultipliers(): {
    speedMult: number;
    accelMult: number;
    steeringPull: number;
    headlightMult: number;
    isDrivable: boolean;
    emitSmoke: boolean;
    emitFire: boolean;
  } {
    const engRatio = this.health.engine / Math.max(1, this.maxHealth.engine);
    const leftWheelAvg = (this.health.wheelFL + this.health.wheelRL) / Math.max(1, this.maxHealth.wheelFL + this.maxHealth.wheelRL);
    const rightWheelAvg = (this.health.wheelFR + this.health.wheelRR) / Math.max(1, this.maxHealth.wheelFR + this.maxHealth.wheelRR);
    const wheelAvg = (leftWheelAvg + rightWheelAvg) * 0.5;
    const headAvg = (this.health.headlightL + this.health.headlightR) / Math.max(1, this.maxHealth.headlightL + this.maxHealth.headlightR);

    const isCritical = this.tier === 'critical' || this.exploded;
    return {
      speedMult: isCritical ? 0.0 : Math.max(0.42, 0.45 + engRatio * 0.35 + wheelAvg * 0.2),
      accelMult: isCritical ? 0.0 : Math.max(0.35, 0.35 + engRatio * 0.65),
      steeringPull: (rightWheelAvg - leftWheelAvg) * 0.16,
      headlightMult: headAvg < 0.2 ? 0 : headAvg < 0.6 ? 0.45 : 1.0,
      isDrivable: !isCritical,
      emitSmoke: this.tier === 'heavy' || this.tier === 'critical' || engRatio < 0.35,
      emitFire: this.tier === 'critical' && !this.exploded,
    };
  }

  public isComponentBroken(id: DamageComponentId): boolean {
    return this.health[id] <= 0.01;
  }

  public isComponentDetached(id: DamageComponentId): boolean {
    return this.detached.has(id);
  }
}
