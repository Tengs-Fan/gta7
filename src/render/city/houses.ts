// The house streets with the street kit: boarded, rendered and brick houses under shingled roofs with gutters, cross gables,
// dormers and brick chimneys; porches with turned-out steps, garages with their drives, paths and three kinds of side fence. All drawn over the
// boxes the sim makes of the houses; which house gets what comes from a hash of its id, so nothing here draws from a layout rng.

import * as THREE from 'three';
import { planRect, type PlanRect } from '../../world/frame';
import { hashInts, type Building, type CityLayout, type Rect, type Side, type Tier } from '../../world/layout';
import { houseFence, housePorch, lotsOf, unit, type HouseLot } from './houseLots';
import { assets } from '../assets';
import { tierWalls, wallBox, wallPoint, type TierWallFrame, type WallGap } from '../cityArchitecture';
import { GeoBuilder, scaleRgb, type RGB, type UvMode } from '../geo';
import { FACADE_CELL, FACADE_COLS, FACADE_ROWS, HOUSE_SILL, facadeSeed } from '../textures';
import { withBuildingFog, type BuildingUniforms } from './facadeShader';
import { ironFace } from './ironwork';

/** What the houses' parts are drawn with. */
export interface HouseBuilders {
  /** Painted timber: trim, posts, soffits. */
  trim: GeoBuilder;
  shingles: GeoBuilder;
  masonry: GeoBuilder;
  iron: GeoBuilder;
}

export const houseBuilders = (trim: GeoBuilder, iron: GeoBuilder): HouseBuilders => ({ trim, iron, shingles: new GeoBuilder(true), masonry: new GeoBuilder(true) });

const SHINGLE_TILE = 4.2;
const BRICK_TILE = 1.4;
/** Tab shingles as they weather: charcoal, brown, grey, russet, driftwood, green-grey (multiples of the scan's grey). */
const SHINGLES: readonly RGB[] = [[0.62, 0.63, 0.68], [1.05, 0.82, 0.66], [1.02, 1.02, 1.04], [1.25, 0.7, 0.54], [1.35, 1.2, 1.0], [0.72, 0.82, 0.74]];
const TRIMS: readonly RGB[] = [[0.84, 0.83, 0.79], [0.84, 0.83, 0.79], [0.72, 0.68, 0.58], [0.3, 0.28, 0.26]];
const DOORS: readonly RGB[] = [[0.7, 0.69, 0.66], [0.55, 0.52, 0.46], [0.34, 0.24, 0.16], [0.24, 0.27, 0.29]];
const CONCRETE: RGB = [0.52, 0.51, 0.48];

type P3 = readonly [number, number, number];

/** A roof plane through three or four corners, its shingles' courses level and climbing, whichever way round the corners go. */
export function roofPlane(g: GeoBuilder, p: readonly P3[], color: RGB): void {
  const [a, b] = p as [P3, P3];
  const c = p[2]!;
  const u = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
  const n = u.cross(new THREE.Vector3(c[0] - a[0], c[1] - a[1], c[2] - a[2])).normalize();
  const q = n.y < 0 ? [...p].reverse() : [...p];
  if (n.y < 0) n.negate();
  const across = new THREE.Vector3(n.z, 0, -n.x).normalize();
  const up = new THREE.Vector3().crossVectors(n, across);
  const uv = q.flatMap((v) => [(v[0] * across.x + v[2] * across.z) / SHINGLE_TILE, (v[0] * up.x + v[1] * up.y + v[2] * up.z) / SHINGLE_TILE]);
  if (q.length === 3) g.tri(...q[0]!, ...q[1]!, ...q[2]!, uv, color);
  else g.quad(...q[0]!, ...q[1]!, ...q[2]!, ...q[3]!, uv, color);
}

/** Blank wall (no windows) in the house's own facing: FACADE cells past BLANK_V have none. */
export const BLANK_V = 1000;

