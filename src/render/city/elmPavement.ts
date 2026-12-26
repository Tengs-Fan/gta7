// The small things carried between stops on Elm. Local +z is towards the pavement.
// Solid pieces join the pavement's shadow batch. Printed pieces share the standard wall material.
import * as THREE from 'three';
import type { Rng } from '../../core/rng';
import { type GeoBuilder, type RGB, scaleRgb } from '../geo';
import { clothTile, type Fabric } from './elmCloth';
import type { RectUV } from './elmSupper';
import { tube } from './parks';

type P = [number, number, number];
const UV = [0, 0, 1, 0, 1, 1, 0, 1];
const TRI = UV.slice(0, 6);
const rgb = (hex: number) => new THREE.Color(hex).toArray() as P;
const TAR = 0x212327, CHROME = 0xa0a7a1, PAPER = 0xebd5a6, TEAL = 0x186071, CLAY = 0xb4412a;
const MAT = 0.091;
const mix = (a: P, b: P, t: number): P => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

// In street order. Different frames, pitches, fly and storm bands, and a door gathered to either side.
const camps = [
  { frame: 'arch', rise: 0.99, fly: 0x257177, band: 0x213646, piped: 0xf1bb47, door: -0.19, gap: 0.46 },
  { frame: 'ridge', rise: 1.04, fly: 0xba5033, band: 0x783227, piped: 0xe4c491, door: 0.13, gap: 0.32 },
  { frame: 'tunnel', rise: 0.77, fly: 0x2a527e, band: 0x253447, piped: 0x73c6b2, door: 0.24, gap: 0.54 },
  { frame: 'arch', rise: 0.91, fly: 0x657049, band: 0x414134, piped: 0xf29d42, door: 0.18, gap: 0.04 },
  { frame: 'ridge', rise: 0.94, fly: 0xc08831, band: 0x433e33, piped: 0x34352d, door: -0.26, gap: 0.41 },
  { frame: 'tunnel', rise: 0.97, fly: 0x733844, band: 0x393640, piped: 0xe8c789, door: -0.12, gap: 0.59 },
  { frame: 'arch', rise: 0.79, fly: 0x225977, band: 0x1a3543, piped: 0xb6c2bc, door: 0.21, gap: 0.21 },
] as const;

export class ElmPavement {
  private tentIndex = 0;
  private cartIndex = 0;
  private bedIndex = 0;

  constructor(private readonly g: GeoBuilder, private readonly walls: GeoBuilder, private readonly uv: RectUV, private readonly rng: Rng) {}

  private box(x: number, y: number, z: number, w: number, h: number, d: number, colour: number) {
    this.g.box(x - w / 2, y, z - d / 2, x + w / 2, y + h, z + d / 2, { uv: { kind: 'unit' }, color: rgb(colour), bottom: true });
  }

  private panel(a: P, b: P, c: P, d: P, ink: number) {
    this.g.quad(...a, ...b, ...c, ...d, UV, rgb(ink));
  }

  private print(tile: Fabric, a: P, b: P, c: P, d: P, u0 = 0, u1 = 1, v0 = 0, v1 = 1, tint?: RGB) {
    const sample = clothTile(this.uv, tile);
    const tex = [...sample(u0, v0), ...sample(u1, v0), ...sample(u1, v1), ...sample(u0, v1)];
    this.walls.quad(...a, ...b, ...c, ...d, tex, tint);
  }

  private rod(a: P, b: P, r: number, colour: number, edges = 4) {
    tube(this.g, a, b, r, r, edges, rgb(colour));
  }

  private cap(axis: 'x' | 'y' | 'z', at: P, r: number, ink: number, n = 8) {
    const p = (i: number): P => {
      const a = i * Math.PI * 2 / n;
      const u = r * Math.cos(a), v = r * Math.sin(a);
      const [x, y, z] = at;
      if (axis === 'x') return [x, y + v, z - u];
      if (axis === 'y') return [x + u, y, z - v];
      return [x + u, y + v, z];
    };
    const col = rgb(ink);
    for (let i = 1; i < n - 1; i++) this.g.tri(...p(0), ...p(i), ...p(i + 1), TRI, col);
  }

