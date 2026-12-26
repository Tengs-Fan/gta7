// Kestrel Bridge crosses the Beacon Run boat course from Raven Head's north shoulder.
// The slab rises clear of the water between two solid masonry approaches.
import type { StaticGrid } from '../colliders';
import { CURB_H, SEABED_Y } from '../constants';
import { IDENTITY } from '../frame';
import { mkRect, PARAPET_H, PARAPET_T, type CityLayout } from '../layout';
import { KESTREL_HALF } from './kestrelRoute';

export const KESTREL_BRIDGE = 'Kestrel Bridge';
export { KESTREL_HALF };
export const BRIDGE_BOX = mkRect(-3485.5, -628, -3474.5, -375);
export const BRIDGE_CHANNEL = { minZ: -589, maxZ: -413 };
export const BRIDGE_SLAB = 0.70;
const { minX, minZ, maxX, maxZ } = BRIDGE_BOX;
const centre = (minX + maxX) / 2;

/** Absolute height of the carriageway. Level joins at both ends, walking strips CURB_H higher. */
export function bridgeHeight(z: number): number {
  const t = Math.max(0, Math.min(1, (maxZ - z) / (maxZ - minZ)));
  return 6.125 + 1.875 * t * t * (3 - 2 * t) + 36 * (t * (1 - t)) ** 2;
}

export function layKestrelBridge(layout: CityLayout): void {
  const strip = (a: number, b: number, y: number) => layout.decks.push({
    name: KESTREL_BRIDGE, y, rect: mkRect(a, minZ, b, maxZ), frame: IDENTITY, bridge: true,
  });
  strip(centre - KESTREL_HALF, centre + KESTREL_HALF, 0);
  strip(minX, centre - KESTREL_HALF, CURB_H);
  strip(centre + KESTREL_HALF, maxX, CURB_H);
}

export function addKestrelBridgeColliders(grid: StaticGrid): void {
  const { minZ: north, maxZ: south } = BRIDGE_CHANNEL;
  // The four arch feet project past the walls at the waterline.
  for (const z of [-594, -408]) for (const x of [centre - 6.35, maxX]) {
    grid.addBox(x, z - 3, x + 0.85, z + 3, SEABED_Y, bridgeHeight(z), 'wall');
  }
  // Work from the face of each abutment, so the solid boxes end exactly at the open channel.
  for (let z = minZ; z < maxZ;) {
    const end = Math.min(z + 2, z < north ? north : z < south ? south : maxZ);
    const a = bridgeHeight(z), b = bridgeHeight(end);
    const lo = Math.min(a, b), hi = Math.max(a, b);
    for (const x of [minX, maxX - PARAPET_T]) {
      grid.addBox(x, z, x + PARAPET_T, end, lo + CURB_H, hi + CURB_H + PARAPET_H, 'wall');
    }
    const bottom = z < north || z >= south ? SEABED_Y : lo - BRIDGE_SLAB;
    grid.addBox(minX, z, maxX, end, bottom, lo - BRIDGE_SLAB / 2, 'wall');
    z = end;
  }
}
