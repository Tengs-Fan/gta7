import { expect, test, type Page } from '@playwright/test';
import { boot, newGame, type Api } from './helpers';

// The crowded top-right corner: armour, a taxi job line, three stars with DISPATCH and the evade bar, three toasts and
// a title card at once. Nothing may overlap or leave the window, at the common sizes down to a small 800x500 window.

type Box = { name: string; x: number; y: number; w: number; h: number };

async function boxes(page: Page): Promise<Box[]> {
  return page.evaluate(() => {
    const out: Array<{ name: string; x: number; y: number; w: number; h: number }> = [];
    const add = (name: string, e: Element | null) => {
      if (!e) return;
      const r = e.getBoundingClientRect();
      const s = getComputedStyle(e);
      if (r.width === 0 || r.height === 0 || s.display === 'none' || s.visibility === 'hidden') return;
      out.push({ name, x: r.left, y: r.top, w: r.width, h: r.height });
    };
    add('cluster', document.querySelector('.hud-tr'));
    add('scanner', document.querySelector('.scanner.show'));
    document.querySelectorAll('.toasts > .show').forEach((e, i) => add(`toast${i}`, e));
    add('title', document.querySelector('.big .t'));
    add('titleSub', document.querySelector('.big .s'));
    add('radar', document.querySelector('.radar'));
    const drive = document.querySelector('.drive-panel');
    if (drive && !drive.classList.contains('hidden')) add('drive', drive);
    const zone = document.querySelector('.zone');
    if (zone && zone.classList.contains('show')) add('zone', zone);
    return out;
  });
}

const overlap = (a: Box, b: Box) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

for (const [w, h] of [
  [1280, 720],
  [1024, 768],
  [800, 500],
] as const) {
  test(`crowded top-right corner at ${w}x${h}: cluster, three toasts and the title card do not overlap`, async ({ page }) => {
    await page.setViewportSize({ width: w, height: h });
    const errors = await boot(page);
    await newGame(page);
    await page.evaluate(() => {
      const g = (window as Api).__gta7;
      g.godMode(true);
      g.sim.missions.noBust = true;
      g.sim.player.armor = 100;
      g.spawnVehicle('taxi', true);
    });
    await expect(page.locator('.prompt')).toContainText('taxi job', { timeout: 5000 });
    await page.keyboard.press('KeyT');
    await expect(page.locator('.big')).toContainText('TAXI DRIVER', { timeout: 3000 });
    await page.evaluate(() => (window as Api).__gta7.setWanted(3));
    await expect(page.locator('.scanner.show')).toContainText('DISPATCH', { timeout: 5000 });
    // Out of the search area (as in r2_police.spec.ts): the stars flash and the evade bar fills, with DISPATCH still up.
    await page.evaluate(() => {
      const g = (window as Api).__gta7;
      g.sim.wanted.responseUntil = 0;
      g.sim.police.dismissAll();
      const p = g.sim.playerPos();
      const n = g.sim.roads.nearestNode(p.x + 300, p.z);
      g.teleport(n.x + 9, n.z + 9);
      g.sim.ambient = false;
    });
    await expect(page.locator('.evade')).toBeVisible({ timeout: 6000 });
    await expect(page.locator('.scanner.show')).toBeVisible({ timeout: 8000 });
    await expect(page.locator('.hud-tr .status')).toBeVisible();
    await page.evaluate(() => {
      const g = (window as Api).__gta7;
      const hud = g.game.hud;
      hud.toast('Waypoint reached');
      hud.toast('Autosaved');
      hud.toast('Weather: rain');
      // Keep the card up long enough to measure it beside the full column.
      hud.showBig({ text: 'TAXI DRIVER', sub: 'Pick up fares and drive them where they want to go', style: 'info', duration: 8 });
    });
    await page.waitForTimeout(500);
    const all = await boxes(page);
    const names = all.map((b) => b.name);
    expect(names).toContain('cluster');
    expect(names).toContain('title');
    // In a short window the oldest toasts may go early rather than run into the vehicle panel; the newest stays.
    expect(names).toContain('toast0');
    if (h >= 720) expect(names.filter((n) => n.startsWith('toast'))).toHaveLength(3);
    for (const b of all) {
      expect(b.x, `${b.name} inside the window`).toBeGreaterThanOrEqual(0);
      expect(b.y, `${b.name} inside the window`).toBeGreaterThanOrEqual(0);
      expect(b.x + b.w, `${b.name} inside the window`).toBeLessThanOrEqual(w + 0.5);
      expect(b.y + b.h, `${b.name} inside the window`).toBeLessThanOrEqual(h + 0.5);
    }
    for (let i = 0; i < all.length; i++) {
      for (let j = i + 1; j < all.length; j++) {
        const a = all[i]!;
        const b = all[j]!;
        if ((a.name === 'title' && b.name === 'titleSub') || (a.name === 'titleSub' && b.name === 'title')) continue;
        expect(overlap(a, b), `${a.name} overlaps ${b.name}: ${JSON.stringify([a, b])}`).toBe(false);
      }
    }
    // The toasts sit under the cluster, newest at the bottom.
    const cluster = all.find((b) => b.name === 'cluster')!;
    const toasts = all.filter((b) => b.name.startsWith('toast'));
    for (const t of toasts) expect(t.y).toBeGreaterThanOrEqual(cluster.y + cluster.h);
    await expect(page.locator('.toast')).toHaveText('Weather: rain');
    await page.screenshot({ path: test.info().outputPath(`hud-layout-${w}x${h}.png`) });
    // After their time they are all gone.
    await expect(page.locator('.toasts > .show')).toHaveCount(0, { timeout: 5000 });
    expect(errors).toEqual([]);
  });
}

