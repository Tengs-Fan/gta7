// The Warm Windhover, the counter in Kestrel Lodge's hall where whoever hikes up is given hot chocolate and espresso.
// (Windhover is an old name for the kestrel; the house's mark is one perched on a striped mug.)
//
// Its front is a mountain range in relief, three ridges cut plank by plank from stained timber with a copper sun rising
// between them. On the live-edge slab stand, from the viewer's right: a pot-bellied copper urn, a mill with a flywheel, a
// column espresso machine under a brass falcon, a tray of mugs, plates and a case of buns. Behind are lit shelves, a
// hammered copper splashback and the chalk menu.
//
// Metres in the hall's plan, y up from LODGE.y: the wall is at x -5, the hall towards +x, the viewer's left +z. All of it
// keeps inside BAR's plan, and out of the bartender's x -4.20..-3.23, z +-0.65 at any height. South of them, where people
// come from, nothing on the slab passes 1.44 m, so that their head and shoulders show over it.
//
// Three draws share one 1024 px sheet. The lamps are baked: aGlow is how much of their light a vertex takes.

import * as THREE from 'three';
import { localX, localZ, toWorld } from '../../world/frame';
import { LODGE } from '../../world/country/kestrelRoute';
import { HALL } from '../../world/country/kestrelVenues';
import { patchBuildingFog } from '../city/facadeShader';
import { GeoBuilder, scaleRgb, type RGB } from '../geo';
import type { CountryView } from './index';
import { CELL, SIZE, jam, paintCounter, type Cell } from './kestrelCounterArt';
import { face, type V } from './parts';

type P2 = readonly [number, number];
/** A builder, and the smooth normals of its round things by vertex (GeoBuilder's own are flat). */
interface Part { readonly g: GeoBuilder; readonly round: Map<number, V> }
/** Timber and pictures; copper, brass, iron and steel; enamel, food and lamps. */
interface Kit { readonly wood: Part; readonly metal: Part; readonly ware: Part }
/** A material on the sheet: `long` m of it along the grain, `tall` m across, in so many strips to choose from. */
interface Skin { readonly cell: Cell; readonly long: number; readonly tall: number; readonly strips: number }
/** A ring of a turned shape: its radius, how far along the axis, and the colour of what leads up to it. */
type Ring = readonly [r: number, h: number, color?: RGB];
interface Corner { readonly p: V; readonly n: V; readonly uv: P2 }

const TAU = Math.PI * 2;
const WOOD: Skin = { cell: CELL.wood, long: 6.2, tall: 0.3, strips: 4 };
const HAMMERED: Skin = { cell: CELL.copper, long: 0.8, tall: 0.6, strips: 1 };
const PLAIN: Skin = { cell: CELL.white, long: 1, tall: 1, strips: 1 };

const WHITE: RGB = [1, 1, 1];
const HONEY: RGB = [1.15, 0.9, 0.62];
const CEDAR: RGB = [0.78, 0.42, 0.22];
const WALNUT: RGB = [0.34, 0.2, 0.12];
const SPRUCE: RGB = [0.1, 0.3, 0.23];
const LAKE: RGB = [0.3, 0.5, 0.6];
const BIRCH: RGB = [1.5, 1.42, 1.25];
const IRON: RGB = [0.035, 0.036, 0.04];
const BRASS: RGB = [0.72, 0.44, 0.15];
const COPPER: RGB = [0.66, 0.28, 0.13];
const STEEL: RGB = [0.62, 0.63, 0.62];
const CREAM: RGB = [0.86, 0.76, 0.56];
const PINE: RGB = [0.025, 0.14, 0.1];
const RUST: RGB = [0.5, 0.11, 0.04];
const MUSTARD: RGB = [0.72, 0.42, 0.07];
const NAVY: RGB = [0.02, 0.035, 0.06];
const COCOA: RGB = [0.13, 0.05, 0.022];
const COFFEE: RGB = [0.07, 0.028, 0.012];
const MILK: RGB = [0.9, 0.82, 0.68];
const LAMP: RGB = [1, 0.74, 0.4];

const UP: V = [0, 1, 0];
const EAST: V = [1, 0, 0];
const SIDES = [-1, 1] as const;
const FLOOR = 0.022;
/** The top of the slab, of the back bar, and of the two shelves over it. */
const TOP = 1.13;
const BACK_TOP = 0.97;
const SHELVES = [1.435, 1.865] as const;
const CAP = 2.31;
/** The foot of each thing on the slab, in the plan. */
const URN = { x: -2.86, z: -2.66 } as const;
const MILL = { x: -2.88, z: -2.08 } as const;
const MACHINE = { x: -2.86, z: -1.36 } as const;
const JUG = { x: -2.946, z: -1.036 } as const;
const PLATES = { x: -2.86, z: 0.74 } as const;
const JAR = { x: -3.02, z: 0.42 } as const;
const CASE = { x0: -3.08, x1: -2.64, z0: 1.06, z1: 2.22 } as const;
/** The machine's two groups: the way each points, radians from +x towards +z, and how far out its cup stands. */
const GROUPS = [-0.9, 0.9] as const;
const CUP_OUT = 0.215;

/** The surfaces of the hot drinks, for steam: the plan's x and z, y above LODGE.y. The tray's two, the urn's, two espressos. */
export const COUNTER_STEAM: readonly V[] = [
  [-2.74, 1.223, 0.13],
  [-2.72, 1.223, -0.14],
  [URN.x + CUP_OUT, 1.208, URN.z],
  ...GROUPS.map((a): V => [MACHINE.x + Math.cos(a) * CUP_OUT, 1.206, MACHINE.z + Math.sin(a) * CUP_OUT]),
];

const PENDANTS: ReadonlyArray<readonly [z: number, y: number]> = [[-2.5, 2.2], [-1.75, 2.28], [-0.98, 2.22], [0.98, 2.26], [1.75, 2.2], [2.5, 2.27]];
const PENDANT_X = -2.72;

// ---------------------------------------------------------------------------
// The kit

