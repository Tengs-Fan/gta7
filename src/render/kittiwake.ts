// MV Kittiwake, a double-ended, high-speed passenger catamaran. The
// wheelhouse sits amidships between the two open observation balconies.
import { FERRY_DECK } from '../world/coastalFerry';
import { bar } from './city/promenade';
import { prism } from './city/rooftops';
import { boxC, face, tri, type V } from './country/parts';
import { GeoBuilder, scaleRgb, type RGB } from './geo';
import { panel, printUv } from './soundlinePaint';

export const NAVY: RGB = [0.009, 0.036, 0.071];
export const AQUA: RGB = [0.018, 0.52, 0.59];
export const GOLD: RGB = [1, 0.42, 0.031];
export const WHITE: RGB = [0.89, 0.88, 0.76];
export const DARK: RGB = [0.015, 0.019, 0.024];
export const TIMBER: RGB = [0.34, 0.137, 0.05];
export const GLOW: RGB = [2.7, 1.5, 0.55];
const RED: RGB = [0.88, 0.06, 0.019];
const ALLOY: RGB = [0.34, 0.39, 0.415];
const TURQUOISE: RGB = [0.006, 0.21, 0.26];
const GLASS: RGB = [0.032, 0.081, 0.103];
const ENDS = [-1, 1] as const;
const TOP = 4.18;
export const PONTOON = 2.73;

export class Yard {
  readonly steel = new GeoBuilder(true);
  readonly paint = new GeoBuilder(true);
  readonly light = new GeoBuilder(true);
}

export function box(g: GeoBuilder, x: number, y: number, z: number, w: number, h: number, d: number, color: RGB): void {
  boxC(g, x - w / 2, y - h / 2, z - d / 2, x + w / 2, y + h / 2, z + d / 2, color, true);
}

/** A band around a chamfered outline. The two sizes also set the rake
 * of the windows and the tumblehome of the deck-edge rubbing strake. */
function band(g: GeoBuilder, hw: number, hl: number, cut: number, y0: number, y1: number, c: RGB, flare = 0, cap = false): void {
  for (const s of ENDS) for (const d of ENDS) {
    const x = s * hw, z = d * hl;
    const a: V[] = [[x, y0, 0], [x, y0, z - d * cut], [x - s * cut, y0, z], [0, y0, z]];
    const b: V[] = a.map(([u,, v]) => [u && u + s * flare, y1, v && v + d * flare]);
    for (let i = 0; i < 3; i++) {
      face(g, a[i]!, a[i + 1]!, b[i + 1]!, b[i]!, [s, 0, d], c);
      if (cap) {
        tri(g, b[i]!, b[i + 1]!, [0, y1, 0], [0, 1, 0], c);
        tri(g, a[i]!, a[i + 1]!, [0, y0, 0], [0, -1, 0], scaleRgb(c, 0.62));
      }
    }
  }
}

function keels(g: GeoBuilder): void {
  // At speed the narrow immersed stems part the water first. The flare
  // above the boot stripe carries out to the full 8 m boarding width.
  const stations = [[0, 1.14], [6.94, 1.12], [9.18, 0.92], [10.8, 0.53], [11.91, 0.06]] as const;
  const chine = [[-1.2, 0.54, 0.91], [-0.19, 0.84, 0.968], [0.16, 0.95, 0.984],
    [0.28, 1, 0.994], [0.87, 1.09, 1]] as const;
  const stripes = [DARK, RED, AQUA, NAVY];
  for (const s of ENDS) for (const end of ENDS) {
    const at = (i: number, j: number, side: number): V => {
      const [z, w] = stations[i]!, [h, beam, length] = chine[j]!;
      return [PONTOON * s + w * beam * side, h, end * z * length];
    };
    for (const [j, c] of stripes.entries()) {
      for (const side of ENDS) for (let i = 0; i < stations.length - 1; i++) {
        face(g, at(i, j, side), at(i + 1, j, side), at(i + 1, j + 1, side), at(i, j + 1, side), [side, 0, 0], c);
      }
      const i = stations.length - 1;
      face(g, at(i, j, 1), at(i, j, -1), at(i, j + 1, -1), at(i, j + 1, 1), [0, 0, end], c);
    }
  }
  band(g, 3.96, 11.91, 1.02, 0.86, 1.03, DARK, 0.04, true);
  band(g, 3.98, 11.93, 1.02, 1.03, 1.11, GOLD);
  band(g, 3.97, 11.92, 1.02, 1.11, FERRY_DECK, NAVY, -0.025, true);
}

