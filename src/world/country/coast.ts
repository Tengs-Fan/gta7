// The county's coast on a city plan that bends: one drawn outline in place of the land's rectangles, and the grid of
// distances to it that the ground is worked out from. The straight grid keeps the rectangles (COUNTY_LAND), and with
// them every number recorded on it.
//
// It gains and loses only empty ground: every plot, road and thing that stands on the county stays on its land
// (tests/unit/county_coast.test.ts). On the east it only gains, up to capes that leave Lomas Sound 110 m of water, and it
// keeps the old shore where the causeway and the bridge land. The river's mouth is the cove in the north, the marsh with
// its islets the one in the south.

import { rectsMinus, type Rect } from '../layout';
import { OutlineIndex, shoreCurve, type Shore } from '../outline';
import type { Coast } from '../streets';

const at = (points: ReadonlyArray<readonly [number, number, 'cut'?]>, edge: 'beach' | 'rock'): Shore[] => points.map(([x, z, cut]) => (cut ? [x, z, edge, cut] : [x, z, edge]));

/** Clockwise from the north-west corner. */
const MAINLAND: readonly Shore[] = [
  ...at([[-2322, -380], [-2312, -460], [-2322, -540], [-2296, -596], [-2230, -612], [-2160, -600], [-2098, -588], [-2069, -546], [-2038, -523], [-1996, -530], [-1964, -568], [-1910, -612]], 'beach'),
  ...at([[-1840, -628], [-1770, -602], [-1700, -593], [-1620, -606], [-1540, -620], [-1460, -606], [-1395, -598], [-1350, -584]], 'rock'),
  // The river's mouth, narrowing to where the creek comes out of the fields.
  ...at([[-1334, -534], [-1312, -482], [-1280, -446], [-1240, -428], [-1204, -402], [-1194, -352], [-1185, -352], [-1187, -398], [-1190, -434], [-1182, -478], [-1170, -534], [-1136, -588]], 'beach'),
  ...at([[-1062, -614], [-985, -604], [-905, -624], [-836, -606], [-776, -562]], 'rock'),
  // The Sound: a bay behind the north-east cape, the causeway, the drive-in's cape, the bridge, the south cape.
  ...at([[-738, -505], [-712, -452], [-672, -412]], 'beach'),
  ...at([[-638, -372], [-640, -330]], 'rock'),
  ...at([[-672, -302], [-700, -290, 'cut'], [-700, -246, 'cut'], [-684, -222], [-662, -184], [-672, -138], [-704, -96], [-718, -52], [-700, -8]], 'beach'),
  ...at([[-660, 34], [-636, 84], [-638, 138], [-664, 184]], 'rock'),
  ...at([[-690, 222], [-700, 250, 'cut'], [-700, 286, 'cut'], [-686, 312], [-662, 346], [-658, 392], [-680, 436], [-692, 484], [-722, 536], [-774, 578], [-832, 588]], 'beach'),
  // The marsh.
  ...at([[-874, 556], [-886, 506], [-872, 462], [-886, 420], [-916, 392], [-942, 408], [-966, 382], [-996, 396], [-1012, 440], [-1004, 486], [-1022, 536], [-1062, 578]], 'beach'),
  ...at([[-1130, 602], [-1210, 592], [-1290, 614], [-1370, 596], [-1440, 576], [-1520, 592], [-1610, 610], [-1700, 590], [-1780, 598], [-1860, 618], [-1924, 592]], 'rock'),
  ...at([[-1954, 552], [-1988, 526], [-2034, 524], [-2070, 550], [-2104, 588], [-2172, 600], [-2242, 566], [-2292, 505], [-2318, 430], [-2308, 350], [-2314, 290], [-2292, 256], [-2248, 238], [-2218, 204], [-2224, 166], [-2262, 140], [-2304, 116], [-2324, 50], [-2310, -40], [-2320, -130], [-2302, -220], [-2324, -300], [-2322, -380]], 'beach'),
];

/** The marsh's islets: x, z, length, breadth and turn (rad). */
const ISLETS: ReadonlyArray<readonly [number, number, number, number, number]> = [
  [-950, 452, 17, 8, 0.5], [-918, 478, 12, 7, -0.4], [-962, 508, 20, 9, 1.2], [-920, 534, 10, 6, 0.2], [-978, 556, 9, 6, 0.8],
];

