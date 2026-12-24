// The land outside the streets (no three.js): what lies between the kerbs that belong to no block and the water, cut into
// small pieces that follow the pavement's edge on one side and the coast on the other, each corner knowing how far along its
// kerb it lies, how far out from the pavement and how far from the quay. The ground (ground.ts) lays the promenade, the
// boardwalk and the lawns towards the rocks with it, and what stands there (promenade.ts) is placed by the same kerbs.

import { BOARDWALK_W, CURB_H, SIDEWALK_W } from '../../world/constants';
import { inPlanRect } from '../../world/frame';
import { GREEN_WALK, greenPaths } from '../../world/greens';
import { rectContains, type CityLayout, type GroundPatch } from '../../world/layout';
import { nearestOnLine, OutlineIndex } from '../../world/outline';
import type { StaticWorld } from '../../world/staticWorld';
import { riseAt } from '../../world/terrain';
import type { Kerb } from '../../world/streets';
import { Curve, KerbLine, type P } from './shapes';

/** The squares (m) a NearIndex sorts its curves' pieces into. */
const SQUARE = 16;

/** Which piece of many curves lies nearest a point, up to `reach` m away. */
export class NearIndex {
  private readonly squares = new Map<number, number[]>();

  /** `keep`: which pieces count (all of them when left out). */
  constructor(
    private readonly curves: readonly Curve[],
    readonly reach: number,
    keep: (curve: number, piece: number) => boolean = () => true,
  ) {
    curves.forEach((c, n) => {
      for (let i = 0; i + 1 < c.s.length; i++) {
        if (!keep(n, i)) continue;
        const j = (i + 1) % c.n;
        const [ax, az, bx, bz] = [c.pts[2 * i]!, c.pts[2 * i + 1]!, c.pts[2 * j]!, c.pts[2 * j + 1]!];
        const at = (v: number) => Math.floor(v / SQUARE);
        for (let z = at(Math.min(az, bz) - reach); z <= at(Math.max(az, bz) + reach); z++) for (let x = at(Math.min(ax, bx) - reach); x <= at(Math.max(ax, bx) + reach); x++) {
          const key = z * 4096 + x;
          const list = this.squares.get(key);
          if (list) list.push(n, i);
          else this.squares.set(key, [n, i]);
        }
      }
    });
  }

  /** The nearest curve, metres along it, and how far (m) the point lies to its right; null beyond the reach. */
  near(x: number, z: number): { curve: number; s: number; right: number } | null {
    const list = this.squares.get(Math.floor(z / SQUARE) * 4096 + Math.floor(x / SQUARE));
    if (!list) return null;
    let best = this.reach * this.reach;
    let out: { curve: number; s: number; right: number } | null = null;
    let square = -1;
    for (let k = 0; k < list.length; k += 2) {
      const c = this.curves[list[k]!]!;
      const i = list[k + 1]!;
      const j = (i + 1) % c.n;
      const l = c.s[i + 1]! - c.s[i]!;
      const dx = (c.pts[2 * j]! - c.pts[2 * i]!) / l;
      const dz = (c.pts[2 * j + 1]! - c.pts[2 * i + 1]!) / l;
      const rx = x - c.pts[2 * i]!;
      const rz = z - c.pts[2 * i + 1]!;
      const t = Math.max(0, Math.min(l, rx * dx + rz * dz));
      const d2 = (rx - dx * t) ** 2 + (rz - dz * t) ** 2;
      if (d2 > best + 1e-6) continue;
      // Two pieces as near share the corner the point lies off: the one it lies squarer to says which side it is on.
      const off = rz * dx - rx * dz;
      if (out && d2 > best - 1e-6 && Math.abs(off) <= square) continue;
      best = Math.min(best, d2);
      square = Math.abs(off);
      out = { curve: list[k]!, s: c.s[i]! + t, right: off >= 0 ? Math.sqrt(d2) : -Math.sqrt(d2) };
    }
    return out;
  }
}

