import { describe, expect, it } from 'vitest';
import { Sim } from '../../src/sim/sim';
import { WATER_Y } from '../../src/world/constants';
import { ANCHORAGE } from '../../src/world/country/anchorage';
import { localZ, toWorld } from '../../src/world/frame';
import { input, placeInCar, step, world } from './helpers';

describe.each(ANCHORAGE)('$name off Southbank', ({ frame, stations, half, side, deck }) => {
  it('has deep water outside the shell and solid sides at the waterline through the tapered ends', () => {
    const w = world();
    for (let i = 1; i < stations.length; i++) {
      const a = stations[i - 1]!, b = stations[i]!;
      const x = (a.x + b.x) / 2, width = (a.w + b.w) / 2;
      for (const s of [-1, 1]) {
        const outside = toWorld(frame, x, s * (width + 2));
        const inside = toWorld(frame, x, s * (width - 0.1));
        expect(w.waterDepth(outside.x, outside.z, WATER_Y)).toBeGreaterThan(5.5);
        expect(w.waterDepth(inside.x, inside.z, WATER_Y)).toBeLessThan(0);
        expect(w.isFree(outside.x, outside.z, 0.4, true)).toBe(true);
        expect(w.grid.raycast(outside.x, WATER_Y, outside.z, -s * frame.sin, 0, -s * frame.cos, 3, w.scratchHit)).toBe(true);
        expect(w.scratchHit.collider?.tag).toBe('boat');
        expect(w.scratchHit.t).toBeCloseTo(2, 3);
      }
    }
    const port = toWorld(frame, 0.7 * half, -side - 3), starboard = toWorld(frame, 0.7 * half, side + 3);
    expect(w.lineOfSight(port.x, 1, port.z, starboard.x, 1, starboard.z)).toBe(false);
    expect(w.lineOfSight(port.x, deck + 3, port.z, starboard.x, deck + 3, starboard.z)).toBe(true);
  });

  it('stops the player’s moving speedboat and lets it back away', () => {
    const sim = new Sim({ world: world(), ambient: false, police: false });
    const start = toWorld(frame, 0, side + 22);
    const launch = sim.spawnVehicle('speedboat', start.x, start.z, frame.rot + Math.PI);
    launch.pos.y = WATER_Y;
    placeInCar(sim, launch);
    step(sim, 4, input({ throttle: 1 }));
    const offHull = () => localZ(frame, launch.pos.x, launch.pos.z) - side - launch.halfL;
    expect(offHull()).toBeGreaterThanOrEqual(-0.01);
    expect(offHull()).toBeLessThan(0.5);
    step(sim, 2, input({ brake: 1 }));
    expect(offHull()).toBeGreaterThan(1);
  });
});
