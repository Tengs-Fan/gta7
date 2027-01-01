// The cliffs of the Crown Range and Mount Kestrel, over the survey's smooth two metre faces: sheets of scanned rock
// (scripts/assets/bake/crags.py) laid on the steep ground and bent to it, their edges sunk, so a wall has ledges, cracks,
// overhangs and a broken outline against the sky. They are drawn only. They stand where the ground is too steep to hold a
// foot or a wheel, lie flat towards every road, path and platform and near the water, and wear the mountain's own material.

import * as THREE from 'three';
import { smoothstep } from '../../core/math';
import { Rng } from '../../core/rng';
import { WATER_Y } from '../../world/constants';
import type { Rect } from '../../world/layout';
import { assets } from '../assets';
import { useStaticBounds } from '../spatial';
import type { CountryView } from './index';

type Ground = (x: number, z: number) => number;

/** A mountain to dress: its box, its ground, how far (m) a point is from where people and cars go, and its hollows' shade. */
export interface CragSite {
  box: Rect;
  ground: Ground;
  clear: Ground;
  shade: (x: number, y: number, z: number) => number;
  seed: number;
}

/** One level of a sheet: its corners (x across, y up the face, z out of it, in the scan's metres), how open and how far from its edge each is. */
interface Sheet {
  at: Float32Array;
  open: Float32Array;
  edge: Float32Array;
  index: ArrayLike<number>;
}
interface Scan {
  levels: Sheet[];
  w: number;
  h: number;
  /** The sizes it is laid in, and how often. */
  min: number;
  max: number;
  share: number;
}

const KINDS: Record<string, readonly [min: number, max: number, share: number]> = {
  blocks: [1.1, 3.1, 1], coast: [0.9, 1.9, 0.9], slate: [1.3, 3.3, 0.9], boulders: [1.3, 3.2, 0.45], ledges: [2.4, 5.6, 0.7], face: [4, 8.5, 0.6],
};
/** Within this far (m) of the camera a cell of them is drawn whole, past it in a quarter of the triangles. */
export const CRAG_RING = { high: 300, medium: 90, low: 0, software: 0 } as const;
/** The side (m) of the cells the sheets are drawn in. */
const CELL = 128;
/** Ground as steep as the first begins to carry rock, and from the second all of it (m a metre). It slides from 0.8. */
const STEEP = [0.92, 1.3] as const;

function scans(): Scan[] {
  const scene = assets.model('street.crags')?.scene;
  if (!scene) return [];
  const sheets = new Map<string, Sheet>();
  scene.traverse((o) => {
    const geo = (o as THREE.Mesh).geometry as THREE.BufferGeometry | undefined;
    const p = geo?.getAttribute('position'), c = geo?.getAttribute('color');
    if (!geo || !p || !c) return;
    const n = p.count;
    const s: Sheet = { at: new Float32Array(n * 3), open: new Float32Array(n), edge: new Float32Array(n), index: geo.index!.array };
    for (let i = 0; i < n; i++) {
      s.at.set([p.getX(i), p.getY(i), p.getZ(i)], i * 3);
      s.open[i] = c.getX(i);
      s.edge[i] = c.getY(i);
    }
    sheets.set(o.name, s);
  });
  return Object.entries(KINDS).flatMap(([name, [min, max, share]]) => {
    const levels = [0, 1, 2].map((k) => sheets.get(`${name}_${k}`));
    if (levels.some((l) => !l)) return [];
    const at = levels[0]!.at;
    let [w, h] = [0, 0];
    for (let i = 0; i < at.length; i += 3) { w = Math.max(w, Math.abs(at[i]!) * 2); h = Math.max(h, Math.abs(at[i + 1]!) * 2); }
    return [{ levels: levels as Sheet[], w, h, min, max, share }];
  });
}

/** One sheet on the mountain. */
interface Laid {
  scan: Scan;
  size: number;
  flip: number;
  at: THREE.Vector3;
  across: THREE.Vector3;
  up: THREE.Vector3;
  out: THREE.Vector3;
  /** Close to where people go: drawn in its finest level. */
  close: boolean;
}

const grade = (ground: Ground, x: number, z: number, r: number): readonly [number, number] =>
  [(ground(x + r, z) - ground(x - r, z)) / (2 * r), (ground(x, z + r) - ground(x, z - r)) / (2 * r)];

