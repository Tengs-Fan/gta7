// Southbank. A street has storefronts below a shared cornice, not one
// enormous lot face. Taller buildings step back from the old property line.
// Keep the same limits in westBlocks, the shadow casters and the map.
import * as THREE from 'three';
import { Rng } from '../../core/rng';
import { CURB_H } from '../../world/constants';
import { toWorld, worldBounds, type Frame } from '../../world/frame';
import { WEST_BLOCKS } from '../../world/country/southParcels';
import { GROVE_HOUSE } from '../../world/country/mailRound';
import { WEST_BUILDINGS, type WestBuilding, type WestRoof } from '../../world/country/westBlocks';
import type { HarbourBuilding } from '../../world/country/harbour';
import { hashInts, type Side as Direction } from '../../world/layout';
import { LodBatch } from '../city/kitLod';
import { GeoBuilder, scaleRgb, type RGB } from '../geo';
import { lin, on, sides, type buildHarbourTowers } from './burrardTowers';
import { GLASS, harbourFaces } from './harbourGlass';
import { HarbourTerraces, type Side } from './harbourTerraces';
import { prism } from '../city/rooftops';
import { buildWestLanes } from './westLanes';
import { westCrown } from './westRoofs';
import { finishRegion, goodsRegion, roomRegion, SHOPS, type Region } from './harbourWindows';
import type { CountryView } from './index';
import { boxC, face, type V } from './parts';
import { WestTrades, tubeColor, type ShopFront } from './westTrades';
import { GROVE_GLASS } from './groveHouse';
import { withGrime } from '../city/shopKit';
import { brickOf, CONDOS, StreetKit, weathered, type WallKind } from './westFronts';

type Materials = NonNullable<ReturnType<typeof buildHarbourTowers>>;
const SIDES: Direction[] = ['S', 'E', 'N', 'W'];
const GROUND = 0.04;
const SHOPS_H = 4.8;
const STONE: RGB = [0.59, 0.55, 0.48];
const PAPER: RGB = [0.77, 0.79, 0.73];
const IRON: RGB = [0.046, 0.064, 0.073];
const RUBBER: RGB = [0.057, 0.052, 0.047];
const CHALK: RGB = [0.52, 0.51, 0.48];
const BRASS: RGB = [0.74, 0.44, 0.18];
const WHITE: RGB = [1, 1, 1];
const WOOD: RGB = [0.34, 0.14, 0.064];
const CLAY: RGB[] = [[0.91, 0.72, 0.59], [0.87, 1.33, 1.48], [0.48, 0.61, 0.63], [1.2, 1.47, 1.21],
  [1.14, 0.88, 0.74], [0.58, 0.44, 0.34], [0.55, 0.92, 1.03]];
const TINTS: RGB[] = [[0.55, 0.65, 0.69], [0.47, 0.56, 0.54], [0.62, 0.70, 0.70], [0.55, 0.61, 0.69], [0.63, 0.54, 0.46], [0.36, 0.43, 0.49]];
const EDGES: RGB[] = [PAPER, STONE, CHALK, IRON, [0.33, 0.42, 0.43], [0.37, 0.21, 0.14]];
const BEACH_PAINT: RGB[] = [[0.96, 0.88, 0.64], [0.38, 0.73, 0.79], [0.99, 0.98, 0.9], [0.72, 0.9, 0.78], [0.81, 0.52, 0.46]];
const TILES: RGB[] = [[0.12, 0.13, 0.11], [0.22, 0.23, 0.21], [0.17, 0.15, 0.14], [0.24, 0.26, 0.25]];
const UNIT = [0, 0, 1, 0, 1, 1, 0, 1];

function panel(g: GeoBuilder, s: Side, u: number, v: number, y: number, top: number, d: number, uv = UNIT, color: RGB = WHITE) {
  const [ax, az] = s.at(u, d), [bx, bz] = s.at(v, d);
  g.quad(ax, y, az, bx, y, bz, bx, top, bz, ax, top, az, uv, color);
}

function block(g: GeoBuilder, s: Side, u: number, v: number, y: number, top: number, back: number, out: number, color: RGB, underside = true) {
  const [ax, az] = s.at(u, back), [bx, bz] = s.at(v, out);
  boxC(g, Math.min(ax, bx), y, Math.min(az, bz), Math.max(ax, bx), top, Math.max(az, bz), color, underside);
}

function spot(s: Side, u: number, y: number, d: number): V {
  const [x, z] = s.at(u, d);
  return [x, y, z];
}

function lid(g: GeoBuilder, s: Side, u: number, v: number, y: number, d: number, e: number, uv: number[], c: RGB = WHITE, slope = 0) {
  g.quad(...spot(s, u, y, d), ...spot(s, v, y, d), ...spot(s, v, y + slope, e), ...spot(s, u, y + slope, e), uv, c);
}

function cheek(g: GeoBuilder, s: Side, u: number, y: number, top: number, d: number, e: number, uv = UNIT, c: RGB = WHITE) {
  g.quad(...spot(s, u, y, d), ...spot(s, u, y, e), ...spot(s, u, top, e), ...spot(s, u, top, d), uv, c);
}

// A pilaster trapped between cornices exposes only its front and the two returns.
// Do not submit three more faces behind the curtain wall and inside the cornices.
function pilaster(g: GeoBuilder, s: Side, a: number, b: number, low: number, high: number, d: number, c: RGB) {
  panel(g, s, a, b, low, high, d, UNIT, c);
  cheek(g, s, a, low, high, 0, d, UNIT, c);
  cheek(g, s, b, low, high, d, 0, UNIT, c);
}

function wall(g: GeoBuilder, s: Side, base: number, top: number, floors: number, seed: number, tint: RGB, glass: boolean) {
  const [cols, rows, pitch] = glass ? [GLASS.cols, GLASS.rows, GLASS.panel] : [8, 4, 3];
  const a = (seed % cols) / cols, b = ((seed >>> 7) % rows) / rows;
  const u = a + Math.max(1, Math.round(s.len / pitch)) / cols, v = b + floors / rows;
  panel(g, s, 0, s.len, base, top, 0, [a, b, u, b, u, v, a, v], tint);
}

