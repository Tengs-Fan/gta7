// The plane geometry the streets are drawn from (no three.js): a curve with its length along it, a street's centre line as
// a ribbon, a block's kerb with the paving laid out from its corners, and the shape of a junction between its arms.
// All in the world: x east, z south, seen from above; "right" of a direction (dx, dz) is (-dz, dx).

import { SIDEWALK_W } from '../../world/constants';
import type { Block, CityLayout, Rect } from '../../world/layout';
import type { Street } from '../../world/streets';

export interface P {
  x: number;
  z: number;
}

/** A polyline measured along its length, and the ribbon beside it: offset points are mitred at its corners. */
export class Curve {
  /** Number of its points. */
  readonly n: number;
  /** Metres along to each point; a closed curve has one more, back at the first. */
  readonly s: Float64Array;
  readonly length: number;
  /** What moves each point 1 m to the right of the curve (longer than 1 m at a corner). */
  private readonly mx: Float64Array;
  private readonly mz: Float64Array;

  constructor(
    readonly pts: Float64Array,
    readonly closed = false,
  ) {
    const n = pts.length / 2;
    this.n = n;
    const m = closed ? n : n - 1;
    this.s = new Float64Array(m + 1);
    const dx = new Float64Array(m);
    const dz = new Float64Array(m);
    for (let i = 0; i < m; i++) {
      const j = (i + 1) % n;
      const x = pts[2 * j]! - pts[2 * i]!;
      const z = pts[2 * j + 1]! - pts[2 * i + 1]!;
      const l = Math.hypot(x, z);
      dx[i] = x / l;
      dz[i] = z / l;
      this.s[i + 1] = this.s[i]! + l;
    }
    this.length = this.s[m]!;
    this.mx = new Float64Array(n);
    this.mz = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      const a = i > 0 ? i - 1 : closed ? m - 1 : 0;
      const b = i < m ? i : m - 1;
      const k = 1 + dx[a]! * dx[b]! + dz[a]! * dz[b]!;
      this.mx[i] = -(dz[a]! + dz[b]!) / k;
      this.mz[i] = (dx[a]! + dx[b]!) / k;
    }
  }

  /** The piece of the curve that holds s (its first point), s within the length. */
  private piece(s: number): number {
    let lo = 0;
    let hi = this.s.length - 2;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (this.s[mid]! <= s) lo = mid;
      else hi = mid - 1;
    }
    return lo;
  }

  private wrap(s: number): number {
    return this.closed ? ((s % this.length) + this.length) % this.length : s;
  }

  /** Between which of its points the place s lies, and how far from the first to the second (0 to 1). */
  protected place(s: number): { i: number; j: number; t: number } {
    const w = this.wrap(s);
    const i = this.piece(w);
    return { i, j: (i + 1) % this.n, t: (w - this.s[i]!) / (this.s[i + 1]! - this.s[i]!) };
  }

  /**
   * The point s metres along and `right` metres to the right, square to the curve but near its corners, where it goes over
   * to the corner's mitre; past an open end the line runs straight on.
   */
  at(s: number, right = 0): P {
    const { i, j, t } = this.place(s);
    const p = this.pts;
    const l = this.s[i + 1]! - this.s[i]!;
    const dx = (p[2 * j]! - p[2 * i]!) / l;
    const dz = (p[2 * j + 1]! - p[2 * i + 1]!) / l;
    // How far each end's mitre lies along the piece from square to that end, over twice as much of its length.
    let a = t * l;
    for (const [k, from] of [[i, a], [j, l - a]] as const) {
      const shift = right * (this.mx[k]! * dx + this.mz[k]! * dz);
      const zone = Math.min(l, 2 * Math.abs(shift));
      if (from < zone) a += shift * (1 - from / zone);
    }
    return { x: p[2 * i]! + dx * a - dz * right, z: p[2 * i + 1]! + dz * a + dx * right };
  }

  /** The direction of travel s metres along. */
  dir(s: number): P {
    const i = this.piece(this.wrap(s));
    const j = (i + 1) % this.n;
    const l = this.s[i + 1]! - this.s[i]!;
    return { x: (this.pts[2 * j]! - this.pts[2 * i]!) / l, z: (this.pts[2 * j + 1]! - this.pts[2 * i + 1]!) / l };
  }

  /** s0, s1 and the curve's own points between them (s0 < s1; a closed curve's may run past its length). */
  stations(s0: number, s1: number): number[] {
    const out = [s0];
    const m = this.s.length - 1;
    const turns = this.closed ? [Math.floor(s0 / this.length), Math.floor(s1 / this.length)] : [0, 0];
    for (let k = turns[0]!; k <= turns[1]!; k++) for (let i = 0; i < m + (this.closed ? 0 : 1); i++) {
      const v = this.s[i]! + (this.closed ? k * this.length : 0);
      if (v > s0 + 1e-6 && v < s1 - 1e-6) out.push(v);
    }
    out.push(s1);
    return out;
  }

  /**
   * The place on the curve nearest (x, z), between `from` and `to` (m along it): metres along, and how far (m) the point
   * lies to its right.
   */
  near(x: number, z: number, from = 0, to = this.length): { s: number; right: number } {
    let best = Infinity;
    let s = from;
    let right = 0;
    const p = this.pts;
    const m = this.s.length - 1;
    for (let k = to > this.length ? 1 : 0; k >= 0; k--) for (let i = k === 0 && from > 0 ? this.piece(from) : 0; i < m; i++) {
      const s0 = this.s[i]! + k * this.length;
      const l = this.s[i + 1]! - this.s[i]!;
      if (s0 > to) break;
      if (s0 + l < from) continue;
      const j = (i + 1) % this.n;
      const dx = (p[2 * j]! - p[2 * i]!) / l;
      const dz = (p[2 * j + 1]! - p[2 * i + 1]!) / l;
      const rx = x - p[2 * i]!;
      const rz = z - p[2 * i + 1]!;
      const t = Math.max(0, from - s0, Math.min(l, to - s0, rx * dx + rz * dz));
      const d = Math.hypot(rx - dx * t, rz - dz * t);
      if (d < best - 1e-9) {
        best = d;
        s = s0 + t;
        right = rz * dx - rx * dz >= 0 ? d : -d;
      }
    }
    return { s, right };
  }
}

