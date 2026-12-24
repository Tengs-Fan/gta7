// Small geometry accumulator used to merge thousands of boxes and quads into
// a handful of BufferGeometries (one per material).

import * as THREE from 'three';
import { IDENTITY, worldX, worldZ, type Frame } from '../world/frame';

export type RGB = readonly [number, number, number];

export function hexToRgb(hex: number): RGB {
  return [((hex >> 16) & 255) / 255, ((hex >> 8) & 255) / 255, (hex & 255) / 255];
}

export function scaleRgb(c: RGB, k: number): RGB {
  return [c[0] * k, c[1] * k, c[2] * k];
}

export type UvMode =
  /** World-space planar mapping with the given metres per texture repeat. */
  | { kind: 'world'; scale: number }
  /** Facade mapping: u along the wall, v up the wall, in units of (w, h) metres. */
  | { kind: 'facade'; w: number; h: number; offU: number; offV: number; baseY: number }
  /** 0..1 over each face. */
  | { kind: 'unit' };

export interface BoxOpts {
  uv: UvMode;
  color?: RGB;
  /** Which faces to emit (default: all except bottom). */
  top?: boolean;
  bottom?: boolean;
  sides?: boolean;
}

/** Numbers added one after another, in a typed array that doubles when it is full: millions are added while the city is built. */
class Numbers<A extends Float64Array | Float32Array | Uint32Array> {
  n = 0;

  constructor(public a: A) {}

  /** Room for `k` more; returns where they go. */
  room(k: number): number {
    const at = this.n;
    this.n += k;
    if (this.n > this.a.length) {
      const old = this.a;
      this.a = new (old.constructor as new (n: number) => A)(Math.max(this.n, old.length * 2));
      this.a.set(old);
    }
    return at;
  }

  push2(x: number, y: number): void {
    const at = this.room(2);
    this.a[at] = x;
    this.a[at + 1] = y;
  }

  push3(x: number, y: number, z: number): void {
    const at = this.room(3);
    const a = this.a;
    a[at] = x;
    a[at + 1] = y;
    a[at + 2] = z;
  }

  all(v: readonly number[]): void {
    const at = this.room(v.length);
    for (let i = 0; i < v.length; i++) this.a[at + i] = v[i]!;
  }

  /** What was added, in an array of its own. */
  done(): A {
    return this.a.slice(0, this.n) as A;
  }
}

const WHITE: RGB = [1, 1, 1];

export class GeoBuilder {
  // (In full precision till build(), for stand() turns them.)
  private readonly pos = new Numbers(new Float64Array(48));
  private readonly nrm = new Numbers(new Float64Array(48));
  private readonly uv = new Numbers(new Float32Array(32));
  private readonly col = new Numbers(new Float32Array(48));
  private readonly seeds = new Numbers(new Float32Array(16));
  private readonly idx = new Numbers(new Uint32Array(24));
  private n = 0;
  /** The first vertex that stand() has not been asked about. */
  private plan = 0;
  /** Written to the per-vertex float attribute `aSeed` of every vertex added while set (seeded builders only). */
  seed = 0;

  constructor(
    readonly colored = false,
    readonly seeded = false,
  ) {}

  get vertexCount(): number {
    return this.n;
  }

  get indexCount(): number {
    return this.idx.n;
  }

  /**
   * What was added since the last call was laid out in the plan of `f`: turns and moves it to where that stands in the world.
   * Its uvs stay the plan's, so that a pattern runs along a turned wall as along a straight one.
   */
  stand(f: Frame): void {
    if (f !== IDENTITY) {
      const [pos, nrm] = [this.pos.a, this.nrm.a];
      for (let i = this.plan * 3; i < this.pos.n; i += 3) {
        const [x, z, nx, nz] = [pos[i]!, pos[i + 2]!, nrm[i]!, nrm[i + 2]!];
        pos[i] = worldX(f, x, z);
        pos[i + 2] = worldZ(f, x, z);
        nrm[i] = f.cos * nx + f.sin * nz;
        nrm[i + 2] = f.cos * nz - f.sin * nx;
      }
    }
    this.plan = this.n;
  }

  /** The seed of `n` more vertices. */
  private sow(n: number): void {
    const at = this.seeds.room(n);
    this.seeds.a.fill(this.seed, at, at + n);
  }

