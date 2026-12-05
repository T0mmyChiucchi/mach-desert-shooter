import type { MachBreakTier } from '../../domain/events/DomainEvents.ts';
import { lerp } from '../../domain/math/Vec3.ts';

export function buildNoiseBuffer(ctx: AudioContext): AudioBuffer {
  const length = ctx.sampleRate * 2;
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < length; i++) {
    data[i] = Math.random() * 2 - 1;
  }
  return buffer;
}

export function playLaserZap(ctx: AudioContext, masterGain: GainNode): void {
  const now = ctx.currentTime;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();

  osc.type = 'triangle';
  osc.frequency.setValueAtTime(980, now);
  osc.frequency.exponentialRampToValueAtTime(220, now + 0.075);

  gain.gain.setValueAtTime(0.18, now);
  gain.gain.exponentialRampToValueAtTime(0.001, now + 0.08);

  osc.connect(gain);
  gain.connect(masterGain);
  osc.start(now);
  osc.stop(now + 0.085);
}

export function playSonicBoom(
  ctx: AudioContext,
  masterGain: GainNode,
  noiseBuffer: AudioBuffer | null,
  tier: MachBreakTier,
): void {
  const now = ctx.currentTime;
  const t = (tier - 1) / 5;
  const thumpDur = lerp(0.42, 0.64, t);

  const thump = ctx.createOscillator();
  const thumpGain = ctx.createGain();
  thump.type = 'sine';
  thump.frequency.setValueAtTime(lerp(158, 210, t), now);
  thump.frequency.exponentialRampToValueAtTime(lerp(34, 22, t), now + thumpDur);
  thumpGain.gain.setValueAtTime(lerp(0.52, 0.78, t), now);
  thumpGain.gain.exponentialRampToValueAtTime(0.001, now + thumpDur + 0.03);
  thump.connect(thumpGain);
  thumpGain.connect(masterGain);
  thump.start(now);
  thump.stop(now + thumpDur + 0.04);

  if (tier >= 4) {
    const sub = ctx.createOscillator();
    const subGain = ctx.createGain();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(92, now);
    sub.frequency.exponentialRampToValueAtTime(21, now + 0.66);
    subGain.gain.setValueAtTime(0.32 + (tier - 4) * 0.07, now);
    subGain.gain.exponentialRampToValueAtTime(0.001, now + 0.68);
    sub.connect(subGain);
    subGain.connect(masterGain);
    sub.start(now);
    sub.stop(now + 0.7);
  }

  if (noiseBuffer !== null) {
    const crackDur = lerp(0.34, 0.52, t);
    const crack = ctx.createBufferSource();
    crack.buffer = noiseBuffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(lerp(1650, 4600, t), now);
    filter.frequency.exponentialRampToValueAtTime(130, now + crackDur);
    const crackGain = ctx.createGain();
    crackGain.gain.setValueAtTime(lerp(0.42, 0.68, t), now);
    crackGain.gain.exponentialRampToValueAtTime(0.001, now + crackDur + 0.03);

    crack.connect(filter);
    filter.connect(crackGain);
    crackGain.connect(masterGain);
    crack.start(now);
    crack.stop(now + crackDur + 0.05);
  }
}

export function playExplosion(
  ctx: AudioContext,
  masterGain: GainNode,
  noiseBuffer: AudioBuffer,
): void {
  const now = ctx.currentTime;
  const src = ctx.createBufferSource();
  src.buffer = noiseBuffer;

  const filter = ctx.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.setValueAtTime(920, now);
  filter.frequency.exponentialRampToValueAtTime(90, now + 0.34);

  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0.36, now);
  gain.gain.exponentialRampToValueAtTime(0.001, now + 0.36);

  src.connect(filter);
  filter.connect(gain);
  gain.connect(masterGain);
  src.start(now);
  src.stop(now + 0.38);
}

export function playBurnoutWhoosh(
  ctx: AudioContext,
  masterGain: GainNode,
  noiseBuffer: AudioBuffer,
): void {
  const now = ctx.currentTime;
  const src = ctx.createBufferSource();
  src.buffer = noiseBuffer;

  const filter = ctx.createBiquadFilter();
  filter.type = 'bandpass';
  filter.Q.value = 1.4;
  filter.frequency.setValueAtTime(1150, now);
  filter.frequency.exponentialRampToValueAtTime(340, now + 0.36);

  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0.01, now);
  gain.gain.linearRampToValueAtTime(0.28, now + 0.05);
  gain.gain.exponentialRampToValueAtTime(0.001, now + 0.38);

  src.connect(filter);
  filter.connect(gain);
  gain.connect(masterGain);
  src.start(now);
  src.stop(now + 0.4);
}

