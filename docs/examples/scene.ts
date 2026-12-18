import type {
  AmbientLightOptions,
  CameraManagerApi,
  CameraOptions,
  ColorInput,
  DirectionalLightOptions,
  EnvironmentOptions,
  EnvironmentPreset,
  EnvironmentState,
  GeometryOptions,
  HemisphereLightOptions,
  LightBaseOptions,
  LightManagerApi,
  LightOptions,
  LightType,
  Nexus,
  NexusCamera,
  NexusLight,
  NexusObject,
  NexusParticles,
  NexusScene,
  NexusTexture,
  ObjectManagerApi,
  ObjectOptions,
  ParticleBlending,
  ParticleManagerApi,
  ParticleOptions,
  PointLightOptions,
  SceneManagerApi,
  SceneOptions,
  SpotLightOptions,
  Vec3,
} from 'nexus3d';

export function buildScene(nx: Nexus): NexusScene {
  const scenes: SceneManagerApi = nx.scenes;
  const background: ColorInput = '#101820';
  const preset: EnvironmentPreset = 'studio';
  const environment: EnvironmentOptions = { preset, intensity: 0.8, rotation: 15 };
  const options: SceneOptions = {
    name: 'Stage',
    background,
    environment,
  };
  const scene: NexusScene = scenes.create(options);

  const envState: EnvironmentState | null = scene.environment;
  scene.setEnvironment({ intensity: 1.1, rotation: -20 });
  const envTexture: NexusTexture = nx.textures.create({ type: 'gradient' });
  scene.setEnvironment({ texture: envTexture, intensity: 0.9 });
  scene.setEnvironment(null);
  scene.setBackground('#0b1220');

  const cameras: CameraManagerApi = scene.cameras;
  const position: Vec3 = [4, 3, 6];
  const lookAt: Vec3 = [0, 1, 0];
  const cameraOptions: CameraOptions = {
    name: 'Main',
    fov: 45,
    near: 0.1,
    far: 500,
    position,
    lookAt,
  };
  const camera: NexusCamera = cameras.add(cameraOptions);
  cameras.setActive(camera);
  camera.setPosition(0, 2, 7).lookAt(0, 1, 0).setFov(40).setNear(0.2).setFar(600);
  console.log(cameras.list().length, camera.fov, camera.aspect);

  const lightBase: LightBaseOptions = { intensity: 2, name: 'Key light' };
  const ambientOptions: AmbientLightOptions = { type: 'ambient', color: '#334455', ...lightBase };
  const hemisphereOptions: HemisphereLightOptions = {
    type: 'hemisphere',
    skyColor: '#bfd7ff',
    groundColor: '#302820',
    intensity: 0.4,
  };
  const directionalOptions: DirectionalLightOptions = {
    type: 'directional',
    color: '#fff4e0',
    position: [4, 7, 5],
    target: [0, 0, 0],
    castShadow: true,
    shadowMapSize: 1024,
    shadowCameraSize: 10,
    shadowNear: 0.1,
    shadowFar: 50,
    shadowBias: -0.0005,
    shadowNormalBias: 0.02,
    ...lightBase,
  };
  const pointOptions: PointLightOptions = {
    type: 'point',
    color: '#9cc4ff',
    position: [2, 3, 1],
    distance: 8,
    decay: 2,
    castShadow: false,
    shadowMapSize: 512,
    shadowBias: -0.0005,
    shadowNormalBias: 0.02,
  };
  const spotOptions: SpotLightOptions = {
    type: 'spot',
    color: '#ffffff',
    position: [0, 4, 2],
    target: [0, 1, 0],
    angle: 30,
    penumbra: 0.5,
    distance: 20,
    decay: 2,
    castShadow: true,
    shadowMapSize: 1024,
    shadowNear: 0.1,
    shadowFar: 50,
    shadowBias: -0.0005,
    shadowNormalBias: 0.02,
  };
  const lightType: LightType = 'spot';
  const lightOptions: readonly LightOptions[] = [
    ambientOptions,
    hemisphereOptions,
    directionalOptions,
    pointOptions,
    spotOptions,
  ];
  const lights: LightManagerApi = scene.lights;
  for (const lightOption of lightOptions) lights.add(lightOption);
  const point: NexusLight = lights.add({ type: 'point', ...lightBase, position: [1, 2, 1] });
  point
    .setPosition(1, 2, 3)
    .setDistance(8)
    .setDecay(1.5)
    .setIntensity(3)
    .setColor('#9cc4ff');
  const spot: NexusLight = lights.add(spotOptions);
  spot.setPosition(0, 4, 2).setTarget(0, 1, 0).setAngle(30).setPenumbra(0.5);
  const key: NexusLight = lights.add(directionalOptions);
  key.setPosition(4, 7, 5).setTarget(0, 0, 0);
  console.log(lightType, lights.list().length, point.type);

  const geometry: GeometryOptions = { type: 'box', width: 1, height: 1, depth: 1 };
  const objectOptions: ObjectOptions = {
    name: 'Cube',
    geometry,
    material: { preset: 'plastic', color: '#4f8cff' },
    position: [1, 0.5, 0],
    rotation: [0, 30, 0],
    scale: 1,
    castShadow: true,
    receiveShadow: true,
    visible: true,
  };
  const objects: ObjectManagerApi = scene.objects;
  const cube: NexusObject = objects.add(objectOptions);
  cube
    .setPosition(1, 0.5, 0)
    .setRotation(0, 30, 0)
    .setScale(1, 1, 1)
    .setVisible(true)
    .setMaterial({ preset: 'metal' });
  const materialHandle = nx.materials.create({ name: 'Cube handle', color: '#ff7a59' });
  cube.setMaterial(materialHandle);
  console.log(objects.list().length, cube.material?.id);

  const blending: ParticleBlending = 'additive';
  const particleOptions: ParticleOptions = {
    name: 'Dust',
    count: 400,
    position: [0, 0.3, 0],
    color: '#9fd4ff',
    size: 0.08,
    speed: 0.45,
    spread: 2.4,
    height: 2.8,
    opacity: 0.85,
    blending,
    fallback: false,
  };
  const particleManager: ParticleManagerApi = scene.particles;
  const dust: NexusParticles = particleManager.add(particleOptions);
  dust
    .setEnabled(true)
    .setFallback(true)
    .setPosition(0, 0.5, 0)
    .setOpacity(0.6);
  console.log(dust.id, dust.name, dust.count, dust.enabled, dust.fallbackActive, particleManager.list().length);
  dust.dispose();

  const temp: NexusObject = objects.add({ geometry: { type: 'sphere', radius: 0.5 } });
  objects.remove(temp);
  camera.dispose();

  console.log(envState, scene.resourceCount, scene.disposed, scene.name, scene.id);
  return scene;
}
