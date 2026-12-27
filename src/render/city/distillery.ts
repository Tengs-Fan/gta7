// The old distillery (world/distillery.ts) drawn: sheds of brick between piers with barred windows, shutters and round-headed
// doors, the chimney, the cobbled lane with its gutter, strings of lamps over it, barrels and bollards. Bricks, windows, slates
// and trim are those of the streets; only the cobbles are a surface of their own.

import * as THREE from 'three';
import { CURB_H } from '../../world/constants';
import { BARREL, BOLLARD, CHIMNEY, doorBay, SHED_BAY, SHED_PIER, type Distillery } from '../../world/distillery';
import type { Building } from '../../world/layout';
import { tierWalls, wallPoint, type TierWallFrame } from '../cityArchitecture';
import { GeoBuilder, scaleRgb, type RGB } from '../geo';
import { facadeSeed } from '../textures';
import { between, put, slab, Walls, type P3 } from './brickwork';
import { lampGlow, type BuildingUniforms } from './facadeShader';
import { roofPlane, scanned, type HouseBuilders } from './houses';
import { OLD_RED } from './gables';
import { ironFace } from './ironwork';
import type { NightLights } from './buildings';

type Frame = TierWallFrame;

const GREEN: RGB = [0.028, 0.075, 0.05];
const BLACK: RGB = [0.022, 0.023, 0.025];
const IRON: RGB = [0.02, 0.021, 0.023];
const STONE: RGB = [0.4, 0.36, 0.29];
const OAK: RGB = [0.2, 0.115, 0.06];
const SLATE: RGB = [0.5, 0.51, 0.56];
/** Building numbers whose windows come round-headed, their sashes green or black. */
const SEEDS = { green: [180, 47, 440], black: [150, 518, 733] } as const;

/** Half a pier's width, and how far out it stands (m). */
const PIER = { half: 0.27, out: SHED_PIER } as const;
/** From a storey's floor to its windows' foot, and from floor to floor (m). */
const FOOT = 0.75;
const STOREY = 3.7;
/** A door's half width, the height its arch springs from, and the arch's rise (m). */
const DOOR = { half: 1.1, spring: 2.45, rise: 0.75 } as const;
/** The strings' ends on the walls, how far they hang down in the middle, and their lamps. */
const STRING = { y: 5.3, sag: 0.95, lamps: 9 } as const;

/** The points of a door's arch from its left spring to its right one, `by` m larger all round. */
const arch = (s: number, y: number, by: number): Array<readonly [number, number]> => Array.from({ length: 9 }, (_, i) => {
  const a = Math.PI * (1 - i / 8);
  return [s + Math.cos(a) * (DOOR.half + by), y + DOOR.spring + Math.sin(a) * (DOOR.rise + by)] as const;
});

/** Two leaves of boards under a round head, in a ring of stone, on strap hinges. */
function shedDoor(g: GeoBuilder, f: Frame, s: number, y: number, c: RGB): void {
  const out: P3 = [-f.uz, 0, f.ux];
  const { half, spring } = DOOR;
  const p = (a: number, h: number, o: number): P3 => wallPoint(f, a, o, h);
  const head = arch(s, y, 0);
  const n = 8;
  for (let i = 0; i < n; i++) {
    // Boards, each a shade of its own, up to the arch over them.
    const [a, b] = [s - half + (2 * half * i) / n + 0.012, s - half + (2 * half * (i + 1)) / n - 0.012];
    const top = (v: number) => y + spring + DOOR.rise * Math.sqrt(Math.max(0, 1 - ((v - s) / half) ** 2));
    put(g, [p(a, y, 0.045), p(b, y, 0.045), p(b, top(b), 0.045), p(a, top(a), 0.045)], out, scaleRgb(c, 0.86 + 0.07 * ((i * 5) % 4)));
  }
  put(g, [p(s - half, y, 0.03), p(s + half, y, 0.03), p(s + half, y + spring, 0.03), p(s - half, y + spring, 0.03)], out, scaleRgb(c, 0.3));
  for (let i = 0; i + 1 < head.length; i++) put(g, [p(s, y + spring, 0.03), p(head[i]![0], head[i]![1], 0.03), p(head[i + 1]![0], head[i + 1]![1], 0.03)], out, scaleRgb(c, 0.3));
  for (const h of [0.45, 1.9]) for (const k of [-1, 1]) slab(g, f, Math.min(s + k * half, s + k * 0.25), Math.max(s + k * half, s + k * 0.25), 0.04, 0.07, y + h, y + h + 0.07, IRON);
  slab(g, f, s + 0.08, s + 0.12, 0.04, 0.11, y + 1.05, y + 1.35, IRON);
  const ring = arch(s, y, 0.24);
  for (let i = 0; i + 1 < head.length; i++) put(g, [p(head[i]![0], head[i]![1], 0.075), p(ring[i]![0], ring[i]![1], 0.075), p(ring[i + 1]![0], ring[i + 1]![1], 0.075), p(head[i + 1]![0], head[i + 1]![1], 0.075)], out, scaleRgb(STONE, 0.9 + 0.08 * (i % 3)));
  for (const k of [-1, 1]) slab(g, f, Math.min(s + k * half, s + k * (half + 0.24)), Math.max(s + k * half, s + k * (half + 0.24)), 0, 0.075, y, y + spring, STONE);
  slab(g, f, s - half - 0.2, s + half + 0.2, 0, 0.22, y - 0.04, y + 0.05, STONE);
}

