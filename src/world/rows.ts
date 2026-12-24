// The parcels of a block with bent streets: rows along every side, each parcel turned to its street's way there with its
// front on the building line, a building's corner where two streets meet squarely, and yards and car parks inside them.
// Works on an outline and its sides alone; the generator (layout.ts) puts on each parcel what the district has.

import { makeContact, obbVsObb, type OBB } from '../core/collision';
import { Rng } from '../core/rng';
import type { FaceSide } from './cityShape';
import { SIDEWALK_W } from './constants';
import { frameAt, inPlanRect, localX, localZ, planRect, rectCentre, toWorld, type Frame, type PlanRect } from './frame';
import type { District, Rect, Side } from './layout';
import { insetLoop, lineCum, lineLength, nearestOnLine, offsetLine, OutlineIndex, pointAt, simplify } from './outline';
import type { PlanDrive } from './streets';

/** A piece of a block in a plan of its own. */
export interface Parcel {
  frame: Frame;
  /** In the plan; the side it is turned to lies on the pavement's inner edge. */
  rect: Rect;
  /** Its sides on a street, the one it is turned to first. */
  fronts: Side[];
  /** In a row along one street, on the corner of two, within the block, or the way in to a yard: paving. */
  kind: 'row' | 'corner' | 'inside' | 'paved';
  /** A yard that can be driven to from the street, by the way in. */
  way: boolean;
}

/** Widths along the street and depths of a district's parcels, and the narrowest with a front (m). */
interface Size { wide: readonly [number, number]; deep: readonly [number, number]; least: number }
/** The narrowest parcel with a front (m), but in a quarter of narrow houses. */
const NARROW = 9;
const SIZES: Record<District, Omit<Size, 'least'>> = {
  hillcrest: { wide: [12, 18], deep: [20, 26] },
  westside: { wide: [13, 20], deep: [17, 24] },
  midtown: { wide: [14, 24], deep: [16, 24] },
  southgate: { wide: [14, 24], deep: [16, 24] },
  beachfront: { wide: [16, 26], deep: [18, 26] },
  downtown: { wide: [24, 45], deep: [24, 34] },
  docks: { wide: [40, 80], deep: [26, 36] },
  park: { wide: [24, 45], deep: [24, 34] },
  country: { wide: [24, 45], deep: [24, 34] },
};

/** The parcels of the narrow gabled houses (gables.ts), and how wide the widest of them grows (m). */
const GABLED: Size = { wide: [5.7, 6.6], deep: [20, 23], least: 5.2 };
const GABLED_MOST = 8;
/** The building line's play (m): a front stands this far behind the pavement at the least and at the most. */
const FRONT = 0.03;
const PLAY = 0.5;
/** The widest gap (m) that the parcels beside it close by growing into it. */
const GROW = 9.5;
/** How far (m) a row's end may stand from the pavement and still be a front. */
const FLANK = 11;
/** The shallowest parcel with a front (m), and the least yard (m, m2). */
const SHALLOW = 10;
const YARD = 7;
const YARD_AREA = 90;
/** A yard longer than this is cut in two (m). */
const YARD_LONG = 38;
/** The way in's width, how far it goes on behind the row (m), and how much ground inside is worth one (m2). */
const WAY = 4;
const WAY_LONG = 6;
const WORTH = 250;
/** What is left beside a private drive and round its circle for a kerb and a hedge (m). */
const DRIVE_EDGE = 1.2;
/** The streets' angle at a corner building (rad). */
const SQUARE = [(75 * Math.PI) / 180, (105 * Math.PI) / 180] as const;
/** The turn (rad) from which two sides make a corner at all. */
const TURN = 0.35;
/** How far (m) a corner building's second front may draw back from its street, where the two do not meet squarely. */
const SLANT = 3;
/** How far (m) the building lines are looked for beyond the kerbs' roundings. */
const EXT = 14;

/** A line that fronts stand on, with the block on its right. */
class Line {
  readonly length: number;
  private readonly pts: Float64Array;
  private readonly cum: Float64Array;

  constructor(pts: Float64Array) {
    this.pts = pts;
    this.cum = lineCum(this.pts);
    this.length = this.cum[this.cum.length - 1]!;
  }

  /** As pointAt (outline.ts), without walking there. */
  at(s: number): { x: number; z: number; dx: number; dz: number } {
    const { pts, cum } = this;
    let [lo, hi] = [0, cum.length - 2];
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (cum[mid]! <= s) lo = mid;
      else hi = mid - 1;
    }
    const l = cum[lo + 1]! - cum[lo]!;
    const [ax, az] = [pts[lo * 2]!, pts[lo * 2 + 1]!];
    const [dx, dz] = [(pts[lo * 2 + 2]! - ax) / l, (pts[lo * 2 + 3]! - az) / l];
    return { x: ax + dx * (s - cum[lo]!), z: az + dz * (s - cum[lo]!), dx, dz };
  }

  /** Metres along it to its point nearest to (x, z). */
  nearest(x: number, z: number): number {
    return nearestOnLine(this.pts, x, z).s;
  }
}

