// Procedurally generated canvas textures: the storefront atlas.

import * as THREE from 'three';
import { Rng } from '../../core/rng';
import { canvas, toTexture } from './misc';

// ---------------------------------------------------------------------------
// Storefront atlas: the street-level ground floors (shops, lobbies, the bank, loading bays and
// house fronts). One 2048x1360 colour canvas and matching emissive and interior canvases hold 32 cells of
// 256x336 px in four rows of eight, plus a 16 px strip of swatches along the bottom: 19 shop fronts, ten
// lobby, bank, loading-bay and house fronts, two cells of blade-sign faces and one of street-number digits.
// The interior canvas holds what is seen through each cell's glass; its alpha is the see-through mask
// (1 open glass, DISPLAY_ALPHA where a thing stands in the window, 0 solid). The storefront shader shows it as
// a room behind the glass that shifts with the view.
// Each cell is drawn for a physical frontage (CELL_DESIGN, in metres) and squeezed into its
// square-ish slot, so text and shapes come out undistorted on a quad of that size.

const ATLAS_W = 2048;
const ATLAS_H = 1360;
const ATLAS_COLS = 8;
const ATLAS_ROWS = 4;
const CELL_PX_W = 256;
const CELL_PX_H = 336;
const SWATCH_Y = ATLAS_ROWS * CELL_PX_H;
const SWATCH_PX_W = 256;
const SWATCH_PX_H = ATLAS_H - SWATCH_Y;
/**
 * Each cell is drawn this many pixels inside its slot and its edge pixels are then extruded into
 * the gap, so the first mip levels sample the cell's own border rather than its neighbour's.
 */
const CELL_GUTTER = 4;
/** Pixels trimmed from a swatch's edges when it is sampled. */
const SWATCH_INSET = 4;
/** Interior alpha of a thing standing in a display window (the glass is 1, a solid part 0). */
export const DISPLAY_ALPHA = 0.66;

/** Atlas cells after the shop fronts (cells 0 to SHOP_CELLS - 1). */
export const CELLS = {
  lobbyRevolving: 19,
  lobbyDoors: 20,
  lobbyGlass: 21,
  bank: 22,
  rollup: 23,
  houseDoorA: 24,
  houseDoorB: 25,
  houseWindows: 26,
  lobbyLounge: 27,
  lobbyGallery: 28,
  /** Two cells of blade-sign faces, eight to a cell. */
  blades: 29,
  /** The digits 0-9 for the street numbers the shader paints on transoms. */
  digits: 31,
} as const;
/** Cells in the atlas grid: every slot of its four rows. */
export const ATLAS_CELLS = ATLAS_COLS * ATLAS_ROWS;
export const ATLAS_SIZE = { w: ATLAS_W, h: ATLAS_H, cols: ATLAS_COLS, cellW: CELL_PX_W, cellH: CELL_PX_H } as const;
/** The plain lobby glass cells, used in turn along a lobby wall. */
export const LOBBY_GLASS = [CELLS.lobbyGlass, CELLS.lobbyLounge, CELLS.lobbyGallery] as const;

/**
 * The room seen through a cell's glass: its window rectangle in the cell (metres from the cell's top left, as the
 * cell is drawn) and the room's depth behind the glass (m). Cells without one show their glass flat.
 */
export interface InteriorRoom {
  x: number;
  y: number;
  w: number;
  h: number;
  depth: number;
  design: { w: number; h: number };
}
export const INTERIORS: Record<number, InteriorRoom> = {};

/** UV rectangle [u0, v0, u1, v1] of a cell's room window (see storefrontUv). */
export function interiorUv(cell: number): [number, number, number, number] | null {
  const room = INTERIORS[cell];
  if (!room) return null;
  return cellPartUv(cell, room.design, room);
}

/** UV rectangle [u0, v0, u1, v1] of a rectangle in metres (from the top left) on a cell drawn for `design`. */
export function cellPartUv(cell: number, design: { w: number; h: number }, r: { x: number; y: number; w: number; h: number }): [number, number, number, number] {
  const c = cellRect(cell);
  const sx = c.w / design.w;
  const sy = c.h / design.h;
  const x0 = c.x + r.x * sx;
  const x1 = c.x + (r.x + r.w) * sx;
  const yTop = c.y + r.y * sy;
  const yBot = c.y + (r.y + r.h) * sy;
  return [x0 / ATLAS_W, 1 - yBot / ATLAS_H, x1 / ATLAS_W, 1 - yTop / ATLAS_H];
}
export const SWATCHES = { gunFascia: 0 } as const;

/** Frontage (width, height in metres) each kind of cell is drawn for. */
export const CELL_DESIGN = {
  shop: { w: 6.5, h: 4.5 },
  lobby: { w: 6.5, h: 6.5 },
  rollup: { w: 6.5, h: 5 },
  house: { w: 6.5, h: 3 },
} as const;
/** Fraction of a shop cell's height, from the top, taken by the cornice and fascia sign. */
export const SHOP_FASCIA_FRAC = 1.05 / CELL_DESIGN.shop.h;
/** Distance (metres) from the top of a shop cell down to where its awning attaches, just above the display window. */
export const SHOP_AWNING_TOP = 1.0;
/** The shop name and tagline on the fascia board (0.1-0.95 m from the top): centre and type height (m). */
const SHOP_NAME = { y: 0.42, h: 0.48 } as const;
const SHOP_TAG = { y: 0.78, h: 0.24 } as const;
/** The fascia board of every shop cell (metres from the cell's top left). */
export const SHOP_BOARD = { x: 0.12, y: 0.1, w: CELL_DESIGN.shop.w - 0.24, h: 0.85 } as const;
/** The display window of a shop cell: its top and height (m); it runs SHOP_WINDOW_W m from 0.45 m off the side away from the door. */
const SHOP_WIN = { y: SHOP_AWNING_TOP + 0.15, h: 2.55 } as const;
const SHOP_WINDOW_W = CELL_DESIGN.shop.w - 2.2;
/** House door centres (fraction of the cell width); DOOR_U below has every door. */
const HOUSE_DOOR_U = { a: 0.3, b: 0.5 } as const;
/** A shop door is this wide (metres), its left edge SHOP_DOOR_INSET from the cell edge on its side. */
const SHOP_DOOR_W = 1.0;
const SHOP_DOOR_INSET = 0.5;
/** A shop door leaf's height (m, frame included) on the 4.5 m shop band; the transom fills the rest up to the window head. */
export const SHOP_DOOR_H = 2.25;
/** A house door's sill stands this far above the bottom of the cell (a porch deck meets it). */
export const HOUSE_SILL = 0.3;
/** A blade sign's face (m): every face is drawn for this size, four across and two down a cell. */
export const BLADE_SIZE = { w: 0.5, h: 1.2 } as const;

/** Opening hours: from `open` to `close` (hours; past 24 runs into the next morning, 0-24 never shuts). */
export interface ShopHours {
  open: number;
  close: number;
  /** Share of fronts of the kind that pull a shutter or grille down over the glass while shut at night. */
  shutter: number;
}

export interface ShopFront {
  name: string;
  tag: string;
  /** Awning fabric colour (packed RGB); -1 when the shop has no awning. */
  awning: number;
  /** More common on the beachfront. */
  beach: boolean;
  hours: ShopHours;
  /** In the plan's pools (the gun shops' front is drawn only on their own buildings). */
  street: boolean;
  /** Hangs a blade sign over the pavement on some fronts. */
  blade: boolean;
}

/**
 * The room behind a shop's glass as the High tier's shader draws it (RoomPattern on the back wall, a floor, a ceiling
 * and a counter or case), all in metres from the window's lower left corner; the colours are packed sRGB.
 */
export interface RoomLook {
  pattern: number;
  wall: number;
  floor: readonly [number, number];
  /** 0 tiles in a check, 1 boards, 2 plain with a fleck. */
  floorKind: number;
  /** 0 light panels, 1 downlights, 2 pendants, 3 strips of coloured light. */
  ceil: number;
  /** Three colours of the goods. */
  palette: readonly [number, number, number];
  /** A counter, case or table: from x0 to x1 (fractions of the window's width), z0 to z1 m in, h m tall. */
  counter: { x0: number; x1: number; z0: number; z1: number; h: number; color: number; top: number } | null;
  /** The display bed under the window. */
  bed: number;
  light: number;
}

/** What the back wall of a room shows (RoomLook.pattern); the shader has one branch for each. */
export const ROOM_PATTERN = { boxes: 0, bottles: 1, machines: 2, hanging: 3, frames: 4, boards: 5, cabinets: 6, racks: 7, backbar: 8, menu: 9, lobby: 10 } as const;

/** Pixel rectangle a cell's content is drawn into (its slot minus the gutter). */
function cellRect(cell: number): { x: number; y: number; w: number; h: number } {
  const col = cell % ATLAS_COLS;
  const row = Math.floor(cell / ATLAS_COLS);
  return { x: col * CELL_PX_W + CELL_GUTTER, y: row * CELL_PX_H + CELL_GUTTER, w: CELL_PX_W - 2 * CELL_GUTTER, h: CELL_PX_H - 2 * CELL_GUTTER };
}

/** UV rectangle [u0, v0, u1, v1] (v0 at the bottom) of an atlas cell, optionally only the part from `fromTop` to `toTop` (fractions of its height). */
export function storefrontUv(cell: number, fromTop = 0, toTop = 1): [number, number, number, number] {
  const r = cellRect(cell);
  const yTop = r.y + fromTop * r.h;
  const yBot = r.y + toTop * r.h;
  return [r.x / ATLAS_W, 1 - yBot / ATLAS_H, (r.x + r.w) / ATLAS_W, 1 - yTop / ATLAS_H];
}

/** UV rectangle of a solid swatch from the bottom strip. */
export function swatchUv(index: number): [number, number, number, number] {
  const x0 = index * SWATCH_PX_W + SWATCH_INSET;
  const x1 = (index + 1) * SWATCH_PX_W - SWATCH_INSET;
  return [x0 / ATLAS_W, 1 - (SWATCH_Y + SWATCH_PX_H - SWATCH_INSET) / ATLAS_H, x1 / ATLAS_W, 1 - (SWATCH_Y + SWATCH_INSET) / ATLAS_H];
}

/** Pixel rectangle of blade face `slot` (0-15): four across and two down each of the two blade cells, 2 px apart. */
function bladeRect(slot: number): { x: number; y: number; w: number; h: number } {
  const c = cellRect(CELLS.blades + Math.floor(slot / 8));
  const k = slot % 8;
  const w = c.w / 4;
  const h = c.h / 2;
  return { x: c.x + (k % 4) * w + 1, y: c.y + Math.floor(k / 4) * h + 1, w: w - 2, h: h - 2 };
}

/** UV rectangle of a shop's blade-sign face, or null for a shop without one. */
export function bladeUv(shop: number): [number, number, number, number] | null {
  const slot = BLADE_SLOT[shop];
  if (slot === undefined) return null;
  const r = bladeRect(slot);
  return [r.x / ATLAS_W, 1 - (r.y + r.h) / ATLAS_H, (r.x + r.w) / ATLAS_W, 1 - r.y / ATLAS_H];
}

/** The digits' strip in its cell: ten glyphs side by side, each DIGIT_PX wide, over the cell's top DIGIT_PX_H rows. */
const DIGIT_PX = 24;
const DIGIT_PX_H = 40;
/** UV of the digit strip: u of glyph 0's left edge, the v of its top and bottom, and one glyph's width in u. */
export function digitUv(): { u0: number; v0: number; v1: number; du: number } {
  const c = cellRect(CELLS.digits);
  return { u0: c.x / ATLAS_W, v0: 1 - (c.y + DIGIT_PX_H) / ATLAS_H, v1: 1 - c.y / ATLAS_H, du: DIGIT_PX / ATLAS_W };
}

/** Copies the outermost pixel rows and columns of a rectangle outwards over `pad` pixels. */
function extrude(c: CanvasRenderingContext2D, src: HTMLCanvasElement, x: number, y: number, w: number, h: number, pad: number): void {
  c.drawImage(src, x, y, w, 1, x, y - pad, w, pad);
  c.drawImage(src, x, y + h - 1, w, 1, x, y + h, w, pad);
  c.drawImage(src, x, y - pad, 1, h + 2 * pad, x - pad, y - pad, pad, h + 2 * pad);
  c.drawImage(src, x + w - 1, y - pad, 1, h + 2 * pad, x + w, y - pad, pad, h + 2 * pad);
}

const ANTON = 'Anton, Impact, "Arial Black", sans-serif';
const RAJDHANI = 'Rajdhani, "Arial Narrow", sans-serif';
const SERIF = 'Georgia, "Times New Roman", serif';
/**
 * Atlas text is drawn this many times larger, unsqueezed, into a scratch canvas and then scaled into
 * its slot with smoothing. Drawn straight into the squeezed slot, the canvas put each glyph of small
 * text on a whole pixel, so taglines came out unevenly spaced ('H ERO WOR SHIP').
 */
const TEXT_SUPERSAMPLE = 4;
let textScratch: HTMLCanvasElement | null = null;

/** How a string is inked: filled, or stroked as a tube `tube` m wide (neon), with an optional outline round the fill. */
interface Ink {
  weight?: string;
  blur?: number;
  blurColor?: string;
  tube?: number;
  outline?: { w: number; color: string };
}

/** Packed or '#rrggbb' colour scaled by k, as '#rrggbb'. */
function shade(col: number | string, k: number): string {
  const v = typeof col === 'number' ? col : parseInt(col.slice(1), 16);
  const ch = (s: number) => Math.max(0, Math.min(255, Math.round(((v >> s) & 255) * k)));
  return `#${((ch(16) << 16) | (ch(8) << 8) | ch(0)).toString(16).padStart(6, '0')}`;
}

/** Draws in metres (y down from the top of the frontage) into one atlas slot. */
class Painter {
  readonly sx: number;
  readonly sy: number;

  constructor(
    readonly c: CanvasRenderingContext2D,
    readonly x0: number,
    readonly y0: number,
    readonly mw: number,
    readonly mh: number,
    pw = CELL_PX_W,
    ph = CELL_PX_H,
  ) {
    this.sx = pw / mw;
    this.sy = ph / mh;
  }

  x(m: number): number {
    return this.x0 + m * this.sx;
  }

  y(m: number): number {
    return this.y0 + m * this.sy;
  }

  rect(x: number, y: number, w: number, h: number, fill: string | CanvasGradient): void {
    this.c.fillStyle = fill;
    this.c.fillRect(this.x(x), this.y(y), w * this.sx, h * this.sy);
  }

  /** A rectangle's outline `lw` m wide, inside its edges. */
  frame(x: number, y: number, w: number, h: number, lw: number, fill: string): void {
    this.rect(x, y, w, lw, fill);
    this.rect(x, y + h - lw, w, lw, fill);
    this.rect(x, y, lw, h, fill);
    this.rect(x + w - lw, y, lw, h, fill);
  }

  /** Vertical gradient over a rectangle. */
  vgrad(x: number, y: number, w: number, h: number, stops: ReadonlyArray<readonly [number, string]>): void {
    const g = this.c.createLinearGradient(0, this.y(y), 0, this.y(y + h));
    for (const [t, col] of stops) g.addColorStop(t, col);
    this.rect(x, y, w, h, g);
  }

  ellipse(cx: number, cy: number, rx: number, ry: number, fill: string): void {
    this.c.fillStyle = fill;
    this.c.beginPath();
    this.c.ellipse(this.x(cx), this.y(cy), Math.max(0.5, rx * this.sx), Math.max(0.5, ry * this.sy), 0, 0, Math.PI * 2);
    this.c.fill();
  }

  /** A circle in metres (an ellipse in the squeezed slot). */
  circle(cx: number, cy: number, r: number, fill: string): void {
    this.ellipse(cx, cy, r, r, fill);
  }

  /** A ring of radius r, lw m wide. */
  ring(cx: number, cy: number, r: number, lw: number, stroke: string): void {
    const c = this.c;
    c.strokeStyle = stroke;
    c.lineWidth = Math.max(1, lw * this.sy);
    c.beginPath();
    c.ellipse(this.x(cx), this.y(cy), Math.max(0.5, r * this.sx), Math.max(0.5, r * this.sy), 0, 0, Math.PI * 2);
    c.stroke();
  }

  poly(pts: ReadonlyArray<readonly [number, number]>, fill: string): void {
    const c = this.c;
    c.fillStyle = fill;
    c.beginPath();
    pts.forEach(([x, y], k) => (k === 0 ? c.moveTo(this.x(x), this.y(y)) : c.lineTo(this.x(x), this.y(y))));
    c.closePath();
    c.fill();
  }

  line(xa: number, ya: number, xb: number, yb: number, width: number, stroke: string): void {
    const c = this.c;
    c.strokeStyle = stroke;
    c.lineWidth = Math.max(1, width * this.sy);
    c.lineCap = 'round';
    c.beginPath();
    c.moveTo(this.x(xa), this.y(ya));
    c.lineTo(this.x(xb), this.y(yb));
    c.stroke();
  }

  /** Radial glow (for lamps on the emissive canvas). */
  glow(cx: number, cy: number, r: number, color: string): void {
    const c = this.c;
    c.save();
    c.translate(this.x(cx), this.y(cy));
    c.scale(this.sx / this.sy, 1);
    const g = c.createRadialGradient(0, 0, 0, 0, 0, r * this.sy);
    g.addColorStop(0, color);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    c.fillStyle = g;
    c.fillRect(-r * this.sy, -r * this.sy, 2 * r * this.sy, 2 * r * this.sy);
    c.restore();
  }

  /** Text centred at (cx, cy), `h` metres tall, shrunk to fit `maxW` metres (supersampled, see TEXT_SUPERSAMPLE). */
  text(t: string, cx: number, cy: number, h: number, font: string, fill: string, maxW: number, weight = '400', blur = 0, blurColor = fill): void {
    this.ink(t, cx, cy, h, font, fill, maxW, { weight, blur, blurColor });
  }

