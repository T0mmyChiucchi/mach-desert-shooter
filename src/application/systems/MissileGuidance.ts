import { WALKER_CONFIG, type EnemyUnit } from '../../domain/entities/EnemyUnit.ts';
import { EnemyBehavior } from '../../domain/entities/Faction.ts';
import type { HoverShip } from '../../domain/entities/HoverShip.ts';
import {
  WEAPON_LOADOUT_CONFIG,
  type HomingMissile,
} from '../../domain/entities/WeaponLoadout.ts';
import { clamp, lerp } from '../../domain/math/Vec3.ts';
import type { TerrainHeightField } from '../../domain/world/TerrainHeightField.ts';
import type { FixedPool } from '../pools/FixedPool.ts';
import { testBoltEnemyHit } from './BoltCollision.ts';

const MISSILE_MIN_TURN_RATE = 2.2;
const MISSILE_MAX_TURN_RATE = 4.0;
const MISSILE_ACCEL = 680;

export interface LockCandidate {
  enemy: EnemyUnit;
  distanceMeters: number;
}

export function findForwardLockTarget(
  ship: HoverShip,
  enemies: FixedPool<EnemyUnit>,
  out: { enemy: EnemyUnit | null; distanceMeters: number },
): void {
  const cosPitch = Math.cos(ship.pitch);
  const fwdX = -Math.sin(ship.yaw) * cosPitch;
  const fwdY = Math.sin(ship.pitch);
  const fwdZ = -Math.cos(ship.yaw) * cosPitch;

  let best: EnemyUnit | null = null;
  let bestScore = -1e9;
  let bestDist = 0;
  const maxRange = WEAPON_LOADOUT_CONFIG.missileLockRange;
  const maxRangeSq = maxRange * maxRange;

  for (let i = 0; i < enemies.items.length; i++) {
    const e = enemies.items[i];
    if (!e.active) continue;

    const aimY =
      e.position.y +
      (e.behavior === EnemyBehavior.GiantWalker ? WALKER_CONFIG.bellyCoreOffsetY : 0);
    const dx = e.position.x - ship.position.x;
    const dy = aimY - ship.position.y;
    const dz = e.position.z - ship.position.z;
    const distSq = dx * dx + dy * dy + dz * dz;
    if (distSq < 18 * 18 || distSq > maxRangeSq) continue;

    const dist = Math.sqrt(distSq);
    const dot = (dx * fwdX + dy * fwdY + dz * fwdZ) / dist;
    const isCurrent = ship.lockedEnemyId === e.id;
    const minCos = isCurrent
      ? WEAPON_LOADOUT_CONFIG.missileLockStickyConeCos
      : WEAPON_LOADOUT_CONFIG.missileLockConeCos;
    if (dot < minCos) continue;

    const walkerPriority = e.behavior === EnemyBehavior.GiantWalker ? 0.15 : 0;
    const stickyBonus = isCurrent ? 0.03 : 0;
    const score = dot - (dist / maxRange) * 0.08 + walkerPriority + stickyBonus;
    if (score > bestScore) {
      bestScore = score;
      best = e;
      bestDist = dist;
    }
  }

  out.enemy = best;
  out.distanceMeters = bestDist;
}

export function findLockedEnemyById(
  lockedId: number | null,
  enemies: FixedPool<EnemyUnit>,
): EnemyUnit | null {
  if (lockedId === null) return null;
  if (lockedId >= 0 && lockedId < enemies.items.length) {
    const candidate = enemies.items[lockedId];
    if (candidate.active && candidate.id === lockedId) {
      return candidate;
    }
  }
  return null;
}

