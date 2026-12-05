import * as THREE from 'three';

const CORE_VERT = `
#include <fog_pars_vertex>
varying vec3 vNormalView;
varying vec3 vViewDir;
varying vec3 vCoreColor;

void main() {
  #ifdef USE_INSTANCING_COLOR
    vCoreColor = instanceColor;
  #else
    vCoreColor = vec3(1.0, 0.48, 0.11);
  #endif

  vec4 mvPosition = vec4(position, 1.0);
  vec3 transformedNormal = normal;
  #ifdef USE_INSTANCING
    mvPosition = instanceMatrix * mvPosition;
    transformedNormal = mat3(instanceMatrix) * transformedNormal;
  #endif

  mvPosition = modelViewMatrix * mvPosition;
  vNormalView = normalize(normalMatrix * transformedNormal);
  vViewDir = normalize(-mvPosition.xyz);
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}
`;

const CORE_FRAG = `
#include <fog_pars_fragment>
varying vec3 vNormalView;
varying vec3 vViewDir;
varying vec3 vCoreColor;

void main() {
  vec3 n = normalize(vNormalView);
  vec3 v = normalize(vViewDir);
  float ndotv = clamp(dot(n, v), 0.0, 1.0);
  float hotCore = pow(max(ndotv, 1e-4), 2.1);
  float rim = pow(max(1.0 - ndotv, 1e-4), 1.5);
  vec3 col = vCoreColor * (0.85 + hotCore * 0.85 + rim * 0.25)
           + vec3(0.42, 0.24, 0.04) * hotCore;
  gl_FragColor = vec4(col, 1.0);
  #include <fog_fragment>
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

const STOMP_RING_VERT = `
attribute float aOpacity;
varying float vOpacity;

void main() {
  vOpacity = aOpacity;
  vec4 localPos = vec4(position, 1.0);
  #ifdef USE_INSTANCING
    localPos = instanceMatrix * localPos;
  #endif
  gl_Position = projectionMatrix * modelViewMatrix * localPos;
}
`;

const STOMP_RING_FRAG = `
varying float vOpacity;
uniform vec3 uColor;

void main() {
  if (vOpacity <= 0.004) discard;
  gl_FragColor = vec4(uColor, vOpacity);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

export function createWalkerCoreMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    vertexShader: CORE_VERT,
    fragmentShader: CORE_FRAG,
    uniforms: THREE.UniformsUtils.clone(THREE.UniformsLib.fog),
    fog: true,
  });
}

export function createWalkerStompRingMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    vertexShader: STOMP_RING_VERT,
    fragmentShader: STOMP_RING_FRAG,
    uniforms: {
      uColor: { value: new THREE.Color(0xffa629) },
    },
    transparent: true,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
}
