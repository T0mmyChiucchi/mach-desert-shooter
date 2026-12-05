import { WALKER_CONFIG, type EnemyUnit } from '../../domain/entities/EnemyUnit.ts';
import { EnemyBehavior } from '../../domain/entities/Faction.ts';
import type { Projectile } from '../../domain/entities/Projectile.ts';
import { copyVec3, type Vec3 } from '../../domain/math/Vec3.ts';
import { segmentSphereIntersect } from '../../domain/physics/CollisionMath.ts';

export interface SweptProjectile {
  readonly prevPosition: Vec3;
  readonly position: Vec3;
  readonly radius: number;
}

export function advanceBolt(bolt: Projectile, dt: number): boolean {
  if (!bolt.active) return false;
  copyVec3(bolt.prevPosition, bolt.position);
  bolt.position.x += bolt.velocity.x * dt;
  bolt.position.y += bolt.velocity.y * dt;
  bolt.position.z += bolt.velocity.z * dt;
  bolt.ttl -= dt;
  if (bolt.ttl <= 0) {
    bolt.active = false;
    return false;
  }
  return true;
}

/**
 * Tests swept projectile segment against enemy hit volumes.
 * Returns 0 = miss, 1 = normal hit, 2 = critical Giant Walker belly-core hit.
 */
export function testBoltEnemyHit(bolt: SweptProjectile, enemy: EnemyUnit): 0 | 1 | 2 {
  if (enemy.behavior === EnemyBehavior.GiantWalker) {
    if (
      segmentSphereIntersect(
        bolt.prevPosition.x,
        bolt.prevPosition.y,
        bolt.prevPosition.z,
        bolt.position.x,
        bolt.position.y,
        bolt.position.z,
        enemy.position.x,
        enemy.position.y + WALKER_CONFIG.bellyCoreOffsetY,
        enemy.position.z,
        WALKER_CONFIG.bellyCoreRadius + bolt.radius,
      )
    ) {
      return 2;
    }
    return segmentSphereIntersect(
      bolt.prevPosition.x,
      bolt.prevPosition.y,
      bolt.prevPosition.z,
      bolt.position.x,
      bolt.position.y,
      bolt.position.z,
      enemy.position.x,
      enemy.position.y + 1.2,
      enemy.position.z,
      WALKER_CONFIG.chassisHitRadius + bolt.radius,
    )
      ? 1
      : 0;
  }

  return segmentSphereIntersect(
    bolt.prevPosition.x,
    bolt.prevPosition.y,
    bolt.prevPosition.z,
    bolt.position.x,
    bolt.position.y,
    bolt.position.z,
    enemy.position.x,
    enemy.position.y,
    enemy.position.z,
    enemy.hitRadius + bolt.radius,
  )
    ? 1
    : 0;
}
