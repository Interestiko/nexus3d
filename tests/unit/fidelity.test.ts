import type { WebGPURenderer } from 'three/webgpu';
import { BoxGeometry, Mesh, type Object3D } from 'three';
import { describe, expect, it, vi } from 'vitest';
import { CharacterManager } from '../../src/characters/CharacterManager.js';
import { NexusError } from '../../src/core/errors.js';
import { EnvironmentManager } from '../../src/environments/EnvironmentManager.js';
import { GenerationManager } from '../../src/generation/GenerationManager.js';
import { LibraryManager } from '../../src/library/LibraryManager.js';
import { MaterialLibrary } from '../../src/materials/MaterialLibrary.js';
import { MaterialHandle } from '../../src/materials/MaterialHandle.js';
import { TextureHandle } from '../../src/textures/TextureHandle.js';
import { ModelingManager } from '../../src/modeling/ModelingManager.js';
import { PRESET_INFO } from '../../src/modeling/presets.js';
import type { ModelMaterialKey, ModelMaterialPalette, ModelPreset } from '../../src/modeling/types.js';
import { QualityManager } from '../../src/quality/QualityManager.js';
import { Scene } from '../../src/scene/Scene.js';
import { SceneManager } from '../../src/scene/SceneManager.js';
import { TextureManager } from '../../src/textures/TextureManager.js';
import type { NexusScene } from '../../src/scene/types.js';
import type { GenerationAdapter } from '../../src/generation/types.js';

const MATERIAL_KEYS: readonly ModelMaterialKey[] = [
  'wood',
  'metal',
  'dark',
  'accent',
  'emissive',
  'glass',
  'fabric',
  'stone',
  'plastic',
  'rust',
  'organic',
];

const MODEL_PRESETS = Object.keys(PRESET_INFO) as ModelPreset[];

interface TestEnv {
  scenes: SceneManager;
  scene: NexusScene;
  internalScene: Scene;
  textures: TextureManager;
  materials: MaterialLibrary;
  characters: CharacterManager;
  modeling: ModelingManager;
  environments: EnvironmentManager;
  quality: QualityManager;
  library: LibraryManager;
  generation: GenerationManager;
  palette: ModelMaterialPalette;
  disposeAll: () => void;
}

function makeEnv(): TestEnv {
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
  const scene = scenes.create({ name: 'Fidelity test scene' });
  const characters = new CharacterManager({
    isEngineDisposed: () => engineDisposed,
    resolveScene: (value) => scenes.resolveScene(value),
    materials,
  });
  const modeling = new ModelingManager({
    isEngineDisposed: () => engineDisposed,
    resolveScene: (value) => scenes.resolveScene(value),
    materials,
  });
  const environments = new EnvironmentManager({
    isEngineDisposed: () => engineDisposed,
    resolveScene: (value) => scenes.resolveScene(value),
    modeling,
  });
  const quality = new QualityManager({
    isEngineDisposed: () => engineDisposed,
    resolveScene: (value) => scenes.resolveScene(value),
    materials,
  });
  const library = new LibraryManager({
    isEngineDisposed: () => engineDisposed,
    modeling,
    environments,
    characters,
  });
  const generation = new GenerationManager({
    isEngineDisposed: () => engineDisposed,
    assets: { load: vi.fn() } as never,
    library,
    quality,
  });
  const palette: ModelMaterialPalette = {};
  for (const key of MATERIAL_KEYS) {
    palette[key] = materials.create({
      name: `override-${key}`,
      color: key === 'emissive' ? '#123036' : key === 'wood' ? '#8a5a32' : key === 'glass' ? '#d8ecf4' : '#88919a',
      ...(key === 'emissive' ? { emissive: '#44d9ff', emissiveIntensity: 2 } : {}),
      ...(key === 'glass' ? { preset: 'glass' } : {}),
    });
  }
  return {
    scenes,
    scene,
    internalScene: scene as Scene,
    textures,
    materials,
    characters,
    modeling,
    environments,
    quality,
    library,
    generation,
    palette,
    disposeAll: () => {
      engineDisposed = true;
    },
  };
}

function expectNexusError(fn: () => unknown, code: string, path?: string): NexusError {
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
  throw new Error(`Expected a ${code} error.`);
}

function countMeshes(root: Object3D): number {
  let count = 0;
  root.traverse((object) => {
    if ((object as Mesh).isMesh === true && (object as Mesh).geometry !== undefined) count += 1;
  });
  return count;
}

