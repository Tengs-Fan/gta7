import { expect, test } from '@playwright/test';
import sharp from 'sharp';
import { boot, fakePad, newGame, padTap, type Api } from './helpers';

test('a postcard is opt-in, can be compared and exported, and survives a reload until removed', async ({ page }) => {
  await fakePad(page);
  const errors = await boot(page, '/?intro=0', { plan: 'city' });
  const pause = page.locator('button[data-id="photo-mode"]');
  const counter = page.locator('.album-title strong');
  const index = page.locator('.album-index .selected');
  const note = page.locator('.album-note');
  const photo = page.locator('.photo-book');
  const confirm = page.locator('button[data-id="yes"]');
  const open = async () => {
    await newGame(page);
    await page.evaluate(() => {
      const g = (window as Api).__gta7;
      g.setTime(14);
      g.place(216, -166, -0.234);
      g.game.renderer.cameraCtl.reset(g.sim);
      g.setCamera(-0.234, 0.05);
    });
    await page.waitForTimeout(600);
    await page.keyboard.press('Escape');
    await pause.click();
    await expect(photo).toContainText('East Elm');
    await page.waitForTimeout(350);
  };

  await open();
  await padTap(page, 8);
  await expect(note).toContainText('In frame');
  await expect(counter).toHaveText('0 / 8');
  await expect(index).toContainText('East Elm');
  await page.waitForTimeout(350);
  await padTap(page, 13);
  await expect(index).toContainText('Hillcrest');
  await expect(page.locator('.album-keep')).toHaveCount(0);
  await padTap(page, 12);
  await padTap(page, 0);
  await expect(counter).toHaveText('1 / 8');
  await expect(note).toContainText('Kept');
  await expect(page.locator('.album-actions')).not.toContainText('Save set');

  const download = page.waitForEvent('download');
  await page.keyboard.press('v');
  const file = await download;
  expect(file.suggestedFilename()).toBe('Saint-Azur - East Elm.png');
  const image = sharp(await file.path());
  expect(await image.metadata()).toMatchObject({ width: 1500, height: 800, format: 'png' });
  const raw = await image.extract({ left: 36, top: 45, width: 1170, height: 655 }).png().toBuffer();
  expect((await sharp(raw).stats()).channels[0]!.stdev).toBeGreaterThan(15);
  await page.keyboard.press('Tab');
  await expect(page.locator('.album-keep')).toContainText('Replace');
  await page.keyboard.press('Enter');
  await expect(confirm).toBeVisible();
  await page.locator('button[data-id="no"]').click();
  await expect(counter).toHaveText('1 / 8');

  await page.reload();
  await open();
  await page.keyboard.press('m');
  await expect(counter).toHaveText('1 / 8');
  await page.waitForTimeout(350);
  await page.keyboard.press('Tab');
  await expect(note).toContainText('In this browser');
  await page.keyboard.press('f');
  await confirm.click();
  await expect(counter).toHaveText('0 / 8');
  await expect(note).toContainText('Removed');
  await page.waitForTimeout(350);
  await page.keyboard.press('Escape');
  await expect(photo).toBeVisible();
  await page.waitForTimeout(350);
  await page.keyboard.press('Escape');
  await expect(pause).toBeVisible();
  expect(errors).toEqual([]);
});
