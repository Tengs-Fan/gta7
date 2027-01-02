// Someone who ran off the pavement (from a shot, a fight, a fire) and calms down behind a bench or a house goes round it
// back to his walk. He used to walk on the spot against it for the rest of his days.

import { expect, it } from 'vitest';
import { makeBrain } from '../../src/sim/brains';
import { makeSim, step, world } from './helpers';

it.each([
  ['the long side of a bench in Kiln Point', -3297.8, 469.66, [-3300.5, 413.5], [-3300.5, 488.5]],
  ['the middle of a garden bed by Kiln Point', -3352.35, 417, [-3315.5, 413.5], [-3400.5, 413.5]],
  ['a seat in the corner of the square', -3235.9, 422.5, [-3227.5, 488.5], [-3227.5, 413.5]],
  ['the back of a house on the slip', -3259.4, 384.5, [-3227.5, 383.3], [-3227.5, 383.3]],
  ['a bench in the market garden', -3438.3, 818.95, [-3435.5, 846.5], [-3435.5, 759.5]],
] as const)('whoever calms down behind %s gets back onto the pavement', (_what, x, z, from, to) => {
  const w = world();
  const sim = makeSim({ world: w, startHour: 11, streetCrime: true });
  [sim.player.pos.x, sim.player.pos.z] = [x + 15, z + 15];
  const c = sim.spawnCharacter('civilian', x, z);
  c.owner = 'ped';
  const b = (c.brain = makeBrain('wander'));
  b.fromNode = w.walk.nearestNode(from[0], from[1]);
  b.toNode = w.walk.nearestNode(to[0], to[1]);
  let held = 0;
  let most = 0;
  for (let i = 0; i < 60 * 45; i++) {
    const at = { ...c.pos };
    step(sim, 1 / 60);
    held = c.moveSpeed > 0.5 && Math.hypot(c.pos.x - at.x, c.pos.z - at.z) < c.moveSpeed / 240 ? held + 1 / 60 : 0;
    most = Math.max(most, held);
  }
  expect(w.walk.nearestWalk(c.pos.x, c.pos.z, 2), `still at ${c.pos.x.toFixed(1)},${c.pos.z.toFixed(1)}`).not.toBeNull();
  expect(Math.hypot(c.pos.x - x, c.pos.z - z)).toBeGreaterThan(3);
  expect(most).toBeLessThan(2);
});
