// A crashed car's loose panels: the bonnet and the boot lid ajar and shaking, a bumper hanging by one end, a front door
// swinging on its hinges, a mirror folded down on its wire, and each of them gone.
// Every triangle of a car's body and fittings carries the panel it belongs to (`aPanel`), told from the lines the
// model was cut along (PanelLines), and the materials place each panel by a matrix of the car's own (PANEL_VERTEX), so a
// panel shakes without a vertex being uploaded. What an open panel shows (the lid's inside, the engine or the boot, the beam
// behind a bumper) is one more geometry, drawn with the fittings' material and only while a panel is loose.

import * as THREE from 'three';
import { doorKit } from './carDoors';
import type { CarModel } from './vehicleModels';
import { FINISH_UV } from './vehicleTextures';

/** Where the panels part from the body (scripts/assets/cars/build.py panels): the left half, in the car's frame (m). */
export interface PanelLines {
  readonly bonnet?: LidLines;
  readonly boot?: LidLines;
  /** The bumpers' upper edges, points (x, y, z) out from the middle to the wheel arch. */
  readonly front?: ReadonlyArray<readonly [number, number, number]>;
  readonly rear?: ReadonlyArray<readonly [number, number, number]>;
  /** The grille's half width and its foot: it stays on the body, the front bumper parting along its rim. */
  readonly grille?: readonly [number, number];
}

interface LidLines {
  /** The side cut, points (x, z) from the free end to the hinge. */
  readonly side: ReadonlyArray<readonly [number, number]>;
  /** The free edge's height, points (x, y) out from the middle. */
  readonly edge: ReadonlyArray<readonly [number, number]>;
  readonly hinge: readonly [y: number, z: number];
}

export const PANEL = { body: 0, bonnet: 1, boot: 2, front: 3, rear: 4, doorL: 5, doorR: 6, mirrorL: 7, mirrorR: 8 } as const;
export const PANELS = 9;
const ENDS = [1, -1] as const;

// Read an edge as y(x), or a side as x(z). Traverse from the lower end on either axis
// without transposing the polyline into new pairs for each triangle.
function along(points: ReadonlyArray<readonly [number, number]>, x: number, axis: 0 | 1): number {
  const other = axis === 0 ? 1 : 0;
  const last = points.length - 1;
  const up = last === 0 || points[last]![axis] > points[0]![axis];
  let a = points[up ? 0 : last]!;
  if (x <= a[axis]) return a[other];
  for (let i = 1; i <= last; i++) {
    const b = points[up ? i : last - i]!;
    if (x <= b[axis]) return a[other] + ((b[other] - a[other]) * (x - a[axis])) / (b[axis] - a[axis] || 1);
    a = b;
  }
  return a[other];
}

/** The panel the point (x, y, z) of a car's skin lies on, or of its fittings (`fitted`: a grille and lamps stay on the body). */
export function panelAt(lines: PanelLines, x: number, y: number, z: number, fitted = false): number {
  const ax = Math.abs(x);
  for (const end of ENDS) {
    const lid = end === 1 ? lines.bonnet : lines.boot;
    if (!lid || (z - lid.hinge[1]) * end < 0 || ax >= along(lid.side, z, 1)) continue;
    // (A deck that rises to its tail lies lower ahead of the free edge than the edge itself.)
    const ahead = (lid.side[0]![1] - z) * end > 0.06;
    const foot = along(lid.edge, ax, 0);
    if (y > (ahead ? Math.min(foot, lid.hinge[0] - 0.1) : foot)) return end === 1 ? PANEL.bonnet : PANEL.boot;
  }
  for (const end of ENDS) {
    const line = end === 1 ? lines.front : lines.rear;
    if (!line?.length || (z - line[line.length - 1]![2]) * end < 0) continue;
    // The edge beside the point: at the nearest place on the line in plan.
    let best = Infinity;
    let top = 0;
    for (let i = 1; i < line.length; i++) {
      const a = line[i - 1]!;
      const b = line[i]!;
      const dx = b[0] - a[0];
      const dz = b[2] - a[2];
      const t = Math.min(1, Math.max(0, ((ax - a[0]) * dx + (z - a[2]) * dz) / (dx * dx + dz * dz || 1)));
      const d = (a[0] + dx * t - ax) ** 2 + (a[2] + dz * t - z) ** 2;
      if (d < best) {
        best = d;
        top = a[1] + (b[1] - a[1]) * t;
      }
    }
    if (fitted && end === 1 && lines.grille && ax < lines.grille[0] + 0.02) top = Math.min(top, lines.grille[1]);
    if (y < top) return end === 1 ? PANEL.front : PANEL.rear;
  }
  return PANEL.body;
}

