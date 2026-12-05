import {
  BUTTES_PER_CHUNK,
  hasNearbyProp,
  hashUnit,
  isInSpawnOrLaunchClearing,
  MESAS_PER_CHUNK,
  TERRAIN_CHUNK_SIZE,
  type ClusterAnchor,
  type PropPlacement,
} from './ChunkPropTypes.ts';
import type { TerrainHeightField } from './TerrainHeightField.ts';

/**
 * Deterministic placement for jagged multi-tier Canyon Ridge spires flanking dune corridors.
 */
export function computeCanyonRidgePlacement(
  chunkIx: number,
  chunkIz: number,
  index: number,
  chunkCenterX: number,
  chunkCenterZ: number,
  clusterA: ClusterAnchor,
  clusterB: ClusterAnchor,
  terrain: TerrainHeightField,
  existingMesas: readonly PropPlacement[] | null,
  mesaOffset: number,
  existingButtes: readonly PropPlacement[] | null,
  butteOffset: number,
  existingRidges: readonly PropPlacement[] | null,
  ridgeOffset: number,
  out: PropPlacement,
): void {
  const h0 = hashUnit(chunkIx, chunkIz, 6100 + index * 17 + 1);
  const h1 = hashUnit(chunkIx, chunkIz, 6100 + index * 17 + 2);
  const h2 = hashUnit(chunkIx, chunkIz, 6100 + index * 17 + 3);
  const h3 = hashUnit(chunkIx, chunkIz, 6100 + index * 17 + 4);
  const h4 = hashUnit(chunkIx, chunkIz, 6100 + index * 17 + 5);
  const h5 = hashUnit(chunkIx, chunkIz, 6100 + index * 17 + 6);

  let worldX: number;
  let worldZ: number;
  if (index < 2) {
    const cluster = index === 0 ? clusterA : clusterB;
    if (!cluster.active || h0 < 0.34) {
      out.active = false;
      return;
    }
    const angle = h1 * Math.PI * 2;
    const radial = 64 + h2 * 78;
    worldX = cluster.centerX + Math.cos(angle) * radial;
    worldZ = cluster.centerZ + Math.sin(angle) * radial;
  } else {
    if (h0 < 0.44) {
      out.active = false;
      return;
    }
    const half = TERRAIN_CHUNK_SIZE * 0.35;
    worldX = chunkCenterX + (h1 * 2 - 1) * half;
    worldZ = chunkCenterZ + (h2 * 2 - 1) * half;
  }

  const maxOffset = TERRAIN_CHUNK_SIZE * 0.37;
  if (
    Math.abs(worldX - chunkCenterX) > maxOffset ||
    Math.abs(worldZ - chunkCenterZ) > maxOffset ||
    isInSpawnOrLaunchClearing(worldX, worldZ, 38) ||
    terrain.isNearPoi(worldX, worldZ, 44) ||
    hasNearbyProp(existingMesas, mesaOffset, MESAS_PER_CHUNK, worldX, worldZ, 40) ||
    hasNearbyProp(existingButtes, butteOffset, BUTTES_PER_CHUNK, worldX, worldZ, 30) ||
    hasNearbyProp(existingRidges, ridgeOffset, index, worldX, worldZ, 52)
  ) {
    out.active = false;
    return;
  }

  const groundY = terrain.getHeight(worldX, worldZ);
  const scaleXZ = 0.86 + h3 * 0.48;
  const scaleY = 0.88 + h4 * 0.52;

  out.active = true;
  out.worldX = worldX;
  out.worldY = groundY - 2.4;
  out.worldZ = worldZ;
  out.normalX = 0;
  out.normalY = 1;
  out.normalZ = 0;
  out.yaw = h5 * Math.PI * 2;
  out.tiltX = 0;
  out.tiltZ = 0;
  out.scaleX = scaleXZ;
  out.scaleY = scaleY;
  out.scaleZ = scaleXZ * (0.84 + h1 * 0.32);
  out.collisionRadius = 13.8 * scaleXZ;
  out.topRadius = 7.2 * scaleXZ;
  out.height = 46 * scaleY;
  out.tintIndex = Math.floor(h2 * 4) % 4;
}
