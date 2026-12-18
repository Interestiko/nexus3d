import { describe, expect, it } from 'vitest';
import { isNexusError, NexusError, toNexusError } from '../../src/core/errors.js';

describe('NexusError', () => {
  it('keeps the code, path, and hint', () => {
    const error = new NexusError('INVALID_OPTION', 'Bad value.', {
      path: 'options.pixelRatio',
      hint: 'Use a number.',
    });

    expect(error).toBeInstanceOf(Error);
    expect(error.name).toBe('NexusError');
    expect(error.code).toBe('INVALID_OPTION');
    expect(error.path).toBe('options.pixelRatio');
    expect(error.hint).toBe('Use a number.');
    expect(error.message).toBe('Bad value.');
  });

  it('serializes to plain JSON', () => {
    const error = new NexusError('INIT_FAILED', 'Failed.', { cause: new Error('inner') });
    const json = error.toJSON();

    expect(json).toEqual({
      name: 'NexusError',
      code: 'INIT_FAILED',
      message: 'Failed.',
      cause: 'inner',
    });
    expect(JSON.parse(JSON.stringify(error))).toEqual(json);
  });

  it('detects Nexus errors', () => {
    expect(isNexusError(new NexusError('DISPOSED', 'x'))).toBe(true);
    expect(isNexusError(new Error('x'))).toBe(false);
    expect(isNexusError(null)).toBe(false);
  });

  it('wraps unknown errors once', () => {
    const cause = new Error('boom');
    const wrapped = toNexusError(cause, 'RENDER_FAILED', 'Render failed.');
    expect(wrapped.code).toBe('RENDER_FAILED');
    expect(wrapped.cause).toBe(cause);

    const again = toNexusError(wrapped, 'INIT_FAILED', 'Other.');
    expect(again).toBe(wrapped);
  });
});
