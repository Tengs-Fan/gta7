// The wedges of the bent blocks drawn (world/wedges.ts lays them out, and their trees are props): beds between granite
// kerbs with a clipped hedge at the back, the house rows' hedges along the pavement, and bicycles on hoops in the ways
// through. All of it goes into the parks' plants and the promenade's things, so it adds no kind of draw.

import { Rng } from '../../core/rng';
import { CURB_H } from '../../world/constants';
import { toWorld } from '../../world/frame';
import { gardenOf } from '../../world/gables';
import type { CityLayout } from '../../world/layout';
import { BED_KERB, STEP, wedgesOf, type WedgeBed, type WedgeRack } from '../../world/wedges';
import { GeoBuilder, scaleRgb, type RGB } from '../geo';
import type { V } from '../setPieceModels';
import { STREET_SIGHT, type FlowerBeds } from './flowerBeds';
import type { LodBatch } from './kitLod';
import { drawPlots } from './courts';
import { bar, bicycle, BIKES, ROWS } from './promenade';

const GRANITE: RGB = [0.3, 0.29, 0.27];
const SOIL: RGB = [0.05, 0.036, 0.026];
/** The leaves among the flowers, seen from afar. */
const GREEN: RGB = [0.06, 0.11, 0.03];
const STEEL: RGB = [0.4, 0.41, 0.42];
const UV = [0, 0, 1, 0, 1, 1, 0, 1];
/** Half a kerb's width, the soil over the pavement, and how far in from the back kerb the hedge stands (m). */
const HALF = 0.08;
const SOIL_H = 0.14;
const HEDGE_IN = 0.28;
/** Pieces of hedge are this many steps of the line long, about the model's own length. */
const PIECE = 3;
/** A house's hedge against a bed's. */
const HOUSE_HEDGE = 2.1;

type P = readonly [number, number];

/** A closed kerb along `ring`, its corners mitred. */
function kerb(g: GeoBuilder, ring: readonly P[], c: RGB): void {
  const n = ring.length;
  const [y0, y1] = [CURB_H - 0.02, CURB_H + BED_KERB];
  const side = ring.map((p, i) => {
    const [a, b] = [ring[(i + n - 1) % n]!, ring[(i + 1) % n]!];
    const [la, lb] = [Math.hypot(p[0] - a[0], p[1] - a[1]), Math.hypot(b[0] - p[0], b[1] - p[1])];
    const [ax, az, bx, bz] = [(p[0] - a[0]) / la, (p[1] - a[1]) / la, (b[0] - p[0]) / lb, (b[1] - p[1]) / lb];
    // Half way between the two edges' normals, longer where they part, but not into a spike at a bed's thin end.
    const [mx, mz] = [-(az + bz), ax + bx];
    const l = Math.max(1e-6, Math.hypot(mx, mz));
    const k = Math.min(1.8, 2 / l) * HALF;
    return [(mx / l) * k, (mz / l) * k] as const;
  });
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    const [p, q, o, r] = [ring[i]!, ring[j]!, side[i]!, side[j]!];
    g.wall(p[0] + o[0], p[1] + o[1], q[0] + r[0], q[1] + r[1], y0, y1, { kind: 'world', scale: 1 }, c);
    g.wall(q[0] - r[0], q[1] - r[1], p[0] - o[0], p[1] - o[1], y0, y1, { kind: 'world', scale: 1 }, c);
    g.quad(p[0] + o[0], y1, p[1] + o[1], q[0] + r[0], y1, q[1] + r[1], q[0] - r[0], y1, q[1] - r[1], p[0] - o[0], y1, p[1] - o[1], UV, c);
  }
}

