// The grass verges in front of the house lots: where they lie, from the layout alone (no three.js), for the ground's
// lawn mesh, the tree grates that keep out of them and the tyres' sound on soft ground.

import { CROSSWALK_W, SIDEWALK_W } from '../../world/constants';
import { inPlanRect, planRect, rectCentre, toWorld, type PlanRect } from '../../world/frame';
import type { Block, CityLayout, GroundKind, Rect } from '../../world/layout';
import { nearestOnLine } from '../../world/outline';
import type { PlanDrive } from '../../world/streets';
import { Band, blockRound, inRing, kerbOf, ringArea2 } from './shapes';

/** Width (m) of the kerbstone band along the kerb edge of every sidewalk. */
export const KERBSTONE_W = 0.3;
/** Lawns spill this far (m) onto the paving where they meet a sidewalk; the shader frays the strip. */
export const LAWN_OVERHANG = 0.1;

/**
 * In front of a house lot a grass verge runs between the kerbstones and the footpath, from VERGE_FROM to VERGE_TO (m)
 * out from the kerb: the lamps (0.9 m) and trees (1.1 m) stand in it, and people walk the footpath beyond (2.2 m).
 */
export const VERGE_FROM = KERBSTONE_W;
export const VERGE_TO = 1.8;
/** Verges stop this far (m) short of a block's corners, so the crossings land on paving. */
const VERGE_CORNER = CROSSWALK_W + 1;

/** A yard's side lies at most this far (m) behind the sidewalk of the street it faces, where the block is not its lot's shape. */
const VERGE_REACH = 12;

const verges = new WeakMap<CityLayout, Band[]>();

/** The verges in front of every house lot (yard) that reaches its block's sidewalk, in layout order. */
export function vergesOf(layout: CityLayout): Band[] {
  const known = verges.get(layout);
  if (known) return known;
  const out: Band[] = [];
  for (const g of layout.ground) {
    if (g.kind !== 'yard') continue;
    const mid = rectCentre(g.frame, g.rect);
    const b = blockRound(layout, mid.x, mid.z);
    if (!b) continue;
    const line = kerbOf(b);
    const { minX, minZ, maxX, maxZ } = g.rect;
    // The yard's sides on the lot's edge, each from its first corner to its last as the kerb runs.
    const sides = [
      { on: Math.abs(minZ - b.lot.minZ) < 0.01, a: [minX, minZ], z: [maxX, minZ] },
      { on: Math.abs(maxZ - b.lot.maxZ) < 0.01, a: [maxX, maxZ], z: [minX, maxZ] },
      { on: Math.abs(minX - b.lot.minX) < 0.01, a: [minX, maxZ], z: [minX, minZ] },
      { on: Math.abs(maxX - b.lot.maxX) < 0.01, a: [maxX, minZ], z: [maxX, maxZ] },
    ] as const;
    for (const side of sides) {
      if (!side.on) continue;
      const a = toWorld(g.frame, side.a[0], side.a[1]);
      const z = toWorld(g.frame, side.z[0], side.z[1]);
      // The leg of the kerb that runs along this side: nearest its middle of those that run its way.
      const [mx, mz] = [(a.x + z.x) / 2, (a.z + z.z) / 2];
      let best = Infinity;
      let leg = { from: 0, to: 0 };
      for (const l of line.legs()) {
        if (l.to - l.from < 1) continue;
        const n = line.near(mx, mz, l.from, l.to);
        const d = line.dir(n.s);
        if (d.x * (z.x - a.x) + d.z * (z.z - a.z) > 0 && n.right < best) {
          best = n.right;
          leg = l;
        }
      }
      if (best > SIDEWALK_W + VERGE_REACH) continue;
      const from = Math.max(line.near(a.x, a.z, leg.from, leg.to).s, leg.from + VERGE_CORNER);
      const to = Math.min(line.near(z.x, z.z, leg.from, leg.to).s, leg.to - VERGE_CORNER);
      if (to - from >= 1) out.push(new Band(line, from, to, VERGE_FROM, VERGE_TO));
    }
  }
  verges.set(layout, out);
  return out;
}

/** The ground a block's lot leaves free inside its sidewalk, where the block is not the lot's shape; in a block of rows, what its parcels leave. */
export interface Wedge {
  block: Block;
  /** The lot, or the ground of each parcel. */
  laid: readonly PlanRect[];
  /** Whether the block has rows (world/rows.ts), or a landmark. */
  rows: boolean;
  /** The private drives into it. */
  drives: readonly PlanDrive[];
  /** The kind of ground the block has the most of; paved before a garage. */
  kind: GroundKind;
  /** The sidewalk's inner edge, clockwise, each corner once. */
  ring: Float64Array;
  /** The box round it. */
  box: Rect;
}

