import { createNexus } from '../src/index.js';
import type {
  BatchPart,
  ColorInput,
  InstanceTransform,
  Nexus,
  NexusBatch,
  NexusCamera,
  NexusInstanceGroup,
  NexusOccluder,
  NexusScene,
  NexusWorld,
  Vec3,
  WeatherType,
  WorldTier,
} from '../src/index.js';

type ToggleKey = 'streaming' | 'culling' | 'orbit' | 'occluder' | 'crystals' | 'batch';

interface WorldDemoState {
  tier: WorldTier;
  weather: WeatherType;
  timeOfDay: number;
  streaming: boolean;
  culling: boolean;
  orbit: boolean;
  occluder: boolean;
  crystals: boolean;
  batch: boolean;
}

export interface WorldDemoHandle {
  readonly nexus: Nexus;
  readonly scene: NexusScene;
  readonly ready: boolean;
  readonly disposed: boolean;
  readonly state: WorldDemoState;
  getWorld(): NexusWorld | null;
  setTier(tier: WorldTier): void;
  setWeather(type: WeatherType, transitionSeconds?: number): void;
  setTimeOfDay(hours: number): void;
  setToggle(key: ToggleKey, enabled?: boolean): void;
  dispose(): Promise<void>;
}

declare global {
  interface Window {
    __nexusWorld?: WorldDemoHandle;
    __nexusWorldError?: string;
  }
}

const TIERS: readonly WorldTier[] = ['low', 'medium', 'high'];
const WEATHERS: readonly WeatherType[] = ['clear', 'cloudy', 'rain', 'storm', 'snow', 'fog'];
const WEATHER_STATUS: Record<WeatherType, string> = {
  clear: 'Clear skies · light breeze',
  cloudy: 'Overcast · soft light',
  rain: 'Rain · wet haze',
  storm: 'Storm · heavy rain and wind',
  snow: 'Snow · cold haze',
  fog: 'Dense fog · low visibility',
};

const CAMERA_HOME: Vec3 = [12, 14, 52];
const CAMERA_TARGET: Vec3 = [12, 0, -12];
const STREAM_RADIUS = 56;

function byId<T extends HTMLElement>(id: string): T {
  const element = document.getElementById(id);
  if (element === null) throw new Error(`Missing #${id}`);
  return element as T;
}

function formatNumber(value: number): string {
  return value.toLocaleString('en-US');
}