  /** Text as `text`, inked as `ink` says. */
  ink(t: string, cx: number, cy: number, h: number, font: string, fill: string, maxW: number, ink: Ink = {}): void {
    const k = TEXT_SUPERSAMPLE;
    const weight = ink.weight ?? '400';
    const squeeze = this.sx / this.sy;
    textScratch ??= document.createElement('canvas');
    const s = textScratch;
    let sc = s.getContext('2d');
    if (!sc) return;
    let size = h * this.sy;
    sc.font = `${weight} ${size * k}px ${font}`;
    while ((sc.measureText(t).width / k) * squeeze > maxW * this.sx && size > 6) {
      size *= 0.92;
      sc.font = `${weight} ${size * k}px ${font}`;
    }
    sc.textAlign = 'center';
    sc.textBaseline = 'middle';
    const m = sc.measureText(t);
    const fs = size * k;
    const lw = ((ink.tube ?? 0) + 2 * (ink.outline?.w ?? 0)) * this.sy * k;
    // Ink extents from the centre point.
    const left = m.actualBoundingBoxLeft;
    const right = m.actualBoundingBoxRight;
    const up = m.actualBoundingBoxAscent;
    const down = m.actualBoundingBoxDescent;
    const pad = 2 * k + lw;
    // Resizing clears the scratch canvas and resets its state.
    s.width = Math.max(1, Math.ceil(left + right + 2 * pad));
    s.height = Math.max(1, Math.ceil(up + down + 2 * pad));
    sc = s.getContext('2d')!;
    sc.font = `${weight} ${fs}px ${font}`;
    sc.textAlign = 'center';
    sc.textBaseline = 'middle';
    sc.lineJoin = 'round';
    if (ink.outline) {
      sc.strokeStyle = ink.outline.color;
      sc.lineWidth = 2 * ink.outline.w * this.sy * k;
      sc.strokeText(t, pad + left, pad + up);
    }
    if (ink.tube) {
      sc.strokeStyle = fill;
      sc.lineWidth = ink.tube * this.sy * k;
      sc.strokeText(t, pad + left, pad + up);
    } else {
      sc.fillStyle = fill;
      sc.fillText(t, pad + left, pad + up);
    }
    const c = this.c;
    c.save();
    c.imageSmoothingEnabled = true;
    c.imageSmoothingQuality = 'high';
    if (ink.blur && ink.blur > 0) {
      c.shadowColor = ink.blurColor ?? fill;
      c.shadowBlur = ink.blur;
    }
    c.drawImage(s, this.x(cx) - ((pad + left) / k) * squeeze, this.y(cy) - (pad + up) / k, (s.width / k) * squeeze, s.height / k);
    c.restore();
  }

  /** Small random specks for weathering (cheap stand-in for per-pixel noise). */
  speckle(x: number, y: number, w: number, h: number, rng: Rng, n: number, dark: string, light: string): void {
    for (let i = 0; i < n; i++) {
      this.c.fillStyle = rng.chance(0.5) ? dark : light;
      this.c.fillRect(this.x(x + rng.next() * w), this.y(y + rng.next() * h), rng.range(1, 3), rng.range(1, 2));
    }
  }
}

/** A colour painter and an emissive painter over the same slot. */
interface Pair {
  m: Painter;
  e: Painter;
  /** The interior canvas (what is seen through the glass, alpha = see-through). */
  i: Painter;
  /** The mask of what stands in the display window (anything drawn on it). */
  d: Painter;
  rng: Rng;
  cell: number;
}

/** Copies what has been painted so far in a window rectangle onto the interior canvas and registers the room. */
function room(p: Pair, x: number, y: number, w: number, h: number, depth: number, design: { w: number; h: number }): void {
  const { m, i } = p;
  const px = m.x(x);
  const py = m.y(y);
  const pw = w * m.sx;
  const ph = h * m.sy;
  i.c.clearRect(px, py, pw, ph);
  i.c.drawImage(m.c.canvas, px, py, pw, ph, px, py, pw, ph);
  INTERIORS[p.cell] = { x, y, w, h, depth, design };
  // What stands in the window keeps its colour on the interior canvas at DISPLAY_ALPHA.
  i.c.save();
  i.c.globalCompositeOperation = 'destination-out';
  i.c.globalAlpha = 1 - DISPLAY_ALPHA;
  i.c.drawImage(p.d.c.canvas, px, py, pw, ph, px, py, pw, ph);
  i.c.restore();
}

/** Draws something standing in the display window: on the colour and emissive canvases, and its shape on the mask. */
function display(p: Pair, draw: (q: Pair) => void): void {
  draw(p);
  draw({ ...p, m: p.d, e: sink(p.e), i: sink(p.i) });
}

/** A painter over a scratch canvas nobody reads, with the geometry of `like`. */
let sinkCanvas: CanvasRenderingContext2D | null = null;
function sink(like: Painter): Painter {
  sinkCanvas ??= canvas(ATLAS_W, ATLAS_H)[1];
  return new Painter(sinkCanvas, like.x0, like.y0, like.mw, like.mh, like.mw * like.sx, like.mh * like.sy);
}

/** Something in front of the glass (a bar, a shutter, a sign): not see-through. */
function cut(p: Pair, x: number, y: number, w: number, h: number): void {
  p.i.c.clearRect(p.i.x(x), p.i.y(y), w * p.i.sx, h * p.i.sy);
}

/** How a shop's fascia is lettered: a painted board, cut-out letters lit from behind, a lit box, or neon tubes. */
type SignStyle = 'painted' | 'cutout' | 'lightbox' | 'neon';

interface ShopDesign extends ShopFront {
  board: string;
  letters: string;
  neon: string;
  trim: string;
  interior: string;
  light: string;
  doorLeft: boolean;
  style: SignStyle;
  grille?: boolean;
  /** Fraction of the display window covered by a lowered roll shutter. */
  shutter?: number;
  /** The shop's mark beside its name: centred at (cx, cy), about s m across. */
  logo: (p: Painter, cx: number, cy: number, s: number, col: string) => void;
  /** Lettering on the glass, in the pane away from the door. */
  glass?: string;
  /** A roller blind down from the window head over this fraction of it. */
  blind?: number;
  /** The neon OPEN sign hangs in the window. */
  open?: boolean;
  room: RoomLook;
  /** The back of the room behind the window (shelves, machines, a counter) as Medium and the far view see it. */
  goods: (p: Pair, x: number, y: number, w: number, h: number) => void;
  /** What stands in the window, nearest the glass. */
  show?: (p: Pair, x: number, y: number, w: number, h: number) => void;
  /** Drawn last, over the window's centre bar, grille and shutter: a sign that has to stay readable. */
  sign?: (p: Pair, x: number, y: number, w: number, h: number) => void;
}

/**
 * A neon sign in a display window (`win`: its left, top and width): centred in the right-hand pane, clear
 * of the centre bar, `cy` m down from the window's top, `sw` x `sh` m, a neon rim round a dark plate with
 * `text` `size` m tall on it.
 */
function windowSign(p: Pair, win: { x: number; y: number; w: number }, cy: number, sw: number, sh: number, text: string, size: number, neon: string, plate: string): void {
  const { m, e } = p;
  const cx = win.x + win.w * 0.75;
  const y = win.y + cy;
  const rim = 0.03;
  cut(p, cx - sw / 2, y - sh / 2, sw, sh);
  m.rect(cx - sw / 2, y - sh / 2, sw, sh, neon);
  m.rect(cx - sw / 2 + rim, y - sh / 2 + rim, sw - 2 * rim, sh - 2 * rim, plate);
  e.rect(cx - sw / 2, y - sh / 2, sw, sh, shade(neon, 0.7));
  e.rect(cx - sw / 2 + rim, y - sh / 2 + rim, sw - 2 * rim, sh - 2 * rim, '#000');
  m.text(text, cx, y, size, ANTON, neon, sw - 0.2);
  e.text(text, cx, y, size, ANTON, neon, sw - 0.2, '400', 3);
}

/** The neon OPEN sign of every shop that hangs one (metres on its cell): the shader lights it while the shop is open. */
export const OPEN_SIGN: Record<number, { x: number; y: number; w: number; h: number }> = {};

/** A neon OPEN sign hung inside the glass, its tubes on a clear backing; registered in OPEN_SIGN. */
function openSign(p: Pair, cx: number, cy: number, col: string): void {
  const { m, e } = p;
  const w = 0.78;
  const h = 0.34;
  OPEN_SIGN[p.cell] = { x: cx - w / 2, y: cy - h / 2, w, h };
  cut(p, cx - w / 2, cy - h / 2, w, h);
  m.rect(cx - w / 2, cy - h / 2, w, h, 'rgba(20,20,24,0.85)');
  m.ink('OPEN', cx, cy + 0.01, 0.22, ANTON, col, w - 0.14, { tube: 0.022 });
  e.ink('OPEN', cx, cy + 0.01, 0.22, ANTON, col, w - 0.14, { tube: 0.026, blur: 2 });
  // The tubes' rectangle round the word.
  m.frame(cx - w / 2 + 0.03, cy - h / 2 + 0.03, w - 0.06, h - 0.06, 0.018, col);
  e.frame(cx - w / 2 + 0.03, cy - h / 2 + 0.03, w - 0.06, h - 0.06, 0.02, shade(col, 0.8));
}

/** Shelves of goods along a back wall: `rows` boards, each holding `n` items drawn by `item` (x, y of its foot, width). */
function shelves(m: Painter, x: number, w: number, y0: number, y1: number, rows: number, n: number, board: string, item: (m: Painter, cx: number, foot: number, iw: number, k: number) => void): void {
  const step = (y1 - y0) / rows;
  for (let r = 0; r < rows; r++) {
    const sy = y0 + (r + 1) * step;
    m.rect(x + 0.05, sy, w - 0.1, 0.045, board);
    m.rect(x + 0.05, sy + 0.045, w - 0.1, 0.02, 'rgba(0,0,0,0.25)');
    for (let k = 0; k < n; k++) item(m, x + 0.12 + ((w - 0.24) * (k + 0.5)) / n, sy, (w - 0.24) / n, k + r * 7);
  }
}

/** Downlights along the top of a window's room, on the colour and the emissive canvases. */
function ceilingLights(p: Pair, x: number, y: number, w: number, n: number, light: string): void {
  for (let k = 0; k < n; k++) {
    const lx = x + ((k + 0.5) * w) / n;
    p.m.rect(lx - 0.22, y + 0.06, 0.44, 0.045, '#fffbea');
    p.e.rect(lx - 0.22, y + 0.06, 0.44, 0.045, light);
    p.e.glow(lx, y + 0.12, 0.5, `${shade(light, 0.45)}`);
  }
}

// --- Logo marks: plain shapes of our own, one per kind of shop. ---------------------------------------------------

const LOGO = {
  ring: (p: Painter, cx: number, cy: number, s: number, col: string) => {
    p.ring(cx, cy, s * 0.32, s * 0.2, col);
    p.circle(cx + s * 0.12, cy - s * 0.18, s * 0.05, col);
  },
  balls: (p: Painter, cx: number, cy: number, s: number, col: string) => {
    p.rect(cx - s * 0.42, cy - s * 0.46, s * 0.84, s * 0.07, col);
    for (const [dx, dy] of [[-0.25, 0.12], [0.25, 0.12], [0, 0.34]] as const) {
      p.line(cx + dx * s, cy - s * 0.4, cx + dx * s, cy + (dy - 0.16) * s, s * 0.03, col);
      p.circle(cx + dx * s, cy + dy * s, s * 0.17, col);
    }
  },
  bubbles: (p: Painter, cx: number, cy: number, s: number, col: string) => {
    p.ring(cx - s * 0.08, cy + s * 0.08, s * 0.28, s * 0.08, col);
    p.ring(cx + s * 0.28, cy - s * 0.24, s * 0.12, s * 0.05, col);
    p.circle(cx + s * 0.06, cy - s * 0.36, s * 0.06, col);
  },
  taco: (p: Painter, cx: number, cy: number, s: number, col: string) => {
    // A carton of fries with its curds on top.
    p.poly([[cx - s * 0.4, cy], [cx + s * 0.4, cy], [cx + s * 0.28, cy + s * 0.45], [cx - s * 0.28, cy + s * 0.45]], col);
    for (let k = 0; k < 5; k++) p.rect(cx - s * 0.3 + k * s * 0.13, cy - s * (k % 2 ? 0.42 : 0.3), s * 0.08, s * (k % 2 ? 0.4 : 0.28), col);
    for (let k = 0; k < 3; k++) p.circle(cx - s * 0.2 + k * s * 0.2, cy - s * 0.06, s * 0.08, col);
  },
  shield: (p: Painter, cx: number, cy: number, s: number, col: string) => {
    p.poly([[cx - s * 0.36, cy - s * 0.42], [cx + s * 0.36, cy - s * 0.42], [cx + s * 0.36, cy], [cx, cy + s * 0.44], [cx - s * 0.36, cy]], col);
  },
  wave: (p: Painter, cx: number, cy: number, s: number, col: string) => {
    p.c.strokeStyle = col;
    p.c.lineWidth = Math.max(1, s * 0.12 * p.sy);
    p.c.beginPath();
    p.c.moveTo(p.x(cx - s * 0.45), p.y(cy + s * 0.3));
    p.c.quadraticCurveTo(p.x(cx - s * 0.1), p.y(cy - s * 0.5), p.x(cx + s * 0.4), p.y(cy - s * 0.15));
    p.c.stroke();
    p.circle(cx + s * 0.18, cy - s * 0.04, s * 0.1, col);
  },
  stick: (p: Painter, cx: number, cy: number, s: number, col: string) => {
    p.rect(cx - s * 0.4, cy + s * 0.18, s * 0.8, s * 0.22, col);
    p.line(cx, cy + s * 0.18, cx + s * 0.08, cy - s * 0.25, s * 0.07, col);
    p.circle(cx + s * 0.08, cy - s * 0.3, s * 0.14, col);
  },
  bottle: (p: Painter, cx: number, cy: number, s: number, col: string) => {
    p.rect(cx - s * 0.17, cy - s * 0.1, s * 0.34, s * 0.55, col);
    p.poly([[cx - s * 0.17, cy - s * 0.1], [cx - s * 0.06, cy - s * 0.28], [cx + s * 0.06, cy - s * 0.28], [cx + s * 0.17, cy - s * 0.1]], col);
    p.rect(cx - s * 0.06, cy - s * 0.46, s * 0.12, s * 0.2, col);
  },
  cross: (p: Painter, cx: number, cy: number, s: number, col: string) => {
    p.rect(cx - s * 0.42, cy - s * 0.14, s * 0.84, s * 0.28, col);
    p.rect(cx - s * 0.14, cy - s * 0.42, s * 0.28, s * 0.84, col);
  },
  polish: (p: Painter, cx: number, cy: number, s: number, col: string) => {
    p.ellipse(cx, cy + s * 0.2, s * 0.26, s * 0.24, col);
    p.rect(cx - s * 0.09, cy - s * 0.45, s * 0.18, s * 0.45, col);
  },
  cup: (p: Painter, cx: number, cy: number, s: number, col: string) => {
    p.poly([[cx - s * 0.34, cy - s * 0.05], [cx + s * 0.26, cy - s * 0.05], [cx + s * 0.18, cy + s * 0.4], [cx - s * 0.26, cy + s * 0.4]], col);
    p.ring(cx + s * 0.3, cy + s * 0.12, s * 0.1, s * 0.05, col);
    for (const dx of [-0.14, 0.06]) p.line(cx + dx * s, cy - s * 0.15, cx + (dx + 0.06) * s, cy - s * 0.42, s * 0.05, col);
  },
  slice: (p: Painter, cx: number, cy: number, s: number, col: string) => {
    p.poly([[cx - s * 0.4, cy - s * 0.32], [cx + s * 0.4, cy - s * 0.32], [cx, cy + s * 0.45]], col);
    p.rect(cx - s * 0.42, cy - s * 0.42, s * 0.84, s * 0.1, col);
  },
  disc: (p: Painter, cx: number, cy: number, s: number, col: string) => {
    p.ring(cx, cy, s * 0.3, s * 0.2, col);
    p.circle(cx, cy, s * 0.04, col);
  },
  handset: (p: Painter, cx: number, cy: number, s: number, col: string) => {
    p.rect(cx - s * 0.2, cy - s * 0.42, s * 0.4, s * 0.84, col);
    p.rect(cx - s * 0.14, cy - s * 0.34, s * 0.28, s * 0.56, 'rgba(0,0,0,0.45)');
  },
  star: (p: Painter, cx: number, cy: number, s: number, col: string) => {
    const pts: Array<[number, number]> = [];
    for (let k = 0; k < 10; k++) {
      const a = -Math.PI / 2 + (k * Math.PI) / 5;
      const r = k % 2 ? s * 0.19 : s * 0.46;
      pts.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]);
    }
    p.poly(pts, col);
  },
  hero: (p: Painter, cx: number, cy: number, s: number, col: string) => {
    p.ellipse(cx, cy - s * 0.16, s * 0.46, s * 0.16, col);
    p.rect(cx - s * 0.44, cy - s * 0.02, s * 0.88, s * 0.08, col);
    p.ellipse(cx, cy + s * 0.2, s * 0.46, s * 0.13, col);
  },
  glass: (p: Painter, cx: number, cy: number, s: number, col: string) => {
    p.poly([[cx - s * 0.38, cy - s * 0.38], [cx + s * 0.38, cy - s * 0.38], [cx, cy + s * 0.04]], col);
    p.rect(cx - s * 0.03, cy, s * 0.06, s * 0.32, col);
    p.rect(cx - s * 0.2, cy + s * 0.32, s * 0.4, s * 0.07, col);
  },
  plate: (p: Painter, cx: number, cy: number, s: number, col: string) => {
    p.ring(cx, cy, s * 0.36, s * 0.06, col);
    p.line(cx - s * 0.12, cy - s * 0.2, cx - s * 0.12, cy + s * 0.22, s * 0.05, col);
    p.line(cx + s * 0.13, cy - s * 0.2, cx + s * 0.13, cy + s * 0.22, s * 0.05, col);
  },
  sight: (p: Painter, cx: number, cy: number, s: number, col: string) => {
    p.ring(cx, cy, s * 0.3, s * 0.06, col);
    p.rect(cx - s * 0.46, cy - s * 0.025, s * 0.92, s * 0.05, col);
    p.rect(cx - s * 0.025, cy - s * 0.46, s * 0.05, s * 0.92, col);
  },
};

/** Room looks reused by several kinds. */
const look = (o: Partial<RoomLook> & Pick<RoomLook, 'pattern' | 'wall'>): RoomLook => ({
  floor: [0xb9b2a5, 0x8e877c],
  floorKind: 2,
  ceil: 1,
  palette: [0xc0392b, 0x2e86c1, 0xf1c40f],
  counter: null,
  bed: 0x6b5847,
  light: 0xffe6c0,
  ...o,
});

