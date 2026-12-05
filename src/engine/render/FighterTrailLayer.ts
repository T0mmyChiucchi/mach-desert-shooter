import * as THREE from 'three';
import type { EnemyUnit } from '../../domain/entities/EnemyUnit.ts';
import { EnemyBehavior } from '../../domain/entities/Faction.ts';
import { clamp, lerp } from '../../domain/math/Vec3.ts';
import {
  buildFighterTrailSegmentGeometry,
  createFighterTrailMaterial,
} from './FighterTrailShader.ts';

const MAX_TRAIL_SEGMENTS = 384;
const TRAIL_MAX_AGE = 0.72;
const SEGMENT_STEP_DIST = 5.5;
const TELEPORT_RESET_DIST_SQ = 85 * 85;

interface TrailSegment {
  active: boolean;
  ax: number;
  ay: number;
  az: number;
  bx: number;
  by: number;
  bz: number;
  ageStart: number;
  ageEnd: number;
}

interface FighterTracker {
  initialized: boolean;
  generation: number;
  tailX: number;
  tailY: number;
  tailZ: number;
  timeSinceEmit: number;
}

const SCRATCH_EULER = new THREE.Euler(0, 0, 0, 'YXZ');
const SCRATCH_NOZZLE = new THREE.Vector3();

/**
 * Pooled single-draw-call instanced contrail exhaust ribbon layer for active
 * AirInterceptor fighters. Zero runtime heap allocations and FloatingOrigin-safe.
 */
export class FighterTrailLayer {
  private readonly geometry: THREE.InstancedBufferGeometry;
  private readonly material: THREE.ShaderMaterial;
  private readonly mesh: THREE.Mesh;

  private readonly startData = new Float32Array(MAX_TRAIL_SEGMENTS * 3);
  private readonly endData = new Float32Array(MAX_TRAIL_SEGMENTS * 3);
  private readonly metaData = new Float32Array(MAX_TRAIL_SEGMENTS * 4);

  private readonly startAttr: THREE.InstancedBufferAttribute;
  private readonly endAttr: THREE.InstancedBufferAttribute;
  private readonly metaAttr: THREE.InstancedBufferAttribute;

  private readonly segments: TrailSegment[] = [];
  private readonly trackers: FighterTracker[] = [];
  private cursor = 0;

  constructor(scene: THREE.Scene, maxEnemies: number) {
    this.geometry = buildFighterTrailSegmentGeometry();

    this.startAttr = new THREE.InstancedBufferAttribute(this.startData, 3);
    this.endAttr = new THREE.InstancedBufferAttribute(this.endData, 3);
    this.metaAttr = new THREE.InstancedBufferAttribute(this.metaData, 4);
    this.startAttr.setUsage(THREE.DynamicDrawUsage);
    this.endAttr.setUsage(THREE.DynamicDrawUsage);
    this.metaAttr.setUsage(THREE.DynamicDrawUsage);

    this.geometry.setAttribute('aStart', this.startAttr);
    this.geometry.setAttribute('aEnd', this.endAttr);
    this.geometry.setAttribute('aMeta', this.metaAttr);
    this.geometry.instanceCount = 0;

    this.material = createFighterTrailMaterial();

    this.mesh = new THREE.Mesh(this.geometry, this.material);
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
    this.mesh.renderOrder = 3;
    scene.add(this.mesh);

    for (let i = 0; i < MAX_TRAIL_SEGMENTS; i++) {
      this.segments.push({
        active: false,
        ax: 0,
        ay: 0,
        az: 0,
        bx: 0,
        by: 0,
        bz: 0,
        ageStart: 0,
        ageEnd: 0,
      });
    }

    for (let i = 0; i < maxEnemies; i++) {
      this.trackers.push({
        initialized: false,
        generation: -1,
        tailX: 0,
        tailY: 0,
        tailZ: 0,
        timeSinceEmit: 0,
      });
    }
  }

  public shiftOrigin(dx: number, dz: number): void {
    for (let i = 0; i < this.segments.length; i++) {
      const seg = this.segments[i];
      if (!seg.active) continue;
      seg.ax -= dx;
      seg.az -= dz;
      seg.bx -= dx;
      seg.bz -= dz;
    }
    for (let i = 0; i < this.trackers.length; i++) {
      const tr = this.trackers[i];
      if (!tr.initialized) continue;
      tr.tailX -= dx;
      tr.tailZ -= dz;
    }
  }

  public reset(): void {
    for (let i = 0; i < this.segments.length; i++) {
      this.segments[i].active = false;
    }
    for (let i = 0; i < this.trackers.length; i++) {
      this.trackers[i].initialized = false;
      this.trackers[i].generation = -1;
    }
    this.geometry.instanceCount = 0;
    this.mesh.visible = false;
  }

