import { createVec3, type MutableVec3 } from '../math/Vec3.ts';

export const ProjectileOwner = {
  Player: 'Player',
  Enemy: 'Enemy',
} as const;
export type ProjectileOwner = (typeof ProjectileOwner)[keyof typeof ProjectileOwner];

export interface Projectile {
  active: boolean;
  owner: ProjectileOwner;
  readonly position: MutableVec3;
  readonly prevPosition: MutableVec3;
  readonly velocity: MutableVec3;
  yaw: number;
  pitch: number;
  radius: number;
  damage: number;
  ttl: number;
}

export function createProjectileSlot(owner: ProjectileOwner): Projectile {
  return {
    active: false,
    owner,
    position: createVec3(),
    prevPosition: createVec3(),
    velocity: createVec3(),
    yaw: 0,
    pitch: 0,
    radius: owner === ProjectileOwner.Player ? 2.2 : 1.8,
    damage: owner === ProjectileOwner.Player ? 25 : 14,
    ttl: 0,
  };
}
