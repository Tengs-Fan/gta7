// The corner building follows the quay round in five shallow bays. The
// sills, parapet and marquee meet along the radius between each pair.
import { Rng } from '../../core/rng';
import { CURB_H } from '../../world/constants';
import { CAPSTAN as B } from '../../world/country/inletRow';
import { GeoBuilder, type RGB } from '../geo';
import { block, strut } from '../setPieceModels';
import { capstanArt, PLATE } from './capstanArt';
import { bakeStall, stallMaterial } from './cedarStalls';
import type { CountryView } from './index';
import type { V } from './parts';

const white: RGB = [1, 1, 1], stone: RGB = [0.81, 0.66, 0.45], rust: RGB = [0.32, 0.071, 0.036];
const wrought: RGB = [0.025, 0.034, 0.038], gilt: RGB = [0.81, 0.48, 0.17], lamp: RGB = [1, 0.91, 0.67];
const enamel: RGB = [0.017, 0.063, 0.058], verdigris: RGB = [0.068, 0.207, 0.184];
const lime: RGB = [0.61, 0.46, 0.32], sill: RGB = [0.47, 0.32, 0.22], grout: RGB = [0.35, 0.28, 0.22];
const plain = PLATE.plain;
const { minX: west, maxX: east, minZ: north, maxZ: south, x, z, radius, h } = B;

type Point = [x: number, z: number, nx: number, nz: number];
type Wall = (u: number, y: number, offset: number) => V;
function corner(angle: number): Point {
  const nx = Math.sin(angle), nz = Math.cos(angle);
  return [x + nx * radius, z + nz * radius, nx, nz];
}

function bay(g: GeoBuilder, a: Point, b: Point) {
  const half = Math.hypot(b[0] - a[0], b[1] - a[1]) / 2;
  const at: Wall = (u, y, d) => {
    const f = 0.5 + u / (2 * half), k = 1 - f;
    return [k * (a[0] + d * a[2]) + f * (b[0] + d * b[2]), y, k * (a[1] + d * a[3]) + f * (b[1] + d * b[3])];
  };
  const panel = (l: number, r: number, y: number, t: number, d: number, paint: RGB, uv = plain) => {
    g.quad(...at(l, y, d), ...at(r, y, d), ...at(r, t, d), ...at(l, t, d), uv, paint);
  };
  const trim = (l: number, r: number, y: number, t: number, i: number, o: number, paint: RGB) => {
    const u = at(l, y, i), v = at(r, y, i), w = at(r, t, i), q = at(l, t, i);
    const A = at(l, y, o), C = at(r, y, o), D = at(r, t, o), E = at(l, t, o);
    g.quad(...A, ...C, ...D, ...E, plain, paint);
    g.quad(...u, ...v, ...C, ...A, plain, paint);
    g.quad(...E, ...D, ...w, ...q, plain, paint);
    if (l > -half || r < half) {
      g.quad(...u, ...A, ...E, ...q, plain, paint);
      g.quad(...C, ...v, ...w, ...D, plain, paint);
    }
  };
  return { at, half, panel, trim };
}
type Bay = ReturnType<typeof bay>;

