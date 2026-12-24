// Which squares of a map over the world a shape covers: those whose middle lies in it. For what is baked from the plan (the
// city's heights, the rain's cover), whichever way a block is turned.

import { localX, localZ, worldBounds, type Frame } from '../world/frame';
import type { Rect } from '../world/layout';

/** Squares of `cell` m, `nx` by `nz`, from (minX, minZ); square k is column k % nx of row k / nx. */
export interface PlanGrid {
  minX: number;
  minZ: number;
  cell: number;
  nx: number;
  nz: number;
}

/** Calls `put` for every square whose middle lies in the rectangle r of the plan of f. */
export function squaresOfRect(g: PlanGrid, f: Frame, r: Rect, put: (k: number) => void): void {
  const w = worldBounds(f, r);
  const i1 = Math.min(g.nx - 1, Math.floor((w.maxX - g.minX) / g.cell));
  const j1 = Math.min(g.nz - 1, Math.floor((w.maxZ - g.minZ) / g.cell));
  for (let j = Math.max(0, Math.floor((w.minZ - g.minZ) / g.cell)); j <= j1; j++) {
    const z = g.minZ + (j + 0.5) * g.cell;
    for (let i = Math.max(0, Math.floor((w.minX - g.minX) / g.cell)); i <= i1; i++) {
      const x = g.minX + (i + 0.5) * g.cell;
      const [lx, lz] = [localX(f, x, z), localZ(f, x, z)];
      if (lx > r.minX && lx <= r.maxX && lz > r.minZ && lz <= r.maxZ) put(j * g.nx + i);
    }
  }
}

/** Calls `put` for every square whose middle lies in the closed curve `ring` (x, z pairs). */
export function squaresOfRing(g: PlanGrid, ring: Float64Array, put: (k: number) => void): void {
  const n = ring.length / 2;
  let lo = Infinity;
  let hi = -Infinity;
  for (let k = 0; k < n; k++) {
    lo = Math.min(lo, ring[2 * k + 1]!);
    hi = Math.max(hi, ring[2 * k + 1]!);
  }
  const j1 = Math.min(g.nz - 1, Math.floor((hi - g.minZ) / g.cell));
  for (let j = Math.max(0, Math.floor((lo - g.minZ) / g.cell)); j <= j1; j++) {
    const z = g.minZ + (j + 0.5) * g.cell;
    const xs: number[] = [];
    for (let k = 0; k < n; k++) {
      const q = (k + 1) % n;
      const [az, bz] = [ring[2 * k + 1]!, ring[2 * q + 1]!];
      if (az > z !== bz > z) xs.push(ring[2 * k]! + ((ring[2 * q]! - ring[2 * k]!) * (z - az)) / (bz - az));
    }
    xs.sort((a, b) => a - b);
    for (let k = 0; k + 1 < xs.length; k += 2) {
      const i1 = Math.min(g.nx - 1, Math.ceil((xs[k + 1]! - g.minX) / g.cell - 0.5) - 1);
      for (let i = Math.max(0, Math.ceil((xs[k]! - g.minX) / g.cell - 0.5)); i <= i1; i++) put(j * g.nx + i);
    }
  }
}
