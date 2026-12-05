export function playMissileLaunch(
  ctx: AudioContext,
  masterGain: GainNode,
  noiseBuffer: AudioBuffer | null,
): void {
  const now = ctx.currentTime;

  const thump = ctx.createOscillator();
  const thumpGain = ctx.createGain();
  thump.type = 'triangle';
  thump.frequency.setValueAtTime(210, now);
  thump.frequency.exponentialRampToValueAtTime(64, now + 0.16);
  thumpGain.gain.setValueAtTime(0.26, now);
  thumpGain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
  thump.connect(thumpGain);
  thumpGain.connect(masterGain);
  thump.start(now);
  thump.stop(now + 0.19);

  if (noiseBuffer !== null) {
    const whoosh = ctx.createBufferSource();
    whoosh.buffer = noiseBuffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.Q.value = 1.6;
    filter.frequency.setValueAtTime(620, now);
    filter.frequency.exponentialRampToValueAtTime(2350, now + 0.09);
    filter.frequency.exponentialRampToValueAtTime(420, now + 0.36);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.02, now);
    gain.gain.linearRampToValueAtTime(0.32, now + 0.04);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.38);

    whoosh.connect(filter);
    filter.connect(gain);
    gain.connect(masterGain);
    whoosh.start(now);
    whoosh.stop(now + 0.4);
  }
}

export function playMissileImpact(
  ctx: AudioContext,
  masterGain: GainNode,
  noiseBuffer: AudioBuffer | null,
  isCritical: boolean,
): void {
  const now = ctx.currentTime;

  const punch = ctx.createOscillator();
  const punchGain = ctx.createGain();
  punch.type = 'sine';
  punch.frequency.setValueAtTime(isCritical ? 156 : 132, now);
  punch.frequency.exponentialRampToValueAtTime(26, now + 0.38);
  punchGain.gain.setValueAtTime(isCritical ? 0.56 : 0.44, now);
  punchGain.gain.exponentialRampToValueAtTime(0.001, now + 0.4);
  punch.connect(punchGain);
  punchGain.connect(masterGain);
  punch.start(now);
  punch.stop(now + 0.42);

  const crack = ctx.createOscillator();
  const crackGain = ctx.createGain();
  crack.type = 'sawtooth';
  crack.frequency.setValueAtTime(240, now);
  crack.frequency.exponentialRampToValueAtTime(48, now + 0.14);
  crackGain.gain.setValueAtTime(0.24, now);
  crackGain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
  crack.connect(crackGain);
  crackGain.connect(masterGain);
  crack.start(now);
  crack.stop(now + 0.17);

  if (noiseBuffer !== null) {
    const src = ctx.createBufferSource();
    src.buffer = noiseBuffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(1450, now);
    filter.frequency.exponentialRampToValueAtTime(95, now + 0.34);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.42, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.36);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(masterGain);
    src.start(now);
    src.stop(now + 0.38);
  }
}

export function playMissileLockTone(ctx: AudioContext, masterGain: GainNode): void {
  const now = ctx.currentTime;
  const tones = [1180, 1560];
  for (let i = 0; i < tones.length; i++) {
    const start = now + i * 0.065;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(tones[i], start);
    gain.gain.setValueAtTime(0.09, start);
    gain.gain.exponentialRampToValueAtTime(0.001, start + 0.055);
    osc.connect(gain);
    gain.connect(masterGain);
    osc.start(start);
    osc.stop(start + 0.06);
  }
}

export function playWeaponSwitchClick(
  ctx: AudioContext,
  masterGain: GainNode,
  isMissile: boolean,
): void {
  const now = ctx.currentTime;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = 'triangle';
  osc.frequency.setValueAtTime(isMissile ? 540 : 660, now);
  osc.frequency.exponentialRampToValueAtTime(isMissile ? 820 : 410, now + 0.045);
  gain.gain.setValueAtTime(0.08, now);
  gain.gain.exponentialRampToValueAtTime(0.001, now + 0.05);
  osc.connect(gain);
  gain.connect(masterGain);
  osc.start(now);
  osc.stop(now + 0.055);
}
