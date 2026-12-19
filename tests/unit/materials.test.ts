import {
  DoubleSide,
  MeshBasicMaterial,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  PerspectiveCamera,
  Scene as ThreeScene,
  ShaderMaterial,
  SRGBColorSpace,
  NoColorSpace,
} from 'three';
import { MeshSSSNodeMaterial } from 'three/webgpu';
import type { WebGPURenderer } from 'three/webgpu';
import { describe, expect, it, vi } from 'vitest';
import { NexusError } from '../../src/core/errors.js';
import type { Backend } from '../../src/core/types.js';
import { MaterialHandle, isMaterialHandle } from '../../src/materials/MaterialHandle.js';
import {
  MaterialLibrary,
  type MaterialCompileContext,
} from '../../src/materials/MaterialLibrary.js';
import { Scene } from '../../src/scene/Scene.js';
import { TextureManager } from '../../src/textures/TextureManager.js';
import type { TextureHandle } from '../../src/textures/TextureHandle.js';
import type { NexusMaterial } from '../../src/materials/types.js';

type CompileImpl = (scene: unknown, camera: unknown, targetScene: unknown) => Promise<void>;

function makeLibrary(
  options: {
    backend?: Backend;
    context?: MaterialCompileContext;
    compileImpl?: CompileImpl;
    disposed?: () => boolean;
  } = {},
): {
  library: MaterialLibrary;
  compileAsync: ReturnType<typeof vi.fn>;
  setDisposed: (value: boolean) => void;
} {
  let disposedFlag = false;
  const context = options.context ?? { scene: null, camera: null };
  const compileAsync = vi.fn(
    async (scene: unknown, camera: unknown, targetScene?: unknown): Promise<void> => {
      if (options.compileImpl !== undefined) {
        await options.compileImpl(scene, camera, targetScene);
      }
    },
  );
  const renderer = { compileAsync } as unknown as WebGPURenderer;
  const library = new MaterialLibrary(
    renderer,
    options.backend ?? 'webgpu',
    () => context,
    () => disposedFlag || (options.disposed?.() ?? false),
  );
  return {
    library,
    compileAsync,
    setDisposed: (value) => {
      disposedFlag = value;
    },
  };
}

function native(handle: NexusMaterial): unknown {
  expect(isMaterialHandle(handle)).toBe(true);
  return (handle as MaterialHandle).nativeMaterial;
}

function expectNexusError(fn: () => unknown, code: string, path?: string): NexusError {
  try {
    fn();
  } catch (error) {
    expect(error).toBeInstanceOf(NexusError);
    const nexusError = error as NexusError;
    expect(nexusError.code).toBe(code);
    if (path !== undefined) expect(nexusError.path).toBe(path);
    if (nexusError.code === 'INVALID_OPTION' && nexusError.path !== undefined) {
      expect(nexusError.message).toContain(nexusError.path);
    }
    expect(nexusError.hint).toBeTruthy();
    return nexusError;
  }
  throw new Error(`Expected a ${code} error.`);
}

async function expectRejects(
  promise: Promise<unknown>,
  code: string,
  path?: string,
): Promise<NexusError> {
  try {
    await promise;
  } catch (error) {
    expect(error).toBeInstanceOf(NexusError);
    const nexusError = error as NexusError;
    expect(nexusError.code).toBe(code);
    if (path !== undefined) expect(nexusError.path).toBe(path);
    if (nexusError.code === 'INVALID_OPTION' && nexusError.path !== undefined) {
      expect(nexusError.message).toContain(nexusError.path);
    }
    expect(nexusError.hint).toBeTruthy();
    return nexusError;
  }
  throw new Error(`Expected a rejected ${code} error.`);
}

