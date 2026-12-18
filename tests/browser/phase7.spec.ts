import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';

function trackErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });
  page.on('pageerror', (error) => errors.push(error.message));
  return errors;
}

async function openLab(page: Page, requestedBackend: 'webgpu' | 'webgl2'): Promise<string[]> {
  const errors = trackErrors(page);
  await page.goto(
    requestedBackend === 'webgl2' ? '/phase7-fixture.html?backend=webgl2' : '/phase7-fixture.html',
  );
  await page.waitForFunction(
    () => window.__phase7Lab?.ready === true || window.__phase7LabError !== undefined,
    undefined,
    { timeout: 30_000 },
  );
  const error = await page.evaluate(() => window.__phase7LabError ?? null);
  expect(error).toBeNull();
  const backend = await page.evaluate(() => window.__phase7Lab!.nexus.backend);
  test.skip(
    requestedBackend === 'webgpu' && backend !== 'webgpu',
    'WebGPU is not available in this browser.',
  );
  expect(backend).toBe(requestedBackend);
  return errors;
}

for (const backend of ['webgpu', 'webgl2'] as const) {
  test.describe(`Phase 7 animation and physics lab (${backend})`, () => {
    test('plays procedural clips with blending, events, and loops', async ({ page }) => {
      const errors = await openLab(page, backend);
      const result = await page.evaluate(() => {
        const lab = window.__phase7Lab!;
        const object = lab.scene.objects.add({
          geometry: { type: 'box' },
          position: [0, 0, 0],
        });
        const mesh = (object as unknown as { mesh: { position: { x: number } } }).mesh;
        const clipA = lab.nexus.animations.createClip({
          name: 'clip-a',
          duration: 1,
          loop: 'once',
          tracks: [
            {
              target: object,
              property: 'position',
              keys: [
                { time: 0, value: [0, 0, 0] },
                { time: 1, value: [10, 0, 0] },
              ],
            },
          ],
          events: [
            { name: 'start', time: 0 },
            { name: 'mid', time: 0.5, payload: { value: 42 } },
          ],
        });
        const clipB = lab.nexus.animations.createClip({
          name: 'clip-b',
          duration: 1,
          tracks: [
            {
              target: object,
              property: 'position',
              keys: [{ time: 0, value: [20, 0, 0] }],
            },
          ],
        });
        const player = lab.nexus.animations.createPlayer();
        const events: string[] = [];
        let finished = 0;
        let loops = 0;
        player.on('event', (event) => {
          const payload = event.payload as { value?: number } | undefined;
          events.push(`${event.name}:${String(payload?.value ?? '')}`);
        });
        player.on('finished', () => {
          finished += 1;
        });
        player.on('loop', () => {
          loops += 1;
        });

        player.play(clipA);
        lab.render(0.25);
        const xQuarter = mesh.position.x;
        lab.render(0.25);
        const xHalf = mesh.position.x;
        const eventsAtHalf = [...events];
        lab.render(0.5);
        const xEnd = mesh.position.x;
        const finishedAtEnd = finished;
        const playingAtEnd = player.playing;

        player.play(clipA);
        lab.render(0.5);
        player.crossFadeTo(clipB, 0.5);
        lab.render(0.25);
        const xBlend = mesh.position.x;
        const actionsDuringBlend = player.snapshot().actions;
        lab.render(0.25);
        const xBlended = mesh.position.x;
        const actionsAfterBlend = player.snapshot().actions;

        player.play(clipA, { loop: 'repeat' });
        lab.render(1.25);
        const loopTime = player.currentTime;
        const loopCount = loops;

        player.stop({ fadeOut: 0.25 });
        lab.render(0.25);
        const xRestored = mesh.position.x;

        player.dispose();
        clipA.dispose();
        clipB.dispose();
        object.dispose();
        return {
          xQuarter,
          xHalf,
          eventsAtHalf,
          xEnd,
          finishedAtEnd,
          playingAtEnd,
          xBlend,
          actionsDuringBlend,
          xBlended,
          actionsAfterBlend,
          loopTime,
          loopCount,
          xRestored,
        };
      });
      expect(result.xQuarter).toBeCloseTo(2.5);
      expect(result.xHalf).toBeCloseTo(5);
      expect(result.eventsAtHalf).toEqual(['start:', 'mid:42']);
      expect(result.xEnd).toBeCloseTo(10);
      expect(result.finishedAtEnd).toBe(1);
      expect(result.playingAtEnd).toBe(false);
      expect(result.xBlend).toBeCloseTo(13.75);
      expect(result.actionsDuringBlend).toBe(2);
      expect(result.xBlended).toBeCloseTo(20);
      expect(result.actionsAfterBlend).toBe(1);
      expect(result.loopCount).toBe(1);
      expect(result.loopTime).toBeCloseTo(0.25);
      expect(result.xRestored).toBeCloseTo(0);
      expect(errors).toEqual([]);
    });

    test('plays glTF asset clips through an animation player', async ({ page }) => {
      const errors = await openLab(page, backend);
      const result = await page.evaluate(() => window.__phase7Lab!.runAssetAnimationTest());
      expect(result.clipNames.length).toBeGreaterThan(0);
      expect(result.clip).toBe(result.clipNames[0]);
      expect(result.changed).toBe(true);
      expect(result.finished).toBe(true);
      expect(result.duration).toBeGreaterThan(0);
      expect(result.actions).toBeGreaterThanOrEqual(1);
      expect(errors).toEqual([]);
    });

    test('steps physics, interpolates targets, queries shapes, and cleans up', async ({ page }) => {
      const errors = await openLab(page, backend);
      const result = await page.evaluate(() => {
        const lab = window.__phase7Lab!;
        const physics = lab.physics;
        const groundObject = lab.scene.objects.add({
          geometry: { type: 'box', width: 20, height: 1, depth: 20 },
          position: [0, -0.5, 0],
        });
        const ground = physics.addBody({
          type: 'fixed',
          position: [0, -0.5, 0],
          target: groundObject,
        });
        const groundCollider = ground.addCollider({
          shape: { type: 'box', halfExtents: [10, 0.5, 10] },
        });
        const ballObject = lab.scene.objects.add({
          geometry: { type: 'sphere', radius: 0.5 },
          position: [0, 5, 0],
        });
        const ballMesh = (ballObject as unknown as { mesh: { position: { y: number } } }).mesh;
        const ball = physics.addBody({ position: [0, 5, 0], target: ballObject });
        ball.addCollider({ shape: { type: 'sphere', radius: 0.5 } });
        const initialTargetY = ballMesh.position.y;
        const steps = physics.update(1 / 60);
        const rawAfterStep = ball.position[1];
        const targetAtBoundary = ballMesh.position.y;
        physics.update(1 / 120);
        const targetMidStep = ballMesh.position.y;
        physics.step();
        const targetAfterStep = ballMesh.position.y;
        const rawAfterManualStep = ball.position[1];

        const blockObject = lab.scene.objects.add({
          geometry: { type: 'box', width: 2, height: 2, depth: 2 },
          position: [3, 1, 0],
        });
        const block = physics.addBody({ type: 'fixed', position: [3, 1, 0], target: blockObject });
        const blockCollider = block.addCollider({
          shape: { type: 'box', halfExtents: [1, 1, 1] },
        });
        const pointHits = physics.queryPoint([3, 1, 0]).map((collider) => collider.id);
        const shapeHits = physics
          .queryShape({ type: 'box', halfExtents: [0.25, 0.25, 0.25] }, [3, 1, 0])
          .map((collider) => collider.id);
        const cast = physics.shapeCast({ type: 'sphere', radius: 0.5 }, [3, 6, 0], [0, -1, 0], {
          excludeBody: ball,
        });
        const ray = physics.raycast([0, 10, 0], [0, -1, 0], { excludeBody: ball });
        const rayAll = physics.raycastAll([0, 10, 0], [0, -1, 0], { excludeBody: ball });

        const shapeBody = physics.addBody({ type: 'fixed', position: [8, 2, 0] });
        shapeBody.addCollider({ shape: { type: 'capsule', halfHeight: 0.5, radius: 0.25 } });
        shapeBody.addCollider({ shape: { type: 'cylinder', halfHeight: 0.5, radius: 0.25 } });
        shapeBody.addCollider({ shape: { type: 'cone', halfHeight: 0.5, radius: 0.25 } });
        shapeBody.addCollider({
          shape: {
            type: 'trimesh',
            vertices: [0, 0, 0, 1, 0, 0, 0, 1, 0],
            indices: [0, 1, 2],
          },
        });

        const anchor = physics.addBody({ type: 'fixed', position: [0, 5, 0] });
        const bob = physics.addBody({ position: [0, 4, 0] });
        bob.addCollider({ shape: { type: 'sphere', radius: 0.25 } });
        const joint = physics.addJoint({
          type: 'revolute',
          bodyA: anchor,
          bodyB: bob,
          anchorA: [0, 0, 0],
          anchorB: [0, 1, 0],
          axis: [0, 0, 1],
          limits: [-0.5, 0.5],
        });
        joint.configureMotorPosition(0, 5, 1);
        const beforeDispose = physics.snapshot();
        joint.dispose();
        bob.dispose();
        anchor.dispose();
        const afterDispose = physics.snapshot();

        const rayColliderId = ray?.collider.id ?? null;
        const rayAllIds = rayAll.map((hit) => hit.collider.id);
        const result = {
          initialTargetY,
          steps,
          rawAfterStep,
          targetAtBoundary,
          targetMidStep,
          targetAfterStep,
          rawAfterManualStep,
          groundColliderId: groundCollider.id,
          blockColliderId: blockCollider.id,
          pointHits,
          shapeHits,
          castColliderId: cast?.collider.id ?? null,
          castDistance: cast?.distance ?? null,
          rayColliderId,
          rayAllIds,
          shapeCount: shapeBody.colliderCount,
          beforeDispose: {
            bodies: beforeDispose.bodies,
            colliders: beforeDispose.colliders,
            joints: beforeDispose.joints,
          },
          afterDispose: {
            bodies: afterDispose.bodies,
            colliders: afterDispose.colliders,
            joints: afterDispose.joints,
          },
        };
        ball.dispose();
        ground.dispose();
        block.dispose();
        shapeBody.dispose();
        groundObject.dispose();
        ballObject.dispose();
        blockObject.dispose();
        return result;
      });

      expect(result.initialTargetY).toBe(5);
      expect(result.steps).toBe(1);
      expect(result.rawAfterStep).toBeLessThan(5);
      expect(result.targetAtBoundary).toBeCloseTo(5);
      expect(result.targetMidStep).toBeGreaterThan(result.rawAfterStep);
      expect(result.targetMidStep).toBeLessThan(5);
      expect(result.targetAfterStep).toBeCloseTo(result.rawAfterManualStep);
      expect(result.pointHits).toContain(result.blockColliderId);
      expect(result.shapeHits).toContain(result.blockColliderId);
      expect(result.castColliderId).toBe(result.blockColliderId);
      expect(result.castDistance).toBeCloseTo(3.5, 1);
      expect(result.rayColliderId).toBe(result.groundColliderId);
      expect(result.rayAllIds.length).toBeGreaterThanOrEqual(1);
      expect(result.shapeCount).toBe(4);
      expect(result.beforeDispose).toMatchObject({ joints: 1 });
      expect(result.afterDispose.joints).toBe(result.beforeDispose.joints - 1);
      expect(result.afterDispose.bodies).toBe(result.beforeDispose.bodies - 2);

      const disposed = await page.evaluate(async () => {
        const lab = window.__phase7Lab!;
        lab.physics.dispose();
        await lab.dispose();
        return {
          physics: lab.physics.disposed,
          nexus: lab.nexus.disposed,
        };
      });
      expect(disposed).toEqual({ physics: true, nexus: true });
      expect(errors).toEqual([]);
    });
  });
}

