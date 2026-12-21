// The painted parts the attractions and the county's farms and places are built of: quads and triangles turned to face
// a side, boxes, pitched roofs, and the Atlas their bands are painted on. A leaf module (three, the geometry builder and
// the canvas helpers only), so city/attractions.ts and country/farms.ts, which draw with each other's models, both take
// these from here and never from one another at load.

import * as THREE from 'three';
import { Rng } from '../../core/rng';
import type { Rect } from '../../world/layout';
import { GeoBuilder, type RGB } from '../geo';
import { canvas, toTexture } from '../textures/misc';

export type V = readonly [number, number, number];

/** A quad facing `toward`: its winding put right, since the attractions are drawn from the front only. */
export function face(g: GeoBuilder, a: V, b: V, c: V, d: V, toward: V, color: RGB, uv: readonly number[] = [0, 0, 1, 0, 1, 1, 0, 1]): void {
  const n = [(b[1] - a[1]) * (c[2] - a[2]) - (b[2] - a[2]) * (c[1] - a[1]), (b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2]), (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])];
  if (n[0]! * toward[0] + n[1]! * toward[1] + n[2]! * toward[2] >= 0) g.quad(...a, ...b, ...c, ...d, uv, color);
  else g.quad(...d, ...c, ...b, ...a, [uv[6]!, uv[7]!, uv[4]!, uv[5]!, uv[2]!, uv[3]!, uv[0]!, uv[1]!], color);
}

export function tri(g: GeoBuilder, a: V, b: V, c: V, toward: V, color: RGB): void {
  const n = [(b[1] - a[1]) * (c[2] - a[2]) - (b[2] - a[2]) * (c[1] - a[1]), (b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2]), (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])];
  const uv = [0, 0, 1, 0, 0.5, 1];
  if (n[0]! * toward[0] + n[1]! * toward[1] + n[2]! * toward[2] >= 0) g.tri(...a, ...b, ...c, uv, color);
  else g.tri(...c, ...b, ...a, uv, color);
}

/** A box in one colour; `bottom` closes its underside, for trim that stands proud overhead (a cornice, a ledge, a ledger). */
export function boxC(g: GeoBuilder, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, color: RGB, bottom = false): void {
  g.box(x0, y0, z0, x1, y1, z1, { uv: { kind: 'world', scale: 4 }, color, bottom });
}

/**
 * A pitched roof over `r` from height `eaves` to `ridge`, its ridge along x (`alongX`) or z, overhanging by `over`, with
 * the gable triangles at its ends in `wall` colour.
 */
export function pitched(g: GeoBuilder, r: Rect, eaves: number, ridge: number, alongX: boolean, over: number, roof: RGB, wall: RGB | null): void {
  const { minX, minZ, maxX, maxZ } = r;
  if (alongX) {
    const cz = (minZ + maxZ) / 2;
    face(g, [minX - over, eaves, minZ - over], [maxX + over, eaves, minZ - over], [maxX + over, ridge, cz], [minX - over, ridge, cz], [0, 1, -1], roof);
    face(g, [minX - over, eaves, maxZ + over], [maxX + over, eaves, maxZ + over], [maxX + over, ridge, cz], [minX - over, ridge, cz], [0, 1, 1], roof);
    if (wall) for (const [x, s] of [[minX, -1], [maxX, 1]] as const) tri(g, [x, eaves, minZ], [x, eaves, maxZ], [x, ridge - 0.05, cz], [s, 0, 0], wall);
  } else {
    const cx = (minX + maxX) / 2;
    face(g, [minX - over, eaves, minZ - over], [minX - over, eaves, maxZ + over], [cx, ridge, maxZ + over], [cx, ridge, minZ - over], [-1, 1, 0], roof);
    face(g, [maxX + over, eaves, minZ - over], [maxX + over, eaves, maxZ + over], [cx, ridge, maxZ + over], [cx, ridge, minZ - over], [1, 1, 0], roof);
    if (wall) for (const [z, s] of [[minZ, -1], [maxZ, 1]] as const) tri(g, [minX, eaves, z], [maxX, eaves, z], [cx, ridge - 0.05, z], [0, 0, s], wall);
  }
}