describe('MaterialLibrary presets and models', () => {
  it('builds standard and physical presets with expected values', () => {
    const { library } = makeLibrary();
    const standard = library.create();
    expect(standard.type).toBe('standard');
    expect(standard.preset).toBeNull();
    expect(standard.custom).toBe(false);
    expect(standard.disposed).toBe(false);
    expect(standard.name).toBe(standard.id);
    const standardNative = native(standard) as MeshStandardMaterial;
    expect(standardNative).toBeInstanceOf(MeshStandardMaterial);
    expect(standardNative.color.getHexString()).toBe('cccccc');
    expect(standardNative.metalness).toBe(0);
    expect(standardNative.roughness).toBe(0.5);

    const matte = library.create({ preset: 'matte' });
    expect(matte.preset).toBe('matte');
    expect(matte.type).toBe('standard');
    const matteNative = native(matte) as MeshStandardMaterial;
    expect(matteNative.roughness).toBe(0.95);
    expect(matteNative.color.getHexString()).toBe('cccccc');

    const metal = library.create({ preset: 'metal' });
    const metalNative = native(metal) as MeshStandardMaterial;
    expect(metalNative.metalness).toBe(1);
    expect(metalNative.roughness).toBe(0.25);
    expect(metalNative.color.getHexString()).toBe('d8dee9');

    const plastic = library.create({ preset: 'plastic' });
    expect(plastic.type).toBe('physical');
    const plasticNative = native(plastic) as MeshPhysicalMaterial;
    expect(plasticNative).toBeInstanceOf(MeshPhysicalMaterial);
    expect(plasticNative.clearcoat).toBe(0.6);
    expect(plasticNative.clearcoatRoughness).toBe(0.2);
    expect(plasticNative.roughness).toBe(0.35);
    expect(plasticNative.color.getHexString()).toBe('4f8cff');

    const glass = library.create({ preset: 'glass' });
    expect(glass.type).toBe('physical');
    const glassNative = native(glass) as MeshPhysicalMaterial;
    expect(glassNative.transmission).toBe(1);
    expect(glassNative.thickness).toBe(0.5);
    expect(glassNative.ior).toBe(1.5);
    expect(glassNative.attenuationColor.getHexString()).toBe('d6ecff');
    expect(glassNative.attenuationDistance).toBe(2);
    expect(glassNative.roughness).toBe(0.05);
    expect(glassNative.transparent).toBe(false);

    const emissive = library.create({ preset: 'emissive' });
    expect(emissive.type).toBe('standard');
    const emissiveNative = native(emissive) as MeshStandardMaterial;
    expect(emissiveNative.color.getHexString()).toBe('000000');
    expect(emissiveNative.emissive.getHexString()).toBe('ff9d4d');
    expect(emissiveNative.emissiveIntensity).toBe(2.5);

    const subsurface = library.create({ preset: 'subsurface' });
    expect(subsurface.type).toBe('subsurface');
    expect(subsurface.preset).toBe('subsurface');
    const subsurfaceNative = native(subsurface) as MeshSSSNodeMaterial;
    expect(subsurfaceNative).toBeInstanceOf(MeshSSSNodeMaterial);
    expect(subsurfaceNative.color.getHexString()).toBe('e6a58a');
    expect(subsurfaceNative.roughness).toBe(0.55);
    expect(subsurfaceNative.useSSS).toBe(true);
    expect(subsurfaceNative.thicknessColorNode).not.toBeNull();
  });

  it('infers the material model from fields and presets', () => {
    const { library } = makeLibrary();
    const physical = library.create({ transmission: 0.4 });
    expect(physical.type).toBe('physical');
    expect(native(physical)).toBeInstanceOf(MeshPhysicalMaterial);
    expect((native(physical) as MeshPhysicalMaterial).transmission).toBe(0.4);

    const clearcoat = library.create({ clearcoat: 0.5, clearcoatRoughness: 0.25 });
    expect(clearcoat.type).toBe('physical');
    expect((native(clearcoat) as MeshPhysicalMaterial).clearcoat).toBe(0.5);

    const subsurface = library.create({ subsurface: { color: '#ff0000' } });
    expect(subsurface.type).toBe('subsurface');
    expect(native(subsurface)).toBeInstanceOf(MeshSSSNodeMaterial);
    expect(subsurface.preset).toBeNull();

    const explicitSubsurface = library.create({
      type: 'subsurface',
      dispersion: 0.2,
      roughness: 0.4,
    });
    expect(explicitSubsurface.type).toBe('subsurface');
    const explicitNative = native(explicitSubsurface) as MeshSSSNodeMaterial;
    expect(explicitNative.dispersion).toBe(0.2);
    expect(explicitNative.roughness).toBe(0.4);

    const physicalOverride = library.create({ preset: 'glass', roughness: 0.2, transmission: 0.6 });
    expect(physicalOverride.type).toBe('physical');
    expect((native(physicalOverride) as MeshPhysicalMaterial).roughness).toBe(0.2);
    expect((native(physicalOverride) as MeshPhysicalMaterial).transmission).toBe(0.6);
  });

  it('accepts the documented material feature boundary values', () => {
    const { library } = makeLibrary();
    const physical = library.create({
      type: 'physical',
      transmission: 1,
      thickness: 100,
      ior: 2.333,
      attenuationColor: 0x112233,
      attenuationDistance: 0.0001,
      clearcoat: 1,
      clearcoatRoughness: 1,
      sheen: 1,
      sheenColor: '#ff00ff',
      sheenRoughness: 0,
      specularIntensity: 0,
      specularColor: '#00ff00',
      iridescence: 1,
      anisotropy: 1,
      dispersion: 10,
    });
    const material = native(physical) as MeshPhysicalMaterial;
    expect(material).toBeInstanceOf(MeshPhysicalMaterial);
    expect(material.transmission).toBe(1);
    expect(material.thickness).toBe(100);
    expect(material.ior).toBe(2.333);
    expect(material.attenuationColor.getHexString()).toBe('112233');
    expect(material.attenuationDistance).toBe(0.0001);
    expect(material.clearcoat).toBe(1);
    expect(material.sheen).toBe(1);
    expect(material.sheenRoughness).toBe(0);
    expect(material.specularIntensity).toBe(0);
    expect(material.iridescence).toBe(1);
    expect(material.anisotropy).toBe(1);
    expect(material.dispersion).toBe(10);

    const transparent = library.create({ opacity: 0.4 });
    expect((native(transparent) as MeshStandardMaterial).transparent).toBe(true);
    const forcedOpaque = library.create({ opacity: 0.4, transparent: false });
    expect((native(forcedOpaque) as MeshStandardMaterial).transparent).toBe(false);
    const options = library.create({
      alphaTest: 0.5,
      depthWrite: false,
      side: 'double',
    });
    const optionsNative = native(options) as MeshStandardMaterial;
    expect(optionsNative.alphaTest).toBe(0.5);
    expect(optionsNative.depthWrite).toBe(false);
    expect(optionsNative.side).toBe(DoubleSide);
    expect(optionsNative.name).toBe(options.id);

    const named = library.create({ name: 'Chrome', preset: 'metal' });
    expect(named.name).toBe('Chrome');
    expect((native(named) as MeshStandardMaterial).name).toBe('Chrome');
  });

  it('rejects invalid material options with precise paths', () => {
    const { library } = makeLibrary();
    expectNexusError(() => library.create(null as never), 'INVALID_OPTION', 'material');
    expectNexusError(() => library.create({ name: '' }), 'INVALID_OPTION', 'material.name');
    expectNexusError(() => library.create({ preset: 'chrome' as never }), 'INVALID_OPTION', 'material.preset');
    expectNexusError(() => library.create({ type: 'toon' as never }), 'INVALID_OPTION', 'material.type');
    expectNexusError(() => library.create({ color: 'red' as never }), 'INVALID_OPTION', 'material.color');
    expectNexusError(() => library.create({ metalness: 2 }), 'INVALID_OPTION', 'material.metalness');
    expectNexusError(() => library.create({ roughness: -1 }), 'INVALID_OPTION', 'material.roughness');
    expectNexusError(
      () => library.create({ emissiveIntensity: 11 }),
      'INVALID_OPTION',
      'material.emissiveIntensity',
    );
    expectNexusError(() => library.create({ opacity: 2 }), 'INVALID_OPTION', 'material.opacity');
    expectNexusError(() => library.create({ side: 'left' as never }), 'INVALID_OPTION', 'material.side');
    expectNexusError(
      () => library.create({ normalScale: -1 }),
      'INVALID_OPTION',
      'material.normalScale',
    );
    expectNexusError(
      () => library.create({ normalScale: [1] as never }),
      'INVALID_OPTION',
      'material.normalScale',
    );
    expectNexusError(
      () => library.create({ normalScale: [1, 11] }),
      'INVALID_OPTION',
      'material.normalScale.y',
    );
    expectNexusError(
      () => library.create({ displacementScale: 101 }),
      'INVALID_OPTION',
      'material.displacementScale',
    );
    expectNexusError(
      () => library.create({ displacementBias: -101 }),
      'INVALID_OPTION',
      'material.displacementBias',
    );
    expectNexusError(
      () => library.create({ aoMapIntensity: -1 }),
      'INVALID_OPTION',
      'material.aoMapIntensity',
    );
    expectNexusError(
      () => library.create({ type: 'physical', transmission: 2 }),
      'INVALID_OPTION',
      'material.transmission',
    );
    expectNexusError(
      () => library.create({ type: 'physical', ior: 0.9 }),
      'INVALID_OPTION',
      'material.ior',
    );
    expectNexusError(
      () => library.create({ type: 'physical', thickness: -1 }),
      'INVALID_OPTION',
      'material.thickness',
    );
    expectNexusError(
      () => library.create({ type: 'physical', attenuationDistance: 0 }),
      'INVALID_OPTION',
      'material.attenuationDistance',
    );
    expectNexusError(
      () => library.create({ type: 'physical', clearcoat: 2 }),
      'INVALID_OPTION',
      'material.clearcoat',
    );
    expectNexusError(
      () => library.create({ type: 'physical', dispersion: 11 }),
      'INVALID_OPTION',
      'material.dispersion',
    );
    expectNexusError(
      () => library.create({ subsurface: { distortion: 2 } }),
      'INVALID_OPTION',
      'material.subsurface.distortion',
    );
    expectNexusError(
      () => library.create({ subsurface: { power: 0 } }),
      'INVALID_OPTION',
      'material.subsurface.power',
    );
    expectNexusError(
      () => library.create({ subsurface: 'soft' as never }),
      'INVALID_OPTION',
      'material.subsurface',
    );
    expectNexusError(() => library.create({ map: {} as never }), 'INVALID_OPTION', 'material.map');
    expectNexusError(
      () => library.create({ normalMap: 'nope' as never }),
      'INVALID_OPTION',
      'material.normalMap',
    );
    expectNexusError(
      () => library.create({ type: 'standard', transmission: 0.5 }),
      'INVALID_OPTION',
      'material.transmission',
    );
    expectNexusError(
      () => library.create({ type: 'standard', transmissionMap: {} as never }),
      'INVALID_OPTION',
      'material.transmissionMap',
    );
  });
});