/** Strip of soffit and the three sides of the rail above it. The projecting
 * ends cast real shadows while keeping a whole row in the same two batches. */
function balcony(solid: GeoBuilder, glass: GeoBuilder, s: Side, a: number, b: number, y: number, out: number, rim: RGB, tint: RGB) {
  pilaster(solid, s, a, b, y - 0.08, y + 0.16, out, rim);
  lid(solid, s, a, b, y + 0.16, out, 0, UNIT, rim);
  lid(solid, s, a, b, y - 0.08, 0, out, UNIT, rim);
  const [v0, v1] = GLASS.rail;
  const top = y + 1.15;
  const u = (b - a) / (GLASS.panel * GLASS.cols);
  const uv = [0, v0, u, v0, u, v1, 0, v1];
  for (const reverse of [false, true]) {
    panel(glass, s, reverse ? b : a, reverse ? a : b, y + 0.16, top, out - 0.045, uv, tint);
    const from = reverse ? 0 : out - 0.045, to = reverse ? out - 0.045 : 0;
    cheek(glass, s, a, y + 0.16, top, from, to, uv, tint);
    cheek(glass, s, b, y + 0.16, top, to, from, uv, tint);
  }
}

// Almost all flights and both bridge approaches look down at roofs.
// Vary the equipment, pitches of skylights, parapets and paint by address.
function roof(g: GeoBuilder, r: WestRoof, rng: Rng, top: boolean) {
  const h = r.h;
  g.flat(r.minX, r.minZ, r.maxX, r.maxZ, h, { kind: 'unit' }, rng.pick(TILES));
  const x = (r.minX + r.maxX) / 2, z = (r.minZ + r.maxZ) / 2;
  if (!top) return;
  const vx = (r.maxX - r.minX) * 0.14, vz = (r.maxZ - r.minZ) * 0.19;
  const tank = rng.chance(0.38);
  const high = tank ? 1.17 : 0.53;
  const a = x + rng.range(-vx, vx), b = z + rng.range(-vz, vz);
  boxC(g, a - 1.25, h, b - 1.3, a + 1.25, h + high, b + 1.3, tank ? IRON : CHALK);
  boxC(g, a - 1.33, h + high - 0.04, b - 1.38, a + 1.33, h + high + 0.12, b + 1.38, tank ? CHALK : STONE);
  if (r.maxX - r.minX > 13) {
    const toward = a > x ? -1 : 1;
    for (let i = -1; i <= 1; i++) {
      const c = x + toward * vx * 1.41, d = z + i * vz * 0.76;
      boxC(g, c - 0.76, h, d - 0.48, c + 0.76, h + 0.39, d + 0.48, RUBBER);
      boxC(g, c - 0.68, h + 0.39, d - 0.39, c + 0.68, h + 0.45, d + 0.39, [0.17, 0.29, 0.31]);
    }
  }
}

class Bank {
  readonly glass = new GeoBuilder(true);
  readonly brick = new GeoBuilder(true);
  readonly body = new GeoBuilder(true, false, 'no-uv');
  readonly face = new GeoBuilder(true);
  readonly trim = new LodBatch('no-uv');
  readonly rooms = new GeoBuilder();
  readonly sheen = new GeoBuilder();
  readonly spill = new GeoBuilder(true);
  readonly trades = new WestTrades();
  readonly gardens = new HarbourTerraces(this.trades.paint, this.face);

  /** Saint-Azur's scanned walls and shop fronts, where there are any (westFronts.ts). */
  private readonly kit: StreetKit | null;
  /** The glass of the lot being drawn. */
  private pane: WallKind = 'clear';

  constructor(readonly view: CountryView) {
    this.kit = StreetKit.of(view);
  }

  private worn(c: RGB, keep = 0.6): RGB {
    return this.kit ? weathered(c, keep) : c;
  }

  private wall(s: Side, base: number, top: number, floors: number, seed: number, tint: RGB, glass: boolean) {
    if (!this.kit) return wall(glass ? this.glass : this.brick, s, base, top, floors, seed, tint, glass);
    const { kind, color } = glass ? { kind: this.pane, color: WHITE } : brickOf(tint);
    this.kit.wall(kind, s.at(0, 0), s.at(s.len, 0), base, top, hashInts(seed, 0x51), color, floors);
  }

  /** An upright pier of the building's own brick, or cased in its trim. */
  private pier(s: Side, a: number, b: number, low: number, high: number, back: number, out: number, clay: RGB | null, trim: RGB) {
    if (!clay) {
      panel(this.body, s, a, b, low, high, out, UNIT, trim);
      cheek(this.body, s, a, low, high, back, out, UNIT, trim);
      cheek(this.body, s, b, low, high, out, back, UNIT, trim);
      return;
    }
    const { kind, color } = brickOf(clay), kit = this.kit!;
    kit.blank(kind, s.at(a, out), s.at(b, out), low, high, color, a);
    kit.blank(kind, s.at(a, back), s.at(a, out), low, high, color);
    kit.blank(kind, s.at(b, out), s.at(b, back), low, high, color);
  }