/** A side's building line, run on straight for EXT m at both ends. */
function sideLine(s: FaceSide): Line {
  const p = offsetLine(s.pts, SIDEWALK_W);
  const [a, b] = [pointAt(p, -EXT), pointAt(p, lineLength(p) + EXT)];
  return new Line(Float64Array.from([a.x, a.z, ...p, b.x, b.z]));
}

/** The line round a drive that its houses stand on: in along one edge, about the circle and out along the other. */
function driveLine(d: PlanDrive): Line {
  const n = d.pts.length;
  const [cx, cz] = [d.pts[n - 2]!, d.pts[n - 1]!];
  const r = d.circle + DRIVE_EDGE;
  const edge = (side: number) => {
    const p = offsetLine(d.pts, side * (d.width / 2 + DRIVE_EDGE));
    const out: number[] = [];
    for (let k = 0; k < n && Math.hypot(p[k]! - cx, p[k + 1]! - cz) > r; k += 2) out.push(p[k]!, p[k + 1]!);
    return out;
  };
  const [right, left] = [edge(1), edge(-1)];
  const a0 = Math.atan2(right[right.length - 1]! - cz, right[right.length - 2]! - cx);
  let a1 = Math.atan2(left[left.length - 1]! - cz, left[left.length - 2]! - cx);
  // The land is on the right all the way, so the circle is walked against the clock.
  while (a1 > a0) a1 -= 2 * Math.PI;
  const pts = right;
  for (let k = 0; k <= 24; k++) pts.push(cx + Math.cos(a0 + ((a1 - a0) * k) / 24) * r, cz + Math.sin(a0 + ((a1 - a0) * k) / 24) * r);
  for (let k = left.length - 2; k >= 0; k -= 2) pts.push(left[k]!, left[k + 1]!);
  return new Line(Float64Array.from(pts));
}

/** A drive's ground with what is left beside it, as boxes. */
function driveBoxes(d: PlanDrive): OBB[] {
  const out: OBB[] = [];
  const p = d.pts;
  for (let k = 2; k < p.length; k += 2) {
    const [ux, uz] = [p[k]! - p[k - 2]!, p[k + 1]! - p[k - 1]!];
    out.push({ x: (p[k]! + p[k - 2]!) / 2, z: (p[k + 1]! + p[k - 1]!) / 2, hw: Math.hypot(ux, uz) / 2, hl: d.width / 2 + DRIVE_EDGE - 0.02, h: Math.atan2(-uz, ux) });
  }
  // Three about the circle's middle make a six-sided figure round it.
  const r = d.circle + DRIVE_EDGE - 0.02;
  for (let k = 0; k < 3; k++) out.push({ x: p[p.length - 2]!, z: p[p.length - 1]!, hw: r, hl: r * Math.tan(Math.PI / 6), h: (k * Math.PI) / 3 });
  return out;
}

/** The frame turned to a way along a street (block on its right), its names of sides as near the compass as they go, and the side in front. */
function turnedTo(x: number, z: number, dx: number, dz: number): { frame: Frame; front: Side } {
  const way = Math.atan2(-dz, dx);
  const quarter = Math.round(way / (Math.PI / 2));
  const rot = way - (quarter * Math.PI) / 2;
  return { frame: frameAt(x, z, x, z, Math.abs(rot) < 1e-6 ? 0 : rot), front: (['N', 'W', 'S', 'E'] as const)[((quarter % 4) + 4) % 4]! };
}

/** A side's rectangle in a plan from its front: `a0`..`a1` along the street's way, `deep` in from `at`. */
function onFront(front: Side, a0: number, a1: number, at: number, deep: number): Rect {
  switch (front) {
    case 'N':
      return { minX: a0, maxX: a1, minZ: at, maxZ: at + deep };
    case 'S':
      return { minX: -a1, maxX: -a0, minZ: -at - deep, maxZ: -at };
    case 'W':
      return { minX: at, maxX: at + deep, minZ: -a1, maxZ: -a0 };
    case 'E':
      return { minX: -at - deep, maxX: -at, minZ: a0, maxZ: a1 };
  }
}

/** A point of a plan by its front: how far along the street's way, and how far in. */
function byFront(f: Frame, front: Side, x: number, z: number): [number, number] {
  const [lx, lz] = [localX(f, x, z), localZ(f, x, z)];
  return front === 'N' ? [lx, lz] : front === 'S' ? [-lx, -lz] : front === 'W' ? [-lz, lx] : [lz, -lx];
}

