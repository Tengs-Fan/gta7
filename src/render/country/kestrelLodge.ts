// Kestrel Lodge, at the top of Mount Kestrel: a great hall open to the south between two inhabited wings. Three gables
// stand to the road and to the sea like the summits behind them. The middle one is steep and its ridge climbs towards the
// view, its bargeboards crossing over the prow as a kestrel's wing tips do; the bird itself hovers in the front truss.
//
// Every roof is one flat plane, so walls, soffits and valleys all follow from `crest`, `valley` and `wingTop`. Cladding is
// polygons cut round their openings and into the courses of one painted sheet (`clad`); all else is `beam`. Behind the
// wings' windows are real shallow rooms, so they shift as one walks by. Four draws: timber and stone, metal, art, panes.
// The lamps are baked: each vertex carries in aGlow how much of their light it takes, which the caller's `night` turns up.
//
// Metres about the lodge's centre, north -z. Nothing leaves the footprint (x +-15, z +-8) below 3.9 m, and the hall is
// open on the south side. The hearth and the two settles share the walls’ timber and stone sheets.

import * as THREE from 'three';
import { BENCHES } from '../../world/country/kestrelVenues';
import { patchBuildingFog } from '../city/facadeShader';
import { GeoBuilder, type RGB } from '../geo';
import {
  artSheet, materialSheet, BIRD, BIRD_AT, BOARDS, CURTAIN, FLAGS, FRIEZE, GLULAM, GRANITE, H, MEDALLION,
  PLAIN, POSTER, ROOFING, ROOMS, SIGN, TEXTILE, W, type Cell, type Finish,
} from './kestrelLodgeArt';
import type { CountryView } from './index';
import { face, type V } from './parts';

type P2 = readonly [number, number];
/** An affine plane: two coordinates in it to a point of the lodge. */
type Plane = (a: number, b: number) => V;
/** A point against a wall as whoever faces it sees it: metres to the right, up, and out towards them. */
type Place = (r: number, y: number, out: number) => V;
type Hole = readonly [a0: number, a1: number, b0: number, b1: number];
interface Opening { readonly r: P2; readonly y: P2; readonly lights: number; readonly room?: number }
interface Kit { readonly frame: GeoBuilder; readonly metal: GeoBuilder; readonly art: GeoBuilder; readonly panes: GeoBuilder }

const WHITE: RGB = [1, 1, 1];
const CEDAR: RGB = [1.12, 0.98, 0.84];
const HONEY: RGB = [1.25, 1.08, 0.88];
const SMOKE: RGB = [0.24, 0.235, 0.25];
const RIB: RGB = [0.98, 0.8, 0.62];
const WALNUT: RGB = [0.36, 0.27, 0.21];
const OAK: RGB = [0.82, 0.7, 0.58];
const SLAB: RGB = [0.36, 0.35, 0.33];
const IRON: RGB = [0.03, 0.031, 0.034];
const BRASS: RGB = [0.62, 0.36, 0.11];
const COPPER: RGB = [0.5, 0.2, 0.09];
const LAMP: RGB = [1, 0.74, 0.4];

const UP: V = [0, 1, 0];
const SIDES = [-1, 1] as const;
/** The hall's half width, the flanks' and gables' cladding (set back behind their stone piers), and the belt beams. */
const HALL = 5;
const FLANK = 14.72;
const WALL = 7.7;
const BACK = -7.6;
const REAR = -7.86;
const BELT = 4.35;
const FLOOR = 0.022;
/** Where the roofs' lower corners stand (z); from there the gables' edges run out to the ridges' prows. */
const EAVE = 9.3;
/** From the roofing down to the soffit. */
const SKIN = 0.26;
const PITCH = 1.1;
const WING = { x: 10.1, ridge: 8.6, pitch: 0.7, reach: 6.1 } as const;
const TRUSSES = [-4.92, -0.7, 3.53, WALL] as const;
const CHANDELIERS = [-2.8, 1.42] as const;

/** The great hall's ridge at z, the height of its roof `x` m from the middle, the wings', and where the two meet. */
const crest = (z: number): number => 11.4 + 0.08 * z;
const hallTop = (x: number, z: number, drop = 0.12): number => crest(z) - PITCH * x - drop;
const wingTop = (x: number, drop = 0.12): number => WING.ridge - WING.pitch * Math.abs(x - WING.x) - drop;
const valley = (z: number): number => (crest(z) - WING.ridge + WING.pitch * WING.x) / (PITCH + WING.pitch);

// ---------------------------------------------------------------------------
// The kit: planes clad in courses, beams, and places on a wall

const sub = (a: V, b: V): V => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a: V, b: V): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: V, b: V): V => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const times = (a: V, k: number): V => [a[0] * k, a[1] * k, a[2] * k];
const unit = (a: V): V => times(a, 1 / (Math.hypot(a[0], a[1], a[2]) || 1));
const mix = (a: V, b: V, t: number): V => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const rect = (a0: number, b0: number, a1: number, b1: number): P2[] => [[a0, b0], [a1, b0], [a1, b1], [a0, b1]];

/** The sheet's v at t (0 to 1) up a finish's band, a hair inside it so that no neighbour bleeds in. */
const vAt = (f: Finish, t: number): number => 1 - (f.top + f.h - 1.5 - t * (f.h - 3)) / H;
const cellUv = ([x, y, w, h]: Cell): number[] => [x / W, 1 - (y + h) / H, (x + w) / W, 1 - (y + h) / H, (x + w) / W, 1 - y / H, x / W, 1 - y / H];

/** The part of a polygon on the `keep` side of the line where its coordinate `axis` is `at`; empty if there is none. */
function clip(poly: readonly P2[], axis: 0 | 1, at: number, keep: 1 | -1): P2[] {
  const cut: P2[] = [];
  poly.forEach((p, i) => {
    const q = poly[(i + 1) % poly.length]!;
    const [dp, dq] = [(p[axis] - at) * keep, (q[axis] - at) * keep];
    if (dp >= 0) cut.push(p);
    if (dp * dq < 0) cut.push([p[0] + ((q[0] - p[0]) * dp) / (dp - dq), p[1] + ((q[1] - p[1]) * dp) / (dp - dq)]);
  });
  const out = cut.filter((p, i) => {
    const q = cut[(i + 1) % cut.length]!;
    return Math.hypot(p[0] - q[0], p[1] - q[1]) > 1e-4;
  });
  return out.length > 2 ? out : [];
}

/** A convex polygon cut every `step` m along `axis`, each slice with its number. */
function slices(poly: readonly P2[], axis: 0 | 1, step: number): Array<readonly [number, P2[]]> {
  const along = poly.map((p) => p[axis]);
  const out: Array<readonly [number, P2[]]> = [];
  for (let k = Math.floor(Math.min(...along) / step + 1e-6); k * step < Math.max(...along) - 1e-4; k++) out.push([k, clip(clip(poly, axis, k * step, 1), axis, (k + 1) * step, -1)]);
  return out;
}

