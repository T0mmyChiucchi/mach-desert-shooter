import { WALKER_CONFIG, type EnemyUnit } from '../../domain/entities/EnemyUnit.ts';
import { EnemyBehavior } from '../../domain/entities/Faction.ts';
import type { HoverShip } from '../../domain/entities/HoverShip.ts';
import type { Particle } from '../../domain/entities/Particle.ts';
import type { Projectile } from '../../domain/entities/Projectile.ts';
import { clamp, copyVec3, lerp, smoothstep, wrapAngle } from '../../domain/math/Vec3.ts';
import type { TerrainHeightField } from '../../domain/world/TerrainHeightField.ts';
import type { EventBus } from '../events/EventBus.ts';
import type { FixedPool } from '../pools/FixedPool.ts';
import type { ParticleSystem } from './ParticleSystem.ts';
import { applyPlayerDamage } from './PlayerDamage.ts';

export interface WalkerThreatTelemetry {
  active: boolean;
  countdownSec: number;
  distanceMeters: number;
}

/**
 * Advances a towering 4-legged Giant Desert Walker: procedural marching gait,
 * heavy plasma volleys, and telegraphed ~4.8s STOMP shockwave attacks.
 */
export function stepGiantWalker(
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
): void {
  enemy.coreHitFlash = Math.max(0, enemy.coreHitFlash - dt * 4.5);

  const toShipX = ship.position.x - enemy.position.x;
  const toShipZ = ship.position.z - enemy.position.z;
  const distToShip = Math.hypot(toShipX, toShipZ);

  const inEngageRange = distToShip <= 950;
  const goalX = inEngageRange ? ship.position.x : enemy.patrolAnchorX;
  const goalZ = inEngageRange ? ship.position.z : enemy.patrolAnchorZ;
  const dx = goalX - enemy.position.x;
  const dz = goalZ - enemy.position.z;
  const distToGoal = Math.hypot(dx, dz);

  let speedScale = 1;
  if (enemy.stompWindup > 0) {
    speedScale = 0.08;
    enemy.stompWindup -= dt;

    if (enemy.stompWindup <= 0) {
      enemy.stompWindup = 0;
      enemy.stompCooldown = 9.0 + rng() * 3.5;

      const stompGroundY = terrain.getHeight(
        enemy.position.x + originX,
        enemy.position.z + originZ,
      );
      eventBus.emit({
        type: 'WalkerStompTriggered',
        x: enemy.position.x,
        y: stompGroundY,
        z: enemy.position.z,
        radius: WALKER_CONFIG.stompBlastRadius,
        distanceToPlayer: distToShip,
      });

      if (distToShip < WALKER_CONFIG.stompBlastRadius && distToShip > 1e-3) {
        const pushX = toShipX / distToShip;
        const pushZ = toShipZ / distToShip;
        ship.velocity.x += pushX * 135;
        ship.velocity.z += pushZ * 135;
        ship.velocity.y += 24;
        applyPlayerDamage(
          ship,
          WALKER_CONFIG.stompDamage,
          0.65,
          particles,
          particleSystem,
          eventBus,
        );
      }
    }
  } else {
    enemy.stompCooldown = Math.max(0, enemy.stompCooldown - dt);
    if (enemy.stompCooldown <= 0 && distToShip <= WALKER_CONFIG.stompEngageRange) {
      enemy.stompMaxWindup = WALKER_CONFIG.stompWindupDuration;
      enemy.stompWindup = WALKER_CONFIG.stompWindupDuration;
    }
  }

  if (distToGoal > 120) {
    const desiredYaw = Math.atan2(-dx, -dz);
    const yawDiff = wrapAngle(desiredYaw - enemy.yaw);
    enemy.yaw = wrapAngle(enemy.yaw + clamp(yawDiff * 0.45, -0.35, 0.35) * dt);
  }

  const fwdX = -Math.sin(enemy.yaw);
  const fwdZ = -Math.cos(enemy.yaw);
  const moveSpeed = (distToShip > 140 ? enemy.baseSpeed : enemy.baseSpeed * 0.25) * speedScale;
  enemy.velocity.x = fwdX * moveSpeed;
  enemy.velocity.z = fwdZ * moveSpeed;
  enemy.position.x += enemy.velocity.x * dt;
  enemy.position.z += enemy.velocity.z * dt;
  enemy.walkPhase += (moveSpeed / 5.2) * dt;

  const wx = enemy.position.x + originX;
  const wz = enemy.position.z + originZ;
  const groundUnder = terrain.getHeight(wx, wz);
  const groundAhead = terrain.getHeight(wx + fwdX * 16, wz + fwdZ * 16);

  let stompLift = 0;
  if (enemy.stompWindup > 0) {
    const p = clamp(1 - enemy.stompWindup / enemy.stompMaxWindup, 0, 1);
    stompLift = p < 0.88 ? smoothstep(0, 0.88, p) * 4.8 : lerp(4.8, -1.8, (p - 0.88) / 0.12);
  }

  const strideBob = Math.abs(Math.sin(enemy.walkPhase)) * 0.72 * speedScale;
  const targetY = groundUnder + enemy.hoverAltitude + strideBob + stompLift;
  const prevY = enemy.position.y;
  enemy.position.y = lerp(enemy.position.y, targetY, 1 - Math.exp(-6.5 * dt));
  enemy.velocity.y = (enemy.position.y - prevY) / Math.max(dt, 1e-4);
  enemy.pitch = clamp(Math.atan2(groundAhead - groundUnder, 16) * 0.45, -0.22, 0.22);
  enemy.roll = Math.sin(enemy.walkPhase) * 0.03 * speedScale;

  if (enemy.stompWindup <= 0) {
    tryWalkerFire(enemy, ship, enemyBolts, eventBus, distToShip, rng);
  }
}

