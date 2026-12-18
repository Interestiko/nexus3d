import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { createNexusInstance } from '../../src/Nexus.js';
import {
  getAssetBasePath,
  resolveAssetUrl,
  validateAnimationClipSelector,
  validateAnimationDelta,
  validateAssetAnimationOptions,
  validateAssetInstantiateOptions,
  validateAssetLoadOptions,
  validateAssetUrl,
  validateDecoderPathOption,
} from '../../src/assets/validation.js';
import {
  inspectGltfBytes,
  toAssetDownloadError,
  toAssetParseError,
} from '../../src/assets/gltfInspect.js';
import type { AssetProgress } from '../../src/assets/types.js';
import { NexusError } from '../../src/core/errors.js';
import type { ResolvedNexusOptions } from '../../src/core/types.js';
import { resolvePerformanceOptions } from '../../src/performance/validation.js';
import { resolvePipelineOptions } from '../../src/pipeline/validation.js';

function fixture(path: string): Uint8Array {
  return new Uint8Array(readFileSync(new URL(`../../demo/fixtures/${path}`, import.meta.url)));
}

function expectCode(fn: () => unknown, code: string, path?: string): NexusError {
  try {
    fn();
  } catch (error) {
    expect(error).toBeInstanceOf(NexusError);
    const nexusError = error as NexusError;
    expect(nexusError.code).toBe(code);
    if (path !== undefined) expect(nexusError.path).toBe(path);
    expect(nexusError.hint).toBeTruthy();
    return nexusError;
  }
  throw new Error(`Expected ${code}`);
}

function makeGlb(json: object, bin = new Uint8Array(4)): Uint8Array {
  const jsonBytesRaw = new TextEncoder().encode(JSON.stringify(json));
  const jsonPad = (4 - (jsonBytesRaw.byteLength % 4)) % 4;
  const jsonBytes = new Uint8Array(jsonBytesRaw.byteLength + jsonPad).fill(0x20);
  jsonBytes.set(jsonBytesRaw);
  const binPad = (4 - (bin.byteLength % 4)) % 4;
  const binLength = bin.byteLength + binPad;
  const total = 12 + 8 + jsonBytes.byteLength + 8 + binLength;
  const out = new Uint8Array(total);
  const view = new DataView(out.buffer);
  view.setUint32(0, 0x46546c67, true);
  view.setUint32(4, 2, true);
  view.setUint32(8, total, true);
  view.setUint32(12, jsonBytes.byteLength, true);
  view.setUint32(16, 0x4e4f534a, true);
  out.set(jsonBytes, 20);
  const offset = 20 + jsonBytes.byteLength;
  view.setUint32(offset, binLength, true);
  view.setUint32(offset + 4, 0x004e4942, true);
  out.set(bin, offset + 8);
  return out;
}