  /** Soft luggage and cushions. Pinch the corners and darken the seam under the gusset. */
  private cushion(x: number, y: number, z: number, w: number, h: number, d: number, colour: number, piping?: number) {
    const n = piping ? 12 : 8;
    const ring = (i: number, v: number, scale: number): P => {
      const a = (i + 0.5) * 2 * Math.PI / n;
      const corner = (k: number) => Math.sign(k) * Math.sqrt(Math.abs(k)) * 0.51 * scale;
      const crease = piping ? 0.071 * v * Math.sin(a * 4) : 0;
      return [x + w * corner(Math.cos(a)), y + h * (v + crease), z + d * corner(Math.sin(a))];
    };
    const base = rgb(colour);
    for (let i = 0; i < n; i++) {
      const side = (j: number) => ring(j, 0.43, 1);
      const high = (j: number) => ring(j, piping ? 0.79 : 0.91, piping ? 0.74 : 0.84);
      this.g.quad(...ring(i, 0, 0.81), ...side(i), ...side(i + 1), ...ring(i + 1, 0, 0.81), UV, scaleRgb(base, 0.62));
      this.g.quad(...side(i), ...high(i), ...high(i + 1), ...side(i + 1), UV, base);
      this.g.tri(...high(i), x, y + h, z, ...high(i + 1), TRI, base);
      if (piping) this.rod(side(i), side(i + 1), 0.006, piping);
    }
  }

  private roll(x: number, y: number, z: number, width: number, r: number, colour: number) {
    const u = width / 2;
    this.rod([x - u, y + r, z], [x + u, y + r, z], r, colour, 8);
    for (const s of [-1, 1]) {
      const end = x + s * u;
      this.cap('x', [end, y + r, z], r, colour);
      this.cap('x', [end + s * 0.002, y + r, z], r * 0.55, TAR);
      this.cap('x', [end + s * 0.004, y + r, z], r * 0.38, colour);
      this.rod([x + s * u * 0.57 - 0.014, y + r, z], [x + s * u * 0.57 + 0.014, y + r, z], r + 0.005, TAR, 8);
    }
  }

