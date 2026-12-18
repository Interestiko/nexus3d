import { createNexus } from '../src/index.js';
import type {
  Backend,
  Nexus,
  NexusStats,
  PipelineState,
  WeatherType,
} from '../src/index.js';
import { createInteriorScene } from './scenes/interior.js';
import { createLandscapeScene } from './scenes/landscape.js';
import { createBayScene } from './scenes/bay.js';
import { createGalleryScene } from './scenes/gallery.js';
import { TextureCache, clamp, effectsWith } from './scenes/common.js';
import {
  applyOrbit,
  cloneOrbit,
  orbitBy,
  orbitFromPreset,
  orbitPosition,
  zoomBy,
} from './scenes/orbit.js';
import type { OrbitView } from './scenes/orbit.js';
import { SHOWCASE_EFFECT_IDS } from './scenes/types.js';
import type {
  ShowcaseEffectId,
  ShowcaseEffects,
  ShowcaseQuality,
  ShowcaseSceneId,
  ShowcaseSceneRuntime,
  ShowcaseSceneSnapshot,
} from './scenes/types.js';

/** Live or fixed capture mode. */
export type ShowcaseMode = 'live' | 'capture';

/** Public control state of the final showcase. */
export interface ShowcaseState {
  /** Active scene id. */
  scene: ShowcaseSceneId;
  /** Active quality tier. */
  quality: ShowcaseQuality;
  /** Active camera preset id. */
  view: string;
  /** Current effect toggle states of the active scene. */
  effects: ShowcaseEffects;
  /** Live loop or fixed capture mode. */
  mode: ShowcaseMode;
  /** True when the fixed capture frame is rendered and presented. */
  captureReady: boolean;
  /** Landscape time of day in hours. */
  timeOfDay: number;
  /** Landscape weather state. */
  weather: WeatherType;
}

/** Fixed capture metadata. */
export interface ShowcaseCaptureSnapshot {
  /** True while capture mode is active. */
  readonly active: boolean;
  /** True after the fixed capture frame is rendered. */
  readonly ready: boolean;
  /** Capture width in CSS pixels. */
  readonly width: number;
  /** Capture height in CSS pixels. */
  readonly height: number;
  /** Drawing buffer width in pixels. */
  readonly pixelWidth: number;
  /** Drawing buffer height in pixels. */
  readonly pixelHeight: number;
  /** Captured scene id. */
  readonly scene: ShowcaseSceneId;
  /** Captured quality tier. */
  readonly quality: ShowcaseQuality;
  /** Captured camera preset. */
  readonly view: string;
  /** Captured effect toggles. */
  readonly effects: ShowcaseEffects;
}

/** Complete snapshot returned by `window.__nexusShowcaseFinal.snapshot()`. */
export interface ShowcaseSnapshot {
  /** Selected graphics backend. */
  readonly backend: Backend;
  /** True after the initial scene is ready. */
  readonly ready: boolean;
  /** True after disposal. */
  readonly disposed: boolean;
  /** Recorded frame count. */
  readonly frames: number;
  /** Control state copy. */
  readonly state: ShowcaseState;
  /** Active scene metadata, or null before the first build. */
  readonly scene: {
    readonly id: ShowcaseSceneId;
    readonly title: string;
    readonly eyebrow: string;
    readonly description: string;
    readonly presets: readonly string[];
    readonly defaultPreset: string;
    readonly colorGrading?: string;
    readonly info: ShowcaseSceneSnapshot;
  } | null;
  /** Camera orbit values tracked by the showcase. */
  readonly camera: {
    readonly position: [number, number, number];
    readonly target: [number, number, number];
    readonly fov: number;
    readonly preset: string;
  } | null;
  /** Pipeline state with resolved effect settings and fallback flags. */
  readonly pipeline: PipelineState;
  /** Engine statistics. */
  readonly stats: NexusStats;
  /** Capture metadata. */
  readonly capture: ShowcaseCaptureSnapshot;
  /** Engine errors reported during the session. */
  readonly errors: readonly string[];
}

