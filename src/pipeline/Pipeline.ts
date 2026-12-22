import type { Camera, PerspectiveCamera, Scene as ThreeScene } from 'three';
import {
  float,
  mrt,
  normalView,
  output,
  pass,
  renderOutput,
  screenUV,
  vec4,
} from 'three/tsl';
import type { TextureNode } from 'three/webgpu';
import { RenderPipeline as ThreeRenderPipeline } from 'three/webgpu';
import type { Node, WebGPURenderer } from 'three/webgpu';
import { bloom } from 'three/addons/tsl/display/BloomNode.js';
import { dof } from 'three/addons/tsl/display/DepthOfFieldNode.js';
import { fxaa } from 'three/addons/tsl/display/FXAANode.js';
import { ao } from 'three/addons/tsl/display/GTAONode.js';
import { smaa } from 'three/addons/tsl/display/SMAANode.js';
import { ssgi } from 'three/addons/tsl/display/SSGINode.js';
import { ssr } from 'three/addons/tsl/display/SSRNode.js';
import { ssao } from 'three/addons/tsl/display/SSAONode.js';
import { NexusError } from '../core/errors.js';
import { assertRecord, invalid, readEnum, readNumber } from '../core/readers.js';
import type { Backend } from '../core/types.js';
import type { NexusParticles } from '../particles/types.js';
import {
  createAnalyticFogNode,
  createBloomFallbackNode,
  createColorGradingNode,
  createContactShadowsNode,
  createDepthOfFieldFallbackNode,
  createVolumetricFogNode,
} from './effects.js';
import type { ContactShadowsNode, FogNode } from './effects.js';
import { QUALITY_PRESETS } from './quality.js';
import type {
  EffectCost,
  EffectCostReport,
  EffectName,
  MeasureCostOptions,
  PipelineApi,
  PipelineOptions,
  PipelineState,
  ResolvedPipelineOptions,
} from './types.js';
import { updatePipelineOptions } from './validation.js';
import { createVignetteNode } from './vignette.js';

type PassNodeType = ReturnType<typeof pass>;
type AoNodeType = ReturnType<typeof ao> | ReturnType<typeof ssao>;

const ALL_EFFECTS: readonly EffectName[] = [
  'ao',
  'ssr',
  'gi',
  'contactShadows',
  'fog',
  'bloom',
  'dof',
  'colorGrading',
  'antiAliasing',
  'particles',
];

const PIPELINE_EFFECT_ORDER = ALL_EFFECTS.filter(
  (effect): effect is Exclude<EffectName, 'particles'> => effect !== 'particles',
);

const FALLBACK_NAMES: Readonly<Record<EffectName, string>> = {
  ao: 'ssao',
  ssr: 'environment-only',
  gi: 'environment-only',
  contactShadows: 'disabled',
  fog: 'analytic',
  bloom: 'glow',
  dof: 'blur',
  colorGrading: 'basic',
  antiAliasing: 'fxaa',
  particles: 'points',
};

interface DisposableNode {
  dispose?: () => void;
}

interface PipelineChain {
  readonly scene: ThreeScene;
  readonly camera: Camera;
  readonly pipeline: ThreeRenderPipeline;
  readonly passNode: PassNodeType;
  readonly disposables: DisposableNode[];
  readonly fogNode: FogNode | null;
  readonly contactShadowsNode: ContactShadowsNode | null;
}

/** Adapter that lets the pipeline inspect and pause the host engine during measurement. */
export interface PipelineMeasurementAdapter {
  getActiveScene(): ThreeScene | null;
  getActiveCamera(): Camera | null;
  getActiveParticles(): readonly NexusParticles[];
  pauseLoop(): void;
  resumeLoop(): void;
}

function cloneConfig(options: ResolvedPipelineOptions): ResolvedPipelineOptions {
  return {
    quality: options.quality,
    bloom: { ...options.bloom },
    vignette: { ...options.vignette },
    ao: { ...options.ao },
    ssr: { ...options.ssr },
    gi: { ...options.gi },
    contactShadows: { ...options.contactShadows },
    fog: { ...options.fog },
    dof: { ...options.dof },
    colorGrading: { ...options.colorGrading },
    antiAliasing: { ...options.antiAliasing },
  };
}