  /** A shared canvas swatch, faded at the ridgeline with dirt near its lower edge. */
  tent(x: number): void {
    const id = this.tentIndex++;
    const { frame, rise, fly, band, piped, door, gap } = camps[id]!;
    // Same two pitch controls and twelve by six swatches as before. Subsequent stalls and litter keep their seeds.
    const height = rise * this.rng.range(0.97, 1.01);
    const lean = this.rng.range(-0.17, 0.17) + door * 0.38;
    const face = (i: number, k: number): P => {
      const u = (i - 6) / 6, v = k / 6;
      const end = v * 2 - 1;
      const arch = frame === 'ridge' ? 1 - Math.abs(u) : frame === 'arch' ? Math.sqrt(1 - u * u) : 1 - u ** 4;
      const high = arch * (1 - 0.12 * end ** 2);
      const slack = k === 0 || k === 5 ? 0 : k === 6 ? 0.051 : Math.sin(k * Math.PI / 5) * 0.079;
      return [
        x + u * (1.042 - 0.8 * slack) + (1 - Math.abs(u)) * (lean + 0.09 * end),
        0.12 + high * (height - slack) + 0.021 * Math.sin(i * 2.1 + k) * high,
        0.17 + v * 1.25 + high * (0.12 - 0.285 * v),
      ];
    };
    this.box(x, 0, 0.81, 2.087, MAT - 0.028, 1.31, 0x252427);
    this.box(x, MAT - 0.028, 0.81, 2.118, 0.028, 1.34, band);
    // Wear along the folded edge and two loops to cinch up when it is packed away.
    for (const s of [-1, 1]) {
      const a = x + s * 0.829;
      this.box(a, MAT - 0.042, 1.43, 0.07, 0.043, 0.105, TAR);
      this.box(a, MAT - 0.028, 1.483, 0.063, 0.016, 0.009, 0x868077);
    }
    const rear = (j: number) => face(j, 0);
    const inside = (j: number, k: number): P => {
      const [a, b, c] = face(j, k);
      return [x + (a - x) * 0.941, b * 0.906, c - 0.026];
    };
    for (let i = 0; i < 12; i++) {
      for (let k = 0; k < 6; k++) {
        const a = face(i, k), b = face(i + 1, k), c = face(i + 1, k + 1), d = face(i, k + 1);
        const trim = k === 5 || i === 0 || i === 11 || (frame === 'tunnel' && (i === 1 || i === 10));
        const patched = (id === 2 && i === 8 && k === 4) || (id === 3 && i === 2 && k === 3) || (id === 5 && i === 4 && k === 4);
        // The neutral weave has a mean linear reflectance around 0.15. Tint up through the folds and dirt.
        const cloth = scaleRgb(rgb(patched ? 0x86765b : trim ? band : fly), this.rng.range(5.6, 7));
        const u = (j: number) => j <= 6 ? j / 6 : 2 - j / 6;
        if (id === 6 && i >= 3 && i <= 8 && k >= 2 && k <= 4) {
          // A second layer of wool tucked under the front hoop.
          this.print('plaid', a, d, c, b, (k - 2) / 3, (k - 1) / 3, (i - 3) / 6, (i - 2) / 6);
        } else this.print('fly', a, d, c, b, k / 6, (k + 1) / 6, u(i), u(i + 1), cloth);
        if (k === 5 || (frame === 'tunnel' && k === 2)) this.rod(a, b, 0.013, piped);
        if (k === 5 && frame !== 'arch') this.rod(d, c, 0.009, band);
      }
      // The inner lining casts a shadow and seals the gap at the peak above the door.
      this.panel(inside(i, 6), inside(i + 1, 6), inside(i + 1, 2), inside(i, 2), 0x25272b);
      this.panel(inside(i, 2), inside(i + 1, 2), rear(i + 1), rear(i), 0x25272b);
      this.panel(inside(i + 1, 6), inside(i, 6), face(i, 6), face(i + 1, 6), band);
      this.g.tri(x, 0.083, 0.33, ...rear(i + 1), ...rear(i), TRI, rgb(0x1b1e23));
    }
    for (const i of [0, 12]) for (let k = 0; k < 6; k++) {
      const a = face(i, k), b = face(i, k + 1);
      this.panel([a[0], 0.044, a[2]], [b[0], 0.044, b[2]], b, a, band);
    }
    this.panel([x - 1.043, 0.05, 0.17], [x + 1.043, 0.05, 0.17], rear(12), rear(0), band);
    if (frame === 'ridge') {
      // A vent hood on each sloping panel.
      for (const s of [-1, 1]) {
        const flap = (k: number): P => {
          const [a, b, c] = face(6 + s * 3, k);
          return [a + s * 0.07, b + 0.105, c];
        };
        const a = face(6 + s * 2, 1), b = face(6 + s * 2, 4);
        const low = face(6 + s * 3, 1), high = face(6 + s * 3, 4);
        this.panel(low, high, flap(4), flap(1), TAR);
        this.panel(a, b, flap(4), flap(1), band);
        this.g.tri(...b, ...high, ...flap(4), TRI, rgb(fly));
        this.rod(flap(1), flap(4), 0.008, piped);
      }
    }
    // Fold two curtains back into a cord tie. A narrow open zip and an open vestibule have different drapes.
    const centre = x + door;
    for (const s of [-1, 1]) {
      const start = s === 1 ? 12 : 0;
      const count = gap < 0.1 ? 6 : gap > 0.4 ? 4 : 5;
      const point = (j: number, h: number): P => {
        const u = j / count;
        const top = face(start - s * j, 6);
        if (h === 2) return top;
        const end = centre + s * gap;
        const root = face(start, 6)[0];
        const r = j === 0 ? 1.42 : 1.214 + Math.sin(j * 1.37 + id) * 0.02;
        const foot: P = [root + u * (end - root), MAT - 0.006, r];
        if (h === 0) return foot;
        const tie = mix(foot, top, 0.51);
        tie[0] += s * u * Math.min(0.043, gap);
        if (j !== 0) tie[2] += j % 2 ? 0.024 : -0.006;
        return tie;
      };
      for (let j = 0; j < count; j++) {
        const left = s < 0 ? j : j + 1, right = s < 0 ? j + 1 : j;
        for (let h = 0; h < 2; h++) {
          const tint = scaleRgb(rgb(j === 0 || (j === count - 1 && gap > 0.1) ? band : fly), j % 2 ? 6.1 : 5.2);
          this.print('fly', point(left, h), point(right, h), point(right, h + 1), point(left, h + 1),
            left / count, right / count, h * 0.5, (h + 1) * 0.5, tint);
        }
      }
      if (s === (door > 0 ? -1 : 1) && id !== 6) {
        // A square of salvaged canvas on the broad curtain. Cut it on the face's plane so the corners lie flat.
        const left = s < 0 ? count - 2 : count - 1, right = left - s;
        const a = point(left, 1), b = point(right, 1), c = point(right, 2);
        const at = (u: number, v: number, lift: number): P => [
          a[0] + (b[0] - a[0]) * u + (c[0] - b[0]) * v,
          a[1] + (b[1] - a[1]) * u + (c[1] - b[1]) * v,
          a[2] + (b[2] - a[2]) * u + (c[2] - b[2]) * v + lift,
        ];
        if (id === 0 || id === 3 || id === 5) {
          this.panel(at(0.43, 0.12, 0.005), at(0.92, 0.05, 0.005), at(0.94, 0.52, 0.005), at(0.54, 0.54, 0.005), id === 3 ? 0x263329 : 0x71533e);
          for (const u of [0.59, 0.71, 0.83]) {
            this.panel(at(u, 0.43, 0.011), at(u + 0.034, 0.428, 0.011), at(u + 0.024, 0.51, 0.011), at(u - 0.01, 0.51, 0.011), PAPER);
          }
        } else {
          this.panel(at(0.41, 0.124, 0.006), at(0.79, 0.08, 0.006), at(0.84, 0.204, 0.006), at(0.462, 0.273, 0.006), CHROME);
        }
      }
      const hem = face(start, 6);
      this.rod(hem, point(1, 0), 0.007, band);
      for (let h = 0; h < 2; h++) this.rod(point(count, h), point(count, h + 1), 0.014, piped);
      const [a, b, c] = point(count, 1);
      this.box(a, b - 0.019, c, 0.046, 0.038, 0.042, CHROME);
      this.rod([a, b, c], [a + 0.025 * s, b - 0.103, c + 0.03], 0.009, piped);
      // Peg the lower seam to the groundsheet, with bright tension adjusters.
      const hook = face(s > 0 ? 10 : 2, 6);
      const corner: P = [x + s * 1.057, MAT, 1.463];
      this.rod(hook, corner, 0.006, PAPER);
      this.rod(mix(hook, corner, 0.72), mix(hook, corner, 0.79), 0.013, piped);
    }
    // A small towel pegged to a cord at the Lucerne. The middle of the line dips under its weight.
    if (id === 2) {
      const a = face(2, 6), b = face(10, 6);
      const tied = (u: number): P => {
        const [x, y, z] = mix(a, b, u), sag = 4 * u * (1 - u);
        return [x, y - sag * 0.045, z + sag * 0.104];
      };
      const cord = [0, 0.209, 0.39, 0.7, 1];
      for (let k = 1; k < cord.length; k++) this.rod(tied(cord[k - 1]), tied(cord[k]), 0.005, PAPER);
      for (const t of [cord[1], cord[2]]) {
        const [a, b, c] = tied(t);
        this.box(a, b - 0.042, c, 0.023, 0.069, 0.035, 0xcb985a);
      }
      const line = (i: number, down: number, bias = 0): P => {
        const [a, b, c] = tied(0.19 + 0.055 * i);
        return [a + 0.026 * down, b - down * (0.296 + 0.011 * Math.sin(i * 2)), c + (i % 2 ? 0.027 : 0.004) * down + bias];
      };
      for (let i = 0; i < 4; i++) {
        this.print('fly', line(i, 1), line(i + 1, 1), line(i + 1, 0), line(i, 0), i / 4, (i + 1) / 4, 0.2, 1, [5.6, 4.7, 3.4]);
        for (const v of [0.75, 0.85]) this.panel(line(i, v, 0.005), line(i, v + 0.045, 0.005), line(i + 1, v + 0.045, 0.005), line(i + 1, v, 0.005), CLAY);
      }
    }
    this.kit(id, x, centre, band);
  }

