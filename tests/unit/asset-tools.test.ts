import type { WebGPURenderer } from 'three/webgpu';
import {
  AnimationClip,
  BoxGeometry,
  BufferGeometry,
  DataTexture,
  Float32BufferAttribute,
  Group,
  InstancedMesh,
  LOD,
  Mesh,
  MeshStandardMaterial,
  Texture,
  VectorKeyframeTrack,
} from 'three';
import type { Material, Texture as ThreeTexture } from 'three';
import { describe, expect, it, vi } from 'vitest';
import { AssetTemplate } from '../../src/assets/AssetTemplate.js';
import { inspectAssetTemplate, optimizeAssetTemplate, validateAssetTemplate } from '../../src/assets/AssetTools.js';
import { NexusError } from '../../src/core/errors.js';
import { MaterialLibrary } from '../../src/materials/MaterialLibrary.js';
import { TextureManager } from '../../src/textures/TextureManager.js';

function makeLibrary(): { materials: MaterialLibrary; textures: TextureManager } {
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
  return { materials, textures };
}

function makeTemplate(
  library: { materials: MaterialLibrary },
  root: Group,
  geometries: Iterable<BufferGeometry>,
  materials: Iterable<Material>,
  textures: Iterable<ThreeTexture>,
  animations: readonly AnimationClip[] = [],
): AssetTemplate {
  return AssetTemplate.create(
    root,
    { geometries: new Set(geometries), materials: new Set(materials), textures: new Set(textures) },
    animations,
    { format: 'gltf', bytes: 2048, url: 'blob:test-asset', name: 'Test asset' },
    {
      materialLibrary: library.materials,
      onTemplateDisposed: () => undefined,
      onInstanceCreated: () => undefined,
      onInstanceDisposed: () => undefined,
      isManagerDisposed: () => false,
    },
  );
}

function makeDecalTexture(): DataTexture {
  const data = new Uint8Array(4 * 4 * 4).fill(200);
  const texture = new DataTexture(data, 4, 4);
  texture.name = 'Panel texture';
  texture.needsUpdate = true;
  return texture;
}

