// The player's flat behind the safehouse's door (world/shops.ts Places.home, sim/home.ts): in and out by its door, the bed
// that passes the night and saves, the wardrobe, the radio, Lou's note, what the story leaves there, and that it is no shop.

import { describe, expect, it } from 'vitest';
import { multiplayerInteractions } from '../../src/net/mpPlaces';
import { homeSeen, KEEPSAKES, keepsakes, louNote, SLEEP_HOURS } from '../../src/sim/home';
import { MP_NO_SAVE } from '../../src/sim/interactions';
import { OUTFITS, ownedOutfits, outfitOf } from '../../src/sim/outfits';
import { Progress } from '../../src/sim/progress';
import { propertyState } from '../../src/sim/properties';
import { serializeExt } from '../../src/sim/saveExt';
import { MP_NO_OUTFITS } from '../../src/sim/shops';
import type { Sim } from '../../src/sim/sim';
import { CITY_SEED } from '../../src/world/constants';
import { GRID_PLAN } from '../../src/world/streets';
import type { Place } from '../../src/world/shops';
import { StaticWorld } from '../../src/world/staticWorld';
import { streetPlan } from '../../src/world/streetPlan';
import { input, makeSim, step, teleport } from './helpers';

const worlds = [GRID_PLAN, streetPlan()].map((plan) => [plan.name, new StaticWorld(CITY_SEED, plan)] as const);

/** Walks the player straight towards a spot for up to `s` seconds; how near he came. */
function walk(sim: Sim, to: { x: number; z: number }, s = 4): number {
  const p = sim.player;
  let best = Infinity;
  for (let t = 0; t < s && best > 0.25; t += 1 / 60) {
    step(sim, 1 / 60, input({ moveZ: 1, cameraYaw: Math.atan2(to.x - p.pos.x, to.z - p.pos.z) }));
    best = Math.min(best, Math.hypot(p.pos.x - to.x, p.pos.z - to.z));
  }
  return best;
}

const press = (sim: Sim): void => {
  step(sim, 1 / 60, input({ interact: true }));
};

