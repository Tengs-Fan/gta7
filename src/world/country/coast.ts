// The county's coast on a city plan that bends: one drawn outline in place of the land's rectangles, and the grid of
// distances to it that the ground is worked out from. The straight grid keeps the rectangles (COUNTY_LAND), and with
// them every number recorded on it.
//
// It gains and loses only empty ground: every plot, road and thing that stands on the county stays on its land
// (tests/unit/county_coast.test.ts). On the east it only gains, up to capes that leave Collines Sound 110 m of water, and it
// keeps the old shore where the causeway and the bridge land. The river's mouth is the cove in the north, the marsh with
// its islets the one in the south.

import { SEABED_Y, WATER_Y } from '../constants';
import { rectsMinus, type Rect } from '../layout';
import { OutlineIndex, shoreCurve, type Shore } from '../outline';
import type { Coast, StreetPlan } from '../streets';

/** A corner of the outline; 'cut': the straight stretch from here to the next cut stays as it is. */
type Corner = readonly [number, number, 'cut'?];

/** Clockwise from the north-west corner. */
const MAINLAND: readonly Corner[] = [
  [-2322, -380], [-2312, -460], [-2322, -540], [-2296, -596], [-2230, -612], [-2160, -600], [-2098, -588], [-2069, -546], [-2038, -523], [-1996, -530], [-1964, -568], [-1910, -612],
  [-1840, -628], [-1770, -602], [-1700, -593], [-1620, -606], [-1540, -620], [-1460, -606], [-1395, -598], [-1350, -584],
  // The river's mouth, narrowing to where the creek comes out of the fields.
  [-1334, -534], [-1312, -482], [-1280, -446], [-1240, -428], [-1204, -402], [-1194, -352], [-1185, -352], [-1187, -398], [-1190, -434], [-1182, -478], [-1170, -534], [-1136, -588],
  [-1062, -614], [-985, -604], [-905, -624], [-836, -606], [-776, -562],
  // The Sound: a bay behind the north-east cape, the causeway, the drive-in's cape, the bridge, the south cape.
  [-738, -505], [-712, -452], [-672, -412],
  [-638, -372], [-640, -330],
  [-672, -302], [-700, -290, 'cut'], [-700, -246, 'cut'], [-684, -222], [-662, -184], [-672, -138], [-704, -96], [-718, -52], [-700, -8],
  [-660, 34], [-636, 84], [-638, 138], [-664, 184],
  [-690, 222], [-700, 250, 'cut'], [-700, 286, 'cut'], [-686, 312], [-662, 346], [-658, 392], [-680, 436], [-692, 484], [-722, 536], [-774, 578], [-832, 588],
  // The marsh.
  [-874, 556], [-886, 506], [-872, 462], [-886, 420], [-916, 392], [-942, 408], [-966, 382], [-996, 396], [-1012, 440], [-1004, 486], [-1022, 536], [-1062, 578],
  [-1130, 602], [-1210, 592], [-1290, 614], [-1370, 596], [-1440, 576], [-1520, 592], [-1610, 610], [-1700, 590], [-1780, 598], [-1860, 618], [-1924, 592],
  [-1954, 552], [-1988, 526], [-2034, 524], [-2070, 550], [-2104, 588], [-2172, 600], [-2242, 566], [-2292, 505], [-2318, 430], [-2308, 350], [-2314, 290], [-2292, 256], [-2248, 238], [-2218, 204], [-2224, 166], [-2262, 140], [-2304, 116], [-2324, 50], [-2310, -40], [-2320, -130], [-2302, -220], [-2324, -300], [-2322, -380],
];

/** The marsh's islets: x, z, length, breadth, turn (rad), and how sandy (0 rock or reeds, 1 a broad beach). */
const ISLETS: ReadonlyArray<readonly [number, number, number, number, number, number]> = [
  [-950, 452, 17, 8, 0.5, 0.14], [-918, 478, 12, 7, -0.4, 0], [-962, 508, 20, 9, 1.2, 0.55], [-920, 534, 10, 6, 0.2, 0.1], [-978, 556, 9, 6, 0.8, 0],
];

/** Metres from one point of the outline to the next. */
const STEP = 3;
/** Less sandy than this, a shore is an earth bank or rocks. */
export const BANK = 0.34;

/** A curve of the county's coast: how sandy it is at each point, and what an islet too small to have bays has round it. */
export interface CountyCoast extends Coast {
  sandy: Float64Array;
  islet?: 'rocks' | 'reeds';
}

const withEdge = (pts: Float64Array, sandy: Float64Array): CountyCoast => ({ pts, sandy, edge: Array.from(sandy, (s) => (s < BANK ? 'rock' : 'beach')) });

