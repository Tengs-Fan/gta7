import { expect, test } from '@playwright/test';
import { SERVICE_PAD } from '../../src/world/country/gasGrits';
import { rectCX, rectCZ } from '../../src/world/layout';
import { boot, newGame, type Api } from './helpers';

test('Gas & Grits takes a car from the road, cancels on a second toot and bills once for four strokes', async ({ page }) => {
  const errors = await boot(page, '/?intro=0', { plan: 'city' });
  await newGame(page);
  const prompt = page.locator('.hud-left .prompt');
  const x = rectCX(SERVICE_PAD), z = rectCZ(SERVICE_PAD);
  const money = await page.evaluate(({ x, z }) => {
    const g = (window as Api).__gta7;
    g.setClockRate(0);
    g.setTime(14);
    g.setWeather('clear', { instant: true });
    g.place(x, z + 9, Math.PI);
    const s = g.sim, car = s.spawnVehicle('sedan', x, z + 9, Math.PI);
    s.seat(s.player, car, 0);
    car.usedByPlayer = true;
    car.health *= 0.6;
    car.flat[3] = true;
    s.populate();
    g.game.renderer.cameraCtl.reset(s);
    const log = (window as Api).bay = { car, clicks: 0, charges: [] as number[], heard: [] as string[] };
    s.events.on('ratchet', () => log.clicks++);
    s.events.on('money', (e: { amount: number }) => log.charges.push(e.amount));
    s.events.on('subtitle', (e: { speaker: string; text: string }) => {
      if (e.speaker === 'Tess') log.heard.push(e.text);
    });
    return s.progress.money;
  }, { x, z });
  await page.locator('canvas').first().focus();
  await page.keyboard.down('KeyW');
  await page.waitForFunction(cz => (window as Api).bay.car.pos.z < cz + 4, z);
  await page.keyboard.up('KeyW');
  // Brake before parking. The handbrake alone slides on a flat rear tyre.
  await page.keyboard.down('KeyS');
  await page.keyboard.down('Space');
  await page.waitForFunction(() => (window as Api).bay.car.speed < 2.5);
  await page.keyboard.up('KeyS');
  await page.waitForFunction(() => (window as Api).bay.car.speed < 0.1);
  await page.keyboard.up('Space');
  await expect(prompt).toContainText('call Tess');
  await page.keyboard.press('KeyH');
  await expect(prompt).toContainText('cancel');
  await page.keyboard.press('KeyH');
  await expect(prompt).toContainText('call Tess');
  expect(await page.evaluate(() => (window as Api).bay.charges)).toEqual([]);

  await page.keyboard.press('KeyH');
  await expect(prompt).toContainText('working', { timeout: 45_000 });
  await page.waitForFunction(() => (window as Api).bay.clicks > 0);
  const service = await page.evaluate(() => {
    const s = (window as Api).__gta7.sim;
    return [s.peds.gasGrits.attendant.act, s.interactions.serviceWheel, s.progress.money, s.player.vehicle.flat[3]];
  });
  expect(service).toEqual(['help', 3, money, true]);
  await page.waitForFunction(() => (window as Api).bay.car.condition === 1);
  const after = await page.evaluate(() => {
    const { car, clicks, charges, heard } = (window as Api).bay;
    return { flats: car.flat.includes(true), clicks, charges, heard, money: (window as Api).__gta7.sim.progress.money };
  });
  expect(after).toMatchObject({ flats: false, clicks: 4, charges: [-75], money: money - 75 });
  expect(after.heard).toHaveLength(2);
  await page.keyboard.down('KeyS');
  await page.waitForFunction(cz => (window as Api).bay.car.pos.z > cz + 6, z);
  await page.keyboard.up('KeyS');
  expect(errors).toEqual([]);
});
