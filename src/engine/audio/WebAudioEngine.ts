import type { Simulation } from '../../application/Simulation.ts';
import { EnemyBehavior, GameState } from '../../domain/entities/Faction.ts';
import { HOVER_SHIP_CONFIG } from '../../domain/entities/HoverShip.ts';
import { WeaponMode } from '../../domain/entities/WeaponLoadout.ts';
import { clamp, lerp, smoothstep } from '../../domain/math/Vec3.ts';
import {
  buildNoiseBuffer,
  playBurnoutWhoosh,
  playCriticalHit,
  playExplosion,
  playLaserZap,
  playShieldHit,
  playSonicBoom,
  playWalkerExplosion,
  playWalkerStomp,
  playWaveCleared,
} from './CombatAudioEffects.ts';
import {
  playMissileImpact,
  playMissileLaunch,
  playMissileLockTone,
  playWeaponSwitchClick,
} from './MissileAudioEffects.ts';

/**
 * Procedural Web Audio synthesizer unlocked on the first user pointer/key gesture.
 * Generates speed-reactive hover engine hum, high-Mach turbine harmonic whine,
 * supersonic wind rush bed, laser chirps, tier-escalating Mach 1-6 sonic booms,
 * explosions, and shield impacts with zero external audio assets.
 */
export class WebAudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private engineOsc: OscillatorNode | null = null;
  private engineFilter: BiquadFilterNode | null = null;
  private engineGain: GainNode | null = null;
  private whineOsc: OscillatorNode | null = null;
  private whineFilter: BiquadFilterNode | null = null;
  private whineGain: GainNode | null = null;
  private windFilter: BiquadFilterNode | null = null;
  private windGain: GainNode | null = null;
  private superWindFilter: BiquadFilterNode | null = null;
  private superWindGain: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private unlocked = false;
  private disposed = false;

  private readonly unsubscribes: Array<() => void> = [];
  private readonly onFirstGestureBound: () => void;

  constructor(sim: Simulation) {
    this.onFirstGestureBound = () => this.unlockAudio();

    window.addEventListener('pointerdown', this.onFirstGestureBound, { passive: true });
    window.addEventListener('keydown', this.onFirstGestureBound, { passive: true });

    this.bindSimulationEvents(sim);
  }

  private bindSimulationEvents(sim: Simulation): void {
    const bus = sim.eventBus;
    this.unsubscribes.push(
      bus.on('WeaponFired', (ev) => {
        if (ev.isPlayer && this.isReady()) playLaserZap(this.ctx!, this.masterGain!);
      }),
      bus.on('WeaponSwitched', (ev) => {
        if (this.isReady()) {
          playWeaponSwitchClick(
            this.ctx!,
            this.masterGain!,
            ev.activeWeapon === WeaponMode.HomingMissile,
          );
        }
      }),
      bus.on('MissileLocked', () => {
        if (this.isReady()) playMissileLockTone(this.ctx!, this.masterGain!);
      }),
      bus.on('MissileFired', () => {
        if (this.isReady()) playMissileLaunch(this.ctx!, this.masterGain!, this.noiseBuffer);
      }),
      bus.on('MissileDirectHit', (ev) => {
        if (this.isReady()) {
          playMissileImpact(this.ctx!, this.masterGain!, this.noiseBuffer, ev.isCritical);
        }
      }),
      bus.on('MachBarrierBroken', (ev) => {
        if (this.isReady()) playSonicBoom(this.ctx!, this.masterGain!, this.noiseBuffer, ev.tier);
      }),
      bus.on('DriftBurnout', () => {
        if (this.isReady() && this.noiseBuffer !== null) {
          playBurnoutWhoosh(this.ctx!, this.masterGain!, this.noiseBuffer);
        }
      }),
      bus.on('EnemyDamaged', (ev) => {
        if (ev.isCritical && this.isReady()) playCriticalHit(this.ctx!, this.masterGain!);
      }),
      bus.on('EnemyDestroyed', (ev) => {
        if (this.isReady() && this.noiseBuffer !== null) {
          if (ev.behavior === EnemyBehavior.GiantWalker) {
            playWalkerExplosion(this.ctx!, this.masterGain!, this.noiseBuffer);
          } else {
            playExplosion(this.ctx!, this.masterGain!, this.noiseBuffer);
          }
        }
      }),
      bus.on('WalkerStompTriggered', (ev) => {
        if (this.isReady() && this.noiseBuffer !== null) {
          playWalkerStomp(this.ctx!, this.masterGain!, this.noiseBuffer, ev.distanceToPlayer);
        }
      }),
      bus.on('WaveCleared', () => {
        if (this.isReady()) playWaveCleared(this.ctx!, this.masterGain!);
      }),
      bus.on('PlayerDamaged', () => {
        if (this.isReady()) playShieldHit(this.ctx!, this.masterGain!);
      }),
    );
  }

  public sync(sim: Simulation): void {
    if (!this.isReady()) return;

    const ctx = this.ctx!;
    const masterGain = this.masterGain!;
    const now = ctx.currentTime;
    const isPlaying = sim.stateMachine.getState() === GameState.Playing;
    masterGain.gain.setTargetAtTime(isPlaying ? 0.36 : 0, now, 0.06);

    if (
      !isPlaying ||
      this.engineOsc === null ||
      this.engineFilter === null ||
      this.engineGain === null ||
      this.whineOsc === null ||
      this.whineFilter === null ||
      this.whineGain === null ||
      this.windFilter === null ||
      this.windGain === null ||
      this.superWindFilter === null ||
      this.superWindGain === null
    ) {
      return;
    }

    const ship = sim.ship;
    const combatNorm = clamp(ship.speed / HOVER_SHIP_CONFIG.combatRefSpeed, 0, 1);
    const hyperMachNorm = smoothstep(
      HOVER_SHIP_CONFIG.mach1Speed * 1.85,
      HOVER_SHIP_CONFIG.machBoostMaxSpeed,
      ship.speed,
    );
    const driftSlipNorm = ship.isDrifting
      ? clamp(Math.abs(ship.lateralSpeed) / 100, 0, 1)
      : 0;
    const cutHighMach = ship.isBurnout || ship.isBraking;

    const engineFreq =
      lerp(46, 156, combatNorm) +
      hyperMachNorm * 72 +
      (ship.isBoosting ? 18 : 0) +
      (ship.isBurnout ? 14 : 0);
    this.engineOsc.frequency.setTargetAtTime(engineFreq, now, 0.05);
    this.engineFilter.frequency.setTargetAtTime(lerp(260, 740, hyperMachNorm), now, 0.06);
    this.engineGain.gain.setTargetAtTime(
      lerp(0.075, 0.24, combatNorm) + hyperMachNorm * 0.05 + (ship.isBurnout ? 0.04 : 0),
      now,
      0.05,
    );

    this.windFilter.frequency.setTargetAtTime(
      lerp(240, 1800, combatNorm) + hyperMachNorm * 450 + driftSlipNorm * 520,
      now,
      0.06,
    );
    this.windGain.gain.setTargetAtTime(
      lerp(0.03, 0.26, combatNorm) + driftSlipNorm * 0.14,
      now,
      0.06,
    );

    // High-Mach turbine harmonic whine + rushing supersonic wind bed (Mach 2 -> Mach 6)
    const whineFreq = lerp(380, 1440, hyperMachNorm) + (ship.isBoosting ? 60 : 0);
    const targetWhineGain = cutHighMach
      ? 0
      : hyperMachNorm * (ship.isBoosting ? 0.13 : 0.065);
    this.whineOsc.frequency.setTargetAtTime(whineFreq, now, 0.05);
    this.whineFilter.frequency.setTargetAtTime(whineFreq * 1.15, now, 0.05);
    this.whineGain.gain.setTargetAtTime(targetWhineGain, now, cutHighMach ? 0.035 : 0.07);

    const targetSuperWindGain = cutHighMach
      ? hyperMachNorm * 0.04
      : hyperMachNorm * (ship.isBoosting ? 0.26 : 0.15);
    this.superWindFilter.frequency.setTargetAtTime(
      lerp(950, 3200, hyperMachNorm),
      now,
      0.06,
    );
    this.superWindGain.gain.setTargetAtTime(
      targetSuperWindGain,
      now,
      cutHighMach ? 0.04 : 0.07,
    );
  }

  public dispose(): void {
    this.disposed = true;
    window.removeEventListener('pointerdown', this.onFirstGestureBound);
    window.removeEventListener('keydown', this.onFirstGestureBound);

    for (let i = 0; i < this.unsubscribes.length; i++) {
      this.unsubscribes[i]();
    }
    this.unsubscribes.length = 0;

    if (this.ctx !== null) {
      void this.ctx.close().catch(() => {});
      this.ctx = null;
    }
  }

  private isReady(): boolean {
    return (
      this.unlocked &&
      this.ctx !== null &&
      this.masterGain !== null &&
      this.ctx.state === 'running'
    );
  }

  private unlockAudio(): void {
    if (this.disposed || this.unlocked) return;

    const AudioCtx = window.AudioContext;
    if (AudioCtx === undefined) return;

    try {
      const ctx = new AudioCtx();
      this.ctx = ctx;
      this.noiseBuffer = buildNoiseBuffer(ctx);

      const master = ctx.createGain();
      master.gain.value = 0;
      master.connect(ctx.destination);
      this.masterGain = master;

      // Continuous low turbine hum
      const osc = ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.value = 68;
      const oscFilter = ctx.createBiquadFilter();
      oscFilter.type = 'lowpass';
      oscFilter.frequency.value = 260;
      const oscGain = ctx.createGain();
      oscGain.gain.value = 0.12;
      osc.connect(oscFilter);
      oscFilter.connect(oscGain);
      oscGain.connect(master);
      osc.start();
      this.engineOsc = osc;
      this.engineFilter = oscFilter;
      this.engineGain = oscGain;

      // High-Mach harmonic turbine whine
      const whine = ctx.createOscillator();
      whine.type = 'triangle';
      whine.frequency.value = 380;
      const whineFilter = ctx.createBiquadFilter();
      whineFilter.type = 'bandpass';
      whineFilter.frequency.value = 440;
      whineFilter.Q.value = 1.8;
      const whineGain = ctx.createGain();
      whineGain.gain.value = 0;
      whine.connect(whineFilter);
      whineFilter.connect(whineGain);
      whineGain.connect(master);
      whine.start();
      this.whineOsc = whine;
      this.whineFilter = whineFilter;
      this.whineGain = whineGain;

      // Continuous desert wind rush noise
      const windSrc = ctx.createBufferSource();
      windSrc.buffer = this.noiseBuffer;
      windSrc.loop = true;
      const windFilter = ctx.createBiquadFilter();
      windFilter.type = 'bandpass';
      windFilter.frequency.value = 420;
      windFilter.Q.value = 0.9;
      const windGain = ctx.createGain();
      windGain.gain.value = 0.08;
      windSrc.connect(windFilter);
      windFilter.connect(windGain);
      windGain.connect(master);
      windSrc.start();
      this.windFilter = windFilter;
      this.windGain = windGain;

      // Supersonic Mach 2-6 wind bed
      const superSrc = ctx.createBufferSource();
      superSrc.buffer = this.noiseBuffer;
      superSrc.loop = true;
      const superFilter = ctx.createBiquadFilter();
      superFilter.type = 'bandpass';
      superFilter.frequency.value = 1100;
      superFilter.Q.value = 0.6;
      const superGain = ctx.createGain();
      superGain.gain.value = 0;
      superSrc.connect(superFilter);
      superFilter.connect(superGain);
      superGain.connect(master);
      superSrc.start();
      this.superWindFilter = superFilter;
      this.superWindGain = superGain;

      void ctx.resume().catch(() => {});
      this.unlocked = true;

      window.removeEventListener('pointerdown', this.onFirstGestureBound);
      window.removeEventListener('keydown', this.onFirstGestureBound);
    } catch {
      this.unlocked = false;
    }
  }
}