/** The same wall without its windows. */
export function blankUv<T extends UvMode>(uv: T): T {
  return uv.kind === 'facade' ? { ...uv, offV: uv.offV + BLANK_V } : uv;
}
function blankWall(g: GeoBuilder, p: readonly P3[], out: readonly [number, number], y: number, color: RGB): void {
  const { w, h } = FACADE_CELL.house;
  const [a, b, c] = p as [P3, P3, P3];
  const n = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]).cross(new THREE.Vector3(c[0] - a[0], c[1] - a[1], c[2] - a[2]));
  const q = n.x * out[0] + n.z * out[1] < 0 ? [...p].reverse() : [...p];
  const uv = q.flatMap((v) => [(v[0] * out[1] - v[2] * out[0]) / (w * FACADE_COLS), BLANK_V + (v[1] - y) / (h * FACADE_ROWS)]);
  if (q.length === 3) g.tri(...q[0]!, ...q[1]!, ...q[2]!, uv, color);
  else g.quad(...q[0]!, ...q[1]!, ...q[2]!, ...q[3]!, uv, color);
}

/** One of the facade's own windows, its opening 1.58 m wide and 1.59 m tall, in a patch of wall `s` along and `o` out of a frame, its foot `y`. */
const WINDOW_W = 2.1;
const WINDOW_H = 2.0;
export function windowPatch(g: GeoBuilder, wl: TierWallFrame, s: number, o: number, y: number, night: number, color: RGB): void {
  const { w, h } = FACADE_CELL.house;
  // Column 1 of the lowest row has a window; the patch shows 0.22 m under its opening.
  const u0 = (1.5 * w - WINDOW_W / 2) / (w * FACADE_COLS), u1 = (1.5 * w + WINDOW_W / 2) / (w * FACADE_COLS);
  const lift = 0.44;
  const v0 = lift / (h * FACADE_ROWS), v1 = (lift + WINDOW_H) / (h * FACADE_ROWS);
  g.seed = facadeSeed(y + 6, night);
  g.quad(...wallPoint(wl, s - WINDOW_W / 2, o, y), ...wallPoint(wl, s + WINDOW_W / 2, o, y), ...wallPoint(wl, s + WINDOW_W / 2, o, y + WINDOW_H), ...wallPoint(wl, s - WINDOW_W / 2, o, y + WINDOW_H), [u0, v0, u1, v0, u1, v1, u0, v1], color);
}

const EAVE = 0.5;
const RAKE = 0.35;

