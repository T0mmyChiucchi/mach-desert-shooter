import { type EnemyUnit } from '../../domain/entities/EnemyUnit.ts';
import type { HoverShip } from '../../domain/entities/HoverShip.ts';
import type { Particle } from '../../domain/entities/Particle.ts';
import type { Projectile } from '../../domain/entities/Projectile.ts';
import { clamp, copyVec3, lerp, wrapAngle } from '../../domain/math/Vec3.ts';
import type { TerrainHeightField } from '../../domain/world/TerrainHeightField.ts';
import type { EventBus } from '../events/EventBus.ts';
import type { FixedPool } from '../pools/FixedPool.ts';
import type { ParticleSystem } from './ParticleSystem.ts';

export type RaiderBehaviorStepFn = (
  enemy: EnemyUnit,
  ship: HoverShip,
  terrain: TerrainHeightField,
  originX: number,
  originZ: number,
  dt: number,
  enemyBolts: FixedPool<Projectile>,
  particles: FixedPool<Particle>,
  particleSystem: ParticleSystem,
  eventBus: EventBus,
  rng: () => number,
) => void;

export function stepAirInterceptor(
  enemy: EnemyUnit,
  ship: HoverShip,
  terrain: TerrainHeightField,
  originX: number,
  originZ: number,
  dt: number,
  enemyBolts: FixedPool<Projectile>,
  _particles: FixedPool<Particle>,
  _particleSystem: ParticleSystem,
  eventBus: EventBus,
  rng: () => number,
): void {
  const toShipX = ship.position.x - enemy.position.x;
  const toShipZ = ship.position.z - enemy.position.z;
  const distToShip = Math.hypot(toShipX, toShipZ);

  // Orbit wave cluster anchor until player closes into combat range (~780 m)
  const engaged = !enemy.isWaveTarget || distToShip <= 780;
  const centerX = engaged ? ship.position.x : enemy.patrolAnchorX;
  const centerZ = engaged ? ship.position.z : enemy.patrolAnchorZ;
  const orbitRadius = engaged ? 85 : enemy.patrolRadius;

  const toCenterX = centerX - enemy.position.x;
  const toCenterZ = centerZ - enemy.position.z;
  const distToCenter = Math.hypot(toCenterX, toCenterZ);

  let targetYawRate = Math.sin(enemy.age * 2.1 + enemy.phaseSeed) * 0.48;
  if (distToCenter > (engaged ? 145 : orbitRadius * 0.9)) {
    const invD = 1 / Math.max(1e-4, distToCenter);
    const flankSign = enemy.id % 2 === 0 ? 1 : -1;
    const perpX = -toCenterZ * invD * flankSign;
    const perpZ = toCenterX * invD * flankSign;
    const aimX = toCenterX + perpX * orbitRadius;
    const aimZ = toCenterZ + perpZ * orbitRadius;
    const desiredYaw = Math.atan2(-aimX, -aimZ);
    const yawDiff = wrapAngle(desiredYaw - enemy.yaw);
    targetYawRate += clamp(yawDiff * 1.4, -1.15, 1.15);
  }

  const clampedYawRate = clamp(targetYawRate, -1.25, 1.25);
  enemy.yaw = wrapAngle(enemy.yaw + clampedYawRate * dt);
  enemy.roll = lerp(
    enemy.roll,
    clamp(-clampedYawRate * 0.65, -0.75, 0.75),
    1 - Math.exp(-8 * dt),
  );

  const fwdX = -Math.sin(enemy.yaw);
  const fwdZ = -Math.cos(enemy.yaw);
  enemy.velocity.x = fwdX * enemy.baseSpeed;
  enemy.velocity.z = fwdZ * enemy.baseSpeed;

  enemy.position.x += enemy.velocity.x * dt;
  enemy.position.z += enemy.velocity.z * dt;

  const groundY = terrain.getHeight(enemy.position.x + originX, enemy.position.z + originZ);
  const desiredY =
    groundY + enemy.hoverAltitude + Math.cos(enemy.age * 1.8 + enemy.phaseSeed) * 3;
  const prevY = enemy.position.y;
  enemy.position.y = Math.max(
    groundY + 4.0,
    lerp(enemy.position.y, desiredY, 1 - Math.exp(-5 * dt)),
  );
  enemy.velocity.y = (enemy.position.y - prevY) / dt;
  enemy.pitch = clamp(enemy.velocity.y * 0.015, -0.35, 0.35);

  tryEnemyFire(enemy, ship, enemyBolts, eventBus, 250, 1.9 + rng() * 1.1);
}