/** A kerb of no block, as it is paved. */
export interface OuterKerb {
  line: KerbLine;
  kind: Kerb['kind'];
}

const outer = new WeakMap<CityLayout, { kerbs: OuterKerb[]; index: NearIndex }>();

/** The kerbs of no block, and which of them is nearest. */
export function outerKerbs(layout: CityLayout): { kerbs: OuterKerb[]; index: NearIndex } {
  let k = outer.get(layout);
  if (!k) {
    const kerbs = layout.kerbs.map((q) => ({ line: new KerbLine(q.pts, q.closed, q.back), kind: q.kind }));
    outer.set(layout, (k = { kerbs, index: new NearIndex(kerbs.map((q) => q.line), 56) }));
  }
  return k;
}

const coasts = new WeakMap<CityLayout, { curves: Curve[]; quay: NearIndex; rock: NearIndex }>();

/** The coast's curves, and how far off their quays and their rocks are. */
export function coastCurves(layout: CityLayout): { curves: Curve[]; quay: NearIndex; rock: NearIndex } {
  let k = coasts.get(layout);
  if (!k) {
    const curves = layout.coast.map((c) => new Curve(c.pts, true));
    const of = (...kinds: string[]) => new NearIndex(curves, 40, (c, i) => kinds.includes(layout.coast[c]!.edge[i]!));
    coasts.set(layout, (k = { curves, quay: of('quay'), rock: of('rock', 'cliff') }));
  }
  return k;
}

/** The sand's edge at z along one of the beach's two lines: x, or null past its ends. */
export function beachX(line: Float64Array, z: number): number | null {
  for (let k = 0; k + 3 < line.length; k += 2) {
    const [z0, z1] = [line[k + 1]!, line[k + 3]!];
    if (z >= z0 && z <= z1) return line[k]! + ((line[k + 2]! - line[k]!) * (z - z0)) / (z1 - z0);
  }
  return null;
}

/** On a plan the lawns of Azura Point follow its coast (shoreLand), not the grid's rectangles. */
export const isPointLawn = (layout: CityLayout, g: GroundPatch): boolean =>
  layout.shape !== null && g.kind === 'grass' && layout.headlands.some((h) => h.name === 'Azura Point' && h.rects.some((r) => rectContains(r, (g.rect.minX + g.rect.maxX) / 2, (g.rect.minZ + g.rect.maxZ) / 2)));

/** A corner of a piece of that land. */
export interface ShorePoint extends P {
  y: number;
  /** Metres along the nearest kerb, out from its pavement, and in from the quay's edge. */
  a: number;
  d: number;
  left: number;
  /** How far (m) inside the lawn it lies, below 0 outside. */
  lawn: number;
}

/** How far (m) it is from (x, z) to the nearest quay and to the nearest rocky shore. */
function toCoast(layout: CityLayout, x: number, z: number): { left: number; rocks: number } {
  const { quay, rock } = coastCurves(layout);
  const near = (i: NearIndex) => Math.abs(i.near(x, z)?.right ?? i.reach);
  return { left: near(quay), rocks: near(rock) };
}

/**
 * How far (m) inside a lawn between the outer kerbs and the water (x, z) lies on a plan, below 0 outside: `d` m out from the
 * pavement of the ring road (`ring`) or of a street by a bay. A bay's shore is a green with a walk along the water
 * (world/greens.ts; its paths lie on the lawn, ground.ts); the docks and the canal are paved to their edge.
 */
function lawnIn(layout: CityLayout, x: number, z: number, d: number, ring: boolean, { left, rocks } = toCoast(layout, x, z)): number {
  if (ring) return Math.min(d - LAWN_FROM, Math.max((left - rocks) * 0.7, left - INLAND, Math.min(d - DEEP.from, left - DEEP.short)));
  if (layout.shape!.seaName(x, z) === 'Port Basin') return -FAR;
  return Math.min(d - 0.05, Math.min(left, rocks) - GREEN_WALK);
}

