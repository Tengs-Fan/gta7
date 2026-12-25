import { describe, expect, it } from 'vitest';
import { marketCustomer } from '../../src/sim/cedarMarket';
import { MARKET, PRODUCE_STANDS } from '../../src/world/country/harbour';
import { input, makeSim, placeInCar, step, teleport, world } from './helpers';

describe('Cedar Public Market counters', () => {
  const w = world();
  const [flowers, fish, fruit, waffles] = PRODUCE_STANDS;
  function visit(day = 1, multiplayer = false) {
    const sim = makeSim({ world: w, ambient: true, police: false, startHour: 13, streetCrime: true, multiplayer });
    sim.clock.rate = 0;
    sim.clock.day = day;
    sim.weather.override('clear', 0);
    step(sim, 1 / 60);
    teleport(sim, MARKET.x, MARKET.z + 1);
    sim.populate();
    return sim;
  }

  it('sells the displayed food at the staffed canopies and rotates the day off with the traders', () => {
    for (const day of [1, 2, 3]) {
      const sim = visit(day);
      const money: number[] = [];
      const pickups: string[] = [];
      sim.events.on('money', (ev) => money.push(ev.amount));
      sim.events.on('pickup', (ev) => pickups.push(ev.kind));
      for (const [x, name, price, gain] of [[fish, '3 oysters', 6, 24], [fruit, 'fresh plums', 4, 16], [waffles, 'a maple waffle', 5, 20]] as const) {
        teleport(sim, x, 107.6);
        sim.player.health = 40;
        const cash = sim.progress.money;
        const spent = sim.progress.stats.moneySpent;
        const staffed = sim.characters.some((c) => c.owner === 'ped' && c.act === 'wait' && c.pos.x === x && c.pos.z < 105);
        const prompt = sim.interactions.prompt();
        step(sim, 1 / 60, input({ interact: true }));
        if (staffed) {
          expect(prompt).toContain(name + ' • $' + price);
          expect(money.pop()).toBe(-price);
          expect(pickups.pop()).toBe('health');
        } else {
          expect(prompt).toContain('Back tomorrow');
          expect(money).toEqual([]);
          expect(pickups).toEqual([]);
        }
        expect(sim.player.health).toBe(staffed ? 40 + gain : 40);
        expect(sim.progress.money).toBe(staffed ? cash - price : cash);
        expect(sim.progress.stats.moneySpent).toBe(staffed ? spent + price : spent);
      }
    }
  });

  it('limits healing to the player’s current cap and never charges for full health or insufficient cash', () => {
    const sim = visit();
    teleport(sim, waffles, 107.5);
    sim.player.maxHealth = 150;
    sim.player.health = 147;
    sim.progress.money = 4;
    expect(sim.interactions.prompt()).toContain('need $5');
    sim.interactions.interact();
    expect([sim.progress.money, sim.player.health]).toEqual([4, 147]);
    sim.progress.money = 10;
    expect(sim.interactions.prompt()).toContain('+3 health');
    sim.interactions.interact();
    expect(sim.interactions.prompt()).toContain('full health');
    sim.interactions.interact();
    expect([sim.progress.money, sim.player.health]).toEqual([5, 150]);
  });

  it('closes in rain and outside trading hours even if the seller is still in view', () => {
    const sim = visit();
    teleport(sim, fish, 107.7);
    sim.player.health = 45;
    const cash = sim.progress.money;
    sim.clock.set(19);
    expect(sim.interactions.prompt()).toContain('8 AM to 7 PM');
    sim.interactions.interact();
    sim.clock.set(8);
    expect(sim.interactions.prompt()).toContain('oysters');
    sim.weather.override('rain', 0);
    step(sim, 1 / 60);
    expect(sim.interactions.prompt()).toContain('dry weather');
    sim.interactions.interact();
    expect([sim.progress.money, sim.player.health]).toEqual([cash, 45]);
  });

  it('rechecks the seller on E and lets other stalls keep trading', () => {
    const sim = visit();
    teleport(sim, fish, 107.7);
    sim.player.health = 45;
    const cash = sim.progress.money;
    expect(sim.interactions.prompt()).toContain('oysters');
    const seller = sim.characters.find((c) => c.act === 'wait' && c.pos.x === fish)!;
    const florist = sim.characters.find((c) => c.act === 'wait' && c.pos.x === flowers)!;
    expect(marketCustomer(seller, sim.player)).toBe(sim.player);
    expect(marketCustomer(florist, sim.player)).toBeNull();
    sim.removeCharacter(seller);
    sim.interactions.interact();
    expect(sim.interactions.prompt()).toContain('stepped away');
    expect([sim.progress.money, sim.player.health]).toEqual([cash, 45]);
    teleport(sim, waffles, 107.7);
    expect(sim.interactions.prompt()).toContain('waffle');
  });

  it('lets the florist finish speaking, then cycles four local tips without charging', () => {
    const sim = visit();
    teleport(sim, flowers, 107.5);
    const cash = sim.progress.money;
    const tips: string[] = [];
    sim.events.on('message', (m) => tips.push(m.text));
    for (let i = 0; i < 5; i++) {
      expect(sim.interactions.prompt()).toContain('florist');
      sim.interactions.interact();
      expect(sim.interactions.prompt()).toBeNull();
      sim.interactions.interact();
      expect(tips).toHaveLength(i + 1);
      sim.time += 7;
    }
    expect(new Set(tips).size).toBe(4);
    expect(tips[4]).toBe(tips[0]);
    expect(sim.progress.money).toBe(cash);
  });

  it('keeps the central courier marker and nearby vehicle actions clear, with no counter markers or multiplayer offers', () => {
    const sim = visit();
    const cash = sim.progress.money;
    sim.player.health = 50;
    expect(sim.interactions.current()?.id).toBe('cedar_market');
    for (const z of [104.4, 107.4, 110]) {
      teleport(sim, waffles, z);
      expect(sim.interactions.current()).toBeNull();
      if (z !== 107.4) expect(sim.interactions.prompt()).toBeNull();
    }
    teleport(sim, waffles, 107.5);
    const v = sim.spawnVehicle('sportbike', waffles, 109, 0);
    expect(sim.interactions.prompt()).toContain('Press F');
    sim.interactions.interact();
    placeInCar(sim, v);
    teleport(sim, waffles, 107.5);
    sim.interactions.interact();
    expect([sim.progress.money, sim.player.health]).toEqual([cash, 50]);
    const mp = visit(1, true);
    teleport(mp, waffles, 107.5);
    expect(mp.interactions.prompt()).toBeNull();
  });
});
