import type { Backend, ColorInput } from '../core/types.js';

/** Quality preset for the render pipeline. */
export type QualityPreset = 'low' | 'medium' | 'high' | 'ultra' | 'cinematic';

/** Post-processing effects that can be measured and toggled at runtime. */
export type EffectName =
  | 'ao'
  | 'ssr'
  | 'gi'
  | 'contactShadows'
  | 'fog'
  | 'bloom'
  | 'dof'
  | 'colorGrading'
  | 'antiAliasing'
  | 'particles';

/** Bloom post-processing settings. */
export interface BloomOptions {
  /** Enable or disable bloom. Defaults to true when an options object is passed. */
  enabled?: boolean;
  /** Brightness of the bloom. Range 0 to 5. Default: 0.45. */
  strength?: number;
  /** Blend between tight and wide bloom. Range 0 to 1. Default: 0.5. */
  radius?: number;
  /** Luminance threshold. Range 0 to 10. Default: 0.85. */
  threshold?: number;
  /**
   * Use the cheap glow fallback instead of the multi-mip bloom. Default: false.
   * The fallback is also used automatically if the primary chain cannot be built.
   */
  fallback?: boolean;
}

/** Vignette post-processing settings. */
export interface VignetteOptions {
  /** Enable or disable the vignette. Defaults to true when an options object is passed. */
  enabled?: boolean;
  /** Darkening at the edges. Range 0 to 1. Default: 0.35. */
  strength?: number;
  /** Distance from the center where darkening starts. Range 0 to 1. Default: 0.4. */
  softness?: number;
}

/** Ambient occlusion settings. */
export interface AmbientOcclusionOptions {
  /** Enable or disable ambient occlusion. Defaults to true when an options object is passed. */
  enabled?: boolean;
  /** World-space occlusion radius. Range 0.05 to 10. Default: 0.5. */
  radius?: number;
  /** Depth thickness used to reject distant samples. Range 0.01 to 10. Default: 1. */
  thickness?: number;
  /** Occlusion strength. Range 0 to 5. Default: 1. */
  intensity?: number;
  /** Sample count. Integer from 4 to 32. Default: 12. */
  samples?: number;
  /** Effect resolution scale. Range 0.25 to 1. Default: 0.5. */
  resolutionScale?: number;
  /** Use the SSAO fallback instead of GTAO. Default: false. */
  fallback?: boolean;
}

/** Screen-space reflection settings. */
export interface ScreenSpaceReflectionOptions {
  /** Enable or disable screen-space reflections. Defaults to true for an options object. */
  enabled?: boolean;
  /** Reflection brightness multiplier. Range 0 to 5. Default: 1. */
  intensity?: number;
  /** Maximum reflection ray distance in world units. Range 0.1 to 100. Default: 8. */
  maxDistance?: number;
  /** Depth thickness for hit rejection. Range 0.01 to 10. Default: 0.5. */
  thickness?: number;
  /** Ray march quality. Range 0.05 to 1. Default: 0.5. */
  quality?: number;
  /** Effect resolution scale. Range 0.25 to 1. Default: 0.5. */
  resolutionScale?: number;
  /**
   * Use the fallback instead of SSR. The fallback leaves scene environment lighting
   * in place and skips screen-space reflections. Default: false.
   */
  fallback?: boolean;
}

/** Optional screen-space global illumination settings. */
export interface GlobalIlluminationOptions {
  /** Enable or disable screen-space GI. Defaults to true for an options object. */
  enabled?: boolean;
  /** Indirect light multiplier. Range 0 to 10. Default: 1. */
  intensity?: number;
  /** Sampling radius in world units. Range 0.1 to 50. Default: 4. */
  radius?: number;
  /** Depth thickness. Range 0.01 to 10. Default: 1. */
  thickness?: number;
  /** Hemisphere slices. Integer from 1 to 4. Default: 2. */
  slices?: number;
  /** Samples per slice side. Integer from 1 to 32. Default: 8. */
  steps?: number;
  /** Effect resolution scale. Range 0.25 to 1. Default: 0.5. */
  resolutionScale?: number;
  /**
   * Use the fallback instead of SSGI. The fallback keeps environment lighting and other
   * enabled effects (such as AO) and skips indirect screen-space light. Default: false.
   */
  fallback?: boolean;
}