describe('Fixture validation', () => {
  it('inspects every valid fixture', () => {
    const glb = inspectGltfBytes(fixture('valid/animated.glb'), 'http://test/animated.glb', '.glb');
    expect(glb.format).toBe('glb');
    expect(glb.binLength).toBeGreaterThan(0);
    expect((glb.json.animations as Array<{ name: string }>)[0]?.name).toBe('Spin');
    expect((glb.json.materials as Array<{ name: string }>).map((entry) => entry.name)).toEqual([
      'PaintedMetal',
      'UnlitAccent',
    ]);

    const gltf = inspectGltfBytes(fixture('valid/scene.gltf'), 'http://test/scene.gltf', '.gltf');
    expect(gltf.format).toBe('gltf');
    expect((gltf.json.buffers as Array<{ uri: string }>)[0]?.uri).toBe('scene.bin');

    const compressed = inspectGltfBytes(
      fixture('valid/compressed.gltf'),
      'http://test/compressed.gltf',
      '.gltf',
    );
    expect(compressed.json.extensionsRequired).toEqual(['KHR_texture_basisu']);

    const draco = inspectGltfBytes(fixture('valid/draco.glb'), 'http://test/draco.glb', '.glb');
    expect(draco.json.extensionsRequired).toEqual(['KHR_draco_mesh_compression']);
  });

  it('rejects broken fixtures with stable errors', () => {
    expectCode(
      () => inspectGltfBytes(fixture('broken/truncated.glb'), 'http://test/truncated.glb', '.glb'),
      'ASSET_INVALID_FORMAT',
      'asset.url',
    );
    expectCode(
      () => inspectGltfBytes(fixture('broken/not-gltf.glb'), 'http://test/not-gltf.glb', '.glb'),
      'ASSET_INVALID_FORMAT',
      'asset.url',
    );
    expectCode(
      () => inspectGltfBytes(fixture('broken/invalid-json.gltf'), 'http://test/invalid.gltf', '.gltf'),
      'ASSET_INVALID_FORMAT',
      'asset.url',
    );
    expectCode(
      () =>
        inspectGltfBytes(
          fixture('broken/unsupported-extension.gltf'),
          'http://test/unsupported.gltf',
          '.gltf',
        ),
      'ASSET_UNSUPPORTED',
      'asset.url',
    );
    expectCode(
      () =>
        inspectGltfBytes(
          fixture('broken/unsupported-version.gltf'),
          'http://test/version.gltf',
          '.gltf',
        ),
      'ASSET_UNSUPPORTED',
      'asset.url',
    );
    expectCode(
      () => inspectGltfBytes(new Uint8Array(0), 'http://test/empty.glb', '.glb'),
      'ASSET_INVALID_FORMAT',
      'asset.url',
    );
    expectCode(
      () => inspectGltfBytes(new TextEncoder().encode('[]'), 'http://test/array.gltf', '.gltf'),
      'ASSET_INVALID_FORMAT',
      'asset.url',
    );

    // These files are structurally valid JSON and fail later during resource loading.
    expect(() =>
      inspectGltfBytes(fixture('broken/missing-buffer.gltf'), 'http://test/missing.gltf', '.gltf'),
    ).not.toThrow();
    expect(() =>
      inspectGltfBytes(fixture('broken/missing-texture.gltf'), 'http://test/missing.gltf', '.gltf'),
    ).not.toThrow();
  });

  it('validates GLB headers, chunks, and internal references', () => {
    const base = {
      asset: { version: '2.0' },
      scene: 0,
      scenes: [{ nodes: [0] }],
      nodes: [{ mesh: 0 }],
      meshes: [
        {
          primitives: [
            { attributes: { POSITION: 0 }, indices: 1 },
          ],
        },
      ],
      accessors: [
        { bufferView: 0, componentType: 5126, count: 3, type: 'VEC3', min: [0, 0, 0], max: [1, 1, 0] },
        { bufferView: 1, componentType: 5123, count: 3, type: 'SCALAR' },
      ],
      bufferViews: [
        { buffer: 0, byteOffset: 0, byteLength: 36 },
        { buffer: 0, byteOffset: 36, byteLength: 6 },
      ],
      buffers: [{ byteLength: 44 }],
    };
    expect(() => inspectGltfBytes(makeGlb(base, new Uint8Array(44)), 'http://test/ok.glb', '.glb')).not.toThrow();

    const badVersion = { ...base, asset: { version: '2.0' } };
    const versionBytes = makeGlb(badVersion, new Uint8Array(44));
    new DataView(versionBytes.buffer).setUint32(4, 1, true);
    expectCode(
      () => inspectGltfBytes(versionBytes, 'http://test/v1.glb', '.glb'),
      'ASSET_UNSUPPORTED',
    );

    const truncatedBin = makeGlb(base, new Uint8Array(8));
    expectCode(
      () => inspectGltfBytes(truncatedBin, 'http://test/short.glb', '.glb'),
      'ASSET_INVALID_FORMAT',
    );

    const badChunk = makeGlb(base, new Uint8Array(44));
    new DataView(badChunk.buffer).setUint32(16, 0x004e4942, true);
    expectCode(
      () => inspectGltfBytes(badChunk, 'http://test/chunk.glb', '.glb'),
      'ASSET_INVALID_FORMAT',
    );

    const badMesh = makeGlb(
      {
        ...base,
        meshes: [{ primitives: [{ indices: 0 }] }],
      },
      new Uint8Array(44),
    );
    expectCode(
      () => inspectGltfBytes(badMesh, 'http://test/mesh.glb', '.glb'),
      'ASSET_INVALID_FORMAT',
    );

    const badAccessor = makeGlb(
      {
        ...base,
        accessors: [{ ...base.accessors[0], bufferView: 9 }],
      },
      new Uint8Array(44),
    );
    expectCode(
      () => inspectGltfBytes(badAccessor, 'http://test/accessor.glb', '.glb'),
      'ASSET_INVALID_FORMAT',
    );
  });
});

