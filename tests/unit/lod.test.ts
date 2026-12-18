import { describe, expect, it } from 'vitest';
import { NexusError } from '../../src/core/errors.js';
import type { NexusStats } from '../../src/core/types.js';
import { Scene } from '../../src/scene/Scene.js';
import type { NexusObject } from '../../src/scene/types.js';
import { World } from '../../src/world/World.js';
import { resolveWorldOptions } from '../../src/world/validation.js';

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

function makeScene(): Scene {
  const scene = new Scene({ name: 'LOD scene' }, 1, () => undefined);
  scene.cameras.add({ position: [0, 0, 5], lookAt: [0, 0, 0] });
  return scene;
}

function isVisible(object: NexusObject): boolean {
  return (object as unknown as { mesh: { visible: boolean } }).mesh.visible;
}

const baseStats: NexusStats = {
  backend: 'webgl2',
  running: false,
  frames: 0,
  fps: 0,
  frameTimeMs: 0,
  drawCalls: 0,
  triangles: 0,
  width: 960,
  height: 600,
  pixelRatio: 1,
  memory: { geometries: 0, textures: 0, programs: 0, renderTargets: 0, totalBytes: 0 },
};

function createWorld(scene: Scene): World {
  return new World(
    'world-lod',
    scene,
    resolveWorldOptions({
      streaming: { enabled: false },
      weather: { type: 'clear', transitionSeconds: 0 },
    }),
    { getStats: () => baseStats, onDisposed: () => undefined },
  );
}