/** The land's edge as closed curves, the land on their right, as the city's coast is. */
export function countyCoast(): CountyCoast[] {
  const pts = Float64Array.from(shoreCurve(MAINLAND.map(([x, z, cut]): Shore => (cut ? [x, z, 'beach', cut] : [x, z, 'beach'])), STEP).pts);
  const out = [withEdge(pts, sandiness(pts, 0.66))];
  ISLETS.forEach(([x, z, a, b, turn, sandy], c) => {
    const pts: number[] = [];
    for (let k = 0; k < 24; k++) {
      const t = (k * Math.PI) / 12;
      const [u, v] = [a * Math.cos(t), b * Math.sin(t) * (1 + 0.2 * Math.cos(2 * t + turn))];
      pts.push(x + u * Math.cos(turn) - v * Math.sin(turn), z + u * Math.sin(turn) + v * Math.cos(turn));
    }
    // Rock and reeds by turns.
    out.push({ ...withEdge(Float64Array.from(pts), new Float64Array(24).fill(sandy)), islet: c % 2 ? 'rocks' : 'reeds' });
  });
  return out;
}

/** The islands off a city's own coast (StreetPlan.islands): made of the county's shore, sandier where they face the open sea in the south. */
export function islandCoast(islands: NonNullable<StreetPlan['islands']>): CountyCoast[] {
  return islands.map(({ pts, sandy }) => {
    const n = pts.length / 2;
    return withEdge(pts, sandiness(pts, sandy).map((s, k) => {
      const [a, b] = [(k + n - 8) % n, (k + 8) % n];
      const [dx, dz] = [pts[2 * b]! - pts[2 * a]!, pts[2 * b + 1]! - pts[2 * a + 1]!];
      return Math.max(0, Math.min(1, s - (0.5 * dx) / (Math.hypot(dx, dz) || 1)));
    }));
  });
}

const smooth = (a: number, b: number, x: number): number => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** The marsh and the river's mouth: low wet ground with reeds, neither a beach nor a headland (0 to 1). */
export function wetShore(x: number, z: number): number {
  const box = (x0: number, z0: number, x1: number, z1: number) => 1 - smooth(0, 30, Math.hypot(Math.max(x0 - x, 0, x - x1), Math.max(z0 - z, 0, z - z1)));
  return Math.max(box(-1010, 384, -878, 560), box(-1250, -450, -1172, -340));
}

/**
 * How sandy the shore is at each point of an outline, 0 to 1: a bay gathers sand and a headland loses it, so it follows
 * the way the outline turns 45 and 90 m either side, with a slow drift that keeps two like bends from being alike. By
 * the causeway and the bridge it is the middle, 0.5, whose beach is the one the straight grid's county has.
 */
function sandiness(p: Float64Array, middle: number): Float64Array {
  const n = p.length / 2;
  const at = (k: number) => [p[2 * (((k % n) + n) % n)]!, p[2 * (((k % n) + n) % n) + 1]!] as const;
  // How far the outline turns to the right about point k, the land's side, over `reach` points either way.
  const turn = (k: number, reach: number) => {
    const [[ax, az], [bx, bz], [cx, cz]] = [at(k - reach), at(k), at(k + reach)];
    const t = Math.atan2(cz - bz, cx - bx) - Math.atan2(bz - az, bx - ax);
    return Math.atan2(Math.sin(t), Math.cos(t));
  };
  const raw = Float64Array.from({ length: n }, (_, k) => {
    const [x, z] = at(k);
    const drift = Math.sin(x * 0.021 + 1.7 * Math.sin(z * 0.013)) * Math.sin(z * 0.018 + 1.1 * Math.sin(x * 0.009) + 0.6);
    const s = middle - 0.55 * turn(k, Math.round(45 / STEP)) - 0.45 * turn(k, Math.round(90 / STEP)) + 0.34 * drift;
    return s + (0.24 - s) * wetShore(x, z);
  });
  const ease = Math.round(20 / STEP);
  return raw.map((_, k) => {
    let sum = 0;
    for (let q = -ease; q <= ease; q++) sum += raw[(k + q + n) % n]!;
    const s = Math.max(0, Math.min(1, sum / (2 * ease + 1)));
    const [x, z] = at(k);
    const link = x > -760 ? smooth(55, 20, Math.min(Math.abs(z + 268), Math.abs(z - 268))) : 0;
    return s + (0.5 - s) * link;
  });
}

/** Metres from one point of the grid to the next. */
const CELL = 2;
/** How far (m) from the edge the grid knows the distance; farther off it says this much. */
const REACH = 60;
/** The seabed is reached this far (m) off the land at most (ShoreField.floor). */
export const SHORE_OUT = 60;
/** Maximum inland extent of an even beach, plus two waves of this amplitude at its edge. */
const BEACH_IN = 14, RIPPLE = 1.1;

