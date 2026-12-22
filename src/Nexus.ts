import type { WebGPURenderer } from 'three/webgpu';
import { AnimationManager } from './animations/AnimationManager.js';
import type { AnimationManagerApi } from './animations/types.js';
import { CharacterManager } from './characters/CharacterManager.js';
import { DecalManager } from './decals/DecalManager.js';
import type { DecalManagerApi } from './decals/types.js';
import type { CharacterManagerApi } from './characters/types.js';
import { EnvironmentManager } from './environments/EnvironmentManager.js';
import type { EnvironmentManagerApi } from './environments/types.js';
import { GenerationManager } from './generation/GenerationManager.js';
import type { GenerationManagerApi } from './generation/types.js';
import { LibraryManager } from './library/LibraryManager.js';
import type { AssetLibraryApi } from './library/types.js';
import { ModelingManager } from './modeling/ModelingManager.js';
import type { ModelingApi } from './modeling/types.js';
import { QualityManager } from './quality/QualityManager.js';
import type { QualityValidatorApi } from './quality/types.js';
import { AssetManager } from './assets/AssetManager.js';
import type { AssetManagerApi } from './assets/types.js';
import { Capabilities } from './core/capabilities.js';
import type { CapabilitiesApi } from './core/capabilities.js';
import { getCanvasSize } from './core/canvas.js';
import { Diagnostics } from './core/diagnostics.js';
import type { DiagnosticsApi } from './core/diagnostics.js';
import { EventEmitter } from './core/events.js';
import { NexusError, isNexusError, toNexusError } from './core/errors.js';
import { Stats } from './core/stats.js';
import { readNumber } from './core/validation.js';
import { ToneMappingController } from './core/toneMapping.js';
import type {
  Backend,
  NexusEventMap,
  NexusOptions,
  ResolvedNexusOptions,
  StatsApi,
  ToneMappingApi,
} from './core/types.js';
import { MaterialLibrary } from './materials/MaterialLibrary.js';
import type { MaterialLibraryApi } from './materials/types.js';
import type { PerformanceSceneState, PerformanceWorldCullingState } from './performance/intelligence.js';
import { PerformanceManager } from './performance/PerformanceManager.js';
import type { PerformanceRendererInfo } from './performance/PerformanceManager.js';
import type { PerformanceApi } from './performance/types.js';
import { Pipeline } from './pipeline/Pipeline.js';
import { QUALITY_PROFILES } from './quality/profiles.js';
import type { PipelineApi, PipelineState, ResolvedPipelineOptions } from './pipeline/types.js';
import { AssetRegistry } from './registry/AssetRegistry.js';
import type { AssetRegistryApi } from './registry/types.js';
import type { SceneRuntimeContext } from './scene/context.js';
import { SceneManager } from './scene/SceneManager.js';
import type { SceneManagerApi } from './scene/types.js';
import { TextureManager } from './textures/TextureManager.js';
import type { TextureManagerApi } from './textures/types.js';
import { WorldManager } from './world/WorldManager.js';
import type { WorldManagerApi } from './world/types.js';

function now(): number {
  return typeof performance !== 'undefined' ? performance.now() : Date.now();
}