/** The roof over tier `t`: `facing` is the wall's own batch and colour, `front` the street side. */
export function houseRoof(h: HouseBuilders, facing: GeoBuilder, t: Tier, b: Building, color: RGB, night: number, front: Side | null): void {
  const w = t.maxX - t.minX, d = t.maxZ - t.minZ;
  const rise = Math.min(w, d) * 0.35;
  const y = t.y1;
  const shingle = SHINGLES[Math.floor(unit(b, 4) * SHINGLES.length)]!;
  const trim = TRIMS[Math.floor(unit(b, 5) * TRIMS.length)]!;
  const alongX = w >= d;
  const frames = tierWalls(t);
  // The two eave walls and the two gable walls.
  const eaves = frames.filter((f) => (f.ux !== 0) === alongX);
  const gables = frames.filter((f) => (f.ux !== 0) !== alongX);
  const half = Math.min(w, d) / 2;
  const slope = rise / half;
  const eaveY = y - EAVE * slope;
  const seed = facadeSeed(y + rise + 1, night);
  const blank = (p: readonly P3[], wl: TierWallFrame): void => {
    facing.seed = seed;
    blankWall(facing, p, [-wl.uz, wl.ux], y, color);
  };
  /** Boards 0.2 m deep up a rake from (s0, y0) to (s1, y1) on the plane `o` out, with a lighter shingle mould on top. */
  const barge = (wl: TierWallFrame, s0: number, y0: number, s1: number, y1: number, o: number): void => {
    for (const [lo, hi, oo, k] of [[-0.24, -0.02, 0, 1], [-0.05, 0.035, 0.03, 1.06]] as const) {
      const p = [wallPoint(wl, s0, o + oo, y0 + lo), wallPoint(wl, s1, o + oo, y1 + lo), wallPoint(wl, s1, o + oo, y1 + hi), wallPoint(wl, s0, o + oo, y0 + hi)] as const;
      const q = s1 > s0 ? p : [p[1], p[0], p[3], p[2]] as const;
      h.trim.quad(...q[0], ...q[1], ...q[2], ...q[3], [0, 0, 1, 0, 1, 1, 0, 1], scaleRgb(trim, k));
      // The board's underside.
      const i = [wallPoint(wl, s0, o - 0.05, y0 + lo), wallPoint(wl, s1, o - 0.05, y1 + lo)] as const;
      const r = s1 > s0 ? [i[0], i[1], p[1], p[0]] as const : [i[1], i[0], p[0], p[1]] as const;
      h.trim.quad(...r[0], ...r[1], ...r[2], ...r[3], [0, 0, 1, 0, 1, 1, 0, 1], scaleRgb(trim, 0.8));
    }
  };
  for (const wl of eaves) {
    roofPlane(h.shingles, [wallPoint(wl, -RAKE, EAVE, eaveY), wallPoint(wl, wl.len + RAKE, EAVE, eaveY), wallPoint(wl, wl.len + RAKE, -half, y + rise), wallPoint(wl, -RAKE, -half, y + rise)], shingle);
    // Fascia, a K-section gutter on it, and the boxed soffit back to the wall.
    wallBox(h.trim, wl, -RAKE, wl.len + RAKE, EAVE - 0.06, EAVE - 0.02, eaveY - 0.24, eaveY - 0.01, trim, true);
    wallBox(h.trim, wl, -RAKE - 0.02, wl.len + RAKE + 0.02, EAVE - 0.02, EAVE + 0.09, eaveY - 0.14, eaveY - 0.03, scaleRgb(trim, 0.96), true);
    wallBox(h.trim, wl, -RAKE - 0.02, wl.len + RAKE + 0.02, EAVE + 0.06, EAVE + 0.11, eaveY - 0.055, eaveY - 0.02, trim, true);
    wallBox(h.trim, wl, -RAKE, wl.len + RAKE, -0.02, EAVE - 0.05, eaveY - 0.22, eaveY - 0.2, scaleRgb(trim, 0.9), true);
    // A frieze board under the soffit.
    wallBox(h.trim, wl, 0, wl.len, -0.02, 0.035, eaveY - 0.44, eaveY - 0.2, trim);
    // Downpipes: out of the gutter, back to the wall and down it, near both ends.
    for (const s of [0.24, wl.len - 0.24]) {
      wallBox(h.trim, wl, s - 0.04, s + 0.04, 0.02, EAVE + 0.02, eaveY - 0.3, eaveY - 0.22, trim, true);
      if (b.tiers.length === 1) wallBox(h.trim, wl, s - 0.04, s + 0.04, 0.02, 0.09, t.y0 + 0.12, eaveY - 0.24, trim);
      if (b.tiers.length === 1) wallBox(h.trim, wl, s - 0.045, s + 0.045, 0.02, 0.3, t.y0 + 0.06, t.y0 + 0.13, trim, true);
    }
  }
  const attic = rise > 2.75;
  for (const wl of gables) {
    const m = wl.len / 2;
    blank([wallPoint(wl, 0, 0, y), wallPoint(wl, wl.len, 0, y), wallPoint(wl, m, 0, y + rise)], wl);
    for (const s of [-1, 1]) barge(wl, m + s * (half + EAVE), eaveY, m, y + rise, RAKE);
    if (attic) {
      windowPatch(facing, wl, m, 0.02, y + 0.12, night, color);
    } else {
      wallBox(h.trim, wl, m - 0.34, m + 0.34, -0.02, 0.05, y + rise * 0.36, y + rise * 0.36 + 0.62, trim, true);
      for (let k = 0; k < 6; k++) wallBox(h.trim, wl, m - 0.27, m + 0.27, 0.03, 0.055 + 0.012, y + rise * 0.36 + 0.08 + k * 0.08, y + rise * 0.36 + 0.115 + k * 0.08, scaleRgb(trim, 0.55), true);
    }
  }
  // The ridge's own course of shingles.
  const ridge = eaves[0]!;
  wallBox(h.shingles, ridge, -RAKE, ridge.len + RAKE, -half - 0.13, -half + 0.13, y + rise - 0.06, y + rise + 0.03, scaleRgb(shingle, 0.85));

  const street = eaves.find((f) => f.side === front);
  // Where the roof plane over the street eave is `up` over the wall's top, metres in from the wall.
  const inAt = (up: number) => up / slope;
  const crossW = street && street.len > 10.5 && unit(b, 6) < 0.55 ? Math.min(6.4, street.len * 0.42) : 0;
  let crossAt = 0;
  if (street && crossW > 0) {
    // A cross gable over one end of the front, flush with the wall.
    const wl = street;
    crossAt = unit(b, 7) < 0.5 ? crossW / 2 + 0.9 : wl.len - crossW / 2 - 0.9;
    const up = Math.min(rise * 0.94, (crossW / 2) * Math.max(slope, 0.72));
    const steep = up / (crossW / 2);
    blank([wallPoint(wl, crossAt - crossW / 2, 0.015, y - 0.5), wallPoint(wl, crossAt + crossW / 2, 0.015, y - 0.5), wallPoint(wl, crossAt + crossW / 2, 0.015, y), wallPoint(wl, crossAt - crossW / 2, 0.015, y)], wl);
    blank([wallPoint(wl, crossAt - crossW / 2, 0.015, y), wallPoint(wl, crossAt + crossW / 2, 0.015, y), wallPoint(wl, crossAt, 0.015, y + up)], wl);
    const face = EAVE + 0.16;
    for (const s of [-1, 1]) {
      const e = crossAt + s * (crossW / 2 + 0.35);
      const ey = y - 0.35 * steep;
      roofPlane(h.shingles, [wallPoint(wl, e, face, ey), wallPoint(wl, crossAt, face, y + up), wallPoint(wl, crossAt, -inAt(up), y + up), wallPoint(wl, e, -inAt(ey - y), ey)], shingle);
      barge(wl, e, ey, crossAt, y + up, face);
    }
    wallBox(h.shingles, wl, crossAt - 0.12, crossAt + 0.12, -inAt(up), face, y + up - 0.05, y + up + 0.03, scaleRgb(shingle, 0.85));
    if (up > 2.2) windowPatch(facing, wl, crossAt, 0.03, y - 0.25, night, color);
    else wallBox(h.trim, wl, crossAt - 0.3, crossAt + 0.3, 0, 0.06, y + up * 0.3, y + up * 0.3 + 0.55, scaleRgb(trim, 0.7), true);
  }
  if (street && rise > 3 && (crossW === 0 || street.len > 15)) {
    // Dormers, one to a window's place, clear of the cross gable.
    const wl = street;
    const foot = 0.45;
    const o = -inAt(foot);
    const top = foot + WINDOW_H;
    const n = Math.max(1, Math.min(3, Math.floor(wl.len / 5.5)));
    for (let i = 0; i < n; i++) {
      const s = (wl.len * (i + 0.5)) / n;
      if (crossW > 0 && Math.abs(s - crossAt) < crossW / 2 + 1.7) continue;
      windowPatch(facing, wl, s, o, y + foot, night, color);
      const up = Math.min(0.62, rise - top - 0.08);
      blank([wallPoint(wl, s - WINDOW_W / 2, o, y + top), wallPoint(wl, s + WINDOW_W / 2, o, y + top), wallPoint(wl, s, o, y + top + up)], wl);
      for (const k of [-1, 1]) {
        const e = s + (k * WINDOW_W) / 2;
        // The cheek, a triangle back to where the roof takes it in.
        const p = [wallPoint(wl, e, o, y + foot), wallPoint(wl, e, o, y + top), wallPoint(wl, e, -inAt(top), y + top)] as const;
        facing.seed = seed;
        blankWall(facing, p, [k * wl.ux, k * wl.uz], y, color);
        const r = s + k * (WINDOW_W / 2 + 0.2);
        const ry = y + top - (0.2 * up) / (WINDOW_W / 2);
        roofPlane(h.shingles, [wallPoint(wl, r, o + 0.25, ry), wallPoint(wl, s, o + 0.25, y + top + up), wallPoint(wl, s, -inAt(top + up), y + top + up), wallPoint(wl, r, -inAt(ry - y), ry)], shingle);
        barge(wl, r, ry, s, y + top + up, o + 0.25);
        wallBox(h.trim, wl, e - 0.06, e + 0.06, o - 0.03, o + 0.03, y + foot, y + top, trim);
      }
    }
  }
  if (unit(b, 8) < 0.8) {
    // A chimney of brick through the back slope, corbelled at its head, a clay pot on it.
    const wl = eaves.find((f) => f !== street) ?? eaves[1]!;
    const s = wl.len * (unit(b, 9) < 0.5 ? 0.2 : 0.78);
    const o = -half * 0.62;
    const brick = (s0: number, s1: number, o0: number, o1: number, y0: number, y1: number, c: RGB) => {
      const [ax, , az] = wallPoint(wl, s0, o0, 0), [bx, , bz] = wallPoint(wl, s1, o1, 0);
      h.masonry.box(Math.min(ax, bx), y0, Math.min(az, bz), Math.max(ax, bx), y1, Math.max(az, bz), { uv: { kind: 'world', scale: BRICK_TILE }, color: c, bottom: true });
    };
    const head = y + rise + 0.75;
    brick(s - 0.42, s + 0.42, o - 0.3, o + 0.3, y, head, [1, 1, 1]);
    brick(s - 0.47, s + 0.47, o - 0.35, o + 0.35, head - 0.22, head - 0.08, [0.95, 0.95, 0.95]);
    wallBox(h.trim, wl, s - 0.5, s + 0.5, o - 0.38, o + 0.38, head, head + 0.07, CONCRETE, true);
    wallBox(h.trim, wl, s - 0.13, s + 0.13, o - 0.13, o + 0.13, head + 0.07, head + 0.38, [0.4, 0.2, 0.13]);
  }
}