/**
 * The distance (m) from the land's edge, more than 0 off the land and less than 0 on it, and how sandy the nearest shore
 * is. From the two come the ground off the land (`floor`) and where the sand begins (`sand`), for the simulation and the
 * drawing alike: in a bay the waterline is 12 m off the land and the sand reaches 14 m in over it, on a headland the
 * waterline is 4 m off and the grass runs down into it.
 */
export class ShoreField {
  private readonly d: Float32Array;
  private readonly s: Float32Array;
  private readonly nx: number;
  private readonly nz: number;

  /** `box`'s sides lie on whole multiples of CELL. `islands`: the field of the islands off the city, which has a box of its own. */
  constructor(coast: readonly CountyCoast[], readonly box: Rect, readonly islands: ShoreField | null = null) {
    this.nx = Math.round((box.maxX - box.minX) / CELL) + 1;
    this.nz = Math.round((box.maxZ - box.minZ) / CELL) + 1;
    const { nx, nz } = this;
    const square = new Float64Array(nx * nz).fill(REACH * REACH);
    const s = (this.s = new Float32Array(nx * nz).fill(0.5));
    for (const { pts: p, sandy } of coast) {
      for (let k = 0; k < p.length; k += 2) {
        const ax = p[k]!, az = p[k + 1]!, bx = p[(k + 2) % p.length]!, bz = p[(k + 3) % p.length]!;
        const ex = bx - ax, ez = bz - az;
        const l2 = ex * ex + ez * ez || 1;
        const s0 = sandy[k / 2]!, s1 = sandy[(k / 2 + 1) % sandy.length]!;
        const i0 = Math.max(0, Math.ceil((Math.min(ax, bx) - REACH - box.minX) / CELL));
        const i1 = Math.min(nx - 1, Math.floor((Math.max(ax, bx) + REACH - box.minX) / CELL));
        const j1 = Math.min(nz - 1, Math.floor((Math.max(az, bz) + REACH - box.minZ) / CELL));
        for (let j = Math.max(0, Math.ceil((Math.min(az, bz) - REACH - box.minZ) / CELL)); j <= j1; j++) {
          const z = box.minZ + j * CELL - az;
          for (let i = i0, q = j * nx + i0; i <= i1; i++, q++) {
            const x = box.minX + i * CELL - ax;
            let t = (x * ex + z * ez) / l2;
            t = t < 0 ? 0 : t > 1 ? 1 : t;
            const u = x - t * ex, v = z - t * ez;
            const far = u * u + v * v;
            if (far < square[q]!) {
              square[q] = far;
              s[q] = s0 + (s1 - s0) * t;
            }
          }
        }
      }
    }
    this.d = new Float32Array(nx * nz);
    const land = new OutlineIndex(coast.map((c) => c.pts));
    for (let j = 0, q = 0; j < nz; j++) for (let i = 0; i < nx; i++, q++) this.d[q] = Math.sqrt(square[q]!) * (land.contains(box.minX + i * CELL, box.minZ + j * CELL) ? -1 : 1);
  }

  /** `v`, one of the grid's two values, between its points; `off` beyond the grid. */
  private read(v: 'd' | 's', off: number, x: number, z: number): number {
    const a = (x - this.box.minX) / CELL, b = (z - this.box.minZ) / CELL;
    if (!(a >= 0 && b >= 0 && a <= this.nx - 1 && b <= this.nz - 1)) return this.islands ? this.islands.read(v, off, x, z) : off;
    const g = this[v];
    const i = Math.min(Math.floor(a), this.nx - 2);
    const j = Math.min(Math.floor(b), this.nz - 2);
    const tu = a - i, tv = b - j, k = j * this.nx + i;
    return (g[k]! * (1 - tu) + g[k + 1]! * tu) * (1 - tv) + (g[k + this.nx]! * (1 - tu) + g[k + this.nx + 1]! * tu) * tv;
  }

  at(x: number, z: number): number {
    return this.read('d', REACH, x, z);
  }

  /** How sandy the nearest shore is, 0 to 1. */
  sandy(x: number, z: number): number {
    return this.read('s', 0.5, x, z);
  }

  /** How far (m) off the land the water begins, by how sandy the shore is. */
  static waterline(sandy: number): number {
    return 4 + 8 * sandy;
  }

  /** The ground off the land's edge at (x, z), 0 on the land: down to the waterline, then to the seabed 30 to SHORE_OUT m out. */
  floor(x: number, z: number): number {
    const d = this.at(x, z);
    if (d <= 0) return 0;
    const s = this.sandy(x, z);
    return beachHeight(d, ShoreField.waterline(s), 30 + 30 * s);
  }

