// What the yards are for, drawn (world/courts.ts): the ball court's markings, hoops and fence, garages with roller doors,
// washing on its lines, bins in their pen beside a loading place. All of it goes into the buildings' trim and ironwork, the
// garden plots into the parks' beds, so the courts add no kind of draw.

import { Rng } from '../../core/rng';
import { CURB_H } from '../../world/constants';
import { IDENTITY, toWorld } from '../../world/frame';
import { BALL, BINS, courtLamp, LINES, PLOTS, plotRects, UNIT, type Court } from '../../world/courts';
import { WALL_LAMP } from '../../world/wallLamps';
import { scaleRgb, type RGB } from '../geo';
import type { Flats } from './flats';
import { PAINT_BAY } from './groundDetail';
import { bar } from './promenade';
import { paintLine } from './roads';
import { hangCloth } from './washing';
import { ironFace } from './ironwork';
import { PLANTS, STREET_SIGHT, type FlowerBeds } from './flowerBeds';
import type { HouseBuilders } from './houses';
import type { LodBatch } from './kitLod';

type V = readonly [number, number, number];
const UV = { kind: 'unit' } as const;
const FACE = [0, 0, 1, 0, 1, 1, 0, 1];
const STEEL: RGB = [0.28, 0.29, 0.3];
const GALV: RGB = [0.36, 0.38, 0.39];
const WHITE: RGB = [0.62, 0.62, 0.59];
const TIMBER: RGB = [0.21, 0.15, 0.095];
const SOIL: RGB = [0.05, 0.036, 0.026];
const YELLOW: RGB = [0.63, 0.41, 0.042];
const PAINTED: RGB = [0.8, 0.8, 0.76];
/** A court's paint, the rendered garages' walls and doors, the bins, and washing. */
const PAINTS: ReadonlyArray<readonly [RGB, RGB]> = [[[0.055, 0.13, 0.1], [0.2, 0.06, 0.04]], [[0.045, 0.1, 0.19], [0.05, 0.05, 0.055]], [[0.22, 0.075, 0.045], [0.06, 0.12, 0.09]]];
const RENDERS: readonly RGB[] = [[0.42, 0.39, 0.33], [0.36, 0.36, 0.35], [0.4, 0.32, 0.24]];
const DOORS: readonly RGB[] = [[0.06, 0.12, 0.085], [0.09, 0.13, 0.2], [0.42, 0.41, 0.38], [0.2, 0.05, 0.035], [0.25, 0.25, 0.25]];
const BIN: readonly RGB[] = [[0.03, 0.09, 0.05], [0.04, 0.07, 0.13], [0.09, 0.09, 0.09]];
const CLOTH: readonly RGB[] = [[0.72, 0.72, 0.7], [0.72, 0.72, 0.7], [0.4, 0.52, 0.62], [0.62, 0.3, 0.24], [0.6, 0.52, 0.3], [0.12, 0.17, 0.3], [0.3, 0.42, 0.32]];

const y = CURB_H;

/** Where a court's paint goes: the city's painted lines, which lie over the paving at any distance. */
class Paint {
  constructor(private readonly flats: Flats, private readonly c: Court) {}

  /** A line `t` wide from one spot of the court's plan to another. */
  line(x0: number, z0: number, x1: number, z1: number, tone: RGB, t = 0.06): void {
    paintLine(this.flats, toWorld(this.c.frame, x0, z0), toWorld(this.c.frame, x1, z1), t, y + 0.02, 0, 0, 0, PAINT_BAY, tone);
  }

  field(x0: number, z0: number, x1: number, z1: number, tone: RGB, lift: number): void {
    const at = (x: number, z: number) => ({ ...toWorld(this.c.frame, x, z), a: [0, 0, 0, PAINT_BAY, ...tone] });
    this.flats.face([at(x0, z0), at(x1, z0), at(x1, z1), at(x0, z1)], y + lift);
  }
}

