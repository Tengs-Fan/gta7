// What has been left standing about Dry Creek and the farms, where somebody would have put it: pallets, drums, tyres, sacks,
// crates, stacked firewood and planks against the back and side walls, spare posts by the barns, and the culvert that
// carries the ditch under every farm's drive. Drawn alone: nothing of it is in the sim, so all of it is low or stands
// against a wall. Places by hashes of where it is, with no roll of the sim's or the other builders' dice.

import { hashInts, type Rect } from '../../world/layout';
import type { RGB } from '../geo';
import { beam } from './farms';
import { face, type V } from './parts';
import { DIRT_Y, type PlacePieces, type PlacesKit } from './kit';
import type { CountryView } from './index';

const PALLET: RGB = [0.33, 0.27, 0.19];
const PLANK: RGB = [0.36, 0.29, 0.2];
const LOG: RGB = [0.24, 0.18, 0.12];
const CUT: RGB = [0.47, 0.36, 0.22];
const RUBBER: RGB = [0.028, 0.028, 0.03];
const SACK: RGB = [0.5, 0.43, 0.3];
const PIPE: RGB = [0.33, 0.34, 0.34];
const DRUMS: readonly RGB[] = [[0.08, 0.16, 0.27], [0.33, 0.09, 0.05], [0.2, 0.22, 0.16], [0.36, 0.17, 0.07]];

const scaled = (c: RGB, k: number): RGB => [c[0] * k, c[1] * k, c[2] * k];

/** A spot on the ground and the way out from the wall behind it: `p(a, y, o)` is `a` m along the wall, `y` m up and `o` m out from there. */
class Spot {
  private readonly c: number;
  private readonly s: number;
  constructor(readonly g: PlacePieces['plain'], readonly x: number, readonly y: number, readonly z: number, out: number, private readonly seed: number) {
    this.c = Math.cos(out);
    this.s = Math.sin(out);
  }

  /** A share (0..1) of its own. */
  u(k: number): number {
    return hashInts(this.seed, k, 77) / 4294967296;
  }

  p(a: number, y: number, o: number): V {
    return [this.x + a * this.c + o * this.s, this.y + y, this.z - a * this.s + o * this.c];
  }

  /** A box about (a, y, o), `w` along, `h` up and `d` out, turned by `yaw`. */
  box(a: number, y: number, o: number, w: number, h: number, d: number, color: RGB, yaw = 0): void {
    const [c, s] = [Math.cos(yaw), Math.sin(yaw)];
    const at = (i: number, j: number, k: number): V => this.p(a + (i * w * c + k * d * s) / 2, y + (j * h) / 2, o + (k * d * c - i * w * s) / 2);
    const way = (i: number, k: number, up: number): V => {
      const [q, r] = [this.p(0, 0, 0), this.p(i * c + k * s, 0, k * c - i * s)];
      return [r[0] - q[0], up, r[2] - q[2]];
    };
    face(this.g, at(-1, 1, -1), at(1, 1, -1), at(1, 1, 1), at(-1, 1, 1), [0, 1, 0], color);
    for (const k of [-1, 1]) face(this.g, at(-1, -1, k), at(1, -1, k), at(1, 1, k), at(-1, 1, k), way(0, k, 0), scaled(color, 0.9));
    for (const i of [-1, 1]) face(this.g, at(i, -1, -1), at(i, -1, 1), at(i, 1, 1), at(i, 1, -1), way(i, 0, 0), scaled(color, 0.84));
  }

