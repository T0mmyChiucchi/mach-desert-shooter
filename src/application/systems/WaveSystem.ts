import type { EnemyUnit } from '../../domain/entities/EnemyUnit.ts';
import { EnemyBehavior } from '../../domain/entities/Faction.ts';
import type { HoverShip } from '../../domain/entities/HoverShip.ts';
import type { Player } from '../../domain/entities/Player.ts';
import type { IRecordStore } from '../../domain/ports/IRecordStore.ts';
import type { TerrainHeightField } from '../../domain/world/TerrainHeightField.ts';
import type { EventBus } from '../events/EventBus.ts';
import type { FixedPool } from '../pools/FixedPool.ts';
import { getWaveComposition, spawnWaveClusters } from './WaveSpawner.ts';

export interface WaveCounts {
  fighters: number;
  crawlers: number;
  walkers: number;
}

const WAVE_RESPAWN_DELAY = 2.5;
const WAVE_CLEAR_SHIELD_BONUS = 25;

/**
 * Coordinates kilometer-scale Wave Encounters (1.2–2.4 km open-desert clusters),
 * progressive Raider + Giant Walker escalation, intercept callouts, and record persistence.
 */
export class WaveSystem {
  public waveNumber = 1;
  public bestWave = 1;
  public bestScore = 0;

  private readonly recordStore: IRecordStore;
  private waitingForNextWave = false;
  private respawnTimer = 0;
  private interceptAwarded = false;
  private rngState = 672819453;

  constructor(recordStore: IRecordStore) {
    this.recordStore = recordStore;
    const saved = this.recordStore.loadBestRecords();
    this.bestWave = Math.max(1, saved.bestWave);
    this.bestScore = Math.max(0, saved.bestScore);
  }

  public reset(_ship: HoverShip, player: Player): void {
    this.waveNumber = 1;
    this.waitingForNextWave = false;
    this.respawnTimer = 0;
    this.interceptAwarded = false;
    this.rngState = 672819453;
    this.syncBestRecords(player);
  }

  public startWaveOne(
    ship: HoverShip,
    enemies: FixedPool<EnemyUnit>,
    terrain: TerrainHeightField,
    originX: number,
    originZ: number,
    eventBus: EventBus,
  ): void {
    this.waveNumber = 1;
    this.waitingForNextWave = false;
    this.respawnTimer = 0;
    this.spawnWave(this.waveNumber, ship, enemies, terrain, originX, originZ, eventBus);
  }

  public update(
    dt: number,
    ship: HoverShip,
    player: Player,
    enemies: FixedPool<EnemyUnit>,
    terrain: TerrainHeightField,
    originX: number,
    originZ: number,
    eventBus: EventBus,
  ): void {
    this.syncBestRecords(player);

    let activeCount = 0;
    let closestDistSq = Number.POSITIVE_INFINITY;
    for (let i = 0; i < enemies.items.length; i++) {
      const e = enemies.items[i];
      if (!e.active) continue;
      activeCount++;
      const dx = e.position.x - ship.position.x;
      const dz = e.position.z - ship.position.z;
      const dSq = dx * dx + dz * dz;
      if (dSq < closestDistSq) closestDistSq = dSq;
    }

    if (
      !this.interceptAwarded &&
      activeCount > 0 &&
      ship.machNumber >= 1.0 &&
      closestDistSq <= 360 * 360
    ) {
      this.interceptAwarded = true;
      eventBus.emit({ type: 'CombatCallout', kind: 'HIGH-SPEED INTERCEPT' });
    }

    if (!this.waitingForNextWave && activeCount === 0) {
      this.waitingForNextWave = true;
      this.respawnTimer = WAVE_RESPAWN_DELAY;
      ship.shield = Math.min(ship.maxShield, ship.shield + WAVE_CLEAR_SHIELD_BONUS);
      ship.shieldRegenTimer = 0;
      if (this.waveNumber > this.bestWave) {
        this.bestWave = this.waveNumber;
      }
      this.recordStore.saveBestRecords({
        bestWave: this.bestWave,
        bestScore: this.bestScore,
      });

      eventBus.emit({
        type: 'WaveCleared',
        waveNumber: this.waveNumber,
        shieldBonus: WAVE_CLEAR_SHIELD_BONUS,
      });
      eventBus.emit({
        type: 'CombatCallout',
        kind: 'WAVE CLEARED',
        waveNumber: this.waveNumber,
      });
      return;
    }

    if (this.waitingForNextWave) {
      this.respawnTimer -= dt;
      if (this.respawnTimer <= 0) {
        this.waitingForNextWave = false;
        this.waveNumber += 1;
        if (this.waveNumber > this.bestWave) {
          this.bestWave = this.waveNumber;
          this.recordStore.saveBestRecords({
            bestWave: this.bestWave,
            bestScore: this.bestScore,
          });
        }
        this.spawnWave(this.waveNumber, ship, enemies, terrain, originX, originZ, eventBus);
      }
    }
  }

  public countRemaining(enemies: FixedPool<EnemyUnit>, out: WaveCounts): void {
    out.fighters = 0;
    out.crawlers = 0;
    out.walkers = 0;
    for (let i = 0; i < enemies.items.length; i++) {
      const e = enemies.items[i];
      if (!e.active) continue;
      if (e.behavior === EnemyBehavior.AirInterceptor) out.fighters++;
      else if (e.behavior === EnemyBehavior.GroundCrawler) out.crawlers++;
      else if (e.behavior === EnemyBehavior.GiantWalker) out.walkers++;
    }
  }

  private syncBestRecords(player: Player): void {
    if (player.score > this.bestScore) {
      this.bestScore = player.score;
      this.recordStore.saveBestRecords({
        bestWave: this.bestWave,
        bestScore: this.bestScore,
      });
    }
  }

  private spawnWave(
    wave: number,
    ship: HoverShip,
    enemies: FixedPool<EnemyUnit>,
    terrain: TerrainHeightField,
    originX: number,
    originZ: number,
    eventBus: EventBus,
  ): void {
    this.interceptAwarded = false;
    const comp = getWaveComposition(wave);
    const distanceMeters = spawnWaveClusters(
      wave,
      comp,
      ship,
      enemies,
      terrain,
      originX,
      originZ,
      this.nextRandomBound,
    );

    eventBus.emit({
      type: 'WaveSpawned',
      waveNumber: wave,
      fighters: comp.fighters,
      crawlers: comp.crawlers,
      walkers: comp.walkers,
      distanceMeters,
    });
  }

  private readonly nextRandomBound = (): number => {
    let x = this.rngState;
    x ^= x << 13;
    x ^= x >>> 17;
    x ^= x << 5;
    this.rngState = x >>> 0;
    return this.rngState / 4294967296;
  };
}
