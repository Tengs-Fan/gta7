import { expect, test, type Page } from '@playwright/test';
import { boot, newGame, state, type Api } from './helpers';

/** Headless Chromium that grants pointer lock can stop delivering frames, so these tests refuse it. */
async function refusePointerLock(page: Page): Promise<void> {
  await page.addInitScript(() => {
    HTMLCanvasElement.prototype.requestPointerLock = function () {
      throw new DOMException('pointer lock disabled under automation', 'NotSupportedError');
    };
  });
}

/** Stands the player on a marker. */
async function placeAt(page: Page, find: string): Promise<void> {
  await page.evaluate((src) => {
    const g = (window as Api).__gta7;
    const m = new Function('g', `return (${src})(g)`)(g);
    g.place(m.x, m.z);
  }, find);
  await page.waitForTimeout(300);
}

/** Waits for the game to draw `n` more frames: the HUD lays out a resize or a new line in its next update. */
async function settle(page: Page, n = 3): Promise<void> {
  const from = await page.evaluate(() => (window as Api).__gta7.state().frames as number);
  await page.waitForFunction((f) => (window as Api).__gta7.state().frames >= f, from + n);
}

/**
 * Puts up a title card and waits until it shows. A slow machine draws few frames and the HUD's clock
 * runs in frames (0.1 s at most each), so the last card can still be up, keeping the next one waiting.
 */
async function titleCard(page: Page, card: { text: string; sub: string; style: string }): Promise<void> {
  await page.waitForFunction(() => !document.querySelector('.big')!.classList.contains('show'));
  await page.evaluate((c) => (window as Api).__gta7.sim.events.emit('big', { ...c, duration: 1 }), card);
  await page.waitForFunction(() => document.querySelector('.big')!.classList.contains('show'));
}

const LOU_MARKER = "(g) => g.sim.interactions.markers.find((m) => m.kind === 'mission' && m.ref === 'wheels')";
const GUN_MARKER = "(g) => g.sim.interactions.markers.find((m) => m.kind === 'gunshop')";