const contact = makeContact();
const boxOf = (f: Frame, r: Rect, by: number): OBB => ({ ...rectCentre(f, r), hw: (r.maxX - r.minX) / 2 + by, hl: (r.maxZ - r.minZ) / 2 + by, h: f.rot });

/** Whether a point is in a box, or within half a metre of it. */
function inBox(o: OBB, x: number, z: number): boolean {
  const [dx, dz, c, s] = [x - o.x, z - o.z, Math.cos(o.h), Math.sin(o.h)];
  return Math.abs(c * dx - s * dz) < o.hw + 0.5 && Math.abs(s * dx + c * dz) < o.hl + 0.5;
}

/** The pavements' inner edge round a block. */
class Rim {
  /** The middle of each piece, half of it as a vector, and that one's length. */
  readonly edges: Float64Array;
  readonly index: OutlineIndex;

  constructor(outline: Float64Array) {
    const p = insetLoop(outline, SIDEWALK_W);
    const inner = Float64Array.from(simplify([...p, p[0]!, p[1]!], 0.01).slice(0, -2));
    const n = inner.length;
    this.index = new OutlineIndex([inner], true);
    this.edges = new Float64Array((n / 2) * 5);
    for (let k = 0; k < n; k += 2) {
      const [ax, az, bx, bz] = [inner[k]!, inner[k + 1]!, inner[(k + 2) % n]!, inner[(k + 3) % n]!];
      const [ux, uz] = [(bx - ax) / 2, (bz - az) / 2];
      this.edges.set([ax + ux, az + uz, ux, uz, Math.hypot(ux, uz)], (k / 2) * 5);
    }
  }
}

class Ground {
  readonly parcels: Parcel[] = [];
  private readonly boxes: OBB[] = [];
  private readonly edges: Float64Array;
  private readonly index: OutlineIndex;

  constructor(
    rim: Rim,
    /** What is no parcel's ground: the drives, and what stands there already. */
    private readonly closed: readonly OBB[],
  ) {
    this.edges = rim.edges;
    this.index = rim.index;
  }

  /** Whether a point is within the pavements and on no parcel. */
  open(x: number, z: number): boolean {
    return !this.parcels.some((p) => inPlanRect(p.frame, p.rect, x, z)) && !this.closed.some((o) => inBox(o, x, z)) && this.index.contains(x, z);
  }

  /** The ground within the pavements by the square metres of `b` in a frame's plan, row by row: 1 where a cell's middle is no other's (`closed`). */
  bare(f: Frame, b: Rect, nx: number, nz: number): Uint8Array {
    const free = new Uint8Array(nx * nz);
    for (let k = 0; k < nz; k++) for (let i = 0; i < nx; i++) {
      const q = toWorld(f, b.minX + i + 0.5, b.minZ + k + 0.5);
      if (this.index.contains(q.x, q.z) && !this.closed.some((o) => inBox(o, q.x, q.z))) free[k * nx + i] = 1;
    }
    return free;
  }

  /** What is left of the `bare` ground: 1 where a cell's middle is 0.4 m clear of every parcel too. */
  cells(f: Frame, b: Rect, nx: number, nz: number, bare: Uint8Array): Uint8Array {
    const free = bare.slice();
    for (const p of this.parcels) {
      const c = rectCentre(p.frame, p.rect);
      const [cx, cz] = [localX(f, c.x, c.z) - b.minX, localZ(f, c.x, c.z) - b.minZ];
      const r = Math.hypot(p.rect.maxX - p.rect.minX, p.rect.maxZ - p.rect.minZ) / 2 + 1;
      for (let k = Math.max(0, Math.floor(cz - r)); k < Math.min(nz, cz + r); k++) for (let i = Math.max(0, Math.floor(cx - r)); i < Math.min(nx, cx + r); i++) {
        if (!free[k * nx + i]) continue;
        const q = toWorld(f, b.minX + i + 0.5, b.minZ + k + 0.5);
        if (inPlanRect(p.frame, p.rect, q.x, q.z, 0.4)) free[k * nx + i] = 0;
      }
    }
    return free;
  }

