import { GameState } from '../domain/entities/Faction.ts';
import type { HudSnapshot } from '../domain/ports/IHudPresenter.ts';

/**
 * Updates minimalist cockpit HUD DOM elements using throttled ~15 Hz HudSnapshot updates.
 */
export class HudView {
  private readonly root: HTMLDivElement;
  private readonly shieldPctEl: HTMLSpanElement;
  private readonly shieldFillEl: HTMLDivElement;
  private readonly scoreValEl: HTMLDivElement;
  private readonly speedValEl: HTMLSpanElement;
  private readonly machBadgeEl: HTMLSpanElement;
  private readonly heatPctEl: HTMLSpanElement;
  private readonly heatFillEl: HTMLDivElement;
  private readonly reticleEl: HTMLDivElement;
  private readonly burnoutCalloutEl: HTMLDivElement;
  private readonly damageFlashEl: HTMLDivElement;
  private readonly machFlashEl: HTMLDivElement;
  private readonly pauseBtn: HTMLButtonElement;

  private lastShown = false;

  constructor(parent: HTMLElement, onPauseClick: () => void) {
    this.damageFlashEl = document.createElement('div');
    this.damageFlashEl.className = 'screen-flash screen-flash--damage';
    parent.appendChild(this.damageFlashEl);

    this.machFlashEl = document.createElement('div');
    this.machFlashEl.className = 'screen-flash screen-flash--mach';
    parent.appendChild(this.machFlashEl);

    this.root = document.createElement('div');
    this.root.className = 'hud-layer is-hidden';

    // Top bar
    const top = document.createElement('div');
    top.className = 'hud-top';

    const shieldCard = document.createElement('div');
    shieldCard.className = 'hud-card';
    const shieldLabel = document.createElement('div');
    shieldLabel.className = 'hud-label';
    const shieldTitle = document.createElement('span');
    shieldTitle.textContent = 'SHIELD';
    this.shieldPctEl = document.createElement('span');
    this.shieldPctEl.className = 'hud-value-mono';
    this.shieldPctEl.textContent = '100%';
    shieldLabel.appendChild(shieldTitle);
    shieldLabel.appendChild(this.shieldPctEl);

    const shieldTrack = document.createElement('div');
    shieldTrack.className = 'hud-bar-track';
    this.shieldFillEl = document.createElement('div');
    this.shieldFillEl.className = 'hud-bar-fill hud-bar-fill--shield';
    shieldTrack.appendChild(this.shieldFillEl);
    shieldCard.appendChild(shieldLabel);
    shieldCard.appendChild(shieldTrack);

    const topRight = document.createElement('div');
    topRight.className = 'hud-top-right';

    const scoreCard = document.createElement('div');
    scoreCard.className = 'hud-card';
    const scoreLabel = document.createElement('div');
    scoreLabel.className = 'hud-label';
    scoreLabel.textContent = 'SCORE';
    this.scoreValEl = document.createElement('div');
    this.scoreValEl.className = 'hud-score-num hud-value-mono';
    this.scoreValEl.textContent = '0';
    scoreCard.appendChild(scoreLabel);
    scoreCard.appendChild(this.scoreValEl);

    this.pauseBtn = document.createElement('button');
    this.pauseBtn.type = 'button';
    this.pauseBtn.className = 'hud-pause-btn';
    this.pauseBtn.setAttribute('aria-label', 'Pause game');
    this.pauseBtn.textContent = '||';
    this.pauseBtn.addEventListener('click', onPauseClick);

    topRight.appendChild(scoreCard);
    topRight.appendChild(this.pauseBtn);
    top.appendChild(shieldCard);
    top.appendChild(topRight);

    // Center reticle & BURNOUT drift callout
    this.reticleEl = document.createElement('div');
    this.reticleEl.className = 'hud-reticle';

    this.burnoutCalloutEl = document.createElement('div');
    this.burnoutCalloutEl.className = 'hud-burnout-callout';
    this.burnoutCalloutEl.textContent = 'BURNOUT';

    // Bottom cockpit telemetry
    const bottom = document.createElement('div');
    bottom.className = 'hud-bottom';

    const telemetry = document.createElement('div');
    telemetry.className = 'hud-card hud-telemetry';

    const speedRow = document.createElement('div');
    speedRow.className = 'hud-speed-row';
    const speedWrap = document.createElement('div');
    this.speedValEl = document.createElement('span');
    this.speedValEl.className = 'hud-speed-readout hud-value-mono';
    this.speedValEl.textContent = '0';
    const unit = document.createElement('span');
    unit.className = 'hud-speed-unit';
    unit.textContent = 'M/S';
    speedWrap.appendChild(this.speedValEl);
    speedWrap.appendChild(unit);

    this.machBadgeEl = document.createElement('span');
    this.machBadgeEl.className = 'hud-mach-badge hud-value-mono';
    this.machBadgeEl.textContent = 'MACH 0.00';
    speedRow.appendChild(speedWrap);
    speedRow.appendChild(this.machBadgeEl);

    const heatLabel = document.createElement('div');
    heatLabel.className = 'hud-label';
    heatLabel.style.marginTop = '6px';
    const heatTitle = document.createElement('span');
    heatTitle.textContent = 'BOOST HEAT';
    this.heatPctEl = document.createElement('span');
    this.heatPctEl.className = 'hud-value-mono';
    this.heatPctEl.textContent = '0%';
    heatLabel.appendChild(heatTitle);
    heatLabel.appendChild(this.heatPctEl);

    const heatTrack = document.createElement('div');
    heatTrack.className = 'hud-bar-track';
    this.heatFillEl = document.createElement('div');
    this.heatFillEl.className = 'hud-bar-fill hud-bar-fill--heat';
    heatTrack.appendChild(this.heatFillEl);

    telemetry.appendChild(speedRow);
    telemetry.appendChild(heatLabel);
    telemetry.appendChild(heatTrack);
    bottom.appendChild(telemetry);

    this.root.appendChild(top);
    this.root.appendChild(this.reticleEl);
    this.root.appendChild(this.burnoutCalloutEl);
    this.root.appendChild(bottom);
    parent.appendChild(this.root);
  }

