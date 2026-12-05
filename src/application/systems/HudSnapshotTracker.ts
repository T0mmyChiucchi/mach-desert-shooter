import type { EnemyUnit } from '../../domain/entities/EnemyUnit.ts';
import type { HoverShip } from '../../domain/entities/HoverShip.ts';
import type { Player } from '../../domain/entities/Player.ts';
import type { CombatCalloutKind, MachTier } from '../../domain/events/DomainEvents.ts';
import { clamp } from '../../domain/math/Vec3.ts';
import {
  createHudSnapshot,
  type HudSnapshot,
  type IHudPresenter,
} from '../../domain/ports/IHudPresenter.ts';
import type { InputMode } from '../../domain/ports/IInputPort.ts';
import type { EventBus } from '../events/EventBus.ts';
import type { FixedPool } from '../pools/FixedPool.ts';
import type { GameStateMachine } from '../state/GameState.ts';
import { findActiveWalkerThreat, type WalkerThreatTelemetry } from './WalkerAi.ts';
import type { WaveCounts, WaveSystem } from './WaveSystem.ts';

const HUD_UPDATE_INTERVAL = 1 / 15; // ~15 Hz HUD updates
const CALLOUT_QUEUE_CAP = 4;

interface QueuedCallout {
  active: boolean;
  kind: CombatCalloutKind;
  text: string;
  priority: number;
  duration: number;
}

const PRIORITY_BY_KIND: Record<CombatCalloutKind, number> = {
  'WALKER DOWN': 1,
  'WAVE CLEARED': 1,
  'DIRECT HIT': 2,
  'HIGH-SPEED INTERCEPT': 2,
  'HARD KILL': 2,
  'MISSILE LOCK': 3,
  'FIGHTER DOWN': 3,
  'CRAWLER DOWN': 3,
};

const DURATION_BY_KIND: Record<CombatCalloutKind, number> = {
  'WALKER DOWN': 1.45,
  'WAVE CLEARED': 1.55,
  'DIRECT HIT': 1.05,
  'HIGH-SPEED INTERCEPT': 1.15,
  'HARD KILL': 1.05,
  'MISSILE LOCK': 0.85,
  'FIGHTER DOWN': 0.9,
  'CRAWLER DOWN': 0.9,
};

/**
 * Throttles HTML HUD presentation to ~15 Hz using a single pre-allocated snapshot object,
 * wave counter summary, live Walker threat telemetry, and a non-overlapping callout queue.
 */
export class HudSnapshotTracker {
  private readonly snapshot: HudSnapshot = createHudSnapshot();
  private readonly waveCounts: WaveCounts = { fighters: 0, crawlers: 0, walkers: 0 };
  private readonly threat: WalkerThreatTelemetry = {
    active: false,
    countdownSec: 0,
    distanceMeters: 0,
  };
  private readonly calloutQueue: QueuedCallout[] = [];

  private accumulator = 0;
  private machFlash = 0;
  private machBreakTier: MachTier = 0;
  private machBreakSeq = 0;
  private burnoutFlash = 0;
  private damageFlash = 0;

  private activeCalloutKind: CombatCalloutKind | null = null;
  private activeCalloutText = '';
  private activeCalloutPriority = 99;
  private activeCalloutTimer = 0;
  private calloutSeq = 0;
  private interceptCalloutCooldown = 0;
  private lastMissileCharges = -1;
  private dirtyImmediate = true;

