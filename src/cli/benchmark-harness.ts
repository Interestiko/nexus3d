import { createNexus } from 'nexus3d';
import type { Nexus, NexusScene } from 'nexus3d';
import { BENCHMARK_SCENARIOS } from './benchmark-types.js';
import type {
  BenchmarkHarnessResult,
  BenchmarkRunOptions,
  BenchmarkScenarioName,
  BenchmarkScenarioResult,
} from './benchmark-types.js';

interface BenchmarkHarnessApi {
  readonly scenarios: typeof BENCHMARK_SCENARIOS;
  run(options: BenchmarkRunOptions): Promise<BenchmarkHarnessResult>;
}

declare global {
  interface Window {
    __nexusBenchmark?: BenchmarkHarnessApi;
  }
}

const canvasElement = document.querySelector<HTMLCanvasElement>('#scene');
if (canvasElement === null) throw new Error('Missing #scene canvas.');
const canvas: HTMLCanvasElement = canvasElement;

function clampDelta(seconds: number): number {
  return Math.min(Math.max(seconds, 0.001), 0.1);
}

function setCamera(scene: NexusScene, position: [number, number, number], lookAt: [number, number, number], fov: number): void {
  scene.cameras.add({ position, lookAt, fov, near: 0.1, far: 200 });
}

function addGround(nexus: Nexus, scene: NexusScene): void {
  const groundMaterial = nexus.materials.create({
    name: 'Benchmark ground',
    color: '#1b2433',
    roughness: 0.9,
    metalness: 0.05,
  });
  scene.objects.add({
    name: 'Benchmark ground',
    geometry: { type: 'plane', width: 40, height: 40 },
    material: groundMaterial,
    rotation: [-90, 0, 0],
    castShadow: false,
  });
}

function createBaselineScene(nexus: Nexus): void {
  const scene = nexus.scenes.create({
    name: 'Benchmark baseline',
    background: '#0b1220',
    environment: { preset: 'studio', intensity: 0.8 },
  });
  setCamera(scene, [0, 4, 12], [0, 1, 0], 50);
  scene.lights.add({ type: 'directional', intensity: 2.4, position: [6, 10, 6], target: [0, 0, 0], castShadow: true });
  scene.lights.add({ type: 'hemisphere', intensity: 0.5 });
  addGround(nexus, scene);
  const boxMaterial = nexus.materials.create({
    name: 'Benchmark baseline boxes',
    color: '#6aa9ff',
    roughness: 0.55,
    metalness: 0.1,
  });
  const positions: readonly [number, number, number][] = [
    [-2.4, 0.6, 0],
    [0, 0.6, 0.4],
    [2.4, 0.6, 0],
    [0, 1.8, -0.8],
  ];
  for (let index = 0; index < positions.length; index += 1) {
    scene.objects.add({
      name: `Baseline box ${String(index)}`,
      geometry: { type: 'box', width: 1.1, height: 1.1, depth: 1.1 },
      material: boxMaterial,
      position: positions[index],
    });
  }
}

function createDrawCallScene(nexus: Nexus): void {
  const scene = nexus.scenes.create({
    name: 'Benchmark draw calls',
    background: '#0b1220',
    environment: { preset: 'studio', intensity: 0.8 },
  });
  setCamera(scene, [0, 13, 25], [0, 0, 0], 55);
  scene.lights.add({ type: 'directional', intensity: 2.2, position: [8, 14, 8], target: [0, 0, 0], castShadow: false });
  scene.lights.add({ type: 'hemisphere', intensity: 0.5 });
  addGround(nexus, scene);
  const boxMaterial = nexus.materials.create({
    name: 'Benchmark repeated boxes',
    color: '#ffaa66',
    roughness: 0.7,
    metalness: 0.1,
  });
  for (let index = 0; index < 225; index += 1) {
    const column = index % 15;
    const row = Math.floor(index / 15);
    scene.objects.add({
      name: `Draw call box ${String(index)}`,
      geometry: { type: 'box', width: 0.8, height: 0.8, depth: 0.8 },
      material: boxMaterial,
      position: [-8.05 + column * 1.15, 0.5, -8.05 + row * 1.15],
      castShadow: false,
    });
  }
}

function createShadowScene(nexus: Nexus): void {
  const scene = nexus.scenes.create({
    name: 'Benchmark shadows',
    background: '#0b1220',
    environment: { preset: 'studio', intensity: 0.5 },
  });
  setCamera(scene, [0, 5, 13], [0, 0.7, 0], 50);
  const shadowPositions: readonly [number, number, number][] = [
    [8, 12, 8],
    [-8, 12, 8],
    [0, 14, -8],
  ];
  for (const position of shadowPositions) {
    scene.lights.add({
      type: 'directional',
      intensity: 1.2,
      position,
      target: [0, 0, 0],
      castShadow: true,
      shadowMapSize: 2048,
    });
  }
  scene.lights.add({ type: 'hemisphere', intensity: 0.25 });
  addGround(nexus, scene);
  const boxMaterial = nexus.materials.create({
    name: 'Benchmark shadow boxes',
    color: '#8fd6b4',
    roughness: 0.6,
    metalness: 0.05,
  });
  for (let index = 0; index < 8; index += 1) {
    scene.objects.add({
      name: `Shadow box ${String(index)}`,
      geometry: { type: 'box', width: 0.9, height: 1.0, depth: 0.9 },
      material: boxMaterial,
      position: [-3.5 + index * 1.0, 0.5, 0],
    });
  }
}

