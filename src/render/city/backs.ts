// A row's back walls drawn (world/backs.ts plans them): steel doors on a step under a lamp, small barred windows, a downpipe,
// a meter box with its conduit, a louvred vent, and dumpsters. All in the trim's batch.

import { CURB_H } from '../../world/constants';
import { DUMPSTER, type Back } from '../../world/backs';
import { hashInts } from '../../world/layout';
import { scaleRgb, type GeoBuilder, type RGB } from '../geo';
import { lampGlow } from './facadeShader';
import { bar } from './promenade';

const UV = { kind: 'world', scale: 1 } as const;
const DOORS: readonly RGB[] = [[0.16, 0.19, 0.18], [0.25, 0.09, 0.07], [0.09, 0.13, 0.2], [0.24, 0.24, 0.23], [0.13, 0.17, 0.11]];
const BINS: readonly RGB[] = [[0.05, 0.14, 0.08], [0.05, 0.09, 0.17], [0.16, 0.16, 0.15]];
const FRAME: RGB = [0.1, 0.1, 0.1];
const STEEL: RGB = [0.3, 0.3, 0.29];
const PANE: RGB = [0.035, 0.045, 0.05];
const CONCRETE: RGB = [0.42, 0.41, 0.38];

export function drawBack(g: GeoBuilder, b: Back, y1: number): void {
  const y = CURB_H;
  const box = (x0: number, x1: number, y0: number, h: number, z0: number, z1: number, c: RGB) => g.box(x0, y0, z0, x1, h, z1, { uv: UV, color: c, bottom: y0 > y + 0.5 });
  const pick = (k: number) => hashInts(b.seed, k);
  b.doors.forEach((x, i) => {
    const c = DOORS[pick(i) % DOORS.length]!;
    // A double door for deliveries now and then.
    const w = pick(i + 20) % 3 === 0 ? 0.95 : 0.5;
    box(x - w - 0.25, x + w + 0.25, y - 0.02, y + 0.14, 0, 0.6, CONCRETE);
    box(x - w - 0.09, x + w + 0.09, y + 0.14, y + 2.33, 0, 0.07, FRAME);
    for (const [a, e] of w > 0.6 ? [[-w, -0.01], [0.01, w]] : [[-w, w]]) {
      box(x + a!, x + e!, y + 0.16, y + 2.24, 0.07, 0.1, c);
      box(x + a! + 0.04, x + e! - 0.04, y + 0.2, y + 0.5, 0.1, 0.108, scaleRgb(STEEL, 0.8));
    }
    box(x + w - 0.14, x + w - 0.08, y + 1.02, y + 1.24, 0.1, 0.15, STEEL);
    // The lamp over it, burning as a front's lamp does.
    box(x - 0.14, x + 0.14, y + 2.62, y + 2.8, 0, 0.16, FRAME);
    g.seed = lampGlow('lamp');
    g.quad(x - 0.11, y + 2.615, 0.03, x + 0.11, y + 2.615, 0.03, x + 0.11, y + 2.615, 0.15, x - 0.11, y + 2.615, 0.15, [0, 0, 1, 0, 1, 1, 0, 1], [0.9, 0.85, 0.7]);
    g.seed = 0;
  });
  for (const x of b.windows) {
    box(x - 0.52, x + 0.52, y + 1.95, y + 2.02, 0, 0.1, CONCRETE);
    box(x - 0.45, x + 0.45, y + 2.02, y + 2.78, 0, 0.03, FRAME);
    box(x - 0.39, x + 0.39, y + 2.08, y + 2.72, 0.03, 0.036, PANE);
    for (const d of [-0.26, 0, 0.26]) box(x + d - 0.012, x + d + 0.012, y + 2.04, y + 2.76, 0.06, 0.085, STEEL);
  }
  const p = b.pipe;
  bar(g, [p, y + 0.1, 0.1], [p, y1 - 0.2, 0.1], 0.055, scaleRgb(STEEL, 0.7), 6);
  const m = b.doors[0]! + (b.doors[0]! > b.length / 2 ? -1.5 : 1.5);
  if (m > 0.8 && m < b.length - 0.8 && b.windows.every((x) => Math.abs(x - m) > 0.85)) {
    box(m - 0.24, m + 0.24, y + 1.1, y + 1.8, 0, 0.18, [0.36, 0.37, 0.35]);
    bar(g, [m, y + 1.8, 0.05], [m, Math.min(y1 - 0.3, y + 3.6), 0.05], 0.025, STEEL);
  }
  if (b.dumpster !== null) dumpster(g, b.dumpster, BINS[pick(7) % BINS.length]!);
}

/** A steel dumpster against the wall, its ribs and pockets for the lorry's forks on it and its two lids falling to the front. */
function dumpster(g: GeoBuilder, x: number, c: RGB): void {
  const { long, deep, high, off } = DUMPSTER;
  const y = CURB_H;
  const [x0, x1, z0, z1] = [x - long / 2, x + long / 2, off, off + deep];
  const front = y + high - 0.25;
  const back = y + high - 0.04;
  const side = (px: number, s: number) => {
    const q: Array<[number, number, number]> = [[px, y + 0.12, z1], [px, y + 0.12, z0], [px, back, z0], [px, front, z1]];
    const [a, b, d, e] = s > 0 ? q : [q[1]!, q[0]!, q[3]!, q[2]!];
    g.quad(...a!, ...b!, ...d!, ...e!, [0, 0, 1, 0, 1, 1, 0, 1], c);
  };
  side(x0, -1);
  side(x1, 1);
  g.wall(x0, z1, x1, z1, y + 0.12, front, UV, c);
  g.wall(x1, z0, x0, z0, y + 0.12, back, UV, c);
  for (const k of [0.15, 0.5, 0.85]) g.box(x0 + long * k - 0.04, y + 0.14, z1, x0 + long * k + 0.04, front - 0.04, z1 + 0.05, { uv: UV, color: scaleRgb(c, 0.85) });
  for (const [px, s] of [[x0, -1], [x1, 1]] as const) g.box(Math.min(px, px + s * 0.09), y + 0.72, z0 + 0.15, Math.max(px, px + s * 0.09), y + 0.9, z1 - 0.15, { uv: UV, color: scaleRgb(c, 0.7), bottom: true });
  // The lids, a hair apart, over the rim.
  for (const [a, b] of [[x0 - 0.03, x - 0.015], [x + 0.015, x1 + 0.03]] as const) {
    const lid: RGB = [0.045, 0.045, 0.045];
    g.quad(a, front + 0.03, z1 + 0.05, b, front + 0.03, z1 + 0.05, b, back + 0.05, z0, a, back + 0.05, z0, [0, 0, 1, 0, 1, 1, 0, 1], lid);
    g.quad(a, front - 0.04, z1 + 0.05, b, front - 0.04, z1 + 0.05, b, front + 0.03, z1 + 0.05, a, front + 0.03, z1 + 0.05, [0, 0, 1, 0, 1, 1, 0, 1], lid);
  }
  for (const [px, pz] of [[x0 + 0.15, z0 + 0.15], [x1 - 0.15, z0 + 0.15], [x0 + 0.15, z1 - 0.15], [x1 - 0.15, z1 - 0.15]] as const) g.box(px - 0.05, y, pz - 0.05, px + 0.05, y + 0.12, pz + 0.05, { uv: UV, color: [0.05, 0.05, 0.05], top: false });
}
