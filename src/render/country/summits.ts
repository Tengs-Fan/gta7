// The two high summits of the Crown Range, each given a build of its own over the survey's cone: the northern one a split
// horn with a squared shoulder and a long ridge down to the pass, the southern one a broad, broken table. They are drawn
// only, over ground nobody can climb to: every way up to it slides.

import { crownGround } from '../../world/country/crown';
import { valueNoise } from '../../world/country/lakeland';
import { mkRect, rectContains, type Rect } from '../../world/layout';

export const SUMMITS: readonly Rect[] = [mkRect(-2810, -306, -2622, -134), mkRect(-2744, 288, -2624, 456)];
/** Lines of crest: how steeply (m a metre) the rock falls off to either side, and x, z and height (m). */
const CRESTS: ReadonlyArray<{ fall: number; line: ReadonlyArray<readonly [number, number, number]> }> = [
  { fall: 1.45, line: [[-2702, -268, 244], [-2697, -256, 262], [-2692, -247, 250], [-2688, -236, 240], [-2683, -222, 235], [-2677, -206, 231], [-2670, -197, 208], [-2666, -180, 188]] },
  { fall: 1.35, line: [[-2697, -256, 250], [-2716, -258, 234], [-2738, -256, 232], [-2750, -259, 217], [-2774, -256, 210]] },
  { fall: 1.6, line: [[-2676, 426, 213], [-2677, 411, 231], [-2681, 396, 240], [-2677, 378, 233], [-2688, 362, 234], [-2692, 346, 229], [-2694, 332, 205]] },
];

/** The crests' rock at a point, -Infinity off them. */
function crest(x: number, z: number): number {
  if (!SUMMITS.some((box) => rectContains(box, x, z))) return -Infinity;
  let top = -Infinity;
  const u = x + 9 * (valueNoise(x, z, 17, 311) - 0.5), v = z + 9 * (valueNoise(x, z, 17, 312) - 0.5);
  for (const { fall, line } of CRESTS) {
    for (let k = 1; k < line.length; k++) {
      const [ax, az, ay] = line[k - 1]!, [bx, bz, by] = line[k]!;
      const dx = bx - ax, dz = bz - az;
      const t = Math.max(0, Math.min(1, ((u - ax) * dx + (v - az) * dz) / (dx * dx + dz * dz)));
      const d = Math.hypot(u - ax - dx * t, v - az - dz * t);
      // Blunt along the top, then steeper and steeper.
      top = Math.max(top, ay + (by - ay) * t - fall * Math.max(0, d - 3) - 0.022 * d * d);
    }
  }
  return top + 7 * (valueNoise(x, z, 11, 313) - 0.5) + 3 * (valueNoise(x, z, 5, 314) - 0.5);
}

/** The range as it is drawn: the survey, and the crests where they stand out of it. */
export function summitGround(x: number, z: number): number {
  return Math.max(crownGround(x, z), crest(x, z));
}

/** Whether the crests stand out of the survey here. */
export function onSummit(x: number, z: number): boolean {
  return crest(x, z) > crownGround(x, z);
}
