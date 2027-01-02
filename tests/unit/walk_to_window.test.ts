// Someone who picks a shop window further down his pavement gets there: round the benches, the bins and the garden walls
// on the straight way to it, which he walked on the spot against for up to half a minute.

import { expect, it } from 'vitest';
import { makeBrain, type PedBrain } from '../../src/sim/brains';
import type { Character } from '../../src/sim/entities';
import { makeSim, step, world } from './helpers';

interface Spot { x: number; z: number; edgeA: number; edgeB: number; stall?: boolean }

it('whoever goes over to a shop window on the Lakefront is never held up on the way', () => {
  const w = world();
  const sim = makeSim({ world: w, startHour: 11 });
  const life = sim.peds.life as unknown as { windows: Spot[]; open(x0: number, z0: number, x1: number, z1: number): boolean; lookAtWindow(c: Character, b: PedBrain, s: Spot): boolean };
  const { pos } = sim.player;
  [pos.x, pos.z] = [250, -170];
  // From either end of their pavement, those with something on the straight way.
  const ways = life.windows
    .filter((s) => !s.stall && s.x > 150 && s.x < 350 && s.z > -240 && s.z < -90)
    .flatMap((s) => [[s.edgeA, s.edgeB], [s.edgeB, s.edgeA]].map(([from, to]) => ({ s, from: from!, to: to! })))
    .filter(({ s, from, to }) => {
      const [a, b] = [w.walk.nodes[from]!, w.walk.nodes[to]!];
      const along = ((s.x - a.x) * (b.x - a.x) + (s.z - a.z) * (b.z - a.z)) / Math.hypot(b.x - a.x, b.z - a.z);
      return along > 3 && !life.open(a.x, a.z, s.x, s.z);
    })
    .slice(0, 24);
  expect(ways.length).toBeGreaterThan(8);
  const held: string[] = [];
  for (const { s, from, to } of ways) {
    const a = w.walk.nodes[from]!;
    const c = sim.spawnCharacter('civilian', a.x, a.z);
    c.owner = 'ped';
    const b = (c.brain = makeBrain('wander'));
    b.fromNode = from;
    b.toNode = to;
    life.lookAtWindow(c, b, s);
    let still = 0;
    let most = 0;
    for (let i = 0; i < 60 * 60 && b.mode === 'browse' && b.phase === 0; i++) {
      const [x, z] = [c.pos.x, c.pos.z];
      step(sim, 1 / 60);
      still = Math.hypot(c.pos.x - x, c.pos.z - z) < c.moveSpeed / 240 ? still + 1 / 60 : 0;
      most = Math.max(most, still);
    }
    if (most > 1 || b.mode !== 'browse' || Math.hypot(c.pos.x - s.x, c.pos.z - s.z) > 0.3) held.push(`${a.x.toFixed(0)},${a.z.toFixed(0)} to ${s.x.toFixed(1)},${s.z.toFixed(1)}: still for ${most.toFixed(1)} s, then ${b.mode} at ${c.pos.x.toFixed(1)},${c.pos.z.toFixed(1)}`);
    sim.removeCharacter(c);
  }
  expect(held).toEqual([]);
});

it('whoever comes round the corner wide of his pavement goes back onto it on the way to a door, and not along it into a bench', () => {
  const w = world();
  const sim = makeSim({ world: w, startHour: 11 });
  const life = sim.peds.life as unknown as { findWay(c: Character, b: PedBrain): void };
  [sim.player.pos.x, sim.player.pos.z] = [0, -40];
  const c = sim.spawnCharacter('civilian', 23.6, -101.5);
  c.owner = 'ped';
  const b = (c.brain = makeBrain('browse'));
  b.fromNode = w.walk.nearestNode(22, -103);
  b.toNode = w.walk.nearestNode(19, -8);
  // In at the door (TO_DOOR) at the far end of that pavement, past the benches.
  [b.spotX, b.spotZ, b.phase, b.modeTimer] = [20.3, -13.2, 12, 90];
  life.findWay(c, b);
  let still = 0;
  let most = 0;
  const left = () => Math.hypot(c.pos.x - b.spotX, c.pos.z - b.spotZ);
  for (let i = 0; i < 60 * 90 && left() > 1; i++) {
    const [x, z] = [c.pos.x, c.pos.z];
    step(sim, 1 / 60);
    still = Math.hypot(c.pos.x - x, c.pos.z - z) < c.moveSpeed / 240 ? still + 1 / 60 : 0;
    most = Math.max(most, still);
  }
  expect(most, `held at ${c.pos.x.toFixed(1)},${c.pos.z.toFixed(1)}`).toBeLessThan(1);
  expect(left()).toBeLessThan(1);
});
