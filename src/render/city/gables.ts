// The narrow brick houses under steep gables (world/gables.ts lays them out): a canted bay over two floors, or a shop built out
// before it, a porch with steps, sash windows, and one of three gables with painted bargeboards. The walls are the street kit's
// bricks and its windows, the rest goes into the houses' roofs and trim, so a row adds no kind of draw.

import { BOUND_HIGH, DOOR_IN, GARDEN, gardenOf, inFrom, type Gabled } from '../../world/gables';
import { hashInts, type Building, type Rect, type Side } from '../../world/layout';
import { tierWalls, wallPoint, type TierWallFrame } from '../cityArchitecture';
import type { GeoBuilder, RGB } from '../geo';
import { scaleRgb } from '../geo';
import { facadeSeed } from '../textures';
import { between, PATCH, put, slab, Walls, type P3 } from './brickwork';
import { roofPlane, type HouseBuilders } from './houses';
import { ironFace } from './ironwork';

type Frame = TierWallFrame;

/** Slates, as multiples of the shingles' scan. */
const SLATES: readonly RGB[] = [[0.5, 0.52, 0.58], [0.62, 0.63, 0.68], [0.46, 0.44, 0.47], [0.56, 0.6, 0.6]];
/** Bargeboards, bays and porches: creams first, then the old dark greens, oxbloods and browns. */
const PAINTS: readonly RGB[] = [[0.72, 0.68, 0.56], [0.72, 0.68, 0.56], [0.78, 0.77, 0.72], [0.045, 0.09, 0.062], [0.17, 0.035, 0.028], [0.5, 0.4, 0.2], [0.09, 0.075, 0.06], [0.1, 0.14, 0.17]];
/** What a painted house is painted, as it comes out (linear), and what the buff brick under it reflects. */
const WALL_PAINTS: readonly RGB[] = [[0.56, 0.54, 0.48], [0.13, 0.18, 0.21], [0.25, 0.3, 0.22], [0.52, 0.44, 0.29], [0.3, 0.3, 0.29]];
const BUFF: RGB = [0.36, 0.3, 0.225];
/** On the streets' red brick: a century of soot, darker and browner. */
export const OLD_RED: RGB = [0.66, 0.74, 0.8];
const ONE: RGB = [1, 1, 1];
const STONE: RGB = [0.42, 0.38, 0.31];
const STEP: RGB = [0.4, 0.39, 0.36];
const IRON: RGB = [0.03, 0.032, 0.034];

/** Over the pavement (m): the ground floor, the sills' patches of the two floors, the string course; and the steps' and the porch's depth. */
export const GABLED_SILL = 0.56;
const FOOT = [1.02, 4.12] as const;
const SHOP_FOOT = 4.75;
const STRING = 3.62;
const BAY_TOP = 6.72;
const PORCH = 1.3;
const STEPS = 3;
const TREAD = 0.3;
/** The bay: from the house's edge, its width, how far it stands out, and how much of its width each slanted side takes. */
const BAY = { in: 0.4, w: 3.05, out: 0.78, cant: 0.72 } as const;
/** Behind the front wall: the ridge of a roof along the street. */
const RIDGE_IN = 4.4;
const RAKE = 0.32;

/** A house's own number 0..1 for choice `k`. */
const own = (b: Building, k: number) => hashInts(b.id, k, 0x6ab1) / 4294967296;
const pick = <T>(b: Building, k: number, l: readonly T[]): T => l[Math.floor(own(b, k) * l.length)]!;

/** The wall a gabled house is drawn in, as a multiple of its brick. */
export function gabledColor(b: Building): RGB {
  const shade = 0.88 + 0.2 * own(b, 1);
  if (!b.gabled!.painted) {
    const c = b.gabled!.wall === 0 ? OLD_RED : ONE;
    return [c[0] * shade, c[1] * shade * (0.97 + 0.05 * own(b, 2)), c[2] * shade * (0.95 + 0.08 * own(b, 3))];
  }
  const p = pick(b, 4, WALL_PAINTS);
  return [(p[0] / BUFF[0]) * shade, (p[1] / BUFF[1]) * shade, (p[2] / BUFF[2]) * shade];
}

