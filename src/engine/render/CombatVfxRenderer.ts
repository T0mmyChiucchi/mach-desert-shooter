import * as THREE from 'three';
import type { EnemyUnit } from '../../domain/entities/EnemyUnit.ts';
import { EnemyBehavior } from '../../domain/entities/Faction.ts';
import type { Particle } from '../../domain/entities/Particle.ts';
import type { Projectile } from '../../domain/entities/Projectile.ts';
import type { HomingMissile } from '../../domain/entities/WeaponLoadout.ts';
import {
  buildAirInterceptorGeometry,
  buildGroundCrawlerGeometry,
} from './CombatMeshBuilders.ts';
import { FighterTrailLayer } from './FighterTrailLayer.ts';
import { MissileVfxLayer } from './MissileVfxLayer.ts';

const SCRATCH_DUMMY = new THREE.Object3D();
const SCRATCH_EULER = new THREE.Euler(0, 0, 0, 'YXZ');
const SCRATCH_COLOR = new THREE.Color();

/**
 * Instanced renderer for golden-orange kinetic tracers, homing missiles + thruster plumes,
 * darker red-orange enemy plasma bolts, Raider AirInterceptors/GroundCrawlers, and shards.
 */
export class CombatVfxRenderer {
  private readonly playerBoltsCoreMesh: THREE.InstancedMesh;
  private readonly playerBoltsGlowMesh: THREE.InstancedMesh;
  private readonly missilesLayer: MissileVfxLayer;
  private readonly fighterTrails: FighterTrailLayer;
  private readonly enemyBoltsMesh: THREE.InstancedMesh;
  private readonly airEnemyMesh: THREE.InstancedMesh;
  private readonly groundEnemyMesh: THREE.InstancedMesh;
  private readonly particleMesh: THREE.InstancedMesh;

  private readonly playerBoltCoreGeo: THREE.BufferGeometry;
  private readonly playerBoltGlowGeo: THREE.BufferGeometry;
  private readonly enemyBoltGeo: THREE.BufferGeometry;
  private readonly airEnemyGeo: THREE.BufferGeometry;
  private readonly groundEnemyGeo: THREE.BufferGeometry;
  private readonly particleGeo: THREE.BufferGeometry;

  private readonly playerBoltCoreMat: THREE.MeshBasicMaterial;
  private readonly playerBoltGlowMat: THREE.MeshBasicMaterial;
  private readonly enemyBoltMat: THREE.MeshBasicMaterial;
  private readonly airEnemyMat: THREE.MeshStandardMaterial;
  private readonly groundEnemyMat: THREE.MeshStandardMaterial;
  private readonly particleMat: THREE.MeshBasicMaterial;

