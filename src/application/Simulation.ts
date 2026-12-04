import { createEnemySlot, type EnemyUnit } from '../domain/entities/EnemyUnit.ts';
import { GameState } from '../domain/entities/Faction.ts';
import {
  createHoverShip,
  resetHoverShip,
  type HoverShip,
  type MutableHoverShip,
} from '../domain/entities/HoverShip.ts';
import type { MachBreakTier } from '../domain/events/DomainEvents.ts';
import { createParticleSlot, type Particle } from '../domain/entities/Particle.ts';
import { createPlayer, resetPlayer, type Player } from '../domain/entities/Player.ts';
import {
  createProjectileSlot,
  ProjectileOwner,
  type Projectile,
} from '../domain/entities/Projectile.ts';
import {
  createHoverStepResult,
  stepHoverShip,
} from '../domain/physics/HoverPhysics.ts';
import type { IHudPresenter } from '../domain/ports/IHudPresenter.ts';
import {
  createInputSnapshot,
  type IInputPort,
  type InputSnapshot,
} from '../domain/ports/IInputPort.ts';
import type { BestRecords, IRecordStore } from '../domain/ports/IRecordStore.ts';
import { TerrainHeightField } from '../domain/world/TerrainHeightField.ts';
import { EventBus } from './events/EventBus.ts';
import { FixedPool } from './pools/FixedPool.ts';
import { GameStateMachine } from './state/GameState.ts';
import { CombatSystem } from './systems/CombatSystem.ts';
import { EnemySystem } from './systems/EnemySystem.ts';
import { HudSnapshotTracker } from './systems/HudSnapshotTracker.ts';
import { WaveSystem } from './systems/WaveSystem.ts';
import { FloatingOrigin } from './world/FloatingOrigin.ts';

export const FIXED_DT = 1 / 60;
const MAX_FRAME_DT = 0.05;
const MAX_SUBSTEPS = 4;

const NOOP_RECORD_STORE: IRecordStore = {
  loadBestRecords: (): BestRecords => ({ bestWave: 1, bestScore: 0 }),
  saveBestRecords: () => {},
};

/**
 * Fixed-timestep 60 Hz simulation core. Owns pools, world state, wave director,
 * floating origin, and discrete EventBus without any Three.js or DOM dependencies.
 */
export class Simulation {
  public readonly terrain = new TerrainHeightField();
  public readonly eventBus = new EventBus();
  public readonly stateMachine = new GameStateMachine(this.eventBus);
  public readonly floatingOrigin = new FloatingOrigin(this.eventBus);

  public readonly ship: HoverShip;
  public readonly player: Player;
  public readonly vehicles: readonly HoverShip[];

  private readonly shipState: MutableHoverShip;
  private readonly mutableVehicles: MutableHoverShip[];

  public readonly enemies = new FixedPool<EnemyUnit>(48, (i) => createEnemySlot(i));
  public readonly playerBolts = new FixedPool<Projectile>(64, () =>
    createProjectileSlot(ProjectileOwner.Player),
  );
  public readonly enemyBolts = new FixedPool<Projectile>(56, () =>
    createProjectileSlot(ProjectileOwner.Enemy),
  );
  public readonly particles = new FixedPool<Particle>(140, () => createParticleSlot());

  public readonly waveSystem: WaveSystem;
  private readonly enemySystem = new EnemySystem();
  private readonly combatSystem = new CombatSystem();
  private readonly hudTracker = new HudSnapshotTracker(this.eventBus);

  private readonly inputSnapshot: InputSnapshot = createInputSnapshot();
  private readonly menuAutopilotInput: InputSnapshot = createInputSnapshot();
  private readonly hoverStepResult = createHoverStepResult();

  private accumulator = 0;
  private menuCruiseTime = 0;

  constructor(recordStore: IRecordStore = NOOP_RECORD_STORE) {
    this.waveSystem = new WaveSystem(recordStore);
    const startGroundY = this.terrain.getHeight(0, 0);
    this.shipState = createHoverShip(startGroundY);
    this.ship = this.shipState;
    this.player = createPlayer(this.ship.id);
    this.mutableVehicles = [this.shipState];
    this.vehicles = this.mutableVehicles;
  }

  public startNewRun(): void {
    this.resetWorldEntities();
    if (this.stateMachine.getState() !== GameState.Playing) {
      this.stateMachine.transition(GameState.Playing);
    }
    this.waveSystem.startWaveOne(
      this.ship,
      this.enemies,
      this.terrain,
      this.floatingOrigin.originX,
      this.floatingOrigin.originZ,
      this.eventBus,
    );
    this.hudTracker.reset();
  }

  public togglePause(): void {
    const state = this.stateMachine.getState();
    if (state === GameState.Playing) {
      this.stateMachine.transition(GameState.Paused);
    } else if (state === GameState.Paused) {
      this.stateMachine.transition(GameState.Playing);
    }
  }

  public pauseIfPlaying(): void {
    if (this.stateMachine.getState() === GameState.Playing) {
      this.stateMachine.transition(GameState.Paused);
    }
  }

  public returnToMenu(): void {
    this.resetWorldEntities();
    this.stateMachine.transition(GameState.Menu);
    this.hudTracker.reset();
  }

