// What the second city's buildings take from Saint-Azur's street kit: its scanned walls with their baked window joinery and
// the rooms behind the glass (city/streetFacade.ts), and its shop fronts with modelled joinery and furnished windows
// (city/shopKit.ts). Every material here runs on a program the streets of Saint-Azur have compiled already; only the
// uniforms of the apartment towers' glass differ. Without the scans (Node, `?assets=0`, the software tier) there is no
// kit, and the painted sheets of burrardTowers.ts and westSkyline.ts are drawn as before.
import * as THREE from 'three';
import { hashInts } from '../../world/layout';
import { SHOP_KINDS } from '../../world/shopFronts';
import { IDENTITY, type Frame } from '../../world/frame';
import type { CityView } from '../city';
import { FACADE_STYLE_NIGHT } from '../city/facadeShader';
import { ShopKit, type FrontFrame } from '../city/shopKit';
import { createStreetFacade } from '../city/streetFacade';
import { GeoBuilder, type RGB } from '../geo';
import { FACADE_CELL, FACADE_COLS, FACADE_ROWS, facadeSeed } from '../textures/facade';
import type { CountryView } from './index';

/** Saint-Azur's three bricks and its cut limestone, and the glass of the apartment towers: clear, silver, slate and bronze. */
export type WallKind = 'red' | 'dark' | 'buff' | 'lime' | 'clear' | 'silver' | 'slate' | 'bronze';
export const CONDOS = ['clear', 'silver', 'slate', 'bronze'] as const satisfies readonly WallKind[];
/** What a row of towers wears in turn: mostly the cool glass that mirrors sea and sky, and bronze for the odd one. */
export const TOWER_GLASS = ['clear', 'silver', 'slate', 'clear', 'bronze', 'silver', 'slate'] as const satisfies readonly WallKind[];
/** An apartment tower's storey and its bay (m). */
const STOREY = 3.15;
const BAY = 3.2;
const CELL: Record<WallKind, { w: number; h: number }> = {
  red: FACADE_CELL.brick, dark: FACADE_CELL.brick, buff: FACADE_CELL.brick, lime: FACADE_CELL.office,
  clear: { w: BAY, h: STOREY }, silver: { w: BAY, h: STOREY }, slate: { w: BAY, h: STOREY }, bronze: { w: BAY, h: STOREY },
};
/** Each tower glass: how much it mirrors head on, and the panel over and under it (linear). */
const COATING: Record<(typeof CONDOS)[number], { f0: RGB; panel: RGB }> = {
  clear: { f0: [0.25, 0.345, 0.36], panel: [1.25, 1.42, 1.6] },
  silver: { f0: [0.42, 0.48, 0.53], panel: [0.66, 0.76, 0.92] },
  slate: { f0: [0.25, 0.35, 0.47], panel: [0.17, 0.22, 0.3] },
  bronze: { f0: [0.24, 0.195, 0.15], panel: [0.3, 0.22, 0.17] },
};
/** Past this v a wall has no windows (streetFacade.ts). */
const BLANK_V = 600;

const made = new WeakMap<CityView, Map<WallKind, THREE.Material>>();

function wallMaterial(city: CityView, kind: WallKind): THREE.Material {
  let all = made.get(city);
  if (!all) made.set(city, (all = new Map()));
  let mat = all.get(kind);
  if (mat) return mat;
  const { nightU, buildingU, materials } = city;
  if (kind === 'red' || kind === 'lime') mat = materials.facades.get(kind === 'red' ? 'brick' : 'office')!;
  else {
    const glass = (CONDOS as readonly WallKind[]).includes(kind);
    const m = createStreetFacade(glass ? 'glassTeal' : 'brick', kind === 'dark' ? 1 : kind === 'buff' ? 2 : 0, nightU, buildingU);
    if (glass) {
      const { f0, panel } = COATING[kind as (typeof CONDOS)[number]];
      const homes = FACADE_STYLE_NIGHT.stucco;
      const u = (m.userData.facade as { uniforms: Record<string, THREE.IUniform> }).uniforms;
      u.uF0!.value.set(...f0);
      u.uWallTint!.value.set(...panel);
      u.uCellM!.value.set(BAY, STOREY);
      // Somebody lives behind every pane: the homes' rooms, and their hours.
      u.uRoom!.value.set(0, 5, 4);
      u.uStyleOcc!.value = homes.occ;
      u.uFloorShare!.value = homes.floors;
      u.uLate!.value = homes.late;
      u.uTints!.value.set(...homes.tints);
      u.uTV!.value = homes.tv ? 1 : 0;
    }
    m.name = `west-${kind}`;
    materials.facadeWalls.push(m);
    mat = m;
  }
  all.set(kind, mat);
  return mat;
}

