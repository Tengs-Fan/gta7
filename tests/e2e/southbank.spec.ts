import { expect, test } from '@playwright/test';
import { BLUE_HOUR_OUTFIT } from '../../src/sim/outfits';
import { MARKET, SUNWARD } from '../../src/world/country/westPlaza';
import { BLUE_HOUR } from '../../src/world/country/westServices';
import { boot, newGame, type Api } from './helpers';

test('Southbank market and Blue Hour are real stops on the same walk', async ({ page }) => {
  const errors = await boot(page, '/?intro=0', { plan: 'city' });
  await newGame(page);
  const visit = async ({ x, z }: { x: number; z: number }, h: number) => page.evaluate(([x, z, h]) => {
    const g = (window as Api).__gta7;
    g.place(x, z, h);
    g.game.renderer.cameraCtl.reset(g.sim);
    g.setCamera(h, -0.08);
    g.sim.populate();
  }, [x, z, h]);
  await page.evaluate(() => {
    const g = (window as Api).__gta7;
    g.setTime(12);
    g.setClockRate(0);
    g.sim.progress.money = 250;
    g.sim.player.health = 62;
  });
  await visit(MARKET.photo, 0);
  await page.keyboard.press('KeyM');
  await expect(page.locator('.map-title')).toHaveText('SOUTHBANK');
  await page.screenshot({ path: 'test-results/southbank-mist.png' });
  await page.keyboard.press('KeyM');
  await expect(page.locator('.map-screen')).toHaveCount(0);
  await page.waitForFunction(() => !(window as Api).__gta7.game.menus.open);

  await visit(SUNWARD, Math.PI);
  await page.waitForFunction(() => (window as Api).__gta7.sim.interactions.prompt()?.includes('Sunward'));
  await page.screenshot({ path: 'test-results/southbank-market.png' });
  await page.keyboard.press('KeyE', { delay: 110 });
  await page.waitForFunction(() => (window as Api).__gta7.sim.player.health === 82);

  await visit(BLUE_HOUR, Math.PI / 2);
  await page.waitForFunction(() => (window as Api).__gta7.sim.interactions.prompt()?.includes('Blue Hour'));
  await page.keyboard.press('KeyE', { delay: 110 });
  await page.waitForFunction(shirt => (window as Api).__gta7.sim.player.appearance.shirt === shirt, BLUE_HOUR_OUTFIT.shirt);
  const receipt = await page.evaluate(() => {
    const sim = (window as Api).__gta7.sim;
    return { cash: sim.progress.money, jeans: sim.player.appearance.pants };
  });
  expect(receipt).toEqual({ cash: 250 - SUNWARD.price - BLUE_HOUR_OUTFIT.price, jeans: BLUE_HOUR_OUTFIT.pants });
  await page.screenshot({ path: 'test-results/southbank-jacket.png' });
  expect(errors).toEqual([]);
});
