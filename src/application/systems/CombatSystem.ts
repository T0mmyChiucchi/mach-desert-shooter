import type { EnemyUnit } from '../../domain/entities/EnemyUnit.ts';
import { HOVER_SHIP_CONFIG, type HoverShip } from '../../domain/entities/HoverShip.ts';
import type { Particle } from '../../domain/entities/Particle.ts';
import type { Player } from '../../domain/entities/Player.ts';
import type { Projectile } from '../../domain/entities/Projectile.ts';
import { copyVec3 } from '../../domain/math/Vec3.ts';
import { segmentSphereIntersect } from '../../domain/physics/CollisionMath.ts';
import type { InputSnapshot } from '../../domain/ports/IInputPort.ts';
import { createPropPlacement } from '../../domain/world/ChunkPropGenerator.ts';
import { findCollidingRockProp } from '../../domain/world/RockCollision.ts';
import type { TerrainHeightField } from '../../domain/world/TerrainHeightField.ts';
import type { EventBus } from '../events/EventBus.ts';
import type { FixedPool } from '../pools/FixedPool.ts';
import { ParticleSystem } from './ParticleSystem.ts';
import { PlayerWeaponSystem } from './PlayerWeaponSystem.ts';

/**
 * Coordinates firing, swept projectile hit detection, hull/spire grazing collisions,
 * and particle bursts inside the fixed-timestep loop.
 */
export class CombatSystem {
  private readonly weaponSystem = new PlayerWeaponSystem();
  private readonly particleSystem = new ParticleSystem();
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

    this.stepPlayerBolts(dt, player, enemies, playerBolts, particles, eventBus);
    this.stepEnemyBolts(dt, ship, enemyBolts, particles, eventBus);
    this.checkEnemyCollisions(ship, player, enemies, particles, eventBus);
    this.checkSpireGrazing(ship, particles, terrain, originX, originZ, eventBus);
    this.particleSystem.update(dt, particles, terrain, originX, originZ);
  }

  private stepPlayerBolts(
    dt: number,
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

        const hit = segmentSphereIntersect(
          bolt.prevPosition.x,
          bolt.prevPosition.y,
          bolt.prevPosition.z,
          bolt.position.x,
          bolt.position.y,
          bolt.position.z,
          enemy.position.x,
          enemy.position.y,
          enemy.position.z,
          enemy.hitRadius + bolt.radius,
        );
        if (!hit) continue;

        bolt.active = false;
        enemy.health -= bolt.damage;

        if (enemy.health <= 0) {
          this.destroyEnemy(enemy, player, particles, eventBus, 12);
        } else {
          this.particleSystem.spawnBurst(
            particles,
            bolt.position.x,
            bolt.position.y,
            bolt.position.z,
            3,
            0xffd166,
            28,
          );
          eventBus.emit({
            type: 'EnemyDamaged',
            behavior: enemy.behavior,
            faction: enemy.faction,
            damage: bolt.damage,
            healthRemaining: enemy.health,
            maxHealth: enemy.maxHealth,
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
        this.damagePlayer(ship, bolt.damage, 0.42, particles, eventBus);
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
      const combined = enemy.hitRadius + HOVER_SHIP_CONFIG.hullRadius;

      if (dx * dx + dy * dy + dz * dz <= combined * combined) {
        this.destroyEnemy(enemy, player, particles, eventBus, 12);
        this.damagePlayer(ship, 24, 0.65, particles, eventBus);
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

    this.damagePlayer(ship, 8, 0.35, particles, eventBus);
  }

  private destroyEnemy(
    enemy: EnemyUnit,
    player: Player,
    particles: FixedPool<Particle>,
    eventBus: EventBus,
    shardCount: number,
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
      65,
    );

    eventBus.emit({
      type: 'EnemyDestroyed',
      behavior: enemy.behavior,
      faction: enemy.faction,
      scoreAwarded: enemy.scoreValue,
      x: enemy.position.x,
      y: enemy.position.y,
      z: enemy.position.z,
    });
  }

  private damagePlayer(
    ship: HoverShip,
    amount: number,
    invulnDuration: number,
    particles: FixedPool<Particle>,
    eventBus: EventBus,
  ): void {
    if (ship.invulnTimer > 0 || ship.shield <= 0) return;

    ship.shield = Math.max(0, ship.shield - amount);
    ship.invulnTimer = invulnDuration;
    ship.shieldRegenTimer = HOVER_SHIP_CONFIG.shieldRegenDelay;

    this.particleSystem.spawnBurst(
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
}

function advanceBolt(bolt: Projectile, dt: number): boolean {
  if (!bolt.active) return false;
  copyVec3(bolt.prevPosition, bolt.position);
  bolt.position.x += bolt.velocity.x * dt;
  bolt.position.y += bolt.velocity.y * dt;
  bolt.position.z += bolt.velocity.z * dt;
  bolt.ttl -= dt;
  if (bolt.ttl <= 0) {
    bolt.active = false;
    return false;
  }
  return true;
}