  private tin(x: number, y: number, z: number, h: number, colour: number) {
    const r = 0.049;
    this.rod([x, y, z], [x, y + h, z], r, colour, 8);
    this.rod([x, y + h - 0.014, z], [x, y + h, z], r + 0.003, CHROME, 8);
    this.cap('y', [x, y + h, z], r, TAR);
    if (h > 0.15) {
      this.rod([x, y + h, z], [x, y + h + 0.04, z], 0.037, CHROME, 8);
      this.cap('y', [x, y + h + 0.04, z], 0.037, CHROME);
    } else {
      const a: P = [x + 0.077, y + h * 0.51, z];
      this.rod([x + 0.042, y + h - 0.016, z], a, 0.008, colour);
      this.rod([x + 0.042, y + 0.018, z], a, 0.008, colour);
    }
  }

  private pack(x: number, y: number, z: number, colour: number) {
    this.cushion(x, y, z, 0.33, 0.39, 0.21, colour);
    this.cushion(x, y + 0.27, z, 0.343, 0.129, 0.241, 0x53483a);
    for (const s of [-1, 1]) {
      const u = x + s * 0.106;
      this.rod([u, y + 0.054, z + 0.096], [u, y + 0.338, z + 0.126], 0.012, TAR);
      this.box(u, y + 0.236, z + 0.116, 0.034, 0.031, 0.018, CHROME);
      this.rod([x + s * 0.06, y + 0.38, z], [x, y + 0.445, z], 0.013, TAR);
    }
    this.box(x, y + 0.07, z + 0.099, 0.174, 0.138, 0.057, TAR);
    const front = z + 0.131;
    this.print('peaks', [x - 0.063, y + 0.091, front], [x + 0.049, y + 0.083, front],
      [x + 0.056, y + 0.18, front], [x - 0.056, y + 0.188, front]);
  }

