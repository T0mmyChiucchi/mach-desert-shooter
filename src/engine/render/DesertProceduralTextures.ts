import * as THREE from 'three';
import { clamp, smoothstep } from '../../domain/math/Vec3.ts';

const SAND_TEX_SIZE = 256;
const SHADOW_TEX_SIZE = 64;
const TWO_PI = Math.PI * 2;

export interface SandRippleTextureSet {
  readonly normalMap: THREE.DataTexture;
  readonly roughnessMap: THREE.DataTexture;
  readonly albedoGrainMap: THREE.DataTexture;
}

/**
 * Generates lightweight tileable 256x256 procedural desert sand-ripple and micro-grain
 * DataTextures (normal, roughness, and subtle albedo micro-grain) with RepeatWrapping
 * and mobile-capped anisotropy. Zero external image assets.
 */
export function createSandRippleTextures(maxAnisotropy = 4): SandRippleTextureSet {
  const anisotropy = clamp(Math.floor(maxAnisotropy), 1, 4);
  const pixelCount = SAND_TEX_SIZE * SAND_TEX_SIZE;
  const heightField = new Float32Array(pixelCount);
  const macroField = new Float32Array(pixelCount);
  const grainField = new Float32Array(pixelCount);

  for (let py = 0; py < SAND_TEX_SIZE; py++) {
    const v = py / SAND_TEX_SIZE;
    for (let px = 0; px < SAND_TEX_SIZE; px++) {
      const u = px / SAND_TEX_SIZE;
      const idx = py * SAND_TEX_SIZE + px;

      // Exact integer tile harmonics guarantee 100% seamless RepeatWrapping across 0..1 edges
      const warp =
        0.38 * Math.sin(TWO_PI * (2 * u - v + 0.17)) +
        0.24 * Math.cos(TWO_PI * (u + 3 * v - 0.31)) +
        0.14 * Math.sin(TWO_PI * (3 * u - 2 * v + 0.58));

      const phaseA = TWO_PI * (6 * u + 4 * v) + warp;
      const phaseB = TWO_PI * (5 * u + 5 * v) + warp * 1.15 + 0.9;

      const waveA = Math.sin(phaseA) + 0.28 * Math.sin(2 * phaseA - 0.42);
      const waveB = Math.sin(phaseB) + 0.22 * Math.sin(2 * phaseB - 0.35);
      const macro = waveA * 0.66 + waveB * 0.34;

      // Fine multi-scale sand grain noise (periodically wrapped at SAND_TEX_SIZE)
      const gFine = hashTexel(px, py) - 0.5;
      const gCoarse = hashTexel(px >> 1, py >> 1) - 0.5;
      const grain = gFine * 0.65 + gCoarse * 0.35;

      macroField[idx] = macro;
      grainField[idx] = grain;
      heightField[idx] = macro + grain * 0.28;
    }
  }

  const normalData = new Uint8Array(pixelCount * 4);
  const roughnessData = new Uint8Array(pixelCount * 4);
  const albedoData = new Uint8Array(pixelCount * 4);
  const mask = SAND_TEX_SIZE - 1;
  const normalStrength = 1.6;

  for (let py = 0; py < SAND_TEX_SIZE; py++) {
    const pyDown = (py - 1) & mask;
    const pyUp = (py + 1) & mask;

    for (let px = 0; px < SAND_TEX_SIZE; px++) {
      const pxLeft = (px - 1) & mask;
      const pxRight = (px + 1) & mask;
      const idx = py * SAND_TEX_SIZE + px;
      const outIdx = idx * 4;

      const hL = heightField[py * SAND_TEX_SIZE + pxLeft];
      const hR = heightField[py * SAND_TEX_SIZE + pxRight];
      const hD = heightField[pyDown * SAND_TEX_SIZE + px];
      const hU = heightField[pyUp * SAND_TEX_SIZE + px];

      const nx = -(hR - hL) * 0.5 * normalStrength;
      const ny = -(hU - hD) * 0.5 * normalStrength;
      const nz = 1.0;
      const invLen = 1 / Math.sqrt(nx * nx + ny * ny + nz * nz);

      normalData[outIdx] = Math.round((nx * invLen * 0.5 + 0.5) * 255);
      normalData[outIdx + 1] = Math.round((ny * invLen * 0.5 + 0.5) * 255);
      normalData[outIdx + 2] = Math.round((nz * invLen * 0.5 + 0.5) * 255);
      normalData[outIdx + 3] = 255;

      const macro = macroField[idx];
      const grain = grainField[idx];

      // Keep roughness matte (green channel 0.93..1.00 * material.roughness 0.94 -> 0.87..0.94)
      const roughByte = Math.round(clamp(0.968 - macro * 0.018 + grain * 0.032, 0.935, 1.0) * 255);
      roughnessData[outIdx] = roughByte;
      roughnessData[outIdx + 1] = roughByte;
      roughnessData[outIdx + 2] = roughByte;
      roughnessData[outIdx + 3] = 255;

      // Subtle warm micro-grain & ripple trough modulation (multiplied by sand vertex colors)
      const shade = clamp(0.972 + macro * 0.022 + grain * 0.034, 0.925, 1.0);
      albedoData[outIdx] = Math.round(255 * shade);
      albedoData[outIdx + 1] = Math.round(252 * shade);
      albedoData[outIdx + 2] = Math.round(246 * shade);
      albedoData[outIdx + 3] = 255;
    }
  }

  return {
    normalMap: createTileableDataTexture(
      normalData,
      SAND_TEX_SIZE,
      anisotropy,
      THREE.NoColorSpace,
    ),
    roughnessMap: createTileableDataTexture(
      roughnessData,
      SAND_TEX_SIZE,
      anisotropy,
      THREE.NoColorSpace,
    ),
    albedoGrainMap: createTileableDataTexture(
      albedoData,
      SAND_TEX_SIZE,
      anisotropy,
      THREE.SRGBColorSpace,
    ),
  };
}

