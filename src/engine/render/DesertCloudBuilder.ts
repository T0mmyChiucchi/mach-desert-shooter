import * as THREE from 'three';
import { clamp } from '../../domain/math/Vec3.ts';
import { mergePartsAndDispose, toFlatNonIndexedAndDispose } from './GeometryUtils.ts';

const CLOUD_SUN_WHITE = new THREE.Color(0xfffef8);
const CLOUD_MID_ICE = new THREE.Color(0xedf4fa);
const CLOUD_SHADE_SLATE_HI = new THREE.Color(0x90aac9);
const CLOUD_SHADE_SLATE_LO = new THREE.Color(0x7e9bbd);
const SCRATCH_COLOR = new THREE.Color();

// Consistent prevailing desert jet-stream wind axis (WSW -> ENE)
const WIND_AZIMUTH = -0.38;
const WIND_DIR_X = Math.cos(WIND_AZIMUTH);
const WIND_DIR_Z = Math.sin(WIND_AZIMUTH);

// [azimuthRad, elevationY, distance, length, height, depth, seed]
type CloudBankTuple = readonly [number, number, number, number, number, number, number];
const CLOUD_BANKS: readonly CloudBankTuple[] = [
  [-1.68, 195, 1420, 440, 42, 112, 1.1],
  [-1.18, 255, 1465, 340, 34, 92, 2.3],
  [-2.24, 145, 1445, 420, 32, 108, 3.4],
  [-0.48, 230, 1450, 375, 38, 98, 4.5],
  [0.16, 160, 1415, 410, 32, 104, 5.6],
  [0.86, 275, 1475, 320, 34, 88, 6.7],
  [1.56, 205, 1430, 460, 40, 116, 7.8],
  [2.24, 138, 1425, 360, 28, 94, 8.9],
  [2.94, 245, 1465, 390, 38, 102, 10.1],
  [-2.86, 295, 1485, 315, 34, 84, 11.2],
  [-0.84, 122, 1455, 370, 24, 96, 12.4],
  [0.52, 130, 1450, 350, 25, 92, 13.7],
];

// [azimuthRad, elevationY, distance, length, width, thickness, seed]
type CirrusStreakTuple = readonly [number, number, number, number, number, number, number];
const CIRRUS_STREAKS: readonly CirrusStreakTuple[] = [
  [-1.85, 320, 1390, 560, 38, 9, 1.3],
  [-1.42, 375, 1410, 620, 42, 10, 2.1],
  [-0.92, 340, 1380, 490, 32, 8, 3.7],
  [-0.25, 395, 1420, 580, 36, 9, 4.4],
  [0.42, 330, 1395, 520, 34, 8, 5.9],
  [1.08, 385, 1415, 600, 40, 10, 6.2],
  [1.78, 345, 1385, 550, 36, 9, 7.5],
  [2.45, 365, 1405, 510, 33, 8, 8.8],
  [3.05, 410, 1430, 630, 42, 10, 9.4],
  [-2.52, 355, 1400, 540, 35, 9, 10.6],
  [-1.62, 435, 1435, 460, 28, 7, 11.5],
  [1.38, 445, 1440, 480, 30, 7, 12.9],
];

export interface SculptedDesertCloudGeometries {
  shelfGeo: THREE.BufferGeometry;
  cirrusGeo: THREE.BufferGeometry;
}

/**
 * Builds the 2-draw-call sculpted desert cloud system:
 * 1) Layered wind-sheared stratocumulus & anvil shelf bands with sunlit white tops
 *    and cool steel-blue/slate undersides.
 * 2) Swept high-altitude cirrus streaks aligned along a consistent jet-stream wind axis.
 */
export function buildSculptedDesertCloudGeometries(
  sunDir: THREE.Vector3,
): SculptedDesertCloudGeometries {
  const shelfParts: THREE.BufferGeometry[] = [];
  for (let b = 0; b < CLOUD_BANKS.length; b++) {
    const bank = CLOUD_BANKS[b];
    addBankShelfLayers(bank, sunDir, shelfParts);
  }

  const cirrusParts: THREE.BufferGeometry[] = [];
  for (let c = 0; c < CIRRUS_STREAKS.length; c++) {
    cirrusParts.push(buildCirrusStreak(CIRRUS_STREAKS[c]));
  }

  return {
    shelfGeo: mergePartsAndDispose(shelfParts),
    cirrusGeo: mergePartsAndDispose(cirrusParts),
  };
}

