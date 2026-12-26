import { expect, test } from '@playwright/test';
import { DOWNHILL_START } from '../../src/sim/activities/highline';
import { crownPoint } from '../../src/world/country/crownRoute';
import { HIGHLINE_BIKE } from '../../src/world/country/highline';
import { boot, newGame, type Api } from './helpers';

test('a rider can pick up the Highline bike, start at the line and cancel without a reward', async ({ page }) => {
  const errors = await boot(page, '/?intro=0', { plan: 'city' });
  await newGame(page);
  const before = await page.evaluate(({ x, z, heading }) => {
    const g = (window as Api).__gta7;
    g.place(x, z, heading);
    g.setClockRate(0);
    g.setTime(16.7);
    g.game.renderer.cameraCtl.reset(g.sim);
    return g.sim.progress.money;
  }, crownPoint(150));

  // Approach from the Narrows so the real depot system can stock the bike out of sight.
  await page.waitForFunction(({ x, z }) => (window as Api).__gta7.sim.vehicles.some(
    (v: { kind: string; pos: { x: number; z: number } }) => v.kind === 'sportbike' && Math.hypot(v.pos.x - x, v.pos.z - z) < 1,
  ), HIGHLINE_BIKE);
  await page.evaluate(({ x, z, heading }) => {
    const g = (window as Api).__gta7;
    g.place(x + Math.cos(heading) * 1.17, z - Math.sin(heading) * 1.17, heading);
    g.game.renderer.cameraCtl.reset(g.sim);
  }, HIGHLINE_BIKE);
  const prompt = page.locator('.prompt');
  await expect(prompt).toContainText('Viper 600');
  const tap = (code: string) => page.keyboard.press(code, { delay: 105 });
  await tap('KeyF');
  await expect(prompt).toContainText('Highline Downhill');
  await tap('KeyT');
  await page.waitForFunction(() => (window as Api).__gta7.sim.activities.job?.stage === 'approach');
  await page.evaluate(({ x, z, heading }) => {
    const g = (window as Api).__gta7;
    g.place(x, z, heading);
    g.game.renderer.cameraCtl.reset(g.sim);
  }, DOWNHILL_START);
  await page.waitForFunction(() => (window as Api).__gta7.sim.activities.job?.stage === 'countdown');
  await page.screenshot({ path: 'test-results/highline-countdown.png' });
  await page.waitForFunction(() => (window as Api).__gta7.sim.activities.job?.stage === 'racing');
  await expect(page.locator('body')).toContainText('Opening right');
  await tap('KeyT');
  await page.waitForFunction(() => !(window as Api).__gta7.sim.activities.busy);
  const result = await page.evaluate(() => {
    const g = (window as Api).__gta7;
    return { cash: g.sim.progress.money, bike: g.sim.player.vehicle?.kind, gl: g.game.renderer.renderer.getContext().getError() };
  });
  expect(result).toEqual({ cash: before, bike: 'sportbike', gl: 0 });
  expect(errors).toEqual([]);
});
