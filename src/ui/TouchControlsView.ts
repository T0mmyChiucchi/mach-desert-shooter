import { clamp } from '../domain/math/Vec3.ts';
import type { CompositeInputAdapter } from '../engine/input/CompositeInputAdapter.ts';

/**
 * Multi-touch landscape virtual joystick (left thumb) + FIRE / BOOST / DRIFT touch buttons (right thumb).
 * Automatically shown when Touch input mode is active during gameplay.
 */
export class TouchControlsView {
  public readonly root: HTMLDivElement;
  private readonly joystickEl: HTMLDivElement;
  private readonly knobEl: HTMLDivElement;
  private readonly fireBtn: HTMLButtonElement;
  private readonly boostBtn: HTMLButtonElement;
  private readonly driftBtn: HTMLButtonElement;
  private readonly inputAdapter: CompositeInputAdapter;

  private joyPointerId: number | null = null;
  private firePointerId: number | null = null;
  private boostPointerId: number | null = null;
  private driftPointerId: number | null = null;
  private joyCenterX = 0;
  private joyCenterY = 0;
  private joyRadius = 46;
  private visible = false;

  constructor(parent: HTMLElement, inputAdapter: CompositeInputAdapter) {
    this.inputAdapter = inputAdapter;

    this.root = document.createElement('div');
    this.root.className = 'touch-layer is-hidden';

    this.joystickEl = document.createElement('div');
    this.joystickEl.className = 'touch-joystick';
    this.knobEl = document.createElement('div');
    this.knobEl.className = 'touch-joystick-knob';
    this.joystickEl.appendChild(this.knobEl);

    const actions = document.createElement('div');
    actions.className = 'touch-actions';

    this.boostBtn = document.createElement('button');
    this.boostBtn.type = 'button';
    this.boostBtn.className = 'touch-btn touch-btn--boost';
    this.boostBtn.textContent = 'BOOST';

    this.driftBtn = document.createElement('button');
    this.driftBtn.type = 'button';
    this.driftBtn.className = 'touch-btn touch-btn--drift';
    this.driftBtn.textContent = 'DRIFT';

    this.fireBtn = document.createElement('button');
    this.fireBtn.type = 'button';
    this.fireBtn.className = 'touch-btn touch-btn--fire';
    this.fireBtn.textContent = 'FIRE';

    actions.appendChild(this.boostBtn);
    actions.appendChild(this.driftBtn);
    actions.appendChild(this.fireBtn);
    this.root.appendChild(this.joystickEl);
    this.root.appendChild(actions);
    parent.appendChild(this.root);

    this.bindJoystickEvents();
    this.bindButtonEvents(
      this.fireBtn,
      () => this.firePointerId,
      (id) => {
        this.firePointerId = id;
      },
      (pressed) => this.inputAdapter.setTouchPrimary(pressed),
    );
    this.bindButtonEvents(
      this.boostBtn,
      () => this.boostPointerId,
      (id) => {
        this.boostPointerId = id;
      },
      (pressed) => this.inputAdapter.setTouchSecondary(pressed),
    );
    this.bindButtonEvents(
      this.driftBtn,
      () => this.driftPointerId,
      (id) => {
        this.driftPointerId = id;
      },
      (pressed) => this.inputAdapter.setTouchBrake(pressed),
    );
  }

  public setVisible(show: boolean): void {
    if (this.visible === show) return;
    this.visible = show;
    this.root.classList.toggle('is-hidden', !show);
    if (!show) {
      this.resetAllTouch();
    }
  }

  public dispose(): void {
    this.resetAllTouch();
    this.root.remove();
  }

  private bindJoystickEvents(): void {
    this.joystickEl.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      if (this.joyPointerId !== null) return;
      this.joyPointerId = e.pointerId;
      this.joystickEl.setPointerCapture(e.pointerId);

      const rect = this.joystickEl.getBoundingClientRect();
      this.joyCenterX = rect.left + rect.width * 0.5;
      this.joyCenterY = rect.top + rect.height * 0.5;
      this.joyRadius = Math.max(24, rect.width * 0.36);
      this.updateJoystickFromClient(e.clientX, e.clientY);
    });

    this.joystickEl.addEventListener('pointermove', (e) => {
      if (e.pointerId !== this.joyPointerId) return;
      e.preventDefault();
      this.updateJoystickFromClient(e.clientX, e.clientY);
    });

    const releaseJoy = (e: PointerEvent) => {
      if (e.pointerId !== this.joyPointerId) return;
      this.joyPointerId = null;
      this.knobEl.style.transform = 'translate3d(0px, 0px, 0px)';
      this.inputAdapter.setTouchJoystick(0, 0);
    };

    this.joystickEl.addEventListener('pointerup', releaseJoy);
    this.joystickEl.addEventListener('pointercancel', releaseJoy);
  }

  private updateJoystickFromClient(clientX: number, clientY: number): void {
    const rawDx = clientX - this.joyCenterX;
    const rawDy = clientY - this.joyCenterY;
    const dist = Math.hypot(rawDx, rawDy);
    const clampedDist = Math.min(dist, this.joyRadius);
    const scale = dist > 1e-4 ? clampedDist / dist : 0;

    const px = rawDx * scale;
    const py = rawDy * scale;

    this.knobEl.style.transform = `translate3d(${px.toFixed(1)}px, ${py.toFixed(1)}px, 0px)`;
    const normX = clamp(px / this.joyRadius, -1, 1);
    const normY = clamp(-py / this.joyRadius, -1, 1);
    this.inputAdapter.setTouchJoystick(normX, normY);
  }

  private bindButtonEvents(
    btn: HTMLButtonElement,
    getPointerId: () => number | null,
    setPointerId: (id: number | null) => void,
    onStateChange: (pressed: boolean) => void,
  ): void {
    btn.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      if (getPointerId() !== null) return;
      setPointerId(e.pointerId);
      btn.setPointerCapture(e.pointerId);
      btn.classList.add('is-active');
      onStateChange(true);
    });

    const release = (e: PointerEvent) => {
      if (e.pointerId !== getPointerId()) return;
      setPointerId(null);
      btn.classList.remove('is-active');
      onStateChange(false);
    };

    btn.addEventListener('pointerup', release);
    btn.addEventListener('pointercancel', release);
  }

  private resetAllTouch(): void {
    this.joyPointerId = null;
    this.firePointerId = null;
    this.boostPointerId = null;
    this.driftPointerId = null;
    this.knobEl.style.transform = 'translate3d(0px, 0px, 0px)';
    this.fireBtn.classList.remove('is-active');
    this.boostBtn.classList.remove('is-active');
    this.driftBtn.classList.remove('is-active');
    this.inputAdapter.setTouchJoystick(0, 0);
    this.inputAdapter.setTouchPrimary(false);
    this.inputAdapter.setTouchSecondary(false);
    this.inputAdapter.setTouchBrake(false);
  }
}
