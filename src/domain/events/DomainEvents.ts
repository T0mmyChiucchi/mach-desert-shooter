import type { EnemyBehavior, Faction, GameState } from '../entities/Faction.ts';

export type MachTier = 0 | 1 | 2 | 3 | 4 | 5 | 6;
export type MachBreakTier = 1 | 2 | 3 | 4 | 5 | 6;

export type CombatCalloutKind =
  | 'FIGHTER DOWN'
  | 'CRAWLER DOWN'
  | 'WALKER DOWN'
  | 'HARD KILL'
  | 'HIGH-SPEED INTERCEPT'
  | 'WAVE CLEARED';

export type DomainEvent =
  | {
      readonly type: 'MachBarrierBroken';
      readonly tier: MachBreakTier;
      readonly speed: number;
      readonly mach: number;
    }
  | {
      readonly type: 'DriftBurnout';
      readonly speed: number;
      readonly slipAngleRad: number;
    }
  | {
      readonly type: 'FloatingOriginShifted';
      readonly dx: number;
      readonly dz: number;
      readonly originX: number;
      readonly originZ: number;
    }
  | {
      readonly type: 'EnemyDamaged';
      readonly behavior: EnemyBehavior;
      readonly faction: Faction;
      readonly damage: number;
      readonly healthRemaining: number;
      readonly maxHealth: number;
      readonly isCritical: boolean;
      readonly x: number;
      readonly y: number;
      readonly z: number;
    }
  | {
      readonly type: 'EnemyDestroyed';
      readonly behavior: EnemyBehavior;
      readonly faction: Faction;
      readonly scoreAwarded: number;
      readonly wasCritical: boolean;
      readonly killerMach: number;
      readonly closeRange: boolean;
      readonly x: number;
      readonly y: number;
      readonly z: number;
    }
  | {
      readonly type: 'WalkerStompTriggered';
      readonly x: number;
      readonly y: number;
      readonly z: number;
      readonly radius: number;
      readonly distanceToPlayer: number;
    }
  | {
      readonly type: 'WaveSpawned';
      readonly waveNumber: number;
      readonly fighters: number;
      readonly crawlers: number;
      readonly walkers: number;
      readonly distanceMeters: number;
    }
  | {
      readonly type: 'WaveCleared';
      readonly waveNumber: number;
      readonly shieldBonus: number;
    }
  | {
      readonly type: 'CombatCallout';
      readonly kind: CombatCalloutKind;
      readonly waveNumber?: number;
    }
  | {
      readonly type: 'PlayerDamaged';
      readonly amount: number;
      readonly shieldRemaining: number;
    }
  | {
      readonly type: 'WeaponFired';
      readonly isPlayer: boolean;
    }
  | {
      readonly type: 'GameStateChanged';
      readonly previous: GameState;
      readonly next: GameState;
    };

export type DomainEventType = DomainEvent['type'];
export type DomainEventOf<T extends DomainEventType> = Extract<DomainEvent, { type: T }>;
export type DomainEventListener<T extends DomainEventType> = (event: DomainEventOf<T>) => void;
