import * as THREE from 'three';
import { clamp } from '../../domain/math/Vec3.ts';
import {
  mergePartsAndDispose,
  toFlatNonIndexedAndDispose,
} from './GeometryUtils.ts';

interface RingProfile {
  y: number;
  radius: number;
}

const COLOR_TALUS_DARK = new THREE.Color(0x6d2f1e);
const COLOR_CLIFF_DEEP = new THREE.Color(0x9b3e24);
const COLOR_CLIFF_TERRACOTTA = new THREE.Color(0xc2542e);
const COLOR_LEDGE_OCHRE = new THREE.Color(0xd67442);
const COLOR_CAP_SANDSTONE = new THREE.Color(0xe39560);
const SCRATCH_FACE_COLOR = new THREE.Color();

/**
 * Iconic flat-topped Monument Valley red-rock mesa with broad talus base, fluted vertical
 * cliff walls, asymmetric stepped shoulder, and baked geological vertex-color strata.
 */
export function buildMesaGeometry(): THREE.BufferGeometry {
  const mainRings: readonly RingProfile[] = [
    { y: 0, radius: 16.5 },
    { y: 6.2, radius: 12.6 },
    { y: 9.6, radius: 10.6 },
    { y: 10.2, radius: 9.8 },
    { y: 20.5, radius: 9.4 },
    { y: 29.2, radius: 8.9 },
    { y: 30.0, radius: 8.3 },
    { y: 34.0, radius: 7.9 },
  ];
  const mainBody = buildFlutedRockColumn(mainRings, 11, 0.16, 1.3);

  const shoulderRings: readonly RingProfile[] = [
    { y: 0, radius: 9.4 },
    { y: 5.5, radius: 6.8 },
    { y: 9.2, radius: 5.8 },
    { y: 18.0, radius: 5.4 },
    { y: 21.0, radius: 4.9 },
  ];
  const shoulder = buildFlutedRockColumn(shoulderRings, 9, 0.14, 3.1);
  shoulder.translate(7.4, 0, -2.4);

  const terraceRings: readonly RingProfile[] = [
    { y: 0, radius: 7.4 },
    { y: 5.2, radius: 5.6 },
    { y: 9.2, radius: 5.0 },
    { y: 11.4, radius: 4.6 },
  ];
  const terrace = buildFlutedRockColumn(terraceRings, 8, 0.15, 5.2);
  terrace.translate(-7.8, 0, 3.2);

  const merged = mergePartsAndDispose([mainBody, shoulder, terrace]);
  return bakeSandstoneStrataColors(merged, 34);
}

/**
 * Tall slender flat-topped Monument Valley stepped butte / "Mitten" spire silhouette.
 */
export function buildButteGeometry(): THREE.BufferGeometry {
  const spireRings: readonly RingProfile[] = [
    { y: 0, radius: 10.4 },
    { y: 8.2, radius: 6.7 },
    { y: 11.4, radius: 5.6 },
    { y: 26.0, radius: 5.1 },
    { y: 37.5, radius: 4.6 },
    { y: 38.4, radius: 4.2 },
    { y: 42.0, radius: 3.9 },
  ];
  const spire = buildFlutedRockColumn(spireRings, 10, 0.18, 2.2);

  const thumbRings: readonly RingProfile[] = [
    { y: 0, radius: 5.4 },
    { y: 6.5, radius: 3.6 },
    { y: 15.0, radius: 2.9 },
    { y: 22.8, radius: 2.3 },
  ];
  const thumb = buildFlutedRockColumn(thumbRings, 8, 0.15, 4.7);
  thumb.translate(4.9, 0, 0.8);

  const merged = mergePartsAndDispose([spire, thumb]);
  return bakeSandstoneStrataColors(merged, 42);
}

/**
 * Low stepped sandstone outcrop / flat-topped desert slab for foreground depth.
 */
export function buildOutcropGeometry(): THREE.BufferGeometry {
  const lowerSlab = buildFlutedRockColumn(
    [
      { y: 0, radius: 5.2 },
      { y: 1.9, radius: 4.2 },
      { y: 2.7, radius: 3.8 },
    ],
    8,
    0.18,
    0.8,
  );
  const upperSlab = buildFlutedRockColumn(
    [
      { y: 0, radius: 3.7 },
      { y: 3.2, radius: 3.1 },
      { y: 5.4, radius: 2.7 },
    ],
    7,
    0.16,
    2.9,
  );
  upperSlab.translate(-0.7, 0, 0.5);

  const sideShelf = buildFlutedRockColumn(
    [
      { y: 0, radius: 3.2 },
      { y: 2.8, radius: 2.4 },
      { y: 3.9, radius: 2.1 },
    ],
    6,
    0.14,
    4.1,
  );
  sideShelf.translate(2.5, 0, -0.8);

  const merged = mergePartsAndDispose([lowerSlab, upperSlab, sideShelf]);
  return bakeSandstoneStrataColors(merged, 5.4);
}

/**
 * Monument Valley natural fluted red-rock sandstone arch (~34m wide span, ~24m clear height).
 */
