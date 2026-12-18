import { Group, MeshStandardMaterial, Texture } from 'three';
import { describe, expect, it, vi } from 'vitest';
import { createNexusInstance } from '../../src/Nexus.js';
import type { ResolvedNexusOptions } from '../../src/core/types.js';
import { resolvePerformanceOptions } from '../../src/performance/validation.js';
import { resolvePipelineOptions, updatePipelineOptions } from '../../src/pipeline/validation.js';
import { resolveToneMappingOptions } from '../../src/core/toneMapping.js';
import type { ToneMappingOptions, ToneMappingState } from '../../src/core/types.js';
import { SceneManager } from '../../src/scene/SceneManager.js';
import type { Scene } from '../../src/scene/Scene.js';
import type { SceneAttachment } from '../../src/scene/Scene.js';
import type { SceneRuntimeContext } from '../../src/scene/context.js';
import type {
  SceneDocument,
  SceneInstanceDocument,
  SceneMaterialDocument,
  SceneTextureDocument,
} from '../../src/scene/document.js';
import { validateSceneDocument } from '../../src/scene/serialization.js';
import { TextureHandle } from '../../src/textures/TextureHandle.js';
import { validateTextureLoadOptions } from '../../src/textures/validation.js';
import type { AssetInstantiateOptions, NexusAssetInstance } from '../../src/assets/types.js';
import type { MaterialLibrary } from '../../src/materials/MaterialLibrary.js';

function makeOptions(
  canvas: HTMLCanvasElement,
  overrides: Partial<ResolvedNexusOptions> = {},
): ResolvedNexusOptions {
  return {
    canvas,
    backend: 'auto',
    autoResize: false,
    pixelRatio: 1,
    antialias: true,
    shadows: true,
    toneMapping: 'aces',
    exposure: 1,
    pipeline: resolvePipelineOptions(),
    performance: resolvePerformanceOptions(),
    gpuTiming: false,
    ...overrides,
  };
}

function makeRenderer(): Record<string, unknown> {
  return {
    setAnimationLoop: vi.fn(async () => undefined),
    dispose: vi.fn(async () => undefined),
    compileAsync: vi.fn(async () => undefined),
    toneMapping: 0,
    toneMappingExposure: 1,
    render: vi.fn(() => undefined),
    info: {
      reset: vi.fn(),
      render: { drawCalls: 0, triangles: 0 },
      memory: { geometries: 0, textures: 0, programs: 0, renderTargets: 0, total: 0 },
    },
  };
}

function makeNexus() {
  const canvas = {} as HTMLCanvasElement;
  return createNexusInstance(
    makeRenderer() as never,
    makeOptions(canvas),
    canvas,
    'webgl2',
    null,
    { width: 800, height: 600 },
  );
}

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function buildSampleScene(nx: ReturnType<typeof makeNexus>) {
  const texture = nx.textures.create({ type: 'checker', width: 8, height: 8, name: 'Checkers' });
  const material = nx.materials.create({
    preset: 'metal',
    map: texture,
    name: 'Metal Map',
  });
  const scene = nx.scenes.create({
    name: 'Origin',
    background: '#102030',
    environment: { preset: 'sunset', intensity: 1.2, rotation: 30 },
  });
  const camera = scene.cameras.add({
    name: 'Main',
    fov: 60,
    near: 0.2,
    far: 500,
    position: [2, 3, 4],
    lookAt: [0, 1, 0],
  });
  scene.cameras.add({ name: 'Second' });
  scene.lights.add({
    type: 'directional',
    name: 'Sun',
    intensity: 2,
    color: '#ffeecc',
    position: [5, 10, 3],
    castShadow: true,
    shadowMapSize: 1024,
  });
  scene.lights.add({ type: 'hemisphere', name: 'Sky', intensity: 0.7, skyColor: '#aaccff', groundColor: '#332211' });
  const high = scene.objects.add({
    name: 'High',
    geometry: { type: 'sphere', radius: 2 },
    material,
    position: [1, 2, 3],
    rotation: [10, 20, 30],
    scale: [2, 1, 2],
  });
  const low = scene.objects.add({
    name: 'Low',
    geometry: { type: 'box', width: 1.5, height: 1, depth: 0.5 },
    material: { color: '#ff0000', roughness: 0.9 },
    castShadow: false,
    receiveShadow: false,
  });
  scene.lods.add({
    name: 'Detail',
    levels: [
      { distance: 5, object: high },
      { distance: 20, object: low },
    ],
    distanceScale: 2,
    hysteresis: 0.2,
    enabled: true,
  });
  scene.particles.add({
    name: 'Dust',
    count: 50,
    position: [0, 1, 0],
    color: '#aabbcc',
    opacity: 0.5,
    speed: 1.5,
    blending: 'normal',
    fallback: true,
  });
  nx.toneMapping.configure({ mode: 'agx', exposure: 1.25 });
  nx.pipeline.configure({
    quality: 'low',
    bloom: { enabled: true, strength: 0.7 },
    vignette: { enabled: true, strength: 0.3 },
  });
  return { scene, camera, high, low, material, texture };
}

