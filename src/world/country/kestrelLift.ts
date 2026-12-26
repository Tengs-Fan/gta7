// Centre of the two hauling ropes from the lower station towards the summit lodge.
// The route, forest clearing, animated carriages and the player's ride share this profile.
import { lerp, type V3 } from '../../core/math';

export const TRAM_STOPS = [
  { x: -2688, y: 10, z: -656 },
  { x: -2616, y: 132, z: -878 },
] as const;
export const TRAM_TOWERS = [
  { z: -704, y: 61, ground: 44 },
  { z: -772, y: 109, ground: 83 },
  { z: -845, y: 142, ground: 104 },
] as const;
const [lower, upper] = TRAM_STOPS;
const dx = upper.x - lower.x;
const dz = upper.z - lower.z;
export const TRAM_LENGTH = Math.hypot(dx, dz);
const level = 3.6 / TRAM_LENGTH;
const anchors = [
  { t: level, y: lower.y + 7 },
  ...TRAM_TOWERS.map(({ z, y }) => ({ t: (z - lower.z) / dz, y })),
  { t: 1 - level, y: upper.y + 7 },
];

/** Height of the suspension cable at fraction t of the horizontal crossing, sagging 2% of each span. */
export function tramHeight(t: number): number {
  let a = anchors[0]!;
  if (t <= a.t) return a.y;
  for (let i = 1; i < anchors.length; i++) {
    const b = anchors[i]!;
    if (t <= b.t) {
      const u = (t - a.t) / (b.t - a.t);
      return lerp(a.y, b.y, u) - 0.08 * TRAM_LENGTH * (b.t - a.t) * u * (1 - u);
    }
    a = b;
  }
  return a.y;
}

/** Offset in metres to the right looking uphill. */
export function tramPoint(t: number, offset = 0): V3 {
  return {
    x: lower.x + t * dx - offset * dz / TRAM_LENGTH,
    y: tramHeight(t),
    z: lower.z + t * dz + offset * dx / TRAM_LENGTH,
  };
}
