import { expect, test, type Page } from '@playwright/test';
import { CROWN_PEAK } from '../../src/world/country/crown';
import { FLIGHT_TIME, WESTWIND } from '../../src/world/westwind';
import { boot, newGame, state, type Api } from './helpers';

function view(page: Page) {
  return page.evaluate(() => {
    const g = (window as Api).__gta7;
    const r = g.game.renderer;
    const plane = r.westwind.model.group;
    const cam = r.cameraCtl.camera;
    return {
      eye: cam.position.toArray(), direction: cam.quaternion.toArray(), fov: cam.fov, near: cam.near,
      x: plane.position.x, height: plane.position.y, onboard: r.crowd.scopeHiddenId === g.sim.player.id,
      body: g.sim.player.state, deck: g.sim.player.pos, frame: g.sim.frame,
      visible: plane.visible && r.westwind.group.visible, glError: r.renderer.getContext().getError(),
    };
  });
}

test('Westwind charges once, seats the passenger, freezes a cabin photo and lands on both piers', async ({ page }) => {
  const errors = await boot(page, '/?intro=0', { plan: 'city' });
  await newGame(page);
  const gate = async (from: number) => {
    await page.evaluate(index => {
      const g = (window as Api).__gta7;
      const { x, z } = g.sim.interactions.markers.find((m: Api) => m.kind === 'westwind' && Number(m.ref) === index);
      g.setTime(16);
      g.place(x, z, Math.PI);
      g.game.renderer.cameraCtl.reset(g.sim);
    }, from);
    await expect(page.locator('.prompt')).toContainText(from ? 'fly to Azur Pier' : 'fly to Cedar Pier');
    expect((await view(page)).visible).toBe(true);
    await page.keyboard.press('KeyE');
    await expect.poll(async () => (await view(page)).body).toBe('inFlight');
  };
  const seek = (seconds: number) => page.evaluate(t => {
    (window as Api).__gta7.sim.activities.job.elapsed = t;
  }, seconds);
  const saddle = async (from: number) => {
    await seek(from ? FLIGHT_TIME - 89 : 87);
    await expect.poll(async () => Math.abs((await view(page)).x - CROWN_PEAK.x)).toBeLessThan(130);
    const shot = await view(page);
    expect(shot.height).toBeGreaterThan(130);
    expect(shot).toMatchObject({ onboard: true, visible: true, glError: 0 });
  };
  const money = (await state(page)).money;
  await gate(0);
  expect((await state(page)).money).toBe(money - 45);
  await seek(65);
  await expect.poll(async () => (await view(page)).height).toBeGreaterThan(145);
  expect(await view(page)).toMatchObject({ onboard: true, near: 0.3, glError: 0 });
  await page.keyboard.press('KeyV');
  await expect.poll(async () => (await view(page)).near).toBeCloseTo(0.025);
  await page.keyboard.press('KeyV');
  await saddle(0);
  await page.keyboard.press('Escape');
  const take = page.locator('button[data-id="photo-mode"]');
  await expect(take).toBeVisible();
  const cabin = await view(page);
  await take.click();
  await expect(page.getByRole('button', { name: 'Orbit view' })).toBeVisible();
  // Menus suppress the opening key for the first quarter second.
  await page.waitForFunction(() => (window as Api).__gta7.game.menus.age >= 0.25);
  const photo = await view(page);
  expect(photo.eye).toEqual(cabin.eye);
  expect(photo.direction).toEqual(cabin.direction);
  expect(photo.fov).toBeCloseTo(cabin.fov);
  await page.keyboard.press('KeyV');
  await expect(page.getByRole('button', { name: 'Flight view' })).toBeVisible();
  const orbit = await view(page);
  expect(orbit.eye).not.toEqual(cabin.eye);
  expect(orbit.frame).toBe(cabin.frame);
  expect(orbit.onboard).toBe(true);
  await page.keyboard.press('Escape');
  await expect(take).toBeVisible();
  await page.waitForFunction(() => (window as Api).__gta7.game.menus.age >= 0.25);
  await page.keyboard.press('Escape');
  await expect(take).toBeHidden();
  await page.keyboard.press('KeyF');
  await expect.poll(async () => (await view(page)).body).toBe('normal');
  const arrival = await view(page);
  expect(arrival).toMatchObject({ deck: { y: WESTWIND[1].deck }, onboard: false, glError: 0 });
  expect(Math.abs(arrival.deck.x - WESTWIND[1].x)).toBeLessThan(3);
  await gate(1);
  await saddle(1);
  await seek(FLIGHT_TIME - 0.15);
  await expect.poll(async () => (await view(page)).body).toBe('normal');
  const home = await view(page);
  expect(home).toMatchObject({ deck: { y: WESTWIND[0].deck }, onboard: false, glError: 0 });
  expect(Math.abs(home.deck.x - WESTWIND[0].x)).toBeLessThan(3);
  expect((await state(page)).money).toBe(money - 90);
  expect(errors).toEqual([]);
});
