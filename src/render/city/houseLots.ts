// Where the house lots lie and what each house has in front and at its side, from the layout alone (no three.js): the drawn
// houses (houses.ts) and the yards' dressing (dressing.ts) both ask here.

import { hashInts, type Building, type CityLayout, type Rect, type Side } from '../../world/layout';

export interface HouseLot {
  building: Building;
  lot: Rect;
  front: Side;
}

const lotCache = new WeakMap<CityLayout, HouseLot[]>();
/** The house lots: the yard each house stands in and the street side it faces. */
export function lotsOf(L: CityLayout): HouseLot[] {
  const known = lotCache.get(L);
  if (known) return known;
  const inside = (r: Rect, x: number, z: number) => x >= r.minX && x <= r.maxX && z >= r.minZ && z <= r.maxZ;
  const out: HouseLot[] = [];
  for (const b of L.buildings) {
    if (b.style !== 'house' || b.special) continue;
    const cx = (b.rect.minX + b.rect.maxX) / 2, cz = (b.rect.minZ + b.rect.maxZ) / 2;
    const yard = L.ground.find((g) => g.kind === 'yard' && inside(g.rect, cx, cz));
    const block = L.blocks.find((bl) => inside(bl.lot, cx, cz));
    if (!yard || !block) continue;
    const lot = yard.rect;
    // The street side: the lot edge on the block's edge, nearest the house.
    const gaps: Array<[Side, number]> = [
      ['N', lot.minZ - block.lot.minZ < 0.5 ? b.rect.minZ - lot.minZ : Infinity],
      ['S', block.lot.maxZ - lot.maxZ < 0.5 ? lot.maxZ - b.rect.maxZ : Infinity],
      ['W', lot.minX - block.lot.minX < 0.5 ? b.rect.minX - lot.minX : Infinity],
      ['E', block.lot.maxX - lot.maxX < 0.5 ? lot.maxX - b.rect.maxX : Infinity],
    ];
    gaps.sort((p, q) => p[1] - q[1]);
    if (!Number.isFinite(gaps[0]![1])) continue;
    out.push({ building: b, lot, front: gaps[0]![0] });
  }
  lotCache.set(L, out);
  return out;
}

/** A house's own number 0..1 for choice `k`. */
export const unit = (b: Building, k: number) => hashInts(b.id, k, 0x4e05) / 4294967296;

export type HouseFence = 'picket' | 'boards' | 'chain' | 'none';
/** What stands along a lot's side. */
export function houseFence(b: Building): HouseFence {
  const r = unit(b, 1);
  return r < 0.35 ? 'picket' : r < 0.7 ? 'boards' : r < 0.88 ? 'chain' : 'none';
}

export interface HousePorch {
  /** Metres from the middle of the front wall to either end of the deck, and how far it stands out. */
  half: number;
  depth: number;
  style: 'veranda' | 'portico';
}

/** The front porch of a house whose front wall is `len` m long and `gap` m from its lot's front edge. */
export function housePorch(b: Building, len: number, gap: number): HousePorch {
  const veranda = unit(b, 2) < 0.6 && gap >= 3.2;
  return veranda
    ? { half: Math.min(len * (0.3 + 0.2 * unit(b, 3)), 6) - 0.1, depth: Math.min(2.3, gap - 1.2), style: 'veranda' }
    : { half: 1.45, depth: Math.max(1.3, Math.min(1.7, gap - 0.9)), style: 'portico' };
}