  private radio(x: number, y: number, z: number) {
    this.box(x, y, z, 0.323, 0.197, 0.138, 0x803521);
    this.box(x, y + 0.016, z + 0.06, 0.292, 0.162, 0.025, 0x282729);
    this.cap('z', [x - 0.06, y + 0.096, z + 0.075], 0.069, PAPER, 12);
    this.cap('z', [x - 0.06, y + 0.096, z + 0.078], 0.055, 0x545453, 12);
    this.box(x + 0.079, y + 0.116, z + 0.074, 0.111, 0.044, 0.009, 0xe89a41);
    for (let i = 0; i < 6; i++) {
      const u = x + 0.037 + 0.016 * i;
      this.panel([u, y + 0.124, z + 0.08], [u + 0.004, y + 0.124, z + 0.08],
        [u + 0.004, y + 0.145, z + 0.08], [u, y + 0.145, z + 0.08], i === 2 ? CLAY : TAR);
    }
    for (const h of [-0.028, -0.014, 0, 0.014, 0.028]) {
      const b = y + 0.093 + h;
      this.panel([x - 0.098, b, z + 0.081], [x - 0.022, b, z + 0.081], [x - 0.022, b + 0.006, z + 0.081], [x - 0.098, b + 0.006, z + 0.081], TAR);
    }
    for (const side of [-1, 1]) {
      const a = x + side * 0.11;
      this.box(a, y + 0.19, z, 0.016, 0.061, 0.02, CHROME);
      this.cap('z', [x + 0.078 + side * 0.031, y + 0.062, z + 0.077], 0.021, CHROME);
    }
    this.box(x, y + 0.251, z, 0.236, 0.014, 0.022, TAR);
    this.rod([x + 0.138, y + 0.19, z], [x + 0.309, y + 0.283, z], 0.005, CHROME);
  }

  private boots(x: number, y: number, z: number) {
    for (const s of [-1, 1]) {
      const a = x + s * 0.062, b = z + s * 0.016;
      this.box(a, y, b, 0.108, 0.026, 0.253, TAR);
      this.cushion(a, y + 0.023, b, 0.115, 0.091, 0.25, 0x9c5729);
      this.box(a, y + 0.075, b - 0.06, 0.11, 0.124, 0.128, 0x834521);
      this.box(a, y + 0.19, b - 0.06, 0.119, 0.03, 0.138, 0x3c3025);
      for (const h of [0.091, 0.123, 0.155]) this.box(a, y + h, b + 0.008, 0.068, 0.009, 0.014, PAPER);
    }
  }

  private kit(id: number, x: number, centre: number, band: number) {
    // A folded cover and pillow visible through the opening. Keep the thresholds free.
    const side = x < centre ? -1 : 1;
    this.cushion(x, MAT, 0.764, 1.83, 0.157, 0.741, band);
    this.cushion(x - side * 0.442, 0.201, 0.735, 0.47, 0.16, 0.335, 0x938976);
    if (id === 1 || id === 5 || id === 6) {
      this.drape(centre + side * 0.135, 0.924, 1.175, 0.266, 0.137, 0.67, id === 6 ? 'wool' : 'plaid');
    } else if (id !== 3) {
      this.roll(centre, 0.225, 0.998, 0.517, 0.079, id === 0 ? CLAY : 0x557048);
    }
    const a = x + side * 0.583, floor = MAT;
    if (id === 0 || id === 5) this.pack(a, floor, 1.331, id ? 0x315466 : 0xb15c29);
    if (id === 1 || id === 4) this.boots(a, floor, 1.325);
    if (id === 2) this.roll(a, floor, 1.335, 0.545, 0.118, 0xca853d);
    if (id === 3) this.radio(a, floor, 1.37);
    if (id === 6) this.tin(a, floor, 1.361, 0.252, CLAY);
    if (id === 0 || id === 2 || id === 6) this.tin(x - side * 0.57, floor, 1.365, 0.098, id ? TEAL : PAPER);
  }

