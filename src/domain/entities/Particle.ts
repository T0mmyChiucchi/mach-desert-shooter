import { createVec3, type MutableVec3 } from '../math/Vec3.ts';

export interface Particle {
  active: boolean;
  readonly position: MutableVec3;
  readonly velocity: MutableVec3;
  rotX: number;
  rotY: number;
  rotSpeedX: number;
  rotSpeedY: number;
  scale: number;
  age: number;
  maxAge: number;
  colorHex: number;
}

export function createParticleSlot(): Particle {
  return {
    active: false,
    position: createVec3(),
    velocity: createVec3(),
    rotX: 0,
    rotY: 0,
    rotSpeedX: 0,
    rotSpeedY: 0,
    scale: 1,
    age: 0,
    maxAge: 0.6,
    colorHex: 0xff8a3d,
  };
}
