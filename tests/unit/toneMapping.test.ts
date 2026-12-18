import {
  ACESFilmicToneMapping,
  AgXToneMapping,
  NeutralToneMapping,
  NoToneMapping,
} from 'three';
import type { WebGPURenderer } from 'three/webgpu';
import { describe, expect, it } from 'vitest';
import { NexusError } from '../../src/core/errors.js';
import { ToneMappingController } from '../../src/core/toneMapping.js';
import type { ToneMappingMode } from '../../src/core/types.js';

function makeController(
  options: { mode?: ToneMappingMode; exposure?: number; disposed?: () => boolean } = {},
): {
  controller: ToneMappingController;
  renderer: { toneMapping: number; toneMappingExposure: number };
  setDisposed: (value: boolean) => void;
} {
  let disposed = false;
  const renderer = { toneMapping: 0, toneMappingExposure: 1 };
  const controller = new ToneMappingController(
    renderer as unknown as WebGPURenderer,
    options.mode ?? 'aces',
    options.exposure ?? 1,
    () => disposed || (options.disposed?.() ?? false),
  );
  return {
    controller,
    renderer,
    setDisposed: (value) => {
      disposed = value;
    },
  };
}

function expectNexusError(fn: () => unknown, code: string, path?: string): NexusError {
  try {
    fn();
  } catch (error) {
    expect(error).toBeInstanceOf(NexusError);
    const nexusError = error as NexusError;
    expect(nexusError.code).toBe(code);
    if (path !== undefined) expect(nexusError.path).toBe(path);
    expect(nexusError.hint).toBeTruthy();
    return nexusError;
  }
  throw new Error(`Expected a ${code} error.`);
}

describe('ToneMappingController', () => {
  it('starts with the configured mode and exposure and reports copies', () => {
    const { controller, renderer } = makeController({ mode: 'aces', exposure: 1.25 });
    expect(renderer.toneMapping).toBe(ACESFilmicToneMapping);
    expect(renderer.toneMappingExposure).toBe(1.25);
    const state = controller.snapshot();
    expect(state).toEqual({ mode: 'aces', exposure: 1.25 });
    const mutable = state as unknown as { mode: string; exposure: number };
    mutable.mode = 'none';
    mutable.exposure = 9;
    expect(controller.snapshot()).toEqual({ mode: 'aces', exposure: 1.25 });
  });

  it('merges partial configuration updates and maps every mode', () => {
    const { controller, renderer } = makeController();
    expect(controller.configure({ mode: 'agx' })).toBe(controller);
    expect(controller.snapshot()).toEqual({ mode: 'agx', exposure: 1 });
    expect(renderer.toneMapping).toBe(AgXToneMapping);

    controller.configure({ exposure: 2 });
    expect(controller.snapshot()).toEqual({ mode: 'agx', exposure: 2 });
    expect(renderer.toneMappingExposure).toBe(2);
    expect(renderer.toneMapping).toBe(AgXToneMapping);

    controller.configure({ mode: 'neutral', exposure: 0.5 });
    expect(renderer.toneMapping).toBe(NeutralToneMapping);
    expect(renderer.toneMappingExposure).toBe(0.5);
    expect(controller.snapshot()).toEqual({ mode: 'neutral', exposure: 0.5 });

    controller.configure({ mode: 'none' });
    expect(renderer.toneMapping).toBe(NoToneMapping);
    expect(controller.snapshot()).toEqual({ mode: 'none', exposure: 0.5 });

    controller.configure({});
    expect(controller.snapshot()).toEqual({ mode: 'none', exposure: 0.5 });

    controller.configure({ mode: 'aces', exposure: 0.1 });
    expect(renderer.toneMapping).toBe(ACESFilmicToneMapping);
    expect(renderer.toneMappingExposure).toBe(0.1);
    controller.configure({ exposure: 10 });
    expect(controller.snapshot()).toEqual({ mode: 'aces', exposure: 10 });
  });

  it('rejects invalid updates without changing state', () => {
    const { controller, renderer } = makeController({ mode: 'aces', exposure: 1 });
    expectNexusError(() => controller.configure(null as never), 'INVALID_OPTION', 'toneMapping');
    expectNexusError(() => controller.configure(undefined as never), 'INVALID_OPTION', 'toneMapping');
    expectNexusError(() => controller.configure([] as never), 'INVALID_OPTION', 'toneMapping');
    expectNexusError(
      () => controller.configure({ mode: 'reinhard' as never }),
      'INVALID_OPTION',
      'toneMapping.mode',
    );
    expectNexusError(
      () => controller.configure({ exposure: 0 }),
      'INVALID_OPTION',
      'toneMapping.exposure',
    );
    expectNexusError(
      () => controller.configure({ exposure: 11 }),
      'INVALID_OPTION',
      'toneMapping.exposure',
    );
    expectNexusError(
      () => controller.configure({ exposure: Number.NaN }),
      'INVALID_OPTION',
      'toneMapping.exposure',
    );
    expect(controller.snapshot()).toEqual({ mode: 'aces', exposure: 1 });
    expect(renderer.toneMapping).toBe(ACESFilmicToneMapping);
    expect(renderer.toneMappingExposure).toBe(1);
  });

  it('rejects configuration after engine disposal', () => {
    const { controller, setDisposed } = makeController();
    setDisposed(true);
    expectNexusError(() => controller.configure({ mode: 'neutral' }), 'DISPOSED');
    expect(controller.snapshot()).toEqual({ mode: 'aces', exposure: 1 });
    expectNexusError(
      () => makeController({ disposed: () => true }).controller.configure({ exposure: 2 }),
      'DISPOSED',
    );
  });
});
