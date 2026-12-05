import type { HoverShip } from '../../domain/entities/HoverShip.ts';
import { HOVER_SHIP_CONFIG } from '../../domain/entities/HoverShip.ts';
import type { Particle } from '../../domain/entities/Particle.ts';
import type { EventBus } from '../events/EventBus.ts';
import type { FixedPool } from '../pools/FixedPool.ts';
import type { ParticleSystem } from './ParticleSystem.ts';

/**
 * Applies shield damage, invulnerability window, shield burst particles, and emits PlayerDamaged.
 */
export function applyPlayerDamage(
  ship: HoverShip,
  amount: number,
  invulnDuration: number,
  particles: FixedPool<Particle>,
  particleSystem: ParticleSystem,
  eventBus: EventBus,
): void {
  if (ship.invulnTimer > 0 || ship.shield <= 0) return;

  ship.shield = Math.max(0, ship.shield - amount);
  ship.invulnTimer = invulnDuration;
  ship.shieldRegenTimer = HOVER_SHIP_CONFIG.shieldRegenDelay;

  particleSystem.spawnBurst(
    particles,
    ship.position.x,
    ship.position.y,
    ship.position.z,
    5,
    0x58e2ff,
    36,
  );

  eventBus.emit({
    type: 'PlayerDamaged',
    amount,
    shieldRemaining: ship.shield,
  });
}
