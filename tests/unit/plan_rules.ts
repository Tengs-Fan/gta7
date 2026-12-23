// What a street plan must keep to so that the city can be built from it and driven through: measured on the plan's own
// lines, without the generator. Used by street_plan.test.ts and by the drawing in scratch.

import { AVENUE_W, CROSSWALK_W, GRID_N, SIDEWALK_W, STREET_W } from '../../src/world/constants';
import { CANAL_LINE, type CityPlan } from '../../src/world/streetPlan';

export type P = [number, number];
const AVENUES = new Set([0, 2, 5, 8, 10]);
export const CANAL_W = 32;

export interface PlanStreet {
  key: string;
  vertical: boolean;
  line: number;
  a: P;
  b: P;
  width: number;
  pts: P[];
  bridge: boolean;
}
export interface PlanNode {
  i: number;
  j: number;
  x: number;
  z: number;
  arms: Partial<Record<'N' | 'E' | 'S' | 'W', PlanStreet>>;
}
export interface PlanBlock {
  bi: number;
  bj: number;
  bi2: number;
  bj2: number;
  kerb: P[];
  /** Inside the sidewalk. */
  lot: P[];
}

const len = (p: readonly P[]) => p.slice(1).reduce((s, q, k) => s + Math.hypot(q[0] - p[k]![0], q[1] - p[k]![1]), 0);
export const area = (p: readonly P[]) => p.reduce((s, a, k) => s + a[0] * p[(k + 1) % p.length]![1] - p[(k + 1) % p.length]![0] * a[1], 0) / 2;

/** The streets that are built, the junctions they meet in and the blocks between them. */
export function readPlan(plan: CityPlan): { streets: PlanStreet[]; nodes: PlanNode[]; blocks: PlanBlock[] } {
  const n = GRID_N;
  const at = (i: number, j: number): P => [plan.nodes[2 * (j * (n + 1) + i)]!, plan.nodes[2 * (j * (n + 1) + i) + 1]!];
  const owner = Array.from({ length: n * n }, (_, k) => k);
  for (const s of plan.superblocks) for (let j = s.bj; j <= s.bj2; j++) for (let i = s.bi; i <= s.bi2; i++) owner[j * n + i] = s.bj * n + s.bi;
  for (const s of plan.sea) for (const [i, j] of s.cells) owner[j * n + i] = -1;
  const bridges = new Set(plan.sea.flatMap((s) => s.bridges));
  const cell = (i: number, j: number) => (i >= 0 && j >= 0 && i < n && j < n ? owner[j * n + i]! : -1);
  const line = (key: string, a: P, b: P): P[] => {
    const q = plan.bends[key] ?? [];
    const out: P[] = [a];
    for (let k = 0; k < q.length; k += 2) out.push([q[k]!, q[k + 1]!]);
    out.push(b);
    return out;
  };
  const streets = new Map<string, PlanStreet>();
  const nodes = new Map<string, PlanNode>();
  const node = (i: number, j: number) => {
    const k = `${i},${j}`;
    const [x, z] = at(i, j);
    if (!nodes.has(k)) nodes.set(k, { i, j, x, z, arms: {} });
    return nodes.get(k)!;
  };
  const add = (vertical: boolean, i: number, j: number, one: number, two: number) => {
    const key = `${vertical ? 'v' : 'h'}${i},${j}`;
    if (!bridges.has(key) && ((one < 0 && two < 0) || one === two)) return;
    const [i2, j2] = vertical ? [i, j + 1] : [i + 1, j];
    const l = vertical ? i : j;
    const s: PlanStreet = { key, vertical, line: l, a: at(i, j), b: at(i2, j2), width: AVENUES.has(l) ? AVENUE_W : STREET_W, pts: line(key, at(i, j), at(i2, j2)), bridge: bridges.has(key) };
    streets.set(key, s);
    node(i, j).arms[vertical ? 'S' : 'E'] = s;
    node(i2, j2).arms[vertical ? 'N' : 'W'] = s;
  };
  for (let j = 0; j <= n; j++) {
    for (let i = 0; i <= n; i++) {
      if (i < n) add(false, i, j, cell(i, j - 1), cell(i, j));
      if (j < n && i !== CANAL_LINE) add(true, i, j, cell(i - 1, j), cell(i, j));
    }
  }
  const canal: P[] = [];
  for (let k = 0; k < plan.canal.length; k += 2) canal.push([plan.canal[k]!, plan.canal[k + 1]!]);
  const blocks: PlanBlock[] = [];
  for (const id of new Set(owner.filter((o) => o >= 0))) {
    const cells = owner.flatMap((o, k) => (o === id ? [[k % n, Math.floor(k / n)] as const] : []));
    const bi = Math.min(...cells.map((c) => c[0]));
    const bi2 = Math.max(...cells.map((c) => c[0]));
    const bj = Math.min(...cells.map((c) => c[1]));
    const bj2 = Math.max(...cells.map((c) => c[1]));
    const run = (vertical: boolean, l: number, from: number, to: number): { pts: P[]; w: number } => {
      if (vertical && l === CANAL_LINE) {
        const z0 = at(l, from)[1];
        const z1 = at(l, to + 1)[1];
        return { pts: [at(l, from), ...canal.filter((p) => p[1] > z0 + 0.01 && p[1] < z1 - 0.01), at(l, to + 1)], w: CANAL_W };
      }
      const pts: P[] = [];
      let w = 0;
      for (let k = from; k <= to; k++) {
        const s = streets.get(vertical ? `v${l},${k}` : `h${k},${l}`);
        if (!s) throw new Error(`Block ${bi},${bj} has no street on its ${vertical ? 'v' : 'h'} side ${l},${k}`);
        pts.push(...(pts.length ? s.pts.slice(1) : s.pts));
        w = s.width;
      }
      return { pts, w };
    };
    const top = run(false, bj, bi, bi2);
    const right = run(true, bi2 + 1, bj, bj2);
    const bottom = run(false, bj2 + 1, bi, bi2);
    const left = run(true, bi, bj, bj2);
    const sides = [top.pts, right.pts, [...bottom.pts].reverse(), [...left.pts].reverse()];
    const w = [top.w, right.w, bottom.w, left.w];
    const ring = (d: number) => joinSides(sides.map((s, k) => offset(s, w[k]! / 2 + d)));
    const kerb = ring(0);
    const lot = ring(SIDEWALK_W);
    if (!kerb || !lot) throw new Error(`Block ${bi},${bj} has no outline`);
    blocks.push({ bi, bj, bi2, bj2, kerb, lot });
  }
  return { streets: [...streets.values()], nodes: [...nodes.values()], blocks };
}

