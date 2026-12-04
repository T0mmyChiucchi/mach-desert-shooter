import { HOVER_SHIP_CONFIG, type MutableHoverShip } from '../entities/HoverShip.ts';
import type { MachTier } from '../events/DomainEvents.ts';
import {
  clamp,
  copyVec3,
  lerp,
  moveTowards,
  smoothstep,
  wrapAngle,
} from '../math/Vec3.ts';
import type { InputSnapshot } from '../ports/IInputPort.ts';
import type { TerrainHeightField } from '../world/TerrainHeightField.ts';
import {
  computeAccelPitchBias,
  stepVerticalGroundEffectAndAttitude,
} from './HoverCushionPhysics.ts';
import {
  computeBoostForwardAccel,
  computeBrakedSpeed,
  stepBoostState,
  stepTimersAndShield,
  updateMachTelemetry,
} from './MachPropulsion.ts';

const BITE_DURATION = 0.55;

export interface HoverStepResult {
  machJustBroken: boolean;
  machBreakFromTier: MachTier;
  machBreakToTier: MachTier;
  burnoutTriggered: boolean;
  distanceDelta: number;
}

export function createHoverStepResult(): HoverStepResult {
  return {
    machJustBroken: false,
    machBreakFromTier: 0,
    machBreakToTier: 0,
    burnoutTriggered: false,
    distanceDelta: 0,
  };
}

/**
 * Advances 360-degree open-desert hover-drift, brake-turn BURNOUT, high-grip bite,
 * and one-sided ground-effect cushion physics for one fixed simulation step without heap allocations.
 */
export function stepHoverShip(
  ship: MutableHoverShip,
  input: InputSnapshot,
  terrain: TerrainHeightField,
  originX: number,
  originZ: number,
  dt: number,
  outResult: HoverStepResult,
): void {
  outResult.machJustBroken = false;
  outResult.machBreakFromTier = 0;
  outResult.machBreakToTier = 0;
  outResult.burnoutTriggered = false;
  copyVec3(ship.prevPosition, ship.position);

  const brakeInput = input.brake || input.moveY < -0.18;
  stepTimersAndShield(ship, dt);
  stepBoostState(ship, input, brakeInput, dt);

  const speedBefore = Math.hypot(ship.velocity.x, ship.velocity.z);
  const steerMag = Math.abs(input.moveX);
  const isBrakeTurning = brakeInput && steerMag > 0.15 && speedBefore > 32;

  const prevFwdX = -Math.sin(ship.yaw);
  const prevFwdZ = -Math.cos(ship.yaw);
  const prevRightX = Math.cos(ship.yaw);
  const prevRightZ = -Math.sin(ship.yaw);
  const prevVFwd = ship.velocity.x * prevFwdX + ship.velocity.z * prevFwdZ;
  const prevVLat = ship.velocity.x * prevRightX + ship.velocity.z * prevRightZ;
  const prevSlip = speedBefore > 1.5 ? Math.atan2(prevVLat, prevVFwd) : 0;

  updateBiteTimer(ship, isBrakeTurning, brakeInput, input, steerMag, speedBefore, prevSlip, dt);
  stepYawSteering(ship, input, speedBefore, isBrakeTurning, dt);

  const fwdX = -Math.sin(ship.yaw);
  const fwdZ = -Math.cos(ship.yaw);
  const rightX = Math.cos(ship.yaw);
  const rightZ = -Math.sin(ship.yaw);

  stepHorizontalDriftPhysics(
    ship, input, fwdX, fwdZ, rightX, rightZ, brakeInput, isBrakeTurning, dt,
  );

  const dx = ship.velocity.x * dt;
  const dz = ship.velocity.z * dt;
  ship.position.x += dx;
  ship.position.z += dz;
  outResult.distanceDelta = Math.sqrt(dx * dx + dz * dz);

  const finalSpeed = Math.hypot(ship.velocity.x, ship.velocity.z);
  const finalVFwd = ship.velocity.x * fwdX + ship.velocity.z * fwdZ;
  const finalVLat = ship.velocity.x * rightX + ship.velocity.z * rightZ;
  const finalSlip = finalSpeed > 1.5 ? Math.atan2(finalVLat, finalVFwd) : 0;

  ship.forwardSpeed = finalVFwd;
  ship.speed = finalSpeed;
  ship.lateralSpeed = finalVLat;
  ship.slipAngleRad = finalSlip;
  ship.headingYaw = ship.yaw;
  ship.isBraking = brakeInput && finalSpeed > 14;

  updateDriftBurnoutAndMach(ship, finalSpeed, finalSlip, isBrakeTurning, outResult);

  const accelPitchBias = computeAccelPitchBias(ship, input, brakeInput, finalSpeed);
  stepVerticalGroundEffectAndAttitude(
    ship, input, terrain, originX, originZ, fwdX, fwdZ,
    finalSpeed, finalSlip, isBrakeTurning, accelPitchBias, dt,
  );

  ship.bankRoll = ship.roll;
  ship.pitchAngle = ship.pitch;
}

