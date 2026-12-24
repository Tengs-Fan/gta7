// The old distillery on the Lakefront's river: five brick sheds on either side of a cobbled lane one can walk from end to end,
// a chimney in the gap between two of them and a yard that opens to the river. No car gets in: bollards stand at every way.
// The sheds are buildings of the layout, solid, without rooms; render/city/distillery.ts draws all of it.

import { CURB_H } from './constants';
import { IDENTITY, type Frame } from './frame';
import type { Block, Building, Rect, Side } from './layout';

export interface Shed {
  /** The side of it on the lane, and how high its gables stand over its eaves (m). */
  lane: Side;
  rise: number;
  /** Shutters and doors: green or black. */
  green: boolean;
  /** Which of the brick walls it has: red or dark. */
  wall: 0 | 1;
}

export interface Distillery {
  frame: Frame;
  /** In the plan: the cobbles, of the lane and of the ways between the sheds. */
  lane: Rect;
  ways: Rect[];
  chimney: { x: number; z: number };
  bollards: Array<readonly [x: number, z: number]>;
  /** Standing barrels, in groups along the walls. */
  barrels: Array<readonly [x: number, z: number]>;
  benches: Array<{ x: number; z: number; rot: number }>;
  /** Where along the lane a string of lamps hangs across it. */
  strings: number[];
  /** Lamps on the piers beside every other door, on the lane's one side or the other (the way out from the wall along x). */
  lamps: Array<{ x: number; z: number; out: 1 | -1 }>;
}

/** Half the lane, the chimney's radius at its foot and its height, a barrel's radius and height, a bollard's (m). */
const HALF = 3.5;
export const CHIMNEY = { r: 1.6, top: 1.05, high: 30 } as const;
export const BARREL = { r: 0.33, h: 0.92 } as const;
export const BOLLARD = { r: 0.15, h: 0.95 } as const;
/** Between two of a shed's piers (m), about, and how far a pier stands out; which bays have a door on the lane. */
export const SHED_BAY = 3.9;
export const SHED_PIER = 0.16;
export const doorBay = (i: number): boolean => i % 3 === 1;
/** From one bollard to the next (m): a car is wider, a wheelchair is not. */
const APART = 1.45;

/** The sheds from the north, as shares of the lot's length: on the west side of the lane, then on the east; the eaves and the rise over them, how deep each stands, which are green. */
const SHEDS: ReadonlyArray<{ east: boolean; from: number; to: number; eaves: number; rise: number; deep: number; green: boolean; dark: boolean }> = [
  { east: false, from: 0, to: 0.32, eaves: 9.6, rise: 2.8, deep: 13, green: true, dark: true },
  { east: false, from: 0.394, to: 0.68, eaves: 12.2, rise: 2.8, deep: 13, green: false, dark: true },
  { east: false, from: 0.68, to: 1, eaves: 7.9, rise: 2.6, deep: 13, green: true, dark: false },
  { east: true, from: 0, to: 0.468, eaves: 8.6, rise: 2.8, deep: 13, green: true, dark: false },
  { east: true, from: 0.596, to: 1, eaves: 7.9, rise: 2.4, deep: 11, green: false, dark: true },
];

/** The distillery on its block, whose lot lies along the river (north to south in its plan). */
export function distilleryOn(block: Block): { plan: Distillery; sheds: Building[] } {
  const { minX, maxX, minZ, maxZ } = block.lot;
  const x = (minX + maxX) / 2;
  const at = (t: number) => minZ + (maxZ - minZ) * t;
  const sheds = SHEDS.map(({ east, from, to, eaves, rise, deep, green, dark }, k): Building => {
    const rect: Rect = { minX: east ? x + HALF : x - HALF - deep, maxX: east ? x + HALF + deep : x - HALF, minZ: at(from), maxZ: at(to) };
    return {
      frame: IDENTITY, id: 0, rect, height: CURB_H + eaves, tiers: [{ ...rect, y0: CURB_H, y1: CURB_H + eaves }], style: 'brick', roof: 'gable', tint: 0.1 + 0.17 * k,
      district: block.district, roofProps: [], sign: null, special: null, ground: 'none', groundH: 0, groundSides: [],
      parcel: { block: block.id, rect, fronts: [] }, shed: { lane: east ? 'W' : 'E', rise, green, wall: dark ? 1 : 0 },
    };
  });
  const across = (z: number, a: number, b: number) => {
    const n = Math.floor((b - a - 1) / APART);
    return Array.from({ length: n + 1 }, (_, i): readonly [number, number] => [(a + b) / 2 + (i - n / 2) * APART, z]);
  };
  const yard: Rect = { minX: x + HALF, maxX, minZ: at(0.468), maxZ: at(0.596) };
  const gap: Rect = { minX, maxX: x - HALF, minZ: at(0.32), maxZ: at(0.394) };
  const barrels: Array<readonly [number, number]> = [];
  for (const [side, t, n] of [[-1, 0.07, 4], [1, 0.2, 3], [-1, 0.475, 5], [1, 0.72, 4], [-1, 0.9, 3], [1, 0.9, 2]] as const) {
    for (let i = 0; i < n; i++) barrels.push([x + side * (HALF - 0.45 - (i % 2) * 0.1), at(t) + (i - (n - 1) / 2) * 0.74]);
  }
  const lamps = sheds.flatMap(({ rect: r, shed }) => {
    const out = shed!.lane === 'E' ? 1 : -1;
    const n = Math.max(2, Math.round((r.maxZ - r.minZ) / SHED_BAY));
    const step = (r.maxZ - r.minZ) / n;
    // The bays count to the right as the lane sees the wall.
    return Array.from({ length: n }, (_, i) => i).filter((i) => doorBay(i) && i % 2 === 1).map((i) => ({ x: (out > 0 ? r.maxX : r.minX) + out * SHED_PIER, z: out > 0 ? r.maxZ - i * step : r.minZ + i * step, out }) as const);
  });
  return {
    sheds,
    plan: {
      frame: block.frame,
      lane: { minX: x - HALF, maxX: x + HALF, minZ, maxZ },
      ways: [yard, gap],
      chimney: { x: (minX + 1.4 + x - HALF) / 2, z: (gap.minZ + gap.maxZ) / 2 },
      bollards: [...across(minZ + 0.6, x - HALF, x + HALF), ...across(maxZ - 0.6, x - HALF, x + HALF), ...across(0, yard.minZ, yard.maxZ).map(([z]) => [maxX - 0.6, z] as const)],
      barrels,
      benches: [[-1, 0.18], [1, 0.32], [-1, 0.6], [1, 0.83]].map(([side, t]) => ({ x: x + side! * (HALF - 0.55), z: at(t!), rot: (-side! * Math.PI) / 2 })).concat([{ x: maxX - 3.2, z: at(0.532), rot: Math.PI / 2 }]),
      strings: Array.from({ length: 12 }, (_, i) => at((i + 0.6) / 12.2)),
      lamps,
    },
  };
}
