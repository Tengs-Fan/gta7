import { expect, test } from '@playwright/test';
import { KESTREL_SCOPE } from '../../src/world/country/kestrelTrail';
import { PLATFORMS, FIREPLACE } from '../../src/world/country/kestrelVenues';
import { LODGE } from '../../src/world/country/kestrelRoute';
import type { Vehicle } from '../../src/sim/entities';
import { boot, fakePad, newGame, padTap, type Api } from './helpers';

test('board both ways, change seats, order cocoa and bring the harbour into focus at the summit', async ({ page }) => {
  await fakePad(page);
  const errors = await boot(page, '/?intro=0', { plan: 'city' });
  await newGame(page);
  const place = async ({ x, z }: { x: number; z: number }, heading: number) => {
    await page.evaluate(({ x, z, heading }) => {
      const g = (window as Api).__gta7;
      g.place(x, z, heading);
      g.game.renderer.cameraCtl.reset(g.sim);
    }, { x, z, heading });
  };
  const held = (key: string) => page.keyboard.press(key, { delay: 90 });
  const cash = await page.evaluate(() => {
    const g = (window as Api).__gta7;
    g.setClockRate(0);
    g.setTime(16.25);
    return g.sim.progress.money;
  });

  for (const [i, station] of PLATFORMS.entries()) {
    await place(station.board, i ? 0 : Math.PI);
    await expect(page.locator('.prompt')).toContainText(i ? 'Kestrel Base' : 'Kestrel Lodge');
    await held('KeyE');
    await page.waitForFunction(() => (window as Api).__gta7.sim.activities.job?.kind === 'skyTram');
    if (i === 0) {
      await held('KeyV');
      await page.waitForFunction(() => !(window as Api).__gta7.game.renderer.cameraCtl.tram.cabin);
      await page.waitForFunction(() => (window as Api).__gta7.sim.activities.job?.t > 0.01);
      await page.screenshot({ path: 'test-results/kestrel-tram.png' });
      await held('KeyV');
      await page.waitForFunction(() => (window as Api).__gta7.game.renderer.cameraCtl.tram.cabin);
    }
    await held('KeyF');
    await page.waitForFunction(() => (window as Api).__gta7.sim.player.state === 'normal');
    const dest = PLATFORMS[1 - i]!;
    const p = await page.evaluate(() => (window as Api).__gta7.sim.player.pos);
    expect(Math.hypot(p.x - dest.exit.x, p.y - dest.y, p.z - dest.exit.z)).toBeLessThan(0.5);
  }

  await place({ x: LODGE.x - 1.6, z: LODGE.z }, -Math.PI / 2);
  await page.evaluate(() => { (window as Api).__gta7.sim.player.health = 42; });
  await expect(page.locator('.prompt')).toContainText('order hot chocolate');
  await held('KeyE');
  await expect(page.locator('.prompt')).toContainText('ask June', { timeout: 9000 });
  expect(await page.evaluate(() => {
    const { player, progress } = (window as Api).__gta7.sim;
    return { healthy: player.health === player.maxHealth, money: progress.money };
  })).toEqual({ healthy: true, money: cash });
  await page.screenshot({ path: 'test-results/kestrel-counter.png' });
  await place(FIREPLACE, Math.PI);
  await expect(page.locator('.prompt')).toContainText('trail tip');

  await place({ x: -2767, z: -944.5 }, -1.78);
  await page.keyboard.down('KeyW');
  await page.waitForFunction(() => (window as Api).__gta7.sim.player.pos.x < -2773);
  await page.keyboard.up('KeyW');
  const trail = await page.evaluate(() => {
    const mesh = (window as Api).__gta7.game.renderer.country.tracks.mesh;
    return { drawn: mesh.visible && mesh.geometry.drawRange.count > 0, gl: (window as Api).__gta7.game.renderer.renderer.getContext().getError() };
  });
  expect(trail).toEqual({ drawn: true, gl: 0 });

  await place({ x: KESTREL_SCOPE.x, z: KESTREL_SCOPE.z - 1.06 }, KESTREL_SCOPE.heading);
  await expect(page.locator('.prompt')).toContainText('summit telescope');
  await held('KeyE');
  const lens = page.locator('.lookout-overlay');
  await expect(lens).toBeVisible();
  await expect(page.locator('.hud')).toBeHidden();
  await expect(lens.locator('.bearing')).toContainText('172° S');
  await held('KeyV');
  await expect(lens.locator('.sight-name')).toContainText('Kestrel Bridge');
  await padTap(page, 11); // right stick
  await expect(lens.locator('.sight-name')).toContainText('Cedar Harbour');
  await expect(lens.locator('.power')).toHaveText('6×');
  await page.evaluate(() => (window as Api).__gta7.setWeather('storm', { instant: true }));
  await expect(lens.locator('.sight-name')).toContainText('Low visibility');
  await page.evaluate(() => (window as Api).__gta7.setWeather('clear', { instant: true }));
  await expect(lens.locator('.sight-name')).toContainText('1091 m');
  await padTap(page, 5);
  await expect(lens.locator('.power')).toHaveText('9×');
  for (let i = 0; i < 3; i++) await held('Equal');
  await expect(lens.locator('.power')).toHaveText('18×');
  await held('Minus');
  await expect(lens.locator('.power')).toHaveText('13×');
  await held('KeyM');
  await expect(page.locator('.map-title')).toBeVisible();
  await expect(lens).toBeHidden();
  await page.waitForFunction(() => (window as Api).__gta7.game.menus.age >= 0.25);
  await held('KeyM');
  await expect(lens).toBeVisible();
  await expect(lens.locator('.power')).toHaveText('13×');
  await held('KeyV');
  await expect(lens.locator('.sight-name')).toContainText('Kestrel Lodge');
  await page.screenshot({ path: 'test-results/kestrel-lookout.png' });
  await held('KeyE');
  await expect(lens).toBeHidden();
  await expect(page.locator('.hud')).toBeVisible();
  expect(errors).toEqual([]);
});

