// Two ships riding at anchor off Southbank. In each ship's frame +x is forward and +z is starboard.
// Offsets at the waterline drive boat depth and collision. The shoulders flare out above the water.
import type { StaticGrid } from '../colliders';
import { WATER_Y } from '../constants';
import { frameAt, localX, localZ, toWorld } from '../frame';
import { mkRect } from '../layout';

export const ANCHORAGE_BOX = mkRect(-4170, 610, -3940, 1100);
export const SHIP_DRAFT = 5.5;
export const HATCH_RISE = 1.31;
export const CONTAINER_H = 2.59;

function freighter(name: string, kind: 'bulk' | 'container', x: number, z: number, yaw: number, length: number, beam: number, freeboard: number) {
  const frame = frameAt(0, 0, x, z, yaw);
  const half = length / 2, side = beam / 2, deck = WATER_Y + freeboard;
  // Half breadths at successive frames, from the transom to the stem. The last column lifts the forecastle.
  const stations = [
    [-0.97, 0.48, -1, 0.64, 0.82],
    [-0.95, 0.69, -0.98, 0.82, 0.67],
    [-0.9, 0.85, -0.92, 0.93, 0.43],
    [-0.81, 0.96, -0.82, 0.99, 0.16],
    [-0.68, 1, -0.68, 1, 0],
    [0.49, 1, 0.49, 1, 0],
    [0.62, 0.96, 0.62, 0.99, 0],
    [0.73, 0.82, 0.74, 0.92, 0.22],
    [0.82, 0.6, 0.84, 0.77, 0.91],
    [0.9, 0.32, 0.93, 0.47, 1.71],
    [0.956, 0.11, 0.98, 0.2, 2.32],
    [0.977, 0.025, 1, 0.025, 2.66],
  ].map(([u, w, top, width, rise]) => ({ x: u * half, w: w * side, top: top * half, width: width * side, y: deck + rise }));
  // Leave a walk on each side of the hatch covers, and between the holds, room to stand the cranes.
  const holds = kind === 'bulk' ? 5 : 6;
  const pitch = kind === 'bulk' ? 20 : 12.8;
  const bays = Array.from({ length: holds }, (_, i) => ({
    x: (i + 0.5 - holds / 2) * pitch + 3,
    length: pitch - (kind === 'bulk' ? 4.8 : 0.6),
    side: kind === 'bulk' ? 8.6 : 7.32,
    tiers: kind === 'bulk' ? 0 : [3, 4, 4, 3, 3, 2][i]!,
  }));
  return { name, kind, frame, half, side, deck, stations, bays, house: -half + 17, floors: kind === 'bulk' ? 4 : 5 };
}

export const ANCHORAGE = [
  freighter('SALT FINCH', 'container', -3988, 676, 2.09, 134, 21.4, 6.8),
  freighter('COPPER FIR', 'bulk', -4066, 1006, 1.84, 162, 25, 9.1),
];
export type Freighter = typeof ANCHORAGE[number];

/** The deck occupies the water enclosed by the hull, without turning it into an island in the seabed or surf maps. */
export function shipDeck(x: number, z: number): number | undefined {
  for (const { frame, stations, half, side } of ANCHORAGE) {
    const u = localX(frame, x, z), w = Math.abs(localZ(frame, x, z));
    if (u < -half || u > half || w > side) continue;
    for (let i = 1; i < stations.length; i++) {
      const a = stations[i - 1]!, b = stations[i]!;
      if (u < a.x || u > b.x) continue;
      const t = (u - a.x) / (b.x - a.x);
      if (w <= a.w + t * (b.w - a.w)) return a.y + t * (b.y - a.y);
    }
  }
  return undefined;
}

export function addAnchorage(grid: StaticGrid): void {
  for (const { frame, stations, deck, bays, house, floors } of ANCHORAGE) {
    for (let i = 1; i < stations.length; i++) {
      const a = stations[i - 1]!, b = stations[i]!;
      const w = Math.min(a.w, b.w), y = (a.y + b.y) / 2;
      grid.addPlanBox(frame, mkRect(a.x, -w, b.x, w), WATER_Y - SHIP_DRAFT, y, 'boat');
      if (a.w === b.w) continue;
      // Fit the two tapered shoulders with oblique sides. A stepped outline would catch a swimmer sliding along the bow.
      const dx = b.x - a.x, dw = b.w - a.w, length = Math.hypot(dx, dw);
      const thickness = Math.abs(dw) * dx / length;
      for (const s of [-1, 1]) {
        const p = toWorld(frame, a.x, s * a.w);
        const edge = frameAt(0, 0, p.x, p.z, frame.rot - Math.atan2(s * dw, dx));
        grid.addPlanBox(edge, mkRect(0, s > 0 ? -thickness : 0, length, s > 0 ? 0 : thickness), WATER_Y - SHIP_DRAFT, y, 'boat');
      }
    }
    const bridge = deck + floors * 2.7;
    grid.addPlanBox(frame, mkRect(house - 7, -6.6, house + 6, 6.6), deck, bridge, 'boat');
    grid.addPlanBox(frame, mkRect(house - 2, -7.2, house + 6.8, 7.2), bridge, bridge + 3.1, 'boat');
    for (const b of bays) {
      grid.addPlanBox(frame, mkRect(b.x - b.length / 2, -b.side, b.x + b.length / 2, b.side), deck, deck + HATCH_RISE + b.tiers * CONTAINER_H, 'boat');
    }
  }
}