  // The same two weaves appear on the cots, inside the tents and over a cart rail.
  private drape(x: number, back: number, front: number, top: number, bottom: number, width: number, tile: 'plaid' | 'wool') {
    const n = width < 1 ? 5 : 11;
    const fold = (i: number, row: number): P => {
      const u = i / n, c = Math.cos(i * 2.3), s = Math.sin(i * 0.61);
      const a = x + (u - 0.5) * width;
      if (row === 0) return [a, top - 0.039 + 0.01 * s, back];
      if (row === 1) return [a, top + 0.011 * c, 0.5 * (front + back)];
      if (row === 2) return [a, top - 0.01 + 0.012 * s, front - 0.056];
      if (row === 3) return [a, top - 0.049 + 0.011 * c, front + 0.01 * s];
      return [a + 0.014 * c, bottom + 0.024 * s, front + 0.012 * c];
    };
    const rows = [1, 0.67, 0.42, 0.32, 0];
    for (let i = 0; i < n; i++) for (let k = 0; k < 4; k++) {
      this.print(tile, fold(i, k + 1), fold(i + 1, k + 1), fold(i + 1, k), fold(i, k),
        i / n, (i + 1) / n, rows[k + 1], rows[k]);
    }
    if (width > 1) for (const edge of [0, n]) {
      const tuck = (k: number): P => {
        if (k === 3) return fold(edge, 4);
        const [a, , c] = fold(edge, k);
        return [a + (edge === 0 ? 0.025 : -0.025), bottom + 0.061, c];
      };
      for (let k = 0; k < 3; k++) {
        const from = edge === 0 ? k + 1 : k, to = edge === 0 ? k : k + 1;
        this.print(tile, tuck(from), fold(edge, from), fold(edge, to), tuck(to),
          edge ? 0.89 : 0.11, edge ? 1 : 0, rows[from], rows[to]);
      }
    }
  }

  private crate(x: number, y: number, z: number, width: number, h: number, depth: number, label: boolean) {
    this.box(x, y, z, width, h, depth, 0xb48450);
    const edge = z + depth / 2;
    for (const s of [-1, 1]) {
      const a = x + s * width * 0.34;
      this.box(a, y, edge, 0.031, h + 0.003, 0.007, 0xc6ad80);
      this.box(a, y + h, z, 0.03, 0.004, depth, 0x98774d);
    }
    const end = edge + 0.004, u = width * 0.236;
    if (label) {
      this.print('fruit', [x - u, y + h * 0.22, end], [x + u, y + h * 0.22, end],
        [x + u, y + h * 0.81, end], [x - u, y + h * 0.81, end]);
    } else {
      this.box(x, y + h, z, width, 0.003, 0.062, 0xc6aa77);
      this.box(x, y + h * 0.577, end, 0.225, 0.076, 0.003, PAPER);
      for (let i = 0; i < 10; i++) {
        const a = x - 0.092 + 0.011 * i, b = a + (i % 3 ? 0.007 : 0.004), c = y + h * 0.615, d = end + 0.003;
        this.panel([a, c, d], [b, c, d], [b, c + 0.041, d], [a, c + 0.041, d], TAR);
      }
    }
  }

  private leaves(x: number, y: number, z: number) {
    tube(this.g, [x, y, z], [x, y + 0.1, z], 0.07, 0.094, 8, rgb(0xb76538));
    this.cap('y', [x, y + 0.1, z], 0.094, 0x342b24);
    for (let i = 0; i < 11; i++) {
      const a = 2.4 * i, u = Math.sin(a), v = Math.cos(a), r = 0.141 - 0.006 * i;
      const h = 0.149 + i * 0.009;
      const first: P = [x, y + 0.092, z], tip: P = [x + r * u, y + h, z + r * v];
      const mid: P = [x + 0.58 * r * u, y + h + 0.017, z + 0.58 * r * v];
      for (const s of [-1, 1]) {
        const edge: P = [mid[0] + s * v * 0.024, mid[1] - 0.017, mid[2] - s * u * 0.024];
        const tint = rgb(s > 0 ? 0x7b993d : 0x496734);
        this.g.tri(...first, ...edge, ...mid, TRI, tint);
        this.g.tri(...mid, ...edge, ...tip, TRI, tint);
      }
    }
  }

