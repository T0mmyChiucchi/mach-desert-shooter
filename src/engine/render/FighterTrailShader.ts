import * as THREE from 'three';

const TRAIL_VERT = `
#include <fog_pars_vertex>
attribute vec3 aStart;
attribute vec3 aEnd;
attribute vec4 aMeta;

varying vec2 vUv;
varying float vAlpha;
varying float vAgeNorm;

void main() {
  vUv = uv;
  float t = position.x;
  vAlpha = mix(aMeta.x, aMeta.y, t);
  vAgeNorm = mix(aMeta.z, aMeta.w, t);

  vec4 mvA = modelViewMatrix * vec4(aStart, 1.0);
  vec4 mvB = modelViewMatrix * vec4(aEnd, 1.0);
  vec4 mvPosition = mix(mvA, mvB, t);

  vec3 segDir = mvB.xyz - mvA.xyz;
  float segLen = length(segDir);
  vec3 dirNorm = segLen > 1e-4 ? segDir / segLen : vec3(0.0, 0.0, 1.0);
  float mvLen = length(mvPosition.xyz);
  vec3 viewDir = mvLen > 1e-4 ? -mvPosition.xyz / mvLen : vec3(0.0, 0.0, 1.0);
  vec3 side = cross(dirNorm, viewDir);
  float sideLen = length(side);
  vec3 sideNorm = sideLen > 1e-4 ? side / sideLen : vec3(1.0, 0.0, 0.0);

  float width = mix(0.24, 0.42, vAgeNorm) * (1.0 - vAgeNorm * 0.35);
  mvPosition.xyz += sideNorm * (position.y * width);

  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}
`;

const TRAIL_FRAG = `
#include <fog_pars_fragment>
varying vec2 vUv;
varying float vAlpha;
varying float vAgeNorm;

void main() {
  float across = abs(vUv.y * 2.0 - 1.0);
  float crossMask = pow(max(1e-4, 1.0 - across), 1.65);
  float alpha = crossMask * vAlpha;
  if (alpha < 0.004) discard;

  vec3 hotWhite = vec3(0.98, 0.96, 0.91);
  vec3 paleGrey = vec3(0.84, 0.86, 0.89);
  vec3 col = mix(hotWhite, paleGrey, smoothstep(0.0, 0.45, vAgeNorm));
  gl_FragColor = vec4(col, alpha);
  #include <fog_fragment>
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

export function createFighterTrailMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    vertexShader: TRAIL_VERT,
    fragmentShader: TRAIL_FRAG,
    uniforms: THREE.UniformsUtils.clone(THREE.UniformsLib.fog),
    transparent: true,
    blending: THREE.NormalBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
    fog: true,
  });
}

export function buildFighterTrailSegmentGeometry(): THREE.InstancedBufferGeometry {
  const geo = new THREE.InstancedBufferGeometry();
  const positions = new Float32Array([
    0, -0.5, 0,
    0, 0.5, 0,
    1, -0.5, 0,
    1, 0.5, 0,
  ]);
  const uvs = new Float32Array([
    0, 0,
    0, 1,
    1, 0,
    1, 1,
  ]);
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setIndex([0, 2, 1, 1, 2, 3]);
  return geo;
}