/** Screen-space contact shadow settings. */
export interface ContactShadowsOptions {
  /** Enable or disable contact shadows. Defaults to true when an options object is passed. */
  enabled?: boolean;
  /** Contact shadow darkness multiplier. Range 0 to 2. Default: 0.65. */
  intensity?: number;
  /** Maximum ray distance toward the directional light in world units. Range 0.05 to 10. Default: 0.5. */
  maxDistance?: number;
  /** Depth difference allowed as an occluder in world units. Range 0.01 to 2. Default: 0.25. */
  thickness?: number;
  /** Ray-march sample count. Integer from 4 to 24. Default: 8. */
  steps?: number;
  /** Skip the contact shadow pass and keep the image unchanged. Default: false. */
  fallback?: boolean;
}

/** Volumetric fog settings. */
export interface VolumetricFogOptions {
  /** Enable or disable fog. Defaults to true for an options object. */
  enabled?: boolean;
  /** Fog density. Range 0.001 to 2. Default: 0.08. */
  density?: number;
  /** Ambient fog color. Default: `#9db7d9`. */
  color?: ColorInput;
  /** Light scattering contribution from the active directional light. Range 0 to 5. Default: 0.8. */
  scattering?: number;
  /** Height below which fog stays at full density. Range -100 to 100. Default: 1.5. */
  height?: number;
  /** Height falloff above `height`. Range 0 to 5. Default: 0.35. */
  falloff?: number;
  /** Maximum ray march distance in world units. Range 0.5 to 200. Default: 35. */
  maxDistance?: number;
  /** Use the single-tap analytic fog fallback. Default: false. */
  fallback?: boolean;
}

/** Depth of field settings. */
export interface DepthOfFieldOptions {
  /** Enable or disable depth of field. Defaults to true for an options object. */
  enabled?: boolean;
  /** Focus distance along the camera view direction in world units. Range 0.1 to 100. Default: 4. */
  focusDistance?: number;
  /** Distance from focus where blur reaches full strength. Range 0.05 to 100. Default: 1.5. */
  focalLength?: number;
  /** Bokeh size multiplier. Range 0 to 10. Default: 2. */
  bokehScale?: number;
  /** Use the simple depth-blur fallback instead of the bokeh DOF. Default: false. */
  fallback?: boolean;
}

/** Color grading settings applied after tone mapping. */
export interface ColorGradingOptions {
  /** Enable or disable color grading. Defaults to true for an options object. */
  enabled?: boolean;
  /** Brightness multiplier. Range 0.1 to 3. Default: 1. */
  brightness?: number;
  /** Contrast around mid gray. Range 0 to 3. Default: 1.08. */
  contrast?: number;
  /** Saturation multiplier. Range 0 to 3. Default: 1.12. */
  saturation?: number;
  /** Warm (positive) or cool (negative) color shift. Range -1 to 1. Default: 0.08. */
  temperature?: number;
  /** Magenta (positive) or green (negative) shift. Range -1 to 1. Default: 0. */
  tint?: number;
  /** Use the basic brightness/contrast/temperature fallback (without saturation). Default: false. */
  fallback?: boolean;
}

/** Anti-aliasing modes. */
export type AntiAliasingMode = 'smaa' | 'fxaa';

/** Anti-aliasing settings applied after tone mapping and color grading. */
export interface AntiAliasingOptions {
  /** Enable or disable anti-aliasing. Defaults to true for an options object. */
  enabled?: boolean;
  /** Primary filter. `smaa` falls back to `fxaa`. Default: `smaa`. */
  mode?: AntiAliasingMode;
  /** Use the FXAA fallback. Default: false. */
  fallback?: boolean;
}

/** Options for the render pipeline. */
export interface PipelineOptions {
  /** Quality preset. Controls internal render and bloom resolution. */
  quality?: QualityPreset;
  /** Bloom toggle or bloom settings. */
  bloom?: boolean | BloomOptions;
  /** Vignette toggle or vignette settings. */
  vignette?: boolean | VignetteOptions;
  /** Ambient occlusion toggle or settings. */
  ao?: boolean | AmbientOcclusionOptions;
  /** Screen-space reflection toggle or settings. */
  ssr?: boolean | ScreenSpaceReflectionOptions;
  /** Screen-space GI toggle or settings. */
  gi?: boolean | GlobalIlluminationOptions;
  /** Contact shadow toggle or settings. */
  contactShadows?: boolean | ContactShadowsOptions;
  /** Volumetric fog toggle or settings. */
  fog?: boolean | VolumetricFogOptions;
  /** Depth of field toggle or settings. */
  dof?: boolean | DepthOfFieldOptions;
  /** Color grading toggle or settings. */
  colorGrading?: boolean | ColorGradingOptions;
  /** Anti-aliasing toggle or settings. */
  antiAliasing?: boolean | AntiAliasingOptions;
}