function pipelineOptionsFromState(state: PipelineState): ResolvedPipelineOptions {
  return {
    quality: state.quality,
    bloom: {
      enabled: state.bloom.enabled,
      strength: state.bloom.strength,
      radius: state.bloom.radius,
      threshold: state.bloom.threshold,
      fallback: state.bloom.fallback,
    },
    vignette: {
      enabled: state.vignette.enabled,
      strength: state.vignette.strength,
      softness: state.vignette.softness,
    },
    ao: {
      enabled: state.ao.enabled,
      radius: state.ao.radius,
      thickness: state.ao.thickness,
      intensity: state.ao.intensity,
      samples: state.ao.samples,
      resolutionScale: state.ao.resolutionScale,
      fallback: state.ao.fallback,
    },
    ssr: {
      enabled: state.ssr.enabled,
      intensity: state.ssr.intensity,
      maxDistance: state.ssr.maxDistance,
      thickness: state.ssr.thickness,
      quality: state.ssr.quality,
      resolutionScale: state.ssr.resolutionScale,
      fallback: state.ssr.fallback,
    },
    gi: {
      enabled: state.gi.enabled,
      intensity: state.gi.intensity,
      radius: state.gi.radius,
      thickness: state.gi.thickness,
      slices: state.gi.slices,
      steps: state.gi.steps,
      resolutionScale: state.gi.resolutionScale,
      fallback: state.gi.fallback,
    },
    contactShadows: {
      enabled: state.contactShadows.enabled,
      intensity: state.contactShadows.intensity,
      maxDistance: state.contactShadows.maxDistance,
      thickness: state.contactShadows.thickness,
      steps: state.contactShadows.steps,
      fallback: state.contactShadows.fallback,
    },
    fog: {
      enabled: state.fog.enabled,
      density: state.fog.density,
      color: state.fog.color,
      scattering: state.fog.scattering,
      height: state.fog.height,
      falloff: state.fog.falloff,
      maxDistance: state.fog.maxDistance,
      fallback: state.fog.fallback,
    },
    dof: {
      enabled: state.dof.enabled,
      focusDistance: state.dof.focusDistance,
      focalLength: state.dof.focalLength,
      bokehScale: state.dof.bokehScale,
      fallback: state.dof.fallback,
    },
    colorGrading: {
      enabled: state.colorGrading.enabled,
      brightness: state.colorGrading.brightness,
      contrast: state.colorGrading.contrast,
      saturation: state.colorGrading.saturation,
      temperature: state.colorGrading.temperature,
      tint: state.colorGrading.tint,
      fallback: state.colorGrading.fallback,
    },
    antiAliasing: {
      enabled: state.antiAliasing.enabled,
      mode: state.antiAliasing.mode,
      fallback: state.antiAliasing.fallback,
    },
  };
}

/** The public engine handle. Create one with {@link createNexus}. */
export class Nexus {
  /** Canvas element owned by the renderer. */
  readonly canvas: HTMLCanvasElement;
  /** Graphics backend selected at runtime. */
  readonly backend: Backend;
  /** Reason WebGPU fell back to WebGL2, or null when no fallback happened. */
  readonly fallbackReason: string | null;
  /** Scene manager at `nx.scenes`. */
  readonly scenes: SceneManagerApi;
  /** Render pipeline at `nx.pipeline`. */
  readonly pipeline: PipelineApi;
  /** Material library at `nx.materials`. */
  readonly materials: MaterialLibraryApi;
  /** Texture library at `nx.textures`. */
  readonly textures: TextureManagerApi;
  /** Asset pipeline at `nx.assets`. */
  readonly assets: AssetManagerApi;
  /** Animation manager at `nx.animations`. */
  readonly animations: AnimationManagerApi;
  /** Outdoor world manager at `nx.worlds`. */
  readonly worlds: WorldManagerApi;
  /** Tone mapping controls at `nx.toneMapping`. */
  readonly toneMapping: ToneMappingApi;
  /** Rendering statistics at `nx.stats`. */
  readonly stats: StatsApi;
  /** Performance controls at `nx.performance`. */
  readonly performance: PerformanceApi;
  /** Runtime capability discovery at `nx.capabilities`. Does not change engine state. */
  readonly capabilities: CapabilitiesApi;
  /** Structured diagnostics at `nx.diagnostics`. Records engine errors, the WebGL2 fallback, and unsupported material compile warnings. */
  readonly diagnostics: DiagnosticsApi;
  /** Central asset registry at `nx.registry`. Read-only and safe after engine disposal. */
  readonly registry: AssetRegistryApi;
  /** Generated characters and original creatures at `nx.characters`. */
  readonly characters: CharacterManagerApi;
  /** Procedural high-detail model builders and presets at `nx.modeling`. */
  readonly modeling: ModelingApi;
  /** Modular detailed interiors at `nx.environments`. */
  readonly environments: EnvironmentManagerApi;
  /** Asset quality validation at `nx.quality`. */
  readonly quality: QualityValidatorApi;
  /** Reusable asset library at `nx.library`. */
  readonly library: AssetLibraryApi;
  /** Optional external asset generation adapters at `nx.generation`. */
  readonly generation: GenerationManagerApi;
  /** Projected decals and surface microdetail at `nx.decals`. */
  readonly decals: DecalManagerApi;