test.describe('GTA 7 onboarding', () => {
  test('New Game from / opens on the bus, then gets the phone call: Wheels starts and Mama Lou sets the first objective', async ({ page }) => {
    await refusePointerLock(page);
    const errors = await boot(page, '/');
    const t0 = Date.now();
    await newGame(page);
    await expect(page.locator('.hud.scene')).toBeVisible({ timeout: 3000 });
    await page.waitForFunction(() => (window as Api).__gta7.state().mission === 'wheels', null, { timeout: Math.max(1000, 14_000 - (Date.now() - t0)) });
    await expect(page.locator('.subtitle')).toContainText('Mama Lou', { timeout: Math.max(1000, 17_000 - (Date.now() - t0)) });
    await page.waitForFunction(() => (window as Api).__gta7.state().objective === 'Steal a car', null, { timeout: Math.max(1000, 29_000 - (Date.now() - t0)) });
    await expect(page.locator('.hud.scene')).toHaveCount(0);
    await expect(page.locator('.objective')).toContainText('Steal a car');
    expect(errors).toEqual([]);
  });

  test('with ?intro=0 nothing starts: the pink route and the next-step line lead to Lou instead', async ({ page }) => {
    await refusePointerLock(page);
    const errors = await boot(page);
    await newGame(page);
    // On screen, not only in the page: both keep their text after they fade.
    const strip = page.locator('.objective.next.show:not(.held)');
    await expect(strip).toHaveText('Mama Lou has work: find the L on your radar');
    await expect.poll(() => strip.evaluate((e) => Number(getComputedStyle(e).opacity))).toBeGreaterThan(0.5);
    // The welcome says hello and names the key; it leaves Lou to the line.
    const help = page.locator('.help.show');
    await expect(help).toContainText('Welcome to San Azura. Steal a ride with');
    await expect.poll(() => help.evaluate((e) => Number(getComputedStyle(e).opacity))).toBeGreaterThan(0.5);
    await expect(help).not.toContainText('Lou');
    const hud = await page.evaluate(() => {
      const h = (window as Api).__gta7.game.hud;
      return { waypoint: h.waypoint, color: h.routeColor, route: h.route.length };
    });
    expect(hud).toEqual({ waypoint: null, color: '#ff4fa3', route: expect.any(Number) });
    expect(hud.route).toBeGreaterThan(2);
    await page.waitForTimeout(10_000);
    expect((await state(page)).mission).toBe(null);
    expect(errors).toEqual([]);
  });

  test('the next-step line keeps to two lines at 768-900 px wide and steps aside for a line of dialogue', async ({ page }) => {
    await refusePointerLock(page);
    await page.setViewportSize({ width: 800, height: 600 });
    const errors = await boot(page);
    await newGame(page);
    const strip = page.locator('.objective.next');
    await expect(strip).toHaveClass(/show/);
    await expect(strip).toHaveText('Mama Lou has work: find the L on your radar');
    // Lou's line, and the longest contact's, in the narrowest band of the 220 px radar's layout.
    for (const [w, text] of [
      [800, 'Mama Lou has work: find the L on your radar'],
      [768, 'Vera Salgado has work: find the V on your radar'],
      [898, 'Vera Salgado has work: find the V on your radar'],
    ] as const) {
      await page.setViewportSize({ width: w, height: 600 });
      await page.evaluate((t) => (document.querySelector('.objective')!.textContent = t), text);
      await settle(page);
      const lines = await strip.evaluate((e) => {
        const r = document.createRange();
        r.selectNodeContents(e);
        return new Set([...r.getClientRects()].map((q) => Math.round(q.top))).size;
      });
      expect(lines, `${w} px: ${text}`).toBeLessThanOrEqual(2);
    }
    await page.setViewportSize({ width: 800, height: 600 });
    // Lou's longest kind of line: the strip waits under it, unseen; the line stands where it was.
    await page.evaluate(() =>
      (window as Api).__gta7.sim.events.emit('subtitle', { speaker: 'Mama Lou', text: 'Kai Navarro! Six years inside and not one postcard. You need money, I need cars. Bring me one, baby!', duration: 3 }),
    );
    await expect(strip).toHaveClass(/held/);
    await expect.poll(() => strip.evaluate((e) => Number(getComputedStyle(e).opacity))).toBeLessThan(0.05);
    const sub = (await page.locator('.subtitle').boundingBox())!;
    expect(sub.y + sub.height).toBeLessThanOrEqual(600);
    // Back after the line, in the place the line had: the two never show over each other.
    await expect(strip).not.toHaveClass(/held/, { timeout: 5000 });
    await expect.poll(() => strip.evaluate((e) => Number(getComputedStyle(e).opacity))).toBeGreaterThan(0.5);
    expect(await page.locator('.subtitle').evaluate((e) => Number(getComputedStyle(e).opacity))).toBeLessThan(0.05);
    expect(errors).toEqual([]);
  });

  test("the mission offer card at Lou's marker, the plain label at the gun shop", async ({ page }) => {
    await refusePointerLock(page);
    const errors = await boot(page);
    await newGame(page);
    await placeAt(page, LOU_MARKER);
    const prompt = page.locator('.prompt');
    await expect(prompt).toHaveClass(/card/);
    for (const text of ['Wheels', 'Mama Lou needs a car', '$500', 'Mama Lou']) await expect(prompt).toContainText(text);
    await expect(prompt.locator('kbd')).toHaveText('E');
    await placeAt(page, GUN_MARKER);
    await expect(prompt).toContainText('Bang Bang');
    await expect(prompt).not.toHaveClass(/card/);
    expect(errors).toEqual([]);
  });

  test('on a gamepad the prompts show pad buttons, not keyboard keys', async ({ page }) => {
    await refusePointerLock(page);
    await page.addInitScript(() => {
      const pad = {
        id: 'Test Pad (STANDARD GAMEPAD)',
        index: 0,
        connected: true,
        mapping: 'standard',
        timestamp: 0,
        axes: [0, 0, 0, 0],
        buttons: Array.from({ length: 17 }, () => ({ pressed: false, touched: false, value: 0 })),
      };
      (window as Api).__pad = pad;
      Object.defineProperty(navigator, 'getGamepads', { value: () => [pad, null, null, null], configurable: true });
    });
    const errors = await boot(page);
    await newGame(page);
    // A tap on LB (no weapon to switch to) makes the pad the active device.
    await page.evaluate(() => ((window as Api).__pad.buttons[4].pressed = true));
    await page.waitForTimeout(150);
    await page.evaluate(() => ((window as Api).__pad.buttons[4].pressed = false));
    await page.waitForFunction(() => (window as Api).__gta7.game.hud.device === 'pad');
    await expect(page.locator('.help kbd.pad-y')).toHaveText('Y');
    await placeAt(page, LOU_MARKER);
    const prompt = page.locator('.prompt');
    await expect(prompt).toContainText('Wheels');
    await expect(prompt.locator('kbd.dpad')).toHaveCount(1);
    expect(await prompt.locator('kbd').allTextContents()).not.toContain('E');
    // Next to a car: the vehicle prompt names Y.
    await page.evaluate(() => {
      const g = (window as Api).__gta7;
      g.spawnVehicle('sedan', false);
      const v = g.sim.vehicles[g.sim.vehicles.length - 1];
      g.place(v.pos.x + Math.cos(v.heading) * 2.3, v.pos.z - Math.sin(v.heading) * 2.3);
    });
    await expect(prompt).toContainText('to get in the Velora');
    await expect(prompt.locator('kbd.pad-y')).toHaveText('Y');
    expect(errors).toEqual([]);
  });

  test('subtitles never collide with the title card, the radar, the objective or a prompt, at any common size', async ({ page }) => {
    await refusePointerLock(page);
    const errors = await boot(page);
    await newGame(page);
    await page.evaluate(() => (window as Api).__gta7.godMode(true));
    const text = 'Kai Navarro! Six years inside and not one postcard. You need money, I need cars. Bring me one, baby!';
    expect(text.length).toBe(100);
    type Box = { x: number; y: number; width: number; height: number };
    const overlap = (a: Box, b: Box) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
    const box = async (sel: string) => (await page.locator(sel).boundingBox())!;
    const line = (t: string) =>
      page.evaluate((s) => (window as Api).__gta7.sim.events.emit('subtitle', { speaker: 'Mama Lou', text: s, duration: 6 }), t);
    const SIZES = [
      [1920, 1080],
      [1366, 768],
      [1280, 720],
      [1024, 768],
      [1366, 560],
      [1024, 560],
      [1366, 400],
      [1024, 400],
      [740, 800],
      [721, 700],
      [700, 600],
    ] as const;
    /** Short and narrow: the line takes more lines and the title card has less room above it. */
    const SHORT = [
      [850, 480],
      [800, 500],
      [768, 450],
      [700, 450],
      [640, 480],
    ] as const;
    // A mission starting: its title card and the first line, with the longest objective in the story.
    for (const [width, height] of [...SIZES, ...SHORT]) {
      const at = `${width}x${height}`;
      await page.setViewportSize({ width, height });
      await titleCard(page, { text: 'THE BIG SCORE', sub: 'Dex Moreau', style: 'title' });
      await page.evaluate(() => (window as Api).__gta7.sim.events.emit('objective', { text: 'Hold the bank entrance while the vault opens' }));
      await line(text);
      await settle(page);
      // (Where the card stands does not depend on it still showing: only its opacity does.)
      const [radar, sub, obj, title, titleSub] = await Promise.all(['.radar', '.subtitle', '.objective', '.big .t', '.big .s'].map(box));
      expect(sub.width, at).toBeGreaterThan(200);
      expect(overlap(sub, title) || overlap(sub, titleSub), `subtitle vs title card at ${at}`).toBe(false);
      expect(overlap(sub, radar), `subtitle vs radar at ${at}`).toBe(false);
      expect(overlap(obj, radar), `objective vs radar at ${at}`).toBe(false);
      // The line has the bottom centre: the objective waits under it, unseen, or stands clear of it.
      const objSeen = await page.locator('.objective').evaluate((e) => e.classList.contains('show') && !e.classList.contains('held'));
      if (objSeen) expect(overlap(obj, sub), `objective vs subtitle at ${at}`).toBe(false);
      await expect(page.locator('.objective.held'), at).toHaveCount(1);
      // Inside the window.
      expect(sub.x).toBeGreaterThanOrEqual(0);
      expect(sub.x + sub.width).toBeLessThanOrEqual(width);
    }
    // A line up while standing on a marker (a mission failed at its contact before the intro was done):
    // the offer card, and a plain prompt, stay above it, all of their lines readable.
    for (const [marker, sel] of [
      [LOU_MARKER, '.prompt .card-start'],
      [GUN_MARKER, '.prompt'],
    ] as const) {
      await placeAt(page, marker);
      for (const [width, height] of SIZES) {
        const at = `${width}x${height}`;
        await page.setViewportSize({ width, height });
        await line(text);
        await settle(page);
        const [radar, sub, prompt, key] = await Promise.all(['.radar', '.subtitle', '.prompt', sel].map(box));
        expect(overlap(prompt, sub), `${sel} vs subtitle at ${at}`).toBe(false);
        expect(overlap(key, sub), `${sel} line vs subtitle at ${at}`).toBe(false);
        expect(overlap(prompt, radar), `${sel} vs radar at ${at}`).toBe(false);
        expect(prompt.y, at).toBeGreaterThanOrEqual(0);
      }
      // The line gone, the prompt has not moved: it stands at the top left, under the district's name.
      await page.evaluate(() => (window as Api).__gta7.sim.events.emit('subtitle', { speaker: '', text: '', duration: 0 }));
      // (Or under the shop's one-time hint, which comes and goes here: both are read in the same moment.)
      const { x, y, top } = await page.evaluate(() => {
        const at = (sel: string) => document.querySelector(sel)!.getBoundingClientRect();
        const help = at('.help');
        return { x: at('.prompt').x, y: at('.prompt').y, top: help.height > 0 ? help.bottom : 50 };
      });
      expect(x).toBeLessThanOrEqual(26);
      expect(y).toBeGreaterThanOrEqual(top);
      expect(y).toBeLessThan(top + 30);
    }
    expect(errors).toEqual([]);
  });

  test("a title card over Lou's offer card (MISSION PASSED on her marker) stays above it where both fit", async ({ page }) => {
    await refusePointerLock(page);
    const errors = await boot(page);
    await newGame(page);
    await page.evaluate(() => (window as Api).__gta7.godMode(true));
    await placeAt(page, LOU_MARKER);
    type Box = { x: number; y: number; width: number; height: number };
    const overlap = (a: Box, b: Box) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
    // What is drawn: the glyphs of the title and its sub-line, the offer card's panel.
    const drawn = () =>
      page.evaluate(() => {
        const text = (sel: string) => {
          const e = document.querySelector(sel)!;
          const r = document.createRange();
          r.selectNodeContents(e);
          const b = r.getBoundingClientRect();
          // The range's height is the font's ascent and descent, empty above the capitals; the letters stay in their lines.
          const line = e.getBoundingClientRect();
          const y = Math.max(b.y, line.y);
          return { x: b.x, y, width: b.width, height: Math.min(b.bottom, line.bottom) - y };
        };
        const p = document.querySelector('.prompt')!.getBoundingClientRect();
        return { title: text('.big .t'), sub: text('.big .s'), prompt: { x: p.x, y: p.y, width: p.width, height: p.height } };
      });
    // Below about 480 px tall the card (some 180 px from 150 px up) leaves no room for it.
    for (const [width, height] of [
      [1920, 1080],
      [1366, 768],
      [1280, 720],
      [1366, 560],
      [1280, 600],
      [1024, 600],
      [1024, 560],
      [900, 500],
      [800, 500],
      [700, 600],
      [640, 480],
    ] as const) {
      const at = `${width}x${height}`;
      await page.setViewportSize({ width, height });
      await titleCard(page, { text: 'MISSION PASSED', sub: '$500', style: 'passed' });
      await settle(page);
      await expect(page.locator('.prompt.card')).toContainText('Wheels');
      const d = await drawn();
      // Beside the card, below it, or (where it fits nowhere) with the card stepped aside while the title is up.
      const yielded = await page.locator('.hud-left.yield').count();
      if (!yielded) {
        expect(overlap(d.title, d.prompt), `title vs offer card at ${at}`).toBe(false);
        expect(overlap(d.sub, d.prompt), `title sub-line vs offer card at ${at}`).toBe(false);
      }
      if (width >= 1024 && height >= 600) expect(yielded, `the card stays up at ${at}`).toBe(0);
      expect(d.title.y, at).toBeGreaterThanOrEqual(0);
    }
    expect(errors).toEqual([]);
  });

  test("MISSION PASSED shows no stale objective, then Lou's next job on her marker, without a next-step line or a route stub", async ({ page }) => {
    await refusePointerLock(page);
    const errors = await boot(page);
    await newGame(page);
    await page.evaluate(() => {
      const g = (window as Api).__gta7;
      g.godMode(true);
      g.startMission('wheels');
    });
    await page.waitForFunction(() => (window as Api).__gta7.state().objective === 'Steal a car', null, { timeout: 25_000 });
    await page.evaluate(() => {
      const g = (window as Api).__gta7;
      g.spawnVehicle('compact', true);
      g.godMode(true);
    });
    await page.waitForFunction(() => String((window as Api).__gta7.state().objective).startsWith('Drive'), null, { timeout: 5000 });
    await page.evaluate(() => {
      const g = (window as Api).__gta7;
      const bay = g.sim.world.layout.pois.find((p: Api) => p.id === 'lou').bay;
      g.place((bay.minX + bay.maxX) / 2, (bay.minZ + bay.maxZ) / 2);
    });
    await expect(page.locator('.big')).toContainText('MISSION PASSED', { timeout: 20_000 });
    await expect(page.locator('.objective')).not.toHaveClass(/show/);
    // Wheels hands over on Lou's marker: her next job's card says what comes next, the 'Next' line would only
    // repeat it, and a GPS route to where he stands would only run out to the junction and back.
    await expect(page.locator('.prompt.card')).toContainText('Hot Delivery', { timeout: 8000 });
    await page.waitForFunction(() => !document.querySelector('.big')!.classList.contains('show'), null, { timeout: 8000 });
    await page.waitForTimeout(1500);
    expect(await page.locator('.objective').getAttribute('class')).not.toContain('show');
    expect(await page.evaluate(() => (window as Api).__gta7.game.hud.route.length)).toBe(0);
    // Walking off, the route leads back to her.
    await page.evaluate(() => {
      const g = (window as Api).__gta7;
      const lou = g.poi('lou');
      g.place(lou.x + 40, lou.z);
    });
    await page.waitForFunction(() => (window as Api).__gta7.game.hud.route.length > 1, null, { timeout: 5000 });
    expect(await page.evaluate(() => (window as Api).__gta7.game.hud.routeColor)).toBe('#ff4fa3');
    expect(errors).toEqual([]);
  });
});
