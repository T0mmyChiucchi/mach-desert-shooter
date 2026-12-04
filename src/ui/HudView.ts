import { GameState } from '../domain/entities/Faction.ts';
import type { CombatCalloutKind } from '../domain/events/DomainEvents.ts';
import type { HudSnapshot } from '../domain/ports/IHudPresenter.ts';
import { InputMode } from '../domain/ports/IInputPort.ts';
import {
  createEnemyChip,
  createFlashOverlay,
  createHudCalloutEl,
  createScorePill,
  createThreatBanner,
  createTwinCannonSvg,
} from './HudIcons.ts';

const HEAT_PIP_COUNT = 6;

/**
 * Minimalist diegetic cockpit HUD:
 * - Top-center frosted WAVE pill with color-coded Fighter / Crawler / Walker counts
 * - Amber STOMP warning triangle + live countdown & distance directly beneath
 * - Compact bottom-left square twin-cannon weapon badge, segmented boost pips, and slim readout
 * - Non-overlapping priority-queued centered callouts + subtle speed-warp/damage flashes
 */
export class HudView {
  private readonly root: HTMLDivElement;
  private readonly waveNumEl: HTMLSpanElement;
  private readonly fighterChipEl: HTMLSpanElement;
  private readonly fighterCountEl: HTMLSpanElement;
  private readonly crawlerChipEl: HTMLSpanElement;
  private readonly crawlerCountEl: HTMLSpanElement;
  private readonly walkerChipEl: HTMLSpanElement;
  private readonly walkerCountEl: HTMLSpanElement;
  private readonly threatBannerEl: HTMLDivElement;
  private readonly threatTextEl: HTMLSpanElement;
  private readonly scoreValEl: HTMLSpanElement;
  private readonly pauseBtn: HTMLButtonElement;

  private readonly weaponBadgeEl: HTMLDivElement;
  private readonly heatPips: HTMLSpanElement[] = [];
  private readonly shieldFillEl: HTMLDivElement;
  private readonly shieldTextEl: HTMLSpanElement;
  private readonly speedReadoutEl: HTMLSpanElement;

  private readonly reticleEl: HTMLDivElement;
  private readonly machCalloutEl: HTMLDivElement;
  private readonly combatCalloutEl: HTMLDivElement;
  private readonly burnoutCalloutEl: HTMLDivElement;

  private readonly damageFlashEl: HTMLDivElement;
  private readonly machFlashEl: HTMLDivElement;
  private readonly speedWarpEl: HTMLDivElement;

  private lastShown = false;
  private lastTouchMode = false;
  private lastMachBreakSeq = 0;
  private lastCalloutSeq = 0;
  private lastCalloutVisible = false;

