// The docks' shipping containers have their doors at one end: which one is drawn (render/props.ts) and which one the dockers
// work at (sim/streetLife.ts) is told here.

import { hashInts, type Prop } from './layout';

/** Whether a box has its doors at the far end of its place: about half of them do. */
export const isTurned = (p: Prop): boolean => (hashInts(Math.round(p.x), Math.round(p.z), Math.round(p.y * 4)) & 1) === 1;

/** The middle of the end a box's doors are at, at its foot, and the way out of them (a unit). */
export function containerDoors(p: Prop): { x: number; z: number; nx: number; nz: number } {
  const way = p.rot + (p.w > p.d ? Math.PI / 2 : 0) + (isTurned(p) ? Math.PI : 0);
  const [nx, nz] = [Math.sin(way), Math.cos(way)];
  const half = Math.max(p.w, p.d) / 2;
  return { x: p.x + nx * half, z: p.z + nz * half, nx, nz };
}
