import { NexusError } from '../core/errors.js';
import { ObjectPool } from './ObjectPool.js';
import type { NexusPool, PoolManagerApi, PoolManagerSnapshot, PoolOptions } from './types.js';
import { resolvePoolOptions } from './validation.js';

/** Owns object pools created through `nx.performance.pools`. */
export class PoolManager implements PoolManagerApi {
  private readonly isEngineDisposed: () => boolean;
  private readonly items: ObjectPool<unknown>[] = [];
  private disposedFlag = false;

  constructor(isEngineDisposed: () => boolean) {
    this.isEngineDisposed = isEngineDisposed;
  }

  create<T>(options: PoolOptions<T>): NexusPool<T> {
    this.assertAlive();
    const resolved = resolvePoolOptions<T>(options);
    const pool = new ObjectPool<T>(resolved, (disposed) => {
      const index = this.items.indexOf(disposed as unknown as ObjectPool<unknown>);
      if (index >= 0) this.items.splice(index, 1);
    });
    this.items.push(pool as unknown as ObjectPool<unknown>);
    return pool;
  }

  list(): readonly NexusPool<unknown>[] {
    return this.items.slice() as unknown as NexusPool<unknown>[];
  }

  snapshot(): PoolManagerSnapshot {
    let available = 0;
    let inUse = 0;
    let created = 0;
    let acquired = 0;
    let released = 0;
    let reused = 0;
    let trimmed = 0;
    let bytes = 0;
    for (const pool of this.items) {
      available += pool.available;
      inUse += pool.inUse;
      created += pool.created;
      acquired += pool.acquired;
      released += pool.released;
      reused += pool.reused;
      trimmed += pool.trimmed;
      bytes += pool.bytes;
    }
    return {
      pools: this.items.length,
      available,
      inUse,
      created,
      acquired,
      released,
      reused,
      trimmed,
      bytes,
    };
  }

  trimAll(): number {
    this.assertAlive();
    let freed = 0;
    for (const pool of this.items) {
      const before = pool.bytes;
      pool.clear();
      freed += Math.max(0, before - pool.bytes);
    }
    return freed;
  }

  /** @internal Disposes every pool and reports failures. */
  disposeAll(): NexusError[] {
    if (this.disposedFlag) return [];
    this.disposedFlag = true;
    const errors: NexusError[] = [];
    for (const pool of [...this.items]) {
      try {
        pool.dispose();
      } catch (cause) {
        errors.push(
          new NexusError('RESOURCE_DISPOSE_FAILED', `Pool "${pool.name}" could not be disposed.`, {
            cause,
            hint: 'Check the pool state for errors.',
          }),
        );
      }
    }
    this.items.length = 0;
    return errors;
  }

  private assertAlive(): void {
    if (this.disposedFlag || this.isEngineDisposed()) {
      throw new NexusError('DISPOSED', 'This Nexus3D instance is disposed.', {
        hint: 'Create a new instance with createNexus().',
      });
    }
  }
}
