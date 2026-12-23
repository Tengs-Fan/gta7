// What the drawing asks of a frame (world/frame.ts) again and again. No three.js here.

import { localX, localZ, worldX, worldZ, type Frame } from '../world/frame';

/** A world spot in the plan. */
export function toPlan(f: Frame, p: { x: number; z: number }): { x: number; z: number } {
  return { x: localX(f, p.x, p.z), z: localZ(f, p.x, p.z) };
}

/** A direction of the plan in the world. */
export function turned(f: Frame, x: number, z: number): [number, number] {
  return [f.cos * x + f.sin * z, f.cos * z - f.sin * x];
}

/** Moves the spots from `from` on, laid out in the plan of `f`, to where they stand in the world, and turns the directions they carry. */
export function standSpots(list: Array<{ x: number; z: number; nx?: number; nz?: number; ux?: number; uz?: number }>, from: number, f: Frame): void {
  for (let i = from; i < list.length; i++) {
    const p = list[i]!;
    [p.x, p.z] = [worldX(f, p.x, p.z), worldZ(f, p.x, p.z)];
    if (p.nx !== undefined) [p.nx, p.nz] = turned(f, p.nx, p.nz!);
    if (p.ux !== undefined) [p.ux, p.uz] = turned(f, p.ux, p.uz!);
  }
}
