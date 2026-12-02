import * as THREE from 'three';
import type { Simulation } from '../../application/Simulation.ts';
import { GameState } from '../../domain/entities/Faction.ts';
import { HOVER_SHIP_CONFIG } from '../../domain/entities/HoverShip.ts';
import { clamp, lerp } from '../../domain/math/Vec3.ts';
import { CombatVfxRenderer } from './CombatVfxRenderer.ts';
import { DesertSceneSetup } from './DesertSceneSetup.ts';
import { PoiLandmarkManager } from './PoiLandmarkManager.ts';
import { PropInstanceManager } from './PropInstanceManager.ts';
import { ShipRenderer } from './ShipRenderer.ts';
import { TerrainChunkManager } from './TerrainChunkManager.ts';

const SCRATCH_CAM_TARGET = new THREE.Vector3();
const SCRATCH_LOOK_TARGET = new THREE.Vector3();
const SCRATCH_CURRENT_LOOK = new THREE.Vector3();

/**
 * Coordinates Three.js rendering by reading continuous 60-120 Hz simulation state directly
 * and subscribing to discrete FloatingOriginShifted / MachBarrierBroken / GameStateChanged events.
 */
export class WorldRenderer {
  private readonly sceneSetup: DesertSceneSetup;
  private readonly terrainChunks: TerrainChunkManager;
  private readonly propManager: PropInstanceManager;
  private readonly poiLandmarks: PoiLandmarkManager;
  private readonly shipRenderer: ShipRenderer;
  private readonly combatRenderer: CombatVfxRenderer;
  private readonly unsubscribes: Array<() => void> = [];

  private cameraInitialized = false;
  private currentFov = 65;
  private shakeIntensity = 0;
  private fovKick = 0;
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
    this.combatRenderer = new CombatVfxRenderer(
      this.sceneSetup.scene,
      sim.playerBolts.items.length,
      sim.enemyBolts.items.length,
      sim.enemies.items.length,
      sim.particles.items.length,
    );

    this.unsubscribes.push(
      sim.eventBus.on('FloatingOriginShifted', (ev) => {
        this.sceneSetup.camera.position.x -= ev.dx;
        this.sceneSetup.camera.position.z -= ev.dz;
        SCRATCH_CURRENT_LOOK.x -= ev.dx;
        SCRATCH_CURRENT_LOOK.z -= ev.dz;

        this.terrainChunks.updateOrigin(ev.originX, ev.originZ);
        this.poiLandmarks.updateOrigin(ev.originX, ev.originZ);
        this.propManager.markDirty();
      }),
    );

    this.unsubscribes.push(
      sim.eventBus.on('MachBarrierBroken', () => {
        this.shakeIntensity = Math.max(this.shakeIntensity, 0.72);
        this.fovKick = 3.8;
        this.shipRenderer.triggerMachPulse();
      }),
    );

    this.unsubscribes.push(
      sim.eventBus.on('PlayerDamaged', () => {
        this.shakeIntensity = Math.max(this.shakeIntensity, 0.52);
      }),
    );

    this.unsubscribes.push(
      sim.eventBus.on('GameStateChanged', (ev) => {
        if (ev.next === GameState.Playing && ev.previous !== GameState.Paused) {
          this.cameraInitialized = false;
          this.terrainChunks.invalidate();
          this.poiLandmarks.updateOrigin(
            sim.floatingOrigin.originX,
            sim.floatingOrigin.originZ,
          );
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

    // Camera tracking & speed-driven FOV
    this.updateCamera(sim, dt);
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
    this.combatRenderer.dispose();
    this.sceneSetup.dispose();
  }

  private updateCamera(sim: Simulation, dt: number): void {
    const ship = sim.ship;
    const state = sim.stateMachine.getState();
    const camera = this.sceneSetup.camera;

    const fwdX = -Math.sin(ship.yaw);
    const fwdZ = -Math.cos(ship.yaw);
    const rightX = Math.cos(ship.yaw);
    const rightZ = -Math.sin(ship.yaw);

    if (state === GameState.Menu) {
      const orbitOffset = Math.sin(this.elapsed * 0.25) * 4.5;
      SCRATCH_CAM_TARGET.set(
        ship.position.x - fwdX * 15.5 + rightX * orbitOffset,
        ship.position.y + 5.6,
        ship.position.z - fwdZ * 15.5 + rightZ * orbitOffset,
      );
      SCRATCH_LOOK_TARGET.set(
        ship.position.x + fwdX * 18,
        ship.position.y + 1.2,
        ship.position.z + fwdZ * 18,
      );
    } else {
      const speedNorm = clamp(
        (ship.forwardSpeed - HOVER_SHIP_CONFIG.cruiseSpeed) /
          (HOVER_SHIP_CONFIG.machBoostMaxSpeed - HOVER_SHIP_CONFIG.cruiseSpeed),
        0,
        1,
      );
      const followBack = lerp(13.2, 11.4, speedNorm);
      const followUp = lerp(4.4, 3.8, speedNorm);

      SCRATCH_CAM_TARGET.set(
        ship.position.x - fwdX * followBack,
        ship.position.y + followUp,
        ship.position.z - fwdZ * followBack,
      );
      SCRATCH_LOOK_TARGET.set(
        ship.position.x + fwdX * 26,
        ship.position.y + 1.35 + ship.pitch * 8,
        ship.position.z + fwdZ * 26,
      );
    }

    if (!this.cameraInitialized) {
      this.cameraInitialized = true;
      camera.position.copy(SCRATCH_CAM_TARGET);
      SCRATCH_CURRENT_LOOK.copy(SCRATCH_LOOK_TARGET);
    } else {
      const posBlend = 1 - Math.exp(-16 * dt);
      const lookBlend = 1 - Math.exp(-20 * dt);
      camera.position.lerp(SCRATCH_CAM_TARGET, posBlend);
      SCRATCH_CURRENT_LOOK.lerp(SCRATCH_LOOK_TARGET, lookBlend);
    }

    // Subtle supersonic Mach barrier / hit shake
    if (this.shakeIntensity > 0.001) {
      const shakeMag = this.shakeIntensity * 0.48;
      camera.position.x += Math.sin(this.elapsed * 73) * shakeMag;
      camera.position.y += Math.cos(this.elapsed * 89) * shakeMag * 0.75;
      this.shakeIntensity = Math.max(0, this.shakeIntensity - dt * 1.9);
    }

    // Velocity-driven FOV (65 deg at cruise -> 98 deg at Mach boost)
    const machNorm = clamp(
      (ship.forwardSpeed - HOVER_SHIP_CONFIG.cruiseSpeed) /
        (HOVER_SHIP_CONFIG.machBoostMaxSpeed - HOVER_SHIP_CONFIG.cruiseSpeed),
      0,
      1,
    );
    this.fovKick = Math.max(0, this.fovKick - dt * 5.2);
    const targetFov =
      state === GameState.Menu ? 68 : lerp(65, 98, machNorm) + this.fovKick;

    this.currentFov = lerp(this.currentFov, targetFov, 1 - Math.exp(-7 * dt));
    if (Math.abs(this.currentFov - camera.fov) > 0.03) {
      camera.fov = this.currentFov;
      camera.updateProjectionMatrix();
    }

    camera.lookAt(SCRATCH_CURRENT_LOOK);
  }
}
