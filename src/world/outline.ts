// Lines and closed outlines on the ground, as x, z pairs: measuring, cutting, offsetting and crossing them, whether a
// point lies in a set of loops, and the largest box that fits in one. Closed loops do not repeat their first point.
// Seen from above with x east and z south, a loop is clockwise when its inside lies to the right of the way along it.

import { SURE, within } from '../core/math';
import type { CoastEdge } from './streets';

/** A point's index in the rows of an OutlineIndex. */
const ROW = 4;

/** The squares of ROW m from minX in every row, `n` to a row: 1 inside, 0 outside, MIXED where an edge comes by. */
interface OutlineCells {
  minX: number;
  n: number;
  is: Uint8Array;
}
const MIXED = 2;

/** Whether points lie inside a set of closed loops (even-odd: a loop in another is a hole), by the edges crossing each 4 m row. */
export class OutlineIndex {
  private readonly rows: Float64Array[];
  private readonly minZ: number;
  private readonly cells: OutlineCells | null;

  /** `often`: for many questions all over it, what a square of ROW m is like is worked out beforehand. */
  constructor(readonly loops: readonly Float64Array[], often = false) {
    let lo = Infinity;
    let hi = -Infinity;
    for (const p of loops) for (let k = 1; k < p.length; k += 2) {
      lo = Math.min(lo, p[k]!);
      hi = Math.max(hi, p[k]!);
    }
    this.minZ = lo;
    const rows: number[][] = Array.from({ length: loops.length ? Math.floor((hi - lo) / ROW) + 1 : 0 }, () => []);
    for (const p of loops) {
      for (let k = 0; k < p.length; k += 2) {
        const ax = p[k]!;
        const az = p[k + 1]!;
        const bx = p[(k + 2) % p.length]!;
        const bz = p[(k + 3) % p.length]!;
        if (az === bz) continue;
        const r0 = Math.floor((Math.min(az, bz) - lo) / ROW);
        const r1 = Math.floor((Math.max(az, bz) - lo) / ROW);
        for (let r = r0; r <= r1; r++) rows[r]!.push(ax, az, bx, bz);
      }
    }
    this.rows = rows.map((r) => Float64Array.from(r));
    this.cells = null;
    if (often) this.cells = this.squares();
  }

  /** The squares no edge comes near are wholly in or out, as their middles are. */
  private squares(): OutlineCells {
    let lo = Infinity;
    let hi = -Infinity;
    for (const p of this.loops) for (let k = 0; k < p.length; k += 2) {
      lo = Math.min(lo, p[k]!);
      hi = Math.max(hi, p[k]!);
    }
    const n = this.loops.length ? Math.floor((hi - lo) / ROW) + 1 : 0;
    const is = new Uint8Array(n * this.rows.length);
    // (A hair more than the square itself, against the rounding.)
    const near = 1e-3;
    for (const p of this.loops) {
      for (let k = 0; k < p.length; k += 2) {
        const [ax, az, bx, bz] = [p[k]!, p[k + 1]!, p[(k + 2) % p.length]!, p[(k + 3) % p.length]!];
        const r1 = Math.min(this.rows.length - 1, Math.floor((Math.max(az, bz) - this.minZ + near) / ROW));
        for (let r = Math.max(0, Math.floor((Math.min(az, bz) - this.minZ - near) / ROW)); r <= r1; r++) {
          // The part of the edge in this row.
          const [z0, z1] = [this.minZ + r * ROW - near, this.minZ + (r + 1) * ROW + near];
          let [t0, t1] = [0, 1];
          if (Math.abs(bz - az) > near) {
            const [u, v] = [(z0 - az) / (bz - az), (z1 - az) / (bz - az)];
            [t0, t1] = [Math.max(0, Math.min(u, v)), Math.min(1, Math.max(u, v))];
          }
          const [x0, x1] = [ax + (bx - ax) * t0, ax + (bx - ax) * t1];
          const c1 = Math.min(n - 1, Math.floor((Math.max(x0, x1) - lo + near) / ROW));
          for (let c = Math.max(0, Math.floor((Math.min(x0, x1) - lo - near) / ROW)); c <= c1; c++) is[r * n + c] = MIXED;
        }
      }
    }
    for (let r = 0; r < this.rows.length; r++) {
      for (let c = 0; c < n; c++) {
        if (is[r * n + c] === MIXED) continue;
        is[r * n + c] = c > 0 && is[r * n + c - 1] !== MIXED ? is[r * n + c - 1]! : this.contains(lo + (c + 0.5) * ROW, this.minZ + (r + 0.5) * ROW) ? 1 : 0;
      }
    }
    return { minX: lo, n, is };
  }