/** Test and automation handle exposed as `window.__nexusShowcaseFinal`. */
export interface ShowcaseHandle {
  /** Engine handle. */
  readonly nexus: Nexus;
  /** Selected graphics backend. */
  readonly backend: Backend;
  /** True after the initial scene is ready. */
  readonly ready: boolean;
  /** True after disposal. */
  readonly disposed: boolean;
  /** Control state copy. */
  readonly state: ShowcaseState;
  /** Returns a full snapshot. */
  snapshot(): ShowcaseSnapshot;
  /** Builds (if needed) and activates a scene. */
  ensureScene(scene: ShowcaseSceneId, options?: { presetId?: string }): Promise<void>;
  /** Changes the quality tier. */
  setQuality(quality: ShowcaseQuality): void;
  /** Applies a fixed camera preset of the active scene. */
  setView(viewId: string): void;
  /** Toggles or sets one effect. */
  setEffect(effect: ShowcaseEffectId, enabled?: boolean): void;
  /** Sets the landscape time of day in hours. */
  setTimeOfDay(hours: number): void;
  /** Sets the landscape weather state. */
  setWeather(weather: WeatherType): void;
  /** Enters the fixed 1280 × 720 capture mode. */
  enterCapture(): Promise<void>;
  /** Leaves capture mode and resumes the live loop. */
  exitCapture(): Promise<void>;
  /** Renders the fixed frame and returns a PNG data URL. */
  captureDataUrl(): Promise<string>;
  /** Saves the fixed frame as a PNG download and returns the file name. */
  savePng(): Promise<string>;
  /** Stops the loop and releases every scene and engine resource. */
  dispose(): Promise<void>;
}

declare global {
  interface Window {
    __nexusShowcaseFinal?: ShowcaseHandle;
    __nexusShowcaseFinalError?: string;
  }
}

const SCENE_IDS: readonly ShowcaseSceneId[] = ['interior', 'landscape', 'bay', 'gallery'];
const QUALITIES: readonly ShowcaseQuality[] = ['low', 'medium', 'high'];
const WEATHERS: readonly WeatherType[] = ['clear', 'cloudy', 'rain', 'storm', 'snow', 'fog'];
const CAPTURE_WIDTH = 1280;
const CAPTURE_HEIGHT = 720;
const DEFAULT_TIME_OF_DAY = 18.0;

