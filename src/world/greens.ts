// The greens round the bays on a plan that bends: between the pavement of the streets round a bay and the walk along its
// water, a lawn with trees in loose groups, shrubs along the walk, and paths down to the water with two benches at the end
// of each. So are the banks of a canal that runs through a green valley (StreetPlan.valley). Worked out from the streets' kerbs and the coast, so that the drawing, the props and the colliders agree. The old
// grid has none.

import { within } from '../core/math';
import { Rng } from '../core/rng';
import { worldX, worldZ } from './frame';
import { addProp, type CityLayout } from './layout';
import { Taken } from './taken';
import { LineIndex, lineLength, nearestOnLine, nearness, OutlineIndex, pointAt, pointsOn } from './outline';

export interface GreenPath {
  /** Its middle line from the pavement to the walk: x, z pairs. */
  pts: Float64Array;
  width: number;
  /** Trodden earth instead of slabs. */
  track?: boolean;
}

/** The walk (m) between a bay's green and its water. */
export const GREEN_WALK = 4.5;
const PATH_W = 2.4;
/** A path every so far (m) along a green, where the lawn is at least this deep (m). */
const PATHS = 90;
const PATH_DEEP = 7;
/** How far (m) a path swings off the straight way on its way down. */
const SWING = 1.8;
/** The groups of trees lie this far (m) apart, and hold their trees this far apart at least. */
const GROUPS = [13, 26] as const;
const TREES = 4.4;
/** Where a lawn is wide, a group stands in every square of this side (m) that has none within ALONE m. */
const WIDE = 17;
const ALONE = 11;
/** A shrub's distance (m) from the next one in a run, and the run's and the gap's length (m). */
const SHRUB = 1.35;
const RUNS = [4, 10] as const;
const GAPS = [7, 20] as const;
/** The step (m) in which a green's depth is felt out, and as far (m) as it is. */
const FEEL = 0.5;
const REACH = 45;

/** The track along a wild headland (StreetPlan.wild) and how far (m) it winds off its middle; its pieces (m); its thickets' step (m). */
const TRACK_W = 3.2;
const TRACK_WIND = 3.5;
const TRACK_PIECE = 30;
const WILD_STEP = 3.4;

const paths = new WeakMap<CityLayout, GreenPath[]>();

/** The paths layGreens laid on this layout, a track in pieces. */
export function greenPaths(L: CityLayout): readonly GreenPath[] {
  return paths.get(L) ?? [];
}

