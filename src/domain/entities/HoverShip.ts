import { createVec3, setVec3, type MutableVec3 } from '../math/Vec3.ts';
import { Faction } from './Faction.ts';

export const HOVER_SHIP_CONFIG = {
  cruiseSpeed: 120,
  minTrimSpeed: 75,
  maxTrimSpeed: 175,
  machBoostMaxSpeed: 415,
  mach1Speed: 343,
  machResetSpeed: 324,
  baseHoverHeight: 4.2,
  boostHoverHeight: 5.2,
  minClearance: 1.4,
  hoverSpringK: 48,
  hoverDampingC: 11.5,
  boostHeatRate: 0.25,
  boostCoolRate: 0.32,
  boostRecoverThreshold: 0.32,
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
  shield: number;
  maxShield: number;
  shieldRegenTimer: number;
  boostHeat: number;
  boostOverheated: boolean;
  isBoosting: boolean;
  machBroken: boolean;
  fireCooldown: number;
  invulnTimer: number;
  spireGrazeCooldown: number;
}

export function createHoverShip(groundY: number): HoverShip {
  const startY = groundY + HOVER_SHIP_CONFIG.baseHoverHeight;
  return {
    id: 'hover-ship-starter',
    faction: Faction.Neutral,
    position: createVec3(0, startY, 0),
    prevPosition: createVec3(0, startY, 0),
    velocity: createVec3(0, 0, -HOVER_SHIP_CONFIG.cruiseSpeed),
    yaw: 0,
    pitch: 0,
    roll: 0,
    forwardSpeed: HOVER_SHIP_CONFIG.cruiseSpeed,
    shield: HOVER_SHIP_CONFIG.maxShield,
    maxShield: HOVER_SHIP_CONFIG.maxShield,
    shieldRegenTimer: 0,
    boostHeat: 0,
    boostOverheated: false,
    isBoosting: false,
    machBroken: false,
    fireCooldown: 0,
    invulnTimer: 0,
    spireGrazeCooldown: 0,
  };
}

export function resetHoverShip(ship: HoverShip, groundY: number): void {
  const startY = groundY + HOVER_SHIP_CONFIG.baseHoverHeight;
  setVec3(ship.position, 0, startY, 0);
  setVec3(ship.prevPosition, 0, startY, 0);
  setVec3(ship.velocity, 0, 0, -HOVER_SHIP_CONFIG.cruiseSpeed);
  ship.yaw = 0;
  ship.pitch = 0;
  ship.roll = 0;
  ship.forwardSpeed = HOVER_SHIP_CONFIG.cruiseSpeed;
  ship.shield = ship.maxShield;
  ship.shieldRegenTimer = 0;
  ship.boostHeat = 0;
  ship.boostOverheated = false;
  ship.isBoosting = false;
  ship.machBroken = false;
  ship.fireCooldown = 0;
  ship.invulnTimer = 0;
  ship.spireGrazeCooldown = 0;
}