/** The same at any place of the city, for what grows there: clear of the paths too. */
export function shoreLawn(layout: CityLayout, x: number, z: number): number {
  const { kerbs, index } = outerKerbs(layout);
  const n = index.near(x, z);
  if (!layout.shape?.isLand(x, z) || !n || n.right < SIDEWALK_W || (beachX(layout.beach.top, z) ?? Infinity) - BOARDWALK_W - 12 < x) return -FAR;
  let lawn = lawnIn(layout, x, z, n.right - SIDEWALK_W, kerbs[n.curve]!.kind === 'ring');
  if (lawn > 0) for (const p of greenPaths(layout)) if (Math.hypot(p.pts[0]! - x, p.pts[1]! - z) < 50) lawn = Math.min(lawn, nearestOnLine(p.pts, x, z).d - p.width / 2);
  return lawn;
}

export interface ShorePiece {
  kind: 'paved' | 'lawn' | 'boards';
  ring: ShorePoint[];
  /** Whether it lies on a rise. */
  steep: boolean;
}

/** The pieces' size (m): the lattice the ground over a rise is drawn on, too (ground.ts). */
const CELL = 2;
/** Where a rocky shore's lawn begins, m out from the ring road's pavement: past the cycle path and its band of setts. */
const LAWN_FROM = 12.8;
/** Behind a quay the promenade gives way to lawn this far out, short of the water by this much. */
const DEEP = { from: 26, short: 9 } as const;
/** Farther than this (m) from any quay there is no promenade to pave, only the park: the middle of Azura Point. */
const INLAND = 30;
/** Paving past the reach of any kerb. */
const FAR = 60;
/** The pattern of plain slabs begins this far out (promenade.ts): a quay in a bay or a dock has no cycle path. */
const PLAIN = 13.4;

/** What of a ring lies on the side of the line through q along (dx, dz) that is `side` (1: its right). */
function half(ring: readonly P[], q: P, dx: number, dz: number, side: 1 | -1): P[] {
  const f = (p: P) => side * ((p.z - q.z) * dx - (p.x - q.x) * dz);
  const out: P[] = [];
  ring.forEach((a, i) => {
    const b = ring[(i + 1) % ring.length]!;
    const [fa, fb] = [f(a), f(b)];
    if (fa >= 0) out.push(a);
    if (fa < 0 !== fb < 0) out.push({ x: a.x + ((b.x - a.x) * fa) / (fa - fb), z: a.z + ((b.z - a.z) * fa) / (fa - fb) });
  });
  return out;
}

/** What of a closed curve's inside lies in the box. */
function within(pts: Float64Array, x0: number, z0: number, x1: number, z1: number): P[] {
  let ring: P[] = [];
  for (let k = 0; k < pts.length; k += 2) ring.push({ x: pts[k]!, z: pts[k + 1]! });
  for (const [q, dx, dz] of [[{ x: x0, z: z0 }, 1, 0], [{ x: x1, z: z0 }, 0, 1], [{ x: x1, z: z1 }, -1, 0], [{ x: x0, z: z1 }, 0, -1]] as const) ring = half(ring, q, dx, dz, 1);
  return ring;
}

