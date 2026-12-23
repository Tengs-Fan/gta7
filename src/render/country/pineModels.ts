// Pinewood's pines (world/country/lakeland.ts) as one model for PropsView to instance, and the patch that makes each
// tree its own: a slender conifer, a barked trunk under seven overlapping skirts of needles that narrow to a spire, each
// skirt's hem cut into boughs whose tips droop, raggedly on the lowest two, and a few dead branches on the trunk under
// them. 106 triangles: one non-indexed geometry, its origin at its foot, 11.7 m tall at scale 1, with a vertex colour
// from the dark inner needles by the trunk to the lighter, yellower tips, and a texture of needle sprays and bark.
// The instance's place picks, by a hash, the tree's age (a young one full to the ground and broad, a mature one, an old
// one taller and narrower over a long bare trunk with dead branches), how far its boughs droop, a slight lean and a turn
// of each skirt of its own (patchPine, in the vertex shader, its shadow too: pineDepthMaterial), so a wood is not one tree
// repeated. A skirt's normals are the cone's, not its facets', so it shades round rather than in flat panels.

import * as THREE from 'three';
import { Rng } from '../../core/rng';
import { hashInts } from '../../world/layout';
import { canvas, toTexture } from '../textures/misc';

/** The pine's skirts of needles: from the lowest, its hem's height over the foot, its radius there and its height. */
export const PINE_TIERS = Array.from({ length: 7 }, (_, k) => ({ y: 1.7 + k * 1.35, r: 2.05 - k * 0.27, h: 2.5 - k * 0.12, boughs: k < 4 ? 7 : 5 }));
/** The pine's whole height (m, at scale 1). */
export const PINE_H = PINE_TIERS[6]!.y + PINE_TIERS[6]!.h;
/** How far a bough's tip droops under the hem (m), and how far up the notch between two tips rises over it. */
const DROOP = 0.22;
const NOTCH = 0.16;
/** The trunk's sides and its radius at the foot and at the top. */
const TRUNK_SIDES = 6;
const TRUNK_R = [0.24, 0.06] as const;
/** Dead branches on the trunk under the lowest skirt (shown on the older trees). */
const DEAD = 4;

/**
 * The breadth of a young tree and of an old one, of the model's. No broader than 1.08, so a young one's boughs at the
 * camera's height stay within the reach of its dissolve (occluderFade.ts PINE_REACH and OCCLUDER_CAPSULE_FULL, 2 m).
 */
const WIDE_YOUNG = 1.08;
const WIDE_OLD = 0.84;
/** The most a tree leans off upright (m a metre of height, along x and along z). */
const LEAN = 0.025;

/** The parts of the model, in aPine.x: what the vertex shader does to each. */
const TRUNK = 0;
const NEEDLES = 1;
const DEAD_PART = 2;

/** Where the texture's two halves lie along u: the needle sprays left, the bark right. */
const NEEDLE_U = [0.02, 0.48] as const;
const BARK_U = [0.52, 0.98] as const;

const INNER = new THREE.Color(0x163f2c);
const MID = new THREE.Color(0x2b6a45);
const TIP = new THREE.Color(0x6a9a4c);
const BARK = new THREE.Color(0x8a6248);
const DEAD_WOOD = new THREE.Color(0x6f6152);

class PineBuilder {
  readonly pos: number[] = [];
  readonly nrm: number[] = [];
  readonly col: number[] = [];
  readonly uv: number[] = [];
  /** Per vertex: the part, the skirt (0 to 1 up the tree), and how much of a bough's tip the vertex is (0 to 1). */
  readonly pine: number[] = [];

  vertex(p: readonly number[], n: readonly number[], c: THREE.Color, uv: readonly number[], part: number, tier: number, tip: number): void {
    this.pos.push(p[0]!, p[1]!, p[2]!);
    const l = Math.hypot(n[0]!, n[1]!, n[2]!);
    this.nrm.push(n[0]! / l, n[1]! / l, n[2]! / l);
    this.col.push(c.r, c.g, c.b);
    this.uv.push(uv[0]!, uv[1]!);
    this.pine.push(part, tier, tip);
  }
}

