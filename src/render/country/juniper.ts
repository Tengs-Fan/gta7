// MV Juniper, South Cove’s last double-ender. +Z is the bow on this sailing.
// The passenger saloons and the two wheelhouses bridge an empty vehicle deck.
import * as THREE from 'three';
import { bar } from '../city/promenade';
import { prism } from '../city/rooftops';
import { GeoBuilder, scaleRgb, type RGB } from '../geo';
import { boxC, face, type V } from './parts';
import { juniperPaint, tile } from './juniperPaint';

const CREAM: RGB = [0.92, 0.814, 0.619];
const TEAL: RGB = [0.023, 0.201, 0.204];
const DARK: RGB = [0.014, 0.054, 0.058];
const RUBBER: RGB = [0.018, 0.021, 0.022];
const GOLD: RGB = [0.99, 0.51, 0.081];
const BRASS: RGB = [0.57, 0.276, 0.079];
const RED: RGB = [0.88, 0.084, 0.027];
const WOOD: RGB = [0.28, 0.10, 0.035];
const AMBER: RGB = [4.8, 2.29, 0.74];
const WHITE: RGB = [1, 1, 1];
const SIGNS = [-1, 1] as const;
const DECK = 1.48;
const WALK = 4.93;
const ROOF = 7.42;
const MAST_Z = 6.91, AFT_HEIGHT = 13.68;
const CLOTH = 12;
const TAU = 2 * Math.PI;
type Yard = { body: GeoBuilder; paint: GeoBuilder; lit: GeoBuilder };
type Tile = Parameters<typeof tile>[0];

function box(g: GeoBuilder, x: number, y: number, z: number, w: number, h: number, d: number, color: RGB): void {
  boxC(g, x - w / 2, y - h / 2, z - d / 2, x + w / 2, y + h / 2, z + d / 2, color, true);
}

// Reading order follows the outward normal on both sides of the ship.
function panel(g: GeoBuilder, art: Tile, x: number, y: number, z: number, nx: number, nz: number, w: number, h: number, tint: RGB = WHITE): void {
  const dx = nz * w / 2, dz = -nx * w / 2, a = y - h / 2, b = y + h / 2;
  g.quad(x - dx, a, z - dz, x + dx, a, z + dz, x + dx, b, z + dz, x - dx, b, z - dz, tile(art), tint);
}

function lantern(b: Yard, x: number, y: number, z: number, r: number, light = AMBER): void {
  const h = r * 1.24;
  for (const s of SIGNS) {
    panel(b.lit, 'lamp', x + s * r, y, z, s, 0, r * 2, h * 2, light);
    panel(b.lit, 'lamp', x, y, z + s * r, 0, s, r * 2, h * 2, light);
    box(b.body, x, y + s * h, z, r * 2.55, r * 0.43, r * 2.55, DARK);
  }
}

function rail(g: GeoBuilder, x: number, z: number, x1: number, z1: number, y: number): void {
  const n = Math.ceil(Math.hypot(x1 - x, z1 - z) / 1.45);
  for (let i = 0; i <= n; i++) {
    const a = x + i * (x1 - x) / n, b = z + i * (z1 - z) / n;
    bar(g, [a, y, b], [a, y + 0.98, b], 0.056, CREAM);
  }
  for (const h of [0.33, 0.64, 1]) {
    bar(g, [x, y + h, z], [x1, y + h, z1], h === 1 ? 0.085 : 0.031, h === 1 ? WOOD : CREAM);
  }
}

// A broad, nearly flat run amidships with a very fine entry under both square
// loading lips. Each station gives the half-beam and longitudinal position
// at the weather deck and again at the chine, just below the water.
const STATIONS = [
  [4.98, 0, 4.70, 0], [4.98, 4, 4.70, 4], [4.98, 8, 4.70, 8],
  [4.98, 12, 4.66, 11.7], [4.98, 15, 4.35, 14.2], [4.95, 16.8, 3.9, 15.7],
  [4.84, 18.3, 3.14, 17.05], [4.60, 19.4, 2.37, 17.93],
  [4.23, 20.24, 1.65, 18.56], [3.8, 20.78, 0.98, 18.98], [3.28, 21, 0.5, 19.12],
] as const;
// Height, proportion of station towards the deck, and lip of the rubbing strake.
const LEVELS = [
  [-1.65, 0, 0], [-0.27, 0, 0], [0.23, 0.30, 0], [0.30, 0.34, 0],
  [1.18, 0.84, 0], [1.21, 0.86, 0.17], [1.40, 1, 0.17], [DECK, 1, 0],
] as const;
const STRAKES: RGB[] = [RUBBER, [0.46, 0.045, 0.019], CREAM, WHITE, WOOD, RUBBER, BRASS];

