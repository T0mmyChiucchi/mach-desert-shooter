import type { TerrainHeightField } from '../../domain/world/TerrainHeightField.ts';

export const MAX_EMITTERS = 20;
export const MAX_SMOKE_PUFFS = 340;
export const MAX_CORE_FLASHES = 28;

export interface PlumeEmitterSlot {
  active: boolean;
  x: number;
  y: number;
  z: number;
  vy: number;
  gravity: number;
  age: number;
  duration: number;
  emitCooldown: number;
  emitInterval: number;
  puffScale: number;
}

export interface SmokePuffSlot {
  active: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  drag: number;
  targetRise: number;
  spinAngle: number;
  spinSpeed: number;
  seed: number;
  baseScale: number;
  age: number;
  maxAge: number;
  emberDuration: number;
}

export interface WreckFlashSlot {
  active: boolean;
  x: number;
  y: number;
  z: number;
  age: number;
  duration: number;
  maxRadius: number;
  shockStrength: number;
}

/**
 * Pre-allocated zero-heap pool storing smoke plume emitters, billowing puffs, and flashes.
 */
export class SmokePlumePool {
  public readonly emitters: PlumeEmitterSlot[] = [];
  public readonly puffs: SmokePuffSlot[] = [];
  public readonly flashes: WreckFlashSlot[] = [];
  private rngState = 839201743;

  constructor() {
    for (let i = 0; i < MAX_EMITTERS; i++) {
      this.emitters.push({
        active: false,
        x: 0,
        y: 0,
        z: 0,
        vy: 0,
        gravity: 0,
        age: 0,
        duration: 2.5,
        emitCooldown: 0,
        emitInterval: 0.11,
        puffScale: 3.4,
      });
    }
    for (let i = 0; i < MAX_SMOKE_PUFFS; i++) {
      this.puffs.push({
        active: false,
        x: 0,
        y: 0,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        drag: 1.2,
        targetRise: 7.5,
        spinAngle: 0,
        spinSpeed: 0,
        seed: 0,
        baseScale: 3,
        age: 0,
        maxAge: 4,
        emberDuration: 0,
      });
    }
    for (let i = 0; i < MAX_CORE_FLASHES; i++) {
      this.flashes.push({
        active: false,
        x: 0,
        y: 0,
        z: 0,
        age: 0,
        duration: 0.35,
        maxRadius: 8,
        shockStrength: 0.8,
      });
    }
  }

  public shiftOrigin(dx: number, dz: number): void {
    shiftSlotCoords(this.emitters, dx, dz);
    shiftSlotCoords(this.puffs, dx, dz);
    shiftSlotCoords(this.flashes, dx, dz);
  }

  public reset(): void {
    deactivateSlots(this.emitters);
    deactivateSlots(this.puffs);
    deactivateSlots(this.flashes);
  }

  public triggerMushroomExplosion(
    x: number,
    y: number,
    z: number,
    isWalker: boolean,
    isAir: boolean,
  ): void {
    if (isWalker) {
      this.spawnFlash(x, y, z, 34, 0.62, 1.0);
      this.spawnFlash(x + 5.5, y + 3.2, z - 4.5, 20, 0.45, 0.55);
      this.spawnFlash(x - 5.2, y - 2.0, z + 4.5, 22, 0.50, 0.6);
    } else {
      this.spawnFlash(x, y, z, isAir ? 10.5 : 13.0, 0.38, 0.9);
    }

    const capCount = isWalker ? 14 : 5;
    const capRadius = isWalker ? 9.5 : 2.3;
    const capRise = isWalker ? 27 : 15;
    const capOutVel = isWalker ? 19 : 7.5;
    for (let i = 0; i < capCount; i++) {
      const a = (i / capCount) * Math.PI * 2 + this.nextRandom() * 0.35;
      const r = capRadius * (0.65 + this.nextRandom() * 0.55);
      this.spawnPuff(
        x + Math.cos(a) * r,
        y + (isWalker ? 6.5 : 2.2) + this.nextRandom() * (isWalker ? 5.0 : 1.8),
        z + Math.sin(a) * r,
        (isWalker ? 6.4 : 2.9) + this.nextRandom() * (isWalker ? 2.6 : 1.2),
        capRise + this.nextRandom() * 8,
        isWalker ? 10.5 : 7.8,
        (isWalker ? 5.6 : 3.4) + this.nextRandom() * 1.6,
        isWalker ? 0.25 : 0.18,
        Math.cos(a) * capOutVel,
        Math.sin(a) * capOutVel,
        2.6,
      );
    }

    const stemCount = isWalker ? 7 : 3;
    for (let i = 0; i < stemCount; i++) {
      this.spawnPuff(
        x + (this.nextRandom() - 0.5) * (isWalker ? 7 : 2.5),
        y + (this.nextRandom() - 0.3) * (isWalker ? 5 : 1.6),
        z + (this.nextRandom() - 0.5) * (isWalker ? 7 : 2.5),
        (isWalker ? 4.8 : 2.4) + this.nextRandom() * (isWalker ? 2.0 : 1.0),
        (isWalker ? 15 : 10) + this.nextRandom() * 6,
        isWalker ? 8.5 : 6.8,
        (isWalker ? 5.0 : 3.2) + this.nextRandom() * 1.4,
        isWalker ? 1.25 : 0.8,
        0,
        0,
        1.5,
      );
    }

    const emitter = this.acquireEmitter();
    emitter.active = true;
    emitter.x = x;
    emitter.y = y;
    emitter.z = z;
    emitter.vy = isAir || isWalker ? -3.5 : 0;
    emitter.gravity = isAir || isWalker ? 26 : 0;
    emitter.age = 0;
    emitter.duration = isWalker ? 6.0 : 2.65;
    emitter.emitCooldown = 0.08;
    emitter.emitInterval = isWalker ? 0.14 : 0.12;
    emitter.puffScale = isWalker ? 5.6 : isAir ? 3.1 : 3.8;
  }