describe.each(worlds)('the flat in the city on the plan "%s"', (_, world) => {
  const home = world.places.home!;
  const poi = world.layout.pois.find((p) => p.id === 'safehouse')!;
  const make = (opts = {}): Sim => makeSim({ world, police: false, ...opts });
  const at = (sim: Sim, i: number): void => {
    teleport(sim, home.goods[i]!.x, home.goods[i]!.z);
    step(sim, 1 / 60);
  };

  it('lies in the safehouse, its door by the place on the pavement', () => {
    const b = world.layout.buildings.find((o) => o.id === home.spec.building)!;
    const t = b.tiers[0]!;
    expect(b.special).toBe('safehouse');
    for (const [a, b_] of [[home.rect.minX, t.minX], [home.rect.minZ, t.minZ], [t.maxX, home.rect.maxX], [t.maxZ, home.rect.maxZ]] as const) expect(a - b_).toBeGreaterThan(-0.01);
    expect(home.ceiling).toBeLessThan(t.y0 + b.groundH);
    const l = home.local(poi.x, poi.z);
    expect(Math.abs(l.x - home.plan.door.x)).toBeLessThan(0.8);
    expect(home.contains(poi.x, poi.z)).toBe(false);
  });

  it('is walked into from there, up to everything in it, and out again', () => {
    const sim = make();
    for (const g of home.goods) {
      teleport(sim, poi.x, poi.z);
      expect(walk(sim, home.outside)).toBeLessThan(0.3);
      expect(walk(sim, home.inside)).toBeLessThan(0.3);
      for (let k = 0, near = Infinity; near > 0.3; k++) {
        expect(k).toBeLessThan(12);
        const p = sim.player.pos;
        const via = home.walk(p.x, p.z, g.x, g.z);
        walk(sim, via, 1.5);
        near = Math.hypot(p.x - g.x, p.z - g.z);
      }
      const out = sim.world.places.way(sim.player.pos.x, sim.player.pos.z, poi.x, poi.z);
      expect(out).not.toBeNull();
    }
    teleport(sim, home.inside.x, home.inside.z);
    expect(walk(sim, home.outside)).toBeLessThan(0.3);
  });

  it('is entered by the door only', () => {
    const sim = make();
    for (const x of [0.4, 1.8, 3.6]) {
      const a = home.at(x, -1.6);
      teleport(sim, a.x, a.z);
      walk(sim, home.at(x, 2), 1.5);
      expect(home.contains(sim.player.pos.x, sim.player.pos.z)).toBe(false);
    }
  });

  it('has a window one sees through between walls one does not', () => {
    const y = home.floor + 1.5;
    const through = (x: number, h = y): boolean => {
      const [a, b] = [home.at(x, -1.5), home.at(x, 1.4)];
      return world.lineOfSight(a.x, h, a.z, b.x, h, b.z);
    };
    expect(through(1.8)).toBe(true);
    expect(through(3.6)).toBe(false);
    expect(through(1.8, home.floor + 0.4)).toBe(false);
  });

  it('puts him to bed: six hours on, healed, and asked where to save', () => {
    const sim = make();
    const heard: string[] = [];
    sim.events.on('saveRequested', (e) => heard.push(e.poi));
    propertyState(sim.progress).business = true;
    at(sim, 0);
    const from = sim.clock.day * 24 + sim.clock.hours;
    sim.player.health = 20;
    expect(sim.interactions.prompt()).toContain('sleep');
    press(sim);
    expect(heard).toEqual([]);
    step(sim, 2.5);
    expect(heard).toEqual(['safehouse']);
    expect(sim.player.health).toBe(sim.player.maxHealth);
    expect(sim.clock.day * 24 + sim.clock.hours - from).toBeGreaterThan(SLEEP_HOURS);
    expect(sim.clock.day * 24 + sim.clock.hours - from).toBeLessThan(SLEEP_HOURS + 0.5);
    // A night's sleep earns no takings.
    expect(propertyState(sim.progress).uncollected).toBeLessThan(40);
  });

  it('gives him no sleep with the police after him', () => {
    const sim = make();
    const heard: string[] = [];
    sim.events.on('saveRequested', (e) => heard.push(e.poi));
    at(sim, 0);
    sim.wanted.setLevel(2);
    const { hours } = sim.clock;
    expect(sim.interactions.prompt()).toMatch(/cops/);
    press(sim);
    step(sim, 2.5);
    expect(heard).toEqual([]);
    expect(sim.clock.hours - hours).toBeLessThan(0.5);
  });

  it('keeps the marker before the door, which saves and leaves the clock alone', () => {
    const sim = make();
    const heard: string[] = [];
    sim.events.on('saveRequested', (e) => heard.push(e.poi));
    teleport(sim, poi.x, poi.z);
    step(sim, 1 / 60);
    const { hours } = sim.clock;
    press(sim);
    expect(heard).toEqual(['safehouse']);
    expect(sim.clock.hours - hours).toBeLessThan(0.1);
  });

  it('has his own clothes in the wardrobe, and what he has bought', () => {
    const sim = make();
    at(sim, 1);
    expect(sim.interactions.prompt()).toMatch(/^Nothing else/);
    press(sim);
    step(sim, 1.2);
    expect(outfitOf(sim.player.appearance)?.id).toBe('own');
    ownedOutfits(sim).add('tan');
    const money = sim.progress.money;
    expect(sim.interactions.prompt()).toContain(OUTFITS.find((o) => o.id === 'tan')!.name);
    press(sim);
    step(sim, 1.2);
    expect(outfitOf(sim.player.appearance)?.id).toBe('tan');
    expect(sim.progress.money).toBe(money);
  });

  it('has a radio to tune and a note to read', () => {
    const sim = make();
    let knob = 0;
    const said: string[] = [];
    sim.events.on('homeRadio', () => knob++);
    sim.events.on('message', (e) => said.push(e.text));
    at(sim, 2);
    press(sim);
    expect(knob).toBe(1);
    at(sim, 3);
    press(sim);
    expect(said).toEqual([louNote(sim.progress)]);
  });

  it('is no shop: nobody serves there, nothing is robbed, and no policeman comes in for a man who is not wanted', () => {
    expect(world.places.list).not.toContain(home as unknown as Place);
    const sim = make({ police: true, ambient: true, shopPeople: true });
    teleport(sim, home.goods[2]!.x, home.goods[2]!.z);
    for (let s = 0; s < 25; s++) {
      step(sim, 1);
      expect(sim.characters.filter((c) => c !== sim.player && home.contains(c.pos.x, c.pos.z))).toEqual([]);
    }
    expect(sim.wanted.level).toBe(0);
    expect(Object.keys(serializeExt(sim) ?? {})).not.toContain('home');
  });

  it('only says why not in a multiplayer room', () => {
    const { markers } = multiplayerInteractions(world, () => null);
    expect(markers.filter((m) => m.kind === 'home').map((m) => m.label)).toEqual([MP_NO_SAVE, MP_NO_OUTFITS]);
  });
});

describe('what the story leaves in the flat', () => {
  it('comes with each job, in whatever order they are done', () => {
    const [, world] = worlds[0]!;
    const p = new Progress();
    const home = world.places.home!;
    expect(homeSeen(p, home)!.keepsakes).toBe(0);
    expect(homeSeen(p, world.places.bank!)).toBeNull();
    p.missionsDone.push('showroom', 'wheels', 'delivery');
    expect(keepsakes(p)).toBe((1 << KEEPSAKES.indexOf('showroom')) | (1 << KEEPSAKES.indexOf('delivery')));
    p.missionsDone.push(...KEEPSAKES);
    expect(keepsakes(p)).toBe(2 ** KEEPSAKES.length - 1);
    expect(louNote(p)).not.toBe(louNote(new Progress()));
  });
});