function drawBed(bed: WedgeBed, trees: ReadonlyArray<{ x: number; z: number }>, beds: FlowerBeds, things: LodBatch): void {
  const { line } = bed;
  const rng = new Rng(bed.seed);
  const front = line.map((q): P => [q.x, q.z]);
  const back = line.map((q): P => [q.x + q.nx * q.deep, q.z + q.nz * q.deep]);
  const mid = line[line.length >> 1]!;
  things.open(mid.x, mid.z);
  const granite = scaleRgb(GRANITE, rng.range(0.9, 1.1));
  // Its corners and every fourth spot between them: the line bends by a hand's breadth at most from one to the next.
  const some = <T>(l: readonly T[]) => l.filter((_, i) => i % 4 === 0 || i === l.length - 1);
  // Clockwise seen from above, so that its outer side is the pavement's.
  const [f, b] = [some(front), some(back)];
  const ring = [...b, ...[...f].reverse()];
  const y = CURB_H + SOIL_H;
  for (const g of [things.near, things.far]) {
    kerb(g, ring, granite);
    for (let i = 0; i + 1 < f.length; i++) g.quad(b[i]![0], y, b[i]![1], b[i + 1]![0], y, b[i + 1]![1], f[i + 1]![0], y, f[i + 1]![1], f[i]![0], y, f[i]![1], UV, SOIL);
  }
  // The hedge at the back, to be seen as far as the parks' plants.
  beds.open();
  for (let i = 0; i + 1 < line.length; i += PIECE) {
    const j = Math.min(line.length - 1, i + PIECE);
    const [p, q] = [line[i]!, line[j]!];
    beds.hedgeBetween(p.x + p.nx * (p.deep - HEDGE_IN), p.z + p.nz * (p.deep - HEDGE_IN), q.x + q.nx * (q.deep - HEDGE_IN), q.z + q.nz * (q.deep - HEDGE_IN), y - 0.02);
  }
  // Two kinds of flower before it, the low one to the street.
  const scheme = ROWS[bed.seed % ROWS.length]!;
  const apart = 0.42;
  const long = (line.length - 1) * STEP;
  beds.open(STREET_SIGHT);
  for (let a = 0.3; a < long - 0.2; a += apart) {
    const q = line[Math.round(a / STEP)]!;
    const off = a - Math.round(a / STEP) * STEP;
    for (let d = 0.28; d < q.deep - 2 * HEDGE_IN; d += apart) {
      const [s, e] = [off + rng.range(-0.08, 0.08), d + rng.range(-0.08, 0.08)];
      const [x, z] = [q.x + q.nz * s + q.nx * e, q.z - q.nx * s + q.nz * e];
      if (rng.chance(0.08) || trees.some((t) => Math.hypot(t.x - x, t.z - z) < 0.55)) continue;
      beds.plant(x, y - 0.02, z, scheme[d < 0.75 ? 0 : 1]!, rng);
    }
  }
  // Past their sight a low cover: patches a metre long, each with more or fewer flowers among the leaves; the petals hide about a fifth of a bed.
  const mean = scheme.map((p) => [0, 1, 2].map((k) => p.petals.reduce((sum, c) => sum + c[k]!, 0) / p.petals.length));
  beds.cover((g) => {
    const at = (q: WedgeBed['line'][number], d: number): P => [q.x + q.nx * d, q.z + q.nz * d];
    for (let i = 0; i + 1 < line.length; i += 2) {
      const [p, q] = [line[i]!, line[Math.min(line.length - 1, i + 2)]!];
      const depth = Math.min(p.deep, q.deep) - 2 * HEDGE_IN + 0.1;
      let low = y;
      for (const [row, d0, d1] of [[0, 0.14, Math.min(0.72, depth)], [1, 0.72, depth]] as const) {
        if (d1 - d0 < 0.1) continue;
        const [petals, light] = [rng.range(0.08, 0.3), rng.range(0.8, 1.2)];
        const c = [0, 1, 2].map((k) => (petals * mean[row]![k]! + (0.8 - petals) * GREEN[k]! + 0.2 * SOIL[k]!) * light) as unknown as RGB;
        const top = y + scheme[row]!.high * rng.range(0.65, 0.85);
        const [a0, a1, b0, b1] = [at(p, d0), at(p, d1), at(q, d0), at(q, d1)];
        g.quad(a1[0], top, a1[1], b1[0], top, b1[1], b0[0], top, b0[1], a0[0], top, a0[1], UV, c);
        const side = scaleRgb(c, 0.6);
        if (top > low) g.wall(b0[0], b0[1], a0[0], a0[1], low, top, { kind: 'world', scale: 1 }, side);
        if (i === 0) g.wall(a0[0], a0[1], a1[0], a1[1], y, top, { kind: 'world', scale: 1 }, side);
        if (i + 2 >= line.length - 1) g.wall(b1[0], b1[1], b0[0], b0[1], y, top, { kind: 'world', scale: 1 }, side);
        low = top;
      }
    }
  });
}

function drawRack(r: WedgeRack, things: LodBatch): void {
  const rng = new Rng(r.seed);
  const [s, c] = [Math.sin(r.rot), Math.cos(r.rot)];
  things.open(r.x, r.z);
  for (let k = 0; k < r.hoops; k++) {
    const at = (a: number, y: number, d: number): V => {
      const q = a + (k - (r.hoops - 1) / 2) * 1.1;
      return [r.x + c * q + s * d, CURB_H + y, r.z - s * q + c * d];
    };
    const pts = [at(0, 0, -0.38), at(0, 0.72, -0.38), at(0, 0.8, -0.28), at(0, 0.8, 0.28), at(0, 0.72, 0.38), at(0, 0, 0.38)];
    for (const g of [things.near, things.far]) for (let q = 1; q < pts.length; q++) bar(g, pts[q - 1]!, pts[q]!, 0.024, STEEL, g === things.near ? 6 : 3);
    if (rng.chance(0.7)) bicycle(things.near, (a, y, d) => at(a + 0.12, y, d + 0.1), rng.pick(BIKES));
  }
}

export function dressWedges(layout: CityLayout, beds: FlowerBeds, things: LodBatch): void {
  const w = wedgesOf(layout);
  for (const bed of w.beds) drawBed(bed, w.trees, beds, things);
  for (const line of w.hedges) {
    beds.open();
    for (let i = 0; i + 1 < line.length; i += PIECE) {
      const [p, q] = [line[i]!, line[Math.min(line.length - 1, i + PIECE)]!];
      beds.hedgeBetween(p.x, p.z, q.x, q.z, CURB_H - 0.02, HOUSE_HEDGE);
    }
  }
  for (const r of w.racks) drawRack(r, things);
  drawPlots(w.courts, beds, things);
  // A bicycle left in a front garden (world/gables.ts).
  for (const b of layout.buildings) {
    const bike = gardenOf(b)?.bike;
    if (!bike) continue;
    const p = toWorld(b.frame, bike.x, bike.z);
    const rot = bike.rot + b.frame.rot;
    const [s, c] = [Math.sin(rot), Math.cos(rot)];
    things.open(p.x, p.z);
    bicycle(things.near, (a, y, d) => [p.x + c * a + s * d, CURB_H + y, p.z - s * a + c * d], BIKES[b.id % BIKES.length]!);
  }
}