  /** Whether all of a rectangle is within the pavements: a corner is, and no edge of theirs enters it. */
  within(f: Frame, r: Rect): boolean {
    const [hw, hd] = [(r.maxX - r.minX) / 2, (r.maxZ - r.minZ) / 2];
    const [cx, cz] = [r.minX + hw, r.minZ + hd];
    const corner = toWorld(f, r.minX, r.minZ);
    if (!this.index.contains(corner.x, corner.z)) return false;
    const c = toWorld(f, cx, cz);
    const reach = Math.hypot(hw, hd);
    const e = this.edges;
    for (let k = 0; k < e.length; k += 5) {
      const [x, z] = [e[k]! - c.x, e[k + 1]! - c.z];
      const near = reach + e[k + 4]!;
      if (x * x + z * z > near * near) continue;
      // The edge's middle and half of it, in the plan about the rectangle's middle.
      const [mx, mz] = [f.cos * x - f.sin * z, f.sin * x + f.cos * z];
      const [ux, uz] = [f.cos * e[k + 2]! - f.sin * e[k + 3]!, f.sin * e[k + 2]! + f.cos * e[k + 3]!];
      const [ax, az] = [Math.abs(ux), Math.abs(uz)];
      if (Math.abs(mx) < hw + ax && Math.abs(mz) < hd + az && Math.abs(mx * uz - mz * ux) < hw * az + hd * ax) return false;
    }
    return true;
  }

  fits(f: Frame, r: Rect, self: OBB | null = null): boolean {
    const b = boxOf(f, r, -0.01);
    return !this.boxes.some((o) => o !== self && obbVsObb(b, o, contact)) && !this.closed.some((o) => obbVsObb(b, o, contact)) && this.within(f, r);
  }

  /** Lets the parcels at a street grow along it, turn by turn, into gaps with something close on their other side; a corner's grows along both its streets. */
  grow(most = Infinity): void {
    const ends: Array<{ p: Parcel; k: number; key: keyof Rect; by: number }> = [];
    this.parcels.forEach((p, k) => {
      if (p.kind === 'paved') return;
      const along: Array<[keyof Rect, number]> = [['minX', -1], ['maxX', 1]];
      const across: Array<[keyof Rect, number]> = [['minZ', -1], ['maxZ', 1]];
      const lies = p.fronts[0] === 'N' || p.fronts[0] === 'S';
      for (const [key, sign] of p.kind === 'corner' ? [...along, ...across] : lies ? along : across) {
        if (!this.fits(p.frame, { ...p.rect, [key]: p.rect[key] + sign * GROW }, this.boxes[k])) ends.push({ p, k, key, by: sign * 0.25 });
      }
    });
    for (let round = 0; round < GROW * 4 && ends.length; round++) {
      for (let e = ends.length - 1; e >= 0; e--) {
        const { p, k, key, by } = ends[e]!;
        const wider = { ...p.rect, [key]: p.rect[key] + by };
        if (!this.fits(p.frame, wider, this.boxes[k]) || (key.endsWith('X') ? wider.maxX - wider.minX : wider.maxZ - wider.minZ) > most) {
          ends.splice(e, 1);
          continue;
        }
        p.rect = wider;
        this.boxes[k] = boxOf(p.frame, wider, -0.01);
      }
    }
  }

  add(p: Parcel): Parcel {
    this.parcels.push(p);
    this.boxes.push(boxOf(p.frame, p.rect, -0.01));
    return p;
  }

  /** Lengthens the way in as far as the ground behind the row is open. */
  lead(): void {
    const k = this.parcels.findIndex((q) => q.kind === 'paved');
    if (k < 0) return;
    const p = this.parcels[k]!;
    const [key, by] = ({ N: ['maxZ', 0.25], S: ['minZ', -0.25], W: ['maxX', 0.25], E: ['minX', -0.25] } as const)[p.fronts[0]!];
    for (let d = 0; d < WAY_LONG; d += 0.25) {
      const longer = { ...p.rect, [key]: p.rect[key] + by };
      if (!this.fits(p.frame, longer, this.boxes[k])) break;
      p.rect = longer;
      this.boxes[k] = boxOf(p.frame, longer, -0.01);
    }
  }

  /** Names the ends of the rows that look on a street across nothing but paving: at a slanted corner, or beside a way in. */
  flanks(): void {
    for (const p of this.parcels) {
      if (p.kind !== 'row') continue;
      const { minX, maxX, minZ, maxZ } = p.rect;
      const lies = p.fronts[0] === 'N' || p.fronts[0] === 'S';
      for (const side of lies ? (['W', 'E'] as const) : (['N', 'S'] as const)) {
        const clear = [0.2, 0.5, 0.8].every((t) => {
          for (let d = 0.3; d <= FLANK; d += 0.5) {
            const [x, z] = lies ? [side === 'W' ? minX - d : maxX + d, minZ + (maxZ - minZ) * t] : [minX + (maxX - minX) * t, side === 'N' ? minZ - d : maxZ + d];
            const q = toWorld(p.frame, x, z);
            if (!this.index.contains(q.x, q.z)) return true;
            if (!this.open(q.x, q.z)) return false;
          }
          return false;
        });
        if (clear) p.fronts.push(side);
      }
    }
  }

