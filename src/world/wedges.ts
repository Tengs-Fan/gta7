// What stands on the ground a bent block leaves free between its sidewalk and whatever is laid out behind it: raised beds
// with trees before shops, special buildings and car parks, clipped hedges before houses. Worked out from the kerb's line
// and what stands behind it, so that the drawing, the props and the colliders agree. The old grid has no such ground.

import { within } from '../core/math';
import { CURB_H, SIDEWALK_W } from './constants';
import { frameAt, inPlanRect, localX, localZ, planRect, rectCentre, toWorld, type Frame, type PlanRect } from './frame';
import { courtsOn, courtSolids, type Court } from './courts';
import { BOUND_HIGH, gardenOf } from './gables';
import { addProp, hashInts, type Block, type CityLayout, type Rect } from './layout';
import { Places } from './shops';
import { SIGHTS } from './sights';
import { insetLoop, lineLength, OutlineIndex, pointAt } from './outline';
import { Taken } from './taken';
import { yardOn } from './yards';

/** A raised bed: its edge on the sidewalk, `STEP` m apart, each spot with the unit direction into the block and the bed's depth (m) there. */
export interface WedgeBed {
  line: Array<{ x: number; z: number; nx: number; nz: number; deep: number }>;
  seed: number;
}

/** Bicycle hoops in a way through between two beds; the bicycles stand along (sin rot, cos rot). */
export interface WedgeRack {
  x: number;
  z: number;
  rot: number;
  hoops: number;
  seed: number;
}

export interface Wedges {
  beds: WedgeBed[];
  /** Lines of clipped hedge, `STEP` m from spot to spot. */
  hedges: Array<Array<{ x: number; z: number }>>;
  racks: WedgeRack[];
  /** The trees, which are props as well (layWedges). */
  trees: Array<{ x: number; z: number; seed: number }>;
  /** Benches and bins on the paving at the blocks' slanted corners, and the yards' with their lamps, props as well; a bench looks along (sin rot, cos rot). */
  seats: Array<{ kind: 'bench' | 'bin' | 'lamp'; x: number; z: number; rot: number }>;
  /** The lawns' bushes, props as well, and the bays the big car parks get in their middle (yards.ts). */
  bushes: Array<{ x: number; z: number; seed: number }>;
  bays: Array<{ x: number; z: number; heading: number }>;
  /** What the yards are for, on a plan that says so (courts.ts). */
  courts: Court[];
}

export const STEP = 0.5;
/** A bay this near (m) to its kerb is at the street, whose lanes missions/spots.ts looks for within 15 m of it. */
const PULL_OUT = 14;
/** Height (m) of a bed's kerb over the pavement. */
export const BED_KERB = 0.24;
/** How high a bed with its hedge stands, and a garden's hedge (m). */
const BED_HIGH = 0.5;
const HEDGE_HIGH = 0.75;
/** Paving kept free along a building's front, and between a bed and other ground (m). */
const WALK = 2.2;
const EDGE = 0.2;
/** A bed's least and greatest depth, its longest and shortest run, and the way through between two (m). */
const THIN = 0.9;
const DEEP = 2.8;
const RUN = 9;
const SHORT = 3;
const GAP = 3.4;
/** How far (m) from a corner's bend nothing is planted, and how much the kerb turns (rad) over that length to be one. */
const CORNER = 5;
const BEND = 0.45;
/** The least distance (m) between two trees, new or old. */
const TREES = 9.5;
/** The least depth (m) of open paving behind a corner that gets a tree and a bench. */
const TIP = 5;
/** How far (m) into the block it is looked for what stands there. */
const LOOK = 14;

const plans = new WeakMap<CityLayout, Wedges>();
const NONE: Wedges = { beds: [], hedges: [], racks: [], trees: [], seats: [], bushes: [], bays: [], courts: [] };

/** What layWedges put on this layout. */
export function wedgesOf(L: CityLayout): Wedges {
  return plans.get(L) ?? NONE;
}

