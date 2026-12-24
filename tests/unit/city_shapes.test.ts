// The ground drawn from shapes (render/city/shapes.ts, flats.ts, ground.ts): curves and their offsets, a block of five
// sides with a bent one and rounded corners, its paving, its wedge of lawn, and a junction where a bent street meets a
// straight one at a slant.

import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { Flats } from '../../src/render/city/flats';
import { layWedge, paveKerb } from '../../src/render/city/ground';
import { armAt, courseAt, Curve, inRing, inset, junctionPad, KerbLine, ringArea2, streetArms, streetAt, streetCurve, type P } from '../../src/render/city/shapes';
import { decodeKerb, SLAB } from '../../src/render/city/surfaces';
import { KERBSTONE_W, onWedge, wedgesOf } from '../../src/render/city/verges';
import { CURB_H, SIDEWALK_W } from '../../src/world/constants';
import { frameAt, toWorld } from '../../src/world/frame';
import type { Block, CityLayout, GroundPatch } from '../../src/world/layout';
import type { Street } from '../../src/world/streets';
import { world } from './helpers';

/** An arc of radius r about (cx, cz) from angle a0 to a1, a point every 5 m or so. */
const arc = (cx: number, cz: number, r: number, a0: number, a1: number, step = 5): number[] => {
  const n = Math.max(2, Math.ceil((Math.abs(a1 - a0) * r) / step));
  return Array.from({ length: n + 1 }, (_, i) => [cx + Math.cos(a0 + ((a1 - a0) * i) / n) * r, cz + Math.sin(a0 + ((a1 - a0) * i) / n) * r]).flat();
};

/** Rounds every corner of a clockwise ring with an arc of radius r. */
function rounded(ring: ReadonlyArray<readonly [number, number]>, r: number): number[] {
  return ring.flatMap(([x, z], i) => {
    const [ax, az] = ring[(i + ring.length - 1) % ring.length]!;
    const [bx, bz] = ring[(i + 1) % ring.length]!;
    const u = [(x - ax) / Math.hypot(x - ax, z - az), (z - az) / Math.hypot(x - ax, z - az)] as const;
    const v = [(bx - x) / Math.hypot(bx - x, bz - z), (bz - z) / Math.hypot(bx - x, bz - z)] as const;
    const turn = Math.atan2(u[0] * v[1] - u[1] * v[0], u[0] * v[0] + u[1] * v[1]);
    if (Math.abs(turn) < 0.3) return [x, z];
    const t = r * Math.tan(turn / 2);
    const c = [x - u[0] * t - u[1] * r, z - u[1] * t + u[0] * r] as const;
    const from = Math.atan2(-u[0], u[1]);
    return arc(c[0], c[1], r, from, from + turn, 0.8);
  });
}

// Five sides, clockwise from above: along the north a wide arc, a slanting east, two sides to the south, the west.
const NORTH: Array<[number, number]> = [];
for (let k = 0; k <= 16; k++) NORTH.push([-50 + (100 * k) / 16, -40 - 12 * (1 - ((k - 8) / 8) ** 2)]);
const FIVE = Float64Array.from(rounded([...NORTH, [62, 20], [10, 48], [-46, 38]], 3));

const areaOf = (g: THREE.BufferGeometry): number => {
  const p = g.getAttribute('position');
  const ix = g.index!;
  let a = 0;
  for (let i = 0; i < ix.count; i += 3) {
    const [u, v, w] = [ix.getX(i), ix.getX(i + 1), ix.getX(i + 2)];
    // Positive facing up.
    a += ((p.getZ(v) - p.getZ(u)) * (p.getX(w) - p.getX(u)) - (p.getX(v) - p.getX(u)) * (p.getZ(w) - p.getZ(u))) / 2;
  }
  return a;
};

describe('a curve', () => {
  const c = new Curve(Float64Array.from(arc(0, 0, 60, -Math.PI / 2, 0)));

  it('runs by its length, and beside itself at an even distance', () => {
    expect(c.length).toBeCloseTo((60 * Math.PI) / 2, 0);
    for (let s = 0; s <= c.length; s += 3.7) {
      // Clockwise about the origin from the north: the origin is on its right.
      expect(Math.hypot(c.at(s, 8).x, c.at(s, 8).z)).toBeCloseTo(52, 0);
      expect(Math.hypot(c.at(s, -8).x, c.at(s, -8).z)).toBeCloseTo(68, 0);
    }
  });

  it('finds the place nearest a point', () => {
    for (const s of [0, 10, 44.4, c.length]) for (const d of [-5, 5]) {
      const p = c.at(s, d);
      const n = c.near(p.x, p.z);
      expect(Math.abs(n.s - s)).toBeLessThan(0.4);
      expect(n.right).toBeCloseTo(d, 1);
    }
  });

  it('lists its own points between two places, over its end if it is closed', () => {
    const sq = new Curve(Float64Array.of(0, 0, 10, 0, 10, 10, 0, 10), true);
    expect(sq.stations(5, 25)).toEqual([5, 10, 20, 25]);
    expect(sq.stations(35, 52)).toEqual([35, 40, 50, 52]);
    expect(sq.at(45)).toEqual({ x: 5, z: 0 });
  });
});