  private readonly renderer: WebGPURenderer;
  private readonly options: ResolvedNexusOptions;
  private readonly events = new EventEmitter<NexusEventMap>();
  private readonly sceneManager: SceneManager;
  private readonly materialLibrary: MaterialLibrary;
  private readonly textureManager: TextureManager;
  private readonly assetManager: AssetManager;
  private readonly animationManager: AnimationManager;
  private readonly worldManager: WorldManager;
  private readonly characterManager: CharacterManager;
  private readonly modelingManager: ModelingManager;
  private readonly environmentManager: EnvironmentManager;
  private readonly qualityManager: QualityManager;
  private readonly libraryManager: LibraryManager;
  private readonly generationManager: GenerationManager;
  private readonly decalManager: DecalManager;
  private readonly toneMappingImpl: ToneMappingController;
  private readonly pipelineImpl: Pipeline;
  private readonly performanceManager: PerformanceManager;
  private readonly statsImpl: Stats;
  private readonly diagnosticsImpl: Diagnostics;
  private readonly capabilitiesImpl: Capabilities;
  private viewport: { width: number; height: number; pixelRatio: number };
  private resizeObserver: ResizeObserver | null = null;
  private windowResizeHandler: (() => void) | null = null;
  private lastTime: number | null = null;
  private inAnimationLoop = false;
  private elapsed = 0;
  private animationUpdateBacklog = 0;
  private frame = 0;
  private lastFrameInfo: PerformanceRendererInfo | null = null;
  private fallbackNotified = false;
  private disposedFlag = false;
  private runningFlag = false;
  private resumeAfterMeasure = false;
  private disposePromise: Promise<void> | null = null;