  /** A solid of revolution upright at (a, o): [height, radius] from its foot up, closed on top. */
  turned(a: number, o: number, rings: ReadonlyArray<readonly [number, number]>, n: number, color: RGB, top: RGB): void {
    for (let k = 0; k < n; k++) {
      const [t0, t1] = [(k / n) * Math.PI * 2, ((k + 1) / n) * Math.PI * 2];
      const at = (t: number, [y, r]: readonly [number, number]): V => this.p(a + Math.cos(t) * r, y, o + Math.sin(t) * r);
      const [m0, m1] = [this.p(0, 0, 0), this.p(Math.cos((t0 + t1) / 2), 0, Math.sin((t0 + t1) / 2))];
      for (let i = 1; i < rings.length; i++) face(this.g, at(t0, rings[i - 1]!), at(t1, rings[i - 1]!), at(t1, rings[i]!), at(t0, rings[i]!), [m1[0] - m0[0], 0.01, m1[2] - m0[2]], scaled(color, i % 2 ? 1 : 0.86));
      const last = rings.at(-1)!;
      const mid = this.p(a, last[0], o);
      face(this.g, mid, at(t0, last), at(t1, last), mid, [0, 1, 0], top);
    }
  }

  /** A round log from (a0, y, o0) to (a1, y, o1). */
  log(a0: number, o0: number, a1: number, o1: number, y: number, r: number, color: RGB, cut: RGB = CUT, ends: 1 | 2 = 2): void {
    const len = Math.hypot(a1 - a0, o1 - o0);
    const [ax, ox] = [(a1 - a0) / len, (o1 - o0) / len];
    const n = 8;
    const ring = (a: number, o: number, t: number): V => this.p(a - ox * Math.cos(t) * r, y + Math.sin(t) * r, o + ax * Math.cos(t) * r);
    const at0 = this.p(0, 0, 0);
    const out = (a: number, h: number, o: number): V => {
      const q = this.p(a, h, o);
      return [q[0] - at0[0], q[1] - at0[1], q[2] - at0[2]];
    };
    for (let k = 0; k < n; k++) {
      const [t0, t1] = [(k / n) * Math.PI * 2, ((k + 1) / n) * Math.PI * 2];
      const tm = (t0 + t1) / 2;
      face(this.g, ring(a0, o0, t0), ring(a1, o1, t0), ring(a1, o1, t1), ring(a0, o0, t1), out(-ox * Math.cos(tm), Math.sin(tm), ax * Math.cos(tm)), color);
      // The saw's face inside a rim of bark.
      const rim = (a: number, o: number, t: number): V => this.p(a - ox * Math.cos(t) * r * 0.86, y + Math.sin(t) * r * 0.86, o + ax * Math.cos(t) * r * 0.86);
      for (const [a, o, w] of ([[a1, o1, 1], [a0, o0, -1]] as const).slice(0, ends)) {
        face(this.g, this.p(a, y, o), rim(a, o, t0), rim(a, o, t1), this.p(a, y, o), out(ax * w, 0, ox * w), scaled(cut, k % 3 ? 1 : 0.88));
        face(this.g, rim(a, o, t0), ring(a, o, t0), ring(a, o, t1), rim(a, o, t1), out(ax * w, 0, ox * w), scaled(color, 0.6));
      }
    }
  }
}

function pallets(s: Spot): void {
  const n = 1 + Math.floor(s.u(1) * 3);
  for (let k = 0; k < n; k++) {
    const yaw = (s.u(10 + k) - 0.5) * 0.2;
    const y = k * 0.145;
    const tone = scaled(PALLET, 0.75 + 0.5 * s.u(20 + k));
    for (const o of [0.16, 0.7, 1.24]) s.box(0, y + 0.05, o, 1.2, 0.09, 0.09, scaled(tone, 0.7), yaw);
    for (let b = 0; b < 7; b++) if (s.u(30 + k * 7 + b) > 0.07) s.box(-0.54 + b * 0.18, y + 0.115, 0.7, 0.12, 0.022, 1.2, scaled(tone, 0.85 + 0.3 * s.u(60 + b + k)), yaw);
  }
}

