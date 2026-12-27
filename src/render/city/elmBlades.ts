// Four projecting signs on East Elm. Painted steel and bolts share the street furniture batch.
// The running lights and neon share the lettered signs' atlas and emissive material.
import * as THREE from 'three';
import { CURB_H } from '../../world/constants';
import { toWorld } from '../../world/frame';
import type { ElmFront } from '../../world/eastElm';
import type { GeoBuilder, RGB } from '../geo';
import type { CityHalo, CityPool } from '../lightSprites';
import type { WetGround } from '../wetGround';
import { tube } from './parks';
import type { RectUV } from './elmSupper';

const METAL = 0x323032, BRASS = 0xa57841;
const Z = 1.53;
const GOLD = 0, ICE = 1, PINK = 2, AMBER = 3;
// The last 76 pixels of the marquee strip. In each column the same bulb is off, warm, or bright.
const GLASS = [
  ['#775127', '#dca442', '#fff5a3'],
  ['#265057', '#30becb', '#c7ffff'],
  ['#6d2a45', '#e44073', '#ffafba'],
  ['#73442d', '#ec752c', '#ffcc69'],
];
const patch = (i: number, j: number, y: number) => [1588 + i * 18, y + 2 + j * 20, 18, 20] as const;

export function drawBulbs(c: CanvasRenderingContext2D, strip: number): void {
  GLASS.forEach((col, i) => col.forEach((ink, j) => {
    c.fillStyle = ink;
    c.fillRect(...patch(i, j, strip));
  }));
}

interface Bulb { first: number; colour: number; phase: number; level: number }

/** Move a small highlight along the ironwork, leaving the large letters steady. */
export class BladeLights {
  private readonly tiles: number[][][];
  private readonly bulbs: Bulb[] = [];
  private last = -1;

  constructor(uv: RectUV, strip: number) {
    this.tiles = GLASS.map((col, i) => col.map((_, j) => uv(...patch(i, j, strip))));
  }

  lens(first: number, colour: number, phase?: number): number[] {
    if (phase === undefined) return this.tiles[colour]![2]!;
    this.bulbs.push({ first, colour, phase, level: 0 });
    return this.tiles[colour]![0]!;
  }

  update(uv: THREE.BufferAttribute | THREE.InterleavedBufferAttribute, night: number, time: number): void {
    const step = night > 0.18 ? Math.floor(time * 6) % 16 : -1;
    if (step === this.last) return;
    this.last = step;
    let changed = false;
    for (const b of this.bulbs) {
      const k = (step + 16 - b.phase) % 16;
      const level = step < 0 ? 0 : k <= 2 ? 2 : k <= 5 || k === 15 ? 1 : 0;
      if (b.level === level) continue;
      const tile = this.tiles[b.colour]![level]!;
      for (let n = 0; n < 4; n++) uv.setXY(b.first + n, tile[n * 2]!, tile[n * 2 + 1]!);
      b.level = level;
      changed = true;
    }
    if (changed) uv.needsUpdate = true;
  }
}

type Box = (x: number, y: number, z: number, w: number, h: number, d: number, hex: number) => void;
// Put the rooming house sign to the left of the fire escape and give the club
// and hotel signs some distance from the laundromat and bar next door.
const bladeX = (f: ElmFront) => f.width * (f.blade === 'LOANS' ? 0.31 : -0.215);

export function bladeLights(f: ElmFront, halos: CityHalo[], pools: CityPool[], wet: WetGround): void {
  const s = f.blade;
  if (!s) return;
  const x = bladeX(f);
  const color: RGB = s === 'HOTEL' ? [0.48, 0.086, 0.068] : s === 'CLUB' ? [0.079, 0.31, 0.48] :
    s === 'LOANS' ? [0.38, 0.22, 0.05] : [0.082, 0.19, 0.43];
  const at = toWorld(f.frame, x, 0.23);
  pools.push({ cls: 'lamp', ...at, nx: f.frame.sin, nz: f.frame.cos, y: CURB_H + 0.032, w: 2.95, reach: 4.1, seed: 0, color });
  // The two faces share a single reflection at the centre of the neon.
  wet.fixtures.push({ ...toWorld(f.frame, x, Z), y: CURB_H + 7.01, nx: f.frame.sin, nz: f.frame.cos, size: 0.68, color });
  for (const sign of [-1, 1]) {
    const center = toWorld(f.frame, x + sign * 0.25, Z);
    halos.push({ cls: 'lamp', ...center, y: CURB_H + 7.01, size: 1.74, seed: 0, color });
  }
}