  contains(x: number, z: number): boolean {
    const r = Math.floor((z - this.minZ) / ROW);
    const e = this.rows[r];
    if (!e) return false;
    const { cells } = this;
    if (cells) {
      const c = Math.floor((x - cells.minX) / ROW);
      if (c < 0 || c >= cells.n) return false;
      const is = cells.is[r * cells.n + c]!;
      if (is !== MIXED) return is === 1;
    }
    let inside = false;
    for (let k = 0; k < e.length; k += 4) {
      const az = e[k + 1]!;
      const bz = e[k + 3]!;
      if (az > z !== bz > z && x < e[k]! + ((e[k + 2]! - e[k]!) * (z - az)) / (bz - az)) inside = !inside;
    }
    return inside;
  }
}

/** Metres along a line to each of its points. */
export function lineCum(p: Float64Array): Float64Array {
  const cum = new Float64Array(p.length / 2);
  for (let k = 1; k < cum.length; k++) cum[k] = cum[k - 1]! + Math.hypot(p[k * 2]! - p[k * 2 - 2]!, p[k * 2 + 1]! - p[k * 2 - 1]!);
  return cum;
}

export function lineLength(p: ArrayLike<number>): number {
  let l = 0;
  for (let k = 2; k < p.length; k += 2) l += Math.hypot(p[k]! - p[k - 2]!, p[k + 1]! - p[k - 1]!);
  return l;
}

/** The point `s` metres along a line and the way it runs there (a unit); beyond its ends, straight on. */
export function pointAt(p: ArrayLike<number>, s: number): { x: number; z: number; dx: number; dz: number } {
  let k = 2;
  for (; ; k += 2) {
    const l = Math.hypot(p[k]! - p[k - 2]!, p[k + 1]! - p[k - 1]!);
    // (Two points in one place, as an inset loop has beside a corner, have no direction: the next piece's counts.)
    if ((s <= l && l > 0) || k + 2 >= p.length) {
      const dx = (p[k]! - p[k - 2]!) / (l || 1);
      const dz = (p[k + 1]! - p[k - 1]!) / (l || 1);
      return { x: p[k - 2]! + dx * s, z: p[k - 1]! + dz * s, dx, dz };
    }
    s -= l;
  }
}

/** pointAt for a line that is asked for many points: the same, its pieces measured once. */
export function pointsOn(p: ArrayLike<number>): (s: number) => { x: number; z: number; dx: number; dz: number } {
  const long = Float64Array.from({ length: p.length / 2 - 1 }, (_, i) => Math.hypot(p[2 * i + 2]! - p[2 * i]!, p[2 * i + 3]! - p[2 * i + 1]!));
  return (s) => {
    let i = 0;
    for (; ; i++) {
      const l = long[i]!;
      if ((s <= l && l > 0) || i + 1 >= long.length) break;
      s -= l;
    }
    const k = 2 * i;
    const l = long[i]! || 1;
    const dx = (p[k + 2]! - p[k]!) / l;
    const dz = (p[k + 3]! - p[k + 1]!) / l;
    return { x: p[k]! + dx * s, z: p[k + 1]! + dz * s, dx, dz };
  };
}

