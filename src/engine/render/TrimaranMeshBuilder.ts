import * as THREE from 'three';
import { mergePartsAndDispose } from './GeometryUtils.ts';

export interface TrimaranPartGeometries {
  silverGeo: THREE.BufferGeometry;
  darkGeo: THREE.BufferGeometry;
  goldGeo: THREE.BufferGeometry;
  canopyGeo: THREE.BufferGeometry;
  throatGeo: THREE.BufferGeometry;
}

/**
 * Composes the 3-pod trimaran hover-speeder geometry groups from crisp faceted primitives:
 * tapered dark nose, silver mid hull, cyan-white dorsal canopy strip, rear core block,
 * twin gold-banded brushed-steel outboard nacelles, recessed thruster nozzles, and fins.
 */
export function buildTrimaranPartGeometries(): TrimaranPartGeometries {
  const silverParts: THREE.BufferGeometry[] = [];
  const darkParts: THREE.BufferGeometry[] = [];
  const goldParts: THREE.BufferGeometry[] = [];
  const canopyParts: THREE.BufferGeometry[] = [];
  const throatParts: THREE.BufferGeometry[] = [];

  buildCentralFuselage(silverParts, darkParts, canopyParts, throatParts);
  buildOutboardNacelles(silverParts, darkParts, goldParts, throatParts);
  buildCrossStrutsAndFins(silverParts, darkParts);

  return {
    silverGeo: mergePartsAndDispose(silverParts),
    darkGeo: mergePartsAndDispose(darkParts),
    goldGeo: mergePartsAndDispose(goldParts),
    canopyGeo: mergePartsAndDispose(canopyParts),
    throatGeo: mergePartsAndDispose(throatParts),
  };
}

function buildCentralFuselage(
  silverParts: THREE.BufferGeometry[],
  darkParts: THREE.BufferGeometry[],
  canopyParts: THREE.BufferGeometry[],
  throatParts: THREE.BufferGeometry[],
): void {
  const noseCone = new THREE.ConeGeometry(0.46, 3.15, 6);
  noseCone.rotateX(-Math.PI / 2);
  noseCone.scale(0.95, 0.5, 1);
  noseCone.translate(0, -0.02, -3.55);
  darkParts.push(noseCone);

  const noseCollar = new THREE.CylinderGeometry(0.44, 0.56, 0.62, 8);
  noseCollar.rotateX(Math.PI / 2);
  noseCollar.scale(1.06, 0.54, 1);
  noseCollar.translate(0, 0.0, -1.7);
  darkParts.push(noseCollar);

  const chinKeel = new THREE.BoxGeometry(0.18, 0.2, 2.3);
  chinKeel.translate(0, -0.17, -2.55);
  darkParts.push(chinKeel);

  const midHull = new THREE.CylinderGeometry(0.56, 0.63, 3.1, 8);
  midHull.rotateX(Math.PI / 2);
  midHull.scale(1.08, 0.56, 1);
  midHull.translate(0, 0.02, 0.12);
  silverParts.push(midHull);

  const bellyPlate = new THREE.BoxGeometry(0.84, 0.22, 2.75);
  bellyPlate.translate(0, -0.18, 0.22);
  silverParts.push(bellyPlate);

  for (let side = -1; side <= 1; side += 2) {
    const spineRail = new THREE.BoxGeometry(0.14, 0.12, 2.25);
    spineRail.translate(side * 0.34, 0.28, 0.02);
    silverParts.push(spineRail);
  }

  const canopyBezel = new THREE.BoxGeometry(0.52, 0.15, 2.1);
  canopyBezel.rotateX(0.08);
  canopyBezel.translate(0, 0.32, -0.4);
  darkParts.push(canopyBezel);

  const canopyFront = new THREE.BoxGeometry(0.36, 0.13, 1.0);
  canopyFront.rotateX(0.16);
  canopyFront.translate(0, 0.39, -0.84);
  canopyParts.push(canopyFront);

  const canopySpine = new THREE.BoxGeometry(0.28, 0.11, 1.15);
  canopySpine.rotateX(0.03);
  canopySpine.translate(0, 0.41, 0.16);
  canopyParts.push(canopySpine);

  const rearCore = new THREE.BoxGeometry(0.9, 0.54, 1.15);
  rearCore.translate(0, 0.04, 2.12);
  darkParts.push(rearCore);

  const rearVent = new THREE.BoxGeometry(0.42, 0.08, 0.42);
  rearVent.translate(0, 0.32, 2.05);
  canopyParts.push(rearVent);

  const centerNozzle = buildRecessedNozzleGeometry(0.34, 0.28, 0.2, 0.44, 10);
  centerNozzle.translate(0, 0.04, 2.66);
  darkParts.push(centerNozzle);

  const centerThroat = new THREE.CircleGeometry(0.19, 10);
  centerThroat.translate(0, 0.04, 2.78);
  throatParts.push(centerThroat);
}

