import type { EnemyUnit } from '../../domain/entities/EnemyUnit.ts';
import { EnemyBehavior } from '../../domain/entities/Faction.ts';
import type { HoverShip } from '../../domain/entities/HoverShip.ts';
import type { Particle } from '../../domain/entities/Particle.ts';
import type { Player } from '../../domain/entities/Player.ts';
import type { CombatCalloutKind } from '../../domain/events/DomainEvents.ts';
import type { EventBus } from '../events/EventBus.ts';
import type { FixedPool } from '../pools/FixedPool.ts';
import type { ParticleSystem } from './ParticleSystem.ts';

const CALLOUT_BY_BEHAVIOR: Record<EnemyBehavior, CombatCalloutKind> = {
  [EnemyBehavior.AirInterceptor]: 'FIGHTER DOWN',
  [EnemyBehavior.GroundCrawler]: 'CRAWLER DOWN',
  [EnemyBehavior.GiantWalker]: 'WALKER DOWN',
};

/**
 * Shared enemy destruction handler awarding score/kills, spawning explosion shards,
 * and emitting discrete EnemyDestroyed + CombatCallout events without allocations.
 */
export function applyEnemyDestroyed(
  enemy: EnemyUnit,
  ship: HoverShip,
  player: Player,
  particles: FixedPool<Particle>,
  particleSystem: ParticleSystem,
  eventBus: EventBus,
  shardCount: number,
  wasCritical: boolean,
  closeRange: boolean,
): void {
  enemy.active = false;
  player.score += enemy.scoreValue;
  player.kills += 1;

  particleSystem.spawnBurst(
    particles,
    enemy.position.x,
    enemy.position.y,
    enemy.position.z,
    shardCount,
    0xff7b29,
    enemy.behavior === EnemyBehavior.GiantWalker ? 92 : 65,
  );

  eventBus.emit({
    type: 'EnemyDestroyed',
    behavior: enemy.behavior,
    faction: enemy.faction,
    scoreAwarded: enemy.scoreValue,
    wasCritical,
    killerMach: ship.machNumber,
    closeRange,
    x: enemy.position.x,
    y: enemy.position.y,
    z: enemy.position.z,
  });

  eventBus.emit({
    type: 'CombatCallout',
    kind: CALLOUT_BY_BEHAVIOR[enemy.behavior],
  });

  if (wasCritical || (closeRange && enemy.behavior === EnemyBehavior.GiantWalker)) {
    eventBus.emit({ type: 'CombatCallout', kind: 'HARD KILL' });
  } else if (ship.machNumber >= 1.0) {
    eventBus.emit({ type: 'CombatCallout', kind: 'HIGH-SPEED INTERCEPT' });
  }
}