// Once a player has passed a mission the card over the radar is all that names the contact who has work: it must stay
// readable, inside the window and clear of the radar, down to small windows.
test('the next contact card stays visible and inside the window at every size', async ({ page }) => {
  const errors = await boot(page);
  await newGame(page);
  await page.evaluate(() => {
    const g = (window as Api).__gta7;
    g.godMode(true);
    g.markDone('wheels');
  });
  // The new game's opening line (the card steps aside for it) runs out first.
  await expect(page.locator('.objective.next.show')).toHaveCount(0, { timeout: 12_000 });
  for (const [w, h] of [
    [1920, 1080],
    [1600, 900],
    [1024, 600],
    [800, 500],
    [740, 800],
    [700, 450],
    [640, 480],
  ] as const) {
    const at = `${w}x${h}`;
    await page.setViewportSize({ width: w, height: h });
    await page.waitForTimeout(300);
    const card = page.locator('.navigation');
    await expect(card, at).toBeVisible();
    await expect(card, at).toContainText('Mama Lou');
    const [c, r] = await Promise.all([card.boundingBox(), page.locator('.radar').boundingBox()]);
    expect(c!.x, at).toBeGreaterThanOrEqual(0);
    expect(c!.y, at).toBeGreaterThanOrEqual(0);
    expect(c!.x + c!.width, at).toBeLessThanOrEqual(w);
    expect(c!.y + c!.height, at).toBeLessThanOrEqual(r!.y);
    expect(await page.locator('.navigation .nav-copy b').evaluate((e) => e.scrollWidth <= e.clientWidth), `${at}: name not cut off`).toBe(true);
  }
  expect(errors).toEqual([]);
});

