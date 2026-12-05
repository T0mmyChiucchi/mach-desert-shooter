import { type EnemyUnit } from '../../domain/entities/EnemyUnit.ts';
import { EnemyBehavior } from '../../domain/entities/Faction.ts';
import type { HoverShip } from '../../domain/entities/HoverShip.ts';
import type { Particle } from '../../domain/entities/Particle.ts';
import type { Projectile } from '../../domain/entities/Projectile.ts';
import { copyVec3 } from '../../domain/math/Vec3.ts';
import type { TerrainHeightField } from '../../domain/world/TerrainHeightField.ts';
import type { EventBus } from '../events/EventBus.ts';
import type { FixedPool } from '../pools/FixedPool.ts';
import type { ParticleSystem } from './ParticleSystem.ts';
import {
  stepAirInterceptor,
  stepGroundCrawler,
  type RaiderBehaviorStepFn,
} from './RaiderAi.ts';
import { stepGiantWalker } from './WalkerAi.ts';

const AMBIENT_CULL_RADIUS_SQ = 3600 * 3600;

/**
 * Coordinates active Raider & Giant Walker AI updates across km-scale Wave encounters.
 * Active wave targets are never culled by distance and survive FloatingOrigin shifts.
 */
export class EnemySystem {
  private rngState = 918273645;
  private readonly behaviorTable: Record<EnemyBehavior, RaiderBehaviorStepFn>;

  constructor() {
    this.behaviorTable = {
      [EnemyBehavior.AirInterceptor]: stepAirInterceptor,
      [EnemyBehavior.GroundCrawler]: stepGroundCrawler,
      [EnemyBehavior.GiantWalker]: stepGiantWalker,
    };
  }

  public reset(): void {
    this.rngState = 918273645;
  }

  public update(
    dt: number,
    ship: HoverShip,
    enemies: FixedPool<EnemyUnit>,
    enemyBolts: FixedPool<Projectile>,
    particles: FixedPool<Particle>,
    particleSystem: ParticleSystem,
    terrain: TerrainHeightField,
    originX: number,
    originZ: number,
    eventBus: EventBus,
  ): void {
    for (let i = 0; i < enemies.items.length; i++) {
      const enemy = enemies.items[i];
      if (!enemy.active) continue;

      copyVec3(enemy.prevPosition, enemy.position);
      enemy.age += dt;
      enemy.fireCooldown = Math.max(0, enemy.fireCooldown - dt);

      const handler = this.behaviorTable[enemy.behavior];
      handler(
        enemy,
        ship,
        terrain,
        originX,
        originZ,
        dt,
        enemyBolts,
        particles,
        particleSystem,
        eventBus,
        this.nextRandomBound,
      );

      if (!enemy.isWaveTarget) {
        const relX = enemy.position.x - ship.position.x;
        const relZ = enemy.position.z - ship.position.z;
        if (relX * relX + relZ * relZ > AMBIENT_CULL_RADIUS_SQ) {
          enemy.active = false;
        }
      }
    }
  }

  private readonly nextRandomBound = (): number => {
    let x = this.rngState;
    x ^= x << 13;
    x ^= x >>> 17;
    x ^= x << 5;
    this.rngState = x >>> 0;
    return this.rngState / 4294967296;
  };
}
