import { clamp, lerp } from '../math/Vec3.ts';
import {
  computeButtePlacement,
  computeCanyonRidgePlacement,
  computeClusterAnchors,
  computeMesaPlacement,
  computeOutcropPlacement,
} from './ChunkPropGenerator.ts';
import {
  BUTTES_PER_CHUNK,
  CANYON_RIDGES_PER_CHUNK,
  copyPropPlacement,
  createPropPlacement,
  MESAS_PER_CHUNK,
  OUTCROPS_PER_CHUNK,
  TERRAIN_CHUNK_SIZE,
  type ClusterAnchor,
  type PropPlacement,
} from './ChunkPropTypes.ts';
import type { TerrainHeightField } from './TerrainHeightField.ts';

const SCRATCH_CLUSTER_A: ClusterAnchor = { active: false, centerX: 0, centerZ: 0 };
const SCRATCH_CLUSTER_B: ClusterAnchor = { active: false, centerX: 0, centerZ: 0 };
const SCRATCH_CHECK_PROP: PropPlacement = createPropPlacement();

const SCRATCH_MESAS: PropPlacement[] = Array.from(
  { length: MESAS_PER_CHUNK },
  () => createPropPlacement(),
);
const SCRATCH_BUTTES: PropPlacement[] = Array.from(
  { length: BUTTES_PER_CHUNK },
  () => createPropPlacement(),
);
const SCRATCH_RIDGES: PropPlacement[] = Array.from(
  { length: CANYON_RIDGES_PER_CHUNK },
  () => createPropPlacement(),
);

/**
 * Checks whether (worldX, worldY, worldZ) grazes any deterministic Monument Valley mesa,
 * stepped butte, jagged canyon ridge, or rock outcrop near the ship. Writes the colliding
 * rock's center and effective radius at `worldY` into `outProp` when returning true.
 */
export function findCollidingRockProp(
  worldX: number,
  worldY: number,
  worldZ: number,
  shipRadius: number,
  terrain: TerrainHeightField,
  outProp: PropPlacement,
): boolean {
  const baseIx = Math.round(worldX / TERRAIN_CHUNK_SIZE);
  const baseIz = Math.round(worldZ / TERRAIN_CHUNK_SIZE);
  const localX = worldX - baseIx * TERRAIN_CHUNK_SIZE;
  const localZ = worldZ - baseIz * TERRAIN_CHUNK_SIZE;
  const edgeThreshold = TERRAIN_CHUNK_SIZE * 0.5 - 56;

  const extraIx =
    Math.abs(localX) > edgeThreshold ? baseIx + (localX > 0 ? 1 : -1) : baseIx;
  const extraIz =
    Math.abs(localZ) > edgeThreshold ? baseIz + (localZ > 0 ? 1 : -1) : baseIz;

  for (let cz = baseIz; ; ) {
    for (let cx = baseIx; ; ) {
      if (checkChunkRockCollision(cx, cz, worldX, worldY, worldZ, shipRadius, terrain, outProp)) {
        return true;
      }
      if (cx === extraIx) break;
      cx = extraIx;
    }
    if (cz === extraIz) break;
    cz = extraIz;
  }

  return false;
}

function checkChunkRockCollision(
  chunkIx: number,
  chunkIz: number,
  worldX: number,
  worldY: number,
  worldZ: number,
  shipRadius: number,
  terrain: TerrainHeightField,
  outProp: PropPlacement,
): boolean {
  const centerX = chunkIx * TERRAIN_CHUNK_SIZE;
  const centerZ = chunkIz * TERRAIN_CHUNK_SIZE;

  computeClusterAnchors(
    chunkIx,
    chunkIz,
    centerX,
    centerZ,
    SCRATCH_CLUSTER_A,
    SCRATCH_CLUSTER_B,
  );

  for (let i = 0; i < MESAS_PER_CHUNK; i++) {
    const candidate = SCRATCH_MESAS[i];
    computeMesaPlacement(
      chunkIx,
      chunkIz,
      i,
      SCRATCH_CLUSTER_A,
      SCRATCH_CLUSTER_B,
      terrain,
      SCRATCH_MESAS,
      0,
      candidate,
    );
    if (testTaperedPropHit(candidate, worldX, worldY, worldZ, shipRadius, outProp)) {
      return true;
    }
  }

  for (let i = 0; i < BUTTES_PER_CHUNK; i++) {
    const candidate = SCRATCH_BUTTES[i];
    computeButtePlacement(
      chunkIx,
      chunkIz,
      i,
      SCRATCH_CLUSTER_A,
      SCRATCH_CLUSTER_B,
      terrain,
      SCRATCH_MESAS,
      0,
      SCRATCH_BUTTES,
      0,
      candidate,
    );
    if (testTaperedPropHit(candidate, worldX, worldY, worldZ, shipRadius, outProp)) {
      return true;
    }
  }

  for (let i = 0; i < CANYON_RIDGES_PER_CHUNK; i++) {
    const candidate = SCRATCH_RIDGES[i];
    computeCanyonRidgePlacement(
      chunkIx,
      chunkIz,
      i,
      centerX,
      centerZ,
      SCRATCH_CLUSTER_A,
      SCRATCH_CLUSTER_B,
      terrain,
      SCRATCH_MESAS,
      0,
      SCRATCH_BUTTES,
      0,
      SCRATCH_RIDGES,
      0,
      candidate,
    );
    if (testTaperedPropHit(candidate, worldX, worldY, worldZ, shipRadius, outProp)) {
      return true;
    }
  }

  for (let i = 0; i < OUTCROPS_PER_CHUNK; i++) {
    computeOutcropPlacement(
      chunkIx,
      chunkIz,
      i,
      centerX,
      centerZ,
      SCRATCH_CLUSTER_A,
      SCRATCH_CLUSTER_B,
      terrain,
      SCRATCH_CHECK_PROP,
    );
    if (testTaperedPropHit(SCRATCH_CHECK_PROP, worldX, worldY, worldZ, shipRadius, outProp)) {
      return true;
    }
  }

  return false;
}

function testTaperedPropHit(
  candidate: PropPlacement,
  worldX: number,
  worldY: number,
  worldZ: number,
  shipRadius: number,
  outProp: PropPlacement,
): boolean {
  if (!candidate.active || candidate.collisionRadius <= 0) return false;
  if (
    worldY > candidate.worldY + candidate.height + shipRadius * 0.4 ||
    worldY < candidate.worldY - 2
  ) {
    return false;
  }

  const hNorm = clamp((worldY - candidate.worldY) / Math.max(candidate.height, 1), 0, 1);
  const rAtY =
    hNorm < 0.28
      ? lerp(candidate.collisionRadius, candidate.topRadius, hNorm / 0.28)
      : lerp(candidate.topRadius, candidate.topRadius * 0.88, (hNorm - 0.28) / 0.72);

  const dx = worldX - candidate.worldX;
  const dz = worldZ - candidate.worldZ;
  const combined = rAtY + shipRadius;
  if (dx * dx + dz * dz > combined * combined) {
    return false;
  }

  copyPropPlacement(outProp, candidate, rAtY);
  return true;
}