function withAllFallbacks(options: ResolvedPipelineOptions): ResolvedPipelineOptions {
  const next = cloneConfig(options);
  next.bloom.fallback = true;
  next.ao.fallback = true;
  next.ssr.fallback = true;
  next.gi.fallback = true;
  next.contactShadows.fallback = true;
  next.fog.fallback = true;
  next.dof.fallback = true;
  next.colorGrading.fallback = true;
  next.antiAliasing.fallback = true;
  return next;
}

function disposeNode(node: DisposableNode | null | undefined): void {
  if (node === null || node === undefined) return;
  try {
    node.dispose?.();
  } catch {
    // Dispose errors during a fallback rebuild must not hide the original failure.
  }
}

function now(): number {
  return typeof performance !== 'undefined' ? performance.now() : Date.now();
}

/** Owns the optional scene pass, post-processing chain, and cost measurement. */
export class Pipeline implements PipelineApi {
  private readonly renderer: WebGPURenderer;
  private readonly isDisposed: () => boolean;
  private readonly adapter: PipelineMeasurementAdapter | null;
  private config: ResolvedPipelineOptions;
  private chain: PipelineChain | null = null;
  private disposedFlag = false;
  private autoFallback = false;
  private lastScene: ThreeScene | null = null;
  private lastCamera: Camera | null = null;

  constructor(
    renderer: WebGPURenderer,
    options: ResolvedPipelineOptions,
    isDisposed: () => boolean,
    adapter: PipelineMeasurementAdapter | null = null,
  ) {
    this.renderer = renderer;
    this.isDisposed = isDisposed;
    this.adapter = adapter;
    this.config = cloneConfig(options);
  }

  snapshot(): PipelineState {
    const quality = QUALITY_PRESETS[this.config.quality];
    const auto = this.autoFallback;
    const giUnsupported = !this.supportsGi();
    return {
      quality: this.config.quality,
      renderScale: quality.renderScale,
      active: this.isActive(),
      effects: this.enabledEffectNames(),
      bloom: {
        ...this.config.bloom,
        resolutionScale: quality.bloomResolutionScale,
        fallbackActive:
          this.config.bloom.enabled && (this.config.bloom.fallback || auto),
      },
      vignette: { ...this.config.vignette },
      ao: {
        ...this.config.ao,
        fallbackActive: this.config.ao.enabled && (this.config.ao.fallback || auto),
      },
      ssr: {
        ...this.config.ssr,
        fallbackActive: this.config.ssr.enabled && (this.config.ssr.fallback || auto),
      },
      gi: {
        ...this.config.gi,
        fallbackActive:
          this.config.gi.enabled && (this.config.gi.fallback || auto || giUnsupported),
      },
      contactShadows: {
        ...this.config.contactShadows,
        fallbackActive:
          this.config.contactShadows.enabled && (this.config.contactShadows.fallback || auto),
      },
      fog: {
        ...this.config.fog,
        fallbackActive: this.config.fog.enabled && (this.config.fog.fallback || auto),
      },
      dof: {
        ...this.config.dof,
        fallbackActive: this.config.dof.enabled && (this.config.dof.fallback || auto),
      },
      colorGrading: {
        ...this.config.colorGrading,
        fallbackActive:
          this.config.colorGrading.enabled && (this.config.colorGrading.fallback || auto),
      },
      antiAliasing: {
        ...this.config.antiAliasing,
        fallbackActive:
          this.config.antiAliasing.enabled && (this.config.antiAliasing.fallback || auto),
      },
    };
  }

  configure(options: PipelineOptions): this {
    this.assertAlive();
    this.config = updatePipelineOptions(this.config, options, 'pipeline');
    this.autoFallback = false;
    this.disposeChain();
    return this;
  }

