import { WeaponMode } from '../domain/entities/WeaponLoadout.ts';
import { clamp } from '../domain/math/Vec3.ts';
import type { HudSnapshot } from '../domain/ports/IHudPresenter.ts';
import { createHomingMissileSvg, createTwinCannonSvg } from './HudIcons.ts';

const MISSILE_PIP_COUNT = 4;

interface ChargePipSlot {
  readonly pip: HTMLSpanElement;
  readonly fill: HTMLSpanElement;
}

/**
 * Bottom-left dual weapon card with 4 cyan segmented missile charge pips, tappable
 * Cannon/Missile toggle button, and compact side telemetry (shield, boost reserve, speed).
 */
export class WeaponDockWidget {
  private readonly dockEl: HTMLDivElement;
  private readonly weaponBadgeBtn: HTMLButtonElement;
  private readonly chargePips: ChargePipSlot[] = [];
  private readonly shieldFillEl: HTMLDivElement;
  private readonly shieldTextEl: HTMLSpanElement;
  private readonly boostFillEl: HTMLDivElement;
  private readonly speedReadoutEl: HTMLSpanElement;
  private readonly onBadgePointerDownBound: (e: PointerEvent) => void;

  constructor(parent: HTMLElement, onSwitchWeapon: () => void) {
    this.dockEl = document.createElement('div');
    this.dockEl.className = 'hud-weapon-dock';

    const weaponCol = document.createElement('div');
    weaponCol.className = 'hud-weapon-col';

    const pipsRow = document.createElement('div');
    pipsRow.className = 'weapon-charge-pips';
    for (let i = 0; i < MISSILE_PIP_COUNT; i++) {
      const pip = document.createElement('span');
      pip.className = 'weapon-charge-pip is-full';
      const fill = document.createElement('span');
      fill.className = 'weapon-charge-pip-fill';
      pip.appendChild(fill);
      pipsRow.appendChild(pip);
      this.chargePips.push({ pip, fill });
    }

    this.weaponBadgeBtn = document.createElement('button');
    this.weaponBadgeBtn.type = 'button';
    this.weaponBadgeBtn.tabIndex = -1;
    this.weaponBadgeBtn.className = 'weapon-badge is-cannon is-ready';
    this.weaponBadgeBtn.setAttribute('aria-label', 'Switch weapon loadout');
    this.weaponBadgeBtn.append(createTwinCannonSvg(), createHomingMissileSvg());

    this.onBadgePointerDownBound = (e: PointerEvent) => {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      e.preventDefault();
      onSwitchWeapon();
    };
    this.weaponBadgeBtn.addEventListener('pointerdown', this.onBadgePointerDownBound);

    weaponCol.append(pipsRow, this.weaponBadgeBtn);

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

    const boostTrack = document.createElement('div');
    boostTrack.className = 'hud-micro-boost-track';
    this.boostFillEl = document.createElement('div');
    this.boostFillEl.className = 'hud-micro-boost-fill';
    boostTrack.appendChild(this.boostFillEl);

    this.speedReadoutEl = document.createElement('div');
    this.speedReadoutEl.className = 'hud-micro-speed hud-value-mono';
    this.speedReadoutEl.textContent = '0 M/S';

    microStats.append(shieldRow, boostTrack, this.speedReadoutEl);
    this.dockEl.append(weaponCol, microStats);
    parent.appendChild(this.dockEl);
  }

  public render(snapshot: HudSnapshot): void {
    const isMissile = snapshot.activeWeapon === WeaponMode.HomingMissile;
    const isFlash = snapshot.missileCardFlash > 0.05;

    this.weaponBadgeBtn.classList.toggle('is-missile', isMissile || isFlash);
    this.weaponBadgeBtn.classList.toggle('is-cannon', !isMissile && !isFlash);
    this.weaponBadgeBtn.classList.toggle('is-ready', !isMissile && snapshot.weaponReady);
    this.weaponBadgeBtn.classList.toggle('is-firing', !isMissile && !snapshot.weaponReady);
    this.weaponBadgeBtn.classList.toggle(
      'is-locked',
      isMissile && snapshot.isMissileLocked && snapshot.missileCharges > 0,
    );
    this.weaponBadgeBtn.classList.toggle(
      'is-empty',
      isMissile && snapshot.missileCharges <= 0,
    );
    this.weaponBadgeBtn.classList.toggle('is-flash', isFlash);

    for (let i = 0; i < this.chargePips.length; i++) {
      const slot = this.chargePips[i];
      if (i < snapshot.missileCharges) {
        slot.pip.classList.add('is-full');
        slot.pip.classList.remove('is-charging');
        slot.fill.style.transform = 'scaleX(1)';
      } else if (
        i === snapshot.missileCharges &&
        snapshot.missileCharges < snapshot.maxMissileCharges
      ) {
        const prog = clamp(snapshot.missileRechargeProgress, 0, 1);
        slot.pip.classList.remove('is-full');
        slot.pip.classList.toggle('is-charging', prog > 0.01);
        slot.fill.style.transform = `scaleX(${prog.toFixed(3)})`;
      } else {
        slot.pip.classList.remove('is-full', 'is-charging');
        slot.fill.style.transform = 'scaleX(0)';
      }
    }

    const shieldRatio = clamp(snapshot.shield / snapshot.maxShield, 0, 1);
    this.shieldTextEl.textContent = `${Math.round(shieldRatio * 100)}%`;
    this.shieldFillEl.style.transform = `scaleX(${shieldRatio.toFixed(3)})`;
    this.shieldFillEl.classList.toggle('is-low', shieldRatio <= 0.3);

    const boostReserve = clamp(1 - snapshot.boostHeat, 0, 1);
    this.boostFillEl.style.transform = `scaleX(${boostReserve.toFixed(3)})`;
    this.boostFillEl.classList.toggle('is-boosting', snapshot.isBoosting);
    this.boostFillEl.classList.toggle('is-overheat', snapshot.boostOverheated);

    const speedRounded = Math.round(snapshot.speedMps);
    this.speedReadoutEl.textContent =
      snapshot.machNumber >= 0.85
        ? `${speedRounded} M/S · M${snapshot.machNumber.toFixed(1)}`
        : `${speedRounded} M/S`;

    const isSupersonic = snapshot.machTier >= 1;
    const isHyper = snapshot.machTier >= 2 && snapshot.machTier <= 3;
    const isSolar = snapshot.machTier >= 4;
    this.speedReadoutEl.classList.toggle(
      'is-supersonic',
      isSupersonic && !isHyper && !isSolar,
    );
    this.speedReadoutEl.classList.toggle('is-hyper', isHyper);
    this.speedReadoutEl.classList.toggle('is-solar', isSolar);
  }

  public dispose(): void {
    this.weaponBadgeBtn.removeEventListener('pointerdown', this.onBadgePointerDownBound);
    this.dockEl.remove();
  }
}
