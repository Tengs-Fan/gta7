import { describe, expect, it } from 'vitest';
import { GRID_PLAN } from '../../src/world/streets';
import { StaticWorld } from '../../src/world/staticWorld';
import { squareStops, squareWays, stoneSeats, type SquareUse } from '../../src/world/squares';
import { neutralInput } from '../../src/sim/input';
import { Sim } from '../../src/sim/sim';
import { inPlanRect, toWorld, type Frame } from '../../src/world/frame';
import { Rng } from '../../src/core/rng';
import type { Rect } from '../../src/world/layout';
import { lakePlan } from '../../src/world/lakePlan';
import { streetPlan } from '../../src/world/streetPlan';

const W = new StaticWorld(undefined, lakePlan());
const L = W.layout;
const { walk } = W;
/** The places that have ways, with two ends at least on the pavements. */
const USES: SquareUse[] = ['plaza', 'lane', 'hall', 'market', 'sand', 'boats'];

describe('the ways off the street', () => {
  it('cross every place that has people, and lead to the pavements at two ends at least', () => {
    for (const use of USES) {
      const nodes = [...walk.squareNodes].filter(([, u]) => u === use).map(([id]) => id);
      const feet = new Set(nodes.flatMap((id) => walk.nodes[id]!.edges.map((e) => e.to)).filter((id) => !walk.squareNodes.has(id)));
      expect(feet.size, use).toBeGreaterThanOrEqual(2);
      // All of one piece.
      const reached = new Set([nodes[0]!]);
      for (const id of reached) for (const e of walk.nodes[id]!.edges) if (walk.squareNodes.get(e.to) === use) reached.add(e.to);
      if (use !== 'lane' && use !== 'plaza' && use !== 'hall') expect(reached.size, use).toBe(nodes.length);
      else expect(reached.size, use).toBeGreaterThan(nodes.length * 0.9);
    }
  });

  it('are free to walk, dry, level and off the road', () => {
    const bad = new Set<string>();
    for (const [a, b] of walk.walkEdges) {
      const use = walk.squareNodes.get(a) ?? walk.squareNodes.get(b);
      if (!use) continue;
      const [p, q] = [walk.nodes[a]!, walk.nodes[b]!];
      const n = Math.ceil(Math.hypot(q.x - p.x, q.z - p.z) / 0.4);
      for (let k = 0; k <= n; k++) {
        const [x, z] = [p.x + ((q.x - p.x) * k) / n, p.z + ((q.z - p.z) * k) / n];
        const what = !W.isFree(x, z, 0.36) ? 'solid' : W.isOnRoad(x, z) ? 'road' : W.waterDepth(x, z) > -0.2 ? 'wet' : '';
        if (what) bad.add(`${use}: ${what} at (${x.toFixed(1)}, ${z.toFixed(1)})`);
      }
    }
    expect([...bad]).toEqual([]);
  });

  it('have places to stop at and to sit on that nothing stands in', () => {
    expect(squareStops(L).filter((s) => !W.isFree(s.x, s.z, 0.36)).map((s) => `${s.use} ${s.act} (${s.x.toFixed(1)}, ${s.z.toFixed(1)})`)).toEqual([]);
    const seats = stoneSeats(L);
    expect(seats.length).toBeGreaterThan(20);
    for (const s of seats) expect(W.isFree(s.x, s.z, 0.2)).toBe(false);
  });

  it('are not there on a plan without such places: the grid and the Bend keep their walks', () => {
    for (const plan of [GRID_PLAN, streetPlan()]) {
      const l = new StaticWorld(undefined, plan).layout;
      expect([squareWays(l).length, squareStops(l).length, stoneSeats(l).length]).toEqual([0, 0, 0]);
    }
  });
});