  render(scene: ThreeScene, camera: Camera): void {
    this.lastScene = scene;
    this.lastCamera = camera;

    if (!this.isActive()) {
      this.disposeChain();
      this.renderer.render(scene, camera);
      return;
    }

    if (this.chain === null || this.chain.scene !== scene || this.chain.camera !== camera) {
      this.ensureChain(scene, camera);
    }
    this.renderChain(scene);
  }

  async measureCost(options: MeasureCostOptions = {}): Promise<EffectCostReport> {
    this.assertAlive();
    const record = assertRecord(options, 'pipeline.measureCost');
    const frames = readNumber(record.frames, 'pipeline.measureCost.frames', {
      fallback: 4,
      min: 1,
      max: 30,
      integer: true,
    });
    const warmup = readNumber(record.warmup, 'pipeline.measureCost.warmup', {
      fallback: 2,
      min: 0,
      max: 20,
      integer: true,
    });

    let effects: EffectName[];
    if (record.effects === undefined) {
      effects = [...ALL_EFFECTS];
    } else {
      if (!Array.isArray(record.effects)) {
        throw invalid(
          'pipeline.measureCost.effects',
          'pipeline.measureCost.effects must be an array of effect names.',
          `Use one or more of: ${ALL_EFFECTS.join(', ')}.`,
        );
      }
      const selected: EffectName[] = [];
      record.effects.forEach((entry, index) => {
        const effect = readEnum<EffectName>(
          entry,
          `pipeline.measureCost.effects[${index}]`,
          ALL_EFFECTS,
          'ao',
        );
        if (!selected.includes(effect)) selected.push(effect);
      });
      effects = selected;
    }

    const scene = this.adapter?.getActiveScene() ?? this.lastScene;
    const camera = this.adapter?.getActiveCamera() ?? this.lastCamera;
    if (scene === null || camera === null) {
      throw new NexusError('NO_ACTIVE_CAMERA', 'Cost measurement needs an active scene and camera.', {
        hint: 'Create a scene with a camera and render at least one frame before measuring.',
      });
    }

    const backend = this.adapterBackend();
    const particles = this.adapter?.getActiveParticles() ?? [];
    const particleStates = particles.map((particlesHandle) => ({
      handle: particlesHandle,
      enabled: particlesHandle.enabled,
      fallback: particlesHandle.fallbackActive,
    }));
    const savedConfig = cloneConfig(this.config);
    const method: 'raf' | 'timer' =
      typeof requestAnimationFrame === 'function' ? 'raf' : 'timer';
    const nextFrame = (): Promise<void> =>
      new Promise((resolve) => {
        if (method === 'raf') {
          requestAnimationFrame(() => resolve());
        } else {
          setTimeout(resolve, 0);
        }
      });

    const timeConfig = async (
      config: ResolvedPipelineOptions,
      applyParticles: () => void,
    ): Promise<number> => {
      this.assertAlive();
      this.config = cloneConfig(config);
      this.autoFallback = false;
      this.disposeChain();
      try {
        applyParticles();
        // Prime the chain so construction and first-use setup never land in a timed frame.
        this.render(scene, camera);
        await nextFrame();
        this.assertAlive();
        for (let index = 0; index < warmup; index += 1) {
          this.render(scene, camera);
          await nextFrame();
          this.assertAlive();
        }
        let total = 0;
        for (let index = 0; index < frames; index += 1) {
          const start = now();
          this.render(scene, camera);
          await this.flushGpu();
          this.assertAlive();
          total += now() - start;
          await nextFrame();
          this.assertAlive();
        }
        return total / frames;
      } finally {
        this.disposeChain();
      }
    };

    const setParticles = (mode: 'off' | 'primary' | 'fallback'): void => {
      for (const state of particleStates) {
        try {
          if (mode === 'off') {
            state.handle.setEnabled(false);
          } else if (mode === 'primary') {
            state.handle.setEnabled(state.enabled).setFallback(state.fallback);
          } else {
            state.handle.setEnabled(state.enabled).setFallback(true);
          }
        } catch {
          // A particle system disposed during measurement is skipped.
        }
      }
    };

    let paused = false;
    try {
      if (this.adapter !== null) {
        this.adapter.pauseLoop();
        paused = true;
      }

      const results: EffectCost[] = [];
      for (const effect of effects) {
        if (effect === 'particles') {
          const present = particleStates.length > 0;
          const baselineConfig = cloneConfig(savedConfig);
          const baselineMs = await timeConfig(baselineConfig, () => setParticles('off'));
          if (!present) {
            results.push({
              effect,
              present: false,
              baselineMs,
              enabledMs: null,
              costMs: null,
              fallbackMs: null,
              fallbackCostMs: null,
              fallback: FALLBACK_NAMES[effect],
            });
            continue;
          }
          const enabledMs = await timeConfig(baselineConfig, () => setParticles('primary'));
          const fallbackMs = await timeConfig(baselineConfig, () => setParticles('fallback'));
          results.push({
            effect,
            present: true,
            baselineMs,
            enabledMs,
            costMs: Math.max(0, enabledMs - baselineMs),
            fallbackMs,
            fallbackCostMs: Math.max(0, fallbackMs - baselineMs),
            fallback: FALLBACK_NAMES[effect],
          });
          continue;
        }

        const offConfig = cloneConfig(savedConfig);
        offConfig[effect].enabled = false;
        const primaryConfig = cloneConfig(savedConfig);
        primaryConfig[effect].enabled = true;
        if ('fallback' in primaryConfig[effect]) {
          (primaryConfig[effect] as { fallback: boolean }).fallback = false;
        }
        const fallbackConfig = cloneConfig(primaryConfig);
        if ('fallback' in fallbackConfig[effect]) {
          (fallbackConfig[effect] as { fallback: boolean }).fallback = true;
        }

        const restoreParticles = (): void => {
          for (const state of particleStates) {
            try {
              state.handle.setEnabled(state.enabled).setFallback(state.fallback);
            } catch {
              // Skip disposed particle systems.
            }
          }
        };
        const baselineMs = await timeConfig(offConfig, restoreParticles);
        const enabledMs = await timeConfig(primaryConfig, restoreParticles);
        const fallbackMs = await timeConfig(fallbackConfig, restoreParticles);
        results.push({
          effect,
          present: true,
          baselineMs,
          enabledMs,
          costMs: Math.max(0, enabledMs - baselineMs),
          fallbackMs,
          fallbackCostMs: Math.max(0, fallbackMs - baselineMs),
          fallback: FALLBACK_NAMES[effect],
        });
      }

      return {
        backend,
        method,
        frames,
        effects: results,
      };
    } finally {
      for (const state of particleStates) {
        try {
          state.handle.setEnabled(state.enabled).setFallback(state.fallback);
        } catch {
          // Skip disposed particle systems.
        }
      }
      this.config = savedConfig;
      this.autoFallback = false;
      this.disposeChain();
      if (paused && this.adapter !== null) {
        this.adapter.resumeLoop();
      }
    }
  }

