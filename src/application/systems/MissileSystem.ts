import { WALKER_CONFIG, type EnemyUnit } from '../../domain/entities/EnemyUnit.ts';
import { EnemyBehavior } from '../../domain/entities/Faction.ts';
import type { HoverShip } from '../../domain/entities/HoverShip.ts';
import type { Particle } from '../../domain/entities/Particle.ts';
import type { Player } from '../../domain/entities/Player.ts';
import {
  WEAPON_LOADOUT_CONFIG,
  WeaponMode,
  type HomingMissile,
} from '../../domain/entities/WeaponLoadout.ts';
import { clamp, copyVec3 } from '../../domain/math/Vec3.ts';
import type { InputSnapshot } from '../../domain/ports/IInputPort.ts';
import type { TerrainHeightField } from '../../domain/world/TerrainHeightField.ts';
import type { EventBus } from '../events/EventBus.ts';
import type { FixedPool } from '../pools/FixedPool.ts';
import { applyEnemyDestroyed } from './EnemyKillHelper.ts';
import {
  findForwardLockTarget,
  findLockedEnemyById,
  steerMissileTowardTarget,
  testMissileEnemyHit,
} from './MissileGuidance.ts';
import type { ParticleSystem } from './ParticleSystem.ts';

const LOCK_EVENT_COOLDOWN = 2.6;

/**
 * Manages dual-weapon selection, 4-charge capacitor regeneration, forward lock-on telemetry,
 * pooled homing missile launches, and heavy burst detonation events.
 */
export class MissileSystem {
  private lockEventCooldown = 0;
  private lastNotifiedEnemyId: number | null = null;
  private launchPodSide = 1;
  private readonly lockQuery: { enemy: EnemyUnit | null; distanceMeters: number } = {
    enemy: null,
    distanceMeters: 0,
  };

  public reset(): void {
    this.lockEventCooldown = 0;
    this.lastNotifiedEnemyId = null;
    this.launchPodSide = 1;
    this.lockQuery.enemy = null;
    this.lockQuery.distanceMeters = 0;
  }

  public handleWeaponSelection(
    ship: HoverShip,
    input: InputSnapshot,
    eventBus: EventBus,
  ): boolean {
    let nextWeapon = ship.activeWeapon;
    if (input.selectLoadoutSlot === 1) {
      nextWeapon = WeaponMode.KineticCannon;
    } else if (input.selectLoadoutSlot === 2) {
      nextWeapon = WeaponMode.HomingMissile;
    } else if (input.switchLoadout) {
      nextWeapon =
        ship.activeWeapon === WeaponMode.KineticCannon
          ? WeaponMode.HomingMissile
          : WeaponMode.KineticCannon;
    }

    if (nextWeapon === ship.activeWeapon) {
      return false;
    }

    ship.activeWeapon = nextWeapon;
    eventBus.emit({ type: 'WeaponSwitched', activeWeapon: nextWeapon });
    return nextWeapon === WeaponMode.HomingMissile;
  }

  public updateTimersAndLock(
    dt: number,
    ship: HoverShip,
    enemies: FixedPool<EnemyUnit>,
    justSwitchedToMissile: boolean,
    eventBus: EventBus,
  ): void {
    ship.missileCooldown = Math.max(0, ship.missileCooldown - dt);
    ship.missileCardFlash = Math.max(0, ship.missileCardFlash - dt * 2.4);
    this.lockEventCooldown = Math.max(0, this.lockEventCooldown - dt);

    if (ship.missileCharges < ship.maxMissileCharges) {
      ship.missileRechargeProgress += dt / WEAPON_LOADOUT_CONFIG.missileRechargeSeconds;
      while (
        ship.missileRechargeProgress >= 1 &&
        ship.missileCharges < ship.maxMissileCharges
      ) {
        ship.missileCharges += 1;
        ship.missileRechargeProgress =
          ship.missileCharges >= ship.maxMissileCharges
            ? 0
            : ship.missileRechargeProgress - 1;
      }
    } else {
      ship.missileRechargeProgress = 0;
    }

    findForwardLockTarget(ship, enemies, this.lockQuery);
    const best = this.lockQuery.enemy;
    ship.lockedEnemyId = best !== null ? best.id : null;
    ship.isMissileLocked = best !== null;

    if (best === null) {
      this.lastNotifiedEnemyId = null;
      return;
    }

    if (
      ship.activeWeapon === WeaponMode.HomingMissile &&
      ship.missileCharges > 0 &&
      (justSwitchedToMissile || best.id !== this.lastNotifiedEnemyId) &&
      this.lockEventCooldown <= 0
    ) {
      this.lastNotifiedEnemyId = best.id;
      this.lockEventCooldown = LOCK_EVENT_COOLDOWN;
      eventBus.emit({
        type: 'MissileLocked',
        enemyId: best.id,
        behavior: best.behavior,
        distanceMeters: this.lockQuery.distanceMeters,
      });
      eventBus.emit({ type: 'CombatCallout', kind: 'MISSILE LOCK' });
    }
  }

