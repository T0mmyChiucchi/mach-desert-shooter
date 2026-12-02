export const InputMode = {
  Desktop: 'Desktop',
  Touch: 'Touch',
} as const;
export type InputMode = (typeof InputMode)[keyof typeof InputMode];

export interface InputSnapshot {
  moveX: number;
  moveY: number;
  strafeX: number;
  brake: boolean;
  primaryAction: boolean;
  secondaryAction: boolean;
  interact: boolean;
  pausePressed: boolean;
}

export function createInputSnapshot(): InputSnapshot {
  return {
    moveX: 0,
    moveY: 0,
    strafeX: 0,
    brake: false,
    primaryAction: false,
    secondaryAction: false,
    interact: false,
    pausePressed: false,
  };
}

/**
 * Mode-aware neutral input contract decoupling simulation from keyboard/mouse/touch devices.
 */
export interface IInputPort {
  getInputMode(): InputMode;
  sample(out: InputSnapshot): void;
  dispose(): void;
}
