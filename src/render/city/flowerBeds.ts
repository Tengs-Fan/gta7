// The parks' flower beds: thousands of plants of a few kinds. Those within a few steps of the camera are drawn whole, as
// instances of each kind's models; the others in sight as a cap of colour on a skirt of green, all in one mesh whose index list
// is written anew when a stretch of bed changes. It changes from the one to the other at once, so nothing is drawn twice, and
// past SIGHT, where a plant is well under a pixel, only the bed's soil is left. The streets' small beds lose their plants much
// sooner; up to SIGHT they then have a low cover in their flowers' colours (cover), so as not to look like bare earth.

import * as THREE from 'three';
import { Rng } from '../../core/rng';
import { IDENTITY } from '../../world/frame';
import { leaf } from '../country/lakeShore';
import { GeoBuilder, scaleRgb, type RGB } from '../geo';
import { LEAF_TILES } from '../foliage';
import type { V } from '../setPieceModels';

/** How far off the plants are whole, as a share of the shop fronts' reach (kitLod.ts): 30 m on High, 18 on Medium. */
const REACH = 1 / 6;
/** How far off they are drawn at all, as a share of the same: 450 m on High, 275 on Medium. */
const SIGHT = 2.5;
/** The same for the flowers of the streets' many small beds (wedges.ts): 60 m on High, 37 on Medium. Past it their hedge and their cover are left. */
export const STREET_SIGHT = 1 / 3;
const LEAF: readonly RGB[] = [[0.06, 0.12, 0.03], [0.085, 0.15, 0.04], [0.05, 0.1, 0.035]];
const HEDGE_LEAF: RGB = [0.06, 0.11, 0.035];
const TRI = [0, 0, 1, 0, 0.5, 1];
const UV = [0, 0, 1, 0, 1, 1, 0, 1];

export interface Plant { petals: readonly RGB[]; high: number; form: 'round' | 'spike' | 'cup' }
export const PLANTS = {
  white: { petals: [[0.78, 0.77, 0.72], [0.7, 0.68, 0.66]], high: 0.16, form: 'round' },
  marigold: { petals: [[0.8, 0.27, 0.02], [0.82, 0.42, 0.03]], high: 0.26, form: 'round' },
  geranium: { petals: [[0.62, 0.025, 0.03], [0.7, 0.05, 0.06]], high: 0.32, form: 'round' },
  petunia: { petals: [[0.55, 0.06, 0.3], [0.68, 0.24, 0.45], [0.36, 0.05, 0.36]], high: 0.24, form: 'cup' },
  salvia: { petals: [[0.07, 0.035, 0.25], [0.11, 0.05, 0.3]], high: 0.55, form: 'spike' },
  /** Weeds: sorrel gone to seed, and dry grass. */
  dock: { petals: [[0.17, 0.075, 0.035], [0.12, 0.14, 0.045]], high: 0.38, form: 'spike' },
  straw: { petals: [[0.36, 0.3, 0.15], [0.3, 0.24, 0.11]], high: 0.27, form: 'spike' },
  lily: { petals: [[0.8, 0.55, 0.06], [0.78, 0.3, 0.05]], high: 0.6, form: 'cup' },
} as const satisfies Record<string, Plant>;

