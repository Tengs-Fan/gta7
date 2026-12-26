// Where the city's land ends, for the sea (render/sea.ts, render/seaShelter.ts): the depth over the beach's sand and off its
// ends, how far a point lies from a wall and from the land, and all of it baked into one small texture the sea's shader reads.
// Everything is measured from the layout's coast and beach, whatever their shape. No three.js here.

import { CURB_H, SAND_DROP, SEABED_Y, WATER_Y } from '../world/constants';
import { waterAt, type CityLayout } from '../world/layout';
import { OutlineIndex } from '../world/outline';

/** The sand's drop-off into deep water past the beach's end (CityView.buildCoast), m. */
export const DROP_OFF = 25;
/** The map's texel (m), and how far (m) it reaches past the coast: the drawn shelf has fallen to the abyss by there. */
export const SHORE_CELL = 2;
const SHORE_MARGIN = 230;
/** How far (m) the coves' still water and the open sea run into each other at their mouths. */
const SHUT_SOFT = 24;
/** The sand's shallows end this far (m) off the beach's ends, and the surf this far. */
const OFF_END = 40;
const SURF_END = 4;

const clamp = (v: number, a: number, b: number): number => Math.min(b, Math.max(a, v));
const smooth = (a: number, b: number, x: number): number => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

/** x at z along one of the beach's two lines (x, z pairs, z growing), its ends' past them. */
function xAt(line: Float64Array, z: number): number {
  let k = 2;
  while (k + 2 < line.length && line[k + 1]! < z) k += 2;
  const f = clamp((z - line[k - 1]!) / (line[k + 1]! - line[k - 1]!), 0, 1);
  return line[k - 2]! + (line[k]! - line[k - 2]!) * f;
}

/** The baked map: row by row along +x, the rows going +z, each texel's four values at its centre. */
export interface ShoreMap {
  minX: number;
  minZ: number;
  nx: number;
  nz: number;
  /** Depth (m), metres out from the nearest wall, metres out from the land and its sand (both less than 0 inside), and the surf's share or, below 0, how enclosed the water is. */
  data: Float32Array;
}

export class SeaShore {
  private readonly top: Float64Array;
  private readonly foot: Float64Array;
  /** The heights the beach runs between, and the sand's mean top: the breakers keep step with the swell over a beach that begins there. */
  readonly z0: number;
  readonly z1: number;
  readonly beachX: number;
  private baked: ShoreMap | null = null;

  constructor(private readonly layout: CityLayout) {
    this.top = layout.beach.top;
    this.foot = layout.beach.foot;
    this.z0 = this.top[1]!;
    this.z1 = this.top[this.top.length - 1]!;
    let area = 0;
    for (let k = 2; k < this.top.length; k += 2) area += ((this.top[k]! + this.top[k - 2]!) / 2) * (this.top[k + 1]! - this.top[k - 1]!);
    this.beachX = area / (this.z1 - this.z0);
  }

  /** The nearest spot of the sand and its drop-off: how far away, and how deep the bed lies there. */
  private sand(x: number, z: number): { out: number; bed: number } {
    const zc = clamp(z, this.z0, this.z1);
    const [top, foot] = [xAt(this.top, zc), xAt(this.foot, zc)];
    const xc = clamp(x, top, foot + DROP_OFF);
    const end = CURB_H - SAND_DROP;
    const bed = xc <= foot ? CURB_H - ((xc - top) / (foot - top)) * SAND_DROP : end + (SEABED_Y - end) * ((xc - foot) / DROP_OFF);
    return { out: Math.hypot(x - xc, z - zc), bed };
  }

  /** The water's depth over the beach's slope, its drop-off and the deep. */
  depth(x: number, z: number): number {
    const { out, bed } = this.sand(x, z);
    const shelf = WATER_Y - bed;
    return shelf + (WATER_Y - SEABED_Y - shelf) * smooth(0, OFF_END, out);
  }

  /** 1 where the surf bands and the swash may run, fading to 0 off the beach. */
  onBeach(x: number, z: number): number {
    return 1 - smooth(0, SURF_END, this.sand(x, z).out);
  }

  /** The map (baked when first asked for). */
  get map(): ShoreMap {
    return (this.baked ??= this.bake());
  }

