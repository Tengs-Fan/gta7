// The cars' wheels: a tyre with a moulded sidewall round an open rim, the rim's spokes standing over its barrel and a
// brake disc set back inside it. Every piece is one geometry with vertex tones (the view's tyre and rim materials); the
// outer face is on +x. Each has a light version for cars further off.

import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { TYRE_SIDEWALL, TYRE_TREAD } from './vehicleDetails';
import type { VehicleKind } from '../sim/specs';

/** A rim's look: how many spokes, how wide at the hub and the lip (share of the rim's radius), split in pairs or not. */
interface RimStyle {
  readonly spokes: number;
  readonly hub: number;
  readonly lip: number;
  /** Half the angle between the two arms of a pair at the lip (rad); 0: single spokes. */
  readonly split: number;
  /** Face and side tones. */
  readonly face: number;
  readonly side: number;
  /** The rim's radius as a share of the tyre's. */
  readonly size: number;
  readonly caliper?: readonly [number, number, number];
  /** Pressed steel with a cap in place of cast spokes. */
  readonly steel?: boolean;
}

const STYLES: Readonly<Partial<Record<VehicleKind, RimStyle>>> = {
  sedan: { spokes: 5, hub: 0.1, lip: 0.075, split: 0.2, face: 0.95, side: 0.22, size: 0.69 },
  taxi: { spokes: 9, hub: 0.1, lip: 0.12, split: 0, face: 0.62, side: 0.3, size: 0.65 },
  police: { spokes: 14, hub: 0.07, lip: 0.075, split: 0, face: 0.085, side: 0.04, size: 0.67, steel: true },
  compact: { spokes: 5, hub: 0.15, lip: 0.2, split: 0, face: 0.9, side: 0.2, size: 0.68 },
  sports: { spokes: 5, hub: 0.075, lip: 0.055, split: 0.16, face: 0.4, side: 0.1, size: 0.76, caliper: [0.62, 0.03, 0.02] },
  muscle: { spokes: 5, hub: 0.17, lip: 0.15, split: 0, face: 0.2, side: 0.07, size: 0.73, caliper: [0.62, 0.03, 0.02] },
  pickup: { spokes: 6, hub: 0.13, lip: 0.17, split: 0, face: 0.8, side: 0.2, size: 0.62 },
  bus: { spokes: 10, hub: 0.17, lip: 0.1, split: 0, face: 0.55, side: 0.25, size: 0.6, steel: true },
  firetruck: { spokes: 10, hub: 0.19, lip: 0.08, split: 0, face: 0.6, side: 0.25, size: 0.6 },
  ambulance: { spokes: 8, hub: 0.14, lip: 0.14, split: 0, face: 0.6, side: 0.2, size: 0.62 },
  swat: { spokes: 8, hub: 0.15, lip: 0.12, split: 0, face: 0.65, side: 0.25, size: 0.58, steel: true },
  van: { spokes: 12, hub: 0.07, lip: 0.08, split: 0, face: 0.5, side: 0.2, size: 0.64, steel: true },
};
const PLAIN: RimStyle = { spokes: 10, hub: 0.08, lip: 0.09, split: 0, face: 0.55, side: 0.2, size: 0.62, steel: true };

const styleOf = (kind: VehicleKind): RimStyle => STYLES[kind] ?? PLAIN;

/** Half the width of a car's tyre (m). */
export const CAR_TYRE_HALF = 0.113;

/** Turns [radius, axial, tone] points round the axle. */
function turned(section: ReadonlyArray<readonly [number, number, number]>, segments: number): THREE.BufferGeometry {
  const g = new THREE.LatheGeometry(section.map(([r, x]) => new THREE.Vector2(r, x)), segments);
  const n = g.getAttribute('position').count;
  const colors = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) colors.fill(section[i % section.length]![2], i * 3, i * 3 + 3);
  g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  g.rotateZ(-Math.PI / 2);
  return g;
}

/** A tyre `radius` across its tread for a kind's rim: open in the middle. `far`: a light one. */
export function carTyre(radius: number, kind: VehicleKind, far: boolean): THREE.BufferGeometry {
  const w = CAR_TYRE_HALF;
  const rim = radius * styleOf(kind).size;
  const T = TYRE_TREAD;
  const S = TYRE_SIDEWALL;
  const h = radius - rim;
  const wall = (s: number): Array<[number, number, number]> =>
    far
      ? [[rim - 0.004, s * (w - 0.014), S], [rim + h * 0.5, s * w, S], [radius - 0.012, s * (w - 0.016), T]]
      : [
          [rim - 0.006, s * (w - 0.03), S], [rim - 0.002, s * (w - 0.012), S * 0.7], [rim + h * 0.12, s * (w - 0.007), S * 0.8], [rim + h * 0.16, s * (w - 0.003), S], [rim + h * 0.45, s * w, S],
          [rim + h * 0.62, s * (w - 0.001), S * 1.15], [rim + h * 0.66, s * (w - 0.004), S * 0.8], [rim + h * 0.84, s * (w - 0.009), T * 1.6], [radius - 0.006, s * (w - 0.022), T],
        ];
  const groove = (x: number): Array<[number, number, number]> => [[radius, x - 0.007, T], [radius - 0.007, x - 0.005, T * 0.3], [radius - 0.007, x + 0.005, T * 0.3], [radius, x + 0.007, T]];
  const tread: Array<[number, number, number]> = far ? [[radius, -(w - 0.04), T], [radius, w - 0.04, T]] : [[radius, -(w - 0.034), T], ...groove(-0.044), ...groove(0), ...groove(0.044), [radius, w - 0.034, T]];
  // (Drawn from the inner side over the tread to the outer: the lathe's faces look out.)
  const g = turned([...wall(-1), ...tread, ...wall(1).reverse()], far ? 16 : 40);
  if (!far) g.computeVertexNormals();
  return closeSeam(g);
}

