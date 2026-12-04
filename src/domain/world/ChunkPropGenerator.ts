import { clamp } from '../math/Vec3.ts';
import { populateGroundScatterAndArches } from './ChunkGroundScatter.ts';
import {
  BUTTES_PER_CHUNK,
  hasNearbyProp,
  hashUnit,
  isInSpawnOrLaunchClearing,
  MESAS_PER_CHUNK,
  OUTCROPS_PER_CHUNK,
  TERRAIN_CHUNK_SIZE,
  type ChunkPropTargets,
  type ClusterAnchor,
  type PropPlacement,
} from './ChunkPropTypes.ts';
import type { TerrainHeightField } from './TerrainHeightField.ts';

export {
  ARCHES_PER_CHUNK,
  BUTTES_PER_CHUNK,
  createPropPlacement,
  MESAS_PER_CHUNK,
  OUTCROPS_PER_CHUNK,
  PEBBLES_PER_CHUNK,
  TERRAIN_CHUNK_SIZE,
  type ChunkPropTargets,
  type PropPlacement,
} from './ChunkPropTypes.ts';

const SCRATCH_CLUSTER_A: ClusterAnchor = { active: false, centerX: 0, centerZ: 0 };
const SCRATCH_CLUSTER_B: ClusterAnchor = { active: false, centerX: 0, centerZ: 0 };

