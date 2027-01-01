// What makes two cars of a kind differ besides their colour: their wheels, a load on the roof or in the bed, a trade's
// artwork on a van or a delivery box, a taxi's roof board. Each is picked by the car's `look` number, so a car is the
// same one every time it is drawn, for every player. The add-ons of a car are one geometry, shared by every car wearing
// it, in one material (an atlas of artwork and plain colours), so a street of them costs one batched draw a design.

import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { VEHICLE_SPECS, type VehicleKind } from '../sim/specs';
import { wheelChoices } from './carWheels';
import { carTrimTexture, TRIM_COLORS } from './textures/vehicle';
import type { CarModel } from './vehicleModels';

export type TrimKit =
  | 'bars' | 'roofbox' | 'canoe' | 'skis' | 'lightbar' | 'ladders' | 'lumber' | 'toolbox' | 'spoiler'
  | 'art0' | 'art1' | 'art2' | 'art3' | 'sign0' | 'sign1' | 'sign2' | 'sign3' | 'board0' | 'board1' | 'board2';

/** Kits by kind: a list with its repeats as weights; null is a plain car. */
const plain = (n: number): null[] => new Array<null>(n).fill(null);
const KITS: Readonly<Partial<Record<VehicleKind, ReadonlyArray<TrimKit | null>>>> = {
  sedan: [...plain(9), 'bars', 'roofbox', 'spoiler'],
  compact: [...plain(8), 'bars', 'skis', 'roofbox'],
  wagon: [...plain(4), 'roofbox', 'canoe', 'skis', 'bars'],
  suv: [...plain(6), 'roofbox', 'canoe', 'skis'],
  offroader: [null, null, 'lightbar', 'lightbar', 'canoe', 'roofbox'],
  pickup: [...plain(4), 'toolbox', 'toolbox', 'lumber', 'lightbar'],
  oldpickup: [null, null, 'lumber'],
  van: [null, null, 'sign0', 'sign1', 'sign2', 'sign3', 'ladders', 'ladders'],
  boxtruck: [null, 'art0', 'art1', 'art2', 'art3'],
  taxi: [null, null, 'board0', 'board1', 'board2'],
  camper: [null, null, 'canoe', 'skis'],
};
export interface CarTrim {
  readonly wheel: number;
  readonly kit: TrimKit | null;
}

const mixed = (n: number, salt: number): number => {
  let h = Math.imul(n ^ salt, 0x9e3779b1);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  return (h ^ (h >>> 13)) >>> 0;
};

/** The trim of a car of `kind` whose look is `look` (Vehicle.look). */
export function trimOf(kind: VehicleKind, look: number): CarTrim {
  const kits = KITS[kind];
  return { wheel: mixed(look, 0x3d4d51) % wheelChoices(kind), kit: kits ? kits[mixed(look, 0x17a5) % kits.length]! : null };
}

/** Every kit a kind can wear, without repeats (tests, the line-up). */
export const kitsOf = (kind: VehicleKind): TrimKit[] => [...new Set((KITS[kind] ?? []).filter((k): k is TrimKit => k !== null))];

let material: THREE.MeshStandardMaterial | undefined;
/** The one material of every kit: the taxi sign's kind of material, so it draws with that one's program. */
export function trimMaterial(): THREE.MeshStandardMaterial {
  if (!material) {
    const map = carTrimTexture();
    material = new THREE.MeshStandardMaterial({ map, emissiveMap: map, emissive: 0xffffff, emissiveIntensity: 0.04, roughness: 0.5, metalness: 0.1 });
    material.name = 'car-trim';
  }
  return material;
}

type Color = keyof typeof TRIM_COLORS;
const CELLS = Object.keys(TRIM_COLORS) as Color[];

/** All of `g` in one plain colour of the atlas. */
function inked(g: THREE.BufferGeometry, color: Color): THREE.BufferGeometry {
  const flat = g.index ? g.toNonIndexed() : g;
  const uv = flat.getAttribute('uv');
  const u = (CELLS.indexOf(color) * 64 + 32) / 1024;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, u, 0.06);
  return flat;
}

