import {
  ARCHES_PER_CHUNK,
  hashUnit,
  isInSpawnClearing,
  PEBBLES_PER_CHUNK,
  TERRAIN_CHUNK_SIZE,
  type PropPlacement,
} from './ChunkPropTypes.ts';
import type { TerrainHeightField } from './TerrainHeightField.ts';

export function populateGroundScatterAndArches(
  chunkIx: number,
  chunkIz: number,
  chunkCenterX: number,
  chunkCenterZ: number,
  terrain: TerrainHeightField,
  archesOut: PropPlacement[],
  archOffset: number,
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