/** Twice the signed area of a ring of x, z pairs, positive for one that runs clockwise seen from above. */
export function ringArea2(pts: ArrayLike<number>): number {
  let a = 0;
  for (let i = 0, j = pts.length - 2; i < pts.length; j = i, i += 2) a += pts[j]! * pts[i + 1]! - pts[i]! * pts[j + 1]!;
  return a;
}

/** Whether (x, z) lies inside a ring of x, z pairs. */
export function inRing(pts: ArrayLike<number>, x: number, z: number): boolean {
  let c = false;
  for (let i = 0, j = pts.length - 2; i < pts.length; j = i, i += 2) {
    const az = pts[i + 1]!;
    const bz = pts[j + 1]!;
    if (az > z !== bz > z && x < ((pts[j]! - pts[i]!) * (z - az)) / (bz - az) + pts[i]!) c = !c;
  }
  return c;
}

/**
 * A clockwise ring moved in by d: for each of its points, where it goes. A side too short for the turn at its ends (a
 * rounded corner's, once d is past the corner's radius) closes up, and its points share the corner of the sides that stay.
 */
export function inset(pts: Float64Array, d: number): Float64Array {
  const n = pts.length / 2;
  const line = (i: number) => {
    const j = (i + 1) % n;
    const x = pts[2 * j]! - pts[2 * i]!;
    const z = pts[2 * j + 1]! - pts[2 * i + 1]!;
    const l = Math.hypot(x, z);
    return { i, dx: x / l, dz: z / l, x: pts[2 * i]! - (z / l) * d, z: pts[2 * i + 1]! + (x / l) * d };
  };
  type Side = ReturnType<typeof line>;
  const meet = (a: Side, b: Side): P => {
    const q = a.dx * b.dz - a.dz * b.dx;
    // Two sides in one line meet where the second begins.
    if (Math.abs(q) < 1e-9) return { x: b.x, z: b.z };
    const t = ((b.x - a.x) * b.dz - (b.z - a.z) * b.dx) / q;
    return { x: a.x + a.dx * t, z: a.z + a.dz * t };
  };
  let sides = Array.from({ length: n }, (_, i) => line(i));
  while (sides.length > 3) {
    let worst = -1e-9;
    let at = -1;
    for (let k = 0; k < sides.length; k++) {
      const a = sides[k]!;
      const p = meet(sides[(k + sides.length - 1) % sides.length]!, a);
      const q = meet(a, sides[(k + 1) % sides.length]!);
      const run = (q.x - p.x) * a.dx + (q.z - p.z) * a.dz;
      if (run < worst) {
        worst = run;
        at = k;
      }
    }
    if (at < 0) break;
    sides = sides.filter((_, k) => k !== at);
  }
  const out = new Float64Array(2 * n);
  for (let k = 0; k < sides.length; k++) {
    const a = sides[k]!;
    const b = sides[(k + 1) % sides.length]!;
    const p = meet(a, b);
    // Every point from the end of side a to the start of side b.
    for (let i = (a.i + 1) % n; ; i = (i + 1) % n) {
      out[2 * i] = p.x;
      out[2 * i + 1] = p.z;
      if (i === b.i) break;
    }
  }
  return out;
}