  dispose(): void {
    if (this.disposedFlag) return;
    this.disposedFlag = true;
    this.disposeChain();
  }

  private assertAlive(): void {
    if (this.isDisposed() || this.disposedFlag) {
      throw new NexusError('DISPOSED', 'This Nexus3D instance is disposed.', {
        hint: 'Create a new instance with createNexus().',
      });
    }
  }

  private isActive(): boolean {
    const quality = QUALITY_PRESETS[this.config.quality];
    if (quality.renderScale < 1) return true;
    return this.enabledEffectNames().length > 0 || this.config.vignette.enabled;
  }

  private enabledEffectNames(): Exclude<EffectName, 'particles'>[] {
    return PIPELINE_EFFECT_ORDER.filter((effect) => this.config[effect].enabled);
  }

  private supportsGi(): boolean {
    const backend = (this.renderer as unknown as {
      backend?: { isWebGPUBackend?: boolean };
    }).backend;
    if (backend?.isWebGPUBackend !== true) return true;
    if (typeof this.renderer.hasFeature !== 'function') return false;
    try {
      return this.renderer.hasFeature('rg11b10ufloat-renderable');
    } catch {
      return false;
    }
  }

  private adapterBackend(): Backend {
    const backend = (this.renderer as unknown as {
      backend?: { isWebGPUBackend?: boolean };
    }).backend;
    return backend?.isWebGPUBackend === true ? 'webgpu' : 'webgl2';
  }