export function steerMissileTowardTarget(
  m: HomingMissile,
  enemies: FixedPool<EnemyUnit>,
  terrain: TerrainHeightField,
  originX: number,
  originZ: number,
  dt: number,
): void {
  let curSpeed = Math.hypot(m.velocity.x, m.velocity.y, m.velocity.z);
  if (curSpeed < 1e-4) curSpeed = 1;
  let dirX = m.velocity.x / curSpeed;
  let dirY = m.velocity.y / curSpeed;
  let dirZ = m.velocity.z / curSpeed;

  const target = findLockedEnemyById(m.targetEnemyId, enemies);
  if (target !== null && target.generation === m.targetGeneration) {
    const rawDx = target.position.x - m.position.x;
    const rawDy = target.position.y + m.targetAimOffsetY - m.position.y;
    const rawDz = target.position.z - m.position.z;
    const dist = Math.hypot(rawDx, rawDy, rawDz);
    if (dist > 1e-3) {
      const leadTime = clamp(dist / curSpeed, 0, 0.35);
      const aimX = rawDx + target.velocity.x * leadTime;
      let aimY = rawDy + target.velocity.y * leadTime * 0.35;
      const aimZ = rawDz + target.velocity.z * leadTime;

      // Skim cleanly over rolling desert dunes while cruising to distant targets
      if (dist > 42) {
        const lookAhead = Math.min(36, dist * 0.45);
        const minPathY =
          terrain.getHeight(
            m.position.x + dirX * lookAhead + originX,
            m.position.z + dirZ * lookAhead + originZ,
          ) + 3.4;
        const neededSlopeY = ((minPathY - m.position.y) / lookAhead) * dist;
        if (neededSlopeY > aimY) {
          aimY = neededSlopeY;
        }
      }

      const aimLen = Math.hypot(aimX, aimY, aimZ);
      if (aimLen > 1e-4) {
        const desX = aimX / aimLen;
        const desY = aimY / aimLen;
        const desZ = aimZ / aimLen;
        const dot = clamp(dirX * desX + dirY * desY + dirZ * desZ, -1, 1);
        const angle = Math.acos(dot);
        const turnRate = lerp(
          MISSILE_MIN_TURN_RATE,
          MISSILE_MAX_TURN_RATE,
          clamp(m.age / 0.18, 0, 1),
        );
        const stepAngle = Math.min(angle, turnRate * dt);
        if (angle > 1e-4 && stepAngle > 1e-5) {
          const px = desX - dirX * dot;
          const py = desY - dirY * dot;
          const pz = desZ - dirZ * dot;
          const pLen = Math.hypot(px, py, pz);
          if (pLen > 1e-5) {
            const cosA = Math.cos(stepAngle);
            const sinA = Math.sin(stepAngle);
            const invP = 1 / pLen;
            dirX = dirX * cosA + px * invP * sinA;
            dirY = dirY * cosA + py * invP * sinA;
            dirZ = dirZ * cosA + pz * invP * sinA;
            const norm = 1 / Math.hypot(dirX, dirY, dirZ);
            dirX *= norm;
            dirY *= norm;
            dirZ *= norm;
          }
        }
      }
    }
  }

  const nextSpeed = Math.min(m.targetSpeed, curSpeed + MISSILE_ACCEL * dt);
  m.velocity.x = dirX * nextSpeed;
  m.velocity.y = dirY * nextSpeed;
  m.velocity.z = dirZ * nextSpeed;
  m.yaw = Math.atan2(-dirX, -dirZ);
  m.pitch = Math.asin(clamp(dirY, -1, 1));
}

export function testMissileEnemyHit(m: HomingMissile, enemy: EnemyUnit): 0 | 1 | 2 {
  const hitKind = testBoltEnemyHit(m, enemy);
  if (hitKind !== 1 || enemy.behavior !== EnemyBehavior.GiantWalker) {
    return hitKind;
  }

  // Let under-belly homing missiles pass between the Walker's legs to strike its belly core
  const coreY = enemy.position.y + WALKER_CONFIG.bellyCoreOffsetY;
  if (m.position.y < enemy.position.y - 0.4) {
    const toCoreDot =
      (enemy.position.x - m.position.x) * m.velocity.x +
      (coreY - m.position.y) * m.velocity.y +
      (enemy.position.z - m.position.z) * m.velocity.z;
    if (toCoreDot > 0) {
      return 0;
    }
  }
  return 1;
}
