import * as THREE from 'three';
import { GameState } from '../../domain/entities/Faction.ts';
import { HOVER_SHIP_CONFIG, type HoverShip } from '../../domain/entities/HoverShip.ts';
import { clamp, lerp, smoothstep } from '../../domain/math/Vec3.ts';
import type { TerrainHeightField } from '../../domain/world/TerrainHeightField.ts';

const SCRATCH_SPRING = { value: 0, velocity: 0 };

/**
 * Critically damped speed- and drift-aware chase camera rig.
 * Pulls tight behind the craft at 0 m/s hover for gunship aiming, pulls back and widens FOV
 * toward boost, swings smoothly toward the outside of broadside drifts, and adds subtle
 * horizon roll proportional to lateral G-force.
 */
export class ChaseCameraRig {
  private initialized = false;
  private currentFov = 60;
  private shakeIntensity = 0;
  private fovKick = 0;

  private camPosX = 0;
  private camPosY = 0;
  private camPosZ = 0;
  private camVelX = 0;
  private camVelY = 0;
  private camVelZ = 0;

  private lookX = 0;
  private lookY = 0;
  private lookZ = 0;
  private lookVelX = 0;
  private lookVelY = 0;
  private lookVelZ = 0;

  private chaseDirX = 0;
  private chaseDirZ = -1;
  private chaseVelX = 0;
  private chaseVelZ = 0;

  private horizonRoll = 0;
  private horizonRollVel = 0;
  private prevShipVx = 0;
  private prevShipVz = 0;

  private readonly scratchLook = new THREE.Vector3();

  public reset(): void {
    this.initialized = false;
    this.camVelX = 0;
    this.camVelY = 0;
    this.camVelZ = 0;
    this.lookVelX = 0;
    this.lookVelY = 0;
    this.lookVelZ = 0;
    this.chaseVelX = 0;
    this.chaseVelZ = 0;
    this.horizonRoll = 0;
    this.horizonRollVel = 0;
  }

  public triggerMachKick(): void {
    this.shakeIntensity = Math.max(this.shakeIntensity, 0.72);
    this.fovKick = 3.8;
  }

  public triggerDamageShake(): void {
    this.shakeIntensity = Math.max(this.shakeIntensity, 0.52);
  }

  public triggerBurnoutShake(): void {
    this.shakeIntensity = Math.max(this.shakeIntensity, 0.24);
  }

  public shiftOrigin(camera: THREE.PerspectiveCamera, dx: number, dz: number): void {
    this.camPosX -= dx;
    this.camPosZ -= dz;
    this.lookX -= dx;
    this.lookZ -= dz;
    camera.position.x -= dx;
    camera.position.z -= dz;
  }