  constructor(eventBus: EventBus) {
    for (let i = 0; i < CALLOUT_QUEUE_CAP; i++) {
      this.calloutQueue.push({
        active: false,
        kind: 'FIGHTER DOWN',
        text: '',
        priority: 3,
        duration: 1,
      });
    }

    eventBus.on('MachBarrierBroken', (ev) => {
      this.machFlash = 1;
      this.machBreakTier = ev.tier;
      this.machBreakSeq += 1;
      this.dirtyImmediate = true;
    });
    eventBus.on('DriftBurnout', () => {
      this.burnoutFlash = 1;
      this.dirtyImmediate = true;
    });
    eventBus.on('PlayerDamaged', () => {
      this.damageFlash = 1;
      this.dirtyImmediate = true;
    });
    eventBus.on('CombatCallout', (ev) => {
      if (ev.kind === 'HIGH-SPEED INTERCEPT') {
        if (this.interceptCalloutCooldown > 0) return;
        this.interceptCalloutCooldown = 5.5;
      }
      const text =
        ev.kind === 'WAVE CLEARED' && ev.waveNumber !== undefined
          ? `WAVE ${ev.waveNumber} CLEARED`
          : ev.kind;
      this.enqueueCallout(ev.kind, text);
      this.dirtyImmediate = true;
    });
    eventBus.on('WaveSpawned', () => {
      this.dirtyImmediate = true;
    });
    eventBus.on('EnemyDestroyed', () => {
      this.dirtyImmediate = true;
    });
    eventBus.on('WeaponSwitched', () => {
      this.dirtyImmediate = true;
    });
    eventBus.on('MissileFired', () => {
      this.dirtyImmediate = true;
    });
    eventBus.on('GameStateChanged', () => {
      this.dirtyImmediate = true;
    });
  }

  public reset(): void {
    this.machFlash = 0;
    this.machBreakTier = 0;
    this.machBreakSeq = 0;
    this.burnoutFlash = 0;
    this.damageFlash = 0;
    this.activeCalloutKind = null;
    this.activeCalloutText = '';
    this.activeCalloutPriority = 99;
    this.activeCalloutTimer = 0;
    this.calloutSeq = 0;
    this.interceptCalloutCooldown = 0;
    this.lastMissileCharges = -1;
    for (let i = 0; i < this.calloutQueue.length; i++) {
      this.calloutQueue[i].active = false;
    }
    this.accumulator = 0;
    this.dirtyImmediate = true;
  }

  public update(
    dt: number,
    player: Player,
    ship: HoverShip,
    enemies: FixedPool<EnemyUnit>,
    waveSystem: WaveSystem,
    stateMachine: GameStateMachine,
    inputMode: InputMode,
    presenter: IHudPresenter,
  ): void {
    this.machFlash = Math.max(0, this.machFlash - dt * 0.92);
    this.burnoutFlash = Math.max(0, this.burnoutFlash - dt * 0.92);
    this.damageFlash = Math.max(0, this.damageFlash - dt * 2.2);
    this.interceptCalloutCooldown = Math.max(0, this.interceptCalloutCooldown - dt);

    this.stepCalloutQueue(dt);

    if (ship.missileCharges !== this.lastMissileCharges) {
      this.lastMissileCharges = ship.missileCharges;
      this.dirtyImmediate = true;
    }

    this.accumulator += dt;
    if (!this.dirtyImmediate && this.accumulator < HUD_UPDATE_INTERVAL) {
      return;
    }

    this.accumulator = 0;
    this.dirtyImmediate = false;

    waveSystem.countRemaining(enemies, this.waveCounts);
    findActiveWalkerThreat(enemies, ship, this.threat);

    const s = this.snapshot;
    s.speedMps = ship.speed;
    s.machNumber = ship.machNumber;
    s.machTier = ship.machTier;
    s.machBreakTier = this.machBreakTier;
    s.machBreakSeq = this.machBreakSeq;
    const rawWarp = clamp((ship.machNumber - 2.8) / (5.6 - 2.8), 0, 1);
    s.speedWarp = ship.isBurnout || ship.isBraking ? rawWarp * 0.25 : rawWarp;
    s.boostHeat = ship.boostHeat;
    s.boostOverheated = ship.boostOverheated;
    s.isBoosting = ship.isBoosting;
    s.isDrifting = ship.isDrifting;
    s.isBurnout = ship.isBurnout;
    s.isAirborne = ship.isAirborne;
    s.weaponReady = ship.fireCooldown <= 0.01;
    s.weaponCooldownRatio = clamp(ship.fireCooldown / 0.11, 0, 1);
    s.activeWeapon = ship.activeWeapon;
    s.missileCharges = ship.missileCharges;
    s.maxMissileCharges = ship.maxMissileCharges;
    s.missileRechargeProgress = ship.missileRechargeProgress;
    s.missileCardFlash = ship.missileCardFlash;
    s.lockedEnemyId = ship.lockedEnemyId;
    s.isMissileLocked = ship.isMissileLocked;
    s.shield = ship.shield;
    s.maxShield = ship.maxShield;
    s.score = player.score;
    s.bestScore = waveSystem.bestScore;
    s.kills = player.kills;
    s.peakMach = player.peakMach;
    s.distanceKm = player.distanceTraveled / 1000;
    s.waveNumber = waveSystem.waveNumber;
    s.bestWave = waveSystem.bestWave;
    s.fightersRemaining = this.waveCounts.fighters;
    s.crawlersRemaining = this.waveCounts.crawlers;
    s.walkersRemaining = this.waveCounts.walkers;
    s.activeWarningType = this.threat.active ? 'STOMP' : null;
    s.warningCountdownSec = this.threat.countdownSec;
    s.warningDistanceMeters = this.threat.distanceMeters;
    s.calloutSeq = this.calloutSeq;
    s.calloutText = this.activeCalloutTimer > 0 ? this.activeCalloutText : '';
    s.calloutKind = this.activeCalloutTimer > 0 ? this.activeCalloutKind : null;
    s.gameState = stateMachine.getState();
    s.inputMode = inputMode;
    s.machFlash = this.machFlash;
    s.burnoutFlash = this.burnoutFlash;
    s.damageFlash = this.damageFlash;

    presenter.render(s);
  }