/** One plant of a kind, standing on the origin. */
function plantModel(p: Plant, tone: RGB, rng: Rng): THREE.BufferGeometry {
  const g = new GeoBuilder(true);
  const h = p.high;
  // A bush of narrow leaves from several stems, some up among the flowers.
  for (let k = 0; k < 11; k++) {
    const [a, d] = [k * 2.4, 0.07 * Math.sqrt(k / 11)];
    leaf(g, Math.cos(a) * d, h * 0.175 * (k % 3), Math.sin(a) * d, h * rng.range(0.4, 0.62) + 0.03, rng.range(0.024, 0.042), a + rng.range(-0.4, 0.4), rng.range(0.4, 1.1), 2, scaleRgb(rng.pick(LEAF), 0.5), scaleRgb(rng.pick(LEAF), rng.range(0.85, 1.3)));
  }
  const heads = p.form === 'spike' ? 4 : p.form === 'cup' ? 6 : 8;
  for (let k = 0; k < heads; k++) {
    const [a, d] = [k * 2.4, 0.03 + 0.11 * Math.sqrt((k + 0.3) / heads)];
    const [hx, hy, hz] = [Math.cos(a) * d, h * rng.range(0.82, 1.02), Math.sin(a) * d];
    const c = scaleRgb(tone, rng.range(0.8, 1.12));
    if (p.form === 'spike') {
      // Florets in a ragged column round the stem, opening from below.
      for (let q = 0; q < 14; q++) {
        const [b, r] = [q * 2.4 + a, 0.024 * (1.15 - 0.75 * (q / 13)) * rng.range(0.7, 1.3)];
        const [px, pz, py] = [hx + Math.cos(b) * r, hz + Math.sin(b) * r, h * (0.48 + 0.55 * (q / 13))];
        g.tri(hx, py + 0.016, hz, px - Math.sin(b) * 0.009, py - 0.006, pz + Math.cos(b) * 0.009, px + Math.sin(b) * 0.009, py - 0.002, pz - Math.cos(b) * 0.009, TRI, scaleRgb(c, rng.range(0.6, 1.25)));
      }
      continue;
    }
    // Petals round a head, domed or cupped, in five.
    const r = (p.form === 'cup' ? 0.036 : 0.027) * rng.range(0.8, 1.25);
    const [rim, mid] = p.form === 'cup' ? [0.016, -0.012] : [-0.009, 0.011];
    for (let q = 0; q < 5; q++) {
      const [b0, b1] = [a + (q / 5) * 6.283, a + ((q + 1) / 5) * 6.283];
      g.tri(hx, hy + mid, hz, hx + Math.cos(b1) * r, hy + rim, hz + Math.sin(b1) * r, hx + Math.cos(b0) * r, hy + rim, hz + Math.sin(b0) * r, TRI, scaleRgb(c, q % 2 ? 0.88 : 1.05));
    }
  }
  return g.build();
}

/** A clipped hedge's cross-section, and the length of its model, which lies along x from the origin. */
const HEDGE = { high: 0.36, half: 0.15, long: 1.5 };

/** How far the shears missed the line at a place along a hedge: its height and thickness there, against the whole. */
const wander = (x: number): number => 1 + 0.07 * Math.sin(x * 4.19) + 0.05 * Math.sin(x * 12.57 + 1);

/** A stretch of clipped hedge: a core in shade, and all over it sprays off the trees' leaf sheet, none of them quite in line. */
function hedgeModel(rng: Rng): THREE.BufferGeometry {
  const { high, half, long } = HEDGE;
  const pos: number[] = [], nrm: number[] = [], uv: number[] = [], col: number[] = [];
  const [a, b, n, up] = [0, 1, 2, 3].map(() => new THREE.Vector3());
  const quad = (at: V, size: number, tile: number, tint: number): void => {
    const [u0, v0, u1, v1] = LEAF_TILES[tile]!;
    for (const [p, q] of [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]] as const) {
      pos.push(...at.map((v, k) => v + (a!.getComponent(k) * p + b!.getComponent(k) * q) * size));
      nrm.push(n!.x * 0.55, n!.y * 0.55 + 0.6, n!.z * 0.55);
      // A tile of its own height is a spray 0.45 m tall: its leaves 3 cm, as a box hedge's.
      if (tint < 0.2) uv.push((u0 + u1) / 2, (v0 + v1) / 2);
      else uv.push(p < 0 ? u0 : u1, q < 0 ? v0 : v1);
      col.push(tint, tint, tint * 0.95);
    }
  };
  const face = (nx: number, ny: number, nz: number, tilt: number, turn: number): void => {
    n!.set(nx + rng.range(-tilt, tilt), ny + rng.range(-tilt, tilt), nz + rng.range(-tilt, tilt)).normalize();
    up!.set(ny ? 1 : 0, ny ? 0 : 1, 0).applyAxisAngle(n!, rng.range(-turn, turn));
    a!.crossVectors(up!, n!).normalize();
    b!.crossVectors(n!, a!);
  };
  // The core: a side, a top and an end are each a few squares off the sheet's thickest spot.
  const inner = half - 0.04;
  for (let k = 0; k < 5; k++) {
    const x = (k + 0.5) * (long / 5);
    for (const s of [-1, 1]) {
      face(0, 0, s, 0, 0);
      quad([x, high / 2 - 0.04, s * inner], long / 10 + 0.01, 3, 0.12);
    }
    face(0, 1, 0, 0, 0);
    quad([x, high - 0.06, 0], long / 10, 3, 0.16);
  }
  const lay = (at: V, face_: V, tilt: number): void => {
    face(...face_, tilt, 3.14);
    quad(at, rng.range(0.15, 0.21), rng.chance(0.7) ? 3 : rng.int(0, 2), (0.5 + (0.75 * at[1]) / high) * rng.range(0.8, 1.2));
  };
  for (let k = 0; k < 26; k++) for (const s of [-1, 1]) lay([((k + rng.next()) / 26) * long, high * (0.2 + 0.62 * ((k * 0.618) % 1)), s * half * wander((k / 26) * long) * rng.range(0.86, 1.04)], [0, 0, s], 0.28);
  for (let k = 0; k < 22; k++) lay([((k + rng.next()) / 22) * long, high * wander((k / 22) * long) - 0.02 * rng.next(), rng.range(-0.6, 0.6) * half], [0, 1, 0], 0.32);
  for (const x of [0, long]) for (let k = 0; k < 4; k++) lay([x + (x ? -0.01 : 0.01), high * (0.25 + 0.18 * k), rng.range(-0.3, 0.3) * half], [x ? 1 : -1, 0, 0], 0.25);
  const g = new THREE.BufferGeometry();
  for (const [name, list, size] of [['position', pos, 3], ['normal', nrm, 3], ['uv', uv, 2], ['color', col, 3]] as const) g.setAttribute(name, new THREE.Float32BufferAttribute(list, size));
  return g;
}