/** The part of a line from s0 to s1 metres along it. */
export function subLine(p: Float64Array, s0: number, s1: number): number[] {
  const a = pointAt(p, s0);
  const b = pointAt(p, s1);
  const out = [a.x, a.z];
  let s = 0;
  for (let k = 2; k < p.length - 2; k += 2) {
    s += Math.hypot(p[k]! - p[k - 2]!, p[k + 1]! - p[k - 1]!);
    if (s > s0 + 0.05 && s < s1 - 0.05) out.push(p[k]!, p[k + 1]!);
  }
  out.push(b.x, b.z);
  return out;
}

export function reversed(p: ArrayLike<number>): Float64Array {
  const out = new Float64Array(p.length);
  for (let k = 0; k < p.length; k += 2) {
    out[k] = p[p.length - 2 - k]!;
    out[k + 1] = p[p.length - 1 - k]!;
  }
  return out;
}

/** The line `d` metres to the right of `p` (to the left when negative), mitred, point for point. */
export function offsetLine(p: Float64Array, d: number, closed = false): Float64Array {
  const n = p.length / 2;
  const out = new Float64Array(p.length);
  const dir = (a: number, b: number): [number, number] => {
    const x = p[b * 2]! - p[a * 2]!;
    const z = p[b * 2 + 1]! - p[a * 2 + 1]!;
    const l = Math.hypot(x, z) || 1;
    return [x / l, z / l];
  };
  for (let k = 0; k < n; k++) {
    const before = k > 0 ? dir(k - 1, k) : closed ? dir(n - 1, 0) : dir(0, 1);
    const after = k < n - 1 ? dir(k, k + 1) : closed ? dir(n - 1, 0) : dir(n - 2, n - 1);
    const mx = before[0] + after[0];
    const mz = before[1] + after[1];
    // The mitre's reach over the plain offset, 1 / cos of half the turn, kept short at a hairpin.
    const l = Math.hypot(mx, mz) || 1;
    const k2 = d / Math.max(0.4, l / 2);
    out[k * 2] = p[k * 2]! - (mz / l) * k2;
    out[k * 2 + 1] = p[k * 2 + 1]! + (mx / l) * k2;
  }
  return out;
}

/**
 * A loop moved `d` metres to its right, point for point: where that would fold over itself, beside a corner with other
 * points nearer to it than d, those lie on the corner's.
 */
export function insetLoop(p: Float64Array, d: number): Float64Array {
  const out = offsetLine(p, d, true);
  const n = p.length / 2;
  const good = Array.from({ length: n }, (_, k) => nearestOnLine(p, out[k * 2]!, out[k * 2 + 1]!, true).d > Math.abs(d) - 0.05);
  for (let k = 0; k < n; k++) {
    if (good[k]) continue;
    for (let by = 1; by < n; by++) {
      const q = [(k + by) % n, (k - by + n) % n].find((i) => good[i]);
      if (q === undefined) continue;
      out[k * 2] = out[q * 2]!;
      out[k * 2 + 1] = out[q * 2 + 1]!;
      break;
    }
  }
  return out;
}

/** Where two lines cross: metres along each, the crossing with the least of both together; null when they do not. */
export function crossing(a: ArrayLike<number>, b: ArrayLike<number>): { sa: number; sb: number; x: number; z: number } | null {
  let best: { sa: number; sb: number; x: number; z: number } | null = null;
  let sa = 0;
  for (let i = 2; i < a.length; i += 2) {
    const ax = a[i - 2]!;
    const az = a[i - 1]!;
    const ux = a[i]! - ax;
    const uz = a[i + 1]! - az;
    const la = Math.hypot(ux, uz);
    let sb = 0;
    for (let k = 2; k < b.length; k += 2) {
      const bx = b[k - 2]!;
      const bz = b[k - 1]!;
      const vx = b[k]! - bx;
      const vz = b[k + 1]! - bz;
      const lb = Math.hypot(vx, vz);
      const den = ux * vz - uz * vx;
      if (Math.abs(den) > 1e-12) {
        const t = ((bx - ax) * vz - (bz - az) * vx) / den;
        const u = ((bx - ax) * uz - (bz - az) * ux) / den;
        if (t >= 0 && t <= 1 && u >= 0 && u <= 1) {
          const hit = { sa: sa + t * la, sb: sb + u * lb, x: ax + ux * t, z: az + uz * t };
          if (!best || hit.sa + hit.sb < best.sa + best.sb) best = hit;
        }
      }
      sb += lb;
    }
    sa += la;
  }
  return best;
}

