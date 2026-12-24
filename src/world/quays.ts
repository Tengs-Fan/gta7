// The harbour quays with a use of their own (StreetPlan.quays): a market of stalls either side of a lane, its lawn paved over;
// a beach of sand where the lawn was; a yard for the boats that lie at the jetties off it. The benches and lamps are props,
// the stalls solid (staticWorld.ts); the umbrellas, loungers and drums are the dressing's (render/dressing.ts).

import { addProp, rectContains, type CityLayout } from './layout';
import type { Quay, StreetPlan } from './streets';

export interface Stall {
  x: number;
  z: number;
  /** The way its counter faces. */
  rot: number;
}

/** A stall is as wide and as deep as this (m), and this high: the county's farm stand. */
export const STALL = { w: 4, d: 2.6, h: 2.7 } as const;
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

/** What the quay at (x, z) is used for. */
export const quayAt = (plan: StreetPlan, x: number, z: number): Quay | undefined => plan.quays?.find((q) => rectContains(q.rect, x, z));

export function layQuays(L: CityLayout): void {
  for (const { x, z } of marketTables(L.plan)) for (const side of [-1, 1]) addProp(L, 'bench', x, z + side * 1.3, side < 0 ? 0 : Math.PI, 1);
  for (const { lane } of L.plan.quays ?? []) if (lane) for (const z of [lane.z0 - 3.5, lane.z1 + 3.5]) addProp(L, 'bin', lane.x + 3, z, 0, 1);
}