function addBankShelfLayers(
  bank: CloudBankTuple,
  sunDir: THREE.Vector3,
  outParts: THREE.BufferGeometry[],
): void {
  const [azimuthRad, elevationY, distance, length, height, depth, seed] = bank;
  const dirX = Math.cos(azimuthRad);
  const dirZ = Math.sin(azimuthRad);
  const cx = dirX * distance;
  const cz = dirZ * distance;

  // Blend tangential horizon span with wind-corridor alignment so bands sweep cleanly
  const tanX = -dirZ;
  const tanZ = dirX;
  const alignSign = tanX * WIND_DIR_X + tanZ * WIND_DIR_Z >= 0 ? 1 : -1;
  const spanX = tanX * alignSign * 0.72 + WIND_DIR_X * 0.28;
  const spanZ = tanZ * alignSign * 0.72 + WIND_DIR_Z * 0.28;
  const spanYaw = Math.atan2(-spanZ, spanX);

  // 1) Sleek wide primary base deck
  outParts.push(
    buildSculptedShelfPrism(length, height * 0.62, depth, 0.22, spanYaw, cx, elevationY, cz, sunDir),
  );

  // 2) Wind-sheared upper anvil terrace offset slightly downwind
  const anvilOffset = length * (0.12 + 0.08 * Math.sin(seed));
  outParts.push(
    buildSculptedShelfPrism(
      length * 0.56,
      height * 0.85,
      depth * 0.72,
      0.42,
      spanYaw,
      cx + WIND_DIR_X * anvilOffset,
      elevationY + height * 0.34,
      cz + WIND_DIR_Z * anvilOffset,
      sunDir,
    ),
  );

  // 3) Slender upwind feeder tail shelf
  const tailOffset = -length * 0.36;
  const tailYaw = Math.atan2(-WIND_DIR_Z, WIND_DIR_X);
  outParts.push(
    buildSculptedShelfPrism(
      length * 0.44,
      height * 0.36,
      depth * 0.46,
      0.34,
      tailYaw,
      cx + spanX * tailOffset - WIND_DIR_X * 26,
      elevationY - height * 0.08,
      cz + spanZ * tailOffset - WIND_DIR_Z * 26,
      sunDir,
    ),
  );
}