/**
 * A skirt: a cone from its apex down to a hem of `n` boughs, the tips at `r` drooping DROOP under `y`, the notches between
 * them at 0.72 r and NOTCH over it; `ragged` jitters each tip's reach and droop (the lowest skirts). Each vertex takes the
 * cone's normal there (straight up at the apex), its colour from the dark inner needles at the notches and the apex to
 * the light tips, and u across the needle sprays, v from the apex to the hem.
 */
function skirt(b: PineBuilder, k: number, rng: Rng, ragged: number): void {
  const { y, r, h, boughs: n } = PINE_TIERS[k]!;
  const tier = k / (PINE_TIERS.length - 1);
  const len = Math.hypot(r, h);
  const ny = r / len;
  const nr = h / len;
  const phase = k * 0.7;
  const reach = Array.from({ length: n }, () => 1 + rng.range(-ragged, ragged * 0.4));
  const sag = Array.from({ length: n }, () => DROOP * (1 + rng.range(-ragged, ragged) * 2.5));
  const hem = (i: number) => {
    const j = i % (2 * n);
    const a = phase + (j / (2 * n)) * Math.PI * 2;
    const tip = j % 2 === 0;
    const out = tip ? r * reach[j / 2]! : r * 0.72;
    const c = Math.cos(a);
    const s = Math.sin(a);
    // A tip's normal leans further out, a notch's further up, so the boughs read as boughs in the light.
    const lean = tip ? 1.1 : 0.75;
    return { p: [c * out, tip ? y - sag[j / 2]! : y + NOTCH, s * out], n: [c * nr * lean, ny, s * nr * lean], tip };
  };
  // The higher skirts are lighter: more of their needles see the sky.
  const tipCol = TIP.clone().lerp(MID, 0.25 - tier * 0.25);
  const innerCol = INNER.clone().lerp(MID, tier * 0.35);
  const apexCol = MID.clone().lerp(INNER, 0.45 - tier * 0.3);
  for (let i = 0; i < 2 * n; i++) {
    const a = hem(i);
    const c = hem(i + 1);
    // Wound to face outward and up (seen from outside, counter-clockwise): the apex, then the next hem point, then this one.
    const u = (p: { tip: boolean }, first: boolean) => (p.tip ? (first ? NEEDLE_U[0] : NEEDLE_U[1]) : (first ? NEEDLE_U[1] : NEEDLE_U[0]));
    b.vertex([0, y + h, 0], [0, 1, 0], apexCol, [(NEEDLE_U[0] + NEEDLE_U[1]) / 2, 0.02], NEEDLES, tier, 0);
    b.vertex(c.p, c.n, c.tip ? tipCol : innerCol, [u(c, false), 0.98], NEEDLES, tier, c.tip ? 1 : 0);
    b.vertex(a.p, a.n, a.tip ? tipCol : innerCol, [u(a, true), 0.98], NEEDLES, tier, a.tip ? 1 : 0);
  }
}

/** The trunk: TRUNK_SIDES sides open at both ends (its foot is in the ground, its top inside the spire), in bark. */
function trunk(b: PineBuilder): void {
  const top = PINE_H - 0.5;
  const at = (k: number, y: number): number[] => {
    const a = (k / TRUNK_SIDES) * Math.PI * 2;
    const r = TRUNK_R[0] + (TRUNK_R[1] - TRUNK_R[0]) * (y / top);
    return [Math.cos(a) * r, y, -Math.sin(a) * r];
  };
  const n = (k: number): number[] => {
    const a = (k / TRUNK_SIDES) * Math.PI * 2;
    return [Math.cos(a), 0.04, -Math.sin(a)];
  };
  const v = top / 2.5;
  for (let k = 0; k < TRUNK_SIDES; k++) {
    // Each side takes the bark's width, mirrored on every other one so the plates meet at the edges.
    const [u0, u1] = k % 2 === 0 ? BARK_U : [BARK_U[1], BARK_U[0]];
    const quad = [[k, 0, u0, 0], [k + 1, 0, u1, 0], [k + 1, top, u1, v], [k, top, u0, v]] as const;
    for (const i of [0, 1, 2, 0, 2, 3]) {
      const [s, y, u, vv] = quad[i]!;
      b.vertex(at(s, y), n(s), BARK.clone().multiplyScalar(y > 0 ? 1 : 0.8), [u, vv], TRUNK, 0, 0);
    }
  }
}