/** The front wall of the house itself (behind the shop), and where along it the door's middle stands. */
export function gabledFront(b: Building): { wl: Frame; door: number } {
  const wl = tierWalls(b.tiers[b.tiers.length - 1]!).find((f) => f.side === b.parcel!.fronts[0])!;
  return { wl, door: b.gabled!.flip ? DOOR_IN : wl.len - DOOR_IN };
}

/** Where a house's steps and path lie before its door, in its plan, for the lawn to keep off. */
export function gabledPath(b: Building): Rect {
  const { wl, door } = gabledFront(b);
  const [ax, , az] = wallPoint(wl, door - 0.9, 0, 0);
  const [bx, , bz] = wallPoint(wl, door + 0.9, GARDEN, 0);
  return { minX: Math.min(ax, bx), minZ: Math.min(az, bz), maxX: Math.max(ax, bx), maxZ: Math.max(az, bz) };
}

/** A gable's painted boards up both rakes: middle `m`, `half` wide at the height `y0`, its point at `y1`, on the plane `o` out; scalloped or sawn along their lower edge, with a finial over them. */
function bargeboards(g: GeoBuilder, f: Frame, m: number, half: number, y0: number, y1: number, o: number, c: RGB, sawn: boolean, finial: boolean): void {
  const out: P3 = [-f.uz, 0, f.ux];
  const deep = 0.26;
  for (const k of [-1, 1]) {
    const at = (t: number, dy: number, oo: number): P3 => wallPoint(f, m + k * half * (1 - t), o + oo, y0 + (y1 - y0) * t + dy);
    put(g, [at(0, -deep, 0), at(1, -deep, 0), at(1, 0.03, 0), at(0, 0.03, 0)], out, c);
    put(g, [at(0, -deep, 0), at(1, -deep, 0), at(1, -deep, -0.06), at(0, -deep, -0.06)], [0, -1, 0], scaleRgb(c, 0.75));
    put(g, [at(0, -0.05, 0.04), at(1, -0.05, 0.04), at(1, 0.05, 0.04), at(0, 0.05, 0.04)], out, scaleRgb(c, 1.08));
    // The cut edge.
    const n = Math.max(4, Math.round(Math.hypot(half, y1 - y0) / 0.42));
    for (let i = 0; i < n; i++) {
      const [a, b] = [i / n, (i + 1) / n];
      const low = -deep - 0.17;
      if (sawn) put(g, [at(a, -deep, 0), at(b, -deep, 0), at((a + b) / 2, low, 0)], out, c);
      else put(g, [at(a, -deep, 0), at(b, -deep, 0), at(a + (b - a) * 0.72, low, 0), at(a + (b - a) * 0.28, low, 0)], out, c);
    }
  }
  if (finial) {
    slab(g, f, m - 0.045, m + 0.045, o - 0.05, o + 0.04, y1 - 0.95, y1 + 0.75, c, true);
    slab(g, f, m - 0.09, m + 0.09, o - 0.09, o + 0.08, y1 + 0.12, y1 + 0.24, c, true);
    // A collar across the point.
    const w = half * 0.3;
    slab(g, f, m - w, m + w, o - 0.03, o + 0.02, y1 - (y1 - y0) * 0.3 - 0.07, y1 - (y1 - y0) * 0.3 + 0.05, c, true);
  }
}