describe('scene LOD', () => {
  it('switches levels by camera distance with hysteresis and distance scale', () => {
    const scene = makeScene();
    const camera = scene.cameras.active!;
    const near = scene.objects.add({ geometry: { type: 'sphere' }, position: [0, 0, 0] });
    const mid = scene.objects.add({ geometry: { type: 'sphere' }, position: [0, 0, 0] });
    const far = scene.objects.add({ geometry: { type: 'box' }, position: [0, 0, 0] });
    const lod = scene.lods.add({
      name: 'Tree',
      levels: [
        { distance: 10, object: near },
        { distance: 20, object: mid },
        { distance: 30, object: far },
      ],
    });

    expect(lod.levelCount).toBe(3);
    expect(lod.activeLevel).toBe(0);
    expect(scene.lods.list()).toHaveLength(1);
    expect(scene.lods.snapshot()[0]).toMatchObject({
      name: 'Tree',
      levelCount: 3,
      activeLevel: 0,
      enabled: true,
      distanceScale: 1,
      hysteresis: 0.1,
    });
    expect(isVisible(near)).toBe(true);
    expect(isVisible(mid)).toBe(false);
    expect(isVisible(far)).toBe(false);

    scene.updateLods();
    expect(lod.activeLevel).toBe(0);

    camera.setPosition(0, 0, 10.5);
    scene.updateLods();
    expect(lod.activeLevel).toBe(0);
    camera.setPosition(0, 0, 11.1);
    scene.updateLods();
    expect(lod.activeLevel).toBe(1);
    expect(isVisible(near)).toBe(false);
    expect(isVisible(mid)).toBe(true);
    expect(isVisible(far)).toBe(false);

    camera.setPosition(0, 0, 21);
    scene.updateLods();
    expect(lod.activeLevel).toBe(1);
    camera.setPosition(0, 0, 23);
    scene.updateLods();
    expect(lod.activeLevel).toBe(2);
    expect(isVisible(far)).toBe(true);

    camera.setPosition(0, 0, 19);
    scene.updateLods();
    expect(lod.activeLevel).toBe(2);
    camera.setPosition(0, 0, 17);
    scene.updateLods();
    expect(lod.activeLevel).toBe(1);
    camera.setPosition(0, 0, 9.5);
    scene.updateLods();
    expect(lod.activeLevel).toBe(1);
    camera.setPosition(0, 0, 8.9);
    scene.updateLods();
    expect(lod.activeLevel).toBe(0);

    lod.setDistanceScale(2);
    camera.setPosition(0, 0, 15);
    scene.updateLods();
    expect(lod.activeLevel).toBe(0);
    camera.setPosition(0, 0, 23);
    scene.updateLods();
    expect(lod.activeLevel).toBe(1);
    expect(lod.snapshot().distanceScale).toBe(2);
    expect(lod.snapshot().lastDistance).toBeCloseTo(23, 5);

    lod.setEnabled(false);
    expect(lod.activeLevel).toBe(-1);
    expect(lod.enabled).toBe(false);
    expect(isVisible(near)).toBe(true);
    expect(isVisible(mid)).toBe(true);
    expect(isVisible(far)).toBe(true);
    camera.setPosition(0, 0, 100);
    scene.updateLods();
    expect(lod.activeLevel).toBe(-1);
    lod.setEnabled(true);
    expect(lod.activeLevel).toBe(0);
    expect(isVisible(near)).toBe(true);
    expect(isVisible(mid)).toBe(false);
    expect(isVisible(far)).toBe(false);

    lod.dispose();
    expect(scene.lods.list()).toHaveLength(0);
    expect(scene.lods.snapshot()).toEqual([]);
    expect(isVisible(near)).toBe(true);
    expect(isVisible(mid)).toBe(false);
    expectNexusError(() => lod.setEnabled(false), 'DISPOSED');
    expectNexusError(() => lod.setDistanceScale(1), 'DISPOSED');
  });

  it('shows every level when created disabled', () => {
    const scene = makeScene();
    const near = scene.objects.add({ geometry: { type: 'sphere' } });
    const far = scene.objects.add({ geometry: { type: 'box' } });
    near.setVisible(false);
    far.setVisible(false);
    const lod = scene.lods.add({
      levels: [
        { distance: 10, object: near },
        { distance: 20, object: far },
      ],
      enabled: false,
    });
    expect(lod.activeLevel).toBe(-1);
    expect(lod.enabled).toBe(false);
    expect(isVisible(near)).toBe(true);
    expect(isVisible(far)).toBe(true);
    lod.setEnabled(true);
    expect(lod.activeLevel).toBe(0);
    expect(isVisible(near)).toBe(true);
    expect(isVisible(far)).toBe(false);
  });

  it('validates LOD options and disposes groups with the scene', () => {
    const scene = makeScene();
    const first = scene.objects.add({ geometry: { type: 'box' } });
    const second = scene.objects.add({ geometry: { type: 'box' } });
    const otherScene = makeScene();
    const foreign = otherScene.objects.add({ geometry: { type: 'box' } });

    expectNexusError(
      () => scene.lods.add({ levels: [] }),
      'INVALID_OPTION',
      'scene.lods.levels',
    );
    expectNexusError(
      () =>
        scene.lods.add({
          levels: [
            { distance: 10, object: first },
            { distance: 10, object: second },
          ],
        }),
      'INVALID_OPTION',
      'scene.lods.levels[1].distance',
    );
    expectNexusError(
      () => scene.lods.add({ levels: [{ distance: 10, object: foreign }] }),
      'INVALID_OPTION',
      'scene.lods.levels[0].object',
    );
    expectNexusError(
      () =>
        scene.lods.add({
          levels: [
            { distance: 10, object: first },
            { distance: 20, object: first },
          ],
        }),
      'INVALID_OPTION',
      'scene.lods.levels[1].object',
    );
    expectNexusError(
      () => scene.lods.add({ levels: [{ distance: 10, object: first }], hysteresis: 0.6 }),
      'INVALID_OPTION',
      'scene.lods.hysteresis',
    );
    expectNexusError(
      () => scene.lods.add({ levels: [{ distance: 10, object: first }], distanceScale: 0 }),
      'INVALID_OPTION',
      'scene.lods.distanceScale',
    );
    expectNexusError(
      () =>
        scene.lods.add({
          levels: Array.from({ length: 9 }, (_, index) => ({
            distance: index + 1,
            object: first,
          })),
        }),
      'INVALID_OPTION',
      'scene.lods.levels',
    );

    const lod = scene.lods.add({ levels: [{ distance: 10, object: first }] });
    expectNexusError(
      () => scene.lods.add({ levels: [{ distance: 10, object: first }] }),
      'INVALID_OPTION',
      'scene.lods.levels[0].object',
    );
    scene.dispose();
    expect(lod.activeLevel).toBe(0);
    expect(scene.lods.list()).toHaveLength(0);
    expectNexusError(
      () => scene.lods.add({ levels: [{ distance: 10, object: second }] }),
      'SCENE_DISPOSED',
    );
  });
});

