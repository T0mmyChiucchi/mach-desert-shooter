import type {
  DomainEvent,
  DomainEventListener,
  DomainEventOf,
  DomainEventType,
} from '../../domain/events/DomainEvents.ts';

type ListenerFn = (event: DomainEvent) => void;

/**
 * Synchronous typed EventBus for discrete gameplay events.
 * Zero per-frame heap allocations during dispatch.
 */
export class EventBus {
  private readonly listeners = new Map<DomainEventType, ListenerFn[]>();

  public on<T extends DomainEventType>(
    type: T,
    listener: DomainEventListener<T>,
  ): () => void {
    let list = this.listeners.get(type);
    if (list === undefined) {
      list = [];
      this.listeners.set(type, list);
    }

    const wrapped = listener as ListenerFn;
    list.push(wrapped);

    return () => {
      const current = this.listeners.get(type);
      if (current === undefined) return;
      const idx = current.indexOf(wrapped);
      if (idx !== -1) {
        current.splice(idx, 1);
      }
    };
  }

  public emit<T extends DomainEventType>(event: DomainEventOf<T>): void {
    const list = this.listeners.get(event.type);
    if (list === undefined) return;

    for (let i = 0; i < list.length; i++) {
      list[i](event);
    }
  }

  public clear(): void {
    this.listeners.clear();
  }
}