/** In the page: the screen box of the player's body, or of his vehicle, projected through the live camera. */
function bodyBox(): { x: number; y: number; w: number; h: number } {
  const g = (window as Api).__gta7;
  const cam = g.game.renderer.cameraCtl.camera;
  cam.updateMatrixWorld();
  const V = cam.matrixWorldInverse.elements;
  const P = cam.projectionMatrix.elements;
  const proj = (x: number, y: number, z: number) => {
    const vx = V[0] * x + V[4] * y + V[8] * z + V[12];
    const vy = V[1] * x + V[5] * y + V[9] * z + V[13];
    const vz = V[2] * x + V[6] * y + V[10] * z + V[14];
    const cx = P[0] * vx + P[4] * vy + P[8] * vz + P[12];
    const cy = P[1] * vx + P[5] * vy + P[9] * vz + P[13];
    const cw = P[3] * vx + P[7] * vy + P[11] * vz + P[15];
    return { x: ((cx / cw + 1) / 2) * innerWidth, y: ((1 - cy / cw) / 2) * innerHeight };
  };
  const c = g.sim.player;
  const v = c.vehicle;
  const pts: Array<{ x: number; y: number }> = [];
  if (v) {
    // The body above the tyres' contact (the tyres stand under the bumper's line).
    const hl = v.spec.length / 2;
    const hw = v.spec.width / 2;
    const cs = Math.cos(v.heading);
    const sn = Math.sin(v.heading);
    for (const a of [-hl, hl]) for (const b of [-hw, hw]) for (const y of [0.3, v.spec.height]) pts.push(proj(v.pos.x + sn * a + cs * b, v.pos.y + y, v.pos.z + cs * a - sn * b));
  } else {
    // His outline as the camera sees it: shoulder to shoulder across the view, sole to crown.
    const M = cam.matrixWorld.elements;
    const rl = Math.hypot(M[0], M[2]) || 1;
    for (const a of [-0.3, 0.3]) for (const y of [0, 1.8]) pts.push(proj(c.pos.x + (M[0] / rl) * a, c.pos.y + y, c.pos.z + (M[2] / rl) * a));
  }
  const x = Math.min(...pts.map((p) => p.x));
  const y = Math.min(...pts.map((p) => p.y));
  return { x, y, w: Math.max(...pts.map((p) => p.x)) - x, h: Math.max(...pts.map((p) => p.y)) - y };
}

/** In the page: the boxes of the HUD's text and panels that are on screen (shown, not faded or held). */
function shownText(): Box[] {
  const out: Box[] = [];
  const seen = (e: Element) => {
    for (let n: Element | null = e; n && n !== document.body; n = n.parentElement) {
      const st = getComputedStyle(n);
      if (st.display === 'none' || st.visibility === 'hidden' || Number(st.opacity) < 0.05) return false;
    }
    return true;
  };
  for (const sel of ['.district', '.help', '.prompt', '.subtitle', '.objective', '.big .t', '.big .s', '.zone', '.radio', '.navigation', '.drive-panel', '.quick-controls', '.hud-tr', '.scanner', '.toasts > *', '.phone-call']) {
    for (const e of document.querySelectorAll(sel)) {
      const r = e.getBoundingClientRect();
      if (r.width > 0 && r.height > 0 && seen(e)) out.push({ name: sel, x: r.left, y: r.top, w: r.width, h: r.height });
    }
  }
  return out;
}

// The camera puts the player (and his car) in the middle of the frame from about its middle down, at either distance:
// no text or panel may stand on him, on foot beside a car with its prompt, at a contact's offer card, or in the car.
for (const [w, h] of [
  [1600, 900],
  [800, 600],
] as const) {
  test(`nothing stands on the player or his car at ${w}x${h}`, async ({ page }) => {
    await page.setViewportSize({ width: w, height: h });
    const errors = await boot(page);
    await newGame(page);
    await page.evaluate(() => {
      const g = (window as Api).__gta7;
      g.godMode(true);
      g.sim.missions.noBust = true;
      g.setTime(12);
    });
    const check = async (what: string) => {
      await page.waitForTimeout(700);
      const [body, boxes] = await Promise.all([page.evaluate(bodyBox), page.evaluate(shownText)]);
      for (const b of boxes) expect(overlap(b, { name: 'body', ...body }), `${b.name} on the player (${what}): ${JSON.stringify([b, body])}`).toBe(false);
      return boxes.map((b) => b.name);
    };
    for (const zoom of [0, 1]) {
      await page.evaluate((z) => ((window as Api).__gta7.game.renderer.cameraCtl.zoomLevel = z), zoom);
      // On foot beside a parked car: the welcome, the next-step line, the prompt.
      await page.evaluate(() => {
        const g = (window as Api).__gta7;
        if (g.sim.player.vehicle) g.sim.playerCtl.ejectPlayer(true);
        g.spawnVehicle('sedan', false);
        const v = g.sim.vehicles[g.sim.vehicles.length - 1];
        g.place(v.pos.x + Math.cos(v.heading) * 2.3, v.pos.z - Math.sin(v.heading) * 2.3);
        g.game.renderer.cameraCtl.reset(g.sim);
      });
      expect(await check(`beside a car, zoom ${zoom}`)).toContain('.prompt');
      // At Lou's marker: the offer card.
      await page.evaluate(() => {
        const g = (window as Api).__gta7;
        const m = g.sim.interactions.markers.find((k: Api) => k.kind === 'mission' && k.ref === 'wheels');
        g.place(m.x, m.z);
      });
      await expect(page.locator('.prompt.card')).toBeVisible();
      await check(`on Lou's marker, zoom ${zoom}`);
      // In the car, stopped: the drive panel, the keys, the job key's offer once the help box is free.
      await page.evaluate(() => (window as Api).__gta7.spawnVehicle('sedan', true));
      await check(`in a car, zoom ${zoom}`);
    }
    expect(errors).toEqual([]);
  });
}

