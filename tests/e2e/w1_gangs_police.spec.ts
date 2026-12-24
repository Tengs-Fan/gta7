// Wave 1 gangs and police in the real game: Los Halcones turn on a player who draws a pistol in their turf, and at 3
// stars a roadblock with a spike strip stands ahead on the avenue he drives; its strip bursts his tyres.

import { expect, test } from '@playwright/test';

import { boot, newGame, type Api } from './helpers';

test('a pistol drawn in Halcones turf turns the members on the player', async ({ page }) => {
  const errors = await boot(page);
  await newGame(page);
  await page.evaluate(() => {
    const g = (window as Api).__gta7;
    g.godMode(true);
    const s = g.ext.combat.toTurf('halcones');
    g.teleport(s.x, s.z);
  });
  await page.waitForTimeout(800);
  const ids = await page.evaluate(() => [0, 1, 2].map((k) => (window as Api).__gta7.ext.combat.spawnMember('halcones', 6 + k * 1.5)));
  await page.waitForTimeout(1500);
  const hostile = () => page.evaluate((list) => (window as Api).__gta7.ext.combat.gangs().members.filter((m: Api) => list.includes(m.id) && m.hostile).length, ids);
  expect(await hostile()).toBe(0);
  expect(await page.evaluate(() => (window as Api).__gta7.ext.combat.gangs().here)).toBe('halcones');
  // Draw a pistol (key 2).
  await page.evaluate(() => (window as Api).__gta7.give('pistol', 60));
  await page.keyboard.press('Digit2');
  await expect.poll(hostile, { timeout: 5000 }).toBeGreaterThanOrEqual(2);
  expect(errors).toEqual([]);
});

test('at 3 stars a roadblock and a spike strip stand ahead on the avenue, and the strip flattens the tyres', async ({ page }) => {
  const errors = await boot(page);
  await newGame(page);
  await page.evaluate(() => {
    const g = (window as Api).__gta7;
    const s = g.sim;
    g.godMode(true);
    s.missions.noBust = true;
    // The southbound avenue lane that bends least (the city's avenues are not straight), in the city's north; along its
    // own first metres.
    const bend = (l: Api): number => {
      if (!l.pts) return 0;
      const n = l.pts.length;
      const [ax, az, bx, bz] = [l.pts[0], l.pts[1], l.pts[n - 2], l.pts[n - 1]];
      let most = 0;
      for (let k = 2; k < n - 2; k += 2) most = Math.max(most, Math.abs((l.pts[k] - ax) * (bz - az) - (l.pts[k + 1] - az) * (bx - ax)) / Math.hypot(bx - ax, bz - az));
      return most;
    };
    const lane = s.roads.lanes.filter((l: Api) => l.line.avenue && l.dz > 0.7 && l.sz < -120 && l.sz > -330 && l.length > 60).sort((a: Api, b: Api) => bend(a) - bend(b) || Math.abs(a.line.pos) - Math.abs(b.line.pos))[0];
    const [sx, sz, ex, ez] = lane.pts ? [lane.pts[0], lane.pts[1], lane.pts[2], lane.pts[3]] : [lane.sx, lane.sz, lane.sx + lane.dx, lane.sz + lane.dz];
    const d = Math.hypot(ex - sx, ez - sz);
    const [dx, dz] = [(ex - sx) / d, (ez - sz) / d];
    g.teleport(sx + dx * 4 + 3, sz + dz * 4);
    g.spawnVehicle('sedan', true);
    const v = s.player.vehicle;
    v.pos.x = sx + dx * 4;
    v.pos.z = sz + dz * 4;
    v.heading = Math.atan2(dx, dz);
    g.setCamera(v.heading, -0.1);
    g.setWanted(3);
  });
  await page.keyboard.down('KeyW');
  const standing = () => page.evaluate(() => (window as Api).__gta7.ext.combat.roadblocks());
  await expect.poll(async () => (await standing()).standing.length, { timeout: 40_000 }).toBeGreaterThan(0);
  const rb = await standing();
  expect(rb.standing[0].cars.length).toBe(2);
  expect(rb.standing[0].officers.length).toBe(2);
  expect(rb.standing[0].ahead).toBeGreaterThanOrEqual(80);
  expect(rb.strips.length).toBe(1);
  // Onto the strip at speed.
  await page.evaluate(() => {
    const g = (window as Api).__gta7;
    const v = g.sim.player.vehicle;
    const strip = g.sim.roadblocks.strips[0];
    // 30 m short of it on the player's side, heading across it.
    v.pos.x = strip.x + strip.ux * 30;
    v.pos.z = strip.z + strip.uz * 30;
    v.heading = Math.atan2(-strip.ux, -strip.uz);
    v.vel.x = -strip.ux * 15;
    v.vel.z = -strip.uz * 15;
    v.angVel = 0;
  });
  await expect.poll(async () => ((await standing()).flats ?? []).filter(Boolean).length, { timeout: 8000 }).toBeGreaterThan(0);
  await page.keyboard.up('KeyW');
  expect(errors).toEqual([]);
});
