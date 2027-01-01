// The streets', the parks' and the farms' broad-leaved trees: three individuals, each grown from a trunk into limbs, the limbs into branches,
// and the branches into masses of sprays (scripts/assets/bake/sprays.py), and every gap between them filled.
import * as THREE from 'three';
import { Rng } from '../../core/rng';
import { TreeBuilder, tileOf, type P3, type Tile } from './build';

export const BROADLEAF_KINDS = ['maple', 'elm', 'locust'] as const;
export type BroadleafTree = (typeof BROADLEAF_KINDS)[number];

/** The sheet's rows: three open sprays, foot down, and a close one across itself from all round. */
const row = (j: number): readonly Tile[] => [0, 1, 2, 3].map((i) => tileOf(2048, 1536, i * 512, j * 512, 512, 512));
const BARK = [0.502, 0.998] as const;
/** How far the trunk goes on under its foot, for the slope it stands on (m). */
const SUNK = 0.45;

interface Habit {
  readonly seed: number;
  readonly height: number;
  /** The crown's lowest leaves, and the height where it is broadest. */
  readonly foot: number;
  /** The crown's reach at a share of its height from foot to top. */
  readonly reach: (t: number) => number;
  readonly limbs: number;
  /** Where the limbs leave the trunk, lowest and highest, and how steeply (rad over level). */
  readonly fork: readonly [number, number];
  readonly steep: readonly [number, number];
  /** Masses of leaves at the ends of a limb's branches, their half size across and up, sprays to one, half a spray's side. */
  readonly masses: number;
  readonly mass: readonly [number, number];
  readonly sprays: number;
  readonly spray: number;
  /** Masses set where the limbs' own leave the crown open, its inside among them. */
  readonly fill: number;
  /** The share of a mass's sprays that are close ones. */
  readonly close: number;
  readonly tiles: readonly Tile[];
}

const HABITS: Readonly<Record<BroadleafTree, Habit>> = {
  // A maple with room round it: as broad as it is high, its lowest boughs reaching out over the pavement.
  maple: {
    seed: 19, height: 10.4, foot: 3.1, reach: (t) => 4.3 * Math.sqrt(Math.max(0, 1 - ((t - 0.36) / 0.72) ** 2)),
    limbs: 9, fork: [2.5, 5.8], steep: [0.42, 1.15], masses: 4, mass: [1.35, 0.95], sprays: 9, spray: 0.72, fill: 34, close: 0.45, tiles: row(0),
  },
  // The narrow one of a close street: limbs that climb beside the trunk.
  elm: {
    seed: 31, height: 11.2, foot: 3.2, reach: (t) => 2.6 * Math.sqrt(Math.max(0, 1 - ((t - 0.45) / 0.64) ** 2)),
    limbs: 8, fork: [2.5, 6.6], steep: [0.95, 1.3], masses: 4, mass: [1.0, 1.0], sprays: 9, spray: 0.66, fill: 21, close: 0.5, tiles: row(1),
  },
  // A honey locust: few limbs, flat airy layers of fine leaves, more sky than tree.
  locust: {
    seed: 47, height: 9.8, foot: 3.4, reach: (t) => 4.0 * Math.sqrt(Math.max(0, 1 - ((t - 0.58) / 0.8) ** 2)),
    limbs: 7, fork: [2.4, 4.8], steep: [0.55, 1.15], masses: 4, mass: [1.35, 0.62], sprays: 9, spray: 0.78, fill: 28, close: 0.3, tiles: row(2),
  },
};

/** The trunk's radius at its foot over the flare; the flare takes it to 0.3 m, inside the 0.32 m a body meets. */
const TRUNK = 0.2;

/**
 * `mid`: the model for the middle distance, each mass of leaves four large sprays. userData.masses: the balls that hold the masses' leaves;
 * userData.leaves: its first leaf's vertex, all after it being leaves.
 */
