// Cedar Harbour's buildings (world/country/harbour.ts): glass towers with white slab edges and balconies on podiums of cedar,
// stone, metal or brick, the heritage brick blocks with their shops, and the public market on the water. All that stands on
// the ground is inside its footprint, from GROUND_Y to the building's own height: tower bodies are set back for their
// balconies, shop fronts behind their piers. Only awnings, canopies and hanging signs reach over the pavement, 2.7 m up or
// more, and collide with nothing. A shop's window is a shallow room: its far wall, its goods, its boards and ceiling.
// On hardware the walls and the shop fronts come from Saint-Azur's street kit instead (westFronts.ts).
// Without it, six materials in all: the glass and the brick, whose windows light up with the city's (CityMaterials.facadeWalls), as do
// the shops' rooms and hanging signs (harbourWindows.ts); an atlas of name boards and a white band for the vertex-coloured
// trim, lit with the city's signs; and, on hardware, the shop panes' sheen and the light they throw on the pavement.

import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { Rng } from '../../core/rng';
import { CURB_H } from '../../world/constants';
import { INLET_JUNCTIONS } from '../../world/country/inlet';
import type { HarbourBuilding } from '../../world/country/harbour';
import { cityRoadDistance } from '../../world/country/downtown';
import { IDENTITY, worldX, worldZ, type Frame } from '../../world/frame';
import { hashInts, type Rect } from '../../world/layout';
import { prism } from '../city/rooftops';
import { GeoBuilder, scaleRgb, type RGB } from '../geo';
import type { Overhangs } from '../overhangs';
import { canvas, toTexture } from '../textures/misc';
import { GLASS, harbourFaces, harbourGlass } from './harbourGlass';
import { HarbourTerraces, type Side } from './harbourTerraces';
import { withGrime } from '../city/shopKit';
import { brickOf, CONDOS, StreetKit, weathered, type WallKind } from './westFronts';
import { finishRegion, GOODS_TALL, goodsRegion, roomRegion, shopSheet, SHOPS, signRegion, signShape, type Region, type ShopId } from './harbourWindows';
import type { CountryView } from './index';
import { Atlas, boxC, face, tri, type V } from './parts';

// Start the batches behind Inlet, so the grid boundary at z=0 doesn't
// slice each new shop into two separate draws for every material.
const BLOCK_EDGE = -12;
const GROUND_Y = 0.04;
/** The shop level's height, how deep its fronts stand behind the piers, and the top of a tower's podium. */
const SHOP_H = 4.8;
const RECESS = 0.8;
const PODIUM_TOP = 9.4;
/**
 * A shop window (m): its sill, its head, how deep the room behind it is and how far in its goods stand. The sill's boards lie
 * over 0.6 m above the pavement, so that they are no ground for the headlights (light_sprites.test.ts).
 */
const SILL = 0.79;
const HEAD = 3.5;
const ROOM = 1.3;
const GOODS_IN = 0.35;
/** Half a shop door's width, how far awnings and canopies reach over the pavement, and a hanging sign's size and half thickness. */
const DOOR = 0.95;
const AWNING = 1.15;
const CANOPY = 1.4;
const HUNG = 1.4;
const HUNG_T = 0.045;
/** How far out of a wall's plane the street kit's fronts stand, between its piers. */
const FRONT_AT = -0.16;
/** A wall this close to a street's middle line looks onto it. */
const ON_STREET = 14;
/** How far a parapet stands over its roof, and how far a tower's body stands behind its footprint (its balconies' depth). */
const PARAPET = 0.9;
const SETBACK = 1.5;
/** The brick sheet: bays by floors, and a bay's width (m). */
const BRICK = { cols: 8, rows: 4, bay: 3 } as const;
/** The room each kind of crown takes under a tower's top: lantern, wedge, pergola, drum. */
const CROWN = [7, 9, 6.5, 8] as const;
/** What stands over the podium of a tower that has no name of its own. */
const ADDRESSES = ['THE ARBUTUS', 'TIDEWATER', 'ORCA HOUSE', 'SEAGLASS', 'RAINCOAST', 'THE HEMLOCK', 'INLET PLACE', 'NORTHLIGHT', 'ONE CEDAR', 'THE HERON', 'DRIFTWOOD', 'SALAL COURT'] as const;
const DISPLAY = 'Anton, Impact, "Arial Black", sans-serif';
const SERIF = 'Georgia, "Times New Roman", serif';
const SANS = '"Helvetica Neue", Arial, sans-serif';

type P2 = readonly [number, number];
type Band = [number, number];

