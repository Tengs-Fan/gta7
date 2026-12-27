import { expect, test, type Page } from '@playwright/test';
import sharp from 'sharp';
import { boot, newGame, type Api } from './helpers';

async function car(page: Page, kind: string): Promise<void> {
  await page.evaluate(kind => {
    const g = (window as Api).__gta7, s = g.sim;
    if (s.player.vehicle) {
      const old = s.player.vehicle;
      s.playerCtl.ejectPlayer(true);
      s.removeVehicle(old);
    }
    g.setClockRate(0);
    g.setTime(14);
    g.place(-1585, 84, -Math.PI / 2);
    g.spawnVehicle(kind, true);
    g.place(-1585, 84, -Math.PI / 2);
    s.populate();
    g.game.renderer.cameraCtl.reset(s);
  }, kind);
  await page.locator('canvas').first().focus();
  await page.waitForFunction(kind => (window as Api).__gta7.state().player.vehicle === kind, kind);
}

const seat = (page: Page) => page.evaluate(() => {
  const g = (window as Api).__gta7, r = g.game.renderer;
  const v = g.sim.player.vehicle, camera = r.cameraCtl;
  const cab = r.driverCabin, view = v && r.vehicleViews.get(v.id);
  return {
    camera: camera.atWheel?.kind ?? (camera.zoomLevel === 1 ? 'far' : 'near'),
    visible: cab?.group.visible ?? false,
    glass: view?.cabin?.visible,
    station: cab?.dash.tuner.station,
    tuned: g.game.audio.radio.stationName,
    mirror: cab?.mirror.group.getObjectByName('driver-mirror-left').material.uniforms.live.value,
    matching: cab && view ? cab.frame.equals(view.group.matrix) : false,
    error: r.renderer.getContext().getError(),
  };
});

test('the V cycle seats the driver, carries a chase glance, retunes and releases the car on foot', async ({ page }) => {
  const errors = await boot(page, '/?intro=0', { plan: 'city' });
  await newGame(page);
  await car(page, 'sedan');
  const view = async () => (await seat(page)).camera;
  await expect.poll(view).toBe('near');
  const speed = page.locator('.drive-panel .drive-speed');
  await expect(page.locator('.quick-controls .view-key')).toContainText('View');
  await expect(speed).toBeVisible();
  await page.keyboard.press('KeyV');
  await expect.poll(view).toBe('far');
  await page.keyboard.press('KeyV');
  await expect.poll(view).toBe('sedan');
  const first = await seat(page);
  const enoughPixels = await page.evaluate(() => (window as Api).__gta7.game.renderer.renderer.domElement.height >= 660);
  await expect(speed).toBeVisible({ visible: !enoughPixels });
  const glance = (dx: number) => page.evaluate(dx => (window as Api).__gta7.game.renderer.cameraCtl.look(dx, 0), dx);
  await glance(580);
  await expect(speed).toBeVisible();
  await glance(-580);
  await expect(speed).toBeVisible({ visible: !enoughPixels });
  await page.setViewportSize({ width: 800, height: 500 });
  await expect(speed).toBeVisible();
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.evaluate(() => {
    const v = (window as Api).__gta7.sim.player.vehicle;
    v.health = v.spec.health * 0.8;
  });
  await expect(page.locator('.drive-condition b')).toHaveText('80%');
  await expect(page.locator('.drive-condition b')).toBeVisible();
  await expect(speed).toBeVisible({ visible: !enoughPixels });
  expect(first).toMatchObject({ visible: true, glass: false, station: 'RADIO OFF', tuned: 'RADIO OFF', matching: true, error: 0 });
  await page.keyboard.press('KeyR');
  await expect.poll(async () => (await seat(page)).station).not.toBe(first.station);
  const next = await seat(page);
  expect(next.station).toBe(next.tuned);
  await page.keyboard.press('KeyQ');
  await expect.poll(async () => (await seat(page)).station).toBe(first.station);
  await page.keyboard.down('KeyW');
  await page.waitForFunction(() => (window as Api).__gta7.sim.player.vehicle.forwardSpeed > 5);
  await page.keyboard.down('KeyD');
  await page.waitForFunction(() => Math.abs((window as Api).__gta7.sim.player.vehicle.steer) > 0.15);
  await page.keyboard.up('KeyD');
  await page.keyboard.up('KeyW');
  expect(await seat(page)).toMatchObject({ camera: 'sedan', visible: true, matching: true });
  await page.keyboard.down('KeyC');
  await expect.poll(view).toBe('near');
  await expect(speed).toBeVisible();
  expect(await seat(page)).toMatchObject({ visible: false, glass: true, error: 0 });
  await page.keyboard.up('KeyC');
  await expect.poll(view).toBe('sedan');
  await page.keyboard.down('Space');
  await page.waitForFunction(() => (window as Api).__gta7.sim.player.vehicle.speed < 0.2);
  await page.keyboard.up('Space');
  await page.keyboard.press('KeyF');
  await page.waitForFunction(() => !(window as Api).__gta7.sim.player.vehicle);
  await expect.poll(view).toBe('near');
  expect((await seat(page)).visible).toBe(false);
  await car(page, 'van');
  for (const expected of ['far', 'near']) {
    await page.keyboard.press('KeyV');
    await expect.poll(view).toBe(expected);
  }
  expect(errors).toEqual([]);
});