function triangleCount(geometry: BufferGeometry): number {
  const position = geometry.getAttribute('position');
  const count = geometry.index !== null ? geometry.index.count : (position?.count ?? 0);
  return Math.floor(count / 3);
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

describe('asset inspection, validation, and optimization', () => {
  it('inspects hierarchy, geometry, materials, textures, and animations', () => {
    const library = makeLibrary();
    const material = new MeshStandardMaterial({ name: 'Panel paint', roughness: 0.6 });
    const texture = makeDecalTexture();
    material.map = texture;
    const geometryA = new BoxGeometry(0.6, 0.4, 0.03, 3, 2, 1);
    const geometryB = new BoxGeometry(0.3, 0.3, 0.03);
    const root = new Group();
    root.name = 'Root';
    const frame = new Group();
    frame.name = 'Frame';
    root.add(frame);
    const panel = new Mesh(geometryA, material);
    panel.name = 'Panel';
    panel.position.set(0, 0.5, 0);
    frame.add(panel);
    const lid = new Mesh(geometryB, material);
    lid.name = 'Lid';
    lid.position.set(0.6, 0.5, 0);
    root.add(lid);
    const clip = new AnimationClip('Open', 1, [
      new VectorKeyframeTrack('Lid.position', [0, 1], [0.6, 0.5, 0, 0.6, 0.7, 0]),
    ]);
    const template = makeTemplate(library, root, [geometryA, geometryB], [material], [texture], [clip]);
    const inspection = inspectAssetTemplate(template);
    expect(inspection.name).toBe('Test asset');
    expect(inspection.format).toBe('gltf');
    expect(inspection.nodes.map((node) => node.name)).toEqual(['Root', 'Frame', 'Panel', 'Lid']);
    expect(inspection.meshes).toHaveLength(2);
    expect(inspection.meshes[0]?.attributes).toEqual(['normal', 'position', 'uv']);
    expect(inspection.triangles).toBe(triangleCount(geometryA) + triangleCount(geometryB));
    expect(inspection.vertices).toBeGreaterThan(0);
    expect(inspection.drawCalls).toBe(2);
    expect(inspection.materials).toHaveLength(1);
    expect(inspection.materials[0]?.name).toBe('Panel paint');
    expect(inspection.materials[0]?.type).toBe('MeshStandardMaterial');
    expect(inspection.materials[0]?.textureSlots).toContain('map');
    // A default PBR material has emissiveIntensity 1 with a black emissive color and must not report emission.
    expect(inspection.materials[0]?.features).not.toContain('emissive');
    expect(inspection.materials[0]?.features).toContain('base-color-map');
    expect(inspection.textures[0]?.width).toBe(4);
    expect(inspection.textures[0]?.slots).toContain('map');
    expect(inspection.animations).toEqual([{ name: 'Open', duration: 1, tracks: 1, unresolvedTracks: 0 }]);
    expect(inspection.bounds.size[0]).toBeGreaterThan(0.8);
    expect(inspection.bounds.size[1]).toBeCloseTo(0.4, 5);
    expect(inspection.lodGroups).toBe(0);
    expect(template.stats.meshes).toBe(2);
  });

  it('validates clean assets and reports actionable issues for broken assets', () => {
    const library = makeLibrary();
    const material = new MeshStandardMaterial({ name: 'Clean paint' });
    material.map = makeDecalTexture();
    const geometry = new BoxGeometry(0.5, 0.5, 0.5);
    const root = new Group();
    root.name = 'Clean';
    root.add(new Mesh(geometry, material));
    const clean = makeTemplate(library, root, [geometry], [material], []);
    const cleanReport = validateAssetTemplate(clean);
    expect(cleanReport.passed).toBe(true);
    expect(cleanReport.counts.error).toBe(0);
    expect(cleanReport.score).toBe(100);
    const requireAnimations = validateAssetTemplate(clean, { requireAnimations: true });
    expect(requireAnimations.issues.some((issue) => issue.code === 'missing-animation-clips')).toBe(true);

    // Broken asset: positions only, textured material without an image, and a track to a missing node.
    const brokenGeometry = new BufferGeometry();
    brokenGeometry.setAttribute('position', new Float32BufferAttribute([0, 0, 0, 1, 0, 0, 0, 1, 0], 3));
    const emptyTexture = new Texture();
    emptyTexture.name = 'Missing image';
    const brokenMaterial = new MeshStandardMaterial({ name: 'Broken paint' });
    brokenMaterial.map = emptyTexture;
    const brokenRoot = new Group();
    brokenRoot.name = 'Broken';
    const brokenMesh = new Mesh(brokenGeometry, brokenMaterial);
    brokenMesh.name = 'Broken mesh';
    brokenRoot.add(brokenMesh);
    // A second mesh with an untextured material and no UVs must not be reported as missing UVs.
    const plainGeometry = new BufferGeometry();
    plainGeometry.setAttribute('position', new Float32BufferAttribute([0, 0, 0, 0.5, 0, 0, 0, 0.5, 0], 3));
    plainGeometry.setAttribute('normal', new Float32BufferAttribute([0, 0, 1, 0, 0, 1, 0, 0, 1], 3));
    const plainMaterial = new MeshStandardMaterial({ name: 'Plain paint' });
    const plainMesh = new Mesh(plainGeometry, plainMaterial);
    plainMesh.name = 'Plain mesh';
    brokenRoot.add(plainMesh);
    const clip = new AnimationClip('Ghost', 1, [new VectorKeyframeTrack('Ghost.position', [0, 1], [0, 0, 0, 0, 1, 0])]);
    const broken = makeTemplate(library, brokenRoot, [brokenGeometry, plainGeometry], [brokenMaterial, plainMaterial], [], [clip]);
    const report = validateAssetTemplate(broken);
    const codes = report.issues.map((issue) => issue.code);
    expect(codes).toContain('missing-normals');
    expect(codes).toContain('missing-texture-image');
    expect(codes).toContain('unresolved-animation-track');
    expect(report.passed).toBe(true);
    expect(report.counts.warning).toBeGreaterThanOrEqual(3);
    expect(report.score).toBeLessThan(100);
    for (const issue of report.issues) {
      expect(issue.suggestion.length).toBeGreaterThan(0);
    }
    // Missing uv is reported only for the mesh whose own material uses textures.
    const uvIssues = report.issues.filter((issue) => issue.code === 'missing-uvs');
    expect(uvIssues).toHaveLength(1);
    expect(uvIssues[0]?.path).toContain('Broken mesh');
    expect(uvIssues.some((issue) => issue.path?.includes('Plain mesh') === true)).toBe(false);
    expectNexusError(
      () => validateAssetTemplate(clean, { maxTextureSize: 1 }),
      'INVALID_OPTION',
      'asset.validate.maxTextureSize',
    );
  });

  it('generates tangents, merges static siblings, builds LOD chains, and refreshes stats', async () => {
    const library = makeLibrary();
    const sourceMaterial = new MeshStandardMaterial({ name: 'Hull paint', roughness: 0.5 });
    const geometryA = new BoxGeometry(1, 1, 1, 12, 12, 12);
    const geometryB = new BoxGeometry(1, 1, 1, 12, 12, 12);
    const root = new Group();
    root.name = 'Hull';
    const first = new Mesh(geometryA, sourceMaterial);
    first.name = 'Plate A';
    first.position.set(-0.6, 0, 0);
    root.add(first);
    const second = new Mesh(geometryB, sourceMaterial);
    second.name = 'Plate B';
    second.position.set(0.6, 0, 0);
    root.add(second);
    const template = makeTemplate(library, root, [geometryA, geometryB], [sourceMaterial], []);
    const beforeTriangles = triangleCount(geometryA) + triangleCount(geometryB);
    const report = await optimizeAssetTemplate(template, { lods: true, lodLevels: 1, lodMinTriangles: 200 });
    expect(report.tangentsGenerated).toBe(2);
    expect(report.mergedMeshes).toBe(1);
    expect(report.lodChains).toBe(1);
    expect(report.lodMeshes).toBe(1);
    expect(report.unchanged).toBe(false);
    expect(report.before.triangles).toBe(beforeTriangles);
    expect(report.after.triangles).toBe(beforeTriangles);
    expect(report.after.lodGroups).toBe(1);
    expect(report.after.drawCalls).toBe(1);

    const inspection = inspectAssetTemplate(template);
    expect(inspection.lodGroups).toBe(1);
    expect(inspection.meshes).toHaveLength(1);
    expect(inspection.meshes[0]?.attributes).toContain('tangent');
    const lod = root.children[0] as LOD;
    expect(lod.isLOD).toBe(true);
    expect(lod.levels).toHaveLength(2);
    const simplified = lod.levels[1]?.object as Mesh;
    expect(triangleCount(simplified.geometry as BufferGeometry)).toBeLessThan(beforeTriangles);
    // Stats count only the active LOD level, so they match inspect() after optimization.
    expect(template.stats.meshes).toBe(1);
    expect(template.stats.triangles).toBe(beforeTriangles);
    expect(inspection.triangles).toBe(beforeTriangles);

    // A second run without options reports no further changes.
    const again = await optimizeAssetTemplate(template, { tangents: false, mergeStatic: false });
    expect(again.unchanged).toBe(true);

    await expect(optimizeAssetTemplate(template, { lodLevels: 9 })).rejects.toMatchObject({
      code: 'INVALID_OPTION',
      path: 'asset.optimize.lodLevels',
    });
  });

  it('flags emission only for real emissive colors and reports material features', () => {
    const library = makeLibrary();
    const geometry = new BoxGeometry(0.4, 0.4, 0.4);
    const blackEmissive = new MeshStandardMaterial({ name: 'Black emissive', emissiveIntensity: 5 });
    const litEmissive = new MeshStandardMaterial({ name: 'Lit emissive', emissive: 0x3366ff, emissiveIntensity: 2 });
    const root = new Group();
    root.name = 'Lights';
    const first = new Mesh(geometry, blackEmissive);
    first.name = 'Lamp off';
    const second = new Mesh(geometry, litEmissive);
    second.name = 'Lamp on';
    second.position.set(1, 0, 0);
    root.add(first, second);
    const template = makeTemplate(library, root, [geometry], [blackEmissive, litEmissive], []);
    const inspection = inspectAssetTemplate(template);
    const off = inspection.materials.find((material) => material.name === 'Black emissive');
    const on = inspection.materials.find((material) => material.name === 'Lit emissive');
    expect(off?.features).not.toContain('emissive');
    expect(on?.features).toContain('emissive');
  });

  it('keeps animated, instanced, and hidden nodes out of merging and LOD chains', async () => {
    const library = makeLibrary();
    const sourceMaterial = new MeshStandardMaterial({ name: 'Rig paint', roughness: 0.5 });
    const doorGeometry = new BoxGeometry(0.5, 1, 0.1, 10, 10, 2);
    const frameGeometry = new BoxGeometry(0.6, 1.1, 0.08, 10, 10, 2);
    const root = new Group();
    root.name = 'Cabinet';
    const door = new Mesh(doorGeometry, sourceMaterial);
    door.name = 'Door';
    door.position.set(-0.4, 0.5, 0);
    root.add(door);
    const frame = new Mesh(frameGeometry, sourceMaterial);
    frame.name = 'Frame';
    frame.position.set(0.4, 0.5, 0);
    root.add(frame);
    const bolts = new InstancedMesh(new BoxGeometry(0.05, 0.05, 0.05), sourceMaterial, 4);
    bolts.name = 'Bolts';
    bolts.position.set(0, 0.2, 0.2);
    root.add(bolts);
    const hidden = new Mesh(new BoxGeometry(0.2, 0.2, 0.2), sourceMaterial);
    hidden.name = 'Hidden vent';
    hidden.visible = false;
    hidden.position.set(0, 1.4, 0);
    root.add(hidden);
    const clip = new AnimationClip('Open', 1, [new VectorKeyframeTrack('Door.position', [0, 1], [-0.4, 0.5, 0, -0.4, 0.9, 0])]);
    const template = makeTemplate(library, root, [doorGeometry, frameGeometry, bolts.geometry, hidden.geometry], [sourceMaterial], [], [clip]);
    const report = await optimizeAssetTemplate(template, { tangents: false, lods: true, lodLevels: 1, lodMinTriangles: 200 });
    // Door is animated, Bolts is instanced, and Hidden vent is invisible: none may merge or become a LOD.
    expect(report.mergedMeshes).toBe(0);
    expect(report.lodChains).toBe(1);
    expect(root.children).toContain(door);
    expect(root.children).toContain(bolts);
    expect(root.children).toContain(hidden);
    expect(bolts.count).toBe(4);
    expect(hidden.visible).toBe(false);
    expect((door as unknown as { isLOD?: boolean }).isLOD).not.toBe(true);
    const lod = root.children.find((child) => (child as unknown as { isLOD?: boolean }).isLOD === true) as LOD | undefined;
    expect(lod?.name).toBe('Frame');
    // Frame keeps its position on the LOD wrapper, while its child mesh sits at the origin.
    expect(lod?.position.x).toBeCloseTo(0.4, 5);
    expect((lod?.levels[0]?.object as Mesh | undefined)?.position.x).toBe(0);
    const inspection = inspectAssetTemplate(template);
    expect(inspection.meshes.map((mesh) => mesh.name)).toEqual(expect.arrayContaining(['Door', 'Bolts', 'Hidden vent', 'Frame']));
  });
});
