// The farmland between the county's plots, on a plan that bends: strips along the roads, ploughed, mown or left as
// stubble, their edges running with the roads' bends. They are paint, on the land map (render/country/land.ts) and the
// map screen (ui/cityMap.ts): no crop, no collider, nothing the simulation knows of.

import { hashInts, rectContains, type CityLayout, type Rect } from '../layout';
import { loopArea2, nearestOnLine, nearness, OutlineIndex, simplify, traceField } from '../outline';
import { riseAt } from '../terrain';
import { inLake } from './index';

export type PatchKind = 'ploughed' | 'mown' | 'stubble';

export interface Patch {
  /** Its edge, a closed line. */
  pts: Float64Array;
  /** The outside edge and the unworked islands around trees within it. */
  outline: OutlineIndex;
  kind: PatchKind;
  box: Rect;
  /** The unit direction of the tractor's rows, along the longest side. */
  dx: number;
  dz: number;
}

function strip(pts: Float64Array, outline: OutlineIndex, kind: PatchKind): Patch {
  const box = { minX: Infinity, minZ: Infinity, maxX: -Infinity, maxZ: -Infinity };
  let dx = 1, dz = 0, longest = 0;
  for (let k = 0; k < pts.length; k += 2) {
    const x = pts[k]!, z = pts[k + 1]!;
    box.minX = Math.min(box.minX, x);
    box.maxX = Math.max(box.maxX, x);
    box.minZ = Math.min(box.minZ, z);
    box.maxZ = Math.max(box.maxZ, z);
    const vx = pts[(k + 2) % pts.length]! - x, vz = pts[(k + 3) % pts.length]! - z;
    const length = Math.hypot(vx, vz);
    if (length > longest) {
      dx = vx / length;
      dz = vz / length;
      longest = length;
    }
  }
  return { pts, outline, kind, box, dx, dz };
}

/** The lattice (m) the strips are worked out on. */
const STEP = 8;
/** Metres kept free along a road's middle line, round a plot, from the shore, and between two strips. */
const ROAD = 17;
const PLOT = 9;
const HEADLAND = 6;
const SHORE = 26;
const BALK = 2.5;
/** The strips' depths off the road, and about how long they are along it. */
const BANDS = [ROAD, 74, 150] as const;
const LONG = 120;
/** The smallest strip worth ploughing (m2), and the share of them left as meadow. */
const LEAST = 1600;
const FALLOW = 0.22;
const KINDS: readonly PatchKind[] = ['mown', 'stubble', 'ploughed', 'mown', 'stubble'];

const known = new WeakMap<CityLayout, Patch[]>();

/** The county's strips; none on the straight grid. */
export function countyPatches(layout: CityLayout): readonly Patch[] {
  let out = known.get(layout);
  if (!out) known.set(layout, (out = layout.country.shore ? lay(layout) : []));
  return out;
}

