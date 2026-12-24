// Eternal Palms Cemetery (world/attractions.ts), drawn only: a chapel of slate rubble with dressed corners, leaded windows and a
// slated spire, three family vaults of ashlar, the low wall with its coping and piers, the gate, and the kerbs
// and ledgers of the graves. The headstones are props (props.ts), the ground is the parks' (parkGround.ts).

import * as THREE from 'three';
import { Rng } from '../../core/rng';
import { attractionOf, type Mausoleum } from '../../world/attractions';
import { GATE_PIER } from '../../world/cemeteryWall';
import { CURB_H } from '../../world/constants';
import { hashInts, rectCX, rectCZ, type Rect } from '../../world/layout';
import { assets } from '../assets';
import { face, type V } from '../country/parts';
import { GeoBuilder, scaleRgb, type RGB } from '../geo';
import { toPlan } from '../placed';
import { canvas, toTexture } from '../textures/misc';
import { scanned } from './houses';
import type { CityView } from './index';
import { capStone, drum, facet, infill, lancetEdge, pierced, quoins, raking, slab, slateUv, surround, wallFrame, weathered, type Lancet, type WallFrame } from './masonry';
import { withGrime } from './shopKit';
import { streetKitReady } from './streetFacade';

/** Metres one repeat of the wall's scan covers. */
const TILE = 2.5;
const RUBBLE: RGB = [1.08, 1.14, 1.22];
const FREESTONE: RGB = [0.5, 0.47, 0.4];
const VAULTS: readonly RGB[] = [[0.47, 0.45, 0.41], [0.55, 0.51, 0.44], [0.4, 0.4, 0.385]];
const OAK: RGB = [0.15, 0.095, 0.055];
const IRON: RGB = [0.025, 0.026, 0.028];
const BRONZE: RGB = [0.09, 0.13, 0.105];
const SLATE: RGB = [0.105, 0.11, 0.122];

interface Stock {
  rubble: GeoBuilder;
  /** Cut stone, slates, timber and iron: vertex colours. */
  cut: GeoBuilder;
  glass: GeoBuilder;
}

/** Puts the painted band with `text`'s board up (attractions.ts). */
export type Lettering = (text: string, stone: boolean, w: number, h: number, x: number, y: number, z: number, rot: number) => void;

/** A slated slope between two level lines, its courses level. */
function slope(g: GeoBuilder, a: V, b: V, c: V, d: V, toward: V): void {
  const run = Math.hypot(b[0] - a[0], b[2] - a[2]);
  const rise = Math.hypot(d[0] - a[0], d[1] - a[1], d[2] - a[2]);
  face(g, a, b, c, d, toward, SLATE, slateUv(0, 0, run, 0, run, rise, 0, rise));
}

/** A leaded window in its stone, `deep` m in (less than nothing: on the wall); `pane` picks its light in the glass's sheet (0 to 3). */
function leaded(s: Stock, f: WallFrame, o: Lancet, pane: number, deep = 0.24, proud = 0.035): void {
  surround(s.cut, f, o, deep + 0.06, 0.17, proud, FREESTONE);
  const tall = o.spring - o.sill + o.half * Math.sqrt(3);
  infill(s.glass, f, o, deep, [1, 1, 1], (u, y) => [(pane + 0.02 + (0.96 * (u - o.u + o.half)) / (2 * o.half)) / 4, (y - o.sill) / tall]);
}

/** The chapel's door: oak boards on strap hinges under a pointed arch, two orders of moulding round it. */
function door(s: Stock, f: WallFrame, o: Lancet): void {
  surround(s.cut, f, { ...o, half: o.half + 0.2, spring: o.spring }, 0.22, 0.24, 0.06, FREESTONE, false);
  const outer = lancetEdge({ ...o, half: o.half + 0.2 });
  const inner = lancetEdge(o);
  for (let i = 1; i < outer.length; i++) face(s.cut, f.at(...outer[i - 1]!, -0.22), f.at(...outer[i]!, -0.22), f.at(...inner[i]!, -0.22), f.at(...inner[i - 1]!, -0.22), f.out, scaleRgb(FREESTONE, 0.8), [0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5]);
  surround(s.cut, f, o, 0.5, 0.001, -0.22, scaleRgb(FREESTONE, 0.9), false);
  infill(s.cut, f, o, 0.48, OAK, (u) => [(u - o.u) / 0.17, 0.5]);
  for (const side of [-1, 1]) {
    for (const y of [0.65, 1.95]) {
      const [a, b] = [o.u + side * (o.half - 0.02), o.u + side * 0.16].sort((p, q) => p - q) as [number, number];
      slab(s.cut, f, a, b, o.sill + y, o.sill + y + 0.07, -0.48, -0.455, IRON);
    }
  }
  slab(s.cut, f, o.u - 0.012, o.u + 0.012, o.sill, o.spring + o.half * 1.6, -0.48, -0.465, scaleRgb(OAK, 0.4));
  slab(s.cut, f, o.u + 0.08, o.u + 0.12, o.sill + 1.05, o.sill + 1.25, -0.48, -0.44, IRON);
  slab(s.cut, f, o.u - o.half - 0.55, o.u + o.half + 0.55, CURB_H, CURB_H + 0.05, 0, 0.8, scaleRgb(FREESTONE, 0.8));
}

