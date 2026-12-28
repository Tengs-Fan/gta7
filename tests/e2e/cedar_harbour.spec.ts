import { expect, test } from '@playwright/test';
import { boot, newGame, type Api } from './helpers';
import { WEST_END } from '../../src/sim/westEnd';
import { HARBOUR_FRONT, QUAY } from '../../src/world/country/downtown';
import { RIVET_Z } from '../../src/world/country/westCity';
import { PAVILION, RAVEN_BOX } from '../../src/world/country/raven';

test('save at the hotel, return on foot, then find the entire park with the mist off', async ({ page }) => {
  const errors = await boot(page, '/?intro=0', { plan: 'city' });
  await newGame(page);
  await page.evaluate(({ x, z }) => {
    const g = (window as Api).__gta7;
    g.place(x, z, Math.PI / 2);
    g.sim.populate();
  }, WEST_END);
  await page.waitForFunction(() => (window as Api).__gta7.sim.interactions.prompt()?.includes('West End Hotel'));
  await page.screenshot({ path: 'test-results/west-end-hotel.png' });
  await page.keyboard.press('KeyE', { delay: 110 });
  await page.locator('button[data-id="slot1"]').click();
  await page.waitForFunction(() => localStorage.getItem('gta7.save.slot1'));
  const lodging = await page.evaluate(() => JSON.parse(localStorage.getItem('gta7.save.slot1')!).ext.lodging);
  expect(lodging).toBe(WEST_END.id);
  await page.reload();
  await page.locator('button[data-id="continue"]').click({ timeout: 90_000 });
  await page.locator('button[data-id="slot1"]').click();
  await page.waitForFunction(() => (window as Api).__gta7?.state().mode === 'game');
  const pos = await page.evaluate(() => (window as Api).__gta7.sim.player.pos);
  expect(Math.hypot(pos.x - WEST_END.x, pos.z - WEST_END.z)).toBeCloseTo(2);
  await page.evaluate(({ x, z }) => (window as Api).__gta7.place(x, z, 0), PAVILION);
  await page.waitForTimeout(500);
  await page.keyboard.press('KeyM');
  await expect(page.locator('.map-title')).toHaveText('RAVEN HEAD');
  await page.locator('.map-mist').click();
  await expect(page.locator('.map-mist')).toHaveAttribute('aria-pressed', 'false');
  await page.waitForTimeout(300);
  await page.screenshot({ path: 'test-results/raven-overview.png' });
  // A harbour overview spans the new pier approach to the head of the
  // inlet, with 70 m below Rivet Yard for the map controls.
  const cx = (HARBOUR_FRONT + QUAY.maxX) / 2;
  const cz = (RAVEN_BOX.minZ + RIVET_Z + 70) / 2;
  for (const [spot, text] of [[PAVILION, 'You'], [WEST_END, 'West End Hotel']] as const) {
    const pt = await page.evaluate(({ x, z, cx, cz }) => {
      const b = (window as Api).__gta7.sim.world.layout.bounds;
      const k = Math.min(innerWidth / (2 * b.worldMaxX - b.landMinX - b.beachEndX),
        innerHeight / (2 * b.worldMaxZ - b.landMinZ - b.landMaxZ)) * Math.pow(1.5, 1.58);
      return { x: innerWidth / 2 + (x - cx) * k, y: innerHeight / 2 + (z - cz) * k };
    }, { x: spot.x, z: spot.z, cx, cz });
    await page.mouse.move(pt.x, pt.y);
    await expect(page.locator('.map-tip')).toContainText(text);
  }
  expect(errors).toEqual([]);
});