  /** The shops of a street wall in Saint-Azur's joinery: fronts of a real shop's width, the lot's own tenant in the middle. */
  private fronts(f: Frame, s: Side, trade: ShopFront, seed: number, trim: RGB, clay: RGB | null) {
    const kit = this.kit!, w = s.len, at = -0.14, top = SHOPS_H - 0.08;
    const { id, boardUV } = trade;
    const fill = SHOPS[id];
    const n = Math.max(1, Math.round((w - 0.8) / 6.6)), span = (w - 0.8) / n;
    for (let j = 0; j <= n; j++) {
      const u = 0.4 + span * j;
      this.pier(s, j ? u - 0.22 : 0, j < n ? u + 0.22 : w, GROUND, top, -1, 0, clay, trim);
    }
    for (let j = 0; j < n; j++) {
      const a = 0.4 + span * j + 0.22, b = a + span - 0.44;
      const own = j === n >> 1, pick = hashInts(seed, j, 0x5f0);
      const [ax, az] = s.at(a, at), [bx, bz] = s.at(b, at);
      const front = { ax, az, bx, bz, y0: CURB_H, y1: top, gap: 1, seed: pick };
      if (id === 'lobby') {
        kit.shops.lobby(front, own ? (b - a) / 2 : null, 0, seed);
        if (own) block(this.body, s, a + 0.4, b - 0.4, 3.5, 3.66, 0, 1.5, IRON);
      } else {
        const awning = fill.cover !== 'none' && pick % 4 > 0;
        kit.shop(front, own ? id : null, pick, 0, awning);
        if (awning) this.view.city.overhangs.add(ax, az, ...s.at(b, at + 1.3), 2.6, f);
      }
      if (own) {
        const half = Math.min((b - a) / 2 - 0.3, 2.6), mid = (a + b) / 2, y = top - (id === 'lobby' ? 0.36 : 0.62), r = half * 0.16;
        block(this.body, s, mid - half - 0.05, mid + half + 0.05, y - r - 0.03, y + r + 0.03, at, at + 0.215, IRON);
        this.board(s, mid - half, mid + half, y - r, y + r, at + 0.225, boardUV);
      }
      const [x, z] = s.at((a + b) / 2, at), [ox, oz] = s.at((a + b) / 2, at + 1);
      const light = scaleRgb(lin(fill.light), 0.42);
      lid(this.spill, s, a, b, CURB_H + 0.006, 3.6, at + 0.05, on(finishRegion('spill')), light);
      this.view.city.wet.fixtures.push({ ...toWorld(f, x, z), y: 2.1, nx: f.cos * (ox - x) + f.sin * (oz - z), nz: f.cos * (oz - z) - f.sin * (ox - x), size: 1.2, color: scaleRgb(light, 0.5) });
    }
  }

  private board(s: Side, a: number, b: number, y: number, h: number, d: number, reg: Region, c: RGB = WHITE) {
    panel(this.face, s, a, b, y, h, d, on(reg), c);
  }