  /** Waits for submitted GPU work so measured render time includes GPU cost when available. */
  private async flushGpu(): Promise<void> {
    const backend = (this.renderer as unknown as {
      backend?: {
        isWebGPUBackend?: boolean;
        isWebGLBackend?: boolean;
        device?: { queue?: { onSubmittedWorkDone?: () => Promise<void> } };
        gl?: { finish?: () => void };
      };
    }).backend;
    try {
      if (backend?.isWebGPUBackend === true) {
        await backend.device?.queue?.onSubmittedWorkDone?.();
      } else if (backend?.isWebGLBackend === true) {
        backend.gl?.finish?.();
      }
    } catch {
      // A missing or lost device must not stop the measurement.
    }
  }

  private effectiveConfig(): ResolvedPipelineOptions {
    return this.autoFallback ? withAllFallbacks(this.config) : this.config;
  }

  private ensureChain(scene: ThreeScene, camera: Camera): void {
    this.disposeChain();
    try {
      this.chain = this.createChain(scene, camera, this.effectiveConfig());
    } catch (error) {
      this.disposeChain();
      if (this.autoFallback) throw error;
      this.autoFallback = true;
      try {
        this.chain = this.createChain(scene, camera, this.effectiveConfig());
      } catch (fallbackError) {
        this.disposeChain();
        throw fallbackError;
      }
    }
  }

  private renderChain(scene: ThreeScene): void {
    if (this.chain === null) return;
    try {
      this.chain.fogNode?.update(scene);
      this.chain.contactShadowsNode?.update(scene);
      this.chain.pipeline.render();
    } catch (error) {
      if (this.autoFallback || this.lastCamera === null) throw error;
      this.autoFallback = true;
      this.disposeChain();
      this.chain = this.createChain(scene, this.lastCamera, this.effectiveConfig());
      this.chain.fogNode?.update(scene);
      this.chain.contactShadowsNode?.update(scene);
      this.chain.pipeline.render();
    }
  }

