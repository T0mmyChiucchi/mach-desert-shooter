import * as THREE from 'three';
import { WALKER_CONFIG, type EnemyUnit } from '../../domain/entities/EnemyUnit.ts';
import { EnemyBehavior } from '../../domain/entities/Faction.ts';
import { clamp, lerp } from '../../domain/math/Vec3.ts';
import type { TerrainHeightField } from '../../domain/world/TerrainHeightField.ts';
import {
  MAX_CORE_FLASHES,
  MAX_SMOKE_PUFFS,
  SmokePlumePool,
} from './SmokePlumeSlots.ts';

const COLOR_SOOT_BLACK = new THREE.Color(0x141313);
const COLOR_CHARCOAL_ASH = new THREE.Color(0x3a3532);
const COLOR_EMBER_HOT = new THREE.Color(0xff6b1f);
const COLOR_FLASH_ORANGE = new THREE.Color(0xff9136);
const SCRATCH_DUMMY = new THREE.Object3D();
const SCRATCH_COLOR = new THREE.Color();

/**
 * Zero-allocation instanced billowing black smoke plume renderer driven by EventBus
 * EnemyDestroyed and EnemyDamaged events, shifting seamlessly with FloatingOrigin.
 */
export class SmokePlumeRenderer {
  private readonly pool = new SmokePlumePool();
  private readonly puffGeo: THREE.BufferGeometry;
  private readonly flashGeo: THREE.BufferGeometry;
  private readonly puffMat: THREE.MeshStandardMaterial;
  private readonly flashMat: THREE.MeshBasicMaterial;
  private readonly puffMesh: THREE.InstancedMesh;
  private readonly flashMesh: THREE.InstancedMesh;
  private readonly walkerSmokeTimers = new Float32Array(48);