  constructor(
    scene: THREE.Scene,
    maxPlayerBolts: number,
    maxPlayerMissiles: number,
    maxEnemyBolts: number,
    maxEnemies: number,
    maxParticles: number,
  ) {
    this.playerBoltCoreGeo = new THREE.BoxGeometry(0.36, 0.36, 9.6);
    this.playerBoltGlowGeo = new THREE.BoxGeometry(0.82, 0.82, 12.2);
    this.enemyBoltGeo = new THREE.BoxGeometry(0.46, 0.46, 7.4);
    this.airEnemyGeo = buildAirInterceptorGeometry();
    this.groundEnemyGeo = buildGroundCrawlerGeometry();
    this.particleGeo = new THREE.TetrahedronGeometry(0.95, 0);

    this.playerBoltCoreMat = new THREE.MeshBasicMaterial({ color: 0xffe875, fog: false });
    this.playerBoltGlowMat = new THREE.MeshBasicMaterial({
      color: 0xff8a18,
      transparent: true,
      opacity: 0.46,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      fog: false,
    });
    this.enemyBoltMat = new THREE.MeshBasicMaterial({ color: 0xff3f18 });

    this.airEnemyMat = new THREE.MeshStandardMaterial({
      color: 0x872f29,
      flatShading: true,
      roughness: 0.45,
      metalness: 0.38,
    });
    this.groundEnemyMat = new THREE.MeshStandardMaterial({
      color: 0x4f3e38,
      flatShading: true,
      roughness: 0.65,
      metalness: 0.3,
    });
    this.particleMat = new THREE.MeshBasicMaterial({ color: 0xffffff });

    this.playerBoltsCoreMesh = createDynamicInstanced(
      this.playerBoltCoreGeo,
      this.playerBoltCoreMat,
      maxPlayerBolts,
      scene,
    );
    this.playerBoltsGlowMesh = createDynamicInstanced(
      this.playerBoltGlowGeo,
      this.playerBoltGlowMat,
      maxPlayerBolts,
      scene,
    );
    this.missilesLayer = new MissileVfxLayer(scene, maxPlayerMissiles);
    this.fighterTrails = new FighterTrailLayer(scene, maxEnemies);
    this.enemyBoltsMesh = createDynamicInstanced(
      this.enemyBoltGeo,
      this.enemyBoltMat,
      maxEnemyBolts,
      scene,
    );
    this.airEnemyMesh = createDynamicInstanced(
      this.airEnemyGeo,
      this.airEnemyMat,
      maxEnemies,
      scene,
    );
    this.groundEnemyMesh = createDynamicInstanced(
      this.groundEnemyGeo,
      this.groundEnemyMat,
      maxEnemies,
      scene,
    );
    this.particleMesh = createDynamicInstanced(
      this.particleGeo,
      this.particleMat,
      maxParticles,
      scene,
    );

    this.particleMesh.setColorAt(0, SCRATCH_COLOR.setHex(0xff8a3d));
    if (this.particleMesh.instanceColor !== null) {
      this.particleMesh.instanceColor.setUsage(THREE.DynamicDrawUsage);
    }
  }

  public sync(
    playerBolts: readonly Projectile[],
    playerMissiles: readonly HomingMissile[],
    enemyBolts: readonly Projectile[],
    enemies: readonly EnemyUnit[],
    particles: readonly Particle[],
    dt = 1 / 60,
  ): void {
    this.syncPlayerTracers(playerBolts);
    this.missilesLayer.sync(playerMissiles);
    this.syncBolts(this.enemyBoltsMesh, enemyBolts);
    this.syncEnemies(enemies);
    this.fighterTrails.sync(enemies, dt);
    this.syncParticles(particles);
  }

  public shiftOrigin(dx: number, dz: number): void {
    this.fighterTrails.shiftOrigin(dx, dz);
  }

  public reset(): void {
    this.fighterTrails.reset();
  }

  public dispose(): void {
    const meshes = [
      this.playerBoltsCoreMesh,
      this.playerBoltsGlowMesh,
      this.enemyBoltsMesh,
      this.airEnemyMesh,
      this.groundEnemyMesh,
      this.particleMesh,
    ];
    for (let i = 0; i < meshes.length; i++) {
      meshes[i].removeFromParent();
      meshes[i].dispose();
    }
    this.missilesLayer.dispose();
    this.fighterTrails.dispose();

    this.playerBoltCoreGeo.dispose();
    this.playerBoltGlowGeo.dispose();
    this.enemyBoltGeo.dispose();
    this.airEnemyGeo.dispose();
    this.groundEnemyGeo.dispose();
    this.particleGeo.dispose();

    this.playerBoltCoreMat.dispose();
    this.playerBoltGlowMat.dispose();
    this.enemyBoltMat.dispose();
    this.airEnemyMat.dispose();
    this.groundEnemyMat.dispose();
    this.particleMat.dispose();
  }

  private syncPlayerTracers(bolts: readonly Projectile[]): void {
    let activeCount = 0;
    for (let i = 0; i < bolts.length; i++) {
      const b = bolts[i];
      if (!b.active) continue;

      SCRATCH_DUMMY.position.set(b.position.x, b.position.y, b.position.z);
      SCRATCH_EULER.set(b.pitch, b.yaw, 0, 'YXZ');
      SCRATCH_DUMMY.quaternion.setFromEuler(SCRATCH_EULER);
      SCRATCH_DUMMY.scale.set(1, 1, 1);
      SCRATCH_DUMMY.updateMatrix();
      this.playerBoltsCoreMesh.setMatrixAt(activeCount, SCRATCH_DUMMY.matrix);
      this.playerBoltsGlowMesh.setMatrixAt(activeCount, SCRATCH_DUMMY.matrix);
      activeCount++;
    }
    this.playerBoltsCoreMesh.count = activeCount;
    this.playerBoltsGlowMesh.count = activeCount;
    if (activeCount > 0) {
      this.playerBoltsCoreMesh.instanceMatrix.needsUpdate = true;
      this.playerBoltsGlowMesh.instanceMatrix.needsUpdate = true;
    }
  }

