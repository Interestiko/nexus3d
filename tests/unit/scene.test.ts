import {
  AmbientLight,
  BoxGeometry,
  Color,
  DirectionalLight,
  DoubleSide,
  HemisphereLight,
  Mesh,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  PointLight,
  SpotLight,
} from 'three';
import { describe, expect, it, vi } from 'vitest';
import { NexusError } from '../../src/core/errors.js';
import { Scene } from '../../src/scene/Scene.js';
import { SceneManager } from '../../src/scene/SceneManager.js';
import type { CameraHandle } from '../../src/scene/CameraHandle.js';
import type { LightHandle } from '../../src/scene/LightHandle.js';
import type { SceneObject } from '../../src/scene/SceneObject.js';
import type { NexusCamera, NexusLight, NexusObject } from '../../src/scene/types.js';

function asObject(object: NexusObject): SceneObject {
  return object as SceneObject;
}

function asCamera(camera: NexusCamera): CameraHandle {
  return camera as CameraHandle;
}

function asLight(light: NexusLight): LightHandle {
  return light as LightHandle;
}

function makeScene(onDispose: (scene: Scene) => void = () => undefined): Scene {
  return new Scene({ name: 'Test scene', background: '#000000' }, 16 / 9, onDispose);
}

describe('Scene', () => {
  it('creates a named scene with a background', () => {
    const scene = makeScene();
    expect(scene.name).toBe('Test scene');
    expect(scene.id).toMatch(/^scene-\d+$/);
    expect(scene.nativeScene.name).toBe('Test scene');
    expect((scene.nativeScene.background as Color).getHexString()).toBe('000000');
    expect(scene.disposed).toBe(false);
    expect(scene.resourceCount).toBe(0);
  });

  it('uses a default background and id', () => {
    const scene = new Scene({}, 1, () => undefined);
    expect(scene.name).toBe(scene.id);
    expect((scene.nativeScene.background as Color).getHexString()).toBe('0b0d12');
  });

  it('supports a null background', () => {
    const scene = new Scene({ background: null }, 1, () => undefined);
    expect(scene.nativeScene.background).toBeNull();
  });

  it('adds a camera and makes it active', () => {
    const scene = makeScene();
    const camera = scene.cameras.add({ fov: 60, position: [1, 2, 3] });

    expect(scene.cameras.active).toBe(camera);
    expect(scene.cameras.list()).toEqual([camera]);
    expect(camera.fov).toBe(60);
    expect(camera.aspect).toBeCloseTo(16 / 9);
    expect(asCamera(camera).camera.position.toArray()).toEqual([1, 2, 3]);
    expect(scene.resourceCount).toBe(1);
  });

  it('updates the camera aspect', () => {
    const scene = makeScene();
    const camera = scene.cameras.add();
    scene.updateAspect(2);
    expect(camera.aspect).toBe(2);
  });

  it('adds lights and objects and tracks resources', () => {
    const scene = makeScene();
    scene.cameras.add();
    const light = scene.lights.add({ type: 'directional', castShadow: true });
    const object = scene.objects.add({ geometry: { type: 'box' } });

    expect(scene.resourceCount).toBe(3);
    expect(scene.lights.list()).toEqual([light]);
    expect(scene.objects.list()).toEqual([object]);
    expect(scene.nativeScene.children).toHaveLength(3);
  });

  it('removes an object and disposes it', () => {
    const scene = makeScene();
    const object = scene.objects.add({ geometry: { type: 'box' } });
    scene.objects.remove(object);

    expect(scene.objects.list()).toEqual([]);
    expect(scene.resourceCount).toBe(0);
    expect(asObject(object).mesh.parent).toBeNull();
  });

  it('disposes a camera and moves the active camera', () => {
    const scene = makeScene();
    const first = scene.cameras.add();
    const second = scene.cameras.add();

    first.dispose();

    expect(scene.cameras.active).toBe(second);
    expect(scene.cameras.list()).toEqual([second]);
    expect(scene.resourceCount).toBe(1);
  });

  it('disposes a light and its target', () => {
    const scene = makeScene();
    const light = scene.lights.add({ type: 'directional', castShadow: true });
    const target = asLight(light).target;

    light.dispose();

    expect(scene.lights.list()).toEqual([]);
    expect(asLight(light).light.parent).toBeNull();
    expect(target?.parent).toBeNull();
    expect(scene.resourceCount).toBe(0);
  });

  it('sets and clears the background', () => {
    const scene = makeScene();
    scene.setBackground('#ff0000');
    expect((scene.nativeScene.background as Color).getHexString()).toBe('ff0000');
    scene.setBackground(null);
    expect(scene.nativeScene.background).toBeNull();
  });

  it('rejects an unknown active camera', () => {
    const scene = makeScene();
    const other = makeScene();
    const camera = other.cameras.add();

    expect(() => scene.cameras.setActive(camera)).toThrowError(
      expect.objectContaining({ code: 'UNKNOWN_CAMERA' }),
    );
  });

  it('disposes all resources and clears the native scene', () => {
    const onDispose = vi.fn();
    const scene = makeScene(onDispose);
    scene.cameras.add();
    scene.lights.add({ type: 'hemisphere' });
    scene.objects.add({ geometry: { type: 'sphere' } });

    scene.dispose();

    expect(scene.disposed).toBe(true);
    expect(scene.resourceCount).toBe(0);
    expect(scene.cameras.list()).toEqual([]);
    expect(scene.lights.list()).toEqual([]);
    expect(scene.objects.list()).toEqual([]);
    expect(scene.cameras.active).toBeNull();
    expect(scene.nativeScene.children).toHaveLength(0);
    expect(scene.nativeScene.background).toBeNull();
    expect(onDispose).toHaveBeenCalledTimes(1);

    scene.dispose();
    expect(onDispose).toHaveBeenCalledTimes(1);
  });

  it('reports dispose errors after cleanup', () => {
    const scene = makeScene();
    const object = scene.objects.add({ geometry: { type: 'box' } });
    object.dispose = () => {
      throw new Error('dispose failed');
    };

    expect(() => scene.dispose()).toThrowError(
      expect.objectContaining({ code: 'RESOURCE_DISPOSE_FAILED' }),
    );
    expect(scene.disposed).toBe(true);
    expect(scene.resourceCount).toBe(0);
    expect(scene.nativeScene.children).toHaveLength(0);
  });

  it('rejects changes after dispose', () => {
    const scene = makeScene();
    scene.dispose();

    expect(() => scene.setBackground('#ffffff')).toThrowError(
      expect.objectContaining({ code: 'SCENE_DISPOSED' }),
    );
    expect(() => scene.cameras.add()).toThrowError(
      expect.objectContaining({ code: 'SCENE_DISPOSED' }),
    );
    expect(() => scene.lights.add({ type: 'ambient' })).toThrowError(
      expect.objectContaining({ code: 'SCENE_DISPOSED' }),
    );
    expect(() => scene.objects.add({ geometry: { type: 'box' } })).toThrowError(
      expect.objectContaining({ code: 'SCENE_DISPOSED' }),
    );
    expect(() => scene.particles.add()).toThrowError(
      expect.objectContaining({ code: 'SCENE_DISPOSED' }),
    );
  });

  it('adds particle systems and toggles runtime state', () => {
    const scene = makeScene();
    const particles = scene.particles.add({
      name: 'Sparks',
      count: 24,
      position: [1, 2, 3],
      color: '#ffaa00',
      size: 0.2,
      speed: 0.8,
      spread: 2,
      height: 4,
      opacity: 0.5,
      blending: 'normal',
    });

    expect(particles.name).toBe('Sparks');
    expect(particles.count).toBe(24);
    expect(particles.position).toEqual([1, 2, 3]);
    expect(particles.enabled).toBe(true);
    expect(particles.fallbackActive).toBe(false);
    expect(scene.particles.list()).toEqual([particles]);
    expect(scene.resourceCount).toBe(1);
    expect(scene.nativeScene.children).toHaveLength(1);

    particles.setEnabled(false);
    expect(particles.enabled).toBe(false);
    expect(
      (particles as unknown as { nativeRoot: { visible: boolean } }).nativeRoot.visible,
    ).toBe(false);
    particles.setEnabled(true).setFallback(true);
    expect(particles.fallbackActive).toBe(true);
    particles.setPosition(4, 5, 6).setOpacity(0.25);
    expect(particles.position).toEqual([4, 5, 6]);

    expect(() => particles.setEnabled('yes' as never)).toThrowError(
      expect.objectContaining({ code: 'INVALID_OPTION', path: 'particles.enabled' }),
    );
    expect(() => particles.setFallback(1 as never)).toThrowError(
      expect.objectContaining({ code: 'INVALID_OPTION', path: 'particles.fallback' }),
    );
    expect(() => particles.setPosition(Number.NaN, 0, 0)).toThrowError(
      expect.objectContaining({ code: 'INVALID_OPTION', path: 'particles.position.x' }),
    );
    expect(() => particles.setOpacity(2)).toThrowError(
      expect.objectContaining({ code: 'INVALID_OPTION', path: 'particles.opacity' }),
    );
    expect(() =>
      scene.particles.add({ count: 0 }),
    ).toThrowError(expect.objectContaining({ code: 'INVALID_OPTION', path: 'particles.count' }));
    expect(() =>
      scene.particles.add({ fallback: 'yes' as never }),
    ).toThrowError(expect.objectContaining({ code: 'INVALID_OPTION', path: 'particles.fallback' }));

    particles.dispose();
    particles.dispose();
    expect(scene.particles.list()).toEqual([]);
    expect(scene.resourceCount).toBe(0);
    expect(scene.nativeScene.children).toHaveLength(0);
    expect(() => particles.setEnabled(false)).toThrowError(
      expect.objectContaining({ code: 'DISPOSED' }),
    );
  });

  it('disposes particle systems with the scene', () => {
    const scene = makeScene();
    const particles = scene.particles.add({ count: 8 });
    expect(scene.resourceCount).toBe(1);
    scene.dispose();
    expect(scene.resourceCount).toBe(0);
    expect(scene.particles.list()).toEqual([]);
    expect(scene.nativeScene.children).toHaveLength(0);
    expect(() => particles.setOpacity(0.1)).toThrowError(
      expect.objectContaining({ code: 'DISPOSED' }),
    );
  });
});

