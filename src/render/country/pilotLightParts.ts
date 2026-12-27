// The same cast fittings, sash mouldings and cedar doors on the two buildings.
import { frame, tube } from '../city/parks';
import { GeoBuilder, scaleRgb, type RGB } from '../geo';
import { block, strut } from '../setPieceModels';
import { bakeStall } from './cedarStalls';
import type { V } from './parts';
import { PAINT } from './pilotLightArt';

export type At = ReturnType<typeof frame>;
export const TAU = Math.PI * 2, sides = [-1, 1];
export const white: RGB = [1, 1, 1], chalk: RGB = [0.91, 0.9, 0.83], shade: RGB = [0.6, 0.62, 0.58];
export const red: RGB = [0.77, 0.035, 0.02], oxide: RGB = [0.34, 0.037, 0.026], coal: RGB = [0.028, 0.034, 0.041];
export const pine: RGB = [0.027, 0.113, 0.113], brass: RGB = [0.82, 0.436, 0.1], oak: RGB = [0.49, 0.227, 0.092];
export const bulb: RGB = [1, 0.8, 0.43], glass: RGB = [0.085, 0.176, 0.219];
export const origin = frame(0, 0, 0, 0);

export function slab(g: GeoBuilder, x: number, y: number, z: number, w: number, h: number, d: number, color: RGB): void {
  block(g, x - w / 2, y - h / 2, z - d / 2, x + w / 2, y + h / 2, z + d / 2, color, PAINT.white);
}

export function bar(g: GeoBuilder, a: V, b: V, w: number, col: RGB): void {
  strut(g, a, b, w, col, PAINT.white);
}

export function panel(g: GeoBuilder, at: At, u: number, y: number, d: number, w: number, h: number, uv: number[], col = white): void {
  g.quad(...at(u - w / 2, y - h / 2, d), ...at(u + w / 2, y - h / 2, d),
    ...at(u + w / 2, y + h / 2, d), ...at(u - w / 2, y + h / 2, d), uv, col);
}

/** A turned profile. A level step can be either the top lip or the underside. */
export function turned(g: GeoBuilder, x: number, z: number, n: number, y: number, r: number, profile: [number, number, RGB][]): void {
  for (const [top, radius, paint] of profile) {
    tube(g, [x, y, z], [x, top === y ? y + 0.001 : top, z], r || 0.0001, radius, n, paint);
    r = radius;
    y = top;
  }
}

export class Station {
  readonly shell = new GeoBuilder(true, true);
  readonly trim = new GeoBuilder(true, true);
  readonly lamps: Array<[number, number, number, number]> = [];

  finish(g: GeoBuilder) {
    const geo = g.build();
    // The stock round bars have unit UVs. They sample the same white chip as the blocks.
    const uv = geo.getAttribute('uv');
    for (let i = 0; i < uv.count; i++) {
      if (uv.getY(i) === 0 || uv.getY(i) === 1) uv.setXY(i, PAINT.white[0]!, PAINT.white[1]!);
    }
    return bakeStall(geo, this.lamps);
  }
}

/** A caged harbour lamp on a short arm. */
export function lamp(station: Station, x: number, y: number, z: number): void {
  const g = station.trim;
  slab(g, x, y + 0.04, z + 0.04, 0.135, 0.31, 0.085, coal);
  tube(g, [x, y + 0.2, z], [x, y + 0.2, z + 0.3], 0.027, 0.027, 6, coal);
  z += 0.3;
  turned(g, x, z, 10, y - 0.18, 0, [[y - 0.17, 0.125, brass], [y - 0.12, 0.12, coal]]);
  g.seed = 4;
  tube(g, [x, y - 0.12, z], [x, y + 0.12, z], 0.095, 0.115, 10, bulb);
  g.seed = 0;
  turned(g, x, z, 12, y + 0.1, 0.1, [[y + 0.12, 0.215, brass], [y + 0.195, 0.065, pine], [y + 0.21, 0, brass]]);
  for (const s of sides) tube(g, [x + s * 0.07, y - 0.15, z + 0.09], [x + s * 0.07, y + 0.14, z + 0.105], 0.01, 0.01, 5, coal);
  station.lamps.push([x, y, z + 0.1, 2.57]);
}

export function door(station: Station, floor: number, d: number, leaf: RGB): void {
  const { shell, trim: g } = station;
  const y = floor + 1.15;
  slab(shell, 0, y, d + 0.04, 1.46, 2.4, 0.13, chalk);
  slab(shell, 0, y, d + 0.113, 1.27, 2.31, 0.04, coal);
  slab(shell, 0, y, d + 0.147, 1.18, 2.26, 0.04, leaf);
  for (const s of sides) {
    slab(g, s * 0.258, y - 0.57, d + 0.174, 0.454, 0.825, 0.032, scaleRgb(leaf, 0.56));
    slab(g, s * 0.258, y - 0.57, d + 0.195, 0.37, 0.738, 0.04, leaf);
    slab(g, s * 0.648, y + 0.04, d + 0.133, 0.064, 2.34, 0.13, chalk);
  }
  slab(g, 0, y + 1.23, d + 0.136, 1.56, 0.12, 0.21, chalk);
  slab(g, 0, y + 0.47, d + 0.175, 0.94, 1.04, 0.034, glass);
  g.seed = 1.36;
  panel(g, origin, 0, y + 0.47, d + 0.196, 0.885, 0.978, PAINT.wood, [0.391, 0.326, 0.201]);
  g.seed = 0;
  for (const s of sides) {
    slab(g, s * 0.144, y + 0.47, d + 0.21, 0.037, 1, 0.05, leaf);
    slab(g, 0, y + 0.47 + s * 0.503, d + 0.21, 0.945, 0.039, 0.05, leaf);
  }
  slab(g, 0, y + 0.47, d + 0.21, 0.945, 0.039, 0.05, leaf);
  slab(g, 0.47, y - 0.137, d + 0.219, 0.082, 0.231, 0.045, brass);
  tube(g, [0.47, y - 0.108, d + 0.23], [0.47, y - 0.108, d + 0.312], 0.023, 0.051, 10, brass);
  tube(g, [0.47, y - 0.108, d + 0.312], [0.47, y - 0.108, d + 0.35], 0.051, 0, 10, brass);
}