test('the sports car can be photographed from the seat or outside, with working mirrors on hardware', async ({ page }) => {
  const errors = await boot(page, '/?intro=0', { plan: 'city' });
  await newGame(page);
  await car(page, 'sports');
  for (const expected of ['far', 'sports']) {
    await page.keyboard.press('KeyV');
    await expect.poll(async () => (await seat(page)).camera).toBe(expected);
  }
  const hdr = await page.evaluate(() => (window as Api).__gta7.game.renderer.hdr);
  for (const quality of ['low', 'medium', 'high']) {
    await page.evaluate(quality => {
      const game = (window as Api).__gta7.game;
      game.applySettings({ ...game.settings, quality }, false);
    }, quality);
    await page.waitForFunction(() => !(window as Api).__gta7.state().render.shadersLeft);
    await expect.poll(async () => (await seat(page)).mirror).toBe(!hdr || quality === 'low' ? 0 : 1);
    expect(await seat(page)).toMatchObject({ camera: 'sports', visible: true, matching: true, glass: false, error: 0 });
  }
  await page.keyboard.press('Escape');
  const entry = page.locator('button[data-id="photo-mode"]');
  const eye = () => page.evaluate(() => (window as Api).__gta7.game.renderer.cameraCtl.camera.position.toArray());
  const before = await eye();
  await entry.click();
  await expect(page.getByRole('button', { name: 'Orbit view' })).toBeVisible();
  // The menu ignores the first quarter second of key presses after a screen change.
  await page.waitForFunction(() => (window as Api).__gta7.game.menus.age >= 0.25);
  await expect.poll(async () => (await seat(page)).visible).toBe(true);
  await page.keyboard.press('KeyV');
  await expect.poll(async () => (await seat(page)).visible).toBe(false);
  await expect(page.getByRole('button', { name: 'Driver’s seat' })).toBeVisible();
  await page.keyboard.press('KeyV');
  await expect.poll(async () => (await seat(page)).visible).toBe(true);
  await page.keyboard.down('ArrowDown');
  await expect.poll(eye).not.toEqual(before);
  await page.keyboard.up('ArrowDown');
  const pending = page.waitForEvent('download');
  await page.keyboard.press('Enter');
  const photo = await pending;
  const pixels = (image: ReturnType<typeof sharp>) => image.removeAlpha().resize(320, 180).raw().toBuffer();
  const saved = await pixels(sharp(await photo.path()));
  await page.keyboard.press('Tab');
  await expect(page.locator('.photo-grid')).toBeHidden();
  const displayed = await pixels(sharp(await page.screenshot()));
  const diff = saved.reduce((n, c, i) => n + Math.abs(c - displayed[i]!), 0) / saved.length;
  expect(diff).toBeLessThan(1);
  await page.keyboard.press('Escape');
  await expect(entry).toBeVisible();
  expect(await eye()).toEqual(before);
  await page.getByRole('button', { name: 'RESUME', exact: true }).click();
  await page.waitForFunction(() => !(window as Api).__gta7.game.menus.open);
  await page.keyboard.press('KeyV');
  await expect.poll(async () => (await seat(page)).camera).toBe('near');
  expect(await seat(page)).toMatchObject({ visible: false, glass: true, error: 0 });
  expect(errors).toEqual([]);
});

test('rain at the wheel plays a stroke through the end stop, then goes quiet when the view changes', async ({ page }) => {
  const errors = await boot(page, '/?intro=0', { plan: 'city', weather: null });
  await newGame(page);
  await car(page, 'pickup');
  await page.evaluate(() => {
    const g = (window as Api).__gta7;
    g.setWeather('rain', { instant: true });
    g.setWeather({ wet: 1, rain: 1 });
  });
  for (const expected of ['far', 'pickup']) {
    await page.keyboard.press('KeyV');
    await expect.poll(async () => (await seat(page)).camera).toBe(expected);
  }
  const heard = () => page.evaluate(() => {
    const { audio, renderer } = (window as Api).__gta7.game;
    return {
      rain: renderer.cabinSound?.rain ?? 0,
      clicks: audio.nodes.started.wiperStop ?? 0,
      layers: audio.nodes.live.cabin ?? 0,
    };
  });
  await expect.poll(async () => (await heard()).clicks).toBeGreaterThanOrEqual(2);
  expect((await heard()).rain).toBeGreaterThan(0.8);
  expect((await heard()).layers).toBeGreaterThan(0);
  await page.keyboard.press('KeyV');
  await expect.poll(async () => (await heard()).layers).toBe(0);
  expect((await heard()).rain).toBe(0);
  expect(errors).toEqual([]);
});
