// Flat ground of any shape, facing up, each vertex with the values its surface's shader reads (aGround and its like):
// what the sidewalks, streets, junctions, lawns and lots are built with.

import * as THREE from 'three';
import { ringArea2, type P } from './shapes';

/** A corner of a face: where it lies and its values, one after the other in the order of the builder's attributes. */
export interface FlatVertex extends P {
  a: readonly number[];
  /** Where in the texture (the world's place, when left out). */
  uv?: readonly [number, number];
}

export class Flats {
  private readonly pos: number[] = [];
  private readonly nrm: number[] = [];
  private readonly uv: number[] = [];
  private readonly val: number[] = [];
  private readonly idx: number[] = [];

  /** `scale`: metres per repeat of the texture, laid on the world. `attributes`: each one's name and size. */
  constructor(
    private readonly scale: number,
    private readonly attributes: ReadonlyArray<readonly [name: string, size: number]> = [['aGround', 4]],
  ) {}

  get vertexCount(): number {
    return this.pos.length / 3;
  }

  private vertex(v: FlatVertex, y: number, nx: number, ny: number, nz: number): void {
    this.pos.push(v.x, y, v.z);
    this.nrm.push(nx, ny, nz);
    this.uv.push(...(v.uv ?? [v.x / this.scale, -v.z / this.scale]));
    for (const a of v.a) this.val.push(a);
  }

  /** A convex face at height y, its corners in order whichever way round; corners that fall together are one. `slope`: how steeply it rises to the east and to the south of a corner. */
  face<V extends FlatVertex>(ring: readonly V[], y: number | ((v: V) => number), slope?: (v: V) => P): void {
    const vs = ring.filter((v, i) => {
      const p = ring[(i + ring.length - 1) % ring.length]!;
      return Math.hypot(v.x - p.x, v.z - p.z) > 1e-4;
    });
    if (vs.length < 3) return;
    if (ringArea2(vs.flatMap((v) => [v.x, v.z])) < 0) vs.reverse();
    const base = this.vertexCount;
    for (const v of vs) {
      const g = slope?.(v) ?? { x: 0, z: 0 };
      const l = Math.hypot(g.x, 1, g.z);
      this.vertex(v, typeof y === 'number' ? y : y(v), -g.x / l, 1 / l, -g.z / l);
    }
    for (let i = 1; i + 1 < vs.length; i++) this.idx.push(base, base + i + 1, base + i);
  }

  /** An upright face from a to b between the heights y0 and y1, seen from the right of that way. */
  wall(a: FlatVertex, b: FlatVertex, y0: number, y1: number): void {
    const l = Math.hypot(b.x - a.x, b.z - a.z);
    const [nx, nz] = [-(b.z - a.z) / l, (b.x - a.x) / l];
    const base = this.vertexCount;
    for (const [v, y] of [[a, y0], [b, y0], [b, y1], [a, y1]] as const) this.vertex(v, y, nx, 0, nz);
    for (let i = 0; i < 4; i++) {
      this.uv[2 * (base + i)] = (i === 1 || i === 2 ? l : 0) / this.scale;
      this.uv[2 * (base + i) + 1] = (i > 1 ? y1 : y0) / this.scale;
    }
    this.idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }

  /** Triangles over shared corners (THREE.ShapeUtils' faces), whichever way they run. */
  mesh(points: readonly FlatVertex[], faces: ReadonlyArray<readonly number[]>, y: number): void {
    const base = this.vertexCount;
    for (const v of points) this.vertex(v, y, 0, 1, 0);
    for (const [i, j, k] of faces as ReadonlyArray<readonly [number, number, number]>) {
      const [a, b, c] = [points[i]!, points[j]!, points[k]!];
      const up = (b.z - a.z) * (c.x - a.x) - (b.x - a.x) * (c.z - a.z) > 0;
      if (up) this.idx.push(base + i, base + j, base + k);
      else this.idx.push(base + i, base + k, base + j);
    }
  }

  /**
   * Ground that follows h over a grid of columns `us` and rows `vs`: `at` places a grid point in the world with its
   * values. The normals come from h's slope, one-sided by `e` at the grid's edges.
   */
  grid(us: readonly number[], vs: readonly number[], at: (u: number, v: number) => FlatVertex, h: (u: number, v: number) => number, e: number, turn: (gu: number, gv: number) => P): void {
    const base = this.vertexCount;
    const [u0, u1] = [us[0]!, us[us.length - 1]!];
    const [v0, v1] = [vs[0]!, vs[vs.length - 1]!];
    for (const v of vs) for (const u of us) {
      const [a, b] = [Math.max(u0, u - e), Math.min(u1, u + e)];
      const [c, d] = [Math.max(v0, v - e), Math.min(v1, v + e)];
      const g = turn((h(b, v) - h(a, v)) / (b - a), (h(u, d) - h(u, c)) / (d - c));
      const l = Math.hypot(g.x, 1, g.z);
      this.vertex(at(u, v), h(u, v), -g.x / l, 1 / l, -g.z / l);
    }
    const row = us.length;
    for (let j = 0; j + 1 < vs.length; j++) for (let i = 0; i + 1 < row; i++) {
      const d = base + j * row + i;
      this.idx.push(d + row, d + row + 1, d + 1, d + row, d + 1, d);
    }
  }

  build(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    const n = this.vertexCount;
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nrm, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    const stride = this.attributes.reduce((s, [, size]) => s + size, 0);
    let from = 0;
    for (const [name, size] of this.attributes) {
      const values = new Float32Array(n * size);
      for (let i = 0; i < n; i++) for (let k = 0; k < size; k++) values[i * size + k] = this.val[i * stride + from + k]!;
      g.setAttribute(name, new THREE.BufferAttribute(values, size));
      from += size;
    }
    g.setIndex(n > 65535 ? new THREE.Uint32BufferAttribute(this.idx, 1) : new THREE.Uint16BufferAttribute(this.idx, 1));
    g.computeBoundingSphere();
    g.computeBoundingBox();
    return g;
  }
}