/** `past`: what is drawn instead of the plants once they are out of their sight, and whether it is now. */
interface Stretch { bounds: THREE.Box3; sight: number; whole: boolean; seen: boolean; far: [number, number]; past?: [number, number]; left: boolean; near: Array<{ model: number; m: THREE.Matrix4 }> }

export class FlowerBeds {
  private readonly models: THREE.BufferGeometry[] = [];
  private readonly firstOf = new Map<Plant, number>();
  private readonly near: THREE.InstancedMesh[] = [];
  private readonly plants = new THREE.Group();
  // The distant plant cover is painted. Only the close hedges sample the leaf sheet.
  private g = new GeoBuilder(true, false, 'no-uv');
  private readonly stretches: Stretch[] = [];
  private readonly mesh: THREE.Mesh;
  private all: ArrayLike<number> = [];
  private readonly at = new THREE.Vector3();

  /** `hedges`: the clipped hedges' own material, with the trees' leaf sheet on it. */
  constructor(private readonly group: THREE.Group, private readonly material: THREE.Material, private readonly hedges: THREE.Material) {
    const rng = new Rng(9090);
    for (const p of Object.values(PLANTS) as Plant[]) {
      this.firstOf.set(p, this.models.length);
      for (const tone of p.petals) this.models.push(plantModel(p, tone, rng));
    }
    this.models.push(hedgeModel(rng));
    this.mesh = new THREE.Mesh(undefined, material);
  }

  /** What is planted from here on belongs to another stretch of bed, drawn as far as `sight` of the fronts' reach. */
  open(sight = SIGHT): void {
    this.g.stand(IDENTITY);
    this.stretches.push({ sight, bounds: new THREE.Box3(), whole: false, seen: true, left: false, far: [this.g.indexCount, this.g.indexCount], near: [] });
  }

  private put(model: number, m: THREE.Matrix4): GeoBuilder {
    const s = this.stretches[this.stretches.length - 1]!;
    s.near.push({ model, m });
    s.bounds.expandByPoint(this.at.setFromMatrixPosition(m));
    return this.g;
  }