const SHOP_DESIGNS: ShopDesign[] = [
  {
    name: 'DONUTS', tag: 'HOLEY MOLY', awning: 0xe85a9a, beach: false, street: true, blade: true,
    hours: { open: 6, close: 18, shutter: 0.3 },
    board: '#f6d3e4', letters: '#d62f7a', neon: '#ff5fb0', trim: '#7a3b52', interior: '#f3e2d2', light: '#ffe4c4', doorLeft: true,
    style: 'lightbox', logo: LOGO.ring, glass: 'FRESH DAILY', open: true,
    room: look({ pattern: ROOM_PATTERN.menu, wall: 0xf3d9e4, floor: [0xf2f0ea, 0xd96b9e], floorKind: 0, ceil: 0, palette: [0xff8fc4, 0x5b3420, 0xffd35c], counter: { x0: 0.08, x1: 0.92, z0: 1.4, z1: 2.0, h: 1.0, color: 0xf6d3e4, top: 0xfafafa }, bed: 0xf6d3e4 }),
    goods: ({ m, e }, x, y, w, h) => {
      m.rect(x + 0.4, y + 0.25, w - 0.8, 0.5, '#3a2a2a');
      for (let k = 0; k < 4; k++) m.rect(x + 0.55 + k * ((w - 1.1) / 4), y + 0.33, (w - 1.1) / 4 - 0.15, 0.06, '#f6d3e4');
      e.rect(x + 0.4, y + 0.25, w - 0.8, 0.5, '#5a3a40');
      m.rect(x + 0.1, y + h * 0.58, w - 0.2, h * 0.42, '#f6d3e4');
      m.rect(x + 0.2, y + h * 0.6, w - 0.4, h * 0.2, '#fdf4f8');
    },
    show: ({ m, e }, x, y, w, h) => {
      for (let row = 0; row < 2; row++) {
        const sy = y + h * (0.66 + row * 0.16);
        m.rect(x + 0.15, sy + 0.12, w * 0.55, 0.05, '#b8a493');
        for (let k = 0; k < 6; k++) {
          const cx = x + 0.35 + ((w * 0.55 - 0.4) * k) / 5;
          m.circle(cx, sy, 0.13, '#c98a4b');
          m.circle(cx, sy - 0.02, 0.1, ['#ff8fc4', '#5b3420', '#fff4e6', '#ffd35c'][(k + row) % 4]!);
          m.circle(cx, sy - 0.01, 0.035, '#f3e2d2');
          e.circle(cx, sy, 0.13, '#2a1c16');
        }
      }
    },
  },
  {
    name: 'PAWN', tag: 'CASH 4 YOUR STUFF', awning: -1, beach: false, street: true, blade: true,
    hours: { open: 9, close: 19, shutter: 0.9 },
    board: '#20352a', letters: '#f2c94c', neon: '#ffd75e', trim: '#2b2b2b', interior: '#cfc6ae', light: '#fff0c8', doorLeft: false, grille: true,
    style: 'cutout', logo: LOGO.balls, glass: 'WE BUY GOLD',
    room: look({ pattern: ROOM_PATTERN.hanging, wall: 0xb9ae94, floor: [0x7a6a58, 0x5d5044], floorKind: 1, ceil: 0, palette: [0xb5651d, 0x1f1f1f, 0xc0392b], counter: { x0: 0.55, x1: 0.98, z0: 1.2, z1: 1.7, h: 1.0, color: 0x3b2f25, top: 0xb9d4dc }, bed: 0x3b2f25 }),
    goods: ({ m, e }, x, y, w, h) => {
      for (let k = 0; k < 5; k++) {
        const gx = x + 0.4 + k * ((w - 0.8) / 4);
        m.rect(gx - 0.02, y + 0.3, 0.04, 0.6, '#5a3a22');
        m.ellipse(gx, y + 1.0, 0.16, 0.2, ['#b5651d', '#1f1f1f', '#c0392b', '#e9c46a', '#3d5a73'][k]!);
        e.ellipse(gx, y + 1.0, 0.16, 0.2, '#201810');
      }
      m.rect(x + 0.2, y + h - 0.95, w - 0.4, 0.05, '#555');
      for (let k = 0; k < 4; k++) m.rect(x + 0.3 + k * ((w - 0.6) / 4), y + h - 1.35, (w - 0.6) / 4 - 0.15, 0.4, k % 2 ? '#2b2b2b' : '#444c55');
    },
    show: ({ m, e }, x, y, w, h) => {
      // A guitar on a stand and a television on a crate, and a tray of rings.
      const gx = x + 0.55;
      m.rect(gx - 0.025, y + 0.75, 0.05, 0.75, '#4a2e1a');
      m.rect(gx - 0.06, y + 0.72, 0.12, 0.08, '#2a1a10');
      m.ellipse(gx, y + 1.62, 0.22, 0.24, '#b5651d');
      m.ellipse(gx, y + 1.95, 0.17, 0.18, '#b5651d');
      m.circle(gx, y + 1.72, 0.06, '#1a120c');
      e.rect(gx - 0.25, y + 0.72, 0.5, 1.5, '#140e0a');
      const tx = x + w - 1.55;
      m.rect(tx, y + h - 1.15, 1.1, 0.72, '#222');
      m.rect(tx + 0.07, y + h - 1.08, 0.96, 0.56, '#3d5a73');
      m.rect(tx + 0.15, y + h - 1.0, 0.4, 0.12, 'rgba(255,255,255,0.18)');
      m.rect(tx + 0.1, y + h - 0.43, 0.9, 0.43, '#6b4c2e');
      e.rect(tx + 0.07, y + h - 1.08, 0.96, 0.56, '#46627f');
      e.rect(tx, y + h - 0.43, 1.1, 0.43, '#120c08');
      m.rect(x + 1.0, y + h - 0.2, 1.2, 0.2, '#1c1c1c');
      for (let k = 0; k < 9; k++) m.circle(x + 1.1 + k * 0.125, y + h - 0.12, 0.035, '#f6e27a');
    },
  },
  {
    name: 'LAUNDROMAT', tag: 'SPIN CITY', awning: 0x3c7fd6, beach: false, street: true, blade: true,
    hours: { open: 6, close: 23, shutter: 0.2 },
    board: '#e9f3ff', letters: '#1f5fbf', neon: '#6fb4ff', trim: '#30475e', interior: '#e8f0f4', light: '#e6f4ff', doorLeft: true,
    style: 'lightbox', logo: LOGO.bubbles, glass: 'WASH  DRY  FOLD', open: true,
    room: look({ pattern: ROOM_PATTERN.machines, wall: 0xdfe8ee, floor: [0xeef1f3, 0x9fb3c4], floorKind: 0, ceil: 0, palette: [0xf7f7f5, 0x5c6b78, 0x9ec3dd], counter: { x0: 0.15, x1: 0.85, z0: 1.3, z1: 1.9, h: 0.9, color: 0xd5dde3, top: 0xf2f4f5 }, bed: 0xcfd6dc, light: 0xeef6ff }),
    goods: ({ m, e }, x, y, w, h) => {
      const n = 5;
      for (let row = 0; row < 2; row++) {
        for (let k = 0; k < n; k++) {
          const bx = x + 0.25 + k * ((w - 0.5) / n);
          const by = y + h * 0.34 + row * 0.8;
          const bw = (w - 0.5) / n - 0.08;
          m.rect(bx, by, bw, 0.72, '#f7f7f5');
          m.rect(bx, by, bw, 0.1, '#cfd6dc');
          m.circle(bx + bw / 2, by + 0.42, 0.2, '#8a96a0');
          m.circle(bx + bw / 2, by + 0.42, 0.15, '#9ec3dd');
          e.rect(bx, by, bw, 0.72, '#2a3036');
        }
      }
    },
    show: ({ m, e }, x, y, w, h) => {
      // A folding table with a basket of laundry, and a plant.
      m.rect(x + 0.4, y + h - 0.75, 1.5, 0.06, '#e0e0dc');
      m.rect(x + 0.48, y + h - 0.69, 0.05, 0.69, '#888');
      m.rect(x + 1.77, y + h - 0.69, 0.05, 0.69, '#888');
      m.rect(x + 0.7, y + h - 1.07, 0.75, 0.32, '#e9e2c9');
      for (let k = 0; k < 4; k++) m.circle(x + 0.82 + k * 0.17, y + h - 1.1, 0.09, ['#e74c3c', '#ffffff', '#3498db', '#f1c40f'][k]!);
      e.rect(x + 0.4, y + h - 1.2, 1.5, 1.2, '#10151a');
      m.rect(x + w - 0.75, y + h - 0.45, 0.4, 0.45, '#8b5a3c');
      m.ellipse(x + w - 0.55, y + h - 0.75, 0.32, 0.34, '#2e7d32');
      e.ellipse(x + w - 0.55, y + h - 0.6, 0.34, 0.6, '#0a120a');
    },
  },
  {
    name: 'POUTINE', tag: 'CHEESE THE DAY', awning: 0xf28c28, beach: true, street: true, blade: true,
    hours: { open: 11, close: 26, shutter: 0.4 },
    board: '#ffd23f', letters: '#c0392b', neon: '#ff7a2f', trim: '#7b2d12', interior: '#f4d6a6', light: '#ffd29a', doorLeft: false,
    style: 'painted', logo: LOGO.taco, glass: 'OPEN LATE', open: true,
    room: look({ pattern: ROOM_PATTERN.menu, wall: 0xf4c27a, floor: [0xc8553d, 0x8f3a28], floorKind: 0, ceil: 2, palette: [0xf2c14e, 0x58a83c, 0xd64534], counter: { x0: 0.05, x1: 0.95, z0: 1.5, z1: 2.1, h: 1.05, color: 0x8e5a2b, top: 0xd9d9d9 }, bed: 0x8e5a2b, light: 0xffd29a }),
    goods: ({ m, e }, x, y, w, h) => {
      m.rect(x + 0.3, y + 0.25, w * 0.6, 0.85, '#2b2b2b');
      for (let k = 0; k < 5; k++) m.rect(x + 0.42, y + 0.36 + k * 0.14, w * 0.4, 0.05, '#f2f2f2');
      e.rect(x + 0.3, y + 0.25, w * 0.6, 0.85, '#3a3028');
      m.rect(x + 0.1, y + h - 0.75, w - 0.2, 0.6, '#8e5a2b');
      m.rect(x + 0.1, y + h - 0.8, w - 0.2, 0.06, '#d9d9d9');
    },
    show: ({ m, e }, x, y, w) => {
      for (let k = 0; k < 10; k++) {
        const lx = x + 0.2 + k * ((w - 0.4) / 9);
        m.circle(lx, y + 0.1, 0.045, ['#ff4136', '#2ecc40', '#ffdc00'][k % 3]!);
        e.circle(lx, y + 0.1, 0.05, ['#ff4136', '#2ecc40', '#ffdc00'][k % 3]!);
      }
      m.line(x + 0.15, y + 0.06, x + w - 0.15, y + 0.06, 0.012, '#333');
      // A cardboard poutine standee: fries, gravy and curds in a red box.
      const cx = x + w - 0.9;
      for (let k = 0; k < 9; k++) m.rect(cx - 0.38 + k * 0.085, y + 0.66 + (k % 3) * 0.05, 0.06, 0.42, '#f2c14e');
      m.ellipse(cx, y + 0.98, 0.4, 0.13, '#7a4a21');
      for (const [dx, dy] of [[-0.22, 0.95], [-0.03, 0.9], [0.17, 0.97], [0.05, 1.03]] as const) m.circle(cx + dx, y + dy, 0.055, '#fff3d0');
      m.poly([[cx - 0.46, y + 1.02], [cx + 0.46, y + 1.02], [cx + 0.34, y + 1.38], [cx - 0.34, y + 1.38]], '#d64534');
      m.rect(cx - 0.03, y + 1.3, 0.06, 1.2, '#6b4a2a');
      e.ellipse(cx, y + 1.0, 0.5, 0.34, '#2a1a0a');
    },
  },
  {
    name: 'BAIL BONDS', tag: 'OUT BY LUNCH  24/7', awning: -1, beach: false, street: true, blade: false,
    hours: { open: 0, close: 24, shutter: 0 },
    board: '#b3201e', letters: '#ffffff', neon: '#ff3b3b', trim: '#3a3a3a', interior: '#d9d4c7', light: '#fff2d6', doorLeft: true, shutter: 0.3,
    style: 'lightbox', logo: LOGO.shield,
    room: look({ pattern: ROOM_PATTERN.frames, wall: 0xd9d4c7, floor: [0x5a5f66, 0x4a4f55], floorKind: 2, ceil: 0, palette: [0xf5efe6, 0x8a6f4d, 0x3a3a3a], counter: { x0: 0.1, x1: 0.6, z0: 1.4, z1: 2.1, h: 0.76, color: 0x4a3628, top: 0x6b4c36 }, bed: 0x4a4f55 }),
    goods: ({ m }, x, y, w, h) => {
      for (let k = 0; k < 9; k++) m.rect(x + 0.05, y + h * 0.35 + k * 0.17, w - 0.1, 0.06, '#c9c2b0');
    },
    show: ({ m, e }, x, y, w, h) => {
      // The card hangs in the right-hand pane, clear of the window's centre bar.
      m.rect(x + w * 0.54, y + h * 0.45, w * 0.4, 0.75, '#fff');
      m.text('24/7', x + w * 0.74, y + h * 0.45 + 0.26, 0.34, ANTON, '#b3201e', w * 0.34);
      m.text('FREE CALL', x + w * 0.74, y + h * 0.45 + 0.59, 0.26, RAJDHANI, '#222', w * 0.34, '700');
      e.rect(x + w * 0.54, y + h * 0.45, w * 0.4, 0.75, '#2a2620');
      e.text('24/7', x + w * 0.74, y + h * 0.45 + 0.26, 0.34, ANTON, '#ff4444', w * 0.34, '400', 3);
    },
  },
  {
    name: 'SURF SHOP', tag: 'WIPEOUT', awning: 0x19a7a0, beach: true, street: true, blade: false,
    hours: { open: 8, close: 19, shutter: 0.3 },
    board: '#e6fbf8', letters: '#0f7d78', neon: '#38e1d2', trim: '#2a6f73', interior: '#f6efe0', light: '#fff4dc', doorLeft: false,
    style: 'painted', logo: LOGO.wave, glass: 'RENTALS  REPAIRS',
    room: look({ pattern: ROOM_PATTERN.boards, wall: 0xf6efe0, floor: [0xc9a477, 0xa98458], floorKind: 1, ceil: 1, palette: [0xff6b6b, 0x4d96ff, 0xffd93d], counter: { x0: 0.6, x1: 0.95, z0: 1.6, z1: 2.1, h: 1.0, color: 0x2a6f73, top: 0xe6fbf8 }, bed: 0xd8c3a0 }),
    goods: ({ m, e }, x, y, w, h) => {
      const cols = ['#ff6b6b', '#ffd93d', '#4d96ff', '#6bcb77', '#ff9f45', '#c77dff', '#5bc0be'];
      for (let k = 0; k < 7; k++) {
        const bx = x + 0.35 + k * ((w - 0.7) / 6);
        m.ellipse(bx, y + h * 0.5, 0.13, h * 0.38, cols[k]!);
        m.rect(bx - 0.012, y + h * 0.16, 0.024, h * 0.68, '#ffffff');
        e.ellipse(bx, y + h * 0.5, 0.13, h * 0.38, '#3a3020');
      }
    },
    show: ({ m, e }, x, y, w, h) => {
      // Two boards leaning in the window, and a rack of wetsuits.
      for (const [bx, col] of [[x + 0.5, '#ff9f45'], [x + 0.95, '#4d96ff']] as const) {
        m.ellipse(bx, y + h * 0.48, 0.2, h * 0.48, col);
        m.rect(bx - 0.015, y + h * 0.05, 0.03, h * 0.86, '#fff');
        e.ellipse(bx, y + h * 0.48, 0.2, h * 0.48, '#1a1410');
      }
      m.rect(x + w - 1.6, y + 0.85, 1.2, 0.04, '#999');
      for (let k = 0; k < 5; k++) {
        m.rect(x + w - 1.55 + k * 0.23, y + 0.89, 0.18, 1.05, '#1b1b1f');
        m.rect(x + w - 1.55 + k * 0.23, y + 1.1, 0.18, 0.06, ['#19a7a0', '#ff6b6b', '#ffd93d'][k % 3]!);
      }
      e.rect(x + w - 1.6, y + 0.85, 1.2, 1.1, '#0a0a0c');
    },
  },
  {
    name: 'ARCADE', tag: 'INSERT COIN', awning: -1, beach: true, street: true, blade: false,
    hours: { open: 11, close: 26, shutter: 0.6 },
    board: '#1b0f33', letters: '#ff4fd8', neon: '#ff4fd8', trim: '#2a1b4a', interior: '#20163a', light: '#7f5cff', doorLeft: true,
    style: 'neon', logo: LOGO.stick, glass: 'TOKENS',
    room: look({ pattern: ROOM_PATTERN.cabinets, wall: 0x241a3e, floor: [0x1a1030, 0x3a1f5c], floorKind: 2, ceil: 3, palette: [0x33ccff, 0xff33cc, 0xffff33], bed: 0x140c26, light: 0x9a7cff }),
    goods: ({ m, e }, x, y, w, h) => {
      for (let k = 0; k < 4; k++) {
        const cx = x + 0.3 + k * ((w - 0.6) / 4);
        const cw = (w - 0.6) / 4 - 0.15;
        m.rect(cx, y + h * 0.3, cw, h * 0.7, '#111');
        const scr = ['#3cf', '#f3c', '#ff3', '#3f6'][k]!;
        m.rect(cx + 0.06, y + h * 0.35, cw - 0.12, h * 0.22, scr);
        e.rect(cx + 0.06, y + h * 0.35, cw - 0.12, h * 0.22, shade(scr, 0.6));
        m.rect(cx, y + h * 0.3, cw, 0.08, '#ff4fd8');
        e.rect(cx, y + h * 0.3, cw, 0.08, '#a03390');
      }
    },
    show: ({ m, e }, x, y, w, h) => {
      // A claw machine in the window.
      const cx = x + w - 1.25;
      m.rect(cx, y + h - 1.9, 0.9, 1.9, '#d81b60');
      m.rect(cx + 0.08, y + h - 1.78, 0.74, 0.95, '#2a1b4a');
      for (let k = 0; k < 6; k++) m.circle(cx + 0.2 + (k % 3) * 0.25, y + h - 0.95 - Math.floor(k / 3) * 0.16, 0.09, ['#ffd93d', '#6bcb77', '#4d96ff'][k % 3]!);
      m.line(cx + 0.45, y + h - 1.78, cx + 0.45, y + h - 1.45, 0.015, '#ccc');
      e.rect(cx + 0.08, y + h - 1.78, 0.74, 0.95, '#3c2a70');
      e.rect(cx, y + h - 0.83, 0.9, 0.83, '#200814');
    },
  },
  {
    name: 'LIQUOR', tag: 'LIQUID COURAGE', awning: -1, beach: false, street: true, blade: true,
    hours: { open: 10, close: 25, shutter: 0.8 },
    board: '#1f1f1f', letters: '#ff3b30', neon: '#ff3b30', trim: '#4b1e1e', interior: '#e6dcc5', light: '#fff0cc', doorLeft: false, grille: true,
    style: 'neon', logo: LOGO.bottle,
    room: look({ pattern: ROOM_PATTERN.bottles, wall: 0xe6dcc5, floor: [0xd8d2c4, 0xa89f8e], floorKind: 0, ceil: 0, palette: [0x3b6e2f, 0x7a4a1f, 0x5a1f2c], counter: { x0: 0.7, x1: 0.98, z0: 0.9, z1: 1.5, h: 1.0, color: 0x4b1e1e, top: 0x2a2a2a }, bed: 0x6b5847 }),
    goods: ({ m, e }, x, y, w, h) => {
      for (let row = 0; row < 4; row++) {
        const sy = y + 0.3 + row * (h * 0.22);
        m.rect(x + 0.1, sy + 0.42, w - 0.2, 0.05, '#7a6650');
        for (let k = 0; k < 16; k++) {
          const bx = x + 0.2 + k * ((w - 0.4) / 16);
          const col = ['#3b6e2f', '#7a4a1f', '#c9d6df', '#5a1f2c', '#d9a441'][(k * 3 + row) % 5]!;
          m.rect(bx, sy + 0.08, 0.1, 0.34, col);
          m.rect(bx + 0.03, sy, 0.04, 0.1, col);
          e.rect(bx, sy + 0.08, 0.1, 0.34, '#2a2018');
        }
      }
    },
    // Hung on the grille in front of the bottom shelf: drawn under the bars, 'COLD BEER' read 'COL| BEER'.
    sign: (p, x, y, w, h) => windowSign(p, { x, y, w }, h - 0.42, 1.7, 0.48, 'COLD BEER', 0.3, '#4dd2ff', '#141414'),
  },
  {
    name: 'PHARMACY', tag: 'SIDE EFFECTS MAY VARY', awning: -1, beach: false, street: true, blade: true,
    hours: { open: 8, close: 21, shutter: 0.5 },
    board: '#ffffff', letters: '#1b8a3a', neon: '#2ee66b', trim: '#1b5e3a', interior: '#f2f5f2', light: '#f2fff4', doorLeft: true,
    style: 'lightbox', logo: LOGO.cross, glass: 'PRESCRIPTIONS', blind: 0.14,
    room: look({ pattern: ROOM_PATTERN.boxes, wall: 0xf2f5f2, floor: [0xe8ebe8, 0xc5ccc6], floorKind: 2, ceil: 0, palette: [0xe74c3c, 0x3498db, 0xecf0f1], counter: { x0: 0.05, x1: 0.45, z0: 1.8, z1: 2.3, h: 1.05, color: 0x1b5e3a, top: 0xf2f5f2 }, bed: 0xdfe6e0, light: 0xf2fff4 }),
    goods: ({ m }, x, y, w, h) => {
      for (let row = 0; row < 3; row++) {
        const sy = y + h * 0.42 + row * (h * 0.18);
        m.rect(x + 0.1, sy + 0.32, w - 0.2, 0.04, '#bbb');
        for (let k = 0; k < 12; k++) m.rect(x + 0.2 + k * ((w - 0.4) / 12), sy + 0.08, 0.2, 0.24, ['#e74c3c', '#3498db', '#f1c40f', '#ecf0f1', '#9b59b6'][(k + row) % 5]!);
      }
    },
    show: ({ m, e }, x, y, w, h) => {
      // The green cross on a stand, and a poster on an easel.
      const cx = x + w - 0.7;
      const cy = y + 0.75;
      m.rect(cx - 0.35, cy - 0.12, 0.7, 0.24, '#2ee66b');
      m.rect(cx - 0.12, cy - 0.35, 0.24, 0.7, '#2ee66b');
      e.rect(cx - 0.35, cy - 0.12, 0.7, 0.24, '#1ec85a');
      e.rect(cx - 0.12, cy - 0.35, 0.24, 0.7, '#1ec85a');
      m.rect(x + 0.45, y + h - 1.35, 0.85, 1.1, '#ffffff');
      m.rect(x + 0.52, y + h - 1.28, 0.71, 0.55, '#8fd3f4');
      m.circle(x + 0.88, y + h - 1.0, 0.16, '#f6d365');
      m.text('FLU SHOTS', x + 0.88, y + h - 0.57, 0.14, ANTON, '#1b5e3a', 0.7);
      m.line(x + 0.6, y + h - 0.25, x + 0.5, y + h, 0.025, '#6b4a2a');
      m.line(x + 1.15, y + h - 0.25, x + 1.25, y + h, 0.025, '#6b4a2a');
      e.rect(x + 0.45, y + h - 1.35, 0.85, 1.35, '#141a16');
    },
  },
  {
    name: 'NAILS', tag: 'NAILED IT', awning: 0xc85fa5, beach: false, street: true, blade: true,
    hours: { open: 10, close: 20, shutter: 0.3 },
    board: '#2d1630', letters: '#ff8ad8', neon: '#ff8ad8', trim: '#5a2d5c', interior: '#fbe3ef', light: '#ffe3f2', doorLeft: false,
    style: 'neon', logo: LOGO.polish, glass: 'WALK-INS WELCOME', open: true,
    room: look({ pattern: ROOM_PATTERN.boxes, wall: 0xfbe3ef, floor: [0xf5f0f2, 0xd9c6cf], floorKind: 0, ceil: 1, palette: [0xff3b6b, 0xa000ff, 0xff9fcf], counter: { x0: 0.1, x1: 0.9, z0: 1.2, z1: 1.65, h: 0.75, color: 0xffffff, top: 0xf5e6ee }, bed: 0xe8c9d8, light: 0xffe3f2 }),
    goods: ({ m }, x, y, w, h) => {
      for (let k = 0; k < 3; k++) {
        const tx = x + 0.3 + k * ((w - 0.6) / 3);
        m.rect(tx, y + h * 0.7, (w - 0.6) / 3 - 0.2, 0.08, '#fff');
        m.rect(tx + 0.1, y + h * 0.78, 0.06, h * 0.22, '#ccc');
        m.ellipse(tx + 0.4, y + h * 0.6, 0.18, 0.22, '#7b4a8c');
      }
      for (let k = 0; k < 18; k++) m.rect(x + 0.25 + k * ((w - 0.5) / 18), y + 0.55, 0.07, 0.18, ['#ff3b6b', '#c00', '#f9c', '#a0f', '#f60', '#09c'][k % 6]!);
    },
    show: ({ m, e }, x, y, _w, h) => {
      // A pedicure chair in the window.
      const cx = x + 0.4;
      m.rect(cx, y + h - 1.05, 0.9, 0.5, '#f7f2f4');
      m.rect(cx + 0.05, y + h - 1.45, 0.8, 0.45, '#e8d8e0');
      m.rect(cx - 0.05, y + h - 0.55, 1.0, 0.55, '#c8b8c0');
      e.rect(cx - 0.05, y + h - 1.45, 1.0, 1.45, '#1c1418');
    },
  },
  {
    name: 'CAFE', tag: 'BEAN THERE', awning: 0x6b3f2a, beach: true, street: true, blade: true,
    hours: { open: 7, close: 19, shutter: 0.2 },
    board: '#3e2a1f', letters: '#f3e3c3', neon: '#ffd9a0', trim: '#2b1d15', interior: '#e9d8bd', light: '#ffd9a8', doorLeft: true,
    style: 'painted', logo: LOGO.cup, glass: 'ESPRESSO  PASTRY', open: true,
    room: look({ pattern: ROOM_PATTERN.backbar, wall: 0xd9c4a0, floor: [0x8a5a3a, 0x6b4229], floorKind: 1, ceil: 2, palette: [0xf3e3c3, 0x6b3f2a, 0x2b1d15], counter: { x0: 0.25, x1: 0.95, z0: 1.7, z1: 2.25, h: 1.05, color: 0x5a3a24, top: 0xd8cdbd }, bed: 0x5a3a24, light: 0xffd9a8 }),
    goods: ({ m, e }, x, y, w, h) => {
      m.rect(x + 0.3, y + 0.3, w - 0.6, 0.5, '#2b2b2b');
      for (let k = 0; k < 3; k++) m.rect(x + 0.45 + k * ((w - 0.9) / 3), y + 0.38, (w - 0.9) / 3 - 0.2, 0.05, '#f3e3c3');
      e.rect(x + 0.3, y + 0.3, w - 0.6, 0.5, '#3a3028');
      m.rect(x + 0.1, y + h * 0.62, w - 0.2, h * 0.38, '#5a3a24');
      m.ellipse(x + w - 0.75, y + h * 0.55, 0.3, 0.2, '#c9c9c9');
    },
    show: ({ m, e }, x, y, w, h) => {
      for (let k = 0; k < 2; k++) {
        const tx = x + 0.6 + k * (w * 0.45);
        m.ellipse(tx, y + h * 0.7, 0.42, 0.06, '#5a3a24');
        m.rect(tx - 0.03, y + h * 0.7, 0.06, h * 0.3, '#3a2a1f');
        m.rect(tx - 0.55, y + h * 0.62, 0.12, h * 0.38, '#7a5a3a');
        m.rect(tx + 0.43, y + h * 0.62, 0.12, h * 0.38, '#7a5a3a');
        m.circle(tx - 0.1, y + h * 0.67, 0.05, '#fff');
        m.circle(tx + 0.12, y + h * 0.67, 0.05, '#fff');
        e.rect(tx - 0.55, y + h * 0.62, 1.1, h * 0.38, '#120c08');
      }
      for (let k = 0; k < 5; k++) {
        m.circle(x + 0.4 + k * 0.32, y + 0.2, 0.06, '#fff6dd');
        e.circle(x + 0.4 + k * 0.32, y + 0.2, 0.07, '#d9b98a');
      }
    },
  },
  {
    name: 'PIZZA', tag: 'SLICE SLICE BABY', awning: 0x2f9e44, beach: true, street: true, blade: true,
    hours: { open: 11, close: 25, shutter: 0.3 },
    board: '#ffffff', letters: '#c92a2a', neon: '#ff4d4d', trim: '#2f6b3a', interior: '#f1dcc0', light: '#ffc98a', doorLeft: false,
    style: 'cutout', logo: LOGO.slice, open: true,
    room: look({ pattern: ROOM_PATTERN.menu, wall: 0xf1dcc0, floor: [0xf2f0ea, 0x2f6b3a], floorKind: 0, ceil: 2, palette: [0xe8a33d, 0xd9480f, 0xffe066], counter: { x0: 0.05, x1: 0.95, z0: 1.4, z1: 2.0, h: 1.05, color: 0x2f6b3a, top: 0xdfe6e0 }, bed: 0x8b3a2a, light: 0xffc98a }),
    goods: ({ m, e }, x, y, w, h) => {
      m.rect(x + 0.25, y + h * 0.3, w * 0.45, h * 0.5, '#8b3a2a');
      m.ellipse(x + 0.25 + w * 0.225, y + h * 0.62, w * 0.16, h * 0.14, '#1a0d08');
      m.ellipse(x + 0.25 + w * 0.225, y + h * 0.66, w * 0.12, h * 0.08, '#ff7b22');
      e.ellipse(x + 0.25 + w * 0.225, y + h * 0.66, w * 0.14, h * 0.1, '#c04a00');
      m.text('BY THE SLICE', x + w * 0.7, y + 0.4, 0.26, ANTON, '#c92a2a', w * 0.5);
      e.text('BY THE SLICE', x + w * 0.7, y + 0.4, 0.26, ANTON, '#c04040', w * 0.5, '400', 3);
    },
    show: ({ m, e }, x, y, w, h) => {
      for (let k = 0; k < 3; k++) {
        const px = x + w * 0.62 + k * 0.42;
        m.circle(px, y + h * 0.82, 0.18, '#e8a33d');
        m.circle(px, y + h * 0.82, 0.15, '#d9480f');
        m.circle(px + 0.04, y + h * 0.8, 0.03, '#ffe066');
        m.circle(px - 0.05, y + h * 0.84, 0.03, '#ffe066');
      }
      m.rect(x + w * 0.58, y + h * 0.88, 1.35, 0.05, '#bbb');
      e.rect(x + w * 0.58, y + h * 0.74, 1.4, 0.2, '#1a0c06');
    },
  },
  {
    name: 'VINYL', tag: 'WAX POETIC', awning: -1, beach: false, street: true, blade: true,
    hours: { open: 11, close: 21, shutter: 0.5 },
    board: '#111111', letters: '#ff9f1c', neon: '#ff9f1c', trim: '#222', interior: '#d8cfc2', light: '#ffe2b8', doorLeft: true,
    style: 'cutout', logo: LOGO.disc, glass: 'BUY  SELL  TRADE',
    room: look({ pattern: ROOM_PATTERN.frames, wall: 0xd8cfc2, floor: [0x7a5a3a, 0x5d4229], floorKind: 1, ceil: 1, palette: [0xe63946, 0x457b9d, 0xe9c46a], counter: { x0: 0.12, x1: 0.88, z0: 1.1, z1: 1.6, h: 0.85, color: 0x3a2a1f, top: 0xe9c46a }, bed: 0x2a2420 }),
    goods: ({ m, e }, x, y, w, h) => {
      const cols = ['#e63946', '#457b9d', '#f4a261', '#2a9d8f', '#e9c46a', '#8d5bd1'];
      for (let row = 0; row < 2; row++) {
        for (let k = 0; k < 5; k++) {
          const sx = x + 0.3 + k * ((w - 0.6) / 5);
          const s = (w - 0.6) / 5 - 0.12;
          const sy = y + 0.3 + row * (h * 0.3);
          m.rect(sx, sy, s, s, cols[(k + row * 2) % 6]!);
          m.circle(sx + s * 0.62, sy + s * 0.45, s * 0.3, '#111');
          e.rect(sx, sy, s, s, '#2a2420');
        }
      }
      m.rect(x + 0.2, y + h - 0.8, w - 0.4, 0.7, '#3a2a1f');
    },
    show: ({ m, e }, x, y, w, h) => {
      // Sleeves on wire stands at the front of the window.
      const cols = ['#ff9f1c', '#2ec4b6', '#e71d36', '#f6f7f8'];
      for (let k = 0; k < 4; k++) {
        const sx = x + 0.3 + k * ((w - 0.6) / 4);
        const s = 0.55;
        const sy = y + h - 0.95;
        m.rect(sx, sy, s, s, cols[k]!);
        m.circle(sx + s * 0.5, sy + s * 0.5, s * 0.3, ['#111', '#c0392b', '#f1faee', '#1d3557'][k]!);
        m.circle(sx + s * 0.5, sy + s * 0.5, s * 0.08, '#f1faee');
        m.line(sx + s * 0.3, sy + s, sx + s * 0.2, y + h, 0.015, '#777');
        m.line(sx + s * 0.7, sy + s, sx + s * 0.8, y + h, 0.015, '#777');
        e.rect(sx, sy, s, s + 0.4, '#141010');
      }
    },
  },
  {
    name: 'PHONES', tag: 'BURNER BROS', awning: -1, beach: false, street: true, blade: false,
    hours: { open: 10, close: 21, shutter: 0.8 },
    board: '#0f2b5b', letters: '#ffffff', neon: '#4dc3ff', trim: '#14213d', interior: '#eef2f7', light: '#eaf4ff', doorLeft: false,
    style: 'lightbox', logo: LOGO.handset,
    room: look({ pattern: ROOM_PATTERN.boxes, wall: 0xeef2f7, floor: [0xf4f6f8, 0xcfd6de], floorKind: 2, ceil: 0, palette: [0x1c1c1c, 0x4dc3ff, 0x9b5de5], counter: { x0: 0.2, x1: 0.8, z0: 1.4, z1: 1.9, h: 0.95, color: 0x14213d, top: 0xffffff }, bed: 0xd9e0e8, light: 0xeaf4ff }),
    goods: ({ m, e }, x, y, w, h) => {
      m.rect(x + 0.15, y + h * 0.72, w - 0.3, 0.1, '#ccd');
      for (let k = 0; k < 8; k++) {
        const px = x + 0.3 + k * ((w - 0.6) / 8);
        m.rect(px, y + h * 0.5, 0.22, 0.4, '#1c1c1c');
        m.rect(px + 0.02, y + h * 0.5 + 0.03, 0.18, 0.32, ['#4dc3ff', '#9b5de5', '#00f5d4', '#fee440'][k % 4]!);
        e.rect(px + 0.02, y + h * 0.5 + 0.03, 0.18, 0.32, shade(['#4dc3ff', '#9b5de5', '#00f5d4', '#fee440'][k % 4]!, 0.5));
      }
    },
    show: ({ m }, x, y, w) => {
      // In the left-hand pane, clear of the window's centre bar.
      m.rect(x + 0.4, y + 0.3, w * 0.4, 0.7, '#0f2b5b');
      m.text('UNLOCKED', x + 0.4 + w * 0.2, y + 0.5, 0.28, ANTON, '#fff', w * 0.37);
      m.text('NO QUESTIONS', x + 0.4 + w * 0.2, y + 0.82, 0.22, RAJDHANI, '#4dc3ff', w * 0.37, '700');
    },
  },
  {
    name: 'TATTOO', tag: 'REGRET INK', awning: -1, beach: true, street: true, blade: true,
    hours: { open: 12, close: 25, shutter: 0.5 },
    board: '#151515', letters: '#e5383b', neon: '#e5383b', trim: '#3d0c11', interior: '#cfc3b5', light: '#ffd7c2', doorLeft: true, shutter: 0.18,
    style: 'neon', logo: LOGO.star,
    room: look({ pattern: ROOM_PATTERN.frames, wall: 0x2a2424, floor: [0x1a1a1a, 0xe8e2d8], floorKind: 0, ceil: 2, palette: [0xe5383b, 0x1d3557, 0x2a9d8f], counter: { x0: 0.2, x1: 0.62, z0: 1.3, z1: 2.1, h: 0.7, color: 0x111111, top: 0x5a1f1f }, bed: 0x151515, light: 0xffd7c2 }),
    goods: ({ m }, x, y, w, h) => {
      for (let k = 0; k < 6; k++) {
        const fx = x + 0.3 + (k % 3) * ((w - 0.6) / 3);
        const fy = y + h * 0.35 + Math.floor(k / 3) * (h * 0.3);
        const s = (w - 0.6) / 3 - 0.2;
        m.rect(fx, fy, s, h * 0.24, '#f5efe6');
        m.circle(fx + s * 0.5, fy + h * 0.1, s * 0.22, ['#e5383b', '#1d3557', '#2a9d8f'][k % 3]!);
        m.rect(fx + s * 0.2, fy + h * 0.17, s * 0.6, 0.05, '#222');
      }
    },
    show: ({ m, e }, x, y, _w, h) => {
      // A flash sheet on a stand and a chair's dark shape.
      m.rect(x + 0.35, y + h - 1.6, 0.8, 1.0, '#f5efe6');
      for (let k = 0; k < 4; k++) LOGO[(['star', 'disc', 'ring', 'wave'] as const)[k]!](m, x + 0.55 + (k % 2) * 0.4, y + h - 1.35 + Math.floor(k / 2) * 0.45, 0.32, ['#e5383b', '#1d3557', '#2a9d8f', '#e9c46a'][k]!);
      m.line(x + 0.75, y + h - 0.6, x + 0.75, y + h, 0.03, '#333');
      e.rect(x + 0.35, y + h - 1.6, 0.8, 1.6, '#1a1010');
    },
    // Between the half-lowered shutter (0.18 h) and the flash cards (from 0.35 h); on the centre bar
    // and the bottom cards it read 'O|EN'.
    sign: (p, x, y, w, h) => windowSign(p, { x, y, w }, h * 0.27, 1.0, 0.36, 'OPEN', 0.26, '#ff3b3b', '#151515'),
  },
  {
    name: 'DELI', tag: 'HERO WORSHIP', awning: 0x1e7b46, beach: false, street: true, blade: true,
    hours: { open: 7, close: 20, shutter: 0.3 },
    board: '#f4f1e8', letters: '#1e5631', neon: '#5adf8a', trim: '#1e5631', interior: '#f3ead8', light: '#fff1d6', doorLeft: false,
    style: 'painted', logo: LOGO.hero, glass: 'HOT SUBS', open: true,
    room: look({ pattern: ROOM_PATTERN.bottles, wall: 0xf3ead8, floor: [0xf4f1e8, 0x1e5631], floorKind: 0, ceil: 0, palette: [0xf6c343, 0xd1495b, 0x8b2e1f], counter: { x0: 0.05, x1: 0.95, z0: 1.3, z1: 1.9, h: 1.1, color: 0xfafafa, top: 0xcfe8f3 }, bed: 0x6b5847 }),
    goods: ({ m }, x, y, w, h) => {
      m.rect(x + 0.1, y + h * 0.62, w - 0.2, h * 0.38, '#fafafa');
      m.rect(x + 0.2, y + h * 0.66, w - 0.4, h * 0.14, '#cfe8f3');
      for (let k = 0; k < 6; k++) m.circle(x + 0.5 + k * ((w - 1) / 5), y + h * 0.73, 0.12, ['#f6c343', '#d1495b', '#edae49', '#f2e8cf'][k % 4]!);
      shelves(m, x, w, y + 0.25, y + h * 0.55, 2, 12, '#9a8466', (q, cx, foot, iw, k) => q.rect(cx - iw * 0.3, foot - 0.26, iw * 0.6, 0.26, ['#d1495b', '#f6c343', '#3b6e2f', '#edae49'][k % 4]!));
    },
    show: ({ m, e }, x, y, w) => {
      for (let k = 0; k < 7; k++) {
        const sx = x + 0.4 + k * ((w - 0.8) / 6);
        m.line(sx, y + 0.05, sx, y + 0.3, 0.02, '#555');
        m.ellipse(sx, y + 0.56, 0.09, 0.26, k % 2 ? '#8b2e1f' : '#a0522d');
        e.ellipse(sx, y + 0.56, 0.09, 0.26, '#140c08');
      }
      m.line(x + 0.2, y + 0.05, x + w - 0.2, y + 0.05, 0.03, '#666');
    },
  },
  {
    name: 'BAR', tag: 'BAD IDEAS ON TAP', awning: 0x7b1e1e, beach: true, street: true, blade: true,
    hours: { open: 16, close: 28, shutter: 0.6 },
    board: '#1c1410', letters: '#ffb347', neon: '#ffb347', trim: '#2a1a12', interior: '#5a3a2a', light: '#ffb070', doorLeft: true,
    style: 'neon', logo: LOGO.glass, glass: 'HAPPY HOUR 5-7', blind: 0.32,
    room: look({ pattern: ROOM_PATTERN.backbar, wall: 0x4a2e20, floor: [0x4a2e1e, 0x3a2416], floorKind: 1, ceil: 2, palette: [0x3b6e2f, 0xd9a441, 0x7a1f2c], counter: { x0: 0.0, x1: 1.0, z0: 1.6, z1: 2.15, h: 1.08, color: 0x3a2214, top: 0x8a5a36 }, bed: 0x2a1a12, light: 0xffa860 }),
    goods: ({ m, e }, x, y, w, h) => {
      m.rect(x + 0.1, y + 0.35, w - 0.2, h * 0.45, '#8a8a80');
      for (let row = 0; row < 2; row++) {
        m.rect(x + 0.1, y + 0.75 + row * 0.42, w - 0.2, 0.04, '#d9c9a0');
        for (let k = 0; k < 14; k++) m.rect(x + 0.2 + k * ((w - 0.4) / 14), y + 0.47 + row * 0.42, 0.09, 0.28, ['#3b6e2f', '#d9a441', '#7a1f2c', '#c9d6df'][(k + row) % 4]!);
      }
      e.rect(x + 0.1, y + 0.35, w - 0.2, h * 0.45, '#6a5038');
      m.rect(x, y + h - 0.95, w, 0.9, '#3a2214');
      m.rect(x, y + h - 1.0, w, 0.07, '#8a5a36');
    },
    show: ({ m, e }, x, y, w, h) => {
      // Stools along a window ledge.
      m.rect(x + 0.1, y + h - 0.82, w - 0.2, 0.06, '#5a3a24');
      for (let k = 0; k < 4; k++) {
        const sx = x + 0.45 + k * ((w - 0.9) / 3);
        m.ellipse(sx, y + h - 0.55, 0.17, 0.05, '#1c1410');
        m.rect(sx - 0.025, y + h - 0.55, 0.05, 0.55, '#555');
      }
      e.rect(x + 0.1, y + h - 0.85, w - 0.2, 0.85, '#100a06');
    },
    sign: (p, x, y, w, h) => {
      // A beer-glass neon in the pane away from the door.
      const { m, e } = p;
      const cx = x + w * 0.75;
      const cy = y + h * 0.46;
      cut(p, cx - 0.32, cy - 0.32, 0.64, 0.64);
      m.rect(cx - 0.32, cy - 0.32, 0.64, 0.64, 'rgba(16,12,10,0.8)');
      for (const [pp, col] of [[m, '#ffcc33'], [e, '#d9a020']] as const) {
        pp.line(cx - 0.17, cy - 0.22, cx - 0.12, cy + 0.24, 0.025, col);
        pp.line(cx + 0.17, cy - 0.22, cx + 0.12, cy + 0.24, 0.025, col);
        pp.line(cx - 0.12, cy + 0.24, cx + 0.12, cy + 0.24, 0.025, col);
        pp.line(cx - 0.19, cy - 0.24, cx + 0.19, cy - 0.24, 0.035, pp === m ? '#ffffff' : '#c0c0c0');
      }
    },
  },
  {
    name: 'DINER', tag: 'EGGS ANY WAY, ANY HOUR', awning: 0xc0392b, beach: true, street: true, blade: true,
    hours: { open: 0, close: 24, shutter: 0 },
    board: '#e8eef0', letters: '#c0392b', neon: '#ff4d5e', trim: '#8a9aa6', interior: '#f0e8d8', light: '#fff2d8', doorLeft: false,
    style: 'cutout', logo: LOGO.plate, glass: 'BREAKFAST ALL DAY', open: true,
    room: look({ pattern: ROOM_PATTERN.menu, wall: 0xe8f0ee, floor: [0xf2f2ee, 0x1c1c1c], floorKind: 0, ceil: 0, palette: [0xc0392b, 0x2a9d8f, 0xf1c40f], counter: { x0: 0.0, x1: 1.0, z0: 1.7, z1: 2.25, h: 1.05, color: 0xc0392b, top: 0xdfe6e9 }, bed: 0xb8c4cc, light: 0xfff2d8 }),
    goods: ({ m, e }, x, y, w, h) => {
      m.rect(x + 0.3, y + 0.25, w - 0.6, 0.45, '#1c1c1c');
      for (let k = 0; k < 3; k++) m.rect(x + 0.45 + k * ((w - 0.9) / 3), y + 0.32, (w - 0.9) / 3 - 0.2, 0.05, '#f1c40f');
      e.rect(x + 0.3, y + 0.25, w - 0.6, 0.45, '#3a3830');
      m.rect(x, y + h - 0.95, w, 0.9, '#c0392b');
      m.rect(x, y + h - 1.0, w, 0.07, '#dfe6e9');
    },
    show: ({ m, e }, x, y, w, h) => {
      // A booth along the window: red seat backs and a table.
      for (let k = 0; k < 2; k++) {
        const bx = x + 0.2 + k * (w / 2);
        m.rect(bx, y + h - 1.0, 0.18, 1.0, '#a93226');
        m.rect(bx + w / 2 - 0.58, y + h - 1.0, 0.18, 1.0, '#a93226');
        m.rect(bx + 0.25, y + h - 0.78, w / 2 - 0.9, 0.06, '#dfe6e9');
        m.rect(bx + 0.25 + (w / 2 - 0.9) / 2 - 0.03, y + h - 0.72, 0.06, 0.72, '#999');
        m.circle(bx + 0.5, y + h - 0.82, 0.05, '#fff');
        e.rect(bx, y + h - 1.0, w / 2 - 0.4, 1.0, '#140808');
      }
    },
  },
  {
    name: 'GUNS', tag: 'SECOND OPINIONS', awning: -1, beach: false, street: false, blade: false,
    hours: { open: 9, close: 21, shutter: 1 },
    board: '#1c1c22', letters: '#ff8a1f', neon: '#ff8a1f', trim: '#2b2b2b', interior: '#b8b0a0', light: '#fff0c8', doorLeft: false, grille: true,
    style: 'cutout', logo: LOGO.sight, glass: 'AMMO',
    room: look({ pattern: ROOM_PATTERN.racks, wall: 0x8a7a62, floor: [0x6b6358, 0x4a443c], floorKind: 2, ceil: 0, palette: [0x222222, 0x5a3a22, 0x3a3f44], counter: { x0: 0.08, x1: 0.92, z0: 1.2, z1: 1.75, h: 1.0, color: 0x2b2b2b, top: 0xb9d4dc }, bed: 0x2b2b2b }),
    goods: ({ m, e }, x, y, w, h) => {
      m.rect(x + 0.1, y + 0.2, w - 0.2, h * 0.6, '#7a6a52');
      for (let k = 0; k < 5; k++) {
        const ry = y + 0.35 + k * 0.3;
        m.rect(x + 0.4, ry, w - 0.8, 0.06, '#1c1c1c');
        m.rect(x + 0.4, ry - 0.02, 0.4, 0.12, '#4a2e1a');
      }
      e.rect(x + 0.1, y + 0.2, w - 0.2, h * 0.6, '#3a3020');
      m.rect(x + 0.1, y + h - 0.8, w - 0.2, 0.75, '#2b2b2b');
      m.rect(x + 0.15, y + h - 0.78, w - 0.3, 0.25, '#9fb6c4');
    },
    show: ({ m, e }, x, y, w, h) => {
      // A target and a pair of mannequins' boots stand in the window.
      const cx = x + w - 0.9;
      for (let k = 0; k < 4; k++) m.circle(cx, y + 1.0, 0.4 - k * 0.1, k % 2 ? '#f5efe6' : '#c0392b');
      e.circle(cx, y + 1.0, 0.42, '#1a0a0a');
      m.rect(x + 0.5, y + h - 0.45, 0.25, 0.45, '#3a2a1f');
      m.rect(x + 0.85, y + h - 0.45, 0.25, 0.45, '#3a2a1f');
    },
  },
];

