import { expect, test } from '@playwright/test';
import { boot, newGame, shadersBuilt, type Api } from './helpers';

test('wet High asphalt reflects the player immediately below their feet', async ({ page }) => {
  const errors = await boot(page, '/?intro=0', { plan: 'city', weather: null });
  await newGame(page);
  const supported = await page.evaluate(() => {
    const g = (window as Api).__gta7;
    const r = g.game.renderer;
    if (!r.hdr) return false;
    r.setQuality('high');
    if (!r.air) return false;
    g.setClockRate(0);
    g.setTime(20.4);
    g.setWeather('rain', { instant: true });
    g.sim.ambient = false;
    g.place(221, -160, 0);
    const ctl = r.cameraCtl;
    ctl.update = () => {
      ctl.camera.position.set(221, 1.82, -167.4);
      ctl.camera.lookAt(221, 0.45, -160);
      ctl.camera.updateMatrixWorld();
    };
    return true;
  });
  test.skip(!supported, 'Street reflections need the resolved High scene depth.');
  await shadersBuilt(page);
  await page.waitForFunction(() => {
    const u = (window as Api).__gta7.game.renderer.city.wet.uniforms;
    return u.uWet.value > 0.9 && u.uBankOn.value === 1;
  });
  const result = await page.evaluate(() => {
    const r = (window as Api).__gta7.game.renderer;
    const camera = r.cameraCtl.camera;
    const gl = r.renderer.getContext();
    const w = gl.drawingBufferWidth;
    const h = gl.drawingBufferHeight;
    const y = (height: number) => (camera.position.clone().set(221, height, -160).project(camera).y + 1) * h / 2;
    // Project the mirrored body into the road, leaving room for the shoes and their contact shadows.
    const lo = Math.round(y(-1.5));
    const hi = Math.round(y(-0.2));
    const width = Math.round((y(0) - lo) * 0.44);
    const draw = () => r.renderer.render(r.scene, camera);
    const sample = () => {
      draw();
      const pixels = new Uint8Array(w * h * 4);
      gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
      return pixels;
    };
    // The same actor is visible in both samples. Only the second has them in the previous frame.
    r.crowd.group.visible = false;
    draw();
    draw();
    r.crowd.group.visible = true;
    const before = sample();
    const after = sample();
    const delta = (k: number) => Math.abs(before[k]! - after[k]!);
    const changed = (x: number) => {
      let n = 0;
      for (let row = lo; row < hi; row++) {
        for (let col = x; col < x + width; col++) {
          const i = 4 * (row * w + col);
          if (delta(i) + delta(i + 1) + delta(i + 2) > 28) n++;
        }
      }
      return n / (width * (hi - lo));
    };
    return { below: changed(Math.round((w - width) / 2)), beside: changed(Math.round(w / 2 + width)) };
  });
  expect(result.below).toBeGreaterThan(0.15);
  expect(result.beside).toBeLessThan(0.05);
  expect(errors).toEqual([]);
});
