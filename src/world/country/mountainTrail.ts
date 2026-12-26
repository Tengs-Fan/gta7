import { lerp } from '../../core/math';
import { lineCum } from '../outline';

// Catmull-Rom through the stakes. Keep survey points about two metres apart
// so even the inside of the tightest bend has a continuous grading line.
export function mountainTrail(stakes: readonly (readonly [number, number, number])[]) {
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
  const end = stakes[stakes.length - 1]!;
  xz.push(end[0], end[1]);
  heights.push(end[2]);
  const line = Float64Array.from(xz);
  const stations = lineCum(line);
  function grade(s: number): number {
    let a = 0, b = stations.length - 1;
    while (b > a + 1) {
      const i = (a + b) >> 1;
      if (stations[i]! < s) a = i;
      else b = i;
    }
    return lerp(heights[a]!, heights[b]!, (s - stations[a]!) / (stations[b]! - stations[a]!));
  }
  return { line, grade, length: stations[stations.length - 1]! };
}
