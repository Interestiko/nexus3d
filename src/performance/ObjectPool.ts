import { NexusError } from '../core/errors.js';
import { createId } from '../core/ids.js';
import { invalid, readNumber } from '../core/readers.js';
import type { NexusPool, PoolSnapshot } from './types.js';
import type { ResolvedPoolOptions } from './validation.js';

/** Reusable object pool with a bounded free list. */
export class ObjectPool<T> implements NexusPool<T> {
  readonly id: string;
  readonly name: string;
  readonly maxSize: number;
  private readonly createItem: () => T;
  private readonly resetItem: ((item: T) => void) | undefined;
  private readonly itemBytes: number;
  private readonly freeItems: T[] = [];
  private readonly freeSet = new Set<T>();
  private readonly inUseSet = new Set<T>();
  private readonly onDispose: (pool: ObjectPool<T>) => void;
  private inUseCount = 0;
  private createdCount = 0;
  private acquiredCount = 0;
  private releasedCount = 0;
  private reusedCount = 0;
  private droppedCount = 0;
  private trimmedCount = 0;
  private disposedFlag = false;

  constructor(options: ResolvedPoolOptions<T>, onDispose: (pool: ObjectPool<T>) => void) {
    this.id = createId('pool');
    this.name = options.name ?? this.id;
    this.maxSize = options.maxSize;
    this.createItem = options.create;
    this.resetItem = options.reset;
    this.itemBytes = options.itemBytes;
    this.onDispose = onDispose;
    for (let index = 0; index < options.initialSize; index += 1) {
      const item = this.createItem();
      this.freeItems.push(item);
      this.freeSet.add(item);
      this.createdCount += 1;
    }
  }

  get available(): number {
    return this.freeItems.length;
  }

  get inUse(): number {
    return this.inUseCount;
  }

  get created(): number {
    return this.createdCount;
  }

  get acquired(): number {
    return this.acquiredCount;
  }

  get released(): number {
    return this.releasedCount;
  }

  get reused(): number {
    return this.reusedCount;
  }

  get dropped(): number {
    return this.droppedCount;
  }

  get trimmed(): number {
    return this.trimmedCount;
  }

  get bytes(): number {
    return this.freeItems.length * this.itemBytes;
  }

  get disposed(): boolean {
    return this.disposedFlag;
  }

  acquire(): T {
    this.assertAlive();
    this.acquiredCount += 1;
    this.inUseCount += 1;
    const item = this.freeItems.pop();
    if (item !== undefined) {
      this.freeSet.delete(item);
      this.inUseSet.add(item);
      this.reusedCount += 1;
      return item;
    }
    this.createdCount += 1;
    const created = this.createItem();
    this.inUseSet.add(created);
    return created;
  }

  release(item: T): void {
    this.assertAlive();
    if (this.freeSet.has(item)) {
      throw invalid(
        'pool.release',
        'pool.release received an item that is already in the free list.',
        'Release each acquired item once.',
      );
    }
    if (!this.inUseSet.has(item)) {
      throw invalid(
        'pool.release',
        'pool.release received an item that is not acquired from this pool.',
        'Release each acquired item once.',
      );
    }
    this.inUseSet.delete(item);
    this.releasedCount += 1;
    this.inUseCount -= 1;
    if (this.freeItems.length >= this.maxSize) {
      this.droppedCount += 1;
      return;
    }
    this.resetItem?.(item);
    this.freeItems.push(item);
    this.freeSet.add(item);
  }

  trim(targetFree = 0): number {
    this.assertAlive();
    const target = readNumber(targetFree, 'pool.trim.targetFree', {
      min: 0,
      integer: true,
    });
    let removed = 0;
    while (this.freeItems.length > target) {
      const item = this.freeItems.pop();
      if (item !== undefined) this.freeSet.delete(item);
      removed += 1;
    }
    this.trimmedCount += removed;
    return removed;
  }

  clear(): void {
    this.trim(0);
  }

  snapshot(): PoolSnapshot {
    return {
      id: this.id,
      name: this.name,
      maxSize: this.maxSize,
      available: this.freeItems.length,
      inUse: this.inUseCount,
      created: this.createdCount,
      acquired: this.acquiredCount,
      released: this.releasedCount,
      reused: this.reusedCount,
      dropped: this.droppedCount,
      trimmed: this.trimmedCount,
      bytes: this.bytes,
      disposed: this.disposedFlag,
    };
  }

  dispose(): void {
    if (this.disposedFlag) return;
    this.disposedFlag = true;
    this.freeItems.length = 0;
    this.freeSet.clear();
    this.inUseSet.clear();
    this.onDispose(this);
  }

  private assertAlive(): void {
    if (this.disposedFlag) {
      throw new NexusError('DISPOSED', `Pool "${this.name}" is disposed.`, {
        hint: 'Create a new pool with nx.performance.pools.create().',
      });
    }
  }
}