  private constructor(
    renderer: WebGPURenderer,
    options: ResolvedNexusOptions,
    canvas: HTMLCanvasElement,
    backend: Backend,
    fallbackReason: string | null,
    size: { width: number; height: number },
  ) {
    this.renderer = renderer;
    // Reset once per rendered frame in renderFrameStep so counters include scene, shadow, and effect passes.
    renderer.info.autoReset = false;
    this.options = options;
    this.canvas = canvas;
    this.backend = backend;
    this.fallbackReason = fallbackReason;
    this.viewport = {
      width: size.width,
      height: size.height,
      pixelRatio: options.pixelRatio,
    };
    this.statsImpl = new Stats(backend);
    this.statsImpl.setViewport(size.width, size.height, options.pixelRatio);
    this.stats = this.statsImpl;
    this.diagnosticsImpl = new Diagnostics({ backend, getFrame: () => this.frame });
    this.diagnostics = this.diagnosticsImpl;
    if (fallbackReason !== null) {
      this.diagnosticsImpl.recordBackendFallback(fallbackReason);
    }
    this.textureManager = new TextureManager(
      () => this.disposedFlag,
      () => QUALITY_PROFILES[this.pipelineImpl.snapshot().quality].textureScale,
    );
    this.textures = this.textureManager;
    this.materialLibrary = new MaterialLibrary(
      renderer,
      backend,
      () => ({
        scene: this.sceneManager.getActiveNativeScene(),
        camera: this.sceneManager.getActiveNativeCamera(),
      }),
      () => this.disposedFlag,
      (texture) => this.textureManager.owns(texture),
      (result) => this.diagnosticsImpl.recordUnsupportedMaterial(result),
      (error) => this.diagnosticsImpl.recordError(error),
      (options) => this.textureManager.createSurface(options),
    );
    this.materials = this.materialLibrary;
    this.assetManager = new AssetManager({
      renderer,
      materialLibrary: this.materialLibrary,
      ...(options.decoderPath !== undefined ? { decoderPath: options.decoderPath } : {}),
      isEngineDisposed: () => this.disposedFlag,
    });
    this.assets = this.assetManager;
    this.animationManager = new AnimationManager({
      isEngineDisposed: () => this.disposedFlag,
    });
    this.animations = this.animationManager;
    const sceneContext: SceneRuntimeContext = {
      textures: {
        create: (options) => this.textureManager.create(options),
        load: (url, options) => this.textureManager.load(url, options),
      },
      loadAsset: (url) => this.assetManager.load(url),
      getToneMapping: () => this.toneMappingImpl.snapshot(),
      configureToneMapping: (options) => {
        this.toneMappingImpl.configure(options);
      },
      getPipeline: () => pipelineOptionsFromState(this.pipelineImpl.snapshot()),
      configurePipeline: (options) => {
        this.pipelineImpl.configure(options);
      },
    };
    this.sceneManager = new SceneManager(
      () => (this.viewport.height > 0 ? this.viewport.width / this.viewport.height : 1),
      () => this.disposedFlag,
      this.materialLibrary,
      sceneContext,
    );
    this.scenes = this.sceneManager;
    this.characterManager = new CharacterManager({
      isEngineDisposed: () => this.disposedFlag,
      resolveScene: (scene) => this.sceneManager.resolveScene(scene),
      materials: this.materialLibrary,
    });
    this.characters = this.characterManager;
    this.modelingManager = new ModelingManager({
      isEngineDisposed: () => this.disposedFlag,
      resolveScene: (scene) => this.sceneManager.resolveScene(scene),
      materials: this.materialLibrary,
    });
    this.modeling = this.modelingManager;
    this.environmentManager = new EnvironmentManager({
      isEngineDisposed: () => this.disposedFlag,
      resolveScene: (scene) => this.sceneManager.resolveScene(scene),
      modeling: this.modelingManager,
    });
    this.environments = this.environmentManager;
    this.qualityManager = new QualityManager({
      isEngineDisposed: () => this.disposedFlag,
      resolveScene: (scene) => this.sceneManager.resolveScene(scene),
      getActiveScene: () => {
        const active = this.sceneManager.active;
        return active === null ? null : this.sceneManager.resolveScene(active);
      },
      getAllScenes: () =>
        this.sceneManager.list().flatMap((handle) => {
          try {
            return [this.sceneManager.resolveScene(handle)];
          } catch {
            return [];
          }
        }),
      applyPipelineQuality: (quality) => {
        this.pipelineImpl.configure({ quality });
      },
      materials: this.materialLibrary,
    });
    this.quality = this.qualityManager;
    this.libraryManager = new LibraryManager({
      isEngineDisposed: () => this.disposedFlag,
      modeling: this.modelingManager,
      environments: this.environmentManager,
      characters: this.characterManager,
      assets: this.assetManager,
    });
    this.library = this.libraryManager;
    this.generationManager = new GenerationManager({
      isEngineDisposed: () => this.disposedFlag,
      assets: this.assetManager,
      library: this.libraryManager,
      quality: this.qualityManager,
    });
    this.generation = this.generationManager;
    this.decalManager = new DecalManager({
      isEngineDisposed: () => this.disposedFlag,
      resolveScene: (scene) => this.sceneManager.resolveScene(scene),
      textures: this.textureManager,
    });
    this.decals = this.decalManager;
    this.registry = new AssetRegistry({
      textures: () => this.textureManager.list(),
      materials: () => this.materialLibrary.list(),
      assets: () => this.assetManager.list(),
      instances: () => this.assetManager.listInstances(),
      scenes: () => this.sceneManager.list(),
      materialPresets: () => this.materialLibrary.presets(),
      pendingLoads: () => this.assetManager.pendingRegistryLoads(),
      failedLoads: () => this.assetManager.failedRegistryLoads(),
      texturePendingLoads: () => this.textureManager.pendingRegistryLoads(),
      textureFailedLoads: () => this.textureManager.failedRegistryLoads(),
    });
    this.worldManager = new WorldManager({
      resolveScene: (scene) => this.sceneManager.resolveScene(scene),
      getStats: () => this.statsImpl.snapshot(),
      isEngineDisposed: () => this.disposedFlag,
    });
    this.worlds = this.worldManager;
    this.toneMappingImpl = new ToneMappingController(
      renderer,
      options.toneMapping,
      options.exposure,
      () => this.disposedFlag,
    );
    this.toneMapping = this.toneMappingImpl;
    this.pipelineImpl = new Pipeline(renderer, options.pipeline, () => this.disposedFlag, {
      getActiveScene: () => this.sceneManager.getActiveNativeScene(),
      getActiveCamera: () => this.sceneManager.getActiveNativeCamera(),
      getActiveParticles: () => this.sceneManager.getActiveParticles(),
      pauseLoop: () => {
        this.resumeAfterMeasure = this.runningFlag;
        if (this.runningFlag) this.stop();
      },
      resumeLoop: () => {
        const resume = this.resumeAfterMeasure;
        this.resumeAfterMeasure = false;
        if (resume && !this.disposedFlag) this.start();
      },
    });
    this.pipeline = this.pipelineImpl;
    this.capabilitiesImpl = new Capabilities({
      backend,
      renderer,
      shadowsEnabled: options.shadows,
      fallbackReason,
      getPipelineState: () => this.pipelineImpl.snapshot(),
      getParticleState: () => {
        const active = this.sceneManager.active;
        if (active === null) return { active: false, fallbackActive: false };
        const systems = active.particles.list();
        return {
          active: systems.length > 0,
          fallbackActive: systems.some((system) => system.fallbackActive),
        };
      },
    });
    this.capabilities = this.capabilitiesImpl;
    this.performanceManager = new PerformanceManager(options.performance, {
      getRendererInfo: () => {
        const info = this.renderer.info;
        return {
          drawCalls: this.lastFrameInfo?.drawCalls ?? info.render.drawCalls,
          triangles: this.lastFrameInfo?.triangles ?? info.render.triangles,
          programs: info.memory.programs,
          geometries: info.memory.geometries,
          textures: info.memory.textures,
          renderTargets: info.memory.renderTargets,
          totalBytes: info.memory.total,
        };
      },
      getBackend: () => this.backend,
      getBasePixelRatio: () => this.options.pixelRatio,
      setRenderPixelRatio: (pixelRatio) => {
        this.applyRenderPixelRatio(pixelRatio);
      },
      getPipelineQuality: () => this.pipelineImpl.snapshot().quality,
      setPipelineQuality: (quality) => {
        this.pipelineImpl.configure({ quality });
      },
      compileMaterials: () => this.materialLibrary.compile(),
      resolveWarmUpTarget: (scene) => {
        if (scene !== undefined) {
          const resolved = this.sceneManager.resolveScene(scene);
          const camera = resolved.getActiveNativeCamera();
          if (camera === null) {
            throw new NexusError('NO_ACTIVE_CAMERA', 'The scene has no camera for warm-up.', {
              hint: 'Add a camera with scene.cameras.add().',
            });
          }
          return { scene: resolved.nativeScene, camera, sceneHandle: scene };
        }
        const active = this.sceneManager.active;
        if (active === null) {
          throw new NexusError('NO_ACTIVE_CAMERA', 'Warm-up needs an active scene and camera.', {
            hint: 'Create a scene with a camera and render at least one frame before warm-up.',
          });
        }
        const resolved = this.sceneManager.resolveScene(active);
        const camera = resolved.getActiveNativeCamera();
        if (camera === null) {
          throw new NexusError('NO_ACTIVE_CAMERA', 'The active scene has no camera.', {
            hint: 'Add a camera with scene.cameras.add().',
          });
        }
        return { scene: resolved.nativeScene, camera, sceneHandle: active };
      },
      renderWarmUpFrame: (target) => {
        this.pipelineImpl.render(target.scene, target.camera);
      },
      getAssetCacheBytes: () => this.assetManager.cacheBytes(),
      trimAssetCache: () => this.assetManager.trimCache(),
      emitBudget: (payload) => {
        this.events.emit('budget', payload);
      },
      emitQualityChange: (payload) => {
        this.events.emit('qualitychange', payload);
      },
      isEngineDisposed: () => this.disposedFlag,
      getShadowsEnabled: () => this.options.shadows,
      getPipelineState: () => this.pipelineImpl.snapshot(),
      getPerformanceScene: (scene): PerformanceSceneState | null => {
        const resolved = scene === undefined ? this.sceneManager.active : this.sceneManager.resolveScene(scene);
        if (resolved === null) return null;
        return { sceneId: resolved.id, sceneName: resolved.name, inspection: resolved.inspect() };
      },
      getTextures: () => this.textureManager.list(),
      getWorldCulling: (sceneId): readonly PerformanceWorldCullingState[] =>
        this.worldManager
          .list()
          .filter((world) => !world.disposed && world.sceneId === sceneId)
          .map((world) => {
            const culling = world.snapshot().culling;
            return {
              worldId: world.id,
              worldName: world.name,
              frustum: culling.frustum,
              occlusion: culling.occlusion,
              totalSectors: culling.total,
              loadedSectors: culling.loaded,
              visibleSectors: culling.visible,
              frustumCulledSectors: culling.frustumCulled,
              occlusionCulledSectors: culling.occlusionCulled,
            };
          }),
      isGpuTimingRequested: () => this.options.gpuTiming,
      resolveGpuTiming: async () => {
        if (!this.options.gpuTiming) return null;
        try {
          const value = await this.renderer.resolveTimestampsAsync('render');
          return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : null;
        } catch {
          return null;
        }
      },
    });
    this.performance = this.performanceManager;
    this.setupResize();
  }