/** Half the waterline from midships to the stem, on the painted boot stripe. */
export function juniperWaterline() {
  const [bottom] = LEVELS[1], [top, run] = LEVELS[2];
  const t = -bottom * run / (top - bottom);
  return STATIONS.map(([x, z, u, v]) => ({ x: u + (x - u) * t, z: v + (z - v) * t }));
}

function hull({ body: g, paint }: Yard): void {
  const last = STATIONS.length - 1;
  const at = (i: number, j: number, s: number, end: number): V => {
    const [x, z, u, v] = STATIONS[i]!;
    const [y, t, rim] = LEVELS[j]!;
    if (j === 0) return [s * u * 0.72, y, end * v * 0.976];
    return [s * (u + (x - u) * t + rim), y, end * (v + (z - v) * t)];
  };
  const plate = (i: number, s: number, end: number) => {
    const run = i < last;
    const next = run ? i + 1 : i;
    const side = run ? s : -s;
    const normal: V = run ? [s, 0, 0] : [0, 0, end];
    for (const [j, color] of STRAKES.entries()) {
      face(j === 3 ? paint : g, at(i, j, s, end), at(next, j, side, end),
        at(next, j + 1, side, end), at(i, j + 1, s, end), normal, color, j === 3 ? tile('hull') : undefined);
    }
  };
  for (const end of SIGNS) {
    plate(last, 1, end);
    for (let i = 0; i < last; i++) {
      for (const s of SIGNS) plate(i, s, end);
      const [x0, z0] = STATIONS[i]!, [x1, z1] = STATIONS[i + 1]!;
      for (let k = -3; k < 3; k++) {
        const start = (j: number): V => [x0 * j / 3, DECK, end * z0];
        const finish = (j: number): V => [x1 * j / 3, DECK, end * z1];
        const shade = Math.abs(k + 0.5) > 1 ? 0.55 : 0.83;
        face(paint, start(k), finish(k), finish(k + 1), start(k + 1), [0, 1, 0], scaleRgb(WHITE, i < 4 ? shade : 1), tile('deck'));
      }
      face(g, at(i, 0, 1, end), at(i, 0, -1, end), at(i + 1, 0, -1, end), at(i + 1, 0, 1, end), [0, -1, 0], RUBBER);
    }
    for (let z = 1.4; z < 20; z += 2.7) box(g, 0, DECK + 0.006, end * z, 0.103, 0.012, 1.37, CREAM);
    for (const s of SIGNS) for (const z of [7.9, 13.75, 17.16]) {
      // Dark cylindrical fenders hang outside the rub rail on two rope tails.
      const x = s * (z > 17 ? 4.94 : 5.02);
      const h = z < 12 ? 0.96 : 1.07;
      prism(g, x, end * z, 0.13, 0.13, h - 0.54, h + 0.52, 9, RUBBER);
      prism(g, x, end * z, 0.14, 0.14, h + 0.38, h + 0.45, 9, CREAM);
      for (const d of SIGNS) {
        const post = end * z + d * 0.36;
        const tie = (z > 12 ? 4.68 : 4.78) * s;
        box(g, tie, 1.68, post, 0.11, 0.4, 0.11, DARK);
        box(g, tie, 1.88, post, 0.18, 0.07, 0.19, BRASS);
        bar(g, [x, h + 0.51, end * z], [tie, 1.87, post], 0.028, BRASS);
      }
    }
  }
}

// A cork float with four canvas straps, open through to the rail behind it.
function ring(g: GeoBuilder, x: number, y: number, z: number): void {
  const at = (i: number, k: number): V => {
    const t = TAU * i / 20, a = TAU * k / 6, r = 0.386 + 0.103 * Math.cos(a);
    return [x + 0.103 * Math.sin(a), y + r * Math.cos(t), z + r * Math.sin(t)];
  };
  for (let i = 0; i < 20; i++) for (let k = 0; k < 6; k++) {
    g.quad(...at(i, k), ...at(i + 1, k), ...at(i + 1, k + 1), ...at(i, k + 1),
      [0, 0, 1, 0, 1, 1, 0, 1], i % 5 === 2 ? CREAM : RED);
  }
}

