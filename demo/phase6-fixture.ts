import { createNexus } from '../src/index.js';
import type {
  Nexus,
  NexusCamera,
  NexusObject,
  NexusScene,
  NexusWorld,
  Vec3,
  WorldMeasurement,
  WorldOptions,
  WorldSnapshot,
} from '../src/index.js';

export interface LabSetupOptions extends WorldOptions {
  cameraPosition?: Vec3;
  cameraLookAt?: Vec3;
}

export interface Phase6Lab {
  nexus: Nexus;
  scene: NexusScene;
  ready: boolean;
  backend: string;
  world: NexusWorld | null;
  setup(options?: LabSetupOptions): WorldSnapshot;
  setCamera(position: Vec3, lookAt: Vec3): void;
  render(deltaSeconds?: number): WorldMeasurement;
  /** Renders two zero-delta frames and returns the lighter frame measurement. */
  renderStable(): WorldMeasurement;
  disposeWorld(): void;
  addSeparateBoxes(count: number): number;
  clearSeparateBoxes(): void;
  sceneSummary(): { resources: number; lights: number; lightIds: string[]; environmentPreset: string | null };
  dispose(): Promise<void>;
}

declare global {
  interface Window {
    __phase6Lab?: Phase6Lab;
    __phase6LabError?: string;
  }
}

const DEFAULT_CAMERA_POSITION: Vec3 = [24, 10, 28];
const DEFAULT_CAMERA_LOOKAT: Vec3 = [2, 1.5, -4];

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
    exposure: 1.05,
  });
  const scene: NexusScene = nexus.scenes.create({ name: 'Phase 6 lab scene' });
  const camera: NexusCamera = scene.cameras.add({
    position: DEFAULT_CAMERA_POSITION,
    lookAt: DEFAULT_CAMERA_LOOKAT,
    fov: 52,
    near: 0.1,
    far: 1200,
  });
  let world: NexusWorld | null = null;
  const separateBoxes: NexusObject[] = [];

  const lab: Phase6Lab = {
    nexus,
    scene,
    ready: true,
    backend: nexus.backend,
    get world() {
      return world;
    },
    setup(options = {}) {
      if (world !== null) {
        world.dispose();
        world = null;
      }
      const cameraPosition = options.cameraPosition ?? DEFAULT_CAMERA_POSITION;
      const cameraLookAt = options.cameraLookAt ?? DEFAULT_CAMERA_LOOKAT;
      camera.setPosition(cameraPosition[0], cameraPosition[1], cameraPosition[2]);
      camera.lookAt(cameraLookAt[0], cameraLookAt[1], cameraLookAt[2]);
      const worldOptions: Record<string, unknown> = {};
      for (const [key, value] of Object.entries(options)) {
        if (key === 'cameraPosition' || key === 'cameraLookAt') continue;
        worldOptions[key] = value;
      }
      world = nexus.worlds.create(scene, worldOptions as WorldOptions);
      nexus.renderFrame(0);
      return world.snapshot();
    },
    setCamera(position, lookAt) {
      camera.setPosition(position[0], position[1], position[2]);
      camera.lookAt(lookAt[0], lookAt[1], lookAt[2]);
    },
    render(deltaSeconds = 0) {
      if (world === null) throw new Error('Call setup() before render().');
      nexus.renderFrame(deltaSeconds);
      return world.measure();
    },
    renderStable() {
      if (world === null) throw new Error('Call setup() before render().');
      // Three.js alternates cached shadow-map passes, so sample two zero-delta frames
      // and keep the frame with fewer draw calls for repeatable comparisons.
      nexus.renderFrame(0);
      const first = world.measure();
      nexus.renderFrame(0);
      const second = world.measure();
      return first.drawCalls <= second.drawCalls ? first : second;
    },
    disposeWorld() {
      if (world !== null) {
        world.dispose();
        world = null;
      }
    },
    addSeparateBoxes(count) {
      for (let i = 0; i < count; i += 1) {
        separateBoxes.push(
          scene.objects.add({
            geometry: { type: 'box', width: 0.6, height: 1.4, depth: 0.6 },
            material: { color: '#ffaa66', roughness: 0.7 },
            position: [-4 + (i % 6) * 1.1, 1.3 + Math.floor(i / 6) * 1.5, 4],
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
    sceneSummary() {
      return {
        resources: scene.resourceCount,
        lights: scene.lights.list().length,
        lightIds: scene.lights.list().map((light) => light.id),
        environmentPreset: scene.environment?.preset ?? null,
      };
    },
    async dispose() {
      lab.disposeWorld();
      lab.clearSeparateBoxes();
      await nexus.dispose();
    },
  };

  window.__phase6Lab = lab;
}

void main().catch((error: unknown) => {
  window.__phase6LabError = error instanceof Error ? error.message : String(error);
  console.error(error);
});