/**
 * Dead branches: DEAD bare twigs sticking out and down from the trunk under the lowest skirt, each a thin blade seen from
 * both faces, between y 0 and 1 of their own (patchPine sets them under the tree's crown, or folds them into the trunk).
 */
function deadBranches(b: PineBuilder, rng: Rng): void {
  for (let k = 0; k < DEAD; k++) {
    const a = (k / DEAD) * Math.PI * 2 + rng.range(-0.4, 0.4);
    const y = (k + 0.5) / DEAD;
    const len = rng.range(0.7, 1.15);
    const c = Math.cos(a);
    const s = Math.sin(a);
    const root = [c * 0.12, y, -s * 0.12];
    const end = [c * len, y - 0.12, -s * len];
    // A blade 6 cm deep at its root, to a point; its normal up and out.
    const nrm = [c * 0.3, 1, -s * 0.3];
    b.vertex(root, nrm, DEAD_WOOD, [BARK_U[0], 0], DEAD_PART, y, 0);
    b.vertex(end, nrm, DEAD_WOOD, [BARK_U[1], 0.3], DEAD_PART, y, 1);
    b.vertex([root[0]!, y + 0.06, root[2]!], nrm, DEAD_WOOD, [BARK_U[0], 0.05], DEAD_PART, y, 0);
    b.vertex(root, nrm, DEAD_WOOD, [BARK_U[0], 0], DEAD_PART, y, 0);
    b.vertex([root[0]! - s * 0.04, y - 0.02, root[2]! - c * 0.04], nrm, DEAD_WOOD, [BARK_U[0], 0.05], DEAD_PART, y, 0);
    b.vertex(end, nrm, DEAD_WOOD, [BARK_U[1], 0.3], DEAD_PART, y, 1);
  }
}

export function pineGeometry(): THREE.BufferGeometry {
  const b = new PineBuilder();
  const rng = new Rng(1717);
  trunk(b);
  PINE_TIERS.forEach((_, k) => skirt(b, k, rng, k === 0 ? 0.14 : k === 1 ? 0.08 : 0.03));
  deadBranches(b, rng);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(b.pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(b.nrm, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(b.col, 3));
  g.setAttribute('aPineUv', new THREE.Float32BufferAttribute(b.uv, 2));
  g.setAttribute('aPine', new THREE.Float32BufferAttribute(b.pine, 3));
  g.name = 'pine';
  g.userData.parts = ['trunk', ...PINE_TIERS.map(() => 'needles'), 'dead'];
  boundShapes(g);
  return g;
}

/**
 * The geometry's box and sphere over every tree the shader draws from it (PINE_SHAPE: any age, droop, lean and turn of
 * its skirts), not over the model: an old pine's spire stands 1.6 m over the model's, and a batch of one bounded on the
 * model lost its tip at the screen's edge. Both lie on the trunk's axis, so an instance's turn does not move them.
 */
function boundShapes(g: THREE.BufferGeometry): void {
  const pos = g.getAttribute('position');
  const pine = g.getAttribute('aPine');
  const pts: Array<readonly [number, number]> = [];
  for (let step = 0; step <= 20; step++) {
    const age = step / 20;
    const base = 0.6 + (3.4 - 0.6) * age * age;
    const tall = 0.82 + (1.14 - 0.82) * age;
    const wide = WIDE_YOUNG + (WIDE_OLD - WIDE_YOUNG) * age;
    for (let i = 0; i < pos.count; i++) {
      const part = pine.getX(i);
      const out = Math.hypot(pos.getX(i), pos.getZ(i));
      const y0 = pos.getY(i);
      // The droop runs 0.5 to 1.6 of the model's.
      for (const droop of [0.5, 1.6]) {
        let y = y0 * tall;
        let r = out;
        if (part === NEEDLES) {
          y = base + ((y0 - PINE_TIERS[0]!.y) / (PINE_H - PINE_TIERS[0]!.y)) * (PINE_H * tall - base) - pine.getZ(i) * DROOP * (droop - 1);
          r = out * wide;
        } else if (part === DEAD_PART) y = base * (0.25 + 0.7 * y0);
        pts.push([r + LEAN * Math.SQRT2 * Math.abs(y), y]);
      }
    }
  }
  const reach = Math.max(...pts.map(([r]) => r));
  const minY = Math.min(...pts.map(([, y]) => y));
  const maxY = Math.max(...pts.map(([, y]) => y));
  const mid = (minY + maxY) / 2;
  g.boundingBox = new THREE.Box3(new THREE.Vector3(-reach, minY, -reach), new THREE.Vector3(reach, maxY, reach));
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, mid, 0), Math.max(...pts.map(([r, y]) => Math.hypot(r, y - mid))));
}