  private enqueueCallout(kind: CombatCalloutKind, text: string): void {
    const priority = PRIORITY_BY_KIND[kind];
    const duration = DURATION_BY_KIND[kind];

    if (this.activeCalloutTimer <= 0 || priority < this.activeCalloutPriority) {
      this.activeCalloutKind = kind;
      this.activeCalloutText = text;
      this.activeCalloutPriority = priority;
      this.activeCalloutTimer = duration;
      this.calloutSeq += 1;
      return;
    }

    // Avoid duplicate queued callouts of the exact same text
    if (this.activeCalloutText === text && this.activeCalloutTimer > 0.35) {
      return;
    }
    for (let i = 0; i < this.calloutQueue.length; i++) {
      const q = this.calloutQueue[i];
      if (q.active && q.text === text) return;
    }

    let target: QueuedCallout | null = null;
    for (let i = 0; i < this.calloutQueue.length; i++) {
      if (!this.calloutQueue[i].active) {
        target = this.calloutQueue[i];
        break;
      }
    }
    if (target === null && priority <= 2) {
      // Replace lowest-priority queued item
      let worst = this.calloutQueue[0];
      for (let i = 1; i < this.calloutQueue.length; i++) {
        if (this.calloutQueue[i].priority >= worst.priority) {
          worst = this.calloutQueue[i];
        }
      }
      target = worst;
    }

    if (target !== null) {
      target.active = true;
      target.kind = kind;
      target.text = text;
      target.priority = priority;
      target.duration = duration;
    }
  }

  private stepCalloutQueue(dt: number): void {
    if (this.activeCalloutTimer > 0) {
      this.activeCalloutTimer = Math.max(0, this.activeCalloutTimer - dt);
      if (this.activeCalloutTimer > 0) return;
      this.activeCalloutKind = null;
      this.activeCalloutText = '';
      this.activeCalloutPriority = 99;
      this.dirtyImmediate = true;
    }

    let bestIdx = -1;
    let bestPrio = 99;
    for (let i = 0; i < this.calloutQueue.length; i++) {
      const q = this.calloutQueue[i];
      if (q.active && q.priority < bestPrio) {
        bestPrio = q.priority;
        bestIdx = i;
      }
    }

    if (bestIdx >= 0) {
      const next = this.calloutQueue[bestIdx];
      next.active = false;
      this.activeCalloutKind = next.kind;
      this.activeCalloutText = next.text;
      this.activeCalloutPriority = next.priority;
      this.activeCalloutTimer = next.duration;
      this.calloutSeq += 1;
      this.dirtyImmediate = true;
    }
  }
}