describe('a block of five sides', () => {
  const line = new KerbLine(FIVE);

  it('has five corners, its bent side none of its own', () => {
    expect(line.corners).toHaveLength(5);
    for (const c of line.corners) expect(c.tangent).toBeGreaterThan(0.3);
  });

  it("closes its rounded corners up on the pavement's inner side, which stays SIDEWALK_W in", () => {
    const { inner } = line;
    expect(ringArea2(inner)).toBeGreaterThan(0);
    const seen = new Set<string>();
    for (let i = 0; i < inner.length; i += 2) {
      const p = { x: inner[i]!, z: inner[i + 1]! };
      seen.add(`${p.x.toFixed(3)},${p.z.toFixed(3)}`);
      expect(inRing(FIVE, p.x, p.z)).toBe(true);
      expect(line.near(p.x, p.z).right).toBeGreaterThan(SIDEWALK_W - 0.01);
      expect(line.near(p.x, p.z).right).toBeLessThan(SIDEWALK_W + 1.8);
    }
    // Each arc has become one point.
    expect(seen.size).toBeLessThan(inner.length / 2 - 10);
    // A corner's own arc wider than the pavement stays an arc.
    const wide = Float64Array.from(rounded([[0, 0], [60, 0], [60, 60], [0, 60]], 9));
    expect(new Set(Array.from({ length: wide.length / 2 }, (_, i) => inset(wide, SIDEWALK_W)[2 * i]!.toFixed(3))).size).toBeGreaterThan(20);
  });

  it('is paved all round, facing up, without a gap or an overlap', () => {
    const walk = new Flats(2.6);
    paveKerb(walk, line, CURB_H, true, 3);
    const g = walk.build();
    expect(areaOf(g)).toBeCloseTo((ringArea2(FIVE) - ringArea2(line.inner)) / 2, 2);
    const a = g.getAttribute('aGround');
    const pos = g.getAttribute('position');
    for (let i = 0; i < a.count; i++) {
      const at = line.near(pos.getX(i), pos.getZ(i));
      // A vertex is as far in as its own piece of the kerb says; at a closed-up corner another piece may be nearer.
      expect(a.getX(i)).toBeGreaterThan(-1e-3);
      expect(a.getX(i)).toBeLessThan(SIDEWALK_W + 1.8);
      if (at.right < 0.01) expect(a.getX(i)).toBeCloseTo(0, 3);
      expect(decodeKerb(a.getW(i))).toMatchObject({ walled: true, pad: false });
      expect(Math.floor(decodeKerb(a.getW(i)).seed / 8)).toBe(3);
    }
  });

  it("counts its slabs from the corners, so two legs' joints meet there", () => {
    const sharp = new KerbLine(Float64Array.of(0, 0, 40, 0, 40, 30, 0, 30));
    const courses = sharp.courses();
    expect(courses).toHaveLength(8);
    // On the mitre of the corner (40, 0) the course into it and the one out of it have each other's coordinates.
    const [into, out] = [courses.find((c) => c.into && c.corner.x === 40 && c.corner.z === 0)!, courses.find((c) => !c.into && c.corner.x === 40 && c.corner.z === 0)!];
    expect(into.seed).toBe(out.seed);
    for (const d of [KERBSTONE_W, KERBSTONE_W + SLAB, SIDEWALK_W]) {
      const p = { x: 40 - d, z: d };
      const [a, b] = [courseAt(into, 40, p.x, p.z, d), courseAt(out, 40, p.x, p.z, d)];
      expect(a.u).toBeCloseTo(b.v, 9);
      expect(a.v).toBeCloseTo(b.u, 9);
      expect(a.u).toBeCloseTo(d, 9);
    }
    // Along a leg they count by the kerb.
    expect(courseAt(out, 47, 40, 7, 0)).toEqual({ u: 7, v: 0 });
  });

  it('is filled between its pavement and a turned lot with ground of its own kind', () => {
    const lot = { minX: 100, minZ: 100, maxX: 170, maxZ: 145 };
    const frame = frameAt(135, 122.5, 2, 0, -0.18);
    const block = { id: 0, outline: FIVE, frame, lot, rect: lot } as unknown as Block;
    for (const [x, z] of [[lot.minX, lot.minZ], [lot.maxX, lot.minZ], [lot.maxX, lot.maxZ], [lot.minX, lot.maxZ]] as const) {
      const p = toWorld(frame, x, z);
      expect(inRing(line.inner, p.x, p.z), `${p.x},${p.z}`).toBe(true);
    }
    const ground = [{ frame, rect: { ...lot, maxX: 110 }, kind: 'parking' }, { frame, rect: { ...lot, minX: 110 }, kind: 'yard' }] as GroundPatch[];
    const [w] = wedgesOf({ blocks: [block], ground, buildings: [], garages: [], attractions: [], sights: [], plan: {} } as unknown as CityLayout);
    expect(w!.kind).toBe('yard');
    const f = new Flats(3);
    layWedge(f, w!, () => [1e5, 1e5, 1e5, 1e5], CURB_H);
    const g = f.build();
    const flat = new THREE.BufferGeometry().copy(g);
    // The fill alone, below the lip that hangs over the paving.
    const pos = g.getAttribute('position');
    flat.setIndex(Array.from(g.index!.array).filter((_, i, all) => pos.getY(all[i - (i % 3)]!) < CURB_H + 0.005));
    expect(areaOf(flat)).toBeCloseTo(ringArea2(line.inner) / 2 - 70 * 45, 1);
    expect(onWedge(w!, toWorld(frame, 135, 120).x, toWorld(frame, 135, 120).z)).toBe(false);
    const lawn = g.getAttribute('aGround');
    let lip = 0;
    for (let i = 0; i < lawn.count; i++) if (lawn.getX(i) < 0) lip++;
    expect(lip).toBeGreaterThan(20);
  });
});

