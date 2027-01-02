// Every tree of one kind of wood, conifers or broadleaves. All of them stand in the cells' batches as flat pictures, two triangles each; those
// round the camera are drawn by their models as well, from a few batches the camera's walk refills, and the shader hides the picture of a tree
// whose model shows.
import * as THREE from 'three';
import { PropBatch } from '../passRange';
import { spatialKey } from '../spatial';
import type { TreeReach } from './material';
import type { TreePictures } from './pictures';

export interface StandingTree {
  /** The prop's index in the layout. */
  readonly index: number;
  readonly kind: number;
  readonly matrix: THREE.Matrix4;
  readonly tint: THREE.Color;
}

/** How far the near models and the middle ones reach (m). */
export interface TreeLevels { readonly near: number; readonly mid: number }
/** The bands over which one model gives way to the next (m). */
const NEAR_BAND = 5;
const MID_BAND = 14;
/** How far the camera goes before the batches round it are filled again (m). */
const STEP = 3;
/** The most trees drawn by either model. In a thicker wood they reach less far. */
const MOST_NEAR = 200;
const MOST_MID = 700;

interface Cell {
  readonly mesh: PropBatch;
  readonly kinds: Uint8Array;
  readonly box: readonly [number, number, number, number];
}

/** Draws a batch's depth before anything else is lit (treeFirstMaterial): the same instances, none of its own. */
function first(mesh: THREE.InstancedMesh, twin: THREE.InstancedMesh): THREE.InstancedMesh {
  twin.name = `${mesh.name}-first`;
  twin.instanceMatrix = mesh.instanceMatrix;
  twin.count = mesh.count;
  twin.boundingSphere = mesh.boundingSphere;
  twin.frustumCulled = mesh.frustumCulled;
  twin.renderOrder = -2;
  return twin;
}

interface Pool { readonly mesh: THREE.InstancedMesh; readonly of: Array<{ cell: Cell; i: number; d: number }> }

export class TreeStand {
  readonly cells: Cell[] = [];
  /** The models' batches: each individual's near one, then its middle one. */
  readonly pools: Pool[];
  /** The depth of each batch, hung on it once the scene has it (layFirst). */
  private firsts: THREE.InstancedMesh[] = [];
  private readonly at = new THREE.Vector3(Infinity, 0, 0);
  private levels: TreeLevels = { near: 0, mid: 0 };
  private versions = -1;
  private zoom = 1;

  constructor(name: string, trees: readonly StandingTree[], near: readonly THREE.BufferGeometry[], mid: readonly THREE.BufferGeometry[], pictures: TreePictures, material: THREE.Material, depth: THREE.Material, private readonly reach: { value: TreeReach }, cellSize: number) {
    const buckets = new Map<string, StandingTree[]>();
    for (const t of trees) {
      const key = spatialKey(t.matrix.elements[12]!, t.matrix.elements[14]!, cellSize);
      const bucket = buckets.get(key);
      if (bucket) bucket.push(t);
      else buckets.set(key, [t]);
    }
    for (const bucket of buckets.values()) {
      const geo = pictures.quad();
      const kinds = Uint8Array.from(bucket, (t) => t.kind);
      geo.setAttribute('aKind', new THREE.InstancedBufferAttribute(Float32Array.from(kinds), 1));
      const mesh = new PropBatch(geo, material, bucket.length);
      mesh.name = name;
      mesh.userData.propIndices = bucket.map((t) => t.index);
      mesh.castShadow = mesh.receiveShadow = true;
      mesh.customDepthMaterial = depth;
      const box: [number, number, number, number] = [Infinity, Infinity, -Infinity, -Infinity];
      bucket.forEach((t, i) => {
        mesh.setMatrixAt(i, t.matrix);
        mesh.setColorAt(i, t.tint);
        const [x, z] = [t.matrix.elements[12]!, t.matrix.elements[14]!];
        box[0] = Math.min(box[0], x);
        box[1] = Math.min(box[1], z);
        box[2] = Math.max(box[2], x);
        box[3] = Math.max(box[3], z);
      });
      mesh.computeBoundingSphere();
      this.cells.push({ mesh, kinds, box });
    }
    const pool = (geo: THREE.BufferGeometry, most: number, casts: boolean): Pool => {
      const mesh = new THREE.InstancedMesh(geo, material, Math.min(most, trees.length));
      mesh.setColorAt(0, new THREE.Color(1, 1, 1));
      mesh.name = geo.name;
      mesh.count = 0;
      mesh.visible = false;
      mesh.frustumCulled = false;
      mesh.castShadow = casts;
      mesh.receiveShadow = true;
      mesh.customDepthMaterial = depth;
      return { mesh, of: [] };
    };
    // Beyond the near models the pictures cast the shadows.
    this.pools = [...near.map((g) => pool(g, MOST_NEAR, true)), ...mid.map((g) => pool(g, MOST_MID, false))];
  }

