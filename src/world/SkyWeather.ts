import {
  BackSide,
  BufferAttribute,
  BufferGeometry,
  CircleGeometry,
  Color,
  DataTexture,
  DoubleSide,
  FogExp2,
  Group,
  LinearFilter,
  LinearMipmapLinearFilter,
  MathUtils,
  Mesh,
  MeshBasicMaterial,
  Points,
  PointsNodeMaterial,
  RepeatWrapping,
  RGBAFormat,
  SphereGeometry,
  SRGBColorSpace,
  UnsignedByteType,
  Vector3,
} from 'three/webgpu';
import type { Node, UniformNode } from 'three/webgpu';
import type { Fog } from 'three';
import {
  attribute,
  color as tslColor,
  cos,
  float,
  fract,
  sin,
  time,
  uniform,
  vec3,
} from 'three/tsl';
import type { EnvironmentPreset } from '../environment/types.js';
import type { NexusLight } from '../scene/types.js';
import type { TextureHandle } from '../textures/TextureHandle.js';
import type { Vec3 } from '../core/types.js';
import { createRandom, clamp, lerp, periodicValueNoise2D, smoothstep } from './noise.js';
import type { WorldContext } from './context.js';
import type {
  PrecipitationType,
  SkyApi,
  SkyOptions,
  SkyState,
  WeatherApi,
  WeatherOptions,
  WeatherState,
  WeatherType,
} from './types.js';
import {
  resolveSkyOptions,
  resolveWeatherOptions,
  type ResolvedSkyOptions,
  type ResolvedWeatherOptions,
} from './validation.js';

export interface WeatherParams {
  cloudCover: number;
  cloudOpacity: number;
  wind: number;
  precipitation: number;
  precipitationType: PrecipitationType;
  sunFactor: number;
  fogDensity: number;
  skyDark: number;
}

interface WeatherPreset extends WeatherParams {}

const WEATHER_PRESETS: Record<WeatherType, WeatherPreset> = {
  clear: {
    cloudCover: 0.3,
    cloudOpacity: 0.8,
    wind: 0.45,
    precipitation: 0,
    precipitationType: 'none',
    sunFactor: 1,
    fogDensity: 0.0006,
    skyDark: 0,
  },
  cloudy: {
    cloudCover: 0.58,
    cloudOpacity: 0.9,
    wind: 0.8,
    precipitation: 0,
    precipitationType: 'none',
    sunFactor: 0.62,
    fogDensity: 0.0025,
    skyDark: 0.38,
  },
  rain: {
    cloudCover: 0.82,
    cloudOpacity: 0.95,
    wind: 1.1,
    precipitation: 0.7,
    precipitationType: 'rain',
    sunFactor: 0.38,
    fogDensity: 0.0065,
    skyDark: 0.62,
  },
  storm: {
    cloudCover: 0.96,
    cloudOpacity: 1,
    wind: 2.2,
    precipitation: 1,
    precipitationType: 'rain',
    sunFactor: 0.22,
    fogDensity: 0.012,
    skyDark: 0.85,
  },
  snow: {
    cloudCover: 0.8,
    cloudOpacity: 0.94,
    wind: 0.65,
    precipitation: 0.8,
    precipitationType: 'snow',
    sunFactor: 0.5,
    fogDensity: 0.009,
    skyDark: 0.52,
  },
  fog: {
    cloudCover: 0.72,
    cloudOpacity: 0.85,
    wind: 0.25,
    precipitation: 0,
    precipitationType: 'none',
    sunFactor: 0.45,
    fogDensity: 0.024,
    skyDark: 0.68,
  },
};

function blendParams(from: WeatherParams, to: WeatherParams, alpha: number): WeatherParams {
  return {
    cloudCover: lerp(from.cloudCover, to.cloudCover, alpha),
    cloudOpacity: lerp(from.cloudOpacity, to.cloudOpacity, alpha),
    wind: lerp(from.wind, to.wind, alpha),
    precipitation: lerp(from.precipitation, to.precipitation, alpha),
    precipitationType: to.precipitationType,
    sunFactor: lerp(from.sunFactor, to.sunFactor, alpha),
    fogDensity: lerp(from.fogDensity, to.fogDensity, alpha),
    skyDark: lerp(from.skyDark, to.skyDark, alpha),
  };
}