/**
 * Gives `g` its `aPanel`, each triangle's panel by its middle; those from vertex `end` on (linings, the interior) stay on the
 * body. `fitted`: `g` is the car's fittings, whose lenses go with a lid they are cut by but not with a bumper.
 */
export function markPanels(g: THREE.BufferGeometry, lines: PanelLines | null, end = Infinity, fitted = false): void {
  if (!lines) return;
  const p = g.getAttribute('position').array;
  const n = p.length / 3;
  const id = new Uint8Array(n);
  const lamp = fitted ? g.getAttribute('lamp') : null;
  for (let i = 0; i < Math.min(n, end); i += 3) {
    const o = i * 3;
    const k = panelAt(lines, (p[o]! + p[o + 3]! + p[o + 6]!) / 3, (p[o + 1]! + p[o + 4]! + p[o + 7]!) / 3, (p[o + 2]! + p[o + 5]! + p[o + 8]!) / 3, fitted);
    if (k && !(k >= PANEL.front && lamp && lamp.getX(i) > 0)) id.fill(k, i, i + 3);
  }
  g.setAttribute('aPanel', new THREE.BufferAttribute(id, 1));
}

/** Which cars lose a front door: not those with leaves, a cab to climb into or armour. */
export function shedsDoors(m: CarModel | null): m is CarModel {
  return !!m?.doors && m.kind !== 'bus' && m.kind !== 'tractor' && m.kind !== 'firetruck' && m.kind !== 'swat' && !m.kind.startsWith('streetcar');
}

const doored = new WeakSet<THREE.BufferGeometry>();

/**
 * Gives the triangles of `m`'s front doors and mirrors in `g` (marked by markPanels, or the livery) their panels. Done when
 * the first one of a kind comes loose: it is a search through the whole body.
 */
export function markDoors(g: THREE.BufferGeometry, m: CarModel, role: 'skin' | 'fittings'): void {
  if (doored.has(g)) return;
  doored.add(g);
  const p = g.getAttribute('position');
  let ids = g.getAttribute('aPanel') as THREE.BufferAttribute | undefined;
  if (!ids) g.setAttribute('aPanel', (ids = new THREE.BufferAttribute(new Uint8Array(p.count), 1)));
  for (const side of [1, -1] as const) {
    const kit = doorKit(m, 0, side);
    if (!kit) continue;
    const out = m.cabinHalf + 0.015;
    const cut = kit.cut(g, role);
    for (let i = 0; i < cut.door.count; i += 3) {
      const v = cut.door.getX(i);
      const x = ((p.getX(v) + p.getX(v + 1) + p.getX(v + 2)) / 3) * side;
      const y = (p.getY(v) + p.getY(v + 1) + p.getY(v + 2)) / 3;
      // (Above the waistline nothing else of a door stands out past the cabin.)
      const mirror = x > kit.place.outX + 0.01 || (x > out && y > m.beltY + 0.015);
      const id = side > 0 ? (mirror ? PANEL.mirrorL : PANEL.doorL) : mirror ? PANEL.mirrorR : PANEL.doorR;
      for (let k = v; k < v + 3; k++) ids.setX(k, id);
    }
  }
  ids.needsUpdate = true;
}

/** The vertex shader's part: the declarations, and the panel's place put on the normal and the position. */
export const PANEL_VERTEX = {
  pars: `attribute float aPanel;\nuniform mat4 panelPose[ ${PANELS} ];`,
  normal: 'if ( aPanel > 0.5 ) objectNormal = mat3( panelPose[ int( aPanel + 0.5 ) ] ) * objectNormal;',
  position: 'if ( aPanel > 0.5 ) transformed = ( panelPose[ int( aPanel + 0.5 ) ] * vec4( transformed, 1.0 ) ).xyz;',
} as const;

/** Triangles with a finish of the fittings atlas and the panel each moves with. */
class Inside {
  readonly p: number[] = [];
  readonly n: number[] = [];
  readonly t: number[] = [];
  readonly id: number[] = [];

  tri(a: readonly number[], b: readonly number[], c: readonly number[], finish: string, id: number): void {
    const u = new THREE.Vector3(b[0]! - a[0]!, b[1]! - a[1]!, b[2]! - a[2]!);
    const n = u.cross(new THREE.Vector3(c[0]! - a[0]!, c[1]! - a[1]!, c[2]! - a[2]!)).normalize();
    const uv = FINISH_UV[finish]!;
    for (const v of [a, b, c]) {
      this.p.push(v[0]!, v[1]!, v[2]!);
      this.n.push(n.x, n.y, n.z);
      this.t.push(uv[0], uv[1]);
      this.id.push(id);
    }
  }