describe('MaterialLibrary maps and caching', () => {
  it('binds maps with slot color spaces and physical properties', () => {
    const { library } = makeLibrary();
    const textures = new TextureManager(() => false);
    const checker = textures.create({ type: 'checker', width: 16, height: 16 });
    const normal = textures.create({ type: 'normal', width: 16, height: 16 });
    const noise = textures.create({ type: 'noise', width: 16, height: 16 });

    const material = library.create({
      type: 'physical',
      map: checker,
      normalMap: normal,
      normalScale: [2, 0.5],
      roughnessMap: noise,
      metalnessMap: noise,
      emissiveMap: checker,
      emissive: '#ff2200',
      emissiveIntensity: 0.7,
      displacementMap: noise,
      displacementScale: 2.5,
      displacementBias: -0.2,
      aoMap: noise,
      aoMapIntensity: 0.7,
      alphaMap: noise,
      transmissionMap: noise,
      thicknessMap: noise,
    });
    const nativeMaterial = native(material) as MeshPhysicalMaterial;
    expect(nativeMaterial.map).not.toBeNull();
    expect(nativeMaterial.map?.colorSpace).toBe(SRGBColorSpace);
    expect(nativeMaterial.emissiveMap).toBe(nativeMaterial.map);
    expect(nativeMaterial.normalMap?.colorSpace).toBe(NoColorSpace);
    expect(nativeMaterial.normalScale.x).toBe(2);
    expect(nativeMaterial.normalScale.y).toBe(0.5);
    expect(nativeMaterial.roughnessMap?.colorSpace).toBe(NoColorSpace);
    expect(nativeMaterial.metalnessMap?.colorSpace).toBe(NoColorSpace);
    expect(nativeMaterial.roughnessMap).toBe(nativeMaterial.metalnessMap);
    expect(nativeMaterial.map).not.toBe(nativeMaterial.roughnessMap);
    expect(nativeMaterial.displacementMap).toBe(nativeMaterial.roughnessMap);
    expect(nativeMaterial.aoMap).toBe(nativeMaterial.roughnessMap);
    expect(nativeMaterial.alphaMap).toBe(nativeMaterial.roughnessMap);
    expect(nativeMaterial.transmissionMap).toBe(nativeMaterial.roughnessMap);
    expect(nativeMaterial.thicknessMap).toBe(nativeMaterial.roughnessMap);
    expect(nativeMaterial.displacementScale).toBe(2.5);
    expect(nativeMaterial.displacementBias).toBe(-0.2);
    expect(nativeMaterial.aoMapIntensity).toBe(0.7);
    expect(nativeMaterial.transmission).toBe(0);
    expect(nativeMaterial.attenuationDistance).toBe(Number.POSITIVE_INFINITY);

    const normalView = (normal as TextureHandle).getNativeTexture('data');
    expect(nativeMaterial.normalMap).toBe(normalView);
    expect((checker as TextureHandle).getNativeTexture('color')).toBe(nativeMaterial.map);
  });

  it('rejects disposed textures and physical maps on a standard material', () => {
    const { library } = makeLibrary();
    const textures = new TextureManager(() => false);
    const checker = textures.create({ type: 'checker', width: 4, height: 4 });
    const roughness = textures.create({ type: 'noise', width: 4, height: 4 });
    const standard = library.create({ type: 'standard', roughnessMap: roughness });
    expect((native(standard) as MeshStandardMaterial).roughnessMap).not.toBeNull();
    expectNexusError(
      () => library.create({ type: 'standard', transmissionMap: roughness }),
      'INVALID_OPTION',
      'material.transmissionMap',
    );
    checker.dispose();
    expectNexusError(
      () => library.create({ map: checker }),
      'DISPOSED',
      'material.map',
    );
  });

  it('reuses materials for identical options and counts cache hits', () => {
    const { library } = makeLibrary();
    const first = library.create({ color: '#ff0000', roughness: 0.4 });
    const second = library.create({ color: '#ff0000', roughness: 0.4 });
    expect(second).toBe(first);
    expect(library.snapshot()).toMatchObject({
      materials: 1,
      builtIn: 1,
      custom: 0,
      cacheHits: 1,
    });

    const named = library.create({ color: '#ff0000', roughness: 0.4, name: 'Red' });
    expect(named).not.toBe(first);
    const namedAgain = library.create({ color: '#ff0000', roughness: 0.4, name: 'Red' });
    expect(namedAgain).toBe(named);
    expect(library.snapshot().cacheHits).toBe(2);
    expect(library.snapshot().materials).toBe(2);

    const matte = library.create({ preset: 'matte' });
    const matteAgain = library.create({ preset: 'matte' });
    expect(matteAgain).toBe(matte);
    expect(library.snapshot().cacheHits).toBe(3);
    expect(library.list()).toEqual([first, named, matte]);
  });
});