describe('surface maps and layered materials', () => {
  it('creates deterministic coherent surface maps with overlays', () => {
    const env = makeEnv();
    const first = env.textures.createSurface({ type: 'metal', width: 32, height: 32, seed: 12, layers: [{ type: 'rust' }] });
    const second = env.textures.createSurface({ type: 'metal', width: 32, height: 32, seed: 12, layers: [{ type: 'rust' }] });
    const other = env.textures.createSurface({ type: 'metal', width: 32, height: 32, seed: 13, layers: [{ type: 'rust' }] });
    expect(first.type).toBe('metal');
    expect(first.width).toBe(32);
    expect(first.layers).toEqual(['rust']);
    expect(first.disposed).toBe(false);
    const bytes = (handle: typeof first.map, role: 'color' | 'data'): Uint8Array =>
      ((handle as TextureHandle).getNativeTexture(role).image as { data: Uint8Array }).data;
    const a = bytes(first.map, 'color');
    const b = bytes(second.map, 'color');
    const c = bytes(other.map, 'color');
    expect(a.length).toBe(32 * 32 * 4);
    expect([...a.subarray(0, 2000)]).toEqual([...b.subarray(0, 2000)]);
    expect([...a.subarray(0, 2000)]).not.toEqual([...c.subarray(0, 2000)]);
    // Normal, roughness, metalness, and AO maps are distinct data sets.
    expect([...bytes(first.normalMap, 'data').subarray(0, 64)]).not.toEqual([...bytes(first.roughnessMap, 'data').subarray(0, 64)]);
    expect(bytes(first.roughnessMap, 'data')[1]).not.toBe(bytes(first.map, 'color')[1]);
    first.dispose();
    expect(first.disposed).toBe(true);
    expect(first.map.disposed).toBe(true);
  });

  it('rejects invalid surface inputs with actionable paths', () => {
    const env = makeEnv();
    expectNexusError(
      () => env.textures.createSurface({ type: 'lava' as never }),
      'INVALID_OPTION',
      'texture.surface.type',
    );
    expectNexusError(
      () => env.textures.createSurface({ type: 'wood', layers: [{ type: 'gold' as never }] }),
      'INVALID_OPTION',
      'texture.surface.layers[0].type',
    );
  });

  it('creates layered PBR materials wired to generated surface maps', () => {
    const env = makeEnv();
    const material = env.materials.createLayered({
      name: 'Painted steel',
      surface: 'metal',
      size: 64,
      seed: 9,
      layers: [{ type: 'paint-chips', color: '#7c2d1c', opacity: 0.7 }],
      base: { type: 'physical', metalness: 0.85, clearcoat: 0.4 },
    });
    expect(material.name).toBe('Painted steel');
    expect(material.type).toBe('physical');
    const native = (material as unknown as MaterialHandle).nativeMaterial as unknown as Record<string, unknown>;
    expect(native.map).toBeTruthy();
    expect(native.normalMap).toBeTruthy();
    expect(native.roughnessMap).toBeTruthy();
    expect(native.metalnessMap).toBeTruthy();
    expect(native.aoMap).toBeTruthy();
    expect(native.clearcoat).toBeCloseTo(0.4, 5);
    expect(env.textures.list().length).toBeGreaterThanOrEqual(5);
    expectNexusError(
      () => env.materials.createLayered({ surface: 'metal', layers: [{ type: 'slime' as never }] }),
      'INVALID_OPTION',
    );
  });
});

