// The shop kit near and far. A front's mullions, rails, slats and dressed blocks are thinner than a pixel a street away, yet
// their triangles cost the same there as here. Each front is built twice, whole and as its few large faces, and every mesh
// draws the one or the other by cells of the city: one draw a mesh as before, its index list written anew when a cell changes.

import * as THREE from 'three';
import type { Frame } from '../../world/frame';
import { GeoBuilder } from '../geo';
import { localFrustum, usePassRange } from '../passRange';
import { standSpots } from '../placed';
import { HARDWARE_CHUNK_SIZE, spatialKey } from '../spatial';

/** Side (m) of the cells that change between near and far together. */
export const LOD_CELL = 64;
/** How far (m) the whole fronts are drawn on each tier: there a pixel is 11 to 18 cm, and what the far version leaves out is under FAR_MIN. */
export const LOD_REACH = { high: 180, medium: 110, low: 80 } as const;
/** Boxes thinner than this (m) across their face are left out far off. */
export const FAR_MIN = 0.1;

interface Span {
  x: number;
  z: number;
  near: [number, number];
  far: [number, number];
}

/** One material's fronts, near and far, and which triangles are whose. `far` stays empty for what is not drawn far off. */
export class LodBatch {
  readonly near: GeoBuilder;
  readonly far: GeoBuilder;
  private readonly spans: Span[] = [];
  private stood = 0;

  constructor(coordinates?: 'no-uv') {
    this.near = new GeoBuilder(true, false, coordinates);
    this.far = new GeoBuilder(true, false, coordinates);
  }

  /** What is built from here on belongs to the front round (x, z). */
  open(x: number, z: number): void {
    this.close();
    this.spans.push({ x, z, near: [this.near.indexCount, 0], far: [this.far.indexCount, 0] });
  }

  private close(): void {
    const last = this.spans[this.spans.length - 1];
    if (!last) return;
    last.near[1] = this.near.indexCount;
    last.far[1] = this.far.indexCount;
  }

  /** As GeoBuilder.stand: the fronts opened since the last call stand in the world by `f`. */
  stand(f: Frame): void {
    this.near.stand(f);
    this.far.stand(f);
    standSpots(this.spans, this.stood, f);
    this.stood = this.spans.length;
  }

  meshes(material: THREE.Material, size = HARDWARE_CHUNK_SIZE): LodMesh[] {
    this.close();
    const chunks = new Map<string, Span[]>();
    for (const s of this.spans) {
      const key = spatialKey(s.x, s.z, size);
      const list = chunks.get(key);
      if (list) list.push(s);
      else chunks.set(key, [s]);
    }
    const near = this.near.buffers();
    const far = this.far.buffers();
    const vertices = vertexMap(near, far);
    const out: LodMesh[] = [];
    for (const spans of chunks.values()) if (spans.some((s) => s.near[1] > s.near[0])) out.push(new LodMesh(near, far, spans, material, vertices));
    near.dispose();
    far.dispose();
    return out;
  }
}

/**
 * What is built already (the buildings' trim), in cells of `size`: far off without its faces thinner than FAR_MIN, but for
 * those that shine at night (aSeed). The thin ones go last in each cell's list, so that both versions share their vertices.
 */
