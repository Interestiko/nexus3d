import type {
  AmbientOcclusionOptions,
  AmbientOcclusionState,
  AntiAliasingMode,
  AntiAliasingOptions,
  AntiAliasingState,
  BloomOptions,
  BloomState,
  ColorGradingOptions,
  ColorGradingState,
  ContactShadowsOptions,
  ContactShadowsState,
  DepthOfFieldOptions,
  DepthOfFieldState,
  EffectCost,
  EffectCostReport,
  EffectName,
  GlobalIlluminationOptions,
  GlobalIlluminationState,
  MeasureCostOptions,
  Nexus,
  PipelineApi,
  PipelineOptions,
  PipelineState,
  QualityPreset,
  ScreenSpaceReflectionOptions,
  ScreenSpaceReflectionState,
  VignetteOptions,
  VolumetricFogOptions,
  VolumetricFogState,
} from 'nexus3d';

export async function configurePipeline(nx: Nexus): Promise<EffectCostReport> {
  const pipeline: PipelineApi = nx.pipeline;
  const quality: QualityPreset = 'high';
  const bloom: BloomOptions = { enabled: true, strength: 0.4, radius: 0.55, threshold: 0.85, fallback: false };
  const vignette: VignetteOptions = { enabled: true, strength: 0.25, softness: 0.4 };
  const ao: AmbientOcclusionOptions = {
    enabled: true,
    radius: 0.5,
    thickness: 1,
    intensity: 1,
    samples: 12,
    resolutionScale: 0.5,
    fallback: false,
  };
  const ssr: ScreenSpaceReflectionOptions = {
    enabled: true,
    intensity: 1,
    maxDistance: 8,
    thickness: 0.5,
    quality: 0.5,
    resolutionScale: 0.5,
    fallback: false,
  };
  const gi: GlobalIlluminationOptions = {
    enabled: true,
    intensity: 1,
    radius: 4,
    thickness: 1,
    slices: 2,
    steps: 8,
    resolutionScale: 0.5,
    fallback: false,
  };
  const contactShadows: ContactShadowsOptions = {
    enabled: true,
    intensity: 0.65,
    maxDistance: 0.5,
    thickness: 0.25,
    steps: 8,
    fallback: false,
  };
  const fog: VolumetricFogOptions = {
    enabled: true,
    density: 0.06,
    color: '#9db7d9',
    scattering: 0.8,
    height: 1.5,
    falloff: 0.35,
    maxDistance: 35,
    fallback: false,
  };
  const dof: DepthOfFieldOptions = {
    enabled: true,
    focusDistance: 4,
    focalLength: 1.5,
    bokehScale: 2,
    fallback: false,
  };
  const colorGrading: ColorGradingOptions = {
    enabled: true,
    brightness: 1,
    contrast: 1.08,
    saturation: 1.12,
    temperature: 0.08,
    tint: 0,
    fallback: false,
  };
  const aaMode: AntiAliasingMode = 'smaa';
  const antiAliasing: AntiAliasingOptions = { enabled: true, mode: aaMode, fallback: false };

  const options: PipelineOptions = {
    quality,
    bloom,
    vignette,
    ao,
    ssr,
    gi,
    contactShadows,
    fog,
    dof,
    colorGrading,
    antiAliasing,
  };
  pipeline.configure(options);
  pipeline.configure({ quality: 'medium', bloom: { strength: 0.6 } });

  const state: PipelineState = pipeline.snapshot();
  const bloomState: Readonly<BloomState> = state.bloom;
  const vignetteState: Readonly<VignetteOptions> = state.vignette;
  const aoState: Readonly<AmbientOcclusionState> = state.ao;
  const ssrState: Readonly<ScreenSpaceReflectionState> = state.ssr;
  const giState: Readonly<GlobalIlluminationState> = state.gi;
  const contactState: Readonly<ContactShadowsState> = state.contactShadows;
  const fogState: Readonly<VolumetricFogState> = state.fog;
  const dofState: Readonly<DepthOfFieldState> = state.dof;
  const gradingState: Readonly<ColorGradingState> = state.colorGrading;
  const aaState: Readonly<AntiAliasingState> = state.antiAliasing;
  const effects: readonly EffectName[] = state.effects;
  console.log(
    state.quality,
    state.renderScale,
    state.active,
    effects.length,
    bloomState.fallbackActive,
    vignetteState.strength,
    aoState.fallbackActive,
    ssrState.fallbackActive,
    giState.fallbackActive,
    contactState.enabled,
    fogState.fallbackActive,
    dofState.fallbackActive,
    gradingState.fallbackActive,
    aaState.fallbackActive,
  );

  const measureOptions: MeasureCostOptions = {
    frames: 4,
    warmup: 2,
    effects: ['ao', 'ssr', 'gi', 'contactShadows', 'fog', 'bloom', 'dof', 'colorGrading', 'antiAliasing', 'particles'],
  };
  const report: EffectCostReport = await pipeline.measureCost(measureOptions);
  console.log(report.backend, report.method, report.frames);
  for (const entry of report.effects) {
    const cost: EffectCost = entry;
    console.log(
      cost.effect,
      cost.present,
      cost.baselineMs,
      cost.enabledMs,
      cost.costMs,
      cost.fallbackMs,
      cost.fallbackCostMs,
      cost.fallback,
    );
  }
  return report;
}
