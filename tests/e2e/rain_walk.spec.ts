import { expect, test } from '@playwright/test';
import { boot, newGame, shadersBuilt, type Api } from './helpers';

test('East Elm walkers lift, shelter under and fold their umbrellas as a shower passes', async ({ page }) => {
  const errors = await boot(page, '/?intro=0', { plan: 'city' });
  await newGame(page);
  await page.evaluate(() => {
    const g = (window as Api).__gta7;
    const s = g.sim;
    g.setClockRate(0);
    g.setTime(14);
    g.place(221, -166, 0);
    g.game.renderer.cameraCtl.reset(s);
    g.setCamera(0, -0.045);
    // A row of ordinary civilians in view in front of the bookshop. They choose what to carry as usual.
    s.ambient = false;
    for (let i = 0; i < 15; i++) {
      const c = s.spawnCharacter('civilian', 217 + 2 * (i % 5), -161 + 2 * Math.floor(i / 5));
      c.heading = Math.PI;
    }
  });
  await shadersBuilt(page);
  const counts = () => page.evaluate(() => {
    const g = (window as Api).__gta7, r = g.game.renderer, mesh = r.crowd.canopies;
    const shape = mesh.geometry.getAttribute('instanceShape').array.slice(0, mesh.count);
    return {
      raised: mesh.count,
      runoff: r.rain.mesh.getObjectByName('elm-runoff').visible,
      open: shape.filter((k: number) => k > 0.98).length,
      shelter: r.rain.uniforms.uCanopyCount.value,
      gl: r.renderer.getContext().getError(),
    };
  });
  expect(await counts()).toMatchObject({ raised: 0, runoff: false });
  await page.keyboard.type('raindance', { delay: 60 });
  await page.waitForFunction(() => (window as Api).__gta7.sim.weather.state.rain > 0.98);
  const wet = await counts();
  expect(wet.open).toBeGreaterThan(1);
  expect(wet.shelter).toBeGreaterThan(1);
  expect(wet.gl).toBe(0);
  expect(wet.runoff).toBe(true);
  await page.screenshot({ path: 'test-results/rain-walk.png' });
  await page.evaluate(() => (window as Api).__gta7.setWeather('clear', { instant: true }));
  await expect.poll(async () => (await counts()).raised).toBe(0);
  expect((await counts()).runoff).toBe(false);
  expect(errors).toEqual([]);
});
