import { HOVER_SHIP_CONFIG, type MutableHoverShip } from '../entities/HoverShip.ts';
import type { MachTier } from '../events/DomainEvents.ts';
import { clamp } from '../math/Vec3.ts';
import type { InputSnapshot } from '../ports/IInputPort.ts';

const MAX_MACH_TIER = 6;
const CAP_RAMP_START = 1975;
const CAP_RAMP_END = 2065;

export function stepTimersAndShield(ship: MutableHoverShip, dt: number): void {
  ship.fireCooldown = Math.max(0, ship.fireCooldown - dt);
  ship.invulnTimer = Math.max(0, ship.invulnTimer - dt);
  ship.spireGrazeCooldown = Math.max(0, ship.spireGrazeCooldown - dt);
  ship.burnoutCooldown = Math.max(0, ship.burnoutCooldown - dt);

  if (ship.shieldRegenTimer > 0) {
    ship.shieldRegenTimer = Math.max(0, ship.shieldRegenTimer - dt);
  } else if (ship.shield > 0 && ship.shield < ship.maxShield) {
    ship.shield = Math.min(
      ship.maxShield,
      ship.shield + HOVER_SHIP_CONFIG.shieldRegenRate * dt,
    );
  }
}

export function stepBoostState(
  ship: MutableHoverShip,
  input: InputSnapshot,
  brakeInput: boolean,
  dt: number,
): void {
  const wantsBoost = input.secondaryAction && !brakeInput && !ship.boostOverheated;
  if (wantsBoost) {
    ship.isBoosting = true;
    ship.boostHeat = clamp(ship.boostHeat + HOVER_SHIP_CONFIG.boostHeatRate * dt, 0, 1);
    if (ship.boostHeat >= 1) {
      ship.boostOverheated = true;
      ship.isBoosting = false;
    }
  } else {
    ship.isBoosting = false;
    const coolBonus = ship.isBurnout
      ? HOVER_SHIP_CONFIG.burnoutCoolBonus
      : brakeInput
        ? HOVER_SHIP_CONFIG.burnoutCoolBonus * 0.45
        : 0;
    const coolRate = HOVER_SHIP_CONFIG.boostCoolRate + coolBonus;
    ship.boostHeat = clamp(ship.boostHeat - coolRate * dt, 0, 1);
    if (ship.boostOverheated && ship.boostHeat <= HOVER_SHIP_CONFIG.boostRecoverThreshold) {
      ship.boostOverheated = false;
    }
  }
}

/**
 * Multi-stage boost acceleration curve climbing smoothly from 0 to Mach 6 (~2,060 m/s)
 * over ~5.5-6.5 seconds so each Mach barrier feels earned and distinct.
 */
export function computeBoostForwardAccel(forwardSpeed: number): number {
  const m = Math.max(0, forwardSpeed) / HOVER_SHIP_CONFIG.mach1Speed;
  let thrust: number;
  if (m < 1) {
    thrust = 345 + m * 20;
  } else if (m < 2) {
    thrust = 365 - (m - 1) * 15;
  } else if (m < 3) {
    thrust = 350 + (m - 2) * 35;
  } else if (m < 4) {
    thrust = 385 - (m - 3) * 15;
  } else if (m < 5) {
    thrust = 370 - (m - 4) * 40;
  } else {
    thrust = 330 - (m - 5) * 75;
  }

  const capT = clamp((forwardSpeed - CAP_RAMP_START) / (CAP_RAMP_END - CAP_RAMP_START), 0, 1);
  return thrust * (1 - capT * capT);
}

/**
 * Computes decelerated speed under braking or supersonic BURNOUT brake-turn.
 * Uses exact exponential aerodynamic airbrake above cruiseSpeed + constant brake decel below.
 */
export function computeBrakedSpeed(
  currentSpeed: number,
  isBrakeTurning: boolean,
  dt: number,
): number {
  const cruise = HOVER_SHIP_CONFIG.cruiseSpeed;
  let speed = currentSpeed;
  if (speed > cruise) {
    const airbrakeRate = isBrakeTurning ? 0.75 : 1.05;
    speed = cruise + (speed - cruise) * Math.exp(-airbrakeRate * dt);
  }
  const linearDecel = isBrakeTurning ? 105 : 150;
  return Math.max(0, speed - linearDecel * dt);
}

/**
 * Updates ship.machNumber, ship.machTier (0..6 with downward hysteresis), and ship.machBroken.
 * Returns the previous Mach tier so callers can emit ordered MachBarrierBroken events without allocations.
 */
export function updateMachTelemetry(ship: MutableHoverShip, speed: number): MachTier {
  const prevTier = ship.machTier;
  const mach1 = HOVER_SHIP_CONFIG.mach1Speed;
  const hysteresis = HOVER_SHIP_CONFIG.machHysteresis;

  ship.machNumber = speed / mach1;

  let tier: number = prevTier;
  while (tier < MAX_MACH_TIER && speed >= (tier + 1) * mach1) {
    tier++;
  }
  while (tier > 0 && speed < tier * mach1 - hysteresis) {
    tier--;
  }

  ship.machTier = tier as MachTier;
  ship.machBroken = tier >= 1;
  return prevTier;
}
