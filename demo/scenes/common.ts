import type {
  AmbientOcclusionOptions,
  AntiAliasingOptions,
  BloomOptions,
  ColorGradingOptions,
  DepthOfFieldOptions,
  GlobalIlluminationOptions,
  Nexus,
  NexusAsset,
  NexusAssetInstance,
  NexusScene,
  NexusTexture,
  PipelineOptions,
  ScreenSpaceReflectionOptions,
  Vec3,
  VolumetricFogOptions,
} from '../../src/index.js';
import type { ShowcaseEffects } from './types.js';

/** Creates a three-component vector. */
export function v3(x: number, y: number, z: number): Vec3 {
  return [x, y, z];
}

/** Clamps a number to a closed range. */
export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/** Builds a full effect toggle record from the effects that are on by default. */
export function effectsWith(
  defaults: Partial<ShowcaseEffects>,
): ShowcaseEffects {
  return {
    ao: false,
    ssr: false,
    gi: false,
    fog: false,
    bloom: false,
    dof: false,
    colorGrading: false,
    antiAliasing: false,
    ...defaults,
  };
}

/** Per-scene tuning applied on top of the showcase effect defaults. */
export interface EffectTuning {
  readonly ao?: Omit<AmbientOcclusionOptions, 'enabled'>;
  readonly ssr?: Omit<ScreenSpaceReflectionOptions, 'enabled'>;
  readonly gi?: Omit<GlobalIlluminationOptions, 'enabled'>;
  readonly fog?: Omit<VolumetricFogOptions, 'enabled'>;
  readonly bloom?: Omit<BloomOptions, 'enabled'>;
  readonly dof?: Omit<DepthOfFieldOptions, 'enabled'>;
  readonly colorGrading?: Omit<ColorGradingOptions, 'enabled'>;
  readonly antiAliasing?: Omit<AntiAliasingOptions, 'enabled'>;
}

/** Builds complete pipeline options so an effect toggle can only change its own state. */
export function effectPipelineOptions(
  effects: ShowcaseEffects,
  tuning: EffectTuning,
): PipelineOptions {
  return {
    ao: {
      enabled: effects.ao,
      fallback: false,
      radius: 0.6,
      thickness: 1,
      intensity: 1,
      samples: 12,
      resolutionScale: 0.5,
      ...tuning.ao,
    },
    ssr: {
      enabled: effects.ssr,
      fallback: false,
      intensity: 1,
      maxDistance: 8,
      thickness: 0.5,
      quality: 0.5,
      resolutionScale: 0.5,
      ...tuning.ssr,
    },
    gi: {
      enabled: effects.gi,
      fallback: false,
      intensity: 1,
      radius: 4,
      thickness: 1,
      slices: 2,
      steps: 8,
      resolutionScale: 0.5,
      ...tuning.gi,
    },
    fog: {
      enabled: effects.fog,
      fallback: false,
      density: 0.05,
      color: '#9db7d9',
      scattering: 0.8,
      height: 1.5,
      falloff: 0.35,
      maxDistance: 35,
      ...tuning.fog,
    },
    bloom: {
      enabled: effects.bloom,
      fallback: false,
      strength: 0.45,
      radius: 0.5,
      threshold: 0.85,
      ...tuning.bloom,
    },
    dof: {
      enabled: effects.dof,
      fallback: false,
      focusDistance: 4,
      focalLength: 1.5,
      bokehScale: 2,
      ...tuning.dof,
    },
    colorGrading: {
      enabled: effects.colorGrading,
      fallback: false,
      brightness: 1,
      contrast: 1.08,
      saturation: 1.12,
      temperature: 0.08,
      tint: 0,
      ...tuning.colorGrading,
    },
    antiAliasing: {
      enabled: effects.antiAliasing,
      fallback: false,
      mode: 'smaa',
      ...tuning.antiAliasing,
    },
  };
}

/** Loads textures used by several showcase scenes with one cache per engine. */
export class TextureCache {
  private readonly textures = new Map<string, Promise<NexusTexture>>();

  constructor(private readonly nx: Nexus) {}

  load(
    url: string,
    options?: { name?: string; repeat?: readonly [number, number]; offset?: readonly [number, number]; wrap?: 'repeat' | 'clamp' },
  ): Promise<NexusTexture> {
    const key = `${url}|${options?.repeat?.join(',') ?? '1,1'}|${options?.offset?.join(',') ?? '0,0'}|${options?.wrap ?? 'repeat'}`;
    const existing = this.textures.get(key);
    if (existing !== undefined) return existing;
    const pending = this.nx.textures.load(url, options);
    this.textures.set(key, pending);
    return pending;
  }
}

/** Loads glTF assets and places instances with deterministic cleanup. */
export class AssetTracker {
  private readonly handles = new Map<string, Promise<NexusAsset>>();
  private readonly loaded: NexusAsset[] = [];
  private readonly instances: NexusAssetInstance[] = [];

  constructor(
    private readonly nx: Nexus,
    private readonly scene: NexusScene,
  ) {}

  load(url: string): Promise<NexusAsset> {
    const existing = this.handles.get(url);
    if (existing !== undefined) return existing;
    const pending = this.nx.assets.load(url).then((asset) => {
      this.loaded.push(asset);
      return asset;
    });
    this.handles.set(url, pending);
    return pending;
  }

  async place(
    url: string,
    options: Omit<Parameters<NexusAsset['instantiate']>[0], 'scene'>,
  ): Promise<NexusAssetInstance> {
    const asset = await this.load(url);
    const instance = asset.instantiate({ ...options, scene: this.scene });
    this.instances.push(instance);
    return instance;
  }

  /** Number of placed instances that are not disposed. */
  count(): number {
    return this.instances.filter((instance) => !instance.disposed).length;
  }

  dispose(): void {
    for (const instance of this.instances) {
      if (!instance.disposed) instance.dispose();
    }
    this.instances.length = 0;
    for (const asset of this.loaded) {
      if (!asset.disposed) asset.dispose();
    }
    this.loaded.length = 0;
    this.handles.clear();
  }
}

/** Tracks live statistics from the engine for scene snapshots. */
export function liveStats(nx: Nexus): { triangles: number; drawCalls: number } {
  const stats = nx.stats.snapshot();
  return { triangles: stats.triangles, drawCalls: stats.drawCalls };
}