test('apps that do not import the physics entry download no Rapier code', async ({ page }) => {
  const errors = trackErrors(page);
  const pages = [
    {
      url: '/index.html',
      ready: () =>
        window.__nexusDemo?.ready === true &&
        window.__nexusDemo.nexus.stats.snapshot().frames > 2,
    },
    {
      url: '/showcase.html',
      ready: () =>
        window.__nexusShowcase?.ready === true &&
        window.__nexusShowcase.nexus.stats.snapshot().frames > 2,
    },
    {
      url: '/world.html',
      ready: () =>
        window.__nexusWorld?.ready === true &&
        window.__nexusWorld.nexus.stats.snapshot().frames > 2,
    },
  ];
  for (const entry of pages) {
    const requests: string[] = [];
    const listener = (request: { url(): string }): void => {
      requests.push(request.url());
    };
    page.on('request', listener);
    await page.goto(entry.url);
    await page.waitForFunction(entry.ready, undefined, { timeout: 30_000 });
    page.off('request', listener);
    const rapierRequests = requests.filter((url) => /@dimforge|rapier/i.test(url));
    const physicsRequests = requests.filter((url) => /\/src\/physics\//i.test(url));
    expect(rapierRequests, `${entry.url} loaded Rapier requests`).toEqual([]);
    expect(physicsRequests, `${entry.url} loaded physics module requests`).toEqual([]);
  }

  const physicsRequests: string[] = [];
  page.on('request', (request) => {
    physicsRequests.push(request.url());
  });
  await page.goto('/physics.html');
  await page.waitForFunction(
    () => window.__nexusPhysicsDemo?.ready === true || window.__nexusPhysicsDemoError !== undefined,
    undefined,
    { timeout: 30_000 },
  );
  expect(
    physicsRequests.some((url) => /@dimforge|rapier/i.test(url)),
    'The physics demo should request Rapier code',
  ).toBe(true);
  expect(errors).toEqual([]);
});

test('built main entry and main demo chunks contain no Rapier code', async () => {
  const root = process.cwd();
  const dist = resolve(root, 'dist');
  const distDemo = resolve(root, 'dist-demo');
  test.skip(!existsSync(dist) || !existsSync(distDemo), 'Run npm run build before this test.');

  const mainLib = readFileSync(resolve(dist, 'index.js'), 'utf8');
  const physicsLib = readFileSync(resolve(dist, 'physics.js'), 'utf8');
  const rapierPattern = /@dimforge\/rapier3d-compat|rawquerypipeline|RigidBodyDesc/;
  expect(rapierPattern.test(mainLib)).toBe(false);
  expect(physicsLib).toContain('@dimforge/rapier3d-compat');

  const collectReachable = (htmlName: string): string => {
    const html = readFileSync(resolve(distDemo, htmlName), 'utf8');
    const pending: string[] = [];
    for (const match of html.matchAll(/<script[^>]+src="([^"]+\.js)"/g)) {
      if (match[1] !== undefined) pending.push(match[1]);
    }
    for (const match of html.matchAll(/<link[^>]+href="([^"]+\.js)"/g)) {
      if (match[1] !== undefined) pending.push(match[1]);
    }
    const seen = new Set<string>();
    let combined = '';
    while (pending.length > 0) {
      const url = pending.pop();
      if (url === undefined) continue;
      const normalized = url.startsWith('/') ? url.slice(1) : url;
      if (seen.has(normalized)) continue;
      seen.add(normalized);
      const filePath = resolve(distDemo, normalized);
      if (!existsSync(filePath)) continue;
      const content = readFileSync(filePath, 'utf8');
      combined += `\n${content}`;
      for (const match of content.matchAll(/(?:from|import)\s*\(?\s*["'](\.\/[^"']+\.js)["']/g)) {
        const relative = match[1];
        if (relative === undefined) continue;
        const directory = normalized.includes('/')
          ? normalized.slice(0, normalized.lastIndexOf('/'))
          : '';
        const next = directory.length > 0 ? `${directory}/${relative.slice(2)}` : relative.slice(2);
        pending.push(`/${next}`);
      }
    }
    return combined;
  };

  for (const htmlName of ['index.html', 'showcase.html', 'world.html']) {
    const content = collectReachable(htmlName);
    expect(rapierPattern.test(content), `${htmlName} reached Rapier code`).toBe(false);
  }
  const physicsContent = collectReachable('physics.html');
  expect(rapierPattern.test(physicsContent), 'physics.html should include Rapier code').toBe(true);
});