  /** True after `dispose()` starts. */
  get disposed(): boolean {
    return this.disposedFlag;
  }

  /** True while the animation loop runs. */
  get running(): boolean {
    return this.runningFlag;
  }

  /** Starts the animation loop. Emits `backendfallback` once when WebGL2 was chosen. */
  start(): this {
    if (this.disposedFlag) {
      throw new NexusError('DISPOSED', 'This Nexus3D instance is disposed.', {
        hint: 'Create a new instance with createNexus().',
      });
    }
    if (this.runningFlag) return this;

    if (this.fallbackReason !== null && !this.fallbackNotified) {
      this.fallbackNotified = true;
      this.events.emit('backendfallback', {
        requested: this.options.backend,
        actual: this.backend,
        reason: this.fallbackReason,
      });
    }

    this.runningFlag = true;
    this.statsImpl.setRunning(true);
    this.lastTime = null;
    void this.renderer.setAnimationLoop(this.animationLoop).catch((error) => {
      this.handleError(error);
    });
    return this;
  }

  /** Stops the animation loop without disposing the engine. */
  stop(): this {
    if (this.disposedFlag) return this;
    this.runningFlag = false;
    this.statsImpl.setRunning(false);
    this.lastTime = null;
    void this.renderer.setAnimationLoop(null).catch(() => undefined);
    return this;
  }