/** A line moved d to its right. */
export function offset(p: readonly P[], d: number): P[] {
  return p.map((q, k) => {
    const dir = (a: P, b: P): P => {
      const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
      return [(b[0] - a[0]) / l, (b[1] - a[1]) / l];
    };
    const u = k > 0 ? dir(p[k - 1]!, q) : dir(q, p[1]!);
    const v = k < p.length - 1 ? dir(q, p[k + 1]!) : u;
    const mx = u[0] + v[0];
    const mz = u[1] + v[1];
    const l = Math.hypot(mx, mz);
    const reach = d / Math.max(0.5, l / 2);
    return [q[0] - (mz / l) * reach, q[1] + (mx / l) * reach];
  });
}

/** Where two lines cross, by index and fraction along each. */
export function crossings(a: readonly P[], b: readonly P[]): { x: number; z: number; s: number; t: number }[] {
  const out: { x: number; z: number; s: number; t: number }[] = [];
  for (let i = 0; i + 1 < a.length; i++) {
    const [ax, az] = a[i]!;
    const rx = a[i + 1]![0] - ax;
    const rz = a[i + 1]![1] - az;
    for (let j = 0; j + 1 < b.length; j++) {
      const [bx, bz] = b[j]!;
      const qx = b[j + 1]![0] - bx;
      const qz = b[j + 1]![1] - bz;
      const d = rx * qz - rz * qx;
      if (Math.abs(d) < 1e-9) continue;
      const s = ((bx - ax) * qz - (bz - az) * qx) / d;
      const t = ((bx - ax) * rz - (bz - az) * rx) / d;
      if (s >= 0 && s <= 1 && t >= 0 && t <= 1) out.push({ x: ax + rx * s, z: az + rz * s, s: i + s, t: j + t });
    }
  }
  return out;
}

/** One polygon from its sides, each cut where it meets the next. */
function joinSides(sides: P[][]): P[] | null {
  const long = sides.map((s): P[] => {
    const ext = (a: P, b: P): P => {
      const l = Math.hypot(a[0] - b[0], a[1] - b[1]);
      return [a[0] + ((a[0] - b[0]) / l) * 25, a[1] + ((a[1] - b[1]) / l) * 25];
    };
    return [ext(s[0]!, s[1]!), ...s, ext(s[s.length - 1]!, s[s.length - 2]!)];
  });
  const from: number[] = [];
  const to: number[] = [];
  const corner: P[] = [];
  for (let k = 0; k < 4; k++) {
    const x = crossings(long[k]!, long[(k + 1) % 4]!).sort((p, q) => q.s - p.s)[0];
    if (!x) return null;
    to[k] = x.s;
    from[(k + 1) % 4] = x.t;
    corner[k] = [x.x, x.z];
  }
  const out: P[] = [];
  for (let k = 0; k < 4; k++) {
    if (to[k]! <= from[k]!) return null;
    out.push(corner[(k + 3) % 4]!);
    for (let q = Math.ceil(from[k]! + 1e-6); q < to[k]! - 1e-6; q++) out.push(long[k]![q]!);
  }
  return out;
}

export function inside(p: readonly P[], x: number, z: number): boolean {
  let c = false;
  for (let i = 0, j = p.length - 1; i < p.length; j = i++) {
    const a = p[i]!;
    const b = p[j]!;
    if (a[1] > z !== b[1] > z && x < ((b[0] - a[0]) * (z - a[1])) / (b[1] - a[1]) + a[0]) c = !c;
  }
  return c;
}

