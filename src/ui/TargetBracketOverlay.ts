import type {
  ITargetBracketPresenter,
  OffscreenPointerDatum,
  ProjectedTargetDatum,
  TargetMarkerKind,
} from '../domain/ports/ITargetBracketPresenter.ts';

const MAX_MARKERS = 48;

interface MarkerDomSlot {
  readonly root: HTMLDivElement;
  readonly box: HTMLSpanElement;
  readonly distEl: HTMLSpanElement;
  visible: boolean;
  lastKind: TargetMarkerKind;
  lastStomp: boolean;
  lastLocked: boolean;
  lastDistText: string;
}

/**
 * Renders 3D projected corner-cut L-brackets with lock-on diamond indicators and a
 * persistent off-screen Giant Walker directional edge chevron using pooled DOM nodes.
 */
export class TargetBracketOverlay implements ITargetBracketPresenter {
  private readonly layer: HTMLDivElement;
  private readonly slots: MarkerDomSlot[] = [];
  private readonly pointerEl: HTMLDivElement;
  private readonly pointerArrowEl: HTMLSpanElement;
  private readonly pointerDistEl: HTMLSpanElement;
  private lastLayerVisible = false;
  private lastPointerVisible = false;
  private lastPointerWalker = false;
  private lastPointerDist = '';

  constructor(parent: HTMLElement) {
    this.layer = document.createElement('div');
    this.layer.className = 'target-overlay-layer is-hidden';

    for (let i = 0; i < MAX_MARKERS; i++) {
      const root = document.createElement('div');
      root.className = 'target-marker is-hidden';

      const box = createCornerBracketBox();
      const distEl = document.createElement('span');
      distEl.className = 'target-marker-dist';

      root.append(box, distEl);
      this.layer.appendChild(root);

      this.slots.push({
        root,
        box,
        distEl,
        visible: false,
        lastKind: 'fighter',
        lastStomp: false,
        lastLocked: false,
        lastDistText: '',
      });
    }

    this.pointerEl = document.createElement('div');
    this.pointerEl.className = 'edge-chevron is-hidden';

    this.pointerArrowEl = document.createElement('span');
    this.pointerArrowEl.className = 'edge-chevron-arrow';

    this.pointerDistEl = document.createElement('span');
    this.pointerDistEl.className = 'edge-chevron-dist';

    this.pointerEl.append(this.pointerArrowEl, this.pointerDistEl);
    this.layer.appendChild(this.pointerEl);
    parent.appendChild(this.layer);
  }

  public renderTargets(
    markers: readonly ProjectedTargetDatum[],
    activeCount: number,
    pointer: OffscreenPointerDatum,
    visible: boolean,
  ): void {
    if (visible !== this.lastLayerVisible) {
      this.lastLayerVisible = visible;
      this.layer.classList.toggle('is-hidden', !visible);
    }
    if (!visible) return;

    const count = Math.min(activeCount, this.slots.length);
    for (let i = 0; i < count; i++) {
      const datum = markers[i];
      const slot = this.slots[i];

      if (!slot.visible) {
        slot.visible = true;
        slot.root.classList.remove('is-hidden');
      }

      if (slot.lastKind !== datum.kind) {
        slot.lastKind = datum.kind;
        slot.box.className = `target-marker-box target-marker-box--${datum.kind}`;
        if (slot.lastStomp) slot.box.classList.add('is-stomp');
        if (slot.lastLocked) slot.box.classList.add('is-locked');
      }
      if (slot.lastStomp !== datum.isStompActive) {
        slot.lastStomp = datum.isStompActive;
        slot.box.classList.toggle('is-stomp', datum.isStompActive);
      }
      if (slot.lastLocked !== datum.isLocked) {
        slot.lastLocked = datum.isLocked;
        slot.box.classList.toggle('is-locked', datum.isLocked);
      }

      slot.root.style.transform = `translate3d(${datum.screenX.toFixed(1)}px, ${datum.screenY.toFixed(1)}px, 0)`;

      const distText = formatDistance(datum.distanceMeters);
      if (slot.lastDistText !== distText) {
        slot.lastDistText = distText;
        slot.distEl.textContent = distText;
      }
    }

    for (let i = count; i < this.slots.length; i++) {
      const slot = this.slots[i];
      if (slot.visible) {
        slot.visible = false;
        slot.root.classList.add('is-hidden');
      }
    }

    if (pointer.visible !== this.lastPointerVisible) {
      this.lastPointerVisible = pointer.visible;
      this.pointerEl.classList.toggle('is-hidden', !pointer.visible);
    }
    if (pointer.visible) {
      if (pointer.isWalker !== this.lastPointerWalker) {
        this.lastPointerWalker = pointer.isWalker;
        this.pointerEl.classList.toggle('is-walker', pointer.isWalker);
      }
      const deg = (pointer.angleRad * 180) / Math.PI + 90;
      this.pointerEl.style.transform = `translate3d(${pointer.screenX.toFixed(1)}px, ${pointer.screenY.toFixed(1)}px, 0)`;
      this.pointerArrowEl.style.transform = `rotate(${deg.toFixed(1)}deg)`;
      const pText = formatDistance(pointer.distanceMeters);
      if (pText !== this.lastPointerDist) {
        this.lastPointerDist = pText;
        this.pointerDistEl.textContent = pText;
      }
    }
  }

  public dispose(): void {
    this.layer.remove();
  }
}

function createCornerBracketBox(): HTMLSpanElement {
  const box = document.createElement('span');
  box.className = 'target-marker-box target-marker-box--fighter';

  const corners = ['tl', 'tr', 'bl', 'br'];
  for (let i = 0; i < corners.length; i++) {
    const corner = document.createElement('span');
    corner.className = `tm-c tm-${corners[i]}`;
    box.appendChild(corner);
  }

  const lockDiamond = document.createElement('span');
  lockDiamond.className = 'tm-lock';
  box.appendChild(lockDiamond);
  return box;
}

function formatDistance(meters: number): string {
  if (meters >= 1000) {
    return `${(meters / 1000).toFixed(1)} KM`;
  }
  return `${Math.round(meters)} M`;
}