/** The scanned conifer's textures: the boughs' sheet (scripts/assets/bake/conifer.py) and the bark. Without them the drawn pine stands. */
export const CONIFER_ID = 'tex.conifer.albedo';
export const PINE_BARK_ID = 'tex.pine_bark.albedo';
/** The sheet: a bough, foot left, over its upper half; a treetop, foot down, at the lower left; a dead bough, foot left, at the lower right. */
const SHEET = { bough: [0.004, 0.505, 0.996, 0.995], top: [0.01, 0.002, 0.49, 0.49], dead: [0.502, 0.01, 0.99, 0.49] } as const;
/** Boughs of the near model and of the far one. */
const BOUGHS = 62;
const BOUGHS_FAR = 30;

/**
 * The pine off the scan: a barked trunk, BOUGHS boughs round it by the golden angle over shaded twigs that close the crown, each a card folded along its rib so it
 * shows from the side as well as from above, long and drooping low down, short and rising near the top, and a treetop on
 * two crossed cards. The parts and their numbers (aPine) are pineGeometry's, so the same shader gives each tree its age,
 * its droop and its lean; `far` is half the boughs, broader, each flat.
 */
export function coniferGeometry(far = false): THREE.BufferGeometry {
  const pos: number[] = [], nrm: number[] = [], col: number[] = [], uv: number[] = [], pine: number[] = [];
  const h = (k: number, salt: number) => hashInts(k, salt, 0x91e) / 4294967296;
  const v = (p: readonly number[], n: readonly number[], shade: number, u: readonly [number, number], part: number, group: number, tip: number) => {
    pos.push(p[0]!, p[1]!, p[2]!);
    const l = Math.hypot(n[0]!, n[1]!, n[2]!);
    nrm.push(n[0]! / l, n[1]! / l, n[2]! / l);
    col.push(shade, shade, shade);
    uv.push(u[0], u[1]);
    pine.push(part, group, tip);
  };
  const base = PINE_TIERS[0]!.y;
  const top = PINE_H - 0.5;
  const sides = far ? 4 : 7;
  for (let k = 0; k < sides; k++) {
    const at = (j: number, y: number) => {
      const a = (j / sides) * Math.PI * 2;
      const r = TRUNK_R[0] + (TRUNK_R[1] - TRUNK_R[0]) * (y / top);
      return [Math.cos(a) * r, y, -Math.sin(a) * r];
    };
    for (const [j, y] of [[k, 0], [k + 1, 0], [k + 1, top], [k, 0], [k + 1, top], [k, top]] as const) {
      const a = (j / sides) * Math.PI * 2;
      // Under the crown the trunk is in its shade.
      v(at(j, y), [Math.cos(a), 0.04, -Math.sin(a)], y > 0 ? 0.36 : 1, [(j / sides) * 2, y / 1.1], TRUNK, 0, 0);
    }
  }
  const count = far ? BOUGHS_FAR : BOUGHS;
  const [u0, v0, u1, v1] = SHEET.bough;
  // The heart: the twigs near the trunk that the boughs' cards leave out, the treetop's picture stacked up the crown on
  // crossed cards in half shade, each stack narrower than the one under it.
  const [c0, e0, c1, e1] = SHEET.top;
  const stacks = far ? 3 : 4;
  for (let k = 0; k < stacks * 2; k++) {
    const t = Math.floor(k / 2) / stacks;
    const a = k * (Math.PI / 2 + 0.35);
    const r = 1.35 * (1 - t) + 0.3;
    const [x, z, y0, y1] = [Math.cos(a) * r, Math.sin(a) * r, base + t * (PINE_H - base) - 0.1, base + Math.min(1, t + 1.5 / stacks) * (PINE_H - base) - 0.4];
    const q = [[[-x, y0, -z], c0, e0], [[x, y0, z], c1, e0], [[x, y1, z], c1, e1], [[-x, y1, -z], c0, e1]] as const;
    for (const i of [0, 1, 2, 0, 2, 3]) v(q[i]![0], [q[i]![0][0], 0.7, q[i]![0][2]], 0.5 + 0.2 * t, [q[i]![1], q[i]![2]], NEEDLES, Math.floor(t * 6.99) / 6, 0);
  }
  const mid = (v0 + v1) / 2;
  for (let k = 0; k < count; k++) {
    // More of them lower down, where they are long.
    const t = ((k + 0.5) / count) ** 1.12 * 0.9;
    const y = base + 0.25 + t * (PINE_H - base);
    const a = k * 2.39996 + (h(k, 1) - 0.5) * 0.7;
    const len = (1.68 * (1 - t) ** 0.72 + 0.16) * (0.84 + 0.18 * h(k, 2));
    // Low boughs hang, high ones reach up; the tip of each lifts a little again.
    const elev = -0.42 + 0.95 * t + (h(k, 3) - 0.5) * 0.24;
    const half = Math.max(len, 0.5) * (far ? 0.52 : 0.46);
    const fold = far ? 0.55 * (k % 2 ? 1 : -1) : 0.75 + 0.35 * h(k, 4);
    const [cx, cz] = [Math.cos(a), -Math.sin(a)];
    // Each group of boughs keeps to itself in the shader's turn of the crown, so none of it parts from its place among the others.
    const group = Math.floor(t * 6.99) / 6;
    const rib = (f: number): number[] => {
      const out = 0.03 + Math.cos(elev) * len * f;
      return [cx * out, y + Math.sin(elev) * len * f + 0.08 * len * f * f, cz * out];
    };
    const edge = (f: number, s: number): number[] => {
      const p = rib(f);
      const down = far ? Math.sin(fold) * s : -Math.sin(fold);
      return [p[0]! - cz * s * half * Math.cos(fold), p[1]! + half * down, p[2]! + cx * s * half * Math.cos(fold)];
    };
    const put = (p: number[], u: number, w: number, f: number) => {
      // Rounded over the crown: lit from above and from outside, dark towards the trunk.
      const depth = Math.min(1, Math.hypot(p[0]!, p[2]!) / (1.7 * (1 - t) + 0.25));
      v(p, [p[0]! * 0.8, 0.55 + 0.5 * t, p[2]! * 0.8], (0.4 + 0.66 * depth) * (0.88 + 0.24 * h(k, 5)), [u, w], NEEDLES, group, f);
    };
    if (far) {
      const q = [[edge(0, -1), u0, v1, 0], [edge(1, -1), u1, v1, 1], [edge(1, 1), u1, v0, 1], [edge(0, 1), u0, v0, 0]] as const;
      for (const i of [0, 2, 1, 0, 3, 2]) put(q[i]![0], q[i]![1], q[i]![2], q[i]![3]);
      continue;
    }
    for (const s of [-1, 1]) {
      const w = s < 0 ? v1 : v0;
      const q = [[rib(0), u0, mid, 0], [rib(1), u1, mid, 1], [edge(1, s), u1, w, 1], [edge(0, s), u0, w, 0]] as const;
      for (const i of s < 0 ? [0, 1, 2, 0, 2, 3] : [0, 2, 1, 0, 3, 2]) put(q[i]![0], q[i]![1], q[i]![2], q[i]![3]);
    }
  }
  // The treetop.
  const [a0, b0, a1, b1] = SHEET.top;
  for (let k = 0; k < 2; k++) {
    const a = k * Math.PI / 2 + 0.4;
    const [x, z, y0, y1] = [Math.cos(a) * 0.62, Math.sin(a) * 0.62, PINE_H - 2.3, PINE_H];
    const q = [[[-x, y0, -z], a0, b0], [[x, y0, z], a1, b0], [[x, y1, z], a1, b1], [[-x, y1, -z], a0, b1]] as const;
    for (const i of [0, 1, 2, 0, 2, 3]) v(q[i]![0], [q[i]![0][0], 0.8, q[i]![0][2]], 0.95, [q[i]![1], q[i]![2]], NEEDLES, 1, 0);
  }
  // Dead boughs under the crown, on the older trees.
  const [d0, f0, d1, f1] = SHEET.dead;
  for (let k = 0; k < (far ? 2 : 5); k++) {
    const a = k * 2.39996 + 0.5;
    const len = 0.8 + 0.6 * h(k, 7);
    const y = (k + 0.5) / 5;
    const [cx, cz] = [Math.cos(a), -Math.sin(a)];
    const q = [[[cx * 0.1, y - 0.17, cz * 0.1], d0, f0], [[cx * len, y - 0.26, cz * len], d1, f0], [[cx * len, y + 0.02, cz * len], d1, f1], [[cx * 0.1, y + 0.11, cz * 0.1], d0, f1]] as const;
    for (const i of [0, 1, 2, 0, 2, 3]) v(q[i]![0], [cx * 0.3, 1, cz * 0.3], 0.9, [q[i]![1], q[i]![2]], DEAD_PART, y, 0);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('aPine', new THREE.Float32BufferAttribute(pine, 3));
  g.name = far ? 'pine-far' : 'pine';
  boundShapes(g);
  return g;
}

let pineTex: THREE.Texture | null = null;

/**
 * The pine's texture, 256 px square: on the left, a bough's needles seen from outside, sprays fanning from the apex
 * (v 0) to the hem (v 1), darker in their depths and lighter at their ends; on the right, red-brown bark in plates split
 * by dark fissures running up the trunk. Grey about 0.5 on average (linear), so doubled it multiplies the vertex colour
 * without changing its tone.
 */
export function pineTexture(): THREE.Texture {
  if (pineTex) return pineTex;
  const S = 256;
  const [c, ctx] = canvas(S, S);
  const rng = new Rng(4242);
  const half = S / 2;
  // Needles: a mid grey ground, then sprays of strokes, each from deeper in the bough out towards the hem.
  ctx.fillStyle = 'rgb(118,118,118)';
  ctx.fillRect(0, 0, half, S);
  for (let k = 0; k < 900; k++) {
    const x = rng.range(-6, half + 6);
    const y = rng.range(0, S);
    const l = rng.range(6, 16);
    const lean = (x / half - 0.5) * 0.6 + rng.range(-0.35, 0.35);
    const g = Math.round(rng.range(60, 190) * (0.75 + 0.45 * (y / S)));
    ctx.strokeStyle = `rgb(${g},${g},${g})`;
    ctx.lineWidth = rng.range(1, 2.2);
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + Math.sin(lean) * l, y + Math.cos(lean) * l);
    ctx.stroke();
  }
  // Gaps between the sprays: dark hollows, fewer towards the tips.
  for (let k = 0; k < 70; k++) {
    const y = rng.range(0, S * 0.85);
    ctx.fillStyle = `rgba(20,20,20,${rng.range(0.25, 0.5)})`;
    ctx.beginPath();
    ctx.ellipse(rng.range(0, half), y, rng.range(3, 7), rng.range(5, 12), rng.range(-0.4, 0.4), 0, Math.PI * 2);
    ctx.fill();
  }
  // Bark: plates of uneven grey between vertical fissures that wander a little.
  ctx.fillStyle = 'rgb(128,128,128)';
  ctx.fillRect(half, 0, half, S);
  for (let y = 0; y < S; y += 10) {
    for (let x = half; x < S; x += 14) {
      const g = Math.round(rng.range(105, 165));
      ctx.fillStyle = `rgb(${g},${g},${g})`;
      ctx.fillRect(x + rng.range(0, 3), y + rng.range(0, 3), rng.range(9, 13), rng.range(6, 9));
    }
  }
  ctx.strokeStyle = 'rgb(38,38,38)';
  for (let k = 0; k < 10; k++) {
    let x = half + 6 + k * 12.5;
    ctx.lineWidth = rng.range(1.5, 3);
    ctx.beginPath();
    ctx.moveTo(x, 0);
    for (let y = 16; y <= S; y += 16) {
      x += rng.range(-2.5, 2.5);
      ctx.lineTo(x, y);
    }
    ctx.stroke();
  }
  // Linear, not sRGB: it is a factor on the vertex colour, about 1 on average once doubled.
  pineTex = toTexture(c, false);
  return pineTex;
}