function targetParams(
  type: WeatherType,
  intensity: number,
  windOverride: number | undefined,
): WeatherParams {
  const base = WEATHER_PRESETS.clear;
  const preset = WEATHER_PRESETS[type];
  return {
    cloudCover: lerp(base.cloudCover, preset.cloudCover, intensity),
    cloudOpacity: lerp(base.cloudOpacity, preset.cloudOpacity, intensity),
    wind: windOverride ?? lerp(base.wind, preset.wind, intensity),
    precipitation: preset.precipitation * intensity,
    precipitationType: preset.precipitation > 0 ? preset.precipitationType : 'none',
    sunFactor: lerp(base.sunFactor, preset.sunFactor, intensity),
    fogDensity: lerp(base.fogDensity, preset.fogDensity, intensity),
    skyDark: preset.skyDark * intensity,
  };
}

interface SkyStop {
  hour: number;
  zenith: string;
  horizon: string;
  ground: string;
  sun: string;
  hemiSky: string;
  sunIntensity: number;
  hemiIntensity: number;
  envIntensity: number;
  envPreset: EnvironmentPreset;
}

const SKY_STOPS: readonly SkyStop[] = [
  {
    hour: 0,
    zenith: '#0a1228',
    horizon: '#16223f',
    ground: '#070a12',
    sun: '#a9c2ff',
    hemiSky: '#2b3f6b',
    sunIntensity: 0.5,
    hemiIntensity: 0.6,
    envIntensity: 0.7,
    envPreset: 'night',
  },
  {
    hour: 5,
    zenith: '#0b142b',
    horizon: '#1a2846',
    ground: '#080b14',
    sun: '#b4c8ff',
    hemiSky: '#2d426e',
    sunIntensity: 0.5,
    hemiIntensity: 0.58,
    envIntensity: 0.7,
    envPreset: 'night',
  },
  {
    hour: 6.5,
    zenith: '#2c3f78',
    horizon: '#e58a62',
    ground: '#2c1c22',
    sun: '#ffb37a',
    hemiSky: '#8a7aa8',
    sunIntensity: 1.1,
    hemiIntensity: 0.42,
    envIntensity: 0.46,
    envPreset: 'sunset',
  },
  {
    hour: 9,
    zenith: '#2a63b8',
    horizon: '#a8d2f5',
    ground: '#4c5a63',
    sun: '#fff1d6',
    hemiSky: '#a8ccff',
    sunIntensity: 2.8,
    hemiIntensity: 0.66,
    envIntensity: 0.64,
    envPreset: 'neutral',
  },
  {
    hour: 12,
    zenith: '#2f70cc',
    horizon: '#b6dcff',
    ground: '#4f5f69',
    sun: '#fff6e6',
    hemiSky: '#b2d3ff',
    sunIntensity: 3.1,
    hemiIntensity: 0.7,
    envIntensity: 0.66,
    envPreset: 'neutral',
  },
  {
    hour: 16,
    zenith: '#3468b5',
    horizon: '#c3d8e8',
    ground: '#4b5a5f',
    sun: '#ffe7c2',
    hemiSky: '#a9c9f2',
    sunIntensity: 2.6,
    hemiIntensity: 0.62,
    envIntensity: 0.62,
    envPreset: 'neutral',
  },
  {
    hour: 18.5,
    zenith: '#3a3a78',
    horizon: '#ff8a4a',
    ground: '#3a2420',
    sun: '#ff9d5c',
    hemiSky: '#a085a8',
    sunIntensity: 1.2,
    hemiIntensity: 0.4,
    envIntensity: 0.46,
    envPreset: 'sunset',
  },
  {
    hour: 20,
    zenith: '#131d3f',
    horizon: '#4a3a6b',
    ground: '#0e101a',
    sun: '#c09ad8',
    hemiSky: '#3a3d62',
    sunIntensity: 0.28,
    hemiIntensity: 0.28,
    envIntensity: 0.32,
    envPreset: 'night',
  },
  {
    hour: 24,
    zenith: '#0a1228',
    horizon: '#16223f',
    ground: '#070a12',
    sun: '#a9c2ff',
    hemiSky: '#2b3f6b',
    sunIntensity: 0.5,
    hemiIntensity: 0.6,
    envIntensity: 0.7,
    envPreset: 'night',
  },
];

