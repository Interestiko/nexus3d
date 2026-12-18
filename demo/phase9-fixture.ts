import { createNexus } from '../src/index.js';
import type {
  BatchState,
  LodState,
  Nexus,
  NexusBatch,
  NexusCamera,
  NexusLod,
  NexusObject,
  NexusPool,
  NexusScene,
  NexusWorld,
  PerformanceOptions,
  PerformanceState,
  QualityPreset,
  Vec3,
  WarmUpOptions,
  WarmUpReport,
} from '../src/index.js';

export interface FrameTiming {
  averageMs: number;
  minMs: number;
  maxMs: number;
}

export interface Phase9Lab {
  nexus: Nexus;
  scene: NexusScene;
  camera: NexusCamera;
  ready: boolean;
  backend: string;
  world: NexusWorld | null;
  render(deltaSeconds?: number): PerformanceState;
  snapshot(): PerformanceState;
  configure(options: PerformanceOptions): PerformanceState;
  warmUp(options?: WarmUpOptions): Promise<WarmUpReport>;
  resetStats(): PerformanceState;
  trimMemory(): number;
  createPool(initialSize: number, itemBytes: number): NexusPool<{ value: number }>;
  addLodGroup(): LodState;
  lodState(): LodState | null;
  addBatchLod(): BatchState;
  batchLodState(): BatchState | null;
  setCamera(position: Vec3, lookAt: Vec3): void;
  addSeparateBoxes(count: number): number;
  clearSeparateBoxes(): void;
  ensureWorld(): void;
  addBatch(count: number): number;
  clearBatch(): void;
  setPipelineQuality(quality: QualityPreset): void;
  setPipelineEffects(enabled: boolean): void;
  timeNextFrame(deltaSeconds?: number): number;
  measureRenderCalls(count: number, deltaSeconds?: number): FrameTiming;
  measureRafFrames(count: number): Promise<FrameTiming>;
  dispose(): Promise<void>;
}

declare global {
  interface Window {
    __phase9Lab?: Phase9Lab;
    __phase9LabError?: string;
  }
}

function timing(samples: readonly number[]): FrameTiming {
  if (samples.length === 0) return { averageMs: 0, minMs: 0, maxMs: 0 };
  let sum = 0;
  let min = Number.POSITIVE_INFINITY;
  let max = 0;
  for (const sample of samples) {
    sum += sample;
    if (sample < min) min = sample;
    if (sample > max) max = sample;
  }
  return {
    averageMs: Math.round((sum / samples.length) * 100) / 100,
    minMs: Math.round(min * 100) / 100,
    maxMs: Math.round(max * 100) / 100,
  };
}

