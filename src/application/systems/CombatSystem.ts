import type { EnemyUnit } from '../../domain/entities/EnemyUnit.ts';
import { EnemyBehavior } from '../../domain/entities/Faction.ts';
import { HOVER_SHIP_CONFIG, type HoverShip } from '../../domain/entities/HoverShip.ts';
import type { CombatCalloutKind } from '../../domain/events/DomainEvents.ts';
import type { Particle } from '../../domain/entities/Particle.ts';
import type { Player } from '../../domain/entities/Player.ts';
import type { Projectile } from '../../domain/entities/Projectile.ts';
import { segmentSphereIntersect } from '../../domain/physics/CollisionMath.ts';
import type { InputSnapshot } from '../../domain/ports/IInputPort.ts';
import { createPropPlacement } from '../../domain/world/ChunkPropTypes.ts';
import { findCollidingRockProp } from '../../domain/world/RockCollision.ts';
import type { TerrainHeightField } from '../../domain/world/TerrainHeightField.ts';
import type { EventBus } from '../events/EventBus.ts';
import type { FixedPool } from '../pools/FixedPool.ts';
import { advanceBolt, testBoltEnemyHit } from './BoltCollision.ts';
import { ParticleSystem } from './ParticleSystem.ts';
import { applyPlayerDamage } from './PlayerDamage.ts';
import { PlayerWeaponSystem } from './PlayerWeaponSystem.ts';

const CALLOUT_BY_BEHAVIOR: Record<EnemyBehavior, CombatCalloutKind> = {
  [EnemyBehavior.AirInterceptor]: 'FIGHTER DOWN',
  [EnemyBehavior.GroundCrawler]: 'CRAWLER DOWN',
  [EnemyBehavior.GiantWalker]: 'WALKER DOWN',
};

/**
 * Coordinates firing, swept projectile hit detection (including 2x critical hits on
 * Giant Walker belly cores), hull/mesa grazing collisions, and particle bursts.
 */
export class CombatSystem {
  public readonly particleSystem = new ParticleSystem();
  private readonly weaponSystem = new PlayerWeaponSystem();
  private readonly scratchSpire = createPropPlacement();

  public reset(): void {
    this.particleSystem.reset();
  }

  public update(
    dt: number,
    player: Player,
    ship: HoverShip,
    input: InputSnapshot,
    enemies: FixedPool<EnemyUnit>,
    playerBolts: FixedPool<Projectile>,
    enemyBolts: FixedPool<Projectile>,
    particles: FixedPool<Particle>,
    terrain: TerrainHeightField,
    originX: number,
    originZ: number,
    eventBus: EventBus,
  ): void {
    if (input.primaryAction) {
      this.weaponSystem.tryFireTwinLasers(ship, enemies, playerBolts, eventBus);
    }

    this.stepPlayerBolts(dt, ship, player, enemies, playerBolts, particles, eventBus);
    this.stepEnemyBolts(dt, ship, enemyBolts, particles, eventBus);
    this.checkEnemyCollisions(ship, player, enemies, particles, eventBus);
    this.checkSpireGrazing(ship, particles, terrain, originX, originZ, eventBus);
    this.particleSystem.update(dt, particles, terrain, originX, originZ);
  }

  private stepPlayerBolts(
    dt: number,
    ship: HoverShip,
    player: Player,
    enemies: FixedPool<EnemyUnit>,
    playerBolts: FixedPool<Projectile>,
    particles: FixedPool<Particle>,
    eventBus: EventBus,
  ): void {
    for (let i = 0; i < playerBolts.items.length; i++) {
      const bolt = playerBolts.items[i];
      if (!advanceBolt(bolt, dt)) continue;

      for (let j = 0; j < enemies.items.length; j++) {
        const enemy = enemies.items[j];
        if (!enemy.active) continue;

        const hitKind = testBoltEnemyHit(bolt, enemy);
        if (hitKind === 0) continue;

        const isCritical = hitKind === 2;
        bolt.active = false;
        const damageApplied = isCritical ? bolt.damage * 2 : bolt.damage;
        enemy.health -= damageApplied;
        if (isCritical) {
          enemy.coreHitFlash = 1.0;
        }

        if (enemy.health <= 0) {
          const dx = enemy.position.x - ship.position.x;
          const dz = enemy.position.z - ship.position.z;
          const closeRange = dx * dx + dz * dz <= 88 * 88;
          this.destroyEnemy(
            enemy,
            ship,
            player,
            particles,
            eventBus,
            enemy.behavior === EnemyBehavior.GiantWalker ? 24 : 12,
            isCritical,
            closeRange,
          );
        } else {
          this.particleSystem.spawnBurst(
            particles,
            bolt.position.x,
            bolt.position.y,
            bolt.position.z,
            isCritical ? 6 : 3,
            isCritical ? 0xffe478 : 0xffd166,
            isCritical ? 42 : 28,
          );
          eventBus.emit({
            type: 'EnemyDamaged',
            behavior: enemy.behavior,
            faction: enemy.faction,
            damage: damageApplied,
            healthRemaining: enemy.health,
            maxHealth: enemy.maxHealth,
            isCritical,
            x: enemy.position.x,
            y: enemy.position.y,
            z: enemy.position.z,
          });
        }
        break;
      }
    }
  }

