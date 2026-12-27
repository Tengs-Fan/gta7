// The city and Cedar Harbour have quays. Out in the valley a trestle
// reaches over the beach and into deep water, with two ticket gates.
import { COASTAL_LEGS, COASTAL_STOPS } from './coastalFerry';
import type { StaticGrid } from './colliders';
import { CURB_H } from './constants';
import { mkRect, type CityLayout } from './layout';

export const VALLEY_PIER = { tail: -44, head: -16, half: 2.8 } as const;
export const WHARF_EDGE = -4.63;
export const GATE_POST = { x: 2.62, z: -7.14 };
export const FERRY_SIGN = { x: -4.65, z: -208 };

// Worn track across the stubble, from Valley Road to the trestle.
// The chart, GPS and ground use the same centreline in world metres.
export const VALLEY_APPROACH = Float64Array.of(
  -1896, 429, -1896, 455, -1897.5, 485, -1894, 524, -1894, 551, -1896, 582, -1896, 604,
);

export function landing(index: number) {
  const wharf = COASTAL_STOPS[index]!;
  const half = index === 1 ? 6.6 : 3.23;
  const back = index === 1 ? VALLEY_PIER.head : -7.2;
  const y = index === 1 ? CURB_H : CURB_H + 0.025;
  return { ...wharf, half, back, y };
}

export function addFerryDecks(layout: CityLayout): void {
  const zones = ['Port Azur Docks', 'Les Collines Valley', 'Cedar Harbour'];
  COASTAL_STOPS.forEach((_, i) => {
    const { frame, half, back, y } = landing(i);
    const head = mkRect(-half, back, half, WHARF_EDGE);
    const add = (rect: typeof head) => layout.decks.push({ frame, name: zones[i]!, rect, y, bridge: false });
    add(head);
    if (i === 1) {
      const pier = VALLEY_PIER;
      add(mkRect(-pier.half, pier.tail, pier.half, pier.head));
    }
  });
}

// Fence lines in berth coordinates, running along the deck perimeter.
// The middle section of the front rail is the latched safety gate.
export function ferryRails(i: number, rail: (x0: number, z0: number, x1: number, z1: number) => void): void {
  const { half, back } = landing(i);
  const w = half - 0.11, front = WHARF_EDGE - 0.13;
  rail(-w, front, w, front);
  for (const side of [-1, 1]) {
    rail(side * w, back + 0.11, side * w, front);
    if (i === 1) {
      const x = side * (VALLEY_PIER.half - 0.11);
      rail(x, back + 0.11, side * w, back + 0.11);
      rail(x, VALLEY_PIER.tail + 0.11, x, back + 0.11);
    }
  }
}

export function addFerryColliders(grid: StaticGrid): void {
  COASTAL_STOPS.forEach(({ frame }, i) => {
    ferryRails(i, (x0, z0, x1, z1) => {
      const r = mkRect(Math.min(x0, x1) - 0.06, z0 - 0.06, Math.max(x0, x1) + 0.06, z1 + 0.06);
      grid.addPlanBox(frame, r, -1.5, 1.22, 'wall');
    });
  });
  for (const { from, gate } of COASTAL_LEGS) {
    const { frame } = COASTAL_STOPS[from]!;
    const { x, z } = GATE_POST;
    for (const side of [-1, 1]) {
      const u = gate + side * x, half = side > 0 ? 0.3 : 0.13;
      grid.addPlanBox(frame, mkRect(u - half, z - 0.23, u + half, z + 0.23), CURB_H, 3.35, 'pillar');
    }
    grid.addPlanBox(frame, mkRect(gate - 2.98, z - 1.04, gate + 2.98, z + 1.04), 2.93, 3.7, 'wall');
  }
  const { x, z } = FERRY_SIGN;
  grid.addPlanBox(COASTAL_STOPS[1].frame, mkRect(x - 0.11, z - 0.11, x + 0.11, z + 0.11), 0, 2.74, 'pillar');
}
