import { expect, test } from '@playwright/test';
import { CROWN_LENGTH, crownPoint } from '../../src/world/country/crownRoute';
import { boot, newGame, shadersBuilt, type Api } from './helpers';

test('Coyote Pass and the Crown Range draw within 16 fragment samplers through quality changes', async ({ page }) => {
  // Exercise the 16-unit path even when the host GPU exposes 32.
  await page.addInitScript(() => {
    const proto = WebGL2RenderingContext.prototype;
    const get = proto.getParameter;
    proto.getParameter = function (key: number) {
      return key === this.MAX_TEXTURE_IMAGE_UNITS ? 16 : get.call(this, key);
    };
  });
  const errors = await boot(page, '/?intro=0', { plan: 'city' });
  await newGame(page);
  await page.evaluate(() => {
    const g = (window as Api).__gta7;
    g.godMode(true);
    g.setClockRate(0);
    g.setTime(14);
    g.spawnVehicle('sports');
    g.place(-1340, 84, -Math.PI / 2);
  });
  const pass = Array.from({ length: 25 }, (_, i) => crownPoint(CROWN_LENGTH * (1 - i / 24), -2.4));
  for (const tier of ['high', 'medium', 'low']) {
    await page.evaluate(q => (window as Api).__gta7.game.renderer.setQuality(q), tier);
    await shadersBuilt(page);
    const result = await page.evaluate(async (route) => {
      const g = (window as Api).__gta7;
      const r = g.game.renderer;
      const gl: WebGL2RenderingContext = r.renderer.getContext();
      const drawn = new Set<number>();
      const range = new Set<number>();
      let at = 0;
      const types: number[] = [gl.SAMPLER_2D, gl.SAMPLER_CUBE, gl.SAMPLER_3D, gl.SAMPLER_2D_ARRAY, gl.SAMPLER_2D_SHADOW, gl.SAMPLER_CUBE_SHADOW];
      const samplers = (program: WebGLProgram) => {
        let n = 0;
        for (let i = 0; i < gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS); i++) {
          const u = gl.getActiveUniform(program, i)!;
          if (types.includes(u.type)) n += u.size;
        }
        return n;
      };
      for (const m of r.country.group.children) {
        if (m.name === 'country-grass') m.onAfterRender = () => drawn.add(at);
        if (m.name === 'crown-range') m.onAfterRender = () => range.add(at);
      }
      for (at = -1340; at >= -1740; at -= 20) {
        g.place(at, 84, -Math.PI / 2);
        g.setCamera(-Math.PI / 2, -0.09);
        await new Promise(requestAnimationFrame);
        await new Promise(requestAnimationFrame);
      }
      const samples = drawn.size;
      range.clear();
      let gradeError = 0;
      for (const [i, p] of route.entries()) {
        at = i;
        const h = p.heading + Math.PI;
        g.place(p.x, p.z, h);
        g.setCamera(h, -0.08);
        await new Promise(requestAnimationFrame);
        await new Promise(requestAnimationFrame);
        gradeError = Math.max(gradeError, Math.abs(g.sim.player.pos.y - p.y));
      }
      const passSamples = range.size;
      g.place(118, -292, Math.PI);
      g.setCamera(Math.PI, -0.05);
      g.setTime(19.35);
      await new Promise(requestAnimationFrame);
      await new Promise(requestAnimationFrame);
      const slots: Record<string, number> = {};
      for (const { name, program } of r.renderer.info.programs) {
        if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw Error('Failed to link ' + name);
        slots[name] = Math.max(slots[name] ?? 0, samplers(program));
      }
      const over = Object.entries(slots).filter(([, n]) => n > 16);
      return { over, samples, passSamples, gradeError, error: gl.getError(), park: slots['ground-park'], land: slots['ground-grass'], software: r.software };
    }, pass);
    console.log(tier, result);
    expect(result.samples).toBe(21);
    expect(result.passSamples).toBe(pass.length);
    expect(result.gradeError).toBeLessThan(1);
    if (!result.software) {
      expect(result.park).toBeGreaterThan(0);
      expect(result.land).toBeGreaterThan(0);
    }
    expect(result.over).toEqual([]);
    expect(result.error).toBe(0);
  }
  expect(errors).toEqual([]);
});
