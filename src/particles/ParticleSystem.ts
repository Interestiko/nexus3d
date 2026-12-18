import {
  AdditiveBlending,
  BufferGeometry,
  Float32BufferAttribute,
  Group,
  InstancedBufferAttribute,
  NormalBlending,
  Points,
  PointsNodeMaterial,
  Sprite,
  SpriteNodeMaterial,
} from 'three/webgpu';
import type { Node, UniformNode } from 'three/webgpu';
import {
  attribute,
  color,
  cos,
  float,
  fract,
  instanceIndex,
  instancedBufferAttribute,
  mix,
  sin,
  smoothstep,
  time,
  uniform,
  vec2,
  vec3,
} from 'three/tsl';
import { createId } from '../core/ids.js';
import { NexusError } from '../core/errors.js';
import { readBoolean } from '../core/readers.js';
import { readNumber } from '../core/validation.js';
import type { NexusParticles, ParticleOptions, ResolvedParticleOptions } from './types.js';

function createRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state += 0x6d2b79f5;
    let value = Math.imul(state ^ (state >>> 15), 1 | state);
    value ^= value + Math.imul(value ^ (value >>> 7), 61 | value);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

function assertAlive(disposed: boolean): void {
  if (disposed) {
    throw new NexusError('DISPOSED', 'This particle system is disposed.', {
      hint: 'Add a new particle system with scene.particles.add().',
    });
  }
}

/** One particle system with an instanced-sprite path and a Points fallback. */
export class ParticleSystem implements NexusParticles {
  readonly id: string;
  readonly name: string;
  readonly count: number;

  private readonly root: Group;
  private readonly sprite: Sprite;
  private readonly points: Points;
  private readonly spriteMaterial: SpriteNodeMaterial;
  private readonly pointsMaterial: PointsNodeMaterial;
  private readonly pointsGeometry: BufferGeometry;
  private readonly opacityUniform: UniformNode<'float'>;
  private readonly baseOptions: ResolvedParticleOptions;
  private opacityValue: number;
  private positionValue: [number, number, number];
  private enabledFlag: boolean;
  private fallbackFlag: boolean;
  private disposedFlag = false;
  private readonly onDispose: (particles: ParticleSystem) => void;

  constructor(options: ResolvedParticleOptions, onDispose: (particles: ParticleSystem) => void) {
    this.id = createId('particles');
    this.name = options.name ?? this.id;
    this.count = options.count;
    this.baseOptions = options;
    this.opacityValue = options.opacity;
    this.positionValue = [options.position[0], options.position[1], options.position[2]];
    this.enabledFlag = true;
    this.fallbackFlag = options.fallback;
    this.onDispose = onDispose;
    this.opacityUniform = uniform(options.opacity);

    this.root = new Group();
    this.root.name = this.name;
    this.root.position.set(options.position[0], options.position[1], options.position[2]);

    const random = createRandom(0x5eed + options.count * 131);
    const basePositions = new Float32Array(options.count * 3);
    const seedData = new Float32Array(options.count * 3);
    for (let i = 0; i < options.count; i += 1) {
      const angle = random() * Math.PI * 2;
      const radius = Math.sqrt(random()) * options.spread;
      const index = i * 3;
      basePositions[index] = Math.cos(angle) * radius;
      basePositions[index + 1] = 0;
      basePositions[index + 2] = Math.sin(angle) * radius;
      seedData[index] = 0.5 + random() * 0.5;
      seedData[index + 1] = random();
      seedData[index + 2] = random();
    }

    const blending = options.blending === 'additive' ? AdditiveBlending : NormalBlending;
    const liveTime = time;
    const swayAmount = options.spread * 0.12;

    // Primary path: instanced sprites driven by instanced attributes.
    const baseAttribute = new InstancedBufferAttribute(basePositions, 3);
    const seedAttribute = new InstancedBufferAttribute(seedData, 3);
    const instancedBase = instancedBufferAttribute(baseAttribute) as Node<'vec3'>;
    const instancedSeed = instancedBufferAttribute(seedAttribute) as Node<'vec3'>;
    const spriteCycle = fract(
      liveTime
        .mul(mix(0.12, 0.34, instancedSeed.x))
        .mul(float(options.speed))
        .add(instancedSeed.y),
    );
    const spriteSwayX = sin(liveTime.mul(0.9).add(instancedSeed.z.mul(6.28318))).mul(swayAmount);
    const spriteSwayZ = cos(liveTime.mul(0.7).add(instancedSeed.z.mul(6.28318))).mul(
      swayAmount * 0.8,
    );
    const spritePosition = vec3(
      instancedBase.x.add(spriteSwayX),
      spriteCycle.mul(float(options.height)),
      instancedBase.z.add(spriteSwayZ),
    );
    const instancedId = float(instanceIndex);

    this.spriteMaterial = new SpriteNodeMaterial({
      transparent: true,
      depthWrite: false,
      blending,
    });
    this.spriteMaterial.positionNode = spritePosition;
    this.spriteMaterial.scaleNode = vec2(options.size).mul(
      mix(0.65, 1.35, instancedSeed.x),
    );
    this.spriteMaterial.colorNode = color(options.color).mul(
      mix(0.7, 1.2, fract(instancedId.mul(0.6180339))),
    );
    this.spriteMaterial.opacityNode = this.opacityUniform
      .mul(smoothstep(0, 0.12, spriteCycle))
      .mul(float(1).sub(smoothstep(0.72, 1, spriteCycle)));

    this.sprite = new Sprite(this.spriteMaterial);
    this.sprite.name = `${this.name}:sprite`;
    this.sprite.count = options.count;
    this.sprite.frustumCulled = false;
    this.root.add(this.sprite);

    // Fallback path: Points with a per-vertex position node.
    this.pointsGeometry = new BufferGeometry();
    this.pointsGeometry.setAttribute('position', new Float32BufferAttribute(basePositions, 3));
    this.pointsGeometry.setAttribute('aSeed', new Float32BufferAttribute(seedData, 3));
    const vertexBase = attribute('position', 'vec3') as Node<'vec3'>;
    const vertexSeed = attribute('aSeed', 'vec3') as Node<'vec3'>;
    const pointsCycle = fract(
      liveTime
        .mul(mix(0.12, 0.34, vertexSeed.x))
        .mul(float(options.speed))
        .add(vertexSeed.y),
    );
    const pointsSwayX = sin(liveTime.mul(0.9).add(vertexSeed.z.mul(6.28318))).mul(swayAmount);
    const pointsSwayZ = cos(liveTime.mul(0.7).add(vertexSeed.z.mul(6.28318))).mul(
      swayAmount * 0.8,
    );

    this.pointsMaterial = new PointsNodeMaterial({
      transparent: true,
      depthWrite: false,
      blending,
    });
    this.pointsMaterial.positionNode = vec3(
      vertexBase.x.add(pointsSwayX),
      pointsCycle.mul(float(options.height)),
      vertexBase.z.add(pointsSwayZ),
    ) as Node<'vec3'>;
    this.pointsMaterial.sizeNode = float(options.size * 90);
    this.pointsMaterial.colorNode = color(options.color);
    this.pointsMaterial.opacityNode = this.opacityUniform
      .mul(smoothstep(0, 0.12, pointsCycle))
      .mul(float(1).sub(smoothstep(0.72, 1, pointsCycle)));

    this.points = new Points(this.pointsGeometry, this.pointsMaterial);
    this.points.name = `${this.name}:points`;
    this.points.frustumCulled = false;
    this.root.add(this.points);

    this.updateVisibility();
  }