  public render(snapshot: HudSnapshot): void {
    const showHud =
      snapshot.gameState === GameState.Playing || snapshot.gameState === GameState.Paused;
    if (showHud !== this.lastShown) {
      this.lastShown = showHud;
      this.root.classList.toggle('is-hidden', !showHud);
    }

    this.damageFlashEl.style.opacity = snapshot.damageFlash.toFixed(2);
    this.machFlashEl.style.opacity = snapshot.machFlash.toFixed(2);

    if (!showHud) return;

    const shieldRatio = Math.max(0, Math.min(1, snapshot.shield / snapshot.maxShield));
    this.shieldPctEl.textContent = `${Math.round(shieldRatio * 100)}%`;
    this.shieldFillEl.style.transform = `scaleX(${shieldRatio.toFixed(3)})`;
    this.shieldFillEl.classList.toggle('is-low', shieldRatio <= 0.3);

    this.scoreValEl.textContent = `${snapshot.score}`;
    this.speedValEl.textContent = `${Math.round(snapshot.speedMps)}`;
    this.machBadgeEl.textContent = `MACH ${snapshot.machNumber.toFixed(2)}`;

    const isSupersonic = snapshot.machNumber >= 1.0;
    this.machBadgeEl.classList.toggle('is-supersonic', isSupersonic);
    this.reticleEl.classList.toggle('is-mach', isSupersonic || snapshot.machFlash > 0.1);

    const bf = snapshot.burnoutFlash;
    if (bf <= 0.01) {
      this.burnoutCalloutEl.style.opacity = '0';
      this.burnoutCalloutEl.classList.remove('is-active');
    } else {
      const alpha =
        bf > 0.85
          ? Math.max(0.25, Math.min(1, (1 - bf) / 0.15))
          : bf < 0.35
            ? Math.max(0, Math.min(1, bf / 0.35))
            : 1;
      this.burnoutCalloutEl.style.opacity = alpha.toFixed(2);
      this.burnoutCalloutEl.classList.add('is-active');
    }

    const heatRatio = Math.max(0, Math.min(1, snapshot.boostHeat));
    this.heatPctEl.textContent = snapshot.boostOverheated
      ? 'OVERHEAT'
      : `${Math.round(heatRatio * 100)}%`;
    this.heatFillEl.style.transform = `scaleX(${heatRatio.toFixed(3)})`;
    this.heatFillEl.classList.toggle('is-boosting', snapshot.isBoosting);
    this.heatFillEl.classList.toggle('is-overheat', snapshot.boostOverheated);
  }

  public dispose(): void {
    this.damageFlashEl.remove();
    this.machFlashEl.remove();
    this.root.remove();
  }
}