function ball(h: HouseBuilders, c: Court): void {
  const g = h.trim;
  for (const k of [-1, 1]) {
    // Post, arm, board, ring and a net of chain.
    const p = k * BALL.pole;
    const face = p - k * 0.95;
    bar(g, [p, y, 0], [p, y + 3.1, 0], 0.07, STEEL, 8);
    bar(g, [p, y + 3.05, 0], [face, y + 3.3, 0], 0.045, STEEL, 6);
    g.box(Math.min(face, face + k * 0.04), y + 2.9, -0.9, Math.max(face, face + k * 0.04), y + 3.95, 0.9, { uv: UV, color: [0.6, 0.6, 0.58], bottom: true });
    const front = face - k * 0.006;
    for (const [z0, y0, z1, y1] of [[-0.3, 3.12, 0.3, 3.17], [-0.3, 3.55, 0.3, 3.6], [-0.3, 3.12, -0.25, 3.6], [0.25, 3.12, 0.3, 3.6]] as const) g.box(Math.min(front, face), y + y0, z0, Math.max(front, face), y + y1, z1, { uv: UV, color: [0.4, 0.05, 0.03] });
    const ring = face - k * 0.38;
    for (let i = 0; i < 12; i++) {
      const at = (q: number, r: number, up: number): V => [ring + Math.cos((q * Math.PI) / 6) * r, y + up, Math.sin((q * Math.PI) / 6) * r];
      bar(g, [...at(i, 0.23, 3.05)], [...at(i + 1, 0.23, 3.05)], 0.012, [0.5, 0.11, 0.03], 4);
      bar(g, [...at(i, 0.23, 3.05)], [...at(i + 0.5, 0.14, 2.65)], 0.004, GALV, 3);
    }
    bar(g, [face, y + 3.05, 0], [ring + k * 0.23, y + 3.05, 0], 0.02, [0.5, 0.11, 0.03], 4);
  }
  // The fence: chain link between posts, a rail over it, and the way in.
  const [fw, fd] = [c.w / 2, c.d / 2];
  const gate = -fw + 0.6;
  for (const [x0, z0, x1, z1] of [[-fw, -fd, fw, -fd], [fw, -fd, fw, fd], [fw, fd, gate + BALL.gate, fd], [gate, fd, -fw, fd], [-fw, fd, -fw, -fd]] as const) {
    const l = Math.hypot(x1 - x0, z1 - z0);
    const n = Math.max(1, Math.round(l / 2.8));
    ironFace(h.iron, 'mesh', [x0, y, z0], [x1, y, z1], [x1, y + BALL.high, z1], [x0, y + BALL.high, z0], GALV);
    for (let i = 0; i <= n; i++) bar(g, [x0 + ((x1 - x0) * i) / n, y, z0 + ((z1 - z0) * i) / n], [x0 + ((x1 - x0) * i) / n, y + BALL.high + 0.05, z0 + ((z1 - z0) * i) / n], 0.035, GALV, 5);
  }
}

/** The court's floor in its colour, the lanes under the hoops in another, and the lines. */
function ballPaint(p: Paint, c: Court): void {
  const [ground, keyed] = PAINTS[c.seed % PAINTS.length]!;
  const [w, d] = [c.w / 2 - 0.7, c.d / 2 - 0.6];
  p.field(-c.w / 2 + 0.1, -c.d / 2 + 0.1, c.w / 2 - 0.1, c.d / 2 - 0.1, ground, 0.012);
  const arc = (x: number, r: number, from: number, to: number, n: number) => {
    for (let i = 0; i < n; i++) {
      const [a, b] = [from + ((to - from) * i) / n, from + ((to - from) * (i + 1)) / n];
      p.line(x + Math.cos(a) * r, Math.sin(a) * r, x + Math.cos(b) * r, Math.sin(b) * r, PAINTED);
    }
  };
  for (const [x0, z0, x1, z1] of [[-w, -d, w, -d], [w, -d, w, d], [w, d, -w, d], [-w, d, -w, -d], [0, -d, 0, d]] as const) p.line(x0, z0, x1, z1, PAINTED);
  arc(0, 1.5, 0, Math.PI * 2, 20);
  for (const k of [-1, 1]) {
    const line = k * (w - 4.4);
    p.field(k * w, -1.8, line, 1.8, keyed, 0.016);
    for (const z of [-1.8, 1.8]) p.line(k * w, z, line, z, PAINTED);
    p.line(line, -1.8, line, 1.8, PAINTED);
    arc(line, 1.8, k > 0 ? Math.PI / 2 : -Math.PI / 2, k > 0 ? (3 * Math.PI) / 2 : Math.PI / 2, 12);
  }
}