export function thinned(source: THREE.BufferGeometry, material: THREE.Material, size: number): LodMesh[] {
  const p = source.getAttribute('position').array;
  const seed = source.getAttribute('aSeed').array;
  const index = source.index!.array;
  const cells = new Map<string, { x: number; z: number; wide: number[]; thin: number[] }>();
  for (let i = 0; i < index.length; i += 3) {
    const [i0, i1, i2] = [index[i]!, index[i + 1]!, index[i + 2]!];
    const [a, b, c] = [i0 * 3, i1 * 3, i2 * 3];
    const [ax, ay, az, bx, by, bz, cx, cy, cz] = [p[a]!, p[a + 1]!, p[a + 2]!, p[b]!, p[b + 1]!, p[b + 2]!, p[c]!, p[c + 1]!, p[c + 2]!];
    const [ux, uy, uz, vx, vy, vz, wx, wy, wz] = [bx - ax, by - ay, bz - az, cx - ax, cy - ay, cz - az, cx - bx, cy - by, cz - bz];
    const longest = Math.max(Math.sqrt(ux * ux + uy * uy + uz * uz), Math.sqrt(vx * vx + vy * vy + vz * vz), Math.sqrt(wx * wx + wy * wy + wz * wz));
    const x = (ax + bx + cx) / 3;
    const z = (az + bz + cz) / 3;
    const key = spatialKey(x, z, LOD_CELL);
    let cell = cells.get(key);
    if (!cell) cells.set(key, cell = { x, z, wide: [], thin: [] });
    const [nx, ny, nz] = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx];
    const thin = seed[i0] === 0 && Math.sqrt(nx * nx + ny * ny + nz * nz) < FAR_MIN * longest;
    (thin ? cell.thin : cell.wide).push(i0, i1, i2);
  }
  const order = new Uint32Array(index.length);
  let n = 0;
  const chunks = new Map<string, Span[]>();
  for (const { x, z, wide, thin } of cells.values()) {
    const from = n;
    order.set(wide, n);
    const far = (n += wide.length);
    order.set(thin, n);
    n += thin.length;
    const key = spatialKey(x, z, size);
    const spans = chunks.get(key) ?? [];
    chunks.set(key, spans);
    spans.push({ x, z, near: [from, n], far: [from, far] });
  }
  source.setIndex(new THREE.BufferAttribute(order, 1));
  const vertices = vertexMap(source, source);
  return [...chunks.values()].map((spans) => new LodMesh(source, source, spans, material, vertices));
}

/** Where each vertex was copied on a given turn. All chunks of one batch share this table until the last mesh is built. */
function vertexMap(near: THREE.BufferGeometry, far: THREE.BufferGeometry) {
  const count = Math.max(near.getAttribute('position').count, far.getAttribute('position').count);
  return { copied: new Uint32Array(count), taken: new Uint32Array(count), turn: 0 };
}

interface Cell {
  bounds: THREE.Box3;
  near: Uint16Array | Uint32Array;
  far: Uint16Array | Uint32Array;
  whole: boolean;
  start: number;
  end: number;
}

export class LodMesh extends THREE.Mesh {
  private readonly cells: Cell[] = [];
  private activeIndices = 0;