/** Fully validated bloom settings. */
export interface ResolvedBloomOptions {
  /** True when bloom is enabled. */
  enabled: boolean;
  /** Brightness multiplier, 0 to 5. Default: 0.45. */
  strength: number;
  /** Blend between tight and wide bloom, 0 to 1. Default: 0.5. */
  radius: number;
  /** Luminance threshold, 0 to 10. Default: 0.85. */
  threshold: number;
  /** True when the cheap glow fallback is requested. */
  fallback: boolean;
}

/** Fully validated vignette settings. */
export interface ResolvedVignetteOptions {
  enabled: boolean;
  strength: number;
  softness: number;
}

/** Fully validated ambient occlusion settings. */
export interface ResolvedAmbientOcclusionOptions {
  /** True when ambient occlusion is enabled. */
  enabled: boolean;
  /** World-space occlusion radius, 0.05 to 10. Default: 0.5. */
  radius: number;
  /** Depth thickness used to reject distant samples, 0.01 to 10. Default: 1. */
  thickness: number;
  /** Occlusion strength, 0 to 5. Default: 1. */
  intensity: number;
  /** Sample count, integer from 4 to 32. Default: 12. */
  samples: number;
  /** Effect resolution scale, 0.25 to 1. Default: 0.5. */
  resolutionScale: number;
  /** True when the SSAO fallback is requested. */
  fallback: boolean;
}

/** Fully validated SSR settings. */
export interface ResolvedScreenSpaceReflectionOptions {
  /** True when screen-space reflections are enabled. */
  enabled: boolean;
  /** Reflection brightness multiplier, 0 to 5. Default: 1. */
  intensity: number;
  /** Maximum reflection ray distance in world units, 0.1 to 100. Default: 8. */
  maxDistance: number;
  /** Depth thickness for hit rejection, 0.01 to 10. Default: 0.5. */
  thickness: number;
  /** Ray march quality, 0.05 to 1. Default: 0.5. */
  quality: number;
  /** Effect resolution scale, 0.25 to 1. Default: 0.5. */
  resolutionScale: number;
  /** True when the environment-only fallback is requested. */
  fallback: boolean;
}

/** Fully validated GI settings. */
export interface ResolvedGlobalIlluminationOptions {
  /** True when screen-space GI is enabled. */
  enabled: boolean;
  /** Indirect light multiplier, 0 to 10. Default: 1. */
  intensity: number;
  /** Sampling radius in world units, 0.1 to 50. Default: 4. */
  radius: number;
  /** Depth thickness, 0.01 to 10. Default: 1. */
  thickness: number;
  /** Hemisphere slices, integer from 1 to 4. Default: 2. */
  slices: number;
  /** Samples per slice side, integer from 1 to 32. Default: 8. */
  steps: number;
  /** Effect resolution scale, 0.25 to 1. Default: 0.5. */
  resolutionScale: number;
  /** True when the environment and AO fallback is requested. */
  fallback: boolean;
}

/** Fully validated contact shadow settings. */
export interface ResolvedContactShadowsOptions {
  /** True when contact shadows are enabled. */
  enabled: boolean;
  /** Contact shadow darkness multiplier, 0 to 2. Default: 0.65. */
  intensity: number;
  /** Maximum ray distance in world units, 0.05 to 10. Default: 0.5. */
  maxDistance: number;
  /** Depth difference allowed as an occluder, 0.01 to 2. Default: 0.25. */
  thickness: number;
  /** Ray-march sample count, integer from 4 to 24. Default: 8. */
  steps: number;
  /** True when the disabled fallback is requested. */
  fallback: boolean;
}