function garages(h: HouseBuilders, c: Court): void {
  const g = h.trim;
  const wall = RENDERS[c.seed % RENDERS.length]!;
  const [w, d] = [c.w / 2, c.d / 2];
  const top = y + UNIT.high;
  g.box(-w, y, -d, w, top - 0.12, d - 0.12, { uv: UV, color: wall });
  // A flat roof with a drip edge, felted.
  g.box(-w - 0.12, top - 0.12, -d - 0.1, w + 0.12, top, d + 0.1, { uv: UV, color: [0.16, 0.16, 0.16], bottom: true });
  const n = Math.round(c.w / UNIT.w);
  for (let i = 0; i < n; i++) {
    const x = -w + (i + 0.5) * UNIT.w;
    const door = DOORS[(c.seed >>> (i % 5)) % DOORS.length]!;
    for (const k of [-1, 1]) g.box(x + k * (UNIT.w / 2) - (k > 0 ? 0.2 : 0), y, d - 0.12, x + k * (UNIT.w / 2) + (k > 0 ? 0 : 0.2), top - 0.12, d, { uv: UV, color: scaleRgb(wall, 0.92) });
    g.box(x - 1.3, y + 2.13, d - 0.12, x + 1.3, top - 0.12, d, { uv: UV, color: scaleRgb(wall, 0.92), bottom: true });
    // Ribs of the door, each catching the light on its upper face.
    for (let r = 0; r < 12; r++) {
      const [a, b] = [y + 0.03 + r * 0.175, y + 0.03 + (r + 1) * 0.175];
      g.quad(x - 1.3, a, d - 0.05, x + 1.3, a, d - 0.05, x + 1.3, b, d - 0.095, x - 1.3, b, d - 0.095, FACE, scaleRgb(door, 0.88 + 0.1 * (r % 2)));
    }
    g.box(x - 0.16, y + 0.72, d - 0.07, x + 0.16, y + 0.77, d - 0.02, { uv: UV, color: STEEL, bottom: true });
  }
}

function lines(h: HouseBuilders, c: Court, rng: Rng): void {
  const g = h.trim;
  const [p, top] = [c.w / 2 - 0.1, y + LINES.high];
  for (const k of [-1, 1]) {
    bar(g, [k * p, y, 0], [k * p, top, 0], 0.045, STEEL, 6);
    bar(g, [k * p, top, -c.d / 2 + 0.3], [k * p, top, c.d / 2 - 0.3], 0.03, STEEL, 5);
  }
  for (const z of [-1.3, -0.45, 0.45, 1.3]) {
    // The line sags under what hangs on it.
    const hang = (x: number) => top - 0.14 * (1 - (x / p) ** 2);
    for (let i = 0; i < 4; i++) {
      const [a, b] = [-p + (i * p) / 2, -p + ((i + 1) * p) / 2];
      bar(g, [a, hang(a), z], [b, hang(b), z], 0.006, WHITE, 3);
    }
    if (rng.chance(0.25)) continue;
    let x = -p + rng.range(0.4, 1.4);
    while (x < p - 0.9) {
      const sheet = rng.chance(0.3);
      const [cw, ch] = sheet ? [rng.range(1.5, 1.9), rng.range(1.2, 1.45)] : [rng.range(0.42, 0.62), rng.range(0.6, 0.85)];
      if (x + cw > p - 0.2) break;
      hangCloth(g, sheet ? 'sheet' : rng.chance(0.5) ? 'shirt' : 'towel', x, cw, ch, hang, z, rng, rng.pick(sheet ? CLOTH.slice(0, 4) : CLOTH));
      x += cw + rng.range(0.25, 0.6);
    }
  }
}

function bins(h: HouseBuilders, c: Court, rng: Rng): void {
  const g = h.trim;
  const [x0, z0] = [-c.w / 2, -c.d / 2];
  const x1 = x0 + BINS.pen;
  const wall: RGB = [0.33, 0.32, 0.3];
  // A pen of blocks, open to the front, two steel bins in it.
  g.box(x0, y, z0, x1, y + BINS.high + 0.25, z0 + 0.2, { uv: UV, color: wall });
  for (const x of [x0, x1 - 0.2]) g.box(x, y, z0 + 0.2, x + 0.2, y + BINS.high + 0.25, z0 + BINS.deep, { uv: UV, color: scaleRgb(wall, 0.95) });
  const colour = BIN[c.seed % BIN.length]!;
  for (const k of [0, 1]) {
    const a = x0 + 0.35 + k * 2;
    const [b, f] = [a + 1.85, z0 + BINS.deep - 0.15];
    g.box(a, y + 0.1, z0 + 0.35, b, y + 1.15, f, { uv: UV, color: colour });
    for (const q of [0.12, 0.5, 0.88]) g.box(a + 1.85 * q - 0.04, y + 0.14, f, a + 1.85 * q + 0.04, y + 1.1, f + 0.05, { uv: UV, color: scaleRgb(colour, 0.8) });
    for (const [u, v] of [[a - 0.03, a + 0.91], [a + 0.94, b + 0.03]] as const) g.quad(u, y + 1.17, f + 0.05, v, y + 1.17, f + 0.05, v, y + 1.33, z0 + 0.32, u, y + 1.33, z0 + 0.32, FACE, [0.045, 0.045, 0.045]);
    g.box(a, y + 1.15, z0 + 0.33, b, y + 1.31, z0 + 0.36, { uv: UV, color: colour });
  }
  // What was left at the head of the loading place: pallets with cartons on them.
  const px = c.w / 2 - 1.45;
  for (let q = 0; q < 3; q++) {
    for (const z of [0, 0.5, 1]) g.box(px, y + q * 0.145, z0 + 0.25 + z - 0.0, px + 1.2, y + q * 0.145 + 0.1, z0 + 0.35 + z, { uv: UV, color: scaleRgb(TIMBER, 0.8) });
    for (let i = 0; i < 6; i++) g.box(px + i * 0.21, y + q * 0.145 + 0.1, z0 + 0.25, px + i * 0.21 + 0.14, y + q * 0.145 + 0.125, z0 + 1.35, { uv: UV, color: scaleRgb(TIMBER, 1 + 0.12 * (i % 3)), bottom: true });
  }
  for (const [x, z] of [[0.08, 0.1], [0.64, 0.14]] as const) if (rng.chance(0.8)) g.box(px + x, y + 0.42, z0 + 0.25 + z, px + x + 0.48, y + 0.42 + rng.range(0.28, 0.5), z0 + 0.25 + z + 0.62, { uv: UV, color: scaleRgb([0.36, 0.25, 0.15], rng.range(0.85, 1.1)) });
}

