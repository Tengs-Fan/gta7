// Two clients join a room by URL, start a race from the pause menu and drive
// off the grid with W. Both clients must see the server credit both racers.

import { spawn, type ChildProcess } from 'node:child_process';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, test, type Page } from '@playwright/test';
import { boot, type Api } from './helpers';

const MP_PORT = Number(process.env.GTA7_MP_PORT ?? 4210);
const ROOT = join(fileURLToPath(new URL('.', import.meta.url)), '../..');
let server: ChildProcess | null = null;

test.beforeAll(async () => {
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
});

test.afterAll(async () => {
  const p = server;
  server = null;
  if (!p || p.exitCode !== null) return;
  await new Promise<void>((resolve) => {
    p.once('exit', () => resolve());
    p.kill('SIGTERM');
    setTimeout(() => p.kill('SIGKILL'), 4000).unref();
  });
});

const appErrors = (errors: string[]) => errors.filter((e) => !/WebSocket connection to .* failed/i.test(e));

/** Pause menu > STREET RUNS > the button with this id (real clicks). */
async function raceMenu(page: Page, id: string): Promise<void> {
  await page.keyboard.press('KeyP');
  await page.waitForTimeout(350);
  await page.locator('button[data-id="mp-races"]').click();
  await page.waitForTimeout(350);
  await page.locator(`button[data-id="${id}"]`).click();
  await page.waitForFunction(() => !document.querySelector('.screen'));
}

const race = (page: Page) => page.evaluate(() => (window as Api).__gta7.net.room().state?.race);

for (const [id, title, target] of [
  ['laslomas', 'races the Les Collines Loop head to head through the causeway gate', 2],
  ['harbour', 'starts Harbour Lights two abreast and drives under Pender Gate', 1],
] as const) test(title, async ({ browser, page }, info) => {
  test.setTimeout(240_000);
  const url = (name: string) => `/?intro=0&mp=1&server=127.0.0.1:${MP_PORT}&room=e2e-${id}&name=${name}`;
  const errorsA = await boot(page, url('Ann'));
  const ctx = await browser.newContext();
  const pageB = await ctx.newPage();
  const errorsB = await boot(pageB, url('Bea'));
  for (const p of [page, pageB]) await p.waitForFunction(() => (window as Api).__gta7.net?.state().state === 'connected', null, { timeout: 20_000 });
  await page.waitForFunction(() => (window as Api).__gta7.net.players().length === 2);

  // A opens the loop, B joins, A starts it.
  await raceMenu(page, `race-open-${id}`);
  await pageB.waitForFunction(() => (window as Api).__gta7.net.room().state?.race?.stage === 'lobby');
  expect((await race(pageB)).courseId).toBe(id);
  await raceMenu(pageB, 'race-join');
  await page.waitForFunction(() => (window as Api).__gta7.net.room().state?.race?.entrants.length === 2);
  await raceMenu(page, 'race-start');
  for (const p of [page, pageB]) await p.waitForFunction(() => (window as Api).__gta7.net.room().state?.race?.stage === 'racing', null, { timeout: 15_000 });

  // On the west coast both drivers fit on the eastbound side of the street.
  if (id === 'harbour') {
    const read = (p: Page) => p.evaluate(() => (window as Api).__gta7.net.local().vehicle);
    const [a, b] = await Promise.all([read(page), read(pageB)]);
    expect(a.x).toBeCloseTo(b.x, 1);
    expect(a.x).toBeLessThan(-3286);
    await expect(page.locator('.mp-feed-line.race')).toHaveCount(0);
    expect(Math.abs(a.z - b.z)).toBeCloseTo(2.5, 1);
    expect((await race(page)).entrants.every((e: Api) => e.gate === 0)).toBe(true);
    await page.screenshot({ path: info.outputPath('pender-start.png') });
  }
  // Both courses start on a straight, with the first hairpin just beyond Cedar's gate.
  await page.keyboard.down('ShiftLeft');
  await page.keyboard.down('KeyW');
  await pageB.keyboard.down('ShiftLeft');
  await pageB.keyboard.down('KeyW');
  try {
    for (const p of [page, pageB]) {
      await p.waitForFunction((count) => {
        const g = (window as Api).__gta7;
        const me = g.net.room().state?.race?.entrants.find((e: Api) => e.playerId === g.net.state().playerId);
        return (me?.gate ?? 0) >= count;
      }, target, { timeout: 60_000 });
    }
  } finally {
    await page.keyboard.up('KeyW');
    await page.keyboard.up('ShiftLeft');
    await pageB.keyboard.up('KeyW');
    await pageB.keyboard.up('ShiftLeft');
  }
  const r = await race(page);
  expect(r.entrants.map((e: Api) => e.status)).toEqual(['racing', 'racing']);
  for (const e of r.entrants) expect(e.gate).toBeGreaterThanOrEqual(target);
  const car = await page.evaluate(() => (window as Api).__gta7.net.local().vehicle);
  if (id === 'harbour') expect(car.x).toBeGreaterThan(-3260);
  else expect(car.x).toBeLessThan(-440);
  expect(appErrors(errorsA)).toEqual([]);
  expect(appErrors(errorsB)).toEqual([]);
  await ctx.close();
});
