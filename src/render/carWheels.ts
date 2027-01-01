// The cars' wheels: a tyre with a moulded sidewall round an open rim, the rim's spokes standing over its barrel and a
// brake disc set back inside it. Every piece is one geometry with vertex tones (the view's tyre and rim materials); the
// outer face is on +x. Each has a light version for cars further off.

import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { TYRE_SIDEWALL, TYRE_TREAD } from './vehicleDetails';
import { likeOf, type VehicleKind } from '../sim/specs';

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
  /** The lip's tone, if it is not the face's (turned bright). */
  readonly edge?: number;
  /** The rim's radius as a share of the tyre's. */
  readonly size: number;
  readonly caliper?: readonly [number, number, number];
  /** Pressed steel with a cap in place of cast spokes. */
  readonly steel?: boolean;
  /** A white band round the tyre's wall. */
  readonly whitewall?: boolean;
}

const STYLES: Readonly<Partial<Record<VehicleKind, RimStyle>>> = {
  sedan: { spokes: 5, hub: 0.1, lip: 0.075, split: 0.2, face: 0.95, side: 0.22, size: 0.69 },
  taxi: { spokes: 9, hub: 0.1, lip: 0.12, split: 0, face: 0.62, side: 0.3, size: 0.65 },
  police: { spokes: 14, hub: 0.07, lip: 0.075, split: 0, face: 0.16, side: 0.06, edge: 0.26, size: 0.67, steel: true },
  compact: { spokes: 5, hub: 0.15, lip: 0.2, split: 0, face: 0.9, side: 0.2, size: 0.68 },
  sports: { spokes: 5, hub: 0.075, lip: 0.055, split: 0.16, face: 0.4, side: 0.1, size: 0.76, caliper: [0.62, 0.03, 0.02] },
  muscle: { spokes: 5, hub: 0.17, lip: 0.15, split: 0, face: 0.32, side: 0.1, edge: 0.9, size: 0.73, caliper: [0.62, 0.03, 0.02] },
  pickup: { spokes: 6, hub: 0.13, lip: 0.17, split: 0, face: 0.8, side: 0.2, size: 0.62 },
  van: { spokes: 12, hub: 0.07, lip: 0.08, split: 0, face: 0.5, side: 0.2, size: 0.64, steel: true },
  classic: { spokes: 5, hub: 0.2, lip: 0.12, split: 0, face: 0.3, side: 0.12, edge: 1, size: 0.64 },
  hatch: { spokes: 10, hub: 0.075, lip: 0.045, split: 0, face: 0.2, side: 0.07, edge: 0.55, size: 0.77, caliper: [0.62, 0.03, 0.02] },
  suv: { spokes: 6, hub: 0.08, lip: 0.065, split: 0.13, face: 0.9, side: 0.2, size: 0.71 },
  offroader: { spokes: 8, hub: 0.12, lip: 0.17, split: 0, face: 0.16, side: 0.06, edge: 0.24, size: 0.55, steel: true },
  landyacht: { spokes: 30, hub: 0.03, lip: 0.035, split: 0, face: 1, side: 0.3, size: 0.62, steel: true, whitewall: true },
  electric: { spokes: 5, hub: 0.13, lip: 0.3, split: 0, face: 0.5, side: 0.12, edge: 0.85, size: 0.75 },
  supercar: { spokes: 5, hub: 0.07, lip: 0.045, split: 0.21, face: 0.14, side: 0.05, edge: 0.28, size: 0.79, caliper: [0.75, 0.42, 0.02] },
  wagon: { spokes: 7, hub: 0.1, lip: 0.11, split: 0, face: 0.85, side: 0.2, size: 0.69 },
  camper: { spokes: 12, hub: 0.07, lip: 0.08, split: 0, face: 0.75, side: 0.2, size: 0.64, steel: true },
  oldpickup: { spokes: 16, hub: 0.06, lip: 0.05, split: 0, face: 0.85, side: 0.3, size: 0.6, steel: true, whitewall: true },
};

