import * as THREE from 'three';
import { clamp, lerp, smoothstep } from '../../domain/math/Vec3.ts';
import { toFlatNonIndexedAndDispose } from './GeometryUtils.ts';

export interface RingProfile {
  y: number;
  radius: number;
}

// Vibrant burnt-orange terracotta & deep warm-sienna Monument Valley geological strata
const COLOR_BASE_SIENNA = new THREE.Color(0x692c1a);
const COLOR_SHADOW_SIENNA = new THREE.Color(0x893820);
const COLOR_TERRACOTTA_BURNT = new THREE.Color(0xd45a28);
const COLOR_TERRACOTTA_SUNLIT = new THREE.Color(0xe3763b);
const COLOR_CAP_SANDSTONE = new THREE.Color(0xec9558);

const SCRATCH_FACE_COLOR = new THREE.Color();

/**
 * Builds a flat-topped multi-ring vertical fluted rock column with deterministic
 * vertical sandstone ribs and flat top cap.
 */
export function buildFlutedRockColumn(
  rings: readonly RingProfile[],
  radialSegments: number,
  fluteDepth: number,
  seed: number,
): THREE.BufferGeometry {
  const ringCount = rings.length;
  const cols = radialSegments + 1;
  const positions: number[] = [];
  const indices: number[] = [];

  for (let r = 0; r < ringCount; r++) {
    const { y, radius } = rings[r];
    const hNorm = r / Math.max(1, ringCount - 1);
    const talusFlare = hNorm < 0.25 ? 1.15 : 1.0;

    for (let s = 0; s <= radialSegments; s++) {
      const theta = (s / radialSegments) * Math.PI * 2;
      const flute =
        1 +
        fluteDepth *
          talusFlare *
          (Math.sin(theta * 3 + seed) * 0.55 +
            Math.cos(theta * 5 - seed * 1.7) * 0.3 +
            Math.sin(theta * 2 + seed * 0.5) * 0.28);
      const rad = radius * flute;
      positions.push(Math.cos(theta) * rad, y, Math.sin(theta) * rad);
    }
  }

  for (let r = 0; r < ringCount - 1; r++) {
    for (let s = 0; s < radialSegments; s++) {
      const a = r * cols + s;
      const b = (r + 1) * cols + s;
      const c = (r + 1) * cols + (s + 1);
      const d = r * cols + (s + 1);
      indices.push(a, b, c);
      indices.push(a, c, d);
    }
  }

  const topY = rings[ringCount - 1].y;
  const topCenterIdx = positions.length / 3;
  positions.push(0, topY, 0);
  const topRingStart = (ringCount - 1) * cols;
  for (let s = 0; s < radialSegments; s++) {
    indices.push(topCenterIdx, topRingStart + s + 1, topRingStart + s);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setIndex(indices);
  return toFlatNonIndexedAndDispose(geo);
}

/**
 * Builds a jagged multi-tier canyon spire with sharp stepped vertical ribs and
 * serrated craggy ridge crest instead of a flat mesa cap.
 */
export function buildJaggedSpireColumn(
  rings: readonly RingProfile[],
  radialSegments: number,
  fluteDepth: number,
  seed: number,
  crestAmp: number,
  peakHeight: number,
): THREE.BufferGeometry {
  const ringCount = rings.length;
  const cols = radialSegments + 1;
  const positions: number[] = [];
  const indices: number[] = [];

  for (let r = 0; r < ringCount; r++) {
    const { y, radius } = rings[r];
    const hNorm = r / Math.max(1, ringCount - 1);
    const talusFlare = hNorm < 0.22 ? 1.18 : 1.0;
    const finStretch = hNorm > 0.32 ? 0.24 * hNorm : 0;

    for (let s = 0; s <= radialSegments; s++) {
      const theta = (s / radialSegments) * Math.PI * 2;
      const flute =
        1 +
        fluteDepth *
          talusFlare *
          (Math.sin(theta * 3 + seed) * 0.48 +
            Math.cos(theta * 5 - seed * 1.4) * 0.34 +
            Math.sin(theta * 7 + seed * 0.8) * 0.22) +
        finStretch * Math.cos(theta * 2 + seed * 0.7);
      const rad = radius * flute;

      let vy = y;
      if (r >= ringCount - 2) {
        const crestWeight = r === ringCount - 1 ? 1.0 : 0.45;
        vy +=
          crestAmp *
          crestWeight *
          (0.55 * Math.sin(theta * 2 + seed * 1.3) + 0.45 * Math.cos(theta * 3 - seed));
      }

      positions.push(Math.cos(theta) * rad, vy, Math.sin(theta) * rad);
    }
  }

  for (let r = 0; r < ringCount - 1; r++) {
    for (let s = 0; s < radialSegments; s++) {
      const a = r * cols + s;
      const b = (r + 1) * cols + s;
      const c = (r + 1) * cols + (s + 1);
      const d = r * cols + (s + 1);
      indices.push(a, b, c);
      indices.push(a, c, d);
    }
  }

  const topY = rings[ringCount - 1].y;
  const apexOffset = rings[ringCount - 1].radius * 0.25;
  const topCenterIdx = positions.length / 3;
  positions.push(
    Math.cos(seed) * apexOffset,
    topY + peakHeight,
    Math.sin(seed) * apexOffset,
  );
  const topRingStart = (ringCount - 1) * cols;
  for (let s = 0; s < radialSegments; s++) {
    indices.push(topCenterIdx, topRingStart + s + 1, topRingStart + s);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setIndex(indices);
  return toFlatNonIndexedAndDispose(geo);
}

/**
 * Bakes vibrant burnt-orange terracotta & deep warm-sienna geological strata plus
 * per-vertex base-AO darkening where rock walls meet the desert sand.
 */
export function bakeSandstoneStrataColors(
  geo: THREE.BufferGeometry,
  totalHeight: number,
  aoHeightSpan = 3.6,
): THREE.BufferGeometry {
  const flat = toFlatNonIndexedAndDispose(geo);
  const posAttr = flat.getAttribute('position') as THREE.BufferAttribute;
  const normalAttr = flat.getAttribute('normal') as THREE.BufferAttribute;
  const colors = new Float32Array(posAttr.count * 3);

  for (let i = 0; i < posAttr.count; i += 3) {
    const avgY = (posAttr.getY(i) + posAttr.getY(i + 1) + posAttr.getY(i + 2)) / 3;
    const ny = normalAttr.getY(i);
    const nx = normalAttr.getX(i);
    const nz = normalAttr.getZ(i);
    const h = clamp(avgY / Math.max(totalHeight, 1), 0, 1);

    const strataWave =
      0.5 +
      0.34 * Math.sin(avgY * 0.78 + Math.cos(avgY * 0.31) * 1.2) +
      0.16 * Math.sin(avgY * 2.15) +
      (h - 0.35) * 0.22;

    if (h < 0.18) {
      const talusT = clamp(h / 0.18, 0, 1);
      SCRATCH_FACE_COLOR.copy(COLOR_BASE_SIENNA).lerp(COLOR_SHADOW_SIENNA, talusT * 0.92);
    } else {
      const bandT = clamp(strataWave, 0, 1);
      if (bandT < 0.38) {
        SCRATCH_FACE_COLOR.copy(COLOR_SHADOW_SIENNA).lerp(
          COLOR_TERRACOTTA_BURNT,
          bandT / 0.38,
        );
      } else {
        SCRATCH_FACE_COLOR.copy(COLOR_TERRACOTTA_BURNT).lerp(
          COLOR_TERRACOTTA_SUNLIT,
          (bandT - 0.38) / 0.62,
        );
      }
    }

    if (ny > 0.62) {
      const topMix = clamp((ny - 0.62) / 0.35, 0, 1);
      const capTarget = h > 0.68 ? COLOR_CAP_SANDSTONE : COLOR_TERRACOTTA_SUNLIT;
      SCRATCH_FACE_COLOR.lerp(capTarget, topMix * 0.78);
    } else if (ny < -0.1) {
      SCRATCH_FACE_COLOR.lerp(COLOR_BASE_SIENNA, 0.45);
    } else {
      const facetShade = 0.94 + clamp(nx * 0.055 - nz * 0.035, -0.065, 0.065);
      SCRATCH_FACE_COLOR.multiplyScalar(facetShade);
    }

    for (let k = 0; k < 3; k++) {
      const vy = posAttr.getY(i + k);
      const aoT = smoothstep(0, aoHeightSpan, vy);
      const baseAo = lerp(0.58, 1.0, aoT);
      const idx = (i + k) * 3;
      colors[idx] = SCRATCH_FACE_COLOR.r * baseAo;
      colors[idx + 1] = SCRATCH_FACE_COLOR.g * baseAo;
      colors[idx + 2] = SCRATCH_FACE_COLOR.b * baseAo;
    }
  }

  flat.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  flat.computeBoundingSphere();
  return flat;
}

/**
 * Bakes subtle facet shading and warm base-AO darkening into neutral vertex colors so
 * InstancedMesh instanceColor (pale sandstone, terracotta, dark espresso) modulates cleanly.
 */
export function bakeNeutralBaseAoColors(
  flat: THREE.BufferGeometry,
  minY: number,
  aoTopY: number,
): THREE.BufferGeometry {
  const posAttr = flat.getAttribute('position') as THREE.BufferAttribute;
  const normalAttr = flat.getAttribute('normal') as THREE.BufferAttribute;
  const colors = new Float32Array(posAttr.count * 3);

  for (let i = 0; i < posAttr.count; i += 3) {
    const nx = normalAttr.getX(i);
    const ny = normalAttr.getY(i);
    const facetLight = clamp(0.92 + ny * 0.07 + nx * 0.04, 0.84, 1.0);

    for (let k = 0; k < 3; k++) {
      const vy = posAttr.getY(i + k);
      const aoT = smoothstep(minY, aoTopY, vy);
      const baseAo = lerp(0.52, 1.0, aoT) * facetLight;
      const idx = (i + k) * 3;
      colors[idx] = baseAo;
      colors[idx + 1] = baseAo * 0.985;
      colors[idx + 2] = baseAo * 0.965;
    }
  }

  flat.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  flat.computeBoundingSphere();
  return flat;
}