/** Corner boards on a boarded house's walls. */
export function cornerBoards(h: HouseBuilders, t: Tier, b: Building, open: WallGap | null = null): void {
  const trim = TRIMS[Math.floor(unit(b, 5) * TRIMS.length)]!;
  for (const wl of tierWalls(t)) {
    for (const [s0, s1] of [[-0.03, 0.13], [wl.len - 0.13, wl.len + 0.03]] as const) wallBox(h.trim, wl, s0, s1, 0, 0.03, t.y0 + HOUSE_SILL, t.y1 - 0.1, trim);
    for (const [s0, s1] of open?.side === wl.side ? [[0, open.s0], [open.s1, wl.len]] as const : [[0, wl.len]] as const) wallBox(h.trim, wl, s0, s1, 0, 0.035, t.y0 + HOUSE_SILL, t.y0 + HOUSE_SILL + 0.18, trim, true);
  }
}

/**
 * The front of a house: its porch, a garage door where its wall is long enough, the drive and path to the street, and what
 * stands along the lot's side. `door` is where the front door stands, `floorTop` the ground floor's.
 */
export function houseFront(h: HouseBuilders, L: HouseLot, door: { x: number; z: number }, floorTop: number): void {
  const b = L.building;
  const t = b.tiers[0]!;
  const wl = tierWalls(t).find((f) => f.side === L.front)!;
  const gap = L.front === 'N' ? t.minZ - L.lot.minZ : L.front === 'S' ? L.lot.maxZ - t.maxZ : L.front === 'E' ? L.lot.maxX - t.maxX : t.minX - L.lot.minX;
  const doorS = (door.x - wl.x0) * wl.ux + (door.z - wl.z0) * wl.uz;
  const trim = TRIMS[Math.floor(unit(b, 5) * TRIMS.length)]!;
  const shingle = SHINGLES[Math.floor(unit(b, 4) * SHINGLES.length)]!;
  const porch = housePorch(b, wl.len, gap);
  const y0 = t.y0;
  const deck = y0 + HOUSE_SILL;
  const garage = garageAt(b, wl.len, doorS);
  let s0 = porch.style === 'portico' ? doorS - porch.half : wl.len / 2 - porch.half;
  let s1 = porch.style === 'portico' ? doorS + porch.half : wl.len / 2 + porch.half;
  if (garage !== null) {
    if (garage < doorS) s0 = Math.max(s0, garage + 1.9);
    else s1 = Math.min(s1, garage - 1.9);
  }
  s0 = Math.min(s0, doorS - 1.2);
  s1 = Math.max(s1, doorS + 1.2);
  const D = porch.depth;
  // The deck: boards over a skirt, two steps before the door.
  wallBox(h.trim, wl, s0, s1, 0, D, y0 - 0.02, deck - 0.05, scaleRgb(trim, 0.8));
  const WOOD: RGB = [0.33, 0.27, 0.22];
  for (let o = 0; o < D - 0.02; o += 0.145) wallBox(h.trim, wl, s0 - 0.04, s1 + 0.04, o, Math.min(o + 0.135, D + 0.04), deck - 0.05, deck, scaleRgb(WOOD, 0.88 + 0.24 * (hashInts(b.id, Math.round(o * 100)) / 4294967296)));
  wallBox(h.trim, wl, doorS - 0.85, doorS + 0.85, D, D + 0.32, y0 - 0.02, y0 + HOUSE_SILL / 2, CONCRETE);
  // Posts on plinths under a beam; a rail between them but before the door.
  const head = Math.min(floorTop - 0.35, y0 + 2.75);
  const n = Math.max(1, Math.round((s1 - s0) / 2.6));
  const posts = Array.from({ length: n + 1 }, (_, i) => s0 + 0.12 + ((s1 - s0 - 0.24) * i) / n).filter((s) => porch.style === 'portico' || Math.abs(s - doorS) > 0.95);
  for (const s of posts) {
    wallBox(h.trim, wl, s - 0.075, s + 0.075, D - 0.2, D - 0.05, deck, head, trim);
    wallBox(h.trim, wl, s - 0.11, s + 0.11, D - 0.235, D - 0.015, deck, deck + 0.18, trim);
    wallBox(h.trim, wl, s - 0.11, s + 0.11, D - 0.235, D - 0.015, head - 0.12, head, trim, true);
  }
  wallBox(h.trim, wl, s0, s1, D - 0.22, D - 0.03, head, head + 0.24, trim, true);
  for (const s of [s0 + 0.045, s1 - 0.205]) wallBox(h.trim, wl, s, s + 0.16, 0, D - 0.03, head, head + 0.24, trim, true);
  const rail = (sa: number, oa: number, sb: number, ob: number) =>
    ironFace(h.iron, 'balusters', wallPoint(wl, sa, oa, deck + 0.02), wallPoint(wl, sb, ob, deck + 0.02), wallPoint(wl, sb, ob, deck + 0.9), wallPoint(wl, sa, oa, deck + 0.9), trim);
  const o = D - 0.125;
  if (porch.style === 'veranda') {
    for (let i = 0; i + 1 < posts.length; i++) {
      const [a, c] = [posts[i]!, posts[i + 1]!];
      if (a < doorS && c > doorS) {
        for (const [p, q] of [[a, doorS - 0.95], [doorS + 0.95, c]] as const) if (q - p > 0.35) rail(p, o, q, o);
      } else rail(a, o, c, o);
    }
    for (const s of [s0 + 0.12, s1 - 0.12]) rail(s, 0.02, s, o);
  }
  // The ceiling, and the roof over it: a lean-to over a veranda, a small gable over a portico.
  const under = head + 0.22;
  wallBox(h.trim, wl, s0 + 0.05, s1 - 0.05, 0, D - 0.1, under - 0.02, under, scaleRgb(trim, 0.92), true);
  const over = 0.3;
  if (porch.style === 'veranda') {
    const back = Math.min(floorTop + 0.45, under + 0.75);
    const front = under + 0.06;
    roofPlane(h.shingles, [wallPoint(wl, s0 - over, D + over, front), wallPoint(wl, s1 + over, D + over, front), wallPoint(wl, s1 + over, 0, back), wallPoint(wl, s0 - over, 0, back)], shingle);
    wallBox(h.trim, wl, s0 - over, s1 + over, D + over - 0.05, D + over - 0.01, front - 0.17, front - 0.005, trim, true);
    wallBox(h.trim, wl, s0 - over, s1 + over, D + over - 0.01, D + over + 0.09, front - 0.13, front - 0.03, trim, true);
    wallBox(h.trim, wl, s0 - over, s1 + over, D - 0.05, D + over - 0.04, front - 0.17, front - 0.15, scaleRgb(trim, 0.88), true);
    for (const s of [s0 - over + 0.02, s1 + over - 0.02]) {
      const p = [wallPoint(wl, s, 0, under - 0.1), wallPoint(wl, s, D + over, front - 0.17), wallPoint(wl, s, D + over, front), wallPoint(wl, s, 0, back)] as const;
      const q = s < doorS ? p : [p[1], p[0], p[3], p[2]] as const;
      h.trim.quad(...q[0], ...q[1], ...q[2], ...q[3], [0, 0, 1, 0, 1, 1, 0, 1], trim);
    }
  } else {
    const m = (s0 + s1) / 2, half = (s1 - s0) / 2 + over;
    const top = under + 0.04 + half * 0.5;
    for (const k of [-1, 1]) {
      roofPlane(h.shingles, [wallPoint(wl, m + k * half, D + 0.2, under + 0.04), wallPoint(wl, m, D + 0.2, top), wallPoint(wl, m, 0, top), wallPoint(wl, m + k * half, 0, under + 0.04)], shingle);
      const p = [wallPoint(wl, m + k * half, D + 0.21, under - 0.1), wallPoint(wl, m, D + 0.21, top - 0.14), wallPoint(wl, m, D + 0.21, top + 0.03), wallPoint(wl, m + k * half, D + 0.21, under + 0.07)] as const;
      const q = k < 0 ? p : [p[1], p[0], p[3], p[2]] as const;
      h.trim.quad(...q[0], ...q[1], ...q[2], ...q[3], [0, 0, 1, 0, 1, 1, 0, 1], trim);
    }
    const p = [wallPoint(wl, s0, D - 0.04, under), wallPoint(wl, s1, D - 0.04, under), wallPoint(wl, m, D - 0.04, top - 0.08)] as const;
    h.trim.tri(...p[0], ...p[1], ...p[2], [0, 0, 1, 0, 0.5, 1], scaleRgb(trim, 0.94));
  }
  if (garage !== null) garageDoor(h.trim, wl, garage, y0, DOORS[Math.floor(unit(b, 10) * DOORS.length)]!, trim);
  for (const r of pavedOf(L, doorS)) h.trim.box(r.minX, y0 - 0.05, r.minZ, r.maxX, y0 + 0.025, r.maxZ, { uv: { kind: 'unit' }, color: CONCRETE });
  sideFence(h, L, y0);
}