  cart(x: number): void {
    const id = this.cartIndex++;
    const z = 0.455;
    const handle = [0x126a62, CLAY, 0x254967, 0xc78e2a, 0x85252d, TEAL][id]!;
    // Low-slung, tapering wire basket. Keep the underside and both axles visible between the wheels.
    for (const s of [-1, 1]) {
      const b = z + s * 0.242;
      for (const t of [-1, 1]) {
        const a = x + t * 0.339;
        this.rod([a, 0.071, b - 0.031], [a, 0.071, b + 0.031], 0.071, TAR, 8);
        this.cap('z', [a, 0.071, b + 0.031], 0.071, 0x414344);
        this.cap('z', [a, 0.071, b + 0.033], 0.035, CHROME);
        this.box(a, 0.069, b, 0.028, 0.132, 0.035, 0x786552);
        this.rod([a, 0.183, b], [a - 0.079, 0.417, b], 0.018, CHROME);
      }
      this.rod([x - 0.363, 0.175, b], [x + 0.382, 0.175, b], 0.018, 0x695c4c);
      this.rod([x + 0.362, 0.17, b], [x - 0.288, 0.405, b], 0.012, CHROME);
      this.rod([x - 0.372, 0.375, b], [x - 0.47, 0.866, b], 0.015, CHROME);
      for (const y of [0.396, 0.546, 0.698]) {
        const u = (y - 0.396) / 0.302;
        const edge = z + s * (0.236 + u * 0.053), a = x + 0.367 + u * 0.068;
        this.rod([x - 0.388, y, edge], [a, y, edge], 0.012, y === 0.698 ? handle : y === 0.396 ? 0x7d7973 : CHROME);
        const end = s < 0 ? x - 0.388 : a;
        this.rod([end, y, z - 0.236 - u * 0.053], [end, y, z + 0.236 + u * 0.053], 0.011, CHROME);
      }
      for (let i = 0; i < 11; i++) {
        const a = x - 0.388 + i * 0.0755, c = a + i * 0.0068;
        this.panel([a - 0.006, 0.396, z + s * 0.236], [a + 0.006, 0.396, z + s * 0.236],
          [c + 0.006, 0.7, z + s * 0.29], [c - 0.006, 0.7, z + s * 0.29], (id + i) % 7 === 2 ? 0x806a50 : CHROME);
      }
      for (let i = -3; i <= 3; i++) {
        const a = s < 0 ? x - 0.388 : x + 0.367;
        const c = a + (s < 0 ? 0 : 0.068), b = z + 0.058 * i, d = z + 0.072 * i;
        this.panel([a, 0.396, b - 0.006], [a, 0.396, b + 0.006], [c, 0.7, d + 0.006], [c, 0.7, d - 0.006], CHROME);
      }
    }
    this.rod([x - 0.47, 0.863, z - 0.284], [x - 0.47, 0.863, z + 0.284], 0.026, handle, 8);
    for (const s of [-1, 1]) this.cap('z', [x - 0.47, 0.863, z + s * 0.284], 0.026, TAR);
    if (id % 2 === 0) for (const t of [0.133, 0.162]) this.rod([x - 0.47, 0.863, z + t], [x - 0.47, 0.863, z + t + 0.023], 0.029, 0xbab09b, 8);
    this.box(x, 0.386, z, 0.746, 0.027, 0.48, 0x454e50);
    // The original three parcels' size and palette draws also keep later shops and flyaway papers unchanged.
    const parcel = () => ({ h: this.rng.range(0.17, 0.281), cloth: this.rng.pick([0xb88943, 0x415555, 0x814438]) });
    const a = parcel(), b = parcel(), c = parcel();
    const high = 0.413;
    if (id === 1 || id === 4) {
      // A repair delivery at North Star, sleeves of unsorted records beside Elm Exchange.
      this.crate(x - 0.02, high, z, 0.71, 0.276, 0.443, id === 4);
      if (id === 1) {
        this.radio(x - 0.123, 0.693, 0.533);
        this.tin(x + 0.2, 0.693, 0.489, 0.193, a.cloth);
      } else {
        for (let i = 0; i < 7; i++) this.box(x - 0.13, 0.69, 0.298 + 0.053 * i, 0.284, 0.264 - 0.007 * i, 0.049, i % 2 ? b.cloth : PAPER);
        this.print('peaks', [x - 0.271, 0.695, 0.643], [x + 0.011, 0.695, 0.643], [x + 0.011, 0.91, 0.643], [x - 0.271, 0.91, 0.643]);
        this.leaves(x + 0.194, 0.695, z);
      }
    } else {
      const loaded = id === 0 || id === 5;
      const left = a.h * 0.25 + (loaded ? 0.246 : 0.197), right = b.h * 0.25 + (loaded ? 0.246 : 0.197);
      this.cushion(x - 0.186, high, z, 0.35, left, 0.437, a.cloth);
      this.cushion(x + 0.187, high, z, 0.345, right, 0.437, b.cloth);
      if (loaded) {
        this.roll(x - 0.039, 0.692, 0.356, 0.623, 0.115, id ? CLAY : TEAL);
        this.drape(x + (id ? 0.143 : -0.148), 0.431, 0.767, 0.801, 0.423, 0.356, id ? 'plaid' : 'wool');
        this.tin(x + (id ? -0.219 : 0.211), high + (id ? left : right) * 0.94, 0.557, c.h - 0.035, CHROME);
      } else {
        this.crate(x + 0.066, 0.649, z, 0.547, 0.222, 0.44, id === 2);
        for (const u of [-0.143, 0.154]) this.rod([x + u, 0.176, z - 0.24], [x + u, 0.176, z + 0.24], 0.011, CHROME);
        this.roll(x - 0.01, 0.192, z, 0.41, 0.089, c.cloth);
        if (id === 2) this.tin(x + 0.157, 0.875, 0.51, 0.107, PAPER);
        else this.cushion(x + 0.071, 0.873, z, 0.412, 0.121, 0.31, 0x424763);
      }
    }
  }

