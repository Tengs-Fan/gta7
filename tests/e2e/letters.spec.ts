import { expect, test, type Page } from '@playwright/test';
import type { V2 } from '../../src/core/math';
import { CARDS } from '../../src/sim/letters/cards';
import type { MailStage } from '../../src/sim/letters/state';
import { BIRD, GLASS, POST_OFFICE } from '../../src/sim/letters/trail';
import { MAIL_ROUND } from '../../src/world/country/mailRound';
import { boot, fakePad, newGame, padTap, state, type Api } from './helpers';

const rest = (page: Page) => page.waitForTimeout(330); // Menus.input ignores the first 250 ms.
const saved = (page: Page) => page.evaluate(() => JSON.parse(localStorage.getItem('gta7.save.slot1') ?? '{}').ext?.letters);

async function start(page: Page, stage?: MailStage) {
  await fakePad(page);
  const errors = await boot(page, '/?intro=0', { plan: 'city' });
  await newGame(page);
  // Create a normal slot. Omitting the extension gives us a pre-expansion save.
  await page.evaluate(stage => {
    const g = (window as Api).__gta7;
    g.markDone('wheels');
    g.game.save(true);
    const key = 'gta7.save.slot1';
    const data = JSON.parse(localStorage.getItem(key)!);
    if (stage) {
      data.ext = { ...data.ext, letters: { stage, tracking: true } };
      localStorage.setItem(key, JSON.stringify(data));
    }
    g.game.continueGame();
  }, stage);
  await rest(page);
  return errors;
}

async function place(page: Page, { x, z }: V2, text: string) {
  await page.evaluate(({ x, z }) => {
    const g = (window as Api).__gta7;
    g.place(x, z, 0);
    g.game.renderer.cameraCtl.reset(g.sim);
    g.sim.populate();
  }, { x, z });
  await page.waitForFunction(s => (window as Api).__gta7.sim.interactions.prompt()?.includes(s), text);
  await rest(page);
}

async function phone(page: Page) {
  await page.keyboard.press('Tab');
  const row = page.locator('.phone-row.letters');
  await expect(row).toContainText('Not One Postcard');
  await rest(page);
  await row.click();
  await expect(page.locator('.mail-card')).toBeVisible();
  await rest(page);
}

test('finishing Wheels invites Kai to East Elm after Lou hands over the truck', async ({ page }) => {
  const errors = await boot(page, '/?intro=0', { plan: 'city' });
  await newGame(page);
  await page.evaluate(() => (window as Api).__gta7.startMission('wheels'));
  await expect(page.locator('.subtitle')).toContainText('not one postcard');
  await page.waitForFunction(() => (window as Api).__gta7.state().objective === 'Steal a car');
  await page.evaluate(() => (window as Api).__gta7.spawnVehicle('compact'));
  await page.waitForFunction(() => (window as Api).__gta7.state().objective?.startsWith('Drive'));
  await page.evaluate(() => {
    const g = (window as Api).__gta7;
    const lou = g.sim.world.layout.pois.find((p: Api) => p.id === 'lou');
    g.place(...(window as Api).__planPoint(lou.frame, lou.bay));
  });
  await expect.poll(() => saved(page)).toMatchObject({ stage: 'books', tracking: true });
  await page.waitForFunction(() => !(window as Api).__gta7.sim.missions.active, null, { timeout: 45_000 });
  await expect(page.locator('.subtitle')).toContainText('Seventh Hand Books');
  await expect(page.locator('.subtitle')).toContainText('East Elm');
  await phone(page);
  await expect(page.locator('.mail-actions .sel')).toHaveText('Pause directions');
  expect((await state(page)).missionsDone).toEqual(['wheels']);
  expect(errors).toEqual([]);
});

test('an old save can pick up the first card on East Elm and read it on a controller', async ({ page }) => {
  const errors = await start(page);
  expect(await saved(page)).toBeUndefined();
  await phone(page);
  await expect(page.locator('.mail-card')).toBeDisabled();
  await padTap(page, 0);
  await expect(page.locator('.phone-screen')).toHaveCount(0);
  await expect.poll(() => saved(page)).toMatchObject({ stage: 'books', tracking: true });
  const table = await page.evaluate(() => {
    const g = (window as Api).__gta7;
    for (const { frame, stands } of g.sim.world.eastElm.values()) {
      for (const [kind, x] of stands) if (kind === 'books') {
        const [u, z] = (window as Api).__planPoint(frame, null, x - 2.2, 1.48);
        return { x: u, z };
      }
    }
    throw Error('7th Hand Books is missing');
  });
  await place(page, table, 'take the postcard');
  await padTap(page, 12);
  await expect(page.locator('.mail-pagination')).toContainText('East Elm');
  await expect(page.locator('.mail-dot:enabled')).toHaveCount(1);
  await rest(page);
  await padTap(page, 0);
  await expect(page.locator('.mail-script')).toHaveText('Lou,' + CARDS[0].note + 'Kai');
  await expect(page.locator('.mail-sticker')).toContainText('DRY CREEK');
  await padTap(page, 1);
  await expect(page.locator('.mail-card')).toHaveCount(0);
  await expect.poll(() => saved(page)).toMatchObject({ stage: 'tess', tracking: true });
  expect(errors).toEqual([]);
});

