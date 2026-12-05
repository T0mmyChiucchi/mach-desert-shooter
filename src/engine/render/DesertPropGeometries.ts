import * as THREE from 'three';
import {
  bakeSandstoneStrataColors,
  buildFlutedRockColumn,
  buildJaggedSpireColumn,
  type RingProfile,
} from './DesertRockBuilder.ts';
import { mergePartsAndDispose } from './GeometryUtils.ts';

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
  return bakeSandstoneStrataColors(merged, 34, 3.8);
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
  return bakeSandstoneStrataColors(merged, 42, 3.8);
}

/**
 * Multi-tier jagged Monument Valley Canyon Ridge with stepped vertical ribs and
 * serrated craggy red-orange spires.
 */
export function buildCanyonRidgeGeometry(): THREE.BufferGeometry {
  const centralSpire = buildJaggedSpireColumn(
    [
      { y: 0, radius: 13.0 },
      { y: 7.4, radius: 9.0 },
      { y: 12.2, radius: 7.2 },
      { y: 24.5, radius: 5.6 },
      { y: 34.0, radius: 3.8 },
      { y: 41.2, radius: 2.1 },
    ],
    10,
    0.22,
    1.7,
    2.8,
    4.8,
  );

  const westPeak = buildJaggedSpireColumn(
    [
      { y: 0, radius: 9.6 },
      { y: 6.6, radius: 6.4 },
      { y: 16.5, radius: 4.8 },
      { y: 26.0, radius: 3.1 },
      { y: 33.0, radius: 1.7 },
    ],
    9,
    0.2,
    3.9,
    2.3,
    4.0,
  );
  westPeak.rotateY(0.42);
  westPeak.translate(-7.0, 0, -2.1);

  const eastWall = buildJaggedSpireColumn(
    [
      { y: 0, radius: 8.6 },
      { y: 6.0, radius: 5.8 },
      { y: 15.0, radius: 4.2 },
      { y: 24.0, radius: 2.7 },
      { y: 27.5, radius: 1.8 },
    ],
    8,
    0.21,
    5.4,
    1.9,
    3.2,
  );
  eastWall.rotateY(-0.36);
  eastWall.translate(7.6, 0, 1.8);

  const frontCrag = buildJaggedSpireColumn(
    [
      { y: 0, radius: 6.2 },
      { y: 5.4, radius: 4.0 },
      { y: 13.0, radius: 2.6 },
      { y: 18.2, radius: 1.2 },
    ],
    7,
    0.2,
    2.5,
    1.4,
    2.8,
  );
  frontCrag.translate(-2.0, 0, 5.2);

  const backTalus = buildFlutedRockColumn(
    [
      { y: 0, radius: 7.8 },
      { y: 6.4, radius: 5.2 },
      { y: 11.8, radius: 3.6 },
      { y: 13.8, radius: 3.0 },
    ],
    8,
    0.18,
    6.1,
  );
  backTalus.translate(3.1, 0, -4.6);

  const merged = mergePartsAndDispose([
    centralSpire,
    westPeak,
    eastWall,
    frontCrag,
    backTalus,
  ]);
  return bakeSandstoneStrataColors(merged, 46, 3.8);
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
  return bakeSandstoneStrataColors(merged, 5.4, 1.8);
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
  return bakeSandstoneStrataColors(merged, 28.2, 3.2);
}