/** A CSS colour as linear RGB, as vertex colours are. */
export const lin = (css: string): RGB => {
  const c = new THREE.Color(css);
  return [c.r, c.g, c.b];
};
const luminance = (css: string): number => {
  const [r, g, b] = lin(css);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const inset = (r: Rect, d: number): Rect => ({ minX: r.minX + d, minZ: r.minZ + d, maxX: r.maxX - d, maxZ: r.maxZ - d });

/** The balustrades' glass and the crowns', by the tower's own (westFronts.ts CONDOS): clear, silver, slate, bronze. The sky itself provides the colour. */
const TINTS: readonly RGB[] = [[0.60, 0.69, 0.70], [0.68, 0.73, 0.76], [0.46, 0.55, 0.65], [0.69, 0.60, 0.51]];
// The pair either side of the bridge mouth, the bakery and bookshop across Cedar Street, and the hotel block.
const addressOf = (b: HarbourBuilding, tower: number) => b.name || ADDRESSES[tower % ADDRESSES.length]!;
const SALAL = 11, HEMLOCK = 5, TIDEWATER = 1, ORCA = 2, NORTHLIGHT = 7;
const FRAME = lin('#cfc8ba');
const BRONZE = lin('#563b30');
const CHARCOAL = lin('#373c40');
const RED_CEDAR: RGB = [0.87, 0.61, 0.58];
const FIR: RGB = [1.12, 1.06, 0.91];
const SHADE: readonly RGB[] = [RED_CEDAR, [0.44, 0.38, 0.37], [0.81, 0.74, 0.66]];
const SLAB = lin('#bfc0ba');
const COPPER = lin('#8f6a50');
const SOFFIT = lin('#a8a297');
const ROOF = lin('#8b8d89');
const STEEL = lin('#59646a');
const LEAF = lin('#4d7040');
const PLANTS = ['#668e45', '#478055', '#649269', '#8f9e51', '#905440'].map(lin);
const THROWS = ['#a24838', '#aa8150', '#27485a', '#a4bcbc', '#657464', '#dac9a0'].map(lin);
const MASON = lin('#8d4a38');
const BRASS = lin('#c79a4c');
const DARK = lin('#15120f');
const UNIT = [0, 0, 1, 0, 1, 1, 0, 1] as const;
const TRI = [0, 0, 1, 0, 1, 1] as const;

/** What a building wears over its shops: brick with sash windows, or a podium's glass behind metal, cedar slats or stone. */
type Skin = 'brick' | 'seam' | 'slats' | 'stone';
/** The wall's tint (over the brick sheet) or its material's colour, its trim, and its glass. */
interface Coat { skin: Skin; wall: RGB; trim: RGB; tint: RGB }
const brick = (wall: RGB, trim: string): Coat => ({ skin: 'brick', wall, trim: lin(trim), tint: [1, 1, 1] });
// One-off names with their own brickwork. The shop interiors still draw
// from the same sheet as the market and the towers on Pacific Way.
const INLET_BRICK = {
  outfitter: brick([0.7, 0.53, 0.41], '#edc787'),
  print: brick([1.37, 1.56, 1.73], '#cbb7a0'),
  books: brick([1.32, 0.93, 0.67], '#784528'),
  records: brick([0.64, 0.53, 0.51], '#cfab80'),
  bakery: brick([1.35, 1.38, 1.06], '#e0c6aa'),
  vintage: brick([0.97, 0.7, 0.57], '#d7bc95'),
};
// Shops outside the original merchant row use its window displays, with
// their own address on the fascia. Do not print the window donor's name.
const DISPLAYS: Readonly<Record<string, ShopId>> = {
  'WEST END RADIO': 'records', 'RINK SUPPLY': 'outfitter', 'CEDAR CARTAGE': 'print',
  'BRASS MONKEY': 'vintage', 'THE PUBLISHER': 'books', CARILLON: 'bakery',
  'SEAWALL BOOKS': 'books', 'NIGHT BUS': 'coffee', 'PORT HOTEL': 'hotel',
  'WHALE WATCH': 'outfitter', CERAMICS: 'plants', SHIPWRIGHT: 'outfitter',
  'BROOM WORKS': 'vintage', 'TYPE HOUSE': 'print', 'NOODLE CLUB': 'noodles', 'HARBOUR LAUNDRY': 'vintage',
};
/** Each heritage block's brick: bare, painted or dark. */
const COATS: Partial<Record<ShopId, Coat>> = {
  salt: brick([1, 1, 1], '#d9cdb4'), bikes: brick([0.5, 0.52, 0.56], '#aeb4b5'), paper: brick([1.45, 1.36, 1.22], '#39406f'),
  nori: brick([0.55, 0.42, 0.38], '#7a6350'), records: brick([1.2, 0.72, 0.62], '#e6d3b4'), hotel: brick([1.2, 0.98, 0.82], '#efe2c4'),
  coffee: brick([1.7, 1.85, 1.95], '#f1efe6'), plants: brick([1.05, 1.3, 1.02], '#e6eadc'), print: brick([1.4, 1.12, 0.66], '#e9dfc6'),
  bank: brick([1.5, 1.62, 1.7], '#dcdcd4'), outfitter: brick([0.88, 0.8, 0.66], '#cbb288'),
};
/** The podiums' skins in turn, each in three tones. */
const SKINS: ReadonlyArray<{ skin: Skin; walls: readonly [RGB, RGB, RGB]; trim: RGB }> = [
  { skin: 'seam', walls: [lin('#3f5a60'), lin('#8a4f38'), lin('#4a4d52')], trim: lin('#2c3236') },
  { skin: 'slats', walls: [lin('#8a6a4e'), lin('#735641'), lin('#94785c')], trim: lin('#30343a') },
  { skin: 'stone', walls: [lin('#cfc8b8'), lin('#a9aeac'), lin('#c9b494')], trim: lin('#e4e1d6') },
  { skin: 'brick', walls: [[0.72, 0.66, 0.68], [1.25, 1.1, 0.94], [0.95, 0.75, 0.66]], trim: lin('#c9c2b2') },
];
/**
 * Who trades under each tower, in the towers' order (harbourBuildings): on the corner, and past the lobby. Along Pacific Way,
 * where towers 1, 2, 5, 7, 8 and 11 stand, no two that face or follow each other share a trade.
 */
const TENANTS: ReadonlyArray<readonly [ShopId, ShopId]> = [
  ['optical', 'books'], ['bakery', 'barber'], ['books', 'gelato'], ['barber', 'bakery'], ['gelato', 'optical'], ['noodles', 'vintage'],
  ['books', 'noodles'], ['vintage', 'optical'], ['noodles', 'barber'], ['bakery', 'vintage'], ['optical', 'gelato'], ['gelato', 'bakery'],
];

/** One bay of a shop front: whose it is, and whether its door is there. */
interface Bay { shop: ShopId; door: boolean; sign?: string }

/** Whether side `k` (sides) of a building looks onto a street, not the yard inside its block. */
function onStreet(b: HarbourBuilding, k: number): boolean {
  const side = sides(b)[k]!;
  const f = b.frame ?? IDENTITY;
  const [x, z] = side.at(side.len / 2, ON_STREET);
  if (b.minZ > 256 || b.minX > -3268) {
    return INLET_JUNCTIONS.some(p => Math.abs(k % 2 ? p.x - x : p.z - z) < ON_STREET / 2);
  }
  return cityRoadDistance(worldX(f, x, z), worldZ(f, x, z)) < ON_STREET / 2;
}

/** A stretch of the shops' sheet on a quad, from `a` to `b` of its width. */
export function on([u0, v0, u1, v1]: Region, a = 0, b = 1): number[] {
  const [l, r] = [u0 + (u1 - u0) * a, u0 + (u1 - u0) * b];
  return [l, v0, r, v0, r, v1, l, v1];
}

/** South, east, north, west: round the rectangle with its outside on the right hand. */
export function sides(r: Rect): readonly [Side, Side, Side, Side] {
  const [w, d] = [r.maxX - r.minX, r.maxZ - r.minZ];
  return [
    { len: w, at: (u, o) => [r.minX + u, r.maxZ + o] },
    { len: d, at: (u, o) => [r.maxX + o, r.maxZ - u] },
    { len: w, at: (u, o) => [r.maxX - u, r.minZ - o] },
    { len: d, at: (u, o) => [r.minX - o, r.minZ + u] },
  ];
}

type Layer = 'map' | 'glow' | 'rough';
type Fill = (x: number, y: number, w: number, h: number, paint: string, rough: number, glow?: string) => void;

/** Paints a wall's colour, night glow and roughness with one routine, which must draw the same random numbers for each. */
function sheet(w: number, h: number, draw: (fill: Fill, ctx: CanvasRenderingContext2D, layer: Layer) => void): Record<Layer, THREE.CanvasTexture> {
  const paint = (layer: Layer): THREE.CanvasTexture => {
    const k = layer === 'map' ? 1 : 0.5;
    const [c, ctx] = canvas(w * k, h * k);
    ctx.scale(k, k);
    draw((x, y, bw, bh, color, rough, glow = '#000') => {
      const q = Math.round(rough * 255);
      ctx.fillStyle = layer === 'map' ? color : layer === 'glow' ? glow : `rgb(${q},${q},${q})`;
      ctx.fillRect(x, y, bw, bh);
    }, ctx, layer);
    return toTexture(c, layer !== 'rough');
  };
  return { map: paint('map'), glow: paint('glow'), rough: paint('rough') };
}

/** Curtain wall: a floor to a row, its panes over a spandrel and the slab's edge; flats of one to three panes share a light. */
function glassSheet(): Record<Layer, THREE.CanvasTexture> {
  return sheet(1024, 2048, (fill, ctx, layer) => {
    const rng = new Rng(6041);
    for (let r = 0; r < GLASS.rows; r++) {
      let [left, lit, blind, curtain] = [0, '#000', 0, 0];
      for (let c = 0; c < GLASS.cols; c++) {
        if (left-- <= 0) {
          left = rng.int(0, 2);
          lit = rng.chance(0.48) ? rng.pick(['#e8b56c', '#f0cd94', '#d99a52', '#b9cfe0', '#647b99', '#dfbda0']) : '#04070a';
          blind = rng.chance(0.38) ? rng.int(14, 86) : 0;
          curtain = rng.chance(0.44) ? rng.int(8, 27) : 0;
        }
        const [x, y] = [c * 64, r * 128];
        const gloss = rng.range(0.065, 0.16);
        fill(x, y, 64, 94, `hsl(${rng.int(188, 212)},${rng.int(8, 23)}%,${rng.int(18, 36)}%)`, gloss, lit);
        const hanging = curtain && left === 0;
        const furnishing = rng.int(0, 4);
        const shelf = rng.int(6, 32);
        if (layer !== 'rough') {
          // A bookcase, reading lamp, ceiling pendant or a plant on the sill. The same silhouettes cut the light at night.
          ctx.fillStyle = 'rgba(9,18,23,0.64)';
          if (furnishing === 0) {
            for (const dx of [0, 26]) ctx.fillRect(x + shelf + dx, y + 33, 3, 59);
            for (const dy of [32, 50, 68]) {
              ctx.fillRect(x + shelf, y + dy, 29, 3);
              const w = 6 + (dy + shelf) % 12;
              ctx.fillRect(x + shelf + (dy === 50 ? 24 - w : 4), y + dy - 11, w, 12);
            }
          } else if (furnishing === 1) {
            ctx.fillRect(x + 4, y + 72, 42, 19);
            ctx.fillRect(x + 10, y + 61, 18, 12);
            ctx.fillRect(x + 39, y + 46, 2.5, 30);
            ctx.fillRect(x + 31, y + 34, 19, 13);
            if (layer === 'glow' && lit !== '#04070a') {
              ctx.fillStyle = '#ffdf94';
              ctx.fillRect(x + 30, y + 43, 21, 5);
            }
          } else if (furnishing === 2) {
            const u = x + shelf + 8, drop = 18 + shelf % 13;
            ctx.fillRect(u, y, 2, drop + 1);
            ctx.beginPath();
            ctx.moveTo(u - 4, y + drop);
            ctx.lineTo(u + 6, y + drop);
            ctx.lineTo(u + 13, y + drop + 10);
            ctx.lineTo(u - 11, y + drop + 10);
            ctx.fill();
          } else if (furnishing === 3) {
            const u = x + shelf + 11, leaves = 3 + shelf % 5;
            ctx.fillRect(u - 9, y + 68, 19, 15);
            ctx.fillRect(u, y + 64 - leaves * 6, 2, leaves * 6 + 6);
            for (let j = 0; j < leaves; j++) {
              const side = j % 2 ? 1 : -1;
              ctx.beginPath();
              ctx.ellipse(u + 5 * side, y + 60 - j * 6, 7 + (shelf + j) % 5, 4, -0.51 * side, 0, 2 * Math.PI);
              ctx.fill();
            }
          }
          // Blinds and curtains are in front of the furniture but behind the reflective pane.
          if (blind) fill(x, y, 64, blind, '#b4aca3', gloss, lit);
          if (hanging) fill(x + 64 - curtain, y, curtain, 94, '#a19c91', gloss, lit);
          ctx.fillStyle = 'rgba(12,18,22,0.29)';
          for (let i = 4; i < blind; i += 5) ctx.fillRect(x, y + i, 64, 1.5);
          if (hanging) for (let i = 4; i < curtain; i += 6) ctx.fillRect(x + 64 - i, y, 3, 92);
          // Ceiling pocket, interior light falloff and the shadow of the outer frame.
          for (let j = 0; j < 8; j++) {
            ctx.fillStyle = 'rgba(5,12,18,0.085)';
            ctx.fillRect(x, y + 50 + 5 * j, 64, 44 - 5 * j);
          }
          ctx.fillStyle = 'rgba(11,17,22,0.44)';
          ctx.fillRect(x, y, 64, 9);
          ctx.fillRect(x + 4, y, 3, 90);
        }
        fill(x, y + 94, 64, 24, `hsl(194,13%,${rng.int(30, 37)}%)`, 0.37);
        fill(x, y + 94, 64, 3, '#25333a', 0.54);
        fill(x, y + 118, 64, 10, '#ced2cd', 0.7);
        fill(x, y, 4, 118, '#23323b', 0.64);
        fill(x, y, 2, 118, '#b2b7b4', 0.44);
        fill(x, y + 90, 64, 4, '#303f44', 0.59);
        fill(x, y + 92, 64, 2, '#adb6b3', 0.49);
        if (c % 4 === 2) fill(x, y + 32, 64, 3, '#707d81', 0.55);
      }
    }
  });
}

/** One texel to a panel, each tilted a little its own way, so the sun and the sky break up from pane to pane. */
function tiltMap(): THREE.CanvasTexture {
  const [c, ctx] = canvas(GLASS.cols, GLASS.rows);
  const rng = new Rng(933);
  for (let y = 0; y < GLASS.rows; y++) for (let x = 0; x < GLASS.cols; x++) {
    ctx.fillStyle = `rgb(${rng.int(123, 133)},${rng.int(123, 133)},255)`;
    ctx.fillRect(x, y, 1, 1);
  }
  const t = toTexture(c, false);
  t.magFilter = THREE.NearestFilter;
  return t;
}

/** Brick in courses, a sash window with a stone head and sill to each bay. */
function brickSheet(): Record<Layer, THREE.CanvasTexture> {
  return sheet(2048, 1024, (fill, _ctx, layer) => {
    fill(0, 0, 2048, 1024, '#7b5548', 0.92);
    const clay = new Rng(118);
    if (layer === 'map') for (let y = 0; y < 128; y++) for (let x = -1; x < 86; x++) {
      fill(x * 24 + (y % 2) * 12, y * 8, 22, 6, `hsl(${clay.int(8, 18)},${clay.int(36, 50)}%,${clay.int(31, 43)}%)`, 0.92);
    }
    const rng = new Rng(507);
    for (let r = 0; r < BRICK.rows; r++) for (let c = 0; c < BRICK.cols; c++) {
      const [x, y] = [c * 256, r * 256];
      const lit = rng.chance(0.45) ? rng.pick(['#e2a95c', '#eec283', '#c98b48']) : '#050505';
      const shade = rng.int(0, 60);
      fill(x + 58, y + 26, 140, 20, '#d5c8ae', 0.85);
      fill(x + 118, y + 18, 20, 30, '#e2d7bf', 0.85);
      fill(x + 56, y + 206, 144, 12, '#d5c8ae', 0.85);
      fill(x + 58, y + 218, 140, 5, '#4e2c24', 0.92);
      fill(x + 66, y + 46, 124, 160, '#ece4d2', 0.6);
      for (let j = 0; j < 2; j++) for (let i = 0; i < 2; i++) fill(x + 74 + i * 56, y + 54 + j * 76, 52, 68, `hsl(200,${rng.int(18, 28)}%,${rng.int(24, 40)}%)`, 0.14, lit);
      if (shade > 20) fill(x + 74, y + 54, 108, shade, '#d8ceb6', 0.8, lit);
    }
  });
}

/** `text` centred at (x, y) in the largest size up to `px` that fits `width`. `font` may begin with 'italic '. */
function letter(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, px: number, width: number, font: string): void {
  const [slant, family] = font.startsWith('italic ') ? ['italic ', font.slice(7)] : ['', font];
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  let size = px;
  do ctx.font = `${slant}700 ${size}px ${family}`; while (ctx.measureText(text).width > width && (size -= 2) > 12);
  ctx.fillText(text, x, y);
}

/** Whether a band is being painted on the atlas's glow, a quarter the width of its colours. */
const onGlow = (ctx: CanvasRenderingContext2D): boolean => ctx.canvas.width < 1024;

/** The bays of one shop after another along a wall: the first of each and the first past it. */
function runs(bays: readonly Bay[]): Array<readonly [from: number, to: number]> {
  const out: Array<readonly [number, number]> = [];
  for (let j = 0, from = 0; j < bays.length; j++) if (bays[j + 1]?.shop !== bays[j]!.shop) {
    out.push([from, j + 1]);
    from = j + 1;
  }
  return out;
}

/** The shop windows along a wall: `bay` m to each of `bays`, from `u0`, their glass `glass` m out of the wall's plane. */
interface Front {
  s: Side;
  u0: number;
  bay: number;
  bays: readonly Bay[];
  glass: number;
  /** Where the header over the windows ends. */
  top: number;
  /** Whether the shop runs on round the corner at the wall's start and at its end; of two such walls one is `odd`. */
  open: readonly [boolean, boolean];
  odd: boolean;
  /** Whether its windows light the pavement. */
  street: boolean;
}

/** A strip of light: only its middle glows, and only that is used, so the bands beside it never take its glow. */
function lightBand(atlas: Atlas, color: string, glow: string): Band {
  const [a, b] = atlas.band(48, (ctx) => {
    ctx.fillStyle = onGlow(ctx) ? glow : color;
    ctx.fillRect(0, onGlow(ctx) ? 12 : 0, 1024, onGlow(ctx) ? 24 : 48);
  }, true);
  return [a + (b - a) * 0.4, b - (b - a) * 0.4];
}

class HarbourKit {
  private readonly glass = new GeoBuilder(true);
  private readonly brick = new GeoBuilder(true);
  /** Vertex-coloured trim, on the atlas's white band, and what is mapped onto the other bands. */
  private readonly plain = new GeoBuilder(true);
  private readonly painted = new GeoBuilder(true);
  /** What is mapped onto the shops' sheet: their rooms, goods and hanging signs; the panes' sheen; the light they throw. */
  private readonly shop = new GeoBuilder();
  private readonly panes = new GeoBuilder();
  private readonly spill = new GeoBuilder(true);
  /** The name boards by name, and the awnings' cloths, each painted once. */
  private readonly names = new Map<string, Band>();
  private readonly cloths = new Map<ShopId, Band>();
  // Reserve the current shopfronts up front instead of copying both sheets
  // ten times during a Lakefront boot. Future boards can still grow them.
  private readonly atlas = Atlas.growing(6144);
  private readonly blank = this.atlas.band(8, (ctx) => {
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, 1024, 8);
  });
  /** Standing-seam metal, 8 m to its width. */
  private readonly seams = this.atlas.band(32, (ctx) => {
    ctx.fillStyle = '#c3cbc8';
    ctx.fillRect(0, 0, 1024, 32);
    for (let x = 0; x < 1024; x += 64) {
      ctx.fillStyle = '#f0f4f2';
      ctx.fillRect(x, 0, 6, 32);
      ctx.fillStyle = '#89938f';
      ctx.fillRect(x + 6, 0, 5, 32);
    }
  });
  private readonly warm = lightBand(this.atlas, '#fff0cc', '#a87838');
  private readonly aqua = lightBand(this.atlas, '#d4f4f0', '#3aa6a2');
  private readonly terraces = new HarbourTerraces(this.atlas, this.painted);

  private frame: Frame = IDENTITY;
  /** The glass of the building being drawn. */
  private pane: WallKind = 'clear';
  /** How a shop's paint comes: as the sheet has it, or weathered beside the scanned walls. */
  private coat(css: string): RGB {
    return this.kit ? weathered(lin(css)) : lin(css);
  }
  place(b: HarbourBuilding, index: number): void {
    this.frame = b.frame ?? IDENTITY;
    this.pane = b.kind === 'glass' ? CONDOS[(index + (index >> 2)) % CONDOS.length]! : 'clear';
    if (b.kind === 'glass') this.tower(b, index);
    else if (b.kind === 'brick') this.heritage(b, index);
    else this.market(b);
    for (const g of [this.glass, this.brick, this.plain, this.painted, this.shop, this.panes, this.spill]) g.stand(this.frame);
    this.kit?.stand(this.frame);
  }

  // A residential entrance gets a 3.4 m brass plaque, half the width of a
  // shop fascia. Paint these in pairs at the same texels/metre as the shops.
  private readonly plaques = new Map<string, Region>();
  constructor(private readonly overhangs: Overhangs, private readonly software: boolean, private readonly buildings: readonly HarbourBuilding[], private readonly kit: StreetKit | null) {
    const addresses: string[] = [];
    let tower = 0;
    for (const b of buildings) if (b.kind === 'glass') {
      if (onStreet(b, 0) || onStreet(b, 2)) addresses.push(addressOf(b, tower));
      tower++;
    }
    const l = SHOPS.lobby;
    for (let i = 0; i < addresses.length; i += 2) {
      const pair = addresses.slice(i, i + 2);
      const [bottom, top] = this.atlas.band(96, ctx => {
        ctx.fillStyle = onGlow(ctx) ? '#000' : l.board;
        ctx.fillRect(0, 0, 1024, 96);
        for (const [slot, name] of pair.entries()) {
          const mid = slot * 512 + 256;
          ctx.fillStyle = l.accent;
          for (const y of [9, 84]) ctx.fillRect(mid - 232, y, 464, 3);
          ctx.fillStyle = l.ink;
          letter(ctx, name, mid, 42, 56, 460, l.font);
          letter(ctx, l.line, mid, 74, 18, 460, SANS);
        }
      }, true);
      pair.forEach((name, slot) => this.plaques.set(name, [slot * 0.5, bottom, slot * 0.5 + 0.5, top]));
    }
  }

  /** A box on a wall: u0 to u1 along it, d0 to d1 out of it. */
  private block(s: Side, u0: number, u1: number, y0: number, y1: number, d0: number, d1: number, c: RGB, bottom = true): void {
    const [[ax, az], [bx, bz]] = [s.at(u0, d0), s.at(u1, d1)];
    boxC(this.plain, Math.min(ax, bx), y0, Math.min(az, bz), Math.max(ax, bx), y1, Math.max(az, bz), c, bottom);
  }

  /** An upright quad on a wall, facing out. */
  private panel(g: GeoBuilder, s: Side, u0: number, u1: number, y0: number, y1: number, d: number, uv: readonly number[], c: RGB = [1, 1, 1]): void {
    const [[ax, az], [bx, bz]] = [s.at(u0, d), s.at(u1, d)];
    g.quad(ax, y0, az, bx, y0, bz, bx, y1, bz, ax, y1, az, uv, c);
  }

  /** A panel of the atlas's band `v`, from `ua` to `ub` of its width. */
  private board(v: Band, s: Side, u0: number, u1: number, y0: number, y1: number, d: number, ua = 0, ub = 1): void {
    this.panel(this.painted, s, u0, u1, y0, y1, d, [ua, v[0], ub, v[0], ub, v[1], ua, v[1]]);
  }

  /** An upright quad across a wall's line at u, from `da` to `db` out of it: it faces the wall's start if da < db, else its end. */
  private cross(g: GeoBuilder, s: Side, u: number, da: number, db: number, y0: number, y1: number, uv: readonly number[], c: RGB = [1, 1, 1]): void {
    const [[ax, az], [bx, bz]] = [s.at(u, da), s.at(u, db)];
    g.quad(ax, y0, az, bx, y0, bz, bx, y1, bz, ax, y1, az, uv, c);
  }

  /** A level quad along a wall, `out` to `inner` out of it, facing up or down; the uv's top lies along `inner`. */
  private level(g: GeoBuilder, s: Side, u0: number, u1: number, y: number, out: number, inner: number, uv: readonly number[], up: boolean, c: RGB = [1, 1, 1]): void {
    const [a, b, e, d] = [s.at(u0, out), s.at(u1, out), s.at(u1, inner), s.at(u0, inner)];
    if (up) g.quad(a[0], y, a[1], b[0], y, b[1], e[0], y, e[1], d[0], y, d[1], uv, c);
    else g.quad(b[0], y, b[1], a[0], y, a[1], d[0], y, d[1], e[0], y, e[1], [uv[2]!, uv[3]!, uv[0]!, uv[1]!, uv[6]!, uv[7]!, uv[4]!, uv[5]!], c);
  }

  /** An upright bar on a wall: its face and its two sides, for one whose ends and back are out of sight. */
  private bar(s: Side, u0: number, u1: number, y0: number, y1: number, d0: number, d1: number, c: RGB): void {
    this.panel(this.plain, s, u0, u1, y0, y1, d1, UNIT, c);
    this.cross(this.plain, s, u0, d0, d1, y0, y1, UNIT, c);
    this.cross(this.plain, s, u1, d1, d0, y0, y1, UNIT, c);
  }

  /** Continuous stonework wraps all four walls. The neighbouring face
   * already closes both ends of each course at the corners. */
  private course(s: Side, lo: number, hi: number, depth: number, c: RGB) {
    this.panel(this.plain, s, 0, s.len, lo, hi, 0, UNIT, c);
    this.panel(this.plain, s, s.len, 0, lo, hi, -depth, UNIT, c);
    this.level(this.plain, s, 0, s.len, hi, 0, -depth, UNIT, true, c);
    this.level(this.plain, s, 0, s.len, lo, 0, -depth, UNIT, false, c);
  }

  /** A shop's name board (or a tower's, over its lobby): the name, a line on the trade, a rule over and under. */
  private nameBoard(id: ShopId, name: string): Band {
    const known = this.names.get(name);
    if (known) return known;
    const L = SHOPS[id];
    // A light board is lit through behind dark letters; on a dark one the letters light.
    const pale = luminance(L.board) > luminance(L.ink);
    const v = this.atlas.band(96, (ctx) => {
      const glow = onGlow(ctx);
      ctx.fillStyle = glow ? '#000' : L.board;
      ctx.fillRect(0, 0, 1024, 96);
      if (glow && pale) {
        ctx.globalAlpha = 0.42;
        ctx.fillStyle = L.board;
        ctx.fillRect(0, 8, 1024, 80);
      }
      ctx.globalAlpha = glow ? 0.55 : 1;
      ctx.fillStyle = L.accent;
      for (const y of [9, 84]) ctx.fillRect(20, y, 984, 3);
      if (pale) ctx.globalAlpha = 1;
      ctx.fillStyle = L.ink;
      letter(ctx, name, 512, 42, 56, 940, L.font);
      ctx.fillStyle = pale ? L.ink : L.accent;
      letter(ctx, L.line, 512, 74, 18, 900, SANS);
    }, true);
    this.names.set(name, v);
    return v;
  }

  /** A shop's awning cloth in stripes; the middle of its band only, clear of its neighbours'. */
  private cloth(id: ShopId): Band {
    const known = this.cloths.get(id);
    if (known) return known;
    const [a, b] = this.atlas.band(20, (ctx) => {
      for (let k = 0; k < 16; k++) {
        ctx.fillStyle = SHOPS[id].cloth[k % 2]!;
        ctx.fillRect(k * 64, 0, 64, 20);
      }
    });
    const v: Band = [a + (b - a) * 0.3, b - (b - a) * 0.3];
    this.cloths.set(id, v);
    return v;
  }

  /** A shop's double door in the middle of its bay, glazed to either side. The pavement runs in under it. */
  private door(s: Side, x0: number, x1: number, glass: number, paint: RGB): void {
    const uc = (x0 + x1) / 2;
    for (const [a, b] of [[x0, uc - DOOR], [uc + DOOR, x1]] as const) this.block(s, a, b, GROUND_Y, SILL, glass - 0.14, glass + 0.05, paint, false);
    for (const k of [-1, 1]) {
      this.bar(s, uc + k * DOOR - 0.05, uc + k * DOOR + 0.05, GROUND_Y, HEAD, glass - 0.06, glass + 0.07, paint);
      for (const u of [0.06, DOOR - 0.1]) this.bar(s, uc + k * u - 0.045, uc + k * u + 0.045, 0.17, 2.5, glass - 0.03, glass + 0.03, paint);
      this.bar(s, uc + k * 0.06 - 0.018, uc + k * 0.06 + 0.018, 0.95, 1.5, glass + 0.03, glass + 0.09, BRASS);
    }
    this.block(s, uc - DOOR + 0.05, uc + DOOR - 0.05, 0.17, 0.42, glass - 0.025, glass + 0.025, paint, false);
    this.block(s, x0, x1, 2.5, 2.58, glass - 0.06, glass + 0.06, paint);
    this.board(this.warm, s, uc - DOOR + 0.1, uc + DOOR - 0.1, 2.515, 2.565, glass + 0.065);
  }

  /** The windows and doors of the shops along a wall, and the shallow rooms behind them. */
  private front({ s, u0, bay, bays, glass, top, open, odd, street }: Front): void {
    // How far from a corner the glass, the goods and the far wall begin: at an open corner each meets the other wall's own.
    const [rim, near, deep] = [-glass, GOODS_IN - glass, ROOM - glass];
    const from = (u: number, d: number) => Math.max(u, open[0] ? d : rim);
    const to = (u: number, d: number) => Math.min(u, s.len - (open[1] ? d : rim));
    // (One of the two walls floors and ceils the corner's square.)
    const square = odd ? deep : rim;
    const cheek = on(finishRegion('cheek'));
    for (const [j0, j1] of runs(bays)) {
      const id = bays[j0]!.shop;
      const L = SHOPS[id];
      const paint = this.coat(L.paint);
      const [a, b] = [from(u0 + bay * j0, rim), to(u0 + bay * j1, rim)];
      this.block(s, a, b, HEAD, top, glass - 0.1, glass + 0.06, paint);
      if (j0 > 0 || !open[0]) this.cross(this.shop, s, a, glass, glass - ROOM, CURB_H, HEAD, cheek);
      if (j1 < bays.length || !open[1]) this.cross(this.shop, s, b, glass - ROOM, glass, CURB_H, HEAD, cheek);
      if (street && !this.software) this.level(this.spill, s, a, b, CURB_H + 0.006, 4, glass + 0.06, on(finishRegion('spill')), true, scaleRgb(lin(L.light), 0.5));
      for (let j = j0; j < j1; j++) {
        const [x0, x1, k] = [u0 + bay * j, u0 + bay * (j + 1), j - j0];
        const door = bays[j]!.door;
        /** The stretch of this bay clear of the corners by d, and `r` cut to it. */
        const part = (r: Region, d: number): [number, number, number[]] => {
          const [l, h] = [from(x0, d), to(x1, d)];
          return [l, h, on(r, (l - x0) / bay, (h - x0) / bay)];
        };
        const [r0, r1, room] = part(roomRegion(id, k), deep);
        this.panel(this.shop, s, r0, r1, SILL, HEAD, glass - ROOM, room);
        const [c0, c1, lamps] = part(finishRegion('ceiling'), square);
        this.level(this.shop, s, c0, c1, HEAD - 0.012, glass, glass - ROOM, lamps, false);
        const [g0, g1] = [from(x0, rim), to(x1, rim)];
        const shift = (j * 0.37) % 0.5;
        if (!this.software) this.panel(this.panes, s, g0, g1, door ? 0.42 : SILL, HEAD, glass, on(finishRegion('sheen'), shift, shift + 0.5));
        if (door) {
          this.panel(this.shop, s, r0, r1, CURB_H, SILL, glass - ROOM, cheek);
          this.door(s, x0, x1, glass, paint);
          continue;
        }
        const [, , boards] = part(finishRegion('boards'), square);
        this.level(this.shop, s, c0, c1, SILL, glass + 0.05, glass - ROOM, boards, true);
        // (The goods change halves out of step with the rooms, so that a long front's bays differ.)
        const [o0, o1, goods] = part(goodsRegion(id, (k + (k >> 1)) & 1), near);
        this.panel(this.shop, s, o0, o1, SILL, SILL + bay * GOODS_TALL, glass - GOODS_IN, goods);
        this.block(s, g0, g1, GROUND_Y, SILL - 0.015, glass - ROOM, glass + 0.05, paint, false);
        this.bar(s, g0 + 0.35, g1 - 0.35, 0.24, 0.64, glass + 0.05, glass + 0.08, scaleRgb(paint, 0.7));
        for (const f of [1 / 3, 2 / 3]) this.bar(s, x0 + bay * f - 0.03, x0 + bay * f + 0.03, SILL, HEAD, glass - 0.04, glass + 0.05, paint);
        this.block(s, g0, g1, 2.9, 2.96, glass - 0.03, glass + 0.04, paint);
        const [px, pz] = s.at((x0 + x1) / 2, glass - 0.85);
        prism(this.plain, px, pz, 0.012, 0.012, 2.8, HEAD, 3, DARK, false);
        prism(this.plain, px, pz, 0.19, 0.05, 2.62, 2.82, 8, lin(L.accent), false);
        const [w0, w1] = this.warm;
        this.level(this.painted, s, (x0 + x1) / 2 - 0.12, (x0 + x1) / 2 + 0.12, 2.64, glass - 0.73, glass - 0.97, [0.4, w0, 0.6, w0, 0.6, w1, 0.4, w1], false);
      }
    }
  }

  /** What reaches over the pavement from `a` to `b` of a wall: a striped awning, or a flat canopy with a line of light on its edge. */
  private awning(id: ShopId, s: Side, a: number, b: number): void {
    const v = this.cloth(id);
    const uv = [0, v[0], 1, v[0], 1, v[1], 0, v[1]];
    const shade: RGB = [0.55, 0.52, 0.5];
    const [[ax, az], [bx, bz], [cx, cz], [dx, dz]] = [s.at(a, AWNING), s.at(b, AWNING), s.at(b, -0.03), s.at(a, -0.03)];
    this.painted.quad(ax, 2.98, az, bx, 2.98, bz, cx, 3.78, cz, dx, 3.78, dz, uv);
    this.painted.quad(bx, 2.98, bz, ax, 2.98, az, dx, 3.78, dz, cx, 3.78, cz, uv, shade);
    this.painted.quad(ax, 2.74, az, bx, 2.74, bz, bx, 2.98, bz, ax, 2.98, az, uv, [0.88, 0.88, 0.88]);
    this.painted.quad(bx, 2.74, bz, ax, 2.74, az, ax, 2.98, az, bx, 2.98, bz, uv, shade);
    this.overhangs.add(ax, az, cx, cz, 2.74, this.frame);
  }

  private canopy(id: ShopId, s: Side, a: number, b: number): void {
    this.block(s, a, b, 3.58, 3.74, -0.1, CANOPY, this.coat(SHOPS[id].cloth[0]));
    this.board(this.warm, s, a + 0.06, b - 0.06, 3.63, 3.69, CANOPY + 0.012);
    const [[ax, az], [bx, bz]] = [s.at(a, 0), s.at(b, CANOPY)];
    this.overhangs.add(ax, az, bx, bz, 3.58, this.frame);
  }

  /** A shop's sign hung square to the wall at u, `size` m across from `d0` out of it, on a steel arm: its two faces and its rim. */
  private hang(id: ShopId, s: Side, u: number, y0: number, size: number, d0: number): void {
    const shape = signShape(id);
    if (!shape) return;
    const uv = on(signRegion(id));
    this.cross(this.shop, s, u - HUNG_T, d0, d0 + size, y0, y0 + size, uv);
    this.cross(this.shop, s, u + HUNG_T, d0 + size, d0, y0, y0 + size, uv);
    const rim = this.coat(SHOPS[id].accent);
    const [o, p] = [s.at(0, 0), s.at(0, 1)];
    const at = (side: number, [x, y]: P2): V => {
      const [wx, wz] = s.at(u + side * HUNG_T, d0 + x * size);
      return [wx, y0 + (1 - y) * size, wz];
    };
    shape.forEach((a, i) => {
      const b = shape[(i + 1) % shape.length]!;
      // Outward from the sign's middle, for each shape bulges.
      const [out, up] = [(a[0] + b[0]) / 2 - 0.5, 0.5 - (a[1] + b[1]) / 2];
      face(this.plain, at(-1, a), at(1, a), at(1, b), at(-1, b), [(p[0] - o[0]) * out, up, (p[1] - o[1]) * out], rim);
    });
    const arm = y0 + size + 0.1;
    this.block(s, u - 0.025, u + 0.025, arm, arm + 0.06, -0.3, d0 + size * 0.96, DARK);
    this.block(s, u - 0.07, u + 0.07, arm - 0.16, arm + 0.2, -0.3, 0.02, DARK);
    for (const f of [0.3, 0.7]) this.block(s, u - 0.012, u + 0.012, y0 + size * 0.84, arm, d0 + size * f - 0.012, d0 + size * f + 0.012, DARK, false);
  }

  /** The hotel's sign: its name down a tall blade in bulbs. */
  private blade(s: Side, u: number): void {
    const v = this.names.get('blade') ?? this.atlas.band(128, (ctx) => {
      const [L, glow] = [SHOPS.hotel, onGlow(ctx)];
      ctx.fillStyle = glow ? '#000' : L.board;
      ctx.fillRect(0, 0, 1024, 128);
      ctx.globalAlpha = glow ? 0.6 : 1;
      ctx.fillStyle = L.accent;
      for (let x = 14; x < 1020; x += 22) for (const y of [12, 116]) ctx.fillRect(x - 4, y - 4, 8, 8);
      // The band's left end is the blade's top: each letter stands on its side here.
      const upright = (text: string, x: number, px: number) => {
        ctx.save();
        ctx.translate(x, 64);
        ctx.rotate(-Math.PI / 2);
        letter(ctx, text, 0, 0, px, 88, SERIF);
        ctx.restore();
      };
      ctx.fillStyle = L.ink;
      upright('WEST', 60, 32);
      upright('END', 98, 32);
      ctx.fillRect(126, 34, 4, 60);
      [...'HOTEL'].forEach((t, i) => upright(t, 214 + i * 172, 128));
    }, true);
    this.names.set('blade', v);
    const [y0, y1, d0, d1] = [5.2, 11.6, 0.25, 1.05];
    const [v0, v1] = v;
    const uv = [1, v0, 1, v1, 0, v1, 0, v0];
    this.block(s, u - 0.11, u + 0.11, y0 - 0.06, y1 + 0.06, d0 - 0.04, d1 + 0.04, lin(SHOPS.hotel.accent));
    this.cross(this.painted, s, u - 0.125, d0, d1, y0, y1, uv);
    this.cross(this.painted, s, u + 0.125, d1, d0, y0, y1, uv);
    for (const y of [6, 10.8]) this.block(s, u - 0.04, u + 0.04, y - 0.04, y + 0.04, -0.3, d0, DARK);
  }

  /** A line of light round a rectangle. */
  private glowLine(r: Rect, y: number, d: number, v: Band): void {
    for (const s of sides(r)) this.board(v, s, -d, s.len + d, y, y + 0.16, d);
  }

  /** A wall of whole panels or bays: `rows` floors of the sheet from its cell (ou, ov), as many across as fit the wall best. */
  private wall(kind: 'glass' | 'brick', s: Side, margin: number, y0: number, y1: number, rows: number, seed: number, c: RGB): void {
    if (this.kit) {
      const [a, b] = [s.at(margin, -margin), s.at(s.len - margin, -margin)];
      const { kind: wall, color } = kind === 'brick' ? brickOf(c) : { kind: this.pane, color: [1, 1, 1] as RGB };
      this.kit.wall(wall, a, b, y0, y1, seed, color, rows);
      return;
    }
    const S = kind === 'glass' ? GLASS : BRICK;
    const wide = kind === 'glass' ? GLASS.panel : BRICK.bay;
    const [ou, ov] = [(seed % S.cols) / S.cols, ((seed >>> 8) % S.rows) / S.rows];
    const [uu, vv] = [ou + Math.max(1, Math.round(s.len / wide)) / S.cols, ov + rows / S.rows];
    this.panel(this[kind], s, margin, s.len - margin, y0, y1, -margin, [ou, ov, uu, ov, uu, vv, ou, vv], c);
  }

  /** A roof with its parapet inside the walls' line. */
  private deck(r: Rect, y: number): void {
    this.plain.flat(r.minX, r.minZ, r.maxX, r.maxZ, y + 0.18, { kind: 'unit' }, ROOF);
    for (const s of sides(r)) this.block(s, 0, s.len, y, y + 1.18, -0.28, 0, SLAB, false);
  }

  private tree(rng: Rng, x: number, z: number, y: number, high: number, radius = 0.55): void {
    prism(this.plain, x, z, 0.07, 0.05, y, y + high * 0.5, 5, lin('#5b4636'), false);
    this.terraces.shrub(rng, x, z, y + high * 0.32, radius, high * 0.68, rng.pick(PLANTS));
  }

  private pot(s: Side, u: number, y: number, depth: number, rng: Rng): void {
    const [x, z] = s.at(u, depth / 2);
    prism(this.plain, x, z, 0.2, 0.31, y + 0.14, y + 0.79, 6, rng.chance(0.5) ? COPPER : STEEL);
    this.terraces.shrub(rng, x, z, y + 0.68, 0.47, rng.range(0.91, 1.66), rng.pick(PLANTS));
  }

  /** A few neighbours tend pots, shade one end with cedar screens or air a throw over the balustrade. */
  private terrace(s: Side, u: number, y: number, depth: number, rng: Rng): void {
    if (!rng.chance(y < 48 ? 0.13 : 0.075)) return;
    const kind = rng.next();
    if (kind < 0.52) {
      this.pot(s, u, y, depth, rng);
    } else if (kind < 0.74) {
      for (const d of [0.14, depth - 0.19]) this.block(s, u - 0.035, u + 0.035, y + 0.14, y + 2.08, d, d + 0.06, STEEL, false);
      for (let j = 0; j < 5; j++) this.block(s, u - 0.022, u + 0.022, y + 1.08 + j * 0.2, y + 1.24 + j * 0.2, 0.2, depth - 0.19, COPPER);
    } else this.blanket(s, u, y, depth, rng);
  }

  private blanket(s: Side, u: number, y: number, depth: number, rng: Rng): void {
    const cloth = rng.pick(THROWS);
    const end = y + rng.range(0.37, 0.63);
    this.level(this.plain, s, u - 0.45, u + 0.45, y + 1.18, depth - 0.01, depth - 0.08, UNIT, true, cloth);
    this.panel(this.plain, s, u - 0.45, u + 0.45, end, y + 1.18, depth - 0.01, UNIT, cloth);
    this.panel(this.plain, s, u + 0.45, u - 0.45, y + 0.72, y + 1.18, depth - 0.08, UNIT, cloth);
    this.panel(this.plain, s, u - 0.45, u + 0.45, end + 0.08, end + 0.13, depth, UNIT, SLAB);
  }

  /** A balcony's glass along a line of points, seen from both sides. */
  private rail(line: readonly P2[], y: number, tint: RGB): void {
    const [v0, v1] = GLASS.rail;
    const c: RGB = [tint[0] * 0.8 + 0.21, tint[1] * 0.8 + 0.21, tint[2] * 0.8 + 0.21];
    for (let i = 0; i + 1 < line.length; i++) {
      const [[ax, az], [bx, bz]] = [line[i]!, line[i + 1]!];
      const u = Math.hypot(bx - ax, bz - az) / (GLASS.panel * GLASS.cols);
      const uv = [0, v0, u, v0, u, v1, 0, v1];
      this.glass.quad(ax, y + 0.14, az, bx, y + 0.14, bz, bx, y + 1.16, bz, ax, y + 1.16, az, uv, c);
      this.glass.quad(bx, y + 0.14, bz, ax, y + 0.14, az, ax, y + 1.16, az, bx, y + 1.16, bz, uv, c);
    }
  }

  /** The pressed seams over the shops repeat under the balconies, closer together and in bronze. */
  private slab(s: Side, u0: number, u1: number, y: number, d: number, rim = SLAB, enclosed = false): void {
    // The curtain wall closes the back. In a recessed bay the adjoining piers also close the ends.
    if (enclosed) this.panel(this.plain, s, u0, u1, y - 0.08, y + 0.14, d, UNIT, rim);
    else this.bar(s, u0, u1, y - 0.08, y + 0.14, 0, d, rim);
    this.level(this.plain, s, u0, u1, y + 0.14, d, 0, UNIT, true, rim);
    const [a, b] = this.seams;
    const v0 = a * 0.75 + b * 0.25, v1 = b * 0.75 + a * 0.25;
    const u = (u1 - u0) / 3.2;
    this.level(this.painted, s, u0, u1, y - 0.08, d, 0, [0, v0, u, v0, u, v1, 0, v1], false, [0.89, 0.62, 0.41]);
  }

  private balcony(s: Side, u0: number, u1: number, y: number, d: number, tint: RGB): void {
    this.slab(s, u0, u1, y, d);
    this.rail([s.at(u0, 0), s.at(u0, d - 0.04), s.at(u1, d - 0.04), s.at(u1, 0)], y, tint);
  }

  /** A balcony round the corner from the end of `s` to the start of `next`, `run` m along each. */
  private corner(s: Side, next: Side, run: number, y: number, d: number, tint: RGB): void {
    this.slab(s, s.len - run, s.len + d, y, d);
    this.slab(next, 0, run, y, d);
    const e = d - 0.04;
    this.rail([s.at(s.len - run, 0), s.at(s.len - run, e), s.at(s.len + e, e), next.at(run, e), next.at(run, 0)], y, tint);
  }

  /** Sliding cedar privacy panels. The deep returns keep the end grain visible from the road. */
  private screen(s: Side, u: number, width: number, bottom: number, top: number, depth: number, wood: RGB): void {
    this.terraces.slats(s, u, u + width, bottom, top, depth, wood);
    this.cross(this.plain, s, u, depth - 0.14, depth, bottom, top, UNIT, BRONZE);
    this.cross(this.plain, s, u + width, depth, depth - 0.14, bottom, top, UNIT, BRONZE);
  }

  private trough(s: Side, u: number, y: number, depth: number, garden: Rng): void {
    const w = garden.range(1.55, 2.55);
    this.block(s, u - w * 0.5, u + w * 0.5, y + 0.14, y + 1, depth - 0.74, depth - 0.11, STEEL, false);
    this.terraces.hedge(s, u, depth - 0.45, y + 0.96, w, garden);
  }

  /** Recessed warm downlight in the soffit of the floor above. */
  private light(s: Side, u: number, y: number): void {
    const [a, b] = this.warm;
    this.level(this.painted, s, u - 0.26, u + 0.26, y - 0.093, 0.93, 0.72, [0.4, a, 0.6, a, 0.6, b, 0.4, b], false);
  }

  /** Salal Court turns the corner with a continuous curved rail. Form the fan at the end of two straight runs. */
  private bow(s: Side, next: Side, start: number, end: number, y: number, tint: RGB): void {
    const d = 1.44;
    this.slab(s, start, s.len, y, d, FRAME, true);
    this.slab(next, 0, end, y, d, FRAME, true);
    const [cx, cz] = s.at(s.len, 0);
    const curve: P2[] = [s.at(start, d - 0.04)];
    const lo = y - 0.08, hi = y + 0.14;
    let [ax, az] = s.at(s.len, d);
    for (let k = 0; k <= 3; k++) {
      const angle = k * Math.PI / 6;
      const sin = Math.sin(angle), cos = Math.cos(angle);
      curve.push(s.at(s.len + sin * (d - 0.04), cos * (d - 0.04)));
      if (!k) continue;
      const [bx, bz] = s.at(s.len + sin * d, cos * d);
      this.plain.tri(ax, hi, az, bx, hi, bz, cx, hi, cz, TRI, FRAME);
      this.plain.tri(bx, lo, bz, ax, lo, az, cx, lo, cz, TRI, [0.51, 0.38, 0.25]);
      this.plain.quad(ax, lo, az, bx, lo, bz, bx, hi, bz, ax, hi, az, UNIT, FRAME);
      [ax, az] = [bx, bz];
    }
    this.rail([...curve, next.at(end, d - 0.04)], y, tint);
  }

  /** The deep gardens at Salal face Pacific Way and the Narrows. The stairs and lift stack behind timber fins. */
  private salal(r: Rect, y0: number, y1: number, floors: number, tint: RGB, garden: Rng, terrace: boolean): void {
    const step = (y1 - y0) / floors;
    const S = sides(r);
    const bay = (s: Side) => s.len * 0.42;
    S.forEach((s, k) => {
      const a = bay(s), b = a + 5.4;
      for (const u of [a, b - 0.27]) this.block(s, u, u + 0.27, y0 + 0.14, y1 + 0.14, 0, 1.44, FRAME);
      this.bar(s, a + 0.27, a + 2.35, y0 + 0.14, y1 + 0.14, 0, 0.79, BRONZE);
      this.screen(s, a + 0.27, 2.08, y0 + 0.14, y1 + 0.14, 0.91, FIR);
      for (let f = 1; f < floors; f++) {
        const y = y0 + step * f;
        const next = S[(k + 1) % 4]!;
        this.bow(s, next, b, bay(next), y, tint);
        if (garden.chance(0.42)) this.trough(s, a - 1.75, y, 1.44, garden);
        else if (garden.chance(0.26)) this.blanket(s, a - 1.5, y, 1.44, garden);
        if (garden.chance(0.45)) this.light(s, a * 0.5, y);
        if (f < floors - 1 && garden.chance(0.45)) {
          this.screen(s, b + garden.range(0.05, 0.34), garden.range(1.41, 2.85), y + 0.14, y + step - 0.08, 1.43, FIR);
        }
      }
      // Continuous overhang at the top of each group of apartments.
      this.slab(s, 0, s.len + 1.47, y1, 1.47, FRAME);
      this.board(this.warm, s, 0.15, s.len + 1.31, y1 - 0.05, y1 + 0.014, 1.48);
      if (terrace && (k === 1 || k === 2)) {
        for (const f of [0.21, 0.72]) {
          const u = s.len * f;
          this.block(s, u - 1.38, u + 1.38, y1 + 0.18, y1 + 0.76, -2.46, -0.47, STEEL, false);
          this.tree(garden, ...s.at(u, -1.5), y1 + 0.76, garden.range(3.12, 3.85), 1.34);
        }
        for (const f of [0.37, 0.56]) this.trough(s, s.len * f, y1, -0.31, garden);
      }
    });
  }

  /** The Hemlock has two unequal stacks of loggias in a pale frame. At Tidewater the brick-red
   * partitions beside the market are closer together, with deep charcoal sills. */
  private loggias(s: Side, y0: number, y1: number, floors: number, tint: RGB, garden: Rng, market: boolean): void {
    const bays = market ? [[0.12, 0.34], [0.54, 0.86]] : [[0.069, 0.425], [0.627, 0.834]];
    const step = (y1 - y0) / floors;
    const rim = market ? CHARCOAL : FRAME;
    for (const [left, right] of bays) {
      const a = left * s.len, b = right * s.len;
      for (const u of [a - 0.36, b]) this.block(s, u, u + 0.36, y0 + 0.14, y1 + 0.38, 0, 1.45, rim);
      for (let f = 1; f <= floors; f++) {
        const y = y0 + step * f;
        this.slab(s, a, b, y, 1.445, rim, true);
        if (garden.chance(0.36)) this.light(s, (a + b) / 2, y);
        if (f === floors) break;
        this.rail([s.at(a, 1.37), s.at(b, 1.37)], y, tint);
        const width = garden.range(1.35, 2.95);
        const hand = garden.chance(0.5);
        if (garden.chance(0.78)) {
          this.screen(s, hand ? a : b - width, width, y + 0.14, y + step - 0.08, 1.414, market ? garden.pick(SHADE) : FIR);
        }
        const u = hand ? b - 1.5 : a + 1.5;
        const beam = (floors - f) % (market ? 3 : 4) === 0;
        if (garden.chance(y < 28 ? 0.56 : 0.27)) this.trough(s, u, y, 1.42, garden);
        else if (!beam && garden.chance(0.15)) this.blanket(s, u, y, 1.42, garden);
        if (beam) {
          this.panel(this.plain, s, a, b, y + 0.14, y + 0.73, 1.445, UNIT, rim);
          this.level(this.plain, s, a, b, y + 0.73, 1.445, 1.36, UNIT, true, rim);
        }
      }
    }
  }

  /** Paired bays at the two corners of Orca House left free by the balconies. */
  private orca(s: Side, end: boolean, y0: number, y1: number, floors: number, garden: Rng): void {
    const a = end ? s.len - 7 : 1.3, b = a + 5.7;
    const step = (y1 - y0) / floors;
    const side = end ? a : b - 1.75;
    this.bar(s, side, side + 1.75, y0, y1 + 0.14, 0, 0.76, BRONZE);
    this.screen(s, side, 1.75, y0, y1 + 0.14, 0.88, RED_CEDAR);
    for (const u of [a - 0.35, b]) this.block(s, u, u + 0.35, y0 + 0.14, y1 + 0.14, 0, 1.18, FRAME);
    for (let f = 2; f <= floors; f += 3) {
      const y = y0 + f * step;
      this.slab(s, a, b, y, 1.35, FRAME);
      this.block(s, a, b, y + 0.14, y + 0.75, 1.13, 1.35, FRAME, false);
      if (f < floors) this.trough(s, end ? b - 1.8 : a + 1.8, y, 1.35, garden);
    }
  }

  /** A balcony all round a floor, its edge swelling and drawing back; the swell climbs the tower from floor to floor. */
  private wave(r: Rect, y: number, phase: number, tint: RGB, garden: Rng): void {
    const S = sides(r);
    const round = S.reduce((sum, s) => sum + s.len, 0);
    const [inner, outer]: [P2[], P2[]] = [[], []];
    let run = 0;
    for (const s of S) {
      for (let k = 0; k <= 7; k++) {
        const u = (s.len * k) / 7;
        inner.push(s.at(u, 0));
        const depth = 0.87 + 0.57 * Math.sin((6 * Math.PI * (run + u)) / round + phase);
        outer.push(s.at(u, depth));
        if (k > 0 && k < 7 && depth > 1.34 && garden.chance(0.05)) this.pot(s, u, y, 1.3, garden);
      }
      run += s.len;
    }
    this.ribbon(inner, outer, y, tint);
  }

  /** A continuous balcony round a floor, including the return between two flat sides at a sharp corner. */
  private ribbon(inner: P2[], outer: P2[], y: number, tint: RGB, fascia = 0): void {
    const [lo, hi, g] = [y - 0.08, y + 0.14, this.plain];
    const rail = fascia > 0 ? outer.map(([x, z], i): P2 => [x + 0.04 * (inner[i]![0] - x), z + 0.04 * (inner[i]![1] - z)]) : outer;
    for (let i = 0; i < outer.length; i++) {
      const j = (i + 1) % outer.length;
      const [[ax, az], [bx, bz], [cx, cz], [dx, dz]] = [outer[i]!, outer[j]!, inner[j]!, inner[i]!];
      if (cx === dx && cz === dz) {
        g.tri(ax, hi, az, bx, hi, bz, cx, hi, cz, TRI, SLAB);
        g.tri(bx, lo, bz, ax, lo, az, dx, lo, dz, TRI, SOFFIT);
      } else {
        g.quad(ax, hi, az, bx, hi, bz, cx, hi, cz, dx, hi, dz, UNIT, SLAB);
        g.quad(bx, lo, bz, ax, lo, az, dx, lo, dz, cx, lo, cz, UNIT, SOFFIT);
      }
      g.quad(ax, lo, az, bx, lo, bz, bx, hi + fascia, bz, ax, hi + fascia, az, UNIT, SLAB);
      if (fascia > 0) {
        const [[x, z], [a, b], top] = [rail[i]!, rail[j]!, hi + fascia];
        g.quad(ax, top, az, bx, top, bz, a, top, b, x, top, z, UNIT, SLAB);
      }
    }
    this.rail([...rail, rail[0]!], y, tint);
  }

  /** Northlight above the hotel. One bay of glass per facet of the round corners. The white
   * parapets wrap the common garden levels, with the inlet-facing bays open between them. */
  private northlight(r: Rect, base: number, roof: number, tint: RGB, garden: Rng): void {
    const S = sides(r), radius = 5.1;
    const ring = (d: number) => S.flatMap(s => {
      const arc = [s.at(radius, d)];
      for (let k = 0; k < 5; k++) {
        const a = k * Math.PI / 10;
        arc.push(s.at(s.len - radius + (radius + d) * Math.sin(a), (radius + d) * Math.cos(a) - radius));
      }
      return arc;
    });
    const center: V = [(r.minX + r.maxX) * 0.5, roof + 0.14, (r.minZ + r.maxZ) * 0.5];
    const inner = ring(0), floors = Math.round((roof - base) / 3.15);
    let column = 0, along = 0;
    for (let i = 0; i < inner.length; i++) {
      const [x, z] = inner[i]!, [a, b] = inner[(i + 1) % inner.length]!;
      if (this.kit) {
        this.kit.wall(this.pane, [x, z], [a, b], base, roof, 0x4b1, [1, 1, 1], floors, undefined, along);
        along += Math.hypot(a - x, b - z);
        this.plain.tri(x, center[1], z, a, center[1], b, ...center, TRI, ROOF);
        continue;
      }
      const l = column / GLASS.cols;
      column += Math.max(1, Math.round(Math.hypot(a - x, b - z) / GLASS.panel));
      const u = column / GLASS.cols, v = floors / GLASS.rows;
      this.glass.quad(x, base, z, a, base, b, a, roof, b, x, roof, z, [l, 0, u, 0, u, v, l, v], tint);
      this.plain.tri(x, center[1], z, a, center[1], b, ...center, TRI, ROOF);
    }
    for (const s of S) {
      const u = s.len * 0.34;
      this.block(s, u, u + 1.92, base, roof + 1.16, 0, 1.46, CHARCOAL, false);
      this.terraces.slats(s, u + 0.22, u + 1.7, base, roof + 1.16, 1.475, [0.51, 0.49, 0.48]);
    }
    for (let f = 1; f <= floors; f++) {
      const y = base + f * (roof - base) / floors;
      const common = (floors - f) % 6 === 0;
      const depth = common ? 1.42 : 1.04 + 0.24 * Math.cos(1.2 * f);
      this.ribbon(inner, ring(depth), y, tint, common ? 0.68 : 0);
      for (const s of S) {
        const u = s.len * 0.69;
        if (common || garden.chance(0.21)) this.trough(s, u, y, depth, garden);
        else if (garden.chance(0.1)) this.blanket(s, u, y, depth + 0.04, garden);
      }
    }
  }

  tower(b: HarbourBuilding, i: number): void {
    const seed = hashInts(i, Math.round(b.minX), Math.round(b.minZ));
    const garden = new Rng(seed);
    const style = i % 4;
    const tint: RGB = i === SALAL ? [0.55, 0.69, 0.75] : i === TIDEWATER ? [0.56, 0.60, 0.63] : TINTS[(i + (i >> 2)) % TINTS.length]!;
    const loggias = i === HEMLOCK || i === TIDEWATER;
    const { skin, walls, trim } = SKINS[(i + (i >> 2)) % SKINS.length]!;
    const [corner, other] = TENANTS[i % TENANTS.length]!;
    this.masonry(b, PODIUM_TOP, { skin, wall: walls[(i >> 2) % 3]!, trim, tint }, seed, addressOf(b, i), (k, n) => Array.from({ length: n }, (_, j): Bay => {
      // Along the column's street the corner's tenant alone; along the row's the corner's, the lobby, the other.
      if (k % 2) return { shop: corner, door: j === n >> 1 };
      const at = onStreet(b, (k + 3) % 4) ? j : n - 1 - j;
      if (at < 2) return { shop: corner, door: at === 1 };
      if (at >= n - 2) return { shop: other, door: at === n - 2 };
      return { shop: 'lobby', door: at === (i === ORCA ? n >> 1 : (n - 1) >> 1) };
    }));
    const base = PODIUM_TOP - PARAPET;
    const body = inset(b, SETBACK);
    // Give the central harbour landmark a taller lantern within its original roof height.
    const roof = b.h - CROWN[style]! - (style === 0 && b.h > 100 ? 6.3 : 0);
    // Place the podium gardens in the clear gaps between each building's piers.
    const trees = loggias ? [0.22, 0.72] : i === ORCA ? [0.32, 0.68] : [0.20, 0.81];
    const hedge = i === SALAL ? 0.32 : i === TIDEWATER ? 0.44 : style < 2 && !loggias ? 0.39 : 0.5;
    for (const s of sides(b)) {
      this.block(s, 1.2, s.len - 1.2, base, base + 0.75, -1.15, -0.6, LEAF, false);
      const along = (f: number) => SETBACK + (s.len - 2 * SETBACK) * f;
      for (const f of trees) this.tree(garden, ...s.at(along(f) + garden.range(-0.4, 0.4), -0.85), base, garden.range(2.31, 2.9), 0.65);
      this.terraces.hedge(s, along(hedge), -0.82, base + 0.75, 2.38, garden);
    }
    if (i === NORTHLIGHT) {
      this.northlight(body, base, roof, tint, garden);
      this.crown(body, roof + 0.14, b.h, style, seed, tint);
      return;
    }
    const tiers: { r: Rect; y0: number; y1: number }[] = [];
    if (i === SALAL) {
      // Step back from the inlet and Pacific Way. Each retreat leaves a 4 m roof garden.
      let y0 = base;
      for (const [t, floor] of [8, 14, 19, 22].entries()) {
        const r = { minX: body.minX + 0.36 * t, maxX: body.maxX - 3.95 * t, minZ: body.minZ + 4.24 * t, maxZ: body.maxZ - 0.36 * t };
        const y1 = base + (roof - base) * floor / 22;
        tiers.push({ r, y0, y1 });
        y0 = y1;
      }
    } else if (style === 2) {
      const mid = base + (roof - base) * 0.62;
      // Keep the upper floors behind the parapet on the two sides without a roof garden, too.
      const upper = { minX: body.minX + 0.35, minZ: body.minZ + 3, maxX: body.maxX - 4.4, maxZ: body.maxZ - 0.35 };
      tiers.push({ r: body, y0: base, y1: mid }, { r: upper, y0: mid, y1: roof });
    } else tiers.push({ r: body, y0: base, y1: roof });
    tiers.forEach(({ r, y0, y1 }, t) => {
      const S = sides(r);
      const n = Math.max(1, Math.round((y1 - y0) / 3.15));
      S.forEach((s, k) => this.wall('glass', s, 0, y0, y1, n, hashInts(seed, k, t), tint));
      if (i === ORCA) S.forEach((s, k) => this.orca(s, k % 2 === 1, y0, y1, n, garden));
      if (i === SALAL) {
        this.salal(r, y0, y1, n, tint, garden, t < tiers.length - 1);
      } else if (loggias) {
        for (const s of S) this.loggias(s, y0, y1, n, tint, garden, i === TIDEWATER);
      } else for (let f = 1; f <= n; f++) {
        const y = y0 + ((y1 - y0) * f) / n;
        if (style === 3 && f < n) {
          this.wave(r, y, f * 0.3 + (seed % 7), tint, garden);
          continue;
        }
        boxC(this.plain, r.minX - 0.12, y - 0.1, r.minZ - 0.12, r.maxX + 0.12, y + 0.14, r.maxZ + 0.12, SLAB, true);
        if (f === n) continue;
        S.forEach((s, k) => {
          if (style === 0 || (style === 2 && k % 2 === 0)) {
            this.corner(s, S[(k + 1) % 4]!, 4.6, y, 1.44, tint);
            this.terrace(s, s.len - 4, y, 1.44, garden);
          }
          if (style === 1) for (const at of [0.27, 0.73]) {
            const a = s.len * at - 2.3 + (f % 2) * 0.7;
            this.balcony(s, a, a + 3.9, y, 1.4, tint);
            this.terrace(s, a + 0.67, y, 1.4, garden);
          }
          if (style === 2 && k % 2 === 1) {
            this.balcony(s, s.len / 2 - 1.8, s.len / 2 + 1.8, y, 1.25, tint);
            this.terrace(s, s.len / 2 + 1.12, y, 1.25, garden);
          }
        });
      }
      // White blades up the middle of the walls that have no balconies there.
      if (style < 2 && !loggias) for (const s of S) {
        const middle = s.len / 2;
        if (style === 0) {
          this.block(s, middle - 0.72, middle + 0.72, y0, y1 + 1, 0, 0.22, STEEL);
          for (const u of [middle - 0.9, middle + 0.9]) {
            this.block(s, u - 0.2, u + 0.2, y0, b.h - 0.38, 0, 0.6, SLAB);
            this.board(this.aqua, s, u - 0.07, u + 0.07, y1 - 7.5, b.h - 0.5, 0.62);
          }
        } else {
          this.block(s, middle - 0.27, middle + 0.27, y0, y1 + 1, 0, 0.53, STEEL);
          this.board(this.warm, s, middle - 0.06, middle + 0.06, y1 - 12, y1 + 0.88, 0.55);
        }
      }
      this.deck(r, y1);
      if (i !== SALAL) this.glowLine(r, y1 + 0.9, 0.03, i % 2 ? this.warm : this.aqua);
      if (style === 2 && t === 0) for (let k = 0; k < 5; k++) this.tree(garden, r.maxX - 1.4, r.minZ + 2 + ((r.maxZ - r.minZ - 4) * k) / 4, y1 + 0.14, garden.range(2.4, 3.5));
    });
    this.crown(tiers[tiers.length - 1]!.r, roof + 0.14, b.h, i === SALAL ? 1 : style, seed, tint);
  }

  /** A tower's top, from its roof at y to exactly `top`. */
  private crown(r: Rect, y: number, top: number, style: number, seed: number, tint: RGB): void {
    const p = inset(r, 3.4);
    const S = sides(p);
    const [cx, cz] = [(p.minX + p.maxX) / 2, (p.minZ + p.maxZ) / 2];
    if (style === 0) {
      // The white blades reach past the roof and fold back over the glass lantern.
      const landmark = top > 100;
      const lid = inset(r, landmark ? -0.83 : 1.95);
      S.forEach((s, k) => {
        this.wall('glass', s, 0, y, top - 0.38, landmark ? 4 : 2, hashInts(seed, k, 9), tint);
        const n = Math.round(s.len / 2);
        for (let f = 0; f <= n; f++) {
          const u = (s.len * f) / n;
          this.block(s, u - 0.1, u + 0.1, y, top - 0.38, 0, landmark ? 1.05 : 0.54, f % 3 ? SLAB : COPPER, false);
        }
        if (!landmark) this.block(s, s.len / 2 - 1.1, s.len / 2 + 1.1, top - 0.38, top, 1.45, 4.02, SLAB);
      });
      if (landmark) {
        boxC(this.plain, p.minX - 1.8, y + 5.95, p.minZ - 1.8, p.maxX + 1.8, y + 6.35, p.maxZ + 1.8, COPPER, true);
        this.glowLine(p, y + 6, 1.83, this.warm);
      }
      boxC(this.plain, lid.minX, top - 0.38, lid.minZ, lid.maxX, top, lid.maxZ, SLAB, true);
      this.glowLine(lid, top - 0.26, 0.03, this.aqua);
    } else if (style === 1) {
      // A wedge of glass rising to the east.
      const low = y + (top - y) * 0.35;
      const [u, v] = [Math.round(S[0].len / GLASS.panel) / GLASS.cols, 3 / GLASS.rows];
      for (const [z, out] of [[p.maxZ, 1], [p.minZ, -1]] as const) {
        face(this.glass, [p.minX, y, z], [p.maxX, y, z], [p.maxX, top, z], [p.minX, low, z], [0, 0, out], tint, [0, 0, u, 0, u, v, 0, v * 0.35]);
        const d = z + out * 0.45;
        face(this.plain, [p.minX, low, z], [p.maxX, top, z], [p.maxX, top, d], [p.minX, low, d], [-1, 2, 0], SLAB);
        face(this.plain, [p.minX, low, d], [p.maxX, top, d], [p.maxX, top - 0.48, d], [p.minX, low - 0.48, d], [0, 0, out], SLAB);
        face(this.plain, [p.minX, low - 0.48, z], [p.maxX, top - 0.48, z], [p.maxX, top - 0.48, d], [p.minX, low - 0.48, d], [1, -2, 0], COPPER);
      }
      this.wall('glass', S[1], 0, y, top, 3, seed, tint);
      this.wall('glass', S[3], 0, y, low, 1, seed, tint);
      face(this.plain, [p.minX, low, p.maxZ], [p.maxX, top, p.maxZ], [p.maxX, top, p.minZ], [p.minX, low, p.minZ], [-1, 2, 0], SLAB);
      for (const [s, h] of [[S[1], top], [S[3], low]] as const) {
        this.block(s, -0.45, s.len + 0.45, h - 0.48, h, 0, 0.58, SLAB);
        this.board(this.warm, s, -0.45, s.len + 0.45, h - 0.4, h - 0.2, 0.61);
        for (const u of [1, 2, s.len - 2, s.len - 1]) this.block(s, u - 0.14, u + 0.14, y, h - 0.48, 0, 0.47, COPPER, false);
      }
    } else if (style === 2) {
      // A penthouse under an open steel pergola.
      for (const s of S) this.wall('glass', s, 0, y, top - 2.6, 1, seed, tint);
      boxC(this.plain, p.minX - 0.4, top - 2.6, p.minZ - 0.4, p.maxX + 0.4, top - 2.3, p.maxZ + 0.4, SLAB, true);
      const q = inset(r, 1);
      for (const s of sides(q)) {
        this.block(s, 0, s.len, top - 0.4, top, -0.4, 0, SLAB);
        for (const u of [0, s.len / 2 - 0.2]) this.block(s, u, u + 0.4, y, top - 0.4, -0.4, 0, SLAB, false);
        for (const u of [0.9, 1.55, 2.2, 2.85]) this.block(s, u, u + 0.24, y, top - 0.4, -0.35, -0.04, COPPER, false);
      }
      for (let x = q.minX + 1.4; x < q.maxX - 0.8; x += 1.6) boxC(this.plain, x, top - 0.32, q.minZ + 0.4, x + 0.14, top - 0.08, q.maxZ - 0.4, STEEL, true);
      this.glowLine(q, top - 0.28, 0.03, this.warm);
    } else {
      // A glass drum with a mast.
      const [rad, lid, n] = [Math.min(p.maxX - p.minX, p.maxZ - p.minZ) / 2, y + (top - y) * 0.63, 24];
      const at = (k: number): P2 => [cx + Math.cos((k / n) * Math.PI * 2) * rad, cz + Math.sin((k / n) * Math.PI * 2) * rad];
      for (let k = 0; k < n; k++) {
        const [[ax, az], [bx, bz]] = [at(k + 1), at(k)];
        const [u0, u1] = [(n - k - 1) / GLASS.cols, (n - k) / GLASS.cols];
        this.glass.quad(ax, y, az, bx, y, bz, bx, lid, bz, ax, lid, az, [u0, 0, u1, 0, u1, 1 / GLASS.rows, u0, 1 / GLASS.rows], tint);
      }
      // The lid's underside, for its rim hangs over the glass: a cone too flat to see.
      prism(this.plain, cx, cz, rad, rad + 2.4, lid - 0.16, lid, n, COPPER, false);
      prism(this.plain, cx, cz, rad + 2.4, rad + 2.4, lid, lid + 0.46, n, SLAB);
      prism(this.plain, cx, cz, rad * 0.68, rad * 0.57, lid + 0.46, lid + 1.28, n, STEEL);
      prism(this.plain, cx, cz, 0.38, 0.09, lid + 1.28, top, 8, STEEL);
    }
  }

  /**
   * A heritage block or a tower's podium up to `top`: on its streets the shops that `plan` puts in each side's bays, a brick
   * back wall on its yard; over them the coat's own upper floors, and a cornice. `address` is what a lobby's board says.
   */
  private masonry(b: HarbourBuilding, top: number, coat: Coat, seed: number, address: string, plan: (k: number, n: number) => Bay[]): void {
    const { skin, wall } = coat;
    const trim = this.kit ? weathered(coat.trim, 0.45) : coat.trim;
    const wallTop = top - 1;
    const street = [0, 1, 2, 3].map((k) => onStreet(b, k));
    const coping: RGB = skin === 'brick' ? [MASON[0] * wall[0], MASON[1] * wall[1], MASON[2] * wall[2]] : wall;
    sides(b).forEach((s, k) => {
      const n = Math.max(5, Math.round((s.len - RECESS) / 4.6));
      const bay = (s.len - RECESS) / n;
      const pick = hashInts(seed, k, 0x5409);
      if (street[k] && this.kit) this.fronts(s, hashInts(seed, k), bay, plan(k, n), coat, address);
      else if (street[k]) this.shopfronts(s, k, bay, plan(k, n), [street[(k + 3) % 4]!, street[(k + 1) % 4]!], trim, address);
      else {
        this.wall('brick', s, 0.12, GROUND_Y, SHOP_H, 1, pick, skin === 'brick' ? wall : [0.86, 0.84, 0.86]);
        this.block(s, s.len * 0.3 - 0.55, s.len * 0.3 + 0.55, GROUND_Y, 2.35, -0.14, -0.06, STEEL, false);
        this.board(this.warm, s, s.len * 0.3 - 0.2, s.len * 0.3 + 0.2, 2.56, 2.66, -0.08);
      }
      this.course(s, SHOP_H - 0.1, SHOP_H + 0.1, 0.35, trim);
      this.upper(s, coat, wallTop, seed, pick, n, bay);
      this.course(s, wallTop, wallTop + 0.3, 0.4, trim);
      this.block(s, 0.1, s.len - 0.1, wallTop + 0.3, top - 0.14, -0.4, -0.1, coping, false);
      if (this.kit && skin === 'brick') this.masonryBar(s, 0.1, s.len - 0.1, wallTop + 0.3, top - 0.14, -0.3, -0.085, wall);
      this.course(s, top - 0.14, top, 0.46, trim);
    });
    // Behind the shops' rooms, whose pictures cast no shadow: without it the sun would shine through the ground floor.
    const core = inset(b, RECESS + ROOM + 0.05);
    boxC(this.plain, core.minX, GROUND_Y, core.minZ, core.maxX, SHOP_H - 0.2, core.maxZ, DARK);
    const roof = inset(b, 0.3);
    this.plain.flat(roof.minX, roof.minZ, roof.maxX, roof.maxZ, top - PARAPET, { kind: 'unit' }, ROOF);
  }

  /** A street side of a masonry building at the pavement: its shops between their piers, and all that names and shelters them. */
  private shopfronts(s: Side, k: number, bay: number, bays: readonly Bay[], open: readonly [boolean, boolean], trim: RGB, address: string): void {
    const [n, u0] = [bays.length, RECESS / 2];
    this.front({ s, u0, bay, bays, glass: -RECESS, top: 4, open, odd: k % 2 === 1, street: true });
    for (let j = 0; j <= n; j++) {
      const [u, half] = [u0 + bay * j, j === 0 || j === n ? RECESS / 2 : 0.2];
      const [left, right] = [bays[Math.max(0, j - 1)]!.shop, bays[Math.min(n - 1, j)]!.shop];
      const paint = left === right ? this.coat(SHOPS[left].paint) : trim;
      // The intermediate uprights meet the window surrounds, name board and pavement.
      if (j && j < n) this.bar(s, u - half, u + half, GROUND_Y, 4, -RECESS, -0.02, paint);
      else this.block(s, u - half, u + half, GROUND_Y, 4, -RECESS, -0.02, paint, false);
      this.block(s, u - half, u + half, GROUND_Y, 0.55, -0.1, 0, trim, false);
    }
    for (const [j0, j1] of runs(bays)) {
      const id = bays[j0]!.shop;
      const L = SHOPS[id];
      const [a, b] = [j0 ? u0 + bay * j0 : 0.08, j1 < n ? u0 + bay * j1 : s.len - 0.08];
      this.block(s, a, b, 4, SHOP_H, -RECESS, -0.08, this.coat(L.paint));
      // Orca House keeps the right-hand bay of the lobby beside the panorama lift.
      const lift = id === 'lobby' && address === ADDRESSES[ORCA];
      const plaque = id === 'lobby' ? this.plaques.get(address) : undefined;
      const mid = lift ? b - bay / 2 : (a + b) / 2;
      const half = Math.min(lift ? bay / 2 - 0.22 : (b - a) / 2 - 0.4, plaque ? 1.7 : 3.4);
      const high = (half * 2 * 96) / (plaque ? 512 : 1024);
      this.block(s, mid - half - 0.05, mid + half + 0.05, 4.37 - high / 2 - 0.035, 4.37 + high / 2 + 0.035, -0.08, -0.035, lin(L.accent));
      if (plaque) this.panel(this.painted, s, mid - half, mid + half, 4.37 - high / 2, 4.37 + high / 2, -0.01, on(plaque));
      else this.board(this.nameBoard(id, bays[j0]!.sign ?? (L.name || address)), s, mid - half, mid + half, 4.37 - high / 2, 4.37 + high / 2, -0.01);
      if (L.cover === 'awning') for (let j = j0; j < j1; j++) this.awning(id, s, u0 + bay * j + 0.24, u0 + bay * (j + 1) - 0.24);
      if (L.cover === 'canopy' && !lift) {
        // Over the whole of a short front; over the door and the bays beside it on a long one.
        const door = bays.findIndex((q, j) => j >= j0 && q.door);
        const [c0, c1] = j1 - j0 > 3 ? [door - 1, door + 2] : [j0, j1];
        this.canopy(id, s, u0 + bay * c0 + 0.24, u0 + bay * c1 - 0.24);
      }
    }
    // A sign towards either end of the wall, clear of the name boards: a bay in, or by the corner over a short front.
    for (const end of [false, true]) {
      const id = bays[end ? n - 1 : 0]!.shop;
      const inward = bays.filter((q) => q.shop === id).length > 3 ? u0 + bay : 0.75;
      const u = end ? s.len - inward : inward;
      if (id === 'hotel') this.blade(s, u);
      else this.hang(id, s, u, 4.15, HUNG, 0.3);
    }
  }

  /**
   * The same side in the street kit's joinery: each tenant's stretch cut into fronts of a real shop's width between piers of
   * the building's own stuff, its name over the middle one and other trades to either side of it.
   */
  private fronts(s: Side, seed: number, bay: number, bays: readonly Bay[], coat: Coat, address: string): void {
    const [n, u0] = [bays.length, RECESS / 2];
    for (const [j0, j1] of runs(bays)) {
      const id = bays[j0]!.shop;
      const L = SHOPS[id];
      const [a, e] = [j0 ? u0 + bay * j0 : 0.5, j1 < n ? u0 + bay * j1 : s.len - 0.5];
      const units = Math.max(1, Math.round((e - a) / 6.6));
      const w = (e - a) / units;
      this.pier(s, j0 ? a - 0.24 : 0, j0 ? a + 0.24 : 0.5, coat);
      if (j1 === n) this.pier(s, e, s.len, coat);
      if (!this.software) this.level(this.spill, s, a, e, CURB_H + 0.006, 4, FRONT_AT + 0.06, on(finishRegion('spill')), true, scaleRgb(lin(L.light), 0.4));
      for (let q = 0; q < units; q++) {
        if (q) this.pier(s, a + w * q - 0.24, a + w * q + 0.24, coat);
        const [l, r] = [a + w * q + (q || j0 ? 0.24 : 0), a + w * (q + 1) - (q < units - 1 || j1 < n ? 0.24 : 0)];
        const own = q === units >> 1;
        this.front1(s, l, r, hashInts(seed, j0, q), id, own ? (bays[j0]!.sign ?? (L.name || address)) : null, address);
      }
    }
    for (const end of [false, true]) {
      const id = bays[end ? n - 1 : 0]!.shop;
      const u = end ? s.len - 0.25 : 0.25;
      if (id === 'hotel') this.blade(s, u);
      else if (end || bays[n - 1]!.shop !== id) this.hang(id, s, u, 3.55, 0.92, 0.2);
    }
  }

  /** One front of the street kit from l to r of a wall. `name`: what its owner has on the board, or null for a shop under a sign of its own. */
  private front1(s: Side, l: number, r: number, seed: number, id: ShopId, name: string | null, address: string, y1 = SHOP_H - 0.1, at = FRONT_AT): void {
    const kit = this.kit!;
    const [[ax, az], [bx, bz]] = [s.at(l, at), s.at(r, at)];
    const f = { ax, az, bx, bz, y0: CURB_H, y1, gap: 1, seed };
    const L = SHOPS[id];
    const wide = r - l;
    if (id === 'lobby') {
      kit.shops.lobby(f, name === null ? null : wide / 2, 0, seed);
      if (name !== null) this.canopy(id, s, l + wide / 2 - 1.8, l + wide / 2 + 1.8);
    } else {
      const awning = L.cover !== 'none' && seed % 5 > 0;
      kit.shop(f, name === null ? null : id, seed, 0, awning);
      if (awning) {
        const [[px, pz], [qx, qz]] = [s.at(l, at), s.at(r, at + 1.3)];
        this.overhangs.add(px, pz, qx, qz, 2.6, this.frame);
      }
    }
    if (name === null) return;
    const plaque = id === 'lobby' ? this.plaques.get(address) : undefined;
    const half = Math.min(wide / 2 - 0.35, plaque ? 1.5 : 2.7);
    const high = (half * 2 * 96) / (plaque ? 512 : 1024);
    const [mid, y] = [(l + r) / 2, y1 - (id === 'lobby' ? 0.36 : 0.62)];
    const d = at + 0.215;
    this.block(s, mid - half - 0.04, mid + half + 0.04, y - high / 2 - 0.03, y + high / 2 + 0.03, at, d, weathered(lin(L.accent), 0.4));
    if (plaque) this.panel(this.painted, s, mid - half, mid + half, y - high / 2, y + high / 2, d + 0.012, on(plaque));
    else this.board(this.nameBoard(id, name), s, mid - half, mid + half, y - high / 2, y + high / 2, d + 0.012);
  }

  /** A pier between two fronts, in the wall's own brick or stone; cased in metal under a podium of panels or slats. */
  private pier(s: Side, a: number, b: number, { skin, wall, trim }: Coat): void {
    const [lo, hi, out, back] = [GROUND_Y, SHOP_H - 0.1, -0.03, -1];
    if (skin === 'seam' || skin === 'slats') return this.bar(s, a, b, lo, hi, back, out, weathered(trim));
    this.masonryBar(s, a, b, lo, hi, back, out, skin === 'brick' ? wall : null);
    this.block(s, a - 0.02, b + 0.02, lo, 0.62, out, out + 0.05, lin('#6f6a62'), false);
  }

  /** An upright bar as `bar`, in the scanned brick nearest to `tint`, or in limestone. */
  private masonryBar(s: Side, a: number, b: number, lo: number, hi: number, back: number, out: number, tint: RGB | null): void {
    const { kind, color } = tint ? brickOf(tint) : { kind: 'lime' as const, color: [1, 1, 1] as RGB };
    const kit = this.kit!;
    kit.blank(kind, s.at(a, out), s.at(b, out), lo, hi, color, a);
    kit.blank(kind, s.at(a, back), s.at(a, out), lo, hi, color);
    kit.blank(kind, s.at(b, out), s.at(b, back), lo, hi, color);
  }

  /** A masonry building's walls over its shops, from SHOP_H to `y1`. */
  private upper(s: Side, { skin, wall, trim: paint, tint }: Coat, y1: number, seed: number, pick: number, n: number, bay: number): void {
    const y0 = SHOP_H;
    const trim = this.kit ? weathered(paint, 0.45) : paint;
    if (skin === 'brick') {
      const clay: RGB = [MASON[0] * wall[0], MASON[1] * wall[1], MASON[2] * wall[2]];
      const floors = Math.max(1, Math.round((y1 - y0) / 3.6));
      this.wall('brick', s, 0.12, y0, y1, floors, pick, wall);
      for (let f = 1; f < floors; f++) {
        const y = y0 + ((y1 - y0) * f) / floors;
        this.block(s, 0.05, s.len - 0.05, y - 0.08, y + 0.08, -0.14, -0.05, trim);
      }
      const bays = Math.max(1, Math.round(s.len / BRICK.bay));
      if (seed & 16) for (let j = 0; j <= bays; j += 2) {
        const u = Math.max(0.3, Math.min(s.len - 0.3, (s.len * j) / bays));
        if (this.kit) this.masonryBar(s, u - 0.27, u + 0.27, y0, y1, -0.14, -0.03, wall);
        else this.bar(s, u - 0.27, u + 0.27, y0, y1, -0.14, -0.03, clay);
      }
      const corbels = Math.round(s.len / 1.7);
      for (let j = 0; j <= corbels; j++) {
        const u = 0.25 + ((s.len - 0.5) * j) / corbels;
        // Only the underside and three outer faces of each corbel are exposed.
        this.bar(s, u - 0.1, u + 0.1, y1 - 0.28, y1, -0.14, -0.02, trim);
        this.level(this.plain, s, u - 0.1, u + 0.1, y1 - 0.28, -0.02, -0.14, UNIT, false, trim);
      }
      return;
    }
    if (this.kit && skin === 'stone') {
      this.kit.wall('lime', s.at(0.1, -0.1), s.at(s.len - 0.1, -0.1), y0, y1, pick, [1, 1, 1], 1);
      return;
    }
    // The rest stand before a floor of glass, 0.3 m behind the wall's plane.
    this.wall('glass', s, 0.3, y0, y1, 1, pick, tint);
    const [lo, hi] = [y0 + 0.1, y1];
    if (skin === 'stone') {
      this.block(s, 0.1, s.len - 0.1, lo, lo + 0.65, -0.3, -0.1, wall);
      this.block(s, 0.1, s.len - 0.1, hi - 0.45, hi, -0.3, -0.1, wall);
      for (let j = 0; j <= n; j++) {
        const u = RECESS / 2 + bay * j;
        this.bar(s, Math.max(0.04, u - 0.42), Math.min(s.len - 0.04, u + 0.42), lo, hi, -0.3, -0.04, scaleRgb(wall, j % 2 ? 0.94 : 1));
      }
      return;
    }
    for (const u of [0.1, s.len - 0.4]) this.bar(s, u, u + 0.3, lo, hi, -0.3, -0.1, trim);
    if (skin === 'seam') {
      const [v0, v1] = this.seams;
      this.block(s, 0.12, s.len - 0.12, lo, lo + 0.6, -0.3, -0.12, trim);
      for (let j = 0; j < n; j++) {
        // Half of each bay in metal, on alternate sides of it.
        const a = RECESS / 2 + bay * (j + (j % 2 ? 0.42 : 0.06));
        const b = a + bay * 0.5;
        this.panel(this.painted, s, a, b, lo, hi, -0.06, [a / 8, v0, b / 8, v0, b / 8, v1, a / 8, v1], wall);
        this.cross(this.plain, s, a, -0.3, -0.06, lo, hi, UNIT, trim);
        this.cross(this.plain, s, b, -0.06, -0.3, lo, hi, UNIT, trim);
      }
    } else {
      for (const y of [lo + 0.15, hi - 0.35]) this.block(s, 0.12, s.len - 0.12, y, y + 0.12, -0.28, -0.16, trim);
      // Cedar slats, let go here and there for a clear window.
      for (let u = 0.55, q = pick % 13; u < s.len - 0.6; u += 0.42, q++) if (q % 13 < 9) this.bar(s, u, u + 0.12, lo, hi, -0.24, -0.05, q % 3 ? wall : scaleRgb(wall, 0.8));
    }
  }

  /** A heritage block; the taller ones carry a water tank, whose peak is the building's height. */
  heritage(b: HarbourBuilding, i: number): void {
    const seed = hashInts(i, 0x6b1c, Math.round(b.minX), Math.round(b.minZ));
    const tank = b.h > 15;
    const top = tank ? b.h - 3.6 : b.h;
    const y = top - PARAPET;
    const display = b.trade ?? DISPLAYS[b.name];
    const id = display ?? (Object.keys(SHOPS) as ShopId[]).find((q) => SHOPS[q].name.toUpperCase() === b.name.toUpperCase()) ?? 'books';
    const coat = b.trade ? INLET_BRICK[b.trade] : COATS[id] ?? brick([1, 1, 1], '#d9cdb4');
    this.masonry(b, top, coat, seed, b.name, (_, n) => Array.from({ length: n }, (_, j): Bay => ({
      shop: id, door: j === n >> 1, sign: display ? b.name.toUpperCase() : undefined,
    })));
    const [cx, cz, w] = [(b.minX + b.maxX) / 2, (b.minZ + b.maxZ) / 2, b.maxX - b.minX];
    for (const f of [-0.28, 0, 0.28]) {
      const x = cx + w * f;
      boxC(this.plain, x - 1.1, y, cz - 2.2, x + 1.1, y + 0.45, cz + 2.2, STEEL);
      this.painted.flat(x - 0.95, cz - 2.05, x + 0.95, cz + 2.05, y + 0.51, { kind: 'unit' });
      this.lastFlat(this.warm);
    }
    if (!tank) return;
    const [x, z, wood] = [b.minX + w * 0.24, b.minZ + 3.6, lin('#7a5b41')];
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) boxC(this.plain, x + sx - 0.09, y, z + sz - 0.09, x + sx + 0.09, y + 1.3, z + sz + 0.09, STEEL);
    boxC(this.plain, x - 1.5, y + 1.2, z - 1.5, x + 1.5, y + 1.35, z + 1.5, STEEL, true);
    prism(this.plain, x, z, 1.45, 1.38, y + 1.35, b.h - 0.8, 14, wood, false);
    for (const f of [0.2, 0.5, 0.8]) prism(this.plain, x, z, 1.48, 1.48, y + 1.35 + (b.h - y - 2.15) * f, y + 1.42 + (b.h - y - 2.15) * f, 14, STEEL, false);
    prism(this.plain, x, z, 1.6, 0, b.h - 0.8, b.h, 14, scaleRgb(STEEL, 0.8));
  }

  /** The flat quads mapped onto a whole texture that a band should cover instead, by their first vertex (finish). */
  private readonly banded: Array<{ from: number; v: Band }> = [];
  private lastFlat(v: Band): void {
    this.banded.push({ from: this.painted.vertexCount - 4, v });
  }

  /** The market: a long red hall under a glazed clerestory, a canopy on posts all round it, its name over the south front. */
  market(b: HarbourBuilding): void {
    const [red, cream, dark, metal] = [lin('#8e2f27'), lin('#efe6d0'), lin('#1c3436'), [0.3, 0.52, 0.49] as RGB];
    // One line of words across two bands, for letters twice as sharp.
    const [left, right] = [0, 1].map((half) => this.atlas.band(232, (ctx) => {
      const glow = onGlow(ctx);
      ctx.fillStyle = glow ? '#000' : '#17373a';
      ctx.fillRect(0, 0, 1024, 232);
      ctx.globalAlpha = glow ? 0.55 : 1;
      ctx.translate(-1024 * half, 0);
      ctx.strokeStyle = '#e2483a';
      ctx.lineWidth = 9;
      ctx.strokeRect(16, 16, 2016, 200);
      ctx.fillStyle = '#ffe3a0';
      for (let x = 40; x < 2030; x += 36) for (const y of [32, 200]) ctx.fillRect(x - 4, y - 4, 8, 8);
      ctx.fillStyle = '#fff0cf';
      letter(ctx, 'CEDAR PUBLIC MARKET', 1024, 120, 142, 1880, DISPLAY);
    }, true)) as [Band, Band];
    const name = (s: Side, wide: number, y: number, d: number) => {
      const high = (wide * 232) / 2048;
      this.board(left, s, (s.len - wide) / 2, s.len / 2, y, y + high, d);
      this.board(right, s, s.len / 2, (s.len + wide) / 2, y, y + high, d);
    };
    const E = 1.18;
    const hall = inset(b, 1.2);
    const S = sides(hall);
    const slope = (p: readonly [V, V, V, V], toward: V, run: number) => {
      const [v0, v1] = this.seams;
      face(this.painted, ...p, toward, metal, [0, v0, run / 8, v0, run / 8, v1, 0, v1]);
    };
    S.forEach((s, k) => {
      const n = Math.max(3, Math.round(s.len / 4.4));
      // A row of independent counters either side of the entrance, in the same order as the street stalls.
      const counters: ShopId[] = ['plants', 'salt', 'bakery', 'market', 'market', 'nori', 'coffee', 'gelato'];
      const bays = Array.from({ length: n }, (_, j): Bay => ({ shop: counters[j % counters.length]!, door: j === n >> 1 }));
      if (this.kit) bays.forEach(({ shop }, j) => {
        const w = s.len / n;
        this.front1(s, w * j + 0.16, w * (j + 1) - 0.16, hashInts(k, j, 0x3a7), shop, SHOPS[shop].name, b.name, 4.1, 0);
      });
      else this.front({ s, u0: 0, bay: s.len / n, bays, glass: 0, top: 4.1, open: [true, true], odd: k % 2 === 1, street: onStreet(b, k) });
      for (let j = 0; j < n; j++) {
        const [u0, u1] = [(s.len * j) / n, (s.len * (j + 1)) / n];
        this.block(s, u0 - 0.16, u0 + 0.16, GROUND_Y, 4.1, 0, 0.12, cream, false);
        this.block(s, u0 - 0.13, u0 + 0.13, GROUND_Y, 4.15, 0.88, 1.12, cream, false);
        // The market's own sign under the canopy, by either end; crates of fruit and greens, clear of the door.
        if (j === 1 || j === n - 2) this.hang('market', s, (u0 + u1) / 2, 3.05, 0.9, 0.1);
        if (j === n >> 1 || bays[j]!.shop !== 'market') continue;
        this.block(s, u0 + 0.7, u1 - 0.7, 0.45, 0.6, 0.18, 0.84, lin('#8a6a48'));
        for (let c = 0; c < 4; c++) {
          const u = u0 + 0.75 + ((u1 - u0 - 1.5) * c) / 4;
          this.block(s, u, u + 0.6, 0.6, 0.8, 0.24, 0.8, lin(['#d9722a', '#b8292f', '#6f9a36', '#e3b93a', '#7a3d6b'][(c + j) % 5]!), false);
        }
      }
      this.panel(this.plain, s, 0, s.len, 4.1, 6.2, 0, [0, 0, 1, 0, 1, 1, 0, 1], red);
      this.board(this.warm, s, 0.4, s.len - 0.4, 4.16, 4.3, 0.05);
      const [[ax, az], [bx, bz], [cx, cz], [dx, dz]] = [s.at(-E, E), s.at(s.len + E, E), s.at(s.len, 0), s.at(0, 0)];
      const out = s.at(0, 1);
      slope([[ax, 4.36, az], [bx, 4.36, bz], [cx, 5.4, cz], [dx, 5.4, dz]], [out[0] - dx, 1, out[1] - dz], s.len);
      this.plain.quad(bx, 4.32, bz, ax, 4.32, az, dx, 5.36, dz, cx, 5.36, cz, [0, 0, 1, 0, 1, 1, 0, 1], cream);
      this.block(s, -E, s.len + E, 4.12, 4.36, E - 0.16, E, cream);
    });
    const core = inset(hall, ROOM + 0.05);
    boxC(this.plain, core.minX, GROUND_Y, core.minZ, core.maxX, 4.1, core.maxZ, DARK);
    // The roof: low slopes up to the clerestory, its long glass walls, and the gable over it.
    const { minX, maxX, minZ, maxZ } = hall;
    const cz = (minZ + maxZ) / 2;
    const cx = (minX + maxX) / 2;
    const C: Rect = { minX, maxX, minZ: cz - 7, maxZ: cz + 7 };
    const G = sides(C);
    for (const [z, c, out] of [[maxZ, C.maxZ, 1], [minZ, C.minZ, -1]] as const) {
      slope([[minX, 6.2, z], [maxX, 6.2, z], [maxX, 8.4, c], [minX, 8.4, c]], [0, 1, out], maxX - minX);
      slope([[minX - 0.5, 10.1, c + out * 0.5], [maxX + 0.5, 10.1, c + out * 0.5], [maxX + 0.5, 12, cz], [minX - 0.5, 12, cz]], [0, 1, out], maxX - minX);
      face(this.plain, [minX - 0.5, 10.04, c + out * 0.5], [maxX + 0.5, 10.04, c + out * 0.5], [maxX + 0.5, 11.94, cz], [minX - 0.5, 11.94, cz], [0, -1, 0], cream);
      this.wall('glass', out > 0 ? G[0] : G[2], 0, 8.4, 10.24, 1, 5, [0.75, 0.92, 0.9]);
    }
    for (const [x, out] of [[minX, -1], [maxX, 1]] as const) {
      face(this.plain, [x, 6.2, minZ], [x, 6.2, maxZ], [x, 8.4, C.maxZ], [x, 8.4, C.minZ], [out, 0, 0], red);
      face(this.plain, [x, 8.4, C.minZ], [x, 8.4, C.maxZ], [x, 10.24, C.maxZ], [x, 10.24, C.minZ], [out, 0, 0], red);
      tri(this.plain, [x, 10.24, C.minZ], [x, 10.24, C.maxZ], [x, 11.94, cz], [out, 0, 0], cream);
    }
    prism(this.plain, cx, cz, 1.6, 1.6, 11, 12.1, 8, cream, false);
    prism(this.plain, cx, cz, 2.1, 0, 12.1, b.h, 8, metal);
    const wide = Math.min(30, S[0].len - 8);
    const high = (wide * 232) / 2048;
    const [u0, u1] = [(S[0].len - wide) / 2 - 0.25, (S[0].len + wide) / 2 + 0.25];
    this.block(S[0], u0, u1, 6.15, 6.65 + high, 0.25, 0.6, dark);
    for (let k = 0; k <= 6; k++) this.block(S[0], u0 + ((u1 - u0 - 0.2) * k) / 6, u0 + ((u1 - u0 - 0.2) * k) / 6 + 0.2, 4.9, 6.15, 0.32, 0.52, STEEL);
    name(S[0], wide, 6.4, 0.65);
    for (const s of [S[1], S[3]]) name(s, 14, 6.45, 0.06);
  }

  finish(view: CountryView) {
    const { nightU, materials, kitTextures } = view.city;
    const walls = (t: Record<Layer, THREE.CanvasTexture>, name: string, metalness: number, normalMap: THREE.Texture | null) => {
      const mat = new THREE.MeshStandardMaterial({ name, map: t.map, emissiveMap: t.glow, roughnessMap: t.rough, normalMap, emissive: 0xffffff, emissiveIntensity: 0, vertexColors: true, roughness: 1, metalness });
      // Fewer rooms are up late, as in the city's windows (nightU.occupancy, 0.6 at its height).
      mat.onBeforeCompile = (shader) => {
        shader.uniforms.uHarbourOcc = nightU.occupancy;
        shader.fragmentShader = shader.fragmentShader
          .replace('#include <common>', '#include <common>\nuniform float uHarbourOcc;')
          .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance *= mix(0.3, 1.0, smoothstep(0.0, 0.6, uHarbourOcc));');
      };
      mat.customProgramCacheKey = () => 'gta7-harbour-walls';
      materials.facadeWalls.push(mat);
      return mat;
    };
    // Both shores use the same pane, masonry and shop sheets. Each shore
    // has its own batches and reflection survey, and its own sign lettering.
    const glass = harbourGlass(walls(glassSheet(), 'harbour-glass', 0.1, tiltMap()), nightU, view.city.buildingU);
    const brick = walls(brickSheet(), 'harbour-brick', 0, null);
    if (this.glass.vertexCount) view.add(harbourFaces(this.glass.build(), this.buildings), glass, { shadow: true, name: 'harbour-glass', originZ: BLOCK_EDGE });
    if (this.brick.vertexCount) view.add(this.brick.build(), brick, { shadow: true, name: 'harbour-brick', originZ: BLOCK_EDGE });

    this.kit?.finish(view, 'harbour');
    const [plain, painted] = [this.plain.build(), this.painted.build()];
    const white = plain.getAttribute('uv') as THREE.BufferAttribute;
    for (let i = 0; i < white.count; i++) white.setXY(i, 0.5, (this.blank[0] + this.blank[1]) / 2);
    const uv = painted.getAttribute('uv') as THREE.BufferAttribute;
    for (const { from, v } of this.banded) for (let i = from; i < from + 4; i++) uv.setY(i, uv.getY(i) > 0.5 ? v[1] : v[0]);
    const [map, emissiveMap] = [this.atlas.texture(), this.atlas.texture(true)];
    // The market's metal roofs run on along u; every band spans the atlas.
    map.wrapS = emissiveMap.wrapS = THREE.RepeatWrapping;
    const trim = new THREE.MeshStandardMaterial({ name: 'harbour-trim', map, emissiveMap, emissive: 0xffffff, emissiveIntensity: 0.35, vertexColors: true, roughness: 0.72 });
    if (this.kit) withGrime(trim, 'grime');
    materials.signs.push(trim);
    kitTextures.push(map);
    view.add(mergeGeometries([plain, painted], false)!, trim, { shadow: true, name: 'harbour-trim', originZ: BLOCK_EDGE });
    plain.dispose();
    painted.dispose();
    return { glass, brick, shops: this.finishShops(view) };
  }

  /** The shops' rooms, goods and hanging signs, which light with the city's windows; the panes before them and their light outside. */
  private finishShops(view: CountryView) {
    if (!this.shop.vertexCount) return;
    const { nightU, materials } = view.city;
    const map = shopSheet(this.software);
    // (White, at the walls' full 1.4, stays under the bloom's threshold: the lamps glow, the pictures keep their colours.)
    const rooms = new THREE.MeshStandardMaterial({ name: 'harbour-shops', map, emissiveMap: map, emissive: new THREE.Color(1.7, 1.55, 1.35), emissiveIntensity: 0, alphaTest: 0.5, roughness: 0.7 });
    materials.facadeWalls.push(rooms);
    view.add(this.shop.build(), rooms, { name: 'harbour-shops', originZ: BLOCK_EDGE });
    if (this.software) return { rooms, sheen: null, light: null };
    const sheen = new THREE.MeshStandardMaterial({ name: 'harbour-panes', map, transparent: true, depthWrite: false, roughness: 0.06 });
    view.add(this.panes.build(), sheen, { name: 'harbour-panes', receive: false, originZ: BLOCK_EDGE });
    // Unlit, for the light on the pavement is the window's own; by day it fades to nothing.
    const light = new THREE.MeshBasicMaterial({
      name: 'harbour-spill', map, vertexColors: true, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, fog: false,
      polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4,
    });
    light.onBeforeRender = () => {
      light.opacity = nightU.night.value;
    };
    if (this.spill.vertexCount) view.add(this.spill.build(), light, { name: 'harbour-spill', receive: false, originZ: BLOCK_EDGE });
    return { rooms, sheen, light };
  }
}

/** Builds Cedar Harbour's towers, heritage blocks and market: six materials (four on software), each drawn once per county cell. */
export function buildHarbourTowers(view: CountryView, buildings: readonly HarbourBuilding[]) {
  if (buildings.length === 0) return;
  const kit = new HarbourKit(view.city.overhangs, view.city.software, buildings, StreetKit.of(view));
  let [towers, blocks] = [0, 0];
  for (const b of buildings) {
    kit.place(b, b.kind === 'glass' ? towers++ : b.kind === 'brick' ? blocks++ : 0);
  }
  return kit.finish(view);
}