  box(x: number, y: number, z: number, w: number, h: number, d: number, finish: string): void {
    const g = new THREE.BoxGeometry(w, h, d).translate(x, y, z).toNonIndexed();
    const p = g.getAttribute('position').array;
    for (let i = 0; i < p.length; i += 9) this.tri([p[i]!, p[i + 1]!, p[i + 2]!], [p[i + 3]!, p[i + 4]!, p[i + 5]!], [p[i + 6]!, p[i + 7]!, p[i + 8]!], finish, PANEL.body);
    g.dispose();
  }

  geometry(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.t, 2));
    g.setAttribute('lamp', new THREE.Float32BufferAttribute(new Float32Array(this.id.length * 4), 4));
    g.setAttribute('aPanel', new THREE.BufferAttribute(new Uint8Array(this.id), 1));
    g.computeBoundingBox();
    g.computeBoundingSphere();
    return g;
  }
}

/** How far a tub's walls lean in on their way down (a share of the lid's half sizes), and the lids' and bumpers' sheet (m). */
const TUB_LEAN = 0.08;
const SHEET = 0.012;

/** What a loose panel of the body `paint` (with its `aPanel`) lets one see, or null for a car with no panels. */
export function panelInsides(paint: THREE.BufferGeometry, lines: PanelLines | null, model: CarModel | null = null): THREE.BufferGeometry | null {
  const ids = paint.getAttribute('aPanel') as THREE.BufferAttribute | undefined;
  if (!lines || !ids) return null;
  const p = paint.getAttribute('position').array;
  const n = paint.getAttribute('normal').array;
  const out = new Inside();
  for (const [id, lid, deep] of [[PANEL.bonnet, lines.bonnet, 0.24], [PANEL.boot, lines.boot, 0.36]] as const) {
    if (!lid) continue;
    const tris: number[] = [];
    const box = new THREE.Box3();
    const v = new THREE.Vector3();
    for (let i = 0; i < ids.count; i += 3) {
      if (ids.getX(i) !== id) continue;
      tris.push(i);
      for (let k = i; k < i + 3; k++) box.expandByPoint(v.fromArray(p as unknown as number[], k * 3));
    }
    if (!tris.length) continue;
    const c = box.getCenter(new THREE.Vector3());
    const floor = Math.min(...lid.edge.map((e) => e[1])) - (deep - 0.1);
    const at = (k: number): number[] => [p[k * 3]!, p[k * 3 + 1]!, p[k * 3 + 2]!];
    // The sheet's inside, turned to face down, a little under the skin.
    const under = (k: number): number[] => at(k).map((x, j) => x - n[k * 3 + j]! * SHEET);
    const low = (q: readonly number[]): number[] => [c.x + (q[0]! - c.x) * (1 - TUB_LEAN), Math.min(q[1]! - 0.03, floor), c.z + (q[2]! - c.z) * (1 - TUB_LEAN)];
    const edges = new Map<string, [number[], number[]] | null>();
    const key = (q: readonly number[]): string => q.map((x) => Math.round(x * 500)).join();
    for (const i of tris) {
      out.tri(under(i), under(i + 2), under(i + 1), 'cloth', id);
      const q = [at(i), at(i + 1), at(i + 2)];
      out.tri(low(q[0]!), low(q[1]!), low(q[2]!), id === PANEL.boot ? 'carpet' : 'plastic', PANEL.body);
      for (let e = 0; e < 3; e++) {
        const [a, b] = [q[e]!, q[(e + 1) % 3]!];
        const [ka, kb] = [key(a), key(b)];
        const [there, back] = [`${ka}|${kb}`, `${kb}|${ka}`];
        if (edges.get(back)) edges.set(back, null);
        else edges.set(there, [a, b]);
      }
    }
    // The tub's walls, down from the lid's outline and facing in.
    for (const e of edges.values()) {
      if (!e) continue;
      const [a, b] = e.map((q) => [q[0]!, q[1]! - 0.01, q[2]!]) as [number[], number[]];
      const [la, lb] = [low(a), low(b)];
      out.tri(a, b, lb, 'cloth', PANEL.body);
      out.tri(a, lb, la, 'cloth', PANEL.body);
    }
    if (id === PANEL.bonnet) engine(out, box, floor);
  }
  for (const [id, end] of [[PANEL.front, 1], [PANEL.rear, -1]] as const) bumperBack(out, p, ids, id, end);
  if (shedsDoors(model)) {
    // A door's edges and its inside go with it; the frame it leaves stays.
    for (const [id, side] of [[PANEL.doorL, 1], [PANEL.doorR, -1]] as const) {
      const kit = doorKit(model, 0, side);
      if (!kit) continue;
      for (const [g, to, finish] of [[kit.rim, id, 'plastic'], [kit.frame, PANEL.body, 'cloth']] as const) {
        const q = g.getAttribute('position').array;
        for (let i = 0; i < q.length; i += 9) out.tri([q[i]!, q[i + 1]!, q[i + 2]!], [q[i + 3]!, q[i + 4]!, q[i + 5]!], [q[i + 6]!, q[i + 7]!, q[i + 8]!], finish, to);
      }
    }
  }
  return out.p.length ? out.geometry() : null;
}