// Both ends could be first into the ramp. Twin gate leaves, guide lines and
// the bare timber lanes are all visible right through the vehicle tunnel.
function landing(b: Yard, end: number): void {
  const { body: g, paint, lit } = b;
  const lip = 20.15 * end;
  for (const s of SIGNS) {
    const x = s * 3.16;
    box(g, x, 2.12, lip, 0.20, 1.3, 0.20, TEAL);
    box(g, x, 1.601, 16.58 * end, 0.19, 0.24, 6.95, GOLD);
    box(g, x / 2, 2.44, lip, 3.11, 0.31, 0.11, BRASS);
    box(g, x / 2, 1.83, lip, 3.11, 0.11, 0.11, RED);
    panel(paint, 'gate', x / 2, 2.44, lip + 0.061 * end, 0, end, 3.09, 0.278);
    for (const dx of [0.09, 1.56, 3.03]) box(g, s * dx, 2.09, lip, 0.1, 0.51, 0.08, RED);
    lantern(b, x, 2.89, lip, 0.107);

    rail(g, 4.68 * s, 14.14 * end, 4.68 * s, 17.96 * end, DECK);
    rail(g, 4.68 * s, 17.96 * end, 3.81 * s, 20.17 * end, DECK);
    ring(g, 4.84 * s, DECK + 0.57, 16.86 * end);
    // Twin mooring bitts and a lamp on each portal knee.
    box(g, 3.84 * s, 1.57, 18.9 * end, 0.65, 0.18, 1.45, DARK);
    for (const d of SIGNS) {
      const z = end * 18.9 + d * 0.38;
      prism(g, 3.84 * s, z, 0.154, 0.16, 1.63, 2.03, 8, RUBBER);
      prism(g, 3.84 * s, z, 0.21, 0.21, 2.01, 2.08, 8, BRASS);
    }
    box(g, 4.23 * s, 2.98, 14.03 * end, 0.29, 3, 0.32, TEAL);
    for (const d of SIGNS) {
      bar(g, [4.23 * s, 3.29, 14.03 * end], [4.23 * s, 4.56, 14.03 * end + d * 1.21], 0.138, CREAM);
    }
    bar(g, [4.15 * s, 3.37, 14.03 * end], [3 * s, 4.46, 14.03 * end], 0.135, CREAM);
    lantern(b, 4.27 * s, 3.40, 14.34 * end, 0.127);
  }
  box(g, 0, 4.26, 14.03 * end, 8.6, 0.54, 0.30, DARK);
  box(g, 0, 4.53, 15.13 * end, 5.3, 0.76, 0.16, TEAL);
  panel(lit, 'name', 0, 4.53, 15.23 * end, 0, end, 5.19, 0.674);
}

function porthole(b: Yard, x: number, y: number, z: number, side: number, r: number): void {
  // A brass collar stands a little proud of the lens.
  const at = (i: number, t: number, offset: number): V => [
    x + side * offset, y + Math.cos(TAU * i / 14) * r * t, z + Math.sin(TAU * i / 14) * r * t,
  ];
  const normal: V = [side, 0, 0];
  for (let i = 0; i < 14; i++) {
    face(b.body, at(i, 1, 0), at(i + 1, 1, 0), at(i + 1, 0.78, 0.061), at(i, 0.78, 0.061), normal, GOLD);
    face(b.body, at(i, 0.78, 0.061), at(i + 1, 0.78, 0.061), at(i + 1, 0.67, 0.02), at(i, 0.67, 0.02), normal, DARK);
  }
  panel(b.lit, 'lamp', x + side * 0.016, y, z, side, 0, r * 1.38, r * 1.38, [0.83, 0.32, 0.067]);
}

