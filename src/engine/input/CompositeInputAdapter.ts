import { clamp } from '../../domain/math/Vec3.ts';
import {
  InputMode,
  type IInputPort,
  type InputSnapshot,
} from '../../domain/ports/IInputPort.ts';

/**
 * Combines keyboard, non-locking smooth mouse nudge, play-surface mouse clicks,
 * and multi-touch virtual controls into the mode-aware neutral IInputPort contract.
 */
export class CompositeInputAdapter implements IInputPort {
  private readonly playSurface: HTMLElement;
  private readonly heldKeys = new Set<string>();
  private mousePrimary = false;
  private mouseSecondary = false;
  private touchMoveX = 0;
  private touchMoveY = 0;
  private touchPrimary = false;
  private touchSecondary = false;
  private touchBrake = false;
  private pendingPausePress = false;
  private pendingSwitchLoadout = false;
  private pendingLoadoutSlot: 0 | 1 | 2 = 0;
  private pendingAltAction = false;
  private lastWheelSwitchMs = 0;
  private inputMode: InputMode;

  private lastMouseX = 0;
  private hasLastMouseX = false;
  private mouseSteerNudge = 0;

  private readonly onKeyDownBound: (e: KeyboardEvent) => void;
  private readonly onKeyUpBound: (e: KeyboardEvent) => void;
  private readonly onMouseDownBound: (e: MouseEvent) => void;
  private readonly onMouseUpBound: (e: MouseEvent) => void;
  private readonly onWheelBound: (e: WheelEvent) => void;
  private readonly onPointerMoveBound: (e: PointerEvent) => void;
  private readonly onPointerEnterBound: (e: PointerEvent) => void;
  private readonly onContextMenuBound: (e: MouseEvent) => void;
  private readonly onPointerDownGlobalBound: (e: PointerEvent) => void;
  private readonly onBlurBound: () => void;

  constructor(playSurface: HTMLElement) {
    this.playSurface = playSurface;

    const isCoarsePointer =
      window.matchMedia('(pointer: coarse)').matches || navigator.maxTouchPoints > 0;
    this.inputMode = isCoarsePointer ? InputMode.Touch : InputMode.Desktop;

    this.onKeyDownBound = (e) => this.handleKeyDown(e);
    this.onKeyUpBound = (e) => this.handleKeyUp(e);
    this.onMouseDownBound = (e) => this.handleMouseDown(e);
    this.onMouseUpBound = (e) => this.handleMouseUp(e);
    this.onWheelBound = (e) => this.handleWheel(e);
    this.onPointerMoveBound = (e) => this.handlePointerMove(e);
    this.onPointerEnterBound = (e) => {
      if (e.pointerType === 'mouse') {
        this.lastMouseX = e.clientX;
        this.hasLastMouseX = true;
      }
    };
    this.onContextMenuBound = (e) => e.preventDefault();
    this.onPointerDownGlobalBound = (e) => {
      if (e.pointerType === 'touch') {
        this.inputMode = InputMode.Touch;
      } else if (e.pointerType === 'mouse') {
        this.inputMode = InputMode.Desktop;
      }
    };
    this.onBlurBound = () => this.clearAllHeld();

    window.addEventListener('keydown', this.onKeyDownBound);
    window.addEventListener('keyup', this.onKeyUpBound);
    window.addEventListener('mouseup', this.onMouseUpBound);
    window.addEventListener('pointerdown', this.onPointerDownGlobalBound, { passive: true });
    window.addEventListener('blur', this.onBlurBound);

    this.playSurface.addEventListener('mousedown', this.onMouseDownBound);
    this.playSurface.addEventListener('wheel', this.onWheelBound, { passive: false });
    this.playSurface.addEventListener('pointermove', this.onPointerMoveBound, { passive: true });
    this.playSurface.addEventListener('pointerenter', this.onPointerEnterBound, { passive: true });
    this.playSurface.addEventListener('contextmenu', this.onContextMenuBound);
  }

  public getInputMode(): InputMode {
    return this.inputMode;
  }

  public setTouchJoystick(x: number, y: number): void {
    this.inputMode = InputMode.Touch;
    this.touchMoveX = clamp(x, -1, 1);
    this.touchMoveY = clamp(y, -1, 1);
  }

  public setTouchPrimary(pressed: boolean): void {
    this.inputMode = InputMode.Touch;
    this.touchPrimary = pressed;
  }

  public setTouchSecondary(pressed: boolean): void {
    this.inputMode = InputMode.Touch;
    this.touchSecondary = pressed;
  }

  public setTouchBrake(pressed: boolean): void {
    this.inputMode = InputMode.Touch;
    this.touchBrake = pressed;
  }

  public triggerPause(): void {
    this.pendingPausePress = true;
  }

  public triggerSwitchLoadout(): void {
    this.pendingSwitchLoadout = !this.pendingSwitchLoadout;
  }