export function playWalkerExplosion(
  ctx: AudioContext,
  masterGain: GainNode,
  noiseBuffer: AudioBuffer,
): void {
  const now = ctx.currentTime;

  const sub = ctx.createOscillator();
  const subGain = ctx.createGain();
  sub.type = 'sine';
  sub.frequency.setValueAtTime(102, now);
  sub.frequency.exponentialRampToValueAtTime(22, now + 0.92);
  subGain.gain.setValueAtTime(0.68, now);
  subGain.gain.exponentialRampToValueAtTime(0.001, now + 0.95);
  sub.connect(subGain);
  subGain.connect(masterGain);
  sub.start(now);
  sub.stop(now + 0.98);

  const crunch = ctx.createOscillator();
  const crunchGain = ctx.createGain();
  crunch.type = 'sawtooth';
  crunch.frequency.setValueAtTime(185, now);
  crunch.frequency.exponentialRampToValueAtTime(38, now + 0.48);
  crunchGain.gain.setValueAtTime(0.32, now);
  crunchGain.gain.exponentialRampToValueAtTime(0.001, now + 0.5);
  crunch.connect(crunchGain);
  crunchGain.connect(masterGain);
  crunch.start(now);
  crunch.stop(now + 0.52);

  const src = ctx.createBufferSource();
  src.buffer = noiseBuffer;
  const filter = ctx.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.setValueAtTime(1350, now);
  filter.frequency.exponentialRampToValueAtTime(75, now + 0.85);
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0.55, now);
  gain.gain.exponentialRampToValueAtTime(0.001, now + 0.88);
  src.connect(filter);
  filter.connect(gain);
  gain.connect(masterGain);
  src.start(now);
  src.stop(now + 0.9);
}

export function playWalkerStomp(
  ctx: AudioContext,
  masterGain: GainNode,
  noiseBuffer: AudioBuffer,
  distanceMeters: number,
): void {
  if (distanceMeters > 760) return;
  const atten = Math.max(0.14, 1 - distanceMeters / 760);
  const now = ctx.currentTime;

  const thump = ctx.createOscillator();
  const thumpGain = ctx.createGain();
  thump.type = 'sine';
  thump.frequency.setValueAtTime(118, now);
  thump.frequency.exponentialRampToValueAtTime(24, now + 0.55);
  thumpGain.gain.setValueAtTime(0.62 * atten, now);
  thumpGain.gain.exponentialRampToValueAtTime(0.001, now + 0.58);
  thump.connect(thumpGain);
  thumpGain.connect(masterGain);
  thump.start(now);
  thump.stop(now + 0.6);

  const src = ctx.createBufferSource();
  src.buffer = noiseBuffer;
  const filter = ctx.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.setValueAtTime(620, now);
  filter.frequency.exponentialRampToValueAtTime(85, now + 0.45);
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0.38 * atten, now);
  gain.gain.exponentialRampToValueAtTime(0.001, now + 0.48);
  src.connect(filter);
  filter.connect(gain);
  gain.connect(masterGain);
  src.start(now);
  src.stop(now + 0.5);
}

export function playCriticalHit(ctx: AudioContext, masterGain: GainNode): void {
  const now = ctx.currentTime;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = 'triangle';
  osc.frequency.setValueAtTime(1320, now);
  osc.frequency.exponentialRampToValueAtTime(620, now + 0.09);
  gain.gain.setValueAtTime(0.24, now);
  gain.gain.exponentialRampToValueAtTime(0.001, now + 0.1);
  osc.connect(gain);
  gain.connect(masterGain);
  osc.start(now);
  osc.stop(now + 0.11);
}

export function playWaveCleared(ctx: AudioContext, masterGain: GainNode): void {
  const now = ctx.currentTime;
  const notes = [523.25, 659.25, 783.99];
  for (let i = 0; i < notes.length; i++) {
    const start = now + i * 0.08;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(notes[i], start);
    gain.gain.setValueAtTime(0.14, start);
    gain.gain.exponentialRampToValueAtTime(0.001, start + 0.28);
    osc.connect(gain);
    gain.connect(masterGain);
    osc.start(start);
    osc.stop(start + 0.3);
  }
}

export function playShieldHit(ctx: AudioContext, masterGain: GainNode): void {
  const now = ctx.currentTime;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();

  osc.type = 'sawtooth';
  osc.frequency.setValueAtTime(240, now);
  osc.frequency.exponentialRampToValueAtTime(75, now + 0.16);

  gain.gain.setValueAtTime(0.28, now);
  gain.gain.exponentialRampToValueAtTime(0.001, now + 0.17);

  osc.connect(gain);
  gain.connect(masterGain);
  osc.start(now);
  osc.stop(now + 0.18);
}