/** Atlas cells of the shop fronts: one per design, cells 0 to SHOP_CELLS - 1. */
export const SHOP_CELLS = SHOP_DESIGNS.length;
export const SHOPS: readonly ShopFront[] = SHOP_DESIGNS.map(({ name, tag, awning, beach, hours, street, blade }) => ({ name, tag, awning, beach, hours, street, blade }));

/** Reuse the painted shops' original artwork on the modelled enamel signs. */
export function shopIdentity(shop: number) {
  const d = SHOP_DESIGNS[shop]!;
  return {
    neon: d.neon,
    logo(ctx: CanvasRenderingContext2D, x: number, y: number, size: number, ink: string) {
      d.logo(new Painter(ctx, x - size / 2, y - size / 2, 1, 1, size, size), 0.5, 0.5, 0.85, ink);
    },
  };
}

/** The room look of every shop (by SHOPS index) and, last, the bank's lobby. */
export const ROOM_LOOK: readonly RoomLook[] = [
  ...SHOP_DESIGNS.map((d) => d.room),
  look({ pattern: ROOM_PATTERN.lobby, wall: 0xd8ccb4, floor: [0xe8e2d6, 0x9a8c74], floorKind: 0, ceil: 2, palette: [0x5b4a32, 0xc9a24a, 0x2a2f35], counter: { x0: 0.05, x1: 0.95, z0: 3.2, z1: 3.8, h: 1.15, color: 0x5b4a32, top: 0xe8e2d6 }, bed: 0x9a8c74, light: 0xfff0d0 }),
  // The lobbies, by building: an office's reception, lift lobby, gallery or directory and bench; a hotel's bell desk;
  // a hospital's waiting area; a police station's front desk.
  look({ pattern: ROOM_PATTERN.lobby, wall: 0xcfc6b6, floor: [0xd9d4ca, 0x8e877c], floorKind: 2, ceil: 1, palette: [0x2f5d62, 0x8a6a3a, 0x3a3f44], counter: { x0: 0.3, x1: 0.7, z0: 2.6, z1: 3.3, h: 1.1, color: 0x4a3628, top: 0xd8c9a8 }, bed: 0x8e877c, light: 0xfff0d8 }),
  look({ pattern: ROOM_PATTERN.lobby, wall: 0x9a9ea4, floor: [0x3a3d42, 0x5a5e64], floorKind: 0, ceil: 0, palette: [0x6b7a86, 0x2a2f35, 0xd8dde2], bed: 0x3a3d42, light: 0xf0f4ff }),
  look({ pattern: ROOM_PATTERN.lobby, wall: 0xece6da, floor: [0xb08a5a, 0x8a6a42], floorKind: 1, ceil: 1, palette: [0xc96f4a, 0x1d3557, 0xe9c46a], counter: { x0: 0.42, x1: 0.58, z0: 2.2, z1: 2.8, h: 0.9, color: 0xefebe4, top: 0xf6f2ea }, bed: 0x8a6a42, light: 0xfff4e0 }),
  look({ pattern: ROOM_PATTERN.lobby, wall: 0x9a8e7c, floor: [0x6e3b2f, 0x4a2a20], floorKind: 2, ceil: 2, palette: [0x2f5d62, 0xc9a24a, 0x5a4030], counter: { x0: 0.1, x1: 0.9, z0: 3.4, z1: 3.9, h: 0.45, color: 0x3d3a36, top: 0x5a5650 }, bed: 0x4a2a20, light: 0xffe6c0 }),
  look({ pattern: ROOM_PATTERN.lobby, wall: 0xc9b48a, floor: [0xe8dcc0, 0x7a2e2e], floorKind: 0, ceil: 2, palette: [0x7a2e2e, 0xc9a24a, 0x3a2a1f], counter: { x0: 0.25, x1: 0.75, z0: 3.0, z1: 3.6, h: 1.1, color: 0x5a3a24, top: 0xe8dcc0 }, bed: 0x7a2e2e, light: 0xffdca8 }),
  look({ pattern: ROOM_PATTERN.lobby, wall: 0xe6ecee, floor: [0xdfe6e8, 0xb8c4c8], floorKind: 2, ceil: 0, palette: [0x2a7ab0, 0x2a7ab0, 0xd8dde2], counter: { x0: 0.6, x1: 0.95, z0: 2.8, z1: 3.4, h: 1.05, color: 0xf2f4f5, top: 0x2a7ab0 }, bed: 0xb8c4c8, light: 0xf2f8ff }),
  look({ pattern: ROOM_PATTERN.lobby, wall: 0xc8ccd0, floor: [0x8a9096, 0x5a6066], floorKind: 0, ceil: 0, palette: [0x1a2a55, 0xb08a3a, 0x3a3f44], counter: { x0: 0.2, x1: 0.8, z0: 2.9, z1: 3.5, h: 1.2, color: 0x2a3a5a, top: 0x8a9096 }, bed: 0x5a6066, light: 0xeef2ff }),
];
/** The bank's lobby in ROOM_LOOK. */
export const BANK_ROOM = SHOP_DESIGNS.length;
/** Blade-face slot of every shop that hangs a blade sign. */
const BLADE_SLOT: Readonly<Record<number, number>> = Object.fromEntries(
  SHOP_DESIGNS.map((d, i) => [i, d.blade] as const)
    .filter(([, b]) => b)
    .map(([i], slot) => [i, slot]),
);
if (Object.keys(BLADE_SLOT).length > 16) throw new Error('storefront atlas: more blade signs than the two blade cells hold');
if (SHOP_DESIGNS.length > CELLS.lobbyRevolving) throw new Error('storefront atlas: more shop designs than shop cells');

