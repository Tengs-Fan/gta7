// The west's conifers: four individuals, each a barked trunk and its boughs in the uneven whorls a tree adds year by year. A bough is two cards
// off one modelled branch (scripts/assets/bake/sprays.py): as it looks from above, folded along its rib, and as it looks from the side, hanging
// from that rib, so it has a body from wherever it is seen; laid flat alone they were plates on a pole.
import * as THREE from 'three';
import { Rng } from '../../core/rng';
import { TreeBuilder, tileOf, type Tile } from './build';

export const CONIFER_KINDS = ['spruce', 'fir', 'wind', 'young'] as const;
export type ConiferKind = (typeof CONIFER_KINDS)[number];

const px = (x: number, y: number, w: number, h: number) => tileOf(2048, 2048, x, y, w, h);
type Bough = 'spruce' | 'fir' | 'young' | 'old';
/** The sheet's boughs, foot left, 3.05 m long in 3.6 m: from above 1.8 m broad with the rib in the middle, from the side 1.35 m with the rib a fifth down. */
const BOUGHS: Readonly<Record<Bough, { top: Tile; side: Tile }>> = {
  spruce: { top: px(0, 0, 1024, 512), side: px(0, 512, 1024, 384) },
  fir: { top: px(1024, 0, 1024, 512), side: px(1024, 512, 1024, 384) },
  young: { top: px(0, 896, 1024, 512), side: px(0, 1408, 1024, 384) },
  old: { top: px(1024, 896, 1024, 512), side: px(1024, 1408, 1024, 384) },
};
const DEAD: readonly Tile[] = [px(0, 1792, 1024, 256), px(1024, 1792, 1024, 256)];
/** Where on the side's picture the rib is, v up. */
const RIB = 1 - 0.28 / 1.35;
/** The conifers' half of the bark sheet. */
const BARK = [0.002, 0.498] as const;
/** How far the trunk goes on under its foot, for the slope it stands on (m). */
const SUNK = 0.45;

interface Habit {
  readonly seed: number;
  readonly height: number;
  /** Where the live crown starts, and how many dead boughs stand under it. */
  readonly base: number;
  readonly dead: number;
  /** The trunk's radius over its flare. */
  readonly trunk: number;
  readonly boughs: readonly Bough[];
  /** The reach of a bough at the share `t` of the crown's height. */
  readonly reach: (t: number) => number;
  /** A bough's rise at its foot (rad), and how it bends from there to its tip (a share of its length, down and then up). */
  readonly rise: (t: number) => number;
  readonly sag: number;
  readonly lift: number;
  /** Metres between whorls at the crown's foot and at its top, and boughs to one. */
  readonly step: readonly [number, number];
  readonly ring: readonly [number, number];
  /** The share of boughs missing, and how much broader than its picture a bough is. */
  readonly gaps: number;
  readonly broad: number;
  /** How much shorter the boughs are on the weather side. */
  readonly lop: number;
  /** How far the top leans off the foot (m). */
  readonly lean: number;
}

const HABITS: Readonly<Record<ConiferKind, Habit>> = {
  // Tall and close, narrowing evenly to a spire, its side branches hanging like curtains.
  spruce: {
    seed: 51, height: 13.4, base: 1.5, dead: 18, trunk: 0.21, boughs: ['spruce', 'spruce', 'old'],
    reach: (t) => 2.6 * (1 - t) ** 0.8 * (0.82 + 0.18 * Math.min(1, t * 6)) + 0.18, rise: (t) => -0.28 + 1.0 * t ** 1.3, sag: 0.34, lift: 0.22,
    step: [0.5, 0.27], ring: [7, 5], gaps: 0.08, broad: 1.25, lop: 0.16, lean: 0.15,
  },
  // An old Douglas fir: a long bare trunk with the stubs of its lower boughs, then great uneven ones with daylight between them, and a blunt top.
  fir: {
    seed: 62, height: 14.2, base: 4.3, dead: 28, trunk: 0.235, boughs: ['fir', 'fir', 'old'],
    reach: (t) => 2.75 * (t < 0.3 ? 0.62 + 1.27 * t : 1 - ((t - 0.3) / 0.7) ** 1.7 * 0.8), rise: (t) => -0.16 + 0.75 * t, sag: 0.3, lift: 0.12,
    step: [0.52, 0.3], ring: [6, 6], gaps: 0.18, broad: 1.45, lop: 0.3, lean: -0.25,
  },
  // One that stands in the wind: its boughs swept to one side, thin, with its dead wood showing.
  wind: {
    seed: 73, height: 11.0, base: 2.5, dead: 22, trunk: 0.2, boughs: ['old', 'old', 'fir'],
    reach: (t) => 2.5 * (1 - t) ** 0.7 * (0.75 + 0.25 * Math.min(1, t * 4)) + 0.25, rise: (t) => -0.12 + 0.55 * t, sag: 0.28, lift: 0.2,
    step: [0.5, 0.3], ring: [6, 5], gaps: 0.18, broad: 1.4, lop: 0.6, lean: 0.75,
  },
  // A young one, full to the ground.
  young: {
    seed: 84, height: 8.6, base: 0.35, dead: 0, trunk: 0.13, boughs: ['young', 'young', 'spruce'],
    reach: (t) => 1.85 * (1 - t) ** 0.88 + 0.14, rise: (t) => -0.1 + 0.85 * t, sag: 0.2, lift: 0.2,
    step: [0.36, 0.24], ring: [7, 5], gaps: 0.04, broad: 1.2, lop: 0.1, lean: 0.05,
  },
};

