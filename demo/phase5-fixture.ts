import { createNexus } from '../src/index.js';
import type { Nexus, NexusScene } from '../src/index.js';

interface Phase5Lab {
  nexus: Nexus;
  ready: boolean;
  backend: string;
  createForeignScene: () => Promise<{ engine: Nexus; scene: NexusScene }>;
}

declare global {
  interface Window {
    __phase5Lab?: Phase5Lab;
    __phase5LabError?: string;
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
    decoderPath: '/decoders',
  });

  window.__phase5Lab = {
    nexus,
    ready: true,
    backend: nexus.backend,
    createForeignScene: async () => {
      const foreignCanvas = document.createElement('canvas');
      foreignCanvas.width = 64;
      foreignCanvas.height = 64;
      foreignCanvas.style.cssText =
        'position:fixed;left:-100px;top:-100px;width:64px;height:64px;pointer-events:none;';
      document.body.appendChild(foreignCanvas);
      const engine = await createNexus({
        canvas: foreignCanvas,
        backend: 'webgl2',
        antialias: false,
        shadows: false,
        autoResize: false,
        pixelRatio: 1,
      });
      const scene = engine.scenes.create({ name: 'Foreign scene' });
      return { engine, scene };
    },
  };
}

void main().catch((error: unknown) => {
  window.__phase5LabError = error instanceof Error ? error.message : String(error);
  console.error(error);
});