function drums(s: Spot): void {
  const n = 1 + Math.floor(s.u(1) * 3);
  for (let k = 0; k < n; k++) {
    const c = DRUMS[Math.floor(s.u(4 + k) * DRUMS.length)]!;
    s.turned(-0.62 * (n - 1) / 2 + k * 0.64, 0.36 + 0.12 * s.u(8 + k), [[0, 0.285], [0.29, 0.285], [0.3, 0.3], [0.32, 0.285], [0.58, 0.285], [0.59, 0.3], [0.61, 0.285], [0.87, 0.285], [0.88, 0.27]], 12, c, scaled(c, 0.7));
  }
}

function tyres(s: Spot): void {
  const n = 2 + Math.floor(s.u(1) * 3);
  for (let k = 0; k < n; k++) {
    const y = k * 0.2;
    const [a, o] = [(s.u(5 + k) - 0.5) * 0.14, 0.45 + (s.u(9 + k) - 0.5) * 0.12];
    s.turned(a, o, [[y, 0.27], [y + 0.03, 0.335], [y + 0.17, 0.335], [y + 0.2, 0.27], [y + 0.2, 0.19], [y + 0.12, 0.18]], 12, RUBBER, [0.012, 0.012, 0.012]);
  }
}

function sacks(s: Spot): void {
  for (let k = 0; k < 5; k++) {
    const [row, i] = k < 3 ? [0, k] : [1, k - 2.5];
    const yaw = (s.u(k + 3) - 0.5) * 0.3;
    const c = scaled(SACK, 0.8 + 0.35 * s.u(k + 12));
    s.box(-0.6 + i * 0.6, 0.09 + row * 0.17, 0.42, 0.54, 0.13, 0.66, c, yaw);
    s.box(-0.6 + i * 0.6, 0.09 + row * 0.17, 0.42, 0.44, 0.19, 0.56, c, yaw);
  }
}

function crates(s: Spot): void {
  for (const [a, y, o, k] of [[-0.3, 0, 0.35, 0], [0.34, 0, 0.4, 1], [-0.22, 0.42, 0.36, 2]] as const) {
    if (k === 2 && s.u(2) < 0.4) continue;
    const yaw = (s.u(5 + k) - 0.5) * 0.4;
    const c = scaled(PLANK, 0.7 + 0.5 * s.u(9 + k));
    s.box(a, y + 0.2, o, 0.48, 0.36, 0.38, scaled(c, 0.35), yaw);
    for (const q of [0.06, 0.2, 0.34]) s.box(a, y + q, o, 0.53, 0.1, 0.43, c, yaw);
  }
}

function firewood(s: Spot): void {
  for (let r = 0; r < 5; r++) for (let k = 0; k < 13 - (r > 3 ? 4 : 0); k++) {
    const u = s.u(r * 20 + k);
    s.log(-1.15 + k * 0.18 + (r % 2) * 0.09, 0.05 + 0.04 * u, -1.15 + k * 0.18 + (r % 2) * 0.09, 0.44 + 0.16 * s.u(r * 20 + k + 101), 0.09 + r * 0.155, 0.066 + 0.03 * u, scaled(LOG, 0.6 + 0.5 * u), scaled(s.u(r * 20 + k + 202) < 0.35 ? [0.3, 0.27, 0.23] : CUT, 0.55 + 0.5 * s.u(r * 20 + k + 303)), 1);
  }
}

function planks(s: Spot): void {
  for (let k = 0; k < 4; k++) {
    const a = -0.4 + k * 0.24 + s.u(k) * 0.1;
    const foot = 0.45 + 0.25 * s.u(k + 5);
    beam(s.g, s.p(a, 0.02, foot), s.p(a + (s.u(k + 9) - 0.5) * 0.3, 2 + 0.6 * s.u(k + 14), 0.06), 0.1, scaled(PLANK, 0.7 + 0.55 * s.u(k + 20)));
  }
}

function posts(s: Spot): void {
  for (let r = 0; r < 3; r++) for (let k = 0; k < 6 - r; k++) {
    const o = 0.3 + k * 0.16 + r * 0.08;
    const slip = (s.u(r * 7 + k) - 0.5) * 0.3;
    s.log(-0.95 + slip, o, 0.95 + slip, o + 0.03 * s.u(k + 30), 0.08 + r * 0.135, 0.07, scaled([0.3, 0.28, 0.24], 0.7 + 0.5 * s.u(r * 7 + k + 40)));
  }
}