/** Metres from the world's (x, z) along (nx, nz) to where it enters the rectangle: 0 inside, Infinity where it does not. */
export function entry(f: Frame, r: Rect, x: number, z: number, nx: number, nz: number): number {
  let near = 0;
  let far = Infinity;
  for (const [p, v, a, b] of [[localX(f, x, z), f.cos * nx - f.sin * nz, r.minX, r.maxX], [localZ(f, x, z), f.sin * nx + f.cos * nz, r.minZ, r.maxZ]] as const) {
    if (Math.abs(v) < 1e-9) {
      if (p < a || p > b) return Infinity;
      continue;
    }
    near = Math.max(near, Math.min((a - p) / v, (b - p) / v));
    far = Math.min(far, Math.max((a - p) / v, (b - p) / v));
  }
  return near <= far ? near : Infinity;
}

interface Kerb {
  length: number;
  at(s: number): { x: number; z: number; nx: number; nz: number };
}

/** A block's kerb by its length: spots on it and the way into the block (it runs clockwise seen from above). */
function kerbOf(o: Float64Array): Kerb {
  const n = o.length / 2;
  const to: number[] = [0];
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    to.push(to[i]! + Math.hypot(o[2 * j]! - o[2 * i]!, o[2 * j + 1]! - o[2 * i + 1]!));
  }
  const length = to[n]!;
  return {
    length,
    at(s) {
      const d = ((s % length) + length) % length;
      let [lo, hi] = [0, n - 1];
      while (lo < hi) {
        const mid = (lo + hi + 1) >> 1;
        if (to[mid]! <= d) lo = mid;
        else hi = mid - 1;
      }
      const [i, j] = [lo, (lo + 1) % n];
      const l = to[i + 1]! - to[i]!;
      const [ux, uz] = [(o[2 * j]! - o[2 * i]!) / l, (o[2 * j + 1]! - o[2 * i + 1]!) / l];
      return { x: o[2 * i]! + ux * (d - to[i]!), z: o[2 * i + 1]! + uz * (d - to[i]!), nx: -uz, nz: ux };
    },
  };
}

/** What a block's edge looks at, gathered once for it. */
interface Behind {
  buildings: Array<{ frame: Frame; rect: Rect; house: boolean; x: number; z: number; r: number; half: number }>;
  ground: Array<PlanRect & { x: number; z: number; r: number; half: number }>;
  /** Rectangles and spots to keep open, each with its margin (m). */
  open: Array<[PlanRect, number]>;
  spots: Taken;
}

function behind(L: CityLayout, b: Block, rooms: Places['rooms']): Behind {
  const c = rectCentre(b.frame, b.rect);
  let reach = 0;
  for (let k = 0; k < b.outline.length; k += 2) reach = Math.max(reach, Math.hypot(b.outline[k]! - c.x, b.outline[k + 1]! - c.z));
  const near = (f: Frame, r: Rect) => {
    const p = rectCentre(f, r);
    return Math.hypot(p.x - c.x, p.z - c.z) < reach + Math.hypot(r.maxX - r.minX, r.maxZ - r.minZ) / 2;
  };
  const spots = new Taken();
  const add = (p: { x: number; z: number }, r: number) => {
    if (Math.hypot(p.x - c.x, p.z - c.z) < reach) spots.add(p.x, p.z, r);
  };
  for (const p of L.pois) add(p, 4);
  for (const p of L.parking) add(p, 3.2);
  for (const p of L.openSpots) add(p, 2.5);
  for (const p of L.ramps) add(p, 9);
  for (const p of L.props) add(p, p.kind === 'container' ? Math.max(p.w, p.d) / 2 + 0.5 : p.kind === 'bench' ? 1.6 : 0.9);
  const open: Array<[PlanRect, number]> = [];
  for (const g of L.garages) {
    if (!near(g.frame, g.rect)) continue;
    // Out of its door to the road.
    const r = { ...g.rect };
    if (g.side === 'N') r.minZ -= LOOK + 6;
    else if (g.side === 'S') r.maxZ += LOOK + 6;
    else if (g.side === 'W') r.minX -= LOOK + 6;
    else r.maxX += LOOK + 6;
    open.push([planRect(g.frame, r), 1]);
  }
  // The rooms one can walk into show their fronts to the road.
  for (const p of rooms) if (near(p.frame, p.rect)) open.push([planRect(p.frame, p.box(0, p.plan.w, -LOOK, 0)), 0.3]);
  for (const d of L.plan.drives ?? []) {
    for (let s = 0; s < lineLength(d.pts); s += 3) add(pointAt(d.pts, s), d.width / 2 + 1);
    add({ x: d.pts[d.pts.length - 2]!, z: d.pts[d.pts.length - 1]! }, d.circle + 0.5);
  }
  /** With its middle, half its diagonal, and the radius past which it is out of sight of a spot. */
  const seen = <T extends { frame: Frame }>(q: T, r: Rect) => {
    const half = Math.hypot(r.maxX - r.minX, r.maxZ - r.minZ) / 2;
    return { ...q, ...rectCentre(q.frame, r), half, r: half + LOOK + 1 };
  };
  return {
    buildings: [
      ...L.buildings.filter((q) => near(q.frame, q.rect)).map((q) => ({ frame: q.frame, rect: q.rect, house: q.style === 'house' })),
      ...L.garages.filter((g) => near(g.frame, g.rect)).map((g) => ({ frame: g.frame, rect: g.rect, house: false })),
      ...L.sights.map(({ ground: g }) => ({ frame: g.frame, rect: g, house: false })).filter((g) => near(g.frame, g.rect)),
    ].map((q) => seen(q, q.rect)),
    ground: L.ground.filter((g) => near(g.frame, g.rect)).map((g) => seen(planRect(g.frame, g.rect), g.rect)),
    open,
    spots,
  };
}