/** A convex polygon of a plane, wound to face `toward`. */
function sheet(g: GeoBuilder, at: Plane, poly: readonly P2[], toward: V, uvOf: (p: P2) => P2, color: RGB): void {
  if (poly.length < 3) return;
  const o = at(0, 0);
  let turn = dot(cross(sub(at(1, 0), o), sub(at(0, 1), o)), toward);
  turn *= poly.reduce((sum, p, i) => sum + p[0] * poly[(i + 1) % poly.length]![1] - p[1] * poly[(i + 1) % poly.length]![0], 0);
  const order = turn > 0 ? poly : [...poly].reverse();
  const pts = order.map((p) => at(p[0], p[1]));
  const uv = order.map(uvOf);
  if (pts.length === 4) g.quad(...pts[0]!, ...pts[1]!, ...pts[2]!, ...pts[3]!, uv.flat(), color);
  else for (let i = 1; i + 1 < pts.length; i++) g.tri(...pts[0]!, ...pts[i]!, ...pts[i + 1]!, [...uv[0]!, ...uv[i]!, ...uv[i + 1]!], color);
}

/** Clads a convex outline round its `holes`, course by course, the grain running along coordinate `along`. */
function clad(g: GeoBuilder, at: Plane, outline: readonly P2[], toward: V, f: Finish, color: RGB, { along = 0, holes = [] }: { along?: 0 | 1; holes?: readonly Hole[] } = {}): void {
  let parts: P2[][] = [[...outline]];
  for (const [a0, a1, b0, b1] of holes) parts = parts.flatMap((p) => {
    const mid = clip(clip(p, 0, a0, 1), 0, a1, -1);
    return [clip(p, 0, a0, -1), clip(p, 0, a1, 1), clip(mid, 1, b0, -1), clip(mid, 1, b1, 1)];
  });
  const across = along === 0 ? 1 : 0;
  for (const part of parts) for (const [k, course] of slices(part, across, f.row)) {
    // (Cut along the grain too: the baked light needs its vertices.)
    for (const [, piece] of slices(course, along, 2.7)) sheet(g, at, piece, toward, (p) => [p[along] / f.len + k * 0.37, vAt(f, p[across] / f.row - k)], color);
  }
}

/** An upright block of stone or timber without its underside, between two corners in either order. */
function cuboid(g: GeoBuilder, a: V, b: V, f: Finish, color: RGB): void {
  const [x0, x1, z0, z1] = [Math.min(a[0], b[0]), Math.max(a[0], b[0]), Math.min(a[2], b[2]), Math.max(a[2], b[2])];
  for (const [z, n] of [[z0, -1], [z1, 1]] as const) clad(g, (r, y) => [r, y, z], rect(x0, a[1], x1, b[1]), [0, 0, n], f, color);
  for (const [x, n] of [[x0, -1], [x1, 1]] as const) clad(g, (r, y) => [x, y, r], rect(z0, a[1], z1, b[1]), [n, 0, 0], f, color);
  clad(g, (r, s) => [r, b[1], s], rect(x0, z0, x1, z1), UP, f, color);
}

/**
 * A beam from a to b, `h` deep towards `ref` (up; for an upright one, south) and `w` across it, its grain along it.
 * `skip` leaves out its top, bottom or ends (t, b, e).
 */
function beam(g: GeoBuilder, a: V, b: V, w: number, h: number, color: RGB, { ref = UP, f = GLULAM, skip = '' }: { ref?: V; f?: Finish; skip?: string } = {}): void {
  const run = sub(b, a);
  const len = Math.hypot(run[0], run[1], run[2]);
  const d = unit(run);
  const s = unit(cross(d, ref === UP && Math.abs(d[1]) > 0.99 ? [0, 0, 1] : ref));
  const t = cross(s, d);
  const corner = (p: V, i: number, j: number): V => [p[0] + (s[0] * i * w + t[0] * j * h) / 2, p[1] + (s[1] * i * w + t[1] * j * h) / 2, p[2] + (s[2] * i * w + t[2] * j * h) / 2];
  // Each member starts at a grain of its own, so that no two neighbours match.
  const own = Math.abs(a[0] * 7.3 + a[1] * 3.1 + a[2] * 5.7) % 1;
  // (Timber is cut for the baked light's sake; metal and stone take little of it.)
  const n = f === GLULAM ? Math.max(1, Math.round(len / 2.6)) : 1;
  const sides = [['t', -1, 1, 1, 1, t], ['b', -1, -1, 1, -1, times(t, -1)], ['r', 1, -1, 1, 1, s], ['l', -1, -1, -1, 1, times(s, -1)]] as const;
  for (const [name, i0, j0, i1, j1, toward] of sides) {
    if (skip.includes(name)) continue;
    const tall = Math.min(1, (name === 't' || name === 'b' ? w : h) / f.row);
    const [v0, v1] = [vAt(f, own * (1 - tall)), vAt(f, own * (1 - tall) + tall)];
    for (let k = 0; k < n; k++) {
      const [p, q] = [mix(a, b, k / n), mix(a, b, (k + 1) / n)];
      const [u0, u1] = [own + (len * k) / n / f.len, own + (len * (k + 1)) / n / f.len];
      face(g, corner(p, i0, j0), corner(q, i0, j0), corner(q, i1, j1), corner(p, i1, j1), toward, color, [u0, v0, u1, v0, u1, v1, u0, v1]);
    }
  }
  if (skip.includes('e')) return;
  const end = [own, vAt(f, 0), own + 0.02, vAt(f, 0), own + 0.02, vAt(f, 1), own, vAt(f, 1)];
  for (const [p, k] of [[a, -1], [b, 1]] as const) face(g, corner(p, -1, -1), corner(p, 1, -1), corner(p, 1, 1), corner(p, -1, 1), times(d, k), color, end);
}

/** The wall through `o` that faces `n`. */
function facing(n: V, o: V): Place {
  const right = cross(UP, n);
  return (r, y, out) => [o[0] + right[0] * r + n[0] * out, o[1] + y, o[2] + right[2] * r + n[2] * out];
}

function picture(g: GeoBuilder, p: Place, r0: number, r1: number, y0: number, y1: number, out: number, cell: Cell): void {
  g.quad(...p(r0, y0, out), ...p(r1, y0, out), ...p(r1, y1, out), ...p(r0, y1, out), cellUv(cell), WHITE);
}

/** Four battens round an opening or a picture. */
function surround(g: GeoBuilder, p: Place, r0: number, r1: number, y0: number, y1: number, w: number, out: number, color: RGB, f = GLULAM): void {
  const e = w / 2;
  for (const y of [y0 - e, y1 + e]) beam(g, p(r0 - w, y, out), p(r1 + w, y, out), 0.05, w, color, { f });
  for (const r of [r0 - e, r1 + e]) beam(g, p(r, y0, out), p(r, y1, out), w, 0.05, color, { f, ref: sub(p(0, 0, 1), p(0, 0, 0)), skip: 'e' });
}

// ---------------------------------------------------------------------------
// The falcon

