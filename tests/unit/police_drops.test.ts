import { describe, expect, it } from 'vitest';
import { WEAPONS } from '../../src/sim/specs';
import { input, makeSim, placeInCar, teleport } from './helpers';
import { officer } from './r2_police_helpers';

const dt = 1 / 60;
const drops = (sim: ReturnType<typeof makeSim>) => sim.pickups.filter((p) => p.tag === 'drop' && p.kind === 'weapon');

describe('fallen officers', () => {
  it.each([['cop', 'pistol'], ['swat', 'smg']] as const)('drops the %s’s %s once and equips it on foot', (role, weapon) => {
    const sim = makeSim({ police: false });
    const cop = officer(sim, -40, -3.5, role);
    const inv = sim.player.inventory;
    inv.clear();
    sim.combat.damageCharacter(cop, 10, sim.player, 'bullet', 1, 0, 0);
    expect(drops(sim)).toHaveLength(0);
    sim.combat.damageCharacter(cop, 500, sim.player, 'bullet', 1, 0, 0);
    sim.combat.kill(cop, sim.player, 'bullet', 1, 0);
    expect(drops(sim)).toHaveLength(1);
    const gun = drops(sim)[0]!;
    expect(gun).toMatchObject({ weapon, amount: WEAPONS[weapon].mag, respawn: 0 });
    expect(Math.hypot(gun.pos.x - cop.pos.x, gun.pos.z - cop.pos.z)).toBeLessThan(1.3);
    expect(gun.pos.y).toBe(sim.world.groundHeight(gun.pos.x, gun.pos.z));
    teleport(sim, cop.pos.x, cop.pos.z);
    sim.update(dt, input());
    expect(inv.current).toBe(weapon);
    expect(inv.total(weapon)).toBe(WEAPONS[weapon].mag);
    expect(drops(sim)).toHaveLength(0);
  });

  it('uses the equipped gun and gives just the ammo to an owner without switching weapons', () => {
    const sim = makeSim();
    const cop = officer(sim, -40, -3.5);
    cop.inventory.give('shotgun', 999);
    cop.inventory.current = 'shotgun';
    const inv = sim.player.inventory;
    inv.give('shotgun', 4);
    inv.current = 'fists';
    sim.combat.kill(cop, sim.player, 'melee', 0, 1);
    teleport(sim, cop.pos.x, cop.pos.z);
    sim.pickupSys.update(dt);
    sim.pickupSys.update(dt);
    expect(inv.total('shotgun')).toBe(4 + WEAPONS.shotgun.mag);
    expect(inv.current).toBe('fists');
  });

  it('places the pickup by the door when an officer dies in a cruiser', () => {
    const sim = makeSim();
    const car = sim.spawnVehicle('police', -40, -3.5, 0);
    const cop = officer(sim, car.pos.x, car.pos.z);
    sim.seat(cop, car, 1);
    sim.combat.damageCharacter(cop, 500, sim.player, 'bullet', 1, 0, 0);
    expect(cop.vehicle).toBeNull();
    expect(drops(sim)).toHaveLength(1);
    teleport(sim, cop.pos.x, cop.pos.z);
    sim.pickupSys.update(dt);
    expect(sim.player.inventory.current).toBe('pistol');
  });

  it('leaves the gun for another player on foot if the driver passes over it', () => {
    const sim = makeSim();
    const cop = officer(sim, -40, -3.5);
    placeInCar(sim, sim.spawnVehicle('sedan', -40, -3.5, 0));
    sim.combat.kill(cop, sim.player, 'vehicle', 0, 1);
    sim.pickupSys.update(dt);
    expect(drops(sim)[0]?.removed).toBe(false);
    const other = sim.addPlayer(-40, -3.5);
    sim.pickupSys.update(dt);
    expect(other.character.inventory.current).toBe('pistol');
    expect(sim.player.inventory.has('pistol')).toBe(false);
    expect(drops(sim)[0]?.removed).toBe(true);
  });

  it('lets a full player leave a drop behind and expires it after 30 seconds', () => {
    const sim = makeSim();
    const cop = officer(sim, -40, -3.5);
    sim.combat.kill(cop, sim.player, 'bullet', 0, 1);
    sim.player.inventory.give('pistol', 20000);
    teleport(sim, cop.pos.x, cop.pos.z);
    sim.pickupSys.update(dt);
    const gun = drops(sim)[0]!;
    expect(gun.removed).toBe(false);
    sim.time += 31;
    sim.pickupSys.update(dt);
    expect(gun.removed).toBe(true);
  });

  it('skips unarmed officers and armed civilians', () => {
    const sim = makeSim();
    const civilian = sim.spawnCharacter('civilian', -40, -3.5);
    civilian.inventory.give('pistol', 12);
    civilian.inventory.current = 'pistol';
    sim.combat.kill(civilian, sim.player, 'bullet', 0, 1);
    sim.combat.kill(sim.spawnCharacter('cop', -40, -3.5), sim.player, 'bullet', 0, 1);
    expect(drops(sim)).toHaveLength(0);
  });
});
