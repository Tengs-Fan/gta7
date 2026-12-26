import { expect, test } from '@playwright/test';
import { boot, newGame, type Api } from './helpers';
import { BRIDGE_BOX, KESTREL, KESTREL_BOX, kestrelPoint, SUMMIT, tramPoint } from '../../src/world/country/kestrel';
import { rectCX } from '../../src/world/layout';

test('the mountain radar follows the switchbacks and the map reveals the climb as it is explored', async ({ page }, info) => {
  const errors = await boot(page, '/?intro=0', { plan: 'city' });
  await newGame(page);
  const bridge = rectCX(BRIDGE_BOX);
  const radar = await page.evaluate(({ roads, cable, bridge }) => {
    const { canvas, minX, minZ } = (window as Api).__gta7.game.mapImage;
    const ctx = new OffscreenCanvas(1, 1).getContext('2d', { willReadFrequently: true })!;
    const sample = ({ x, z }: { x: number; z: number }) => {
      ctx.drawImage(canvas, Math.floor(x - minX), Math.floor(z - minZ), 1, 1, 0, 0, 1, 1);
      return [...ctx.getImageData(0, 0, 1, 1).data];
    };
    return { roads: roads.map(sample), lift: sample(cable), sea: sample({ x: bridge - 30, z: -500 }) };
  }, {
    // Both bridge ends, the open span and the outside of each hairpin.
    roads: [BRIDGE_BOX.minZ, -500, BRIDGE_BOX.maxZ].map(z => ({ x: bridge, z })).concat([240, 740, 1190].map(kestrelPoint)),
    cable: tramPoint(68 / 222), bridge,
  });
  const luma = ([r, g, b]: number[]) => 0.21 * r! + 0.72 * g! + 0.07 * b!;
  for (const colour of radar.roads) expect(luma(colour) - luma(radar.sea)).toBeGreaterThan(100);
  expect(radar.lift[1]! - radar.lift[0]!).toBeGreaterThan(55); // The turquoise cable crosses over the road.

  const east = kestrelPoint(630), west = kestrelPoint(160);
  const visit = async (spot: typeof east) => {
    const start = await page.evaluate(({ x, z, heading }) => {
      const g = (window as Api).__gta7;
      g.place(x, z, heading);
      return g.sim.time;
    }, spot);
    // The HUD records a visit every 350 ms. A fixed frame count would skip the turn on a fast machine.
    await page.waitForFunction(t => (window as Api).__gta7.sim.time >= t + 0.5, start);
  };
  const open = async () => {
    await page.keyboard.press('KeyM');
    await expect(page.locator('.map-title')).toHaveText(KESTREL.toUpperCase());
    await expect(page.locator('.map-mist')).toHaveAttribute('aria-pressed', 'true');
    await page.waitForTimeout(350); // The map's input guard.
  };
  // Measure in CSS pixels using the displayed scale, then sample the actual backing store.
  const paper = (point: { x: number; z: number }, centre: { x: number; z: number }) => page.evaluate(({ point, centre }) => {
    const canvas = document.querySelector<HTMLCanvasElement>('.map-screen > canvas')!;
    const ruler = document.querySelector<HTMLElement>('.map-ruler')!;
    const k = parseFloat(ruler.style.width) / parseFloat(ruler.textContent!);
    const x = canvas.width * (0.5 + (point.x - centre.x) * k / canvas.clientWidth);
    const y = canvas.height * (0.5 + (point.z - centre.z) * k / canvas.clientHeight);
    const ctx = new OffscreenCanvas(1, 1).getContext('2d', { willReadFrequently: true })!;
    ctx.drawImage(canvas, Math.floor(x), Math.floor(y), 1, 1, 0, 0, 1, 1);
    return [...ctx.getImageData(0, 0, 1, 1).data];
  }, { point, centre });

  await visit(east);
  await open();
  const hidden = await paper(west, east);
  await page.screenshot({ path: info.outputPath('first-visit.png') });
  await page.keyboard.press('KeyM');
  await expect(page.locator('.map-screen')).toHaveCount(0);
  await visit(west);
  await visit(east);
  await open();
  const seen = await paper(west, east);
  expect(seen[0]! - hidden[0]!).toBeGreaterThan(25);
  expect(luma(seen)).toBeGreaterThan(230);

  // With mist off, the entire island and the southern landing fit on the local sheet.
  await page.locator('.map-mist').click();
  await expect(page.locator('.map-mist')).toHaveAttribute('aria-pressed', 'false');
  const centre = { x: rectCX(KESTREL_BOX), z: (KESTREL_BOX.minZ + BRIDGE_BOX.maxZ + 70) / 2 };
  const landing = { x: bridge, z: BRIDGE_BOX.maxZ - 15 };
  await expect.poll(async () => luma(await paper(landing, centre))).toBeGreaterThan(230);
  expect(luma(await paper(SUMMIT, centre))).toBeLessThan(105);
  await page.screenshot({ path: info.outputPath('kestrel-local.png') });
  expect(errors).toEqual([]);
});
