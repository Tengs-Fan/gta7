// The first three jobs' drives (src/sim/missions/onTheWay.ts), driven through the streets by a bot at a player's pace:
// something is said or happens all the way, the things met on the road are there, and none of it stops the job.
import { describe, expect, it } from 'vitest';
import { missionSpots } from '../../src/sim/missions/spots';
import { laneHeading, laneRight, laneX, laneZ } from '../../src/world/roads';
import { car, clearRoad, driveTo, DT, idle, Listener, LONGEST, park } from './drive_listener';
import { input, teleport } from './helpers';
import { boardCar, gameSim } from './story2_bots';

const SEEDS = [1, 2, 3, 4, 5, 6];

describe("the first three jobs' drives", () => {
  it('Wheels: Lou calls all the way across town, two cars have crashed on it, and he gets there', () => {
    let met = 0;
    let there = 0;
    for (const seed of SEEDS) {
      const sim = gameSim('wheels', seed);
      sim.cheats.neverWanted = true;
      const spots = missionSpots(sim.world);
      sim.missions.start('wheels');
      idle(sim, () => sim.missions.active!.objectiveText === 'Steal a car', 30);
      // (He takes another car than the one that stands ready for him, missions/walt.ts.)
      const walts = sim.missions.active!.markers.find((o) => o.label === 'An easy one')?.vehicle;
      const v = car(sim, sim.player.pos.x, sim.player.pos.z);
      const ear = new Listener(sim);
      // The two of them are off the road: no corner of either reaches into the way of a car in the kerb lane.
      const reach = () => {
        const wrecks = sim.missions.active!.vehicles.filter((o) => o !== v && o !== walts && (o.kind === 'sedan' || o.kind === 'compact') && !o.driver);
        return wrecks.map((o) => {
          const { lane } = sim.roads.nearestLane(o.pos.x, o.pos.z);
          const [fx, fz] = [Math.sin(o.heading), Math.cos(o.heading)];
          return Math.min(...[[1, 1], [1, -1], [-1, 1], [-1, -1]].map(([a, b]) => Math.abs(laneRight(lane, o.pos.x + fx * o.halfL * a! + fz * o.halfW * b!, o.pos.z + fz * o.halfL * a! - fx * o.halfW * b!))));
        });
      };
      let first: number[] = [];
      const id = sim.missions.active!.watch(() => {
        if (first.length === 0) first = reach();
      });
      if (driveTo(sim, v, spots.louBay, 22, ear)) there++;
      sim.missions.active?.unwatch(id);
      console.log(`[drives] wrecks clear of the kerb lane's middle by ${first.map((r) => r.toFixed(2)).join(' and ')} m, at the end ${reach().map((r) => r.toFixed(2)).join(' and ')}`);
      for (const r of first) expect(r).toBeGreaterThan(1.1);
      console.log(`[drives] wheels ${seed}: longest ${ear.longest.toFixed(0)} s, ${ear.where}\n  ${ear.lines.join('\n  ')}`);
      expect(ear.longest, ear.where).toBeLessThan(LONGEST);
      if (ear.lines.some((l) => l.includes('Two fools'))) met++;
      if (v.drivable) {
        park(v, spots.louBay);
        idle(sim, () => sim.missions.active === null, 30);
        expect(sim.progress.hasDone('wheels')).toBe(true);
      }
    }
    expect(there).toBeGreaterThanOrEqual(5);
    expect(met).toBeGreaterThanOrEqual(4);
  }, 240_000);

  it('Hot Delivery: from Lou to the lot and on to the buyer', () => {
    let there = 0;
    let met = 0;
    for (const seed of SEEDS) {
      const sim = gameSim('delivery', seed);
      sim.cheats.neverWanted = true;
      const spots = missionSpots(sim.world);
      teleport(sim, spots.lou.x, spots.lou.z);
      sim.missions.start('delivery');
      idle(sim, () => sim.missions.active!.objectiveText === 'Collect the package', 30);
      const v = car(sim, spots.lou.x, spots.lou.z);
      const ear = new Listener(sim);
      if (driveTo(sim, v, spots.packagePickup, 55, ear)) there++;
      if (ear.lines.some((l) => l.includes('patrol car'))) met++;
      console.log(`[drives] delivery ${seed}: longest ${ear.longest.toFixed(0)} s, ${ear.where}\n  ${ear.lines.join('\n  ')}`);
      expect(ear.longest, ear.where).toBeLessThan(LONGEST);
      sim.playerCtl.ejectPlayer(true);
      teleport(sim, spots.packagePickup.x, spots.packagePickup.z);
      idle(sim, () => sim.missions.active!.timer !== null, 3);
      const w = car(sim, spots.packagePickup.x, spots.packagePickup.z);
      const on = new Listener(sim);
      driveTo(sim, w, spots.packageDrop, 50, on, 80);
      console.log(`[drives] delivery ${seed} on: longest ${on.longest.toFixed(0)} s, ${on.where}\n  ${on.lines.join('\n  ')}`);
      expect(on.longest, on.where).toBeLessThan(LONGEST);
    }
    expect(there).toBeGreaterThanOrEqual(5);
    expect(met).toBeGreaterThanOrEqual(3);
  }, 240_000);

  it('Repo Man: there past one of theirs, and back with the car', () => {
    let there = 0;
    let met = 0;
    for (const seed of SEEDS) {
      const sim = gameSim('repo', seed);
      sim.cheats.neverWanted = true;
      sim.cheats.godMode = true;
      const spots = missionSpots(sim.world);
      teleport(sim, spots.lou.x, spots.lou.z);
      sim.missions.start('repo');
      idle(sim, () => sim.missions.active!.objectiveText === 'Steal the Nightjar GT', 30);
      const v = car(sim, spots.lou.x, spots.lou.z);
      const ear = new Listener(sim);
      if (driveTo(sim, v, spots.repoCar, 50, ear)) there++;
      if (ear.lines.some((l) => l.includes('painted teal'))) met++;
      console.log(`[drives] repo ${seed}: longest ${ear.longest.toFixed(0)} s, ${ear.where}\n  ${ear.lines.join('\n  ')}`);
      expect(ear.longest, ear.where).toBeLessThan(LONGEST);
      sim.playerCtl.ejectPlayer(true);
      const m = sim.missions.active!;
      const nightjar = m.vehicles.find((c) => c.kind === 'sports')!;
      for (const c of m.characters) if (c.role === 'gang') sim.removeCharacter(c);
      const l = sim.roads.nearestLane(nightjar.pos.x, nightjar.pos.z).lane;
      nightjar.pos.x = laneX(l, l.length / 2);
      nightjar.pos.z = laneZ(l, l.length / 2);
      nightjar.heading = laneHeading(l, l.length / 2);
      clearRoad(sim, nightjar, 10);
      boardCar(sim, nightjar);
      const on = new Listener(sim);
      driveTo(sim, nightjar, spots.louBay, 22, on);
      console.log(`[drives] repo ${seed} back: longest ${on.longest.toFixed(0)} s, ${on.where}\n  ${on.lines.join('\n  ')}`);
      expect(on.longest, on.where).toBeLessThan(LONGEST);
    }
    expect(there).toBeGreaterThanOrEqual(5);
    expect(met).toBeGreaterThanOrEqual(3);
  }, 240_000);
});