/** The bay over two floors: three sides of brick with a window in each on both floors, painted cornices and a lead-grey roof. */
function bay(h: HouseBuilders, walls: Walls, wl: Frame, s0: number, y0: number, paint: RGB, slate: RGB): void {
  const { w, out, cant } = BAY;
  const pts = [[s0, 0], [s0 + cant, out], [s0 + w - cant, out], [s0 + w, 0]] as const;
  const sides = [0, 1, 2].map((k) => between(wl, pts[k]!, pts[k + 1]!));
  for (const [k, f] of sides.entries()) {
    const width = k === 1 ? f.len : f.len * 0.98;
    walls.storey(f, 0, f.len, y0, y0 + STRING, y0 + FOOT[0], 0, [f.len / 2], width);
    walls.storey(f, 0, f.len, y0 + STRING, y0 + BAY_TOP, y0 + FOOT[1], 1, [f.len / 2], width);
    // Cornices over both floors, mitred well enough by running a little past the corners, and a stone base.
    for (const [a, b, o, c] of [[STRING - 0.16, STRING + 0.12, 0.1, paint], [STRING + 0.1, STRING + 0.17, 0.16, scaleRgb(paint, 1.05)], [BAY_TOP - 0.26, BAY_TOP, 0.12, paint], [BAY_TOP - 0.04, BAY_TOP + 0.05, 0.22, scaleRgb(paint, 1.05)], [0, 0.42, 0.05, STONE]] as const) {
      slab(h.trim, f, -o * 0.42, f.len + o * 0.42, -0.02, o, y0 + a, y0 + b, c, a > 0);
    }
  }
  const top = y0 + BAY_TOP + 0.04;
  const eave = [[s0 - 0.12, 0.02], [s0 + cant - 0.1, out + 0.22], [s0 + w - cant + 0.1, out + 0.22], [s0 + w + 0.12, 0.02]] as const;
  const head = [[s0 + cant * 0.9, 0], [s0 + w - cant * 0.9, 0]] as const;
  const e = eave.map(([s, o]) => wallPoint(wl, s, o, top));
  const r = head.map(([s, o]) => wallPoint(wl, s, o, top + 0.6));
  roofPlane(h.shingles, [e[0]!, e[1]!, r[0]!], slate);
  roofPlane(h.shingles, [e[1]!, e[2]!, r[1]!, r[0]!], slate);
  roofPlane(h.shingles, [e[2]!, e[3]!, r[1]!], slate);
}