  constructor(near: THREE.BufferGeometry, far: THREE.BufferGeometry, spans: readonly Span[], material: THREE.Material, vertices = vertexMap(near, far)) {
    super(new THREE.BufferGeometry(), material);
    usePassRange(this);
    const cells = new Map<string, { bounds: THREE.Box3; near: number[]; far: number[]; farCount: number }>();
    const { copied, taken } = vertices;
    let turn = vertices.turn;
    // thinned() puts each cell in a single span, with its far triangles first.
    const shared = near === far;
    // At most one output vertex per index. Store far vertex i as -i-1 so both sources can use vertex zero.
    const limit = spans.reduce((n, s) => n + s.near[1] - s.near[0] + (shared ? 0 : s.far[1] - s.far[0]), 0);
    const from = new Int32Array(limit);
    let count = 0;
    const take = (source: THREE.BufferGeometry, [a, b]: readonly [number, number], into: number[], { min, max }: THREE.Box3): void => {
      if (!shared) turn++;
      const index = source.index!.array;
      const p = source.getAttribute('position').array;
      for (let i = a; i < b; i++) {
        const at = index[i]!;
        const fresh = taken[at] !== turn;
        if (fresh) {
          taken[at] = turn;
          copied[at] = count;
          from[count++] = source === near ? at : -at - 1;
        }
        into.push(copied[at]!);
        // Separate sources start a fresh turn per span. Reused vertices are already in this cell's bounds.
        if (!fresh && !shared) continue;
        const [x, y, z] = [p[at * 3]!, p[at * 3 + 1]!, p[at * 3 + 2]!];
        if (x < min.x) min.x = x;
        if (y < min.y) min.y = y;
        if (z < min.z) min.z = z;
        if (x > max.x) max.x = x;
        if (y > max.y) max.y = y;
        if (z > max.z) max.z = z;
      }
    };
    // Two versions of one source have its vertices once, in its order.
    if (shared) {
      turn++;
      const index = near.index!.array;
      for (const s of spans) {
        for (let i = s.near[0]; i < s.near[1]; i++) {
          const at = index[i]!;
          if (taken[at] === turn) continue;
          taken[at] = turn;
          from[count++] = at;
        }
      }
      from.subarray(0, count).sort();
      for (let i = 0; i < count; i++) copied[from[i]!] = i;
    }
    for (const s of spans) {
      const key = spatialKey(s.x, s.z, LOD_CELL);
      let cell = cells.get(key);
      if (!cell) cells.set(key, cell = { bounds: new THREE.Box3(), near: [], far: [], farCount: 0 });
      take(near, s.near, cell.near, cell.bounds);
      if (shared) cell.farCount = s.far[1] - s.far[0];
      else take(far, s.far, cell.far, cell.bounds);
    }
    vertices.turn = turn;
    // Store both lists in the active index buffer's format so LOD changes can copy them directly.
    const Index = count > 65535 ? Uint32Array : Uint16Array;
    for (const c of cells.values()) {
      const whole = new Index(c.near);
      const coarse = shared ? whole.subarray(0, c.farCount) : new Index(c.far);
      this.cells.push({ bounds: c.bounds, near: whole, far: coarse, whole: true, start: 0, end: 0 });
    }
    for (const [name, attr] of Object.entries(near.attributes)) {
      const size = attr.itemSize;
      const [of, ofF] = [attr.array, far.getAttribute(name).array];
      const values = new Float32Array(count * size);
      for (let n = 0; n < count; n++) {
        const ref = from[n]!;
        const source = ref < 0 ? ofF : of;
        const at = (ref < 0 ? -ref - 1 : ref) * size;
        for (let k = 0; k < size; k++) values[n * size + k] = source[at + k]!;
      }
      this.geometry.setAttribute(name, new THREE.BufferAttribute(values, size));
    }
    const most = this.cells.reduce((n, c) => n + Math.max(c.near.length, c.far.length), 0);
    this.geometry.setIndex(new THREE.BufferAttribute(new Index(most), 1).setUsage(THREE.DynamicDrawUsage));
    // Every vertex is already in a cell's bounds. Only the sphere radius needs a pass over the positions.
    const box = new THREE.Box3();
    for (const cell of this.cells) box.union(cell.bounds);
    this.geometry.boundingBox = box;
    const sphere = new THREE.Sphere();
    const center = box.getCenter(sphere.center);
    const p = this.geometry.getAttribute('position').array;
    let radiusSq = 0;
    for (let i = 0; i < p.length; i += 3) {
      const x = p[i]! - center.x;
      const y = p[i + 1]! - center.y;
      const z = p[i + 2]! - center.z;
      radiusSq = Math.max(radiusSq, x * x + y * y + z * z);
    }
    sphere.radius = Math.sqrt(radiusSq);
    this.geometry.boundingSphere = sphere;
    this.write();
  }

  /** Whole fronts within `reach` m of (x, z), and a little further for those that are whole already. */
  update(x: number, z: number, reach: number): void {
    let changed = false;
    for (const c of this.cells) {
      const dx = Math.max(c.bounds.min.x - x, 0, x - c.bounds.max.x);
      const dz = Math.max(c.bounds.min.z - z, 0, z - c.bounds.max.z);
      const whole = Math.hypot(dx, dz) <= (c.whole ? reach + 8 : reach);
      if (whole !== c.whole) changed = true;
      c.whole = whole;
    }
    if (changed) this.write();
  }

  private write(): void {
    const index = this.geometry.index!;
    let n = 0;
    for (const c of this.cells) {
      const list = c.whole ? c.near : c.far;
      c.start = n;
      index.array.set(list, n);
      n += list.length;
      c.end = n;
    }
    index.clearUpdateRanges();
    index.addUpdateRange(0, n);
    index.needsUpdate = true;
    this.activeIndices = n;
    this.restoreRange();
  }

  /**
   * Keep the contiguous span from the first visible cell to the last. Interior gaps cost a few triangles,
   * but changing the camera (including a shadow pass) never rewrites the index buffer or adds draws.
   */
  selectRange(camera: THREE.Camera): boolean {
    if (!this.activeIndices) return false;
    const frustum = localFrustum(this, camera);
    let first = this.activeIndices;
    let last = this.activeIndices;
    for (const c of this.cells) {
      if (c.start === c.end || !frustum.intersectsBox(c.bounds)) continue;
      if (first === this.activeIndices) first = c.start;
      last = c.end;
    }
    this.geometry.setDrawRange(first, last - first);
    return last > first;
  }

  restoreRange(): void {
    this.geometry.setDrawRange(0, this.activeIndices);
  }
}