/** The falcon cut from thick board, `size` m to a wing; `sweep` brings the wing tips forward. */
function kestrel(g: GeoBuilder, p: Place, y: number, size: number, out: number, sweep = 0): void {
  const at = (i: number, o: number): V => {
    const [u, v] = BIRD[i]!;
    return p(u * size, y + v * size, o + sweep * u * u);
  };
  const uv = (i: number): P2 => [(BIRD_AT.x + BIRD[i]![0] * BIRD_AT.k) / W, 1 - (BIRD_AT.y - BIRD[i]![1] * BIRD_AT.k) / H];
  const back = out - 0.05 * size;
  for (const t of THREE.ShapeUtils.triangulateShape(BIRD.map(([u, v]) => new THREE.Vector2(u, v)), [])) {
    const [i, m, n] = t as [number, number, number];
    const [a, b, c] = [BIRD[i]!, BIRD[m]!, BIRD[n]!];
    const [j, k] = (b[0] - a[0]) * (c[1] - a[1]) > (b[1] - a[1]) * (c[0] - a[0]) ? [m, n] : [n, m];
    g.tri(...at(i, out), ...at(j, out), ...at(k, out), [...uv(i), ...uv(j), ...uv(k)], WHITE);
    g.tri(...at(i, back), ...at(k, back), ...at(j, back), [...uv(i), ...uv(k), ...uv(j)], WHITE);
  }
  BIRD.forEach(([u, v], i) => {
    const j = (i + 1) % BIRD.length;
    const toward = sub(p(v - BIRD[j]![1], BIRD[j]![0] - u, 0), p(0, 0, 0));
    face(g, at(i, back), at(j, back), at(j, out), at(i, out), toward, BRASS, [0.5, vAt(PLAIN, 0.5), 0.5, vAt(PLAIN, 0.5), 0.5, vAt(PLAIN, 0.5), 0.5, vAt(PLAIN, 0.5)]);
  });
}

// ---------------------------------------------------------------------------
// The roofs

/** One side of a gable roof: from its ridge at `x` towards `way`, `reach` m level to its lower edge at z. */
interface Slope { readonly x: number; readonly way: number; readonly pitch: number; readonly top: (z: number) => number; readonly ends: P2; readonly reach: (z: number) => number }
const SLOPES: readonly Slope[] = SIDES.flatMap((d): Slope[] => [
  { x: 0, way: d, pitch: PITCH, top: crest, ends: [-10, 10.1], reach: valley },
  { x: d * WING.x, way: -d, pitch: WING.pitch, top: () => WING.ridge, ends: [-9.8, 10], reach: (z) => WING.x - valley(z) },
  { x: d * WING.x, way: d, pitch: WING.pitch, top: () => WING.ridge, ends: [-9.8, 10], reach: () => WING.reach },
]);

/** A slope's plane `drop` m under its roofing: z, and metres down it from the ridge. */
function slopeAt(s: Slope, drop: number): Plane {
  const lean = Math.hypot(1, s.pitch);
  return (z, b) => [s.x + (s.way * b) / lean, s.top(z) - (b / lean) * s.pitch - drop, z];
}

function roofs({ frame, metal }: Kit): void {
  for (const s of SLOPES) {
    const lean = Math.hypot(1, s.pitch);
    const foot = (z: number) => s.reach(z) * lean;
    const outline: P2[] = [[s.ends[0], 0], [s.ends[1], 0], [EAVE, foot(EAVE)], [-EAVE, foot(-EAVE)]];
    const out: V = [s.way * s.pitch, 1, 0];
    const longest = Math.max(foot(-EAVE), foot(EAVE));
    sheet(metal, slopeAt(s, 0), outline, out, ([z, b]) => [z / ROOFING.len, vAt(ROOFING, 1 - b / longest)], WHITE);
    clad(frame, slopeAt(s, SKIN), outline, times(out, -1), BOARDS, HONEY);
    // Standing seams, on the painted pans' joints; beyond the eaves' corners the prow cuts them short.
    for (let k = Math.ceil(s.ends[0] / 0.55); k * 0.55 < s.ends[1]; k++) {
      const z = k * 0.55;
      const [end, corner] = z < 0 ? [s.ends[0], -EAVE] : [s.ends[1], EAVE];
      const b = Math.abs(z) < EAVE ? foot(z) : (foot(corner) * (end - z)) / (end - corner);
      if (b > 0.3) beam(metal, slopeAt(s, -0.02)(z, 0.05), slopeAt(s, -0.02)(z, b), 0.045, 0.075, [0.8, 0.84, 0.8], { f: ROOFING, skip: 'be' });
    }
    // The bargeboards run on past the ridge, one crossing before the other, under a copper cap.
    for (const [end, i] of [[-1, 0], [1, 1]] as const) {
      const edge = (drop: number): readonly [V, V] => {
        const [a, b] = [slopeAt(s, drop)(end * EAVE, foot(end * EAVE)), slopeAt(s, drop)(s.ends[i], 0)];
        const [x, y, z] = mix(a, b, 1 + (s.x === 0 ? 0.95 : 0.4) / Math.hypot(...sub(b, a)));
        return [a, [x, y, z + s.way * 0.07]];
      };
      beam(frame, ...edge(0.15), 0.12, 0.36, WALNUT);
      beam(metal, ...edge(0.15 - 0.2 * lean), 0.22, 0.04, COPPER, { f: PLAIN });
    }
    if (s.x * s.way > 0) {
      const at = (z: number, drop: number) => slopeAt(s, drop)(z, foot(z));
      beam(frame, at(-EAVE, 0.15), at(EAVE, 0.15), 0.1, 0.3, WALNUT);
      beam(metal, at(-EAVE, 0.02), at(EAVE, 0.02), 0.2, 0.07, COPPER, { f: PLAIN });
    }
  }
  beam(metal, [0, crest(-10) + 0.03, -10], [0, crest(10.1) + 0.03, 10.1], 0.34, 0.1, COPPER, { f: PLAIN });
  for (const d of SIDES) {
    beam(metal, [d * WING.x, WING.ridge + 0.02, -9.8], [d * WING.x, WING.ridge + 0.02, 10], 0.3, 0.09, COPPER, { f: PLAIN });
    // (Lead in the valley, and the ends of the wings' rafters over the flank walls.)
    const gutter = (z: number): V => [d * valley(z), hallTop(valley(z), z, -0.02), z];
    beam(metal, gutter(-EAVE), gutter(EAVE), 0.3, 0.05, SLAB, { f: PLAIN, skip: 'b' });
    for (let z = -8.55; z < EAVE - 0.3; z += 1.14) beam(frame, [d * 14.5, wingTop(14.5, SKIN + 0.12), z], [d * 15.75, wingTop(15.75, SKIN + 0.12), z], 0.12, 0.19, RIB, { skip: 't' });
  }
  chimney({ frame, metal });
}

/** A stepped granite stack astride the ridge under two copper flues; its foot follows the roof, so none hangs in the hall. */
function chimney({ frame, metal }: Pick<Kit, 'frame' | 'metal'>): void {
  for (const [z, n] of [[-7.58, -1], [-6.42, 1]] as const) for (const d of SIDES) {
    clad(frame, (a, b) => [d * a, b, z], [[0, 10.7], [0.95, 9.66], [0.95, 11.7], [0, 11.7]], [0, 0, n], GRANITE, WHITE);
  }
  for (const d of SIDES) clad(frame, (a, b) => [d * 0.95, b, a], rect(-7.58, 9.66, -6.42, 11.7), [d, 0, 0], GRANITE, WHITE);
  beam(frame, [-1.1, 11.76, -7], [1.1, 11.76, -7], 1.42, 0.14, SLAB, { f: PLAIN });
  cuboid(frame, [-0.74, 11.83, -7.44], [0.74, 12.46, -6.56], GRANITE, WHITE);
  beam(metal, [-0.88, 12.5, -7], [0.88, 12.5, -7], 1.12, 0.09, COPPER, { f: PLAIN });
  for (const x of [-0.34, 0.34]) {
    beam(metal, [x, 12.5, -7], [x, 12.9, -7], 0.3, 0.3, COPPER, { f: PLAIN });
    beam(metal, [x - 0.24, 12.98, -7], [x + 0.24, 12.98, -7], 0.48, 0.05, IRON, { f: PLAIN });
  }
}

