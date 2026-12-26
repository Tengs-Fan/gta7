import { expect, test } from '@playwright/test';
import { FOUR_OCLOCK_ID, NOODLES, NOTICE_X } from '../../src/world/country/lanternLane';
import { CUTOFF } from '../../src/world/country/passWatch';
import { boot, newGame, type Api } from './helpers';

// Put the camera at the important stops, using the actual keys at every interaction.
// scripts/playtests/fourOClock.ts also drives the two roads continuously.
test('Jo’s notice, lookout, passenger and the free evening meal belong to one job', async ({ page }) => {
  const errors = await boot(page, '/?intro=0', { plan: 'city' });
  await newGame(page);
  const prompt = page.locator('.hud-left .prompt');
  const place = (point: { x: number; z: number }, yaw: number) => page.evaluate(({ point, yaw }) => {
    const g = (window as Api).__gta7;
    g.place(point.x, point.z, yaw);
    g.game.renderer.cameraCtl.reset(g.sim);
    g.setCamera(yaw, -0.08);
  }, { point, yaw });
  const notice = await page.evaluate(x => {
    const g = (window as Api).__gta7;
    g.setClockRate(0);
    g.setTime(19.65);
    const f = g.sim.world.eastElm.get('358:N:1').frame;
    return { x: f.x + x * f.cos + 1.48 * f.sin, z: f.z - x * f.sin + 1.48 * f.cos, heading: f.rot + Math.PI };
  }, NOTICE_X);
  await place(notice, notice.heading);
  await page.evaluate(() => (window as Api).__gta7.sim.populate());
  await expect(prompt).toContainText("The Four O'Clock Van");
  await page.keyboard.press('KeyE');
  const pass = await page.waitForFunction(() => {
    const m = (window as Api).__gta7.sim.missions.active;
    return m?.markers[0]?.label === 'Coyote Pass' ? { x: m.markers[0].x, z: m.markers[0].z } : null;
  }, null, { timeout: 45000 });
  const van = (await pass.jsonValue())!;
  await place(CUTOFF, 0);
  await expect(prompt).toContainText('cut the power');
  await page.waitForFunction(() => {
    const g = (window as Api).__gta7;
    return g.sim.missions.active.lamp && g.game.audio.nodes.live.passGenerator === 1;
  });
  await page.keyboard.press('KeyE');
  await page.waitForFunction(() => !(window as Api).__gta7.sim.missions.active.lamp);
  await page.waitForFunction(() => (window as Api).__gta7.game.audio.nodes.live.passGenerator === 0);
  await place({ x: van.x + 0.8, z: van.z + 1.7 }, Math.PI);
  await expect(prompt).toContainText('Breadbox');
  await page.keyboard.press('KeyF');
  await page.waitForFunction(() => (window as Api).__gta7.sim.missions.active.markers[0]?.label === 'Lantern Lane');
  const ride = await page.evaluate(() => {
    const s = (window as Api).__gta7.sim;
    const { x, z } = s.missions.active.markers[0];
    const passenger = s.player.vehicle.passengers[0];
    return { x, z, passenger: passenger.id, name: passenger.contact, money: s.progress.money };
  });
  expect(ride.name).toBe('kit');
  await page.screenshot({ path: 'test-results/night-tide-van.png' });
  await page.waitForFunction(() => (window as Api).__gta7.sim.player.state === 'inVehicle');
  await page.keyboard.press('KeyF');
  await page.waitForFunction(() => {
    const s = (window as Api).__gta7.sim;
    return s.player.state === 'normal' && s.missions.active.markers[0]?.label === "Kit's van";
  });
  await expect(prompt).toContainText('Breadbox');
  await page.keyboard.press('KeyF');
  await page.waitForFunction(() => {
    const s = (window as Api).__gta7.sim;
    return s.player.state === 'inVehicle' && s.missions.active.markers[0]?.label === 'Lantern Lane';
  });
  await place(ride, -Math.PI / 2);
  await page.waitForFunction(id => (window as Api).__gta7.sim.progress.hasDone(id), FOUR_OCLOCK_ID);
  await page.waitForFunction(() => !(window as Api).__gta7.sim.missions.active);
  await page.keyboard.press('KeyF');
  await page.waitForFunction(() => (window as Api).__gta7.sim.player.state === 'normal');
  await place(NOODLES.customer, NOODLES.customer.heading);
  await page.evaluate(() => { (window as Api).__gta7.sim.player.health = 49; });
  await expect(prompt).toContainText('On the house', { timeout: 45000 });
  expect(await page.evaluate(() => (window as Api).__gta7.sim.peds.elm.nightCook.id)).toBe(ride.passenger);
  await page.keyboard.press('KeyE');
  await page.waitForFunction(() => (window as Api).__gta7.sim.player.health === 89);
  expect(await page.evaluate(() => (window as Api).__gta7.sim.progress.money)).toBe(ride.money + 2000);
  await page.screenshot({ path: 'test-results/night-tide-counter.png' });
  await place(notice, notice.heading);
  expect(await page.evaluate(() => (window as Api).__gta7.sim.interactions.prompt() ?? '')).not.toContain("Four O'Clock");
  expect(errors).toEqual([]);
});
