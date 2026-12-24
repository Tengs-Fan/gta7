// The streetcar's line on the Lakefront: rails, wires and the car itself all follow this one path.
import { describe, expect, it } from 'vitest';
import { lakePlan } from '../../src/world/lakePlan';
import { setStreetPlan } from '../../src/world/layout';
import { busStops, streetcarStops } from '../../src/world/busStops';
import { laneHeading, laneX, laneZ } from '../../src/world/roads';
import { StaticWorld } from '../../src/world/staticWorld';
import { GRID_PLAN } from '../../src/world/streets';
import { streetPlan } from '../../src/world/streetPlan';
import { streetcarLine, trackAt, trackNear } from '../../src/world/streetcar';

const on = (plan: Parameters<typeof setStreetPlan>[0]) => {
  setStreetPlan(plan);
  return new StaticWorld();
};

describe('the streetcar line', () => {
  it('runs on the Lakefront alone', () => {
    for (const plan of [GRID_PLAN, streetPlan()]) {
      const w = on(plan);
      expect(streetcarLine(w.roads)).toBeNull();
      expect(streetcarStops(w, busStops(w))).toBeNull();
    }
  });

  const w = on(lakePlan());
  const line = streetcarLine(w.roads)!;

  it('is two closed tracks no bend of which is tighter than 11 m, with no corner in them', () => {
    for (const t of line) {
      const n = t.cum.length - 1;
      expect(Math.hypot(t.pts[0]! - t.pts[2 * n]!, t.pts[1]! - t.pts[2 * n + 1]!)).toBeLessThan(1e-9);
      expect(t.length).toBeGreaterThan(2000);
      for (let k = 0; k < n; k++) {
        const way = (i: number) => [t.pts[2 * i + 2]! - t.pts[2 * i]!, t.pts[2 * i + 3]! - t.pts[2 * i + 1]!] as const;
        const [a, b] = [way((k + n - 1) % n), way(k)];
        const [la, lb] = [Math.hypot(...a), Math.hypot(...b)];
        const turn = Math.abs(Math.atan2(a[0] * b[1] - a[1] * b[0], a[0] * b[0] + a[1] * b[1]));
        expect(turn).toBeLessThan(0.05);
        if (turn > 0.005) {
          expect((la + lb) / 2 / turn, `radius at ${t.cum[k]}`).toBeGreaterThan(11);
          expect(lb).toBeLessThanOrEqual(0.5);
        }
      }
    }
  });

  it("follows the sim's inner lanes, piece by piece, all the way round", () => {
    for (const t of line) {
      expect(t.pieces[0]!.from).toBe(0);
      t.pieces.forEach((p, k) => {
        const next = t.pieces[(k + 1) % t.pieces.length]!;
        expect(p.to).toBeCloseTo(k + 1 < t.pieces.length ? next.from : t.length, 6);
        if (p.turn) {
          expect(p.turn.to).toBe(next.lane);
          return;
        }
        const { lane } = p;
        expect(lane!.index).toBe(0);
        expect(next.turn!.from).toBe(lane);
        for (let s = 0; s <= lane!.length; s += 3) {
          const [x, z] = [laneX(lane!, s), laneZ(lane!, s)];
          const near = trackNear(t, x, z);
          expect(near.d).toBeLessThan(0.15);
          const at = trackAt(t, near.s);
          expect(Math.abs(Math.sin(Math.atan2(at.dx, at.dz) - laneHeading(lane!, s)))).toBeLessThan(0.12);
          // (The first metre and the last are one.)
          const off = Math.abs(near.s - p.from - s);
          expect(Math.min(off, t.length - off)).toBeLessThan(1);
        }
      });
    }
  });

  it("adds no turn of its own to the lanes that cars drive", () => {
    const own = line.flatMap((t) => t.pieces.flatMap((p) => (p.turn && !p.turn.legal ? [p.turn] : [])));
    expect(own).toHaveLength(4);
    for (const turn of own) expect(turn.from.turns).not.toContain(turn);
  });

  it('calls at the bus stops along it, its own numbered after them', () => {
    const stops = busStops(w);
    const calls = streetcarStops(w, stops)!;
    for (const [k, list] of calls.entries()) {
      expect(list.length).toBeGreaterThanOrEqual(6);
      for (const c of list) {
        const at = trackAt(line[k]!, c.s);
        const p = stops[c.stop]!;
        // On its right, at the kerb.
        const right = (p.z - at.z) * at.dx - (p.x - at.x) * at.dz;
        expect(right).toBeGreaterThan(5);
        expect(right).toBeLessThan(9);
      }
    }
    expect(stops.length).toBeLessThanOrEqual(254);
  });
});
