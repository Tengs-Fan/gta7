// What hangs over the pavement and is drawn only (shop awnings, lobby canopies): nothing in the sim stops at it, so the
// colliders do not know it, but the chase camera must not stand in or over one with the car hidden beneath. The city
// builder adds a box for each; the camera asks how high it may stand. No three.js here, so tests run it directly.

import type { V3 } from '../core/math';
import { IDENTITY, localX, localZ, worldBounds, type Frame } from '../world/frame';

/** A box in the plan of `frame`. */
export interface Overhang {
  frame: Frame;
  minX: number;
  minZ: number;
  maxX: number;
  maxZ: number;
  y0: number;
}

const CELL = 12;

export class Overhangs {
  private readonly boxes: Overhang[] = [];
  private readonly cells = new Map<number, number[]>();

  get count(): number {
    return this.boxes.length;
  }

  /** The same awnings that keep the camera out also block rain and diffuse sky light. */
  [Symbol.iterator]() {
    return this.boxes.values();
  }

  private key(cx: number, cz: number): number {
    return (cx + 4096) * 8192 + (cz + 4096);
  }

  /** A box over the ground from (ax, az) to (bx, bz), any two opposite corners in the plan of `frame`, its underside at `y0`. */
  add(ax: number, az: number, bx: number, bz: number, y0: number, frame = IDENTITY): void {
    const b: Overhang = { frame, minX: Math.min(ax, bx), minZ: Math.min(az, bz), maxX: Math.max(ax, bx), maxZ: Math.max(az, bz), y0 };
    const i = this.boxes.push(b) - 1;
    const w = worldBounds(frame, b);
    for (let cx = Math.floor(w.minX / CELL); cx <= Math.floor(w.maxX / CELL); cx++) {
      for (let cz = Math.floor(w.minZ / CELL); cz <= Math.floor(w.maxZ / CELL); cz++) {
        const k = this.key(cx, cz);
        const list = this.cells.get(k);
        if (list) list.push(i);
        else this.cells.set(k, [i]);
      }
    }
  }

  /** The same along a wall from (ax, az): `s0`..`s1` along its unit direction (ux, uz), `depth` out from it (to its street side (-uz, ux)). */
  addOnWall(ax: number, az: number, ux: number, uz: number, s0: number, s1: number, depth: number, y0: number, frame = IDENTITY): void {
    this.add(ax + ux * s0, az + uz * s0, ax + ux * s1 - uz * depth, az + uz * s1 + ux * depth, y0, frame);
  }

  /**
   * The highest a lens may stand over (to.x, to.z) with the straight line down to `from` passing at least `gap` m under
   * everything that hangs over it or within `side` m of it; Infinity where nothing does. What hangs no higher than
   * `from` itself is left alone: no height would do.
   */
  ceiling(from: V3, to: V3, side: number, gap: number): number {
    if (this.boxes.length === 0) return Infinity;
    const dx = to.x - from.x;
    const dz = to.z - from.z;
    let top = Infinity;
    const x0 = Math.floor((Math.min(from.x, to.x) - side) / CELL);
    const x1 = Math.floor((Math.max(from.x, to.x) + side) / CELL);
    const z0 = Math.floor((Math.min(from.z, to.z) - side) / CELL);
    const z1 = Math.floor((Math.max(from.z, to.z) + side) / CELL);
    for (let cx = x0; cx <= x1; cx++) {
      for (let cz = z0; cz <= z1; cz++) {
        for (const i of this.cells.get(this.key(cx, cz)) ?? []) {
          const b = this.boxes[i]!;
          const under = b.y0 - gap - from.y;
          if (under <= 0) continue;
          // The stretch of the line over the box grown by `side`.
          let t0 = 0;
          let t1 = 1;
          const f = b.frame;
          for (const [p, d, lo, hi] of [[localX(f, from.x, from.z), f.cos * dx - f.sin * dz, b.minX - side, b.maxX + side], [localZ(f, from.x, from.z), f.sin * dx + f.cos * dz, b.minZ - side, b.maxZ + side]] as const) {
            if (Math.abs(d) < 1e-6) {
              if (p < lo || p > hi) t1 = -1;
              continue;
            }
            const a = (lo - p) / d;
            const c = (hi - p) / d;
            t0 = Math.max(t0, Math.min(a, c));
            t1 = Math.min(t1, Math.max(a, c));
          }
          if (t1 < t0 || t1 <= 1e-3) continue;
          // The line rises towards the lens, so it is highest under the box where it leaves it.
          top = Math.min(top, from.y + under / t1);
        }
      }
    }
    return top;
  }
}