function chapel(s: Stock, nave: Rect, eaves: number, ridge: number, tower: Rect, height: number): void {
  const y0 = CURB_H;
  const [cx, cz] = [rectCX(nave), rectCZ(nave)];
  const [hw, hl] = [(nave.maxX - nave.minX) / 2, (nave.maxZ - nave.minZ) / 2];
  const pitch = (ridge - eaves) / hw;
  // The nave's long walls: three windows each, buttresses between them.
  for (const side of [-1, 1]) {
    const f = wallFrame(side < 0 ? nave.minX : nave.maxX, cz, side, 0);
    const lights = [-1, 0, 1].map((k): Lancet => ({ u: (k * hl) / 2, half: 0.52, sill: 1.9, spring: 4.15 }));
    pierced(s.rubble, f, -hl, hl, y0, () => eaves, lights, TILE, RUBBLE);
    lights.forEach((o, k) => leaded(s, f, o, (k + (side > 0 ? 1 : 0)) % 2));
    for (const u of [-0.75, -0.25, 0.25, 0.75]) {
      const [a, b] = [u * hl - 0.34, u * hl + 0.34];
      for (const [p, q, y, d] of [[a, b, 3, 0.24], [a, b, 4.9, 0.16]] as const) {
        const low = d === 0.24 ? y0 : 3.2;
        const uv = [p / TILE, low / TILE, q / TILE, low / TILE, q / TILE, y / TILE, p / TILE, y / TILE];
        face(s.rubble, f.at(p, low, d), f.at(q, low, d), f.at(q, y, d), f.at(p, y, d), f.out, RUBBLE, uv);
        for (const [e, way] of [[p, -1], [q, 1]] as const) face(s.rubble, f.at(e, low, 0), f.at(e, low, d), f.at(e, y, d), f.at(e, y, 0), [f.along[0] * way, 0, f.along[2] * way], RUBBLE, [0, low / TILE, d / TILE, low / TILE, d / TILE, y / TILE, 0, y / TILE]);
        // Its weathering: a sloped stone that throws the rain clear.
        face(s.cut, f.at(p - 0.03, y - 0.02, d + 0.05), f.at(q + 0.03, y - 0.02, d + 0.05), f.at(q + 0.03, y + 0.34, 0), f.at(p - 0.03, y + 0.34, 0), [f.out[0], 0.5, f.out[2]], FREESTONE, [0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5]);
        slab(s.cut, f, p - 0.03, q + 0.03, y - 0.09, y - 0.02, 0, d + 0.05, scaleRgb(FREESTONE, 0.9));
      }
    }
    slab(s.cut, f, -hl, hl, y0, 0.6, 0, 0.08, scaleRgb(FREESTONE, 0.8), true);
    // Under the eaves: a course on corbels, the gutter before it.
    slab(s.cut, f, -hl, hl, eaves - 0.42, eaves - 0.22, 0, 0.14, FREESTONE);
    for (let u = -hl + 0.5; u < hl; u += 0.75) slab(s.cut, f, u - 0.09, u + 0.09, eaves - 0.62, eaves - 0.42, 0, 0.11, scaleRgb(FREESTONE, 0.9));
    slab(s.cut, f, -hl + 0.4, hl - 0.4, eaves - 0.24, eaves - 0.13, 0.26, 0.38, IRON);
    slab(s.cut, f, hl * 0.86, hl * 0.86 + 0.08, y0, eaves - 0.2, 0.02, 0.1, IRON);
    slope(s.cut, f.at(-hl + 0.3, eaves - 0.3 * pitch + 0.1, 0.3), f.at(hl - 0.3, eaves - 0.3 * pitch + 0.1, 0.3), f.at(hl - 0.3, ridge + 0.1, -hw), f.at(-hl + 0.3, ridge + 0.1, -hw), [side, 1, 0]);
    slab(s.cut, f, -hl + 0.3, hl - 0.3, eaves - 0.3 * pitch - 0.02, eaves - 0.3 * pitch + 0.1, 0.1, 0.29, scaleRgb(OAK, 0.8));
  }
  // The ridge: lead.
  slab(s.cut, wallFrame(cx, cz, 0, 1), -0.13, 0.13, ridge + 0.06, ridge + 0.17, -hl + 0.3, hl - 0.3, [0.16, 0.165, 0.17]);
  // The gables, carried up past the slates to a coping, the south one with the big window and a cross.
  for (const side of [-1, 1]) {
    const f = wallFrame(cx, side < 0 ? nave.minZ : nave.maxZ, 0, side);
    const top = (u: number) => eaves + 0.32 + (hw - Math.abs(u)) * pitch;
    const big: Lancet = { u: 0, half: 1.25, sill: 2.3, spring: 4.7 };
    pierced(s.rubble, f, -hw, hw, y0, top, side > 0 ? [big] : [], TILE, RUBBLE);
    for (const way of [-1, 1]) {
      raking(s.cut, f, way * (hw + 0.16), eaves + 0.16, 0, ridge + 0.32, 0.17, -0.46, 0.08, FREESTONE);
      const [a, b] = [way * hw, 0].sort((p, q) => p - q) as [number, number];
      face(s.rubble, f.at(a, eaves - 0.2 + (a === 0 ? hw * pitch : 0), -0.4), f.at(b, eaves - 0.2 + (b === 0 ? hw * pitch : 0), -0.4), f.at(b, top(b), -0.4), f.at(a, top(a), -0.4), [-f.out[0], 0, -f.out[2]], RUBBLE, [a / TILE, 0, b / TILE, 0, b / TILE, 0.2, a / TILE, 0.2]);
      const [p, q] = [way * (hw - 0.4), way * (hw + 0.2)].sort((m, n) => m - n) as [number, number];
      slab(s.cut, f, p, q, eaves - 0.42, eaves + 0.2, -0.46, 0.1, FREESTONE);
    }
    slab(s.cut, f, -hw - 0.08, hw + 0.08, y0, 0.6, 0, 0.08, scaleRgb(FREESTONE, 0.8), true);
    if (side < 0) continue;
    leaded(s, f, big, 2);
    // Two mullions and the tracery over them.
    for (const u of [-0.42, 0.42]) slab(s.cut, f, u - 0.055, u + 0.055, big.sill + 0.1, 5.55, -0.26, -0.08, FREESTONE);
    for (const u of [-0.84, 0, 0.84]) {
      const e = lancetEdge({ u, half: 0.4, sill: 4.3, spring: 4.3 }, 0);
      const w = lancetEdge({ u, half: 0.4, sill: 4.3, spring: 4.3 }, 0.1);
      // The arch alone: its uprights, first and last, have no height.
      for (let i = 2; i < e.length - 1; i++) face(s.cut, f.at(...e[i - 1]!, -0.1), f.at(...e[i]!, -0.1), f.at(...w[i]!, -0.1), f.at(...w[i - 1]!, -0.1), f.out, FREESTONE, [0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5]);
    }
    // A slit to air the roof, and the cross.
    slab(s.cut, f, -0.2, 0.2, 7.9, 8.9, 0, 0.03, FREESTONE);
    slab(s.cut, f, -0.07, 0.07, 8.05, 8.75, 0.028, 0.034, [0.012, 0.012, 0.012]);
    slab(s.cut, f, -0.24, 0.24, ridge + 0.42, ridge + 0.66, -0.4, 0.04, FREESTONE);
    slab(s.cut, f, -0.08, 0.08, ridge + 0.66, ridge + 1.6, -0.26, -0.1, FREESTONE);
    slab(s.cut, f, -0.32, 0.32, ridge + 1.14, ridge + 1.3, -0.25, -0.11, FREESTONE);
  }
  for (const x of [-1, 1]) for (const z of [-1, 1]) quoins(s.cut, cx + x * hw, cz + z * hl, -x, -z, 0.6, eaves - 0.42, FREESTONE);

  // The tower: plinth, door, a slit, the belfry, a cornice and the spire.
  const [tx, tz] = [rectCX(tower), rectCZ(tower)];
  const half = (tower.maxX - tower.minX) / 2;
  for (const [nx, nz] of [[0, -1], [0, 1], [-1, 0], [1, 0]] as const) {
    const f = wallFrame(tx + nx * half, tz + nz * half, nx, nz);
    const front = nz < 0;
    const way: Lancet = { u: 0, half: 0.85, sill: y0, spring: 2.35 };
    const slit: Lancet = { u: 0, half: 0.24, sill: front ? 7.7 : 10.3, spring: front ? 9.4 : 11.5 };
    const belfry = [-0.62, 0.62].map((u): Lancet => ({ u: u * 1.12, half: 0.46, sill: 13.5, spring: 15.6 }));
    const from = nz > 0 ? 6 : y0;
    pierced(s.rubble, f, -half, half, from, () => 6.4, front ? [{ ...way, half: way.half + 0.2 }] : [], TILE, RUBBLE);
    pierced(s.rubble, f, -half, half, 6.4, () => 12.6, [slit], TILE, RUBBLE);
    pierced(s.rubble, f, -half, half, 12.6, () => height, belfry, TILE, RUBBLE);
    if (front) door(s, f, way);
    leaded(s, f, slit, 3);
    for (const o of belfry) {
      surround(s.cut, f, o, 0.42, 0.14, 0.035, FREESTONE);
      infill(s.cut, f, o, 0.4, [0.012, 0.011, 0.01], () => [0.5, 0.5]);
      // Louvres, to let the bell out and keep the rain off it.
      for (let y = o.sill + 0.12; y < o.spring + 0.62; y += 0.21) {
        const w = y < o.spring ? o.half : Math.max(0.05, 2 * o.half * Math.cos(Math.asin(Math.min(1, (y - o.spring) / (2 * o.half)))) - o.half);
        face(s.cut, f.at(o.u - w, y, -0.1), f.at(o.u + w, y, -0.1), f.at(o.u + w, y + 0.2, -0.32), f.at(o.u - w, y + 0.2, -0.32), [f.out[0], 1, f.out[2]], scaleRgb([0.2, 0.185, 0.16], 0.85 + 0.3 * ((y * 7) % 1)), [0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5]);
      }
    }
    if (nz <= 0) for (const [a, b] of front ? [[-half - 0.1, -1.3], [1.3, half + 0.1]] as const : [[-half, half]] as const) slab(s.cut, f, a, b, y0, 0.75, 0, 0.1, scaleRgb(FREESTONE, 0.8), true);
    slab(s.cut, f, -half - 0.1, half + 0.1, 6.32, 6.52, 0, 0.1, FREESTONE);
    slab(s.cut, f, -half - 0.12, half + 0.12, 12.5, 12.72, 0, 0.12, FREESTONE);
    slab(s.cut, f, -half - 0.22, half + 0.22, height - 0.28, height, 0, 0.22, FREESTONE);
    for (let u = -half + 0.2; u <= half; u += 0.46) slab(s.cut, f, u - 0.08, u + 0.08, height - 0.5, height - 0.28, 0, 0.17, scaleRgb(FREESTONE, 0.9));
  }
  for (const x of [-1, 1]) for (const z of [-1, 1]) quoins(s.cut, tx + x * half, tz + z * half, -x, -z, 0.75, height - 0.5, FREESTONE);
  // The spire: square at its eaves, flared, then eight-sided and steep.
  const ring = (y: number, r: number, cut: number): V[] => [0, 1, 2, 3].flatMap((k): V[] => {
    const [c, n] = [[1, 1], [-1, 1], [-1, -1], [1, -1]][k] as [number, number];
    const [e, d]: [number, number] = [r, r * cut];
    return k % 2 ? [[tx + c * d, y, tz + n * e], [tx + c * e, y, tz + n * d]] : [[tx + c * e, y, tz + n * d], [tx + c * d, y, tz + n * e]];
  });
  const rings = [ring(height, half + 0.32, 1), ring(height + 1.1, half - 0.42, 0.42), ring(height + 8.6, 0.05, 0.42)];
  for (let j = 1; j < rings.length; j++) {
    const [lo, hi] = [rings[j - 1]!, rings[j]!];
    for (let k = 0; k < 8; k++) {
      const n = (k + 1) % 8;
      const toward: V = [(lo[k]![0] + lo[n]![0]) / 2 - tx, 0.6, (lo[k]![2] + lo[n]![2]) / 2 - tz];
      if (Math.hypot(lo[k]![0] - lo[n]![0], lo[k]![2] - lo[n]![2]) < 0.01) {
        const w = Math.hypot(hi[k]![0] - hi[n]![0], hi[k]![2] - hi[n]![2]);
        facet(s.cut, lo[k]!, hi[n]!, hi[k]!, toward, SLATE, slateUv(w / 2, 0, w, 1.4, 0, 1.4));
      } else slope(s.cut, lo[k]!, lo[n]!, hi[n]!, hi[k]!, toward);
    }
  }
  const f = wallFrame(tx, tz, 0, -1);
  const tip = height + 8.5;
  capStone(s.cut, tx, tip - 0.1, tz, 0.11, 0.16, 0.1, [0.16, 0.165, 0.17]);
  slab(s.cut, f, -0.03, 0.03, tip, tip + 1.35, -0.03, 0.03, IRON);
  slab(s.cut, f, -0.36, 0.36, tip + 0.78, tip + 0.84, -0.03, 0.03, IRON);
}

