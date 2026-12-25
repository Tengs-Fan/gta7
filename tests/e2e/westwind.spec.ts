import { expect, test, type Page } from '@playwright/test';
import { AIR_FARE, boardingPoint } from '../../src/sim/activities/westwind';
import { boot, newGame, state, type Api } from './helpers';

function view(page: Page) {
  return page.evaluate(() => {
    const g = (window as Api).__gta7;
    const r = g.game.renderer;
    const plane = r.westwind.model.group;
    const cam = r.cameraCtl.camera;
    return {
      eye: cam.position.toArray(), direction: cam.quaternion.toArray(), fov: cam.fov, near: cam.near,
      height: plane.position.y, onboard: r.crowd.scopeHiddenId === g.sim.player.id,
      body: g.sim.player.state, deck: g.sim.player.pos, frame: g.sim.frame,
      visible: plane.visible && r.westwind.group.visible, glError: r.renderer.getContext().getError(),
    };
  });
}

test('Westwind charges once, seats the passenger, freezes a cabin photo and lands on both piers', async ({ page }) => {
  const errors = await boot(page, '/?intro=0', { plan: 'city' });
  await newGame(page);
  const gate = async (from: number) => {
    await page.evaluate(({ x, z }) => {
      const g = (window as Api).__gta7;
      g.setTime(16);
      g.place(x, z, Math.PI);
      g.game.renderer.cameraCtl.reset(g.sim);
    }, boardingPoint(from));
    await expect(page.locator('.prompt')).toContainText(from ? 'fly to Azur Pier' : 'fly to Cedar Pier');
    expect((await view(page)).visible).toBe(true);
    await page.keyboard.press('KeyE');
    await expect.poll(async () => (await view(page)).body).toBe('inFlight');
  };
  const seek = (seconds: number) => page.evaluate(t => {
    (window as Api).__gta7.sim.activities.job.elapsed = t;
  }, seconds);
  const money = (await state(page)).money;
  await gate(0);
  expect((await state(page)).money).toBe(money - AIR_FARE);
  await seek(65);
  await expect.poll(async () => (await view(page)).height).toBeGreaterThan(145);
  expect(await view(page)).toMatchObject({ onboard: true, near: 0.3, glError: 0 });
  await page.keyboard.press('KeyV');
  await expect.poll(async () => (await view(page)).near).toBeCloseTo(0.025);
  await page.keyboard.press('KeyV');
  await page.keyboard.press('Escape');
  const take = page.locator('button[data-id="photo-mode"]');
  await expect(take).toBeVisible();
  const cabin = await view(page);
  await take.click();
  await expect(page.getByRole('button', { name: 'Orbit view' })).toBeVisible();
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
  await page.keyboard.press('Escape');
  await expect(take).toBeHidden();
  await page.keyboard.press('KeyF');
  await expect.poll(async () => (await view(page)).body).toBe('normal');
  const arrival = await view(page);
  expect(arrival).toMatchObject({ deck: { x: boardingPoint(1).x, y: boardingPoint(1).y }, onboard: false, glError: 0 });
  await gate(1);
  await seek(127.85);
  await expect.poll(async () => (await view(page)).body).toBe('normal');
  expect(await view(page)).toMatchObject({ deck: { x: boardingPoint(0).x, y: boardingPoint(0).y }, onboard: false, glError: 0 });
  expect((await state(page)).money).toBe(money - 2 * AIR_FARE);
  expect(errors).toEqual([]);
});