  // The shop windows are shallow rooms. A passer-by sees merchandise move
  // against the back wall, clerestory, ceiling lights and polished floor.
  private shop(f: Frame, s: Side, trade: ShopFront, seed: number, trim: RGB, service: boolean, turn: -1 | 0 | 1) {
    const { id, boardUV, frame } = trade;
    // At a corner the second window starts beyond the first shop's display case.
    const curb = -0.45, back = -1.68;
    const pier = -back + 0.14;
    const w = s.len, left = turn < 0 ? pier : 0.66, right = w - (turn > 0 ? pier : 0.66);
    const n = service ? 3 : Math.max(2, Math.round((right - left) / 4.45)), span = (right - left) / n;
    const door = service ? 1 : seed % n;
    const fill = SHOPS[id];
    const desk = service && id !== 'vintage';
    const clinic = desk && id === 'optical';
    const street = this.trim.near;
    const jamb = on(finishRegion('cheek'));
    const inset = 0.13;
    const tall = 3.43;
    // The adjoining facade closes both ends. A solid box here also draws its
    // end cap through that wall, right on top of the neighbouring siding.
    panel(this.body, s, 0, w, tall, SHOPS_H, 0, UNIT, frame);
    lid(this.body, s, right, left, tall, 0, curb, UNIT, frame);
    for (const [a, b] of [[0, left], [right, w]] as const) {
      panel(this.body, s, a, b, GROUND, tall, 0, UNIT, trim);
      block(street, s, a, b, GROUND, 0.64, 0, 0.06, IRON, false);
    }
    cheek(this.body, s, left, GROUND, tall, 0, curb, UNIT, trim);
    cheek(this.body, s, right, GROUND, tall, curb, 0, UNIT, trim);
    cheek(this.rooms, s, left, CURB_H, tall, curb, back, jamb);
    cheek(this.rooms, s, right, CURB_H, tall, back, curb, jamb);
    lid(this.rooms, s, left, right, CURB_H + 0.004, curb, back, on(finishRegion('boards')));
    for (let j = 0; j < n; j++) {
      const a = left + j * span, b = a + span;
      const center = (a + b) / 2;
      if (desk) {
        const hall = clinic ? this.trades.reception : this.trades.precinct;
        panel(this.face, s, a, b, 0.61, tall, back, on(hall, j / n, (j + 1) / n));
      } else panel(this.rooms, s, a, b, 0.61, tall, back, on(roomRegion(id, j)));
      lid(this.rooms, s, a, b, tall - 0.02, back, curb, on(finishRegion('ceiling')));
      if (!this.view.software) panel(this.sheen, s, a, b, j === door ? 0.31 : 0.67, tall, curb, on(finishRegion('sheen')));
      if (j > 0) block(this.body, s, a - inset, a + inset, GROUND, tall, curb - 0.11, 0, frame, false);
      if (j === door) {
        panel(this.rooms, s, a, b, CURB_H, 0.61, back, jamb);
        for (const u of [center - 1.04, center, center + 1.04]) {
          block(this.body, s, u - 0.056, u + 0.056, GROUND, tall, curb - 0.05, curb + 0.064, IRON, false);
        }
        for (const dir of [-1, 1]) {
          const x = center + dir * 0.135;
          block(street, s, x - 0.02, x + 0.02, 0.92, 1.64, curb + 0.01, curb + 0.16, BRASS);
        }
        block(this.body, s, a, b, GROUND, 0.33, curb - 0.07, curb + 0.03, IRON, false);
        block(this.body, s, a, b, 2.53, 2.64, curb - 0.08, curb + 0.03, IRON);
        this.board(s, center - 0.93, center + 0.93, 2.56, 2.61, curb + 0.038, this.trades.neon);
      } else {
        const bottom = 0.7;
        block(this.body, s, a, b, GROUND, bottom, back, curb + 0.05, frame, false);
        if (desk) {
          const health = clinic ? [0.062, 0.32, 0.26] as const : [0.04, 0.085, 0.164] as const;
          for (let i = 0; i < 3; i++) {
            const seat = a + (b - a) * (i + 0.5) / 3;
            block(street, s, seat - 0.41, seat + 0.41, bottom, 0.86, curb - 0.89, curb - 0.46, CHALK);
            block(street, s, seat - 0.37, seat + 0.37, 0.84, 1.38, curb - 0.87, curb - 0.77, health);
          }
          for (const y of [1.48, 1.68]) panel(this.body, s, a, b, y, y + 0.066, curb + 0.017, UNIT, PAPER);
          if (clinic) {
            panel(this.body, s, center - 0.29, center + 0.29, 1.99, 2.16, curb + 0.02, UNIT, health);
            panel(this.body, s, center - 0.085, center + 0.085, 1.785, 2.35, curb + 0.025, UNIT, health);
          } else {
            for (let k = 0; k < 16; k++) {
              const low = 1.54 + 0.056 * (k % 2);
              panel(this.body, s, a + span * k / 16, a + span * (k + 1) / 16, low, low + 0.064, curb + 0.02, UNIT, health);
            }
          }
        } else panel(this.rooms, s, a, b, bottom, bottom + span * 0.269, curb - 0.34, on(goodsRegion(id, j + (seed & 1))));
        for (const u of [a + span / 3, b - span / 3]) {
          block(street, s, u - 0.027, u + 0.027, bottom, tall, curb - 0.04, curb + 0.04, IRON);
        }
        block(street, s, a, b, 2.75, 2.82, curb - 0.04, curb + 0.04, IRON);
        block(street, s, a + 0.025, b - 0.025, 0.58, bottom, curb - 0.064, -0.052, trim);
      }
    }
    if (desk) {
      const center = w / 2;
      block(street, s, center - 1.5, center + 1.5, GROUND, 1.23, back + 0.09, back + 0.52, frame);
      block(street, s, center - 1.53, center + 1.53, 1.23, 1.32, back + 0.08, back + 0.59, PAPER);
      block(street, s, center - 0.86, center - 0.74, 1.32, 1.51, back + 0.19, back + 0.34, IRON);
      block(street, s, center - 1.14, center - 0.46, 1.46, 1.86, back + 0.19, back + 0.32, RUBBER);
    }
    // Give each shop one reflection, using the brighter projecting sign when present.
    const letters = ['coffee', 'lobby', 'vintage', 'bikes', 'salt', 'records', 'books', 'noodles'].indexOf(id);
    const blade = letters >= 0 && id !== 'lobby' && (service || seed % 3 === 0);
    const reflect = (u: number, y: number, d: number, size: number, color: RGB) => {
      const [x, z] = s.at(u, d), [outX, outZ] = s.at(u, d + 1);
      const dx = outX - x, dz = outZ - z;
      this.view.city.wet.fixtures.push({ ...toWorld(f, x, z), y, nx: f.cos * dx + f.sin * dz, nz: f.cos * dz - f.sin * dx, size, color });
    };
    if (!this.view.software) {
      const color = scaleRgb(lin(fill.light), 0.52);
      lid(this.spill, s, left, right, CURB_H + 0.006, 3.76, curb + 0.05, on(finishRegion('spill')), color);
      if (!blade) reflect((left + right) / 2, (0.67 + tall) / 2, curb, 1.32, scaleRgb(color, 0.53));
    }
    const half = Math.min(w * 0.42, 3.06), mid = w / 2;
    const y = 4.097, r = half * 0.204;
    block(this.body, s, mid - half - 0.07, mid + half + 0.07, y - r - 0.035, y + r + 0.035, -0.05, 0.064, IRON);
    this.board(s, mid - half, mid + half, y - r, y + r, 0.074, boardUV);
    if (fill.cover !== 'none') {
      const doorAt = left + (door + 0.5) * span;
      const striped = fill.cover === 'awning' && seed % 3 !== 0;
      const a = striped ? 0.29 : Math.max(0.29, doorAt - 3.9);
      const b = striped ? w - 0.29 : Math.min(w - 0.29, doorAt + 3.9);
      const d = striped ? 1.42 : 1.81;
      const h = striped ? 2.96 : 3.27;
      if (striped) {
        const count = Math.ceil((b - a) / 5);
        for (let j = 0; j < count; j++) {
          const u = a + (b - a) * j / count, v = a + (b - a) * (j + 1) / count;
          const [l, v0, u1, v1] = trade.clothUV;
          const stripe = [l, v0, l, v1, u1, v1, u1, v0];
          lid(this.face, s, u, v, h, d, -0.016, stripe, WHITE, 0.49);
          lid(this.face, s, v, u, h, d, -0.016, stripe, CHALK, 0.49);
          panel(this.face, s, u, v, h - 0.25, h, d, stripe);
        }
        for (const u of [a, b]) {
          const [ax, az] = s.at(u, 0), [bx, bz] = s.at(u, d);
          const k = u === a ? 1 : -1;
          const [cx, cz] = s.at(u - k, 0);
          face(this.body, spot(s, u, h - 0.24, 0), [bx, h - 0.24, bz], [bx, h, bz], [ax, h + 0.49, az], [cx - ax, 0, cz - az], frame);
        }
      } else {
        block(this.body, s, a, b, h - 0.19, h, -0.1, d, IRON);
        this.board(s, a + 0.07, b - 0.07, h - 0.135, h - 0.076, d + 0.008, this.trades.neon);
        lid(this.face, s, a + 0.14, b - 0.14, h - 0.20, 0, d - 0.15, on(this.trades.siding));
      }
      const [x, z] = s.at(a, 0), [x1, z1] = s.at(b, d);
      this.view.city.overhangs.add(x, z, x1, z1, h - 0.2, f);
    }
    // Hanging blade on a brass arm, equally legible from both directions.
    if (blade) {
      const p = seed % 2 ? 1.06 : w - 1.06;
      const y = 4.23, h = id === 'vintage' ? 5.59 : 4.78;
      if (!this.view.software) reflect(p, y + h / 2, 1.045, 0.62, scaleRgb(lin(tubeColor(letters)), 0.38));
      for (const v of [y + 0.39, y + h - 0.39]) block(this.body, s, p - 0.07, p + 0.07, v, v + 0.18, -0.06, 1.06, IRON);
      const range = this.trades.blades;
      const strip: Region = [(letters + 0.06) / 8, range[1], (letters + 0.94) / 8, range[3]];
      block(this.body, s, p - 0.105, p + 0.105, y, y + h, 0.41, 1.68, IRON);
      for (const k of [-1, 1]) {
        cheek(this.face, s, p + k * 0.115, y + 0.04, y + h - 0.04, 1.045 + k * 0.62, 1.045 - k * 0.62, on(strip));
      }
      this.board(s, p - 0.043, p + 0.043, y + 0.045, y + h - 0.045, 1.692, this.trades.neon, [1, 0.24, 0.075]);
    } else if (seed % 3 !== 2 || service) {
      const p = seed % 2 ? 0.76 : w - 0.76;
      block(this.body, s, p - 0.056, p + 0.056, 4.95, 5.04, -0.09, 1.52, BRASS);
      block(this.body, s, p - 0.066, p + 0.066, 3.65, 4.95, 0.18, 1.48, IRON);
      for (const k of [-1, 1]) {
        cheek(this.face, s, p + k * 0.07, 3.69, 4.9, 0.83 + k * 0.6, 0.83 - k * 0.6, on(trade.flagUV));
      }
    }
  }