/** A family's vault: ashlar on a plinth, pilasters at its corners, a gabled roof of stone and a porch on two columns over bronze doors. */
function vault(s: Stock, m: Mausoleum, stone: RGB, letters: Lettering): void {
  const q = m.rect;
  const [x, z] = [rectCX(q), rectCZ(q)];
  const [hw, hl] = [(q.maxX - q.minX) / 2, (q.maxZ - q.minZ) / 2];
  const pale = scaleRgb(stone, 1.12);
  const PORCH = 0.62;
  for (const [nx, nz, half, reach] of [[-1, 0, hl, hw], [1, 0, hl, hw], [0, 1, hw, hl], [0, -1, hw, hl]] as const) {
    const f = wallFrame(x + nx * reach, z + nz * reach, nx, nz);
    slab(s.cut, f, -half, half, CURB_H, 3.75, -0.5, 0, stone, true);
    slab(s.cut, f, -half - 0.1, half + 0.1, CURB_H, 0.5, 0, 0.1, scaleRgb(stone, 0.85), true);
    slab(s.cut, f, -half - 0.06, half + 0.06, 0.5, 0.58, 0, 0.06, pale);
    const mids = nz === 0 ? [0] : [];
    for (const u of [-half + 0.27, ...mids, half - 0.27]) {
      slab(s.cut, f, u - 0.25, u + 0.25, 0.58, 3.45, 0, 0.06, pale);
      slab(s.cut, f, u - 0.29, u + 0.29, 0.58, 0.72, 0, 0.09, pale);
      slab(s.cut, f, u - 0.3, u + 0.3, 3.45, 3.62, 0, 0.1, pale);
    }
    // Frieze and cornice, then dentils.
    slab(s.cut, f, -half - 0.07, half + 0.07, 3.62, 4.02, 0, 0.07, pale);
    slab(s.cut, f, -half - 0.26, half + 0.26, 4.14, 4.32, 0, 0.26, pale);
    slab(s.cut, f, -half - 0.13, half + 0.13, 4.02, 4.14, 0, 0.13, pale);
    if (nz === 0) {
      // Bronze grilles to air it.
      for (const u of [-half / 2 - 0.05, half / 2 + 0.05]) {
        slab(s.cut, f, u - 0.36, u + 0.36, 2.2, 2.95, 0, 0.05, pale);
        slab(s.cut, f, u - 0.24, u + 0.24, 2.32, 2.83, 0.05, 0.054, [0.012, 0.014, 0.012]);
        for (const k of [-0.16, 0, 0.16]) slab(s.cut, f, u + k - 0.015, u + k + 0.015, 2.32, 2.83, 0.05, 0.075, BRONZE);
      }
    }
    if (nz > 0) {
      // At the back a window with the family's glass, in a frame on the wall.
      leaded(s, f, { u: 0, half: 0.46, sill: 1.35, spring: 2.45 }, 3, -0.015, 0.1);
    }
  }
  // The porch: two columns carry the front of the roof.
  const f = wallFrame(x, q.minZ, 0, -1);
  slab(s.cut, f, -hw - 0.1, hw + 0.1, CURB_H, 0.27, 0, PORCH + 0.28, scaleRgb(stone, 0.9), true);
  slab(s.cut, f, -hw - 0.07, hw + 0.07, 3.62, 4.02, 0, PORCH, pale);
  slab(s.cut, f, -hw - 0.13, hw + 0.13, 4.02, 4.14, 0, PORCH + 0.06, pale);
  slab(s.cut, f, -hw - 0.26, hw + 0.26, 4.14, 4.32, 0, PORCH + 0.2, pale);
  for (const u of [-1.45, 1.45]) {
    const [px, , pz] = f.at(u, 0, PORCH - 0.26);
    slab(s.cut, f, u - 0.28, u + 0.28, 0.27, 0.4, PORCH - 0.54, PORCH + 0.02, pale);
    drum(s.cut, px, pz, 0.25, 0.21, 0.4, 0.5, 14, pale);
    drum(s.cut, px, pz, 0.21, 0.175, 0.5, 3.36, 14, stone);
    drum(s.cut, px, pz, 0.19, 0.27, 3.36, 3.5, 14, pale);
    slab(s.cut, f, u - 0.29, u + 0.29, 3.5, 3.62, PORCH - 0.55, PORCH + 0.03, pale);
  }
  // The roof: slabs on a gable at each end, a cross over the door.
  const rise = 0.92;
  const back = wallFrame(x, q.maxZ, 0, 1);
  for (const [w, d] of [[f, PORCH + 0.02], [back, 0.04]] as const) {
    facet(s.cut, w.at(-hw - 0.28, 4.32, d), w.at(hw + 0.28, 4.32, d), w.at(0, 4.32 + rise, d), w.out, stone);
    for (const way of [-1, 1]) raking(s.cut, w, way * (hw + 0.28), 4.32, 0, 4.32 + rise, 0.14, d - 0.2, d + 0.2, pale);
  }
  const [zf, zb] = [q.minZ - PORCH, q.maxZ];
  for (const way of [-1, 1]) {
    const [e, len] = [x + way * (hw + 0.27), (zb - zf) / 0.95];
    face(s.cut, [e, 4.4, zf], [e, 4.4, zb], [x, 4.4 + rise, zb], [x, 4.4 + rise, zf], [way, 2, 0], scaleRgb(stone, 0.8), [0, 0, len, 0, len, 3, 0, 3]);
  }
  slab(s.cut, f, -0.2, 0.2, 5.3, 5.48, PORCH - 0.2, PORCH + 0.2, pale);
  slab(s.cut, f, -0.06, 0.06, 5.48, 6.18, PORCH - 0.06, PORCH + 0.06, pale);
  slab(s.cut, f, -0.23, 0.23, 5.82, 5.94, PORCH - 0.05, PORCH + 0.05, pale);
  // The doors: bronze gone green, panelled, in an architrave.
  slab(s.cut, f, -0.95, -0.72, 0.27, 2.85, 0, 0.08, pale);
  slab(s.cut, f, 0.72, 0.95, 0.27, 2.85, 0, 0.08, pale);
  slab(s.cut, f, -1.02, 1.02, 2.72, 2.98, 0, 0.12, pale);
  slab(s.cut, f, -0.72, 0.72, 0.27, 2.72, 0, 0.015, scaleRgb(BRONZE, 0.55));
  for (const way of [-1, 1]) {
    for (const [a, b] of [[0.42, 1.2], [1.32, 2.6]] as const) {
      const [u0, u1] = [way * 0.1, way * 0.62].sort((p, r) => p - r) as [number, number];
      slab(s.cut, f, u0, u1, a, b, 0.015, 0.045, BRONZE);
      slab(s.cut, f, u0 + 0.07, u1 - 0.07, a + 0.07, b - 0.07, 0.045, 0.05, scaleRgb(BRONZE, 0.6));
    }
    slab(s.cut, f, way * 0.055 - 0.015, way * 0.055 + 0.015, 1.15, 1.4, 0.015, 0.07, [0.3, 0.22, 0.1]);
  }
  letters(m.family, true, 2.3, 0.3, x, 3.82, q.minZ - PORCH - 0.012, Math.PI);
}

