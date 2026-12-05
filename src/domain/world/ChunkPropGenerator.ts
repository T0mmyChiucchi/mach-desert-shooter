import { computeCanyonRidgePlacement } from './ChunkCanyonRidges.ts';
import { populateGroundScatterAndArches } from './ChunkGroundScatter.ts';
import {
  BUTTES_PER_CHUNK,
  CANYON_RIDGES_PER_CHUNK,
  MESAS_PER_CHUNK,
  OUTCROPS_PER_CHUNK,
  TERRAIN_CHUNK_SIZE,
  type ChunkPropTargets,
  type ClusterAnchor,
} from './ChunkPropTypes.ts';
import {
  computeButtePlacement,
  computeClusterAnchors,
  computeMesaPlacement,
  computeOutcropPlacement,
} from './ChunkRockFormations.ts';
import type { TerrainHeightField } from './TerrainHeightField.ts';

export {
  ARCHES_PER_CHUNK,
  BOULDERS_PER_CHUNK,
  BUTTES_PER_CHUNK,
  CANYON_RIDGES_PER_CHUNK,
  createPropPlacement,
  MESAS_PER_CHUNK,
  OUTCROPS_PER_CHUNK,
  PEBBLES_PER_CHUNK,
  TERRAIN_CHUNK_SIZE,
  type ChunkPropTargets,
  type PropPlacement,
} from './ChunkPropTypes.ts';
export { computeCanyonRidgePlacement } from './ChunkCanyonRidges.ts';
export {
  computeButtePlacement,
  computeClusterAnchors,
  computeMesaPlacement,
  computeOutcropPlacement,
} from './ChunkRockFormations.ts';

const SCRATCH_CLUSTER_A: ClusterAnchor = { active: false, centerX: 0, centerZ: 0 };
const SCRATCH_CLUSTER_B: ClusterAnchor = { active: false, centerX: 0, centerZ: 0 };

/**
 * Deterministic Monument Valley mesa, stepped butte, jagged canyon ridge, outcrop, arch,
 * foreground boulder, and ground pebble placement per terrain chunk.
 * Rendering and collision sample identical world coordinates.
 */
export function populateChunkProps(
  chunkIx: number,
  chunkIz: number,
  terrain: TerrainHeightField,
  targets: ChunkPropTargets,
): void {
  const chunkCenterX = chunkIx * TERRAIN_CHUNK_SIZE;
  const chunkCenterZ = chunkIz * TERRAIN_CHUNK_SIZE;

  computeClusterAnchors(
    chunkIx,
    chunkIz,
    chunkCenterX,
    chunkCenterZ,
    SCRATCH_CLUSTER_A,
    SCRATCH_CLUSTER_B,
  );

  for (let i = 0; i < MESAS_PER_CHUNK; i++) {
    computeMesaPlacement(
      chunkIx,
      chunkIz,
      i,
      SCRATCH_CLUSTER_A,
      SCRATCH_CLUSTER_B,
      terrain,
      targets.mesas,
      targets.mesaOffset,
      targets.mesas[targets.mesaOffset + i],
    );
  }

  for (let i = 0; i < BUTTES_PER_CHUNK; i++) {
    computeButtePlacement(
      chunkIx,
      chunkIz,
      i,
      SCRATCH_CLUSTER_A,
      SCRATCH_CLUSTER_B,
      terrain,
      targets.mesas,
      targets.mesaOffset,
      targets.buttes,
      targets.butteOffset,
      targets.buttes[targets.butteOffset + i],
    );
  }

  for (let i = 0; i < CANYON_RIDGES_PER_CHUNK; i++) {
    computeCanyonRidgePlacement(
      chunkIx,
      chunkIz,
      i,
      chunkCenterX,
      chunkCenterZ,
      SCRATCH_CLUSTER_A,
      SCRATCH_CLUSTER_B,
      terrain,
      targets.mesas,
      targets.mesaOffset,
      targets.buttes,
      targets.butteOffset,
      targets.canyonRidges,
      targets.canyonRidgeOffset,
      targets.canyonRidges[targets.canyonRidgeOffset + i],
    );
  }

  for (let i = 0; i < OUTCROPS_PER_CHUNK; i++) {
    computeOutcropPlacement(
      chunkIx,
      chunkIz,
      i,
      chunkCenterX,
      chunkCenterZ,
      SCRATCH_CLUSTER_A,
      SCRATCH_CLUSTER_B,
      terrain,
      targets.outcrops[targets.outcropOffset + i],
    );
  }

  populateGroundScatterAndArches(
    chunkIx,
    chunkIz,
    chunkCenterX,
    chunkCenterZ,
    terrain,
    SCRATCH_CLUSTER_A,
    SCRATCH_CLUSTER_B,
    targets.mesas,
    targets.mesaOffset,
    targets.buttes,
    targets.butteOffset,
    targets.canyonRidges,
    targets.canyonRidgeOffset,
    targets.arches,
    targets.archOffset,
    targets.boulders,
    targets.boulderOffset,
    targets.pebbles,
    targets.pebbleOffset,
  );
}