describe('scene serialization and deserialization', () => {
  it('roundtrips a rich scene through a versioned document and restores rendering settings', async () => {
    const nx = makeNexus();
    const { scene, material, texture } = buildSampleScene(nx);
    const document = scene.serialize();

    expect(document.schemaVersion).toBe(1);
    expect(document.name).toBe('Origin');
    expect(document.background).toBe('#102030');
    expect(document.environment).toEqual({
      preset: 'sunset',
      textureId: null,
      intensity: 1.2,
      rotation: 30,
    });
    expect(document.rendering.toneMapping).toEqual({ mode: 'agx', exposure: 1.25 });
    expect(document.rendering.pipeline.quality).toBe('low');
    expect(document.rendering.pipeline.bloom).toMatchObject({ enabled: true, strength: 0.7 });
    expect(document.resources.textures).toHaveLength(1);
    expect(document.resources.textures[0]).toMatchObject({
      id: 'texture-1',
      name: 'Checkers',
      source: 'procedural',
      url: null,
      procedural: { type: 'checker', width: 8, height: 8, cells: 8, strength: 1, wrap: 'repeat' },
    });
    expect(document.resources.materials).toHaveLength(2);
    expect(document.resources.materials[0]).toMatchObject({
      id: 'material-1',
      name: 'Metal Map',
      kind: 'builtin',
      type: 'standard',
      preset: 'metal',
      textures: { map: 'texture-1' },
    });
    expect(document.resources.materials[0]?.options).toMatchObject({
      color: '#d8dee9',
      metalness: 1,
      roughness: 0.25,
    });
    expect(document.resources.materials[1]?.kind).toBe('builtin');
    expect(document.cameras).toHaveLength(2);
    expect(document.cameras[0]).toMatchObject({ id: 'camera-1', name: 'Main', fov: 60, near: 0.2, far: 500 });
    expect(document.activeCameraId).toBe('camera-1');
    expect(document.lights).toHaveLength(2);
    expect(document.lights[0]).toMatchObject({
      id: 'light-1',
      name: 'Sun',
      type: 'directional',
      intensity: 2,
      color: '#ffeecc',
      castShadow: true,
      shadowMapSize: 1024,
    });
    expect(document.lights[1]).toMatchObject({
      type: 'hemisphere',
      skyColor: '#aaccff',
      groundColor: '#332211',
    });
    expect(document.objects.map((object) => object.id)).toEqual(['object-1', 'object-2']);
    expect(document.objects[0]).toMatchObject({
      name: 'High',
      materialId: 'material-1',
      position: [1, 2, 3],
      rotation: [10, 20, 30],
      scale: [2, 1, 2],
      visible: true,
    });
    expect(document.objects[1]).toMatchObject({
      materialId: 'material-2',
      castShadow: false,
      receiveShadow: false,
      visible: false,
    });
    expect(document.lods).toEqual([
      {
        id: 'lod-1',
        name: 'Detail',
        levels: [
          { distance: 5, objectId: 'object-1' },
          { distance: 20, objectId: 'object-2' },
        ],
        distanceScale: 2,
        hysteresis: 0.2,
        enabled: true,
      },
    ]);
    expect(document.particles[0]).toMatchObject({
      name: 'Dust',
      count: 50,
      color: '#aabbcc',
      opacity: 0.5,
      blending: 'normal',
      fallback: true,
      enabled: true,
    });
    expect(document.instances).toEqual([]);

    const report = validateSceneDocument(document);
    expect(report).toEqual({ valid: true, errors: [], warnings: [], issues: [] });
    expect(validateSceneDocument(JSON.stringify(document)).valid).toBe(true);
    expect(nx.scenes.validate(document)).toEqual(report);
    expect(scene.validate()).toEqual(report);

    const inspection = scene.inspect();
    expect(inspection.sceneId).toBe(scene.id);
    expect(inspection.disposed).toBe(false);
    expect(inspection.summary).toMatchObject({
      objects: 2,
      cameras: 2,
      lights: 2,
      lods: 1,
      particles: 1,
      textures: 1,
      materials: 2,
      assets: 0,
      instances: 0,
    });
    expect(inspection.cameras[0]?.active).toBe(true);
    expect(inspection.cameras[1]?.active).toBe(false);
    expect(inspection.objects[0]).toMatchObject({
      materialId: 'material-1',
      materialName: 'Metal Map',
      materialResolved: true,
      materialCustom: false,
      textureIds: ['texture-1'],
      lodId: 'lod-1',
    });
    expect(inspection.objects[1]?.lodId).toBe('lod-1');
    expect(inspection.dependencies).toContainEqual({
      from: 'object-1',
      to: 'material-1',
      kind: 'material',
    });
    expect(inspection.dependencies).toContainEqual({
      from: 'material-1',
      to: 'texture-1',
      kind: 'texture',
    });
    expect(inspection.worldAttachmentCount).toBe(0);
    expect(inspection.issues).toEqual([]);

    nx.toneMapping.configure({ mode: 'none', exposure: 1 });
    nx.pipeline.configure({ quality: 'high', bloom: false, vignette: false });
    const loaded = await nx.scenes.deserialize(document);
    expect(nx.scenes.active).toBe(loaded);
    expect(loaded.name).toBe('Origin');
    expect(nx.toneMapping.snapshot()).toEqual({ mode: 'agx', exposure: 1.25 });
    expect(nx.pipeline.snapshot().quality).toBe('low');
    expect(nx.pipeline.snapshot().bloom.enabled).toBe(true);
    expect(nx.pipeline.snapshot().vignette.enabled).toBe(true);

    expect(loaded.serialize()).toEqual(document);
    expect(loaded.validate().valid).toBe(true);
    expect(loaded.environment).toEqual({
      preset: 'sunset',
      textureId: null,
      intensity: 1.2,
      rotation: 30,
    });
    expect(loaded.cameras.list()[0]?.fov).toBe(60);
    expect(loaded.objects.list()[0]?.name).toBe('High');
    expect(loaded.objects.list()[1]?.material).not.toBeNull();
    expect(material.disposed).toBe(false);
    expect(texture.disposed).toBe(false);

    await nx.dispose();
  });

  it('does not apply rendering settings when rendering is false and respects name and activate', async () => {
    const nx = makeNexus();
    const scene = nx.scenes.create({ name: 'Original', background: '#010203' });
    scene.cameras.add({ name: 'Cam' });
    const document = scene.serialize();
    nx.toneMapping.configure({ mode: 'neutral', exposure: 2 });
    nx.pipeline.configure({ quality: 'medium' });
    const loaded = await nx.scenes.deserialize(JSON.stringify(document), {
      rendering: false,
      activate: false,
      name: 'Loaded copy',
    });
    expect(nx.scenes.active).toBe(scene);
    expect(loaded.name).toBe('Loaded copy');
    expect(nx.toneMapping.snapshot()).toEqual({ mode: 'neutral', exposure: 2 });
    expect(nx.pipeline.snapshot().quality).toBe('medium');
    expect(loaded.validate().valid).toBe(true);
    const second = await nx.scenes.deserialize(document, { rendering: false });
    expect(nx.scenes.active).toBe(second);
    expect(second.validate().valid).toBe(true);
    await nx.dispose();
  });

  it('rejects invalid documents without adding a scene', async () => {
    const nx = makeNexus();
    const before = nx.scenes.list().length;
    await expect(
      nx.scenes.deserialize({ schemaVersion: 2 } as unknown as SceneDocument),
    ).rejects.toMatchObject({ code: 'INVALID_OPTION', path: 'schemaVersion' });
    await expect(nx.scenes.deserialize('{not json')).rejects.toMatchObject({
      code: 'INVALID_OPTION',
      path: 'document',
    });
    expect(nx.scenes.list().length).toBe(before);
    await nx.dispose();
  });

  it('requires external material handles for custom materials', async () => {
    const nx = makeNexus();
    const scene = nx.scenes.create({ name: 'Custom' });
    scene.cameras.add();
    const custom = nx.materials.createCustom(new MeshStandardMaterial({ color: '#123456' }), {
      name: 'CustomMat',
    });
    scene.objects.add({ geometry: { type: 'box' }, material: custom });
    const document = scene.serialize();
    const materialDoc = document.resources.materials[0] as SceneMaterialDocument;
    expect(materialDoc).toMatchObject({
      id: 'material-1',
      name: 'CustomMat',
      kind: 'custom',
      type: 'MeshStandardMaterial',
      preset: null,
      options: null,
      textures: {},
    });

    const warningReport = validateSceneDocument(document);
    expect(warningReport.valid).toBe(true);
    expect(warningReport.warnings[0]).toMatchObject({
      code: 'custom-material-external',
      path: 'resources.materials[0]',
    });

    const withHandle = validateSceneDocument(document, { materials: { 'material-1': custom } });
    expect(withHandle).toEqual({ valid: true, errors: [], warnings: [], issues: [] });

    const missing = validateSceneDocument(document, { materials: {} });
    expect(missing.valid).toBe(false);
    expect(missing.errors[0]).toMatchObject({
      code: 'missing-external-material',
      path: 'resources.materials[0]',
    });

    const disposed = nx.materials.createCustom(new MeshStandardMaterial(), { name: 'Gone' });
    nx.materials.disposeCustom(disposed);
    const disposedReport = validateSceneDocument(document, {
      materials: { 'material-1': disposed },
    });
    expect(disposedReport.valid).toBe(false);
    expect(disposedReport.errors[0]).toMatchObject({
      code: 'disposed-resource',
      path: 'resources.materials[0]',
    });

    await expect(
      nx.scenes.deserialize(document, { materials: { 'material-1': disposed } }),
    ).rejects.toMatchObject({ code: 'DISPOSED', path: 'resources.materials[0]' });
    await expect(nx.scenes.deserialize(document)).rejects.toMatchObject({
      code: 'INVALID_OPTION',
      path: 'resources.materials[0]',
    });

    const loaded = await nx.scenes.deserialize(document, { materials: { 'material-1': custom } });
    expect(loaded.objects.list()[0]?.material).toBe(custom);
    expect(loaded.serialize()).toEqual(document);
    const inspected = loaded.inspect();
    expect(inspected.objects[0]).toMatchObject({
      materialCustom: true,
      materialResolved: false,
      materialName: 'CustomMat',
      textureIds: [],
    });
    await nx.dispose();
  });
});

