// How the police drive a chase (sim/tactics.ts): where cars join, who does what, how it wears off, and what it costs him.

import { describe, expect, it } from 'vitest';
import { makeBrain } from '../../src/sim/brains';
import type { Vehicle } from '../../src/sim/entities';
import { Manoeuvre } from '../../src/sim/panicDriving';
import type { Sim } from '../../src/sim/sim';
import { Chase } from '../../src/sim/tactics';
import { LOW_STARS_FORCE, SEARCH_SIGHT } from '../../src/sim/wanted';
import { input, makeSim, placeInCar, step } from './helpers';
import { fleeBot, liveUnits, startLane } from './r2_police_helpers';

function chase(seed: number, level: number, over: { ambient?: boolean } = {}): { sim: Sim; car: Vehicle; drive: (each?: (t: number) => void, seconds?: number) => void } {
  const sim = makeSim({ ambient: over.ambient ?? true, police: true, seed, streetCrime: true });
  sim.cheats.godMode = true;
  sim.missions.noBust = true;
  const lane = startLane(sim, seed);
  const car = sim.spawnVehicle('sports', lane.sx + lane.dx * 10, lane.sz + lane.dz * 10, lane.heading);
  placeInCar(sim, car);
  sim.populate();
  car.vel.x = lane.dx * 14;
  car.vel.z = lane.dz * 14;
  const bot = fleeBot(sim, car, 60 / 3.6);
  sim.wanted.setLevel(level);
  return {
    sim,
    car,
    drive: (each, seconds = 45) => {
      for (let i = 0; i < seconds * 60; i++) {
        sim.update(1 / 60, bot(1 / 60));
        each?.(i / 60);
      }
    },
  };
}

describe('patrols and coordinated response', () => {
  it('one solo patrol suffices, and it counts towards a minor incident', () => {
    const sim = makeSim({ ambient: true, streetCrime: true });
    step(sim, 14);
    const patrol = liveUnits(sim);
    expect(patrol).toHaveLength(1);
    expect(patrol[0]!.occupants()).toHaveLength(1);
    sim.wanted.setLevel(1);
    expect(sim.police.hasRoom(0)).toBe(false);
    step(sim, 3);
    expect(liveUnits(sim).map((v) => v.id)).toEqual([patrol[0]!.id]);
    expect(patrol[0]!.ai?.policy).toBe('chase');
  });

  it('sends one crew per star at low heat, then the full three-star response', () => {
    const sim = makeSim({ ambient: true, streetCrime: true });
    sim.cheats.godMode = true;
    sim.missions.noBust = true;
    for (const [level, count] of [[1, 1], [2, 2], [3, 4]] as const) {
      sim.wanted.setLevel(level);
      expect(sim.police.hasRoom(0)).toBe(true);
      step(sim, 6);
      expect(liveUnits(sim)).toHaveLength(count);
      expect(sim.characters.filter((c) => c.isLaw && c.alive && !c.removed)).toHaveLength(2 * count);
      expect(sim.police.hasRoom(0)).toBe(false);
    }
  });

  it('after stand-down retains the local patrol and thins the surplus only when distant and unseen', () => {
    const sim = makeSim({ ambient: true, streetCrime: true });
    sim.wanted.setLevel(1);
    // Scripted units can still be present above the dispatch limit.
    const lane = startLane(sim, 1);
    const local = sim.police.patrol(lane, 10);
    const extra = sim.police.patrol(lane, 30);
    expect(liveUnits(sim)).toHaveLength(2);
    const p = sim.player.pos;
    Object.assign(local.pos, p, { z: p.z + 75 });
    Object.assign(extra.pos, p, { z: p.z - 140 });
    sim.police.update(1 / 60);
    expect(extra.ai?.policy).toBe('chase');
    sim.wanted.clear();
    // Keep the units and camera still as the cleanup timer ticks.
    sim.police.update(23);
    expect(extra.ai?.policy).toBe('traffic');
    expect(liveUnits(sim)).toHaveLength(2);
    Object.assign(sim.cam, extra.pos);
    sim.police.update(5);
    expect(liveUnits(sim)).toHaveLength(2);
    Object.assign(sim.cam, p);
    Object.assign(sim.camDir, { x: 1, y: 0, z: 0 });
    sim.police.update(4);
    expect(liveUnits(sim).map((v) => v.id)).toEqual([local.id]);
    local.pos.z = p.z + 140;
    sim.police.update(9);
    expect(liveUnits(sim).map((v) => v.id)).toEqual([local.id]);
  });
});