/** Fully validated volumetric fog settings. */
export interface ResolvedVolumetricFogOptions {
  /** True when fog is enabled. */
  enabled: boolean;
  /** Fog density, 0.001 to 2. Default: 0.08. */
  density: number;
  /** Ambient fog color. Default: `#9db7d9`. */
  color: ColorInput;
  /** Light scattering contribution from the active directional light, 0 to 5. Default: 0.8. */
  scattering: number;
  /** Height below which fog stays at full density, -100 to 100. Default: 1.5. */
  height: number;
  /** Height falloff above `height`, 0 to 5. Default: 0.35. */
  falloff: number;
  /** Maximum ray march distance in world units, 0.5 to 200. Default: 35. */
  maxDistance: number;
  /** True when the single-tap analytic fog fallback is requested. */
  fallback: boolean;
}

/** Fully validated depth of field settings. */
export interface ResolvedDepthOfFieldOptions {
  /** True when depth of field is enabled. */
  enabled: boolean;
  /** Focus distance along the camera view direction in world units, 0.1 to 100. Default: 4. */
  focusDistance: number;
  /** Distance from focus where blur reaches full strength, 0.05 to 100. Default: 1.5. */
  focalLength: number;
  /** Bokeh size multiplier, 0 to 10. Default: 2. */
  bokehScale: number;
  /** True when the simple depth-blur fallback is requested. */
  fallback: boolean;
}

/** Fully validated color grading settings. */
export interface ResolvedColorGradingOptions {
  /** True when color grading is enabled. */
  enabled: boolean;
  /** Brightness multiplier, 0.1 to 3. Default: 1. */
  brightness: number;
  /** Contrast around mid gray, 0 to 3. Default: 1.08. */
  contrast: number;
  /** Saturation multiplier, 0 to 3. Default: 1.12. */
  saturation: number;
  /** Warm (positive) or cool (negative) color shift, -1 to 1. Default: 0.08. */
  temperature: number;
  /** Magenta (positive) or green (negative) shift, -1 to 1. Default: 0. */
  tint: number;
  /** True when the basic fallback without saturation is requested. */
  fallback: boolean;
}

/** Fully validated anti-aliasing settings. */
export interface ResolvedAntiAliasingOptions {
  /** True when anti-aliasing is enabled. */
  enabled: boolean;
  /** Primary filter; `smaa` falls back to `fxaa`. */
  mode: AntiAliasingMode;
  /** True when the FXAA fallback is requested. */
  fallback: boolean;
}

/** Fully validated pipeline options. */
export interface ResolvedPipelineOptions {
  quality: QualityPreset;
  bloom: ResolvedBloomOptions;
  vignette: ResolvedVignetteOptions;
  ao: ResolvedAmbientOcclusionOptions;
  ssr: ResolvedScreenSpaceReflectionOptions;
  gi: ResolvedGlobalIlluminationOptions;
  contactShadows: ResolvedContactShadowsOptions;
  fog: ResolvedVolumetricFogOptions;
  dof: ResolvedDepthOfFieldOptions;
  colorGrading: ResolvedColorGradingOptions;
  antiAliasing: ResolvedAntiAliasingOptions;
}

/** Runtime state common to effects that have a fallback path. */
export interface EffectRuntimeState {
  /** True when the fallback implementation is active, either by request or automatically. */
  readonly fallbackActive: boolean;
}

/** Bloom state returned by {@link PipelineApi.snapshot}. */
export interface BloomState extends ResolvedBloomOptions, EffectRuntimeState {
  /** Resolution scale used by the bloom blur passes. */
  readonly resolutionScale: number;
}

/** Ambient occlusion state returned by {@link PipelineApi.snapshot}. */
export interface AmbientOcclusionState
  extends ResolvedAmbientOcclusionOptions,
    EffectRuntimeState {}

/** SSR state returned by {@link PipelineApi.snapshot}. */
export interface ScreenSpaceReflectionState
  extends ResolvedScreenSpaceReflectionOptions,
    EffectRuntimeState {}

/** GI state returned by {@link PipelineApi.snapshot}. */
export interface GlobalIlluminationState
  extends ResolvedGlobalIlluminationOptions,
    EffectRuntimeState {}

/** Contact shadow state returned by {@link PipelineApi.snapshot}. */
export interface ContactShadowsState
  extends ResolvedContactShadowsOptions,
    EffectRuntimeState {}

/** Volumetric fog state returned by {@link PipelineApi.snapshot}. */
export interface VolumetricFogState
  extends ResolvedVolumetricFogOptions,
    EffectRuntimeState {}