/** The scan's one pale block comes round every TILE m and shows as a pattern: it goes the grey of its neighbours. */
function greyStone(mat: THREE.MeshStandardMaterial): void {
  const prev = mat.onBeforeCompile.bind(mat);
  const key = mat.customProgramCacheKey.bind(mat);
  mat.onBeforeCompile = (shader, renderer) => {
    prev(shader, renderer);
    shader.fragmentShader = shader.fragmentShader.replace('#include <map_fragment>', `#include <map_fragment>
{
  vec2 q = abs( fract( vMapUv ) - vec2( 0.184, 0.514 ) ) - vec2( 0.056, 0.055 );
  diffuseColor.rgb *= mix( vec3( 0.36, 0.4, 0.5 ), vec3( 1.0 ), smoothstep( -0.006, 0.006, max( q.x, q.y ) ) );
}`);
  };
  mat.customProgramCacheKey = () => `${key()}|grey-stone`;
}

/** Under the coping; the piers' half width and height; metres between them. */
const WALL = { course: 0.16, pier: 0.29, pierTop: 1.42, every: 7.2 } as const;

/** The wall round the lot (world/cemeteryWall.ts, which is what is solid): rubble under a saddle-backed coping, piers at its ends and every few metres. */
function boundary(view: CityView, s: Stock, lot: Rect): void {
  const y0 = CURB_H;
  for (const { rect: r, top, out } of view.world.cemeteryWall) {
    if (!out) continue;
    const [x, z] = [rectCX(r), rectCZ(r)];
    const f = wallFrame(x, z, out[0], out[1]);
    const long = out[1] !== 0;
    const b = (long ? r.maxX - r.minX : r.maxZ - r.minZ) / 2;
    const thick = (long ? r.maxZ - r.minZ : r.maxX - r.minX) / 2;
    const under = top - WALL.course;
    // The scan runs on along a side past its openings.
    const at = long ? x * f.along[0] : z * f.along[2];
    for (const way of [1, -1]) {
      const [p, q] = [(at - b) / TILE + (way < 0 ? 0.3 : 0), (at + b) / TILE + (way < 0 ? 0.3 : 0)];
      face(s.rubble, f.at(-b, y0, thick * way), f.at(b, y0, thick * way), f.at(b, under, thick * way), f.at(-b, under, thick * way), [f.out[0] * way, 0, f.out[2] * way], RUBBLE, [p, y0 / TILE, q, y0 / TILE, q, under / TILE, p, under / TILE]);
    }
    const n = Math.max(1, Math.round((2 * b) / 0.95));
    for (let i = 0; i < n; i++) {
      const [p, q] = [-b + (2 * b * i) / n + 0.006, -b + (2 * b * (i + 1)) / n - 0.006];
      const foot = f.at(p, 0, 0);
      const h = (hashInts(Math.round(foot[0] * 10), Math.round(foot[2] * 10), 0xc0b) >>> 0) / 4294967296;
      const tone = scaleRgb(FREESTONE, 0.78 + 0.3 * h);
      // No two of the coping's stones quite level.
      const y = under - 0.012 * h;
      const over = thick + 0.06;
      slab(s.cut, f, p, q, y, y + 0.08, -over, over, tone);
      for (const e of [-over, over]) face(s.cut, f.at(p, y + 0.08, e), f.at(q, y + 0.08, e), f.at(q, y + 0.17, 0), f.at(p, y + 0.17, 0), [0, 1, 0], tone, [0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5]);
      for (const [u, way] of [[p, -1], [q, 1]] as const) facet(s.cut, f.at(u, y + 0.08, -over), f.at(u, y + 0.08, over), f.at(u, y + 0.17, 0), [f.along[0] * way, 0, f.along[2] * way], tone);
    }
    const bays = Math.max(1, Math.round((2 * b) / WALL.every));
    for (let i = 0; i <= bays; i++) {
      const u = Math.min(b - WALL.pier, Math.max(-b + WALL.pier, -b + (2 * b * i) / bays));
      const [px, , pz] = f.at(u, 0, 0);
      // The corners' piers are the north and south walls', the gate has its own.
      const corner = pz < lot.minZ + 0.5 || pz > lot.maxZ - 0.5;
      const gated = view.world.cemeteryWall.some((q) => !q.out && Math.hypot(rectCX(q.rect) - px, rectCZ(q.rect) - pz) < 1);
      if ((long || !corner) && !gated) pier(s, px, pz, WALL.pier, WALL.pierTop);
    }
  }
}

