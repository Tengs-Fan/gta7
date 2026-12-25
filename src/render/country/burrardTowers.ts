// Cedar Harbour's buildings (world/country/harbour.ts): glass towers with white slab edges and balconies on brick podiums,
// the heritage brick blocks with their shops, and the public market on the water. Everything stands inside its footprint,
// from GROUND_Y to the building's own height: tower bodies are set back for their balconies, shop fronts for their awnings.
// Three materials in all: the glass and the brick, whose windows light up with the city's (CityMaterials.facadeWalls), and
// an atlas of signs, shop fronts and a white band for the vertex-coloured trim, lit with the city's signs.

import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { Rng } from '../../core/rng';
import type { HarbourBuilding } from '../../world/country/harbour';
import { hashInts, type Rect } from '../../world/layout';
import { prism } from '../city/rooftops';
import { GeoBuilder, scaleRgb, type RGB } from '../geo';
import { canvas, toTexture } from '../textures/misc';
import type { CountryView } from './index';
import { Atlas, boxC, face, tri, type V } from './parts';

const GROUND_Y = 0.04;
/** The shop level's height, how deep its fronts stand behind the piers, and the top of a tower's podium. */
const SHOP_H = 4.8;
const RECESS = 0.8;
const PODIUM_TOP = 9.4;
/** How far a parapet stands over its roof, and how far a tower's body stands behind its footprint (its balconies' depth). */
const PARAPET = 0.9;
const SETBACK = 1.5;
/** The glass sheet: panels by floors, a panel's width (m), and the v range of a floor's spandrel, which the balconies' glass takes. */
const GLASS = { cols: 16, rows: 16, panel: 1.6, rail: [0.1 / 16, 0.25 / 16] } as const;
/** The brick sheet: bays by floors, and a bay's width (m). */
const BRICK = { cols: 8, rows: 4, bay: 3 } as const;
/** The room each kind of crown takes under a tower's top: lantern, wedge, pergola, drum. */
const CROWN = [7, 9, 6.5, 8] as const;
/** What stands over the podium of a tower that has no name of its own. */
const ADDRESSES = ['THE ARBUTUS', 'TIDEWATER', 'ORCA HOUSE', 'SEAGLASS', 'RAINCOAST', 'THE HEMLOCK', 'INLET PLACE', 'NORTHLIGHT', 'ONE CEDAR', 'THE HERON', 'DRIFTWOOD', 'SALAL COURT'] as const;
const DISPLAY = 'Anton, Impact, "Arial Black", sans-serif';
const SERIF = 'Georgia, "Times New Roman", serif';

type P2 = readonly [number, number];
type Band = [number, number];

/** A CSS colour as linear RGB, as vertex colours are. */
const lin = (css: string): RGB => {
  const c = new THREE.Color(css);
  return [c.r, c.g, c.b];
};
const inset = (r: Rect, d: number): Rect => ({ minX: r.minX + d, minZ: r.minZ + d, maxX: r.maxX - d, maxZ: r.maxZ - d });

const TINTS: readonly RGB[] = [[0.28, 0.82, 0.84], [0.24, 0.5, 0.88], [0.38, 0.82, 0.7], [0.5, 0.8, 1], [0.18, 0.5, 0.6]];
const SLAB = lin('#e9ebe6');
const ROOF = lin('#8b8d89');
const STEEL = lin('#59646a');
const LEAF = lin('#4d7040');
const MASON = lin('#8d4a38');
/** A brick block's looks: the wall's tint, its stone, the shop fronts' paint, the awnings' cloth and their letters. */
const LOOKS: ReadonlyArray<{ wall: RGB; trim: RGB; paint: string; cloth: string; ink: string; font: string }> = [
  { wall: [1, 1, 1], trim: lin('#d9cdb4'), paint: '#1f3b35', cloth: '#1d5a4e', ink: '#f5ead0', font: SERIF },
  { wall: [0.8, 0.72, 0.72], trim: lin('#b9b2a4'), paint: '#22262c', cloth: '#a12b2b', ink: '#fff3dc', font: DISPLAY },
  { wall: [1.2, 1.02, 0.86], trim: lin('#e6dcc6'), paint: '#5a1f22', cloth: '#243f66', ink: '#f3e6c4', font: SERIF },
  { wall: [1.05, 0.88, 0.8], trim: lin('#cfc3a8'), paint: '#2a4259', cloth: '#c98a24', ink: '#2a1a10', font: DISPLAY },
];