describe('MaterialLibrary custom materials and compile cache', () => {
  it('registers custom Three.js materials once and validates them', () => {
    const { library } = makeLibrary();
    const raw = new MeshStandardMaterial({ color: '#ff0000' });
    const custom = library.createCustom(raw, { name: 'Custom red' });
    expect(custom.type).toBe('custom');
    expect(custom.preset).toBeNull();
    expect(custom.custom).toBe(true);
    expect(custom.name).toBe('Custom red');
    expect(raw.name).toBe('Custom red');
    expect(native(custom)).toBe(raw);

    const duplicate = library.createCustom(raw);
    expect(duplicate).toBe(custom);
    expect(duplicate.name).toBe('Custom red');
    expect(library.snapshot()).toMatchObject({ materials: 1, builtIn: 0, custom: 1, cacheHits: 1 });

    const namedRaw = new MeshBasicMaterial({ name: 'Basic raw' });
    const named = library.createCustom(namedRaw);
    expect(named.name).toBe('Basic raw');

    const unnamedRaw = new MeshBasicMaterial();
    const unnamed = library.createCustom(unnamedRaw);
    expect(unnamed.name).toBe(unnamed.id);

    expectNexusError(() => library.createCustom({} as never), 'INVALID_OPTION', 'material');
    expectNexusError(() => library.createCustom(null as never), 'INVALID_OPTION', 'material');
    expectNexusError(
      () => library.createCustom(new MeshBasicMaterial(), { name: '' }),
      'INVALID_OPTION',
      'material.name',
    );
    expectNexusError(
      () => library.createCustom(new MeshBasicMaterial(), { name: 5 } as never),
      'INVALID_OPTION',
      'material.name',
    );
  });

  it('compiles every built-in and custom material with a probe scene and caches results', async () => {
    const probeRecords: Array<{
      isScene: boolean;
      hasMesh: boolean;
      material: unknown;
      environment: unknown;
      targetIsScene: boolean;
    }> = [];
    const rendererScene = new ThreeScene();
    const rendererCamera = new PerspectiveCamera(50, 1, 0.1, 10);
    const context: MaterialCompileContext = { scene: rendererScene, camera: rendererCamera };
    const { library, compileAsync } = makeLibrary({
      backend: 'webgl2',
      context,
      compileImpl: async (scene, _camera, targetScene) => {
        const probeScene = scene as ThreeScene;
        const mesh = probeScene.children.find((child) => (child as { isMesh?: boolean }).isMesh);
        probeRecords.push({
          isScene: probeScene.isScene === true,
          hasMesh: mesh !== undefined,
          material: (mesh as { material?: unknown } | undefined)?.material,
          environment: probeScene.environment,
          targetIsScene: (targetScene as { isScene?: boolean } | undefined)?.isScene === true,
        });
      },
    });

    const standard = library.create({ name: 'Standard', preset: 'standard' });
    const glass = library.create({ name: 'Glass', preset: 'glass' });
    const custom = library.createCustom(new MeshStandardMaterial({ name: 'Custom' }));
    const firstReport = await library.compile();

    expect(firstReport.backend).toBe('webgl2');
    expect(firstReport.results).toHaveLength(3);
    expect(firstReport.compiled).toBe(3);
    expect(firstReport.unsupported).toBe(0);
    expect(firstReport.results.map((entry) => entry.materialId)).toEqual([
      standard.id,
      glass.id,
      custom.id,
    ]);
    expect(firstReport.results.every((entry) => entry.cached === false)).toBe(true);
    expect(firstReport.results.map((entry) => entry.status)).toEqual([
      'compiled',
      'compiled',
      'compiled',
    ]);
    expect(compileAsync).toHaveBeenCalledTimes(3);
    expect(probeRecords[0]).toMatchObject({
      isScene: true,
      hasMesh: true,
      material: native(standard),
      environment: null,
      targetIsScene: true,
    });
    expect(probeRecords[1]?.material).toBe(native(glass));
    expect(probeRecords[2]?.material).toBe(native(custom));

    const firstCall = compileAsync.mock.calls[0] as [ThreeScene, PerspectiveCamera, ThreeScene];
    expect(firstCall[0].isScene).toBe(true);
    expect(firstCall[1]).toBe(rendererCamera);
    expect(firstCall[2]).toBe(rendererScene);
    expect(firstCall[0].children.some((child) => (child as { isMesh?: boolean }).isMesh)).toBe(false);

    const secondReport = await library.compile();
    expect(secondReport.results.every((entry) => entry.cached === true)).toBe(true);
    expect(compileAsync).toHaveBeenCalledTimes(3);

    const single = await library.compile(glass);
    expect(single.results).toEqual([
      expect.objectContaining({ materialId: glass.id, status: 'compiled', cached: true }),
    ]);
    const deduped = await library.compile([glass, glass, standard]);
    expect(deduped.results).toHaveLength(2);
    expect(deduped.compiled).toBe(2);
    expect(await library.compile([])).toEqual({
      backend: 'webgl2',
      results: [],
      compiled: 0,
      unsupported: 0,
    });

    expect(library.snapshot()).toEqual({
      materials: 3,
      builtIn: 2,
      custom: 1,
      cacheHits: 0,
      shaderCache: {
        backend: 'webgl2',
        entries: 3,
        compiled: 3,
        unsupported: 0,
        hits: 6,
      },
    });
  });

  it('rejects with DISPOSED when the library or a custom handle is disposed during compile', async () => {
    let release: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const { library } = makeLibrary({
      compileImpl: async () => {
        await gate;
      },
    });
    const builtIn = library.create({ name: 'Pending built-in', preset: 'metal' });
    const pendingBuiltIn = library.compile(builtIn);
    library.disposeAll();
    release();
    await expectRejects(pendingBuiltIn, 'DISPOSED');
    expect(library.snapshot().shaderCache.entries).toBe(0);

    let releaseCustom: () => void = () => undefined;
    const customGate = new Promise<void>((resolve) => {
      releaseCustom = resolve;
    });
    const second = makeLibrary({
      compileImpl: async () => {
        await customGate;
      },
    });
    const custom = second.library.createCustom(new MeshStandardMaterial(), { name: 'Pending custom' });
    const pendingCustom = second.library.compile(custom);
    second.library.disposeCustom(custom);
    releaseCustom();
    await expectRejects(pendingCustom, 'DISPOSED', 'material');
    expect(second.library.snapshot().shaderCache.entries).toBe(0);

    let releaseEngine: () => void = () => undefined;
    const engineGate = new Promise<void>((resolve) => {
      releaseEngine = resolve;
    });
    let engineDisposed = false;
    const third = makeLibrary({
      disposed: () => engineDisposed,
      compileImpl: async () => {
        await engineGate;
        throw new Error('compile interrupted by disposal');
      },
    });
    const engineHandle = third.library.create({ name: 'Pending engine disposal', preset: 'metal' });
    const pendingEngine = third.library.compile(engineHandle);
    engineDisposed = true;
    releaseEngine();
    await expectRejects(pendingEngine, 'DISPOSED');
    expect(third.library.snapshot().shaderCache.entries).toBe(0);
  });

  it('compiles with a probe scene when no active scene exists', async () => {
    const { library, compileAsync } = makeLibrary({ backend: 'webgpu' });
    const handle = library.create({ name: 'Offline material', preset: 'metal' });
    const report = await library.compile(handle);
    expect(report.backend).toBe('webgpu');
    expect(report.compiled).toBe(1);
    const [probeScene, camera, targetScene] = compileAsync.mock.calls[0] as [
      ThreeScene,
      PerspectiveCamera,
      ThreeScene,
    ];
    expect(probeScene.isScene).toBe(true);
    expect(camera.isCamera).toBe(true);
    expect(targetScene).toBe(probeScene);
    expect(probeScene.environment).toBeNull();
  });

  it('copies the active scene environment onto probe materials', async () => {
    const activeScene = new ThreeScene();
    activeScene.environment = new MeshBasicMaterial() as never;
    const activeCamera = new PerspectiveCamera();
    const seen: { environment: unknown; target: unknown }[] = [];
    const { library } = makeLibrary({
      context: { scene: activeScene, camera: activeCamera },
      compileImpl: async (scene, _camera, targetScene) => {
        seen.push({ environment: (scene as ThreeScene).environment, target: targetScene });
      },
    });
    const handle = library.create({ preset: 'glass' });
    await library.compile(handle);
    expect(seen[0]?.environment).toBe(activeScene.environment);
    expect(seen[0]?.target).toBe(activeScene);
  });

  it('reports precise limits for unsupported custom material classes', async () => {
    const { library, compileAsync } = makeLibrary({ backend: 'webgpu' });
    const shader = new ShaderMaterial({
      vertexShader: 'void main() { gl_Position = vec4(position, 1.0); }',
      fragmentShader: 'void main() { gl_FragColor = vec4(1.0); }',
    });
    const shaderHandle = library.createCustom(shader, { name: 'GLSL' });
    const report = await library.compile(shaderHandle);
    expect(report.compiled).toBe(0);
    expect(report.unsupported).toBe(1);
    expect(compileAsync).not.toHaveBeenCalled();
    const result = report.results[0];
    expect(result).toMatchObject({
      materialId: shaderHandle.id,
      name: 'GLSL',
      type: 'custom',
      backend: 'webgpu',
      status: 'unsupported',
      cached: false,
    });
    expect(result?.limit).toContain('ShaderMaterial');
    expect(result?.limit).toContain('webgpu');
    expect(result?.limit).toContain('TSL NodeMaterial');

    const cached = await library.compile(shaderHandle);
    expect(cached.results[0]).toMatchObject({
      status: 'unsupported',
      cached: true,
      limit: result?.limit,
    });
    expect(compileAsync).not.toHaveBeenCalled();
    expect(library.snapshot().shaderCache).toEqual({
      backend: 'webgpu',
      entries: 1,
      compiled: 0,
      unsupported: 1,
      hits: 1,
    });
  });

  it('throws MATERIAL_COMPILE_FAILED when shader compilation rejects', async () => {
    const { library, compileAsync } = makeLibrary({
      backend: 'webgl2',
      compileImpl: async () => {
        throw new Error('shader compile failed');
      },
    });
    const handle = library.create({ name: 'Broken', preset: 'standard' });
    const error = await expectRejects(library.compile(handle), 'MATERIAL_COMPILE_FAILED', 'material');
    expect(error.message).toContain('Broken');
    expect(error.message).toContain(handle.id);
    expect(error.message).toContain('webgl2');
    expect(error.cause).toBeInstanceOf(Error);
    expect((error.cause as Error).message).toBe('shader compile failed');
    expect(library.snapshot().shaderCache.entries).toBe(0);
    expect(library.snapshot().shaderCache.compiled).toBe(0);

    await expectRejects(library.compile(handle), 'MATERIAL_COMPILE_FAILED', 'material');
    expect(compileAsync).toHaveBeenCalledTimes(2);
  });

  it('rejects invalid compile targets and handles from other libraries', async () => {
    const { library } = makeLibrary();
    const valid = library.create();
    await expectRejects(library.compile({} as never), 'INVALID_OPTION', 'material');
    await expectRejects(library.compile(null as never), 'INVALID_OPTION', 'material');
    await expectRejects(library.compile([valid, {} as never]), 'INVALID_OPTION', 'material');

    const other = makeLibrary();
    const foreign = other.library.create();
    await expectRejects(library.compile(foreign), 'UNKNOWN_MATERIAL', 'material');
    await expectRejects(other.library.compile(valid), 'UNKNOWN_MATERIAL', 'material');
  });

  it('uses a two-argument compile target shape for single handles', async () => {
    const { library, compileAsync } = makeLibrary();
    const handle = library.create({ name: 'Single' });
    const report = await library.compile(handle);
    expect(report.results).toHaveLength(1);
    expect(report.results[0]?.materialId).toBe(handle.id);
    expect(compileAsync).toHaveBeenCalledTimes(1);
  });

  it('recompiles a custom material after needsUpdate invalidates the cache', async () => {
    const { library, compileAsync } = makeLibrary();
    const raw = new MeshStandardMaterial();
    const handle = library.createCustom(raw, { name: 'Mutable custom' });

    const first = await library.compile(handle);
    expect(first.results[0]).toMatchObject({ status: 'compiled', cached: false });
    const second = await library.compile(handle);
    expect(second.results[0]).toMatchObject({ status: 'compiled', cached: true });
    expect(compileAsync).toHaveBeenCalledTimes(1);

    raw.needsUpdate = true;
    const third = await library.compile(handle);
    expect(third.results[0]).toMatchObject({ status: 'compiled', cached: false });
    expect(compileAsync).toHaveBeenCalledTimes(2);
    const fourth = await library.compile(handle);
    expect(fourth.results[0]).toMatchObject({ status: 'compiled', cached: true });
    expect(compileAsync).toHaveBeenCalledTimes(2);
    expect(library.snapshot().shaderCache).toEqual({
      backend: 'webgpu',
      entries: 1,
      compiled: 1,
      unsupported: 0,
      hits: 2,
    });
  });

  it('enforces texture ownership when a texture owner check is supplied', () => {
    const textures = new TextureManager(() => false);
    const foreignTextures = new TextureManager(() => false);
    const owned = textures.create({ type: 'checker', width: 8, height: 8 });
    const foreign = foreignTextures.create({ type: 'checker', width: 8, height: 8 });
    const renderer = { compileAsync: vi.fn() } as unknown as WebGPURenderer;
    const library = new MaterialLibrary(
      renderer,
      'webgpu',
      () => ({ scene: null, camera: null }),
      () => false,
      (texture) => textures.owns(texture),
    );

    const valid = library.create({ map: owned });
    expect(valid.type).toBe('standard');
    expectNexusError(
      () => library.create({ normalMap: foreign }),
      'UNKNOWN_TEXTURE',
      'material.normalMap',
    );
    expect(library.snapshot().materials).toBe(1);
  });
});