describe('SceneObject', () => {
  it('creates a box with a standard material', () => {
    const scene = makeScene();
    const object = scene.objects.add({
      name: 'Crate',
      geometry: { type: 'box', width: 2, height: 3, depth: 4 },
      material: { color: '#ff0000', metalness: 0.5, roughness: 0.2, side: 'double' },
      position: [1, 2, 3],
      rotation: [0, 90, 0],
      scale: [2, 2, 2],
    });
    const mesh = asObject(object).mesh as Mesh<BoxGeometry, MeshStandardMaterial>;

    expect(object.name).toBe('Crate');
    expect(mesh.geometry.parameters).toMatchObject({ width: 2, height: 3, depth: 4 });
    expect(mesh.material.color.getHexString()).toBe('ff0000');
    expect(mesh.material.metalness).toBe(0.5);
    expect(mesh.material.roughness).toBe(0.2);
    expect(mesh.material.side).toBe(DoubleSide);
    expect(mesh.position.toArray()).toEqual([1, 2, 3]);
    expect(mesh.rotation.y).toBeCloseTo(Math.PI / 2);
    expect(mesh.scale.toArray()).toEqual([2, 2, 2]);
  });

  it('updates transforms and visibility', () => {
    const scene = makeScene();
    const object = scene.objects.add({ geometry: { type: 'sphere' } });

    object.setPosition(4, 5, 6).setRotation(0, 0, 90).setScale(1, 2, 3).setVisible(false);

    expect(asObject(object).mesh.position.toArray()).toEqual([4, 5, 6]);
    expect(asObject(object).mesh.rotation.z).toBeCloseTo(Math.PI / 2);
    expect(asObject(object).mesh.scale.toArray()).toEqual([1, 2, 3]);
    expect(asObject(object).mesh.visible).toBe(false);
  });

  it('rejects invalid transforms and visibility', () => {
    const scene = makeScene();
    const object = scene.objects.add({ geometry: { type: 'box' } });

    expect(() => object.setPosition(Number.NaN, 0, 0)).toThrowError(
      expect.objectContaining({ code: 'INVALID_OPTION', path: 'object.position.x' }),
    );
    expect(() => object.setRotation(0, Number.POSITIVE_INFINITY, 0)).toThrow(NexusError);
    expect(() => object.setScale(-1, 1, 1)).toThrow(NexusError);
    expect(() => object.setScale(0, 1, 1)).toThrow(NexusError);
    expect(() => object.setVisible('yes' as never)).toThrow(NexusError);
    expect(asObject(object).mesh.position.toArray()).toEqual([0, 0, 0]);
    expect(asObject(object).mesh.scale.toArray()).toEqual([1, 1, 1]);
    expect(asObject(object).mesh.visible).toBe(true);
  });

  it('rejects transform and visibility updates after dispose', () => {
    const scene = makeScene();
    const object = scene.objects.add({ geometry: { type: 'box' } });
    object.dispose();

    for (const update of [
      () => object.setPosition(1, 2, 3),
      () => object.setRotation(0, 90, 0),
      () => object.setScale(2, 2, 2),
      () => object.setVisible(false),
    ]) {
      expect(update).toThrowError(expect.objectContaining({ code: 'DISPOSED' }));
    }
    expect(asObject(object).mesh.position.toArray()).toEqual([0, 0, 0]);
    expect(asObject(object).mesh.visible).toBe(true);
  });

  it('disposes once', () => {
    const scene = makeScene();
    const object = scene.objects.add({ geometry: { type: 'plane' } });

    object.dispose();
    object.dispose();

    expect(asObject(object).mesh.parent).toBeNull();
    expect(scene.objects.list()).toEqual([]);
    expect(scene.resourceCount).toBe(0);
  });

  it('swaps standalone materials and disposes owned materials', () => {
    const scene = makeScene();
    const object = scene.objects.add({
      geometry: { type: 'sphere' },
      material: { color: '#ff0000' },
    });
    const mesh = asObject(object).mesh as Mesh;
    const first = mesh.material as MeshStandardMaterial;
    const firstDispose = vi.spyOn(first, 'dispose');
    expect(object.material).toBeNull();

    object.setMaterial({ preset: 'glass', name: 'Standalone glass' });
    expect(mesh.material).toBeInstanceOf(MeshPhysicalMaterial);
    expect((mesh.material as MeshPhysicalMaterial).transmission).toBe(1);
    expect(firstDispose).toHaveBeenCalledTimes(1);
    expect(object.material).toBeNull();

    const glass = mesh.material as MeshPhysicalMaterial;
    const glassDispose = vi.spyOn(glass, 'dispose');
    expect(() => object.setMaterial({ metalness: 2 })).toThrowError(
      expect.objectContaining({ code: 'INVALID_OPTION', path: 'object.material.metalness' }),
    );
    expect(mesh.material).toBe(glass);
    expect(() => object.setMaterial(undefined as never)).toThrowError(
      expect.objectContaining({ code: 'INVALID_OPTION', path: 'object.material' }),
    );
    expect(mesh.material).toBe(glass);

    object.setMaterial({ preset: 'glass', name: 'Standalone glass' });
    const replacement = mesh.material as MeshPhysicalMaterial;
    expect(replacement).not.toBe(glass);
    expect(glassDispose).toHaveBeenCalledTimes(1);
    const replacementDispose = vi.spyOn(replacement, 'dispose');

    object.dispose();
    expect(replacementDispose).toHaveBeenCalledTimes(1);
    expect(() => object.setMaterial({ preset: 'metal' })).toThrowError(
      expect.objectContaining({ code: 'DISPOSED' }),
    );
  });
});