test('the red Viper at Kestrel Base can enter Beat the Tram straight from its parking spot', async ({ page }) => {
  const errors = await boot(page, '/?intro=0', { plan: 'city' });
  await newGame(page);
  // Approach over the bridge so the station bike comes into range before we walk up.
  await page.evaluate(() => {
    const g = (window as Api).__gta7;
    g.place(-2712, -523, Math.PI);
    g.game.renderer.cameraCtl.reset(g.sim);
  });
  await page.waitForFunction(() => (window as Api).__gta7.sim.vehicles.some((v: Vehicle) =>
    v.kind === 'sportbike' && Math.hypot(v.pos.x + 2701.2, v.pos.z + 660) < 2));
  await page.evaluate(() => {
    const g = (window as Api).__gta7;
    g.place(-2702.68, -659.4, 2.62);
    g.game.renderer.cameraCtl.reset(g.sim);
  });
  await expect(page.locator('.prompt')).toContainText('Viper 600');
  await page.keyboard.press('KeyF', { delay: 90 });
  await page.waitForFunction(() => (window as Api).__gta7.sim.player.vehicle?.kind === 'sportbike');
  await expect(page.locator('.prompt')).toContainText('race the Sky Tram');
  await page.keyboard.press('KeyT', { delay: 90 });
  await page.waitForFunction(() => (window as Api).__gta7.sim.activities.job?.kind === 'tramRun');
  expect(await page.evaluate(() => (window as Api).__gta7.sim.activities.job.stage)).toBe('approach');
  await page.keyboard.down('KeyW');
  await page.waitForFunction(() => (window as Api).__gta7.sim.player.vehicle.pos.z > -647.65);
  await page.keyboard.up('KeyW');
  await page.keyboard.down('KeyS');
  await page.waitForFunction(() => (window as Api).__gta7.sim.activities.job.stage === 'countdown');
  await page.keyboard.up('KeyS');
  await page.screenshot({ path: 'test-results/kestrel-run.png' });
  expect(errors).toEqual([]);
});
