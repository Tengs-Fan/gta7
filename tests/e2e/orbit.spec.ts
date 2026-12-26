import { expect, test } from '@playwright/test';
import { ORBIT_SETS } from '../../src/sim/orbitSets';
import { boot, newGame, type Api } from './helpers';

test('enter Club Orbit through the street door, answer Lenny and see the audience applaud', async ({ page }) => {
  const errors = await boot(page, '/?intro=0', { plan: 'city' });
  await newGame(page);
  await page.evaluate(() => {
    const g = (window as Api).__gta7;
    g.setTime(14);
    g.setClockRate(0);
    const f = g.sim.world.orbit;
    const yaw = f.rot - Math.PI;
    g.place(f.x + f.cos * 2.36 + f.sin * 1.45, f.z + f.cos * 1.45 - f.sin * 2.36, yaw);
    g.game.renderer.cameraCtl.reset(g.sim);
    g.setCamera(yaw, -0.055);
    g.sim.populate();
    g.heard = [];
    g.sim.events.on('subtitle', (e: Api) => g.heard.push(e.text));
  });
  const prompt = page.locator('.hud-left .prompt');
  await expect(prompt).toContainText('wait until 8 PM');
  await page.keyboard.press('KeyE');
  await expect(prompt).toContainText('Open mic inside');
  await page.keyboard.down('KeyW');
  await page.waitForFunction(() => {
    const g = (window as Api).__gta7;
    const f = g.sim.world.orbit, p = g.sim.player.pos;
    return f.sin * (p.x - f.x) + f.cos * (p.z - f.z) < -5.4;
  });
  await page.keyboard.up('KeyW');
  await expect(prompt).toContainText('raise your hand', { timeout: 45_000 });
  expect(await page.evaluate(() => {
    const g = (window as Api).__gta7;
    const people = g.sim.characters.filter((c: Api) => c.comic !== undefined);
    return [g.game.renderer.city.orbit.visible, people.length, g.heard.at(-1)];
  })).toEqual([true, 3, ORBIT_SETS[0].question]);
  await page.keyboard.press('KeyE');
  await page.waitForFunction(() => {
    const t = (window as Api).__gta7.sim.player.hailTimer;
    return t > 0 && t < 1.15;
  });
  await page.screenshot({ path: 'test-results/orbit-hand.png' });
  await page.waitForFunction(() => (window as Api).__gta7.sim.characters.some((c: Api) => c.ovation?.finale), null, { timeout: 45_000 });
  await expect(prompt).toContainText('Mae Bell');
  const speech = ORBIT_SETS[0];
  expect(await page.evaluate(() => (window as Api).__gta7.heard)).toEqual([...speech.opener, speech.question, ...speech.yes, ...speech.closer]);
  expect(await page.evaluate(() => (window as Api).__gta7.game.renderer.renderer.getContext().getError())).toBe(0);
  expect(errors).toEqual([]);
});
