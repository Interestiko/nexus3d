import type { WebGPURenderer } from 'three/webgpu';
import { BoxGeometry, Group, Mesh, MeshStandardMaterial } from 'three';
import type { MeshStandardMaterial as StandardMaterial } from 'three';
import { describe, expect, it, vi } from 'vitest';
import { NexusError } from '../../src/core/errors.js';
import { DecalManager } from '../../src/decals/DecalManager.js';
import { DECAL_TEXTURE_SIZE, generateDecalData, normalizeDecalText } from '../../src/decals/proceduralDecals.js';
import type { DecalDesign } from '../../src/decals/types.js';
import { MaterialLibrary } from '../../src/materials/MaterialLibrary.js';
import { SceneManager } from '../../src/scene/SceneManager.js';
import { TextureManager } from '../../src/textures/TextureManager.js';

function makeEnv() {
  let engineDisposed = false;
  const renderer = { compileAsync: vi.fn(async () => undefined) } as unknown as WebGPURenderer;
  const textures = new TextureManager(() => engineDisposed);
  const materials = new MaterialLibrary(
    renderer,
    'webgpu',
    () => ({ scene: null, camera: null }),
    () => engineDisposed,
    (texture) => textures.owns(texture),
    null,
    null,
    (surfaceOptions) => textures.createSurface(surfaceOptions),
  );
  const scenes = new SceneManager(() => 16 / 9, () => engineDisposed, materials);
  const scene = scenes.create({ name: 'Decal test scene' });
  const decals = new DecalManager({
    isEngineDisposed: () => engineDisposed,
    resolveScene: (value) => scenes.resolveScene(value),
    textures,
  });
  const target = new Group();
  target.name = 'Test target';
  const box = new Mesh(new BoxGeometry(1, 1, 1), new MeshStandardMaterial({ name: 'Target paint' }));
  box.name = 'Box';
  target.add(box);
  // The scene handle exposes its native scene only internally; tests attach the target through it.
  (scene as unknown as { nativeScene: Group }).nativeScene.add(target);
  return { textures, materials, scenes, scene, decals, target, targetHandle: { object: target }, box };
}

function expectNexusError(fn: () => unknown, code: string, path?: string): NexusError {
  try {
    fn();
  } catch (error) {
    expect(error).toBeInstanceOf(NexusError);
    const nexusError = error as NexusError;
    expect(nexusError.code).toBe(code);
    if (path !== undefined) expect(nexusError.path).toBe(path);
    return nexusError;
  }
  throw new Error(`Expected a ${code} error.`);
}

describe('procedural decal textures', () => {
  it('generates deterministic RGBA data for every design', () => {
    const designs: readonly DecalDesign[] = [
      'stain',
      'scratch',
      'rust',
      'dirt',
      'fingerprint',
      'paint-chips',
      'label',
      'warning',
      'text',
    ];
    for (const design of designs) {
      const first = generateDecalData({ design, text: 'LAB 4', seed: 7 });
      const second = generateDecalData({ design, text: 'LAB 4', seed: 7 });
      expect(first.width).toBe(DECAL_TEXTURE_SIZE);
      expect(first.height).toBe(DECAL_TEXTURE_SIZE);
      expect(first.data.length).toBe(DECAL_TEXTURE_SIZE * DECAL_TEXTURE_SIZE * 4);
      expect([...first.data]).toEqual([...second.data]);
      expect(first.data.some((value) => value > 0)).toBe(true);
    }
  });

  it('varies seeded designs and draws opaque designs with transparent borders', () => {
    const a = generateDecalData({ design: 'stain', text: '', seed: 1 });
    const b = generateDecalData({ design: 'stain', text: '', seed: 2 });
    expect([...a.data]).not.toEqual([...b.data]);
    const warning = generateDecalData({ design: 'warning', text: '', seed: 1 });
    const alphaAt = (x: number, y: number): number => warning.data[(y * DECAL_TEXTURE_SIZE + x) * 4 + 3] ?? 0;
    expect(alphaAt(0, 0)).toBe(0);
    expect(alphaAt(64, 60)).toBe(255);
    const label = generateDecalData({ design: 'label', text: 'NEXUS LAB', seed: 3 });
    const opaquePixels = label.data.filter((_, index) => index % 4 === 3 && label.data[index] === 255).length;
    expect(opaquePixels).toBeGreaterThan(1000);
    expect(normalizeDecalText('  nexus-labs 04! ')).toBe('NEXUS-LABS 04');
    expect(normalizeDecalText('a'.repeat(40)).length).toBe(24);
  });
});