/** Where along the front wall the garage door's middle stands, over a window's place of the ground floor's grid, or null. */
function garageAt(b: Building, len: number, doorS: number): number | null {
  if (len < 11.5 || unit(b, 11) > 0.62) return null;
  const cw = FACADE_CELL.house.w;
  const end = unit(b, 12) < 0.5 ? -1 : 1;
  for (const k of [end, -end]) {
    const room = k < 0 ? doorS : len - doorS;
    const cells = Math.floor((room - 1.75) / cw);
    if (cells >= 1 && cells * cw >= 3.4) return doorS + k * cells * cw;
  }
  return null;
}

/** A sectional door 2.9 m wide of four rows of pressed panels, its top row glazed, in a cased opening. */
function garageDoor(g: GeoBuilder, wl: TierWallFrame, s: number, y0: number, color: RGB, trim: RGB): void {
  const W = 1.45, H = 2.35;
  // It covers the window the wall's grid has here.
  wallBox(g, wl, s - W - 0.16, s + W + 0.16, 0, 0.1, y0, y0 + H + 0.18, trim);
  wallBox(g, wl, s - W - 0.22, s + W + 0.22, 0, 0.17, y0 + H + 0.14, y0 + H + 0.21, trim, true);
  const row = H / 4;
  for (let r = 0; r < 4; r++) {
    const y = y0 + 0.02 + r * row;
    wallBox(g, wl, s - W, s + W, 0.05, 0.105, y, y + row - 0.02, color);
    for (let c = 0; c < 4; c++) {
      const a = s - W + 0.1 + (c * (2 * W - 0.1)) / 4;
      const e = a + (2 * W - 0.1) / 4 - 0.1;
      if (r === 3) wallBox(g, wl, a, e, 0.05, 0.11, y + 0.12, y + row - 0.13, [0.035, 0.045, 0.05]);
      else wallBox(g, wl, a, e, 0.05, 0.118, y + 0.1, y + row - 0.12, scaleRgb(color, 1.05), true);
    }
  }
}

