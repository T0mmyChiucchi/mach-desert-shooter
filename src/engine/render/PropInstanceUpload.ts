import * as THREE from 'three';
import { createPropPlacement, type PropPlacement } from '../../domain/world/ChunkPropGenerator.ts';

const SCRATCH_DUMMY = new THREE.Object3D();
const SCRATCH_SHADOW_DUMMY = new THREE.Object3D();
const SCRATCH_COLOR = new THREE.Color();
const UP_AXIS = new THREE.Vector3(0, 1, 0);
const SCRATCH_NORMAL_VEC = new THREE.Vector3();
const SCRATCH_QUAT_ALIGN = new THREE.Quaternion();
const SCRATCH_QUAT_YAW = new THREE.Quaternion();

// Subtle warm multipliers preserving baked burnt-orange terracotta & warm-sienna strata
export const MESA_TINTS: readonly number[] = [0xffffff, 0xffece0, 0xf8e5d8, 0xffe0cc];

// Pale sun-bleached sandstone, terracotta, and dark espresso-brown boulder & pebble variants
export const BOULDER_TINTS: readonly number[] = [
  0xc9a276,
  0xd7b488,
  0xb6532c,
  0xcc6032,
  0x4a2f20,
  0x6d3b24,
];

export const PEBBLE_TINTS: readonly number[] = [
  0xc9a276,
  0xd7b488,
  0xb6532c,
  0x9b4827,
  0x4a2f20,
  0x623b26,
];

export function initPlacementPool(pool: PropPlacement[], count: number): void {
  for (let i = 0; i < count; i++) {
    pool.push(createPropPlacement());
  }
}

export function createPropInstancedMesh(
  geo: THREE.BufferGeometry,
  mat: THREE.Material,
  capacity: number,
  scene: THREE.Scene,
  withColor: boolean,
): THREE.InstancedMesh {
  const mesh = new THREE.InstancedMesh(geo, mat, capacity);
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  mesh.frustumCulled = false;
  mesh.count = 0;
  if (withColor) {
    mesh.setColorAt(0, SCRATCH_COLOR.setHex(0xffffff));
    if (mesh.instanceColor !== null) {
      mesh.instanceColor.setUsage(THREE.DynamicDrawUsage);
    }
  }
  scene.add(mesh);
  return mesh;
}

export function uploadPropInstances(
  mesh: THREE.InstancedMesh,
  data: readonly PropPlacement[],
  palette: readonly number[],
  originX: number,
  originZ: number,
): void {
  let activeCount = 0;
  for (let i = 0; i < data.length; i++) {
    const p = data[i];
    if (!p.active) continue;

    SCRATCH_DUMMY.position.set(p.worldX - originX, p.worldY, p.worldZ - originZ);
    SCRATCH_DUMMY.rotation.set(p.tiltX, p.yaw, p.tiltZ, 'YXZ');
    SCRATCH_DUMMY.scale.set(p.scaleX, p.scaleY, p.scaleZ);
    SCRATCH_DUMMY.updateMatrix();
    mesh.setMatrixAt(activeCount, SCRATCH_DUMMY.matrix);

    SCRATCH_COLOR.setHex(palette[p.tintIndex % palette.length]);
    mesh.setColorAt(activeCount, SCRATCH_COLOR);
    activeCount++;
  }

  mesh.count = activeCount;
  if (activeCount > 0) {
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor !== null) {
      mesh.instanceColor.needsUpdate = true;
    }
  }
}

export function uploadBoulderShadows(
  mesh: THREE.InstancedMesh,
  bouldersData: readonly PropPlacement[],
  originX: number,
  originZ: number,
): void {
  let activeCount = 0;
  for (let i = 0; i < bouldersData.length; i++) {
    const p = bouldersData[i];
    if (!p.active) continue;

    SCRATCH_NORMAL_VEC.set(p.normalX, p.normalY, p.normalZ).normalize();
    SCRATCH_QUAT_ALIGN.setFromUnitVectors(UP_AXIS, SCRATCH_NORMAL_VEC);
    SCRATCH_QUAT_YAW.setFromAxisAngle(UP_AXIS, p.yaw);
    SCRATCH_QUAT_ALIGN.multiply(SCRATCH_QUAT_YAW);

    const sunShiftX = -0.18 * p.scaleX;
    const sunShiftZ = 0.22 * p.scaleZ;
    const slopeDy =
      -(sunShiftX * SCRATCH_NORMAL_VEC.x + sunShiftZ * SCRATCH_NORMAL_VEC.z) /
      Math.max(SCRATCH_NORMAL_VEC.y, 0.35);

    SCRATCH_SHADOW_DUMMY.position.set(
      p.worldX - originX + SCRATCH_NORMAL_VEC.x * 0.09 + sunShiftX,
      p.worldY + slopeDy + SCRATCH_NORMAL_VEC.y * 0.09,
      p.worldZ - originZ + SCRATCH_NORMAL_VEC.z * 0.09 + sunShiftZ,
    );
    SCRATCH_SHADOW_DUMMY.quaternion.copy(SCRATCH_QUAT_ALIGN);
    SCRATCH_SHADOW_DUMMY.scale.set(p.scaleX * 2.85, 1, p.scaleZ * 2.85);
    SCRATCH_SHADOW_DUMMY.updateMatrix();
    mesh.setMatrixAt(activeCount, SCRATCH_SHADOW_DUMMY.matrix);
    activeCount++;
  }

  mesh.count = activeCount;
  if (activeCount > 0) {
    mesh.instanceMatrix.needsUpdate = true;
  }
}