test("the district's name comes up on entering a district, on a backing, and fades after five seconds", async ({ page }) => {
  const errors = await boot(page);
  await newGame(page);
  const place = page.locator('.district');
  const opacity = () => place.evaluate((e) => Number(getComputedStyle(e).opacity));
  await expect(place).toHaveClass(/show/);
  await expect.poll(opacity).toBeGreaterThan(0.9);
  // Its own backing, so it reads over a bright sky or a pink dusk.
  expect(await place.evaluate((e) => getComputedStyle(e).backgroundColor)).not.toBe('rgba(0, 0, 0, 0)');
  const first = await page.locator('.district b').textContent();
  await expect.poll(opacity, { timeout: 9000 }).toBeLessThan(0.05);
  await page.evaluate((name) => {
    const g = (window as Api).__gta7;
    const w = g.sim.world;
    const there = w.layout.pois.find((q: Api) => w.zoneName(q.x, q.z) !== name);
    g.teleport(there.x, there.z);
  }, first);
  await expect.poll(opacity).toBeGreaterThan(0.9);
  expect(await page.locator('.district b').textContent()).not.toBe(first);
  expect(errors).toEqual([]);
});

test("a mission's clock stays on one line, in the wide cluster and the narrow one", async ({ page }) => {
  const errors = await boot(page);
  await newGame(page);
  await page.evaluate(() => {
    const g = (window as Api).__gta7;
    g.godMode(true);
    g.startMission('wheels');
    g.sim.missions.active.setTimer('RUSH HOUR', 225, 'Out of time.');
  });
  const timer = page.locator('.hud-tr .status.timer');
  for (const [w, h] of [
    [1600, 900],
    [700, 600],
  ] as const) {
    await page.setViewportSize({ width: w, height: h });
    await expect(timer).toContainText('RUSH HOUR');
    const { height, line, scroll, client } = await timer.evaluate((e) => {
      const st = getComputedStyle(e);
      const range = document.createRange();
      range.selectNodeContents(e);
      return { height: range.getClientRects().length, line: parseFloat(st.lineHeight), scroll: e.scrollWidth, client: e.clientWidth };
    });
    expect(height, `${w}x${h}: one line box`).toBe(1);
    expect(line).toBeGreaterThan(0);
    expect(scroll, `${w}x${h}: inside the cluster`).toBeLessThanOrEqual(client + 1);
  }
  expect(errors).toEqual([]);
});