/** Steps up to the door, a deck on a brick foot, two posts and a small gable over it, a railing down the steps, the path. */
function porch(h: HouseBuilders, walls: Walls, wl: Frame, s: number, y0: number, paint: RGB, slate: RGB, sawn: boolean): void {
  const half = 0.94;
  const deck = y0 + GABLED_SILL;
  walls.pier(wl, s - half, s + half, 0, PORCH, y0, deck - 0.09);
  slab(h.trim, wl, s - half - 0.05, s + half + 0.05, 0, PORCH + 0.05, deck - 0.09, deck, STEP, true);
  for (let i = 0; i < STEPS - 1; i++) slab(h.trim, wl, s - 0.66, s + 0.66, PORCH, PORCH + TREAD * (STEPS - 1 - i), y0, y0 + (GABLED_SILL * (i + 1)) / STEPS, scaleRgb(STEP, 0.94 + 0.06 * i));
  slab(h.trim, wl, s - 0.62, s + 0.62, PORCH + TREAD * (STEPS - 1), GARDEN, y0 - 0.05, y0 + 0.025, scaleRgb(STEP, 0.9));
  const head = deck + 2.42;
  for (const k of [-1, 1]) {
    const p = s + k * (half - 0.1);
    slab(h.trim, wl, p - 0.06, p + 0.06, PORCH - 0.18, PORCH - 0.06, deck, head, paint);
    slab(h.trim, wl, p - 0.1, p + 0.1, PORCH - 0.22, PORCH - 0.02, deck, deck + 0.5, paint);
    slab(h.trim, wl, p - 0.1, p + 0.1, PORCH - 0.22, PORCH - 0.02, head - 0.1, head, paint, true);
    // Brackets into the beam.
    const c = [wallPoint(wl, p - k * 0.06, PORCH - 0.12, head - 0.42), wallPoint(wl, p - k * 0.06, PORCH - 0.12, head), wallPoint(wl, p - k * 0.46, PORCH - 0.12, head)] as const;
    put(h.trim, c, [-wl.uz, 0, wl.ux], paint);
    slab(h.trim, wl, p - 0.05, p + 0.05, 0, PORCH - 0.06, head, head + 0.18, paint, true);
    ironFace(h.iron, 'pickets', wallPoint(wl, p, 0.02, deck), wallPoint(wl, p, PORCH - 0.2, deck), wallPoint(wl, p, PORCH - 0.2, deck + 0.9), wallPoint(wl, p, 0.02, deck + 0.9), IRON);
    const [r, foot] = [s + k * 0.7, PORCH + TREAD * STEPS - 0.1];
    ironFace(h.iron, 'pickets', wallPoint(wl, r, PORCH, deck - 0.02), wallPoint(wl, r, foot, y0), wallPoint(wl, r, foot, y0 + 0.9), wallPoint(wl, r, PORCH, deck + 0.88), IRON);
  }
  slab(h.trim, wl, s - half, s + half, PORCH - 0.2, PORCH - 0.04, head, head + 0.2, paint, true);
  slab(h.trim, wl, s - half + 0.05, s + half - 0.05, 0, PORCH - 0.18, head + 0.15, head + 0.18, scaleRgb(paint, 0.9), true);
  const [reach, y, top] = [half + 0.24, head + 0.14, head + 0.98];
  for (const k of [-1, 1]) roofPlane(h.shingles, [wallPoint(wl, s + k * reach, PORCH + 0.16, y), wallPoint(wl, s, PORCH + 0.16, top), wallPoint(wl, s, 0, top), wallPoint(wl, s + k * reach, 0, y)], slate);
  put(h.trim, [wallPoint(wl, s - half, PORCH - 0.04, head + 0.2), wallPoint(wl, s + half, PORCH - 0.04, head + 0.2), wallPoint(wl, s, PORCH - 0.04, top - 0.06)], [-wl.uz, 0, wl.ux], scaleRgb(paint, 0.93));
  bargeboards(h.trim, wl, s, reach, y, top, PORCH + 0.17, paint, sawn, false);
}

/** What stands round a front garden: railings on a kerb of stone, or a low wall under a coping; the hedges are the wedges'. */
function gardenBounds(h: HouseBuilders, walls: Walls, b: Building): void {
  const garden = gardenOf(b);
  if (garden?.bound !== 'iron' && garden?.bound !== 'brick') return;
  const y0 = b.tiers[0]!.y0;
  const top = y0 + BOUND_HIGH[garden.bound];
  for (const [ax, az, bx, bz] of garden.lines) {
    const len = Math.hypot(bx - ax, bz - az);
    const f: Frame = { side: 'S', x0: ax, z0: az, ux: (bx - ax) / len, uz: (bz - az) / len, len, u: 0 };
    if (garden.bound === 'brick') {
      walls.pier(f, 0, len, -0.11, 0.11, y0 - 0.02, top - 0.07);
      slab(h.trim, f, -0.03, len + 0.03, -0.15, 0.15, top - 0.07, top, STONE, true);
    } else {
      slab(h.trim, f, 0, len, -0.09, 0.09, y0 - 0.02, y0 + 0.12, STEP);
      ironFace(h.iron, 'pickets', wallPoint(f, 0, 0, y0 + 0.12), wallPoint(f, len, 0, y0 + 0.12), wallPoint(f, len, 0, top), wallPoint(f, 0, 0, top), IRON);
      for (const s of [0.03, len - 0.03]) slab(h.trim, f, s - 0.03, s + 0.03, -0.03, 0.03, y0, top + 0.1, IRON);
    }
  }
}

/** A side no house stands against. */
export interface OpenEnd {
  side: Side;
  /** Kept bare for a painted advertisement (ghostSigns.ts). */
  advert: boolean;
}

