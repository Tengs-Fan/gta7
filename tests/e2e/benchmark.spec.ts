import { expect, test } from '@playwright/test';
import { boot, type Api } from './helpers';

test('the High test runs as a guest and leaves the player profile untouched on Escape', async ({ page }) => {
  const entries = {
    'gta7.settings.v1': JSON.stringify({ quality: 'low', fpsCap: 30, resolutionScale: 0.75 }),
    'gta7.chart.v2.lakefront': JSON.stringify([{ x: -3590, z: 115 }]),
    'gta7.chart.v1.lakefront': JSON.stringify([{ x: 52, z: -300 }]),
    'gta7.save.v1': 'unchanged',
  };
  await page.addInitScript(saved => {
    for (const [key, value] of Object.entries(saved)) localStorage.setItem(key, value);
  }, entries);
  const errors = await boot(page, '/?benchmark=high', { plan: 'city', weather: null });
  const panel = page.locator('.benchmark');
  await expect(panel).toContainText('31 scenes in about 4 minutes');
  await expect(panel).toContainText('East Elm and Cedar Narrows');
  const manifest = await page.evaluate(() => (window as Api).__gta7.ext.assets.report().manifest);
  expect(manifest).toBeGreaterThan(0);
  await expect(panel.locator('.bench-machine')).toContainText(`${manifest} assets loaded`);
  await expect(panel.locator('.bench-machine')).not.toContainText('Reduced detail');
  const software = await page.evaluate(() => (window as Api).__gta7.game.renderer.software);
  if (software) {
    await expect(panel).toHaveAttribute('data-state', 'unsupported');
    await expect(panel.locator('[data-go]')).toBeDisabled();
  } else {
    await expect(panel).toHaveAttribute('data-state', 'ready');
    await panel.getByRole('button', { name: 'Start test' }).click();
    await expect(panel.locator('strong')).toHaveText('Hillcrest at dusk');
    await expect(panel.locator('output')).toHaveText(/FPS/, { timeout: 10_000 });
    const testSettings = await page.evaluate(() => (window as Api).__gta7.game.settings);
    expect(testSettings).toMatchObject({ quality: 'high', resolutionScale: 1, fpsCap: 0 });
    await page.keyboard.press('Escape');
    await expect(panel).toHaveAttribute('data-state', 'stopped');
    await expect(panel).toContainText('A full run takes about 4 minutes.');
    await expect(panel.getByRole('button', { name: 'Run again' })).toBeVisible();
  }
  expect(await page.evaluate(() => ({ ...localStorage }))).toEqual(entries);
  expect(errors).toEqual([]);
});