  public tryFireMissile(
    ship: HoverShip,
    enemies: FixedPool<EnemyUnit>,
    playerMissiles: FixedPool<HomingMissile>,
    eventBus: EventBus,
  ): boolean {
    if (ship.missileCharges <= 0 || ship.missileCooldown > 0) return false;

    const missile = playerMissiles.acquire();
    if (missile === null) return false;

    ship.missileCharges -= 1;
    ship.missileCooldown = WEAPON_LOADOUT_CONFIG.missileFireInterval;
    ship.missileCardFlash = 1.0;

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

    this.launchPodSide = -this.launchPodSide;
    const lateral = this.launchPodSide * 2.35;
    missile.position.x = ship.position.x + rightX * lateral - upX * 0.35 + fwdX * 2.6;
    missile.position.y = ship.position.y + rightY * lateral - upY * 0.35 + fwdY * 2.6;
    missile.position.z = ship.position.z + rightZ * lateral - upZ * 0.35 + fwdZ * 2.6;
    copyVec3(missile.prevPosition, missile.position);

    const boost = WEAPON_LOADOUT_CONFIG.missileLaunchBoost;
    const vx = ship.velocity.x + fwdX * boost;
    const vy = ship.velocity.y + fwdY * boost;
    const vz = ship.velocity.z + fwdZ * boost;
    const launchSpeed = Math.hypot(vx, vy, vz);

    missile.velocity.x = vx;
    missile.velocity.y = vy;
    missile.velocity.z = vz;
    missile.yaw = Math.atan2(-vx, -vz);
    missile.pitch =
      launchSpeed > 1e-4 ? Math.asin(clamp(vy / launchSpeed, -1, 1)) : ship.pitch;
    missile.radius = WEAPON_LOADOUT_CONFIG.missileHitRadius;
    missile.damage = WEAPON_LOADOUT_CONFIG.missileBaseDamage;
    missile.ttl = WEAPON_LOADOUT_CONFIG.missileTtl;
    missile.age = 0;
    missile.targetSpeed = Math.max(
      launchSpeed + 130,
      WEAPON_LOADOUT_CONFIG.missileMinCruiseSpeed,
    );

    const locked = findLockedEnemyById(ship.lockedEnemyId, enemies);
    if (locked !== null) {
      missile.targetEnemyId = locked.id;
      missile.targetGeneration = locked.generation;
      missile.targetAimOffsetY =
        locked.behavior === EnemyBehavior.GiantWalker
          ? WALKER_CONFIG.bellyCoreOffsetY
          : 0;
    } else {
      missile.targetEnemyId = null;
      missile.targetGeneration = 0;
      missile.targetAimOffsetY = 0;
    }

    eventBus.emit({
      type: 'MissileFired',
      chargesRemaining: ship.missileCharges,
      hasLock: missile.targetEnemyId !== null,
    });
    return true;
  }

  public stepMissiles(
    dt: number,
    ship: HoverShip,
    player: Player,
    enemies: FixedPool<EnemyUnit>,
    playerMissiles: FixedPool<HomingMissile>,
    particles: FixedPool<Particle>,
    particleSystem: ParticleSystem,
    terrain: TerrainHeightField,
    originX: number,
    originZ: number,
    eventBus: EventBus,
  ): void {
    for (let i = 0; i < playerMissiles.items.length; i++) {
      const m = playerMissiles.items[i];
      if (!m.active) continue;

      copyVec3(m.prevPosition, m.position);
      m.age += dt;
      m.ttl -= dt;
      if (m.ttl <= 0) {
        m.active = false;
        continue;
      }

      steerMissileTowardTarget(m, enemies, terrain, originX, originZ, dt);
      m.position.x += m.velocity.x * dt;
      m.position.y += m.velocity.y * dt;
      m.position.z += m.velocity.z * dt;

      const groundY = terrain.getHeight(m.position.x + originX, m.position.z + originZ);
      if (m.position.y <= groundY + 0.4) {
        m.active = false;
        particleSystem.spawnBurst(particles, m.position.x, groundY + 1.0, m.position.z, 8, 0xffaa38, 46);
        continue;
      }

      this.checkMissileEnemyImpact(m, ship, player, enemies, particles, particleSystem, eventBus);
    }
  }

  private checkMissileEnemyImpact(
    m: HomingMissile,
    ship: HoverShip,
    player: Player,
    enemies: FixedPool<EnemyUnit>,
    particles: FixedPool<Particle>,
    particleSystem: ParticleSystem,
    eventBus: EventBus,
  ): void {
    for (let j = 0; j < enemies.items.length; j++) {
      const enemy = enemies.items[j];
      if (!enemy.active) continue;

      const hitKind = testMissileEnemyHit(m, enemy);
      if (hitKind === 0) continue;

      const isCritical = hitKind === 2;
      m.active = false;
      const damageApplied = isCritical ? m.damage * 2 : m.damage;
      enemy.health -= damageApplied;
      if (isCritical) enemy.coreHitFlash = 1.0;

      particleSystem.spawnBurst(
        particles,
        m.position.x,
        m.position.y,
        m.position.z,
        isCritical ? 14 : 10,
        isCritical ? 0xffe478 : 0xffae42,
        isCritical ? 68 : 54,
      );

      eventBus.emit({
        type: 'MissileDirectHit',
        behavior: enemy.behavior,
        damage: damageApplied,
        isCritical,
        x: m.position.x,
        y: m.position.y,
        z: m.position.z,
      });
      eventBus.emit({ type: 'CombatCallout', kind: 'DIRECT HIT' });

      if (enemy.health <= 0) {
        const dx = enemy.position.x - ship.position.x;
        const dz = enemy.position.z - ship.position.z;
        applyEnemyDestroyed(
          enemy,
          ship,
          player,
          particles,
          particleSystem,
          eventBus,
          enemy.behavior === EnemyBehavior.GiantWalker ? 26 : 14,
          isCritical,
          dx * dx + dz * dz <= 95 * 95,
        );
      } else {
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
      return;
    }
  }
}
