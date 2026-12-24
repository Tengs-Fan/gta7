// Which shop stands behind each street front, how a wall is split into fronts, and where the doors are: what the renderer
// draws (render/city/storefronts.ts, buildings.ts) and what the people go in and out by (world/shopDoors.ts). It comes out of
// the layout alone, whichever plan the streets follow.

import { clamp } from '../core/math';
import { toWorld } from './frame';
import { hashInts, type Building, type CityLayout, type Side } from './layout';
import type { PlaceKind, Places } from './shops';

/**
 * What the choice of a front needs to know of each shop the atlas holds, in its order (render/textures/storefront.ts SHOPS,
 * held against it by tests/unit/shop_doors.test.ts): its own awning's colour (-1 without one), whether it is a beach's, whether
 * it goes on a street, and whether its door is at the front's left end.
 */
export interface ShopKind { readonly name: string; readonly awning: number; readonly beach: boolean; readonly street: boolean; readonly doorLeft: boolean }
const kind = (name: string, awning: number, marks: string): ShopKind => ({ name, awning, beach: marks.includes('b'), street: marks.includes('s'), doorLeft: marks.includes('l') });
export const SHOP_KINDS: readonly ShopKind[] = [
  kind('DONUTS', 0xe85a9a, 'sl'),
  kind('PAWN', -1, 's'),
  kind('LAUNDROMAT', 0x3c7fd6, 'sl'),
  kind('POUTINE', 0xf28c28, 'bs'),
  kind('BAIL BONDS', -1, 'sl'),
  kind('SURF SHOP', 0x19a7a0, 'bs'),
  kind('ARCADE', -1, 'bsl'),
  kind('LIQUOR', -1, 's'),
  kind('PHARMACY', -1, 'sl'),
  kind('NAILS', 0xc85fa5, 's'),
  kind('CAFE', 0x6b3f2a, 'bsl'),
  kind('PIZZA', 0x2f9e44, 'bs'),
  kind('VINYL', -1, 'sl'),
  kind('PHONES', -1, 's'),
  kind('TATTOO', -1, 'bsl'),
  kind('DELI', 0x1e7b46, 's'),
  kind('BAR', 0x7b1e1e, 'bsl'),
  kind('DINER', 0xc0392b, 'bs'),
  kind('GUNS', -1, ''),
];

/** A front's own width (m), and where on it a shop's door has its middle, from the left. */
const FRONT_W = 6.5;
const DOOR_IN = 1;
export function shopDoorU(shop: number): number {
  return (SHOP_KINDS[shop]!.doorLeft ? DOOR_IN : FRONT_W - DOOR_IN) / FRONT_W;
}

export type AwningStyle = 'none' | 'slope' | 'striped' | 'dome' | 'box';

/** Nominal width (m) of a frontage quad: every storefront cell is drawn for 6.5 m of wall. */
const BAY = 6.5;
/** The narrowest quad (m) a door-aware split leaves beside the door. */
const BAY_MIN = 4;
/** The narrowest and widest door quad (m). */
const DOOR_MIN = 5;
const DOOR_MAX = 8;

export interface FrontageSplit {
  /** Quad edges along the wall (m), from 0 to its length. */
  edges: number[];
  /** Index of the door quad (-1: none). */
  door: number;
  /** The door quad is drawn mirrored, which puts its door at 1 - u of its width. */
  mirror: boolean;
}

/**
 * Splits a wall `len` m long into frontage quads about BAY wide. Without a door they are equal.
 * With one, the door quad (its door `u` of the way across it, or mirrored at 1 - u) is placed and
 * sized (DOOR_MIN to DOOR_MAX), and the wall left on either side is split into equal quads no
 * narrower than BAY_MIN. Each metre between the door and `at` costs `pull`, against quads stretched
 * or squeezed away from the BAY their cells are drawn for: a strong pull (2) puts a door at its spot
 * wherever the wall allows; a weak one (0.3) centres a door only where the quads stay near BAY.
 */
