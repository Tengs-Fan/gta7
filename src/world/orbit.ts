// The old ballroom occupies the ground floor behind two bays of the building.
// Its frame is the Club Orbit sign's, with +z out onto Elm and -z towards the stage.
import type { StaticGrid } from './colliders';
import { CURB_H } from './constants';
import { inPlanRect, toWorld, type Frame } from './frame';
import { mkRect } from './layout';

export const ORBIT_BUILDING = 390;
export const HALL = mkRect(-3.28, -12.85, 8, -0.94);
export const ORBIT_DOOR = { x: 2.36, half: 0.76, h: 2.25 };
export const ORBIT_TOP = CURB_H + 3.62;
export const STAGE = mkRect(-1.6, -12.85, 6.32, -9.64);
export const RISER = 0.29;
export const MIC = { x: ORBIT_DOOR.x, z: -10.8 };
export const BAR = mkRect(-2.25, -8.68, -1.62, -2.48);
export const TABLES = [
  { x: 0, z: -7.53 }, { x: 4.72, z: -7.53 },
  { x: 0, z: -4.64 }, { x: 4.72, z: -4.64 },
];
export const STOOLS = TABLES.flatMap(({ x, z }) => [-1, 1].map(side => {
  const sx = x + side * 0.66, sz = z + 0.55;
  return { x: sx, z: sz, yaw: Math.atan2(MIC.x - sx, MIC.z - sz) };
}));

export function inOrbit(f: Frame, x: number, z: number): boolean {
  return inPlanRect(f, HALL, x, z);
}

export function addOrbit(grid: StaticGrid, f: Frame, width: number, depth: number): void {
  const { x, half, h } = ORBIT_DOOR;
  const left = -width / 4, right = left + width;
  const wall = (x0: number, z0: number, x1: number, z1: number, y0 = 0) =>
    grid.addPlanBox(f, mkRect(x0, z0, x1, z1), y0, ORBIT_TOP, 'building');
  wall(left, -depth, HALL.minX, 0);
  wall(HALL.maxX, -depth, right, 0);
  // The sign and its wooden backing stand proud of the back wall.
  wall(HALL.minX, -depth, HALL.maxX, HALL.minZ + 0.5);
  wall(HALL.minX, HALL.maxZ, x - half, 0);
  wall(x + half, HALL.maxZ, HALL.maxX, 0);
  wall(x - half, HALL.maxZ, x + half, 0, CURB_H + h);

  grid.addPlanBox(f, STAGE, 0, CURB_H + RISER, 'fitting');
  for (const side of [-1, 1]) {
    const x = MIC.x + side * 3.02;
    grid.addPlanBox(f, mkRect(x - 0.31, -10.505, x + 0.31, -9.955), CURB_H + RISER, CURB_H + RISER + 1.2, 'fitting');
  }
  const stand = toWorld(f, MIC.x + 0.2, MIC.z + 0.49);
  grid.addCircle(stand.x, stand.z, 0.08, CURB_H + RISER, CURB_H + RISER + 1.47, 'fitting');
  grid.addPlanBox(f, BAR, 0, CURB_H + 1.09, 'fitting');
  for (const point of [...TABLES, ...STOOLS]) {
    const p = toWorld(f, point.x, point.z);
    const stool = 'yaw' in point;
    grid.addCircle(p.x, p.z, stool ? 0.245 : 0.49, 0, CURB_H + (stool ? 0.52 : 0.73), 'fitting');
  }
}
