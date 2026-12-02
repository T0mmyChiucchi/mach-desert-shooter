import type { Simulation } from '../../application/Simulation.ts';
import { GameState } from '../../domain/entities/Faction.ts';
import { HOVER_SHIP_CONFIG } from '../../domain/entities/HoverShip.ts';
import { clamp, lerp } from '../../domain/math/Vec3.ts';

/**
 * Procedural Web Audio synthesizer unlocked on the first user pointer/key gesture.
 * Generates speed-reactive hover engine hum, desert wind rush, twin laser chirps,
 * supersonic Mach 1 boom, explosions, and shield impacts with zero external audio assets.
 */
export class WebAudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private engineOsc: OscillatorNode | null = null;
  private engineGain: GainNode | null = null;
  private windFilter: BiquadFilterNode | null = null;
  private windGain: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private unlocked = false;
  private disposed = false;

  private readonly unsubscribes: Array<() => void> = [];
  private readonly onFirstGestureBound: () => void;

  constructor(sim: Simulation) {
    this.onFirstGestureBound = () => this.unlockAudio();

    window.addEventListener('pointerdown', this.onFirstGestureBound, { passive: true });
    window.addEventListener('keydown', this.onFirstGestureBound, { passive: true });

    this.unsubscribes.push(
      sim.eventBus.on('WeaponFired', (ev) => {
        if (ev.isPlayer) {
          this.playLaserZap();
        }
      }),
    );

    this.unsubscribes.push(
      sim.eventBus.on('MachBarrierBroken', () => {
        this.playSonicBoom();
      }),
    );

    this.unsubscribes.push(
      sim.eventBus.on('DriftBurnout', () => {
        this.playBurnoutWhoosh();
      }),
    );

    this.unsubscribes.push(
      sim.eventBus.on('EnemyDestroyed', () => {
        this.playExplosion();
      }),
    );

    this.unsubscribes.push(
      sim.eventBus.on('PlayerDamaged', () => {
        this.playShieldHit();
      }),
    );
  }

  public sync(sim: Simulation): void {
    if (!this.unlocked || this.ctx === null || this.masterGain === null) return;
    if (this.ctx.state !== 'running') return;

    const now = this.ctx.currentTime;
    const isPlaying = sim.stateMachine.getState() === GameState.Playing;
    const targetMaster = isPlaying ? 0.36 : 0;
    this.masterGain.gain.setTargetAtTime(targetMaster, now, 0.06);

    if (!isPlaying || this.engineOsc === null || this.engineGain === null || this.windFilter === null || this.windGain === null) {
      return;
    }

    const speedNorm = clamp(sim.ship.speed / HOVER_SHIP_CONFIG.machBoostMaxSpeed, 0, 1);
    const driftSlipNorm = sim.ship.isDrifting
      ? clamp(Math.abs(sim.ship.lateralSpeed) / 100, 0, 1)
      : 0;

    const freq =
      lerp(46, 156, speedNorm) +
      (sim.ship.isBoosting ? 18 : 0) +
      (sim.ship.isBurnout ? 14 : 0);
    this.engineOsc.frequency.setTargetAtTime(freq, now, 0.05);
    this.engineGain.gain.setTargetAtTime(
      lerp(0.075, 0.24, speedNorm) + (sim.ship.isBurnout ? 0.04 : 0),
      now,
      0.05,
    );

    this.windFilter.frequency.setTargetAtTime(
      lerp(240, 1800, speedNorm) + driftSlipNorm * 520,
      now,
      0.06,
    );
    this.windGain.gain.setTargetAtTime(
      lerp(0.03, 0.28, speedNorm) + driftSlipNorm * 0.14,
      now,
      0.06,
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

  private unlockAudio(): void {
    if (this.disposed || this.unlocked) return;

    const AudioCtx = window.AudioContext;
    if (AudioCtx === undefined) return;

    try {
      const ctx = new AudioCtx();
      this.ctx = ctx;
      this.noiseBuffer = this.buildNoiseBuffer(ctx);

      const master = ctx.createGain();
      master.gain.value = 0;
      master.connect(ctx.destination);
      this.masterGain = master;

      // Continuous turbine hum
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
      this.engineGain = oscGain;

      // Continuous wind rush noise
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

      void ctx.resume().catch(() => {});
      this.unlocked = true;

      window.removeEventListener('pointerdown', this.onFirstGestureBound);
      window.removeEventListener('keydown', this.onFirstGestureBound);
    } catch {
      this.unlocked = false;
    }
  }

  private playLaserZap(): void {
    if (this.ctx === null || this.masterGain === null || this.ctx.state !== 'running') {
      return;
    }
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();

    osc.type = 'triangle';
    osc.frequency.setValueAtTime(980, now);
    osc.frequency.exponentialRampToValueAtTime(220, now + 0.075);

    gain.gain.setValueAtTime(0.18, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.08);

    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.085);
  }

  private playSonicBoom(): void {
    if (this.ctx === null || this.masterGain === null || this.ctx.state !== 'running') {
      return;
    }
    const now = this.ctx.currentTime;

    const thump = this.ctx.createOscillator();
    const thumpGain = this.ctx.createGain();
    thump.type = 'sine';
    thump.frequency.setValueAtTime(160, now);
    thump.frequency.exponentialRampToValueAtTime(34, now + 0.42);
    thumpGain.gain.setValueAtTime(0.55, now);
    thumpGain.gain.exponentialRampToValueAtTime(0.001, now + 0.45);
    thump.connect(thumpGain);
    thumpGain.connect(this.masterGain);
    thump.start(now);
    thump.stop(now + 0.46);

    if (this.noiseBuffer !== null) {
      const crack = this.ctx.createBufferSource();
      crack.buffer = this.noiseBuffer;
      const filter = this.ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(1600, now);
      filter.frequency.exponentialRampToValueAtTime(140, now + 0.35);
      const crackGain = this.ctx.createGain();
      crackGain.gain.setValueAtTime(0.45, now);
      crackGain.gain.exponentialRampToValueAtTime(0.001, now + 0.38);

      crack.connect(filter);
      filter.connect(crackGain);
      crackGain.connect(this.masterGain);
      crack.start(now);
      crack.stop(now + 0.4);
    }
  }

  private playExplosion(): void {
    if (
      this.ctx === null ||
      this.masterGain === null ||
      this.noiseBuffer === null ||
      this.ctx.state !== 'running'
    ) {
      return;
    }
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(920, now);
    filter.frequency.exponentialRampToValueAtTime(90, now + 0.34);

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.36, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.36);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);
    src.start(now);
    src.stop(now + 0.38);
  }

  private playBurnoutWhoosh(): void {
    if (
      this.ctx === null ||
      this.masterGain === null ||
      this.noiseBuffer === null ||
      this.ctx.state !== 'running'
    ) {
      return;
    }
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.Q.value = 1.4;
    filter.frequency.setValueAtTime(1150, now);
    filter.frequency.exponentialRampToValueAtTime(340, now + 0.36);

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.01, now);
    gain.gain.linearRampToValueAtTime(0.28, now + 0.05);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.38);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);
    src.start(now);
    src.stop(now + 0.4);
  }

  private playShieldHit(): void {
    if (this.ctx === null || this.masterGain === null || this.ctx.state !== 'running') {
      return;
    }
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();

    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(240, now);
    osc.frequency.exponentialRampToValueAtTime(75, now + 0.16);

    gain.gain.setValueAtTime(0.28, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.17);

    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.18);
  }

  private buildNoiseBuffer(ctx: AudioContext): AudioBuffer {
    const length = ctx.sampleRate * 2;
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    return buffer;
  }
}
