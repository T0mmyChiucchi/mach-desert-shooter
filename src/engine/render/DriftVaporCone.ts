import * as THREE from 'three';
import type { HoverShip } from '../../domain/entities/HoverShip.ts';
import { clamp, lerp, smoothstep } from '../../domain/math/Vec3.ts';

const VAPOR_VERT = `
varying vec2 vUv;
varying vec3 vNormalView;
varying vec3 vViewDir;

void main() {
  vUv = uv;
  vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
  vNormalView = normalize(normalMatrix * normal);
  vViewDir = normalize(-mvPos.xyz);
  gl_Position = projectionMatrix * mvPos;
}
`;

const VAPOR_FRAG = `
varying vec2 vUv;
varying vec3 vNormalView;
varying vec3 vViewDir;

uniform float uOpacity;
uniform float uTime;
uniform float uBurnoutMix;

void main() {
  float lead = smoothstep(0.0, 0.24, vUv.y);
  float tail = pow(1.0 - smoothstep(0.24, 1.0, vUv.y), 1.4);

  vec3 n = normalize(vNormalView);
  vec3 v = normalize(vViewDir);
  float ndotv = abs(dot(n, v));
  float fresnel = mix(0.20, 1.0, pow(1.0 - ndotv, 0.92));

  float angle = vUv.x * 6.2831853;
  float wisps = 0.84 + 0.16 * sin(angle * 7.0 + vUv.y * 9.0 - uTime * 28.0)
                    * sin(angle * 3.0 - vUv.y * 5.0 + uTime * 19.0);
  float peakBand = 0.82 + 0.24 * exp(-pow((vUv.y - 0.38) / 0.22, 2.0));

  float alpha = clamp(lead * tail * fresnel * wisps * peakBand * uOpacity, 0.0, 0.72);
  if (alpha < 0.004) discard;

  vec3 vaporMist = mix(
    vec3(0.96, 0.985, 1.0),
    vec3(0.86, 0.94, 1.0),
    smoothstep(0.35, 1.0, vUv.y)
  );
  vec3 col = mix(vaporMist, vec3(1.0, 0.99, 0.97), uBurnoutMix * 0.45);
  gl_FragColor = vec4(col, alpha);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

/**
 * Renders a continuous translucent white aerodynamic vapor/shock cone arcing around and
 * behind the trimaran during high-G drifting, broadside slip, and BURNOUT brake-turns.
 * Zero per-frame heap allocations; hides cleanly when hovering or flying straight.
 */
export class DriftVaporCone {
  private readonly mesh: THREE.Mesh;
  private readonly geometry: THREE.BufferGeometry;
  private readonly material: THREE.ShaderMaterial;
  private intensity = 0;
  private burnoutMix = 0;
  private cantYaw = 0;

  constructor(shipGroup: THREE.Group) {
    this.geometry = buildVaporShroudGeometry();
    this.material = new THREE.ShaderMaterial({
      vertexShader: VAPOR_VERT,
      fragmentShader: VAPOR_FRAG,
      uniforms: {
        uOpacity: { value: 0 },
        uTime: { value: 0 },
        uBurnoutMix: { value: 0 },
      },
      transparent: true,
      blending: THREE.NormalBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
      fog: false,
    });

    this.mesh = new THREE.Mesh(this.geometry, this.material);
    this.mesh.visible = false;
    this.mesh.renderOrder = 2;
    shipGroup.add(this.mesh);
  }

  public reset(): void {
    this.intensity = 0;
    this.burnoutMix = 0;
    this.cantYaw = 0;
    this.mesh.visible = false;
    this.mesh.rotation.y = 0;
    this.material.uniforms.uOpacity.value = 0;
    this.material.uniforms.uBurnoutMix.value = 0;
  }

  public sync(
    ship: HoverShip,
    burnoutFlare: number,
    dt: number,
    elapsed: number,
  ): void {
    const absSlip = Math.abs(ship.slipAngleRad);
    const speedNorm = smoothstep(45, 220, ship.speed);
    const highSpeedBonus = smoothstep(220, 950, ship.speed) * 0.18;
    const slipNorm = smoothstep(0.14, 0.68, absSlip);

    let targetIntensity = speedNorm * slipNorm * (0.72 + highSpeedBonus);
    if (ship.isDrifting) {
      targetIntensity = Math.max(targetIntensity, speedNorm * (0.42 + slipNorm * 0.44));
    }
    if (ship.isBurnout || burnoutFlare > 0.18) {
      const burnoutWeight = ship.isBurnout ? 1 : clamp(burnoutFlare, 0, 1);
      const burnoutPeak = speedNorm * (0.86 + slipNorm * 0.14) * burnoutWeight;
      targetIntensity = Math.max(targetIntensity, burnoutPeak);
    }
    targetIntensity = clamp(targetIntensity, 0, 1);

    const rate = targetIntensity > this.intensity ? 11.0 : 6.5;
    this.intensity = lerp(this.intensity, targetIntensity, 1 - Math.exp(-rate * dt));

    const targetBurnout = ship.isBurnout ? 1 : clamp(burnoutFlare, 0, 1);
    this.burnoutMix = lerp(this.burnoutMix, targetBurnout, 1 - Math.exp(-10 * dt));

    if (this.intensity <= 0.006) {
      this.mesh.visible = false;
      this.cantYaw = lerp(this.cantYaw, 0, 1 - Math.exp(-10 * dt));
      return;
    }

    this.mesh.visible = true;

    // Cant gently toward oncoming lateral velocity slip so airflow visibly peels off the hull
    const clampedSlip = clamp(ship.slipAngleRad, -1.05, 1.05);
    const targetCant = -clampedSlip * 0.34;
    this.cantYaw = lerp(this.cantYaw, targetCant, 1 - Math.exp(-14 * dt));
    this.mesh.rotation.y = this.cantYaw;

    const radScale = lerp(0.92, 1.15, this.intensity) + this.burnoutMix * 0.09;
    const lenScale = lerp(0.88, 1.22, clamp(ship.speed / 650, 0, 1)) + this.burnoutMix * 0.11;
    this.mesh.scale.set(radScale * 1.14, radScale * 0.82, lenScale);

    this.material.uniforms.uOpacity.value = lerp(0, 0.56, this.intensity);
    this.material.uniforms.uTime.value = elapsed;
    this.material.uniforms.uBurnoutMix.value = this.burnoutMix;
  }

  public dispose(): void {
    this.mesh.removeFromParent();
    this.geometry.dispose();
    this.material.dispose();
  }
}

function buildVaporShroudGeometry(): THREE.BufferGeometry {
  const stations: ReadonlyArray<readonly [number, number]> = [
    [1.04, -1.05],
    [1.52, -0.45],
    [1.98, 0.25],
    [2.38, 1.0],
    [2.72, 1.85],
    [2.95, 2.75],
    [3.10, 3.7],
    [3.22, 4.65],
    [3.32, 5.25],
  ];
  const profile: THREE.Vector2[] = [];
  for (let i = 0; i < stations.length; i++) {
    profile.push(new THREE.Vector2(stations[i][0], stations[i][1]));
  }
  const lathe = new THREE.LatheGeometry(profile, 28);
  lathe.rotateX(Math.PI / 2);
  return lathe;
}
