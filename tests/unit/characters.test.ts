import {
  Box3,
  Quaternion,
  Vector3,
  type Bone,
  type SkinnedMesh,
} from 'three';
import type { WebGPURenderer } from 'three/webgpu';
import { describe, expect, it, vi } from 'vitest';
import { NexusError } from '../../src/core/errors.js';
import { CharacterManager } from '../../src/characters/CharacterManager.js';
import { MaterialLibrary } from '../../src/materials/MaterialLibrary.js';
import { Scene } from '../../src/scene/Scene.js';
import { SceneManager } from '../../src/scene/SceneManager.js';
import type { NexusCharacter } from '../../src/characters/types.js';
import type { NexusScene } from '../../src/scene/types.js';

function makeEnv(): {
  scene: NexusScene;
  internalScene: Scene;
  manager: CharacterManager;
  scenes: SceneManager;
  materials: MaterialLibrary;
  setEngineDisposed: (value: boolean) => void;
} {
  let engineDisposed = false;
  const renderer = { compileAsync: vi.fn(async () => undefined) } as unknown as WebGPURenderer;
  const materials = new MaterialLibrary(
    renderer,
    'webgpu',
    () => ({ scene: null, camera: null }),
    () => engineDisposed,
  );
  const scenes = new SceneManager(() => 16 / 9, () => engineDisposed, materials);
  const scene = scenes.create({ name: 'Character test scene' });
  const manager = new CharacterManager({
    isEngineDisposed: () => engineDisposed,
    resolveScene: (value) => scenes.resolveScene(value),
    materials,
  });
  return {
    scene,
    internalScene: scene as Scene,
    manager,
    scenes,
    materials,
    setEngineDisposed: (value) => {
      engineDisposed = value;
    },
  };
}

function expectNexusError(fn: () => unknown, code: string, path?: string): NexusError {
  try {
    fn();
  } catch (error) {
    expect(error).toBeInstanceOf(NexusError);
    const nexusError = error as NexusError;
    expect(nexusError.code).toBe(code);
    if (path !== undefined) expect(nexusError.path).toBe(path);
    expect(nexusError.hint).toBeTruthy();
    return nexusError;
  }
  throw new Error(`Expected a ${code} error.`);
}

function skinnedMeshes(character: NexusCharacter): SkinnedMesh[] {
  const meshes: SkinnedMesh[] = [];
  character.object.traverse((object) => {
    const candidate = object as SkinnedMesh;
    if (candidate.isSkinnedMesh === true) meshes.push(candidate);
  });
  return meshes;
}

function nativeBones(character: NexusCharacter): Map<string, Bone> {
  const bones = new Map<string, Bone>();
  for (const mesh of skinnedMeshes(character)) {
    for (const bone of mesh.skeleton.bones) bones.set(bone.name, bone);
  }
  return bones;
}

function quatAngle(a: Quaternion, b: Quaternion): number {
  const dot = Math.min(1, Math.max(-1, Math.abs(a.dot(b))));
  return 2 * Math.acos(dot);
}

function headAimError(character: NexusCharacter, targetLocal: Vector3): number {
  character.object.updateMatrixWorld(true);
  const bone = nativeBones(character).get('head');
  if (bone === undefined) throw new Error('Missing head bone.');
  const position = bone.getWorldPosition(new Vector3());
  const targetWorld = character.object.localToWorld(targetLocal.clone());
  const desired = targetWorld.sub(position).normalize();
  const forward = new Vector3(0, 0, 1)
    .applyQuaternion(bone.getWorldQuaternion(new Quaternion()))
    .normalize();
  return Math.acos(Math.min(1, Math.max(-1, forward.dot(desired))));
}

