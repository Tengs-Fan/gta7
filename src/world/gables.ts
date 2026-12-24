// The rows of narrow brick houses in the quarters a plan names (StreetPlan.quarters): each three floors under a steep gable, wall
// to wall with the next, its front garden 3 m deep. On a quarter's market street most have a shop built out over that garden.
// Here is which house is which and what ground it stands on; render/city/gables.ts draws them.

import { CURB_H } from './constants';
import type { Rng } from '../core/rng';
import { IDENTITY } from './frame';
import type { Block, Building, Rect, Side } from './layout';
import type { Parcel } from './rows';

/** A block of narrow houses, by one of its cells; along the street called `market` there are shops. */
export interface Quarter {
  bi: number;
  bj: number;
  market?: string;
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