describe('a junction where a bent street meets a straight one at a slant', () => {
  // Junction 0 west, 1 in the middle, 2 east on a straight avenue; a street comes in from the south on a curve.
  const h = { vertical: false, width: 16, lanes: 2 };
  const v = { vertical: true, width: 10, lanes: 1 };
  const st = (id: number, a: number, b: number, line: typeof h, pts: number[], trimA: number, trimB: number) => ({ id, a, b, line, width: line.width, pts: Float64Array.from(pts), trimA, trimB }) as unknown as Street;
  const bent = arc(70, 0, 70, Math.PI, Math.PI - 0.9);
  const streets = [st(0, 0, 1, h, [-90, 12, 0, 0], 0, 8), st(1, 1, 2, h, [0, 0, 90, -12], 7, 0), st(2, 1, 3, v, bent, 10, 0)];
  const layout = { n: 1, streets } as unknown as CityLayout;
  const arms = streetArms(layout)[1]!;

  it('has the arms its streets give it', () => {
    expect(arms.map((a) => a?.street.id ?? null)).toEqual([null, 1, 2, 0]);
    expect(arms[3]!.start).toBe(false);
    expect(armAt(arms[1]!, 20, 0).x).toBeCloseTo(19.83, 1);
    expect(armAt(arms[3]!, 20, 0).x).toBeCloseTo(-19.83, 1);
    // Across is to the south of the avenue, whichever arm, and to the east of the street.
    expect(armAt(arms[1]!, 20, 5).z).toBeGreaterThan(armAt(arms[1]!, 20, 0).z);
    expect(armAt(arms[3]!, 20, 5).z).toBeGreaterThan(armAt(arms[3]!, 20, 0).z);
    expect(armAt(arms[2]!, 20, 5).x).toBeGreaterThan(armAt(arms[2]!, 20, 0).x);
  });

  it('is a clockwise pad that meets the end of every arm', () => {
    const pad = junctionPad(arms);
    expect(ringArea2(pad.flatMap((p) => [p.x, p.z]))).toBeGreaterThan(0);
    const has = (p: P) => pad.some((q) => Math.hypot(q.x - p.x, q.z - p.z) < 0.02);
    for (const a of arms) if (a) for (const side of [-1, 1]) expect(has(armAt(a, a.trim, side * a.half))).toBe(true);
  });

  it("the bent street's kerbs keep its width all along", () => {
    const c = streetCurve(streets[2]!);
    for (let s = 0; s < c.length; s += 4) {
      const [e, w] = [streetAt(streets[2]!, s, 5), streetAt(streets[2]!, s, -5)];
      expect(Math.hypot(e.x - w.x, e.z - w.z)).toBeCloseTo(10, 0);
      expect(e.x).toBeGreaterThan(w.x);
    }
  });
});

describe('the plain grid', () => {
  it("draws every junction as the box of its roads' widths", () => {
    const { layout, roads } = world();
    const arms = streetArms(layout);
    let corners = 0;
    for (const n of roads.live) {
      if (n.id >= roads.gridNodeCount) continue;
      const pad = junctionPad(arms[n.id]!);
      for (const p of pad) {
        expect(Math.abs(p.x - n.x), `${n.i},${n.j}`).toBeCloseTo(n.halfX, 6);
        expect(Math.abs(p.z - n.z), `${n.i},${n.j}`).toBeCloseTo(n.halfZ, 6);
        expect(p.u).toBe(Math.sign(p.x - n.x));
        expect(p.v).toBe(Math.sign(p.z - n.z));
        corners++;
      }
      expect(pad, `${n.i},${n.j}`).toHaveLength(4);
    }
    expect(corners).toBeGreaterThan(300);
  });

  it('leaves no wedge in any block', () => {
    expect(wedgesOf(world().layout)).toHaveLength(0);
  });
});