describe('procedural modeling presets', () => {
  it('builds every preset with real detail and merged multi-material meshes', () => {
    const env = makeEnv();
    for (const preset of MODEL_PRESETS) {
      const model = env.modeling.build(preset, { quality: 'standard', palette: env.palette });
      expect(model.preset).toBe(preset);
      expect(model.disposed).toBe(false);
      expect(model.stats.meshes).toBeGreaterThanOrEqual(2);
      expect(model.stats.materials).toBeGreaterThanOrEqual(2);
      expect(model.stats.triangles).toBeGreaterThan(500);
      expect(model.stats.bevelParts).toBeGreaterThan(0);
      expect(model.stats.fastenerCount).toBeGreaterThan(0);
      expect(model.stats.detailKinds.length).toBeGreaterThan(0);
      expect(model.stats.bounds.size[1]).toBeGreaterThan(0.2);
      expect(model.stats.meshes).toBeLessThan(model.stats.parts);
      const instance = model.instantiate({ scene: env.scene, position: [1, 0, -2] });
      expect(instance.object.parent).toBe(env.internalScene.nativeScene);
      expect(instance.object.position.toArray()).toEqual([1, 0, -2]);
      expect(countMeshes(instance.object)).toBe(model.stats.meshes);
      instance.setPosition(2, 0, 3).setRotation(0, 45, 0).setScale(0.5, 0.5, 0.5);
      expect(instance.object.position.toArray()).toEqual([2, 0, 3]);
      expect(instance.object.scale.x).toBeCloseTo(0.5, 5);
      instance.dispose();
      expect(instance.object.parent).toBeNull();
      model.dispose();
      expect(model.disposed).toBe(true);
    }
    expect(env.modeling.list().length).toBe(0);
  });

  it('uses quality profiles to change real geometry resolution', () => {
    const env = makeEnv();
    const standard = env.modeling.build('machine', { quality: 'standard', palette: env.palette, variant: 'cabinet' });
    const cinematic = env.modeling.build('machine', { quality: 'cinematic', palette: env.palette, variant: 'cabinet' });
    expect(cinematic.stats.triangles).toBeGreaterThan(standard.stats.triangles);
    expect(cinematic.quality).toBe('cinematic');
    expect(cinematic.stats.fastenerCount).toBeGreaterThanOrEqual(standard.stats.fastenerCount);
    standard.dispose();
    cinematic.dispose();
  });

  it('builds custom models with detail helpers and validates inputs', () => {
    const env = makeEnv();
    const builder = env.modeling.create({ name: 'Custom bracket', quality: 'high', palette: env.palette });
    builder
      .add({ shape: 'box', width: 0.4, height: 0.06, depth: 0.2, bevel: 0.008, material: 'metal', position: [0, 0.03, 0] })
      .panel({ center: [0, 0.1, 0], size: [0.3, 0.12, 0.02], material: 'wood' })
      .fasteners({ kind: 'bolt', positions: [[-0.15, 0.1, 0.02], [0.15, 0.1, 0.02]], normal: [0, 0, 1] })
      .pipe({ points: [[-0.2, 0.2, 0], [0, 0.3, 0], [0.2, 0.2, 0]], radius: 0.02 })
      .hinge({ position: [0.22, 0.2, 0.02], length: 0.12 })
      .vent({ position: [0, 0.22, -0.1], width: 0.2, height: 0.12, slats: 5 })
      .brace({ from: [-0.2, 0.06, -0.08], to: [0.2, 0.3, -0.08] });
    const model = builder.build();
    expect(model.stats.detailKinds).toEqual(expect.arrayContaining(['brace', 'fastener', 'hinge', 'panel', 'pipe', 'vent']));
    expect(model.stats.fastenerCount).toBeGreaterThan(4);
    expect(model.stats.triangles).toBeGreaterThan(1000);
    // Custom material options and handles are accepted.
    const handle = env.materials.create({ name: 'Custom paint', color: '#aa3333', roughness: 0.4 });
    const second = env.modeling
      .create({ palette: { metal: handle } })
      .add({ shape: 'sphere', radius: 0.1, material: 'metal', position: [0, 0.1, 0] })
      .addGeometry(new BoxGeometry(0.05, 0.05, 0.05), {
        position: [0.2, 0.025, 0],
      })
      .build();
    expect(second.stats.meshes).toBe(2);
    expect(second.stats.materials).toBe(2);
    model.dispose();
    second.dispose();
    expectNexusError(() => env.modeling.create().build(), 'INVALID_OPTION', 'model.parts');
    expectNexusError(() => env.modeling.build('spaceship' as never), 'INVALID_OPTION', 'model.preset');
    expectNexusError(
      () => env.modeling.build('table', { variant: 'orbital' }),
      'INVALID_OPTION',
      'model.options.variant',
    );
  });

  it('disposes all instances when a model template is disposed', () => {
    const env = makeEnv();
    const model = env.modeling.build('crate', { palette: env.palette, quality: 'standard' });
    const first = model.instantiate({ scene: env.scene });
    const second = model.instantiate({ scene: env.scene, position: [2, 0, 0] });
    model.dispose();
    expect(first.disposed).toBe(true);
    expect(second.disposed).toBe(true);
    expect(first.object.parent).toBeNull();
    expect(env.internalScene.listAttachments().length).toBe(0);
  });
});

