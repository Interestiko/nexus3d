import type {
  BatchOptions,
  BatchPart,
  BatchState,
  BatchingApi,
  BatchingState,
  CullingOptions,
  CullingState,
  InstanceGroupOptions,
  InstanceGroupState,
  InstanceTransform,
  InstancingApi,
  InstancingState,
  Nexus,
  NexusBatch,
  NexusInstanceGroup,
  NexusOccluder,
  NexusScene,
  NexusWorld,
  OccluderOptions,
  OccluderState,
  PrecipitationType,
  SectorCullReason,
  SectorInfo,
  SectorSnapshot,
  SectorsApi,
  SkyApi,
  SkyOptions,
  SkyState,
  StreamingApi,
  StreamingOptions,
  StreamingState,
  TerrainApi,
  TerrainOptions,
  TerrainState,
  VegetationApi,
  VegetationOptions,
  VegetationState,
  WaterApi,
  WaterOptions,
  WaterState,
  WeatherApi,
  WeatherOptions,
  WeatherState,
  WeatherType,
  WorldGeometryKind,
  WorldManagerApi,
  WorldManagerSnapshot,
  WorldMeasurement,
  WorldOptions,
  WorldSnapshot,
  WorldTier,
} from 'nexus3d';

export function createIslandWorld(nx: Nexus, scene: NexusScene): NexusWorld {
  const worlds: WorldManagerApi = nx.worlds;
  const tier: WorldTier = 'medium';
  const supportedTiers: readonly WorldTier[] = worlds.supportedTiers;
  const skyOptions: SkyOptions = {
    timeOfDay: 10.5,
    azimuth: -150,
    sunIntensity: 1,
    environmentIntensity: 1,
    cloudSpeed: 1,
    radius: 260,
  };
  const weatherOptions: WeatherOptions = {
    type: 'clear',
    intensity: 1,
    transitionSeconds: 2,
    wind: 0.4,
  };
  const terrainOptions: TerrainOptions = { heightScale: 1, hills: 1, seed: 1337 };
  const vegetationOptions: VegetationOptions = { enabled: true, density: 1 };
  const waterOptions: WaterOptions = {
    enabled: true,
    level: 0,
    color: '#2f6f9a',
    opacity: 0.82,
    waveScale: 0.36,
    waveSpeed: 1,
  };
  const streamingOptions: StreamingOptions = { enabled: true, radius: 28 };
  const cullingOptions: CullingOptions = { frustum: true, occlusion: true };
  const options: WorldOptions = {
    name: 'Island',
    tier,
    seed: 1337,
    size: 96,
    sky: skyOptions,
    weather: weatherOptions,
    terrain: terrainOptions,
    vegetation: vegetationOptions,
    water: waterOptions,
    streaming: streamingOptions,
    culling: cullingOptions,
  };
  const world: NexusWorld = worlds.create(scene, options);

  const sky: SkyApi = world.sky;
  sky.configure({
    timeOfDay: 17.5,
    azimuth: -140,
    sunIntensity: 1.2,
    environmentIntensity: 0.9,
    cloudSpeed: 0.8,
    radius: 300,
  });
  const skyState: SkyState = sky.snapshot();
  console.log(
    skyState.timeOfDay,
    skyState.azimuth,
    skyState.sunDirection,
    skyState.sunElevation,
    skyState.sunColor,
    skyState.zenithColor,
    skyState.horizonColor,
    skyState.groundColor,
    skyState.cloudCover,
    skyState.cloudOpacity,
    skyState.cloudOffset,
    skyState.cloudSpeed,
    skyState.sunIntensity,
    skyState.sunVisible,
    skyState.hemisphereIntensity,
    skyState.environmentPreset,
    skyState.environmentIntensity,
    skyState.radius,
    skyState.wind,
  );

  const weather: WeatherApi = world.weather;
  const weatherType: WeatherType = 'storm';
  weather.configure({ type: weatherType, transitionSeconds: 3, intensity: 1, wind: 1.4 });
  weather.configure({ type: 'cloudy', intensity: 0.6, transitionSeconds: 1 });
  const weatherState: WeatherState = weather.snapshot();
  const precipitationType: PrecipitationType = weatherState.precipitationType;
  console.log(
    weatherState.type,
    weatherState.fromType,
    weatherState.intensity,
    weatherState.transitionSeconds,
    weatherState.progress,
    weatherState.transitioning,
    weatherState.wind,
    weatherState.cloudCover,
    weatherState.cloudOpacity,
    weatherState.precipitation,
    precipitationType,
    weatherState.precipitationCount,
    weatherState.sunFactor,
    weatherState.fogDensity,
  );

  const terrain: TerrainApi = world.terrain;
  terrain.configure({ heightScale: 1.2, hills: 0.8, seed: 42 });
  const height: number = terrain.heightAt(4, -8);
  const terrainState: TerrainState = terrain.snapshot();
  console.log(
    height,
    terrainState.size,
    terrainState.seed,
    terrainState.heightScale,
    terrainState.hills,
    terrainState.sectorSize,
    terrainState.gridWidth,
    terrainState.gridDepth,
    terrainState.segmentsPerSector,
    terrainState.minHeight,
    terrainState.maxHeight,
    terrainState.totalTriangles,
    terrainState.loadedTiles,
  );

  const vegetation: VegetationApi = world.vegetation;
  vegetation.configure({ enabled: true, density: 0.8 });
  vegetation.regenerate();
  const vegetationState: VegetationState = vegetation.snapshot();
  console.log(
    vegetationState.enabled,
    vegetationState.density,
    vegetationState.grassPerSector,
    vegetationState.treesPerSector,
    vegetationState.loadedGrass,
    vegetationState.loadedTrees,
    vegetationState.totalInstances,
    vegetationState.drawCallsPerSector,
  );

  const water: WaterApi = world.water;
  water.configure({
    enabled: true,
    level: 0.2,
    color: '#2f6f9a',
    opacity: 0.8,
    waveScale: 0.4,
    waveSpeed: 1.2,
  });
  const waterState: WaterState = water.snapshot();
  console.log(
    waterState.enabled,
    waterState.level,
    waterState.color,
    waterState.opacity,
    waterState.waveScale,
    waterState.waveSpeed,
    waterState.size,
  );

  const streaming: StreamingApi = world.streaming;
  streaming.configure({ enabled: true, radius: 40 });
  streaming.update([10, 2, 10]);
  const streamingState: StreamingState = streaming.snapshot();
  console.log(
    streamingState.enabled,
    streamingState.radius,
    streamingState.loadedSectors,
    streamingState.totalSectors,
    streamingState.loads,
    streamingState.unloads,
    streamingState.residentBytes,
    streamingState.lastCameraPosition,
  );

  const sectors: SectorsApi = world.sectors;
  sectors.setCulling({ frustum: true, occlusion: true });
  sectors.refresh();
  const sectorList: readonly SectorInfo[] = sectors.list();
  const sector: SectorInfo | undefined = sectorList[0];
  const culledBy: SectorCullReason | undefined = sector?.culledBy;
  if (sector !== undefined) {
    console.log(
      sector.id,
      sector.ix,
      sector.iz,
      sector.minX,
      sector.maxX,
      sector.minZ,
      sector.maxZ,
      sector.centerX,
      sector.centerZ,
      sector.loaded,
      sector.visible,
      sector.culledBy,
      sector.distance,
      sector.triangles,
      sector.residentBytes,
      sector.grass,
      sector.trees,
      sector.props,
      sector.drawCalls,
      sector.occluders,
    );
  }
  const sectorSnapshot: SectorSnapshot = sectors.snapshot();
  const cullingState: CullingState = sectorSnapshot.culling;
  console.log(
    culledBy,
    sectorSnapshot.gridWidth,
    sectorSnapshot.gridDepth,
    sectorSnapshot.sectorSize,
    sectorSnapshot.total,
    sectorSnapshot.loaded,
    sectorSnapshot.visible,
    sectorSnapshot.residentBytes,
    sectorSnapshot.drawCalls,
    sectorSnapshot.occluderCount,
    cullingState.frustum,
    cullingState.occlusion,
    cullingState.total,
    cullingState.loaded,
    cullingState.visible,
    cullingState.frustumCulled,
    cullingState.occlusionCulled,
    cullingState.streamingHidden,
  );

  const occluderOptions: OccluderOptions = {
    name: 'Wall',
    position: [0, 4, 10],
    size: [24, 16, 2],
    color: '#59606d',
    enabled: true,
  };
  const occluder: NexusOccluder = sectors.addOccluder(occluderOptions);
  occluder.setEnabled(true).setPosition(0, 4, 10).setSize(24, 16, 2);
  const occluderState: OccluderState = occluder.snapshot();
  console.log(occluder.id, occluder.name, occluder.enabled, occluderState.id, occluderState.name, occluderState.position, occluderState.size, occluderState.enabled, sectors.listOccluders().length);
  occluder.dispose();

  const instancing: InstancingApi = world.instancing;
  const geometry: WorldGeometryKind = 'cone';
  const transform: InstanceTransform = {
    position: [2, 1, 2],
    rotation: [0, 45, 0],
    scale: 1.2,
    color: '#ffbd63',
  };
  const groupOptions: InstanceGroupOptions = {
    name: 'Cones',
    geometry,
    size: 1,
    color: '#9aa7bb',
    roughness: 0.6,
    metalness: 0,
    transforms: [transform],
    castShadow: true,
    receiveShadow: true,
  };
  const group: NexusInstanceGroup = instancing.add(groupOptions);
  group.setVisible(true).setTransform(0, transform);
  const groupState: InstanceGroupState = group.snapshot();
  const instancingState: InstancingState = instancing.snapshot();
  console.log(
    group.id,
    group.name,
    group.count,
    group.visible,
    groupState.id,
    groupState.name,
    groupState.count,
    groupState.visible,
    groupState.triangles,
    groupState.drawCalls,
    instancing.list().length,
    instancingState.groups,
    instancingState.instances,
    instancingState.drawCalls,
  );
  group.dispose();

  const batching: BatchingApi = world.batching;
  const part: BatchPart = {
    geometry: 'box',
    size: [2, 1, 1],
    position: [0, 0.5, 0],
    rotation: [0, 0, 0],
    scale: 1,
    color: '#8d96a8',
  };
  const batchOptions: BatchOptions = {
    name: 'Blocks',
    parts: [part],
    color: '#8d96a8',
    roughness: 0.7,
    metalness: 0.1,
    castShadow: true,
    receiveShadow: true,
  };
  const batch: NexusBatch = batching.add(batchOptions);
  batch.setVisible(true);
  const batchState: BatchState = batch.snapshot();
  const batchingState: BatchingState = batching.snapshot();
  console.log(
    batch.id,
    batch.name,
    batch.partCount,
    batch.triangles,
    batch.drawCalls,
    batch.visible,
    batchState.id,
    batchState.name,
    batchState.partCount,
    batchState.triangles,
    batchState.drawCalls,
    batchState.visible,
    batching.list().length,
    batchingState.batches,
    batchingState.parts,
    batchingState.triangles,
    batchingState.drawCalls,
  );
  batch.dispose();

  world.update(1 / 60);
  world.advance(1, 1 / 60);
  const snapshot: WorldSnapshot = world.snapshot();
  const measurement: WorldMeasurement = world.measure();
  const managerSnapshot: WorldManagerSnapshot = worlds.snapshot();
  console.log(
    world.id,
    world.name,
    world.sceneId,
    world.tier,
    world.disposed,
    snapshot.id,
    snapshot.name,
    snapshot.sceneId,
    snapshot.tier,
    snapshot.seed,
    snapshot.size,
    snapshot.sectorSize,
    snapshot.elapsed,
    measurement.tier,
    measurement.drawCalls,
    measurement.triangles,
    measurement.geometries,
    measurement.textures,
    measurement.totalBytes,
    measurement.residentBytes,
    measurement.loadedSectors,
    measurement.visibleSectors,
    measurement.totalSectors,
    measurement.frustumCulled,
    measurement.occlusionCulled,
    measurement.streamingHidden,
    managerSnapshot.worlds,
    managerSnapshot.tiers,
    managerSnapshot.stats,
    supportedTiers,
    worlds.list().length,
  );
  return world;
}

export function disposeIslandWorld(world: NexusWorld): void {
  world.dispose();
}
