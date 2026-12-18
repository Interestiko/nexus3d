import type {
  AssetAnimationOptions,
  AssetDecoderPaths,
  AssetFormat,
  AssetInstantiateOptions,
  AssetLoadOptions,
  AssetManagerApi,
  AssetManagerSnapshot,
  AssetProgress,
  AssetStats,
  DecoderPathOption,
  Nexus,
  NexusAsset,
  NexusAssetInstance,
  NexusScene,
} from 'nexus3d';

export async function loadAsset(nx: Nexus, scene: NexusScene): Promise<NexusAsset> {
  const decoderPaths: AssetDecoderPaths = { draco: '/decoders/draco', ktx2: '/decoders/ktx2' };
  const decoderPath: DecoderPathOption = decoderPaths;
  const assets: AssetManagerApi = nx.assets;
  const controller = new AbortController();
  const loadOptions: AssetLoadOptions = {
    cacheKey: 'robot',
    headers: { Accept: 'model/gltf-binary' },
    signal: controller.signal,
    onProgress: (progress: AssetProgress): void => {
      console.log(progress.phase, progress.loaded, progress.total, progress.ratio);
    },
  };
  const asset: NexusAsset = await assets.load('/models/robot.glb', loadOptions);
  const format: AssetFormat = asset.format;
  const stats: AssetStats = asset.stats;
  console.log(
    decoderPath,
    format,
    asset.id,
    asset.name,
    asset.url,
    asset.disposed,
    asset.materials.length,
    asset.animationNames,
    stats.format,
    stats.bytes,
    stats.nodes,
    stats.meshes,
    stats.geometries,
    stats.materials,
    stats.textures,
    stats.compressedTextures,
    stats.animations,
    stats.animationNames,
    stats.triangles,
  );

  const instantiateOptions: AssetInstantiateOptions = {
    scene,
    name: 'Robot instance',
    position: [0, 1, 0],
    rotation: [0, 30, 0],
    scale: 1.2,
    castShadow: true,
    receiveShadow: true,
    visible: true,
    autoplay: 'Idle',
  };
  const instance: NexusAssetInstance = asset.instantiate(instantiateOptions);
  const animationOptions: AssetAnimationOptions = { loop: 'repeat', speed: 1 };
  instance.playAnimation('Walk', animationOptions);
  instance
    .setPosition(1, 1, 0)
    .setRotation(0, 45, 0)
    .setScale(1, 1, 1)
    .setVisible(true)
    .updateAnimation(1 / 60);
  console.log(
    instance.id,
    instance.name,
    instance.assetId,
    instance.object,
    instance.materials.length,
    instance.animationNames,
    instance.disposed,
    instance.activeAnimation,
  );
  instance.stopAnimation();

  const snapshot: AssetManagerSnapshot = assets.snapshot();
  console.log(
    snapshot.assets,
    snapshot.templates,
    snapshot.instances,
    snapshot.downloads,
    snapshot.cacheHits,
    snapshot.parses,
    snapshot.cancelled,
    snapshot.failed,
    snapshot.pending,
    snapshot.cacheEntries,
    snapshot.geometries,
    snapshot.materials,
    snapshot.textures,
    snapshot.animations,
    assets.list().length,
    assets.listInstances().length,
  );

  assets.clearCache();
  instance.dispose();
  asset.dispose();
  console.log(asset.disposed, instance.disposed);
  return asset;
}
