import { expect, test, type Page } from '@playwright/test';

import { boot, newGame, type Api, shadersBuilt } from './helpers';

// Mission 3 cars on the real WebGL renderer: every car kind draws its tinted glass, lamp lenses and the shade under it,
// its first spawn after the warm-up builds no shader program, and the cars come through tier switches and a lost and
// restored WebGL context with their glass and parts, bounded memory and one batched part instance per car in view.

const KINDS = ['compact', 'sedan', 'taxi', 'sports', 'muscle', 'pickup', 'van', 'bus', 'police', 'swat', 'ambulance', 'firetruck'];

/** A quiet noon street: no traffic or pedestrians, the clock stopped, every other vehicle gone. */
async function quietStreet(page: Page, hour = 12): Promise<void> {
  await page.evaluate((hour) => {
    const g = (window as Api).__gta7;
    g.godMode(true);
    g.setClockRate(0);
    g.setTime(hour);
    // applySettings restores the tier's densities. Stop streaming instead, including buses and depot restocks.
    g.sim.ambient = false;
    g.sim.streetCrime.buses = false;
    g.sim.serviceVehicles = false;
    for (const v of [...g.sim.vehicles]) if (v.driver !== g.sim.player) g.sim.removeVehicle(v);
    for (const c of [...g.sim.characters]) if (!c.isPlayer) g.sim.removeCharacter(c);
  }, hour);
}

/**
 * Parks `kinds` pointing away from the camera in two rows of six, 14 and 26 m ahead (well inside the view, and clear
 * of each other whatever their length), the first at slot `first`; kept: owned by a mission. Returns their ids.
 */
async function parkRow(page: Page, kinds: string[], first = 0): Promise<number[]> {
  return page.evaluate(([kinds, first]) => {
    const g = (window as Api).__gta7;
    const cam = g.game.renderer.cameraCtl.camera;
    const dir = cam.getWorldDirection(cam.position.clone());
    const fx = dir.x / Math.hypot(dir.x, dir.z);
    const fz = dir.z / Math.hypot(dir.x, dir.z);
    const p = g.sim.player.pos;
    const w = window as Api;
    w.__row ??= [];
    return (kinds as string[]).map((kind: string, k: number) => {
      const i = (first as number) + k;
      const across = ((i % 6) - 2.5) * 3.4;
      const d = 14 + Math.floor(i / 6) * 12;
      const v = g.sim.spawnVehicle(kind, p.x + fx * d - fz * across, p.z + fz * d + fx * across, Math.atan2(fx, fz));
      v.owner = 'mission';
      v.persistent = true;
      w.__row.push(v);
      return v.id;
    });
  }, [kinds, first] as const);
}

async function clearRow(page: Page): Promise<void> {
  await page.evaluate(() => {
    const g = (window as Api).__gta7;
    for (const v of (window as Api).__row ?? []) g.sim.removeVehicle(v);
    (window as Api).__row = [];
  });
}

/** Per drawn frame: cars whose parts are drawn (in the camera's view), and the under-car shades and lenses drawn. */
async function partCensus(page: Page): Promise<{ inView: number; shades: number; near: number; lensed: number; geometries: number; textures: number }> {
  return page.evaluate(() => {
    const r = (window as Api).__gta7.game.renderer;
    const sphere = r.partSphere.clone();
    let inView = 0;
    // A near car's lenses are faces of its fittings' own mesh, marked with their lamp's id.
    let near = 0;
    let lensed = 0;
    for (const view of r.vehicleViews.values()) {
      const v = view.vehicle;
      if (!v || !view.group.visible) continue;
      sphere.center.set(v.pos.x, v.pos.y + v.spec.height / 2, v.pos.z);
      sphere.radius = Math.hypot(v.spec.length, v.spec.width, v.spec.height) / 2 + 0.5;
      if (!r.frustum.intersectsSphere(sphere)) continue;
      if (v.spec.class !== 'car') continue;
      inView++;
      if (view.isDistant) continue;
      near++;
      const fittings = view.group.getObjectByName('exterior');
      const lamp = fittings?.visible ? fittings.geometry.getAttribute('lamp') : null;
      if (lamp && (lamp.array as Float32Array).some((id: number) => id > 0)) lensed++;
    }
    let shades = 0;
    for (const m of r.vehicleParts.group.children) {
      const part = r.vehicleParts.partOf(m);
      if (!part || !m.visible) continue;
      if (part.material.name === 'vehicle-under-shade') shades += m.count;
    }
    const mem = r.renderer.info.memory;
    return { inView, shades, near, lensed, geometries: mem.geometries, textures: mem.textures };
  });
}