const box = (w: number, h: number, l: number, x: number, y: number, z: number, color: Color): THREE.BufferGeometry =>
  inked(new THREE.BoxGeometry(w, h, l).translate(x, y, z), color);

/** A bar of radius `r` from a to b. */
function tube(a: THREE.Vector3, b: THREE.Vector3, r: number, color: Color): THREE.BufferGeometry {
  const d = b.clone().sub(a);
  const g = new THREE.CylinderGeometry(r, r, d.length(), 7, 1).applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()));
  return inked(g.translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2), color);
}

/** A hull of cross-sections [z, half width, top, bottom], open upwards or capped. */
function shell(at: ReadonlyArray<readonly [number, number, number, number]>, power: number, color: Color, n = 10): THREE.BufferGeometry {
  const pos: number[] = [];
  const ring = ([z, w, top, foot]: readonly [number, number, number, number]): number[][] =>
    Array.from({ length: n + 1 }, (_, i) => {
      const t = (i / n) * Math.PI * 2;
      const c = Math.cos(t);
      const s = Math.sin(t);
      return [w * Math.sign(c) * Math.abs(c) ** power, (top + foot) / 2 + ((top - foot) / 2) * Math.sign(s) * Math.abs(s) ** power, z];
    });
  const rings = at.map(ring);
  for (let k = 0; k + 1 < rings.length; k++) {
    for (let i = 0; i < n; i++) {
      const [a, b, c, d] = [rings[k]![i]!, rings[k]![i + 1]!, rings[k + 1]![i + 1]!, rings[k + 1]![i]!];
      pos.push(...a, ...b, ...c, ...a, ...c, ...d);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array((pos.length / 3) * 2), 2));
  g.computeVertexNormals();
  return inked(g, color);
}

const V = (x: number, y: number, z: number): THREE.Vector3 => new THREE.Vector3(x, y, z);

/** Heights of the body's top at (x, z), and how far out its left flank stands at (z, y): looked up in its paint's triangles. */
class Skin {
  private readonly p: ArrayLike<number>;
  constructor(m: CarModel) {
    this.p = m.paint.getAttribute('position').array;
  }

  /** The largest value of axis `out` over the triangles covering (u, v) in the plane of the other two axes. */
  private reach(out: 0 | 1, iu: 0 | 2, iv: 1 | 2, u: number, v: number): number {
    const { p } = this;
    let best = -Infinity;
    for (let t = 0; t + 8 < p.length; t += 9) {
      const au = p[t + iu]! - u, av = p[t + iv]! - v, bu = p[t + 3 + iu]! - u, bv = p[t + 3 + iv]! - v, cu = p[t + 6 + iu]! - u, cv = p[t + 6 + iv]! - v;
      const a = bu * cv - bv * cu, b = cu * av - cv * au, c = au * bv - av * bu;
      if (!((a >= 0 && b >= 0 && c >= 0) || (a <= 0 && b <= 0 && c <= 0))) continue;
      const sum = a + b + c;
      if (Math.abs(sum) < 1e-9) continue;
      best = Math.max(best, (a * p[t + out]! + b * p[t + 3 + out]! + c * p[t + 6 + out]!) / sum);
    }
    return best;
  }

  top(x: number, z: number): number {
    return this.reach(1, 0, 2, x, z);
  }

  flank(z: number, y: number): number {
    return this.reach(0, 2, 1, z, y);
  }
}

type Cell = readonly [x: number, y: number, w: number, h: number];
const ART: Readonly<Record<string, Cell>> = {
  art0: [0, 0, 512, 208], art1: [512, 0, 512, 208], art2: [0, 208, 512, 208], art3: [512, 208, 512, 208],
  sign0: [0, 416, 512, 170], sign1: [512, 416, 512, 170], sign2: [0, 586, 512, 170], sign3: [512, 586, 512, 170],
  board0: [0, 756, 340, 112], board1: [342, 756, 340, 112], board2: [684, 756, 340, 112],
};
/** The atlas coordinates of a cell's point (s across, t up, 0..1), a pixel in from its edges. */
const inCell = ([x, y, w, h]: Cell, s: number, t: number): [number, number] => [(x + 1 + s * (w - 2)) / 1024, 1 - (y + h - 1 - t * (h - 2)) / 1024];

