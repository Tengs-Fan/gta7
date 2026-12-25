// What each of Les Collines County's fields looks like (world/country/farms.ts gives its crop): its state, picked by a hash of
// its rectangle where the crop leaves a choice, and the textures it is painted with. The tall crops (corn, sunflowers)
// are cover and drag at a car in the sim, and Halfmoon Acres' wheat carries the combine's circuit and the crop circle, so
// those stand as they are; the other wheat is ripe, green or cut to stubble with its straw baled, and the furrows are
// fresh ploughing, a harrowed seedbed or a fallow of rough grass, so from the ridge the farmland is a patchwork.
// The textures are two arrays of layers (one sampled per fragment, the layer an attribute): the ground and the tops of
// standing crops, each tile FIELD_TILE_U along the rows by FIELD_TILE_V across them, so the tramlines a sprayer leaves
// every 24 m are painted in; and the walls of stalks round a standing crop, and the bales' straw.

import * as THREE from 'three';
import { Rng } from '../../core/rng';
import type { Crop, Field } from '../../world/country/farms';
import { hashInts } from '../../world/layout';
import { canvas } from '../textures/misc';
import { tuftCard } from './tufts';

/** A field as drawn. */
export type FieldState = 'canola' | 'corn' | 'sunflower' | 'lettuce' | 'ripe' | 'green' | 'stubble' | 'ploughed' | 'tilled' | 'fallow';

/** The states a crop may be drawn in, the first where none may be picked. */
const CHOICES: Readonly<Record<Crop, readonly FieldState[]>> = {
  canola: ['canola'],
  corn: ['corn'],
  sunflower: ['sunflower'],
  lettuce: ['lettuce'],
  wheat: ['ripe', 'green', 'stubble'],
  furrow: ['ploughed', 'tilled', 'fallow'],
};
/** The hash's salt, chosen by looking at the result: the valley gets one field of stubble and one of green wheat. */
const STATE_SALT = 0x5ef9f;

/**
 * The state of `field`, the `index`-th of `fields` (the farms' then the valley's): its crop's own where the crop leaves no
 * choice or it is `keep` (Halfmoon's wheat: the combine and the crop circle are in it), else one of its crop's by a hash
 * of its rectangle's corner, so it does not move if the list is reordered.
 */
export function fieldState(field: Field, keep = false): FieldState {
  const c = CHOICES[field.crop];
  if (keep || c.length === 1) return c[0]!;
  return c[(hashInts(Math.round(field.rect.minX), Math.round(field.rect.minZ), STATE_SALT) >>> 3) % c.length]!;
}

/** Whether a field in `state` has plants standing in it (its canopy, its walls and the ring of plants round the camera). */
export function standing(state: FieldState): boolean {
  return state === 'canola' || state === 'corn' || state === 'sunflower' || state === 'ripe' || state === 'green';
}

/** A tile of the ground's and the tops' textures: metres along the rows (u), and across them (v): one tramline's spacing. */
export const FIELD_TILE_U = 4;
export const FIELD_TILE_V = 24;
/** The tramlines: across the rows, the middle of each 24 m tile, the two wheel tracks either side of it and their width (m). */
export const TRAMLINE = { at: 12, track: 0.9, width: 0.45 } as const;

/** The ground's and the tops' layers. */
export const GROUND_LAYERS = ['soil', 'ripe-top', 'green-top', 'stubble', 'ploughed', 'tilled', 'fallow', 'lettuce', 'corn-top', 'sunflower-top', 'ripe-floor', 'green-floor', 'canola-top'] as const;
export type GroundLayer = (typeof GROUND_LAYERS)[number];
export const groundLayer = (l: GroundLayer): number => GROUND_LAYERS.indexOf(l);

/** The ground layer under a field in `state` (what shows between its plants, or the whole of it when nothing stands). */
export function floorLayer(state: FieldState): GroundLayer {
  switch (state) {
    case 'corn':
    case 'sunflower':
      return 'soil';
    case 'ripe':
      return 'ripe-floor';
    case 'canola':
    case 'green':
      return 'green-floor';
    default:
      return state;
  }
}

/** The walls' layers: a standing crop's edge seen side on, and a bale's straw. */
export const WALL_LAYERS = ['wheat', 'corn', 'sunflower', 'bale', 'canola'] as const;
export type WallLayer = (typeof WALL_LAYERS)[number];
export const wallLayer = (l: WallLayer): number => WALL_LAYERS.indexOf(l);