/**
 * Generates a lightweight 64x64 procedural radial-gradient DataTexture for soft
 * grounded contact shadows under foreground boulders (zero real-time shadow maps).
 */
export function createBoulderContactShadowTexture(): THREE.DataTexture {
  const data = new Uint8Array(SHADOW_TEX_SIZE * SHADOW_TEX_SIZE * 4);

  for (let py = 0; py < SHADOW_TEX_SIZE; py++) {
    const ny = ((py + 0.5) / SHADOW_TEX_SIZE) * 2 - 1;
    for (let px = 0; px < SHADOW_TEX_SIZE; px++) {
      const nx = ((px + 0.5) / SHADOW_TEX_SIZE) * 2 - 1;
      const r = Math.sqrt(nx * nx + ny * ny);
      const falloff = clamp(1 - smoothstep(0.12, 0.96, r), 0, 1);
      const alpha = Math.round(Math.pow(falloff, 1.45) * 215);

      const idx = (py * SHADOW_TEX_SIZE + px) * 4;
      data[idx] = 255;
      data[idx + 1] = 255;
      data[idx + 2] = 255;
      data[idx + 3] = alpha;
    }
  }

  const tex = new THREE.DataTexture(
    data,
    SHADOW_TEX_SIZE,
    SHADOW_TEX_SIZE,
    THREE.RGBAFormat,
    THREE.UnsignedByteType,
  );
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.colorSpace = THREE.NoColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function createTileableDataTexture(
  data: Uint8Array,
  size: number,
  anisotropy: number,
  colorSpace: THREE.ColorSpace,
): THREE.DataTexture {
  const tex = new THREE.DataTexture(
    data,
    size,
    size,
    THREE.RGBAFormat,
    THREE.UnsignedByteType,
  );
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.anisotropy = anisotropy;
  tex.colorSpace = colorSpace;
  tex.needsUpdate = true;
  return tex;
}

function hashTexel(ix: number, iy: number): number {
  let h = Math.imul(ix & 255, 374761393) ^ Math.imul(iy & 255, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h = (h ^ (h >>> 16)) >>> 0;
  return h / 4294967296;
}
