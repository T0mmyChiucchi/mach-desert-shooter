import * as THREE from 'three';
import type { HoverShip } from '../../domain/entities/HoverShip.ts';
import { clamp, lerp } from '../../domain/math/Vec3.ts';
import type { TerrainHeightField } from '../../domain/world/TerrainHeightField.ts';

const RADIAL_STREAK_COUNT = 56;
const GROUND_STREAK_COUNT = 28;

const COLOR_SKY_GOLD = new THREE.Color(0xfff5d4);
const COLOR_SAND_AMBER = new THREE.Color(0xff9e3d);
const SCRATCH_COLOR = new THREE.Color();
const SCRATCH_POS = new THREE.Vector3();
const SCRATCH_FWD = new THREE.Vector3();
const SCRATCH_RIGHT = new THREE.Vector3();
const SCRATCH_UP = new THREE.Vector3();
const SCRATCH_SCALE = new THREE.Vector3();
const SCRATCH_QUAT = new THREE.Quaternion();
const SCRATCH_EULER = new THREE.Euler(0, 0, 0, 'YXZ');
const SCRATCH_MAT = new THREE.Matrix4();

interface RadialStreakSlot {
  angle: number;
  radialDist: number;
  zDepth: number;
  speedMult: number;
  thickness: number;
}

interface GroundStreakSlot {
  initialized: boolean;
  worldX: number;
  worldY: number;
  worldZ: number;
  pitch: number;
  yaw: number;
  lateralOffset: number;
  lengthScale: number;
  widthScale: number;
}

const GROUND_RIBBON_VERT = `
varying vec2 vUv;
void main() {
  vUv = uv;
  vec4 localPos = vec4(position, 1.0);
  #ifdef USE_INSTANCING
    localPos = instanceMatrix * localPos;
  #endif
  gl_Position = projectionMatrix * modelViewMatrix * localPos;
}
`;

const GROUND_RIBBON_FRAG = `
varying vec2 vUv;
uniform vec3 uColor;
uniform float uOpacity;

void main() {
  float across = sin(vUv.x * 3.14159265);
  float along = sin(vUv.y * 3.14159265);
  float alpha = across * across * pow(along, 0.72) * uOpacity;
  if (alpha < 0.004) discard;
  gl_FragColor = vec4(uColor * (1.1 + along * 0.45) * alpha, alpha);
}
`;

/**
 * Lightweight 2-draw-call supersonic speed-streak system (Mach 3-6):
 * 1) Camera-aligned radial peripheral speed lines (white-gold in sky, amber low near sand).
 * 2) World-anchored ground-skimming amber-gold streak ribbons over the desert floor.
 * Automatically disables rendering (count = 0) below Mach 2.6 or during BURNOUT braking.
 */
export class SpeedEffectsRenderer {
  private readonly radialGeo: THREE.BoxGeometry;
  private readonly radialMat: THREE.MeshBasicMaterial;
  private readonly radialMesh: THREE.InstancedMesh;
  private readonly radialSlots: RadialStreakSlot[] = [];

  private readonly groundGeo: THREE.PlaneGeometry;
  private readonly groundMat: THREE.ShaderMaterial;
  private readonly groundMesh: THREE.InstancedMesh;
  private readonly groundSlots: GroundStreakSlot[] = [];

  private rngState = 738192643;
  private smoothedIntensity = 0;