export function rail(g: GeoBuilder, x: number, z: number, X: number, Z: number, y: number, timber = false): void {
  const steps = Math.ceil(Math.hypot(X - x, Z - z) / 1.46);
  for (let i = 0; i <= steps; i++) {
    const u = x + (X - x) * i / steps, v = z + (Z - z) * i / steps;
    bar(g, [u, y, v], [u, y + 1.017, v], 0.036, timber ? NAVY : WHITE);
  }
  for (const h of [0.35, 0.69, 1.02]) {
    bar(g, [x, y + h, z], [X, y + h, Z], h === 1.02 ? 0.047 : 0.02, h === 1.02 ? TIMBER : ALLOY, 6);
  }
}

function lifering(g: GeoBuilder, s: number, z: number): void {
  const at = (i: number): V => [3.91 * s, 1.91 + 0.302 * Math.sin(i * Math.PI / 8), z + 0.302 * Math.cos(i * Math.PI / 8)];
  for (let i = 0; i < 16; i++) bar(g, at(i), at(i + 1), 0.072, i % 4 ? RED : WHITE, 6);
}

function decks({ steel: g, paint, light }: Yard): void {
  for (const end of ENDS) {
    // Nonslip timber underfoot on both levels, between the painted margins.
    for (const top of [false, true]) {
      const y = top ? TOP : FERRY_DECK;
      const a = top ? 4.11 : 6.97, b = top ? 6.46 : 11.58;
      for (let i = 0; i < (top ? 1 : 2); i++) {
        const z = end * (a + i * (b - a) / 2), Z = top ? end * b : z + end * (b - a) / 2;
        const v = y + 0.006;
        face(paint, [-2.89, v, z], [2.89, v, z], [2.89, v, Z], [-2.89, v, Z], [0, 1, 0], WHITE, printUv('planks'));
      }
      const W = top ? 3.09 : 3.82, front = top ? 6.69 : 11.79;
      const edge = W - (top ? 0.72 : 0.94);
      rail(g, -edge, end * front, edge, end * front, y);
      for (const s of ENDS) {
        const x = s * W, z = end * (front - W + edge);
        rail(g, x, z, edge * s, end * front, y);
        rail(g, x, end * (top ? 0.02 : 1.14), x, z, y);
        box(g, s * (edge - 0.09), y + 0.03, end * (front - 0.78), 0.11, 0.052, 1.42, GOLD);
      }
    }
    box(g, 0, 1.63, end * 11.75, 3.7, 0.54, 0.135, NAVY);
    panel(paint, 'name', 0, 1.64, end * 11.825, 0, end, 3.54, 0.36);
    panel(paint, 'name', 0, 1.64, end * 11.675, 0, -end, 3.54, 0.36);
    for (const s of ENDS) {
      // Double bitts and white caps along the bow. A working lamp under each top rail.
      const x = s * 3.32;
      box(g, x, 1.37, end * 9.73, 0.41, 0.10, 1.07, ALLOY);
      for (const t of [-1, 1]) {
        const z = end * 9.73 + t * 0.27;
        prism(g, x, z, 0.132, 0.113, 1.415, 1.72, 8, DARK);
        prism(g, x, z, 0.164, 0.164, 1.72, 1.78, 8, ALLOY);
      }
      box(g, s * 2.22, 2.17, end * 11.75, 0.27, 0.18, 0.16, NAVY);
      box(light, s * 2.22, 2.17, end * 11.85, 0.192, 0.094, 0.046, GLOW);
      lifering(g, s, end * 7.14);
      // Upright cylindrical fenders on the boarding section.
      for (const d of [1.41, 5.95]) {
        prism(g, s * 3.89, end * d, 0.163, 0.163, 0.28, 1.45, 8, DARK);
        prism(g, s * 3.89, end * d, 0.162, 0.078, 1.45, 1.53, 8, ALLOY);
      }
    }
  }
  for (const s of ENDS) {
    box(g, 3.75 * s, 1.338, 0, 0.27, 0.036, 2.44, GOLD);
    box(g, 3.82 * s, 1.84, 0, 0.06, 0.94, 2.22, NAVY);
    panel(paint, 'bird', 3.86 * s, 1.84, 0, s, 0, 1.39, 0.86);
    box(g, 3.82 * s, 2.34, 0, 0.085, 0.064, 2.26, GOLD);
  }
}