  plant(x: number, y: number, z: number, p: Plant, rng: Rng): void {
    const [tall, turn, v] = [rng.range(0.8, 1.15), rng.range(0, 6.28), rng.int(0, p.petals.length - 1)];
    const g = this.put(this.firstOf.get(p)! + v, new THREE.Matrix4().makeRotationY(turn).scale(new THREE.Vector3(1, tall, 1)).setPosition(x, y, z));
    // From afar a cap of flowers on a skirt of green.
    const [h, r] = [p.high * tall, 0.17];
    const green = scaleRgb(LEAF[v]!, 0.8);
    for (let q = 0; q < 3; q++) {
      const on = (k: number, s: number, up: number): V => [x + Math.cos(turn + k * 2.094) * r * s, y + up, z + Math.sin(turn + k * 2.094) * r * s];
      g.tri(x, y + h, z, ...on(q + 1, 1, h * 0.72), ...on(q, 1, h * 0.72), TRI, p.petals[v]!);
      g.quad(...on(q + 1, 1.1, 0), ...on(q, 1.1, 0), ...on(q, 1, h * 0.72), ...on(q + 1, 1, h * 0.72), UV, green);
    }
    this.close();
  }

  /** What the stretch just planted looks like from past its plants' sight: `draw` adds it to the far mesh. */
  cover(draw: (g: GeoBuilder) => void): void {
    const from = this.g.indexCount;
    draw(this.g);
    this.stretches[this.stretches.length - 1]!.past = [from, this.g.indexCount];
  }

  /** A clipped hedge from a to b on ground at y. */
  hedge(a: { x: number; z: number }, b: { x: number; z: number }, y: number): void {
    const whole = Math.hypot(b.x - a.x, b.z - a.z);
    const [dx, dz] = [(b.x - a.x) / whole, (b.z - a.z) / whole];
    const n = Math.max(1, Math.round(whole / HEDGE.long));
    const long = whole / n;
    const inner = HEDGE.half - 0.02;
    // A point u m along, o m to its right and h m up.
    const at = (u: number, h: number, o: number): V => [a.x + dx * u - dz * o, h, a.z + dz * u + dx * o];
    for (let k = 0; k < n; k++) {
      const [u, v] = [k * long, (k + 1) * long];
      // Every other piece the other way round, so that the leaves do not repeat.
      const flip = k % 2 === 1;
      const m = new THREE.Matrix4().makeRotationY(Math.atan2(-dz, dx) + (flip ? Math.PI : 0)).setPosition(...at(flip ? v : u, y, 0));
      const g = this.put(this.models.length - 1, m.scale(new THREE.Vector3(long / HEDGE.long, 1, 1)));
      // From afar four lumps of their own height and green, the top in more light than the sides.
      for (let q = 0; q < 4; q++) {
        const [p0, p1] = [u + ((v - u) * q) / 4, u + ((v - u) * (q + 1)) / 4];
        const h = y + HEDGE.high * wander(p0 + (v - u) * 0.125) - 0.01;
        const tone = 0.8 + 0.4 * (((k * 4 + q) * 0.618) % 1);
        const side = scaleRgb(HEDGE_LEAF, 0.7 * tone);
        const [low, top] = [y - 0.05, h - 0.05];
        g.quad(...at(p0, low, inner), ...at(p1, low, inner), ...at(p1, top, inner), ...at(p0, top, inner), UV, side);
        g.quad(...at(p1, low, -inner), ...at(p0, low, -inner), ...at(p0, top, -inner), ...at(p1, top, -inner), UV, side);
        g.quad(...at(p0, low, -inner), ...at(p0, low, inner), ...at(p0, top, inner), ...at(p0, top, -inner), UV, side);
        g.quad(...at(p1, low, inner), ...at(p1, low, -inner), ...at(p1, top, -inner), ...at(p1, top, inner), UV, side);
        g.quad(...at(p0, h, inner), ...at(p1, h, inner), ...at(p1, h, -inner), ...at(p0, h, -inner), UV, scaleRgb(HEDGE_LEAF, 1.45 * tone));
      }
      this.close();
    }
  }

