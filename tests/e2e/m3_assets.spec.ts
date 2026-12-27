import { expect, test, type Page } from '@playwright/test';
import { boot, newGame, type Api } from './helpers';

// Mission 3 asset library in the browser: every active manifest entry loads from a relative URL with HTTP 200; a failed prop
// model, car model and texture fall back to the procedural forms of their own families only, each with one warning,
// and the game stays playable.

/** The console's own network line for a request the test fails on purpose, and the library's one warning per id. */
const EXPECTED_FAILURE = /Failed to load resource|GTA7 assets: \S+ failed/;

async function play(page: Page): Promise<void> {
  await page.keyboard.down('KeyW');
  await page.waitForTimeout(3000);
  await page.keyboard.up('KeyW');
  await page.evaluate(() => (window as Api).__gta7.spawnVehicle('police', true));
  await page.keyboard.down('KeyW');
  await page.waitForTimeout(4000);
  await page.keyboard.up('KeyW');
}

test.describe('m3 asset library', () => {
  test('every active asset loads with HTTP 200 from a relative URL', async ({ page }) => {
    const bad: string[] = [];
    let requests = 0;
    let people = 0;
    let landmarks = 0;
    page.on('response', (r) => {
      const path = new URL(r.url()).pathname;
      if (!/\.(glb|webp|hdr)$/.test(path)) return;
      // (The people are the crowd's own, loaded by assets/people.ts: they go on arriving behind the title screen.)
      if (/\/([a-z]+_)?(fe)?male_([a-z]+_)?\d+-[^/]*\.glb$/.test(path)) people++;
      // (The city's landmarks have a loader of their own too: render/city/sightView.ts.)
      else if (/\/(castle|dome|flatiron|hall|market|tower)-[^/]*\.glb$/.test(path)) landmarks++;
      else requests++;
      if (r.status() !== 200 || !path.startsWith('/assets/')) bad.push(`${r.status()} ${path}`);
    });
    page.on('requestfailed', (r) => bad.push(`failed ${r.url()}`));
    const errors = await boot(page);
    const report = await page.evaluate(() => (window as Api).__gta7.ext.assets.report());
    console.log(`[m3-assets] manifest ${report.manifest} loaded ${report.loaded} requests ${requests} bytes ${report.bytes} ms ${Math.round(report.ms)}`);
    expect(report.manifestFailed).toBe(false);
    expect(report.timedOut).toBe(false);
    expect(report.failed).toEqual([]);
    expect(report.loaded).toBe(report.manifest);
    expect(requests).toBe(report.manifest);
    expect(landmarks).toBe(await page.evaluate(() => (window as Api).__gta7.sim.world.layout.sights.length));
    expect(people).toBeGreaterThanOrEqual(13);
    expect(bad).toEqual([]);
    await newGame(page);
    await play(page);
    expect(errors).toEqual([]);
  });

  test('a player on a slow link can leave a download and keep the cars already loaded', async ({ page }) => {
    // Leave just the sky streaming while the other assets finish.
    await page.addInitScript(() => {
      const fetchFile = window.fetch;
      window.fetch = (input, options) => {
        if (!String(input).endsWith('.hdr')) return fetchFile(input, options);
        return Promise.resolve(new Response(new ReadableStream({
          start(stream) {
            const pulse = setInterval(() => stream.enqueue(new Uint8Array(100)), 500);
            options?.signal?.addEventListener('abort', () => {
              clearInterval(pulse);
              stream.close();
            });
          },
        })));
      };
    });
    const ready = boot(page);
    const skip = page.getByRole('button', { name: 'Start with reduced detail' });
    await expect(skip).toBeVisible({ timeout: 45_000 });
    await expect(page.getByRole('progressbar')).toHaveAttribute('aria-valuenow', /^[1-9]\d?$/);
    await skip.press('Enter');
    expect(await ready).toEqual([]);
    const status = await page.evaluate(() => {
      const lib = (window as Api).__gta7.ext.assets;
      return { ...lib.report(), cars: lib.ids().filter((id: string) => id.startsWith('veh.car.')).length };
    });
    expect(status).toMatchObject({ skipped: true, failed: ['env.sky'], timedOut: false, cars: 15 });
    await expect(skip).toHaveCount(0);
    await newGame(page);
    await page.evaluate(() => (window as Api).__gta7.spawnVehicle('sports', true));
    expect(await page.evaluate(() => (window as Api).__gta7.state().mode)).toBe('game');
  });

  test('a failed prop model, car model and texture fall back alone, with one warning each', async ({ page }) => {
    let texture = '';
    await page.route(/\/assets\/(street_hydrant|car_police)-[^/]*\.glb$/, (r) => r.abort());
    await page.route(/\/assets\/[^/]*\.webp$/, (r) => {
      if (texture) return r.continue();
      texture = new URL(r.request().url()).pathname;
      return r.abort();
    });
    const warnings: string[] = [];
    page.on('console', (m) => {
      if (m.type() === 'warning') warnings.push(m.text());
    });
    const errors = await boot(page);
    const report = await page.evaluate(() => (window as Api).__gta7.ext.assets.report());
    const failed = [...report.failed].sort();
    console.log(`[m3-assets] aborted street_hydrant, car_police and ${texture}: failed ${failed.join(', ')}; loaded ${report.loaded} of ${report.manifest}`);
    expect(failed).toHaveLength(3);
    expect(failed).toEqual(expect.arrayContaining(['street.hydrant', 'veh.car.police']));
    expect(failed.filter((id) => id.startsWith('tex.'))).toHaveLength(1);
    expect(report.loaded).toBe(report.manifest - 3);
    for (const id of failed) expect(warnings.filter((w) => w.includes(`GTA7 assets: ${id} failed`)), id).toHaveLength(1);
    await newGame(page);
    await play(page);
    const after = await page.evaluate(() => {
      const g = (window as Api).__gta7;
      const list = g.ext.assets.list() as Array<{ id: string; loaded: boolean }>;
      return {
        frames: g.state().frames,
        mode: g.state().mode,
        police: list.find((e) => e.id === 'veh.car.police')?.loaded,
        taxi: list.find((e) => e.id === 'veh.car.sedan')?.loaded,
        pixels: g.samplePixels(),
      };
    });
    expect(after.mode).toBe('game');
    expect(after.police).toBe(false);
    expect(after.taxi).toBe(true);
    expect(after.pixels.colors).toBeGreaterThan(6);
    expect(errors.filter((e) => !EXPECTED_FAILURE.test(e))).toEqual([]);
  });
});