  public update(
    camera: THREE.PerspectiveCamera,
    ship: HoverShip,
    state: GameState,
    terrain: TerrainHeightField,
    originX: number,
    originZ: number,
    dt: number,
    elapsed: number,
  ): void {
    const fwdX = -Math.sin(ship.yaw);
    const fwdZ = -Math.cos(ship.yaw);
    const rightX = Math.cos(ship.yaw);
    const rightZ = -Math.sin(ship.yaw);

    // Lateral G-force computed from velocity change (FloatingOrigin-invariant)
    let latAccel = 0;
    if (this.initialized && dt > 1e-4) {
      const ax = (ship.velocity.x - this.prevShipVx) / dt;
      const az = (ship.velocity.z - this.prevShipVz) / dt;
      latAccel = ax * rightX + az * rightZ;
    }
    this.prevShipVx = ship.velocity.x;
    this.prevShipVz = ship.velocity.z;

    let targetCamX: number;
    let targetCamY: number;
    let targetCamZ: number;
    let targetLookX: number;
    let targetLookY: number;
    let targetLookZ: number;
    let targetFov: number;
    let targetHorizonRoll = 0;

    if (state === GameState.Menu) {
      const orbitOffset = Math.sin(elapsed * 0.25) * 4.5;
      targetCamX = ship.position.x - fwdX * 14.5 + rightX * orbitOffset;
      targetCamY = ship.position.y + 5.2;
      targetCamZ = ship.position.z - fwdZ * 14.5 + rightZ * orbitOffset;
      targetLookX = ship.position.x + fwdX * 18;
      targetLookY = ship.position.y + 1.2;
      targetLookZ = ship.position.z + fwdZ * 18;
      targetFov = 68;
      this.chaseDirX = fwdX;
      this.chaseDirZ = fwdZ;
    } else {
      const cruiseNorm = smoothstep(0, HOVER_SHIP_CONFIG.cruiseSpeed, ship.speed);
      const boostNorm = smoothstep(
        HOVER_SHIP_CONFIG.cruiseSpeed,
        HOVER_SHIP_CONFIG.machBoostMaxSpeed,
        ship.speed,
      );

      // Blend chase vector dynamically between ship heading and travel velocity during drifts
      let velDirX = fwdX;
      let velDirZ = fwdZ;
      if (ship.speed > 4) {
        velDirX = ship.velocity.x / ship.speed;
        velDirZ = ship.velocity.z / ship.speed;
      }
      const driftWeight =
        smoothstep(24, 165, ship.speed) * (ship.isBurnout ? 0.56 : 0.44);
      let desiredDirX = lerp(fwdX, velDirX, driftWeight);
      let desiredDirZ = lerp(fwdZ, velDirZ, driftWeight);
      const dirLen = Math.hypot(desiredDirX, desiredDirZ);
      if (dirLen > 1e-4) {
        desiredDirX /= dirLen;
        desiredDirZ /= dirLen;
      } else {
        desiredDirX = fwdX;
        desiredDirZ = fwdZ;
      }

      if (!this.initialized) {
        this.chaseDirX = desiredDirX;
        this.chaseDirZ = desiredDirZ;
        this.chaseVelX = 0;
        this.chaseVelZ = 0;
      } else {
        const dirOmega = ship.isDrifting ? 6.8 : 9.2;
        stepSpring(this.chaseDirX, desiredDirX, this.chaseVelX, dirOmega, dt);
        this.chaseDirX = SCRATCH_SPRING.value;
        this.chaseVelX = SCRATCH_SPRING.velocity;

        stepSpring(this.chaseDirZ, desiredDirZ, this.chaseVelZ, dirOmega, dt);
        this.chaseDirZ = SCRATCH_SPRING.value;
        this.chaseVelZ = SCRATCH_SPRING.velocity;

        const norm = Math.hypot(this.chaseDirX, this.chaseDirZ);
        if (norm > 1e-4) {
          this.chaseDirX /= norm;
          this.chaseDirZ /= norm;
        }
      }

      const slipReveal = clamp(Math.abs(ship.slipAngleRad) / 1.1, 0, 1);
      const followBack =
        lerp(9.0, 12.8, cruiseNorm) +
        lerp(0, 3.6, boostNorm) +
        slipReveal * 1.4;
      const followUp =
        lerp(2.9, 4.0, cruiseNorm) + lerp(0, 1.0, boostNorm);

      targetCamX = ship.position.x - this.chaseDirX * followBack;
      targetCamY = ship.position.y + followUp;
      targetCamZ = ship.position.z - this.chaseDirZ * followBack;

      const lookAhead = lerp(30, 24, boostNorm);
      targetLookX = ship.position.x + fwdX * lookAhead;
      targetLookY = ship.position.y + 1.2 + ship.pitch * 9;
      targetLookZ = ship.position.z + fwdZ * lookAhead;

      this.fovKick = Math.max(0, this.fovKick - dt * 5.2);
      targetFov = lerp(60, 73, cruiseNorm) + lerp(0, 23, boostNorm) + this.fovKick;

      targetHorizonRoll = clamp(-latAccel / 220 + ship.bankRoll * 0.08, -0.14, 0.14);
    }

    if (!this.initialized) {
      this.initialized = true;
      this.camPosX = targetCamX;
      this.camPosY = targetCamY;
      this.camPosZ = targetCamZ;
      this.lookX = targetLookX;
      this.lookY = targetLookY;
      this.lookZ = targetLookZ;
      this.horizonRoll = targetHorizonRoll;
    } else {
      const posOmega = state === GameState.Menu ? 10 : lerp(16, 12.5, smoothstep(20, 260, ship.speed));
      stepSpring(this.camPosX, targetCamX, this.camVelX, posOmega, dt);
      this.camPosX = SCRATCH_SPRING.value;
      this.camVelX = SCRATCH_SPRING.velocity;

      stepSpring(this.camPosY, targetCamY, this.camVelY, posOmega, dt);
      this.camPosY = SCRATCH_SPRING.value;
      this.camVelY = SCRATCH_SPRING.velocity;

      stepSpring(this.camPosZ, targetCamZ, this.camVelZ, posOmega, dt);
      this.camPosZ = SCRATCH_SPRING.value;
      this.camVelZ = SCRATCH_SPRING.velocity;

      const lookOmega = state === GameState.Menu ? 12 : 19;
      stepSpring(this.lookX, targetLookX, this.lookVelX, lookOmega, dt);
      this.lookX = SCRATCH_SPRING.value;
      this.lookVelX = SCRATCH_SPRING.velocity;

      stepSpring(this.lookY, targetLookY, this.lookVelY, lookOmega, dt);
      this.lookY = SCRATCH_SPRING.value;
      this.lookVelY = SCRATCH_SPRING.velocity;

      stepSpring(this.lookZ, targetLookZ, this.lookVelZ, lookOmega, dt);
      this.lookZ = SCRATCH_SPRING.value;
      this.lookVelZ = SCRATCH_SPRING.velocity;

      stepSpring(this.horizonRoll, targetHorizonRoll, this.horizonRollVel, 10.5, dt);
      this.horizonRoll = SCRATCH_SPRING.value;
      this.horizonRollVel = SCRATCH_SPRING.velocity;
    }

    // Prevent camera clipping beneath dune crests
    const camGround = terrain.getHeight(this.camPosX + originX, this.camPosZ + originZ);
    const minCamY = camGround + 1.5;
    if (this.camPosY < minCamY) {
      this.camPosY = minCamY;
      if (this.camVelY < 0) this.camVelY = 0;
    }

    camera.position.set(this.camPosX, this.camPosY, this.camPosZ);

    if (this.shakeIntensity > 0.001) {
      const shakeMag = this.shakeIntensity * 0.45;
      camera.position.x += Math.sin(elapsed * 73) * shakeMag;
      camera.position.y += Math.cos(elapsed * 89) * shakeMag * 0.75;
      this.shakeIntensity = Math.max(0, this.shakeIntensity - dt * 1.9);
    }

    this.currentFov = lerp(this.currentFov, targetFov, 1 - Math.exp(-7 * dt));
    if (Math.abs(this.currentFov - camera.fov) > 0.03) {
      camera.fov = this.currentFov;
      camera.updateProjectionMatrix();
    }

    this.scratchLook.set(this.lookX, this.lookY, this.lookZ);
    camera.up.set(0, 1, 0);
    camera.lookAt(this.scratchLook);
    if (Math.abs(this.horizonRoll) > 1e-4) {
      camera.rotateZ(this.horizonRoll);
    }
  }
}

function stepSpring(
  current: number,
  target: number,
  velocity: number,
  omega: number,
  dt: number,
): void {
  const diff = current - target;
  const temp = (velocity + omega * diff) * dt;
  const exp = Math.exp(-omega * dt);
  SCRATCH_SPRING.velocity = (velocity - omega * temp) * exp;
  SCRATCH_SPRING.value = target + (diff + temp) * exp;
}
