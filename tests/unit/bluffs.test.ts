// Azura Point's bluffs on the Lakefront (src/world/bluffs.ts): one description, read by the feet, the wheels, the police's
// sight, the boats and the picture.

import { describe, expect, it } from 'vitest';
import { shoreLand } from '../../src/render/city/shoreLand';
import { afloatAt } from '../../src/sim/boatPhysics';
import { Sim } from '../../src/sim/sim';
import { bluffsOf } from '../../src/world/bluffs';
import { WATER_Y } from '../../src/world/constants';
import { rectContains } from '../../src/world/layout';
import { lakePlan } from '../../src/world/lakePlan';
import { StaticWorld } from '../../src/world/staticWorld';
import { diveSpot, lookoutRails, terrainCores } from '../../src/world/terrain';
import { input, placeInCar, step, teleport } from './helpers';

const W = new StaticWorld(undefined, lakePlan());
const L = W.layout;
const B = bluffsOf(L)!;
const bare = () => new Sim({ world: W, ambient: false, police: false, seed: 3 });
/** The shore metre by metre: how far along, the place, the way in, the face there. */
const SHORE = Array.from({ length: Math.floor(B.to - B.from) }, (_, s) => ({ s, ...B.at(s), ...B.face(B.at(s).x, B.at(s).z, B.from + s) }));
/** Whether the way in from there stays its own `d` m deep: round the horns' tips it soon lies nearer another stretch of shore. */
const own = (p: (typeof SHORE)[number], d: number) => Math.abs(B.placeOf(p.x + p.ix * d, p.z + p.iz * d).s - B.from - p.s) < 2;
/** Ground one can stand on: dry or wadeable, not sliding, nothing in the way. */
const stands = (x: number, z: number) => W.groundHeight(x, z) > WATER_Y - 0.9 && !W.slideAt(x, z) && W.isFree(x, z, 0.35);