export function buildBlade(g: GeoBuilder, light: GeoBuilder, box: Box, bulbs: BladeLights, f: ElmFront, print: number[]): void {
  const x = bladeX(f), blade = f.blade;
  const club = blade === 'CLUB', hotel = blade === 'HOTEL', pawn = blade === 'LOANS';
  const ink = hotel ? 0x702231 : club ? 0x282546 : pawn ? 0x1b4a3b : 0x243e5f;
  const trim = hotel || pawn ? BRASS : 0x89969a;
  const tint = hotel ? PINK : club ? ICE : pawn ? GOLD : AMBER;

  // Both brackets run back to a bolted mounting shoe. The side faces project beyond the returns.
  for (const y of [4.91, 8.93]) {
    box(x, y - 0.22, 0.11, 0.46, 0.56, 0.22, METAL);
    box(x, y, 0.51, 0.14, 0.12, 1.02, METAL);
    for (const s of [-1, 1]) box(x + s * 0.14, y + 0.14, 0.24, 0.082, 0.082, 0.06, trim);
  }
  box(x, 4.7, Z, 0.38, 4.53, 1.53, ink);
  for (const y of [4.65, 9.18]) box(x, y, Z, 0.45, 0.105, 1.68, trim);
  for (const s of [-1, 1]) {
    box(x, 4.75, Z + s * 0.772, 0.429, 4.45, 0.086, trim);
    const a = x + s * 0.2, l = Z + s * 0.73, r = Z - s * 0.73;
    light.quad(a, 4.78, l, a, 4.78, r, a, 9.16, r, a, 9.16, l, print);
  }

  // View plane of either lettered side, or of the narrow return seen from across the road.
  const line = (s: number, u: number, y: number, v: number, h: number, w: number, colour: number, phase?: number) => {
    const k = 0.5 * w / Math.hypot(v - u, h - y);
    const dx = (y - h) * k, dy = (v - u) * k;
    const p = (a: number, b: number): [number, number, number] =>
      s ? [x + s * 0.229, b, Z - s * a] : [x + a, b, Z + 0.822];
    light.quad(...p(u - dx, y - dy), ...p(v - dx, h - dy), ...p(v + dx, h + dy), ...p(u + dx, y + dy),
      bulbs.lens(light.vertexCount, colour, phase));
  };
  for (const u of [-0.137, 0.137]) line(0, u, 4.84, u, 9.1, 0.032, tint);
  for (let i = 0; i < 16; i++) {
    const y = 4.93 + i * 0.27;
    line(0, 0, y, 0, y + 0.083, 0.083, hotel ? GOLD : tint, pawn ? undefined : hotel ? i : 15 - i);
  }

  if (hotel) {
    // The Lucerne's stepped sunburst, with a row of warm bulbs running up both rails.
    for (let i = -3; i <= 3; i++) {
      const a = i * 0.19, h = 10.58 - Math.abs(i) * 0.27;
      box(x, 9.28, Z + a, 0.36, h - 9.28, 0.18, i % 2 ? ink : trim);
      for (const s of [-1, 1]) line(s, a, 9.31, a, h - 0.035, 0.066, GOLD);
    }
    for (const s of [-1, 1]) for (let i = 0; i < 16; i++) {
      const y = 4.91 + i * 0.27;
      line(s, s * 0.77, y, s * 0.77, y + 0.074, 0.074, GOLD, i);
      line(s, -s * 0.77, y, -s * 0.77, y + 0.074, 0.074, PINK, 15 - i);
    }
  } else if (club) {
    // A comet of bulbs runs round a tilted orbit at the top of the blade.
    box(x, 9.27, Z, 0.17, 1.38, 0.11, METAL);
    const rail: RGB = [0.22, 0.2, 0.26];
    const arc = (i: number): [number, number] => {
      const a = i * Math.PI / 16, u = 0.94 * Math.cos(a);
      return [u, 9.99 + 0.27 * Math.sin(a) + 0.32 * u];
    };
    for (let i = 0; i < 32; i++) {
      const [u, y] = arc(i), [v, h] = arc(i + 1);
      tube(g, [x, y, Z + u], [x, h, Z + v], 0.06, 0.06, 5, rail);
      for (const s of [-1, 1]) line(s, -s * u, y, -s * v, h, 0.074, PINK, Math.floor(i / 2));
    }
    for (const s of [-1, 1]) {
      line(s, 0, 9.4, 0, 10.59, 0.094, ICE);
      line(s, -0.37, 10, 0.37, 10, 0.072, ICE);
    }
  } else if (pawn) {
    // The pawnbroker's three brass globes hang from the top bar, each with an amber band.
    box(x, 10.6, 1.13, 0.102, 0.132, 2.26, trim);
    for (const i of [-1, 0, 1]) {
      const z = Z + i * 0.49, y = i ? 10.18 : 9.65;
      box(x, y, z, 0.051, 10.6 - y, 0.051, trim);
      const point = (j: number, dy: number): [number, number, number] =>
        [x + 0.27 * Math.sin(j * Math.PI / 7), y + dy, z - 0.27 * Math.cos(j * Math.PI / 7)];
      for (let j = 0; j < 14; j++) light.quad(...point(j, 0.029), ...point(j + 1, 0.029),
        ...point(j + 1, -0.029), ...point(j, -0.029), bulbs.lens(light.vertexCount, AMBER));
      for (const s of [-1, 1]) for (let j = 0; j < 4; j++) {
        const a = 0.1 + j * 0.365, b = a + 0.365;
        const c = s > 0 ? 0.97 : 0.56;
        tube(g, [x, y + s * Math.sin(a) * 0.27, z], [x, y + s * Math.sin(b) * 0.27, z],
          Math.cos(a) * 0.27, Math.cos(b) * 0.27, 14, [c, c * 0.52, c * 0.086]);
      }
    }
  } else {
    // A three-step amber arrow on the rooming house, following the one in the blue glass.
    box(x, 9.28, Z, 0.38, 0.81, 1.09, ink);
    for (const s of [-1, 1]) for (let i = 0; i < 3; i++) {
      const y = 9.92 - i * 0.201;
      for (const side of [-1, 1]) line(s, side * 0.4, y + 0.101, 0, y - 0.092, 0.077, AMBER, i * 3);
    }
  }
}