// ---------------------------------------------------------------------------
// Windows

/** A window in the wall `p`: a peaked casing, a deep reveal, its bars and glass and, but for the hall's own, a room behind. */
function casement({ frame, metal, art, panes }: Kit, p: Place, { r: [r0, r1], y: [y0, y1], lights, room }: Opening): void {
  const n = sub(p(0, 0, 1), p(0, 0, 0));
  const right = sub(p(1, 0, 0), p(0, 0, 0));
  const mid = (r0 + r1) / 2;
  const deep = 0.26;
  const grain = [0, vAt(GLULAM, 0), 0.2, vAt(GLULAM, 0), 0.2, vAt(GLULAM, 1), 0, vAt(GLULAM, 1)];
  for (const [r, k] of [[r0, 1], [r1, -1]] as const) {
    face(frame, p(r, y0, 0), p(r, y1, 0), p(r, y1, -deep), p(r, y0, -deep), times(right, k), WALNUT, grain);
    beam(frame, p(r - k * 0.09, y0, 0.03), p(r - k * 0.09, y1, 0.03), 0.18, 0.12, WALNUT, { ref: n, skip: 'e' });
    beam(frame, p(r - k * 0.36, y1 + 0.2, 0.06), p(mid, y1 + 0.38, 0.06), 0.17, 0.12, RIB);
    beam(metal, p(r - k * 0.4, y1 + 0.265, 0.07), p(mid, y1 + 0.455, 0.07), 0.2, 0.03, COPPER, { f: PLAIN });
  }
  for (const [y, k] of [[y0, 1], [y1, -1]] as const) face(frame, p(r0, y, 0), p(r1, y, 0), p(r1, y, -deep), p(r0, y, -deep), [0, k, 0], WALNUT, grain);
  beam(frame, p(r0 - 0.24, y1 + 0.09, 0.03), p(r1 + 0.24, y1 + 0.09, 0.03), 0.14, 0.18, WALNUT);
  beam(frame, p(r0 - 0.26, y0 - 0.06, 0.04), p(r1 + 0.26, y0 - 0.06, 0.04), 0.18, 0.12, SLAB, { f: PLAIN });
  for (let i = 1; i < lights; i++) {
    const r = r0 + ((r1 - r0) * i) / lights;
    beam(frame, p(r, y0, -0.11), p(r, y1, -0.11), 0.08, 0.1, WALNUT, { ref: n, skip: 'e' });
  }
  beam(frame, p(r0, y0 + (y1 - y0) * 0.7, -0.11), p(r1, y0 + (y1 - y0) * 0.7, -0.11), 0.09, 0.07, WALNUT, { skip: 'e' });
  panes.quad(...p(r0, y0, -0.15), ...p(r1, y0, -0.15), ...p(r1, y1, -0.15), ...p(r0, y1, -0.15), cellUv([0, 1012, 8, 8]), WHITE);
  if (room === undefined) return;

  const [a0, a1, c0, c1, back] = [r0 - 0.2, r1 + 0.2, y0 - 0.35, y1 + 0.25, -1.55];
  const bays = lights > 2 ? 2 : 1;
  const plain = cellUv([0, 1012, 8, 8]);
  for (let i = 0; i < bays; i++) {
    const [b0, b1] = [a0 + ((a1 - a0) * i) / bays, a0 + ((a1 - a0) * (i + 1)) / bays];
    art.seed = 0.95;
    picture(art, p, b0, b1, c0, c1, back, ROOMS[(room + i) % 4]!);
    art.seed = 2.3;
    const hung = (b0 + b1) / 2 + 0.3;
    beam(art, p(hung, y1 - 0.62, -0.95), p(hung, y1 - 0.34, -0.95), 0.3, 0.3, LAMP, { ref: n, f: PLAIN });
    art.seed = 0;
    beam(metal, p(hung, y1 - 0.34, -0.95), p(hung, c1, -0.95), 0.03, 0.03, IRON, { ref: n, f: PLAIN, skip: 'e' });
  }
  art.seed = 0.5;
  for (const [r, k] of [[a0, 1], [a1, -1]] as const) {
    face(art, p(r, c0, -deep), p(r, c1, -deep), p(r, c1, back), p(r, c0, back), times(right, k), [0.42, 0.2, 0.08], plain);
    picture(art, p, r + (k > 0 ? 0.18 : -0.52), r + (k > 0 ? 0.52 : -0.18), y0 - 0.1, y1 + 0.1, -0.34, CURTAIN);
  }
  art.seed = 0.85;
  face(art, p(a0, c1, -deep), p(a1, c1, -deep), p(a1, c1, back), p(a0, c1, back), [0, -1, 0], [0.6, 0.34, 0.15], plain);
  art.seed = 0.4;
  face(art, p(a0, c0, -deep), p(a1, c0, -deep), p(a1, c0, back), p(a0, c0, back), UP, [0.2, 0.09, 0.04], plain);
  art.seed = 0;
}

/** An iron lantern on a wall. */
function lantern({ metal, art }: Kit, p: Place, r: number): void {
  const y = 2.65;
  beam(metal, p(r, y - 0.34, 0.03), p(r, y + 0.36, 0.03), 0.16, 0.05, IRON, { f: PLAIN, ref: sub(p(0, 0, 1), p(0, 0, 0)) });
  for (const dy of [-0.2, 0.22]) beam(metal, p(r - 0.11, y + dy, 0.14), p(r + 0.11, y + dy, 0.14), 0.2, 0.05, IRON, { f: PLAIN });
  art.seed = 2.4;
  beam(art, p(r, y - 0.18, 0.14), p(r, y + 0.2, 0.14), 0.13, 0.13, LAMP, { f: PLAIN, skip: 'e' });
  art.seed = 0;
}

// ---------------------------------------------------------------------------
// The wings

const holesOf = (openings: readonly Opening[], middle = 0): Hole[] => openings.map(({ r, y }) => [middle + r[0], middle + r[1], y[0], y[1]]);