const sub = (a: V, b: V): V => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a: V, b: V): V => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const size = (a: V): number => Math.hypot(a[0], a[1], a[2]);
const unit = (a: V): V => {
  const l = size(a) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
/** p, and so much of a and of b from it. */
const go = (p: V, a: V, k: number, b: V = UP, m = 0): V => [p[0] + a[0] * k + b[0] * m, p[1] + a[1] * k + b[1] * m, p[2] + a[2] * k + b[2] * m];
const round = (angle: number): V => [Math.cos(angle), 0, Math.sin(angle)];
/** A number from 0 to 1 of a place's own, so that no two neighbours match. */
const own = (p: V): number => Math.abs(p[0] * 7.31 + p[1] * 3.17 + p[2] * 5.73) % 1;

/** The place in the texture s across a cell and t up it, a hair inside so that no neighbour bleeds in. */
const uvAt = ([x, y, w, h]: Cell, s: number, t: number): P2 => [(x + 1.5 + s * (w - 3)) / SIZE, 1 - (y + h - 1.5 - t * (h - 3)) / SIZE];
const WHITE_AT = uvAt(CELL.white, 0.5, 0.5);
const PLAIN_TRI = [...WHITE_AT, ...WHITE_AT, ...WHITE_AT];

/** Where on a skin a point s along and t across a face lies, the face `len` by `tall` m and with a place of its `own`. */
function skinAt(skin: Skin, mine: number, s: number, t: number, len: number, tall: number): P2 {
  const [span, rise] = [Math.min(1, len / skin.long), Math.min(1, tall / skin.tall)];
  const strip = Math.floor(mine * 97) % skin.strips;
  return uvAt(skin.cell, mine * (1 - span) + s * span, (strip + ((mine * 13) % 1) * (1 - rise) + t * rise) / skin.strips);
}

/** A sawn board (or a bar) between two corners, its grain along its longest side; `skip` leaves out faces (x X y Y z Z). */
function board({ g }: Part, a: V, b: V, color: RGB, skip = '', { skin = WOOD, step = 0.8, glow = 0 }: { skin?: Skin; step?: number; glow?: number } = {}): void {
  const d = sub(b, a);
  const long = d.indexOf(Math.max(...d));
  const mine = own(a);
  g.seed = glow;
  for (const axis of [0, 1, 2]) for (const end of [0, 1]) {
    if (skip.includes('xXyYzZ'[axis * 2 + end])) continue;
    const grain = axis === long ? (long + 1) % 3 : long;
    const across = 3 - axis - grain;
    const n = grain === long ? Math.max(1, Math.round(d[long] / step)) : 1;
    const toward: [number, number, number] = [0, 0, 0];
    toward[axis] = end ? 1 : -1;
    const at = (s: number, t: number): V => {
      const p: [number, number, number] = [0, 0, 0];
      p[axis] = end ? b[axis] : a[axis];
      p[grain] = a[grain] + d[grain] * s;
      p[across] = a[across] + d[across] * t;
      return p;
    };
    const uv = (s: number, t: number) => skinAt(skin, mine, s, t, axis === long ? 0.05 : d[long], d[across]);
    // (Cut along its length: the baked light needs the vertices.)
    for (let k = 0; k < n; k++) {
      const [p, q] = [k / n, (k + 1) / n];
      face(g, at(p, 0), at(q, 0), at(q, 1), at(p, 1), toward, axis === long ? scaleRgb(color, 0.75) : color, [...uv(p, 0), ...uv(q, 0), ...uv(q, 1), ...uv(p, 1)]);
    }
  }
  g.seed = 0;
}

/** A quad (or a triangle) with a normal of its own at every corner. */
function smooth({ g, round: normals }: Part, c: readonly Corner[], color: RGB): void {
  c.forEach(({ n }, i) => normals.set(g.vertexCount + i, n));
  const uv = c.flatMap((q) => q.uv);
  if (c.length === 4) g.quad(...c[0].p, ...c[1].p, ...c[2].p, ...c[3].p, uv, color);
  else g.tri(...c[0].p, ...c[1].p, ...c[2].p, uv, color);
}

/**
 * Rings about `axis` from `o`, `n` sided, rounded along the profile but where it turns sharply. A profile runs up the
 * outside and, for a vessel, down again inside. A `disc` lies on it seen from its end; a `label` runs round its `arc`
 * (about UP, a quarter turn is +x and a half -z, so it reads from the hall).
 */
function turned(part: Part, o: V, axis: V, rings: readonly Ring[], n: number, color: RGB, { skin = PLAIN, disc, label, arc = [0, TAU], glow = 0 }: { skin?: Skin; disc?: Cell; label?: Cell; arc?: P2; glow?: number } = {}): void {
  const s = unit(cross(Math.abs(axis[1]) > 0.9 ? EAST : UP, axis));
  const t = cross(axis, s);
  const widest = Math.max(...rings.map((q) => q[0]));
  const along = [0];
  const out = rings.slice(1).map((q, k): P2 => {
    const [dr, dh] = [q[0] - rings[k][0], q[1] - rings[k][1]];
    const l = Math.hypot(dr, dh) || 1;
    along.push(along[k] + l);
    return [dh / l, -dr / l];
  });
  const total = along[rings.length - 1];
  const bend = (k: number, next: number): P2 => {
    const a = out[k];
    const b = out[Math.max(0, Math.min(out.length - 1, next))];
    if (a[0] * b[0] + a[1] * b[1] < 0.55) return a;
    const l = Math.hypot(a[0] + b[0], a[1] + b[1]);
    return [(a[0] + b[0]) / l, (a[1] + b[1]) / l];
  };
  const mine = own(o);
  part.g.seed = glow;
  for (let k = 0; k + 1 < rings.length; k++) {
    const normals = [bend(k, k - 1), bend(k, k + 1)];
    const at = (j: number, up: 0 | 1): Corner => {
      const a = arc[0] + ((arc[1] - arc[0]) * j) / n;
      const [c, d] = [Math.cos(a), Math.sin(a)];
      const e: V = [s[0] * c + t[0] * d, s[1] * c + t[1] * d, s[2] * c + t[2] * d];
      const [r, h] = rings[k + up];
      const v = along[k + up] / total;
      // Out and back round it, so that a pattern meets itself.
      const lap = Math.abs((2 * j) / n - 1);
      const uv = disc ? uvAt(disc, 0.5 + (0.5 * c * r) / widest, 0.5 + (0.5 * d * r) / widest)
        : label ? uvAt(label, j / n, v)
        : skin === WOOD ? skinAt(skin, mine, v, lap, total, 1) : skinAt(skin, mine, lap, v, 1, 1);
      return { p: go(o, e, r, axis, h), n: go([0, 0, 0], e, normals[up][0], axis, normals[up][1]), uv };
    };
    for (let j = 0; j < n; j++) {
      const c = [at(j, 0), at(j + 1, 0), at(j + 1, 1), at(j, 1)];
      const [low, high] = [rings[k][0] < 1e-5, rings[k + 1][0] < 1e-5];
      smooth(part, low ? [c[0], c[2], c[3]] : high ? c.slice(0, 3) : c, rings[k + 1][2] ?? color);
    }
  }
  part.g.seed = 0;
}

/** A tube of radius `r` along a path that lies in one plane; its ends are open. */
function tube(part: Part, path: readonly V[], r: number, n: number, color: RGB): void {
  const last = path.length - 1;
  const run = sub(path[last], path[0]);
  const bow = last > 1 ? cross(sub(path[1], path[0]), sub(path[2], path[1])) : UP;
  const side = last > 1 && size(bow) > 1e-7 ? unit(bow) : unit(cross(run, Math.abs(unit(run)[1]) > 0.9 ? EAST : UP));
  const at = (k: number, j: number): Corner => {
    const d = unit(sub(path[Math.min(last, k + 1)], path[Math.max(0, k - 1)]));
    const s = unit(cross(side, d));
    const a = (j / n) * TAU;
    const e = go([0, 0, 0], s, Math.cos(a), cross(d, s), Math.sin(a));
    return { p: go(path[k], e, r), n: e, uv: WHITE_AT };
  };
  for (let k = 0; k < last; k++) for (let j = 0; j < n; j++) smooth(part, [at(k, j), at(k, j + 1), at(k + 1, j + 1), at(k + 1, j)], color);
}

function flat({ g }: Part, a: V, b: V, c: V, toward: V, color: RGB): void {
  const n = cross(sub(b, a), sub(c, a));
  if (n[0] * toward[0] + n[1] * toward[1] + n[2] * toward[2] >= 0) g.tri(...a, ...b, ...c, PLAIN_TRI, color);
  else g.tri(...a, ...c, ...b, PLAIN_TRI, color);
}

/** A thin plate whose whole outline can be seen from its first point, its back `deep` behind it. */
function plate(part: Part, pts: readonly V[], deep: V, color: RGB): void {
  const back = pts.map((p) => go(p, deep, 1));
  for (let i = 1; i + 1 < pts.length; i++) {
    flat(part, pts[0], pts[i], pts[i + 1], go([0, 0, 0], deep, -1), color);
    flat(part, back[0], back[i], back[i + 1], deep, color);
  }
  const middle = pts.reduce((sum, p) => go(sum, p, 1 / pts.length), [0, 0, 0] as V);
  pts.forEach((p, i) => {
    const j = (i + 1) % pts.length;
    face(part.g, p, pts[j], back[j], back[i], sub(go(p, sub(pts[j], p), 0.5), middle), color, [...PLAIN_TRI, ...WHITE_AT]);
  });
}

/** A cell facing the hall between two z (the viewer's left first), its head leaning back; `backed`, it has a wooden back. */
function picture({ wood: { g } }: Kit, cell: Cell, left: number, right: number, y0: number, y1: number, x: number, glow = 0, lean = 0, backed = false): void {
  const [[l, b], [r, t]] = [uvAt(cell, 0, 0), uvAt(cell, 1, 1)];
  g.seed = glow;
  g.quad(x, y0, left, x, y0, right, x - lean, y1, right, x - lean, y1, left, [l, b, r, b, r, t, l, t], WHITE);
  g.seed = 0;
  if (backed) g.quad(x - 0.006, y0, right, x - 0.006, y0, left, x - lean - 0.006, y1, left, x - lean - 0.006, y1, right, [...PLAIN_TRI, ...WHITE_AT], WALNUT);
}

// ---------------------------------------------------------------------------
// The counter's front and its slab

/** The front's planks: where the i-th begins, from the viewer's left, and the ridges they are cut to, farthest first. */
const PLANKS = 40;
const PLANK = 0.148;
const plankAt = (i: number): number => (PLANKS / 2 - i) * PLANK;
const RIDGES: ReadonlyArray<{ readonly x: number; readonly low: number; readonly fall: number; readonly color: RGB; readonly peaks: readonly P2[] }> = [
  { x: -2.628, low: 0.44, fall: 0.062, color: LAKE, peaks: [[4, 0.99], [11, 0.86], [29, 0.92], [35, 1]] },
  { x: -2.6, low: 0.4, fall: 0.07, color: SPRUCE, peaks: [[1, 0.66], [14, 0.62], [26, 0.56], [32, 0.7], [39, 0.6]] },
  { x: -2.582, low: 0.2, fall: 0.05, color: WALNUT, peaks: [[8, 0.42], [17, 0.32], [28, 0.38], [37, 0.45]] },
];
const SUN_Y = 0.64;

function front(kit: Kit): void {
  const { wood, metal } = kit;
  // The sky: four boards of honey-coloured pine behind it all.
  for (let i = 0; i < 4; i++) board(wood, [-2.66, 0.13 + i * 0.235, -2.98], [-2.64, 0.365 + i * 0.235, 2.98], scaleRgb(HONEY, 0.9 + (i % 2) * 0.12), 'xyYzZ', { step: 0.75 });
  board(wood, [-3.16, FLOOR, -2.98], [-3.14, 1.07, 2.98], CEDAR, 'XyYzZ');
  for (const s of SIDES) board(wood, [-3.17, FLOOR, s * 2.97 - 0.03], [-2.57, 1.07, s * 2.97 + 0.03], WALNUT, 'yY');
  board(metal, [-2.66, FLOOR, -2.94], [-2.57, 0.13, 2.94], IRON, 'xyzZ', { skin: PLAIN });

  for (const { x, low, fall, color, peaks } of RIDGES) {
    const height = (i: number) => Math.max(low, ...peaks.map(([at, h]) => h - fall * Math.abs(i - at)));
    for (let i = 0; i < PLANKS; i++) {
      const [z0, z1, h0, h1] = [plankAt(i), plankAt(i + 1), height(i), height(i + 1)];
      const mine = own([x, 0, z0]);
      const stain = scaleRgb(color, 0.82 + 0.36 * mine);
      const uv = (y: number, t: number) => skinAt(WOOD, mine, y - 0.13, t, 1, 1);
      face(wood.g, [x, 0.13, z0], [x, 0.13, z1], [x, h1, z1], [x, h0, z0], EAST, stain, [...uv(0.13, 0), ...uv(0.13, 1), ...uv(h1, 1), ...uv(h0, 0)]);
      face(wood.g, [x, h0, z0], [x, h1, z1], [x - 0.018, h1, z1], [x - 0.018, h0, z0], UP, scaleRgb(stain, 1.5), [...uv(0.13, 0), ...uv(0.2, 0), ...uv(0.2, 0.2), ...uv(0.13, 0.2)]);
    }
    // Birch for the snow on the farthest.
    if (color === LAKE) for (const [i, h] of peaks) for (const s of SIDES) {
      flat(wood, [x + 0.004, h, plankAt(i)], [x + 0.004, h - fall, plankAt(i + s)], [x + 0.004, h - 0.1, plankAt(i)], EAST, BIRCH);
    }
  }

  // The sun: rays inlaid in the sky, and a copper disc with the house's mark.
  for (let k = 0; k < 9; k++) {
    const a = ((12 + k * 19.5) * Math.PI) / 180;
    const reach = Math.min(1.25, (1.055 - SUN_Y) / Math.sin(a));
    const at = (r: number, w: number): V => [-2.636, SUN_Y + Math.sin(a) * r + Math.cos(a) * w, Math.cos(a) * r - Math.sin(a) * w];
    face(metal.g, at(0.32, -0.006), at(reach, -0.018), at(reach, 0.018), at(0.32, 0.006), EAST, COPPER, [...PLAIN_TRI, ...WHITE_AT]);
  }
  turned(metal, [-2.64, SUN_Y, 0], EAST, [[0.3, 0], [0.3, 0.022], [0.285, 0.031], [0.24, 0.031], [0.232, 0.024]], 24, WHITE, { skin: HAMMERED });
  turned(wood, [-2.64, SUN_Y, 0], EAST, [[0.234, 0.026], [0, 0.026]], 24, WHITE, { disc: CELL.badge, glow: 0.35 });

  // A copper rail for tired boots.
  tube(metal, Array.from({ length: 9 }, (_, i): V => [-2.536, 0.18, -2.94 + i * 0.735]), 0.018, 6, COPPER);
  for (let i = 0; i < 5; i++) tube(metal, [[-2.6, 0.18, -2.6 + i * 1.3], [-2.536, 0.18, -2.6 + i * 1.3]], 0.01, 5, BRASS);
}

function slab({ wood: { g } }: Kit): void {
  const n = 16;
  const at = (i: number): number => 3 - (6 * i) / n;
  // (The tree's own edge.)
  const edge = (i: number): number => -2.516 - 0.011 * (1 + Math.sin(i * 1.9));
  const uv = (x: number, i: number) => uvAt(CELL.slab, i / n, (-2.5 - x) / 0.7);
  for (let i = 0; i < n; i++) {
    const [z0, z1, e0, e1] = [at(i), at(i + 1), edge(i), edge(i + 1)];
    for (const [a0, a1, b0, b1] of [[-3.2, -3.2, -2.85, -2.85], [-2.85, -2.85, e0 - 0.014, e1 - 0.014]] as const) {
      face(g, [a0, TOP, z0], [a1, TOP, z1], [b1, TOP, z1], [b0, TOP, z0], UP, WHITE, [...uv(a0, i), ...uv(a1, i + 1), ...uv(b1, i + 1), ...uv(b0, i)]);
    }
    const bark = [...skinAt(WOOD, 0.3, i / n, 0, 6, 0.06), ...skinAt(WOOD, 0.3, (i + 1) / n, 0, 6, 0.06), ...skinAt(WOOD, 0.3, (i + 1) / n, 1, 6, 0.06), ...skinAt(WOOD, 0.3, i / n, 1, 6, 0.06)];
    face(g, [e0, 1.112, z0], [e1, 1.112, z1], [e1 - 0.014, TOP, z1], [e0 - 0.014, TOP, z0], [1, 1, 0], CEDAR, bark);
    face(g, [e0 - 0.03, 1.07, z0], [e1 - 0.03, 1.07, z1], [e1, 1.112, z1], [e0, 1.112, z0], EAST, WALNUT, bark);
  }
  const plain = [...PLAIN_TRI, ...WHITE_AT];
  face(g, [-3.2, 1.07, -3], [-2.56, 1.07, -3], [-2.56, 1.07, 3], [-3.2, 1.07, 3], [0, -1, 0], WALNUT, plain);
  face(g, [-3.2, 1.07, -3], [-3.2, 1.07, 3], [-3.2, TOP, 3], [-3.2, TOP, -3], [-1, 0, 0], WALNUT, plain);
  for (const s of SIDES) face(g, [-3.2, 1.07, s * 3], [-2.55, 1.07, s * 3], [-2.53, TOP, s * 3], [-3.2, TOP, s * 3], [0, 0, s], WALNUT, plain);
}

// ---------------------------------------------------------------------------
// What stands on the slab

/** A handle in the upright plane at `turn`: how far out of the axis it is, and how high, along it. */
function handle(part: Part, o: V, turn: number, path: readonly P2[], r: number, n: number, color: RGB): void {
  tube(part, path.map(([d, h]) => go(o, round(turn), d, UP, h)), r, n, color);
}

/** An enamel mug, striped and dark at the lip as chipped ones are; with a `drink` in it, a finer one. */
function mug({ ware }: Kit, o: V, turn: number, stripe: RGB, drink?: RGB): void {
  const body: Ring[] = drink
    ? [[0.034, 0], [0.041, 0.008], [0.042, 0.034], [0.042, 0.046, stripe], [0.042, 0.053], [0.042, 0.065, stripe]]
    : [[0.04, 0], [0.042, 0.034], [0.042, 0.056, stripe]];
  const inside: Ring[] = drink ? [[0.037, 0.078], [0, 0.078, drink]] : [[0, 0.03, scaleRgb(CREAM, 0.4)]];
  turned(ware, o, UP, [...body, [0.042, 0.086], [0.044, 0.092, NAVY], [0.038, 0.09, NAVY], ...inside], drink ? 12 : 8, CREAM);
  handle(ware, o, turn, drink ? [[0.041, 0.076], [0.064, 0.073], [0.071, 0.05], [0.062, 0.028], [0.041, 0.023]] : [[0.04, 0.076], [0.068, 0.068], [0.066, 0.032], [0.04, 0.024]], 0.005, drink ? 5 : 3, NAVY);
}

function cocoa(kit: Kit, o: V, turn: number, stripe: RGB): void {
  mug(kit, o, turn, stripe, COCOA);
  for (let k = 0; k < 3; k++) turned(kit.ware, go(o, round(turn + 0.5 + k * 2.1), 0.017, UP, 0.073), unit([0.2 * (k - 1), 1, 0.15]), [[0.0105, 0], [0.0105, 0.016], [0, 0.017]], 6, MILK);
}

/** A small brass falcon alighting, its wings up, facing the hall. */
function falcon({ metal }: Kit, o: V): void {
  const lean = unit([0.25, 1, 0]);
  turned(metal, o, lean, [[0.012, 0], [0.03, 0.03], [0.034, 0.06], [0.024, 0.095], [0.022, 0.115], [0.026, 0.132], [0.016, 0.152], [0, 0.158]], 8, BRASS);
  turned(metal, go(o, lean, 0.132, EAST, 0.022), unit([0.9, -0.45, 0]), [[0.009, 0], [0, 0.024]], 5, IRON);
  const wing = [[0.02, 0.095, 0.018], [0, 0.15, 0.06], [-0.012, 0.205, 0.115], [-0.02, 0.222, 0.165], [-0.02, 0.18, 0.148], [-0.018, 0.165, 0.15], [-0.016, 0.135, 0.125], [-0.012, 0.12, 0.122], [-0.006, 0.08, 0.08], [0, 0.05, 0.025]] as const;
  for (const s of SIDES) plate(metal, wing.map(([x, y, z]): V => [o[0] + x, o[1] + y, o[2] + s * z]), [-0.008, 0, 0], BRASS);
  plate(metal, ([[-0.008, 0.04, -0.014], [-0.008, 0.04, 0.014], [-0.05, -0.012, 0.028], [-0.05, -0.012, -0.028]] as const).map((p) => go(o, p, 1)), [-0.006, 0.005, 0], BRASS);
}

/** A column machine as the old bars had: a copper boiler on a brass foot, two lever groups, a gauge, and the falcon on top. */
function machine(kit: Kit): void {
  const { wood, metal, ware } = kit;
  const o: V = [MACHINE.x, TOP, MACHINE.z];
  const n = 18;
  turned(metal, o, UP, [[0.27, 0], [0.275, 0.012], [0.275, 0.034], [0.262, 0.042], [0.25, 0.038, IRON], [0.12, 0.038, IRON], [0.1, 0.06], [0.09, 0.12], [0.125, 0.17], [0.15, 0.2]], n, BRASS);
  turned(metal, o, UP, [[0.15, 0.2], [0.166, 0.225], [0.166, 0.6], [0.16, 0.64], [0.135, 0.685], [0.09, 0.715], [0.05, 0.728]], n, WHITE, { skin: HAMMERED });
  for (const h of [0.232, 0.565]) turned(metal, o, UP, [[0.164, h], [0.173, h + 0.004], [0.173, h + 0.02], [0.164, h + 0.024]], n, BRASS);
  turned(metal, o, UP, [[0.052, 0.724], [0.056, 0.735], [0.03, 0.75], [0.014, 0.768]], 10, BRASS);
  falcon(kit, go(o, UP, 0.762));

  turned(metal, go(o, EAST, 0.158, UP, 0.46), EAST, [[0.03, 0], [0.05, 0.012], [0.05, 0.024], [0.041, 0.028]], 14, BRASS);
  turned(wood, go(o, EAST, 0.158, UP, 0.46), EAST, [[0.042, 0.024], [0, 0.024]], 14, WHITE, { disc: CELL.gauge, glow: 0.5 });
  turned(ware, o, UP, [[0.1695, 0.275], [0.1695, 0.341]], 6, WHITE, { label: CELL.espresso, arc: [Math.PI / 2 - 0.7, Math.PI / 2 + 0.7] });

  for (const a of GROUPS) {
    const out = round(a);
    const head = go(o, out, CUP_OUT, UP, 0.33);
    tube(metal, [go(o, out, 0.15, UP, 0.38), go(o, out, 0.2, UP, 0.38)], 0.022, 6, BRASS);
    turned(metal, head, UP, [[0, -0.03], [0.03, -0.03], [0.032, -0.006], [0.041, -0.004], [0.041, 0.014], [0.034, 0.018], [0.034, 0.075], [0.02, 0.095], [0, 0.1]], 9, STEEL);
    tube(metal, [go(head, UP, -0.028), go(head, UP, -0.055)], 0.007, 4, STEEL);
    turned(ware, go(head, out, 0.036, UP, -0.012), unit([out[0], -0.12, out[2]]), [[0.008, 0], [0.013, 0.02], [0.014, 0.1], [0.008, 0.125], [0, 0.128]], 6, WALNUT);
    handle(metal, o, a, [[CUP_OUT, 0.42], [0.235, 0.5], [0.27, 0.6]], 0.008, 5, BRASS);
    turned(ware, go(o, out, 0.27, UP, 0.6), UP, [[0, -0.015], [0.016, 0], [0.016, 0.02], [0, 0.034]], 7, RUST);
    const cup = go(o, out, CUP_OUT, UP, 0.038);
    turned(ware, cup, UP, [[0.018, 0], [0.029, 0.018], [0.032, 0.048], [0.027, 0.047], [0.026, 0.038], [0, 0.038, COFFEE]], 10, CREAM);
    handle(ware, cup, a - 1.1, [[0.03, 0.04], [0.048, 0.036], [0.045, 0.018], [0.028, 0.014]], 0.004, 3, CREAM);
  }

  // The steam wand's tip stands in the frothing jug.
  handle(metal, o, 1.83, [[0.15, 0.44], [0.25, 0.45], [0.31, 0.38], [0.33, 0.2], [0.335, 0.1]], 0.006, 5, STEEL);
  const jug: V = [JUG.x, TOP, JUG.z];
  turned(metal, jug, UP, [[0.044, 0], [0.05, 0.008], [0.05, 0.05], [0.037, 0.085], [0.042, 0.115], [0.038, 0.114], [0.034, 0.088], [0, 0.088, MILK]], 12, STEEL);
  handle(metal, jug, 1.1, [[0.04, 0.104], [0.074, 0.098], [0.08, 0.06], [0.049, 0.032]], 0.006, 4, STEEL);
  const spout = 1.1 + Math.PI;
  const [tip, throat] = [go(jug, round(spout), 0.064, UP, 0.123), go(jug, round(spout), 0.038, UP, 0.083)];
  for (const s of SIDES) flat(metal, go(jug, round(spout + s * 0.55), 0.042, UP, 0.115), tip, throat, round(spout + s * 0.9), STEEL);
}

/** A cast-iron mill on a walnut drawer, turned by a red flywheel. */
function mill({ wood, metal, ware }: Kit): void {
  const { x, z } = MILL;
  const o: V = [x, TOP, z];
  board(wood, [x - 0.1, TOP, z - 0.1], [x + 0.1, TOP + 0.13, z + 0.1], WALNUT, 'yY');
  board(wood, [x - 0.115, TOP + 0.13, z - 0.115], [x + 0.115, TOP + 0.147, z + 0.115], CEDAR, 'y');
  board(wood, [x + 0.1, TOP + 0.03, z - 0.07], [x + 0.108, TOP + 0.1, z + 0.07], CEDAR, 'x');
  turned(metal, [x + 0.108, TOP + 0.065, z], EAST, [[0.006, 0], [0.011, 0.012], [0, 0.018]], 6, BRASS);
  turned(metal, o, UP, [[0.085, 0.147], [0.07, 0.165], [0.05, 0.19], [0.055, 0.25], [0.06, 0.27], [0.045, 0.29]], 10, PINE);
  turned(metal, o, UP, [[0.04, 0.29], [0.075, 0.32], [0.112, 0.39], [0.117, 0.4], [0.108, 0.398], [0.09, 0.372]], 12, WHITE, { skin: HAMMERED });
  turned(ware, o, UP, [[0.094, 0.372], [0, 0.384]], 12, WHITE, { disc: CELL.beans });

  const [hub, R] = [[x + 0.15, TOP + 0.225, z] as V, 0.165];
  const spoke = (a: number, r: number): V => [hub[0], hub[1] + Math.sin(a) * r, hub[2] + Math.cos(a) * r];
  turned(metal, hub, EAST, [[R - 0.018, -0.009], [R, -0.011], [R, 0.011], [R - 0.018, 0.009], [R - 0.018, -0.009]], 18, RUST);
  for (let k = 0; k < 5; k++) {
    const a = 0.4 + (k * TAU) / 5;
    tube(metal, [spoke(a, 0.02), spoke(a + 0.22, 0.09), spoke(a + 0.1, R - 0.012)], 0.0065, 4, RUST);
  }
  turned(metal, hub, EAST, [[0.026, -0.015], [0.026, 0.015], [0.012, 0.022], [0, 0.024]], 8, BRASS);
  tube(metal, [[x + 0.04, hub[1], z], hub], 0.012, 6, IRON);
  turned(ware, spoke(0.95, R - 0.01), EAST, [[0.007, 0.005], [0.012, 0.02], [0.013, 0.06], [0, 0.068]], 6, WALNUT);
}

/** The chocolate's urn, pot-bellied and three-legged, with a mug under its tap. */
function urn(kit: Kit): void {
  const { metal, ware } = kit;
  const o: V = [URN.x, TOP, URN.z];
  turned(metal, o, UP, [[0.06, 0.075], [0.11, 0.1], [0.143, 0.16], [0.15, 0.25], [0.14, 0.34], [0.12, 0.4]], 16, WHITE, { skin: HAMMERED });
  turned(metal, o, UP, [[0.12, 0.4], [0.129, 0.408], [0.129, 0.426], [0.12, 0.432]], 16, BRASS);
  turned(metal, o, UP, [[0.12, 0.432], [0.1, 0.465], [0.05, 0.49], [0.018, 0.5]], 16, WHITE, { skin: HAMMERED });
  turned(metal, o, UP, [[0.018, 0.498], [0.012, 0.51], [0.022, 0.525], [0, 0.542]], 8, BRASS);
  for (let k = 0; k < 3; k++) handle(metal, o, 0.6 + (k * TAU) / 3, [[0.1, 0.12], [0.13, 0.05], [0.125, 0.004]], 0.012, 5, BRASS);
  for (const s of SIDES) handle(metal, o, (s * Math.PI) / 2, [[0.138, 0.32], [0.18, 0.332], [0.188, 0.28], [0.145, 0.25]], 0.008, 5, BRASS);
  handle(metal, o, 0, [[0.14, 0.17], [0.198, 0.17], [CUP_OUT, 0.155], [CUP_OUT, 0.128]], 0.011, 6, BRASS);
  turned(ware, go(o, EAST, 0.182, UP, 0.178), UP, [[0.006, 0], [0.006, 0.026], [0.018, 0.03], [0.018, 0.04], [0, 0.044]], 6, WALNUT);
  turned(ware, o, UP, [[0.1535, 0.218], [0.1535, 0.291]], 6, WHITE, { label: CELL.chocolat, arc: [Math.PI / 2 - 0.85, Math.PI / 2 + 0.85] });
  cocoa(kit, go(o, EAST, CUP_OUT), -1.2, MUSTARD);
}

function plates({ ware }: Kit, o: V, count: number, n: number): void {
  const rings: Ring[] = [];
  for (let i = 0; i < count; i++) rings.push([0.07, i * 0.013, RUST], [0.102, i * 0.013 + 0.011]);
  turned(ware, o, UP, [...rings, [0.07, count * 0.013 - 0.007, RUST], [0, count * 0.013 - 0.008]], n, CREAM);
}

/** Buns under an oak lid on brass posts, and summit cakes behind them: Mount Kestrel in chocolate, with snow on. */
function pastries(kit: Kit): void {
  const { wood, metal, ware } = kit;
  const { x0, x1, z0, z1 } = CASE;
  board(wood, [x0, TOP, z0], [x1, TOP + 0.025, z1], WALNUT, 'y');
  board(wood, [x0 + 0.02, TOP + 0.025, z0 + 0.03], [x0 + 0.21, TOP + 0.08, z1 - 0.03], CEDAR, 'xy');
  board(metal, [x1 - 0.21, TOP + 0.025, z0 + 0.05], [x1 - 0.02, TOP + 0.031, z1 - 0.05], WHITE, 'xy', { skin: HAMMERED });
  board(wood, [x0, 1.42, z0], [x1, 1.44, z1], HONEY);
  for (const x of [x0 + 0.02, x1 - 0.02]) for (const z of [z0 + 0.02, z1 - 0.02]) tube(metal, [[x, TOP + 0.025, z], [x, 1.42, z]], 0.008, 6, BRASS);
  tube(metal, [[x1 - 0.02, TOP + 0.085, z0 + 0.02], [x1 - 0.02, TOP + 0.085, z1 - 0.02]], 0.004, 4, BRASS);
  for (let i = 0; i < 5; i++) turned(ware, [x1 - 0.115, TOP + 0.031, z0 + 0.15 + i * 0.215], UP, [[0.046, 0], [0.06, 0.018], [0.052, 0.04], [0, 0.048]], 9, WHITE, { disc: CELL.bun });
  for (let i = 0; i < 6; i++) turned(ware, [x0 + 0.115, TOP + 0.08, z0 + 0.13 + i * 0.18], UP, [[0.05, 0], [0.046, 0.02], [0.021, 0.062], [0, 0.092, MILK]], 7, i % 2 ? COCOA : scaleRgb(COCOA, 1.7));
}

function onSlab(kit: Kit): void {
  const { wood, metal, ware } = kit;
  slab(kit);
  urn(kit);
  mill(kit);
  machine(kit);
  board(wood, [-2.87, TOP, -0.27], [-2.59, TOP + 0.015, 0.27], CEDAR, 'y');
  for (const s of SIDES) board(wood, [-2.87, TOP + 0.015, s * 0.26 - 0.01], [-2.59, TOP + 0.035, s * 0.26 + 0.01], WALNUT, 'y');
  COUNTER_STEAM.slice(0, 2).forEach(([x, , z], i) => cocoa(kit, [x, TOP + 0.015, z], i ? -0.9 : 0.9, i ? RUST : PINE));
  picture(kit, CELL.note, 0.54, 0.34, TOP, TOP + 0.141, -2.63, 0.2, 0.045, true);
  turned(ware, [JAR.x, TOP, JAR.z], UP, [[0.05, 0], [0.056, 0.01], [0.056, 0.11], [0.046, 0.125]], 12, WHITE, { skin: { ...PLAIN, cell: CELL.marsh } });
  turned(metal, [JAR.x, TOP, JAR.z], UP, [[0.05, 0.122], [0.05, 0.14], [0.012, 0.146], [0.012, 0.156], [0, 0.16]], 10, COPPER);
  plates(kit, [PLATES.x, TOP, PLATES.z], 7, 12);
  pastries(kit);
  picture(kit, CELL.slate, 2.81, 2.39, TOP, TOP + 0.216, -2.63, 0.2, 0.06, true);
}

// ---------------------------------------------------------------------------
// The back bar

function shelves(kit: Kit): void {
  const { wood, metal, ware } = kit;
  // Doors under a long oak top.
  board(wood, [-4.5, 0.1, -3.05], [-4.42, 0.93, 3.05], SPRUCE, 'xyY');
  for (let i = 0; i < 6; i++) {
    const z = -2.96 + i;
    board(wood, [-4.42, 0.16, z], [-4.402, 0.88, z + 0.92], scaleRgb(SPRUCE, 1.5), 'xy');
    turned(metal, [-4.402, 0.62, z + (i % 2 ? 0.08 : 0.84)], EAST, [[0.007, 0], [0.013, 0.012], [0, 0.02]], 5, BRASS);
  }
  board(wood, [-4.98, 0.93, -3.06], [-4.38, BACK_TOP, 3.06], HONEY, 'xy');
  for (let i = 0; i < 3; i++) for (let j = 0; j < 2; j++) {
    // (Clear of the lodge's batten along the wall, whose face is at -4.93.)
    board(metal, [-4.95, BACK_TOP + j * 0.48, -1.2 + i * 0.8], [-4.915,BACK_TOP + 0.48 + j * 0.48, -0.4 + i * 0.8], scaleRgb(WHITE, 0.86 + ((i + j) % 2) * 0.14), 'xyYzZ', { skin: HAMMERED });
  }

  for (const s of SIDES) {
    const [z0, z1] = s > 0 ? [1.22, 3.06] : [-3.06, -1.22];
    for (const z of [z0, z1 - 0.04]) board(wood, [-4.97, BACK_TOP, z], [-4.6, CAP - 0.04, z + 0.04], WALNUT, 'xyY', { step: 0.45 });
    const floors = [BACK_TOP, ...SHELVES, CAP];
    for (let k = 1; k < floors.length; k++) {
      const y = floors[k];
      const cap = y === CAP;
      board(wood, [-4.95, floors[k - 1], z0 + 0.04], [-4.92, y - 0.035, z1 - 0.04], SPRUCE, 'xyYzZ', { step: 0.45 });
      board(wood, [-4.96, y - 0.035, cap ? z0 - 0.02 : z0 + 0.04], [cap ? -4.56 : -4.61, y, cap ? Math.min(3.08, z1 + 0.02) : z1 - 0.04], cap ? WALNUT : HONEY, cap ? 'x' : 'xzZ', { step: 0.6 });
      // A strip of lamps behind the lip, over each bay.
      board(ware, [-4.655, y - 0.043, z0 + 0.1], [-4.64, y - 0.035, z1 - 0.1], LAMP, 'xYzZ', { skin: PLAIN, step: 2, glow: 1.7 });
      if (!cap) tube(metal, [[-4.625, y + 0.035, z0 + 0.04], [-4.625, y + 0.035, z1 - 0.04]], 0.005, 4, BRASS);
    }
  }

  const stripes = [RUST, PINE, MUSTARD, NAVY, RUST];
  stripes.forEach((stripe, i) => {
    mug(kit, [-4.76, SHELVES[0], 1.48 + i * 0.33], -1 - (i % 2) * 0.35, stripe);
    mug(kit, [-4.76, SHELVES[1], -2.8 + i * 0.33], -1 - (i % 2) * 0.35, stripes[4 - i]);
  });
  // Preserves in cloth caps on the left; beans and tins on the right.
  const fruit: readonly RGB[] = [[0.1, 0.03, 0.16], [0.06, 0.03, 0.09], [0.36, 0.4, 0.06], [0.55, 0.07, 0.03], [0.75, 0.3, 0.04], [0.3, 0.03, 0.08]];
  fruit.forEach((color, i) => {
    const o: V = [-4.75, SHELVES[1], 2.84 - i * 0.28];
    turned(ware, o, UP, [[0.036, 0], [0.043, 0.01], [0.043, 0.08], [0.036, 0.092]], 9, color);
    turned(ware, o, UP, [[0.053, 0.08], [0.043, 0.1], [0, 0.108]], 9, i % 2 ? CREAM : RUST);
    turned(ware, o, UP, [[0.0445, 0.014], [0.0445, 0.072]], 4, WHITE, { label: jam(i), arc: [Math.PI / 2 - 0.85, Math.PI / 2 + 0.85] });
  });
  for (let i = 0; i < 4; i++) {
    const o: V = [-4.76, SHELVES[0], -1.5 - i * 0.42];
    turned(ware, o, UP, [[0.062, 0], [0.068, 0.012], [0.068, 0.16], [0.058, 0.175]], 10, WHITE, { skin: { ...PLAIN, cell: i % 2 ? CELL.tin : CELL.beans } });
    turned(metal, o, UP, [[0.063, 0.17], [0.063, 0.195], [0.012, 0.203], [0, 0.222]], 10, COPPER);
  }
  // Open sacks of beans, their cloth seen from the front alone.
  for (const [z, k] of [[1.62, 1], [1.95, 0.88], [-1.62, 0.94]] as const) {
    const o: V = [-4.76, BACK_TOP, z];
    turned(wood, o, UP, [[0.11 * k, 0], [0.14 * k, 0.05 * k], [0.137 * k, 0.21 * k], [0.075 * k, 0.28 * k], [0.095 * k, 0.32 * k]], 7, WHITE, { label: CELL.sack, arc: [-0.15, Math.PI + 0.15] });
    turned(ware, o, UP, [[0.092 * k, 0.312 * k], [0, 0.33 * k]], 7, WHITE, { disc: CELL.beans });
  }
  plates(kit, [-4.72, BACK_TOP, 2.5], 5, 10);

  picture(kit, CELL.menu, 1.1, -1.1, 2, 3.075, -4.9, 0.42);
  for (const y of [1.94, 3.075]) board(wood, [-4.97, y, -1.16], [-4.865, y + 0.06, 1.16], WALNUT, 'x');
  for (const s of SIDES) board(wood, [-4.97, 2, s * 1.13 - 0.03], [-4.865, 3.075, s * 1.13 + 0.03], WALNUT, 'xyY');
}

// ---------------------------------------------------------------------------
// The frame over it, and its lamps

function canopy(kit: Kit): void {
  const { wood, metal, ware } = kit;
  // Peeled poles carry a beam, tied back to the wall; a low gate at either end keeps the aisle.
  for (const s of SIDES) {
    turned(wood, [-2.7, FLOOR, s * 3.1], UP, [[0.078, 0], [0.071, 0.5], [0.067, 1.2], [0.069, 1.95], [0.063, 2.72]], 9, HONEY, { skin: WOOD });
    board(wood, [-4.98, 2.74, s * 3.1 - 0.07], [-2.8, 2.9, s * 3.1 + 0.07], CEDAR, 'xX');
    const foot: V = [-2.7, 2.3, s * 3.07];
    const brace = sub([-2.7, 2.77, s * 2.66], foot);
    turned(wood, foot, unit(brace), [[0.034, 0], [0.034, size(brace)]], 6, HONEY, { skin: WOOD });
    const [z0, z1] = s > 0 ? [3, 3.024] : [-3.024, -3];
    for (let i = 0; i < 4; i++) board(wood, [-4.33 + i * 0.28, 0.12, z0], [-4.07 + i * 0.28, 0.93 + (i % 3 ? 0.04 : 0), z1], CEDAR, 'xXy');
    for (const y of [0.26, 0.74]) board(wood, [-4.36, y, s > 0 ? z1 : z0 - 0.02], [-3.2, y + 0.08, s > 0 ? z1 + 0.02 : z0], WALNUT, s > 0 ? 'xXz' : 'xXZ');
  }
  board(wood, [-2.8, 2.74, -3.18], [-2.6, 2.9, 3.18], CEDAR);
  board(wood, [-2.6, 2.78, -1.69], [-2.545, 3.27, 1.69], WALNUT);
  picture(kit, CELL.sign, 1.65, -1.65, 2.793, 3.257, -2.541, 0.6);

  for (const [z, y] of PENDANTS) {
    const o: V = [PENDANT_X, y, z];
    tube(metal, [go(o, UP, 0.16), [PENDANT_X, 2.745, z]], 0.004, 3, IRON);
    turned(ware, o, UP, [[0.13, 0, NAVY], [0.127, 0.008, NAVY], [0.112, 0.045], [0.05, 0.105], [0.026, 0.14]], 10, PINE);
    turned(ware, o, UP, [[0.028, 0.125], [0.108, 0.044], [0.128, 0]], 10, CREAM, { glow: 1 });
    turned(metal, o, UP, [[0.027, 0.136], [0.022, 0.166], [0, 0.17]], 8, BRASS);
    turned(ware, go(o, UP, 0.068), [0, -1, 0], [[0.012, 0], [0.034, 0.035], [0.024, 0.066], [0, 0.079]], 8, LAMP, { glow: 2.4 });
  }
  // Bare bulbs on a wire looped along the beam.
  for (let k = 0; k < 5; k++) {
    const at = (t: number): V => [-2.562, 2.71 - 0.48 * t * (1 - t), 2.9 - (k + t) * 1.16];
    tube(metal, [0, 0.2, 0.4, 0.6, 0.8, 1].map(at), 0.004, 3, IRON);
    for (let j = 0; j < 4; j++) turned(ware, at((j + 0.5) / 4), [0, -1, 0], [[0.008, 0], [0.021, 0.02], [0.014, 0.04], [0, 0.047]], 5, LAMP, { glow: 2.2 });
  }
}

// ---------------------------------------------------------------------------
// Light

/** The lamps in the plan, x, y, z and power: pendants, the wire, the hall's own, and the strips that wash the relief, the shelves and the menu. */
const LAMPS: ReadonlyArray<readonly [number, number, number, number]> = [
  ...PENDANTS.map(([z, y]) => [PENDANT_X, y - 0.03, z, 0.95] as const),
  ...[-2.32, -1.16, 0, 1.16, 2.32].map((z) => [-2.56, 2.6, z, 0.12] as const),
  ...[-2, 0, 2].map((z) => [-1.3, 2.5, z, 0.7] as const),
  ...Array.from({ length: 12 }, (_, i) => [-2.53, 1.05, -2.75 + i * 0.5, 0.045] as const),
  ...SIDES.flatMap((s) => [...SHELVES, CAP].flatMap((y) => [1.55, 2.14, 2.73].map((z) => [-4.64, y - 0.05, s * z, 0.07] as const))),
  ...SIDES.map((s) => [-4.45, 3, s * 0.55, 0.2] as const),
];

/** How much of its colour the shade leaves at a place in the plan: at the floor, under the slab's lip, in the aisle and deep in the shelves. */
function shade(x: number, y: number, z: number, up: number): number {
  const step = THREE.MathUtils.smoothstep;
  let k = 0.55 + 0.45 * step(y, 0, 0.5);
  if (x > -2.68 && y < 1.075) k *= 1 - 0.28 * step(y, 0.92, 1.07);
  if (x < -3.1 && y < 0.92) k *= 0.72;
  if (x < -4.55 && y > 0.95 && y < 2.28 && Math.abs(z) > 1.2) k *= 0.6 + 0.4 * step(x, -4.94, -4.62);
  return up < -0.5 ? k * 0.75 : k;
}

/** A part stood in the hall, with its smooth normals, its shade, and in aGlow its own light or the lamps' on it. */
function lit({ g, round: normals }: Part): THREE.BufferGeometry {
  g.stand(HALL);
  const geo = g.build();
  const [p, n, c, mine] = ['position', 'normal', 'color', 'aSeed'].map((name) => geo.getAttribute(name));
  for (const [i, [x, y, z]] of normals) n.setXYZ(i, HALL.cos * x + HALL.sin * z, y, HALL.cos * z - HALL.sin * x);
  const lamps = LAMPS.map(([x, y, z, power]) => ({ ...toWorld(HALL, x, z), y, power }));
  const glow = new Float32Array(p.count);
  for (let i = 0; i < p.count; i++) {
    const [x, y, z] = [p.getX(i), p.getY(i), p.getZ(i)];
    if (mine.getX(i) >= 1) {
      glow[i] = mine.getX(i);
      continue;
    }
    let light = 0.04;
    for (const lamp of lamps) {
      const [dx, dy, dz] = [lamp.x - x, lamp.y - y, lamp.z - z];
      const d2 = dx * dx + dy * dy + dz * dz;
      // Some comes round the edges, off the timber.
      const cos = (n.getX(i) * dx + n.getY(i) * dy + n.getZ(i) * dz) / Math.sqrt(d2 + 1e-6);
      if (cos > -0.25) light += (lamp.power * (cos + 0.25)) / 1.25 / (d2 + 0.12 + 0.25 * lamp.power);
    }
    glow[i] = Math.max(mine.getX(i), Math.min(1.2, light));
    const k = shade(localX(HALL, x, z), y, localZ(HALL, x, z), n.getY(i));
    c.setXYZ(i, c.getX(i) * k, c.getY(i) * k, c.getZ(i) * k);
  }
  geo.deleteAttribute('aSeed');
  geo.setAttribute('aGlow', new THREE.BufferAttribute(glow, 1));
  return geo.translate(0, LODGE.y, 0);
}

/**
 * The lamps' light in a surface's own colour and, by uGleam, their reflections: the row of pendants overhead in whatever is
 * domed, and the hall's open end down the side of whatever is round.
 */
const GLOW = /* glsl */ `#include <emissivemap_fragment>
{
  vec3 warm = vec3( 1.0, 0.79, 0.52 ) * vGlow * uCounterGlow;
#ifndef STANDARD
  // The software vertex lighting skips the per-pixel normal chunk.
  vec3 normal = normalize( vNormal );
#endif
  vec3 ray = ( vec4( reflect( - normalize( vViewPosition ), normal ), 0.0 ) * viewMatrix ).xyz;
  float lamps = pow( max( dot( normalize( ray.xy + 1e-4 ), vec2( 0.2, 0.98 ) ), 0.0 ), 28.0 );
  float hall = pow( max( dot( normalize( ray.xz + 1e-4 ), vec2( 0.45, 0.89 ) ), 0.0 ), 36.0 );
  totalEmissiveRadiance += warm * ( diffuseColor.rgb + ( diffuseColor.rgb + 0.12 ) * ( lamps + 0.6 * hall ) * uGleam );
}`;

/** Builds the counter in the lodge's hall; what it returns lights it (`night` 0 to 1). */
export function buildKestrelCounter(view: CountryView): (night: number) => void {
  const part = (): Part => ({ g: new GeoBuilder(true, true), round: new Map() });
  const kit: Kit = { wood: part(), metal: part(), ware: part() };
  front(kit);
  onSlab(kit);
  shelves(kit);
  canopy(kit);

  // Bake the contact shadows onto the slab with the same centres as the objects above.
  const map = paintCounter([
    [URN.x, URN.z, 0.14, 0.14], [MILL.x, MILL.z, 0.12, 0.12],
    [MACHINE.x, MACHINE.z, 0.275, 0.275], [JUG.x, JUG.z, 0.05, 0.05],
    [PLATES.x, PLATES.z, 0.09, 0.09], [JAR.x, JAR.z, 0.056, 0.056],
    [URN.x + CUP_OUT, URN.z, 0.04, 0.04], [-2.73, 0, 0.15, 0.29],
    [(CASE.x0 + CASE.x1) / 2, (CASE.z0 + CASE.z1) / 2, 0.25, 0.64],
    [-2.65, 2.6, 0.03, 0.22], [-2.65, 0.44, 0.03, 0.11],
  ]);
  view.city.kitTextures.push(map);
  const glow = { value: 0 };
  const add = (which: keyof Kit, gleam: number, look: THREE.MeshStandardMaterialParameters) => {
    const mat = new THREE.MeshStandardMaterial({ name: `kestrel-counter-${which}`, map, vertexColors: true, ...look });
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uCounterGlow = glow;
      shader.uniforms.uGleam = { value: gleam };
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nattribute float aGlow;\nvarying float vGlow;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvGlow = aGlow;');
      shader.fragmentShader = '#define GTA7_GLOW_THROUGH_FOG\n' + shader.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform float uCounterGlow;\nuniform float uGleam;\nvarying float vGlow;')
        .replace('#include <emissivemap_fragment>', GLOW);
      patchBuildingFog(shader, view.city.buildingU);
    };
    mat.customProgramCacheKey = () => 'gta7-kestrel-counter';
    view.add(lit(kit[which]), mat, { name: mat.name, shadow: true, split: false });
  };
  add('wood', 0, { bumpMap: map, bumpScale: 0.8, roughness: 0.68 });
  add('metal', 1.1, { roughness: 0.3, metalness: 0.5 });
  add('ware', 0.3, { roughness: 0.34 });

  // Lit by day too, as the hall's lamps are: it stands well back from the snow's light.
  const light = (night: number) => {
    glow.value = 0.182 + 0.461 * night;
  };
  light(0);
  return light;
}