describe('CameraHandle', () => {
  it('updates projection and position', () => {
    const scene = makeScene();
    const camera = scene.cameras.add({ fov: 50, near: 0.1, far: 100 });

    camera.setFov(70).setNear(1).setFar(200).setPosition(1, 2, 3).lookAt(0, 1, 0);

    expect(camera.fov).toBe(70);
    expect(asCamera(camera).camera.near).toBe(1);
    expect(asCamera(camera).camera.far).toBe(200);
    expect(asCamera(camera).camera.position.toArray()).toEqual([1, 2, 3]);
  });

  it('rejects invalid projection values', () => {
    const scene = makeScene();
    const camera = scene.cameras.add({ near: 1, far: 10 });

    expect(() => camera.setFov(0)).toThrow(NexusError);
    expect(() => camera.setNear(20)).toThrow(NexusError);
    expect(() => camera.setFar(0.5)).toThrow(NexusError);
  });

  it('rejects updates after the camera is disposed', () => {
    const scene = makeScene();
    const camera = scene.cameras.add({ fov: 50, near: 0.1, far: 100 });
    const initialAspect = camera.aspect;
    const internal = asCamera(camera);
    camera.dispose();

    for (const update of [
      () => camera.setPosition(1, 2, 3),
      () => camera.lookAt(0, 1, 0),
      () => camera.setFov(70),
      () => camera.setNear(1),
      () => camera.setFar(200),
      () => internal.setAspect(2),
    ]) {
      expect(update).toThrowError(expect.objectContaining({ code: 'DISPOSED' }));
    }
    expect(camera.fov).toBe(50);
    expect(camera.aspect).toBe(initialAspect);
    expect(internal.camera.aspect).toBe(initialAspect);
  });

  it('disposes once', () => {
    const scene = makeScene();
    const camera = scene.cameras.add();

    camera.dispose();
    camera.dispose();

    expect(scene.cameras.list()).toEqual([]);
    expect(scene.cameras.active).toBeNull();
  });
});

