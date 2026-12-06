import * as THREE from 'three';
import { WALKER_CONFIG, type EnemyUnit } from '../../domain/entities/EnemyUnit.ts';
import { EnemyBehavior } from '../../domain/entities/Faction.ts';
import { clamp, lerp } from '../../domain/math/Vec3.ts';
import type { TerrainHeightField } from '../../domain/world/TerrainHeightField.ts';
import {
  createExplosionFlashMaterial,
  createSmokePuffMaterial,
} from './SmokePlumeShaders.ts';
import {
  MAX_CORE_FLASHES,
  MAX_SMOKE_PUFFS,
  SmokePlumePool,
} from './SmokePlumeSlots.ts';

const COLOR_SOOT_BLACK = new THREE.Color(0x111010);
const COLOR_CHARCOAL_ASH = new THREE.Color(0x36312d);

const SCRATCH_POS = new THREE.Vector3();
const SCRATCH_QUAT = new THREE.Quaternion();
const SCRATCH_SCALE = new THREE.Vector3();
const SCRATCH_MAT = new THREE.Matrix4();
const SCRATCH_COLOR = new THREE.Color();

/**
 * Zero-allocation instanced soft volumetric-looking black smoke plume & shockwave explosion
 * renderer driven by EventBus events, shifting seamlessly with FloatingOrigin.
 */
export class SmokePlumeRenderer {
  private readonly pool = new SmokePlumePool();
  private readonly puffGeo: THREE.PlaneGeometry;
  private readonly flashGeo: THREE.PlaneGeometry;
  private readonly puffMat: THREE.ShaderMaterial;
  private readonly flashMat: THREE.ShaderMaterial;
  private readonly puffMesh: THREE.InstancedMesh;
  private readonly flashMesh: THREE.InstancedMesh;

  private readonly puffData = new Float32Array(MAX_SMOKE_PUFFS * 4);
  private readonly puffDataAttr: THREE.InstancedBufferAttribute;
  private readonly flashData = new Float32Array(MAX_CORE_FLASHES * 2);
  private readonly flashDataAttr: THREE.InstancedBufferAttribute;
  private readonly walkerSmokeTimers = new Float32Array(48);

  constructor(scene: THREE.Scene) {
    this.puffGeo = new THREE.PlaneGeometry(2, 2);
    this.flashGeo = new THREE.PlaneGeometry(2, 2);

    this.puffDataAttr = new THREE.InstancedBufferAttribute(this.puffData, 4);
    this.puffDataAttr.setUsage(THREE.DynamicDrawUsage);
    this.puffGeo.setAttribute('aPuffData', this.puffDataAttr);

    this.flashDataAttr = new THREE.InstancedBufferAttribute(this.flashData, 2);
    this.flashDataAttr.setUsage(THREE.DynamicDrawUsage);
    this.flashGeo.setAttribute('aFlashData', this.flashDataAttr);

    this.puffMat = createSmokePuffMaterial();
    this.flashMat = createExplosionFlashMaterial();

    this.puffMesh = new THREE.InstancedMesh(this.puffGeo, this.puffMat, MAX_SMOKE_PUFFS);
    this.puffMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.puffMesh.frustumCulled = false;
    this.puffMesh.count = 0;
    this.puffMesh.renderOrder = 5;
    this.puffMesh.setColorAt(0, COLOR_SOOT_BLACK);
    if (this.puffMesh.instanceColor !== null) {
      this.puffMesh.instanceColor.setUsage(THREE.DynamicDrawUsage);
    }

    this.flashMesh = new THREE.InstancedMesh(this.flashGeo, this.flashMat, MAX_CORE_FLASHES);
    this.flashMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.flashMesh.frustumCulled = false;
    this.flashMesh.count = 0;
    this.flashMesh.renderOrder = 6;

    scene.add(this.puffMesh);
    scene.add(this.flashMesh);
  }

  public triggerWreckPlume(
    x: number,
    y: number,
    z: number,
    behavior: EnemyBehavior,
  ): void {
    this.pool.triggerMushroomExplosion(
      x,
      y,
      z,
      behavior === EnemyBehavior.GiantWalker,
      behavior === EnemyBehavior.AirInterceptor,
    );
  }