function lay(layout: CityLayout): Patch[] {
  const { country } = layout;
  const shore = country.shore!;
  const b = country.bounds;
  const nx = Math.round((b.maxX - b.minX) / STEP) + 1;
  const nz = Math.round((b.maxZ - b.minZ) / STEP) + 1;
  // At each point: the road side it belongs to (-1: none), the metres along it and off it, and how far it is inside free ground.
  const side = new Int16Array(nx * nz).fill(-1);
  const along = new Float32Array(nx * nz);
  const off = new Float32Array(nx * nz);
  const free = new Float32Array(nx * nz);
  const gap = (r: Rect, x: number, z: number) => Math.hypot(Math.max(r.minX - x, 0, x - r.maxX), Math.max(r.minZ - z, 0, z - r.maxZ));
  const boxes = new Map<string, Rect>();
  // Only the nearest two roads affect a field. Most roads now lie across the Crown Range.
  const roads = country.roads.map(({ pts }) => ({ pts, near: nearness(pts) }));
  for (let j = 0; j < nz; j++) {
    for (let i = 0; i < nx; i++) {
      const [x, z] = [b.minX + i * STEP, b.minZ + j * STEP];
      let room = -shore.at(x, z) - SHORE;
      if (room <= -STEP || inLake(x, z) || country.plots.some((p) => rectContains(p.rect, x, z)) || riseAt(country.rises, x, z) > 0.3) continue;
      for (const p of country.plots) room = Math.min(room, gap(p.rect, x, z) - PLOT);
      let best = Infinity;
      let next = Infinity;
      const k = j * nx + i;
      roads.forEach((road, r) => {
        if (r >= 2 && !road.near(x, z, next)) return;
        const q = nearestOnLine(road.pts, x, z);
        if (q.d >= best) next = Math.min(next, q.d);
        else {
          next = best;
          best = q.d;
          const right = nearestSide(road.pts, x, z, q.s);
          side[k] = 2 * r + (right ? 1 : 0);
          along[k] = q.s;
        }
      });
      off[k] = best;
      free[k] = Math.min(room, (next - best) / 2 - BALK, next - ROAD);
      for (let n = 0; n + 1 < BANDS.length; n++) {
        const key = `${side[k]},${Math.floor(along[k]! / LONG)},${n}`;
        if (best < BANDS[n]! - STEP || best > BANDS[n + 1]! + STEP) continue;
        const o = boxes.get(key);
        if (!o) boxes.set(key, { minX: x, minZ: z, maxX: x, maxZ: z });
        else Object.assign(o, { minX: Math.min(o.minX, x), minZ: Math.min(o.minZ, z), maxX: Math.max(o.maxX, x), maxZ: Math.max(o.maxZ, z) });
      }
    }
  }
  // Keep a turning strip around the crops outside farm plots, the drives
  // and the woods. Stamp just the nearby grid points for each tree.
  function leave(rect: Rect, margin = HEADLAND): void {
    const reach = margin + STEP;
    const i0 = Math.max(0, Math.ceil((rect.minX - b.minX - reach) / STEP));
    const i1 = Math.min(nx - 1, Math.floor((rect.maxX - b.minX + reach) / STEP));
    const j0 = Math.max(0, Math.ceil((rect.minZ - b.minZ - reach) / STEP));
    const j1 = Math.min(nz - 1, Math.floor((rect.maxZ - b.minZ + reach) / STEP));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const k = j * nx + i;
      free[k] = Math.min(free[k]!, gap(rect, b.minX + i * STEP, b.minZ + j * STEP) - margin);
    }
  }
  for (const { rect } of [...country.farms.fields, ...country.valley.fields]) leave(rect);
  for (const r of [...country.valley.drives, ...country.farms.hedges, ...country.valley.hedges]) leave(r);
  for (let i = country.firstProp; i < layout.props.length; i++) {
    const { kind, scale, x, z } = layout.props[i]!;
    if (kind === 'tree' || kind === 'pine' || kind === 'bush' || kind === 'roadside') {
      leave({ minX: x, maxX: x, minZ: z, maxZ: z }, HEADLAND + (kind === 'bush' ? 1 : 3) * scale);
    }
  }

  const out: Patch[] = [];
  for (const [key, box] of boxes) {
    const [s, m, n] = key.split(',').map(Number) as [number, number, number];
    const seed = hashInts(s + 11, m * 31 + n);
    if ((seed >>> 8) % 100 < FALLOW * 100) continue;
    const point = (i: number, j: number): number => {
      const k = j * nx + i;
      if (i < 0 || j < 0 || i >= nx || j >= nz || side[k] !== s) return -STEP;
      const inner = n === 0 ? off[k]! - BANDS[0] : off[k]! - BANDS[n]! - BALK;
      return Math.max(-STEP, Math.min(free[k]!, inner, BANDS[n + 1]! - BALK - off[k]!, along[k]! - m * LONG - BALK, (m + 1) * LONG - BALK - along[k]!));
    };
    const f = (x: number, z: number): number => {
      const [u, v] = [(x - b.minX) / STEP, (z - b.minZ) / STEP];
      const [i, j] = [Math.floor(u), Math.floor(v)];
      return (point(i, j) * (1 - u + i) + point(i + 1, j) * (u - i)) * (1 - v + j) + (point(i, j + 1) * (1 - u + i) + point(i + 1, j + 1) * (u - i)) * (v - j);
    };
    const loops = traceField(f, box.minX - 2 * STEP, box.minZ - 2 * STEP, box.maxX + 2 * STEP, box.maxZ + 2 * STEP, STEP);
    // traceField gives every loop the same winding. Attach nested loops to
    // their parcel so a lone oak gets the same headland as a forest edge.
    loops.sort((a, b) => loopArea2(b) - loopArea2(a));
    while (loops.length) {
      const loop = loops.shift()!;
      if (loopArea2(loop) / 2 < LEAST) break;
      const pts = Float64Array.from(simplify([...loop, loop[0]!, loop[1]!], 0.8).slice(0, -2));
      const outer = new OutlineIndex([pts]);
      const holes = loops.filter((p) => outer.contains(p[0]!, p[1]!));
      for (const hole of holes) loops.splice(loops.indexOf(hole), 1);
      const outline = holes.length ? new OutlineIndex([pts, ...holes]) : outer;
      out.push(strip(pts, outline, KINDS[seed % KINDS.length]!));
    }
  }
  return out;
}

/** Whether (x, z) lies to the right of the way along the line, at the metre s of it that is nearest. */
function nearestSide(p: ArrayLike<number>, x: number, z: number, s: number): boolean {
  let k = 0;
  for (let left = s; k + 5 < p.length; k += 2) {
    const l = Math.hypot(p[k + 2]! - p[k]!, p[k + 3]! - p[k + 1]!);
    if (left <= l) break;
    left -= l;
  }
  return (p[k + 2]! - p[k]!) * (z - p[k + 1]!) - (p[k + 3]! - p[k + 1]!) * (x - p[k]!) > 0;
}