  private lane(s: Side, seed: number, style: WestBuilding['style'], color: RGB) {
    const w = s.len;
    const back = s.len * (seed % 2 ? 0.31 : 0.68);
    panel(this.body, s, 0, w, GROUND, SHOPS_H, 0, UNIT, color);
    block(this.body, s, 0, w, GROUND, 0.56, -0.01, 0.05, IRON, false);
    const large = style === 'loft' || style === 'office' || seed % 3 === 0;
    const half = large ? 2.34 : 0.74;
    const h = large ? 3.51 : 2.52;
    block(this.body, s, back - half - 0.1, back + half + 0.1, GROUND, h + 0.11, 0, 0.09, IRON, false);
    if (large) this.board(s, back - half, back + half, CURB_H, h, 0.097, this.trades.shutter);
    else {
      panel(this.body, s, back - half, back + half, CURB_H, h, 0.096, UNIT, scaleRgb(color, 0.45));
      block(this.trim.near, s, back + 0.42, back + 0.52, 0.94, 1.25, 0.1, 0.19, BRASS);
      block(this.trim.near, s, back - 0.31, back + 0.31, 1.56, 2.26, 0.095, 0.12, RUBBER);
    }
    const lamp = h + 0.51;
    block(this.trim.near, s, back - 0.36, back + 0.36, lamp - 0.08, lamp + 0.19, 0, 0.26, IRON);
    this.board(s, back - 0.3, back + 0.3, lamp - 0.042, lamp + 0.104, 0.27, this.trades.neon);
    const vent = back < w / 2 ? w * 0.8 : w * 0.2;
    block(this.trim.near, s, vent - 0.51, vent + 0.51, 2.12, 3.15, 0, 0.13, RUBBER);
    for (let i = 0; i < 7; i++) {
      const y = 2.21 + i * 0.135;
      panel(this.trim.near, s, vent - 0.44, vent + 0.44, y, y + 0.068, 0.14, UNIT, CHALK);
    }
  }

