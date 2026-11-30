import { Noise2D } from '../math/Noise2D.ts';
import { lerp, smoothstep, type MutableVec3 } from '../math/Vec3.ts';
import { WorldPoiRegistry } from './WorldPoi.ts';

/**
 * Deterministic desert dune height field with wind-carved crests and Phase-2 POI flattening.
 */
export class TerrainHeightField {
  private readonly noise: Noise2D;
  private readonly poiRegistry: WorldPoiRegistry;

  constructor(seed = 4207, poiRegistry = new WorldPoiRegistry()) {
    this.noise = new Noise2D(seed);
    this.poiRegistry = poiRegistry;
  }

  public getPoiRegistry(): WorldPoiRegistry {
    return this.poiRegistry;
  }

  /**
   * Evaluates terrain elevation (meters) at absolute world coordinates (worldX, worldZ).
   */
  public getHeight(worldX: number, worldZ: number): number {
    // Broad rolling desert swells
    const swell = this.noise.fbm(worldX * 0.0018, worldZ * 0.0018, 3, 2.0, 0.5) * 16;

    // Skewed wind-sculpted dune ridges with mild domain warp
    const warp = this.noise.sample(worldX * 0.0012 + 17.3, worldZ * 0.0012 - 9.1) * 45;
    const windU = (worldX * 0.78 + worldZ * 0.62 + warp) * 0.0046;
    const windV = (-worldX * 0.62 + worldZ * 0.78) * 0.0024;
    const duneRidge = (this.noise.ridged(windU, windV, 2, 2.0, 0.45) - 0.35) * 20;

    // Subtle sand ripples for ground-proximity speed feedback
    const detail = this.noise.sample(worldX * 0.011, worldZ * 0.011) * 2.2;

    let height = swell + duneRidge + detail;

    // Smoothly flatten any circular POI zones
    const pois = this.poiRegistry.getAll();
    for (let i = 0; i < pois.length; i++) {
      const poi = pois[i];
      const dx = worldX - poi.x;
      const dz = worldZ - poi.z;
      const distSq = dx * dx + dz * dz;
      const blendR = poi.blendRadius;
      if (distSq >= blendR * blendR) {
        continue;
      }
      const dist = Math.sqrt(distSq);
      if (dist <= poi.flatRadius) {
        return poi.targetElevation;
      }
      const flattenFactor = 1 - smoothstep(poi.flatRadius, blendR, dist);
      height = lerp(height, poi.targetElevation, flattenFactor);
    }

    return height;
  }

  /**
   * Returns true if (worldX, worldZ) falls inside or near a POI flattening basin.
   */
  public isNearPoi(worldX: number, worldZ: number, extraMargin = 0): boolean {
    const pois = this.poiRegistry.getAll();
    for (let i = 0; i < pois.length; i++) {
      const poi = pois[i];
      const dx = worldX - poi.x;
      const dz = worldZ - poi.z;
      const r = poi.blendRadius + extraMargin;
      if (dx * dx + dz * dz <= r * r) {
        return true;
      }
    }
    return false;
  }

  /**
   * Writes the unit surface normal at (worldX, worldZ) into `out` without heap allocation.
   */
  public getSurfaceNormal(worldX: number, worldZ: number, out: MutableVec3): MutableVec3 {
    const eps = 2.5;
    const hL = this.getHeight(worldX - eps, worldZ);
    const hR = this.getHeight(worldX + eps, worldZ);
    const hD = this.getHeight(worldX, worldZ - eps);
    const hU = this.getHeight(worldX, worldZ + eps);

    const nx = hL - hR;
    const ny = 2 * eps;
    const nz = hD - hU;
    const invLen = 1 / Math.sqrt(nx * nx + ny * ny + nz * nz);

    out.x = nx * invLen;
    out.y = ny * invLen;
    out.z = nz * invLen;
    return out;
  }
}