/** The other wheels a kind comes with (carTrim.ts trimOf picks one): the first choice is its STYLES entry. */
const CHOICES: Readonly<Partial<Record<VehicleKind, readonly RimStyle[]>>> = {
  sedan: [
    { spokes: 10, hub: 0.075, lip: 0.06, split: 0, face: 0.34, side: 0.1, edge: 0.8, size: 0.71 },
    { spokes: 14, hub: 0.07, lip: 0.085, split: 0, face: 0.66, side: 0.26, size: 0.64, steel: true },
  ],
  compact: [
    { spokes: 8, hub: 0.09, lip: 0.08, split: 0, face: 0.32, side: 0.1, edge: 0.6, size: 0.7 },
    { spokes: 11, hub: 0.08, lip: 0.1, split: 0, face: 0.6, side: 0.26, size: 0.63, steel: true },
  ],
  hatch: [{ spokes: 7, hub: 0.11, lip: 0.07, split: 0, face: 0.95, side: 0.25, size: 0.76, caliper: [0.05, 0.16, 0.5] }],
  suv: [{ spokes: 10, hub: 0.07, lip: 0.07, split: 0, face: 0.2, side: 0.07, edge: 0.3, size: 0.73 }],
  wagon: [{ spokes: 5, hub: 0.12, lip: 0.15, split: 0, face: 0.45, side: 0.14, edge: 0.75, size: 0.68 }],
  taxi: [{ spokes: 16, hub: 0.06, lip: 0.055, split: 0, face: 0.1, side: 0.05, edge: 0.16, size: 0.6, steel: true }],
  muscle: [{ spokes: 10, hub: 0.07, lip: 0.05, split: 0, face: 0.9, side: 0.2, size: 0.74, caliper: [0.05, 0.05, 0.05] }],
  sports: [{ spokes: 10, hub: 0.06, lip: 0.045, split: 0, face: 0.85, side: 0.2, size: 0.77, caliper: [0.75, 0.42, 0.02] }],
  supercar: [{ spokes: 10, hub: 0.055, lip: 0.035, split: 0.07, face: 0.5, side: 0.12, edge: 0.7, size: 0.79, caliper: [0.05, 0.05, 0.05] }],
  classic: [{ spokes: 24, hub: 0.035, lip: 0.035, split: 0, face: 0.9, side: 0.3, size: 0.62, steel: true, whitewall: true }],
  pickup: [{ spokes: 8, hub: 0.12, lip: 0.14, split: 0, face: 0.16, side: 0.06, edge: 0.22, size: 0.58, steel: true }],
};

/** A lorry's wheel: a disc set deep in the rim, hand holes through its cone, a ring of nuts round the hub that stands out of it. */
interface TruckStyle {
  readonly nuts: number;
  readonly holes: number;
  /** The lip's and disc's tone, the nuts' and hub cap's. */
  readonly face: number;
  readonly metal: number;
  /** The rim's radius as a share of the tyre's. */
  readonly size: number;
}

const TRUCKS: Readonly<Partial<Record<VehicleKind, TruckStyle>>> = {
  bus: { nuts: 10, holes: 10, face: 0.72, metal: 0.9, size: 0.57 },
  firetruck: { nuts: 10, holes: 10, face: 0.95, metal: 1, size: 0.57 },
  ambulance: { nuts: 8, holes: 8, face: 0.85, metal: 0.6, size: 0.57 },
  boxtruck: { nuts: 6, holes: 6, face: 0.9, metal: 0.55, size: 0.57 },
  swat: { nuts: 8, holes: 8, face: 0.1, metal: 0.22, size: 0.54 },
};

const PLAIN: RimStyle = { spokes: 10, hub: 0.08, lip: 0.09, split: 0, face: 0.55, side: 0.2, size: 0.62, steel: true };

const styleOf = (kind: VehicleKind, choice = 0): RimStyle => (choice > 0 ? CHOICES[kind]?.[choice - 1] : undefined) ?? STYLES[kind] ?? PLAIN;

/** How many wheels a kind can come with. */
export const wheelChoices = (kind: VehicleKind): number => 1 + (CHOICES[kind]?.length ?? 0);

/** How far in from the wheel's middle the brake disc stands (m): seen between the spokes, it is what gives a rim its depth. */
const DEEP = 0.03;