function byId<T extends HTMLElement>(id: string): T {
  const element = document.getElementById(id);
  if (element === null) throw new Error(`Missing #${id}`);
  return element as T;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function parseScene(value: string | null): ShowcaseSceneId {
  return SCENE_IDS.includes(value as ShowcaseSceneId) ? (value as ShowcaseSceneId) : 'interior';
}

function parseQuality(value: string | null): ShowcaseQuality {
  return QUALITIES.includes(value as ShowcaseQuality) ? (value as ShowcaseQuality) : 'medium';
}

function parseWeather(value: string | null): WeatherType {
  return WEATHERS.includes(value as WeatherType) ? (value as WeatherType) : 'clear';
}

function parseHours(value: string | null, fallback: number): number {
  if (value === null) return fallback;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? clamp(parsed, 0, 24) : fallback;
}

function nextFrame(): Promise<void> {
  return new Promise((resolve) => {
    requestAnimationFrame(() => {
      resolve();
    });
  });
}

async function main(): Promise<void> {
  const canvas = byId<HTMLCanvasElement>('stage');
  const params = new URLSearchParams(window.location.search);
  const backend = params.get('backend') === 'webgl2' ? 'webgl2' : 'auto';
  const captureParam = params.get('capture') === '1';
  const initialPresetParam = params.get('view');
  const loading = byId<HTMLDivElement>('loading');
  const captureBar = byId<HTMLDivElement>('capture-bar');
  const captureLabel = byId<HTMLSpanElement>('capture-label');
  const toast = byId<HTMLDivElement>('toast');
  const badge = byId<HTMLDivElement>('backend-badge');
  const liveStats = byId<HTMLDivElement>('live-stats');
  const sceneTitle = byId<HTMLHeadingElement>('scene-title');
  const sceneTagline = byId<HTMLParagraphElement>('scene-tagline');
  const sceneDescription = byId<HTMLParagraphElement>('scene-description');
  const qualityNote = byId<HTMLParagraphElement>('quality-note');
  const effectsNote = byId<HTMLParagraphElement>('effects-note');
  const extrasSection = byId<HTMLElement>('extras-section');
  const viewButtons = byId<HTMLDivElement>('view-buttons');
  const timeSlider = byId<HTMLInputElement>('time-slider');
  const timeValue = byId<HTMLOutputElement>('time-value');
  const mQuality = byId<HTMLElement>('m-quality');
  const mFrame = byId<HTMLElement>('m-frame');
  const mContent = byId<HTMLElement>('m-content');
  const mMemory = byId<HTMLElement>('m-memory');
  const mEffects = byId<HTMLElement>('m-effects');
  const mScene = byId<HTMLElement>('m-scene');

  const errors: string[] = [];
  let disposed = false;
  let ready = false;
  let pureCapture = captureParam;
  // TSL `time` nodes (fog effect, weather, particles) read performance.now() inside three's
  // node frame. Capture mode pins the clock while rendering so repeated loads produce the
  // same pixels. Pure capture pins the whole page clock before the engine initializes; a
  // capture entered from live mode freezes the clock at the moment it is entered.
  const nativeNow = performance.now.bind(performance);
  const freezePageClock = (fixed: number): void => {
    Object.defineProperty(performance, 'now', {
      configurable: true,
      writable: true,
      value: () => fixed,
    });
  };
  const unfreezePageClock = (): void => {
    Reflect.deleteProperty(performance, 'now');
  };
  if (captureParam) freezePageClock(1000);
  let frozenClock: number | null = captureParam ? 1000 : null;
  const state: ShowcaseState = {
    scene: parseScene(params.get('scene')),
    quality: parseQuality(params.get('quality')),
    view: '',
    effects: effectsWith({}),
    mode: 'live',
    captureReady: false,
    timeOfDay: parseHours(params.get('time'), DEFAULT_TIME_OF_DAY),
    weather: parseWeather(params.get('weather')),
  };

  let toastTimer: number | null = null;
  const showToast = (message: string): void => {
    toast.textContent = message;
    toast.hidden = false;
    if (toastTimer !== null) window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => {
      toast.hidden = true;
      toastTimer = null;
    }, 3200);
  };

  const setLoading = (visible: boolean, message = 'Building scene…'): void => {
    loading.textContent = message;
    loading.hidden = !visible;
  };

  const nexus: Nexus = await createNexus({
    canvas,
    backend,
    pixelRatio: 1,
    antialias: true,
    shadows: true,
    toneMapping: 'aces',
    exposure: 1.04,
  });

  badge.dataset['backend'] = nexus.backend;
  badge.textContent = nexus.backend === 'webgpu' ? 'WebGPU' : 'WebGL2';

  const textures = new TextureCache(nexus);
  const runtimes = new Map<ShowcaseSceneId, ShowcaseSceneRuntime>();
  const sceneEffects = new Map<ShowcaseSceneId, ShowcaseEffects>();
  const sceneViews = new Map<ShowcaseSceneId, { viewId: string; orbit: OrbitView }>();

  let active: ShowcaseSceneRuntime | null = null;
  let currentOrbit: OrbitView = {
    target: [0, 1, 0],
    radius: 5,
    azimuth: 0,
    elevation: 0.2,
    fov: 50,
  };
  let preCaptureOrbit: { viewId: string; orbit: OrbitView } | null = null;
  let elapsed = 0;
  let uiClock = 0;
  let queue: Promise<void> = Promise.resolve();

  const buildScene = async (id: ShowcaseSceneId): Promise<ShowcaseSceneRuntime> => {
    switch (id) {
      case 'interior':
        return createInteriorScene(nexus, textures);
      case 'landscape': {
        const runtime = await createLandscapeScene(nexus, textures);
        runtime.setTimeOfDay?.(state.timeOfDay);
        runtime.setWeather?.(state.weather, 0);
        return runtime;
      }
      case 'bay':
        return createBayScene(nexus, textures);
      case 'gallery':
        return createGalleryScene(nexus, textures);
    }
  };

  const applyPipeline = (): void => {
    if (active === null) return;
    nexus.pipeline.configure({
      quality: state.quality,
      ...active.pipelineOptions(state.effects, state.quality),
    });
  };

  const renderCaptureFrames = (count = 4): void => {
    for (let index = 0; index < count; index += 1) nexus.renderFrame(0);
  };

  const refreshCapture = (): void => {
    if (active === null || state.mode !== 'capture') return;
    active.prepareCapture();
    nexus.resize();
    renderCaptureFrames();
  };

  const captureSummary = (): string =>
    `${active?.title ?? state.scene} · ${state.quality} · ${state.view} · ${CAPTURE_WIDTH} × ${CAPTURE_HEIGHT} · ${nexus.backend === 'webgpu' ? 'WebGPU' : 'WebGL2'}`;

  const describeHierarchy = (info: ShowcaseSceneSnapshot): string => {
    const extras = info.extras;
    const medium = String(extras['mediumDetail'] ?? 0);
    const high = String(extras['highDetail'] ?? 0);
    if (info.id === 'landscape') {
      const weather = typeof extras['weather'] === 'string' ? extras['weather'] : 'clear';
      const loaded = Number(extras['loadedSectors'] ?? 0);
      const total = Number(extras['totalSectors'] ?? 16);
      const hours = Number(extras['timeOfDay'] ?? state.timeOfDay);
      return `${String(extras['worldTier'] ?? info.quality)} tier · ${loaded}/${total} sectors · ${weather} · ${hours.toFixed(1)} h`;
    }
    if (info.id === 'gallery') {
      return `${String(extras['exhibits'] ?? 8)} material orbs · ${medium} medium / ${high} high details`;
    }
    if (info.id === 'interior') {
      return `living room · ${medium} medium / ${high} high details · ${extras['particles'] === true ? 'dust on' : 'dust off'}`;
    }
    return `cargo + structures · ${medium} medium / ${high} high details · ${extras['particles'] === true ? 'motes on' : 'motes off'}`;
  };

  const updateStats = (): void => {
    const stats = nexus.stats.snapshot();
    const pipeline = nexus.pipeline.snapshot();
    const info = active?.snapshot() ?? null;
    const backendName = nexus.backend === 'webgpu' ? 'WebGPU' : 'WebGL2';
    liveStats.textContent = `${backendName} · ${stats.fps.toFixed(0)} fps · ${info !== null ? `${info.objects} objects` : 'loading'} · ${state.quality}`;
    if (info === null) return;
    mQuality.textContent = state.quality;
    mFrame.textContent = `${stats.fps.toFixed(0)} fps · ${stats.frameTimeMs.toFixed(1)} ms`;
    mContent.textContent = `${info.objects} objects · ${info.assets} assets · ${info.lights} lights`;
    mMemory.textContent = `${formatBytes(stats.memory.totalBytes)} · ${stats.memory.geometries} geo · ${stats.memory.textures} tex`;
    mEffects.textContent = pipeline.effects.length === 0 ? 'none' : pipeline.effects.join(' · ');
    mScene.textContent = describeHierarchy(info);
  };

  const renderViewButtons = (runtime: ShowcaseSceneRuntime): void => {
    viewButtons.replaceChildren();
    for (const preset of runtime.presets) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'toggle-btn';
      button.dataset['view'] = preset.id;
      button.textContent = preset.label;
      button.setAttribute('aria-pressed', String(preset.id === state.view));
      button.addEventListener('click', () => {
        setView(preset.id);
      });
      viewButtons.appendChild(button);
    }
  };

  const updateUi = (): void => {
    for (const tab of document.querySelectorAll<HTMLButtonElement>('#scene-tabs [data-scene]')) {
      const selected = tab.dataset['scene'] === state.scene;
      tab.setAttribute('aria-selected', String(selected));
      tab.tabIndex = selected ? 0 : -1;
    }
    for (const button of document.querySelectorAll<HTMLButtonElement>('#quality-buttons [data-quality]')) {
      button.setAttribute('aria-pressed', String(button.dataset['quality'] === state.quality));
    }
    for (const button of document.querySelectorAll<HTMLButtonElement>('#effect-buttons [data-effect]')) {
      const id = button.dataset['effect'] as ShowcaseEffectId | undefined;
      button.setAttribute('aria-pressed', String(id !== undefined && state.effects[id]));
    }
    for (const button of document.querySelectorAll<HTMLButtonElement>('#weather-buttons [data-weather]')) {
      button.setAttribute('aria-pressed', String(button.dataset['weather'] === state.weather));
    }
    for (const button of viewButtons.querySelectorAll<HTMLButtonElement>('[data-view]')) {
      button.setAttribute('aria-pressed', String(button.dataset['view'] === state.view));
    }
    extrasSection.hidden = active?.extraControl !== 'landscape';
    timeSlider.value = String(state.timeOfDay);
    timeValue.textContent = String(Math.round(state.timeOfDay * 100) / 100);
    qualityNote.textContent = active?.id === 'landscape'
      ? 'Low, medium and high rebuild the world at the matching world tier.'
      : 'Render scale, detail objects and shadows follow this tier.';
    effectsNote.textContent = 'Effects apply to the active scene and update at runtime.';
    if (active !== null) {
      sceneTitle.textContent = active.title;
      sceneTagline.textContent = `${active.eyebrow}`;
      sceneDescription.textContent = active.description;
    }
    captureLabel.textContent = captureSummary();
    captureBar.hidden = !(state.mode === 'capture' && !pureCapture);
    updateStats();
  };

  const setView = (viewId: string): void => {
    if (active === null) return;
    const preset = active.presets.find((item) => item.id === viewId);
    if (preset === undefined) return;
    currentOrbit = orbitFromPreset(preset);
    applyOrbit(active.camera, currentOrbit);
    state.view = preset.id;
    sceneViews.set(active.id, { viewId: preset.id, orbit: cloneOrbit(currentOrbit) });
    if (state.mode === 'capture') {
      refreshCapture();
      state.captureReady = true;
    }
    updateUi();
  };

  const setQuality = (next: ShowcaseQuality): void => {
    if (!QUALITIES.includes(next)) return;
    state.quality = next;
    if (active !== null) {
      active.setQuality(next);
      applyPipeline();
      if (state.mode === 'capture') {
        refreshCapture();
        state.captureReady = true;
      }
    }
    updateUi();
  };

  const setEffect = (effect: ShowcaseEffectId, enabled?: boolean): void => {
    if (!SHOWCASE_EFFECT_IDS.includes(effect)) return;
    const next = enabled ?? !state.effects[effect];
    state.effects[effect] = next;
    const stored = sceneEffects.get(state.scene);
    if (stored !== undefined) stored[effect] = next;
    applyPipeline();
    if (state.mode === 'capture') {
      refreshCapture();
      state.captureReady = true;
    }
    updateUi();
  };

  const setTimeOfDay = (hours: number): void => {
    if (!Number.isFinite(hours)) return;
    state.timeOfDay = clamp(hours, 0, 24);
    active?.setTimeOfDay?.(state.timeOfDay);
    if (state.mode === 'capture') {
      refreshCapture();
      state.captureReady = true;
    }
    updateUi();
  };

  const setWeather = (weather: WeatherType): void => {
    if (!WEATHERS.includes(weather)) return;
    state.weather = weather;
    active?.setWeather?.(weather, state.mode === 'capture' ? 0 : 0.8);
    if (state.mode === 'capture') {
      refreshCapture();
      state.captureReady = true;
    }
    updateUi();
  };

  const storeCurrentOrbit = (): void => {
    if (active === null) return;
    const stored = sceneViews.get(active.id);
    if (stored === undefined) {
      sceneViews.set(active.id, { viewId: state.view, orbit: cloneOrbit(currentOrbit) });
    } else {
      stored.orbit = cloneOrbit(currentOrbit);
    }
  };

  const activate = async (
    runtime: ShowcaseSceneRuntime,
    options: { presetId?: string } = {},
  ): Promise<void> => {
    active = runtime;
    state.scene = runtime.id;
    nexus.scenes.setActive(runtime.scene);

    let fx = sceneEffects.get(runtime.id);
    if (fx === undefined) {
      fx = { ...runtime.defaultEffects };
      sceneEffects.set(runtime.id, fx);
    }
    state.effects = fx;

    const extras = runtime.extras();
    if (extras.timeOfDay !== undefined) state.timeOfDay = extras.timeOfDay;
    if (extras.weather !== undefined) state.weather = extras.weather;

    runtime.setQuality(state.quality);
    applyPipeline();

    const wantedId = options.presetId ?? sceneViews.get(runtime.id)?.viewId ?? runtime.defaultPreset;
    const preset =
      runtime.presets.find((item) => item.id === wantedId) ??
      runtime.presets.find((item) => item.id === runtime.defaultPreset) ??
      runtime.presets[0];
    if (preset === undefined) throw new Error('Scene has no camera presets.');
    state.view = preset.id;
    currentOrbit = orbitFromPreset(preset);
    applyOrbit(runtime.camera, currentOrbit);
    sceneViews.set(runtime.id, { viewId: preset.id, orbit: cloneOrbit(currentOrbit) });
    renderViewButtons(runtime);

    if (state.mode === 'capture') {
      runtime.prepareCapture();
      nexus.resize();
      renderCaptureFrames();
      state.captureReady = true;
      await nextFrame();
    } else {
      runtime.prepareLive();
      elapsed = 0;
      uiClock = 0;
      nexus.start();
    }
    updateUi();
  };

  const ensureScene = (
    sceneId: ShowcaseSceneId,
    options: { presetId?: string | null } = {},
  ): Promise<void> => {
    if (!SCENE_IDS.includes(sceneId)) {
      return Promise.reject(new Error(`Unknown showcase scene: ${String(sceneId)}`));
    }
    if (disposed) return Promise.resolve();
    const task = queue.then(async () => {
      let runtime = runtimes.get(sceneId);
      if (runtime === undefined) {
        setLoading(true, `Building ${sceneId} scene…`);
        try {
          runtime = await buildScene(sceneId);
        } finally {
          setLoading(false);
        }
        runtimes.set(sceneId, runtime);
      }
      const presetId = options.presetId ?? undefined;
      await activate(runtime, presetId !== undefined ? { presetId } : {});
      setLoading(false);
    });
    queue = task.catch(() => undefined);
    return task;
  };

  const enterCapture = async (): Promise<void> => {
    if (state.mode === 'capture' || active === null) return;
    const stored = sceneViews.get(active.id);
    preCaptureOrbit =
      stored !== undefined ? { viewId: stored.viewId, orbit: cloneOrbit(stored.orbit) } : null;
    state.mode = 'capture';
    state.captureReady = false;
    if (frozenClock === null) frozenClock = nativeNow();
    // Freeze the page clock for the whole capture session so three's internal animation tick
    // cannot advance shader time between repeated captures.
    freezePageClock(frozenClock);
    nexus.stop();
    document.body.classList.add('capture');
    if (pureCapture) document.body.classList.add('pure-capture');
    document.body.dataset['mode'] = 'capture';
    const preset =
      active.presets.find((item) => item.id === state.view) ?? active.presets[0];
    if (preset !== undefined) {
      currentOrbit = orbitFromPreset(preset);
      applyOrbit(active.camera, currentOrbit);
      sceneViews.set(active.id, { viewId: preset.id, orbit: cloneOrbit(currentOrbit) });
    }
    refreshCapture();
    await nextFrame();
    await nextFrame();
    state.captureReady = true;
    updateUi();
  };

  const exitCapture = async (): Promise<void> => {
    if (state.mode !== 'capture') return;
    state.mode = 'live';
    state.captureReady = false;
    document.body.classList.remove('capture', 'pure-capture');
    document.body.dataset['mode'] = 'live';
    captureBar.hidden = true;
    nexus.resize();
    if (active !== null) {
      active.prepareLive();
      if (preCaptureOrbit !== null && preCaptureOrbit.viewId === state.view) {
        currentOrbit = cloneOrbit(preCaptureOrbit.orbit);
        applyOrbit(active.camera, currentOrbit);
        storeCurrentOrbit();
      }
    }
    preCaptureOrbit = null;
    pureCapture = false;
    unfreezePageClock();
    frozenClock = null;
    elapsed = 0;
    uiClock = 0;
    nexus.start();
    updateUi();
  };

  const captureDataUrl = async (): Promise<string> => {
    if (state.mode !== 'capture') await enterCapture();
    if (active === null) throw new Error('No active showcase scene.');
    nexus.renderFrame(0);
    nexus.renderFrame(0);
    return canvas.toDataURL('image/png');
  };

  const savePng = async (): Promise<string> => {
    const dataUrl = await captureDataUrl();
    const filename = `nexus3d-${state.scene}-${state.quality}-${state.view}-${nexus.backend}.png`;
    const response = await fetch(dataUrl);
    const blob = await response.blob();
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    link.style.display = 'none';
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 2000);
    showToast(`Saved ${filename}`);
    return filename;
  };

  const snapshot = (): ShowcaseSnapshot => {
    const stats = nexus.stats.snapshot();
    const pipeline = nexus.pipeline.snapshot();
    const sceneInfo = active?.snapshot() ?? null;
    return {
      backend: nexus.backend,
      ready,
      disposed,
      frames: stats.frames,
      state: {
        ...state,
        effects: { ...state.effects },
      },
      scene:
        active !== null && sceneInfo !== null
          ? {
              id: active.id,
              title: active.title,
              eyebrow: active.eyebrow,
              description: active.description,
              presets: active.presets.map((item) => item.id),
              defaultPreset: active.defaultPreset,
              info: sceneInfo,
            }
          : null,
      camera:
        active !== null
          ? {
              position: orbitPosition(currentOrbit),
              target: [currentOrbit.target[0], currentOrbit.target[1], currentOrbit.target[2]],
              fov: currentOrbit.fov,
              preset: state.view,
            }
          : null,
      pipeline,
      stats,
      capture: {
        active: state.mode === 'capture',
        ready: state.captureReady,
        width: state.mode === 'capture' ? canvas.clientWidth : 0,
        height: state.mode === 'capture' ? canvas.clientHeight : 0,
        pixelWidth: canvas.width,
        pixelHeight: canvas.height,
        scene: state.scene,
        quality: state.quality,
        view: state.view,
        effects: { ...state.effects },
      },
      errors: errors.slice(),
    };
  };

  const handle: ShowcaseHandle = {
    nexus,
    get backend() {
      return nexus.backend;
    },
    get ready() {
      return ready && !disposed;
    },
    get disposed() {
      return disposed;
    },
    get state() {
      return { ...state, effects: { ...state.effects } };
    },
    snapshot,
    ensureScene: (sceneId, options) => ensureScene(sceneId, options),
    setQuality,
    setView,
    setEffect,
    setTimeOfDay,
    setWeather,
    enterCapture,
    exitCapture,
    captureDataUrl,
    savePng,
    async dispose() {
      if (disposed) return;
      disposed = true;
      ready = false;
      state.captureReady = false;
      nexus.stop();
      for (const runtime of runtimes.values()) runtime.dispose();
      runtimes.clear();
      active = null;
      await nexus.dispose();
      document.body.dataset['state'] = 'disposed';
    },
  };
  window.__nexusShowcaseFinal = handle;

  nexus.on('frame', (frame) => {
    if (disposed) return;
    elapsed += frame.delta;
    if (state.mode === 'live' && active !== null) {
      active.update(frame.delta, elapsed, { capture: false });
    }
    uiClock += frame.delta;
    if (uiClock >= 0.2) {
      uiClock = 0;
      updateStats();
    }
  });
  nexus.on('error', (event) => {
    errors.push(`${event.error.code}: ${event.error.message}`);
    showToast(`${event.error.code}: ${event.error.message}`);
  });

  // UI wiring.
  byId<HTMLDivElement>('scene-tabs').addEventListener('click', (event) => {
    const target = (event.target as HTMLElement).closest<HTMLButtonElement>('[data-scene]');
    const id = target?.dataset['scene'] as ShowcaseSceneId | undefined;
    if (id === undefined) return;
    void ensureScene(id).catch((error: unknown) => {
      showToast(error instanceof Error ? error.message : String(error));
    });
  });
  byId<HTMLDivElement>('quality-buttons').addEventListener('click', (event) => {
    const target = (event.target as HTMLElement).closest<HTMLButtonElement>('[data-quality]');
    const quality = target?.dataset['quality'] as ShowcaseQuality | undefined;
    if (quality !== undefined) setQuality(quality);
  });
  byId<HTMLDivElement>('effect-buttons').addEventListener('click', (event) => {
    const target = (event.target as HTMLElement).closest<HTMLButtonElement>('[data-effect]');
    const effect = target?.dataset['effect'] as ShowcaseEffectId | undefined;
    if (effect !== undefined) setEffect(effect);
  });
  byId<HTMLDivElement>('weather-buttons').addEventListener('click', (event) => {
    const target = (event.target as HTMLElement).closest<HTMLButtonElement>('[data-weather]');
    const weather = target?.dataset['weather'] as WeatherType | undefined;
    if (weather !== undefined) setWeather(weather);
  });
  timeSlider.addEventListener('input', () => {
    setTimeOfDay(Number(timeSlider.value));
  });
  byId<HTMLButtonElement>('reset-view').addEventListener('click', () => {
    setView(state.view);
  });
  byId<HTMLButtonElement>('capture-button').addEventListener('click', () => {
    void enterCapture().catch((error: unknown) => {
      showToast(error instanceof Error ? error.message : String(error));
    });
  });
  byId<HTMLButtonElement>('save-png-button').addEventListener('click', () => {
    void savePng().catch((error: unknown) => {
      showToast(error instanceof Error ? error.message : String(error));
    });
  });
  byId<HTMLButtonElement>('exit-capture-button').addEventListener('click', () => {
    void exitCapture();
  });
  byId<HTMLButtonElement>('fatal-reload').addEventListener('click', () => {
    window.location.reload();
  });

  // Camera orbit, zoom and touch support.
  let dragging = false;
  let dragPointer: number | null = null;
  let lastX = 0;
  let lastY = 0;
  canvas.addEventListener('pointerdown', (event) => {
    if (state.mode !== 'live' || active === null || event.button !== 0) return;
    dragging = true;
    dragPointer = event.pointerId;
    lastX = event.clientX;
    lastY = event.clientY;
    try {
      canvas.setPointerCapture(event.pointerId);
    } catch {
      // Pointer capture can fail when the pointer is already released.
    }
  });
  canvas.addEventListener('pointermove', (event) => {
    if (!dragging || dragPointer !== event.pointerId || state.mode !== 'live' || active === null) return;
    const dx = event.clientX - lastX;
    const dy = event.clientY - lastY;
    lastX = event.clientX;
    lastY = event.clientY;
    orbitBy(currentOrbit, dx, dy, active.orbitLimits);
    applyOrbit(active.camera, currentOrbit);
    storeCurrentOrbit();
  });
  const endDrag = (event: PointerEvent): void => {
    if (event.pointerId !== dragPointer) return;
    dragging = false;
    dragPointer = null;
  };
  canvas.addEventListener('pointerup', endDrag);
  canvas.addEventListener('pointercancel', endDrag);
  canvas.addEventListener(
    'wheel',
    (event) => {
      if (state.mode !== 'live' || active === null) return;
      event.preventDefault();
      zoomBy(currentOrbit, event.deltaY, active.orbitLimits);
      applyOrbit(active.camera, currentOrbit);
      storeCurrentOrbit();
    },
    { passive: false },
  );

  window.addEventListener('pagehide', () => {
    if (!disposed) void handle.dispose();
  });

  await ensureScene(state.scene, { presetId: initialPresetParam });
  ready = true;
  document.body.dataset['state'] = 'ready';
  updateUi();
  if (captureParam) {
    pureCapture = true;
    await enterCapture();
  }
}

void main().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : String(error);
  window.__nexusShowcaseFinalError = message;
  document.body.dataset['state'] = 'error';
  const fatal = document.getElementById('fatal');
  const fatalMessage = document.getElementById('fatal-message');
  const loading = document.getElementById('loading');
  if (loading !== null) loading.hidden = true;
  if (fatal !== null) fatal.hidden = false;
  if (fatalMessage !== null) fatalMessage.textContent = message;
  const reload = document.getElementById('fatal-reload');
  reload?.addEventListener('click', () => window.location.reload());
  console.error(error);
});