  private sandAt(x: number, z: number, d: number, s: number): number {
    const begins = s > 0.5 ? -2 * BEACH_IN * (s - 0.5) : Math.min(1, 3.2 * (0.5 - s)) * (ShoreField.waterline(s) + 1.5);
    const ragged = Math.sin(x * 0.31 + 2 * Math.sin(z * 0.17)) + Math.sin(z * 0.27 + 2 * Math.sin(x * 0.13));
    return d - begins + ragged * RIPPLE * Math.min(1, 2 * s);
  }

  /** More than 0 where the shore is sand: metres past the ragged line it begins at. */
  sand(x: number, z: number): number {
    return this.sandAt(x, z, this.at(x, z), this.sandy(x, z));
  }

  /** Grass extends down a bank to a metre over the water, but stops at the sand. */
  grassy(x: number, z: number): boolean {
    const d = this.at(x, z);
    // Even at full sandiness and both wave crests, sand cannot reach farther inland.
    if (d < -(BEACH_IN + 2 * RIPPLE)) return true;
    const s = this.sandy(x, z);
    return d < ShoreField.waterline(s) - 1.5 && this.sandAt(x, z, d, s) <= 0;
  }
}

/** A beach's height `d` m off the land: WATER_Y at `waterline`, the seabed from `out` on. */
export function beachHeight(d: number, waterline: number, out: number): number {
  if (d <= waterline) return (WATER_Y * d) / waterline;
  return Math.max(SEABED_Y, WATER_Y + ((SEABED_Y - WATER_Y) * (d - waterline)) / (out - waterline));
}

/** The side (m) of the squares inlandRects is made of: a multiple of every lattice the ground is drawn on. */
const TILE = 16;

/** The land well inside the shore as rectangles, `holes` cut out of them: what is flat and drawn as a few quads. */
export function inlandRects(shore: ShoreField, holes: readonly Rect[]): Rect[] {
  const b = shore.box;
  const x0 = Math.ceil(b.minX / TILE);
  const z0 = Math.ceil(b.minZ / TILE);
  const nx = Math.floor(b.maxX / TILE) - x0;
  const nz = Math.floor(b.maxZ / TILE) - z0;
  // Clear of the edge and of the sand that reaches in over the land.
  const inland = (x: number, z: number) => shore.at(x, z) < -TILE * 0.75 && shore.sand(x, z) < -TILE * 0.9;
  const free = Array.from({ length: nz }, (_, j) => Array.from({ length: nx }, (_, i) => inland((x0 + i + 0.5) * TILE, (z0 + j + 0.5) * TILE)));
  const out: Rect[] = [];
  for (let j = 0; j < nz; j++) {
    for (let i = 0; i < nx; i++) {
      if (!free[j]![i]) continue;
      let i2 = i;
      while (i2 + 1 < nx && free[j]![i2 + 1]) i2++;
      let j2 = j;
      while (j2 + 1 < nz && free[j2 + 1]!.slice(i, i2 + 1).every(Boolean)) j2++;
      for (let q = j; q <= j2; q++) free[q]!.fill(false, i, i2 + 1);
      out.push({ minX: (x0 + i) * TILE, minZ: (z0 + j) * TILE, maxX: (x0 + i2 + 1) * TILE, maxZ: (z0 + j2 + 1) * TILE });
    }
  }
  return rectsMinus(out, holes);
}

/** How many rectangles the sea's shader can take for the shelf (its MAX_COUNTY_LAND). */
export const SHELF_RECTS = 14;

/**
 * The land as the sea's shelf falls away from it: strips from the north shore to the south, each to where most of it is
 * land. The shelf begins 25 m out and is seen only as the water's colour, so a cove or a cape in a strip makes no odds.
 */
export function shelfRects(shore: ShoreField, rects = SHELF_RECTS): Rect[] {
  const b = shore.box;
  const land = (x: number, z: number) => shore.at(x, z) < 0;
  const middle = (v: number[]) => v.sort((p, q) => p - q)[v.length >> 1]!;
  const xs: number[] = [];
  const reach = new Map<number, readonly [number, number]>();
  for (let x = b.minX; x <= b.maxX; x += CELL) {
    let [z0, z1] = [b.minZ, b.maxZ];
    while (z0 < z1 && !land(x, z0)) z0 += CELL;
    while (z1 > z0 && !land(x, z1)) z1 -= CELL;
    // The Sound's capes and the west's: a strip ends where the shore still runs for half the county's length.
    if (z1 - z0 < (b.maxZ - b.minZ) / 2) continue;
    xs.push(x);
    reach.set(x, [z0, z1]);
  }
  const wide = xs.length / rects;
  return Array.from({ length: rects }, (_, k) => {
    const own = xs.slice(Math.round(k * wide), Math.round((k + 1) * wide) + 1);
    return { minX: own[0]!, minZ: middle(own.map((x) => reach.get(x)![0])), maxX: own[own.length - 1]!, maxZ: middle(own.map((x) => reach.get(x)![1])) };
  });
}
