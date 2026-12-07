export interface EnqueueOutcome<T> {
  droppedItem: T | null;
  droppedCount: number;
  size: number;
}

/**
 * Bounded FIFO queue that drops the oldest item when at capacity,
 * ensuring edge inference always evaluates the freshest camera capture
 * without stalling the main UI thread.
 */
export class BoundedFrameQueue<T> {
  private readonly items: T[] = [];
  private _droppedCount = 0;

  constructor(private readonly maxCapacity: number) {
    if (!Number.isInteger(maxCapacity) || maxCapacity < 1) {
      throw new Error("BoundedFrameQueue maxCapacity must be a positive integer");
    }
  }

  get capacity(): number {
    return this.maxCapacity;
  }

  get size(): number {
    return this.items.length;
  }

  get droppedCount(): number {
    return this._droppedCount;
  }

  enqueue(item: T): EnqueueOutcome<T> {
    let droppedItem: T | null = null;
    if (this.items.length >= this.maxCapacity) {
      droppedItem = this.items.shift() ?? null;
      this._droppedCount += 1;
    }
    this.items.push(item);
    return {
      droppedItem,
      droppedCount: this._droppedCount,
      size: this.items.length,
    };
  }

  dequeue(): T | undefined {
    return this.items.shift();
  }

  clear(): void {
    this.items.length = 0;
  }
}

