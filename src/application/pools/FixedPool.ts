export interface Poolable {
  active: boolean;
}

/**
 * Fixed-capacity pre-allocated object pool to ensure zero runtime heap allocations.
 */
export class FixedPool<T extends Poolable> {
  public readonly items: readonly T[];
  private cursor = 0;

  constructor(capacity: number, factory: (index: number) => T) {
    const allocated: T[] = new Array<T>(capacity);
    for (let i = 0; i < capacity; i++) {
      allocated[i] = factory(i);
    }
    this.items = allocated;
  }

  public acquire(): T | null {
    const len = this.items.length;
    for (let offset = 0; offset < len; offset++) {
      const idx = (this.cursor + offset) % len;
      const item = this.items[idx];
      if (!item.active) {
        item.active = true;
        this.cursor = (idx + 1) % len;
        return item;
      }
    }
    return null;
  }

  public countActive(): number {
    let count = 0;
    for (let i = 0; i < this.items.length; i++) {
      if (this.items[i].active) count++;
    }
    return count;
  }

  public resetAll(): void {
    this.cursor = 0;
    for (let i = 0; i < this.items.length; i++) {
      this.items[i].active = false;
    }
  }
}