// Weathered boards running the length of the promenade. The strip under
// the overhang picks up a little amber from the saloon windows.
function promenade(b: Yard): void {
  const { body: g, paint } = b;
  g.box(-4.93, 4.87, -15.04, 4.93, WALK, 15.04, { color: WOOD, top: false, uv: { kind: 'unit' } });
  for (let i = -3; i < 3; i++) for (let j = -5; j < 5; j++) {
    if (Math.abs(i + 0.5) < 2 && Math.abs(j + 0.5) < 3) continue;
    const x = i * 4.93 / 3, z = j * 15.04 / 5;
    const right = (i + 1) * 4.93 / 3, far = (j + 1) * 15.04 / 5;
    face(paint, [x, WALK, z], [x, WALK, far], [right, WALK, far], [right, WALK, z], [0, 1, 0],
      Math.abs(j + 0.5) > 4 ? WHITE : [0.85, 0.73, 0.62], tile('deck'));
  }
  for (const s of SIGNS) for (const end of SIGNS) {
    const x = s * 3.91, z = end * 14.68;
    prism(g, x, z, 0.121, 0.072, WALK, 6.39, 8, TEAL);
    prism(g, x, z, 0.145, 0.128, 5.76, 5.91, 8, BRASS);
    lantern(b, x, 6.61, z, 0.185);
    prism(g, x, z, 0.34, 0.10, 6.85, 7.04, 10, TEAL);
    prism(g, x, z, 0.064, 0, 7.04, 7.21, 8, GOLD);
    // A short foot ladder on the end bulkhead, to the bridge wings above.
    const side = s * 3.19;
    for (const d of SIGNS) {
      const u = side + 0.22 * d;
      bar(g, [u, WALK, 10.06 * end], [u, 8.23, 10.06 * end], 0.043, TEAL);
      bar(g, [u, 8.2, 10.06 * end], [u, 8.2, 9.76 * end], 0.043, TEAL);
    }
    for (let j = 0; j < 8; j++) {
      const y = 5.16 + j * 0.29;
      bar(g, [side - 0.22, y, 10.06 * end], [side + 0.22, y, 10.06 * end], 0.04, BRASS);
    }
  }
}