  /** Runs one frame with `deltaSeconds` and returns this engine. */
  renderFrame(deltaSeconds = 0): this {
    try {
      return this.renderFrameStep(deltaSeconds);
    } catch (error) {
      if (isNexusError(error)) this.diagnosticsImpl.recordError(error);
      throw error;
    }
  }

  private renderFrameStep(deltaSeconds: number): this {
    if (this.disposedFlag) {
      throw new NexusError('DISPOSED', 'This Nexus3D instance is disposed.', {
        hint: 'Create a new instance with createNexus().',
      });
    }
    const delta = readNumber(deltaSeconds, 'renderFrame.deltaSeconds', {
      fallback: 0,
      min: 0,
    });

    const scene = this.sceneManager.getActiveNativeScene();
    if (scene === null) return this;

    const camera = this.sceneManager.getActiveNativeCamera();
    if (camera === null) {
      throw new NexusError('NO_ACTIVE_CAMERA', 'The active scene has no camera.', {
        hint: 'Add a camera with scene.cameras.add().',
      });
    }

    const startMs = now();
    // Manual frames bypass the renderer animation loop, which advances TSL node frames and resets counters.
    // Cached post-processing chains only refresh on a new node frame; direct scene renders keep the default shadow cache.
    if (!this.inAnimationLoop && this.pipelineImpl.snapshot().active) {
      const internal = this.renderer as unknown as { _nodes?: { nodeFrame?: { update(): void } } };
      internal._nodes?.nodeFrame?.update();
    }
    this.renderer.info.reset();
    if (!this.disposedFlag) {
      this.worldManager.update(delta);
      const interval = QUALITY_PROFILES[this.pipelineImpl.snapshot().quality].animationInterval;
      if (interval <= 0) {
        this.animationUpdateBacklog = 0;
        this.characterManager.update(delta);
      } else {
        this.animationUpdateBacklog += delta;
        if (this.animationUpdateBacklog >= interval) {
          const step = Math.floor(this.animationUpdateBacklog / interval) * interval;
          this.animationUpdateBacklog -= step;
          this.characterManager.update(step);
        }
      }
    }
    this.sceneManager.updateLods();
    this.animationManager.update(delta);
    this.assetManager.update(delta);
    this.pipelineImpl.render(scene, camera);
    this.frame += 1;
    this.elapsed += delta;

    const info = this.renderer.info;
    const frameInfo: PerformanceRendererInfo = {
      drawCalls: info.render.drawCalls,
      triangles: info.render.triangles,
      programs: info.memory.programs,
      geometries: info.memory.geometries,
      textures: info.memory.textures,
      renderTargets: info.memory.renderTargets,
      totalBytes: info.memory.total,
    };
    // Keep the last rendered frame values so later asynchronous calls do not change stats.
    this.lastFrameInfo = frameInfo;
    this.statsImpl.recordFrame(delta, {
      drawCalls: frameInfo.drawCalls,
      triangles: frameInfo.triangles,
      geometries: frameInfo.geometries,
      textures: frameInfo.textures,
      programs: frameInfo.programs,
      renderTargets: frameInfo.renderTargets,
      totalBytes: frameInfo.totalBytes,
    });
    const wallMs = now() - startMs;
    const frameMs = delta > 0 ? delta * 1000 : wallMs;
    this.performanceManager.sampleFrame(frameMs, this.frame, wallMs);
    this.events.emit('frame', {
      delta,
      elapsed: this.elapsed,
      frame: this.frame,
    });
    return this;
  }

