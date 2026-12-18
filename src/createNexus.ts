import type { WebGPURenderer } from 'three/webgpu';
import { resolveCanvas } from './core/canvas.js';
import { toNexusError } from './core/errors.js';
import { createRenderer } from './core/renderer.js';
import type { NexusOptions } from './core/types.js';
import { validateCreateOptions } from './core/validation.js';
import { createNexusInstance } from './Nexus.js';
import type { Nexus } from './Nexus.js';

/**
 * Creates a Nexus3D engine.
 *
 * The promise resolves after the graphics backend is ready. If WebGPU is not
 * available and `backend` is `auto`, the engine uses WebGL2 and reports the
 * fallback through `fallbackReason` and the `backendfallback` event.
 */
export async function createNexus(options: NexusOptions): Promise<Nexus> {
  const resolved = validateCreateOptions(options);
  const canvas = resolveCanvas(resolved.canvas);
  let renderer: WebGPURenderer | null = null;

  try {
    const result = await createRenderer(resolved, canvas);
    renderer = result.renderer;
    return createNexusInstance(
      result.renderer,
      resolved,
      canvas,
      result.backend,
      result.fallbackReason,
      { width: result.width, height: result.height },
    );
  } catch (error) {
    if (renderer !== null) {
      await renderer.dispose().catch(() => undefined);
    }
    throw toNexusError(error, 'INIT_FAILED', 'Nexus3D could not start.', {
      hint: 'Check the canvas and graphics backend.',
    });
  }
}