test.describe('GTA 7 mission 3 cars', () => {
  test('every car kind draws tinted glass, lamp lenses and the shade under it, and its first spawn builds no shader program', async ({ page }) => {
    const errors = await boot(page);
    await newGame(page);
    await quietStreet(page);
    expect((await page.evaluate(() => (window as Api).__gta7.state().render.tier))).toBe('high');
    // The first seconds of play compile a few programs of their own (the sky, the sea in view): let them settle.
    await page.waitForTimeout(6000);
    const programs = await page.evaluate(() => (window as Api).__gta7.state().render.programs);
    const keys0 = await page.evaluate(() => (window as Api).__gta7.game.renderer.renderer.info.programs.map((p: Api) => `${p.name}|${p.cacheKey}`));
    // Each kind joins the row in turn and stays (a car removed in view fades out, which is not a first spawn).
    for (const [i, kind] of KINDS.entries()) {
      const [id] = await parkRow(page, [kind], i);
      await page.waitForTimeout(500);
      const v = await page.evaluate((id) => {
        const g = (window as Api).__gta7;
        const view = g.game.renderer.vehicleViews.get(id);
        const glass = view.group.getObjectByName('glass');
        return { programs: g.state().render.programs, near: !view.isDistant, glass: glass?.material?.name, glassVisible: glass?.visible, opacity: glass?.material?.opacity, lamps: view.lamps.length };
      }, id);
      const added = await page.evaluate((k0) => (window as Api).__gta7.game.renderer.renderer.info.programs.map((p: Api) => `${p.name}|${p.cacheKey}`).filter((k: string) => !k0.includes(k)).map((k: string) => k.slice(0, 40) + " ... " + k.slice(-140)), keys0);
      expect(v.programs, `${kind}: no new program (${added.join(' / ')})`).toBe(programs);
      expect(v.near, kind).toBe(true);
      expect(v.glass, kind).toBe('vehicle-glass-high');
      expect(v.glassVisible, kind).toBe(true);
      // Clear glass (GLASS_OPACITY), so the riders and seats show; its Fresnel term closes it at flat angles.
      expect(v.opacity, kind).toBeCloseTo(0.3, 6);
      // Two heads, two tails, and the reversing lamp: one in the middle, or one in each tail lamp of an imported body.
      expect([5, 6], kind).toContain(v.lamps);
    }
    await page.waitForTimeout(800);
    const c = await partCensus(page);
    expect(c.inView).toBe(KINDS.length);
    expect(c.shades).toBe(c.inView);
    expect(c.near).toBeGreaterThanOrEqual(6);
    expect(c.lensed).toBe(c.near);
    expect(errors).toEqual([]);
  });

  test('cars come through tier switches and a lost and restored WebGL context with their glass, parts and memory', async ({ page }) => {
    const errors = await boot(page);
    await newGame(page);
    await quietStreet(page);
    await page.waitForTimeout(3000);
    const cycles: Array<{ geometries: number; textures: number; inView: number; shades: number }> = [];
    for (let cycle = 0; cycle < 4; cycle++) {
      await parkRow(page, KINDS);
      for (const tier of ['high', 'medium', 'low', 'high']) {
        await page.evaluate((tier) => {
          const g = (window as Api).__gta7;
          g.game.applySettings({ ...g.game.settings, quality: tier }, false);
        }, tier);
        await shadersBuilt(page);
        await page.waitForTimeout(500);
      }
      await page.waitForTimeout(800);
      const c = await partCensus(page);
      cycles.push(c);
      // One shade per car whose parts are drawn, and a near one's lenses on its fittings, whatever the tier history.
      expect(c.inView, `cycle ${cycle}`).toBe(KINDS.length);
      expect(c.shades, `cycle ${cycle}`).toBe(c.inView);
      expect(c.lensed, `cycle ${cycle}`).toBe(c.near);
      await clearRow(page);
      await page.waitForTimeout(800);
    }
    // A leak of a single geometry per car would add at least a row's worth in every cycle.
    const steps = cycles.slice(1).map((c, i) => c.geometries - cycles[i]!.geometries);
    expect(Math.min(...steps), `geometries added per cycle: ${steps.join(', ')}`).toBeLessThan(KINDS.length);
    for (const c of cycles.slice(1)) {
      expect(c.geometries).toBeLessThanOrEqual(cycles[0]!.geometries * 1.06);
      expect(c.textures).toBeLessThanOrEqual(cycles[0]!.textures * 1.03);
    }
    // A lost and restored context: every car is drawn again with its glass, and the frame is not blank.
    await parkRow(page, KINDS);
    await page.waitForTimeout(800);
    const before = await partCensus(page);
    expect(before.inView).toBe(KINDS.length);
    await page.evaluate(() => {
      const gl = (window as Api).__gta7.game.renderer.renderer.getContext();
      (window as Api).__lose = gl.getExtension('WEBGL_lose_context');
      (window as Api).__lose.loseContext();
    });
    await page.waitForTimeout(1000);
    await page.evaluate(() => (window as Api).__lose.restoreContext());
    await page.waitForFunction(() => !(window as Api).__gta7.game.contextLost && (window as Api).__gta7.state().render.calls > 0, null, { timeout: 20_000 });
    await shadersBuilt(page);
    await page.waitForTimeout(2500);
    const after = await partCensus(page);
    expect(after.inView).toBe(before.inView);
    expect(after.shades).toBe(after.inView);
    expect(after.lensed).toBe(after.near);
    const drawn = await page.evaluate(() => {
      const g = (window as Api).__gta7;
      const views = [...g.game.renderer.vehicleViews.values()].filter((v: Api) => v.vehicle && (window as Api).__row.includes(v.vehicle));
      return { restored: views.length, glass: views.every((v: Api) => v.group.getObjectByName('glass')?.material?.name === 'vehicle-glass-high'), colors: g.samplePixels().colors, lost: g.game.renderer.renderer.getContext().isContextLost() };
    });
    expect(drawn.lost).toBe(false);
    expect(drawn.restored).toBe(KINDS.length);
    expect(drawn.glass).toBe(true);
    expect(drawn.colors).toBeGreaterThan(6);
    expect(errors).toEqual([]);
  });

  test('a parked car\'s lenses are unlit at noon and glow after dark, with no glow sprite or light of their own', async ({ page }) => {
    const errors = await boot(page);
    await newGame(page);
    await quietStreet(page, 12);
    const [id] = await parkRow(page, ['sedan']);
    const lamps = async (hour: number) => {
      await page.evaluate((h) => (window as Api).__gta7.setTime(h), hour);
      await page.waitForTimeout(600);
      return page.evaluate((id) => {
        const view = (window as Api).__gta7.game.renderer.vehicleViews.get(id);
        return { emissive: view.lamps.map((l: Api) => l.mat.emissiveIntensity), lit: view.lightsOn };
      }, id);
    };
    const noon = await lamps(12);
    expect(noon.emissive.every((e: number) => e === 0)).toBe(true);
    const night = await lamps(23);
    expect(night.lit).toBe(false);
    // Head and tail lenses glow (the reverse lamp stays dark).
    expect(night.emissive.filter((e: number) => e > 0.1).length).toBe(4);
    expect(errors).toEqual([]);
  });
});