function buildOutboardNacelles(
  silverParts: THREE.BufferGeometry[],
  darkParts: THREE.BufferGeometry[],
  goldParts: THREE.BufferGeometry[],
  throatParts: THREE.BufferGeometry[],
): void {
  const podX = 1.62;
  const podY = 0.04;

  for (let side = -1; side <= 1; side += 2) {
    const cx = side * podX;

    const noseCap = new THREE.CylinderGeometry(0.17, 0.49, 0.94, 10);
    noseCap.rotateX(Math.PI / 2);
    noseCap.translate(cx, podY, -1.2);
    silverParts.push(noseCap);

    const tipCone = new THREE.ConeGeometry(0.17, 0.42, 10);
    tipCone.rotateX(-Math.PI / 2);
    tipCone.translate(cx, podY, -1.86);
    darkParts.push(tipCone);

    const barrel = new THREE.CylinderGeometry(0.49, 0.48, 3.1, 10);
    barrel.rotateX(Math.PI / 2);
    barrel.translate(cx, podY, 0.8);
    silverParts.push(barrel);

    const podSpine = new THREE.BoxGeometry(0.16, 0.12, 2.35);
    podSpine.translate(cx, podY + 0.46, 0.8);
    darkParts.push(podSpine);

    const frontGoldBand = new THREE.CylinderGeometry(0.515, 0.515, 0.26, 10);
    frontGoldBand.rotateX(Math.PI / 2);
    frontGoldBand.translate(cx, podY, -0.5);
    goldParts.push(frontGoldBand);

    const rearGoldBand = new THREE.CylinderGeometry(0.515, 0.515, 0.3, 10);
    rearGoldBand.rotateX(Math.PI / 2);
    rearGoldBand.translate(cx, podY, 2.08);
    goldParts.push(rearGoldBand);

    const nozzle = buildRecessedNozzleGeometry(0.5, 0.44, 0.31, 0.68, 12);
    nozzle.translate(cx, podY, 2.34);
    darkParts.push(nozzle);

    const throatDisc = new THREE.CircleGeometry(0.3, 12);
    throatDisc.translate(cx, podY, 2.52);
    throatParts.push(throatDisc);

    // Aligned with PlayerWeaponSystem forward muzzle offset (±1.95, -0.15, -2.2)
    const cannonMount = new THREE.BoxGeometry(0.28, 0.16, 0.85);
    cannonMount.translate(side * 1.78, -0.12, -0.65);
    darkParts.push(cannonMount);

    const cannonBarrel = new THREE.CylinderGeometry(0.085, 0.115, 1.75, 6);
    cannonBarrel.rotateX(Math.PI / 2);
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
    dorsalFin.rotateX(-0.18);
    dorsalFin.rotateZ(-side * 0.24);
    dorsalFin.translate(side * 1.68, 0.58, 1.85);
    darkParts.push(dorsalFin);
  }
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
    new THREE.Vector2(baseRadius * 1.04, depth * 0.22),
    new THREE.Vector2(rimOuterRadius, depth),
    new THREE.Vector2(innerRadius + 0.04, depth),
    new THREE.Vector2(innerRadius, depth * 0.22),
    new THREE.Vector2(0.001, depth * 0.22),
  ];
  const lathe = new THREE.LatheGeometry(profile, segments);
  lathe.rotateX(Math.PI / 2);
  return lathe;
}