  public sync(enemies: readonly EnemyUnit[], dt: number): void {
    let writeCount = 0;

    for (let i = 0; i < this.segments.length; i++) {
      const seg = this.segments[i];
      if (!seg.active) continue;
      seg.ageStart += dt;
      seg.ageEnd += dt;
      if (seg.ageEnd >= TRAIL_MAX_AGE) {
        seg.active = false;
        continue;
      }
      writeCount = this.writeSegmentGpu(
        writeCount,
        seg.ax,
        seg.ay,
        seg.az,
        seg.bx,
        seg.by,
        seg.bz,
        seg.ageStart,
        seg.ageEnd,
      );
    }

    const limit = Math.min(enemies.length, this.trackers.length);
    for (let i = 0; i < limit; i++) {
      const e = enemies[i];
      const tr = this.trackers[i];
      if (!e.active || e.behavior !== EnemyBehavior.AirInterceptor) {
        tr.initialized = false;
        continue;
      }

      SCRATCH_EULER.set(e.pitch, e.yaw, e.roll, 'YXZ');
      SCRATCH_NOZZLE.set(0, 0, 3.75).applyEuler(SCRATCH_EULER);
      const nx = e.position.x + SCRATCH_NOZZLE.x;
      const ny = e.position.y + SCRATCH_NOZZLE.y;
      const nz = e.position.z + SCRATCH_NOZZLE.z;

      if (!tr.initialized || tr.generation !== e.generation) {
        tr.initialized = true;
        tr.generation = e.generation;
        tr.tailX = nx;
        tr.tailY = ny;
        tr.tailZ = nz;
        tr.timeSinceEmit = 0;
        continue;
      }

      tr.timeSinceEmit += dt;
      const dx = nx - tr.tailX;
      const dy = ny - tr.tailY;
      const dz = nz - tr.tailZ;
      const distSq = dx * dx + dy * dy + dz * dz;

      if (distSq > TELEPORT_RESET_DIST_SQ) {
        tr.tailX = nx;
        tr.tailY = ny;
        tr.tailZ = nz;
        tr.timeSinceEmit = 0;
        continue;
      }

      if (distSq >= SEGMENT_STEP_DIST * SEGMENT_STEP_DIST) {
        const seg = this.acquireSegmentSlot();
        seg.active = true;
        seg.ax = tr.tailX;
        seg.ay = tr.tailY;
        seg.az = tr.tailZ;
        seg.bx = nx;
        seg.by = ny;
        seg.bz = nz;
        seg.ageStart = Math.min(tr.timeSinceEmit, TRAIL_MAX_AGE);
        seg.ageEnd = 0;
        writeCount = this.writeSegmentGpu(
          writeCount,
          seg.ax,
          seg.ay,
          seg.az,
          seg.bx,
          seg.by,
          seg.bz,
          seg.ageStart,
          seg.ageEnd,
        );
        tr.tailX = nx;
        tr.tailY = ny;
        tr.tailZ = nz;
        tr.timeSinceEmit = 0;
      } else if (distSq > 0.04) {
        writeCount = this.writeSegmentGpu(
          writeCount,
          tr.tailX,
          tr.tailY,
          tr.tailZ,
          nx,
          ny,
          nz,
          Math.min(tr.timeSinceEmit, TRAIL_MAX_AGE),
          0,
        );
      }
    }

    this.geometry.instanceCount = writeCount;
    this.mesh.visible = writeCount > 0;
    if (writeCount > 0) {
      this.startAttr.needsUpdate = true;
      this.endAttr.needsUpdate = true;
      this.metaAttr.needsUpdate = true;
    }
  }

  public dispose(): void {
    this.mesh.removeFromParent();
    this.geometry.dispose();
    this.material.dispose();
  }

  private acquireSegmentSlot(): TrailSegment {
    for (let k = 0; k < this.segments.length; k++) {
      const idx = (this.cursor + k) % this.segments.length;
      if (!this.segments[idx].active) {
        this.cursor = (idx + 1) % this.segments.length;
        return this.segments[idx];
      }
    }
    const slot = this.segments[this.cursor];
    this.cursor = (this.cursor + 1) % this.segments.length;
    return slot;
  }

  private writeSegmentGpu(
    index: number,
    ax: number,
    ay: number,
    az: number,
    bx: number,
    by: number,
    bz: number,
    ageStart: number,
    ageEnd: number,
  ): number {
    if (index >= MAX_TRAIL_SEGMENTS) return index;

    const i3 = index * 3;
    this.startData[i3] = ax;
    this.startData[i3 + 1] = ay;
    this.startData[i3 + 2] = az;

    this.endData[i3] = bx;
    this.endData[i3 + 1] = by;
    this.endData[i3 + 2] = bz;

    const normStart = clamp(ageStart / TRAIL_MAX_AGE, 0, 1);
    const normEnd = clamp(ageEnd / TRAIL_MAX_AGE, 0, 1);
    const alphaStart = lerp(0.42, 0.0, Math.pow(normStart, 0.85));
    const alphaEnd = lerp(0.42, 0.0, Math.pow(normEnd, 0.85));

    const i4 = index * 4;
    this.metaData[i4] = alphaStart;
    this.metaData[i4 + 1] = alphaEnd;
    this.metaData[i4 + 2] = normStart;
    this.metaData[i4 + 3] = normEnd;
    return index + 1;
  }
}
