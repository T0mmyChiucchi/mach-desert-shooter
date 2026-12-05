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
        isLocked: false,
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
    lockedEnemyId: number | null = null,
  ): void {
    if (!isPlaying || viewportWidth <= 1 || viewportHeight <= 1) {
      this.pointer.visible = false;
      presenter.renderTargets(this.markers, 0, this.pointer, false);
      return;
    }

    camera.updateMatrixWorld();

    let onScreenCount = 0;
    let hasOffscreenWalker = false;
    let bestWalkerDist = Number.POSITIVE_INFINITY;
    let walkerDirX = 0;
    let walkerDirY = 1;

    let hasOffscreenAny = false;
    let bestAnyDist = Number.POSITIVE_INFINITY;
    let anyDirX = 0;
    let anyDirY = 1;
    let anyIsWalker = false;

    for (let i = 0; i < enemies.length; i++) {
      const e = enemies[i];
      if (!e.active) continue;

      const isWalker = e.behavior === EnemyBehavior.GiantWalker;
      const yOffset = isWalker ? WALKER_CONFIG.bellyCoreOffsetY : 0;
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
          if (onScreenCount < MAX_PROJECTED_TARGETS) {
            const slot = this.markers[onScreenCount++];
            slot.kind = KIND_BY_BEHAVIOR[e.behavior];
            slot.screenX = (SCRATCH_NDC.x * 0.5 + 0.5) * viewportWidth;
            slot.screenY = (-SCRATCH_NDC.y * 0.5 + 0.5) * viewportHeight;
            slot.distanceMeters = dist;
            slot.isStompActive = isWalker && e.stompWindup > 0;
            slot.isLocked = lockedEnemyId !== null && e.id === lockedEnemyId;
          }
          continue;
        }
      }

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

      if (isWalker && dist < bestWalkerDist) {
        hasOffscreenWalker = true;
        bestWalkerDist = dist;
        walkerDirX = dirX;
        walkerDirY = dirY;
      }

      if (dist < bestAnyDist) {
        hasOffscreenAny = true;
        bestAnyDist = dist;
        anyDirX = dirX;
        anyDirY = dirY;
        anyIsWalker = isWalker;
      }
    }

    if (hasOffscreenWalker) {
      this.placeEdgePointer(
        walkerDirX,
        walkerDirY,
        bestWalkerDist,
        true,
        viewportWidth,
        viewportHeight,
      );
    } else if (onScreenCount === 0 && hasOffscreenAny) {
      this.placeEdgePointer(
        anyDirX,
        anyDirY,
        bestAnyDist,
        anyIsWalker,
        viewportWidth,
        viewportHeight,
      );
    } else {
      this.pointer.visible = false;
    }

    presenter.renderTargets(this.markers, onScreenCount, this.pointer, true);
  }

  private placeEdgePointer(
    dirX: number,
    dirY: number,
    distanceMeters: number,
    isWalker: boolean,
    viewportWidth: number,
    viewportHeight: number,
  ): void {
    const halfW = viewportWidth * 0.5;
    const halfH = viewportHeight * 0.5;
    const maxRx = Math.max(40, halfW - 44);
    const maxRy = Math.max(40, halfH - 58);

    const tx = Math.abs(dirX) > 1e-4 ? maxRx / Math.abs(dirX) : 1e6;
    const ty = Math.abs(dirY) > 1e-4 ? maxRy / Math.abs(dirY) : 1e6;
    const t = Math.min(tx, ty);

    this.pointer.visible = true;
    this.pointer.screenX = clamp(halfW + dirX * t, 44, viewportWidth - 44);
    this.pointer.screenY = clamp(halfH + dirY * t, 68, viewportHeight - 52);
    this.pointer.angleRad = Math.atan2(dirY, dirX);
    this.pointer.distanceMeters = distanceMeters;
    this.pointer.isWalker = isWalker;
  }
}
