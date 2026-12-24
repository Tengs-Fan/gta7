import { describe, expect, it } from 'vitest';
import type { Vehicle } from '../../src/sim/entities';
import { neutralInput } from '../../src/sim/input';
import { Sim } from '../../src/sim/sim';
import { type Lane, laneAlong, laneDX, laneDZ, laneHeading, laneX, laneZ } from '../../src/world/roads';
import { StaticWorld } from '../../src/world/staticWorld';
import { streetPlan } from '../../src/world/streetPlan';

// The ordinary drivers where a street bends (scripts/react/onebend.ts measures the same over many lanes).

const world = new StaticWorld(undefined, streetPlan());
const turning = (l: Lane, s: number) => {
  const d = laneHeading(l, s + 12) - laneHeading(l, s - 12);
  return Math.abs(Math.atan2(Math.sin(d), Math.cos(d)));
};

/** The bends of the city's lanes with 40 m before them and 55 m after, the tightest first. */
const found: Array<{ l: Lane; s: number; by: number }> = [];
for (const l of world.roads.gridLanes) {
  let best = { l, s: 0, by: 0 };
  for (let s = 40; s < l.length - 55; s += 2) if (turning(l, s) > best.by) best = { l, s, by: turning(l, s) };
  if (best.by > 0.2) found.push(best);
}
const tight = found.sort((a, b) => b.by - a.by || a.l.id - b.l.id).slice(0, 5);

function street(l: Lane) {
  const sim = new Sim({ world, ambient: false, police: false, streetCrime: true, seed: 1 });
  sim.cheats.godMode = true;
  const put = (at: number, speed: number): Vehicle => {
    const v = sim.spawnVehicle('sedan', laneX(l, at), laneZ(l, at), laneHeading(l, at));
    v.owner = 'traffic';
    v.persistent = true;
    sim.addDriver(v, 'civilian', 'traffic');
    v.ai!.setLane(l, at);
    v.vel.x = laneDX(l, at) * speed;
    v.vel.z = laneDZ(l, at) * speed;
    return v;
  };
  return { sim, put };
}

describe('drivers in a bend', () => {
  it('has bends to try them on', () => expect(tight.length).toBeGreaterThan(2));

  it('see the car that stands round it, and pull up behind it without a start', () => {
    for (const { l, s } of tight) {
      const { sim, put } = street(l);
      const lead = put(s + 14, 0);
      const v = put(s - 34, l.speedLimit * 0.7);
      let [last, worst] = [v.forwardSpeed, 0];
      for (let f = 1; f < 60 * 14 && v.forwardSpeed > 0.3; f++) {
        lead.ai!.maxSpeed = 0;
        sim.update(1 / 60, neutralInput());
        if (f % 6) continue;
        if (f > 12) worst = Math.max(worst, (last - v.forwardSpeed) / 0.1);
        last = v.forwardSpeed;
      }
      expect(v.forwardSpeed).toBeLessThan(0.4);
      expect(worst).toBeLessThan(6.5);
      expect(Math.hypot(lead.pos.x - v.pos.x, lead.pos.z - v.pos.z) - lead.halfL - v.halfL).toBeGreaterThan(0.8);
    }
  });

  it('take it no faster than its radius lets them, and do not mind the people on its pavements', () => {
    for (const { l, s } of tight) {
      const { sim, put } = street(l);
      for (let at = s - 16; at < s + 30; at += 4) {
        for (const side of [1, -1]) {
          for (let q = 1; q < 30; q += 0.25) {
            const [x, z] = [laneX(l, at) - laneDZ(l, at) * side * q, laneZ(l, at) + laneDX(l, at) * side * q];
            if (world.isOnRoad(x, z)) continue;
            sim.spawnCharacter('civilian', x - laneDZ(l, at) * side * 0.5, z + laneDX(l, at) * side * 0.5);
            break;
          }
        }
      }
      const v = put(s - 34, l.speedLimit * 0.7);
      let [slowest, sideways, heading] = [Infinity, 0, v.heading];
      for (let f = 1; f < 60 * 12; f++) {
        sim.update(1 / 60, neutralInput());
        const at = laneAlong(l, v.pos.x, v.pos.z);
        if (at > s + 25 || v.ai!.currentLane() !== l) break;
        slowest = Math.min(slowest, v.forwardSpeed);
        if (f % 12) continue;
        const d = v.heading - heading;
        if (f > 12) sideways = Math.max(sideways, (Math.abs(Math.atan2(Math.sin(d), Math.cos(d))) / 0.2) * v.speed);
        heading = v.heading;
      }
      expect(slowest).toBeGreaterThan(5);
      expect(sideways).toBeLessThan(6.5);
    }
  });
});