  /** The deepest of a front's rectangle that fits, `deep` at the most; null when even the shallowest does not. */
  deepest(f: Frame, front: Side, a0: number, a1: number, at: number, deep: number, least: number): Rect | null {
    if (!this.fits(f, onFront(front, a0, a1, at, least))) return null;
    let [lo, hi] = [least, deep];
    if (this.fits(f, onFront(front, a0, a1, at, hi))) lo = hi;
    while (hi - lo > 0.25) {
      const mid = (lo + hi) / 2;
      if (this.fits(f, onFront(front, a0, a1, at, mid))) lo = mid;
      else hi = mid;
    }
    return onFront(front, a0, a1, at, lo);
  }
}

interface Spot {
  frame: Frame;
  front: Side;
  a0: number;
  a1: number;
  at: number;
}

/** Where a front from `s0` to `s1` metres along a building line stands: on the chord, moved in to where the line bends inwards. */
function spotOn(line: Line, s0: number, s1: number, like: Spot | null): { spot: Spot; behind: number } {
  const [p, q] = [line.at(s0), line.at(s1)];
  const long = Math.hypot(q.x - p.x, q.z - p.z);
  const { frame, front } = like ?? turnedTo(p.x, p.z, (q.x - p.x) / long, (q.z - p.z) / long);
  let [lo, hi] = [Infinity, -Infinity];
  for (let k = 0; k <= 8; k++) {
    const c = line.at(s0 + ((s1 - s0) * k) / 8);
    const [, d] = byFront(frame, front, c.x, c.z);
    lo = Math.min(lo, d);
    hi = Math.max(hi, d);
  }
  const at = like ? like.at : hi + FRONT;
  const [[a0], [a1]] = [byFront(frame, front, p.x, p.z), byFront(frame, front, q.x, q.z)];
  return { spot: { frame, front, a0: like ? Math.max(a0, like.a1) : a0, a1, at }, behind: like && hi > at - FRONT / 2 ? Infinity : at - lo };
}

/** The angle between two sides that follow each other, inside the block (rad). */
function angleBetween(a: FaceSide, b: FaceSide): number {
  const p = a.pts;
  const [u, v] = [pointAt(p, lineLength(p) - 0.01), pointAt(b.pts, 0.01)];
  return Math.PI - Math.atan2(u.dx * v.dz - u.dz * v.dx, u.dx * v.dx + u.dz * v.dz);
}

/** The stretches of a building line with open ground behind them, from and to in metres. */
function openRuns(g: Ground, line: Line, narrow: number): Array<[number, number]> {
  const out: Array<[number, number]> = [];
  let from = -1;
  for (let s = 0; s < line.length + 0.5; s += 0.5) {
    const p = line.at(s);
    const ok = s <= line.length && [0.6, SHALLOW / 2].every((d) => g.open(p.x - p.dz * d, p.z + p.dx * d));
    if (ok && from < 0) from = s;
    if (!ok && from >= 0) {
      if (s - from > narrow - 1) out.push([Math.max(0, from - 0.5), s]);
      from = -1;
    }
  }
  return out;
}

/** How much of a side its first and its last parcel take, from an even division of it (m). */
function shares(s: FaceSide, size: Size, rng: Rng): [number, number] {
  const [least, most] = size.wide;
  const l = lineLength(s.pts);
  const n = Math.max(1, Math.round(l / ((least + most) / 2)));
  if (n === 1) return [l, l];
  if (n === 2) {
    const t = rng.range(0.42, 0.58);
    return [l * t, l * (1 - t)];
  }
  return [(l / n) * rng.range(0.85, 1.2), (l / n) * rng.range(0.85, 1.2)];
}

/** The corner parcel between side `i` and the next, turned to the longer of them. */
function corner(g: Ground, lines: readonly Line[], share: ReadonlyArray<readonly [number, number]>, i: number, size: Size): void {
  const j = (i + 1) % lines.length;
  const own = lines[i]!.length >= lines[j]!.length;
  const line = own ? lines[i]! : lines[j]!;
  const wide = own ? share[i]![1] : share[j]![0];
  const deepest = Math.min(own ? share[j]![0] : share[i]![1], size.deep[1] * 1.15);
  // The other street's way over that length, against which the second front leans.
  const other = own ? lines[j]! : lines[i]!;
  const [from, to] = [other.at(own ? EXT : other.length - EXT - deepest), other.at(own ? EXT + deepest : other.length - EXT)];
  for (const w of [wide, wide * 0.8, Math.max(size.least, wide * 0.6)]) {
    for (let back = 0; back < EXT + 12; back += 0.25) {
      const [s0, s1] = own ? [line.length - back - w, line.length - back] : [back, back + w];
      const { spot: q } = spotOn(line, s0, s1, null);
      const [[a0, d0], [a1, d1]] = [byFront(q.frame, q.front, from.x, from.z), byFront(q.frame, q.front, to.x, to.z)];
      const deep = Math.max(SHALLOW + 2, Math.min(deepest, SLANT * Math.abs((d1 - d0) / (a1 - a0))));
      const rect = g.deepest(q.frame, q.front, q.a0, q.a1, q.at, deep, SHALLOW + 2);
      if (!rect) continue;
      // The way along the street goes clockwise round the block, and so do the names of its sides.
      const names = ['N', 'E', 'S', 'W'] as const;
      const k = names.indexOf(q.front);
      g.add({ frame: q.frame, rect, fronts: [q.front, names[(k + (own ? 1 : 3)) % 4]!], kind: 'corner', way: false });
      return;
    }
  }
}