describe('LightHandle', () => {
  it('creates a directional light with shadows', () => {
    const scene = makeScene();
    const light = scene.lights.add({
      type: 'directional',
      color: '#ff0000',
      intensity: 2,
      position: [1, 2, 3],
      target: [0, 0, 0],
      castShadow: true,
      shadowMapSize: 2048,
      shadowCameraSize: 5,
    });
    const native = asLight(light).light as DirectionalLight;

    expect(light.type).toBe('directional');
    expect(native.color.getHexString()).toBe('ff0000');
    expect(native.intensity).toBe(2);
    expect(native.position.toArray()).toEqual([1, 2, 3]);
    expect(native.castShadow).toBe(true);
    expect(native.shadow.mapSize.toArray()).toEqual([2048, 2048]);
    expect(native.shadow.camera.left).toBe(-5);
    expect(native.shadow.camera.right).toBe(5);
    expect(asLight(light).target?.parent).toBe(scene.nativeScene);
  });

  it('creates hemisphere, ambient, point, and spot lights', () => {
    const scene = makeScene();
    const hemisphere = scene.lights.add({
      type: 'hemisphere',
      skyColor: '#ffffff',
      groundColor: '#000000',
    });
    const ambient = scene.lights.add({ type: 'ambient', color: '#123456' });
    const point = scene.lights.add({ type: 'point', distance: 10, decay: 1 });
    const spot = scene.lights.add({ type: 'spot', angle: 30, penumbra: 0.5 });

    expect((asLight(hemisphere).light as HemisphereLight).groundColor.getHexString()).toBe('000000');
    expect((asLight(ambient).light as AmbientLight).color.getHexString()).toBe('123456');
    expect((asLight(point).light as PointLight).distance).toBe(10);
    expect((asLight(point).light as PointLight).decay).toBe(1);
    expect((asLight(spot).light as SpotLight).angle).toBeCloseTo((30 * Math.PI) / 180);
    expect((asLight(spot).light as SpotLight).penumbra).toBe(0.5);
    expect(asLight(spot).target?.parent).toBe(scene.nativeScene);
  });

  it('updates intensity and color', () => {
    const scene = makeScene();
    const light = scene.lights.add({ type: 'point' });

    light.setIntensity(3).setColor('#00ff00');

    expect(asLight(light).light.intensity).toBe(3);
    expect(asLight(light).light.color.getHexString()).toBe('00ff00');
    expect(() => light.setIntensity(-1)).toThrow(NexusError);
    expect(() => light.setColor('green')).toThrow(NexusError);
  });

  it('updates local light position, target, distance, decay, angle, and penumbra', () => {
    const scene = makeScene();
    const point = scene.lights.add({
      type: 'point',
      position: [0, 1, 0],
      distance: 0,
      decay: 2,
    });
    point.setPosition(1, 2, 3).setDistance(8).setDecay(1.5);
    const pointNative = asLight(point).light as PointLight;
    expect(pointNative.position.toArray()).toEqual([1, 2, 3]);
    expect(pointNative.distance).toBe(8);
    expect(pointNative.decay).toBe(1.5);

    const spot = scene.lights.add({ type: 'spot', angle: 20, penumbra: 0.1 });
    spot
      .setPosition(-1, 4, 2)
      .setTarget(0, 1, 0)
      .setDistance(12)
      .setDecay(0)
      .setAngle(35)
      .setPenumbra(0.75);
    const spotNative = asLight(spot).light as SpotLight;
    expect(spotNative.position.toArray()).toEqual([-1, 4, 2]);
    expect(asLight(spot).target?.position.toArray()).toEqual([0, 1, 0]);
    expect(spotNative.distance).toBe(12);
    expect(spotNative.decay).toBe(0);
    expect(spotNative.angle).toBeCloseTo((35 * Math.PI) / 180);
    expect(spotNative.penumbra).toBe(0.75);

    const directional = scene.lights.add({ type: 'directional' });
    directional.setPosition(2, 3, 4).setTarget(1, 0, -1);
    expect((asLight(directional).light as DirectionalLight).position.toArray()).toEqual([2, 3, 4]);
    expect(asLight(directional).target?.position.toArray()).toEqual([1, 0, -1]);

    const ambient = scene.lights.add({ type: 'ambient' });
    const hemisphere = scene.lights.add({ type: 'hemisphere' });
    for (const light of [ambient, hemisphere]) {
      expect(() => light.setPosition(0, 0, 0)).toThrowError(
        expect.objectContaining({ code: 'INVALID_OPTION', path: 'light.position' }),
      );
      expect(() => light.setTarget(0, 0, 0)).toThrowError(
        expect.objectContaining({ code: 'INVALID_OPTION', path: 'light.target' }),
      );
      expect(() => light.setDistance(1)).toThrowError(
        expect.objectContaining({ code: 'INVALID_OPTION', path: 'light.distance' }),
      );
      expect(() => light.setDecay(1)).toThrowError(
        expect.objectContaining({ code: 'INVALID_OPTION', path: 'light.decay' }),
      );
      expect(() => light.setAngle(20)).toThrowError(
        expect.objectContaining({ code: 'INVALID_OPTION', path: 'light.angle' }),
      );
      expect(() => light.setPenumbra(0.5)).toThrowError(
        expect.objectContaining({ code: 'INVALID_OPTION', path: 'light.penumbra' }),
      );
    }
    expect(() => point.setTarget(0, 0, 0)).toThrowError(
      expect.objectContaining({ code: 'INVALID_OPTION', path: 'light.target' }),
    );
    expect(() => point.setAngle(20)).toThrowError(
      expect.objectContaining({ code: 'INVALID_OPTION', path: 'light.angle' }),
    );
    expect(() => point.setPenumbra(0.5)).toThrowError(
      expect.objectContaining({ code: 'INVALID_OPTION', path: 'light.penumbra' }),
    );
    expect(() => directional.setDistance(1)).toThrowError(
      expect.objectContaining({ code: 'INVALID_OPTION', path: 'light.distance' }),
    );
    expect(() => directional.setDecay(1)).toThrowError(
      expect.objectContaining({ code: 'INVALID_OPTION', path: 'light.decay' }),
    );

    expect(() => point.setPosition(Number.NaN, 0, 0)).toThrowError(
      expect.objectContaining({ code: 'INVALID_OPTION', path: 'light.position.x' }),
    );
    expect(() => spot.setTarget(0, Number.POSITIVE_INFINITY, 0)).toThrowError(
      expect.objectContaining({ code: 'INVALID_OPTION', path: 'light.target.y' }),
    );
    expect(() => point.setDistance(-1)).toThrowError(
      expect.objectContaining({ code: 'INVALID_OPTION', path: 'light.distance' }),
    );
    expect(() => point.setDecay(-1)).toThrowError(
      expect.objectContaining({ code: 'INVALID_OPTION', path: 'light.decay' }),
    );
    expect(() => spot.setAngle(0)).toThrowError(
      expect.objectContaining({ code: 'INVALID_OPTION', path: 'light.angle' }),
    );
    expect(() => spot.setAngle(90)).toThrowError(
      expect.objectContaining({ code: 'INVALID_OPTION', path: 'light.angle' }),
    );
    expect(() => spot.setPenumbra(1.5)).toThrowError(
      expect.objectContaining({ code: 'INVALID_OPTION', path: 'light.penumbra' }),
    );
    expect(pointNative.position.toArray()).toEqual([1, 2, 3]);
    expect(spotNative.angle).toBeCloseTo((35 * Math.PI) / 180);
  });

  it('rejects updates after the light is disposed', () => {
    const scene = makeScene();
    const light = scene.lights.add({ type: 'spot', castShadow: true });
    light.dispose();

    for (const update of [
      () => light.setIntensity(2),
      () => light.setColor('#ff0000'),
      () => light.setPosition(1, 2, 3),
      () => light.setTarget(0, 0, 0),
      () => light.setDistance(5),
      () => light.setDecay(1),
      () => light.setAngle(30),
      () => light.setPenumbra(0.5),
    ]) {
      expect(update).toThrowError(expect.objectContaining({ code: 'DISPOSED' }));
    }
  });

  it('disposes once', () => {
    const scene = makeScene();
    const light = scene.lights.add({ type: 'spot', castShadow: true });

    light.dispose();
    light.dispose();

    expect(scene.lights.list()).toEqual([]);
    expect(asLight(light).light.parent).toBeNull();
    expect(asLight(light).target?.parent).toBeNull();
  });
});