export function broadleafTreeGeometry(kind: BroadleafTree, mid = false): THREE.BufferGeometry {
  const h = HABITS[kind];
  const rng = new Rng(h.seed);
  const b = new TreeBuilder(mid);
  const bow = new THREE.Vector3(rng.range(-0.25, 0.25), 0, rng.range(-0.25, 0.25));
  const end = h.height * 0.8;
  const axis = (y: number) => new THREE.Vector3(bow.x * Math.sin(y * 0.55), y, bow.z * Math.sin(y * 0.7 + 0.6) - bow.z * Math.sin(0.6));
  const thick = (y: number) => TRUNK * (1 - 0.82 * Math.min(1, y / end) ** 0.9);
  b.tube([0, 0.2, 0.45, 0.7, 1].map((t) => axis(t * (end + SUNK) - SUNK).toArray() as [number, number, number]), mid ? [0, 0.1, 0.5, 1] : [0, 0.05, 0.065, 0.09, 0.15, 0.3, 0.5, 0.72, 1], mid ? 6 : 10, (t, a) => {
    const y = Math.max(0, t * (end + SUNK) - SUNK);
    return thick(y) * (1 + 0.46 * Math.exp(-y / 0.2) * (0.72 + 0.28 * Math.cos(5 * a + h.seed)));
  }, BARK, 1.5, (_t, p) => (p.y < 0.05 ? 0.6 : 0.95 - 0.3 * Math.min(1, p.y / h.height)));

  const middle = h.foot + (h.height - h.foot) * 0.42;
  interface Mass { at: THREE.Vector3; from: THREE.Vector3; size: number }
  const masses: Mass[] = [];
  /** Points of the wood a twig can start from. */
  const wood: THREE.Vector3[] = [0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9, 1].map((f) => axis(end * f));
  const along = (p: readonly THREE.Vector3[], f: number) => new THREE.CatmullRomCurve3([...p], false, 'centripetal').getPointAt(f);
  for (let k = 0; k < h.limbs; k++) {
    const u = k / (h.limbs - 1);
    const a = k * 2.39996 + rng.range(-0.35, 0.35);
    const y = h.fork[0] + (h.fork[1] - h.fork[0]) * u;
    const steep = h.steep[0] + (h.steep[1] - h.steep[0]) * u + rng.range(-0.12, 0.12);
    const out = new THREE.Vector3(Math.cos(a), 0, Math.sin(a));
    const foot = axis(y);
    // As far as the crown goes that way.
    let long = 0.8;
    for (; long < 8; long += 0.1) {
      const t = (y + Math.sin(steep) * long - h.foot) / (h.height - h.foot);
      if (t > 0.94 || Math.cos(steep) * long > h.reach(Math.max(0, t)) * 0.8) break;
    }
    const tip = foot.clone().addScaledVector(out, Math.cos(steep) * long).addScaledVector(new THREE.Vector3(0, 1, 0), Math.sin(steep) * long);
    const knee = foot.clone().lerp(tip, 0.45).add(new THREE.Vector3(rng.range(-0.25, 0.25), rng.range(-0.1, 0.35), rng.range(-0.25, 0.25)));
    const limb = [foot, knee, tip];
    const r0 = thick(y) * 0.62;
    b.tube(limb.map((p) => p.toArray() as [number, number, number]), mid ? [0, 1] : [0, 0.25, 0.55, 1], mid ? 4 : 6, (t) => r0 * (1 - 0.78 * t), BARK, 1.5, () => 0.78);
    masses.push({ at: tip, from: along(limb, 0.72), size: rng.range(0.85, 1.1) });
    for (let f = 0.3; f < 1; f += 0.1) wood.push(along(limb, f));
    // Its branches, left and right by turns, each to a mass of its own.
    for (let q = 1; q < h.masses; q++) {
      const f = 0.36 + 0.5 * (q / h.masses);
      const from = along(limb, f);
      const w = a + (q % 2 ? 1 : -1) * rng.range(0.6, 1.15);
      const reach = long * rng.range(0.34, 0.52);
      const to = from.clone().add(new THREE.Vector3(Math.cos(w) * reach, reach * rng.range(0.05, 0.75), Math.sin(w) * reach));
      // Not past the crown's own outline.
      const t = Math.min(1, Math.max(0.02, (to.y - h.foot) / (h.height - h.foot)));
      to.y = Math.min(h.height - h.mass[1], Math.max(h.foot + h.mass[1] * 0.8, to.y));
      const far = Math.hypot(to.x, to.z), most = Math.max(0.4, h.reach(t) - h.mass[0] * 0.55);
      if (far > most) { to.x *= most / far; to.z *= most / far; }
      const r1 = r0 * (1 - 0.78 * f) * 0.6;
      if (!mid) b.tube([from, from.clone().lerp(to, 0.5).add(new THREE.Vector3(0, reach * 0.08, 0)), to].map((p) => p.toArray() as [number, number, number]), [0, 0.5, 1], 4, (s) => r1 * (1 - 0.7 * s), BARK, 1.5, () => 0.74);
      masses.push({ at: to, from: from.clone().lerp(to, 0.45), size: rng.range(0.75, 1.1) });
    }
  }
  // The trunk's own end.
  masses.push({ at: axis(h.height - h.mass[1] * 1.15), from: axis(end), size: 1 });
  // The rest of the crown: of many places in it always the one farthest from any leaves, on a twig from the nearest wood under it.
  const places = Array.from({ length: 500 }, () => {
    const t = rng.range(0.04, 0.95), a = rng.range(0, Math.PI * 2);
    const r = Math.sqrt(rng.next()) * Math.max(0.2, h.reach(t) - h.mass[0] * 0.4);
    return new THREE.Vector3(Math.cos(a) * r, h.foot + h.mass[1] * 0.5 + t * (h.height - h.foot - h.mass[1]), Math.sin(a) * r);
  });
  // Nearer counts in height than across, as a mass is flatter than it is broad.
  const flat = h.mass[0] / h.mass[1];
  const apart = (p: THREE.Vector3, q: THREE.Vector3) => Math.hypot(p.x - q.x, (p.y - q.y) * flat, p.z - q.z);
  const gap = places.map((p) => Math.min(...masses.map((m) => apart(p, m.at))));
  for (let k = 0; k < h.fill; k++) {
    const best = gap.indexOf(Math.max(...gap));
    const at = places[best]!;
    const from = wood.reduce((a, b) => (b.distanceTo(at) + Math.max(0, b.y - at.y) < a.distanceTo(at) + Math.max(0, a.y - at.y) ? b : a));
    if (!mid) b.tube([from.toArray(), at.toArray()], [0, 1], 3, (s) => 0.028 * (1 - 0.7 * s), BARK, 1.5, () => 0.7);
    masses.push({ at, from: from.clone().lerp(at, 0.3), size: rng.range(0.75, 1.15) });
    places.forEach((p, i) => (gap[i] = Math.min(gap[i]!, apart(p, at))));
  }

  const d = new THREE.Vector3(), whole = new THREE.Vector3();
  const centre = new THREE.Vector3(0, middle, 0);
  const balls: Array<{ at: P3; r: number }> = [];
  const leaves = b.count;
  for (const m of masses) {
    const first = b.count;
    const [wide, high] = [h.mass[0] * m.size, h.mass[1] * m.size];
    const light = (face: THREE.Vector3, own: number) => (p: THREE.Vector3) => {
      const n = new THREE.Vector3((p.x - m.at.x) / wide, (p.y - m.at.y) / high, (p.z - m.at.z) / wide);
      const lobe = Math.min(1, n.length());
      whole.subVectors(p, centre);
      const depth = Math.min(1, whole.length() / (Math.max(h.reach(0.4), 3) * 0.95));
      // The crown is dark in its middle, and each mass a little below, where it shades itself.
      const s = own * (0.42 + 0.6 * depth) * (0.86 + 0.14 * Math.min(1, Math.max(-1, n.y))) * (0.92 + 0.1 * lobe);
      n.normalize().multiplyScalar(0.3).addScaledVector(whole.normalize(), 0.7).addScaledVector(face, 0.35);
      n.y += 0.18;
      return { n, c: [s, s, s] };
    };
    const count = mid ? 4 : Math.round(h.sprays * m.size);
    for (let i = 0; i < count; i++) {
      // All through the mass and past its edge, so that one runs into the next and none has an outline.
      const a = i * 2.39996 + rng.range(-0.5, 0.5);
      const lift = mid ? rng.range(-0.2, 0.7) : 1 - (2 * (i + 0.5)) / count * 0.78 + rng.range(-0.2, 0.2);
      const level = Math.sqrt(Math.max(0, 1 - lift * lift));
      d.set(Math.cos(a) * level, lift, Math.sin(a) * level);
      const close = mid ? i % 2 === 0 : rng.next() < h.close;
      const half = h.spray * (mid ? 1.3 : close ? 1.12 : 1) * rng.range(0.82, 1.14);
      const way = mid ? 0.55 : rng.range(0.25, 1);
      const at = new THREE.Vector3(m.at.x + d.x * wide * way, m.at.y + d.y * high * way, m.at.z + d.z * wide * way);
      // It grows out from its branch, the leaves' faces to the sky as far as that lets them.
      const grow = at.clone().sub(m.from).normalize().multiplyScalar(0.75).addScaledVector(d, 0.6).add(new THREE.Vector3(rng.range(-0.4, 0.4), rng.range(-0.55, 0.25) - 0.3 * Math.max(0, -lift), rng.range(-0.4, 0.4))).normalize();
      const sky = new THREE.Vector3(d.x * 0.75 + rng.range(-0.5, 0.5), 0.55 + 0.35 * lift + rng.range(-0.3, 0.3), d.z * 0.75 + rng.range(-0.5, 0.5));
      const face = sky.addScaledVector(grow, -sky.dot(grow)).normalize();
      const across = new THREE.Vector3().crossVectors(grow, face).multiplyScalar(half);
      const own = mid ? rng.range(0.74, 1.14) : rng.range(0.84, 1.14);
      const tile = h.tiles[close ? 3 : rng.int(0, 2)]!;
      const foot = at.clone().addScaledVector(grow, -half * (close ? 1 : 0.85));
      // Bent down over its length, so that no side of it is a line.
      const share = mid ? [0, 1] : [0, 0.5, 1];
      const path = share.map((f) => foot.clone().addScaledVector(grow, half * 2 * f).addScaledVector(face, -half * 0.5 * f * f));
      b.strip(path, share, path.map(() => [across.clone().negate(), across] as const), tile, 0, 1, true, light(face, own));
    }
    balls.push(b.ball(first));
  }
  const g = b.build(`tree-${kind}${mid ? '-mid' : ''}`);
  g.userData.masses = balls;
  g.userData.leaves = leaves;
  return g;
}
