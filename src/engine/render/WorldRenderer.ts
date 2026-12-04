import type { Simulation } from '../../application/Simulation.ts';
import { GameState } from '../../domain/entities/Faction.ts';
import { ChaseCameraRig } from './ChaseCameraRig.ts';
import { CombatVfxRenderer } from './CombatVfxRenderer.ts';
import { DesertSceneSetup } from './DesertSceneSetup.ts';
import { PoiLandmarkManager } from './PoiLandmarkManager.ts';
import { PropInstanceManager } from './PropInstanceManager.ts';
import { ShipRenderer } from './ShipRenderer.ts';
import { ShockwaveRingManager } from './ShockwaveRingManager.ts';
import { SmokePlumeRenderer } from './SmokePlumeRenderer.ts';
import { SpeedEffectsRenderer } from './SpeedEffectsRenderer.ts';
import { TerrainChunkManager } from './TerrainChunkManager.ts';

/**
 * Coordinates Three.js rendering by reading continuous 60-120 Hz simulation state directly
 * and subscribing to discrete FloatingOriginShifted / MachBarrierBroken / DriftBurnout events.
 */
export class WorldRenderer {
  private readonly sceneSetup: DesertSceneSetup;
  private readonly terrainChunks: TerrainChunkManager;
  private readonly propManager: PropInstanceManager;
  private readonly poiLandmarks: PoiLandmarkManager;
  private readonly shipRenderer: ShipRenderer;
  private readonly shockwaveRings: ShockwaveRingManager;
  private readonly speedEffects: SpeedEffectsRenderer;
  private readonly combatRenderer: CombatVfxRenderer;
  private readonly smokePlumes: SmokePlumeRenderer;
  private readonly cameraRig = new ChaseCameraRig();
  private readonly unsubscribes: Array<() => void> = [];

  private elapsed = 0;

  constructor(container: HTMLElement, sim: Simulation) {
    this.sceneSetup = new DesertSceneSetup(container);
    this.terrainChunks = new TerrainChunkManager(this.sceneSetup.scene);
    this.propManager = new PropInstanceManager(this.sceneSetup.scene);
    this.poiLandmarks = new PoiLandmarkManager(
      this.sceneSetup.scene,
      sim.terrain.getPoiRegistry(),
    );
    this.shipRenderer = new ShipRenderer(this.sceneSetup.scene);
    this.shockwaveRings = new ShockwaveRingManager(this.sceneSetup.scene);
    this.speedEffects = new SpeedEffectsRenderer(this.sceneSetup.scene);
    this.combatRenderer = new CombatVfxRenderer(
      this.sceneSetup.scene,
      sim.playerBolts.items.length,
      sim.enemyBolts.items.length,
      sim.enemies.items.length,
      sim.particles.items.length,
    );
    this.smokePlumes = new SmokePlumeRenderer(this.sceneSetup.scene);

    this.unsubscribes.push(
      sim.eventBus.on('FloatingOriginShifted', (ev) => {
        this.cameraRig.shiftOrigin(this.sceneSetup.camera, ev.dx, ev.dz);
        this.terrainChunks.updateOrigin(ev.originX, ev.originZ);
        this.poiLandmarks.updateOrigin(ev.originX, ev.originZ);
        this.propManager.markDirty();
        this.smokePlumes.shiftOrigin(ev.dx, ev.dz);
      }),
    );

    this.unsubscribes.push(
      sim.eventBus.on('EnemyDestroyed', (ev) => {
        this.smokePlumes.triggerWreckPlume(ev.x, ev.y, ev.z, ev.behavior);
      }),
    );

    this.unsubscribes.push(
      sim.eventBus.on('EnemyDamaged', (ev) => {
        this.smokePlumes.triggerDamageSmoke(
          ev.x,
          ev.y,
          ev.z,
          ev.healthRemaining,
          ev.maxHealth,
        );
      }),
    );

    this.unsubscribes.push(
      sim.eventBus.on('MachBarrierBroken', (ev) => {
        this.cameraRig.triggerMachKick(ev.tier);
        this.shipRenderer.triggerMachPulse(ev.tier);
        this.shockwaveRings.trigger(ev.tier);
      }),
    );

    this.unsubscribes.push(
      sim.eventBus.on('DriftBurnout', () => {
        this.cameraRig.triggerBurnoutShake();
        this.shipRenderer.triggerBurnoutFlare();
      }),
    );

    this.unsubscribes.push(
      sim.eventBus.on('PlayerDamaged', () => {
        this.cameraRig.triggerDamageShake();
      }),
    );

    this.unsubscribes.push(
      sim.eventBus.on('GameStateChanged', (ev) => {
        if (ev.next === GameState.Playing && ev.previous !== GameState.Paused) {
          this.cameraRig.reset();
          this.speedEffects.reset();
          this.smokePlumes.reset();
          this.terrainChunks.invalidate();
          this.poiLandmarks.updateOrigin(
            sim.floatingOrigin.originX,
            sim.floatingOrigin.originZ,
          );
          this.propManager.markDirty();
        } else if (ev.next === GameState.Menu) {
          this.cameraRig.reset();
          this.speedEffects.reset();
          this.smokePlumes.reset();
          this.terrainChunks.invalidate();
          this.propManager.markDirty();
        }
      }),
    );
  }

  public sync(sim: Simulation, rawDt: number): void {
    const dt = Math.min(Math.max(rawDt, 0), 0.05);
    this.elapsed += dt;

    const ship = sim.ship;
    const originX = sim.floatingOrigin.originX;
    const originZ = sim.floatingOrigin.originZ;

    // Terrain chunk recycling + instanced prop matrix updates
    this.terrainChunks.sync(
      ship.position.x,
      ship.position.z,
      originX,
      originZ,
      sim.terrain,
      (slotIdx, chunkIx, chunkIz) => {
        this.propManager.rebuildChunkSlot(slotIdx, chunkIx, chunkIz, sim.terrain);
      },
    );
    this.propManager.flushIfDirty(originX, originZ);

    // Player hover-ship & combat pools
    this.shipRenderer.sync(ship, sim.terrain, originX, originZ, dt, this.elapsed);
    this.combatRenderer.sync(
      sim.playerBolts.items,
      sim.enemyBolts.items,
      sim.enemies.items,
      sim.particles.items,
    );
    this.smokePlumes.update(dt, sim.terrain, originX, originZ);

    // Drift-aware dynamic chase camera, speed streaks, shockwaves & horizon roll
    this.cameraRig.update(
      this.sceneSetup.camera,
      ship,
      sim.stateMachine.getState(),
      sim.terrain,
      originX,
      originZ,
      dt,
      this.elapsed,
    );
    this.shockwaveRings.update(ship.position, this.sceneSetup.camera, dt);
    if (sim.stateMachine.getState() === GameState.Playing) {
      this.speedEffects.sync(ship, this.sceneSetup.camera, sim.terrain, originX, originZ, dt);
    }
    this.sceneSetup.syncSkyAnchor();
    this.sceneSetup.render();
  }

  public dispose(): void {
    for (let i = 0; i < this.unsubscribes.length; i++) {
      this.unsubscribes[i]();
    }
    this.unsubscribes.length = 0;

    this.terrainChunks.dispose();
    this.propManager.dispose();
    this.poiLandmarks.dispose();
    this.shipRenderer.dispose();
    this.shockwaveRings.dispose();
    this.speedEffects.dispose();
    this.combatRenderer.dispose();
    this.smokePlumes.dispose();
    this.sceneSetup.dispose();
  }
}