/** Pixels of a ground tile: along the rows (u) and across them (v). */
const GW = 256;
const GH = 512;
/** Pixels of a wall tile: 4 m along it, and up it. */
const WW = 512;
const WH = 256;

/** Paints in metres: x along the rows, y across them; `noiseAmt` grain added after. */
function groundCanvas(paint: (ctx: CanvasRenderingContext2D, rng: Rng) => void, seed: number, noiseAmt: number): Uint8ClampedArray {
  const [, ctx] = canvas(GW, GH);
  const rng = new Rng(seed);
  ctx.setTransform(GW / FIELD_TILE_U, 0, 0, GH / FIELD_TILE_V, 0, 0);
  paint(ctx, rng);
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  return grain(ctx, GW, GH, rng, noiseAmt);
}

/** The canvas's pixels with a grain of +-amount/2 on every pixel, the alpha kept. */
function grain(ctx: CanvasRenderingContext2D, w: number, h: number, rng: Rng, amount: number): Uint8ClampedArray {
  const img = ctx.getImageData(0, 0, w, h);
  const d = img.data;
  if (amount > 0) {
    // A small linear congruential sequence seeded from the layer's: the grain of 1.5 million pixels in a few milliseconds.
    let q = (rng.next() * 0x7fffffff) | 0;
    for (let i = 0; i < d.length; i += 4) {
      q = (Math.imul(q, 1103515245) + 12345) | 0;
      const n = (((q >>> 16) & 0x7fff) / 0x7fff - 0.5) * amount;
      d[i] = d[i]! + n;
      d[i + 1] = d[i + 1]! + n;
      d[i + 2] = d[i + 2]! + n;
    }
  }
  return d;
}

const fill = (ctx: CanvasRenderingContext2D, col: string, x: number, y: number, w: number, h: number) => {
  ctx.fillStyle = col;
  ctx.fillRect(x, y, w, h);
};

/** Speckles: `n` dots of size w by h (m) drawn by `col(rng)` all over the tile, wrapping round it. */
function speckle(ctx: CanvasRenderingContext2D, rng: Rng, n: number, w: number, h: number, col: (rng: Rng) => string, rows?: { pitch: number; spread: number }): void {
  for (let k = 0; k < n; k++) {
    const x = rng.range(0, FIELD_TILE_U);
    let y = rng.range(0, FIELD_TILE_V);
    if (rows) y = (Math.floor(y / rows.pitch) + 0.5) * rows.pitch + rng.range(-rows.spread, rows.spread);
    ctx.fillStyle = col(rng);
    ctx.fillRect(x, y, w, h);
    // Again round the other side where it runs over the tile's edge, so the tile wraps.
    const ox = x + w > FIELD_TILE_U;
    const oy = y + h > FIELD_TILE_V;
    if (ox) ctx.fillRect(x - FIELD_TILE_U, y, w, h);
    if (oy) ctx.fillRect(x, y - FIELD_TILE_V, w, h);
    if (ox && oy) ctx.fillRect(x - FIELD_TILE_U, y - FIELD_TILE_V, w, h);
  }
}

/** The tramlines' two wheel tracks across a tile, in `col`, each frayed along its edges. */
function tramlines(ctx: CanvasRenderingContext2D, rng: Rng, col: string): void {
  for (const s of [-1, 1]) {
    const y = TRAMLINE.at + s * TRAMLINE.track - TRAMLINE.width / 2;
    fill(ctx, col, 0, y, FIELD_TILE_U, TRAMLINE.width);
    for (let k = 0; k < 60; k++) fill(ctx, col, rng.range(0, FIELD_TILE_U), y + (rng.next() < 0.5 ? -0.06 : TRAMLINE.width), rng.range(0.05, 0.2), 0.06);
  }
}

const rgb = (r: number, g: number, b: number, a = 1) => `rgba(${Math.round(r)},${Math.round(g)},${Math.round(b)},${a})`;