  constructor(scene: THREE.Scene) {
    this.puffGeo = new THREE.IcosahedronGeometry(1, 1);
    this.flashGeo = new THREE.IcosahedronGeometry(1, 1);

    this.puffMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      flatShading: true,
      roughness: 0.98,
      metalness: 0.0,
    });
    this.flashMat = new THREE.MeshBasicMaterial({
      color: COLOR_FLASH_ORANGE,
      transparent: true,
      opacity: 0.85,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });

    this.puffMesh = new THREE.InstancedMesh(this.puffGeo, this.puffMat, MAX_SMOKE_PUFFS);
    this.puffMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.puffMesh.frustumCulled = false;
    this.puffMesh.count = 0;
    this.puffMesh.setColorAt(0, COLOR_SOOT_BLACK);
    if (this.puffMesh.instanceColor !== null) {
      this.puffMesh.instanceColor.setUsage(THREE.DynamicDrawUsage);
    }

    this.flashMesh = new THREE.InstancedMesh(this.flashGeo, this.flashMat, MAX_CORE_FLASHES);
    this.flashMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.flashMesh.frustumCulled = false;
    this.flashMesh.count = 0;

    scene.add(this.puffMesh);
    scene.add(this.flashMesh);
  }

  public triggerWreckPlume(
    x: number,
    y: number,
    z: number,
    behavior: EnemyBehavior,
  ): void {
    const isWalker = behavior === EnemyBehavior.GiantWalker;
    const isAir = behavior === EnemyBehavior.AirInterceptor;
    const burstCount = isWalker ? 16 : 6;
    this.spawnFlashBurst(x, y, z, isWalker, isAir);

    for (let i = 0; i < burstCount; i++) {
      this.pool.spawnPuff(
        x + (this.pool.nextRandom() - 0.5) * (isWalker ? 12 : 3.8),
        y + (this.pool.nextRandom() - 0.3) * (isWalker ? 6 : 2.4),
        z + (this.pool.nextRandom() - 0.5) * (isWalker ? 12 : 3.8),
        (isWalker ? 4.4 : 2.6) + this.pool.nextRandom() * (isWalker ? 3.2 : 2.1),
        (isWalker ? 14 : 10) + this.pool.nextRandom() * 10,
        (isWalker ? 5.2 : 3.8) + this.pool.nextRandom() * 2.1,
        i < (isWalker ? 5 : 2),
      );
    }

    const emitter = this.pool.acquireEmitter();
    emitter.active = true;
    emitter.x = x;
    emitter.y = y;
    emitter.z = z;
    emitter.vy = isAir || isWalker ? -3.5 : 0;
    emitter.gravity = isAir || isWalker ? 26 : 0;
    emitter.age = 0;
    emitter.duration = isWalker ? 5.5 : 2.75;
    emitter.emitCooldown = 0.08;
    emitter.emitInterval = isWalker ? 0.14 : 0.11;
    emitter.puffScale = isWalker ? 5.2 : isAir ? 3.2 : 3.9;
  }

  private spawnFlashBurst(
    x: number,
    y: number,
    z: number,
    isWalker: boolean,
    isAir: boolean,
  ): void {
    if (!isWalker) {
      this.pool.spawnFlash(x, y, z, isAir ? 7.4 : 9.2, 0.36);
      return;
    }
    this.pool.spawnFlash(x, y, z, 22, 0.55);
    this.pool.spawnFlash(x + 5, y + 3, z - 4, 15, 0.42);
    this.pool.spawnFlash(x - 5, y - 2, z + 4, 16, 0.48);
  }

  public triggerDamageSmoke(
    x: number,
    y: number,
    z: number,
    healthRemaining: number,
    maxHealth: number,
  ): void {
    if (healthRemaining > maxHealth * 0.55) return;
    this.pool.spawnFlash(x, y, z, 3.4, 0.22);
    for (let i = 0; i < 4; i++) {
      this.pool.spawnPuff(
        x + (this.pool.nextRandom() - 0.5) * 2.2,
        y + this.pool.nextRandom() * 1.5,
        z + (this.pool.nextRandom() - 0.5) * 2.2,
        1.6 + this.pool.nextRandom() * 1.2,
        8 + this.pool.nextRandom() * 6,
        2.1 + this.pool.nextRandom() * 1.2,
        i === 0,
      );
    }
  }

  public shiftOrigin(dx: number, dz: number): void {
    this.pool.shiftOrigin(dx, dz);
  }

  public reset(): void {
    this.pool.reset();
    this.walkerSmokeTimers.fill(0);
    this.puffMesh.count = 0;
    this.flashMesh.count = 0;
  }

  public update(
    dt: number,
    terrain: TerrainHeightField,
    originX: number,
    originZ: number,
    enemies?: readonly EnemyUnit[],
  ): void {
    if (enemies !== undefined) {
      this.emitDamagedWalkerSmoke(dt, enemies);
    }
    this.stepEmitters(dt, terrain, originX, originZ);
    this.stepPuffs(dt);
    this.stepFlashes(dt);
  }

  private emitDamagedWalkerSmoke(dt: number, enemies: readonly EnemyUnit[]): void {
    for (let i = 0; i < enemies.length && i < this.walkerSmokeTimers.length; i++) {
      const e = enemies[i];
      if (!e.active || e.behavior !== EnemyBehavior.GiantWalker) continue;
      if (e.health > e.maxHealth * WALKER_CONFIG.smokeHpRatio) continue;

      this.walkerSmokeTimers[i] -= dt;
      if (this.walkerSmokeTimers[i] <= 0) {
        this.walkerSmokeTimers[i] = 0.17;
        this.pool.spawnPuff(
          e.position.x + (this.pool.nextRandom() - 0.5) * 6.5,
          e.position.y + 3.2,
          e.position.z + (this.pool.nextRandom() - 0.5) * 6.5,
          3.1 + this.pool.nextRandom() * 1.9,
          14 + this.pool.nextRandom() * 6,
          4.5 + this.pool.nextRandom() * 1.4,
          this.pool.nextRandom() < 0.18,
        );
      }
    }
  }

  public dispose(): void {
    this.puffMesh.removeFromParent();
    this.flashMesh.removeFromParent();
    this.puffMesh.dispose();
    this.flashMesh.dispose();
    this.puffGeo.dispose();
    this.flashGeo.dispose();
    this.puffMat.dispose();
    this.flashMat.dispose();
  }

  private stepEmitters(
    dt: number,
    terrain: TerrainHeightField,
    originX: number,
    originZ: number,
  ): void {
    const emitters = this.pool.emitters;
    for (let i = 0; i < emitters.length; i++) {
      const e = emitters[i];
      if (!e.active) continue;

      e.age += dt;
      if (e.age >= e.duration) {
        e.active = false;
        continue;
      }

      if (e.gravity > 0) {
        e.vy -= e.gravity * dt;
        e.y += e.vy * dt;
        const groundY = terrain.getHeight(e.x + originX, e.z + originZ) + 1.2;
        if (e.y <= groundY) {
          e.y = groundY;
          e.vy = 0;
          e.gravity = 0;
        }
      }

      e.emitCooldown -= dt;
      if (e.emitCooldown <= 0) {
        e.emitCooldown = e.emitInterval;
        const fade = 1 - (e.age / e.duration) * 0.35;
        this.pool.spawnPuff(
          e.x + (this.pool.nextRandom() - 0.5) * 2.2,
          e.y + 0.4,
          e.z + (this.pool.nextRandom() - 0.5) * 2.2,
          e.puffScale * fade * (0.85 + this.pool.nextRandom() * 0.45),
          13 + this.pool.nextRandom() * 6,
          4.2 + this.pool.nextRandom() * 1.6,
          e.age < 0.45,
        );
      }
    }
  }

  private stepPuffs(dt: number): void {
    const puffs = this.pool.puffs;
    let activeCount = 0;

    for (let i = 0; i < puffs.length; i++) {
      const p = puffs[i];
      if (!p.active) continue;

      p.age += dt;
      if (p.age >= p.maxAge) {
        p.active = false;
        continue;
      }

      const lifeT = p.age / p.maxAge;
      p.vy = lerp(p.vy, 7.2, 1 - Math.exp(-1.1 * dt));
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      p.rotX += p.rotSpeedX * dt;
      p.rotY += p.rotSpeedY * dt;

      const scaleMult =
        lifeT < 0.14
          ? lerp(0.36, 1.0, lifeT / 0.14)
          : lifeT < 0.72
            ? lerp(1.0, 1.68, (lifeT - 0.14) / 0.58)
            : lerp(1.68, 0.04, (lifeT - 0.72) / 0.28);

      const s = p.baseScale * scaleMult;
      SCRATCH_DUMMY.position.set(p.x, p.y, p.z);
      SCRATCH_DUMMY.rotation.set(p.rotX, p.rotY, 0);
      SCRATCH_DUMMY.scale.set(s, s * 0.92, s);
      SCRATCH_DUMMY.updateMatrix();
      this.puffMesh.setMatrixAt(activeCount, SCRATCH_DUMMY.matrix);

      if (p.hotEmber && p.age < 0.34) {
        SCRATCH_COLOR.copy(COLOR_EMBER_HOT).lerp(COLOR_SOOT_BLACK, clamp(p.age / 0.34, 0, 1));
      } else {
        SCRATCH_COLOR.copy(COLOR_SOOT_BLACK).lerp(COLOR_CHARCOAL_ASH, lifeT * 0.75);
      }
      this.puffMesh.setColorAt(activeCount, SCRATCH_COLOR);
      activeCount++;
    }

    this.puffMesh.count = activeCount;
    if (activeCount > 0) {
      this.puffMesh.instanceMatrix.needsUpdate = true;
      if (this.puffMesh.instanceColor !== null) {
        this.puffMesh.instanceColor.needsUpdate = true;
      }
    }
  }

  private stepFlashes(dt: number): void {
    const flashes = this.pool.flashes;
    let activeCount = 0;

    for (let i = 0; i < flashes.length; i++) {
      const f = flashes[i];
      if (!f.active) continue;

      f.age += dt;
      if (f.age >= f.duration) {
        f.active = false;
        continue;
      }

      const t = f.age / f.duration;
      const pulse = Math.sin(t * Math.PI);
      const radius = lerp(1.4, f.maxRadius, 1 - (1 - t) * (1 - t)) * Math.max(0.1, pulse);

      SCRATCH_DUMMY.position.set(f.x, f.y, f.z);
      SCRATCH_DUMMY.rotation.set(t * 2, t * 3, 0);
      SCRATCH_DUMMY.scale.setScalar(radius);
      SCRATCH_DUMMY.updateMatrix();
      this.flashMesh.setMatrixAt(activeCount++, SCRATCH_DUMMY.matrix);
    }

    this.flashMesh.count = activeCount;
    if (activeCount > 0) {
      this.flashMesh.instanceMatrix.needsUpdate = true;
    }
  }
}