/** The point of a line nearest (x, z): how far off, and metres along the line to it. */
export function nearestOnLine(p: ArrayLike<number>, x: number, z: number, closed = false): { d: number; s: number } {
  let best = Infinity;
  // The squares settle all but the pieces about as near as the best (Math.hypot is slow).
  let most = Infinity;
  let at = -1;
  let along = 0;
  const n = p.length;
  const end = closed ? n : n - 2;
  for (let k = 0; k < end; k += 2) {
    const ax = p[k]!;
    const az = p[k + 1]!;
    const b = k + 2 < n ? k + 2 : k + 2 - n;
    const ux = p[b]! - ax;
    const uz = p[b + 1]! - az;
    const qx = x - ax;
    const qz = z - az;
    const l2 = ux * ux + uz * uz;
    let t = l2 > 0 ? (qx * ux + qz * uz) / l2 : 0;
    t = t > 1 ? 1 : t > 0 ? t : 0;
    const dx = qx - ux * t;
    const dz = qz - uz * t;
    if (dx * dx + dz * dz > most) continue;
    const d = Math.hypot(dx, dz);
    if (d < best) {
      best = d;
      most = d * d * SURE;
      at = k;
      along = t;
    }
  }
  if (at < 0) return { d: best, s: 0 };
  let s = 0;
  for (let k = 0; ; k += 2) {
    const b = k + 2 < n ? k + 2 : k + 2 - n;
    const ux = p[b]! - p[k]!;
    const uz = p[b + 1]! - p[k + 1]!;
    const l = Math.sqrt(ux * ux + uz * uz);
    if (k === at) return { d: best, s: s + along * l };
    s += l;
  }
}

/** Whether a line comes within r m of places, asked of many: nearestOnLine(p, x, z, closed).d < r, by boxes round every few pieces. */
export function nearness(p: ArrayLike<number>, closed = false): (x: number, z: number, r: number) => boolean {
  const some = 8;
  const n = p.length;
  const pieces = (closed ? n : n - 2) / 2;
  const boxes = new Float64Array(Math.ceil(pieces / some) * 4);
  for (let b = 0; b * some < pieces; b++) {
    let [x0, z0, x1, z1] = [Infinity, Infinity, -Infinity, -Infinity];
    for (let i = b * some; i <= Math.min(pieces, (b + 1) * some); i++) {
      const k = (2 * i) % n;
      x0 = Math.min(x0, p[k]!);
      x1 = Math.max(x1, p[k]!);
      z0 = Math.min(z0, p[k + 1]!);
      z1 = Math.max(z1, p[k + 1]!);
    }
    boxes.set([x0, z0, x1, z1], b * 4);
  }
  return (x, z, r) => {
    if (r <= 0) return false;
    const far = r * r * SURE;
    for (let b = 0; b * 4 < boxes.length; b++) {
      const bx = Math.max(boxes[b * 4]! - x, x - boxes[b * 4 + 2]!, 0);
      const bz = Math.max(boxes[b * 4 + 1]! - z, z - boxes[b * 4 + 3]!, 0);
      if (bx * bx + bz * bz > far) continue;
      for (let i = b * some, end = Math.min(pieces, i + some); i < end; i++) {
        const k = 2 * i;
        const m = k + 2 < n ? k + 2 : k + 2 - n;
        const ux = p[m]! - p[k]!;
        const uz = p[m + 1]! - p[k + 1]!;
        const qx = x - p[k]!;
        const qz = z - p[k + 1]!;
        const l2 = ux * ux + uz * uz;
        let t = l2 > 0 ? (qx * ux + qz * uz) / l2 : 0;
        t = t > 1 ? 1 : t > 0 ? t : 0;
        if (within(qx - ux * t, qz - uz * t, r)) return true;
      }
    }
    return false;
  };
}

