// People on foot round each other, round the player and round trouble (sim/crowd.ts), and a driver who is being pushed
// (sim/shoved.ts).

import { describe, expect, it } from 'vitest';
import { makeBrain } from '../../src/sim/brains';
import type { Character } from '../../src/sim/entities';
import type { Sim } from '../../src/sim/sim';
import { input, makeSim, placeInCar } from './helpers';

const DT = 1 / 60;
const gap = (a: Character, b: Character) => Math.hypot(a.pos.x - b.pos.x, a.pos.z - b.pos.z);

/** A quiet street, and a long stretch of its pavement from `a` to `b` (unit vector ux, uz). */
function street(seed = 1): { sim: Sim; a: number; b: number; at: (s: number, side?: number) => [number, number]; ux: number; uz: number; length: number } {
  const sim = makeSim({ ambient: false, police: false, seed, streetCrime: true });
  const w = sim.world.walk;
  for (const [a, b] of w.walkEdges) {
    const p = w.nodes[a]!;
    const q = w.nodes[b]!;
    const length = Math.hypot(q.x - p.x, q.z - p.z);
    if (length < 50 || length > 90) continue;
    const ux = (q.x - p.x) / length;
    const uz = (q.z - p.z) / length;
    let open = true;
    for (let s = 1; s < length - 1; s += 1) for (const side of [-1.3, 0, 1.3]) if (!sim.world.isFree(p.x + ux * s + uz * side, p.z + uz * s - ux * side, 0.4)) open = false;
    if (open) return { sim, a, b, ux, uz, length, at: (s, side = 0) => [p.x + ux * s + uz * side, p.z + uz * s - ux * side] };
  }
  throw new Error('no open pavement');
}

function walker(sim: Sim, x: number, z: number, from: number, to: number): Character {
  const c = sim.spawnCharacter('civilian', x, z);
  c.owner = 'ped';
  c.brain = makeBrain('wander');
  c.brain.fromNode = from;
  c.brain.toNode = to;
  c.brain.lateral = 0;
  return c;
}

function put(sim: Sim, [x, z]: [number, number]): void {
  const p = sim.player;
  p.pos.x = x;
  p.pos.z = z;
  p.pos.y = sim.world.groundHeight(x, z);
}

describe('people on the pavement', () => {
  it('goes round a player standing in his way, with room to spare, and looks at him', () => {
    const { sim, a, b, at } = street();
    put(sim, at(22));
    const c = walker(sim, ...at(8), a, b);
    let near = Infinity;
    let looked = false;
    for (let t = 0; t < 14; t += DT) {
      sim.update(DT, input());
      near = Math.min(near, gap(c, sim.player));
      if (c.regard === sim.player) looked = true;
    }
    const s = street().at(22);
    // Past him, not turned back.
    expect(Math.hypot(c.pos.x - s[0], c.pos.z - s[1])).toBeGreaterThan(3);
    expect((c.pos.x - s[0]) * (at(23)[0] - s[0]) + (c.pos.z - s[1]) * (at(23)[1] - s[1])).toBeGreaterThan(0);
    expect(near).toBeGreaterThan(0.95);
    expect(looked).toBe(true);
  });

  it('two people walking at each other pass without touching', () => {
    const { sim, a, b, at } = street();
    put(sim, at(0, 1.2));
    const c = walker(sim, ...at(12), a, b);
    const d = walker(sim, ...at(34), b, a);
    let near = Infinity;
    for (let t = 0; t < 12; t += DT) {
      sim.update(DT, input());
      near = Math.min(near, gap(c, d));
    }
    expect(near).toBeGreaterThan(0.75);
    expect(near).toBeLessThan(3);
  });

  it('steps out of the way of a player running at him; one he does run into says so, once', () => {
    const { sim, at, ux, uz } = street();
    put(sim, at(6));
    const c = walker(sim, ...at(22), -1, -1);
    c.brain!.mode = 'idle';
    c.brain!.modeTimer = 60;
    let near = Infinity;
    const run = input({ moveZ: 1, sprint: true, cameraYaw: Math.atan2(ux, uz) });
    for (let t = 0; t < 3; t += DT) {
      sim.update(DT, run);
      near = Math.min(near, gap(c, sim.player));
    }
    expect(near).toBeGreaterThan(0.72);

    // With nowhere to go he is run into.
    const s = street(2);
    put(s.sim, s.at(6));
    const e = walker(s.sim, ...s.at(10), -1, -1);
    e.brain!.mode = 'idle';
    e.brain!.modeTimer = 60;
    s.sim.crowd.giveWay = () => false;
    const said: number[] = [];
    s.sim.events.on('pedBumped', (ev) => said.push(ev.who));
    for (let t = 0; t < 1.5; t += DT) s.sim.update(DT, input({ moveZ: 1, sprint: true, cameraYaw: Math.atan2(s.ux, s.uz) }));
    expect(said).toEqual([e.id]);
  });
});

