import { clamp, type MutableVec3 } from '../math/Vec3.ts';

/**
 * Allocation-free swept line-segment to sphere intersection test.
 */
export function segmentSphereIntersect(
  ax: number,
  ay: number,
  az: number,
  bx: number,
  by: number,
  bz: number,
  cx: number,
  cy: number,
  cz: number,
  radius: number,
): boolean {
  const abx = bx - ax;
  const aby = by - ay;
  const abz = bz - az;
  const acx = cx - ax;
  const acy = cy - ay;
  const acz = cz - az;

  const abLenSq = abx * abx + aby * aby + abz * abz;
  const radiusSq = radius * radius;

  if (abLenSq <= 1e-8) {
    return acx * acx + acy * acy + acz * acz <= radiusSq;
  }

  const t = clamp((acx * abx + acy * aby + acz * abz) / abLenSq, 0, 1);
  const px = ax + abx * t;
  const py = ay + aby * t;
  const pz = az + abz * t;

  const dx = cx - px;
  const dy = cy - py;
  const dz = cz - pz;
  return dx * dx + dy * dy + dz * dz <= radiusSq;
}

/**
 * Computes a lightly magnetized firing direction toward a target inside the forward reticle cone.
 * Writes unit direction into `outDir` and returns true if target qualifies.
 */
export function computeAimAssistDirection(
  muzzleX: number,
  muzzleY: number,
  muzzleZ: number,
  fwdX: number,
  fwdY: number,
  fwdZ: number,
  targetX: number,
  targetY: number,
  targetZ: number,
  targetVx: number,
  targetVy: number,
  targetVz: number,
  projectileSpeed: number,
  maxAssistCos: number,
  maxSteerAngleRad: number,
  outDir: MutableVec3,
): boolean {
  const rawDx = targetX - muzzleX;
  const rawDy = targetY - muzzleY;
  const rawDz = targetZ - muzzleZ;
  const distSq = rawDx * rawDx + rawDy * rawDy + rawDz * rawDz;
  if (distSq <= 1) {
    return false;
  }

  const dist = Math.sqrt(distSq);
  const leadTime = clamp(dist / projectileSpeed, 0, 0.75);
  const aimX = targetX + targetVx * leadTime - muzzleX;
  const aimY = targetY + targetVy * leadTime - muzzleY;
  const aimZ = targetZ + targetVz * leadTime - muzzleZ;

  const aimLen = Math.sqrt(aimX * aimX + aimY * aimY + aimZ * aimZ);
  if (aimLen <= 1e-5) {
    return false;
  }

  const tx = aimX / aimLen;
  const ty = aimY / aimLen;
  const tz = aimZ / aimLen;

  const dot = clamp(fwdX * tx + fwdY * ty + fwdZ * tz, -1, 1);
  if (dot < maxAssistCos) {
    return false;
  }

  const angle = Math.acos(dot);
  if (angle <= maxSteerAngleRad || angle <= 1e-5) {
    outDir.x = tx;
    outDir.y = ty;
    outDir.z = tz;
    return true;
  }

  const blend = maxSteerAngleRad / angle;
  const bx = fwdX + (tx - fwdX) * blend;
  const by = fwdY + (ty - fwdY) * blend;
  const bz = fwdZ + (tz - fwdZ) * blend;
  const invLen = 1 / Math.sqrt(bx * bx + by * by + bz * bz);

  outDir.x = bx * invLen;
  outDir.y = by * invLen;
  outDir.z = bz * invLen;
  return true;
}