/** The shops of the city's list that a trade of Cedar's looks most like from outside. */
const WINDOW: Record<string, readonly string[]> = {
  salt: ['DELI'], nori: ['DINER'], noodles: ['DINER'], market: ['DELI'], plants: ['DELI'], coffee: ['CAFE'], gelato: ['CAFE'], bakery: ['DONUTS', 'CAFE'],
  books: ['VINYL'], records: ['VINYL'], paper: ['PHONES'], print: ['PHONES'], bikes: ['SURF SHOP'], outfitter: ['SURF SHOP'], vintage: ['PAWN'],
  optical: ['PHARMACY'], barber: ['NAILS'], bank: ['BAIL BONDS'],
};
/** Who else trades along a long front. */
const NEIGHBOURS = ['CAFE', 'PHARMACY', 'DELI', 'VINYL', 'NAILS', 'PIZZA', 'LAUNDROMAT', 'DONUTS', 'PHONES', 'LIQUOR', 'TATTOO', 'DINER'];
const shopIndex = (name: string) => SHOP_KINDS.findIndex((k) => k.name === name);

export type Point = readonly [x: number, z: number];

const open = new WeakMap<CountryView, StreetKit>();

export class StreetKit {
  readonly shops = new ShopKit();
  private readonly walls = new Map<WallKind, GeoBuilder>();

  /** One for the whole city, so that a block of any builder's costs no draw of its own. Null where the scans are not there to build it from. */
  static of(view: CountryView): StreetKit | null {
    if (!view.city.shopMaterials || view.city.software) return null;
    let kit = open.get(view);
    if (!kit) open.set(view, (kit = new StreetKit()));
    // (What the last builder left where it stands must not turn with this one's first house.)
    kit.stand(IDENTITY);
    return kit;
  }

  /** Once every builder is through (buildHarbour). */
  static finish(view: CountryView): void {
    open.get(view)?.finish(view, 'west');
    open.delete(view);
  }

  private builder(kind: WallKind): GeoBuilder {
    let g = this.walls.get(kind);
    if (!g) this.walls.set(kind, (g = new GeoBuilder(true, true)));
    return g;
  }

  /**
   * A wall from a to b (its outside on the left of that way seen from above, as quads run), whole bays of windows across it
   * and storeys counted up from y0. `roof`: the height its top windows fit under, a parapet over the wall's own top; `from`:
   * how far (m) round a curved wall this facet of it begins, its bays running on from the last one's.
   */
  wall(kind: WallKind, a: Point, b: Point, y0: number, y1: number, seed: number, color: RGB, rows?: number, roof = y1 + 1.3, from?: number): void {
    const cell = CELL[kind];
    const long = Math.hypot(b[0] - a[0], b[1] - a[1]) / cell.w;
    const bays = from === undefined ? Math.max(1, Math.round(long)) : long;
    const [ou, ov] = [((seed >>> 4) % FACADE_COLS) + (from ?? 0) / cell.w, (seed >>> 9) % FACADE_ROWS];
    const up = rows ?? (y1 - y0) / cell.h;
    const g = this.builder(kind);
    g.seed = facadeSeed(roof, ((seed >>> 13) % 1000) / 1000);
    g.quad(a[0], y0, a[1], b[0], y0, b[1], b[0], y1, b[1], a[0], y1, a[1], [
      ou / FACADE_COLS, ov / FACADE_ROWS, (ou + bays) / FACADE_COLS, ov / FACADE_ROWS, (ou + bays) / FACADE_COLS, (ov + up) / FACADE_ROWS, ou / FACADE_COLS, (ov + up) / FACADE_ROWS,
    ], color);
  }