/** The land's edge as closed curves, the land on their right, as the city's coast is. */
export function countyCoast(): Coast[] {
  const main = shoreCurve(MAINLAND);
  const islets = ISLETS.map(([x, z, a, b, turn]): Coast => {
    const pts: number[] = [];
    for (let k = 0; k < 16; k++) {
      const t = (k * Math.PI) / 8;
      const [u, v] = [a * Math.cos(t), b * Math.sin(t) * (1 + 0.2 * Math.cos(2 * t + turn))];
      pts.push(x + u * Math.cos(turn) - v * Math.sin(turn), z + u * Math.sin(turn) + v * Math.cos(turn));
    }
    return { pts: Float64Array.from(pts), edge: pts.filter((_, k) => k % 2 === 0).map(() => 'beach') };
  });
  return [{ pts: Float64Array.from(main.pts), edge: main.edge }, ...islets];
}

/** Metres from one point of the grid to the next. */
const CELL = 4;
/** How far (m) from the edge the grid knows the distance; farther off it says this much. */
const REACH = 56;

/** The distance (m) from the land's edge, more than 0 off the land and less than 0 on it. */
export class ShoreField {
  private readonly d: Float32Array;
  private readonly nx: number;
  private readonly nz: number;

  /** `box`'s sides lie on whole multiples of 4 m. */
  constructor(coast: readonly Coast[], readonly box: Rect) {
    this.nx = Math.round((box.maxX - box.minX) / CELL) + 1;
    this.nz = Math.round((box.maxZ - box.minZ) / CELL) + 1;
    const { nx, nz } = this;
    this.d = new Float32Array(nx * nz).fill(REACH);
    for (const { pts: p } of coast) {
      for (let k = 0; k < p.length; k += 2) {
        const [ax, az, bx, bz] = [p[k]!, p[k + 1]!, p[(k + 2) % p.length]!, p[(k + 3) % p.length]!];
        const l2 = (bx - ax) ** 2 + (bz - az) ** 2 || 1;
        const j1 = Math.min(nz - 1, Math.floor((Math.max(az, bz) + REACH - box.minZ) / CELL));
        const i1 = Math.min(nx - 1, Math.floor((Math.max(ax, bx) + REACH - box.minX) / CELL));
        for (let j = Math.max(0, Math.ceil((Math.min(az, bz) - REACH - box.minZ) / CELL)); j <= j1; j++) {
          for (let i = Math.max(0, Math.ceil((Math.min(ax, bx) - REACH - box.minX) / CELL)); i <= i1; i++) {
            const [x, z] = [box.minX + i * CELL, box.minZ + j * CELL];
            const t = Math.max(0, Math.min(1, ((x - ax) * (bx - ax) + (z - az) * (bz - az)) / l2));
            const q = j * nx + i;
            this.d[q] = Math.min(this.d[q]!, Math.hypot(x - ax - t * (bx - ax), z - az - t * (bz - az)));
          }
        }
      }
    }
    const land = new OutlineIndex(coast.map((c) => c.pts));
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) if (land.contains(box.minX + i * CELL, box.minZ + j * CELL)) this.d[j * nx + i] = -this.d[j * nx + i]!;
  }

  at(x: number, z: number): number {
    const u = (x - this.box.minX) / CELL;
    const v = (z - this.box.minZ) / CELL;
    if (!(u >= 0 && v >= 0 && u <= this.nx - 1 && v <= this.nz - 1)) return REACH;
    const i = Math.min(Math.floor(u), this.nx - 2);
    const j = Math.min(Math.floor(v), this.nz - 2);
    const [tu, tv, k] = [u - i, v - j, j * this.nx + i];
    const d = this.d;
    return (d[k]! * (1 - tu) + d[k + 1]! * tu) * (1 - tv) + (d[k + this.nx]! * (1 - tu) + d[k + this.nx + 1]! * tu) * tv;
  }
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
  const free = Array.from({ length: nz }, (_, j) => Array.from({ length: nx }, (_, i) => shore.at((x0 + i + 0.5) * TILE, (z0 + j + 0.5) * TILE) < -TILE * 0.75));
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

/** How many rectangles the sea's shader can take for the shelf (render/sea.ts MAX_COUNTY_LAND). */
const SHELF_RECTS = 14;

/**
 * The land as the sea's shelf falls away from it: strips from the north shore to the south, each to where most of it is
 * land. The shelf begins 25 m out and is seen only as the water's colour, so a cove or a cape in a strip makes no odds.
 */
export function shelfRects(shore: ShoreField): Rect[] {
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
  const wide = xs.length / SHELF_RECTS;
  return Array.from({ length: SHELF_RECTS }, (_, k) => {
    const own = xs.slice(Math.round(k * wide), Math.round((k + 1) * wide) + 1);
    return { minX: own[0]!, minZ: middle(own.map((x) => reach.get(x)![0])), maxX: own[own.length - 1]!, maxZ: middle(own.map((x) => reach.get(x)![1])) };
  });
}