function house({ steel: g, paint, light }: Yard): void {
  band(g, 2.78, 6.91, 0.92, FERRY_DECK, 1.96, TURQUOISE);
  band(g, 2.79, 6.92, 0.92, 1.96, 2.09, AQUA);
  band(g, 2.76, 6.89, 0.92, 2.09, 3.42, GLASS);
  band(g, 2.79, 6.92, 0.92, 3.42, 3.86, WHITE, 0.12);
  band(g, 3.21, 6.84, 0.76, 3.86, TOP, WHITE, 0, true);
  band(g, 3.22, 6.85, 0.76, 3.92, 3.99, AQUA);
  // The wheelhouse windows rake out from the sill, under a projecting brow.
  band(g, 2.12, 3.89, 0.77, TOP, 4.84, WHITE);
  band(g, 2.12, 3.89, 0.77, 4.84, 6.02, GLASS, 0.16);
  band(g, 2.5, 4.26, 0.86, 6.02, 6.11, NAVY, 0, true);
  band(g, 2.45, 4.21, 0.86, 6.11, 6.31, AQUA, -0.15, true);
  for (const s of ENDS) {
    box(g, 3.239 * s, 3.83, 0, 0.088, 0.734, 7.3, NAVY);
    panel(paint, 'fleet', 3.293 * s, 3.83, 0, s, 0, 7.24, 0.72);
    // Door, window and glazed opening for the gangway.
    box(g, 2.83 * s, 2.48, 0, 0.17, 2.32, 1.86, WHITE);
    for (const end of ENDS) {
      panel(paint, end === s ? 'cabin' : 'passengers', 2.773 * s, 2.735, end * 3.45, s, 0, 4.81, 1.29);
      box(g, 2.93 * s, 2.84, 0.448 * end, 0.04, 1.1, 0.71, GLASS);
      box(g, 2.93 * s, 2.38, 0.03 * end, 0.04, 2.1, 0.047, DARK);
      box(g, 2.96 * s, 2.24, 0.175 * end, 0.05, 0.042, 0.14, ALLOY);
      box(g, 2.97 * s, 3.04, end * 5.85, 0.172, 1.63, 0.12, WHITE);
      // Short knee braces under each projecting sun deck.
      bar(g, [s * 2.78, 1.62, end * 5.85], [s * 3.17, 3.9, end * 5.85], 0.119, WHITE);
      bar(g, [s * 2.78, 3.39, end * 4.43], [s * 3.13, 3.87, end * 4.43], 0.061, WHITE);
      box(light, 2.95 * s, 3.77, end * 3.35, 0.097, 0.053, 2.32, GLOW);
      // Aft and forward doors on the saloon centreline.
      box(g, 0.91 * s, 2.44, end * 6.932, 0.083, 2.24, 0.119, WHITE);
      box(g, 1.4 * s, 2.69, end * 6.9, 0.782, 1.21, 0.036, NAVY);
      box(g, s * 0.407, 2.44, end * 6.95, 0.793, 2.2, 0.082, WHITE);
      box(g, s * 0.407, 1.511, end * 6.996, 0.751, 0.31, 0.026, ALLOY);
      box(g, s * 0.427, 2.79, end * 7.008, 0.587, 1.22, 0.062, DARK);
      panel(paint, 'door', s * 0.427, 2.79, end * 7.043, 0, end, 0.539, 1.161);
      bar(g, [s * 0.094, 2.08, end * 7.067], [s * 0.094, 2.52, end * 7.067], 0.023, ALLOY, 6);
      for (const y of [2.096, 2.5]) bar(g, [s * 0.094, y, end * 6.99], [s * 0.094, y, end * 7.067], 0.024, ALLOY);
      // Bridge mullions and two panes either side of the wheel.
      bar(g, [s * 1.316, 4.84, end * 3.89], [s * 1.51, 6.02, end * 4.05], 0.071, WHITE);
      bar(g, [s * 2.12, 4.84, end * 3.14], [s * 2.28, 6.02, end * 3.3], 0.059, WHITE);
      const z0 = end * 3.124, z1 = end * 0.025;
      face(paint, [s * 2.14, 4.87, z0], [s * 2.14, 4.87, z1], [s * 2.29, 5.99, z1], [s * 2.29, 5.99, z0],
        [s, 0, 0], WHITE, printUv(end === s ? 'pilot' : 'glass'));
    }
    box(g, 0, 3.604, 6.98 * s, 1.946, 0.15, 0.189, NAVY);
    box(light, 0, 3.527, 7.031 * s, 1.184, 0.021, 0.062, GLOW);
    panel(paint, 'name', 0, 4.536, 3.904 * s, 0, s, 3.16, 0.342);
    face(paint, [-1.29 * s, 4.86, s * 3.91], [1.29 * s, 4.86, s * 3.91], [1.41 * s, 6.01, s * 4.073],
      [-1.41 * s, 6.01, s * 4.073], [0, 0, s], WHITE, printUv('pilot'));
    box(g, s * 2.302, 5.5, 0, 0.23, 1.52, 0.93, NAVY);
    panel(paint, 'bird', s * 2.43, 5.52, 0, s, 0, 0.92, 0.57);
  }
}