function buildSculptedShelfPrism(
  length: number,
  height: number,
  depth: number,
  crestBias: number,
  yawRad: number,
  worldX: number,
  worldY: number,
  worldZ: number,
  sunDir: THREE.Vector3,
): THREE.BufferGeometry {
  // 6 longitudinal stations along local X, each an 8-point flat-bottomed cloud cross-section
  const stations: ReadonlyArray<readonly [number, number, number]> = [
    // [uFrac (-0.5..0.5), widthScale, heightScale]
    [-0.50, 0.08, 0.14],
    [-0.28, 0.68, 0.56],
    [-0.04, 0.96, 0.86],
    [0.18, 1.0, 1.0],
    [0.37, 0.72, 0.76],
    [0.50, 0.10, 0.18],
  ];

  // Ring profile in (y, z): flat bottom deck, flared mid shoulders, sculpted upper crown
  const ringProfile: ReadonlyArray<readonly [number, number]> = [
    [-0.16, -0.42],
    [-0.16, 0.42],
    [0.06, 0.52],
    [0.44, 0.36],
    [0.86, 0.14],
    [0.86, -0.14],
    [0.44, -0.36],
    [0.06, -0.52],
  ];

  const ringCount = ringProfile.length;
  const cosYaw = Math.cos(yawRad);
  const sinYaw = Math.sin(yawRad);
  const positions: number[] = [];
  const indices: number[] = [];

  for (let s = 0; s < stations.length; s++) {
    const [u, dScale, hScale] = stations[s];
    const lx = u * length;
    const crownShift = (u + 0.5) * crestBias * length * 0.14;

    for (let r = 0; r < ringCount; r++) {
      const [py, pz] = ringProfile[r];
      const ly = py * height * hScale;
      const lz = pz * depth * dScale;

      // Rotate horizontal footprint into world orientation
      const rx = lx * cosYaw + lz * sinYaw;
      const rz = -lx * sinYaw + lz * cosYaw;

      // Apply consistent global wind-shear leaning upper faces downwind
      const topHeightFactor = Math.max(0, ly + 0.16 * height);
      const shearDist = topHeightFactor * 2.15 + crownShift;

      positions.push(
        worldX + rx + WIND_DIR_X * shearDist,
        worldY + ly,
        worldZ + rz + WIND_DIR_Z * shearDist,
      );
    }
  }

  for (let s = 0; s < stations.length - 1; s++) {
    const rowA = s * ringCount;
    const rowB = (s + 1) * ringCount;
    for (let r = 0; r < ringCount; r++) {
      const rNext = (r + 1) % ringCount;
      const a = rowA + r;
      const b = rowA + rNext;
      const c = rowB + rNext;
      const d = rowB + r;
      indices.push(a, d, b, b, d, c);
    }
  }

  // Cap upwind & downwind tips cleanly
  for (let r = 1; r < ringCount - 1; r++) {
    indices.push(0, r, r + 1);
    const tail = (stations.length - 1) * ringCount;
    indices.push(tail, tail + r + 1, tail + r);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setIndex(indices);

  const flat = toFlatNonIndexedAndDispose(geo);
  const flatPos = flat.getAttribute('position') as THREE.BufferAttribute;
  const flatNorm = flat.getAttribute('normal') as THREE.BufferAttribute;
  const colors = new Float32Array(flatPos.count * 3);

  for (let i = 0; i < flatPos.count; i += 3) {
    const nx = flatNorm.getX(i);
    const ny = flatNorm.getY(i);
    const nz = flatNorm.getZ(i);
    const sunDot = clamp(nx * sunDir.x + ny * sunDir.y + nz * sunDir.z, -1, 1);

    if (ny > 0.14) {
      const topT = clamp((ny - 0.14) / 0.72 + Math.max(0, sunDot) * 0.22, 0, 1);
      SCRATCH_COLOR.copy(CLOUD_MID_ICE).lerp(CLOUD_SUN_WHITE, topT);
    } else if (ny < -0.14) {
      const botT = clamp((-ny - 0.14) / 0.76, 0, 1);
      SCRATCH_COLOR.copy(CLOUD_SHADE_SLATE_HI).lerp(CLOUD_SHADE_SLATE_LO, botT);
    } else {
      const sideT = clamp(sunDot * 0.5 + 0.5, 0, 1);
      SCRATCH_COLOR.copy(CLOUD_SHADE_SLATE_HI).lerp(CLOUD_SUN_WHITE, sideT * 0.78);
    }

    for (let k = 0; k < 3; k++) {
      const idx = (i + k) * 3;
      colors[idx] = SCRATCH_COLOR.r;
      colors[idx + 1] = SCRATCH_COLOR.g;
      colors[idx + 2] = SCRATCH_COLOR.b;
    }
  }

  flat.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return flat;
}

function buildCirrusStreak(spec: CirrusStreakTuple): THREE.BufferGeometry {
  const [azimuthRad, elevationY, distance, length, width, thickness, seed] = spec;
  const cx = Math.cos(azimuthRad) * distance;
  const cz = Math.sin(azimuthRad) * distance;
  const perpX = -WIND_DIR_Z;
  const perpZ = WIND_DIR_X;

  // 6 stations along wind direction forming a swept, slightly curved thin ribbon blade
  const uStations = [-0.5, -0.32, -0.08, 0.14, 0.34, 0.5];
  const widthProfile = [0.02, 0.58, 1.0, 0.94, 0.52, 0.02];
  const maskProfile = [0.0, 0.65, 1.0, 0.95, 0.55, 0.0];

  const positions: number[] = [];
  const colors: number[] = [];
  const masks: number[] = [];
  const indices: number[] = [];

  for (let s = 0; s < uStations.length; s++) {
    const u = uStations[s];
    const along = u * length;
    const halfW = width * 0.5 * widthProfile[s];
    const halfH = thickness * 0.5 * widthProfile[s];
    const arcLift = Math.sin((u + 0.5) * Math.PI) * thickness * 1.4;
    const curveSweep = (u * u - 0.1) * width * 0.45 * Math.sin(seed);

    const bx = cx + WIND_DIR_X * along + perpX * curveSweep;
    const by = elevationY + arcLift;
    const bz = cz + WIND_DIR_Z * along + perpZ * curveSweep;

    const coreMask = maskProfile[s];
    // 4 vertices per station: left edge, top crest, right edge, bottom ridge
    positions.push(
      bx - perpX * halfW, by, bz - perpZ * halfW,
      bx, by + halfH, bz,
      bx + perpX * halfW, by, bz + perpZ * halfW,
      bx, by - halfH * 0.55, bz,
    );

    masks.push(0.0, coreMask, 0.0, coreMask * 0.55);

    colors.push(
      CLOUD_MID_ICE.r, CLOUD_MID_ICE.g, CLOUD_MID_ICE.b,
      CLOUD_SUN_WHITE.r, CLOUD_SUN_WHITE.g, CLOUD_SUN_WHITE.b,
      CLOUD_MID_ICE.r, CLOUD_MID_ICE.g, CLOUD_MID_ICE.b,
      CLOUD_SHADE_SLATE_HI.r, CLOUD_SHADE_SLATE_HI.g, CLOUD_SHADE_SLATE_HI.b,
    );
  }

  for (let s = 0; s < uStations.length - 1; s++) {
    const a = s * 4;
    const b = (s + 1) * 4;
    for (let r = 0; r < 4; r++) {
      const rn = (r + 1) % 4;
      indices.push(a + r, b + r, a + rn, a + rn, b + r, b + rn);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.setAttribute('aMask', new THREE.Float32BufferAttribute(masks, 1));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}
