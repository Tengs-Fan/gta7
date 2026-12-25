import { expect, test } from '@playwright/test';
import { BOOK_CLUES } from '../../src/sim/bookClues';
import { boot, newGame, type Api } from './helpers';

test('East Elm serves a meal and a book clue with E, without giving away a package', async ({ page }) => {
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
  expect(errors).toEqual([]);
});