  /** Adds a quad with vertices a, b, c, d in counter-clockwise order seen from the front. */
  quad(
    ax: number, ay: number, az: number,
    bx: number, by: number, bz: number,
    cx: number, cy: number, cz: number,
    dx: number, dy: number, dz: number,
    uvs: readonly number[],
    color?: RGB,
  ): void {
    // Face normal from the first triangle.
    const ux = bx - ax;
    const uy = by - ay;
    const uz = bz - az;
    const vx = cx - ax;
    const vy = cy - ay;
    const vz = cz - az;
    let nx = uy * vz - uz * vy;
    let ny = uz * vx - ux * vz;
    let nz = ux * vy - uy * vx;
    const l = Math.hypot(nx, ny, nz) || 1;
    nx /= l;
    ny /= l;
    nz /= l;
    const base = this.n;
    this.pos.push3(ax, ay, az);
    this.pos.push3(bx, by, bz);
    this.pos.push3(cx, cy, cz);
    this.pos.push3(dx, dy, dz);
    for (let i = 0; i < 4; i++) this.nrm.push3(nx, ny, nz);
    this.uv.all(uvs);
    if (this.colored) {
      const c = color ?? WHITE;
      for (let i = 0; i < 4; i++) this.col.push3(c[0], c[1], c[2]);
    }
    if (this.seeded) this.sow(4);
    this.idx.push3(base, base + 1, base + 2);
    this.idx.push3(base, base + 2, base + 3);
    this.n += 4;
  }

  /** Triangle with explicit uvs. */
  tri(ax: number, ay: number, az: number, bx: number, by: number, bz: number, cx: number, cy: number, cz: number, uvs: readonly number[], color?: RGB): void {
    const ux = bx - ax;
    const uy = by - ay;
    const uz = bz - az;
    const vx = cx - ax;
    const vy = cy - ay;
    const vz = cz - az;
    let nx = uy * vz - uz * vy;
    let ny = uz * vx - ux * vz;
    let nz = ux * vy - uy * vx;
    const l = Math.hypot(nx, ny, nz) || 1;
    nx /= l;
    ny /= l;
    nz /= l;
    const base = this.n;
    this.pos.push3(ax, ay, az);
    this.pos.push3(bx, by, bz);
    this.pos.push3(cx, cy, cz);
    for (let i = 0; i < 3; i++) this.nrm.push3(nx, ny, nz);
    this.uv.all(uvs);
    if (this.colored) {
      const c = color ?? WHITE;
      for (let i = 0; i < 3; i++) this.col.push3(c[0], c[1], c[2]);
    }
    if (this.seeded) this.sow(3);
    this.idx.push3(base, base + 1, base + 2);
    this.n += 3;
  }

  /** Horizontal rectangle at height y facing up. */
  flat(minX: number, minZ: number, maxX: number, maxZ: number, y: number, uv: UvMode, color?: RGB): void {
    const uvs = this.planarUv(uv, minX, minZ, maxX, maxZ);
    this.quad(minX, y, maxZ, maxX, y, maxZ, maxX, y, minZ, minX, y, minZ, uvs, color);
  }

  /**
   * Ground over the rectangle following h(x, z): a grid of quads on the world lattice of `step` m (plus the rectangle's
   * own edges), so neighbouring patches meet at the same vertices along their shared edges, with smooth normals from
   * central differences of h, one-sided at the rectangle's edges: beyond them h may be other ground (past a cliff's top,
   * the sea's), which would tilt the rim's normals over the drop. World uvs as flat's; 'unit' spans the rectangle.
   */
  heightGrid(minX: number, minZ: number, maxX: number, maxZ: number, step: number, h: (x: number, z: number) => number, uv: UvMode, color?: RGB): void {
    const lattice = (a: number, b: number) => {
      const out = [a];
      for (let v = (Math.floor(a / step) + 1) * step; v < b - 1e-6; v += step) if (v > a + 1e-6) out.push(v);
      out.push(b);
      return out;
    };
    const xs = lattice(minX, maxX);
    const zs = lattice(minZ, maxZ);
    const base = this.n;
    const e = step / 2;
    const s = uv.kind === 'world' ? 1 / uv.scale : 0;
    for (const z of zs) {
      for (const x of xs) {
        const y = h(x, z);
        this.pos.push3(x, y, z);
        const x0 = Math.max(minX, x - e);
        const x1 = Math.min(maxX, x + e);
        const z0 = Math.max(minZ, z - e);
        const z1 = Math.min(maxZ, z + e);
        const gx = (h(x1, z) - h(x0, z)) / (x1 - x0);
        const gz = (h(x, z1) - h(x, z0)) / (z1 - z0);
        const l = Math.hypot(gx, 1, gz);
        this.nrm.push3(-gx / l, 1 / l, -gz / l);
        if (uv.kind === 'world') this.uv.push2(x * s, -z * s);
        else this.uv.push2((x - minX) / (maxX - minX), (maxZ - z) / (maxZ - minZ));
        if (this.colored) {
          const c = color ?? WHITE;
          this.col.push3(c[0], c[1], c[2]);
        }
        if (this.seeded) this.sow(1);
      }
    }
    const row = xs.length;
    for (let j = 0; j + 1 < zs.length; j++) {
      for (let i = 0; i + 1 < row; i++) {
        // As flat's quad: (x0, z1), (x1, z1), (x1, z0), (x0, z0), counter-clockwise seen from above.
        const d = base + j * row + i;
        const c = d + 1;
        const a = d + row;
        const b = a + 1;
        this.idx.push3(a, b, c);
        this.idx.push3(a, c, d);
      }
    }
    this.n += xs.length * zs.length;
  }