/** The drive and the path to the door, over the lawn. */
function pavedOf(L: HouseLot, doorS: number): Rect[] {
  const b = L.building;
  const t = b.tiers[0]!;
  const wl = tierWalls(t).find((f) => f.side === L.front)!;
  const gap = L.front === 'N' ? t.minZ - L.lot.minZ : L.front === 'S' ? L.lot.maxZ - t.maxZ : L.front === 'E' ? L.lot.maxX - t.maxX : t.minX - L.lot.minX;
  const strip = (s0: number, s1: number, o0: number): Rect => {
    const [ax, , az] = wallPoint(wl, s0, o0, 0), [bx, , bz] = wallPoint(wl, s1, gap, 0);
    return { minX: Math.min(ax, bx), minZ: Math.min(az, bz), maxX: Math.max(ax, bx), maxZ: Math.max(az, bz) };
  };
  const out: Rect[] = [];
  const from = housePorch(b, wl.len, gap).depth + 0.3;
  if (gap - from > 0.3) out.push(strip(doorS - 0.6, doorS + 0.6, from));
  const garage = garageAt(b, wl.len, doorS);
  if (garage !== null) out.push(strip(garage - 1.6, garage + 1.6, 0));
  return out;
}

/** Every lot's paving, for the lawns' blades to keep off; the door taken in the middle of its wall, where the layout puts it to within a step. */
export function housePaving(layout: CityLayout): PlanRect[] {
  return lotsOf(layout).flatMap((l) => {
    const t = l.building.tiers[0]!;
    return pavedOf(l, (l.front === 'N' || l.front === 'S' ? t.maxX - t.minX : t.maxZ - t.minZ) / 2).map((r) => planRect(l.building.frame, r));
  });
}