/** A corner of a block's kerb: a sharp one, or an arc of the curve; its legs' lines meet at (x, z). */
export interface Corner {
  /** Metres along the outline where it begins and ends (the same at a sharp one). */
  from: number;
  to: number;
  x: number;
  z: number;
  /** The directions of travel into it and out of it. */
  into: P;
  out: P;
  /** How far (m) from (x, z) its arc begins along each leg: 0 at a sharp one. */
  tangent: number;
}

/** A turn of at least this much, and one tighter than this radius (m), makes a corner; any other bend is the street's. */
const CORNER_TURN = 0.5;
const CORNER_RADIUS = 12;

function cornersOf(c: Curve): Corner[] {
  const { n, s, length, closed } = c;
  const turn = new Float64Array(n);
  const tight = new Array<boolean>(n).fill(false);
  for (let i = closed ? 0 : 1; i < (closed ? n : n - 1); i++) {
    const h = (i + n - 1) % n;
    const a = { x: c.pts[2 * i]! - c.pts[2 * h]!, z: c.pts[2 * i + 1]! - c.pts[2 * h + 1]! };
    const j = (i + 1) % n;
    const b = { x: c.pts[2 * j]! - c.pts[2 * i]!, z: c.pts[2 * j + 1]! - c.pts[2 * i + 1]! };
    turn[i] = Math.atan2(a.x * b.z - a.z * b.x, a.x * b.x + a.z * b.z);
    tight[i] = Math.abs(turn[i]!) > CORNER_TURN || Math.abs(turn[i]!) / ((Math.hypot(a.x, a.z) + Math.hypot(b.x, b.z)) / 2) > 1 / CORNER_RADIUS;
  }
  // From a point that is no corner's, so none is cut in two; a curve all of tight bends starts anywhere.
  const first = Math.max(0, tight.indexOf(false));
  const out: Corner[] = [];
  const side = (i: number): P => c.dir((s[i]! + s[i + 1]!) / 2);
  for (let k = 0; k < n; k++) {
    const i = (first + k) % n;
    if (!tight[i]) continue;
    let sum = turn[i]!;
    let e = k;
    while (e + 1 < n && tight[(first + e + 1) % n] && gap(c, (first + e) % n) < CORNER_RADIUS) sum += turn[(first + ++e) % n]!;
    const j = (first + e) % n;
    k = e;
    if (Math.abs(sum) < CORNER_TURN * 0.7) continue;
    const into = side((i + n - 1) % n);
    const go = side(j);
    const q = into.x * go.z - into.z * go.x;
    const ax = c.pts[2 * i]!;
    const az = c.pts[2 * i + 1]!;
    const t = i === j ? 0 : ((c.pts[2 * j]! - ax) * go.z - (c.pts[2 * j + 1]! - az) * go.x) / q;
    out.push({ from: s[i]!, to: j < i ? s[j]! + length : s[j]!, x: ax + into.x * t, z: az + into.z * t, into, out: go, tangent: Math.abs(t) });
  }
  return out.sort((a, b) => a.from - b.from);
}

