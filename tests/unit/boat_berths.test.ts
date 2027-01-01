import { describe, expect, it } from 'vitest';
import { clamp, wrapAngle } from '../../src/core/math';
import { mooredBoats, moorings, type Mooring } from '../../src/sim/boats';
import { sailDrive } from '../../src/sim/boatPhysics';
import { driveEnergy, serviceStation } from '../../src/sim/energy';
import type { Vehicle } from '../../src/sim/entities';
import { boatLanding, enterPromptFor, findEnterable } from '../../src/sim/entry';
import { Sim } from '../../src/sim/sim';
import { VEHICLE_SPECS } from '../../src/sim/specs';
import { WATER_Y } from '../../src/world/constants';
import { MARINE_STATIONS } from '../../src/world/energy';
import type { StaticWorld } from '../../src/world/staticWorld';
import { input, placeInCar, step, teleport, world } from './helpers';

const DT = 1 / 30;
const CELL = 3;
const label = (m: Mooring) => `${VEHICLE_SPECS[m.kind].name} at ${m.place} (${m.x.toFixed(0)}, ${m.z.toFixed(0)})`;

const press = (sim: Sim) => {
  step(sim, DT, input({ enterExit: true }), DT);
  step(sim, 1.8, input(), DT);
};

/** Dry ground beside the boat of `m` from which F takes it; on the Isle of an anchorage there is none, and he swims there. */
function beside(sim: Sim, m: Mooring, boat: Vehicle): { x: number; z: number } | null {
  for (let out = 0.6; out <= 2.4; out += 0.3) {
    for (const side of [1, -1]) {
      for (const along of [0, -0.4, 0.4]) {
        const r = boat.halfW + out;
        const x = m.x + Math.cos(m.heading) * side * r + Math.sin(m.heading) * along * boat.halfL;
        const z = m.z - Math.sin(m.heading) * side * r + Math.cos(m.heading) * along * boat.halfL;
        const y = sim.world.freeGround(x, z, 0.38, false, false, 1);
        if (y !== null && y > WATER_Y) return { x, z };
      }
    }
  }
  return null;
}

/** The water a boat can take from (x, z) to somewhere `far` m off, clear of the land, the piers and the other boats, in steps of CELL. */
function wayOut(w: StaticWorld, boat: Vehicle, others: readonly Vehicle[], far: number): { x: number; z: number }[] {
  const { x, z } = boat.pos;
  const key = (i: number, j: number) => i * 1000 + j;
  const free = (i: number, j: number): boolean => {
    const [px, pz] = [x + i * CELL, z + j * CELL];
    const room = boat.halfW + (Math.hypot(i, j) * CELL < boat.halfL + 6 ? 0.35 : 1.6);
    for (let k = 0; k < 8; k++) {
      const a = (k * Math.PI) / 4;
      if (w.waterDepth(px + Math.sin(a) * room, pz + Math.cos(a) * room, WATER_Y) < boat.spec.boat!.draft + 0.15) return false;
    }
    const { mast } = boat.spec.boat!;
    if (mast && w.waterDepth(px, pz, WATER_Y + mast) < 0) return false;
    return !others.some((o) => o !== boat && !o.removed && o.spec.class === 'boat' && Math.abs(o.pos.x - px) < o.halfW + room && Math.abs(o.pos.z - pz) < o.halfL + room);
  };
  const from = new Map<number, number>([[key(0, 0), -1]]);
  const queue: [number, number][] = [[0, 0]];
  // (Straight ahead first, as he lies.)
  const ahead = Math.round(Math.cos(boat.heading)) || 1;
  for (let n = 0; n < queue.length; n++) {
    const [i, j] = queue[n]!;
    if (Math.hypot(i, j) * CELL >= far) {
      const path: { x: number; z: number }[] = [];
      for (let k = key(i, j); k !== -1; k = from.get(k)!) {
        const b = ((((k + 500) % 1000) + 1000) % 1000) - 500;
        path.push({ x: x + ((k - b) / 1000) * CELL, z: z + b * CELL });
      }
      return path.reverse();
    }
    for (const [di, dj] of [[0, ahead], [1, ahead], [-1, ahead], [1, 0], [-1, 0], [0, -ahead], [1, -ahead], [-1, -ahead]] as const) {
      const k = key(i + di, j + dj);
      if (from.has(k) || !free(i + di, j + dj)) continue;
      from.set(k, key(i, j));
      queue.push([i + di, j + dj]);
    }
  }
  return [];
}

