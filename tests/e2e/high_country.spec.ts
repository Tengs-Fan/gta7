import { expect, test } from '@playwright/test';
import sharp from 'sharp';
import { bridgeSpot, FALLS_SPAN } from '../../src/world/country/fallsWalk';
import { KESTREL_SCOPE } from '../../src/world/country/kestrelTrail';
import { PLUNGE_START } from '../../src/world/country/opalTrail';
import { PLATFORMS } from '../../src/world/country/kestrelVenues';
import { boot, newGame, type Api } from './helpers';

test('collect the High Country poster through a telescope, from the water and on a moving tram', async ({ page }) => {
  const errors = await boot(page, '/?intro=0', { plan: 'city' });
  await newGame(page);
  const action = (code: string) => page.keyboard.press(code, { delay: 100 });
  const pause = page.locator('button[data-id="photo-mode"]');
  const book = page.locator('.photo-book');
  const count = page.locator('.album-title strong');
  const selected = page.locator('.album-index .selected');
  const keep = page.locator('.album-keep');
  const scope = page.locator('.lookout-overlay');
  const ready = () => page.waitForFunction(() => (window as Api).__gta7.game.menus.age >= 0.28);
  const place = async (x: number, z: number, h: number, pitch = -0.12, swim = false) => {
    await page.evaluate(({ x, z, h, pitch, swim }) => {
      const g = (window as Api).__gta7;
      g.place(x, z, h);
      const p = g.sim.player;
      p.state = swim ? 'swimming' : 'normal';
      if (swim) p.pos.y = -2.3;
      g.game.renderer.cameraCtl.reset(g.sim);
      g.setCamera(h, pitch);
    }, { x, z, h, pitch, swim });
    await page.waitForTimeout(480);
  };
  async function print(name: string, n: number, forward = false) {
    await action('Escape');
    await pause.click();
    await expect(book).toBeVisible();
    await ready();
    if (forward) await action('KeyV');
    await expect(book).toContainText(name);
    await action('KeyM');
    await expect(keep).toBeVisible();
    await expect(selected).toContainText(name);
    await ready();
    await action('Enter');
    await expect(count).toHaveText(n + ' / 4');
    const buttons = page.locator('.album-actions');
    if (n < 4) await expect(buttons).not.toContainText('Save set');
    else await expect(buttons).toContainText('Save set');
  }
  async function resume() {
    await action('Escape');
    await expect(book).toBeVisible();
    await ready();
    await action('Escape');
    await expect(pause).toBeVisible();
    await ready();
    await action('Escape');
    await expect(pause).toBeHidden();
  }

  await page.evaluate(() => {
    const g = (window as Api).__gta7;
    g.setClockRate(0);
    g.setTime(14.25);
    g.setWeather('clear', { instant: true });
  });
  await place(-2581.04, 17.65, 2.48);
  await action('KeyE');
  await expect(scope.locator('.sight-name')).toContainText('Bighorn ram');
  await expect(scope.locator('.power')).toHaveText('9×');
  await action('Equal');
  await expect(scope.locator('.power')).toHaveText('13×');
  await action('Equal');
  await expect(scope.locator('.power')).toHaveText('18×');
  await print('Ram’s Ledge', 1);
  await action('ArrowLeft');
  await expect(count).toHaveText('0 / 8');
  await expect(selected).toContainText('Azur Pier');
  await page.getByRole('button', { name: 'High Country', exact: true }).click();
  await expect(selected).toContainText('Ram’s Ledge');
  await expect(count).toHaveText('1 / 4');
  await resume();
  await expect(scope).toBeVisible();
  await action('KeyV');
  await expect(scope.locator('.sight-name')).toContainText('Opal Lake');
  await action('KeyV');
  await expect(scope.locator('.sight-name')).toContainText('Opal Falls');
  await action('KeyE');
  await expect(scope).toBeHidden();

  await place(-3195, -175, 0.03, 0.086, true);
  await print('Cathedral Reach', 2, true);
  await resume();

  const { x, z } = PLATFORMS[0].board;
  await place(x, z, Math.PI);
  await action('KeyE');
  await page.waitForFunction(() => (window as Api).__gta7.sim.activities.job?.kind === 'skyTram');
  await action('KeyV');
  await page.waitForFunction(() => (window as Api).__gta7.sim.activities.job?.t > 0.24, null, { timeout: 60000 });
  await print('Sky Tram', 3);
  expect(await page.evaluate(() => (window as Api).__gta7.game.renderer.photo.hidePlayer)).toBe(false);
  await resume();
  await action('KeyF');
  await page.waitForFunction(() => (window as Api).__gta7.sim.player.state === 'normal');

  await page.evaluate(() => {
    const g = (window as Api).__gta7;
    g.sim.clock.day = 1;
    g.setTime(23);
  });
  await place(KESTREL_SCOPE.x, KESTREL_SCOPE.z - 1.06, KESTREL_SCOPE.heading);
  await action('KeyE');
  await expect(scope.locator('.sight-name')).toContainText('Northern lights');
  await print('Polar Night', 4);
  const downloading = page.waitForEvent('download');
  await action('KeyC');
  const poster = await downloading;
  expect(poster.suggestedFilename()).toBe('Saint-Azur - High Country.png');
  expect(await sharp(await poster.path()).metadata()).toMatchObject({ format: 'png', width: 3168, height: 1998 });
  await action('ArrowRight');
  await expect(count).toHaveText('0 / 6');
  await expect(page.locator('.album-actions')).not.toContainText('Save set');
  await action('ArrowRight');
  await expect(count).toHaveText('0 / 2');
  await expect(page.locator('.album-actions')).not.toContainText('Save set');
  await action('ArrowRight');
  await expect(count).toHaveText('0 / 8');
  await expect(page.locator('.album-actions')).not.toContainText('Save set');
  await action('ArrowRight');
  await expect(count).toHaveText('4 / 4');
  await expect(selected).toContainText('Polar Night');
  expect(errors).toEqual([]);
});

