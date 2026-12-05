import * as THREE from 'three';
import { mergePartsAndDispose, toFlatNonIndexedAndDispose } from './GeometryUtils.ts';

export interface TrimaranPartGeometries {
  silverGeo: THREE.BufferGeometry;
  darkGeo: THREE.BufferGeometry;
  goldGeo: THREE.BufferGeometry;
  canopyGeo: THREE.BufferGeometry;
  throatGeo: THREE.BufferGeometry;
  reactorCoreGeo: THREE.BufferGeometry;
}

const NAC_SEGMENTS = 24;
const POD_X = 1.62;
const POD_Y = 0.04;

/**
 * Composes the 3-pod trimaran Mach-interceptor geometry groups:
 * ribbed dark charcoal tapered nose, smooth brushed-silver mid-body, dark stealth underside,
 * smooth cyan-blue dorsal canopy strip, recessed circular rear reactor housing + core,
 * and 24-segment smooth brushed-gunmetal outboard nacelles with machined seams and gold collars.
 */
export function buildTrimaranPartGeometries(): TrimaranPartGeometries {
  const silverParts: THREE.BufferGeometry[] = [];
  const darkParts: THREE.BufferGeometry[] = [];
  const goldParts: THREE.BufferGeometry[] = [];
  const canopyParts: THREE.BufferGeometry[] = [];
  const throatParts: THREE.BufferGeometry[] = [];
  const reactorCoreParts: THREE.BufferGeometry[] = [];

  buildCentralFuselage(silverParts, darkParts, canopyParts, reactorCoreParts);
  buildOutboardNacelles(silverParts, darkParts, goldParts, throatParts);
  buildCrossStrutsAndFins(silverParts, darkParts);

  return {
    silverGeo: mergePartsAndDispose(silverParts),
    darkGeo: mergePartsAndDispose(darkParts),
    goldGeo: mergePartsAndDispose(goldParts),
    canopyGeo: mergePartsAndDispose(canopyParts),
    throatGeo: mergePartsAndDispose(throatParts),
    reactorCoreGeo: mergePartsAndDispose(reactorCoreParts),
  };
}

