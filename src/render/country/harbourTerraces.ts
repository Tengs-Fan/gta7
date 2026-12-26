// The moving eye sees these from below. Keep the louvres' wall returns and the irregular profile
// of the planting in relief, but put the individual battens and leaves on the trim's existing sheet.
import { Rng } from '../../core/rng';
import { GeoBuilder, scaleRgb, type RGB } from '../geo';
import type { Atlas, V } from './parts';

export interface Side {
  readonly len: number;
  /** u runs left to right seen from the street, d out from the wall. */
  at(u: number, d: number): readonly [number, number];
}

const NEEDLES: readonly RGB[] = [[0.29, 0.54, 0.18], [0.55, 0.72, 0.14], [0.13, 0.43, 0.21], [0.41, 0.58, 0.26]];

/** The battens and the foliage share the last available strip of the 4608px sheet. */
function timber(ctx: CanvasRenderingContext2D): void {
  const r = new Rng(1647);
  ctx.beginPath();
  ctx.rect(0, 0, 1024, 144);
  ctx.clip();
  ctx.fillStyle = '#342823';
  ctx.fillRect(0, 0, 640, 144);
  for (let x = 0; x < 640; x += 16) {
    ctx.fillStyle = r.pick(['#c38553', '#a6633b', '#dea16b', '#bc7b4b', '#b17553']);
    ctx.fillRect(x, 0, 12, 144);
    ctx.fillStyle = 'rgba(255,239,179,.54)';
    ctx.fillRect(x, 0, 2, 144);
    ctx.fillStyle = 'rgba(63,25,16,.56)';
    ctx.fillRect(x + 10, 0, 3, 144);
    for (let j = 0; j < 11; j++) {
      ctx.fillStyle = r.chance(0.5) ? 'rgba(70,24,2,.20)' : 'rgba(255,228,181,.24)';
      ctx.fillRect(x + r.int(1, 10), r.int(-42, 144), 1, r.int(18, 90));
    }
  }
  // The sliding channels cast a narrow shadow at the head and sill of each bay.
  for (const y of [0, 122]) {
    ctx.fillStyle = 'rgba(49,29,19,.3)';
    ctx.fillRect(0, y, 640, 22);
    ctx.fillStyle = '#453b32';
    ctx.fillRect(0, y + 10, 640, 5);
  }
  ctx.fillStyle = '#545454';
  ctx.fillRect(640, 0, 384, 144);
  for (let i = 0; i < 7800; i++) {
    ctx.fillStyle = r.pick(['#a3a3a3', '#cacaca', '#efefef', '#747474', '#838383']);
    ctx.fillRect(r.int(640, 1024), r.int(-4, 144), r.int(1, 5), r.int(2, 7));
  }
}

export class HarbourTerraces {
  private readonly band: [number, number];

  constructor(atlas: Atlas, private readonly g: GeoBuilder) {
    const [a, b] = atlas.band(144, timber);
    this.band = [a + (b - a) * 0.075, b - (b - a) * 0.075];
  }

  /** Two overlapping crowns with broad shoulders and dappled undersides. */
  shrub(rng: Rng, x: number, z: number, y: number, radius: number, high: number, leaf: RGB): void {
    const [v0, v1] = this.band;
    const low = v0 + (v1 - v0) * 0.24, highUV = v0 + (v1 - v0) * 0.77;
    const axis = rng.range(0, 2 * Math.PI);
    for (const k of [-1, 1]) {
      const cx = x + Math.cos(axis) * radius * k * 0.28;
      const cz = z + Math.sin(axis) * radius * k * 0.28;
      const h = high * (k === 1 ? 1 : rng.range(0.69, 0.89));
      const tip: V = [cx, y + h, cz];
      const bottom: V = [x, y, z];
      const ring = Array.from({ length: 5 }, (_, j) => {
        const a = axis + j * Math.PI * 0.4 + k;
        const r = rng.range(0.53, 0.72) * radius;
        const point = (w: number, v: number): V => [cx + w * r * Math.cos(a), y + h * v, cz + w * r * Math.sin(a)];
        return { lo: point(0.9, rng.range(0.14, 0.32)), hi: point(1, rng.range(0.65, 0.86)) };
      });
      ring.forEach((a, j) => {
        const b = ring[(j + 1) % ring.length]!;
        const u = rng.range(0.65, 0.89);
        this.g.tri(...a.lo, ...b.lo, ...bottom, [u + 0.08, low, u, low, u + 0.04, v0], scaleRgb(leaf, 0.77));
        this.g.quad(...b.lo, ...a.lo, ...a.hi, ...b.hi, [u, low, u + 0.08, low, u + 0.08, highUV, u, highUV], scaleRgb(leaf, rng.range(1.1, 1.55)));
        this.g.tri(...b.hi, ...a.hi, ...tip, [u, highUV, u + 0.08, highUV, u + 0.04, v1], scaleRgb(leaf, 1.88));
      });
    }
  }

  /** Slatted face of a sun screen. Leave a margin for the mip filter at both ends of the cut. */
  slats(s: Side, u0: number, u1: number, bottom: number, top: number, depth: number, tint: RGB): void {
    const [x, z] = s.at(u0, depth), [a, b] = s.at(u1, depth);
    const l = (16 + 16 * (Math.floor(u0) % 5)) / 1024;
    const r = l + Math.round((u1 - u0) / 0.15) * 16 / 1024;
    const [a0, a1] = this.band;
    // Cut the long runs from the middle. No sliding channel on the fixed rainscreen.
    const crop = top - bottom > 4 ? 0.26 * (a1 - a0) : 0;
    const v0 = a0 + crop, v1 = a1 - crop;
    this.g.quad(x, bottom, z, a, bottom, b, a, top, b, x, top, z,
      [l, v0, r, v0, r, v1, l, v1], tint);
  }

  /** Clipped shrubs in a trough, rising above the glass rail. Each clump has a sunlit ridge and a shaded skirt. */
  hedge(s: Side, u: number, d: number, y: number, width: number, rng: Rng): void {
    const [lo, hi] = this.band;
    const point = (x: number, h: number, z: number): V => {
      const [a, b] = s.at(u + x, d + z);
      return [a, y + h, b];
    };
    const count = Math.ceil(width / 0.84);
    const leaf = rng.pick(NEEDLES);
    for (let k = 0; k < count; k++) {
      const c = (k + 0.5) * width / count - width / 2;
      const radius = width * 0.65 / count, h = rng.range(0.55, 0.89);
      const a = point(c - radius, 0, 0), b = point(c + radius, 0, 0);
      const tip = point(c + radius * rng.range(-0.33, 0.33), h, -0.03);
      const l = point(c - 0.81 * radius, h * 0.79, 0.32), r = point(c + 0.8 * radius, h * 0.85, 0.34);
      const back = point(c, h * 0.37, -0.32);
      const left = rng.range(0.65, 0.87), mid = left + 0.05, right = left + 0.1;
      this.g.quad(...a, ...b, ...r, ...l, [left, lo, right, lo, right, hi, left, hi], leaf);
      this.g.tri(...l, ...r, ...tip, [left, lo, right, lo, mid, hi], scaleRgb(leaf, 1.8));
      for (const [p, q] of [[r, b], [b, a], [a, l], [l, tip], [tip, r]] as const) {
        this.g.tri(...p, ...q, ...back, [left, lo, right, lo, mid, hi], scaleRgb(leaf, 1.24));
      }
    }
  }
}
