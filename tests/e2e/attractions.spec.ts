import { expect, test } from '@playwright/test';
import { boot, newGame, state, type Api } from './helpers';

// Hollister Farm and Eternal Palms Cemetery (src/world/attractions.ts), played with real keys.
test.describe('the attractions', () => {
  test('a car driven into the corn maze lays the corn flat, and the HUD names the farm', async ({ page }) => {
    const errors = await boot(page);
    await newGame(page);
    const start = await page.evaluate(() => {
      const g = (window as Api).__gta7;
      g.godMode(true);
      g.setTime(11);
      const farm = g.sim.world.layout.attractions.find((a: { kind: string }) => a.kind === 'farm');
      // The farm's rectangles lie in its block's own frame: he starts west of its rows and drives along that.
      const f = farm.frame;
      const m = farm.anchors.mazes[0];
      const [lx, lz] = [m.rect.minX - 6, m.rect.minZ + 4.5 * m.cell + 1];
      const [x, z] = [f.x + f.cos * lx + f.sin * lz, f.z - f.sin * lx + f.cos * lz];
      const yaw = Math.PI / 2 + f.rot;
      g.teleport(x, z);
      g.spawnVehicle('muscle', true);
      g.place(x, z, yaw);
      g.setCamera(yaw, -0.1);
      const w = window as unknown as { __corn: number };
      g.sim.events.on('propBroken', (e: { index: number }) => {
        if (g.sim.world.layout.props[e.index].kind === 'corn') w.__corn++;
      });
      return { x, z };
    });
    // (The car came by way of the street, and may have gone through the corn as it was put here.)
    await page.waitForTimeout(500);
    await page.evaluate(() => ((window as unknown as { __corn: number }).__corn = 0));
    await page.keyboard.down('w');
    await expect.poll(() => page.evaluate(() => (window as unknown as { __corn: number }).__corn), { timeout: 8000 }).toBeGreaterThanOrEqual(5);
    await page.keyboard.up('w');
    const s = await state(page);
    expect(s.player.vehicle).toBe('muscle');
    expect(Math.hypot(s.player.x - start.x, s.player.z - start.z)).toBeGreaterThan(8);
    await expect(page.locator('body')).toContainText('Hollister Farm');
    expect(errors).toEqual([]);
  });

  test('on foot in the cemetery, E at an epitaph stone reads it out and counts it', async ({ page }) => {
    const errors = await boot(page);
    await newGame(page);
    const at = await page.evaluate(() => {
      const g = (window as Api).__gta7;
      g.setTime(16);
      const c = g.sim.world.layout.attractions.find((a: { kind: string }) => a.kind === 'cemetery');
      const e = c.anchors.epitaphs[0];
      // A few steps east of the stone's marker, between its row and the next: the player walks west up to it.
      g.teleport(e.x + 3, e.z);
      g.setCamera(-Math.PI / 2, -0.2);
      return e;
    });
    expect(at).toBeTruthy();
    await page.keyboard.down('w');
    await expect.poll(() => page.evaluate(() => (window as Api).__gta7.sim.interactions.prompt()), { timeout: 6000 }).toBe('Press E to read');
    await page.keyboard.up('w');
    await page.keyboard.press('e');
    await expect(page.locator('body')).toContainText('EPITAPHS 1/12');
    await expect(page.locator('body')).toContainText('HERE LIES GARY');
    const read = await page.evaluate(() => {
      const g = (window as Api).__gta7;
      return g.sim.interactions.markers.filter((m: { kind: string; id: string }) => m.kind === 'epitaph' && m.id.endsWith(':read')).length;
    });
    expect(read).toBe(1);
    expect(errors).toEqual([]);
  });
});