function interpolateStop(hour: number): {
  colors: { zenith: Color; horizon: Color; ground: Color; sun: Color; hemiSky: Color };
  sunIntensity: number;
  hemiIntensity: number;
  envIntensity: number;
  envPreset: EnvironmentPreset;
} {
  const time = clamp(hour, 0, 24);
  let lower = SKY_STOPS[0]!;
  let upper = SKY_STOPS[SKY_STOPS.length - 1]!;
  for (let i = 0; i < SKY_STOPS.length - 1; i += 1) {
    const a = SKY_STOPS[i]!;
    const b = SKY_STOPS[i + 1]!;
    if (time >= a.hour && time <= b.hour) {
      lower = a;
      upper = b;
      break;
    }
  }
  const span = upper.hour - lower.hour;
  const alpha = span > 0 ? (time - lower.hour) / span : 0;
  const mixColor = (a: string, b: string): Color => new Color(a).lerp(new Color(b), alpha);
  return {
    colors: {
      zenith: mixColor(lower.zenith, upper.zenith),
      horizon: mixColor(lower.horizon, upper.horizon),
      ground: mixColor(lower.ground, upper.ground),
      sun: mixColor(lower.sun, upper.sun),
      hemiSky: mixColor(lower.hemiSky, upper.hemiSky),
    },
    sunIntensity: lerp(lower.sunIntensity, upper.sunIntensity, alpha),
    hemiIntensity: lerp(lower.hemiIntensity, upper.hemiIntensity, alpha),
    envIntensity: lerp(lower.envIntensity, upper.envIntensity, alpha),
    envPreset: alpha >= 0.5 ? upper.envPreset : lower.envPreset,
  };
}

function hex(color: Color): string {
  return `#${color.getHexString()}`;
}

function sunDirectionFor(timeOfDay: number, azimuthDeg: number): Vector3 {
  const hourAngle = ((timeOfDay - 5.5) / 13) * Math.PI;
  const elevation = Math.sin(hourAngle) * 0.82;
  const horizontal = Math.sqrt(Math.max(0, 1 - elevation * elevation));
  const azimuth = MathUtils.degToRad(azimuthDeg + (timeOfDay - 12) * 10);
  return new Vector3(horizontal * Math.cos(azimuth), elevation, horizontal * Math.sin(azimuth));
}

/** @internal Sky dome, sun, clouds, lights, environment, and fog. */
export class SkySystem implements SkyApi {
  private readonly ctx: WorldContext;
  private options: ResolvedSkyOptions;
  private weather: WeatherParams = targetParams('clear', 1, undefined);
  private readonly root: Group;
  private readonly skyMesh: Mesh;
  private readonly skyGeometry: SphereGeometry;
  private readonly skyMaterial: MeshBasicMaterial;
  private readonly cloudMesh: Mesh;
  private readonly cloudGeometry: SphereGeometry;
  private readonly cloudMaterial: MeshBasicMaterial;
  private readonly cloudTexture: DataTexture;
  private readonly cloudData: Uint8Array;
  private readonly sunDisc: Mesh;
  private readonly sunGeometry: CircleGeometry;
  private readonly sunMaterial: MeshBasicMaterial;
  private readonly sunLight: NexusLight;
  private readonly hemiLight: NexusLight;
  private readonly sunDirection = new Vector3(0, 1, 0);
  private readonly lightDirection = new Vector3(0, 1, 0);
  private readonly colors = {
    zenith: new Color('#2f70cc'),
    horizon: new Color('#b6dcff'),
    ground: new Color('#4f5f69'),
    sun: new Color('#fff6e6'),
    hemiSky: new Color('#b2d3ff'),
  };
  private sunIntensity = 0;
  private hemiIntensity = 0;
  private environmentIntensity = 1;
  private environmentPreset: EnvironmentPreset = 'neutral';
  private lastCloudCover = Number.NaN;
  private cloudOffset = 0;
  private readonly previousEnvironment: {
    preset: EnvironmentPreset | null;
    texture: TextureHandle | null;
    intensity: number;
    rotation: number;
  } | null;
  private readonly previousFog: Fog | FogExp2 | null;
  private readonly fog: FogExp2;

