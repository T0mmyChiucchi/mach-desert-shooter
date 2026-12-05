import { WALKER_CONFIG, type EnemyUnit } from '../../domain/entities/EnemyUnit.ts';
import { EnemyBehavior, Faction } from '../../domain/entities/Faction.ts';
import type { HoverShip } from '../../domain/entities/HoverShip.ts';
import { copyVec3, wrapAngle } from '../../domain/math/Vec3.ts';
import { createPropPlacement } from '../../domain/world/ChunkPropTypes.ts';
import { findCollidingRockProp } from '../../domain/world/RockCollision.ts';
import type { TerrainHeightField } from '../../domain/world/TerrainHeightField.ts';
import type { FixedPool } from '../pools/FixedPool.ts';

export interface WaveComposition {
  walkers: number;
  fighters: number;
  crawlers: number;
  clusters: number;
}

const SCRATCH_PROP = createPropPlacement();

export function getWaveComposition(wave: number): WaveComposition {
  if (wave <= 1) return { walkers: 1, fighters: 4, crawlers: 2, clusters: 1 };
  if (wave === 2) return { walkers: 2, fighters: 6, crawlers: 3, clusters: 2 };
  if (wave === 3) return { walkers: 2, fighters: 8, crawlers: 5, clusters: 2 };
  return {
    walkers: Math.min(4, 1 + Math.floor((wave + 1) / 2)),
    fighters: Math.min(18, 4 + wave * 2),
    crawlers: Math.min(10, 2 + wave),
    clusters: 2,
  };
}

export function spawnWaveClusters(
  wave: number,
  comp: WaveComposition,
  ship: HoverShip,
  enemies: FixedPool<EnemyUnit>,
  terrain: TerrainHeightField,
  originX: number,
  originZ: number,
  nextRandom: () => number,
): number {
  const dist1 = wave === 1 ? 1320 + nextRandom() * 380 : 1450 + nextRandom() * 900;
  const spread1 = wave === 1 ? 0.65 : 2.3;
  const bearing1 = ship.yaw + (nextRandom() - 0.5) * spread1;
  const c1 = resolveOpenClusterCenter(
    ship.position.x - Math.sin(bearing1) * dist1,
    ship.position.z - Math.cos(bearing1) * dist1,
    terrain,
    originX,
    originZ,
    nextRandom,
  );

  let c2x = c1.x;
  let c2z = c1.z;
  if (comp.clusters > 1) {
    const side = nextRandom() >= 0.5 ? 1 : -1;
    const bearing2 = bearing1 + side * (0.32 + nextRandom() * 0.25);
    const dist2 = 1500 + nextRandom() * 880;
    const c2 = resolveOpenClusterCenter(
      ship.position.x - Math.sin(bearing2) * dist2,
      ship.position.z - Math.cos(bearing2) * dist2,
      terrain,
      originX,
      originZ,
      nextRandom,
    );
    c2x = c2.x;
    c2z = c2.z;
  }

  for (let i = 0; i < comp.walkers; i++) {
    const useSecond = comp.clusters > 1 && i % 2 === 1;
    const ax = useSecond ? c2x : c1.x;
    const az = useSecond ? c2z : c1.z;
    const angle = nextRandom() * Math.PI * 2;
    const offset = i < 2 ? 0 : 75;
    spawnWaveUnit(
      EnemyBehavior.GiantWalker,
      wave,
      ax + Math.cos(angle) * offset,
      az + Math.sin(angle) * offset,
      ax,
      az,
      ship,
      enemies,
      terrain,
      originX,
      originZ,
      nextRandom,
    );
  }

  for (let i = 0; i < comp.crawlers; i++) {
    const useSecond = comp.clusters > 1 && i % 2 === 1;
    const ax = useSecond ? c2x : c1.x;
    const az = useSecond ? c2z : c1.z;
    const angle = (i / Math.max(1, comp.crawlers)) * Math.PI * 2 + nextRandom() * 0.5;
    const dist = 55 + nextRandom() * 85;
    spawnWaveUnit(
      EnemyBehavior.GroundCrawler,
      wave,
      ax + Math.cos(angle) * dist,
      az + Math.sin(angle) * dist,
      ax,
      az,
      ship,
      enemies,
      terrain,
      originX,
      originZ,
      nextRandom,
    );
  }

  for (let i = 0; i < comp.fighters; i++) {
    const useSecond = comp.clusters > 1 && i % 2 === 1;
    const ax = useSecond ? c2x : c1.x;
    const az = useSecond ? c2z : c1.z;
    const angle = (i / Math.max(1, comp.fighters)) * Math.PI * 2 + nextRandom() * 0.6;
    const dist = 65 + nextRandom() * 115;
    spawnWaveUnit(
      EnemyBehavior.AirInterceptor,
      wave,
      ax + Math.cos(angle) * dist,
      az + Math.sin(angle) * dist,
      ax,
      az,
      ship,
      enemies,
      terrain,
      originX,
      originZ,
      nextRandom,
    );
  }

  return Math.round(dist1);
}