describe('Asset option validation', () => {
  it('validates URLs and resolves supported schemes', () => {
    expect(validateAssetUrl('/fixtures/model.glb')).toBe('/fixtures/model.glb');
    expect(
      expectCode(() => validateAssetUrl(''), 'INVALID_OPTION', 'asset.url').message,
    ).toContain('non-empty');
    expectCode(() => validateAssetUrl('   '), 'INVALID_OPTION', 'asset.url');
    expectCode(() => validateAssetUrl(42), 'INVALID_OPTION', 'asset.url');
    expect(resolveAssetUrl('/assets/a.glb')).toMatch(/\/assets\/a\.glb$/);
    expect(resolveAssetUrl('https://example.com/a.glb')).toBe('https://example.com/a.glb');
    expect(resolveAssetUrl('data:model/gltf-binary;base64,AAAA')).toMatch(/^data:/);
    expectCode(() => resolveAssetUrl('ftp://example.com/a.glb'), 'INVALID_OPTION', 'asset.url');
    expect(getAssetBasePath('https://example.com/models/a.gltf')).toBe('https://example.com/models/');
    expect(getAssetBasePath('data:application/json,{}')).toBe('');
  });

  it('validates load options', () => {
    expect(validateAssetLoadOptions(undefined)).toEqual({ headers: {} });
    const controller = new AbortController();
    const onProgress = (_progress: AssetProgress): void => undefined;
    expect(
      validateAssetLoadOptions({
        cacheKey: 'model',
        headers: { Authorization: 'Bearer x' },
        onProgress,
        signal: controller.signal,
      }),
    ).toEqual({
      cacheKey: 'model',
      headers: { Authorization: 'Bearer x' },
      onProgress,
      signal: controller.signal,
    });
    expectCode(
      () => validateAssetLoadOptions({ cacheKey: '  ' }),
      'INVALID_OPTION',
      'asset.cacheKey',
    );
    expectCode(
      () => validateAssetLoadOptions({ headers: { Accept: 12 } }),
      'INVALID_OPTION',
      'asset.headers.Accept',
    );
    expectCode(
      () => validateAssetLoadOptions({ headers: [] }),
      'INVALID_OPTION',
      'asset.headers',
    );
    expectCode(
      () => validateAssetLoadOptions({ onProgress: 'yes' }),
      'INVALID_OPTION',
      'asset.onProgress',
    );
    expectCode(
      () => validateAssetLoadOptions({ signal: {} }),
      'INVALID_OPTION',
      'asset.signal',
    );
    expect(validateAssetLoadOptions({ headers: {} }).headers).toEqual({});
  });

  it('validates decoder paths', () => {
    expect(validateDecoderPathOption(undefined)).toBeUndefined();
    expect(validateDecoderPathOption('/decoders')).toEqual({
      draco: '/decoders/draco/',
      ktx2: '/decoders/ktx2/',
    });
    expect(validateDecoderPathOption('/decoders/')).toEqual({
      draco: '/decoders/draco/',
      ktx2: '/decoders/ktx2/',
    });
    expect(validateDecoderPathOption({ draco: '/d', ktx2: '/k/' })).toEqual({
      draco: '/d/',
      ktx2: '/k/',
    });
    expect(validateDecoderPathOption({ draco: '/d' })).toEqual({ draco: '/d/' });
    expect(validateDecoderPathOption({})).toBeUndefined();
    expectCode(() => validateDecoderPathOption(''), 'INVALID_OPTION', 'options.decoderPath');
    expectCode(
      () => validateDecoderPathOption({ ktx2: '' }),
      'INVALID_OPTION',
      'options.decoderPath.ktx2',
    );
    expectCode(
      () => validateDecoderPathOption({ draco: 5 }),
      'INVALID_OPTION',
      'options.decoderPath.draco',
    );
  });

  it('validates instantiate and animation options', () => {
    const scene = {};
    const resolved = validateAssetInstantiateOptions({ scene });
    expect(resolved).toEqual({
      scene,
      position: [0, 0, 0],
      rotation: [0, 0, 0],
      scale: [1, 1, 1],
      castShadow: true,
      receiveShadow: true,
      visible: true,
    });
    expect(
      validateAssetInstantiateOptions({
        scene,
        name: 'Hero',
        position: [1, 2, 3],
        rotation: [0, 90, 0],
        scale: 2,
        castShadow: false,
        receiveShadow: false,
        visible: false,
        autoplay: 'Spin',
      }),
    ).toMatchObject({
      name: 'Hero',
      position: [1, 2, 3],
      rotation: [0, 90, 0],
      scale: [2, 2, 2],
      castShadow: false,
      receiveShadow: false,
      visible: false,
      autoplay: 'Spin',
    });
    expect(validateAssetInstantiateOptions({ scene, autoplay: 0 }).autoplay).toBe(0);
    expectCode(() => validateAssetInstantiateOptions(undefined), 'INVALID_OPTION', 'asset.instantiate');
    expectCode(
      () => validateAssetInstantiateOptions({ scene: null }),
      'INVALID_OPTION',
      'asset.instantiate.scene',
    );
    expectCode(
      () => validateAssetInstantiateOptions({ scene, scale: -1 }),
      'INVALID_OPTION',
      'asset.instantiate.scale',
    );
    expectCode(
      () => validateAssetInstantiateOptions({ scene, scale: [1, 0, 1] }),
      'INVALID_OPTION',
      'asset.instantiate.scale',
    );
    expectCode(
      () => validateAssetInstantiateOptions({ scene, autoplay: {} }),
      'INVALID_OPTION',
      'asset.instantiate.autoplay',
    );
    expectCode(
      () => validateAssetInstantiateOptions({ scene, rotation: [0, 0] }),
      'INVALID_OPTION',
      'asset.instantiate.rotation',
    );

    expect(validateAssetAnimationOptions(undefined)).toEqual({ loop: 'repeat', speed: 1 });
    expect(validateAssetAnimationOptions({ loop: 'once', speed: 2 })).toEqual({
      loop: 'once',
      speed: 2,
    });
    expectCode(
      () => validateAssetAnimationOptions({ loop: 'bounce' }),
      'INVALID_OPTION',
      'asset.animation.loop',
    );
    expectCode(
      () => validateAssetAnimationOptions({ speed: -1 }),
      'INVALID_OPTION',
      'asset.animation.speed',
    );
    expect(validateAnimationClipSelector(undefined)).toBeUndefined();
    expect(validateAnimationClipSelector('Spin')).toBe('Spin');
    expect(validateAnimationClipSelector(2)).toBe(2);
    expectCode(() => validateAnimationClipSelector(''), 'INVALID_OPTION', 'asset.animation.clip');
    expectCode(() => validateAnimationClipSelector(-1), 'INVALID_OPTION', 'asset.animation.clip');
    expectCode(() => validateAnimationClipSelector(1.5), 'INVALID_OPTION', 'asset.animation.clip');
    expect(validateAnimationDelta(0.25)).toBe(0.25);
    expectCode(() => validateAnimationDelta(-0.1), 'INVALID_OPTION', 'asset.animation.delta');
  });

  it('maps loader and download errors to stable asset errors', () => {
    const existing = new NexusError('ASSET_ABORTED', 'cancel');
    expect(toAssetParseError(existing, 'http://test/a.glb')).toBe(existing);
    expect(
      toAssetParseError(new Error('fetch for "http://test/x.bin" responded with 404: Not Found'), 'http://test/a.gltf').code,
    ).toBe('ASSET_LOAD_FAILED');
    expect(
      toAssetParseError(new Error('THREE.GLTFLoader: Unsupported asset. glTF versions >=2.0 are supported.'), 'http://test/a.gltf').code,
    ).toBe('ASSET_UNSUPPORTED');
    expect(toAssetParseError(new Error('unexpected token'), 'http://test/a.glb')).toMatchObject({
      code: 'ASSET_INVALID_FORMAT',
      path: 'asset.url',
    });
    const wrapped = toAssetDownloadError(new Error('offline'), 'http://test/a.glb');
    expect(wrapped).toMatchObject({ code: 'ASSET_LOAD_FAILED', path: 'asset.url' });
  });
});