  /** A clipped hedge from one spot to another in any direction, about a piece's length apart; `size` times as high and thick as a bed's. */
  hedgeBetween(ax: number, az: number, bx: number, bz: number, y: number, size = 1): void {
    const long = Math.hypot(bx - ax, bz - az);
    const [ux, uz] = [(bx - ax) / long, (bz - az) / long];
    // Every other piece the other way round, as in a straight one.
    const flip = (this.stretches[this.stretches.length - 1]!.near.length & 1) === 1;
    const m = new THREE.Matrix4().makeRotationY(Math.atan2(-uz, ux) + (flip ? Math.PI : 0)).setPosition(flip ? bx : ax, y, flip ? bz : az);
    const g = this.put(this.models.length - 1, m.scale(new THREE.Vector3(long / HEDGE.long, size, size)));
    const r = (HEDGE.half - 0.02) * size;
    const [px, pz] = [-uz * r, ux * r];
    for (let q = 0; q < 4; q++) {
      const [s, e] = [(q / 4) * long, ((q + 1) / 4) * long];
      const [x0, z0, x1, z1] = [ax + ux * s, az + uz * s, ax + ux * e, az + uz * e];
      const h = y + (HEDGE.high * wander(ax + az + s) - 0.01) * size;
      const tone = 0.8 + 0.4 * ((this.stretches.length * 0.31 + q * 0.618) % 1);
      const [side, top] = [scaleRgb(HEDGE_LEAF, 0.7 * tone), scaleRgb(HEDGE_LEAF, 1.45 * tone)];
      g.wall(x0 + px, z0 + pz, x1 + px, z1 + pz, y - 0.05, h, { kind: 'world', scale: 1 }, side);
      g.wall(x1 - px, z1 - pz, x0 - px, z0 - pz, y - 0.05, h, { kind: 'world', scale: 1 }, side);
      g.quad(x0 + px, h, z0 + pz, x1 + px, h, z1 + pz, x1 - px, h, z1 - pz, x0 - px, h, z0 - pz, UV, top);
    }
    this.close();
  }

  private close(): void {
    this.stretches[this.stretches.length - 1]!.far[1] = this.g.indexCount;
  }

  /** Keep both instanced materials in the scene for shader warm-up before the first drive past a bed. */
  finish(): void {
    const { mesh } = this;
    mesh.geometry = this.g.build();
    // Only the packed mesh and its indices are needed when switching between near and far.
    this.g = new GeoBuilder(true, false, 'no-uv');
    this.all = mesh.geometry.index!.array.slice();
    mesh.name = 'park-flowers';
    mesh.receiveShadow = true;
    this.group.add(mesh);
    const count = this.models.map(() => 0);
    for (const s of this.stretches) for (const q of s.near) count[q.model]!++;
    this.models.forEach((g, k) => {
      const mesh = new THREE.InstancedMesh(g, k === this.models.length - 1 ? this.hedges : this.material, count[k]!);
      mesh.name = 'park-plants';
      mesh.count = 0;
      mesh.visible = false;
      mesh.receiveShadow = true;
      this.near.push(mesh);
      this.plants.add(mesh);
    });
    this.plants.visible = false;
    this.group.add(this.plants);
  }

  /** The stretches near (x, z) whole, the others in sight far; `reach` as the shop fronts have it. */
  update(x: number, z: number, reach: number): void {
    const r = reach * REACH;
    let changed = false;
    for (const s of this.stretches) {
      const b = s.bounds;
      const d = Math.hypot(Math.max(b.min.x - x, 0, x - b.max.x), Math.max(b.min.z - z, 0, z - b.max.z));
      const whole = d <= (s.whole ? r + 2 : r);
      const seen = d <= reach * s.sight + (s.seen ? Math.min(20, reach * s.sight * 0.1) : 0);
      const left = !!s.past && !seen && d <= reach * SIGHT + (s.left ? 20 : 0);
      if (whole !== s.whole || seen !== s.seen || left !== s.left) changed = true;
      s.whole = whole;
      s.seen = seen;
      s.left = left;
    }
    if (!changed) return;
    const index = this.mesh.geometry.index!;
    let n = 0;
    for (const s of this.stretches) {
      const range = s.left ? s.past : s.seen && !s.whole ? s.far : undefined;
      if (range) for (let i = range[0]; i < range[1]; i++) index.array[n++] = this.all[i]!;
    }
    index.clearUpdateRanges();
    index.addUpdateRange(0, n);
    index.needsUpdate = true;
    this.mesh.geometry.setDrawRange(0, n);
    for (const m of this.near) m.count = 0;
    for (const s of this.stretches) if (s.whole) for (const q of s.near) {
      const mesh = this.near[q.model]!;
      mesh.setMatrixAt(mesh.count++, q.m);
    }
    this.plants.visible = false;
    for (const m of this.near) {
      m.visible = m.count > 0;
      if (!m.visible) continue;
      this.plants.visible = true;
      m.instanceMatrix.needsUpdate = true;
      m.computeBoundingSphere();
    }
  }
}