test('cross the sagging footbridge between the two portals on foot', async ({ page }) => {
  const errors = await boot(page, '/?intro=0', { plan: 'city' });
  await newGame(page);
  const start = bridgeSpot(-3);
  const slabs = await page.evaluate(({ x, z, heading }) => {
    const g = (window as Api).__gta7;
    g.setClockRate(0);
    g.setTime(19.5);
    g.place(x, z, heading);
    g.game.renderer.cameraCtl.reset(g.sim);
    g.setCamera(heading, -0.13);
    // A generic road slab for the local walkway rectangle would appear
    // over Azur Avenue at x=0..103, z=0 instead of at the falls.
    const tops = [];
    for (const m of g.game.renderer.city.group.children) if (m.name === 'bridges') {
      const p = m.geometry.getAttribute('position');
      for (let i = 0; i < p.count; i++) if (Math.abs(p.getZ(i)) < 2 && p.getX(i) >= 0 && p.getX(i) < 104) tops.push(p.getY(i));
    }
    return Math.max(0, ...tops);
  }, start);
  expect(slabs).toBeLessThan(20);
  await page.keyboard.down('ShiftLeft');
  await page.keyboard.down('KeyW');
  const advance = async (x: number) => {
    await page.waitForFunction(mark => (window as Api).__gta7.sim.player.pos.x >= mark, x, { timeout: 75_000 });
    return page.evaluate(() => {
      const g = (window as Api).__gta7;
      const { pos, onGround, health } = g.sim.player;
      return { y: pos.y, onGround, health, gl: g.game.renderer.renderer.getContext().getError() };
    });
  };
  const middle = await advance(bridgeSpot(FALLS_SPAN / 2).x);
  const end = await advance(bridgeSpot(FALLS_SPAN + 1).x);
  await page.keyboard.up('KeyW');
  await page.keyboard.up('ShiftLeft');
  expect(middle).toMatchObject({ onGround: true, health: 100, gl: 0 });
  expect(middle.y).toBeCloseTo(51.7, 1);
  expect(end).toMatchObject({ onGround: true, health: 100, gl: 0 });
  expect(end.y).toBeGreaterThan(56);
  expect(errors).toEqual([]);
});