  constructor(ctx: WorldContext, options: ResolvedSkyOptions) {
    this.ctx = ctx;
    this.options = options;
    const scene = ctx.scene;
    const environment = scene.environment;
    this.previousEnvironment =
      environment === null
        ? null
        : {
            preset: environment.preset,
            texture: scene.environmentTexture,
            intensity: environment.intensity,
            rotation: environment.rotation,
          };
    this.previousFog = scene.nativeScene.fog;
    this.fog = new FogExp2('#b6c4d2', 0.0006);

    this.root = new Group();
    this.root.name = `${scene.name}:world-sky`;

    this.skyGeometry = new SphereGeometry(1, 32, 16);
    const positions = this.skyGeometry.getAttribute('position');
    this.skyGeometry.setAttribute(
      'color',
      new BufferAttribute(new Float32Array(positions.count * 3), 3),
    );
    this.skyMaterial = new MeshBasicMaterial({
      vertexColors: true,
      side: BackSide,
      depthWrite: false,
      depthTest: false,
      fog: false,
    });
    this.skyMesh = new Mesh(this.skyGeometry, this.skyMaterial);
    this.skyMesh.name = 'sky-dome';
    this.skyMesh.frustumCulled = false;
    this.skyMesh.renderOrder = -100;
    this.root.add(this.skyMesh);

    this.sunGeometry = new CircleGeometry(1, 24);
    this.sunMaterial = new MeshBasicMaterial({
      color: '#fff6e6',
      side: DoubleSide,
      depthWrite: false,
      depthTest: false,
      fog: false,
      toneMapped: false,
    });
    this.sunDisc = new Mesh(this.sunGeometry, this.sunMaterial);
    this.sunDisc.name = 'sun-disc';
    this.sunDisc.frustumCulled = false;
    this.sunDisc.renderOrder = -95;
    this.root.add(this.sunDisc);

    const width = ctx.tier.cloudWidth;
    const height = ctx.tier.cloudHeight;
    this.cloudData = new Uint8Array(width * height * 4);
    this.cloudTexture = new DataTexture(
      this.cloudData,
      width,
      height,
      RGBAFormat,
      UnsignedByteType,
    );
    this.cloudTexture.name = 'world-clouds';
    this.cloudTexture.wrapS = RepeatWrapping;
    this.cloudTexture.wrapT = RepeatWrapping;
    this.cloudTexture.magFilter = LinearFilter;
    this.cloudTexture.minFilter = LinearMipmapLinearFilter;
    this.cloudTexture.generateMipmaps = true;
    this.cloudTexture.colorSpace = SRGBColorSpace;
    this.cloudTexture.needsUpdate = true;
    this.cloudGeometry = new SphereGeometry(1, 32, 16);
    this.cloudMaterial = new MeshBasicMaterial({
      map: this.cloudTexture,
      transparent: true,
      opacity: 0.7,
      depthWrite: false,
      side: BackSide,
      fog: false,
    });
    this.cloudMesh = new Mesh(this.cloudGeometry, this.cloudMaterial);
    this.cloudMesh.name = 'cloud-dome';
    this.cloudMesh.frustumCulled = false;
    this.cloudMesh.renderOrder = 10;
    this.root.add(this.cloudMesh);

    ctx.attach(`${this.root.name}:attachment`, this.root, () => {
      this.skyGeometry.dispose();
      this.skyMaterial.dispose();
      this.cloudGeometry.dispose();
      this.cloudMaterial.dispose();
      this.cloudTexture.dispose();
      this.sunGeometry.dispose();
      this.sunMaterial.dispose();
    });

    this.sunLight = scene.lights.add({
      type: 'directional',
      name: 'world-sun',
      color: '#fff6e6',
      intensity: 3,
      position: [40, 60, 30],
      target: [0, 0, 0],
      castShadow: true,
      shadowMapSize: ctx.tier.shadowMapSize,
      shadowCameraSize: ctx.tier.shadowCameraSize,
      shadowNear: 1,
      shadowFar: 220,
      shadowBias: -0.0005,
      shadowNormalBias: 0.02,
    });
    this.hemiLight = scene.lights.add({
      type: 'hemisphere',
      name: 'world-sky-light',
      skyColor: '#b2d3ff',
      groundColor: '#3b4636',
      intensity: 0.7,
    });

    this.apply();
  }

  configure(options: SkyOptions): this {
    this.options = resolveSkyOptions(options, 'world.sky', this.options);
    this.apply();
    return this;
  }

  applyWeather(params: WeatherParams): void {
    this.weather = { ...params };
    this.apply();
  }

  update(deltaSeconds: number, cameraPosition: Vector3 | null): void {
    const speed = this.options.cloudSpeed * this.weather.wind;
    if (speed > 0 && deltaSeconds > 0) {
      this.cloudOffset = (this.cloudOffset + deltaSeconds * speed * 0.008) % 1;
    }
    this.cloudTexture.offset.set(this.cloudOffset, 0);
    if (cameraPosition !== null) {
      this.root.position.set(cameraPosition.x, cameraPosition.y, cameraPosition.z);
      this.positionSunLight(cameraPosition);
    }
  }

