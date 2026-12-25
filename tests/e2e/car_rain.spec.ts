import { expect, test } from '@playwright/test';
import { boot, newGame, shadersBuilt, type Api } from './helpers';

test('a rainy night lights the headlight volume and beads on the player car without changing the scene', async ({ page }) => {
  const errors = await boot(page, '/?intro=0', { plan: 'city', weather: null });
  await newGame(page);
  const hdr = await page.evaluate(() => {
    const g = (window as Api).__gta7;
    const r = g.game.renderer;
    if (!r.hdr) return false;
    r.setQuality('high');
    g.godMode();
    g.setClockRate(0);
    g.sim.ambient = false;
    for (const v of [...g.sim.vehicles]) if (!v.persistent) g.sim.removeVehicle(v);
    g.spawnVehicle('sports');
    g.place(-30, -3.5, Math.PI / 2);
    g.setTime(22);
    g.setWeather('rain', { instant: true });
    return true;
  });
  test.skip(!hdr, 'Detailed water and volumetric air use the HDR path.');
  await shadersBuilt(page);
  await page.waitForFunction(() => (window as Api).__gta7.game.renderer.localReflections?.film.x > 0.8);
  const changes = await page.evaluate(() => {
    const r = (window as Api).__gta7.game.renderer;
    const gl = r.renderer.getContext();
    const w = gl.drawingBufferWidth;
    const h = gl.drawingBufferHeight;
    const camera = r.cameraCtl.camera;
    // Draw the same instant. No simulation, lighting updates or new probe faces between samples.
    const sample = () => {
      r.renderer.render(r.scene, camera);
      const px = new Uint8Array(w * h * 4);
      gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, px);
      return px;
    };
    const changed = (a: Uint8Array, b: Uint8Array) => {
      let count = 0;
      for (let i = 0; i < a.length; i += 4) if (Math.abs(a[i] - b[i]) > 8) count++;
      return count / (w * h);
    };
    camera.position.set(-34, 1.65, -1.45);
    camera.lookAt(-30, 1, -3.5);
    camera.updateMatrixWorld();
    const wet = sample();
    r.localReflections.film.set(0, 0, 0, 0);
    const dry = sample();
    camera.position.set(-19, 1.28, -2);
    camera.lookAt(-30, 0.65, -3.5);
    camera.updateMatrixWorld();
    const lit = sample();
    const mist = r.air.march.uniforms.uMist;
    const gain = mist.value;
    mist.value = 0;
    const clear = sample();
    mist.value = gain;
    return { film: changed(wet, dry), beams: changed(lit, clear) };
  });
  expect(changes.film).toBeGreaterThan(0.002);
  expect(changes.beams).toBeGreaterThan(0.005);
  expect(errors).toEqual([]);
});
