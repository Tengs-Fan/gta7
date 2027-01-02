// The cars built by scripts/assets/cars (veh.car.*): each file holds three levels of the body's left half and the pieces
// that stand across its middle, one primitive a finish. This turns them into the parts the vehicle view draws (CarModel):
// both halves, split small enough for dents to bend, each finish in its colour of the fittings atlas.

import * as THREE from 'three';
import { likeOf, VEHICLE_SPECS, type VehicleKind } from '../sim/specs';
import { assets } from './assets';
import type { DoorLines } from './carDoors';
import { markPanes } from './carGlass';
import type { PanelLines } from './carPanels';
import { LAMP_ID, type Pt } from './vehicleGeometry';
import { SEAM_TONE } from './streetMirror';
import { FINISH_UV } from './vehicleTextures';
import { LENS_UV, PLATE_UV, type CarModel, type CarParts, type ModelLamp } from './vehicleModels';

/** The file each kind is drawn with. */
const FILES: Readonly<Partial<Record<VehicleKind, string>>> = {
  sedan: 'veh.car.sedan',
  taxi: 'veh.car.sedan',
  police: 'veh.car.police',
  compact: 'veh.car.compact',
  sports: 'veh.car.sports',
  muscle: 'veh.car.muscle',
  pickup: 'veh.car.pickup',
  van: 'veh.car.van',
  bus: 'veh.car.bus',
  ambulance: 'veh.car.ambulance',
  firetruck: 'veh.car.firetruck',
  swat: 'veh.car.swat',
  tractor: 'veh.car.tractor',
  streetcar: 'veh.car.streetcar',
  streetcarmid: 'veh.car.streetcarmid',
  streetcarrear: 'veh.car.streetcarrear',
  classic: 'veh.car.classic',
  hatch: 'veh.car.hatch',
  suv: 'veh.car.suv',
  offroader: 'veh.car.offroader',
  landyacht: 'veh.car.landyacht',
  electric: 'veh.car.electric',
  supercar: 'veh.car.supercar',
  wagon: 'veh.car.wagon',
  boxtruck: 'veh.car.boxtruck',
  camper: 'veh.car.camper',
  oldpickup: 'veh.car.oldpickup',
};

export function carFile(kind: VehicleKind): string | null {
  return FILES[kind] ?? null;
}

/** Longest edge of the near bodies' triangles (m): dents move vertices this far apart smoothly. */
const MAX_EDGE = 0.24;
/** The paint's shade on the cars' inner lips, their handles' cups and the cabin's lining (vertex tones of the paint). */
const TONES: Readonly<Record<string, number>> = { paint: 1, lip: 1, cup: 0.5, shade: 0.2, seam: SEAM_TONE };
const LINER_SHADE = 0.05;

type Triple = [number, number, number];

/** Triangles of one finish: positions, normals and texture coordinates per corner. */
interface Soup {
  p: number[];
  n: number[];
  t: number[];
}

/** The triangles of level `k` by finish, both halves. */
function level(scene: THREE.Object3D, k: number): Map<string, Soup> {
  const out = new Map<string, Soup>();
  scene.updateMatrixWorld(true);
  scene.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return;
    const host = o.name.startsWith(`L${k}`) ? o.name : (o.parent?.name ?? '');
    if (!host.startsWith(`L${k}`)) return;
    const half = host.includes('half');
    const name = (o.material as THREE.Material).name;
    let s = out.get(name);
    if (!s) out.set(name, (s = { p: [], n: [], t: [] }));
    const g = o.geometry as THREE.BufferGeometry;
    const pos = g.getAttribute('position');
    const nor = g.getAttribute('normal');
    const uv = g.getAttribute('uv') as THREE.BufferAttribute | undefined;
    const idx = g.getIndex()!;
    const v = new THREE.Vector3();
    const m = new THREE.Vector3();
    const normal = new THREE.Matrix3().getNormalMatrix(o.matrixWorld);
    const put = (i: number, side: number): void => {
      v.fromBufferAttribute(pos, i).applyMatrix4(o.matrixWorld);
      m.fromBufferAttribute(nor, i).applyMatrix3(normal).normalize();
      s.p.push(v.x * side, v.y, v.z);
      s.n.push(m.x * side, m.y, m.z);
      s.t.push(uv ? uv.getX(i) : 0, uv ? uv.getY(i) : 0);
    };
    for (let i = 0; i < idx.count; i += 3) {
      for (const j of [0, 1, 2]) put(idx.getX(i + j), 1);
      if (half) for (const j of [0, 2, 1]) put(idx.getX(i + j), -1);
    }
  });
  return out;
}