function createShaderEffectsScene(nexus: Nexus): void {
  const scene = nexus.scenes.create({
    name: 'Benchmark shader effects',
    background: '#0b1220',
    environment: { preset: 'studio', intensity: 0.8 },
  });
  setCamera(scene, [0, 4, 13], [0, 1, 0], 50);
  scene.lights.add({ type: 'directional', intensity: 2.0, position: [6, 10, 6], target: [0, 0, 0], castShadow: true });
  scene.lights.add({ type: 'hemisphere', intensity: 0.4 });
  addGround(nexus, scene);
  const boxMaterial = nexus.materials.create({
    name: 'Benchmark effect boxes',
    color: '#c084fc',
    roughness: 0.35,
    metalness: 0.3,
    emissive: '#221144',
  });
  for (let index = 0; index < 6; index += 1) {
    scene.objects.add({
      name: `Effect box ${String(index)}`,
      geometry: { type: 'box', width: 0.9, height: 1.2, depth: 0.9 },
      material: boxMaterial,
      position: [-2.5 + index * 1.0, 0.6, 0],
    });
  }
  nexus.pipeline.configure({
    quality: 'high',
    ao: true,
    fog: true,
    bloom: true,
    colorGrading: true,
  });
}

function createScenarioScene(nexus: Nexus, name: BenchmarkScenarioName): void {
  switch (name) {
    case 'baseline':
      createBaselineScene(nexus);
      break;
    case 'draw-calls':
      createDrawCallScene(nexus);
      break;
    case 'shadows':
      createShadowScene(nexus);
      break;
    case 'shader-effects':
      createShaderEffectsScene(nexus);
      break;
  }
}

function nextAnimationFrame(): Promise<number> {
  return new Promise((resolve) => {
    requestAnimationFrame(resolve);
  });
}

async function runScenario(name: BenchmarkScenarioName, options: BenchmarkRunOptions): Promise<BenchmarkScenarioResult> {
  const scenario = BENCHMARK_SCENARIOS.find((entry) => entry.name === name);
  if (scenario === undefined) throw new Error(`Unknown benchmark scenario "${name}".`);
  const nexus = await createNexus({
    canvas,
    backend: options.backend === 'webgl2' ? 'webgl2' : 'auto',
    autoResize: false,
    pixelRatio: 1,
    antialias: false,
    shadows: true,
    toneMapping: 'aces',
    exposure: 1.05,
    gpuTiming: options.gpuTiming,
  });
  try {
    if (options.backend === 'webgpu' && nexus.backend !== 'webgpu') {
      throw new Error(
        `Requested WebGPU but the engine selected ${nexus.backend}${nexus.fallbackReason !== null ? `: ${nexus.fallbackReason}` : '.'}`,
      );
    }
    createScenarioScene(nexus, name);
    let previous = await nextAnimationFrame();
    for (let index = 0; index < options.warmup; index += 1) {
      const current = await nextAnimationFrame();
      nexus.renderFrame(clampDelta((current - previous) / 1000));
      previous = current;
    }
    nexus.performance.resetStats();
    for (let index = 0; index < options.frames; index += 1) {
      const current = await nextAnimationFrame();
      nexus.renderFrame(clampDelta((current - previous) / 1000));
      previous = current;
    }
    if (options.gpuTiming) {
      await nexus.performance.sampleGpuTiming();
    }
    const report = nexus.performance.analyze();
    return { name: scenario.name, title: scenario.title, description: scenario.description, report };
  } finally {
    await nexus.dispose();
  }
}

window.__nexusBenchmark = {
  scenarios: BENCHMARK_SCENARIOS,
  async run(options: BenchmarkRunOptions): Promise<BenchmarkHarnessResult> {
    const environment = {
      userAgent: navigator.userAgent,
      cores: typeof navigator.hardwareConcurrency === 'number' ? navigator.hardwareConcurrency : 0,
      devicePixelRatio: window.devicePixelRatio,
      viewport: { width: window.innerWidth, height: window.innerHeight },
    };
    const scenarios: BenchmarkScenarioResult[] = [];
    let backend: 'webgpu' | 'webgl2' | null = null;
    for (const name of options.scenarios) {
      const result = await runScenario(name, options);
      scenarios.push(result);
      backend = result.report.backend;
    }
    if (backend === null) throw new Error('No benchmark scenario was selected.');
    if (options.backend === 'webgpu' && backend !== 'webgpu') {
      throw new Error(`Requested WebGPU but the engine selected ${backend}.`);
    }
    return {
      backend,
      requestedBackend: options.backend,
      gpuTimingRequested: options.gpuTiming,
      environment,
      scenarios,
    };
  },
};
