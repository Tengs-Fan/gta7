import { describe, expect, it } from 'vitest';
import { makeBrain } from '../../src/sim/brains';
import type { Sim } from '../../src/sim/sim';
import type { Store } from '../../src/world/country/places';
import { rectContains } from '../../src/world/layout';
import { aimAt, makeSim, step, teleport, world } from './helpers';

const town = world().layout.country.places.town;
const diner = town.stores.find((s) => s.kind === 'diner')!;
const feed = town.stores.find((s) => s.kind === 'feed')!;
const saloon = town.stores.find((s) => s.name === 'THE RUSTY SPUR')!;
const DT = 1 / 20;

function onFoot(startHour: number, seed = 7, multiplayer = false) {
  const sim = makeSim({ ambient: true, streetCrime: true, police: false, startHour, seed, multiplayer });
  sim.clock.rate = 0;
  // Stand by the east crossing, watching the north row. Leave all seven benches in reach.
  teleport(sim, -831.4, -279);
  const look = aimAt(sim, { x: -872, y: 1.5, z: -279 });
  Object.assign(sim.cam, look.aimOrigin);
  Object.assign(sim.camDir, look.aimDir);
  sim.populate();
  return { sim, look };
}

const people = (sim: Sim) => sim.characters.filter((c) => c.owner === 'ped' && c.alive && !c.removed);

function seated(sim: Sim, s: Store) {
  const z = s.front === 'S' ? s.body.maxZ : s.body.minZ;
  return people(sim).filter((c) => c.sit === 1 && Math.abs(c.pos.z - z) < 1.4 && c.pos.x > s.body.minX && c.pos.x < s.body.maxX);
}

describe('Dry Creek on foot', () => {
  it.each([{ hour: 6.5, store: diner }, { hour: 12, store: feed }, { hour: 22, store: saloon }])('has company outside $store.name at $hour within the existing crowd', ({ hour, store }) => {
    const { sim } = onFoot(hour);
    const pair = seated(sim, store);
    expect(pair).toHaveLength(2);
    expect(pair[0]!.seatProp).toBe(pair[1]!.seatProp);
    expect(sim.world.layout.props[pair[0]!.seatProp]!.kind).toBe('bench');
    expect(Math.abs(pair[0]!.pos.x - pair[1]!.pos.x)).toBeCloseTo(0.84);
    expect(people(sim).length).toBeLessThanOrEqual(sim.peds.targetCount);
  });

  it('walks both ways, crosses the highway and stops to talk or look in windows clear of the doors', () => {
    const { sim, look } = onFoot(12);
    const moving = people(sim).filter((c) => c.brain?.mode === 'wander');
    for (const way of [-1, 1]) expect(moving.some((c) => Math.sin(c.heading) * way > 0.9)).toBe(true);
    let onDeck = 0;
    let total = 0;
    const acts = new Set<string>();
    for (let t = 1; t <= 100; t++) {
      step(sim, 1, look, DT);
      const crowd = people(sim);
      expect(crowd.length).toBeLessThanOrEqual(sim.peds.targetCount);
      for (const c of crowd) {
        const b = c.brain!;
        if (b.mode === 'cross') acts.add('cross');
        const { x, z } = c.pos;
        const deck = town.boardwalks.some((r) => rectContains(r, x, z));
        if (t > 30) {
          total++;
          if (deck) onDeck++;
        }
        if (!deck || b.phase !== 1 || (b.mode !== 'chat' && b.mode !== 'browse')) continue;
        const store = town.stores.find((s) => x >= s.body.minX && x <= s.body.maxX && Math.abs(z - (s.front === 'S' ? s.body.maxZ : s.body.minZ)) < 1.5);
        if (!store) continue;
        expect(Math.abs(x - (store.body.minX + store.body.maxX) / 2)).toBeGreaterThan(2);
        acts.add(b.mode);
      }
    }
    expect(acts).toEqual(new Set(['cross', 'chat', 'browse']));
    expect(onDeck / total).toBeGreaterThan(0.5);
  });

  it('lets the last haulers stand and walk off when Feed & Seed closes', () => {
    const { sim, look } = onFoot(17.99);
    const regulars = seated(sim, feed);
    sim.clock.set(18);
    let rising = false;
    for (let i = 0; i < 60; i++) {
      step(sim, 0.2, look, DT);
      if (regulars.some((c) => c.sit > 0 && c.sit < 1)) rising = true;
    }
    expect(rising).toBe(true);
    for (const c of regulars) expect(c.alive && !c.removed && c.sit === 0).toBe(true);
    expect(seated(sim, feed)).toHaveLength(0);
  });

  it('passes a sitter at the Rusty Spur after stepping aside into the clear lane', () => {
    const sim = makeSim({ police: false, streetCrime: true, startHour: 22, seed: 7 });
    teleport(sim, -831.4, -279);
    while (sim.peds.life.spawnSeated(9, true)) { /* fill the open benches */ }
    const sitter = seated(sim, saloon).sort((a, b) => a.pos.x - b.pos.x)[0]!;
    for (const c of people(sim)) if (c !== sitter) sim.removeCharacter(c);
    // Eastbound walker from the noon drive. Cutting back towards the wall here
    // points him at the sitter, so he used to wait for the entire visit.
    const c = sim.spawnCharacter('civilian', -781.2, -252.98);
    c.owner = 'ped';
    c.heading = 0.47;
    const [fromNode, toNode] = sim.world.walk.nearestWalk(c.pos.x, c.pos.z, 1)!;
    c.brain = { ...makeBrain('wander'), fromNode, toNode, lateral: 0.58, speedMul: 0.93 };
    step(sim, 2);
    expect(c.pos.x).toBeGreaterThan(-779.5);
    expect(sitter.sit).toBe(1);
  });

  it('clears the bench on gunfire, as on a city pavement', () => {
    const { sim, look } = onFoot(6.5);
    const pair = seated(sim, diner);
    const { x, z } = pair[0]!.pos;
    sim.peds.onViolence(x, z + 1, sim.player, 34);
    step(sim, 1.5, look, DT);
    for (const c of pair) {
      expect(c.sit).toBe(0);
      expect(['cower', 'flee']).toContain(c.brain!.mode);
    }
    expect(sim.crowd.clearAt(x, z)).toBe(false);
  });

  it('keeps multiplayer on its ordinary county walkers', () => {
    const { sim, look } = onFoot(12, 7, true);
    step(sim, 14, look, DT);
    expect(people(sim).length).toBeGreaterThan(5);
    expect(people(sim).some((c) => c.brain?.mode === 'sit' || c.brain?.mode === 'browse')).toBe(false);
  });
});