const YARD = [pallets, drums, tyres, posts, firewood, planks, crates] as const;
const SHOP = [pallets, crates, drums, sacks, planks, firewood, tyres] as const;

/** Things against the sides of `r` that `sides` names (0 south, 1 east, 2 north, 3 west), one every eight metres or so. */
function around(view: CountryView, p: PlacePieces, r: Rect, sides: readonly number[], kinds: readonly ((s: Spot) => void)[], up: number): void {
  const corners = [[r.minX, r.maxZ], [r.maxX, r.maxZ], [r.maxX, r.minZ], [r.minX, r.minZ]] as const;
  for (const side of sides) {
    const [[ax, az], [bx, bz]] = [corners[side]!, corners[(side + 1) % 4]!];
    const len = Math.hypot(bx - ax, bz - az);
    for (let at = 2.2, k = 0; at < len - 2; k++) {
      const h = hashInts(Math.round(ax + bx), Math.round(az + bz), side * 31 + k);
      const t = at / len;
      const [x, z] = [ax + (bx - ax) * t, az + (bz - az) * t];
      at += 4 + ((h >>> 8) & 255) / 42;
      const s = new Spot(p.plain, x, view.world.groundHeight(x, z) + up, z, side * (Math.PI / 2), h);
      const out = s.p(0, 0, 1.2);
      if (view.world.isOnRoad(out[0], out[2])) continue;
      kinds[h % kinds.length]!(s);
    }
  }
}

export function buildClutter(view: CountryView, kit: PlacesKit): void {
  const c = view.world.layout.country;
  const town = kit.place('dry-creek-clutter');
  for (const s of c.places.town.stores) around(view, town, s.body, s.front === 'S' ? [1, 2, 3] : [0, 1, 3], SHOP, 0);
  const doors = { S: 0, E: 1, N: 2, W: 3 } as const;
  for (const f of c.farms.farmsteads) {
    const p = kit.place(`${f.id}-clutter`);
    around(view, p, f.barn, [0, 1, 2, 3].filter((k) => k !== doors[f.door]), YARD, DIRT_Y);
    // The ditch's pipe under the drive: its two ends out of their headwalls, a few stones at the foot of each.
    const [ax, az, bx, bz] = f.drive;
    const len = Math.hypot(bx - ax, bz - az);
    const [dx, dz] = [(bx - ax) / len, (bz - az) / len];
    for (let d = 0; d < 14; d += 0.5) {
      const [x, z] = [ax + dx * d, az + dz * d];
      if (view.world.isOnRoad(x, z)) continue;
      for (const w of [-1, 1]) {
        const at = d + 3.3;
        const [px, pz] = [ax + dx * at - dz * w * 3.7, az + dz * at + dx * w * 3.7];
        const s = new Spot(p.plain, px, view.world.groundHeight(px, pz), pz, Math.atan2(-dz * w, dx * w), hashInts(Math.round(px), Math.round(pz), 5));
        s.box(0, 0.13, -0.1, 1.9, 0.34, 0.2, [0.37, 0.36, 0.33]);
        s.turned(0, 0.02, [[0, 0.27], [0.31, 0.27]], 10, PIPE, [0.015, 0.015, 0.015]);
        for (let k = 0; k < 7; k++) s.box(-0.9 + k * 0.3 + 0.1 * s.u(k), 0.04, 0.4 + 0.35 * s.u(k + 9), 0.16 + 0.16 * s.u(k + 18), 0.12 + 0.12 * s.u(k + 27), 0.2, scaled([0.33, 0.31, 0.28], 0.7 + 0.5 * s.u(k + 36)), s.u(k + 45) * 3);
      }
      break;
    }
  }
}

