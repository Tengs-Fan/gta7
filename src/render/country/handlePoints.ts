// The same dimensions drive the moving props and the hand which meets them.
import { smoothstep } from '../../core/math';

export const ARM = { x: 0.57, y: 0.91, z: 0.41, length: 0.181 };
export const BELL_PIN = 0.34;
export const LANYARD = [0.02, -1.32, -0.213] as const;
export const KNOT_STEP = 0.031;

/** Take up the play immediately. Most of the throw happens with the hand
 * on the bar. A restored checkpoint is already in the lowered position. */
export function leverAngle(elapsed?: number): number {
  const throwAngle = 1.03;
  if (elapsed === undefined) return throwAngle;
  return throwAngle * (0.96 - 1.96 * smoothstep(0.145, 0.32, elapsed));
}