function buildCentralFuselage(
  silverParts: THREE.BufferGeometry[],
  darkParts: THREE.BufferGeometry[],
  canopyParts: THREE.BufferGeometry[],
  reactorCoreParts: THREE.BufferGeometry[],
): void {
  // Sleek dark charcoal tapered nose cone (faceted stealth bevels preserved under smooth shader)
  const noseLen = 3.32;
  const noseCenterZ = -3.48;
  const noseBaseRadius = 0.45;
  const noseScaleX = 0.96;
  const noseScaleY = 0.48;

  const rawNoseCone = new THREE.ConeGeometry(noseBaseRadius, noseLen, 8);
  rawNoseCone.rotateX(-Math.PI / 2);
  rawNoseCone.scale(noseScaleX, noseScaleY, 1);
  const noseCone = toFlatNonIndexedAndDispose(rawNoseCone);
  noseCone.translate(0, -0.01, noseCenterZ);
  darkParts.push(noseCone);

  // Structural circumferential ribs & beveled dorsal/side plating along the nose taper
  const ribFractions = [0.24, 0.44, 0.64, 0.84];
  for (let i = 0; i < ribFractions.length; i++) {
    const frac = ribFractions[i];
    const ribZ = noseCenterZ + (frac - 0.5) * noseLen;
    const ribRadius = frac * noseBaseRadius + 0.028;
    const rawRib = new THREE.CylinderGeometry(ribRadius * 0.96, ribRadius * 1.03, 0.11, 8);
    rawRib.rotateX(-Math.PI / 2);
    rawRib.scale(noseScaleX, noseScaleY, 1);
    const rib = toFlatNonIndexedAndDispose(rawRib);
    rib.translate(0, -0.01, ribZ);
    darkParts.push(rib);
  }

  // Dorsal nose spine & twin beveled lateral nose chines
  const dorsalNoseRidge = new THREE.BoxGeometry(0.14, 0.09, 2.25);
  dorsalNoseRidge.rotateX(-0.065);
  dorsalNoseRidge.translate(0, 0.11, -3.02);
  darkParts.push(dorsalNoseRidge);

  for (let side = -1; side <= 1; side += 2) {
    const sideChine = new THREE.BoxGeometry(0.11, 0.08, 1.9);
    sideChine.rotateY(side * 0.17);
    sideChine.translate(side * 0.31, -0.02, -2.55);
    darkParts.push(sideChine);
  }

  const rawCollar = new THREE.CylinderGeometry(0.45, 0.57, 0.68, 8);
  rawCollar.rotateX(-Math.PI / 2);
  rawCollar.scale(1.06, 0.54, 1);
  const noseCollar = toFlatNonIndexedAndDispose(rawCollar);
  noseCollar.translate(0, 0.0, -1.66);
  darkParts.push(noseCollar);

  const chinKeel = new THREE.BoxGeometry(0.22, 0.21, 2.5);
  chinKeel.translate(0, -0.17, -2.42);
  darkParts.push(chinKeel);

  // Smooth brushed-silver mid-body
  const midHull = new THREE.CylinderGeometry(0.57, 0.64, 3.08, 20);
  midHull.rotateX(-Math.PI / 2);
  midHull.scale(1.08, 0.56, 1);
  midHull.translate(0, 0.03, 0.12);
  silverParts.push(midHull);

  for (let side = -1; side <= 1; side += 2) {
    const spineRail = new THREE.BoxGeometry(0.15, 0.12, 2.3);
    spineRail.translate(side * 0.35, 0.29, 0.05);
    silverParts.push(spineRail);
  }

  // Dark stealth underside plates & ventral splitter keel
  const bellyPlate = new THREE.BoxGeometry(0.92, 0.22, 2.9);
  bellyPlate.translate(0, -0.18, 0.18);
  darkParts.push(bellyPlate);

  const bellyKeel = new THREE.BoxGeometry(0.42, 0.16, 2.35);
  bellyKeel.translate(0, -0.25, -0.2);
  darkParts.push(bellyKeel);

  // Luminous smooth cyan-blue dorsal cockpit canopy strip in dark bezel
  const canopyBezel = new THREE.BoxGeometry(0.54, 0.15, 2.24);
  canopyBezel.rotateX(-0.04);
  canopyBezel.translate(0, 0.31, -0.36);
  darkParts.push(canopyBezel);

  const canopyFront = new THREE.CapsuleGeometry(0.165, 0.88, 6, 16);
  canopyFront.rotateX(Math.PI / 2 - 0.13);
  canopyFront.scale(1.18, 0.54, 1);
  canopyFront.translate(0, 0.36, -0.84);
  canopyParts.push(canopyFront);

  const canopySpine = new THREE.CapsuleGeometry(0.135, 1.05, 6, 16);
  canopySpine.rotateX(Math.PI / 2 - 0.02);
  canopySpine.scale(1.12, 0.52, 1);
  canopySpine.translate(0, 0.41, 0.16);
  canopyParts.push(canopySpine);

  // Aft reactor bulkhead & recessed circular blue reactor core
  const rearCore = new THREE.BoxGeometry(0.94, 0.64, 1.18);
  rearCore.translate(0, 0.04, 2.12);
  darkParts.push(rearCore);

  const rearCowling = new THREE.CylinderGeometry(0.42, 0.48, 0.82, 16);
  rearCowling.rotateX(Math.PI / 2);
  rearCowling.scale(1.12, 0.72, 1);
  rearCowling.translate(0, 0.08, 2.15);
  silverParts.push(rearCowling);

  const rearVent = new THREE.BoxGeometry(0.44, 0.08, 0.48);
  rearVent.translate(0, 0.37, 2.02);
  canopyParts.push(rearVent);

  // Recessed dark reactor housing ring on back face of central fuselage (z = 2.66..2.89)
  const reactorHousing = buildRecessedNozzleGeometry(0.35, 0.32, 0.225, 0.23, NAC_SEGMENTS);
  reactorHousing.translate(0, 0.04, 2.66);
  darkParts.push(reactorHousing);

  // Glowing electric-blue circular reactor core disc + convex core dome inside the recess
  const reactorDisc = new THREE.CircleGeometry(0.225, NAC_SEGMENTS);
  reactorDisc.translate(0, 0.04, 2.715);
  reactorCoreParts.push(reactorDisc);

  const reactorDome = new THREE.SphereGeometry(0.155, 20, 10, 0, Math.PI * 2, 0, Math.PI * 0.5);
  reactorDome.rotateX(Math.PI / 2);
  reactorDome.scale(1, 1, 0.42);
  reactorDome.translate(0, 0.04, 2.715);
  reactorCoreParts.push(reactorDome);
}

