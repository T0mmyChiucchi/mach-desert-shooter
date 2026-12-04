import { HOVER_SHIP_CONFIG, type MutableHoverShip } from '../entities/HoverShip.ts';
import { clamp, lerp, smoothstep } from '../math/Vec3.ts';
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
    return 0.048 + smoothstep(343, 2058, speed) * 0.018;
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
 * Scales terrain lookahead, vertical impulse damping, and high-Mach ground-effect
 * stabilization smoothly from combat hover up to Mach 6 (2,060 m/s).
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

  let travelDirX = fwdX;
  let travelDirZ = fwdZ;
  if (speed > 2) {
    travelDirX = ship.velocity.x / speed;
    travelDirZ = ship.velocity.z / speed;
  }

  const highMach = smoothstep(
    HOVER_SHIP_CONFIG.mach1Speed,
    HOVER_SHIP_CONFIG.mach1Speed * 5,
    speed,
  );

  // Speed-scaled forward terrain lookahead prevents dune crest tunneling/orbiting at Mach 3-6
  let leadGround: number;
  if (highMach <= 0.001) {
    const lookAhead = clamp(speed * 0.055, 4, 18);
    leadGround = terrain.getHeight(
      worldX + travelDirX * lookAhead,
      worldZ + travelDirZ * lookAhead,
    );
  } else {
    const nearAhead = clamp(speed * 0.02, 4, 42);
    const midAhead = clamp(speed * 0.055, 8, 115);
    const farAhead = clamp(speed * 0.1, 14, 210);
    const gNear = terrain.getHeight(
      worldX + travelDirX * nearAhead,
      worldZ + travelDirZ * nearAhead,
    );
    const gMid = terrain.getHeight(
      worldX + travelDirX * midAhead,
      worldZ + travelDirZ * midAhead,
    );
    const gFar = terrain.getHeight(
      worldX + travelDirX * farAhead,
      worldZ + travelDirZ * farAhead,
    );
    leadGround = Math.max(gNear, gMid, gFar * 0.8 + gMid * 0.2);
  }

  const rampWeight = lerp(0.35, 0.85, highMach);
  const rampGround =
    leadGround > groundUnder ? lerp(groundUnder, leadGround, rampWeight) : groundUnder;

  const combatSpeedNorm = clamp(speed / HOVER_SHIP_CONFIG.combatRefSpeed, 0, 1);
  const cushionCeiling =
    lerp(HOVER_SHIP_CONFIG.baseHoverHeight, HOVER_SHIP_CONFIG.boostHoverHeight, combatSpeedNorm) +
    highMach * 1.35;

  // One-sided ground-effect hover cushion below ceiling; aerodynamic downforce above it
  const altitudeRamp = ship.position.y - rampGround;
  const gravity = HOVER_SHIP_CONFIG.gravity + highMach * 64;
  let ay = -gravity;

  if (altitudeRamp < cushionCeiling) {
    const compression = cushionCeiling - altitudeRamp;
    const normComp = compression / cushionCeiling;
    const springK = HOVER_SHIP_CONFIG.hoverSpringK + highMach * 58;
    const springAccel =
      compression * springK + normComp * normComp * (130 + highMach * 160);
    const downDamp = HOVER_SHIP_CONFIG.hoverDampingC + highMach * 10;
    const upDamp = HOVER_SHIP_CONFIG.hoverDampingC * lerp(0.42, 1.45, highMach);
    const dampingCoeff = ship.velocity.y < 0 ? downDamp : upDamp;
    ay += springAccel - ship.velocity.y * dampingCoeff;
  } else {
    ay -= ship.velocity.y * lerp(0.14, 2.2, highMach);
  }

  ship.velocity.y += ay * dt;
  const maxUpVy = lerp(95, 52, highMach);
  if (ship.velocity.y > maxUpVy) {
    ship.velocity.y = maxUpVy;
  }
  ship.position.y += ship.velocity.y * dt;

  // Swept midpoint terrain floor check prevents tunneling sharp crests at ~34.3 m/tick
  let effectiveFloorGround = groundUnder;
  if (highMach > 0.001) {
    const midTickGround = terrain.getHeight(
      worldX - travelDirX * speed * dt * 0.5,
      worldZ - travelDirZ * speed * dt * 0.5,
    );
    effectiveFloorGround = Math.max(groundUnder, midTickGround - 0.6);
  }

  const minFloor = effectiveFloorGround + HOVER_SHIP_CONFIG.minClearance;
  if (ship.position.y < minFloor) {
    ship.position.y = minFloor;
    if (ship.velocity.y < 0) {
      ship.velocity.y = 0;
    }
  }

  const trueAltitude = ship.position.y - groundUnder;
  ship.isAirborne = trueAltitude > cushionCeiling + AIRBORNE_MARGIN;

  // Pitch tracks macro terrain slope & vertical flight trajectory + accel/braking pitch
  const pitchLook = clamp(speed * 0.04, 12, 75);
  const groundNose = terrain.getHeight(worldX + fwdX * pitchLook, worldZ + fwdZ * pitchLook);
  let targetPitch: number;
  if (ship.isAirborne) {
    targetPitch =
      clamp(Math.atan2(ship.velocity.y, Math.max(speed, 40)) * 0.72, -0.34, 0.38) +
      accelPitchBias;
  } else {
    targetPitch =
      clamp(
        Math.atan2(groundNose - groundUnder, pitchLook) * 0.55 +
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