/** Halves every edge longer than `max` until none is left (both sides of an edge split alike, so no crack opens). */
function split(s: Soup, max: number): Soup {
  const out: Soup = { p: [], n: [], t: [] };
  type V = readonly number[];
  const at = (i: number): V => [
    s.p[i * 3]!, s.p[i * 3 + 1]!, s.p[i * 3 + 2]!,
    s.n[i * 3]!, s.n[i * 3 + 1]!, s.n[i * 3 + 2]!,
    s.t[i * 2]!, s.t[i * 2 + 1]!,
  ];
  const len = (a: V, b: V): number => (a[0]! - b[0]!) ** 2 + (a[1]! - b[1]!) ** 2 + (a[2]! - b[2]!) ** 2;
  const mid = (a: V, b: V): V => {
    const m = a.map((x, i) => (x + b[i]!) / 2);
    const l = Math.hypot(m[3]!, m[4]!, m[5]!) || 1;
    for (let i = 3; i < 6; i++) m[i]! /= l;
    return m;
  };
  const go = (a: V, b: V, c: V): void => {
    const [ab, bc, ca] = [len(a, b), len(b, c), len(c, a)];
    const top = Math.max(ab, bc, ca);
    if (top <= max * max) {
      for (const v of [a, b, c]) {
        out.p.push(v[0]!, v[1]!, v[2]!);
        out.n.push(v[3]!, v[4]!, v[5]!);
        out.t.push(v[6]!, v[7]!);
      }
      return;
    }
    // (The longest first, so no split makes a longer edge than it takes away.)
    const [p, q, r] = top === ab ? [a, b, c] : top === bc ? [b, c, a] : [c, a, b];
    const m = mid(p, q);
    go(p, m, r);
    go(m, q, r);
  };
  for (let i = 0; i < s.p.length / 3; i += 3) go(at(i), at(i + 1), at(i + 2));
  return out;
}

function geometry(s: Soup, extra: { color?: number[]; lamp?: number[] } = {}): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(s.p, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(s.n, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(s.t, 2));
  if (extra.color) g.setAttribute('color', new THREE.Float32BufferAttribute(extra.color, 3));
  if (extra.lamp) g.setAttribute('lamp', new THREE.Float32BufferAttribute(extra.lamp, 4));
  g.computeBoundingBox();
  g.computeBoundingSphere();
  return g;
}

/** Finishes low or deep enough that a dent bends them in bigger pieces. */
const COARSE: ReadonlySet<string> = new Set(['under', 'plastic', 'mesh', 'satin']);
/** The interior's finishes, drawn last of the fittings (a camera inside the body leaves them out). */
const INSIDE: ReadonlySet<string> = new Set(['cloth', 'dash', 'carpet']);
const GLASS = ['glass', 'screen', 'back'] as const;

/**
 * The dark walls between the cabin and the bonnet and boot, below the windows: without them a look down past the dashboard
 * or the rear seats went out through the nose or the tail, whose panels are single surfaces facing out.
 */
interface Bulkheads {
  front: number;
  rear: number;
  half: number;
  y0: number;
  /** The tops: the windscreen's and the rear window's feet. */
  frontTop: number;
  rearTop: number;
}

/** How much narrower a bulkhead is for each metre over the waistline, as the body draws in. */
const DRAWN_IN = 0.13;

