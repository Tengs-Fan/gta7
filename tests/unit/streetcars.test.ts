// The Lakefront's streetcars (sim/streetcars.ts): three sections on the rails, their stops, what stands in their way, riding
// in one, taking one, and what happens to one that burns.

import { describe, expect, it } from 'vitest';
import type { Vehicle } from '../../src/sim/entities';
import type { Sim, SimOptions } from '../../src/sim/sim';
import { STREETCAR_DOORS } from '../../src/sim/specs';
import { MIDDLE, noseAt, STREETCAR_L, TO_JOINT, type Train } from '../../src/sim/streetcars';
import { laneAlong } from '../../src/world/roads';
import { trackAt } from '../../src/world/streetcar';
import { input, makeSim, step } from './helpers';
import '../support/lakeCity';

const DT = 1 / 30;

/** One streetcar on the empty city's outer track, `before` m short of its stop `k`, and the player on the pavement there (`far` m back along the track). */
function city(k = 1, before = 60, far = 0, opts: SimOptions = {}): { sim: Sim; t: Train; s: number } {
  const sim = makeSim({ ambient: false, police: false, seed: 5, streetCrime: true, ...opts });
  sim.traffic.density = 0;
  const { line, stops } = sim.streetcars;
  const s = noseAt(stops![0][k]!);
  beside(sim, s - 2 - far, 8);
  const t = sim.streetcars.put(0, (s - before + line![0].length) % line![0].length);
  return { sim, t, s };
}

/** Stands the player `right` m to the right of the outer track at `s`. */
function beside(sim: Sim, s: number, right: number): void {
  const p = trackAt(sim.streetcars.line![0], s);
  const me = sim.player;
  me.pos.x = p.x - p.dz * right;
  me.pos.z = p.z + p.dx * right;
  me.pos.y = sim.world.groundHeight(me.pos.x, me.pos.z);
}

/** Steps until `done`; the time it took, or -1. */
function until(sim: Sim, done: () => boolean, secs = 40, each: () => void = () => {}): number {
  for (let t = 0; t < secs; t += DT) {
    if (done()) return t;
    each();
    sim.update(DT, input());
  }
  return -1;
}

const gap = (t: Train): number => {
  const [a, b, c] = t.cars;
  const at = (v: Vehicle, z: number) => [v.pos.x + Math.sin(v.heading) * z, v.pos.z + Math.cos(v.heading) * z] as const;
  const d = (p: readonly [number, number], q: readonly [number, number]) => Math.hypot(p[0] - q[0], p[1] - q[1]);
  return Math.max(d(at(a, -TO_JOINT), at(b, MIDDLE / 2)), d(at(b, -MIDDLE / 2), at(c, TO_JOINT)));
};

/** Puts a car across the outer track at `s`. */
function onTheRails(sim: Sim, s: number): Vehicle {
  const p = trackAt(sim.streetcars.line![0], s);
  return sim.spawnVehicle('sedan', p.x, p.z, Math.atan2(p.dx, p.dz) + 0.6);
}

describe('on its round', () => {
  it('keeps its three sections joined in every bend, on the road, and calls at every stop of its track', () => {
    const { sim, t } = city(1, 60, 0);
    const { line, stops } = sim.streetcars;
    // (Nobody waits at a stop: for him it would be sent back.)
    beside(sim, t.rails!.s, 60);
    const called = new Set<number>();
    let [far, bend] = [0, 0];
    const start = t.rails!.s;
    let gone = 0;
    until(sim, () => gone > line![0].length, 900, () => {
      gone += t.rails!.speed * DT;
      far = Math.max(far, gap(t));
      bend = Math.max(bend, Math.abs(Math.atan2(Math.sin(t.cars[0].heading - t.cars[1].heading), Math.cos(t.cars[0].heading - t.cars[1].heading))));
      if (t.cars[0].atStop >= 0) called.add(t.cars[0].atStop);
    });
    expect(gone, `from ${start}`).toBeGreaterThan(line![0].length);
    expect(far).toBeLessThan(0.02);
    expect(bend).toBeLessThan(0.75);
    expect(called.size).toBe(stops![0].length);
  }, 120_000);

  it('stands with its front door just short of the sign, all its doors open, and those who wait there get on', () => {
    const { sim, t, s } = city();
    for (let i = 0; i < 6; i++) sim.peds.life.spawnPosted(0, true, 'bus');
    expect(until(sim, () => t.cars[0].atStop >= 0)).toBeGreaterThan(0);
    expect(Math.abs(t.rails!.s - s)).toBeLessThan(0.8);
    expect(t.cars.every((v) => v.atStop === sim.streetcars.stops![0][1]!.stop)).toBe(true);
    const stood = until(sim, () => t.cars[0].atStop < 0);
    expect(stood).toBeGreaterThan(7);
    expect(stood).toBeLessThan(32);
    expect(until(sim, () => t.rails!.speed > 5)).toBeGreaterThan(0);
  });
});