const wedges = new WeakMap<CityLayout, Wedge[]>();

export function wedgesOf(layout: CityLayout): Wedge[] {
  const known = wedges.get(layout);
  if (known) return known;
  const out: Wedge[] = [];
  const built = new Set(layout.buildings.flatMap((b) => (b.parcel ? [b.parcel.block] : [])));
  // (Those that a landmark has to itself are laid like them: its ground, and what that leaves.)
  for (const { frame } of layout.sights) for (const b of layout.blocks) if (b.district !== 'park' && inRing(b.outline, frame.x, frame.z)) built.add(b.id);
  for (const block of layout.blocks) {
    const line = kerbOf(block);
    const ring: number[] = [];
    for (let i = 0; i < line.n; i++) {
      const [x, z] = [line.inner[2 * i]!, line.inner[2 * i + 1]!];
      const m = ring.length;
      if ((m && Math.hypot(ring[m - 2]! - x, ring[m - 1]! - z) < 0.01) || (m > 4 && Math.hypot(ring[0]! - x, ring[1]! - z) < 0.01)) continue;
      ring.push(x, z);
    }
    const { minX, minZ, maxX, maxZ } = block.lot;
    if (ringArea2(ring) / 2 - (maxX - minX) * (maxZ - minZ) < 1) continue;
    const share = new Map<GroundKind, number>();
    const rows = built.has(block.id);
    const laid: PlanRect[] = [];
    for (const g of layout.ground) {
      const p = rectCentre(g.frame, g.rect);
      if (!inRing(block.outline, p.x, p.z)) continue;
      laid.push(planRect(g.frame, g.rect));
      // Between shops there is paving, however many cars are parked behind them.
      if (!rows || g.kind !== 'parking') share.set(g.kind, (share.get(g.kind) ?? 0) + (g.rect.maxX - g.rect.minX) * (g.rect.maxZ - g.rect.minZ));
    }
    // (Cars are driven over it into a garage that stands back on its lot: Lou's.)
    const garage = !rows && layout.garages.some((g) => inRing(block.outline, rectCentre(g.frame, g.rect).x, rectCentre(g.frame, g.rect).z));
    const kind = garage ? 'plaza' : [...share].sort((p, q) => q[1] - p[1])[0]?.[0] ?? 'plaza';
    const xs = ring.filter((_, i) => i % 2 === 0);
    const zs = ring.filter((_, i) => i % 2 === 1);
    out.push({ block, laid: rows ? laid : [planRect(block.frame, block.lot)], rows, drives: (layout.plan.drives ?? []).filter((d) => inRing(block.outline, d.pts[d.pts.length - 2]!, d.pts[d.pts.length - 1]!)), kind, ring: Float64Array.from(ring), box: { minX: Math.min(...xs), minZ: Math.min(...zs), maxX: Math.max(...xs), maxZ: Math.max(...zs) } });
  }
  wedges.set(layout, out);
  return out;
}

const onDrive = (drives: readonly PlanDrive[], x: number, z: number): boolean =>
  drives.some((d) => Math.hypot(x - d.pts[d.pts.length - 2]!, z - d.pts[d.pts.length - 1]!) < d.circle || nearestOnLine(d.pts, x, z).d < d.width / 2);

/** Whether (x, z) lies on a wedge. */
export const onWedge = (w: Wedge, x: number, z: number): boolean =>
  x > w.box.minX && x < w.box.maxX && z > w.box.minZ && z < w.box.maxZ && inRing(w.ring, x, z) && !w.laid.some((r) => inPlanRect(r.frame, r, x, z)) && !onDrive(w.drives, x, z);

const soft = (kind: GroundKind): boolean => kind === 'grass' || kind === 'yard' || kind === 'dirt';

/** What the tyres roar louder on, apart from the beach: lawns, yards, dirt and the grass verges on the sidewalks. */
export const softGroundAt = (layout: CityLayout, x: number, z: number): boolean =>
  layout.ground.some((g) => soft(g.kind) && inPlanRect(g.frame, g.rect, x, z)) || vergesOf(layout).some((v) => v.contains(x, z)) || wedgesOf(layout).some((w) => soft(w.kind) && onWedge(w, x, z));
