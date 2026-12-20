import { readFileSync } from 'node:fs';
import {
  LinearFilter,
  LinearMipmapLinearFilter,
  MeshPhysicalMaterial,
  type Texture,
} from 'three';
import { describe, expect, it } from 'vitest';
import { createNexusInstance, type Nexus } from '../../src/Nexus.js';
import type { AssetInspection } from '../../src/assets/types.js';
import { NexusError } from '../../src/core/errors.js';
import type { ResolvedNexusOptions } from '../../src/core/types.js';
import { MaterialHandle } from '../../src/materials/MaterialHandle.js';
import { resolvePerformanceOptions } from '../../src/performance/validation.js';
import { resolvePipelineOptions } from '../../src/pipeline/validation.js';
import type { SceneDocument } from '../../src/scene/document.js';
import { TextureHandle } from '../../src/textures/TextureHandle.js';

const BENCHMARK_GLB = new URL('../../demo/showcase-assets/models/generated/benchmark-technician.glb', import.meta.url);

function benchmarkBytes(): Uint8Array {
  return new Uint8Array(readFileSync(BENCHMARK_GLB));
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

function makeNexus(): Nexus {
  const renderer = {
    setAnimationLoop: async () => undefined,
    dispose: async () => undefined,
    compileAsync: async () => undefined,
    toneMapping: 0,
    toneMappingExposure: 1,
    isWebGPURenderer: true,
    hasFeature: () => false,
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
  return createNexusInstance(renderer as never, options, canvas, 'webgl2', null, { width: 640, height: 360 });
}

async function withFetchBytes<T>(bytes: Uint8Array, run: () => Promise<T>): Promise<T> {
  const original = globalThis.fetch;
  globalThis.fetch = (async () =>
    new Response(bytes as unknown as BodyInit, {
      status: 200,
      headers: { 'content-type': 'model/gltf-binary', 'content-length': String(bytes.byteLength) },
    })) as unknown as typeof fetch;
  try {
    return await run();
  } finally {
    globalThis.fetch = original;
  }
}

function expectCode(fn: () => unknown, code: string): void {
  try {
    fn();
  } catch (error) {
    expect(error).toBeInstanceOf(NexusError);
    expect((error as NexusError).code).toBe(code);
    expect((error as NexusError).hint).toBeTruthy();
    return;
  }
  throw new Error(`Expected ${code}`);
}

function textureBytes(handle: { readonly map: unknown } | unknown, role: 'color' | 'data'): Uint8Array {
  const native = (handle as TextureHandle).getNativeTexture(role);
  return (native.image as { data: Uint8Array }).data;
}

function nativeMaterial(material: unknown): MeshPhysicalMaterial {
  return (material as MaterialHandle).nativeMaterial as MeshPhysicalMaterial;
}

describe('texture settings and surface variants', () => {
  it('configures UV rotation, anisotropy, and mipmaps on procedural textures', () => {
    const nx = makeNexus();
    const texture = nx.textures.create({
      type: 'noise',
      name: 'Configured noise',
      width: 32,
      height: 32,
      rotation: 30,
      anisotropy: 8,
      generateMipmaps: false,
    });
    expect(texture.settings.rotation).toBe(30);
    expect(texture.settings.anisotropy).toBe(8);
    expect(texture.settings.generateMipmaps).toBe(false);
    const view = (texture as TextureHandle).getNativeTexture('color') as Texture;
    expect(view.rotation).toBeCloseTo(Math.PI / 6, 5);
    expect(view.center.x).toBe(0.5);
    expect(view.anisotropy).toBe(8);
    expect(view.generateMipmaps).toBe(false);
    expect(view.minFilter).toBe(LinearFilter);

    texture.configure({ rotation: -45, repeat: [2, 3], anisotropy: 4, generateMipmaps: true });
    expect(texture.settings.rotation).toBe(-45);
    expect(texture.settings.repeat).toEqual([2, 3]);
    expect(texture.settings.anisotropy).toBe(4);
    expect(view.rotation).toBeCloseTo(-Math.PI / 4, 5);
    expect(view.generateMipmaps).toBe(true);
    expect(view.minFilter).toBe(LinearMipmapLinearFilter);

    expectCode(() => texture.configure({ anisotropy: 99 }), 'INVALID_OPTION');
    expectCode(() => texture.configure({ rotation: Number.NaN }), 'INVALID_OPTION');
    texture.dispose();
    expectCode(() => texture.configure({ repeat: [1, 1] }), 'DISPOSED');
    nx.dispose();
  });

  it('generates distinct surface variants, honors grain direction, and scales with quality', async () => {
    const nx = makeNexus();
    const scene = nx.scenes.create({ name: 'Surface test' });
    const walnut = nx.textures.createSurface({ type: 'wood', variant: 'walnut', width: 64, height: 64, seed: 4 });
    const oak = nx.textures.createSurface({ type: 'wood', variant: 'oak', width: 64, height: 64, seed: 4 });
    expect(walnut.width).toBe(64);
    expect([...textureBytes(walnut.map, 'color')]).not.toEqual([...textureBytes(oak.map, 'color')]);
    const horizontal = nx.textures.createSurface({ type: 'wood', variant: 'oak', direction: 'horizontal', width: 64, height: 64, seed: 4 });
    expect([...textureBytes(horizontal.map, 'color')]).not.toEqual([...textureBytes(oak.map, 'color')]);
    const leather = nx.materials.createLayered({ surface: 'fabric', variant: 'leather', size: 64, name: 'Leather test' });
    expect(nativeMaterial(leather).map).toBeTruthy();
    expectCode(
      () => nx.textures.createSurface({ type: 'wood', variant: 'chrome' }),
      'INVALID_OPTION',
    );
    expectCode(
      () => nx.materials.createLayered({ surface: 'metal', direction: 'diagonal' as never }),
      'INVALID_OPTION',
    );

    const low = nx.quality.applyProfile('low', { scene });
    expect(low.textureScale).toBe(0.25);
    const scaled = nx.textures.createSurface({ type: 'metal', variant: 'brushed', width: 128, height: 128 });
    expect(scaled.width).toBe(32);
    expect(scaled.map.width).toBe(32);
    const high = nx.quality.applyProfile('high', { scene });
    expect(high.textureScale).toBe(1);
    const full = nx.textures.createSurface({ type: 'metal', variant: 'brushed', width: 128, height: 128 });
    expect(full.width).toBe(128);

    walnut.dispose();
    oak.dispose();
    horizontal.dispose();
    scaled.dispose();
    full.dispose();
    await nx.dispose();
  });
});

describe('professional PBR material pipeline', () => {
  it('applies bump, clearcoat, sheen, specular, iridescence, and anisotropy maps', () => {
    const nx = makeNexus();
    const map = () => nx.textures.create({ type: 'noise', width: 16, height: 16 });
    const bump = map();
    const material = nx.materials.create({
      name: 'Full physical',
      type: 'physical',
      color: '#8a6a4a',
      bumpMap: bump,
      bumpScale: 0.35,
      clearcoat: 0.7,
      clearcoatMap: map(),
      clearcoatRoughness: 0.18,
      clearcoatRoughnessMap: map(),
      clearcoatNormalMap: map(),
      clearcoatNormalScale: [0.6, 0.4],
      sheen: 0.4,
      sheenColor: '#ffd6b0',
      sheenColorMap: map(),
      sheenRoughnessMap: map(),
      specularIntensity: 0.8,
      specularIntensityMap: map(),
      specularColorMap: map(),
      iridescence: 0.5,
      iridescenceMap: map(),
      iridescenceThicknessMap: map(),
      anisotropy: 0.65,
      anisotropyMap: map(),
      anisotropyRotation: 45,
    });
    const native = nativeMaterial(material);
    expect(native.bumpMap).toBe((bump as TextureHandle).getNativeTexture('data'));
    expect(native.bumpMap).not.toBe((bump as TextureHandle).getNativeTexture('color'));
    expect(native.bumpScale).toBeCloseTo(0.35, 6);
    expect(native.clearcoatMap).toBeTruthy();
    expect(native.clearcoatRoughnessMap).toBeTruthy();
    expect(native.clearcoatNormalMap).toBeTruthy();
    expect(native.clearcoatNormalScale.x).toBeCloseTo(0.6, 5);
    expect(native.clearcoatNormalScale.y).toBeCloseTo(0.4, 5);
    expect(native.sheenColorMap).toBeTruthy();
    expect(native.sheenRoughnessMap).toBeTruthy();
    expect(native.specularIntensityMap).toBeTruthy();
    expect(native.specularColorMap).toBeTruthy();
    expect(native.iridescenceMap).toBeTruthy();
    expect(native.iridescenceThicknessMap).toBeTruthy();
    expect(native.anisotropyMap).toBeTruthy();
    expect(native.anisotropyRotation).toBeCloseTo(Math.PI / 4, 5);
    expect(native.anisotropy).toBeCloseTo(0.65, 5);
    expect(material.type).toBe('physical');
    nx.dispose();
  });

  it('round-trips texture settings and new physical material slots through scene documents', async () => {
    const nx = makeNexus();
    const scene = nx.scenes.create({ name: 'Serialization test' });
    const bump = nx.textures.create({ type: 'noise', name: 'Bump map', width: 16, height: 16, rotation: 22, anisotropy: 4, generateMipmaps: false });
    const clearcoat = nx.textures.create({ type: 'gradient', name: 'Clearcoat map', width: 16, height: 16 });
    const anisotropy = nx.textures.create({ type: 'checker', name: 'Anisotropy map', width: 16, height: 16, rotation: -15 });
    const material = nx.materials.create({
      name: 'Serialized varnish',
      type: 'physical',
      color: '#a07850',
      bumpMap: bump,
      bumpScale: 0.25,
      clearcoat: 0.6,
      clearcoatMap: clearcoat,
      anisotropy: 0.4,
      anisotropyMap: anisotropy,
      anisotropyRotation: 30,
    });
    scene.objects.add({ name: 'Varnished block', geometry: { type: 'box', width: 1, height: 1, depth: 1 }, material, position: [0, 0.5, 0] });
    const document: SceneDocument = scene.serialize();
    const materialDoc = document.resources.materials.find((entry) => entry.name === 'Serialized varnish');
    expect(materialDoc).toBeDefined();
    expect(materialDoc!.textures['bumpMap']).toBeDefined();
    expect(materialDoc!.textures['clearcoatMap']).toBeDefined();
    expect(materialDoc!.textures['anisotropyMap']).toBeDefined();
    const bumpDoc = document.resources.textures.find((entry) => entry.name === 'Bump map');
    expect(bumpDoc?.rotation).toBe(22);
    expect(bumpDoc?.anisotropy).toBe(4);
    expect(bumpDoc?.generateMipmaps).toBe(false);
    const restored = await nx.scenes.deserialize(document);
    const second: SceneDocument = restored.serialize();
    const materialDoc2 = second.resources.materials.find((entry) => entry.name === 'Serialized varnish');
    expect(materialDoc2?.textures).toEqual(materialDoc!.textures);
    const bumpDoc2 = second.resources.textures.find((entry) => entry.name === 'Bump map');
    expect(bumpDoc2?.rotation).toBe(22);
    expect(bumpDoc2?.anisotropy).toBe(4);
    expect(bumpDoc2?.generateMipmaps).toBe(false);
    expect(nx.scenes.validate(document).valid).toBe(true);
    nx.dispose();
  });
});

describe('asset inspection, warnings, and imported character workflow', () => {
  it('loads the skinned benchmark GLB with morph targets, tangents, colors, and clips', async () => {
    const nx = makeNexus();
    const scene = nx.scenes.create({ name: 'Asset test' });
    const asset = await withFetchBytes(benchmarkBytes(), () => nx.assets.load('/benchmark-technician.glb'));
    expect(asset.format).toBe('glb');
    expect(asset.warnings).toEqual([]);
    expect(asset.stats.animations).toBe(4);
    expect(asset.animationNames).toEqual(['Idle', 'Walk', 'Run', 'Wave']);
    const inspection: AssetInspection = nx.assets.inspect(asset);
    expect(inspection.extensionsUsed).toEqual(expect.arrayContaining(['KHR_materials_clearcoat', 'KHR_materials_specular']));
    expect(inspection.unsupportedExtensions).toEqual([]);
    expect(inspection.morphTargets).toBe(2);
    expect(inspection.vertexColors).toBe(true);
    expect(inspection.tangents).toBe(true);
    expect(inspection.uvSets).toBe(1);
    expect(inspection.warnings).toEqual([]);
    expect(inspection.meshes.length).toBeGreaterThanOrEqual(1);
    expect(inspection.meshes.some((mesh) => mesh.morphTargets >= 2)).toBe(true);

    const instance = asset.instantiate({ scene, name: 'Inspect instance', position: [0, 0, 0] });
    const targets = instance.morphTargets;
    expect(targets.map((entry) => entry.target)).toEqual(expect.arrayContaining(['browRaise', 'jawOpen']));
    const first = targets[0]!;
    instance.setMorphTarget(first.mesh, first.target, 0.75);
    expect(instance.morphTargets.find((entry) => entry.mesh === first.mesh && entry.target === first.target)?.weight).toBeCloseTo(0.75, 5);
    expectCode(() => instance.setMorphTarget('missing-mesh', 'jawOpen', 0.5), 'INVALID_OPTION');
    instance.dispose();
    asset.dispose();
    await nx.dispose();
  });

  it('reports warnings for unsupported glTF extensions instead of dropping them silently', async () => {
    const nx = makeNexus();
    const glb = makeGlb({
      asset: { version: '2.0' },
      extensionsUsed: ['KHR_materials_madeup', 'KHR_lights_punctual'],
      scene: 0,
      scenes: [{ nodes: [] }],
      nodes: [],
      materials: [{ name: 'Mystery', extensions: { KHR_materials_madeup: {} } }],
    });
    const asset = await withFetchBytes(glb, () => nx.assets.load('/warnings.glb'));
    expect(asset.warnings.map((warning) => warning.code)).toContain('unsupported-extension');
    expect(asset.warnings.map((warning) => warning.extension)).toContain('KHR_materials_madeup');
    expect(asset.warnings.map((warning) => warning.message).join(' ')).toContain('KHR_materials_madeup');
    const inspection = nx.assets.inspect(asset);
    expect(inspection.extensionsUsed).toContain('KHR_materials_madeup');
    expect(inspection.unsupportedExtensions).toContain('KHR_materials_madeup');
    nx.library.register({
      id: 'custom/warned',
      name: 'Warned asset',
      kind: 'model',
      category: 'props',
      description: 'Asset with unsupported glTF extensions for validation testing.',
      source: { asset },
    });
    const warned = nx.library.validate('custom/warned');
    expect(warned.issues.some((issue) => issue.code === 'asset-import-warning' && issue.severity === 'warning')).toBe(true);
    expect(warned.issues.find((issue) => issue.code === 'asset-import-warning')?.message).toContain('KHR_materials_madeup');
    nx.library.unregister('custom/warned');
    asset.dispose();
    await nx.dispose();
  });

  it('runs clips, layers, additive motion, state machines, look-at, IK, morphs, and scene disposal', async () => {
    const nx = makeNexus();
    const scene = nx.scenes.create({ name: 'Imported character test' });
    const bytes = benchmarkBytes();
    const asset = await withFetchBytes(bytes, () => nx.assets.load('/technician.glb'));
    const character = nx.characters.importAsset({
      scene,
      asset,
      name: 'Imported tech',
      placement: { position: [2, 0, -1], rotation: [0, 30, 0] },
      rootMotionBone: 'Hips',
      animation: 'Wave',
    });
    expect(character.stats.bones).toBe(19);
    expect(character.stats.skinnedMeshes).toBeGreaterThanOrEqual(1);
    expect(character.stats.clips).toBe(4);
    expect(character.stats.morphTargets).toBe(2);
    expect(character.stats.uvSets).toBe(1);
    expect(character.stats.vertexColors).toBe(true);
    expect(character.stats.tangents).toBe(true);
    expect(character.clipNames).toEqual(['Idle', 'Walk', 'Run', 'Wave']);
    expect(character.morphTargets.length).toBe(2);
    expect(nx.characters.listImported().map((entry) => entry.id)).toEqual([character.id]);
    expect(nx.characters.snapshot().importedCharacters).toBe(1);

    character.play('Walk', { fadeSeconds: 0 });
    character.update(0.1);
    let snapshot = character.snapshot();
    expect(snapshot.clip).toBe('Walk');
    expect(snapshot.position).toEqual([2, 0, -1]);
    character.setTime(0.5);
    snapshot = character.snapshot();
    expect(snapshot.clip).toBe('Walk');
    expect(snapshot.time).toBeCloseTo(0.5, 2);
    character.pause();
    const pausedTime = snapshot.time;
    character.update(0.4);
    expect(character.snapshot().time).toBeCloseTo(pausedTime, 4);
    character.resume();
    character.update(0.2);
    expect(character.snapshot().time).toBeGreaterThan(pausedTime);
    character.setSpeed(2);
    expect(character.snapshot().speed).toBe(2);

    character.setLayer('upper', 'Wave', { weight: 0.5, fadeSeconds: 0 });
    expect(character.snapshot().layers['upper']?.clip).toBe('Wave');
    expect(character.snapshot().layers['upper']?.weight).toBeCloseTo(0.5, 4);
    character.setAdditive('Idle', 0.25);
    expect(character.snapshot().additiveLayers.length).toBe(1);
    character.setLayer('upper', null);
    expect(Object.keys(character.snapshot().layers)).not.toContain('upper');

    // Named layers own independent actions even when they use the same clip.
    character.play('Idle', { fadeSeconds: 0 });
    character.setLayer('left', 'Run', { weight: 0.4, fadeSeconds: 0 });
    character.setLayer('right', 'Run', { weight: 0.6, fadeSeconds: 0 });
    character.setLayer('left', null);
    snapshot = character.snapshot();
    expect(snapshot.layers['left']).toBeUndefined();
    expect(snapshot.layers['right']?.clip).toBe('Run');
    expect(snapshot.layers['right']?.weight).toBeCloseTo(0.6, 4);
    expectCode(() => character.setLayer('conflict', 'Idle', { fadeSeconds: 0 }), 'INVALID_OPTION');
    expect(character.snapshot().layers['conflict']).toBeUndefined();
    character.play('Run', { fadeSeconds: 0 });
    expect(character.snapshot().clip).toBe('Run');
    character.setLayer('right', null);
    expect(character.snapshot().clip).toBe('Run');
    character.update(0.05);

    character.setStateMachine({
      initial: 'idle',
      states: { idle: { clip: 'Idle' }, walk: { clip: 'Walk' }, wave: { clip: 'Wave', loop: 'once' } },
      transitions: [
        { from: 'idle', to: 'walk', trigger: 'move', durationSeconds: 0.1 },
        { from: '*', to: 'idle', trigger: 'stop' },
      ],
    });
    expect(character.snapshot().machineState).toBe('idle');
    expect(character.trigger('move')).toBe('walk');
    expect(character.snapshot().machineState).toBe('walk');
    expect(character.snapshot().clip).toBe('Walk');
    character.setState('wave');
    expect(character.snapshot().clip).toBe('Wave');
    expect(character.trigger('unknown')).toBeNull();

    const boneNames: string[] = [];
    character.object.traverse((object) => {
      if ((object as { isBone?: boolean }).isBone === true) boneNames.push(object.name);
    });
    const lowerArmBone = boneNames.find((name) => name.toLowerCase().includes('lowerarm') && name.toLowerCase().includes('l')) ?? boneNames[0]!;
    character.setLookAt([0, 1.6, 2], { joint: 'Head', weight: 0.8, maxAngle: 40 });
    character.setIk([{ joint: lowerArmBone, target: [0.3, 1.15, 0.35], weight: 0.75 }]);
    character.update(0.016);
    snapshot = character.snapshot();
    expect(snapshot.hasLookAt).toBe(true);
    expect(snapshot.ikTargets).toBe(1);
    character.setLookAt(null);
    character.setIk([]);
    snapshot = character.snapshot();
    expect(snapshot.hasLookAt).toBe(false);
    expect(snapshot.ikTargets).toBe(0);

    const target = character.morphTargets[0]!;
    character.setMorphTarget(target.mesh, target.target, 0.6);
    expect(character.snapshot().morphTargets.find((entry) => entry.target === target.target)?.weight).toBeCloseTo(0.6, 4);

    character.setRootMotionBone('Hips');
    expect(character.snapshot().rootMotionBone).toBe('Hips');
    character.consumeRootMotion();
    expect(character.snapshot().rootMotion).toEqual([0, 0, 0]);
    character.play('Walk', { fadeSeconds: 0 });
    character.setTime(0.8);
    expect(character.snapshot().time).toBeCloseTo(0.8, 2);
    expect(character.snapshot().rootMotion).toEqual([0, 0, 0]);
    character.update(0.12);
    const motion = character.consumeRootMotion();
    expect(Math.hypot(motion[0], motion[1], motion[2])).toBeGreaterThan(0);
    expect(character.snapshot().rootMotion).toEqual([0, 0, 0]);

    expectCode(() => nx.characters.importAsset({ scene, asset: null as never }), 'INVALID_OPTION');
    character.dispose();
    expect(character.disposed).toBe(true);
    expect(nx.characters.listImported().length).toBe(0);
    expectCode(() => character.play('Idle'), 'DISPOSED');

    // Scene disposal must release imported character handles.
    const second = nx.characters.importAsset({ scene, asset, name: 'Scene disposed tech' });
    expect(second.disposed).toBe(false);
    scene.dispose();
    expect(second.disposed).toBe(true);
    expect(nx.characters.listImported().length).toBe(0);
    asset.dispose();
    await nx.dispose();
  });
});

describe('premium asset library workflow', () => {
  it('registers, validates, replaces, unregisters, instantiates, and traces dependencies', async () => {
    const nx = makeNexus();
    const scene = nx.scenes.create({ name: 'Library test' });
    expect(nx.library.list({ kind: 'creature' }).map((entry) => entry.id)).toEqual([
      'creature/hollow-stalker',
      'creature/mire-crawler',
    ]);
    expect(nx.library.categories()).toContain('furniture');
    expect(nx.library.tags()).toContain('wood');
    const deskReport = nx.library.validate('model/desk');
    expect(deskReport.valid).toBe(true);
    expect(deskReport.issues.filter((issue) => issue.severity === 'error')).toEqual([]);
    const deps = nx.library.dependencies('model/desk');
    expect(deps.length).toBeGreaterThan(0);
    expect(deps.every((entry) => entry.kind === 'capability')).toBe(true);
    const recursive = nx.library.dependencies('environment/laboratory', { recursive: true });
    expect(recursive.some((entry) => entry.kind === 'entry' && entry.exists)).toBe(true);
    expect(recursive.some((entry) => entry.dependency === 'model/door')).toBe(true);

    expectCode(
      () => nx.library.register({ id: 'Bad Id', name: 'Bad', kind: 'model', source: { url: '/x.glb' } }),
      'INVALID_OPTION',
    );
    expectCode(
      () => nx.library.register({ id: 'custom/empty', name: 'Empty', kind: 'model', source: {} as never }),
      'INVALID_OPTION',
    );
    expectCode(() => nx.library.unregister('model/desk'), 'INVALID_OPTION');

    const remote = nx.library.register({
      id: 'custom/remote-tech',
      name: 'Remote technician',
      kind: 'character',
      category: 'characters',
      tags: ['Imported', 'Character'],
      version: '1.0.0',
      source: { url: '/remote-tech.glb', format: 'glb' },
      metadata: { generator: 'unit-test' },
      license: 'CC0-1.0',
    });
    expect(remote.source).toBe('url');
    expect(remote.tags).toEqual(['imported', 'character']);
    expect(remote.license).toBe('CC0-1.0');
    expect(remote.metadata['generator']).toBe('unit-test');

    // Returned entries are copies and custom ids resolve as entry dependencies.
    const listed = nx.library.list({ query: 'remote technician' })[0]!;
    (listed.tags as string[]).push('mutated');
    (listed.metadata as Record<string, unknown>)['generator'] = 'mutated';
    const fetched = nx.library.get('custom/remote-tech');
    expect(fetched.tags).not.toContain('mutated');
    expect(fetched.metadata['generator']).toBe('unit-test');
    nx.library.register({
      id: 'custom/remote-rig',
      name: 'Remote rig wrapper',
      kind: 'model',
      source: { url: '/remote-rig.glb' },
      dependencies: ['custom/remote-tech'],
    });
    const wrapperReport = nx.library.validate('custom/remote-rig');
    expect(wrapperReport.issues.map((issue) => issue.code)).not.toContain('unknown-dependency-format');
    const wrapperDeps = nx.library.dependencies('custom/remote-rig');
    expect(wrapperDeps).toEqual([
      { entryId: 'custom/remote-rig', dependency: 'custom/remote-tech', kind: 'entry', targetEntryId: 'custom/remote-tech', exists: true },
    ]);
    nx.library.unregister('custom/remote-rig');

    const pending = nx.library.validate('custom/remote-tech');
    expect(pending.valid).toBe(true);
    expect(pending.issues.some((issue) => issue.code === 'source-unverified')).toBe(true);
    expectCode(() => nx.library.build('custom/remote-tech', { scene }), 'INVALID_OPTION');

    const bytes = benchmarkBytes();
    const remoteInstance = await withFetchBytes(bytes, () => nx.library.instantiate('custom/remote-tech', { scene, position: [0, 0, 0] }));
    expect(remoteInstance.entryId).toBe('custom/remote-tech');
    expect(remoteInstance.asset.disposed).toBe(false);
    remoteInstance.asset.dispose();
    await nx.dispose();
  });

  it('validates live assets, supports replacement, and keeps URL entries loadable', async () => {
    const nx = makeNexus();
    const scene = nx.scenes.create({ name: 'Library live test' });
    const bytes = benchmarkBytes();
    const asset = await withFetchBytes(bytes, () => nx.assets.load('/live-tech.glb'));
    const entry = nx.library.register({
      id: 'custom/live-tech',
      name: 'Live technician',
      kind: 'character',
      category: 'characters',
      description: 'Imported skinned technician registered from a live asset handle for validation.',
      tags: ['Imported', 'Character'],
      version: '1.0.0',
      source: { asset },
      dependencies: ['animation:external'],
      preview: '/previews/live-tech.png',
      metadata: { region: 'benchmark' },
      license: 'CC0-1.0',
    });
    expect(entry.source).toBe('asset');
    expect(entry.preview).toBe('/previews/live-tech.png');
    expect(entry.dependencies).toEqual(['animation:external']);
    const report = nx.library.validate('custom/live-tech');
    expect(report.valid).toBe(true);
    expect(report.asset).not.toBeNull();
    expect(report.inspection?.extensionsUsed).toContain('KHR_materials_clearcoat');
    expect(report.score).toBe(100);
    expect(nx.library.list({ tag: 'imported', kind: 'character' }).map((item) => item.id)).toContain('custom/live-tech');

    expectCode(
      () => nx.library.register({ id: 'custom/live-tech', name: 'Duplicate', kind: 'character', source: { asset } }),
      'INVALID_OPTION',
    );

    const built = nx.library.build('custom/live-tech', { scene, position: [1, 0, 0], rotation: [0, 45, 0], variant: undefined });
    expect(built.kind).toBe('character');
    expect(built.asset.disposed).toBe(false);
    expect(entry.variants).toEqual([]);
    expectCode(() => nx.library.build('custom/live-tech', { scene, variant: 'walk' }), 'INVALID_OPTION');
    built.asset.dispose();

    const updated = nx.library.replace('custom/live-tech', {
      version: '1.1.0',
      tags: ['imported', 'character', 'benchmark'],
      metadata: { region: 'benchmark', revision: 2 },
      preview: null,
      dependencies: ['model/desk', 'animation:external'],
    });
    expect(updated.version).toBe('1.1.0');
    expect(updated.preview).toBeNull();
    expect(updated.metadata['revision']).toBe(2);
    const dependencyRows = nx.library.dependencies('custom/live-tech');
    expect(dependencyRows).toEqual([
      { entryId: 'custom/live-tech', dependency: 'model/desk', kind: 'entry', targetEntryId: 'model/desk', exists: true },
      { entryId: 'custom/live-tech', dependency: 'animation:external', kind: 'capability', targetEntryId: null, exists: true },
    ]);

    // Built-in entries can be replaced but not removed.
    const builtin = nx.library.get('model/desk');
    const replacedBuiltin = nx.library.replace('model/desk', { version: '1.0.1', tags: [...builtin.tags, 'verified'] });
    expect(replacedBuiltin.version).toBe('1.0.1');
    expect(replacedBuiltin.tags).toContain('verified');
    expect(replacedBuiltin.source).toBe('builtin');
    nx.library.replace('model/desk', { version: '1.0.0', tags: builtin.tags });
    expectCode(() => nx.library.unregister('model/desk'), 'INVALID_OPTION');

    // A replaced URL source makes the entry loadable without a live asset handle.
    nx.library.replace('model/desk', { source: { url: '/benchmark-technician.glb', format: 'glb' } });
    expect(nx.library.get('model/desk').source).toBe('url');
    const loaded = await withFetchBytes(bytes, () => nx.library.instantiate('model/desk', { scene }));
    expect(loaded.kind).toBe('model');
    loaded.asset.dispose();
    nx.library.replace('model/desk', { source: { asset } });

    // Disposed source assets are reported as validation errors.
    nx.library.unregister('custom/live-tech');
    asset.dispose();
    expectCode(() => nx.library.get('custom/live-tech'), 'INVALID_OPTION');
    expect(nx.library.validate('model/desk').issues.some((issue) => issue.code === 'disposed-source')).toBe(true);
    nx.library.replace('model/desk', { source: { url: '/fallback.glb' } });
    await nx.dispose();
    expectCode(
      () => nx.library.register({ id: 'custom/late', name: 'Late', kind: 'model', source: { url: '/late.glb' } }),
      'DISPOSED',
    );
  });
});

describe('quality profiles and decal resolution', () => {
  it('lists five profiles and applies shadow, texture, LOD, and animation settings', async () => {
    const nx = makeNexus();
    const scene = nx.scenes.create({ name: 'Profile test' });
    const near = scene.objects.add({ name: 'LOD near', geometry: { type: 'box' }, position: [0, 0.5, 0] });
    const far = scene.objects.add({ name: 'LOD far', geometry: { type: 'box' }, position: [0, 0.5, -6] });
    const lod = scene.lods.add({
      name: 'Profile LOD',
      levels: [
        { distance: 4, object: near },
        { distance: 100, object: far },
      ],
    });
    scene.lights.add({
      type: 'directional',
      name: 'Profile sun',
      intensity: 2,
      position: [3, 5, 4],
      castShadow: true,
      shadowMapSize: 1024,
    });
    const secondScene = nx.scenes.create({ name: 'Second profile test' });
    nx.scenes.setActive(scene);
    secondScene.lights.add({
      type: 'directional',
      name: 'Second sun',
      intensity: 2,
      position: [3, 5, 4],
      castShadow: true,
      shadowMapSize: 1024,
    });

    const profiles = nx.quality.profiles();
    expect(profiles.map((profile) => profile.profile)).toEqual(['low', 'medium', 'high', 'ultra', 'cinematic']);
    expect(profiles.map((profile) => profile.shadowMapSize)).toEqual([512, 1024, 2048, 4096, 4096]);
    expect(profiles.map((profile) => profile.textureScale)).toEqual([0.25, 0.5, 1, 1, 1]);
    expect(profiles.find((profile) => profile.profile === 'low')?.animationInterval).toBeGreaterThan(0);
    expect(profiles.find((profile) => profile.profile === 'high')?.animationInterval).toBe(0);

    const lowReport = nx.quality.applyProfile('low', { scene });
    expect(lowReport.profile).toBe('low');
    expect(lowReport.pipelineQuality).toBe('low');
    expect(lowReport.lightsUpdated).toBe(1);
    expect(lowReport.lodsUpdated).toBe(1);
    expect(lowReport.lodDistanceScale).toBe(1.5);
    expect(lowReport.textureScale).toBe(0.25);
    expect(scene.serialize().lights.find((light) => light.name === 'Profile sun')?.shadowMapSize).toBe(512);
    expect(lod.snapshot().distanceScale).toBe(1.5);
    expect(secondScene.serialize().lights.find((light) => light.name === 'Second sun')?.shadowMapSize).toBe(1024);

    const ultraReport = nx.quality.applyProfile('ultra', { scene });
    expect(ultraReport.pipelineQuality).toBe('ultra');
    expect(ultraReport.lightsUpdated).toBe(1);
    expect(scene.serialize().lights.find((light) => light.name === 'Profile sun')?.shadowMapSize).toBe(4096);
    expect(lod.snapshot().distanceScale).toBe(0.85);
    expect(secondScene.serialize().lights.find((light) => light.name === 'Second sun')?.shadowMapSize).toBe(1024);
    const allHigh = nx.quality.applyProfile('high');
    expect(allHigh.lightsUpdated).toBe(2);
    expect(allHigh.sceneId).toBe(scene.id);
    expect(scene.serialize().lights.find((light) => light.name === 'Profile sun')?.shadowMapSize).toBe(2048);
    expect(secondScene.serialize().lights.find((light) => light.name === 'Second sun')?.shadowMapSize).toBe(2048);
    expect(nx.quality.applyProfile('cinematic', { scene, shadows: false }).lightsUpdated).toBe(0);
    expect(nx.quality.applyProfile('medium', { scene, lods: false }).lodsUpdated).toBe(0);
    expectCode(() => nx.quality.applyProfile('insane' as never), 'INVALID_OPTION');
    expectCode(() => nx.quality.applyProfile('low', { scene: 'scene' as never }), 'INVALID_OPTION');
    await nx.dispose();
  });

  it('accepts higher-resolution procedural decal textures and rejects invalid sizes', async () => {
    const nx = makeNexus();
    const scene = nx.scenes.create({ name: 'Decal resolution test' });
    const builder = nx.modeling.create({ name: 'Decal block source', quality: 'high' });
    builder.add({ shape: 'roundedBox', width: 1, height: 1, depth: 1, radius: 0.04, segments: 2, position: [0, 0.5, 0] });
    const template = builder.build();
    const block = template.instantiate({ scene, name: 'Decal block' });
    const decal = nx.decals.add({
      scene,
      target: block,
      design: 'label',
      text: 'HIGH RES',
      position: [0, 0.5, 0.5],
      normal: [0, 0, 1],
      size: [0.5, 0.25],
      depth: 0.15,
      resolution: 256,
    });
    expect(decal.design).toBe('label');
    expect(nx.decals.snapshot().textures).toBe(1);
    expect(decal.triangles).toBeGreaterThan(0);
    expectCode(
      () => nx.decals.add({ scene, target: block, design: 'stain', position: [0, 0.5, 0.5], normal: [0, 0, 1], resolution: 64 as never }),
      'INVALID_OPTION',
    );
    decal.dispose();
    expect(nx.decals.snapshot().decals).toBe(0);
    block.dispose();
    template.dispose();
    await nx.dispose();
  });
});