describe('environment construction', () => {
  it('builds a coherent room with shell, props, doors, and lights', () => {
    const env = makeEnv();
    const room = env.environments.build({
      scene: env.scene,
      preset: 'room',
      quality: 'standard',
      palette: env.palette,
      seed: 3,
    });
    expect(room.preset).toBe('room');
    expect(room.stats.walls).toBe(4);
    expect(room.stats.panels).toBeGreaterThan(10);
    expect(room.stats.floorTiles).toBeGreaterThan(10);
    expect(room.stats.props).toBeGreaterThan(3);
    expect(room.stats.doors).toBe(1);
    expect(room.stats.lights).toBeGreaterThan(1);
    expect(room.stats.triangles).toBeGreaterThan(5000);
    expect(room.object.parent).toBe(env.internalScene.nativeScene);
    expect(room.lightingEnabled).toBe(true);
    const before = env.internalScene.nativeScene.children.length;
    room.setLightingEnabled(false);
    expect(room.lightingEnabled).toBe(false);
    room.setLightingEnabled(true);
    expect(room.lightingEnabled).toBe(true);
    expect(env.internalScene.nativeScene.children.length).toBe(before);
    room.dispose();
    expect(room.disposed).toBe(true);
    expect(room.object.parent).toBeNull();
    expect(env.environments.list().length).toBe(0);
  });

  it('supports all interior presets and quality variation', () => {
    const env = makeEnv();
    for (const info of env.environments.presets()) {
      const built = env.environments.build({
        scene: env.scene,
        preset: info.preset,
        quality: 'standard',
        palette: env.palette,
        lighting: false,
        props: info.preset === 'corridor',
      });
      expect(built.stats.walls).toBe(4);
      expect(built.stats.panels).toBeGreaterThan(5);
      expect(built.stats.floorTiles).toBeGreaterThan(3);
      expect(built.stats.triangles).toBeGreaterThan(2000);
      expect(built.lightingEnabled).toBe(false);
      built.dispose();
    }
    const low = env.environments.build({ scene: env.scene, preset: 'office', quality: 'standard', palette: env.palette, lighting: false });
    const high = env.environments.build({ scene: env.scene, preset: 'office', quality: 'ultra', palette: env.palette, lighting: false });
    expect(high.stats.triangles).toBeGreaterThan(low.stats.triangles);
    low.dispose();
    high.dispose();
    expectNexusError(() => env.environments.build({ scene: env.scene, preset: 'moon-base' as never }), 'INVALID_OPTION', 'environment.preset');
  });
});

