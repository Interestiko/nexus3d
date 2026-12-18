import {
  ACESFilmicToneMapping,
  AgXToneMapping,
  NeutralToneMapping,
  NoToneMapping,
} from 'three';
import type { ToneMapping } from 'three';
import type { WebGPURenderer } from 'three/webgpu';
import { NexusError } from './errors.js';
import { assertRecord, readEnum, readNumber } from './readers.js';
import type {
  ToneMappingApi,
  ToneMappingMode,
  ToneMappingOptions,
  ToneMappingState,
} from './types.js';

export const TONE_MAPPING_MODES: readonly ToneMappingMode[] = ['aces', 'agx', 'neutral', 'none'];

export const TONE_MAPPING_VALUES: Record<ToneMappingMode, ToneMapping> = {
  aces: ACESFilmicToneMapping,
  agx: AgXToneMapping,
  neutral: NeutralToneMapping,
  none: NoToneMapping,
};

/** @internal Validates a partial tone mapping update against a base state. */
export function resolveToneMappingOptions(
  value: unknown,
  path: string,
  base: ToneMappingState,
): ToneMappingState {
  const record = assertRecord(value, path);
  const mode =
    record.mode === undefined
      ? base.mode
      : readEnum<ToneMappingMode>(record.mode, `${path}.mode`, TONE_MAPPING_MODES, base.mode);
  const exposure = readNumber(record.exposure, `${path}.exposure`, {
    fallback: base.exposure,
    min: 0.1,
    max: 10,
  });
  return { mode, exposure };
}

/** Runtime tone mapping controls at `nx.toneMapping`. */
export class ToneMappingController implements ToneMappingApi {
  private readonly renderer: WebGPURenderer;
  private readonly isDisposed: () => boolean;
  private mode: ToneMappingMode;
  private exposure: number;

  constructor(
    renderer: WebGPURenderer,
    mode: ToneMappingMode,
    exposure: number,
    isDisposed: () => boolean,
  ) {
    this.renderer = renderer;
    this.isDisposed = isDisposed;
    this.mode = mode;
    this.exposure = exposure;
    this.renderer.toneMapping = TONE_MAPPING_VALUES[mode];
    this.renderer.toneMappingExposure = exposure;
  }

  snapshot(): ToneMappingState {
    return { mode: this.mode, exposure: this.exposure };
  }

  configure(options: ToneMappingOptions): this {
    if (this.isDisposed()) {
      throw new NexusError('DISPOSED', 'This Nexus3D instance is disposed.', {
        hint: 'Create a new instance with createNexus().',
      });
    }
    const resolved = resolveToneMappingOptions(options, 'toneMapping', {
      mode: this.mode,
      exposure: this.exposure,
    });
    const mode = resolved.mode;
    const exposure = resolved.exposure;
    this.mode = mode;
    this.exposure = exposure;
    this.renderer.toneMapping = TONE_MAPPING_VALUES[mode];
    this.renderer.toneMappingExposure = exposure;
    return this;
  }
}