export function layGreens(L: CityLayout): void {
  const shape = L.shape!;
  const out: GreenPath[] = [];
  paths.set(L, out);
  const shores = L.coast.map((c) => c.pts);
  const toWater = (x: number, z: number) => Math.min(...shores.map((p) => nearestOnLine(p, x, z, true).d));
  // The same near the water, quickly, for the many places it is asked of.
  const byWater = new LineIndex(shores.map((p) => Float64Array.from([...p, p[0]!, p[1]!])), 8);
  // What is there already, with the room it is left.
  const taken = new Taken([
    ...L.props.map((p): [number, number, number] => [p.x, p.z, p.kind === 'tree' || p.kind === 'palm' ? TREES : 2.2]),
    ...L.openSpots.map((p): [number, number, number] => [p.x, p.z, 2.5]),
    ...L.pois.map((p): [number, number, number] => [p.x, p.z, 4]),
    ...L.arches.flatMap((q) => [q.x0, q.x1].flatMap((x) => q.ribs.map((z): [number, number, number] => [worldX(q.frame, x, z), worldZ(q.frame, x, z), 3]))),
  ]);
  const free = (x: number, z: number, less = 0) => !taken.at(x, z, -less);
  L.kerbs.forEach((kerb, k) => {
    if (kerb.kind === 'ring') return;
    const long = lineLength(kerb.back);
    const along = pointsOn(kerb.back);
    const kerbBy = nearness(kerb.back);
    const rng = new Rng(0x6b2e + k * 7919);
    /** The spot s m along the pavement's edge and d m out over the lawn. */
    const at = (s: number, d: number) => {
      const p = along(s);
      return { x: p.x - p.dz * d, z: p.z + p.dx * d, nx: -p.dz, nz: p.dx };
    };
    /** How deep the lawn is at s: to the walk along the water, or to where another street's pavement comes nearer. */
    const deepAt = (s: number): number => {
      for (let d = FEEL; d < REACH; d += FEEL) {
        const p = at(s, d);
        if (!shape.isLand(p.x, p.z) || byWater.dist(p.x, p.z) < GREEN_WALK) return d - FEEL;
        if (kerbBy(p.x, p.z, d - 0.3) || shape.isRoad(p.x, p.z)) return 0;
      }
      return 0;
    };
    if (long < 12 || inPort(shape, kerb.back)) return;
    const deep = Array.from({ length: Math.floor(long) + 1 }, (_, s) => deepAt(s));
    const depth = (s: number) => deep[Math.max(0, Math.min(deep.length - 1, Math.round(s)))]!;

    // A path where the lawn is deepest in each stretch, clear of its ends.
    const mine: GreenPath[] = [];
    const n = Math.max(1, Math.round(long / PATHS));
    for (let i = 0; i < n; i++) {
      const [s0, s1] = [Math.max(8, ((i + 0.2) * long) / n), Math.min(long - 8, ((i + 0.8) * long) / n)];
      let best = -1;
      for (let s = Math.ceil(s0); s < s1; s++) if (depth(s) >= PATH_DEEP && depth(s) < 32 && (best < 0 || depth(s) > depth(best))) best = s;
      if (best < 0) continue;
      const d = depth(best);
      const way = rng.chance(0.5) ? SWING : -SWING;
      const pts: number[] = [];
      for (let q = 0; q <= 24; q++) {
        const f = q / 24;
        const p = at(best, -0.3 + (d + 1.1) * f);
        const swing = way * Math.sin(f * Math.PI * 2) * Math.min(1, d / 14);
        pts.push(p.x + p.nz * swing, p.z - p.nx * swing);
      }
      mine.push({ pts: Float64Array.from(pts), width: PATH_W });
      // The benches on the walk by the path's end, looking over the water, a bin by one of them.
      for (const side of [-1, 1]) {
        const p = at(best, d + 0.75);
        let [x, z] = [p.x + p.nz * side * 3.4, p.z - p.nx * side * 3.4];
        // The shore need not run as the street does: straight towards the water, to the same way off it as the path's end.
        const [gx, gz] = [toWater(x - 0.5, z) - toWater(x + 0.5, z), toWater(x, z - 0.5) - toWater(x, z + 0.5)];
        const l = Math.hypot(gx, gz);
        if (l < 0.5) continue;
        const [nx, nz] = [gx / l, gz / l];
        const on = toWater(x, z) - (GREEN_WALK - 0.75);
        [x, z] = [x + nx * on, z + nz * on];
        if (!shape.isLand(x, z) || shape.isRoad(x, z) || !free(x, z)) continue;
        addProp(L, 'bench', x, z, Math.atan2(nx, nz), 1);
        taken.add(x, z, 2.4);
        if (side < 0) continue;
        const [bx, bz] = [x + nz * 1.7, z - nx * 1.7];
        if (free(bx, bz, 0.9)) addProp(L, 'bin', bx, bz, 0, 1);
      }
    }
    out.push(...mine);
    const offPaths = (x: number, z: number) => Math.min(Infinity, ...mine.map((q) => nearestOnLine(q.pts, x, z).d));
    const put = (kind: 'tree' | 'bush', x: number, z: number, room: number, scale: number) => {
      addProp(L, kind, x, z, rng.range(0, 6.28), scale);
      taken.add(x, z, room);
    };

    for (let s = rng.range(5, 14); s < long - 4; s += rng.range(GROUPS[0], GROUPS[1])) {
      const d = depth(s);
      if (d < 5) continue;
      const mid = rng.range(3, d - 1.5);
      const count = 1 + Math.floor(d / 6) + rng.int(0, 2);
      for (let q = 0, tries = 0; q < count && tries < 24; tries++) {
        const [a, r] = [rng.range(0, 6.28), 7.5 * Math.sqrt(rng.next())];
        const [ts, td] = [s + Math.cos(a) * r, mid + Math.sin(a) * r];
        if (ts < 2 || ts > long - 2 || td < 2.6 || td > depth(ts) - 1.8) continue;
        const p = at(ts, td);
        if (!free(p.x, p.z) || offPaths(p.x, p.z) < 2.6 || kerbBy(p.x, p.z, 2.4)) continue;
        put('tree', p.x, p.z, TREES, rng.range(0.75, 1.2));
        q++;
      }
    }
    for (let s = rng.range(2, 10); s < long - 2; s += rng.range(GAPS[0], GAPS[1])) {
      for (const end = Math.min(long - 1, s + rng.range(RUNS[0], RUNS[1])); s < end; s += SHRUB * rng.range(0.85, 1.2)) {
        const d = depth(s) - rng.range(0.9, 1.7);
        if (d < 2.5) continue;
        const p = at(s, d);
        if (!free(p.x, p.z, 1) || offPaths(p.x, p.z) < 2.3) continue;
        put('bush', p.x, p.z, 1.9, rng.range(0.7, 1.1));
      }
    }
  });
  // The wide lawns past the reach of any one street's edge.
  const rng = new Rng(0x51d3);
  const blocks = new OutlineIndex(L.blocks.map((b) => b.outline), true);
  const lines = L.kerbs.map((k) => ({ quay: k.kind !== 'ring' && !inPort(shape, k.back), pts: k.back }));
  const [byQuay, byOther] = [true, false].map((quay) => new LineIndex(lines.filter((l) => l.quay === quay).map((l) => l.pts), REACH)) as [LineIndex, LineIndex];
  const lawn = (x: number, z: number): boolean => {
    const d = byQuay.dist(x, z);
    if (d >= REACH || d <= 2.4 || byOther.dist(x, z) < d || byWater.dist(x, z) <= GREEN_WALK + 1.8) return false;
    return shape.isLand(x, z) && !shape.isRoad(x, z) && !blocks.contains(x, z) && !out.some((p) => nearestOnLine(p.pts, x, z).d < 2.6);
  };
  const trees = L.props.filter((p) => p.kind === 'tree');
  const ends = lines.filter((l) => l.quay).flatMap((l) => Array.from({ length: l.pts.length / 2 }, (_, i) => [l.pts[2 * i]!, l.pts[2 * i + 1]!] as const));
  const [x0, x1] = [Math.min(...ends.map((p) => p[0])), Math.max(...ends.map((p) => p[0]))];
  const [z0, z1] = [Math.min(...ends.map((p) => p[1])), Math.max(...ends.map((p) => p[1]))];
  for (let gz = z0; gz < z1; gz += WIDE) for (let gx = x0; gx < x1; gx += WIDE) {
    const [cx, cz] = [gx + rng.range(0.2, 0.8) * WIDE, gz + rng.range(0.2, 0.8) * WIDE];
    if (!lawn(cx, cz) || trees.some((p) => within(p.x - cx, p.z - cz, ALONE))) continue;
    const count = rng.int(2, 5);
    for (let q = 0, tries = 0; q < count && tries < 24; tries++) {
      const [a, r] = [rng.range(0, 6.28), 7.5 * Math.sqrt(rng.next())];
      const [x, z] = [cx + Math.cos(a) * r, cz + Math.sin(a) * r];
      if (!lawn(x, z) || !free(x, z)) continue;
      trees.push(addProp(L, 'tree', x, z, rng.range(0, 6.28), rng.range(0.75, 1.2)));
      taken.add(x, z, TREES);
      q++;
    }
  }
  if (L.plan.wild) plantWild(L, L.plan.wild, out, toWater);
}

