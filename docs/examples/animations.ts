import type {
  AnimationClipChangePayload,
  AnimationClipOptions,
  AnimationCrossFadeOptions,
  AnimationEasing,
  AnimationEventDefinition,
  AnimationEventPayload,
  AnimationFinishedPayload,
  AnimationKeyframe,
  AnimationLoopMode,
  AnimationLoopPayload,
  AnimationManagerApi,
  AnimationManagerSnapshot,
  AnimationPlayOptions,
  AnimationPlayerEventMap,
  AnimationPlayerOptions,
  AnimationPlayerSnapshot,
  AnimationProperty,
  AnimationTarget,
  AnimationTrackOptions,
  Nexus,
  NexusAnimationClip,
  NexusAnimationPlayer,
  NexusAssetInstance,
  NexusScene,
} from 'nexus3d';

export function setupAnimations(
  nx: Nexus,
  scene: NexusScene,
  assetInstance?: NexusAssetInstance,
): NexusAnimationPlayer {
  const cube = scene.objects.add({
    name: 'Animated cube',
    geometry: { type: 'box', width: 1, height: 1, depth: 1 },
  });
  const target: AnimationTarget = cube;
  const easing: AnimationEasing = 'easeInOut';
  const rotationKeys: AnimationKeyframe[] = [
    { time: 0, value: [0, 0, 0], easing },
    { time: 1, value: [0, 180, 0], easing },
    { time: 2, value: [0, 360, 0] },
  ];
  const property: AnimationProperty = 'rotation';
  const rotationTrack: AnimationTrackOptions = {
    target,
    property,
    keys: rotationKeys,
  };
  const visibleTrack: AnimationTrackOptions = {
    target,
    property: 'visible',
    keys: [
      { time: 0, value: true },
      { time: 2, value: true },
    ],
  };
  const event: AnimationEventDefinition = {
    name: 'half',
    time: 1,
    payload: { turn: 1 },
  };
  const loop: AnimationLoopMode = 'repeat';
  const clipOptions: AnimationClipOptions = {
    name: 'spin',
    duration: 2,
    loop,
    tracks: [rotationTrack, visibleTrack],
    events: [event],
  };
  const manager: AnimationManagerApi = nx.animations;
  const clip: NexusAnimationClip = manager.createClip(clipOptions);
  console.log(clip.id, clip.name, clip.duration, clip.trackCount, clip.eventNames, clip.defaultLoop, clip.disposed);

  const playerOptions: AnimationPlayerOptions = { target: assetInstance, name: 'Cube player' };
  const player: NexusAnimationPlayer = manager.createPlayer(playerOptions);

  const onEvent = (payload: AnimationPlayerEventMap['event']): void => {
    const eventPayload: AnimationEventPayload = payload;
    console.log(eventPayload.clip, eventPayload.name, eventPayload.time, eventPayload.payload);
  };
  const onFinished = (payload: AnimationPlayerEventMap['finished']): void => {
    const finished: AnimationFinishedPayload = payload;
    console.log(finished.clip);
  };
  const onLoop = (payload: AnimationPlayerEventMap['loop']): void => {
    const loopPayload: AnimationLoopPayload = payload;
    console.log(loopPayload.clip, loopPayload.count);
  };
  const onClip = (payload: AnimationPlayerEventMap['clip']): void => {
    const change: AnimationClipChangePayload = payload;
    console.log(change.clip, change.previous);
  };
  player.on('event', onEvent);
  player.on('finished', onFinished);
  player.on('loop', onLoop);
  player.on('clip', onClip);
  player.off('finished', onFinished);

  const playOptions: AnimationPlayOptions = {
    loop: 'repeat',
    speed: 1,
    weight: 1,
    fadeIn: 0.2,
    restart: true,
  };
  player.play(clip, playOptions);
  const crossFadeOptions: AnimationCrossFadeOptions = { loop: 'pingpong', speed: 1.5, weight: 1 };
  player.crossFadeTo(clip, 0.3, crossFadeOptions);
  player.pause().resume().seek(0.25).setSpeed(1.2).setWeight(1).update(1 / 60);

  const snapshot: AnimationPlayerSnapshot = player.snapshot();
  const managerSnapshot: AnimationManagerSnapshot = manager.snapshot();
  console.log(
    snapshot.clip,
    snapshot.time,
    snapshot.duration,
    snapshot.speed,
    snapshot.weight,
    snapshot.paused,
    snapshot.playing,
    snapshot.actions,
    snapshot.disposed,
    managerSnapshot.clips,
    managerSnapshot.players,
    managerSnapshot.activePlayers,
    manager.listClips().length,
    manager.listPlayers().length,
    player.id,
    player.name,
    player.target,
    player.disposed,
    player.currentClip,
    player.currentTime,
    player.duration,
    player.paused,
    player.playing,
  );
  player.stop({ fadeOut: 0.2 });
  return player;
}