function saloons(b: Yard): void {
  const { body: g, paint, lit } = b;
  // The underside of the bridge deck, with recessed yellow work lights.
  box(g, 0, 4.54, 0, 9.91, 0.22, 30.04, DARK);
  box(g, 0, 4.76, 0, 10.02, 0.22, 30.18, CREAM);
  promenade(b);
  for (let z = -12; z <= 12; z += 4) {
    box(g, 0, 4.33, z, 6.57, 0.22, 0.23, TEAL);
    for (const x of [-1.85, 1.85]) {
      box(g, x, 4.18, z, 0.55, 0.12, 0.32, BRASS);
      face(lit, [x - 0.22, 4.11, z - 0.12], [x + 0.22, 4.11, z - 0.12],
        [x + 0.22, 4.11, z + 0.12], [x - 0.22, 4.11, z + 0.12], [0, -1, 0], AMBER, tile('lamp'));
    }
  }
  box(g, 0, 6.01, 0, 6.90, 2.16, 18.94, CREAM);
  box(g, 0, 5.23, 0, 6.96, 0.59, 19.00, TEAL);
  box(g, 0, 7.13, 0, 7.36, 0.22, 19.88, DARK);
  box(g, 0, 7.26, 0, 7.43, 0.11, 19.95, GOLD);
  box(g, 0, 7.365, 0, 7.36, 0.11, 19.88, TEAL);

  for (const s of SIGNS) {
    // Seven wide bays on the original sailing badge. The two outside cabins
    // sit on either side of the vehicle lanes with a reading room above.
    box(g, 3.95 * s, 2.97, 0, 1.37, 2.98, 25.28, DARK);
    // Rub boards and grab rails along the sides of the vehicle deck.
    for (let k = -3; k <= 3; k++) {
      const z = k * 3.6;
      panel(paint, 'siding', 3.25 * s, 3.35, z, -s, 0, 3.60, 1.61, [0.64, 0.51, 0.4]);
      box(g, 3.23 * s, 2.96, z, 0.22, 2.94, 0.19, TEAL);
      lantern(b, 3.129 * s, 3.84, z, 0.09);
    }
    box(g, 3.19 * s, 1.92, 0, 0.15, 0.24, 25.19, WOOD);
    bar(g, [3.09 * s, 2.66, -12.55], [3.09 * s, 2.66, 12.55], 0.059, GOLD);
    box(g, 4.564 * s, 2.74, 0, 0.26, 0.11, 25.46, GOLD);
    box(g, 4.548 * s, 4.27, 0, 0.20, 0.19, 25.35, WOOD);
    box(g, 4.613 * s, 1.60, 0, 0.22, 0.16, 25.32, DARK);
    box(g, 4.68 * s, 2.11, 0, 0.19, 1.16, 10.16, BRASS);
    panel(lit, 'name', 4.79 * s, 2.11, 0, s, 0, 10.02, 1.105, [1.63, 1.42, 1.15]);

    const glass = ['reading', 'cabin', 'blind', 'cabin', 'reading', 'blind', 'reading', 'cabin'] as const;
    const shade = [0.96, 1.22, 0.57, 1.09, 0.76, 0.9, 1.13, 0.75];
    for (let i = -3; i <= 3; i++) {
      const z = i * 3.56;
      panel(paint, 'siding', 4.65 * s, 3.49, z, s, 0, 3.56, 1.42);
      box(g, 4.649 * s, 3.485, z, 0.17, 1.22, 2.74, WOOD);
      panel(lit, glass[3 + i * s]!, 4.749 * s, 3.49, z, s, 0, 2.57, 1.063, scaleRgb([2.1, 1.48, 0.86], shade[3 + i * s]!));
      box(g, 4.78 * s, 2.9, z, 0.14, 0.075, 2.85, CREAM);
    }
    for (let i = 0; i < 8; i++) {
      const z = (i - 3.5) * 3.56;
      box(g, 4.718 * s, 3.57, z, 0.14, 1.6, 0.23, CREAM);
      bar(g, [4.71 * s, 3.97, z], [4.95 * s, 4.51, z], 0.14, TEAL);
      const upper = (i - 3.5) * 2.245;
      panel(paint, 'siding', 3.47 * s, 6.30, upper, s, 0, 2.245, 1.58);
      box(g, 3.494 * s, 6.29, upper, 0.13, 1.29, 1.97, DARK);
      const index = s > 0 ? 7 - i : i;
      panel(lit, glass[index]!, 3.573 * s, 6.29, upper, s, 0, 1.79, 1.09, scaleRgb([1.32, 1.08, 0.82], shade[index]!));
    }
    box(g, 3.516 * s, 5.61, 0, 0.22, 0.12, 18.53, WOOD);
    box(g, 3.471 * s, 6.98, 0, 0.37, 0.085, 18.63, BRASS);
    for (const end of SIGNS) {
      for (let i = 0; i < 4; i++) {
        const x = 4.641 * s, z = (6.02 + i * 1.89) * end;
        panel(paint, 'hull', x, 2.14, z, s, 0, 1.89, 0.97, [0.91, 1.23, 1.25]);
      }
    }
    for (const z of [-11.02, -8.68, -6.34, 6.34, 8.68, 11.02]) porthole(b, 4.643 * s, 2.14, z, s, 0.25);
    rail(g, 4.82 * s, -14.83, 4.82 * s, 14.83, WALK);
    rail(g, -4.82, 14.83 * s, 4.82, 14.83 * s, WALK);
    for (const end of SIGNS) {
      ring(g, 4.968 * s, WALK + 0.61, 11.85 * end);
      // The mahogany entrance at the end of each vehicle-deck cabin.
      box(g, 3.93 * s, 2.61, 12.68 * end, 1.02, 2.26, 0.11, WOOD);
      panel(lit, 'reading', 3.93 * s, 3.03, 12.75 * end, 0, end, 0.82, 1.15);
      box(g, 4.24 * s, 2.45, 12.77 * end, 0.18, 0.06, 0.1, GOLD);
      // A bench on each open foredeck faces out across the Sound.
      const seat = 1.82 * s;
      for (const x of [seat - 0.97, seat + 0.97]) {
        box(g, x, 5.19, 10.40 * end, 0.11, 0.48, 0.45, DARK);
        box(g, x, 5.52, 10.17 * end, 0.09, 0.83, 0.105, DARK);
      }
      box(g, seat, 5.42, 10.40 * end, 2.31, 0.08, 0.62, WOOD);
      for (const y of [5.64, 5.85]) box(g, seat, y, 10.19 * end, 2.31, 0.157, 0.08, BRASS);
      box(g, seat, 6.29, 9.50 * end, 2.15, 1.26, 0.12, WOOD);
      panel(lit, 'cabin', seat, 6.29, 9.58 * end, 0, end, 1.95, 1.095);
    }
    box(g, 0, 6.02, 9.56 * s, 1.24, 2.18, 0.16, WOOD);
    panel(lit, 'reading', 0, 6.28, 9.66 * s, 0, s, 1.03, 1.23);
    lantern(b, 0.95, 6.88, 9.64 * s, 0.109);
  }
}

// Clipped corners give both masters a view along the ship's side. Rings are
// walked in the same direction as the curved glass, including on the stern.
function corners(x: number, z: number, cut: number): number[][] {
  return [[cut - x, z], [x - cut, z], [x, z - cut], [x, cut - z],
    [x - cut, -z], [cut - x, -z], [-x, cut - z], [-x, z - cut]];
}