export function frontageSplit(len: number, door: { at: number; u: number; pull: number } | null): FrontageSplit {
  const edges = [0];
  if (!door || Math.round(len / BAY) <= 1) {
    pushEven(edges, 0, len, Math.max(1, Math.round(len / BAY)));
    // A single quad: mirroring is the only way to move its door towards the spot.
    const mirror = !!door && Math.abs(len * (1 - door.u) - door.at) < Math.abs(len * door.u - door.at) - 1e-9;
    return { edges, door: door ? 0 : -1, mirror };
  }
  let best = { cost: Infinity, s0: 0, w: BAY, mirror: false };
  for (let k = 0; DOOR_MIN + k * 0.05 <= Math.min(DOOR_MAX, len) + 1e-9; k++) {
    const w = DOOR_MIN + k * 0.05;
    for (const mirror of [false, true]) {
      const u = mirror ? 1 - door.u : door.u;
      // Flush with either end of the wall, or as near the spot as leaves BAY_MIN on both sides.
      const starts = [0, len - w];
      if (len - w - BAY_MIN >= BAY_MIN) starts.push(clamp(door.at - w * u, BAY_MIN, len - w - BAY_MIN));
      for (const s0 of starts) {
        const right = len - s0 - w;
        if (s0 < -1e-6 || right < -1e-6 || (s0 > 1e-6 && s0 < BAY_MIN - 1e-6) || (right > 1e-6 && right < BAY_MIN - 1e-6)) continue;
        const cost = door.pull * Math.abs(s0 + w * u - door.at) + 0.25 * (Math.abs(w - BAY) + stretch(s0, right));
        if (cost < best.cost - 1e-9) best = { cost, s0, w, mirror };
      }
    }
  }
  if (best.s0 > 1e-6) pushEven(edges, 0, best.s0, bays(best.s0));
  const ix = edges.length - 1;
  const end = best.s0 + best.w;
  if (len - end > 1e-6) {
    edges.push(end);
    pushEven(edges, end, len, bays(len - end));
  } else {
    edges.push(len);
  }
  return { edges, door: ix, mirror: best.mirror };
}

/** Appends the far edges of k equal quads from a to b, the last exactly b. */
function pushEven(edges: number[], a: number, b: number, k: number): void {
  for (let i = 1; i < k; i++) edges.push(a + ((b - a) * i) / k);
  edges.push(b);
}

/** How many equal quads a stretch `part` m long beside a door gets: each as near BAY wide as can be, none narrower than BAY_MIN. */
function bays(part: number): number {
  const lo = Math.max(1, Math.floor(part / BAY));
  const hi = Math.max(lo, Math.min(lo + 1, Math.floor(part / BAY_MIN)));
  return Math.abs(part / hi - BAY) < Math.abs(part / lo - BAY) ? hi : lo;
}

/** Mean distance (m) from BAY of the quads of the stretches left and right of a door (0 for none). */
function stretch(left: number, right: number): number {
  let sum = 0;
  let n = 0;
  for (const part of [left, right]) {
    if (part <= 1e-6) continue;
    const k = bays(part);
    sum += k * Math.abs(part / k - BAY);
    n += k;
  }
  return n > 0 ? sum / n : 0;
}

export interface FrontDesign {
  /** Shop atlas cell (SHOP_KINDS index). */
  shop: number;
  awning: AwningStyle;
  /** Awning colour (packed sRGB); -1 with no awning. */
  color: number;
}

export interface ShopFrontage extends FrontDesign {
  building: number;
  side: Side;
  /** Index of the quad along its wall. */
  index: number;
  /** Centre of the quad at the foot of the wall. */
  x: number;
  z: number;
  /** The frontage's seed in thousandths (0-999), as its quads carry it: what varies between fronts of a kind comes from it. */
  seed: number;
}

/** Awning colours offered besides a shop's own. */
const PALETTE = [0xc0392b, 0x1e7b46, 0x1f4e79, 0xf2c14e, 0x6b3f2a, 0x2b2b2b, 0x8e44ad, 0xe67e22, 0x16a085, 0xe85a9a];
const NEUTRAL = [0x2b2b2b, 0x4a4f55, 0x6b3f2a, 0x1f4e79, 0x7b1e1e];

/** The awning styles and colours a shop's front may take, its own colour first. */
export function frontVariants(shop: number): Array<{ awning: AwningStyle; color: number }> {
  const own = SHOP_KINDS[shop]!.awning;
  const out: Array<{ awning: AwningStyle; color: number }> = [];
  if (own >= 0) {
    for (const awning of ['striped', 'slope', 'dome', 'box'] as const) out.push({ awning, color: own });
    for (const c of PALETTE) if (c !== own) for (const awning of ['slope', 'dome', 'striped', 'box'] as const) out.push({ awning, color: c });
  } else {
    out.push({ awning: 'none', color: -1 });
    for (const c of NEUTRAL) for (const awning of ['box', 'slope'] as const) out.push({ awning, color: c });
  }
  return out;
}

const SIDE_INDEX: Record<Side, number> = { N: 0, E: 1, S: 2, W: 3 };
/** Fronts that count as near each other (centre distance, m). */
export const FRONT_REPEAT_DISTANCE = 40;

export function frontKey(b: number, side: Side, i: number): string {
  return `${b}:${side}:${i}`;
}

/**
 * The seed (thousandths, 0-999) of frontage quad `i` on wall `side` of building `b`: the fraction of the `aSeed` the
 * building batch writes on its vertices, read back by the shader.
 */
export function frontSeed(b: number, side: Side, i: number): number {
  return hashInts(hashInts(b, SIDE_INDEX[side], i, 0xf00d), 99) % 1000;
}