  /**
   * heightGrid's quads where `side` is 0 or less at the lattice's points, cut along the line where it is 0: two calls with
   * `side` and its negative fill the rectangle and share that line's vertices. World uvs only.
   */
  heightGridWhere(minX: number, minZ: number, maxX: number, maxZ: number, step: number, h: (x: number, z: number) => number, side: (x: number, z: number) => number, scale: number): void {
    const lattice = (a: number, b: number) => {
      const out = [a];
      for (let v = (Math.floor(a / step) + 1) * step; v < b - 1e-6; v += step) if (v > a + 1e-6) out.push(v);
      out.push(b);
      return out;
    };
    const xs = lattice(minX, maxX);
    const zs = lattice(minZ, maxZ);
    const row = xs.length;
    const on = zs.flatMap((z) => xs.map((x) => side(x, z)));
    const e = step / 2;
    const ids = new Map<number, number>();
    const add = (key: number, x: number, z: number): number => {
      const known = ids.get(key);
      if (known !== undefined) return known;
      const [x0, x1, z0, z1] = [Math.max(minX, x - e), Math.min(maxX, x + e), Math.max(minZ, z - e), Math.min(maxZ, z + e)];
      const gx = (h(x1, z) - h(x0, z)) / (x1 - x0);
      const gz = (h(x, z1) - h(x, z0)) / (z1 - z0);
      const l = Math.hypot(gx, 1, gz);
      this.pos.push3(x, h(x, z), z);
      this.nrm.push3(-gx / l, 1 / l, -gz / l);
      this.uv.push2(x / scale, -z / scale);
      if (this.colored) this.col.push3(1, 1, 1);
      if (this.seeded) this.sow(1);
      ids.set(key, this.n);
      return this.n++;
    };
    const n = on.length;
    const point = (i: number) => [xs[i % row]!, zs[Math.floor(i / row)]!] as const;
    // Where the line crosses the edge between two lattice points, worked out from the lower one whichever way it is walked.
    const cut = (p: number, q: number): number => {
      const [i, j] = p < q ? [p, q] : [q, p];
      const t = on[i]! / (on[i]! - on[j]!);
      const [[ax, az], [bx, bz]] = [point(i), point(j)];
      return add(n + i * n + j, ax + (bx - ax) * t, az + (bz - az) * t);
    };
    for (let j = 0; j + 1 < zs.length; j++) {
      for (let i = 0; i + 1 < row; i++) {
        const d = j * row + i;
        for (const tri of [[d + row, d + row + 1, d + 1], [d + row, d + 1, d]]) {
          const out: number[] = [];
          tri.forEach((p, k) => {
            const q = tri[(k + 1) % 3]!;
            if (on[p]! <= 0) out.push(add(p, ...point(p)));
            if ((on[p]! < 0 && on[q]! > 0) || (on[p]! > 0 && on[q]! < 0)) out.push(cut(p, q));
          });
          for (let k = 2; k < out.length; k++) this.idx.push3(out[0]!, out[k - 1]!, out[k]!);
        }
      }
    }
  }

  private planarUv(uv: UvMode, minX: number, minZ: number, maxX: number, maxZ: number): number[] {
    if (uv.kind === 'world') {
      const s = 1 / uv.scale;
      return [minX * s, -maxZ * s, maxX * s, -maxZ * s, maxX * s, -minZ * s, minX * s, -minZ * s];
    }
    return [0, 0, 1, 0, 1, 1, 0, 1];
  }