  /** Distance (m) out from the land and its sand, 0 on them; past the map's edge, on from there. */
  outside(x: number, z: number): number {
    const m = this.map;
    const u = clamp((x - m.minX) / SHORE_CELL - 0.5, 0, m.nx - 1);
    const v = clamp((z - m.minZ) / SHORE_CELL - 0.5, 0, m.nz - 1);
    const [i, j] = [Math.min(m.nx - 2, Math.floor(u)), Math.min(m.nz - 2, Math.floor(v))];
    const [fu, fv] = [u - i, v - j];
    const at = (di: number, dj: number) => m.data[((j + dj) * m.nx + i + di) * 4 + 2]!;
    const d = (at(0, 0) * (1 - fu) + at(1, 0) * fu) * (1 - fv) + (at(0, 1) * (1 - fu) + at(1, 1) * fu) * fv;
    return Math.max(0, d + Math.hypot(x - (m.minX + (u + 0.5) * SHORE_CELL), z - (m.minZ + (v + 0.5) * SHORE_CELL)));
  }

  /** How far each texel lies in the water cut into the land, 0 (the open sea) to 1: its share of the water within SHUT_SOFT m. */
  private enclosed(land: OutlineIndex, minX: number, minZ: number, nx: number, nz: number): Float32Array {
    const { layout } = this;
    const out = new Float32Array(nx * nz);
    const r = SHUT_SOFT / SHORE_CELL;
    const [i1, j1] = [nx - 1, nz - 1];
    const cell = (v: number, min: number) => Math.floor((v - min) / SHORE_CELL);
    for (const w of layout.water) {
      const [x0, x1] = [Math.max(0, cell(w.bounds.minX, minX) - 2 * r), Math.min(i1, cell(w.bounds.maxX, minX) + 2 * r)];
      const [z0, z1] = [Math.max(0, cell(w.bounds.minZ, minZ) - 2 * r), Math.min(j1, cell(w.bounds.maxZ, minZ) + 2 * r)];
      const [cols, rows] = [x1 - x0 + 1, z1 - z0 + 1];
      let own = new Float32Array(cols * rows);
      let wet = new Float32Array(cols * rows);
      for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
        const [x, z] = [minX + (x0 + i + 0.5) * SHORE_CELL, minZ + (z0 + j + 0.5) * SHORE_CELL];
        const at = waterAt(layout, x, z);
        if (at === w) own[j * cols + i] = 1;
        if (at || !land.contains(x, z)) wet[j * cols + i] = 1;
      }
      for (const across of [true, false]) [own, wet] = [boxSum(own, cols, rows, r, across), boxSum(wet, cols, rows, r, across)];
      for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
        const [q, k] = [j * cols + i, (z0 + j) * nx + x0 + i];
        if (own[q]!) out[k] = Math.max(out[k]!, own[q]! / wet[q]!);
      }
    }
    return out;
  }

  private bake(): ShoreMap {
    const { coast } = this.layout;
    const box = { x0: Infinity, z0: Infinity, x1: -Infinity, z1: -Infinity };
    for (const { pts } of coast) for (let k = 0; k < pts.length; k += 2) {
      box.x0 = Math.min(box.x0, pts[k]!);
      box.x1 = Math.max(box.x1, pts[k]!);
      box.z0 = Math.min(box.z0, pts[k + 1]!);
      box.z1 = Math.max(box.z1, pts[k + 1]!);
    }
    const from = (v: number) => Math.floor((v - SHORE_MARGIN) / SHORE_CELL) * SHORE_CELL;
    const [minX, minZ] = [from(box.x0), from(box.z0)];
    const nx = Math.ceil((box.x1 + SHORE_MARGIN - minX) / SHORE_CELL);
    const nz = Math.ceil((box.z1 + SHORE_MARGIN - minZ) / SHORE_CELL);
    const data = new Float32Array(nx * nz * 4);
    const land = new OutlineIndex(coast.map((c) => c.pts));
    const edges = (wall: boolean) => coast.flatMap(({ pts, edge }) => edge.flatMap((kind, k) => {
      const q = (2 * k + 2) % pts.length;
      return wall && kind === 'beach' ? [] : [[pts[2 * k]!, pts[2 * k + 1]!, pts[q]!, pts[q + 1]!] as const];
    }));
    const walls = distances(edges(true), minX, minZ, nx, nz);
    const all = distances(edges(false), minX, minZ, nx, nz);
    const deep = WATER_Y - SEABED_Y;
    const shut = this.enclosed(land, minX, minZ, nx, nz);
    const beachBox = { x0: Math.min(...this.top.filter((_, k) => k % 2 === 0)) - OFF_END, x1: Math.max(...this.foot.filter((_, k) => k % 2 === 0)) + DROP_OFF + OFF_END };
    for (let j = 0; j < nz; j++) {
      const z = minZ + (j + 0.5) * SHORE_CELL;
      const near = z > this.z0 - OFF_END && z < this.z1 + OFF_END;
      for (let i = 0; i < nx; i++) {
        const x = minX + (i + 0.5) * SHORE_CELL;
        const k = j * nx + i;
        const side = land.contains(x, z) ? -1 : 1;
        const sand = near && x > beachBox.x0 && x < beachBox.x1;
        data[k * 4] = sand ? this.depth(x, z) : deep;
        data[k * 4 + 1] = side * walls[k]!;
        data[k * 4 + 2] = side * all[k]!;
        data[k * 4 + 3] = (sand && this.onBeach(x, z)) || 0 - shut[k]!;
      }
    }
    return { minX, minZ, nx, nz, data };
  }
}

