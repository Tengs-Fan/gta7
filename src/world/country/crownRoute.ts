// Pacific Way climbs between two hanging valleys before descending to Valley Loop.
// The lane graph follows the chords. The ground and paint follow the arcs within them.
import { clamp, smoothstep, type V3 } from '../../core/math';
import { frameAt } from '../frame';
import { mkRect } from '../layout';
import { lineCum, pointsOn } from '../outline';
import { Centreline } from './centreline';
import { CROWN_WEST } from './crownSeam';
import { mountainProjection } from './mountainProjection';

export const CROWN_EAST = -2224;
export const CROWN_HALF = 5;
export const CROWN_BENDS = new Centreline(CROWN_WEST, 116, Math.PI / 2)
  .corner(-2880, 116, 96, -2790, -116)
  .corner(-2790, -116, 92, -2618, -52)
  .corner(-2618, -52, 98, -2573, 217)
  .corner(-2573, 217, 86, -2421, 256)
  .corner(-2421, 256, 88, -2301, 116)
  .corner(-2301, 116, 120, CROWN_EAST, 116)
  .to(CROWN_EAST, 116);

function survey(line: Centreline): Float64Array {
  const pts = line.pts;
  const out: number[] = [pts[0]!, pts[1]!];
  for (let i = 0; i < line.radii.length; i++) {
    const k = i * 2;
    const ax = pts[k]!, az = pts[k + 1]!, bx = pts[k + 2]!, bz = pts[k + 3]!;
    const radius = line.radii[i]!;
    if (radius < Infinity) {
      const dx = bx - ax, dz = bz - az;
      const chord = Math.hypot(dx, dz);
      const half = Math.asin(chord / (2 * radius));
      const sign = Math.sign((ax - pts[k - 2]!) * dz - (az - pts[k - 1]!) * dx);
      const n = Math.ceil(chord / 2);
      for (let j = 1; j < n; j++) {
        const a = (2 * j / n - 1) * half;
        const t = 0.5 + Math.sin(a) * radius / chord;
        const h = sign * radius * (Math.cos(a) - Math.cos(half)) / chord;
        out.push(ax + t * dx + h * dz, az + t * dz - h * dx);
      }
    }
    out.push(bx, bz);
  }
  return Float64Array.from(out);
}

export const CROWN_ROAD = survey(CROWN_BENDS);
const stations = lineCum(CROWN_ROAD);
export const CROWN_LENGTH = stations[stations.length - 1]!;
const station = pointsOn(CROWN_ROAD);
export const crownProjection = mountainProjection(CROWN_ROAD, 48);

// Leave a level run at the bridge and the T. The summit has a 650 m vertical radius
// so a fast car keeps its wheels on the road as it crests the pass.
export function crownGradeHeight(s: number): number {
  const r = Math.min(s, CROWN_LENGTH - s) - 32;
  if (r <= 0) return 0;
  const grade = 0.127;
  const top = CROWN_LENGTH / 2 - 32;
  const roll = 650 * grade;
  if (r < 72) return grade * r * r / 144;
  if (r < top - roll) return grade * (r - 36);
  return grade * (top - 36 - roll / 2) - (top - r) ** 2 / 1300;
}

/** Metres east from the green bridge, positive offset on the right. */
export function crownPoint(s: number, offset = 0): V3 & { heading: number } {
  s = clamp(s, 0, CROWN_LENGTH);
  const { x, z } = station(s);
  const a = station(Math.max(0, s - 2)), b = station(Math.min(CROWN_LENGTH, s + 2));
  const heading = Math.atan2(b.x - a.x, b.z - a.z);
  return { x: x - offset * Math.cos(heading), y: crownGradeHeight(s), z: z + offset * Math.sin(heading), heading };
}

export const OPAL_STATION = 613;
const bay = crownPoint(OPAL_STATION, -22.5);
export const OPAL_LOOKOUT = {
  ...bay, y: bay.y + 0.12, name: 'Opal Lookout',
  frame: frameAt(0, 0, bay.x, bay.z, bay.heading + Math.PI / 2),
  rect: mkRect(-5.4, -4.2, 5.4, 4.2),
};

/** A gravel pull-off with an entry taper on each end of the straight. */
export function opalApron(s: number): number {
  return 12.4 * (1 - smoothstep(17, 48, Math.abs(s - OPAL_STATION)));
}