test('match the sketch through the telescope, talk to Nell and deliver all three letters from the loan scooter', async ({ page }) => {
  const errors = await start(page, 'scope');
  await place(page, GLASS, 'windmills');
  await page.keyboard.press('KeyE');
  await expect(page.locator('.mail-scope')).toBeVisible();
  for (let i = 0; i < 3; i++) {
    await rest(page);
    await page.keyboard.press('KeyV');
  }
  await rest(page);
  await page.keyboard.press('Equal');
  await expect(page.locator('.mail-line h2')).toHaveText('Postage due');
  await rest(page);
  await page.keyboard.press('Escape');
  await expect.poll(() => saved(page)).toMatchObject({ stage: 'market' });
  await place(page, POST_OFFICE, 'show Nell');
  await page.keyboard.press('KeyE');
  await page.waitForFunction(() => (window as Api).__gta7.sim.interactions.prompt()?.includes('skip a line'));
  await expect(page.locator('.subtitle')).toContainText('Nell');
  for (let i = 0; i < 4; i++) {
    await rest(page);
    await page.keyboard.press('KeyE');
  }
  await expect.poll(() => saved(page)).toMatchObject({ stage: 'round' });
  const bike = await page.evaluate(() => {
    const g = (window as Api).__gta7;
    const v = g.sim.vehicles.find((v: Api) => v.kind === 'scooter' && v.persistent && !v.removed);
    g.place(v.pos.x - 1.15, v.pos.z, Math.PI / 2);
    return v.id;
  });
  await rest(page);
  await page.keyboard.press('KeyF');
  await page.waitForFunction(id => (window as Api).__gta7.sim.player.vehicle?.id === id, bike);
  const cash = (await state(page)).money;
  for (const [i, stop] of MAIL_ROUND.entries()) {
    await place(page, stop, 'post a letter');
    if (i === 1) await padTap(page, 12);
    else await page.keyboard.press('KeyE');
    await expect.poll(() => saved(page)).toMatchObject(i === 2 ? { stage: 'base' } : { stage: 'round', delivery: i + 1 });
    expect((await state(page)).player.vehicle).toBe('scooter');
  }
  expect((await state(page)).money).toBe(cash + 500);
  expect(errors).toEqual([]);
});

test('all six prints are distinct, paging is reversible and an ending needs a deliberate choice at the bird', async ({ page }) => {
  const errors = await start(page, 'decide');
  await phone(page);
  await expect(page.locator('.mail-actions')).not.toContainText('Give it to Vic');
  const prints = [];
  for (const [i, print] of CARDS.entries()) {
    await padTap(page, 15);
    await expect(page.locator('.mail-pagination')).toContainText(print.place);
    const picture = await page.locator('.mail-face').evaluate((c: HTMLCanvasElement) => c.toDataURL());
    expect(picture.length).toBeGreaterThan(10000);
    prints.push(picture);
    const dot = page.locator('.mail-dot').nth(i);
    await expect(dot).toHaveAttribute('aria-pressed', 'true');
  }
  expect(new Set(prints).size).toBe(6);
  await page.keyboard.press('Escape');
  await rest(page);
  await page.keyboard.press('Escape');
  await place(page, BIRD, 'last postcard');
  await page.keyboard.press('KeyE');
  const actions = page.locator('.mail-actions');
  await expect(actions).not.toContainText('Give it to Vic');
  await page.locator('.mail-card').click();
  await actions.getByText('Give it to Vic').click();
  await expect(actions.locator('.sel')).toHaveText('Go back');
  await rest(page);
  await page.keyboard.press('Escape');
  // A second click at the same place used to confirm the ending instantly.
  const keep = actions.getByText('Leave it under the bird');
  await keep.dblclick({ delay: 45 });
  await expect(page.locator('.mail-card')).toBeVisible();
  if (await actions.getByText('Go back').count() === 0) await keep.click();
  await expect(actions.locator('.sel')).toHaveText('Go back');
  await padTap(page, 13);
  await padTap(page, 0);
  await expect(page.locator('.mail-card')).toHaveCount(0);
  await expect.poll(() => saved(page)).toMatchObject({ stage: 'kept', tracking: false });
  expect(errors).toEqual([]);
});