function windows(g: GeoBuilder, wall: Bay, rng: Rng, street: boolean) {
  const { at, panel, trim, half: w } = wall;
  const wide = w > 1.2;
  const b = wide ? 0.69 : 0.53;
  for (let i = 0; i < 4; i++) {
    const y = 4.8 + 3.8 * i;
    const low = y + 0.66, high = y + 3.04;
    panel(-w, w, y, y + 3.8, 0, white, PLATE.brick);
    const state = rng.next() < 0.31 ? 2 : rng.int(0, 1);
    g.seed = state === 2 ? 1.04 : 0.12;
    panel(-b, b, low, high, 0.038, white, PLATE.panes[state]!);
    g.seed = 0;
    trim(-b - 0.18, b + 0.18, low - 0.14, low + 0.04, -0.01, 0.21, stone);
    if (!street) {
      trim(-b - 0.09, b + 0.09, high - 0.05, high + 0.1, 0, 0.12, lime);
      panel(-b, b, low + 1.3, low + 1.37, 0.05, stone);
      continue;
    }
    for (const side of [-1, 1]) {
      const u = b * side;
      trim(u - 0.072, u + 0.072, low, high, 0, 0.136, stone);
      panel(u - 0.045, u + 0.045, low, high, 0.14, enamel);
    }
    trim(-0.026, 0.026, low, high, 0.036, 0.091, stone);
    trim(-b, b, low + 1.25, low + 1.32, 0.036, 0.105, stone);
    if (i === 0 || i === 3) {
      // Segmental heads in contrasting sandstone, with a projecting keystone.
      const r = b + 0.125;
      const edge = (j: number, dy: number, d: number) =>
        at(j * r / 5, high + dy + 0.215 * (1 - j * j / 25), d);
      for (let j = -5; j < 5; j++) {
        const lowL = edge(j, 0, 0.126), lowR = edge(j + 1, 0, 0.126);
        g.quad(...at(r * j / 5, high - 0.07, 0.06), ...at(r * (j + 1) / 5, high - 0.07, 0.06), ...lowR, ...lowL, plain, enamel);
        g.quad(...lowL, ...lowR, ...edge(j + 1, 0.16, 0.126), ...edge(j, 0.16, 0.126), plain, j % 2 ? stone : lime);
      }
      trim(-0.09, 0.09, high + 0.16, high + 0.43, 0, 0.18, stone);
    } else {
      trim(-b - 0.14, b + 0.14, high, high + 0.15, 0, 0.18, lime);
    }
    if (wide) trim(-w, -w + 0.18, y, y + 3.8, 0, 0.085, rust);
  }
  trim(-w, w, 8.48, 8.61, 0, 0.17, lime);
  trim(-w, w, 16.04, 16.29, 0, 0.21, stone);
  trim(-w, w, 20, 20.36, -0.1, 0.34, lime);
  trim(-w, w, 20.36, 20.48, 0, 0.64, stone);
  if (street) for (let j = 0; j < 5; j++) {
    const u = w * (j * 0.4 - 0.8);
    trim(u - 0.072, u + 0.072, 20.11, 20.36, 0.32, 0.55, stone);
  }
  trim(-w, w, 20.48, h - 0.26, -0.07, 0.3, verdigris);
  trim(-w, w, h - 0.26, h, -0.18, 0.48, enamel);
  // Fan the flat roof from the centre, inside the perimeter flashing.
  g.tri(x - 5, h - 0.12, z - 3, ...at(-w, h - 0.12, 0), ...at(w, h - 0.12, 0), plain.slice(0, 6), grout);
}

// A name painted continuously across the bow.
function part(plate: number[], i: number) {
  const step = (plate[2]! - plate[0]!) / 5;
  return plate.map((v, k) => k % 2 ? v : plate[0]! + (i + (k === 2 || k === 4 ? 1 : 0)) * step);
}

const rooms = [PLATE.library, PLATE.lounge, PLATE.shades, PLATE.lounge, PLATE.saloon, PLATE.lounge,
  PLATE.library, PLATE.lounge, PLATE.door, PLATE.lounge, PLATE.library,
  PLATE.saloon, PLATE.lounge, PLATE.shades, PLATE.library];