/** A line without the points it does not need: none left out lies more than `tol` off. */
export function simplify(p: ArrayLike<number>, tol: number): number[] {
  const n = p.length / 2;
  const keep = new Uint8Array(n);
  keep[0] = keep[n - 1] = 1;
  const stack: Array<[number, number]> = [[0, n - 1]];
  while (stack.length) {
    const [a, b] = stack.pop()!;
    const ax = p[a * 2]!;
    const az = p[a * 2 + 1]!;
    const ux = p[b * 2]! - ax;
    const uz = p[b * 2 + 1]! - az;
    const l = Math.hypot(ux, uz);
    let far = tol;
    let at = -1;
    for (let k = a + 1; k < b; k++) {
      const dx = p[k * 2]! - ax;
      const dz = p[k * 2 + 1]! - az;
      const d = l > 1e-9 ? Math.abs(dx * uz - dz * ux) / l : Math.hypot(dx, dz);
      if (d > far) {
        far = d;
        at = k;
      }
    }
    if (at >= 0) {
      keep[at] = 1;
      stack.push([a, at], [at, b]);
    }
  }
  const out: number[] = [];
  for (let k = 0; k < n; k++) if (keep[k]) out.push(p[k * 2]!, p[k * 2 + 1]!);
  return out;
}

/** Twice the signed area of a loop: positive when it runs clockwise seen from above. */
export function loopArea2(p: ArrayLike<number>): number {
  let a = 0;
  for (let k = 0; k < p.length; k += 2) {
    const n = (k + 2) % p.length;
    a += p[k]! * p[n + 1]! - p[n]! * p[k + 1]!;
  }
  return a;
}

/**
 * The closed loops where `inside` begins, on a lattice of `step` m over the box, clockwise round what is inside:
 * `f` is about how many metres in from the edge a point is (negative outside). Squares of the lattice with no edge
 * near their middle or between their corners are looked into only when an outline leads there.
 */
