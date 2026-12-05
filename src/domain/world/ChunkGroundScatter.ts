import type { MutableVec3 } from '../math/Vec3.ts';
import {
  ARCHES_PER_CHUNK,
  BOULDERS_PER_CHUNK,
  BUTTES_PER_CHUNK,
  CANYON_RIDGES_PER_CHUNK,
  hasNearbyProp,
  hashUnit,
  isInSpawnClearing,
  isInSpawnOrLaunchClearing,
  MESAS_PER_CHUNK,
  PEBBLES_PER_CHUNK,
  TERRAIN_CHUNK_SIZE,
  type ClusterAnchor,
  type PropPlacement,
} from './ChunkPropTypes.ts';
import type { TerrainHeightField } from './TerrainHeightField.ts';

const SCRATCH_BOULDER_NORMAL: MutableVec3 = { x: 0, y: 1, z: 0 };

/**
 * Populates sandstone arches, foreground angular boulders, and ground pebbles for a chunk.
 */
export function populateGroundScatterAndArches(
  chunkIx: number,
  chunkIz: number,
  chunkCenterX: number,
  chunkCenterZ: number,
  terrain: TerrainHeightField,
  clusterA: ClusterAnchor,
  clusterB: ClusterAnchor,
  mesas: readonly PropPlacement[] | null,
  mesaOffset: number,
  buttes: readonly PropPlacement[] | null,
  butteOffset: number,
  canyonRidges: readonly PropPlacement[] | null,
  canyonRidgeOffset: number,
  archesOut: PropPlacement[],
  archOffset: number,
  bouldersOut: PropPlacement[],
  boulderOffset: number,
  pebblesOut: PropPlacement[],
  pebbleOffset: number,
): void {
  for (let i = 0; i < ARCHES_PER_CHUNK; i++) {
    computeArchPlacement(
      chunkIx,
      chunkIz,
      i,
      chunkCenterX,
      chunkCenterZ,
      terrain,
      archesOut[archOffset + i],
    );
  }

  for (let i = 0; i < BOULDERS_PER_CHUNK; i++) {
    computeBoulderPlacement(
      chunkIx,
      chunkIz,
      i,
      chunkCenterX,
      chunkCenterZ,
      terrain,
      clusterA,
      clusterB,
      mesas,
      mesaOffset,
      buttes,
      butteOffset,
      canyonRidges,
      canyonRidgeOffset,
      bouldersOut[boulderOffset + i],
    );
  }

  for (let i = 0; i < PEBBLES_PER_CHUNK; i++) {
    computePebblePlacement(
      chunkIx,
      chunkIz,
      i,
      chunkCenterX,
      chunkCenterZ,
      terrain,
      pebblesOut[pebbleOffset + i],
    );
  }
}

function computeArchPlacement(
  chunkIx: number,
  chunkIz: number,
  index: number,
  chunkCenterX: number,
  chunkCenterZ: number,
  terrain: TerrainHeightField,
  out: PropPlacement,
): void {
  const h0 = hashUnit(chunkIx, chunkIz, 4100 + index * 11 + 1);
  const h1 = hashUnit(chunkIx, chunkIz, 4100 + index * 11 + 2);
  const h2 = hashUnit(chunkIx, chunkIz, 4100 + index * 11 + 3);
  const h3 = hashUnit(chunkIx, chunkIz, 4100 + index * 11 + 4);

  if (h3 < 0.35) {
    out.active = false;
    return;
  }

  const half = TERRAIN_CHUNK_SIZE * 0.35;
  const worldX = chunkCenterX + (h0 * 2 - 1) * half;
  const worldZ = chunkCenterZ + (h1 * 2 - 1) * half;

  if (isInSpawnClearing(worldX, worldZ) || terrain.isNearPoi(worldX, worldZ, 36)) {
    out.active = false;
    return;
  }

  const groundY = terrain.getHeight(worldX, worldZ);
  const scale = 0.95 + h2 * 0.48;

  out.active = true;
  out.worldX = worldX;
  out.worldY = groundY - 2.6;
  out.worldZ = worldZ;
  out.normalX = 0;
  out.normalY = 1;
  out.normalZ = 0;
  out.yaw = h2 * Math.PI * 2;
  out.tiltX = 0;
  out.tiltZ = 0;
  out.scaleX = scale;
  out.scaleY = scale;
  out.scaleZ = scale;
  out.collisionRadius = 0;
  out.topRadius = 0;
  out.height = 28 * scale;
  out.tintIndex = Math.floor(h0 * 4) % 4;
}

/**
 * Deterministic 1.5-4.0 m angular desert boulders clustered around rock skirts and
 * across dune basins, storing local dune surface normals for grounded contact shadows.
 */
