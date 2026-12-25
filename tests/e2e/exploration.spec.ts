import { expect, test } from '@playwright/test';
import { boot, newGame, type Api } from './helpers';

test('map mist follows travel outside the map, persists and leaves mission guidance visible', async ({ page }) => {
  const errors = await boot(page, '/?intro=0', { plan: 'city' });
  await newGame(page);
  const open = async () => {
    await page.keyboard.press('KeyM');
    await expect(page.locator('.map-screen')).toBeVisible();
    await page.waitForTimeout(350);
  };
  const mist = page.locator('.map-mist');
  const tip = page.locator('.map-tip');
  const poi = (kind: string) => page.evaluate((kind) => {
    const sim = (window as Api).__gta7.sim;
    const b = sim.world.layout.bounds;
    const cx = (b.landMinX + b.beachEndX) / 2;
    const cz = (b.landMinZ + b.landMaxZ) / 2;
    const k = Math.min(innerWidth / (2 * (b.worldMaxX - cx)), innerHeight / (2 * (b.worldMaxZ - cz)));
    const { x, z } = sim.world.layout.pois.find((p: Api) => p.kind === kind);
    return { x, z, px: innerWidth / 2 + (x - cx) * k, py: innerHeight / 2 + (z - cz) * k };
  }, kind);
  const hospital = await poi('hospital');
  const lou = await poi('contactLou');
  await open();
  await expect(mist).toHaveAttribute('aria-pressed', 'true');
  await page.screenshot({ path: 'test-results/map-mist-new.png' });
  await page.mouse.move(lou.px, lou.py);
  await expect(tip).toContainText('Mama Lou');
  await page.mouse.move(hospital.px, hospital.py);
  await expect(tip).toBeHidden();
  await page.keyboard.press('KeyV');
  await expect(mist).toHaveAttribute('aria-pressed', 'false');
  await expect(tip).toContainText('Hospital');
  await mist.click();
  await expect(mist).toHaveAttribute('aria-pressed', 'true');
  await page.keyboard.press('KeyM');
  await expect(page.locator('.map-screen')).toHaveCount(0);

  const visit = async (x: number, z: number) => {
    await page.evaluate(([x, z]) => (window as Api).__gta7.place(x, z, 0), [x, z]);
    await page.waitForTimeout(700);
  };
  await visit(hospital.x, hospital.z);
  await visit(-2690, 116);
  await open();
  await page.screenshot({ path: 'test-results/map-mist-west.png' });
  await page.reload();
  await newGame(page);
  await open();
  await page.mouse.move(hospital.px, hospital.py);
  await expect(tip).toContainText('Hospital');
  await page.screenshot({ path: 'test-results/map-mist-return.png' });
  expect(errors).toEqual([]);
});