function band(g: GeoBuilder, z: number, x: number, length: number, cut: number, y0: number, y1: number, color: RGB, cap = false): void {
  const points = corners(x, length, cut);
  for (let i = 0; i < points.length; i++) {
    const [u, v] = points[i]!, [a, b] = points[(i + 1) % points.length]!;
    g.wall(u, v + z, a, b + z, y0, y1, { kind: 'unit' }, color);
    if (cap) {
      g.tri(0, y1, z, u, y1, v + z, a, y1, b + z, [0, 0, 0, 1, 1, 1], color);
      g.tri(0, y0, z, a, y0, b + z, u, y0, v + z, [0, 0, 0, 1, 1, 1], color);
    }
  }
}

function wheelhouse(b: Yard, end: number): void {
  const { body: g, lit } = b;
  const z = end * 7.49;
  band(g, z, 2.37, 2.09, 0.67, ROOF, 7.91, TEAL);
  band(g, z, 2.35, 2.07, 0.67, 7.91, 8.31, CREAM);
  band(g, z, 2.44, 2.16, 0.72, 8.31, 8.43, WOOD, true);
  band(g, z, 2.35, 2.07, 0.67, 8.43, 9.56, DARK);
  const frame = corners(2.35, 2.07, 0.67);
  for (let i = 0; i < frame.length; i++) {
    const [u, v] = frame[i]!, [a, d] = frame[(i + 1) % frame.length]!;
    const w = Math.hypot(a - u, d - v);
    const nx = (v - d) / w, nz = (a - u) / w;
    const n = i % 2 ? 1 : 3;
    for (let j = 0; j < n; j++) {
      const t = (j + 0.5) / n;
      const x = u + t * (a - u) + nx * 0.025, p = z + v + t * (d - v) + nz * 0.025;
      const pane = j === 1 ? 'bridge' : (j === 2 || i % 2 ? 'sky' : 'aft');
      const reflection = 0.83 + 0.32 * Math.sin((i + j * 0.21) * TAU / 8);
      panel(lit, pane, x, 8.99, p, nx, nz, w / n - 0.092, 1, scaleRgb([1.16, 1.04, 1.03], reflection));
    }
    box(g, u, 8.985, v + z, 0.11, 1.12, 0.11, CREAM);
  }
  band(g, z, 2.65, 2.36, 0.82, 9.55, 9.67, DARK, true);
  band(g, z, 2.62, 2.33, 0.82, 9.67, 9.84, CREAM);
  band(g, z, 2.67, 2.38, 0.82, 9.84, 9.965, TEAL, true);
  rail(g, -2.97, 9.75 * end, 2.97, 9.75 * end, ROOF);
  for (const s of SIGNS) {
    rail(g, 3.42 * s, 3.15 * end, 3.42 * s, 9.75 * end, ROOF);
    bar(g, [s * 2, 9.965, z], [s * 2, 10.32, z], 0.085, BRASS);
    // +X is port when running towards +Z. The other wheelhouse shows white aft.
    const signal: RGB = end < 0 ? [2.2, 1.75, 1.09] : s > 0 ? [10, 0.025, 0.005] : [0.018, 4.7, 1.36];
    lantern(b, s * 2, 10.38, z, 0.16, signal);
  }
}

// The clinker boats, hung on their own pairs of bent davits. Ochre canvas
// stretches across the thwarts, rising towards the ridge rope and the stems.
function tender(g: GeoBuilder, s: number): void {
  const shape = [[-2.58, 0.08, 0.35], [-2.08, 0.56, 0.13], [-1.21, 0.76, 0.03], [0, 0.8, 0],
    [1.21, 0.76, 0.03], [2.08, 0.56, 0.13], [2.58, 0.08, 0.35]];
  const timber: [number, number, RGB][] = [
    [0, 0, DARK], [0.77, 0.22, DARK], [0.96, 0.51, CREAM],
    [1, 0.63, RED], [1, 0.70, WOOD], [0, 0.88, GOLD],
  ];
  const x = s * 3.08;
  const at = (i: number, j: number, d: number): V => {
    const [z, w, t] = shape[i]!, [width, height] = timber[j]!;
    return [x + w * width * d, 7.74 + height + t, z];
  };
  for (let i = 1; i < shape.length; i++) for (let j = 1; j < timber.length; j++) for (const d of SIGNS) {
    face(g, at(i - 1, j - 1, d), at(i, j - 1, d), at(i, j, d), at(i - 1, j, d), [d, 0, 0], timber[j]![2]);
  }
  for (const end of SIGNS) {
    const z = end * 1.65, head: V = [x, 9.76, z];
    bar(g, [1.88 * s, ROOF, z], [1.88 * s, 9.26, z], 0.122, CREAM, 6);
    bar(g, [1.88 * s, 9.19, z], [s * 2.49, 9.76, z], 0.122, CREAM, 6);
    bar(g, [s * 2.43, 9.76, z], head, 0.122, CREAM, 6);
    box(g, x, 9.63, z, 0.17, 0.28, 0.24, BRASS);
    for (const d of SIGNS) {
      bar(g, [x, 9.51, z], [x + d * 0.72, 8.45, z], 0.036, RUBBER);
      bar(g, [x + d * 0.72, 8.45, z], [x + d * 0.6, 8.1, z], 0.046, RUBBER);
      bar(g, [x + d * 0.6, 8.1, z], [x, 7.79, z], 0.046, RUBBER);
    }
  }
}

