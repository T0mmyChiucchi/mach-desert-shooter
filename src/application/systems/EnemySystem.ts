import { type EnemyUnit } from '../../domain/entities/EnemyUnit.ts';
import { EnemyBehavior, Faction } from '../../domain/entities/Faction.ts';
import type { HoverShip } from '../../domain/entities/HoverShip.ts';
import type { Projectile } from '../../domain/entities/Projectile.ts';
import { clamp, copyVec3, lerp, wrapAngle } from '../../domain/math/Vec3.ts';
import type { TerrainHeightField } from '../../domain/world/TerrainHeightField.ts';
import type { EventBus } from '../events/EventBus.ts';
import type { FixedPool } from '../pools/FixedPool.ts';

const MAX_ACTIVE_ENEMIES = 10;
const SPAWN_INTERVAL = 0.48;

type BehaviorStepFn = (
  enemy: EnemyUnit,
  ship: HoverShip,
  terrain: TerrainHeightField,
  originX: number,
  originZ: number,
  dt: number,
  enemyBolts: FixedPool<Projectile>,
  eventBus: EventBus,
  rng: () => number,
) => void;

/**
 * Manages Raider spawning, swappable AI behaviors, firing, and behind-ship culling.
 */
export class EnemySystem {
  private spawnTimer = 0;
  private rngState = 918273645;
  private readonly behaviorTable: Record<EnemyBehavior, BehaviorStepFn>;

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
      this.spawnAhead(ship, enemies, terrain, originX, originZ, 230 + i * 58);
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
    const shipFwdX = -Math.sin(ship.yaw);
    const shipFwdZ = -Math.cos(ship.yaw);

    // Update active enemies & cull any behind or far away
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
      const dotFwd = relX * shipFwdX + relZ * shipFwdZ;
      const distSq = relX * relX + relZ * relZ;

      if (dotFwd < -95 || distSq > 740 * 740) {
        enemy.active = false;
      }
    }

    // Replenish ahead of ship up to pool target
    this.spawnTimer -= dt;
    if (this.spawnTimer <= 0) {
      this.spawnTimer = SPAWN_INTERVAL;
      if (enemies.countActive() < MAX_ACTIVE_ENEMIES) {
        this.spawnAhead(ship, enemies, terrain, originX, originZ);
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

  private spawnAhead(
    ship: HoverShip,
    enemies: FixedPool<EnemyUnit>,
    terrain: TerrainHeightField,
    originX: number,
    originZ: number,
    forcedDistance?: number,
  ): void {
    const slot = enemies.acquire();
    if (slot === null) return;

    const r0 = this.nextRandomBound();
    const r1 = this.nextRandomBound();
    const r2 = this.nextRandomBound();
    const r3 = this.nextRandomBound();

    const behavior =
      r0 < 0.62 ? EnemyBehavior.AirInterceptor : EnemyBehavior.GroundCrawler;

    const dist = forcedDistance ?? 260 + r1 * 240;
    const coneAngle = (r2 - 0.5) * 0.78; // +/- ~22 deg ahead of ship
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
    slot.yaw = wrapAngle(ship.yaw + (r2 - 0.5) * 0.35);
    slot.pitch = 0;
    slot.roll = 0;

    if (behavior === EnemyBehavior.AirInterceptor) {
      slot.hoverAltitude = 14 + r3 * 15;
      slot.position.x = localX;
      slot.position.y = groundY + slot.hoverAltitude;
      slot.position.z = localZ;
      slot.baseSpeed = 86 + r1 * 24;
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

function stepAirInterceptor(
  enemy: EnemyUnit,
  ship: HoverShip,
  terrain: TerrainHeightField,
  originX: number,
  originZ: number,
  dt: number,
  enemyBolts: FixedPool<Projectile>,
  eventBus: EventBus,
  rng: () => number,
): void {
  const weave = Math.sin(enemy.age * 2.2 + enemy.phaseSeed);
  const targetYawRate = weave * 0.65;
  enemy.yaw = wrapAngle(enemy.yaw + targetYawRate * dt);
  enemy.roll = lerp(enemy.roll, -targetYawRate * 0.7, 1 - Math.exp(-8 * dt));

  const fwdX = -Math.sin(enemy.yaw);
  const fwdZ = -Math.cos(enemy.yaw);
  enemy.velocity.x = fwdX * enemy.baseSpeed;
  enemy.velocity.z = fwdZ * enemy.baseSpeed;

  enemy.position.x += enemy.velocity.x * dt;
  enemy.position.z += enemy.velocity.z * dt;

  const groundY = terrain.getHeight(enemy.position.x + originX, enemy.position.z + originZ);
  const desiredY = groundY + enemy.hoverAltitude + Math.cos(enemy.age * 1.8 + enemy.phaseSeed) * 3;
  const prevY = enemy.position.y;
  enemy.position.y = lerp(enemy.position.y, desiredY, 1 - Math.exp(-5 * dt));
  enemy.velocity.y = (enemy.position.y - prevY) / dt;
  enemy.pitch = clamp(enemy.velocity.y * 0.015, -0.35, 0.35);

  tryEnemyFire(enemy, ship, enemyBolts, eventBus, 250, 1.9 + rng() * 1.1);
}

function stepGroundCrawler(
  enemy: EnemyUnit,
  ship: HoverShip,
  terrain: TerrainHeightField,
  originX: number,
  originZ: number,
  dt: number,
  enemyBolts: FixedPool<Projectile>,
  eventBus: EventBus,
  rng: () => number,
): void {
  const weave = Math.sin(enemy.age * 1.3 + enemy.phaseSeed);
  enemy.yaw = wrapAngle(enemy.yaw + weave * 0.25 * dt);
  enemy.roll = lerp(enemy.roll, -weave * 0.14, 1 - Math.exp(-6 * dt));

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

  // Only fire if enemy is ahead of the ship (avoid cheap shots from behind)
  const shipFwdX = -Math.sin(ship.yaw);
  const shipFwdZ = -Math.cos(ship.yaw);
  const aheadDot = (-dx) * shipFwdX + (-dz) * shipFwdZ;
  if (aheadDot < 80) {
    return;
  }

  const bolt = enemyBolts.acquire();
  if (bolt === null) return;

  enemy.fireCooldown = nextCooldown;

  const dist = Math.sqrt(distSq);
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
