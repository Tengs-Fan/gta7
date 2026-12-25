import { expect, test } from '@playwright/test';
import { TIDEGLASS } from '../../src/world/country/inlet';
import { boot, newGame, type Api } from './helpers';

test('Inside Passage fades the outdoor bed and retires its own voices on exit, mute and pause', async ({ page }) => {
  const errors = await boot(page, '/?intro=0', { plan: 'city' });
  await newGame(page);
  const place = (dx: number) => page.evaluate(({ dx, x, z }) => {
    (window as Api).__gta7.place(x + dx, z, Math.PI / 2);
  }, { dx, ...TIDEGLASS });
  const voices = () => page.evaluate(() => {
    const { live } = (window as Api).__gta7.game.audio.liveNodes();
    return (live.tideglass ?? 0) + (live.orca ?? 0);
  });
  await place(-29);
  expect(await voices()).toBe(0);
  await place(-19);
  await expect.poll(voices).toBe(2);

  // Meter only the two currents and calls. Dialogue, traffic, alerts and the
  // sound of our own footsteps cannot make a disconnected exhibit pass.
  const meter = await page.evaluate(async () => {
    const audio = (window as Api).__gta7.game.audio;
    const room = audio.gallery.output as GainNode;
    const tap = room.context.createAnalyser();
    tap.fftSize = 4096;
    room.connect(tap);
    const samples = new Float32Array(tap.fftSize);
    let bed = 0, peak = 0;
    for (let i = 0; i < 31; i++) {
      await new Promise((resolve) => setTimeout(resolve, 45));
      tap.getFloatTimeDomainData(samples);
      let sum = 0;
      for (const s of samples) {
        peak = Math.max(peak, Math.abs(s));
        sum += s * s;
      }
      bed = Math.max(bed, Math.sqrt(sum / samples.length));
    }
    room.disconnect(tap);
    return { peak, bed, outside: audio.ambience.out.gain.value, alerts: audio.mixer.sfxLowpass.frequency.value };
  });
  expect(meter.peak).toBeLessThan(0.1);
  expect(meter.bed).toBeGreaterThan(0.001);
  expect(meter.outside).toBeCloseTo(0.10, 1);
  expect(meter.alerts).toBeGreaterThan(10000);
  await page.waitForFunction(() => (window as Api).__gta7.game.audio.liveNodes().started.orca >= 2);
  await page.keyboard.press('Escape');
  await expect(page.locator('.pause-panel')).toBeVisible();
  await expect.poll(voices).toBe(0);
  await page.waitForTimeout(350);
  await page.keyboard.press('Escape');
  await expect.poll(voices).toBe(2);

  for (const [master, effects] of [[0, 0.85], [0.8, 0]]) {
    await page.evaluate(([m, fx]) => (window as Api).__gta7.game.audio.setVolumes(m, 0, fx), [master, effects]);
    await expect.poll(voices).toBe(0);
    await page.evaluate(() => (window as Api).__gta7.game.audio.setVolumes(0.8, 0, 0.85));
    await expect.poll(voices).toBe(2);
  }
  await place(-29);
  await expect.poll(voices).toBe(0);
  await expect.poll(() => page.evaluate(() => (window as Api).__gta7.game.audio.ambience.out.gain.value)).toBeGreaterThan(0.99);
  expect(errors).toEqual([]);
});