describe('asset quality validation', () => {
  it('reports measurable metrics and visual review guidance for a detailed machine', () => {
    const env = makeEnv();
    env.modeling.build('machine', { quality: 'high', palette: env.palette }).instantiate({ scene: env.scene });
    const report = env.quality.validate({ scene: env.scene, category: 'mechanical' });
    expect(report.passed).toBe(true);
    expect(report.metrics.triangles).toBeGreaterThan(2000);
    expect(report.metrics.meshCount).toBeGreaterThan(2);
    expect(report.metrics.materialCount).toBeGreaterThanOrEqual(3);
    expect(report.metrics.degenerateTriangles).toBe(0);
    expect(report.metrics.invalidNormalMeshes).toBe(0);
    expect(report.visualReview.recommended).toBe(true);
    expect(report.visualReview.views.length).toBeGreaterThan(2);
    expect(report.visualReview.checklist.length).toBeGreaterThan(2);
    expect(report.issues.some((issue) => issue.code === 'visual-inspection-required')).toBe(true);
    expect(report.issues.some((issue) => issue.category === 'performance')).toBe(false);
  });

  it('detects empty scenes, budgets, and category-specific character data', () => {
    const env = makeEnv();
    const empty = env.quality.validate({ scene: env.scene });
    expect(empty.passed).toBe(false);
    expect(empty.issues.some((issue) => issue.code === 'no-renderable-geometry')).toBe(true);

    const crate = env.modeling.build('crate', { quality: 'cinematic', palette: env.palette });
    crate.instantiate({ scene: env.scene });
    const budget = env.quality.validate({ scene: env.scene, category: 'prop', maxTriangles: 100, maxDrawCalls: 1 });
    expect(budget.passed).toBe(false);
    expect(budget.issues.some((issue) => issue.code === 'triangle-budget-exceeded' && issue.severity === 'error')).toBe(true);
    expect(budget.issues.some((issue) => issue.code === 'draw-call-budget-exceeded')).toBe(true);
    crate.dispose();

    const character = env.characters.createCharacter({ scene: env.scene, preset: 'scout' });
    const report = env.quality.validate({ scene: env.scene, category: 'character' });
    expect(report.metrics.skinnedMeshes).toBeGreaterThan(0);
    expect(report.metrics.boneCount).toBeGreaterThanOrEqual(20);
    expect(report.metrics.animationCount).toBeGreaterThanOrEqual(8);
    expect(report.issues.some((issue) => issue.code === 'missing-animation-data')).toBe(false);
    expect(report.passed).toBe(true);
    character.dispose();
  });

  it('checks LOD configuration, disposed attachments, and skinned creature rules', () => {
    const env = makeEnv();
    const creature = env.characters.createCreature({ scene: env.scene, preset: 'hollow-stalker' });
    const report = env.quality.validate({ scene: env.scene, category: 'creature', maxTriangles: 50, maxDrawCalls: 1, requireTextures: false });
    expect(report.metrics.skinnedMeshes).toBeGreaterThan(0);
    expect(report.metrics.animationCount).toBeGreaterThanOrEqual(10);
    expect(report.issues.some((issue) => issue.code === 'triangle-budget-exceeded')).toBe(true);
    creature.dispose();
  });

  it('scopes material and texture checks to the validated scene', () => {
    const env = makeEnv();
    env.materials.createLayered({ name: 'Unused layered metal', surface: 'metal', size: 256, seed: 2 });
    const empty = env.quality.validate({ scene: env.scene, maxTextureSize: 64, requireTextures: false });
    expect(empty.metrics.maxTextureSize).toBe(0);
    expect(empty.issues.some((issue) => issue.code === 'texture-size-exceeded')).toBe(false);
    expect(empty.issues.some((issue) => issue.code === 'missing-texture')).toBe(false);

    const layeredPalette: ModelMaterialPalette = {
      accent: env.materials.createLayered({ name: 'Scene layered metal', surface: 'metal', size: 256, seed: 3 }),
    };
    const builder = env.modeling.create({ name: 'Layered box', quality: 'standard', palette: layeredPalette });
    builder.add({ shape: 'roundedBox', width: 0.4, height: 0.4, depth: 0.4, radius: 0.04, material: 'accent' });
    const model = builder.build();
    model.instantiate({ scene: env.scene });
    const used = env.quality.validate({ scene: env.scene, category: 'prop', maxTextureSize: 64 });
    expect(used.metrics.maxTextureSize).toBe(256);
    expect(used.issues.some((issue) => issue.code === 'texture-size-exceeded')).toBe(true);
  });

  it('generates valid normals for characters and creatures', () => {
    const env = makeEnv();
    const character = env.characters.createCharacter({ scene: env.scene, preset: 'scout' });
    const characterReport = env.quality.validate({ scene: env.scene, category: 'character' });
    expect(characterReport.metrics.invalidNormalMeshes).toBe(0);
    expect(characterReport.issues.some((issue) => issue.code === 'invalid-normals' || issue.code === 'missing-normals')).toBe(false);
    character.dispose();

    const creature = env.characters.createCreature({ scene: env.scene, preset: 'mire-crawler' });
    const creatureReport = env.quality.validate({ scene: env.scene, category: 'creature' });
    expect(creatureReport.metrics.invalidNormalMeshes).toBe(0);
    expect(creatureReport.issues.some((issue) => issue.code === 'invalid-normals' || issue.code === 'missing-normals')).toBe(false);
    creature.dispose();
  });
});