/** Fills a building line's open stretches with parcels, and leaves a way in at the joint nearest to `way` (m) if one is asked for. */
function row(g: Ground, line: Line, size: Size, rng: Rng, way: number | null, slanted: readonly [boolean, boolean]): void {
  const narrow = size.least;
  const [least, most] = size.wide;
  const deepOf = () => rng.range(...size.deep);
  let deep = deepOf();
  let led = false;
  const runs = openRuns(g, line, narrow);
  runs.forEach(([from, to], r) => {
    let s = from;
    let last: Spot | null = null;
    while (to - s >= narrow) {
      const rest = to - s;
      let w = rng.range(least, most);
      // What is left over goes to the last ones, so that no gap is left that no parcel fits.
      if (rest <= most) w = rest;
      else if (rest - w < least) w = rest / 2;
      if (way !== null && !led && (way < s + w / 2 || (r === runs.length - 1 && w === rest))) {
        const { spot: q } = spotOn(line, s, s + WAY, null);
        const rect = g.deepest(q.frame, q.front, q.a0, q.a1, q.at, deep, SHALLOW);
        if (rect) {
          g.add({ frame: q.frame, rect, fronts: [q.front], kind: 'paved', way: false });
          led = true;
          last = null;
          s += WAY;
          continue;
        }
      }
      if (rng.chance(0.4)) deep = deepOf();
      // A neighbour in line with the last one stands wall to wall with it; else it takes its own turn, and gives way where the two would meet behind.
      const at = (width: number): Spot => {
        const flush: ReturnType<typeof spotOn> | null = last && spotOn(line, s, s + width, last);
        return flush && flush.behind <= PLAY ? flush.spot : spotOn(line, s, s + width, null).spot;
      };
      const stands = (width: number): boolean => {
        const q = at(width);
        return g.fits(q.frame, onFront(q.front, q.a0, q.a1, q.at, SHALLOW));
      };
      if (!stands(narrow)) {
        s += 0.25;
        last = null;
        continue;
      }
      // As wide as it was meant, or as there is room.
      let [lo, hi] = [narrow, w];
      if (stands(w)) lo = w;
      while (hi - lo > 0.25) {
        const mid = (lo + hi) / 2;
        if (stands(mid)) lo = mid;
        else hi = mid;
      }
      const q = at(lo);
      // Beside a corner that is not square it leaves the next street room for fronts of its own.
      const shallow = (slanted[0] && s < EXT + SHALLOW) || (slanted[1] && s + lo > line.length - EXT - SHALLOW);
      g.add({ frame: q.frame, rect: g.deepest(q.frame, q.front, q.a0, q.a1, q.at, shallow ? Math.min(deep, SHALLOW + 4) : deep, SHALLOW)!, fronts: [q.front], kind: 'row', way: false });
      last = q;
      s += lo;
    }
  });
}

