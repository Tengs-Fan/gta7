import * as THREE from 'three';

/** About one city block: a batch stays large enough to amortise a draw but small enough to cull. */
export const STATIC_CHUNK_SIZE = 128;

/**
 * Cell size of the static batches on hardware GPUs. They are CPU-bound on draw submission, not on triangles, so the
 * cells are twice the software tier's, whose rasteriser pays for every triangle it is given.
 */
export const HARDWARE_CHUNK_SIZE = 256;

export function spatialKey(x: number, z: number, size = STATIC_CHUNK_SIZE): string {
  return `${Math.floor(x / size)},${Math.floor(z / size)}`;
}

/**
 * Split a static, single-material triangle mesh without cutting its triangles or changing UVs,
 * normals, colours or custom attributes. Centroid ownership prevents duplicates at cell borders;
 * actual geometry bounds (not cell bounds) keep large triangles visible across those borders.
 * The input remains owned by the caller. Small / single-cell meshes are returned unchanged.
 */
export function spatialGeometry(source: THREE.BufferGeometry, size = STATIC_CHUNK_SIZE, originZ = 0): THREE.BufferGeometry[] {
  const position = source.getAttribute('position');
  if (!position || position.count < 12 || !Number.isFinite(size)) return [source];
  const index = source.index;
  const count = index?.count ?? position.count;
  const buckets = new Map<string, number[]>();
  // Successive triangles usually describe the same wall, post or paving slab.
  let lastX = NaN, lastZ = NaN, bucket: number[] | undefined;
  for (let i = 0; i < count; i += 3) {
    const a = index ? index.getX(i) : i;
    const b = index ? index.getX(i + 1) : i + 1;
    const c = index ? index.getX(i + 2) : i + 2;
    const x = Math.floor((position.getX(a) + position.getX(b) + position.getX(c)) / 3 / size);
    const z = Math.floor(((position.getZ(a) + position.getZ(b) + position.getZ(c)) / 3 - originZ) / size);
    if (!bucket || lastX !== x || lastZ !== z) {
      const key = `${x},${z}`;
      bucket = buckets.get(key);
      if (!bucket) buckets.set(key, bucket = []);
      lastX = x;
      lastZ = z;
    }
    bucket.push(a, b, c);
  }
  if (buckets.size < 2) return [source];
  const out: THREE.BufferGeometry[] = [];
  // Reuse one source-to-cell table. Clear only the vertices touched by this
  // cell so that an edge shared by two cells gets a local copy in both.
  const remap = new Int32Array(position.count).fill(-1);
  const original: number[] = [];
  for (const indices of buckets.values()) {
    const geometry = new THREE.BufferGeometry();
    original.length = 0;
    for (let i = 0; i < indices.length; i++) {
      const v = indices[i]!;
      if (remap[v] === -1) {
        remap[v] = original.length;
        original.push(v);
      }
      indices[i] = remap[v]!;
    }
    for (const v of original) remap[v] = -1;
    for (const [name, attr] of Object.entries(source.attributes)) {
      // City geometry uses ordinary BufferAttributes, including its per-building aSeed.
      const values = new Float32Array(original.length * attr.itemSize);
      for (let n = 0; n < original.length; n++) {
        const v = original[n]!;
        for (let k = 0; k < attr.itemSize; k++) values[n * attr.itemSize + k] = attr.getComponent(v, k);
      }
      geometry.setAttribute(name, new THREE.BufferAttribute(values, attr.itemSize));
    }
    geometry.setIndex(indices);
    geometry.computeBoundingBox();
    geometry.computeBoundingSphere();
    out.push(geometry);
  }
  return out;
}

/** Below this many triangles to a cell a draw costs more than the triangles its culling saves. */
const LIGHT_CELL = 600;

/**
 * A batch of the city in cells of `size`, or twice that where the cells would be nearly
 * empty. Small shopfronts can share a draw across several blocks.
 */
export function cityCells(source: THREE.BufferGeometry, size: number): THREE.BufferGeometry[] {
  const parts = spatialGeometry(source, size);
  const triangles = (source.index?.count ?? source.getAttribute('position')?.count ?? 0) / 3;
  return parts.length > 4 && triangles / parts.length < LIGHT_CELL ? spatialGeometry(source, size * 2) : parts;
}

