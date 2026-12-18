import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';

type RequestedBackend = 'webgpu' | 'webgl2';

function trackErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });
  page.on('pageerror', (error) => errors.push(error.message));
  return errors;
}

async function openShell(page: Page, requested: RequestedBackend): Promise<string[]> {
  const errors = trackErrors(page);
  await page.goto(
    requested === 'webgl2' ? '/game-shell-fixture.html?backend=webgl2' : '/game-shell-fixture.html',
  );
  await page.waitForFunction(
    () => window.__gameShellFixture?.ready === true || window.__gameShellFixture?.error != null,
    undefined,
    { timeout: 30_000 },
  );
  expect(await page.evaluate(() => window.__gameShellFixture?.error ?? null)).toBeNull();
  const backend = await page.evaluate(() => window.__gameShellFixture!.shell!.nx.backend);
  test.skip(requested === 'webgpu' && backend !== 'webgpu', 'WebGPU is not available in this browser.');
  expect(backend).toBe(requested);
  return errors;
}

async function playerIsRightOfStart(page: Page): Promise<boolean> {
  return page.evaluate(() => {
    const shell = window.__gameShellFixture?.shell;
    const physics = shell?.physics;
    if (shell === undefined || physics === null || physics === undefined) return false;
    for (let x = 1; x <= 5; x += 0.25) {
      const hits = physics.queryPoint([x, 0.5, 0]);
      if (hits.some((collider) => collider.body?.name === 'Player body')) return true;
    }
    return false;
  });
}

for (const requested of ['webgpu', 'webgl2'] as const) {
  test(`game shell supports manual stepping, pause and resume, and disposal (${requested})`, async ({
    page,
  }) => {
    const errors = await openShell(page, requested);

    const initial = await page.evaluate(() => {
      const shell = window.__gameShellFixture!.shell!;
      return {
        phase: shell.phase,
        frames: shell.nx.stats.snapshot().frames,
        steps: shell.physics!.snapshot().steps,
        running: shell.nx.running,
      };
    });
    expect(initial).toEqual({ phase: 'playing', frames: 0, steps: 0, running: false });
    expect(await playerIsRightOfStart(page)).toBe(false);

    const stepped = await page.evaluate(() => {
      const shell = window.__gameShellFixture!.shell!;
      shell.step(0);
      const firstStepFrames = shell.nx.stats.snapshot().frames;
      shell.setInput({ moveX: 1, moveZ: 0 });
      for (let index = 0; index < 8; index += 1) shell.step(0.05);
      shell.setInput({ moveX: 0, moveZ: 0 });
      return {
        phase: shell.phase,
        firstStepFrames,
        frames: shell.nx.stats.snapshot().frames,
        steps: shell.physics!.snapshot().steps,
        running: shell.nx.running,
      };
    });
    expect(stepped.phase).toBe('paused');
    expect(stepped.firstStepFrames).toBe(1);
    expect(stepped.frames).toBe(9);
    expect(stepped.steps).toBeGreaterThan(0);
    expect(stepped.running).toBe(false);
    expect(await playerIsRightOfStart(page)).toBe(true);

    await page.evaluate(() => window.__gameShellFixture!.shell!.start());
    await page.waitForFunction(
      () => window.__gameShellFixture!.shell!.nx.stats.snapshot().frames > 9,
      undefined,
      { timeout: 10_000 },
    );
    expect(
      await page.evaluate(() => {
        const shell = window.__gameShellFixture!.shell!;
        return { phase: shell.phase, running: shell.nx.running };
      }),
    ).toEqual({ phase: 'playing', running: true });

    const paused = await page.evaluate(() => {
      const shell = window.__gameShellFixture!.shell!;
      shell.pause();
      return {
        phase: shell.phase,
        running: shell.nx.running,
        frames: shell.nx.stats.snapshot().frames,
      };
    });
    expect(paused.phase).toBe('paused');
    expect(paused.running).toBe(false);
    await page.waitForTimeout(250);
    expect(
      await page.evaluate(() => window.__gameShellFixture!.shell!.nx.stats.snapshot().frames),
    ).toBe(paused.frames);

    await page.evaluate(() => window.__gameShellFixture!.shell!.resume());
    await page.waitForFunction(
      (count) => window.__gameShellFixture!.shell!.nx.stats.snapshot().frames > count,
      paused.frames,
      { timeout: 10_000 },
    );
    expect(
      await page.evaluate(() => {
        const shell = window.__gameShellFixture!.shell!;
        return { phase: shell.phase, running: shell.nx.running };
      }),
    ).toEqual({ phase: 'playing', running: true });

    const disposed = await page.evaluate(async () => {
      const shell = window.__gameShellFixture!.shell!;
      await Promise.all([shell.dispose(), shell.dispose()]);
      shell.start();
      shell.pause();
      shell.resume();
      shell.step(0.1);
      shell.setInput({ moveX: 1 });
      return { disposed: shell.nx.disposed, phase: shell.phase };
    });
    expect(disposed).toEqual({ disposed: true, phase: 'disposed' });
    await page.waitForTimeout(150);
    expect(errors).toEqual([]);
  });
}