  public step(
    rawDt: number,
    inputPort: IInputPort,
    hudPresenter: IHudPresenter,
  ): void {
    const dt = Math.min(Math.max(rawDt, 0), MAX_FRAME_DT);
    inputPort.sample(this.inputSnapshot);

    if (this.inputSnapshot.pausePressed) {
      this.togglePause();
    }

    const state = this.stateMachine.getState();

    if (state === GameState.Playing || state === GameState.Menu) {
      this.accumulator += dt;
      let substeps = 0;

      while (this.accumulator >= FIXED_DT && substeps < MAX_SUBSTEPS) {
        this.fixedUpdate(FIXED_DT, state);
        this.accumulator -= FIXED_DT;
        substeps++;
      }

      if (substeps === MAX_SUBSTEPS && this.accumulator > FIXED_DT) {
        this.accumulator = 0;
      }
    } else {
      this.accumulator = 0;
    }

    this.hudTracker.update(
      dt,
      this.player,
      this.ship,
      this.enemies,
      this.waveSystem,
      this.stateMachine,
      inputPort.getInputMode(),
      hudPresenter,
    );
  }

  private fixedUpdate(dt: number, state: GameState): void {
    if (state === GameState.Menu) {
      this.menuCruiseTime += dt;
      this.menuAutopilotInput.moveX = Math.sin(this.menuCruiseTime * 0.28) * 0.28;
      this.menuAutopilotInput.moveY = 0.78;
      this.menuAutopilotInput.strafeX = 0;
      this.menuAutopilotInput.brake = false;
      this.menuAutopilotInput.primaryAction = false;
      this.menuAutopilotInput.secondaryAction = false;

      stepHoverShip(
        this.shipState,
        this.menuAutopilotInput,
        this.terrain,
        this.floatingOrigin.originX,
        this.floatingOrigin.originZ,
        dt,
        this.hoverStepResult,
      );

      this.floatingOrigin.maybeShift(
        this.ship,
        this.enemies,
        this.playerBolts,
        this.enemyBolts,
        this.particles,
      );
      return;
    }

    const activeShip = this.getActiveVehicle();
    if (activeShip === null) return;

    stepHoverShip(
      activeShip,
      this.inputSnapshot,
      this.terrain,
      this.floatingOrigin.originX,
      this.floatingOrigin.originZ,
      dt,
      this.hoverStepResult,
    );

    this.player.distanceTraveled += this.hoverStepResult.distanceDelta;
    const currentMach = activeShip.machNumber;
    if (currentMach > this.player.peakMach) {
      this.player.peakMach = currentMach;
    }

    if (this.hoverStepResult.machJustBroken) {
      const startTier = this.hoverStepResult.machBreakFromTier + 1;
      const endTier = this.hoverStepResult.machBreakToTier;
      for (let t = startTier; t <= endTier; t++) {
        this.eventBus.emit({
          type: 'MachBarrierBroken',
          tier: t as MachBreakTier,
          speed: activeShip.speed,
          mach: currentMach,
        });
      }
    }

    if (this.hoverStepResult.burnoutTriggered) {
      this.eventBus.emit({
        type: 'DriftBurnout',
        speed: activeShip.speed,
        slipAngleRad: activeShip.slipAngleRad,
      });
    }

    this.enemySystem.update(
      dt,
      activeShip,
      this.enemies,
      this.enemyBolts,
      this.particles,
      this.combatSystem.particleSystem,
      this.terrain,
      this.floatingOrigin.originX,
      this.floatingOrigin.originZ,
      this.eventBus,
    );

    this.combatSystem.update(
      dt,
      this.player,
      activeShip,
      this.inputSnapshot,
      this.enemies,
      this.playerBolts,
      this.enemyBolts,
      this.particles,
      this.terrain,
      this.floatingOrigin.originX,
      this.floatingOrigin.originZ,
      this.eventBus,
    );

    if (activeShip.shield <= 0) {
      this.waveSystem.update(
        dt,
        activeShip,
        this.player,
        this.enemies,
        this.terrain,
        this.floatingOrigin.originX,
        this.floatingOrigin.originZ,
        this.eventBus,
      );
      this.stateMachine.transition(GameState.GameOver);
      return;
    }

    this.waveSystem.update(
      dt,
      activeShip,
      this.player,
      this.enemies,
      this.terrain,
      this.floatingOrigin.originX,
      this.floatingOrigin.originZ,
      this.eventBus,
    );

    this.floatingOrigin.maybeShift(
      activeShip,
      this.enemies,
      this.playerBolts,
      this.enemyBolts,
      this.particles,
    );
  }

  private getActiveVehicle(): MutableHoverShip | null {
    if (this.player.activeVehicleId === null) return null;
    for (let i = 0; i < this.mutableVehicles.length; i++) {
      if (this.mutableVehicles[i].id === this.player.activeVehicleId) {
        return this.mutableVehicles[i];
      }
    }
    return null;
  }

  private resetWorldEntities(): void {
    this.floatingOrigin.reset();
    const groundY = this.terrain.getHeight(0, 0);
    resetHoverShip(this.shipState, groundY);
    resetPlayer(this.player, this.ship.id);
    this.enemies.resetAll();
    this.playerBolts.resetAll();
    this.enemyBolts.resetAll();
    this.particles.resetAll();
    this.enemySystem.reset();
    this.combatSystem.reset();
    this.waveSystem.reset(this.shipState, this.player);
    this.accumulator = 0;
  }
}
