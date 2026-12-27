// The southern pair. The gangways leave the two signal crossings level, rise on an eased
// grade and touch down again before Reef Esplanade. No posts in either navigation channel.
import type { StaticGrid } from '../colliders';
import { CURB_H, SEABED_Y } from '../constants';
import { IDENTITY } from '../frame';
import { mkRect, PARAPET_H, PARAPET_T, rectContains, type CityLayout } from '../layout';
import { KEEL_MAST, KILN_BRIDGE, SOUTHBANK, WEST_BRIDGES, WEST_HALF, WEST_JUNCTIONS, WEST_SIDES, WEST_WALK } from './westCity';
import { laySeawall } from './westSeawall';

export type WestBridge = (typeof WEST_BRIDGES)[number];
export const WEST_SLAB = 0.72;
export const WEST_STEP = 2;
export const KILN_PANELS = 12;
export const PORTAL_HEIGHT = 7.3;
const GRADE = 0.077;
const EASE = 16;

export function westRise({ rect }: WestBridge, z: number): number {
  const d = Math.min(z - rect.minZ, rect.maxZ - z);
  if (d <= 0) return 0;
  const half = (rect.maxZ - rect.minZ) / 2;
  if (d < EASE) return GRADE * d * d / (2 * EASE);
  if (d > half - EASE) return GRADE * (half - EASE - (half - d) ** 2 / (2 * EASE));
  return GRADE * (d - EASE / 2);
}

export function westBridgeAt(x: number, z: number): WestBridge | undefined {
  for (const b of WEST_BRIDGES) if (rectContains(b.rect, x, z)) return b;
  return undefined;
}

export function layWestCity(layout: CityLayout): void {
  for (const { x, rect } of WEST_BRIDGES) {
    const strip = (x0: number, x1: number, y: number) => layout.decks.push({
      name: SOUTHBANK, frame: IDENTITY, bridge: true, dirt: true, rect: mkRect(x0, rect.minZ, x1, rect.maxZ), y,
    });
    strip(x - WEST_HALF, x + WEST_HALF, 0);
    strip(rect.minX, x - WEST_HALF, CURB_H);
    strip(x + WEST_HALF, rect.maxX, CURB_H);
  }
  const walk = (ax: number, az: number, bx: number, bz: number) => layout.country.walks.push({ ax, az, bx, bz, spawn: true });
  for (const { path: p } of WEST_SIDES) {
    for (let k = 2; k < p.length; k += 2) walk(p[k - 2]!, p[k - 1]!, p[k]!, p[k + 1]!);
  }
  const d = WEST_WALK;
  for (const [x, z] of WEST_JUNCTIONS) for (const side of [-d, d]) {
    walk(x - d, z + side, x + d, z + side);
    walk(x + side, z - d, x + side, z + d);
  }
  laySeawall(layout);
}

/** Abutment, channel and road joints shared with the bridge builders, so no lip at the change in grade. */
export function westSections(b: WestBridge, section: (z: number, end: number, solid: boolean) => void): void {
  const { minZ, maxZ } = b.rect;
  for (let z = minZ; z < maxZ;) {
    const end = Math.min(z + WEST_STEP, z < b.north ? b.north : z < b.south ? b.south : maxZ);
    section(z, end, z < b.north || z >= b.south);
    z = end;
  }
}

export function addWestBridges(grid: StaticGrid): void {
  for (const b of WEST_BRIDGES) {
    const { minX, maxX } = b.rect;
    westSections(b, (z, end, solid) => {
      const y0 = westRise(b, z), y1 = westRise(b, end);
      const low = Math.min(y0, y1), high = Math.max(y0, y1);
      for (const x of [minX, maxX - PARAPET_T]) {
        grid.addBox(x, z, x + PARAPET_T, end, low + CURB_H, high + CURB_H + PARAPET_H, 'wall');
      }
      grid.addBox(minX, z, maxX, end, solid ? SEABED_Y : low - WEST_SLAB, low - WEST_SLAB / 2, 'wall');
    });
    // Outside the walks, the end shoes bear on the abutments. The truss and the mast
    // both carry destination boards high over the middle of the carriageway.
    const kiln = b === KILN_BRIDGE;
    for (const z of kiln ? [b.north, b.south] : [KEEL_MAST]) {
      for (const side of [-1, 1]) {
        const x = b.x + side * (kiln ? 9.3 : 9.6);
        const r = kiln ? 0.58 : 0.86;
        grid.addBox(x - r, z - r, x + r, z + r, SEABED_Y, westRise(b, z) + 10, 'wall');
      }
      const clearance = westRise(b, z) + PORTAL_HEIGHT;
      grid.addBox(b.x - 5.4, z - 0.36, b.x + 5.4, z + 0.36, clearance, clearance + 2.4, 'wall');
    }
  }
}