  public triggerDamageSmoke(
    x: number,
    y: number,
    z: number,
    healthRemaining: number,
    maxHealth: number,
  ): void {
    if (healthRemaining > maxHealth * 0.55) return;
    this.pool.spawnFlash(x, y, z, 4.4, 0.22, 0.35);
    for (let i = 0; i < 4; i++) {
      this.pool.spawnPuff(
        x + (this.pool.nextRandom() - 0.5) * 2.4,
        y + this.pool.nextRandom() * 1.6,
        z + (this.pool.nextRandom() - 0.5) * 2.4,
        1.9 + this.pool.nextRandom() * 1.3,
        8 + this.pool.nextRandom() * 6,
        7.0,
        2.3 + this.pool.nextRandom() * 1.2,
        i === 0 ? 0.35 : 0,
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
    if (dt <= 0) return;
    if (enemies !== undefined) {
      this.emitDamagedWalkerSmoke(dt, enemies);
    }
    this.pool.stepEmitters(dt, terrain, originX, originZ);
    this.stepPuffs(dt);
    this.stepFlashes(dt);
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

  private emitDamagedWalkerSmoke(dt: number, enemies: readonly EnemyUnit[]): void {
    for (let i = 0; i < enemies.length && i < this.walkerSmokeTimers.length; i++) {
      const e = enemies[i];
      if (!e.active || e.behavior !== EnemyBehavior.GiantWalker) continue;
      if (e.health > e.maxHealth * WALKER_CONFIG.smokeHpRatio) continue;

      this.walkerSmokeTimers[i] -= dt;
      if (this.walkerSmokeTimers[i] <= 0) {
        this.walkerSmokeTimers[i] = 0.15;
        this.pool.spawnPuff(
          e.position.x + (this.pool.nextRandom() - 0.5) * 6.5,
          e.position.y + 3.2,
          e.position.z + (this.pool.nextRandom() - 0.5) * 6.5,
          3.4 + this.pool.nextRandom() * 2.1,
          14 + this.pool.nextRandom() * 6,
          8.2,
          4.6 + this.pool.nextRandom() * 1.4,
          this.pool.nextRandom() < 0.22 ? 0.38 : 0,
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
      const dragFactor = Math.exp(-p.drag * dt);
      p.vx = lerp(2.2, p.vx, dragFactor);
      p.vz = lerp(-1.2, p.vz, dragFactor);
      p.vy = lerp(p.vy, p.targetRise, 1 - Math.exp(-1.3 * dt));

      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      p.spinAngle += p.spinSpeed * dt;

      const scaleMult =
        lifeT < 0.14
          ? lerp(0.45, 1.05, lifeT / 0.14)
          : lerp(1.05, 2.15, (lifeT - 0.14) / 0.86);

      SCRATCH_POS.set(p.x, p.y, p.z);
      SCRATCH_SCALE.setScalar(p.baseScale * scaleMult);
      SCRATCH_MAT.compose(SCRATCH_POS, SCRATCH_QUAT, SCRATCH_SCALE);
      this.puffMesh.setMatrixAt(activeCount, SCRATCH_MAT);

      SCRATCH_COLOR.copy(COLOR_SOOT_BLACK).lerp(COLOR_CHARCOAL_ASH, lifeT * 0.72);
      this.puffMesh.setColorAt(activeCount, SCRATCH_COLOR);

      const emberMix =
        p.emberDuration > 0 ? clamp(1 - p.age / p.emberDuration, 0, 1) : 0;
      const baseIdx = activeCount * 4;
      this.puffData[baseIdx] = lifeT;
      this.puffData[baseIdx + 1] = p.spinAngle;
      this.puffData[baseIdx + 2] = p.seed;
      this.puffData[baseIdx + 3] = emberMix;
      activeCount++;
    }

    this.puffMesh.count = activeCount;
    if (activeCount > 0) {
      this.puffMesh.instanceMatrix.needsUpdate = true;
      if (this.puffMesh.instanceColor !== null) {
        this.puffMesh.instanceColor.needsUpdate = true;
      }
      this.puffDataAttr.needsUpdate = true;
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
      const radius = lerp(2.0, f.maxRadius, 1 - Math.pow(1 - t, 2.2));
      SCRATCH_POS.set(f.x, f.y, f.z);
      SCRATCH_SCALE.setScalar(radius);
      SCRATCH_MAT.compose(SCRATCH_POS, SCRATCH_QUAT, SCRATCH_SCALE);
      this.flashMesh.setMatrixAt(activeCount, SCRATCH_MAT);

      const baseIdx = activeCount * 2;
      this.flashData[baseIdx] = t;
      this.flashData[baseIdx + 1] = f.shockStrength;
      activeCount++;
    }

    this.flashMesh.count = activeCount;
    if (activeCount > 0) {
      this.flashMesh.instanceMatrix.needsUpdate = true;
      this.flashDataAttr.needsUpdate = true;
    }
  }
}