/** Everything of a gabled house but its shop front and its door leaf. `facing`: its brick's batch. */
export function drawGabled(h: HouseBuilders, facing: GeoBuilder, b: Building, color: RGB, night: number, ends: readonly OpenEnd[] = []): void {
  const t = b.tiers[b.tiers.length - 1]!;
  const { form, flip, shop } = b.gabled as Gabled;
  const { wl, door } = gabledFront(b);
  const w = wl.len;
  const ground = b.tiers[0]!.y0;
  const [y0, eave] = [t.y0, t.y1];
  const deep = wl.ux !== 0 ? t.maxZ - t.minZ : t.maxX - t.minX;
  const slate = pick(b, 5, SLATES);
  const paint = pick(b, 6, PAINTS);
  const sawn = own(b, 7) < 0.5;
  // The windows are fitted under the seed's roof: over every gable, as they are placed by hand.
  const walls = new Walls(facing, color, facadeSeed(eave + 9, night), ground);
  const rise = Math.min(4.5, form === 0 ? w * 0.75 : 4.2) + 0.5 * own(b, 8);
  const ridge = eave + rise;
  const s0 = flip ? w - BAY.in - BAY.w : BAY.in;
  const over = s0 + BAY.w / 2;

  // The street front.
  if (shop) {
    walls.storey(wl, 0, w, y0, eave, ground + SHOP_FOOT, 1, w > 5.9 ? [w * 0.18, w / 2, w * 0.82] : [w * 0.27, w * 0.73], Math.min(PATCH.w, w * 0.3));
  } else {
    walls.rect(wl, 0, w, y0, y0 + FOOT[1]);
    walls.storey(wl, 0, w, y0 + FOOT[1], eave, y0 + FOOT[1], 1, [door + (flip ? 0.12 : -0.12)]);
    bay(h, walls, wl, s0, y0, paint, slate);
    porch(h, walls, wl, door, y0, paint, slate, sawn);
    const [a, c] = flip ? [0, s0] : [s0 + BAY.w, w];
    slab(h.trim, wl, a, c, -0.02, 0.06, y0 + STRING + 0.02, y0 + STRING + 0.16, STONE, true);
    slab(h.trim, wl, a, c, -0.02, 0.05, y0, y0 + 0.42, STONE);
  }

  gardenBounds(h, walls, b);

  // The sides and the back: a side that stands free has windows, the others are party walls.
  for (const f of tierWalls(t)) {
    if (f.side === wl.side) continue;
    const back = f.ux === -wl.ux && f.uz === -wl.uz;
    const end = ends.find((e) => e.side === f.side);
    // How far along this wall `o` m behind the front is, whichever end of it the street is at.
    const ahead = Math.hypot(f.x0 - wl.x0, f.z0 - wl.z0) < 0.01 || Math.hypot(f.x0 - wl.x0 - wl.ux * w, f.z0 - wl.z0 - wl.uz * w) < 0.01;
    const behind = (o: number) => (ahead ? o : f.len - o);
    const crest = Math.min(RIDGE_IN, deep * 0.45);
    const first = shop ? ground + SHOP_FOOT : y0 + FOOT[1];
    const at = back ? [f.len * 0.28, f.len * 0.72] : !end || end.advert ? [] : [2.1, 6.7, 10.9].filter((o) => o < f.len - 1.2).map(behind);
    if (shop) walls.storey(f, 0, f.len, y0, eave, first, 1, at);
    else {
      walls.storey(f, 0, f.len, y0, y0 + STRING, y0 + FOOT[0], 0, back ? [] : at);
      walls.storey(f, 0, f.len, y0 + STRING, eave, first, 1, at);
    }
    // Under a roof along the street its ends stand up to the ridge.
    if (!back && form > 0) {
      walls.blank(f, [[0, 0, eave], [f.len, 0, eave], [behind(crest), 0, ridge - 0.02]]);
    }
    if (!end) continue;
    // A free end: courses of stone round it, a plinth, and the chimney's breast up to the ridge.
    if (!shop) {
      if (!end.advert) slab(h.trim, f, 0, f.len, -0.02, 0.06, y0 + STRING + 0.02, y0 + STRING + 0.16, STONE, true);
      slab(h.trim, f, 0, f.len, -0.02, 0.05, y0, y0 + 0.42, STONE);
    }
    slab(h.trim, f, 0, f.len, -0.02, 0.07, eave - 0.2, eave - 0.05, STONE, true);
    if (end.advert || form === 0) continue;
    const m = behind(crest);
    const shoulder = eave - 0.9;
    walls.pier(f, m - 0.75, m + 0.75, 0, 0.36, y0, shoulder);
    walls.blank(f, [[m - 0.75, 0.36, shoulder], [m + 0.75, 0.36, shoulder], [m + 0.45, 0.2, shoulder + 0.7], [m - 0.45, 0.2, shoulder + 0.7]]);
    for (const k of [-1, 1]) walls.blank(f, [[m + k * 0.75, 0, shoulder], [m + k * 0.75, 0.36, shoulder], [m + k * 0.45, 0.2, shoulder + 0.7], [m + k * 0.45, 0, shoulder + 0.7]]);
    walls.pier(f, m - 0.45, m + 0.45, 0, 0.2, shoulder + 0.7, ridge + 0.55);
    walls.pier(f, m - 0.45, m + 0.45, -0.5, 0.2, ridge - 0.2, ridge + 0.55);
    slab(h.trim, f, m - 0.53, m + 0.53, -0.58, 0.28, ridge + 0.53, ridge + 0.67, STONE, true);
  }

  const at = (s: number, o: number, y: number) => wallPoint(wl, s, o, y);
  const rear = tierWalls(t).find((f) => f.ux === -wl.ux && f.uz === -wl.uz)!;
  const out: P3 = [-wl.uz, 0, wl.ux];
  if (form === 0) {
    // One roof from the street to the garden, a gable at each end.
    const m = w / 2;
    for (const e of [0, w]) roofPlane(h.shingles, [at(e, RAKE, eave), at(m, RAKE, ridge), at(m, -deep - 0.2, ridge), at(e, -deep - 0.2, eave)], slate);
    slab(h.shingles, wl, m - 0.12, m + 0.12, -deep - 0.2, RAKE, ridge - 0.06, ridge + 0.04, scaleRgb(slate, 0.8));
    for (const f of [wl, rear]) {
      walls.blank(f, [[0, 0, eave], [w, 0, eave], [w / 2, 0, ridge]]);
      walls.window(f, w / 2, eave + 0.02, 2, 1.7, 2.35, 0.02);
    }
    bargeboards(h.trim, wl, m, w / 2, eave, ridge, RAKE, paint, sawn, true);
    slab(h.trim, wl, 0, w, -0.02, 0.07, eave - 0.2, eave - 0.05, STONE, true);
  } else {
    const inn = Math.min(RIDGE_IN, deep * 0.45);
    const slope = rise / inn;
    const half = 1.85;
    roofPlane(h.shingles, [at(0, 0.3, eave - 0.3 * slope), at(w, 0.3, eave - 0.3 * slope), at(w, -inn, ridge), at(0, -inn, ridge)], slate);
    roofPlane(h.shingles, [at(0, -deep - 0.25, eave - 0.1), at(w, -deep - 0.25, eave - 0.1), at(w, -inn, ridge), at(0, -inn, ridge)], slate);
    slab(h.shingles, wl, 0, w, -inn - 0.12, -inn + 0.12, ridge - 0.06, ridge + 0.05, scaleRgb(slate, 0.8));
    // The gable over the bay, as high as the ridge behind it.
    const top = ridge - 0.12;
    const c = Math.min(Math.max(over, half), w - half);
    walls.blank(wl, [[c - half, 0.02, eave - 0.6], [c + half, 0.02, eave - 0.6], [c + half, 0.02, eave], [c - half, 0.02, eave]]);
    walls.blank(wl, [[c - half, 0.02, eave], [c + half, 0.02, eave], [c, 0.02, top]]);
    walls.window(wl, c, eave - 0.05, 2, 1.36, 2.2, 0.035);
    for (const k of [-1, 1]) roofPlane(h.shingles, [at(c + k * half, 0.36, eave), at(c, 0.36, top), at(c, -(top - eave) / slope, top), at(c + k * half, 0, eave)], slate);
    bargeboards(h.trim, wl, c, half + 0.05, eave - 0.1, top, 0.37, paint, sawn, true);
    // The gutter along what is left of the eaves.
    const [e0, e1] = flip ? [0, c - half - 0.05] : [c + half + 0.05, w];
    if (e1 - e0 > 0.4) {
      const y = eave - 0.3 * slope;
      slab(h.trim, wl, e0, e1, -0.02, 0.26, y - 0.2, y - 0.03, paint, true);
      slab(h.trim, wl, e0, e1, 0.26, 0.38, y - 0.11, y + 0.01, scaleRgb(paint, 0.9), true);
    }
    const d = flip ? (c - half) / 2 : (c + half + w) / 2;
    if (form === 2 && w - 2 * half > 1.7) {
      // A dormer beside it.
      const [foot, tall, hw] = [0.75, 1.5, 0.62];
      const o = -foot / slope;
      const y = eave + foot;
      walls.window(wl, d, y, 3, hw * 2, tall, o);
      for (const k of [-1, 1]) {
        put(h.trim, [at(d + k * hw, o, y), at(d + k * hw, o, y + tall), at(d + k * hw, -(foot + tall) / slope, y + tall)], [k * wl.ux, 0, k * wl.uz], paint);
        roofPlane(h.shingles, [at(d + k * (hw + 0.16), o + 0.2, y + tall - 0.1), at(d, o + 0.2, y + tall + 0.6), at(d, -(foot + tall + 0.6) / slope, y + tall + 0.6), at(d + k * (hw + 0.16), -(foot + tall - 0.1) / slope, y + tall - 0.1)], slate);
      }
      put(h.trim, [at(d - hw, o, y + tall), at(d + hw, o, y + tall), at(d, o, y + tall + 0.56)], out, paint);
      bargeboards(h.trim, wl, d, hw + 0.16, y + tall - 0.1, y + tall + 0.6, o + 0.21, paint, sawn, false);
    }
  }

  // A chimney by the wall next door, two pots on it.
  const cs = flip ? 0.55 : w - 0.55;
  const co = form === 0 ? -deep * 0.35 : -Math.min(RIDGE_IN, deep * 0.45) - 0.5;
  const head = ridge + 0.9;
  walls.pier(wl, cs - 0.42, cs + 0.42, co - 0.28, co + 0.28, eave - 0.2, head);
  slab(h.trim, wl, cs - 0.5, cs + 0.5, co - 0.36, co + 0.36, head - 0.02, head + 0.14, STONE, true);
  for (const k of [-0.2, 0.2]) slab(h.trim, wl, cs + k - 0.1, cs + k + 0.1, co - 0.1, co + 0.1, head + 0.14, head + 0.52, [0.36, 0.17, 0.1]);
  facing.seed = 0;
}

/** The roof of a shop built out before its house, with a low parapet. */
export function shopLid(h: HouseBuilders, roofs: GeoBuilder, b: Building, color: RGB): void {
  const t = b.tiers[0]!;
  const front = b.parcel!.fronts[0]!;
  const r = inFrom(t, front, 0, GARDEN);
  roofs.flat(r.minX, r.minZ, r.maxX, r.maxZ, t.y1 - 0.12, { kind: 'world', scale: 6 }, [0.27, 0.26, 0.25]);
  const wl = tierWalls(t).find((f) => f.side === front)!;
  slab(h.trim, wl, 0, wl.len, -0.25, 0.1, t.y1 - 0.14, t.y1 + 0.04, scaleRgb(color, 0.4), true);
}