/**
 * The vertex shader's work on a pine, from a hash of its place: its age (0 young to 1 old), which sets where its crown
 * starts over its foot, its height and its breadth, and whether it shows its dead branches; its boughs' droop; a lean
 * of a degree or two; and a turn of each skirt of its own, so the boughs of the skirts never line up the same way twice.
 */
const PINE_VERTEX = /* glsl */ `
attribute vec3 aPine;
#ifndef CONIFER
attribute vec2 aPineUv;
#endif
varying vec2 vPineUv;
varying float vPinePart;
// An integer hash of the place's own bits: exact on every GPU, so pineHash below is its twin. (A sine of a place two
// kilometres out keeps none of its fraction in float32.)
float pineHash( vec2 p, float k ) {
  uvec2 q = floatBitsToUint( p );
  uint h = ( q.x * 0x9e3779b1u ) ^ ( q.y * 0x85ebca77u ) ^ ( uint( k + 0.5 ) * 0xc2b2ae3du );
  h = ( h ^ ( h >> 16 ) ) * 0x7feb352du;
  h = ( h ^ ( h >> 15 ) ) * 0x846ca68bu;
  return float( ( h ^ ( h >> 16 ) ) >> 8 ) / 16777216.0;
}
struct PineShape { float base; float tall; float wide; float droop; vec2 lean; float dead; };
PineShape pineShape() {
  vec2 at = vec2( 0.0 );
  #ifdef USE_INSTANCING
  at = instanceMatrix[ 3 ].xz;
  #endif
  float age = pineHash( at, 1.0 );
  PineShape s;
  // Young: the crown down to 0.6 m, short and broad. Old: a bare trunk to 3.4 m, taller and narrower, dead branches under it.
  s.base = mix( 0.6, 3.4, age * age );
  s.tall = mix( 0.82, 1.14, age );
  s.wide = mix( ${WIDE_YOUNG.toFixed(2)}, ${WIDE_OLD.toFixed(2)}, age );
  s.droop = mix( 0.5, 1.6, pineHash( at, 2.0 ) );
  s.lean = ( vec2( pineHash( at, 3.0 ), pineHash( at, 4.0 ) ) - 0.5 ) * ${(2 * LEAN).toFixed(3)};
  s.dead = step( 0.45, age );
  return s;
}
vec3 pineTurn( vec3 v, float a ) { return vec3( v.x * cos( a ) + v.z * sin( a ), v.y, - v.x * sin( a ) + v.z * cos( a ) ); }
float pineSkirtTurn() {
  vec2 at = vec2( 0.0 );
  #ifdef USE_INSTANCING
  at = instanceMatrix[ 3 ].xz;
  #endif
  return aPine.x > 0.5 && aPine.x < 1.5 ? pineHash( at, 5.0 + aPine.y * 6.0 ) * 6.2832 : 0.0;
}`;

