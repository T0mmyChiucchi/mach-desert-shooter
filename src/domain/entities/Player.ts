export const PlayerMode = {
  VehiclePilot: 'VehiclePilot',
  OnFoot: 'OnFoot', // Reserved for Phase-2 disembarking inside POIs
} as const;
export type PlayerMode = (typeof PlayerMode)[keyof typeof PlayerMode];

export interface Player {
  readonly id: string;
  mode: PlayerMode;
  activeVehicleId: string | null;
  score: number;
  kills: number;
  peakMach: number;
  distanceTraveled: number;
}

export function createPlayer(activeVehicleId: string): Player {
  return {
    id: 'player-1',
    mode: PlayerMode.VehiclePilot,
    activeVehicleId,
    score: 0,
    kills: 0,
    peakMach: 0,
    distanceTraveled: 0,
  };
}

export function resetPlayer(player: Player, activeVehicleId: string): void {
  player.mode = PlayerMode.VehiclePilot;
  player.activeVehicleId = activeVehicleId;
  player.score = 0;
  player.kills = 0;
  player.peakMach = 0;
  player.distanceTraveled = 0;
}