/** Where the sheets lie: the large ones first, smaller ones in the gaps they leave, overlapping by a third. */
export function layCrags(site: CragSite, all: readonly Scan[]): Laid[] {
  const { box, ground, clear } = site;
  const rng = new Rng(site.seed);
  const out: Laid[] = [];
  const taken = new Map<string, Laid[]>();
  const key = (x: number, z: number) => `${Math.floor(x / 32)},${Math.floor(z / 32)}`;
  const total = all.reduce((a, s) => a + s.share, 0);
  for (const [spacing, large] of [[21, 1], [14, 0.55], [10, 0.1]] as const) {
    for (let x0 = box.minX + 4; x0 < box.maxX - 4; x0 += spacing) for (let z0 = box.minZ + 4; z0 < box.maxZ - 4; z0 += spacing) {
      const x = x0 + rng.next() * spacing, z = z0 + rng.next() * spacing;
      let pick = rng.next() * total;
      const scan = all.find((s) => (pick -= s.share) <= 0) ?? all[0]!;
      const size = scan.min + (scan.max - scan.min) * Math.min(1, large * 0.62 + rng.next() * 0.38);
      const flip = rng.chance(0.5) ? -1 : 1;
      const turn = rng.range(-0.28, 0.28);
      const y = ground(x, z);
      if (y < WATER_Y - 1) continue;
      const [gx, gz] = grade(ground, x, z, Math.max(2, scan.h * size * 0.22));
      const m = Math.hypot(gx, gz);
      if (m < 1.02) continue;
      const room = clear(x, z);
      if (room < 3) continue;
      // Not where a fellow already lies.
      const reach = 0.36 * Math.min(scan.w, scan.h * 1.4) * size;
      let free = true;
      for (let i = -1; i <= 1 && free; i++) for (let j = -1; j <= 1 && free; j++) for (const o of taken.get(key(x + i * 32, z + j * 32)) ?? []) {
        const r = 0.36 * Math.min(o.scan.w, o.scan.h * 1.4) * o.size;
        const dy = y - o.at.y;
        if ((x - o.at.x) ** 2 + (z - o.at.z) ** 2 + dy * dy < (0.72 * (r + reach)) ** 2) { free = false; break; }
      }
      if (!free) continue;
      const nose = new THREE.Vector3(-gx, 1, -gz).normalize();
      const up = new THREE.Vector3(0, 1, 0).addScaledVector(nose, -nose.y).normalize();
      const across = new THREE.Vector3().crossVectors(up, nose);
      up.applyAxisAngle(nose, turn);
      across.applyAxisAngle(nose, turn);
      const laid = { scan, size, flip, at: new THREE.Vector3(x, y, z), across, up, out: nose, close: room < 34 };
      out.push(laid);
      const k = key(x, z);
      if (!taken.has(k)) taken.set(k, []);
      taken.get(k)!.push(laid);
    }
  }
  return out;
}