describe('MaterialLibrary disposal', () => {
  it('disposes native materials once and locks the library', async () => {
    const { library, setDisposed } = makeLibrary();
    const standard = library.create({ preset: 'standard' });
    expect(library.create({ preset: 'standard' })).toBe(standard);
    const customRaw = new MeshStandardMaterial();
    const custom = library.createCustom(customRaw);
    const glass = library.create({ preset: 'glass' });
    await library.compile();
    await library.compile();
    expect(library.snapshot().cacheHits).toBe(1);
    expect(library.snapshot().shaderCache.hits).toBe(3);
    const standardNative = native(standard) as MeshStandardMaterial;
    const standardDispose = vi.spyOn(standardNative, 'dispose');
    const customDispose = vi.spyOn(customRaw, 'dispose');
    setDisposed(true);

    expectNexusError(() => library.create(), 'DISPOSED');
    expectNexusError(() => library.createCustom(new MeshBasicMaterial()), 'DISPOSED');
    await expectRejects(library.compile(), 'DISPOSED');
    expect(library.snapshot().materials).toBe(3);

    setDisposed(false);
    const errors = library.disposeAll();
    expect(errors).toEqual([]);
    expect(standard.disposed).toBe(true);
    expect(custom.disposed).toBe(true);
    expect(glass.disposed).toBe(true);
    expect(standardDispose).toHaveBeenCalledTimes(1);
    expect(customDispose).toHaveBeenCalledTimes(1);
    expect(library.list()).toEqual([]);
    expect(library.snapshot()).toEqual({
      materials: 0,
      builtIn: 0,
      custom: 0,
      cacheHits: 0,
      shaderCache: {
        backend: 'webgpu',
        entries: 0,
        compiled: 0,
        unsupported: 0,
        hits: 0,
      },
    });
    expect(library.disposeAll()).toEqual([]);
    expect(standardDispose).toHaveBeenCalledTimes(1);
    expectNexusError(() => library.create(), 'DISPOSED');
    await expectRejects(library.compile(), 'DISPOSED');
  });

  it('disposes one custom material handle and rejects invalid targets', () => {
    const { library } = makeLibrary();
    const raw = new MeshStandardMaterial();
    const custom = library.createCustom(raw, { name: 'Paint' });
    const builtIn = library.create({ preset: 'standard' });
    const rawDispose = vi.spyOn(raw, 'dispose');

    expectNexusError(() => library.disposeCustom(builtIn), 'INVALID_OPTION', 'material');
    expectNexusError(() => library.disposeCustom({} as never), 'INVALID_OPTION', 'material');
    const other = makeLibrary();
    const foreign = other.library.createCustom(new MeshStandardMaterial());
    expectNexusError(() => library.disposeCustom(foreign), 'UNKNOWN_MATERIAL', 'material');
    expect(foreign.disposed).toBe(false);

    library.disposeCustom(custom);
    expect(custom.disposed).toBe(true);
    expect(rawDispose).toHaveBeenCalledTimes(1);
    expect(builtIn.disposed).toBe(false);
    expect(library.list()).toEqual([builtIn]);
    expect(library.snapshot()).toMatchObject({ materials: 1, builtIn: 1, custom: 0 });

    library.disposeCustom(custom);
    expect(rawDispose).toHaveBeenCalledTimes(1);

    const foreignOther = makeLibrary();
    const foreignCustom = foreignOther.library.createCustom(new MeshStandardMaterial());
    const foreignBuiltIn = foreignOther.library.create({ preset: 'standard' });
    foreignOther.library.disposeCustom(foreignCustom);
    expect(foreignCustom.disposed).toBe(true);
    expectNexusError(() => library.disposeCustom(foreignCustom), 'UNKNOWN_MATERIAL', 'material');
    expectNexusError(() => library.disposeCustom(foreignBuiltIn), 'INVALID_OPTION', 'material');
    foreignOther.library.disposeAll();
    expectNexusError(() => library.disposeCustom(foreignBuiltIn), 'INVALID_OPTION', 'material');

    const disposedLibrary = makeLibrary();
    const disposable = disposedLibrary.library.createCustom(new MeshStandardMaterial());
    disposedLibrary.setDisposed(true);
    expectNexusError(() => disposedLibrary.library.disposeCustom(disposable), 'DISPOSED');
  });

  it('reports dispose errors and continues disposing other materials', () => {
    const { library } = makeLibrary();
    const brokenRaw = new MeshStandardMaterial();
    brokenRaw.dispose = () => {
      throw new Error('dispose failed');
    };
    const broken = library.createCustom(brokenRaw, { name: 'Broken' });
    const healthy = library.create({ preset: 'standard' });
    const healthyDispose = vi.spyOn(native(healthy) as MeshStandardMaterial, 'dispose');
    const errors = library.disposeAll();
    expect(errors).toHaveLength(1);
    expect(errors[0]).toBeInstanceOf(NexusError);
    expect(errors[0]?.code).toBe('RESOURCE_DISPOSE_FAILED');
    expect(errors[0]?.message).toContain('Broken');
    expect(errors[0]?.hint).toBeTruthy();
    expect(healthyDispose).toHaveBeenCalledTimes(1);
    expect(broken.disposed).toBe(true);
    expect(healthy.disposed).toBe(true);
  });
});