  snapshot(): SkyState {
    const elevation = MathUtils.radToDeg(Math.asin(clamp(this.sunDirection.y, -1, 1)));
    return {
      timeOfDay: this.options.timeOfDay,
      azimuth: this.options.azimuth,
      sunDirection: [
        this.sunDirection.x,
        this.sunDirection.y,
        this.sunDirection.z,
      ] as Vec3,
      sunElevation: elevation,
      sunColor: hex(this.colors.sun),
      zenithColor: hex(this.colors.zenith),
      horizonColor: hex(this.colors.horizon),
      groundColor: hex(this.colors.ground),
      cloudCover: this.weather.cloudCover,
      cloudOpacity: this.weather.cloudOpacity,
      cloudOffset: this.cloudOffset,
      cloudSpeed: this.options.cloudSpeed,
      sunIntensity: this.sunIntensity,
      sunVisible:
        this.weather.sunFactor > 0.12 &&
        this.sunDirection.y > -0.02 &&
        this.weather.skyDark < 0.78,
      hemisphereIntensity: this.hemiIntensity,
      environmentPreset: this.environmentPreset,
      environmentIntensity: this.environmentIntensity,
      radius: this.options.radius,
      wind: this.weather.wind,
    };
  }

  dispose(): void {
    const scene = this.ctx.scene;
    if (!scene.disposed) {
      try {
        const previous = this.previousEnvironment;
        if (previous === null) {
          scene.setEnvironment(null);
        } else if (previous.texture !== null && !previous.texture.disposed) {
          scene.setEnvironment({
            texture: previous.texture,
            intensity: previous.intensity,
            rotation: previous.rotation,
          });
        } else if (previous.preset !== null) {
          scene.setEnvironment({
            preset: previous.preset,
            intensity: previous.intensity,
            rotation: previous.rotation,
          });
        } else {
          scene.setEnvironment(null);
        }
      } catch {
        // The scene may be disposing at the same time.
      }
      if (scene.nativeScene.fog === this.fog) {
        scene.nativeScene.fog = this.previousFog;
      }
    }
    try {
      this.sunLight.dispose();
    } catch {
      // Lights are already disposed with the scene.
    }
    try {
      this.hemiLight.dispose();
    } catch {
      // Lights are already disposed with the scene.
    }
  }

  private apply(): void {
    const scene = this.ctx.scene;
    const stop = interpolateStop(this.options.timeOfDay);
    const weather = this.weather;
    const skyDark = clamp(weather.skyDark, 0, 1);
    const zenith = stop.colors.zenith.clone().lerp(new Color('#39465a'), skyDark * 0.85);
    const horizon = stop.colors.horizon.clone().lerp(new Color('#75808e'), skyDark * 0.8);
    const ground = stop.colors.ground.clone().lerp(new Color('#2c323b'), skyDark * 0.7);
    const sun = stop.colors.sun.clone().lerp(new Color('#dfe8f2'), skyDark * 0.65);
    const hemiSky = stop.colors.hemiSky.clone().lerp(new Color('#637080'), skyDark * 0.7);
    this.colors.zenith.copy(zenith);
    this.colors.horizon.copy(horizon);
    this.colors.ground.copy(ground);
    this.colors.sun.copy(sun);
    this.colors.hemiSky.copy(hemiSky);

    this.sunDirection.copy(sunDirectionFor(this.options.timeOfDay, this.options.azimuth));
    if (this.sunDirection.y >= 0.02) {
      this.lightDirection.copy(this.sunDirection);
    } else {
      this.lightDirection.set(-this.sunDirection.x, 0.48, -this.sunDirection.z).normalize();
    }
    this.sunIntensity = stop.sunIntensity * this.options.sunIntensity * weather.sunFactor;
    this.hemiIntensity = stop.hemiIntensity * lerp(1, 0.78, skyDark);
    this.environmentIntensity =
      this.options.environmentIntensity * stop.envIntensity * lerp(1, 0.68, skyDark);
    this.environmentPreset = stop.envPreset;

    const radius = this.options.radius;
    this.skyMesh.scale.setScalar(radius);
    const position = this.skyGeometry.getAttribute('position');
    const colorAttr = this.skyGeometry.getAttribute('color') as BufferAttribute;
    const dir = new Vector3();
    const vertex = new Color();
    for (let i = 0; i < position.count; i += 1) {
      dir.set(position.getX(i), position.getY(i), position.getZ(i)).normalize();
      if (dir.y >= 0) {
        vertex.copy(horizon).lerp(zenith, Math.pow(dir.y, 0.55));
      } else {
        vertex.copy(horizon).lerp(ground, Math.pow(-dir.y, 0.55));
      }
      const glowBase = Math.max(0, dir.dot(this.sunDirection));
      const glow =
        (Math.pow(glowBase, 22) * 0.35 + Math.pow(glowBase, 160) * 1.15) *
        (1 - skyDark * 0.85) *
        Math.max(0, smoothstep(-0.08, 0.08, this.sunDirection.y));
      vertex.r = Math.min(1, vertex.r + sun.r * glow);
      vertex.g = Math.min(1, vertex.g + sun.g * glow);
      vertex.b = Math.min(1, vertex.b + sun.b * glow);
      colorAttr.setXYZ(i, vertex.r, vertex.g, vertex.b);
    }
    colorAttr.needsUpdate = true;

    this.cloudMesh.scale.setScalar(radius * 1.05);
    this.cloudMaterial.opacity = clamp(weather.cloudOpacity, 0, 1);
    const dayTint = new Color('#ffffff').lerp(new Color('#7f8b9c'), skyDark);
    const nightTint = new Color('#222d47');
    const daylight = clamp((this.sunDirection.y + 0.04) / 0.26, 0, 1);
    const cloudTint = nightTint.lerp(dayTint, daylight);
    this.cloudMaterial.color.copy(cloudTint);
    this.cloudMesh.visible = weather.cloudOpacity > 0.01 && weather.cloudCover > 0.01;
    if (
      Number.isNaN(this.lastCloudCover) ||
      Math.abs(weather.cloudCover - this.lastCloudCover) > 0.0015
    ) {
      this.regenerateCloudTexture(weather.cloudCover);
      this.lastCloudCover = weather.cloudCover;
    }
    this.cloudTexture.offset.set(this.cloudOffset, 0);

    this.sunDisc.position.copy(this.sunDirection).multiplyScalar(radius * 0.94);
    this.sunDisc.lookAt(0, 0, 0);
    const sunSize = radius * 0.043 * (1 - skyDark * 0.55);
    this.sunDisc.scale.setScalar(Math.max(0.1, sunSize));
    this.sunMaterial.color.copy(new Color('#fff8ea').lerp(sun, 0.65));
    this.sunDisc.visible =
      weather.sunFactor > 0.12 && this.sunDirection.y > -0.02 && skyDark < 0.82;

    this.sunLight.setColor(hex(sun));
    this.sunLight.setIntensity(Math.max(0, this.sunIntensity));
    this.hemiLight.setColor(hex(hemiSky));
    this.hemiLight.setIntensity(Math.max(0, this.hemiIntensity));

    scene.setEnvironment({
      preset: this.environmentPreset,
      intensity: clamp(this.environmentIntensity, 0, 20),
      rotation: 0,
    });

    const fogDensity = Math.max(0, weather.fogDensity);
    if (fogDensity > 0.0002) {
      const fogColor = horizon.clone().lerp(new Color('#b6c4d2'), 0.22).lerp(sun, skyDark * 0.08);
      this.fog.color.copy(fogColor);
      this.fog.density = fogDensity;
      if (scene.nativeScene.fog !== this.fog) scene.nativeScene.fog = this.fog;
    } else if (scene.nativeScene.fog === this.fog) {
      scene.nativeScene.fog = this.previousFog;
    }
  }

