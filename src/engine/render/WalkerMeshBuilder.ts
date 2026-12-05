import * as THREE from 'three';
import { mergePartsAndDispose, toFlatNonIndexedAndDispose } from './GeometryUtils.ts';

export interface WalkerPartGeometries {
  carapaceGeo: THREE.BufferGeometry;
  trimGeo: THREE.BufferGeometry;
  coreGeo: THREE.BufferGeometry;
  upperLegGeo: THREE.BufferGeometry;
  kneeJointGeo: THREE.BufferGeometry;
  lowerLegGeo: THREE.BufferGeometry;
  stompRingGeo: THREE.BufferGeometry;
}

export const WALKER_HIP_SOCKETS: readonly [number, number, number][] = [
  [-7.8, -0.75, -8.2],
  [7.8, -0.75, -8.2],
  [-7.8, -0.75, 8.2],
  [7.8, -0.75, 8.2],
];

/**
 * Builds the Giant Spider-Walker procedural mesh kit:
 * sleek faceted armored carapace with angled side skirts, gunmetal mechanical trim &
 * belly core cradle, glowing spherical belly core, and spindly double-jointed truss legs.
 */
export function buildWalkerPartGeometries(): WalkerPartGeometries {
  const carapaceGeo = buildCarapaceGeometry();
  const trimGeo = buildTrimGeometry();
  const coreGeo = new THREE.SphereGeometry(3.65, 20, 14);
  const upperLegGeo = buildUpperLegGeometry();
  const kneeJointGeo = buildKneeJointGeometry();
  const lowerLegGeo = buildLowerLegGeometry();
  const stompRingGeo = new THREE.RingGeometry(0.90, 1.0, 48);
  stompRingGeo.rotateX(-Math.PI / 2);

  return {
    carapaceGeo,
    trimGeo,
    coreGeo,
    upperLegGeo,
    kneeJointGeo,
    lowerLegGeo,
    stompRingGeo,
  };
}

function buildCarapaceGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];

  // Broad, sleek octagonal faceted upper shell (leaves ventral bay open for sphere core)
  const rawMainHull = new THREE.CylinderGeometry(5.6, 8.2, 15.8, 8);
  rawMainHull.rotateX(Math.PI / 2);
  rawMainHull.scale(1.24, 0.34, 1.0);
  const mainHull = toFlatNonIndexedAndDispose(rawMainHull);
  mainHull.translate(0, 1.85, 0.2);
  parts.push(mainHull);

  // Peaked dorsal armor ridge / spine cowling
  const rawDorsalCrest = new THREE.CylinderGeometry(2.8, 5.1, 15.2, 6);
  rawDorsalCrest.rotateX(Math.PI / 2);
  rawDorsalCrest.scale(1.16, 0.36, 1.0);
  const dorsalCrest = toFlatNonIndexedAndDispose(rawDorsalCrest);
  dorsalCrest.translate(0, 3.35, 0.45);
  parts.push(dorsalCrest);

  // Sloped angular arachnid prow mandible
  const rawProw = new THREE.CylinderGeometry(1.45, 5.2, 7.8, 6);
  rawProw.rotateX(Math.PI / 2 + 0.11);
  rawProw.scale(1.18, 0.40, 1.0);
  const prow = toFlatNonIndexedAndDispose(rawProw);
  prow.translate(0, 1.35, -10.8);
  parts.push(prow);

  // Swept rear reactor bustle
  const rawRearBustle = new THREE.CylinderGeometry(4.4, 2.3, 6.4, 6);
  rawRearBustle.rotateX(Math.PI / 2 - 0.08);
  rawRearBustle.scale(1.2, 0.42, 1.0);
  const rearBustle = toFlatNonIndexedAndDispose(rawRearBustle);
  rearBustle.translate(0, 2.0, 10.6);
  parts.push(rearBustle);

  // Angled side armor skirts & brow cheek plates
  for (let side = -1; side <= 1; side += 2) {
    const mainSkirt = new THREE.BoxGeometry(3.85, 0.72, 17.6);
    mainSkirt.rotateZ(side * -0.48);
    mainSkirt.translate(side * 7.85, 0.55, 0.2);
    parts.push(mainSkirt);

    const frontSkirt = new THREE.BoxGeometry(3.2, 0.65, 6.8);
    frontSkirt.rotateZ(side * -0.46);
    frontSkirt.rotateY(side * -0.34);
    frontSkirt.translate(side * 6.55, 0.65, -9.2);
    parts.push(frontSkirt);

    const rearSkirt = new THREE.BoxGeometry(3.15, 0.65, 6.2);
    rearSkirt.rotateZ(side * -0.46);
    rearSkirt.rotateY(side * 0.28);
    rearSkirt.translate(side * 6.55, 0.78, 9.2);
    parts.push(rearSkirt);

    const browPlate = new THREE.BoxGeometry(3.0, 1.15, 6.0);
    browPlate.rotateZ(side * -0.32);
    browPlate.rotateY(side * -0.22);
    browPlate.translate(side * 4.1, 1.45, -10.1);
    parts.push(browPlate);
  }

  // Faceted hip pauldron hoods above leg sockets
  for (let i = 0; i < WALKER_HIP_SOCKETS.length; i++) {
    const [hx, hy, hz] = WALKER_HIP_SOCKETS[i];
    const side = hx < 0 ? -1 : 1;
    const rawHood = new THREE.CylinderGeometry(1.9, 2.6, 2.5, 6);
    rawHood.scale(1.05, 0.68, 1.18);
    rawHood.rotateZ(side * -0.34);
    const hood = toFlatNonIndexedAndDispose(rawHood);
    hood.translate(hx * 0.98, hy + 1.05, hz);
    parts.push(hood);
  }

  return mergePartsAndDispose(parts);
}

function buildTrimGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];

  // Dorsal heat-vent ribs along spine crest
  for (let i = 0; i < 5; i++) {
    const z = -5.2 + i * 2.65;
    const rib = new THREE.BoxGeometry(4.6, 0.45, 0.62);
    rib.translate(0, 4.02, z);
    parts.push(rib);
  }

  // Belly core upper retaining collar & 4 angled cradle claws (keeps core brightly visible)
  const rawCollar = new THREE.TorusGeometry(4.05, 0.42, 6, 12);
  rawCollar.rotateX(Math.PI / 2);
  const collar = toFlatNonIndexedAndDispose(rawCollar);
  collar.translate(0, -1.25, 0);
  parts.push(collar);

  for (let sx = -1; sx <= 1; sx += 2) {
    for (let sz = -1; sz <= 1; sz += 2) {
      const claw = new THREE.BoxGeometry(0.62, 2.9, 0.85);
      claw.rotateZ(sx * 0.38);
      claw.rotateX(sz * -0.38);
      claw.translate(sx * 3.05, -2.5, sz * 3.05);
      parts.push(claw);
    }
  }

  // Twin forward chin-mounted heavy plasma cannons & rear exhaust vents
  for (let side = -1; side <= 1; side += 2) {
    const rawCannon = new THREE.CylinderGeometry(0.32, 0.54, 6.4, 6);
    rawCannon.rotateX(Math.PI / 2);
    const cannon = toFlatNonIndexedAndDispose(rawCannon);
    cannon.translate(side * 2.65, 0.15, -14.2);
    parts.push(cannon);

    const cannonBrace = new THREE.BoxGeometry(0.95, 0.72, 2.2);
    cannonBrace.translate(side * 2.65, 0.32, -11.6);
    parts.push(cannonBrace);

    const rearVent = new THREE.BoxGeometry(1.75, 1.15, 1.35);
    rearVent.translate(side * 2.4, 1.85, 13.5);
    parts.push(rearVent);
  }

  // Mechanical ball-socket housings at all 4 hip mounts
  for (let i = 0; i < WALKER_HIP_SOCKETS.length; i++) {
    const [hx, hy, hz] = WALKER_HIP_SOCKETS[i];
    const rawSocket = new THREE.IcosahedronGeometry(1.5, 1);
    const socket = toFlatNonIndexedAndDispose(rawSocket);
    socket.translate(hx, hy, hz);
    parts.push(socket);
  }

  return mergePartsAndDispose(parts);
}

function buildUpperLegGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];

  // Spindly twin-rail femur actuator truss (unit length y = 0..1)
  for (let side = -1; side <= 1; side += 2) {
    const rawRail = new THREE.CylinderGeometry(0.24, 0.30, 0.98, 6);
    const rail = toFlatNonIndexedAndDispose(rawRail);
    rail.translate(side * 0.42, 0.5, 0);
    parts.push(rail);
  }

  // Central hydraulic actuator sleeve offset forward along truss
  const rawActuator = new THREE.CylinderGeometry(0.18, 0.24, 0.72, 6);
  const actuator = toFlatNonIndexedAndDispose(rawActuator);
  actuator.translate(0, 0.42, 0.30);
  parts.push(actuator);

  // Structural cross-brace truss collars
  const collarFractions = [0.26, 0.66];
  for (let i = 0; i < collarFractions.length; i++) {
    const brace = new THREE.BoxGeometry(1.16, 0.042, 0.58);
    brace.translate(0, collarFractions[i], 0.08);
    parts.push(brace);
  }

  return mergePartsAndDispose(parts);
}

function buildKneeJointGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];

  // Central mechanical hinge drum (axle along local X)
  const rawDrum = new THREE.CylinderGeometry(0.86, 0.86, 1.68, 8);
  rawDrum.rotateZ(Math.PI / 2);
  const drum = toFlatNonIndexedAndDispose(rawDrum);
  parts.push(drum);

  // Twin side caliper plates
  for (let side = -1; side <= 1; side += 2) {
    const plate = new THREE.BoxGeometry(0.24, 2.2, 1.75);
    plate.translate(side * 0.86, 0.1, 0);
    parts.push(plate);
  }

  // Dorsal armored knee shield spike
  const rawShield = new THREE.ConeGeometry(0.76, 1.65, 5);
  rawShield.rotateX(0.32);
  const shield = toFlatNonIndexedAndDispose(rawShield);
  shield.translate(0, 1.15, 0.25);
  parts.push(shield);

  return mergePartsAndDispose(parts);
}

function buildLowerLegGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];

  // Tapered lower tibia strut: thick at knee (y = 0), needle-slender at ankle (y = 0.97)
  const rawShin = new THREE.CylinderGeometry(0.21, 0.55, 0.96, 6);
  const shin = toFlatNonIndexedAndDispose(rawShin);
  shin.translate(0, 0.48, 0);
  parts.push(shin);

  // Rear secondary shock absorber piston rod
  const rawPiston = new THREE.CylinderGeometry(0.11, 0.22, 0.72, 6);
  const piston = toFlatNonIndexedAndDispose(rawPiston);
  piston.translate(0, 0.36, -0.44);
  parts.push(piston);

  // Mid-shin collar & compact clawed ground-contact foot pad at y = 0.985
  const rawAnkle = new THREE.CylinderGeometry(0.32, 0.38, 0.025, 6);
  const ankle = toFlatNonIndexedAndDispose(rawAnkle);
  ankle.translate(0, 0.915, 0);
  parts.push(ankle);

  const rawFoot = new THREE.CylinderGeometry(0.45, 1.18, 0.032, 6);
  const foot = toFlatNonIndexedAndDispose(rawFoot);
  foot.translate(0, 0.984, 0);
  parts.push(foot);

  return mergePartsAndDispose(parts);
}