/** The largest boxes of open ground left, along `frame`, on a lattice of a metre (`nx` by `nz`), `bare` before any parcel. */
function inside(g: Ground, frame: Frame, bounds: Rect, nx: number, nz: number, bare: Uint8Array): void {
  const free = g.cells(frame, bounds, nx, nz, bare);
  const height = new Int32Array(nx);
  for (let round = 0; round < 8; round++) {
    let best: { a: number; i0: number; i1: number; k0: number; k1: number } | null = null;
    height.fill(0);
    for (let k = 0; k < nz; k++) {
      for (let i = 0; i < nx; i++) height[i] = free[k * nx + i] ? height[i]! + 1 : 0;
      for (let i = 0; i < nx; i++) {
        let h = height[i]!;
        // (One that starts beside a column as high is less than the one that starts there.)
        if (h < YARD || (i > 0 && height[i - 1]! >= h) || h * (nx - i) <= (best?.a ?? 0)) continue;
        for (let e = i; e < nx && height[e]! > 0; e++) {
          h = Math.min(h, height[e]!);
          if (h < YARD || h * (nx - i) <= (best?.a ?? 0)) break;
          const a = h * (e - i + 1);
          if (e - i + 1 >= YARD && a > (best?.a ?? YARD_AREA - 1)) best = { a, i0: i, i1: e + 1, k0: k + 1 - h, k1: k + 1 };
        }
      }
    }
    if (!best) return;
    for (let k = best.k0; k < best.k1; k++) free.fill(0, k * nx + best.i0, k * nx + best.i1);
    const r = { minX: bounds.minX + best.i0, maxX: bounds.minX + best.i1, minZ: bounds.minZ + best.k0, maxZ: bounds.minZ + best.k1 };
    // Between two corners of cells the ground may still be another's by a hand's breadth.
    for (let by = 0; by < 6 && !g.fits(frame, r); by++) Object.assign(r, { minX: r.minX + 0.2, minZ: r.minZ + 0.2, maxX: r.maxX - 0.2, maxZ: r.maxZ - 0.2 });
    if (!g.fits(frame, r)) continue;
    const [w, d] = [r.maxX - r.minX, r.maxZ - r.minZ];
    if (Math.max(w, d) <= YARD_LONG) g.add({ frame, rect: r, fronts: [], kind: 'inside', way: false });
    else {
      const [cx, cz] = [w >= d ? r.minX + w / 2 : r.maxX, w >= d ? r.maxZ : r.minZ + d / 2];
      g.add({ frame, rect: { ...r, maxX: cx, maxZ: cz }, fronts: [], kind: 'inside', way: false });
      g.add({ frame, rect: w >= d ? { ...r, minX: cx } : { ...r, minZ: cz }, fronts: [], kind: 'inside', way: false });
    }
  }
}

/** Marks the yard the way in ends at and all that lie against it; whether there is one. */
function mark(g: Ground): boolean {
  const p = g.parcels.find((q) => q.kind === 'paved');
  if (!p) return false;
  const yards = g.parcels.filter((q) => q.kind === 'inside');
  const front = p.fronts[0]!;
  const { minX, maxX, minZ, maxZ } = p.rect;
  // Just beyond its end, as wide as a car.
  const [x, z] = [(minX + maxX) / 2, (minZ + maxZ) / 2];
  const end: Rect = front === 'N' ? { minX: x - 1, maxX: x + 1, minZ: maxZ, maxZ: maxZ + 1 } : front === 'S' ? { minX: x - 1, maxX: x + 1, minZ: minZ - 1, maxZ: minZ } : front === 'W' ? { minX: maxX, maxX: maxX + 1, minZ: z - 1, maxZ: z + 1 } : { minX: minX - 1, maxX: minX, minZ: z - 1, maxZ: z + 1 };
  const found: OBB[] = [boxOf(p.frame, end, 0)];
  for (let b = found.pop(); b; b = found.pop()) {
    for (const o of yards) if (!o.way && obbVsObb(b, boxOf(o.frame, o.rect, 0), contact)) {
      o.way = true;
      found.push(boxOf(o.frame, o.rect, 0.8));
    }
  }
  return yards.some((y) => y.way);
}

/**
 * A place of its own on a block: `wide` along the street and `deep`, as near as it goes to the middle of the longest of the
 * sides that look `front`, on the building line and turned to the street; null where there is no room for it.
 */
export function standOn(outline: Float64Array, sides: readonly FaceSide[], front: Side, wide: number, deep: number, taken: readonly PlanRect[] = []): PlanRect | null {
  const g = new Ground(new Rim(outline), taken.map((r) => boxOf(r.frame, r, -0.01)));
  const lines = sides.map(sideLine).sort((a, b) => b.length - a.length);
  for (const line of lines) {
    for (let k = 0; k < line.length; k++) {
      const s = (line.length - wide) / 2 + (k % 2 ? -1 : 1) * Math.ceil(k / 2);
      if (s < 0 || s + wide > line.length) continue;
      const { spot } = spotOn(line, s, s + wide, null);
      if (spot.front !== front) continue;
      const rect = onFront(front, spot.a0, spot.a0 + wide, spot.at, deep);
      if (g.fits(spot.frame, rect)) return planRect(spot.frame, rect);
    }
  }
  return null;
}

/** Where the building lines of the two streets at a block's sharpest corner meet, and the bearing (as a frame's) from the block out through it. */
export function sharpestCorner(sides: readonly FaceSide[]): { x: number; z: number; rot: number } {
  const i = sides.map((s, k) => angleBetween(s, sides[(k + 1) % sides.length]!)).reduce((best, a, k, all) => (a < all[best]! ? k : best), 0);
  const [a, b] = [offsetLine(sides[i]!.pts, SIDEWALK_W), offsetLine(sides[(i + 1) % sides.length]!.pts, SIDEWALK_W)];
  // Up to the corner along the one, and to it, backwards, along the other.
  const n = a.length;
  const [ax, az] = [a[n - 2]! - a[n - 4]!, a[n - 1]! - a[n - 3]!];
  const [bx, bz] = [b[0]! - b[2]!, b[1]! - b[3]!];
  const t = ((b[0]! - a[n - 2]!) * bz - (b[1]! - a[n - 1]!) * bx) / (ax * bz - az * bx);
  const [la, lb] = [Math.hypot(ax, az), Math.hypot(bx, bz)];
  return { x: a[n - 2]! + t * ax, z: a[n - 1]! + t * az, rot: Math.atan2(ax / la + bx / lb, az / la + bz / lb) };
}

