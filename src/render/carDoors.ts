// The front and rear doors of the authored cars, cut out of their bodies while they stand open. A body is drawn in a few
// meshes (paint, white panels, fittings, glass); a cut sorts the triangles of each into the door's and the rest's as two
// index lists over the vertices they already have, so opening a door uploads two short lists and a dented door opens with
// its dents. The skin is a single surface: the door's edges and inner panel and the frame it leaves are built here from
// its outline (scripts/assets/cars, in each car's file).
import * as THREE from 'three';
import { FINISH_UV } from './vehicleTextures';
import { busEntrance } from './busDoors';
import type { CarModel } from './vehicleModels';
import type { Pt } from './vehicleGeometry';
import type { VehicleKind } from '../sim/specs';

/** The shut lines a car's file carries, front to back, as points (z, y) from the sill up; door k is between lines k and k + 1. */
export type DoorLines = ReadonlyArray<readonly Pt[]>;

/** How far a door opens (rad); the leaves of a bus's stand square to it, and a tractor's swings clear of its steps. */
export const DOOR_OPEN = 1.02;
const WIDER: Readonly<Partial<Record<VehicleKind, number>>> = { bus: 1.5, tractor: 1.85 };
/** How deep a door is, and the frame round it (m). */
const DEEP = 0.075;
const FRAME = 0.13;
/** The frame's foot runs this far in, up to the cabin's floor. */
const SILL_IN = 0.3;
/** Its inner side lies this far in from its skin, under the card (m). */
const PANEL_IN = 0.045;
const RIM_TONE = 0.55;
const FRAME_TONE = 0.3;
const PANEL_TONE = 0.09;
/** On a tractor the door's edges and frame are black. */
const BLACK_TONE = 0.05;

/** Where a door is and what takes hold of it, in the car's frame for the left side (x is mirrored for the right). */
export interface DoorPlace {
  /** The hinge's line. */
  readonly hingeX: number;
  readonly hingeZ: number;
  /** Where its foot begins: the wheel's arch is ahead of it. */
  readonly frontZ: number;
  /** The free edge, the sill's height, the waistline and the outer handle's height. */
  readonly rearZ: number;
  readonly outX: number;
  readonly sillY: number;
  readonly beltY: number;
  readonly handleY: number;
  /** How far it opens (rad), and 1 when it hangs at its front edge, -1 at its rear one (`rearZ`, the free edge, is ahead of that). */
  readonly wide: number;
  readonly turn: 1 | -1;
}

/** A door's triangles as an index list over its source's vertices, and where the lining starts in it. */
export interface Cut {
  readonly door: THREE.BufferAttribute;
  readonly liner: number | undefined;
}

export interface DoorKit {
  readonly place: DoorPlace;
  /** The door's edges and inner panel, and the frame it leaves, in the paint's attributes (bus: fittings). */
  readonly rim: THREE.BufferGeometry;
  readonly frame: THREE.BufferGeometry;
  cut(source: THREE.BufferGeometry, role: 'skin' | 'fittings' | 'glass'): Cut;
}

interface Outline {
  /** Closed, anticlockwise from the foot of the front edge: up it, back along the top, down the rear edge, and along the foot. */
  readonly pts: Pt[];
  /** Whether its top is the waistline (a pane stands in it) or the roof. */
  readonly low: boolean;
}

function outlineOf(m: CarModel, k: number): Outline | null {
  const front = m.doors?.[k];
  const rear = m.doors?.[k + 1];
  if (!front || !rear || front.length < 2 || rear.length < 2) return null;
  const top = Math.max(front[front.length - 1]![1], rear[rear.length - 1]![1]);
  return { pts: [...front, ...[...rear].reverse()], low: top < m.beltY + 0.12 };
}

function within(pts: readonly Pt[], z: number, y: number): boolean {
  let odd = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [az, ay] = pts[i]!;
    const [bz, by] = pts[j]!;
    if (ay > y !== by > y && z < az + ((y - ay) / (by - ay)) * (bz - az)) odd = !odd;
  }
  return odd;
}

/** The outline cut into pieces no longer than `step`. */
function resampled(pts: readonly Pt[], step: number): Pt[] {
  const out: Pt[] = [];
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i]!;
    const b = pts[(i + 1) % pts.length]!;
    const n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / step));
    for (let j = 0; j < n; j++) out.push([a[0] + ((b[0] - a[0]) * j) / n, a[1] + ((b[1] - a[1]) * j) / n]);
  }
  return out;
}

