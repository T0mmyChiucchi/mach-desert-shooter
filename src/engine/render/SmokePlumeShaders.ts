import * as THREE from 'three';

const SUN_DIR = new THREE.Vector3(190, 215, -240).normalize();

const PUFF_VERT = `
#include <fog_pars_vertex>
attribute vec4 aPuffData;

varying vec2 vUv;
varying vec4 vPuffData;
varying vec3 vBaseColor;
varying vec3 vSunViewDir;
varying float vViewDist;

void main() {
  vUv = uv;
  vPuffData = aPuffData;
  #ifdef USE_INSTANCING_COLOR
    vBaseColor = instanceColor;
  #else
    vBaseColor = vec3(0.08, 0.08, 0.08);
  #endif

  vec4 worldCenter = vec4(0.0, 0.0, 0.0, 1.0);
  float scale = 1.0;
  #ifdef USE_INSTANCING
    worldCenter = instanceMatrix * worldCenter;
    scale = length(instanceMatrix[0].xyz);
  #endif

  vec4 mvPosition = modelViewMatrix * worldCenter;
  float c = cos(aPuffData.y);
  float s = sin(aPuffData.y);
  vec2 spun = vec2(
    position.x * c - position.y * s,
    position.x * s + position.y * c
  );
  mvPosition.xy += spun * scale;
  vViewDist = -mvPosition.z;
  vSunViewDir = normalize((viewMatrix * vec4(${SUN_DIR.x.toFixed(4)}, ${SUN_DIR.y.toFixed(4)}, ${SUN_DIR.z.toFixed(4)}, 0.0)).xyz);

  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}
`;

const PUFF_FRAG = `
#include <fog_pars_fragment>
varying vec2 vUv;
varying vec4 vPuffData;
varying vec3 vBaseColor;
varying vec3 vSunViewDir;
varying float vViewDist;

void main() {
  vec2 p = vUv * 2.0 - 1.0;
  float r = length(p);
  if (r > 1.0) discard;

  float lifeT = vPuffData.x;
  float seed = vPuffData.z;
  float emberMix = vPuffData.w;

  float angle = r > 0.001 ? atan(p.y, p.x) : 0.0;
  float phase = seed * 6.2831853;
  float evolve = lifeT * 2.8;
  float lobe1 = sin(angle * 3.0 + phase + evolve * 0.65) * 0.15;
  float lobe2 = sin(angle * 5.0 - phase * 1.7 + r * 3.2 - evolve) * 0.09;
  float wisp = sin(p.x * 4.5 + phase + sin(p.y * 4.1 - evolve)) * 0.11;
  float warpedR = r + (lobe1 + lobe2 + wisp) * smoothstep(0.14, 0.85, r);

  float bodyMask = 1.0 - smoothstep(0.20, 0.96, warpedR);
  float coreDensity = 1.0 - smoothstep(0.0, 0.78, warpedR);
  float billow = 0.5 + 0.5 * sin(p.x * 5.2 + p.y * 4.2 + phase * 2.0 + wisp * 3.0);

  float nz = sqrt(max(0.04, 1.0 - min(1.0, r * r)));
  vec3 fakeNormal = normalize(vec3(p.x + wisp * 0.45, p.y + lobe2 * 0.45, nz));
  float sunWrap = clamp(dot(fakeNormal, normalize(vSunViewDir)) * 0.5 + 0.5, 0.0, 1.0);

  vec3 smokeCol = vBaseColor * (0.55 + 0.58 * sunWrap + 0.16 * billow);
  vec3 emberCol = mix(vec3(1.12, 0.34, 0.06), vec3(1.55, 0.78, 0.22), coreDensity);
  vec3 col = mix(smokeCol, emberCol, clamp(emberMix * (0.45 + coreDensity * 0.75), 0.0, 0.95));

  float fadeIn = smoothstep(0.0, 0.08, lifeT);
  float fadeOut = pow(max(1e-4, 1.0 - smoothstep(0.28, 1.0, lifeT)), 1.45);
  float nearFade = smoothstep(2.5, 11.0, vViewDist);
  float alpha = clamp(bodyMask * (0.56 + 0.34 * coreDensity + 0.10 * billow) * fadeIn * fadeOut * nearFade, 0.0, 0.86);
  if (alpha < 0.004) discard;

  gl_FragColor = vec4(col, alpha);
  #include <fog_fragment>
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

const FLASH_VERT = `
attribute vec2 aFlashData;
varying vec2 vUv;
varying vec2 vFlashData;

void main() {
  vUv = uv;
  vFlashData = aFlashData;

  vec4 worldCenter = vec4(0.0, 0.0, 0.0, 1.0);
  float scale = 1.0;
  #ifdef USE_INSTANCING
    worldCenter = instanceMatrix * worldCenter;
    scale = length(instanceMatrix[0].xyz);
  #endif

  vec4 mvPos = modelViewMatrix * worldCenter;
  mvPos.xy += position.xy * scale;
  gl_Position = projectionMatrix * mvPos;
}
`;

const FLASH_FRAG = `
varying vec2 vUv;
varying vec2 vFlashData;

void main() {
  vec2 p = vUv * 2.0 - 1.0;
  float r = length(p);
  if (r > 1.0) discard;

  float t = vFlashData.x;
  float shockStrength = vFlashData.y;

  float coreFade = pow(max(1e-4, 1.0 - t), 1.45);
  float coreGlow = exp(-r * r * mix(10.0, 5.2, t)) * coreFade;
  float innerHot = exp(-r * r * 28.0) * pow(max(1e-4, 1.0 - min(1.0, t * 1.4)), 1.7);

  float ringR = mix(0.16, 0.92, pow(max(t, 1e-4), 0.65));
  float ringWidth = mix(0.085, 0.045, t);
  float ring = exp(-pow((r - ringR) / ringWidth, 2.0)) * (1.0 - smoothstep(0.32, 1.0, t)) * shockStrength;

  float edgeMask = 1.0 - smoothstep(0.84, 1.0, r);
  float alpha = clamp((coreGlow * 0.95 + innerHot * 0.9 + ring * 0.95) * edgeMask, 0.0, 1.0);
  if (alpha < 0.004) discard;

  float hotMix = clamp(innerHot * 1.25 + ring * 0.92 + (1.0 - t) * 0.35, 0.0, 1.0);
  vec3 col = mix(vec3(1.0, 0.62, 0.16), vec3(1.0, 0.98, 0.86), hotMix);
  gl_FragColor = vec4(col * (1.2 + innerHot * 0.9) * alpha, alpha);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

export function createSmokePuffMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    vertexShader: PUFF_VERT,
    fragmentShader: PUFF_FRAG,
    uniforms: THREE.UniformsUtils.clone(THREE.UniformsLib.fog),
    transparent: true,
    blending: THREE.NormalBlending,
    depthWrite: false,
    fog: true,
  });
}

export function createExplosionFlashMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    vertexShader: FLASH_VERT,
    fragmentShader: FLASH_FRAG,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    fog: false,
  });
}