/** A car tyre's wall: black rubber, whose sheen (the view's tyre material) and not its colour sets it off from the tread. */
const WALL = TYRE_SIDEWALL * 0.6;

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
export function carTyre(radius: number, kind: VehicleKind, far: boolean, choice = 0): THREE.BufferGeometry {
  const w = CAR_TYRE_HALF;
  const style = TRUCKS[kind] ?? styleOf(kind, choice);
  const rim = radius * style.size;
  const white = 'whitewall' in style && style.whitewall === true;
  const T = TYRE_TREAD;
  const S = WALL;
  const h = radius - rim;
  const band = (s: number): Array<[number, number, number]> => [[rim + h * 0.18, s * (w - 0.002), S], [rim + h * 0.185, s * (w - 0.002), 0.72], [rim + h * 0.42, s * w, 0.72], [rim + h * 0.425, s * w, S]];
  const wall = (s: number): Array<[number, number, number]> =>
    far
      ? [[rim - 0.004, s * (w - 0.014), S], ...(white ? band(s) : []), [rim + h * 0.5, s * w, S], [radius - 0.012, s * (w - 0.016), T]]
      : [
          [rim - 0.006, s * (w - 0.03), S], [rim - 0.002, s * (w - 0.012), S * 0.7], [rim + h * 0.12, s * (w - 0.007), S * 0.8], [rim + h * 0.16, s * (w - 0.003), S], ...(white ? band(s) : []), [rim + h * 0.45, s * w, S],
          [rim + h * 0.62, s * (w - 0.001), S * 1.15], [rim + h * 0.66, s * (w - 0.004), S * 0.8], [rim + h * 0.84, s * (w - 0.009), T * 1.6], [radius - 0.006, s * (w - 0.022), T],
        ];
  const groove = (x: number): Array<[number, number, number]> => [[radius, x - 0.007, T], [radius - 0.007, x - 0.005, T * 0.3], [radius - 0.007, x + 0.005, T * 0.3], [radius, x + 0.007, T]];
  const tread: Array<[number, number, number]> = far ? [[radius, -(w - 0.04), T], [radius, w - 0.04, T]] : [[radius, -(w - 0.034), T], ...groove(-0.044), ...groove(0), ...groove(0.044), [radius, w - 0.034, T]];
  // (Drawn from the inner side over the tread to the outer: the lathe's faces look out.)
  const g = turned([...wall(-1), ...tread, ...wall(1).reverse()], far ? 16 : 40);
  if (!far) g.computeVertexNormals();
  return closeSeam(g);
}

