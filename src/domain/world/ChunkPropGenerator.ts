import type { TerrainHeightField } from './TerrainHeightField.ts';

export const TERRAIN_CHUNK_SIZE = 320;
export const SPIRES_PER_CHUNK = 9;
export const ARCHES_PER_CHUNK = 2;

export interface PropPlacement {
  active: boolean;
  worldX: number;
  worldY: number;
  worldZ: number;
  yaw: number;
  scaleX: number;
  scaleY: number;
  scaleZ: number;
  collisionRadius: number;
}

export function createPropPlacement(): PropPlacement {
  return {
    active: false,
    worldX: 0,
    worldY: 0,
    worldZ: 0,
    yaw: 0,
    scaleX: 1,
    scaleY: 1,
    scaleZ: 1,
    collisionRadius: 0,
  };
}

/**
 * Deterministic rock spire and canyon arch placement per terrain chunk.
 * Both rendering and spire collision sample the exact same deterministic coordinates.
 */
export function populateChunkProps(
  chunkIx: number,
  chunkIz: number,
  terrain: TerrainHeightField,
  spiresOut: PropPlacement[],
  spireOffset: number,
  archesOut: PropPlacement[],
  archOffset: number,
): void {
  const chunkCenterX = chunkIx * TERRAIN_CHUNK_SIZE;
  const chunkCenterZ = chunkIz * TERRAIN_CHUNK_SIZE;

  for (let i = 0; i < SPIRES_PER_CHUNK; i++) {
    const slot = spiresOut[spireOffset + i];
    computeSpirePlacement(chunkIx, chunkIz, i, chunkCenterX, chunkCenterZ, terrain, slot);
  }

  for (let i = 0; i < ARCHES_PER_CHUNK; i++) {
    const slot = archesOut[archOffset + i];
    computeArchPlacement(chunkIx, chunkIz, i, chunkCenterX, chunkCenterZ, terrain, slot);
  }
}

/**
 * Checks whether (worldX, worldY, worldZ) grazes any deterministic rock spire in the current chunk.
 * Returns collision radius if grazing, or -1 if clear, writing spire center into `outSpire`.
 */
export function findCollidingSpire(
  worldX: number,
  worldY: number,
  worldZ: number,
  shipRadius: number,
  terrain: TerrainHeightField,
  outSpire: PropPlacement,
): boolean {
  const chunkIx = Math.round(worldX / TERRAIN_CHUNK_SIZE);
  const chunkIz = Math.round(worldZ / TERRAIN_CHUNK_SIZE);
  const centerX = chunkIx * TERRAIN_CHUNK_SIZE;
  const centerZ = chunkIz * TERRAIN_CHUNK_SIZE;

  for (let i = 0; i < SPIRES_PER_CHUNK; i++) {
    computeSpirePlacement(chunkIx, chunkIz, i, centerX, centerZ, terrain, outSpire);
    if (!outSpire.active) continue;

    const spireHeight = 20 * outSpire.scaleY;
    if (worldY > outSpire.worldY + spireHeight || worldY < outSpire.worldY - 2) {
      continue;
    }

    const dx = worldX - outSpire.worldX;
    const dz = worldZ - outSpire.worldZ;
    const combinedR = outSpire.collisionRadius + shipRadius;
    if (dx * dx + dz * dz <= combinedR * combinedR) {
      return true;
    }
  }

  return false;
}

function computeSpirePlacement(
  chunkIx: number,
  chunkIz: number,
  index: number,
  chunkCenterX: number,
  chunkCenterZ: number,
  terrain: TerrainHeightField,
  out: PropPlacement,
): void {
  const h0 = hashUnit(chunkIx, chunkIz, index * 7 + 1);
  const h1 = hashUnit(chunkIx, chunkIz, index * 7 + 2);
  const h2 = hashUnit(chunkIx, chunkIz, index * 7 + 3);
  const h3 = hashUnit(chunkIx, chunkIz, index * 7 + 4);
  const h4 = hashUnit(chunkIx, chunkIz, index * 7 + 5);

  const half = TERRAIN_CHUNK_SIZE * 0.45;
  const worldX = chunkCenterX + (h0 * 2 - 1) * half;
  const worldZ = chunkCenterZ + (h1 * 2 - 1) * half;

  if (isInSpawnCorridor(worldX, worldZ) || terrain.isNearPoi(worldX, worldZ, 24)) {
    out.active = false;
    return;
  }

  const groundY = terrain.getHeight(worldX, worldZ);
  const scaleXZ = 0.85 + h2 * 1.15;
  const scaleY = 0.9 + h3 * 1.45;

  out.active = true;
  out.worldX = worldX;
  out.worldY = groundY - 1.2;
  out.worldZ = worldZ;
  out.yaw = h4 * Math.PI * 2;
  out.scaleX = scaleXZ;
  out.scaleY = scaleY;
  out.scaleZ = scaleXZ * (0.85 + h0 * 0.3);
  // Generous inner rock core slightly smaller than visual base silhouette
  out.collisionRadius = 3.2 * scaleXZ;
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
  const h0 = hashUnit(chunkIx, chunkIz, 100 + index * 11 + 1);
  const h1 = hashUnit(chunkIx, chunkIz, 100 + index * 11 + 2);
  const h2 = hashUnit(chunkIx, chunkIz, 100 + index * 11 + 3);
  const h3 = hashUnit(chunkIx, chunkIz, 100 + index * 11 + 4);

  // Skip some arches deterministically so canyon arches feel special rather than grid-like
  if (h3 < 0.25) {
    out.active = false;
    return;
  }

  const half = TERRAIN_CHUNK_SIZE * 0.36;
  const worldX = chunkCenterX + (h0 * 2 - 1) * half;
  const worldZ = chunkCenterZ + (h1 * 2 - 1) * half;

  if (isInSpawnCorridor(worldX, worldZ) || terrain.isNearPoi(worldX, worldZ, 35)) {
    out.active = false;
    return;
  }

  const groundY = terrain.getHeight(worldX, worldZ);
  const scale = 0.95 + h2 * 0.5;

  out.active = true;
  out.worldX = worldX;
  out.worldY = groundY - 2.5;
  out.worldZ = worldZ;
  out.yaw = (h2 - 0.5) * 1.1; // Mostly facing across flight direction for thrilling fly-throughs
  out.scaleX = scale;
  out.scaleY = scale;
  out.scaleZ = scale;
  out.collisionRadius = 0; // Arches are open-span landmarks
}

function isInSpawnCorridor(worldX: number, worldZ: number): boolean {
  return Math.abs(worldX) < 55 && worldZ > -260 && worldZ < 80;
}

function hashUnit(ix: number, iz: number, salt: number): number {
  let h = Math.imul(ix, 374761393) ^ Math.imul(iz, 668265263) ^ Math.imul(salt, 1442695041);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h = (h ^ (h >>> 16)) >>> 0;
  return h / 4294967296;
}
