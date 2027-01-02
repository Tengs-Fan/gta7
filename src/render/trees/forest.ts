// The map's trees: which individual stands at each of the layout's trees and pines, how tall, how broad and of what green, and the two stands
// (stand.ts) that draw them. Where a trunk stands, and what a body meets of it, is the layout's.
import * as THREE from 'three';
import { localX, localZ, worldBounds } from '../../world/frame';
import { hashInts, type Building, type CityLayout, type Prop } from '../../world/layout';
import { assets } from '../assets';
import { broadleafTexture, leafMargin } from '../foliage';
import { OCCLUDER_AXIS, PINE_REACH } from '../occluderFade';
import { barkTextures } from '../textures';
import type { OccluderUniforms, WindUniforms } from '../props';
import { BROADLEAF_KINDS, broadleafTreeGeometry } from './broadleaves';
import { CONIFER_KINDS, coniferGeometry } from './conifers';
import { treeDepthMaterial, treeFirstMaterial, treeMaterial, treeView, type TreeLook } from './material';
import { TreePictures } from './pictures';
import { TreeStand, type StandingTree, type TreeLevels } from './stand';

const [MAPLE, ELM, LOCUST] = [0, 1, 2];

/** A draw 0..1 of a tree's own, from where it stands. */
const draw = (q: Prop, salt: number): number => (hashInts(Math.round(q.x * 8), Math.round(q.z * 8), salt) >>> 0) / 4294967296;

/** How each tier draws the trees: the reach (m) of the near models and of the middle ones. */
const LEVELS: Readonly<Record<'high' | 'medium' | 'low' | 'software', TreeLevels>> = {
  high: { near: 34, mid: 110 }, medium: { near: 17, mid: 52 }, low: { near: 10, mid: 34 }, software: { near: 0, mid: 22 },
};

export interface Stature { readonly kind: number; readonly wide: number; readonly tall: number }

/** What a broad-leaved tree of the layout is, `room` (m) the way from its trunk to the nearest wall. */
export function broadleafStature(q: Prop, room = Infinity): Stature {
  const u = draw(q, 21);
  // A street's trees are mixed; the county's maples are mostly that.
  let kind = q.maple ? (u < 0.8 ? MAPLE : LOCUST) : u < 0.34 ? MAPLE : u < 0.7 ? ELM : LOCUST;
  if (room < 4 * q.scale) kind = ELM;
  // Pruned clear of a wall.
  const wide = Math.min(0.88 + 0.26 * draw(q, 22), Math.max(0.5, room / ((kind === ELM ? 3.6 : 5.4) * q.scale)));
  return { kind, wide, tall: 0.9 + 0.2 * draw(q, 23) };
}

/** What a pine of the layout is: a third spruces, the rest old firs, wind-swept ones and young ones. */
export function coniferStature(q: Prop): Stature {
  const u = draw(q, 24);
  return { kind: u < 0.4 ? 0 : u < 0.64 ? 1 : u < 0.78 ? 2 : 3, wide: 0.9 + 0.24 * draw(q, 25), tall: 0.86 + 0.28 * draw(q, 26) };
}

/** How far a trunk's foot reaches from its middle, in the ground it stands on (m, before its scale). */
export const trunkFoot = (q: Prop): number => 0.35 * (q.kind === 'pine' ? coniferStature(q) : broadleafStature(q)).wide;

/** The stature the trees are drawn in, once the view has measured their room. */
const measured = new WeakMap<Prop, Stature>();
const statureOf = (q: Prop): Stature => measured.get(q) ?? broadleafStature(q);

let models: THREE.BufferGeometry[] | null = null;
const broadleaves = (): THREE.BufferGeometry[] => (models ??= BROADLEAF_KINDS.map((k) => broadleafTreeGeometry(k)));

/** A tree's crown as the camera keeps clear of it: balls that hold its leaves in any storm, and the leaves' own corners and middles, from its foot. */
export function crownOf(q: Prop): { balls: Array<{ at: readonly [number, number, number]; r: number }>; points: number[] } {
  const { kind, wide, tall } = statureOf(q);
  const g = broadleaves()[kind]!;
  const p = g.getAttribute('position');
  const points: number[] = [];
  const from = g.userData.leaves as number;
  for (let i = from; i < p.count; i++) points.push(p.getX(i) * wide, p.getY(i) * tall, p.getZ(i) * wide);
  const idx = g.index!;
  for (let t = 0; t < idx.count; t += 3) {
    const [a, b, c] = [idx.getX(t), idx.getX(t + 1), idx.getX(t + 2)];
    if (a < from) continue;
    points.push(((p.getX(a) + p.getX(b) + p.getX(c)) / 3) * wide, ((p.getY(a) + p.getY(b) + p.getY(c)) / 3) * tall, ((p.getZ(a) + p.getZ(b) + p.getZ(c)) / 3) * wide);
  }
  const k = Math.max(wide, tall);
  return { balls: (g.userData.masses as Array<{ at: [number, number, number]; r: number }>).map(({ at, r }) => ({ at: [at[0] * wide, at[1] * tall, at[2] * wide] as const, r: r * k + leafMargin(at[1] * tall + r * k) })), points };
}