  private regenerateCloudTexture(cloudCover: number): void {
    const width = this.cloudTexture.image.width as number;
    const height = this.cloudTexture.image.height as number;
    const data = this.cloudData;
    const cover = clamp(cloudCover, 0, 1);
    const threshold = 1 - cover * 0.94;
    const ramp = 0.055 + (1 - cover) * 0.04;
    const seed = this.ctx.seed ^ 0x51ed;
    for (let y = 0; y < height; y += 1) {
      const v = (y + 0.5) / height;
      for (let x = 0; x < width; x += 1) {
        const u = (x + 0.5) / width;
        let amp = 0.55;
        let norm = 0;
        let sum = 0;
        let periodX = 2;
        let periodY = 2;
        for (let octave = 0; octave < 4; octave += 1) {
          sum +=
            periodicValueNoise2D(u * periodX, v * periodY, periodX, periodY, seed + octave * 131) *
            amp;
          norm += amp;
          amp *= 0.5;
          periodX *= 2;
          periodY *= 2;
        }
        const raw = sum / norm;
        const noise = clamp((raw - 0.5) * 2.15 + 0.5, 0, 1);
        const alpha = smoothstep(threshold - ramp, threshold + ramp, noise);
        const index = (y * width + x) * 4;
        data[index] = 236;
        data[index + 1] = 242;
        data[index + 2] = 250;
        data[index + 3] = Math.round(alpha * 255);
      }
    }
    this.cloudTexture.needsUpdate = true;
  }

  private positionSunLight(cameraPosition: Vector3): void {
    const targetX = cameraPosition.x;
    const targetZ = cameraPosition.z;
    const distance = 70;
    this.sunLight.setTarget(targetX, 0, targetZ);
    this.sunLight.setPosition(
      targetX + this.lightDirection.x * distance,
      Math.max(2, this.lightDirection.y * distance),
      targetZ + this.lightDirection.z * distance,
    );
  }
}

