// Two parallel crossings, sharing a survey and a navigable channel. The long
// vertical curve keeps cars planted as they come over the crown at speed.
import type { StaticGrid } from '../colliders';
import { CURB_H, SEABED_Y } from '../constants';
import { IDENTITY } from '../frame';
import { mkRect, PARAPET_H, PARAPET_T, type CityLayout } from '../layout';
import { CREEK_BRIDGE, CREEK_CHANNEL, CREEK_NORTH, CREEK_SOUTH, CREEK_X, GULL_X, ORCA_X } from './inletRoads';

export { CREEK_BRIDGE, CREEK_CHANNEL, CREEK_NORTH, CREEK_SOUTH, CREEK_X, GULL_X, ORCA_X };
export const CREEK_HALF = 9.5;
export const CREEK_SLAB = 0.64;
export const CREEK_STEP = 2;
export const GULL_PORTALS = [CREEK_CHANNEL.minZ - 2, CREEK_CHANNEL.maxZ + 2] as const;
export const GULL_ARCH = Array.from({ length: 17 }, (_, j) => {
  const u = (j - 8) / 8;
  return { x: GULL_X + 8.84 * u, y: 12.66 - 3.94 * u * u };
});

const grade = 0.11;
const foot = 12, crown = 20, half = (CREEK_SOUTH - CREEK_NORTH) / 2;
export const CREEK_CREST = grade * (half - (foot + crown) / 2);
export function creekHeight(z: number): number {
  const d = Math.min(z - CREEK_NORTH, CREEK_SOUTH - z);
  if (d <= 0) return 0;
  if (d < foot) return grade * d * d / (2 * foot);
  if (d > half - crown) return CREEK_CREST - grade * (half - d) ** 2 / (2 * crown);
  return grade * (d - foot / 2);
}

export function creekRise(x: number, z: number): number {
  if (z <= CREEK_NORTH || z >= CREEK_SOUTH) return 0;
  return Math.abs(x - GULL_X) <= CREEK_HALF || Math.abs(x - ORCA_X) <= CREEK_HALF ? creekHeight(z) : 0;
}

// Include the nose of an approaching bus in the level-aware ground probes.
export function nearCreekSpan(x: number, z: number): boolean {
  const reach = CREEK_HALF + 8;
  return z >= CREEK_NORTH && z <= CREEK_SOUTH && (Math.abs(x - GULL_X) <= reach || Math.abs(x - ORCA_X) <= reach);
}

export function layCreekBridges(layout: CityLayout): void {
  for (const x of CREEK_X) {
    const strip = (a: number, b: number, y: number) => layout.decks.push({
      name: CREEK_BRIDGE, y, rect: mkRect(x + a, CREEK_NORTH, x + b, CREEK_SOUTH), frame: IDENTITY, bridge: true,
    });
    strip(-5, 5, 0);
    strip(-CREEK_HALF, -5, CURB_H);
    strip(5, CREEK_HALF, CURB_H);
  }
}

// The lower joints of the truss are close enough to pass between the chase
// camera and someone walking on the outer edge. Share the web with the mesh.
export const GULL_PANELS = 10;
const pitch = (GULL_PORTALS[1] - GULL_PORTALS[0]) / GULL_PANELS;
export function gullJoint(side: number, panel: number, top: boolean): readonly [number, number, number] {
  const z = GULL_PORTALS[0] + panel * pitch;
  const y = top ? 19.78 - 5.37 * (2 * panel / GULL_PANELS - 1) ** 2 : creekHeight(z) + 0.17;
  return [GULL_X + side * 9.45, y, z];
}

function trussColliders(grid: StaticGrid): void {
  for (const side of [-1, 1]) for (let j = 1; j < GULL_PANELS; j++) {
    const [x, y, z] = gullJoint(side, j, false);
    grid.addBox(x - 0.2, z - 0.56, x + 0.2, z + 0.56, y, gullJoint(side, j, true)[1], 'wall');
    if (j % 2 === 0) continue;
    // Follow each diagonal up its first three horizontal metres, above
    // which even the longest walking boom clears it.
    for (const d of [-1, 1]) {
      const step = (gullJoint(side, j + d, true)[1] - y) * 0.75 / pitch;
      for (let k = 0; k < 4; k++) {
        const a = z + d * k * 0.75, b = a + d * 0.75;
        grid.addBox(x - 0.21, Math.min(a, b) - 0.33, x + 0.21, Math.max(a, b) + 0.33, y + k * step - 0.1, y + (k + 1) * step + 0.1, 'wall');
      }
    }
  }
}

export function addCreekColliders(grid: StaticGrid): void {
  trussColliders(grid);
  for (const z of GULL_PORTALS) {
    for (const dx of [-9.8, 9.8]) {
      const x = GULL_X + dx;
      grid.addBox(x - 1.26, z - 1.96, x + 1.26, z + 1.96, SEABED_Y, 24, 'wall');
    }
    for (let j = 1; j < GULL_ARCH.length; j++) {
      const a = GULL_ARCH[j - 1]!, b = GULL_ARCH[j]!;
      grid.addBox(a.x, z - 0.92, b.x, z + 0.92, Math.min(a.y, b.y), 15.8, 'wall');
    }
  }
  for (const x of CREEK_X) for (let z = CREEK_NORTH; z < CREEK_SOUTH; z += CREEK_STEP) {
    const end = z + CREEK_STEP;
    const a = creekHeight(z), b = creekHeight(end);
    const lo = Math.min(a, b), hi = Math.max(a, b);
    const left = x - CREEK_HALF, right = x + CREEK_HALF;
    for (const side of [left, right - PARAPET_T]) {
      // The narrow rim meets the soffit. An upward camera orbit close to
      // the railing must not thread a ray between the two pieces.
      grid.addBox(side, z, side + PARAPET_T, end, lo - CREEK_SLAB, hi + CURB_H + PARAPET_H, 'wall');
    }
    // Hide the shallow ends behind retaining walls. In the central span
    // only the soffit blocks the camera and the space below remains open.
    const base = z < CREEK_CHANNEL.minZ || z >= CREEK_CHANNEL.maxZ ? SEABED_Y : lo - CREEK_SLAB;
    // The bus nose can stand 0.66 m above its centre on an 11% climb.
    // Keep the solid contact band in the underside of the slab.
    grid.addBox(left, z, right, end, base, lo - CREEK_SLAB + 0.1, 'wall');
  }
}
