import { expect, test } from '@playwright/test';
import { FERRY_BELL, FERRY_SLIP } from '../../src/world/country/southCove';
import { boot, newGame, type Api } from './helpers';

test('South Cove holds the crossing in view and lets you step back from the rail', async ({ page }) => {
  const errors = await boot(page, '/?intro=0', { plan: 'city' });
  await newGame(page);
  const prompt = page.locator('.hud-left .prompt');
  await page.evaluate(({ x, z }) => {
    const g = (window as Api).__gta7;
    g.setClockRate(0);
    g.setTime(14.25);
    g.place(x, z - 1.05, 0);
    g.game.renderer.cameraCtl.reset(g.sim);
    g.setCamera(0, -0.08);
    g.sim.populate();
  }, FERRY_BELL);
  await expect(prompt).toContainText('7:50 PM');
  await page.keyboard.press('KeyE');
  await page.waitForFunction(() => {
    const g = (window as Api).__gta7;
    const bell = g.game.renderer.scene.getObjectByName('juniper-bell');
    return g.sim.clock.label() === '19:50' && bell.visible && Math.abs(bell.rotation.x) > 0.025;
  });
  await page.waitForFunction(() => !(window as Api).__gta7.sim.controlLock);
  await page.evaluate(({ x, gateZ }) => {
    const g = (window as Api).__gta7;
    g.place(x, gateZ - 1.2, 0);
    g.game.renderer.cameraCtl.reset(g.sim);
    g.setCamera(0, -0.08);
  }, FERRY_SLIP);
  await expect(prompt).toContainText('watch the crossing');
  await page.keyboard.press('KeyE');
  await expect(prompt).toContainText('step back');
  const first = await page.waitForFunction(() => {
    const g = (window as Api).__gta7;
    const r = g.game.renderer;
    const ship = r.scene.getObjectByName('mv-juniper');
    if (!ship.visible || ship.children.some((m: Api) => m.material.opacity < 0.9)) return;
    return { x: ship.position.x, fov: r.cameraCtl.camera.fov };
  });
  const { x, fov } = (await first.jsonValue())!;
  await page.waitForFunction(from => (window as Api).__gta7.game.renderer.scene.getObjectByName('mv-juniper').position.x < from - 2, x);
  await page.keyboard.press('KeyE');
  await expect(prompt).toContainText('watch the crossing');
  await page.waitForFunction(lens => {
    const g = (window as Api).__gta7;
    return !g.sim.interactions.watchingFerry && g.game.renderer.cameraCtl.camera.fov > lens + 5;
  }, fov);
  expect(errors).toEqual([]);
});