/** The sheets of one cell at a level (`fine`: the near mesh), each corner set out from the ground under it. */
function bend(site: CragSite, laid: readonly Laid[], fine: boolean): THREE.BufferGeometry {
  const { ground, clear } = site;
  const level = (l: Laid) => l.scan.levels[fine ? (l.close ? 0 : 1) : 2]!;
  let count = 0, corners = 0;
  for (const l of laid) { count += level(l).edge.length; corners += level(l).index.length; }
  const position = new Float32Array(count * 3);
  const shoulder = new Uint16Array(count * 2);
  const course = new Int8Array(count * 4);
  const index = new Uint32Array(corners);
  const half = THREE.DataUtils.toHalfFloat;
  const ten = half(10);
  const shades = new Float32Array(9);
  let v = 0, k = 0;
  const P = new THREE.Vector3();
  for (const l of laid) {
    const { at, open, edge, index: ids } = level(l);
    const { size, flip, across, up, out } = l;
    const [w, h] = [l.scan.w * size * 0.5, l.scan.h * size * 0.5];
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
      const x = l.at.x + across.x * i * w * 0.6 + up.x * j * h * 0.6, z = l.at.z + across.z * i * w * 0.6 + up.z * j * h * 0.6;
      shades[(j + 1) * 3 + i + 1] = site.shade(x, ground(x, z), z);
    }
    const first = v;
    for (let i = 0; i < edge.length; i++, v++) {
      const a = at[i * 3]! * size * flip, b = at[i * 3 + 1]! * size, c = at[i * 3 + 2]! * size;
      P.copy(l.at).addScaledVector(across, a).addScaledVector(up, b);
      // Out along the sheet's own axis to the ground there.
      let t = 0;
      for (let n = 0; n < 6; n++) {
        const gap = P.y + out.y * t - ground(P.x + out.x * t, P.z + out.z * t);
        t -= gap * out.y;
        t = Math.max(-h, Math.min(h, t));
      }
      const x = P.x + out.x * t, z = P.z + out.z * t;
      const [gx, gz] = grade(ground, x, z, 2);
      // Past a ridge or a brink it never meets the ground: there it is let down into it.
      const floor = ground(x, z), lost = Math.abs(P.y + out.y * t - floor) > 0.6;
      const y = lost ? floor : P.y + out.y * t;
      // It stands out as far as the ground is steep, by how far off the nearest foot can come, and little at the water's edge.
      const room = clear(x, z);
      let stand = edge[i]! * smoothstep(STEEP[0], STEEP[1], Math.hypot(gx, gz)) * smoothstep(1.5, 9, room);
      const most = Math.min(0.5 + 0.3 * Math.max(0, room - 3), 0.7 + 1.2 * Math.max(0, y - WATER_Y - 1));
      const lift = Math.min(c + 0.16 * size, most);
      if (lost) stand = 0;
      const d = lift * stand - (1 - stand) * 0.55 * Math.min(1.6, size);
      position.set(lost ? [x, y - 0.7, z] : [x + out.x * d, y + out.y * d, z + out.z * d], v * 3);
      const u = Math.max(0, Math.min(1.999, a / (w * 1.2) + 1)), q = Math.max(0, Math.min(1.999, b / (h * 1.2) + 1));
      const [iu, iq] = [Math.floor(u), Math.floor(q)];
      const s = (r: number) => shades[r * 3 + iu]! * (1 - u + iu) + shades[r * 3 + iu + 1]! * (u - iu);
      const sky = s(iq) * (1 - q + iq) + s(iq + 1) * (q - iq);
      shoulder[v * 2] = ten;
      shoulder[v * 2 + 1] = half(sky * (1 + (open[i]! * 1.25 - 1) * stand));
      course[v * 4 + 2] = 12;
      course[v * 4 + 3] = 8;
    }
    for (let i = 0; i < ids.length; i += 3, k += 3) {
      index[k] = first + ids[i]!;
      index[k + 1] = first + ids[i + (flip < 0 ? 2 : 1)]!;
      index[k + 2] = first + ids[i + (flip < 0 ? 1 : 2)]!;
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(position, 3));
  geo.setIndex(new THREE.BufferAttribute(index, 1));
  geo.computeVertexNormals();
  const n = geo.getAttribute('normal');
  const small = new Int8Array(count * 4);
  for (let i = 0; i < count; i++) small.set([n.getX(i) * 127, n.getY(i) * 127, n.getZ(i) * 127, 0], i * 4);
  geo.setAttribute('normal', new THREE.BufferAttribute(small, 4, true));
  geo.setAttribute('uv', new THREE.BufferAttribute(new Uint8Array(count * 4), 4));
  geo.setAttribute('aCourse', new THREE.BufferAttribute(course, 4));
  geo.setAttribute('aShoulder', new THREE.Float16BufferAttribute(shoulder, 2));
  geo.computeBoundingBox();
  return geo;
}

/** Dresses a mountain: a cell each CELL m, near and far. */
export function buildCrags(view: CountryView, site: CragSite, mat: THREE.Material): void {
  const all = scans();
  if (!all.length || view.software) return;
  const cells = new Map<string, Laid[]>();
  for (const l of layCrags(site, all)) {
    const key = `${Math.floor(l.at.x / CELL)},${Math.floor(l.at.z / CELL)}`;
    if (!cells.has(key)) cells.set(key, []);
    cells.get(key)!.push(l);
  }
  for (const laid of cells.values()) {
    const far = new THREE.Mesh(bend(site, laid, false), mat), near = new THREE.Mesh(far.geometry, mat);
    near.name = far.name = 'crags';
    near.castShadow = true;
    const { min, max } = far.geometry.boundingBox!;
    const cell = view.addCell({ minX: min.x, minZ: min.z, maxX: max.x, maxZ: max.z }, [near], [far], true);
    // The whole sheets of a mountain take a second to bend: each cell's when the camera first comes near it.
    cell.crags = () => {
      near.geometry = bend(site, laid, true);
      useStaticBounds(near);
    };
  }
}