function lobby(g: GeoBuilder, wall: Bay, bow: number, room: number[]) {
  const { trim, panel, half: w } = wall;
  const door = bow === 2, badge = bow === 0 || bow === 4;
  const foot = door ? CURB_H : 0.68;
  panel(-w, w, CURB_H, 4.8, -0.07, enamel);
  trim(-w, w, 0.01, foot, -0.1, 0.014, wrought);
  const inner = w - 0.18;
  for (const side of [-1, 1]) {
    const u = side * (w - 0.08);
    trim(u - 0.08, u + 0.08, CURB_H, 4.8, -0.12, 0.086, lime);
    trim(u - 0.08, u + 0.08, 0.21, 0.72, 0, 0.132, sill);
    trim(u - 0.08, u + 0.08, 2.61, 2.77, 0, 0.14, stone);
    trim(side * inner - 0.036, side * inner + 0.036, foot, 2.92, -0.1, 0.022, gilt);
  }
  g.seed = door ? 1.38 : room === PLATE.library ? 0.74 : 1.07;
  if (badge) {
    panel(-0.59, 0.59, 0.96, 2.46, 0.04, white, PLATE.plaque);
  } else {
    panel(-inner, inner, foot, 2.69, -0.05, white, room);
  }
  panel(-0.69, 0.69, 2.72, 3.57, 0.013, white, door ? PLATE.fan : PLATE.anchor);
  g.seed = 0;
  if (!badge) {
    trim(-0.044, 0.044, foot, 2.7, -0.075, 0.024, enamel);
    for (const side of [-1, 1]) {
      const u = side * (door ? 0.14 : 0.63);
      if (door) trim(u - 0.021, u + 0.021, 1, 1.62, -0.02, 0.083, gilt);
      else trim(u - 0.017, u + 0.017, foot, 2.69, -0.05, 0.015, enamel);
    }
    if (!door) trim(-inner, inner, 1.94, 1.983, -0.055, 0.032, gilt);
  }
  trim(-w, w, 2.65, 2.72, -0.1, 0.15, enamel);
  trim(-w, w, 3.55, 3.68, -0.1, 0.13, gilt);
  trim(-w, w, 3.68, 4.52, -0.1, 0.08, enamel);
  trim(-w, w, 4.5, 4.64, -0.1, 0.32, stone);
  trim(-w, w, 4.64, 4.81, -0.1, 0.17, lime);
  trim(-w, w, 3.22, 3.33, 0, 1.53, verdigris);
  trim(-w, w, 3.15, 3.4, 1.44, 1.56, enamel);
  trim(-w, w, 3.13, 3.18, 1.36, 1.6, gilt);
  strut(g, wall.at(w - 0.11, 4.61, 0.31), wall.at(w - 0.11, 3.37, 1.49), 0.035, wrought, plain);
  g.seed = 2.05;
  trim(-0.41, 0.41, 3.176, 3.236, 0.75, 0.99, lamp);
  g.seed = 0;
  if (bow >= 0) {
    g.seed = 1.16;
    panel(-w, w, 3.735, 4.46, 0.102, white, part(PLATE.name, bow));
    g.seed = 1.74;
    panel(-w, w, 3.18, 3.4, 1.59, white, part(PLATE.transom, bow));
    g.seed = 0;
  }
}

function blade(g: GeoBuilder) {
  // A double-faced 1930s sign on its own steel outrigger. Read from the
  // clock square or from the opposite approach along Inlet.
  const u = x - 1.26;
  for (const y of [6.3, 10.2, 13.8]) {
    block(g, u - 0.11, y - 0.09, south - 0.02, u + 0.11, y + 0.055, south + 2.14, wrought, plain);
    strut(g, [u, y + 0.83, south + 0.04], [u, y, south + 1.94], 0.085, wrought, plain);
  }
  const back = south + 0.45, nose = south + 2.15;
  block(g, u - 0.16, 5.14, back, u + 0.16, 14.83, nose, enamel, plain);
  for (const y of [5.09, 14.76]) block(g, u - 0.226, y, back - 0.08, u + 0.226, y + 0.15, nose + 0.08, gilt, plain);
  g.seed = 2.62;
  for (const side of [-1, 1]) {
    const dx = u + 0.166 * side, l = side > 0 ? nose : back, r = side > 0 ? back : nose;
    g.quad(dx, 5.25, l, dx, 5.25, r, dx, 14.73, r, dx, 14.73, l, PLATE.blade, white);
    block(g, u + 0.11 * side - 0.019, 5.23, nose, u + 0.11 * side + 0.019, 14.8, nose + 0.04, lamp, plain);
  }
  g.seed = 0;
}