const HASH_F = new Float32Array(2);
const HASH_U = new Uint32Array(HASH_F.buffer);

/** The shader's pineHash, bit for bit: the draw `k` (1: its age) of the tree whose instance stands at (x, z) in float32. */
export function pineHash(x: number, z: number, k: number): number {
  HASH_F[0] = x;
  HASH_F[1] = z;
  let h = (Math.imul(HASH_U[0]!, 0x9e3779b1) ^ Math.imul(HASH_U[1]!, 0x85ebca77) ^ Math.imul(k, 0xc2b2ae3d)) >>> 0;
  h = Math.imul(h ^ (h >>> 16), 0x7feb352d) >>> 0;
  h = Math.imul(h ^ (h >>> 15), 0x846ca68b) >>> 0;
  return ((h ^ (h >>> 16)) >>> 8) / 16777216;
}

/** A tree's age (0 young to 1 old) and so where its crown starts over its foot (m, at scale 1), as the shader has them. */
export function pineAge(x: number, z: number): { age: number; base: number; dead: boolean } {
  const age = pineHash(x, z, 1);
  return { age, base: 0.6 + (3.4 - 0.6) * age * age, dead: age >= 0.45 };
}

const PINE_H_GLSL = PINE_H.toFixed(3);
const CROWN0 = PINE_TIERS[0]!.y.toFixed(3);