/** Every texel's sum over the `r` texels either side of it along the rows (`across`) or the columns. */
function boxSum(a: Float32Array, cols: number, rows: number, r: number, across: boolean): Float32Array<ArrayBuffer> {
  const out = new Float32Array(a.length);
  const [n, step, lines, next] = across ? [cols, 1, rows, cols] : [rows, cols, cols, 1];
  for (let l = 0; l < lines; l++) {
    let sum = 0;
    for (let i = 0; i < Math.min(r, n); i++) sum += a[l * next + i * step]!;
    for (let i = 0; i < n; i++) {
      if (i + r < n) sum += a[l * next + (i + r) * step]!;
      if (i - r > 0) sum -= a[l * next + (i - r - 1) * step]!;
      out[l * next + i * step] = sum;
    }
  }
  return out;
}

/** Distance (m) from every texel's centre to the nearest of `segs`: each texel asks its neighbours for theirs, down and up the map. */
function distances(segs: ReadonlyArray<readonly [number, number, number, number]>, minX: number, minZ: number, nx: number, nz: number): Float32Array {
  const d2 = new Float32Array(nx * nz).fill(Infinity);
  const own = new Int32Array(nx * nz).fill(-1);
  // Each edge competes for many texels. Reuse its direction and squared length across both sweeps.
  const edges = segs.map(([ax, az, bx, bz]) => {
    const dx = bx - ax, dz = bz - az;
    return { ax, az, dx, dz, len2: Math.max(1e-9, dx * dx + dz * dz) };
  });
  const ask = (i: number, j: number, n: number) => {
    const e = edges[n]!;
    const px = minX + (i + 0.5) * SHORE_CELL - e.ax;
    const pz = minZ + (j + 0.5) * SHORE_CELL - e.az;
    const t = clamp((px * e.dx + pz * e.dz) / e.len2, 0, 1);
    const d = (px - e.dx * t) ** 2 + (pz - e.dz * t) ** 2;
    const k = j * nx + i;
    if (d < d2[k]!) {
      d2[k] = d;
      own[k] = n;
    }
  };
  segs.forEach(([ax, az, bx, bz], n) => {
    const steps = Math.ceil(Math.hypot(bx - ax, bz - az) / SHORE_CELL) + 1;
    for (let s = 0; s <= steps; s++) {
      const i = Math.floor((ax + ((bx - ax) * s) / steps - minX) / SHORE_CELL);
      const j = Math.floor((az + ((bz - az) * s) / steps - minZ) / SHORE_CELL);
      for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) ask(i + di, j + dj, n);
    }
  });
  const from = (i: number, j: number, di: number, dj: number) => {
    const ii = i + di, jj = j + dj;
    if (ii < 0 || ii >= nx || jj < 0 || jj >= nz) return;
    const n = own[jj * nx + ii]!;
    if (n >= 0 && n !== own[j * nx + i]) ask(i, j, n);
  };
  for (let j = 0; j < nz; j++) {
    for (let i = 0; i < nx; i++) { from(i, j, -1, 0); from(i, j, -1, -1); from(i, j, 0, -1); from(i, j, 1, -1); }
    for (let i = nx - 1; i >= 0; i--) from(i, j, 1, 0);
  }
  for (let j = nz - 1; j >= 0; j--) {
    for (let i = nx - 1; i >= 0; i--) { from(i, j, 1, 0); from(i, j, 1, 1); from(i, j, 0, 1); from(i, j, -1, 1); }
    for (let i = 0; i < nx; i++) from(i, j, -1, 0);
  }
  for (let k = 0; k < d2.length; k++) d2[k] = Math.sqrt(d2[k]!);
  return d2;
}

const shoresOf = new WeakMap<CityLayout, SeaShore>();

/** The layout's shore (made once). */
export function seaShore(layout: CityLayout): SeaShore {
  let s = shoresOf.get(layout);
  if (!s) shoresOf.set(layout, (s = new SeaShore(layout)));
  return s;
}
