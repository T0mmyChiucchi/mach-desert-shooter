import { GameState } from '../../domain/entities/Faction.ts';
import type { EventBus } from '../events/EventBus.ts';

const VALID_TRANSITIONS: Record<GameState, readonly GameState[]> = {
  [GameState.Menu]: [GameState.Playing],
  [GameState.Playing]: [GameState.Paused, GameState.GameOver, GameState.Menu],
  [GameState.Paused]: [GameState.Playing, GameState.Menu],
  [GameState.GameOver]: [GameState.Playing, GameState.Menu],
};

export class GameStateMachine {
  private state: GameState = GameState.Menu;
  private readonly eventBus: EventBus;

  constructor(eventBus: EventBus) {
    this.eventBus = eventBus;
  }

  public getState(): GameState {
    return this.state;
  }

  public transition(next: GameState): boolean {
    if (this.state === next) {
      return false;
    }
    const allowed = VALID_TRANSITIONS[this.state];
    if (!allowed.includes(next)) {
      return false;
    }

    const previous = this.state;
    this.state = next;
    this.eventBus.emit({
      type: 'GameStateChanged',
      previous,
      next,
    });
    return true;
  }
}