/** The length of the side from point i. */
const gap = (c: Curve, i: number): number => c.s[i + 1]! - c.s[i]!;

/** The paving counts its slabs from a corner of the kerb: along one of the corner's legs and in from it. */
export interface Course {
  /** Metres along the kerb, from the corner's middle to the middle of the leg (a leg into a corner: the other way about). */
  from: number;
  to: number;
  corner: Corner;
  /** Which corner of the block, and whether it is the leg into it. */
  seed: number;
  into: boolean;
}

/** A kerb with its pavement on the right: a block's outline, or one of no block, whose pavement ends at `back`. */
export class KerbLine extends Curve {
  readonly corners: Corner[];
  /** The pavement's far edge, point for point: a block's SIDEWALK_W in. */
  readonly inner: Float64Array;

  constructor(pts: Float64Array, closed = true, back?: Float64Array) {
    super(pts, closed);
    this.corners = cornersOf(this);
    // An open kerb counts its slabs from its ends too, one without a corner from where it begins.
    const end = (s: number, i: number): Corner => {
      const d = this.dir(s);
      return { from: s, to: s, x: pts[2 * i]!, z: pts[2 * i + 1]!, into: d, out: d, tangent: 0 };
    };
    if (!closed) this.corners = [end(0, 0), ...this.corners, end(this.length, this.n - 1)];
    else if (!this.corners.length) this.corners.push(end(0, 0));
    this.inner = back ?? inset(pts, SIDEWALK_W);
  }

  /** The stretches between its corners (m along; the last of a closed kerb's runs past its length to the first corner). */
  legs(): Array<{ from: number; to: number }> {
    const { corners, closed, length } = this;
    return corners.slice(0, closed ? undefined : -1).map((c, k) => ({ from: c.to, to: k + 1 < corners.length ? corners[k + 1]!.from : corners[0]!.from + length }));
  }

  /** The pavement's far edge opposite the place s. */
  backAt(s: number): P {
    const { i, j, t } = this.place(s);
    const q = this.inner;
    return { x: q[2 * i]! + (q[2 * j]! - q[2 * i]!) * t, z: q[2 * i + 1]! + (q[2 * j + 1]! - q[2 * i + 1]!) * t };
  }

  /** The courses the paving is laid in: each leg in two halves, each counted from its own end, so two legs' slabs meet square at their corner. */
  courses(): Course[] {
    const { corners, length } = this;
    const out: Course[] = [];
    this.legs().forEach((leg, seed) => {
      const corner = corners[seed]!;
      const k = (seed + 1) % corners.length;
      const next = corners[k]!;
      const ahead: Corner = this.closed && k === 0 ? { ...next, from: next.from + length, to: next.to + length } : next;
      const half = (leg.from + leg.to) / 2;
      out.push({ from: (corner.from + corner.to) / 2, to: half, corner, seed, into: false });
      out.push({ from: half, to: (ahead.from + ahead.to) / 2, corner: ahead, seed: k, into: true });
    });
    return out;
  }
}