const UP = new THREE.Vector3(0, 1, 0);

/** `mid`: the model for the middle distance, every third bough of the near one's, broader. */
export function coniferGeometry(kind: ConiferKind, mid = false): THREE.BufferGeometry {
  const h = HABITS[kind];
  const rng = new Rng(h.seed);
  const b = new TreeBuilder(mid);
  // The trunk runs straight but for a slow bend; where it stands at a height:
  const axis = (y: number) => new THREE.Vector3(h.lean * (y / h.height) ** 2, y, 0.06 * Math.sin(y * 0.5 + h.seed));
  const thick = (y: number) => h.trunk * (1 - 0.9 * Math.min(1, y / h.height) ** 0.85);
  const ys = mid ? [0, 0.3, 1] : [0, 0.033, 0.055, 0.1, 0.22, 0.44, 0.7, 1];
  const points = [0, 0.25, 0.5, 0.75, 1].map((t) => axis(t * (h.height * 0.97 + SUNK) - SUNK).toArray() as [number, number, number]);
  const crownAt = (y: number) => Math.max(0, (y - h.base) / (h.height - h.base));
  b.tube(points, ys, mid ? 6 : 10, (t, a) => {
    const y = Math.max(0, t * (h.height * 0.97 + SUNK) - SUNK);
    return thick(y) * (1 + 0.3 * Math.exp(-y / 0.28) * (0.75 + 0.25 * Math.cos(a * 4 + 1)));
  }, BARK, 1.5, (_t, p) => (p.y < 0.05 ? 0.6 : 0.95 - 0.55 * Math.min(1, Math.max(0, (p.y - h.base + 1) / 2.5))));

  /** The light a leaf gets at p: round the crown, dark towards the trunk and a little towards the ground. */
  const light = (card: THREE.Vector3, own: number) => (p: THREE.Vector3) => {
    const t = Math.min(1, crownAt(p.y + 0.35));
    const c = axis(p.y);
    const out = new THREE.Vector3(p.x - c.x, 0, p.z - c.z);
    const depth = Math.min(1, out.length() / (h.reach(t) * 0.92 + 0.15));
    const s = own * (0.4 + 0.66 * depth ** 1.2) * (0.84 + 0.2 * t);
    out.normalize().multiplyScalar(0.85).addScaledVector(UP, 0.42 + 0.35 * t).addScaledVector(card, 0.4);
    // The tips are this year's, lighter and yellower.
    const fresh = Math.max(0, depth - 0.72) * 0.5;
    return { n: out, c: [s * (1 + fresh), s * (1 + fresh * 0.8), s * (1 - fresh * 0.3)] };
  };

  // The boughs, whorl over whorl.
  const weather = rng.range(0, Math.PI * 2);
  let count = 0;
  let turn = 0;
  for (let y = h.base; y < h.height * 0.965;) {
    const t = crownAt(y);
    const n = Math.round(h.ring[0] + (h.ring[1] - h.ring[0]) * t);
    turn += 2.1 + rng.range(-0.5, 0.5);
    for (let i = 0; i < n; i++) {
      const a = turn + ((i + rng.range(-0.28, 0.28)) / n) * Math.PI * 2;
      const at = Math.min(h.height * 0.97, y + rng.range(-0.32, 0.32));
      const ta = crownAt(at);
      const gone = rng.next() < h.gaps * (ta > 0.85 ? 0.3 : 1);
      const len = h.reach(ta) * rng.range(0.7, 1.14) * (1 - h.lop * Math.max(0, Math.cos(a - weather)));
      const rise = h.rise(ta) + rng.range(-0.14, 0.14);
      const own = rng.range(0.84, 1.14);
      const which = h.boughs[rng.int(0, h.boughs.length - 1)]!;
      const roll = rng.range(-0.4, 0.4);
      const fold = rng.range(0.45, 0.95);
      const sway = rng.range(-0.16, 0.16);
      if (gone || count++ % (mid ? 2 : 1) !== 0) continue;
      // The wind carries the tips of a swept tree round to its lee.
      const swept = a + (h.lop > 0.4 ? 0.3 * Math.sin(a - weather) : 0);
      const out = new THREE.Vector3(Math.cos(swept), 0, Math.sin(swept));
      const aside = new THREE.Vector3(-out.z, 0, out.x);
      const foot = axis(at);
      const full = len * (3.6 / 3.05);
      const share = mid ? [0, 1] : len > 1.25 ? [0, 0.5, 1] : [0, 1];
      const path = share.map((f) => foot.clone()
        .addScaledVector(out, Math.cos(rise) * full * f)
        .addScaledVector(aside, sway * full * f * f)
        .addScaledVector(UP, Math.sin(rise) * full * f - h.sag * full * f * f + h.lift * full * f ** 3));
      const scale = len / 3.05;
      const half = 0.9 * Math.max(scale, 0.22) * h.broad * (mid ? 1.3 : 1);
      const { top, side } = BOUGHS[which];
      // As seen from above: two halves, folded down from the rib.
      const face = new THREE.Vector3().copy(UP).addScaledVector(out, -Math.tan(rise) * 0.4).normalize();
      const tilt = Math.sin(roll);
      for (const s of [-1, 1]) {
        const edge = aside.clone().multiplyScalar(s * Math.cos(fold) * half).addScaledVector(UP, (-Math.sin(fold) + s * tilt * 0.5) * half);
        b.strip(path, share, path.map(() => [new THREE.Vector3(), edge] as const), top, 0.5, 0.5 + s * 0.5, false, light(face.clone().addScaledVector(aside, s * 0.45), own));
      }
      // As seen from the side: hanging from the rib, a little off the plumb.
      const drop = new THREE.Vector3(0, -Math.cos(roll), 0).addScaledVector(aside, Math.sin(roll));
      const deep = 1.35 * Math.max(scale, 0.22) * (mid ? 1.75 : 1.5);
      b.strip(path, share, path.map(() => [drop.clone().multiplyScalar(-deep * (1 - RIB)), drop.clone().multiplyScalar(deep * RIB)] as const), side, 1, 0, false, light(aside.clone().multiplyScalar(0.3), own * 0.94));
    }
    y += h.step[0] + (h.step[1] - h.step[0]) * t;
  }

  // The heart of the crown, where no light comes: boughs on end across the trunk, in shade.
  const deep = h.boughs[0]!;
  const stacks = mid ? 3 : 5;
  for (let k = 0; k < stacks; k++) {
    for (const q of [0, 1]) {
      const t0 = (k / stacks) * 0.86;
      const a = k * 0.9 + q * (Math.PI / 2) + 0.3;
      const [y0, y1] = [h.base + t0 * (h.height - h.base) - 0.2, h.base + Math.min(0.95, t0 + 1.35 / stacks) * (h.height - h.base)];
      const r = h.reach(t0 + 0.1) * (0.5 - h.gaps);
      const across = new THREE.Vector3(Math.cos(a) * r, 0, Math.sin(a) * r);
      b.strip([axis(y0), axis(y1)], [0.04, 0.98], [[across.clone().negate(), across], [across.clone().multiplyScalar(-0.75), across.clone().multiplyScalar(0.75)]], BOUGHS[deep].top, 0.06, 0.94, false, (p) => {
        const c = axis(p.y);
        return { n: new THREE.Vector3(p.x - c.x, 0.5, p.z - c.z), c: [0.4, 0.4, 0.4] };
      });
    }
  }
  // The leader, on end.
  const tall = Math.min(2.2, (h.height - h.base) * 0.18);
  for (const a of mid ? [0.4, 1.97] : [0.4, 1.45, 2.5]) {
    const r = tall * 0.2;
    const across = new THREE.Vector3(Math.cos(a) * r, 0, Math.sin(a) * r);
    b.strip([axis(h.height - tall), axis(h.height)], [0.15, 0.9], [[across.clone().negate(), across], [across.clone().multiplyScalar(-0.5), across.clone().multiplyScalar(0.5)]], BOUGHS[h.boughs[0]!].top, 0, 1, false, light(UP, 1.05));
  }
  // What is left of the boughs the shade has killed.
  for (let k = 0; k < h.dead; k++) {
    const y = h.base * rng.range(0.28, 1.25);
    const a = k * 2.4 + rng.range(-0.5, 0.5);
    const len = rng.range(0.5, 1.5) * (0.6 + (0.4 * y) / h.base);
    const roll = rng.range(-1.2, 1.2);
    if (mid && k % 3) continue;
    const out = new THREE.Vector3(Math.cos(a), rng.range(-0.3, 0.1), Math.sin(a));
    const across = new THREE.Vector3(-Math.sin(a) * Math.sin(roll), Math.cos(roll), Math.cos(a) * Math.sin(roll)).multiplyScalar(len * 0.2);
    const foot = axis(y);
    b.strip([foot, foot.clone().addScaledVector(out, len)], [0, 1], [[across.clone().negate(), across], [across.clone().negate(), across]], DEAD[k % 2]!, 0, 1, false, () => ({ n: new THREE.Vector3(out.x, 0.8, out.z), c: [0.7, 0.66, 0.62] }));
  }
  return b.build(`conifer-${kind}${mid ? '-mid' : ''}`);
}
