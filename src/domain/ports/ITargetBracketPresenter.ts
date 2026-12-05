export type TargetMarkerKind = 'fighter' | 'crawler' | 'walker';

export interface ProjectedTargetDatum {
  kind: TargetMarkerKind;
  screenX: number;
  screenY: number;
  distanceMeters: number;
  isStompActive: boolean;
  isLocked: boolean;
}

export interface OffscreenPointerDatum {
  visible: boolean;
  screenX: number;
  screenY: number;
  angleRad: number;
  distanceMeters: number;
  isWalker: boolean;
}

/**
 * Pure port for 3D world-space enemy target brackets and off-screen edge pointers.
 */
export interface ITargetBracketPresenter {
  renderTargets(
    markers: readonly ProjectedTargetDatum[],
    activeCount: number,
    pointer: OffscreenPointerDatum,
    visible: boolean,
  ): void;
}
