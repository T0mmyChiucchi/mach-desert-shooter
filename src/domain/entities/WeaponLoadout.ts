import { createVec3, type MutableVec3 } from '../math/Vec3.ts';

export const WeaponMode = {
  KineticCannon: 'KineticCannon',
  HomingMissile: 'HomingMissile',
} as const;
export type WeaponMode = (typeof WeaponMode)[keyof typeof WeaponMode];

export const WEAPON_LOADOUT_CONFIG = {
  maxMissileCharges: 4,
  missileRechargeSeconds: 3.0,
  missileFireInterval: 0.28,
  missileLockRange: 900,
  missileLockConeCos: 0.88,
  missileLockStickyConeCos: 0.85,
  missileBaseDamage: 90,
  missileHitRadius: 3.2,
  missileTtl: 3.4,
  missileLaunchBoost: 240,
  missileMinCruiseSpeed: 540,
} as const;

export interface HomingMissile {
  active: boolean;
  readonly position: MutableVec3;
  readonly prevPosition: MutableVec3;
  readonly velocity: MutableVec3;
  yaw: number;
  pitch: number;
  radius: number;
  damage: number;
  ttl: number;
  age: number;
  targetSpeed: number;
  targetEnemyId: number | null;
  targetGeneration: number;
  targetAimOffsetY: number;
}

export function createHomingMissileSlot(): HomingMissile {
  return {
    active: false,
    position: createVec3(),
    prevPosition: createVec3(),
    velocity: createVec3(),
    yaw: 0,
    pitch: 0,
    radius: WEAPON_LOADOUT_CONFIG.missileHitRadius,
    damage: WEAPON_LOADOUT_CONFIG.missileBaseDamage,
    ttl: 0,
    age: 0,
    targetSpeed: WEAPON_LOADOUT_CONFIG.missileMinCruiseSpeed,
    targetEnemyId: null,
    targetGeneration: 0,
    targetAimOffsetY: 0,
  };
}
