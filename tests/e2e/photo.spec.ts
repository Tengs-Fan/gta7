import { expect, test, type Page } from '@playwright/test';
import sharp from 'sharp';
import { boot, fakePad, newGame, padTap, type Api } from './helpers';

const snapshot = (page: Page) => page.evaluate(() => {
  const g = (window as Api).__gta7.game;
  const cam = g.renderer.cameraCtl.camera;
  const gl = g.renderer.renderer.getContext();
  return {
    frozen: { time: g.sim.time, hour: g.sim.clock.hours, rain: g.sim.weather.state.rain, frame: g.sim.frame },
    visible: g.hud.visible,
    eye: cam.position.toArray(),
    fov: cam.fov,
    shift: cam.view?.offsetX ?? 0,
    size: [gl.drawingBufferWidth, gl.drawingBufferHeight],
    glError: gl.getError(),
  };
});

test('a photo captures the world without guides and returns to the same paused moment', async ({ page }) => {
  await fakePad(page);
  const errors = await boot(page, '/?intro=0', { plan: 'city' });
  await newGame(page);
  await page.evaluate(() => {
    const g = (window as Api).__gta7;
    g.setTime(14);
    g.place(-3592, 115, Math.PI);
    g.setCamera(Math.PI, -0.1);
    g.game.renderer.cameraCtl.reset(g.sim);
    g.sim.populate();
  });
  await page.waitForTimeout(500);
  await page.keyboard.press('Escape');
  const entry = page.locator('button[data-id="photo-mode"]');
  await expect(entry).toBeVisible();
  await expect(page.locator('.pause-context')).toContainText('Cedar Harbour');
  const before = await snapshot(page);
  await entry.click();
  await expect(page.locator('.photo-info')).toContainText('Public Market');
  await page.waitForTimeout(500);
  const orbit = await snapshot(page);
  expect(orbit.visible).toBe(false);
  await page.mouse.move(640, 350);
  await page.mouse.down();
  await page.mouse.move(720, 360, { steps: 4 });
  await page.mouse.up();
  await page.mouse.wheel(0, -100);
  await expect.poll(async () => (await snapshot(page)).fov).toBeLessThan(orbit.fov);
  expect((await snapshot(page)).eye).not.toEqual(orbit.eye);
  await page.keyboard.press('KeyV');
  await expect(page.getByRole('button', { name: 'Orbit view' })).toBeVisible();
  await padTap(page, 3); // Y switches the stick from rotating to reframing.
  await expect(page.getByRole('button', { name: 'Rotate' })).toBeVisible();
  await padTap(page, 15);
  const composed = await snapshot(page);
  expect(composed.shift).toBeGreaterThan(0);
  expect(composed.frozen).toEqual(before.frozen);
  await expect(page.locator('.photo-grid')).toBeVisible();
  const pending = page.waitForEvent('download');
  await padTap(page, 0);
  const file = await pending;
  expect(file.suggestedFilename()).toMatch(/^Saint-Azur - Public Market - .+\.png$/);
  const image = sharp(await file.path());
  const meta = await image.metadata();
  expect(meta.format).toBe('png');
  expect([meta.width, meta.height]).toEqual(composed.size);
  const stats = await image.stats();
  expect(stats.channels[0]!.stdev).toBeGreaterThan(15);

  // The same composition with guides hidden should match what was downloaded while they were on.
  await page.keyboard.press('Tab');
  await expect(page.locator('.photo-grid')).toBeHidden();
  const pixels = (source: ReturnType<typeof sharp>) => source.removeAlpha().resize(320, 180).raw().toBuffer();
  const actual = await pixels(image);
  const clean = await pixels(sharp(await page.screenshot()));
  const mean = actual.reduce((sum, value, i) => sum + Math.abs(value - clean[i]!), 0) / actual.length;
  expect(mean).toBeLessThan(1);
  await page.keyboard.press('Escape');
  await expect(entry).toBeVisible();
  await page.waitForTimeout(400);
  const after = await snapshot(page);
  expect(after.frozen).toEqual(before.frozen);
  expect(after.eye).toEqual(before.eye);
  expect(after.fov).toBeCloseTo(before.fov);
  expect(after.visible).toEqual(before.visible);
  expect(after.glError).toBe(0);
  await page.keyboard.press('Escape');
  await expect.poll(async () => (await snapshot(page)).frozen.time).toBeGreaterThan(before.frozen.time);
  expect(errors).toEqual([]);
});