describe('police tactics', () => {
  it('cars after him are in his picture a good part of a three-star chase, and take different parts in it', () => {
    let seen = 0;
    let n = 0;
    const roles = new Set<string>();
    for (const seed of [1, 2, 3, 4]) {
      const { sim, drive } = chase(seed, 3);
      drive((t) => {
        if (sim.frame % 15) return;
        n++;
        const c = sim.cam;
        const l = sim.camDir;
        const inView = liveUnits(sim).some((v) => {
          const r = sim.police.tactics.roleOf(v);
          if (r) roles.add(r);
          const dx = v.pos.x - c.x;
          const dz = v.pos.z - c.z;
          const d = Math.hypot(dx, dz);
          return d < 90 && (dx * l.x + dz * l.z) / (d * Math.hypot(l.x, l.z)) > 0.82 && sim.world.lineOfSight(c.x, c.y, c.z, v.pos.x, v.pos.y + 1, v.pos.z);
        });
        if (inView) seen++;
        void t;
      });
    }
    expect(seen / n).toBeGreaterThan(0.3);
    for (const r of ['flank', 'lead', 'tail', 'oncoming']) expect(roles).toContain(r);
  });

  it('a car sent to join starts out of his sight', () => {
    let joined = 0;
    for (const seed of [1, 2, 3]) {
      const { sim, drive } = chase(seed, 3);
      const tac = sim.police.tactics;
      const joinAt = tac.joinAt.bind(tac);
      tac.joinAt = (...a) => {
        const s = joinAt(...a);
        if (s) {
          joined++;
          expect(sim.isVisible(s.lane.sx + s.lane.dx * s.s, 1, s.lane.sz + s.lane.dz * s.s)).toBe(false);
        }
        return s;
      };
      drive();
    }
    expect(joined).toBeGreaterThan(6);
  });

  it('shaking cars off puts the next one off below four stars, not at four', () => {
    const sim = makeSim({ ambient: false, police: false, streetCrime: true });
    step(sim, 1);
    for (const level of [2, 3, 4]) {
      const wants = (shaken: number, since: number) => {
        const c = new Chase();
        c.level = level;
        c.since = sim.time - 120;
        c.shaken = shaken;
        c.withAt = sim.time;
        c.joinedAt = sim.time - since;
        return sim.police.tactics.wantsJoin(c, 0, level);
      };
      expect(wants(0, 6)).toBe(true);
      expect(wants(4, 6)).toBe(level === 4);
      expect(wants(4, 40)).toBe(true);
    }
  });

  it('swings a car round on the handbrake to face the other way', () => {
    const sim = makeSim({ ambient: false, police: false });
    const lane = sim.roads.gridLanes.find((l) => l.line.avenue && l.length > 70)!;
    const v = sim.spawnVehicle('police', lane.sx + lane.dx * 30, lane.sz + lane.dz * 30, lane.heading);
    sim.addDriver(v, 'cop', 'chase');
    v.vel.x = lane.dx * 13;
    v.vel.z = lane.dz * 13;
    const m = new Manoeuvre(sim, v, 'spin', true);
    v.ai!.manoeuvre = m;
    for (let i = 0; i < 240 && m.result === 'running'; i++) {
      step(sim, 1 / 60);
      expect(sim.world.isFree(v.pos.x, v.pos.z, 0.5)).toBe(true);
    }
    expect(m.result).toBe('done');
    expect(Math.sin(v.heading) * lane.dx + Math.cos(v.heading) * lane.dz).toBeLessThan(-0.6);
  });

  it('police rams and shots do a car a third of the damage at three stars, a little less below, all of it from four', () => {
    const sim = makeSim({ ambient: false, police: true, streetCrime: true });
    const car = sim.spawnVehicle('sedan', 0, 0, 0);
    placeInCar(sim, car);
    for (const [level, share] of [[0, 1], [1, 0.33 * LOW_STARS_FORCE], [2, 0.33 * LOW_STARS_FORCE], [3, 0.33], [4, 1], [5, 1]] as const) {
      sim.wanted.setLevel(level);
      expect(sim.police.carDamage(car)).toBe(share);
    }
    // Somebody else's car takes all of it.
    sim.wanted.setLevel(2);
    expect(sim.police.carDamage(sim.spawnVehicle('sedan', 20, 0, 0))).toBe(1);
  });

  it.each([2, 3, 5])('at %d stars two officers take a driver who has stopped, one at each door, and the rest stand off', (level) => {
    const sim = makeSim({ ambient: false, police: true, seed: 3, streetCrime: true });
    const lane = sim.roads.gridLanes.find((l) => l.line.avenue && l.length > 80)!;
    const at = (s: number) => [lane.sx + lane.dx * s, lane.sz + lane.dz * s] as const;
    const car = sim.spawnVehicle('sedan', ...at(45), lane.heading);
    placeInCar(sim, car);
    sim.wanted.setLevel(level);
    for (const s of [28, 18, 62]) {
      const v = sim.spawnVehicle('police', ...at(s), lane.heading);
      sim.addDriver(v, 'cop', 'chase');
      const mate = sim.spawnCharacter('cop', v.pos.x, v.pos.z);
      mate.brain = makeBrain('chase');
      sim.seat(mate, v, 1);
      for (const c of v.occupants()) sim.police.equipOfficer(c, v);
      v.owner = 'police';
    }
    const health = car.health;
    let most = 0;
    let t = 0;
    for (; t < 20 && !sim.deathKind; t += 1 / 60) {
      sim.update(1 / 60, input({ handbrake: true }));
      most = Math.max(most, sim.characters.filter((c) => c.isLaw && c.state === 'normal' && Math.hypot(c.pos.x - car.pos.x, c.pos.z - car.pos.z) < 3.2).length);
    }
    expect(sim.deathKind).toBe('busted');
    expect(t).toBeLessThan(15);
    // He did not fight: nobody shot at him.
    expect(car.health).toBe(health);
    expect(most).toBeLessThanOrEqual(3);
    const rest = sim.characters.filter((c) => c.isLaw && c.state === 'normal' && Math.hypot(c.pos.x - car.pos.x, c.pos.z - car.pos.z) >= 3.2);
    for (const a of rest) for (const b of rest) if (a !== b) expect(Math.hypot(a.pos.x - b.pos.x, a.pos.z - b.pos.z)).toBeGreaterThan(0.9);
  });

  it('once they have lost him, police make him out only from near', () => {
    const sim = makeSim({ ambient: false, police: true, streetCrime: true });
    const lane = sim.roads.gridLanes.find((l) => l.line.avenue && l.length > 80)!;
    const car = sim.spawnVehicle('sedan', lane.sx + 5 * lane.dx, lane.sz + 5 * lane.dz, lane.heading);
    placeInCar(sim, car);
    const officer = sim.spawnCharacter('cop', car.pos.x + lane.dx * (SEARCH_SIGHT + 12), car.pos.z + lane.dz * (SEARCH_SIGHT + 12));
    officer.brain = makeBrain('stand');
    sim.wanted.setLevel(2);
    sim.wanted.responseUntil = 0;
    sim.wanted.update(1);
    expect(sim.wanted.searching).toBe(false);
    sim.wanted.lastSeen = sim.time - 5;
    sim.wanted.searching = true;
    sim.wanted.update(1);
    expect(sim.wanted.searching).toBe(true);
    officer.pos.x = car.pos.x + lane.dx * (SEARCH_SIGHT - 15);
    officer.pos.z = car.pos.z + lane.dz * (SEARCH_SIGHT - 15);
    sim.wanted.update(1);
    expect(sim.wanted.searching).toBe(false);
  });

  it('runs the same twice', () => {
    const run = () => {
      const { sim, car, drive } = chase(5, 3);
      drive(undefined, 25);
      return [car.pos.x, car.pos.z, ...liveUnits(sim).flatMap((v) => [v.pos.x, v.pos.z])];
    };
    expect(run()).toEqual(run());
  });
});