/** Every piece of the land outside the streets, east of the county's bounds. */
export function shoreLand(world: StaticWorld): ShorePiece[] {
  const { layout, roads } = world;
  const { bounds: b, beach, rises } = layout;
  const { kerbs, index } = outerKerbs(layout);
  const { curves } = coastCurves(layout);
  const land = new OutlineIndex(layout.coast.map((c) => c.pts));
  const blocks = new OutlineIndex(layout.blocks.map((q) => q.outline));
  // What is laid as a patch of its own is left to it.
  const patches = layout.ground.filter((g) => g.rect.minX >= b.landMinX && !isPointLawn(layout, g) && !blocks.contains((g.rect.minX + g.rect.maxX) / 2, (g.rect.minZ + g.rect.maxZ) / 2) && g.frame.rot === 0);

  // The lattice, with a line wherever something straight ends: on the grid no piece is cut but by them.
  const box = { x0: Infinity, z0: Infinity, x1: -Infinity, z1: -Infinity };
  for (const c of curves) for (let i = 0; i < c.n; i++) {
    box.x0 = Math.max(b.landMinX, Math.min(box.x0, c.pts[2 * i]!));
    box.x1 = Math.max(box.x1, c.pts[2 * i]!);
    box.z0 = Math.min(box.z0, c.pts[2 * i + 1]!);
    box.z1 = Math.max(box.z1, c.pts[2 * i + 1]!);
  }
  const straight = [...roads.mouths, ...patches.map((g) => g.rect)];
  const flat = layout.shape ? [] : [...curves, ...kerbs.map((k) => new Curve(k.line.inner))].flatMap((c) => Array.from({ length: c.n }, (_, i) => [c.pts[2 * i]!, c.pts[2 * i + 1]!] as const).filter((_, i) => { const p = c.dir(c.s[Math.max(0, i - 1)]! + 1e-4); const q = c.dir(Math.min(c.length - 1e-4, c.s[i]! + 1e-4)); return Math.abs(p.x * q.z - p.z * q.x) > 0.01; }));
  const lines = (lo: number, hi: number, at: number[]) => {
    const out = at.filter((v) => v > lo && v < hi);
    for (let v = Math.floor(lo / CELL) * CELL; v < hi + CELL; v += CELL) out.push(v);
    return out.sort((p, q) => p - q).filter((v, i, all) => i === 0 || v - all[i - 1]! > 1e-6);
  };
  const xs = lines(box.x0, box.x1, [b.landMinX, ...straight.flatMap((r) => [r.minX, r.maxX]), ...flat.map((p) => p[0]), ...(layout.shape ? [] : [beach.top[0]!])]);
  const zs = lines(box.z0, box.z1, [...straight.flatMap((r) => [r.minZ, r.maxZ]), ...flat.map((p) => p[1])]);

  // Which of its cells the coast runs through.
  const cols = xs.length - 1;
  const cut = new Map<number, Set<number>>();
  const after = (at: number[], v: number) => { let lo = 0; let hi = at.length - 1; while (lo < hi) { const m = (lo + hi) >> 1; if (at[m]! >= v) hi = m; else lo = m + 1; } return lo; };
  if (layout.shape) curves.forEach((c, q) => { for (let i = 0; i < c.n; i++) {
    const j = (i + 1) % c.n;
    const [ax, az, bx, bz] = [c.pts[2 * i]!, c.pts[2 * i + 1]!, c.pts[2 * j]!, c.pts[2 * j + 1]!];
    const n = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / CELL));
    for (let k = 0; k < n; k++) {
      const [px, pz, qx, qz] = [ax + ((bx - ax) * k) / n, az + ((bz - az) * k) / n, ax + ((bx - ax) * (k + 1)) / n, az + ((bz - az) * (k + 1)) / n];
      for (let z = after(zs, Math.min(pz, qz)) - 1; z < after(zs, Math.max(pz, qz)) + 1; z++) for (let x = after(xs, Math.min(px, qx)) - 1; x < after(xs, Math.max(px, qx)) + 1; x++) {
        const at = z * cols + x;
        (cut.get(at) ?? cut.set(at, new Set()).get(at)!).add(q);
      }
    }
  } });
  // The lattice's corners, each one object: four cells ask for what is known of it.
  const corners: P[] = [];
  const corner = (i: number, j: number): P => (corners[j * xs.length + i] ??= { x: xs[i]!, z: zs[j]! });
  const known = new Map<P, { left: number; rocks: number; y: number }>();
  const know = (p: P) => {
    const k = known.get(p) ?? { ...toCoast(layout, p.x, p.z), y: CURB_H + riseAt(rises, p.x, p.z) };
    known.set(p, k);
    return k;
  };

  const point = (p: P, centre: { curve: number; s: number } | null, ring: boolean): ShorePoint => {
    let a = p.x;
    let d = FAR;
    if (centre) {
      // By the stretch of kerb the piece's middle is nearest, so the pattern does not jump within a piece.
      const line = kerbs[centre.curve]!.line;
      const q = line.closed && (centre.s < 5 || centre.s > line.length - 5) ? line.near(p.x, p.z) : line.near(p.x, p.z, Math.max(0, centre.s - 5), Math.min(line.length, centre.s + 5));
      a = q.s;
      d = q.right - SIDEWALK_W;
    }
    const k = know(p);
    const lawn = layout.shape ? lawnIn(layout, p.x, p.z, d, ring, k) : -FAR;
    return { x: p.x, z: p.z, y: k.y, a, d: ring ? d : d + PLAIN, left: k.left, lawn };
  };

  const out: ShorePiece[] = [];
  for (let j = 0; j + 1 < zs.length; j++) for (let i = 0; i + 1 < xs.length; i++) {
    const [x0, x1, z0, z1] = [xs[i]!, xs[i + 1]!, zs[j]!, zs[j + 1]!];
    const [cx, cz] = [(x0 + x1) / 2, (z0 + z1) / 2];
    if (cx < b.landMinX) continue;
    const onCoast = cut.get(j * cols + i);
    if (!onCoast && !land.contains(cx, cz)) continue;
    if (blocks.contains(cx, cz) || roads.isOnRoad(cx, cz) || roads.mouths.some((m) => rectContains(m, cx, cz)) || patches.some((g) => inPlanRect(g.frame, g.rect, cx, cz))) continue;
    let rings: P[][] = onCoast ? [...onCoast].map((c) => within(curves[c]!.pts, x0, z0, x1, z1)) : [[corner(i, j), corner(i + 1, j), corner(i + 1, j + 1), corner(i, j + 1)]];
    const top = beachX(beach.top, cz);
    if (top !== null && x1 > top - 1) {
      const [p, q] = [beachX(beach.top, z0) ?? top, beachX(beach.top, z1) ?? top];
      const l = Math.hypot(q - p, z1 - z0);
      rings = rings.map((r) => half(r, { x: p, z: z0 }, (q - p) / l, (z1 - z0) / l, 1));
    }
    const near = index.near(cx, cz);
    if (near && Math.abs(near.right) < SIDEWALK_W + CELL) {
      if (near.right < 0) continue;
      const line = kerbs[near.curve]!.line;
      const [p, q] = [line.backAt(Math.max(0, near.s - 0.5)), line.backAt(line.closed ? near.s + 0.5 : Math.min(line.length - 1e-6, near.s + 0.5))];
      const l = Math.hypot(q.x - p.x, q.z - p.z);
      if (l > 1e-4) rings = rings.map((r) => half(r, p, (q.x - p.x) / l, (q.z - p.z) / l, 1));
    }
    const boards = top !== null && cx > top - BOARDWALK_W - 12;
    const ringRoad = !near || kerbs[near.curve]!.kind === 'ring';
    for (const r of rings) {
      if (r.length < 3) continue;
      const pts = r.map((p) => point(p, near, ringRoad));
      const steep = pts.some((p) => p.y > CURB_H + 1e-4);
      if (boards) out.push({ kind: 'boards', ring: pts, steep });
      else {
        if (pts.some((p) => p.lawn < 0.3)) out.push({ kind: 'paved', ring: pts, steep });
        if (pts.some((p) => p.lawn > -0.1)) out.push({ kind: 'lawn', ring: pts, steep });
      }
    }
  }
  return out;
}