  private home(s: Side, color: RGB, seed: number) {
    const w = s.len, right = seed % 2 === 1, p = right ? w - 1.92 : 1.92;
    const a = right ? 0.21 : 3.46, b = right ? w - 3.46 : w - 0.21;
    const street = this.trim.near, rooms = this.trades.homes;
    const [u, v, u1, v1] = this.trades.siding;
    const y = (h: number) => v + (v1 - v) * (h - GROUND) / (SHOPS_H - GROUND);
    const timber = (l: number, r: number, low: number, high: number) =>
      panel(this.face, s, l, r, low, high, 0, on([u, y(low), u1, y(high)], l / w, r / w), color);
    // Cut the cedar around each opening in street order. A 50 cm reveal keeps
    // adjacent rooms clear of each other at the tightest two-sided corner.
    let edge = 0;
    const bay = (l: number, r: number, room: number, mirror: boolean) => {
      const door = room === 0, lo = door ? 0.31 : 0.88, hi = door ? 2.62 : 3.18;
      const frame = door ? 0.21 : 0.11;
      timber(edge, l, GROUND, SHOPS_H);
      timber(l, r, GROUND, lo);
      timber(l, r, hi, SHOPS_H);
      edge = r;
      const d = 0.047, back = -0.5, jamb = on(finishRegion('cheek'));
      cheek(this.rooms, s, l, lo, hi, d, back, jamb);
      cheek(this.rooms, s, r, lo, hi, back, d, jamb);
      lid(this.rooms, s, l, r, lo, d, back, on(finishRegion('boards')));
      lid(this.rooms, s, r, l, hi, d, back, on(finishRegion('ceiling')));
      panel(this.face, s, l, r, lo, hi, back, on(rooms[room]!, mirror ? 1 : 0, mirror ? 0 : 1));
      if (!this.view.software) panel(this.sheen, s, l, r, lo, hi, 0.035, on(finishRegion('sheen')));
      for (const x of [l - frame, r]) panel(this.body, s, x, x + frame, lo, hi, d, UNIT, IRON);
      panel(this.body, s, l - frame, r + frame, lo - 0.15, lo, d, UNIT, IRON);
      panel(this.body, s, l - frame, r + frame, hi, hi + 0.15, d, UNIT, IRON);
    };
    if (!right) bay(p - 0.9, p + 0.9, 0, true);
    const bays = Math.max(1, Math.round((b - a) / 3.1));
    const sash = seed % 3 === 0 ? CHALK : IRON;
    for (let i = 0; i < bays; i++) {
      const l = a + (b - a) * i / bays + 0.34, r = a + (b - a) * (i + 1) / bays - 0.34;
      const mirror = ((seed >> (i + 2)) & 1) === 1;
      const room = 1 + (seed + i * (1 + seed % 4)) % (rooms.length - 1);
      bay(l, r, room, mirror);
      const bar = mirror ? r - 0.47 : l + 0.47;
      block(street, s, bar - 0.03, bar + 0.03, 0.85, 3.24, 0.04, 0.1, sash);
      block(street, s, l - 0.07, r + 0.07, 2.63, 2.69, 0.04, 0.11, sash);
      block(street, s, l - 0.17, r + 0.17, 0.74, 0.85, 0.044, 0.23, CHALK);
      if ((seed + i) % 3 === 0) {
        // Slatted shade, in front of the scene and behind the glass.
        for (let j = 0; j < 4 + seed % 5; j++) {
          const h = 3.1 - j * 0.095;
          panel(street, s, l, r, h, h + 0.065, -0.1, UNIT, seed % 2 ? STONE : WOOD);
        }
      }
    }
    if (right) bay(p - 0.9, p + 0.9, 0, false);
    timber(edge, w, GROUND, SHOPS_H);
    for (const x of [p - 0.88, p, p + 0.88]) block(street, s, x - 0.054, x + 0.054, 0.27, 2.69, 0.038, 0.13, IRON);
    for (const x of [p - 0.14, p + 0.14]) {
      block(street, s, x - 0.044, x + 0.044, 0.81, 1.42, 0.037, 0.065, IRON);
      block(street, s, x - 0.022, x + 0.022, 0.86, 1.37, 0.065, 0.15, BRASS);
    }
    block(this.body, s, p - 1.42, p + 1.42, 2.78, 2.96, 0, 1.4, PAPER);
    this.board(s, p - 0.7, p + 0.7, 2.814, 2.88, 1.41, this.trades.neon);
  }

  // Cut through the cedar siding so the kitchen stays visible even from
  // the shallow angle of a rider pulling up beside the post box.
  private grove(s: Side) {
    const { left, right, sill, head } = GROVE_GLASS;
    const [u, v, u1, v1] = this.trades.siding;
    const y = (h: number) => v + (v1 - v) * (h - GROUND) / (SHOPS_H - GROUND);
    for (const [a, b, low, high] of [[0, left, GROUND, SHOPS_H], [right, s.len, GROUND, SHOPS_H],
      [left, right, GROUND, sill], [left, right, head, SHOPS_H]] as const) {
      panel(this.face, s, a, b, low, high, 0, on([u, y(low), u1, y(high)], a / s.len, b / s.len));
    }
    // Keep a dark recess when the interior itself is out of range.
    block(this.body, s, left - 0.01, right + 0.01, sill, head, -2.24, -2.08, IRON);
    if (!this.view.software) {
      panel(this.sheen, s, left, right, sill, head, 0.046, on(finishRegion('sheen')));
      const color = scaleRgb(lin('#ffbc73'), 0.41);
      lid(this.spill, s, left, right, CURB_H + 0.006, 2.93, 0.16, on(finishRegion('spill')), color);
      const [x, z] = s.at(5.227, 0.049);
      this.view.city.wet.fixtures.push({ x, y: 2.12, z, nx: 0, nz: 1, size: 1.08, color: scaleRgb(color, 0.53) });
    }
  }