/** computeVertexNormals leaves a seam where a lathe closes: both its sides take one normal. */
function closeSeam(g: THREE.BufferGeometry): THREE.BufferGeometry {
  const p = g.getAttribute('position');
  const n = g.getAttribute('normal');
  const at = new Map<string, number[]>();
  for (let i = 0; i < p.count; i++) {
    const k = `${Math.round(p.getX(i) * 1e4)},${Math.round(p.getY(i) * 1e4)},${Math.round(p.getZ(i) * 1e4)}`;
    const l = at.get(k);
    if (l) l.push(i);
    else at.set(k, [i]);
  }
  const v = new THREE.Vector3();
  for (const l of at.values()) {
    if (l.length < 2) continue;
    v.set(0, 0, 0);
    for (const i of l) v.add(new THREE.Vector3().fromBufferAttribute(n, i));
    v.normalize();
    for (const i of l) n.setXYZ(i, v.x, v.y, v.z);
  }
  return g;
}

/** Triangles from quads of points, flat-shaded, in one tone each. */
class Facets {
  private readonly pos: number[] = [];
  private readonly col: number[] = [];

  quad(a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, d: THREE.Vector3, tone: number): void {
    for (const p of [a, b, c, a, c, d]) {
      this.pos.push(p.x, p.y, p.z);
      this.col.push(tone, tone, tone);
    }
  }

  build(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.computeVertexNormals();
    g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array((this.pos.length / 3) * 2), 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    return g;
  }
}

const tinted = (g: THREE.BufferGeometry, r: number, gg = r, b = r): THREE.BufferGeometry => {
  const n = g.getAttribute('position').count;
  g.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(n * 3).map((_, i) => [r, gg, b][i % 3]!), 3));
  return g;
};

