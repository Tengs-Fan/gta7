import { expect, test } from '@playwright/test';
import { HARBOUR_FRONT, PIER_Z } from '../../src/world/country/downtown';
import { boot, newGame, shadersBuilt, type Api } from './helpers';

const WATER_Y = -1;

test.describe('the sea', () => {
  test('the wave grid is on High and Medium, the sea state follows the weather, and a rocket into the sea goes off at the surface', async ({ page }) => {
    const errors = await boot(page);
    await newGame(page);
    const tiers = await page.evaluate(() => {
      const g = (window as Api).__gta7;
      const tiers: Record<string, boolean> = {};
      for (const q of ['low', 'medium', 'high']) {
        g.game.applySettings({ ...g.game.settings, quality: q }, false);
        tiers[q] = g.state().render.waterGrid;
      }
      return tiers;
    });
    expect(tiers).toEqual({ low: false, medium: true, high: true });
    // The game stands still until the new tier's shaders are there.
    await shadersBuilt(page);
    const r = await page.evaluate(async () => {
      const g = (window as Api).__gta7;
      const calm = g.weather().seaState;
      g.setWeather('storm', { instant: true });
      await new Promise((res) => requestAnimationFrame(() => requestAnimationFrame(res)));
      const storm = g.weather().seaState;
      g.setWeather('clear', { instant: true });
      g.godMode(true);
      g.setTime(12);
      // 3 m in from the west shore.
      let shore = -540;
      while (g.sim.world.waterDepth(shore, -100) > 0) shore++;
      g.teleport(shore + 3, -100);
      g.give('rocket', 4);
      // Looking out over the rocks: from the camera 3.2 m behind him, a view pitched further down meets the promenade
      // a few metres ahead, short of the sea.
      g.setCamera(-Math.PI / 2, -0.12);
      const w = window as unknown as { __waterEvents: Array<{ kind: string; y: number }> };
      w.__waterEvents = [];
      g.sim.events.on('explosion', (e: { y: number }) => w.__waterEvents.push({ kind: 'explosion', y: e.y }));
      g.sim.events.on('splash', (e: { y: number; big: boolean }) => {
        if (e.big) w.__waterEvents.push({ kind: 'splash', y: e.y });
      });
      return { calm, storm };
    });
    expect(r.calm).toBeCloseTo(0.3, 5);
    expect(r.storm).toBeGreaterThan(0.95);
    await page.waitForTimeout(800);
    await page.mouse.move(640, 360);
    await page.mouse.down();
    await page.waitForTimeout(120);
    await page.mouse.up();
    await expect.poll(() => page.evaluate(() => (window as unknown as { __waterEvents: unknown[] }).__waterEvents.length), { timeout: 5000 }).toBeGreaterThanOrEqual(2);
    const events = await page.evaluate(() => (window as unknown as { __waterEvents: Array<{ kind: string; y: number }> }).__waterEvents);
    const boom = events.find((e) => e.kind === 'explosion')!;
    expect(Math.abs(boom.y - WATER_Y)).toBeLessThan(0.3);
    expect(events.some((e) => e.kind === 'splash' && e.y === WATER_Y)).toBe(true);
    expect(errors).toEqual([]);
  });

  test('the Cedar Harbour skyline reflects in open water after switching back to High', async ({ page }) => {
    const errors = await boot(page, '/?intro=0', { plan: 'city' });
    await newGame(page);
    // Stay off the West End and south of the pier as the shoreline moves.
    const bottom = await page.evaluate(({ x, z }) => {
      const g = (window as Api).__gta7;
      g.setClockRate(0);
      g.setTime(20);
      g.place(x, z, 1.43);
      g.game.renderer.cameraCtl.reset(g.sim);
      g.setCamera(1.43, -0.08);
      return g.sim.world.groundHeight(x, z);
    }, { x: HARBOUR_FRONT - 50, z: PIER_Z + 44 });
    expect(bottom).toBeLessThan(WATER_Y);
    for (const quality of ['medium', 'high']) {
      await page.evaluate(quality => {
        const game = (window as Api).__gta7.game;
        game.applySettings({ ...game.settings, quality }, false);
      }, quality);
      await shadersBuilt(page);
    }
    await page.waitForTimeout(1000);
    const result = await page.evaluate(() => {
      const r = (window as Api).__gta7.game.renderer;
      if (!r.air || !r.waterMirror) return null; // No depth pass on software or without HDR.
      const gl: WebGL2RenderingContext = r.renderer.getContext();
      const width = gl.drawingBufferWidth, height = Math.floor(gl.drawingBufferHeight * 0.4);
      const copy = r.env.sea.uBankOn;
      const grab = () => {
        r.render(0, false);
        const water = new Uint8Array(width * height * 4);
        gl.readPixels(0, 0, width, height, gl.RGBA, gl.UNSIGNED_BYTE, water);
        return water;
      };
      // Freeze the sky and compare the same view with and without the bank history.
      r.env.clouds.update = () => {};
      grab();
      const reflected = grab();
      copy.value = 0;
      const sky = grab();
      delete r.env.clouds.update;
      let changed = 0;
      for (let i = 0; i < sky.length; i += 4) if (Math.abs(reflected[i]! - sky[i]!) > 8) changed++;
      return { share: changed / (width * height), error: gl.getError(), active: copy.value };
    });
    if (result) {
      expect(result.error).toBe(0);
      expect(result.active).toBe(1);
      expect(result.share).toBeGreaterThan(0.01);
    }
    expect(errors).toEqual([]);
  });

  test('Medium\'s open-water skips leave the frame as it was: the same pixels with them off, at the beach, a pier, the quays, a storm and in open water', async ({ page }) => {
    const errors = await boot(page);
    await newGame(page);
    await page.evaluate(() => {
      const g = (window as Api).__gta7;
      g.godMode(true);
      g.setClockRate(0);
      g.game.applySettings({ ...g.game.settings, quality: 'medium' }, false);
    });
    await shadersBuilt(page);
    const views = [
      { name: 'surf', x: 524, z: -150, yaw: Math.PI / 2 + 0.25, pitch: -0.1, hours: 13, weather: 'clear' },
      { name: 'pier', x: 676, z: 44, yaw: -Math.PI / 2 - 0.45, pitch: -0.1, hours: 13, weather: 'clear' },
      { name: 'marina', x: 605, z: 446, yaw: 0.5, pitch: -0.12, hours: 13, weather: 'clear' },
      { name: 'storm surf', x: 524, z: -150, yaw: Math.PI / 2 + 0.25, pitch: -0.1, hours: 14, weather: 'storm' },
      // Straight out: a far shore's boulders on the horizon are not the same to the last digit in two drawings of one frame.
      { name: 'open water', x: 280, z: -740, yaw: Math.PI, pitch: -0.1, hours: 15.5, weather: 'clear' },
    ];
    for (const v of views) {
      await page.evaluate((v) => {
        const g = (window as Api).__gta7;
        g.setTime(v.hours);
        g.setWeather(v.weather, { instant: true });
        g.teleport(v.x, v.z);
        g.setCamera(v.yaw, v.pitch);
      }, v);
      await page.waitForTimeout(1500);
      // The same frame (no time passing) drawn with the skips on, off and on again, read back from the drawing buffer; and a
      // frame 0.4 s later, to show the comparison can tell frames apart.
      const r = await page.evaluate(() => {
        const R = (window as Api).__gta7.game.renderer;
        const sea = R.env.sea;
        // The clouds' map draws another tile every frame, time passing or not, and the sea mirrors it: held still here.
        const clouds = R.env.clouds;
        clouds.update = () => {};
        const gl = R.renderer.getContext() as WebGL2RenderingContext;
        const w = gl.drawingBufferWidth;
        const h = gl.drawingBufferHeight;
        const grab = (skip: number, dt = 0): Uint8Array => {
          sea.uSeaSkip.value = skip;
          R.render(dt, false);
          const px = new Uint8Array(w * h * 4);
          gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, px);
          return px;
        };
        const differing = (a: Uint8Array, b: Uint8Array): number => {
          let n = 0;
          for (let i = 0; i < a.length; i += 4) if (a[i] !== b[i] || a[i + 1] !== b[i + 1] || a[i + 2] !== b[i + 2]) n++;
          return n;
        };
        const on = grab(1);
        const off = grab(0);
        const again = grab(1);
        const later = grab(1, 0.4);
        delete clouds.update;
        sea.uSeaSkip.value = 1;
        return { skip: sea.uSeaSkip.value, offVsOn: differing(on, off), onVsOn: differing(on, again), later: differing(on, later) };
      });
      expect(r.offVsOn, v.name).toBe(0);
      expect(r.onVsOn, v.name).toBe(0);
      expect(r.later, v.name).toBeGreaterThan(1000);
    }
    expect(errors).toEqual([]);
  });
});