function funnel(b: Yard): void {
  const { body: g } = b;
  // Broad and flat-sided, with a lip turned out over the two black exhausts.
  band(g, 0, 1.35, 2.03, 0.59, ROOF, 8.0, DARK, true);
  band(g, 0, 1.17, 1.84, 0.53, 8, 8.65, RED, true);
  band(g, 0, 1.17, 1.84, 0.53, 8.65, 8.76, CREAM);
  band(g, 0, 1.17, 1.84, 0.53, 8.76, 11.48, GOLD);
  band(g, 0, 1.17, 1.84, 0.53, 11.48, 11.62, CREAM);
  band(g, 0, 1.17, 1.84, 0.53, 11.62, 12.04, RED);
  band(g, 0, 1.27, 1.94, 0.63, 12.04, 12.34, RUBBER, true);
  for (const s of SIGNS) {
    prism(g, 0, 0.88 * s, 0.72, 0.71, 12.34, 12.56, 14, DARK);
    prism(g, 0, 0.88 * s, 0.63, 0.61, 12.56, 12.57, 14, [0.004, 0.002, 0.002]);
    panel(b.lit, 'crest', 1.19 * s, 10.18, 0, s, 0, 2.32, 1.95, [0.98, 0.84, 0.65]);
    // Intake cowls, their red throats facing opposite ways.
    const z = 2.72 * s;
    prism(g, 0, z, 0.31, 0.29, ROOF, 8.59, 12, TEAL);
    bar(g, [0, 8.48, z], [0, 8.81, z + s * 0.33], 0.31, CREAM, 12);
    for (let i = 0; i < 14; i++) {
      const rim = (j: number, offset: number, r: number): V =>
        [r * Math.cos(TAU * j / 14), 8.84 + r * Math.sin(TAU * j / 14), z + s * offset];
      const t = TAU * (i + 0.5) / 14;
      face(g, rim(i, 0.18, 0.28), rim(i + 1, 0.18, 0.28), rim(i + 1, 0.95, 0.47), rim(i, 0.95, 0.47),
        [Math.cos(t), Math.sin(t), 0], CREAM);
      face(g, rim(i, 0.95, 0.47), rim(i + 1, 0.95, 0.47), rim(i + 1, 0.45, 0.19), rim(i, 0.45, 0.19), [0, 0, s], RED);
    }
    box(g, 0, 8.84, z + 0.39 * s, 0.43, 0.43, 0.14, RUBBER);
  }
}

function rig(b: Yard, end: number): void {
  const { body: g } = b;
  const z = end * MAST_Z, h = end > 0 ? 14.12 : AFT_HEIGHT;
  prism(g, 0, z, 0.26, 0.18, 9.96, 10.49, 8, DARK);
  prism(g, 0, z, 0.127, 0.07, 10.49, h - 0.12, 8, BRASS);
  bar(g, [-1.62, h - 1.4, z], [1.62, h - 1.4, z], 0.084, CREAM);
  lantern(b, 0, h, z, 0.131, [6.1, 5.6, 4.2]);
  for (const s of SIGNS) {
    const head: V = [0, h - 0.34, z];
    bar(g, head, [2 * s, 9.96, z + end * 1.66], 0.028, RUBBER);
    bar(g, head, [1.53 * s, h - 1.4, z], 0.037, DARK);
    bar(g, [1.53 * s, h - 1.4, z], [s * 2.15, 9.96, z - end * 0.68], 0.024, RUBBER);
    bar(g, [s * 2.11, 9.95, z + end * 1.07], [s * 4.56, WALK, 14.23 * end], 0.03, RUBBER);
    // A pair of air horns, the longer trumpet carrying the lower note.
    const x = s * 0.31, length = s > 0 ? 0.83 : 1.07;
    box(g, x, 10.16, z + end * 1.45, 0.165, 0.39, 0.145, DARK);
    const lip = (i: number, t: number, r: number): V =>
      [x + Math.cos(TAU * i / 10) * r, 10.28 + Math.sin(TAU * i / 10) * r, z + end * (1.28 + t * length)];
    for (let i = 0; i < 10; i++) {
      const a = TAU * (i + 0.5) / 10;
      face(g, lip(i, 0, 0.067), lip(i + 1, 0, 0.067), lip(i + 1, 1, 0.208), lip(i, 1, 0.208), [Math.cos(a), Math.sin(a), 0], GOLD);
      face(g, lip(i, 1, 0.208), lip(i + 1, 1, 0.208), lip(i + 1, 0.91, 0.156), lip(i, 0.91, 0.156), [0, 0, end], BRASS);
    }
    box(g, x, 10.28, z + end * (1.28 + length * 0.86), 0.308, 0.308, 0.07, RUBBER);
  }
}

