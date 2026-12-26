import { expect, test } from '@playwright/test';
import { boot, fakePad, padTap, state, type Api } from './helpers';

test('the title tour stays separate from the player and save across two circuits', async ({ page }) => {
  await fakePad(page);
  await page.addInitScript(() => localStorage.setItem('gta7.settings.v1', JSON.stringify({ reducedMotion: true })));
  const errors = await boot(page, '/?intro=0', { plan: 'city' });
  const name = page.locator('.title-world-caption strong');
  await expect(name).toHaveText('East Elm');
  const keys = () => page.evaluate(() => Object.keys(localStorage).sort());
  const before = await keys();
  const next = page.getByRole('button', { name: 'Next view' });
  const views = ['Hillcrest', 'Coyote Pass', 'Crown Range', 'The Narrows', 'Glass Inlet', 'Mount Kestrel', 'Downtown', 'East Elm'];
  for (let lap = 0; lap < 2; lap++) {
    for (const view of views) {
      await next.click();
      await expect(name).toHaveText(view);
      await page.waitForFunction((rain) => (window as Api).__gta7.sim.weather.overridden === (rain ? 'rain' : 'clear'), view === 'East Elm');
    }
    const stats = await page.evaluate(() => {
      const g = (window as Api).__gta7;
      return [g.sim.vehicles.length, g.sim.characters.length, g.game.renderer.cameraCtl.titleTour.elapsed];
    });
    // Departed crowds must be retired. A single circuit without streaming them out adds over 300 people.
    expect(stats[0]).toBeLessThan(200);
    expect(stats[1]).toBeLessThan(200);
    expect(stats[2]).toBe(0);
  }
  await page.keyboard.press('ArrowLeft');
  await expect(name).toHaveText('Downtown');
  await padTap(page, 15);
  await expect(name).toHaveText('East Elm');
  await page.evaluate(() => { (window as Api).__pad.axes[0] = 1; });
  await expect(name).toHaveText('Hillcrest');
  await page.waitForTimeout(780);
  await page.evaluate(() => { (window as Api).__pad.axes[0] = 0; });
  await expect(name).toHaveText('Hillcrest');
  await page.getByRole('button', { name: 'Previous view' }).click();
  await expect(name).toHaveText('East Elm');
  expect(await keys()).toEqual(before);

  // Enter still belongs to the menu after clicking an arrow. Neither the location nor the rain follows us.
  await page.keyboard.press('Enter');
  await expect.poll(async () => (await state(page)).mode).toBe('game');
  const start = await page.evaluate(() => {
    const s = (window as Api).__gta7.sim;
    return { x: s.player.pos.x, z: s.player.pos.z, wet: s.weather.state.wet, hour: s.clock.hours };
  });
  expect(Math.hypot(start.x + 21.38, start.z + 279.59)).toBeLessThan(2);
  expect(start.wet).toBe(0);
  expect(start.hour).toBeCloseTo(17, 0);
  expect(errors).toEqual([]);
});