  constructor(parent: HTMLElement, onPauseClick: () => void) {
    this.speedWarpEl = createFlashOverlay(parent, 'speed-warp');
    this.damageFlashEl = createFlashOverlay(parent, 'damage');
    this.machFlashEl = createFlashOverlay(parent, 'mach');

    this.root = document.createElement('div');
    this.root.className = 'hud-layer is-hidden';

    // Top row: invisible left spacer, centered frosted WAVE pill, top-right score + pause
    const top = document.createElement('div');
    top.className = 'hud-top-minimal';

    const waveStack = document.createElement('div');
    waveStack.className = 'hud-wave-stack';

    const wavePill = document.createElement('div');
    wavePill.className = 'hud-wave-pill';

    this.waveNumEl = document.createElement('span');
    this.waveNumEl.className = 'hud-wave-title hud-value-mono';
    this.waveNumEl.textContent = 'WAVE 1';

    const divider = document.createElement('span');
    divider.className = 'hud-wave-divider';

    const fighterChip = createEnemyChip('fighter');
    this.fighterChipEl = fighterChip.chip;
    this.fighterCountEl = fighterChip.count;

    const crawlerChip = createEnemyChip('crawler');
    this.crawlerChipEl = crawlerChip.chip;
    this.crawlerCountEl = crawlerChip.count;

    const walkerChip = createEnemyChip('walker');
    this.walkerChipEl = walkerChip.chip;
    this.walkerCountEl = walkerChip.count;

    wavePill.append(
      this.waveNumEl,
      divider,
      this.fighterChipEl,
      this.crawlerChipEl,
      this.walkerChipEl,
    );

    const threat = createThreatBanner();
    this.threatBannerEl = threat.banner;
    this.threatTextEl = threat.text;
    waveStack.append(wavePill, this.threatBannerEl);

    const topRight = document.createElement('div');
    topRight.className = 'hud-top-right';

    const score = createScorePill();
    this.scoreValEl = score.value;

    this.pauseBtn = document.createElement('button');
    this.pauseBtn.type = 'button';
    this.pauseBtn.className = 'hud-pause-btn';
    this.pauseBtn.setAttribute('aria-label', 'Pause game');
    this.pauseBtn.textContent = '||';
    this.pauseBtn.addEventListener('click', onPauseClick);

    topRight.append(score.pill, this.pauseBtn);
    top.append(waveStack, topRight);

    // Center reticle & stacked non-overlapping callout layers
    this.reticleEl = createHudCalloutEl('hud-reticle', '');
    this.machCalloutEl = createHudCalloutEl('hud-mach-callout', 'MACH 1');
    this.combatCalloutEl = createHudCalloutEl('hud-combat-callout', '');
    this.burnoutCalloutEl = createHudCalloutEl('hud-burnout-callout', 'BURNOUT');

    // Compact bottom-left weapon & boost badge + subtle shield/speed micro-readout
    const weaponDock = document.createElement('div');
    weaponDock.className = 'hud-weapon-dock';

    const weaponCol = document.createElement('div');
    weaponCol.className = 'hud-weapon-col';

    const pipsRow = document.createElement('div');
    pipsRow.className = 'weapon-heat-pips';
    for (let i = 0; i < HEAT_PIP_COUNT; i++) {
      const pip = document.createElement('span');
      pip.className = 'weapon-pip';
      pipsRow.appendChild(pip);
      this.heatPips.push(pip);
    }

    this.weaponBadgeEl = document.createElement('div');
    this.weaponBadgeEl.className = 'weapon-badge is-ready';
    this.weaponBadgeEl.appendChild(createTwinCannonSvg());
    weaponCol.append(pipsRow, this.weaponBadgeEl);

    const microStats = document.createElement('div');
    microStats.className = 'hud-micro-stats';

    const shieldRow = document.createElement('div');
    shieldRow.className = 'hud-micro-shield-row';
    const shieldTrack = document.createElement('div');
    shieldTrack.className = 'hud-micro-shield-track';
    this.shieldFillEl = document.createElement('div');
    this.shieldFillEl.className = 'hud-micro-shield-fill';
    shieldTrack.appendChild(this.shieldFillEl);
    this.shieldTextEl = document.createElement('span');
    this.shieldTextEl.className = 'hud-micro-shield-pct hud-value-mono';
    this.shieldTextEl.textContent = '100%';
    shieldRow.append(shieldTrack, this.shieldTextEl);

    this.speedReadoutEl = document.createElement('div');
    this.speedReadoutEl.className = 'hud-micro-speed hud-value-mono';
    this.speedReadoutEl.textContent = '0 M/S';

    microStats.append(shieldRow, this.speedReadoutEl);
    weaponDock.append(weaponCol, microStats);

    this.root.append(
      top,
      this.reticleEl,
      this.machCalloutEl,
      this.combatCalloutEl,
      this.burnoutCalloutEl,
      weaponDock,
    );
    parent.appendChild(this.root);
  }