/** The rim of a `kind` whose tyre is `radius` across, its outer face on +x. `far`: a light one. */
export function carRim(radius: number, kind: VehicleKind, far: boolean): THREE.BufferGeometry {
  const st = styleOf(kind);
  const R = radius * st.size;
  const w = CAR_TYRE_HALF;
  const seg = far ? 16 : 40;
  const lip = w - 0.012;
  const pieces: THREE.BufferGeometry[] = [];
  // The lip and the barrel running back from it (seen from inside, between the spokes).
  const barrel = turned(
    far
      ? [[R - 0.03, -0.02, 0.05], [R - 0.018, lip - 0.012, st.face * 0.8], [R + 0.002, lip, st.face]]
      : [[R - 0.035, -0.09, 0.03], [R - 0.03, 0.0, 0.05], [R - 0.024, lip - 0.03, st.side], [R - 0.02, lip - 0.012, st.face * 0.8], [R - 0.012, lip - 0.002, st.face], [R - 0.002, lip, st.face], [R + 0.004, lip - 0.006, st.face * 0.8]],
    seg,
  );
  pieces.push(barrel);
  // The brake disc with its bell, and the dark back of the wheel.
  const disc = st.steel ? 0.05 : 0.3;
  pieces.push(turned(far ? [[0.001, 0.03, 0.04], [R - 0.03, 0.03, 0.05]] : [[0.001, 0.045, 0.1], [R * 0.36, 0.045, 0.1], [R * 0.38, 0.03, 0.12], [R * 0.4, 0.028, disc], [R * 0.8, 0.028, disc], [R * 0.81, 0.015, 0.1], [R * 0.82, -0.02, 0.02], [R - 0.03, -0.03, 0.015]], seg).scale(1, 1, 1));
  if (!far && st.caliper) {
    const c = new THREE.BoxGeometry(0.045, R * 0.5, R * 0.24, 1, 2, 1).toNonIndexed();
    c.translate(0.035, 0, -R * 0.66);
    pieces.push(tinted(c, ...st.caliper));
  }
  // The spokes: from the hub, dished in, out to the lip.
  const f = new Facets();
  const r0 = R * 0.16;
  const r1 = R - 0.016;
  const steps = far ? 1 : 5;
  const dish = st.steel ? 0.012 : 0.03;
  const faceX = (t: number): number => lip - 0.006 - dish * (1 - t) * (1 - t) - (t > 0.9 ? 0 : 0.004);
  const arms = st.split > 0 ? [-1, 1] : [0];
  for (let k = 0; k < st.spokes; k++) {
    for (const arm of arms) {
      const at = (t: number, s: number, back: number): THREE.Vector3 => {
        const r = r0 + (r1 - r0) * t;
        const a = (k / st.spokes) * Math.PI * 2 + arm * st.split * t;
        const half = R * (st.hub + (st.lip - st.hub) * t);
        const o = s * half;
        return new THREE.Vector3(faceX(t) - back, r * Math.cos(a) - o * Math.sin(a), r * Math.sin(a) + o * Math.cos(a));
      };
      for (let i = 0; i < steps; i++) {
        const [t0, t1] = [i / steps, (i + 1) / steps];
        if (far) {
          f.quad(at(t0, -1, 0), at(t1, -1, 0), at(t1, 1, 0), at(t0, 1, 0), st.face);
          continue;
        }
        const E = 0.72;
        f.quad(at(t0, -E, 0), at(t1, -E, 0), at(t1, E, 0), at(t0, E, 0), st.face);
        for (const s of [-1, 1]) {
          const q: Array<[THREE.Vector3, THREE.Vector3, THREE.Vector3, THREE.Vector3, number]> = [
            [at(t0, s * E, 0), at(t0, s, 0.006), at(t1, s, 0.006), at(t1, s * E, 0), st.face * 0.8],
            [at(t0, s, 0.006), at(t0, s * 0.9, 0.034), at(t1, s * 0.9, 0.034), at(t1, s, 0.006), st.side],
          ];
          for (const [a, b, c, d, tone] of q) {
            if (s < 0) f.quad(a, b, c, d, tone);
            else f.quad(d, c, b, a, tone);
          }
        }
      }
    }
  }
  pieces.push(f.build());
  // The hub, its cap and the nuts.
  const hx = faceX(0) + 0.002;
  pieces.push(turned(far ? [[0.001, hx + 0.006, st.face * 0.6], [R * 0.24, hx, st.face]].reverse() as Array<[number, number, number]> : ([[R * 0.29, hx - 0.03, st.side], [R * 0.28, hx - 0.002, st.face], [R * 0.25, hx + 0.002, st.face], [R * 0.13, hx + 0.002, st.face], [R * 0.125, hx + 0.006, 0.3], [R * 0.1, hx + 0.009, 0.1], [0.001, hx + 0.01, 0.1]] as Array<[number, number, number]>), far ? 10 : 24));
  if (!far) {
    for (let k = 0; k < 5; k++) {
      const a = ((k + 0.5) / 5) * Math.PI * 2;
      const nut = new THREE.CylinderGeometry(0.009, 0.009, 0.012, 6).toNonIndexed();
      nut.rotateZ(-Math.PI / 2);
      nut.translate(hx + 0.004, Math.cos(a) * R * 0.195, Math.sin(a) * R * 0.195);
      pieces.push(tinted(nut, 0.35));
    }
  }
  const flat = pieces.map((p) => (p.index ? p.toNonIndexed() : p));
  const g = mergeGeometries(flat)!;
  for (const p of [...pieces, ...flat]) p.dispose();
  // (Every face looks out: a lathe's winding follows the way its section was written.)
  outward(g, R);
  return g;
}

/** Turns the faces of a rim that look away from its outer side or from its axle's near side the right way round. */
function outward(g: THREE.BufferGeometry, R: number): void {
  const p = g.getAttribute('position');
  const n = g.getAttribute('normal');
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const c = new THREE.Vector3();
  const v = new THREE.Vector3();
  const col = g.getAttribute('color');
  for (let t = 0; t < p.count; t += 3) {
    a.fromBufferAttribute(p, t);
    b.fromBufferAttribute(p, t + 1);
    c.fromBufferAttribute(p, t + 2);
    v.subVectors(b, a).cross(c.clone().sub(a));
    if (v.lengthSq() < 1e-16) continue;
    v.normalize();
    const mid = a.clone().add(b).add(c).divideScalar(3);
    const r = Math.hypot(mid.y, mid.z);
    // Facing across the axle: out of the wheel (+x). Facing along the radius: the barrel (far out) inwards, the hub outwards.
    const radial = (v.y * mid.y + v.z * mid.z) / Math.max(r, 1e-6);
    const wrong = Math.abs(v.x) > 0.35 ? v.x < 0 : r > R * 0.86 ? radial > 0 : r < R * 0.31 ? radial < 0 : false;
    if (wrong) {
      p.setXYZ(t + 1, c.x, c.y, c.z);
      p.setXYZ(t + 2, b.x, b.y, b.z);
      for (const at of [n, col]) {
        const x = [at.getX(t + 1), at.getY(t + 1), at.getZ(t + 1)] as const;
        at.setXYZ(t + 1, at.getX(t + 2), at.getY(t + 2), at.getZ(t + 2));
        at.setXYZ(t + 2, ...x);
      }
      v.negate();
    }
    for (let k = 0; k < 3; k++) {
      if (n.getX(t + k) * v.x + n.getY(t + k) * v.y + n.getZ(t + k) * v.z < 0) n.setXYZ(t + k, -n.getX(t + k), -n.getY(t + k), -n.getZ(t + k));
    }
  }
}