/** A strip of a pavement along its kerb: `from` to `to` m along it, `near` to `far` m in from it. */
export class Band {
  /** The box round it. */
  readonly box: Rect;

  constructor(
    readonly line: KerbLine,
    readonly from: number,
    readonly to: number,
    readonly near: number,
    readonly far: number,
  ) {
    this.box = this.bounds();
  }

  /** Whether (x, z) lies in it, or within `margin` m of it along or across the kerb. */
  contains(x: number, z: number, margin = 0): boolean {
    const b = this.box;
    if (x < b.minX - margin || x > b.maxX + margin || z < b.minZ - margin || z > b.maxZ + margin) return false;
    const { s, right } = this.line.near(x, z, this.from - margin, this.to + margin);
    return right >= this.near - margin && right <= this.far + margin && s > this.from - margin && s < this.to + margin;
  }

  /** The point `along` m from its start and `d` m in from the kerb. */
  at(along: number, d: number): P {
    return this.line.at(this.from + along, d);
  }

  private bounds(): Rect {
    const b = { minX: Infinity, minZ: Infinity, maxX: -Infinity, maxZ: -Infinity };
    for (const s of this.line.stations(this.from, this.to)) for (const d of [this.near, this.far]) {
      const p = this.line.at(s, d);
      b.minX = Math.min(b.minX, p.x);
      b.minZ = Math.min(b.minZ, p.z);
      b.maxX = Math.max(b.maxX, p.x);
      b.maxZ = Math.max(b.maxZ, p.z);
    }
    return b;
  }
}

/** Where a point of the paving lies in its course: along the leg from the corner's own point, and in from the leg. */
export function courseAt(c: Course, s: number, x: number, z: number, d: number): { u: number; v: number } {
  const { corner: k, into } = c;
  const dir = into ? k.into : k.out;
  const back = into ? -1 : 1;
  const end = into ? k.from : k.to;
  const run = (px: number, pz: number) => ((px - k.x) * dir.x + (pz - k.z) * dir.z) * back;
  const past = (s - end) * back;
  // In the corner and at its mitre, square to the leg's line; further along, by the kerb's own length.
  if (past < 1e-6) return { u: run(x, z), v: (z - k.z) * dir.x - (x - k.x) * dir.z };
  return { u: k.tangent + past, v: d };
}

const kerbs = new WeakMap<Block, KerbLine>();
/** A block's kerb, worked out once. */
export function kerbOf(b: Block): KerbLine {
  let k = kerbs.get(b);
  if (!k) kerbs.set(b, (k = new KerbLine(b.outline)));
  return k;
}

/** The block whose kerb runs round (x, z), if any does. */
export const blockRound = (layout: CityLayout, x: number, z: number): Block | null => layout.blocks.find((b) => inRing(b.outline, x, z)) ?? null;

const curves = new WeakMap<Street, Curve>();
export function streetCurve(st: Street): Curve {
  let c = curves.get(st);
  if (!c) curves.set(st, (c = new Curve(st.pts)));
  return c;
}

/**
 * Across a street is measured as on the map: to the south of one that runs west to east, to the east of one that runs
 * north to south. That is this many times the distance to the right of its centre line.
 */
export const acrossSign = (st: Street): 1 | -1 => (st.line.vertical ? -1 : 1);

/** The point `s` metres along a street from its junction a and `across` metres from its centre line. */
export const streetAt = (st: Street, s: number, across: number): P => streetCurve(st).at(s, across * acrossSign(st));

/** The street between its junctions: where its lanes, paint and gutters run (m along from a). */
export const streetFrom = (st: Street): number => st.trimA;
export const streetTo = (st: Street): number => streetCurve(st).length - st.trimB;

/** One of a junction's streets, seen from the junction. */
export interface Arm {
  street: Street;
  /** The junction is the street's a. */
  start: boolean;
  /** Half the street's width, and how far (m) from the junction's middle it begins. */
  half: number;
  trim: number;
  /** The direction it leaves in. */
  out: P;
}

