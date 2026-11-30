import * as THREE from 'three';
import { PoiKind, type WorldPoi, type WorldPoiRegistry } from '../../domain/world/WorldPoi.ts';
import { disposeObjectTree } from './GeometryUtils.ts';

interface LandmarkEntry {
  readonly poi: WorldPoi;
  readonly group: THREE.Group;
}

/**
 * Renders low-poly distant landmark silhouettes at the 3 deterministic Phase-2 POI basins.
 */
export class PoiLandmarkManager {
  private readonly entries: LandmarkEntry[] = [];

  constructor(scene: THREE.Scene, registry: WorldPoiRegistry) {
    const pois = registry.getAll();
    for (let i = 0; i < pois.length; i++) {
      const poi = pois[i];
      const group = buildPoiSilhouette(poi);
      group.position.set(poi.x, poi.targetElevation, poi.z);
      scene.add(group);
      this.entries.push({ poi, group });
    }
  }

  public updateOrigin(originX: number, originZ: number): void {
    for (let i = 0; i < this.entries.length; i++) {
      const entry = this.entries[i];
      entry.group.position.set(
        entry.poi.x - originX,
        entry.poi.targetElevation,
        entry.poi.z - originZ,
      );
    }
  }

  public dispose(): void {
    for (let i = 0; i < this.entries.length; i++) {
      const group = this.entries[i].group;
      group.removeFromParent();
      disposeObjectTree(group);
    }
    this.entries.length = 0;
  }
}

function buildPoiSilhouette(poi: WorldPoi): THREE.Group {
  const group = new THREE.Group();

  const stoneMat = new THREE.MeshStandardMaterial({
    color: 0xd6b389,
    flatShading: true,
    roughness: 0.92,
  });
  const metalMat = new THREE.MeshStandardMaterial({
    color: 0x5c534c,
    flatShading: true,
    roughness: 0.68,
    metalness: 0.35,
  });

  if (poi.kind === PoiKind.FallenStarship) {
    // Massive sand-buried Dreadnought wedge hull + broken nacelles
    const hullGeo = new THREE.ConeGeometry(28, 110, 4);
    hullGeo.rotateX(Math.PI / 2);
    hullGeo.scale(1.3, 0.42, 1);
    const hull = new THREE.Mesh(hullGeo, metalMat);
    hull.position.set(0, 14, 0);
    hull.rotation.set(0.28, 0.42, -0.18);
    group.add(hull);

    const bridgeGeo = new THREE.BoxGeometry(22, 18, 16);
    const bridge = new THREE.Mesh(bridgeGeo, metalMat);
    bridge.position.set(-14, 24, -18);
    bridge.rotation.set(0.26, 0.42, -0.18);
    group.add(bridge);

    const nacelleGeo = new THREE.CylinderGeometry(6, 7.5, 42, 6);
    nacelleGeo.rotateX(Math.PI / 2);
    const leftPod = new THREE.Mesh(nacelleGeo, stoneMat);
    leftPod.position.set(-28, 8, 14);
    leftPod.rotation.set(0.18, 0.55, 0);
    group.add(leftPod);

    const rightPod = new THREE.Mesh(nacelleGeo.clone(), stoneMat);
    rightPod.position.set(22, 12, -10);
    rightPod.rotation.set(0.28, 0.3, -0.2);
    group.add(rightPod);
  } else {
    // Outpost / Sunken Citadel low-poly desert domes & monolith tower
    const padGeo = new THREE.CylinderGeometry(42, 46, 1.5, 10);
    const pad = new THREE.Mesh(padGeo, stoneMat);
    pad.position.set(0, 0.4, 0);
    group.add(pad);

    const towerGeo = new THREE.CylinderGeometry(4.5, 9, 52, 6);
    const tower = new THREE.Mesh(towerGeo, stoneMat);
    tower.position.set(0, 26, 0);
    group.add(tower);

    const mastGeo = new THREE.CylinderGeometry(0.8, 1.4, 24, 5);
    const mast = new THREE.Mesh(mastGeo, metalMat);
    mast.position.set(0, 62, 0);
    group.add(mast);

    const domeGeo = new THREE.SphereGeometry(13, 8, 6, 0, Math.PI * 2, 0, Math.PI * 0.55);
    const domeOffsets = [
      [-22, 16],
      [24, -12],
      [-18, -24],
    ];
    for (let i = 0; i < domeOffsets.length; i++) {
      const dome = new THREE.Mesh(i === 0 ? domeGeo : domeGeo.clone(), stoneMat);
      dome.position.set(domeOffsets[i][0], 0, domeOffsets[i][1]);
      dome.scale.setScalar(0.8 + i * 0.22);
      group.add(dome);
    }
  }

  return group;
}
