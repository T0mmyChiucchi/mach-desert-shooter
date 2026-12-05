import * as THREE from 'three';
import {
  ARCHES_PER_CHUNK,
  BOULDERS_PER_CHUNK,
  BUTTES_PER_CHUNK,
  CANYON_RIDGES_PER_CHUNK,
  MESAS_PER_CHUNK,
  OUTCROPS_PER_CHUNK,
  PEBBLES_PER_CHUNK,
  populateChunkProps,
  type ChunkPropTargets,
  type PropPlacement,
} from '../../domain/world/ChunkPropGenerator.ts';
import type { TerrainHeightField } from '../../domain/world/TerrainHeightField.ts';
import { createBoulderContactShadowTexture } from './DesertProceduralTextures.ts';
import {
  buildButteGeometry,
  buildCanyonRidgeGeometry,
  buildMesaGeometry,
  buildOutcropGeometry,
  buildSandstoneArchGeometry,
} from './DesertPropGeometries.ts';
import {
  buildDesertPebbleGeometry,
  buildForegroundBoulderGeometry,
} from './DesertStoneGeometries.ts';
import {
  BOULDER_TINTS,
  createPropInstancedMesh,
  initPlacementPool,
  MESA_TINTS,
  PEBBLE_TINTS,
  uploadBoulderShadows,
  uploadPropInstances,
} from './PropInstanceUpload.ts';
import { TOTAL_CHUNKS } from './TerrainChunkManager.ts';

const TOTAL_MESAS = TOTAL_CHUNKS * MESAS_PER_CHUNK;
const TOTAL_BUTTES = TOTAL_CHUNKS * BUTTES_PER_CHUNK;
const TOTAL_CANYON_RIDGES = TOTAL_CHUNKS * CANYON_RIDGES_PER_CHUNK;
const TOTAL_OUTCROPS = TOTAL_CHUNKS * OUTCROPS_PER_CHUNK;
const TOTAL_ARCHES = TOTAL_CHUNKS * ARCHES_PER_CHUNK;
const TOTAL_BOULDERS = TOTAL_CHUNKS * BOULDERS_PER_CHUNK;
const TOTAL_PEBBLES = TOTAL_CHUNKS * PEBBLES_PER_CHUNK;

/**
 * Renders Monument Valley mesas, stepped buttes, jagged canyon ridges, sandstone outcrops,
 * arches, fractured foreground boulders with grounded contact shadows, and desert pebbles
 * across 5x5 chunks in 8 InstancedMesh draw calls.
 */
export class PropInstanceManager {
  private readonly mesasData: PropPlacement[] = [];
  private readonly buttesData: PropPlacement[] = [];
  private readonly canyonRidgesData: PropPlacement[] = [];
  private readonly outcropsData: PropPlacement[] = [];
  private readonly archesData: PropPlacement[] = [];
  private readonly bouldersData: PropPlacement[] = [];
  private readonly pebblesData: PropPlacement[] = [];

  private readonly mesaMesh: THREE.InstancedMesh;
  private readonly butteMesh: THREE.InstancedMesh;
  private readonly canyonRidgeMesh: THREE.InstancedMesh;
  private readonly outcropMesh: THREE.InstancedMesh;
  private readonly archMesh: THREE.InstancedMesh;
  private readonly boulderMesh: THREE.InstancedMesh;
  private readonly boulderShadowMesh: THREE.InstancedMesh;
  private readonly pebbleMesh: THREE.InstancedMesh;

  private readonly mesaGeo: THREE.BufferGeometry;
  private readonly butteGeo: THREE.BufferGeometry;
  private readonly canyonRidgeGeo: THREE.BufferGeometry;
  private readonly outcropGeo: THREE.BufferGeometry;
  private readonly archGeo: THREE.BufferGeometry;
  private readonly boulderGeo: THREE.BufferGeometry;
  private readonly boulderShadowGeo: THREE.BufferGeometry;
  private readonly pebbleGeo: THREE.BufferGeometry;

  private readonly rockMat: THREE.MeshStandardMaterial;
  private readonly boulderMat: THREE.MeshStandardMaterial;
  private readonly pebbleMat: THREE.MeshStandardMaterial;
  private readonly boulderShadowMat: THREE.MeshBasicMaterial;
  private readonly contactShadowTexture: THREE.DataTexture;

  private readonly targets: ChunkPropTargets;
  private dirty = false;

