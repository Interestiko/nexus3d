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

test('the guide app built from the documentation renders animation and physics', async ({
  page,
}) => {
  const errors = trackErrors(page);
  const response = await page.goto('http://127.0.0.1:4174/');
  expect(response?.ok()).toBe(true);

  await page.waitForFunction(
    () => window.__guideApp?.ready === true || document.body.dataset.error !== undefined,
    undefined,
    { timeout: 30_000 },
  );
  expect(await page.evaluate(() => document.body.dataset.error ?? null)).toBeNull();

  await page.waitForFunction(
    () => window.__guideApp !== undefined && window.__guideApp.state().frames >= 5,
    undefined,
    { timeout: 30_000 },
  );
  await page.waitForFunction(
    () => window.__guideApp !== undefined && window.__guideApp.state().ballY < 3,
    undefined,
    { timeout: 30_000 },
  );

  const first = await page.evaluate(() => window.__guideApp!.state());
  expect(['webgpu', 'webgl2']).toContain(first.backend);
  expect(first.frames).toBeGreaterThanOrEqual(5);
  expect(first.ballY).toBeLessThan(3);
  expect(first.clipTime).toBeGreaterThan(0);
  expect(first.errors).toEqual([]);
  await expect(page.locator('#hud')).toContainText(`Nexus3D ${first.backend}`);

  const canvasBox = await page.locator('#app').boundingBox();
  expect(canvasBox?.width ?? 0).toBeGreaterThan(100);
  expect(canvasBox?.height ?? 0).toBeGreaterThan(100);

  await page.waitForTimeout(300);
  const second = await page.evaluate(() => window.__guideApp!.state());
  expect(second.frames).toBeGreaterThan(first.frames);
  expect(second.clipTime).not.toBe(first.clipTime);
  expect(second.ballY).toBeLessThan(3.5);
  expect(second.backend).toBe(first.backend);
  expect(second.errors).toEqual([]);
  expect(errors).toEqual([]);
});
