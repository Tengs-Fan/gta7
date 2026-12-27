import { expect, test } from '@playwright/test';
import { LEGS } from '../../src/render/people/rig';
import { FERRY_FARE } from '../../src/sim/activities/coastalFerry';
import { COASTAL_LEGS, COASTAL_STOPS } from '../../src/world/coastalFerry';
import { toWorld } from '../../src/world/frame';
import { boot, newGame, state, type Api } from './helpers';

test('walk the transfers and sail Soundline from Seaview to Tideglass and back', async ({ page }) => {
  const errors = await boot(page, '/?intro=0', { plan: 'city' });
  await newGame(page);
  const start = (await state(page)).money;
  const gate = async (index: number) => {
    const { board, to } = COASTAL_LEGS[index]!;
    await page.evaluate(({ x, z, first }) => {
      const g = (window as Api).__gta7;
      if (first) {
        g.place(x, z, 0);
        g.game.renderer.cameraCtl.reset(g.sim);
      }
      const p = g.sim.player.pos;
      g.setCamera(Math.atan2(x - p.x, z - p.z), -0.12);
    }, { ...board, first: index === 0 });

    // Only the first gate is a test placement. Take the short walk
    // from the actual drop-off to the next reader at each transfer.
    if (index) {
      await page.keyboard.down('KeyW');
      await page.waitForFunction(i => (window as Api).__gta7.sim.interactions.current()?.id === 'coastalFerry_' + i, index);
      await page.keyboard.up('KeyW');
    }
    await expect(page.locator('.prompt')).toContainText(COASTAL_STOPS[to]!.name + ' ferry');
    await page.keyboard.press('KeyE');
    await page.waitForFunction(i => {
      const { activities: { job }, player } = (window as Api).__gta7.sim;
      return job?.kind === 'coastalFerry' && job.index === i && job.elapsed > 0.8 && player.state === 'inFlight';
    }, index);
    expect((await state(page)).money).toBe(start - (index + 1) * FERRY_FARE);
  };

  const ashore = async (index: number) => {
    const stop = COASTAL_STOPS[COASTAL_LEGS[index]!.to]!;
    await page.waitForFunction(() => {
      const { player, activities, controlLock } = (window as Api).__gta7.sim;
      return player.onGround && player.state === 'normal' && !activities.job && !controlLock;
    });
    const arrival = await page.evaluate(() => {
      const { game, sim } = (window as Api).__gta7;
      const r = game.renderer, ship = r.coastalFerry.group.getObjectByName('MV Kittiwake');
      const { x, y, z } = sim.player.pos;
      return {
        x, z, y, floor: sim.world.groundHeight(x, z), visible: ship.visible,
        hull: { x: ship.position.x, z: ship.position.z }, hidden: r.crowd.scopeHiddenId === sim.player.id,
        gl: r.renderer.getContext().getError(),
      };
    });
    expect(arrival).toMatchObject({ ...toWorld(stop.frame, 0, -12), visible: true,
      hull: { x: stop.x, z: stop.z }, hidden: false, gl: 0 });
    expect(arrival.y).toBeCloseTo(arrival.floor, 3);
  };

  await gate(0);
  const feet = await page.evaluate(legs => {
    const { game, sim } = (window as Api).__gta7;
    const crowd = game.renderer.crowd;
    const body = crowd.avatars.jointsOf(sim.player);
    return legs.map((leg: number, i: number) => body[leg + 2].y - crowd.ferryDeck.soles[i].y);
  }, LEGS);
  for (const y of feet) {
    expect(y).toBeGreaterThan(0.03);
    expect(y).toBeLessThan(0.17);
  }
  await page.keyboard.press('KeyV');
  await page.waitForFunction(() => {
    const { game, sim } = (window as Api).__gta7;
    return game.renderer.cameraCtl.ferry.onDeck && game.renderer.crowd.scopeHiddenId === sim.player.id;
  });
  await page.keyboard.press('KeyF');
  await ashore(0);
  for (const i of [1, 2, 3]) {
    await gate(i);
    if (i === 1) {
      // Run a normal arrival, including the ramp and fade, after
      // fast-forwarding both the passenger and the timetable together.
      await page.evaluate(() => {
        const { activities } = (window as Api).__gta7.sim;
        const { job } = activities;
        const advance = job.duration - 4 - job.elapsed;
        job.elapsed += advance;
        activities.ferryEpoch -= advance;
      });
    } else await page.keyboard.press('KeyF');
    await ashore(i);
  }
  expect((await state(page)).money).toBe(start - 4 * FERRY_FARE);
  expect(errors).toEqual([]);
});