export function traceField(f: (x: number, z: number) => number, minX: number, minZ: number, maxX: number, maxZ: number, step: number): Float64Array[] {
  const block = 8;
  const nx = Math.ceil((maxX - minX) / step / block) * block;
  const nz = Math.ceil((maxZ - minZ) / step / block) * block;
  const val = new Map<number, number>();
  const W = nx + 1;
  const at = (i: number, k: number) => {
    const key = k * W + i;
    let v = val.get(key);
    if (v === undefined) {
      v = f(minX + i * step, minZ + k * step) || 1e-9;
      val.set(key, v);
    }
    return v;
  };
  // Edge crossings, keyed by the lattice point and which edge leaves it (0 along x, 1 along z), each to the next one.
  const next = new Map<number, number>();
  const spot = (key: number): [number, number] => {
    const down = key & 1;
    const p = (key - down) / 2;
    const i = p % W;
    const k = Math.floor(p / W);
    // Halved down to the edge: the field may jump there.
    const x = (t: number) => minX + (down ? i : i + t) * step;
    const z = (t: number) => minZ + (down ? k + t : k) * step;
    const first = at(i, k) > 0;
    let [lo, hi] = [0, 1];
    for (let g = 0; g < 8; g++) {
      const t = (lo + hi) / 2;
      if (f(x(t), z(t)) > 0 === first) lo = t;
      else hi = t;
    }
    return [x((lo + hi) / 2), z((lo + hi) / 2)];
  };
  const scanned = new Set<number>();
  const scan = (bi: number, bk: number) => {
    if (bi < 0 || bk < 0 || bi >= nx || bk >= nz || scanned.has(bk * W + bi)) return;
    scanned.add(bk * W + bi);
    for (let k = bk; k < bk + block; k++) {
      for (let i = bi; i < bi + block; i++) {
        const nw = at(i, k) > 0;
        const ne = at(i + 1, k) > 0;
        const se = at(i + 1, k + 1) > 0;
        const sw = at(i, k + 1) > 0;
        const N = (k * W + i) * 2;
        const S = ((k + 1) * W + i) * 2;
        const w = (k * W + i) * 2 + 1;
        const E = (k * W + i + 1) * 2 + 1;
        // Walking a cell's rim clockwise, the outline comes in where the inside ends and leaves where it begins.
        const rim: Array<[number, boolean, boolean]> = [[N, nw, ne], [E, ne, se], [S, se, sw], [w, sw, nw]];
        const ends = rim.filter(([, p, q]) => p && !q).map(([e]) => e);
        for (const e of ends) {
          let r = rim.findIndex(([x]) => x === e);
          for (let g = 0; g < 4; g++) {
            r = (r + 3) % 4;
            const [e2, p, q] = rim[r]!;
            if (!p && q) {
              next.set(e2, e);
              break;
            }
          }
        }
      }
    }
  };
  for (let bk = 0; bk < nz; bk += block) {
    for (let bi = 0; bi < nx; bi += block) {
      const reach = block * step * 0.75;
      const mid = f(minX + (bi + block / 2) * step, minZ + (bk + block / 2) * step);
      const corners = [at(bi, bk), at(bi + block, bk), at(bi, bk + block), at(bi + block, bk + block)];
      if (Math.abs(mid) <= reach || corners.some((v) => v > 0 !== mid > 0)) scan(bi, bk);
    }
  }
  /** Where the outline goes on from an edge, looking into a square passed over before if it leads there. */
  const after = (e: number): number | undefined => {
    if (!next.has(e)) {
      const p = (e - (e & 1)) / 2;
      const [i, k] = [p % W, Math.floor(p / W)];
      const down = e & 1;
      for (const [ci, ck] of [[i, k], down ? [i - 1, k] : [i, k - 1]] as const) scan(Math.floor(ci / block) * block, Math.floor(ck / block) * block);
    }
    const to = next.get(e);
    next.delete(e);
    return to;
  };
  const loops: Float64Array[] = [];
  while (next.size) {
    const first = next.keys().next().value!;
    const pts: number[] = [];
    let e = first;
    for (;;) {
      pts.push(...spot(e));
      const to = after(e);
      if (to === undefined) throw new Error('an outline does not close');
      if (to === first) break;
      e = to;
    }
    if (pts.length < 8) continue;
    // Simplified in two halves, so that a loop has two points to hold on to.
    const half = Math.floor(pts.length / 4) * 2;
    const a = simplify(pts.slice(0, half + 2), 0.06);
    const b = simplify([...pts.slice(half), pts[0]!, pts[1]!], 0.06);
    const loop = Float64Array.from([...a, ...b.slice(2, -2)]);
    loops.push(loopArea2(loop) > 0 ? loop : reversed(loop));
  }
  return loops;
}

/**
 * The largest box inside a loop with its sides along `angle` (a frame's rot): in that frame's axes, about the origin.
 * Found on a lattice, then every side pushed out as far as it goes.
 */