/** Left edge (metres) of a shop cell's door. */
function shopDoorX(d: { doorLeft: boolean }): number {
  return d.doorLeft ? SHOP_DOOR_INSET : CELL_DESIGN.shop.w - SHOP_DOOR_INSET - SHOP_DOOR_W;
}

/** Door centre (fraction of the cell width) of every cell with a door: each shop, the lobby entrances, the bank and the house fronts. */
export const DOOR_U: Readonly<Record<number, number>> = {
  ...Object.fromEntries(SHOP_DESIGNS.map((d, i) => [i, (shopDoorX(d) + SHOP_DOOR_W / 2) / CELL_DESIGN.shop.w])),
  [CELLS.lobbyRevolving]: 0.5,
  [CELLS.lobbyDoors]: 0.5,
  [CELLS.bank]: 0.5,
  [CELLS.houseDoorA]: HOUSE_DOOR_U.a,
  [CELLS.houseDoorB]: HOUSE_DOOR_U.b,
};

/**
 * The doorway of every cell with a door, in metres on the cell as drawn (x from its left edge, y up from its bottom),
 * and how far (m) the building draws it set back behind the frontage. The reveals take the colour just outside it:
 * the shop's pier, the lobby's stone surround, the house's white casing. The revolving door's drum stands flush.
 */
