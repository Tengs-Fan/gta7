import type { Page } from '@playwright/test';
import { marinaMoorings } from '../../src/sim/boats';
import { StaticWorld } from '../../src/world/staticWorld';
import { GRID_PLAN } from '../../src/world/streets';

/* eslint-disable @typescript-eslint/no-explicit-any */
export type Api = any;

/** Console noise caused by the test harness itself, not the game. */
// The queueSerial line is ANGLE's Vulkan back end ending a render pass early; every version of the game draws it now and then.
const IGNORED = [/GPU stall due to ReadPixels/i, /requestPointerLock/i, /pointer lock/i, /Running out of reserved outsideRenderPass queueSerial/];

export function trackErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on('console', (m) => {
    if ((m.type() === 'error' || m.type() === 'warning') && !IGNORED.some((r) => r.test(m.text()))) errors.push(`[${m.type()}] ${m.text()}`);
  });
  page.on('pageerror', (e) => errors.push(`[pageerror] ${e.message}`));
  return errors;
}

/** The city a single-player page of boot() stands in, for a spec that needs it on this side too. */
export const pageCity = (): StaticWorld => new StaticWorld(undefined, process.env.GTA7_PLAN === 'city' ? undefined : GRID_PLAN);

/** On the finger pier between the Marina's two moored boats. */
export function pierSpot(): [number, number] {
  const [dinghy] = marinaMoorings(pageCity());
  return [dinghy!.x + 3.9, dinghy!.z + 7];
}

/**
 * Headless Chromium that grants pointer lock can stop delivering frames and grow without bound, so the tests
 * refuse it (the game also refuses it under automation): clicks then shoot unlocked. intro=0 keeps a new game
 * from starting the first mission by itself. Gameplay weather is forced clear (opts.weather null: as the Weather setting says).
 * A single-player page stands on the straight grid whose coordinates the specs name, unless opts.plan is 'city': the
 * player's city, which a multiplayer page, its server and the spec's own StaticWorld always have.
 */
export async function boot(page: Page, path = '/?intro=0', opts: { weather?: 'clear' | null; plan?: 'grid' | 'city'; waitForShaders?: boolean } = {}): Promise<string[]> {
  const errors = trackErrors(page);
  // Clear weather unless a spec asks for the real forecast, so pixel checks stay stable when a test advances days.
  await page.addInitScript((set) => {
    (window as Api).__gta7Test = { ...(window as Api).__gta7Test, ...set };
  }, { weather: opts.weather === undefined ? 'clear' as const : opts.weather, plan: opts.plan === 'city' ? undefined : opts.plan ?? (path.includes('mp=1') || process.env.GTA7_PLAN === 'city' ? undefined : 'grid') });
  await page.addInitScript(() => {
    // The middle of a rectangle of a plan (a shop's bay, a block), or a point of it by its offsets there, in the world.
    (window as Api).__planPoint = (f: Api, r: Api, x = (r.minX + r.maxX) / 2, z = (r.minZ + r.maxZ) / 2): [number, number] => [f.x + f.cos * x + f.sin * z, f.z + f.cos * z - f.sin * x];
    HTMLCanvasElement.prototype.requestPointerLock = function () {
      throw new DOMException('pointer lock disabled under automation', 'NotSupportedError');
    };
  });
  await page.goto(path);
  // Most specs count on the complete shader set. Timed welcome messages
  // can expire while the rarer shaders compile in the background.
  await page.waitForFunction(wait => {
    const s = (window as Api).__gta7?.state();
    return wait ? s?.frames > 20 && !s.render.shadersLeft : s?.frames > 0;
  }, opts.waitForShaders !== false, { timeout: 90_000 });
  return errors;
}

/** Waits until the shaders are all built: after a change of quality the new tier's come one a frame. */
export const shadersBuilt = (page: Page) => page.waitForFunction(() => !(window as Api).__gta7.state().render.shadersLeft, null, { timeout: 60_000 });

/** Clicks NEW GAME, and YES when there is a save and the game asks before replacing it (the dialog opens on NO). */
export async function newGame(page: Page): Promise<void> {
  await page.click('button[data-id="new"]');
  await page.waitForFunction(() => (window as Api).__gta7.state().mode === 'game' || document.querySelector('button[data-id="yes"]') !== null);
  if ((await state(page)).mode !== 'game') await page.click('button[data-id="yes"]');
  await page.waitForFunction(() => (window as Api).__gta7.state().mode === 'game');
  await page.waitForTimeout(400);
}

export const state = (page: Page) => page.evaluate(() => (window as Api).__gta7.state());

/** Installs a connected standard-mapping gamepad (window.__pad) that the test presses; call before boot(). */
export async function fakePad(page: Page): Promise<void> {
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
}

/**
 * One press of fake-pad button `i` (standard mapping: 0 A, 1 B, 4 LB, 5 RB, 8 Back, 9 Start, 12-15 D-pad up / down / left / right).
 * A screen ignores input for 0.25 s after it opens or closes (Menus.input), and a held button presses only once: after a tap
 * that changes the screen, wait 300 ms before the next tap, or that press is lost.
 */
export async function padTap(page: Page, i: number): Promise<void> {
  await page.evaluate((k) => ((window as Api).__pad.buttons[k].pressed = true), i);
  await page.waitForTimeout(120);
  await page.evaluate((k) => ((window as Api).__pad.buttons[k].pressed = false), i);
  await page.waitForTimeout(120);
}

export async function holdKey(page: Page, key: string, ms: number): Promise<void> {
  await page.keyboard.down(key);
  await page.waitForTimeout(ms);
  await page.keyboard.up(key);
}