describe('scene document validation', () => {
  function makeDocument(nx: ReturnType<typeof makeNexus>): SceneDocument {
    const { scene } = buildSampleScene(nx);
    return scene.serialize();
  }

  it('reports structure, duplicate id, and reference issues', async () => {
    const nx = makeNexus();
    const base = makeDocument(nx);

    expect(validateSceneDocument(null)).toMatchObject({ valid: false });
    expect(validateSceneDocument(42).errors[0]?.code).toBe('invalid-document');
    expect(validateSceneDocument('{broken').errors[0]).toMatchObject({
      code: 'invalid-document',
      path: 'document',
    });
    expect(validateSceneDocument({ ...base, schemaVersion: 4 }).errors[0]).toMatchObject({
      code: 'invalid-document',
      path: 'schemaVersion',
    });

    const duplicate = clone(base);
    (duplicate.objects[1] as { id: string }).id = 'object-1';
    expect(validateSceneDocument(duplicate).errors[0]).toMatchObject({
      code: 'duplicate-id',
      path: 'objects[1].id',
    });

    const missingMaterial = clone(base);
    (missingMaterial.objects[0] as { materialId: string }).materialId = 'material-99';
    expect(validateSceneDocument(missingMaterial).errors).toContainEqual(
      expect.objectContaining({
        code: 'missing-reference',
        path: 'objects[0].materialId',
      }),
    );

    const missingTexture = clone(base);
    (missingTexture.resources.materials[0] as SceneMaterialDocument).textures = {
      map: 'texture-99',
    };
    expect(validateSceneDocument(missingTexture).errors).toContainEqual(
      expect.objectContaining({
        code: 'missing-reference',
        path: 'resources.materials[0].textures.map',
      }),
    );

    const missingObject = clone(base);
    (
      missingObject.lods[0] as unknown as { levels: { distance: number; objectId: string }[] }
    ).levels[0]!.objectId = 'object-99';
    expect(validateSceneDocument(missingObject).errors).toContainEqual(
      expect.objectContaining({
        code: 'missing-reference',
        path: 'lods[0].levels[0].objectId',
      }),
    );

    const badDistances = clone(base);
    (
      badDistances.lods[0] as unknown as { levels: { distance: number; objectId: string }[] }
    ).levels[1]!.distance = 2;
    expect(validateSceneDocument(badDistances).errors).toContainEqual(
      expect.objectContaining({
        code: 'invalid-field',
        path: 'lods[0].levels[1].distance',
      }),
    );

    const sharedObject = clone(base);
    (
      sharedObject.lods[0] as unknown as { levels: { distance: number; objectId: string }[] }
    ).levels[1]!.objectId = 'object-1';
    expect(validateSceneDocument(sharedObject).valid).toBe(false);

    const badCamera = clone(base);
    (badCamera as { activeCameraId: string | null }).activeCameraId = 'camera-99';
    expect(validateSceneDocument(badCamera).errors).toContainEqual(
      expect.objectContaining({ code: 'missing-reference', path: 'activeCameraId' }),
    );

    const nullActive = clone(base);
    (nullActive as { activeCameraId: string | null }).activeCameraId = null;
    expect(validateSceneDocument(nullActive).errors[0]).toMatchObject({
      code: 'invalid-field',
      path: 'activeCameraId',
    });

    const badEnvironment = clone(base);
    (badEnvironment as { environment: Record<string, unknown> | null }).environment = {
      preset: 'studio',
      textureId: 'texture-1',
      intensity: 1,
      rotation: 0,
    };
    expect(validateSceneDocument(badEnvironment).errors[0]).toMatchObject({
      code: 'invalid-field',
      path: 'environment',
    });

    const emptyEnvironment = clone(base);
    (emptyEnvironment as { environment: Record<string, unknown> | null }).environment = {
      preset: null,
      textureId: null,
      intensity: 1,
      rotation: 0,
    };
    expect(validateSceneDocument(emptyEnvironment).valid).toBe(false);

    const badEnvironmentRef = clone(base);
    (badEnvironmentRef as { environment: Record<string, unknown> | null }).environment = {
      preset: null,
      textureId: 'texture-99',
      intensity: 1,
      rotation: 0,
    };
    expect(validateSceneDocument(badEnvironmentRef).errors).toContainEqual(
      expect.objectContaining({ code: 'missing-reference', path: 'environment.textureId' }),
    );

    const missingInstanceAsset = clone(base);
    const mutableInstances = (
      missingInstanceAsset as unknown as { instances: SceneInstanceDocument[] }
    ).instances;
    mutableInstances.push({
      id: 'instance-1',
      name: 'Ghost',
      assetId: 'asset-1',
      position: [0, 0, 0],
      rotation: [0, 0, 0],
      scale: [1, 1, 1],
      visible: true,
      castShadow: true,
      receiveShadow: true,
      animation: null,
    });
    expect(validateSceneDocument(missingInstanceAsset).errors).toContainEqual(
      expect.objectContaining({ code: 'missing-reference', path: 'instances[0].assetId' }),
    );

    await nx.dispose();
  });

  it('validates rendering, object fields, textures, and materials in detail', async () => {
    const nx = makeNexus();
    const base = makeDocument(nx);

    const badPipeline = clone(base);
    (badPipeline.rendering.pipeline as { bloom: { strength: number } }).bloom.strength = 99;
    const pipelineReport = validateSceneDocument(badPipeline);
    expect(pipelineReport.valid).toBe(false);
    expect(pipelineReport.errors[0]).toMatchObject({
      code: 'invalid-field',
      path: 'rendering.pipeline.bloom.strength',
    });

    const badTone = clone(base);
    (badTone.rendering.toneMapping as { mode: string }).mode = 'bogus';
    expect(validateSceneDocument(badTone).errors[0]).toMatchObject({
      code: 'invalid-field',
      path: 'rendering.toneMapping.mode',
    });

    const missingPosition = clone(base);
    delete (missingPosition.objects[0] as unknown as Record<string, unknown>).position;
    expect(validateSceneDocument(missingPosition).errors[0]).toMatchObject({
      code: 'invalid-field',
      path: 'objects[0].position',
    });

    const badGeometry = clone(base);
    (badGeometry.objects[0] as unknown as Record<string, unknown>).geometry = { type: 'cone' };
    const geometryReport = validateSceneDocument(badGeometry);
    expect(geometryReport.valid).toBe(false);
    expect(geometryReport.errors[0]?.path).toContain('objects[0].geometry');

    const badScale = clone(base);
    (badScale.objects[0] as unknown as { scale: number[] }).scale = [1, 0, 1];
    expect(validateSceneDocument(badScale).errors[0]).toMatchObject({
      code: 'invalid-field',
      path: 'objects[0].scale',
    });

    const badParticle = clone(base);
    (badParticle.particles[0] as { count: number }).count = 0;
    expect(validateSceneDocument(badParticle).errors[0]).toMatchObject({
      code: 'invalid-field',
      path: 'particles[0].count',
    });

    const badLight = clone(base);
    (badLight.lights[0] as { intensity: number }).intensity = -5;
    expect(validateSceneDocument(badLight).errors[0]).toMatchObject({
      code: 'invalid-field',
      path: 'lights[0].intensity',
    });

    const pointWithAngle = clone(base);
    (pointWithAngle.lights[0] as unknown as Record<string, unknown>).angle = 120;
    expect(validateSceneDocument(pointWithAngle).errors[0]).toMatchObject({
      code: 'invalid-field',
      path: 'lights[0].angle',
    });

    const hemisphereWithColor = clone(base);
    (hemisphereWithColor.lights[1] as unknown as Record<string, unknown>).color = '#ff0000';
    expect(validateSceneDocument(hemisphereWithColor).errors[0]).toMatchObject({
      code: 'invalid-field',
      path: 'lights[1].color',
    });
    expect(validateSceneDocument(base).valid).toBe(true);
    expect(base.lights[1]).not.toHaveProperty('color');

    const loadedTextureDoc: SceneTextureDocument = {
      id: 'texture-1',
      name: 'Logo',
      source: 'loaded',
      width: 128,
      height: 128,
      procedural: null,
      url: 'https://example.test/logo.png',
      repeat: [1, 1],
      offset: [0, 0],
      wrap: 'repeat',
    };
    const textureDoc = clone(base);
    (textureDoc.resources.textures[0] as unknown as Record<string, unknown>) = {
      ...loadedTextureDoc,
      url: '',
    };
    expect(validateSceneDocument(textureDoc).errors[0]).toMatchObject({
      code: 'invalid-field',
      path: 'resources.textures[0].url',
    });

    const largeLoaded = clone(base);
    (largeLoaded.resources.textures[0] as unknown as Record<string, unknown>) = {
      ...loadedTextureDoc,
      width: 2048,
      height: 2048,
    };
    expect(validateSceneDocument(largeLoaded)).toEqual({
      valid: true,
      errors: [],
      warnings: [],
      issues: [],
    });

    const largeProcedural = clone(base);
    (largeProcedural.resources.textures[0] as unknown as { width: number }).width = 2048;
    expect(validateSceneDocument(largeProcedural).errors[0]).toMatchObject({
      code: 'invalid-field',
      path: 'resources.textures[0].width',
    });

    const proceduralWithUrl = clone(base);
    (proceduralWithUrl.resources.textures[0] as { url: string | null }).url = 'https://x.test/a.png';
    expect(validateSceneDocument(proceduralWithUrl).valid).toBe(false);

    const badSlot = clone(base);
    (badSlot.resources.materials[0] as SceneMaterialDocument).textures = { bogus: 'texture-1' };
    expect(validateSceneDocument(badSlot).errors[0]).toMatchObject({
      code: 'invalid-field',
      path: 'resources.materials[0].textures.bogus',
    });

    const standardWithTransmissionMap = clone(base);
    (standardWithTransmissionMap.resources.materials[0] as SceneMaterialDocument).textures = {
      transmissionMap: 'texture-1',
    };
    expect(validateSceneDocument(standardWithTransmissionMap).errors[0]).toMatchObject({
      code: 'invalid-field',
      path: 'resources.materials[0].textures.transmissionMap',
    });

    await nx.dispose();
  });
});

