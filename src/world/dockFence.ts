// The chain-link fences of the docks' container yards towards the street, with their gates: from the layout alone, without a
// random draw. Each length is a breakable prop, appended after every other one: a car flattens it at more than walking pace,
// and nobody on foot climbs it. A yard is open behind, to the car parks and the sheds, and at its gates.

import { CURB_H } from './constants';
import { rectContains, type CityLayout, type Prop, type Rect } from './layout';

/** From makeContainerYard: a yard's margins before its first box, along the rows and across them, and the boxes' spacing. */
export const BAY = { len: 12.2, wid: 2.45, along: 2, across: 4, step: 13.7, row: 6 } as const;

export interface ContainerYard {
  rect: Rect;
  /** Which way its rows run. */
  alongX: boolean;
  /** Bays in a row, and rows. */
  bays: number;
  rows: number;
}

/** The parcels of the docks with boxes on them. */
export function containerYards(layout: CityLayout): ContainerYard[] {
  const boxes = layout.props.filter((p) => p.kind === 'container');
  return layout.ground.filter((g) => g.kind === 'dirt' && boxes.some((p) => rectContains(g.rect, p.x, p.z))).map(({ rect }) => {
    const [w, d] = [rect.maxX - rect.minX, rect.maxZ - rect.minZ];
    return { rect, alongX: w >= d, bays: Math.floor((Math.max(w, d) - BAY.along * 2) / BAY.step), rows: Math.floor((Math.min(w, d) - 6) / BAY.row) };
  });
}

/** A length of fence (m), its height to the top of the barbed wire, how thick it is to run into. */
export const FENCE = { run: 3, h: 2.55, d: 0.14 } as const;
/** How far (m) inside the yard's edge it stands. */
const INSET = 0.35;
/** The yards' edge lies this far inside their block's (the pavement). */
const PAVEMENT = 4;
/** Half a gate (m), and how far the fence keeps from the places pickups lie. */
const GATE = 3.4;
const SPOT = 2.6;
/** What a length carries (its prop's `color`): nothing, a leaf of the gate, a notice. */
export const FENCE_PLAIN = 0;
export const FENCE_GATE = 1;
export const FENCE_NOTICE = 2;

/** Which sides of a yard lie along a pavement: north, south, west, east. */
export function streetSides(layout: CityLayout, r: Rect): readonly [boolean, boolean, boolean, boolean] {
  const block = layout.blocks.find((b) => rectContains(b.rect, (r.minX + r.maxX) / 2, (r.minZ + r.maxZ) / 2))!.rect;
  return [r.minZ - block.minZ < PAVEMENT + 0.1, block.maxZ - r.maxZ < PAVEMENT + 0.1, r.minX - block.minX < PAVEMENT + 0.1, block.maxX - r.maxX < PAVEMENT + 0.1];
}

/** Every length of fence, in the order of the yards and round each: the props of kind 'chainlink'. */
export function dockFence(layout: CityLayout): Prop[] {
  const out: Prop[] = [];
  const yards = containerYards(layout);
  for (const y of yards) {
    const r = y.rect;
    const [north, south, west, east] = streetSides(layout, r);
    // Which way a side runs, where its fence stands, whether the pavement lies along it, and the way out over it.
    const sides: Array<[boolean, number, boolean, number]> = [
      [true, r.minZ + INSET, north, Math.PI],
      [true, r.maxZ - INSET, south, 0],
      [false, r.minX + INSET, west, -Math.PI / 2],
      [false, r.maxX - INSET, east, Math.PI / 2],
    ];
    for (const [alongX, line, street, rot] of sides) {
      if (!street) continue;
      const [a, b] = alongX ? [r.minX, r.maxX] : [r.minZ, r.maxZ];
      // The gate: where the rows end, at the aisle nearest the middle; along them, in the middle.
      let gate = (a + b) / 2;
      if (alongX !== y.alongX) {
        const aisles = Array.from({ length: Math.max(1, y.rows - 1) }, (_, k) => a + BAY.across + BAY.wid + (BAY.row - BAY.wid) / 2 + k * BAY.row);
        gate = aisles.reduce((p, q) => (Math.abs(q - gate) < Math.abs(p - gate) ? q : p));
      }
      const n = Math.floor((b - a) / FENCE.run);
      const from = a + (b - a - n * FENCE.run) / 2;
      for (let k = 0; k < n; k++) {
        const t = from + (k + 0.5) * FENCE.run;
        if (Math.abs(t - gate) < GATE + FENCE.run / 2 - 0.4) continue;
        const [x, z] = alongX ? [t, line] : [line, t];
        if (layout.openSpots.some((s) => Math.hypot(Math.max(0, Math.abs((alongX ? s.x : s.z) - t) - FENCE.run / 2), (alongX ? s.z : s.x) - line) < SPOT)) continue;
        // The lengths to either side of the gate have a leaf of it swung back against them.
        out.push({ kind: 'chainlink', x, z, y: CURB_H, rot, scale: 1, color: Math.abs(t - gate) < GATE + FENCE.run * 1.5 - 0.4 ? FENCE_GATE : k % 5 === 1 ? FENCE_NOTICE : FENCE_PLAIN, w: FENCE.run, d: FENCE.d, h: FENCE.h, node: -1, dir: -1 });
      }
    }
  }
  return out;
}