describe('Nexus asset surface', () => {
  function makeNexus(): ReturnType<typeof createNexusInstance> {
    const renderer = {
      setAnimationLoop: async () => undefined,
      dispose: async () => undefined,
      compileAsync: async () => undefined,
      toneMapping: 0,
      toneMappingExposure: 1,
      render: () => undefined,
      info: {
        render: { drawCalls: 0, triangles: 0 },
        memory: { geometries: 0, textures: 0, programs: 0, renderTargets: 0, total: 0 },
      },
    };
    const canvas = {} as HTMLCanvasElement;
    const options: ResolvedNexusOptions = {
      canvas,
      backend: 'webgl2',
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
    return createNexusInstance(
      renderer as never,
      options,
      canvas,
      'webgl2',
      null,
      { width: 640, height: 360 },
    );
  }

  it('starts empty, validates load calls, and rejects after dispose', async () => {
    const nx = makeNexus();
    expect(nx.assets.snapshot()).toEqual({
      assets: 0,
      templates: 0,
      instances: 0,
      downloads: 0,
      cacheHits: 0,
      parses: 0,
      cancelled: 0,
      failed: 0,
      pending: 0,
      cacheEntries: 0,
      geometries: 0,
      materials: 0,
      textures: 0,
      animations: 0,
    });
    expect(nx.assets.list()).toEqual([]);
    expect(nx.assets.listInstances()).toEqual([]);
    expect(() => nx.assets.clearCache()).not.toThrow();
    await expect(nx.assets.load('')).rejects.toMatchObject({
      code: 'INVALID_OPTION',
      path: 'asset.url',
    });
    await expect(nx.assets.load('/x.glb', { signal: {} as never })).rejects.toMatchObject({
      code: 'INVALID_OPTION',
      path: 'asset.signal',
    });
    expect(() => nx.assets.clearCache()).not.toThrow();
    await nx.dispose();
    expect(() => nx.assets.clearCache()).toThrowError(expect.objectContaining({ code: 'DISPOSED' }));
    await expect(nx.assets.load('/x.glb')).rejects.toMatchObject({ code: 'DISPOSED' });
    expect(nx.assets.snapshot().pending).toBe(0);
  });
});
