// Kai's blue house on Maple. The wall keeps the actual room's opening at the left and the door below the little gable.
// Everything here goes into the same two batches as the street's other houses, in the building's own frame.
import { Rng } from '../../core/rng';
import { hashInts, type Building, type Side, type Tier } from '../../world/layout';
import { ROOM_PLANS } from '../../world/shops';
import { tierWalls, wallBox, wallPoint } from '../cityArchitecture';
import { type GeoBuilder, type RGB, scaleRgb } from '../geo';
import { strut, type V } from '../setPieceModels';
import { FACADE_CELL } from '../textures';
import { windowPatch } from './houses';

const ivory: RGB = [0.93, 0.86, 0.73];
const dark: RGB = [0.012, 0.052, 0.06];
const fir: RGB = [0.018, 0.146, 0.146];
const jade: RGB = [0.041, 0.265, 0.224];
const brass: RGB = [0.92, 0.48, 0.15];
const copper: RGB = [0.44, 0.117, 0.05];
const uv = [0, 0, 1, 0, 1, 1, 0, 1];
const eaves = 2.95;
export const PORCH = { half: 1.56, depth: 1.96, underside: 2.58 };

export function blueHouse(wall: GeoBuilder, g: GeoBuilder, b: Building, t: Tier, side: Side, door: number, color: RGB) {
  const wl = tierWalls(t).find(f => f.side === side)!;
  const p = (x: number, y: number, out: number) => wallPoint(wl, door + x, out, t.y0 + y);
  const board = (x: number, y: number, width: number, height: number, start: number, end: number, tint: RGB) =>
    wallBox(g, wl, door + x - width / 2, door + x + width / 2, start, end, t.y0 + y, t.y0 + y + height, tint, true);
  const rail = (a: V, b: V, width: number, tint: RGB) => strut(g, a, b, width, tint, uv);
  const rng = new Rng(hashInts(b.id, 0x72f));

  // Against the opening, real projecting sills and louvres give the blinds a second, moving shadow as the sun goes over.
  const frame = (centre: number, y: number, h: number, w: number) => {
    const span = w + 0.13;
    board(centre, y - 0.09, span * 2 + 0.1, 0.09, 0, 0.19, ivory);
    board(centre, y + h, span * 2 + 0.07, 0.1, 0, 0.13, ivory);
    board(centre, y + h + 0.1, span * 2 + 0.16, 0.05, 0, 0.19, ivory);
    for (const sign of [-1, 1]) {
      const x = centre + sign * (span + 0.25);
      board(centre + sign * (w + 0.04), y, 0.086, h, 0.016, 0.092, ivory);
      board(x, y - 0.02, 0.45, h + 0.05, 0.012, 0.07, dark);
      for (const dx of [-0.194, 0.194]) board(x + dx, y, 0.05, h, 0.055, 0.104, fir);
      for (const dy of [0, h / 2 - 0.04, h - 0.08]) board(x, y + dy, 0.353, 0.08, 0.065, 0.105, fir);
      for (let i = 0; i < 16; i++) {
        const l = y + (i < 8 ? 0.08 : 0.04) + (i >= 8 ? h / 2 : 0) + (i % 8) * (h / 2 - 0.12) / 8;
        const u = l + (h / 2 - 0.12) / 8;
        g.quad(...p(x - 0.17, l, 0.12), ...p(x + 0.17, l, 0.12), ...p(x + 0.17, u, 0.073), ...p(x - 0.17, u, 0.073), uv, i % 2 ? jade : fir);
      }
    }
  };
  const ledge = (x: number, y: number, top: boolean) => {
    const base = y - 0.36;
    board(x, base, 1.96, 0.268, 0.065, 0.394, fir);
    board(x, base + 0.232, 2.02, 0.053, 0.04, 0.421, jade);
    board(x, base + 0.02, 1.965, 0.023, 0.396, 0.401, brass);
    for (const dx of [-0.68, 0.68]) {
      rail(p(x + dx, base - 0.16, 0), p(x + dx, base, 0.33), 0.049, dark);
      board(x + dx, base, 0.036, 0.23, 0.39, 0.408, dark);
    }
    windowFlowers(g, rng, (s, h, o) => p(x + s, y - 0.066 + h, 0.32 + o), top);
  };

  const savedSeed = wall.seed;
  const step = FACADE_CELL.house.w;
  // In the original grid the door is near a corner. Keep the upstairs row centred on the gable on every plan.
  const mid = wl.len / 2 - door;
  const floor = b.groundH + 0.93;
  for (const delta of [-step, 0, step]) {
    const x = mid + delta;
    windowPatch(wall, wl, door + x, 0.012, t.y0 + floor, rng.next(), color);
    frame(x, floor + 0.22, 1.59, 0.8);
    if (delta !== 0) ledge(x, floor + 0.22, true);
  }
  wall.seed = savedSeed;
  // The left window is a hole into the playable flat. Keep its glass and objects visible.
  const { front, pane } = ROOM_PLANS.flat;
  frame(-step, front.bulk, front.top - front.bulk, (pane![1] - pane![0]) / 2 + 0.01);
  ledge(-step, front.bulk, false);
  if (door + step + 1.5 < wl.len) {
    frame(step, 0.66, 1.59, 0.8);
    ledge(step, 0.66, false);
  }
  board(mid, eaves - 0.05, wl.len + 0.076, 0.145, 0.006, 0.124, ivory);
  board(mid, eaves + 0.095, wl.len + 0.13, 0.052, 0.003, 0.18, fir);
  const attic = t.y1 - t.y0;
  board(mid, attic - 0.32, wl.len + 0.075, 0.14, 0, 0.12, ivory);
  board(mid, attic - 0.18, wl.len + 0.12, 0.074, 0, 0.16, fir);
  for (let i = 0; i < 19; i++) board(mid + (i - 9) * (wl.len - 0.46) / 18, attic - 0.45, 0.11, 0.15, 0, 0.105, ivory);

  // A standing-seam porch cap, with a recessed pediment and a raised brass number.
  const peak = 3.68;
  const { half, depth } = PORCH;
  g.tri(...p(-half, eaves, 1.789), ...p(half, eaves, 1.789), ...p(0, peak, 1.789), [0, 0, 1, 0, 0.5, 1], dark);
  board(0, eaves, 2.91, 0.055, 1.781, 1.88, fir);
  for (const sign of [-1, 1]) {
    const edge = sign * half;
    g.quad(...p(0, peak, 0), ...p(edge, eaves, 0), ...p(edge, eaves, depth), ...p(0, peak, depth), uv, copper);
    rail(p(edge, eaves, depth), p(0, peak, depth), 0.116, ivory);
    rail(p(edge * 0.84, eaves, 1.83), p(0, peak - 0.12, 1.83), 0.034, brass);
    for (let i = 1; i <= 4; i++) {
      const t = i / 4;
      const x = edge * t, y = peak + (eaves - peak) * t;
      rail(p(x, y, 0), p(x, y, depth), 0.034, scaleRgb(copper, 1.3));
    }
    const post = 1.13 * sign;
    rail(p(post, 2.1, 1.48), p(0.72 * sign, 2.59, 1.48), 0.095, ivory);
    rail(p(post, 2.08, 1.48), p(post, 2.59, 1.01), 0.095, ivory);
    for (const y of [0.54, 2.34]) board(post, y, 0.177, 0.053, 1.39, 1.57, fir);
    board(post, 0.057, 0.24, 0.34, 1.358, 1.602, fir);
    board(post, 0.381, 0.253, 0.033, 1.354, 1.606, brass);
  }
  rail(p(0, peak, 0), p(0, peak, depth), 0.07, copper);
  board(0, 3.376, 0.282, 0.06, 1.785, 1.841, brass);
  rail(p(0.111, 3.396, 1.812), p(-0.077, 3.09, 1.812), 0.056, brass);
  board(-0.002, 3.21, 0.166, 0.032, 1.785, 1.842, brass);
}