/** `n` people along the pavement round its middle, the player at its end. */
function crowd(n: number, seed = 1): ReturnType<typeof street> & { people: Character[] } {
  const s = street(seed);
  put(s.sim, s.at(1));
  const people: Character[] = [];
  for (let i = 0; i < n; i++) people.push(walker(s.sim, ...s.at(8 + (i * 32) / n, (i % 3) - 1), i % 2 ? s.a : s.b, i % 2 ? s.b : s.a));
  return { ...s, people };
}

describe('people near trouble', () => {
  it('shots: not all alike, nor all at once, nor all the same way', () => {
    const { sim, people, at } = crowd(24);
    const [x, z] = at(4);
    const began = new Map<Character, number>();
    const did = new Map<Character, string>();
    for (let t = 0; t < 5; t += DT) {
      if (Math.floor(t * 2) !== Math.floor((t - DT) * 2) && t < 2) sim.events.emit('weaponFired', { shooter: sim.player, weapon: 'pistol', x, y: 1.4, z, dx: 0, dy: 0, dz: 1, pellets: 1 });
      sim.update(DT, input());
      for (const c of people) {
        const m = c.brain!.mode;
        if (began.has(c) || (m !== 'flee' && m !== 'cower' && m !== 'watch')) continue;
        began.set(c, t);
        did.set(c, m);
      }
    }
    expect(began.size).toBeGreaterThan(16);
    expect(new Set(did.values()).size).toBeGreaterThanOrEqual(3);
    const times = [...began.values()];
    expect(Math.max(...times) - Math.min(...times)).toBeGreaterThan(0.4);
    // Each his own way: the angles they are told to bend off by differ.
    const bends = people.filter((c) => c.brain!.mode === 'flee').map((c) => c.brain!.lateral);
    expect(Math.max(...bends) - Math.min(...bends)).toBeGreaterThan(1);
  });

  it('somebody lying there: people stop, one kneels by him, one rings; but nobody while there is shooting', () => {
    const { sim, people, at } = crowd(16);
    const [x, z] = at(22);
    const victim = sim.spawnCharacter('civilian', x, z);
    sim.combat.damageCharacter(victim, 999, null, 'fall', 0, 0, 1);
    const acts = new Set<string>();
    for (let t = 0; t < 30; t += DT) {
      sim.update(DT, input());
      for (const c of people) {
        acts.add(c.act);
        if (c.act === 'help') expect(gap(c, victim)).toBeLessThan(1.3);
      }
    }
    expect(acts).toContain('help');
    expect(acts).toContain('call');

    const s = crowd(16);
    const [sx, sz] = s.at(22);
    const v = s.sim.spawnCharacter('civilian', sx, sz);
    s.sim.combat.damageCharacter(v, 999, null, 'fall', 0, 0, 1);
    for (let t = 0; t < 10; t += DT) {
      if (Math.floor(t) !== Math.floor(t - DT)) s.sim.events.emit('weaponFired', { shooter: s.sim.player, weapon: 'pistol', x: sx, y: 1.4, z: sz, dx: 0, dy: 0, dz: 1, pellets: 1 });
      s.sim.update(DT, input());
      expect(s.people.every((c) => c.act !== 'help')).toBe(true);
    }
  });

  it('a burning car: people stop and look or film from a distance, and nobody walks up to it', () => {
    const { sim, people, at } = crowd(16);
    const [x, z] = at(24, 9);
    const lane = sim.roads.nearestLane(x, z).lane;
    const car = sim.spawnVehicle('sedan', x, z, lane.heading);
    car.health = 0;
    car.destroyed = true;
    const acts = new Map<string, number>();
    for (let t = 0; t < 24; t += DT) {
      sim.update(DT, input());
      if (t < 6) continue;
      for (const c of people) {
        if (c.act === 'none') continue;
        acts.set(c.act, (acts.get(c.act) ?? 0) + 1);
        expect(Math.hypot(c.pos.x - car.pos.x, c.pos.z - car.pos.z)).toBeGreaterThan(6);
      }
    }
    expect([...acts.keys()].some((k) => k === 'gawk' || k === 'film')).toBe(true);
    // He is let go again: nobody films an empty street.
    sim.removeVehicle(car);
    for (let t = 0; t < 1; t += DT) sim.update(DT, input());
    expect(people.every((c) => c.act === 'none')).toBe(true);
  });

  it('between two burning cars he stands, and does not change his mind sixty times a second nor walk into one', () => {
    const { sim, a, b, at } = street();
    put(sim, at(2));
    for (const s of [13, 37]) {
      const [x, z] = at(s);
      const car = sim.spawnVehicle('sedan', x, z, 0);
      car.health = 0;
      car.destroyed = true;
    }
    const c = walker(sim, ...at(25), a, b);
    let turns = 0;
    let near = Infinity;
    let to = b;
    for (let t = 0; t < 12; t += DT) {
      sim.update(DT, input());
      if (c.brain!.toNode !== to) turns++;
      to = c.brain!.toNode;
      for (const v of sim.vehicles) near = Math.min(near, Math.hypot(c.pos.x - v.pos.x, c.pos.z - v.pos.z));
    }
    expect(turns).toBeLessThan(8);
    expect(near).toBeGreaterThan(8);
  });

  it('off with its switch: they run at once, all of them, as before', () => {
    const { sim, people, at } = crowd(10);
    sim.streetCrime.crowd = false;
    const [x, z] = at(20);
    sim.events.emit('weaponFired', { shooter: sim.player, weapon: 'pistol', x, y: 1.4, z, dx: 0, dy: 0, dz: 1, pellets: 1 });
    sim.update(DT, input());
    expect(people.every((c) => c.brain!.mode === 'flee')).toBe(true);
  });

  it('runs the same twice', () => {
    const run = () => {
      const { sim, people, at } = crowd(12, 3);
      const [x, z] = at(15);
      sim.events.emit('weaponFired', { shooter: sim.player, weapon: 'pistol', x, y: 1.4, z, dx: 0, dy: 0, dz: 1, pellets: 1 });
      for (let t = 0; t < 8; t += DT) sim.update(DT, input());
      return people.map((c) => [c.pos.x, c.pos.z, c.act, c.brain!.mode]);
    };
    expect(run()).toEqual(run());
  });
});

