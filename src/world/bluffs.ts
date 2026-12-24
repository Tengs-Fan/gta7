// The bluffs of Azura Point where a plan has them (the Lakefront): its seaward side a steep face of sand and clay, cut by
// gullies, a strip of beach along its foot, and in one place deep water right under the brink. This is their one
// description: terrain.ts builds the headland's heights with it, and the ground, the lines of sight, the boats' water, the
// map and the picture (render/city/bluffs.ts) read those. Pure data and queries, no rendering.

import { CURB_H, WATER_Y } from './constants';
import { nearestOnLine, pointAt } from './outline';
import type { CityLayout } from './layout';

type At = readonly [x: number, z: number];

/** The bluffs as a plan draws them. */
export interface BluffPlan {
  /** Where along the shore they begin and end, falling away into the headland's own slopes over FADE m. */
  from: At;
  to: At;
  /** Between these the water is deep right under the brink; elsewhere the beach lies below. */
  deep: readonly [At, At];
  /** Gullies: how far along the shore from `from`, how far each cuts into the land, and half how wide it is at its mouth (m). */
  gullies: ReadonlyArray<readonly [along: number, into: number, half: number]>;
  /** Where the land behind the brink stands higher: the middle, the radius and the height (m). */
  knolls: ReadonlyArray<readonly [x: number, z: number, r: number, high: number]>;
  /** Trees that lean out over the brink: how far along the shore. */
  leaning: readonly number[];
}

/** How far (m) the bluffs take to rise out of the headland's own slope at either end, and the beach to give way to the deep. */
const FADE = 26;
const NARROWS = 7;
/** The strip of beach: how wide (m) it is at the least, and how much more here and there; the sand's height at the water and at the foot of the face. */
const STRIP = [4.6, 3] as const;
const WET = WATER_Y - 0.12;
const FOOT = WATER_Y + 1.7;
/** How far (m) the face takes from its foot to the brink; the loose sand at its foot, as a share of that and of its height. */
const RUN = 4.8;
const TALUS = [0.34, 0.2] as const;
/** How much further a gully's own floor runs than the face beside it, as a share of how far it cuts in: its mouth stays near the face's foot. */
const MOUTH = 0.22;
/** Ground steeper than this (m a metre) does not hold a foot or a wheel: it slides down (Slope). */
export const SLIDES = 0.8;

/** How far (m) the lookout keeps from the brink over deep water. */
export const BRINK_BACK = 5.6;

const smooth = (t: number) => {
  const s = Math.min(1, Math.max(0, t));
  return s * s * (3 - 2 * s);
};

/** A slow wave over the ground, -1 to 1. */
const wave = (x: number, z: number) => (Math.sin(x * 0.61 + 1.3 * Math.sin(z * 0.23)) + Math.sin(z * 0.53 + 2.1 + 1.1 * Math.sin(x * 0.29))) / 2;

/** A plan's bluffs along its own shore. */
export class Bluffs {
  /** The shore from a little before the bluffs to a little after them, the land on the right. */
  readonly line: Float64Array;
  /** Metres along it to where they begin and end, and where the deep begins and ends. */
  readonly from: number;
  readonly to: number;
  readonly deep: readonly [number, number];

  constructor(
    readonly plan: BluffPlan,
    shore: Float64Array,
  ) {
    const n = shore.length / 2;
    const corner = (p: At) => {
      let best = 0;
      for (let k = 1; k < n; k++) if (Math.hypot(shore[2 * k]! - p[0], shore[2 * k + 1]! - p[1]) < Math.hypot(shore[2 * best]! - p[0], shore[2 * best + 1]! - p[1])) best = k;
      return best;
    };
    const line: number[] = [];
    const last = (corner(plan.to) + 6) % n;
    for (let k = (corner(plan.from) - 6 + n) % n; ; k = (k + 1) % n) {
      line.push(shore[2 * k]!, shore[2 * k + 1]!);
      if (k === last) break;
    }
    this.line = Float64Array.from(line);
    const s = (p: At) => nearestOnLine(this.line, p[0], p[1]).s;
    [this.from, this.to, this.deep] = [s(plan.from), s(plan.to), [s(plan.deep[0]), s(plan.deep[1])]];
  }

  /** How much of a bluff the shore is `s` m along: 0 before and after them. */
  private share(s: number): number {
    return smooth((s - this.from) / FADE) * smooth((this.to - s) / FADE);
  }

  /** How much of the beach is left `s` m along: none where the water is deep. */
  private beach(s: number): number {
    return smooth(Math.max(this.deep[0] - s, s - this.deep[1]) / NARROWS);
  }

