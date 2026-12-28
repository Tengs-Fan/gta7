import { expect, test, type Page } from '@playwright/test';
import { boot, fakePad, newGame, padTap, type Api } from './helpers';

// The full map's legend names each kind of icon as the map draws it; pointing at an icon, or putting it under the cross,
// names it; a legend row hovered or picked with Tab (a category with a pad's Y) lights its icons up, and Esc lets go.

/** A key press, then a few frames for the game to read it. */
async function key(page: Page, k: string): Promise<void> {
  await page.keyboard.press(k);
  await page.waitForTimeout(100);
}

/** Opens the map with M and waits out its 0.25 s input guard. */
async function openMap(page: Page): Promise<void> {
  await page.keyboard.press('KeyM');
  await expect(page.locator('.map-screen')).toBeVisible();
  await page.waitForTimeout(300);
}

/** Where the first POI of `kind` is drawn (CSS px) on the map as it opened, `zoom` steps of 1.5x in (screens/map.ts). */
function poiOnMap(page: Page, kind: string, zoom = 0): Promise<{ x: number; y: number }> {
  return page.evaluate(
    ([kind, zoom]) => {
      const sim = (window as Api).__gta7.sim;
      const b = sim.world.layout.bounds;
      const cx = (b.landMinX + b.beachEndX) / 2;
      const cz = (b.landMinZ + b.landMaxZ) / 2;
      const k = Math.min(innerWidth / (2 * (b.worldMaxX - cx)), innerHeight / (2 * (b.worldMaxZ - cz))) * Math.pow(1.5, zoom);
      const p = sim.world.layout.pois.find((q: { kind: string }) => q.kind === kind);
      return { x: innerWidth / 2 + (p.x - cx) * k, y: innerHeight / 2 + (p.z - cz) * k };
    },
    [kind, zoom] as const,
  );
}

/** The map canvas's colour at (x, y) CSS px. */
function pixel(page: Page, x: number, y: number): Promise<number[]> {
  return page.evaluate(
    ([x, y]) => {
      const c = document.querySelector('.map-screen > canvas') as HTMLCanvasElement;
      const s = c.width / c.getBoundingClientRect().width;
      // Copied out to a canvas of its own: reading the map's own back more than once draws a warning.
      const one = document.createElement('canvas');
      one.width = one.height = 1;
      const ctx = one.getContext('2d')!;
      ctx.drawImage(c, Math.round(x * s), Math.round(y * s), 1, 1, 0, 0, 1, 1);
      return Array.from(ctx.getImageData(0, 0, 1, 1).data);
    },
    [x, y] as const,
  );
}

// Check a rampage disc, 8 px left of centre between the black rim and the R.
function rampageOnMap(page: Page): Promise<{ x: number; y: number }> {
  return page.evaluate(() => {
    const sim = (window as Api).__gta7.sim;
    const b = sim.world.layout.bounds;
    const cx = (b.landMinX + b.beachEndX) / 2;
    const cz = (b.landMinZ + b.landMaxZ) / 2;
    const k = Math.min(innerWidth / (2 * (b.worldMaxX - cx)), innerHeight / (2 * (b.worldMaxZ - cz)));
    const p = sim.pickups.find((p: Api) => p.kind === 'rampage');
    return { x: innerWidth / 2 + (p.pos.x - cx) * k - 8, y: innerHeight / 2 + (p.pos.z - cz) * k };
  });
}

/** The legend's picked row: an icon row's kind, a header's name, '' for none. */
const picked = (page: Page) =>
  page.evaluate(() => {
    const el = document.querySelector('.map-legend .sel') as HTMLElement | null;
    return el ? (el.dataset.kind ?? el.querySelector('.legend-name')!.textContent!) : '';
  });

// Legend tests exercise every district's icons independently of exploration.
test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('gta7.settings.v1', JSON.stringify({ mapLayers: { mist: false } })));
});

const tip = (page: Page) => page.locator('.map-tip');

