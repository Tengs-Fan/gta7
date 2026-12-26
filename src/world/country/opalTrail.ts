// A shore landing and three switchbacks below the south end of the parking bay.
import { lerp, smoothstep } from '../../core/math';
import { pointsOn } from '../outline';
import { mountainProjection } from './mountainProjection';
import { crownProjection, opalApron } from './crownRoute';
import { mountainTrail } from './mountainTrail';

export const PLUNGE_START = { x: -2594, z: 19, heading: Math.PI };
export const PLUNGE_TIMES = { gold: 120, silver: 140, bronze: 180 } as const;

const trail = mountainTrail([
  [-2527, 33.3, -3.4], [-2531.5, 33.3, -1.1], [-2534.8, 35.3, 0.3], [-2534.8, 41.7, 3.8],
  [-2537.6, 50, 8], [-2543.2, 60, 12.8], [-2547, 65, 15.5],
  [-2551, 67, 17.2], [-2555, 65, 18.8], [-2557, 59, 19.9],
  [-2555, 47, 20.7], [-2554, 35, 21.1], [-2556, 22, 22.1],
  [-2559, 15, 23.5], [-2563, 13, 24.9], [-2566.5, 17, 26.7],
  [-2568, 27, 30.7], [-2569, 39, 34.7], [-2570.5, 53, 39.8],
  [-2570.9, 65, 44], [-2571.5, 71.4, 47.2], [-2576.1, 75.8, 49.8],
  [-2580.2, 73.6, 51.9], [-2581.5, 67, 54.7], [-2582, 58, 57.6],
  [-2580.5, 47, 59.7], [-2581, 41, 60.9], [-2584, 37, 61.5], [-2587, 38, 61.5],
]);

export const OPAL_TRAIL = { ...trail, point: pointsOn(trail.line) };
const project = mountainProjection(trail.line, 8);

function nearby(x: number, z: number): boolean {
  return x >= -2597 && x <= -2519 && z >= 4 && z <= 84;
}

export function opalTrailEdge(x: number, z: number): number {
  return nearby(x, z) ? project(x, z).d - 1.62 : 8;
}

export function opalTrailCut(x: number, z: number, y: number): number {
  if (!nearby(x, z)) return y;
  const { s, d } = project(x, z);
  if (d >= 8) return y;
  // A narrow cut below water lets a swimmer stand up between the rocks.
  const mouth = smoothstep(12, 29, s);
  const width = 1 - smoothstep(3.1 + 0.5 * smoothstep(115, 136, s), 6 + 2 * mouth, d);
  let weight = smoothstep(0, 4, s) * width;
  if (x < -2560) {
    const road = crownProjection(x, z);
    weight *= smoothstep(10.9, 15, road.d - opalApron(road.s));
  }
  return lerp(y, trail.grade(s), weight);
}