describe('character and creature creation', () => {
  it('builds a real skinned humanoid with weighted geometry and accurate stats', () => {
    const env = makeEnv();
    const character = env.manager.createCharacter({
      scene: env.scene,
      name: 'Scout',
      height: 1.8,
      build: 'athletic',
      skinColor: '#b98463',
      accentColor: '#31556b',
      placement: { position: [1, 0, 2], rotation: [0, 20, 0] },
    });

    expect(character.name).toBe('Scout');
    expect(character.kind).toBe('character');
    expect(character.preset).toBe('scout');
    expect(character.disposed).toBe(false);
    expect(character.object.parent).toBe(env.internalScene.nativeScene);
    expect(env.scene.resourceCount).toBe(1);
    expect(env.manager.list()).toEqual([character]);
    expect(env.manager.snapshot()).toMatchObject({
      characters: 1,
      activeAnimations: 1,
      totalBones: character.stats.bones,
      totalTriangles: character.stats.triangles,
    });

    const meshes = skinnedMeshes(character);
    expect(meshes.length).toBeGreaterThanOrEqual(5);
    expect(character.stats.height).toBe(1.8);
    expect(character.stats.bones).toBeGreaterThanOrEqual(20);
    expect(character.stats.skinnedMeshes).toBe(meshes.length);
    expect(character.stats.vertices).toBeGreaterThan(3000);
    expect(character.stats.triangles).toBeGreaterThan(2000);
    expect(character.stats.materials).toBeGreaterThanOrEqual(5);
    expect(character.stats.clips).toBe(8);
    expect(character.stats.textured).toBe(false);
    expect(character.rig.jointNames).toContain('head');
    expect(character.rig.jointNames).toContain('hand.L');
    expect(character.rig.jointNames).toContain('foot.R');

    for (const mesh of meshes) {
      expect(mesh.isSkinnedMesh).toBe(true);
      expect(mesh.skeleton.bones).toHaveLength(character.stats.bones);
      expect(mesh.castShadow).toBe(true);
      expect(mesh.receiveShadow).toBe(true);
      const position = mesh.geometry.getAttribute('position');
      const normal = mesh.geometry.getAttribute('normal');
      const uv = mesh.geometry.getAttribute('uv');
      const skinIndex = mesh.geometry.getAttribute('skinIndex');
      const skinWeight = mesh.geometry.getAttribute('skinWeight');
      expect(position).toBeDefined();
      expect(normal).toBeDefined();
      expect(uv).toBeDefined();
      expect(skinIndex).toBeDefined();
      expect(skinWeight).toBeDefined();
      expect(skinIndex.itemSize).toBe(4);
      expect(skinWeight.itemSize).toBe(4);
      expect(skinIndex.count).toBe(position.count);
      expect(skinWeight.count).toBe(position.count);
      for (let index = 0; index < position.count; index += 1) {
        expect(Number.isFinite(position.getX(index))).toBe(true);
        expect(Number.isFinite(position.getY(index))).toBe(true);
        expect(Number.isFinite(position.getZ(index))).toBe(true);
        let total = 0;
        for (let slot = 0; slot < 4; slot += 1) {
          const boneIndex = skinIndex.getComponent(index, slot);
          const weight = skinWeight.getComponent(index, slot);
          expect(boneIndex).toBeGreaterThanOrEqual(0);
          expect(boneIndex).toBeLessThan(mesh.skeleton.bones.length);
          expect(weight).toBeGreaterThanOrEqual(0);
          total += weight;
        }
        expect(total).toBeCloseTo(1, 4);
      }
    }

    const bounds = new Box3().setFromObject(character.object);
    const size = bounds.getSize(new Vector3());
    expect(size.y).toBeGreaterThan(1.55);
    expect(size.y).toBeLessThan(2.05);
    expect(character.object.position.toArray()).toEqual([1, 0, 2]);
    expect(character.object.rotation.y).toBeCloseTo((20 * Math.PI) / 180, 5);
    const snapshot = character.snapshot();
    expect(snapshot.stats).toEqual(character.stats);
    expect(snapshot.animator.clip).toBe('idle');
    expect(snapshot.rig.jointCount).toBe(character.stats.bones);
  });

  it('builds both original creature presets with distinct skinned anatomy', () => {
    const env = makeEnv();
    const stalker = env.manager.createCreature({
      scene: env.scene,
      name: 'Stalker',
      preset: 'hollow-stalker',
    });
    const crawler = env.manager.createCreature({
      scene: env.scene,
      name: 'Crawler',
      preset: 'mire-crawler',
      placement: { position: [4, 0, 0] },
    });

    expect(stalker.kind).toBe('creature');
    expect(stalker.preset).toBe('hollow-stalker');
    expect(crawler.preset).toBe('mire-crawler');
    expect(stalker.stats.clips).toBe(10);
    expect(crawler.stats.clips).toBe(10);
    expect(stalker.stats.bones).toBeGreaterThanOrEqual(26);
    expect(crawler.stats.bones).toBeGreaterThanOrEqual(32);
    expect(stalker.stats.triangles).toBeGreaterThan(5000);
    expect(crawler.stats.triangles).toBeGreaterThan(5000);
    expect(stalker.rig.jointNames).toContain('tail6');
    expect(stalker.rig.jointNames).toContain('forelimb.L');
    expect(crawler.rig.jointNames).toContain('legFront.L');
    expect(crawler.rig.jointNames).toContain('feeler3.R');
    expect(env.scene.resourceCount).toBe(2);

    for (const creature of [stalker, crawler]) {
      const meshes = skinnedMeshes(creature);
      expect(meshes.length).toBeGreaterThanOrEqual(5);
      for (const mesh of meshes) {
        expect(mesh.geometry.getAttribute('skinIndex')).toBeDefined();
        expect(mesh.geometry.getAttribute('skinWeight')).toBeDefined();
        expect(mesh.geometry.getAttribute('normal')).toBeDefined();
        expect(mesh.skeleton.bones).toHaveLength(creature.stats.bones);
      }
    }

    const stalkerSize = new Box3().setFromObject(stalker.object).getSize(new Vector3());
    const crawlerSize = new Box3().setFromObject(crawler.object).getSize(new Vector3());
    expect(stalkerSize.y).toBeGreaterThan(2.1);
    expect(crawlerSize.y).toBeLessThan(1.35);
    expect(crawlerSize.x).toBeGreaterThan(1.5);
    expect(crawlerSize.x).toBeGreaterThan(stalkerSize.x);

    // The stalker forelimbs are intentionally asymmetric.
    expect(stalker.rig.getJointPosition('hand.L')[0]).toBeGreaterThan(0.25);
    expect(stalker.rig.getJointPosition('hand.R')[0]).toBeLessThan(-0.15);
    expect(stalker.rig.getJointPosition('hand.L')[1]).toBeLessThan(
      stalker.rig.getJointPosition('hand.R')[1],
    );
    expect(crawler.rig.getJointPosition('legMid.L')[0]).toBeGreaterThan(0.55);
    expect(crawler.rig.getJointPosition('legMid.R')[0]).toBeLessThan(-0.45);

    const meshes = skinnedMeshes(stalker);
    const weights: number[] = [];
    for (const mesh of meshes) {
      const skinWeight = mesh.geometry.getAttribute('skinWeight');
      for (let index = 0; index < Math.min(50, skinWeight.count); index += 1) {
        let total = 0;
        for (let slot = 0; slot < 4; slot += 1) total += skinWeight.getComponent(index, slot);
        weights.push(total);
      }
    }
    expect(weights.length).toBeGreaterThan(100);
    for (const total of weights) expect(total).toBeCloseTo(1, 4);
  });
});