test.describe('the map legend and icon names', () => {
  test('names each icon as the map draws it, and pointing at the hospital names it beside the pointer', async ({ page }) => {
    const errors = await boot(page);
    await newGame(page);
    await openMap(page);
    for (const name of ['Mama Lou (missions)', 'Gun shop', 'Spray Shack', 'Azur Customs', 'Safehouse (save)', 'Hospital', 'AzurLink station', 'Safehouse garage (for sale)', 'Pier Arcade (for sale)', 'Les Requins turf', 'Hidden package', 'Rampage', 'Paramedic', 'Gull Regatta', 'Coyote Ridge Hill Climb', 'Gravel Gulch scramble', 'You', 'Waypoint']) {
      await expect(page.locator('.legend-row', { hasText: name }).first(), name).toBeAttached();
    }
    // Only what is on the map: not wanted, no police.
    await expect(page.locator('.legend-row', { hasText: 'Police unit' })).toHaveCount(0);
    await expect(page.locator('.legend-cat')).toHaveText([/Missions/i, /Shops/i, /Places/i, /Properties/i, /Gang turf/i, /Collectibles/i, /Activities/i, /Live markers/i]);
    // Each row draws its icon.
    const painted = await page.evaluate(() =>
      [...document.querySelectorAll('.legend-row')].map((row) => {
        const c = row.querySelector('canvas')!;
        const d = c.getContext('2d')!.getImageData(0, 0, c.width, c.height).data;
        let n = 0;
        for (let i = 3; i < d.length; i += 4) if (d[i]! > 128) n++;
        return [(row as HTMLElement).dataset.kind, n] as const;
      }),
    );
    console.log(painted.map(([k, n]) => `${k}: ${n} px`).join(', '));
    // Any icon, the smallest a taxi fare's or an officer's pip (about 28 px; at least 84 for the rows shown here).
    for (const [k, n] of painted) expect(n, k).toBeGreaterThan(20);

    const at = await poiOnMap(page, 'hospital');
    await page.mouse.move(at.x, at.y);
    await expect(tip(page)).toBeVisible();
    await expect(tip(page)).toContainText('Hospital');
    await expect(tip(page)).toContainText('Saint-Azur General');
    const box = (await tip(page).boundingBox())!;
    expect(Math.abs(box.x - (at.x + 16))).toBeLessThan(2);
    expect(Math.abs(box.y - (at.y + 16))).toBeLessThan(2);
    // Open sea south of the city: nothing to name.
    await page.mouse.move(at.x, 640);
    await expect(tip(page)).toBeHidden();
    // A click there still sets a waypoint.
    await page.mouse.click(at.x, 640);
    expect(await page.evaluate(() => (window as Api).__gta7.game.hud.waypoint)).not.toBeNull();
    expect(errors).toEqual([]);
  });

  test('package rings only appear when checking progress, even on a complete city save', async ({ page }) => {
    const errors = await boot(page, '/?intro=0', { plan: 'city' });
    await newGame(page);
    await openMap(page);
    const gold = () => page.evaluate(() => {
      const c = document.querySelector('.map-screen > canvas') as HTMLCanvasElement;
      const copy = document.createElement('canvas');
      copy.width = c.width;
      copy.height = c.height;
      const ctx = copy.getContext('2d')!;
      ctx.drawImage(c, 0, 0);
      const d = ctx.getImageData(0, 0, c.width, c.height).data;
      let n = 0;
      for (let i = 0; i < d.length; i += 4) if (d[i] === 245 && d[i + 1] === 205 && d[i + 2] === 128) n++;
      return n;
    });
    const before = await gold();
    expect(before).toBeLessThan(20);
    await page.evaluate(() => (window as Api).__gta7.sim.progress.packages.push(...Array.from({ length: 20 }, (_, i) => i)));
    await expect(page.locator('.legend-row[data-kind="packageFound"]')).toBeAttached();
    expect(await gold()).toBe(before);
    await page.locator('.map-legend-toggle').click();
    await page.locator('.legend-row[data-kind="package"]').hover();
    await expect(page.locator('.map-checklist')).toContainText('All packages found');
    expect(await gold()).toBeGreaterThan(100);
    await page.mouse.move(600, 640);
    await expect(page.locator('.map-checklist')).toContainText('CHECKLIST');
    expect(await gold()).toBe(before);
    expect(errors).toEqual([]);
  });

  test('a legend row hovered lights its icons up and fades the rest; Tab picks the rows in turn', async ({ page }) => {
    const errors = await boot(page);
    await newGame(page);
    await openMap(page);
    // A rampage's red, the pixel to watch, with the pointer on the map away from the legend.
    const spot = await rampageOnMap(page);
    await page.mouse.move(600, 640);
    await page.waitForTimeout(150);
    const lit = await pixel(page, spot.x, spot.y);
    console.log('rampage', spot, lit);
    expect(lit[0]).toBeGreaterThan(220);
    expect(lit[1]).toBeLessThan(80);
    await page.locator('.map-legend-toggle').click();
    const hovered = async (name: string) => {
      await page.locator('.legend-row', { hasText: name }).hover();
      await page.waitForTimeout(150);
      return (await pixel(page, spot.x, spot.y))[0]!;
    };
    const faded = await hovered('Hospital');
    console.log('faded while the hospital row is hovered', faded);
    expect(faded).toBeLessThan(lit[0]! - 80);
    expect(await hovered('Rampage')).toBeGreaterThan(220);
    expect(await hovered('Hidden package clues')).toBeGreaterThan(220);
    const list = page.locator('.map-checklist');
    await expect(list).toContainText('Left to find by area');
    const totals = await list.locator('.check-row b').allTextContents();
    expect(totals.map(Number).reduce((a, b) => a + b, 0)).toBe(20);
    await page.screenshot({ path: 'test-results/map-legend-clues.png' });
    // A row with no icon drawn leaves the map as it is: turf (drawn as an area), a category switched off (3: places).
    expect(await hovered('Les Requins turf')).toBeGreaterThan(220);
    await expect(list).toContainText('CHECKLIST');
    await key(page, 'Digit3');
    expect(await hovered('Hospital')).toBeGreaterThan(220);
    await key(page, 'Digit3');

    // With the keyboard: Tab steps through the headers and the icons, and picked, a row lights up as hovered.
    await page.mouse.move(600, 640);
    await key(page, 'Tab');
    await expect(page.locator('.legend-cat.sel')).toContainText('Missions');
    expect((await pixel(page, spot.x, spot.y))[0]).toBeLessThan(lit[0]! - 80);
    await key(page, 'Tab');
    await expect(page.locator('.legend-row.sel')).toHaveText('Mama Lou (missions)');
    await key(page, 'Tab');
    await key(page, 'Tab');
    await expect(page.locator('.legend-row.sel')).toHaveText('Fuel & charging');
    await key(page, 'Tab');
    await expect(page.locator('.legend-row.sel')).toHaveText('Gun shop');
    await page.screenshot({ path: 'test-results/map-legend-tab.png' });
    expect(errors).toEqual([]);
  });

  test('Shift+Tab steps the legend back, through none; Esc lets go of a pick, then closes the map; the focus stays put', async ({ page }) => {
    const errors = await boot(page);
    await newGame(page);
    await openMap(page);
    const spot = await rampageOnMap(page);
    await page.mouse.move(600, 640);
    const lit = (await pixel(page, spot.x, spot.y))[0]!;
    const focus = () => page.evaluate(() => `${document.activeElement?.tagName}#${document.activeElement?.id}`);
    const focused = await focus();
    const steps: string[] = [];
    for (const k of ['Tab', 'Tab', 'Shift+Tab', 'Shift+Tab', 'Shift+Tab']) {
      await key(page, k);
      steps.push(await picked(page));
    }
    // Back past the first row to none, and on round to the last.
    expect(steps).toEqual(['Missions', 'contact:lou', 'Missions', '', 'waypoint']);
    expect(await focus()).toBe(focused);
    await key(page, 'Shift+Tab');
    await key(page, 'Shift+Tab');
    expect(await focus()).toBe(focused);
    // Up to the live markers' header, which fades the rampage; nothing else opened over the map (the phone, the pause menu).
    expect(await picked(page)).toBe('Live markers');
    expect((await pixel(page, spot.x, spot.y))[0]).toBeLessThan(lit - 80);
    expect(await page.evaluate(() => (window as Api).__gta7.game.menus.top.el.classList.contains('map-screen'))).toBe(true);
    await expect(page.locator('.phone-screen')).toHaveCount(0);
    // Esc lets go of the row: the map stays open and unfaded; a second Esc closes it, back to play.
    await key(page, 'Escape');
    expect(await picked(page)).toBe('');
    await expect(page.locator('.map-screen')).toBeVisible();
    expect((await pixel(page, spot.x, spot.y))[0]).toBeGreaterThan(220);
    await key(page, 'Escape');
    await expect(page.locator('.map-screen')).toHaveCount(0);
    expect(await page.evaluate(() => (window as Api).__gta7.state().menuOpen)).toBe(false);
    expect(errors).toEqual([]);
  });

  test("a pad's Y picks the categories in turn, then none, lighting each one's icons; X switches it; B lets go, then closes", async ({ page }) => {
    await fakePad(page);
    const errors = await boot(page);
    await newGame(page);
    await padTap(page, 8); // Back: the map
    await expect(page.locator('.map-screen')).toBeVisible();
    await page.waitForTimeout(350);
    const spot = await rampageOnMap(page);
    const lit = (await pixel(page, spot.x, spot.y))[0]!;
    expect(lit).toBeGreaterThan(220);
    const steps: string[] = [];
    await expect(page.locator('.check-body')).toBeHidden();
    await padTap(page, 2);
    await expect(page.locator('.check-body')).toBeVisible();
    await padTap(page, 2);
    await expect(page.locator('.check-body')).toBeHidden();
    for (let i = 0; i < 8; i++) {
      await padTap(page, 3);
      const p = await picked(page);
      steps.push(p);
      // Collectibles lights the rampages, and turf, drawn as areas, leaves the map as it is; any other category fades them.
      const r = (await pixel(page, spot.x, spot.y))[0]!;
      if (['Collectibles', 'Gang turf', ''].includes(p)) expect(r, p).toBeGreaterThan(220);
      else expect(r, p).toBeLessThan(lit - 80);
    }
    expect(steps).toEqual(['Missions', 'Shops', 'Places', 'Properties', 'Gang turf', 'Collectibles', 'Activities', '']);
    // Round again to Collectibles, and X switches it off.
    for (let i = 0; i < 6; i++) await padTap(page, 3);
    expect(await picked(page)).toBe('Collectibles');
    await expect(page.locator('.map-checklist')).toContainText('Left to find by area');
    await padTap(page, 2);
    expect(await page.evaluate(() => (window as Api).__gta7.game.settings.mapLayers)).toEqual({ mist: false, collectibles: false });
    // R3 switches mist independently of the picked category.
    await padTap(page, 11);
    await expect(page.locator('.map-mist')).toHaveAttribute('aria-pressed', 'true');
    expect(await page.evaluate(() => (window as Api).__gta7.game.settings.mapLayers)).toEqual({ mist: true, collectibles: false });
    // B lets go of it, the map open; B again closes it.
    await padTap(page, 1);
    expect(await picked(page)).toBe('');
    await expect(page.locator('.map-screen')).toBeVisible();
    await padTap(page, 1);
    await expect(page.locator('.map-screen')).toHaveCount(0);
    expect(errors).toEqual([]);
  });

  test('with the keys, the icon under the cross is named beside it', async ({ page }) => {
    const errors = await boot(page);
    await newGame(page);
    await openMap(page);
    // A waypoint one arrow step (60 px) right of the cross, then the pointer at rest on empty sea.
    await page.mouse.click(700, 360);
    await page.mouse.move(1100, 620);
    await expect(tip(page)).toBeHidden();
    // An arrow key pans the waypoint onto the cross, and the tip names it there, with the pointer still where it was. The key
    // goes down and up in one task: keyboard.press sends the two apart, and a game that polls between them sees the key held
    // for a frame and pans on by 0.8 x 720 px/s x 33 ms = 19 px, past the icon.
    await page.evaluate(() => {
      for (const type of ['keydown', 'keyup']) (document.activeElement ?? document.body).dispatchEvent(new KeyboardEvent(type, { code: 'ArrowRight', key: 'ArrowRight', bubbles: true, cancelable: true }));
    });
    await expect(tip(page)).toContainText('Waypoint');
    const at = async () => {
      const box = (await tip(page).boundingBox())!;
      expect(Math.abs(box.x - (640 + 16))).toBeLessThan(2);
      expect(Math.abs(box.y - (360 + 16))).toBeLessThan(2);
    };
    await at();
    await page.waitForTimeout(1000);
    await expect(tip(page)).toContainText('Waypoint');
    // Zooming with + keeps the cross on it, still named there.
    await key(page, 'Equal');
    await expect(tip(page)).toContainText('Waypoint');
    await at();
    expect(errors).toEqual([]);
  });
});

test.describe('icon names on a HiDPI screen', () => {
  test.use({ deviceScaleFactor: 2 });

  test('pointing at the hospital names it zoomed in too, at its size in CSS px', async ({ page }) => {
    const errors = await boot(page);
    await newGame(page);
    await openMap(page);
    await key(page, 'Equal');
    await key(page, 'Equal');
    const at = await poiOnMap(page, 'hospital', 1);
    // Just inside the icon's edge (its disc's radius is 11 px at the map's 18 px).
    await page.mouse.move(at.x + 9, at.y + 7);
    await expect(tip(page)).toContainText('Hospital');
    await page.mouse.move(at.x + 20, at.y + 20);
    // Off it, nothing or what else stands there (a corner shop, on the Bend) is named.
    await expect.poll(async () => (await tip(page).isVisible()) && (await tip(page).textContent())!.includes('Hospital')).toBe(false);
    expect(errors).toEqual([]);
  });
});