function updateBiteTimer(
  ship: MutableHoverShip,
  isBrakeTurning: boolean,
  brakeInput: boolean,
  input: InputSnapshot,
  steerMag: number,
  speedBefore: number,
  prevSlip: number,
  dt: number,
): void {
  if (isBrakeTurning) {
    ship.biteTimer = 0;
  } else {
    const exitedBrakeTurn =
      ship.wasBrakeTurning && speedBefore > 40 && Math.abs(prevSlip) > 0.2;
    const throttleRealign =
      !brakeInput &&
      (input.moveY > 0.25 || ship.isBoosting) &&
      steerMag < 0.2 &&
      speedBefore > 55 &&
      Math.abs(prevSlip) > 0.3;

    if (exitedBrakeTurn || ship.isBurnout) {
      ship.biteTimer = BITE_DURATION;
    } else if (throttleRealign && ship.biteTimer <= 0) {
      ship.biteTimer = 0.36;
    } else {
      ship.biteTimer = Math.max(0, ship.biteTimer - dt);
    }

    if (ship.biteTimer > 0 && Math.abs(prevSlip) < 0.05) {
      ship.biteTimer = Math.min(ship.biteTimer, 0.06);
    }
  }

  ship.wasBrakeTurning = isBrakeTurning;
}

function stepYawSteering(
  ship: MutableHoverShip,
  input: InputSnapshot,
  speedBefore: number,
  isBrakeTurning: boolean,
  dt: number,
): void {
  const combatNorm = smoothstep(20, HOVER_SHIP_CONFIG.combatRefSpeed, speedBefore);
  const highMachNorm = smoothstep(
    HOVER_SHIP_CONFIG.combatRefSpeed,
    HOVER_SHIP_CONFIG.machBoostMaxSpeed,
    speedBefore,
  );
  const baseTurnRate = lerp(2.45, 1.32, combatNorm) - highMachNorm * 0.44;
  const turnRate = isBrakeTurning ? baseTurnRate * 1.82 : baseTurnRate;
  ship.yaw = wrapAngle(ship.yaw - input.moveX * turnRate * dt);
}

