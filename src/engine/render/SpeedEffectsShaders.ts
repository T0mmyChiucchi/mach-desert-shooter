import * as THREE from 'three';

const GROUND_RIBBON_VERT = `
varying vec2 vUv;
varying vec3 vColor;
varying float vDist;

void main() {
  vUv = uv;
  #ifdef USE_INSTANCING_COLOR
    vColor = instanceColor;
  #else
    vColor = vec3(0.79, 0.33, 0.11);
  #endif

  vec4 localPos = vec4(position, 1.0);
  #ifdef USE_INSTANCING
    localPos = instanceMatrix * localPos;
  #endif
  vec4 mvPos = modelViewMatrix * localPos;
  vDist = -mvPos.z;
  gl_Position = projectionMatrix * mvPos;
}
`;

const GROUND_RIBBON_FRAG = `
varying vec2 vUv;
varying vec3 vColor;
varying float vDist;
uniform float uOpacity;

void main() {
  float x = vUv.x * 2.0 - 1.0;
  float y = vUv.y * 2.0 - 1.0;
  float halfWidth = pow(max(1e-4, 1.0 - abs(y)), 0.62);
  float normX = abs(x) / max(halfWidth, 0.001);
  float crossMask = 1.0 - smoothstep(0.12, 1.0, normX);
  float alongMask = pow(max(1e-4, sin(vUv.y * 3.14159265)), 0.78);
  float distFade = (1.0 - smoothstep(145.0, 285.0, vDist)) * smoothstep(2.0, 9.0, vDist);
  float alpha = crossMask * alongMask * distFade * uOpacity;
  if (alpha < 0.004) discard;
  gl_FragColor = vec4(vColor, alpha);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

export function createGroundStreakMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    vertexShader: GROUND_RIBBON_VERT,
    fragmentShader: GROUND_RIBBON_FRAG,
    uniforms: {
      uOpacity: { value: 0 },
    },
    transparent: true,
    blending: THREE.NormalBlending,
    depthWrite: false,
    fog: false,
  });
}