  /** Hangs on every batch the one that draws its depth first. */
  layFirst(material: THREE.Material): void {
    this.firsts = [...this.cells, ...this.pools].map(({ mesh }) => {
      const twin = first(mesh, mesh instanceof PropBatch ? new PropBatch(mesh.geometry, material, mesh.count) : new THREE.InstancedMesh(mesh.geometry, material, 0));
      mesh.add(twin);
      return twin;
    });
  }

  /** Whether the depth goes first: without it the picture is the same, and dearer. */
  setFirst(on: boolean): void {
    for (const m of this.firsts) m.visible = on;
  }

  setLevels2(l: TreeLevels): void {
    if (l.near !== this.levels.near) this.setLevels(l);
  }

  setLevels(levels: TreeLevels): void {
    this.levels = levels;
    this.at.x = Infinity;
  }

  /** Whether tree `i` of a cell is drawn by its near model, by its middle one or as a picture, from where the camera last was (tests). */
  levelOf(index: number): 'near' | 'mid' | 'picture' {
    const has = (pools: readonly Pool[]) => pools.some((p) => p.of.some((o) => (o.cell.mesh.userData.propIndices as number[])[o.i] === index));
    const half = this.pools.length / 2;
    return has(this.pools.slice(0, half)) ? 'near' : has(this.pools.slice(half)) ? 'mid' : 'picture';
  }

  /** Puts the trees round the camera into the models' batches. `zoom`: how much larger than usual the picture is (a scope's). */
  update(eye: THREE.Vector3, zoom: number): void {
    const k = Math.max(1, zoom);
    const far = this.levels.mid * k + STEP;
    let versions = 0;
    const cells = this.cells.filter(({ box, mesh }) => {
      const dx = Math.max(box[0] - eye.x, 0, eye.x - box[2]), dz = Math.max(box[1] - eye.z, 0, eye.z - box[3]);
      if (dx * dx + dz * dz > far * far) return false;
      versions += mesh.instanceMatrix.version + mesh.instanceColor!.version;
      return true;
    });
    // A tree that falls, or whose tint changes, moves its model too.
    if (this.at.distanceToSquared(eye) < STEP * STEP && versions === this.versions && Math.abs(k - this.zoom) < 0.02) return;
    this.at.copy(eye);
    this.versions = versions;
    this.zoom = k;
    const half = this.pools.length / 2;
    for (const p of this.pools) p.of.length = 0;
    const [near, mid] = [this.levels.near * k, this.levels.mid * k];
    const found: Array<{ cell: Cell; i: number; d: number }> = [];
    for (const cell of cells) {
      const m = cell.mesh.instanceMatrix.array;
      for (let i = 0; i < cell.kinds.length; i++) {
        const d = Math.hypot(m[16 * i + 12]! - eye.x, m[16 * i + 13]! - eye.y, m[16 * i + 14]! - eye.z);
        if (d < far) found.push({ cell, i, d });
      }
    }
    // The nearest first, so that they hide the others' leaves.
    found.sort((a, b) => a.d - b.d);
    const limit = (want: number, most: number) => Math.max(0, Math.min(want, (found[most]?.d ?? Infinity) - STEP));
    const nearTo = near && limit(near, MOST_NEAR), midTo = Math.max(nearTo, mid && limit(mid, MOST_MID));
    this.reach.value.set(Math.max(0, nearTo - NEAR_BAND), nearTo, Math.max(0, midTo - MID_BAND), midTo);
    // An empty level's band has no width, which smoothstep does not take.
    if (nearTo === 0) this.reach.value.set(-2, -1, this.reach.value.z, this.reach.value.w);
    for (const o of found) {
      const kind = o.cell.kinds[o.i]!;
      if (nearTo > 0 && o.d < nearTo + STEP) this.pools[kind]!.of.push(o);
      if (o.d > nearTo - NEAR_BAND - STEP && o.d < midTo + STEP) this.pools[half + kind]!.of.push(o);
    }
    for (const { mesh, of } of this.pools) {
      mesh.count = Math.min(of.length, mesh.instanceMatrix.count);
      mesh.visible = mesh.count > 0;
      for (const twin of mesh.children) (twin as THREE.InstancedMesh).count = mesh.count;
      if (mesh.count === 0) continue;
      const [m, c] = [mesh.instanceMatrix, mesh.instanceColor!];
      for (let n = 0; n < mesh.count; n++) {
        const { cell, i } = of[n]!;
        (m.array as Float32Array).set((cell.mesh.instanceMatrix.array as Float32Array).subarray(16 * i, 16 * i + 16), 16 * n);
        (c.array as Float32Array).set((cell.mesh.instanceColor!.array as Float32Array).subarray(3 * i, 3 * i + 3), 3 * n);
      }
      m.clearUpdateRanges();
      c.clearUpdateRanges();
      m.addUpdateRange(0, 16 * mesh.count);
      c.addUpdateRange(0, 3 * mesh.count);
      m.needsUpdate = c.needsUpdate = true;
    }
  }
}