export interface DoorOpening {
  x0: number;
  x1: number;
  y0: number;
  y1: number;
  depth: number;
  /**
   * Height (m) of the doorway's floor over the pavement where it stands on a step or a deck outside the cell (the bank's
   * steps, a house's porch): it stays at that height when the band is drawn taller or shorter than the cell.
   */
  floor?: number;
}

/** Height (m) of the top of the bank's three steps, where its doorway's floor is. */
export const BANK_STEP_TOP = 0.36;

export const DOOR_OPENING: Readonly<Record<number, DoorOpening>> = {
  ...Object.fromEntries(SHOP_DESIGNS.map((d, i) => [i, { x0: shopDoorX(d), x1: shopDoorX(d) + SHOP_DOOR_W, y0: 0, y1: SHOP_DOOR_H + 0.04, depth: 0.45 }])),
  [CELLS.lobbyDoors]: { x0: CELL_DESIGN.lobby.w / 2 - 0.95, x1: CELL_DESIGN.lobby.w / 2 + 0.95, y0: 0, y1: 2.8, depth: 0.6 },
  [CELLS.bank]: { x0: 1.85, x1: CELL_DESIGN.lobby.w - 1.85, y0: BANK_STEP_TOP, y1: CELL_DESIGN.lobby.h - 2.8, depth: 0.5, floor: BANK_STEP_TOP },
  [CELLS.houseDoorA]: { x0: CELL_DESIGN.house.w * HOUSE_DOOR_U.a - 0.5, x1: CELL_DESIGN.house.w * HOUSE_DOOR_U.a + 0.5, y0: HOUSE_SILL, y1: HOUSE_SILL + 2.1, depth: 0.14, floor: HOUSE_SILL },
  [CELLS.houseDoorB]: { x0: CELL_DESIGN.house.w * HOUSE_DOOR_U.b - 0.5, x1: CELL_DESIGN.house.w * HOUSE_DOOR_U.b + 0.5, y0: HOUSE_SILL, y1: HOUSE_SILL + 2.1, depth: 0.14, floor: HOUSE_SILL },
};

/** Where on a shop cell the shader paints the street number: the transom over the door (metres from the top left). */
export function shopNumberRect(shop: number): { x: number; y: number; w: number; h: number } {
  const d = SHOP_DESIGNS[shop]!;
  return { x: shopDoorX(d) + 0.08, y: SHOP_WIN.y + 0.08, w: SHOP_DOOR_W - 0.16, h: 0.3 };
}

/** The display window of a shop cell (metres from the top left). */
export function shopWindowRect(shop: number): { x: number; y: number; w: number; h: number } {
  const d = SHOP_DESIGNS[shop]!;
  return { x: d.doorLeft ? 1.75 : 0.45, y: SHOP_WIN.y, w: SHOP_WINDOW_W, h: SHOP_WIN.h };
}

/** The fascia: board, lettering, logo, as the shop's sign style has it, with its night look on the emissive canvas. */
function drawFascia(p: Pair, d: ShopDesign): void {
  const { m, e, rng } = p;
  const B = SHOP_BOARD;
  const W = CELL_DESIGN.shop.w;
  const logoX = B.x + 0.5;
  const logoS = 0.62;
  const textX = (B.x + 0.95 + B.x + B.w - 0.2) / 2;
  const textW = B.w - 1.35;
  switch (d.style) {
    case 'painted': {
      // A painted signboard: grain, a lined border, letters with a dark keyline, lit at night by three goosenecks.
      m.rect(B.x, B.y, B.w, B.h, d.board);
      for (let k = 0; k < 40; k++) m.rect(B.x, B.y + rng.next() * B.h, B.w, 0.006, 'rgba(0,0,0,0.05)');
      m.frame(B.x + 0.06, B.y + 0.06, B.w - 0.12, B.h - 0.12, 0.025, d.letters);
      m.ink(d.name, textX, SHOP_NAME.y, SHOP_NAME.h, ANTON, d.letters, textW, { outline: { w: 0.012, color: shade(d.letters, 0.45) } });
      m.text(d.tag, textX, SHOP_TAG.y, SHOP_TAG.h, SERIF, shade(d.letters, 0.8), textW - 0.3, '700');
      d.logo(m, logoX, B.y + B.h / 2, logoS, d.letters);
      // The board in its lamps' light, brightest under each lamp.
      e.vgrad(B.x, B.y, B.w, B.h, [
        [0, shade(d.board, 0.34)],
        [1, shade(d.board, 0.16)],
      ]);
      for (const lx of [W * 0.2, W * 0.5, W * 0.8]) {
        e.glow(lx, B.y + 0.1, 0.9, 'rgba(255,230,190,0.28)');
        m.line(lx, 0.02, lx, -0.06, 0.03, '#2a2a2a');
        m.rect(lx - 0.09, 0.0, 0.18, 0.07, '#2a2a2a');
        e.rect(lx - 0.07, 0.04, 0.14, 0.03, '#ffe8c0');
      }
      e.ink(d.name, textX, SHOP_NAME.y, SHOP_NAME.h, ANTON, shade(d.letters, 0.42), textW);
      break;
    }
    case 'cutout': {
      // Letters cut from sheet and stood off the board on pins: a shadow below and right, haloed from behind at night.
      m.rect(B.x, B.y, B.w, B.h, d.board);
      m.rect(B.x, B.y, B.w, 0.03, 'rgba(255,255,255,0.18)');
      m.rect(B.x, B.y + B.h - 0.03, B.w, 0.03, 'rgba(0,0,0,0.3)');
      m.text(d.name, textX + 0.04, SHOP_NAME.y + 0.05, SHOP_NAME.h, ANTON, 'rgba(0,0,0,0.45)', textW);
      m.text(d.name, textX, SHOP_NAME.y, SHOP_NAME.h, ANTON, d.letters, textW);
      m.text(d.tag, textX, SHOP_TAG.y, SHOP_TAG.h, RAJDHANI, shade(d.letters, 0.85), textW - 0.3, '700');
      d.logo(m, logoX + 0.03, B.y + B.h / 2 + 0.04, logoS, 'rgba(0,0,0,0.4)');
      d.logo(m, logoX, B.y + B.h / 2, logoS, d.letters);
      e.text(d.name, textX, SHOP_NAME.y, SHOP_NAME.h, ANTON, shade(d.neon, 0.55), textW, '400', 4, shade(d.neon, 0.7));
      e.text(d.name, textX, SHOP_NAME.y, SHOP_NAME.h, ANTON, shade(d.letters, 0.12), textW);
      d.logo(e, logoX, B.y + B.h / 2, logoS, shade(d.neon, 0.5));
      e.text(d.tag, textX, SHOP_TAG.y, SHOP_TAG.h, RAJDHANI, shade(d.neon, 0.4), textW - 0.3, '700');
      break;
    }
    case 'lightbox': {
      // A lit box: a translucent face in a metal frame, glowing whole at night with the letters dark on it.
      m.rect(B.x, B.y, B.w, B.h, '#3a3d42');
      m.rect(B.x + 0.05, B.y + 0.05, B.w - 0.1, B.h - 0.1, d.board);
      m.rect(B.x + 0.05, B.y + 0.05, B.w - 0.1, 0.05, 'rgba(255,255,255,0.35)');
      m.text(d.name, textX, SHOP_NAME.y, SHOP_NAME.h, ANTON, d.letters, textW);
      m.text(d.tag, textX, SHOP_TAG.y, SHOP_TAG.h, RAJDHANI, d.letters, textW - 0.3, '700');
      d.logo(m, logoX, B.y + B.h / 2, logoS, d.letters);
      e.vgrad(B.x + 0.05, B.y + 0.05, B.w - 0.1, B.h - 0.1, [
        [0, shade(d.board, 0.62)],
        [0.5, shade(d.board, 0.72)],
        [1, shade(d.board, 0.58)],
      ]);
      for (let k = 1; k < 4; k++) e.rect(B.x + (B.w * k) / 4 - 0.15, B.y + 0.05, 0.3, B.h - 0.1, 'rgba(255,255,255,0.05)');
      e.text(d.name, textX, SHOP_NAME.y, SHOP_NAME.h, ANTON, shade(d.letters, 0.55), textW);
      e.text(d.tag, textX, SHOP_TAG.y, SHOP_TAG.h, RAJDHANI, shade(d.letters, 0.55), textW - 0.3, '700');
      d.logo(e, logoX, B.y + B.h / 2, logoS, shade(d.letters, 0.55));
      break;
    }
    case 'neon': {
      // Neon tubes on a dark board: the glass tubes pale by day, lit at night with a narrow glow.
      m.rect(B.x, B.y, B.w, B.h, d.board);
      for (let k = 0; k < 12; k++) m.rect(B.x + 0.2 + k * 0.52, B.y + 0.2, 0.025, 0.025, '#555');
      m.ink(d.name, textX, SHOP_NAME.y, SHOP_NAME.h, ANTON, shade(d.neon, 0.75), textW, { tube: 0.035, outline: { w: 0.008, color: 'rgba(0,0,0,0.6)' } });
      m.ink(d.name, textX, SHOP_NAME.y, SHOP_NAME.h, ANTON, 'rgba(255,255,255,0.45)', textW, { tube: 0.01 });
      m.ink(d.tag, textX, SHOP_TAG.y, SHOP_TAG.h, RAJDHANI, shade(d.neon, 0.75), textW - 0.3, { weight: '700', tube: 0.018 });
      d.logo(m, logoX, B.y + B.h / 2, logoS, shade(d.neon, 0.7));
      e.ink(d.name, textX, SHOP_NAME.y, SHOP_NAME.h, ANTON, d.neon, textW, { tube: 0.04, blur: 4, blurColor: d.neon });
      e.ink(d.name, textX, SHOP_NAME.y, SHOP_NAME.h, ANTON, '#ffffff', textW, { tube: 0.012 });
      e.ink(d.tag, textX, SHOP_TAG.y, SHOP_TAG.h, RAJDHANI, shade(d.neon, 0.85), textW - 0.3, { weight: '700', tube: 0.02, blur: 2 });
      d.logo(e, logoX, B.y + B.h / 2, logoS, shade(d.neon, 0.8));
      break;
    }
  }
}

/** A shop door: frame, a glass leaf with a pull handle and a push bar, a kick plate, the transom over it, a mat at its foot. */
function drawShopDoor(p: Pair, d: ShopDesign): void {
  const { m, e } = p;
  const H = CELL_DESIGN.shop.h;
  const doorX = shopDoorX(d);
  const winY = SHOP_WIN.y;
  const sill = H - 0.04;
  const dy = sill - SHOP_DOOR_H;
  const frame = d.style === 'painted' ? shade(d.trim, 1.1) : '#3c4248';
  // Transom: two lights in the frame, the street number's place on the upper one.
  const th = dy - 0.05 - winY;
  m.rect(doorX, winY, SHOP_DOOR_W, th + 0.05, frame);
  for (const [ty, tl] of [[winY + 0.06, th / 2 - 0.06], [winY + th / 2 + 0.03, th / 2 - 0.06]] as const) {
    m.vgrad(doorX + 0.06, ty, 0.88, tl, [
      [0, '#7d94a6'],
      [1, '#5d7182'],
    ]);
    e.rect(doorX + 0.06, ty, 0.88, tl, shade(d.light, 0.4));
  }
  // The leaf: frame, glass, kick plate, handle and push bar.
  m.rect(doorX, dy, SHOP_DOOR_W, SHOP_DOOR_H, frame);
  m.rect(doorX + 0.03, dy + 0.03, SHOP_DOOR_W - 0.06, 0.02, 'rgba(255,255,255,0.18)');
  m.vgrad(doorX + 0.1, dy + 0.1, 0.8, SHOP_DOOR_H - 0.45, [
    [0, '#9fb3c2'],
    [0.55, '#6e8496'],
    [1, '#4f6271'],
  ]);
  // A dim room behind the door's glass.
  m.rect(doorX + 0.1, dy + SHOP_DOOR_H - 0.95, 0.8, 0.6, 'rgba(40,35,30,0.35)');
  e.vgrad(doorX + 0.1, dy + 0.1, 0.8, SHOP_DOOR_H - 0.45, [
    [0, shade(d.light, 0.5)],
    [1, '#2a2520'],
  ]);
  const kick = sill - 0.3;
  m.rect(doorX + 0.05, kick, SHOP_DOOR_W - 0.1, 0.26, '#a9adb1');
  m.rect(doorX + 0.05, kick, SHOP_DOOR_W - 0.1, 0.025, '#d5d8da');
  m.rect(doorX + 0.05, kick + 0.235, SHOP_DOOR_W - 0.1, 0.025, '#7d8185');
  // Pull handle on the hinge's far side, a push bar across.
  const hx = d.doorLeft ? doorX + 0.8 : doorX + 0.14;
  m.rect(hx, sill - 1.35, 0.05, 0.5, '#e2e2e2');
  m.rect(hx + 0.015, sill - 1.35, 0.015, 0.5, '#9a9a9a');
  m.rect(doorX + 0.12, sill - 1.06, 0.76, 0.045, '#c8c8c8');
  // Hours on the glass, small.
  for (let k = 0; k < 3; k++) m.rect(doorX + 0.3, dy + 0.55 + k * 0.08, 0.4 - (k % 2) * 0.12, 0.025, 'rgba(255,255,255,0.75)');
  // The mat on the doorway's floor: the threshold takes this bottom row.
  m.rect(doorX, H - 0.04, SHOP_DOOR_W, 0.04, '#3a3128');
}

function drawShop(p: Pair, d: ShopDesign): void {
  const { m, e } = p;
  const W = CELL_DESIGN.shop.w;
  const H = CELL_DESIGN.shop.h;
  // Piers, cornice and head band.
  m.rect(0, 0, W, H, d.trim);
  m.rect(0, 0, W, 0.1, '#2a2a2a');
  m.rect(0, 0.95, W, 0.2, shade(d.trim, 0.8));
  m.rect(0, 0.95, W, 0.025, 'rgba(255,255,255,0.15)');
  drawFascia(p, d);
  const win = shopWindowRect(SHOP_DESIGNS.indexOf(d));
  const winX = win.x;
  const winW = win.w;
  const winY = win.y;
  const winH = win.h;
  // The room seen through the glass: the back wall with its goods, a lit ceiling, then what stands in the window.
  m.vgrad(winX, winY, winW, winH, [
    [0, '#f8f4ea'],
    [0.1, d.interior],
    [0.8, d.interior],
    [1, shade(d.interior, 0.75)],
  ]);
  // Warm and moderate behind the glass at night (the goods dark against it), brightest at the ceiling.
  e.vgrad(winX, winY, winW, winH, [
    [0, shade(d.light, 0.62)],
    [0.12, shade(d.light, 0.4)],
    [1, shade(d.light, 0.2)],
  ]);
  ceilingLights(p, winX, winY, winW, 3, shade(d.light, 0.95));
  d.goods(p, winX, winY, winW, winH);
  p.d.c.clearRect(m.x(winX), m.y(winY), winW * m.sx, winH * m.sy);
  if (d.show) display(p, (q) => d.show!(q, winX, winY, winW, winH));
  room(p, winX, winY, winW, winH, d.grille ? 1.6 : 2.6, CELL_DESIGN.shop);
  // On the glass: a blind, the lettering, an OPEN sign; then the centre bar.
  const away = d.doorLeft ? winX + winW * 0.74 : winX + winW * 0.26;
  if (d.blind) {
    const bh = winH * d.blind;
    cut(p, winX, winY, winW, bh);
    m.rect(winX, winY, winW, bh, '#e9e1cf');
    for (let y = 0.05; y < bh; y += 0.06) m.rect(winX, winY + y, winW, 0.012, 'rgba(0,0,0,0.12)');
    m.rect(winX, winY + bh - 0.035, winW, 0.035, '#9a9080');
    e.rect(winX, winY, winW, bh, shade(d.light, 0.22));
  }
  if (d.glass) {
    const gy = winY + winH * (d.blind ? 0.42 : 0.3);
    const gw = winW / 2 - 0.3;
    cut(p, away - gw / 2, gy - 0.11, gw, 0.22);
    m.ink(d.glass, away, gy, 0.17, RAJDHANI, '#f4f0e4', gw, { weight: '700', outline: { w: 0.008, color: 'rgba(0,0,0,0.5)' } });
    e.text(d.glass, away, gy, 0.17, RAJDHANI, '#504a40', gw, '700');
  }
  if (d.open) openSign(p, d.doorLeft ? winX + winW - 0.6 : winX + 0.6, winY + winH * 0.55, '#ff4060');
  cut(p, winX + winW / 2 - 0.04, winY, 0.08, winH);
  m.rect(winX + winW / 2 - 0.04, winY, 0.08, winH, d.trim);
  e.rect(winX + winW / 2 - 0.04, winY, 0.08, winH, '#000');
  // The window's frame, and the bulkhead under it in panels.
  m.frame(winX - 0.06, winY - 0.04, winW + 0.12, winH + 0.08, 0.06, shade(d.trim, 0.7));
  const bY = winY + winH + 0.04;
  m.rect(winX - 0.06, bY, winW + 0.12, H - bY, '#2f2f33');
  m.rect(winX - 0.06, bY, winW + 0.12, 0.06, '#55555c');
  for (let k = 0; k < 3; k++) {
    const px = winX + 0.08 + (k * (winW - 0.04)) / 3;
    m.frame(px, bY + 0.14, (winW - 0.28) / 3, H - bY - 0.3, 0.025, 'rgba(255,255,255,0.1)');
  }
  drawShopDoor(p, d);
  // Glass reflections (daytime only: the colour map).
  for (const [gx, gw] of [
    [winX, winW],
    [shopDoorX(d) + 0.1, 0.8],
  ] as const) {
    const c = m.c;
    c.fillStyle = 'rgba(255,255,255,0.1)';
    c.beginPath();
    c.moveTo(m.x(gx + gw * 0.1), m.y(winY));
    c.lineTo(m.x(gx + gw * 0.42), m.y(winY));
    c.lineTo(m.x(gx + gw * 0.18), m.y(winY + winH));
    c.lineTo(m.x(gx), m.y(winY + winH));
    c.closePath();
    c.fill();
  }
  if (d.shutter) {
    const sh = winH * d.shutter;
    for (let y = 0; y < sh; y += 0.09) m.rect(winX, winY + y, winW, 0.05, '#9aa1a8');
    m.rect(winX, winY, winW, sh, 'rgba(110,116,122,0.45)');
    m.rect(winX - 0.05, winY + sh - 0.06, winW + 0.1, 0.08, '#555b61');
    cut(p, winX, winY, winW, sh + 0.02);
    e.rect(winX, winY, winW, sh, '#000');
  }
  if (d.grille) {
    for (let x = winX + 0.1; x < winX + winW; x += 0.18) {
      m.rect(x, winY, 0.035, winH, '#3a3a3a');
      e.rect(x, winY, 0.035, winH, '#000');
      cut(p, x, winY, 0.035, winH);
    }
    m.rect(winX, winY + winH * 0.33, winW, 0.03, '#3a3a3a');
    m.rect(winX, winY + winH * 0.66, winW, 0.03, '#3a3a3a');
    cut(p, winX, winY + winH * 0.33, winW, 0.03);
    cut(p, winX, winY + winH * 0.66, winW, 0.03);
  }
  d.sign?.(p, winX, winY, winW, winH);
  m.speckle(0, 1.0, W, H - 1.0, p.rng, 260, 'rgba(0,0,0,0.12)', 'rgba(255,255,255,0.07)');
  // Threshold under the window and piers.
  m.rect(0, H - 0.05, shopDoorX(d), 0.05, '#4b4b4b');
  m.rect(shopDoorX(d) + SHOP_DOOR_W, H - 0.05, W - shopDoorX(d) - SHOP_DOOR_W, 0.05, '#4b4b4b');
}