/**
 * Finds the most urgent active Walker STOMP warning for HUD threat telemetry.
 */
export function findActiveWalkerThreat(
  enemies: FixedPool<EnemyUnit>,
  ship: HoverShip,
  outThreat: WalkerThreatTelemetry,
): void {
  outThreat.active = false;
  outThreat.countdownSec = 0;
  outThreat.distanceMeters = 0;

  let bestCountdown = Number.POSITIVE_INFINITY;
  for (let i = 0; i < enemies.items.length; i++) {
    const e = enemies.items[i];
    if (!e.active || e.behavior !== EnemyBehavior.GiantWalker || e.stompWindup <= 0) {
      continue;
    }
    if (e.stompWindup < bestCountdown) {
      bestCountdown = e.stompWindup;
      outThreat.active = true;
      outThreat.countdownSec = e.stompWindup;
      outThreat.distanceMeters = Math.hypot(
        e.position.x - ship.position.x,
        e.position.z - ship.position.z,
      );
    }
  }
}

function tryWalkerFire(
  enemy: EnemyUnit,
  ship: HoverShip,
  enemyBolts: FixedPool<Projectile>,
  eventBus: EventBus,
  distToShip: number,
  rng: () => number,
): void {
  if (enemy.fireCooldown > 0 || distToShip < 75 || distToShip > 520) return;

  const bolt = enemyBolts.acquire();
  if (bolt === null) return;

  enemy.fireCooldown = 1.65 + rng() * 0.9;
  const boltSpeed = 245;
  const lead = clamp(distToShip / boltSpeed, 0, 0.4) * 0.42;
  const muzzleX = enemy.position.x;
  const muzzleY = enemy.position.y + 1.2;
  const muzzleZ = enemy.position.z;

  const aimX = ship.position.x + ship.velocity.x * lead - muzzleX;
  const aimY = ship.position.y + ship.velocity.y * lead * 0.25 - muzzleY;
  const aimZ = ship.position.z + ship.velocity.z * lead - muzzleZ;
  const invLen = 1 / Math.max(1e-4, Math.hypot(aimX, aimY, aimZ));

  const dirX = aimX * invLen;
  const dirY = aimY * invLen;
  const dirZ = aimZ * invLen;

  bolt.position.x = muzzleX + dirX * 11;
  bolt.position.y = muzzleY + dirY * 11;
  bolt.position.z = muzzleZ + dirZ * 11;
  copyVec3(bolt.prevPosition, bolt.position);

  bolt.velocity.x = dirX * boltSpeed;
  bolt.velocity.y = dirY * boltSpeed;
  bolt.velocity.z = dirZ * boltSpeed;
  bolt.yaw = Math.atan2(-dirX, -dirZ);
  bolt.pitch = Math.asin(clamp(dirY, -1, 1));
  bolt.radius = 2.2;
  bolt.damage = 16;
  bolt.ttl = 2.2;

  eventBus.emit({ type: 'WeaponFired', isPlayer: false });
}
