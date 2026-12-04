export const MAX_EMITTERS = 20;
export const MAX_SMOKE_PUFFS = 280;
export const MAX_CORE_FLASHES = 20;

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
  rotX: number;
  rotY: number;
  rotSpeedX: number;
  rotSpeedY: number;
  baseScale: number;
  age: number;
  maxAge: number;
  hotEmber: boolean;
}

export interface WreckFlashSlot {
  active: boolean;
  x: number;
  y: number;
  z: number;
  age: number;
  duration: number;
  maxRadius: number;
}

/**
 * Pre-allocated zero-heap pool storing smoke plume emitters, puffs, and core flashes.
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
        rotX: 0,
        rotY: 0,
        rotSpeedX: 0,
        rotSpeedY: 0,
        baseScale: 3,
        age: 0,
        maxAge: 4,
        hotEmber: false,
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

  public acquireEmitter(): PlumeEmitterSlot {
    let oldest = this.emitters[0];
    for (let i = 0; i < this.emitters.length; i++) {
      const slot = this.emitters[i];
      if (!slot.active) return slot;
      if (slot.age > oldest.age) oldest = slot;
    }
    return oldest;
  }

  public spawnPuff(
    x: number,
    y: number,
    z: number,
    baseScale: number,
    riseSpeed: number,
    maxAge: number,
    hotEmber: boolean,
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
    target.vx = 3.2 + (this.nextRandom() - 0.5) * 6.5;
    target.vy = riseSpeed;
    target.vz = -1.8 + (this.nextRandom() - 0.5) * 6.5;
    target.rotX = this.nextRandom() * Math.PI * 2;
    target.rotY = this.nextRandom() * Math.PI * 2;
    target.rotSpeedX = (this.nextRandom() - 0.5) * 1.4;
    target.rotSpeedY = (this.nextRandom() - 0.5) * 1.4;
    target.baseScale = baseScale;
    target.age = 0;
    target.maxAge = maxAge;
    target.hotEmber = hotEmber;
  }

  public spawnFlash(
    x: number,
    y: number,
    z: number,
    maxRadius: number,
    duration: number,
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
  }

  public nextRandom(): number {
    let x = this.rngState;
    x ^= x << 13;
    x ^= x >>> 17;
    x ^= x << 5;
    this.rngState = x >>> 0;
    return this.rngState / 4294967296;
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