/** A blade sign's face: a framed panel with the shop's mark over its name, lit as its fascia is. */
function drawBlade(m: Painter, e: Painter, d: ShopDesign): void {
  const { w, h } = BLADE_SIZE;
  const ink = d.style === 'lightbox' ? d.letters : d.style === 'neon' ? d.neon : d.letters;
  m.rect(0, 0, w, h, '#2b2b2b');
  m.rect(0.03, 0.03, w - 0.06, h - 0.06, d.board);
  m.frame(0.05, 0.05, w - 0.1, h - 0.1, 0.012, ink);
  d.logo(m, w / 2, 0.3, 0.34, ink);
  // The name down the panel, letter under letter where it is one short word, else across in small type.
  const word = d.name.replace(/\s.*$/, '');
  if (word.length <= 6) {
    const step = (h - 0.62) / word.length;
    for (let k = 0; k < word.length; k++) m.text(word[k]!, w / 2, 0.58 + step * (k + 0.5), step * 0.9, ANTON, ink, w - 0.12);
  } else {
    m.text(word, w / 2, 0.8, 0.12, ANTON, ink, w - 0.1);
  }
  const lit = d.style === 'painted' ? 0.25 : d.style === 'cutout' ? 0.15 : 0.55;
  e.rect(0.03, 0.03, w - 0.06, h - 0.06, shade(d.board, lit));
  d.logo(e, w / 2, 0.3, 0.34, d.style === 'neon' ? d.neon : shade(ink, 0.7));
  if (word.length <= 6) {
    const step = (h - 0.62) / word.length;
    for (let k = 0; k < word.length; k++) e.text(word[k]!, w / 2, 0.58 + step * (k + 0.5), step * 0.9, ANTON, d.style === 'neon' ? d.neon : shade(ink, d.style === 'lightbox' ? 0.5 : 0.8), w - 0.12);
  } else {
    e.text(word, w / 2, 0.8, 0.12, ANTON, d.style === 'neon' ? d.neon : shade(ink, 0.8), w - 0.1);
  }
}

/** The digits 0-9 for the street numbers, gold on black, in the digit cell's top rows. */
function drawDigits(m: CanvasRenderingContext2D): void {
  const c = cellRect(CELLS.digits);
  m.fillStyle = '#000';
  m.fillRect(c.x, c.y, c.w, c.h);
  m.font = `400 ${DIGIT_PX_H - 4}px ${ANTON}`;
  m.textAlign = 'center';
  m.textBaseline = 'middle';
  m.fillStyle = '#ffffff';
  for (let k = 0; k < 10; k++) m.fillText(String(k), c.x + k * DIGIT_PX + DIGIT_PX / 2, c.y + DIGIT_PX_H / 2 + 1);
}

function lobbyBase(p: Pair, wall: string): { W: number; H: number } {
  const { m, e } = p;
  const W = CELL_DESIGN.lobby.w;
  const H = CELL_DESIGN.lobby.h;
  m.rect(0, 0, W, H, '#2c3138');
  // Interior behind tinted glass: by day the glass reads mostly by its reflections.
  m.vgrad(0.15, 0.4, W - 0.3, H - 0.45, [
    [0, '#9c978e'],
    [0.12, wall],
    [0.85, '#6f6a62'],
    [1, '#55524d'],
  ]);
  // A softly lit interior: bright downlights, the walls in their warm spill.
  e.vgrad(0.15, 0.4, W - 0.3, H - 0.45, [
    [0, '#a08c6c'],
    [0.3, '#7a6850'],
    [0.85, '#544838'],
    [1, '#3a3128'],
  ]);
  for (let k = 0; k < 4; k++) {
    const lx = 0.5 + k * ((W - 1) / 3);
    m.rect(lx - 0.35, 0.45, 0.7, 0.08, '#fffbe8');
    e.rect(lx - 0.35, 0.45, 0.7, 0.08, '#f0e8d8');
    e.glow(lx, 0.7, 0.8, 'rgba(255,236,200,0.2)');
  }
  // Head band.
  m.rect(0, 0, W, 0.38, '#3a4048');
  m.rect(0, 0.34, W, 0.04, '#5b636d');
  return { W, H };
}

function lobbyMullions(p: Pair, W: number, H: number): void {
  const { m, e } = p;
  for (const x of [0.15, 1.7, W - 1.7, W - 0.15]) {
    m.rect(x - 0.05, 0.38, 0.1, H - 0.38, '#2c3138');
    e.rect(x - 0.05, 0.38, 0.1, H - 0.38, '#000');
    cut(p, x - 0.05, 0.38, 0.1, H - 0.38);
  }
  m.rect(0, 3.15, W, 0.07, '#2c3138');
  e.rect(0, 3.15, W, 0.07, '#000');
  cut(p, 0, 3.15, W, 0.07);
  // Sky reflection on the glass.
  const c = m.c;
  c.fillStyle = 'rgba(200,225,255,0.16)';
  c.beginPath();
  c.moveTo(m.x(0.3), m.y(0.4));
  c.lineTo(m.x(2.6), m.y(0.4));
  c.lineTo(m.x(0.9), m.y(H));
  c.lineTo(m.x(0.15), m.y(H));
  c.closePath();
  c.fill();
  m.rect(0, H - 0.08, W, 0.08, '#3d4148');
}

function drawLobbyRevolving(p: Pair): void {
  const { W, H } = lobbyBase(p, '#8f897d');
  const { m, e } = p;
  // Reception desk and plants behind the glass.
  m.rect(4.6, H - 1.2, 1.4, 1.1, '#4a3628');
  m.rect(4.6, H - 1.25, 1.4, 0.08, '#d8c9a8');
  e.rect(4.6, H - 1.2, 1.4, 1.1, '#18120e');
  lobbyArt(p, 0.6, 2.2, 1.3, 1.1, ['#9fc5d9', '#f0d9b5', '#5a7a4a', '#3d5a3a'], 0);
  room(p, 0.15, 0.4, W - 0.3, H - 0.45, 4.5, CELL_DESIGN.lobby);
  lobbyMullions(p, W, H);
  // Revolving door drum.
  const cx = W / 2;
  cut(p, cx - 1.3, H - 3.05, 2.6, 3.05);
  m.rect(cx - 1.3, H - 3.05, 2.6, 0.28, '#23272d');
  m.rect(cx - 1.3, H - 3.05, 2.6, 0.05, '#7d8794');
  m.vgrad(cx - 1.2, H - 2.77, 2.4, 2.72, [
    [0, 'rgba(190,210,225,0.55)'],
    [1, 'rgba(90,105,120,0.55)'],
  ]);
  for (const x of [cx - 1.2, cx - 0.55, cx, cx + 0.55, cx + 1.2]) {
    m.rect(x - 0.035, H - 2.77, 0.07, 2.72, '#2c3138');
    e.rect(x - 0.035, H - 2.77, 0.07, 2.72, '#000');
  }
  m.rect(cx - 1.2, H - 1.5, 2.4, 0.05, '#9aa4ae');
}

function drawLobbyDoors(p: Pair): void {
  const { W, H } = lobbyBase(p, '#8b8579');
  const { m, e } = p;
  m.rect(2.6, H - 2.3, 1.3, 0.45, '#3a2f28');
  lobbyChair(p, 0.7, H - 0.1, '#7a4b33');
  lobbyChair(p, W - 1.5, H - 0.1, '#7a4b33');
  room(p, 0.15, 0.4, W - 0.3, H - 0.45, 4.5, CELL_DESIGN.lobby);
  lobbyMullions(p, W, H);
  // Stone surround with double glass doors, and the street number over them.
  const cx = W / 2;
  cut(p, cx - 1.25, H - 3.3, 2.5, 3.3);
  m.rect(cx - 1.25, H - 3.3, 2.5, 3.3, '#bdb6aa');
  m.rect(cx - 1.25, H - 3.3, 2.5, 0.1, '#d8d2c6');
  m.rect(cx - 0.95, H - 2.8, 1.9, 2.8, '#1e2329');
  for (const x of [cx - 0.9, cx + 0.03]) {
    m.vgrad(x, H - 2.72, 0.87, 2.64, [
      [0, '#a9bccb'],
      [1, '#56697a'],
    ]);
    e.vgrad(x, H - 2.72, 0.87, 2.64, [
      [0, '#ffe9c4'],
      [1, '#5a5040'],
    ]);
    m.rect(x + 0.1, H - 1.45, 0.67, 0.05, '#c9cfd4');
  }
  m.text('1200', cx, H - 3.0, 0.34, RAJDHANI, '#2a2a2a', 1.2, '700');
}

function drawLobbyGlass(p: Pair): void {
  const { W, H } = lobbyBase(p, '#8d877d');
  const { m, e } = p;
  // A quiet stretch of lobby: slatted back wall, a low bench and one plant (mirrored on alternate quads).
  for (let x = 0.5; x < W - 0.3; x += 0.32) m.rect(x, 1.2, 0.05, H - 2.1, 'rgba(120,96,70,0.18)');
  m.rect(1.4, H - 0.85, 2.6, 0.32, '#3d3a36');
  m.rect(1.55, H - 0.53, 0.12, 0.45, '#2a2724');
  m.rect(3.73, H - 0.53, 0.12, 0.45, '#2a2724');
  e.rect(1.4, H - 0.85, 2.6, 0.75, '#141210');
  // A directory board of the building's tenants and a reception counter at the back.
  m.rect(4.35, 1.25, 1.4, 1.05, '#2a2724');
  m.rect(4.42, 1.32, 1.26, 0.18, '#b89a5a');
  for (let k = 0; k < 7; k++) m.rect(4.47, 1.6 + k * 0.095, 0.55 + ((k * 37) % 5) * 0.1, 0.035, '#e8e0cc');
  e.rect(4.35, 1.25, 1.4, 1.05, '#4a4030');
  m.rect(4.1, H - 1.15, 1.9, 1.05, '#c9c2b5');
  m.rect(4.1, H - 1.2, 1.9, 0.08, '#6b5a48');
  room(p, 0.15, 0.4, W - 0.3, H - 0.45, 4.5, CELL_DESIGN.lobby);
  lobbyMullions(p, W, H);
}

/** Framed art on a lobby's back wall: a landscape, rings or a field of strokes (`kind` 0-2), in its colours. */
function lobbyArt(p: Pair, x: number, y: number, w: number, h: number, cols: string[], kind = 0): void {
  const { m } = p;
  m.rect(x - 0.05, y - 0.05, w + 0.1, h + 0.1, '#d8d0c0');
  m.rect(x - 0.02, y - 0.02, w + 0.04, h + 0.04, '#2a2622');
  if (kind === 0) {
    // Hills under a sky, a sun low over them.
    m.vgrad(x, y, w, h, [
      [0, cols[0]!],
      [1, cols[1]!],
    ]);
    m.circle(x + w * 0.7, y + h * 0.42, Math.min(w, h) * 0.12, '#f6e7c1');
    m.ellipse(x + w * 0.3, y + h, w * 0.55, h * 0.42, cols[2]!);
    m.ellipse(x + w * 0.85, y + h, w * 0.4, h * 0.28, cols[3] ?? cols[2]!);
  } else if (kind === 1) {
    m.rect(x, y, w, h, '#f1ece2');
    for (let k = 0; k < cols.length; k++) m.ring(x + w * (0.35 + 0.15 * k), y + h * (0.45 + 0.08 * (k % 2)), Math.min(w, h) * (0.32 - 0.06 * k), 0.05, cols[k]!);
  } else {
    m.rect(x, y, w, h, cols[0]!);
    for (let k = 0; k < 9; k++) m.line(x + w * ((k * 0.37) % 1), y + h * 0.15, x + w * (((k * 0.37) % 1) + 0.12), y + h * 0.85, 0.06, cols[1 + (k % (cols.length - 1))]!);
  }
}

/** A lounge armchair seen from the street, standing on the lobby floor at `floor`. */
function lobbyChair(p: Pair, x: number, floor: number, col: string): void {
  const { m, e } = p;
  m.rect(x, floor - 0.85, 0.8, 0.5, col);
  m.rect(x - 0.08, floor - 0.6, 0.96, 0.32, col);
  m.rect(x + 0.05, floor - 0.28, 0.08, 0.28, '#1d1b19');
  m.rect(x + 0.67, floor - 0.28, 0.08, 0.28, '#1d1b19');
  e.rect(x - 0.08, floor - 0.85, 0.96, 0.85, '#120f0c');
}

function drawLobbyLounge(p: Pair): void {
  const { W, H } = lobbyBase(p, '#9a8e7c');
  const { m, e } = p;
  m.rect(0.5, H - 0.2, W - 1.0, 0.12, '#6e3b2f');
  lobbyChair(p, 0.9, H - 0.15, '#2f5d62');
  lobbyChair(p, 2.4, H - 0.15, '#2f5d62');
  m.rect(1.8, H - 0.6, 0.55, 0.06, '#d9d2c4');
  m.rect(2.0, H - 0.55, 0.12, 0.45, '#3a3430');
  // Floor lamp and a long bookcase.
  m.rect(4.0, H - 2.2, 0.05, 2.1, '#2a2622');
  m.ellipse(4.02, H - 2.25, 0.25, 0.15, '#f6e7c1');
  e.ellipse(4.02, H - 2.25, 0.3, 0.2, '#ffe2a6');
  e.glow(4.02, H - 2.0, 0.9, 'rgba(255,220,160,0.45)');
  m.rect(4.4, H - 2.6, 1.7, 2.5, '#5a4030');
  for (let k = 0; k < 5; k++) {
    m.rect(4.45, H - 2.55 + k * 0.5, 1.6, 0.04, '#3b2a1f');
    for (let j = 0; j < 9; j++) m.rect(4.5 + j * 0.17, H - 2.5 + k * 0.5, 0.11, 0.4, ['#a63d40', '#e9b872', '#90a959', '#6494aa', '#d9d2c4'][(j + k) % 5]!);
  }
  room(p, 0.15, 0.4, W - 0.3, H - 0.45, 4.5, CELL_DESIGN.lobby);
  lobbyMullions(p, W, H);
}

function drawLobbyGallery(p: Pair): void {
  const { W, H } = lobbyBase(p, '#d8d2c6');
  const { m } = p;
  lobbyArt(p, 0.5, 1.4, 1.6, 1.3, ['#c96f4a', '#f2d6a2', '#7a4a3a', '#a0583a'], 0);
  lobbyArt(p, 2.6, 1.2, 1.3, 1.7, ['#1d3557', '#c9a24a', '#8a8f96'], 1);
  lobbyArt(p, 4.4, 1.5, 1.6, 1.1, ['#2b2d35', '#e9c46a', '#d8dde2', '#7d8a96'], 2);
  // A plinth with a sculpture, and a bench.
  m.rect(3.0, H - 1.0, 0.6, 0.9, '#efebe4');
  m.ellipse(3.3, H - 1.35, 0.22, 0.35, '#8a6f4d');
  m.rect(4.6, H - 0.6, 1.4, 0.18, '#3d3a36');
  room(p, 0.15, 0.4, W - 0.3, H - 0.45, 4.5, CELL_DESIGN.lobby);
  lobbyMullions(p, W, H);
}