/**
 * Everything the attractions draw shares one texture, a column of 1024 px wide bands (ATLAS_H tall in all), so they are
 * one draw: a white band under the vertex-coloured buildings, the painted boards, the hay and the stained glass. Its
 * twin, the glow texture, is black but for the glass, which lights up after dark (the signs' emissive, CityView.update).
 * Las Lomas County's farms and places paint their signs on atlases of their own (render/country/farms.ts and kit.ts),
 * `height` px tall, but for the places', which is `growing`.
 */
const ATLAS_H = 2048;
const GLOW_SHRINK = 4;
/** A growing atlas is a multiple of this tall (px), and no taller than GROWN_MAX, which three scales down to what a device can hold. */
const GROW_STEP = 512;
const GROWN_MAX = 16384;

export class Atlas {
  /** A growing atlas replaces its canvases with taller ones: take them once every band is painted. */
  canvas: HTMLCanvasElement;
  glowCanvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private glow: CanvasRenderingContext2D;
  private y = 0;
  /**
   * An atlas `height` px tall that fails the build when a band does not fit (a band that ran off drew as streaks of the edge's
   * colour). Its bands' v is measured against `span`: the canvas's own height, unless the atlas grows.
   */
  constructor(private height = ATLAS_H, private readonly span = height) {
    [this.canvas, this.ctx] = canvas(1024, this.height);
    // The glow only needs the glass's colours: a quarter of the size.
    [this.glowCanvas, this.glow] = this.glowOf();
  }

  /**
   * An atlas that is as tall as its bands need, a multiple of GROW_STEP px, up to GROWN_MAX, so that adding a board never
   * overflows it. A band's v is measured against GROWN_MAX, whatever the atlas ends up, and texture() maps it onto the canvas.
   */
  static growing(): Atlas {
    return new Atlas(GROW_STEP, GROWN_MAX);
  }

