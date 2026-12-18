import { NexusError } from './errors.js';

/** A resource that can release its GPU or CPU memory. */
export interface Disposable {
  dispose(): void;
}

export interface DisposeReport {
  disposed: number;
  errors: NexusError[];
}

/** Tracks owned resources and disposes each one once. */
export class ResourceRegistry {
  private readonly entries = new Map<Disposable, string>();

  track<T extends Disposable>(resource: T, label = 'resource'): T {
    if (resource === null || typeof resource !== 'object' || typeof resource.dispose !== 'function') {
      throw new NexusError('INVALID_OPTION', `resources.track: ${label} has no dispose() method.`, {
        path: 'resources.track',
        hint: 'Track only objects that own disposable resources.',
      });
    }
    if (!this.entries.has(resource)) {
      this.entries.set(resource, label);
    }
    return resource;
  }

  untrack(resource: Disposable): boolean {
    return this.entries.delete(resource);
  }

  has(resource: Disposable): boolean {
    return this.entries.has(resource);
  }

  get size(): number {
    return this.entries.size;
  }

  labels(): string[] {
    return [...this.entries.values()];
  }

  disposeAll(): DisposeReport {
    const entries = [...this.entries.entries()];
    this.entries.clear();
    const errors: NexusError[] = [];
    let disposed = 0;

    for (const [resource, label] of entries) {
      try {
        resource.dispose();
        disposed += 1;
      } catch (cause) {
        errors.push(
          new NexusError('RESOURCE_DISPOSE_FAILED', `Could not dispose ${label}.`, {
            cause,
            hint: 'Check the resource dispose method for errors.',
          }),
        );
      }
    }

    return { disposed, errors };
  }
}
