// The party walls of a row: the sides of its buildings that a neighbour stands against. They have no windows, and where a
// building rises over its neighbour they show as blank wall.

import { toWorld, worldX, worldZ } from '../../world/frame';
import type { Building, CityLayout, Side } from '../../world/layout';
import { entry } from '../../world/wedges';
import type { UvMode } from '../geo';
import { BLANK_V } from './houses';

/** A neighbour within this (m) of a wall stands against it; one of less than `LOW` of its height does not count. */
const NEAR = 1.3;
const LOW = 0.35;
const OUT: Record<Side, readonly [number, number]> = { N: [0, -1], S: [0, 1], E: [1, 0], W: [-1, 0] };
const NONE: ReadonlySet<Side> = new Set();

export type Party = ReadonlyMap<number, ReadonlySet<Side>>;

export function partyWalls(layout: CityLayout): Party {
  const byBlock = new Map<number, Building[]>();
  for (const b of layout.buildings) if (b.parcel) (byBlock.get(b.parcel.block) ?? byBlock.set(b.parcel.block, []).get(b.parcel.block)!).push(b);
  const out = new Map<number, ReadonlySet<Side>>();
  for (const row of byBlock.values()) {
    for (const b of row) {
      if (b.style === 'house' || b.style === 'glassBlue' || b.style === 'glassTeal' || b.special) continue;
      const { minX, maxX, minZ, maxZ } = b.rect;
      const f = b.frame;
      const others = row.filter((o) => o !== b && o.height > b.height * LOW);
      const sides = (Object.keys(OUT) as Side[]).filter((side) => {
        if (b.groundSides.includes(side)) return false;
        const [nx, nz] = OUT[side];
        const [wx, wz] = [worldX(f, nx, nz) - f.x, worldZ(f, nx, nz) - f.z];
        // Three quarters of the wall at least.
        const hit = [0.1, 0.3, 0.5, 0.7, 0.9].filter((t) => {
          const p = toWorld(f, nx ? (nx > 0 ? maxX : minX) : minX + (maxX - minX) * t, nz ? (nz > 0 ? maxZ : minZ) : minZ + (maxZ - minZ) * t);
          return others.some((o) => entry(o.frame, o.rect, p.x, p.z, wx, wz) < NEAR);
        });
        return hit.length >= 4;
      });
      if (sides.length > 0) out.set(b.id, new Set(sides));
    }
  }
  return out;
}

export function partyOf(party: Party, b: Building): ReadonlySet<Side> {
  return party.get(b.id) ?? NONE;
}

/** The same wall without its windows. */
export function blankUv<T extends UvMode>(uv: T): T {
  return uv.kind === 'facade' ? { ...uv, offV: uv.offV + BLANK_V } : uv;
}