/** Each ground layer's painting, in metres (x along the rows, y across them, plant rows on whole metres plus a half). */
const PAINT: Readonly<Record<GroundLayer, { seed: number; grain: number; paint: (ctx: CanvasRenderingContext2D, rng: Rng) => void }>> = {
  // Bare earth between corn or sunflower rows: a ridge under each row, the stems' feet along it.
  soil: {
    seed: 11,
    grain: 26,
    paint: (ctx, rng) => {
      fill(ctx, '#5f4a34', 0, 0, FIELD_TILE_U, FIELD_TILE_V);
      for (let j = 0; j < FIELD_TILE_V; j++) {
        fill(ctx, '#6a533a', 0, j + 0.25, FIELD_TILE_U, 0.5);
        fill(ctx, '#4b3a28', 0, j + 0.42, FIELD_TILE_U, 0.16);
      }
      speckle(ctx, rng, 900, 0.05, 0.06, (r) => rgb(70 + r.int(0, 30), 96 + r.int(0, 30), 40, 0.9), { pitch: 1, spread: 0.05 });
      speckle(ctx, rng, 1400, 0.06, 0.06, (r) => (r.next() < 0.5 ? 'rgba(40,30,20,0.5)' : 'rgba(130,110,84,0.4)'));
    },
  },
  // Ripe wheat seen from above and far off: gold, the ears a speckle of light and shade, faint drill lines along the rows,
  // and the tramlines' two tracks showing the paler stems and earth between.
  'ripe-top': {
    seed: 12,
    grain: 30,
    paint: (ctx, rng) => {
      fill(ctx, '#c4a052', 0, 0, FIELD_TILE_U, FIELD_TILE_V);
      for (let y = 0; y < FIELD_TILE_V; y += 0.2) fill(ctx, rgb(150 + rng.int(-10, 10), 118, 52, 0.22), 0, y, FIELD_TILE_U, 0.07);
      speckle(ctx, rng, 9000, 0.05, 0.09, (r) => (r.next() < 0.55 ? rgb(226 + r.int(-8, 12), 196 + r.int(-10, 10), 112, 0.8) : rgb(122, 92, 40, 0.55)));
      // Patches a shade greener or browner, where the crop ripened a little earlier or later.
      for (let k = 0; k < 14; k++) {
        ctx.fillStyle = rng.next() < 0.5 ? 'rgba(150,150,70,0.12)' : 'rgba(170,110,40,0.12)';
        ctx.beginPath();
        ctx.ellipse(rng.range(0, FIELD_TILE_U), rng.range(0, FIELD_TILE_V), rng.range(0.6, 1.6), rng.range(1.5, 4), 0, 0, Math.PI * 2);
        ctx.fill();
      }
      tramlines(ctx, rng, 'rgba(112,84,44,0.85)');
    },
  },
  // Canola in bloom. Deeper green in the thinner bands between drills and along both wheel tracks.
  'canola-top': {
    seed: 23,
    grain: 27,
    paint: (ctx, rng) => {
      fill(ctx, '#d9b723', 0, 0, FIELD_TILE_U, FIELD_TILE_V);
      for (let y = 0; y < FIELD_TILE_V; y += 0.4) fill(ctx, 'rgba(82,112,36,0.45)', 0, y, FIELD_TILE_U, rng.range(0.04, 0.12));
      speckle(ctx, rng, 2600, 0.14, 0.17, (r) => r.next() < 0.6 ? 'rgba(255,224,35,0.50)' : 'rgba(126,136,38,0.55)');
      speckle(ctx, rng, 8200, 0.06, 0.09, (r) => r.next() < 0.8 ? rgb(255, 225 + r.int(-8, 16), 54, 0.9) : 'rgba(106,117,24,0.65)');
      tramlines(ctx, rng, 'rgba(83,87,39,0.9)');
    },
  },
  // Wheat in the ear but green: blue-green blades, lighter tips, tramlines to the soil.
  'green-top': {
    seed: 13,
    grain: 24,
    paint: (ctx, rng) => {
      fill(ctx, '#62833a', 0, 0, FIELD_TILE_U, FIELD_TILE_V);
      for (let y = 0; y < FIELD_TILE_V; y += 0.2) fill(ctx, 'rgba(40,64,26,0.25)', 0, y, FIELD_TILE_U, 0.06);
      speckle(ctx, rng, 8000, 0.05, 0.08, (r) => (r.next() < 0.5 ? rgb(140 + r.int(-10, 10), 170, 90, 0.7) : rgb(48, 72, 30, 0.55)));
      tramlines(ctx, rng, 'rgba(96,78,52,0.9)');
    },
  },
  // Stubble after the combine: pale straw stubs in their drill lines, each 6 m pass of the header a shade lighter or
  // darker than the next (the cut lies differently each way), a line of chopped straw down the middle of each, and the
  // tramlines.
  stubble: {
    seed: 14,
    grain: 26,
    paint: (ctx, rng) => {
      fill(ctx, '#bfa66a', 0, 0, FIELD_TILE_U, FIELD_TILE_V);
      for (let p = 0; p < 4; p++) fill(ctx, p % 2 === 0 ? 'rgba(255,240,200,0.14)' : 'rgba(80,60,30,0.12)', 0, p * 6, FIELD_TILE_U, 6);
      fill(ctx, 'rgba(90,72,46,0.35)', 0, 0, FIELD_TILE_U, FIELD_TILE_V);
      speckle(ctx, rng, 5000, 0.04, 0.05, (r) => rgb(226 + r.int(-12, 12), 204, 140, 0.8), { pitch: 0.2, spread: 0.02 });
      for (let p = 0; p < 4; p++) {
        for (let k = 0; k < 220; k++) {
          const y = p * 6 + 3 + rng.range(-0.5, 0.5);
          ctx.strokeStyle = rgb(236, 220, 168, 0.55);
          ctx.lineWidth = 0.03;
          ctx.beginPath();
          const x = rng.range(0, FIELD_TILE_U);
          ctx.moveTo(x, y);
          ctx.lineTo(x + rng.range(0.1, 0.3), y + rng.range(-0.15, 0.15));
          ctx.stroke();
        }
      }
      tramlines(ctx, rng, 'rgba(120,98,66,0.75)');
    },
  },
  // Fresh ploughing: furrow slices 0.4 m wide, each a lit face and a shadowed one, dark moist earth, clods.
  ploughed: {
    seed: 15,
    grain: 34,
    paint: (ctx, rng) => {
      for (let y = 0; y < FIELD_TILE_V; y += 0.4) {
        fill(ctx, '#5a4130', 0, y, FIELD_TILE_U, 0.4);
        fill(ctx, '#74563d', 0, y, FIELD_TILE_U, 0.17);
        fill(ctx, '#3b2a1d', 0, y + 0.3, FIELD_TILE_U, 0.1);
      }
      speckle(ctx, rng, 2600, 0.12, 0.08, (r) => (r.next() < 0.5 ? rgb(130, 102, 74, 0.6) : rgb(40, 28, 18, 0.6)));
    },
  },
  // A harrowed seedbed: fine, paler earth, the drill's lines and the first green showing in them, the tramlines.
  tilled: {
    seed: 16,
    grain: 26,
    paint: (ctx, rng) => {
      fill(ctx, '#7d634a', 0, 0, FIELD_TILE_U, FIELD_TILE_V);
      for (let y = 0; y < FIELD_TILE_V; y += 0.25) fill(ctx, 'rgba(70,52,36,0.35)', 0, y, FIELD_TILE_U, 0.06);
      speckle(ctx, rng, 3000, 0.04, 0.05, (r) => rgb(96 + r.int(0, 20), 140 + r.int(0, 20), 60, 0.65), { pitch: 0.25, spread: 0.01 });
      speckle(ctx, rng, 2000, 0.05, 0.05, (r) => (r.next() < 0.5 ? 'rgba(160,136,108,0.4)' : 'rgba(60,44,30,0.4)'));
      tramlines(ctx, rng, 'rgba(92,70,50,0.8)');
    },
  },
  // Fallow: rough grass grown over old rows, patches of weeds and dry stems, no line to it but the old rows' faint ridges.
  fallow: {
    seed: 17,
    grain: 30,
    paint: (ctx, rng) => {
      fill(ctx, '#6f7a3c', 0, 0, FIELD_TILE_U, FIELD_TILE_V);
      for (let j = 0; j < FIELD_TILE_V; j++) fill(ctx, 'rgba(90,80,50,0.18)', 0, j + 0.4, FIELD_TILE_U, 0.2);
      for (let k = 0; k < 60; k++) {
        ctx.fillStyle = [rgb(140, 132, 70, 0.35), rgb(70, 96, 40, 0.4), rgb(120, 96, 60, 0.3)][k % 3]!;
        ctx.beginPath();
        ctx.ellipse(rng.range(0, FIELD_TILE_U), rng.range(0, FIELD_TILE_V), rng.range(0.15, 0.6), rng.range(0.3, 1.6), 0, 0, Math.PI * 2);
        ctx.fill();
      }
      speckle(ctx, rng, 7000, 0.04, 0.12, (r) => (r.next() < 0.6 ? rgb(150 + r.int(-20, 20), 150, 80, 0.6) : rgb(50, 66, 30, 0.6)));
      speckle(ctx, rng, 160, 0.06, 0.08, () => 'rgba(240,226,120,0.8)');
    },
  },
  // Lettuce: rosettes on ridges 0.8 m apart, light hearts.
  lettuce: {
    seed: 18,
    grain: 20,
    paint: (ctx, rng) => {
      fill(ctx, '#634b33', 0, 0, FIELD_TILE_U, FIELD_TILE_V);
      for (let j = 0; j < 30; j++) {
        const y = (j + 0.5) * 0.8;
        fill(ctx, '#6e5639', 0, y - 0.2, FIELD_TILE_U, 0.4);
        for (let x = 0.15; x < FIELD_TILE_U; x += 0.33) {
          const r = rng.range(0.13, 0.18);
          ctx.fillStyle = rgb(rng.int(92, 120), rng.int(150, 178), rng.int(60, 80));
          ctx.beginPath();
          ctx.ellipse(x + rng.range(-0.03, 0.03), y + rng.range(-0.03, 0.03), r, r, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = 'rgba(200,230,140,0.45)';
          ctx.beginPath();
          ctx.ellipse(x - 0.03, y - 0.03, r * 0.45, r * 0.45, 0, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    },
  },
  // Corn seen from above: leaves every way, the rows a metre apart darker between, tassels.
  'corn-top': {
    seed: 19,
    grain: 24,
    paint: (ctx, rng) => {
      fill(ctx, '#4b6b2a', 0, 0, FIELD_TILE_U, FIELD_TILE_V);
      for (let j = 0; j < FIELD_TILE_V; j++) fill(ctx, 'rgba(28,40,14,0.55)', 0, j + 0.9, FIELD_TILE_U, 0.2);
      for (let k = 0; k < 5000; k++) {
        const x = rng.range(0, FIELD_TILE_U);
        const y = rng.range(0, FIELD_TILE_V);
        const a = rng.range(0, Math.PI * 2);
        const g = rng.int(90, 160);
        ctx.strokeStyle = rgb(g * 0.6, g, g * 0.32);
        ctx.lineWidth = 0.03;
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x + Math.cos(a) * 0.15, y + Math.sin(a) * 0.15);
        ctx.stroke();
      }
      speckle(ctx, rng, 900, 0.05, 0.05, () => 'rgba(216,183,90,0.85)', { pitch: 1, spread: 0.15 });
    },
  },
  // Sunflowers from above: heads among their leaves, in rows.
  'sunflower-top': {
    seed: 20,
    grain: 20,
    paint: (ctx, rng) => {
      fill(ctx, '#3f6626', 0, 0, FIELD_TILE_U, FIELD_TILE_V);
      speckle(ctx, rng, 3000, 0.16, 0.16, (r) => rgb(50 + r.int(0, 30), 96 + r.int(0, 40), 34, 0.8));
      for (let j = 0; j < FIELD_TILE_V; j++) {
        for (let x = 0.3; x < FIELD_TILE_U; x += 0.9) {
          const cx = x + rng.range(-0.1, 0.1);
          const cy = j + 0.5 + rng.range(-0.1, 0.1);
          ctx.fillStyle = '#c99616';
          ctx.beginPath();
          ctx.ellipse(cx, cy, 0.17, 0.17, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#5a3a1a';
          ctx.beginPath();
          ctx.ellipse(cx, cy, 0.085, 0.085, 0, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    },
  },
  // Under ripe wheat, between the plants: earth with fallen straw and leaves, the drill lines.
  'ripe-floor': {
    seed: 21,
    grain: 26,
    paint: (ctx, rng) => {
      fill(ctx, '#7a6340', 0, 0, FIELD_TILE_U, FIELD_TILE_V);
      speckle(ctx, rng, 3000, 0.08, 0.04, (r) => rgb(190 + r.int(-15, 15), 160, 90, 0.6));
      speckle(ctx, rng, 2000, 0.05, 0.05, () => 'rgba(60,46,28,0.5)');
      tramlines(ctx, rng, 'rgba(100,80,56,0.7)');
    },
  },
  // Under green wheat or flowering canola. Fallen leaves and broken drill lines show through the stems.
  'green-floor': {
    seed: 22,
    grain: 24,
    paint: (ctx, rng) => {
      fill(ctx, '#5f4a34', 0, 0, FIELD_TILE_U, FIELD_TILE_V);
      for (let y = 0; y < FIELD_TILE_V; y += 0.2) fill(ctx, 'rgba(68,83,33,0.45)', 0, y, FIELD_TILE_U, rng.range(0.06, 0.12));
      speckle(ctx, rng, 3400, 0.09, 0.08, (r) => r.chance(0.5) ? 'rgba(42,43,16,0.5)' : 'rgba(139,128,72,0.45)');
      speckle(ctx, rng, 2300, 0.07, 0.05, (r) => rgb(103 + r.int(-20, 20), 107, 54, 0.74), { pitch: 0.2, spread: 0.04 });
      tramlines(ctx, rng, 'rgba(92,72,50,0.9)');
    },
  },
};

/** An array texture of `layers` RGBA pixel arrays of w by h, mipmapped, repeating, sRGB, with anisotropic filtering of 8. */
function arrayTexture(layers: Uint8ClampedArray[], w: number, h: number, repeat: boolean): THREE.DataArrayTexture {
  const data = new Uint8Array(w * h * 4 * layers.length);
  layers.forEach((l, k) => data.set(l, k * w * h * 4));
  const t = new THREE.DataArrayTexture(data, w, h, layers.length);
  t.format = THREE.RGBAFormat;
  t.type = THREE.UnsignedByteType;
  t.colorSpace = THREE.SRGBColorSpace;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.generateMipmaps = true;
  t.wrapS = THREE.RepeatWrapping;
  t.wrapT = repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  t.anisotropy = 8;
  t.flipY = false;
  t.needsUpdate = true;
  return t;
}

let groundTex: THREE.DataArrayTexture | null = null;
let wallTex: THREE.DataArrayTexture | null = null;

/** The ground's and the standing crops' tops' layers (GROUND_LAYERS), one tile each. */
export function fieldGroundTexture(): THREE.DataArrayTexture {
  groundTex ??= arrayTexture(GROUND_LAYERS.map((l) => groundCanvas(PAINT[l].paint, PAINT[l].seed, PAINT[l].grain)), GW, GH, true);
  return groundTex;
}

/** A wall layer's canvas: 4 m along it, its foot at the bottom (v 0). */
function wallCanvas(layer: WallLayer, cornCard: HTMLCanvasElement | null): Uint8ClampedArray {
  const [, ctx] = canvas(WW, WH);
  const rng = new Rng(31 + wallLayer(layer));
  ctx.clearRect(0, 0, WW, WH);
  // Array textures are upright. Turn the plant pictures over so the canvas's first row, v 0, is the foot.
  switch (layer) {
    case 'wheat':
    case 'canola': {
      ctx.setTransform(1, 0, 0, -1, 0, WH);
      const card = tuftCard(layer);
      fill(ctx, layer === 'wheat' ? '#8f6d35' : '#465529', 0, WH * 0.22, WW, WH * 0.78);
      // Overlapping tufts, wrapped at the ends, the furthest row in shade.
      for (let row = 0; row < 2; row++) {
        for (let k = 0; k < 11; k++) {
          const x = (k + rng.next() * 0.5) * WW / 11 - 52;
          const h = WH * rng.range(0.91, 1.03);
          for (const dx of [0, -WW, WW]) ctx.drawImage(card, x + dx, WH - h, 104, h);
        }
        if (!row) {
          ctx.globalCompositeOperation = 'source-atop';
          fill(ctx, 'rgba(27,26,7,0.36)', 0, 0, WW, WH);
          ctx.globalCompositeOperation = 'source-over';
        }
      }
      break;
    }
    case 'corn': {
      if (cornCard) {
        for (let k = 0; k < 26; k++) {
          const x = (k / 26) * WW + ((k * 37) % 11) - 30;
          const h = WH * (0.9 + ((k * 53) % 9) * 0.012);
          // The card's plant fills its height; drawn either side as well so the wall wraps along u.
          ctx.setTransform(1, 0, 0, -1, 0, WH);
          for (const dx of [0, -WW, WW]) ctx.drawImage(cornCard, x + dx, WH - h, 60, h);
        }
      }
      break;
    }
    case 'sunflower': {
      // Three rows deep: the ones behind in the shade, their broad leaves drooping over one another, gone brown at the foot,
      // and the heads at no two heights.
      ctx.setTransform(1, 0, 0, -1, 0, WH);
      const deep = ctx.createLinearGradient(0, WH * 0.3, 0, WH);
      deep.addColorStop(0, '#26331a');
      deep.addColorStop(1, '#17190e');
      ctx.fillStyle = deep;
      ctx.fillRect(0, WH * 0.33, WW, WH * 0.67);
      // Drawn either side of the tile as well, so that it wraps.
      const wrapped = (x: number, draw: (x: number) => void) => {
        for (const dx of [0, -WW, WW]) draw(x + dx);
      };
      for (const light of [0.5, 0.78, 1.1]) {
        const n = light < 0.6 ? 30 : 22;
        for (let k = 0; k < n; k++) {
          const x = ((k + rng.range(0.1, 0.9)) / n) * WW;
          const top = WH * rng.range(0.07, 0.17) + (1.1 - light) * 14;
          wrapped(x, (u) => fill(ctx, rgb(82 * light, 98 * light, 48 * light), u - 2, top, 4, WH - top));
          for (let y = top + 22; y < WH + 8; y += rng.range(15, 25)) {
            const low = Math.min(1, Math.max(0, (y / WH - 0.55) / 0.4));
            const [side, long, wide, droop] = [rng.next() < 0.5 ? -1 : 1, rng.range(13, 22), rng.range(7, 11), rng.range(0.25, 0.95)];
            const g = light * rng.range(0.8, 1.15) * (1 - 0.35 * low);
            const [r1, g1, b1] = [(72 + 42 * low) * g, (98 - 6 * low) * g, (42 + 6 * low) * g];
            wrapped(x, (u) => {
              ctx.fillStyle = rgb(r1, g1, b1);
              ctx.beginPath();
              ctx.ellipse(u + side * long * 0.85, y + long * 0.35 * droop, long, wide, side * droop, 0, Math.PI * 2);
              ctx.fill();
              ctx.strokeStyle = rgb(r1 * 1.3, g1 * 1.25, b1 * 1.3, 0.6);
              ctx.lineWidth = 1;
              ctx.beginPath();
              ctx.moveTo(u, y);
              ctx.lineTo(u + side * long * 1.6 * Math.cos(droop), y + long * 1.6 * Math.sin(droop));
              ctx.stroke();
            });
          }
          if (light < 0.6) continue;
          const [head, turn] = [rng.range(12, 16), rng.range(0.55, 1)];
          wrapped(x, (u) => {
            for (const [r, col] of [[head, rgb(214 * light, 158 * light, 28)], [head * 0.55, rgb(66 * light, 42 * light, 20)]] as const) {
              ctx.fillStyle = col;
              ctx.beginPath();
              ctx.ellipse(u, top + 10, r * turn, r, 0, 0, Math.PI * 2);
              ctx.fill();
            }
          });
        }
      }
      break;
    }
    case 'bale': {
      // Pressed straw: lengthwise strands, two bands of twine, darker ends of each flake.
      fill(ctx, '#c9a95e', 0, 0, WW, WH);
      for (let k = 0; k < 1400; k++) {
        const y = rng.range(0, WH);
        const x = rng.range(0, WW);
        ctx.strokeStyle = rng.next() < 0.5 ? 'rgba(240,214,140,0.7)' : 'rgba(130,100,50,0.5)';
        ctx.lineWidth = rng.range(1, 2);
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x + rng.range(10, 30), y + rng.range(-2, 2));
        ctx.stroke();
      }
      for (let x = 0; x < WW; x += 32) fill(ctx, 'rgba(110,84,40,0.25)', x, 0, 3, WH);
      for (const y of [WH * 0.3, WH * 0.7]) fill(ctx, '#7a5a2c', 0, y, WW, 5);
      break;
    }
  }
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  return grain(ctx, WW, WH, rng, layer === 'bale' ? 16 : 0);
}

/** The walls' layers (WALL_LAYERS): alpha-tested, repeating along u, clamped up v. */
export function fieldWallTexture(cornCard: HTMLCanvasElement | null): THREE.DataArrayTexture {
  wallTex ??= arrayTexture(WALL_LAYERS.map((l) => wallCanvas(l, cornCard)), WW, WH, false);
  return wallTex;
}
