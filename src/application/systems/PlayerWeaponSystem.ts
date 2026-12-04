import { WALKER_CONFIG, type EnemyUnit } from '../../domain/entities/EnemyUnit.ts';
import { EnemyBehavior } from '../../domain/entities/Faction.ts';
import { HOVER_SHIP_CONFIG, type HoverShip } from '../../domain/entities/HoverShip.ts';
import type { Projectile } from '../../domain/entities/Projectile.ts';
import { clamp, copyVec3, createVec3 } from '../../domain/math/Vec3.ts';
import { computeAimAssistDirection } from '../../domain/physics/CollisionMath.ts';
import type { EventBus } from '../events/EventBus.ts';
import type { FixedPool } from '../pools/FixedPool.ts';

const PLAYER_BOLT_MUZZLE_SPEED = 580;
const AIM_ASSIST_COS = 0.962;
const AIM_ASSIST_MAX_STEER_RAD = 0.11;

/**
 * Handles player twin-laser firing along the ship's true 3D forward aim vector
 * with full ship velocity inheritance and light magnetic reticle aim-assist
 * (targeting Giant Walker belly weak-spot cores when locked on a Walker).
 */
export class PlayerWeaponSystem {
  private readonly scratchDir = createVec3(0, 0, -1);

  public tryFireTwinLasers(
    ship: HoverShip,
    enemies: FixedPool<EnemyUnit>,
    playerBolts: FixedPool<Projectile>,
    eventBus: EventBus,
  ): void {
    if (ship.fireCooldown > 0) return;
    ship.fireCooldown = HOVER_SHIP_CONFIG.fireInterval;

    const cosYaw = Math.cos(ship.yaw);
    const sinYaw = Math.sin(ship.yaw);
    const cosPitch = Math.cos(ship.pitch);
    const sinPitch = Math.sin(ship.pitch);
    const cosRoll = Math.cos(ship.roll);
    const sinRoll = Math.sin(ship.roll);

    const fwdX = -sinYaw * cosPitch;
    const fwdY = sinPitch;
    const fwdZ = -cosYaw * cosPitch;

    const rightX = cosYaw * cosRoll + sinYaw * sinPitch * sinRoll;
    const rightY = cosPitch * sinRoll;
    const rightZ = -sinYaw * cosRoll + cosYaw * sinPitch * sinRoll;

    const upX = -cosYaw * sinRoll + sinYaw * sinPitch * cosRoll;
    const upY = cosPitch * cosRoll;
    const upZ = sinYaw * sinRoll + cosYaw * sinPitch * cosRoll;

    const target = findAimAssistTarget(ship, fwdX, fwdY, fwdZ, enemies);

    this.scratchDir.x = fwdX;
    this.scratchDir.y = fwdY;
    this.scratchDir.z = fwdZ;

    if (target !== null) {
      const aimOffsetY =
        target.behavior === EnemyBehavior.GiantWalker ? WALKER_CONFIG.bellyCoreOffsetY : 0;
      computeAimAssistDirection(
        ship.position.x + fwdX * 2,
        ship.position.y + fwdY * 2,
        ship.position.z + fwdZ * 2,
        fwdX,
        fwdY,
        fwdZ,
        target.position.x,
        target.position.y + aimOffsetY,
        target.position.z,
        target.velocity.x - ship.velocity.x,
        target.velocity.y - ship.velocity.y,
        target.velocity.z - ship.velocity.z,
        PLAYER_BOLT_MUZZLE_SPEED,
        AIM_ASSIST_COS,
        AIM_ASSIST_MAX_STEER_RAD,
        this.scratchDir,
      );
    }

    const dirX = this.scratchDir.x;
    const dirY = this.scratchDir.y;
    const dirZ = this.scratchDir.z;

    const boltVx = ship.velocity.x + dirX * PLAYER_BOLT_MUZZLE_SPEED;
    const boltVy = ship.velocity.y + dirY * PLAYER_BOLT_MUZZLE_SPEED;
    const boltVz = ship.velocity.z + dirZ * PLAYER_BOLT_MUZZLE_SPEED;
    const boltSpeed = Math.hypot(boltVx, boltVy, boltVz);
    const boltYaw = Math.atan2(-boltVx, -boltVz);
    const boltPitch =
      boltSpeed > 1e-4 ? Math.asin(clamp(boltVy / boltSpeed, -1, 1)) : 0;

    for (let side = -1; side <= 1; side += 2) {
      const bolt = playerBolts.acquire();
      if (bolt === null) break;

      const lateral = side * 1.95;
      bolt.position.x = ship.position.x + rightX * lateral - upX * 0.15 + fwdX * 2.2;
      bolt.position.y = ship.position.y + rightY * lateral - upY * 0.15 + fwdY * 2.2;
      bolt.position.z = ship.position.z + rightZ * lateral - upZ * 0.15 + fwdZ * 2.2;
      copyVec3(bolt.prevPosition, bolt.position);

      bolt.velocity.x = boltVx;
      bolt.velocity.y = boltVy;
      bolt.velocity.z = boltVz;
      bolt.yaw = boltYaw;
      bolt.pitch = boltPitch;
      bolt.radius = 2.45;
      bolt.damage = 25;
      bolt.ttl = 1.15;
    }

    eventBus.emit({ type: 'WeaponFired', isPlayer: true });
  }
}

function findAimAssistTarget(
  ship: HoverShip,
  fwdX: number,
  fwdY: number,
  fwdZ: number,
  enemies: FixedPool<EnemyUnit>,
): EnemyUnit | null {
  let best: EnemyUnit | null = null;
  let bestScore = -1;

  for (let i = 0; i < enemies.items.length; i++) {
    const enemy = enemies.items[i];
    if (!enemy.active) continue;

    const targetY =
      enemy.position.y +
      (enemy.behavior === EnemyBehavior.GiantWalker ? WALKER_CONFIG.bellyCoreOffsetY : 0);
    const dx = enemy.position.x - ship.position.x;
    const dy = targetY - ship.position.y;
    const dz = enemy.position.z - ship.position.z;
    const distSq = dx * dx + dy * dy + dz * dz;
    const maxDistSq = enemy.behavior === EnemyBehavior.GiantWalker ? 550 * 550 : 470 * 470;

    if (distSq < 100 || distSq > maxDistSq) continue;

    const dist = Math.sqrt(distSq);
    const dot = (dx * fwdX + dy * fwdY + dz * fwdZ) / dist;
    if (dot < AIM_ASSIST_COS) continue;

    const lockScore = dot - dist * 0.00004;
    if (lockScore > bestScore) {
      bestScore = lockScore;
      best = enemy;
    }
  }

  return best;
}