describe('scene observe, runtime issues, and partial changes', () => {
  it('detects disposed resources and world attachments', async () => {
    const nx = makeNexus();
    const scene = nx.scenes.create({ name: 'Runtime' });
    scene.cameras.add();
    const texture = nx.textures.create({ type: 'noise', width: 8, height: 8 });
    const material = nx.materials.create({ map: texture });
    scene.objects.add({ geometry: { type: 'box' }, material });

    const worldAttachment: SceneAttachment = {
      name: 'world-prop',
      object: new Group(),
      attachmentKind: 'world',
      dispose: () => undefined,
    };
    (scene as Scene).attachWorldResource(worldAttachment);
    const withWorld = scene.validate();
    expect(withWorld.valid).toBe(true);
    expect(withWorld.warnings).toContainEqual(
      expect.objectContaining({ code: 'world-not-serialized', path: 'attachments' }),
    );
    const worldInspection = scene.inspect();
    expect(worldInspection.worldAttachmentCount).toBe(1);
    expect(worldInspection.issues).toContainEqual(
      expect.objectContaining({ code: 'world-not-serialized' }),
    );
    expect(scene.serialize().resources.materials).toHaveLength(1);
    (scene as Scene).detachWorldResource(worldAttachment);

    texture.dispose();
    const disposedReport = scene.validate();
    expect(disposedReport.valid).toBe(false);
    expect(disposedReport.errors).toContainEqual(
      expect.objectContaining({
        code: 'disposed-resource',
        path: 'resources.materials[0].textures.map',
      }),
    );
    expect(scene.inspect().issues).toContainEqual(
      expect.objectContaining({ code: 'disposed-resource' }),
    );
    expect(() => scene.serialize()).toThrowError(expect.objectContaining({ code: 'DISPOSED' }));

    const custom = nx.materials.createCustom(new MeshStandardMaterial(), { name: 'Doomed' });
    const scene2 = nx.scenes.create({ name: 'Custom runtime' });
    scene2.cameras.add();
    scene2.objects.add({ geometry: { type: 'sphere' }, material: custom });
    nx.materials.disposeCustom(custom);
    expect(scene2.validate().errors).toContainEqual(
      expect.objectContaining({ code: 'disposed-resource', path: 'objects[0]' }),
    );
    await nx.dispose();
  });

  it('applies partial changes atomically and reports results', async () => {
    const nx = makeNexus();
    const scene = nx.scenes.create({
      name: 'Apply',
      background: '#000000',
      environment: { preset: 'studio', intensity: 1 },
    });
    const cam1 = scene.cameras.add({ name: 'Cam 1' });
    const cam2 = scene.cameras.add({ name: 'Cam 2', position: [0, 0, 8] });
    const light = scene.lights.add({ type: 'point', name: 'Lamp', intensity: 1, position: [0, 3, 0] });
    const sphere = scene.objects.add({
      name: 'Sphere',
      geometry: { type: 'sphere' },
      material: { color: '#00ff00' },
      position: [0, 0, 0],
    });
    const box = scene.objects.add({ name: 'Box', geometry: { type: 'box' } });
    const lod = scene.lods.add({
      name: 'Box LOD',
      levels: [
        { distance: 5, object: sphere },
        { distance: 15, object: box },
      ],
    });
    void lod;

    const before = scene.serialize();
    expect(() =>
      scene.apply({
        background: '#ffffff',
        objects: {
          add: [{ geometry: { type: 'box' } }],
          remove: [box.id],
        },
      }),
    ).toThrowError(
      expect.objectContaining({ code: 'INVALID_OPTION', path: 'changes.objects.remove[0]' }),
    );
    expect(scene.serialize()).toEqual(before);
    expect(() =>
      scene.apply({ lights: { update: [{ id: light.id, angle: 20 }] } }),
    ).toThrowError(
      expect.objectContaining({ code: 'INVALID_OPTION', path: 'changes.lights.update[0].angle' }),
    );
    expect(scene.serialize()).toEqual(before);
    expect(() =>
      scene.apply({ cameras: { update: [{ id: cam1.id, near: 2000 }] } }),
    ).toThrowError(
      expect.objectContaining({ code: 'INVALID_OPTION', path: 'changes.cameras.update[0].near' }),
    );
    expect(() => scene.apply({ objects: { remove: ['object-missing'] } })).toThrowError(
      expect.objectContaining({ code: 'INVALID_OPTION', path: 'changes.objects.remove[0]' }),
    );
    expect(scene.serialize()).toEqual(before);

    const report = scene.apply({
      background: '#112233',
      environment: { intensity: 2 },
      rendering: {
        toneMapping: { mode: 'neutral', exposure: 1.5 },
        pipeline: { quality: 'medium', antiAliasing: { enabled: true, mode: 'fxaa' } },
      },
      cameras: {
        update: [{ id: cam1.id, position: [9, 8, 7], lookAt: [1, 2, 3], fov: 70, near: 0.5, far: 200 }],
        setActive: cam2.id,
      },
      lights: {
        add: [{ type: 'spot', name: 'Spot', intensity: 3, angle: 30 }],
        update: [{ id: light.id, intensity: 4, color: '#ff0000', distance: 12 }],
      },
      objects: {
        add: [
          {
            name: 'Added',
            geometry: { type: 'plane', width: 4, height: 2 },
            position: [0, -1, 0],
            material: { color: '#0000ff' },
          },
        ],
        update: [
          {
            id: sphere.id,
            name: 'Renamed',
            position: [1, 2, 3],
            rotation: [0, 45, 0],
            scale: 2,
            visible: false,
            castShadow: false,
          },
        ],
        replaceMaterial: [{ id: sphere.id, material: { color: '#ffffff', roughness: 0.1 } }],
        duplicate: [{ id: sphere.id, name: 'Copy', position: [5, 0, 0] }],
      },
    });

    expect(report.sceneId).toBe(scene.id);
    expect(report.backgroundChanged).toBe(true);
    expect(report.environmentChanged).toBe(true);
    expect(report.renderingChanged).toBe(true);
    expect(report.cameras).toEqual({ updated: [cam1.id], activeCameraId: cam2.id });
    expect(report.lights.added).toHaveLength(1);
    expect(report.lights.updated).toEqual([light.id]);
    expect(report.lights.removed).toEqual([]);
    expect(report.objects.added).toHaveLength(1);
    expect(report.objects.updated).toEqual([sphere.id]);
    expect(report.objects.replacedMaterial).toEqual([sphere.id]);
    expect(report.objects.removed).toEqual([]);
    expect(report.objects.duplicated).toHaveLength(1);
    expect(report.objects.duplicated[0]).toMatchObject({
      sourceId: sphere.id,
      name: 'Copy',
    });

    expect(scene.cameras.active).toBe(cam2);
    expect(cam1.fov).toBe(70);
    expect(scene.environment).toMatchObject({ preset: 'studio', intensity: 2 });
    expect(nx.toneMapping.snapshot()).toEqual({ mode: 'neutral', exposure: 1.5 });
    expect(nx.pipeline.snapshot().quality).toBe('medium');
    expect(nx.pipeline.snapshot().antiAliasing).toMatchObject({ enabled: true, mode: 'fxaa' });
    const doc = scene.serialize();
    expect(doc.background).toBe('#112233');
    expect(doc.lights.find((entry) => entry.name === 'Spot')).toMatchObject({
      type: 'spot',
      intensity: 3,
      angle: 30,
    });
    expect(doc.lights.find((entry) => entry.name === 'Lamp')).toMatchObject({
      intensity: 4,
      color: '#ff0000',
      distance: 12,
    });
    expect(doc.objects.find((entry) => entry.id === 'object-1')).toMatchObject({
      name: 'Renamed',
      position: [1, 2, 3],
      rotation: [0, 45, 0],
      scale: [2, 2, 2],
      visible: false,
      castShadow: false,
    });
    const copyId = report.objects.duplicated[0]?.objectId;
    expect(doc.objects.find((entry) => entry.id === 'object-4')).toMatchObject({
      name: 'Copy',
      position: [5, 0, 0],
    });
    expect(copyId).toBeDefined();
    expect(scene.objects.list().some((object) => object.id === copyId)).toBe(true);

    const cleared = scene.apply({ background: null, environment: null });
    expect(cleared.backgroundChanged).toBe(true);
    expect(cleared.environmentChanged).toBe(true);
    expect(scene.environment).toBeNull();
    expect(scene.serialize().background).toBeNull();

    // Replace material on the copy and remove objects/lights after disposing the LOD.
    const replaced = scene.apply({
      objects: { replaceMaterial: [{ id: copyId!, material: { preset: 'glass' } }] },
    });
    expect(replaced.objects.replacedMaterial).toEqual([copyId]);
    expect(scene.objects.list().find((object) => object.id === copyId)?.material?.preset).toBe('glass');

    const removed = scene.apply({
      lights: { remove: [light.id] },
    });
    expect(removed.lights.removed).toEqual([light.id]);
    expect(scene.lights.list()).toHaveLength(1);

    scene.lods.list()[0]?.dispose();
    expect(() => scene.apply({ objects: { remove: [box.id, box.id] } })).toThrowError(
      expect.objectContaining({ code: 'INVALID_OPTION', path: 'changes.objects.remove[1]' }),
    );
    const removedObject = scene.apply({ objects: { remove: [box.id] } });
    expect(removedObject.objects.removed).toEqual([box.id]);
    expect(scene.objects.list().some((object) => object.id === box.id)).toBe(false);
    expect(scene.validate().valid).toBe(true);

    await nx.dispose();
  });

  it('validates hemisphere light fields and duplicate preflight before applying changes', async () => {
    const nx = makeNexus();
    const scene = nx.scenes.create({ name: 'Atomic', background: '#000000' });
    scene.cameras.add();
    const hemisphere = scene.lights.add({
      type: 'hemisphere',
      name: 'Sky',
      skyColor: '#aaccff',
      groundColor: '#332211',
    });
    const custom = nx.materials.createCustom(new MeshStandardMaterial(), { name: 'Custom' });
    const object = scene.objects.add({ name: 'Cube', geometry: { type: 'box' }, material: custom });
    const before = scene.serialize();

    expect(() =>
      scene.apply({
        background: '#ffffff',
        lights: { update: [{ id: hemisphere.id, color: '#ff0000' }] },
      }),
    ).toThrowError(
      expect.objectContaining({ code: 'INVALID_OPTION', path: 'changes.lights.update[0].color' }),
    );
    expect(scene.serialize()).toEqual(before);

    nx.materials.disposeCustom(custom);
    expect(() =>
      scene.apply({
        background: '#ffffff',
        objects: { duplicate: [{ id: object.id }] },
      }),
    ).toThrowError(
      expect.objectContaining({ code: 'DISPOSED', path: 'changes.objects.duplicate[0].id' }),
    );
    expect(scene.inspect().background).toBe('#000000');
    expect(scene.objects.list()).toHaveLength(1);
    await nx.dispose();
  });

  it('rejects changes on disposed scenes and keeps inspection available', async () => {
    const nx = makeNexus();
    const scene = nx.scenes.create({ name: 'Gone' });
    scene.cameras.add();
    scene.dispose();
    expect(() => scene.serialize()).toThrowError(expect.objectContaining({ code: 'SCENE_DISPOSED' }));
    expect(() => scene.apply({ background: '#ffffff' })).toThrowError(
      expect.objectContaining({ code: 'SCENE_DISPOSED' }),
    );
    const inspection = scene.inspect();
    expect(inspection.disposed).toBe(true);
    expect(inspection.summary.objects).toBe(0);
    expect(scene.validate().valid).toBe(true);
    await nx.dispose();
  });
});

