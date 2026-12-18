import { MeshStandardMaterial } from 'three';
import type {
  CustomMaterialOptions,
  MaterialCompileReport,
  MaterialCompileResult,
  MaterialCompileStatus,
  MaterialKind,
  MaterialLibraryApi,
  MaterialLibrarySnapshot,
  MaterialOptions,
  MaterialPreset,
  MaterialSide,
  MaterialType,
  Nexus,
  NexusMaterial,
  NexusTexture,
  ProceduralTextureOptions,
  ProceduralTextureType,
  ShaderCacheSnapshot,
  SubsurfaceOptions,
  TextureLoadOptions,
  TextureManagerApi,
  TextureManagerSnapshot,
  TextureWrap,
} from 'nexus3d';

export async function setupMaterials(nx: Nexus): Promise<MaterialCompileReport> {
  const textures: TextureManagerApi = nx.textures;
  const pattern: ProceduralTextureType = 'checker';
  const wrap: TextureWrap = 'repeat';
  const textureOptions: ProceduralTextureOptions = {
    type: pattern,
    name: 'Tiles',
    width: 256,
    height: 256,
    cells: 8,
    colorA: '#394456',
    colorB: '#11151d',
    strength: 1,
    repeat: [4, 4],
    offset: [0, 0],
    wrap,
  };
  const tiles: NexusTexture = textures.create(textureOptions);
  const normalMap: NexusTexture = textures.create({ type: 'normal', repeat: [4, 4] });
  const loadOptions: TextureLoadOptions = {
    name: 'Wall albedo',
    repeat: [2, 2],
    offset: [0, 0],
    wrap: 'clamp',
  };
  const wallTexture: NexusTexture = await textures.load('/textures/wall.png', loadOptions);
  const textureSnapshot: TextureManagerSnapshot = textures.snapshot();
  const textureList: readonly NexusTexture[] = textures.list();
  console.log(textureSnapshot.count, textureSnapshot.live, textureSnapshot.procedural, textureSnapshot.loaded, textureList.length);

  const library: MaterialLibraryApi = nx.materials;
  const subsurface: SubsurfaceOptions = {
    color: '#ff5a36',
    distortion: 0.1,
    ambient: 0.05,
    attenuation: 0.5,
    power: 2,
    scale: 10,
  };
  const preset: MaterialPreset = 'subsurface';
  const type: MaterialType = 'subsurface';
  const side: MaterialSide = 'double';
  const materialOptions: MaterialOptions = {
    preset,
    type,
    name: 'Skin',
    color: '#e6a58a',
    metalness: 0,
    roughness: 0.55,
    emissive: '#000000',
    emissiveIntensity: 1,
    opacity: 1,
    transparent: false,
    alphaTest: 0,
    depthWrite: true,
    side,
    map: tiles,
    normalMap,
    normalScale: [0.5, 0.5],
    subsurface,
  };
  const skin: NexusMaterial = library.create(materialOptions);
  const wall: NexusMaterial = library.create({ name: 'Wall', map: wallTexture, roughness: 0.8 });
  const kind: MaterialKind = skin.type;
  console.log(skin.id, skin.name, kind, skin.preset, skin.custom, skin.disposed, wall.id);

  const threeMaterial = new MeshStandardMaterial({ color: '#ff7a59', roughness: 0.4 });
  const customOptions: CustomMaterialOptions = { name: 'Custom paint' };
  const custom: NexusMaterial = library.createCustom(threeMaterial, customOptions);
  const report: MaterialCompileReport = await library.compile([skin, wall, custom]);
  const first: MaterialCompileResult | undefined = report.results[0];
  const status: MaterialCompileStatus | undefined = first?.status;
  for (const result of report.results) {
    console.log(result.materialId, result.name, result.type, result.backend, result.status, result.cached, result.limit);
  }
  const snapshot: MaterialLibrarySnapshot = library.snapshot();
  const shaderCache: ShaderCacheSnapshot = snapshot.shaderCache;
  console.log(
    report.backend,
    report.compiled,
    report.unsupported,
    status,
    snapshot.materials,
    snapshot.builtIn,
    snapshot.custom,
    snapshot.cacheHits,
    shaderCache.backend,
    shaderCache.entries,
    shaderCache.compiled,
    shaderCache.unsupported,
    shaderCache.hits,
    library.list().length,
  );

  library.disposeCustom(custom);
  console.log(skin.disposed, custom.disposed);
  return report;
}
