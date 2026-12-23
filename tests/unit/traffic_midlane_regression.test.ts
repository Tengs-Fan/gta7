// Rush-hour traffic behind a car the player left standing in the middle of a street lane (VAL-TRAFFIC-002): drivers
// held up by it go round it, and those who catch on each other in a junction near it come free again.
// Over 20 s stood somebody in about one street in seven at any time (scripts/react/midlane.ts, 80 seeds: 14 of them in
// the release of 2026-12-23), so one seed under 20 s was luck: what is asked is that nobody stands for 40 s, which
// before the wedged stood back happened on seeds 3 (50 s), 4 (62 s) and 9 (97 s).

import { describe, expect, it } from 'vitest';
import { input, makeSim, teleport } from './helpers';

describe('a car abandoned mid-lane in rush-hour traffic', () => {
  it.each([
    [3, false],
    [4, false],
    [9, false],
    [4, true],
    [9, true],
  ])('seed %i, watched all the while: %s: nobody within 130 m stands for 40 s, and few for 20 s', (seed, watched) => {
    const sim = makeSim({ ambient: true, police: false, seed, startHour: 17 });
    if (watched) {
      // Somebody keeps his eyes on every car that stands: none of them may simply be taken away.
      const seen = sim.isVisible.bind(sim);
      sim.isVisible = (x, y, z, far) => sim.vehicles.some((v) => v.stuckTime > 5 && v.pos.x === x && v.pos.z === z) || seen(x, y, z, far);
    }
    const n = sim.roads.node(4, 7);
    const lane = sim.roads.lanes.find((l) => l.from === n.id)!;
    const car = sim.spawnVehicle('sedan', lane.sx + lane.dx * lane.length * 0.5, lane.sz + lane.dz * lane.length * 0.5, lane.heading);
    car.usedByPlayer = true;
    // The player stands idle off the junction corner, the camera slowly turning.
    const x = n.x + n.halfX + 3;
    const z = n.z + n.halfZ + 3;
    teleport(sim, x, z);
    let yaw = 0;
    const stuck = new Map<number, number>();
    for (let f = 0; f < 180 * 60; f++) {
      sim.player.pos.x = x;
      sim.player.pos.z = z;
      yaw += 0.15 / 60;
      const d = { x: Math.sin(yaw), y: -0.1, z: Math.cos(yaw) };
      sim.update(1 / 60, input({ cameraYaw: yaw, aimDir: d, aimOrigin: { x: x - d.x * 4.3, y: sim.player.pos.y + 2.6, z: z - d.z * 4.3 } }));
      for (const v of sim.vehicles) {
        if (v.removed || !v.ai || !v.driver || v.driver.isPlayer || v.destroyed || Math.hypot(v.pos.x - x, v.pos.z - z) > 130) continue;
        if (v.stuckTime > 20) stuck.set(v.id, Math.max(stuck.get(v.id) ?? 0, v.stuckTime));
      }
    }
    expect([...stuck].filter(([, t]) => t > 40)).toEqual([]);
    expect(stuck.size).toBeLessThanOrEqual(4);
    // Traffic went round it: the car is still where the player left it.
    expect(car.removed).toBe(false);
    expect(Math.hypot(car.pos.x - (lane.sx + lane.dx * lane.length * 0.5), car.pos.z - (lane.sz + lane.dz * lane.length * 0.5))).toBeLessThan(1);
  }, 60_000);
});