/** How far out the left flank is at each of `pts`, from the outermost triangle over it. */
function skinAt(sources: readonly THREE.BufferGeometry[], pts: readonly Pt[], half: number): number[] {
  const x = pts.map(() => 0);
  for (const g of sources) {
    const p = g.getAttribute('position').array;
    for (let i = 0; i < p.length; i += 9) {
      if (p[i]! < half * 0.5) continue;
      const [az, ay, bz, by, cz, cy] = [p[i + 2]!, p[i + 1]!, p[i + 5]!, p[i + 4]!, p[i + 8]!, p[i + 7]!];
      const d = (bz - az) * (cy - ay) - (cz - az) * (by - ay);
      if (Math.abs(d) < 1e-9) continue;
      const [z0, z1, y0, y1] = [Math.min(az, bz, cz), Math.max(az, bz, cz), Math.min(ay, by, cy), Math.max(ay, by, cy)];
      for (let k = 0; k < pts.length; k++) {
        const [z, y] = pts[k]!;
        if (z < z0 || z > z1 || y < y0 || y > y1) continue;
        const u = ((z - az) * (cy - ay) - (cz - az) * (y - ay)) / d;
        const v = ((bz - az) * (y - ay) - (z - az) * (by - ay)) / d;
        if (u < -1e-3 || v < -1e-3 || u + v > 1.001) continue;
        const at = p[i]! + (p[i + 3]! - p[i]!) * u + (p[i + 6]! - p[i]!) * v;
        // (Not the floor or a wheel's arch, seen where a wheel cuts into the outline.)
        if (at > half * 0.72) x[k] = Math.max(x[k]!, at);
      }
    }
  }
  // (A point just off the skin takes its neighbour's.)
  for (let pass = 0; pass < 2; pass++) for (let k = 0; k < x.length; k++) if (x[k]! === 0) x[k] = x[(k + x.length - 1) % x.length]!;
  return x;
}

/** Triangles in the paint's attributes, faced as they wind. */
class Sheet {
  private readonly p: number[] = [];
  private readonly n: number[] = [];
  private readonly c: number[] = [];

  constructor(private readonly side: number) {}

  tri(a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, tone: number): void {
    const n = new THREE.Vector3().subVectors(b, a).cross(new THREE.Vector3().subVectors(c, a)).normalize();
    for (const v of this.side > 0 ? [a, b, c] : [a, c, b]) {
      this.p.push(v.x * this.side, v.y, v.z);
      this.n.push(n.x * this.side, n.y, n.z);
      this.c.push(tone, tone, tone);
    }
  }

  quad(a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, d: THREE.Vector3, tone: number): void {
    this.tri(a, b, c, tone);
    this.tri(a, c, d, tone);
  }

  build(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array((this.p.length / 3) * 2), 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3));
    g.computeBoundingBox();
    g.computeBoundingSphere();
    return g;
  }
}

const kits = new Map<string, DoorKit | null>();

/** Door `k` (0 front, 1 rear) of the car on `side` (+1 its left), or null when it has none. */
export function doorKit(m: CarModel, k: number, side: 1 | -1): DoorKit | null {
  const key = `${m.key}:${k}:${side}`;
  let kit = kits.get(key);
  if (kit === undefined) kits.set(key, (kit = build(m, k, side)));
  return kit;
}

