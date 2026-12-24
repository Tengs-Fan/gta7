// The rows of narrow brick houses in the quarters a plan names (StreetPlan.quarters): each three floors under a steep gable, wall
// to wall with the next, its front garden 3 m deep. On a quarter's market street most have a shop built out over that garden.
// Here is which house is which and what ground it stands on; render/city/gables.ts draws them.

import { CURB_H } from './constants';
import type { Rng } from '../core/rng';
import { IDENTITY } from './frame';
import { hashInts, type Block, type Building, type Rect, type Side } from './layout';
import type { Parcel } from './rows';

/** A block of narrow houses, by one of its cells; along the street called `market` there are shops. */
export interface Quarter {
  bi: number;
  bj: number;
  market?: string;
  /** The three plots about this spot (m) are a car park between the houses. */
  lot?: { x: number; z: number };
}

export interface Gabled {
  /** 0: the whole front is a gable; 1: a gable over the bay window; 2: that and a dormer beside it. */
  form: 0 | 1 | 2;
  /** The bay on the right instead of the left, as seen from the street. */
  flip: boolean;
  /** Which of the brick walls it has: red, dark, buff (which is also what is painted). */
  wall: 0 | 1 | 2;
  painted: boolean;
  shop: boolean;
}

/** The front garden's depth, the house's behind it, and the shop's height with its cornice and to the cornice (m). */
export const GARDEN = 3;
const HOUSE_DEEP = 14;
const SHOP_H = 4.45;
const SHOP_BAND = 4;
/** The narrowest parcel a house goes on (m): what is less is a garden. */
export const GABLED_LEAST = 4.8;
/** Of a market street's houses, how many have a shop; and of all, how many are painted. */
const SHOPS = 0.75;
const PAINTED = 1 / 6;

/** The part of a parcel from `a` to `b` metres in from its front. */
export function inFrom(r: Rect, front: Side, a: number, b: number): Rect {
  switch (front) {
    case 'N': return { ...r, minZ: r.minZ + a, maxZ: r.minZ + b };
    case 'S': return { ...r, minZ: r.maxZ - b, maxZ: r.maxZ - a };
    case 'W': return { ...r, minX: r.minX + a, maxX: r.minX + b };
    case 'E': return { ...r, minX: r.maxX - b, maxX: r.maxX - a };
  }
}

/** The door's middle from the house's edge (m). */
export const DOOR_IN = 1.22;
/** Half the way in to a front garden, and how far from the pavement what bounds it stands (m). */
const WAY = 0.78;
const BOUND = 0.2;

export type GardenBound = 'hedge' | 'iron' | 'brick' | 'open';
/** How high each stands (m). */
export const BOUND_HIGH = { hedge: 0.75, iron: 0.95, brick: 0.62, open: 0 } as const;

export interface Garden {
  bound: GardenBound;
  /** Lines in the house's plan: along the pavement either side of the way in, and down the garden's left side. */
  lines: Array<readonly [ax: number, az: number, bx: number, bz: number]>;
  /** Spots in the plan for a bin and for a bicycle, which stands along (sin rot, cos rot). */
  bin: { x: number; z: number; rot: number } | null;
  bike: { x: number; z: number; rot: number } | null;
}

/** What bounds a gabled house's front garden and what is left standing in it; null where a shop is built over it. */
export function gardenOf(b: Building): Garden | null {
  if (!b.gabled || b.gabled.shop) return null;
  const { minX, maxX, minZ, maxZ } = b.rect;
  const front = b.parcel!.fronts[0]!;
  const lies = front === 'N' || front === 'S';
  const w = lies ? maxX - minX : maxZ - minZ;
  // From the front wall's left end as the street sees it: `s` to the right, `o` out.
  const at = (s: number, o: number): readonly [number, number] => {
    switch (front) {
      case 'S': return [minX + s, maxZ + o];
      case 'N': return [maxX - s, minZ - o];
      case 'E': return [maxX + o, maxZ - s];
      case 'W': return [minX - o, minZ + s];
    }
  };
  const own = (k: number) => hashInts(b.id, k, 0x9a2d) / 4294967296;
  const r = own(1);
  const bound: GardenBound = r < 0.3 ? 'hedge' : r < 0.58 ? 'iron' : r < 0.85 ? 'brick' : 'open';
  const door = b.gabled.flip ? DOOR_IN : w - DOOR_IN;
  const o = GARDEN - BOUND;
  const lines = ([[0, o, door - WAY, o], [door + WAY, o, w, o], [0.06, 0.3, 0.06, o]] as const)
    .filter(([s0, o0, s1, o1]) => bound !== 'open' && Math.hypot(s1 - s0, o1 - o0) > 0.3)
    .map(([s0, o0, s1, o1]) => [...at(s0, o0), ...at(s1, o1)] as const);
  const out = { S: 0, N: Math.PI, E: Math.PI / 2, W: -Math.PI / 2 }[front];
  const spot = (s: number, q: number) => { const [x, z] = at(s, q); return { x, z, rot: out }; };
  // On the bay's side of the path.
  const k = b.gabled.flip ? 1 : -1;
  return { bound, lines, bin: own(2) < 0.3 ? spot(door + k * 1.35, GARDEN - 0.75) : null, bike: own(3) < 0.13 ? spot(door + k * (w - DOOR_IN - 0.45), 1.75) : null };
}

/** The house on a parcel of a quarter's row; `beside` is the one laid before it, which it never repeats. */
export function gabledHouse(id: number, p: Parcel, block: Block, market: boolean, beside: Gabled | undefined, rng: Rng): Building {
  const front = p.fronts[0]!;
  const lies = front === 'N' || front === 'S';
  const deep = lies ? p.rect.maxZ - p.rect.minZ : p.rect.maxX - p.rect.minX;
  const shop = market && rng.chance(SHOPS);
  let form = rng.int(0, 2) as Gabled['form'];
  const painted = !beside?.painted && rng.chance(PAINTED);
  const r = rng.next();
  let wall: Gabled['wall'] = painted ? 2 : r < 0.45 ? 0 : r < 0.75 ? 1 : 2;
  if (beside && !painted && !beside.painted && beside.wall === wall && beside.form === form) {
    if (rng.chance(0.5)) form = ((form + 1) % 3) as Gabled['form'];
    else wall = ((wall + 1) % 3) as Gabled['wall'];
  }
  const back = Math.min(deep, GARDEN + HOUSE_DEEP);
  const house = inFrom(p.rect, front, GARDEN, back);
  const rect = shop ? inFrom(p.rect, front, 0.05, back) : house;
  const eaves = CURB_H + (shop ? 8 : 7.75) + rng.range(0, 0.7);
  const over = CURB_H + SHOP_H;
  return {
    frame: IDENTITY, id, rect, height: eaves,
    tiers: shop ? [{ ...rect, y0: CURB_H, y1: over }, { ...house, y0: over, y1: eaves }] : [{ ...house, y0: CURB_H, y1: eaves }],
    style: 'brick', roof: 'gable', tint: rng.next(), district: block.district, roofProps: [], sign: null, special: null,
    ground: 'none', groundH: shop ? SHOP_BAND : 0, groundSides: [],
    gabled: { form, flip: rng.chance(0.5), wall, painted, shop },
  };
}
