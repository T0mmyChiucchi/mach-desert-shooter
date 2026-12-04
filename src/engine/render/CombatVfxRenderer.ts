import * as THREE from 'three';
import type { EnemyUnit } from '../../domain/entities/EnemyUnit.ts';
import { EnemyBehavior } from '../../domain/entities/Faction.ts';
import type { Particle } from '../../domain/entities/Particle.ts';
import type { Projectile } from '../../domain/entities/Projectile.ts';
import { mergePartsAndDispose } from './GeometryUtils.ts';

const SCRATCH_DUMMY = new THREE.Object3D();
const SCRATCH_EULER = new THREE.Euler(0, 0, 0, 'YXZ');
const SCRATCH_COLOR = new THREE.Color();

/**
 * Instanced renderer for player twin lasers, enemy plasma bolts, Raider AirInterceptors,
 * Raider GroundCrawlers, and low-poly explosion debris shards (5 draw calls total).
 */
export class CombatVfxRenderer {
  private readonly playerBoltsMesh: THREE.InstancedMesh;
  private readonly enemyBoltsMesh: THREE.InstancedMesh;
  private readonly airEnemyMesh: THREE.InstancedMesh;
  private readonly groundEnemyMesh: THREE.InstancedMesh;
  private readonly particleMesh: THREE.InstancedMesh;

  private readonly boltGeo: THREE.BufferGeometry;
  private readonly airEnemyGeo: THREE.BufferGeometry;
  private readonly groundEnemyGeo: THREE.BufferGeometry;
  private readonly particleGeo: THREE.BufferGeometry;

  private readonly playerBoltMat: THREE.MeshBasicMaterial;
  private readonly enemyBoltMat: THREE.MeshBasicMaterial;
  private readonly airEnemyMat: THREE.MeshStandardMaterial;
  private readonly groundEnemyMat: THREE.MeshStandardMaterial;
  private readonly particleMat: THREE.MeshBasicMaterial;

  constructor(
    scene: THREE.Scene,
    maxPlayerBolts: number,
    maxEnemyBolts: number,
    maxEnemies: number,
    maxParticles: number,
  ) {
    this.boltGeo = new THREE.BoxGeometry(0.45, 0.45, 7.5);
    this.airEnemyGeo = buildAirInterceptorGeometry();
    this.groundEnemyGeo = buildGroundCrawlerGeometry();
    this.particleGeo = new THREE.TetrahedronGeometry(0.95, 0);

    this.playerBoltMat = new THREE.MeshBasicMaterial({ color: 0x56f5ff });
    this.enemyBoltMat = new THREE.MeshBasicMaterial({ color: 0xff5226 });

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

    this.playerBoltsMesh = createDynamicInstanced(
      this.boltGeo,
      this.playerBoltMat,
      maxPlayerBolts,
      scene,
    );
    this.enemyBoltsMesh = createDynamicInstanced(
      this.boltGeo,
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

    // Pre-initialize instanceColor attribute on particleMesh before first draw
    this.particleMesh.setColorAt(0, SCRATCH_COLOR.setHex(0xff8a3d));
    if (this.particleMesh.instanceColor !== null) {
      this.particleMesh.instanceColor.setUsage(THREE.DynamicDrawUsage);
    }
  }

  public sync(
    playerBolts: readonly Projectile[],
    enemyBolts: readonly Projectile[],
    enemies: readonly EnemyUnit[],
    particles: readonly Particle[],
  ): void {
    this.syncBolts(this.playerBoltsMesh, playerBolts);
    this.syncBolts(this.enemyBoltsMesh, enemyBolts);
    this.syncEnemies(enemies);
    this.syncParticles(particles);
  }

  public dispose(): void {
    this.playerBoltsMesh.removeFromParent();
    this.enemyBoltsMesh.removeFromParent();
    this.airEnemyMesh.removeFromParent();
    this.groundEnemyMesh.removeFromParent();
    this.particleMesh.removeFromParent();

    this.playerBoltsMesh.dispose();
    this.enemyBoltsMesh.dispose();
    this.airEnemyMesh.dispose();
    this.groundEnemyMesh.dispose();
    this.particleMesh.dispose();

    this.boltGeo.dispose();
    this.airEnemyGeo.dispose();
    this.groundEnemyGeo.dispose();
    this.particleGeo.dispose();

    this.playerBoltMat.dispose();
    this.enemyBoltMat.dispose();
    this.airEnemyMat.dispose();
    this.groundEnemyMat.dispose();
    this.particleMat.dispose();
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

function buildAirInterceptorGeometry(): THREE.BufferGeometry {
  const fuselage = new THREE.ConeGeometry(1.4, 7.6, 5);
  fuselage.rotateX(-Math.PI / 2);
  fuselage.scale(1.25, 0.55, 1);

  const wings = new THREE.BoxGeometry(8.4, 0.25, 2.2);
  wings.translate(0, 0, 1.0);

  const finLeft = new THREE.BoxGeometry(0.35, 1.9, 2.2);
  finLeft.rotateZ(0.35);
  finLeft.translate(-2.4, 0.7, 1.4);

  const finRight = new THREE.BoxGeometry(0.35, 1.9, 2.2);
  finRight.rotateZ(-0.35);
  finRight.translate(2.4, 0.7, 1.4);

  return mergePartsAndDispose([fuselage, wings, finLeft, finRight]);
}

function buildGroundCrawlerGeometry(): THREE.BufferGeometry {
  const hull = new THREE.BoxGeometry(4.4, 1.4, 7.6);
  hull.translate(0, 0, 0);

  const prow = new THREE.ConeGeometry(2.4, 3.2, 4);
  prow.rotateX(-Math.PI / 2);
  prow.rotateZ(Math.PI / 4);
  prow.scale(1.2, 0.5, 1);
  prow.translate(0, -0.1, -4.4);

  const turret = new THREE.BoxGeometry(2.1, 1.25, 2.5);
  turret.translate(0, 1.15, 0.6);

  return mergePartsAndDispose([hull, prow, turret]);
}
