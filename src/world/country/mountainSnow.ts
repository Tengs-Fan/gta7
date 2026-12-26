// The sheltered cirques of the Crown have a slightly higher snow line than
// the storm-facing lodge. Apply the same rain/snow mix to clothing and sound.
import { smoothstep } from '../../core/math';
import { rectContains } from '../layout';
import { CROWN_BOX } from './crown';
import { KESTREL_BOX } from './kestrel';

export function mountainSnow(x: number, y: number, z: number): number {
  if (y <= 103) return 0;
  if (rectContains(KESTREL_BOX, x, z)) return smoothstep(103, 129, y);
  if (rectContains(CROWN_BOX, x, z)) return smoothstep(117, 137, y);
  return 0;
}
