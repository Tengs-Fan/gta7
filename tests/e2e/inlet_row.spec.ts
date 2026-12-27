import { test, expect } from '@playwright/test';
import { CAPSTAN_DESK } from '../../src/sim/westEnd';
import { BOX_OFFICE, capstanDoor } from '../../src/world/country/inletRow';
import { boot, newGame, state, type Api } from './helpers';

test('pay once for both Mariner films, leave in place, then save and reload at the Capstan', async ({ page }) => {
  const errors = await boot(page, '/?intro=0', { plan: 'city' });
  await newGame(page);
  const money = (await state(page)).money;
  await page.evaluate(({ x, z }) => {
    const g = (window as Api).__gta7;
    g.place(x, z, Math.PI);
    g.game.renderer.cameraCtl.reset(g.sim);
    g.game.hud.waypoint = { x: -4009, z: 432 };
  }, BOX_OFFICE);
  await expect(page.locator('.prompt')).toContainText('double feature');
  await page.keyboard.press('KeyE');
  const screen = page.locator('.mariner');
  await expect(screen).toHaveAttribute('data-reel', '1');
  await expect(page.locator('.hud')).toBeHidden();
  const clock = () => page.evaluate(() => (window as Api).__gta7.sim.time);
  const then = await clock();
  // Let the same clock that drives the curtains run through the title.
  await page.waitForSelector('.mariner-dark');
  await page.keyboard.press('Enter');
  await expect(screen).toHaveAttribute('data-state', 'paused');
  await page.keyboard.press('KeyV');
  await expect(screen).toContainText('From seat');
  await page.keyboard.press('ArrowRight');
  await expect(screen).toHaveAttribute('data-reel', '2');
  await expect(screen).toHaveAttribute('data-state', 'playing');
  await page.evaluate(() => (window as Api).__gta7.game.menus.top.tick(35, {}));
  await expect(screen).toHaveAttribute('data-state', 'ended');
  await page.keyboard.press('Enter');
  await expect(screen).toHaveAttribute('data-reel', '1');
  expect(await clock()).toBe(then);
  await page.keyboard.press('Escape');
  await expect(screen).toHaveCount(0);
  await expect(page.locator('.hud')).toBeVisible();
  await expect(page.locator('.prompt')).toContainText('double feature');
  expect((await state(page)).money).toBe(money - BOX_OFFICE.price);
  const result = await page.evaluate(() => {
    const { renderer, hud } = (window as Api).__gta7.game;
    return { pin: hud.waypoint, error: renderer.renderer.getContext().getError() };
  });
  expect(result).toEqual({ pin: { x: -4009, z: 432 }, error: 0 });

  await page.evaluate(({ x, z }) => (window as Api).__gta7.place(x, z, -Math.PI * 0.75), CAPSTAN_DESK);
  await expect(page.locator('.prompt')).toContainText('Capstan Hotel');
  await page.keyboard.press('KeyE');
  await page.locator('button[data-id="slot1"]').click();
  await page.waitForFunction(() => localStorage.getItem('gta7.save.slot1'));
  await page.reload();
  await page.locator('button[data-id="continue"]').click({ timeout: 90000 });
  await page.locator('button[data-id="slot1"]').click();
  await page.waitForFunction(() => (window as Api).__gta7?.state().mode === 'game');
  const pos = await page.evaluate(() => (window as Api).__gta7.sim.player.pos);
  const outside = capstanDoor(3.35);
  expect(Math.hypot(pos.x - outside.x, pos.z - outside.z)).toBeLessThan(0.12);
  expect((await state(page)).money).toBe(money - BOX_OFFICE.price);
  expect(errors).toEqual([]);
});