const lengthOf = (row: number) => row === 1 || row === 2 ? 1.85 : 2.58;
const hoist = (row: number) => AFT_HEIGHT - 0.42 - row / 3;

/** The line's swallowtail is the last piece in the hull batch. Integrate the
 * bend along the seams so the cloth never stretches or slides up the mast. */
export function streamPennant(g: THREE.BufferGeometry, time: number, speed: number): void {
  const p = g.getAttribute('position') as THREE.BufferAttribute;
  const n = g.getAttribute('normal') as THREE.BufferAttribute;
  const count = 3 * 2 * 2 * CLOTH; // stripes, faces, seams, samples
  const first = p.count - count;
  const wind = 0.13 * Math.sin(time * 0.93) + 0.07;
  const phase = time * 7.8 + 0.55 * Math.sin(time * 1.5);
  for (let row = 0; row < 4; row++) {
    const step = lengthOf(row) / (CLOTH - 1);
    let x = 0, y = hoist(row), z = -MAST_Z;
    for (let i = 0; i < CLOTH; i++) {
      const d = i * step;
      const wave = d * 2.83 - phase;
      const turn = wind + (0.28 + 0.07 * d) * Math.sin(wave) + 0.085 * Math.sin(2.3 * wave + time);
      const lift = -0.42 / speed + 0.16 * Math.sin(d * 2.54 - time * 5.8);
      const u = Math.sin(turn), v = Math.cos(turn);
      if (i) {
        x += u * Math.cos(lift) * step;
        y += Math.sin(lift) * step;
        z -= v * Math.cos(lift) * step;
      }
      // Adjacent stripes share a seam, each drawn on both faces (GeoBuilder.cloth).
      for (let j = Math.max(0, row - 1); j <= Math.min(row, 2); j++) {
        const at = first + (3 * j + row) * CLOTH + i;
        p.setXYZ(at, x, y, z);
        p.setXYZ(at + 2 * CLOTH, x, y, z);
        n.setXYZ(at, v, 0, u);
        n.setXYZ(at + 2 * CLOTH, -v, 0, -u);
      }
    }
  }
  for (const attr of [p, n]) {
    attr.clearUpdateRanges();
    attr.addUpdateRange(first * 3, count * 3);
    attr.needsUpdate = true;
  }
}

export function buildJuniper(): THREE.Group {
  const b = { body: new GeoBuilder(true), paint: new GeoBuilder(true), lit: new GeoBuilder(true) };
  hull(b);
  saloons(b);
  funnel(b);
  for (const s of SIGNS) {
    landing(b, s);
    wheelhouse(b, s);
    tender(b.body, s);
    rig(b, s);
  }
  const row = (j: number) => Array.from({ length: CLOTH }, (_, i): V =>
    [0, hoist(j), -MAST_Z - lengthOf(j) * i / (CLOTH - 1)]);
  for (let j = 0; j < 3; j++) b.body.cloth([row(j), row(j + 1)], j === 1 ? CREAM : RED);
  const map = juniperPaint();
  const ship = new THREE.Group();
  const steel = new THREE.MeshStandardMaterial({ vertexColors: true, metalness: 0.08, roughness: 0.61 });
  const boards = new THREE.MeshStandardMaterial({ map, vertexColors: true, roughness: 0.76 });
  const lights = new THREE.MeshBasicMaterial({ map, vertexColors: true });
  for (const [name, material] of [['body', steel], ['paint', boards], ['lit', lights]] as const) {
    const mesh = new THREE.Mesh(b[name].build(), material);
    if (name === 'body') streamPennant(mesh.geometry, 0, 4);
    mesh.name = 'juniper-' + name;
    ship.add(mesh);
  }
  return ship;
}
