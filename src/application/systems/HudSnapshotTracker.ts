import type { HoverShip } from '../../domain/entities/HoverShip.ts';
import type { MachTier } from '../../domain/events/DomainEvents.ts';
import type { Player } from '../../domain/entities/Player.ts';
import { clamp } from '../../domain/math/Vec3.ts';
import {
  createHudSnapshot,
  type HudSnapshot,
  type IHudPresenter,
} from '../../domain/ports/IHudPresenter.ts';
import type { InputMode } from '../../domain/ports/IInputPort.ts';
import type { EventBus } from '../events/EventBus.ts';
import type { GameStateMachine } from '../state/GameState.ts';

const HUD_UPDATE_INTERVAL = 1 / 15; // ~15 Hz HUD updates

/**
 * Throttles HTML HUD presentation to ~15 Hz using a single pre-allocated snapshot object.
 */
export class HudSnapshotTracker {
  private readonly snapshot: HudSnapshot = createHudSnapshot();
  private accumulator = 0;
  private machFlash = 0;
  private machBreakTier: MachTier = 0;
  private machBreakSeq = 0;
  private burnoutFlash = 0;
  private damageFlash = 0;
  private dirtyImmediate = true;

  constructor(eventBus: EventBus) {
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
    this.accumulator = 0;
    this.dirtyImmediate = true;
  }

  public update(
    dt: number,
    player: Player,
    ship: HoverShip,
    stateMachine: GameStateMachine,
    inputMode: InputMode,
    presenter: IHudPresenter,
  ): void {
    this.machFlash = Math.max(0, this.machFlash - dt * 0.92);
    this.burnoutFlash = Math.max(0, this.burnoutFlash - dt * 0.92);
    this.damageFlash = Math.max(0, this.damageFlash - dt * 2.2);

    this.accumulator += dt;
    if (!this.dirtyImmediate && this.accumulator < HUD_UPDATE_INTERVAL) {
      return;
    }

    this.accumulator = 0;
    this.dirtyImmediate = false;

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
    s.shield = ship.shield;
    s.maxShield = ship.maxShield;
    s.score = player.score;
    s.kills = player.kills;
    s.peakMach = player.peakMach;
    s.distanceKm = player.distanceTraveled / 1000;
    s.gameState = stateMachine.getState();
    s.inputMode = inputMode;
    s.machFlash = this.machFlash;
    s.burnoutFlash = this.burnoutFlash;
    s.damageFlash = this.damageFlash;

    presenter.render(s);
  }
}
