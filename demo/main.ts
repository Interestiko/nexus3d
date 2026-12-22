import { MeshStandardNodeMaterial } from 'three/webgpu';
import { color, mix, uv } from 'three/tsl';
import { createNexus } from '../src/index.js';
import type {
  EffectName,
  EnvironmentPreset,
  Nexus,
  NexusAsset,
  NexusAssetInstance,
  NexusParticles,
  NexusScene,
  QualityPreset,
  ToneMappingMode,
} from '../src/index.js';

interface DemoHandle {
  nexus: Nexus;
  scene: NexusScene;
  particles: NexusParticles;
  ready: boolean;
  disposed: boolean;
  dispose: () => Promise<void>;
  getAsset: () => NexusAsset | null;
  getAssetInstance: () => NexusAssetInstance | null;
  getResourceCounts: () => {
    scenes: number;
    cameras: number;
    lights: number;
    objects: number;
    particles: number;
    resources: number;
  };
}

declare global {
  interface Window {
    __nexusDemo?: DemoHandle;
  }
}

type PipelineEffectName = Exclude<EffectName, 'particles'>;
type PipelineToggleName = PipelineEffectName | 'vignette';

function required<T extends Element>(selector: string): T {
  const element = document.querySelector<T>(selector);
  if (element === null) throw new Error(`Missing demo element: ${selector}`);
  return element;
}

const canvas = required<HTMLCanvasElement>('#scene');
const backendBadge = required<HTMLDivElement>('#backend-badge');
const fallbackNote = required<HTMLDivElement>('#fallback-note');
const stats = required<HTMLDivElement>('#stats');
const status = required<HTMLParagraphElement>('#status');
const pauseButton = required<HTMLButtonElement>('#pause-button');
const bloomButton = required<HTMLButtonElement>('#bloom-button');
const vignetteButton = required<HTMLButtonElement>('#vignette-button');
const qualitySelect = required<HTMLSelectElement>('#quality-select');
const environmentSelect = required<HTMLSelectElement>('#environment-select');
const toneMappingSelect = required<HTMLSelectElement>('#tone-mapping-select');
const disposeButton = required<HTMLButtonElement>('#dispose-button');
const errorOverlay = required<HTMLDivElement>('#error-overlay');

const effectButtons: Record<PipelineToggleName, HTMLButtonElement> = {
  bloom: bloomButton,
  vignette: vignetteButton,
  ao: required<HTMLButtonElement>('#ao-button'),
  ssr: required<HTMLButtonElement>('#ssr-button'),
  gi: required<HTMLButtonElement>('#gi-button'),
  contactShadows: required<HTMLButtonElement>('#contact-shadows-button'),
  fog: required<HTMLButtonElement>('#fog-button'),
  dof: required<HTMLButtonElement>('#dof-button'),
  colorGrading: required<HTMLButtonElement>('#grading-button'),
  antiAliasing: required<HTMLButtonElement>('#aa-button'),
};
const particlesButton = required<HTMLButtonElement>('#particles-button');
const fallbackButton = required<HTMLButtonElement>('#fallback-button');
const loadGlbButton = required<HTMLButtonElement>('#load-glb-button');
const loadGltfButton = required<HTMLButtonElement>('#load-gltf-button');
const loadCompressedButton = required<HTMLButtonElement>('#load-compressed-button');
const unloadAssetButton = required<HTMLButtonElement>('#unload-asset-button');
const assetStatus = required<HTMLSpanElement>('#asset-status');

const params = new URLSearchParams(window.location.search);
const backend = params.get('backend') === 'webgl2' ? 'webgl2' : 'auto';

function showError(message: string): void {
  errorOverlay.hidden = false;
  errorOverlay.textContent = message;
  status.textContent = 'Error';
  document.body.dataset.state = 'error';
}

function updateStats(): void {
  const snapshot = window.__nexusDemo?.nexus.stats.snapshot();
  if (snapshot === undefined) return;
  const memory = (snapshot.memory.totalBytes / (1024 * 1024)).toFixed(1);
  stats.textContent = [
    `${snapshot.fps.toFixed(1)} fps`,
    `${snapshot.frameTimeMs.toFixed(2)} ms`,
    `${snapshot.drawCalls} draws`,
    `${snapshot.triangles} tris`,
    `${memory} MB`,
    `${snapshot.width}×${snapshot.height} @${snapshot.pixelRatio}`,
  ].join(' · ');
}