/** A plain engine in the bay `box` (the bonnet's bounds) over `floor`: its cover, the battery, the filter, the coolant, the slam panel. */
function engine(out: Inside, box: THREE.Box3, floor: number): void {
  const w = box.max.x - box.min.x;
  const d = box.max.z - box.min.z;
  const z = (box.max.z + box.min.z) / 2;
  const h = Math.max(0.1, box.min.y - 0.02 - floor);
  // The block, its ribbed cover and the heads' edges either side of it.
  out.box(0, floor + h * 0.42, z, w * 0.42, h * 0.84, d * 0.5, 'casting');
  out.box(0, floor + h * 0.9, z, w * 0.27, h * 0.14, d * 0.42, 'plastic');
  for (const s of [-0.08, 0, 0.08]) out.box(s * w, floor + h * 0.98, z, 0.03, 0.02, d * 0.36, 'casting');
  // The battery with its red lead, the air filter and its duct to the block, the bottles.
  out.box(w * 0.33, floor + h * 0.45, z - d * 0.12, w * 0.16, h * 0.9, d * 0.24, 'cloth');
  out.box(w * 0.33, floor + h * 0.92, z - d * 0.12, w * 0.12, 0.025, d * 0.05, 'red');
  out.box(w * 0.2, floor + h * 0.9, z - d * 0.12, w * 0.14, 0.025, 0.025, 'red');
  out.box(-w * 0.34, floor + h * 0.42, z + d * 0.1, w * 0.16, h * 0.84, d * 0.3, 'cloth');
  out.box(-w * 0.22, floor + h * 0.82, z + d * 0.1, w * 0.12, 0.07, 0.07, 'plastic');
  out.box(-w * 0.33, floor + h * 0.45, z - d * 0.24, w * 0.12, h * 0.8, d * 0.14, 'white');
  // The hoses to the radiator, the radiator and the panel over it.
  for (const s of [-1, 1]) out.box(s * w * 0.14, floor + h * (0.8 - 0.1 * s), z + d * 0.32, 0.05, 0.05, d * 0.16, 'rubber');
  out.box(0, floor + h * 0.84, z + d * 0.42, w * 0.84, 0.05, 0.06, 'casting');
  out.box(0, floor + h * 0.45, z + d * 0.4, w * 0.7, h * 0.72, 0.05, 'mesh');
}

/** Behind bumper `id`: its inside, moving with it, the dark nose or tail it covers and the crash beam across that. */
function bumperBack(out: Inside, p: ArrayLike<number>, ids: THREE.BufferAttribute, id: number, end: 1 | -1): void {
  const box = new THREE.Box3();
  const v = new THREE.Vector3();
  const tris: number[] = [];
  for (let i = 0; i < ids.count; i += 3) {
    if (ids.getX(i) !== id) continue;
    tris.push(i);
    for (let k = i; k < i + 3; k++) box.expandByPoint(v.fromArray(p as unknown as number[], k * 3));
  }
  if (!tris.length) return;
  const wide = box.max.x;
  const pull = (k: number, by: number): number[] => [p[k * 3]! * (1 - by / wide), p[k * 3 + 1]!, p[k * 3 + 2]! - end * by];
  for (const i of tris) {
    out.tri(pull(i, SHEET), pull(i + 2, SHEET), pull(i + 1, SHEET), 'plastic', id);
    out.tri(pull(i, 0.11), pull(i + 1, 0.11), pull(i + 2, 0.11), 'plastic', PANEL.body);
  }
  const tip = end > 0 ? box.max.z : box.min.z;
  const y = box.min.y + (box.max.y - box.min.y) * 0.55;
  out.box(0, y, tip - end * 0.13, wide * 1.3, 0.11, 0.07, 'satin');
  for (const s of [-1, 1]) out.box(s * wide * 0.5, y, tip - end * 0.22, 0.09, 0.09, 0.18, 'under');
}
