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
  /**
   * Metres along pts from a, and from b, to where the junction there ends: its lanes, its stop lines and its crossings
   * start from it (a zebra lies from the trim to CROSSWALK_W further, the lanes on from there). On the grid half the
   * crossing road's width.
   */
  trimA: number;
  trimB: number;
}

/** A kerb that belongs to no block, walked with the pavement on the same side as a block's outline (its right). */
export interface Kerb {
  pts: Float64Array;
  /** The ring road's outer kerb, or a kerb along the quay round a sea cell. */
  kind: 'ring' | 'quay';
}

export type CoastEdge = 'quay' | 'beach' | 'rock' | 'cliff';

/** A closed curve of the land's edge, x, z pairs clockwise seen from above with the land inside, and what each edge (from its point to the next) is. */
export interface Coast {
  pts: Float64Array;
  edge: CoastEdge[];
}

/** The beach: the sand falls evenly from top[k] (the boardwalk's edge) to foot[k] (the end of the slope under the sea). */
export interface Beach {
  top: Float64Array;
  foot: Float64Array;
}

/** The streets of the straight grid, in the order the road network numbers its segments. */
export function gridStreets(layout: CityLayout): Street[] {
  const { n, vLines, hLines, roadH, roadV } = layout;
  const out: Street[] = [];
  const across = (i: number, j: number, line: RoadLine) => (line.vertical ? hLines[j]!.width : vLines[i]!.width) / 2;
  const add = (i: number, j: number, i2: number, j2: number, line: RoadLine) => {
    out.push({ id: out.length, a: j * (n + 1) + i, b: j2 * (n + 1) + i2, line, width: line.width, pts: Float64Array.of(vLines[i]!.pos, hLines[j]!.pos, vLines[i2]!.pos, hLines[j2]!.pos), trimA: across(i, j, line), trimB: across(i2, j2, line) });
  };
  for (let j = 0; j <= n; j++) {
    for (let i = 0; i <= n; i++) {
      if (i < n && roadH[j * n + i]) add(i, j, i + 1, j, hLines[j]!);
      if (j < n && roadV[j * (n + 1) + i]) add(i, j, i, j + 1, vLines[i]!);
    }
  }
  return out;
}