describe('SceneManager', () => {
  it('creates scenes and keeps the first active', () => {
    const manager = new SceneManager(() => 16 / 9, () => false);
    const first = manager.create({ name: 'First' });
    const second = manager.create({ name: 'Second' });

    expect(manager.active).toBe(first);
    expect(manager.list()).toEqual([first, second]);
    expect(manager.getActiveNativeScene()).toBe((first as Scene).nativeScene);
  });

  it('sets the active scene and rejects unknown scenes', () => {
    const manager = new SceneManager(() => 1, () => false);
    const first = manager.create();
    const second = manager.create();
    const other = new SceneManager(() => 1, () => false).create();

    manager.setActive(second);
    expect(manager.active).toBe(second);
    expect(() => manager.setActive(other)).toThrowError(
      expect.objectContaining({ code: 'UNKNOWN_SCENE' }),
    );
    expect(manager.active).toBe(second);
    expect(first).not.toBe(second);
  });

  it('removes scenes and selects the next active scene', () => {
    const manager = new SceneManager(() => 1, () => false);
    const first = manager.create();
    const second = manager.create();
    manager.setActive(second);

    manager.remove(second);

    expect(manager.list()).toEqual([first]);
    expect(manager.active).toBe(first);
    expect(second.disposed).toBe(true);

    manager.remove(second);
    expect(manager.list()).toEqual([first]);
  });

  it('updates camera aspect for every scene', () => {
    const manager = new SceneManager(() => 1, () => false);
    const first = manager.create();
    const second = manager.create();
    const firstCamera = first.cameras.add();
    const secondCamera = second.cameras.add();

    manager.updateViewport(800, 400);

    expect(firstCamera.aspect).toBe(2);
    expect(secondCamera.aspect).toBe(2);
  });

  it('disposes every scene and reports errors', () => {
    const manager = new SceneManager(() => 1, () => false);
    const first = manager.create();
    const second = manager.create();
    const object = second.objects.add({ geometry: { type: 'box' } });
    object.dispose = () => {
      throw new Error('fail');
    };

    const errors = manager.disposeAll();

    expect(errors).toHaveLength(1);
    expect(errors[0]?.code).toBe('RESOURCE_DISPOSE_FAILED');
    expect(first.disposed).toBe(true);
    expect(second.disposed).toBe(true);
    expect(manager.list()).toEqual([]);
    expect(manager.active).toBeNull();
    expect(manager.getActiveNativeScene()).toBeNull();
    expect(manager.getActiveNativeCamera()).toBeNull();
  });

  it('rejects creation after the engine is disposed', () => {
    const manager = new SceneManager(() => 1, () => true);
    expect(() => manager.create()).toThrowError(expect.objectContaining({ code: 'DISPOSED' }));
  });

  it('rejects activation after the engine is disposed', () => {
    let disposed = false;
    const manager = new SceneManager(() => 1, () => disposed);
    const scene = manager.create();
    disposed = true;

    expect(() => manager.setActive(scene)).toThrowError(
      expect.objectContaining({ code: 'DISPOSED' }),
    );
    expect(() => manager.remove(scene)).not.toThrow();
  });
});
