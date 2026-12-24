// The city's street plan against the rules it is drawn by: a city that can be built from it, driven through at speed, and
// that does not fall back into squares.
import { describe, expect, it } from 'vitest';
import { GRID_N } from '../../src/world/constants';
import { generateCity } from '../../src/world/layout';
import { CANAL_LINE, streetPlan } from '../../src/world/streetPlan';
import { area, armsOf, bestRect, CANAL_W, crossings, inside, laneRun, readPlan, tightest, type P } from './plan_rules';

const plan = streetPlan();
const city = readPlan(plan);
const deg = (a: number, b: number) => (Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b))) * 180) / Math.PI;
const pairs = (f: Float64Array): P[] => Array.from({ length: f.length / 2 }, (_, k): P => [f[2 * k]!, f[2 * k + 1]!]);

describe('street plan', () => {
  it('leaves the two links to the county where they are', () => {
    const at = (i: number, j: number) => [plan.nodes[2 * (j * (GRID_N + 1) + i)], plan.nodes[2 * (j * (GRID_N + 1) + i) + 1]];
    expect(at(0, 2)).toEqual([-470, -268]);
    expect(at(0, 8)).toEqual([-470, 268]);
  });

  it('has no junction angle below 60 degrees', () => {
    const sharp: string[] = [];
    for (const n of city.nodes) {
      if (n.i === CANAL_LINE) continue;
      const arms = armsOf(n);
      for (const a of arms) for (const b of arms) if (a.dir < b.dir && deg(a.bearing, b.bearing) < 60) sharp.push(`${n.i},${n.j} ${a.dir}-${b.dir} ${deg(a.bearing, b.bearing).toFixed(1)}`);
    }
    expect(sharp).toEqual([]);
  });

  it('carries every street on through its junctions', () => {
    const kinks: string[] = [];
    for (const n of city.nodes) {
      const arms = armsOf(n);
      for (const [p, q] of [['N', 'S'], ['W', 'E']] as const) {
        const a = arms.find((x) => x.dir === p);
        const b = arms.find((x) => x.dir === q);
        if (!a || !b) continue;
        const turn = 180 - deg(a.bearing, b.bearing);
        if (turn > (a.street.width > 12 ? 14 : 22)) kinks.push(`${n.i},${n.j} ${p}-${q} ${turn.toFixed(1)}`);
      }
    }
    expect(kinks).toEqual([]);
  });

  it('bends avenues with 60 m or more and side streets with 25', () => {
    // A tenth is left to measuring an arc by its chords.
    const tight = city.streets.filter((s) => tightest(s.pts) < 0.9 * (s.width > 12 ? 60 : 25)).map((s) => `${s.key} ${tightest(s.pts).toFixed(1)}`);
    expect(tight).toEqual([]);
  });

  it('keeps junctions 45 m apart and every street 20 m of lanes', () => {
    const near: string[] = [];
    city.nodes.forEach((a, k) => {
      for (const b of city.nodes.slice(k + 1)) if (Math.hypot(a.x - b.x, a.z - b.z) < 45) near.push(`${a.i},${a.j} ${b.i},${b.j}`);
    });
    expect(near).toEqual([]);
    expect(city.streets.filter((s) => laneRun(s, city.nodes) < 20).map((s) => s.key)).toEqual([]);
  });

  it('has no street crossing another away from a junction', () => {
    const bad: string[] = [];
    city.streets.forEach((a, k) => {
      for (const b of city.streets.slice(k + 1)) {
        for (const x of crossings(a.pts, b.pts)) {
          if (![a.a, a.b].some((p) => Math.hypot(p[0] - x.x, p[1] - x.z) < 0.01)) bad.push(`${a.key} ${b.key}`);
        }
      }
    });
    expect(bad).toEqual([]);
  });

  it('gives no junction a single way out', () => {
    expect(city.nodes.filter((n) => armsOf(n).length < 2).map((n) => `${n.i},${n.j}`)).toEqual([]);
  });

  it('leaves every block room for a lot, and its blocks differ by far more than five times', () => {
    const cramped = city.blocks.filter((b) => {
      const r = bestRect(b.lot);
      return Math.min(r.w, r.d) < 22 || r.w * r.d < 1300;
    });
    expect(cramped.map((b) => `${b.bi},${b.bj}`)).toEqual([]);
    const sizes = city.blocks.map((b) => area(b.kerb)).sort((x, y) => x - y);
    expect(sizes[sizes.length - 1]! / sizes[0]!).toBeGreaterThan(12);
  });

  it('bridges the canal straight, and bends it no tighter than the monorail can follow', () => {
    const canal = pairs(plan.canal);
    expect(tightest(canal)).toBeGreaterThan(300);
    for (const n of city.nodes) {
      if (n.i !== CANAL_LINE) continue;
      const over = [...n.arms.W!.pts, ...n.arms.E!.pts].filter((p) => Math.hypot(p[0] - n.x, p[1] - n.z) < CANAL_W / 2 + 2);
      const a = over[0]!;
      const b = over[over.length - 1]!;
      const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
      for (const p of over) expect(Math.abs((b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0])) / l, `bridge ${n.j}`).toBeLessThan(0.5);
    }
  });

  it('has a coast that closes round the streets, clockwise, and lets the sea under the bridges only', () => {
    const [coast] = plan.coast;
    const land = pairs(coast!.pts);
    expect(coast!.edge.length).toBe(land.length);
    expect(area(land)).toBeGreaterThan(0);
    // It nowhere crosses itself.
    const ring = [...land, land[0]!];
    const own = crossings(ring, ring).filter((x) => Math.abs(x.s - x.t) > 1.001 && Math.abs(x.s - x.t) < land.length - 1.001);
    expect(own).toEqual([]);
    const wet: string[] = [];
    for (const s of city.streets) {
      if (s.bridge) continue;
      for (const p of s.pts) if (!inside(land, p[0], p[1])) wet.push(s.key);
    }
    expect([...new Set(wet)]).toEqual([]);
    for (const b of city.blocks) for (const p of b.kerb) expect(inside(land, p[0], p[1]), `block ${b.bi},${b.bj}`).toBe(true);
    // The west shore stays where the Sound begins: it comes out to there where the county's roads land, and no further.
    expect(Math.min(...land.map((p) => p[0]))).toBeCloseTo(-512.2, 6);
  });

  it('takes the land out round the beach, to the foot of its slope', () => {
    const { top, foot } = plan.beach;
    const [coast] = plan.coast;
    expect(foot.length).toBe(top.length);
    const sand = pairs(coast!.pts).filter((_, k) => coast!.edge[k] === 'beach');
    expect(sand).toEqual([[top[0], top[1]], ...pairs(foot)]);
    for (let k = 0; k < top.length; k += 2) {
      expect(foot[k + 1]).toBe(top[k + 1]);
      // 110 m wide along the middle, running out at both ends.
      const middle = Math.min(k, top.length - 2 - k) / top.length > 0.25;
      expect(foot[k]! - top[k]!).toBeGreaterThan(middle ? 100 : 12);
    }
  });

  it('gives the bank, the farm, the cemetery, the police and the north-west corner the room they need, and turns no block near 45 degrees', () => {
    const { blocks } = generateCity(undefined, streetPlan());
    const lot = (bi: number, bj: number) => blocks.find((b) => b.bi === bi && b.bj === bj)!.lot;
    for (const [bi, bj, w, d] of [[5, 3, 45, 44], [3, 0, 55, 75], [1, 1, 78, 74], [2, 4, 60, 40], [0, 1, 40, 60]] as const) {
      const r = lot(bi, bj);
      expect(r.maxX - r.minX, `width of ${bi},${bj}`).toBeGreaterThanOrEqual(w);
      expect(r.maxZ - r.minZ, `depth of ${bi},${bj}`).toBeGreaterThanOrEqual(d);
    }
    // At 45 a block's north side would become its west side.
    for (const b of blocks) expect(Math.abs(b.frame.rot * 180) / Math.PI, `${b.bi},${b.bj}`).toBeLessThan(40);
  });
});
