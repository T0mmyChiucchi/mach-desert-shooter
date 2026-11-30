import * as THREE from 'three';
import {
  ARCHES_PER_CHUNK,
  createPropPlacement,
  populateChunkProps,
  SPIRES_PER_CHUNK,
  type PropPlacement,
} from '../../domain/world/ChunkPropGenerator.ts';
import type { TerrainHeightField } from '../../domain/world/TerrainHeightField.ts';
import { mergePartsAndDispose } from './GeometryUtils.ts';
import { TOTAL_CHUNKS } from './TerrainChunkManager.ts';

const TOTAL_SPIRES = TOTAL_CHUNKS * SPIRES_PER_CHUNK;
const TOTAL_ARCHES = TOTAL_CHUNKS * ARCHES_PER_CHUNK;
const SCRATCH_DUMMY = new THREE.Object3D();

/**
 * Renders desert rock spires and canyon arches using two global InstancedMeshes
 * (2 draw calls total) synchronized with chunk recycling and FloatingOrigin shifts.
 */
export class PropInstanceManager {
  private readonly spiresData: PropPlacement[] = [];
  private readonly archesData: PropPlacement[] = [];
  private readonly spireMesh: THREE.InstancedMesh;
  private readonly archMesh: THREE.InstancedMesh;
  private readonly spireGeo: THREE.BufferGeometry;
  private readonly archGeo: THREE.BufferGeometry;
  private readonly spireMat: THREE.MeshStandardMaterial;
  private readonly archMat: THREE.MeshStandardMaterial;
  private dirty = false;

  constructor(scene: THREE.Scene) {
    for (let i = 0; i < TOTAL_SPIRES; i++) {
      this.spiresData.push(createPropPlacement());
    }
    for (let i = 0; i < TOTAL_ARCHES; i++) {
      this.archesData.push(createPropPlacement());
    }

    this.spireGeo = buildRockSpireGeometry();
    this.archGeo = buildCanyonArchGeometry();

    this.spireMat = new THREE.MeshStandardMaterial({
      color: 0xb96c3f,
      flatShading: true,
      roughness: 0.92,
      metalness: 0.04,
    });
    this.archMat = new THREE.MeshStandardMaterial({
      color: 0xc27747,
      flatShading: true,
      roughness: 0.9,
      metalness: 0.04,
    });

    this.spireMesh = new THREE.InstancedMesh(this.spireGeo, this.spireMat, TOTAL_SPIRES);
    this.spireMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.spireMesh.frustumCulled = false;

    this.archMesh = new THREE.InstancedMesh(this.archGeo, this.archMat, TOTAL_ARCHES);
    this.archMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.archMesh.frustumCulled = false;

    scene.add(this.spireMesh);
    scene.add(this.archMesh);
  }

  public rebuildChunkSlot(
    slotIndex: number,
    chunkIx: number,
    chunkIz: number,
    terrain: TerrainHeightField,
  ): void {
    populateChunkProps(
      chunkIx,
      chunkIz,
      terrain,
      this.spiresData,
      slotIndex * SPIRES_PER_CHUNK,
      this.archesData,
      slotIndex * ARCHES_PER_CHUNK,
    );
    this.dirty = true;
  }

  public markDirty(): void {
    this.dirty = true;
  }

  public flushIfDirty(originX: number, originZ: number): void {
    if (!this.dirty) return;
    this.dirty = false;
    this.uploadInstances(this.spireMesh, this.spiresData, originX, originZ);
    this.uploadInstances(this.archMesh, this.archesData, originX, originZ);
  }

  public dispose(): void {
    this.spireMesh.removeFromParent();
    this.archMesh.removeFromParent();
    this.spireMesh.dispose();
    this.archMesh.dispose();
    this.spireGeo.dispose();
    this.archGeo.dispose();
    this.spireMat.dispose();
    this.archMat.dispose();
  }

  private uploadInstances(
    mesh: THREE.InstancedMesh,
    data: readonly PropPlacement[],
    originX: number,
    originZ: number,
  ): void {
    for (let i = 0; i < data.length; i++) {
      const p = data[i];
      if (!p.active) {
        SCRATCH_DUMMY.position.set(0, -1000, 0);
        SCRATCH_DUMMY.scale.set(0, 0, 0);
        SCRATCH_DUMMY.rotation.set(0, 0, 0);
      } else {
        SCRATCH_DUMMY.position.set(p.worldX - originX, p.worldY, p.worldZ - originZ);
        SCRATCH_DUMMY.rotation.set(0, p.yaw, 0);
        SCRATCH_DUMMY.scale.set(p.scaleX, p.scaleY, p.scaleZ);
      }
      SCRATCH_DUMMY.updateMatrix();
      mesh.setMatrixAt(i, SCRATCH_DUMMY.matrix);
    }
    mesh.instanceMatrix.needsUpdate = true;
  }
}

function buildRockSpireGeometry(): THREE.BufferGeometry {
  const base = new THREE.CylinderGeometry(3.1, 6.2, 10, 6);
  base.translate(0, 5, 0);

  const mid = new THREE.CylinderGeometry(1.7, 3.3, 9, 6);
  mid.rotateY(0.42);
  mid.translate(0.4, 13.5, -0.3);

  const tip = new THREE.ConeGeometry(1.7, 7, 5);
  tip.rotateZ(0.08);
  tip.translate(0.6, 20.5, -0.3);

  return mergePartsAndDispose([base, mid, tip]);
}

function buildCanyonArchGeometry(): THREE.BufferGeometry {
  // Wide open span (~34m wide, ~23m clear height) for high-speed fly-throughs
  const leftBase = new THREE.BoxGeometry(8, 18, 9);
  leftBase.rotateZ(-0.14);
  leftBase.translate(-17, 9, 0);

  const rightBase = new THREE.BoxGeometry(8, 18, 9);
  rightBase.rotateZ(0.14);
  rightBase.translate(17, 9, 0);

  const leftShoulder = new THREE.BoxGeometry(13, 6.5, 8);
  leftShoulder.rotateZ(0.32);
  leftShoulder.translate(-10.5, 20.5, 0);

  const rightShoulder = new THREE.BoxGeometry(13, 6.5, 8);
  rightShoulder.rotateZ(-0.32);
  rightShoulder.translate(10.5, 20.5, 0);

  const keystone = new THREE.BoxGeometry(14, 6, 7.5);
  keystone.translate(0, 23.5, 0);

  return mergePartsAndDispose([
    leftBase,
    rightBase,
    leftShoulder,
    rightShoulder,
    keystone,
  ]);
}