/** Steers the player's boat along `path` and stops at its end; how near it came. */
function follow(sim: Sim, boat: Vehicle, path: readonly { x: number; z: number }[], pace: number, seconds: number, there = () => false): number {
  let at = 0;
  const end = path[path.length - 1]!;
  const gap = () => Math.hypot(end.x - boat.pos.x, end.z - boat.pos.z);
  let best = gap();
  let held = 0;
  for (let t = 0; t < seconds && !(gap() < 1.2) && !there(); t += DT) {
    // Against something: back off it a little, as anyone would.
    held = boat.speed < 0.4 ? held + DT : 0;
    if (held > 2) {
      step(sim, 2.5, input({ brake: 1 }), DT);
      held = 0;
    }
    // The point of the path a length and a half ahead of the one he is nearest to.
    for (let k = at; k < Math.min(path.length, at + 8); k++) if (Math.hypot(path[k]!.x - boat.pos.x, path[k]!.z - boat.pos.z) < Math.hypot(path[at]!.x - boat.pos.x, path[at]!.z - boat.pos.z)) at = k;
    const aim = path[Math.min(path.length - 1, at + Math.ceil((boat.halfL * 1.5) / CELL) + 1)]!;
    const turn = wrapAngle(Math.atan2(aim.x - boat.pos.x, aim.z - boat.pos.z) - boat.heading);
    const target = Math.min(pace, Math.abs(turn) > 0.5 ? 2 : pace, 0.8 + gap() * 0.35);
    step(sim, DT, input({ steer: clamp(0.5 * boat.angVel - 2.2 * turn, -1, 1), throttle: clamp((target - boat.forwardSpeed) * 0.8, 0, 1), brake: clamp((boat.forwardSpeed - target - 0.3) * 0.8, 0, 1) }), DT);
    best = Math.min(best, gap());
    if (gap() > best + 4 && at === path.length - 1) break;
  }
  for (let t = 0; t < 8 && boat.speed > 0.4; t += DT) step(sim, DT, input(boat.forwardSpeed > 0 ? { brake: 1 } : { throttle: 0.5 }), DT);
  return best;
}