describe('at a stop it shares with the buses', () => {
  /** A stop with room on its own street for a bus to come up behind a standing streetcar: not right behind a junction. */
  const roomy = (sim: Sim): number => {
    const k = sim.streetcars.stops![0].findIndex((p) => sim.buses.stops[p.stop]!.s > 52);
    expect(k).toBeGreaterThanOrEqual(0);
    return k;
  };
  const bus = (sim: Sim, t: Train, k: number, back: number): Vehicle => {
    const r = t.rails!;
    const at = sim.streetcars.stops![0][k]!.s;
    const p = trackAt(r.track, at - back);
    const lane = r.track.pieces.find((q) => q.from <= at && q.to > at)!.lane!;
    const outer = sim.roads.lanesBetween(lane.from, lane.to).find((l) => l.index === lane.index + 1)!;
    const v = sim.spawnVehicle('bus', p.x - p.dz * 3.6, p.z + p.dx * 3.6, Math.atan2(p.dx, p.dz));
    v.owner = 'traffic';
    sim.addDriver(v, 'civilian', 'traffic').owner = 'traffic';
    v.ai!.setLane(outer, laneAlong(outer, v.pos.x, v.pos.z));
    return v;
  };

  it('it keeps its doors shut while one stands between it and the kerb, but no longer than ten seconds', () => {
    const k = roomy(makeSim({ ambient: false, police: false, seed: 5 }));
    const { sim, t, s } = city(k, 40, 0);
    const v = bus(sim, t, k, 6);
    const stands = () => {
      v.ai!.hold = true;
    };
    expect(until(sim, () => Math.abs(t.rails!.s - s) < 0.7 && t.rails!.speed < 0.12, 40, stands)).toBeGreaterThan(0);
    const shut = until(sim, () => t.cars[0].atStop >= 0, 40, stands);
    expect(shut).toBeGreaterThan(8);
    expect(shut).toBeLessThan(12);
  });

  it('one that comes while its doors stand open waits behind them, and calls after it', () => {
    const k = roomy(makeSim({ ambient: false, police: false, seed: 5 }));
    const { sim, t } = city(k, 20, 0);
    const stop = sim.streetcars.stops![0][k]!.stop;
    expect(until(sim, () => t.cars[0].atStop === stop)).toBeGreaterThan(0);
    const v = bus(sim, t, k, 48);
    const tail = trackAt(t.rails!.track, t.rails!.s - STREETCAR_L);
    let most = -Infinity;
    until(sim, () => t.cars[0].atStop < 0, 40, () => {
      most = Math.max(most, (v.pos.x - tail.x) * tail.dx + (v.pos.z - tail.z) * tail.dz + v.halfL);
    });
    expect(most).toBeGreaterThan(-20);
    expect(most).toBeLessThan(0.5);
    expect(until(sim, () => v.atStop === stop, 30)).toBeGreaterThan(0);
  });
});

