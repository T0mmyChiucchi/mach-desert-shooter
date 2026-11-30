import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

/**
 * Merges temporary BufferGeometries into a single clean BufferGeometry and disposes intermediates.
 */
export function mergePartsAndDispose(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const normalized: THREE.BufferGeometry[] = [];
  for (let i = 0; i < parts.length; i++) {
    const src = parts[i];
    const nonIndexed = src.index !== null ? src.toNonIndexed() : src.clone();
    if (nonIndexed.attributes.uv !== undefined) {
      nonIndexed.deleteAttribute('uv');
    }
    if (nonIndexed.attributes.normal === undefined) {
      nonIndexed.computeVertexNormals();
    }
    normalized.push(nonIndexed);
    src.dispose();
  }

  const merged = mergeGeometries(normalized, false);
  for (let i = 0; i < normalized.length; i++) {
    normalized[i].dispose();
  }
  merged.computeBoundingSphere();
  return merged;
}

/**
 * Disposes all geometries and materials attached to a Three.js Object3D subtree.
 */
export function disposeObjectTree(root: THREE.Object3D): void {
  root.traverse((obj) => {
    if (obj instanceof THREE.InstancedMesh) {
      obj.geometry.dispose();
      disposeMaterial(obj.material);
      obj.dispose();
    } else if (obj instanceof THREE.Mesh) {
      obj.geometry.dispose();
      disposeMaterial(obj.material);
    }
  });
}

function disposeMaterial(material: THREE.Material | THREE.Material[]): void {
  if (Array.isArray(material)) {
    for (let i = 0; i < material.length; i++) {
      material[i].dispose();
    }
  } else {
    material.dispose();
  }
}
