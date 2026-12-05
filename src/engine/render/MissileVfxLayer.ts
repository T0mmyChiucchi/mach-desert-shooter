import * as THREE from 'three';
import type { HomingMissile } from '../../domain/entities/WeaponLoadout.ts';
import {
  buildMissilePlumeGeometry,
  buildMissileWarheadGeometry,
} from './CombatMeshBuilders.ts';

const SCRATCH_DUMMY = new THREE.Object3D();
const SCRATCH_EULER = new THREE.Euler(0, 0, 0, 'YXZ');
const SCRATCH_OFFSET = new THREE.Vector3();

/**
 * Instanced renderer for homing missile warheads and bright golden-white additive
 * thruster plumes (2 draw calls total, zero per-frame allocations).
 */
export class MissileVfxLayer {
  private readonly warheadMesh: THREE.InstancedMesh;
  private readonly plumeMesh: THREE.InstancedMesh;
  private readonly warheadGeo: THREE.BufferGeometry;
  private readonly plumeGeo: THREE.BufferGeometry;
  private readonly warheadMat: THREE.MeshStandardMaterial;
  private readonly plumeMat: THREE.MeshBasicMaterial;

  constructor(scene: THREE.Scene, maxMissiles: number) {
    this.warheadGeo = buildMissileWarheadGeometry();
    this.plumeGeo = buildMissilePlumeGeometry();

    this.warheadMat = new THREE.MeshStandardMaterial({
      color: 0xf4efe4,
      emissive: 0xffa42e,
      emissiveIntensity: 0.55,
      flatShading: true,
      roughness: 0.35,
      metalness: 0.48,
    });
    this.plumeMat = new THREE.MeshBasicMaterial({
      color: 0xfff0b0,
      transparent: true,
      opacity: 0.9,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      fog: false,
    });

    this.warheadMesh = createInstanced(this.warheadGeo, this.warheadMat, maxMissiles, scene);
    this.plumeMesh = createInstanced(this.plumeGeo, this.plumeMat, maxMissiles, scene);
  }

  public sync(missiles: readonly HomingMissile[]): void {
    let activeCount = 0;
    for (let i = 0; i < missiles.length; i++) {
      const m = missiles[i];
      if (!m.active) continue;

      SCRATCH_DUMMY.position.set(m.position.x, m.position.y, m.position.z);
      SCRATCH_EULER.set(m.pitch, m.yaw, 0, 'YXZ');
      SCRATCH_DUMMY.quaternion.setFromEuler(SCRATCH_EULER);
      SCRATCH_DUMMY.scale.set(1, 1, 1);
      SCRATCH_DUMMY.updateMatrix();
      this.warheadMesh.setMatrixAt(activeCount, SCRATCH_DUMMY.matrix);

      SCRATCH_OFFSET.set(0, 0, 1.55).applyQuaternion(SCRATCH_DUMMY.quaternion);
      SCRATCH_DUMMY.position.set(
        m.position.x + SCRATCH_OFFSET.x,
        m.position.y + SCRATCH_OFFSET.y,
        m.position.z + SCRATCH_OFFSET.z,
      );
      const plumeLen = 8.6 + Math.sin(m.age * 48) * 1.6;
      SCRATCH_DUMMY.scale.set(1, 1, plumeLen);
      SCRATCH_DUMMY.updateMatrix();
      this.plumeMesh.setMatrixAt(activeCount, SCRATCH_DUMMY.matrix);
      activeCount++;
    }

    this.warheadMesh.count = activeCount;
    this.plumeMesh.count = activeCount;
    if (activeCount > 0) {
      this.warheadMesh.instanceMatrix.needsUpdate = true;
      this.plumeMesh.instanceMatrix.needsUpdate = true;
    }
  }

  public dispose(): void {
    this.warheadMesh.removeFromParent();
    this.plumeMesh.removeFromParent();
    this.warheadMesh.dispose();
    this.plumeMesh.dispose();
    this.warheadGeo.dispose();
    this.plumeGeo.dispose();
    this.warheadMat.dispose();
    this.plumeMat.dispose();
  }
}

function createInstanced(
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