describe('what stands in its way', () => {
  it('brakes for somebody on the rails, rings at him and does not touch him', () => {
    const { sim, t, s } = city(1, 90, 0);
    const me = sim.player;
    let bells = 0;
    sim.events.on('horn', (e) => {
      if (e.vehicle === t.cars[0]) bells++;
    });
    beside(sim, s - 45, 0);
    step(sim, 25, input(), DT);
    expect(me.health).toBe(100);
    expect(t.rails!.speed).toBeLessThan(0.1);
    expect(bells).toBeGreaterThan(1);
    beside(sim, s - 45, 8);
    expect(until(sim, () => t.rails!.speed > 4, 15)).toBeGreaterThan(0);
  });

  it("waits behind the player's parked car, which stays while he is by it and is towed once he has gone", () => {
    const { sim, t, s } = city(1, 90, 0);
    const v = onTheRails(sim, s - 40);
    v.usedByPlayer = true;
    beside(sim, s - 45, 8);
    step(sim, 70, input(), DT);
    expect(v.removed).toBe(false);
    expect(t.rails!.speed).toBeLessThan(0.1);
    beside(sim, s + 260, 8);
    expect(until(sim, () => v.removed, 60)).toBeGreaterThanOrEqual(0);
    expect(until(sim, () => t.rails!.speed > 4, 15)).toBeGreaterThan(0);
  });

  it('waits behind a wreck until that is cleared away', () => {
    const { sim, t, s } = city(1, 90, 0);
    const v = onTheRails(sim, s - 40);
    v.health = 0;
    v.destroyed = true;
    beside(sim, s + 260, 8);
    expect(until(sim, () => v.removed, 90)).toBeGreaterThan(20);
    expect(until(sim, () => t.rails!.speed > 4, 15)).toBeGreaterThan(0);
  });

  it('a car that drives into its rear section stops there, and it goes on along the rails', () => {
    const { sim, t } = city(1, 90, 0);
    until(sim, () => t.rails!.speed > 6);
    const rear = t.cars[2];
    const side = { x: -Math.cos(rear.heading), z: Math.sin(rear.heading) };
    const v = sim.spawnVehicle('sedan', rear.pos.x + side.x * 9 + rear.vel.x * 0.5, rear.pos.z + side.z * 9 + rear.vel.z * 0.5, Math.atan2(-side.x, -side.z));
    v.vel.x = -side.x * 14;
    v.vel.z = -side.z * 14;
    let least = Infinity;
    for (let i = 0; i < 45; i++) {
      sim.update(DT, input());
      const [dx, dz] = [v.pos.x - rear.pos.x, v.pos.z - rear.pos.z];
      least = Math.min(least, -(dx * Math.cos(rear.heading) - dz * Math.sin(rear.heading)));
    }
    expect(v.health).toBeLessThan(v.spec.health);
    // (Its middle never comes past the section's side.)
    expect(least).toBeGreaterThan(rear.halfW);
    expect(gap(t)).toBeLessThan(0.02);
    expect(t.rails).not.toBeNull();
  });
});

describe('the player and it', () => {
  it('rides in a rear section, and gets off by its door where it next stands', () => {
    const { sim, t } = city();
    const me = sim.player;
    until(sim, () => t.cars[0].atStop >= 0);
    const v = t.cars[2];
    const door = STREETCAR_DOORS[v.kind]!;
    me.pos.x = v.pos.x - Math.cos(v.heading) * 2.6 + Math.sin(v.heading) * door;
    me.pos.z = v.pos.z + Math.sin(v.heading) * 2.6 + Math.cos(v.heading) * door;
    sim.update(DT, input({ enterExit: true }));
    expect(until(sim, () => me.vehicle === v, 6)).toBeGreaterThanOrEqual(0);
    expect(t.cars[0].driver?.isPlayer).toBe(false);
    expect(until(sim, () => t.rails!.speed > 5, 40)).toBeGreaterThan(0);
    const from = { x: me.pos.x, z: me.pos.z };
    sim.update(DT, input({ enterExit: true }));
    step(sim, 1, input(), DT);
    expect(me.vehicle).toBe(v);
    expect(until(sim, () => me.vehicle === null, 90)).toBeGreaterThan(0);
    expect(Math.hypot(me.pos.x - from.x, me.pos.z - from.z)).toBeGreaterThan(12);
    expect(me.health).toBe(100);
  });

  it('takes it off the rails: the rear sections follow, and once left it goes and another comes', () => {
    const { sim, t } = city();
    const me = sim.player;
    until(sim, () => t.cars[0].atStop >= 0);
    const v = t.cars[0];
    const door = STREETCAR_DOORS[v.kind]!;
    me.pos.x = v.pos.x - Math.cos(v.heading) * 2.6 + Math.sin(v.heading) * door;
    me.pos.z = v.pos.z + Math.sin(v.heading) * 2.6 + Math.cos(v.heading) * door;
    sim.update(DT, input({ enterExit: true }));
    expect(until(sim, () => me.vehicle === v, 6)).toBeGreaterThanOrEqual(0);
    let far = 0;
    let drove = 0;
    for (let i = 0; i < 240; i++) {
      sim.update(DT, input({ throttle: 1, steer: i > 90 && i < 160 ? 0.5 : 0 }));
      far = Math.max(far, gap(t));
      drove += v.speed * DT;
    }
    expect(t.rails).toBeNull();
    expect(drove).toBeGreaterThan(35);
    expect(far).toBeLessThan(0.5);
    sim.playerCtl.ejectPlayer(true);
    sim.player.pos.x += 400;
    until(sim, () => t.cars.every((c) => c.removed), 90, () => {
      me.health = 100;
    });
    expect(t.cars.every((c) => c.removed)).toBe(true);
    sim.update(DT, input());
    expect(sim.streetcars.trains).not.toContain(t);
  });

  it('one section burns: all of it stops, everybody gets out, and it is taken away', () => {
    const { sim, t } = city(1, 90, 0);
    until(sim, () => t.rails!.speed > 6);
    const driver = t.cars[0].driver!;
    sim.combat.damageVehicle(t.cars[1], t.cars[1].health * 0.99, null, 'bullet');
    t.cars[1].burning = true;
    expect(until(sim, () => driver.vehicle === null, 12)).toBeGreaterThanOrEqual(0);
    expect(t.cars[0].speed).toBeLessThan(0.5);
    expect(t.cars.every((v) => v.occupants().length === 0)).toBe(true);
    beside(sim, t.rails!.s + 300, 8);
    expect(until(sim, () => t.cars.every((v) => v.removed), 90, () => {
      sim.player.health = 100;
    })).toBeGreaterThan(0);
  });
});

