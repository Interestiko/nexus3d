import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  applySceneDocumentChanges,
  projectFileExists,
  readProjectTextFile,
  resolveProjectFilePath,
  resolveSceneWritePath,
  validateSceneValue,
  writeProjectTextFile,
} from '../../src/cli/mcp-scene.js';
import { McpToolError } from '../../src/cli/mcp-types.js';
import { createSceneTemplate, serializeSceneDocument } from '../../src/cli/scene.js';

const roots: string[] = [];

afterEach(() => {
  while (roots.length > 0) {
    const root = roots.pop();
    if (root !== undefined) rmSync(root, { recursive: true, force: true });
  }
});

function tempRoot(): string {
  const root = mkdtempSync(join(tmpdir(), 'nexus3d-mcp-scene-'));
  roots.push(root);
  return root;
}

function baseDocument(): Record<string, unknown> {
  return JSON.parse(JSON.stringify(createSceneTemplate('minimal', 'Test Scene'))) as Record<string, unknown>;
}

function expectToolError(run: () => unknown): McpToolError {
  try {
    run();
  } catch (error) {
    expect(error).toBeInstanceOf(McpToolError);
    return error as McpToolError;
  }
  throw new Error('Expected an McpToolError.');
}

function asRecord(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
}

function records(value: unknown): Record<string, unknown>[] {
  return Array.isArray(value) ? value.filter((entry): entry is Record<string, unknown> => entry !== null && typeof entry === 'object' && !Array.isArray(entry)) : [];
}

describe('MCP project path helpers', () => {
  it('resolves project-relative paths and rejects absolute paths and escapes', () => {
    const root = tempRoot();
    const resolved = resolveProjectFilePath(root, 'scenes//main.json');
    expect(resolved.display).toBe('scenes/main.json');
    expect(resolved.absolute.endsWith(join('scenes', 'main.json'))).toBe(true);
    expect(resolveProjectFilePath(root, 'a/../b.json').display).toBe('b.json');
    expect(resolveProjectFilePath(root, 'dir..name/file.json').display).toBe('dir..name/file.json');
    const cases = ['', '   ', '../outside.json', '..\\outside.json', 'scenes/../../outside.json', '/abs.json', '\\abs.json', 'C:/abs.json', 'C:\\abs.json', 'bad\u0000name.json'];
    for (const value of cases) {
      const error = expectToolError(() => resolveProjectFilePath(root, value));
      expect(error.code, value).toBe('invalid-path');
    }
    const nonString = expectToolError(() => resolveProjectFilePath(root, 42 as unknown as string));
    expect(nonString.code).toBe('invalid-path');
  });

  it('rejects scene writes to non-JSON, protected, and dependency paths', () => {
    const root = tempRoot();
    expect(resolveSceneWritePath(root, 'scenes/main.json').display).toBe('scenes/main.json');
    expect(resolveSceneWritePath(root, 'nested/scene.JSON').display).toBe('nested/scene.JSON');
    const blocked = [
      'src/app.ts',
      'package.json',
      'package-lock.json',
      'npm-shrinkwrap.json',
      'nexus3d.config.json',
      'tsconfig.json',
      'tsconfig.build.json',
      'jsconfig.json',
      'node_modules/pkg/scene.json',
      '.git/scene.json',
      'scenes',
    ];
    for (const value of blocked) {
      const error = expectToolError(() => resolveSceneWritePath(root, value));
      expect(error.code, value).toBe('protected-path');
    }
    expect(expectToolError(() => resolveSceneWritePath(root, '../escape.json')).code).toBe('invalid-path');
  });

  it('rejects reads and writes that escape the project root through links', () => {
    const root = tempRoot();
    const outside = tempRoot();
    writeFileSync(join(outside, 'secret.txt'), 'outside', 'utf8');
    try {
      symlinkSync(outside, join(root, 'link'), process.platform === 'win32' ? 'junction' : 'dir');
    } catch {
      // Some environments do not allow directory links; the containment code still runs for normal paths.
      return;
    }
    expect(expectToolError(() => resolveProjectFilePath(root, 'link/escaped.json')).code).toBe('invalid-path');
    expect(expectToolError(() => readProjectTextFile(root, 'link/secret.txt')).code).toBe('invalid-path');
    expect(expectToolError(() => writeProjectTextFile(root, 'link/escaped.json', 'x')).code).toBe('invalid-path');
    expect(existsSync(join(outside, 'escaped.json'))).toBe(false);
    mkdirSync(join(root, 'real'));
    expect(resolveProjectFilePath(root, 'real/scene.json').display).toBe('real/scene.json');
  });

  it('reads project files and reports missing, directory, and non-string inputs', () => {
    const root = tempRoot();
    mkdirSync(join(root, 'scenes'));
    writeFileSync(join(root, 'scenes', 'main.json'), '{"schemaVersion":1}\n', 'utf8');
    const read = readProjectTextFile(root, 'scenes/main.json');
    expect(read.path.display).toBe('scenes/main.json');
    expect(read.text).toBe('{"schemaVersion":1}\n');
    expect(projectFileExists(root, 'scenes/main.json')).toBe(true);
    expect(projectFileExists(root, 'scenes/missing.json')).toBe(false);
    expect(expectToolError(() => readProjectTextFile(root, 'scenes/missing.json')).code).toBe('file-not-found');
    expect(expectToolError(() => readProjectTextFile(root, 'scenes')).code).toBe('file-unreadable');
    expect(expectToolError(() => readProjectTextFile(root, '../escape.json')).code).toBe('invalid-path');
  });

  it('writes files atomically, creates parent directories, and leaves no temporary files', () => {
    const root = tempRoot();
    writeProjectTextFile(root, 'nested/dir/scene.json', '{"one":1}\n');
    writeProjectTextFile(root, 'nested/dir/scene.json', '{"one":2}\n');
    expect(readFileSync(join(root, 'nested', 'dir', 'scene.json'), 'utf8')).toBe('{"one":2}\n');
    expect(readdirSync(join(root, 'nested', 'dir'))).toEqual(['scene.json']);
    expect(writeProjectTextFile(root, 'out/../out/other.json', 'ok').display).toBe('out/other.json');
    expect(expectToolError(() => writeProjectTextFile(root, '../escape.json', 'x')).code).toBe('invalid-path');
    expect(existsSync(join(tmpdir(), 'escape.json'))).toBe(false);
    writeFileSync(join(root, 'blocked'), 'file, not a directory');
    expect(expectToolError(() => writeProjectTextFile(root, 'blocked/scene.json', 'x')).code).toBe('io-error');
  });
});