function drawBank(p: Pair): void {
  // The street number and the hall behind come from the High shader's bank room (ROOM_LOOK[BANK_ROOM]).
  const { m, e, rng } = p;
  const W = CELL_DESIGN.lobby.w;
  const H = CELL_DESIGN.lobby.h;
  m.rect(0, 0, W, H, '#d6ccb7');
  for (let y = 0.9; y < H; y += 0.5) m.rect(0, y, W, 0.035, '#b3a990');
  m.speckle(0, 0, W, H, rng, 400, 'rgba(90,80,60,0.15)', 'rgba(255,255,255,0.12)');
  // Entablature with dentils.
  m.rect(0, 0, W, 0.85, '#e4dbc8');
  m.rect(0, 0.78, W, 0.07, '#a89e86');
  for (let x = 0.1; x < W; x += 0.28) m.rect(x, 0.62, 0.14, 0.14, '#c9bfa8');
  // Pilasters.
  for (const x of [0.35, W - 1.0]) {
    m.rect(x, 0.85, 0.65, H - 0.85, '#e7dfcd');
    m.rect(x - 0.08, 0.85, 0.81, 0.28, '#d2c8b2');
    m.rect(x - 0.08, H - 0.45, 0.81, 0.45, '#cfc5ae');
    for (let k = 1; k < 4; k++) m.rect(x + k * 0.16, 1.2, 0.03, H - 1.7, '#cdc3ad');
  }
  // Recessed entrance: transom and bronze doors.
  m.rect(1.55, 1.35, W - 3.1, H - 1.35, '#5b5346');
  m.rect(1.8, 1.55, W - 3.6, 1.05, '#2a2f35');
  m.vgrad(1.88, 1.62, W - 3.76, 0.9, [
    [0, '#c4d3dc'],
    [1, '#6f8291'],
  ]);
  // The banking hall through the transom and the doors' glass: marble, a counter with its grilles, a clock.
  const dTop = 2.8;
  const hx = 1.88;
  const hw = W - 3.76;
  m.vgrad(hx, 1.62, hw, H - 1.62 - BANK_STEP_TOP, [
    [0, '#efe4cc'],
    [0.5, '#d8ccb4'],
    [1, '#9a8c74'],
  ]);
  e.vgrad(hx, 1.62, hw, H - 1.62 - BANK_STEP_TOP, [
    [0, '#b0966a'],
    [1, '#4a3c2a'],
  ]);
  m.circle(W / 2, 1.95, 0.22, '#f4efe2');
  m.ring(W / 2, 1.95, 0.22, 0.04, '#b08a3a');
  m.line(W / 2, 1.95, W / 2, 1.82, 0.02, '#222');
  m.line(W / 2, 1.95, W / 2 + 0.1, 1.98, 0.02, '#222');
  const cy = H - BANK_STEP_TOP - 1.25;
  m.rect(hx, cy, hw, 1.25, '#5b4a32');
  m.rect(hx, cy - 0.06, hw, 0.08, '#e8e2d6');
  for (let k = 0; k < 4; k++) {
    const gx = hx + 0.12 + k * (hw / 4);
    m.rect(gx, cy - 0.75, hw / 4 - 0.24, 0.68, 'rgba(200,170,90,0.35)');
    for (let j = 0; j < 5; j++) m.rect(gx + j * ((hw / 4 - 0.24) / 4), cy - 0.75, 0.02, 0.68, '#b08a3a');
  }
  e.rect(hx, cy, hw, 1.25, '#1e160c');
  room(p, hx, 1.62, hw, H - 1.62 - BANK_STEP_TOP, 5.5, CELL_DESIGN.lobby);
  // Transom bars, then the doors' bronze frames round their glass.
  for (let k = 1; k < 4; k++) {
    m.rect(hx + (k * hw) / 4, 1.62, 0.04, 0.9, '#2a2f35');
    cut(p, hx + (k * hw) / 4, 1.62, 0.04, 0.9);
  }
  m.rect(1.85, dTop - 0.28, W - 3.7, 0.28, '#2a2f35');
  cut(p, 1.85, dTop - 0.28, W - 3.7, 0.28);
  for (const x of [1.85, W / 2]) {
    const dw = W / 2 - 1.85;
    for (const [rx, ry, rw, rh] of [[x, dTop, dw, 0.14], [x, H - BANK_STEP_TOP - 0.5, dw, 0.5], [x, dTop, 0.14, H - dTop], [x + dw - 0.14, dTop, 0.14, H - dTop]] as const) {
      m.rect(rx, ry, rw, rh, '#8a6a3a');
      e.rect(rx, ry, rw, rh, '#000');
      cut(p, rx, ry, rw, rh);
    }
    m.rect(x + 0.14, H - BANK_STEP_TOP - 0.5, dw - 0.28, 0.04, '#c9a24a');
    m.rect(x + (x < W / 2 ? dw - 0.3 : 0.22), dTop + 1.3, 0.06, 0.6, '#c9a24a');
    cut(p, x + (x < W / 2 ? dw - 0.3 : 0.22), dTop + 1.3, 0.06, 0.6);
  }
  // Lanterns either side of the doors.
  for (const x of [1.25, W - 1.25]) {
    m.rect(x - 0.12, 3.0, 0.24, 0.42, '#2d2a24');
    m.rect(x - 0.09, 3.05, 0.18, 0.3, '#fff2c4');
    e.rect(x - 0.09, 3.05, 0.18, 0.3, '#ffffff');
    e.glow(x, 3.2, 0.9, 'rgba(255,220,160,0.55)');
  }
  m.rect(0, H - 0.12, W, 0.12, '#b8ae98');
}

function drawRollup(p: Pair): void {
  const { m, e, rng } = p;
  const W = CELL_DESIGN.rollup.w;
  const H = CELL_DESIGN.rollup.h;
  m.rect(0, 0, W, H, '#9b9990');
  m.speckle(0, 0, W, H, rng, 700, 'rgba(40,40,40,0.18)', 'rgba(255,255,255,0.1)');
  for (let k = 0; k < 6; k++) m.rect(rng.range(0, W), 0, rng.range(0.05, 0.2), rng.range(0.6, 2.2), 'rgba(70,60,50,0.12)');
  // Roll-up door with its housing, frame and guards.
  const dx = 0.5;
  const dw = 4.4;
  const dt = 0.9;
  m.rect(dx - 0.15, dt - 0.4, dw + 0.3, 0.4, '#5c6168');
  m.rect(dx - 0.12, dt, 0.12, H - dt, '#44494f');
  m.rect(dx + dw, dt, 0.12, H - dt, '#44494f');
  for (let y = dt; y < H - 0.05; y += 0.11) {
    m.rect(dx, y, dw, 0.06, '#94a1ae');
    m.rect(dx, y + 0.06, dw, 0.05, '#7a8693');
  }
  m.rect(dx, H - 0.14, dw, 0.1, '#3b3f44');
  m.rect(dx + dw / 2 - 0.2, H - 0.45, 0.4, 0.06, '#2a2d31');
  for (const gx of [dx - 0.3, dx + dw + 0.12]) {
    for (let k = 0; k < 6; k++) m.rect(gx, H - 1.1 + k * 0.18, 0.18, 0.09, k % 2 ? '#1c1c1c' : '#f2c230');
  }
  // Personnel door and its lamp.
  const px = 5.4;
  m.rect(px - 0.06, H - 2.2, 0.98, 2.2, '#3c4044');
  m.rect(px, H - 2.14, 0.86, 2.14, '#3e5c4a');
  m.rect(px + 0.25, H - 1.95, 0.36, 0.32, '#9fb6c4');
  m.rect(px + 0.68, H - 1.15, 0.08, 0.12, '#c8c8c8');
  m.rect(px + 0.28, H - 2.75, 0.3, 0.2, '#2c2c2c');
  m.rect(px + 0.31, H - 2.72, 0.24, 0.12, '#fff6d8');
  e.rect(px + 0.31, H - 2.72, 0.24, 0.12, '#ffffff');
  e.glow(px + 0.43, H - 2.4, 1.6, 'rgba(255,214,150,0.55)');
  e.rect(px + 0.25, H - 1.95, 0.36, 0.32, '#806a48');
}

function houseWall(p: Pair): { W: number; H: number } {
  const { m, rng } = p;
  const W = CELL_DESIGN.house.w;
  const H = CELL_DESIGN.house.h;
  // Same base colour as the 'house' facade so the building tint matches above and below.
  m.rect(0, 0, W, H, '#efe5d6');
  m.speckle(0, 0, W, H, rng, 500, 'rgba(60,50,40,0.06)', 'rgba(255,255,255,0.08)');
  m.rect(0, H - HOUSE_SILL, W, HOUSE_SILL, '#a39b8e');
  m.rect(0, H - HOUSE_SILL, W, 0.04, '#8a8276');
  return { W, H };
}

function houseWindow(p: Pair, x: number, w: number, top: number, h: number, curtain: number): void {
  const { m, e } = p;
  m.rect(x - 0.42, top - 0.05, 0.36, h + 0.1, '#3f5d4a');
  m.rect(x + w + 0.06, top - 0.05, 0.36, h + 0.1, '#3f5d4a');
  for (let k = 0; k < 6; k++) {
    m.rect(x - 0.38, top + 0.08 + k * (h / 6), 0.28, 0.03, '#2f4a3a');
    m.rect(x + w + 0.1, top + 0.08 + k * (h / 6), 0.28, 0.03, '#2f4a3a');
  }
  m.rect(x - 0.06, top - 0.06, w + 0.12, h + 0.12, '#fbfaf6');
  m.vgrad(x, top, w, h, [
    [0, '#8fa9bd'],
    [1, '#3e5163'],
  ]);
  e.vgrad(x, top, w, h, [
    [0, '#ffe6b8'],
    [1, '#a8875a'],
  ]);
  if (curtain > 0) {
    m.rect(x, top, w * curtain, h, '#c9a27e');
    m.rect(x + w * (1 - curtain), top, w * curtain, h, '#c9a27e');
    e.rect(x, top, w * curtain, h, '#4a3420');
    e.rect(x + w * (1 - curtain), top, w * curtain, h, '#4a3420');
  }
  m.rect(x + w / 2 - 0.03, top, 0.06, h, '#fbfaf6');
  m.rect(x, top + h / 2 - 0.03, w, 0.06, '#fbfaf6');
  e.rect(x + w / 2 - 0.03, top, 0.06, h, '#000');
  e.rect(x, top + h / 2 - 0.03, w, 0.06, '#000');
  // Flower box.
  m.rect(x - 0.08, top + h + 0.06, w + 0.16, 0.18, '#7a4e2d');
  for (let k = 0; k < 8; k++) m.circle(x + (k + 0.5) * (w / 8), top + h + 0.04, 0.06, ['#e63946', '#f4a261', '#e9c46a', '#ff70a6'][k % 4]!);
}

function houseDoor(p: Pair, cx: number, color: string, sidelights: boolean): void {
  const { m, e } = p;
  const H = CELL_DESIGN.house.h;
  const top = H - HOUSE_SILL - 2.1;
  m.rect(cx - 0.62, top - 0.12, 1.24, 2.1 + 0.12, '#fbfaf6');
  if (sidelights) {
    for (const sx of [cx - 0.78, cx + 0.56]) {
      m.rect(sx, top, 0.22, 2.1, '#fbfaf6');
      m.vgrad(sx + 0.04, top + 0.05, 0.14, 2.0, [
        [0, '#9fb6c8'],
        [1, '#4b5f70'],
      ]);
      e.rect(sx + 0.04, top + 0.05, 0.14, 2.0, '#d9b47a');
    }
  }
  m.rect(cx - 0.5, top, 1.0, 2.1, color);
  for (let k = 0; k < 3; k++) {
    m.rect(cx - 0.36 + k * 0.26, top + 0.14, 0.2, 0.3, '#a9c0d0');
    e.rect(cx - 0.36 + k * 0.26, top + 0.14, 0.2, 0.3, '#ffd99a');
  }
  m.rect(cx - 0.38, top + 0.65, 0.76, 0.6, 'rgba(0,0,0,0.12)');
  m.rect(cx - 0.38, top + 1.35, 0.76, 0.6, 'rgba(0,0,0,0.12)');
  m.circle(cx + 0.36, top + 1.1, 0.04, '#d4af37');
}

function porchLamp(p: Pair, x: number): void {
  const H = CELL_DESIGN.house.h;
  const y = H - HOUSE_SILL - 1.75;
  p.m.rect(x - 0.08, y - 0.14, 0.16, 0.3, '#2a2a2a');
  p.m.rect(x - 0.06, y - 0.1, 0.12, 0.2, '#fff1c4');
  p.e.rect(x - 0.06, y - 0.1, 0.12, 0.2, '#ffffff');
  p.e.glow(x, y, 0.7, 'rgba(255,214,150,0.6)');
}

function drawHouseDoorA(p: Pair): void {
  const { W } = houseWall(p);
  const cx = W * HOUSE_DOOR_U.a;
  houseDoor(p, cx, '#7a3b2e', false);
  porchLamp(p, cx + 0.85);
  houseWindow(p, 3.85, 1.7, 0.75, 1.25, 0.18);
}

function drawHouseDoorB(p: Pair): void {
  const { W } = houseWall(p);
  const cx = W * HOUSE_DOOR_U.b;
  houseDoor(p, cx, '#2f4a6b', true);
  porchLamp(p, cx - 1.0);
  houseWindow(p, 0.75, 1.2, 0.8, 1.2, 0);
  houseWindow(p, W - 1.95, 1.2, 0.8, 1.2, 0.22);
}

function drawHouseWindows(p: Pair): void {
  const { W } = houseWall(p);
  houseWindow(p, 0.95, 1.55, 0.75, 1.3, 0.2);
  houseWindow(p, W - 2.5, 1.55, 0.75, 1.3, 0);
}

function drawSwatches(m: CanvasRenderingContext2D, e: CanvasRenderingContext2D): void {
  // Gun shop fascia: a plain dark board under the big BANG BANG GUNS sign.
  const x = SWATCHES.gunFascia * SWATCH_PX_W;
  m.fillStyle = '#1c1c22';
  m.fillRect(x, SWATCH_Y, SWATCH_PX_W, SWATCH_PX_H);
  m.fillStyle = '#ff8a1f';
  m.fillRect(x, SWATCH_Y + 5, SWATCH_PX_W, 1);
  m.fillRect(x, SWATCH_Y + SWATCH_PX_H - 6, SWATCH_PX_W, 1);
  e.fillStyle = '#ff8a1f';
  e.fillRect(x, SWATCH_Y + 5, SWATCH_PX_W, 1);
  e.fillRect(x, SWATCH_Y + SWATCH_PX_H - 6, SWATCH_PX_W, 1);
}

export interface StorefrontAtlas {
  map: THREE.Texture;
  emissive: THREE.Texture;
  /** What is seen through each cell's glass; alpha is the see-through mask. */
  interior: THREE.Texture;
}

/** Colour and emissive atlas of every ground-floor frontage. */
export function storefrontAtlas(): StorefrontAtlas {
  const [cm, m] = canvas(ATLAS_W, ATLAS_H);
  const [ce, e] = canvas(ATLAS_W, ATLAS_H);
  const [ci, ic] = canvas(ATLAS_W, ATLAS_H);
  ic.clearRect(0, 0, ATLAS_W, ATLAS_H);
  m.fillStyle = '#808080';
  m.fillRect(0, 0, ATLAS_W, ATLAS_H);
  e.fillStyle = '#000';
  e.fillRect(0, 0, ATLAS_W, ATLAS_H);
  const [, dc] = canvas(ATLAS_W, ATLAS_H);
  const rng = new Rng(2024);
  const paint = (cell: number, design: { w: number; h: number }, draw: (p: Pair) => void): void => {
    const r = cellRect(cell);
    // Keep every cell's drawing inside its own rectangle, then pad the gutter around it.
    for (const c of [m, e, ic]) {
      c.save();
      c.beginPath();
      c.rect(r.x, r.y, r.w, r.h);
      c.clip();
    }
    const painter = (c: CanvasRenderingContext2D) => new Painter(c, r.x, r.y, design.w, design.h, r.w, r.h);
    draw({ m: painter(m), e: painter(e), i: painter(ic), d: painter(dc), rng, cell });
    m.restore();
    e.restore();
    ic.restore();
    extrude(m, cm, r.x, r.y, r.w, r.h, CELL_GUTTER);
    extrude(e, ce, r.x, r.y, r.w, r.h, CELL_GUTTER);
    extrude(ic, ci, r.x, r.y, r.w, r.h, CELL_GUTTER);
  };
  SHOP_DESIGNS.forEach((d, i) => paint(i, CELL_DESIGN.shop, (p) => drawShop(p, d)));
  paint(CELLS.lobbyRevolving, CELL_DESIGN.lobby, drawLobbyRevolving);
  paint(CELLS.lobbyDoors, CELL_DESIGN.lobby, drawLobbyDoors);
  paint(CELLS.lobbyGlass, CELL_DESIGN.lobby, drawLobbyGlass);
  paint(CELLS.bank, CELL_DESIGN.lobby, drawBank);
  paint(CELLS.rollup, CELL_DESIGN.rollup, drawRollup);
  paint(CELLS.houseDoorA, CELL_DESIGN.house, drawHouseDoorA);
  paint(CELLS.houseDoorB, CELL_DESIGN.house, drawHouseDoorB);
  paint(CELLS.houseWindows, CELL_DESIGN.house, drawHouseWindows);
  paint(CELLS.lobbyLounge, CELL_DESIGN.lobby, drawLobbyLounge);
  paint(CELLS.lobbyGallery, CELL_DESIGN.lobby, drawLobbyGallery);
  // The blade-sign faces, each clipped to its own rectangle, and the digits.
  SHOP_DESIGNS.forEach((d, i) => {
    const slot = BLADE_SLOT[i];
    if (slot === undefined) return;
    const r = bladeRect(slot);
    for (const c of [m, e]) {
      c.save();
      c.beginPath();
      c.rect(r.x, r.y, r.w, r.h);
      c.clip();
    }
    drawBlade(new Painter(m, r.x, r.y, BLADE_SIZE.w, BLADE_SIZE.h, r.w, r.h), new Painter(e, r.x, r.y, BLADE_SIZE.w, BLADE_SIZE.h, r.w, r.h), d);
    m.restore();
    e.restore();
  });
  for (const cell of [CELLS.blades, CELLS.blades + 1]) {
    const r = cellRect(cell);
    extrude(m, cm, r.x, r.y, r.w, r.h, CELL_GUTTER);
    extrude(e, ce, r.x, r.y, r.w, r.h, CELL_GUTTER);
  }
  drawDigits(m);
  drawSwatches(m, e);
  const map = toTexture(cm, true, false);
  const emissive = toTexture(ce, true, false);
  const interior = toTexture(ci, true, false);
  interior.name = 'storefront-interior';
  // 11 MB that only the painting needs.
  sinkCanvas = null;
  return { map, emissive, interior };
}
