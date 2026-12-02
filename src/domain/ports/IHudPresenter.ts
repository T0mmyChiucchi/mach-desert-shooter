import { GameState } from '../entities/Faction.ts';
import { InputMode } from './IInputPort.ts';

export interface HudSnapshot {
  speedMps: number;
  machNumber: number;
  boostHeat: number;
  boostOverheated: boolean;
  isBoosting: boolean;
  shield: number;
  maxShield: number;
  score: number;
  kills: number;
  peakMach: number;
  distanceKm: number;
  gameState: GameState;
  inputMode: InputMode;
  machFlash: number;
  damageFlash: number;
}

export function createHudSnapshot(): HudSnapshot {
  return {
    speedMps: 120,
    machNumber: 120 / 343,
    boostHeat: 0,
    boostOverheated: false,
    isBoosting: false,
    shield: 100,
    maxShield: 100,
    score: 0,
    kills: 0,
    peakMach: 0,
    distanceKm: 0,
    gameState: GameState.Menu,
    inputMode: InputMode.Desktop,
    machFlash: 0,
    damageFlash: 0,
  };
}

export interface IHudPresenter {
  render(snapshot: HudSnapshot): void;
}
