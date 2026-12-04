import * as THREE from 'three';
import {
  ARCHES_PER_CHUNK,
  BUTTES_PER_CHUNK,
  createPropPlacement,
  MESAS_PER_CHUNK,
  OUTCROPS_PER_CHUNK,
  PEBBLES_PER_CHUNK,
  populateChunkProps,
  type ChunkPropTargets,
  type PropPlacement,
} from '../../domain/world/ChunkPropGenerator.ts';
import type { TerrainHeightField } from '../../domain/world/TerrainHeightField.ts';
import {
  buildButteGeometry,
  buildDesertPebbleGeometry,
  buildMesaGeometry,
  buildOutcropGeometry,
  buildSandstoneArchGeometry,
} from './DesertPropGeometries.ts';
import { TOTAL_CHUNKS } from './TerrainChunkManager.ts';

const TOTAL_MESAS = TOTAL_CHUNKS * MESAS_PER_CHUNK;
const TOTAL_BUTTES = TOTAL_CHUNKS * BUTTES_PER_CHUNK;
const TOTAL_OUTCROPS = TOTAL_CHUNKS * OUTCROPS_PER_CHUNK;
const TOTAL_ARCHES = TOTAL_CHUNKS * ARCHES_PER_CHUNK;
const TOTAL_PEBBLES = TOTAL_CHUNKS * PEBBLES_PER_CHUNK;

const SCRATCH_DUMMY = new THREE.Object3D();
const SCRATCH_COLOR = new THREE.Color();

// Subtle per-instance rock tint multipliers over baked sandstone stratification
const MESA_TINTS: readonly number[] = [0xffffff, 0xf6e6dc, 0xffeae0, 0xedd8ce];

// Distinct dark-brown & terracotta ground stone colors against golden-ochre sand
const PEBBLE_TINTS: readonly number[] = [
  0x523422,
  0x6b3e26,
  0x844729,
  0x9a4d2c,
  0x5d3d2c,
  0xab5833,
];

/**
 * Renders Monument Valley flat-topped mesas, stepped buttes, foreground sandstone outcrops,
 * canyon arches, and dense ground pebbles across 5x5 chunks in 5 InstancedMesh draw calls.
 */
export class PropInstanceManager {
  private readonly mesasData: PropPlacement[] = [];
  private readonly buttesData: PropPlacement[] = [];
  private readonly outcropsData: PropPlacement[] = [];
  private readonly archesData: PropPlacement[] = [];
  private readonly pebblesData: PropPlacement[] = [];

  private readonly mesaMesh: THREE.InstancedMesh;
  private readonly butteMesh: THREE.InstancedMesh;
  private readonly outcropMesh: THREE.InstancedMesh;
  private readonly archMesh: THREE.InstancedMesh;
  private readonly pebbleMesh: THREE.InstancedMesh;

  private readonly mesaGeo: THREE.BufferGeometry;
  private readonly butteGeo: THREE.BufferGeometry;
  private readonly outcropGeo: THREE.BufferGeometry;
  private readonly archGeo: THREE.BufferGeometry;
  private readonly pebbleGeo: THREE.BufferGeometry;

  private readonly rockMat: THREE.MeshStandardMaterial;
  private readonly pebbleMat: THREE.MeshStandardMaterial;
  private readonly targets: ChunkPropTargets;
  private dirty = false;