describe('the bluffs', () => {
  it('stand 10 to 14 m over the water for 150 m and more, with deep water right under the edge for 30 to 40 m', () => {
    const top = SHORE.map((p) => { const d = Math.max(p.brink, 0) + 1.5; return W.groundHeight(p.x + p.ix * d, p.z + p.iz * d) - WATER_Y; });
    expect(top.filter((h) => h >= 10).length).toBeGreaterThan(150);
    expect(Math.max(...top)).toBeLessThan(14);
    const deep = SHORE.filter((p) => W.groundHeight(p.x + p.ix * 0.3, p.z + p.iz * 0.3) - WATER_Y > 10 && W.waterDepth(p.x - p.ix * 0.3, p.z - p.iz * 0.3) > 5);
    expect(deep.length).toBeGreaterThanOrEqual(30);
    expect(deep.length).toBeLessThanOrEqual(42);
    // One stretch, the lookout's gap over it.
    expect(deep.at(-1)!.s - deep[0]!.s).toBe(deep.length - 1);
    const rails = lookoutRails(L);
    const gap = diveSpot(L)!;
    expect(rails[1]!.minX - rails[0]!.maxX).toBeGreaterThan(3);
    for (let z = gap.z + 5; W.waterDepth(gap.x, z) < 0; z -= 0.5) expect(W.isFree(gap.x, z, 0.4), `${z}`).toBe(true);
  });

  it('leave a way along the beach and up to the lawn from everywhere on it', () => {
    const seen = new Set<string>();
    const todo = [[88, -600]];
    while (todo.length) {
      const [x, z] = todo.pop()! as [number, number];
      const key = `${x},${z}`;
      if (seen.has(key) || x < 10 || x > 200 || z > -530 || !stands(x, z)) continue;
      seen.add(key);
      todo.push([x + 0.5, z], [x - 0.5, z], [x, z + 0.5], [x, z - 0.5]);
    }
    const near = (x: number, z: number) => [-0.5, 0, 0.5].some((i) => [-0.5, 0, 0.5].some((j) => seen.has(`${Math.round(2 * x) / 2 + i},${Math.round(2 * z) / 2 + j}`)));
    const lost = SHORE.filter((p) => p.foot > 3 && own(p, p.foot)).filter((p) => !Array.from({ length: Math.floor(p.foot) }, (_, d) => d + 0.5).some((d) => near(p.x + p.ix * d, p.z + p.iz * d)));
    expect(lost.map((p) => p.s)).toEqual([]);
  });

  it('let nobody up the face, on foot, hopping or at the wheel', () => {
    const sim = bare();
    const p = sim.player;
    const high: string[] = [];
    const steep = SHORE.filter((q) => q.s % 9 === 0 && q.foot > 3 && q.s > 30 && q.s < B.to - B.from - 40 && own(q, q.brink + 2));
    expect(steep.length).toBeGreaterThan(12);
    for (const q of steep) {
      const way = Math.atan2(q.ix, q.iz);
      const [x, z] = [q.x + q.ix * (q.foot - 1), q.z + q.iz * (q.foot - 1)];
      const brink = W.groundHeight(q.x + q.ix * (q.brink + 2), q.z + q.iz * (q.brink + 2));
      for (const how of ['walk', 'hop', 'sports', 'sportbike'] as const) {
        const car = how === 'sports' || how === 'sportbike' ? sim.spawnVehicle(how, x - q.ix, z - q.iz, way) : null;
        teleport(sim, x, z);
        if (car) placeInCar(sim, car);
        let top = -Infinity;
        step(sim, 3, (t) => {
          top = Math.max(top, (car ?? p).pos.y);
          return input({ moveZ: 1, sprint: true, throttle: 1, cameraYaw: way, jump: how === 'hop' && t % 0.5 < 0.1 });
        });
        if (top > brink - 3) high.push(`${how} at ${q.s}: ${top.toFixed(1)} of ${brink.toFixed(1)}`);
        if (car) {
          sim.player.vehicle = null;
          sim.player.state = 'normal';
          car.driver = null;
          car.removed = true;
        }
      }
    }
    expect(high).toEqual([]);
  });

  it('carry a man who steps off over the beach down to it, alive', () => {
    for (const s of [60, 90, 200]) {
      const sim = bare();
      const q = SHORE[s]!;
      const d = q.brink + 2;
      teleport(sim, q.x + q.ix * d, q.z + q.iz * d);
      step(sim, 5, (t) => input({ moveZ: t < 1.2 ? 1 : 0, cameraYaw: Math.atan2(-q.ix, -q.iz) }));
      const { pos, state } = sim.player;
      expect(pos.y - WATER_Y, `from ${s}`).toBeLessThan(3.5);
      expect(['normal', 'swimming'], `from ${s}`).toContain(state);
    }
  });

  it('hide who stands under them from the lawn, and not from the water', () => {
    for (const q of SHORE.filter((p) => p.foot > 4 && p.s > 40 && p.s < B.to - B.from - 50 && p.s % 5 === 0 && own(p, p.brink + 2))) {
      const [x, z] = [q.x + q.ix * (q.foot - 0.5), q.z + q.iz * (q.foot - 0.5)];
      const y = W.groundHeight(x, z) + 1.4;
      const d = q.brink + 14;
      const [u, v] = [q.x + q.ix * d, q.z + q.iz * d];
      expect(W.lineOfSight(u, W.groundHeight(u, v) + 1.6, v, x, y, z), `from the lawn at ${q.s}`).toBe(false);
      // Nothing of the hill reaches out over the water.
      const [a, b] = [q.x - q.ix * 25, q.z - q.iz * 25];
      expect(W.riseRay(a, WATER_Y + 1.5, b, x - a, y - WATER_Y - 1.5, z - b, 0, 0.97), `from the water at ${q.s}`).toBe(-1);
    }
    // A swimmer right under the deep edge is in the open.
    const q = SHORE.find((p) => p.brink === 0 && p.s > 140)!;
    const [x, z] = [q.x - q.ix * 0.6, q.z - q.iz * 0.6];
    expect(W.riseRay(x, WATER_Y + 0.3, z, -q.ix * 30, 1, -q.iz * 30, 0, 1)).toBe(-1);
  });

  it('keep the sight cores under the ground, and boats off the beach', () => {
    for (const c of terrainCores(L.rises)) for (let x = c.minX; x <= c.maxX; x += 1) for (let z = c.minZ; z <= c.maxZ; z += 1) expect(W.groundHeight(x, z)).toBeGreaterThan(c.y1);
    const boat = bare().spawnVehicle('dinghy', 0, -700, 0);
    for (const q of SHORE) {
      expect(afloatAt(boat, W, q.x + q.ix, q.z + q.iz), `on land at ${q.s}`).toBe(false);
      expect(afloatAt(boat, W, q.x - q.ix, q.z - q.iz), `off the shore at ${q.s}`).toBe(true);
    }
  });

  it('are drawn where one stands, without a hole between them and the lawn', () => {
    const pieces = shoreLand(W).filter((p) => p.ring.some((q) => Math.abs(q.x - 88) < 60 && q.z < -560));
    const face = pieces.filter((p) => p.kind === 'bluff');
    expect(face.length).toBeGreaterThan(2500);
    for (const { ring } of pieces) for (const q of ring) if (L.shape!.isLand(q.x, q.z)) expect(Math.abs(q.y - W.baseGround(q.x, q.z)), `${q.x}, ${q.z}`).toBeLessThan(1e-3);
    const drawn = new Set(pieces.map(({ ring }) => `${Math.floor(ring.reduce((s, q) => s + q.x, 0) / ring.length)},${Math.floor(ring.reduce((s, q) => s + q.z, 0) / ring.length)}`));
    const holes: string[] = [];
    for (let x = 30; x < 146; x++) for (let z = -656; z < -560; z++) {
      const inside = [[0, 0], [1, 0], [0, 1], [1, 1]].every(([u, v]) => L.shape!.isLand(x + u!, z + v!));
      const two = `${2 * Math.floor(x / 2) + 1},${2 * Math.floor(z / 2) + 1}`;
      // The lighthouse's yard and the path to it are laid apart.
      if (L.ground.some((g) => g.kind === 'plaza' && rectContains(g.rect, x + 0.5, z + 0.5, 1))) continue;
      if (inside && !drawn.has(`${x},${z}`) && !drawn.has(two)) holes.push(`${x},${z}`);
    }
    expect(holes).toEqual([]);
  });

  it('bear trees that lean out over the brink, on the lawn, and boulders on the beach', () => {
    const trees = L.props.filter((p) => p.lean);
    expect(trees.length).toBe(L.plan.bluffs!.leaning.length);
    for (const t of trees) {
      expect(W.slideAt(t.x, t.z), `${t.x}, ${t.z}`).toBeNull();
      expect(t.y).toBeCloseTo(W.groundHeight(t.x, t.z), 6);
    }
    expect(B.boulders().length).toBeGreaterThan(20);
    for (const b of B.boulders()) expect(W.isFree(b.x, b.z, 0.2)).toBe(false);
    for (const p of L.props) if (Math.abs(p.x - 88) < 60 && p.z < -560) expect(W.slideAt(p.x, p.z), `${p.kind} at ${p.x}, ${p.z}`).toBeNull();
  });
});
