import * as THREE from 'three';
import { clamp, lerp, type MutableVec3 } from '../../domain/math/Vec3.ts';
import { TERRAIN_CHUNK_SIZE } from '../../domain/world/ChunkPropGenerator.ts';
import type { TerrainHeightField } from '../../domain/world/TerrainHeightField.ts';
import {
  createSandRippleTextures,
  type SandRippleTextureSet,
} from './DesertProceduralTextures.ts';

export const CHUNK_GRID_RADIUS = 2;
export const CHUNK_GRID_SIDE = CHUNK_GRID_RADIUS * 2 + 1; // 5x5 grid
export const TOTAL_CHUNKS = CHUNK_GRID_SIDE * CHUNK_GRID_SIDE; // 25 chunks
const CHUNK_SEGMENTS = 30;
const RIPPLE_UV_REPEATS = 24; // Exact integer repeat over 480 m chunk -> 20 m tile world-locked

interface TerrainChunkSlot {
  active: boolean;
  chunkIx: number;
  chunkIz: number;
  readonly mesh: THREE.Mesh;
  readonly geometry: THREE.BufferGeometry;
  readonly posAttr: THREE.BufferAttribute;
  readonly normalAttr: THREE.BufferAttribute;
  readonly colorAttr: THREE.BufferAttribute;
}

const COLOR_TROUGH = new THREE.Color(0xd4a66e);
const COLOR_MID = new THREE.Color(0xdeb47e);
const COLOR_CREST = new THREE.Color(0xe8c490);
const COLOR_SLOPE_OCHRE = new THREE.Color(0xcfa068);
const COLOR_POI_PAD = new THREE.Color(0xd7ae7c);
const SCRATCH_COLOR = new THREE.Color();
const SCRATCH_NORMAL: MutableVec3 = { x: 0, y: 1, z: 0 };

/**
 * Recycles a fixed 5x5 grid of smooth-shaded desert dune chunks around the player,
 * using analytical world-space surface normals and tileable procedural wind-ripple
 * DataTextures so chunk seams and FloatingOrigin shifts remain 100% invisible.
 */
export class TerrainChunkManager {
  private readonly slots: TerrainChunkSlot[] = [];
  private readonly sandTextures: SandRippleTextureSet;
  private readonly material: THREE.MeshStandardMaterial;
  private readonly occupied = new Uint8Array(TOTAL_CHUNKS);
  private readonly freeSlotIndices: number[] = [];
  private lastCenterIx = Number.NaN;
  private lastCenterIz = Number.NaN;

  constructor(scene: THREE.Scene, maxAnisotropy = 4) {
    this.sandTextures = createSandRippleTextures(maxAnisotropy);
    this.material = new THREE.MeshStandardMaterial({
      vertexColors: true,
      map: this.sandTextures.albedoGrainMap,
      normalMap: this.sandTextures.normalMap,
      normalScale: new THREE.Vector2(0.48, 0.48),
      roughnessMap: this.sandTextures.roughnessMap,
      roughness: 0.94,
      metalness: 0.02,
    });

    for (let i = 0; i < TOTAL_CHUNKS; i++) {
      const geometry = new THREE.PlaneGeometry(
        TERRAIN_CHUNK_SIZE,
        TERRAIN_CHUNK_SIZE,
        CHUNK_SEGMENTS,
        CHUNK_SEGMENTS,
      );
      geometry.rotateX(-Math.PI / 2);

      const posAttr = geometry.getAttribute('position') as THREE.BufferAttribute;
      const normalAttr = geometry.getAttribute('normal') as THREE.BufferAttribute;
      const uvAttr = geometry.getAttribute('uv') as THREE.BufferAttribute;
      for (let j = 0; j < posAttr.count; j++) {
        const lx = posAttr.getX(j);
        const lz = posAttr.getZ(j);
        const u = (lx / TERRAIN_CHUNK_SIZE + 0.5) * RIPPLE_UV_REPEATS;
        const v = (0.5 - lz / TERRAIN_CHUNK_SIZE) * RIPPLE_UV_REPEATS;
        uvAttr.setXY(j, u, v);
      }
      uvAttr.needsUpdate = true;

      const colorArray = new Float32Array(posAttr.count * 3);
      const colorAttr = new THREE.BufferAttribute(colorArray, 3);
      geometry.setAttribute('color', colorAttr);

      const mesh = new THREE.Mesh(geometry, this.material);
      mesh.matrixAutoUpdate = true;
      scene.add(mesh);

      this.slots.push({
        active: false,
        chunkIx: 0,
        chunkIz: 0,
        mesh,
        geometry,
        posAttr,
        normalAttr,
        colorAttr,
      });
    }
  }

