import * as THREE from 'three';
import { HOVER_SHIP_CONFIG, type HoverShip } from '../../domain/entities/HoverShip.ts';
import { clamp, lerp, smoothstep } from '../../domain/math/Vec3.ts';

const PLUME_LEN = 2.2;
const CORE_LEN = 1.95;
const POD_SPREAD_BASE = 1.62;
const POD_Y = 0.04;
const POD_NOZZLE_Z = 2.74;
const CENTER_NOZZLE_Z = 2.86;

const COLOR_COMBAT = new THREE.Color(0xffa43c);
const COLOR_BURNOUT = new THREE.Color(0xff6b28);
const COLOR_MACH1_A = new THREE.Color(0x46e6ff);
const COLOR_MACH1_B = new THREE.Color(0x9ff8ff);
const COLOR_MACH2_3 = new THREE.Color(0xf23dff);
const COLOR_MACH3_PINK = new THREE.Color(0xff429e);
const COLOR_MACH4_6 = new THREE.Color(0xffb429);
const COLOR_MACH6_SOLAR = new THREE.Color(0xffe996);
const COLOR_CORE_WHITE = new THREE.Color(0xffffff);
const COLOR_CORE_SOLAR = new THREE.Color(0xfff6d2);
const SCRATCH_PLUME_COLOR = new THREE.Color();
const SCRATCH_CORE_COLOR = new THREE.Color();

const PLUME_VERT = `
varying float vAxial;
void main() {
  vAxial = clamp(position.z / ${PLUME_LEN.toFixed(1)}, 0.0, 1.0);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const PLUME_FRAG = `
varying float vAxial;
uniform vec3 uColor;
uniform float uOpacity;
uniform float uTime;
uniform float uMachPulse;

