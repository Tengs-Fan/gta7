// The west edge of the Crown Range meets the rock above the glacial passage.
// Two independently tessellated faces share this line of survey stakes.
import { lerp, smoothstep } from '../../core/math';
import { SEABED_Y } from '../constants';

export const CROWN_WEST = -3048;
const stakes = [
  [-400, SEABED_Y], [-372, 3], [-350, 17], [-330, 23], [-302, 56],
  [-266, 48], [-242, 67], [-219, 64], [-188, 84], [-176, 79], [-162, 82],
  [-140, 59], [-105, 47], [-87, 23], [-61, 31], [-38, 7], [-10, SEABED_Y],
] as const;

export function crownSeam(z: number): number {
  if (z <= -400 || z >= -10) return SEABED_Y;
  let i = 1;
  while (stakes[i]![0] < z) i++;
  const [a, lo] = stakes[i - 1]!, [b, hi] = stakes[i]!;
  return lerp(lo, hi, smoothstep(a, b, z)) + 1.7 * Math.sin(z * 0.27) * Math.sin(z * 0.094) *
    smoothstep(-400, -338, z) * (1 - smoothstep(-56, -10, z));
}
