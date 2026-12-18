import { validateDecoderPathOption } from '../assets/validation.js';
import { resolvePerformanceOptions } from '../performance/validation.js';
import { resolvePipelineOptions } from '../pipeline/validation.js';
import { TONE_MAPPING_MODES } from './toneMapping.js';
import {
  assertRecord,
  invalid,
  readBoolean,
  readEnum,
  readNumber,
  readOptionalFunction,
} from './readers.js';
import type { NexusError } from './errors.js';
import type {
  BackendPreference,
  NexusOptions,
  ResolvedNexusOptions,
  ToneMappingMode,
} from './types.js';

export {
  assertRecord,
  invalid,
  readBoolean,
  readColor,
  readEnum,
  readNumber,
  readOptionalEnum,
  readOptionalFunction,
  readOptionalString,
  readString,
  readVec3,
} from './readers.js';
export type { NumberRules } from './readers.js';

/** Validates and fills defaults for {@link NexusOptions}. */
export function validateCreateOptions(options: NexusOptions): ResolvedNexusOptions {
  const record = assertRecord(options, 'options');
  const canvas = record.canvas;
  const isCanvas =
    typeof HTMLCanvasElement !== 'undefined' && canvas instanceof HTMLCanvasElement;
  if (typeof canvas !== 'string' && !isCanvas) {
    throw invalid(
      'options.canvas',
      'options.canvas must be a canvas element or a CSS selector.',
      'Pass a canvas element or a selector such as "#app".',
    );
  }
  if (typeof canvas === 'string' && canvas.trim().length === 0) {
    throw invalid('options.canvas', 'options.canvas must not be empty.', 'Pass a valid CSS selector.');
  }

  const backend = readEnum<BackendPreference>(
    record.backend,
    'options.backend',
    ['auto', 'webgl2'],
    'auto',
  );
  const defaultPixelRatio =
    typeof window !== 'undefined' ? Math.min(window.devicePixelRatio || 1, 2) : 1;

  return {
    canvas: canvas as HTMLCanvasElement | string,
    backend,
    autoResize: readBoolean(record.autoResize, 'options.autoResize', true),
    pixelRatio: readNumber(record.pixelRatio, 'options.pixelRatio', {
      fallback: defaultPixelRatio,
      min: 0.25,
      max: 4,
    }),
    antialias: readBoolean(record.antialias, 'options.antialias', true),
    shadows: readBoolean(record.shadows, 'options.shadows', true),
    toneMapping: readEnum<ToneMappingMode>(
      record.toneMapping,
      'options.toneMapping',
      TONE_MAPPING_MODES,
      'aces',
    ),
    exposure: readNumber(record.exposure, 'options.exposure', {
      fallback: 1,
      min: 0.1,
      max: 10,
    }),
    pipeline: resolvePipelineOptions(record.pipeline, 'options.pipeline'),
    performance: resolvePerformanceOptions(record.performance, 'options.performance'),
    gpuTiming: readBoolean(record.gpuTiming, 'options.gpuTiming', false),
    decoderPath: validateDecoderPathOption(record.decoderPath, 'options.decoderPath'),
    onError: readOptionalFunction<(error: NexusError) => void>(record.onError, 'options.onError'),
  };
}
