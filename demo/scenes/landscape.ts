import type {
  Nexus,
  NexusAssetInstance,
  NexusScene,
  NexusWorld,
  Vec3,
  WeatherType,
} from '../../src/index.js';
import type {
  CameraPreset,
  ShowcaseEffects,
  ShowcaseExtras,
  ShowcaseQuality,
  ShowcaseSceneRuntime,
  ShowcaseSceneSnapshot,
} from './types.js';
import {
  AssetTracker,
  TextureCache,
  clamp,
  effectPipelineOptions,
  effectsWith,
  liveStats,
} from './common.js';

const PRESETS: readonly CameraPreset[] = [
  {
    id: 'vista',
    label: 'Vista',
    position: [12, 14, 52],
    lookAt: [12, 0, -12],
    fov: 52,
  },
  {
    id: 'lake',
    label: 'Lake shore',
    position: [1.2, 5.4, 10.6],
    lookAt: [-3.2, 0.9, -11.5],
    fov: 46,
  },
  {
    id: 'summit',
    label: 'Summit',
    position: [34, 12.5, 42],
    lookAt: [-3, 0.8, -9.5],
    fov: 54,
  },
  {
    id: 'shore',
    label: 'Waterline',
    position: [-0.4, 2.8, 5.2],
    lookAt: [-3.4, 1.15, -11.5],
    fov: 44,
  },
];

const DEFAULT_EFFECTS: ShowcaseEffects = effectsWith({
  ao: true,
  bloom: true,
  fog: true,
  colorGrading: true,
  antiAliasing: true,
});

const DEFAULT_TIME = 18.0;
const BOAT_POSITION: Vec3 = [-2.9, -0.26, -11.4];
const BOAT_ROTATION: Vec3 = [0, 62, 0];
const WEATHER_TYPES: readonly WeatherType[] = ['clear', 'cloudy', 'rain', 'storm', 'snow', 'fog'];

