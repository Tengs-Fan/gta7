// A walk-in ring below the globe. All heights in this plan are relative to the plaza.
import type { StaticGrid } from '../colliders';
import { CURB_H } from '../constants';
import { frameAt } from '../frame';
import { mkRect } from '../layout';
import { TIDEGLASS } from './inlet';

export const GALLERY = {
  ceiling: 8.6, wall: 24.4, screen: 14.8,
  doorAngle: 2.3 / TIDEGLASS.r, lintel: 2.9,
  post: { radius: 0.155, offset: 0.89, distance: 25.34, height: 0.94 },
};

export function addTideglassColliders(grid: StaticGrid): void {
  const { x, z, r } = TIDEGLASS;
  const { ceiling, wall, screen, doorAngle, lintel, post } = GALLERY;
  const roof = CURB_H + ceiling;
  grid.addCircle(x, z, r, roof, 56, 'building');
  grid.addCircle(x, z, screen, CURB_H, roof, 'wall');

  // The collision boxes meet at the outside edge of the drum. Stop exactly at the jambs.
  const count = 60;
  const arc = 2 * (Math.PI - doorAngle) / count;
  const half = r * Math.tan(arc / 2);
  const panel = mkRect(-r, -half, -wall, half);
  for (let i = 0; i < count; i++) {
    grid.addPlanBox(frameAt(0, 0, x, z, doorAngle + (i + 0.5) * arc), panel, CURB_H, roof, 'building');
  }
  const side = r * Math.sin(doorAngle);
  grid.addBox(x - r, z - side, x - wall + 0.12, z + side, CURB_H + lintel, roof, 'building');
  for (const d of [-1, 1]) grid.addCircle(x - post.distance, z + d * post.offset, post.radius, CURB_H, CURB_H + post.height, 'pillar');
}
