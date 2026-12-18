import { createNexus } from '../src/index.js';
import type { Nexus } from '../src/index.js';

interface Phase4Lab {
  nexus: Nexus;
  ready: boolean;
  backend: string;
  giSupported: boolean;
}

declare global {
  interface Window {
    __phase4Lab?: Phase4Lab;
    __phase4LabError?: string;
  }
}

async function main(): Promise<void> {
  const canvas = document.querySelector<HTMLCanvasElement>('#scene');
  if (canvas === null) throw new Error('Missing #scene canvas');
  const params = new URLSearchParams(window.location.search);
  const backend = params.get('backend') === 'webgl2' ? 'webgl2' : 'auto';
  const nexus = await createNexus({
    canvas,
    backend,
    antialias: false,
    shadows: true,
    toneMapping: 'aces',
    exposure: 1,
  });

  let giSupported = true;
  const renderer = (nexus as unknown as { renderer?: { backend?: { isWebGPUBackend?: boolean }; hasFeature?: (name: string) => boolean } }).renderer;
  if (renderer?.backend?.isWebGPUBackend === true) {
    try {
      giSupported = renderer.hasFeature?.('rg11b10ufloat-renderable') ?? false;
    } catch {
      giSupported = false;
    }
  }

  window.__phase4Lab = {
    nexus,
    ready: true,
    backend: nexus.backend,
    giSupported,
  };
}

void main().catch((error: unknown) => {
  window.__phase4LabError = error instanceof Error ? error.message : String(error);
  console.error(error);
});
