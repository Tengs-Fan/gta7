import { expect, test } from '@playwright/test';
import { DataUtils } from 'three';
import { CONTACT_INTENSITY, CONTACT_RANGE } from '../../src/render/contactShadows';
import { boot, newGame, shadersBuilt, type Api } from './helpers';

test('High keeps contact shadows at speed, through turns and after a quality switch', async ({ page }) => {
  const errors = await boot(page, '/?intro=0', { plan: 'city' });
  await newGame(page);
  const frames = await page.evaluate(({ one, near, limit }) => {
    const g = (window as Api).__gta7;
    const r = g.game.renderer;
    g.godMode(true);
    g.setClockRate(0);
    g.setTime(16);
    g.spawnVehicle('sedan', true);
    const heading = Math.PI / 2;
    g.place(-40, -3.5, heading);
    r.cameraCtl.reset(g.sim);
    g.setCamera(heading, -0.12);
    const dt = 1 / 30;
    const sample = () => {
      const ao = r.contactShadows;
      const target = ao.pdRenderTarget;
      // The resolved map holds (visibility, metres) in positive half floats. Their bit patterns sort in value order.
      const data = new Uint16Array(target.width * target.height * 4);
      r.renderer.readRenderTargetPixels(target, 0, 0, target.width, target.height, data);
      let close = 0, street = 0, clear = 0, invalid = 0;
      for (let i = 0; i < data.length; i += 4) {
        const visibility = data[i]!;
        const z = data[i + 1]!;
        if (z > limit || visibility > one || (!z && visibility !== one)) invalid++;
        if (!z) clear++;
        else if (visibility < one) {
          if (z < near) close++;
          else street++;
        }
      }
      return { close, street, clear, invalid, enabled: ao.enabled, strength: r.air.occlusion?.strength, shared: ao.depthTexture === r.air.sceneDepth };
    };
    for (let i = 0; i < 3; i++) r.render(dt, false);
    const still = sample();
    // Advance half a metre each frame, long enough to cross the old speed cutoff and fade duration.
    const start = r.cameraCtl.camera.position.clone();
    for (let i = 0; i < 24; i++) {
      g.sim.player.vehicle.pos.x += 15 * dt;
      r.render(dt, false);
    }
    const distance = start.distanceTo(r.cameraCtl.camera.position);
    const driving = sample();
    const beforeTurn = r.cameraCtl.camera.quaternion.clone();
    for (let i = 0; i < 12; i++) {
      // Vehicle orbit uses look input. A direct assignment to the on-foot yaw would be overwritten.
      r.cameraCtl.look(-64, 0);
      r.render(dt, false);
    }
    const angle = beforeTurn.angleTo(r.cameraCtl.camera.quaternion);
    return { distance, angle, still, driving, turning: sample() };
  }, { one: DataUtils.toHalfFloat(1), near: DataUtils.toHalfFloat(10), limit: DataUtils.toHalfFloat(CONTACT_RANGE) });
  expect(frames.distance).toBeGreaterThan(8);
  expect(frames.angle).toBeGreaterThan(1.4);
  for (const frame of [frames.still, frames.driving, frames.turning]) {
    expect(frame).toMatchObject({ invalid: 0, enabled: true, strength: CONTACT_INTENSITY, shared: true });
    expect(frame.close).toBeGreaterThan(100);
    expect(frame.street).toBeGreaterThan(100);
    expect(frame.clear).toBeGreaterThan(0);
  }
  for (const quality of ['medium', 'high'] as const) {
    await page.evaluate(quality => {
      const game = (window as Api).__gta7.game;
      game.applySettings({ ...game.settings, quality }, false);
    }, quality);
    await shadersBuilt(page);
    const active = await page.evaluate(() => {
      const r = (window as Api).__gta7.game.renderer;
      for (let i = 0; i < 3; i++) r.render(1 / 30, false);
      return [!!r.contactShadows, !!r.air?.occlusion, !!r.air?.sceneDepth && r.air.sceneDepth === r.contactShadows?.depthTexture];
    });
    expect(active).toEqual(quality === 'high' ? [true, true, true] : [false, false, false]);
  }
  expect(errors).toEqual([]);
});