describe('decal manager', () => {
  it('projects a procedural decal onto a target and owns its resources', () => {
    const env = makeEnv();
    const texturesBefore = env.textures.list().length;
    const decal = env.decals.add({
      scene: env.scene,
      target: env.targetHandle,
      position: [0, 0, 0.55],
      normal: [0, 0, 1],
      size: [0.5, 0.5],
      depth: 0.3,
      opacity: 0.8,
    });
    expect(decal.design).toBe('stain');
    expect(decal.ownsTexture).toBe(true);
    expect(decal.triangles).toBeGreaterThan(0);
    expect(decal.object.parent).toBe(env.target);
    expect(env.target.children).toHaveLength(2);
    expect(env.decals.snapshot()).toEqual({ decals: 1, meshes: 1, textures: 1 });
    // Decal textures are owned by the decal manager and are not listed in nx.textures.
    expect(env.textures.list().length).toBe(texturesBefore);
    const mesh = decal.object.children[0] as Mesh;
    const material = mesh.material as StandardMaterial;
    expect(material.transparent).toBe(true);
    expect(material.depthWrite).toBe(false);
    expect(material.map).toBeTruthy();
    let textureReleased = false;
    material.map?.addEventListener('dispose', () => {
      textureReleased = true;
    });
    expect(textureReleased).toBe(false);
    expect(material.opacity).toBeCloseTo(0.8, 5);
    decal.setOpacity(0.4).setVisible(false);
    expect(material.opacity).toBeCloseTo(0.4, 5);
    expect(decal.object.visible).toBe(false);
    expectNexusError(() => decal.setOpacity(2), 'INVALID_OPTION', 'decal.opacity');
    expectNexusError(() => decal.setVisible('no' as never), 'INVALID_OPTION', 'decal.visible');
    decal.dispose();
    expect(decal.disposed).toBe(true);
    expect(decal.object.parent).toBeNull();
    expect(textureReleased).toBe(true);
    expect(env.decals.snapshot()).toEqual({ decals: 0, meshes: 0, textures: 0 });
    expect(env.decals.list()).toHaveLength(0);
    expectNexusError(() => decal.setVisible(true), 'DISPOSED');
    decal.dispose();
  });

  it('does not project a new decal onto meshes of earlier decals', () => {
    const env = makeEnv();
    const first = env.decals.add({ scene: env.scene, target: env.targetHandle, position: [0, 0, 0.55], normal: [0, 0, 1], size: [0.5, 0.5], depth: 0.3, seed: 2 });
    const second = env.decals.add({ scene: env.scene, target: env.targetHandle, position: [0, 0, 0.55], normal: [0, 0, 1], size: [0.5, 0.5], depth: 0.3, seed: 3 });
    expect(second.triangles).toBe(first.triangles);
    expect(env.target.children).toHaveLength(3);
    const decalMesh = second.object.children[0] as Mesh;
    expect(decalMesh.userData['nexusDecalMesh']).toBe(true);
    env.decals.disposeAll();
  });

  it('creates labels, warnings, text, and custom texture decals', () => {
    const env = makeEnv();
    const label = env.decals.add({
      scene: env.scene,
      target: env.targetHandle,
      text: 'nexus lab 04',
      position: [0, 0, 0.55],
      size: [0.4, 0.25],
      depth: 0.3,
      rotation: 15,
    });
    expect(label.design).toBe('label');
    expect(label.name).toBe('label-1');
    const warning = env.decals.add({
      scene: env.scene,
      target: env.targetHandle,
      design: 'warning',
      position: [0, 0.2, -0.55],
      normal: [0, 0, -1],
      size: [0.3, 0.3],
      depth: 0.3,
      seed: 12,
    });
    expect(warning.design).toBe('warning');
    expect(warning.triangles).toBeGreaterThan(0);
    const textures = env.textures.create({ type: 'checker', width: 16, height: 16, name: 'Check decal' });
    const textureDecal = env.decals.add({
      scene: env.scene,
      target: env.targetHandle,
      texture: textures,
      position: [0.55, 0, 0],
      normal: [1, 0, 0],
      size: [0.4, 0.4],
      depth: 0.3,
    });
    expect(textureDecal.design).toBeNull();
    expect(textureDecal.ownsTexture).toBe(false);
    expect(env.decals.snapshot()).toEqual({ decals: 3, meshes: 3, textures: 2 });
    textureDecal.dispose();
    expect(textures.disposed).toBe(false);
    env.decals.disposeAll();
    expect(env.decals.list()).toHaveLength(0);
    expect(label.disposed).toBe(true);
    expect(warning.disposed).toBe(true);
    expect(textures.disposed).toBe(false);
  });

  it('rejects projections that miss the target and invalid inputs', () => {
    const env = makeEnv();
    expectNexusError(
      () => env.decals.add({ scene: env.scene, target: env.targetHandle, position: [5, 0, 5], size: [0.4, 0.4], depth: 0.2 }),
      'INVALID_OPTION',
      'decal.position',
    );
    expectNexusError(
      () => env.decals.add({ scene: env.scene, target: env.targetHandle, design: 'sticker' as never, position: [0, 0, 0.55] }),
      'INVALID_OPTION',
      'decal.design',
    );
    expectNexusError(
      () => env.decals.add({ scene: env.scene, target: env.targetHandle, position: [0, 0, 0.55], normal: [0, 0, 0] }),
      'INVALID_OPTION',
      'decal.normal',
    );
    expectNexusError(
      () => env.decals.add({ scene: env.scene, target: env.targetHandle, position: [0, 0, 0.55], size: [0, 1] }),
      'INVALID_OPTION',
      'decal.size.0',
    );
    expectNexusError(
      () => env.decals.add({ scene: env.scene, target: env.targetHandle, position: [0, 0, 0.55], depth: 9 }),
      'INVALID_OPTION',
      'decal.depth',
    );
    const stray = new Group();
    stray.add(new Mesh(new BoxGeometry(1, 1, 1), new MeshStandardMaterial()));
    expectNexusError(
      () => env.decals.add({ scene: env.scene, target: { object: stray }, position: [0, 0, 0.55] }),
      'INVALID_OPTION',
      'decal.target',
    );
    expectNexusError(
      () => env.decals.add({ scene: env.scene, target: {} as never, position: [0, 0, 0.55] }),
      'INVALID_OPTION',
      'decal.target',
    );
    const foreign = makeEnv();
    const foreignTexture = foreign.textures.create({ type: 'checker', width: 8, height: 8 });
    expectNexusError(
      () => env.decals.add({ scene: env.scene, target: env.targetHandle, texture: foreignTexture, position: [0, 0, 0.55] }),
      'INVALID_OPTION',
      'decal.texture',
    );
  });
});