async function main(): Promise<void> {
  const canvas = document.querySelector<HTMLCanvasElement>('#scene');
  if (canvas === null) throw new Error('Missing #scene canvas');
  const params = new URLSearchParams(window.location.search);
  const backend = params.get('backend') === 'webgl2' ? 'webgl2' : 'auto';
  const nexus = await createNexus({
    canvas,
    backend,
    pixelRatio: 1,
    antialias: false,
    shadows: true,
    toneMapping: 'aces',
    exposure: 1.05,
  });
  const scene: NexusScene = nexus.scenes.create({
    name: 'Phase 9 lab scene',
    background: '#0b1220',
    environment: { preset: 'studio', intensity: 0.8 },
  });
  const camera: NexusCamera = scene.cameras.add({
    position: [0, 4, 14],
    lookAt: [0, 1, 0],
    fov: 50,
    near: 0.1,
    far: 500,
  });
  scene.lights.add({
    type: 'directional',
    intensity: 2.4,
    position: [6, 10, 6],
    castShadow: true,
  });
  scene.lights.add({ type: 'hemisphere', intensity: 0.5 });
  const groundMaterial = nexus.materials.create({
    name: 'Lab ground',
    color: '#1b2433',
    roughness: 0.9,
    metalness: 0.05,
  });
  scene.objects.add({
    name: 'Ground',
    geometry: { type: 'plane', width: 60, height: 60 },
    material: groundMaterial,
    rotation: [-90, 0, 0],
    castShadow: false,
  });
  const boxMaterial = nexus.materials.create({
    name: 'Lab boxes',
    color: '#ffaa66',
    roughness: 0.7,
    metalness: 0.1,
  });

  let world: NexusWorld | null = null;
  let lod: NexusLod | null = null;
  let batchLod: NexusBatch | null = null;
  const lodObjects: NexusObject[] = [];
  const separateBoxes: NexusObject[] = [];
  const batches: NexusBatch[] = [];

  const createWorldIfNeeded = (): NexusWorld => {
    if (world === null) {
      world = nexus.worlds.create(scene, {
        streaming: { enabled: false },
        weather: { type: 'clear', transitionSeconds: 0 },
      });
    }
    return world;
  };

  const lab: Phase9Lab = {
    nexus,
    scene,
    camera,
    ready: true,
    backend: nexus.backend,
    get world() {
      return world;
    },
    render(deltaSeconds = 0) {
      nexus.renderFrame(deltaSeconds);
      return nexus.performance.snapshot();
    },
    snapshot() {
      return nexus.performance.snapshot();
    },
    configure(options) {
      nexus.performance.configure(options);
      return nexus.performance.snapshot();
    },
    warmUp(options) {
      return nexus.performance.warmUp(options);
    },
    resetStats() {
      nexus.performance.resetStats();
      return nexus.performance.snapshot();
    },
    trimMemory() {
      return nexus.performance.trimMemory();
    },
    createPool(initialSize, itemBytes) {
      return nexus.performance.pools.create({
        name: 'lab-pool',
        create: () => ({ value: 0 }),
        reset: (item) => {
          item.value = 0;
        },
        maxSize: Math.max(initialSize, 16),
        initialSize,
        itemBytes,
      });
    },
    addLodGroup() {
      if (lod !== null) return lod.snapshot();
      const near = scene.objects.add({
        name: 'LOD near',
        geometry: { type: 'sphere', radius: 1, widthSegments: 32, heightSegments: 16 },
        material: { name: 'LOD near material', color: '#66c7a5', roughness: 0.4 },
        position: [0, 1, 0],
      });
      const mid = scene.objects.add({
        name: 'LOD mid',
        geometry: { type: 'sphere', radius: 1, widthSegments: 12, heightSegments: 6 },
        material: { name: 'LOD mid material', color: '#66c7a5', roughness: 0.4 },
        position: [0, 1, 0],
      });
      const far = scene.objects.add({
        name: 'LOD far',
        geometry: { type: 'box', width: 1.6, height: 1.6, depth: 1.6 },
        material: { name: 'LOD far material', color: '#66c7a5', roughness: 0.4 },
        position: [0, 1, 0],
      });
      lodObjects.push(near, mid, far);
      lod = scene.lods.add({
        name: 'Lab LOD',
        levels: [
          { distance: 10, object: near },
          { distance: 20, object: mid },
          { distance: 30, object: far },
        ],
      });
      return lod.snapshot();
    },
    lodState() {
      return lod === null ? null : lod.snapshot();
    },
    addBatchLod() {
      if (batchLod !== null) return batchLod.snapshot();
      const activeWorld = createWorldIfNeeded();
      const parts = Array.from({ length: 8 }, (_, index) => ({
        geometry: 'box' as const,
        size: [0.8, 1.2, 0.8] as [number, number, number],
        position: [-4.2 + index * 1.2, 0.6, 0] as [number, number, number],
      }));
      batchLod = activeWorld.batching.add({
        name: 'Lab LOD batch',
        parts,
        lod: [
          {
            distance: 20,
            parts: [
              { geometry: 'box', size: [0.8, 1.2, 0.8], position: [-1.2, 0.6, 0] },
              { geometry: 'box', size: [0.8, 1.2, 0.8], position: [1.2, 0.6, 0] },
            ],
          },
          {
            distance: 40,
            parts: [{ geometry: 'box', size: [1.6, 1.6, 1.6], position: [0, 0.8, 0] }],
          },
        ],
      });
      return batchLod.snapshot();
    },
    batchLodState() {
      return batchLod === null ? null : batchLod.snapshot();
    },
    setCamera(position, lookAt) {
      camera.setPosition(position[0], position[1], position[2]);
      camera.lookAt(lookAt[0], lookAt[1], lookAt[2]);
    },
    addSeparateBoxes(count) {
      for (let index = 0; index < count; index += 1) {
        const column = index % 20;
        const row = Math.floor(index / 20);
        separateBoxes.push(
          scene.objects.add({
            name: `Box ${index}`,
            geometry: { type: 'box', width: 0.8, height: 0.8, depth: 0.8 },
            material: boxMaterial,
            position: [-11.4 + column * 1.2, 0.4, -5 + row * 1.2],
            castShadow: true,
          }),
        );
      }
      return separateBoxes.length;
    },
    clearSeparateBoxes() {
      for (const object of separateBoxes) object.dispose();
      separateBoxes.length = 0;
    },
    ensureWorld() {
      createWorldIfNeeded();
    },
    addBatch(count) {
      const activeWorld = createWorldIfNeeded();
      const parts = Array.from({ length: count }, (_, index) => {
        const column = index % 20;
        const row = Math.floor(index / 20);
        return {
          geometry: 'box' as const,
          size: [0.8, 0.8, 0.8] as [number, number, number],
          position: [-11.4 + column * 1.2, 0.4, -5 + row * 1.2] as [number, number, number],
        };
      });
      const batch = activeWorld.batching.add({
        name: 'Lab batch',
        parts,
        color: '#ffaa66',
        roughness: 0.7,
        metalness: 0.1,
      });
      batches.push(batch);
      return count;
    },
    clearBatch() {
      for (const batch of batches) batch.dispose();
      batches.length = 0;
    },
    setPipelineQuality(quality) {
      nexus.pipeline.configure({ quality });
    },
    setPipelineEffects(enabled) {
      nexus.pipeline.configure({
        bloom: enabled,
        ao: enabled,
        fog: enabled,
        colorGrading: enabled,
        antiAliasing: enabled,
      });
    },
    timeNextFrame(deltaSeconds = 0) {
      const start = performance.now();
      nexus.renderFrame(deltaSeconds);
      return Math.round((performance.now() - start) * 100) / 100;
    },
    measureRenderCalls(count, deltaSeconds = 0) {
      const samples: number[] = [];
      for (let index = 0; index < count; index += 1) {
        const start = performance.now();
        nexus.renderFrame(deltaSeconds);
        samples.push(performance.now() - start);
      }
      return timing(samples);
    },
    async measureRafFrames(count) {
      const samples: number[] = [];
      let previous = await new Promise<number>((resolve) => {
        requestAnimationFrame(resolve);
      });
      for (let index = 0; index < count; index += 1) {
        const current = await new Promise<number>((resolve) => {
          requestAnimationFrame(resolve);
        });
        const delta = Math.min(Math.max((current - previous) / 1000, 0), 0.1);
        previous = current;
        nexus.renderFrame(delta);
        samples.push(delta * 1000);
      }
      return timing(samples);
    },
    async dispose() {
      for (const batch of batches) batch.dispose();
      batches.length = 0;
      if (batchLod !== null) {
        batchLod.dispose();
        batchLod = null;
      }
      if (lod !== null) {
        lod.dispose();
        lod = null;
      }
      for (const object of lodObjects) object.dispose();
      lodObjects.length = 0;
      for (const object of separateBoxes) object.dispose();
      separateBoxes.length = 0;
      if (world !== null) {
        world.dispose();
        world = null;
      }
      await nexus.dispose();
    },
  };

  window.__phase9Lab = lab;
}

void main().catch((error: unknown) => {
  window.__phase9LabError = error instanceof Error ? error.message : String(error);
  console.error(error);
});