describe('the moored boats', () => {
  const w = world();
  const all = moorings(w);

  it('has every larger boat of the map at a mooring, and no boat twice in one place', () => {
    expect(all.length).toBeGreaterThanOrEqual(25);
    for (const kind of ['speedboat', 'dinghy', 'cruiser', 'sloop', 'lobster', 'jetski', 'rowboat', 'policeboat'] as const) expect(all.some((m) => m.kind === kind), kind).toBe(true);
    expect(w.layout.props.filter((p) => p.kind === 'boat').length).toBe(all.filter((m) => VEHICLE_SPECS[m.kind].length > 10 && !(m.place === 'Harbourfront')).length);
    for (const [i, a] of all.entries()) {
      const s = VEHICLE_SPECS[a.kind];
      for (const t of [-0.5, 0, 0.5]) expect(w.waterDepth(a.x + Math.sin(a.heading) * s.length * t, a.z + Math.cos(a.heading) * s.length * t), label(a)).toBeGreaterThan(s.boat!.draft);
      for (const b of all.slice(i + 1)) {
        const o = VEHICLE_SPECS[b.kind];
        expect(Math.abs(a.x - b.x) > (s.width + o.width) / 2 || Math.abs(a.z - b.z) > (s.length + o.length) / 2, `${label(a)}, ${label(b)}`).toBe(true);
      }
    }
  });

  it.each(all.map((m, i) => [label(m), i] as const))('boards, drives 100 m out and brings back the %s', (_, i) => {
    const m = all[i]!;
    const sim = new Sim({ world: w, ambient: true, police: false, seed: 7 });
    teleport(sim, m.x, m.z);
    sim.player.pos.y = WATER_Y + 3;
    step(sim, 1, input(), DT);
    const boat = mooredBoats(sim)[i]!;
    expect(boat?.kind).toBe(m.kind);
    boat.energy = 1;
    const dry = beside(sim, m, boat);
    if (m.place !== 'Port Basin') expect(dry, 'a place to board from').not.toBeNull();
    const at = dry ?? { x: m.x + Math.cos(m.heading) * (boat.halfW + 1), z: m.z - Math.sin(m.heading) * (boat.halfW + 1) };
    teleport(sim, at.x, at.z);
    sim.player.pos.y = dry ? w.groundHeight(at.x, at.z, 1) : WATER_Y - 1;
    step(sim, 1, input(), DT);
    const found = findEnterable(sim, sim.player, sim.player.state === 'swimming');
    expect(found?.spec.class).toBe('boat');
    if (found === boat) expect(sim.interactions.prompt()).toBe(enterPromptFor(boat));
    const taken = found!;
    press(sim);
    expect(sim.player.vehicle).toBe(taken);
    const health = taken.health;
    // (The Marine Works' basin is shut in by the inlet's two low bridges.)
    const far = m.place === 'Marine Works' ? 42 : 100;
    const path = wayOut(w, taken, sim.vehicles, far);
    expect(path.length, 'a way out').toBeGreaterThan(far / CELL / 2);
    follow(sim, taken, path, 7, 90);
    expect(Math.hypot(taken.pos.x - m.x, taken.pos.z - m.z), 'out').toBeGreaterThan(far - 10);
    // Back the way he came, to a boat's width off where it lay.
    const ashore = () => dry !== null && Math.hypot(taken.pos.x - m.x, taken.pos.z - m.z) < 5 && boatLanding(w, sim.vehicles, taken) !== null;
    expect(follow(sim, taken, [...path].reverse(), 6, 150, ashore), 'back').toBeLessThan(5.5);
    expect(taken.health).toBeGreaterThan(health * 0.9);
    press(sim);
    expect(sim.player.vehicle).toBeNull();
    if (dry) expect(w.groundHeight(sim.player.pos.x, sim.player.pos.z, 1), 'ashore').toBeGreaterThan(WATER_Y);
  });
});

/** Two boats side by side on the open water off the Marina, the player at the wheel of the first. */
function rafted(kind: Vehicle['kind'], other: Vehicle['kind'], police = false) {
  const sim = new Sim({ world: world(), ambient: false, police, seed: 3 });
  const a = sim.spawnVehicle(kind, 735, 420, 0);
  const b = sim.spawnVehicle(other, 735 + a.halfW + VEHICLE_SPECS[other].width / 2 + 0.6, 420, 0);
  for (const v of [a, b]) v.pos.y = WATER_Y;
  placeInCar(sim, a);
  return { sim, a, b };
}