function rig({ steel: g, light }: Yard): void {
  // Paired air intakes with a stack of horizontal louvers.
  for (const s of ENDS) {
    const x = s * 1.73;
    box(g, x, 6.76, 0, 0.86, 1.06, 1.52, NAVY);
    box(g, x, 7.22, 0, 0.91, 0.14, 1.61, GOLD);
    box(g, x, 7.38, 0, 0.79, 0.18, 1.45, DARK);
    for (let j = 0; j < 5; j++) box(g, s * 2.18, 6.44 + 0.13 * j, 0, 0.052, 0.056, 1.21, ALLOY);
    for (const end of ENDS) {
      box(g, s * 2.25, 6.2, 2.81 * end, 0.29, 0.24, 0.48, NAVY);
      box(light, s * 2.403, 6.2, 2.81 * end, 0.08, 0.147, 0.29, s > 0 ? [2.86, 0.031, 0.01] : [0.041, 2.03, 1.09]);
      // Cylinders of the self-inflating life rafts on roof saddles.
      bar(g, [s * 1.67, 6.64, end * 1.31], [s * 1.67, 6.64, end * 2.84], 0.318, WHITE, 10);
      for (const z of [1.31, 2.84]) {
        const dir = z < 2 ? -end : end;
        const rim = (i: number): V => [s * 1.67 + 0.318 * Math.cos((i + 0.5) * Math.PI / 5),
          6.64 + 0.318 * Math.sin((i + 0.5) * Math.PI / 5), end * z];
        for (let i = 0; i < 10; i++) {
          tri(g, rim(i), rim(i + 1), [s * 1.67, 6.64, end * z + dir * 0.087], [0, 0, dir], WHITE);
        }
      }
      for (const z of [1.52, 2.63]) box(g, s * 1.67, 6.47, end * z, 0.713, 0.34, 0.094, ALLOY);
    }
    bar(g, [s * 0.52, 6.31, 0], [0, 8.52, 0], 0.067, WHITE, 6);
    prism(g, s * 0.65, -0.089, 0.026, 0.013, 8.11, 9.05, 5, DARK);
  }
  prism(g, 0, 0, 0.127, 0.071, 6.31, 8.87, 8, WHITE);
  box(g, 0, 8.13, 0, 1.79, 0.084, 0.32, NAVY);
  box(g, 0, 8.76, 0, 1.048, 0.15, 0.23, WHITE);
  prism(light, 0, 0, 0.073, 0.057, 8.91, 9.12, 8, GLOW);
}

export function buildKittiwake(): Yard {
  const yard = new Yard();
  keels(yard.steel);
  decks(yard);
  house(yard);
  rig(yard);
  return yard;
}
