import { loopArea2, offsetLine, reversed } from '../outline';
import type { Centreline } from './centreline';

type Point = readonly [x: number, z: number];

/** Join two junctions travelling east or south. Leave straight approaches to both sets of lights.
 * Two equal-radius arcs meet head to tail to make up the transverse displacement. */
export function sweep(line: Centreline, [ax, az]: Point, [bx, bz]: Point, east: boolean, tangent = 16): void {
  const across = east ? az - bz : bx - ax;
  if (!across) {
    line.to(bx, bz);
    return;
  }
  const l = (east ? bx - ax : bz - az) / 2 - tangent;
  const d = across / 2;
  const r = (l * l + d * d) / (2 * Math.abs(d));
  const turn = 360 * Math.atan2(d, l) / Math.PI;
  const n = Math.max(1, Math.round(l / 11));
  line.to(ax + (east ? tangent : 0), az + (east ? 0 : tangent)).arc(r, turn, n).arc(r, -turn, n).to(bx, bz);
}

/**
 * For a long diagonal street use a straight between two fixed-radius turns. In the frame of
 * the approach, the arc centres are (0,r) and (length,shift-r). Their common inner tangent is
 * the diagonal. The centres need more than two radii between them to leave a straight run.
 */
export function diagonal(line: Centreline, [ax, az]: Point, [bx, bz]: Point, east: boolean, radius = 52, tangent = 16): void {
  const length = (east ? bx - ax : bz - az) - 2 * tangent;
  const shift = Math.abs(east ? bz - az : bx - ax) - 2 * radius;
  const angle = Math.atan2(shift, length) + Math.asin(2 * radius / Math.hypot(length, shift));
  const reach = tangent + radius * Math.tan(angle / 2);
  const dx = east ? reach : 0, dz = east ? 0 : reach;
  line.corner(ax + dx, az + dz, radius, bx - dx, bz - dz)
    .corner(bx - dx, bz - dz, radius, bx, bz);
  // Centreline rounds each arc independently. Snap the final tangent to the approach axis.
  line.pts[line.pts.length - 2] = bx - (east ? tangent : 0);
  line.pts[line.pts.length - 1] = bz - (east ? 0 : tangent);
  line.to(bx, bz);
}

type Path = ArrayLike<number>;

/**
 * Trace the kerbs of a connected street survey. Each section runs all the way between two
 * junctions or cuts. Only endpoints meet, and match exactly. A street crossing the district
 * boundary ends at a cut, so both kerbs reach the adjoining survey without a closing cap.
 * Interior blocks wind clockwise, the continuous outer rim (if there are no cuts) anticlockwise.
 */
export function blockFaces(sections: readonly Path[], halfWidth = 5) {
  const exits = new Map<string, Path[]>();
  const back = new Map<Path, Path>();
  function add(path: Path, reverse: Path): void {
    const key = path[0] + ',' + path[1];
    if (!exits.has(key)) exits.set(key, []);
    exits.get(key)!.push(path);
    back.set(path, reverse);
  }
  for (const path of sections) {
    const reverse = reversed(path);
    add(path, reverse);
    add(reverse, path);
  }

  // With south down the map, atan2 increases clockwise. Leaving just before the return
  // leg in that order keeps the same city block on our right through T's and crossroads.
  const angle = (p: Path) => Math.atan2(p[3]! - p[1]!, p[2]! - p[0]!);
  const next = new Map<Path, Path>();
  const starts: Path[] = [];
  for (const outgoing of exits.values()) {
    const n = outgoing.length;
    if (n === 1) {
      starts.push(outgoing[0]!);
      continue;
    }
    outgoing.sort((a, b) => angle(a) - angle(b));
    outgoing.forEach((p, i) => next.set(back.get(p)!, outgoing[(i + n - 1) % n]!));
  }

  const blocks: Float64Array[] = [], open: Float64Array[] = [];
  let rim: Float64Array | null = null;
  const seen = new Set<Path>();
  for (const start of [...starts, ...back.keys()]) {
    if (seen.has(start)) continue;
    const trace: number[] = [];
    let p: Path | undefined = start;
    do {
      seen.add(p);
      for (let i = 0; i < p.length - 2; i++) trace.push(p[i]!);
      const outgoing = next.get(p);
      if (!outgoing) trace.push(p[p.length - 2]!, p[p.length - 1]!);
      p = outgoing;
    } while (p && p !== start);

    const face = offsetLine(Float64Array.from(trace), halfWidth, p === start);
    if (!p) open.push(face);
    else if (loopArea2(face) > 0) blocks.push(face);
    else rim = face;
  }
  return { blocks, rim, open };
}