  /** Syncs renderer size and camera aspect with the canvas CSS size. */
  resize(): this {
    if (this.disposedFlag) {
      throw new NexusError('DISPOSED', 'This Nexus3D instance is disposed.', {
        hint: 'Create a new instance with createNexus().',
      });
    }

    const { width, height } = getCanvasSize(this.canvas);
    if (width === this.viewport.width && height === this.viewport.height) {
      return this;
    }

    const pixelRatio = this.performanceManager.getEffectivePixelRatio();
    this.viewport = { width, height, pixelRatio };
    this.renderer.setPixelRatio(pixelRatio);
    this.renderer.setSize(width, height, false);
    this.sceneManager.updateViewport(width, height);
    this.statsImpl.setViewport(width, height, pixelRatio);
    this.events.emit('resize', {
      width,
      height,
      pixelRatio,
    });
    return this;
  }

  /** Subscribes to an engine event. Returns an unsubscribe function. */
  on<K extends keyof NexusEventMap>(
    event: K,
    listener: (payload: NexusEventMap[K]) => void,
  ): () => void {
    return this.events.on(event, listener);
  }

  /** Removes one listener from an engine event. */
  off<K extends keyof NexusEventMap>(
    event: K,
    listener: (payload: NexusEventMap[K]) => void,
  ): void {
    this.events.off(event, listener);
  }

  /** Subscribes to the next occurrence of an engine event. Returns an unsubscribe function. */
  once<K extends keyof NexusEventMap>(
    event: K,
    listener: (payload: NexusEventMap[K]) => void,
  ): () => void {
    return this.events.once(event, listener);
  }

  /** Stops the loop and releases all engine resources. Safe to call more than once. */
  dispose(): Promise<void> {
    if (this.disposePromise === null) {
      this.disposedFlag = true;
      this.runningFlag = false;
      this.statsImpl.setRunning(false);
      this.disposePromise = this.performDispose();
    }
    return this.disposePromise;
  }

