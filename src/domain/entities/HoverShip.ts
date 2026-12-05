import type { MachTier } from '../events/DomainEvents.ts';
import { createVec3, setVec3, type MutableVec3 } from '../math/Vec3.ts';
import { Faction } from './Faction.ts';
import { WEAPON_LOADOUT_CONFIG, WeaponMode } from './WeaponLoadout.ts';

export const HOVER_SHIP_CONFIG = {
  cruiseSpeed: 185,
  reverseMaxSpeed: 38,
  strafeMaxSpeed: 52,
  combatRefSpeed: 415,
  machBoostMaxSpeed: 2060,
  mach1Speed: 343,
  machHysteresis: 40,
  machResetSpeed: 303,
  burnoutMinSpeed: 90,
  burnoutMinSlipRad: (28 * Math.PI) / 180,
  burnoutCooldown: 1.6,
  driftMinSlipRad: (16 * Math.PI) / 180,
  baseHoverHeight: 4.35,
  boostHoverHeight: 5.15,
  minClearance: 1.15,
  hoverSpringK: 52,
  hoverDampingC: 12.2,
  gravity: 38,
  boostHeatRate: 0.082,
  boostCoolRate: 0.42,
  burnoutCoolBonus: 0.55,
  boostRecoverThreshold: 0.28,
  maxShield: 100,
  shieldRegenDelay: 4.5,
  shieldRegenRate: 5,
  fireInterval: 0.11,
  hullRadius: 2.3,
} as const;

export interface HoverShip {
  readonly id: string;
  readonly faction: Faction;
  readonly position: MutableVec3;
  readonly prevPosition: MutableVec3;
  readonly velocity: MutableVec3;
  yaw: number;
  pitch: number;
  roll: number;
  forwardSpeed: number;
  readonly headingYaw: number;
  readonly speed: number;
  readonly machNumber: number;
  readonly machTier: MachTier;
  readonly slipAngleRad: number;
  readonly lateralSpeed: number;
  readonly isDrifting: boolean;
  readonly isBurnout: boolean;
  readonly isBraking: boolean;
  readonly isAirborne: boolean;
  readonly bankRoll: number;
  readonly pitchAngle: number;
  shield: number;
  maxShield: number;
  shieldRegenTimer: number;
  boostHeat: number;
  boostOverheated: boolean;
  isBoosting: boolean;
  machBroken: boolean;
  fireCooldown: number;
  activeWeapon: WeaponMode;
  missileCharges: number;
  readonly maxMissileCharges: number;
  missileRechargeProgress: number;
  missileCooldown: number;
  missileCardFlash: number;
  lockedEnemyId: number | null;
  isMissileLocked: boolean;
  invulnTimer: number;
  spireGrazeCooldown: number;
}

export interface MutableHoverShip extends HoverShip {
  headingYaw: number;
  speed: number;
  machNumber: number;
  machTier: MachTier;
  slipAngleRad: number;
  lateralSpeed: number;
  isDrifting: boolean;
  isBurnout: boolean;
  isBraking: boolean;
  isAirborne: boolean;
  bankRoll: number;
  pitchAngle: number;
  rollVelocity: number;
  biteTimer: number;
  burnoutCooldown: number;
  wasBrakeTurning: boolean;
}

const INITIAL_HOVER_OFFSET = 3.58;

export function createHoverShip(groundY: number): MutableHoverShip {
  const startY = groundY + INITIAL_HOVER_OFFSET;
  return {
    id: 'hover-ship-starter',
    faction: Faction.Neutral,
    position: createVec3(0, startY, 0),
    prevPosition: createVec3(0, startY, 0),
    velocity: createVec3(0, 0, 0),
    yaw: 0,
    pitch: 0,
    roll: 0,
    forwardSpeed: 0,
    headingYaw: 0,
    speed: 0,
    machNumber: 0,
    machTier: 0,
    slipAngleRad: 0,
    lateralSpeed: 0,
    isDrifting: false,
    isBurnout: false,
    isBraking: false,
    isAirborne: false,
    bankRoll: 0,
    pitchAngle: 0,
    rollVelocity: 0,
    biteTimer: 0,
    burnoutCooldown: 0,
    wasBrakeTurning: false,
    shield: HOVER_SHIP_CONFIG.maxShield,
    maxShield: HOVER_SHIP_CONFIG.maxShield,
    shieldRegenTimer: 0,
    boostHeat: 0,
    boostOverheated: false,
    isBoosting: false,
    machBroken: false,
    fireCooldown: 0,
    activeWeapon: WeaponMode.KineticCannon,
    missileCharges: WEAPON_LOADOUT_CONFIG.maxMissileCharges,
    maxMissileCharges: WEAPON_LOADOUT_CONFIG.maxMissileCharges,
    missileRechargeProgress: 0,
    missileCooldown: 0,
    missileCardFlash: 0,
    lockedEnemyId: null,
    isMissileLocked: false,
    invulnTimer: 0,
    spireGrazeCooldown: 0,
  };
}

export function resetHoverShip(ship: MutableHoverShip, groundY: number): void {
  const startY = groundY + INITIAL_HOVER_OFFSET;
  setVec3(ship.position, 0, startY, 0);
  setVec3(ship.prevPosition, 0, startY, 0);
  setVec3(ship.velocity, 0, 0, 0);
  ship.yaw = 0;
  ship.pitch = 0;
  ship.roll = 0;
  ship.forwardSpeed = 0;
  ship.headingYaw = 0;
  ship.speed = 0;
  ship.machNumber = 0;
  ship.machTier = 0;
  ship.slipAngleRad = 0;
  ship.lateralSpeed = 0;
  ship.isDrifting = false;
  ship.isBurnout = false;
  ship.isBraking = false;
  ship.isAirborne = false;
  ship.bankRoll = 0;
  ship.pitchAngle = 0;
  ship.rollVelocity = 0;
  ship.biteTimer = 0;
  ship.burnoutCooldown = 0;
  ship.wasBrakeTurning = false;
  ship.shield = ship.maxShield;
  ship.shieldRegenTimer = 0;
  ship.boostHeat = 0;
  ship.boostOverheated = false;
  ship.isBoosting = false;
  ship.machBroken = false;
  ship.fireCooldown = 0;
  ship.activeWeapon = WeaponMode.KineticCannon;
  ship.missileCharges = WEAPON_LOADOUT_CONFIG.maxMissileCharges;
  ship.missileRechargeProgress = 0;
  ship.missileCooldown = 0;
  ship.missileCardFlash = 0;
  ship.lockedEnemyId = null;
  ship.isMissileLocked = false;
  ship.invulnTimer = 0;
  ship.spireGrazeCooldown = 0;
}
