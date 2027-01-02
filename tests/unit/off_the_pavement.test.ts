// Someone who ran off the pavement (from a shot, a fight, a fire) and calms down behind a bench or a house goes round it
// back to his walk. He used to walk on the spot against it for the rest of his days.

import { expect, it } from 'vitest';
import { makeBrain, type PedBrain } from '../../src/sim/brains';
import type { Character } from '../../src/sim/entities';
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

it.each([
  ['a railing at the ramp at Kiln Point', [-3421, 381.5, [-3421, 381], [-3421, 398]], [-3415.6, 382, [-3415.5, 256], [-3415.5, 398.5]], undefined],
  ['a bench on the boardwalk of Dry Creek', [-779.3, -251.9, [-777, -252.5], [-794.8, -252.5]], [-785, -252.5, [-777, -252.5], [-794.8, -252.5]], { x: -787.5, z: -251.8 }],
] as const)('two stop for a talk only where neither has %s between him and his place', (_what, first, second, bay) => {
  const w = world();
  const sim = makeSim({ world: w, startHour: 11, streetCrime: true });
  [sim.player.pos.x, sim.player.pos.z] = [first[0] - 10, first[1] - 25];
  const life = sim.peds.life as unknown as { startGroup(c: Character, b: PedBrain, bay?: { x: number; z: number }): boolean };
  const both = [first, second].map(([x, z, from, to]) => {
    const c = sim.spawnCharacter('civilian', x, z);
    c.owner = 'ped';
    c.brain = makeBrain('wander');
    [c.brain.fromNode, c.brain.toNode] = [w.walk.nearestNode(from[0], from[1]), w.walk.nearestNode(to[0], to[1])];
    return c;
  });
  step(sim, 1 / 60);
  life.startGroup(both[0]!, both[0]!.brain!, bay);
  let held = 0;
  let most = 0;
  for (let i = 0; i < 60 * 11; i++) {
    const at = both.map((c) => ({ ...c.pos }));
    step(sim, 1 / 60);
    held = both.some((c, k) => c.brain!.mode === 'chat' && c.moveSpeed > 0.45 && Math.hypot(c.pos.x - at[k]!.x, c.pos.z - at[k]!.z) < c.moveSpeed / 240) ? held + 1 / 60 : 0;
    most = Math.max(most, held);
  }
  expect(most).toBeLessThan(1);
});
