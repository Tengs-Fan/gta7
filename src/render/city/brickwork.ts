// Brick walls at any angle with the street kit's windows set in them where they are wanted, and the boxes and faces that go on
// them: what the narrow houses (gables.ts) and the distillery (distillery.ts) are put together from.

import * as THREE from 'three';
import { wallPoint, type TierWallFrame } from '../cityArchitecture';
import type { GeoBuilder, RGB } from '../geo';
import { FACADE_CELL, FACADE_COLS, FACADE_ROWS } from '../textures';
import { BLANK_V } from './houses';

export type P3 = readonly [number, number, number];
type Frame = TierWallFrame;
const UNIT = [0, 0, 1, 0, 1, 1, 0, 1];

/** Faces a quad or a triangle to where `out` points, whichever way round its corners go. */
function facing(p: readonly P3[], out: P3): readonly P3[] {
  const [a, b, c] = p as [P3, P3, P3];
  const n = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]).cross(new THREE.Vector3(c[0] - a[0], c[1] - a[1], c[2] - a[2]));
  return n.x * out[0] + n.y * out[1] + n.z * out[2] < 0 ? [...p].reverse() : p;
}

export function put(g: GeoBuilder, p: readonly P3[], out: P3, c: RGB, uv: (v: P3) => readonly [number, number] = () => [0, 0]): void {
  const q = facing(p, out);
  const t = q.flatMap(uv);
  if (q.length === 3) g.tri(...q[0]!, ...q[1]!, ...q[2]!, t, c);
  else g.quad(...q[0]!, ...q[1]!, ...q[2]!, ...q[3]!, t, c);
}

/** A box on a wall that may stand at any angle, from s0 to s1 along it and o0 to o1 out; no back, its underside where it overhangs. */
export function slab(g: GeoBuilder, f: Frame, s0: number, s1: number, o0: number, o1: number, y0: number, y1: number, c: RGB, under = false): void {
  const p = (s: number, o: number, y: number) => wallPoint(f, s, o, y);
  g.quad(...p(s0, o1, y0), ...p(s1, o1, y0), ...p(s1, o1, y1), ...p(s0, o1, y1), UNIT, c);
  g.quad(...p(s1, o1, y0), ...p(s1, o0, y0), ...p(s1, o0, y1), ...p(s1, o1, y1), UNIT, c);
  g.quad(...p(s0, o0, y0), ...p(s0, o1, y0), ...p(s0, o1, y1), ...p(s0, o0, y1), UNIT, c);
  g.quad(...p(s0, o1, y1), ...p(s1, o1, y1), ...p(s1, o0, y1), ...p(s0, o0, y1), UNIT, c);
  if (under) g.quad(...p(s0, o0, y0), ...p(s1, o0, y0), ...p(s1, o1, y0), ...p(s0, o1, y0), UNIT, c);
}

/** A frame along the foot of a wall from one point to another: its outer side is the one tierWalls' frames have. */
export function between(f: Frame, a: readonly [number, number], b: readonly [number, number]): Frame {
  const [ax, , az] = wallPoint(f, a[0], a[1], 0);
  const [bx, , bz] = wallPoint(f, b[0], b[1], 0);
  const len = Math.hypot(bx - ax, bz - az);
  return { side: f.side, x0: ax, z0: az, ux: (bx - ax) / len, uz: (bz - az) / len, len, u: f.u };
}

/** The brick's window cell: the opening's middle and how much of the cell is taken round it, from its foot up (m). */
const CELL = FACADE_CELL.brick;
export const PATCH = { w: 1.86, y0: 0.4, h: 2.5 } as const;

/** The brick walls of one house and the windows in them. */
export class Walls {
  private col = 0;

  constructor(private readonly g: GeoBuilder, private readonly color: RGB, private readonly seed: number, private readonly base: number) {}

  /** A piece of wall without windows, in any shape that stands upright on frame `f`. */
  blank(f: Frame, p: ReadonlyArray<readonly [s: number, o: number, y: number]>): void {
    this.g.seed = this.seed;
    const out: P3 = [-f.uz, 0, f.ux];
    put(this.g, p.map(([s, o, y]) => wallPoint(f, s, o, y)), out, this.color, (v) => [(v[0] * f.ux + v[2] * f.uz) / (CELL.w * FACADE_COLS), BLANK_V + (v[1] - this.base) / (CELL.h * FACADE_ROWS)]);
  }

  rect(f: Frame, s0: number, s1: number, y0: number, y1: number, o = 0): void {
    if (s1 - s0 > 0.01 && y1 - y0 > 0.01) this.blank(f, [[s0, o, y0], [s1, o, y0], [s1, o, y1], [s0, o, y1]]);
  }

  /** A window in its bit of wall `w` m wide and `h` tall about `s`, its foot at `y`. */
  window(f: Frame, s: number, y: number, floor: number, w: number = PATCH.w, h: number = PATCH.h, o = 0): void {
    const c = this.col++;
    const u = (k: number) => (c + 0.5 + (k * PATCH.w) / (2 * CELL.w)) / FACADE_COLS;
    const v = (k: number) => (floor + (PATCH.y0 + k * PATCH.h) / CELL.h) / FACADE_ROWS;
    this.g.seed = this.seed;
    this.g.quad(...wallPoint(f, s - w / 2, o, y), ...wallPoint(f, s + w / 2, o, y), ...wallPoint(f, s + w / 2, o, y + h), ...wallPoint(f, s - w / 2, o, y + h), [u(-1), v(0), u(1), v(0), u(1), v(1), u(-1), v(1)], this.color);
  }

  /** A storey of wall from y0 to y1 with windows about `at`, their patches' foot at `y`. */
  storey(f: Frame, s0: number, s1: number, y0: number, y1: number, y: number, floor: number, at: readonly number[], w: number = PATCH.w): void {
    if (!at.length) return this.rect(f, s0, s1, y0, y1);
    this.rect(f, s0, s1, y0, y);
    this.rect(f, s0, s1, y + PATCH.h, y1);
    let from = s0;
    for (const s of [...at].sort((a, b) => a - b)) {
      this.rect(f, from, s - w / 2, y, y + PATCH.h);
      this.window(f, s, y, floor, w);
      from = s + w / 2;
    }
    this.rect(f, from, s1, y, y + PATCH.h);
  }

  /** A block of brick. */
  pier(f: Frame, s0: number, s1: number, o0: number, o1: number, y0: number, y1: number): void {
    const p = (s: number, o: number): readonly [number, number] => [s, o];
    for (const [a, b] of [[p(s0, o1), p(s1, o1)], [p(s1, o1), p(s1, o0)], [p(s1, o0), p(s0, o0)], [p(s0, o0), p(s0, o1)]] as const) {
      const e = between(f, a, b);
      this.rect(e, 0, e.len, y0, y1);
    }
  }
}
