import { expect, test } from '@playwright/test';
import { CURB_H } from '../../src/world/constants';
import { MERIDIAN, MERIDIAN_DOOR } from '../../src/world/country/meridian';
import { boot, newGame, state, type Api } from './helpers';

test('take the lift, change windows, walk out on the deck and return with the same pin', async ({ page }) => {
  const errors = await boot(page, '/?intro=0', { plan: 'city' });
  await newGame(page);
  const initialMoney = (await state(page)).money;
  const pin = { x: -4009, z: 432 };
  await page.evaluate(({ door, pin }) => {
    const g = (window as Api).__gta7;
    g.place(door.x, door.z, Math.PI);
    g.game.renderer.cameraCtl.reset(g.sim);
    g.game.hud.waypoint = pin;
  }, { door: MERIDIAN_DOOR, pin });

  await expect(page.locator('.prompt')).toContainText('ride up to Meridian Lookout');
  await page.keyboard.press('KeyE');
  for (const side of [-1, 1]) {
    if (side === 1) await page.keyboard.press('KeyV');
    await page.waitForFunction(({ x, side }) => {
      const { sim, game } = (window as Api).__gta7;
      const eye = game.renderer.cameraCtl.camera.position;
      return sim.activities.job?.kind === 'meridian' && (eye.x - x) * side > 1 && eye.y > 5;
    }, { x: MERIDIAN.x, side });
  }

  await expect(page.locator('.prompt')).toContainText('return to Pacific Way', { timeout: 45000 });
  await page.evaluate(() => (window as Api).__gta7.setCamera(Math.PI / 2, -0.1));
  await page.keyboard.down('KeyW');
  await page.waitForFunction(x => (window as Api).__gta7.sim.player.pos.x > x + 4, MERIDIAN.x);
  await page.keyboard.up('KeyW');
  const deck = await page.evaluate(() => {
    const { sim, game } = (window as Api).__gta7;
    return { y: sim.player.pos.y, eye: game.renderer.cameraCtl.camera.position.y, ground: sim.player.onGround };
  });
  expect(deck.y).toBeCloseTo(MERIDIAN.y);
  expect(deck.ground).toBe(true);
  expect(deck.eye).toBeGreaterThan(deck.y);

  await page.evaluate(() => (window as Api).__gta7.setCamera(-Math.PI / 2, -0.1));
  await page.keyboard.down('KeyW');
  await page.waitForFunction(() => (window as Api).__gta7.sim.interactions.current()?.id === 'meridian');
  await page.keyboard.up('KeyW');
  await page.keyboard.press('KeyE');
  await page.waitForFunction(() => (window as Api).__gta7.sim.activities.job?.down);
  await page.keyboard.press('KeyF');
  await expect(page.locator('.prompt')).toContainText('ride up to Meridian Lookout');
  const result = await page.evaluate(() => {
    const { sim, game } = (window as Api).__gta7;
    return { y: sim.player.pos.y, pin: game.hud.waypoint, state: sim.player.state, lock: sim.controlLock };
  });
  expect(result).toEqual({ y: CURB_H, pin, state: 'normal', lock: 0 });
  expect((await state(page)).money).toBe(initialMoney);
  expect(errors).toEqual([]);
});