/**
 * Deterministic Monument Valley mesa, stepped butte, outcrop, arch, and ground pebble
 * placement per terrain chunk. Rendering and collision sample identical world coordinates.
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
    targets.arches,
    targets.archOffset,
    targets.pebbles,
    targets.pebbleOffset,
  );
}

export function computeClusterAnchors(
  chunkIx: number,
  chunkIz: number,
  chunkCenterX: number,
  chunkCenterZ: number,
  outA: ClusterAnchor,
  outB: ClusterAnchor,
): void {
  if (chunkIx === 0 && chunkIz === -1) {
    outA.active = true;
    outA.centerX = -148;
    outA.centerZ = -385;
    outB.active = true;
    outB.centerX = 156;
    outB.centerZ = -445;
    return;
  }

  const maskA = hashUnit(chunkIx, chunkIz, 901);
  const maskB = hashUnit(chunkIx, chunkIz, 902);
  const half = TERRAIN_CHUNK_SIZE * 0.28;

  outA.active = maskA > 0.26;
  outA.centerX = chunkCenterX + (hashUnit(chunkIx, chunkIz, 903) * 2 - 1) * half;
  outA.centerZ = chunkCenterZ + (hashUnit(chunkIx, chunkIz, 904) * 2 - 1) * half;

  outB.active = outA.active && maskB > 0.56;
  const angleB = hashUnit(chunkIx, chunkIz, 905) * Math.PI * 2;
  const distB = 145 + hashUnit(chunkIx, chunkIz, 906) * 55;
  outB.centerX = clamp(
    outA.centerX + Math.cos(angleB) * distB,
    chunkCenterX - TERRAIN_CHUNK_SIZE * 0.31,
    chunkCenterX + TERRAIN_CHUNK_SIZE * 0.31,
  );
  outB.centerZ = clamp(
    outA.centerZ + Math.sin(angleB) * distB,
    chunkCenterZ - TERRAIN_CHUNK_SIZE * 0.31,
    chunkCenterZ + TERRAIN_CHUNK_SIZE * 0.31,
  );
}

export function computeMesaPlacement(
  chunkIx: number,
  chunkIz: number,
  index: number,
  clusterA: ClusterAnchor,
  clusterB: ClusterAnchor,
  terrain: TerrainHeightField,
  existingMesas: readonly PropPlacement[] | null,
  mesaOffset: number,
  out: PropPlacement,
): void {
  const cluster = index < 4 ? clusterA : clusterB;
  const h0 = hashUnit(chunkIx, chunkIz, 1100 + index * 13 + 1);
  if (!cluster.active || h0 < 0.22) {
    out.active = false;
    return;
  }

  const h1 = hashUnit(chunkIx, chunkIz, 1100 + index * 13 + 2);
  const h2 = hashUnit(chunkIx, chunkIz, 1100 + index * 13 + 3);
  const h3 = hashUnit(chunkIx, chunkIz, 1100 + index * 13 + 4);
  const h4 = hashUnit(chunkIx, chunkIz, 1100 + index * 13 + 5);
  const h5 = hashUnit(chunkIx, chunkIz, 1100 + index * 13 + 6);

  const localIdx = index < 4 ? index : index - 4;
  const sectorAngle = (localIdx / (index < 4 ? 4 : 2)) * Math.PI * 2 + (h1 - 0.5) * 1.15;
  const radial = 18 + h2 * 78;
  const worldX = cluster.centerX + Math.cos(sectorAngle) * radial;
  const worldZ = cluster.centerZ + Math.sin(sectorAngle) * radial;

  const maxOffset = TERRAIN_CHUNK_SIZE * 0.38;
  if (
    Math.abs(worldX - chunkIx * TERRAIN_CHUNK_SIZE) > maxOffset ||
    Math.abs(worldZ - chunkIz * TERRAIN_CHUNK_SIZE) > maxOffset ||
    isInSpawnOrLaunchClearing(worldX, worldZ, 34) ||
    terrain.isNearPoi(worldX, worldZ, 42) ||
    hasNearbyProp(existingMesas, mesaOffset, index, worldX, worldZ, 42)
  ) {
    out.active = false;
    return;
  }

  const groundY = terrain.getHeight(worldX, worldZ);
  const scaleXZ = 0.85 + h3 * 0.65;
  const scaleY = 0.92 + h4 * 0.68;

  out.active = true;
  out.worldX = worldX;
  out.worldY = groundY - 2.4;
  out.worldZ = worldZ;
  out.yaw = h5 * Math.PI * 2;
  out.tiltX = 0;
  out.tiltZ = 0;
  out.scaleX = scaleXZ;
  out.scaleY = scaleY;
  out.scaleZ = scaleXZ * (0.86 + h1 * 0.28);
  out.collisionRadius = 15.5 * scaleXZ;
  out.topRadius = 9.4 * scaleXZ;
  out.height = 34 * scaleY;
  out.tintIndex = Math.floor(h2 * 4) % 4;
}

export function computeButtePlacement(
  chunkIx: number,
  chunkIz: number,
  index: number,
  clusterA: ClusterAnchor,
  clusterB: ClusterAnchor,
  terrain: TerrainHeightField,
  existingMesas: readonly PropPlacement[] | null,
  mesaOffset: number,
  existingButtes: readonly PropPlacement[] | null,
  butteOffset: number,
  out: PropPlacement,
): void {
  const cluster = index < 4 ? clusterA : clusterB;
  const h0 = hashUnit(chunkIx, chunkIz, 2100 + index * 13 + 1);
  if (!cluster.active || h0 < 0.25) {
    out.active = false;
    return;
  }

  const h1 = hashUnit(chunkIx, chunkIz, 2100 + index * 13 + 2);
  const h2 = hashUnit(chunkIx, chunkIz, 2100 + index * 13 + 3);
  const h3 = hashUnit(chunkIx, chunkIz, 2100 + index * 13 + 4);
  const h4 = hashUnit(chunkIx, chunkIz, 2100 + index * 13 + 5);
  const h5 = hashUnit(chunkIx, chunkIz, 2100 + index * 13 + 6);

  const angle = h1 * Math.PI * 2;
  const radial = 28 + h2 * 86;
  const worldX = cluster.centerX + Math.cos(angle) * radial;
  const worldZ = cluster.centerZ + Math.sin(angle) * radial;

  const maxOffset = TERRAIN_CHUNK_SIZE * 0.4;
  if (
    Math.abs(worldX - chunkIx * TERRAIN_CHUNK_SIZE) > maxOffset ||
    Math.abs(worldZ - chunkIz * TERRAIN_CHUNK_SIZE) > maxOffset ||
    isInSpawnOrLaunchClearing(worldX, worldZ, 28) ||
    terrain.isNearPoi(worldX, worldZ, 34) ||
    hasNearbyProp(existingMesas, mesaOffset, MESAS_PER_CHUNK, worldX, worldZ, 28) ||
    hasNearbyProp(existingButtes, butteOffset, index, worldX, worldZ, 22)
  ) {
    out.active = false;
    return;
  }

  const groundY = terrain.getHeight(worldX, worldZ);
  const scaleXZ = 0.85 + h3 * 0.58;
  const scaleY = 0.9 + h4 * 0.65;

  out.active = true;
  out.worldX = worldX;
  out.worldY = groundY - 2.0;
  out.worldZ = worldZ;
  out.yaw = h5 * Math.PI * 2;
  out.tiltX = 0;
  out.tiltZ = 0;
  out.scaleX = scaleXZ;
  out.scaleY = scaleY;
  out.scaleZ = scaleXZ * (0.85 + h0 * 0.3);
  out.collisionRadius = 9.8 * scaleXZ;
  out.topRadius = 5.2 * scaleXZ;
  out.height = 42 * scaleY;
  out.tintIndex = Math.floor(h2 * 4) % 4;
}

export function computeOutcropPlacement(
  chunkIx: number,
  chunkIz: number,
  index: number,
  chunkCenterX: number,
  chunkCenterZ: number,
  clusterA: ClusterAnchor,
  clusterB: ClusterAnchor,
  terrain: TerrainHeightField,
  out: PropPlacement,
): void {
  const h0 = hashUnit(chunkIx, chunkIz, 3100 + index * 11 + 1);
  if (h0 < 0.16) {
    out.active = false;
    return;
  }

  const h1 = hashUnit(chunkIx, chunkIz, 3100 + index * 11 + 2);
  const h2 = hashUnit(chunkIx, chunkIz, 3100 + index * 11 + 3);
  const h3 = hashUnit(chunkIx, chunkIz, 3100 + index * 11 + 4);
  const h4 = hashUnit(chunkIx, chunkIz, 3100 + index * 11 + 5);

  let worldX: number;
  let worldZ: number;
  if (index < 6 && clusterA.active) {
    const cluster = index < 4 || !clusterB.active ? clusterA : clusterB;
    const angle = h1 * Math.PI * 2;
    const dist = 48 + h2 * 96;
    worldX = cluster.centerX + Math.cos(angle) * dist;
    worldZ = cluster.centerZ + Math.sin(angle) * dist;
  } else {
    const half = TERRAIN_CHUNK_SIZE * 0.43;
    worldX = chunkCenterX + (h1 * 2 - 1) * half;
    worldZ = chunkCenterZ + (h2 * 2 - 1) * half;
  }

  if (
    Math.abs(worldX - chunkCenterX) > TERRAIN_CHUNK_SIZE * 0.44 ||
    Math.abs(worldZ - chunkCenterZ) > TERRAIN_CHUNK_SIZE * 0.44 ||
    isInSpawnOrLaunchClearing(worldX, worldZ, 12) ||
    terrain.isNearPoi(worldX, worldZ, 20)
  ) {
    out.active = false;
    return;
  }

  const groundY = terrain.getHeight(worldX, worldZ);
  const scaleXZ = 0.78 + h3 * 0.92;
  const scaleY = 0.65 + h4 * 0.85;

  out.active = true;
  out.worldX = worldX;
  out.worldY = groundY - 0.9;
  out.worldZ = worldZ;
  out.yaw = h4 * Math.PI * 2;
  out.tiltX = (h1 - 0.5) * 0.08;
  out.tiltZ = (h2 - 0.5) * 0.08;
  out.scaleX = scaleXZ;
  out.scaleY = scaleY;
  out.scaleZ = scaleXZ * (0.8 + h0 * 0.4);
  out.collisionRadius = 4.6 * scaleXZ;
  out.topRadius = 3.2 * scaleXZ;
  out.height = 5.4 * scaleY;
  out.tintIndex = Math.floor(h3 * 4) % 4;
}
