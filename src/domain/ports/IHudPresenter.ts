import { GameState } from '../entities/Faction.ts';
import { WeaponMode } from '../entities/WeaponLoadout.ts';
import type { CombatCalloutKind, MachTier } from '../events/DomainEvents.ts';
import { InputMode } from './IInputPort.ts';

export type ThreatWarningType = 'STOMP' | null;

export interface HudSnapshot {
  speedMps: number;
  machNumber: number;
  machTier: MachTier;
  machBreakTier: MachTier;
  machBreakSeq: number;
  speedWarp: number;
  boostHeat: number;
  boostOverheated: boolean;
  isBoosting: boolean;
  isDrifting: boolean;
  isBurnout: boolean;
  isAirborne: boolean;
  weaponReady: boolean;
  weaponCooldownRatio: number;
  activeWeapon: WeaponMode;
  missileCharges: number;
  maxMissileCharges: number;
  missileRechargeProgress: number;
  missileCardFlash: number;
  lockedEnemyId: number | null;
  isMissileLocked: boolean;
  shield: number;
  maxShield: number;
  score: number;
  bestScore: number;
  kills: number;
  peakMach: number;
  distanceKm: number;
  waveNumber: number;
  bestWave: number;
  fightersRemaining: number;
  crawlersRemaining: number;
  walkersRemaining: number;
  activeWarningType: ThreatWarningType;
  warningCountdownSec: number;
  warningDistanceMeters: number;
  calloutSeq: number;
  calloutText: string;
  calloutKind: CombatCalloutKind | null;
  gameState: GameState;
  inputMode: InputMode;
  machFlash: number;
  burnoutFlash: number;
  damageFlash: number;
}

export function createHudSnapshot(): HudSnapshot {
  return {
    speedMps: 0,
    machNumber: 0,
    machTier: 0,
    machBreakTier: 0,
    machBreakSeq: 0,
    speedWarp: 0,
    boostHeat: 0,
    boostOverheated: false,
    isBoosting: false,
    isDrifting: false,
    isBurnout: false,
    isAirborne: false,
    weaponReady: true,
    weaponCooldownRatio: 0,
    activeWeapon: WeaponMode.KineticCannon,
    missileCharges: 4,
    maxMissileCharges: 4,
    missileRechargeProgress: 0,
    missileCardFlash: 0,
    lockedEnemyId: null,
    isMissileLocked: false,
    shield: 100,
    maxShield: 100,
    score: 0,
    bestScore: 0,
    kills: 0,
    peakMach: 0,
    distanceKm: 0,
    waveNumber: 1,
    bestWave: 1,
    fightersRemaining: 0,
    crawlersRemaining: 0,
    walkersRemaining: 0,
    activeWarningType: null,
    warningCountdownSec: 0,
    warningDistanceMeters: 0,
    calloutSeq: 0,
    calloutText: '',
    calloutKind: null,
    gameState: GameState.Menu,
    inputMode: InputMode.Desktop,
    machFlash: 0,
    burnoutFlash: 0,
    damageFlash: 0,
  };
}

export interface IHudPresenter {
  render(snapshot: HudSnapshot): void;
}