/**
 * A long strip of pavement or wall can miss a camera by blocks while its sphere still intersects.
 * Only for fixed meshes. Cache their world box once, leaving the same wind allowance as passRange.
 * Test each pass's own frustum so an offscreen wall can still cast a shadow or appear in a reflection.
 */
export function useStaticBounds(mesh: THREE.Mesh): void {
  mesh.updateWorldMatrix(true, false);
  const box = new THREE.Box3().setFromObject(mesh).expandByScalar(1.1);
  mesh.intersectsFrustum = (view) => view.intersectsBox(box) && view.intersectsObject(mesh);
}

/** Distance culling complements three's frustum culling on the software renderer. */
export class StaticVisibility {
  private readonly items: Array<{ object: THREE.Object3D; bounds: THREE.Box3 }> = [];

  add(object: THREE.Mesh, padding = 0): void {
    object.updateWorldMatrix(true, false);
    this.items.push({ object, bounds: new THREE.Box3().setFromObject(object).expandByScalar(padding) });
  }

  update(x: number, z: number, distance: number): void {
    const d2 = distance * distance;
    for (const { object, bounds } of this.items) {
      const dx = Math.max(bounds.min.x - x, 0, x - bounds.max.x);
      const dz = Math.max(bounds.min.z - z, 0, z - bounds.max.z);
      object.visible = dx * dx + dz * dz <= d2;
    }
  }
}

/**
 * A static single-material surface with a compact visible index list. Software GPUs pay dearly
 * for many draw submissions: this keeps one draw per material while retaining cell culling.
 * Vertex attributes never move; only indices change when the set of visible cells changes.
 * It is used without shadow maps, because its index selection belongs to the main camera.
 */
export class CulledStaticMesh extends THREE.Mesh {
  private readonly cells: Array<{ indices: number[]; bounds: THREE.Box3; sphere: THREE.Sphere; visible: boolean }> = [];
  private readonly indices: THREE.BufferAttribute;

  constructor(geometry: THREE.BufferGeometry, material: THREE.Material, size = STATIC_CHUNK_SIZE) {
    super(geometry, material);
    this.frustumCulled = false;
    const p = geometry.getAttribute('position');
    const original = geometry.index;
    const count = original?.count ?? p.count;
    const cells = new Map<string, (typeof this.cells)[number]>();
    const v = new THREE.Vector3();
    for (let i = 0; i < count; i += 3) {
      const a = original ? original.getX(i) : i;
      const b = original ? original.getX(i + 1) : i + 1;
      const c = original ? original.getX(i + 2) : i + 2;
      const key = spatialKey((p.getX(a) + p.getX(b) + p.getX(c)) / 3, (p.getZ(a) + p.getZ(b) + p.getZ(c)) / 3, size);
      let cell = cells.get(key);
      if (!cell) cells.set(key, cell = { indices: [], bounds: new THREE.Box3(), sphere: new THREE.Sphere(), visible: false });
      cell.indices.push(a, b, c);
      for (const j of [a, b, c]) cell.bounds.expandByPoint(v.fromBufferAttribute(p, j));
    }
    for (const cell of cells.values()) {
      cell.bounds.getBoundingSphere(cell.sphere);
      this.cells.push(cell);
    }
    this.indices = new THREE.BufferAttribute(p.count > 65535 ? new Uint32Array(count) : new Uint16Array(count), 1).setUsage(THREE.DynamicDrawUsage);
    geometry.setIndex(this.indices);
    geometry.setDrawRange(0, 0);
  }

  prepare(frustum: THREE.Frustum, x: number, z: number, distance: number): void {
    let changed = false;
    for (const cell of this.cells) {
      const b = cell.bounds;
      const dx = Math.max(b.min.x - x, 0, x - b.max.x);
      const dz = Math.max(b.min.z - z, 0, z - b.max.z);
      const visible = dx * dx + dz * dz <= distance * distance && frustum.intersectsSphere(cell.sphere);
      if (visible !== cell.visible) changed = true;
      cell.visible = visible;
    }
    if (!changed) return;
    let count = 0;
    const indices = this.indices.array as Uint16Array | Uint32Array;
    for (const cell of this.cells) {
      if (!cell.visible) continue;
      indices.set(cell.indices, count);
      count += cell.indices.length;
    }
    this.indices.clearUpdateRanges();
    this.indices.addUpdateRange(0, count);
    this.indices.needsUpdate = true;
    this.geometry.setDrawRange(0, count);
    this.visible = count > 0;
  }
}
