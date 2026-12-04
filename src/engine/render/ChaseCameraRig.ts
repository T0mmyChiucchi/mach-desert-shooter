import * as THREE from 'three';
import { GameState } from '../../domain/entities/Faction.ts';
import { HOVER_SHIP_CONFIG, type HoverShip } from '../../domain/entities/HoverShip.ts';
import type { MachBreakTier } from '../../domain/events/DomainEvents.ts';
import { clamp, lerp, smoothstep } from '../../domain/math/Vec3.ts';
import type { TerrainHeightField } from '../../domain/world/TerrainHeightField.ts';

const SCRATCH_SPRING = { value: 0, velocity: 0 };

/**
 * Critically damped speed- and drift-aware chase camera rig using velocity-invariant
 * ship-relative offset springs so high-Mach flight (2,060+ m/s) has zero spring lag.
 * Widens FOV smoothly up to ~116 deg at Mach 6 and pulls back/lower for tunnel-vision framing.
 */
export class ChaseCameraRig {
  private initialized = false;
  private currentFov = 62;
  private shakeIntensity = 0;
  private fovKick = 0;

  private camOffsetX = 0;
  private camOffsetY = 0;
  private camOffsetZ = 0;
  private camVelX = 0;
  private camVelY = 0;
  private camVelZ = 0;

  private lookOffsetX = 0;
  private lookOffsetY = 0;
  private lookOffsetZ = 0;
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
    this.currentFov = 62;
    this.shakeIntensity = 0;
    this.fovKick = 0;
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

  public triggerMachKick(tier: MachBreakTier = 1): void {
    const tierScale = 0.72 + (tier - 1) * 0.14;
    this.shakeIntensity = Math.max(this.shakeIntensity, 0.5 * tierScale);
    this.fovKick = Math.max(this.fovKick, 2.5 + tier * 0.35);
  }

  public triggerDamageShake(): void {
    this.shakeIntensity = Math.max(this.shakeIntensity, 0.52);
  }

  public triggerWalkerDestroyShake(): void {
    this.shakeIntensity = Math.max(this.shakeIntensity, 0.72);
  }

  public triggerStompShake(distanceMeters: number): void {
    if (distanceMeters > 420) return;
    const strength = clamp(1 - distanceMeters / 420, 0.15, 1) * 0.78;
    this.shakeIntensity = Math.max(this.shakeIntensity, strength);
  }

  public triggerBurnoutShake(): void {
    this.shakeIntensity = Math.max(this.shakeIntensity, 0.24);
  }

