import { GameState } from '../domain/entities/Faction.ts';
import type { HudSnapshot } from '../domain/ports/IHudPresenter.ts';

export interface MenuOverlayCallbacks {
  onStart: () => void;
  onResume: () => void;
  onRestart: () => void;
  onMainMenu: () => void;
}

/**
 * Renders Start, Pause, and GameOver overlays cleanly over the live 3D desert backdrop.
 */
export class MenuOverlaysView {
  private readonly backdrop: HTMLDivElement;
  private readonly eyebrowEl: HTMLDivElement;
  private readonly titleEl: HTMLHeadingElement;
  private readonly subtitleEl: HTMLParagraphElement;
  private readonly statsEl: HTMLDivElement;
  private readonly statScoreEl: HTMLDivElement;
  private readonly statKillsEl: HTMLDivElement;
  private readonly statMachEl: HTMLDivElement;
  private readonly statDistEl: HTMLDivElement;
  private readonly controlsEl: HTMLDivElement;
  private readonly actionsEl: HTMLDivElement;
  private readonly primaryBtn: HTMLButtonElement;
  private readonly secondaryBtn: HTMLButtonElement;

  private lastState: GameState | null = null;
  private readonly callbacks: MenuOverlayCallbacks;

  constructor(parent: HTMLElement, callbacks: MenuOverlayCallbacks) {
    this.callbacks = callbacks;

    this.backdrop = document.createElement('div');
    this.backdrop.className = 'overlay-backdrop';

    const card = document.createElement('div');
    card.className = 'overlay-card';

    this.eyebrowEl = document.createElement('div');
    this.eyebrowEl.className = 'overlay-eyebrow';

    this.titleEl = document.createElement('h1');
    this.titleEl.className = 'overlay-title';

    this.subtitleEl = document.createElement('p');
    this.subtitleEl.className = 'overlay-subtitle';

    this.statsEl = document.createElement('div');
    this.statsEl.className = 'overlay-stats';
    const sScore = createStatBox('SCORE');
    const sWave = createStatBox('WAVE');
    const sMach = createStatBox('PEAK MACH');
    const sBest = createStatBox('BEST WAVE');
    this.statScoreEl = sScore.val;
    this.statKillsEl = sWave.val;
    this.statMachEl = sMach.val;
    this.statDistEl = sBest.val;
    this.statsEl.append(sScore.box, sWave.box, sMach.box, sBest.box);

    this.controlsEl = document.createElement('div');
    this.controlsEl.className = 'overlay-controls-grid';
    this.controlsEl.innerHTML =
      '<div><strong>Desktop:</strong> W/S thrust &amp; brake &bull; A/D or Arrows 360&deg; steer (Q/E strafe) &bull; S+A/D BURNOUT drift &bull; Space/LMB fire &bull; Tab / 1-2 / Wheel switch weapon &bull; F quick missile &bull; Shift/RMB boost &bull; Esc/P pause</div>' +
      '<div style="margin-top:4px"><strong>Touch:</strong> Left stick 360&deg; steer &amp; throttle/brake &bull; Tap weapon card to switch &bull; Right pads FIRE, BOOST &amp; DRIFT</div>';

    this.actionsEl = document.createElement('div');
    this.actionsEl.className = 'overlay-actions';

    this.primaryBtn = document.createElement('button');
    this.primaryBtn.type = 'button';
    this.primaryBtn.className = 'btn-primary';

    this.secondaryBtn = document.createElement('button');
    this.secondaryBtn.type = 'button';
    this.secondaryBtn.className = 'btn-secondary';

    this.primaryBtn.addEventListener('click', () => this.handlePrimaryClick());
    this.secondaryBtn.addEventListener('click', () => this.handleSecondaryClick());

    this.actionsEl.append(this.primaryBtn, this.secondaryBtn);
    card.append(
      this.eyebrowEl,
      this.titleEl,
      this.subtitleEl,
      this.statsEl,
      this.controlsEl,
      this.actionsEl,
    );
    this.backdrop.appendChild(card);
    parent.appendChild(this.backdrop);
  }

  public render(snapshot: HudSnapshot): void {
    const state = snapshot.gameState;
    if (state === GameState.Playing) {
      if (this.lastState !== state) {
        this.lastState = state;
        this.backdrop.classList.add('is-hidden');
      }
      return;
    }

    if (this.lastState !== state) {
      this.lastState = state;
      this.backdrop.classList.remove('is-hidden');
      this.applyLayoutForState(state);
    }

    if (state === GameState.GameOver || state === GameState.Paused) {
      this.statScoreEl.textContent = `${snapshot.score}`;
      this.statKillsEl.textContent = `${snapshot.waveNumber}`;
      this.statMachEl.textContent = snapshot.peakMach.toFixed(2);
      this.statDistEl.textContent = `W${snapshot.bestWave} · ${snapshot.bestScore}`;
    }
  }

  public dispose(): void {
    this.backdrop.remove();
  }

  private applyLayoutForState(state: GameState): void {
    if (state === GameState.Menu) {
      this.eyebrowEl.textContent = 'SECTOR 07 // OUTER DUNES';
      this.titleEl.textContent = 'MACH DESERT';
      this.subtitleEl.textContent =
        'Skim sun-baked dunes up to Mach 6 (2,060 m/s), thread canyon arches, and intercept Raider squadrons.';
      this.statsEl.style.display = 'none';
      this.controlsEl.style.display = 'block';
      this.primaryBtn.textContent = 'LAUNCH';
      this.secondaryBtn.style.display = 'none';
    } else if (state === GameState.Paused) {
      this.eyebrowEl.textContent = 'FLIGHT PAUSED';
      this.titleEl.textContent = 'HOLD POSITION';
      this.subtitleEl.textContent = 'Hover thrusters idling above the desert floor.';
      this.statsEl.style.display = 'grid';
      this.controlsEl.style.display = 'block';
      this.primaryBtn.textContent = 'RESUME';
      this.secondaryBtn.textContent = 'RESTART';
      this.secondaryBtn.style.display = 'inline-flex';
    } else if (state === GameState.GameOver) {
      this.eyebrowEl.textContent = 'SHIELDS DEPLETED';
      this.titleEl.textContent = 'CRAFT DOWN';
      this.subtitleEl.textContent =
        'Raider fire overwhelmed the hover-frame. Ready for immediate relaunch.';
      this.statsEl.style.display = 'grid';
      this.controlsEl.style.display = 'none';
      this.primaryBtn.textContent = 'RELAUNCH';
      this.secondaryBtn.textContent = 'MAIN MENU';
      this.secondaryBtn.style.display = 'inline-flex';
    }
  }

  private handlePrimaryClick(): void {
    if (this.lastState === GameState.Paused) {
      this.callbacks.onResume();
    } else {
      this.callbacks.onStart();
    }
  }

  private handleSecondaryClick(): void {
    if (this.lastState === GameState.Paused) {
      this.callbacks.onRestart();
    } else {
      this.callbacks.onMainMenu();
    }
  }
}

function createStatBox(labelText: string): { box: HTMLDivElement; val: HTMLDivElement } {
  const box = document.createElement('div');
  box.className = 'overlay-stat';

  const label = document.createElement('div');
  label.className = 'overlay-stat-label';
  label.textContent = labelText;

  const val = document.createElement('div');
  val.className = 'overlay-stat-val';
  val.textContent = '0';

  box.append(label, val);
  return { box, val };
}