export function stepGroundCrawler(
  enemy: EnemyUnit,
  ship: HoverShip,
  terrain: TerrainHeightField,
  originX: number,
  originZ: number,
  dt: number,
  enemyBolts: FixedPool<Projectile>,
  _particles: FixedPool<Particle>,
  _particleSystem: ParticleSystem,
  eventBus: EventBus,
  rng: () => number,
): void {
  const toShipX = ship.position.x - enemy.position.x;
  const toShipZ = ship.position.z - enemy.position.z;
  const distToShip = Math.hypot(toShipX, toShipZ);
  const engaged = !enemy.isWaveTarget || distToShip <= 640;

  let steerRate = Math.sin(enemy.age * 1.3 + enemy.phaseSeed) * 0.25;
  if (!engaged) {
    const toAnchorX = enemy.patrolAnchorX - enemy.position.x;
    const toAnchorZ = enemy.patrolAnchorZ - enemy.position.z;
    if (toAnchorX * toAnchorX + toAnchorZ * toAnchorZ > enemy.patrolRadius * enemy.patrolRadius) {
      const desiredYaw = Math.atan2(-toAnchorX, -toAnchorZ);
      steerRate += clamp(wrapAngle(desiredYaw - enemy.yaw) * 0.8, -0.6, 0.6);
    }
  } else if (distToShip > 340) {
    const desiredYaw = Math.atan2(-toShipX, -toShipZ);
    steerRate += clamp(wrapAngle(desiredYaw - enemy.yaw) * 0.8, -0.55, 0.55);
  } else if (distToShip < 95 && distToShip > 1) {
    const awayYaw = Math.atan2(toShipX, toShipZ);
    steerRate += clamp(wrapAngle(awayYaw - enemy.yaw) * 0.9, -0.6, 0.6);
  }

  enemy.yaw = wrapAngle(enemy.yaw + clamp(steerRate, -0.65, 0.65) * dt);
  enemy.roll = lerp(
    enemy.roll,
    clamp(-steerRate * 0.24, -0.22, 0.22),
    1 - Math.exp(-6 * dt),
  );

  const fwdX = -Math.sin(enemy.yaw);
  const fwdZ = -Math.cos(enemy.yaw);
  enemy.velocity.x = fwdX * enemy.baseSpeed;
  enemy.velocity.z = fwdZ * enemy.baseSpeed;

  enemy.position.x += enemy.velocity.x * dt;
  enemy.position.z += enemy.velocity.z * dt;

  const wx = enemy.position.x + originX;
  const wz = enemy.position.z + originZ;
  const groundUnder = terrain.getHeight(wx, wz);
  const groundAhead = terrain.getHeight(wx + fwdX * 10, wz + fwdZ * 10);

  const prevY = enemy.position.y;
  enemy.position.y = groundUnder + enemy.hoverAltitude;
  enemy.velocity.y = (enemy.position.y - prevY) / dt;
  enemy.pitch = clamp(Math.atan2(groundAhead - groundUnder, 10) * 0.8, -0.4, 0.4);

  tryEnemyFire(enemy, ship, enemyBolts, eventBus, 225, 2.2 + rng() * 1.2);
}

function tryEnemyFire(
  enemy: EnemyUnit,
  ship: HoverShip,
  enemyBolts: FixedPool<Projectile>,
  eventBus: EventBus,
  boltSpeed: number,
  nextCooldown: number,
): void {
  if (enemy.fireCooldown > 0) return;

  const dx = ship.position.x - enemy.position.x;
  const dy = ship.position.y - enemy.position.y;
  const dz = ship.position.z - enemy.position.z;
  const distSq = dx * dx + dy * dy + dz * dz;

  if (distSq < 70 * 70 || distSq > 390 * 390) {
    return;
  }

  const dist = Math.sqrt(distSq);
  const shipFwdX = -Math.sin(ship.yaw);
  const shipFwdZ = -Math.cos(ship.yaw);
  const aheadDot = -dx * shipFwdX + -dz * shipFwdZ;
  if (aheadDot < -0.1 * dist) {
    return;
  }

  const enemyFwdX = -Math.sin(enemy.yaw);
  const enemyFwdZ = -Math.cos(enemy.yaw);
  const enemyAimCos = (dx * enemyFwdX + dz * enemyFwdZ) / dist;
  if (enemyAimCos < 0.35) {
    return;
  }

  const bolt = enemyBolts.acquire();
  if (bolt === null) return;

  enemy.fireCooldown = nextCooldown;

  const lead = clamp(dist / boltSpeed, 0, 0.45) * 0.45;
  const aimX = ship.position.x + ship.velocity.x * lead - enemy.position.x;
  const aimY = ship.position.y + ship.velocity.y * lead * 0.3 - enemy.position.y;
  const aimZ = ship.position.z + ship.velocity.z * lead - enemy.position.z;
  const invLen = 1 / Math.max(1e-4, Math.sqrt(aimX * aimX + aimY * aimY + aimZ * aimZ));

  const dirX = aimX * invLen;
  const dirY = aimY * invLen;
  const dirZ = aimZ * invLen;

  bolt.position.x = enemy.position.x + dirX * 3;
  bolt.position.y = enemy.position.y + dirY * 3;
  bolt.position.z = enemy.position.z + dirZ * 3;
  copyVec3(bolt.prevPosition, bolt.position);

  bolt.velocity.x = dirX * boltSpeed;
  bolt.velocity.y = dirY * boltSpeed;
  bolt.velocity.z = dirZ * boltSpeed;
  bolt.yaw = Math.atan2(-dirX, -dirZ);
  bolt.pitch = Math.asin(clamp(dirY, -1, 1));
  bolt.radius = 1.85;
  bolt.damage = 14;
  bolt.ttl = 2.0;

  eventBus.emit({ type: 'WeaponFired', isPlayer: false });
}