  public shiftOrigin(camera: THREE.PerspectiveCamera, dx: number, dz: number): void {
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

    let targetCamOffX: number;
    let targetCamOffY: number;
    let targetCamOffZ: number;
    let targetLookOffX: number;
    let targetLookOffY: number;
    let targetLookOffZ: number;
    let targetFov: number;
    let targetHorizonRoll = 0;

    if (state === GameState.Menu) {
      const orbitOffset = Math.sin(elapsed * 0.25) * 4.5;
      targetCamOffX = -fwdX * 14.5 + rightX * orbitOffset;
      targetCamOffY = 5.2;
      targetCamOffZ = -fwdZ * 14.5 + rightZ * orbitOffset;
      targetLookOffX = fwdX * 18;
      targetLookOffY = 1.2;
      targetLookOffZ = fwdZ * 18;
      targetFov = 68;
      this.chaseDirX = fwdX;
      this.chaseDirZ = fwdZ;
    } else {
      const cruiseNorm = smoothstep(0, HOVER_SHIP_CONFIG.cruiseSpeed, ship.speed);
      const mach1Norm = smoothstep(
        HOVER_SHIP_CONFIG.cruiseSpeed,
        HOVER_SHIP_CONFIG.combatRefSpeed,
        ship.speed,
      );
      const hyperMachNorm = smoothstep(
        HOVER_SHIP_CONFIG.combatRefSpeed,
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
        const dirOmega = ship.isDrifting ? 6.8 : 9.6;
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
        lerp(9.2, 12.8, cruiseNorm) +
        lerp(0, 2.4, mach1Norm) +
        lerp(0, 3.6, hyperMachNorm) +
        slipReveal * 1.4;
      const followUp =
        lerp(2.9, 3.9, cruiseNorm) +
        lerp(0, 0.35, mach1Norm) -
        lerp(0, 1.2, hyperMachNorm);

      targetCamOffX = -this.chaseDirX * followBack;
      targetCamOffY = followUp;
      targetCamOffZ = -this.chaseDirZ * followBack;

      const lookAhead = lerp(30, 24, mach1Norm) + hyperMachNorm * 14;
      targetLookOffX = fwdX * lookAhead;
      targetLookOffY = lerp(1.2, 0.72, hyperMachNorm) + ship.pitch * 9;
      targetLookOffZ = fwdZ * lookAhead;

      this.fovKick = Math.max(0, this.fovKick - dt * 5.2);
      targetFov =
        lerp(62, 68, cruiseNorm) +
        lerp(0, 14, mach1Norm) +
        lerp(0, 34, hyperMachNorm) +
        this.fovKick;

      targetHorizonRoll = clamp(-latAccel / 240 + ship.bankRoll * 0.08, -0.14, 0.14);
    }

    if (!this.initialized) {
      this.initialized = true;
      this.camOffsetX = targetCamOffX;
      this.camOffsetY = targetCamOffY;
      this.camOffsetZ = targetCamOffZ;
      this.lookOffsetX = targetLookOffX;
      this.lookOffsetY = targetLookOffY;
      this.lookOffsetZ = targetLookOffZ;
      this.horizonRoll = targetHorizonRoll;
    } else {
      const posOmega = state === GameState.Menu ? 10 : lerp(15, 11.5, smoothstep(20, 400, ship.speed));
      stepSpring(this.camOffsetX, targetCamOffX, this.camVelX, posOmega, dt);
      this.camOffsetX = SCRATCH_SPRING.value;
      this.camVelX = SCRATCH_SPRING.velocity;

      stepSpring(this.camOffsetY, targetCamOffY, this.camVelY, posOmega, dt);
      this.camOffsetY = SCRATCH_SPRING.value;
      this.camVelY = SCRATCH_SPRING.velocity;

      stepSpring(this.camOffsetZ, targetCamOffZ, this.camVelZ, posOmega, dt);
      this.camOffsetZ = SCRATCH_SPRING.value;
      this.camVelZ = SCRATCH_SPRING.velocity;

      const lookOmega = state === GameState.Menu ? 12 : 18;
      stepSpring(this.lookOffsetX, targetLookOffX, this.lookVelX, lookOmega, dt);
      this.lookOffsetX = SCRATCH_SPRING.value;
      this.lookVelX = SCRATCH_SPRING.velocity;

      stepSpring(this.lookOffsetY, targetLookOffY, this.lookVelY, lookOmega, dt);
      this.lookOffsetY = SCRATCH_SPRING.value;
      this.lookVelY = SCRATCH_SPRING.velocity;

      stepSpring(this.lookOffsetZ, targetLookOffZ, this.lookVelZ, lookOmega, dt);
      this.lookOffsetZ = SCRATCH_SPRING.value;
      this.lookVelZ = SCRATCH_SPRING.velocity;

      stepSpring(this.horizonRoll, targetHorizonRoll, this.horizonRollVel, 10.5, dt);
      this.horizonRoll = SCRATCH_SPRING.value;
      this.horizonRollVel = SCRATCH_SPRING.velocity;
    }

    const camPosX = ship.position.x + this.camOffsetX;
    let camPosY = ship.position.y + this.camOffsetY;
    const camPosZ = ship.position.z + this.camOffsetZ;

    // Prevent camera clipping beneath dune crests
    const camGround = terrain.getHeight(camPosX + originX, camPosZ + originZ);
    const minCamY = camGround + 1.5;
    if (camPosY < minCamY) {
      camPosY = minCamY;
      this.camOffsetY = camPosY - ship.position.y;
      if (this.camVelY < 0) this.camVelY = 0;
    }

    camera.position.set(camPosX, camPosY, camPosZ);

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

    this.scratchLook.set(
      ship.position.x + this.lookOffsetX,
      ship.position.y + this.lookOffsetY,
      ship.position.z + this.lookOffsetZ,
    );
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