async function main(): Promise<void> {
  try {
    const nexus = await createNexus({
      canvas,
      backend,
      antialias: true,
      shadows: true,
      toneMapping: 'aces',
      exposure: 1.1,
      decoderPath: '/decoders',
      pipeline: {
        quality: 'high',
        bloom: { enabled: true, strength: 0.4, radius: 0.55, threshold: 0.85 },
        vignette: { enabled: true, strength: 0.25, softness: 0.4 },
        ao: { enabled: true, radius: 0.55, thickness: 1.1, intensity: 1.3, samples: 12 },
        ssr: { enabled: false, intensity: 1, maxDistance: 8, thickness: 0.5, quality: 0.5 },
        gi: { enabled: false, intensity: 1, radius: 4, thickness: 1, slices: 2, steps: 8 },
        fog: {
          enabled: true,
          density: 0.035,
          color: '#9db7d9',
          scattering: 0.7,
          height: 0.4,
          falloff: 0.3,
          maxDistance: 26,
        },
        dof: { enabled: false, focusDistance: 7, focalLength: 2, bokehScale: 2 },
        colorGrading: {
          enabled: true,
          brightness: 1,
          contrast: 1.08,
          saturation: 1.12,
          temperature: 0.08,
          tint: 0,
        },
        antiAliasing: { enabled: true, mode: 'smaa' },
      },
    });

    let fallbackMode = false;

    const syncPipelineControls = (): void => {
      const state = nexus.pipeline.snapshot();
      for (const effect of Object.keys(effectButtons) as PipelineToggleName[]) {
        effectButtons[effect].setAttribute('aria-pressed', String(state[effect].enabled));
      }
      fallbackButton.setAttribute('aria-pressed', String(fallbackMode));
      particlesButton.setAttribute('aria-pressed', String(particles.enabled));
      qualitySelect.value = state.quality;
    };

    const syncMaterialControls = (): void => {
      const environment = scene.environment;
      environmentSelect.value = environment?.preset ?? 'studio';
      toneMappingSelect.value = nexus.toneMapping.snapshot().mode;
    };

    const setQuality = (quality: QualityPreset): void => {
      nexus.pipeline.configure({ quality });
      syncPipelineControls();
    };

    backendBadge.textContent = nexus.backend === 'webgpu' ? 'WebGPU' : 'WebGL2';
    backendBadge.dataset.backend = nexus.backend;

    if (nexus.fallbackReason !== null) {
      fallbackNote.hidden = false;
      fallbackNote.textContent = nexus.fallbackReason;
    }

    const scene = nexus.scenes.create({
      name: 'Studio',
      background: '#0b0d12',
      environment: { preset: 'studio', intensity: 0.65, rotation: 20 },
    });

    scene.cameras.add({
      name: 'Studio camera',
      fov: 45,
      position: [4.5, 3.2, 6.5],
      lookAt: [0, 0.9, 0],
    });

    scene.lights.add({
      type: 'hemisphere',
      name: 'Sky fill',
      skyColor: '#bcd4ff',
      groundColor: '#1a1d24',
      intensity: 0.55,
    });

    const keyLight = scene.lights.add({
      type: 'directional',
      name: 'Key light',
      color: '#fff1d6',
      intensity: 2.8,
      position: [4, 7, 5],
      target: [0, 0, 0],
      castShadow: true,
      shadowMapSize: 2048,
      shadowCameraSize: 8,
      shadowNear: 0.5,
      shadowFar: 30,
      shadowBias: -0.0005,
      shadowNormalBias: 0.02,
    });
    keyLight.setTarget(0, 0.4, 0);

    const floorChecker = nexus.textures.create({
      type: 'checker',
      name: 'Floor tiles',
      width: 256,
      height: 256,
      cells: 8,
      colorA: '#394456',
      colorB: '#11151d',
      repeat: [8, 8],
    });
    const floorNormal = nexus.textures.create({
      type: 'normal',
      name: 'Floor grout',
      width: 256,
      height: 256,
      cells: 8,
      strength: 1.2,
      repeat: [8, 8],
    });
    const floorMaterial = nexus.materials.create({
      name: 'Tiled floor',
      map: floorChecker,
      normalMap: floorNormal,
      normalScale: [0.5, 0.5],
      roughness: 0.55,
      metalness: 0.15,
    });

    scene.objects.add({
      name: 'Floor',
      geometry: { type: 'plane', width: 30, height: 30 },
      material: floorMaterial,
      rotation: [-90, 0, 0],
      castShadow: false,
      receiveShadow: true,
    });

    const sphere = scene.objects.add({
      name: 'Glass sphere',
      geometry: { type: 'sphere', radius: 1.1, widthSegments: 48, heightSegments: 24 },
      material: { preset: 'glass', name: 'Glass sphere material', roughness: 0.03 },
      position: [0, 1.1, 0],
      castShadow: true,
      receiveShadow: true,
    });

    const blueBox = scene.objects.add({
      name: 'Blue box',
      geometry: { type: 'box', width: 1.4, height: 1.4, depth: 1.4 },
      material: {
        preset: 'emissive',
        name: 'Blue glow',
        color: '#10213f',
        emissive: '#8fb9ff',
        emissiveIntensity: 3,
        roughness: 0.35,
        metalness: 0.3,
      },
      position: [-2.2, 0.7, 0.6],
      rotation: [0, 25, 0],
      castShadow: true,
      receiveShadow: true,
    });

    const customOrange = new MeshStandardNodeMaterial({ roughness: 0.32, metalness: 0.2 });
    customOrange.colorNode = mix(color('#ff7a59'), color('#ffd166'), uv().y);
    const orangeMaterial = nexus.materials.createCustom(customOrange, {
      name: 'Sunset gradient',
    });

    const orangeBox = scene.objects.add({
      name: 'Orange box',
      geometry: { type: 'box', width: 1, height: 1, depth: 1 },
      material: orangeMaterial,
      position: [2, 0.5, -0.8],
      rotation: [0, -18, 0],
      castShadow: true,
      receiveShadow: true,
    });

    const particles = scene.particles.add({
      name: 'Dust motes',
      count: 420,
      position: [0, 0.25, 0],
      color: '#9fd4ff',
      size: 0.075,
      speed: 0.45,
      spread: 2.6,
      height: 2.6,
      opacity: 0.85,
      blending: 'additive',
    });

    nexus.on('frame', ({ elapsed }) => {
      sphere.setRotation(0, elapsed * 18, 0);
      blueBox.setRotation(0, 25 + elapsed * 12, 0);
      orangeBox.setRotation(0, -18 - elapsed * 9, 0);
    });

    nexus.on('backendfallback', ({ reason }) => {
      fallbackNote.hidden = false;
      fallbackNote.textContent = reason;
    });

    nexus.on('error', ({ error }) => {
      showError(`${error.code}: ${error.message}${error.hint ? `\n${error.hint}` : ''}`);
    });

    const statsTimer = window.setInterval(updateStats, 250);

    let currentAsset: NexusAsset | null = null;
    let currentInstance: NexusAssetInstance | null = null;
    let assetBusy = false;

    const syncAssetControls = (): void => {
      const unavailable = nexus.disposed || assetBusy;
      loadGlbButton.disabled = unavailable;
      loadGltfButton.disabled = unavailable;
      loadCompressedButton.disabled = unavailable;
      unloadAssetButton.disabled = unavailable || currentAsset === null;
    };

    const unloadAsset = (): void => {
      const instance = currentInstance;
      const asset = currentAsset;
      currentInstance = null;
      currentAsset = null;
      try {
        instance?.dispose();
      } catch (error) {
        assetStatus.textContent = `Unload warning: ${error instanceof Error ? error.message : String(error)}`;
      }
      try {
        asset?.dispose();
      } catch (error) {
        assetStatus.textContent = `Unload warning: ${error instanceof Error ? error.message : String(error)}`;
      }
      if (nexus.disposed) {
        assetStatus.textContent = 'Disposed';
      } else {
        assetStatus.textContent = 'No asset loaded';
      }
      syncAssetControls();
    };

    const loadAsset = async (url: string): Promise<void> => {
      if (assetBusy || nexus.disposed) return;
      assetBusy = true;
      syncAssetControls();
      assetStatus.textContent = 'Loading…';
      try {
        const asset = await nexus.assets.load(url, {
          onProgress: (progress) => {
            assetStatus.textContent =
              progress.phase === 'download'
                ? `Downloading ${Math.round(progress.ratio * 100)}%…`
                : progress.phase === 'parse'
                  ? 'Preparing asset…'
                  : 'Asset ready';
          },
        });
        if (nexus.disposed) {
          asset.dispose();
          return;
        }
        unloadAsset();
        const instance = asset.instantiate({
          scene,
          name: asset.name,
          position: [0, 2.85, -0.2],
          rotation: [0, 25, 0],
          scale: 1.15,
          autoplay: asset.animationNames[0] ?? false,
        });
        currentAsset = asset;
        currentInstance = instance;
        assetStatus.textContent = `${asset.name}: ${asset.stats.meshes} meshes · ${asset.stats.materials} materials · ${asset.stats.textures} textures · ${asset.stats.animations} clips`;
      } catch (error) {
        assetStatus.textContent = `Load failed: ${error instanceof Error ? error.message : String(error)}`;
      } finally {
        assetBusy = false;
        syncAssetControls();
      }
    };

    const dispose = async (): Promise<void> => {
      if (window.__nexusDemo?.disposed === true) return;
      window.clearInterval(statsTimer);
      for (const control of document.querySelectorAll<HTMLButtonElement | HTMLSelectElement>(
        '#controls button, #controls select, #asset-panel button',
      )) {
        control.disabled = true;
      }
      status.textContent = 'Disposing…';
      await nexus.dispose();
      currentAsset = null;
      currentInstance = null;
      assetStatus.textContent = 'Disposed';
      if (window.__nexusDemo !== undefined) window.__nexusDemo.disposed = true;
      status.textContent = 'Disposed';
      document.body.dataset.state = 'disposed';
    };

    pauseButton.addEventListener('click', () => {
      if (nexus.running) {
        nexus.stop();
        pauseButton.textContent = 'Resume';
        status.textContent = 'Paused';
      } else {
        nexus.start();
        pauseButton.textContent = 'Pause';
        status.textContent = 'Running';
      }
    });

    for (const effect of Object.keys(effectButtons) as PipelineToggleName[]) {
      effectButtons[effect].addEventListener('click', () => {
        const state = nexus.pipeline.snapshot();
        nexus.pipeline.configure({
          [effect]: { enabled: !state[effect].enabled },
        });
        syncPipelineControls();
      });
    }

    particlesButton.addEventListener('click', () => {
      particles.setEnabled(!particles.enabled);
      syncPipelineControls();
    });

    fallbackButton.addEventListener('click', () => {
      fallbackMode = !fallbackMode;
      const state = nexus.pipeline.snapshot();
      nexus.pipeline.configure({
        ao: { enabled: state.ao.enabled, fallback: fallbackMode },
        ssr: { enabled: state.ssr.enabled, fallback: fallbackMode },
        gi: { enabled: state.gi.enabled, fallback: fallbackMode },
        fog: { enabled: state.fog.enabled, fallback: fallbackMode },
        bloom: { enabled: state.bloom.enabled, fallback: fallbackMode },
        dof: { enabled: state.dof.enabled, fallback: fallbackMode },
        colorGrading: { enabled: state.colorGrading.enabled, fallback: fallbackMode },
        antiAliasing: {
          enabled: state.antiAliasing.enabled,
          mode: state.antiAliasing.mode,
          fallback: fallbackMode,
        },
      });
      syncPipelineControls();
    });

    qualitySelect.addEventListener('change', () => {
      const value = qualitySelect.value;
      if (value === 'low' || value === 'medium' || value === 'high') setQuality(value);
    });

    environmentSelect.addEventListener('change', () => {
      const value = environmentSelect.value;
      if (value === 'studio' || value === 'neutral' || value === 'sunset' || value === 'night') {
        scene.setEnvironment({ preset: value as EnvironmentPreset });
        syncMaterialControls();
      }
    });

    toneMappingSelect.addEventListener('change', () => {
      const value = toneMappingSelect.value;
      if (value === 'aces' || value === 'agx' || value === 'neutral' || value === 'none') {
        nexus.toneMapping.configure({ mode: value as ToneMappingMode });
        syncMaterialControls();
      }
    });

    disposeButton.addEventListener('click', () => {
      void dispose();
    });
    loadGlbButton.addEventListener('click', () => {
      void loadAsset('/fixtures/valid/animated.glb');
    });
    loadGltfButton.addEventListener('click', () => {
      void loadAsset('/fixtures/valid/scene.gltf');
    });
    loadCompressedButton.addEventListener('click', () => {
      void loadAsset('/fixtures/valid/compressed.gltf');
    });
    unloadAssetButton.addEventListener('click', () => {
      if (assetBusy) return;
      unloadAsset();
    });

    for (const control of document.querySelectorAll<HTMLButtonElement | HTMLSelectElement>(
      '#controls button, #controls select',
    )) {
      if (
        control.id !== 'pause-button' &&
        control.id !== 'dispose-button' &&
        control.id !== 'load-glb-button' &&
        control.id !== 'load-gltf-button' &&
        control.id !== 'load-compressed-button' &&
        control.id !== 'unload-asset-button'
      ) {
        control.disabled = false;
      }
    }
    syncPipelineControls();
    syncMaterialControls();
    syncAssetControls();

    window.__nexusDemo = {
      nexus,
      scene,
      particles,
      ready: true,
      disposed: false,
      dispose,
      getAsset: () => currentAsset,
      getAssetInstance: () => currentInstance,
      getResourceCounts: () => ({
        scenes: nexus.scenes.list().length,
        cameras: scene.cameras.list().length,
        lights: scene.lights.list().length,
        objects: scene.objects.list().length,
        particles: scene.particles.list().length,
        resources: scene.resourceCount,
      }),
    };

    nexus.start();
    status.textContent = 'Running';
    document.body.dataset.state = 'ready';
    updateStats();
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    showError(message);
    console.error(error);
  }
}

void main();