/** @internal Weather state machine with TSL precipitation systems. */
export class WeatherSystem implements WeatherApi {
  private readonly ctx: WorldContext;
  private readonly sky: SkySystem;
  private readonly root: Group;
  private readonly rainGeometry: BufferGeometry;
  private readonly snowGeometry: BufferGeometry;
  private readonly rainMaterial: PointsNodeMaterial;
  private readonly snowMaterial: PointsNodeMaterial;
  private readonly rainOpacity: UniformNode<'float'>;
  private readonly snowOpacity: UniformNode<'float'>;
  private readonly rainPoints: Points;
  private readonly snowPoints: Points;

  private targetType: WeatherType = 'clear';
  private currentLabel: WeatherType = 'clear';
  private targetIntensity = 1;
  private targetWind: number | undefined;
  private transitionSeconds = 2;
  private fromParams: WeatherParams;
  private toParams: WeatherParams;
  private currentParams: WeatherParams;
  private transitioning = false;
  private progress = 1;
  private elapsed = 0;
  private currentKind: PrecipitationType = 'none';

  constructor(ctx: WorldContext, sky: SkySystem, options: ResolvedWeatherOptions) {
    this.ctx = ctx;
    this.sky = sky;
    this.root = new Group();
    this.root.name = `${ctx.scene.name}:world-weather`;

    const count = ctx.tier.precipitationCount;
    const rain = this.createPrecipitation(count, 'rain');
    const snow = this.createPrecipitation(count, 'snow');
    this.rainGeometry = rain.geometry;
    this.rainMaterial = rain.material;
    this.rainOpacity = rain.opacity;
    this.rainPoints = rain.points;
    this.snowGeometry = snow.geometry;
    this.snowMaterial = snow.material;
    this.snowOpacity = snow.opacity;
    this.snowPoints = snow.points;
    this.root.add(this.rainPoints, this.snowPoints);
    ctx.attach(`${this.root.name}:attachment`, this.root, () => {
      this.rainGeometry.dispose();
      this.snowGeometry.dispose();
      this.rainMaterial.dispose();
      this.snowMaterial.dispose();
    });

    const initial = targetParams(options.type, options.intensity, options.wind);
    this.targetType = options.type;
    this.currentLabel = options.type;
    this.targetIntensity = options.intensity;
    this.targetWind = options.wind;
    this.transitionSeconds = options.transitionSeconds;
    this.fromParams = { ...initial };
    this.toParams = { ...initial };
    this.currentParams = { ...initial };
    this.progress = 1;
    this.transitioning = false;
    this.applyCurrent(initial, initial.precipitationType);
  }

  configure(options: WeatherOptions): this {
    const base: ResolvedWeatherOptions = {
      type: this.targetType,
      intensity: this.targetIntensity,
      transitionSeconds: this.transitionSeconds,
    };
    if (this.targetWind !== undefined) base.wind = this.targetWind;
    const resolved = resolveWeatherOptions(options, 'world.weather', base);
    const next = targetParams(resolved.type, resolved.intensity, resolved.wind);
    this.transitionSeconds = resolved.transitionSeconds;
    this.fromParams = { ...this.currentParams };
    this.toParams = next;
    this.targetType = resolved.type;
    this.targetIntensity = resolved.intensity;
    this.targetWind = resolved.wind;
    if (resolved.transitionSeconds <= 0) {
      this.currentParams = { ...next };
      this.fromParams = { ...next };
      this.progress = 1;
      this.transitioning = false;
      this.elapsed = 0;
      this.currentLabel = resolved.type;
      this.applyCurrent(this.currentParams, this.currentKindFor(next, true));
      return this;
    }
    this.elapsed = 0;
    this.progress = 0;
    this.transitioning = true;
    return this;
  }

  get wind(): number {
    return this.currentParams.wind;
  }

  update(deltaSeconds: number, cameraPosition: Vector3 | null): void {
    if (cameraPosition !== null) {
      this.root.position.set(cameraPosition.x, 0, cameraPosition.z);
    }
    if (this.transitioning) {
      this.elapsed += deltaSeconds;
      const duration = this.transitionSeconds;
      const alpha = duration <= 0 ? 1 : clamp(this.elapsed / duration, 0, 1);
      this.progress = alpha;
      this.currentParams = blendParams(this.fromParams, this.toParams, alpha);
      if (alpha >= 1) {
        this.transitioning = false;
        this.progress = 1;
        this.currentLabel = this.targetType;
        this.currentParams = { ...this.toParams };
      }
      const kind = this.currentKindFor(this.currentParams, !this.transitioning);
      if (!this.transitioning) this.currentKind = kind;
      this.applyCurrent(this.currentParams, kind);
    }
  }

