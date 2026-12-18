import { ShaderMaterial } from 'three';
import { MeshStandardNodeMaterial } from 'three/webgpu';
import { color, mix, uv } from 'three/tsl';
import { createNexus } from '../src/index.js';
import type { Nexus, NexusMaterial } from '../src/index.js';

interface Phase3Lab {
  nexus: Nexus;
  ready: boolean;
  backend: string;
  createTslCustomMaterial: () => NexusMaterial;
  createShaderMaterialHandle: () => NexusMaterial;
}

declare global {
  interface Window {
    __phase3Lab?: Phase3Lab;
    __phase3LabError?: string;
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
    antialias: true,
    shadows: true,
    toneMapping: 'aces',
    exposure: 1,
  });

  const lab: Phase3Lab = {
    nexus,
    ready: false,
    backend: nexus.backend,
    createTslCustomMaterial: () => {
      const custom = new MeshStandardNodeMaterial({ roughness: 0.4, metalness: 0.1 });
      custom.colorNode = mix(color('#ff2d55'), color('#22d3ee'), uv().x);
      return nexus.materials.createCustom(custom, { name: 'Fixture TSL gradient' });
    },
    createShaderMaterialHandle: () => {
      const shader = new ShaderMaterial({
        vertexShader:
          'void main() { gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
        fragmentShader:
          'void main() { gl_FragColor = vec4(1.0, 0.0, 0.0, 1.0); }',
      });
      return nexus.materials.createCustom(shader, { name: 'GLSL shader' });
    },
  };

  window.__phase3Lab = lab;
  lab.ready = true;
}

void main().catch((error: unknown) => {
  window.__phase3LabError = error instanceof Error ? error.message : String(error);
  console.error(error);
});
