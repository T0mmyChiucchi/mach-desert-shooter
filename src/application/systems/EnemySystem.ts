import { type EnemyUnit } from '../../domain/entities/EnemyUnit.ts';
import { EnemyBehavior, Faction } from '../../domain/entities/Faction.ts';
import type { HoverShip } from '../../domain/entities/HoverShip.ts';
import type { Projectile } from '../../domain/entities/Projectile.ts';
import { copyVec3, wrapAngle } from '../../domain/math/Vec3.ts';
import type { TerrainHeightField } from '../../domain/world/TerrainHeightField.ts';
import type { EventBus } from '../events/EventBus.ts';
import type { FixedPool } from '../pools/FixedPool.ts';
import {
  stepAirInterceptor,
  stepGroundCrawler,
  type RaiderBehaviorStepFn,
} from './RaiderAi.ts';

const MAX_ACTIVE_ENEMIES = 10;
const SPAWN_INTERVAL = 0.48;
const CULL_RADIUS_SQ = 680 * 680;

/**
 * Manages 360-degree Raider encounters, swappable AI behaviors, and radial culling.
 */
export class EnemySystem {
  private spawnTimer = 0;
  private rngState = 918273645;
  private readonly behaviorTable: Record<EnemyBehavior, RaiderBehaviorStepFn>;

  constructor() {
    this.behaviorTable = {
      [EnemyBehavior.AirInterceptor]: stepAirInterceptor,
      [EnemyBehavior.GroundCrawler]: stepGroundCrawler,
    };
  }

  public reset(): void {
    this.spawnTimer = 0;
    this.rngState = 918273645;
  }

  public seedInitialWave(
    ship: HoverShip,
    enemies: FixedPool<EnemyUnit>,
    terrain: TerrainHeightField,
    originX: number,
    originZ: number,
  ): void {
    for (let i = 0; i < 5; i++) {
      this.spawnEncounter(ship, enemies, terrain, originX, originZ, 210 + i * 54, 1.05);
    }
  }

  public update(
    dt: number,
    ship: HoverShip,
    enemies: FixedPool<EnemyUnit>,
    enemyBolts: FixedPool<Projectile>,
    terrain: TerrainHeightField,
    originX: number,
    originZ: number,
    eventBus: EventBus,
  ): void {
    // Update active enemies & cull solely by radial 360-degree distance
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
        eventBus,
        this.nextRandomBound,
      );

      const relX = enemy.position.x - ship.position.x;
      const relZ = enemy.position.z - ship.position.z;
      if (relX * relX + relZ * relZ > CULL_RADIUS_SQ) {
        enemy.active = false;
      }
    }

    // Replenish encounters ahead of ship's current 360-degree heading
    this.spawnTimer -= dt;
    if (this.spawnTimer <= 0) {
      this.spawnTimer = SPAWN_INTERVAL;
      if (enemies.countActive() < MAX_ACTIVE_ENEMIES) {
        this.spawnEncounter(ship, enemies, terrain, originX, originZ);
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

  private spawnEncounter(
    ship: HoverShip,
    enemies: FixedPool<EnemyUnit>,
    terrain: TerrainHeightField,
    originX: number,
    originZ: number,
    forcedDistance?: number,
    coneSpanRad = 1.9,
  ): void {
    const slot = enemies.acquire();
    if (slot === null) return;

    const r0 = this.nextRandomBound();
    const r1 = this.nextRandomBound();
    const r2 = this.nextRandomBound();
    const r3 = this.nextRandomBound();

    const behavior =
      r0 < 0.62 ? EnemyBehavior.AirInterceptor : EnemyBehavior.GroundCrawler;

    const dist = forcedDistance ?? 240 + r1 * 230;
    const coneAngle = (r2 - 0.5) * coneSpanRad;
    const spawnBearing = ship.yaw + coneAngle;
    const dirX = -Math.sin(spawnBearing);
    const dirZ = -Math.cos(spawnBearing);

    const localX = ship.position.x + dirX * dist;
    const localZ = ship.position.z + dirZ * dist;
    const groundY = terrain.getHeight(localX + originX, localZ + originZ);

    slot.faction = Faction.Raider;
    slot.behavior = behavior;
    slot.age = 0;
    slot.phaseSeed = r3 * Math.PI * 2;
    const flankSide = r2 >= 0.5 ? 1 : -1;
    slot.yaw = wrapAngle(ship.yaw + flankSide * (1.2 + r3 * 1.1));
    slot.pitch = 0;
    slot.roll = 0;

    if (behavior === EnemyBehavior.AirInterceptor) {
      slot.hoverAltitude = 14 + r3 * 15;
      slot.position.x = localX;
      slot.position.y = groundY + slot.hoverAltitude;
      slot.position.z = localZ;
      slot.baseSpeed = 88 + r1 * 26;
      slot.maxHealth = 25;
      slot.health = 25;
      slot.hitRadius = 4.6;
      slot.scoreValue = 150;
      slot.fireCooldown = 0.8 + r2 * 1.4;
    } else {
      slot.hoverAltitude = 2.4;
      slot.position.x = localX;
      slot.position.y = groundY + slot.hoverAltitude;
      slot.position.z = localZ;
      slot.baseSpeed = 58 + r1 * 20;
      slot.maxHealth = 50;
      slot.health = 50;
      slot.hitRadius = 4.5;
      slot.scoreValue = 100;
      slot.fireCooldown = 1.0 + r2 * 1.6;
    }

    const fwdX = -Math.sin(slot.yaw);
    const fwdZ = -Math.cos(slot.yaw);
    slot.velocity.x = fwdX * slot.baseSpeed;
    slot.velocity.y = 0;
    slot.velocity.z = fwdZ * slot.baseSpeed;
    copyVec3(slot.prevPosition, slot.position);
  }
}