describe('skeletal animation and control', () => {
  it('animates, crossfades smoothly, and accumulates root motion', () => {
    const env = makeEnv();
    const character = env.manager.createCharacter({ scene: env.scene });
    const bones = nativeBones(character);
    const spine = bones.get('spine');
    expect(spine).toBeDefined();

    character.play('idle', { fadeSeconds: 0 });
    character.update(0.4);
    const idleSpine = spine?.quaternion.clone();
    character.play('walk', { fadeSeconds: 0.4 });
    expect(character.animator.snapshot()).toMatchObject({
      clip: 'walk',
      transitionProgress: 0,
      time: 0,
    });
    character.update(0.2);
    const mid = character.animator.snapshot();
    expect(mid.transitionProgress).toBeCloseTo(0.5, 2);
    expect(mid.time).toBeCloseTo(0.2, 4);
    const midSpine = spine?.quaternion.clone();
    character.update(0.3);
    const end = character.animator.snapshot();
    expect(end.transitionProgress).toBe(1);
    expect(end.time).toBeCloseTo(0.5, 3);
    expect(idleSpine).toBeDefined();
    expect(midSpine).toBeDefined();
    if (idleSpine !== undefined && midSpine !== undefined && spine !== undefined) {
      expect(quatAngle(idleSpine, midSpine)).toBeGreaterThan(0.02);
      expect(quatAngle(midSpine, spine.quaternion)).toBeGreaterThan(0.01);
    }

    const rootMotion = character.consumeRootMotion();
    expect(rootMotion[2]).toBeGreaterThan(0.5);
    expect(rootMotion[2]).toBeLessThan(1.0);
    expect(character.consumeRootMotion()).toEqual([0, 0, 0]);

    character.play('walk', { fadeSeconds: 0 });
    character.consumeRootMotion();
    character.animator.pause();
    character.update(0.5);
    expect(character.consumeRootMotion()).toEqual([0, 0, 0]);
    character.animator.resume();
    character.update(0.2);
    const moved = character.consumeRootMotion();
    expect(moved[2]).toBeGreaterThan(0.2);
  });

  it('runs a state machine with trigger transitions and one-shot clips', () => {
    const env = makeEnv();
    const character = env.manager.createCharacter({ scene: env.scene });
    character.setStateMachine({
      initial: 'idle',
      states: {
        idle: { clip: 'idle' },
        walk: { clip: 'walk', loop: 'repeat' },
        attack: { clip: 'attack', loop: 'once' },
      },
      transitions: [
        { from: 'idle', to: 'walk', trigger: 'move', durationSeconds: 0.2 },
        { from: 'walk', to: 'attack', trigger: 'strike', durationSeconds: 0.05 },
        { from: '*', to: 'idle', trigger: 'reset', durationSeconds: 0.1 },
      ],
    });
    expect(character.animator.snapshot().machineState).toBe('idle');
    expect(character.animator.trigger('missing')).toBeNull();
    expect(character.animator.trigger('move')).toBe('walk');
    expect(character.animator.snapshot().machineState).toBe('walk');
    expect(character.animator.snapshot().clip).toBe('walk');
    character.update(0.1);
    expect(character.animator.snapshot().transitionProgress).toBeCloseTo(0.5, 2);
    expect(character.animator.trigger('strike')).toBe('attack');
    expect(character.animator.snapshot().machineState).toBe('attack');
    character.update(0.3);
    expect(character.animator.snapshot().clip).toBe('attack');
    character.update(1.0);
    expect(character.animator.snapshot().time).toBeCloseTo(0.85, 3);
    expect(character.animator.trigger('reset')).toBe('idle');
    expect(character.animator.snapshot().machineState).toBe('idle');

    expectNexusError(
      () =>
        character.setStateMachine({
          initial: 'reach',
          states: { idle: { clip: 'idle' } },
          transitions: [],
        }),
      'INVALID_OPTION',
      'character.stateMachine.initial',
    );
    expectNexusError(() => character.setState('run'), 'INVALID_OPTION', 'character.state');
    expectNexusError(() => character.play('roar' as never), 'INVALID_OPTION', 'character.play');
  });

  it('applies additive overlays and creature secondary motion', () => {
    const env = makeEnv();
    const plain = env.manager.createCharacter({ scene: env.scene, name: 'Plain' });
    const overlaid = env.manager.createCharacter({ scene: env.scene, name: 'Overlay' });
    plain.play('idle', { fadeSeconds: 0 });
    overlaid.play('idle', { fadeSeconds: 0 });
    overlaid.animator.setAdditive('walk', 1);
    expect(overlaid.animator.snapshot()).toMatchObject({
      additive: 'walk',
      additiveWeight: 1,
      clip: 'idle',
    });
    plain.update(0.25);
    overlaid.update(0.25);
    const plainSpine = nativeBones(plain).get('spine');
    const overlaySpine = nativeBones(overlaid).get('spine');
    expect(plainSpine).toBeDefined();
    expect(overlaySpine).toBeDefined();
    if (plainSpine !== undefined && overlaySpine !== undefined) {
      expect(quatAngle(plainSpine.quaternion, overlaySpine.quaternion)).toBeGreaterThan(0.08);
    }
    overlaid.animator.setAdditive(null);
    expect(overlaid.animator.snapshot().additive).toBeNull();
    overlaid.update(0);
    if (plainSpine !== undefined && overlaySpine !== undefined) {
      expect(quatAngle(plainSpine.quaternion, overlaySpine.quaternion)).toBeLessThan(0.001);
    }
    overlaid.animator.setAdditive('hit', 1);
    overlaid.update(0.6);
    expect(overlaid.animator.snapshot().additive).toBeNull();

    // play() with additive applies speed, loop, and weight to the overlay.
    overlaid.update(0);
    overlaid.play('hit', { additive: true, speed: 2, loop: 'repeat', weight: 0.5 });
    expect(overlaid.animator.snapshot()).toMatchObject({
      additive: 'hit',
      additiveWeight: 0.5,
      clip: 'idle',
    });
    overlaid.update(0.3);
    expect(overlaid.animator.snapshot().additive).toBe('hit');
    overlaid.play('hit', { additive: true, speed: 2, loop: 'once', weight: 0.5 });
    overlaid.update(0.3);
    expect(overlaid.animator.snapshot().additive).toBeNull();

    const stalker = env.manager.createCreature({
      scene: env.scene,
      preset: 'hollow-stalker',
    });
    const tailStart = stalker.rig.getJointPosition('tail6');
    stalker.update(0.35);
    const tailMid = stalker.rig.getJointPosition('tail6');
    stalker.update(0.35);
    const tailLater = stalker.rig.getJointPosition('tail6');
    const movement = Math.hypot(
      tailMid[0] - tailStart[0],
      tailMid[1] - tailStart[1],
      tailMid[2] - tailStart[2],
    );
    const furtherMovement = Math.hypot(
      tailLater[0] - tailMid[0],
      tailLater[1] - tailMid[1],
      tailLater[2] - tailMid[2],
    );
    expect(movement).toBeGreaterThan(0.02);
    expect(furtherMovement).toBeGreaterThan(0.01);

    const crawler = env.manager.createCreature({ scene: env.scene, preset: 'mire-crawler' });
    const feelerStart = crawler.rig.getJointPosition('feeler3.L');
    crawler.update(0.4);
    const feelerNext = crawler.rig.getJointPosition('feeler3.L');
    expect(
      Math.hypot(
        feelerNext[0] - feelerStart[0],
        feelerNext[1] - feelerStart[1],
        feelerNext[2] - feelerStart[2],
      ),
    ).toBeGreaterThan(0.02);
    expect(stalker.animator.snapshot().speed).toBeGreaterThan(0);
  });

  it('solves two-bone IK, look-at, and ground adaptation', () => {
    const env = makeEnv();
    const character = env.manager.createCharacter({ scene: env.scene });
    character.play('idle', { fadeSeconds: 0 });
    character.update(0.2);
    const restHand = character.rig.getJointPosition('hand.L');
    const target: [number, number, number] = [0.38, 1.32, 0.32];
    character.setIk([{ joint: 'hand.L', target, pole: [1, 0, 0] }]);
    expect(character.animator.snapshot().ikTargets).toBe(1);
    const solved = character.rig.getJointPosition('hand.L');
    expect(
      Math.hypot(solved[0] - target[0], solved[1] - target[1], solved[2] - target[2]),
    ).toBeLessThan(0.04);

    character.setIk([{ joint: 'hand.L', target, pole: [1, 0, 0], weight: 0 }]);
    const unweighted = character.rig.getJointPosition('hand.L');
    expect(Math.hypot(unweighted[0] - restHand[0], unweighted[1] - restHand[1], unweighted[2] - restHand[2])).toBeLessThan(0.002);
    character.setIk([
      { joint: 'hand.L', target, pole: [1, 0, 0], weight: 0.5 },
    ]);
    const halfway = character.rig.getJointPosition('hand.L');
    expect(halfway[2]).toBeGreaterThan(restHand[2]);
    expect(halfway[2]).toBeLessThan(solved[2]);
    character.setIk([]);
    expect(character.animator.snapshot().ikTargets).toBe(0);

    const lookTarget: [number, number, number] = [2.5, 1.62, 1.2];
    const beforeLook = headAimError(character, new Vector3(...lookTarget));
    character.setLookAt(lookTarget, { weight: 1, maxAngle: 85 });
    expect(character.animator.snapshot().hasLookAt).toBe(true);
    const afterLook = headAimError(character, new Vector3(...lookTarget));
    expect(afterLook).toBeLessThan(beforeLook - 0.5);
    expect(afterLook).toBeLessThan(0.45);
    character.update(0.1);
    expect(headAimError(character, new Vector3(...lookTarget))).toBeLessThan(0.5);
    character.setLookAt(null);
    expect(character.animator.snapshot().hasLookAt).toBe(false);

    // CharacterLookAtOptions.target applies when the first argument is null; a non-null first argument wins.
    character.setLookAt(null, { target: lookTarget, weight: 1, maxAngle: 85 });
    expect(character.animator.snapshot().hasLookAt).toBe(true);
    expect(headAimError(character, new Vector3(...lookTarget))).toBeLessThan(0.45);
    const altTarget: [number, number, number] = [-2.5, 1.62, 1.2];
    character.setLookAt(altTarget, { target: lookTarget, weight: 1, maxAngle: 85 });
    expect(headAimError(character, new Vector3(...altTarget))).toBeLessThan(0.45);
    expect(headAimError(character, new Vector3(...lookTarget))).toBeGreaterThan(0.8);
    character.setLookAt(null);
    expect(character.animator.snapshot().hasLookAt).toBe(false);

    const restFoot = character.rig.getJointPosition('foot.L')[1];
    character.setGroundHeight(0.25);
    const raisedLeft = character.rig.getJointPosition('foot.L')[1];
    const raisedRight = character.rig.getJointPosition('foot.R')[1];
    expect(raisedLeft).toBeCloseTo(restFoot + 0.25, 2);
    expect(Math.min(raisedLeft, raisedRight)).toBeGreaterThan(0.25);
    character.update(0.05);
    character.setGroundHeight(null);
    const lowered = character.rig.getJointPosition('foot.L')[1];
    expect(lowered).toBeCloseTo(restFoot, 2);

    const crawler = env.manager.createCreature({ scene: env.scene, preset: 'mire-crawler' });
    const crawlerJoints = ['legFront.L', 'legFront.R', 'legMid.L', 'legMid.R', 'legRear.L', 'legRear.R'];
    const crawlerBefore = crawlerJoints.map((joint) => crawler.rig.getJointPosition(joint)[1]);
    crawler.setGroundHeight(0.15);
    const crawlerAfter = crawlerJoints.map((joint) => crawler.rig.getJointPosition(joint)[1]);
    const lowestBefore = Math.min(...crawlerBefore);
    const lowestAfter = Math.min(...crawlerAfter);
    expect(lowestAfter - 0.04).toBeCloseTo(0.15, 2);
    expect(lowestAfter).toBeGreaterThan(lowestBefore);
    for (const jointY of crawlerAfter) {
      expect(jointY - 0.04).toBeGreaterThanOrEqual(0.15 - 0.01);
    }

    expectNexusError(
      () => character.setIk([{ joint: 'nope', target }]),
      'INVALID_OPTION',
      'character.ik[0].joint',
    );
    expectNexusError(
      () => character.setIk([{ joint: 'spine', target }]),
      'INVALID_OPTION',
      'character.ik[0].joint',
    );
    expectNexusError(
      () => character.setIk([{ joint: 'hand.L', target: [0, Number.NaN, 0] }]),
      'INVALID_OPTION',
      'character.ik[0].target',
    );
    expectNexusError(() => character.setLookAt([0, 0, 0], { joint: 'tail' }), 'INVALID_OPTION', 'character.lookAt.joint');
    expectNexusError(() => character.setGroundHeight(Number.POSITIVE_INFINITY), 'INVALID_OPTION', 'character.groundHeight');
  });
});

