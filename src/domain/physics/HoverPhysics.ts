import { HOVER_SHIP_CONFIG, type HoverShip } from '../entities/HoverShip.ts';
import { clamp, copyVec3, lerp, moveTowards, wrapAngle } from '../math/Vec3.ts';
import type { InputSnapshot } from '../ports/IInputPort.ts';
import type { TerrainHeightField } from '../world/TerrainHeightField.ts';

export interface HoverStepResult {
  machJustBroken: boolean;
  distanceDelta: number;
}

export function createHoverStepResult(): HoverStepResult {
  return {
    machJustBroken: false,
    distanceDelta: 0,
  };
}

/**
 * Advances arcade hover-ship physics for one fixed simulation step without heap allocations.
 */
export function stepHoverShip(
  ship: HoverShip,
  input: InputSnapshot,
  terrain: TerrainHeightField,
  originX: number,
  originZ: number,
  dt: number,
  outResult: HoverStepResult,
): void {
  outResult.machJustBroken = false;
  copyVec3(ship.prevPosition, ship.position);

  // Timers & delayed shield regen
  ship.fireCooldown = Math.max(0, ship.fireCooldown - dt);
  ship.invulnTimer = Math.max(0, ship.invulnTimer - dt);
  ship.spireGrazeCooldown = Math.max(0, ship.spireGrazeCooldown - dt);

  if (ship.shieldRegenTimer > 0) {
    ship.shieldRegenTimer = Math.max(0, ship.shieldRegenTimer - dt);
  } else if (ship.shield > 0 && ship.shield < ship.maxShield) {
    ship.shield = Math.min(
      ship.maxShield,
      ship.shield + HOVER_SHIP_CONFIG.shieldRegenRate * dt,
    );
  }

  // Boost heat & overheat hysteresis
  if (input.secondaryAction && !ship.boostOverheated) {
    ship.isBoosting = true;
    ship.boostHeat = clamp(ship.boostHeat + HOVER_SHIP_CONFIG.boostHeatRate * dt, 0, 1);
    if (ship.boostHeat >= 1) {
      ship.boostOverheated = true;
      ship.isBoosting = false;
    }
  } else {
    ship.isBoosting = false;
    ship.boostHeat = clamp(ship.boostHeat - HOVER_SHIP_CONFIG.boostCoolRate * dt, 0, 1);
    if (ship.boostOverheated && ship.boostHeat <= HOVER_SHIP_CONFIG.boostRecoverThreshold) {
      ship.boostOverheated = false;
    }
  }

  // Speed & throttle trim
  const trimSpeed =
    input.moveY >= 0
      ? lerp(HOVER_SHIP_CONFIG.cruiseSpeed, HOVER_SHIP_CONFIG.maxTrimSpeed, input.moveY)
      : lerp(HOVER_SHIP_CONFIG.cruiseSpeed, HOVER_SHIP_CONFIG.minTrimSpeed, -input.moveY);

  const targetSpeed = ship.isBoosting ? HOVER_SHIP_CONFIG.machBoostMaxSpeed : trimSpeed;
  const accelRate = ship.isBoosting
    ? 250
    : ship.forwardSpeed > targetSpeed
      ? 145
      : 115;

  ship.forwardSpeed = moveTowards(ship.forwardSpeed, targetSpeed, accelRate * dt);

  // Yaw steering & visual banking roll
  const speedRatio = clamp(
    (ship.forwardSpeed - HOVER_SHIP_CONFIG.cruiseSpeed) /
      (HOVER_SHIP_CONFIG.machBoostMaxSpeed - HOVER_SHIP_CONFIG.cruiseSpeed),
    0,
    1,
  );
  const maxTurnRate = lerp(1.55, 0.95, speedRatio);
  ship.yaw = wrapAngle(ship.yaw - input.moveX * maxTurnRate * dt);

  const targetRoll = -input.moveX * 0.62;
  const rollBlend = 1 - Math.exp(-10 * dt);
  ship.roll = lerp(ship.roll, targetRoll, rollBlend);

  // Horizontal velocity with crisp arcade grip + immediate dodge authority
  const fwdX = -Math.sin(ship.yaw);
  const fwdZ = -Math.cos(ship.yaw);
  const rightX = Math.cos(ship.yaw);
  const rightZ = -Math.sin(ship.yaw);

  const dodgeVel = input.moveX * 14;
  const desiredVx = fwdX * ship.forwardSpeed + rightX * dodgeVel;
  const desiredVz = fwdZ * ship.forwardSpeed + rightZ * dodgeVel;
  const gripBlend = 1 - Math.exp(-12 * dt);

  ship.velocity.x = lerp(ship.velocity.x, desiredVx, gripBlend);
  ship.velocity.z = lerp(ship.velocity.z, desiredVz, gripBlend);

  const dx = ship.velocity.x * dt;
  const dz = ship.velocity.z * dt;
  ship.position.x += dx;
  ship.position.z += dz;
  outResult.distanceDelta = Math.sqrt(dx * dx + dz * dz);

  // Spring-damped hover height above absolute world terrain
  const worldX = ship.position.x + originX;
  const worldZ = ship.position.z + originZ;
  const groundUnder = terrain.getHeight(worldX, worldZ);
  const groundAhead = terrain.getHeight(worldX + fwdX * 18, worldZ + fwdZ * 18);

  const blendedGround = Math.max(groundUnder, lerp(groundUnder, groundAhead, 0.35));
  const clearance = lerp(
    HOVER_SHIP_CONFIG.baseHoverHeight,
    HOVER_SHIP_CONFIG.boostHoverHeight,
    speedRatio,
  );
  const desiredY = blendedGround + clearance;

  const ay =
    (desiredY - ship.position.y) * HOVER_SHIP_CONFIG.hoverSpringK -
    ship.velocity.y * HOVER_SHIP_CONFIG.hoverDampingC;
  ship.velocity.y += ay * dt;
  ship.position.y += ship.velocity.y * dt;

  const minFloor = groundUnder + HOVER_SHIP_CONFIG.minClearance;
  if (ship.position.y < minFloor) {
    ship.position.y = minFloor;
    if (ship.velocity.y < 0) {
      ship.velocity.y = 0;
    }
  }

  // Smooth pitch tracking terrain slope & climb rate
  const slopePitch = clamp(
    Math.atan2(groundAhead - groundUnder, 18) * 0.65 +
      clamp(ship.velocity.y * 0.014, -0.18, 0.18),
    -0.34,
    0.4,
  );
  ship.pitch = lerp(ship.pitch, slopePitch, 1 - Math.exp(-8 * dt));

  // Mach 1 threshold with hysteresis
  if (!ship.machBroken && ship.forwardSpeed >= HOVER_SHIP_CONFIG.mach1Speed) {
    ship.machBroken = true;
    outResult.machJustBroken = true;
  } else if (ship.machBroken && ship.forwardSpeed < HOVER_SHIP_CONFIG.machResetSpeed) {
    ship.machBroken = false;
  }
}