test("the longest cemetery epitaph wraps inside the window", async ({ page }) => {
  await page.setViewportSize({ width: 800, height: 600 });
  const errors = await boot(page);
  await newGame(page);
  for (const [w, h] of [
    [800, 600],
    [1280, 720],
  ] as const) {
    await page.setViewportSize({ width: w, height: h });
    await page.evaluate(() => (window as Api).__gta7.game.hud.showBig({ text: 'FINALLY GOT THROUGH ON THE AZUR TALK CALL-IN LINE. CHET HUNG UP.', sub: 'EPITAPHS 1/12', style: 'info', duration: 4 }));
    await page.waitForTimeout(600);
    // The words' own boxes, not the element's: text that overflows its box runs out past its right edge.
    const words = await page.locator('.big .t').evaluate((e) => {
      const r = document.createRange();
      r.selectNodeContents(e);
      const all = [...r.getClientRects()];
      return { left: Math.min(...all.map((b) => b.left)), right: Math.max(...all.map((b) => b.right)) };
    });
    expect(words.left, `${w}x${h}`).toBeGreaterThanOrEqual(0);
    expect(words.right, `${w}x${h}`).toBeLessThanOrEqual(w);
  }
  expect(errors).toEqual([]);
});

test("a full-width line of dialogue stays clear of the keys in a short, narrow window", async ({ page }) => {
  await page.setViewportSize({ width: 800, height: 500 });
  const errors = await boot(page);
  await newGame(page);
  await page.evaluate(() => (window as Api).__gta7.sim.events.emit('subtitle', { speaker: 'Mama Lou', text: 'Kai Navarro! Six years inside and not one postcard. You need money, I need cars. Bring me one, baby!', duration: 8 }));
  await page.waitForTimeout(600);
  const [line, keys] = await Promise.all(['.subtitle', '.quick-controls'].map((s) => page.locator(s).evaluate((e) => e.getBoundingClientRect().toJSON())));
  expect(line.right).toBeLessThanOrEqual(keys.left);
  expect(errors).toEqual([]);
});

for (const [w, h] of [
  [1600, 900],
  [800, 600],
  [800, 500],
  [700, 600],
] as const) {
  test(`the drive panel stands clear of the keys line at ${w}x${h}`, async ({ page }) => {
    await page.setViewportSize({ width: w, height: h });
    const errors = await boot(page);
    await newGame(page);
    await page.evaluate(() => (window as Api).__gta7.spawnVehicle('sedan', true));
    await expect(page.locator('.drive-panel')).toBeVisible();
    await page.waitForTimeout(600);
    const [drive, keys] = await Promise.all(['.drive-panel', '.quick-controls'].map((s) => page.locator(s).evaluate((e) => e.getBoundingClientRect().toJSON())));
    expect(keys.height).toBeGreaterThan(0);
    expect(drive.bottom).toBeLessThanOrEqual(keys.top);
    expect(errors).toEqual([]);
  });
}

test('phone objectives stay clear of the radar, driving controls and speedometer in both orientations', async ({ page }) => {
  const errors = await boot(page);
  await newGame(page);
  await page.evaluate(() => (window as Api).__gta7.spawnVehicle('sports', true));
  await expect(page.locator('.drive-panel')).toBeVisible();
  for (const [width, height] of [[320, 568], [390, 844], [568, 320], [640, 360], [700, 450]]) {
    const size = `${width}x${height}`;
    await page.setViewportSize({ width, height });
    await page.evaluate(() => (window as Api).__gta7.sim.events.emit('objective', { text: 'Hold the bank entrance while the vault opens' }));
    await expect(page.locator('.objective.show')).toContainText('Hold the bank');
    const panels = await page.evaluate(() => ['.objective', '.radar', '.quick-controls', '.drive-panel'].map((name) => {
      const r = document.querySelector(name)!.getBoundingClientRect();
      return { name, x: r.x, y: r.y, w: r.width, h: r.height };
    }));
    for (const [i, a] of panels.entries()) {
      expect(a.w * a.h, `${size} ${a.name}`).toBeGreaterThan(0);
      expect(a.x, size).toBeGreaterThanOrEqual(0);
      expect(a.y, size).toBeGreaterThanOrEqual(0);
      expect(a.x + a.w, size).toBeLessThanOrEqual(width);
      expect(a.y + a.h, size).toBeLessThanOrEqual(height);
      for (const b of panels.slice(i + 1)) expect(overlap(a, b), `${size} ${a.name} and ${b.name}`).toBe(false);
    }
  }
  expect(errors).toEqual([]);
});