  constructor(scene: THREE.Scene) {
    initPlacementPool(this.mesasData, TOTAL_MESAS);
    initPlacementPool(this.buttesData, TOTAL_BUTTES);
    initPlacementPool(this.outcropsData, TOTAL_OUTCROPS);
    initPlacementPool(this.archesData, TOTAL_ARCHES);
    initPlacementPool(this.pebblesData, TOTAL_PEBBLES);

    this.targets = {
      mesas: this.mesasData,
      mesaOffset: 0,
      buttes: this.buttesData,
      butteOffset: 0,
      outcrops: this.outcropsData,
      outcropOffset: 0,
      arches: this.archesData,
      archOffset: 0,
      pebbles: this.pebblesData,
      pebbleOffset: 0,
    };

    this.mesaGeo = buildMesaGeometry();
    this.butteGeo = buildButteGeometry();
    this.outcropGeo = buildOutcropGeometry();
    this.archGeo = buildSandstoneArchGeometry();
    this.pebbleGeo = buildDesertPebbleGeometry();

    this.rockMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      vertexColors: true,
      flatShading: true,
      roughness: 0.92,
      metalness: 0.03,
    });
    this.pebbleMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      flatShading: true,
      roughness: 0.94,
      metalness: 0.03,
    });

    this.mesaMesh = createPropInstancedMesh(this.mesaGeo, this.rockMat, TOTAL_MESAS, scene);
    this.butteMesh = createPropInstancedMesh(this.butteGeo, this.rockMat, TOTAL_BUTTES, scene);
    this.outcropMesh = createPropInstancedMesh(
      this.outcropGeo,
      this.rockMat,
      TOTAL_OUTCROPS,
      scene,
    );
    this.archMesh = createPropInstancedMesh(this.archGeo, this.rockMat, TOTAL_ARCHES, scene);
    this.pebbleMesh = createPropInstancedMesh(
      this.pebbleGeo,
      this.pebbleMat,
      TOTAL_PEBBLES,
      scene,
    );
  }

  public rebuildChunkSlot(
    slotIndex: number,
    chunkIx: number,
    chunkIz: number,
    terrain: TerrainHeightField,
  ): void {
    this.targets.mesaOffset = slotIndex * MESAS_PER_CHUNK;
    this.targets.butteOffset = slotIndex * BUTTES_PER_CHUNK;
    this.targets.outcropOffset = slotIndex * OUTCROPS_PER_CHUNK;
    this.targets.archOffset = slotIndex * ARCHES_PER_CHUNK;
    this.targets.pebbleOffset = slotIndex * PEBBLES_PER_CHUNK;

    populateChunkProps(chunkIx, chunkIz, terrain, this.targets);
    this.dirty = true;
  }

  public markDirty(): void {
    this.dirty = true;
  }

  public flushIfDirty(originX: number, originZ: number): void {
    if (!this.dirty) return;
    this.dirty = false;
    this.uploadInstances(this.mesaMesh, this.mesasData, MESA_TINTS, originX, originZ);
    this.uploadInstances(this.butteMesh, this.buttesData, MESA_TINTS, originX, originZ);
    this.uploadInstances(this.outcropMesh, this.outcropsData, MESA_TINTS, originX, originZ);
    this.uploadInstances(this.archMesh, this.archesData, MESA_TINTS, originX, originZ);
    this.uploadInstances(this.pebbleMesh, this.pebblesData, PEBBLE_TINTS, originX, originZ);
  }

  public dispose(): void {
    this.mesaMesh.removeFromParent();
    this.butteMesh.removeFromParent();
    this.outcropMesh.removeFromParent();
    this.archMesh.removeFromParent();
    this.pebbleMesh.removeFromParent();

    this.mesaMesh.dispose();
    this.butteMesh.dispose();
    this.outcropMesh.dispose();
    this.archMesh.dispose();
    this.pebbleMesh.dispose();

    this.mesaGeo.dispose();
    this.butteGeo.dispose();
    this.outcropGeo.dispose();
    this.archGeo.dispose();
    this.pebbleGeo.dispose();

    this.rockMat.dispose();
    this.pebbleMat.dispose();
  }

  private uploadInstances(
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
}

function initPlacementPool(pool: PropPlacement[], count: number): void {
  for (let i = 0; i < count; i++) {
    pool.push(createPropPlacement());
  }
}

function createPropInstancedMesh(
  geo: THREE.BufferGeometry,
  mat: THREE.Material,
  capacity: number,
  scene: THREE.Scene,
): THREE.InstancedMesh {
  const mesh = new THREE.InstancedMesh(geo, mat, capacity);
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  mesh.frustumCulled = false;
  mesh.count = 0;
  mesh.setColorAt(0, SCRATCH_COLOR.setHex(0xffffff));
  if (mesh.instanceColor !== null) {
    mesh.instanceColor.setUsage(THREE.DynamicDrawUsage);
  }
  scene.add(mesh);
  return mesh;
}
