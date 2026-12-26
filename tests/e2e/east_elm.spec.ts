import { expect, test } from '@playwright/test';
import { BOOK_CLUES } from '../../src/sim/bookClues';
import { boot, fakePad, newGame, padTap, type Api } from './helpers';

test('East Elm serves a meal and a book clue with E, without giving away a package', async ({ page }) => {
  await fakePad(page);
  const errors = await boot(page, '/?intro=0', { plan: 'city' });
  await newGame(page);
  const counter = (kind: string) => page.evaluate(kind => {
    const g = (window as Api).__gta7;
    const { x, z } = g.sim.interactions.markers.find((m: Api) => m.kind === kind);
    g.place(x, z, -0.24);
    g.game.renderer.cameraCtl.reset(g.sim);
    g.setCamera(-0.24, -0.08);
    g.sim.populate();
  }, kind);
  await page.evaluate(() => {
    const g = (window as Api).__gta7;
    g.setClockRate(0);
    g.setTime(14);
    g.sim.player.health = 35;
  });
  const prompt = page.locator('.hud-left .prompt');
  await counter('kitchen');
  await expect(prompt).toContainText('free hot meal');
  await page.keyboard.press('KeyE');
  await expect(prompt).toContainText('Come back tomorrow');
  await expect(page.locator('.hud-left .help')).toContainText('Soup and fresh bread');
  expect(await page.evaluate(() => (window as Api).__gta7.sim.player.health)).toBe(75);
  await counter('books');
  await expect(prompt).toContainText('hidden package clue');
  await page.keyboard.press('KeyE');
  await expect(page.locator('.hud-left .help')).toContainText(BOOK_CLUES[0]![1]);
  await page.screenshot({ path: 'test-results/east-elm-clue.png' });
  expect(await page.evaluate(() => (window as Api).__gta7.sim.progress.packages)).toEqual([]);
  await expect(prompt).toContainText('another package clue', { timeout: 14000 });
  await page.keyboard.press('KeyE');
  await expect(page.locator('.hud-left .help')).toContainText(BOOK_CLUES[1]![1]);
  await page.keyboard.press('KeyM');
  const header = page.locator('.map-checklist-toggle');
  const slip = page.locator('.map-book-note');
  await expect(header).toContainText('2 CLUES');
  await expect(slip).toBeHidden();
  await page.waitForTimeout(350);
  await page.keyboard.press('KeyC');
  await expect(slip).toContainText(BOOK_CLUES[1]![1]);
  await page.keyboard.press('KeyE');
  await expect(slip).toContainText(BOOK_CLUES[0]![1]);
  await page.screenshot({ path: 'test-results/east-elm-map-note.png' });
  await page.keyboard.press('KeyQ');
  await expect(slip).toContainText(BOOK_CLUES[1]![1]);
  await padTap(page, 7);
  await expect(slip).toContainText(BOOK_CLUES[0]![1]);
  await padTap(page, 6);
  await expect(slip).toContainText(BOOK_CLUES[1]![1]);
  await padTap(page, 2);
  await expect(slip).toBeHidden();
  await header.click();
  await page.getByRole('button', { name: 'Next clue' }).click();
  await expect(slip).toContainText(BOOK_CLUES[0]![1]);
  expect(await page.evaluate(() => (window as Api).__gta7.sim.progress.packages)).toEqual([]);
  expect(errors).toEqual([]);
});

