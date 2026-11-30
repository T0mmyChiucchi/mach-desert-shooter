import { createVec3, type MutableVec3 } from '../math/Vec3.ts';
import { EnemyBehavior, Faction } from './Faction.ts';

export interface EnemyUnit {
  readonly id: number;
  active: boolean;
  faction: Faction;
  behavior: EnemyBehavior;
  readonly position: MutableVec3;
  readonly prevPosition: MutableVec3;
  readonly velocity: MutableVec3;
  yaw: number;
  pitch: number;
  roll: number;
  health: number;
  maxHealth: number;
  hitRadius: number;
  fireCooldown: number;
  age: number;
  phaseSeed: number;
  baseSpeed: number;
  hoverAltitude: number;
  scoreValue: number;
}

export function createEnemySlot(id: number): EnemyUnit {
  return {
    id,
    active: false,
    faction: Faction.Raider,
    behavior: EnemyBehavior.AirInterceptor,
    position: createVec3(),
    prevPosition: createVec3(),
    velocity: createVec3(),
    yaw: 0,
    pitch: 0,
    roll: 0,
    health: 1,
    maxHealth: 1,
    hitRadius: 4,
    fireCooldown: 1,
    age: 0,
    phaseSeed: 0,
    baseSpeed: 90,
    hoverAltitude: 18,
    scoreValue: 100,
  };
}
