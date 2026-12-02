import type { Particle } from '../../domain/entities/Particle.ts';
import type { TerrainHeightField } from '../../domain/world/TerrainHeightField.ts';
import type { FixedPool } from '../pools/FixedPool.ts';

/**
 * Manages pooled low-poly explosion and impact shards without heap allocations.
 */
export class ParticleSystem {
  private rngState = 551928371;

  public reset(): void {
    this.rngState = 551928371;
  }

  public spawnBurst(
    particles: FixedPool<Particle>,
    x: number,
    y: number,
    z: number,
    count: number,
    colorHex: number,
    speedScale: number,
  ): void {
    for (let i = 0; i < count; i++) {
      const p = particles.acquire();
      if (p === null) break;

      const u = this.nextRandom() * 2 - 1;
      const theta = this.nextRandom() * Math.PI * 2;
      const s = Math.sqrt(Math.max(0, 1 - u * u));
      const spd = speedScale * (0.45 + this.nextRandom() * 0.75);

      p.position.x = x;
      p.position.y = y;
      p.position.z = z;
      p.velocity.x = s * Math.cos(theta) * spd;
      p.velocity.y = (u * 0.65 + 0.45) * spd;
      p.velocity.z = s * Math.sin(theta) * spd;
      p.rotX = this.nextRandom() * Math.PI * 2;
      p.rotY = this.nextRandom() * Math.PI * 2;
      p.rotSpeedX = (this.nextRandom() - 0.5) * 14;
      p.rotSpeedY = (this.nextRandom() - 0.5) * 14;
      p.scale = 0.9 + this.nextRandom() * 1.6;
      p.age = 0;
      p.maxAge = 0.38 + this.nextRandom() * 0.42;
      p.colorHex = i % 3 === 0 ? 0xffdf78 : colorHex;
    }
  }

  public update(
    dt: number,
    particles: FixedPool<Particle>,
    terrain: TerrainHeightField,
    originX: number,
    originZ: number,
  ): void {
    for (let i = 0; i < particles.items.length; i++) {
      const p = particles.items[i];
      if (!p.active) continue;

      p.age += dt;
      if (p.age >= p.maxAge) {
        p.active = false;
        continue;
      }

      p.velocity.y -= 28 * dt;
      p.position.x += p.velocity.x * dt;
      p.position.y += p.velocity.y * dt;
      p.position.z += p.velocity.z * dt;
      p.rotX += p.rotSpeedX * dt;
      p.rotY += p.rotSpeedY * dt;

      const groundY = terrain.getHeight(p.position.x + originX, p.position.z + originZ);
      if (p.position.y < groundY + 0.4) {
        p.position.y = groundY + 0.4;
        if (p.velocity.y < 0) {
          p.velocity.y = -p.velocity.y * 0.35;
          p.velocity.x *= 0.7;
          p.velocity.z *= 0.7;
        }
      }
    }
  }

  private nextRandom(): number {
    let x = this.rngState;
    x ^= x << 13;
    x ^= x >>> 17;
    x ^= x << 5;
    this.rngState = x >>> 0;
    return this.rngState / 4294967296;
  }
}
