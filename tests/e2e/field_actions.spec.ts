import { expect, test } from '@playwright/test';
import { boot, newGame, type Api } from './helpers';

test('the gun by a fallen officer can be seen and picked up on foot', async ({ page }) => {
  const errors = await boot(page, '/?intro=0', { plan: 'city' });
  await newGame(page);
  const drop = await page.evaluate(() => {
    const g = (window as Api).__gta7;
    const s = g.sim;
    s.ambient = s.policeEnabled = false;
    g.place(-40, -3.5, Math.PI / 2);
    g.game.renderer.cameraCtl.reset(s);
    g.setCamera(Math.PI / 2, -0.15);
    s.player.inventory.clear();
    const cop = s.spawnCharacter('cop', -35, -3.5);
    s.police.equipOfficer(cop, null);
    s.combat.damageCharacter(cop, 500, s.player, 'bullet', 1, 0, 0);
    g.setWanted(0);
    const item = s.pickups.find((p: Api) => p.tag === 'drop' && p.kind === 'weapon');
    return { id: item.id, gun: item.weapon, rounds: item.amount };
  });
  expect(drop).toMatchObject({ gun: 'pistol', rounds: 12 });
  const visible = () => page.evaluate(id => {
    const r = (window as Api).__gta7.game.renderer;
    return r.markers.pickupViews.get(id)?.visible ?? false;
  }, drop.id);
  await expect.poll(visible).toBe(true);
  await page.keyboard.down('KeyW');
  await page.waitForFunction(() => (window as Api).__gta7.sim.player.inventory.current === 'pistol', null, { timeout: 5000 });
  await page.keyboard.up('KeyW');
  await expect.poll(visible).toBe(false);
  expect(await page.evaluate(() => (window as Api).__gta7.sim.player.inventory.total('pistol'))).toBe(drop.rounds);
  expect(errors).toEqual([]);
});