  // One of the row houses, a converted loft, old masonry or the lower
  // floors of a tower. End walls that face an alley still have windows.
  lot(b: WestBuilding) {
    const rng = new Rng(51791 + b.id * 367);
    const district = WEST_BLOCKS[b.block]!.profile;
    const brick = b.style === 'masonry' || b.style === 'loft';
    const cedar = b.style === 'cedar';
    const apartment = b.style === 'apartment';
    const trim = this.worn(brick ? rng.pick([PAPER, STONE, CHALK]) : rng.pick(EDGES), 0.7);
    this.pane = CONDOS[hashInts(b.id, 0xc0d) % CONDOS.length]!;
    const tint = rng.pick(TINTS), clay = rng.pick(CLAY);
    const color = brick ? scaleRgb(clay, 0.24) : cedar ? WOOD : scaleRgb(trim, 0.67);
    const floors = Math.round((b.h - SHOPS_H) / (b.style === 'loft' ? 3.9 : 3.22));
    const side = SIDES.indexOf(b.front);
    const street = this.trim.near;
    this.trim.open((b.minX + b.maxX) / 2, (b.minZ + b.maxZ) / 2);
    const service = this.trades.service(b.id);
    const around = sides(b);
    for (const [k, s] of around.entries()) {
      const facing = k === side, corner = SIDES[k] === b.corner, rear = k === (side + 2) % 4;
      const seed = rng.int(1, 200000);
      const w = s.len;
      if (facing || corner) {
        // Deep residential blocks turn the corner with a full run of doors and bay windows.
        const home = !service && (cedar || apartment) && (corner ? !b.name && (w > 26 || b.id % 2 === 1) : b.id % 3 !== 0);
        if (b === GROVE_HOUSE && k === 0) this.grove(s);
        else if (home) this.home(s, district === 'beach' ? this.worn(BEACH_PAINT[b.id % BEACH_PAINT.length]!, 0.55) :
          seed & 1 ? WHITE : [0.67, 0.76, 0.81], seed);
        else if (district === 'mill' && b.style === 'loft' && facing && !b.corner && seed % 3) {
          // The industrial streets still have working loading doors between the conversions.
          this.lane(s, seed, b.style, color);
          block(this.body, s, 0.38, w - 0.38, 4.36, 4.56, 0, 1.49, trim);
          this.view.city.overhangs.add(...s.at(0.38, 0), ...s.at(w - 0.38, 1.49), 4.36, b.frame);
          for (let u = 1; u < w - 0.6; u += 2.6) block(street, s, u, u + 0.07, 4.2, 4.36, 0, 1.49, IRON);
        } else {
          const turn = facing ? 0 : k === (side + 1) % 4 ? -1 : 1;
          const door = toWorld(b.frame, ...s.at(w / 2, 0));
          const trade = service ?? this.trades.trade(facing ? b.id : b.id + 13, door, facing ? b.name : undefined);
          if (this.kit && !service) this.fronts(b.frame, s, trade, seed, trim, brick ? clay : null);
          else this.shop(b.frame, s, trade, seed, trim, !!service, turn);
        }
      } else if (rear) this.lane(s, seed, b.style, color);
      else {
        // Party wall. The next building’s setback determines how much shows.
        panel(this.body, s, 0, w, GROUND, SHOPS_H, 0, UNIT, color);
      }
      this.wall(s, SHOPS_H, b.h, floors, seed, brick ? clay : tint, !brick);
      if (facing || corner || rear) {
        block(this.body, s, 0.01, w - 0.01, SHOPS_H - 0.06, SHOPS_H + 0.14, -0.028, 0.17, trim);
        block(this.body, s, 0.01, w - 0.01, b.h - 0.19, b.h + 0.27, -0.2, 0.21, trim);
      }
      if (rear) {
        const u = seed & 1 ? 0.44 : w - 0.44;
        block(street, s, u - 0.076, u + 0.076, CURB_H, b.h, 0.05, 0.22, IRON);
      }
      if (!facing && !corner) continue;
      if (brick) {
        const count = Math.round(w / 3);
        for (let j = 0; j <= count; j += b.style === 'loft' ? 1 : 2) {
          const u = Math.min(w - 0.23, Math.max(0.23, j * w / count));
          if (this.kit) this.pier(s, u - 0.21, u + 0.21, SHOPS_H, b.h - 0.11, 0, 0.17, clay, trim);
          else pilaster(this.body, s, u - 0.21, u + 0.21, SHOPS_H, b.h - 0.11, 0.17, color);
          block(street, s, u - 0.23, u + 0.23, b.h - 0.78, b.h - 0.21, 0.17, 0.26, trim);
        }
        for (let f = 1; f < floors; f++) {
          const h = SHOPS_H + f * (b.h - SHOPS_H) / floors;
          block(street, s, 0.01, w - 0.01, h - 0.08, h + 0.095, 0, 0.126, trim);
        }
        block(street, s, 0.01, w - 0.01, b.h - 0.38, b.h - 0.23, 0, 0.32, trim);
      } else if (cedar || apartment) {
        const width = w * (seed % 2 ? 0.38 : 0.56);
        const start = (w - width) * (seed & 2 ? 0.19 : 0.81);
        for (let f = 0; f < floors; f++) {
          const y = SHOPS_H + f * (b.h - SHOPS_H) / floors;
          balcony(this.body, this.glass, s, start, start + width, y + 0.21, 1.07, PAPER, tint);
          if (f % 2 === 0) {
            const mid = start + width * 0.54;
            block(street, s, mid - 0.87, mid + 0.87, y + 0.38, y + 0.92, 0.55, 0.99, WOOD);
            this.gardens.hedge(s, mid, 0.76, y + 0.89, 1.6, rng);
          }
        }
        const u = start > w / 5 ? 0.04 : w - 1.38;
        this.board(s, u, u + 1.34, SHOPS_H, b.h, 0.034, this.trades.siding);
        for (const x of [u, u + 1.31]) pilaster(this.body, s, x, x + 0.09, SHOPS_H, b.h, 0.16, trim);
      } else {
        const n = Math.round(w / 4.67);
        for (let i = 0; i <= n; i++) {
          const u = (w - 0.49) * i / n;
          block(this.body, s, u, u + 0.49, SHOPS_H, b.h, 0, 0.32, trim);
        }
      }
    }
    roof(this.body, b, rng, !b.tiers.length);
    if (b.name && b.style === 'condo') {
      // Green edge behind the curb of the podium. Pin every root to a
      // real roof slab and stay outside the curtain wall.
      const trees = new Rng(95550 + b.id);
      for (const k of [side, SIDES.indexOf(b.corner!)]) {
        const s = around[k]!, ledge = k === side ? -1.06 : -0.79;
        const start = s.len * 0.26;
        block(this.body, s, start - 0.5, s.len - start + 0.5, b.h + 0.01, b.h + 0.63, ledge - 0.54, ledge + 0.54, CHALK);
        this.gardens.hedge(s, s.len / 2, ledge, b.h + 0.63, s.len - start * 2, trees);
        for (let u = start + 0.5; u < s.len - start; u += 3.86) {
          const [x, z] = s.at(u, ledge);
          prism(this.body, x, z, 0.093, 0.056, b.h + 0.59, b.h + 2.08, 5, WOOD);
          this.gardens.shrub(trees, x, z, b.h + 1.66, 0.85, trees.range(1.77, 2.62), [0.18, 0.42, 0.077]);
        }
      }
    }
    let y = b.h;
    for (const [i, r] of b.tiers.entries()) {
      this.tower(b, r, i, y, tint, trim, rng);
      y = r.h;
    }
    this.kit?.stand(b.frame);
    for (const part of [this.body, this.brick, this.glass, this.trim, this.face, this.rooms, this.sheen, this.spill]) part.stand(b.frame);
  }