void main() {
  float nozzle = smoothstep(0.0, 0.06, vAxial);
  float tailFade = pow(1.0 - vAxial, 1.38);
  float shockRing = 0.86 + 0.14 * sin(vAxial * 26.0 - uTime * 34.0) * uMachPulse;
  float alpha = nozzle * tailFade * shockRing * uOpacity;
  if (alpha < 0.005) discard;
  vec3 col = mix(vec3(1.0), uColor, smoothstep(0.04, 0.42, vAxial));
  gl_FragColor = vec4(col * (1.15 + (1.0 - vAxial) * 0.55) * alpha, alpha);
}
`;

/**
 * Renders Mach 1-6 tier-colored twin thruster beams + white-hot inner cores on the hover-ship.
 * Sub-Mach/Mach 1: electric blue-white -> Mach 2-3: magenta-violet/hot-pink -> Mach 4-6: solar gold-white.
 */
export class ThrusterBeamRenderer {
  private readonly leftOuterPlume: THREE.Mesh;
  private readonly rightOuterPlume: THREE.Mesh;
  private readonly centerOuterPlume: THREE.Mesh;
  private readonly leftCorePlume: THREE.Mesh;
  private readonly rightCorePlume: THREE.Mesh;
  private readonly centerCorePlume: THREE.Mesh;
  private readonly outerPlumeMat: THREE.ShaderMaterial;
  private readonly corePlumeMat: THREE.MeshBasicMaterial;
  private boostVisualEnv = 0;

  constructor(shipGroup: THREE.Group) {
    this.outerPlumeMat = new THREE.ShaderMaterial({
      vertexShader: PLUME_VERT,
      fragmentShader: PLUME_FRAG,
      uniforms: {
        uColor: { value: new THREE.Color(0x46e6ff) },
        uOpacity: { value: 0.9 },
        uTime: { value: 0 },
        uMachPulse: { value: 0 },
      },
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
      fog: false,
    });

    const outerGeo = new THREE.ConeGeometry(0.36, PLUME_LEN, 8, 1, true);
    outerGeo.rotateX(Math.PI / 2);
    outerGeo.translate(0, 0, PLUME_LEN * 0.5);

    this.leftOuterPlume = new THREE.Mesh(outerGeo, this.outerPlumeMat);
    this.leftOuterPlume.position.set(-POD_SPREAD_BASE, POD_Y, POD_NOZZLE_Z);
    shipGroup.add(this.leftOuterPlume);

    this.rightOuterPlume = new THREE.Mesh(outerGeo.clone(), this.outerPlumeMat);
    this.rightOuterPlume.position.set(POD_SPREAD_BASE, POD_Y, POD_NOZZLE_Z);
    shipGroup.add(this.rightOuterPlume);

    this.centerOuterPlume = new THREE.Mesh(outerGeo.clone(), this.outerPlumeMat);
    this.centerOuterPlume.position.set(0, POD_Y, CENTER_NOZZLE_Z);
    shipGroup.add(this.centerOuterPlume);

    this.corePlumeMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.92,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      fog: false,
    });
    const coreGeo = new THREE.ConeGeometry(0.15, CORE_LEN, 6);
    coreGeo.rotateX(Math.PI / 2);
    coreGeo.translate(0, 0, CORE_LEN * 0.5);

    this.leftCorePlume = new THREE.Mesh(coreGeo, this.corePlumeMat);
    this.leftCorePlume.position.set(-POD_SPREAD_BASE, POD_Y, POD_NOZZLE_Z);
    shipGroup.add(this.leftCorePlume);

    this.rightCorePlume = new THREE.Mesh(coreGeo.clone(), this.corePlumeMat);
    this.rightCorePlume.position.set(POD_SPREAD_BASE, POD_Y, POD_NOZZLE_Z);
    shipGroup.add(this.rightCorePlume);

    this.centerCorePlume = new THREE.Mesh(coreGeo.clone(), this.corePlumeMat);
    this.centerCorePlume.position.set(0, POD_Y, CENTER_NOZZLE_Z);
    shipGroup.add(this.centerCorePlume);
  }

  public sync(
    ship: HoverShip,
    burnoutFlare: number,
    dt: number,
    elapsed: number,
  ): void {
    const boostActive = ship.isBoosting && !ship.isBurnout && !ship.isBraking;
    const targetEnv = boostActive ? 1 : 0;
    const envRate = boostActive ? 12 : 11;
    this.boostVisualEnv = lerp(this.boostVisualEnv, targetEnv, 1 - Math.exp(-envRate * dt));

    const combatNorm = clamp(ship.speed / HOVER_SHIP_CONFIG.combatRefSpeed, 0, 1);
    const mach = ship.machNumber;
    const boostEnv = this.boostVisualEnv;
    const flicker = 0.93 + Math.sin(elapsed * 52) * 0.07;

    const combatLen = lerp(0.55, 2.35, combatNorm);
    const combatRad = lerp(0.68, 1.05, combatNorm);

    const m1 = smoothstep(0, 1.2, mach);
    const m23 = smoothstep(1.2, 3.2, mach);
    const m46 = smoothstep(3.2, 5.8, mach);
    const boostLen = lerp(2.6, 4.4, m1) + m23 * 3.4 + m46 * 5.6;
    const boostRad = lerp(0.95, 1.28, m1) + m23 * 0.42 + m46 * 0.68;

    const burnoutBoost = ship.isBurnout ? 1.24 : 1 + burnoutFlare * 0.28;
    const outerLen = lerp(combatLen, boostLen, boostEnv) * burnoutBoost * flicker;
    const outerRad = lerp(combatRad, boostRad, boostEnv) * (ship.isBurnout ? 1.25 : 1);

    // Outward twin-beam wedge flare at Mach 4-6 kept rooted inside nacelle nozzles
    const podSpread = POD_SPREAD_BASE + boostEnv * m46 * 0.06;
    this.leftOuterPlume.position.x = -podSpread;
    this.rightOuterPlume.position.x = podSpread;
    this.leftOuterPlume.rotation.y = -boostEnv * m46 * 0.055;
    this.rightOuterPlume.rotation.y = boostEnv * m46 * 0.055;

    this.leftOuterPlume.scale.set(outerRad, outerRad, outerLen);
    this.rightOuterPlume.scale.set(outerRad, outerRad, outerLen);
    this.centerOuterPlume.scale.set(outerRad * 0.55, outerRad * 0.55, outerLen * 0.62);

    const coreLen = outerLen * lerp(0.58, 0.82, boostEnv);
    const coreRad = outerRad * lerp(0.62, 0.88, boostEnv);
    this.leftCorePlume.position.x = -podSpread;
    this.rightCorePlume.position.x = podSpread;
    this.leftCorePlume.rotation.y = this.leftOuterPlume.rotation.y;
    this.rightCorePlume.rotation.y = this.rightOuterPlume.rotation.y;

    this.leftCorePlume.scale.set(coreRad, coreRad, coreLen);
    this.rightCorePlume.scale.set(coreRad, coreRad, coreLen);
    this.centerCorePlume.scale.set(coreRad * 0.52, coreRad * 0.52, coreLen * 0.58);

    this.applyTierColors(ship, mach, combatNorm, boostEnv, m46, burnoutFlare);

    (this.outerPlumeMat.uniforms.uColor.value as THREE.Color).copy(SCRATCH_PLUME_COLOR);
    this.outerPlumeMat.uniforms.uOpacity.value = lerp(
      0.72,
      0.96,
      boostEnv * (0.55 + m46 * 0.45),
    );
    this.outerPlumeMat.uniforms.uTime.value = elapsed;
    this.outerPlumeMat.uniforms.uMachPulse.value = boostEnv;
    this.corePlumeMat.color.copy(SCRATCH_CORE_COLOR);
  }

  private applyTierColors(
    ship: HoverShip,
    mach: number,
    combatNorm: number,
    boostEnv: number,
    m46: number,
    burnoutFlare: number,
  ): void {
    if (ship.isBurnout || burnoutFlare > 0.25) {
      SCRATCH_PLUME_COLOR.copy(COLOR_BURNOUT);
      SCRATCH_CORE_COLOR.copy(COLOR_COMBAT);
      this.corePlumeMat.opacity = 0.68;
      return;
    }

    if (boostEnv < 0.08) {
      SCRATCH_PLUME_COLOR.copy(COLOR_COMBAT).lerp(COLOR_MACH1_A, combatNorm * 0.35);
      SCRATCH_CORE_COLOR.copy(COLOR_CORE_WHITE);
      this.corePlumeMat.opacity = 0.65;
      return;
    }

    if (mach < 1.35) {
      SCRATCH_PLUME_COLOR.copy(COLOR_MACH1_A).lerp(COLOR_MACH1_B, clamp(mach / 1.35, 0, 1));
      SCRATCH_CORE_COLOR.copy(COLOR_CORE_WHITE);
    } else if (mach < 2.2) {
      const t = smoothstep(1.35, 2.15, mach);
      SCRATCH_PLUME_COLOR.copy(COLOR_MACH1_B).lerp(COLOR_MACH2_3, t);
      SCRATCH_CORE_COLOR.copy(COLOR_CORE_WHITE);
    } else if (mach < 3.25) {
      const t = smoothstep(2.2, 3.25, mach);
      SCRATCH_PLUME_COLOR.copy(COLOR_MACH2_3).lerp(COLOR_MACH3_PINK, t);
      SCRATCH_CORE_COLOR.copy(COLOR_CORE_WHITE);
    } else if (mach < 4.15) {
      const t = smoothstep(3.25, 4.1, mach);
      SCRATCH_PLUME_COLOR.copy(COLOR_MACH3_PINK).lerp(COLOR_MACH4_6, t);
      SCRATCH_CORE_COLOR.copy(COLOR_CORE_WHITE).lerp(COLOR_CORE_SOLAR, t);
    } else {
      const t = smoothstep(4.15, 5.8, mach);
      SCRATCH_PLUME_COLOR.copy(COLOR_MACH4_6).lerp(COLOR_MACH6_SOLAR, t);
      SCRATCH_CORE_COLOR.copy(COLOR_CORE_SOLAR);
    }

    if (boostEnv < 1) {
      SCRATCH_PLUME_COLOR.lerp(COLOR_COMBAT, 1 - boostEnv);
    }
    this.corePlumeMat.opacity = lerp(0.75, 0.98, clamp(boostEnv * (0.65 + m46 * 0.35), 0, 1));
  }
}
