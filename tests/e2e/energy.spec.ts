import { expect, test } from '@playwright/test';
import { CORDAGE_STATION, ENERGY_STATIONS } from '../../src/world/energy';
import { boot, fakePad, newGame, padTap, type Api } from './helpers';

test('a fresh E fills the tank, D-pad up charges an EV, and a held horn spends nothing', async ({ page }, info) => {
  await fakePad(page);
  const errors = await boot(page, '/?intro=0', { plan: 'city' });
  await newGame(page);
  const station = ENERGY_STATIONS.find(s => s.id === 'grits')!;
  const meter = page.getByRole('meter');
  const prompt = page.locator('.hud .prompt');
  const read = () => page.evaluate(() => {
    const sim = (window as Api).__gta7.sim;
    const v = sim.player.vehicle;
    return { energy: v.energy, money: sim.progress.money, horn: v.horn };
  });
  await page.evaluate(() => {
    const g = (window as Api).__gta7;
    g.spawnVehicle('sedan', true);
    const v = g.sim.player.vehicle;
    v.isElectric = false;
    v.energy = 0.1;
    g.sim.progress.money = 100;
  });
  await expect(meter).toHaveAccessibleName('Fuel');
  await expect(meter).toHaveAttribute('aria-valuenow', '10');
  await page.keyboard.down('KeyE');
  await expect.poll(async () => (await read()).horn).toBe(true);
  await page.evaluate(({ x, z }) => {
    const g = (window as Api).__gta7;
    g.place(x, z, Math.PI);
    g.game.renderer.cameraCtl.reset(g.sim);
  }, station);
  await expect(prompt).toContainText('refuel');
  await expect(prompt).toContainText('$47');
  await expect(page.locator('.toasts .show').filter({ hasText: 'Low fuel' })).toHaveCount(0);
  await page.keyboard.up('KeyE');
  await expect.poll(read).toEqual({ energy: 0.1, money: 100, horn: false });
  await page.screenshot({ path: info.outputPath('fuel.png') });
  await page.keyboard.down('KeyE');
  await expect.poll(read).toEqual({ energy: 1, money: 53, horn: false });
  await expect(prompt).toContainText('Tank full');
  await expect(page.locator('.toasts .show').filter({ hasText: 'Low fuel' })).toHaveCount(0);
  await page.keyboard.up('KeyE');
  await page.keyboard.down('KeyH');
  await expect.poll(async () => (await read()).horn).toBe(true);
  await page.keyboard.up('KeyH');

  await page.evaluate(({ x, z, yaw }) => {
    const g = (window as Api).__gta7;
    g.spawnVehicle('compact', true);
    const v = g.sim.player.vehicle;
    v.isElectric = true;
    v.energy = 0.25;
    g.place(x, z, yaw);
    g.game.renderer.cameraCtl.reset(g.sim);
  }, CORDAGE_STATION);
  await expect(meter).toHaveAccessibleName('Battery');
  await expect(page.locator('.transmission b')).toHaveText('D');
  await expect(prompt).toContainText('charge');
  await expect(prompt).toContainText('$21');
  await page.screenshot({ path: info.outputPath('charge.png') });
  await padTap(page, 12);
  await expect.poll(read).toEqual({ energy: 1, money: 32, horn: false });
  await expect(prompt).toContainText('Battery full');
  await expect(meter).toHaveAttribute('aria-valuenow', '100');
  await page.keyboard.press('KeyV');
  await page.waitForFunction(() => (window as Api).__gta7.game.renderer.cameraCtl.zoomLevel === 1);
  await page.keyboard.press('KeyV');
  await page.waitForFunction(() => (window as Api).__gta7.game.renderer.cameraCtl.atWheel?.kind === 'compact');
  await page.screenshot({ path: info.outputPath('electric-dash.png') });
  // Once away from the pumps the display gives the driver's own gauges
  // the space back, but the reserve warning can still bring it up.
  await page.evaluate(({ x, z }) => (window as Api).__gta7.place(x, z + 22), CORDAGE_STATION);
  await expect(meter).not.toBeVisible({ timeout: 15_000 });
  await page.keyboard.press('Escape');
  await expect(page.locator('.pause-panel .panel-eyebrow')).toContainText('BATTERY 100% · 93 km');
  await page.locator('.pause-panel button').filter({ hasText: 'RESUME' }).click();
  await expect(page.locator('.pause-panel')).toHaveCount(0);
  await page.evaluate(() => { (window as Api).__gta7.sim.player.vehicle.energy = 0; });
  await expect(meter).toHaveAttribute('aria-valuenow', '0');
  await expect(page.locator('.toasts')).toContainText('Reserve power');
  expect(errors).toEqual([]);
});