  /** A black glow canvas a quarter the size of the canvas. */
  private glowOf(): [HTMLCanvasElement, CanvasRenderingContext2D] {
    const [c, ctx] = canvas(1024 / GLOW_SHRINK, this.height / GLOW_SHRINK);
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, 1024 / GLOW_SHRINK, this.height / GLOW_SHRINK);
    return [c, ctx];
  }

  /** The canvases made tall enough for `rows` px, what was painted on them kept. */
  private grow(rows: number): void {
    this.height = Math.ceil(rows / GROW_STEP) * GROW_STEP;
    const [was, wasGlow] = [this.canvas, this.glowCanvas];
    [this.canvas, this.ctx] = canvas(1024, this.height);
    this.ctx.drawImage(was, 0, 0);
    [this.glowCanvas, this.glow] = this.glowOf();
    this.glow.drawImage(wasGlow, 0, 0);
  }

  /** A band `h` px tall drawn by `draw` (its origin at the band's top left), in the glow too if `lit`; its v range, bottom to top. */
  band(h: number, draw: (ctx: CanvasRenderingContext2D) => void, lit = false): [number, number] {
    if (this.y + h > this.span) throw new Error(`The atlas is full: a band of ${h} px at ${this.y} of ${this.span}`);
    if (this.y + h > this.height) this.grow(this.y + h);
    for (const ctx of lit ? [this.ctx, this.glow] : [this.ctx]) {
      ctx.save();
      if (ctx === this.glow) ctx.scale(1 / GLOW_SHRINK, 1 / GLOW_SHRINK);
      ctx.translate(0, this.y);
      draw(ctx);
      ctx.restore();
    }
    const v: [number, number] = [1 - (this.y + h) / this.span, 1 - this.y / this.span];
    this.y += h;
    return v;
  }

  /**
   * The atlas as a texture (its glow twin if `glow`), once every band is painted. A growing atlas is shorter than the
   * span its v is measured against, so its uvs are scaled from the span down to the canvas (all of them lie in the top of it).
   */
  texture(glow = false): THREE.CanvasTexture {
    const t = toTexture(glow ? this.glowCanvas : this.canvas, true, false);
    const k = this.span / this.height;
    t.repeat.set(1, k);
    t.offset.set(0, 1 - k);
    return t;
  }

  /** Stained glass: panes of saturated colour in dark lead. */
  glass(): [number, number] {
    const hues = ['#c0262d', '#2350b0', '#e0a92a', '#2e8b57', '#7b3fa0', '#d4622a'];
    const panes = Array.from({ length: 6 * 38 }, (_, i) => hues[new Rng(1888 + i).int(0, hues.length - 1)]!);
    return this.band(192, (ctx) => {
      ctx.fillStyle = '#16120e';
      ctx.fillRect(0, 0, 1024, 192);
      for (let r = 0; r < 6; r++) {
        for (let k = 0; k < 38; k++) {
          ctx.fillStyle = panes[r * 38 + k]!;
          ctx.fillRect(4 + k * 27, 4 + r * 31.5, 23, 27);
        }
      }
    }, true);
  }

  /** A board of painted text: lines of [text, size in px, colour] on `bg`; `lit` boards glow after dark in their letters (the glow's ground is black). */
  board(lines: ReadonlyArray<readonly [string, number, string]>, bg: string, h = 256, frame = '', lit = false): [number, number] {
    return this.band(h, (ctx) => {
      ctx.fillStyle = lit && ctx.canvas.width < 1024 ? '#000' : bg;
      ctx.fillRect(0, 0, 1024, h);
      if (frame) {
        ctx.strokeStyle = frame;
        ctx.lineWidth = 10;
        ctx.strokeRect(10, 10, 1004, h - 20);
      }
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const total = lines.reduce((sum, l) => sum + l[1] * 1.15, 0);
      let y = (h - total) / 2;
      for (const [text, size, color] of lines) {
        let px = size;
        ctx.font = `700 ${px}px Anton, Impact, "Arial Black", sans-serif`;
        while (ctx.measureText(text).width > 960 && px > 20) {
          px -= 4;
          ctx.font = `700 ${px}px Anton, Impact, "Arial Black", sans-serif`;
        }
        ctx.fillStyle = color;
        ctx.fillText(text, 512, y + (size * 1.15) / 2);
        y += size * 1.15;
      }
    }, lit);
  }

  /** Hay bales in rows seen from above: golden straw, twine across each bale, dark seams between them. */
  hay(): [number, number] {
    const rng = new Rng(52);
    const H = 384;
    return this.band(H, (ctx) => {
      ctx.fillStyle = '#5e4a22';
      ctx.fillRect(0, 0, 1024, H);
      for (let row = 0; row < 12; row++) {
        for (let k = -1; k < 4; k++) {
          const x = k * 300 + (row % 2) * 150;
          const y = row * (H / 12);
          ctx.fillStyle = `rgb(${200 + rng.int(-14, 14)},${168 + rng.int(-14, 14)},${84 + rng.int(-10, 10)})`;
          ctx.fillRect(x + 4, y + 3, 292, H / 12 - 6);
          ctx.strokeStyle = 'rgba(120,90,40,0.6)';
          ctx.lineWidth = 1;
          for (let n = 0; n < 50; n++) {
            const sx = x + rng.range(8, 290);
            const sy = y + rng.range(5, H / 12 - 5);
            ctx.beginPath();
            ctx.moveTo(sx, sy);
            ctx.lineTo(sx + rng.range(-8, 8), sy + rng.range(-2, 2));
            ctx.stroke();
          }
          ctx.fillStyle = '#7a5a2c';
          for (const tx of [x + 95, x + 200]) ctx.fillRect(tx, y + 3, 4, H / 12 - 6);
        }
      }
    });
  }
}