/**
 * The parcels of the block within `outline` (its kerb, clockwise from above), whose `sides` are its streets' kerbs between
 * the roundings. No two overlap, and none lies on the pavement
 * or on a private drive of the block's (`drives`), which houses stand along and about, or on what is `taken`. `gabled`: for
 * narrow houses in rows, those of side `first` laid before the others.
 */
export function layRows(outline: Float64Array, sides: readonly FaceSide[], district: District, rng: Rng, drives: readonly PlanDrive[] = [], taken: readonly PlanRect[] = [], gabled = false, first = -1): Parcel[] {
  const size = gabled ? GABLED : { ...SIZES[district], least: NARROW };
  const lines = sides.map(sideLine);
  const angles = sides.map((s, i) => angleBetween(s, sides[(i + 1) % sides.length]!));
  const order = lines.map((_, i) => i).sort((a, b) => lines[b]!.length - lines[a]!.length || a - b);
  const long = lines[order[0]!]!;
  if (first >= 0) order.unshift(...order.splice(order.indexOf(first), 1));
  const seed = rng.int(0, 0x7fffffff);
  const mid = long.at(long.length / 2);
  const { frame } = turnedTo(mid.x, mid.z, mid.dx, mid.dz);
  const bounds: Rect = { minX: Infinity, minZ: Infinity, maxX: -Infinity, maxZ: -Infinity };
  for (let k = 0; k < outline.length; k += 2) {
    const [x, z] = [localX(frame, outline[k]!, outline[k + 1]!), localZ(frame, outline[k]!, outline[k + 1]!)];
    Object.assign(bounds, { minX: Math.min(bounds.minX, x), minZ: Math.min(bounds.minZ, z), maxX: Math.max(bounds.maxX, x), maxZ: Math.max(bounds.maxZ, z) });
  }
  const [nx, nz] = [Math.floor(bounds.maxX - bounds.minX), Math.floor(bounds.maxZ - bounds.minZ)];
  let bare: Uint8Array | null = null;
  const rim = new Rim(outline);
  /** All of it, with a way in on side `on` at `way` metres along its building line. */
  const lay = (on: number, way: number): Ground => {
    const own = new Rng(seed);
    const g = new Ground(rim, [...drives.flatMap(driveBoxes), ...taken.map((r) => boxOf(r.frame, r, -0.01))]);
    const share = sides.map((s) => shares(s, size, own));
    const square = angles.map((a) => a >= SQUARE[0] && a <= SQUARE[1]);
    square.forEach((ok, i) => {
      // (A row of narrow houses runs out to the corner, and its last house shows the other street its side.)
      if (ok && !gabled) corner(g, lines, share, i, size);
    });
    const n = sides.length;
    const slanted = (i: number) => !square[i]! && Math.abs(Math.PI - angles[i]!) > TURN;
    for (const i of order) row(g, lines[i]!, size, own, i === on ? way : null, [slanted((i + n - 1) % n), slanted(i)]);
    for (const d of drives) row(g, driveLine(d), size, own, null, [false, false]);
    // (Asked for a way in and found no room for one: laid for nothing.)
    if (on >= 0 && !g.parcels.some((p) => p.kind === 'paved')) return g;
    g.grow(gabled ? GABLED_MOST : Infinity);
    g.lead();
    bare ??= g.bare(frame, bounds, nx, nz);
    inside(g, frame, bounds, nx, nz, bare);
    g.flanks();
    return g;
  };
  const closed = lay(-1, 0);
  if (drives.length) return closed.parcels;
  // Laid again with a way in where there is ground enough inside to go to: opposite the largest yard, on the longest side where it gets there.
  const yards = closed.parcels.filter((p) => p.kind === 'inside');
  const area = (r: Rect) => (r.maxX - r.minX) * (r.maxZ - r.minZ);
  if (yards.reduce((a, p) => a + area(p.rect), 0) < WORTH) return closed.parcels;
  const yard = yards.reduce((a, p) => (area(p.rect) > area(a.rect) ? p : a));
  const c = rectCentre(yard.frame, yard.rect);
  for (const i of order) {
    for (const by of [0, 9, -9]) {
      const g = lay(i, lines[i]!.nearest(c.x, c.z) + by);
      if (mark(g)) return g.parcels;
    }
  }
  return closed.parcels;
}