/** Builds the outdoor landscape scene on top of the streaming world system. */
export async function createLandscapeScene(
  nx: Nexus,
  _textures: TextureCache,
): Promise<ShowcaseSceneRuntime> {
  const scene: NexusScene = nx.scenes.create({
    name: 'Showcase landscape',
    background: '#0b1220',
  });
  const camera = scene.cameras.add({
    name: 'Landscape camera',
    position: PRESETS[0]!.position,
    lookAt: PRESETS[0]!.lookAt,
    fov: PRESETS[0]!.fov,
    near: 0.1,
    far: 1200,
  });

  let quality: ShowcaseQuality = 'medium';
  let timeOfDay = DEFAULT_TIME;
  let weather: WeatherType = 'clear';
  let world: NexusWorld | null = null;
  let boat: NexusAssetInstance | null = null;
  let captured = false;
  let disposed = false;
  const tracker = new AssetTracker(nx, scene);

  const createWorld = (): void => {
    if (world !== null) {
      world.dispose();
      world = null;
    }
    world = nx.worlds.create(scene, {
      name: 'Showcase landscape world',
      tier: quality === 'low' ? 'low' : quality === 'medium' ? 'medium' : 'high',
      seed: 1337,
      size: 96,
      sky: { timeOfDay, azimuth: -150 },
      weather: { type: weather, transitionSeconds: 0 },
      streaming: { enabled: true, radius: 62 },
      culling: { frustum: true, occlusion: true },
    });
  };

  createWorld();
  boat = await tracker.place('/showcase-assets/models/generated/showcase-boat.glb', {
    name: 'Sailboat',
    position: BOAT_POSITION,
    rotation: BOAT_ROTATION,
    scale: 1.5,
    castShadow: true,
    receiveShadow: false,
  });
  boat.setPosition(BOAT_POSITION[0], BOAT_POSITION[1], BOAT_POSITION[2]);
  boat.setRotation(BOAT_ROTATION[0], BOAT_ROTATION[1], BOAT_ROTATION[2]);

  const setQuality = (next: ShowcaseQuality): void => {
    if (next === quality) return;
    quality = next;
    createWorld();
    if (!captured) {
      // Fresh worlds start at elapsed 0; let the next live frame advance them.
      world?.sky.configure({ timeOfDay });
    }
  };

  const setTimeOfDay = (hours: number): void => {
    timeOfDay = clamp(Number.isFinite(hours) ? hours : DEFAULT_TIME, 0, 24);
    world?.sky.configure({ timeOfDay });
  };

  const setWeather = (type: WeatherType, transitionSeconds = 0.8): void => {
    if (!WEATHER_TYPES.includes(type)) return;
    weather = type;
    world?.weather.configure({
      type,
      transitionSeconds: captured ? 0 : Math.max(0, transitionSeconds),
    });
  };

  const runtime: ShowcaseSceneRuntime = {
    id: 'landscape',
    title: 'Highland lake',
    eyebrow: 'Scene 02 · Outdoor landscape',
    description:
      'A 96 m procedural island with a lake, wind-swept trees, rocks, water and a generated sailboat. Quality switches the world tier from low to high. Weather and time of day blend in place.',
    scene,
    camera,
    presets: PRESETS,
    defaultPreset: 'vista',
    defaultEffects: DEFAULT_EFFECTS,
    extraControl: 'landscape',
    orbitLimits: {
      minRadius: 6,
      maxRadius: 110,
      minElevation: -0.08,
      maxElevation: 1.25,
    },
    setQuality,
    extras: (): ShowcaseExtras => ({ timeOfDay, weather }),
    setTimeOfDay,
    setWeather,
    pipelineOptions: (effects, tier) =>
      effectPipelineOptions(effects, {
        ao: {
          radius: 1.4,
          thickness: 1.2,
          intensity: tier === 'low' ? 0.6 : 0.8,
          samples: tier === 'high' ? 16 : 12,
          resolutionScale: tier === 'high' ? 0.6 : 0.5,
        },
        bloom: { strength: 0.34, radius: 0.7, threshold: 0.84 },
        fog: {
          density: 0.016,
          color: '#ffddbd',
          scattering: 1.1,
          height: 2.2,
          falloff: 0.24,
          maxDistance: 70,
        },
        dof: { focusDistance: 22, focalLength: 18, bokehScale: 1.1 },
        colorGrading: {
          brightness: 1.02,
          contrast: 1.06,
          saturation: 1.12,
          temperature: 0.09,
          tint: 0,
        },
        ssr: { intensity: 0.6, maxDistance: 24, thickness: 0.6, quality: 0.5 },
        gi: { intensity: 0.7, radius: 12, thickness: 2, slices: 2, steps: 8 },
      }),
    update(deltaSeconds: number, elapsed: number, context): void {
      if (context.capture || boat === null) return;
      const bob = Math.sin(elapsed * 0.75) * 0.035;
      const sway = Math.sin(elapsed * 0.42) * 1.6;
      const roll = Math.sin(elapsed * 0.58 + 0.7) * 1.8;
      boat.setPosition(BOAT_POSITION[0], BOAT_POSITION[1] + bob, BOAT_POSITION[2]);
      boat.setRotation(BOAT_ROTATION[0], BOAT_ROTATION[1] + sway, roll);
      void deltaSeconds;
    },
    prepareCapture(): void {
      captured = true;
      // Rebuild the world from a clean state so water, clouds, weather and streaming are repeatable.
      createWorld();
      if (boat !== null) {
        boat.setPosition(BOAT_POSITION[0], BOAT_POSITION[1], BOAT_POSITION[2]);
        boat.setRotation(BOAT_ROTATION[0], BOAT_ROTATION[1], BOAT_ROTATION[2]);
      }
    },
    prepareLive(): void {
      captured = false;
    },
    snapshot(): ShowcaseSceneSnapshot {
      const stats = liveStats(nx);
      const worldState = world?.snapshot();
      const measurement = world?.measure();
      return {
        id: 'landscape',
        quality,
        objects: scene.objects.list().length,
        assets: tracker.count(),
        lights: scene.lights.list().length,
        triangles: measurement?.triangles ?? stats.triangles,
        drawCalls: measurement?.drawCalls ?? stats.drawCalls,
        extras: {
          worldTier: world?.tier ?? quality,
          timeOfDay,
          weather,
          worldElapsed: worldState?.elapsed ?? 0,
          weatherTransitioning: worldState?.weather.transitioning ?? false,
          loadedSectors: worldState?.sectors.loaded ?? 0,
          visibleSectors: worldState?.sectors.visible ?? 0,
          totalSectors: measurement?.totalSectors ?? worldState?.sectors.total ?? 0,
          worldDrawCalls: measurement?.drawCalls ?? 0,
          worldTriangles: measurement?.triangles ?? 0,
          residentBytes: worldState?.sectors.residentBytes ?? 0,
          boat: boat !== null && !boat.disposed,
        },
      };
    },
    dispose(): void {
      if (disposed) return;
      disposed = true;
      tracker.dispose();
      boat = null;
      if (world !== null) {
        world.dispose();
        world = null;
      }
      scene.dispose();
    },
  };

  return runtime;
}