  /** How far (m) in from the water the face's foot and its brink lie, by the place and how far along the shore it is. */
  face(x: number, z: number, s: number): { foot: number; brink: number } {
    const b = this.beach(s);
    let gully = 0;
    for (const [along, into, half] of this.plan.gullies) {
      const across = Math.abs(s - this.from - along) / half;
      if (across < 1) gully = Math.max(gully, into * (1 - across) ** 0.8);
    }
    const strip = STRIP[0] + STRIP[1] * (0.5 + 0.5 * Math.sin(s * 0.13 + 0.7) * Math.cos(s * 0.047));
    const foot = b * (strip + MOUTH * gully + 0.7 * wave(x, z));
    return { foot, brink: foot + b * (RUN + (1 - MOUTH) * gully + 0.8 * wave(z * 1.7, x * 1.3)) };
  }

  /**
   * The height (m above the curb) of the headland at (x, z), `off` m from the water and `s` m along the shore, where it
   * would be `was` without the bluffs and `top` on its level part.
   */
  heightAt(x: number, z: number, off: number, s: number, was: number, top: number): number {
    const share = this.share(s);
    if (share === 0) return was;
    let high = top;
    for (const [kx, kz, r, more] of this.plan.knolls) high += (more * top * smooth(1 - Math.hypot(x - kx, z - kz) / r)) / 10;
    const { foot, brink } = this.face(x, z, s);
    let h = high;
    if (off < foot) h = Math.min(high, WET - CURB_H + (FOOT - WET) * (off / foot));
    else if (off < brink) {
      const low = Math.min(high, FOOT - CURB_H);
      const t = (off - foot) / (brink - foot);
      h = low + (high - low) * (t < TALUS[0] ? (TALUS[1] * t) / TALUS[0] : TALUS[1] + ((1 - TALUS[1]) * (t - TALUS[0])) / (1 - TALUS[0]));
    }
    return was + (h - was) * share;
  }

  /** Whether the ground there is part of the face or the beach, or within `more` m of the brink: drawn by the bluffs' own mesh. */
  covers(x: number, z: number, off: number, s: number, more: number): boolean {
    return this.share(s) > 0 && off < this.face(x, z, s).brink + more;
  }

  /** Where (x, z) lies on the bluffs: how far (m) in from the water and along the shore, and where the face begins and ends there. */
  placeOf(x: number, z: number): { off: number; s: number; foot: number; brink: number } {
    const { d, s } = nearestOnLine(this.line, x, z);
    return { off: d, s, ...this.face(x, z, s) };
  }

  /** The point of the shore `s` m along the bluffs, and the way inland (a unit). */
  at(s: number): { x: number; z: number; ix: number; iz: number } {
    const p = pointAt(this.line, this.from + s);
    return { x: p.x, z: p.z, ix: -p.dz, iz: p.dx };
  }

  /** The boulders fallen from the face, on the beach: solid, and clear of a way along the strip between them and the face. */
  boulders(): Array<{ x: number; z: number; r: number; turn: number }> {
    const out: Array<{ x: number; z: number; r: number; turn: number }> = [];
    for (let s = FADE, k = 0; s < this.to - this.from - FADE; k++) {
      const [a, b] = [Math.abs(Math.sin(k * 12.9898 + 4.1) * 43758.5453) % 1, Math.abs(Math.sin(k * 78.233 + 1.7) * 24634.6345) % 1];
      const r = 0.45 + 0.75 * a * a;
      if (this.beach(this.from + s) === 1) {
        const p = this.at(s);
        const off = 0.2 + 1.1 * b;
        out.push({ x: p.x + p.ix * off, z: p.z + p.iz * off, r, turn: 6.28 * b });
      }
      s += 3 + 11 * b;
    }
    return out;
  }

  /** The trees that lean out over the brink: where they stand, and the way they lean (rad, a heading). */
  trees(): Array<{ x: number; z: number; way: number }> {
    return this.plan.leaning.map((s) => {
      const p = this.at(s);
      let off = 0;
// Clear of the face on every side: a gully may come round behind.
      const bare = (x: number, z: number) => [[0, 0], [1.2, 0], [-1.2, 0], [0, 1.2], [0, -1.2]].some(([u, v]) => { const q = this.placeOf(x + u!, z + v!); return q.off < q.brink + 0.4; });
      while (bare(p.x + p.ix * off, p.z + p.iz * off)) off += 0.25;
      return { x: p.x + p.ix * off, z: p.z + p.iz * off, way: Math.atan2(-p.ix, -p.iz) };
    });
  }
}

const known = new WeakMap<CityLayout, Bluffs | null>();

/** A layout's bluffs, on the shore of the land Azura Point is part of; null where its plan has none. */
export function bluffsOf(layout: CityLayout): Bluffs | null {
  let b = known.get(layout);
  if (b === undefined) {
    const plan = layout.plan.bluffs;
    const [x, z] = plan?.deep[0] ?? [0, 0];
    known.set(layout, (b = plan ? new Bluffs(plan, layout.coast.reduce((p, q) => (nearestOnLine(q.pts, x, z, true).d < nearestOnLine(p.pts, x, z, true).d ? q : p)).pts) : null));
  }
  return b;
}
