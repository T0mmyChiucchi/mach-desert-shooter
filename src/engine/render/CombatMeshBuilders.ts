import * as THREE from 'three';
import { mergePartsAndDispose } from './GeometryUtils.ts';

export function buildAirInterceptorGeometry(): THREE.BufferGeometry {
  const fuselage = new THREE.ConeGeometry(1.4, 7.6, 5);
  fuselage.rotateX(-Math.PI / 2);
  fuselage.scale(1.25, 0.55, 1);

  const wings = new THREE.BoxGeometry(8.4, 0.25, 2.2);
  wings.translate(0, 0, 1.0);

  const finLeft = new THREE.BoxGeometry(0.35, 1.9, 2.2);
  finLeft.rotateZ(0.35);
  finLeft.translate(-2.4, 0.7, 1.4);

  const finRight = new THREE.BoxGeometry(0.35, 1.9, 2.2);
  finRight.rotateZ(-0.35);
  finRight.translate(2.4, 0.7, 1.4);

  return mergePartsAndDispose([fuselage, wings, finLeft, finRight]);
}

export function buildGroundCrawlerGeometry(): THREE.BufferGeometry {
  const hull = new THREE.BoxGeometry(4.4, 1.4, 7.6);
  hull.translate(0, 0, 0);

  const prow = new THREE.ConeGeometry(2.4, 3.2, 4);
  prow.rotateX(-Math.PI / 2);
  prow.rotateZ(Math.PI / 4);
  prow.scale(1.2, 0.5, 1);
  prow.translate(0, -0.1, -4.4);

  const turret = new THREE.BoxGeometry(2.1, 1.25, 2.5);
  turret.translate(0, 1.15, 0.6);

  return mergePartsAndDispose([hull, prow, turret]);
}

export function buildMissileWarheadGeometry(): THREE.BufferGeometry {
  const body = new THREE.CylinderGeometry(0.24, 0.28, 3.2, 6);
  body.rotateX(Math.PI / 2);

  const nose = new THREE.ConeGeometry(0.28, 1.25, 6);
  nose.rotateX(-Math.PI / 2);
  nose.translate(0, 0, -2.22);

  const hFins = new THREE.BoxGeometry(1.18, 0.08, 0.72);
  hFins.translate(0, 0, 1.18);

  const vFins = new THREE.BoxGeometry(0.08, 1.18, 0.72);
  vFins.translate(0, 0, 1.18);

  return mergePartsAndDispose([body, nose, hFins, vFins]);
}

export function buildMissilePlumeGeometry(): THREE.BufferGeometry {
  const cone = new THREE.ConeGeometry(0.42, 1.0, 6);
  cone.rotateX(Math.PI / 2);
  cone.translate(0, 0, 0.5);
  return cone;
}