test('Jo explains supper, the repairer joins the table and the counter still works after hours', async ({ page }) => {
  const errors = await boot(page, '/?intro=0', { plan: 'city' });
  await newGame(page);
  const tech = await page.evaluate(() => {
    const g = (window as Api).__gta7;
    const { x, z } = g.sim.interactions.markers.find((m: Api) => m.kind === 'kitchen');
    g.setTime(17.8);
    g.setClockRate(0);
    g.place(x, z, -0.24);
    g.game.renderer.cameraCtl.reset(g.sim);
    g.setCamera(-0.24, -0.08);
    g.sim.populate();
    return g.sim.characters.find((c: Api) => c.brain?.elmJob === 'tech')?.id;
  });
  expect(tech).toBeDefined();
  const prompt = page.locator('.hud-left .prompt');
  await expect(prompt).toContainText('ask Jo');
  await page.evaluate(() => (window as Api).__gta7.setTime(18.7));
  await page.keyboard.press('KeyE');
  await expect(page.locator('.subtitle')).toContainText('Supper by the TV shop');
  await expect(page.locator('.subtitle')).toContainText('Jo');
  await page.waitForFunction(id => {
    const sim = (window as Api).__gta7.sim;
    return sim.characters.some((c: Api) => c.id === id && c.brain?.elmJob === 'diner' && c.brain.phase === 1);
  }, tech);
  await page.waitForFunction(() => {
    const sim = (window as Api).__gta7.sim;
    return sim.characters.filter((c: Api) => c.brain?.elmJob === 'neighbour' && c.brain.mode === 'chat').length === 2;
  }, null, { timeout: 40_000 });
  await page.evaluate(() => {
    const g = (window as Api).__gta7;
    const f = g.sim.world.eastElm.get('358:N:0').frame;
    const x = f.x + f.sin * 4.8;
    const z = f.z + f.cos * 4.8;
    const yaw = Math.atan2(-f.sin, -f.cos);
    g.place(x, z, yaw);
    g.setCamera(yaw, -0.08);
  });
  await page.waitForTimeout(400);
  await page.screenshot({ path: 'test-results/east-elm-supper.png' });
  await page.evaluate(() => {
    const g = (window as Api).__gta7;
    g.setTime(23.5);
    const { x, z } = g.sim.interactions.markers.find((m: Api) => m.kind === 'kitchen');
    g.place(x, z, -0.24);
    g.sim.player.health = 20;
  });
  await expect(prompt).toContainText('free hot meal');
  await page.keyboard.press('KeyE');
  await expect(prompt).toContainText('Come back tomorrow');
  await expect(page.locator('.subtitle.show')).toHaveCount(0);
  expect(await page.evaluate(() => (window as Api).__gta7.sim.player.health)).toBe(60);
  expect(errors).toEqual([]);
});

test('the coffee regular yields to E, gets one cup and takes it back to North Star', async ({ page }) => {
  const errors = await boot(page, '/?intro=0', { plan: 'city' });
  await newGame(page);
  const guest = await page.evaluate(() => {
    const g = (window as Api).__gta7;
    g.setTime(14);
    g.setClockRate(0);
    const f = g.sim.world.eastElm.get('358:N:1').frame;
    const yaw = f.rot + Math.PI;
    g.place(f.x + f.sin * 13, f.z + f.cos * 13, yaw);
    g.sim.populate();
    const regular = g.sim.characters.find((c: Api) => !c.removed && c.brain?.elm === 'coffee');
    const spot = g.sim.interactions.markers.find((m: Api) => m.kind === 'kitchen');
    g.place(spot.x, spot.z, yaw);
    g.setCamera(yaw, -0.08);
    g.sim.player.health = 20;
    regular.brain.waitTimer = 0;
    const lines: string[] = (window as Api).coffeeLines = [];
    g.sim.events.on('coffee', ({ line }: Api) => lines.push(line));
    return regular.id;
  });
  await page.waitForFunction(() => (window as Api).coffeeLines.length === 1);
  await page.keyboard.press('KeyE');
  await expect(page.locator('.subtitle')).toContainText('Jo');
  const meal = await page.evaluate(() => {
    const g = (window as Api).__gta7;
    const jo = g.sim.peds.elm.cook;
    return [g.sim.player.health, jo.regard === g.sim.player, !!jo.brain.coffee, !!g.game.audio.barks?.shouts.has(jo.id)];
  });
  expect(meal).toEqual([60, true, false, false]);
  await page.waitForFunction(id => {
    const g = (window as Api).__gta7;
    const c = g.sim.characters.find((p: Api) => p.id === id);
    return c?.act === 'wait' && c.brain?.takeaway && g.game.renderer.crowd.loads.get(c)?.takeaway;
  }, guest, { timeout: 30_000 });
  expect(await page.evaluate(() => (window as Api).coffeeLines)).toEqual(['coffee', 'coffee', 'thanks']);
  expect(errors).toEqual([]);
});