  public sample(out: InputSnapshot): void {
    const left =
      this.heldKeys.has('KeyA') || this.heldKeys.has('ArrowLeft') ? 1 : 0;
    const right =
      this.heldKeys.has('KeyD') || this.heldKeys.has('ArrowRight') ? 1 : 0;
    const up =
      this.heldKeys.has('KeyW') || this.heldKeys.has('ArrowUp') ? 1 : 0;
    const down =
      this.heldKeys.has('KeyS') || this.heldKeys.has('ArrowDown') ? 1 : 0;

    const strafeLeft = this.heldKeys.has('KeyQ') ? 1 : 0;
    const strafeRight = this.heldKeys.has('KeyE') ? 1 : 0;

    const keyMoveX = right - left;
    const keyMoveY = up - down;

    const nudge = keyMoveX === 0 && this.inputMode === InputMode.Desktop
      ? this.mouseSteerNudge
      : 0;
    this.mouseSteerNudge *= 0.72;
    if (Math.abs(this.mouseSteerNudge) < 0.01) {
      this.mouseSteerNudge = 0;
    }

    out.moveX = clamp(keyMoveX + this.touchMoveX + nudge, -1, 1);
    out.moveY = clamp(keyMoveY + this.touchMoveY, -1, 1);
    out.strafeX = clamp(strafeRight - strafeLeft, -1, 1);
    out.brake = down > 0 || this.touchBrake;

    out.primaryAction =
      this.heldKeys.has('Space') || this.mousePrimary || this.touchPrimary;
    out.secondaryAction =
      this.heldKeys.has('ShiftLeft') ||
      this.heldKeys.has('ShiftRight') ||
      this.mouseSecondary ||
      this.touchSecondary;
    out.altAction = this.pendingAltAction;
    this.pendingAltAction = false;
    out.switchLoadout = this.pendingSwitchLoadout;
    this.pendingSwitchLoadout = false;
    out.selectLoadoutSlot = this.pendingLoadoutSlot;
    this.pendingLoadoutSlot = 0;
    out.interact = this.heldKeys.has('KeyF');
    out.pausePressed = this.pendingPausePress;
    this.pendingPausePress = false;
  }

  public dispose(): void {
    window.removeEventListener('keydown', this.onKeyDownBound);
    window.removeEventListener('keyup', this.onKeyUpBound);
    window.removeEventListener('mouseup', this.onMouseUpBound);
    window.removeEventListener('pointerdown', this.onPointerDownGlobalBound);
    window.removeEventListener('blur', this.onBlurBound);

    this.playSurface.removeEventListener('mousedown', this.onMouseDownBound);
    this.playSurface.removeEventListener('wheel', this.onWheelBound);
    this.playSurface.removeEventListener('pointermove', this.onPointerMoveBound);
    this.playSurface.removeEventListener('pointerenter', this.onPointerEnterBound);
    this.playSurface.removeEventListener('contextmenu', this.onContextMenuBound);
  }

  private handleKeyDown(e: KeyboardEvent): void {
    this.inputMode = InputMode.Desktop;

    if (
      e.code === 'Space' ||
      e.code === 'Tab' ||
      e.code === 'ArrowUp' ||
      e.code === 'ArrowDown' ||
      e.code === 'ArrowLeft' ||
      e.code === 'ArrowRight'
    ) {
      e.preventDefault();
    }

    if ((e.code === 'Escape' || e.code === 'KeyP') && !e.repeat) {
      this.pendingPausePress = true;
    }

    if (!e.repeat) {
      if (e.code === 'Tab') {
        this.pendingSwitchLoadout = !this.pendingSwitchLoadout;
      } else if (e.code === 'Digit1' || e.code === 'Numpad1') {
        this.pendingLoadoutSlot = 1;
      } else if (e.code === 'Digit2' || e.code === 'Numpad2') {
        this.pendingLoadoutSlot = 2;
      } else if (e.code === 'KeyF') {
        this.pendingAltAction = true;
      }
    }

    this.heldKeys.add(e.code);
  }

  private handleKeyUp(e: KeyboardEvent): void {
    this.heldKeys.delete(e.code);
  }

  private handleMouseDown(e: MouseEvent): void {
    if (e.button === 0) {
      this.mousePrimary = true;
    } else if (e.button === 2) {
      this.mouseSecondary = true;
    }
  }

  private handleMouseUp(e: MouseEvent): void {
    if (e.button === 0) {
      this.mousePrimary = false;
    } else if (e.button === 2) {
      this.mouseSecondary = false;
    }
  }

  private handleWheel(e: WheelEvent): void {
    e.preventDefault();
    this.inputMode = InputMode.Desktop;
    const now = performance.now();
    if (Math.abs(e.deltaY) >= 4 && now - this.lastWheelSwitchMs > 140) {
      this.pendingSwitchLoadout = !this.pendingSwitchLoadout;
      this.lastWheelSwitchMs = now;
    }
  }

  private handlePointerMove(e: PointerEvent): void {
    if (e.pointerType !== 'mouse') return;
    if (!this.hasLastMouseX) {
      this.lastMouseX = e.clientX;
      this.hasLastMouseX = true;
      return;
    }
    const dx = clamp(e.clientX - this.lastMouseX, -36, 36);
    this.lastMouseX = e.clientX;
    if (Math.abs(dx) > 1.2) {
      this.mouseSteerNudge = clamp(this.mouseSteerNudge + dx * 0.014, -0.75, 0.75);
    }
  }

  private clearAllHeld(): void {
    this.heldKeys.clear();
    this.mousePrimary = false;
    this.mouseSecondary = false;
    this.touchMoveX = 0;
    this.touchMoveY = 0;
    this.touchPrimary = false;
    this.touchSecondary = false;
    this.touchBrake = false;
    this.pendingSwitchLoadout = false;
    this.pendingLoadoutSlot = 0;
    this.pendingAltAction = false;
    this.mouseSteerNudge = 0;
    this.hasLastMouseX = false;
  }
}