describe('character disposal and validation', () => {
  it('rejects invalid options with precise paths', () => {
    const env = makeEnv();
    expectNexusError(() => env.manager.createCharacter(undefined as never), 'INVALID_OPTION', 'character');
    expectNexusError(
      () => env.manager.createCharacter({} as never),
      'INVALID_OPTION',
      'character.scene',
    );
    expectNexusError(
      () => env.manager.createCharacter({ scene: env.scene, height: 5 }),
      'INVALID_OPTION',
      'character.height',
    );
    expectNexusError(
      () => env.manager.createCharacter({ scene: env.scene, preset: 'king' as never }),
      'INVALID_OPTION',
      'character.preset',
    );
    expectNexusError(
      () => env.manager.createCharacter({ scene: env.scene, build: 'giant' as never }),
      'INVALID_OPTION',
      'character.build',
    );
    expectNexusError(
      () => env.manager.createCharacter({ scene: env.scene, seed: 1.5 }),
      'INVALID_OPTION',
      'character.seed',
    );
    expectNexusError(
      () => env.manager.createCharacter({ scene: env.scene, skinColor: 'red' as never }),
      'INVALID_OPTION',
      'character.skinColor',
    );
    expectNexusError(
      () =>
        env.manager.createCharacter({
          scene: env.scene,
          placement: { position: [0, Number.NaN, 0] },
        }),
      'INVALID_OPTION',
      'character.placement.position',
    );
    expectNexusError(
      () => env.manager.createCreature({ scene: env.scene, preset: 'dragon' as never }),
      'INVALID_OPTION',
      'creature.preset',
    );
    expectNexusError(
      () => env.manager.createCreature({} as never),
      'INVALID_OPTION',
      'creature.scene',
    );

    const foreign = makeEnv();
    expectNexusError(
      () => env.manager.createCharacter({ scene: foreign.scene }),
      'UNKNOWN_SCENE',
    );

    const character = env.manager.createCharacter({ scene: env.scene });
    expectNexusError(() => character.play('roar' as never), 'INVALID_OPTION', 'character.play');
    expectNexusError(() => character.play('walk', { speed: -1 }), 'INVALID_OPTION', 'character.play.speed');
    expectNexusError(() => character.setLookAt([0, 0, 0], { maxAngle: 200 }), 'INVALID_OPTION', 'character.lookAt.maxAngle');
    expectNexusError(
      () =>
        character.setStateMachine({
          initial: 'idle',
          states: { idle: { clip: 'idle' } },
          transitions: [{ from: 'idle', to: 'attack', trigger: 'x' }],
        }),
      'INVALID_OPTION',
      'character.stateMachine.transitions[0].to',
    );
    expectNexusError(
      () => character.setStateMachine({
        initial: 'idle',
        states: { idle: { clip: 'roar' as never } },
        transitions: [],
      }),
      'INVALID_OPTION',
      'character.stateMachine.states.idle.clip',
    );
    expect(() => character.rig.getJointPosition('missing')).toThrowError(
      expect.objectContaining({ code: 'INVALID_OPTION', path: 'rig.joint' }),
    );
  });

  it('disposes cleanly through the handle, scene, manager, and engine state', () => {
    const env = makeEnv();
    const first = env.manager.createCharacter({ scene: env.scene });
    expect(env.scene.resourceCount).toBe(1);
    first.dispose();
    expect(first.disposed).toBe(true);
    expect(env.scene.resourceCount).toBe(0);
    expect(first.object.parent).toBeNull();
    expect(env.manager.list()).toEqual([]);
    expect(() => first.dispose()).not.toThrow();
    expectNexusError(() => first.update(0.1), 'DISPOSED');
    expectNexusError(() => first.play('walk'), 'DISPOSED');
    expectNexusError(() => first.setPosition(1, 2, 3), 'DISPOSED');

    const second = env.manager.createCreature({ scene: env.scene });
    expect(env.scene.resourceCount).toBe(1);
    env.scene.dispose();
    expect(second.disposed).toBe(true);
    expect(env.scene.resourceCount).toBe(0);
    expect(env.manager.list()).toEqual([]);
    expectNexusError(() => second.update(0.1), 'SCENE_DISPOSED');
    expect(second.snapshot().disposed).toBe(true);

    const thirdScene = env.scenes.create({ name: 'Dispose test' });
    const third = env.manager.createCharacter({ scene: thirdScene });
    const errors = env.manager.disposeAll();
    expect(errors).toEqual([]);
    expect(third.disposed).toBe(true);
    expect(env.manager.snapshot().characters).toBe(0);
    expectNexusError(() => env.manager.createCharacter({ scene: thirdScene }), 'DISPOSED');
    expectNexusError(() => third.setState('idle'), 'DISPOSED');

    const lateEnv = makeEnv();
    const late = lateEnv.manager.createCharacter({ scene: lateEnv.scene });
    lateEnv.setEngineDisposed(true);
    expectNexusError(() => late.update(0.1), 'DISPOSED');
    expectNexusError(
      () => lateEnv.manager.createCharacter({ scene: lateEnv.scene }),
      'DISPOSED',
    );
    lateEnv.manager.update(0.1);
    lateEnv.setEngineDisposed(false);
    lateEnv.manager.disposeAll();
    expect(late.disposed).toBe(true);
  });
});