  bed(x: number): void {
    const right = this.bedIndex++ === 0;
    const s = right ? 1 : -1;
    this.box(x, 0, 0.505, 1.877, 0.031, 0.742, 0x57452e);
    for (let i = -2; i <= 2; i++) this.box(x + i * 0.369, 0.031, 0.501, 0.36, 0.01, 0.701, 0x927452);
    this.cushion(x, 0.041, 0.492, 1.831, 0.119, 0.682, right ? 0x3b5659 : 0x334154);
    this.cushion(x + s * 0.634, 0.131, 0.49, 0.426, 0.155, 0.603, right ? 0x93a8a0 : 0xc2b495, 0x77624a);
    this.cushion(x - s * 0.224, 0.129, 0.503, 1.318, 0.109, 0.65, right ? 0x853526 : 0xa26c4e);
    this.drape(x - s * 0.225, 0.159, 0.85, 0.276, 0.073, 1.307, right ? 'plaid' : 'wool');
    if (right) {
      // Folded work trousers, a patch pocket and brass studs.
      this.cushion(x - 0.413, 0.258, 0.505, 0.326, 0.062, 0.467, 0x243547, TAR);
      this.box(x - 0.413, 0.306, 0.357, 0.282, 0.019, 0.061, 0x6e5343);
      this.box(x - 0.336, 0.314, 0.482, 0.098, 0.011, 0.121, 0x39546d);
      for (const u of [-0.38, -0.298]) this.box(x + u, 0.325, 0.435, 0.01, 0.004, 0.01, 0xd6a954);
    } else {
      // A borrowed book left open on a postcard of the inlet.
      const page = (u: number, v: number, h: number): P => [x + 0.19 + u + 0.17 * v, h, 0.505 + v - 0.17 * u];
      for (const t of [-1, 1]) {
        const a = t * 0.137;
        this.panel(page(0, 0.107, 0.277), page(a, 0.107, 0.282), page(a, -0.107, 0.282), page(0, -0.107, 0.277), 0x803b25);
        this.panel(page(0, 0.101, 0.296), page(a, 0.101, 0.309), page(a, -0.1, 0.309), page(0, -0.1, 0.296), PAPER);
        this.panel(page(a, 0.101, 0.282), page(a, -0.1, 0.282), page(a, -0.1, 0.309), page(a, 0.101, 0.309), 0xb28c60);
        this.panel(page(0, 0.101, 0.277), page(a, 0.101, 0.282), page(a, 0.101, 0.309), page(0, 0.101, 0.296), 0xc49c70);
      }
      for (let i = 0; i < 9; i++) {
        const v = -0.073 + 0.017 * i, end = i === 8 ? 0.062 : 0.109;
        this.panel(page(0.022, v, 0.301), page(end, v, 0.31), page(end, v + 0.006, 0.31), page(0.022, v + 0.006, 0.301), 0x6f513a);
      }
      this.print('peaks', page(-0.132, 0.064, 0.312), page(-0.013, 0.055, 0.302), page(-0.025, -0.07, 0.302), page(-0.144, -0.061, 0.312));
    }
  }
}