const PINE_SHAPE = /* glsl */ `
{
  PineShape ps = pineShape();
  float top = ${PINE_H_GLSL} * ps.tall;
  if ( aPine.x < 0.5 ) {
    transformed.y *= ps.tall;
  } else if ( aPine.x < 1.5 ) {
    // Through the crown from its lowest hem (0) to the spire (1), stretched from the tree's own base to its own top.
    float t = ( transformed.y - ${CROWN0} ) / ( ${PINE_H_GLSL} - ${CROWN0} );
    float y = ps.base + t * ( top - ps.base );
    // Broader on a young tree, narrower on an old one; the boughs' tips droop as much as this tree's do.
    transformed = pineTurn( vec3( transformed.x * ps.wide, y - aPine.z * ${DROOP.toFixed(2)} * ( ps.droop - 1.0 ), transformed.z * ps.wide ), pineSkirtTurn() );
  } else {
    // Dead branches under the crown on an old tree; on the others folded into the trunk, where they draw nothing.
    transformed.y = ps.base * ( 0.25 + 0.7 * transformed.y );
    transformed.xz *= ps.dead;
  }
  transformed.xz += ps.lean * transformed.y;
}`;

const PINE_NORMAL = /* glsl */ `
{
  PineShape ps = pineShape();
  if ( aPine.x > 0.5 && aPine.x < 1.5 ) {
    float t = ( ${PINE_H_GLSL} * ps.tall - ps.base ) / ( ${PINE_H_GLSL} - ${CROWN0} );
    objectNormal = pineTurn( vec3( objectNormal.x / ps.wide, objectNormal.y / max( t, 0.2 ), objectNormal.z / ps.wide ), pineSkirtTurn() );
  }
}`;