describe('Scene object material integration', () => {
  it('binds library handles, swaps materials, and keeps library ownership', () => {
    const { library } = makeLibrary();
    const scene = new Scene({ name: 'Library scene' }, 1, () => undefined, library);
    const first = scene.objects.add({
      name: 'First',
      geometry: { type: 'box' },
      material: { preset: 'metal' },
    });
    const second = scene.objects.add({
      name: 'Second',
      geometry: { type: 'box' },
      material: { preset: 'metal' },
    });
    const metalHandle = first.material;
    expect(metalHandle).not.toBeNull();
    expect(second.material).toBe(metalHandle);
    expect(metalHandle?.type).toBe('standard');
    expect(metalHandle?.preset).toBe('metal');
    expect(library.snapshot()).toMatchObject({ materials: 1, cacheHits: 1 });

    first.setMaterial({ preset: 'glass' });
    const glassHandle = first.material;
    expect(glassHandle).not.toBeNull();
    expect(glassHandle).not.toBe(metalHandle);
    expect(glassHandle?.type).toBe('physical');
    expect(glassHandle?.preset).toBe('glass');
    expect(library.snapshot().materials).toBe(2);
    expect(metalHandle?.disposed).toBe(false);

    first.setMaterial(metalHandle!);
    expect(first.material).toBe(metalHandle);

    const customRaw = new MeshStandardMaterial({ color: '#123456' });
    const customHandle = library.createCustom(customRaw);
    second.setMaterial(customHandle);
    expect(second.material).toBe(customHandle);
    expect(metalHandle?.disposed).toBe(false);

    const before = first.material;
    expectNexusError(
      () => first.setMaterial({ color: '#ffffff', metalness: 2 }),
      'INVALID_OPTION',
      'object.material.metalness',
    );
    expect(first.material).toBe(before);

    const other = makeLibrary();
    const foreign = other.library.create();
    expectNexusError(
      () => first.setMaterial(foreign),
      'UNKNOWN_MATERIAL',
      'object.material',
    );
    expect(first.material).toBe(before);

    first.dispose();
    expectNexusError(
      () => first.setMaterial(metalHandle!),
      'DISPOSED',
    );
    expect(metalHandle?.disposed).toBe(false);
    expect(customHandle.disposed).toBe(false);

    scene.dispose();
    expect(metalHandle?.disposed).toBe(false);
    library.disposeAll();
    expect(metalHandle?.disposed).toBe(true);
    expect(customHandle.disposed).toBe(true);
  });

  it('rejects raw Three.js materials passed directly as object material options', () => {
    const { library } = makeLibrary();
    const scene = new Scene({}, 1, () => undefined, library);
    expectNexusError(
      () =>
        scene.objects.add({
          geometry: { type: 'box' },
          material: new MeshStandardMaterial() as never,
        }),
      'INVALID_OPTION',
      'object.material',
    );
  });
});