/** The point e metres out along an arm and `across` metres from its centre line (as streetAt). */
export function armAt(a: Arm, e: number, across: number): P {
  return streetAt(a.street, a.start ? e : streetCurve(a.street).length - e, across);
}

const armsOfLayout = new WeakMap<CityLayout, Array<[Arm | null, Arm | null, Arm | null, Arm | null]>>();

/** Every junction's arms by its id: N, E, S, W as the road network's slots. */
export function streetArms(layout: CityLayout): ReadonlyArray<readonly [Arm | null, Arm | null, Arm | null, Arm | null]> {
  let all = armsOfLayout.get(layout);
  if (all) return all;
  all = Array.from({ length: (layout.n + 1) ** 2 }, () => [null, null, null, null]);
  for (const street of layout.streets) {
    const c = streetCurve(street);
    const v = street.line.vertical;
    const d0 = c.dir(0);
    const d1 = c.dir(c.length);
    all[street.a]![v ? 2 : 1] = { street, start: true, half: street.width / 2, trim: street.trimA, out: d0 };
    all[street.b]![v ? 0 : 3] = { street, start: false, half: street.width / 2, trim: street.trimB, out: { x: -d1.x, z: -d1.z } };
  }
  armsOfLayout.set(layout, all);
  return all;
}

export interface PadPoint extends P {
  /** Its place on the junction as a plain crossing: -1..1 across the street that runs north to south, and across the other. */
  u: number;
  v: number;
}

/**
 * A junction's asphalt between its arms, clockwise seen from above: the ends of its arms, and where a street turns a
 * corner alone (the arms on one side only) the outer kerbs' meeting.
 */
export function junctionPad(arms: readonly (Arm | null)[]): PadPoint[] {
  // Clockwise from above is N, E, S, W; an arm's own right and left, walking out, are the next and the last corner's.
  const UV = [[-1, -1, 1, -1], [1, -1, 1, 1], [1, 1, -1, 1], [-1, 1, -1, -1]] as const;
  const CORNER = [[1, -1], [1, 1], [-1, 1], [-1, -1]] as const;
  const there = [0, 1, 2, 3].filter((d) => arms[d]);
  const out: PadPoint[] = [];
  const add = (p: P, u: number, v: number) => {
    const q = out[out.length - 1];
    const o = out[0];
    if (q && Math.hypot(q.x - p.x, q.z - p.z) < 0.01) return;
    if (o && out.length > 2 && Math.hypot(o.x - p.x, o.z - p.z) < 0.01) return;
    out.push({ x: p.x, z: p.z, u, v });
  };
  const edge = (a: Arm, side: 1 | -1): P => {
    // `side` 1: the arm's right, walking out.
    const c = streetCurve(a.street);
    return a.start ? c.at(a.trim, side * a.half) : c.at(c.length - a.trim, -side * a.half);
  };
  there.forEach((d, k) => {
    const a = arms[d]!;
    const uv = UV[d]!;
    const l = edge(a, -1);
    const r = edge(a, 1);
    add(l, uv[0], uv[1]);
    add(r, uv[2], uv[3]);
    const nd = there[(k + 1) % there.length]!;
    const b = arms[nd]!;
    const gapped = (nd - d + 4) % 4;
    const turn = a.out.x * b.out.z - a.out.z * b.out.x;
    // Past two empty slots in a row the pad has an outer corner: where the two outer kerbs' lines meet.
    if (there.length > 1 && gapped === 3 && Math.abs(turn) > 0.1) {
      const m = edge(b, -1);
      const t = ((m.x - r.x) * b.out.z - (m.z - r.z) * b.out.x) / turn;
      const c = CORNER[(d + 1) % 4]!;
      add({ x: r.x + a.out.x * t, z: r.z + a.out.z * t }, c[0], c[1]);
    }
  });
  return out;
}