describe('asset library and generation adapters', () => {
  it('catalogues models, environments, characters, and creatures with search and dependencies', () => {
    const env = makeEnv();
    const all = env.library.list();
    expect(all.length).toBe(MODEL_PRESETS.length + env.environments.presets().length + 4);
    expect(env.library.get('model/desk').category).toBe('furniture');
    expect(env.library.get('model/desk').dependencies).toContain('palette:wood');
    expect(env.library.variants('model/machine')).toEqual(['cabinet', 'tower']);
    expectNexusError(() => env.library.list({ kind: 'furniture' as never }), 'INVALID_OPTION', 'library.filter.kind');
    expect(env.library.list({ category: 'furniture' }).length).toBeGreaterThan(3);
    expect(env.library.list({ category: 'furniture', tag: 'wood', query: 'desk' }).some((entry) => entry.id === 'model/desk')).toBe(true);
    expect(env.library.list({ kind: 'creature' }).map((entry) => entry.id)).toEqual(['creature/hollow-stalker', 'creature/mire-crawler']);
    expect(env.library.categories()).toContain('furniture');
    expect(env.library.tags()).toContain('rigged');
    expect(env.library.get('environment/room').dependencies).toContain('model/table');
    expectNexusError(() => env.library.get('model/unknown'), 'INVALID_OPTION', 'library.id');
  });

  it('builds live assets of every kind from library entries', () => {
    const env = makeEnv();
    const model = env.library.build('model/chair', {
      scene: env.scene,
      variant: 'armchair',
      quality: 'standard',
      palette: env.palette,
      position: [1, 0, 1],
    });
    expect(model.kind).toBe('model');
    expect(model.variant).toBe('armchair');
    if (model.asset.disposed !== undefined && 'setPosition' in model.asset) {
      expect(model.asset.disposed).toBe(false);
    }
    const room = env.library.build('environment/corridor', {
      scene: env.scene,
      quality: 'standard',
      palette: env.palette,
    });
    expect(room.kind).toBe('environment');
    const character = env.library.build('character/scout', { scene: env.scene, variant: 'slim', seed: 4 });
    expect(character.kind).toBe('character');
    const creature = env.library.build('creature/mire-crawler', { scene: env.scene, seed: 2 });
    expect(creature.kind).toBe('creature');
    expect((creature.asset as { stats: { bones: number } }).stats.bones).toBeGreaterThanOrEqual(30);
    expectNexusError(() => env.library.build('model/chair', { scene: env.scene, variant: 'sofa' }), 'INVALID_OPTION', 'library.build.variant');
    expectNexusError(() => env.library.build('creature/mire-crawler', { scene: env.scene, variant: 'giant' }), 'INVALID_OPTION', 'library.build.variant');
  });

  it('releases a library-built model template when its last instance is disposed', () => {
    const env = makeEnv();
    const baseline = env.modeling.list().length;
    const first = env.library.build('model/desk', { scene: env.scene, quality: 'standard', palette: env.palette });
    expect(env.modeling.list().length).toBe(baseline + 1);
    expect(first.asset.disposed).toBe(false);
    first.asset.dispose();
    expect(first.asset.disposed).toBe(true);
    expect(env.modeling.list().length).toBe(baseline);

    const second = env.library.build('model/crate', { scene: env.scene, quality: 'standard', palette: env.palette });
    expect(env.modeling.list().length).toBe(baseline + 1);
    env.internalScene.dispose();
    expect(second.asset.disposed).toBe(true);
    expect(env.modeling.list().length).toBe(baseline);
  });

  it('runs the built-in local procedural adapter and validates imports', async () => {
    const env = makeEnv();
    const adapters = env.generation.adapters();
    expect(adapters.map((adapter) => adapter.id)).toContain('local-library');
    const local = adapters.find((adapter) => adapter.id === 'local-library');
    expect(local?.available).toBe(true);
    expect(local?.kinds).toEqual(['procedural-asset']);
    expect(local?.requiresCredentials).toBe(false);

    const generated = await env.generation.generate('local-library', {
      kind: 'procedural-asset',
      prompt: 'industrial machine with pipes',
    });
    expect(generated.format).toBe('nexus-library');
    expect(generated.source.libraryEntryId).toBe('model/machine');
    expect(generated.metadata.generator).toBe('local-library');
    expect(String(generated.metadata.note)).toContain('No machine-learning');

    const explicit = await env.generation.generate('local-library', {
      kind: 'procedural-asset',
      prompt: '',
      libraryEntryId: 'model/desk',
      variant: 'compact',
    });
    expect(explicit.source).toEqual({ libraryEntryId: 'model/desk', variant: 'compact' });
    expect(explicit.kind).toBe('model');

    const imported = await env.generation.importAsset(generated, {
      scene: env.scene,
      position: [0, 0, 0],
    });
    expect(imported.asset.id).toBe(generated.id);
    expect(imported.validation.metrics.triangles).toBeGreaterThan(1000);
    expect(imported.validation.category).toBe('generic');
    expect(imported.imported.disposed).toBe(false);

    await expect(
      env.generation.generate('local-library', { kind: 'text-to-3d', prompt: 'a statue' }),
    ).rejects.toMatchObject({ code: 'INVALID_OPTION', path: 'generation.request.kind' });
    await expect(
      env.generation.generate('missing', { kind: 'procedural-asset', prompt: 'desk' }),
    ).rejects.toMatchObject({ code: 'INVALID_OPTION', path: 'generation.adapterId' });

    const unavailable: GenerationAdapter = {
      id: 'external-cloud',
      name: 'External cloud generator',
      description: 'Placeholder external service adapter used to test capability reporting.',
      capabilities: () => ({ kinds: ['text-to-3d'], available: false, reason: 'No endpoint configured.', requiresCredentials: true }),
      generate: async () => {
        throw new Error('Must not run.');
      },
    };
    env.generation.register(unavailable);
    expect(env.generation.adapters().find((adapter) => adapter.id === 'external-cloud')?.available).toBe(false);
    await expect(
      env.generation.generate('external-cloud', { kind: 'text-to-3d', prompt: 'chair' }),
    ).rejects.toMatchObject({ code: 'INVALID_OPTION', path: 'generation.adapterId' });
    expectNexusError(() => env.generation.register(unavailable), 'INVALID_OPTION', 'generation.adapter.id');
    env.generation.unregister('external-cloud');
    expect(env.generation.adapters().some((adapter) => adapter.id === 'external-cloud')).toBe(false);

    const badDescriptor: GenerationAdapter = {
      id: 'bad',
      name: 'Bad',
      description: 'Returns invalid data.',
      capabilities: () => ({ kinds: ['text-to-3d'], available: true }),
      generate: async () => ({ id: 'x', name: 'x', kind: 'model', format: 'obj', source: {} }) as never,
    };
    env.generation.register(badDescriptor);
    await expect(
      env.generation.generate('bad', { kind: 'text-to-3d', prompt: 'chair' }),
    ).rejects.toMatchObject({ code: 'INVALID_OPTION', path: 'generation.asset.format' });
  });
});