  get position(): readonly [number, number, number] {
    return this.positionValue;
  }

  get enabled(): boolean {
    return this.enabledFlag;
  }

  get fallbackActive(): boolean {
    return this.fallbackFlag;
  }

  /** The scene-graph root. Used by the particle manager and cost measurement. */
  get nativeRoot(): Group {
    return this.root;
  }

  setEnabled(enabled: boolean): this {
    assertAlive(this.disposedFlag);
    this.enabledFlag = readBoolean(enabled, 'particles.enabled', this.enabledFlag);
    this.updateVisibility();
    return this;
  }

  setFallback(fallback: boolean): this {
    assertAlive(this.disposedFlag);
    this.fallbackFlag = readBoolean(fallback, 'particles.fallback', this.fallbackFlag);
    this.updateVisibility();
    return this;
  }

  setPosition(x: number, y: number, z: number): this {
    assertAlive(this.disposedFlag);
    const nextX = readNumber(x, 'particles.position.x');
    const nextY = readNumber(y, 'particles.position.y');
    const nextZ = readNumber(z, 'particles.position.z');
    this.positionValue = [nextX, nextY, nextZ];
    this.root.position.set(nextX, nextY, nextZ);
    return this;
  }

  setOpacity(opacity: number): this {
    assertAlive(this.disposedFlag);
    this.opacityValue = readNumber(opacity, 'particles.opacity', {
      min: 0,
      max: 1,
    });
    this.opacityUniform.value = this.opacityValue;
    return this;
  }

  /** @internal Returns the current particle settings for serialization. */
  describe(): { readonly options: ParticleOptions; readonly enabled: boolean } {
    return {
      options: {
        name: this.name,
        count: this.count,
        position: [this.positionValue[0], this.positionValue[1], this.positionValue[2]],
        color: this.baseOptions.color,
        size: this.baseOptions.size,
        speed: this.baseOptions.speed,
        spread: this.baseOptions.spread,
        height: this.baseOptions.height,
        opacity: this.opacityValue,
        blending: this.baseOptions.blending,
        fallback: this.fallbackFlag,
      },
      enabled: this.enabledFlag,
    };
  }

  dispose(): void {
    if (this.disposedFlag) return;
    this.disposedFlag = true;
    this.root.removeFromParent();
    this.root.clear();
    this.pointsGeometry.dispose();
    this.spriteMaterial.dispose();
    this.pointsMaterial.dispose();
    this.onDispose(this);
  }

  private updateVisibility(): void {
    this.root.visible = this.enabledFlag;
    this.sprite.visible = !this.fallbackFlag;
    this.points.visible = this.fallbackFlag;
  }
}