/** Average matching normals where a lathe closes, or within one finish on a swept spoke. */
function closeSeam(g: THREE.BufferGeometry, byFinish = false): THREE.BufferGeometry {
  const p = g.getAttribute('position');
  const n = g.getAttribute('normal');
  const tone = byFinish ? g.getAttribute('color') : null;
  const at = new Map<string, number[]>();
  for (let i = 0; i < p.count; i++) {
    const k = `${Math.round(p.getX(i) * 1e4)},${Math.round(p.getY(i) * 1e4)},${Math.round(p.getZ(i) * 1e4)}${tone ? ':' + tone.getX(i) : ''}`;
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
    this.tri(a, b, c, tone);
    this.tri(a, c, d, tone);
  }

  tri(a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, tone: number): void {
    for (const p of [a, b, c]) {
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
export function carRim(radius: number, kind: VehicleKind, far: boolean, electric = false, choice = 0): THREE.BufferGeometry {
  const truck = TRUCKS[kind];
  if (truck) return truckRim(radius * truck.size, truck, far);
  const st = styleOf(kind, choice);
  const R = radius * st.size;
  const w = CAR_TYRE_HALF;
  const seg = far ? 16 : 40;
  const lip = w - 0.012;
  const edge = st.edge ?? st.face;
  const pieces: THREE.BufferGeometry[] = [];
  // The lip and the barrel running back from it (seen from inside, between the spokes).
  const barrel = turned(
    far
      ? [[R - 0.03, -0.04, 0.05], [R - 0.018, lip - 0.012, edge * 0.8], [R + 0.002, lip, edge]]
      : [[R - 0.035, -0.09, 0.03], [R - 0.03, 0.0, 0.09], [R - 0.024, lip - 0.03, Math.max(st.side, 0.18)], [R - 0.02, lip - 0.012, edge * 0.8], [R - 0.012, lip - 0.002, edge], [R - 0.002, lip, edge], [R + 0.004, lip - 0.006, edge * 0.8]],
    seg,
  );
  pieces.push(barrel);
  // The brake disc with its bell, and the dark back of the wheel.
  const disc = st.steel ? 0.05 : 0.3;
  pieces.push(turned(far ? [[0.001, 0.03, 0.04], [R - 0.03, 0.03, 0.05]] : [[0.001, 0.045, 0.1], [R * 0.36, 0.045, 0.1], [R * 0.38, 0.03, 0.12], [R * 0.4, 0.028, disc], [R * 0.8, 0.028, disc], [R * 0.81, 0.015, 0.1], [R * 0.82, -0.02, 0.02], [R - 0.03, -0.03, 0.015]], seg).translate(-DEEP, 0, 0));
  if (!far && st.caliper) {
    const c = new THREE.BoxGeometry(0.045, R * 0.5, R * 0.24, 1, 2, 1).toNonIndexed();
    c.translate(0.035 - DEEP, 0, -R * 0.66);
    pieces.push(tinted(c, ...st.caliper));
  }
  // The spokes: from the hub, dished in, out to the lip.
  const f = new Facets();
  const r0 = R * 0.16;
  const r1 = R - 0.016;
  // Use a second facet across the broadest blades so they follow the
  // barrel's curve, trading one radial step for the extra width sample.
  const broad = electric && !far && st.spokes <= 6;
  const steps = far ? 1 : broad ? 4 : 5;
  const dish = st.steel ? 0.02 : 0.042;
  const faceX = (t: number): number => lip - 0.006 - dish * (1 - t) * (1 - t) - (electric ? 0.001 : t > 0.9 ? 0 : 0.004);
  // Broad swept inserts fill the same barrel on the electric variants.
  // Keep the model's spoke count and cut a bright bevel into one edge.
  const look = likeOf(kind);
  const sweep = look === 'sports' ? 0.85 : look === 'compact' ? 0.25 : 0.58;
  const width = look === 'sports' ? 0.56 : look === 'compact' ? 0.84 : 0.73;
  const graphite = look === 'compact' ? 0.24 : look === 'sports' ? 0.08 : 0.13;
  const arms = !electric && st.split > 0 ? [-1, 1] : [0];
  for (let k = 0; k < st.spokes; k++) {
    for (const arm of arms) {
      const at = (t: number, s: number, back: number): THREE.Vector3 => {
        const r = r0 + (r1 - r0) * t;
        const angle = electric ? (sweep * t + s * (0.88 + (width - 0.88) * t)) * Math.PI / st.spokes : arm * st.split * t;
        const a = (k / st.spokes) * Math.PI * 2 + angle;
        const half = electric ? 0 : R * (st.hub + (st.lip - st.hub) * t);
        const o = s * half;
        return new THREE.Vector3(faceX(t) - back, r * Math.cos(a) - o * Math.sin(a), r * Math.sin(a) + o * Math.cos(a));
      };
      for (let i = 0; i < steps; i++) {
        const [t0, t1] = [i / steps, (i + 1) / steps];
        if (far) {
          f.quad(at(t0, -1, 0), at(t1, -1, 0), at(t1, 1, 0), at(t0, 1, 0), electric ? 0.32 : st.face);
          continue;
        }
        const E = 0.72;
        const middle = broad ? 0 : E;
        f.quad(at(t0, -E, 0), at(t1, -E, 0), at(t1, middle, 0), at(t0, middle, 0), electric ? graphite : st.face);
        if (broad) f.quad(at(t0, 0, 0), at(t1, 0, 0), at(t1, E, 0), at(t0, E, 0), graphite);
        for (const s of [-1, 1]) {
          const bevel = electric ? (s > 0 ? 1 : 0.38) : st.face * 0.8;
          const q: Array<[THREE.Vector3, THREE.Vector3, THREE.Vector3, THREE.Vector3, number]> = [
            [at(t0, s * E, 0), at(t0, s, 0.006), at(t1, s, 0.006), at(t1, s * E, 0), bevel],
            [at(t0, s, 0.006), at(t0, s * 0.9, 0.044), at(t1, s * 0.9, 0.044), at(t1, s, 0.006), st.side],
          ];
          for (const [a, b, c, d, tone] of q) {
            if (s < 0) f.quad(a, b, c, d, tone);
            else f.quad(d, c, b, a, tone);
          }
        }
      }
    }
  }
  const spokes = f.build();
  pieces.push(electric && !far ? closeSeam(spokes, true) : spokes);
  // The hub, its cap and the nuts.
  const hx = faceX(0) + 0.002;
  pieces.push(turned(far ? [[0.001, hx + 0.006, st.face * 0.6], [R * 0.24, hx, st.face]].reverse() as Array<[number, number, number]> : ([[R * 0.29, hx - 0.05, st.side], [R * 0.28, hx - 0.002, st.face], [R * 0.25, hx + 0.002, st.face], [R * 0.13, hx + 0.002, st.face], [R * 0.125, hx + 0.006, 0.3], [R * 0.1, hx + 0.009, 0.1], [0.001, hx + 0.01, 0.1]] as Array<[number, number, number]>), far ? 10 : 24));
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

/** A lorry's rim of radius `R`, its outer face on +x. `far`: a light one. */
function truckRim(R: number, st: TruckStyle, far: boolean): THREE.BufferGeometry {
  const lip = CAR_TYRE_HALF - 0.008;
  const { face, metal } = st;
  // The disc's bottom, the flat its nuts stand on, and the hub's end.
  const [deep, flat, hub] = [lip - 0.095, lip - 0.055, lip - 0.012];
  const seg = far ? 16 : 48;
  const cone = (r: number): number => deep + ((flat - deep) * (R * 0.86 - r)) / (R * 0.3);
  const pieces: THREE.BufferGeometry[] = far
    ? [
        turned([[R * 0.87, deep, face * 0.12], [R - 0.022, lip - 0.012, face * 0.6], [R + 0.002, lip, face]], seg),
        turned([[R * 0.3, flat, face * 0.7], [R * 0.56, flat, face * 0.7], [R * 0.88, deep, face * 0.12]], seg),
        turned([[0.001, hub, metal * 0.7], [R * 0.26, hub - 0.01, metal * 0.7], [R * 0.3, flat, metal * 0.3]], 10),
      ]
    : [
        // The lip, rolled over the tyre's bead, and the barrel back to the disc, darker as less light falls in.
        turned([[R - 0.024, lip - 0.022, face * 0.62], [R - 0.02, lip - 0.01, face * 0.85], [R - 0.013, lip - 0.002, face], [R - 0.004, lip, face], [R + 0.004, lip - 0.005, face * 0.8]], seg),
        turned([[R * 0.87, deep, face * 0.13], [R * 0.885, deep + 0.03, face * 0.24], [R - 0.026, lip - 0.045, face * 0.42], [R - 0.024, lip - 0.022, face * 0.62]], seg),
        turned([[R * 0.56, flat, face * 0.72], [R * 0.6, cone(R * 0.6) + 0.002, face * 0.66], [R * 0.84, deep + 0.001, face * 0.2], [R * 0.88, deep, face * 0.13]], seg),
        turned([[R * 0.29, flat, face * 0.5], [R * 0.33, flat, face * 0.78], [R * 0.56, flat, face * 0.74]], seg),
        // The hub: its barrel, a flange, the cap.
        turned([[R * 0.3, flat, metal * 0.25], [R * 0.275, flat + 0.004, metal * 0.4], [R * 0.27, hub - 0.012, metal * 0.6], [R * 0.25, hub - 0.004, metal * 0.8]], 28),
        turned([[0.001, hub, metal * 0.85], [R * 0.12, hub, metal * 0.85], [R * 0.13, hub - 0.004, metal * 0.35], [R * 0.25, hub - 0.004, metal * 0.75]], 28),
      ];
  // The hand holes: dark ovals over the cone, each with a lit lower edge.
  const f = new Facets();
  const tilt = (flat - deep) / (R * 0.3);
  const n = far ? 6 : 12;
  for (let k = 0; k < st.holes; k++) {
    const a = ((k + 0.5) / st.holes) * Math.PI * 2;
    const r = R * 0.72;
    const at = (t: number, s: number, lift: number): THREE.Vector3 => {
      const along = Math.cos(t) * R * 0.082 * s;
      const side = Math.sin(t) * R * 0.125 * s;
      const q = r + along;
      return new THREE.Vector3(cone(r) - along * tilt + lift, q * Math.cos(a) - side * Math.sin(a), q * Math.sin(a) + side * Math.cos(a));
    };
    const mid = at(0, 0, 0.0035);
    for (let i = 0; i < n; i++) {
      const [t0, t1] = [(i / n) * Math.PI * 2, ((i + 1) / n) * Math.PI * 2];
      f.tri(mid, at(t0, 1, 0.0035), at(t1, 1, 0.0035), 0.008);
      if (!far) f.quad(at(t0, 1, 0.0035), at(t0, 1.16, 0.0025), at(t1, 1.16, 0.0025), at(t1, 1, 0.0035), face * 0.55);
    }
  }
  pieces.push(f.build());
  if (!far) {
    for (let k = 0; k < st.nuts; k++) {
      const a = (k / st.nuts) * Math.PI * 2;
      for (const [r, h] of [[0.0145, 0.02], [0.008, 0.034]] as const) {
        const nut = new THREE.CylinderGeometry(r, r, h, r > 0.01 ? 6 : 8).toNonIndexed();
        nut.rotateZ(-Math.PI / 2);
        nut.translate(flat + h / 2, Math.cos(a) * R * 0.435, Math.sin(a) * R * 0.435);
        pieces.push(tinted(nut, metal * (r > 0.01 ? 0.75 : 0.45)));
      }
    }
  }
  const open = pieces.map((p) => (p.index ? p.toNonIndexed() : p));
  const g = mergeGeometries(open)!;
  for (const p of [...pieces, ...open]) p.dispose();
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