/** Patches a pine material (or its depth material, `depth`) with the tree's shape; the colour pass also takes the texture. */
function shapePine(shader: THREE.WebGLProgramParametersWithUniforms, depth: boolean, bark: THREE.Texture | null): void {
  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', `#include <common>\n${bark ? '#define CONIFER\n' : ''}${PINE_VERTEX}`)
    .replace('#include <begin_vertex>', `#include <begin_vertex>\n${PINE_SHAPE}\nvPineUv = ${bark ? 'uv' : 'aPineUv'};\nvPinePart = aPine.x;`);
  if (bark) {
    // The boughs are the material's own map; the trunk takes the bark in its place.
    shader.uniforms.uBark = { value: bark };
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform sampler2D uBark;\nvarying vec2 vPineUv;\nvarying float vPinePart;')
      .replace('#include <map_fragment>', depth ? '#include <map_fragment>\nif ( vPinePart < 0.5 ) diffuseColor.a = 1.0;' : 'if ( vPinePart < 0.5 ) diffuseColor.rgb = texture2D( uBark, vPineUv ).rgb * 1.1;\nelse {\n#include <map_fragment>\n}');
  }
  if (depth || bark) {
    if (!depth) shader.vertexShader = shader.vertexShader.replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>\n${PINE_NORMAL}`);
    return;
  }
  shader.vertexShader = shader.vertexShader.replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>\n${PINE_NORMAL}`);
  shader.uniforms.uPineTex = { value: pineTexture() };
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <common>', '#include <common>\nuniform sampler2D uPineTex;\nvarying vec2 vPineUv;')
    .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb *= texture2D( uPineTex, vPineUv ).rgb * 2.0;');
}

/** Chains the pine's shape and texture onto the pines' material (PropsView.buildPines), after its fade and sway. */
export function patchPine(mat: THREE.Material, bark: THREE.Texture | null = null): void {
  const prior = mat.onBeforeCompile;
  const key = mat.customProgramCacheKey.bind(mat);
  mat.onBeforeCompile = (shader, renderer) => {
    prior.call(mat, shader, renderer);
    shapePine(shader, false, bark);
  };
  mat.customProgramCacheKey = () => `${key()}|gta7-pine-shape${bark ? '-scan' : ''}`;
}

/** The pines' shadow: each tree's own shape, so a young one's shadow is a young one's. */
export function pineDepthMaterial(boughs: THREE.Texture | null = null, bark: THREE.Texture | null = null): THREE.MeshDepthMaterial {
  const m = new THREE.MeshDepthMaterial(boughs ? { map: boughs, alphaTest: 0.4, side: THREE.DoubleSide } : {});
  m.onBeforeCompile = (shader) => shapePine(shader, true, bark);
  m.customProgramCacheKey = () => `gta7-pine-depth${bark ? '-scan' : ''}`;
  return m;
}
