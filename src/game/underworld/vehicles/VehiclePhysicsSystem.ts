import type { ImpactSide } from './VehicleDamageManager';

export interface CollidableVehicleState {
  x: number;
  z: number;
  heading: number;
  speed: number;
  massKg: number;
  width: number;
  length: number;
}

export interface VehicleCollisionOutcome {
  collided: boolean;
  overlap: number;
  normalX: number;
  normalZ: number;
  relativeSpeedMs: number;
  impulseA: number;
  impulseB: number;
  newSpeedA: number;
  newSpeedB: number;
  yawKickA: number;
  yawKickB: number;
  sideOnA: ImpactSide;
  sideOnB: ImpactSide;
  massRatioForA: number;
  massRatioForB: number;
}

/**
 * Determine which face of a vehicle (front/rear/left/right) received an impact vector
 * in world space pointing toward the vehicle's center.
 */
export function resolveImpactSide(heading: number, incomingDirX: number, incomingDirZ: number): ImpactSide {
  // Game vehicle forward is (-sin(heading), -cos(heading)), right is (cos(heading), -sin(heading))
  const fwdX = -Math.sin(heading);
  const fwdZ = -Math.cos(heading);
  const rightX = Math.cos(heading);
  const rightZ = -Math.sin(heading);

  const dotFwd = incomingDirX * fwdX + incomingDirZ * fwdZ;
  const dotRight = incomingDirX * rightX + incomingDirZ * rightZ;

  if (Math.abs(dotFwd) >= Math.abs(dotRight)) {
    return dotFwd < 0 ? 'front' : 'rear';
  }
  return dotRight < 0 ? 'right' : 'left';
}

/**
 * Stable, mass-weighted vehicle-to-vehicle collision solver (never launches vehicles skyward).
 */
export function solveVehicleCollision(
  a: CollidableVehicleState,
  b: CollidableVehicleState
): VehicleCollisionOutcome | null {
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  const dist = Math.hypot(dx, dz);

  // Bounding radius blend keeps wide cars/buses accurate without expensive OBB edge spikes
  const radA = Math.min(a.length * 0.44, (a.width + a.length) * 0.25);
  const radB = Math.min(b.length * 0.44, (b.width + b.length) * 0.25);
  const minDist = radA + radB;

  if (dist >= minDist || dist < 0.001) return null;

  const nx = dx / dist;
  const nz = dz / dist;
  const overlap = minDist - dist;

  // Velocity vectors (forward = -sin(h), -cos(h))
  const vAx = -Math.sin(a.heading) * a.speed;
  const vAz = -Math.cos(a.heading) * a.speed;
  const vBx = -Math.sin(b.heading) * b.speed;
  const vBz = -Math.cos(b.heading) * b.speed;

  const rvx = vBx - vAx;
  const rvz = vBz - vAz;
  const velAlongNormal = rvx * nx + rvz * nz;
  const relativeSpeedMs = Math.hypot(rvx, rvz);

  const invMassA = 1 / Math.max(100, a.massKg);
  const invMassB = 1 / Math.max(100, b.massKg);
  const restitution = 0.28;

  const j = velAlongNormal < 0
    ? -(1 + restitution) * velAlongNormal / (invMassA + invMassB)
    : 0;

  const clampedRel = Math.min(42, relativeSpeedMs);
  const massRatioForA = Math.max(0.35, Math.min(2.4, b.massKg / Math.max(100, a.massKg)));
  const massRatioForB = Math.max(0.35, Math.min(2.4, a.massKg / Math.max(100, b.massKg)));

  const fwdAx = -Math.sin(a.heading);
  const fwdAz = -Math.cos(a.heading);
  const fwdBx = -Math.sin(b.heading);
  const fwdBz = -Math.cos(b.heading);

  const dVxA = -j * nx * invMassA;
  const dVzA = -j * nz * invMassA;
  const dVxB = j * nx * invMassB;
  const dVzB = j * nz * invMassB;

  const newSpeedA = Math.max(-18, Math.min(42, a.speed + (dVxA * fwdAx + dVzA * fwdAz)));
  const newSpeedB = Math.max(-18, Math.min(42, b.speed + (dVxB * fwdBx + dVzB * fwdBz)));

  // Controlled yaw rotation kick on glancing impacts (clamped to prevent wild spinning)
  const crossA = fwdAx * (-nz) - fwdAz * (-nx);
  const crossB = fwdBx * nz - fwdBz * nx;
  const yawKickA = Math.max(-0.22, Math.min(0.22, crossA * (clampedRel * 0.008) * Math.min(1.5, massRatioForA)));
  const yawKickB = Math.max(-0.22, Math.min(0.22, crossB * (clampedRel * 0.008) * Math.min(1.5, massRatioForB)));

  return {
    collided: true,
    overlap,
    normalX: nx,
    normalZ: nz,
    relativeSpeedMs: clampedRel,
    impulseA: Math.hypot(dVxA, dVzA),
    impulseB: Math.hypot(dVxB, dVzB),
    newSpeedA,
    newSpeedB,
    yawKickA,
    yawKickB,
    sideOnA: resolveImpactSide(a.heading, -nx, -nz),
    sideOnB: resolveImpactSide(b.heading, nx, nz),
    massRatioForA,
    massRatioForB,
  };
}