/** A square pier of rubble with a capstone. */
function pier(s: Stock, x: number, z: number, half: number, top: number): void {
  for (const [nx, nz] of [[0, -1], [0, 1], [-1, 0], [1, 0]] as const) {
    const f = wallFrame(x + nx * half, z + nz * half, nx, nz);
    const u = (x + z) / TILE;
    face(s.rubble, f.at(-half, CURB_H, 0), f.at(half, CURB_H, 0), f.at(half, top, 0), f.at(-half, top, 0), f.out, RUBBLE, [u, CURB_H / TILE, u + (2 * half) / TILE, CURB_H / TILE, u + (2 * half) / TILE, top / TILE, u, top / TILE]);
  }
  capStone(s.cut, x, top, z, half + 0.07, 0.1, 0.18, FREESTONE);
}

/** The gate on the cove's side: two tall piers and a wrought arch with the name. */
function gate(view: CityView, s: Stock, x0: number, x1: number, letters: Lettering): void {
  const posts = view.world.cemeteryWall.filter((p) => !p.out);
  const z = rectCZ(posts[0]!.rect);
  for (const { rect, top } of posts) {
    const x = rectCX(rect);
    pier(s, x, z, GATE_PIER.half, top);
    slab(s.cut, wallFrame(x, z, 0, -1), -0.54, 0.54, CURB_H, 0.55, -0.54, 0.54, scaleRgb(FREESTONE, 0.85));
    drum(s.cut, x, z, 0.1, 0.24, 3.24, 3.42, 12, FREESTONE);
    drum(s.cut, x, z, 0.24, 0.24, 3.42, 3.52, 12, FREESTONE);
    drum(s.cut, x, z, 0.24, 0.02, 3.52, 3.76, 12, FREESTONE);
  }
  // Two flat bars bent to one sweep, uprights between them, the name on a plate where they are widest.
  const f = wallFrame((x0 + x1) / 2, z, 0, -1);
  const w = (x1 - x0) / 2;
  const N = 16;
  const low = (u: number) => 3.2 + 0.35 * Math.cos(((u / w) * Math.PI) / 2);
  const high = (u: number) => 3.35 + 1.0 * Math.cos(((u / w) * Math.PI) / 2);
  for (let i = 0; i < N; i++) {
    const [p, q] = [-w + (2 * w * i) / N, -w + (2 * w * (i + 1)) / N];
    for (const y of [low, high]) {
      raking(s.cut, f, p, y(p), q, y(q), 0.045, -0.025, 0.025, IRON);
      face(s.cut, f.at(p, y(p), -0.025), f.at(q, y(q), -0.025), f.at(q, y(q), 0.025), f.at(p, y(p), 0.025), [0, -1, 0], IRON, [0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5]);
    }
    if (i > 0) slab(s.cut, f, p - 0.012, p + 0.012, low(p), high(p), -0.012, 0.012, IRON);
  }
  slab(s.cut, f, -1.95, 1.95, 3.6, 4.02, -0.02, 0.02, IRON);
  letters('ETERNAL PALMS CEMETERY', false, 3.8, 0.34, (x0 + x1) / 2, 3.81, z - 0.024, Math.PI);
  slab(s.cut, f, -0.025, 0.025, 4.35, 4.95, -0.025, 0.025, IRON);
  slab(s.cut, f, -0.18, 0.18, 4.68, 4.73, -0.02, 0.02, IRON);
}

