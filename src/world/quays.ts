// The harbour quays with a use of their own (StreetPlan.quays): a market of stalls either side of a lane, its lawn paved over;
// a beach of sand where the lawn was; a yard for the boats that lie at the jetties off it. The benches and lamps are props,
// the stalls solid (staticWorld.ts); the umbrellas, loungers and drums are the dressing's (render/dressing.ts).

import { hashInts, mkRect, addProp, rectContains, type CityLayout, type Rect } from './layout';
import { nearestOnLine } from './outline';
import type { Quay, StreetPlan } from './streets';

export interface Stall {
  x: number;
  z: number;
  /** The way its counter faces. */
  rot: number;
}

/**
 * What a stall, 4 x 2.6 m, is solid in, in its own frame (its counter to +z), with the height: the counter, the back and
 * one side. Whoever sells there stands behind the counter, at SELLER, and gets out by the other side.
 */
export const STALL: ReadonlyArray<readonly [Rect, number]> = [
  [mkRect(-1.95, 0.3, 1.95, 1.1), 1.03],
  [mkRect(-1.95, -1.25, 1.95, -1.15), 2.15],
  [mkRect(1.87, -1.15, 1.97, 0.3), 1.2],
];
export const SELLER = -0.42;
/** Where the buyers stand before the counter: along it, and out from the stall's middle (m). */
export const BUYERS = { along: [-0.85, 0.85], out: 1.65 } as const;
/** The stalls stand this far (m) off the middle of their lane, one every STEP m. */
const OFF = 5.6;
const STEP = 6.4;

/** The market's stalls, on both sides of a lane that runs out along the quay's middle. */
export function marketStalls(plan: StreetPlan): Stall[] {
  return (plan.quays ?? []).flatMap(({ lane }) => {
    const out: Stall[] = [];
    if (lane) for (let z = lane.z0; z <= lane.z1; z += STEP) for (const side of [-1, 1]) out.push({ x: lane.x + side * OFF, z, rot: (-side * Math.PI) / 2 });
    return out;
  });
}

/** Where the market's umbrellas stand, behind its stalls, two benches under each. */
export function marketTables(plan: StreetPlan): Array<{ x: number; z: number }> {
  return (plan.quays ?? []).flatMap(({ lane }) => {
    const out: Array<{ x: number; z: number }> = [];
    if (lane) for (let z = lane.z0 + STEP / 2; z <= lane.z1; z += 1.5 * STEP) for (const side of [-1, 1]) out.push({ x: lane.x + side * (OFF + 6), z });
    return out;
  });
}

/** An umbrella on a quay's sand with the loungers under it, each with the way its foot points: out over the harbour. */
export interface SandBed {
  x: number;
  z: number;
  loungers: Array<{ x: number; z: number; rot: number }>;
}

/** The umbrellas on a quay's sand stand this far (m) from the water: the walk round it lies between. */
const SAND_IN = 11.5;

export function sandBeds(L: CityLayout): SandBed[] {
  const out: SandBed[] = [];
  const dry = (x: number, z: number) => Math.min(...L.coast.map((c) => nearestOnLine(c.pts, x, z, true).d)) >= SAND_IN;
  const hash = (...k: number[]) => (hashInts(0x5a4d, ...k) >>> 0) / 4294967296;
  for (const { use, rect: r } of L.plan.quays ?? []) {
    if (use !== 'sand') continue;
    for (let z = r.minZ + 6, row = 0; z < r.maxZ - 4; z += 5.2, row++) for (let q = 0; ; q++) {
      const at = r.minX + 3 + (row % 2) * 2.4 + q * 5.4;
      if (at > r.maxX - 2) break;
      const [x, uz] = [at + (hash(row, q, 1) - 0.5) * 1.2, z + (hash(row, q, 2) - 0.5) * 1.2];
      if (hash(row, q, 3) < 0.12 || !dry(x, uz)) continue;
      out.push({ x, z: uz, loungers: [-1, 1].filter((side) => hash(row, q, 5 + side) < 0.85).map((side) => ({ x: x + side * 0.85, z: uz + 0.5, rot: (hash(row, q, 8 + side) - 0.5) * 0.3 })).filter((l) => dry(l.x, l.z)) });
    }
  }
  return out;
}

/** What the quay at (x, z) is used for. */
export const quayAt = (plan: StreetPlan, x: number, z: number): Quay | undefined => plan.quays?.find((q) => rectContains(q.rect, x, z));

export function layQuays(L: CityLayout): void {
  for (const { x, z } of marketTables(L.plan)) for (const side of [-1, 1]) addProp(L, 'bench', x, z + side * 1.3, side < 0 ? 0 : Math.PI, 1);
  for (const { lane } of L.plan.quays ?? []) if (lane) for (const z of [lane.z0 - 3.5, lane.z1 + 3.5]) addProp(L, 'bin', lane.x + 3, z, 0, 1);
}