export function largestBox(loop: Float64Array, angle: number): { minX: number; minZ: number; maxX: number; maxZ: number } {
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  const p = new Float64Array(loop.length);
  let x0 = Infinity;
  let z0 = Infinity;
  let x1 = -Infinity;
  let z1 = -Infinity;
  for (let k = 0; k < p.length; k += 2) {
    p[k] = cos * loop[k]! - sin * loop[k + 1]!;
    p[k + 1] = sin * loop[k]! + cos * loop[k + 1]!;
    x0 = Math.min(x0, p[k]!);
    x1 = Math.max(x1, p[k]!);
    z0 = Math.min(z0, p[k + 1]!);
    z1 = Math.max(z1, p[k + 1]!);
  }
  const index = new OutlineIndex([p]);
  const step = Math.max(1.5, Math.min(x1 - x0, z1 - z0) / 40);
  const nx = Math.floor((x1 - x0) / step);
  const nz = Math.floor((z1 - z0) / step);
  // The widest run of cells in every row over `height` whole ones: the largest rectangle in a histogram, row by row.
  const height = new Int32Array(nx);
  let best = { a: 0, i0: 0, i1: 0, k0: 0, k1: 0 };
  for (let k = 0; k < nz; k++) {
    for (let i = 0; i < nx; i++) height[i] = index.contains(x0 + (i + 0.5) * step, z0 + (k + 0.5) * step) ? height[i]! + 1 : 0;
    for (let i = 0; i < nx; i++) {
      let h = height[i]!;
      // (One that starts beside a column as high is less than the one that starts there.)
      if (i > 0 && height[i - 1]! >= h) continue;
      for (let e = i; e < nx && height[e]! > 0; e++) {
        h = Math.min(h, height[e]!);
        const a = h * (e - i + 1);
        if (a > best.a) best = { a, i0: i, i1: e + 1, k0: k + 1 - h, k1: k + 1 };
      }
    }
  }
  const box = { minX: x0 + (best.i0 + 1) * step, minZ: z0 + (best.k0 + 1) * step, maxX: x0 + (best.i1 - 1) * step, maxZ: z0 + (best.k1 - 1) * step };
  const fits = () => index.contains((box.minX + box.maxX) / 2, (box.minZ + box.maxZ) / 2) && !loopMeetsBox(p, box);
  for (const by of [2, 0.5, 0.1]) {
    for (let grown = true; grown; ) {
      grown = false;
      for (const [side, d] of [['minX', -by], ['maxX', by], ['minZ', -by], ['maxZ', by]] as const) {
        box[side] += d;
        if (fits()) grown = true;
        else box[side] -= d;
      }
    }
  }
  return box;
}

/** Whether an edge of the loop enters the box. */
function loopMeetsBox(p: Float64Array, b: { minX: number; minZ: number; maxX: number; maxZ: number }): boolean {
  for (let k = 0; k < p.length; k += 2) {
    const ax = p[k]!;
    const az = p[k + 1]!;
    const dx = p[(k + 2) % p.length]! - ax;
    const dz = p[(k + 3) % p.length]! - az;
    let t0 = 0;
    let t1 = 1;
    for (const [o, d, lo, hi] of [[ax, dx, b.minX, b.maxX], [az, dz, b.minZ, b.maxZ]] as const) {
      if (Math.abs(d) < 1e-12) {
        if (o <= lo || o >= hi) t0 = 2;
        continue;
      }
      const u = (lo - o) / d;
      const v = (hi - o) / d;
      t0 = Math.max(t0, Math.min(u, v));
      t1 = Math.min(t1, Math.max(u, v));
    }
    if (t0 < t1) return true;
  }
  return false;
}

/** A coast's corner and the kind of the edge from it to the next: a curve runs through them all, and is sharp ('cut') at a quay's corners. */
export type Shore = readonly [x: number, z: number, edge: CoastEdge, cut?: 'cut'];

/** A smooth closed or open curve through a shore's corners, a point every `step` m or so, each with its edge's kind. */
export function shoreCurve(c: readonly Shore[], step = 8): { pts: number[]; edge: CoastEdge[] } {
  const pts: number[] = [];
  const edge: CoastEdge[] = [];
  const g = (k: number) => c[Math.max(0, Math.min(c.length - 1, k))]!;
  for (let k = 0; k < c.length - 1; k++) {
    const p = g(k);
    const q = g(k + 1);
    const dx = q[0] - p[0];
    const dz = q[1] - p[1];
    const len = Math.hypot(dx, dz);
    if (p[3] && q[3]) {
      pts.push(p[0], p[1]);
      edge.push(p[2]);
      continue;
    }
    // Tangents as long as this stretch, in the direction from the neighbour before to the one after.
    const tangent = (a: Shore, b: Shore, sharp: boolean): readonly [number, number] => {
      if (sharp) return [dx, dz];
      const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
      return [((b[0] - a[0]) / l) * len, ((b[1] - a[1]) / l) * len];
    };
    const [ax, az] = tangent(g(k - 1), q, !!p[3]);
    const [bx, bz] = tangent(p, g(k + 2), !!q[3]);
    const m = Math.max(1, Math.round(len / step));
    for (let s = 0; s < m; s++) {
      const t = s / m;
      const t2 = t * t;
      const t3 = t2 * t;
      const h0 = 2 * t3 - 3 * t2 + 1;
      const h1 = t3 - 2 * t2 + t;
      const h2 = 3 * t2 - 2 * t3;
      const h3 = t3 - t2;
      pts.push(h0 * p[0] + h1 * ax + h2 * q[0] + h3 * bx, h0 * p[1] + h1 * az + h2 * q[1] + h3 * bz);
      edge.push(p[2]);
    }
  }
  return { pts, edge };
}