/** A picture laid on both flanks between (z0, y0) and (z1, y1), following the metal, reading from left to right on each. */
function decal(skin: Skin, cell: Cell, z0: number, z1: number, y0: number, y1: number): THREE.BufferGeometry {
  const [nz, ny] = [8, 4];
  const grid = (side: number): Array<[THREE.Vector3, [number, number]]>[] =>
    Array.from({ length: nz + 1 }, (_, i) =>
      Array.from({ length: ny + 1 }, (_, j) => {
        const z = z0 + ((z1 - z0) * i) / nz;
        const y = y0 + ((y1 - y0) * j) / ny;
        // (Seen from its own side, the left flank's front is on the left of the picture, the right one's on the right.)
        return [V(side * (skin.flank(z, y) + 0.005), y, z), inCell(cell, side > 0 ? 1 - i / nz : i / nz, j / ny)];
      }));
  const pos: number[] = [];
  const uv: number[] = [];
  for (const side of [1, -1]) {
    const g = grid(side);
    for (let i = 0; i < nz; i++) {
      for (let j = 0; j < ny; j++) {
        const q = [g[i]![j]!, g[i]![j + 1]!, g[i + 1]![j + 1]!, g[i + 1]![j]!];
        for (const k of side > 0 ? [0, 1, 2, 0, 2, 3] : [0, 2, 1, 0, 3, 2]) {
          const [p, t] = q[k]!;
          pos.push(p.x, p.y, p.z);
          uv.push(...t);
        }
      }
    }
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  out.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  out.computeVertexNormals();
  return out;
}

/** Where a kind's roof carries a load: the middle and length of it along the car (m), and its crossbars' half width. */
function roofOf(m: CarModel): { z0: number; z1: number; half: number } {
  const [, front, rear] = m.cabin as readonly (readonly [number, number])[];
  const z1 = front![0] - 0.12;
  const z0 = rear![0] + 0.02;
  return { z0, z1: Math.max(z1, z0 + 0.9), half: Math.max(0.42, m.cabinHalf - 0.22) };
}

/** Two crossbars on feet; `y` is their top. */
function crossbars(m: CarModel, skin: Skin, out: THREE.BufferGeometry[]): { y: number; z: number; span: number; half: number } {
  const { z0, z1, half } = roofOf(m);
  const span = Math.min(z1 - z0, 1.5);
  const z = (z0 + z1) / 2;
  const at = [z - span * 0.36, z + span * 0.36];
  const y = Math.max(...at.map((q) => skin.top(0, q)), ...at.map((q) => skin.top(half, q) + 0.05)) + 0.045;
  for (const q of at) {
    out.push(box(half * 2 + 0.1, 0.022, 0.05, 0, y, q, 'steel'));
    for (const side of [-1, 1]) {
      const foot = skin.top(half * 0.97, q) - 0.01;
      out.push(box(0.05, y - foot, 0.075, side * half * 0.97, (y + foot) / 2, q, 'black'));
    }
  }
  return { y: y + 0.011, z, span, half };
}

function build(kind: VehicleKind, kit: TrimKit, m: CarModel): THREE.BufferGeometry {
  const skin = new Skin(m);
  const out: THREE.BufferGeometry[] = [];
  const cell = ART[kit];
  if (kit.startsWith('art') && cell) out.push(decal(skin, cell, -3.02, 0.96, 1.08, 2.7));
  else if (kit.startsWith('sign') && cell) out.push(decal(skin, cell, -2.28, -0.34, 1.27, 1.92));
  else if (kit.startsWith('board') && cell) {
    // A lit board along the roof behind the sign, one picture a side.
    const y = skin.top(0, -0.62) + 0.05;
    const [L, H] = [1.02, 0.335];
    out.push(box(0.1, 0.05, L * 0.8, 0, y - 0.02, -0.72, 'black'));
    for (const side of [1, -1]) {
      const face = new THREE.PlaneGeometry(L, H).rotateY((side * Math.PI) / 2).rotateZ(side * 0.2).translate(side * 0.085, y + H / 2, -0.72).toNonIndexed();
      const uv = face.getAttribute('uv');
      for (let i = 0; i < uv.count; i++) uv.setXY(i, ...inCell(cell, uv.getX(i), uv.getY(i)));
      out.push(face);
    }
    for (const end of [1, -1]) out.push(box(0.2, H, 0.02, 0, y + H / 2, -0.72 + (end * L) / 2, 'black'));
  } else if (kit === 'bars') crossbars(m, skin, out);
  else if (kit === 'roofbox') {
    const r = crossbars(m, skin, out);
    const l = Math.min(1.9, r.span + 0.55) / 2;
    out.push(shell([[r.z - l, 0.02, r.y + 0.08, r.y + 0.05], [r.z - l * 0.96, 0.3, r.y + 0.27, r.y + 0.01], [r.z - l * 0.4, 0.37, r.y + 0.36, r.y], [r.z + l * 0.4, 0.37, r.y + 0.34, r.y], [r.z + l * 0.9, 0.24, r.y + 0.17, r.y + 0.02], [r.z + l, 0.02, r.y + 0.09, r.y + 0.07]], 0.55, 'black', 16));
  } else if (kit === 'canoe') {
    const r = crossbars(m, skin, out);
    // Keel up, its gunwales on the bars, over the middle of the car.
    const l = 2.35;
    const c = r.z * 0.5;
    const s: Array<[number, number, number, number]> = [-1, -0.94, -0.75, -0.45, 0, 0.45, 0.75, 0.94, 1].map((t) => {
      const q = Math.abs(t);
      return [c + t * l, 0.012 + 0.4 * (1 - q ** 2.2), r.y + 0.3 - 0.05 * q ** 2, r.y + 0.012 - 0.12 * q ** 5];
    });
    out.push(shell(s, 0.8, 'red', 14));
    for (const side of [-1, 1]) out.push(tube(V(side * 0.28, r.y + 0.03, c + 1.45), V(0, r.y + 0.03, c + 2.25), 0.014, 'wood'), tube(V(side * 0.28, r.y + 0.03, c - 1.45), V(0, r.y + 0.03, c - 2.25), 0.014, 'wood'));
  } else if (kit === 'skis') {
    const r = crossbars(m, skin, out);
    (['blue', 'yellow', 'red', 'white'] as const).forEach((c, i) => {
      const x = -0.36 + i * 0.12;
      out.push(box(0.075, 0.016, 1.62, x, r.y + 0.03, r.z, c));
      out.push(inked(new THREE.BoxGeometry(0.075, 0.014, 0.16).rotateX(-0.45).translate(x, r.y + 0.062, r.z + 0.875), c));
    });
    for (const s of [-0.36, 0.36]) out.push(box(0.56, 0.03, 0.06, -0.18, r.y + 0.055, r.z + s * r.span, 'black'));
  } else if (kit === 'lightbar') {
    const { z1 } = roofOf(m);
    const y = skin.top(0, z1) + 0.06;
    out.push(box(1.06, 0.07, 0.07, 0, y, z1, 'black'));
    for (let i = 0; i < 6; i++) out.push(box(0.14, 0.055, 0.02, -0.425 + i * 0.17, y, z1 + 0.04, 'white'));
    for (const s of [-1, 1]) out.push(box(0.04, 0.09, 0.05, s * 0.5, y - 0.04, z1 - 0.01, 'black'));
  } else if (kit === 'ladders') {
    // Two ladders on a rack along the whole roof.
    const y = Math.max(skin.top(0, -1.9), skin.top(0, -0.6), skin.top(0.7, 0.3) + 0.03) + 0.13;
    for (const z of [-2.1, -0.95, 0.2]) {
      out.push(box(1.62, 0.03, 0.045, 0, y, z, 'steel'));
      for (const s of [-1, 1]) out.push(box(0.035, 0.18, 0.045, s * 0.79, y - 0.07, z, 'steel'));
    }
    for (const [x, c, l] of [[-0.42, 'orange', 3.3], [0.32, 'steel', 2.7]] as const) {
      for (const s of [-0.19, 0.19]) out.push(box(0.03, 0.07, l, x + s, y + 0.05, -0.9, c));
      for (let k = 0; k < 9; k++) out.push(box(0.36, 0.026, 0.026, x, y + 0.05, -0.9 + ((k - 4) * l) / 9.5, 'steel'));
    }
  } else if (kit === 'lumber' || kit === 'toolbox') {
    // The bed's floor is the height its walls enclose: the body's top at its middle.
    const old = kind === 'oldpickup';
    const [half, front, rear] = old ? [0.55, -0.92, -2.2] : [0.72, -1.06, -2.4];
    const floor = old ? 0.67 : 0.75;
    if (kit === 'toolbox') {
      const top = skin.top(0.85, -1.3);
      out.push(box(half * 2, 0.34, 0.5, 0, top - 0.12, front - 0.24, 'steel'), box(half * 2 + 0.1, 0.045, 0.54, 0, top + 0.06, front - 0.24, 'steel'), box(0.12, 0.05, 0.02, 0, top - 0.04, front - 0.5, 'black'));
      out.push(box(0.42, 0.3, 0.42, 0.3, floor + 0.17, rear + 0.35, 'orange'), box(0.5, 0.26, 0.36, -0.36, floor + 0.15, rear + 0.3, 'grey'));
    } else {
      // Boards from the foot of the cab out over the tailgate, a red rag on their end.
      const gate = (old ? 1.11 : skin.top(0.85, -1.3)) + 0.02;
      const run = front - rear + 0.1;
      const long = Math.hypot(run, gate - floor) + 0.7;
      const load: THREE.BufferGeometry[] = [];
      for (let i = 0; i < 5; i++) for (let j = 0; j < 3; j++) load.push(box(half * 0.34, 0.045, long, (i - 2) * half * 0.37, 0.024 + j * 0.05 + 0.006 * (i % 2), -long / 2 - 0.04 * ((i * 2 + j) % 3), (i + j) % 3 ? 'wood' : 'cream'));
      load.push(box(half * 1.9, 0.012, 0.05, 0, 0.166, -long * 0.45, 'yellow'), box(0.2, 0.16, 0.01, 0, 0.07, -long - 0.09, 'red'));
      for (const g of load) out.push(g.rotateX(Math.atan2(gate - floor, run)).translate(0, floor, front));
    }
  } else if (kit === 'spoiler') {
    const z = 0.2 - VEHICLE_SPECS[kind].length / 2;
    const y = skin.top(0.3, z) + 0.055;
    out.push(box(1.1, 0.02, 0.15, 0, y + 0.03, z, 'black'));
    for (const s of [-1, 1]) out.push(box(0.03, 0.07, 0.1, s * 0.42, y - 0.01, z, 'black'));
  }
  const g = mergeGeometries(out.map((p) => {
    for (const name of Object.keys(p.attributes)) if (!['position', 'normal', 'uv'].includes(name)) p.deleteAttribute(name);
    return p.index ? p.toNonIndexed() : p;
  }))!;
  g.computeBoundingSphere();
  return g;
}

const built = new Map<string, THREE.BufferGeometry>();

/** The geometry of `kit` on a kind's model, in the car's frame (one for every car wearing it). */
export function trimGeometry(kind: VehicleKind, kit: TrimKit, m: CarModel): THREE.BufferGeometry {
  const key = `${kind}:${kit}:${m.key}`;
  let g = built.get(key);
  if (!g) built.set(key, (g = build(kind, kit, m)));
  return g;
}