/** How far out the skin `soups` stands at height `y` where the car is cut across at `z` (0 where there is none, as in a wheel arch). */
function widthAt(soups: readonly Soup[], z: number, y: number): number {
  let widest = 0;
  for (const { p } of soups) {
    for (let i = 0; i < p.length; i += 9) {
      if (Math.min(p[i + 2]!, p[i + 5]!, p[i + 8]!) > z || Math.max(p[i + 2]!, p[i + 5]!, p[i + 8]!) < z) continue;
      const cut: [number, number][] = [];
      for (let e = 0; e < 9; e += 3) {
        const [a, b] = [i + e, i + ((e + 3) % 9)];
        const [za, zb] = [p[a + 2]! - z, p[b + 2]! - z];
        if (za * zb > 0 || za === zb) continue;
        const f = za / (za - zb);
        cut.push([p[a]! + (p[b]! - p[a]!) * f, p[a + 1]! + (p[b + 1]! - p[a + 1]!) * f]);
      }
      for (let j = 1; j < cut.length; j++) {
        const [[x0, h0], [x1, h1]] = [cut[j - 1]!, cut[j]!];
        if ((h0 - y) * (h1 - y) <= 0 && h0 !== h1) widest = Math.max(widest, x0 + ((x1 - x0) * (y - h0)) / (h1 - h0));
      }
    }
  }
  return widest;
}

