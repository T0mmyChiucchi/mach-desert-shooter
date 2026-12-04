import { GameState } from '../entities/Faction.ts';
import type { MachTier } from '../events/DomainEvents.ts';
import { InputMode } from './IInputPort.ts';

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
  shield: number;
  maxShield: number;
  score: number;
  kills: number;
  peakMach: number;
  distanceKm: number;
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
    shield: 100,
    maxShield: 100,
    score: 0,
    kills: 0,
    peakMach: 0,
    distanceKm: 0,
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