/** A wall of a rectangle: `at(u, d)` is u m along it, left to right seen from outside, and d m out of its plane. */
interface Side { readonly len: number; readonly at: (u: number, d: number) => P2 }

/** South, east, north, west: round the rectangle with its outside on the right hand. */
function sides(r: Rect): readonly [Side, Side, Side, Side] {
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
      let [left, lit, blind] = [0, '#000', 0];
      for (let c = 0; c < GLASS.cols; c++) {
        if (left-- <= 0) {
          left = rng.int(0, 2);
          lit = rng.chance(0.42) ? rng.pick(['#e8b56c', '#f0cd94', '#d99a52', '#b9cfe0', '#4a6690']) : '#04070a';
          blind = rng.chance(0.3) ? rng.int(16, 60) : 0;
        }
        const [x, y] = [c * 64, r * 128];
        fill(x, y, 64, 94, `hsl(${rng.int(184, 202)},${rng.int(22, 38)}%,${rng.int(50, 74)}%)`, rng.range(0.08, 0.2), lit);
        if (blind) fill(x, y, 64, blind, '#dfe3dc', 0.4, lit);
        if (layer !== 'rough') {
          // By day the sky's sheen in the upper pane; by night the room falls dark below its lamps.
          ctx.fillStyle = layer === 'map' ? 'rgba(255,255,255,0.13)' : 'rgba(0,0,0,0.45)';
          ctx.fillRect(x, layer === 'map' ? y : y + 56, 64, 38);
        }
        fill(x, y + 94, 64, 24, `hsl(194,24%,${rng.int(42, 50)}%)`, 0.24);
        fill(x, y + 118, 64, 10, '#dce1df', 0.7);
        fill(x, y, 4, 118, '#e6ecea', 0.45);
        fill(x, y + 90, 64, 4, '#e6ecea', 0.45);
        if (c % 4 === 2) fill(x, y + 32, 64, 3, '#e6ecea', 0.45);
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

/** `text` centred at (x, y) in the largest size up to `px` that fits `width`. */
function letter(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, px: number, width: number, font: string): void {
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  let size = px;
  do ctx.font = `700 ${size}px ${font}`; while (ctx.measureText(text).width > width && (size -= 2) > 12);
  ctx.fillText(text, x, y);
}

/** Whether a band is being painted on the atlas's glow, a quarter the width of its colours. */
const onGlow = (ctx: CanvasRenderingContext2D): boolean => ctx.canvas.width < 1024;

/** Four shop fronts side by side: the door's, then a cafe, a grocer and a bookshop, lit from within after dark. */
function shopBand(atlas: Atlas): Band {
  return atlas.band(208, (ctx) => {
    const glow = onGlow(ctx);
    const rng = new Rng(2207);
    const rect = (x: number, y: number, w: number, h: number, c: string, g: string) => {
      ctx.fillStyle = glow ? g : c;
      ctx.fillRect(x, y, w, h);
    };
    rect(0, 0, 1024, 208, '#26302f', '#000');
    for (let t = 0; t < 4; t++) {
      const x = t * 256;
      for (let k = 0; k < 4; k++) rect(x + 14 + k * 58, 10, 54, 32, k % 2 ? '#9fc3bd' : '#d7c690', '#4a3a20');
      const room = ctx.createLinearGradient(0, 50, 0, 170);
      room.addColorStop(0, glow ? '#8a6632' : '#d9b778');
      room.addColorStop(1, glow ? '#3d2a14' : '#6b4b30');
      ctx.fillStyle = room;
      ctx.fillRect(x + 14, 50, 228, 118);
      if (t === 1) {
        // Pendant lights, chalk menus and tables behind cool street reflections.
        rect(x+14,50,228,118,'#3b4b4d','#231913');
        for (const a of [34,152]) {
          rect(x+a,74,65,56,'#997857','#492d1b');
          rect(x+a+3,77,59,50,'#222e2c','#16120d');
          for(let row=0;row<6;row++) rect(x+a+10,82+row*7,rng.int(18,47),2,'#eee8c6','#886844');
          rect(x+a-6,142,85,6,'#a57543','#503421');
          rect(x+a+31,148,6,20,'#281a13','#1d0f08');
          rect(x+a+10,132,13,10,'#fff9dc','#8f7844');
        }
      } else if (t === 2) {
        rect(x+14,50,228,118,'#234352','#102327');
        for (const a of [18,135]) {
          rect(x+a,65,100,89,'#497581','#203133');
          ctx.fillStyle = glow ? '#516c63' : '#edc284';
          ctx.beginPath();
          ctx.arc(x+a+61,91,19,0,Math.PI*2);
          ctx.fill();
          ctx.fillStyle = glow ? '#152527' : '#213c46';
          ctx.beginPath();
          ctx.moveTo(x+a,155);
          for (let j=0;j<=10;j++) ctx.lineTo(x+a+j*10, rng.int(101,136));
          ctx.lineTo(x+a+100,155);
          ctx.fill();
        }
      } else if (t === 3) for (let s = 0; s < 3; s++) {
        const shelf = 96 + s * 34;
        for (let k = x + 18; k < x + 232; k += rng.int(9, 20)) {
          const tall = rng.int(8, 24);
          rect(k, shelf - tall, rng.int(6, 12), tall, `hsl(${rng.int(0, 360)},32%,40%)`, '#23170c');
        }
        rect(x + 14, shelf, 228, 4, '#4b3322', '#1a110a');
      }
      for (let k = 0; k < 3; k++) rect(x + 48 + k * 74, 58, 14, 9, '#fff2cf', '#e0b56e');
      for (const u of t === 0 ? [84, 168] : [126]) rect(x + u, 50, 5, 118, '#26302f', '#000');
      rect(x + 14, 172, 228, 30, '#33403d', '#000');
      for (let k = 0; k < 4; k++) rect(x + 20 + k * 56, 177, 48, 20, '#3d4d49', '#000');
      if (t === 0) {
        rect(x + 89, 168, 79, 34, '#33403d', '#000');
        rect(x + 95, 158, 67, 38, '#4a5b56', '#000');
        rect(x + 154, 112, 5, 26, '#d9b65c', '#000');
      }
    }
  }, true);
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
  private readonly atlas = Atlas.growing();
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
  private readonly shops = shopBand(this.atlas);
  private readonly warm = lightBand(this.atlas, '#fff0cc', '#a87838');
  private readonly aqua = lightBand(this.atlas, '#d4f4f0', '#3aa6a2');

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

  /** A line of light round a rectangle. */
  private glowLine(r: Rect, y: number, d: number, v: Band): void {
    for (const s of sides(r)) this.board(v, s, -d, s.len + d, y, y + 0.16, d);
  }

  /** A wall of whole panels or bays: `rows` floors of the sheet from its cell (ou, ov), as many across as fit the wall best. */
  private wall(kind: 'glass' | 'brick', s: Side, margin: number, y0: number, y1: number, rows: number, seed: number, c: RGB): void {
    const S = kind === 'glass' ? GLASS : BRICK;
    const wide = kind === 'glass' ? GLASS.panel : BRICK.bay;
    const [ou, ov] = [(seed % S.cols) / S.cols, ((seed >>> 8) % S.rows) / S.rows];
    const [uu, vv] = [ou + Math.max(1, Math.round(s.len / wide)) / S.cols, ov + rows / S.rows];
    this.panel(this[kind], s, margin, s.len - margin, y0, y1, -margin, [ou, ov, uu, ov, uu, vv, ou, vv], c);
  }

  /** A roof with its parapet inside the walls' line. */
  private deck(r: Rect, y: number, high: number, c: RGB): void {
    this.plain.flat(r.minX, r.minZ, r.maxX, r.maxZ, y, { kind: 'unit' }, ROOF);
    for (const s of sides(r)) this.block(s, 0, s.len, y, y + high, -0.28, 0, c, false);
  }

  private tree(x: number, z: number, y: number, high: number): void {
    prism(this.plain, x, z, 0.07, 0.05, y, y + high * 0.4, 5, lin('#5b4636'), false);
    prism(this.plain, x, z, 0.24, 0.52, y + high * 0.3, y + high * 0.6, 7, scaleRgb(LEAF, 0.85), false);
    prism(this.plain, x, z, 0.52, 0.1, y + high * 0.6, y + high, 7, LEAF);
  }

  /** A balcony's glass along a line of points, seen from both sides. */
  private rail(line: readonly P2[], y: number, tint: RGB): void {
    const [v0, v1] = GLASS.rail;
    const c: RGB = [tint[0] * 0.7 + 0.45, tint[1] * 0.7 + 0.45, tint[2] * 0.7 + 0.45];
    for (let i = 0; i + 1 < line.length; i++) {
      const [[ax, az], [bx, bz]] = [line[i]!, line[i + 1]!];
      const u = Math.hypot(bx - ax, bz - az) / (GLASS.panel * GLASS.cols);
      const uv = [0, v0, u, v0, u, v1, 0, v1];
      this.glass.quad(ax, y + 0.14, az, bx, y + 0.14, bz, bx, y + 1.16, bz, ax, y + 1.16, az, uv, c);
      this.glass.quad(bx, y + 0.14, bz, ax, y + 0.14, az, ax, y + 1.16, az, bx, y + 1.16, bz, uv, c);
    }
  }

  private balcony(s: Side, u0: number, u1: number, y: number, d: number, tint: RGB): void {
    this.block(s, u0, u1, y - 0.08, y + 0.14, 0, d, SLAB);
    this.rail([s.at(u0, 0), s.at(u0, d - 0.04), s.at(u1, d - 0.04), s.at(u1, 0)], y, tint);
  }

  /** A balcony round the corner from the end of `s` to the start of `next`, `run` m along each. */
  private corner(s: Side, next: Side, run: number, y: number, d: number, tint: RGB): void {
    this.block(s, s.len - run, s.len + d, y - 0.08, y + 0.14, 0, d, SLAB);
    this.block(next, 0, run, y - 0.08, y + 0.14, 0, d, SLAB);
    const e = d - 0.04;
    this.rail([s.at(s.len - run, 0), s.at(s.len - run, e), s.at(s.len + e, e), next.at(run, e), next.at(run, 0)], y, tint);
  }

  /** A balcony all round a floor, its edge swelling and drawing back; the swell climbs the tower from floor to floor. */
  private wave(r: Rect, y: number, phase: number, tint: RGB): void {
    const S = sides(r);
    const round = S.reduce((sum, s) => sum + s.len, 0);
    const [inner, outer]: [P2[], P2[]] = [[], []];
    let run = 0;
    for (const s of S) {
      for (let k = 0; k <= 7; k++) {
        const u = (s.len * k) / 7;
        inner.push(s.at(u, 0));
        outer.push(s.at(u, 0.3 + 1.14 * (0.5 + 0.5 * Math.sin((6 * Math.PI * (run + u)) / round + phase))));
      }
      run += s.len;
    }
    const [lo, hi, g, uv] = [y - 0.08, y + 0.14, this.plain, [0, 0, 1, 0, 1, 1, 0, 1]];
    for (let i = 0; i < outer.length; i++) {
      const j = (i + 1) % outer.length;
      const [[ax, az], [bx, bz], [cx, cz], [dx, dz]] = [outer[i]!, outer[j]!, inner[j]!, inner[i]!];
      // (At a corner c and d are one point: both quads begin with the triangle that has an area, for its normal.)
      g.quad(ax, hi, az, bx, hi, bz, cx, hi, cz, dx, hi, dz, uv, SLAB);
      g.quad(bx, lo, bz, ax, lo, az, dx, lo, dz, cx, lo, cz, uv, SLAB);
      g.quad(ax, lo, az, bx, lo, bz, bx, hi, bz, ax, hi, az, uv, SLAB);
    }
    this.rail([...outer, outer[0]!], y, tint);
  }

  tower(b: HarbourBuilding, i: number): void {
    const seed = hashInts(i, Math.round(b.minX), Math.round(b.minZ));
    const style = i % 4;
    const tint = TINTS[i % TINTS.length]!;
    this.masonry(b, PODIUM_TOP, b.name || ADDRESSES[i % ADDRESSES.length]!, seed);
    const base = PODIUM_TOP - PARAPET;
    const body = inset(b, SETBACK);
    const roof = b.h - CROWN[style]!;
    // The planting on the podium, between its parapet and the tower.
    for (const s of sides(b)) {
      this.block(s, 1.2, s.len - 1.2, base, base + 0.75, -1.15, -0.6, LEAF, false);
      for (const f of [0.12, 0.5, 0.88]) this.tree(...s.at(s.len * f, -0.95), base, 2.6);
    }
    const mid = base + (roof - base) * 0.62;
    // (Behind the terrace's parapet on the other two sides, so that the two never lie in one plane.)
    const upper: Rect = { minX: body.minX + 0.35, minZ: body.minZ + 3, maxX: body.maxX - 4.4, maxZ: body.maxZ - 0.35 };
    const tiers = style === 2 ? [{ r: body, y0: base, y1: mid }, { r: upper, y0: mid, y1: roof }] : [{ r: body, y0: base, y1: roof }];
    tiers.forEach(({ r, y0, y1 }, t) => {
      const S = sides(r);
      const n = Math.max(1, Math.round((y1 - y0) / 3.15));
      S.forEach((s, k) => this.wall('glass', s, 0, y0, y1, n, hashInts(seed, k, t), tint));
      for (let f = 1; f <= n; f++) {
        const y = y0 + ((y1 - y0) * f) / n;
        if (style === 3 && f < n) {
          this.wave(r, y, f * 0.3 + (seed % 7), tint);
          continue;
        }
        boxC(this.plain, r.minX - 0.12, y - 0.1, r.minZ - 0.12, r.maxX + 0.12, y + 0.14, r.maxZ + 0.12, SLAB, true);
        if (f === n) continue;
        S.forEach((s, k) => {
          if (style === 0 || (style === 2 && k % 2 === 0)) this.corner(s, S[(k + 1) % 4]!, 4.6, y, 1.44, tint);
          if (style === 1) for (const at of [0.27, 0.73]) this.balcony(s, s.len * at - 2.3 + (f % 2) * 0.7, s.len * at + 1.6 + (f % 2) * 0.7, y, 1.4, tint);
          if (style === 2 && k % 2 === 1) this.balcony(s, s.len / 2 - 1.8, s.len / 2 + 1.8, y, 1.25, tint);
        });
      }
      // White blades up the middle of the walls that have no balconies there.
      if (style < 2) for (const s of S) for (const u of style === 0 ? [-0.9, 0.9] : [0]) this.block(s, s.len / 2 + u - 0.2, s.len / 2 + u + 0.2, y0, y1 + 1, 0, 0.6, style === 0 ? SLAB : scaleRgb(tint, 0.55));
      this.deck(r, y1 + 0.18, 1, SLAB);
      this.glowLine(r, y1 + 0.9, 0.03, i % 2 ? this.warm : this.aqua);
      if (t + 1 < tiers.length) for (let k = 0; k < 5; k++) this.tree(r.maxX - 1.4, r.minZ + 2 + ((r.maxZ - r.minZ - 4) * k) / 4, y1 + 0.14, 3);
    });
    this.crown(tiers[tiers.length - 1]!.r, roof + 0.14, b.h, style, seed, tint);
  }

  /** A tower's top, from its roof at y to exactly `top`. */
  private crown(r: Rect, y: number, top: number, style: number, seed: number, tint: RGB): void {
    const p = inset(r, 3.4);
    const S = sides(p);
    const [cx, cz] = [(p.minX + p.maxX) / 2, (p.minZ + p.maxZ) / 2];
    if (style === 0) {
      // A glass lantern in white fins under a thin lid.
      S.forEach((s, k) => {
        this.wall('glass', s, 0, y, top - 0.35, 2, hashInts(seed, k, 9), tint);
        const n = Math.round(s.len / 2);
        for (let f = 0; f <= n; f++) this.block(s, (s.len * f) / n - 0.09, (s.len * f) / n + 0.09, y, top - 0.35, 0, 0.45, SLAB, false);
      });
      boxC(this.plain, p.minX - 0.7, top - 0.35, p.minZ - 0.7, p.maxX + 0.7, top, p.maxZ + 0.7, SLAB, true);
      this.glowLine(p, top - 0.26, 0.73, this.aqua);
    } else if (style === 1) {
      // A wedge of glass rising to the east.
      const low = y + (top - y) * 0.35;
      const [u, v] = [Math.round(S[0].len / GLASS.panel) / GLASS.cols, 3 / GLASS.rows];
      for (const [z, out] of [[p.maxZ, 1], [p.minZ, -1]] as const) face(this.glass, [p.minX, y, z], [p.maxX, y, z], [p.maxX, top, z], [p.minX, low, z], [0, 0, out], tint, [0, 0, u, 0, u, v, 0, v * 0.35]);
      this.wall('glass', S[1], 0, y, top, 3, seed, tint);
      this.wall('glass', S[3], 0, y, low, 1, seed, tint);
      face(this.plain, [p.minX, low, p.maxZ], [p.maxX, top, p.maxZ], [p.maxX, top, p.minZ], [p.minX, low, p.minZ], [-1, 2, 0], SLAB);
      this.board(this.warm, S[1], 0, S[1].len, top - 0.4, top - 0.2, 0.04);
    } else if (style === 2) {
      // A penthouse under an open steel pergola.
      for (const s of S) this.wall('glass', s, 0, y, top - 2.6, 1, seed, tint);
      boxC(this.plain, p.minX - 0.4, top - 2.6, p.minZ - 0.4, p.maxX + 0.4, top - 2.3, p.maxZ + 0.4, SLAB, true);
      const q = inset(r, 1);
      for (const s of sides(q)) {
        this.block(s, 0, s.len, top - 0.4, top, -0.4, 0, SLAB);
        for (const u of [0, s.len / 2 - 0.2]) this.block(s, u, u + 0.4, y, top - 0.4, -0.4, 0, SLAB, false);
      }
      for (let x = q.minX + 1.4; x < q.maxX - 0.8; x += 1.6) boxC(this.plain, x, top - 0.32, q.minZ + 0.4, x + 0.14, top - 0.08, q.maxZ - 0.4, STEEL, true);
      this.glowLine(q, top - 0.28, 0.03, this.warm);
    } else {
      // A glass drum with a mast.
      const [rad, lid, n] = [Math.min(p.maxX - p.minX, p.maxZ - p.minZ) / 2, y + (top - y) * 0.55, 24];
      const at = (k: number): P2 => [cx + Math.cos((k / n) * Math.PI * 2) * rad, cz + Math.sin((k / n) * Math.PI * 2) * rad];
      for (let k = 0; k < n; k++) {
        const [[ax, az], [bx, bz]] = [at(k + 1), at(k)];
        const [u0, u1] = [(n - k - 1) / GLASS.cols, (n - k) / GLASS.cols];
        this.glass.quad(ax, y, az, bx, y, bz, bx, lid, bz, ax, lid, az, [u0, 0, u1, 0, u1, 1 / GLASS.rows, u0, 1 / GLASS.rows], tint);
      }
      // The lid's underside, for its rim hangs over the glass: a cone too flat to see.
      prism(this.plain, cx, cz, rad, rad + 0.6, lid - 0.02, lid, n, SLAB, false);
      prism(this.plain, cx, cz, rad + 0.6, rad + 0.6, lid, lid + 0.35, n, SLAB);
      prism(this.plain, cx, cz, 0.24, 0.06, lid + 0.35, top, 8, STEEL);
    }
  }

  /** A brick block or a tower's podium up to `top`: shops behind piers and awnings, sash windows over them, a cornice. */
  masonry(b: Rect, top: number, name: string, seed: number): void {
    const L = LOOKS[seed % LOOKS.length]!;
    const [paint, cloth, clay] = [lin(L.paint), lin(L.cloth), [MASON[0] * L.wall[0], MASON[1] * L.wall[1], MASON[2] * L.wall[2]] as RGB];
    const words = name.toUpperCase();
    const sign = this.atlas.band(96, (ctx) => {
      ctx.fillStyle = onGlow(ctx) ? '#000' : L.paint;
      ctx.fillRect(0, 0, 1024, 96);
      ctx.globalAlpha = onGlow(ctx) ? 0.5 : 1;
      ctx.fillStyle = '#f3e3b8';
      letter(ctx, words, 512, 50, 72, 970, L.font);
    }, true);
    const valance = this.atlas.band(64, (ctx) => {
      ctx.fillStyle = L.cloth;
      ctx.fillRect(0, 0, 1024, 64);
      ctx.fillStyle = L.ink;
      ctx.fillRect(0, 58, 1024, 3);
      letter(ctx, words, 512, 30, 46, 900, L.font);
    });
    const wallTop = top - 1;
    const floors = Math.max(1, Math.round((wallTop - SHOP_H) / 3.6));
    sides(b).forEach((s, k) => {
      const n = Math.max(3, Math.round((s.len - RECESS) / 4.6));
      const bay = (s.len - RECESS) / n;
      const pick = hashInts(seed, k, 0x5409);
      for (let j = 0; j < n; j++) {
        const [u0, u1] = [RECESS / 2 + bay * j, RECESS / 2 + bay * (j + 1)];
        const door = j === n >> 1;
        const tile = door ? 0 : 1 + ((pick >>> (j * 2)) % 3);
        this.board(this.shops, s, u0, u1, GROUND_Y, 4, -RECESS, tile / 4 + 0.002, (tile + 1) / 4 - 0.002);
        if (door || (pick >>> (j + 9)) % 4 === 0) continue;
        // The awning, from over the window down to the piers' line, its name along the hem.
        const [[ax, az], [bx, bz], [cx, cz], [dx, dz]] = [s.at(u0 + 0.24, -0.03), s.at(u1 - 0.24, -0.03), s.at(u1 - 0.24, -RECESS), s.at(u0 + 0.24, -RECESS)];
        const uv = [0, 0, 1, 0, 1, 1, 0, 1];
        this.plain.quad(ax, 3, az, bx, 3, bz, cx, 3.8, cz, dx, 3.8, dz, uv, cloth);
        this.plain.quad(bx, 3, bz, ax, 3, az, dx, 3.8, dz, cx, 3.8, cz, uv, scaleRgb(cloth, 0.6));
        this.plain.quad(bx, 2.72, bz, ax, 2.72, az, ax, 3, az, bx, 3, bz, uv, scaleRgb(cloth, 0.6));
        this.board(valance, s, u0 + 0.24, u1 - 0.24, 2.72, 3, -0.03);
      }
      for (let j = 0; j <= n; j++) {
        const u = RECESS / 2 + bay * j;
        const half = j === 0 || j === n ? RECESS / 2 : 0.2;
        this.block(s, u - half, u + half, GROUND_Y, 4, -RECESS, -0.02, paint, false);
        this.block(s, u - half, u + half, GROUND_Y, 0.55, -0.1, 0, L.trim, false);
      }
      this.block(s, 0.08, s.len - 0.08, 4, SHOP_H, -RECESS, -0.08, paint);
      this.block(s, 0, s.len, SHOP_H - 0.1, SHOP_H + 0.1, -0.2, 0, L.trim);
      const half = Math.min(s.len / 2 - 0.6, 3.1);
      this.board(sign, s, s.len / 2 - half, s.len / 2 + half, 4.07, 4.07 + (half * 2 * 96) / 1024, -0.02);
      this.wall('brick', s, 0.12, SHOP_H, wallTop, floors, pick, L.wall);
      for (let f = 1; f < floors; f++) {
        const y = SHOP_H + ((wallTop - SHOP_H) * f) / floors;
        this.block(s, 0.05, s.len - 0.05, y - 0.08, y + 0.08, -0.14, -0.05, L.trim);
      }
      const bays = Math.max(1, Math.round(s.len / BRICK.bay));
      if (seed & 16) for (let j = 0; j <= bays; j += 2) {
        const u = Math.max(0.3, Math.min(s.len - 0.3, (s.len * j) / bays));
        this.block(s, u - 0.27, u + 0.27, SHOP_H, wallTop, -0.14, -0.03, clay, false);
      }
      const corbels = Math.round(s.len / 1.7);
      for (let j = 0; j <= corbels; j++) {
        const u = 0.25 + ((s.len - 0.5) * j) / corbels;
        this.block(s, u - 0.1, u + 0.1, wallTop - 0.28, wallTop, -0.14, -0.02, L.trim);
      }
      this.block(s, 0, s.len, wallTop, wallTop + 0.3, -0.4, 0, L.trim);
      this.block(s, 0.1, s.len - 0.1, wallTop + 0.3, top - 0.14, -0.4, -0.1, clay, false);
      this.block(s, 0, s.len, top - 0.14, top, -0.46, 0, L.trim);
    });
    const roof = inset(b, 0.3);
    this.plain.flat(roof.minX, roof.minZ, roof.maxX, roof.maxZ, top - PARAPET, { kind: 'unit' }, ROOF);
  }

  /** A heritage block; the taller ones carry a water tank, whose peak is the building's height. */
  heritage(b: HarbourBuilding, i: number): void {
    const seed = hashInts(i, 0x6b1c, Math.round(b.minX), Math.round(b.minZ));
    const tank = b.h > 15;
    const top = tank ? b.h - 3.6 : b.h;
    const y = top - PARAPET;
    this.masonry(b, top, b.name, seed);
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
      for (let j = 0; j < n; j++) {
        const [u0, u1] = [(s.len * j) / n, (s.len * (j + 1)) / n];
        const tile = j === n >> 1 ? 0 : 1 + ((j + k) % 3);
        this.board(this.shops, s, u0, u1, GROUND_Y, 4.1, 0, tile / 4 + 0.002, (tile + 1) / 4 - 0.002);
        this.block(s, u0 - 0.16, u0 + 0.16, GROUND_Y, 4.1, 0, 0.12, cream, false);
        this.block(s, u0 - 0.13, u0 + 0.13, GROUND_Y, 4.15, 0.88, 1.12, cream, false);
        // Crates of fruit and greens under the canopy, clear of the door.
        if (tile === 0) continue;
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

  finish(view: CountryView): void {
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
    if (this.glass.vertexCount) view.add(this.glass.build(), walls(glassSheet(), 'harbour-glass', 0.55, tiltMap()), { shadow: true, name: 'harbour-glass' });
    if (this.brick.vertexCount) view.add(this.brick.build(), walls(brickSheet(), 'harbour-brick', 0, null), { shadow: true, name: 'harbour-brick' });

    const [plain, painted] = [this.plain.build(), this.painted.build()];
    const white = plain.getAttribute('uv') as THREE.BufferAttribute;
    for (let i = 0; i < white.count; i++) white.setXY(i, 0.5, (this.blank[0] + this.blank[1]) / 2);
    const uv = painted.getAttribute('uv') as THREE.BufferAttribute;
    for (const { from, v } of this.banded) for (let i = from; i < from + 4; i++) uv.setY(i, uv.getY(i) > 0.5 ? v[1] : v[0]);
    const [map, emissiveMap] = [this.atlas.texture(), this.atlas.texture(true)];
    // The market's metal roofs run on along u; every band spans the atlas.
    map.wrapS = emissiveMap.wrapS = THREE.RepeatWrapping;
    const trim = new THREE.MeshStandardMaterial({ name: 'harbour-trim', map, emissiveMap, emissive: 0xffffff, emissiveIntensity: 0.35, vertexColors: true, roughness: 0.72 });
    materials.signs.push(trim);
    kitTextures.push(map);
    view.add(mergeGeometries([plain, painted], false)!, trim, { shadow: true, name: 'harbour-trim' });
    plain.dispose();
    painted.dispose();
  }
}

/** Builds Cedar Harbour's towers, heritage blocks and market: three materials, each drawn once per county cell. */
export function buildHarbourTowers(view: CountryView, buildings: readonly HarbourBuilding[]): void {
  if (buildings.length === 0) return;
  const kit = new HarbourKit();
  let [towers, blocks] = [0, 0];
  for (const b of buildings) {
    if (b.kind === 'glass') kit.tower(b, towers++);
    else if (b.kind === 'brick') kit.heritage(b, blocks++);
    else kit.market(b);
  }
  kit.finish(view);
}