export function computeBoulderPlacement(
  chunkIx: number,
  chunkIz: number,
  index: number,
  chunkCenterX: number,
  chunkCenterZ: number,
  terrain: TerrainHeightField,
  clusterA: ClusterAnchor,
  clusterB: ClusterAnchor,
  mesas: readonly PropPlacement[] | null,
  mesaOffset: number,
  buttes: readonly PropPlacement[] | null,
  butteOffset: number,
  canyonRidges: readonly PropPlacement[] | null,
  canyonRidgeOffset: number,
  out: PropPlacement,
): void {
  const h0 = hashUnit(chunkIx, chunkIz, 4600 + index * 11 + 1);
  if (h0 < 0.14) {
    out.active = false;
    return;
  }

  const h1 = hashUnit(chunkIx, chunkIz, 4600 + index * 11 + 2);
  const h2 = hashUnit(chunkIx, chunkIz, 4600 + index * 11 + 3);
  const h3 = hashUnit(chunkIx, chunkIz, 4600 + index * 11 + 4);
  const h4 = hashUnit(chunkIx, chunkIz, 4600 + index * 11 + 5);
  const h5 = hashUnit(chunkIx, chunkIz, 4600 + index * 11 + 6);

  let worldX: number;
  let worldZ: number;
  if (index < 12 && clusterA.active) {
    const cluster = index < 8 || !clusterB.active ? clusterA : clusterB;
    const angle = h1 * Math.PI * 2;
    const dist = 24 + h2 * 84;
    worldX = cluster.centerX + Math.cos(angle) * dist;
    worldZ = cluster.centerZ + Math.sin(angle) * dist;
  } else {
    const half = TERRAIN_CHUNK_SIZE * 0.46;
    worldX = chunkCenterX + (h1 * 2 - 1) * half;
    worldZ = chunkCenterZ + (h2 * 2 - 1) * half;
  }

  const maxOffset = TERRAIN_CHUNK_SIZE * 0.47;
  if (
    Math.abs(worldX - chunkCenterX) > maxOffset ||
    Math.abs(worldZ - chunkCenterZ) > maxOffset ||
    isInSpawnOrLaunchClearing(worldX, worldZ, 6) ||
    terrain.isNearPoi(worldX, worldZ, 10) ||
    hasNearbyProp(mesas, mesaOffset, MESAS_PER_CHUNK, worldX, worldZ, 18) ||
    hasNearbyProp(buttes, butteOffset, BUTTES_PER_CHUNK, worldX, worldZ, 12) ||
    hasNearbyProp(canyonRidges, canyonRidgeOffset, CANYON_RIDGES_PER_CHUNK, worldX, worldZ, 16)
  ) {
    out.active = false;
    return;
  }

  const groundY = terrain.getHeight(worldX, worldZ);
  terrain.getSurfaceNormal(worldX, worldZ, SCRATCH_BOULDER_NORMAL);
  const baseScale = 0.85 + h3 * 1.15;

  out.active = true;
  out.worldX = worldX;
  out.worldY = groundY;
  out.worldZ = worldZ;
  out.normalX = SCRATCH_BOULDER_NORMAL.x;
  out.normalY = SCRATCH_BOULDER_NORMAL.y;
  out.normalZ = SCRATCH_BOULDER_NORMAL.z;
  out.yaw = h4 * Math.PI * 2;
  out.tiltX = (h0 - 0.5) * 0.2;
  out.tiltZ = (h1 - 0.5) * 0.2;
  out.scaleX = baseScale * (0.85 + h4 * 0.42);
  out.scaleY = baseScale * (0.62 + h5 * 0.45);
  out.scaleZ = baseScale * (0.82 + h0 * 0.44);
  out.collisionRadius = 0;
  out.topRadius = 0;
  out.height = 0;
  out.tintIndex = Math.floor(h2 * 6) % 6;
}

function computePebblePlacement(
  chunkIx: number,
  chunkIz: number,
  index: number,
  chunkCenterX: number,
  chunkCenterZ: number,
  terrain: TerrainHeightField,
  out: PropPlacement,
): void {
  const h0 = hashUnit(chunkIx, chunkIz, 5100 + index * 7 + 1);
  const h1 = hashUnit(chunkIx, chunkIz, 5100 + index * 7 + 2);
  const h2 = hashUnit(chunkIx, chunkIz, 5100 + index * 7 + 3);
  const h3 = hashUnit(chunkIx, chunkIz, 5100 + index * 7 + 4);
  const h4 = hashUnit(chunkIx, chunkIz, 5100 + index * 7 + 5);

  const half = TERRAIN_CHUNK_SIZE * 0.485;
  let worldX: number;
  let worldZ: number;

  if (index % 3 === 0 && index >= 3) {
    const anchorIdx = index - (index % 3) - 1;
    const ah0 = hashUnit(chunkIx, chunkIz, 5100 + anchorIdx * 7 + 1);
    const ah1 = hashUnit(chunkIx, chunkIz, 5100 + anchorIdx * 7 + 2);
    const baseX = chunkCenterX + (ah0 * 2 - 1) * half;
    const baseZ = chunkCenterZ + (ah1 * 2 - 1) * half;
    const angle = h0 * Math.PI * 2;
    const spread = 1.5 + h1 * 8.5;
    worldX = baseX + Math.cos(angle) * spread;
    worldZ = baseZ + Math.sin(angle) * spread;
  } else {
    worldX = chunkCenterX + (h0 * 2 - 1) * half;
    worldZ = chunkCenterZ + (h1 * 2 - 1) * half;
  }

  if (worldX * worldX + worldZ * worldZ < 16 * 16 || terrain.isNearPoi(worldX, worldZ, -22)) {
    out.active = false;
    return;
  }

  const groundY = terrain.getHeight(worldX, worldZ);
  const baseScale = 0.42 + h2 * h2 * 1.35;
  const flatRatio = 0.45 + h3 * 0.5;

  out.active = true;
  out.worldX = worldX;
  out.worldY = groundY - baseScale * 0.14;
  out.worldZ = worldZ;
  out.normalX = 0;
  out.normalY = 1;
  out.normalZ = 0;
  out.yaw = h4 * Math.PI * 2;
  out.tiltX = (h0 - 0.5) * 0.42;
  out.tiltZ = (h1 - 0.5) * 0.42;
  out.scaleX = baseScale * (0.85 + h3 * 0.45);
  out.scaleY = baseScale * flatRatio;
  out.scaleZ = baseScale * (0.85 + h4 * 0.45);
  out.collisionRadius = 0;
  out.topRadius = 0;
  out.height = 0;
  out.tintIndex = Math.floor(h2 * 6) % 6;
}
