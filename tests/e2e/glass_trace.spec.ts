import { expect, test } from '@playwright/test';
import { boot, newGame, shadersBuilt, type Api } from './helpers';

test('the downtown windows reflect the opposite skyline even when it is behind the camera', async ({ page }) => {
  const errors = await boot(page, '/?intro=0', { plan: 'city' });
  await newGame(page);
  const hdr = await page.evaluate(() => {
    const g = (window as Api).__gta7;
    const r = g.game.renderer;
    if (!r.hdr) return false;
    r.setQuality('high');
    g.setClockRate(0);
    g.setTime(16);
    g.place(-30, -3.5, 2.6);
    const ctl = r.cameraCtl;
    ctl.update = () => {
      ctl.camera.position.set(-30, 2.2, -3.5);
      ctl.camera.lookAt(-20, 12, -20);
      ctl.camera.updateMatrixWorld();
    };
    return true;
  });
  test.skip(!hdr, 'The LDR path uses the analytic skyline.');
  await shadersBuilt(page);
  const delta = await page.evaluate(() => {
    const r = (window as Api).__gta7.game.renderer;
    const gl = r.renderer.getContext();
    const w = gl.drawingBufferWidth;
    const h = gl.drawingBufferHeight;
    const sample = () => {
      r.render(0, false);
      const px = new Uint8Array(w * h * 4);
      gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, px);
      return px;
    };
    const binding = r.city.buildingU.streetMap;
    const city = binding.value;
    // Empty only the reflection map. The actual towers, light volume and sky stay in frame.
    const empty = new city.constructor(new Uint16Array(4), 1, 1, city.format, city.type);
    empty.needsUpdate = true;
    const before = sample();
    binding.value = empty;
    const open = sample();
    binding.value = city;
    const after = sample();
    empty.dispose();
    let changed = 0;
    for (let i = 0; i < before.length; i += 4) {
      if (Math.abs(before[i]! - after[i]!) < 3 && Math.abs(before[i]! - open[i]!) > 12) changed++;
    }
    return changed / (w * h);
  });
  expect(delta).toBeGreaterThan(0.005);
  expect(errors).toEqual([]);
});
