export const TERRAIN_CHUNK_SIZE = 480;
export const MESAS_PER_CHUNK = 6;
export const BUTTES_PER_CHUNK = 6;
export const CANYON_RIDGES_PER_CHUNK = 3;
export const OUTCROPS_PER_CHUNK = 12;
export const ARCHES_PER_CHUNK = 2;
export const BOULDERS_PER_CHUNK = 32;
export const PEBBLES_PER_CHUNK = 420;

export interface PropPlacement {
  active: boolean;
  worldX: number;
  worldY: number;
  worldZ: number;
  normalX: number;
  normalY: number;
  normalZ: number;
  yaw: number;
  tiltX: number;
  tiltZ: number;
  scaleX: number;
  scaleY: number;
  scaleZ: number;
  collisionRadius: number;
  topRadius: number;
  height: number;
  tintIndex: number;
}

export interface ChunkPropTargets {
  mesas: PropPlacement[];
  mesaOffset: number;
  buttes: PropPlacement[];
  butteOffset: number;
  canyonRidges: PropPlacement[];
  canyonRidgeOffset: number;
  outcrops: PropPlacement[];
  outcropOffset: number;
  arches: PropPlacement[];
  archOffset: number;
  boulders: PropPlacement[];
  boulderOffset: number;
  pebbles: PropPlacement[];
  pebbleOffset: number;
}

export interface ClusterAnchor {
  active: boolean;
  centerX: number;
  centerZ: number;
}

export function createPropPlacement(): PropPlacement {
  return {
    active: false,
    worldX: 0,
    worldY: 0,
    worldZ: 0,
    normalX: 0,
    normalY: 1,
    normalZ: 0,
    yaw: 0,
    tiltX: 0,
    tiltZ: 0,
    scaleX: 1,
    scaleY: 1,
    scaleZ: 1,
    collisionRadius: 0,
    topRadius: 0,
    height: 0,
    tintIndex: 0,
  };
}

export function copyPropPlacement(dst: PropPlacement, src: PropPlacement, radiusOverride: number): void {
  dst.active = src.active;
  dst.worldX = src.worldX;
  dst.worldY = src.worldY;
  dst.worldZ = src.worldZ;
  dst.normalX = src.normalX;
  dst.normalY = src.normalY;
  dst.normalZ = src.normalZ;
  dst.yaw = src.yaw;
  dst.tiltX = src.tiltX;
  dst.tiltZ = src.tiltZ;
  dst.scaleX = src.scaleX;
  dst.scaleY = src.scaleY;
  dst.scaleZ = src.scaleZ;
  dst.collisionRadius = radiusOverride;
  dst.topRadius = src.topRadius;
  dst.height = src.height;
  dst.tintIndex = src.tintIndex;
}

export function isInSpawnClearing(worldX: number, worldZ: number): boolean {
  return worldX * worldX + worldZ * worldZ < 115 * 115;
}

export function isInSpawnOrLaunchClearing(
  worldX: number,
  worldZ: number,
  margin: number,
): boolean {
  const clearR = 115 + margin;
  if (worldX * worldX + worldZ * worldZ < clearR * clearR) {
    return true;
  }
  // Keep initial forward sightline corridor open so mesas frame left & right on frame 1
  return Math.abs(worldX) < 76 + margin && worldZ <= 40 && worldZ > -540;
}

export function hasNearbyProp(
  props: readonly PropPlacement[] | null,
  offset: number,
  count: number,
  worldX: number,
  worldZ: number,
  minDist: number,
): boolean {
  if (props === null) return false;
  const minDistSq = minDist * minDist;
  for (let i = 0; i < count; i++) {
    const p = props[offset + i];
    if (!p.active) continue;
    const dx = worldX - p.worldX;
    const dz = worldZ - p.worldZ;
    if (dx * dx + dz * dz < minDistSq) return true;
  }
  return false;
}

export function hashUnit(ix: number, iz: number, salt: number): number {
  let h = Math.imul(ix, 374761393) ^ Math.imul(iz, 668265263) ^ Math.imul(salt, 1442695041);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h = (h ^ (h >>> 16)) >>> 0;
  return h / 4294967296;
}