export function buildSandstoneArchGeometry(): THREE.BufferGeometry {
  const leftBase = buildFlutedRockColumn(
    [
      { y: 0, radius: 7.5 },
      { y: 7.0, radius: 5.2 },
      { y: 16.5, radius: 4.3 },
      { y: 19.5, radius: 4.0 },
    ],
    8,
    0.14,
    1.1,
  );
  leftBase.rotateZ(-0.14);
  leftBase.translate(-16.5, 0, 0);

  const rightBase = buildFlutedRockColumn(
    [
      { y: 0, radius: 7.5 },
      { y: 7.0, radius: 5.2 },
      { y: 16.5, radius: 4.3 },
      { y: 19.5, radius: 4.0 },
    ],
    8,
    0.14,
    3.6,
  );
  rightBase.rotateZ(0.14);
  rightBase.translate(16.5, 0, 0);

  const leftShoulder = new THREE.BoxGeometry(13.5, 6.2, 7.6);
  leftShoulder.rotateZ(0.3);
  leftShoulder.translate(-10.2, 20.5, 0);

  const rightShoulder = new THREE.BoxGeometry(13.5, 6.2, 7.6);
  rightShoulder.rotateZ(-0.3);
  rightShoulder.translate(10.2, 20.5, 0);

  const keystone = new THREE.BoxGeometry(15.2, 5.6, 7.2);
  keystone.translate(0, 23.8, 0);

  const capSlab = new THREE.BoxGeometry(18.5, 2.2, 6.4);
  capSlab.translate(0, 27.1, 0);

  const merged = mergePartsAndDispose([
    leftBase,
    rightBase,
    leftShoulder,
    rightShoulder,
    keystone,
    capSlab,
  ]);
  return bakeSandstoneStrataColors(merged, 28.2);
}

/**
 * Lightweight 12-triangle angular desert stone geometry for single-draw-call ground scatter.
 */
export function buildDesertPebbleGeometry(): THREE.BufferGeometry {
  const stone = new THREE.CylinderGeometry(0.42, 0.72, 0.64, 5, 1);
  stone.translate(0, 0.32, 0);

  const pos = stone.getAttribute('position') as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const angle = Math.atan2(z, x);
    const warp = 1 + Math.sin(angle * 2 + 0.7) * 0.22 + Math.cos(angle * 3 - 0.4) * 0.12;
    const shearX = y > 0.4 ? 0.14 : 0;
    const tiltY = y > 0.4 ? x * 0.22 - z * 0.15 : 0;
    pos.setXYZ(i, x * warp + shearX, y + tiltY, z * warp);
  }
  pos.needsUpdate = true;

  return toFlatNonIndexedAndDispose(stone);
}

/**
 * Builds a flat-topped multi-ring vertical fluted rock column with deterministic
 * vertical sandstone ribs and flat top/bottom caps.
 */
function buildFlutedRockColumn(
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
      // Outward-facing CCW triangles (theta sweeps +X -> +Z)
      indices.push(a, b, c);
      indices.push(a, c, d);
    }
  }

  // Flat plateau top cap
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
 * Bakes Monument Valley geological strata into vertex colors:
 * darker warm-brown talus base -> sun-baked terracotta striated cliff walls -> lighter sandstone flat tops.
 */
function bakeSandstoneStrataColors(
  geo: THREE.BufferGeometry,
  totalHeight: number,
): THREE.BufferGeometry {
  const flat = toFlatNonIndexedAndDispose(geo);
  const posAttr = flat.getAttribute('position') as THREE.BufferAttribute;
  const normalAttr = flat.getAttribute('normal') as THREE.BufferAttribute;
  const colors = new Float32Array(posAttr.count * 3);

  for (let i = 0; i < posAttr.count; i += 3) {
    const avgY = (posAttr.getY(i) + posAttr.getY(i + 1) + posAttr.getY(i + 2)) / 3;
    const ny = normalAttr.getY(i);
    const nx = normalAttr.getX(i);
    const h = clamp(avgY / Math.max(totalHeight, 1), 0, 1);

    const strataWave =
      0.5 +
      0.34 * Math.sin(avgY * 0.78 + Math.cos(avgY * 0.31) * 1.2) +
      0.16 * Math.sin(avgY * 2.15);

    if (h < 0.24) {
      const talusT = clamp(h / 0.24, 0, 1);
      SCRATCH_FACE_COLOR.copy(COLOR_TALUS_DARK).lerp(COLOR_CLIFF_DEEP, talusT * 0.85);
    } else {
      const bandT = clamp(strataWave, 0, 1);
      if (bandT < 0.55) {
        SCRATCH_FACE_COLOR.copy(COLOR_CLIFF_DEEP).lerp(
          COLOR_CLIFF_TERRACOTTA,
          bandT / 0.55,
        );
      } else {
        SCRATCH_FACE_COLOR.copy(COLOR_CLIFF_TERRACOTTA).lerp(
          COLOR_LEDGE_OCHRE,
          (bandT - 0.55) / 0.45,
        );
      }
    }

    // Lighten horizontal flat plateau caps and stepped sandstone shelves
    if (ny > 0.62) {
      const topMix = clamp((ny - 0.62) / 0.35, 0, 1);
      const capTarget = h > 0.72 ? COLOR_CAP_SANDSTONE : COLOR_LEDGE_OCHRE;
      SCRATCH_FACE_COLOR.lerp(capTarget, topMix * 0.82);
    } else {
      // Crisp micro-contrast between adjacent fluted cliff facets
      const facetShade = 0.94 + clamp(nx * 0.06, -0.06, 0.06);
      SCRATCH_FACE_COLOR.multiplyScalar(facetShade);
    }

    for (let k = 0; k < 3; k++) {
      const idx = (i + k) * 3;
      colors[idx] = SCRATCH_FACE_COLOR.r;
      colors[idx + 1] = SCRATCH_FACE_COLOR.g;
      colors[idx + 2] = SCRATCH_FACE_COLOR.b;
    }
  }

  flat.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  flat.computeBoundingSphere();
  return flat;
}
