import { expect, test } from '@playwright/test';
import { boot, newGame, state, type Api } from './helpers';

/** Starts a mission from its contact marker with real input (E). */
async function startAtMarker(page: import('@playwright/test').Page, id: string): Promise<void> {
  await page.evaluate((mid) => {
    const g = (window as Api).__gta7;
    const m = g.sim.interactions.markers.find((x: Api) => x.kind === 'mission' && x.ref === mid);
    g.place(m.x, m.z);
  }, id);
  await page.waitForTimeout(300);
  await page.keyboard.press('KeyE');
  await page.waitForFunction((mid) => (window as Api).__gta7.state().mission === mid, id, { timeout: 5000 });
}

test.describe('GTA 7 story missions in the browser', () => {
  test('Hot Delivery: collect the package and beat the timer', async ({ page }) => {
    const errors = await boot(page);
    await newGame(page);
    await page.evaluate(() => {
      const g = (window as Api).__gta7;
      g.godMode(true);
      g.markDone('wheels');
    });
    await startAtMarker(page, 'delivery');
    await page.waitForFunction(() => (window as Api).__gta7.state().objective === 'Collect the package', null, { timeout: 25_000 });
    const money0 = (await state(page)).money;
    await page.evaluate(() => {
      const g = (window as Api).__gta7;
      const m = g.sim.missions.active.markers[0];
      g.place(m.x, m.z);
    });
    await page.waitForFunction(() => String((window as Api).__gta7.state().objective).startsWith('Deliver'), null, { timeout: 5000 });
    await expect(page.locator('.status')).toContainText('DELIVERY');
    await page.evaluate(() => {
      const g = (window as Api).__gta7;
      const m = g.sim.missions.active.markers[0];
      g.place(m.x, m.z);
    });
    await expect(page.locator('.big')).toContainText('MISSION PASSED', { timeout: 15_000 });
    await page.waitForFunction(() => (window as Api).__gta7.state().mission === null, null, { timeout: 15_000 });
    expect((await state(page)).money).toBe(money0 + 1200);
    expect(errors).toEqual([]);
  });

  test('The Big Score: rob the bank, escape to the marina', async ({ page }) => {
    test.setTimeout(240_000);
    const errors = await boot(page);
    await newGame(page);
    await page.evaluate(() => {
      const g = (window as Api).__gta7;
      g.godMode(true);
      g.sim.missions.noBust = true;
      g.markDone('wheels', 'delivery', 'repo', 'loose_lips', 'heatwave');
    });
    await startAtMarker(page, 'big_score');
    await page.waitForFunction(() => (window as Api).__gta7.state().objective === 'Go to the First Azura Bank', null, { timeout: 25_000 });
    // Into the hall, a gun on the guard, the manager's key, the money: put where he is to be, as the job asks for it.
    await page.evaluate(() => {
      const g = (window as Api).__gta7;
      const s = g.sim.world.places.bank.at(20.65, 4);
      g.place(s.x, s.z);
      g.sim.player.inventory.current = 'rifle';
    });
    await page.waitForFunction(() => (window as Api).__gta7.state().objective === 'Draw a gun and point it at somebody', null, { timeout: 10_000 });
    await page.mouse.move(600, 360);
    await page.mouse.down({ button: 'right' });
    await page.waitForFunction(() => (window as Api).__gta7.state().objective === 'Get the manager to open the vault', null, { timeout: 10_000 });
    await page.mouse.up({ button: 'right' });
    await page.evaluate(() => {
      const g = (window as Api).__gta7;
      const s = g.sim.world.places.bank.clerk;
      g.place(s.x, s.z + 1.5);
    });
    await page.waitForFunction(() => String((window as Api).__gta7.state().objective).startsWith('Keep your gun on the hall'), null, { timeout: 60_000 });
    await expect(page.locator('.status')).toContainText('VAULT');
    await page.waitForFunction(() => {
      const g = (window as Api).__gta7;
      const money = g.sim.missions.active.markers.find((m: { label: string }) => m.label === 'Money');
      const p = g.sim.player;
      if (money && p.state === 'normal' && Math.hypot(p.pos.x - money.x, p.pos.z - money.z) > 1.2) g.place(money.x, money.z);
      return String(g.state().objective).startsWith('Out by the back door');
    }, null, { timeout: 90_000, polling: 500 });
    expect((await state(page)).wanted).toBeGreaterThanOrEqual(3);
    await page.evaluate(() => {
      const g = (window as Api).__gta7;
      const car = g.sim.missions.active.vehicles[0];
      if (g.sim.player.vehicle) g.sim.playerCtl.ejectPlayer(true);
      g.sim.seat(g.sim.player, car, 0);
    });
    await page.waitForFunction(() => (window as Api).__gta7.state().objective === 'Escape to the Marina', null, { timeout: 5000 });
    const money0 = (await state(page)).money;
    await page.evaluate(() => {
      const g = (window as Api).__gta7;
      const m = g.poi('marina');
      g.place(m.x - 3, m.z);
    });
    await expect(page.locator('.big')).toContainText('MISSION PASSED', { timeout: 20_000 });
    await page.waitForFunction(() => (window as Api).__gta7.state().mission === null, null, { timeout: 20_000 });
    const s = await state(page);
    expect(s.money).toBe(money0 + 25000);
    expect(s.wanted).toBe(0);
    expect(s.missionsDone).toContain('big_score');
    expect(errors).toEqual([]);
  });
});