/** The way (m) from a point to the nearest wall that stands as high as a crown, up to `most`. */
function roomAt(buildings: readonly Building[], x: number, z: number, most: number): number {
  let room = most;
  for (const b of buildings) {
    if (b.height < 4) continue;
    const [lx, lz] = [localX(b.frame, x, z), localZ(b.frame, x, z)];
    room = Math.min(room, Math.hypot(Math.max(b.rect.minX - lx, 0, lx - b.rect.maxX), Math.max(b.rect.minZ - lz, 0, lz - b.rect.maxZ)));
  }
  return room;
}

/** The buildings by squares of 32 m, each in every square a crown at its walls could stand in. */
function roomsOf(layout: CityLayout): (q: Prop) => number {
  const size = 32, most = 9;
  const squares = new Map<string, Building[]>();
  for (const b of layout.buildings) {
    const r = worldBounds(b.frame, b.rect);
    for (let i = Math.floor((r.minX - most) / size); i <= Math.floor((r.maxX + most) / size); i++) {
      for (let j = Math.floor((r.minZ - most) / size); j <= Math.floor((r.maxZ + most) / size); j++) {
        const list = squares.get(`${i},${j}`);
        if (list) list.push(b);
        else squares.set(`${i},${j}`, [b]);
      }
    }
  }
  return (q) => roomAt(squares.get(`${Math.floor(q.x / size)},${Math.floor(q.z / size)}`) ?? [], q.x, q.z, most);
}

export class Forest {
  readonly stands: readonly TreeStand[];
  private readonly pictures: TreePictures[] = [];
  private readonly materials: THREE.Material[] = [];
  private readonly firsts = new Map<TreeStand, THREE.Material>();

  /** `place`: a prop's own matrix (props.ts). `cell`: the side of a batch of trees (m). */
  constructor(layout: CityLayout, pines: readonly number[], trees: readonly number[], place: (q: Prop, m: THREE.Matrix4) => void, cell: number, wind: WindUniforms, occ: OccluderUniforms, fadeNear: readonly [number, number]) {
    const sheet = (id: string, wrapV = false): THREE.Texture | null => {
      const t = assets.texture(id) ?? null;
      if (!t) return null;
      t.wrapS = THREE.ClampToEdgeWrapping;
      t.wrapT = wrapV ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
      t.anisotropy = 4;
      return t;
    };
    const drawn = barkTextures();
    const bark = sheet('tex.tree_bark.albedo', true) ?? drawn.map, barkNormal = sheet('tex.tree_bark.normal', true) ?? drawn.normalMap;
    const standing = (list: readonly number[], of: (q: Prop) => Stature, tint: (q: Prop, kind: number) => THREE.Color): StandingTree[] => list.map((index) => {
      const q = layout.props[index]!;
      const { kind, wide, tall } = of(q);
      const matrix = new THREE.Matrix4();
      place(q, matrix);
      return { index, kind, matrix: matrix.scale(new THREE.Vector3(wide, tall, wide)), tint: tint(q, kind) };
    });
    const stand = (name: string, of: StandingTree[], near: THREE.BufferGeometry[], mid: THREE.BufferGeometry[], size: [number, number], look: Omit<TreeLook, 'name' | 'bark' | 'barkNormal' | 'pictures' | 'fadeNear'>): TreeStand => {
      const pictures = new TreePictures(near, size, look.sprays, bark);
      const whole: TreeLook = { ...look, name, bark, barkNormal, pictures, fadeNear };
      const reach = { value: new THREE.Vector4(-2, -1, -2, -1) };
      const material = treeMaterial(whole, reach, wind, occ);
      this.pictures.push(pictures);
      this.materials.push(material);
      const made = new TreeStand(name, of, near, mid, pictures, material, treeDepthMaterial(whole, reach), reach, cell);
      const depthFirst = treeFirstMaterial(whole, reach, wind, occ);
      this.materials.push(depthFirst);
      this.firsts.set(made, depthFirst);
      return made;
    };
    const room = roomsOf(layout);
    this.stands = [
      stand('conifers', standing(pines, coniferStature, coniferTint), CONIFER_KINDS.map((k) => coniferGeometry(k)), CONIFER_KINDS.map((k) => coniferGeometry(k, true)), [128, 256], {
        sprays: sheet('tex.conifer.albedo') ?? broadleafTexture(), through: new THREE.Color(0.5, 0.5, 0.2), own: new THREE.Vector2(0.25, 0.45), axis: OCCLUDER_AXIS.pine, reach: PINE_REACH, leavesDissolve: true, sway: 13,
      }),
      stand('trees', standing(trees, (q) => {
        const s = broadleafStature(q, room(q));
        measured.set(q, s);
        return s;
      }, broadleafTint), broadleaves(), BROADLEAF_KINDS.map((k) => broadleafTreeGeometry(k, true)), [192, 192], {
        sprays: sheet('tex.tree_leaves.albedo') ?? broadleafTexture(), through: new THREE.Color(1.5, 1.5, 0.5), own: new THREE.Vector2(0.1, 0.5), axis: OCCLUDER_AXIS.tree, reach: 0, leavesDissolve: false, sway: 0,
      }),
    ].filter((s) => s.cells.length > 0);
    this.setTier('high', false);
  }