describe('combined scene lifecycle', () => {
  it('tracks runtime attachments, serializes them as non-document attachments, and disposes cleanly', () => {
    const env = makeEnv();
    const modelTemplate = env.modeling.build('desk', { quality: 'standard', palette: env.palette });
    const instance = modelTemplate.instantiate({ scene: env.scene });
    const character = env.characters.createCharacter({ scene: env.scene });
    const creature = env.characters.createCreature({ scene: env.scene });
    const room = env.environments.build({ scene: env.scene, preset: 'corridor', quality: 'standard', palette: env.palette, lighting: true });
    expect(env.internalScene.listAttachments().length).toBeGreaterThan(4);

    const document = env.scene.serialize();
    expect(document.instances).toEqual([]);
    const report = env.scene.validate();
    expect(report.issues.some((issue) => issue.message.includes('runtime or world attachment'))).toBe(true);

    const beforeDispose = env.internalScene.listAttachments().length;
    expect(beforeDispose).toBeGreaterThan(0);
    env.internalScene.dispose();
    expect(instance.disposed).toBe(true);
    expect(character.disposed).toBe(true);
    expect(creature.disposed).toBe(true);
    expect(room.disposed).toBe(true);
    expect(env.environments.list().length).toBe(0);
    expect(env.characters.list().length).toBe(0);
    expect(env.internalScene.listAttachments().length).toBe(0);
    modelTemplate.dispose();

    // Engine-level disposal releases remaining model templates and palettes.
    const orphan = env.modeling.build('crate', { quality: 'standard', palette: env.palette });
    expect(env.modeling.list().length).toBe(1);
    const errors = env.modeling.disposeAll();
    expect(errors).toEqual([]);
    expect(orphan.disposed).toBe(true);
    expect(env.environments.disposeAll()).toEqual([]);
    expect(env.characters.disposeAll()).toEqual([]);
    env.disposeAll();
  });
});

