// The shortcuts a city is laid out and looked up by must give what the plain way gives, to the last bit: a tie at a
// vertex settled the other way would move a house.

import { describe, expect, it } from 'vitest';
import { within } from '../../src/core/math';
import { Rng } from '../../src/core/rng';
import { nearestOnLine, nearness, OutlineIndex, pointAt, pointsOn } from '../../src/world/outline';
import { StaticWorld } from '../../src/world/staticWorld';
import { streetPlan } from '../../src/world/streetPlan';
import { Taken } from '../../src/world/taken';

const L = new StaticWorld(undefined, streetPlan()).layout;
const rng = new Rng(11);

/** The nearest point of a line as it is defined: every piece measured, the first of equals kept. */
function plain(p: ArrayLike<number>, x: number, z: number, closed: boolean): { d: number; s: number } {
  let [best, at, s] = [Infinity, 0, 0];
  const n = p.length;
  for (let k = 0; k < (closed ? n : n - 2); k += 2) {
    const [ax, az] = [p[k]!, p[k + 1]!];
    const [ux, uz] = [p[(k + 2) % n]! - ax, p[(k + 3) % n]! - az];
    const l2 = ux * ux + uz * uz;
    const t = l2 > 0 ? Math.max(0, Math.min(1, ((x - ax) * ux + (z - az) * uz) / l2)) : 0;
    const d = Math.hypot(x - ax - ux * t, z - az - uz * t);
    if (d < best) [best, at] = [d, s + t * Math.sqrt(l2)];
    s += Math.sqrt(l2);
  }
  return { d: best, s: at };
}

/** A spot on a line's vertex, half way along a piece, near it or anywhere about. */
function about(p: ArrayLike<number>, k: number): [number, number] {
  const v = 2 * rng.int(0, p.length / 2 - 1);
  const w = (v + 2) % p.length;
  const f = k % 2 ? 0.5 : 0;
  const off = [0, 12, 600][k % 3]!;
  return [p[v]! + (p[w]! - p[v]!) * f + rng.range(-off, off), p[v + 1]! + (p[w + 1]! - p[v + 1]!) * f + rng.range(-off, off)];
}

describe('the shortcuts give what the plain way gives', () => {
  it('the nearest point of a line, and a point so far along one', () => {
    const lines = [...L.coast.map((c) => [c.pts, true] as const), ...L.streets.map((s) => [s.pts, false] as const), ...L.kerbs.map((k) => [k.back, false] as const), ...L.blocks.map((b) => [b.outline, true] as const)];
    let wrong = 0;
    for (const [p, closed] of lines) {
      const at = pointsOn(p);
      const near = nearness(p, closed);
      for (let k = 0; k < 120; k++) {
        const [x, z] = about(p, k);
        const [a, b] = [plain(p, x, z, closed), nearestOnLine(p, x, z, closed)];
        if (a.d !== b.d || a.s !== b.s) wrong++;
        // (Just as far as it is off, a hair more, and anything.)
        for (const r of [a.d, a.d * (1 + 1e-15) + 1e-300, rng.range(-1, 60)]) if (near(x, z, r) !== a.d < r) wrong++;
        const s = rng.range(-10, 400);
        const [c, d] = [pointAt(p, s), at(s)];
        if (c.x !== d.x || c.z !== d.z || c.dx !== d.dx || c.dz !== d.dz) wrong++;
      }
    }
    expect(wrong).toBe(0);
  });

  it('whether a place lies in an outline', () => {
    for (const loops of [L.coast.map((c) => c.pts), L.blocks.map((b) => b.outline), L.shape!.faces.map((f) => f.pts)]) {
      const [a, b] = [new OutlineIndex(loops), new OutlineIndex(loops, true)];
      let [wrong, inside] = [0, 0];
      for (let k = 0; k < 60_000; k++) {
        const [x, z] = about(loops[k % loops.length]!, k);
        if (a.contains(x, z)) inside++;
        if (a.contains(x, z) !== b.contains(x, z)) wrong++;
      }
      expect(wrong).toBe(0);
      expect(inside).toBeGreaterThan(5000);
    }
  });

  it('whether something is within a distance, and whether a place is taken', () => {
    let wrong = 0;
    for (let k = 0; k < 100_000; k++) {
      const [r, a] = [rng.range(-1, 30), rng.range(0, 7)];
      const d = k % 2 ? r : rng.range(0, 40);
      const [x, z] = [Math.cos(a) * d, Math.sin(a) * d];
      if (within(x, z, r) !== Math.hypot(x, z) < r) wrong++;
    }
    const spots = L.props.slice(0, 1500).map((p, k) => [p.x, p.z, [0.9, 2.2, 4.4, 9][k % 4]!] as const);
    const taken = new Taken(spots);
    for (let k = 0; k < 20_000; k++) {
      const [x, z] = [spots[k % spots.length]![0] + rng.range(-12, 12), spots[k % spots.length]![1] + rng.range(-12, 12)];
      const by = [-1, 0, 0.6, 3][k % 4]!;
      if (taken.at(x, z, by) !== spots.some(([px, pz, r]) => Math.hypot(px - x, pz - z) < r + by)) wrong++;
    }
    expect(wrong).toBe(0);
  });
});
