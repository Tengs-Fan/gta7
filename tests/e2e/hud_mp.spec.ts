// The HUD in a multiplayer room, against a real game server on GTA7_MP_PORT (default 4210, started with --dev): the
// world goes on under a menu there, so Game.stepNet tells the HUD a menu is open (game.ts, hud.menuOpen), and the keys
// line's eight seconds hold while it is up.

import { spawn, type ChildProcess } from 'node:child_process';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, test, type Page } from '@playwright/test';
import { boot, type Api } from './helpers';

const MP_PORT = Number(process.env.GTA7_MP_PORT ?? 4210);
const ROOT = join(fileURLToPath(new URL('.', import.meta.url)), '../..');
let server: ChildProcess | null = null;

async function startServer(): Promise<void> {
  server = spawn(join(ROOT, 'node_modules/.bin/tsx'), ['server/main.ts', '--port', String(MP_PORT), '--host', '127.0.0.1', '--dev', '--status-every', '0'], { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'] });
  let out = '';
  await new Promise<void>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`server did not start:\n${out}`)), 30_000);
    const check = (d: Buffer) => {
      out += d.toString();
      if (out.includes('listening on')) {
        clearTimeout(timer);
        resolve();
      }
    };
    server!.stdout!.on('data', check);
    server!.stderr!.on('data', check);
  });
}

async function stopServer(): Promise<void> {
  const p = server;
  server = null;
  if (!p || p.exitCode !== null) return;
  await new Promise<void>((resolve) => {
    p.once('exit', () => resolve());
    p.kill('SIGTERM');
    setTimeout(() => p.kill('SIGKILL'), 4000).unref();
  });
}

const connected = (page: Page) => page.waitForFunction(() => (window as Api).__gta7.net?.state().state === 'connected', null, { timeout: 20_000 });
const faded = (page: Page) => page.locator('.quick-controls').evaluate((e) => e.classList.contains('faded'));

test.describe('the HUD in a multiplayer room', () => {
  test.beforeAll(startServer);
  test.afterAll(stopServer);

  test('the keys line holds its time while the pause menu is open over the running room, and fades after it closes', async ({ page }) => {
    test.setTimeout(120_000);
    const errors = await boot(page, `/?intro=0&mp=1&server=127.0.0.1:${MP_PORT}&room=e2e-hud&name=Ann`, { waitForShaders: false });
    await connected(page);
    // The welcome to the room is up first (7 s): the line's time runs only once it has gone.
    await expect(page.locator('.help.show')).toContainText('Multiplayer');
    await expect(page.locator('.help.show')).toHaveCount(0, { timeout: 10_000 });
    expect(await faded(page)).toBe(false);
    await page.keyboard.press('KeyP');
    await page.waitForFunction(() => (window as Api).__gta7.game.menus.open);
    expect(await page.evaluate(() => (window as Api).__gta7.game.hud.menuOpen)).toBe(true);
    await page.waitForTimeout(9500);
    // The room went on (the HUD drew it), the line's eight seconds did not.
    expect(await faded(page)).toBe(false);
    await page.keyboard.press('Escape');
    await page.waitForFunction(() => !(window as Api).__gta7.game.menus.open);
    expect(await page.evaluate(() => (window as Api).__gta7.game.hud.menuOpen)).toBe(false);
    await page.waitForTimeout(3000);
    expect(await faded(page)).toBe(false);
    await expect.poll(() => faded(page), { timeout: 9000 }).toBe(true);
    expect(errors.filter((e) => !/WebSocket connection to .* failed/i.test(e))).toEqual([]);
  });
});