describe('scene deserialization with assets and loaded textures', () => {
  it('recreates assets, instances, and loaded textures through the runtime context', async () => {
    const ownerToken = {};
    const loadedUrls: string[] = [];
    const assetUrls: string[] = [];
    let disposedAssets = 0;
    let toneMapping: ToneMappingState = { mode: 'aces', exposure: 1 };
    let pipeline = resolvePipelineOptions();
    const context: SceneRuntimeContext = {
      textures: {
        create: () => {
          throw new Error('unexpected procedural texture');
        },
        load: async (url, options) => {
          loadedUrls.push(url);
          const resolved = validateTextureLoadOptions(options, 'texture');
          return TextureHandle.loaded(
            `texture-loaded-${loadedUrls.length}`,
            resolved.name ?? 'texture',
            new Texture(),
            resolved,
            4,
            4,
            ownerToken,
            url,
          );
        },
      },
      loadAsset: async (url) => {
        assetUrls.push(url);
        return {
          instantiate: (options: AssetInstantiateOptions) => makeFakeAssetInstance(options),
          dispose: () => {
            disposedAssets += 1;
          },
        };
      },
      getToneMapping: () => toneMapping,
      configureToneMapping: (options: ToneMappingOptions) => {
        toneMapping = resolveToneMappingOptions(options, 'toneMapping', toneMapping);
      },
      getPipeline: () => pipeline,
      configurePipeline: (options) => {
        pipeline = updatePipelineOptions(pipeline, options, 'pipeline');
      },
    };
    const makeFakeAssetInstance = (options: AssetInstantiateOptions): NexusAssetInstance => {
      const scene = options.scene as Scene;
      const group = new Group();
      group.name = options.name ?? 'asset';
      const position = options.position ?? [0, 0, 0];
      const rotation = options.rotation ?? [0, 0, 0];
      const scale =
        typeof options.scale === 'number'
          ? [options.scale, options.scale, options.scale]
          : (options.scale ?? [1, 1, 1]);
      group.position.set(position[0], position[1], position[2]);
      group.rotation.set(
        (rotation[0] * Math.PI) / 180,
        (rotation[1] * Math.PI) / 180,
        (rotation[2] * Math.PI) / 180,
      );
      group.scale.set(scale[0], scale[1], scale[2]);
      group.visible = options.visible ?? true;
      const animation = typeof options.autoplay === 'string' ? options.autoplay : null;
      const attachment = {
        attachmentKind: 'asset' as const,
        name: group.name,
        object: group,
        templateInfo: { id: 'template-1', name: 'Robot', url: 'https://example.test/robot.glb', format: 'glb' as const },
        documentCastShadow: options.castShadow ?? true,
        documentReceiveShadow: options.receiveShadow ?? true,
        activeAnimation: animation,
        disposed: false,
        dispose() {
          if (this.disposed) return;
          this.disposed = true;
          scene.detachAssetInstance(this);
        },
      };
      scene.attachAssetInstance(attachment);
      return attachment as unknown as NexusAssetInstance;
    };

    const textureDoc: SceneTextureDocument = {
      id: 'texture-1',
      name: 'Logo',
      source: 'loaded',
      width: 4,
      height: 4,
      procedural: null,
      url: 'https://example.test/logo.png',
      repeat: [2, 2],
      offset: [0.1, 0],
      wrap: 'clamp',
    };
    const document: SceneDocument = {
      schemaVersion: 1,
      name: 'Assets',
      background: '#000000',
      environment: null,
      rendering: { toneMapping: { mode: 'aces', exposure: 1 }, pipeline: resolvePipelineOptions() },
      resources: {
        textures: [textureDoc],
        materials: [
          {
            id: 'material-1',
            name: 'LogoMat',
            kind: 'builtin',
            type: 'standard',
            preset: null,
            options: { type: 'standard', color: '#ffffff', roughness: 0.5 },
            textures: { map: 'texture-1' },
          },
        ],
        assets: [{ id: 'asset-1', name: 'Robot', url: 'https://example.test/robot.glb', format: 'glb' }],
      },
      cameras: [
        { id: 'camera-1', name: 'Cam', fov: 55, near: 0.1, far: 100, position: [0, 0, 4], lookAt: [0, 0, 0] },
      ],
      activeCameraId: 'camera-1',
      lights: [],
      objects: [
        {
          id: 'object-1',
          name: 'Cube',
          geometry: { type: 'box', width: 1, height: 1, depth: 1 },
          materialId: 'material-1',
          position: [0, 0, 0],
          rotation: [0, 0, 0],
          scale: [1, 1, 1],
          castShadow: true,
          receiveShadow: true,
          visible: true,
        },
      ],
      particles: [],
      lods: [],
      instances: [
        {
          id: 'instance-1',
          name: 'Robot A',
          assetId: 'asset-1',
          position: [1, 2, 3],
          rotation: [0, 90, 0],
          scale: [2, 2, 2],
          visible: true,
          castShadow: false,
          receiveShadow: true,
          animation: 'Wave',
        },
      ],
    };

    expect(validateSceneDocument(document).valid).toBe(true);
    const manager = new SceneManager(() => 1, () => false, null, context);
    const loaded = await manager.deserialize(document, { rendering: false });
    expect(manager.active).toBe(loaded);
    expect(loadedUrls).toEqual(['https://example.test/logo.png']);
    expect(assetUrls).toEqual(['https://example.test/robot.glb']);
    expect(disposedAssets).toBe(1);
    const inspection = loaded.inspect();
    expect(inspection.instances).toEqual(document.instances);
    expect(inspection.resources.assets).toEqual(document.resources.assets);
    expect(inspection.resources.textures[0]).toMatchObject({
      name: 'Logo',
      source: 'loaded',
      url: 'https://example.test/logo.png',
      repeat: [2, 2],
      offset: [0.1, 0],
      wrap: 'clamp',
    });
    expect(inspection.resources.materials[0]).toMatchObject({
      name: 'LogoMat',
      kind: 'builtin',
      textures: { map: 'texture-1' },
    });
    expect(inspection.dependencies).toContainEqual({
      from: 'object-1',
      to: 'material-1',
      kind: 'material',
    });
    expect(inspection.dependencies).toContainEqual({
      from: 'material-1',
      to: 'texture-1',
      kind: 'texture',
    });
    expect(inspection.dependencies).toContainEqual({
      from: 'instance-1',
      to: 'asset-1',
      kind: 'asset',
    });
    expect(loaded.objects.list()[0]?.material).toBeNull();
    expect(loaded.validate().valid).toBe(true);
    manager.disposeAll();

    const failingContext: SceneRuntimeContext = {
      ...context,
      loadAsset: async (url) => {
        assetUrls.push(url);
        if (url.includes('second')) throw new Error('network down');
        return {
          instantiate: () => {
            throw new Error('unused');
          },
          dispose: () => {
            disposedAssets += 1;
          },
        };
      },
    };
    const failingDoc = clone(document);
    (failingDoc.resources.assets as { id: string; name: string; url: string; format: 'glb' }[]).push({
      id: 'asset-2',
      name: 'Second',
      url: 'https://example.test/second.glb',
      format: 'glb',
    });
    failingDoc.instances = [];
    const failingManager = new SceneManager(() => 1, () => false, null, failingContext);
    const disposedBefore = disposedAssets;
    await expect(failingManager.deserialize(failingDoc, { rendering: false })).rejects.toThrow(
      'network down',
    );
    expect(failingManager.list()).toHaveLength(0);
    expect(disposedAssets).toBe(disposedBefore + 1);
  });

  it('discards built-in materials created during a failed deserialization', async () => {
    const nx = makeNexus();
    const library = nx.materials as unknown as MaterialLibrary;
    const source = nx.scenes.create({ name: 'Cleanup' });
    source.cameras.add();
    source.objects.add({
      name: 'Cube',
      geometry: { type: 'box' },
      material: { name: 'Transient', color: '#112233' },
    });
    const document = clone(source.serialize());
    const materialDoc = document.resources.materials[0] as {
      name: string;
      options: { name?: string } | null;
    };
    materialDoc.name = 'Transient Restored';
    if (materialDoc.options !== null) materialDoc.options.name = 'Transient Restored';
    (document.resources.assets as unknown as Record<string, unknown>[]).push({
      id: 'asset-1',
      name: 'Broken',
      url: 'https://example.test/broken.glb',
      format: 'glb',
    });
    (document as unknown as { instances: Record<string, unknown>[] }).instances = [
      {
        id: 'instance-1',
        name: 'Broken A',
        assetId: 'asset-1',
        position: [0, 0, 0],
        rotation: [0, 0, 0],
        scale: [1, 1, 1],
        visible: true,
        castShadow: true,
        receiveShadow: true,
        animation: null,
      },
    ];
    const context: SceneRuntimeContext = {
      textures: null,
      loadAsset: async () => ({
        instantiate: () => {
          throw new Error('instantiate failed');
        },
        dispose: () => undefined,
      }),
      getToneMapping: () => ({ mode: 'aces', exposure: 1 }),
      configureToneMapping: () => undefined,
      getPipeline: () => resolvePipelineOptions(),
      configurePipeline: () => undefined,
    };
    const snapshotBefore = library.snapshot();
    const idsBefore = library.list().map((material) => material.id);
    const manager = new SceneManager(() => 1, () => false, library, context);
    await expect(manager.deserialize(document, { rendering: false })).rejects.toThrow(
      'instantiate failed',
    );
    expect(manager.list()).toHaveLength(0);
    expect(library.snapshot()).toEqual(snapshotBefore);
    expect(library.list().map((material) => material.id)).toEqual(idsBefore);
    expect(library.list().some((material) => material.name === 'Transient Restored')).toBe(false);
    await nx.dispose();
  });
});