describe('a driver who is pushed along', () => {
  it('honks within a second and does something about it soon after, and not every driver the same', () => {
    const did = new Set<string>();
    for (let k = 0; k < 14; k++) {
      const sim = makeSim({ ambient: false, police: false, seed: 1, streetCrime: true });
      const lane = sim.roads.gridLanes.find((l) => l.line.avenue && l.length > 80)!;
      const car = sim.spawnVehicle('muscle', lane.sx + lane.dx * 6, lane.sz + lane.dz * 6, lane.heading);
      placeInCar(sim, car);
      for (let i = 0; i < k; i++) sim.removeCharacter(sim.spawnCharacter('civilian', 0, 0));
      const v = sim.spawnVehicle('sedan', lane.sx + lane.dx * (6.8 + car.halfL * 2), lane.sz + lane.dz * (6.8 + car.halfL * 2), lane.heading);
      const d = sim.addDriver(v, 'civilian', 'traffic');
      v.owner = 'traffic';
      for (const o of [car, v]) {
        o.vel.x = lane.dx * 20;
        o.vel.z = lane.dz * 20;
      }
      let honked = -1;
      let acted = -1;
      sim.events.on('horn', (e) => {
        if (e.vehicle === v && honked < 0) honked = sim.time;
      });
      for (let t = 0; t < 3.5 && acted < 0; t += DT) {
        sim.update(DT, input({ throttle: 1 }));
        const kind = sim.panic.frightened(d) ? 'run' : v.ai?.manoeuvre?.kind;
        if (kind) {
          acted = t;
          did.add(kind);
        }
      }
      expect(honked, `driver ${k}`).toBeGreaterThanOrEqual(0);
      expect(honked, `driver ${k}`).toBeLessThan(1.6);
      expect(acted, `driver ${k}`).toBeGreaterThan(0.5);
    }
    expect(did.size).toBeGreaterThanOrEqual(3);
  });

  it('a nudge in a queue is no pushing', () => {
    const sim = makeSim({ ambient: false, police: false, seed: 1, streetCrime: true });
    const lane = sim.roads.gridLanes.find((l) => l.line.avenue && l.length > 80)!;
    const car = sim.spawnVehicle('sedan', lane.sx + lane.dx * 30, lane.sz + lane.dz * 30, lane.heading);
    placeInCar(sim, car);
    const v = sim.spawnVehicle('sedan', lane.sx + lane.dx * (30.3 + car.halfL * 2), lane.sz + lane.dz * (30.3 + car.halfL * 2), lane.heading);
    sim.addDriver(v, 'civilian', 'traffic');
    v.owner = 'traffic';
    let horns = 0;
    sim.events.on('horn', () => horns++);
    for (let t = 0; t < 2; t += DT) sim.update(DT, input({ throttle: t < 0.2 ? 0.4 : 0, brake: t < 0.2 ? 0 : 1 }));
    expect(horns).toBe(0);
  });
});
