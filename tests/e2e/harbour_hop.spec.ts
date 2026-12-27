import { expect, test } from '@playwright/test';
import { HOP_LEGS, HOP_STOPS } from '../../src/world/harbourHop';
import { boot, newGame, state, type Api } from './helpers';

test('ride the free harbour circuit with the same ferry in all four views and walk between sailings', async ({ page }) => {
  const errors = await boot(page, '/?intro=0', { plan: 'city' });
  await newGame(page);
  const initial = (await state(page)).money;
  for (const [index, { from, to }] of HOP_LEGS.entries()) {
    const gate = HOP_STOPS[from]!.board, stop = HOP_STOPS[to]!;
    await page.evaluate(({ x, z, index }) => {
      const g = (window as Api).__gta7;
      if (!index) {
        g.place(x, z, 0);
        g.game.renderer.cameraCtl.reset(g.sim);
        g.game.hud.waypoint = { x: -4009, z: 432 };
      }
      const p = g.sim.player.pos;
      g.setCamera(Math.atan2(x - p.x, z - p.z), -0.12);
    }, { ...gate, index });
    if (index) {
      await page.keyboard.down('KeyW');
      await page.waitForFunction(i => (window as Api).__gta7.sim.interactions.current()?.id === 'harbourHop_' + i, index);
      await page.keyboard.up('KeyW');
    }
    await expect(page.locator('.prompt')).toContainText('free Harbour Hop to ' + stop.name);
    await page.keyboard.press('KeyE');
    await page.waitForFunction(i => {
      const { job } = (window as Api).__gta7.sim.activities;
      return job?.hop && job.index === i && job.elapsed > 1;
    }, index);
    if (index === 0) {
      // Go out into open water. The two independent ships share no clock or camera frame.
      await page.evaluate(() => {
        const { activities } = (window as Api).__gta7.sim;
        activities.job.elapsed += 22;
        activities.hopEpoch -= 22;
      });
      for (const [step, view] of [0, 1, 2, 3, 0].entries()) {
        if (step) await page.keyboard.press('KeyV');
        await page.waitForFunction(n => {
          const { game, sim } = (window as Api).__gta7;
          const r = game.renderer;
          return r.cameraCtl.ferry.view === n && (r.crowd.scopeHiddenId === sim.player.id) === (n !== 0);
        }, view);
        const check = await page.evaluate(() => {
          const { game, sim } = (window as Api).__gta7;
          const r = game.renderer;
          const ship = r.harbourHop.group.getObjectByName('Kingfisher');
          const crew = r.harbourHop.people;
          const p = sim.activities.job.pose;
          return {
            visible: ship.visible && r.harbourHop.group.visible,
            crew: crew.filter((c: unknown) => r.harbourHop.feet.has(c)).length,
            drift: Math.hypot(ship.position.x - p.x, ship.position.z - p.z),
            gl: r.renderer.getContext().getError(),
          };
        });
        expect(check).toMatchObject({ visible: true, crew: 4, gl: 0 });
        expect(check.drift).toBeLessThan(0.3);
      }
    }
    if (index === 1) {
      // Exercise the unskipped approach, gangway and end-of-voyage fade.
      await page.evaluate(() => {
        const { activities } = (window as Api).__gta7.sim;
        const advance = activities.job.duration - 4 - activities.job.elapsed;
        activities.job.elapsed += advance;
        activities.hopEpoch -= advance;
      });
    } else await page.keyboard.press('KeyF');
    await page.waitForFunction(() => {
      const { player, controlLock, activities } = (window as Api).__gta7.sim;
      return player.onGround && player.state === 'normal' && !activities.job && !controlLock;
    });
    const arrival = await page.evaluate(() => {
      const { game, sim } = (window as Api).__gta7;
      const { x, y, z } = sim.player.pos;
      const ship = game.renderer.harbourHop.group.getObjectByName('Kingfisher');
      return { x, z, y, floor: sim.world.groundHeight(x, z), hull: { x: ship.position.x, z: ship.position.z } };
    });
    expect(arrival).toMatchObject({ ...stop.exit, hull: { x: stop.x, z: stop.z } });
    expect(arrival.y).toBeCloseTo(arrival.floor, 3);
    expect(await page.evaluate(() => (window as Api).__gta7.game.hud.waypoint)).toMatchObject({ x: -4009, z: 432 });
    expect((await state(page)).money).toBe(initial);
  }
  expect(errors).toEqual([]);
});