/** Bars before a window and a shutter folded back on either side of it. */
function dressWindow(h: HouseBuilders, f: Frame, s: number, y: number, c: RGB, shutters: boolean): void {
  // (The opening in its patch: 1.31 by 1.96 m, its foot 0.22 m up.)
  const [w, lo, hi] = [0.6, y + 0.26, y + 2.05];
  ironFace(h.iron, 'pickets', wallPoint(f, s - w, 0.05, lo), wallPoint(f, s + w, 0.05, lo), wallPoint(f, s + w, 0.05, hi), wallPoint(f, s - w, 0.05, hi), IRON);
  if (!shutters) return;
  for (const k of [-1, 1]) {
    const [a, b] = k < 0 ? [s - 1.42, s - 0.82] : [s + 0.82, s + 1.42];
    slab(h.trim, f, a, b, 0, 0.055, lo - 0.05, hi + 0.12, c, true);
    for (const v of [0.2, 0.86, 1.55]) slab(h.trim, f, a + 0.04, b - 0.04, 0.05, 0.085, lo + v, lo + v + 0.11, scaleRgb(c, 1.25), true);
  }
}

/** A shed: `gable` ends included. */
export function drawShed(h: HouseBuilders, facing: GeoBuilder, b: Building): void {
  const t = b.tiers[0]!;
  const { lane, rise, green } = b.shed!;
  const paint = green ? GREEN : BLACK;
  const number = SEEDS[green ? 'green' : 'black'][b.id % 3]!;
  const [y0, eave] = [t.y0, t.y1];
  const shade = 0.92 + 0.12 * b.tint;
  const brick = scaleRgb(b.shed!.wall === 0 ? OLD_RED : [1, 1, 1], shade);
  const walls = new Walls(facing, brick, facadeSeed(eave + 9, number / 1000), y0);
  const floors = Math.max(1, Math.floor((eave - y0 - 0.4) / STOREY));
  const frames = tierWalls(t);
  for (const f of frames) {
    const along = f.ux === 0;
    const n = Math.max(2, Math.round(f.len / SHED_BAY));
    const step = f.len / n;
    const door = (i: number) => f.side === lane && doorBay(i);
    for (let k = 0; k < floors; k++) {
      const [a, c] = [y0 + k * STOREY, k === floors - 1 ? eave : y0 + (k + 1) * STOREY];
      const y = a + FOOT;
      const at = Array.from({ length: n }, (_, i) => i).filter((i) => (k > 0 || !door(i)) && (along || k < floors || n < 3)).map((i) => (i + 0.5) * step);
      walls.storey(f, 0, f.len, a, c, y, k, at);
      for (const s of at) dressWindow(h, f, s, y, paint, along && step > 3.4 && k < 2);
    }
    for (let i = 0; i < n; i++) if (door(i)) shedDoor(h.trim, f, (i + 0.5) * step, y0, paint);
    // Piers from the ground to a corbelled cornice, a stone plinth between them.
    for (let i = 0; i <= n; i++) {
      const s = Math.min(Math.max(i * step, PIER.half), f.len - PIER.half);
      walls.pier(f, s - PIER.half, s + PIER.half, 0, PIER.out, y0, eave - 0.6);
    }
    for (const [v, o] of [[0.6, 0.18], [0.4, 0.24], [0.2, 0.3]] as const) {
      const e = between(f, [-o, o], [f.len + o, o]);
      walls.rect(e, 0, e.len, eave - v, eave - v + 0.2);
      put(facing, [wallPoint(f, 0, 0, eave - v), wallPoint(f, f.len, 0, eave - v), wallPoint(f, f.len, o, eave - v), wallPoint(f, 0, o, eave - v)], [0, -1, 0], scaleRgb(brick, 0.6), () => [0, 1000]);
    }
    for (let i = 0; i < n; i++) if (!door(i)) slab(h.trim, f, i * step + PIER.half, (i + 1) * step - PIER.half, 0, 0.07, y0, y0 + 0.4, STONE);
    slab(h.trim, f, 0, f.len, 0, 0.05, eave - 1.0, eave - 0.86, STONE, true);
  }
  // The roof along the lane, its ends gables with a round light.
  const wl = frames.find((f) => f.side === lane)!;
  const deep = t.maxX - t.minX;
  const at = (s: number, o: number, y: number) => wallPoint(wl, s, o, y);
  const slope = rise / (deep / 2);
  const over = 0.45;
  roofPlane(h.shingles, [at(-0.32, over, eave - over * slope), at(wl.len + 0.32, over, eave - over * slope), at(wl.len + 0.32, -deep / 2, eave + rise), at(-0.32, -deep / 2, eave + rise)], SLATE);
  roofPlane(h.shingles, [at(-0.32, -deep - over, eave - over * slope), at(wl.len + 0.32, -deep - over, eave - over * slope), at(wl.len + 0.32, -deep / 2, eave + rise), at(-0.32, -deep / 2, eave + rise)], SLATE);
  slab(h.shingles, wl, -0.32, wl.len + 0.32, -deep / 2 - 0.16, -deep / 2 + 0.16, eave + rise - 0.08, eave + rise + 0.07, scaleRgb(SLATE, 0.75));
  slab(h.trim, wl, -0.3, wl.len + 0.3, over - 0.02, over + 0.11, eave - over * slope - 0.12, eave - over * slope + 0.01, IRON, true);
  for (const f of frames.filter((q) => q.ux !== 0)) {
    const m = f.len / 2;
    walls.blank(f, [[0, 0, eave], [f.len, 0, eave], [m, 0, eave + rise]]);
    const out: P3 = [-f.uz, 0, f.ux];
    const ring = (r: number, o: number, c: RGB) => {
      for (let i = 0; i < 12; i++) {
        const [a, e] = [(i * Math.PI) / 6, ((i + 1) * Math.PI) / 6];
        const y = eave + rise * 0.38;
        put(h.trim, [wallPoint(f, m, o, y), wallPoint(f, m + Math.cos(a) * r, o, y + Math.sin(a) * r), wallPoint(f, m + Math.cos(e) * r, o, y + Math.sin(e) * r)], out, c);
      }
    };
    ring(0.62, 0.03, STONE);
    ring(0.44, 0.045, [0.03, 0.036, 0.042]);
    // Boards along the rakes.
    for (const k of [-1, 1]) {
      const e = m + k * (m + over);
      put(h.trim, [wallPoint(f, e, 0.32, eave - over * slope - 0.22), wallPoint(f, m, 0.32, eave + rise - 0.22), wallPoint(f, m, 0.32, eave + rise + 0.02), wallPoint(f, e, 0.32, eave - over * slope + 0.02)], out, paint);
    }
  }
  facing.seed = 0;
}

