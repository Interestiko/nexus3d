import { MeshPhysicalMaterial, MeshStandardMaterial, Texture } from 'three';
import { describe, expect, it, vi } from 'vitest';
import { createNexusInstance } from '../../src/Nexus.js';
import { NexusError } from '../../src/core/errors.js';
import type { ResolvedNexusOptions } from '../../src/core/types.js';
import { LIGHTING_PRESETS, getLightingPreset } from '../../src/index.js';
import { isMaterialHandle } from '../../src/materials/MaterialHandle.js';
import type { MaterialHandle } from '../../src/materials/MaterialHandle.js';
import { resolvePerformanceOptions } from '../../src/performance/validation.js';
import { resolvePipelineOptions } from '../../src/pipeline/validation.js';
import { AssetRegistry } from '../../src/registry/AssetRegistry.js';
import type { AssetRegistryProviders } from '../../src/registry/AssetRegistry.js';
import { TextureHandle } from '../../src/textures/TextureHandle.js';
import { validateTextureLoadOptions } from '../../src/textures/validation.js';
import type { NexusAsset, NexusAssetInstance } from '../../src/assets/types.js';

function makeOptions(canvas: HTMLCanvasElement): ResolvedNexusOptions {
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

function nativeMaterial(handle: unknown): unknown {
  expect(isMaterialHandle(handle)).toBe(true);
  return (handle as MaterialHandle).nativeMaterial;
}

function makeFakeAsset(id: string, url: string): NexusAsset {
  return {
    id,
    name: id,
    url,
    format: 'glb',
    disposed: false,
    stats: {
      format: 'glb',
      bytes: 12,
      nodes: 1,
      meshes: 1,
      geometries: 1,
      materials: 0,
      textures: 0,
      compressedTextures: 0,
      animations: 0,
      animationNames: [],
      triangles: 2,
    },
    materials: [],
    animationNames: [],
    warnings: [],
    instantiate: () => {
      throw new Error('not used');
    },
    dispose: () => undefined,
  };
}

function emptyProviders(
  overrides: Partial<AssetRegistryProviders> = {},
): AssetRegistryProviders {
  return {
    textures: () => [],
    materials: () => [],
    assets: () => [],
    instances: () => [],
    scenes: () => [],
    materialPresets: () => [],
    pendingLoads: () => [],
    failedLoads: () => [],
    texturePendingLoads: () => [],
    textureFailedLoads: () => [],
    ...overrides,
  };
}

describe('material presets and validation', () => {
  it('exposes the full preset catalog with descriptions, models, and usable values', async () => {
    const nx = makeNexus();
    try {
      const infos = nx.materials.presets();
      expect(infos).toHaveLength(14);
      expect(infos.map((info) => info.preset)).toEqual(
        nx.capabilities.snapshot().materials.presets,
      );
      expect(infos.map((info) => info.preset)).toEqual([
        'standard',
        'matte',
        'metal',
        'plastic',
        'glass',
        'emissive',
        'subsurface',
        'rusty-metal',
        'wet-concrete',
        'weathered-wood',
        'polished-glass',
        'rough-stone',
        'painted-plastic',
        'brushed-steel',
      ]);
      for (const info of infos) {
        expect(info.name.length).toBeGreaterThan(0);
        expect(info.description.length).toBeGreaterThan(0);
        expect(info.tags.length).toBeGreaterThan(0);
        expect(['standard', 'physical', 'subsurface']).toContain(info.type);
        const handle = nx.materials.create({ preset: info.preset });
        expect(handle.preset).toBe(info.preset);
        expect(handle.type).toBe(info.type);
        expect(handle.disposed).toBe(false);
      }
      expect(nx.materials.presets()).not.toBe(infos);
      expect(nx.materials.presets()[0]).not.toBe(infos[0]);
      expect(nx.materials.presets()[0]?.tags).not.toBe(infos[0]?.tags);

      const rusty = nativeMaterial(nx.materials.create({ preset: 'rusty-metal' })) as MeshStandardMaterial;
      expect(rusty).toBeInstanceOf(MeshStandardMaterial);
      expect(rusty.color.getHexString()).toBe('8a4a2a');
      expect(rusty.metalness).toBe(0.45);
      expect(rusty.roughness).toBe(0.85);

      const wet = nativeMaterial(nx.materials.create({ preset: 'wet-concrete' })) as MeshPhysicalMaterial;
      expect(wet).toBeInstanceOf(MeshPhysicalMaterial);
      expect(wet.color.getHexString()).toBe('6e7275');
      expect(wet.roughness).toBe(0.42);
      expect(wet.clearcoat).toBe(0.35);
      expect(wet.clearcoatRoughness).toBe(0.25);

      const wood = nativeMaterial(nx.materials.create({ preset: 'weathered-wood' })) as MeshStandardMaterial;
      expect(wood.color.getHexString()).toBe('7d6a55');
      expect(wood.roughness).toBe(0.88);
      expect(wood.metalness).toBe(0);

      const polished = nativeMaterial(nx.materials.create({ preset: 'polished-glass' })) as MeshPhysicalMaterial;
      expect(polished).toBeInstanceOf(MeshPhysicalMaterial);
      expect(polished.roughness).toBe(0.02);
      expect(polished.transmission).toBe(1);
      expect(polished.thickness).toBe(1.2);
      expect(polished.ior).toBe(1.52);
      expect(polished.attenuationColor.getHexString()).toBe('e8f4ff');
      expect(polished.attenuationDistance).toBe(3);

      const stone = nativeMaterial(nx.materials.create({ preset: 'rough-stone' })) as MeshStandardMaterial;
      expect(stone.color.getHexString()).toBe('7b7d78');
      expect(stone.roughness).toBe(0.94);
      expect(stone.metalness).toBe(0);

      const painted = nativeMaterial(nx.materials.create({ preset: 'painted-plastic' })) as MeshPhysicalMaterial;
      expect(painted.color.getHexString()).toBe('c9d0da');
      expect(painted.roughness).toBe(0.38);
      expect(painted.clearcoat).toBe(0.55);
      expect(painted.clearcoatRoughness).toBe(0.18);

      const brushed = nativeMaterial(nx.materials.create({ preset: 'brushed-steel' })) as MeshPhysicalMaterial;
      expect(brushed.color.getHexString()).toBe('b8bdc4');
      expect(brushed.metalness).toBe(1);
      expect(brushed.roughness).toBe(0.32);
      expect(brushed.anisotropy).toBe(0.65);
    } finally {
      await nx.dispose();
    }
  });

  it('validates material options without throwing and classifies every issue code', async () => {
    const nx = makeNexus();
    const other = makeNexus();
    try {
      expect(nx.materials.validate({ preset: 'brushed-steel' })).toEqual({
        valid: true,
        issues: [],
      });

      const invalidValue = nx.materials.validate({ roughness: 2 });
      expect(invalidValue.valid).toBe(false);
      expect(invalidValue.issues).toHaveLength(1);
      expect(invalidValue.issues[0]).toMatchObject({
        severity: 'error',
        code: 'invalid-value',
        path: 'material.roughness',
      });
      expect(invalidValue.issues[0]?.hint).toBeTruthy();

      const unsupported = nx.materials.validate({ type: 'standard', clearcoat: 0.4 });
      expect(unsupported.valid).toBe(false);
      expect(unsupported.issues[0]).toMatchObject({
        severity: 'error',
        code: 'unsupported-feature',
        path: 'material.clearcoat',
      });
      expect(unsupported.issues[0]?.message).toContain('needs a physical material');

      const unsupportedSubsurface = nx.materials.validate({ type: 'physical', subsurface: {} });
      expect(unsupportedSubsurface.valid).toBe(false);
      expect(unsupportedSubsurface.issues[0]).toMatchObject({
        code: 'unsupported-feature',
        path: 'material.subsurface',
      });
      expect(unsupportedSubsurface.issues[0]?.message).toContain('needs a subsurface material');

      const badTexture = nx.materials.validate({ map: 'not-a-texture' as never });
      expect(badTexture.valid).toBe(false);
      expect(badTexture.issues[0]).toMatchObject({
        code: 'invalid-texture',
        path: 'material.map',
      });

      const texture = nx.textures.create({ type: 'checker', width: 4, height: 4, name: 'T' });
      texture.dispose();
      const disposed = nx.materials.validate({ map: texture });
      expect(disposed.valid).toBe(false);
      expect(disposed.issues[0]).toMatchObject({
        code: 'disposed-resource',
        path: 'material.map',
      });

      const foreignTexture = other.textures.create({ type: 'noise', width: 4, height: 4, name: 'F' });
      const foreign = nx.materials.validate({ map: foreignTexture });
      expect(foreign.valid).toBe(false);
      expect(foreign.issues[0]).toMatchObject({
        code: 'invalid-texture',
        path: 'material.map',
      });

      const malformed = nx.materials.validate(null as never);
      expect(malformed.valid).toBe(false);
      expect(malformed.issues[0]).toMatchObject({
        severity: 'error',
        code: 'invalid-value',
        path: 'material',
      });
    } finally {
      await other.dispose();
      await nx.dispose();
    }
  });
});

describe('lighting presets', () => {
  it('provides valid lighting definitions and rejects unknown names', async () => {
    expect(LIGHTING_PRESETS.map((preset) => preset.id)).toEqual([
      'studio',
      'daylight',
      'sunset',
      'night',
    ]);
    expect(Object.isFrozen(LIGHTING_PRESETS)).toBe(true);
    const studio = getLightingPreset('studio');
    expect(Object.isFrozen(studio)).toBe(true);
    expect(Object.isFrozen(studio.environment)).toBe(true);
    expect(Object.isFrozen(studio.lights)).toBe(true);
    expect(Object.isFrozen(studio.lights[0])).toBe(true);
    expect(Object.isFrozen((studio.lights[0] as { position?: unknown }).position)).toBe(true);
    expect(() => {
      (studio.environment as { preset?: string }).preset = 'night';
    }).toThrow(TypeError);
    expect(() => {
      (studio.lights[0] as { intensity?: number }).intensity = 99;
    }).toThrow(TypeError);
    expect(() => {
      (studio.tags as unknown as string[]).push('changed');
    }).toThrow(TypeError);
    expect(getLightingPreset('studio').environment.preset).toBe('studio');
    expect(getLightingPreset('studio').lights[0]?.intensity).toBe(2);
    for (const preset of LIGHTING_PRESETS) {
      expect(getLightingPreset(preset.id)).toBe(preset);
      expect(preset.name.length).toBeGreaterThan(0);
      expect(preset.description.length).toBeGreaterThan(0);
      expect(preset.tags.length).toBeGreaterThan(0);
      expect(['studio', 'neutral', 'sunset', 'night']).toContain(preset.environment.preset);
      expect(preset.lights.length).toBeGreaterThan(0);
      for (const light of preset.lights) {
        expect(['ambient', 'hemisphere', 'directional', 'point', 'spot']).toContain(light.type);
      }
    }
    try {
      getLightingPreset('unknown' as never);
      throw new Error('Expected getLightingPreset to throw.');
    } catch (error) {
      expect(error).toBeInstanceOf(NexusError);
      expect((error as NexusError).code).toBe('INVALID_OPTION');
      expect((error as NexusError).path).toBe('lighting.preset');
    }

    const nx = makeNexus();
    try {
      for (const preset of LIGHTING_PRESETS) {
        const scene = nx.scenes.create({ name: `Scene ${preset.name}` });
        scene.setEnvironment(preset.environment);
        for (const light of preset.lights) {
          scene.lights.add(light);
        }
        expect(scene.environment).toMatchObject({
          preset: preset.environment.preset,
          intensity: preset.environment.intensity ?? 1,
        });
        expect(scene.lights.list()).toHaveLength(preset.lights.length);
      }
    } finally {
      await nx.dispose();
    }
  });
});

describe('central asset registry', () => {
  it('registers catalog entries, live resources, and dependency edges deterministically', async () => {
    const nx = makeNexus();
    try {
      const texture = nx.textures.create({ type: 'checker', width: 8, height: 8, name: 'Checkers' });
      const material = nx.materials.create({ preset: 'metal', map: texture, name: 'Metal Map' });
      const scene = nx.scenes.create({
        name: 'Main',
        environment: { preset: 'sunset', intensity: 1.2, rotation: 30 },
      });
      const object = scene.objects.add({
        name: 'Cube',
        geometry: { type: 'box', width: 2, height: 3, depth: 4 },
        material,
      });

      const snapshot = nx.registry.snapshot();
      expect(snapshot.counts.total).toBe(snapshot.entries.length);
      expect(snapshot.counts).toEqual({
        total: 30,
        byKind: {
          texture: 1,
          material: 15,
          shader: 1,
          geometry: 4,
          model: 0,
          environment: 5,
          lighting: 4,
        },
        byStatus: { ready: 30, loading: 0, missing: 0, disposed: 0 },
      });
      expect(() => JSON.stringify(snapshot)).not.toThrow();

      const textureEntry = nx.registry.get(texture.id);
      expect(textureEntry).toMatchObject({
        id: texture.id,
        kind: 'texture',
        name: 'Checkers',
        type: 'procedural',
        status: 'ready',
        source: 'runtime',
        disposed: false,
      });
      expect(textureEntry?.metadata).toMatchObject({
        textureSource: 'procedural',
        width: 8,
        height: 8,
        url: null,
        pattern: 'checker',
      });

      const materialEntry = nx.registry.get(material.id);
      expect(materialEntry).toMatchObject({
        id: material.id,
        kind: 'material',
        name: 'Metal Map',
        type: 'standard',
        status: 'ready',
        source: 'runtime',
        disposed: false,
      });
      expect(materialEntry?.metadata).toMatchObject({
        custom: false,
        preset: 'metal',
        textureSlots: ['map'],
      });
      expect(typeof materialEntry?.metadata.roughness).toBe('number');
      expect(typeof materialEntry?.metadata.opacity).toBe('number');

      const shaderEntry = nx.registry.get(`shader:${material.id}`);
      expect(shaderEntry).toMatchObject({
        id: `shader:${material.id}`,
        kind: 'shader',
        type: 'standard',
        status: 'ready',
        source: 'runtime',
      });
      expect(shaderEntry?.metadata).toEqual({
        materialId: material.id,
        mode: 'built-in',
      });

      const geometryEntry = nx.registry.get(`geometry:${object.id}`);
      expect(geometryEntry).toMatchObject({
        kind: 'geometry',
        name: 'Cube',
        type: 'box',
        status: 'ready',
        source: 'runtime',
      });
      expect(geometryEntry?.metadata).toMatchObject({
        sceneId: scene.id,
        objectId: object.id,
        geometryType: 'box',
        width: 2,
        height: 3,
        depth: 4,
      });

      const environmentEntry = nx.registry.get(`environment:${scene.id}`);
      expect(environmentEntry).toMatchObject({
        kind: 'environment',
        type: 'preset',
        status: 'ready',
        source: 'runtime',
      });
      expect(environmentEntry?.metadata).toMatchObject({
        sceneId: scene.id,
        preset: 'sunset',
        textureId: null,
        intensity: 1.2,
        rotation: 30,
      });

      const lightingEntry = nx.registry.get('lighting-preset:studio');
      expect(lightingEntry).toMatchObject({
        kind: 'lighting',
        name: 'Studio',
        type: 'preset',
        status: 'ready',
        source: 'catalog',
      });
      expect(lightingEntry?.metadata).toMatchObject({
        preset: 'studio',
        environmentPreset: 'studio',
        environmentIntensity: 0.8,
        lightCount: 3,
        lightTypes: ['directional', 'directional', 'directional'],
        catalog: true,
      });
      expect(nx.registry.get('material-preset:rusty-metal')).toMatchObject({
        kind: 'material',
        name: 'Rusty Metal',
        type: 'standard',
        source: 'catalog',
      });
      expect(nx.registry.get('environment-preset:night')).toMatchObject({
        kind: 'environment',
        source: 'catalog',
      });
      expect(nx.registry.get('geometry:builtin:sphere')).toMatchObject({
        kind: 'geometry',
        type: 'sphere',
        source: 'catalog',
      });
      expect(nx.registry.get('missing-id')).toBeNull();

      expect(nx.registry.dependencies()).toEqual(snapshot.dependencies);
      expect(nx.registry.dependencies(material.id)).toEqual(
        expect.arrayContaining([
          { from: material.id, to: texture.id, kind: 'texture', slot: 'map' },
          { from: material.id, to: `shader:${material.id}`, kind: 'shader', slot: 'shader' },
          { from: material.id, to: 'material-preset:metal', kind: 'material', slot: 'preset' },
        ]),
      );
      expect(nx.registry.dependencies(material.id)).toHaveLength(3);
      expect(nx.registry.dependents(texture.id)).toContainEqual({
        from: material.id,
        to: texture.id,
        kind: 'texture',
        slot: 'map',
      });
      expect(nx.registry.dependents(material.id)).toContainEqual({
        from: `geometry:${object.id}`,
        to: material.id,
        kind: 'material',
        slot: 'material',
      });
      expect(nx.registry.dependents('material-preset:metal')).toContainEqual({
        from: material.id,
        to: 'material-preset:metal',
        kind: 'material',
        slot: 'preset',
      });
      expect(nx.registry.dependencies('lighting-preset:studio')).toEqual([
        {
          from: 'lighting-preset:studio',
          to: 'environment-preset:studio',
          kind: 'environment',
          slot: 'environment',
        },
      ]);
      expect(nx.registry.dependencies('environment:missing')).toEqual([]);

      const second = nx.registry.snapshot();
      expect(second).toEqual(snapshot);
      expect(second.entries).not.toBe(snapshot.entries);
      expect(nx.registry.validate()).toEqual({
        valid: true,
        errors: [],
        warnings: [],
        issues: [],
      });
    } finally {
      await nx.dispose();
    }
  });

  it('reports disposed textures, custom materials, and environment textures', async () => {
    const nx = makeNexus();
    try {
      const texture = nx.textures.create({ type: 'noise', width: 4, height: 4, name: 'Wear' });
      const material = nx.materials.create({ preset: 'wet-concrete', map: texture, name: 'Wet' });
      const custom = nx.materials.createCustom(new MeshStandardMaterial(), { name: 'Custom' });
      const scene = nx.scenes.create({ name: 'Disposed references' });
      const object = scene.objects.add({
        geometry: { type: 'sphere', radius: 1 },
        material: custom,
      });
      const envTexture = nx.textures.create({ type: 'gradient', width: 4, height: 4, name: 'Sky' });
      const envScene = nx.scenes.create({
        name: 'Env',
        environment: { texture: envTexture },
      });

      expect(nx.registry.get(custom.id)).toMatchObject({
        kind: 'material',
        type: 'MeshStandardMaterial',
        status: 'ready',
        metadata: { custom: true, nodeMaterial: false },
      });
      expect(nx.registry.get(`shader:${custom.id}`)).toMatchObject({
        kind: 'shader',
        type: 'MeshStandardMaterial',
        status: 'ready',
        metadata: { materialId: custom.id, mode: 'custom' },
      });
      expect(nx.registry.dependencies(custom.id)).toEqual([
        { from: custom.id, to: `shader:${custom.id}`, kind: 'shader', slot: 'shader' },
      ]);
      expect(nx.registry.get(`environment:${envScene.id}`)).toMatchObject({
        kind: 'environment',
        type: 'texture',
        metadata: { textureId: envTexture.id, preset: null },
      });
      expect(nx.registry.dependencies(`environment:${envScene.id}`)).toEqual([
        { from: `environment:${envScene.id}`, to: envTexture.id, kind: 'texture', slot: 'texture' },
      ]);
      expect(nx.registry.validate().valid).toBe(true);

      nx.materials.disposeCustom(custom);
      const afterCustom = nx.registry.validate();
      expect(afterCustom.valid).toBe(false);
      expect(afterCustom.errors).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            code: 'disposed-resource',
            path: `entries[${custom.id}].shader`,
            assetId: custom.id,
          }),
          expect.objectContaining({
            code: 'disposed-resource',
            path: `entries[geometry:${object.id}].material`,
            assetId: `geometry:${object.id}`,
          }),
        ]),
      );
      expect(nx.registry.get(custom.id)?.status).toBe('disposed');
      expect(nx.registry.get(`shader:${custom.id}`)?.status).toBe('disposed');

      texture.dispose();
      envTexture.dispose();
      const report = nx.registry.validate();
      expect(report.valid).toBe(false);
      const paths = report.errors.map((issue) => issue.path);
      expect(paths).toContain(`entries[${material.id}].map`);
      expect(paths).toContain(`entries[environment:${envScene.id}].texture`);
      expect(
        report.errors
          .filter(
            (issue) =>
              issue.path === `entries[${material.id}].map` ||
              issue.path === `entries[environment:${envScene.id}].texture`,
          )
          .every((issue) => issue.code === 'disposed-resource'),
      ).toBe(true);
      expect(nx.registry.get(texture.id)?.status).toBe('disposed');
      expect(nx.registry.get(envTexture.id)?.status).toBe('disposed');
    } finally {
      await nx.dispose();
    }
  });

  it('tracks failed and pending asset loads until they settle', async () => {
    const nx = makeNexus();
    const missingUrl = 'https://example.test/missing.glb';
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('missing', { status: 404, statusText: 'Not Found' })),
    );
    try {
      const rejection = nx.assets.load(missingUrl).catch((error: unknown) => error);
      const error = await rejection;
      expect(error).toBeInstanceOf(NexusError);
      expect((error as NexusError).code).toBe('ASSET_LOAD_FAILED');

      const failedId = `model:failed:${missingUrl}`;
      expect(nx.registry.get(failedId)).toMatchObject({
        id: failedId,
        kind: 'model',
        name: 'missing',
        type: 'failed',
        status: 'missing',
        source: 'runtime',
        disposed: false,
      });
      expect(nx.registry.get(failedId)?.metadata).toMatchObject({
        url: missingUrl,
        cacheKey: missingUrl,
        errorCode: 'ASSET_LOAD_FAILED',
      });
      expect(String(nx.registry.get(failedId)?.metadata.message)).toContain('404');

      const report = nx.registry.validate();
      expect(report.valid).toBe(false);
      expect(report.errors).toEqual([
        expect.objectContaining({
          severity: 'error',
          code: 'missing-asset',
          path: `entries[${failedId}]`,
          assetId: failedId,
        }),
      ]);
      expect(report.warnings).toEqual([]);
      expect(nx.registry.snapshot().counts.byStatus.missing).toBe(1);
    } finally {
      vi.unstubAllGlobals();
      await nx.dispose();
    }
  });

  it('clears a failed model entry when the same URL later loads with another cache key', async () => {
    const nx = makeNexus();
    const url = 'https://example.test/model.glb';
    let calls = 0;
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        calls += 1;
        if (calls === 1) {
          return new Response('missing', { status: 404, statusText: 'Not Found' });
        }
        return new Response(new Uint8Array([1, 2, 3]), { status: 200 });
      }),
    );
    const fakeTemplate = {
      id: 'asset-alias',
      name: 'Alias model',
      url,
      format: 'glb',
      stats: {
        format: 'glb',
        bytes: 3,
        nodes: 1,
        meshes: 1,
        geometries: 1,
        materials: 0,
        textures: 0,
        compressedTextures: 0,
        animations: 0,
        animationNames: [],
        triangles: 3,
      },
      materials: [],
      animationNames: [],
      disposed: false,
      releaseLease: () => [],
    };
    const manager = nx.assets as unknown as {
      acquireTemplate: (...args: unknown[]) => Promise<typeof fakeTemplate>;
    };
    manager.acquireTemplate = async () => fakeTemplate;
    try {
      await expect(nx.assets.load(url)).rejects.toMatchObject({ code: 'ASSET_LOAD_FAILED' });
      expect(nx.registry.get(`model:failed:${url}`)).not.toBeNull();
      const asset = await nx.assets.load(url, { cacheKey: 'alias-key' });
      expect(nx.registry.get(`model:failed:${url}`)).toBeNull();
      expect(nx.registry.get(asset.id)).toMatchObject({
        kind: 'model',
        name: 'Alias model',
        type: 'glb',
        status: 'ready',
        metadata: {
          url,
          format: 'glb',
          handles: 1,
          instances: 0,
          sceneIds: [],
          bytes: 3,
          nodes: 1,
          meshes: 1,
          geometries: 1,
          triangles: 3,
        },
      });
      expect(nx.registry.validate().valid).toBe(true);
      asset.dispose();
    } finally {
      vi.unstubAllGlobals();
      await nx.dispose();
    }
  });

  it('tracks failed texture loads as missing resources', async () => {
    const nx = makeNexus();
    try {
      const url = 'https://example.test/missing.png';
      const error = await nx.textures.load(url).catch((failure: unknown) => failure);
      expect(error).toBeInstanceOf(NexusError);
      expect((error as NexusError).code).toBe('TEXTURE_LOAD_FAILED');
      const failedId = `texture:failed:${url}`;
      expect(nx.registry.get(failedId)).toMatchObject({
        id: failedId,
        kind: 'texture',
        name: 'missing',
        type: 'failed',
        status: 'missing',
        source: 'runtime',
        disposed: false,
      });
      expect(nx.registry.get(failedId)?.metadata).toMatchObject({
        url,
        cacheKey: url,
        errorCode: 'TEXTURE_LOAD_FAILED',
      });
      const report = nx.registry.validate();
      expect(report.valid).toBe(false);
      expect(report.errors).toEqual([
        expect.objectContaining({
          severity: 'error',
          code: 'missing-asset',
          path: `entries[${failedId}]`,
          assetId: failedId,
        }),
      ]);
      expect(report.errors[0]?.message).toContain('Texture "missing"');
      expect(report.warnings).toEqual([]);
      expect(nx.registry.snapshot().counts.byStatus.missing).toBe(1);
    } finally {
      await nx.dispose();
    }
  });

  it('registers pending and failed texture load entries from texture providers', () => {
    const registry = new AssetRegistry(
      emptyProviders({
        texturePendingLoads: () => [
          { cacheKey: 'texture-7', url: 'https://example.test/pending.png', phase: 'load' },
        ],
        textureFailedLoads: () => [
          {
            cacheKey: 'https://example.test/broken.png',
            url: 'https://example.test/broken.png',
            code: 'TEXTURE_LOAD_FAILED',
            message: 'Texture could not be loaded.',
          },
        ],
      }),
    );
    expect(registry.get('texture:pending:texture-7')).toMatchObject({
      kind: 'texture',
      name: 'pending',
      type: 'pending',
      status: 'loading',
      source: 'runtime',
      disposed: false,
      metadata: {
        url: 'https://example.test/pending.png',
        cacheKey: 'texture-7',
        phase: 'load',
      },
    });
    const failedId = 'texture:failed:https://example.test/broken.png';
    expect(registry.get(failedId)).toMatchObject({
      kind: 'texture',
      name: 'broken',
      type: 'failed',
      status: 'missing',
      source: 'runtime',
      disposed: false,
      metadata: {
        url: 'https://example.test/broken.png',
        cacheKey: 'https://example.test/broken.png',
        errorCode: 'TEXTURE_LOAD_FAILED',
        message: 'Texture could not be loaded.',
      },
    });
    const report = registry.validate();
    expect(report.valid).toBe(false);
    expect(report.errors).toEqual([
      expect.objectContaining({
        severity: 'error',
        code: 'missing-asset',
        path: `entries[${failedId}]`,
        assetId: failedId,
      }),
    ]);
    expect(report.errors[0]?.message).toContain('Texture "broken"');
    expect(report.warnings).toEqual([]);
  });

  it('registers a loading model entry while a download is pending', async () => {
    const nx = makeNexus();
    const pendingUrl = 'https://example.test/pending.glb';
    let resolveResponse!: (response: Response) => void;
    const pendingResponse = new Promise<Response>((resolve) => {
      resolveResponse = resolve;
    });
    vi.stubGlobal('fetch', vi.fn(() => pendingResponse));
    const pendingId = `model:pending:${pendingUrl}`;
    const load = nx.assets.load(pendingUrl);
    const rejection = load.catch((error: unknown) => error);
    try {
      await vi.waitFor(() => {
        expect(nx.registry.get(pendingId)).not.toBeNull();
      });
      expect(nx.registry.get(pendingId)).toMatchObject({
        id: pendingId,
        kind: 'model',
        name: 'pending',
        type: 'pending',
        status: 'loading',
        source: 'runtime',
        disposed: false,
      });
      expect(nx.registry.get(pendingId)?.metadata).toMatchObject({
        url: pendingUrl,
        cacheKey: pendingUrl,
        phase: 'download',
      });
      expect(nx.registry.validate()).toEqual({
        valid: true,
        errors: [],
        warnings: [],
        issues: [],
      });
      resolveResponse(new Response('missing', { status: 404, statusText: 'Not Found' }));
      const error = await rejection;
      expect(error).toBeInstanceOf(NexusError);
      expect((error as NexusError).code).toBe('ASSET_LOAD_FAILED');
      expect(nx.registry.get(pendingId)).toBeNull();
      expect(nx.registry.get(`model:failed:${pendingUrl}`)).toMatchObject({
        kind: 'model',
        status: 'missing',
      });
    } finally {
      resolveResponse(new Response('', { status: 500 }));
      await rejection;
      vi.unstubAllGlobals();
      await nx.dispose();
    }
  });

  it('warns about duplicate texture and model URLs and includes pending parse entries', () => {
    const owner = {};
    const makeLoadedTexture = (id: string, url: string): TextureHandle =>
      TextureHandle.loaded(
        id,
        id,
        new Texture(),
        validateTextureLoadOptions({}, 'texture'),
        4,
        4,
        owner,
        url,
      );
    const registry = new AssetRegistry(
      emptyProviders({
        textures: () => [
          makeLoadedTexture('texture-1', 'https://example.test/tex.png'),
          makeLoadedTexture('texture-2', 'https://example.test/tex.png'),
        ],
        assets: () => [
          makeFakeAsset('asset-1', 'https://example.test/model.glb'),
          makeFakeAsset('asset-2', 'https://example.test/model.glb'),
        ],
        pendingLoads: () => [
          { cacheKey: 'parse-key', url: 'https://example.test/parse.glb', phase: 'parse' },
        ],
      }),
    );
    const snapshot = registry.snapshot();
    expect(
      snapshot.entries.filter((entry) => entry.source === 'runtime').map((entry) => entry.id),
    ).toEqual([
      'texture-1',
      'texture-2',
      'asset-1',
      'asset-2',
      'model:pending:parse-key',
    ]);
    expect(snapshot.entries.filter((entry) => entry.source === 'catalog')).toHaveLength(11);
    expect(registry.get('texture-1')?.metadata.url).toBe('https://example.test/tex.png');
    expect(registry.get('texture-2')?.metadata).toMatchObject({
      textureSource: 'loaded',
      width: 4,
      height: 4,
      url: 'https://example.test/tex.png',
      pattern: null,
    });
    expect(registry.get('asset-1')?.metadata).toMatchObject({
      url: 'https://example.test/model.glb',
      format: 'glb',
      handles: 1,
      instances: 0,
      bytes: 12,
      nodes: 1,
      meshes: 1,
      geometries: 1,
      textures: 0,
      compressedTextures: 0,
      animations: 0,
      triangles: 2,
      animationNames: [],
    });
    expect(registry.get('model:pending:parse-key')).toMatchObject({
      kind: 'model',
      name: 'parse',
      type: 'pending',
      status: 'loading',
      metadata: {
        url: 'https://example.test/parse.glb',
        cacheKey: 'parse-key',
        phase: 'parse',
      },
    });
    expect(snapshot.counts.byStatus).toEqual({ ready: 15, loading: 1, missing: 0, disposed: 0 });
    const report = registry.validate();
    expect(report.valid).toBe(true);
    expect(report.errors).toEqual([]);
    expect(report.warnings).toEqual([
      expect.objectContaining({
        severity: 'warning',
        code: 'duplicate-asset',
        path: 'entries[texture-1]',
        assetId: 'texture-1',
      }),
      expect.objectContaining({
        severity: 'warning',
        code: 'duplicate-asset',
        path: 'entries[asset-1]',
        assetId: 'asset-1',
      }),
    ]);
    expect(report.warnings[0]?.message).toContain('texture-1, texture-2');
    expect(report.warnings[1]?.message).toContain('asset-1, asset-2');
    expect(report.issues).toEqual([...report.errors, ...report.warnings]);
  });

  it('registers instances without a live handle through template info', () => {
    const instance = {
      id: 'instance-1',
      name: 'Placed Robot',
      assetId: 'asset-9',
      materials: [],
      animationNames: ['Spin'],
      templateInfo: {
        id: 'asset-9',
        name: 'Robot',
        url: 'https://example.test/robot.glb',
        format: 'glb',
      },
      templateStats: {
        format: 'glb',
        bytes: 24,
        nodes: 2,
        meshes: 1,
        geometries: 1,
        materials: 1,
        textures: 0,
        compressedTextures: 0,
        animations: 1,
        animationNames: ['Spin'],
        triangles: 4,
      },
      sceneId: 'scene-4',
    } as unknown as NexusAssetInstance;
    const registry = new AssetRegistry(
      emptyProviders({ instances: () => [instance] }),
    );
    const entry = registry.get('asset-9');
    expect(entry).toMatchObject({
      id: 'asset-9',
      kind: 'model',
      name: 'Robot',
      type: 'glb',
      status: 'ready',
      metadata: {
        url: 'https://example.test/robot.glb',
        format: 'glb',
        handles: 0,
        instances: 1,
        sceneIds: ['scene-4'],
        bytes: 24,
        nodes: 2,
        meshes: 1,
        geometries: 1,
        materials: 1,
        textures: 0,
        compressedTextures: 0,
        animations: 1,
        animationNames: ['Spin'],
        triangles: 4,
      },
    });
    expect(registry.validate().valid).toBe(true);
  });

  it('reports missing dependency targets when a resource provider is incomplete', async () => {
    const nx = makeNexus();
    try {
      const texture = nx.textures.create({ type: 'checker', width: 4, height: 4, name: 'Unlisted' });
      const material = nx.materials.create({ preset: 'metal', map: texture, name: 'Dependent' });
      const registry = new AssetRegistry(
        emptyProviders({
          materials: () => nx.materials.list(),
          materialPresets: () => nx.materials.presets(),
        }),
      );
      const report = registry.validate();
      expect(report.valid).toBe(false);
      expect(report.errors).toEqual([
        expect.objectContaining({
          severity: 'error',
          code: 'missing-asset',
          path: `entries[${material.id}].map`,
          assetId: material.id,
        }),
      ]);
      expect(report.errors[0]?.message).toContain(texture.id);
      expect(report.warnings).toEqual([]);
    } finally {
      await nx.dispose();
    }
  });

  it('stays readable and read-only after engine disposal', async () => {
    const nx = makeNexus();
    const texture = nx.textures.create({ type: 'checker', width: 4, height: 4, name: 'T' });
    const material = nx.materials.create({ map: texture, name: 'M' });
    const scene = nx.scenes.create({ name: 'S', environment: { preset: 'night' } });
    scene.objects.add({ geometry: { type: 'plane' }, material });
    const textureId = texture.id;
    const materialId = material.id;
    expect(nx.registry.snapshot().counts.byKind.geometry).toBe(3 + 1);

    await nx.dispose();
    const snapshot = nx.registry.snapshot();
    expect(snapshot.entries.every((entry) => entry.source === 'catalog' || entry.status === 'disposed')).toBe(true);
    expect(nx.registry.get(materialId)).toBeNull();
    expect(nx.registry.get(textureId)?.status).toBe('disposed');
    expect(nx.registry.get('lighting-preset:night')).not.toBeNull();
    const report = nx.registry.validate();
    expect(report.valid).toBe(true);
    expect(report.errors).toEqual([]);
    const remaining = nx.registry.dependencies();
    expect(remaining).toHaveLength(4);
    expect(remaining.every((edge) => edge.from.startsWith('lighting-preset:'))).toBe(true);
    expect(nx.materials.presets()).toHaveLength(14);
    expect(nx.materials.validate({ preset: 'polished-glass' }).valid).toBe(true);
  });
});