/** The track along a wild headland, pushed on to `out`, and what has grown up beside it: thickets, groves here and there, bare grass between. */
function plantWild(L: CityLayout, line: Float64Array, out: GreenPath[], toWater: (x: number, z: number) => number): void {
  const long = lineLength(line);
  // Round the line's corners by the mean of the places about each, and off it as it goes.
  const way: number[] = [];
  for (let s = 0; s <= long; s += 2) {
    const [by, n] = [Math.min(14, s, long - s), 6];
    let [x, z] = [0, 0];
    for (let q = -n; q <= n; q++) {
      const p = pointAt(line, s + (by * q) / n);
      x += p.x / (2 * n + 1);
      z += p.z / (2 * n + 1);
    }
    const p = pointAt(line, s);
    const wind = TRACK_WIND * Math.sin(s * 0.052) * Math.min(1, s / 20);
    way.push(x - p.dz * wind, z + p.dx * wind);
  }
  const track = Float64Array.from(way);
  const step = TRACK_PIECE / 2;
  for (let k = 0; 2 * k + 2 < track.length; k += step) out.push({ pts: track.slice(2 * k, 2 * (k + step + 1)), width: TRACK_W, track: true });
  const rng = new Rng(0x3f19);
  const trees: Array<[number, number]> = [];
  for (let s = 34; s < long; s += WILD_STEP) for (let d = -40; d <= 40; d += WILD_STEP) {
    const p = pointAt(line, s + rng.range(-1.5, 1.5));
    const [x, z] = [p.x - p.dz * (d + rng.range(-1.5, 1.5)), p.z + p.dx * (d + rng.range(-1.5, 1.5))];
    const thick = Math.sin(x * 0.071 + 1.3 * Math.sin(z * 0.043)) + Math.sin(z * 0.087 + 0.6);
    const grow = rng.next();
    if (thick < 0.1 || !L.shape!.isLand(x, z) || toWater(x, z) < 5) continue;
    const off = nearestOnLine(track, x, z).d - TRACK_W / 2;
    if (thick > 0.6 && grow < 0.3 && off > 1.6 && !trees.some(([tx, tz]) => Math.hypot(tx - x, tz - z) < TREES)) {
      trees.push([x, z]);
      addProp(L, 'tree', x, z, rng.range(0, 6.28), rng.range(0.6, 1.05));
    } else if (grow > 0.55 && off > 1.2) addProp(L, 'bush', x, z, rng.range(0, 6.28), rng.range(0.8, 1.5));
  }
}

const inPort = (shape: NonNullable<CityLayout['shape']>, line: Float64Array): boolean => {
  const p = pointAt(line, lineLength(line) / 2);
  return shape.seaName(p.x - p.dz * 2, p.z + p.dx * 2) === 'Port Basin';
};