/** What stands and hangs round the lane, and the chimney; `facing` is the dark brick's batch. All in the block's plan. */
export function drawDistillery(h: Pick<HouseBuilders, 'trim' | 'iron'>, facing: GeoBuilder, setts: GeoBuilder, lights: NightLights, d: Distillery): void {
  const { x, z } = d.chimney;
  const walls = new Walls(facing, [0.92, 0.9, 0.88], facadeSeed(60, 0.15), CURB_H);
  const round = (r0: number, r1: number, y0: number, y1: number): void => {
    const p = (k: number, r: number): readonly [number, number] => [x + Math.sin((k * Math.PI) / 8) * r, z + Math.cos((k * Math.PI) / 8) * r];
    for (let k = 0; k < 16; k++) {
      const [a, b, c, e] = [p(k, r0), p(k + 1, r0), p(k + 1, r1), p(k, r1)];
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
      const f: Frame = { side: 'S', x0: a[0], z0: a[1], ux: (b[0] - a[0]) / len, uz: (b[1] - a[1]) / len, len, u: 0 };
      const on = (q: readonly [number, number], y: number) => { const [dx, dz] = [q[0] - f.x0, q[1] - f.z0]; return [dx * f.ux + dz * f.uz, dz * f.ux - dx * f.uz, y] as const; };
      walls.blank(f, [on(a, y0), on(b, y0), on(c, y1), on(e, y1)]);
    }
  };
  const top = CURB_H + CHIMNEY.high;
  round(CHIMNEY.r + 0.15, CHIMNEY.r + 0.15, CURB_H, CURB_H + 1.4);
  round(CHIMNEY.r + 0.15, CHIMNEY.r, CURB_H + 1.4, CURB_H + 1.7);
  for (let k = 0; k < 4; k++) {
    const r = (t: number) => CHIMNEY.r + (CHIMNEY.top - CHIMNEY.r) * t;
    round(r(k / 4), r((k + 1) / 4), CURB_H + 1.7 + ((top - 3.2 - CURB_H) * k) / 4, CURB_H + 1.7 + ((top - 3.2 - CURB_H) * (k + 1)) / 4);
  }
  round(CHIMNEY.top, CHIMNEY.top + 0.12, top - 1.75, top - 1.55);
  round(CHIMNEY.top + 0.12, CHIMNEY.top + 0.28, top - 1.55, top - 1.0);
  round(CHIMNEY.top + 0.28, CHIMNEY.top + 0.2, top - 1.0, top);

  // The cobbles, courses across the lane, with a gutter of longer stones down the middle and slabs along the walls.
  const y = CURB_H + 0.02;
  const { lane } = d;
  const mid = (lane.minX + lane.maxX) / 2;
  setts.flat(lane.minX + 0.5, lane.minZ, lane.maxX - 0.5, lane.maxZ, y, { kind: 'world', scale: 2.4 }, [2.3, 2.15, 1.95]);
  for (const w of d.ways) setts.flat(w.minX, w.minZ, w.maxX, w.maxZ, y - 0.004, { kind: 'world', scale: 2.4 }, [2.1, 2.0, 1.85]);
  setts.flat(mid - 0.22, lane.minZ, mid + 0.22, lane.maxZ, y + 0.006, { kind: 'world', scale: 1.7 }, [1.75, 1.66, 1.52]);
  const open = (v: number) => d.ways.some((w) => v > w.minZ && v < w.maxZ);
  for (const [a, b] of [[lane.minX, lane.minX + 0.5], [lane.maxX - 0.5, lane.maxX]] as const) {
    for (let v = lane.minZ; v < lane.maxZ - 0.3; v += 1.2) h.trim.box(a, CURB_H, v + 0.006, b, y + 0.012, Math.min(v + 1.194, lane.maxZ), { uv: { kind: 'unit' }, color: scaleRgb([0.34, 0.32, 0.29], open(v) ? 0.85 : 0.92 + 0.05 * (Math.round(v * 3) % 3)) });
  }

  const drum = (px: number, pz: number, rings: ReadonlyArray<readonly [r: number, y: number, c: RGB]>, sides: number): void => {
    const p = (k: number, r: number, q: number): P3 => [px + Math.cos((k * 2 * Math.PI) / sides) * r, CURB_H + q, pz + Math.sin((k * 2 * Math.PI) / sides) * r];
    for (let i = 0; i + 1 < rings.length; i++) for (let k = 0; k < sides; k++) {
      const a = ((k + 0.5) * 2 * Math.PI) / sides;
      put(h.trim, [p(k, rings[i]![0], rings[i]![1]), p(k + 1, rings[i]![0], rings[i]![1]), p(k + 1, rings[i + 1]![0], rings[i + 1]![1]), p(k, rings[i + 1]![0], rings[i + 1]![1])], [Math.cos(a), 0.01, Math.sin(a)], scaleRgb(rings[i]![2], 0.93 + 0.05 * (k % 3)));
    }
    const lid = rings[rings.length - 1]!;
    for (let k = 0; k < sides; k++) put(h.trim, [[px, CURB_H + lid[1], pz], p(k, lid[0], lid[1]), p(k + 1, lid[0], lid[1])], [0, 1, 0], lid[2]);
  };
  for (const [i, [bx, bz]] of d.barrels.entries()) {
    const c = scaleRgb(OAK, 0.8 + 0.12 * (i % 4));
    const { r, h: tall } = BARREL;
    drum(bx, bz, [[r * 0.84, 0, IRON], [r * 0.88, 0.07, c], [r * 0.97, 0.26, IRON], [r * 0.99, 0.32, c], [r, tall / 2, c], [r * 0.99, tall - 0.32, IRON], [r * 0.97, tall - 0.26, c], [r * 0.88, tall - 0.07, IRON], [r * 0.84, tall, IRON], [r * 0.8, tall - 0.03, c]], 12);
  }
  for (const [bx, bz] of d.bollards) drum(bx, bz, [[BOLLARD.r * 1.2, 0, IRON], [BOLLARD.r * 1.2, 0.12, IRON], [BOLLARD.r * 0.8, 0.16, IRON], [BOLLARD.r * 0.7, 0.72, IRON], [BOLLARD.r, 0.76, IRON], [BOLLARD.r, 0.84, IRON], [BOLLARD.r * 0.6, BOLLARD.h, IRON]], 10);

  // Strings of lamps from wall to wall, two crossing at every place.
  for (const [i, sz] of d.strings.entries()) {
    const skew = i % 2 ? 1.6 : -1.6;
    const p = (t: number): P3 => [lane.minX + (lane.maxX - lane.minX) * t, CURB_H + STRING.y - 4 * STRING.sag * t * (1 - t), sz + skew * (t - 0.5)];
    for (let k = 0; k < 8; k++) {
      const [a, b] = [p(k / 8), p((k + 1) / 8)];
      ironFace(h.iron, 'solid', a, b, [b[0], b[1] + 0.022, b[2]], [a[0], a[1] + 0.022, a[2]], BLACK);
    }
    for (let k = 0; k < STRING.lamps; k++) {
      const [bx, by, bz] = p((k + 0.5) / STRING.lamps);
      h.trim.seed = lampGlow('lamp');
      // A pear of glass: its rings from the tip up to the cap, radius and height.
      const pear = [[0, -0.165], [0.042, -0.145], [0.055, -0.105], [0.034, -0.05], [0.018, 0]] as const;
      for (let q = 0; q < 6; q++) {
        const [a0, a1] = [(q * Math.PI) / 3, ((q + 1) * Math.PI) / 3];
        const am = (a0 + a1) / 2;
        for (let v = 1; v < pear.length; v++) {
          const [[r0, y0], [r1, y1]] = [pear[v - 1]!, pear[v]!];
          const at = (a: number, r: number, y: number): P3 => [bx + Math.cos(a) * r, by + y, bz + Math.sin(a) * r];
          const out: P3 = [Math.cos(am) * (y1 - y0), r0 - r1, Math.sin(am) * (y1 - y0)];
          put(h.trim, v === 1 ? [at(a0, r1, y1), at(a1, r1, y1), at(am, 0, y0)] : [at(a0, r0, y0), at(a1, r0, y0), at(a1, r1, y1), at(a0, r1, y1)], out, [0.95, 0.85, 0.62]);
        }
      }
      h.trim.seed = 0;
      lights.halos.push({ cls: 'lamp', x: bx, y: by - 0.08, z: bz, size: 0.5, seed: 0, color: [0.95, 0.68, 0.34] });
    }
  }
}

/** Use the average colour of the cobbles if the paving scan is missing. */
export function settMaterial(bu: BuildingUniforms): THREE.MeshStandardMaterial {
  const m = scanned('brick_pavement_02', 'gta7-setts', bu, 1);
  if (!m.map) m.color.setRGB(0.13, 0.115, 0.103);
  m.polygonOffset = true;
  m.polygonOffsetFactor = m.polygonOffsetUnits = -2;
  return m;
}