/** Some graves have a kerb with gravel in it, some a ledger; what they lie before is a prop and may fall, they stay. */
function graves(view: CityView, s: Stock): void {
  const { layout } = view.world;
  const { frame, anchors } = attractionOf(layout, 'cemetery');
  const spots = anchors.epitaphs.map((e) => toPlan(frame, e));
  for (const p of layout.props.filter((q) => q.kind === 'headstone').map((q) => toPlan(frame, q))) {
    const r = (hashInts(Math.round(p.x * 10), Math.round(p.z * 10), 0x6a7e) >>> 0) / 4294967296;
    // Clear of where a reader stands.
    if (r > 0.42 || spots.some((e) => Math.hypot(e.x - p.x, e.z - (p.z - 1.1)) < 0.9)) continue;
    const f = wallFrame(p.x, p.z - 0.2, 0, -1);
    const tone = scaleRgb([0.46, 0.45, 0.41], 0.75 + r);
    if (r < 0.16) {
      slab(s.cut, f, -0.42, 0.42, CURB_H - 0.02, CURB_H + 0.09, 0.05, 1.8, tone);
      continue;
    }
    for (const [u0, u1, d0, d1] of [[-0.45, -0.35, 0, 1.8], [0.35, 0.45, 0, 1.8], [-0.35, 0.35, 1.7, 1.8]] as const) slab(s.cut, f, u0, u1, CURB_H - 0.02, CURB_H + 0.12, d0, d1, tone);
    face(s.cut, f.at(-0.35, CURB_H + 0.04, 0), f.at(0.35, CURB_H + 0.04, 0), f.at(0.35, CURB_H + 0.04, 1.7), f.at(-0.35, CURB_H + 0.04, 1.7), [0, 1, 0], [0.34, 0.31, 0.26], [0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5]);
  }
}

