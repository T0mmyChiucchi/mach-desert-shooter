import { HOVER_SHIP_CONFIG, type MutableHoverShip } from '../entities/HoverShip.ts';
import { clamp, lerp } from '../math/Vec3.ts';
import type { InputSnapshot } from '../ports/IInputPort.ts';
import type { TerrainHeightField } from '../world/TerrainHeightField.ts';

const AIRBORNE_MARGIN = 0.55;

export function computeAccelPitchBias(
  ship: MutableHoverShip,
  input: InputSnapshot,
  brakeInput: boolean,
  speed: number,
): number {
  if (brakeInput && speed > 14) {
    return -0.058;
  }
  if (ship.isBoosting) {
    return 0.048;
  }
  if (input.moveY > 0.05) {
    return 0.024 * input.moveY;
  }
  if (input.moveY < -0.05) {
    return -0.022;
  }
  return 0;
}

/**
 * Advances the one-sided ground-effect hover cushion, natural gravity air-time above
 * the cushion, terrain/flight pitch, and second-order damped banking roll.
 */
export function stepVerticalGroundEffectAndAttitude(
  ship: MutableHoverShip,
  input: InputSnapshot,
  terrain: TerrainHeightField,
  originX: number,
  originZ: number,
  fwdX: number,
  fwdZ: number,
  speed: number,
  slipRad: number,
  isBrakeTurning: boolean,
  accelPitchBias: number,
  dt: number,
): void {
  const worldX = ship.position.x + originX;
  const worldZ = ship.position.z + originZ;
  const groundUnder = terrain.getHeight(worldX, worldZ);

  // Sample uphill ramp along actual travel direction without prematurely dropping off crests
  let travelDirX = fwdX;
  let travelDirZ = fwdZ;
  if (speed > 2) {
    travelDirX = ship.velocity.x / speed;
    travelDirZ = ship.velocity.z / speed;
  }
  const lookAhead = clamp(speed * 0.055, 4, 18);
  const groundAheadTravel = terrain.getHeight(
    worldX + travelDirX * lookAhead,
    worldZ + travelDirZ * lookAhead,
  );
  const rampGround =
    groundAheadTravel > groundUnder
      ? lerp(groundUnder, groundAheadTravel, 0.35)
      : groundUnder;

  const speedNorm = clamp(speed / HOVER_SHIP_CONFIG.machBoostMaxSpeed, 0, 1);
  const cushionCeiling = lerp(
    HOVER_SHIP_CONFIG.baseHoverHeight,
    HOVER_SHIP_CONFIG.boostHoverHeight,
    speedNorm,
  );

  // One-sided ground-effect hover cushion below ceiling; natural gravity above it
  const altitudeRamp = ship.position.y - rampGround;
  let ay = -HOVER_SHIP_CONFIG.gravity;

  if (altitudeRamp < cushionCeiling) {
    const compression = cushionCeiling - altitudeRamp;
    const normComp = compression / cushionCeiling;
    const springAccel =
      compression * HOVER_SHIP_CONFIG.hoverSpringK + normComp * normComp * 130;
    const dampingCoeff =
      ship.velocity.y < 0
        ? HOVER_SHIP_CONFIG.hoverDampingC
        : HOVER_SHIP_CONFIG.hoverDampingC * 0.42;
    ay += springAccel - ship.velocity.y * dampingCoeff;
  } else {
    ay -= ship.velocity.y * 0.14;
  }

  ship.velocity.y += ay * dt;
  ship.position.y += ship.velocity.y * dt;

  // Hard non-clipping safety clearance above actual terrain under craft
  const minFloor = groundUnder + HOVER_SHIP_CONFIG.minClearance;
  if (ship.position.y < minFloor) {
    ship.position.y = minFloor;
    if (ship.velocity.y < 0) {
      ship.velocity.y = 0;
    }
  }

  const trueAltitude = ship.position.y - groundUnder;
  ship.isAirborne = trueAltitude > cushionCeiling + AIRBORNE_MARGIN;

  // Pitch tracks terrain slope & vertical flight trajectory + accel/braking pitch
  const groundNose = terrain.getHeight(worldX + fwdX * 12, worldZ + fwdZ * 12);
  let targetPitch: number;
  if (ship.isAirborne) {
    targetPitch =
      clamp(Math.atan2(ship.velocity.y, Math.max(speed, 40)) * 0.72, -0.34, 0.38) +
      accelPitchBias;
  } else {
    targetPitch =
      clamp(
        Math.atan2(groundNose - groundUnder, 12) * 0.55 +
          clamp(ship.velocity.y * 0.015, -0.2, 0.24),
        -0.32,
        0.38,
      ) + accelPitchBias;
  }
  ship.pitch = lerp(ship.pitch, targetPitch, 1 - Math.exp(-9 * dt));

  // Second-order damped spring banking roll (leans into turns, counter-leans slightly out of snaps)
  const steerBank = -input.moveX * (isBrakeTurning ? 0.84 : 0.62);
  const slipBank = Math.abs(input.moveX) > 0.1 ? clamp(slipRad * 0.14, -0.16, 0.16) : 0;
  const strafeBank = -input.strafeX * 0.22;
  const targetRoll = clamp(steerBank + slipBank + strafeBank, -0.95, 0.95);

  const rollAccel = (targetRoll - ship.roll) * 82 - ship.rollVelocity * 9.6;
  ship.rollVelocity += rollAccel * dt;
  ship.roll = clamp(ship.roll + ship.rollVelocity * dt, -1.05, 1.05);
}