/** The wedges of a layout: a bed or a hedge along every stretch of kerb with room behind it. */
export function wedges(L: CityLayout): Wedges {
  const out: Wedges = { beds: [], hedges: [], racks: [], trees: [], seats: [], bushes: [], bays: [], courts: [] };
  const { rooms } = new Places(L);
  const grown = L.props.filter((p) => p.kind === 'tree' || p.kind === 'palm');
  for (const b of L.blocks) {
    // The parks and the attractions are laid out to their edges, and the docks' yards stay bare.
    if (b.district === 'park' || b.district === 'docks' || L.attractions.some((a) => inPlanRect(b.frame, b.rect, rectCentre(a.frame, a.rect).x, rectCentre(a.frame, a.rect).z))) continue;
    const kerb = kerbOf(b.outline);
    const B = behind(L, b, rooms);
    const inner = new OutlineIndex([insetLoop(b.outline, SIDEWALK_W)]);
    /** Whether a spot is within the sidewalks and `by` m from any building. */
    const clear = (x: number, z: number, by: number) => inner.contains(x, z) && !B.buildings.some((q) => within(q.x - x, q.z - z, q.half + 1.5 * by + 0.1) && inPlanRect(q.frame, q.rect, x, z, by));
    const spot = (s: number) => {
      const k = kerb.at(s);
      return { ...k, x: k.x + k.nx * (SIDEWALK_W + 0.1), z: k.z + k.nz * (SIDEWALK_W + 0.1) };
    };
    const nearKerb = (p: { x: number; z: number }, by: number) => {
      for (let s = 0; s < kerb.length; s += 2) {
        const k = kerb.at(s);
        if (within(k.x - p.x, k.z - p.z, by)) return true;
      }
      return false;
    };
    /** How deep a bed or a hedge may be at `s`, before what. */
    const room = (s: number): { deep: number; house: boolean } | null => {
      const p = spot(s);
      const [a, c] = [kerb.at(s - CORNER), kerb.at(s + CORNER)];
      if (a.nx * c.nx + a.nz * c.nz < Math.cos(BEND)) return null;
      let [front, house, patch] = [Infinity, false, Infinity];
      for (const q of B.buildings) {
        // (Past LOOK it makes no difference how far.)
        if (!within(q.x - p.x, q.z - p.z, q.r)) continue;
        const d = entry(q.frame, q.rect, p.x, p.z, p.nx, p.nz);
        if (d < front) [front, house] = [d, q.house];
      }
      for (const g of B.ground) if (within(g.x - p.x, g.z - p.z, g.r)) patch = Math.min(patch, entry(g.frame, g, p.x, p.z, p.nx, p.nz));
      // (Nothing within sight behind it: the middle of a block, whose ground is the streets'.)
      if (Math.min(front, patch) > LOOK) return null;
      const own = house && front < LOOK;
      const most = Math.min(house ? patch - EDGE : front - WALK, patch - EDGE, DEEP);
      // As deep as it stays clear of what comes in from the side.
      let deep = 0;
      while (deep < most && clear(p.x + p.nx * (deep + 0.2), p.z + p.nz * (deep + 0.2), own ? 0.3 : WALK)) deep += 0.2;
      return { deep: Math.min(deep, most), house: own };
    };
    const free = (x: number, z: number, by: number) =>
      clear(x, z, 0.3) && !B.spots.at(x, z, by) && !B.open.some(([r, m]) => inPlanRect(r.frame, r, x, z, m + by));
    const plantTree = (x: number, z: number, seed: number): void => {
      if (grown.some((t) => within(t.x - x, t.z - z, TREES)) || out.trees.some((t) => within(t.x - x, t.z - z, TREES)) || B.buildings.some((q) => inPlanRect(q.frame, q.rect, x, z, 2.4))) return;
      out.trees.push({ x, z, seed });
    };
    // The open tip of a slanted corner: a tree, and behind it a bench that looks out to the crossing.
    const bend = (s: number) => {
      const [a, c] = [kerb.at(s - CORNER), kerb.at(s + CORNER)];
      return Math.acos(Math.min(1, a.nx * c.nx + a.nz * c.nz));
    };
    let last = -Infinity;
    let first = Infinity;
    for (let s = 0; s < kerb.length; s += STEP) {
      const p = bend(s);
      // Once a corner, at its sharpest spot within reach.
      if (p < 2 * BEND || s - last < 2 * CORNER || first + kerb.length - s < 2 * CORNER) continue;
      if (Array.from({ length: 2 * CORNER }, (_, k) => bend(s + (k + 1) * STEP)).some((o) => o > p)) continue;
      last = s;
      first = Math.min(first, s);
      // Straight in, half way between the ways in from its two sides.
      const [a, c] = [kerb.at(s - CORNER), kerb.at(s + CORNER)];
      const l = Math.hypot(a.nx + c.nx, a.nz + c.nz);
      const [nx, nz] = [(a.nx + c.nx) / l, (a.nz + c.nz) / l];
      const k = kerb.at(s);
      const [x, z] = [k.x + nx * SIDEWALK_W, k.z + nz * SIDEWALK_W];
      let deep = LOOK;
      for (const o of [...B.buildings.map((b) => planRect(b.frame, b.rect)), ...B.ground]) deep = Math.min(deep, entry(o.frame, o, x, z, nx, nz));
      if (deep < TIP) continue;
      const at = (d: number, side = 0): [number, number] => [x + nx * d - nz * side, z + nz * d + nx * side];
      const seed = hashInts(b.id, Math.round(s * 2), 0x719);
      const tree = at(Math.min(deep * 0.45, 4));
      if (free(...tree, 0.6)) plantTree(...tree, seed);
      const back = Math.min(deep - 1, 6.5);
      if (free(...at(back), 0.8)) out.seats.push({ kind: 'bench', x: at(back)[0], z: at(back)[1], rot: Math.atan2(-nx, -nz) });
      if (free(...at(back, 1.7), 0.2)) out.seats.push({ kind: 'bin', x: at(back, 1.7)[0], z: at(back, 1.7)[1], rot: 0 });
    }
    let bed: WedgeBed['line'] = [];
    let hedge: Array<{ x: number; z: number }> = [];
    let hidden = 0;
    const closeBed = (s: number, through: boolean): void => {
      if ((bed.length - 1) * STEP >= SHORT) {
        const seed = hashInts(b.id, Math.round(s * 2), 0x3ed);
        out.beds.push({ line: bed, seed });
        // One tree, where the bed is deepest and rather in its middle.
        const worth = (i: number) => bed[i]!.deep - Math.abs(i - bed.length / 2) * 0.04;
        let best = 0;
        for (let i = 1; i < bed.length; i++) if (worth(i) > worth(best)) best = i;
        const at = bed[best]!;
        if (at.deep > 1.3) plantTree(at.x + (at.nx * at.deep) / 2, at.z + (at.nz * at.deep) / 2, seed);
        const r = room(s + GAP / 2);
        if (through && seed % 3 === 0 && r && r.deep > 2) {
          const p = spot(s + GAP / 2);
          const [x, z] = [p.x + p.nx * 1.1, p.z + p.nz * 1.1];
          if (free(x, z, 1)) out.racks.push({ x, z, rot: Math.atan2(p.nx, p.nz), hoops: 2, seed });
        }
      }
      bed = [];
    };
    const closeHedge = (): void => {
      if ((hedge.length - 1) * STEP >= 2) out.hedges.push(hedge);
      hedge = [];
    };
    for (let s = 0; s < kerb.length; s += STEP) {
      const r = room(s);
      const p = spot(s);
      const ok = r !== null && s >= hidden;
      if (ok && r.house && r.deep > 0.5 && free(p.x + p.nx * 0.3, p.z + p.nz * 0.3, 0.2)) {
        closeBed(s, false);
        hedge.push({ x: p.x + p.nx * 0.3, z: p.z + p.nz * 0.3 });
        // A way in every so often, as wide as a drive.
        if ((hedge.length - 1) * STEP >= 11) {
          closeHedge();
          hidden = s + 3;
        }
        continue;
      }
      closeHedge();
      if (!ok || r.house || r.deep < THIN || !free(p.x + (p.nx * r.deep) / 2, p.z + (p.nz * r.deep) / 2, r.deep / 2)) {
        closeBed(s, false);
        continue;
      }
      bed.push({ x: p.x, z: p.z, nx: p.nx, nz: p.nz, deep: r.deep });
      if ((bed.length - 1) * STEP >= RUN) {
        closeBed(s, true);
        hidden = s + GAP;
      }
    }
    closeBed(kerb.length, false);
    closeHedge();
    // The yards behind the rows, each patch clear of those before it. Missions keep the lots they use and the ways by a place's building.
    const kept = [...Object.values(L.sites ?? {}).map((q) => planRect(q.frame, q)), ...L.buildings.filter((q) => q.special).map((q) => planRect(q.frame, q.rect))];
    const taken = new Taken();
    const open = (x: number, z: number, by: number, off: number) =>
      free(x, z, by) && clear(x, z, off) && !kept.some((q) => inPlanRect(q.frame, q, x, z, 6)) && !taken.at(x, z, by);
    for (const g of L.ground) {
      const c = rectCentre(g.frame, g.rect);
      if (!inner.contains(c.x, c.z)) continue;
      // (Hillcrest's villas stand on open lawns, and a car park at the street keeps its room to pull out in: missions take its bays.)
      const atStreet = g.kind === 'parking' && L.parking.some((p) => inPlanRect(g.frame, g.rect, p.x, p.z) && nearKerb(p, PULL_OUT));
      if (L.plan.courts && b.district !== 'hillcrest' && !atStreet) {
        for (const q of courtsOn(g.frame, g.rect, g.kind, open)) {
          out.courts.push(q);
          for (let a = -q.w / 2; a <= q.w / 2; a++) for (let e = -q.d / 2; e <= q.d / 2; e++) {
            const p = toWorld(q.frame, a, e);
            taken.add(p.x, p.z, 1.2);
          }
        }
      }
      const y = yardOn(g.frame, g.rect, g.kind, STEP, open);
      const before = out.trees.length;
      for (const t of y.trees) plantTree(t.x, t.z, t.seed);
      out.beds.push(...y.beds);
      out.bushes.push(...y.bushes);
      out.seats.push(...y.seats);
      out.bays.push(...y.bays);
      for (const t of out.trees.slice(before)) taken.add(t.x, t.z, 1);
      for (const q of y.beds) for (const p of q.line) taken.add(p.x + (p.nx * p.deep) / 2, p.z + (p.nz * p.deep) / 2, 1.5);
    }
  }
  // The narrow houses' front gardens (gables.ts).
  for (const b of L.buildings) {
    const garden = gardenOf(b);
    if (garden?.bound !== 'hedge') continue;
    for (const [ax, az, bx, bz] of garden.lines) {
      const [p, q] = [toWorld(b.frame, ax, az), toWorld(b.frame, bx, bz)];
      const n = Math.max(1, Math.round(Math.hypot(q.x - p.x, q.z - p.z) / STEP));
      out.hedges.push(Array.from({ length: n + 1 }, (_, i) => ({ x: p.x + ((q.x - p.x) * i) / n, z: p.z + ((q.z - p.z) * i) / n })));
    }
  }
  // The landmarks' own beds (sights.ts).
  for (const { id, frame } of L.sights) {
    for (const { x0, x1, z, deep } of SIGHTS[id].beds) {
      const line = Array.from({ length: Math.round((x1 - x0) / STEP) + 1 }, (_, i) => ({ ...toWorld(frame, x0 + i * STEP, z), nx: frame.sin, nz: frame.cos, deep }));
      out.beds.push({ line, seed: hashInts(Math.round(x0 * 2), Math.round(z * 2), 0x51f) });
    }
  }
  return out;
}