describe('boats on the open water', () => {
  it('steps across from one boat to another alongside, and says so', () => {
    const { sim, a, b } = rafted('lobster', 'jetski');
    expect(sim.interactions.prompt()).toBe('Press F to step across to the Otter');
    press(sim);
    expect(sim.player.vehicle).toBe(b);
    expect(a.driver).toBeNull();
    press(sim);
    expect(sim.player.vehicle).toBe(a);
  });

  it('takes the owner’s boat as a theft only where an officer sees it, and the police’s own always', () => {
    for (const [kind, seen, level] of [['cruiser', false, 0], ['cruiser', true, 1], ['speedboat', true, 0], ['policeboat', false, 2]] as const) {
      const { sim, a, b } = rafted('dinghy', kind, true);
      b.owner = 'moored';
      if (seen) {
        const post = sim.spawnVehicle('dinghy', a.pos.x - 14, a.pos.z, 0);
        post.pos.y = WATER_Y;
        sim.addDriver(post, 'cop', 'traffic').owner = 'mission';
        post.ai = null;
      }
      press(sim);
      expect(sim.player.vehicle, kind).toBe(b);
      expect(sim.players[0]!.wanted.level, `${kind} ${seen}`).toBe(level);
    }
  });

  it('runs down a swimmer', () => {
    const { sim, a, b } = rafted('speedboat', 'dinghy');
    sim.removeVehicle(b);
    const c = sim.spawnCharacter('civilian', a.pos.x, a.pos.z + 40);
    c.pos.y = WATER_Y - 1.3;
    step(sim, 5, input({ throttle: 1 }), DT);
    expect(c.health).toBeLessThan(c.maxHealth);
  });

  it('sails across the wind without its engine’s help, and not into it', () => {
    expect(sailDrive({ x: 6, z: 0 }, 0, 1)).toBeGreaterThan(0.9);
    expect(sailDrive({ x: 0, z: -6 }, 0, 1)).toBe(0);
    expect(sailDrive({ x: 0, z: 6 }, 0, 1)).toBeGreaterThan(0.5);
    const top = (x: number, z: number) => {
      const { sim, a, b } = rafted('sloop', 'dinghy');
      sim.removeVehicle(b);
      sim.windFrom = { x, z };
      step(sim, 25, input({ throttle: 1 }), DT);
      return a.forwardSpeed;
    };
    expect(top(8, 0)).toBeGreaterThan(top(0, -8) + 2);
  });

  it('burns fuel, creeps home on the reserve and fills up at a fuel dock; a rowing boat needs none', () => {
    const { sim, a, b } = rafted('cruiser', 'rowboat');
    a.energy = 0.5;
    sim.removeVehicle(b);
    step(sim, 10, input({ throttle: 1 }), DT);
    expect(a.energy).toBeLessThan(0.5);
    a.energy = 0;
    step(sim, 25, input({ throttle: 1 }), DT);
    expect(a.forwardSpeed).toBeGreaterThan(1);
    expect(a.forwardSpeed).toBeLessThan(5);
    const s = MARINE_STATIONS[0]!;
    a.pos.x = s.x + 1.2 + a.halfW;
    a.pos.z = s.z;
    a.vel.x = a.vel.z = a.speed = a.forwardSpeed = 0;
    expect(serviceStation(sim.world, sim.players[0]!)).toBe(s);
    sim.interactions.interact();
    expect(a.energy).toBe(1);
    const loon = sim.spawnVehicle('rowboat', 735, 420, 0);
    placeInCar(sim, loon);
    loon.energy = 0.5;
    loon.speed = 3;
    driveEnergy(loon, 60, sim, sim.players[0]!);
    expect(loon.energy).toBe(0.5);
  });

  it('sends the harbour police after whoever takes to the water with stars', () => {
    const sim = new Sim({ world: world(), ambient: true, police: true, seed: 3 });
    const a = sim.spawnVehicle('dinghy', 735, 440, 0);
    a.pos.y = WATER_Y;
    placeInCar(sim, a);
    sim.players[0]!.wanted.setLevel(1);
    step(sim, 12, input(), DT);
    const launch = sim.vehicles.find((v) => v.kind === 'policeboat' && v.driver?.isLaw);
    expect(launch?.siren).toBe(true);
    for (let t = 0; t < 40 && !sim.players[0]!.deathKind; t++) step(sim, 1, input(), DT);
    expect(sim.players[0]!.deathKind).toBe('busted');
  });
});