  snapshot(): WeatherState {
    return {
      type: this.targetType,
      fromType: this.currentLabel,
      intensity: this.targetIntensity,
      transitionSeconds: this.transitionSeconds,
      progress: this.progress,
      transitioning: this.transitioning,
      wind: this.currentParams.wind,
      cloudCover: this.currentParams.cloudCover,
      cloudOpacity: this.currentParams.cloudOpacity,
      precipitation: this.currentParams.precipitation,
      precipitationType: this.currentKind,
      precipitationCount:
        this.currentKind === 'none' ? 0 : this.ctx.tier.precipitationCount,
      sunFactor: this.currentParams.sunFactor,
      fogDensity: this.currentParams.fogDensity,
    };
  }

  private currentKindFor(params: WeatherParams, complete: boolean): PrecipitationType {
    if (params.precipitation <= 0.01) return 'none';
    if (complete) {
      return this.toParams.precipitationType;
    }
    const toKind = this.toParams.precipitationType;
    const fromKind = this.fromParams.precipitationType;
    if (toKind === fromKind) return toKind;
    if (toKind === 'none') return this.progress >= 0.85 ? 'none' : fromKind;
    return this.progress >= 0.3 ? toKind : fromKind;
  }

  private applyCurrent(params: WeatherParams, kind: PrecipitationType): void {
    this.currentKind = kind;
    this.sky.applyWeather(params);
    const rainOpacity = kind === 'rain' ? clamp(params.precipitation * 0.78, 0, 1) : 0;
    const snowOpacity = kind === 'snow' ? clamp(params.precipitation * 0.85, 0, 1) : 0;
    this.rainOpacity.value = rainOpacity;
    this.snowOpacity.value = snowOpacity;
    this.rainPoints.visible = rainOpacity > 0.008;
    this.snowPoints.visible = snowOpacity > 0.008;
  }

  private createPrecipitation(
    count: number,
    kind: 'rain' | 'snow',
  ): {
    geometry: BufferGeometry;
    material: PointsNodeMaterial;
    opacity: UniformNode<'float'>;
    points: Points;
  } {
    const random = createRandom(this.ctx.seed ^ (kind === 'rain' ? 0x7261696e : 0x736e6f77));
    const radius = 16;
    const height = kind === 'rain' ? 20 : 16;
    const bases = new Float32Array(count * 3);
    const seeds = new Float32Array(count * 3);
    for (let i = 0; i < count; i += 1) {
      const index = i * 3;
      const angle = random() * Math.PI * 2;
      const distance = Math.sqrt(random()) * radius;
      bases[index] = Math.cos(angle) * distance;
      bases[index + 1] = 0;
      bases[index + 2] = Math.sin(angle) * distance;
      seeds[index] = 0.5 + random() * 0.5;
      seeds[index + 1] = random();
      seeds[index + 2] = random();
    }
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new BufferAttribute(bases, 3));
    geometry.setAttribute('aSeed', new BufferAttribute(seeds, 3));
    const vertexBase = attribute('position', 'vec3') as Node<'vec3'>;
    const vertexSeed = attribute('aSeed', 'vec3') as Node<'vec3'>;
    const liveTime = time;
    const speed = kind === 'rain' ? 1.45 : 0.32;
    const swayAmount = kind === 'rain' ? 0.4 : 1.1;
    const fall = fract(vertexSeed.y.sub(liveTime.mul(speed)).add(vertexSeed.z));
    const swayX = sin(liveTime.mul(kind === 'rain' ? 0.9 : 0.5).add(vertexSeed.x.mul(6.28318))).mul(
      swayAmount,
    );
    const swayZ = cos(liveTime.mul(kind === 'rain' ? 0.7 : 0.43).add(vertexSeed.x.mul(6.28318))).mul(
      swayAmount * 0.8,
    );
    const opacity = uniform(0);
    const material = new PointsNodeMaterial({
      transparent: true,
      depthWrite: false,
    });
    material.positionNode = vec3(
      vertexBase.x.add(swayX),
      fall.mul(float(height)),
      vertexBase.z.add(swayZ),
    ) as Node<'vec3'>;
    material.sizeNode = float(kind === 'rain' ? 3.2 : 5.6);
    material.colorNode = tslColor(kind === 'rain' ? '#cfe3ff' : '#ffffff');
    material.opacityNode = opacity;
    const points = new Points(geometry, material);
    points.name = `world-${kind}`;
    points.frustumCulled = false;
    points.renderOrder = 20;
    points.visible = false;
    return { geometry, material, opacity, points };
  }
}

