import * as THREE from 'three';
import type { HoverShip } from '../../domain/entities/HoverShip.ts';
import { clamp, lerp } from '../../domain/math/Vec3.ts';
import type { TerrainHeightField } from '../../domain/world/TerrainHeightField.ts';
import { createGroundStreakMaterial } from './SpeedEffectsShaders.ts';

const RADIAL_STREAK_COUNT = 84;
const GROUND_STREAK_COUNT = 64;

const COLOR_SKY_GOLD = new THREE.Color(0xfff8de);
const COLOR_SAND_AMBER = new THREE.Color(0xff9e38);
const GROUND_PALETTE: readonly THREE.Color[] = [
  new THREE.Color(0x2a170c), // dark-espresso
  new THREE.Color(0xc9541c), // burnt-orange
  new THREE.Color(0xdfa964), // golden-tan
];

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
  frustumRadius: number;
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

/**
 * 2-draw-call supersonic speed-streak system (Mach 2.6-6):
 * 1) Peripheral frustum radial speed lines leaving center ship & reticle clear.
 * 2) Non-additive alternating dark-espresso, burnt-orange, and golden-tan ground streaks.
 * Holds draw calls at 0 below Mach 2.6 and dissolves immediately on BURNOUT braking.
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
  private groundDissolve = 1;

  constructor(scene: THREE.Scene) {
    this.radialGeo = new THREE.BoxGeometry(1, 1, 1);
    this.radialMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.75,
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
        angle: band * Math.PI * 2 + (this.nextRandom() - 0.5) * 0.22,
        frustumRadius: 0.68 + this.nextRandom() * 0.38,
        zDepth: 18 + this.nextRandom() * 78,
        speedMult: 0.85 + this.nextRandom() * 0.55,
        thickness: 0.044 + this.nextRandom() * 0.052,
      });
    }

    this.groundGeo = new THREE.PlaneGeometry(1, 1);
    this.groundGeo.rotateX(-Math.PI / 2);
    this.groundMat = createGroundStreakMaterial();
    this.groundMesh = new THREE.InstancedMesh(
      this.groundGeo,
      this.groundMat,
      GROUND_STREAK_COUNT,
    );
    this.groundMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.groundMesh.frustumCulled = false;
    this.groundMesh.count = 0;
    this.groundMesh.renderOrder = 1;
    for (let i = 0; i < GROUND_STREAK_COUNT; i++) {
      this.groundMesh.setColorAt(i, GROUND_PALETTE[i % GROUND_PALETTE.length]);
    }
    if (this.groundMesh.instanceColor !== null) {
      this.groundMesh.instanceColor.needsUpdate = true;
    }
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
        lateralOffset: side * (5.2 + Math.pow(this.nextRandom(), 1.2) * 54),
        lengthScale: 0.72 + this.nextRandom() * 0.75,
        widthScale: 0.65 + this.nextRandom() * 1.25,
      });
    }
  }

  public reset(): void {
    this.smoothedIntensity = 0;
    this.groundDissolve = 1;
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
    const braking = ship.isBurnout || ship.isBraking;
    const rawWarp = clamp((ship.machNumber - 2.6) / (5.8 - 2.6), 0, 1);
    const targetIntensity = braking ? 0 : rawWarp;
    const rate = braking ? 20.0 : targetIntensity > this.smoothedIntensity ? 6.0 : 11.0;
    this.smoothedIntensity = lerp(
      this.smoothedIntensity,
      targetIntensity,
      1 - Math.exp(-rate * dt),
    );

    const targetDissolve = braking ? 0 : 1;
    const dissolveRate = braking ? 24.0 : 7.0;
    this.groundDissolve = lerp(
      this.groundDissolve,
      targetDissolve,
      1 - Math.exp(-dissolveRate * dt),
    );

    if (this.smoothedIntensity <= 0.012) {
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
      10,
      Math.round(lerp(14, RADIAL_STREAK_COUNT, intensity)),
    );
    const streakLen = lerp(8.0, 32.0, intensity);
    const rushSpeed = Math.max(400, ship.speed * 0.58);
    const halfTanY = Math.tan(THREE.MathUtils.degToRad(camera.fov * 0.5));
    const halfTanX = halfTanY * Math.max(camera.aspect, 0.45);

    SCRATCH_FWD.set(0, 0, -1).applyQuaternion(camera.quaternion);
    SCRATCH_RIGHT.set(1, 0, 0).applyQuaternion(camera.quaternion);
    SCRATCH_UP.set(0, 1, 0).applyQuaternion(camera.quaternion);

    this.radialMat.opacity = lerp(0.24, 0.88, Math.pow(intensity, 0.85));

    for (let i = 0; i < activeCount; i++) {
      const slot = this.radialSlots[i];
      slot.zDepth -= rushSpeed * slot.speedMult * dt;
      if (slot.zDepth < 18) {
        slot.zDepth = 76 + this.nextRandom() * 20;
        slot.frustumRadius = 0.68 + this.nextRandom() * 0.38;
      }

      const cosA = Math.cos(slot.angle);
      const sinA = Math.sin(slot.angle);
      const rx = cosA * slot.frustumRadius * halfTanX * slot.zDepth;
      const ry = sinA * slot.frustumRadius * halfTanY * slot.zDepth;

      SCRATCH_POS.copy(camera.position)
        .addScaledVector(SCRATCH_RIGHT, rx)
        .addScaledVector(SCRATCH_UP, ry)
        .addScaledVector(SCRATCH_FWD, slot.zDepth);

      SCRATCH_SCALE.set(slot.thickness, slot.thickness, streakLen);
      SCRATCH_MAT.compose(SCRATCH_POS, camera.quaternion, SCRATCH_SCALE);
      this.radialMesh.setMatrixAt(i, SCRATCH_MAT);

      const groundTint = clamp((-sinA + 0.12) * 0.78, 0, 1);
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
    const machRamp = clamp((ship.machNumber - 3.1) / (5.8 - 3.1), 0, 1);
    const groundIntensity = machRamp * clamp(intensity * 1.4, 0, 1) * this.groundDissolve;
    if (groundIntensity <= 0.015) {
      this.groundMesh.count = 0;
      return;
    }

    const activeCount = Math.max(
      10,
      Math.round(lerp(12, GROUND_STREAK_COUNT, groundIntensity)),
    );

    const speed = Math.max(ship.speed, 1);
    const dirX = ship.speed > 4 ? ship.velocity.x / speed : -Math.sin(ship.yaw);
    const dirZ = ship.speed > 4 ? ship.velocity.z / speed : -Math.cos(ship.yaw);
    const rightX = -dirZ;
    const rightZ = dirX;
    const travelYaw = Math.atan2(-dirX, -dirZ);

    const shipWorldX = ship.position.x + originX;
    const shipWorldZ = ship.position.z + originZ;
    const ribbonBaseLen = lerp(22, 118, groundIntensity);

    this.groundMat.uniforms.uOpacity.value = lerp(0.16, 0.78, Math.pow(groundIntensity, 0.85));

    for (let i = 0; i < activeCount; i++) {
      const slot = this.groundSlots[i];
      const dx = slot.worldX - shipWorldX;
      const dz = slot.worldZ - shipWorldZ;
      const along = dx * dirX + dz * dirZ;
      const distSq = dx * dx + dz * dz;

      if (!slot.initialized || along < -48 || distSq > 280 * 280) {
        slot.initialized = true;
        const spawnAhead = 45 + this.nextRandom() * 195;
        slot.worldX = shipWorldX + dirX * spawnAhead + rightX * slot.lateralOffset;
        slot.worldZ = shipWorldZ + dirZ * spawnAhead + rightZ * slot.lateralOffset;
        const gUnder = terrain.getHeight(slot.worldX, slot.worldZ);
        const gAhead = terrain.getHeight(slot.worldX + dirX * 14, slot.worldZ + dirZ * 14);
        slot.worldY = gUnder + 0.55;
        slot.pitch = clamp(Math.atan2(gAhead - gUnder, 14), -0.35, 0.35);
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