/**
 * The chapel's glass, four lights side by side: quarries of pale greens, ambers and greys in lead, a border of colour, a
 * roundel. By day it is seen from outside, nearly black; after dark the lamps inside bring its colours out.
 */
function glassSheet(): THREE.Texture {
  const [W, H] = [1024, 1024];
  const [c, ctx] = canvas(W, H);
  const rng = new Rng(1911);
  const pale = ['#8f9a78', '#a89a63', '#8c9690', '#b0a884', '#7d8f86', '#9c8a58'];
  const deep = ['#6e1d1c', '#1f3566', '#7a5a16', '#27543a'];
  ctx.fillStyle = '#050505';
  ctx.fillRect(0, 0, W, H);
  for (let k = 0; k < 4; k++) {
    const [x0, w] = [k * 256, 256];
    ctx.save();
    ctx.beginPath();
    ctx.rect(x0, 0, w, H);
    ctx.clip();
    const step = 44;
    for (let j = -1; j * step * 1.5 < H * 2; j++) {
      for (let i = -1; i < 7; i++) {
        const [x, y] = [x0 + (i + (j % 2 ? 0.5 : 0)) * step, j * step * 0.75];
        ctx.fillStyle = pale[rng.int(0, pale.length - 1)]!;
        ctx.beginPath();
        ctx.moveTo(x, y - step * 0.7);
        ctx.lineTo(x + step * 0.45, y);
        ctx.lineTo(x, y + step * 0.7);
        ctx.lineTo(x - step * 0.45, y);
        ctx.fill();
      }
    }
    // The border, and the bars that hold it against the wind.
    for (let y = 0; y < H; y += 40) {
      for (const x of [x0, x0 + w - 26]) {
        ctx.fillStyle = '#050505';
        ctx.fillRect(x, y, 26, 40);
        ctx.fillStyle = deep[rng.int(0, deep.length - 1)]!;
        ctx.fillRect(x + 3, y + 3, 20, 34);
      }
    }
    for (const [cy, r] of [[300, 74], [640, 58]] as const) {
      const mx = x0 + w / 2;
      for (const [rr, col] of [[r, '#050505'], [r - 5, deep[k % 4]!], [r - 20, '#050505'], [r - 24, '#b9a35c']] as const) {
        ctx.fillStyle = col;
        ctx.beginPath();
        ctx.arc(mx, cy, rr, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.fillStyle = deep[(k + 1) % 4]!;
      ctx.fillRect(mx - 6, cy - r + 26, 12, 2 * r - 52);
      ctx.fillRect(mx - r + 32, cy - 14, 2 * r - 64, 12);
    }
    ctx.fillStyle = '#050505';
    for (let y = 128; y < H; y += 170) ctx.fillRect(x0, y, w, 7);
    ctx.restore();
  }
  return toTexture(c, true, false);
}

/** All of it is laid out in the cemetery's plan; `letters` puts its boards up in the plan too. */
export function buildCemeteryView(view: CityView, letters: Lettering): void {
  const { frame, anchors: a } = attractionOf(view.world.layout, 'cemetery');
  const s: Stock = { rubble: new GeoBuilder(true), cut: new GeoBuilder(true), glass: new GeoBuilder(true) };
  chapel(s, a.nave.rect, a.nave.eaves, a.nave.ridge, a.tower.rect, a.tower.height);
  a.mausoleums.forEach((m, i) => vault(s, m, VAULTS[i % VAULTS.length]!, letters));
  boundary(view, s, a.fence);
  gate(view, s, a.gate.x0, a.gate.x1, letters);
  graves(view, s);
  for (const g of [s.rubble, s.cut, s.glass]) g.stand(frame);

  const kit = streetKitReady() && !!assets.texture('tex.castle_wall_slates.albedo');
  const rubble = kit ? withGrime(scanned('castle_wall_slates', 'gta7-rubble', view.buildingU, 1), 'rubble-grime', 0.35) : new THREE.MeshStandardMaterial({ color: 0x8a8274, vertexColors: true, roughness: 0.9 });
  if (kit) greyStone(rubble);
  rubble.name = 'cemetery-rubble';
  const cut = weathered(1);
  cut.name = 'cemetery-stone';
  const sheet = glassSheet();
  const glass = new THREE.MeshStandardMaterial({ name: 'cemetery-glass', map: sheet, color: 0x3a3a3a, emissiveMap: sheet, emissive: new THREE.Color(0.3, 0.25, 0.17), emissiveIntensity: 0.3, roughness: 0.18 });
  view.materials.signs.push(glass);
  for (const [g, m, name] of [[s.rubble, rubble, 'cemetery-rubble'], [s.cut, cut, 'cemetery-stone']] as const) {
    view.add(g.build(), m, { shadow: true, name });
    view.lit.things.push(m);
  }
  view.add(s.glass.build(), glass, { split: false, name: 'cemetery-glass' });
}
