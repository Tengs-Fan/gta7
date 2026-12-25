import { expect, test } from '@playwright/test';
import { TIDEGLASS } from '../../src/world/country/inlet';
import { boot, newGame, shadersBuilt, type Api } from './helpers';

test('walk under the globe in rain, watch both orcas swim and return to the street', async ({ page }) => {
  const errors = await boot(page, '/?intro=0', { plan: 'city' });
  await newGame(page);
  await shadersBuilt(page);
  await page.evaluate(({ x, z }) => {
    const g = (window as Api).__gta7;
    g.godMode(true);
    g.setClockRate(0);
    g.setTime(20);
    g.setWeather('rain', { instant: true });
    const r = g.game.renderer;
    const hall = r.country.moving.getObjectByName('tideglass-hall');
    if (hall.visible) throw new Error('Hall already loaded at the east coast spawn');
    g.place(x - 33, z, Math.PI / 2);
    g.setCamera(Math.PI / 2, 0.065);
    r.cameraCtl.reset(g.sim);
    const seen = new Set();
    (window as Api).projected = seen;
    for (const name of ['Mother', 'Calf', 'tideglass-shoals', 'Tideglass • Kelp and sand']) {
      hall.getObjectByName(name).onAfterRender = () => seen.add(name);
    }
  }, TIDEGLASS);
  const walk = async (d: number, stopX: number) => {
    await page.evaluate(d => (window as Api).__gta7.setCamera(d * Math.PI / 2, 0.065), d);
    await page.keyboard.down('KeyW');
    try {
      await page.waitForFunction(([d, x]) => d * (window as Api).__gta7.sim.player.pos.x >= d * x, [d, stopX]);
    } finally {
      await page.keyboard.up('KeyW');
    }
  };
  await walk(1, TIDEGLASS.x - 18);
  await page.waitForFunction(() => (window as Api).projected.size === 4);
  const read = () => page.evaluate(() => {
    const g = (window as Api).__gta7;
    const r = g.game.renderer;
    const hall = r.country.moving.getObjectByName('tideglass-hall');
    return {
      x: r.cameraCtl.camera.position.x,
      mother: hall.getObjectByName('Mother').position.toArray(),
      calf: hall.getObjectByName('Calf').position.toArray(),
      error: r.renderer.getContext().getError(),
    };
  });
  const first = await read();
  await page.screenshot({ path: 'test-results/tideglass.png' });
  await page.waitForTimeout(450);
  const second = await read();
  expect(second.x).toBeGreaterThan(TIDEGLASS.x - TIDEGLASS.r);
  expect(second.mother).not.toEqual(first.mother);
  expect(second.calf).not.toEqual(first.calf);
  expect([first.error, second.error]).toEqual([0, 0]);
  await walk(-1, TIDEGLASS.x - 30);
  expect(errors).toEqual([]);
});