// Iron galleries striped with the diagonal shadows of the fire stair.
function escape(g: GeoBuilder, cx: number, front: number, floors: number, dy: number) {
  const left = cx - 2.92, right = cx + 2.92;
  const bar = (a: V, b: V, size = 0.046) => strut(g, a, b, size, wrought, plain, false);
  for (let i = 0; i < floors; i++) {
    const y = 5.24 + i * dy;
    block(g, left, y - 0.16, front - 0.08, right, y, front + 1.3, wrought, plain);
    for (const u of [left + 0.08, right - 0.08]) {
      bar([u, y - 1.25, front], [u, y - 0.08, front + 1.24], 0.084);
      bar([u, y + 0.98, front], [u, y + 0.98, front + 1.25], 0.068);
    }
    for (let k = 0; k <= 24; k++) {
      const u = left + 0.08 + 5.68 * k / 24;
      bar([u, y, front + 1.24], [u, y + 0.98, front + 1.24], 0.033);
    }
    for (const a of [0.15, 0.98]) bar([left, y + a, front + 1.24], [right, y + a, front + 1.24], 0.064);
    if (i === floors - 1) continue;
    const sign = i % 2 ? -1 : 1;
    for (const a of [0, 0.85]) bar([cx - 1.91 * sign, y + a, front + 0.96], [cx + 1.91 * sign, y + dy + a, front + 0.96], 0.08);
    for (let j = 1; j < 16; j++) {
      const u = cx + 3.82 * (j / 16 - 0.5) * sign, level = y + dy * j / 16;
      block(g, u - 0.13, level - 0.05, front + 0.22, u + 0.13, level, front + 0.96, wrought, plain);
    }
  }
}

export function buildCapstan(view: CountryView): void {
  const g = new GeoBuilder(true, true);
  const rng = new Rng(2908);
  const lamps: [number, number, number, number][] = [];
  let index = 0;
  const run = (a: Point, b: Point, front: boolean, bow = -1) => {
    const wall = bay(g, a, b);
    windows(g, wall, rng, front);
    if (front) {
      lobby(g, wall, bow, rooms[index++]!);
      const u = wall.at(0, 3.04, 0.94);
      lamps.push([...u, 0.64]);
      const l = wall.at(-wall.half, 0, 0), r = wall.at(wall.half, 0, 1.57);
      if (bow === -1) view.city.overhangs.add(l[0], l[2], r[0], r[2], 3.13);
    } else {
      wall.panel(-wall.half, wall.half, 0.01, 4.8, 0, white, PLATE.brick);
      wall.trim(-wall.half, wall.half, 0.01, 0.83, -0.05, 0.06, grout);
    }
  };
  const sw: Point = [west, south, -1, 1], ne: Point = [east, north, 1, -1], nw: Point = [west, north, -1, -1];
  function straight(a: Point, b: Point, count: number, dx: number, dz: number, exposed: boolean) {
    let prev = a;
    for (let i = 1; i <= count; i++) {
      const next: Point = i === count ? b : [a[0] + (b[0] - a[0]) * i / count, a[1] + (b[1] - a[1]) * i / count, dx, dz];
      run(prev, next, exposed);
      prev = next;
    }
  }
  straight(sw, corner(0), 6, 0, 1, true);
  for (let i = 0; i < 5; i++) run(corner(i * Math.PI / 10), corner((i + 1) * Math.PI / 10), true, i);
  straight(corner(Math.PI / 2), ne, 4, 1, 0, true);
  straight(ne, nw, 8, 0, -1, false);
  straight(nw, sw, 6, -1, 0, false);
  // The dry patch under the projecting fan joins the straight parts.
  for (let i = 0; i < 10; i++) {
    const a = i * Math.PI / 20;
    const r = radius + 1.54;
    view.city.overhangs.add(x, z, x + r * Math.cos(a), z + r * Math.sin(a + Math.PI / 20), 3.13);
  }
  blade(g);
  escape(g, west + 6.1, south + 0.035, 4, 3.8);
  for (const dx of [4, 16]) {
    block(g, west + dx, h - 0.14, north + 1.6, west + dx + 3.2, h + 0.29, north + 3.8, wrought, plain);
    for (let k = 0; k < 9; k++) {
      const u = west + dx + 0.16 + k * 0.35;
      block(g, u, h + 0.28, north + 1.69, u + 0.14, h + 0.34, north + 3.71, grout, plain);
    }
  }
  const mat = stallMaterial(view, 'capstan', capstanArt());
  view.add(bakeStall(g.build(), lamps), mat, { name: 'capstan', shadow: true, split: false });
}