  constructor(scene: THREE.Scene) {
    initPlacementPool(this.mesasData, TOTAL_MESAS);
    initPlacementPool(this.buttesData, TOTAL_BUTTES);
    initPlacementPool(this.canyonRidgesData, TOTAL_CANYON_RIDGES);
    initPlacementPool(this.outcropsData, TOTAL_OUTCROPS);
    initPlacementPool(this.archesData, TOTAL_ARCHES);
    initPlacementPool(this.bouldersData, TOTAL_BOULDERS);
    initPlacementPool(this.pebblesData, TOTAL_PEBBLES);

    this.targets = {
      mesas: this.mesasData,
      mesaOffset: 0,
      buttes: this.buttesData,
      butteOffset: 0,
      canyonRidges: this.canyonRidgesData,
      canyonRidgeOffset: 0,
      outcrops: this.outcropsData,
      outcropOffset: 0,
      arches: this.archesData,
      archOffset: 0,
      boulders: this.bouldersData,
      boulderOffset: 0,
      pebbles: this.pebblesData,
      pebbleOffset: 0,
    };

    this.mesaGeo = buildMesaGeometry();
    this.butteGeo = buildButteGeometry();
    this.canyonRidgeGeo = buildCanyonRidgeGeometry();
    this.outcropGeo = buildOutcropGeometry();
    this.archGeo = buildSandstoneArchGeometry();
    this.boulderGeo = buildForegroundBoulderGeometry();
    this.pebbleGeo = buildDesertPebbleGeometry();

    this.boulderShadowGeo = new THREE.PlaneGeometry(1, 1, 1, 1);
    this.boulderShadowGeo.rotateX(-Math.PI / 2);
    this.contactShadowTexture = createBoulderContactShadowTexture();

    this.rockMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      vertexColors: true,
      flatShading: true,
      roughness: 0.9,
      metalness: 0.03,
    });
    this.boulderMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      vertexColors: true,
      flatShading: true,
      roughness: 0.92,
      metalness: 0.03,
    });
    this.pebbleMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      vertexColors: true,
      flatShading: true,
      roughness: 0.94,
      metalness: 0.03,
    });
    this.boulderShadowMat = new THREE.MeshBasicMaterial({
      color: 0x3b1e0d,
      map: this.contactShadowTexture,
      transparent: true,
      opacity: 0.65,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });

    this.mesaMesh = createPropInstancedMesh(this.mesaGeo, this.rockMat, TOTAL_MESAS, scene, true);
    this.butteMesh = createPropInstancedMesh(this.butteGeo, this.rockMat, TOTAL_BUTTES, scene, true);
    this.canyonRidgeMesh = createPropInstancedMesh(
      this.canyonRidgeGeo,
      this.rockMat,
      TOTAL_CANYON_RIDGES,
      scene,
      true,
    );
    this.outcropMesh = createPropInstancedMesh(this.outcropGeo, this.rockMat, TOTAL_OUTCROPS, scene, true);
    this.archMesh = createPropInstancedMesh(this.archGeo, this.rockMat, TOTAL_ARCHES, scene, true);
    this.boulderMesh = createPropInstancedMesh(this.boulderGeo, this.boulderMat, TOTAL_BOULDERS, scene, true);
    this.boulderShadowMesh = createPropInstancedMesh(
      this.boulderShadowGeo,
      this.boulderShadowMat,
      TOTAL_BOULDERS,
      scene,
      false,
    );
    this.pebbleMesh = createPropInstancedMesh(this.pebbleGeo, this.pebbleMat, TOTAL_PEBBLES, scene, true);
  }

  public rebuildChunkSlot(
    slotIndex: number,
    chunkIx: number,
    chunkIz: number,
    terrain: TerrainHeightField,
  ): void {
    this.targets.mesaOffset = slotIndex * MESAS_PER_CHUNK;
    this.targets.butteOffset = slotIndex * BUTTES_PER_CHUNK;
    this.targets.canyonRidgeOffset = slotIndex * CANYON_RIDGES_PER_CHUNK;
    this.targets.outcropOffset = slotIndex * OUTCROPS_PER_CHUNK;
    this.targets.archOffset = slotIndex * ARCHES_PER_CHUNK;
    this.targets.boulderOffset = slotIndex * BOULDERS_PER_CHUNK;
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
    uploadPropInstances(this.mesaMesh, this.mesasData, MESA_TINTS, originX, originZ);
    uploadPropInstances(this.butteMesh, this.buttesData, MESA_TINTS, originX, originZ);
    uploadPropInstances(this.canyonRidgeMesh, this.canyonRidgesData, MESA_TINTS, originX, originZ);
    uploadPropInstances(this.outcropMesh, this.outcropsData, MESA_TINTS, originX, originZ);
    uploadPropInstances(this.archMesh, this.archesData, MESA_TINTS, originX, originZ);
    uploadPropInstances(this.boulderMesh, this.bouldersData, BOULDER_TINTS, originX, originZ);
    uploadBoulderShadows(this.boulderShadowMesh, this.bouldersData, originX, originZ);
    uploadPropInstances(this.pebbleMesh, this.pebblesData, PEBBLE_TINTS, originX, originZ);
  }

  public dispose(): void {
    const meshes = [
      this.mesaMesh,
      this.butteMesh,
      this.canyonRidgeMesh,
      this.outcropMesh,
      this.archMesh,
      this.boulderMesh,
      this.boulderShadowMesh,
      this.pebbleMesh,
    ];
    for (let i = 0; i < meshes.length; i++) {
      meshes[i].removeFromParent();
      meshes[i].dispose();
    }

    this.mesaGeo.dispose();
    this.butteGeo.dispose();
    this.canyonRidgeGeo.dispose();
    this.outcropGeo.dispose();
    this.archGeo.dispose();
    this.boulderGeo.dispose();
    this.boulderShadowGeo.dispose();
    this.pebbleGeo.dispose();

    this.rockMat.dispose();
    this.boulderMat.dispose();
    this.pebbleMat.dispose();
    this.boulderShadowMat.dispose();
    this.contactShadowTexture.dispose();
  }
}