describe('batch LOD', () => {
  it('switches merged levels by camera distance and reports counts', () => {
    const scene = makeScene();
    const camera = scene.cameras.active!;
    const world = createWorld(scene);
    const resourcesBefore = scene.resourceCount;
    const parts = Array.from({ length: 4 }, (_, index) => ({
      geometry: 'box' as const,
      position: [index, 0, 0] as [number, number, number],
    }));
    const batch = world.batching.add({
      name: 'LOD batch',
      parts,
      lod: [
        { distance: 20, parts: [{ geometry: 'box', position: [0, 0, 0] }] },
        { distance: 40, parts: [{ geometry: 'box', position: [0, 0, 0] }] },
      ],
    });
    expect(scene.resourceCount).toBe(resourcesBefore + 1);
    expect(batch.levelCount).toBe(3);
    expect(batch.activeLevel).toBe(0);
    expect(batch.partCount).toBe(4);
    expect(batch.triangles).toBe(48);
    expect(batch.snapshot()).toMatchObject({
      levelCount: 3,
      activeLevel: 0,
      partCount: 4,
      drawCalls: 1,
      visible: true,
    });
    expect(world.batching.snapshot()).toMatchObject({
      batches: 1,
      parts: 4,
      drawCalls: 1,
      lodBatches: 1,
      triangles: 48,
    });

    camera.setPosition(0, 0, 30);
    world.update(0);
    expect(batch.activeLevel).toBe(1);
    expect(batch.triangles).toBe(12);
    expect(world.batching.snapshot().triangles).toBe(12);

    camera.setPosition(0, 0, 21);
    world.update(0);
    expect(batch.activeLevel).toBe(1);
    camera.setPosition(0, 0, 17);
    world.update(0);
    expect(batch.activeLevel).toBe(0);
    expect(batch.triangles).toBe(48);

    camera.setPosition(0, 0, 45);
    world.update(0);
    expect(batch.activeLevel).toBe(2);
    camera.setPosition(0, 0, 39);
    world.update(0);
    expect(batch.activeLevel).toBe(2);
    camera.setPosition(0, 0, 35);
    world.update(0);
    expect(batch.activeLevel).toBe(1);

    batch.setVisible(false);
    expect(world.batching.snapshot()).toMatchObject({ drawCalls: 0, triangles: 0 });
    batch.setVisible(true);
    expect(world.batching.snapshot().drawCalls).toBe(1);

    batch.dispose();
    expect(world.batching.list()).toHaveLength(0);
    expect(scene.resourceCount).toBe(resourcesBefore);
    expectNexusError(() => batch.setVisible(true), 'DISPOSED');
    world.dispose();
  });

  it('keeps single-level batches unchanged and validates LOD options', () => {
    const scene = makeScene();
    const world = createWorld(scene);
    const single = world.batching.add({ parts: [{ geometry: 'box' }] });
    expect(single.levelCount).toBe(1);
    expect(single.activeLevel).toBe(0);
    expect(single.triangles).toBe(12);
    expect(world.batching.snapshot()).toMatchObject({ lodBatches: 0, triangles: 12 });
    world.update(0);
    expect(single.activeLevel).toBe(0);

    const parts = [{ geometry: 'box' as const }];
    expectNexusError(
      () => world.batching.add({ parts, lod: 'far' as never }),
      'INVALID_OPTION',
      'world.batching.options.lod',
    );
    expectNexusError(
      () =>
        world.batching.add({
          parts,
          lod: Array.from({ length: 5 }, (_, index) => ({
            distance: (index + 1) * 10,
            parts,
          })),
        }),
      'INVALID_OPTION',
      'world.batching.options.lod',
    );
    expectNexusError(
      () =>
        world.batching.add({
          parts,
          lod: [
            { distance: 20, parts },
            { distance: 20, parts },
          ],
        }),
      'INVALID_OPTION',
      'world.batching.options.lod[1].distance',
    );
    expectNexusError(
      () => world.batching.add({ parts, lod: [{ distance: 20, parts: [] }] }),
      'INVALID_OPTION',
      'world.batching.options.lod[0].parts',
    );
    expectNexusError(
      () => world.batching.add({ parts, lodHysteresis: 1 }),
      'INVALID_OPTION',
      'world.batching.options.lodHysteresis',
    );
    world.dispose();
  });
});