async function main(): Promise<void> {
  const canvas = byId<HTMLCanvasElement>('stage');
  const params = new URLSearchParams(window.location.search);
  const backend = params.get('backend') === 'webgl2' ? 'webgl2' : 'auto';
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const queryTier = params.get('tier');
  const queryWeather = params.get('weather');
  const state: WorldDemoState = {
    tier: TIERS.includes(queryTier as WorldTier) ? (queryTier as WorldTier) : 'medium',
    weather: WEATHERS.includes(queryWeather as WeatherType) ? (queryWeather as WeatherType) : 'clear',
    timeOfDay: 10.5,
    streaming: true,
    culling: true,
    orbit: false,
    occluder: false,
    crystals: false,
    batch: false,
  };

  const fatal = byId<HTMLDivElement>('fatal');
  const fatalMessage = byId<HTMLParagraphElement>('fatal-message');
  const showFatal = (message: string): void => {
    document.body.dataset['state'] = 'error';
    fatalMessage.textContent = message;
    fatal.hidden = false;
  };
  byId<HTMLButtonElement>('fatal-reload').addEventListener('click', () => window.location.reload());

  const nexus = await createNexus({
    canvas,
    backend,
    antialias: true,
    shadows: true,
    toneMapping: 'aces',
    exposure: 1.05,
  });
  const scene = nexus.scenes.create({ name: 'Nexus3D outdoor world' });
  const camera: NexusCamera = scene.cameras.add({
    position: CAMERA_HOME,
    lookAt: CAMERA_TARGET,
    fov: 52,
    near: 0.1,
    far: 1200,
  });

  const badge = byId<HTMLDivElement>('backend-badge');
  badge.dataset['backend'] = nexus.backend;
  badge.textContent = nexus.backend === 'webgpu' ? 'WebGPU' : 'WebGL2 fallback';

  const liveStats = byId<HTMLDivElement>('live-stats');
  const weatherStatus = byId<HTMLParagraphElement>('weather-status');
  const metricDraw = byId<HTMLElement>('m-draw');
  const metricTriangles = byId<HTMLElement>('m-triangles');
  const metricGeometries = byId<HTMLElement>('m-geometries');
  const metricMemory = byId<HTMLElement>('m-memory');
  const metricResident = byId<HTMLElement>('m-resident');
  const metricSectors = byId<HTMLElement>('m-sectors');
  const metricCulled = byId<HTMLElement>('m-culled');
  const metricWeather = byId<HTMLElement>('m-weather');
  const timeSlider = byId<HTMLInputElement>('time-slider');
  const timeValue = byId<HTMLOutputElement>('time-value');

  let world: NexusWorld | null = null;
  let occluder: NexusOccluder | null = null;
  let instances: NexusInstanceGroup | null = null;
  let batch: NexusBatch | null = null;
  let disposedFlag = false;
  let disposed = false;
  let elapsed = 0;
  let uiClock = 0;

  const updateButtons = (): void => {
    for (const button of document.querySelectorAll<HTMLButtonElement>('[data-tier]')) {
      button.setAttribute('aria-pressed', String(button.dataset['tier'] === state.tier));
    }
    for (const button of document.querySelectorAll<HTMLButtonElement>('[data-weather]')) {
      button.setAttribute('aria-pressed', String(button.dataset['weather'] === state.weather));
    }
    for (const button of document.querySelectorAll<HTMLButtonElement>('[data-toggle]')) {
      const key = button.dataset['toggle'] as ToggleKey | undefined;
      if (key !== undefined) button.setAttribute('aria-pressed', String(state[key]));
    }
    timeSlider.value = String(state.timeOfDay);
    timeValue.textContent = state.timeOfDay.toFixed(1);
  };

  const updateWeatherStatus = (): void => {
    if (world === null) return;
    const weather = world.weather.snapshot();
    if (weather.transitioning) {
      weatherStatus.textContent = `Blending to ${weather.type} · ${Math.round(weather.progress * 100)}%`;
    } else {
      weatherStatus.textContent = WEATHER_STATUS[weather.type];
    }
  };

  const applyOccluder = (): void => {
    if (world === null) return;
    if (state.occluder) {
      if (occluder === null) {
        occluder = world.sectors.addOccluder({
          name: 'Demo rock wall',
          position: [22, 3.5, 8],
          size: [42, 19, 2],
          color: '#7d8492',
        });
      }
    } else if (occluder !== null) {
      occluder.dispose();
      occluder = null;
    }
  };

  const applyCrystals = (): void => {
    if (world === null) return;
    if (!state.crystals) {
      instances?.dispose();
      instances = null;
      return;
    }
    if (instances !== null) return;
    const activeWorld = world;
    const waterLevel = activeWorld.water.snapshot().level;
    const colors: ColorInput[] = ['#ffbd63', '#7fe3ff', '#ff946d', '#ffe08a'];
    const transforms: InstanceTransform[] = [];
    const centerX = 21;
    const centerZ = 33;
    for (let i = 0; i < 26; i += 1) {
      const angle = (i / 26) * Math.PI * 2;
      const radius = 4.2 + (i % 3) * 0.65;
      const x = centerX + Math.cos(angle) * radius;
      const z = centerZ + Math.sin(angle) * radius;
      const height = activeWorld.terrain.heightAt(x, z);
      const baseY = Math.max(height, waterLevel + 0.05) - 0.1;
      const scale = 0.65 + ((i * 37) % 10) / 14;
      transforms.push({
        position: [x, baseY + 1.05 * scale, z],
        rotation: [((i * 13) % 10) - 5, i * 31, ((i * 7) % 10) - 5],
        scale: [scale, scale * (0.9 + ((i * 3) % 5) / 10), scale],
        color: colors[i % colors.length]!,
      });
    }
    instances = activeWorld.instancing.add({
      name: 'Demo crystals',
      geometry: 'cone',
      size: [0.68, 2.1, 0.68],
      color: '#ffffff',
      roughness: 0.35,
      metalness: 0.15,
      transforms,
      castShadow: true,
    });
  };

  const applyBatch = (): void => {
    if (world === null) return;
    if (!state.batch) {
      batch?.dispose();
      batch = null;
      return;
    }
    if (batch !== null) return;
    const activeWorld = world;
    const waterLevel = activeWorld.water.snapshot().level;
    const parts: BatchPart[] = [];
    const centerX = 7;
    const centerZ = 28;
    for (let i = 0; i < 28; i += 1) {
      const angle = (i / 28) * Math.PI * 2;
      const radius = 4.6 + (i % 4) * 0.45;
      const x = centerX + Math.cos(angle) * radius;
      const z = centerZ + Math.sin(angle) * radius;
      const height = activeWorld.terrain.heightAt(x, z);
      const baseY = Math.max(height, waterLevel + 0.05);
      const tall = 0.7 + ((i * 17) % 10) / 7;
      parts.push({
        geometry: i % 4 === 0 ? 'cylinder' : 'box',
        size: [0.9 + ((i * 11) % 7) / 10, tall, 0.8 + ((i * 5) % 6) / 10],
        position: [x, baseY + tall / 2 - 0.12, z],
        rotation: [0, (i * 29) % 180, ((i * 7) % 7) - 3],
        color: i % 3 === 0 ? '#737b8c' : '#8f96a4',
      });
    }
    batch = activeWorld.batching.add({
      name: 'Demo merged ruins',
      parts,
      castShadow: true,
    });
  };

  const buildWorld = (): void => {
    world?.dispose();
    world = null;
    occluder = null;
    instances = null;
    batch = null;
    world = nexus.worlds.create(scene, {
      tier: state.tier,
      seed: 1337,
      size: 96,
      sky: { timeOfDay: state.timeOfDay, azimuth: -150 },
      weather: { type: state.weather, transitionSeconds: 0 },
      streaming: { enabled: state.streaming, radius: STREAM_RADIUS },
      culling: { frustum: state.culling, occlusion: state.culling },
    });
    applyOccluder();
    applyCrystals();
    applyBatch();
    updateButtons();
    updateWeatherStatus();
  };

  const refreshMetrics = (): void => {
    if (world === null) return;
    const measurement = world.measure();
    const weather = world.weather.snapshot();
    const drawCalls = measurement.drawCalls;
    metricDraw.textContent = formatNumber(drawCalls);
    metricTriangles.textContent = formatNumber(measurement.triangles);
    metricGeometries.textContent = `${measurement.geometries} / ${measurement.textures}`;
    metricMemory.textContent = `${(measurement.totalBytes / 1048576).toFixed(1)} MB`;
    metricResident.textContent = `${(measurement.residentBytes / 1024).toFixed(1)} KB`;
    metricSectors.textContent = `${measurement.loadedSectors}/${measurement.totalSectors} loaded · ${measurement.visibleSectors} visible`;
    metricCulled.textContent = `frustum ${measurement.frustumCulled} · occlusion ${measurement.occlusionCulled} · streamed ${measurement.streamingHidden}`;
    metricWeather.textContent = weather.transitioning
      ? `${weather.type} · ${Math.round(weather.progress * 100)}%`
      : weather.type;
    liveStats.textContent = `${formatNumber(drawCalls)} draw calls · ${(measurement.totalBytes / 1048576).toFixed(1)} MB · ${state.tier}`;
    updateWeatherStatus();
  };

  const setTier = (tier: WorldTier): void => {
    if (disposed) return;
    if (!TIERS.includes(tier)) throw new Error(`Unknown tier: ${String(tier)}`);
    if (state.tier === tier) return;
    state.tier = tier;
    buildWorld();
  };

  const setWeather = (type: WeatherType, transitionSeconds = 2.2): void => {
    if (disposed || world === null) return;
    if (!WEATHERS.includes(type)) throw new Error(`Unknown weather: ${String(type)}`);
    state.weather = type;
    world.weather.configure({ type, transitionSeconds });
    updateButtons();
    updateWeatherStatus();
  };

  const setTimeOfDay = (hours: number): void => {
    if (disposed || world === null) return;
    if (!Number.isFinite(hours)) throw new Error('Time of day must be a finite number.');
    state.timeOfDay = Math.min(24, Math.max(0, hours));
    world.sky.configure({ timeOfDay: state.timeOfDay });
    updateButtons();
  };

  const setToggle = (key: ToggleKey, enabled?: boolean): void => {
    if (disposed || world === null) return;
    const next = enabled ?? !state[key];
    state[key] = next;
    if (key === 'streaming') {
      world.streaming.configure({ enabled: state.streaming });
    } else if (key === 'culling') {
      world.sectors.setCulling({ frustum: state.culling, occlusion: state.culling });
    } else if (key === 'orbit') {
      if (!state.orbit) {
        camera.setPosition(CAMERA_HOME[0], CAMERA_HOME[1], CAMERA_HOME[2]);
        camera.lookAt(CAMERA_TARGET[0], CAMERA_TARGET[1], CAMERA_TARGET[2]);
      }
    } else if (key === 'occluder') {
      applyOccluder();
    } else if (key === 'crystals') {
      applyCrystals();
    } else if (key === 'batch') {
      applyBatch();
    }
    updateButtons();
    refreshMetrics();
  };

  const handle: WorldDemoHandle = {
    nexus,
    scene,
    get ready() {
      return !disposed;
    },
    get disposed() {
      return disposed;
    },
    get state() {
      return { ...state };
    },
    getWorld() {
      return world;
    },
    setTier,
    setWeather,
    setTimeOfDay,
    setToggle,
    async dispose() {
      if (disposedFlag) return;
      disposedFlag = true;
      disposed = true;
      world?.dispose();
      world = null;
      occluder = null;
      instances = null;
      batch = null;
      document.body.dataset['state'] = 'disposed';
      await nexus.dispose();
      liveStats.textContent = 'Disposed';
      weatherStatus.textContent = 'Disposed';
    },
  };
  window.__nexusWorld = handle;

  byId<HTMLDivElement>('tier-buttons').addEventListener('click', (event) => {
    const target = (event.target as HTMLElement).closest<HTMLButtonElement>('[data-tier]');
    if (target?.dataset['tier'] !== undefined) setTier(target.dataset['tier'] as WorldTier);
  });
  byId<HTMLDivElement>('weather-buttons').addEventListener('click', (event) => {
    const target = (event.target as HTMLElement).closest<HTMLButtonElement>('[data-weather]');
    if (target?.dataset['weather'] !== undefined) setWeather(target.dataset['weather'] as WeatherType);
  });
  byId<HTMLDivElement>('toggle-buttons').addEventListener('click', (event) => {
    const target = (event.target as HTMLElement).closest<HTMLButtonElement>('[data-toggle]');
    const key = target?.dataset['toggle'] as ToggleKey | undefined;
    if (key !== undefined) setToggle(key);
  });
  timeSlider.addEventListener('input', () => {
    setTimeOfDay(Number(timeSlider.value));
  });

  buildWorld();
  updateButtons();
  nexus.start();
  document.body.dataset['state'] = 'ready';
  fatal.hidden = true;

  nexus.on('frame', (frame) => {
    if (disposed || world === null) return;
    elapsed += frame.delta;
    if (state.orbit && !reducedMotion) {
      const angle = Math.sin(elapsed * 0.07) * 0.3;
      const radius = 65.5;
      camera.setPosition(
        12 + Math.sin(angle) * radius,
        14.4 + Math.sin(elapsed * 0.11) * 1.0,
        -12 + Math.cos(angle) * radius,
      );
      camera.lookAt(12, 0, -12);
    }
    uiClock += frame.delta;
    if (uiClock >= 0.2) {
      uiClock = 0;
      refreshMetrics();
    }
  });
  nexus.on('error', (event) => {
    showFatal(event.error.message);
  });

  refreshMetrics();

  window.addEventListener('pagehide', () => {
    if (!disposedFlag) void handle.dispose();
  });
}

void main().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : String(error);
  window.__nexusWorldError = message;
  document.body.dataset['state'] = 'error';
  const fatal = document.getElementById('fatal');
  const fatalMessage = document.getElementById('fatal-message');
  if (fatal !== null) fatal.hidden = false;
  if (fatalMessage !== null) fatalMessage.textContent = message;
  const reload = document.getElementById('fatal-reload');
  reload?.addEventListener('click', () => window.location.reload());
  console.error(error);
});