function carTrim(m: CarModel, o: Outline, side: 1 | -1): { rim: THREE.BufferGeometry; frame: THREE.BufferGeometry; outX: number } {
  const loop = resampled(o.pts, 0.09);
  const mid: Pt = [loop.reduce((a, p) => a + p[0], 0) / loop.length, loop.reduce((a, p) => a + p[1], 0) / loop.length];
  // (Read a little inside the line: the shut line itself is a groove of its own finish.)
  const near = loop.map(([z, y]): Pt => {
    const l = Math.hypot(mid[0] - z, mid[1] - y) || 1;
    return [z + ((mid[0] - z) / l) * 0.012, y + ((mid[1] - y) / l) * 0.012];
  });
  const half = m.cabinHalf;
  const x = skinAt([m.paint, m.trim, ...(m.livery ? [m.livery] : [])], near, half);
  const top = Math.max(...o.pts.map((p) => p[1]));
  const onTop = (p: Pt, q: Pt): boolean => o.low && p[1] > top - 0.09 && q[1] > top - 0.09 && Math.abs(p[0] - q[0]) > 2 * Math.abs(p[1] - q[1]);
  const foot = Math.min(...o.pts.map((p) => p[1]));
  const onFoot = (p: Pt, q: Pt): boolean => p[1] < foot + 0.03 && q[1] < foot + 0.03;
  const floor = Math.max(m.beltY - 0.62, m.bottom + 0.05);
  const [rimTone, frameTone] = m.kind === 'tractor' ? [BLACK_TONE, BLACK_TONE] : [RIM_TONE, FRAME_TONE];
  const rim = new Sheet(side);
  const frame = new Sheet(side);
  const at = (i: number, deep: number, y = 0): THREE.Vector3 => new THREE.Vector3(x[i]! - deep, loop[i]![1] + y, loop[i]![0]);
  for (let i = 0; i < loop.length; i++) {
    const j = (i + 1) % loop.length;
    // The outline runs up the front edge and back along the top: seen from the left its inside is to the left hand.
    rim.quad(at(i, 0.001), at(j, 0.001), at(j, DEEP), at(i, DEEP), rimTone);
    if (onTop(loop[i]!, loop[j]!)) continue;
    if (onFoot(loop[i]!, loop[j]!)) {
      frame.quad(at(i, 0.001), at(i, SILL_IN, floor - loop[i]![1]), at(j, SILL_IN, floor - loop[j]![1]), at(j, 0.001), frameTone);
    } else frame.quad(at(i, 0.001), at(i, FRAME), at(j, FRAME), at(j, 0.001), frameTone);
  }
  // Its inside, behind the card: the skin's own shape a little way in, so neither runs through the other.
  const skin = m.paint.getAttribute('position').array;
  // (A triangle across the outline ends at it.)
  const inside = (z: number, y: number): Pt => {
    if (within(o.pts, z, y)) return [z, y];
    let best = loop[0]!;
    for (const q of loop) if ((q[0] - z) ** 2 + (q[1] - y) ** 2 < (best[0] - z) ** 2 + (best[1] - y) ** 2) best = q;
    return best;
  };
  for (let i = 0; i < skin.length; i += 9) {
    if (Math.min(skin[i]!, skin[i + 3]!, skin[i + 6]!) < half - 0.03) continue;
    if (!within(o.pts, (skin[i + 2]! + skin[i + 5]! + skin[i + 8]!) / 3, (skin[i + 1]! + skin[i + 4]! + skin[i + 7]!) / 3)) continue;
    const [p, q, r] = [0, 3, 6].map((c) => {
      const [z, y] = inside(skin[i + c + 2]!, skin[i + c + 1]!);
      return new THREE.Vector3(skin[i + c]! - PANEL_IN, y, z);
    }) as [THREE.Vector3, THREE.Vector3, THREE.Vector3];
    rim.tri(p, r, q, PANEL_TONE);
  }
  return { rim: rim.build(), frame: frame.build(), outX: Math.max(...x) };
}

