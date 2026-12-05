import * as THREE from 'three';
import { bakeNeutralBaseAoColors } from './DesertRockBuilder.ts';
import { toFlatNonIndexedAndDispose } from './GeometryUtils.ts';

/**
 * Angular fractured 2-4 m desert boulder geometry with base skirt and baked base-AO.
 */
export function buildForegroundBoulderGeometry(): THREE.BufferGeometry {
  const base = new THREE.IcosahedronGeometry(1.0, 1);
  const pos = base.getAttribute('position') as THREE.BufferAttribute;

  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i);
    let y = pos.getY(i);
    let z = pos.getZ(i);

    const angle = Math.atan2(z, x);
    const warp = 1 + Math.sin(angle * 3 + y * 2.1 + 0.5) * 0.14 + Math.cos(angle * 2 - 0.8) * 0.1;
    x *= warp;
    z *= warp;

    // Three deterministic cleavage planes for sharp fractured boulder facets
    const d1 = x * 0.61 + y * 0.72 + z * 0.33;
    if (d1 > 0.76) {
      const p = d1 - 0.76;
      x -= 0.61 * p;
      y -= 0.72 * p;
      z -= 0.33 * p;
    }

    const d2 = -x * 0.68 + y * 0.57 - z * 0.46;
    if (d2 > 0.72) {
      const p = d2 - 0.72;
      x += 0.68 * p;
      y -= 0.57 * p;
      z += 0.46 * p;
    }

    const d3 = x * 0.22 + y * 0.35 - z * 0.91;
    if (d3 > 0.74) {
      const p = d3 - 0.74;
      x -= 0.22 * p;
      y -= 0.35 * p;
      z += 0.91 * p;
    }

    // Ground-planted lower skirt extending down to y = -0.28 to avoid slope air gaps
    y = y < -0.35 ? -0.35 + (y + 0.35) * 0.28 : y;
    pos.setXYZ(i, x, y + 0.25, z);
  }
  pos.needsUpdate = true;

  const flat = toFlatNonIndexedAndDispose(base);
  return bakeNeutralBaseAoColors(flat, -0.08, 0.48);
}

/**
 * Organic multi-faceted 20-triangle angular desert stone with baked base-AO darkening.
 */
export function buildDesertPebbleGeometry(): THREE.BufferGeometry {
  const stone = new THREE.IcosahedronGeometry(0.74, 0);
  const pos = stone.getAttribute('position') as THREE.BufferAttribute;

  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i);
    let y = pos.getY(i);
    let z = pos.getZ(i);

    const angle = Math.atan2(z, x);
    const warp = 1 + Math.sin(angle * 2 + 0.8) * 0.18 + Math.cos(angle * 3 - 0.5) * 0.11;
    x *= warp;
    z *= warp;

    const cleave = x * 0.58 + y * 0.71 - z * 0.4;
    if (cleave > 0.52) {
      const p = cleave - 0.52;
      x -= 0.58 * p;
      y -= 0.71 * p;
      z += 0.4 * p;
    }

    y = y < -0.18 ? -0.18 + (y + 0.18) * 0.25 : y;
    pos.setXYZ(i, x, y + 0.26, z);
  }
  pos.needsUpdate = true;

  const flat = toFlatNonIndexedAndDispose(stone);
  return bakeNeutralBaseAoColors(flat, 0.0, 0.34);
}