describe('with the traffic', () => {
  it('two on each track, spread out, and no jam grows behind them in five minutes', () => {
    const sim = makeSim({ ambient: true, police: true, seed: 11, streetCrime: true });
    beside(sim, 300, 9);
    step(sim, 1, input(), DT);
    const { trains, line } = sim.streetcars;
    expect(trains.length).toBe(4);
    expect(new Set(trains.map((t) => t.cars[0].id)).size).toBe(4);
    for (const t of trains) expect(t.cars.map((v) => v.id)).toEqual([t.cars[0].id, t.cars[0].id + 1, t.cars[0].id + 2]);
    for (const way of [0, 1]) {
      const [a, b] = trains.filter((t) => t.rails!.way === way).map((t) => t.rails!.s);
      const d = Math.abs(a! - b!);
      expect(Math.min(d, line![way as 0 | 1].length - d)).toBeGreaterThan(line![way as 0 | 1].length / 5);
    }
    const still = new Map<Train, number>();
    let longest = 0;
    for (let i = 0; i < 300 / DT; i++) {
      sim.player.health = 100;
      sim.update(DT, input());
      for (const t of trains) {
        const s = t.rails && t.rails.speed < 0.1 && t.cars[0].atStop < 0 ? (still.get(t) ?? 0) + DT : 0;
        still.set(t, s);
        longest = Math.max(longest, s);
      }
    }
    expect(longest).toBeLessThan(75);
    expect(sim.streetcars.called).toBeGreaterThan(8);
  }, 120_000);

  it('those in the lane by the kerb wait behind its open doors, and a police car after the player goes round it', () => {
    const { sim, t } = city(0, 60, 0, { police: true });
    until(sim, () => t.cars[0].atStop >= 0);
    const r = t.rails!;
    const track = r.track;
    const lane = track.pieces.find((p) => p.from <= r.s && p.to > r.s)!.lane!;
    const tail = trackAt(track, r.s - STREETCAR_L - 30);
    const along = (v: { pos: { x: number; z: number } }) => {
      const p = trackAt(track, r.s - STREETCAR_L);
      return (v.pos.x - p.x) * p.dx + (v.pos.z - p.z) * p.dz;
    };
    const outer = sim.roads.lanesBetween(lane.from, lane.to).find((l) => l.index === lane.index + 1)!;
    const car = sim.spawnVehicle('sedan', tail.x - tail.dz * 3.6, tail.z + tail.dx * 3.6, Math.atan2(tail.dx, tail.dz));
    car.owner = 'traffic';
    sim.addDriver(car, 'civilian', 'traffic').owner = 'traffic';
    car.ai!.setLane(outer, laneAlong(outer, tail.x, tail.z));
    expect(outer.index).toBe(1);
    step(sim, 6, input(), DT);
    expect(t.cars[0].atStop).toBeGreaterThanOrEqual(0);
    expect(along(car)).toBeLessThan(0);
    // A chase: he stands well ahead, wanted.
    sim.player.pos.x = trackAt(track, r.s + 70).x;
    sim.player.pos.z = trackAt(track, r.s + 70).z;
    sim.wanted.setLevel(2);
    sim.removeVehicle(car);
    const back = trackAt(track, r.s - STREETCAR_L - 45);
    const cop = sim.spawnVehicle('police', back.x, back.z, Math.atan2(back.dx, back.dz));
    cop.owner = 'police';
    cop.siren = true;
    sim.addDriver(cop, 'cop', 'chase');
    const passed = until(sim, () => along(cop) > STREETCAR_L + 2, 14, () => {
      for (const v of t.cars) v.atStop = Math.max(v.atStop, 0);
      t.stood = 0;
      sim.player.health = 100;
    });
    expect(passed).toBeGreaterThan(0);
  });
});
