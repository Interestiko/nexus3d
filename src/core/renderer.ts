import { WebGPURenderer } from 'three/webgpu';
import { getCanvasSize } from './canvas.js';
import { NexusError } from './errors.js';
import { TONE_MAPPING_VALUES } from './toneMapping.js';
import type { Backend, ResolvedNexusOptions } from './types.js';

export interface RendererResult {
  renderer: WebGPURenderer;
  backend: Backend;
  fallbackReason: string | null;
  width: number;
  height: number;
}

function hasWebGPU(): boolean {
  if (typeof navigator === 'undefined') return false;
  return 'gpu' in navigator && Boolean((navigator as Navigator & { gpu?: unknown }).gpu);
}

/** Creates and initializes the single renderer used by the engine. */
export async function createRenderer(
  options: ResolvedNexusOptions,
  canvas: HTMLCanvasElement,
): Promise<RendererResult> {
  const { width, height } = getCanvasSize(canvas);
  const webgpuAvailable = hasWebGPU();

  const renderer = new WebGPURenderer({
    canvas,
    antialias: options.antialias,
    alpha: false,
    forceWebGL: options.backend === 'webgl2',
    trackTimestamp: options.gpuTiming,
  });

  renderer.setPixelRatio(options.pixelRatio);
  renderer.setSize(width, height, false);
  renderer.toneMapping = TONE_MAPPING_VALUES[options.toneMapping];
  renderer.toneMappingExposure = options.exposure;
  renderer.shadowMap.enabled = options.shadows;

  try {
    await renderer.init();
  } catch (cause) {
    await renderer.dispose().catch(() => undefined);
    throw new NexusError('INIT_FAILED', 'The renderer could not start.', {
      cause,
      hint: 'Check that this browser supports WebGPU or WebGL2.',
    });
  }

  const backendInfo = renderer.backend as unknown as {
    isWebGPUBackend?: boolean;
    isWebGLBackend?: boolean;
  };
  const backend: Backend | null = backendInfo.isWebGPUBackend
    ? 'webgpu'
    : backendInfo.isWebGLBackend
      ? 'webgl2'
      : null;

  if (backend === null) {
    await renderer.dispose().catch(() => undefined);
    throw new NexusError('INIT_FAILED', 'No supported graphics backend was found.', {
      hint: 'Use a browser with WebGPU or WebGL2 support.',
    });
  }

  let fallbackReason: string | null = null;
  if (backend === 'webgl2' && options.backend === 'auto') {
    fallbackReason = webgpuAvailable
      ? 'WebGPU could not start. Nexus3D is using WebGL2.'
      : 'WebGPU is not available. Nexus3D is using WebGL2.';
  }

  return { renderer, backend, fallbackReason, width, height };
}
