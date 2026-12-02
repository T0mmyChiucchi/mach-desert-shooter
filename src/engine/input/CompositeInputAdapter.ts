import { clamp } from '../../domain/math/Vec3.ts';
import {
  InputMode,
  type IInputPort,
  type InputSnapshot,
} from '../../domain/ports/IInputPort.ts';

/**
 * Combines keyboard, play-surface mouse, and virtual touch inputs into
 * the mode-aware neutral IInputPort contract.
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
  private pendingPausePress = false;
  private inputMode: InputMode;

  private readonly onKeyDownBound: (e: KeyboardEvent) => void;
  private readonly onKeyUpBound: (e: KeyboardEvent) => void;
  private readonly onMouseDownBound: (e: MouseEvent) => void;
  private readonly onMouseUpBound: (e: MouseEvent) => void;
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

  public triggerPause(): void {
    this.pendingPausePress = true;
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

    const keyMoveX = right - left;
    const keyMoveY = up - down;

    out.moveX = clamp(keyMoveX + this.touchMoveX, -1, 1);
    out.moveY = clamp(keyMoveY + this.touchMoveY, -1, 1);

    out.primaryAction =
      this.heldKeys.has('Space') || this.mousePrimary || this.touchPrimary;
    out.secondaryAction =
      this.heldKeys.has('ShiftLeft') ||
      this.heldKeys.has('ShiftRight') ||
      this.mouseSecondary ||
      this.touchSecondary;
    out.interact = this.heldKeys.has('KeyE');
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
    this.playSurface.removeEventListener('contextmenu', this.onContextMenuBound);
  }

  private handleKeyDown(e: KeyboardEvent): void {
    this.inputMode = InputMode.Desktop;

    if (
      e.code === 'Space' ||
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

  private clearAllHeld(): void {
    this.heldKeys.clear();
    this.mousePrimary = false;
    this.mouseSecondary = false;
    this.touchMoveX = 0;
    this.touchMoveY = 0;
    this.touchPrimary = false;
    this.touchSecondary = false;
  }
}