  private async performDispose(): Promise<void> {
    this.resizeObserver?.disconnect();
    this.resizeObserver = null;
    if (this.windowResizeHandler !== null) {
      window.removeEventListener('resize', this.windowResizeHandler);
      this.windowResizeHandler = null;
    }

    await this.renderer.setAnimationLoop(null).catch(() => undefined);

    const worldErrors = this.worldManager.disposeAll();
    for (const error of worldErrors) {
      this.reportError(error);
    }

    const environmentErrors = this.environmentManager.disposeAll();
    for (const error of environmentErrors) {
      this.reportError(error);
    }
    const characterErrors = this.characterManager.disposeAll();
    for (const error of characterErrors) {
      this.reportError(error);
    }
    const modelErrors = this.modelingManager.disposeAll();
    for (const error of modelErrors) {
      this.reportError(error);
    }
    this.libraryManager.clearCustom();
    this.generationManager.disposeAll();
    this.decalManager.disposeAll();

    const performanceErrors = this.performanceManager.disposeAll();
    for (const error of performanceErrors) {
      this.reportError(error);
    }

    const sceneErrors = this.sceneManager.disposeAll();
    for (const error of sceneErrors) {
      this.reportError(error);
    }

    const animationErrors = this.animationManager.disposeAll();
    for (const error of animationErrors) {
      this.reportError(error);
    }

    const assetErrors = this.assetManager.disposeAll();
    for (const error of assetErrors) {
      this.reportError(error);
    }

    const materialErrors = this.materialLibrary.disposeAll();
    for (const error of materialErrors) {
      this.reportError(error);
    }
    const textureErrors = this.textureManager.disposeAll();
    for (const error of textureErrors) {
      this.reportError(error);
    }

    try {
      this.pipelineImpl.dispose();
    } catch (error) {
      this.reportError(
        toNexusError(error, 'RESOURCE_DISPOSE_FAILED', 'The render pipeline could not be disposed.', {
          hint: 'Check the render pipeline state for errors.',
        }),
      );
    }

    try {
      await this.renderer.dispose();
    } catch (error) {
      this.reportError(
        toNexusError(error, 'RESOURCE_DISPOSE_FAILED', 'The renderer could not be disposed.', {
          hint: 'Check the renderer state for errors.',
        }),
      );
    }

    try {
      this.events.emit('dispose', undefined);
    } catch {
      // A dispose listener must not stop the rest of the cleanup.
    }
    this.events.removeAll();
  }

  private applyRenderPixelRatio(pixelRatio: number): void {
    this.renderer.setPixelRatio(pixelRatio);
    this.viewport = { ...this.viewport, pixelRatio };
    this.statsImpl.setViewport(this.viewport.width, this.viewport.height, pixelRatio);
  }

  private setupResize(): void {
    if (!this.options.autoResize) return;

    if (typeof ResizeObserver !== 'undefined') {
      this.resizeObserver = new ResizeObserver(() => {
        try {
          this.resize();
        } catch (error) {
          this.handleError(error);
        }
      });
      this.resizeObserver.observe(this.canvas);
      return;
    }

    if (typeof window !== 'undefined') {
      this.windowResizeHandler = () => {
        try {
          this.resize();
        } catch (error) {
          this.handleError(error);
        }
      };
      window.addEventListener('resize', this.windowResizeHandler);
    }
  }

  private readonly animationLoop = (time: number): void => {
    if (this.disposedFlag) return;
    const delta =
      this.lastTime === null ? 0 : Math.min(Math.max((time - this.lastTime) / 1000, 0), 0.1);
    this.lastTime = time;
    this.inAnimationLoop = true;
    try {
      this.renderFrame(delta);
    } catch (error) {
      this.handleError(error);
    } finally {
      this.inAnimationLoop = false;
    }
  };

  private handleError(error: unknown): void {
    const nexusError = toNexusError(error, 'RENDER_FAILED', 'Rendering failed.', {
      hint: 'Check the scene and renderer state.',
    });
    this.reportError(nexusError);
    if (this.runningFlag) this.stop();
  }

  private reportError(error: NexusError): void {
    this.diagnosticsImpl.recordError(error);
    try {
      this.events.emit('error', { error });
    } catch {
      // Error listeners must not stop the rest of the cleanup.
    }
    try {
      this.options.onError?.(error);
    } catch {
      // The error callback must not stop the rest of the cleanup.
    }
  }
}

/** @internal Creates the engine instance used by {@link createNexus}. */
export function createNexusInstance(
  renderer: WebGPURenderer,
  options: ResolvedNexusOptions,
  canvas: HTMLCanvasElement,
  backend: Backend,
  fallbackReason: string | null,
  size: { width: number; height: number },
): Nexus {
  return Reflect.construct(Nexus, [renderer, options, canvas, backend, fallbackReason, size]) as Nexus;
}

export type { NexusOptions };