  // Wren and Sounder frame the market spire. One has a fan of white outer
  // fins, the other a sawtooth diagonal set into dark, blue-green glazing.
  private tower(b: WestBuilding, r: WestRoof, stage: number, y: number, tint: RGB, trim: RGB, rng: Rng) {
    const office = b.style === 'office';
    const peak = stage === b.tiers.length - 1;
    const fins = b.name === 'WREN', diagonal = b.name === 'SOUNDER';
    const floors = Math.max(1, Math.round((r.h - y) / (office ? 3.74 : 3.13)));
    const ledge = office ? (diagonal ? BRASS : PAPER) : trim;
    const around = sides(r);
    const lights = b.id % 2 ? [0.21, 0.85, 0.9] as const : [1, 0.54, 0.22] as const;
    const glass: RGB = diagonal ? [0.3, 0.42, 0.47] : fins ? [0.38, 0.49, 0.6] : tint;
    for (const [k, s] of around.entries()) {
      const w = s.len;
      this.wall(s, y, r.h, floors, rng.int(1, 130001), glass, true);
      const h = peak ? 0.74 : 0.4;
      block(this.body, s, -0.06, w + 0.06, r.h - h, r.h, -0.04, 0.17, ledge);
      if (peak || b.name && r.h > 70) {
        this.board(s, 0, w, r.h - h + 0.045, r.h - h + 0.21, 0.182, this.trades.neon, lights);
      }
      if (office) {
        const n = Math.max(2, Math.round(w / (fins ? 2 : 4.7)));
        for (let i = 0; i <= n; i++) {
          const u = (w - 0.25) * i / n;
          const depth = fins ? 0.48 + 0.9 * (1 + Math.sin(i * Math.PI / n * 1.5 + k)) / 2 : 0.24;
          const end = r.h - (fins ? i * 0.45 : h);
          if (end <= y) continue;
          block(this.body, s, u, u + 0.25, y, end, 0, depth, fins ? PAPER : IRON);
          if (fins && i % 2) this.board(s, u + 0.045, u + 0.19, y + 0.16, end - 0.14, depth + 0.01, this.trades.neon, lights);
        }
        if (diagonal && !peak) {
          const bands = Math.ceil((r.h - y) / 25);
          for (let j = 0; j < bands; j++) {
            const start = y + 0.08 + (r.h - y - 1.13) * j / bands;
            const end = y + 0.08 + (r.h - y - 1.13) * (j + 1) / bands;
            const left = (k + j) & 1 ? start : end, right = left === start ? end : start;
            for (const [a, d, c] of [[0.82, 0.396, BRASS], [0.42, 0.409, PAPER]] as const) {
              const box = (u: number, h: number) => spot(s, u, h, d);
              this.body.quad(...box(0, left), ...box(w, right), ...box(w, right + a), ...box(0, left + a), UNIT, c);
            }
          }
        } else if (!fins) {
          for (let j = 3; j < floors; j += 4 + b.id % 4) {
            const high = y + j * (r.h - y) / floors;
            block(this.body, s, -0.22, w + 0.22, high - 0.19, high + 0.18, 0, 0.35, ledge);
          }
        }
      } else {
        const front = SIDES[k] === b.front || SIDES[k] === b.corner;
        // Offset the decks up the face to give each residential stack a
        // continuous band of sky reflection rather than a solid wall of rails.
        if (front || b.id % 3 === k % 2) {
          const width = w * (b.id % 3 === 1 ? 0.58 : 0.37);
          for (let j = 0; j < floors; j++) {
            const offset = (k + b.id) * 1.5 + (b.id % 2 ? Math.floor(j / 4) : j) * 0.64;
            const a = 0.38 + (w - width - 0.76) * (0.5 + 0.5 * Math.sin(offset));
            const h = y + (r.h - y) * j / floors;
            balcony(this.body, this.glass, s, a, a + width, h + 0.16, 1.23, b.id % 4 === 2 ? ledge : PAPER, tint);
          }
        }
        const pos = b.id % 2 ? 0.02 : w - 0.53;
        block(this.body, s, pos, pos + 0.51, y, r.h, -0.05, 0.49, ledge);
        if (b.id % 3 === 0) this.board(s, pos + 0.07, pos + 0.44, y + 0.43, r.h, 0.506, this.trades.siding);
      }
    }
    roof(this.body, r, rng, peak && !b.name);
    if (peak && b.name) westCrown(this.body, this.face, b, this.trades.neon);
  }

  finish(m: Materials) {
    const view = this.view;
    const reflect: HarbourBuilding[] = WEST_BUILDINGS.map(b => ({
      ...worldBounds(b.frame, b), h: b.tiers.at(-1)?.h ?? b.h, name: b.name ?? '', kind: b.name ? 'glass' : 'brick',
    }));
    if (this.glass.vertexCount) view.add(harbourFaces(this.glass.build(), reflect), m.glass, { name: 'southbank-glass', shadow: true });
    if (this.brick.vertexCount) view.add(this.brick.build(), m.brick, { name: 'southbank-brick', shadow: true });
    const stone = new THREE.MeshStandardMaterial({ name: 'southbank-stone', vertexColors: true, roughness: 0.72 });
    if (this.kit) withGrime(stone, 'grime');
    this.kit?.finish(view, 'southbank');
    view.add(this.body.build(), stone, { name: 'southbank-frames', shadow: true });
    view.addLod(this.trim, stone, 'southbank-details');
    view.add(this.face.build(), this.trades.finish(view), { name: 'southbank-signs', shadow: true });
    if (!m.shops) return;
    view.add(this.rooms.build(), m.shops.rooms, { name: 'southbank-rooms' });
    if (m.shops.sheen) view.add(this.sheen.build(), m.shops.sheen, { name: 'southbank-panes', receive: false });
    if (m.shops.light) view.add(this.spill.build(), m.shops.light, { name: 'southbank-windows', receive: false });
  }
}

export function buildWestSkyline(view: CountryView, materials: Materials) {
  const bank = new Bank(view);
  for (const b of WEST_BUILDINGS) bank.lot(b);
  bank.finish(materials);
  buildWestLanes(view);
}