function resolveOpenClusterCenter(
  localX: number,
  localZ: number,
  terrain: TerrainHeightField,
  originX: number,
  originZ: number,
  nextRandom: () => number,
): { x: number; z: number } {
  let x = localX;
  let z = localZ;
  for (let attempt = 0; attempt < 5; attempt++) {
    const wx = x + originX;
    const wz = z + originZ;
    const gy = terrain.getHeight(wx, wz);
    if (!findCollidingRockProp(wx, gy + 5, wz, 28, terrain, SCRATCH_PROP)) {
      return { x, z };
    }
    const pushAngle = attempt * 1.4 + nextRandom();
    x += Math.cos(pushAngle) * 55;
    z += Math.sin(pushAngle) * 55;
  }
  return { x, z };
}

function spawnWaveUnit(
  behavior: EnemyBehavior,
  wave: number,
  localX: number,
  localZ: number,
  anchorX: number,
  anchorZ: number,
  ship: HoverShip,
  enemies: FixedPool<EnemyUnit>,
  terrain: TerrainHeightField,
  originX: number,
  originZ: number,
  nextRandom: () => number,
): void {
  const slot = enemies.acquire();
  if (slot === null) return;

  const groundY = terrain.getHeight(localX + originX, localZ + originZ);
  slot.generation += 1;
  slot.faction = Faction.Raider;
  slot.behavior = behavior;
  slot.waveId = wave;
  slot.isWaveTarget = true;
  slot.patrolAnchorX = anchorX;
  slot.patrolAnchorZ = anchorZ;
  slot.age = 0;
  slot.phaseSeed = nextRandom() * Math.PI * 2;
  slot.pitch = 0;
  slot.roll = 0;
  slot.stompWindup = 0;
  slot.stompMaxWindup = WALKER_CONFIG.stompWindupDuration;
  slot.coreHitFlash = 0;

  if (behavior === EnemyBehavior.GiantWalker) {
    slot.patrolRadius = 90;
    slot.walkPhase = slot.phaseSeed;
    slot.yaw = Math.atan2(-(ship.position.x - localX), -(ship.position.z - localZ));
    slot.hoverAltitude = WALKER_CONFIG.chassisAltitude;
    slot.baseSpeed = 19 + Math.min(8, wave * 1.2);
    slot.maxHealth = 450 + (wave - 1) * 75;
    slot.hitRadius = WALKER_CONFIG.chassisHitRadius;
    slot.scoreValue = 1200;
    slot.fireCooldown = 1.5 + nextRandom();
    slot.stompCooldown = 5.5 + nextRandom() * 3.0;
  } else if (behavior === EnemyBehavior.GroundCrawler) {
    slot.patrolRadius = 115;
    slot.yaw = wrapAngle(ship.yaw + (nextRandom() - 0.5) * Math.PI);
    slot.hoverAltitude = 2.4;
    slot.baseSpeed = 58 + nextRandom() * 20;
    slot.maxHealth = 50 + Math.min(50, (wave - 1) * 15);
    slot.hitRadius = 4.5;
    slot.scoreValue = 120;
    slot.fireCooldown = 1.0 + nextRandom() * 1.4;
  } else {
    slot.patrolRadius = 135;
    slot.yaw = wrapAngle(ship.yaw + nextRandom() * Math.PI * 2);
    slot.hoverAltitude = 16 + nextRandom() * 16;
    slot.baseSpeed = 90 + nextRandom() * 26;
    slot.maxHealth = 25 + Math.min(25, Math.floor((wave - 1) / 2) * 15);
    slot.hitRadius = 4.6;
    slot.scoreValue = 160;
    slot.fireCooldown = 0.8 + nextRandom() * 1.4;
  }

  slot.health = slot.maxHealth;
  slot.position.x = localX;
  slot.position.y = groundY + slot.hoverAltitude;
  slot.position.z = localZ;
  slot.velocity.x = -Math.sin(slot.yaw) * slot.baseSpeed;
  slot.velocity.y = 0;
  slot.velocity.z = -Math.cos(slot.yaw) * slot.baseSpeed;
  copyVec3(slot.prevPosition, slot.position);
}