function build(m: CarModel, k: number, side: 1 | -1): DoorKit | null {
  const bus = m.kind === 'bus';
  const o = outlineOf(m, k);
  if (!o || (bus && side === 1)) return null;
  const half = m.cabinHalf;
  const { rim, frame, outX } = bus ? busEntrance(k, half) : carTrim(m, o, side);
  const front = m.doors![k]!;
  const rear = m.doors![k + 1]!;
  const middle = (line: readonly Pt[]): number => line.reduce((a, p) => a + p[0], 0) / line.length;
  // (A bus's front door is two leaves, the one behind hung at its rear.)
  const back = bus && k === 1;
  const place: DoorPlace = {
    hingeX: bus ? outX : outX - 0.05,
    // (Ahead of all the door's front edge, whose top runs forward on a cab-forward van: none of it swings in.)
    hingeZ: bus ? middle(back ? rear : front) : Math.max(...front.map((p) => p[0])) - 0.03,
    frontZ: front[0]![0],
    rearZ: middle(back ? front : rear),
    outX,
    sillY: Math.min(...o.pts.map((p) => p[1])),
    beltY: m.beltY,
    handleY: m.beltY - 0.15,
    wide: WIDER[m.kind] ?? DOOR_OPEN,
    turn: back ? -1 : 1,
  };
  const wide = o.low ? raised(o.pts, 0.035) : o.pts;
  // Between this door's pane and its neighbour's: the pillar, which leans back as it goes up.
  const post = rear[rear.length - 1]!;
  const ahead = front[front.length - 1]!;
  const [cellU, cellV] = FINISH_UV.gap!;
  // Just the 5 cm side liner of the bus travels with the flap. Leave the dashboard and floor behind.
  const inner = half - (bus ? 0.055 : 0.24);
  const cuts = new WeakMap<THREE.BufferGeometry, Cut>();
  const cut = (source: THREE.BufferGeometry, role: 'skin' | 'fittings' | 'glass'): Cut => {
    let c = cuts.get(source);
    if (c) return c;
    const p = source.getAttribute('position').array;
    const n = source.getAttribute('normal').array;
    const uv = source.getAttribute('uv')?.array;
    const start = source.userData.linerStart as number | undefined;
    const door: number[] = [];
    let liner: number | undefined;
    for (let v = 0; v < p.length / 3; v += 3) {
      if (v === start) liner = door.length;
      const i = v * 3;
      const cx = ((p[i]! + p[i + 3]! + p[i + 6]!) / 3) * side;
      const cy = (p[i + 1]! + p[i + 4]! + p[i + 7]!) / 3;
      const cz = (p[i + 2]! + p[i + 5]! + p[i + 8]!) / 3;
      let mine = false;
      if (cx > half * 0.5) {
        const nx = Math.abs(n[i]! + n[i + 3]! + n[i + 6]!) / 3;
        if (role === 'glass') {
          mine = nx > 0.5 && (within(o.pts, cz, cy) || (o.low && cy > m.beltY - 0.05 && cz < ahead[0] + 0.12 && cz > post[0] - 0.14 * (cy - m.beltY)));
        } else {
          mine = within(wide, cz, cy) && (cx > half - 0.03 || (nx > 0.6 && cx > inner));
          // Shut lines stay with the frame; the mirror goes with its door.
          if (mine && role === 'fittings' && uv && Math.abs(uv[v * 2]! - cellU) < 1e-3 && Math.abs(uv[v * 2 + 1]! - cellV) < 1e-3) mine = false;
          if (k === 0 && cx > half + 0.015 && cy > m.beltY - 0.07 && cy < m.beltY + 0.36 && cz < ahead[0] + 0.1 && cz > ahead[0] - 0.4) mine = true;
        }
      }
      if (mine) door.push(v, v + 1, v + 2);
    }
    c = { door: new THREE.Uint32BufferAttribute(door, 1), liner };
    cuts.set(source, c);
    return c;
  };
  return { place, rim, frame, cut };
}

/** The outline with its top lifted by `up`. */
function raised(pts: readonly Pt[], up: number): Pt[] {
  const top = Math.max(...pts.map((p) => p[1]));
  return pts.map(([z, y]) => [z, y > top - 0.09 ? y + up : y]);
}

const rests = new WeakMap<THREE.BufferAttribute, Map<THREE.BufferAttribute | null, { index: THREE.BufferAttribute; liner: number | undefined }>>();

/** What is left of `source` without the triangles of `doors` (its cuts, one or two and in any order; more are not kept). */
export function without(source: THREE.BufferGeometry, doors: readonly THREE.BufferAttribute[]): { index: THREE.BufferAttribute; liner: number | undefined } {
  let by = rests.get(doors[0]!);
  if (!by) rests.set(doors[0]!, (by = new Map()));
  const known = doors.length < 3 ? by.get(doors[1] ?? null) : undefined;
  if (known) return known;
  const count = source.getAttribute('position').count;
  const gone = new Uint8Array(count);
  for (const d of doors) for (const i of d.array) gone[i] = 1;
  let n = 0;
  for (const g of gone) n += 1 - g;
  const index = new Uint32Array(n);
  const start = source.userData.linerStart as number | undefined;
  let liner: number | undefined;
  let o = 0;
  for (let i = 0; i < count; i++) {
    if (i === start) liner = o;
    if (!gone[i]) index[o++] = i;
  }
  const rest = { index: new THREE.BufferAttribute(index, 1), liner };
  if (doors.length < 3) by.set(doors[1] ?? null, rest);
  return rest;
}

/** `g`'s vertices drawn by `index` alone. Let go of with `dropView`: the buffers are g's. */
export function viewOf(g: THREE.BufferGeometry, index: THREE.BufferAttribute, liner: number | undefined): THREE.BufferGeometry {
  const v = new THREE.BufferGeometry();
  for (const [name, a] of Object.entries(g.attributes)) v.setAttribute(name, a);
  v.setIndex(index);
  v.boundingBox = g.boundingBox;
  v.boundingSphere = g.boundingSphere;
  if (liner !== undefined) v.userData.linerStart = liner;
  return v;
}

export function dropView(v: THREE.BufferGeometry): void {
  for (const name of Object.keys(v.attributes)) v.deleteAttribute(name);
  v.setIndex(null);
  v.dispose();
}