/** The loading place, hatched. */
function binsPaint(p: Paint, c: Court): void {
  const [x1, z0] = [-c.w / 2 + BINS.pen, -c.d / 2];
  const [l0, l1, m0, m1] = [x1 + 0.5, c.w / 2 - 0.1, z0 + 1.7, c.d / 2 - 0.1];
  for (const [a, b, e, f] of [[l0, m0, l1, m0], [l1, m0, l1, m1], [l1, m1, l0, m1], [l0, m1, l0, m0]] as const) p.line(a, b, e, f, YELLOW, 0.1);
  for (let s = l0 - (m1 - m0) + 0.6; s < l1; s += 0.9) {
    const [a, b] = [Math.max(l0, s), Math.min(l1, s + (m1 - m0))];
    if (b - a > 0.2) p.line(a, m0 + (a - s), b, m0 + (b - s), YELLOW, 0.1);
  }
}

/** What is painted on the courts' ground. */
export function paintCourts(lines: Flats, courts: readonly Court[]): void {
  for (const c of courts) {
    if (c.use === 'ball') ballPaint(new Paint(lines, c), c);
    else if (c.use === 'bins') binsPaint(new Paint(lines, c), c);
  }
}

/** Everything but the garden plots and the paint. */
export function drawCourts(h: HouseBuilders, courts: readonly Court[]): void {
  for (const c of courts) {
    const rng = new Rng(c.seed);
    if (c.use === 'ball') ball(h, c);
    else if (c.use === 'garages') garages(h, c);
    else if (c.use === 'lines') lines(h, c, rng);
    else if (c.use === 'bins') bins(h, c, rng);
    const lamp = courtLamp(c);
    bar(h.trim, [lamp.x, y + lamp.foot, lamp.z], [lamp.x, y + WALL_LAMP.y + 0.4, lamp.z], 0.05, STEEL, 8);
    h.trim.stand(c.frame);
    h.iron.stand(c.frame);
  }
}

/** The garden plots: boards round soil, a row of its own kind in each. */
export function drawPlots(courts: readonly Court[], beds: FlowerBeds, things: LodBatch): void {
  const kinds = Object.values(PLANTS);
  // What the batch holds already (the promenade's railings) stands where it is: only the plots turn with their yards.
  things.stand(IDENTITY);
  for (const c of courts) {
    if (c.use !== 'plots') continue;
    const rng = new Rng(c.seed);
    things.open(0, 0);
    for (const r of plotRects(c.w)) {
      const tone = scaleRgb(TIMBER, rng.range(0.85, 1.2));
      for (const g of [things.near, things.far]) {
        for (const [a, b, e, f] of [[r.minX, r.minZ, r.maxX, r.minZ + 0.05], [r.minX, r.maxZ - 0.05, r.maxX, r.maxZ], [r.minX, r.minZ, r.minX + 0.05, r.maxZ], [r.maxX - 0.05, r.minZ, r.maxX, r.maxZ]] as const) g.box(a, y, b, e, y + PLOTS.high, f, { uv: UV, color: tone });
        g.flat(r.minX + 0.05, r.minZ + 0.05, r.maxX - 0.05, r.maxZ - 0.05, y + PLOTS.high - 0.06, UV, SOIL);
      }
      beds.open(STREET_SIGHT);
      const plant = kinds[rng.int(0, kinds.length - 1)]!;
      for (let z = r.minZ + 0.3; z < r.maxZ - 0.2; z += 0.42) {
        for (const x of [-0.27, 0.27]) {
          if (rng.chance(0.15)) continue;
          const p = toWorld(c.frame, (r.minX + r.maxX) / 2 + x + rng.range(-0.05, 0.05), z + rng.range(-0.05, 0.05));
          beds.plant(p.x, y + PLOTS.high - 0.08, p.z, plant, rng);
        }
      }
    }
    things.stand(c.frame);
  }
}
