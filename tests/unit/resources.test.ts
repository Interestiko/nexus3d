import { describe, expect, it } from 'vitest';
import { ResourceRegistry } from '../../src/core/resources.js';
import { NexusError } from '../../src/core/errors.js';

function fakeResource(): { dispose: () => void; calls: number } {
  const resource = {
    calls: 0,
    dispose: () => {
      resource.calls += 1;
    },
  };
  return resource;
}

describe('ResourceRegistry', () => {
  it('tracks each resource once', () => {
    const registry = new ResourceRegistry();
    const resource = fakeResource();

    registry.track(resource, 'mesh');
    registry.track(resource, 'mesh again');

    expect(registry.size).toBe(1);
    expect(registry.labels()).toEqual(['mesh']);
    expect(registry.has(resource)).toBe(true);
  });

  it('disposes every resource once', () => {
    const registry = new ResourceRegistry();
    const first = fakeResource();
    const second = fakeResource();
    registry.track(first, 'first');
    registry.track(second, 'second');

    const report = registry.disposeAll();

    expect(report.disposed).toBe(2);
    expect(report.errors).toEqual([]);
    expect(first.calls).toBe(1);
    expect(second.calls).toBe(1);
    expect(registry.size).toBe(0);

    registry.disposeAll();
    expect(first.calls).toBe(1);
  });

  it('collects dispose errors and keeps going', () => {
    const registry = new ResourceRegistry();
    const broken = {
      dispose: () => {
        throw new Error('nope');
      },
    };
    const healthy = fakeResource();
    registry.track(broken, 'broken');
    registry.track(healthy, 'healthy');

    const report = registry.disposeAll();

    expect(report.disposed).toBe(1);
    expect(report.errors).toHaveLength(1);
    expect(report.errors[0]).toBeInstanceOf(NexusError);
    expect(report.errors[0]?.code).toBe('RESOURCE_DISPOSE_FAILED');
    expect(healthy.calls).toBe(1);
  });

  it('untracks resources', () => {
    const registry = new ResourceRegistry();
    const resource = fakeResource();
    registry.track(resource);

    expect(registry.untrack(resource)).toBe(true);
    expect(registry.untrack(resource)).toBe(false);
    expect(registry.size).toBe(0);
  });

  it('rejects objects without dispose', () => {
    const registry = new ResourceRegistry();
    expect(() => registry.track({} as unknown as { dispose: () => void })).toThrow(NexusError);
  });
});
