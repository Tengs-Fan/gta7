// The shop kit near and far. A front's mullions, rails, slats and dressed blocks are thinner than a pixel a street away, yet
// their triangles cost the same there as here. Each front is built twice, whole and as its few large faces, and every mesh
// draws the one or the other by cells of the city: one draw a mesh as before, its index list written anew when a cell changes.

import * as THREE from 'three';
import type { Frame } from '../../world/frame';
import { GeoBuilder } from '../geo';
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
  readonly near = new GeoBuilder(true);
  readonly far = new GeoBuilder(true);
  private readonly spans: Span[] = [];
  private stood = 0;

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
    const near = this.near.build();
    const far = this.far.build();
    const out: LodMesh[] = [];
    for (const spans of chunks.values()) if (spans.some((s) => s.near[1] > s.near[0])) out.push(new LodMesh(near, far, spans, material));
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
  const p = source.getAttribute('position');
  const seed = source.getAttribute('aSeed');
  const index = source.index!;
  const [a, b, c, ab, ac, bc] = Array.from({ length: 6 }, () => new THREE.Vector3()) as [THREE.Vector3, THREE.Vector3, THREE.Vector3, THREE.Vector3, THREE.Vector3, THREE.Vector3];
  const cells = new Map<string, { x: number; z: number; wide: number[]; thin: number[] }>();
  for (let i = 0; i < index.count; i += 3) {
    const at = [index.getX(i), index.getX(i + 1), index.getX(i + 2)] as const;
    a.fromBufferAttribute(p, at[0]);
    b.fromBufferAttribute(p, at[1]);
    c.fromBufferAttribute(p, at[2]);
    const longest = Math.max(ab.subVectors(b, a).length(), ac.subVectors(c, a).length(), bc.subVectors(c, b).length());
    const x = (a.x + b.x + c.x) / 3;
    const z = (a.z + b.z + c.z) / 3;
    const key = spatialKey(x, z, LOD_CELL);
    let cell = cells.get(key);
    if (!cell) cells.set(key, cell = { x, z, wide: [], thin: [] });
    const thin = seed.getX(at[0]) === 0 && ab.cross(ac).length() < FAR_MIN * longest;
    (thin ? cell.thin : cell.wide).push(...at);
  }
  const order: number[] = [];
  const chunks = new Map<string, Span[]>();
  for (const { x, z, wide, thin } of cells.values()) {
    const from = order.length;
    for (const v of wide) order.push(v);
    const far = order.length;
    for (const v of thin) order.push(v);
    const key = spatialKey(x, z, size);
    const spans = chunks.get(key) ?? [];
    chunks.set(key, spans);
    spans.push({ x, z, near: [from, order.length], far: [from, far] });
  }
  source.setIndex(order);
  return [...chunks.values()].map((spans) => new LodMesh(source, source, spans, material));
}

interface Cell {
  bounds: THREE.Box3;
  near: number[];
  far: number[];
  whole: boolean;
}

export class LodMesh extends THREE.Mesh {
  private readonly cells: Cell[] = [];

  constructor(near: THREE.BufferGeometry, far: THREE.BufferGeometry, spans: readonly Span[], material: THREE.Material) {
    super(new THREE.BufferGeometry(), material);
    const cells = new Map<string, Cell>();
    const from: Array<[THREE.BufferGeometry, number]> = [];
    const v = new THREE.Vector3();
    const copy = (source: THREE.BufferGeometry, at: number, seen: Map<number, number>): number => {
      let n = seen.get(at);
      if (n === undefined) {
        n = from.length;
        seen.set(at, n);
        from.push([source, at]);
      }
      return n;
    };
    const take = (source: THREE.BufferGeometry, [a, b]: readonly [number, number], into: number[], bounds: THREE.Box3, seen: Map<number, number>): void => {
      for (let i = a; i < b; i++) {
        const at = source.index!.getX(i);
        into.push(copy(source, at, seen));
        bounds.expandByPoint(v.fromBufferAttribute(source.getAttribute('position'), at));
      }
    };
    // Two versions of one source have its vertices once, in its order.
    const shared = near === far ? new Map<number, number>() : null;
    if (shared) {
      const used = new Set<number>();
      for (const s of spans) for (let i = s.near[0]; i < s.near[1]; i++) used.add(near.index!.getX(i));
      for (const at of [...used].sort((a, b) => a - b)) copy(near, at, shared);
    }
    for (const s of spans) {
      const key = spatialKey(s.x, s.z, LOD_CELL);
      let cell = cells.get(key);
      if (!cell) cells.set(key, cell = { bounds: new THREE.Box3(), near: [], far: [], whole: true });
      take(near, s.near, cell.near, cell.bounds, shared ?? new Map());
      take(far, s.far, cell.far, cell.bounds, shared ?? new Map());
    }
    this.cells.push(...cells.values());
    for (const [name, attr] of Object.entries(near.attributes)) {
      const size = attr.itemSize;
      const values = new Float32Array(from.length * size);
      from.forEach(([g, at], n) => {
        for (let k = 0; k < size; k++) values[n * size + k] = g.getAttribute(name).getComponent(at, k);
      });
      this.geometry.setAttribute(name, new THREE.BufferAttribute(values, size));
    }
    const most = this.cells.reduce((n, c) => n + Math.max(c.near.length, c.far.length), 0);
    this.geometry.setIndex(new THREE.BufferAttribute(from.length > 65535 ? new Uint32Array(most) : new Uint16Array(most), 1).setUsage(THREE.DynamicDrawUsage));
    this.geometry.computeBoundingBox();
    this.geometry.computeBoundingSphere();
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
      index.array.set(list, n);
      n += list.length;
    }
    index.clearUpdateRanges();
    index.addUpdateRange(0, n);
    index.needsUpdate = true;
    this.geometry.setDrawRange(0, n);
  }
}
