import type { EnemyUnit } from '../../domain/entities/EnemyUnit.ts';
import type { HoverShip } from '../../domain/entities/HoverShip.ts';
import type { Particle } from '../../domain/entities/Particle.ts';
import type { Projectile } from '../../domain/entities/Projectile.ts';
import type { HomingMissile } from '../../domain/entities/WeaponLoadout.ts';
import type { EventBus } from '../events/EventBus.ts';
import type { FixedPool } from '../pools/FixedPool.ts';

export const FLOATING_ORIGIN_THRESHOLD = 1000;

/**
 * Maintains double-precision world origin offsets and shifts local simulation coordinates
 * cleanly whenever the ship exceeds 1,000 meters from (0, 0, 0) on X or Z.
 */
export class FloatingOrigin {
  public originX = 0;
  public originZ = 0;
  private readonly eventBus: EventBus;

  constructor(eventBus: EventBus) {
    this.eventBus = eventBus;
  }

  public reset(): void {
    const dx = -this.originX;
    const dz = -this.originZ;
    this.originX = 0;
    this.originZ = 0;
    if (dx !== 0 || dz !== 0) {
      this.eventBus.emit({
        type: 'FloatingOriginShifted',
        dx,
        dz,
        originX: 0,
        originZ: 0,
      });
    }
  }

  public maybeShift(
    ship: HoverShip,
    enemies: FixedPool<EnemyUnit>,
    playerBolts: FixedPool<Projectile>,
    enemyBolts: FixedPool<Projectile>,
    playerMissiles: FixedPool<HomingMissile>,
    particles: FixedPool<Particle>,
  ): boolean {
    const absX = Math.abs(ship.position.x);
    const absZ = Math.abs(ship.position.z);

    if (absX <= FLOATING_ORIGIN_THRESHOLD && absZ <= FLOATING_ORIGIN_THRESHOLD) {
      return false;
    }

    const dx = absX > FLOATING_ORIGIN_THRESHOLD ? ship.position.x : 0;
    const dz = absZ > FLOATING_ORIGIN_THRESHOLD ? ship.position.z : 0;

    this.originX += dx;
    this.originZ += dz;

    ship.position.x -= dx;
    ship.position.z -= dz;
    ship.prevPosition.x -= dx;
    ship.prevPosition.z -= dz;

    shiftPool(enemies.items, dx, dz, true);
    shiftPool(playerBolts.items, dx, dz, true);
    shiftPool(enemyBolts.items, dx, dz, true);
    shiftPool(playerMissiles.items, dx, dz, true);
    shiftPool(particles.items, dx, dz, false);

    this.eventBus.emit({
      type: 'FloatingOriginShifted',
      dx,
      dz,
      originX: this.originX,
      originZ: this.originZ,
    });

    return true;
  }
}

interface ShiftableEntity {
  active: boolean;
  position: { x: number; z: number };
  prevPosition?: { x: number; z: number };
  patrolAnchorX?: number;
  patrolAnchorZ?: number;
}

function shiftPool(
  items: readonly ShiftableEntity[],
  dx: number,
  dz: number,
  hasPrev: boolean,
): void {
  for (let i = 0; i < items.length; i++) {
    const item = items[i];
    if (!item.active) continue;
    item.position.x -= dx;
    item.position.z -= dz;
    if (hasPrev && item.prevPosition !== undefined) {
      item.prevPosition.x -= dx;
      item.prevPosition.z -= dz;
    }
    if (item.patrolAnchorX !== undefined && item.patrolAnchorZ !== undefined) {
      item.patrolAnchorX -= dx;
      item.patrolAnchorZ -= dz;
    }
  }
}