// Geranium heads above each trough and small ivy runners spilling over its front lip.
// Leaf folds catch the light from different directions without a transparent layer or a new material.
function windowFlowers(g: GeoBuilder, rng: Rng, p: (s: number, h: number, o: number) => V, top: boolean) {
  const leaf = (s: number, h: number, o: number, size: number, a: number, tint: RGB) => {
    const x = Math.sin(a) * size, y = Math.cos(a) * size;
    const a0 = p(s, h, o), tip = p(s + x, h + y, o + size * 0.42);
    const l = p(s + x * 0.4 - y * 0.35, h + y * 0.4 + x * 0.35, o + size * 0.14);
    const r = p(s + x * 0.4 + y * 0.35, h + y * 0.4 - x * 0.35, o + size * 0.22);
    g.tri(...a0, ...r, ...tip, [0, 0, 1, 0, 1, 1], tint);
    g.tri(...tip, ...l, ...a0, [1, 1, 0, 1, 0, 0], scaleRgb(tint, 0.71));
  };
  const green = () => scaleRgb(rng.pick<RGB>([[0.086, 0.26, 0.04], [0.032, 0.16, 0.038], [0.165, 0.36, 0.048]]), rng.range(0.62, 1.2));
  for (let i = 0; i < 75; i++) leaf(rng.range(-0.95, 0.95), rng.range(-0.016, 0.081), rng.range(-0.16, 0.086), rng.range(0.09, 0.217), rng.range(-1.57, 1.57), green());
  for (let i = 0; i < 5; i++) {
    const start = i * 0.4 - 0.82 + rng.range(-0.124, 0.124), n = rng.int(4, top ? 10 : 7);
    for (let j = 0; j < n; j++) leaf(start + 0.037 * Math.sin(j), -j * 0.035, rng.range(0.104, 0.133), (n - j) * 0.007 + 0.09, (j % 2 ? -1 : 1) * rng.range(1.89, 2.9), green());
  }
  const petals: RGB[] = top ? [[1, 0.8, 0.48], [0.97, 0.05, 0.02], [1, 0.28, 0.034]] : [[0.99, 0.076, 0.17], [1, 0.34, 0.46], [0.95, 0.87, 0.58]];
  for (let i = 0; i < 14; i++) {
    const x = -0.93 + i * 0.142 + rng.range(-0.042, 0.042), y = rng.range(0.103, 0.235), o = rng.range(-0.1, 0.112);
    const tint = rng.pick(petals);
    for (let j = 0; j < 6; j++) leaf(x, y, o, rng.range(0.061, 0.096), j * Math.PI / 3 + x, scaleRgb(tint, rng.range(0.88, 1.17)));
    leaf(x, y - 0.014, o + 0.015, 0.037, 0, [1, 0.64, 0.08]);
  }
}