/** Depth of field state returned by {@link PipelineApi.snapshot}. */
export interface DepthOfFieldState extends ResolvedDepthOfFieldOptions, EffectRuntimeState {}

/** Color grading state returned by {@link PipelineApi.snapshot}. */
export interface ColorGradingState extends ResolvedColorGradingOptions, EffectRuntimeState {}

/** Anti-aliasing state returned by {@link PipelineApi.snapshot}. */
export interface AntiAliasingState extends ResolvedAntiAliasingOptions, EffectRuntimeState {}

/** A read-only view of the current pipeline settings. */
export interface PipelineState {
  /** Pipeline quality preset. */
  readonly quality: QualityPreset;
  /** Internal scene render scale for the current quality preset. */
  readonly renderScale: number;
  /** True when the pipeline uses an offscreen pass. False means direct rendering. */
  readonly active: boolean;
  /** Names of enabled pipeline effects in render order. */
  readonly effects: readonly Exclude<EffectName, 'particles'>[];
  /** Current bloom settings. */
  readonly bloom: Readonly<BloomState>;
  /** Current vignette settings. */
  readonly vignette: Readonly<ResolvedVignetteOptions>;
  /** Current ambient occlusion settings. */
  readonly ao: Readonly<AmbientOcclusionState>;
  /** Current screen-space reflection settings. */
  readonly ssr: Readonly<ScreenSpaceReflectionState>;
  /** Current screen-space GI settings. */
  readonly gi: Readonly<GlobalIlluminationState>;
  /** Current contact shadow settings. */
  readonly contactShadows: Readonly<ContactShadowsState>;
  /** Current volumetric fog settings. */
  readonly fog: Readonly<VolumetricFogState>;
  /** Current depth-of-field settings. */
  readonly dof: Readonly<DepthOfFieldState>;
  /** Current color grading settings. */
  readonly colorGrading: Readonly<ColorGradingState>;
  /** Current anti-aliasing settings. */
  readonly antiAliasing: Readonly<AntiAliasingState>;
}

/** Options for {@link PipelineApi.measureCost}. */
export interface MeasureCostOptions {
  /** Measured frames per configuration. Integer from 1 to 30. Default: 4. */
  frames?: number;
  /** Warmup frames per configuration. Integer from 0 to 20. Default: 2. */
  warmup?: number;
  /** Effects to measure. Default: every effect. */
  effects?: readonly EffectName[];
}

/** Measured cost for one effect and its fallback. */
export interface EffectCost {
  /** Effect name. */
  readonly effect: EffectName;
  /** False when no particle system exists in the active scene. */
  readonly present: boolean;
  /** Average render-call time with the effect off, in milliseconds. */
  readonly baselineMs: number;
  /** Average render-call time with the primary effect on, in milliseconds. */
  readonly enabledMs: number | null;
  /** `enabledMs - baselineMs`, clamped to zero, in milliseconds. */
  readonly costMs: number | null;
  /** Average render-call time with the fallback implementation active, in milliseconds. */
  readonly fallbackMs: number | null;
  /** `fallbackMs - baselineMs`, clamped to zero, in milliseconds. */
  readonly fallbackCostMs: number | null;
  /** Short name of the fallback path. */
  readonly fallback: string;
}

/** Result of {@link PipelineApi.measureCost}. */
export interface EffectCostReport {
  /** Graphics backend in use. */
  readonly backend: Backend;
  /** `raf` waits for a browser animation frame to flush GPU work; `timer` is the Node fallback. */
  readonly method: 'raf' | 'timer';
  /** Frames counted. */
  readonly frames: number;
  /** Enabled effect names in render order. */
  readonly effects: readonly EffectCost[];
}

/** The public render pipeline surface. */
export interface PipelineApi {
  /** Returns a copy of the current pipeline settings. */
  snapshot(): PipelineState;
  /**
   * Changes one or more pipeline settings. Omitted sections and fields keep their current
   * values. Passing an effect options object enables that effect unless `enabled` is false.
   */
  configure(options: PipelineOptions): this;
  /**
   * Measures the wall-clock frame cost of each effect and its fallback on the active scene.
   * The scene and camera remain unchanged; pipeline settings and particle visibility are restored.
   */
  measureCost(options?: MeasureCostOptions): Promise<EffectCostReport>;
}