describe('sculpted modeling primitives and detail layers', () => {
  it('builds lofted skins, cushions, and upholstery stitches with real geometry', () => {
    const env = makeEnv();
    const builder = env.modeling.create({ name: 'Upholstered seat', quality: 'high', palette: env.palette });
    builder
      .add({ shape: 'cushion', width: 0.5, height: 0.08, depth: 0.5, radius: 0.03, crown: 0.015, position: [0, 0.4, 0], material: 'fabric' })
      .add({
        shape: 'loft',
        sections: [
          { center: [0, 0.45, -0.22], radiusX: 0.22, radiusZ: 0.03 },
          { center: [0, 0.62, -0.26], radiusX: 0.25, radiusZ: 0.045 },
          { center: [0, 0.78, -0.22], radiusX: 0.2, radiusZ: 0.035, roundness: 3 },
        ],
        radialSegments: 16,
        material: 'fabric',
      })
      .stitches({ from: [-0.2, 0.442, 0.2], to: [0.2, 0.442, 0.2], spacing: 0.02 });
    const model = builder.build();
    expect(model.stats.detailKinds).toContain('stitches');
    expect(model.stats.triangles).toBeGreaterThan(500);
    expect(model.stats.meshes).toBeGreaterThanOrEqual(1);
    expect(countMeshes((model.instantiate({ scene: env.scene }) as { object: Object3D }).object)).toBe(model.stats.meshes);
    model.dispose();

    expectNexusError(
      () => env.modeling.create({ palette: env.palette }).add({ shape: 'loft', sections: [{ center: [0, 0, 0], radiusX: 0.1, radiusZ: 0.1 }] } as never),
      'INVALID_OPTION',
    );
    expectNexusError(
      () => env.modeling.create({ palette: env.palette }).add({ shape: 'looft' } as never),
      'INVALID_OPTION',
    );
    expectNexusError(
      () => env.modeling.create({ palette: env.palette }).add({ shape: 'cushion', width: 0, height: 0.1, depth: 0.1 } as never),
      'INVALID_OPTION',
    );
    expectNexusError(
      () => env.modeling.create({ palette: env.palette }).stitches({ from: [0, 0, 0], to: [1, 0, 0], spacing: 0.0001 }),
      'INVALID_OPTION',
    );
  });

  it('accepts the cracks, fingerprints, and oxidation detail layers', () => {
    const env = makeEnv();
    const surface = env.textures.createSurface({
      type: 'metal',
      width: 48,
      height: 48,
      seed: 5,
      layers: [{ type: 'cracks' }, { type: 'fingerprints' }, { type: 'oxidation' }, { type: 'scratches' }],
    });
    expect(surface.layers).toEqual(['cracks', 'fingerprints', 'oxidation', 'scratches']);
    const bytes = (handle: typeof surface.map, role: 'color' | 'data'): Uint8Array =>
      ((handle as TextureHandle).getNativeTexture(role).image as { data: Uint8Array }).data;
    expect(bytes(surface.map, 'color').length).toBe(48 * 48 * 4);
    expect(bytes(surface.normalMap, 'data')[0]).not.toBeUndefined();
    expect(bytes(surface.roughnessMap, 'data').some((value, index) => index % 4 === 0 && value > 0)).toBe(true);
    const plain = env.textures.createSurface({ type: 'metal', width: 48, height: 48, seed: 5 });
    expect([...bytes(surface.map, 'color')]).not.toEqual([...bytes(plain.map, 'color')]);
    // Tileable surfaces: opposite edges are as continuous as neighboring interior pixels.
    const deltaStats = (handle: typeof plain.map, size: number): { seam: number; inner: number } => {
      const pixels = bytes(handle, 'color');
      const channel = (x: number, y: number, c: number): number => pixels[(y * size + x) * 4 + c] ?? 0;
      let seam = 0;
      let inner = 0;
      let seamCount = 0;
      let innerCount = 0;
      for (const c of [0, 1, 2]) {
        for (let i = 0; i < size; i += 1) {
          seam += Math.abs(channel(0, i, c) - channel(size - 1, i, c)) + Math.abs(channel(i, 0, c) - channel(i, size - 1, c));
          seamCount += 2;
          for (let k = 4; k < size - 4; k += 1) {
            inner += Math.abs(channel(k, i, c) - channel(k + 1, i, c)) + Math.abs(channel(i, k, c) - channel(i, k + 1, c));
            innerCount += 2;
          }
        }
      }
      return { seam: seam / seamCount, inner: inner / innerCount };
    };
    const surfaceTypes = ['wood', 'concrete', 'stone', 'metal', 'rust', 'dirt', 'fabric', 'plastic', 'glass', 'organic', 'water'] as const;
    for (const type of surfaceTypes) {
      const tiled = env.textures.createSurface({ type, width: 48, height: 48, seed: 5 });
      const stats = deltaStats(tiled.map, 48);
      expect(stats.seam, `${type} seam delta`).toBeLessThanOrEqual(stats.inner * 2.5 + 1);
      tiled.dispose();
    }
    surface.dispose();
    plain.dispose();
  });
});
