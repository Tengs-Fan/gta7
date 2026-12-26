import { lineCum } from '../outline';

// Index just the road segments that can affect the cut and its shoulders.
// Shared by the survey, the painted lines and the snow and gravel boundaries.
export function mountainProjection(course: Float64Array, reach: number) {
  const stations = lineCum(course);
  const CELL = 16;
  interface Segment { x: number; z: number; dx: number; dz: number; s: number; length: number }
  const segments = new Map<number, Segment[]>();
  for (let i = 1; i < stations.length; i++) {
    const x = course[i * 2 - 2]!, z = course[i * 2 - 1]!;
    const bx = course[i * 2]!, bz = course[i * 2 + 1]!;
    const s = stations[i - 1]!, length = stations[i]! - s;
    const line = { x, z, dx: (bx - x) / length, dz: (bz - z) / length, s, length };
    for (let j = Math.floor((Math.min(z, bz) - reach) / CELL); j <= (Math.max(z, bz) + reach) / CELL; j++) {
      for (let k = Math.floor((Math.min(x, bx) - reach) / CELL); k <= (Math.max(x, bx) + reach) / CELL; k++) {
        const key = j * 4096 + k;
        const list = segments.get(key);
        if (list) list.push(line);
        else segments.set(key, [line]);
      }
    }
  }

  /** s along the road, side positive to the right looking uphill. s = -100 outside the survey. */
  return function project(x: number, z: number): { s: number; side: number; d: number } {
    const candidates = segments.get(Math.floor(z / CELL) * 4096 + Math.floor(x / CELL));
    let best = reach * reach, s = -100, side = reach;
    if (candidates) for (const a of candidates) {
      const u = x - a.x, v = z - a.z;
      const along = Math.max(0, Math.min(a.length, a.dx * u + a.dz * v));
      const d2 = (u - along * a.dx) ** 2 + (v - along * a.dz) ** 2;
      if (d2 >= best) continue;
      best = d2;
      s = a.s + along;
      side = a.dx * v - a.dz * u;
    }
    return { s, side, d: Math.sqrt(best) };
  };
}