/** A wing's gable, on side `d` and to the sea (`end` 1) or the road (-1). */
function wingGable(kit: Kit, d: number, end: number): void {
  const { frame } = kit;
  const z = end * WALL;
  const n: V = [0, 0, end];
  const at: Plane = (a, b) => [d * a, b, z];
  const p = facing(n, [d * WING.x, 0, z]);
  const openings: Opening[] = [{ r: [-1.15, 1.15], y: [5.05, 6.95], lights: 2, room: d > 0 ? 2 : 1 }];
  if (end > 0) openings.push({ r: [-2.85, 2.85], y: [1.35, 3.7], lights: 4, room: d > 0 ? 0 : 3 });
  else for (const k of SIDES) openings.push({ r: k > 0 ? [0.5, 2.75] : [-2.75, -0.5], y: [1.35, 3.7], lights: 2, room: k * d > 0 ? 3 : 0 });
  for (const o of openings) casement(kit, p, o);

  // (Every opening has its mirror image in the wing's middle, so the holes hold on either side.)
  const holes = holesOf(openings, WING.x);
  const v = valley(z);
  const shapes: P2[][] = [
    [[HALL, 0.9], [v, 0.9], [v, wingTop(v)], [HALL, hallTop(HALL, z)]],
    [[v, 0.9], [FLANK, 0.9], [FLANK, wingTop(FLANK)], [WING.x, wingTop(WING.x)], [v, wingTop(v)]],
  ];
  for (const shape of shapes) {
    clad(frame, at, clip(shape, 1, BELT, -1), n, BOARDS, CEDAR, { holes });
    clad(frame, at, clip(shape, 1, BELT, 1), n, BOARDS, SMOKE, { along: 1, holes });
  }
  beam(frame, [d * 5.3, BELT, end * 7.76], [d * 14.6, BELT, end * 7.76], 0.16, 0.3, RIB);

  // Granite: a plinth under a sill course, and a pier at either corner with a timber post on it.
  const [near, far] = end > 0 ? [HALL, 6.2] : [4.75, 5.95];
  cuboid(frame, [d * far, 0, end * 7.6], [d * 13.9, 1, end * 7.9], GRANITE, WHITE);
  beam(frame, [d * far, 1.05, end * 7.79], [d * 13.9, 1.05, end * 7.79], 0.32, 0.1, SLAB, { f: PLAIN });
  cuboid(frame, [d * near, 0, end * (end > 0 ? 7.3 : 7.62)], [d * far, 4.3, end * 8], GRANITE, WHITE);
  cuboid(frame, [d * 13.9, 0, end * 6.9], [d * 15, 4.3, end * 8], GRANITE, WHITE);
  beam(frame, [d * 5.22, 4.3, end * 7.72], [d * 5.22, hallTop(5.22, z, 0.24), end * 7.72], 0.4, 0.4, RIB, { skip: 'e' });
  beam(frame, [d * 14.58, 4.3, end * 7.6], [d * 14.58, wingTop(14.58, 0.17), end * 7.6], 0.36, 0.36, RIB, { skip: 'e' });

  // Outriggers carry the overhang, each on a knee brace.
  for (const r of [-3.1, 0, 3.1]) {
    const [x, y] = [WING.x + r, wingTop(WING.x + r, SKIN + (r === 0 ? 0.14 : 0.2))];
    beam(frame, [d * x, y, end * 7.6], [d * x, y, end * (r === 0 ? 9.6 : 9.2)], 0.18, 0.28, RIB);
    beam(frame, [d * x, y - (r === 0 ? 0.68 : 1.3), end * 7.74], [d * x, y - 0.12, end * 8.95], 0.14, 0.2, WALNUT, { skip: 'e' });
  }
  for (const k of SIDES) lantern(kit, p, k * 3.42);
}

/** A wing's long outer wall: three windows between granite buttresses. */
function flank(kit: Kit, d: number): void {
  const { frame } = kit;
  const n: V = [d, 0, 0];
  const p = facing(n, [d * FLANK, 0, 0]);
  const openings = [-4.6, 0, 4.6].map((r, i): Opening => ({ r: [r - 1.3, r + 1.3], y: [1.35, 3.7], lights: 2, room: (i * 3 + (d > 0 ? 1 : 2)) % 4 }));
  for (const o of openings) casement(kit, p, o);
  clad(frame, (a, b) => [d * FLANK, b, a], rect(-WALL, 0.9, WALL, wingTop(FLANK)), n, BOARDS, CEDAR, { holes: holesOf(openings) });
  cuboid(frame, [d * 14.6, 0, -6.9], [d * 14.92, 1, 6.9], GRANITE, WHITE);
  beam(frame, [d * 14.81, 1.05, -6.9], [d * 14.81, 1.05, 6.9], 0.32, 0.1, SLAB, { f: PLAIN });
  beam(frame, [d * 14.78, 4.74, -7.5], [d * 14.78, 4.74, 7.5], 0.18, 0.3, RIB);
  for (const k of SIDES) {
    cuboid(frame, [d * 14.4, 0, k * 1.85], [d * 15, 4, k * 2.65], GRANITE, WHITE);
    beam(frame, [d * 14.7, 4.05, k * 1.8], [d * 14.7, 4.05, k * 2.7], 0.56, 0.1, SLAB, { f: PLAIN });
  }
}

// ---------------------------------------------------------------------------
// The great hall

/** A truss at z: rafters, scissored lower chords that cross like wings, a king post and knee braces off the walls. */
function truss({ frame, metal }: Kit, z: number): void {
  const under = (x: number, drop: number): number => hallTop(x, z, SKIN + drop);
  for (const d of SIDES) {
    beam(frame, [d * 4.95, under(4.95, 0.26), z], [0, under(0, 0.26), z], 0.3, 0.36, RIB, { skip: 'te' });
    beam(frame, [d * 4.9, under(4.9, 0.62), z + d * 0.09], [-d * 2.2, under(2.2, 0.5), z + d * 0.09], 0.16, 0.28, RIB);
    beam(frame, [d * 4.92, 3.5, z], [d * 3.75, under(3.75, 0.55), z], 0.16, 0.24, RIB);
    beam(frame, [d * 4.97, 3.2, z], [d * 4.97, under(4.97, 0.1), z], 0.1, 0.32, WALNUT);
  }
  const y = under(4.9, 0.62) + ((under(2.2, 0.5) - under(4.9, 0.62)) * 4.9) / 7.1;
  beam(frame, [0, y - 0.5, z], [0, under(0, 0.1), z], 0.22, 0.42, WALNUT);
  // An iron plate either side of the crossing, and its brass boss.
  beam(metal, [-0.3, y, z], [0.3, y, z], 0.46, 0.4, IRON, { f: PLAIN });
  beam(metal, [0, y, z - 0.26], [0, y, z + 0.26], 0.15, 0.15, BRASS, { f: PLAIN });
}

/** Crooked bark, a flatter split face and pale end grain on the pieces stacked by the fire.
 * The ones in the grate are black with narrow cracks of glowing charcoal. */
function firewood(g: GeoBuilder, a: V, b: V, radius: number, seed: number, lit = false): void {
  const axis = unit(sub(b,a));
  const side = unit(cross(axis, UP));
  const top = cross(axis, side);
  const n = 10;
  const roll = seed*1.75;
  const angle = (i: number) => roll + (i % n)*2*Math.PI/n;
  const on = (origin: V, i: number, k = 1): V => {
    const t = angle(i);
    const r = k * radius * (0.99 + 0.078*Math.sin(seed*2 + 3*t) - ((i%n) === 0 ? 0.2 : 0));
    const u = r*Math.cos(t), v = r*Math.sin(t);
    return [origin[0]+side[0]*u+top[0]*v,origin[1]+side[1]*u+top[1]*v,origin[2]+side[2]*u+top[2]*v];
  };
  for (let i=0; i<n; i++) {
    const exposed = !lit && (i === 0 || i === n-1);
    const bark: RGB = exposed ? OAK : lit ? [0.108,0.079,0.064] : [0.195,0.172,0.153];
    const base = sub(on(b,i),b);
    const u = seed*0.201 + i*0.026, v = vAt(GLULAM, 0.091 + (i%3)*0.2);
    g.seed = lit && (i+seed)%5 === 0 ? 6.8 : 0;
    face(g,on(a,i),on(a,i+1),on(b,i+1),on(b,i),base,lit && g.seed ? [0.46,0.081,0.011] : bark,
      [u,v,u,v+0.013,u+0.25,v+0.013,u+0.25,v]);
    g.seed = 0;
    for (const end of lit ? [a,b] : [b]) {
      const toward = end === b ? axis : times(axis,-1);
      const uv = (j: number, r: number) => [0.41+r*0.018*Math.cos(angle(j)), vAt(BOARDS,0.31+r*0.115*Math.sin(angle(j)))];
      const cap: RGB = lit ? [0.065,0.039,0.027] : [0.92,0.885,0.78];
      const right = on(end,i+1,0.85), left = on(end,i,0.85);
      face(g,on(end,i),on(end,i+1),right,left,toward,bark,[...uv(i,1),...uv(i+1,1),...uv(i+1,0.85),...uv(i,0.85)]);
      if (end===b) g.tri(...end,...left,...right,[...uv(0,0),...uv(i,0.85),...uv(i+1,0.85)],cap);
      else g.tri(...end,...right,...left,[...uv(0,0),...uv(i+1,0.85),...uv(i,0.85)],cap);
    }
  }
}

