import * as THREE from 'three';
import { WALKER_CONFIG, type EnemyUnit } from '../../domain/entities/EnemyUnit.ts';
import { EnemyBehavior } from '../../domain/entities/Faction.ts';
import type { Vec3 } from '../../domain/math/Vec3.ts';
import { clamp } from '../../domain/math/Vec3.ts';
import type {
  ITargetBracketPresenter,
  OffscreenPointerDatum,
  ProjectedTargetDatum,
  TargetMarkerKind,
} from '../../domain/ports/ITargetBracketPresenter.ts';

const MAX_PROJECTED_TARGETS = 48;
const SCRATCH_WORLD = new THREE.Vector3();
const SCRATCH_VIEW = new THREE.Vector3();
const SCRATCH_NDC = new THREE.Vector3();

const KIND_BY_BEHAVIOR: Record<EnemyBehavior, TargetMarkerKind> = {
  [EnemyBehavior.AirInterceptor]: 'fighter',
  [EnemyBehavior.GroundCrawler]: 'crawler',
  [EnemyBehavior.GiantWalker]: 'walker',
};

/**
 * Projects active enemy world positions into viewport coordinates without allocations,
 * handling behind-camera view-space direction accurately for off-screen edge pointers.
 */
export class TargetProjector {
  private readonly markers: ProjectedTargetDatum[] = [];
  private readonly pointer: OffscreenPointerDatum = {
    visible: false,
    screenX: 0,
    screenY: 0,
    angleRad: 0,
    distanceMeters: 0,
    isWalker: false,
  };

  constructor() {
    for (let i = 0; i < MAX_PROJECTED_TARGETS; i++) {
      this.markers.push({
        kind: 'fighter',
        screenX: 0,
        screenY: 0,
        distanceMeters: 0,
        isStompActive: false,
      });
    }
  }

  public projectAndRender(
    camera: THREE.PerspectiveCamera,
    shipPos: Vec3,
    enemies: readonly EnemyUnit[],
    viewportWidth: number,
    viewportHeight: number,
    isPlaying: boolean,
    presenter: ITargetBracketPresenter,
  ): void {
    if (!isPlaying || viewportWidth <= 1 || viewportHeight <= 1) {
      this.pointer.visible = false;
      presenter.renderTargets(this.markers, 0, this.pointer, false);
      return;
    }

    camera.updateMatrixWorld();

    let onScreenCount = 0;
    let activeTotal = 0;
    let bestOffscreenScore = Number.POSITIVE_INFINITY;
    let bestOffscreenDirX = 0;
    let bestOffscreenDirY = 1;
    let bestOffscreenDist = 0;
    let bestOffscreenWalker = false;

    for (let i = 0; i < enemies.length && onScreenCount < MAX_PROJECTED_TARGETS; i++) {
      const e = enemies[i];
      if (!e.active) continue;
      activeTotal++;

      const yOffset =
        e.behavior === EnemyBehavior.GiantWalker ? WALKER_CONFIG.bellyCoreOffsetY : 0;
      const dist = Math.hypot(
        e.position.x - shipPos.x,
        e.position.y - shipPos.y,
        e.position.z - shipPos.z,
      );

      SCRATCH_WORLD.set(e.position.x, e.position.y + yOffset, e.position.z);
      SCRATCH_VIEW.copy(SCRATCH_WORLD).applyMatrix4(camera.matrixWorldInverse);

      const inFront = SCRATCH_VIEW.z < -1.0;
      if (inFront) {
        SCRATCH_NDC.copy(SCRATCH_WORLD).project(camera);
        if (Math.abs(SCRATCH_NDC.x) <= 0.94 && Math.abs(SCRATCH_NDC.y) <= 0.92) {
          const slot = this.markers[onScreenCount++];
          slot.kind = KIND_BY_BEHAVIOR[e.behavior];
          slot.screenX = (SCRATCH_NDC.x * 0.5 + 0.5) * viewportWidth;
          slot.screenY = (-SCRATCH_NDC.y * 0.5 + 0.5) * viewportHeight;
          slot.distanceMeters = dist;
          slot.isStompActive =
            e.behavior === EnemyBehavior.GiantWalker && e.stompWindup > 0;
          continue;
        }
      }

      // Prioritize Giant Walkers slightly in off-screen tracking, otherwise closest target
      const priorityScore = e.behavior === EnemyBehavior.GiantWalker ? dist * 0.65 : dist;
      if (priorityScore < bestOffscreenScore) {
        bestOffscreenScore = priorityScore;
        bestOffscreenDist = dist;
        bestOffscreenWalker = e.behavior === EnemyBehavior.GiantWalker;

        let dirX = SCRATCH_VIEW.x;
        let dirY = -SCRATCH_VIEW.y;
        const len = Math.hypot(dirX, dirY);
        if (len > 1e-4) {
          dirX /= len;
          dirY /= len;
        } else {
          dirX = 0;
          dirY = 1;
        }
        bestOffscreenDirX = dirX;
        bestOffscreenDirY = dirY;
      }
    }

    if (onScreenCount === 0 && activeTotal > 0) {
      const halfW = viewportWidth * 0.5;
      const halfH = viewportHeight * 0.5;
      const maxRx = Math.max(40, halfW - 44);
      const maxRy = Math.max(40, halfH - 58);

      // Ray-to-rounded-box perimeter clamp keeping chevron comfortably inside safe viewport
      const tx = Math.abs(bestOffscreenDirX) > 1e-4 ? maxRx / Math.abs(bestOffscreenDirX) : 1e6;
      const ty = Math.abs(bestOffscreenDirY) > 1e-4 ? maxRy / Math.abs(bestOffscreenDirY) : 1e6;
      const t = Math.min(tx, ty);

      this.pointer.visible = true;
      this.pointer.screenX = clamp(halfW + bestOffscreenDirX * t, 44, viewportWidth - 44);
      this.pointer.screenY = clamp(halfH + bestOffscreenDirY * t, 68, viewportHeight - 52);
      this.pointer.angleRad = Math.atan2(bestOffscreenDirY, bestOffscreenDirX);
      this.pointer.distanceMeters = bestOffscreenDist;
      this.pointer.isWalker = bestOffscreenWalker;
    } else {
      this.pointer.visible = false;
    }

    presenter.renderTargets(this.markers, onScreenCount, this.pointer, true);
  }
}