  /**
   * Ensures the 5x5 chunk grid covers the ship's current world chunk and returns
   * true if any chunk was recycled (signaling prop updates).
   */
  public sync(
    shipLocalX: number,
    shipLocalZ: number,
    originX: number,
    originZ: number,
    terrain: TerrainHeightField,
    onChunkRecycled: (slotIndex: number, chunkIx: number, chunkIz: number) => void,
  ): boolean {
    const centerIx = Math.round((shipLocalX + originX) / TERRAIN_CHUNK_SIZE);
    const centerIz = Math.round((shipLocalZ + originZ) / TERRAIN_CHUNK_SIZE);

    if (centerIx === this.lastCenterIx && centerIz === this.lastCenterIz) {
      return false;
    }

    this.lastCenterIx = centerIx;
    this.lastCenterIz = centerIz;
    this.occupied.fill(0);
    this.freeSlotIndices.length = 0;

    for (let i = 0; i < this.slots.length; i++) {
      const slot = this.slots[i];
      const dx = slot.chunkIx - centerIx;
      const dz = slot.chunkIz - centerIz;
      if (
        slot.active &&
        Math.abs(dx) <= CHUNK_GRID_RADIUS &&
        Math.abs(dz) <= CHUNK_GRID_RADIUS
      ) {
        const gridIdx = (dz + CHUNK_GRID_RADIUS) * CHUNK_GRID_SIDE + (dx + CHUNK_GRID_RADIUS);
        this.occupied[gridIdx] = 1;
      } else {
        slot.active = false;
        this.freeSlotIndices.push(i);
      }
    }

    let recycledAny = false;
    for (let dz = -CHUNK_GRID_RADIUS; dz <= CHUNK_GRID_RADIUS; dz++) {
      for (let dx = -CHUNK_GRID_RADIUS; dx <= CHUNK_GRID_RADIUS; dx++) {
        const gridIdx = (dz + CHUNK_GRID_RADIUS) * CHUNK_GRID_SIDE + (dx + CHUNK_GRID_RADIUS);
        if (this.occupied[gridIdx] === 1) continue;

        const slotIndex = this.freeSlotIndices.pop();
        if (slotIndex === undefined) continue;

        const targetIx = centerIx + dx;
        const targetIz = centerIz + dz;
        this.rebuildChunkSlot(this.slots[slotIndex], targetIx, targetIz, terrain);
        onChunkRecycled(slotIndex, targetIx, targetIz);
        recycledAny = true;
      }
    }

    this.updateOrigin(originX, originZ);
    return recycledAny;
  }

  public updateOrigin(originX: number, originZ: number): void {
    for (let i = 0; i < this.slots.length; i++) {
      const slot = this.slots[i];
      if (!slot.active) continue;
      slot.mesh.position.set(
        slot.chunkIx * TERRAIN_CHUNK_SIZE - originX,
        0,
        slot.chunkIz * TERRAIN_CHUNK_SIZE - originZ,
      );
    }
  }

  public invalidate(): void {
    this.lastCenterIx = Number.NaN;
    this.lastCenterIz = Number.NaN;
    for (let i = 0; i < this.slots.length; i++) {
      this.slots[i].active = false;
    }
  }

  public dispose(): void {
    for (let i = 0; i < this.slots.length; i++) {
      const slot = this.slots[i];
      slot.mesh.removeFromParent();
      slot.geometry.dispose();
    }
    this.material.dispose();
    this.sandTextures.normalMap.dispose();
    this.sandTextures.roughnessMap.dispose();
    this.sandTextures.albedoGrainMap.dispose();
  }

  private rebuildChunkSlot(
    slot: TerrainChunkSlot,
    chunkIx: number,
    chunkIz: number,
    terrain: TerrainHeightField,
  ): void {
    slot.active = true;
    slot.chunkIx = chunkIx;
    slot.chunkIz = chunkIz;

    const baseWorldX = chunkIx * TERRAIN_CHUNK_SIZE;
    const baseWorldZ = chunkIz * TERRAIN_CHUNK_SIZE;
    const posAttr = slot.posAttr;
    const normalAttr = slot.normalAttr;
    const colorAttr = slot.colorAttr;

    for (let i = 0; i < posAttr.count; i++) {
      const lx = posAttr.getX(i);
      const lz = posAttr.getZ(i);
      const wx = baseWorldX + lx;
      const wz = baseWorldZ + lz;
      const y = terrain.getHeight(wx, wz);

      posAttr.setY(i, y);

      terrain.getSurfaceNormal(wx, wz, SCRATCH_NORMAL);
      normalAttr.setXYZ(i, SCRATCH_NORMAL.x, SCRATCH_NORMAL.y, SCRATCH_NORMAL.z);

      if (terrain.isNearPoi(wx, wz, -20)) {
        SCRATCH_COLOR.copy(COLOR_POI_PAD);
      } else {
        const hNorm = clamp((y + 18) / 36, 0, 1);
        if (hNorm < 0.5) {
          SCRATCH_COLOR.copy(COLOR_TROUGH).lerp(COLOR_MID, hNorm * 2);
        } else {
          SCRATCH_COLOR.copy(COLOR_MID).lerp(COLOR_CREST, lerp(0, 1, (hNorm - 0.5) * 2));
        }
        const slope = clamp((1 - SCRATCH_NORMAL.y) / 0.28, 0, 1);
        SCRATCH_COLOR.lerp(COLOR_SLOPE_OCHRE, slope * 0.28);
      }

      colorAttr.setXYZ(i, SCRATCH_COLOR.r, SCRATCH_COLOR.g, SCRATCH_COLOR.b);
    }

    posAttr.needsUpdate = true;
    normalAttr.needsUpdate = true;
    colorAttr.needsUpdate = true;
    slot.geometry.computeBoundingSphere();
  }
}