/** The flue narrows from a dressed stone firebox into the existing ridge stack. */
function hearth({ frame, metal }: Kit): void {
  const soot: RGB = [0.046, 0.03, 0.026];
  const lining: RGB = [0.58, 0.45, 0.37];
  const front = -6.32;
  cuboid(frame, [-2.4, FLOOR, BACK], [2.4, 0.27, -5.83], GRANITE, SMOKE);
  beam(frame, [-2.4, 0.336, -6.71], [2.4, 0.336, -6.71], 1.76, 0.132, SLAB, { f: FLAGS });
  cuboid(frame, [-1.4, 0.404, -7.59], [1.4, 2.58, -7.41], GRANITE, soot);
  for (const d of SIDES) {
    cuboid(frame, [d*1.28, 0.402, -7.59], [d*1.79, 2.43, front], GRANITE, WHITE);
    beam(frame, [d*1.54,0.51,-6.915], [d*1.54,1.7,-6.915], 0.49, 1.27, SLAB, { f: GRANITE });
    // Grate and forged andirons, one little finial on each upright.
    const x = d * 0.77;
    beam(metal, [x,0.53,-7.28], [x,0.53,-6.29], 0.063, 0.095, IRON, { f: PLAIN });
    beam(metal, [x,0.4,-6.3], [x,1.02,-6.3], 0.056, 0.056, IRON, { f: PLAIN });
    beam(metal, [x,1,-6.3], [x,1.09,-6.3], 0.085, 0.085, BRASS, { f: PLAIN });
    // Split cedar stacked with the cut ends facing the room.
    for (let j=0; j<4; j++) for (let i=0; i<2; i++) {
      const r = 0.206 + 0.012*Math.sin(j*11+i);
      const x = (1.95 + 0.238*i + 0.018*Math.cos(i+j))*d;
      const h = 0.524 + 0.23*j, z = -6.11 + 0.091*Math.cos(j*5+i+2*d);
      firewood(frame,[x,h,-7.21],[x,h,z],r*0.574, 3*j+i+d);
    }
  }
  // Stone voussoirs. The top of each radial joint ends exactly under the mantel.
  const point = (i: number, outer: boolean, z: number): V => {
    const a = (i / 17 - 0.5)*Math.PI;
    return [Math.sin(a)*(outer ? 1.8 : 1.28), outer ? 2.45 : 1.63 + 0.56*Math.cos(a), z];
  };
  for (let i=0; i<17; i++) {
    const z = front + (i===8 ? 0.14 : 0.035 + 0.02*Math.cos(i*2.4));
    const a = point(i,false,z), b = point(i+1,false,z);
    const c = point(i+1,true,z), d = point(i,true,z);
    const brick: RGB = i===8 ? [0.67,0.55,0.42] : i%3 ? SLAB : [0.32,0.31,0.29];
    const u = i * 0.059;
    face(frame,a,b,c,d,[0,0,1],brick,[u,0.078,u+0.058,0.078,u+0.058,0.18,u,0.18]);
    face(frame,a,b,point(i+1,false,BACK),point(i,false,BACK),[-a[0]*0.6,-1,0],soot);
    for (const j of [i, i+1]) face(frame,point(j,false,z),point(j,true,z),point(j,true,front),point(j,false,front),[j===i ? -1 : 1,0,0],lining);
  }
  beam(frame, [-2.04,2.54,-6.77], [2.04,2.54,-6.77], 1.43, 0.22, OAK);
  beam(metal, [-2.05,2.48,-6.055], [2.05,2.48,-6.055], 0.025, 0.03, BRASS, { f: PLAIN });
  cuboid(frame, [-1.31,2.65,-7.59], [1.31,4.62,-6.66], GRANITE, WHITE);
  // Inlaid eight-point compass with one red point towards the summit.
  const rose = (angle: number, r: number): V => [r*Math.sin(angle),3.63+r*Math.cos(angle),-6.599];
  for (let i=0; i<16; i++) {
    const a = i*Math.PI/8, b = (i+1)*Math.PI/8;
    beam(metal,rose(a,0.7),rose(b,0.7),0.049,0.049,BRASS,{ f: PLAIN, ref: [0,0,1] });
    if (i%2) continue;
    const point = rose(a,i%4 ? 0.46 : 0.62);
    face(metal,point,rose(b,0.178),rose(a,0),rose(a-Math.PI/8,0.178),[0,0,1],
      !i ? [0.92,0.086,0.016] : i%4 ? COPPER : BRASS);
  }
  for (let i=0; i<5; i++) {
    const z = -7.11 + i%3 * 0.263 + (i>2 ? 0.135 : 0);
    const h = i>2 ? 0.875 : 0.69;
    const tilt = Math.sin(4.21*i)*0.068;
    firewood(frame,[-1.06+0.07*Math.sin(i),h+tilt,z],[1.01,h-tilt,z+0.102],0.125,i,true);
  }
}

function settles({ frame, metal }: Kit): void {
  for (const { minZ, maxZ } of BENCHES) {
    const middle = (minZ+maxZ)/2;
    for (const z of [minZ+0.127, maxZ-0.127]) {
      beam(frame,[4.34,0.198,z],[4.34,0.784,z],1.2,0.168,WALNUT);
      for (const x of [3.86,4.76]) beam(frame,[x,FLOOR,z],[x,0.73,z],0.13,0.16,RIB);
      beam(frame,[3.69,0.766,z],[4.92,0.766,z],0.187,0.085,OAK);
      beam(metal,[3.68,0.755,z],[3.7,0.755,z],0.182,0.06,BRASS,{ f: PLAIN });
    }
    for (let j=0; j<6; j++) {
      const x = 3.87+j*0.187;
      beam(frame,[x,0.384,minZ],[x,0.384,maxZ],0.18,0.081,OAK);
    }
    for (let j=0; j<3; j++) {
      const x = 4.693 + j*0.074;
      beam(frame,[x,0.548+0.18*j,minZ],[x,0.548+0.18*j,maxZ],0.131,0.175,RIB);
    }
    for (const d of SIDES) {
      const a = d < 0 ? minZ+0.236 : middle+0.022;
      const b = d > 0 ? maxZ-0.236 : middle-0.022;
      for (const [lo,hi] of [[0.441,0.502],[0.521,0.565]]) beam(frame,[4.226,(lo+hi)/2,a],[4.226,(lo+hi)/2,b],0.82,hi-lo,[0.12,0.29,0.27],{f:BOARDS});
      beam(frame,[4.226,0.511,a],[4.226,0.511,b],0.825,0.021,BRASS);
      beam(frame,[4.579,0.8,a],[4.579,0.8,b],0.201,0.451,[0.112,0.3,0.296],{f:BOARDS});
    }
  }
}