/** The street walls of a building's first tier, walked as the ground floor is drawn. */
function walls(b: Building): Array<{ side: Side; x0: number; z0: number; x1: number; z1: number }> {
  const t = b.tiers[0]!;
  return [
    { side: 'S' as Side, x0: t.minX, z0: t.maxZ, x1: t.maxX, z1: t.maxZ },
    { side: 'E' as Side, x0: t.maxX, z0: t.maxZ, x1: t.maxX, z1: t.minZ },
    { side: 'N' as Side, x0: t.maxX, z0: t.minZ, x1: t.minX, z1: t.minZ },
    { side: 'W' as Side, x0: t.minX, z0: t.minZ, x1: t.minX, z1: t.maxZ },
  ].filter((w) => b.groundSides.includes(w.side));
}

const BEACH_SHOPS = SHOP_KINDS.map((s, i) => (s.beach && s.street ? i : -1)).filter((i) => i >= 0);
/** The front (SHOP_KINDS name) of each kind of room. */
const ROOM_SIGN: Readonly<Record<PlaceKind, string>> = { deli: 'DELI', liquor: 'LIQUOR', diner: 'DINER', bar: 'BAR', clothes: 'SURF SHOP', guns: 'GUNS' };
const INLAND_SHOPS = SHOP_KINDS.map((s, i) => (s.name === 'SURF SHOP' || !s.street ? -1 : i)).filter((i) => i >= 0);

/**
 * Every shop frontage in the layout with its design, in a fixed order (building, wall, quad), chosen greedily:
 * a shop not seen within FRONT_REPEAT_DISTANCE if one is left in the district's pool, else the same shop in an
 * awning style and colour not used by that shop within the distance; never the shop of the quad before it. A front with
 * one of `rooms` behind it is that shop's.
 */
export function storefrontPlan(layout: CityLayout, rooms?: Places): ShopFrontage[] {
  const out: ShopFrontage[] = [];
  const cell = FRONT_REPEAT_DISTANCE;
  const grid = new Map<string, ShopFrontage[]>();
  const near = (x: number, z: number): ShopFrontage[] => {
    const gx = Math.floor(x / cell);
    const gz = Math.floor(z / cell);
    const res: ShopFrontage[] = [];
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (const f of grid.get(`${gx + i},${gz + j}`) ?? []) if (Math.hypot(f.x - x, f.z - z) <= cell) res.push(f);
    return res;
  };
  for (const b of layout.buildings) {
    if (b.ground !== 'shops' || b.special === 'gunshop' || b.tiers.length === 0) continue;
    let prev = -1;
    for (const wl of walls(b)) {
      const len = Math.hypot(wl.x1 - wl.x0, wl.z1 - wl.z0);
      const ux = (wl.x1 - wl.x0) / len;
      const uz = (wl.z1 - wl.z0) / len;
      const split = frontageSplit(len, null);
      for (let i = 0; i + 1 < split.edges.length; i++) {
        const mid = (split.edges[i]! + split.edges[i + 1]!) / 2;
        const { x, z } = toWorld(b.frame, wl.x0 + ux * mid, wl.z0 + uz * mid);
        const h = hashInts(b.id, SIDE_INDEX[wl.side], i, 0xf00d);
        const rnd = (k: number) => hashInts(h, k) / 4294967296;
        const room = rooms?.behind(frontKey(b.id, wl.side, i));
        const pool = room ? [SHOP_KINDS.findIndex((o) => o.name === ROOM_SIGN[room.spec.kind])] : b.district === 'beachfront' && rnd(2) < 0.75 ? BEACH_SHOPS : INLAND_SHOPS;
        const start = Math.floor(rnd(3) * pool.length);
        const around = near(x, z);
        let choice: FrontDesign | null = null;
        // First a shop nobody shows nearby, in its usual dress (or another at random).
        for (let k = 0; k < pool.length && !choice; k++) {
          const shop = pool[(start + k) % pool.length]!;
          if (shop === prev || around.some((f) => f.shop === shop)) continue;
          const vs = frontVariants(shop);
          const v = rnd(4) < 0.6 ? vs[0]! : vs[Math.floor(rnd(5) * Math.min(vs.length, 12))]!;
          choice = { shop, ...v };
        }
        // Else the same shop in a dress no nearby front of it wears.
        for (let k = 0; k < pool.length && !choice; k++) {
          const shop = pool[(start + k) % pool.length]!;
          if (shop === prev) continue;
          for (const v of frontVariants(shop)) {
            if (around.some((f) => f.shop === shop && f.awning === v.awning && f.color === v.color)) continue;
            choice = { shop, ...v };
            break;
          }
        }
        if (!choice) choice = { shop: pool[start]!, awning: 'none', color: -1 };
        const f: ShopFrontage = { ...choice, building: b.id, side: wl.side, index: i, x, z, seed: frontSeed(b.id, wl.side, i) };
        out.push(f);
        const key = `${Math.floor(x / cell)},${Math.floor(z / cell)}`;
        let list = grid.get(key);
        if (!list) grid.set(key, (list = []));
        list.push(f);
        prev = f.shop;
      }
    }
  }
  return out;
}