  /** Vertical wall quad from (x0,z0) to (x1,z1), between heights y0 and y1, facing to the right of the direction. */
  wall(x0: number, z0: number, x1: number, z1: number, y0: number, y1: number, uv: UvMode, color?: RGB, uStart = 0): void {
    const len = Math.hypot(x1 - x0, z1 - z0);
    let uvs: number[];
    if (uv.kind === 'facade') {
      const u0 = uStart / uv.w + uv.offU;
      const u1 = (uStart + len) / uv.w + uv.offU;
      const v0 = (y0 - uv.baseY) / uv.h + uv.offV;
      const v1 = (y1 - uv.baseY) / uv.h + uv.offV;
      uvs = [u0, v0, u1, v0, u1, v1, u0, v1];
    } else if (uv.kind === 'world') {
      const s = 1 / uv.scale;
      uvs = [uStart * s, y0 * s, (uStart + len) * s, y0 * s, (uStart + len) * s, y1 * s, uStart * s, y1 * s];
    } else {
      uvs = [0, 0, 1, 0, 1, 1, 0, 1];
    }
    this.quad(x0, y0, z0, x1, y0, z1, x1, y1, z1, x0, y1, z0, uvs, color);
  }

  /** Axis-aligned box. Side faces face outward. */
  box(minX: number, minY: number, minZ: number, maxX: number, maxY: number, maxZ: number, o: BoxOpts): void {
    const sides = o.sides ?? true;
    if (sides) {
      // Walk the footprint counter-clockwise seen from above so each wall faces out.
      const w = maxX - minX;
      const d = maxZ - minZ;
      this.wall(minX, maxZ, maxX, maxZ, minY, maxY, o.uv, o.color, 0); // south (+Z)
      this.wall(maxX, maxZ, maxX, minZ, minY, maxY, o.uv, o.color, w); // east (+X)
      this.wall(maxX, minZ, minX, minZ, minY, maxY, o.uv, o.color, w + d); // north (-Z)
      this.wall(minX, minZ, minX, maxZ, minY, maxY, o.uv, o.color, 2 * w + d); // west (-X)
    }
    if (o.top ?? true) this.flat(minX, minZ, maxX, maxZ, maxY, o.uv.kind === 'facade' ? { kind: 'world', scale: 8 } : o.uv, o.color);
    if (o.bottom) {
      const uvs = this.planarUv(o.uv.kind === 'facade' ? { kind: 'world', scale: 8 } : o.uv, minX, minZ, maxX, maxZ);
      this.quad(minX, minY, minZ, maxX, minY, minZ, maxX, minY, maxZ, minX, minY, maxZ, uvs, o.color);
    }
  }

  /** A sheet through rows of points, from its top down and along x in each, seen from both sides, its normals smooth. */
  cloth(rows: ReadonlyArray<ReadonlyArray<readonly [number, number, number]>>, color: RGB): void {
    const at = (j: number, i: number) => rows[Math.max(0, Math.min(rows.length - 1, j))]![Math.max(0, Math.min(rows[0]!.length - 1, i))]!;
    const row = rows[0]!.length;
    for (const side of [1, -1]) {
      const base = this.n;
      rows.forEach((r, j) => r.forEach((p, i) => {
        const [a, b, c, d] = [at(j, i - 1), at(j, i + 1), at(j + 1, i), at(j - 1, i)];
        const [ux, uy, uz, vx, vy, vz] = [b[0] - a[0], b[1] - a[1], b[2] - a[2], d[0] - c[0], d[1] - c[1], d[2] - c[2]];
        const [nx, ny, nz] = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx];
        const l = (Math.hypot(nx, ny, nz) || 1) * side;
        this.pos.push3(...p);
        this.nrm.push3(nx / l, ny / l, nz / l);
        this.uv.push2(i / (row - 1), 1 - j / (rows.length - 1));
        if (this.colored) this.col.push3(...color);
        if (this.seeded) this.sow(1);
      }));
      for (let j = 0; j + 1 < rows.length; j++) for (let i = 0; i + 1 < row; i++) {
        const [a, b, c, d] = [base + (j + 1) * row + i, base + (j + 1) * row + i + 1, base + j * row + i + 1, base + j * row + i];
        if (side > 0) {
          this.idx.push3(a, b, c);
          this.idx.push3(a, c, d);
        } else {
          this.idx.push3(b, a, d);
          this.idx.push3(b, d, c);
        }
      }
      this.n += rows.length * row;
    }
  }

  build(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(this.pos.a.subarray(0, this.pos.n)), 3));
    g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(this.nrm.a.subarray(0, this.nrm.n)), 3));
    g.setAttribute('uv', new THREE.BufferAttribute(this.uv.done(), 2));
    if (this.colored) g.setAttribute('color', new THREE.BufferAttribute(this.col.done(), 3));
    if (this.seeded) g.setAttribute('aSeed', new THREE.BufferAttribute(this.seeds.done(), 1));
    const idx = this.idx.done();
    g.setIndex(new THREE.BufferAttribute(this.n > 65535 ? idx : new Uint16Array(idx), 1));
    g.computeBoundingSphere();
    g.computeBoundingBox();
    return g;
  }
}