const BARREL_SEGMENTS: ReadonlyArray<readonly [number, number, number, number]> = [
  [-0.69, 0.08, 0.49, 0.49],
  [0.125, 0.94, 0.49, 0.488],
  [0.985, 1.66, 0.488, 0.484],
  [1.705, 2.34, 0.484, 0.48],
];
const SEAM_ZS = [0.102, 0.962, 1.682] as const;

function buildOutboardNacelles(
  silverParts: THREE.BufferGeometry[],
  darkParts: THREE.BufferGeometry[],
  goldParts: THREE.BufferGeometry[],
  throatParts: THREE.BufferGeometry[],
): void {
  for (let side = -1; side <= 1; side += 2) {
    const cx = side * POD_X;

    // Smooth ogive brushed-gunmetal nose cap (24 radial segments)
    const noseCap = buildOgiveNoseGeometry(0.165, 0.49, 0.94, NAC_SEGMENTS);
    noseCap.translate(cx, POD_Y, -1.67);
    silverParts.push(noseCap);

    // Smooth dark forward spike cone + recessed intake collar
    const tipCone = new THREE.ConeGeometry(0.165, 0.44, NAC_SEGMENTS);
    tipCone.rotateX(-Math.PI / 2);
    tipCone.translate(cx, POD_Y, -1.89);
    darkParts.push(tipCone);

    const intakeRing = new THREE.CylinderGeometry(0.474, 0.474, 0.08, NAC_SEGMENTS);
    intakeRing.rotateX(-Math.PI / 2);
    intakeRing.translate(cx, POD_Y, -0.71);
    darkParts.push(intakeRing);

    // Smooth 24-segment brushed-gunmetal nacelle segments separated by recessed dark panel seams
    for (let s = 0; s < BARREL_SEGMENTS.length; s++) {
      const [z0, z1, rFront, rBack] = BARREL_SEGMENTS[s];
      const seg = new THREE.CylinderGeometry(rFront, rBack, z1 - z0, NAC_SEGMENTS);
      seg.rotateX(-Math.PI / 2);
      seg.translate(cx, POD_Y, (z0 + z1) * 0.5);
      silverParts.push(seg);
    }

    for (let s = 0; s < SEAM_ZS.length; s++) {
      const seam = new THREE.CylinderGeometry(0.47, 0.47, 0.075, NAC_SEGMENTS);
      seam.rotateX(-Math.PI / 2);
      seam.translate(cx, POD_Y, SEAM_ZS[s]);
      darkParts.push(seam);
    }

    // Dorsal spine & stealth dark underside skid along each nacelle
    const podSpine = new THREE.BoxGeometry(0.16, 0.11, 2.38);
    podSpine.translate(cx, POD_Y + 0.46, 0.8);
    darkParts.push(podSpine);

    const podStealthBelly = new THREE.BoxGeometry(0.38, 0.10, 2.55);
    podStealthBelly.translate(cx, POD_Y - 0.45, 0.8);
    darkParts.push(podStealthBelly);

    // Bold, smooth bright yellow-gold (#ffc629) beveled front & rear accent collar bands
    const frontGoldBand = buildBeveledCollarGeometry(0.49, 0.518, 0.26, NAC_SEGMENTS);
    frontGoldBand.translate(cx, POD_Y, -0.5);
    goldParts.push(frontGoldBand);

    const rearGoldBand = buildBeveledCollarGeometry(0.484, 0.518, 0.3, NAC_SEGMENTS);
    rearGoldBand.translate(cx, POD_Y, 2.08);
    goldParts.push(rearGoldBand);

    // Smooth 24-segment recessed rear exhaust nozzle & glowing nozzle throat aligned with twin beams
    const nozzle = buildRecessedNozzleGeometry(0.495, 0.44, 0.31, 0.68, NAC_SEGMENTS);
    nozzle.translate(cx, POD_Y, 2.34);
    darkParts.push(nozzle);

    const throatDisc = new THREE.CircleGeometry(0.305, NAC_SEGMENTS);
    throatDisc.translate(cx, POD_Y, 2.52);
    throatParts.push(throatDisc);

    // Aligned with PlayerWeaponSystem forward muzzle offset (±1.95, -0.15, -2.2)
    const cannonMount = new THREE.BoxGeometry(0.28, 0.16, 0.85);
    cannonMount.translate(side * 1.78, -0.12, -0.65);
    darkParts.push(cannonMount);

    const cannonBarrel = new THREE.CylinderGeometry(0.085, 0.115, 1.75, 14);
    cannonBarrel.rotateX(-Math.PI / 2);
    cannonBarrel.translate(side * 1.95, -0.15, -1.4);
    darkParts.push(cannonBarrel);
  }
}