  private syncBolts(mesh: THREE.InstancedMesh, bolts: readonly Projectile[]): void {
    let activeCount = 0;
    for (let i = 0; i < bolts.length; i++) {
      const b = bolts[i];
      if (!b.active) continue;

      SCRATCH_DUMMY.position.set(b.position.x, b.position.y, b.position.z);
      SCRATCH_EULER.set(b.pitch, b.yaw, 0, 'YXZ');
      SCRATCH_DUMMY.quaternion.setFromEuler(SCRATCH_EULER);
      SCRATCH_DUMMY.scale.set(1, 1, 1);
      SCRATCH_DUMMY.updateMatrix();
      mesh.setMatrixAt(activeCount++, SCRATCH_DUMMY.matrix);
    }
    mesh.count = activeCount;
    if (activeCount > 0) {
      mesh.instanceMatrix.needsUpdate = true;
    }
  }

  private syncEnemies(enemies: readonly EnemyUnit[]): void {
    let airCount = 0;
    let groundCount = 0;

    for (let i = 0; i < enemies.length; i++) {
      const e = enemies[i];
      if (!e.active) continue;

      SCRATCH_DUMMY.position.set(e.position.x, e.position.y, e.position.z);
      SCRATCH_EULER.set(e.pitch, e.yaw, e.roll, 'YXZ');
      SCRATCH_DUMMY.quaternion.setFromEuler(SCRATCH_EULER);
      SCRATCH_DUMMY.scale.set(1, 1, 1);
      SCRATCH_DUMMY.updateMatrix();

      if (e.behavior === EnemyBehavior.AirInterceptor) {
        this.airEnemyMesh.setMatrixAt(airCount++, SCRATCH_DUMMY.matrix);
      } else if (e.behavior === EnemyBehavior.GroundCrawler) {
        this.groundEnemyMesh.setMatrixAt(groundCount++, SCRATCH_DUMMY.matrix);
      }
    }

    this.airEnemyMesh.count = airCount;
    if (airCount > 0) {
      this.airEnemyMesh.instanceMatrix.needsUpdate = true;
    }

    this.groundEnemyMesh.count = groundCount;
    if (groundCount > 0) {
      this.groundEnemyMesh.instanceMatrix.needsUpdate = true;
    }
  }

  private syncParticles(particles: readonly Particle[]): void {
    let activeCount = 0;
    for (let i = 0; i < particles.length; i++) {
      const p = particles[i];
      if (!p.active) continue;

      const lifeLeft = Math.max(0.05, 1 - p.age / p.maxAge);
      const s = p.scale * lifeLeft;

      SCRATCH_DUMMY.position.set(p.position.x, p.position.y, p.position.z);
      SCRATCH_DUMMY.rotation.set(p.rotX, p.rotY, 0);
      SCRATCH_DUMMY.scale.set(s, s, s);
      SCRATCH_DUMMY.updateMatrix();

      this.particleMesh.setMatrixAt(activeCount, SCRATCH_DUMMY.matrix);
      SCRATCH_COLOR.setHex(p.colorHex);
      this.particleMesh.setColorAt(activeCount, SCRATCH_COLOR);
      activeCount++;
    }

    this.particleMesh.count = activeCount;
    if (activeCount > 0) {
      this.particleMesh.instanceMatrix.needsUpdate = true;
      if (this.particleMesh.instanceColor !== null) {
        this.particleMesh.instanceColor.needsUpdate = true;
      }
    }
  }
}

function createDynamicInstanced(
  geo: THREE.BufferGeometry,
  mat: THREE.Material,
  capacity: number,
  scene: THREE.Scene,
): THREE.InstancedMesh {
  const mesh = new THREE.InstancedMesh(geo, mat, capacity);
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  mesh.frustumCulled = false;
  mesh.count = 0;
  scene.add(mesh);
  return mesh;
}
