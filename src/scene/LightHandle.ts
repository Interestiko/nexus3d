import {
  AmbientLight,
  DirectionalLight,
  HemisphereLight,
  MathUtils,
  Object3D,
  PointLight,
  SpotLight,
} from 'three';
import type { Light } from 'three';
import { NexusError } from '../core/errors.js';
import { createId } from '../core/ids.js';
import { invalid, readColor, readNumber } from '../core/validation.js';
import type { ColorInput } from '../core/types.js';
import type { LightType, NexusLight } from './types.js';
import type { ResolvedLightOptions } from './validation.js';

/** Owns one light and its optional target and shadow map. */
export class LightHandle implements NexusLight {
  readonly id: string;
  readonly name: string;
  readonly type: LightType;
  readonly light: Light;
  readonly target: Object3D | null;
  private disposedFlag = false;
  private readonly onDispose: (light: LightHandle) => void;

  constructor(options: ResolvedLightOptions, onDispose: (light: LightHandle) => void) {
    this.id = createId('light');
    this.name = options.name ?? this.id;
    this.type = options.type;
    this.onDispose = onDispose;

    switch (options.type) {
      case 'ambient': {
        this.light = new AmbientLight(options.color, options.intensity);
        this.target = null;
        break;
      }
      case 'hemisphere': {
        this.light = new HemisphereLight(options.skyColor, options.groundColor, options.intensity);
        this.target = null;
        break;
      }
      case 'directional': {
        const light = new DirectionalLight(options.color, options.intensity);
        light.position.set(...options.position);
        light.castShadow = options.castShadow;
        light.shadow.mapSize.set(options.shadowMapSize, options.shadowMapSize);
        light.shadow.camera.left = -options.shadowCameraSize;
        light.shadow.camera.right = options.shadowCameraSize;
        light.shadow.camera.top = options.shadowCameraSize;
        light.shadow.camera.bottom = -options.shadowCameraSize;
        light.shadow.camera.near = options.shadowNear;
        light.shadow.camera.far = options.shadowFar;
        light.shadow.camera.updateProjectionMatrix();
        light.shadow.bias = options.shadowBias;
        light.shadow.normalBias = options.shadowNormalBias;
        light.shadow.radius = options.shadowRadius;
        this.light = light;
        this.target = new Object3D();
        this.target.position.set(...options.target);
        break;
      }
      case 'point': {
        const light = new PointLight(
          options.color,
          options.intensity,
          options.distance,
          options.decay,
        );
        light.position.set(...options.position);
        light.castShadow = options.castShadow;
        light.shadow.mapSize.set(options.shadowMapSize, options.shadowMapSize);
        light.shadow.bias = options.shadowBias;
        light.shadow.normalBias = options.shadowNormalBias;
        light.shadow.radius = options.shadowRadius;
        this.light = light;
        this.target = null;
        break;
      }
      case 'spot': {
        const light = new SpotLight(
          options.color,
          options.intensity,
          options.distance,
          MathUtils.degToRad(options.angle),
          options.penumbra,
          options.decay,
        );
        light.position.set(...options.position);
        light.castShadow = options.castShadow;
        light.shadow.mapSize.set(options.shadowMapSize, options.shadowMapSize);
        light.shadow.camera.near = options.shadowNear;
        light.shadow.camera.far = options.shadowFar;
        light.shadow.camera.updateProjectionMatrix();
        light.shadow.bias = options.shadowBias;
        light.shadow.normalBias = options.shadowNormalBias;
        light.shadow.radius = options.shadowRadius;
        this.light = light;
        this.target = new Object3D();
        this.target.position.set(...options.target);
        break;
      }
    }

    this.light.name = this.name;
    this.light.userData.nexusId = this.id;
    if (this.target !== null) {
      this.target.name = `${this.name}-target`;
      (this.light as DirectionalLight | SpotLight).target = this.target;
    }
  }

  get disposed(): boolean {
    return this.disposedFlag;
  }

  setIntensity(value: number): this {
    this.assertAlive();
    this.light.intensity = readNumber(value, 'light.intensity', { min: 0, max: 1000 });
    return this;
  }

  setColor(color: ColorInput): this {
    this.assertAlive();
    this.light.color.set(readColor(color, 'light.color'));
    return this;
  }

  setPosition(x: number, y: number, z: number): this {
    this.assertAlive();
    if (this.type !== 'directional' && this.type !== 'point' && this.type !== 'spot') {
      throw invalid(
        'light.position',
        `A ${this.type} light has no position.`,
        'Use setPosition() with directional, point, or spot lights.',
      );
    }
    this.light.position.set(
      readNumber(x, 'light.position.x'),
      readNumber(y, 'light.position.y'),
      readNumber(z, 'light.position.z'),
    );
    return this;
  }

  setTarget(x: number, y: number, z: number): this {
    this.assertAlive();
    if (this.type !== 'directional' && this.type !== 'spot') {
      throw invalid(
        'light.target',
        `A ${this.type} light has no target.`,
        'Use setTarget() with directional or spot lights.',
      );
    }
    const target = this.target;
    if (target === null) {
      throw invalid(
        'light.target',
        `A ${this.type} light has no target.`,
        'Use setTarget() with directional or spot lights.',
      );
    }
    target.position.set(
      readNumber(x, 'light.target.x'),
      readNumber(y, 'light.target.y'),
      readNumber(z, 'light.target.z'),
    );
    return this;
  }

  setDistance(distance: number): this {
    this.assertAlive();
    if (this.type !== 'point' && this.type !== 'spot') {
      throw invalid(
        'light.distance',
        `A ${this.type} light has no distance.`,
        'Use setDistance() with point or spot lights.',
      );
    }
    (this.light as PointLight | SpotLight).distance = readNumber(distance, 'light.distance', {
      min: 0,
    });
    return this;
  }

  setDecay(decay: number): this {
    this.assertAlive();
    if (this.type !== 'point' && this.type !== 'spot') {
      throw invalid(
        'light.decay',
        `A ${this.type} light has no decay.`,
        'Use setDecay() with point or spot lights.',
      );
    }
    (this.light as PointLight | SpotLight).decay = readNumber(decay, 'light.decay', { min: 0 });
    return this;
  }

  setAngle(angle: number): this {
    this.assertAlive();
    if (this.type !== 'spot') {
      throw invalid(
        'light.angle',
        `A ${this.type} light has no cone angle.`,
        'Use setAngle() with spot lights.',
      );
    }
    (this.light as SpotLight).angle = MathUtils.degToRad(
      readNumber(angle, 'light.angle', { min: 1, max: 89 }),
    );
    return this;
  }

  setPenumbra(penumbra: number): this {
    this.assertAlive();
    if (this.type !== 'spot') {
      throw invalid(
        'light.penumbra',
        `A ${this.type} light has no penumbra.`,
        'Use setPenumbra() with spot lights.',
      );
    }
    (this.light as SpotLight).penumbra = readNumber(penumbra, 'light.penumbra', {
      min: 0,
      max: 1,
    });
    return this;
  }

  dispose(): void {
    if (this.disposedFlag) return;
    this.disposedFlag = true;
    this.light.removeFromParent();
    this.target?.removeFromParent();
    const shadow = (this.light as Light & { shadow?: { map?: { dispose(): void } | null } }).shadow;
    shadow?.map?.dispose();
    (this.light as Light & { dispose?: () => void }).dispose?.();
    this.onDispose(this);
  }

  private assertAlive(): void {
    if (this.disposedFlag) {
      throw new NexusError('DISPOSED', 'This light is disposed.', {
        hint: 'Add a new light with scene.lights.add().',
      });
    }
  }
}