  private stepEnemyBolts(
    dt: number,
    ship: HoverShip,
    enemyBolts: FixedPool<Projectile>,
    particles: FixedPool<Particle>,
    eventBus: EventBus,
  ): void {
    for (let i = 0; i < enemyBolts.items.length; i++) {
      const bolt = enemyBolts.items[i];
      if (!advanceBolt(bolt, dt)) continue;

      const hit = segmentSphereIntersect(
        bolt.prevPosition.x,
        bolt.prevPosition.y,
        bolt.prevPosition.z,
        bolt.position.x,
        bolt.position.y,
        bolt.position.z,
        ship.position.x,
        ship.position.y,
        ship.position.z,
        HOVER_SHIP_CONFIG.hullRadius + bolt.radius,
      );

      if (hit) {
        bolt.active = false;
        applyPlayerDamage(
          ship,
          bolt.damage,
          0.42,
          particles,
          this.particleSystem,
          eventBus,
        );
      }
    }
  }

  private checkEnemyCollisions(
    ship: HoverShip,
    player: Player,
    enemies: FixedPool<EnemyUnit>,
    particles: FixedPool<Particle>,
    eventBus: EventBus,
  ): void {
    for (let i = 0; i < enemies.items.length; i++) {
      const enemy = enemies.items[i];
      if (!enemy.active) continue;

      const dx = enemy.position.x - ship.position.x;
      const dy = enemy.position.y - ship.position.y;
      const dz = enemy.position.z - ship.position.z;

      if (enemy.behavior === EnemyBehavior.GiantWalker) {
        // Allow skimming cleanly underneath the Walker's 22m-tall belly between its legs
        if (Math.abs(dy) < 6.5 && dx * dx + dz * dz <= 13.5 * 13.5) {
          applyPlayerDamage(ship, 20, 0.65, particles, this.particleSystem, eventBus);
        }
        continue;
      }

      const combined = enemy.hitRadius + HOVER_SHIP_CONFIG.hullRadius;
      if (dx * dx + dy * dy + dz * dz <= combined * combined) {
        this.destroyEnemy(enemy, ship, player, particles, eventBus, 12, false, true);
        applyPlayerDamage(ship, 24, 0.65, particles, this.particleSystem, eventBus);
      }
    }
  }

  private checkSpireGrazing(
    ship: HoverShip,
    particles: FixedPool<Particle>,
    terrain: TerrainHeightField,
    originX: number,
    originZ: number,
    eventBus: EventBus,
  ): void {
    if (ship.spireGrazeCooldown > 0) return;

    const worldX = ship.position.x + originX;
    const worldZ = ship.position.z + originZ;
    const colliding = findCollidingRockProp(
      worldX,
      ship.position.y,
      worldZ,
      HOVER_SHIP_CONFIG.hullRadius,
      terrain,
      this.scratchSpire,
    );
    if (!colliding) return;

    ship.spireGrazeCooldown = 0.5;
    let pushX = worldX - this.scratchSpire.worldX;
    let pushZ = worldZ - this.scratchSpire.worldZ;
    const len = Math.sqrt(pushX * pushX + pushZ * pushZ);

    if (len > 1e-4) {
      pushX /= len;
      pushZ /= len;
    } else {
      pushX = 1;
      pushZ = 0;
    }

    const pushOutDist =
      this.scratchSpire.collisionRadius + HOVER_SHIP_CONFIG.hullRadius + 1.5;
    ship.position.x = this.scratchSpire.worldX - originX + pushX * pushOutDist;
    ship.position.z = this.scratchSpire.worldZ - originZ + pushZ * pushOutDist;
    ship.velocity.x += pushX * 45;
    ship.velocity.z += pushZ * 45;

    applyPlayerDamage(ship, 8, 0.35, particles, this.particleSystem, eventBus);
  }

  private destroyEnemy(
    enemy: EnemyUnit,
    ship: HoverShip,
    player: Player,
    particles: FixedPool<Particle>,
    eventBus: EventBus,
    shardCount: number,
    wasCritical: boolean,
    closeRange: boolean,
  ): void {
    enemy.active = false;
    player.score += enemy.scoreValue;
    player.kills += 1;

    this.particleSystem.spawnBurst(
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
}