describe('calls on the way', () => {
  it('give way to the police and say each thing once', () => {
    const sim = gameSim('wheels', 9);
    const lines: string[] = [];
    sim.events.on('subtitle', (e) => e.text && lines.push(e.text));
    sim.missions.start('wheels');
    idle(sim, () => sim.missions.active!.objectiveText === 'Steal a car', 30);
    car(sim, sim.player.pos.x, sim.player.pos.z);
    sim.wanted.setLevel(1);
    sim.wanted.floor = 1;
    for (let t = 0; t < 60; t += DT) {
      sim.update(DT, input({ handbrake: true }));
      // (He stands there for a minute: whoever comes for him would have him in the station by then.)
      for (const v of [...sim.vehicles]) if (v.spec.police && sim.distToPlayer(v.pos.x, v.pos.z) < 60) sim.removeVehicle(v);
      for (const c of [...sim.characters]) if (c.role === 'cop' && sim.distToPlayer(c.pos.x, c.pos.z) < 60) sim.removeCharacter(c);
    }
    expect(sim.missions.active?.def.id).toBe('wheels');
    const calls = lines.slice(2);
    expect(calls.filter((l) => l.startsWith('Sirens?')).length).toBe(1);
    expect(new Set(calls).size).toBe(calls.length);
    // No small talk with the police after him.
    expect(calls.length).toBeLessThanOrEqual(3);
  });
});