/** A smooth closed curve through the corners of a loop, a point every `step` m or so. */
export function closedCurve(loop: ReadonlyArray<readonly [number, number]>, step: number): Float64Array {
  const at = (k: number): Shore => [...loop[(k + loop.length) % loop.length]!, 'rock'];
  // Each stretch by itself, with the corner before it and the one after for its tangents.
  return Float64Array.from(loop.flatMap((_, k) => {
    const { pts } = shoreCurve([at(k - 1), at(k), at(k + 1), at(k + 2)], step);
    const count = (a: Shore, b: Shore) => 2 * Math.max(1, Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) / step));
    const from = count(at(k - 1), at(k));
    return pts.slice(from, from + count(at(k), at(k + 1)));
  }));
}

/** Segments of lines by the 16 m cells they pass: the nearest within a reach, and the first one a step crosses. */
export class LineIndex {
  private readonly cells = new Map<number, number[]>();

  constructor(
    lines: readonly Float64Array[],
    private readonly reach: number,
  ) {
    for (const p of lines) {
      for (let k = 2; k < p.length; k += 2) {
        const seg = [p[k - 2]!, p[k - 1]!, p[k]!, p[k + 1]!];
        const [x0, x1] = [Math.min(seg[0]!, seg[2]!) - reach, Math.max(seg[0]!, seg[2]!) + reach];
        const [z0, z1] = [Math.min(seg[1]!, seg[3]!) - reach, Math.max(seg[1]!, seg[3]!) + reach];
        for (let z = Math.floor(z0 / 16); z <= Math.floor(z1 / 16); z++) {
          for (let x = Math.floor(x0 / 16); x <= Math.floor(x1 / 16); x++) {
            const key = z * 4096 + x;
            const list = this.cells.get(key);
            if (list) list.push(...seg);
            else this.cells.set(key, seg.slice());
          }
        }
      }
    }
  }

  /** Metres to the nearest line, or the reach where none is nearer. */
  dist(x: number, z: number): number {
    const e = this.cells.get(Math.floor(z / 16) * 4096 + Math.floor(x / 16));
    let best = this.reach * this.reach;
    if (!e) return this.reach;
    for (let k = 0; k < e.length; k += 4) {
      const [ax, az] = [e[k]!, e[k + 1]!];
      const [ux, uz] = [e[k + 2]! - ax, e[k + 3]! - az];
      const l2 = ux * ux + uz * uz;
      const t = l2 > 0 ? Math.max(0, Math.min(1, ((x - ax) * ux + (z - az) * uz) / l2)) : 0;
      best = Math.min(best, (x - ax - ux * t) ** 2 + (z - az - uz * t) ** 2);
    }
    return Math.sqrt(best);
  }

  /** How much of the step from a to b is done where it first crosses a line, or null. */
  hit(ax: number, az: number, bx: number, bz: number): number | null {
    const e = this.cells.get(Math.floor(az / 16) * 4096 + Math.floor(ax / 16)) ?? [];
    let best: number | null = null;
    for (let k = 0; k < e.length; k += 4) {
      const c = crossing([ax, az, bx, bz], e.slice(k, k + 4));
      const f = c && c.sa / Math.hypot(bx - ax, bz - az);
      if (f !== null && (best === null || f < best)) best = f;
    }
    return best;
  }
}