function hall(kit: Kit): void {
  hearth(kit);
  settles(kit);
  const { frame, metal, art } = kit;
  const windows = SIDES.flatMap((k): Opening[] => [
    { r: k > 0 ? [2.9, 4.1] : [-4.1, -2.9], y: [3.8, 5.1], lights: 1 },
    { r: k > 0 ? [1.45, 2.55] : [-2.55, -1.45], y: [5.45, 6.95], lights: 1 },
  ]);
  const holes = holesOf(windows);
  const gable = (z: number, y: number): P2[] => [[-HALL, y], [HALL, y], [HALL, hallTop(HALL, z)], [0, hallTop(0, z)], [-HALL, hallTop(HALL, z)]];

  // The side walls stop at the piers of the front; the rear one is granite to over the hearth.
  for (const d of SIDES) {
    const at: Plane = (a, b) => [d * HALL, b, a];
    const shape: P2[] = [[BACK, 0], [WALL, 0], [WALL, hallTop(HALL, WALL)], [BACK, hallTop(HALL, BACK)]];
    const pier: Hole[] = [[7.3, WALL, 0, 4.3]];
    clad(frame, at, clip(shape, 1, 1.1, -1), [-d, 0, 0], GRANITE, WHITE, { holes: pier });
    clad(frame, at, clip(shape, 1, 1.1, 1), [-d, 0, 0], BOARDS, CEDAR, { holes: pier });
    beam(frame, [d * 4.98, 1.13, BACK], [d * 4.98, 1.13, 7.3], 0.1, 0.08, WALNUT);
    // Braces spring from the front's posts to the overhang.
    beam(frame, [d * 5.2, 4.75, 7.9], [d * 4.4, hallTop(4.4, 9.2, SKIN + 0.2), 9.2], 0.2, 0.28, RIB);
    // Glulam rafters, on out to the prows.
    for (let z = -8.9; z < EAVE; z += 1.14) {
      const x = Math.abs(z) < WALL ? HALL - 0.02 : valley(z) - 0.05;
      beam(frame, [d * 0.1, hallTop(0.1, z, SKIN + 0.15), z], [d * x, hallTop(x, z, SKIN + 0.15), z], 0.12, 0.2, RIB, { skip: 'te' });
    }
  }
  const inside: Plane = (a, b) => [a, b, BACK];
  clad(frame, inside, clip(gable(BACK, 0), 1, 4.72, -1), [0, 0, 1], GRANITE, WHITE, { holes });
  clad(frame, inside, clip(gable(BACK, 0), 1, 4.72, 1), [0, 0, 1], BOARDS, HONEY, { along: 1, holes });
  const within = facing([0, 0, 1], [0, 0, BACK]);
  for (const { r, y } of windows) surround(frame, within, r[0], r[1], y[0], y[1], 0.12, 0.03, WALNUT);
  beam(frame, [0, crest(-9.7) - 0.8, -9.7], [0, crest(9.8) - 0.8, 9.8], 0.24, 0.42, RIB);
  for (const z of TRUSSES) truss(kit, z);

  // The chimney's breast, borne on a great cedar mantel over the hearth, with the falcon on it.
  beam(frame, [-1.75, 4.78, -7.22], [1.75, 4.78, -7.22], 0.76, 0.34, WALNUT);
  clad(frame, (a, b) => [a, b, -6.95], [[-1.15, 4.95], [1.15, 4.95], [1.15, 9.44], [0, 10.7], [-1.15, 9.44]], [0, 0, 1], GRANITE, WHITE);
  for (const d of SIDES) clad(frame, (a, b) => [d * 1.15, b, a], rect(BACK, 4.95, -6.95, 9.44), [d, 0, 0], GRANITE, WHITE);
  art.seed = 0.3;
  kestrel(art, facing([0, 0, 1], [0, 0, -6.95]), 8, 1.4, 0.1);
  art.seed = 0;

  // To the road: smoked cedar behind the name and the falcon, over a granite plinth.
  const road = facing([0, 0, -1], [0, 0, REAR]);
  clad(frame, (a, b) => [a, b, REAR], gable(REAR, 0.9), [0, 0, -1], BOARDS, SMOKE, { along: 1, holes });
  cuboid(frame, [-4.75, 0, -7.98], [4.75, 1.15, -7.8], GRANITE, WHITE);
  beam(frame, [-4.75, 1.2, -7.87], [4.75, 1.2, -7.87], 0.22, 0.1, SLAB, { f: PLAIN });
  for (const o of windows) casement(kit, road, o);
  name(kit, road, 2.04);
  art.seed = 0.6;
  kestrel(art, road, 4.5, 1.6, 0.11);

  // To the sea: the name on a tie beam high over the way in, and the great falcon hovering in the truss above it.
  const sea = facing([0, 0, 1], [0, 0, 8]);
  beam(frame, [-5.02, 4.7, 7.82], [5.02, 4.7, 7.82], 0.3, 0.3, RIB);
  name(kit, sea, 4.9);
  art.seed = 0.6;
  kestrel(art, sea, 8.1, 2, 0.14, 0.35);
  art.seed = 0.25;
  picture(art, facing([0, 0, -1], [0, 0, 7.99]), -4.1, 4.1, 5.16, 5.76, 0.002, FRIEZE);
  // A line of light under the ridge.
  art.seed = 1.8;
  beam(art, [0, crest(BACK) - 1.025, BACK], [0, crest(7.6) - 1.025, 7.6], 0.08, 0.03, LAMP, { f: PLAIN, skip: 'te' });
  art.seed = 0;
  for (const z of CHANDELIERS) chandelier(kit, z);

  // Things on the walls, clear of the bar's stretch of the western one.
  const [west, east] = [facing([1, 0, 0], [-HALL, 0, 0]), facing([-1, 0, 0], [HALL, 0, 0])];
  const hang = (p: Place, r: number, y: number, w: number, h: number, cell: Cell) => {
    art.seed = 0.08;
    picture(art, p, r - w / 2, r + w / 2, y, y + h, 0.035, cell);
    art.seed = 0;
    surround(frame, p, r - w / 2, r + w / 2, y, y + h, 0.09, 0.035, WALNUT);
  };
  hang(east, -2.8, 1.75, 2.75, 1.7, TEXTILE);
  hang(east, 1.42, 1.55, 1.7, 2.03, POSTER);
  hang(west, 6.1, 1.55, 1.7, 2.03, POSTER);
  hang(west, -5.4, 1.75, 2.1, 1.3, TEXTILE);
  // A pair of old skis, crossed.
  for (const k of SIDES) {
    const [a, b] = [east(5.5 - k * 0.55, 1.5, 0.05 + k * 0.018), east(5.5 + k * 0.55, 3.7, 0.05 + k * 0.018)];
    beam(frame, a, b, 0.03, 0.11, HONEY, { ref: [0, 0, k] });
    beam(metal, mix(a, b, 0.42), mix(a, b, 0.52), 0.05, 0.14, COPPER, { f: PLAIN, ref: [0, 0, k] });
  }
  floor(kit);
}