  constructor(scene: THREE.Scene) {
    this.radialGeo = new THREE.BoxGeometry(1, 1, 1);
    this.radialMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.72,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      fog: false,
    });
    this.radialMesh = new THREE.InstancedMesh(
      this.radialGeo,
      this.radialMat,
      RADIAL_STREAK_COUNT,
    );
    this.radialMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.radialMesh.frustumCulled = false;
    this.radialMesh.count = 0;
    this.radialMesh.setColorAt(0, COLOR_SKY_GOLD);
    if (this.radialMesh.instanceColor !== null) {
      this.radialMesh.instanceColor.setUsage(THREE.DynamicDrawUsage);
    }
    scene.add(this.radialMesh);

    for (let i = 0; i < RADIAL_STREAK_COUNT; i++) {
      const band = i / RADIAL_STREAK_COUNT;
      this.radialSlots.push({
        angle: band * Math.PI * 2 + (this.nextRandom() - 0.5) * 0.25,
        radialDist: 9.5 + this.nextRandom() * 14.5,
        zDepth: this.nextRandom() * 88,
        speedMult: 0.85 + this.nextRandom() * 0.5,
        thickness: 0.036 + this.nextRandom() * 0.042,
      });
    }

    this.groundGeo = new THREE.PlaneGeometry(1, 1);
    this.groundGeo.rotateX(-Math.PI / 2);
    this.groundMat = new THREE.ShaderMaterial({
      vertexShader: GROUND_RIBBON_VERT,
      fragmentShader: GROUND_RIBBON_FRAG,
      uniforms: {
        uColor: { value: new THREE.Color(0xffb547) },
        uOpacity: { value: 0 },
      },
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      fog: false,
    });
    this.groundMesh = new THREE.InstancedMesh(
      this.groundGeo,
      this.groundMat,
      GROUND_STREAK_COUNT,
    );
    this.groundMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.groundMesh.frustumCulled = false;
    this.groundMesh.count = 0;
    scene.add(this.groundMesh);

    for (let i = 0; i < GROUND_STREAK_COUNT; i++) {
      const side = i % 2 === 0 ? 1 : -1;
      this.groundSlots.push({
        initialized: false,
        worldX: 0,
        worldY: 0,
        worldZ: 0,
        pitch: 0,
        yaw: 0,
        lateralOffset: side * (5.5 + this.nextRandom() * 38),
        lengthScale: 0.75 + this.nextRandom() * 0.7,
        widthScale: 0.45 + this.nextRandom() * 0.55,
      });
    }
  }

  public reset(): void {
    this.smoothedIntensity = 0;
    this.radialMesh.count = 0;
    this.groundMesh.count = 0;
    for (let i = 0; i < this.groundSlots.length; i++) {
      this.groundSlots[i].initialized = false;
    }
  }

  public sync(
    ship: HoverShip,
    camera: THREE.PerspectiveCamera,
    terrain: TerrainHeightField,
    originX: number,
    originZ: number,
    dt: number,
  ): void {
    const rawWarp = clamp((ship.machNumber - 2.6) / (5.6 - 2.6), 0, 1);
    const targetIntensity = ship.isBurnout || ship.isBraking ? rawWarp * 0.15 : rawWarp;
    const rate = targetIntensity > this.smoothedIntensity ? 5.5 : 10.5;
    this.smoothedIntensity = lerp(
      this.smoothedIntensity,
      targetIntensity,
      1 - Math.exp(-rate * dt),
    );

    if (this.smoothedIntensity <= 0.015) {
      this.radialMesh.count = 0;
      this.groundMesh.count = 0;
      return;
    }

    this.syncRadialStreaks(ship, camera, this.smoothedIntensity, dt);
    this.syncGroundStreaks(ship, terrain, originX, originZ, this.smoothedIntensity);
  }

  public dispose(): void {
    this.radialMesh.removeFromParent();
    this.groundMesh.removeFromParent();
    this.radialMesh.dispose();
    this.groundMesh.dispose();
    this.radialGeo.dispose();
    this.groundGeo.dispose();
    this.radialMat.dispose();
    this.groundMat.dispose();
  }

  private syncRadialStreaks(
    ship: HoverShip,
    camera: THREE.PerspectiveCamera,
    intensity: number,
    dt: number,
  ): void {
    const activeCount = Math.max(
      8,
      Math.round(lerp(12, RADIAL_STREAK_COUNT, intensity)),
    );
    const streakLen = lerp(6.5, 29, intensity);
    const rushSpeed = Math.max(380, ship.speed * 0.48);

    SCRATCH_FWD.set(0, 0, -1).applyQuaternion(camera.quaternion);
    SCRATCH_RIGHT.set(1, 0, 0).applyQuaternion(camera.quaternion);
    SCRATCH_UP.set(0, 1, 0).applyQuaternion(camera.quaternion);

    this.radialMat.opacity = lerp(0.24, 0.78, intensity);

    for (let i = 0; i < activeCount; i++) {
      const slot = this.radialSlots[i];
      slot.zDepth -= rushSpeed * slot.speedMult * dt;
      if (slot.zDepth < -4) {
        slot.zDepth = 72 + this.nextRandom() * 20;
        slot.radialDist = 9.5 + this.nextRandom() * 14.5;
      }

      const cosA = Math.cos(slot.angle);
      const sinA = Math.sin(slot.angle);
      const rx = cosA * slot.radialDist;
      const ry = sinA * slot.radialDist * 0.68;

      SCRATCH_POS.copy(camera.position)
        .addScaledVector(SCRATCH_RIGHT, rx)
        .addScaledVector(SCRATCH_UP, ry)
        .addScaledVector(SCRATCH_FWD, slot.zDepth);

      SCRATCH_SCALE.set(slot.thickness, slot.thickness, streakLen);
      SCRATCH_MAT.compose(SCRATCH_POS, camera.quaternion, SCRATCH_SCALE);
      this.radialMesh.setMatrixAt(i, SCRATCH_MAT);

      // White-gold in sky/upper periphery, warm sand-amber low near ground
      const groundTint = clamp((-sinA + 0.1) * 0.75, 0, 1);
      SCRATCH_COLOR.copy(COLOR_SKY_GOLD).lerp(COLOR_SAND_AMBER, groundTint);
      this.radialMesh.setColorAt(i, SCRATCH_COLOR);
    }

    this.radialMesh.count = activeCount;
    this.radialMesh.instanceMatrix.needsUpdate = true;
    if (this.radialMesh.instanceColor !== null) {
      this.radialMesh.instanceColor.needsUpdate = true;
    }
  }

  private syncGroundStreaks(
    ship: HoverShip,
    terrain: TerrainHeightField,
    originX: number,
    originZ: number,
    intensity: number,
  ): void {
    const groundIntensity = clamp((intensity - 0.12) / 0.88, 0, 1);
    if (groundIntensity <= 0.01) {
      this.groundMesh.count = 0;
      return;
    }

    const activeCount = Math.max(
      6,
      Math.round(lerp(8, GROUND_STREAK_COUNT, groundIntensity)),
    );

    const speed = Math.max(ship.speed, 1);
    const dirX = ship.speed > 4 ? ship.velocity.x / speed : -Math.sin(ship.yaw);
    const dirZ = ship.speed > 4 ? ship.velocity.z / speed : -Math.cos(ship.yaw);
    const rightX = -dirZ;
    const rightZ = dirX;
    const travelYaw = Math.atan2(-dirX, -dirZ);

    const shipWorldX = ship.position.x + originX;
    const shipWorldZ = ship.position.z + originZ;
    const ribbonBaseLen = lerp(18, 56, groundIntensity);

    this.groundMat.uniforms.uOpacity.value = lerp(0.18, 0.62, groundIntensity);

    for (let i = 0; i < activeCount; i++) {
      const slot = this.groundSlots[i];
      const dx = slot.worldX - shipWorldX;
      const dz = slot.worldZ - shipWorldZ;
      const along = dx * dirX + dz * dirZ;
      const distSq = dx * dx + dz * dz;

      if (!slot.initialized || along < -32 || distSq > 160 * 160) {
        slot.initialized = true;
        const spawnAhead = 55 + this.nextRandom() * 80;
        slot.worldX = shipWorldX + dirX * spawnAhead + rightX * slot.lateralOffset;
        slot.worldZ = shipWorldZ + dirZ * spawnAhead + rightZ * slot.lateralOffset;
        const gUnder = terrain.getHeight(slot.worldX, slot.worldZ);
        const gAhead = terrain.getHeight(slot.worldX + dirX * 10, slot.worldZ + dirZ * 10);
        slot.worldY = gUnder + 0.55;
        slot.pitch = clamp(Math.atan2(gAhead - gUnder, 10), -0.35, 0.35);
        slot.yaw = travelYaw;
      }

      SCRATCH_POS.set(slot.worldX - originX, slot.worldY, slot.worldZ - originZ);
      SCRATCH_EULER.set(slot.pitch, slot.yaw, 0, 'YXZ');
      SCRATCH_QUAT.setFromEuler(SCRATCH_EULER);
      SCRATCH_SCALE.set(slot.widthScale, 1, ribbonBaseLen * slot.lengthScale);
      SCRATCH_MAT.compose(SCRATCH_POS, SCRATCH_QUAT, SCRATCH_SCALE);
      this.groundMesh.setMatrixAt(i, SCRATCH_MAT);
    }

    this.groundMesh.count = activeCount;
    this.groundMesh.instanceMatrix.needsUpdate = true;
  }

  private nextRandom(): number {
    let x = this.rngState;
    x ^= x << 13;
    x ^= x >>> 17;
    x ^= x << 5;
    this.rngState = x >>> 0;
    return this.rngState / 4294967296;
  }
}