function buildCrossStrutsAndFins(
  silverParts: THREE.BufferGeometry[],
  darkParts: THREE.BufferGeometry[],
): void {
  for (let side = -1; side <= 1; side += 2) {
    const fwdStrut = new THREE.BoxGeometry(1.36, 0.13, 0.72);
    fwdStrut.rotateY(side * 0.18);
    fwdStrut.translate(side * 1.02, -0.02, 0.08);
    darkParts.push(fwdStrut);

    const aftStrut = new THREE.BoxGeometry(1.28, 0.18, 0.58);
    aftStrut.rotateY(-side * 0.08);
    aftStrut.translate(side * 1.02, 0.04, 1.62);
    darkParts.push(aftStrut);

    const outerWinglet = new THREE.BoxGeometry(0.92, 0.075, 1.05);
    outerWinglet.rotateY(-side * 0.34);
    outerWinglet.rotateZ(side * 0.22);
    outerWinglet.translate(side * 2.26, 0.11, 1.76);
    silverParts.push(outerWinglet);

    const dorsalFin = new THREE.BoxGeometry(0.075, 0.38, 0.92);
    dorsalFin.rotateX(0.22);
    dorsalFin.rotateZ(-side * 0.24);
    dorsalFin.translate(side * 1.68, 0.58, 1.85);
    darkParts.push(dorsalFin);
  }
}

function buildOgiveNoseGeometry(
  tipRadius: number,
  baseRadius: number,
  length: number,
  segments: number,
): THREE.BufferGeometry {
  const stations = 7;
  const profile: THREE.Vector2[] = [];
  for (let i = 0; i <= stations; i++) {
    const t = i / stations;
    const ease = Math.sin(t * Math.PI * 0.5);
    const r = tipRadius + (baseRadius - tipRadius) * ease;
    profile.push(new THREE.Vector2(r, t * length));
  }
  const lathe = new THREE.LatheGeometry(profile, segments);
  lathe.rotateX(Math.PI / 2);
  return lathe;
}

function buildBeveledCollarGeometry(
  innerRadius: number,
  outerRadius: number,
  width: number,
  segments: number,
): THREE.BufferGeometry {
  const half = width * 0.5;
  const bevel = width * 0.16;
  const profile = [
    new THREE.Vector2(innerRadius, -half),
    new THREE.Vector2(outerRadius, -half + bevel),
    new THREE.Vector2(outerRadius, half - bevel),
    new THREE.Vector2(innerRadius, half),
  ];
  const lathe = new THREE.LatheGeometry(profile, segments);
  lathe.rotateX(Math.PI / 2);
  return lathe;
}

function buildRecessedNozzleGeometry(
  baseRadius: number,
  rimOuterRadius: number,
  innerRadius: number,
  depth: number,
  segments: number,
): THREE.BufferGeometry {
  const profile = [
    new THREE.Vector2(baseRadius, 0),
    new THREE.Vector2(baseRadius * 1.03, depth * 0.22),
    new THREE.Vector2(rimOuterRadius, depth),
    new THREE.Vector2(innerRadius + 0.04, depth),
    new THREE.Vector2(innerRadius, depth * 0.22),
    new THREE.Vector2(0.001, depth * 0.22),
  ];
  const lathe = new THREE.LatheGeometry(profile, segments);
  lathe.rotateX(Math.PI / 2);
  return lathe;
}
