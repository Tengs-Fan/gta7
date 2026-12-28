import { expect, test } from '@playwright/test';
import sharp from 'sharp';
import { boot, newGame, type Api } from './helpers';

test('keep six Pacific postcards across a reload, then collect the separate bonus poster', async ({ page }) => {
  const errors = await boot(page, '/?intro=0', { plan: 'city' });
  await newGame(page);
  const mode = page.locator('button[data-id="photo-mode"]');
  const book = page.locator('.photo-book');
  const count = page.locator('.album-title strong');
  const ready = () => page.waitForFunction(() => (window as Api).__gta7.game.menus.age >= 0.28);
  const key = (k: string) => page.keyboard.press(k, { delay: 80 });
  const shots = [
    { name: 'Windward Hall', x: -3917, z: 61, tx: -3874, ty: 16.3, tz: -28, hour: 18.72, zoom: 3 },
    { name: 'Saltworks', x: -3515.7, z: 36.8, tx: -3517.5, ty: 3.34, tz: 25.5, hour: 18.773, zoom: 1 },
    { name: 'Meridian', x: -3712, z: 140, tx: -3483.85, ty: 147, tz: 95, hour: 19.46, zoom: 7 },
    { name: 'Alder Beach', x: -3731, z: 810.4, tx: -3744, ty: 2.1, tz: 817, hour: 13.2, zoom: 1 },
    { name: 'Pilot Rock', x: -4013, z: 403, tx: -4005.5, ty: 29.4, tz: 432, hour: 16.5, zoom: 0 },
    { name: 'The Channel', x: -3913.5, z: 293, tx: -3891, ty: -0.2, tz: 316.75, hour: 14.1, zoom: 9 },
  ];
  const enter = async (s: typeof shots[number]) => {
    await page.evaluate(({ x, z, tx, tz, hour }) => {
      const g = (window as Api).__gta7;
      g.setClockRate(0);
      g.setTime(hour);
      g.setWeather('clear', { instant: true });
      const yaw = Math.atan2(tx - x, tz - z);
      g.place(x, z, yaw);
      g.game.renderer.cameraCtl.reset(g.sim);
      g.setCamera(yaw, 0);
    }, s);
    await page.waitForTimeout(450);
    await page.evaluate(() => {
      const g = (window as Api).__gta7;
      // Pause on a real surfacing. The positions still come from both swimmers.
      g.sim.time = 56.55;
      g.game.renderer.render(0, false);
      g.game.pause();
    });
    await mode.click();
    await expect(book).toBeVisible();
    await ready();
    await key('KeyV');
    await page.evaluate(({ tx, ty, tz }) => {
      const r = (window as Api).__gta7.game.renderer;
      const { x, y, z } = r.cameraCtl.camera.position;
      r.photo.yaw = Math.atan2(tx - x, tz - z);
      r.photo.pitch = Math.atan2(ty - y, Math.hypot(tx - x, tz - z));
    }, s);
    for (let k = 0; k < s.zoom; k++) await page.getByRole('button', { name: 'Zoom in', exact: true }).click();
    await expect(book).toContainText(s.name);
    await key('KeyM');
    await expect(page.locator('.album-index .selected')).toContainText(s.name);
    await expect(page.locator('.album-keep')).toBeVisible();
    await ready();
  };
  const resume = async () => {
    await key('Escape');
    await expect(book).toBeVisible();
    await ready();
    await key('Escape');
    await expect(mode).toBeVisible();
    await ready();
    await key('Escape');
    await expect(mode).toBeHidden();
  };
  for (const [i, s] of shots.entries()) {
    await enter(s);
    await key('Enter');
    await expect(count).toHaveText(i + 1 + ' / 6');
    if (i < 5) {
      await expect(page.locator('.album-actions')).not.toContainText('Save set');
      await resume();
    }
  }
  await expect(page.locator('.album-actions')).toContainText('Save set');
  const download = page.waitForEvent('download');
  await key('KeyC');
  const poster = await download;
  expect(poster.suggestedFilename()).toBe('Saint-Azur - Pacific.png');
  expect(await sharp(await poster.path()).metadata()).toMatchObject({ format: 'png', width: 3168, height: 2854 });
  await page.reload();
  await newGame(page);
  await enter(shots[0]!);
  await expect(count).toHaveText('6 / 6');
  for (const total of [2, 8, 4, 6]) {
    await key('ArrowRight');
    await expect(count).toHaveText((total === 6 ? 6 : 0) + ' / ' + total);
  }
  await resume();

  // The extra diptych has its own poster. Keep the six original prints unlocked.
  for (const [i, s] of [
    { name: 'Strait Park', x: -3380, z: 235, tx: -3362, ty: 19, tz: 201, hour: 19.69, zoom: 0 },
    { name: 'Sounding', x: -3680, z: 97, tx: -3695, ty: 6.75, tz: 122, hour: 18.84, zoom: 2 },
  ].entries()) {
    await enter(s);
    await key('Enter');
    await expect(count).toHaveText(i + 1 + ' / 2');
    if (!i) await resume();
  }
  const bonusDownload = page.waitForEvent('download');
  await key('KeyC');
  const pair = await bonusDownload;
  expect(pair.suggestedFilename()).toBe('Saint-Azur - Bonus.png');
  expect(await sharp(await pair.path()).metadata()).toMatchObject({ format: 'png', width: 3168, height: 1142 });
  await key('ArrowLeft');
  await expect(count).toHaveText('6 / 6');
  await expect(page.locator('.album-actions')).toContainText('Save set');
  expect(errors).toEqual([]);
});