/** The parts of one level. */
function parts(by: ReadonlyMap<string, Soup>, near: boolean, spread: number, lamps: { head: Triple; tail: Triple }, beltY: number, walls: Bulkheads | null, falling: boolean): CarParts {
  const get = (n: string): Soup => {
    const s = by.get(n) ?? { p: [], n: [], t: [] };
    return near && !INSIDE.has(n) ? split(s, n === 'plate' ? 0.09 : (COARSE.has(n) || n === 'seam' ? 0.7 : n in TONES || n === 'livery' || (falling && (GLASS as readonly string[]).includes(n)) ? MAX_EDGE : 0.45) * spread) : s;
  };
  const merge = (list: ReadonlyArray<readonly [Soup, number]>): THREE.BufferGeometry => {
    // Painted surfaces all have zero UVs. Pack each finish straight into the final attributes.
    const n = list.reduce((size, [s]) => size + s.p.length, 0);
    const pos = new THREE.Float32BufferAttribute(n, 3);
    const normal = new THREE.Float32BufferAttribute(n, 3);
    const color = new THREE.Float32BufferAttribute(n, 3);
    let offset = 0;
    for (const [s, tone] of list) {
      pos.array.set(s.p, offset);
      normal.array.set(s.n, offset);
      color.array.fill(tone, offset, offset + s.p.length);
      offset += s.p.length;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', pos);
    g.setAttribute('normal', normal);
    g.setAttribute('uv', new THREE.Float32BufferAttribute((n / 3) * 2, 2));
    g.setAttribute('color', color);
    g.computeBoundingBox();
    g.computeBoundingSphere();
    return g;
  };
  const painted = Object.entries(TONES).map(([n, tone]) => [get(n), tone] as const);
  // Glass: planar coordinates, so the cracked panes' texture spreads over the windows.
  const glass: Soup = { p: [], n: [], t: [] };
  for (const n of GLASS) {
    const s = get(n);
    for (const x of s.p) glass.p.push(x);
    for (const x of s.n) glass.n.push(x);
    for (let i = 0; i < s.p.length; i += 3) glass.t.push((s.p[i + 2]! + s.p[i]!) * 0.9, s.p[i + 1]! * 0.9);
  }
  const trim: Soup = { p: [], n: [], t: [] };
  const interior: Soup = { p: [], n: [], t: [] };
  // The cabin's lining: the shell above the waistline again, facing in and dark.
  const liner: Soup = { p: [], n: [], t: [] };
  const line = (s: Soup): void => {
    for (let i = 0; i < s.p.length; i += 9) {
      if ((s.p[i + 1]! + s.p[i + 4]! + s.p[i + 7]!) / 3 < beltY - 0.24) continue;
      for (const j of [6, 3, 0]) {
        liner.p.push(s.p[i + j]!, s.p[i + j + 1]!, s.p[i + j + 2]!);
        liner.n.push(-s.n[i + j]!, -s.n[i + j + 1]!, -s.n[i + j + 2]!);
        liner.t.push(0, 0);
      }
    }
  };
  for (const [s] of painted) line(s);
  for (const [z, n, y1] of walls ? [[walls.front, -1, walls.frontTop], [walls.rear, 1, walls.rearTop]] as const : []) {
    const { half, y0 } = walls!;
    // (Within the skin where the body draws in towards an end: the van's stood out of its wings.)
    const skin = painted.map(([s]) => s);
    const fit = (w: number, ...at: number[]): number => Math.min(w, ...at.map((y) => widthAt(skin, z, y)).filter((x) => x > 0.3).map((x) => x - 0.02));
    const h = fit(half, y0 + 0.02, (y0 + beltY) / 2, beltY);
    const t = fit(h - Math.max(0, y1 - beltY) * DRAWN_IN, y1);
    const [a, b, c, d]: Triple[] = [[-h * n, y0, z], [h * n, y0, z], [t * n, y1, z], [-t * n, y1, z]];
    for (const p of [a, b, c, a, c, d]) {
      liner.p.push(...p);
      liner.n.push(0, 0, n);
      liner.t.push(0, 0);
    }
  }
  const livery = by.has('livery') ? get('livery') : null;
  if (livery) line(livery);
  for (const name of by.keys()) {
    if (name in TONES || name === 'livery' || name === 'head' || name === 'tail' || (GLASS as readonly string[]).includes(name)) continue;
    const s = get(name);
    if (name === 'black' || name === 'gap' || name === 'leather') line(s);
    const uv = FINISH_UV[name] ?? FINISH_UV.plastic!;
    const to = INSIDE.has(name) ? interior : trim;
    for (const x of s.p) to.p.push(x);
    for (const x of s.n) to.n.push(x);
    if (name === 'plate') for (let i = 0; i < s.t.length; i += 2) trim.t.push(PLATE_UV[0] + s.t[i]! * (PLATE_UV[1] - PLATE_UV[0]), PLATE_UV[2] + s.t[i + 1]! * (PLATE_UV[3] - PLATE_UV[2]));
    else for (let i = 0; i < s.p.length; i += 3) to.t.push(uv[0], uv[1]);
  }
  const lens: Soup = { p: [], n: [], t: [] };
  const lamp: number[] = [];
  for (const [name, left, right, size] of [['head', LAMP_ID.headLeft, LAMP_ID.headRight, lamps.head], ['tail', LAMP_ID.tailLeft, LAMP_ID.tailRight, lamps.tail]] as const) {
    const s = get(name);
    for (let i = 0; i < s.p.length / 3; i++) {
      const tri = i - (i % 3);
      const id = s.p[tri * 3]! + s.p[tri * 3 + 3]! + s.p[tri * 3 + 6]! > 0 ? left : right;
      lens.p.push(s.p[i * 3]!, s.p[i * 3 + 1]!, s.p[i * 3 + 2]!);
      lens.n.push(s.n[i * 3]!, s.n[i * 3 + 1]!, s.n[i * 3 + 2]!);
      lens.t.push(...LENS_UV[id]!);
      lamp.push(id, s.t[i * 2]!, s.t[i * 2 + 1]!, size[0] / size[1]);
    }
  }
  const panes = geometry(glass);
  if (near) markPanes(panes);
  return {
    paint: merge(painted),
    livery: livery ? merge([[livery, 1]]) : null,
    trim: geometry(trim),
    glass: panes,
    liner: geometry(liner, { color: new Array<number>(liner.p.length).fill(LINER_SHADE) }),
    lens: geometry(lens, { lamp }),
    interior: geometry(interior),
  };
}

/** A lamp of the car (left first): its lens's middle, its face's normal and its size. */
function lampOf(lens: THREE.BufferGeometry, id: number): ModelLamp {
  const p = lens.getAttribute('position');
  const lamp = lens.getAttribute('lamp');
  const at = new THREE.Vector3();
  const n = new THREE.Vector3();
  const [a, b, c] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  let area = 0;
  for (let i = 0; i < p.count; i += 3) {
    if (Math.round(lamp.getX(i)) !== id) continue;
    a.fromBufferAttribute(p, i);
    b.fromBufferAttribute(p, i + 1);
    c.fromBufferAttribute(p, i + 2);
    const mid = a.clone().add(b).add(c).divideScalar(3);
    const cross = b.sub(a).cross(c.sub(a));
    const w = cross.length() / 2;
    n.add(cross);
    at.addScaledVector(mid, w);
    area += w;
  }
  at.divideScalar(area || 1);
  n.normalize();
  const across = new THREE.Vector3(0, 1, 0).cross(n).normalize();
  const up = new THREE.Vector3().crossVectors(n, across);
  let [u0, u1, v0, v1] = [Infinity, -Infinity, Infinity, -Infinity];
  for (let i = 0; i < p.count; i++) {
    if (Math.round(lamp.getX(i)) !== id) continue;
    a.fromBufferAttribute(p, i).sub(at);
    u0 = Math.min(u0, a.dot(across));
    u1 = Math.max(u1, a.dot(across));
    v0 = Math.min(v0, a.dot(up));
    v1 = Math.max(v1, a.dot(up));
  }
  at.addScaledVector(across, (u0 + u1) / 2).addScaledVector(up, (v0 + v1) / 2);
  return { at, size: [Math.max(0.08, u1 - u0), Math.max(0.05, v1 - v0)], normal: n, across };
}

const built = new Map<string, CarModel>();

/** The kind's own car, or null when it has none or it is not loaded. */
export function carBody(kind: VehicleKind): CarModel | null {
  const id = FILES[kind];
  const t = id ? assets.model(id) : null;
  if (!id || !t) return null;
  const key = `${kind}:${t.scene.uuid}`;
  let m = built.get(key);
  if (!m) built.set(key, (m = build(kind, id, key, t.scene)));
  return m;
}

function build(kind: VehicleKind, id: string, key: string, scene: THREE.Object3D): CarModel {
  const s = VEHICLE_SPECS[kind];
  const mid = level(scene, 1);
  // The windows' side outline: the waistline under the side windows, and the windscreen's and rear window's slopes at the
  // middle of the car, carried down to it.
  const side = mid.get('glass')!;
  let beltY = Infinity;
  let cabinHalf = 0;
  let sideTop = -Infinity;
  for (let i = 0; i < side.p.length; i += 3) {
    beltY = Math.min(beltY, side.p[i + 1]!);
    sideTop = Math.max(sideTop, side.p[i + 1]!);
  }
  let [z0, z1] = [Infinity, -Infinity];
  for (let i = 0; i < side.p.length; i += 3) {
    if (side.p[i + 1]! < beltY + 0.08) cabinHalf = Math.max(cabinHalf, Math.abs(side.p[i]!));
    z0 = Math.min(z0, side.p[i + 2]!);
    z1 = Math.max(z1, side.p[i + 2]!);
  }
  const slope = (name: string): { top: Pt; foot: Pt; low: number } | null => {
    const g = mid.get(name);
    if (!g) return null;
    let [top, low]: [Pt, Pt] = [[0, -Infinity], [0, Infinity]];
    for (let i = 0; i < g.p.length; i += 3) {
      if (Math.abs(g.p[i]!) > 0.2) continue;
      if (g.p[i + 1]! > top[1]) top = [g.p[i + 2]!, g.p[i + 1]!];
      if (g.p[i + 1]! < low[1]) low = [g.p[i + 2]!, g.p[i + 1]!];
    }
    const k = (low[0] - top[0]) / Math.min(-1e-3, low[1] - top[1]);
    return { top, foot: [top[0] + k * (beltY - top[1]), beltY], low: low[1] };
  };
  const front = slope('screen') ?? { top: [z1 - 0.3, sideTop] as Pt, foot: [z1, beltY] as Pt, low: beltY };
  const rear = slope('back');
  const roof = Math.max(front.top[1], rear?.top[1] ?? sideTop);
  const lampSizes = (scene.userData.lamps ?? { head: [0.6, 0.15, 0], tail: [0.6, 0.15, 0] }) as { head: Triple; tail: Triple };
  // (Not in the bus and the streetcar, whose saloons run from end to end, nor the tractor, whose cab stands on its bonnet's end.)
  const rb: Pt = rear?.foot ?? [z0, beltY];
  const walls = kind === 'bus' || kind === 'tractor' || kind.startsWith('streetcar') ? null : { front: front.foot[0] - 0.12, rear: rb[0] + (rear ? 0.3 : 0.02), half: cabinHalf - 0.02, y0: 0.3, frontTop: Math.max(beltY, front.low) - 0.02, rearTop: Math.max(beltY, rear?.low ?? 0) - 0.02 };
  // (The van's goes up to its roof: past the driver one looked through the hold and out at the back.)
  if (walls && kind !== 'boxtruck' && likeOf(kind) === 'van') Object.assign(walls, { rear: z0 - 0.12, half: cabinHalf + 0.01, rearTop: roof + 0.05 });
  // (The supercar's stands behind its seats, before the engine: its rear window lies nearly flat, and its foot is at the tail.)
  if (walls && kind === 'supercar') Object.assign(walls, { rear: -1, rearTop: 0.92 });
  // (Glass is split finer for the teeth a broken pane leaves in its frame; the riot van's is armoured, and never falls out.)
  const falling = kind !== 'swat';
  // (A dent on a big vehicle is a broad one.)
  const spread = s.length > 9 || kind === 'boxtruck' ? 2.2 : s.length > 5.35 ? 1.4 : 1;
  const fine = parts(level(scene, 0), true, spread, lampSizes, beltY, walls, falling);
  const near = parts(mid, true, spread, lampSizes, beltY, walls, falling);
  const far = parts(level(scene, 2), false, spread, lampSizes, beltY, walls, falling);
  const box = new THREE.Box3().copy(near.paint.boundingBox!);
  let roofTopY = roof;
  const pp = near.paint.getAttribute('position');
  for (let i = 0; i < pp.count; i++) if (Math.abs(pp.getX(i)) < 0.3 && pp.getZ(i) < front.top[0] && pp.getZ(i) > (rear?.top[0] ?? z0)) roofTopY = Math.max(roofTopY, pp.getY(i));
  const tail = [lampOf(near.lens, LAMP_ID.tailLeft), lampOf(near.lens, LAMP_ID.tailRight)];
  const wheel = scene.getObjectByName('wheelFL')!.position;
  const rearR = scene.getObjectByName('wheelRL')!.position.y;
  return {
    kind,
    id,
    key,
    ...near,
    fine,
    farPaint: withLiner(far),
    farTrim: far.trim,
    farGlass: far.glass,
    head: [lampOf(near.lens, LAMP_ID.headLeft), lampOf(near.lens, LAMP_ID.headRight)],
    tail,
    wheelR: wheel.y,
    ...(rearR - wheel.y > 0.05 ? { rearR } : {}),
    wheelX: (0.85 * s.width) / 2 - 0.018,
    // (Without a rear window the roof runs on behind the side windows, over the riders' heads leaning back.)
    cabin: [front.foot, [front.top[0], roof], [rear?.top[0] ?? z0 - 0.4, roof], rear ? rb : [z0 - 0.4, beltY]],
    cabinHalf,
    beltY,
    panels: (scene.userData.panels as PanelLines | undefined) ?? null,
    doors: (scene.userData.doors as DoorLines | undefined) ?? null,
    roofY: roof - 0.015,
    roofTopY,
    bottom: Math.max(0.12, box.min.y),
    rearWindow: rear ? { z: rear.foot[0] + (rear.foot[0] - rear.top[0]) * Math.max(0, (beltY - rear.low) / (rear.top[1] - beltY)), y: Math.min(rear.low, beltY) } : null,
  };
}

/** A far body's paint with the cabin's lining, so its windows are as dark a band as the near one's. */
function withLiner(far: CarParts): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  for (const name of ['position', 'normal', 'uv', 'color'] as const) {
    const [a, b] = [far.paint.getAttribute(name), far.liner.getAttribute(name)];
    const all = new Float32Array(a.array.length + b.array.length);
    all.set(a.array as Float32Array);
    all.set(b.array as Float32Array, a.array.length);
    g.setAttribute(name, new THREE.BufferAttribute(all, a.itemSize));
  }
  g.computeBoundingBox();
  g.computeBoundingSphere();
  return g;
}