  public render(snapshot: HudSnapshot): void {
    const showHud =
      snapshot.gameState === GameState.Playing || snapshot.gameState === GameState.Paused;
    if (showHud !== this.lastShown) {
      this.lastShown = showHud;
      this.root.classList.toggle('is-hidden', !showHud);
    }

    const isTouch = snapshot.inputMode === InputMode.Touch;
    if (isTouch !== this.lastTouchMode) {
      this.lastTouchMode = isTouch;
      this.root.classList.toggle('is-touch', isTouch);
    }

    this.damageFlashEl.style.opacity = snapshot.damageFlash.toFixed(2);
    this.machFlashEl.style.opacity = (snapshot.machFlash * 0.72).toFixed(2);
    this.speedWarpEl.style.opacity = showHud ? (snapshot.speedWarp * 0.9).toFixed(2) : '0';

    if (!showHud) {
      this.lastMachBreakSeq = 0;
      this.lastCalloutSeq = 0;
      return;
    }

    // Top-center WAVE pill
    this.waveNumEl.textContent = `WAVE ${snapshot.waveNumber}`;
    this.fighterCountEl.textContent = `${snapshot.fightersRemaining}`;
    this.crawlerCountEl.textContent = `${snapshot.crawlersRemaining}`;
    this.walkerCountEl.textContent = `${snapshot.walkersRemaining}`;
    this.fighterChipEl.classList.toggle('is-zero', snapshot.fightersRemaining === 0);
    this.crawlerChipEl.classList.toggle('is-zero', snapshot.crawlersRemaining === 0);
    this.walkerChipEl.classList.toggle('is-zero', snapshot.walkersRemaining === 0);

    // Threat warning triangle
    const warnActive = snapshot.activeWarningType === 'STOMP';
    this.threatBannerEl.classList.toggle('is-hidden', !warnActive);
    if (warnActive) {
      const distLabel =
        snapshot.warningDistanceMeters >= 1000
          ? `${(snapshot.warningDistanceMeters / 1000).toFixed(1)} KM`
          : `${Math.round(snapshot.warningDistanceMeters)} M`;
      this.threatTextEl.textContent = `STOMP · GET CLEAR · ${snapshot.warningCountdownSec.toFixed(1)}s · ${distLabel}`;
    }

    this.scoreValEl.textContent = `${snapshot.score}`;

    // Bottom-left weapon badge & segmented energy/heat pips
    this.weaponBadgeEl.classList.toggle('is-ready', snapshot.weaponReady);
    this.weaponBadgeEl.classList.toggle('is-firing', !snapshot.weaponReady);

    const activePips = Math.round(
      Math.max(0, Math.min(1, 1 - snapshot.boostHeat)) * HEAT_PIP_COUNT,
    );
    for (let i = 0; i < this.heatPips.length; i++) {
      const pip = this.heatPips[i];
      pip.classList.toggle('is-lit', i < activePips);
      pip.classList.toggle('is-boosting', snapshot.isBoosting && i < activePips);
      pip.classList.toggle('is-overheat', snapshot.boostOverheated);
    }

    const shieldRatio = Math.max(0, Math.min(1, snapshot.shield / snapshot.maxShield));
    this.shieldTextEl.textContent = `${Math.round(shieldRatio * 100)}%`;
    this.shieldFillEl.style.transform = `scaleX(${shieldRatio.toFixed(3)})`;
    this.shieldFillEl.classList.toggle('is-low', shieldRatio <= 0.3);

    const speedRounded = Math.round(snapshot.speedMps);
    this.speedReadoutEl.textContent =
      snapshot.machNumber >= 0.85
        ? `${speedRounded} M/S · M${snapshot.machNumber.toFixed(1)}`
        : `${speedRounded} M/S`;

    const isSupersonic = snapshot.machTier >= 1;
    const isHyper = snapshot.machTier >= 2 && snapshot.machTier <= 3;
    const isSolar = snapshot.machTier >= 4;
    this.speedReadoutEl.classList.toggle('is-supersonic', isSupersonic && !isHyper && !isSolar);
    this.speedReadoutEl.classList.toggle('is-hyper', isHyper);
    this.speedReadoutEl.classList.toggle('is-solar', isSolar);
    this.reticleEl.classList.toggle('is-mach', isSupersonic || snapshot.machFlash > 0.1);

    this.machFlashEl.classList.toggle(
      'is-hyper',
      snapshot.machBreakTier >= 2 && snapshot.machBreakTier <= 3,
    );
    this.machFlashEl.classList.toggle('is-solar', snapshot.machBreakTier >= 4);

    if (snapshot.machBreakSeq !== this.lastMachBreakSeq) {
      this.lastMachBreakSeq = snapshot.machBreakSeq;
      if (snapshot.machBreakTier >= 1) {
        this.machCalloutEl.textContent = `MACH ${snapshot.machBreakTier}`;
        this.machCalloutEl.classList.toggle(
          'is-hyper',
          snapshot.machBreakTier >= 2 && snapshot.machBreakTier <= 3,
        );
        this.machCalloutEl.classList.toggle('is-solar', snapshot.machBreakTier >= 4);
        this.machCalloutEl.classList.remove('is-punch');
        void this.machCalloutEl.offsetWidth;
        this.machCalloutEl.classList.add('is-punch');
      }
    }

    const mf = snapshot.machFlash;
    if (mf <= 0.01 || snapshot.machBreakTier < 1) {
      this.machCalloutEl.style.opacity = '0';
      this.machCalloutEl.classList.remove('is-active');
    } else {
      const alpha = mf > 0.88 ? 1 : Math.max(0, Math.min(1, mf / 0.48));
      this.machCalloutEl.style.opacity = alpha.toFixed(2);
      this.machCalloutEl.classList.add('is-active');
    }

    // Combat callout queue display
    const hasCallout = snapshot.calloutText.length > 0 && snapshot.calloutKind !== null;
    if (hasCallout && snapshot.calloutSeq !== this.lastCalloutSeq) {
      this.lastCalloutSeq = snapshot.calloutSeq;
      this.combatCalloutEl.textContent = snapshot.calloutText;
      this.applyCombatCalloutTone(snapshot.calloutKind!);
      this.combatCalloutEl.classList.remove('is-punch');
      void this.combatCalloutEl.offsetWidth;
      this.combatCalloutEl.classList.add('is-punch');
    }
    if (hasCallout !== this.lastCalloutVisible) {
      this.lastCalloutVisible = hasCallout;
      this.combatCalloutEl.classList.toggle('is-active', hasCallout);
    }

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
  }

  public dispose(): void {
    this.speedWarpEl.remove();
    this.damageFlashEl.remove();
    this.machFlashEl.remove();
    this.root.remove();
  }

  private applyCombatCalloutTone(kind: CombatCalloutKind): void {
    this.combatCalloutEl.classList.toggle(
      'is-boss',
      kind === 'WALKER DOWN' || kind === 'HARD KILL',
    );
    this.combatCalloutEl.classList.toggle(
      'is-intercept',
      kind === 'HIGH-SPEED INTERCEPT',
    );
    this.combatCalloutEl.classList.toggle('is-wave', kind === 'WAVE CLEARED');
  }
}
