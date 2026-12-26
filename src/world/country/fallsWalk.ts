// Metres along the footbridge from the lookout bank to the head of Opal Falls.
import { clamp, lerp, smoothstep } from '../../core/math';
import { frameAt, localX, localZ, worldX, worldZ } from '../frame';
import { pointsOn } from '../outline';
import { mountainProjection } from './mountainProjection';
import { mountainTrail } from './mountainTrail';
import { streamHalfWidth, streamX } from './opalFalls';

export const FALLS_BRIDGE = 'Opal Crossing';
export const FALLS_SPAN = Math.hypot(100, 24);
export const FALLS_HALF = 1.24;
export const FALLS_FRAME = frameAt(0, 0, -2578, -50, Math.atan2(24, 100));

export function bridgeLevel(s: number): number {
  const t = clamp(s / FALLS_SPAN, 0, 1);
  return 57 - 21.2 * t * (1 - t);
}

export function bridgeSpot(s: number, side = 0) {
  return {
    x: worldX(FALLS_FRAME, s, side), y: bridgeLevel(s), z: worldZ(FALLS_FRAME, s, side),
    heading: FALLS_FRAME.rot + Math.PI / 2,
  };
}

// Cut two separate paths. The middle chord is open air over the gorge.
function landing(s: number, y: number): [number, number, number] {
  const { x, z } = bridgeSpot(s);
  return [x, z, y];
}
const west = mountainTrail([
  [-2594, 12, 61.9], [-2596, 1, 62], [-2597.5, -9, 61.65], [-2597, -19, 59.26],
  [-2595, -29, 57.35], [-2591, -38, 58.2], [-2588, -44.5, 58.36],
  landing(-7, 57.7), landing(-3, 57.15), landing(0, 56.96),
]);
const east = mountainTrail([
  landing(FALLS_SPAN, 56.96), landing(FALLS_SPAN + 4, 56.65), landing(FALLS_SPAN + 7, 56.1),
  [-2466, -74, 54.7], [-2463, -69, 52.12], [-2460, -65, 49.55], [-2455, -62, 47.18],
]);
const line = Float64Array.from([...west.line, ...east.line]);
export const FALLS_START = west.length;
const far = FALLS_START + FALLS_SPAN;
export const FALLS_TRAIL = { line, point: pointsOn(line), length: far + east.length };
const project = mountainProjection(line, 8);

export function nearFallsWalk(x: number, z: number): boolean {
  return x >= -2607 && x <= -2446 && z >= -85 && z <= 20;
}

export function fallsEdge(x: number, z: number): number {
  if (!nearFallsWalk(x, z)) return 8;
  const { s, d } = project(x, z);
  return Math.max(d, Math.min(s - FALLS_START, far - s)) - 1.55;
}

/** The bridge can be crossed underneath. A foot on the boards sits
 * just above the slab, even on the steepest part of the catenary. */
export function fallsFloor(x: number, z: number, levelY: number): number {
  if (x < -2579 || x > -2477 || z < -76 || z > -48 || Math.abs(localZ(FALLS_FRAME, x, z)) > FALLS_HALF) return -Infinity;
  const s = localX(FALLS_FRAME, x, z);
  if (s < 0 || s > FALLS_SPAN) return -Infinity;
  const top = bridgeLevel(s);
  return levelY >= top - 0.36 ? top : -Infinity;
}

export function fallsWalkCut(x: number, z: number, y: number): number {
  if (!nearFallsWalk(x, z)) return y;
  const { s, d } = project(x, z);
  if (d >= 8) return y;
  // Feather the west end into the parking bay, the east into the natural stream bed.
  const end = Math.min(s - FALLS_START, far - s);
  const width = 1 - smoothstep(3.1, 8, d);
  if (end <= 0) {
    const w = s <= FALLS_START;
    const grade = w ? west.grade(s) : east.grade(s - far);
    const mix = w ? smoothstep(14, 24, s) : smoothstep(1.7, 4.2, streamX(z) - streamHalfWidth(z) - x);
    return lerp(y, grade, width * mix);
  }
  // Level the tower pads, leaving clearance under the sagging deck.
  if (end > 12) return y;
  const lip = bridgeLevel(s - FALLS_START) - 0.04 - Math.max(0, end - 1.8) * 1.25;
  return lerp(y, lerp(lip, Math.min(y, lip), smoothstep(1.5, 4, end)), width);
}