/** Lays a layout's wedges: their trees, benches, bins and bushes are props from here on, their bays parking spots, after every other. The generator's last step on a bent plan. */
export function layWedges(L: CityLayout): Wedges {
  const w = wedges(L);
  plans.set(L, w);
  for (const t of w.trees) addProp(L, 'tree', t.x, t.z, (t.seed % 628) / 100, 0.75 + ((t.seed >>> 9) % 26) / 100);
  for (const s of w.seats) addProp(L, s.kind, s.x, s.z, s.rot, 1);
  for (const t of w.bushes) addProp(L, 'bush', t.x, t.z, (t.seed % 628) / 100, 0.8 + ((t.seed >>> 9) % 40) / 100);
  L.parking.push(...w.bays);
  return w;
}

/** What of the wedges stops bodies, besides their props. */
export interface WedgeSolid {
  rect: PlanRect;
  y1: number;
  /** A bed stops people and cars and hides nothing; a garden hedge stops people and slows cars. */
  tag: 'rock' | 'crop' | 'building';
}

/** A box from one spot to another, `from` to `to` m in from the line between them (to the right of the way). */
function boxAlong(a: { x: number; z: number }, b: { x: number; z: number }, from: number, to: number): PlanRect {
  const f = frameAt(0, 0, a.x, a.z, Math.atan2(-(b.z - a.z), b.x - a.x));
  return planRect(f, { minX: 0, minZ: from, maxX: Math.hypot(b.x - a.x, b.z - a.z), maxZ: to });
}