  /** A piece of wall without windows: a pier, a parapet, the side of a doorway. */
  blank(kind: WallKind, a: Point, b: Point, y0: number, y1: number, color: RGB, along = 0): void {
    const { w, h } = CELL[kind];
    const g = this.builder(kind);
    g.seed = facadeSeed(y1 + 3, 0.5);
    const u0 = along / (w * FACADE_COLS);
    const u1 = u0 + Math.hypot(b[0] - a[0], b[1] - a[1]) / (w * FACADE_COLS);
    const v = (y: number) => BLANK_V + y / (h * FACADE_ROWS);
    g.quad(a[0], y0, a[1], b[0], y0, b[1], b[0], y1, b[1], a[0], y1, a[1], [u0, v(y0), u1, v(y0), u1, v(y1), u0, v(y1)], color);
  }

  /** One shop's front along `f`. `trade`: whose (WINDOW), its own name to be hung on the board by the caller; null for a neighbour under its own sign. */
  shop(f: FrontFrame, trade: string | null, building: number, index: number, awning: boolean): void {
    const pick = hashInts(f.seed, building, index, 0x3d1);
    const names = trade ? WINDOW[trade] ?? ['CAFE'] : NEIGHBOURS;
    const shop = shopIndex(names[pick % names.length]!);
    const style = !awning ? 'none' : pick % 3 === 0 ? 'box' : pick % 3 === 1 ? 'striped' : 'slope';
    this.shops.shop(f, { shop, awning: style, color: -1, building, side: 'S', index, seed: (pick >>> 8) % 1000, lettered: trade !== null }, (pick & 64) > 0);
  }

  stand(f: Frame): void {
    for (const g of this.walls.values()) g.stand(f);
    this.shops.stand(f);
  }

  private finish(view: CountryView, name: string): void {
    const { shopMaterials } = view.city;
    for (const [kind, g] of this.walls) view.add(g.build(), wallMaterial(view.city, kind), { shadow: true, name: `${name}-${kind}` });
    const { trim, glass, signs } = shopMaterials!;
    view.addLod(this.shops.trim, trim, `${name}-fronts`);
    view.addLod(this.shops.fine, trim, `${name}-fittings`);
    view.addLod(this.shops.covers, trim, `${name}-awnings`, true);
    if (this.shops.glass.vertexCount) view.add(this.shops.glass.build(), glass, { name: `${name}-windows` });
    if (this.shops.signs.vertexCount) view.add(this.shops.signs.build(), signs, { name: `${name}-signs` });
  }
}

const luma = (c: RGB) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];

/** Which scanned brick a building's old tint (a multiplier of one drawn brick) comes nearest to, and what is left of the tint. */
export function brickOf(tint: RGB): { kind: WallKind; color: RGB } {
  const y = luma(tint);
  const kind = y > 1.22 ? 'buff' : y < 0.72 ? 'dark' : 'red';
  const k = kind === 'buff' ? 0.95 : 1;
  // (A scan has its own colour: only a breath of the tint is laid over it, or it would look dyed.)
  const breath = (c: number) => k * (0.72 + 0.28 * (c / y));
  return { kind, color: [breath(tint[0]), breath(tint[1]), breath(tint[2])] };
}

/** Paint that has stood in the rain for some years: a good third of its colour gone, and no white whiter than chalk. */
export function weathered(c: RGB, keep = 0.62): RGB {
  const y = luma(c);
  const k = Math.min(1, 0.4 / Math.max(y, 1e-3));
  const worn = (v: number) => Math.max(0.012, (y + (v - y) * keep) * k);
  return [worn(c[0]), worn(c[1]), worn(c[2])];
}
