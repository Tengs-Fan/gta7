// The lodge, two tram stations and three pylons. A station frame's local negative z always
// faces uphill, and positive x is to the right looking towards the mountain.
import type { StaticGrid } from '../colliders';
import { frameAt, toWorld } from '../frame';
import { mkRect } from '../layout';
import { TRAM_STOPS, TRAM_TOWERS, tramPoint } from './kestrelLift';
import { addKestrelTrailColliders } from './kestrelTrail';
import { LODGE } from './kestrelRoute';

const [bottom, top] = TRAM_STOPS;
export const LIFT_ANGLE = Math.atan2(bottom.x - top.x, bottom.z - top.z);
export const TRACK = 3;
export const HALL = frameAt(0, 0, LODGE.x, LODGE.z, 0);
export const HEARTH = mkRect(-2.4, -7.62, 2.4, -5.83);
export const BAR = mkRect(-4.99, -3.2, -2.48, 3.2);
export const BENCHES = [mkRect(3.69,-4.4,4.97,-1.53), mkRect(3.69,1.53,4.97,4.4)];
export const FIREPLACE = toWorld(HALL, 0, -4.12);
export const POSTER_FRAME = frameAt(0, 0, -3467, -665, -0.355);
export const POSTS = { x: 6.04, z: 4.74, half: 0.25 };

export const PLATFORMS = TRAM_STOPS.map(({ x, y, z }, i) => {
  const frame = frameAt(0, 0, x, z, LIFT_ANGLE);
  const out = i ? -1 : 1;
  return { frame, y, out, board: toWorld(frame, 0, out * 1.53), exit: toWorld(frame, 0, out * 4.32) };
});

export const PYLONS = TRAM_TOWERS.map(({ z, y, ground }) => {
  const t = (z - bottom.z) / (top.z - bottom.z);
  const p = tramPoint(t);
  const frame = frameAt(0, 0, p.x, z, LIFT_ANGLE);
  return { frame, t, y, ground };
});

export function addKestrelVenueColliders(grid: StaticGrid): void {
  addKestrelTrailColliders(grid);
  grid.addPlanBox(POSTER_FRAME, mkRect(-2.3, -0.47, 2.3, 0.47), bottom.y, bottom.y + 3.15, 'wall');
  const y = LODGE.y;
  for (const x of [-15, 5]) grid.addPlanBox(HALL, mkRect(x, -8, x + 10, 8), y, y + 7.8, 'wall');
  grid.addPlanBox(HALL, mkRect(-5, -8, 5, -7.6), y, y + 10, 'wall');
  grid.addPlanBox(HALL, HEARTH, y, y + 4.5, 'wall');
  // Leave the server the aisle between the machine and the serving ledge.
  for (const slab of [
    mkRect(BAR.minX, BAR.minZ, BAR.maxX, -0.65), mkRect(BAR.minX, 0.65, BAR.maxX, BAR.maxZ),
    mkRect(BAR.minX, -0.65, -4.2, 0.65), mkRect(-3.23, -0.65, BAR.maxX, 0.65),
  ]) grid.addPlanBox(HALL, slab, y, y + 1.13, 'wall');
  for (const bench of BENCHES) grid.addPlanBox(HALL, bench, y, y + 1.03, 'wall');
  for (const { frame, y } of PLATFORMS) {
    for (const side of [-1, 1]) {
      // Both cars wait in their berths. The passenger boards from the island between them.
      grid.addPlanBox(frame, mkRect(TRACK * side - 1.56, -2, TRACK * side + 1.56, 2), y, y + 2.9, 'wall');
      for (const end of [-1, 1]) {
        const x = side * POSTS.x, z = end * POSTS.z;
        const r = POSTS.half;
        grid.addPlanBox(frame, mkRect(x - r, z - r, x + r, z + r), y, y + 8, 'wall');
      }
    }
  }
  for (const { frame, y, ground } of PYLONS) {
    grid.addPlanBox(frame, mkRect(-1.54, -1.54, 1.54, 1.54), ground, y, 'wall');
  }
}
