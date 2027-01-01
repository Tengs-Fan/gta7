// The second city's pavements, laid as Saint-Azur's are (city/surfaces.ts 'kerb' and 'curb', with the programs the streets
// there already compiled): a kerbstone and one row of slabs that follow the kerb round each block, and behind them poured
// slabs square to the block's longest side. An edge towards the water has the same stones as a coping; where two pieces of
// pavement meet, as at the district lines, the slabs run on.
import * as THREE from 'three';
import { CURB_H } from '../../world/constants';
import { KERBSTONE_W, kerbCode, SLAB } from '../city/surfaces';
import { Flats, type FlatVertex } from '../city/flats';
import { inset, ringArea2, type P } from '../city/shapes';
import type { CountryView } from './index';

/** The row of slabs that goes round with the kerb: to the first joint behind the kerbstone. */
const ROW = KERBSTONE_W + SLAB;
/** What the middle of a block is told of its kerb: far off. */
const AWAY = 20;
/** A turn sharper than this (its cosine) is a corner, whose two rows of slabs meet at a mitre; less is a bend, whose joints fan out. */
const CORNER = 0.85;

type Ring = ArrayLike<number>;
/** A piece of pavement: its outline either way round, and the water or planting left out of it. */
export interface Paved { outline: Ring; hole?: Ring }

const pointsOf = (r: Ring): P[] => Array.from({ length: r.length / 2 }, (_, i) => ({ x: r[2 * i]!, z: r[2 * i + 1]! }));

/** Without repeated points, clockwise on the map: the pavement on the right. */
function clean(r: Ring): P[] {
  const out = pointsOf(r).filter((p, i, all) => {
    const q = all[(i + all.length - 1) % all.length]!;
    return Math.hypot(p.x - q.x, p.z - q.z) > 1e-3;
  });
  return ringArea2(out.flatMap((p) => [p.x, p.z])) < 0 ? out.reverse() : out;
}

function inside(ring: readonly P[], x: number, z: number): boolean {
  let odd = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [a, b] = [ring[i]!, ring[j]!];
    if (a.z > z !== b.z > z && x < ((b.x - a.x) * (z - a.z)) / (b.z - a.z) + a.x) odd = !odd;
  }
  return odd;
}

/** What the three districts share: how many pieces come before each, so that no two blocks' slabs are toned alike. */
export const FIRST = { cedar: 0, inlet: 40, southbank: 60 } as const;

/** The tops of every piece of a district's pavement, flat at CURB_H. `beside`: pieces laid by others that it runs on into; `scale`: metres per repeat of the scan. */
export function pave(pieces: readonly Paved[], beside: readonly Ring[] = [], first = 0, scale = 4): THREE.BufferGeometry {
  const walk = new Flats(scale);
  const rings = pieces.map((p) => clean(p.outline));
  const others = [...rings, ...beside.map(clean)];
  rings.forEach((ring, id) => {
    const n = ring.length;
    const inner = pointsOf(inset(Float64Array.from(ring.flatMap((p) => [p.x, p.z])), ROW));
    const dir = ring.map((a, i) => {
      const b = ring[(i + 1) % n]!;
      const l = Math.hypot(b.x - a.x, b.z - a.z);
      return { x: (b.x - a.x) / l, z: (b.z - a.z) / l, l };
    });
    const long = dir.reduce((a, b) => (b.l > a.l ? b : a));
    const o = ring[dir.indexOf(long)]!;
    const code = kerbCode({ seed: 2 * (first + id) + 1, into: false, walled: false, pad: false });
    const middle = (p: P): FlatVertex => {
      const [x, z] = [p.x - o.x, p.z - o.z];
      return { ...p, a: [AWAY, x * long.x + z * long.z, KERBSTONE_W + z * long.x - x * long.z, code] };
    };
    let along = 0;
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      const [a, b, bi, ai, d] = [ring[i]!, ring[j]!, inner[j]!, inner[i]!, dir[i]!];
      const [mx, mz] = [(a.x + b.x) / 2 + d.z * 0.3, (a.z + b.z) / 2 - d.x * 0.3];
      if (others.some((q, k) => k !== id && inside(q, mx, mz))) walk.face([a, b, bi, ai].map(middle), CURB_H);
      else {
        const turn = (e: number, f: number) => dir[e]!.x * dir[f]!.x + dir[e]!.z * dir[f]!.z < CORNER;
        const row = (p: P, end: number, sharp: boolean): FlatVertex => {
          const [x, z] = [p.x - a.x, p.z - a.z];
          return { ...p, a: [z * d.x - x * d.z, along + (sharp ? x * d.x + z * d.z : end), z * d.x - x * d.z, code - 8] };
        };
        const [from, to] = [turn((i + n - 1) % n, i), turn(i, j)];
        walk.face([row(a, 0, from), row(b, d.l, to), row(bi, d.l, to), row(ai, 0, from)], CURB_H);
      }
      along += d.l;
    }
    const middleRing = inner.filter((p, i) => {
      const q = inner[(i + n - 1) % n]!;
      return Math.hypot(p.x - q.x, p.z - q.z) > 1e-3;
    });
    const hole = pieces[id]!.hole ? pointsOf(pieces[id]!.hole!) : [];
    const flat = (ps: readonly P[]) => ps.map((p) => new THREE.Vector2(p.x, p.z));
    const faces = THREE.ShapeUtils.triangulateShape(flat(middleRing), hole.length ? [flat(hole)] : []);
    walk.mesh([...middleRing, ...hole].map(middle), faces, CURB_H);
  });
  return walk.build();
}

/** A kerb's upright face from the street up to the pavement, its stones' joints counted along it. */
export interface KerbRun { line: Ring; inside?: boolean; closed?: boolean }
export function kerbFaces(runs: readonly KerbRun[], scale = 4): THREE.BufferGeometry {
  const curbs = new Flats(scale);
  for (const { line: p, inside = false, closed = true } of runs) {
    let s = 0;
    for (let i = 0; i < p.length - (closed ? 0 : 2); i += 2) {
      const k = inside ? i : p.length - 2 - i;
      const j = (k + (inside ? 2 : -2) + p.length) % p.length;
      const [a, b] = [{ x: p[k]!, z: p[k + 1]! }, { x: p[j]!, z: p[j + 1]! }];
      const l = Math.hypot(a.x - b.x, a.z - b.z);
      if (l < 1e-4) continue;
      curbs.wall({ ...a, a: [s, 0, 0, 0] }, { ...b, a: [s + l, 0, 0, 0] }, 0, CURB_H);
      s += l;
    }
  }
  return curbs.build();
}

/** Adds a district's pavement and kerbs, in Saint-Azur's own materials. `finish`: what else its light does to the paving. */
export function addPavement(view: CountryView, name: string, top: THREE.BufferGeometry, faces: THREE.BufferGeometry, finish = (m: THREE.MeshStandardMaterial) => m, split = false): void {
  const { ground, wet } = view.city;
  view.add(top, finish(ground.patch(wet.patch(ground.material('kerb'), false, 'high'), 'kerb')), { name, split });
  view.add(faces, ground.patch(wet.patch(ground.material('curb')), 'curb'), { name: `${name.replace(/pavements$/, '')}kerbs`, split });
}