describe('MCP scene validation helper', () => {
  it('validates documents and text with the engine scene validator', async () => {
    const valid = await validateSceneValue(baseDocument());
    expect(valid.valid).toBe(true);
    expect(valid.errors).toEqual([]);
    const invalid = await validateSceneValue({ schemaVersion: 1 });
    expect(invalid.valid).toBe(false);
    expect(invalid.errors.length).toBeGreaterThan(0);
    const unparsed = await validateSceneValue('not json');
    expect(unparsed.valid).toBe(false);
    expect(unparsed.issues.some((issue) => issue.code === 'invalid-document')).toBe(true);
  });
});

describe('MCP scene document changes', () => {
  it('applies top-level changes to a clone without changing the input document', () => {
    const document = baseDocument();
    const before = JSON.stringify(document);
    const result = applySceneDocumentChanges(document, {
      name: '  Renamed Scene  ',
      background: '#223344',
      environment: { preset: 'sunset', intensity: 1.4 },
      rendering: { toneMapping: { exposure: 1.25 }, pipeline: { bloom: { enabled: true, strength: 0.7 } } },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(JSON.stringify(document)).toBe(before);
    expect(result.document.name).toBe('Renamed Scene');
    expect(result.document.background).toBe('#223344');
    expect(result.document.environment).toEqual({ preset: 'sunset', textureId: null, intensity: 1.4, rotation: 0 });
    const rendering = asRecord(result.document.rendering);
    expect(asRecord(rendering.toneMapping).mode).toBe('aces');
    expect(asRecord(rendering.toneMapping).exposure).toBe(1.25);
    const pipeline = asRecord(rendering.pipeline);
    expect(asRecord(pipeline.bloom)).toMatchObject({ enabled: true, strength: 0.7 });
    expect(pipeline.quality).toBeDefined();
    expect(result.report).toMatchObject({
      nameChanged: true,
      backgroundChanged: true,
      environmentChanged: true,
      renderingChanged: true,
    });
    const cleared = applySceneDocumentChanges(result.document, { background: null, environment: null });
    expect(cleared.ok).toBe(true);
    if (cleared.ok) {
      expect(cleared.document.background).toBeNull();
      expect(cleared.document.environment).toBeNull();
    }
  });

  it('merges environment fields and clears the opposite source', () => {
    const document = baseDocument();
    const toTexture = applySceneDocumentChanges(document, { environment: { textureId: 'texture-1' } });
    expect(toTexture.ok).toBe(true);
    if (toTexture.ok) {
      expect(asRecord(toTexture.document.environment)).toMatchObject({ preset: null, textureId: 'texture-1', intensity: 0.8, rotation: 0 });
    }
    const toPreset = applySceneDocumentChanges(document, { environment: { preset: 'night' } });
    expect(toPreset.ok).toBe(true);
    if (toPreset.ok) {
      expect(asRecord(toPreset.document.environment)).toMatchObject({ preset: 'night', textureId: null, intensity: 0.8, rotation: 0 });
    }
    const fromNull = { ...baseDocument(), environment: null };
    const created = applySceneDocumentChanges(fromNull, { environment: { intensity: 2 } });
    expect(created.ok).toBe(true);
    if (created.ok) {
      expect(asRecord(created.document.environment)).toEqual({ preset: 'studio', textureId: null, intensity: 2, rotation: 0 });
    }
    const result = applySceneDocumentChanges(document, { environment: { preset: 'night', textureId: 'texture-1' } });
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(asRecord(result.document.environment)).toMatchObject({ preset: 'night', textureId: 'texture-1' });
    }
    const empty = applySceneDocumentChanges(document, { environment: {} });
    expect(empty.ok).toBe(false);
    if (!empty.ok) expect(empty.issues[0]?.path).toBe('changes.environment');
    const unknown = applySceneDocumentChanges(document, { environment: { exposure: 1 } });
    expect(unknown.ok).toBe(false);
    if (!unknown.ok) expect(unknown.issues[0]?.path).toBe('changes.environment.exposure');
  });

  it('updates cameras and the active camera', () => {
    const document = baseDocument();
    const result = applySceneDocumentChanges(document, {
      cameras: {
        update: [{ id: 'camera-1', fov: 35, position: [1, 2, 3], lookAt: [0, 1, 0] }],
        setActive: 'camera-1',
      },
    });
    expect(result.ok).toBe(true);
    if (result.ok) {
      const camera = records(result.document.cameras)[0];
      expect(camera).toMatchObject({ id: 'camera-1', fov: 35, position: [1, 2, 3], lookAt: [0, 1, 0] });
      expect(result.document.activeCameraId).toBe('camera-1');
      expect(result.report.cameras).toEqual({ updated: ['camera-1'], activeCameraId: 'camera-1' });
    }
    const missing = applySceneDocumentChanges(document, { cameras: { update: [{ id: 'camera-9', fov: 40 }] } });
    expect(missing.ok).toBe(false);
    if (!missing.ok) expect(missing.issues[0]?.path).toBe('changes.cameras.update[0].id');
    const duplicate = applySceneDocumentChanges(document, {
      cameras: { update: [{ id: 'camera-1', fov: 40 }, { id: 'camera-1', near: 1 }] },
    });
    expect(duplicate.ok).toBe(false);
    if (!duplicate.ok) expect(duplicate.issues[0]?.message).toContain('more than once');
    const badActive = applySceneDocumentChanges(document, { cameras: { setActive: 'camera-9' } });
    expect(badActive.ok).toBe(false);
    if (!badActive.ok) expect(badActive.issues[0]?.path).toBe('changes.cameras.setActive');
    const empty = applySceneDocumentChanges(document, { cameras: {} });
    expect(empty.ok).toBe(false);
    if (!empty.ok) expect(empty.issues[0]?.path).toBe('changes.cameras');
  });

  it('adds, updates, and removes lights with defaults and uniqueness checks', () => {
    const document = baseDocument();
    const added = applySceneDocumentChanges(document, {
      lights: {
        add: [
          { type: 'point', position: [1, 2, 3] },
          { id: 'sun', name: 'Sun', type: 'directional', intensity: 3 },
        ],
      },
    });
    expect(added.ok).toBe(true);
    if (!added.ok) return;
    const lights = records(added.document.lights);
    expect(lights).toHaveLength(4);
    const generated = lights[2];
    expect(generated).toMatchObject({ id: 'light-3', name: 'Light 3', type: 'point', intensity: 1, position: [1, 2, 3] });
    expect(lights[3]).toMatchObject({ id: 'sun', name: 'Sun', type: 'directional', intensity: 3 });
    expect(added.report.lights.added).toEqual(['light-3', 'sun']);

    const updated = applySceneDocumentChanges(added.document, {
      lights: { update: [{ id: 'light-3', intensity: 2.5, color: '#ffaa00' }, { id: 'sun', castShadow: true, shadowMapSize: 2048 }] },
    });
    expect(updated.ok).toBe(true);
    if (updated.ok) {
      const updatedLights = records(updated.document.lights);
      expect(updatedLights.find((light) => light.id === 'light-3')).toMatchObject({ intensity: 2.5, color: '#ffaa00', type: 'point' });
      expect(updatedLights.find((light) => light.id === 'sun')).toMatchObject({ castShadow: true, shadowMapSize: 2048 });
      expect(updated.report.lights.updated).toEqual(['light-3', 'sun']);
    }

    const removed = applySceneDocumentChanges(updated.ok ? updated.document : document, {
      lights: { remove: ['light-2', 'sun'] },
    });
    expect(removed.ok).toBe(true);
    if (removed.ok) {
      expect(records(removed.document.lights).map((light) => light.id)).toEqual(['light-1', 'light-3']);
      expect(removed.report.lights.removed).toEqual(['light-2', 'sun']);
    }

    const addThenUpdate = applySceneDocumentChanges(document, {
      lights: { add: [{ type: 'spot' }], update: [{ id: 'light-3', intensity: 4 }], remove: ['light-1'] },
    });
    expect(addThenUpdate.ok).toBe(true);
    if (addThenUpdate.ok) {
      expect(records(addThenUpdate.document.lights).find((light) => light.id === 'light-3')?.intensity).toBe(4);
    }

    const cases: { readonly changes: unknown; readonly path: string }[] = [
      { changes: { lights: { add: [{ id: 'light-1', type: 'point' }] } }, path: 'changes.lights.add[0].id' },
      { changes: { lights: { add: [{ id: 'material-1', type: 'point' }] } }, path: 'changes.lights.add[0].id' },
      { changes: { lights: { add: [{ id: 'x', type: 'laser' }] } }, path: 'changes.lights.add[0].type' },
      { changes: { lights: { add: [{ type: 'point', watts: 5 }] } }, path: 'changes.lights.add[0].watts' },
      { changes: { lights: { add: [{ id: 'x', name: '   ', type: 'point' }] } }, path: 'changes.lights.add[0].name' },
      { changes: { lights: { update: [{ id: 'light-1', type: 'spot' }] } }, path: 'changes.lights.update[0].type' },
      { changes: { lights: { update: [{ id: 'light-9', intensity: 1 }] } }, path: 'changes.lights.update[0].id' },
      { changes: { lights: { update: [{ id: 'light-1', intensity: 1 }, { id: 'light-1', intensity: 2 }] } }, path: 'changes.lights.update[1].id' },
      { changes: { lights: { remove: ['light-9'] } }, path: 'changes.lights.remove[0]' },
      { changes: { lights: { remove: ['light-1', 'light-1'] } }, path: 'changes.lights.remove[1]' },
      { changes: { lights: { remove: [''] } }, path: 'changes.lights.remove[0]' },
      { changes: { lights: {} }, path: 'changes.lights' },
      { changes: { lights: { add: 'point' } }, path: 'changes.lights.add' },
    ];
    for (const entry of cases) {
      const result = applySceneDocumentChanges(document, entry.changes);
      expect(result.ok, JSON.stringify(entry.changes)).toBe(false);
      if (!result.ok) {
        expect(result.issues[0]?.code).toBe('invalid-change');
        expect(result.issues[0]?.path).toBe(entry.path);
        expect(result.issues[0]?.hint).toBeDefined();
      }
    }
  });

  it('adds, updates, replaces material, duplicates, and removes objects', () => {
    const document = { ...baseDocument(), objects: [...records(baseDocument().objects), { id: 'object-9', name: 'Nine', geometry: { type: 'sphere' }, materialId: 'material-2' }] };
    const added = applySceneDocumentChanges(document, {
      objects: { add: [{ geometry: { type: 'sphere', radius: 0.5 }, materialId: 'material-2' }] },
    });
    expect(added.ok).toBe(true);
    if (!added.ok) return;
    const addedObjects = records(added.document.objects);
    expect(addedObjects[addedObjects.length - 1]).toEqual({
      id: 'object-10',
      name: 'Object 10',
      geometry: { type: 'sphere', radius: 0.5 },
      materialId: 'material-2',
      position: [0, 0, 0],
      rotation: [0, 0, 0],
      scale: [1, 1, 1],
      castShadow: true,
      receiveShadow: true,
      visible: true,
    });
    expect(added.report.objects.added).toEqual(['object-10']);

    const updated = applySceneDocumentChanges(added.document, {
      objects: {
        update: [{ id: 'object-10', position: [1, 2, 3], visible: false, castShadow: false }],
        replaceMaterial: [{ id: 'object-10', materialId: 'material-1' }],
        duplicate: [
          { id: 'object-10', position: [4, 5, 6] },
          { id: 'object-10', newId: 'lamp', name: 'Lamp', scale: [2, 2, 2] },
        ],
      },
    });
    expect(updated.ok).toBe(true);
    if (!updated.ok) return;
    const objects = records(updated.document.objects);
    expect(objects.find((object) => object.id === 'object-10')).toMatchObject({
      position: [1, 2, 3],
      visible: false,
      castShadow: false,
      materialId: 'material-1',
    });
    const firstCopy = objects.find((object) => object.id === 'object-10-copy');
    expect(firstCopy).toMatchObject({
      name: 'Object 10 copy',
      position: [4, 5, 6],
      geometry: { type: 'sphere', radius: 0.5 },
      materialId: 'material-1',
    });
    expect(objects.find((object) => object.id === 'lamp')).toMatchObject({ name: 'Lamp', scale: [2, 2, 2], position: [1, 2, 3] });
    expect(updated.report.objects.updated).toEqual(['object-10']);
    expect(updated.report.objects.replacedMaterial).toEqual(['object-10']);
    expect(updated.report.objects.duplicated).toEqual([
      { sourceId: 'object-10', objectId: 'object-10-copy', name: 'Object 10 copy' },
      { sourceId: 'object-10', objectId: 'lamp', name: 'Lamp' },
    ]);
    const again = applySceneDocumentChanges(updated.document, { objects: { duplicate: [{ id: 'object-10' }, { id: 'object-10' }] } });
    expect(again.ok).toBe(true);
    if (again.ok) {
      const ids = records(again.document.objects).map((object) => object.id);
      expect(ids).toContain('object-10-copy-2');
      expect(ids).toContain('object-10-copy-3');
    }

    const removed = applySceneDocumentChanges(updated.document, { objects: { remove: ['lamp', 'object-10-copy'] } });
    expect(removed.ok).toBe(true);
    if (removed.ok) {
      expect(removed.report.objects.removed).toEqual(['lamp', 'object-10-copy']);
      expect(records(removed.document.objects).some((object) => object.id === 'lamp')).toBe(false);
    }

    const withLod = {
      ...baseDocument(),
      lods: [{ id: 'lod-1', name: 'LOD', levels: [{ distance: 10, objectId: 'object-2' }] }],
    };
    const blocked = applySceneDocumentChanges(withLod, { objects: { remove: ['object-2'] } });
    expect(blocked.ok).toBe(false);
    if (!blocked.ok) {
      expect(blocked.issues[0]?.path).toBe('changes.objects.remove[0]');
      expect(blocked.issues[0]?.message).toContain('LOD group "lod-1"');
    }

    const cases: { readonly changes: unknown; readonly path: string }[] = [
      { changes: { objects: { add: [{ materialId: 'material-1' }] } }, path: 'changes.objects.add[0].geometry' },
      { changes: { objects: { add: [{ geometry: { type: 'box' } }] } }, path: 'changes.objects.add[0].materialId' },
      { changes: { objects: { add: [{ geometry: { type: 'box' }, materialId: 'material-99' }] } }, path: 'changes.objects.add[0].materialId' },
      { changes: { objects: { add: [{ geometry: { type: 'box' }, materialId: 'material-1', id: 'material-2' }] } }, path: 'changes.objects.add[0].id' },
      { changes: { objects: { add: [{ geometry: { type: 'box' }, materialId: 'material-1', id: 'object-2' }] } }, path: 'changes.objects.add[0].id' },
      { changes: { objects: { add: [{ geometry: { type: 'box' }, materialId: 'material-1', color: 'red' }] } }, path: 'changes.objects.add[0].color' },
      { changes: { objects: { update: [{ id: 'object-1', materialId: 'material-2' }] } }, path: 'changes.objects.update[0].materialId' },
      { changes: { objects: { update: [{ id: 'object-99', visible: false }] } }, path: 'changes.objects.update[0].id' },
      { changes: { objects: { update: [{ id: 'object-1', visible: false }, { id: 'object-1', castShadow: true }] } }, path: 'changes.objects.update[1].id' },
      { changes: { objects: { replaceMaterial: [{ id: 'object-99', materialId: 'material-2' }] } }, path: 'changes.objects.replaceMaterial[0].id' },
      { changes: { objects: { replaceMaterial: [{ id: 'object-1', materialId: 'material-99' }] } }, path: 'changes.objects.replaceMaterial[0].materialId' },
      { changes: { objects: { duplicate: [{ id: 'object-99' }] } }, path: 'changes.objects.duplicate[0].id' },
      { changes: { objects: { duplicate: [{ id: 'object-1', newId: 'object-2' }] } }, path: 'changes.objects.duplicate[0].newId' },
      { changes: { objects: { remove: ['object-99'] } }, path: 'changes.objects.remove[0]' },
      { changes: { objects: { remove: ['object-1', 'object-1'] } }, path: 'changes.objects.remove[1]' },
      { changes: { objects: {} }, path: 'changes.objects' },
    ];
    for (const entry of cases) {
      const result = applySceneDocumentChanges(document, entry.changes);
      expect(result.ok, JSON.stringify(entry.changes)).toBe(false);
      if (!result.ok) {
        expect(result.issues[0]?.path).toBe(entry.path);
        expect(result.issues[0]?.message.length).toBeGreaterThan(4);
      }
    }
  });

  it('rejects empty and malformed change sets with a path', () => {
    const document = baseDocument();
    const cases: { readonly changes: unknown; readonly path: string }[] = [
      { changes: null, path: 'changes' },
      { changes: [], path: 'changes' },
      { changes: {}, path: 'changes' },
      { changes: { unknown: true }, path: 'changes.unknown' },
      { changes: { name: '' }, path: 'changes.name' },
      { changes: { name: '   ' }, path: 'changes.name' },
      { changes: { name: 5 }, path: 'changes.name' },
      { changes: { background: true }, path: 'changes.background' },
      { changes: { background: Number.NaN }, path: 'changes.background' },
      { changes: { rendering: {} }, path: 'changes.rendering' },
      { changes: { rendering: { quality: 'low' } }, path: 'changes.rendering.quality' },
      { changes: { rendering: { toneMapping: 'aces' } }, path: 'changes.rendering.toneMapping' },
      { changes: { cameras: [] }, path: 'changes.cameras' },
      { changes: { cameras: { update: {} } }, path: 'changes.cameras.update' },
      { changes: { lights: [] }, path: 'changes.lights' },
      { changes: { objects: [] }, path: 'changes.objects' },
    ];
    for (const entry of cases) {
      const result = applySceneDocumentChanges(document, entry.changes);
      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.issues).toHaveLength(1);
        expect(result.issues[0]?.code).toBe('invalid-change');
        expect(result.issues[0]?.path).toBe(entry.path);
      }
    }
  });

  it('lets the engine validator reject bad field values in the modified document', async () => {
    const document = baseDocument();
    const badType = applySceneDocumentChanges(document, { lights: { update: [{ id: 'light-1', intensity: 'very bright' }] } });
    expect(badType.ok).toBe(true);
    if (badType.ok) {
      const report = await validateSceneValue(badType.document);
      expect(report.valid).toBe(false);
      expect(report.issues.some((issue) => issue.code === 'invalid-field' && issue.path.includes('lights'))).toBe(true);
    }
    const badGeometry = applySceneDocumentChanges(document, {
      objects: { add: [{ geometry: { type: 'cone', radius: 1 }, materialId: 'material-1' }] },
    });
    expect(badGeometry.ok).toBe(true);
    if (badGeometry.ok) {
      const report = await validateSceneValue(badGeometry.document);
      expect(report.valid).toBe(false);
      expect(report.issues.some((issue) => issue.code === 'invalid-field')).toBe(true);
    }
    const valid = applySceneDocumentChanges(document, {
      lights: { add: [{ type: 'spot', position: [1, 2, 3], target: [0, 0, 0] }] },
      objects: { add: [{ geometry: { type: 'plane', width: 4, height: 4 }, materialId: 'material-1', position: [0, 0, 0] }] },
    });
    expect(valid.ok).toBe(true);
    if (valid.ok) {
      const report = await validateSceneValue(valid.document);
      expect(report.valid).toBe(true);
      expect(serializeSceneDocument(valid.document as never)).toContain('"lights"');
    }
  });
});
