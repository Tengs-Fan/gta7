// The Narrows suspension bridge. One vertical profile carries the road, walkways, railings and lights.
// The solid approaches reach the two towers. Between them boats and swimmers can pass under the roadway.
import type { StaticGrid } from '../colliders';
import { CURB_H, SEABED_Y } from '../constants';
import { PARAPET_H, PARAPET_T } from '../layout';

export const NARROWS = 'Cedar Narrows Bridge';
export const SPAN = { minX: -2500, minZ: 107, maxX: -2280, maxZ: 125 };
export const PYLONS = [-2450, -2330] as const;
export const CHANNEL = { minX: PYLONS[0] + 2, maxX: PYLONS[1] - 2 };
export const SLAB = 0.7;
export const SPAN_STEP = 2;

const HALF = (SPAN.maxX - SPAN.minX) / 2;
const GRADE = 0.075;
const BLEND = 22;
export const CREST = GRADE * (HALF - BLEND);

/** Parabolic transitions from street level to steady grade, then from that grade to the crown. */
export function narrowsRise(x: number): number {
  const d = Math.min(x - SPAN.minX, SPAN.maxX - x);
  if (d <= 0) return 0;
  if (d < BLEND) return GRADE * d * d / (2 * BLEND);
  if (d > HALF - BLEND) return CREST - GRADE * (HALF - d) ** 2 / (2 * BLEND);
  return GRADE * (d - BLEND / 2);
}

export function addNarrowsColliders(grid: StaticGrid): void {
  for (const x of PYLONS) for (const z of [108.3, 123.7]) grid.addBox(x - 1, z - 0.8, x + 1, z + 0.8, SEABED_Y, 39, 'wall');
  for (let x = SPAN.minX; x < SPAN.maxX; x += SPAN_STEP) {
    const end = x + SPAN_STEP;
    const a = narrowsRise(x), b = narrowsRise(end);
    const lo = Math.min(a, b), hi = Math.max(a, b);
    for (const z of [SPAN.minZ, SPAN.maxZ - PARAPET_T]) {
      grid.addBox(x, z, end, z + PARAPET_T, lo + CURB_H, hi + CURB_H + PARAPET_H, 'wall');
    }
    // Stop a camera or sight line at the soffit. Keep the box below the uphill end of a long vehicle.
    const base = x < CHANNEL.minX || x >= CHANNEL.maxX ? SEABED_Y : lo - SLAB;
    grid.addBox(x, SPAN.minZ, end, SPAN.maxZ, base, lo - SLAB / 2, 'wall');
  }
}
