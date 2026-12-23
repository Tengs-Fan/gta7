// The city's streets as they lie on the ground: each a centre line between two junctions, and each block the shape its
// kerbs leave. The junctions keep their grid names (i, j) and their four arms; where they stand and how the streets run
// between them is the street plan's business (streetPlan.ts).

import type { CityLayout, RoadLine } from './layout';

export interface Street {
  /** Its place in layout.streets. */
  id: number;
  /** The junctions at its ends (j * (n + 1) + i): from west to east or from north to south, by the grid's names. */
  a: number;
  b: number;
  line: RoadLine;
  width: number;
  /** The centre line from a to b as x, z pairs: two points on a straight street. */
  pts: Float64Array;
}

/** The streets of the straight grid, in the order the road network numbers its segments. */
export function gridStreets(layout: CityLayout): Street[] {
  const { n, vLines, hLines, roadH, roadV } = layout;
  const out: Street[] = [];
  const add = (i: number, j: number, i2: number, j2: number, line: RoadLine) => {
    out.push({ id: out.length, a: j * (n + 1) + i, b: j2 * (n + 1) + i2, line, width: line.width, pts: Float64Array.of(vLines[i]!.pos, hLines[j]!.pos, vLines[i2]!.pos, hLines[j2]!.pos) });
  };
  for (let j = 0; j <= n; j++) {
    for (let i = 0; i <= n; i++) {
      if (i < n && roadH[j * n + i]) add(i, j, i + 1, j, hLines[j]!);
      if (j < n && roadV[j * (n + 1) + i]) add(i, j, i, j + 1, vLines[i]!);
    }
  }
  return out;
}