test('take a running jump from Opal Falls and swim clear of the spray', async ({ page }) => {
  const errors = await boot(page, '/?intro=0', { plan: 'city' });
  await newGame(page);
  const before = await page.evaluate(() => {
    const g = (window as Api).__gta7;
    g.setClockRate(0);
    g.setTime(14.75);
    g.setWeather('clear', { instant: true });
    g.place(-2450, -61, 0);
    g.game.renderer.cameraCtl.reset(g.sim);
    g.setCamera(0, -0.31);
    return { money: g.sim.progress.money, health: g.sim.player.health };
  });
  await page.keyboard.down('KeyW');
  await page.waitForFunction(() => (window as Api).__gta7.sim.player.pos.z > -56.5);
  await page.keyboard.press('Space', { delay: 100 });
  await page.waitForFunction(() => (window as Api).__gta7.sim.player.vel.y < -15);
  await page.waitForFunction(() => (window as Api).__gta7.sim.player.state === 'swimming');
  await expect(page.locator('body')).toContainText('CLIFF DIVE');
  await page.waitForFunction(() => (window as Api).__gta7.sim.player.pos.z > -34);
  await page.keyboard.up('KeyW');
  const after = await page.evaluate(() => {
    const g = (window as Api).__gta7;
    const p = g.sim.player, camera = g.game.renderer.cameraCtl.camera;
    return {
      state: p.state, health: p.health, money: g.sim.progress.money,
      distance: Math.hypot(camera.position.x - p.pos.x, camera.position.y - p.pos.y, camera.position.z - p.pos.z),
      gl: g.game.renderer.renderer.getContext().getError(),
    };
  });
  expect(after).toMatchObject({ state: 'swimming', health: before.health, money: before.money + 100, gl: 0 });
  expect(after.distance).toBeLessThan(7);
  expect(errors).toEqual([]);
});

test('swim to the lifebuoy and run up the shore without jumping', async ({ page }) => {
  const errors = await boot(page, '/?intro=0', { plan: 'city' });
  await newGame(page);
  await page.evaluate(() => {
    const g = (window as Api).__gta7;
    g.setTime(22);
    g.place(-2514, 33.3, -Math.PI / 2);
    g.game.renderer.cameraCtl.reset(g.sim);
    g.setCamera(-Math.PI / 2, 0.04);
  });
  await page.waitForFunction(() => (window as Api).__gta7.sim.player.state === 'swimming');
  await page.keyboard.down('Shift');
  await page.keyboard.down('KeyW');
  await page.waitForFunction(() => (window as Api).__gta7.sim.player.pos.x < -2534.2);
  await page.keyboard.up('KeyW');
  await page.keyboard.up('Shift');
  const shore = await page.evaluate(() => {
    const g = (window as Api).__gta7;
    const p = g.sim.player;
    return { state: p.state, health: p.health, ground: p.onGround, y: p.pos.y, gl: g.game.renderer.renderer.getContext().getError() };
  });
  expect(shore).toMatchObject({ state: 'normal', health: 100, ground: true, gl: 0 });
  expect(shore.y).toBeGreaterThan(-0.7);
  expect(errors).toEqual([]);
});

