// A former survey track over Cathedral Reach. From the eastern bend in the
// Seawall, climb the seaward shelf above the boats and join Pacific Way.
import { lerp, smoothstep } from '../../core/math';
import { lineCum, pointsOn } from '../outline';
import { mountainProjection } from './mountainProjection';

export const HIGHLINE = 'Highline Trail';
export const HIGHLINE_HALF = 2.15;
const junction = { x: -2830.93, z: -10.50, y: 27.88 }; // Pacific Way station 287.5
const stakes = [
  // x, z, elevation. The first metres follow Raven Head's natural slope.
  [-3328, -195, 4.2], [-3307, -195, 3.85], [-3293, -188, 5.4],
  [-3286, -166, 10.2], [-3280, -143, 16], [-3276, -126, 21.6],
  [-3262, -111, 27.5], [-3244, -111, 32.8], [-3219, -129, 40.4],
  [-3203, -127, 42.5], [-3182, -111, 43.2], [-3160, -111, 46.7],
  [-3136, -119, 52.2], [-3113, -116, 56.6], [-3094, -104, 53.6],
  [-3076, -102, 49.8], [-3050, -112, 48.8], [-3031, -104, 46.6],
  [-3016, -84, 47.6], [-3006, -65, 50.2], [-2982, -50, 49.5],
  [-2957, -39, 44.2], [-2930, -46, 40], [-2914, -42, 38],
  [-2897, -21, 33.8], [-2880, -12, 30.2], [-2854, -19.4, 28.25],
  [junction.x, junction.z, junction.y],
] as const;

// Catmull-Rom through the stakes. Keep survey points about two metres apart
// so even the inside of the tightest bend has a continuous grading line.
function survey() {
  const xz: number[] = [], heights: number[] = [];
  for (let i = 0; i < stakes.length - 1; i++) {
    const b = stakes[i]!, c = stakes[i + 1]!;
    const a = stakes[i - 1] ?? b, d = stakes[i + 2] ?? c;
    const n = Math.ceil(Math.hypot(c[0] - b[0], c[1] - b[1]) / 2);
    for (let j = 0; j < n; j++) {
      const t = j / n, u = 1 - t;
      const at = (k: 0 | 1 | 2) => lerp(b[k], c[k], t * t * (3 - 2 * t))
        + t * u * 0.5 * (u * (c[k] - a[k]) - t * (d[k] - b[k]));
      xz.push(at(0), at(1));
      heights.push(at(2));
    }
  }
  xz.push(junction.x, junction.z);
  heights.push(junction.y);
  return { line: Float64Array.from(xz), heights };
}

const { line, heights } = survey();
export const HIGHLINE_PATH = line;
const stations = lineCum(line);
export const HIGHLINE_LENGTH = stations[stations.length - 1]!;
export const highlinePoint = pointsOn(line);
export const HIGHLINE_START = HIGHLINE_LENGTH - 26;
export const HIGHLINE_FINISH = 18;

/** Positive offsets on the right looking from the Seawall to Pacific Way. */
export function highlineSpot(s: number, offset = 0) {
  const { x, z, dx, dz } = highlinePoint(s);
  return { x: x - dz * offset, z: z + dx * offset, heading: Math.atan2(dx, dz) };
}

const bike = highlineSpot(HIGHLINE_LENGTH - 14, 3.3);
const lineUp = highlinePoint(HIGHLINE_START);
export const HIGHLINE_BIKE = { ...bike, heading: Math.atan2(lineUp.x - bike.x, lineUp.z - bike.z) };
const REACH = 18;
export const highlineProjection = mountainProjection(line, REACH);
export const highlineEdge = (x: number, z: number) => highlineProjection(x, z).d - HIGHLINE_HALF;

/** Cut a shelf into both surveys, leaving room for roots and the downhill bank.
 * The road at the eastern T and the old Seawall at the western T set the final grades. */
export function highlineCut(x: number, z: number, y: number): number {
  if (x < -3318 || x > -2838 || z < -214 || z > 7) return y;
  const { d, s } = highlineProjection(x, z);
  if (d >= REACH) return y;
  let a = 0, b = stations.length - 1;
  while (b > a + 1) {
    const i = (a + b) >> 1;
    if (stations[i]! < s) a = i;
    else b = i;
  }
  const level = lerp(heights[a]!, heights[b]!, (s - stations[a]!) / (stations[b]! - stations[a]!));
  const join = smoothstep(-3318, -3304, x) * (1 - smoothstep(-2849, -2838, x));
  return lerp(y, level, join * (1 - smoothstep(5, REACH, d)));
}
