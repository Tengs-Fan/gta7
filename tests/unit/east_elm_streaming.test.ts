import { describe, expect, it } from 'vitest';
import { MOST } from '../../src/sim/pavements';
import type { Sim } from '../../src/sim/sim';
import { localX, localZ } from '../../src/world/frame';
import { aimAt, makeSim, step, teleport, world } from './helpers';

function arrive(startHour: number, density = 1) {
  const sim = makeSim({ world: world(), ambient: true, streetCrime: true, police: false, seed: 7, startHour });
  sim.peds.density = density;
  teleport(sim, 226, -166);
  // Look down to keep the same stretch in view and the demand for approaching walkers small.
  const look = aimAt(sim, { x: 226, y: -1, z: -166 });
  Object.assign(sim.cam, look.aimOrigin);
  Object.assign(sim.camDir, look.aimDir);
  sim.populate();
  return { sim, look };
}

const people = (s: Sim) => s.characters.filter(c => c.owner === 'ped' && !c.removed && !c.persistent && c.alive);
const residents = (s: Sim) => people(s).filter(c => s.peds.life.isElmResident(c));
const walkers = (s: Sim) => people(s).filter(c => c.brain?.mode === 'wander');

// These arrivals by the Sunset Ave stop used to put two buses 34 cm inside
// each other, or start one less than a metre behind a stopped bus at 7 m/s.
it.each([10234, 28973])('leaves a fresh rush-hour queue undamaged by East Elm (seed %i)', seed => {
  const sim = makeSim({ world: world(), ambient: true, streetCrime: true, police: false, seed, startHour: 17 });
  const stop = sim.buses.stops.find(p => Math.hypot(p.x - 267, p.z + 204) < 2)!;
  teleport(sim, stop.x, stop.z);
  sim.populate();
  const buses = sim.vehicles.filter(v => v.kind === 'bus' && v.owner === 'traffic');
  expect(buses.length).toBeGreaterThan(0);
  expect(sim.vehicles.filter(v => v.owner === 'traffic' && v.driver)).toHaveLength(sim.traffic.targetCount);
  step(sim, 0.5);
  for (const v of buses) {
    expect(v.dents).toHaveLength(0);
    expect(v.health).toBe(v.spec.health);
  }
});

describe('East Elm pedestrian streaming', () => {
  it.each([14, 23])('replaces walkers while the regulars keep their places at %i:00', hour => {
    const { sim } = arrive(hour);
    const { peds } = sim;
    const regulars = residents(sim);
    expect(regulars.some(c => c.brain?.elm)).toBe(true);
    if (hour === 23) expect(regulars.filter(c => c.brain?.mode === 'chat').length).toBeGreaterThanOrEqual(2);
    const plan = peds['plan'](sim.players[0]!);
    const wanted = Math.round(plan.reduce((n, cell) => n + cell.want, 0));
    const on = peds['tally'](plan);
    expect(regulars.some(c => on.has(c))).toBe(false);
    expect(walkers(sim).some(c => on.has(c))).toBe(true);

    // Let walkers leave without advancing the residents' own clocks. Both a steady stream and a second arrival
    // must allow for all occupied posts, including the club group, even if nobody new takes one.
    for (const repopulate of [false, true]) {
      for (const c of walkers(sim)) sim.removeCharacter(c);
      if (repopulate) peds.populate();
      else for (let tick = 0; tick < 16; tick++) peds.updateStreaming(0.51);
      expect(residents(sim)).toHaveLength(regulars.length);
      expect(people(sim).length - regulars.length).toBeGreaterThanOrEqual(wanted);
      expect(walkers(sim).length).toBeGreaterThan(0);
    }
  });

  it('releases the destination of a walker who takes a long stay at an Elm post', () => {
    const { sim } = arrive(23);
    const { peds } = sim;
    const { x, z } = peds['plan'](sim.players[0]!).find(w => w.seen)!.cell;
    const stopped = residents(sim).find(c => c.brain?.elm && Math.hypot(x - c.pos.x, z - c.pos.z) > 20)!;
    // A redirected walker can choose a wall along the way and never reach the street that wanted him.
    peds['bound'].set(stopped, { x, z, until: sim.time + 40 });
    peds.updateStreaming(0.51);
    expect(peds['bound'].has(stopped)).toBe(false);
  });

  it('allows for the final walking party inside the hard crowd cap', () => {
    const { sim } = arrive(14, 4); // Saturate the plan even with the view pointed down.
    expect(residents(sim).length).toBeGreaterThan(0);
    expect(people(sim)).toHaveLength(MOST);
    for (let tick = 0; tick < 12; tick++) {
      sim.removeCharacter(walkers(sim)[0]!);
      sim.peds.updateStreaming(0.51);
      expect(people(sim).length).toBeLessThanOrEqual(MOST);
    }
  });

  it('drops Elm assignments for a timed job and keeps the job crowd budget', () => {
    const { sim, look } = arrive(23);
    expect(residents(sim).length).toBeGreaterThan(0);
    Object.defineProperty(sim.traffic, 'onTheClock', { get: () => true });
    step(sim, 1, look);
    expect(residents(sim)).toHaveLength(0);
    for (const c of people(sim)) sim.removeCharacter(c);
    sim.peds.populate();
    expect(people(sim)).toHaveLength(sim.peds.targetCount);
    expect(residents(sim)).toHaveLength(0);
  });

  it('keeps ordinary shoppers at neighbouring windows, away from the painted shutters and bespoke counters', () => {
    const { sim } = arrive(14);
    const windows = sim.peds.life['windows'];
    expect(windows.some(q => Math.hypot(q.x - 232, q.z + 166) < 5)).toBe(true);
    for (const { frame, width, name } of sim.world.eastElm.values()) {
      expect(windows.some(q => Math.abs(localX(frame, q.x, q.z)) < width / 2 && Math.abs(localZ(frame, q.x, q.z)) < 1.5), name).toBe(false);
    }
  });
});