  public stepEmitters(
    dt: number,
    terrain: TerrainHeightField,
    originX: number,
    originZ: number,
  ): void {
    for (let i = 0; i < this.emitters.length; i++) {
      const e = this.emitters[i];
      if (!e.active) continue;

      e.age += dt;
      if (e.age >= e.duration) {
        e.active = false;
        continue;
      }

      if (e.gravity > 0) {
        e.vy -= e.gravity * dt;
        e.y += e.vy * dt;
        const groundY = terrain.getHeight(e.x + originX, e.z + originZ) + 1.2;
        if (e.y <= groundY) {
          e.y = groundY;
          e.vy = 0;
          e.gravity = 0;
        }
      }

      e.emitCooldown -= dt;
      if (e.emitCooldown <= 0) {
        e.emitCooldown = e.emitInterval;
        const fade = 1 - (e.age / e.duration) * 0.35;
        this.spawnPuff(
          e.x + (this.nextRandom() - 0.5) * 2.4,
          e.y + 0.5,
          e.z + (this.nextRandom() - 0.5) * 2.4,
          e.puffScale * fade * (0.85 + this.nextRandom() * 0.45),
          13 + this.nextRandom() * 6,
          8.0,
          4.2 + this.nextRandom() * 1.6,
          e.age < 0.85 ? 0.65 : 0,
        );
      }
    }
  }

  public spawnPuff(
    x: number,
    y: number,
    z: number,
    baseScale: number,
    riseSpeed: number,
    targetRise: number,
    maxAge: number,
    emberDuration: number,
    vxBias = 0,
    vzBias = 0,
    drag = 1.1,
  ): void {
    let target = this.puffs[0];
    for (let i = 0; i < this.puffs.length; i++) {
      const slot = this.puffs[i];
      if (!slot.active) {
        target = slot;
        break;
      }
      if (slot.age / slot.maxAge > target.age / target.maxAge) target = slot;
    }

    target.active = true;
    target.x = x;
    target.y = y;
    target.z = z;
    target.vx = vxBias + 2.4 + (this.nextRandom() - 0.5) * 5.2;
    target.vy = riseSpeed;
    target.vz = vzBias - 1.4 + (this.nextRandom() - 0.5) * 5.2;
    target.drag = drag;
    target.targetRise = targetRise;
    target.spinAngle = this.nextRandom() * Math.PI * 2;
    target.spinSpeed = (this.nextRandom() - 0.5) * 0.9;
    target.seed = this.nextRandom();
    target.baseScale = baseScale;
    target.age = 0;
    target.maxAge = maxAge;
    target.emberDuration = emberDuration;
  }

  public spawnFlash(
    x: number,
    y: number,
    z: number,
    maxRadius: number,
    duration: number,
    shockStrength = 0.85,
  ): void {
    let target = this.flashes[0];
    for (let i = 0; i < this.flashes.length; i++) {
      const slot = this.flashes[i];
      if (!slot.active) {
        target = slot;
        break;
      }
      if (slot.age > target.age) target = slot;
    }

    target.active = true;
    target.x = x;
    target.y = y;
    target.z = z;
    target.age = 0;
    target.duration = duration;
    target.maxRadius = maxRadius;
    target.shockStrength = shockStrength;
  }

  public nextRandom(): number {
    let x = this.rngState;
    x ^= x << 13;
    x ^= x >>> 17;
    x ^= x << 5;
    this.rngState = x >>> 0;
    return this.rngState / 4294967296;
  }

  private acquireEmitter(): PlumeEmitterSlot {
    let oldest = this.emitters[0];
    for (let i = 0; i < this.emitters.length; i++) {
      const slot = this.emitters[i];
      if (!slot.active) return slot;
      if (slot.age > oldest.age) oldest = slot;
    }
    return oldest;
  }
}

function shiftSlotCoords(
  slots: readonly { active: boolean; x: number; z: number }[],
  dx: number,
  dz: number,
): void {
  for (let i = 0; i < slots.length; i++) {
    const s = slots[i];
    if (!s.active) continue;
    s.x -= dx;
    s.z -= dz;
  }
}

function deactivateSlots(slots: readonly { active: boolean }[]): void {
  for (let i = 0; i < slots.length; i++) {
    slots[i].active = false;
  }
}