function stepHorizontalDriftPhysics(
  ship: MutableHoverShip,
  input: InputSnapshot,
  fwdX: number,
  fwdZ: number,
  rightX: number,
  rightZ: number,
  brakeInput: boolean,
  isBrakeTurning: boolean,
  dt: number,
): void {
  let vFwd = ship.velocity.x * fwdX + ship.velocity.z * fwdZ;
  let vLat = ship.velocity.x * rightX + ship.velocity.z * rightZ;
  const speedNow = Math.hypot(vFwd, vLat);
  const slipNow = speedNow > 1.5 ? Math.atan2(vLat, vFwd) : 0;

  const lowSpeedGrip = 1 - smoothstep(25, 110, speedNow);
  const combatCarveNorm = smoothstep(110, HOVER_SHIP_CONFIG.combatRefSpeed, speedNow);
  const highMachCarveNorm = smoothstep(
    HOVER_SHIP_CONFIG.combatRefSpeed,
    HOVER_SHIP_CONFIG.machBoostMaxSpeed,
    speedNow,
  );
  const highSpeedCarve = lerp(1.48, 1.02, combatCarveNorm) + highMachCarveNorm * 0.45;
  const aeroCarveScale = ship.biteTimer > 0 ? 1 : smoothstep(18, 55, Math.max(0, vFwd));
  let carveRate = lerp(highSpeedCarve, 6.8, lowSpeedGrip) * aeroCarveScale;
  let latDrag = lerp(0.42, 4.8, lowSpeedGrip);

  if (isBrakeTurning) {
    carveRate = 0.24 * aeroCarveScale;
    latDrag = 0.28;
  } else if (ship.biteTimer > 0) {
    const biteFactor = clamp(ship.biteTimer / BITE_DURATION, 0, 1);
    carveRate = Math.max(carveRate, lerp(3.4, 7.6, biteFactor));
    latDrag = Math.min(latDrag, 0.35);
  } else if (vFwd < -5 && input.moveY < -0.1 && speedNow < 50) {
    carveRate = 0;
  }

  // Rotate velocity vector toward ship nose without throwing away kinetic speed
  if (Math.abs(slipNow) > 1e-4 && carveRate > 0) {
    const maxStep = (ship.biteTimer > 0 ? 5.2 : 4.2) * dt;
    const rawStep = slipNow * (1 - Math.exp(-carveRate * dt));
    const carveDelta = clamp(rawStep, -maxStep, maxStep);
    const cosC = Math.cos(carveDelta);
    const sinC = Math.sin(carveDelta);
    const rotVx = ship.velocity.x * cosC + ship.velocity.z * sinC;
    const rotVz = ship.velocity.z * cosC - ship.velocity.x * sinC;

    const inducedFactor =
      !isBrakeTurning && ship.biteTimer <= 0
        ? Math.exp(-0.14 * Math.abs(Math.sin(slipNow)) * dt)
        : 1;
    ship.velocity.x = rotVx * inducedFactor;
    ship.velocity.z = rotVz * inducedFactor;

    vFwd = ship.velocity.x * fwdX + ship.velocity.z * fwdZ;
    vLat = ship.velocity.x * rightX + ship.velocity.z * rightZ;
  }

  const postCarveSpeed = Math.hypot(vFwd, vLat);
  const activeReversing =
    input.moveY < -0.05 &&
    !ship.isBoosting &&
    (postCarveSpeed <= 14 || (vFwd < -0.5 && !isBrakeTurning && !input.brake));

  if (brakeInput && postCarveSpeed > 14 && !activeReversing) {
    const nextSpeed = computeBrakedSpeed(postCarveSpeed, isBrakeTurning, dt);
    const scale = nextSpeed / postCarveSpeed;
    vFwd *= scale;
    vLat *= scale;
  } else if (ship.isBoosting && !brakeInput) {
    const boostAccel = computeBoostForwardAccel(vFwd);
    vFwd = Math.min(HOVER_SHIP_CONFIG.machBoostMaxSpeed, vFwd + boostAccel * dt);
    const maxSpeed = HOVER_SHIP_CONFIG.machBoostMaxSpeed;
    if (vFwd * vFwd + vLat * vLat > maxSpeed * maxSpeed) {
      vFwd = Math.min(vFwd, Math.sqrt(Math.max(0, maxSpeed * maxSpeed - vLat * vLat)));
    }
  } else if (input.moveY > 0.02 && !brakeInput) {
    const throttleMax = HOVER_SHIP_CONFIG.cruiseSpeed * input.moveY;
    if (vFwd < throttleMax) {
      const accel = 165 * input.moveY;
      const drag = accel / Math.max(throttleMax, 1);
      vFwd += (accel - drag * Math.max(0, vFwd)) * dt;
    } else {
      vFwd = lerp(vFwd, throttleMax, 1 - Math.exp(-0.55 * dt));
    }
  } else if (activeReversing) {
    const targetRev = input.moveY * HOVER_SHIP_CONFIG.reverseMaxSpeed;
    vFwd = moveTowards(vFwd, targetRev, 95 * dt);
  } else {
    const coastDrag = Math.abs(vFwd) > 25 ? 0.22 : Math.abs(vFwd) > 3 ? 0.85 : 2.8;
    vFwd *= Math.exp(-coastDrag * dt);
  }

  // Lateral strafe (Q/E) or anisotropic lateral hull drag
  if (Math.abs(input.strafeX) > 0.02 && !isBrakeTurning) {
    const targetStrafe = input.strafeX * HOVER_SHIP_CONFIG.strafeMaxSpeed;
    vLat = moveTowards(vLat, targetStrafe, 135 * dt);
  } else {
    vLat *= Math.exp(-latDrag * dt);
  }

  if (
    Math.abs(vFwd) < 0.08 &&
    Math.abs(vLat) < 0.08 &&
    Math.abs(input.moveY) <= 0.02 &&
    Math.abs(input.strafeX) <= 0.02
  ) {
    vFwd = 0;
    vLat = 0;
  }

  ship.velocity.x = fwdX * vFwd + rightX * vLat;
  ship.velocity.z = fwdZ * vFwd + rightZ * vLat;
}

function updateDriftBurnoutAndMach(
  ship: MutableHoverShip,
  speed: number,
  slipRad: number,
  isBrakeTurning: boolean,
  outResult: HoverStepResult,
): void {
  const absSlip = Math.abs(slipRad);
  const burnoutEntry =
    isBrakeTurning &&
    speed > HOVER_SHIP_CONFIG.burnoutMinSpeed &&
    absSlip > HOVER_SHIP_CONFIG.burnoutMinSlipRad;

  if (burnoutEntry) {
    ship.isBurnout = true;
    if (ship.burnoutCooldown <= 0) {
      ship.burnoutCooldown = HOVER_SHIP_CONFIG.burnoutCooldown;
      outResult.burnoutTriggered = true;
    }
  } else {
    ship.isBurnout =
      ship.isBurnout && isBrakeTurning && speed > 55 && absSlip > 0.28;
  }

  ship.isDrifting = speed > 32 && absSlip > HOVER_SHIP_CONFIG.driftMinSlipRad;

  const prevTier = updateMachTelemetry(ship, speed);
  if (ship.machTier > prevTier) {
    outResult.machJustBroken = true;
    outResult.machBreakFromTier = prevTier;
    outResult.machBreakToTier = ship.machTier;
  }
}