  private createChain(
    scene: ThreeScene,
    camera: Camera,
    config: ResolvedPipelineOptions,
  ): PipelineChain {
    const quality = QUALITY_PRESETS[config.quality];
    const disposables: DisposableNode[] = [];
    let passNode: PassNodeType | null = null;

    try {
      const scenePass = pass(scene, camera);
      passNode = scenePass;
      scenePass.setResolutionScale(quality.renderScale);

      const aoActive = config.ao.enabled;
      const ssrActive = config.ssr.enabled && !config.ssr.fallback;
      const giActive = config.gi.enabled && !config.gi.fallback && this.supportsGi();
      const contactShadowsActive = config.contactShadows.enabled && !config.contactShadows.fallback;
      const fogActive = config.fog.enabled;
      const dofActive = config.dof.enabled;
      const bloomActive = config.bloom.enabled;
      const gradingActive = config.colorGrading.enabled;
      const aaActive = config.antiAliasing.enabled;

      const needsNormal = aoActive || ssrActive || giActive;
      const needsDepth = needsNormal || contactShadowsActive || fogActive || dofActive;

      if (needsNormal) {
        scenePass.setMRT(mrt({ output, normal: normalView }));
      }

      const sceneColor = scenePass.getTextureNode('output');
      let depthNode: TextureNode | null = null;
      let normalNode: TextureNode | null = null;
      if (needsDepth) {
        depthNode = scenePass.getTextureNode('depth');
      }
      if (needsNormal) {
        normalNode = scenePass.getTextureNode('normal');
      }

      let color = sceneColor as unknown as Node<'vec4'>;

      // 1. Ambient occlusion: GTAO, with SSAO as the fallback.
      if (aoActive) {
        if (depthNode === null || normalNode === null) {
          throw new Error('Ambient occlusion needs depth and normal textures.');
        }
        let aoNode: AoNodeType;
        if (config.ao.fallback) {
          const ssaoNode = ssao(depthNode, normalNode, camera);
          ssaoNode.resolutionScale = config.ao.resolutionScale;
          ssaoNode.radius.value = config.ao.radius;
          ssaoNode.intensity.value = config.ao.intensity;
          ssaoNode.samples.value = config.ao.samples;
          ssaoNode.blurEnabled = true;
          aoNode = ssaoNode;
        } else {
          const gtaoNode = ao(depthNode, normalNode, camera);
          gtaoNode.resolutionScale = config.ao.resolutionScale;
          gtaoNode.radius.value = config.ao.radius;
          gtaoNode.thickness.value = config.ao.thickness;
          gtaoNode.scale.value = config.ao.intensity;
          gtaoNode.samples.value = config.ao.samples;
          gtaoNode.useTemporalFiltering = false;
          aoNode = gtaoNode;
        }
        disposables.push(aoNode as unknown as DisposableNode);
        const aoAmount = aoNode.getTextureNode().sample(screenUV).r as Node<'float'>;
        color = vec4(color.rgb.mul(aoAmount), color.a) as Node<'vec4'>;
      }

      // 2. Screen-space reflections: SSRNode, fallback leaves environment lighting only.
      if (ssrActive) {
        if (depthNode === null || normalNode === null) {
          throw new Error('Screen-space reflections need depth and normal textures.');
        }
        const ssrNode = ssr(sceneColor, depthNode, normalNode as unknown as Node<'vec3'>, {
          stochastic: false,
          reflectNonMetals: true,
          metalnessNode: float(1),
          roughnessNode: float(0.08),
          camera,
        });
        ssrNode.resolutionScale = config.ssr.resolutionScale;
        ssrNode.maxDistance.value = config.ssr.maxDistance;
        ssrNode.thickness.value = config.ssr.thickness;
        ssrNode.intensity.value = config.ssr.intensity;
        ssrNode.quality.value = config.ssr.quality;
        disposables.push(ssrNode as unknown as DisposableNode);
        const reflection = ssrNode.getTextureNode().sample(screenUV) as Node<'vec4'>;
        color = vec4(color.rgb.add(reflection.rgb), color.a) as Node<'vec4'>;
      }

      // 3. Optional screen-space GI: SSGI, fallback leaves environment and AO only.
      if (giActive) {
        if (depthNode === null || normalNode === null) {
          throw new Error('Screen-space GI needs depth and normal textures.');
        }
        const ssgiNode = ssgi(
          sceneColor,
          depthNode,
          normalNode as unknown as Node<'vec3'>,
          camera as PerspectiveCamera,
        );
        ssgiNode.resolutionScale = config.gi.resolutionScale;
        ssgiNode.sliceCount.value = config.gi.slices;
        ssgiNode.stepCount.value = config.gi.steps;
        ssgiNode.giIntensity.value = config.gi.intensity;
        ssgiNode.radius.value = config.gi.radius;
        ssgiNode.thickness.value = config.gi.thickness;
        ssgiNode.aoIntensity.value = 1;
        ssgiNode.useTemporalFiltering = false;
        disposables.push(ssgiNode as unknown as DisposableNode);
        const indirect = ssgiNode.getGINode().sample(screenUV).rgb as Node<'vec3'>;
        color = vec4(color.rgb.add(indirect), color.a) as Node<'vec4'>;
      }

      // 3b. Contact shadows along the first directional light, with a disabled fallback.
      let contactShadowsNode: ContactShadowsNode | null = null;
      if (contactShadowsActive) {
        if (depthNode === null) {
          throw new Error('Contact shadows need a depth texture.');
        }
        contactShadowsNode = createContactShadowsNode(color, depthNode, camera, config.contactShadows);
        color = contactShadowsNode.node;
      }

      // 4. Volumetric fog, with a single-tap analytic fog fallback.
      let fogNode: FogNode | null = null;
      if (fogActive) {
        if (depthNode === null) {
          throw new Error('Volumetric fog needs a depth texture.');
        }
        if (config.fog.fallback) {
          color = createAnalyticFogNode(color, depthNode, config.fog);
        } else {
          fogNode = createVolumetricFogNode(color, depthNode, config.fog);
          color = fogNode.node;
        }
      }

      // 5. Depth of field, with a simple depth-blur fallback.
      if (dofActive) {
        const viewZNode = scenePass.getViewZNode();
        if (config.dof.fallback) {
          color = createDepthOfFieldFallbackNode(color, viewZNode, config.dof, disposables);
        } else {
          const dofNode = dof(
            color,
            viewZNode,
            config.dof.focusDistance,
            config.dof.focalLength,
            config.dof.bokehScale,
          );
          disposables.push(dofNode as unknown as DisposableNode);
          color = (
            dofNode as unknown as { getTextureNode(): TextureNode }
          ).getTextureNode() as unknown as Node<'vec4'>;
        }
      }

      // 6. Bloom, with a threshold-and-glow fallback.
      if (bloomActive) {
        if (config.bloom.fallback) {
          color = createBloomFallbackNode(color, config.bloom, disposables);
        } else {
          const bloomNode = bloom(
            color,
            config.bloom.strength,
            config.bloom.radius,
            config.bloom.threshold,
          );
          bloomNode.setResolutionScale(quality.bloomResolutionScale);
          disposables.push(bloomNode as unknown as DisposableNode);
          color = color.add(bloomNode) as Node<'vec4'>;
        }
      }

      // 7. Vignette.
      if (config.vignette.enabled) {
        color = createVignetteNode(
          color,
          config.vignette.strength,
          config.vignette.softness,
        );
      }

      // 8. Output transform, then color grading and anti-aliasing when enabled.
      let outputNode: Node = color;
      let manualOutput = false;
      if (gradingActive || aaActive) {
        let display: Node = renderOutput(color);
        if (gradingActive) {
          display = createColorGradingNode(display as Node<'vec4'>, config.colorGrading);
        }
        if (aaActive) {
          const useFxaa = config.antiAliasing.fallback || config.antiAliasing.mode === 'fxaa';
          if (useFxaa) {
            display = fxaa(display) as unknown as Node;
          } else {
            const smaaNode = smaa(display);
            disposables.push(smaaNode as unknown as DisposableNode);
            display = smaaNode.getTextureNode() as unknown as Node;
          }
        }
        outputNode = display;
        manualOutput = true;
      }

      const pipeline = new ThreeRenderPipeline(this.renderer, outputNode);
      if (manualOutput) pipeline.outputColorTransform = false;
      disposables.push(pipeline as unknown as DisposableNode);

      return {
        scene,
        camera,
        pipeline,
        passNode: scenePass,
        disposables,
        fogNode,
        contactShadowsNode,
      };
    } catch (error) {
      for (const node of disposables.reverse()) disposeNode(node);
      disposeNode(passNode as unknown as DisposableNode);
      throw error;
    }
  }

  private disposeChain(): void {
    const chain = this.chain;
    this.chain = null;
    if (chain === null) return;

    let firstError: unknown = null;
    const steps: Array<() => void> = [
      () => {
        for (const node of [...chain.disposables].reverse()) {
          try {
            node.dispose?.();
          } catch (error) {
            if (firstError === null) firstError = error;
          }
        }
      },
      () => chain.passNode.dispose(),
    ];
    for (const step of steps) {
      try {
        step();
      } catch (error) {
        if (firstError === null) firstError = error;
      }
    }
    if (firstError !== null) throw firstError;
  }
}