describe('the people on them', () => {
  const hall = L.sights.find((s) => s.id === 'hall')!.frame;
  const d = L.distillery!;
  const PLAZA: Rect = { minX: -33, maxX: 33, minZ: 3, maxZ: 48 };

  /** Who is in `r` of f's plan, on average over the last half of 40 s, for a player at `at` of it who looks towards `to`: all of them, and those standing or sitting. */
  const crowd = (f: Frame, r: Rect, at: [number, number], to: [number, number], hour: number, rain = 0) => {
    const [p, q] = [toWorld(f, ...at), toWorld(f, ...to)];
    const l = Math.hypot(q.x - p.x, q.z - p.z);
    const sim = new Sim({ world: W, seed: 4, startHour: hour, streetCrime: true });
    sim.clock.rate = 0;
    sim.weather.setFields({ rain, wet: rain });
    const input = { ...neutralInput(), aimDir: { x: (q.x - p.x) / l, y: 0, z: (q.z - p.z) / l }, aimOrigin: { x: p.x, y: W.groundHeight(p.x, p.z) + 2, z: p.z } };
    const step = () => {
      Object.assign(sim.player.pos, { x: p.x, z: p.z });
      sim.update(1 / 60, input);
    };
    Object.assign(sim.player.pos, { x: p.x, y: W.groundHeight(p.x, p.z), z: p.z });
    step();
    sim.populate();
    const seen = { all: 0, still: 0, most: 0 };
    const acts = new Set<string>();
    for (let k = 1; k <= 2400; k++) {
      step();
      if (k <= 1200 || k % 60) continue;
      const peds = sim.characters.filter((c) => !c.removed && c.owner === 'ped' && !c.vehicle);
      const here = peds.filter((c) => inPlanRect(f, r, c.pos.x, c.pos.z));
      seen.all += here.length / 20;
      seen.still += here.filter((c) => c.moveSpeed < 0.4).length / 20;
      seen.most = Math.max(seen.most, peds.length);
      for (const c of here) acts.add(c.act !== 'none' ? c.act : c.sit > 0.9 ? 'sits' : c.brain!.mode);
    }
    return { ...seen, acts };
  };
  const plaza = (hour: number, rain = 0) => crowd(hall, PLAZA, [12, 44], [-3, 0], hour, rain);
  const mid = (d.lane.minX + d.lane.maxX) / 2;
  const lane = (hour: number, rain = 0) => crowd(d.frame, d.lane, [mid, d.lane.minZ + 4], [mid, d.lane.maxZ], hour, rain);

  it('stand, sit and take pictures on the square before the city hall by day and in the evening, few in the rain', () => {
    const day = plaza(12.5);
    expect(day.all).toBeGreaterThan(7);
    expect(day.all).toBeLessThan(25);
    expect(day.still).toBeGreaterThan(3);
    expect(day.most).toBeLessThanOrEqual(64);
    for (const act of ['chat', 'sits', 'film']) expect([...day.acts]).toContain(act);
    expect(plaza(20.5).all).toBeGreaterThan(5);
    expect(plaza(12.5, 1).all).toBeLessThan(day.all * 0.6);
    expect(plaza(4).all).toBeLessThan(day.all * 0.5);
  });

  it('fill the distillery\'s lane at noon and in the evening, not in the morning or the rain', () => {
    const evening = lane(20.5).all;
    expect(evening).toBeGreaterThan(8);
    expect(lane(12.5).all).toBeGreaterThan(6);
    expect(lane(12.5, 1).all).toBeLessThan(evening * 0.6);
    expect(lane(7).all).toBeLessThan(evening * 0.5);
  });

  it('are nobody\'s fare, parcel or casualty: those wait along the streets', () => {
    const rng = new Rng(3);
    for (const p of [toWorld(hall, 0, 30), toWorld(d.frame, mid, 330)]) {
      for (let k = 0; k < 300; k++) {
        const at = walk.randomPointNear(rng, p.x, p.z, 0, 120)!;
        expect(inPlanRect(hall, PLAZA, at.x, at.z) || inPlanRect(d.frame, d.lane, at.x, at.z)).toBe(false);
      }
    }
  });
});