/** The beds and hedges in boxes of 2 m, which follow a bend to a hand's width. */
export function wedgeSolids(L: CityLayout): WedgeSolid[] {
  const out: WedgeSolid[] = [];
  const n = 2 / STEP;
  const { beds, hedges, courts } = wedgesOf(L);
  for (const c of courts) out.push(...courtSolids(c));
  for (const { line } of beds) {
    for (let i = 0; i + 1 < line.length; i += n) {
      const j = Math.min(line.length - 1, i + n);
      out.push({ rect: boxAlong(line[i]!, line[j]!, 0, Math.min(...line.slice(i, j + 1).map((q) => q.deep))), y1: CURB_H + BED_HIGH, tag: 'rock' });
    }
  }
  for (const line of hedges) {
    for (let i = 0; i + 1 < line.length; i += n) out.push({ rect: boxAlong(line[i]!, line[Math.min(line.length - 1, i + n)]!, -0.25, 0.25), y1: CURB_H + HEDGE_HIGH, tag: 'crop' });
  }
  for (const b of L.buildings) {
    const garden = gardenOf(b);
    if (!garden || garden.bound === 'open' || garden.bound === 'hedge') continue;
    for (const [ax, az, bx, bz] of garden.lines) out.push({ rect: boxAlong(toWorld(b.frame, ax, az), toWorld(b.frame, bx, bz), -0.12, 0.12), y1: CURB_H + BOUND_HIGH[garden.bound], tag: 'rock' });
  }
  return out;
}