  /** Once every batch is in the scene and its visibility known: their depth goes with them. */
  layFirst(): void {
    for (const s of this.stands) s.layFirst(this.firsts.get(s)!);
  }

  /** `smooth`: the picture is multisampled, so the leaves' edges can be too. */
  setTier(tier: keyof typeof LEVELS, smooth: boolean): void {
    for (const s of this.stands) {
      s.setLevels(LEVELS[tier]);
      s.setFirst(tier !== 'software');
    }
    for (const m of this.materials) {
      if (m.alphaToCoverage === smooth) continue;
      m.alphaToCoverage = smooth;
      m.needsUpdate = true;
    }
  }

  /** Draws the far trees' pictures: once, and again after the context was lost. */
  drawPictures(renderer: THREE.WebGLRenderer): void {
    for (const p of this.pictures) p.draw(renderer);
  }

  update(eye: THREE.Vector3, zoom: number): void {
    treeView.uTreeEye.value.copy(eye);
    for (const s of this.stands) s.update(eye, zoom);
    // DIAGNOSTIC, never committed
    const W = globalThis as unknown as { __gta7?: { teleport: (...a: unknown[]) => unknown }; __mode?: number; __abl?: boolean };
    if (W.__gta7 && !W.__abl) {
      W.__abl = true;
      const go = W.__gta7.teleport.bind(W.__gta7);
      let n = 0;
      W.__gta7.teleport = (...a) => { W.__mode = Math.floor(n++ / 5); return go(...a); };
    }
    const mode = W.__mode ?? 0;
    for (const s of this.stands) {
      for (const { mesh } of [...s.cells, ...s.pools]) {
        const pool = s.pools.some((p) => p.mesh === mesh);
        mesh.castShadow = mode !== 2 && mode !== 1 && (!pool || s.pools.findIndex((p) => p.mesh === mesh) < s.pools.length / 2);
        mesh.layers.mask = mode === 1 ? 0 : 1;
        (mesh.material as THREE.Material).depthFunc = mode === 4 ? THREE.NeverDepth : THREE.LessEqualDepth;
      }
      s.setFirst(false);
      s.setLevels2(mode === 3 ? { near: 0, mid: 0 } : LEVELS.medium);
    }
  }
}

/** Blue-green to yellow-green, a few thin and brown. */
function coniferTint(q: Prop): THREE.Color {
  const [u, v, w] = [draw(q, 31), draw(q, 32), draw(q, 33)];
  const k = 0.82 + 0.36 * w;
  if (v > 0.975) return new THREE.Color(1.55 * k, 1.05 * k, 0.7 * k);
  return new THREE.Color((0.84 + 0.34 * u) * k, (0.96 + 0.1 * v) * k, (1.18 - 0.4 * u) * k);
}

/** The green of late summer, each tree its own, one in a hundred on the turn. */
function broadleafTint(q: Prop, kind: number): THREE.Color {
  const [u, v, w] = [draw(q, 5), draw(q, 6), draw(q, 7)];
  if (kind !== ELM && w < (q.maple ? 0.03 : 0.01)) return new THREE.Color(1.7 + 0.3 * u, 1.15 - 0.2 * u, 0.5);
  return new THREE.Color(0.88 + 0.36 * u, 0.98 + 0.2 * v, 0.78 + 0.34 * u);
}
