import { createNexus } from 'nexus3d';
import type {
  Backend,
  BackendPreference,
  ColorInput,
  Nexus,
  NexusEventMap,
  NexusOptions,
  NexusStats,
  StatsApi,
  ToneMappingApi,
  ToneMappingMode,
  ToneMappingOptions,
  ToneMappingState,
  Vec3,
} from 'nexus3d';

export async function startMinimalApp(canvas: HTMLCanvasElement | string): Promise<Nexus> {
  const backendPreference: BackendPreference = 'auto';
  const options: NexusOptions = {
    canvas,
    backend: backendPreference,
    autoResize: true,
    pixelRatio: 1,
    antialias: true,
    shadows: true,
    toneMapping: 'aces',
    exposure: 1,
  };
  const nx = await createNexus(options);

  const backend: Backend = nx.backend;
  const statsApi: StatsApi = nx.stats;
  const toneMapping: ToneMappingApi = nx.toneMapping;
  const mode: ToneMappingMode = 'agx';
  const toneOptions: ToneMappingOptions = { mode, exposure: 1.1 };
  toneMapping.configure(toneOptions);
  const toneState: ToneMappingState = toneMapping.snapshot();

  const background: ColorInput = '#0b0d12';
  const scene = nx.scenes.create({ name: 'Minimal', background });
  const cameraPosition: Vec3 = [0, 2, 6];
  scene.cameras.add({ fov: 45, position: cameraPosition, lookAt: [0, 1, 0] });
  scene.lights.add({ type: 'directional', intensity: 2, position: [3, 5, 4], castShadow: true });

  const cube = scene.objects.add({
    name: 'Cube',
    geometry: { type: 'box', width: 1, height: 1, depth: 1 },
    material: { color: '#4f8cff', roughness: 0.4 },
    position: [0, 0.5, 0],
  });

  const onFrame = (payload: NexusEventMap['frame']): void => {
    console.log(payload.frame, payload.delta, payload.elapsed);
  };
  const onResize = (payload: NexusEventMap['resize']): void => {
    console.log(payload.width, payload.height, payload.pixelRatio);
  };
  const onFallback = (payload: NexusEventMap['backendfallback']): void => {
    console.log(payload.requested, payload.actual, payload.reason);
  };
  const onError = (payload: NexusEventMap['error']): void => {
    console.error(payload.error.code, payload.error.message);
  };
  nx.on('frame', onFrame);
  nx.on('backendfallback', onFallback);
  nx.on('error', onError);
  nx.once('resize', onResize);
  nx.off('frame', onFrame);

  const stats: NexusStats = statsApi.snapshot();
  console.log(backend, stats.fps, stats.memory.totalBytes, toneState.mode, cube.id, scene.id);

  nx.start();
  return nx;
}

export function stepAndDispose(nx: Nexus): Promise<void> {
  nx.renderFrame(1 / 60);
  nx.resize();
  nx.stop();
  return nx.dispose();
}
