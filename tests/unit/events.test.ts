import { describe, expect, it, vi } from 'vitest';
import { EventEmitter } from '../../src/core/events.js';
import { NexusError } from '../../src/core/errors.js';

interface TestEvents {
  ping: { value: number };
  done: undefined;
}

describe('EventEmitter', () => {
  it('calls listeners in order with the payload', () => {
    const emitter = new EventEmitter<TestEvents>();
    const calls: number[] = [];
    emitter.on('ping', ({ value }) => calls.push(value));
    emitter.on('ping', ({ value }) => calls.push(value * 10));

    emitter.emit('ping', { value: 2 });

    expect(calls).toEqual([2, 20]);
  });

  it('returns an unsubscribe function', () => {
    const emitter = new EventEmitter<TestEvents>();
    const listener = vi.fn();
    const unsubscribe = emitter.on('ping', listener);

    emitter.emit('ping', { value: 1 });
    unsubscribe();
    emitter.emit('ping', { value: 2 });

    expect(listener).toHaveBeenCalledTimes(1);
    expect(emitter.listenerCount('ping')).toBe(0);
  });

  it('removes once listeners after the first call', () => {
    const emitter = new EventEmitter<TestEvents>();
    const listener = vi.fn();
    emitter.once('done', listener);

    emitter.emit('done', undefined);
    emitter.emit('done', undefined);

    expect(listener).toHaveBeenCalledTimes(1);
  });

  it('keeps other listeners when one unsubscribes during emit', () => {
    const emitter = new EventEmitter<TestEvents>();
    const second = vi.fn();
    emitter.on('ping', () => {
      emitter.off('ping', second);
    });
    emitter.on('ping', second);

    emitter.emit('ping', { value: 1 });
    emitter.emit('ping', { value: 2 });

    expect(second).toHaveBeenCalledTimes(1);
  });

  it('rejects non-function listeners', () => {
    const emitter = new EventEmitter<TestEvents>();
    expect(() => emitter.on('ping', null as unknown as () => void)).toThrow(NexusError);
    expect(() => emitter.once('done', 'nope' as unknown as () => void)).toThrow(NexusError);
    try {
      emitter.once('done', null as unknown as () => void);
    } catch (error) {
      expect(error).toBeInstanceOf(NexusError);
      const nexusError = error as NexusError;
      expect(nexusError.code).toBe('INVALID_OPTION');
      expect(nexusError.path).toBe('events.done');
      expect(nexusError.hint).toBeTruthy();
    }
    expect(emitter.listenerCount('done')).toBe(0);
  });

  it('ignores emit without listeners', () => {
    const emitter = new EventEmitter<TestEvents>();
    expect(() => emitter.emit('ping', { value: 1 })).not.toThrow();
  });
});