/** The largest turned rectangle in a polygon, on a grid of about a metre and a half. */
export function bestRect(p: readonly P[]): { x: number; z: number; w: number; d: number; deg: number } {
  let best = { x: 0, z: 0, w: 0, d: 0, deg: 0 };
  for (let deg = 0; deg < 90; deg += 3) {
    const c = Math.cos((deg * Math.PI) / 180);
    const s = Math.sin((deg * Math.PI) / 180);
    const q = p.map((v): P => [c * v[0] + s * v[1], c * v[1] - s * v[0]]);
    const x0 = Math.min(...q.map((v) => v[0]));
    const z0 = Math.min(...q.map((v) => v[1]));
    const w = Math.max(...q.map((v) => v[0])) - x0;
    const d = Math.max(...q.map((v) => v[1])) - z0;
    const step = Math.max(1.5, Math.sqrt((w * d) / 1600));
    const nx = Math.floor(w / step);
    const nz = Math.floor(d / step);
    const h = new Int32Array(nx);
    for (let j = 0; j < nz; j++) {
      for (let i = 0; i < nx; i++) h[i] = inside(q, x0 + (i + 0.5) * step, z0 + (j + 0.5) * step) ? h[i]! + 1 : 0;
      for (let i = 0; i < nx; i++) {
        let m = h[i]!;
        for (let k = i; k < nx && m > 0; k++) {
          m = Math.min(m, h[k]!);
          if (m * (k - i + 1) * step * step <= best.w * best.d) continue;
          const cx = x0 + ((i + k + 1) / 2) * step;
          const cz = z0 + (j + 1 - m / 2) * step;
          best = { x: c * cx - s * cz, z: s * cx + c * cz, w: (k - i + 1) * step, d: m * step, deg };
        }
      }
    }
  }
  return best;
}

/** The bearing (radians, atan2(dz, dx)) a street leaves a junction in, over its first 9 m. */
export function leaves(s: PlanStreet, fromA: boolean): number {
  const p = fromA ? s.pts : [...s.pts].reverse();
  let left = 9;
  for (let k = 1; k < p.length; k++) {
    const l = Math.hypot(p[k]![0] - p[k - 1]![0], p[k]![1] - p[k - 1]![1]);
    if (l >= left || k === p.length - 1) {
      const t = Math.min(1, left / l);
      return Math.atan2(p[k - 1]![1] + (p[k]![1] - p[k - 1]![1]) * t - p[0]![1], p[k - 1]![0] + (p[k]![0] - p[k - 1]![0]) * t - p[0]![0]);
    }
    left -= l;
  }
  return 0;
}

export interface Arm {
  dir: 'N' | 'E' | 'S' | 'W';
  street: PlanStreet;
  bearing: number;
}
export function armsOf(n: PlanNode): Arm[] {
  return (['N', 'E', 'S', 'W'] as const).flatMap((dir) => {
    const street = n.arms[dir];
    return street ? [{ dir, street, bearing: leaves(street, dir === 'E' || dir === 'S') }] : [];
  });
}

/** Metres of lanes between a street's two zebras: its length without its junctions' corners (streets.ts, trimA). */
export function laneRun(s: PlanStreet, nodes: readonly PlanNode[]): number {
  let run = len(s.pts) - 2 * CROSSWALK_W;
  for (const n of nodes) {
    const arms = armsOf(n);
    const me = arms.find((a) => a.street === s);
    if (!me) continue;
    if (n.i === CANAL_LINE) {
      run -= CANAL_W / 2;
      continue;
    }
    let trim = 0;
    for (const o of arms) {
      const t = Math.abs(Math.atan2(Math.sin(o.bearing - me.bearing), Math.cos(o.bearing - me.bearing)));
      if (o !== me && t < 2.6) trim = Math.max(trim, (o.street.width / 2 + (s.width / 2) * Math.cos(t)) / Math.sin(t));
    }
    run -= trim;
  }
  return run;
}

/** The tightest radius along a line: of the circle through each place on it and those 6 m either side. */
export function tightest(p: readonly P[]): number {
  const cum = [0];
  for (let k = 1; k < p.length; k++) cum.push(cum[k - 1]! + Math.hypot(p[k]![0] - p[k - 1]![0], p[k]![1] - p[k - 1]![1]));
  const total = cum[cum.length - 1]!;
  const at = (s: number): P => {
    let k = 1;
    while (k < p.length - 1 && cum[k]! < s) k++;
    const t = (s - cum[k - 1]!) / (cum[k]! - cum[k - 1]!);
    return [p[k - 1]![0] + (p[k]![0] - p[k - 1]![0]) * t, p[k - 1]![1] + (p[k]![1] - p[k - 1]![1]) * t];
  };
  let r = Infinity;
  for (let s = 6; s <= total - 6; s += 1) {
    const [a, b, c] = [at(s - 6), at(s), at(s + 6)];
    const area2 = Math.abs((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]));
    if (area2 > 1e-6) r = Math.min(r, (Math.hypot(b[0] - a[0], b[1] - a[1]) * Math.hypot(c[0] - b[0], c[1] - b[1]) * Math.hypot(c[0] - a[0], c[1] - a[1])) / (2 * area2));
  }
  return r;
}