/** Board or chain-link fencing down the lot's side, from the front wall's line back (chain link from the front edge). */
function sideFence(h: HouseBuilders, L: HouseLot, y0: number): void {
  const kind = houseFence(L.building);
  if (kind !== 'boards' && kind !== 'chain') return;
  const alongZ = L.front === 'N' || L.front === 'S';
  const r = L.lot;
  const b = L.building.rect;
  let [a, e] = alongZ ? [r.minZ + 0.4, r.maxZ - 0.4] : [r.minX + 0.4, r.maxX - 0.4];
  if (kind === 'boards') {
    if (L.front === 'N') a = b.minZ + 0.6;
    if (L.front === 'S') e = b.maxZ - 0.6;
    if (L.front === 'W') a = b.minX + 0.6;
    if (L.front === 'E') e = b.maxX - 0.6;
  }
  const at = alongZ ? r.maxX - 0.12 : r.maxZ - 0.12;
  const box = (p0: number, p1: number, q0: number, q1: number, ya: number, yb: number, c: RGB): void =>
    alongZ ? h.trim.box(at + q0, ya, p0, at + q1, yb, p1, { uv: { kind: 'unit' }, color: c }) : h.trim.box(p0, ya, at + q0, p1, yb, at + q1, { uv: { kind: 'unit' }, color: c });
  const n = Math.max(1, Math.round((e - a) / 2.4));
  const step = (e - a) / n;
  if (kind === 'chain') {
    const STEEL: RGB = [0.4, 0.41, 0.41];
    for (let i = 0; i <= n; i++) box(a + i * step - 0.025, a + i * step + 0.025, -0.025, 0.025, y0, y0 + 1.25, STEEL);
    const p = (s: number, y: number): P3 => (alongZ ? [at, y, s] : [s, y, at]);
    ironFace(h.iron, 'mesh', p(a, y0 + 0.03), p(e, y0 + 0.03), p(e, y0 + 1.2), p(a, y0 + 1.2), STEEL);
    return;
  }
  // Cedar gone grey, every board its own length and tone.
  const tone = 0.7 + 0.5 * unit(L.building, 13);
  for (let i = 0; i <= n; i++) box(a + i * step - 0.05, a + i * step + 0.05, -0.05, 0.05, y0, y0 + 1.8, scaleRgb([0.3, 0.25, 0.2], tone));
  for (const y of [0.35, 1.45]) box(a, e, 0.02, 0.06, y0 + y, y0 + y + 0.09, scaleRgb([0.3, 0.25, 0.2], tone));
  let k = 0;
  for (let s = a; s < e - 0.05; s += 0.15, k++) {
    const v = hashInts(L.building.id, k, 0xfe9c) / 4294967296;
    box(s, Math.min(s + 0.143, e), 0, 0.022, y0 + 0.04, y0 + 1.76 + 0.05 * v, scaleRgb([0.36, 0.3, 0.24], tone * (0.78 + 0.44 * v)));
  }
}

export function shingleMaterial(bu: BuildingUniforms): THREE.MeshStandardMaterial {
  return scanned('shingles', 'gta7-shingles', bu, 0.82);
}
export function masonryMaterial(bu: BuildingUniforms): THREE.MeshStandardMaterial {
  return scanned('red_brick', 'gta7-house-brick', bu, 1.15);
}
/** A wall or roof in a scan, tinted by its vertices. */
export function scanned(set: string, key: string, bu: BuildingUniforms, gain: number): THREE.MeshStandardMaterial {
  const tex = (map: string) => {
    // These scans load independently of the street kit. A late roof map
    // can still use its vertex tint and whichever channels have arrived.
    const t = assets.texture(`tex.${set}.${map}`)?.clone();
    if (!t) return null;
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = 8;
    t.needsUpdate = true;
    return t;
  };
  const mat = new THREE.MeshStandardMaterial({ map: tex('albedo'), normalMap: tex('normal'), roughnessMap: tex('orm'), vertexColors: true, side: THREE.DoubleSide, shadowSide: THREE.BackSide });
  mat.color.setScalar(gain);
  return withBuildingFog(mat, key, bu);
}