/** The name, 8.2 m long with its foot at y, on a walnut board edged in brass. */
function name({ frame, metal, art }: Kit, p: Place, y: number): void {
  beam(frame, p(-4.14, y + 0.56, 0.045), p(4.14, y + 0.56, 0.045), 0.1, 1.16, WALNUT);
  surround(metal, p, -4.08, 4.08, y + 0.02, y + 1.1, 0.045, 0.092, BRASS, PLAIN);
  art.seed = 1.1;
  picture(art, p, -4.1, 4.1, y, y + 1.12, 0.1, SIGN);
  art.seed = 0;
}

/** Twelve lengths of iron in a ring under three rods, and six tall lamps on it. */
function chandelier({ metal, art }: Kit, z: number): void {
  const on = (k: number, r: number, y: number): V => [Math.cos((k * Math.PI) / 6) * r, y, z + Math.sin((k * Math.PI) / 6) * r];
  for (let k = 0; k < 12; k++) {
    beam(metal, on(k, 1.25, 4.8), on(k + 1, 1.25, 4.8), 0.06, 0.13, IRON, { f: PLAIN, skip: 'e' });
    if (k % 4 === 0) beam(metal, on(k, 1.25, 4.8), [0, 6.2, z], 0.035, 0.035, IRON, { f: PLAIN, skip: 'e' });
    if (k % 2 === 1) continue;
    art.seed = 2.4;
    beam(art, on(k, 1.25, 4.88), on(k, 1.25, 5.24), 0.15, 0.15, LAMP, { f: PLAIN });
    art.seed = 0;
    beam(metal, on(k, 1.25, 4.7), on(k, 1.25, 4.89), 0.2, 0.2, BRASS, { f: PLAIN });
  }
  beam(metal, [0, 6.15, z], [0, crest(z) - 0.95, z], 0.05, 0.05, IRON, { f: PLAIN, skip: 'e' });
}

/** Oak within a brass line and a border of slate, and a compass of the mountain let into it under the southern lamp. */
function floor({ frame, metal, art }: Kit): void {
  const at: Plane = (a, b) => [a, FLOOR, b];
  const [m, z] = [1.6, CHANDELIERS[1]];
  clad(frame, at, rect(-HALL, BACK, HALL, 8), UP, FLAGS, WHITE, { holes: [[-4, 4, -6.5, 7]] });
  clad(metal, at, rect(-4, -6.5, 4, 7), UP, PLAIN, BRASS, { holes: [[-3.94, 3.94, -6.44, 6.94]] });
  clad(frame, at, rect(-3.94, -6.44, 3.94, 6.94), UP, BOARDS, OAK, { along: 1, holes: [[-m, m, z - m, z + m]] });
  art.quad(-m, FLOOR, z + m, m, FLOOR, z + m, m, FLOOR, z - m, -m, FLOOR, z - m, cellUv(MEDALLION), WHITE);
}

// ---------------------------------------------------------------------------
// Light

/** The lamps as x, y, z and power: the chandeliers, the ridge's line, the lanterns, and what washes the gables and the names. */
const LAMPS: ReadonlyArray<readonly [number, number, number, number]> = [
  ...CHANDELIERS.map((z) => [0, 4.95, z, 13] as const),
  ...[-5.6, -0.7, 4, 8.8].map((z) => [0, 6.7, z, 6] as const),
  ...SIDES.flatMap((d) => SIDES.flatMap((end) => [[d * 6.68, 2.65, end * 7.95, 1.1], [d * 13.52, 2.65, end * 7.95, 1.1], [d * WING.x, 4.7, end * 8.5, 3]] as const)),
  ...SIDES.map((d) => [d * 2.2, 3.5, -8.7, 2] as const),
];

/** A batch's geometry with each vertex's light in aGlow: its own (the builder's seed) and what the lamps throw on it. */
function lit(g: GeoBuilder): THREE.BufferGeometry {
  const geo = g.build();
  const [p, n, own] = [geo.getAttribute('position'), geo.getAttribute('normal'), geo.getAttribute('aSeed')];
  const glow = new Float32Array(p.count);
  for (let i = 0; i < p.count; i++) {
    let light = own.getX(i);
    for (const [x, y, z, power] of LAMPS) {
      const [dx, dy, dz] = [x - p.getX(i), y - p.getY(i), z - p.getZ(i)];
      const d2 = dx * dx + dy * dy + dz * dz;
      const cos = (n.getX(i) * dx + n.getY(i) * dy + n.getZ(i) * dz) / Math.sqrt(d2 + 1e-6);
      if (cos > 0) light += (power * cos) / (d2 + 0.3 * power + 0.4);
    }
    glow[i] = light;
  }
  geo.deleteAttribute('aSeed');
  geo.setAttribute('aGlow', new THREE.BufferAttribute(glow, 1));
  return geo;
}

// ---------------------------------------------------------------------------
/** Builds the lodge with its centre at (x, z) on level ground at y; what it returns lights it (`night` 0 to 1). */
export function buildKestrelLodge(view: CountryView, x: number, z: number, y: number): (night: number) => void {
  view.city.overhangs.add(x - 5.0, z - 7.6, x + 5.0, z + 9.1, y + 4.43);
  const kit: Kit = { frame: new GeoBuilder(true, true), metal: new GeoBuilder(true, true), art: new GeoBuilder(true, true), panes: new GeoBuilder(true, true) };
  roofs(kit);
  for (const d of SIDES) {
    for (const end of SIDES) wingGable(kit, d, end);
    flank(kit, d);
  }
  hall(kit);

  const [map, art] = [materialSheet(), artSheet()];
  view.city.kitTextures.push(map, art);
  const glow = { value: 0 };
  const add = (g: GeoBuilder, part: string, shadow: boolean, look: THREE.MeshStandardMaterialParameters) => {
    const mat = new THREE.MeshStandardMaterial({ name: `kestrel-lodge-${part}`, vertexColors: true, ...look });
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uLodgeGlow = glow;
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nattribute float aGlow;\nvarying float vGlow;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvGlow = aGlow;');
      shader.fragmentShader = '#define GTA7_GLOW_THROUGH_FOG\n' + shader.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform float uLodgeGlow;\nvarying float vGlow;')
        .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * vec3( 1.0, 0.79, 0.52 ) * vGlow * uLodgeGlow;');
      // The skyline's fog, so that the gables keep their outline from the city as the mountain does.
      patchBuildingFog(shader, view.city.buildingU);
    };
    mat.customProgramCacheKey = () => 'gta7-kestrel-lodge';
    view.add(lit(g).translate(x, y, z), mat, { name: mat.name, shadow, split: false });
  };
  add(kit.frame, 'timber', true, { map, bumpMap: map, bumpScale: 1.1, roughness: 0.82 });
  add(kit.metal, 'metal', true, { map, roughness: 0.44, metalness: 0.45 });
  add(kit.art, 'art', false, { map: art, roughness: 0.62 });
  add(kit.panes, 'glass', false, { map: art, color: 0xa9c4cc, roughness: 0.07, metalness: 0.8, transparent: true, opacity: 0.17, depthWrite: false });

  // The lamps are on by day too, faintly, so that the rooms and the hall look warm from the snow outside.
  const light = (night: number) => {
    glow.value = 0.092 + 0.475 * night;
  };
  light(0);
  return light;
}