test('start Opal Plunge on foot, take the first gate and abandon the run', async ({ page }) => {
  const errors = await boot(page, '/?intro=0', { plan: 'city' });
  await newGame(page);
  const before = await page.evaluate(({ x, z, heading }) => {
    const g = (window as Api).__gta7;
    g.place(x, z, heading);
    g.game.renderer.cameraCtl.reset(g.sim);
    g.setCamera(heading, -0.13);
    return g.sim.progress.money;
  }, PLUNGE_START);
  await expect(page.locator('body')).toContainText('Opal Plunge');
  await page.keyboard.press('KeyT', { delay: 110 });
  await page.waitForFunction(() => (window as Api).__gta7.sim.activities.job?.stage === 'racing');
  await expect(page.locator('body')).toContainText('North trail');
  await page.evaluate(() => (window as Api).__gta7.setCamera(Math.atan2(-3.2, -25), -0.13));
  await page.keyboard.down('KeyW');
  await page.waitForFunction(() => (window as Api).__gta7.sim.activities.job?.gate === 1);
  await page.keyboard.up('KeyW');
  await expect(page.locator('body')).toContainText('Bend right');
  await page.keyboard.press('KeyT', { delay: 110 });
  await page.waitForFunction(() => !(window as Api).__gta7.sim.activities.busy);
  const end = await page.evaluate(() => {
    const g = (window as Api).__gta7;
    return { cash: g.sim.progress.money, state: g.sim.player.state, gl: g.game.renderer.renderer.getContext().getError() };
  });
  expect(end).toEqual({ cash: before, state: 'normal', gl: 0 });
  expect(errors).toEqual([]);
});

test('swim through Opal Falls into the dry room and open the tin just once', async ({ page }) => {
  test.setTimeout(200_000);
  const errors = await boot(page, '/?intro=0', { plan: 'city' });
  await newGame(page);
  const money = await page.evaluate(() => {
    const g = (window as Api).__gta7;
    g.setTime(14);
    g.setClockRate(0);
    g.place(-2450, -37, Math.PI);
    g.game.renderer.cameraCtl.reset(g.sim);
    g.setCamera(Math.PI, -0.1);
    return g.sim.progress.money;
  });
  await page.waitForFunction(() => (window as Api).__gta7.sim.player.state === 'swimming');
  // Use the real movement, current, camera and key bindings through both
  // bends. Cut the corners a little, as a player can in third person.
  await page.keyboard.down('Shift');
  await page.keyboard.down('KeyW');
  for (const [x, z] of [[-2450, -56], [-2448.6, -60.7], [-2435, -61], [-2431, -65], [-2430, -74], [-2430, -82]]) {
    await page.waitForFunction(([x, z]) => {
      const g = (window as Api).__gta7, p = g.sim.player.pos;
      if (p.y > 4) throw new Error('Swimmer on the mountain');
      g.setCamera(Math.atan2(x - p.x, z - p.z), -0.12);
      return Math.hypot(x - p.x, z - p.z) < 1.17;
    }, [x, z], { timeout: 42_000 });
  }
  await page.keyboard.up('Shift');
  const approach = async (x: number, pattern: string) => {
    await page.waitForFunction(([x, pattern]) => {
      const g = (window as Api).__gta7, s = g.sim, p = s.player.pos;
      g.setCamera(Math.atan2(Number(x) - p.x, -85.25 - p.z), -0.21);
      return s.player.state === 'normal' && s.interactions.prompt()?.includes(pattern);
    }, [x, pattern], { timeout: 18_000 });
    await page.keyboard.up('KeyW');
    await page.keyboard.press('KeyE', { delay: 120 });
  };
  await approach(-2434.4, 'red wheel');
  await page.waitForTimeout(1000);
  await page.keyboard.down('KeyW');
  await approach(-2426.55, 'lift the lid');
  await page.waitForFunction(() => (window as Api).__gta7.sim.interactions.prompt()?.includes('note'));
  await page.keyboard.press('KeyE', { delay: 120 });
  const room = await page.evaluate(() => {
    const g = (window as Api).__gta7;
    return { money: g.sim.progress.money, state: g.sim.player.state, gl: g.game.renderer.renderer.getContext().getError() };
  });
  expect(room).toEqual({ money: money + 640, state: 'normal', gl: 0 });
  expect(errors).toEqual([]);
});
