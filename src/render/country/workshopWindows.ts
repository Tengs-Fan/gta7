// What stands in the windows of Kiln Point's nine workshops (workshops.ts builds their sheds): three windows to a trade, each
// its own picture, all painted on one sheet. Every picture is drawn in centimetres of its window, 440 by 310, about one eye
// (EYE), so that floors, benches and boats run back to the same point. As it paints, a picture notes where its lamps and its
// fires are; the sheet's smaller twin is the same picture as those alone light it, for the material to give back after dark.

import type * as THREE from 'three';
import { Rng } from '../../core/rng';
import { bakedSheet, canvas, toTexture } from '../textures/misc';

const DISPLAY = 'Anton, Impact, "Arial Black", sans-serif';
const SERIF = 'Georgia, "Times New Roman", serif';

/** The sheet (px): six windows across, a trade to every three. Each cell keeps PAD px of its frame's colour round its picture. */
const SHEET = { w: 3072, h: 2048 } as const;
const CELL = { w: 512, h: 408 } as const;
const COLS = 6;
const PAD = 6;
const TRADES = 9;
const VARIANTS = 3;
/** The glow is this much smaller than the picture. */
const GLOW_SHRINK = 2;

/** A window (cm), the eye before it, and the room behind it. */
const W = 440;
const H = 310;
const EYE = { x: 220, y: 165, d: 620 } as const;
const DEPTH = 300;
const FLOOR = 300;
const WALL = { l: -4, r: 444, t: -6 } as const;

const FRAME = '#14191b';
const WARM = '255,204,138';
const COOL = '190,224,255';
const FIRE = '255,132,44';

type Pt = readonly [number, number];
interface Light {
  x: number;
  y: number;
  r: number;
  rgb: string;
  a: number;
}

/** How much smaller a thing z cm behind the glass looks, and where a point there is seen. */
const near = (z: number): number => EYE.d / (EYE.d + z);
const at = (x: number, y: number, z: number): Pt => [EYE.x + (x - EYE.x) * near(z), EYE.y + (y - EYE.y) * near(z)];

/** Adds a pool of light to what is painted. */
function shine(c: CanvasRenderingContext2D, { x, y, r, rgb, a }: Light): void {
  const g = c.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, `rgba(${rgb},${a})`);
  g.addColorStop(0.4, `rgba(${rgb},${a * 0.5})`);
  g.addColorStop(1, `rgba(${rgb},0)`);
  c.save();
  c.globalCompositeOperation = 'lighter';
  c.fillStyle = g;
  c.fillRect(x - r, y - r, r * 2, r * 2);
  c.restore();
}

interface Room {
  wall: 'brick' | 'plank' | 'plaster' | 'steel';
  back: string;
  side: string;
  floor: string;
  ceil: string;
}
interface Maker {
  coat: string;
  skin: string;
  hair: string;
  /** Where the hands are: left x, y, right x, y. */
  hands: readonly [number, number, number, number];
  apron?: string;
  legs?: string;
  hat?: string;
  /** Which way they look, -1 to 1. */
  look?: number;
}

class Brush {
  /** What lights the room, and what burns of itself, in the window's centimetres. */
  readonly lights: Light[] = [];
  readonly fires: Light[] = [];
  private ox = 0;
  private oy = 0;
  private k = 1;

  constructor(readonly c: CanvasRenderingContext2D, readonly rng: Rng) {}

  // Plain shapes

  rect(x: number, y: number, w: number, h: number, fill: string): void {
    this.c.fillStyle = fill;
    this.c.fillRect(x, y, w, h);
  }
  fade(x: number, y: number, w: number, h: number, top: string, bottom: string): void {
    const g = this.c.createLinearGradient(0, y, 0, y + h);
    g.addColorStop(0, top);
    g.addColorStop(1, bottom);
    this.c.fillStyle = g;
    this.c.fillRect(x, y, w, h);
  }
  oval(x: number, y: number, rx: number, ry: number, fill: string, turn = 0): void {
    this.c.fillStyle = fill;
    this.c.beginPath();
    this.c.ellipse(x, y, rx, ry, turn, 0, Math.PI * 2);
    this.c.fill();
  }
  disc(x: number, y: number, r: number, fill: string): void {
    this.oval(x, y, r, r, fill);
  }
  ring(x: number, y: number, r: number, width: number, color: string, from = 0, to = Math.PI * 2): void {
    this.c.strokeStyle = color;
    this.c.lineWidth = width;
    this.c.lineCap = 'butt';
    this.c.beginPath();
    this.c.arc(x, y, r, from, to);
    this.c.stroke();
  }
  poly(fill: string, ...p: number[]): void {
    this.c.beginPath();
    this.c.moveTo(p[0], p[1]);
    for (let i = 2; i < p.length; i += 2) this.c.lineTo(p[i], p[i + 1]);
    this.c.closePath();
    this.c.fillStyle = fill;
    this.c.fill();
  }
  private pen(color: string, width: number): void {
    this.c.strokeStyle = color;
    this.c.lineWidth = width;
    this.c.lineCap = this.c.lineJoin = 'round';
  }
  line(color: string, width: number, ...p: number[]): void {
    this.pen(color, width);
    this.c.beginPath();
    this.c.moveTo(p[0], p[1]);
    for (let i = 2; i < p.length; i += 2) this.c.lineTo(p[i], p[i + 1]);
    this.c.stroke();
  }
  /** A line that bends past the points between its ends. */
  bend(color: string, width: number, ...p: number[]): void {
    this.pen(color, width);
    this.c.beginPath();
    this.c.moveTo(p[0], p[1]);
    const last = p.length - 2;
    for (let i = 2; i < last; i += 2) {
      const end = i + 2 === last;
      this.c.quadraticCurveTo(p[i], p[i + 1], end ? p[last] : (p[i] + p[i + 2]) / 2, end ? p[last + 1] : (p[i + 1] + p[i + 3]) / 2);
    }
    if (last === 2) this.c.lineTo(p[2], p[3]);
    this.c.stroke();
  }
  /** A smooth closed shape; a point given twice is a corner. */
  private round(p: readonly number[]): void {
    const n = p.length;
    this.c.moveTo((p[n - 2] + p[0]) / 2, (p[n - 1] + p[1]) / 2);
    for (let i = 0; i < n; i += 2) {
      const j = (i + 2) % n;
      this.c.quadraticCurveTo(p[i], p[i + 1], (p[i] + p[j]) / 2, (p[i + 1] + p[j + 1]) / 2);
    }
    this.c.closePath();
  }
  blob(fill: string | CanvasGradient, ...p: number[]): void {
    this.c.beginPath();
    this.round(p);
    this.c.fillStyle = fill;
    this.c.fill();
  }
  /** Paints only inside a blob. */
  within(p: readonly number[], draw: () => void): void {
    this.c.save();
    this.c.beginPath();
    this.round(p);
    this.c.clip();
    draw();
    this.c.restore();
  }
  /** Paints only inside a disc. */
  inDisc(x: number, y: number, r: number, draw: () => void): void {
    this.c.save();
    this.c.beginPath();
    this.c.arc(x, y, r, 0, Math.PI * 2);
    this.c.clip();
    draw();
    this.c.restore();
  }
  /** Paints only inside a round-headed opening, its foot's middle at (x, y). */
  inArch(x: number, y: number, w: number, h: number, draw: () => void): void {
    const rise = Math.min(w / 2, h);
    this.c.save();
    this.c.beginPath();
    this.c.moveTo(x - w / 2, y);
    this.c.lineTo(x - w / 2, y - h + rise);
    this.c.ellipse(x, y - h + rise, w / 2, rise, 0, Math.PI, Math.PI * 2);
    this.c.lineTo(x + w / 2, y);
    this.c.closePath();
    this.c.clip();
    draw();
    this.c.restore();
  }
  text(t: string, x: number, y: number, size: number, width: number, color: string, font = DISPLAY): void {
    this.c.font = `700 ${size}px ${font}`;
    this.c.textAlign = 'center';
    this.c.textBaseline = 'middle';
    this.c.fillStyle = color;
    this.c.fillText(t, x, y, width);
  }
  ripple(color: string, width: number, x0: number, x1: number, y: number, amp: number, turns: number): void {
    const p: number[] = [];
    const n = turns * 4;
    for (let i = 0; i <= n; i++) p.push(x0 + ((x1 - x0) * i) / n, y + Math.sin((i / 2) * Math.PI) * amp);
    this.bend(color, width, ...p);
  }

  // Round things

  /** Light across an upright cylinder between x0 and x1, to lay over its colour. */
  sheen(x0: number, x1: number, k = 1): CanvasGradient {
    const g = this.c.createLinearGradient(x0, 0, x1, 0);
    g.addColorStop(0, `rgba(10,6,14,${0.42 * k})`);
    g.addColorStop(0.24, `rgba(255,250,235,${0.1 * k})`);
    g.addColorStop(0.32, `rgba(255,250,235,${0.42 * k})`);
    g.addColorStop(0.42, `rgba(255,250,235,${0.05 * k})`);
    g.addColorStop(1, `rgba(10,6,14,${0.56 * k})`);
    return g;
  }
  ball(x: number, y: number, r: number, fill: string): void {
    this.disc(x, y, r, fill);
    const g = this.c.createRadialGradient(x - r * 0.35, y - r * 0.4, r * 0.04, x, y, r);
    g.addColorStop(0, 'rgba(255,255,255,0.6)');
    g.addColorStop(0.35, 'rgba(255,255,255,0.08)');
    g.addColorStop(1, 'rgba(8,4,12,0.46)');
    this.c.fillStyle = g;
    this.c.fill();
  }
  /** A turned shape standing on (x, y): how far down it (0 to 1) it is how wide, by its height. `on` paints its skin. */
  turned(x: number, y: number, h: number, side: readonly Pt[], fill: string, on?: () => void, gloss = 1): void {
    const c = this.c;
    const run = (s: number, order: readonly Pt[]): void => {
      for (let i = 1; i < order.length - 1; i++) {
        const [[t, r], [u, q]] = [order[i], order[i + 1]];
        c.quadraticCurveTo(x + s * r * h, y - h + t * h, x + (s * (r + q) * h) / 2, y - h + ((t + u) * h) / 2);
      }
      const [t, r] = order[order.length - 1];
      c.lineTo(x + s * r * h, y - h + t * h);
    };
    const back = [...side].reverse();
    const wide = Math.max(...side.map((q) => q[1])) * h;
    c.save();
    c.beginPath();
    c.moveTo(x + side[0][1] * h, y - h);
    run(1, side);
    c.lineTo(x - back[0][1] * h, y);
    run(-1, back);
    c.closePath();
    c.clip();
    this.rect(x - wide, y - h, wide * 2, h, fill);
    on?.();
    c.fillStyle = this.sheen(x - wide, x + wide, gloss);
    c.fillRect(x - wide, y - h, wide * 2, h);
    c.restore();
  }

  // Perspective

  private face(p: readonly Pt[], ...fills: string[]): void {
    for (const f of fills) this.poly(f, ...p.flat());
  }
  /** A box from (x0, y0, z0) to (x1, y1, z1), y down and z away, seen from EYE. */
  solid(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, color: string): void {
    const f = [at(x0, y0, z0), at(x1, y0, z0), at(x1, y1, z0), at(x0, y1, z0)];
    const g = [at(x0, y0, z1), at(x1, y0, z1), at(x1, y1, z1), at(x0, y1, z1)];
    if (y0 > EYE.y) this.face([g[0], g[1], f[1], f[0]], color, 'rgba(255,244,220,0.24)');
    else if (y1 < EYE.y) this.face([f[3], f[2], g[2], g[3]], color, 'rgba(0,0,0,0.45)');
    if (x0 > EYE.x) this.face([g[0], f[0], f[3], g[3]], color, 'rgba(0,0,0,0.34)');
    else if (x1 < EYE.x) this.face([f[1], g[1], g[2], f[2]], color, 'rgba(0,0,0,0.34)');
    this.face(f, color);
  }
  /** Paints about a point in the room as its own origin, at the size it has from here. Lights keep their place. */
  on(x: number, y: number, z: number, draw: () => void): void {
    const [px, py] = at(x, y, z);
    const was = [this.ox, this.oy, this.k] as const;
    this.c.save();
    this.c.translate(px, py);
    this.c.scale(near(z), near(z));
    [this.ox, this.oy, this.k] = [px, py, near(z)];
    draw();
    [this.ox, this.oy, this.k] = was;
    this.c.restore();
  }
  /** Paints about (x, y), turned. (No lights in here: they would not turn with it.) */
  turn(x: number, y: number, angle: number, size: number, draw: () => void): void {
    this.c.save();
    this.c.translate(x, y);
    this.c.rotate(angle);
    this.c.scale(size, size);
    draw();
    this.c.restore();
  }

  // Light

  private note(list: Light[], x: number, y: number, r: number, rgb: string, a: number): void {
    list.push({ x: this.ox + x * this.k, y: this.oy + y * this.k, r: r * this.k, rgb, a });
  }
  /** What a lamp lights of the room. */
  light(x: number, y: number, r: number, rgb = WARM, a = 0.85): void {
    this.note(this.lights, x, y, r, rgb, a);
    shine(this.c, { x, y, r: r * 0.6, rgb, a: a * 0.2 });
  }
  /** What shines of itself: a furnace's mouth, a neon tube, glass with a lamp behind it. */
  fire(x: number, y: number, r: number, rgb: string, a = 0.6): void {
    this.note(this.fires, x, y, r, rgb, a);
    shine(this.c, { x, y, r, rgb, a: a * 0.55 });
  }
  pendant(x: number, y: number, z: number, r: number, shade: string, rgb = WARM): void {
    this.on(x, y, z, () => {
      this.rect(-0.7, -400, 1.4, 400 - r * 0.6, '#0c0b0b');
      this.blob(shade, -r, r * 0.4, -r, r * 0.4, -r * 0.8, -r * 0.4, -r * 0.24, -r * 0.8, r * 0.24, -r * 0.8, r * 0.8, -r * 0.4, r, r * 0.4, r, r * 0.4);
      this.oval(-r * 0.35, -r * 0.2, r * 0.12, r * 0.34, 'rgba(255,255,255,0.4)', 0.5);
      this.oval(0, r * 0.4, r * 0.94, r * 0.2, '#fff4d2');
      this.light(0, r, 215, rgb);
      this.fire(0, r * 0.5, r * 2.2, rgb, 0.6);
    });
  }

  // Rooms and furniture

  bricks(x: number, y: number, w: number, h: number, bw: number, bh: number): void {
    const tones = ['rgba(255,214,170,0.13)', 'rgba(255,190,140,0.07)', 'rgba(24,8,4,0.12)', 'rgba(24,8,4,0.24)', 'rgba(255,240,220,0.18)'];
    for (let j = 0; j * bh < h; j++) for (let u = j % 2 ? -bw / 2 : 0; u < w; u += bw) this.rect(x + Math.max(0, u) + 0.4, y + j * bh + 0.4, Math.min(bw, w - u, u + bw) - 0.9, bh - 1, this.rng.pick(tones));
    for (let j = 1; j * bh < h; j++) this.rect(x, y + j * bh - 0.6, w, 0.8, 'rgba(20,8,6,0.3)');
  }
  room(r: Room): void {
    const [l, t] = at(WALL.l, WALL.t, DEPTH);
    const [right, foot] = at(WALL.r, FLOOR, DEPTH);
    const [w, h] = [right - l, foot - t];
    this.rect(0, 0, W, t + 1, r.ceil);
    this.rect(0, foot - 1, W, H - foot + 1, r.floor);
    for (let x = WALL.l; x <= WALL.r; x += 28) {
      const [[ax, ay], [bx, by]] = [at(x, FLOOR, -40), at(x, FLOOR, DEPTH)];
      this.line('rgba(12,6,4,0.34)', 0.9, ax, ay, bx, by);
      const z = this.rng.range(10, 240);
      const [[px, py], [qx]] = [at(x, FLOOR, z), at(x + 28, FLOOR, z)];
      this.line('rgba(12,6,4,0.34)', 0.8, px, py, qx, py);
    }
    this.fade(0, foot, W, 22, 'rgba(0,0,0,0.42)', 'rgba(0,0,0,0)');

    this.rect(l, t, w, h, r.back);
    if (r.wall === 'brick') this.bricks(l, t, w, h, 15, 6.5);
    else if (r.wall === 'plaster') for (let i = 0; i < 26; i++) this.oval(this.rng.range(l + 20, right - 20), this.rng.range(t + 10, foot - 10), this.rng.range(12, 46), this.rng.range(6, 24), this.rng.chance(0.5) ? 'rgba(255,255,240,0.05)' : 'rgba(30,20,20,0.045)');
    else {
      const step = r.wall === 'plank' ? 14 : 7;
      for (let x = l; x < right - 1; x += step) {
        const each = Math.min(step, right - x);
        this.rect(x, t, each, h, r.wall === 'plank' ? `rgba(${this.rng.chance(0.5) ? '255,236,205' : '24,12,8'},${this.rng.range(0.02, 0.13)})` : 'rgba(255,255,255,0.04)');
        this.rect(x, t, r.wall === 'plank' ? 0.9 : 2.6, h, 'rgba(10,8,8,0.32)');
      }
    }
    for (const s of [0, 1]) {
      const [x, edge] = s ? [right, WALL.r] : [l, WALL.l];
      this.poly(r.side, edge, WALL.t, x, t, x, foot, edge, FLOOR);
      for (let y = 20; y < FLOOR; y += r.wall === 'brick' ? 13 : 46) {
        const [[ax, ay], [bx, by]] = [at(edge, y, 0), at(edge, y, DEPTH)];
        this.line('rgba(10,6,6,0.22)', 0.8, ax, ay, bx, by);
      }
      if (r.wall !== 'brick') for (let z = 30; z < DEPTH; z += r.wall === 'plank' ? 30 : 75) {
        const [[ax, ay], [, by]] = [at(edge, WALL.t, z), at(edge, FLOOR, z)];
        this.line('rgba(10,6,6,0.26)', 0.8, ax, ay, ax, by);
      }
      const g = this.c.createLinearGradient(edge, 0, x, 0);
      g.addColorStop(0, 'rgba(6,5,9,0.5)');
      g.addColorStop(1, 'rgba(6,5,9,0.12)');
      this.c.fillStyle = g;
      this.c.beginPath();
      this.c.moveTo(edge, WALL.t);
      this.c.lineTo(x, t);
      this.c.lineTo(x, foot);
      this.c.lineTo(edge, FLOOR);
      this.c.fill();
    }
    for (let z = 260; z >= 20; z -= 80) this.solid(WALL.l, WALL.t, z, WALL.r, 9, z + 16, r.ceil);
    this.fade(l, t, w, 26, 'rgba(4,3,6,0.46)', 'rgba(4,3,6,0)');
    this.fade(l, foot - 24, w, 24, 'rgba(4,3,6,0)', 'rgba(4,3,6,0.36)');
  }
  /** Boards on the far wall. */
  shelf(x0: number, x1: number, y: number, color: string): void {
    const [[l, sy], [r]] = [at(x0, y, DEPTH - 30), at(x1, y, DEPTH - 30)];
    this.fade(l, sy + 3, r - l, 12, 'rgba(0,0,0,0.45)', 'rgba(0,0,0,0)');
    this.solid(x0, y, DEPTH - 30, x1, y + 5, DEPTH, color);
    this.rect(l, sy, r - l, 0.9, 'rgba(255,236,200,0.5)');
  }
  table(x0: number, x1: number, y: number, z0: number, z1: number, color: string): void {
    const [[l, foot], [r]] = [at(x0, FLOOR, z0), at(x1, FLOOR, z0)];
    this.oval((l + r) / 2, foot - 3, (r - l) * 0.56, 7, 'rgba(0,0,0,0.34)');
    for (const z of [z1 - 8, z0]) for (const x of [x0 + 5, x1 - 13]) this.solid(x, y + 6, z, x + 8, FLOOR, z + 8, color);
    this.solid(x0, y, z0, x1, y + 7, z1, color);
    const [, edge] = at(x0, y, z0);
    this.rect(l, edge, r - l, 1, 'rgba(255,240,210,0.45)');
  }
  /** A window in the far wall: the inlet, its hills, and masts at their moorings. */
  view(x0: number, y0: number, x1: number, y1: number): void {
    const [w, h] = [x1 - x0, y1 - y0];
    this.rect(x0 - 5, y0 - 5, w + 10, h + 10, '#3b332b');
    this.fade(x0, y0, w, h * 0.7, '#a9cddb', '#f3e2c2');
    for (const [k, color] of ['#8aa7b4', '#557c86'].entries()) {
      const p = [x0, y0 + h * 0.7];
      for (let i = 0; i <= 6; i++) p.push(x0 + (w * i) / 6, y0 + h * (0.4 + k * 0.13 + this.rng.range(-0.06, 0.06)));
      this.poly(color, ...p, x1, y0 + h * 0.7);
    }
    this.fade(x0, y0 + h * 0.68, w, h * 0.32, '#7ab0b6', '#3d7580');
    for (let i = 0; i < 6; i++) {
      const x = x0 + w * (0.1 + i * 0.16) + this.rng.range(-3, 3);
      this.line('#f4efe2', 0.9, x, y0 + h * 0.78, x, y0 + h * this.rng.range(0.16, 0.36));
      this.poly(['#f4efe2', '#c9503c', '#22465a'][i % 3], x - 8, y0 + h * 0.78, x + 8, y0 + h * 0.78, x + 5, y0 + h * 0.86, x - 6, y0 + h * 0.86);
    }
    for (let i = 1; i < 4; i++) this.rect(x0 + (w * i) / 4 - 1, y0, 2, h, '#3b332b');
    this.rect(x0, y0 + h * 0.42, w, 2, '#3b332b');
    this.light(x0 + w / 2, y0 + h * 0.4, w * 0.9, '150,180,210', 0.32);
  }

  // Company

  /** Someone at work: (x, y) their hips, `s` cm to a head. */
  maker(x: number, y: number, s: number, o: Maker): void {
    const top = y - s * 2.35;
    const look = (o.look ?? 0) * s * 0.13;
    const lean = x + look;
    if (o.legs) for (const d of [-1, 1]) {
      this.poly(o.legs, x + d * s * 0.02, y - 3, x + d * s * 0.76, y - 3, x + d * s * 0.6, y + s * 3.6, x + d * s * 0.12, y + s * 3.6);
      this.oval(x + d * s * 0.4, y + s * 3.62, s * 0.38, s * 0.17, '#1b1614');
    }
    this.poly(o.coat, x - s * 0.72, y, x - s * 0.92, y - s * 1.95, x - s * 0.5, top, x + s * 0.5, top, x + s * 0.92, y - s * 1.95, x + s * 0.72, y);
    this.poly('rgba(0,0,0,0.2)', x + s * 0.25, y, x + s * 0.3, top, x + s * 0.5, top, x + s * 0.92, y - s * 1.95, x + s * 0.72, y);
    this.rect(x - s * 0.17, top - s * 0.24, s * 0.34, s * 0.4, o.skin);
    this.rect(x - s * 0.17, top - s * 0.16, s * 0.34, s * 0.14, 'rgba(60,20,10,0.25)');
    if (o.apron) {
      this.line(o.apron, s * 0.1, x - s * 0.36, y - s * 1.6, x - s * 0.24, top, x + s * 0.24, top, x + s * 0.36, y - s * 1.6);
      this.poly(o.apron, x - s * 0.4, y - s * 1.65, x + s * 0.4, y - s * 1.65, x + s * 0.72, y - s * 0.6, x + s * 0.74, y + (o.legs ? s * 1.3 : 0), x - s * 0.74, y + (o.legs ? s * 1.3 : 0), x - s * 0.72, y - s * 0.6);
      this.rect(x - s * 0.3, y - s * 0.75, s * 0.6, s * 0.05, 'rgba(0,0,0,0.35)');
    }
    this.oval(lean, y - s * 3.0, s * 0.46, s * 0.5, o.hair);
    this.oval(lean + look * 0.6, y - s * 2.88, s * 0.38, s * 0.46, o.skin);
    this.c.fillStyle = o.hair;
    this.c.beginPath();
    this.c.ellipse(lean, y - s * 3.06, s * 0.45, s * 0.42, 0, Math.PI, Math.PI * 2);
    this.c.fill();
    for (const d of [-1, 1]) this.oval(lean + look * 1.4 + d * s * 0.15, y - s * 2.89, s * 0.045, s * 0.06, '#1a1210');
    this.bend('rgba(110,40,30,0.7)', s * 0.05, lean + look * 1.4 - s * 0.1, y - s * 2.66, lean + look * 1.4, y - s * 2.61, lean + look * 1.4 + s * 0.1, y - s * 2.66);
    if (o.hat) {
      this.blob(o.hat, lean - s * 0.48, y - s * 3.1, lean - s * 0.44, y - s * 3.62, lean + s * 0.44, y - s * 3.62, lean + s * 0.48, y - s * 3.1);
      this.rect(lean - s * 0.47, y - s * 3.2, s * 0.94, s * 0.15, 'rgba(0,0,0,0.25)');
    }
    for (const d of [-1, 1]) {
      const [hx, hy] = d < 0 ? [o.hands[0], o.hands[1]] : [o.hands[2], o.hands[3]];
      const [sx, sy] = [x + d * s * 0.76, y - s * 2.02];
      const [ex, ey] = [(sx + hx) / 2 + d * s * 0.36, (sy + hy) / 2 + s * 0.42];
      this.line(o.coat, s * 0.46, sx, sy, ex, ey);
      this.line('rgba(0,0,0,0.16)', s * 0.2, sx + s * 0.1, sy + s * 0.1, ex + s * 0.08, ey);
      this.line(o.skin, s * 0.27, ex, ey, hx, hy);
      this.disc(hx, hy, s * 0.19, o.skin);
    }
  }
  /** Every good workshop has one. */
  cat(x: number, y: number, s: number, fur: string): void {
    this.oval(x, y, s * 1.3, s * 0.18, 'rgba(0,0,0,0.35)');
    this.bend(fur, s * 0.24, x + s * 0.9, y - s * 0.2, x + s * 1.5, y - s * 0.05, x + s * 0.7, y - s * 0.02, x, y - s * 0.08);
    this.oval(x + s * 0.2, y - s * 0.42, s * 0.95, s * 0.46, fur);
    for (let i = 0; i < 4; i++) this.bend('rgba(60,24,8,0.4)', s * 0.08, x + s * i * 0.27, y - s * 0.86, x + s * (0.06 + i * 0.27), y - s * 0.6, x + s * i * 0.27, y - s * 0.44);
    for (const d of [-1, 1]) this.poly(fur, x - s * 0.72 + d * s * 0.3, y - s * 0.72, x - s * 0.72 + d * s * 0.32, y - s * 1.12, x - s * 0.72 + d * s * 0.02, y - s * 0.86);
    this.disc(x - s * 0.72, y - s * 0.56, s * 0.38, fur);
    for (const d of [-1, 1]) this.bend('#2a1408', s * 0.05, x - s * 0.72 + d * s * 0.22, y - s * 0.58, x - s * 0.72 + d * s * 0.14, y - s * 0.52, x - s * 0.72 + d * s * 0.06, y - s * 0.58);
    this.oval(x - s * 0.72, y - s * 0.44, s * 0.05, s * 0.035, '#c9605a');
  }
}

// ---------------------------------------------------------------------------
// Clay

/** The potters' shapes: bottle, ginger jar, cylinder, amphora, bowl, gourd. */
const POTS: ReadonlyArray<readonly Pt[]> = [
  [[0, 0.075], [0.1, 0.06], [0.3, 0.08], [0.52, 0.31], [0.8, 0.31], [1, 0.16]],
  [[0, 0.16], [0.07, 0.15], [0.14, 0.24], [0.38, 0.42], [0.75, 0.31], [1, 0.2]],
  [[0, 0.21], [0.08, 0.19], [0.5, 0.21], [0.92, 0.21], [1, 0.18]],
  [[0, 0.22], [0.06, 0.16], [0.24, 0.09], [0.46, 0.31], [0.8, 0.2], [1, 0.13]],
  [[0, 1], [0.3, 0.94], [0.72, 0.66], [0.9, 0.28], [1, 0.36]],
  [[0, 0.09], [0.08, 0.07], [0.24, 0.2], [0.4, 0.11], [0.64, 0.35], [0.88, 0.3], [1, 0.17]],
];
type Skin = 'plain' | 'waves' | 'dip' | 'dots' | 'fern' | 'facets' | 'chevrons';
const SKINS: readonly Skin[] = ['plain', 'waves', 'dip', 'dots', 'fern', 'facets', 'chevrons'];
const GLAZES: ReadonlyArray<readonly [clay: string, ink: string]> = [
  ['#c4623c', '#f0dcb4'], ['#e9dcc0', '#24507a'], ['#2f6f78', '#e8c98a'], ['#8c3b2c', '#e9b06a'], ['#d9a24e', '#5a2a1a'], ['#3a4a70', '#e6e0d0'], ['#7f9a78', '#f2ead0'], ['#efe6d6', '#c4523a'],
];

function pot(b: Brush, x: number, y: number, h: number, kind: number, glaze: number, skin: Skin): void {
  const [clay, ink] = GLAZES[glaze % GLAZES.length];
  const side = POTS[kind];
  const half = h * Math.max(...side.map((p) => p[1]));
  b.oval(x + h * 0.05, y, half * 0.95, h * 0.045, 'rgba(0,0,0,0.42)');
  b.turned(x, y, h, side, clay, () => {
    if (skin === 'waves') for (let i = 0; i < 4; i++) b.ripple(ink, h * 0.03, x - half, x + half, y - h * (0.24 + i * 0.1), h * 0.03, 5);
    else if (skin === 'dip') {
      b.rect(x - half, y - h, half * 2, h * 0.52, ink);
      for (let i = 0; i < 7; i++) b.oval(x + half * (i / 3 - 1), y - h * 0.48, half * 0.17, h * b.rng.range(0.03, 0.12), ink);
    } else if (skin === 'dots') {
      for (let j = 0; j < 5; j++) for (let i = -4; i <= 4; i++) b.disc(x + (i + (j % 2) / 2) * h * 0.095, y - h * (0.2 + j * 0.095), h * 0.024, ink);
    } else if (skin === 'fern') {
      b.bend(ink, h * 0.016, x - h * 0.05, y - h * 0.1, x - h * 0.02, y - h * 0.4, x + h * 0.09, y - h * 0.66);
      for (let i = 0; i < 7; i++) for (const s of [-1, 1]) b.oval(x - h * 0.03 + i * h * 0.015 + s * h * (0.1 - i * 0.008), y - h * (0.2 + i * 0.066), h * (0.09 - i * 0.007), h * 0.021, ink, s * -0.55);
    } else if (skin === 'facets') for (let i = -5; i <= 5; i++) b.bend('rgba(0,0,0,0.26)', h * 0.012, x + i * half * 0.08, y - h, x + i * half * 0.24, y - h * 0.4, x + i * half * 0.1, y);
    else if (skin === 'chevrons') {
      for (let j = 0; j < 3; j++) {
        const zig: number[] = [];
        for (let i = -6; i <= 6; i++) zig.push(x + (i * half) / 5, y - h * (0.26 + j * 0.1) - (i % 2 ? h * 0.06 : 0));
        b.line(ink, h * 0.026, ...zig);
      }
    }
  });
  const lip = side[0][1] * h;
  b.oval(x, y - h, lip, Math.min(lip * 0.24, h * 0.13), '#1c1210');
  b.c.strokeStyle = clay;
  b.c.lineWidth = Math.max(0.7, h * 0.014);
  b.c.stroke();
}

/** Pots of every sort along a shelf on the far wall. */
function potShelf(b: Brush, x0: number, x1: number, y: number, tall: number, wood: string): void {
  b.shelf(x0, x1, y, wood);
  for (let x = x0 + 15; x < x1 - 10;) {
    const kind = b.rng.pick([0, 1, 2, 3, 5]);
    const h = tall * b.rng.range(0.66, 1);
    b.on(x, y, DEPTH - 18, () => pot(b, 0, 0, h, kind, b.rng.int(0, 7), b.rng.pick(SKINS)));
    x += h * 0.44 + b.rng.range(13, 20);
  }
}

function kiln(b: Brush, x: number, y: number, w: number, h: number): void {
  b.rect(x - w * 0.15, 0, w * 0.3, y - h + 12, '#7b3d2b');
  b.bricks(x - w * 0.15, 0, w * 0.3, y - h + 12, 13, 6);
  b.c.fillStyle = b.sheen(x - w * 0.15, x + w * 0.15);
  b.c.fillRect(x - w * 0.15, 0, w * 0.3, y - h + 12);
  b.oval(x, y, w * 0.58, 8, 'rgba(0,0,0,0.5)');
  b.inArch(x, y, w, h, () => {
    b.rect(x - w / 2, y - h, w, h, '#a4553a');
    b.bricks(x - w / 2, y - h, w, h, 15, 7.4);
    b.c.fillStyle = b.sheen(x - w / 2, x + w / 2, 0.9);
    b.c.fillRect(x - w / 2, y - h, w, h);
  });
  for (const u of [0.3, 0.62]) b.bend('#2a2524', 4, x - w * 0.5, y - h * u, x, y - h * u + 5, x + w * 0.5, y - h * u);
  // The mouth, its ring of bricks, and what is in the fire.
  const [mw, mh, my] = [w * 0.5, h * 0.56, y - h * 0.09];
  b.inArch(x, my, mw + 20, mh + 10, () => {
    b.rect(x - mw, my - mh - 10, mw * 2, mh + 10, '#d9a27a');
    for (let i = 0; i <= 14; i++) {
      const a = Math.PI * (i / 14);
      b.line('#6d3524', 1.4, x, my - mh + mw / 2, x - Math.cos(a) * mw, my - mh + mw / 2 - Math.sin(a) * mw);
    }
    for (let i = 1; i < 6; i++) b.rect(x - mw, my - i * 9, mw * 2, 1.4, '#6d3524');
  });
  b.inArch(x, my, mw, mh, () => {
    b.fade(x - mw / 2, my - mh, mw, mh, '#c4401a', '#ffd873');
    b.oval(x, my - mh * 0.34, mw * 0.42, mh * 0.4, 'rgba(255,240,176,0.75)');
    for (let i = 0; i < 9; i++) {
      const fx = x - mw * 0.46 + i * mw * 0.115;
      const top = my - mh * b.rng.range(0.35, 0.8);
      b.blob(i % 2 ? 'rgba(255,226,120,0.8)' : 'rgba(255,140,40,0.75)', fx - 6, my, fx - 4, (my + top) / 2, fx + 2, top, fx + 2, top, fx + 6, (my + top) / 2, fx + 7, my);
    }
    for (const [i, u] of [-0.3, 0.02, 0.31].entries()) b.turned(x + u * mw, my - 3, mh * [0.42, 0.58, 0.36][i], POTS[[1, 0, 3][i]], '#e2561c', undefined, 0.7);
    b.rect(x - mw / 2, my - 4, mw, 4, '#7d2410');
  });
  b.fire(x, my - mh * 0.4, w * 0.62, FIRE, 0.95);
  b.light(x, my - mh * 0.3, w * 1.25, '255,158,84', 0.95);
}

function kilnShop(b: Brush, v: number): void {
  b.room({ wall: 'brick', back: ['#93523d', '#d8c2a0', '#a8644a'][v], side: ['#6d3a2c', '#a88a6a', '#7c4636'][v], floor: '#7d5a40', ceil: '#3a2a22' });
  if (v === 0) {
    for (const y of [104, 168, 228]) potShelf(b, 262, 440, y, 46, '#6b4128');
    kiln(b, 142, 272, 184, 196);
    // Split fir for the next firing, and who guards it.
    for (let j = 0; j < 3; j++) for (let i = 0; i < 4 - j; i++) {
      b.ball(20 + i * 13 + j * 6.5, 288 - j * 11, 6.6, '#a87545');
      b.ring(20 + i * 13 + j * 6.5, 288 - j * 11, 3.4, 0.8, '#6d4526');
    }
    b.solid(262, 262, 26, 430, FLOOR, 90, '#4a3226');
    pot(b, 296, 262, 112, 0, 1, 'waves');
    pot(b, 350, 266, 84, 1, 2, 'fern');
    pot(b, 402, 262, 124, 3, 7, 'chevrons');
    b.cat(208, 300, 17, '#d9843c');
    b.pendant(330, 58, 90, 17, '#2f6f78');
  } else if (v === 1) {
    // Three great jars before a painted sun.
    b.disc(220, 150, 99, '#c9502e');
    b.ring(220, 150, 105, 1.6, '#c9502e');
    for (const s of [-1, 1]) for (const y of [112, 174]) potShelf(b, 220 + s * 158 - 58, 220 + s * 158 + 58, y, 44, '#7d5232');
    b.solid(30, 262, 40, 410, FLOOR, 130, '#5b3d2c');
    pot(b, 112, 262, 142, 5, 6, 'facets');
    pot(b, 330, 262, 150, 3, 5, 'dots');
    pot(b, 222, 270, 196, 1, 1, 'waves');
    for (let i = 0; i < 7; i++) pot(b, 52 + i * 56, 292, i % 2 ? 20 : 15, i % 2 ? 2 : 4, i * 3, i % 2 ? 'dip' : 'plain');
    for (const x of [96, 344]) b.pendant(x, 42, 70, 16, '#3a2a22');
    b.light(220, 130, 210, '255,226,190', 0.6);
  } else {
    // The glaze trials on their board, a rack of bowls cooling, a brush at work.
    b.rect(94, 72, 150, 82, '#e6d6b8');
    for (let j = 0; j < 5; j++) for (let i = 0; i < 10; i++) {
      b.rect(100 + i * 14, 78 + j * 15, 11, 12, `hsl(${[14, 32, 186, 210, 96][j] + b.rng.int(-10, 10)},${b.rng.int(28, 62)}%,${30 + i * 5}%)`);
      b.rect(101 + i * 14, 79 + j * 15, 9, 2, 'rgba(255,255,255,0.4)');
    }
    for (const x of [292, 424]) b.solid(x, 66, 120, x + 6, FLOOR, 200, '#33383a');
    for (let j = 0; j < 5; j++) {
      const y = 104 + j * 42;
      b.solid(290, y, 120, 432, y + 4, 200, '#8d6a48');
      for (let i = 0; i < 4; i++) b.on(312 + i * 33, y, 140, () => pot(b, 0, 0, 13 + (j % 2) * 3, 4, [1, 5, 2, 7, 1][j], j % 2 ? 'waves' : 'dots'));
    }
    b.maker(156, 236, 23, { coat: '#d9c7a4', apron: '#2f5a66', skin: '#b87a55', hair: '#241814', hands: [180, 206, 206, 184], look: 0.8 });
    b.table(56, 296, 236, 40, 130, '#a87444');
    pot(b, 226, 240, 86, 0, 1, 'fern');
    b.line('#3a2418', 1.8, 206, 186, 216, 200);
    b.line('#24507a', 2.4, 215, 199, 218, 203);
    for (const [i, x] of [82, 108, 134].entries()) {
      b.turned(x, 246, 20, POTS[2].map(([t, r]) => [t, r * 2.4] as const), '#c9c4b8');
      b.oval(x, 226, 9.4, 2.4, ['#24507a', '#c4523a', '#2f6f78'][i]);
      b.line('#7a4a2a', 1.6, x + 2, 226, x + 8, 206);
    }
    b.pendant(180, 48, 80, 18, '#c4623c');
    b.pendant(366, 40, 80, 14, '#c4623c');
  }
}

// ---------------------------------------------------------------------------
// Glass

/** A melt: its colour, the light through it, its pale heart. */
type Melt = readonly [deep: string, rgb: string, pale: string];
const MELTS: readonly Melt[] = [
  ['#e2482e', '255,96,60', '#ffc49a'], ['#1f9aa8', '70,220,235', '#c4fbf4'], ['#efa21e', '255,186,60', '#fff0b0'], ['#7a3fb0', '176,110,255', '#e9ccff'],
  ['#2a62c4', '90,150,255', '#c6e2ff'], ['#d43c80', '255,96,170', '#ffd0e4'], ['#4fa848', '130,235,110', '#e2ffc4'],
];
const melt = (i: number): Melt => MELTS[i % MELTS.length];

function bubble(b: Brush, x: number, y: number, r: number, [deep, rgb, pale]: Melt): void {
  const g = b.c.createRadialGradient(x + r * 0.2, y + r * 0.3, 0, x, y, r);
  g.addColorStop(0, pale);
  g.addColorStop(0.42, deep);
  g.addColorStop(0.86, deep);
  g.addColorStop(1, pale);
  b.disc(x, y, r, deep);
  b.c.fillStyle = g;
  b.c.fill();
  b.inDisc(x, y, r * 0.96, () => {
    for (let i = -1; i <= 1; i++) b.bend('rgba(255,255,255,0.32)', r * 0.09, x - r, y + i * r * 0.5 + r * 0.3, x - r * 0.2, y + i * r * 0.5 - r * 0.3, x + r * 0.4, y + i * r * 0.5 + r * 0.24, x + r, y + i * r * 0.5 - r * 0.2);
    b.oval(x, y + r * 0.9, r, r * 0.4, 'rgba(20,0,40,0.22)');
  });
  b.oval(x - r * 0.38, y - r * 0.46, r * 0.24, r * 0.13, 'rgba(255,255,255,0.88)', -0.6);
  b.fire(x, y, r * 2, rgb, 0.4);
}
function hung(b: Brush, x: number, y: number, r: number, m: Melt): void {
  b.line('rgba(220,232,236,0.5)', 0.6, x, 0, x, y - r);
  b.rect(x - r * 0.16, y - r * 1.16, r * 0.32, r * 0.26, '#b9a06a');
  bubble(b, x, y, r, m);
}
/** A medusa blown in one piece, its arms drawn out while hot. */
function medusa(b: Brush, x: number, y: number, r: number, [deep, rgb, pale]: Melt): void {
  b.line('rgba(220,232,236,0.5)', 0.6, x, 0, x, y - r);
  for (let i = 0; i < 9; i++) {
    const u = (i - 4) / 4;
    const len = r * b.rng.range(1.7, 3.1);
    const s = i % 2 ? 1 : -1;
    b.bend(i % 3 ? deep : pale, r * (i % 3 ? 0.07 : 0.045), x + u * r * 0.72, y, x + u * r * 0.8 + s * r * 0.3, y + len * 0.35, x + u * r * 0.5 - s * r * 0.3, y + len * 0.68, x + u * r * 0.7, y + len);
  }
  for (let i = -1; i <= 1; i++) b.bend(pale, r * 0.17, x + i * r * 0.2, y - r * 0.1, x + i * r * 0.36 + r * 0.14, y + r * 0.6, x + i * r * 0.1, y + r * 1.2);
  const bell = [x - r, y + r * 0.1, x - r, y + r * 0.1, x - r * 1.02, y - r * 0.62, x - r * 0.5, y - r * 1.08, x + r * 0.5, y - r * 1.08, x + r * 1.02, y - r * 0.62, x + r, y + r * 0.1, x + r, y + r * 0.1, x, y - r * 0.16];
  const g = b.c.createRadialGradient(x - r * 0.1, y - r * 0.2, r * 0.05, x, y - r * 0.3, r * 1.1);
  g.addColorStop(0, pale);
  g.addColorStop(0.55, deep);
  g.addColorStop(1, pale);
  b.blob(g, ...bell);
  b.within(bell, () => {
    for (let i = -3; i <= 3; i++) b.bend('rgba(255,255,255,0.3)', r * 0.05, x, y - r * 1.05, x + i * r * 0.34, y - r * 0.6, x + i * r * 0.32, y + r * 0.1);
  });
  b.oval(x - r * 0.42, y - r * 0.6, r * 0.2, r * 0.11, 'rgba(255,255,255,0.85)', -0.7);
  b.fire(x, y, r * 2.4, rgb, 0.42);
}
function rondel(b: Brush, x: number, y: number, r: number, a: Melt, c: Melt): void {
  b.oval(x, y + r + 2, r * 0.5, 3, 'rgba(0,0,0,0.5)');
  b.line('#1a1d20', 2, x - r * 0.45, y + r + 2, x, y + r * 0.5, x + r * 0.45, y + r + 2);
  for (let i = 0; i < 6; i++) b.disc(x, y, r * (1 - i * 0.16), i % 2 ? c[0] : i === 4 ? c[2] : a[0]);
  b.inDisc(x, y, r, () => {
    for (let i = 0; i < 18; i++) {
      const t = (i / 18) * Math.PI * 2;
      b.bend('rgba(255,255,255,0.24)', r * 0.04, x, y, x + Math.cos(t) * r * 0.6, y + Math.sin(t) * r * 0.6, x + Math.cos(t + 0.5) * r, y + Math.sin(t + 0.5) * r);
    }
  });
  b.ring(x, y, r - 0.7, 1.4, a[2]);
  b.ring(x, y, r * 0.83, r * 0.06, 'rgba(255,255,255,0.6)', 3.6, 4.5);
  b.fire(x, y, r * 1.7, a[1], 0.42);
}
/** Coloured glass standing on a lit shelf. */
function vessel(b: Brush, x: number, y: number, h: number, kind: number, [deep, rgb, pale]: Melt): void {
  const side = POTS[kind];
  b.turned(x, y, h, side, deep, () => {
    b.oval(x, y - h * 0.3, h * 0.17, h * 0.26, pale);
    b.rect(x - h, y - h * 0.05, h * 2, h * 0.05, 'rgba(255,255,255,0.5)');
    b.ripple('rgba(255,255,255,0.35)', h * 0.02, x - h * 0.4, x + h * 0.4, y - h * 0.42, h * 0.04, 3);
  }, 0.7);
  b.oval(x, y - h, side[0][1] * h, side[0][1] * h * 0.22, pale);
  b.fire(x, y - h * 0.35, h * 0.8, rgb, 0.28);
}

function glassShop(b: Brush, v: number): void {
  b.room({ wall: v === 2 ? 'plaster' : 'brick', back: ['#2e4a56', '#17323f', '#24303c'][v], side: ['#1f3440', '#10252f', '#18212b'][v], floor: '#4a4644', ceil: '#17191d' });
  if (v === 0) {
    // The furnace under its hood, and the gather fresh from it.
    b.poly('#4e5a60', 84, 0, 150, 0, 150, 34, 206, 78, 28, 78, 84, 34);
    b.poly('rgba(255,255,255,0.14)', 84, 34, 150, 34, 206, 78, 28, 78);
    b.solid(34, 82, 70, 200, FLOOR, 210, '#59666b');
    for (let y = 106; y < 268; y += 27) for (const x of [58, 194]) b.disc(x, y, 1.7, '#aeb8ba');
    b.ring(126, 176, 47, 14, '#c49a78');
    for (let i = 0; i < 16; i++) b.line('#7d5440', 1.4, 126 + Math.cos(i * 0.3927) * 40, 176 + Math.sin(i * 0.3927) * 40, 126 + Math.cos(i * 0.3927) * 54, 176 + Math.sin(i * 0.3927) * 54);
    const g = b.c.createRadialGradient(126, 180, 4, 126, 176, 41);
    g.addColorStop(0, '#fffbe0');
    g.addColorStop(0.4, '#ffd45a');
    g.addColorStop(0.75, '#ff8420');
    g.addColorStop(1, '#a42c0c');
    b.disc(126, 176, 41, '#ff8420');
    b.c.fillStyle = g;
    b.c.fill();
    b.fire(126, 176, 112, FIRE, 0.95);
    b.light(140, 180, 260, '255,160,88', 1);
    for (const [i, x] of [68, 96, 158, 184].entries()) {
      b.disc(x, 252, 8, '#22282b');
      b.disc(x, 252, 6, '#e9e4d4');
      b.line('#c0322e', 1.2, x, 252, x + [-3, 2, 4, 1][i], 248);
    }
    for (const [i, [x, y, r]] of ([[214, 66, 15], [248, 98, 20], [286, 62, 17], [322, 92, 24], [364, 60, 16], [398, 100, 21], [420, 62, 12], [268, 34, 11], [342, 38, 12]] as const).entries()) hung(b, x, y, r, melt(i * 3 + 1));
    b.maker(326, 222, 22, { coat: '#31434e', apron: '#7a4a2c', skin: '#a86c48', hair: '#1a1210', legs: '#262b33', hands: [262, 182, 296, 180], look: -1 });
    b.line('#c9cfd0', 3, 312, 163, 196, 192);
    b.line('#ffb45a', 3, 214, 187.5, 196, 192);
    b.ball(188, 194, 14, '#ff9a2c');
    b.fire(188, 194, 44, '255,170,70', 0.8);
    b.solid(370, 250, 50, 436, FLOOR, 110, '#6b4a30');
    vessel(b, 388, 253, 40, 0, melt(1));
    vessel(b, 418, 253, 30, 1, melt(5));
  } else if (v === 1) {
    // A bloom of glass, over a garden of the same.
    for (let i = 0; i < 26; i++) b.oval(b.rng.range(80, 360), b.rng.range(60, 246), b.rng.range(16, 50), 2, 'rgba(120,220,230,0.06)', -0.2);
    b.light(220, 120, 280, '120,200,225', 0.7);
    for (const [x, y, r, m] of [[156, 74, 17, 4], [300, 82, 19, 3], [388, 70, 15, 1], [44, 92, 19, 5], [108, 126, 26, 1], [352, 142, 29, 0], [222, 116, 41, 2]] as const) medusa(b, x, y, r, melt(m));
    b.solid(26, 276, 20, 414, FLOOR, 110, '#20282d');
    for (let i = 0; i < 17; i++) {
      const [x, h, m] = [42 + i * 22.3, b.rng.range(34, 88) * (Math.abs(i - 8) > 3 ? 1.15 : 0.6), melt(i * 2 + 1)];
      b.bend(m[0], 5, x, 280, x + 9, 280 - h * 0.35, x - 9, 280 - h * 0.7, x + 5, 280 - h);
      b.bend(m[2], 1.3, x - 1, 280, x + 8, 280 - h * 0.35, x - 10, 280 - h * 0.7, x + 4, 280 - h);
      b.fire(x, 280 - h * 0.6, 20, m[1], 0.22);
    }
    for (let i = 0; i < 15; i++) bubble(b, 40 + i * 26, 288 - (i % 2) * 5, 6 + (i % 3) * 2.4, melt(i * 3));
  } else {
    // The library of colours, lit from behind; the season's rondels in front of it.
    b.rect(62, 58, 316, 164, '#101418');
    for (let j = 0; j < 3; j++) {
      b.fade(68, 63 + j * 53, 304, 48, '#f6fbf4', '#c2dcdf');
      b.fire(220, 88 + j * 53, 130, '190,225,232', 0.16);
      for (let i = 0; i < 12; i++) vessel(b, 84 + i * 24.8, 110 + j * 53, 25 + ((i * 7 + j * 5) % 5) * 4, [0, 1, 5, 3, 2][(i * 2 + j) % 5], melt(i + j * 2));
      b.rect(62, 110 + j * 53, 316, 4, '#3a464c');
    }
    b.light(220, 130, 270, '214,236,240', 0.85);
    b.table(14, 426, 262, 20, 110, '#3b3431');
    rondel(b, 92, 222, 42, melt(0), melt(2));
    rondel(b, 348, 222, 42, melt(4), melt(1));
    rondel(b, 220, 212, 54, melt(3), melt(5));
    for (const [i, x] of [32, 152, 288, 410].entries()) hung(b, x, 38 + (i % 2) * 14, 13, melt(i * 2 + 2));
  }
}

// ---------------------------------------------------------------------------
// Print

const CAPTIONS = ['LOW TIDE', 'DEEP WATER', 'FOG SEASON', 'NIGHT CARGO', 'EIGHT HANDS', 'UP COUNTRY', 'SALT & INK', 'LAST FERRY'];

/** One of the house's eight posters. */
function print(b: Brush, x: number, y: number, w: number, h: number, k: number): void {
  const i = k % 8;
  const [sky, ink, hot] = [['#f2c879', '#1f3b4a', '#dc4a30'], ['#8cc4c2', '#153846', '#f4ecd6'], ['#2b3f63', '#f4e6bc', '#e8743a'], ['#e4573a', '#26203a', '#f8d584'], ['#f4e6cf', '#b8322e', '#1f3b4a'], ['#d8e2c8', '#24513f', '#ef8a3c'], ['#f0b32e', '#1b1c22', '#f6eedc'], ['#1f3558', '#f4d69a', '#e4604a']][i];
  b.rect(x - 2.5 + w * 0.05, y - 2.5 + w * 0.06, w + 5, h + 5, 'rgba(0,0,0,0.32)');
  b.rect(x - 2.5, y - 2.5, w + 5, h + 5, '#f7f1e2');
  b.c.save();
  b.c.beginPath();
  b.c.rect(x, y, w, h);
  b.c.clip();
  b.rect(x, y, w, h, sky);
  const [u, t] = [(q: number) => x + q * w, (q: number) => y + q * h];
  if (i === 0) {
    b.disc(u(0.6), t(0.34), w * 0.27, hot);
    b.line(ink, w * 0.025, u(0.44), t(0.86), u(0.44), t(0.56));
    b.line(ink, w * 0.025, u(0.53), t(0.86), u(0.53), t(0.56));
    b.blob(ink, u(0.2), t(0.6), u(0.34), t(0.44), u(0.6), t(0.44), u(0.62), t(0.55), u(0.44), t(0.6));
    b.bend(ink, w * 0.06, u(0.58), t(0.47), u(0.72), t(0.38), u(0.5), t(0.28), u(0.6), t(0.18));
    b.poly(ink, u(0.57), t(0.14), u(0.96), t(0.21), u(0.58), t(0.22));
    for (let j = 0; j < 3; j++) b.ripple(ink, w * 0.018, u(0), u(1), t(0.77 + j * 0.045), h * 0.008, 5);
  } else if (i === 1) {
    b.rect(x, t(0.52), w, h, ink);
    b.blob(ink, u(0.43), t(0.6), u(0.46), t(0.36), u(0.12), t(0.26), u(0.08), t(0.12), u(0.08), t(0.12), u(0.42), t(0.18), u(0.5), t(0.29), u(0.5), t(0.29), u(0.58), t(0.18), u(0.92), t(0.12), u(0.92), t(0.12), u(0.88), t(0.26), u(0.54), t(0.36), u(0.57), t(0.6));
    for (let j = 0; j < 5; j++) b.ripple(j % 2 ? sky : hot, w * 0.02, u(0), u(1), t(0.56 + j * 0.06), h * 0.012, 4 - (j % 2));
  } else if (i === 2) {
    b.poly('rgba(244,230,188,0.5)', u(0.5), t(0.24), u(1.1), t(0.02), u(1.1), t(0.36));
    b.poly('rgba(244,230,188,0.24)', u(0.5), t(0.24), u(-0.1), t(0.1), u(-0.1), t(0.42));
    b.poly(ink, u(0.38), t(0.8), u(0.43), t(0.3), u(0.57), t(0.3), u(0.62), t(0.8));
    for (const q of [0.4, 0.56, 0.72]) b.rect(u(0.38), t(q), w * 0.25, h * 0.07, hot);
    b.rect(u(0.42), t(0.2), w * 0.16, h * 0.09, '#fff6d0');
    b.poly(hot, u(0.38), t(0.2), u(0.5), t(0.12), u(0.62), t(0.2));
    b.oval(u(0.5), t(0.86), w * 0.5, h * 0.09, '#14223c');
  } else if (i === 3) {
    b.disc(u(0.26), t(0.22), w * 0.13, hot);
    b.line(ink, w * 0.05, u(0.36), t(0.8), u(0.44), t(0.24), u(0.62), t(0.24), u(0.7), t(0.8));
    b.line(ink, w * 0.045, u(0.06), t(0.42), u(0.98), t(0.32));
    b.line(ink, w * 0.018, u(0.2), t(0.41), u(0.52), t(0.15), u(0.9), t(0.33));
    b.line(ink, w * 0.014, u(0.18), t(0.41), u(0.18), t(0.54));
    for (const [j, [q, r]] of ([[0.06, 0.54], [0, 0.72], [0.28, 0.72], [0.56, 0.72], [0.14, 0.63], [0.76, 0.63]] as const).entries()) b.rect(u(q), t(r), w * 0.25, h * 0.08, j % 2 ? hot : ink);
  } else if (i === 4) {
    for (let j = 0; j < 8; j++) {
      const s = j < 4 ? -1 : 1;
      const q = (j % 4) / 3;
      b.bend(ink, w * 0.06, u(0.5 + s * 0.1), t(0.42), u(0.5 + s * (0.2 + q * 0.2)), t(0.62 - q * 0.12), u(0.5 + s * (0.1 + q * 0.42)), t(0.84 - q * 0.26), u(0.5 + s * (0.02 + q * 0.36)), t(0.76 - q * 0.34));
    }
    b.blob(ink, u(0.32), t(0.48), u(0.26), t(0.2), u(0.5), t(0.06), u(0.74), t(0.2), u(0.68), t(0.48));
    for (const s of [-1, 1]) {
      b.disc(u(0.5 + s * 0.1), t(0.36), w * 0.055, sky);
      b.disc(u(0.5 + s * 0.1), t(0.365), w * 0.025, hot);
    }
  } else if (i === 5) {
    b.disc(u(0.72), t(0.24), w * 0.14, hot);
    b.poly('#7fa08a', u(-0.1), t(0.7), u(0.32), t(0.2), u(0.56), t(0.46), u(0.74), t(0.34), u(1.1), t(0.7));
    b.poly('#f7f1e2', u(0.22), t(0.32), u(0.32), t(0.2), u(0.42), t(0.31), u(0.34), t(0.29), u(0.3), t(0.35));
    for (const [q, r] of [[0.12, 0.44], [0.34, 0.54], [0.58, 0.5], [0.86, 0.42]]) for (let j = 0; j < 4; j++) b.poly(ink, u(q - 0.05 - j * 0.03), t(r + 0.14 + j * 0.08), u(q), t(r + j * 0.07), u(q + 0.05 + j * 0.03), t(r + 0.14 + j * 0.08));
  } else if (i === 6) {
    b.text('S', u(0.28), t(0.24), h * 0.42, w * 0.46, ink);
    b.text('&', u(0.72), t(0.27), h * 0.36, w * 0.5, hot);
    b.text('I', u(0.3), t(0.62), h * 0.42, w * 0.3, hot);
    b.disc(u(0.7), t(0.6), w * 0.2, ink);
    b.disc(u(0.62), t(0.56), w * 0.16, sky);
  } else {
    b.disc(u(0.5), t(0.3), w * 0.25, ink);
    b.rect(x, t(0.62), w, h, '#12223c');
    b.poly('#f7f1e2', u(0.12), t(0.62), u(0.9), t(0.62), u(0.82), t(0.71), u(0.2), t(0.71));
    b.rect(u(0.24), t(0.53), w * 0.52, h * 0.09, '#f7f1e2');
    b.rect(u(0.44), t(0.44), w * 0.12, h * 0.09, hot);
    for (let j = 0; j < 6; j++) b.rect(u(0.28 + j * 0.08), t(0.56), w * 0.045, h * 0.03, hot);
    for (let j = 0; j < 4; j++) b.rect(u(0.34 + (j % 2) * 0.06), t(0.74 + j * 0.03), w * 0.28, h * 0.01, ink);
  }
  b.rect(x, t(0.87), w, h * 0.13, i === 2 || i === 7 ? hot : ink);
  b.text(CAPTIONS[i], u(0.5), t(0.94), h * 0.085, w * 0.86, '#f7f1e2');
  b.c.restore();
}
function pegged(b: Brush, y: number, hang: ReadonlyArray<readonly [x: number, w: number, h: number, k: number]>): void {
  b.bend('#3a332c', 1, 0, y - 6, 110, y + 3, 330, y + 3, W, y - 6);
  for (const [x, w, h, k] of hang) {
    print(b, x, y + 4, w, h, k);
    for (const q of [0.14, 0.82]) b.rect(x + w * q, y - 2, 3, 9, '#c99a5e');
  }
}
function tin(b: Brush, x: number, y: number, h: number, ink: string): void {
  b.turned(x, y, h, [[0, 0.44], [0.1, 0.42], [0.9, 0.42], [1, 0.44]], '#c4cacb', () => b.rect(x - h, y - h * 0.72, h * 2, h * 0.46, ink));
  b.oval(x, y - h, h * 0.44, h * 0.1, ink);
}

function printShop(b: Brush, v: number): void {
  b.room({ wall: v === 1 ? 'plaster' : 'plank', back: ['#e4d8bc', '#30555c', '#dcd3c0'][v], side: ['#b9a88a', '#244247', '#aaa08c'][v], floor: '#8a6748', ceil: '#54483a' });
  if (v === 0) {
    // The old platen press, a sheet going in.
    pegged(b, 48, [[22, 58, 82, 0], [94, 58, 82, 3], [290, 58, 82, 1], [362, 58, 82, 5]]);
    b.oval(236, 288, 106, 10, 'rgba(0,0,0,0.42)');
    b.blob('#1f3f3a', 176, 290, 176, 290, 190, 230, 178, 190, 214, 172, 270, 176, 292, 216, 288, 290, 288, 290, 262, 290, 256, 252, 212, 252, 204, 290);
    b.bend('#c9a04e', 1.6, 186, 286, 199, 232, 190, 196, 216, 180, 264, 183, 282, 218);
    b.poly('#2b554e', 204, 128, 274, 116, 282, 182, 214, 190);
    b.oval(240, 106, 41, 17, '#17302c', -0.15);
    b.oval(240, 102, 38, 15, '#d8432c', -0.15);
    b.oval(230, 98, 16, 5, 'rgba(255,220,200,0.55)', -0.15);
    for (const y of [130, 144]) {
      b.line('#22282a', 9, 206, y + 3, 276, y - 8);
      b.line('#d8432c', 5, 208, y + 2, 274, y - 9);
    }
    b.poly('#22282a', 158, 206, 216, 164, 224, 172, 168, 216);
    b.turn(186, 184, -0.62, 1, () => print(b, -24, -30, 44, 52, 3));
    b.ring(318, 216, 60, 9, '#17302c');
    b.ring(318, 216, 63, 1.8, '#d8432c');
    for (let i = 0; i < 6; i++) {
      const a = i * 1.047;
      b.bend('#2b554e', 6, 318, 216, 318 + Math.cos(a + 0.3) * 34, 216 + Math.sin(a + 0.3) * 34, 318 + Math.cos(a) * 57, 216 + Math.sin(a) * 57);
    }
    b.ball(318, 216, 10, '#c9a04e');
    b.maker(92, 226, 23, { coat: '#ece4d2', apron: '#26404a', skin: '#d9a27c', hair: '#8a4426', legs: '#33302e', hands: [140, 208, 158, 190], look: 1 });
    b.solid(386, 232, 40, 440, FLOOR, 120, '#7a5436');
    for (let i = 0; i < 3; i++) tin(b, 398 + i * 17, 236, 20, ['#d8432c', '#1f6f80', '#efb32e'][i]);
    for (const x of [168, 330]) b.pendant(x, 30, 100, 16, '#d8432c');
  } else if (v === 1) {
    // The gallery over the type cases.
    for (const [i, x] of [24, 124, 224, 324].entries()) {
      print(b, x, 52 + (i % 2) * 7, 92, 130, [4, 2, 0, 7][i]);
      b.light(x + 46, 60, 118, '255,232,196', 0.85);
      b.poly('#1b1e20', x + 40, 34, x + 52, 34, x + 56, 43, x + 36, 43);
    }
    b.solid(14, 232, 20, 426, FLOOR, 130, '#6d4527');
    for (let j = 0; j < 4; j++) for (let i = 0; i < 9; i++) {
      const [x, y] = [23 + i * 43.4, 240 + j * 14];
      b.rect(x, y, 40, 11.6, '#8f6038');
      b.rect(x, y, 40, 1, 'rgba(255,226,170,0.5)');
      b.rect(x + 13, y + 3.4, 14, 4.4, '#d3a24a');
      b.rect(x + 14.5, y + 4.4, 11, 2.4, '#f4ecd6');
    }
    for (const [i, t] of ['K', '&', 'R', '7', 'g', '?', 'Q', '!', 'W'].entries()) {
      const [x, h] = [44 + i * 44, 32 + ((i * 5) % 4) * 5];
      b.solid(x - h * 0.4, 231 - h, 34, x + h * 0.4, 231, 48, ['#c98a4e', '#a8653a', '#d9a566'][i % 3]);
      b.on(x, 231 - h / 2, 34, () => b.text(t, 0, 1, h * 0.86, h * 0.7, ['#d8432c', '#1b1c22', '#174a58'][(i * 2) % 3], i % 2 ? SERIF : DISPLAY));
    }
  } else {
    // A long sheet through three inks, off the roll and on to the pile.
    pegged(b, 46, [[20, 46, 62, 6], [84, 46, 62, 1], [148, 46, 62, 4], [246, 46, 62, 2], [310, 46, 62, 5], [374, 46, 62, 3]]);
    b.solid(70, 246, 40, 372, 274, 130, '#2a4a58');
    for (const x of [84, 340]) b.solid(x, 270, 40, x + 18, FLOOR, 60, '#1c343f');
    b.solid(104, 132, 60, 344, 144, 90, '#2a4a58');
    for (const x of [104, 332]) b.solid(x, 138, 60, x + 12, 248, 80, '#2a4a58');
    b.ball(48, 226, 41, '#efe6d2');
    for (let i = 1; i < 8; i++) b.ring(48, 226, i * 5, 0.8, 'rgba(120,96,66,0.55)');
    b.disc(48, 226, 6, '#3a332c');
    b.bend('#f6efdf', 7, 46, 186, 108, 176, 132, 210, 168, 236, 196, 178, 222, 158, 248, 196, 268, 236, 300, 196, 330, 188, 372, 244);
    b.bend('rgba(120,96,66,0.4)', 1, 46, 190, 108, 180, 132, 214, 168, 240, 196, 182, 222, 162, 248, 200, 268, 240, 300, 200, 330, 192, 372, 248);
    for (const [i, x] of [162, 222, 282].entries()) {
      const ink = ['#1f9aa8', '#d8432c', '#efb32e'][i];
      b.ball(x, 206, 23, ink);
      b.ring(x, 206, 23, 2, '#1a2226');
      b.ball(x, 166, 13, '#30383b');
      b.ball(x, 166, 10, ink);
      b.disc(x, 206, 5, '#d5d8da');
    }
    b.solid(354, 262, 30, 432, FLOOR, 110, '#7a5436');
    for (let i = 0; i < 7; i++) b.solid(362, 258 - i * 3, 40, 424, 261 - i * 3, 100, i % 2 ? '#f6efdf' : '#e2d7bf');
    b.maker(400, 214, 21, { coat: '#d8432c', apron: '#22282a', skin: '#8a583c', hair: '#15100e', hands: [376, 232, 416, 234], look: -0.6 });
    print(b, 372, 226, 46, 32, 7);
    for (let i = 0; i < 6; i++) tin(b, 116 + i * 20, 294 - (i % 2) * 3, 19, ['#1f9aa8', '#d8432c', '#efb32e', '#1b1c22', '#4f7a4a', '#7a3f90'][i]);
    for (const x of [120, 320]) b.pendant(x, 28, 110, 15, '#2a4a58');
  }
}

// ---------------------------------------------------------------------------
// The clay studio

type Leaf = 'fronds' | 'trail' | 'swords' | 'monster' | 'cactus';
function green(b: Brush, x: number, y: number, h: number, clay: string, kind: Leaf): void {
  const [top, r] = [y - h * 0.3, h * 0.19];
  const hues = ['#3f8048', '#2c6240', '#6aa552', '#1f5038'];
  if (kind === 'fronds') for (let i = 0; i < 11; i++) {
    const u = (i / 10) * 2 - 1;
    const [ex, ey] = [x + u * h * 0.52, top - h * (0.62 - 0.52 * u * u) + b.rng.range(-3, 3)];
    b.bend(hues[i % 4], h * 0.014, x, top, x + u * h * 0.22, top - h * 0.52, ex, ey);
    for (let j = 2; j < 8; j++) {
      const q = j / 8;
      const [px, py] = [x + u * h * (0.44 * q * (1 - q) + 0.52 * q * q), top + (ey - top) * q * q - h * 1.04 * q * (1 - q)];
      for (const s of [-1, 1]) b.oval(px + s * h * 0.03, py + h * 0.012, h * 0.045, h * 0.014, hues[(i + j) % 3], s * 0.7 + u);
    }
  } else if (kind === 'trail') for (let i = 0; i < 9; i++) {
    const [u, len] = [(i - 4) / 4, h * b.rng.range(0.6, 1.25)];
    b.bend('#3f7040', h * 0.014, x, top, x + u * r * 1.5, top - h * 0.12, x + u * r * 1.8, top + len * 0.5, x + u * r * 1.5, top + len);
    for (let j = 0; j < 8; j++) b.oval(x + u * r * 1.62 + (j % 2 ? 1 : -1) * h * 0.035, top + (len * j) / 7.4, h * 0.05, h * 0.032, hues[(i + j) % 3], j % 2 ? 0.6 : -0.6);
  } else if (kind === 'swords') for (let i = 0; i < 8; i++) {
    const u = (i - 3.5) / 3.5;
    const len = h * b.rng.range(0.5, 0.74);
    b.poly(hues[i % 4], x + u * r * 0.6 - h * 0.03, top + 2, x + u * r * 1.5, top - len, x + u * r * 0.6 + h * 0.035, top + 2);
    b.line('rgba(226,224,140,0.7)', h * 0.009, x + u * r * 0.6 + h * 0.03, top, x + u * r * 1.5, top - len);
  } else if (kind === 'monster') for (let i = 0; i < 8; i++) {
    const a = -Math.PI / 2 + ((i - 3.5) / 3.5) * 1.25;
    const len = h * (i % 2 ? 0.58 : 0.4);
    const [px, py] = [x + Math.cos(a) * len, top + Math.sin(a) * len];
    b.bend('#3f7040', h * 0.018, x, top, x + Math.cos(a) * len * 0.4, top - len * 0.6, px, py);
    b.turn(px, py, a + Math.PI / 2, h * 0.17, () => {
      b.blob(hues[i % 4], 0, -1.1, 0, -1.1, 0.95, -0.4, 0.8, 0.6, 0.12, 0.6, 0, 0.3, -0.12, 0.6, -0.8, 0.6, -0.95, -0.4);
      b.line('rgba(210,240,170,0.55)', 0.06, 0, -0.9, 0, 0.35);
      for (const s of [-1, 1]) for (const q of [-0.35, 0, 0.32]) b.line('rgba(14,36,24,0.75)', 0.11, s * 0.92, q - 0.12, s * 0.42, q + 0.08);
    });
  } else {
    for (const [dx, dh, w] of [[0, 0.62, 0.12], [-0.16, 0.3, 0.07], [0.17, 0.38, 0.075]]) {
      b.line('#3f8048', h * w * 1.7, x + dx * h, top, x + dx * h, top - h * dh);
      for (let j = -1; j <= 1; j++) b.line('rgba(222,240,180,0.45)', h * 0.01, x + dx * h + j * h * w * 0.4, top, x + dx * h + j * h * w * 0.4, top - h * dh);
    }
    b.disc(x, top - h * 0.72, h * 0.06, '#ea6a8c');
  }
  b.turned(x, y, h * 0.34, [[0, 0.62], [0.2, 0.62], [0.22, 0.54], [1, 0.38]], clay);
}
/** A wheel, its pan and its treadle, and what is on it. */
function wheel(b: Brush, x: number, y: number, s: number, kind: number, clay: string): void {
  b.oval(x, y, s * 0.62, s * 0.1, 'rgba(0,0,0,0.42)');
  for (const d of [-1, 1]) b.line('#39434a', s * 0.07, x + d * s * 0.36, y - s * 0.62, x + d * s * 0.48, y - 1);
  b.turned(x, y - s * 0.16, s * 0.46, [[0, 0.5], [0.3, 0.52], [0.8, 0.44], [1, 0.3]], '#50626a');
  b.turned(x, y - s * 0.58, s * 0.24, [[0, 2.4], [0.2, 2.44], [0.86, 2.1], [1, 1.7]], '#c9d0cc');
  b.oval(x, y - s * 0.82, s * 0.56, s * 0.12, '#8b9698');
  b.oval(x, y - s * 0.82, s * 0.3, s * 0.065, '#e2e5e0');
  for (let i = 0; i < 5; i++) b.oval(x + s * b.rng.range(-0.44, 0.44), y - s * b.rng.range(0.6, 0.72), s * 0.03, s * 0.05, clay);
  b.turned(x, y - s * 0.82, kind === 4 ? s * 0.3 : s * 0.56, kind === 4 ? POTS[4] : POTS[kind], clay, () => {
    for (let i = 1; i < 12; i++) b.bend('rgba(255,240,220,0.22)', s * 0.012, x - s * 0.5, y - s * (0.82 + i * 0.05), x, y - s * (0.8 + i * 0.05), x + s * 0.5, y - s * (0.82 + i * 0.05));
  }, 0.9);
  if (kind === 4) b.oval(x, y - s * 1.12, s * 0.3, s * 0.05, '#6d4a38');
}

function clayShop(b: Brush, v: number): void {
  b.room({ wall: 'plaster', back: ['#a9c0a4', '#e7d6bc', '#8fb3ae'][v], side: ['#7f9a80', '#bda88a', '#688c88'][v], floor: '#a88560', ceil: '#e2dcc8' });
  if (v === 0) {
    b.view(146, 66, 294, 158);
    for (const y of [116, 176]) for (const [l, r] of [[6, 104], [334, 438]]) potShelf(b, l, r, y, 40, '#c49a6a');
    for (const [x, y, c] of [[86, 84, '#e9dcc0'], [220, 62, '#c4623c'], [356, 88, '#3a6f7a']] as const) {
      b.line('#d9c9a4', 0.9, x - 11, y - 18, x, 0, x + 11, y - 18);
      green(b, x, y, 58, c, 'trail');
    }
    b.maker(220, 236, 25, { coat: '#e08a4a', apron: '#4a5a62', skin: '#e2ac88', hair: '#4a2618', hands: [200, 196, 240, 196] });
    wheel(b, 220, 294, 78, 4, '#b06a48');
    for (const [x, y] of [[199, 202], [241, 202]] as const) b.oval(x, y, 6, 4.6, '#c98a68', x < 220 ? 0.5 : -0.5);
    green(b, 58, 298, 112, '#c4623c', 'monster');
    green(b, 392, 298, 104, '#e9dcc0', 'swords');
    b.solid(292, 268, 40, 340, FLOOR, 90, '#8a6a4a');
    for (let i = 0; i < 3; i++) b.solid(296 + i * 2, 258 - i * 10, 46, 332 + i * 2, 267 - i * 10, 80, ['#b06a48', '#c98a68', '#a86040'][i]);
    b.light(220, 90, 240, '255,226,184', 0.85);
    b.light(110, 220, 170, WARM, 0.5);
    b.light(340, 220, 170, WARM, 0.5);
  } else if (v === 1) {
    // Pots with their tenants, stepped up to the wall.
    b.disc(220, 138, 88, '#eeb45e');
    const kinds: readonly Leaf[] = ['fronds', 'swords', 'cactus', 'monster', 'trail'];
    const clays = ['#c4623c', '#efe6d6', '#2f6f78', '#d9a24e', '#8c3b2c', '#3a4a70'];
    for (const [j, [y, z, n]] of ([[178, 220, 7], [224, 130, 6], [268, 45, 5]] as const).entries()) {
      b.solid(14, y, z, 426, FLOOR, z + 62, ['#b98a5a', '#a87848', '#96683c'][j]);
      for (let i = 0; i < n; i++) {
        const x = 14 + (412 * (i + 0.5)) / n;
        b.on(x, y, z + 24, () => green(b, 0, 0, [74, 70, 66][j] + ((i * 5 + j) % 4) * 6, clays[(i + j * 2) % 6], y > 220 && (i + j) % 5 === 4 ? 'cactus' : kinds[(i * 2 + j) % 4]));
      }
    }
    green(b, 40, 300, 142, '#efe6d6', 'monster');
    green(b, 404, 300, 128, '#2f6f78', 'fronds');
    for (const [i, x] of [122, 220, 318].entries()) b.pendant(x, 46 + (i % 2) * 9, 90, 17, ['#c4623c', '#efe6d6', '#2f6f78'][i]);
  } else {
    // An evening class: three wheels, three hands' work, the aprons on their pegs.
    b.rect(82, 74, 276, 5, '#8a6242');
    for (let i = 0; i < 8; i++) {
      const [x, c] = [100 + i * 34, ['#d8563a', '#efb644', '#f2ead6', '#2f5f78', '#7a4a6a', '#5f8a5a', '#e08a7a', '#33434a'][i]];
      b.disc(x, 77, 2.4, '#e2c07a');
      b.blob(c, x - 3, 79, x - 3, 79, x - 11, 104, x - 13, 134, x - 13, 134, x + 13, 134, x + 13, 134, x + 11, 104, x + 3, 79, x + 3, 79);
      b.bend('rgba(0,0,0,0.22)', 1.4, x + 3, 84, x + 5, 108, x + 2, 132);
      b.rect(x - 7, 112, 14, 9, 'rgba(0,0,0,0.16)');
    }
    potShelf(b, 40, 400, 200, 34, '#d2b48a');
    b.maker(88, 234, 22, { coat: '#d8563a', apron: '#f2ead6', skin: '#8a583c', hair: '#17110f', hands: [74, 204, 104, 204], look: 0.5 });
    b.maker(352, 234, 22, { coat: '#2f5f78', apron: '#efb644', skin: '#e6b594', hair: '#b8602e', hands: [336, 196, 368, 196], look: -0.5 });
    wheel(b, 88, 290, 70, 1, '#b8765a');
    wheel(b, 352, 290, 70, 0, '#d8c4a8');
    wheel(b, 220, 300, 82, 3, '#a85a3c');
    for (const x of [152, 290]) {
      b.turned(x, 299, 26, POTS[2].map(([t, r]) => [t, r * 2.3] as const), '#e4e0d2');
      b.oval(x, 273, 12.6, 3, '#9a7a62');
      b.oval(x + 3, 271, 7, 4, '#e8c65a');
    }
    for (const x of [96, 220, 344]) b.pendant(x, 40, 80, 16, '#efb644');
  }
}

// ---------------------------------------------------------------------------
// The live room

/** A guitar standing head up, a metre long, its body about the origin. */
function guitar(b: Brush, hue: string, kind: number): void {
  const bodies = [
    [-5, -12, -17, -24, -22, -10, -12, 3, -20, 17, -10, 29, 7, 30, 19, 20, 13, 4, 18, -8, 12, -19, 4, -10],
    [0, -23, -13, -22, -16, -9, -10, 0, -20, 12, -16, 29, 0, 32, 16, 29, 20, 12, 10, 0, 16, -9, 13, -22],
    [-3, -14, -20, -26, -20, -26, -15, -4, -24, 26, -24, 26, 0, 18, 22, 30, 22, 30, 14, -2, 14, -18, 14, -18, 4, -12],
  ];
  const body = bodies[kind];
  b.blob('rgba(0,0,0,0.4)', ...body.map((q, i) => q * 1.03 + (i % 2 ? 3 : 3.5)));
  b.blob(hue, ...body);
  b.within(body, () => {
    b.c.fillStyle = b.sheen(-26, 26, 0.8);
    b.c.fillRect(-28, -32, 56, 70);
    if (kind !== 1) b.blob('rgba(246,238,218,0.92)', -6, -11, -2, 14, 5, 24, 13, 18, 8, 2, 7, -11);
  });
  b.rect(-2.6, -70, 5.2, 66, '#4a2a1a');
  for (let i = 0; i < 13; i++) b.rect(-2.6, -68 + i * 4.6, 5.2, 0.7, '#c9b48a');
  b.poly(kind === 1 ? '#3a2014' : hue, -3, -69, -4.6, -86, 3.8, -89, 3, -69);
  for (let i = 0; i < 3; i++) for (const s of [-1, 1]) b.disc(s * 5.4, -73 - i * 5, 1.4, '#dcdfe0');
  if (kind === 1) {
    b.disc(0, 2, 6.8, '#e8c98a');
    b.disc(0, 2, 5.6, '#170e0a');
    b.rect(-7.5, 17, 15, 3, '#2a160e');
  } else {
    for (const y of [-2, 7]) b.rect(-5, y, 10, 4.4, '#17181b');
    b.rect(-5.5, 16, 11, 3, '#cfd4d5');
    for (const y of [15, 21]) b.disc(11, y, 1.8, '#17181b');
  }
  for (let i = -1; i <= 1; i++) b.line('rgba(240,240,232,0.65)', 0.35, i * 1.5, -69, i * 1.8, 18);
}
function amp(b: Brush, x0: number, y0: number, x1: number, y1: number, z: number, trim: string): void {
  b.solid(x0, y0, z, x1, y1, z + 44, '#24201f');
  const [[l, t], [r, d]] = [at(x0, y0, z), at(x1, y1, z)];
  const [w, h] = [r - l, d - t];
  b.rect(l + 3, t + h * 0.2, w - 6, h * 0.76, '#6d5f52');
  for (let i = 1; i < 10; i++) b.rect(l + 3, t + h * (0.2 + i * 0.076), w - 6, 0.7, 'rgba(20,14,12,0.6)');
  const cone = Math.min(w * 0.36, h * 0.32);
  b.ring(l + w / 2, t + h * 0.58, cone, 1.6, 'rgba(18,12,10,0.7)');
  b.disc(l + w / 2, t + h * 0.58, cone * 0.4, 'rgba(18,12,10,0.6)');
  b.rect(l + 3, t + h * 0.05, w - 6, h * 0.11, trim);
  for (let i = 0; i < 5; i++) b.disc(l + 8 + i * (w - 24) * 0.22, t + h * 0.105, 1.7, '#17131a');
  b.disc(r - 7, t + h * 0.105, 1.6, '#ff5a3c');
  b.fire(r - 7, t + h * 0.105, 7, '255,80,50', 0.7);
}
function beam(b: Brush, x: number, to: number, wide: number, rgb: string): void {
  const g = b.c.createLinearGradient(0, 14, 0, 270);
  g.addColorStop(0, `rgba(${rgb},0.42)`);
  g.addColorStop(1, `rgba(${rgb},0)`);
  b.c.save();
  b.c.globalCompositeOperation = 'lighter';
  b.c.fillStyle = g;
  b.c.beginPath();
  b.c.moveTo(x - 5, 18);
  b.c.lineTo(x + 5, 18);
  b.c.lineTo(to + wide, 274);
  b.c.lineTo(to - wide, 274);
  b.c.fill();
  b.c.restore();
  b.turn(x, 14, Math.atan2(x - to, 260), 1, () => {
    b.rect(-8, -13, 16, 20, '#17171b');
    b.oval(0, 7, 8, 2.6, `rgb(${rgb})`);
  });
  b.light(to, 200, 150, rgb, 0.75);
  b.fire(x, 20, 24, rgb, 0.8);
}
function drapes(b: Brush, x0: number, x1: number, y0: number, y1: number, hue: string): void {
  b.rect(x0, y0, x1 - x0, y1 - y0, hue);
  for (let x = x0; x < x1; x += 13) {
    b.c.fillStyle = b.sheen(x, x + 13, 0.74);
    b.c.fillRect(x, y0, Math.min(13, x1 - x), y1 - y0);
  }
  b.rect(x0, y1 - 5, x1 - x0, 3, 'rgba(240,200,110,0.65)');
}
/** A line of neon through the points. */
function neon(b: Brush, hue: string, rgb: string, ...p: number[]): void {
  for (const [w, c] of [[8, `rgba(${rgb},0.28)`], [3.6, hue], [1.3, '#fffaf4']] as const) b.bend(c, w, ...p);
  for (let i = 0; i < p.length; i += 4) b.fire(p[i], p[i + 1], 34, rgb, 0.34);
}
function crescent(b: Brush, x: number, y: number, r: number): void {
  neon(b, '#ffd98a', '255,206,110', x + r * 0.5, y - r * 0.9, x - r * 0.7, y - r * 1.05, x - r * 1.2, y, x - r * 0.7, y + r * 1.05, x + r * 0.5, y + r * 0.9);
  neon(b, '#ffd98a', '255,206,110', x + r * 0.5, y - r * 0.9, x - r * 0.42, y - r * 0.5, x - r * 0.42, y + r * 0.5, x + r * 0.5, y + r * 0.9);
}
function drums(b: Brush, x: number, y: number, hue: string): void {
  b.oval(x, y, 92, 9, 'rgba(0,0,0,0.5)');
  for (const [cx, cy, tilt] of [[-76, -118, -0.2], [78, -124, 0.22], [-96, -70, 0.05]]) {
    b.line('#aeb4b8', 1.6, x + cx, y + cy, x + cx * 0.94, y - 2);
    b.line('#aeb4b8', 1.4, x + cx * 0.94 - 11, y, x + cx * 0.95, y - 18, x + cx * 0.94 + 11, y);
    b.oval(x + cx, y + cy, 31, 6, '#8a5f1e', tilt);
    b.oval(x + cx, y + cy - 1.4, 31, 5.4, '#e8b64a', tilt);
    b.oval(x + cx - 7, y + cy - 2.4, 13, 1.8, 'rgba(255,246,206,0.8)', tilt);
  }
  const shell = (cx: number, cy: number, r: number, h: number): void => {
    b.turned(x + cx, y + cy + h, h, [[0, r / h], [0.5, r / h], [1, r / h]], hue);
    b.oval(x + cx, y + cy + h, r, r * 0.22, 'rgba(0,0,0,0.4)');
    b.oval(x + cx, y + cy, r, r * 0.26, '#cfd4d5');
    b.oval(x + cx, y + cy, r - 1.8, r * 0.21, '#f6f0e2');
    for (const s of [-0.7, 0, 0.7]) b.rect(x + cx + s * r - 0.7, y + cy + r * 0.2, 1.4, h * 0.8, '#dfe2e2');
  };
  shell(62, -66, 25, 46);
  shell(-60, -72, 21, 15);
  b.line('#aeb4b8', 1.8, x - 60, y - 54, x - 60, y - 16, x - 74, y, x - 60, y - 16, x - 46, y);
  shell(-24, -112, 19, 24);
  shell(22, -112, 20, 25);
  b.disc(x, y - 41, 43, '#c9ced0');
  b.disc(x, y - 41, 40.6, hue);
  b.disc(x, y - 41, 37, '#f4eddc');
  b.ring(x, y - 41, 30, 1, 'rgba(80,60,60,0.35)');
  b.disc(x, y - 41, 21, '#251a3c');
  b.disc(x + 6, y - 45, 16, '#f4c65a');
  b.disc(x + 13, y - 49, 13.4, '#251a3c');
  for (let i = 0; i < 8; i++) b.ball(x + Math.cos(i * 0.785 + 0.39) * 42, y - 41 + Math.sin(i * 0.785 + 0.39) * 42, 2.4, '#dfe2e2');
}
function microphone(b: Brush, x: number, y: number, h: number): void {
  b.oval(x, y, 13, 3, '#17171b');
  b.line('#b9bec2', 1.8, x, y, x, y - h);
  b.line('#b9bec2', 1.6, x, y - h, x + 14, y - h - 10);
  b.line('#23232a', 4.4, x + 10, y - h - 7, x + 17, y - h - 12);
  b.ball(x + 19, y - h - 14, 5.2, '#c4c9cc');
}

function nightShop(b: Brush, v: number): void {
  b.room({ wall: v === 1 ? 'brick' : 'plank', back: ['#3a2350', '#4b2f58', '#1d2c50'][v], side: ['#26173a', '#33203f', '#141f3a'][v], floor: '#573a3c', ceil: '#141018' });
  if (v === 0) {
    drapes(b, 66, 374, 50, 252, '#8c1f3c');
    crescent(b, 222, 84, 22);
    b.solid(66, 254, 60, 374, 276, 220, '#332634');
    for (let i = 0; i < 12; i++) {
      const [x, y] = at(80 + i * 25, 264, 60);
      b.disc(x, y, 1.9, '#ffe2a0');
      b.fire(x, y, 9, '255,206,120', 0.6);
    }
    beam(b, 60, 150, 62, '255,70,150');
    beam(b, 380, 290, 62, '70,170,255');
    beam(b, 220, 220, 74, '255,190,110');
    drums(b, 220, 260, '#1f8f96');
    amp(b, 12, 218, 78, 296, 30, '#d9a24e');
    amp(b, 362, 218, 428, 296, 30, '#c9503c');
    b.turn(100, 254, -0.16, 1.02, () => guitar(b, '#e4572e', 0));
    b.turn(344, 256, 0.16, 1.02, () => guitar(b, '#efc04a', 2));
    microphone(b, 152, 304, 134);
  } else if (v === 1) {
    // The wall of them, over the amplifiers.
    neon(b, '#54e6ea', '80,230,240', 180, 62, 206, 40, 222, 74, 242, 38, 264, 62);
    for (const [i, x] of [40, 100, 160, 220, 280, 340, 400].entries()) {
      b.rect(x - 7, 71 + (i % 2) * 8, 14, 5, '#17131a');
      b.turn(x, 162 + (i % 2) * 8, 0, 1.02, () => guitar(b, ['#d8432c', '#c98a4a', '#2a9aa0', '#f0c04a', '#a85a30', '#6a4ac0', '#ece2cc'][i], [0, 1, 2, 0, 1, 2, 0][i]));
    }
    for (const [i, x] of [100, 220, 340].entries()) b.light(x, 110, 170, ['255,150,190', '255,220,170', '130,200,255'][i], 0.85);
    b.rect(0, 212, W, 1.4, 'rgba(255,220,240,0.2)');
    amp(b, 16, 226, 110, 298, 34, '#d9a24e');
    amp(b, 122, 240, 200, 298, 34, '#2a9aa0');
    amp(b, 212, 226, 306, 298, 34, '#c9503c');
    amp(b, 318, 214, 424, 298, 34, '#ece2cc');
    for (let i = 0; i < 5; i++) {
      const x = 130 + i * 38;
      b.solid(x, 296, 4, x + 20, 304, 24, ['#efc04a', '#d43c80', '#4fa848', '#2a62c4', '#e4572e'][i]);
      b.fire(x + 10, 297, 6, '255,70,60', 0.6);
    }
    b.bend('#17131a', 2.4, 60, 298, 90, 312, 122, 288, 150, 300);
  } else {
    // The late set: a moon of paper over a cut-out town, a bass, an electric piano.
    b.disc(286, 116, 52, '#f6e4b0');
    for (const [x, y, r] of [[270, 104, 9], [300, 128, 12], [298, 92, 5]]) b.disc(x, y, r, '#e4cb8c');
    b.fire(286, 116, 96, '255,226,160', 0.5);
    for (let i = 0; i < 17; i++) {
      const [x, h] = [70 + i * 17.8, b.rng.range(34, 92)];
      b.rect(x, 254 - h, 17.9, h, i % 2 ? '#101a34' : '#0c142a');
      for (let j = 0; j < h / 11 - 1; j++) for (const q of [4, 11]) if (b.rng.chance(0.45)) {
        b.rect(x + q, 259 - h + j * 11, 3, 4.6, '#ffd27a');
        if (b.rng.chance(0.4)) b.fire(x + q + 1.5, 261 - h + j * 11, 8, '255,200,110', 0.5);
      }
    }
    const strung: number[] = [];
    for (let i = 0; i <= 14; i++) strung.push(i * 31.5, 46 + Math.sin((i % 7) * 0.449) * 20);
    b.bend('#0c0b10', 1, ...strung);
    for (let i = 0; i < strung.length; i += 2) {
      b.ball(strung[i], strung[i + 1] + 5, 3.8, ['#ffd27a', '#ff8a9a', '#8ae0f0'][(i / 2) % 3]);
      b.fire(strung[i], strung[i + 1] + 5, 20, ['255,206,120', '255,130,150', '130,220,240'][(i / 2) % 3], 0.55);
    }
    beam(b, 40, 130, 70, '255,120,90');
    beam(b, 408, 310, 74, '120,130,255');
    b.maker(158, 224, 23, { coat: '#e9dcc0', skin: '#7a4a32', hair: '#120d0c', legs: '#241f2c', hands: [118, 128, 126, 216], hat: '#7c2434', look: -0.6 });
    // The bass, tall as its player.
    b.oval(104, 302, 34, 5, 'rgba(0,0,0,0.5)');
    b.turn(106, 236, -0.1, 1.95, () => {
      const body = [0, -28, -10, -24, -15, -14, -9, -3, -20, 10, -17, 29, 0, 33, 17, 29, 20, 10, 9, -3, 15, -14, 10, -24];
      b.blob('#7c3a18', ...body);
      b.within(body, () => {
        b.c.fillStyle = b.sheen(-20, 20);
        b.c.fillRect(-22, -32, 44, 68);
        for (const s of [-1, 1]) b.bend('#1c0c06', 1.6, s * 7, -4, s * 11, 2, s * 7, 7, s * 11, 13);
      });
      b.rect(-2, -72, 4, 72, '#20110b');
      b.bend('#7c3a18', 3.4, 0, -72, 1, -80, 5, -79, 3, -75);
      b.poly('#e2c08a', -5, 10, 5, 10, 3, 6, -3, 6);
      for (let i = -1; i <= 1; i++) b.line('rgba(244,236,214,0.7)', 0.3, i * 1.1, -70, i * 1.8, 18);
    });
    b.line('#e2ac88', 5.6, 126, 214, 116, 222);
    b.table(238, 414, 232, 46, 106, '#241f22');
    b.solid(232, 214, 50, 420, 230, 104, '#a82f3a');
    const [[kl, ky], [kr]] = [at(238, 216, 50), at(414, 216, 50)];
    b.rect(kl, ky, kr - kl, 9, '#f6f0e0');
    for (let i = 0; i < 27; i++) {
      const x = kl + ((kr - kl) * i) / 27;
      b.rect(x, ky, 0.7, 9, '#6d6660');
      if (![2, 6].includes(i % 7)) b.rect(x + 4, ky, 2.8, 5.4, '#17131a');
    }
    microphone(b, 216, 304, 128);
  }
}

// ---------------------------------------------------------------------------
// Boats

/** A lapped hull side on, its stem at x and its keel on y, `l` long and `h` deep amidships. */
function clinker(b: Brush, x: number, y: number, l: number, h: number, tones: readonly string[], n = 7): void {
  const edge = (u: number, t: number): Pt => {
    const top = y - h * (0.74 + 0.95 * (u - 0.6) ** 2);
    const low = y - h * (0.62 * Math.max(0, 1 - u / 0.3) ** 2.2 + 0.2 * Math.max(0, (u - 0.72) / 0.28) ** 2);
    return [x + l * (u + 0.07 * t * (1 - u) ** 5 - 0.045 * t * u ** 7), top + (low - top) * t];
  };
  const run = (t: number, back = false): number[] => Array.from({ length: 17 }, (_, i) => edge((back ? 16 - i : i) / 16, t)).flat();
  for (let i = 0; i < n; i++) {
    b.poly(tones[i % tones.length], ...run(i / n), ...run((i + 1) / n, true));
    b.line('rgba(255,232,180,0.5)', 0.9, ...run((i + 0.18) / n));
    b.line('rgba(40,14,4,0.6)', 1.5, ...run((i + 1) / n));
    for (let j = 1; j < 16; j++) {
      const [px, py] = edge(j / 16, (i + 0.8) / n);
      b.disc(px, py, 0.75, '#e2a86a');
    }
  }
  b.poly('rgba(30,8,0,0.24)', ...run(0.62), ...run(1, true));
  b.line('#4a2412', h * 0.075, ...run(0));
  b.line('#e2a45c', h * 0.026, ...run(-0.02));
  b.line('#4a2412', h * 0.06, ...edge(0, -0.12), ...edge(0, 0.5), ...edge(0, 1), ...edge(0.12, 1), ...edge(0.3, 1));
  b.line('#4a2412', h * 0.05, ...edge(0.3, 1), ...edge(0.8, 1), ...edge(1, 1), ...edge(1, 0));
}
const VARNISH = ['#c4712c', '#b4622a', '#cf8238', '#a85824'] as const;

function planes(b: Brush, x: number, y: number, n: number): void {
  for (let i = 0; i < n; i++) {
    const u = x + i * 27;
    b.poly(['#a8642e', '#c98a4a', '#7c4424'][i % 3], u, y, u, y - 7, u + 5, y - 9, u + 21, y - 8, u + 23, y);
    b.line('#4a2412', 2.4, u + 16, y - 8, u + 18, y - 14);
    b.line('#cfd4d5', 1.8, u + 9, y - 8, u + 12, y - 14);
  }
}
function curls(b: Brush, x0: number, x1: number, y: number, n: number): void {
  for (let i = 0; i < n; i++) {
    const [x, r] = [b.rng.range(x0, x1), b.rng.range(2, 4.6)];
    b.ring(x, y - r * b.rng.range(0.4, 1.2), r, 1.3, b.rng.pick(['#f0cf94', '#e2b46e', '#d09a52']), b.rng.range(0, 3), b.rng.range(4.4, 7));
  }
}
function saw(b: Brush, x: number, y: number, l: number): void {
  b.poly('#cfd6d6', x, y - 9, x + l, y - 3, x + l, y + 1, x, y + 8);
  for (let i = 0; i < l / 4; i++) b.poly('#cfd6d6', x + i * 4, y + 7.4 - (i * 28) / l, x + i * 4 + 4, y + 7 - (i * 28) / l, x + i * 4 + 2, y + 10 - (i * 28) / l);
  b.blob('#8a4a24', x - 17, y - 9, x + 2, y - 11, x + 3, y + 9, x - 11, y + 11);
  b.oval(x - 7, y, 4, 5, '#4a2c1c');
}

function hullShop(b: Brush, v: number): void {
  b.room({ wall: 'plank', back: ['#b98a58', '#7f9ba0', '#c7a878'][v], side: ['#8a6440', '#5b767c', '#967a52'][v], floor: '#9a7248', ceil: '#5b4430' });
  if (v === 0) {
    // Nearly done: nine coats on, and one more plank to fair.
    b.view(248, 64, 360, 128);
    saw(b, 100, 76, 60);
    saw(b, 104, 100, 48);
    for (let i = 0; i < 6; i++) {
      b.line('#7c4424', 3.4, 184 + i * 9, 68, 184 + i * 9, 82);
      b.line('#cfd6d6', 2.4, 184 + i * 9, 83, 184 + i * 9, 96 + (i % 3) * 5);
    }
    b.shelf(66, 236, 124, '#7c5432');
    b.on(74, 124, DEPTH - 20, () => planes(b, 0, 0, 6));
    b.maker(300, 206, 23, { coat: '#365a6a', apron: '#d8c49a', skin: '#c98e68', hair: '#c9c4ba', hands: [252, 172, 284, 168], look: -0.8 });
    b.poly('#e2b878', 130, 178, 420, 168, 420, 174, 130, 185);
    b.poly('#a8642e', 236, 175, 240, 162, 272, 161, 278, 173);
    b.line('#4a2412', 4, 264, 162, 268, 153);
    curls(b, 196, 238, 174, 7);
    for (const x of [96, 300]) {
      b.solid(x, 268, 20, x + 40, 276, 90, '#6d4a2c');
      b.solid(x + 4, 276, 20, x + 14, FLOOR, 32, '#6d4a2c');
      b.solid(x + 26, 276, 20, x + 36, FLOOR, 32, '#6d4a2c');
    }
    clinker(b, 30, 272, 376, 82, VARNISH);
    b.oval(220, 214, 116, 2, 'rgba(255,248,220,0.35)');
    curls(b, 16, 424, 304, 34);
    b.text('6', 90, 224, 20, 24, '#f6e4b4', SERIF);
    b.pendant(134, 46, 90, 18, '#2f5a4c');
    b.pendant(350, 40, 60, 18, '#2f5a4c');
  } else if (v === 1) {
    // In frame, seen from ahead: her ribs run back to the transom.
    const rib = (z: number, t: number, s: number): Pt => {
      const q = z / 250;
      const beam = 128 * Math.sin(Math.PI * (0.16 + 0.62 * q)) ** 0.8;
      const a = t * Math.PI * 0.5;
      return at(220 + s * beam * Math.sin(a) ** 0.85, 276 - (138 + 34 * (1 - q) ** 2) * (1 - Math.cos(a)) ** 0.9, 30 + z);
    };
    b.solid(20, 128, 170, 96, 150, 290, '#a8784a');
    for (let i = 0; i < 9; i++) b.oval(100 + i * 5, 128 - i * 9, 9 + i * 2.6, 7 + i, 'rgba(255,255,255,0.12)');
    b.view(150, 62, 290, 122);
    b.solid(196, 276, 20, 244, 288, 290, '#5b3d26');
    const stations = Array.from({ length: 9 }, (_, i) => 250 - i * 31.25);
    stations.forEach((z, i) => {
      // The planks already on, from the keel out.
      const ahead = stations[i + 1];
      if (ahead !== undefined) for (const s of [-1, 1]) for (let j = 0; j < 5; j++) {
        const [t0, t1] = [j * 0.12, (j + 1) * 0.12];
        b.poly(VARNISH[(j + i) % 4], ...rib(z, t0, s), ...rib(ahead, t0, s), ...rib(ahead, t1, s), ...rib(z, t1, s));
        b.line('rgba(50,18,4,0.55)', 0.8, ...rib(z, t1, s), ...rib(ahead, t1, s));
      }
      const near8 = i / 8;
      for (const s of [-1, 1]) {
        const side = Array.from({ length: 11 }, (_, j) => rib(z, j / 10, s)).flat();
        b.line('#4a2c16', 3 + near8 * 3.4, ...side);
        b.line(i % 2 ? '#e2b06a' : '#d29a54', 1.6 + near8 * 2.4, ...side);
      }
      if (i % 3 === 1) b.line('#c9a878', 1.6 + near8 * 2, ...rib(z, 1, -1), ...rib(z, 1, 1));
    });
    for (const s of [-1, 1]) for (const t of [0.74, 1]) b.line('#f0c684', 2.4, ...stations.flatMap((z) => rib(z, t, s)));
    const [fx, fy] = at(220, 276, 30);
    b.line('#5b2f16', 10, fx, fy, fx, fy - 176);
    b.line('#c47a38', 6, fx, fy, fx, fy - 176);
    for (const [i, s] of [-1, 1, -1, 1].entries()) {
      const [px, py] = rib(0, 0.62 + (i >> 1) * 0.24, s);
      b.line('#22282a', 2.4, px - s * 8, py - 5, px + s * 8, py - 5, px + s * 8, py + 7);
      b.line('#d8432c', 3, px + s * 8, py + 7, px + s * 8, py + 14);
    }
    b.maker(388, 222, 22, { coat: '#c9503c', apron: '#33434a', skin: '#8a583c', hair: '#17110f', legs: '#2c3034', hands: [342, 176, 372, 196], look: -1 });
    b.line('#8a5a30', 3, 340, 184, 344, 164);
    b.rect(334, 158, 18, 8, '#7c8688');
    curls(b, 20, 420, 304, 26);
    for (const x of [96, 340]) b.pendant(x, 42, 100, 18, '#efb644');
  } else {
    // Half hulls on the wall, the lines on the bench, a tender upside down in front.
    for (let j = 0; j < 3; j++) for (let i = 0; i < 2; i++) {
      const [x, y] = [80 + i * 146, 72 + j * 34];
      b.rect(x, y - 13, 132, 28, '#5b3420');
      b.rect(x + 2, y - 11, 128, 1, 'rgba(255,220,170,0.4)');
      const hull = [x + 8, y - 8, x + 8, y - 8, x + 70, y - 5, x + 124, y - 8, x + 124, y - 8, x + 120, y + 4, x + 84, y + 11, x + 40, y + 10];
      b.blob(['#1f4a5a', '#c9503c', '#efe6d0', '#2f6f58', '#d9a24e', '#26344a'][j * 2 + i], ...hull);
      b.within(hull, () => b.rect(x, y + 1, 132, 14, ['#c4712c', '#efe6d0', '#8c2f2c', '#c4712c', '#1f4a5a', '#c4523a'][j * 2 + i]));
      b.line('#f6e4b4', 0.9, x + 10, y - 7, x + 70, y - 4, x + 122, y - 7);
    }
    b.maker(330, 214, 22, { coat: '#efe0bc', apron: '#7c4424', skin: '#d9a27c', hair: '#2a1a14', hands: [280, 198, 312, 196], look: -0.8 });
    b.table(66, 420, 208, 110, 200, '#a87444');
    b.poly('#2c5f86', 96, 206, 286, 206, 298, 221, 84, 221);
    for (let i = 0; i < 4; i++) b.bend('rgba(220,240,250,0.85)', 0.8, 100 + i * 4, 209 + i * 1.6, 180, 214 + i * 2, 280 - i * 6, 208 + i * 2);
    for (let i = 1; i < 9; i++) b.line('rgba(220,240,250,0.4)', 0.5, 96 + i * 21, 206, 86 + i * 23, 221);
    b.on(376, 208, 130, () => planes(b, -16, 0, 2));
    // The tender.
    for (const x of [86, 314]) {
      b.line('#6d4a2c', 7, x, 262, x - 16, 302);
      b.line('#6d4a2c', 7, x, 262, x + 16, 302);
      b.line('#8a6240', 8, x - 22, 262, x + 22, 262);
    }
    b.c.save();
    b.c.translate(0, 470);
    b.c.scale(1, -1);
    clinker(b, 40, 252, 346, 60, ['#d28a3e', '#c4712c', '#dc9a4a'], 6);
    b.c.restore();
    b.oval(230, 224, 104, 2.6, 'rgba(255,250,226,0.5)');
    curls(b, 20, 420, 305, 16);
    tin(b, 34, 302, 22, '#c4712c');
    b.line('#7c4424', 3, 36, 280, 44, 262);
    for (const x of [130, 330]) b.pendant(x, 38, 90, 17, '#c9503c');
  }
}

// ---------------------------------------------------------------------------
// Canvas

/** A sail by its three corners, head, tack and clew, cut in cloths, its leech and foot full of wind. */
function sail(b: Brush, p: readonly [number, number, number, number, number, number], cloths: readonly string[], n: number, belly: number): void {
  const [hx, hy, tx, ty, cx, cy] = p;
  const shape = [hx, hy, hx, hy, tx, ty, tx, ty, (tx + cx) / 2, (ty + cy) / 2 + belly * 0.6, cx, cy, cx, cy, (cx + hx) / 2 + belly, (cy + hy) / 2];
  b.within(shape, () => {
    const [top, low] = [hy, Math.max(ty, cy) + belly];
    const [l, r] = [Math.min(hx, tx, cx) - 20, Math.max(hx, tx, cx) + Math.abs(belly) + 20];
    for (let i = 0; i < n; i++) {
      const [y0, y1] = [top + ((low - top) * i) / n, top + ((low - top) * (i + 1)) / n];
      b.poly(cloths[i % cloths.length], l, y0 + 8, r, y0 - 8, r, y1 - 8, l, y1 + 8);
      b.line('rgba(90,70,50,0.45)', 0.8, l, y1 + 8, r, y1 - 8);
      b.line('rgba(255,255,255,0.5)', 0.6, l, y1 + 9.6, r, y1 - 6.4);
    }
    const g = b.c.createLinearGradient(l, 0, r, 0);
    g.addColorStop(0, 'rgba(40,30,60,0.32)');
    g.addColorStop(0.4, 'rgba(255,255,250,0.24)');
    g.addColorStop(1, 'rgba(40,30,60,0.3)');
    b.c.fillStyle = g;
    b.c.fillRect(l, top - 10, r - l, low - top + 20);
  });
  for (const [x, y] of [[hx, hy], [tx, ty], [cx, cy]]) {
    b.disc(x, y, 3.4, '#c9a04e');
    b.disc(x, y, 1.6, '#2a2420');
  }
}
function sewing(b: Brush, x: number, y: number, s: number): void {
  b.turn(x, y, 0, s, () => {
    b.blob('#17231f', -46, 0, -46, 0, -46, -10, -46, -10, 48, -10, 48, -10, 48, 0, 48, 0);
    b.blob('#1f3b34', 20, -8, 20, -8, 21, -40, 6, -46, -34, -45, -44, -50, -44, -66, -20, -68, 26, -66, 45, -58, 47, -8, 47, -8);
    b.bend('#d9ae52', 1.5, -36, -58, -6, -60, 24, -57, 37, -48, 39, -16);
    b.bend('#d9ae52', 1, -22, -53, -12, -49, -2, -54, 8, -50);
    b.rect(-42, -52, 9, 30, '#2a4a42');
    b.line('#dfe3e3', 1.6, -37.5, -24, -37.5, -7);
    b.poly('#dfe3e3', -43, -9, -32, -9, -33, -13, -42, -13);
    b.disc(53, -44, 17, '#17231f');
    b.ring(53, -44, 14, 3.4, '#c4c9ca');
    b.disc(53, -44, 4.4, '#d9ae52');
    b.turned(8, -66, 16, [[0, 0.16], [0.9, 0.4], [1, 0.44]], '#c9402e');
    b.line('#c9402e', 0.6, 8, -82, -20, -72, -38, -50, -37.5, -24);
  });
}
/** Rope hung in a coil from a peg. */
function coil(b: Brush, x: number, y: number, r: number, hue: string): void {
  for (let i = 0; i < 4; i++) b.oval(x, y + r * 1.2, r * (1 - i * 0.12), r * (1.3 - i * 0.12), i % 2 ? hue : '#efe2c4');
  b.oval(x, y + r * 1.25, r * 0.5, r * 0.8, '#6d5a48');
  for (let i = 0; i < 14; i++) b.line('rgba(70,40,20,0.4)', 0.8, x + Math.cos(i * 0.449) * r * 0.56, y + r * 1.22 + Math.sin(i * 0.449) * r * 0.84, x + Math.cos(i * 0.449 + 0.16) * r, y + r * 1.2 + Math.sin(i * 0.449 + 0.16) * r * 1.3);
  b.line(hue, r * 0.2, x - r * 0.4, y + r * 0.42, x + r * 0.4, y + r * 0.3);
  b.disc(x, y, 2.6, '#c9a04e');
}
const CANVAS = ['#c9402e', '#efe6d0', '#1f5a72', '#efb23c', '#2f6f58', '#e07a3c', '#26344e', '#d88a90', '#7fb0b0'];
function rolls(b: Brush, x0: number, y0: number, cols: number, rows: number, r: number): void {
  b.rect(x0 - 4, y0 - 4, cols * r * 2.2 + 8, rows * r * 2.2 + 8, '#4a3524');
  for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
    const [x, y, c] = [x0 + r * 1.1 + i * r * 2.2, y0 + r * 1.1 + j * r * 2.2, CANVAS[(i * 4 + j * 7) % 9]];
    b.rect(x - r * 1.04, y - r * 1.04, r * 2.08, r * 2.08, '#241812');
    b.ball(x, y, r, c);
    for (let k = 1; k < 4; k++) b.ring(x, y, r * k * 0.24, 0.9, 'rgba(30,16,20,0.4)');
    b.disc(x, y, r * 0.2, '#e2cfa4');
    b.disc(x, y, r * 0.11, '#241812');
  }
}

function sailShop(b: Brush, v: number): void {
  b.room({ wall: 'plank', back: ['#dfe4dc', '#c9dadb', '#e9dfc8'][v], side: ['#aab4ae', '#93a8ab', '#b9ac92'][v], floor: '#b98f60', ceil: '#6d6a60' });
  if (v === 0) {
    sail(b, [104, 34, 92, 212, 224, 220], ['#fbf6e8', '#f2ead6'], 9, 18);
    b.on(128, 150, 0, () => {
      for (const s of [-1, 1]) b.bend('#c9402e', 5, 0, 26, s * 20, 22, s * 20, 4);
      b.line('#c9402e', 5, 0, -14, 0, 26);
      b.ring(0, -20, 6, 4, '#c9402e');
    });
    for (const [i, x] of [300, 336, 368].entries()) coil(b, x, 76, 13, ['#c9402e', '#1f5a72', '#efb23c'][i]);
    rolls(b, 286, 124, 3, 2, 14);
    b.maker(232, 220, 24, { coat: '#1f5a72', skin: '#e2ac88', hair: '#dcd6ca', hands: [180, 206, 250, 206], look: -0.5 });
    b.line('#e8c65a', 1.4, 219, 151, 226, 151);
    b.line('#e8c65a', 1.4, 230, 151, 237, 151);
    b.table(20, 424, 224, 30, 130, '#a87a4c');
    // Yards of white, over the bed of the machine and down to the floor.
    b.blob('#f6f0e0', 24, 224, 24, 224, 110, 214, 190, 219, 300, 215, 330, 226, 330, 226, 316, 252, 250, 246, 214, 274, 176, 300, 104, 304, 60, 296, 40, 262);
    for (const [i, x] of [58, 94, 132, 168, 204].entries()) b.bend('rgba(110,100,120,0.34)', 3, x + 16, 230, x - 2, 252, x + 9, 274, x - 6 + i * 3, 296 - i * 5);
    b.bend('#c9402e', 1.8, 34, 232, 120, 222, 200, 227, 318, 221);
    b.bend('#c9402e', 1.8, 40, 240, 110, 262, 160, 282, 112, 302);
    sewing(b, 252, 226, 0.98);
    for (let i = 0; i < 4; i++) b.turned(346 + i * 20, 238, 25, [[0, 0.12], [0.85, 0.34], [0.9, 0.42], [1, 0.42]], CANVAS[[0, 3, 4, 6][i]]);
    b.pendant(210, 48, 60, 18, '#c9402e');
    b.pendant(356, 44, 100, 15, '#c9402e');
    b.light(90, 110, 170, '255,244,220', 0.6);
  } else if (v === 1) {
    // Bolts of every colour, and what they become.
    rolls(b, 24, 66, 9, 4, 16);
    b.rect(20, 212, 325, 5, '#6d4a2c');
    b.line('#4a3a2c', 5, 352, 62, 434, 62);
    for (const [i, [x, h]] of ([[368, 96], [394, 116], [420, 90]] as const).entries()) {
      b.bend('#2a2420', 1.8, x - 6, 86, x, 58, x + 6, 86);
      b.blob([CANVAS[3], CANVAS[2], CANVAS[0]][i], x - 13, 86, x - 13, 86, x + 13, 86, x + 13, 86, x + 15, 86 + h, x, 92 + h, x - 15, 86 + h);
      b.rect(x - 14.5, 86 + h * 0.36, 29, h * 0.16, '#f6f0e0');
      b.c.fillStyle = b.sheen(x - 15, x + 15, 0.7);
      b.c.fillRect(x - 14, 87, 28, h);
    }
    b.table(16, 424, 238, 24, 120, '#b08050');
    b.poly('#efb23c', 40, 238, 206, 236, 220, 258, 30, 260);
    for (let i = 0; i < 6; i++) b.poly('#f6f0e0', 58 + i * 26, 238, 70 + i * 26, 238, 68 + i * 28, 259, 55 + i * 28, 259);
    b.line('#3a4246', 3, 176, 250, 206, 243);
    b.line('#3a4246', 3, 176, 243, 206, 251);
    for (const y of [241, 253]) b.ring(172, y, 4.4, 2.2, '#c9402e');
    for (let i = 0; i < 7; i++) b.turn(300, 258, -0.95 + i * 0.32, 1, () => {
      b.rect(-7, -36, 14, 34, CANVAS[(i * 2 + 1) % 9]);
      b.rect(-7, -36, 14, 1.4, 'rgba(255,255,255,0.5)');
      b.rect(6, -36, 1, 34, 'rgba(0,0,0,0.3)');
    });
    b.disc(300, 258, 3, '#c9a04e');
    b.cat(384, 257, 19, '#8d8a88');
    for (let i = 0; i < 6; i++) b.solid(34 + i * 64, 284 - (i % 2) * 6, 10, 84 + i * 64, 304, 40, CANVAS[(i * 5 + 2) % 9]);
    for (const x of [90, 220, 350]) b.pendant(x, 40, 100, 16, '#26344e');
  } else {
    // A spinnaker, set indoors for its owner to see.
    const kite = [220, 26, 220, 26, 330, 76, 372, 164, 330, 232, 330, 232, 220, 212, 110, 232, 110, 232, 68, 164, 110, 76];
    b.blob('#efb23c', ...kite);
    b.within(kite, () => {
      const hues = ['#c9402e', '#efb23c', '#f6f0e0', '#1f8a90', '#26508a', '#1f8a90', '#f6f0e0', '#efb23c', '#c9402e'];
      hues.forEach((c, i) => b.blob(c, 220, 20, 220, 20, 40 + i * 40, 110, 88 + i * 29.4, 250, 88 + i * 29.4, 250, 118 + i * 29.4, 250, 118 + i * 29.4, 250, 80 + i * 40, 110));
      for (const y of [92, 146, 196]) b.bend('rgba(50,30,40,0.35)', 1.2, 60, y + 10, 220, y - 24, 380, y + 10);
      b.disc(220, 138, 31, '#f6f0e0');
      b.disc(220, 138, 27, '#c9402e');
      for (const s of [-1, 1]) b.bend('#f6f0e0', 5, 220, 146, 220 + s * 9, 126, 220 + s * 21, 137);
      b.oval(190, 96, 66, 60, 'rgba(255,255,255,0.12)');
      b.oval(320, 180, 60, 90, 'rgba(30,10,50,0.16)');
    });
    b.light(220, 130, 230, '255,238,208', 0.95);
    for (const [x, y] of [[110, 232], [330, 232]]) b.bend('#efe2c4', 2, x, y, x + (x < 220 ? -30 : 30), 262, x + (x < 220 ? -12 : 12), 298);
    for (const [i, x] of [22, 418].entries()) for (const [j, y] of [92, 156].entries()) coil(b, x, y, 14, CANVAS[(i * 2 + j * 3) % 9]);
    b.solid(26, 268, 30, 414, FLOOR, 100, '#8a6040');
    for (let i = 0; i < 9; i++) b.turned(150 + i * 19, 272, 30, [[0, 0.1], [0.84, 0.32], [0.9, 0.38], [1, 0.38]], CANVAS[(i * 4 + 3) % 9]);
    // Blocks for the sheets, and a palm and needle.
    for (const [i, x] of [58, 92, 356, 388].entries()) {
      b.blob(['#8a4a24', '#a8642e'][i % 2], x - 10, 262, x, 248, x + 10, 262, x + 8, 278, x - 8, 278);
      b.ring(x, 264, 5.6, 3, '#c4c9ca');
      b.disc(x, 264, 2, '#22282a');
      b.ring(x, 246, 4, 2, '#c9a04e');
    }
    for (const x of [90, 350]) b.pendant(x, 38, 60, 14, '#1f5a72');
  }
}

// ---------------------------------------------------------------------------
// Ship repair

function propeller(b: Brush, x: number, y: number, r: number, n: number, from = 0): void {
  for (let i = 0; i < n; i++) b.turn(x, y, from + (i / n) * Math.PI * 2, r / 100, () => {
    const blade = [-9, -12, -30, -40, -36, -76, -10, -100, 18, -92, 24, -58, 10, -12];
    b.blob('rgba(20,8,0,0.45)', ...blade.map((q, j) => q + (j % 2 ? 3 : 4)));
    const g = b.c.createLinearGradient(-34, 0, 24, 0);
    g.addColorStop(0, '#f6dc94');
    g.addColorStop(0.3, '#d99a3c');
    g.addColorStop(0.65, '#a8641f');
    g.addColorStop(1, '#6d3a12');
    b.blob(g, ...blade);
    b.within(blade, () => {
      for (let j = 0; j < 7; j++) b.ring(0, 0, 24 + j * 12, 1.4, 'rgba(255,240,190,0.2)');
      b.bend('rgba(255,246,206,0.75)', 2.6, -12, -20, -30, -50, -28, -80, -8, -97);
    });
  });
  b.ball(x, y, r * 0.23, '#c98a34');
  b.ring(x, y, r * 0.15, r * 0.024, '#7c4a18');
  b.disc(x, y, r * 0.08, '#3a2210');
}
/** A run of pipe through the points, a collar at every joint. */
function pipe(b: Brush, d: number, hue: string, ...p: number[]): void {
  b.line('rgba(0,0,0,0.4)', d, ...p.map((q, i) => q + (i % 2 ? 3 : 2)));
  b.line('#15191b', d + 1.4, ...p);
  b.line(hue, d, ...p);
  b.line('rgba(255,255,255,0.42)', d * 0.2, ...p.map((q) => q - d * 0.2));
  for (let i = 0; i < p.length; i += 2) {
    b.ball(p[i], p[i + 1], d * 0.74, hue);
    b.ring(p[i], p[i + 1], d * 0.74, 1, '#15191b');
  }
}
function valve(b: Brush, x: number, y: number, r: number, hue: string): void {
  b.ring(x, y, r, r * 0.26, '#15191b');
  b.ring(x, y, r, r * 0.18, hue);
  for (let i = 0; i < 5; i++) b.line(hue, r * 0.15, x, y, x + Math.cos(i * 1.2566) * r, y + Math.sin(i * 1.2566) * r);
  b.ball(x, y, r * 0.24, '#c9ced0');
}
function gauge(b: Brush, x: number, y: number, r: number, needle: number): void {
  b.ball(x, y, r * 1.2, '#c9a04e');
  b.disc(x, y, r, '#f8f3e4');
  b.ring(x, y, r * 0.78, r * 0.13, '#c9402e', -0.6, 0.6);
  for (let i = 0; i < 9; i++) {
    const a = 2.4 + i * 0.57;
    b.line('#22282a', r * 0.06, x + Math.cos(a) * r * 0.7, y + Math.sin(a) * r * 0.7, x + Math.cos(a) * r * 0.9, y + Math.sin(a) * r * 0.9);
  }
  b.line('#22282a', r * 0.1, x, y, x + Math.cos(needle) * r * 0.66, y + Math.sin(needle) * r * 0.66);
  b.disc(x, y, r * 0.13, '#22282a');
}
function cog(b: Brush, x: number, y: number, r: number, teeth: number, hue: string, from = 0): void {
  for (let i = 0; i < teeth; i++) b.turn(x, y, from + (i / teeth) * Math.PI * 2, 1, () => b.poly(hue, -r * 0.1, -r * 0.88, -r * 0.07, -r * 1.12, r * 0.07, -r * 1.12, r * 0.1, -r * 0.88));
  b.ball(x, y, r * 0.95, hue);
  b.ring(x, y, r * 0.68, r * 0.1, 'rgba(0,0,0,0.3)');
  for (let i = 0; i < 6; i++) b.disc(x + Math.cos(from + i * 1.047) * r * 0.48, y + Math.sin(from + i * 1.047) * r * 0.48, r * 0.13, '#1c2224');
  b.ball(x, y, r * 0.22, '#c9ced0');
  b.disc(x, y, r * 0.1, '#1c2224');
}
function chain(b: Brush, x: number, y0: number, y1: number, hue: string): void {
  for (let y = y0, i = 0; y < y1; y += 6.6, i++) {
    b.c.strokeStyle = hue;
    b.c.lineWidth = 1.7;
    b.c.beginPath();
    b.c.ellipse(x, y + 4, i % 2 ? 1 : 3, 4.6, 0, 0, Math.PI * 2);
    b.c.stroke();
  }
}

function marineShop(b: Brush, v: number): void {
  b.room({ wall: v === 1 ? 'brick' : 'steel', back: ['#3f6470', '#7c4a3e', '#4a6a62'][v], side: ['#2a4650', '#553229', '#324a45'][v], floor: '#6a6c6a', ceil: '#23292c' });
  if (v === 0) {
    // A tug's screw, back from the scrap yard and bright again.
    for (let i = 0; i < 9; i++) b.poly(i % 2 ? '#1b1e20' : '#efb23c', 66 + i * 36, 236, 84 + i * 36, 236, 74 + i * 36, 253, 56 + i * 36, 253);
    pipe(b, 9, '#c9402e', 70, 74, 150, 74, 150, 108, 82, 108, 82, 226);
    gauge(b, 114, 90, 11, -1);
    b.solid(0, 22, 90, 440, 40, 116, '#efb23c');
    b.solid(196, 16, 78, 244, 46, 120, '#33434a');
    chain(b, 214, 42, 76, '#c4c9ca');
    chain(b, 226, 42, 76, '#c4c9ca');
    b.bend('#c4c9ca', 5, 220, 76, 220, 86, 210, 92, 214, 98, 224, 98);
    b.solid(130, 276, 20, 310, FLOOR, 130, '#6d4a2c');
    b.poly('#8a6240', 148, 278, 176, 232, 192, 238, 176, 280);
    b.poly('#8a6240', 292, 278, 264, 232, 248, 238, 264, 280);
    propeller(b, 220, 176, 102, 5, 0.12);
    b.light(210, 150, 210, '255,224,170', 1);
    b.fire(196, 120, 40, '255,220,150', 0.2);
    b.maker(366, 218, 22, { coat: '#e2702c', skin: '#a86c48', hair: '#1a1210', legs: '#27384a', hat: '#efb23c', hands: [308, 178, 350, 206], look: -1 });
    b.oval(304, 178, 9, 6, '#efe6d0', 0.4);
    b.solid(20, 262, 30, 84, FLOOR, 90, '#b8322e');
    for (let i = 0; i < 3; i++) {
      b.rect(23, 266 + i * 11, 58, 8.4, '#d8483a');
      b.rect(40, 269 + i * 11, 24, 2, '#e4e6e4');
    }
    for (const x of [96, 344]) b.pendant(x, 50, 90, 17, '#33434a', COOL);
  } else if (v === 1) {
    // The six cylinders of a halibut boat; and somebody is welding.
    pipe(b, 11, '#4a7a86', 74, 66, 366, 66);
    pipe(b, 7, '#c9a04e', 74, 82, 240, 82, 240, 112);
    for (const x of [120, 186, 306]) valve(b, x, 66, 10, '#c9402e');
    b.solid(130, 268, 30, 420, 284, 130, '#33434a');
    for (const x of [140, 392]) b.solid(x, 284, 30, x + 18, FLOOR, 50, '#22282a');
    b.solid(152, 186, 40, 410, 268, 120, '#2f7a6c');
    b.solid(164, 154, 50, 398, 186, 110, '#3f9080');
    for (let i = 0; i < 6; i++) {
      const x = 180 + i * 37;
      b.solid(x - 13, 134, 56, x + 13, 154, 100, '#c4c9ca');
      b.ball(x - 1, 146, 4, '#8b9294');
      b.line('#c47a3c', 3, x + 8, 144, x + 14, 126, x + 14, 118);
      b.rect(x - 12, 202, 24, 30, '#1f5a50');
      for (const dx of [-9, 9]) for (const y of [206, 228]) b.disc(x + dx, y, 1.6, '#dfe3e3');
      b.disc(x, 217, 7, '#2a6a5e');
    }
    pipe(b, 13, '#a85c3a', 176, 118, 402, 118, 402, 52);
    b.ball(152, 222, 39, '#c9402e');
    b.ring(152, 222, 30, 6, '#8c2a20');
    for (let i = 0; i < 6; i++) b.line('#8c2a20', 5, 152, 222, 152 + Math.cos(i * 1.047) * 30, 222 + Math.sin(i * 1.047) * 30);
    b.ball(152, 222, 8, '#c4c9ca');
    b.rect(196, 244, 110, 14, '#c9a04e');
    b.text('HALIBUT SIX', 251, 251.5, 11, 100, '#22282a');
    for (const [i, x] of [330, 352, 374].entries()) gauge(b, x, 252, 8, -2 + i);
    b.maker(56, 226, 23, { coat: '#6d5238', skin: '#c98e68', hair: '#2a1a14', legs: '#2c3034', hands: [98, 224, 86, 232], look: 1 });
    b.blob('#22282a', 42, 138, 58, 134, 76, 142, 78, 170, 62, 178, 44, 168);
    b.rect(60, 150, 16, 7, '#7adfe8');
    b.line('#22282a', 4, 98, 224, 108, 232);
    for (let i = 0; i < 34; i++) {
      const [a, l] = [b.rng.range(-3.1, 0.3), b.rng.range(12, 48)];
      b.bend(b.rng.pick(['#fff6c0', '#ffc85a', '#ff9a3c']), b.rng.range(0.5, 1.3), 112, 236, 112 + Math.cos(a) * l * 0.6, 236 + Math.sin(a) * l * 0.6, 112 + Math.cos(a) * l, 240 + Math.sin(a) * l * 0.6);
    }
    b.disc(112, 236, 4, '#ffffff');
    b.fire(112, 236, 74, '170,215,255', 1);
    b.light(112, 226, 170, '160,205,255', 0.95);
    for (const x of [196, 344]) b.pendant(x, 36, 60, 16, '#efb23c');
  } else {
    // Pipe by the yard, valves, wheels in mesh, an anchor for the door.
    const runs: ReadonlyArray<readonly [number, string, ...number[]]> = [
      [13, '#c9402e', 60, 70, 190, 70, 190, 196, 60, 196], [10, '#efb23c', 60, 98, 158, 98, 158, 166, 60, 166], [14, '#3a7a9a', 380, 66, 222, 66, 222, 150, 380, 150],
      [9, '#4f9a62', 380, 92, 256, 92, 256, 124, 380, 124], [11, '#c4c9ca', 206, 246, 206, 178, 380, 178],
    ];
    for (const [d, hue, ...p] of runs) pipe(b, d, hue, ...p);
    for (const [x, y, r, c] of [[126, 70, 17, '#efb23c'], [112, 132, 14, '#3a7a9a'], [300, 66, 17, '#c9402e'], [316, 150, 14, '#efb23c'], [280, 178, 13, '#c9402e'], [120, 196, 14, '#4f9a62']] as const) valve(b, x, y, r, c);
    for (const [x, y, a] of [[190, 122, -1.4], [350, 108, -0.4], [80, 132, -2.2], [240, 108, 0.2]]) gauge(b, x, y, 12, a);
    b.solid(16, 274, 20, 424, FLOOR, 110, '#4a3a2e');
    cog(b, 226, 226, 45, 18, '#8d989a');
    cog(b, 296, 246, 26, 11, '#c98a34', 0.2);
    cog(b, 170, 252, 22, 10, '#b8583a', 0.12);
    propeller(b, 368, 236, 40, 3, 0.4);
    // The anchor.
    b.line('#1b2226', 11, 78, 184, 78, 268);
    b.line('#1b2226', 9, 54, 202, 102, 202);
    b.bend('#1b2226', 12, 32, 232, 40, 276, 78, 276, 116, 276, 124, 232);
    for (const s of [-1, 1]) b.poly('#1b2226', 78 + s * 58, 238, 78 + s * 47, 216, 78 + s * 32, 240);
    b.ring(78, 176, 9, 4.6, '#1b2226');
    b.line('rgba(200,225,235,0.5)', 1.8, 75, 186, 75, 266);
    chain(b, 78, 158, 170, '#8d989a');
    for (let i = 0; i < 12; i++) b.solid(24 + i * 34, 294 - (i % 3) * 2, 6, 40 + i * 34, 304, 18, ['#c9402e', '#8d989a', '#c98a34'][i % 3]);
    for (const x of [90, 220, 350]) b.pendant(x, 40, 70, 15, '#c9402e');
  }
}

// ---------------------------------------------------------------------------
// The paddle club

/** A paddle or an oar, blade up, its grip at the origin; `len` cm, the blade `w` wide in one of five patterns. */
function paddle(b: Brush, len: number, w: number, hue: string, second: string, pattern: number): void {
  const top = -len;
  const long = w * 2.5;
  b.line('rgba(0,0,0,0.32)', 3.4, 2.4, 1, 2.4, top + long);
  b.line('#8a5426', 3.6, 0, 0, 0, top + long * 0.6);
  b.line('#e2ac64', 1.3, -0.8, 0, -0.8, top + long);
  b.line('#8a5426', 4.4, -5, 0, 5, 0);
  const blade = [0, top, -w * 0.52, top + long * 0.04, -w * 0.56, top + long * 0.6, -w * 0.12, top + long, 0, top + long, w * 0.12, top + long, w * 0.56, top + long * 0.6, w * 0.52, top + long * 0.04];
  b.blob(hue, ...blade);
  b.within(blade, () => {
    if (pattern === 0) for (const q of [0.14, 0.34, 0.54]) b.rect(-w, top + long * q, w * 2, long * 0.1, second);
    else if (pattern === 1) for (let i = 0; i < 4; i++) b.line(second, w * 0.13, -w, top + long * (0.32 + i * 0.18), 0, top + long * (0.12 + i * 0.18), w, top + long * (0.32 + i * 0.18));
    else if (pattern === 2) {
      b.disc(0, top + long * 0.32, w * 0.3, second);
      b.disc(0, top + long * 0.32, w * 0.15, hue);
      b.rect(-w, top + long * 0.62, w * 2, long * 0.07, second);
    } else if (pattern === 3) b.rect(0, top, w, long, second);
    else for (let i = 0; i < 3; i++) b.ripple(second, w * 0.12, -w * 0.7, w * 0.7, top + long * (0.2 + i * 0.18), w * 0.12, 2);
    b.c.fillStyle = b.sheen(-w * 0.56, w * 0.56, 0.7);
    b.c.fillRect(-w, top, w * 2, long);
  });
  b.line('rgba(60,26,8,0.5)', 1, 0, top + long * 0.1, 0, top + long);
}
/** A sea kayak side on, its middle at (x, y). */
function kayak(b: Brush, x: number, y: number, l: number, hue: string, deck: string): void {
  const h = l * 0.062;
  const hull = [x - l / 2, y - h * 0.9, x - l / 2, y - h * 0.9, x - l * 0.3, y - h * 0.62, x, y - h * 0.8, x + l * 0.3, y - h * 0.62, x + l / 2, y - h * 0.8, x + l / 2, y - h * 0.8, x + l * 0.36, y + h * 0.62, x, y + h, x - l * 0.36, y + h * 0.62];
  b.blob(hue, ...hull);
  b.within(hull, () => {
    b.fade(x - l / 2, y - h, l, h * 2, 'rgba(255,255,255,0.26)', 'rgba(10,0,20,0.44)');
    b.bend(deck, h * 0.34, x - l / 2, y - h * 0.62, x - l * 0.25, y - h * 0.14, x + l * 0.25, y - h * 0.14, x + l / 2, y - h * 0.5);
    b.bend('rgba(255,255,255,0.6)', h * 0.08, x - l * 0.44, y - h * 0.3, x, y + h * 0.24, x + l * 0.44, y - h * 0.24);
  });
  b.oval(x + l * 0.02, y - h * 0.74, l * 0.085, h * 0.3, '#17191c');
  b.bend('#17191c', h * 0.2, x + l * 0.1, y - h * 0.8, x + l * 0.09, y - h * 1.5, x + l * 0.04, y - h * 1.3);
  for (const s of [-0.24, 0.24]) {
    b.oval(x + s * l, y - h * 0.5, l * 0.036, h * 0.16, '#22262a');
    for (const d of [-1, 1]) b.line('#22262a', 0.8, x + (s + d * 0.05) * l, y - h * 0.62, x + (s - d * 0.02) * l, y - h * 0.32);
  }
}
function jacket(b: Brush, x: number, y: number, s: number, hue: string): void {
  b.line('#c4c9ca', 1.4, x - s * 0.5, y + s * 0.1, x, y - s * 0.2, x + s * 0.5, y + s * 0.1);
  for (const d of [-1, 1]) {
    b.blob(hue, x + d * s * 0.1, y + s * 0.5, x + d * s * 0.2, y, x + d * s * 0.46, y, x + d * s * 0.56, y + s * 0.4, x + d * s * 0.66, y + s * 0.6, x + d * s * 0.62, y + s * 1.5, x + d * s * 0.62, y + s * 1.5, x + d * s * 0.04, y + s * 1.5, x + d * s * 0.04, y + s * 1.5);
    b.rect(x + d * s * 0.33 - s * 0.24, y + s * 0.68, s * 0.48, s * 0.12, '#e8eeda');
    b.rect(x + d * s * 0.33 - s * 0.24, y + s * 1.1, s * 0.48, s * 0.07, '#1c2226');
  }
  b.rect(x - s * 0.08, y + s * 1.08, s * 0.16, s * 0.11, '#1c2226');
}
const CLUB = ['#e2482e', '#f2b52e', '#1f8f96', '#f6eedc', '#2a559a', '#ea7a9a', '#5aa04c', '#7a4aa0'];

function oarShop(b: Brush, v: number): void {
  b.room({ wall: 'plank', back: ['#2f6f78', '#d8b684', '#e6e0cc'][v], side: ['#215058', '#a88a5e', '#b4b09c'][v], floor: '#a87a4a', ceil: '#5b4a38' });
  if (v === 0) {
    // The club's sunburst: every member paints their own.
    for (let i = 0; i < 11; i++) b.turn(220, 218, -1.3 + i * 0.26, 1, () => paddle(b, 172 - (i % 2) * 10, 23, CLUB[(i * 3) % 8], CLUB[(i * 3 + 3) % 8], i % 5));
    b.disc(220, 212, 35, '#f6eedc');
    b.disc(220, 212, 31, '#1b3a4a');
    b.disc(220, 204, 11, '#f2b52e');
    b.rect(192, 206, 56, 8, '#1b3a4a');
    for (let i = 0; i < 3; i++) b.ripple('#f6eedc', 2, 196 + i * 4, 244 - i * 4, 214 + i * 7, 2.4, 3);
    b.light(220, 120, 250, '255,232,190', 1);
    for (const x of [70, 340]) {
      b.line('#5b3d26', 6, x, 266, x + 14, 304);
      b.line('#5b3d26', 6, x + 28, 266, x + 14, 304);
      b.line('#1c2226', 3, x - 3, 264, x + 14, 276, x + 31, 264);
    }
    kayak(b, 220, 262, 404, '#e2482e', '#f6eedc');
    for (const [i, x] of [38, 402].entries()) jacket(b, x, 118, 36, ['#f2b52e', '#ea7a3a'][i]);
    b.pendant(100, 40, 60, 15, '#f2b52e');
    b.pendant(340, 40, 60, 15, '#f2b52e');
  } else if (v === 1) {
    // The rack.
    for (const x of [58, 372]) b.solid(x, 48, 120, x + 10, FLOOR, 134, '#33434a');
    for (let j = 0; j < 5; j++) {
      const y = 82 + j * 42;
      for (const x of [58, 372]) {
        b.solid(x - 6, y + 14, 70, x + 14, y + 20, 134, '#33434a');
        b.on(x + 4, y + 13, 70, () => b.rect(-11, 0, 22, 4, '#8a5a3a'));
      }
      const k = [3, 1, 2, 5, 4][j];
      if (j) kayak(b, 220 + (j % 2 ? 7 : -7), y + 3, 386, CLUB[k], CLUB[[4, 0, 1, 3, 1][j]]);
      else {
        // Over them, the old cedar canoe.
        const canoe = [22, 56, 22, 56, 60, 78, 220, 82, 380, 78, 418, 56, 418, 56, 408, 92, 360, 102, 220, 104, 80, 102, 32, 92];
        b.blob('#b4622a', ...canoe);
        b.within(canoe, () => {
          for (let i = 0; i < 6; i++) b.bend(i % 2 ? '#cf8238' : '#8a4a20', 1.2, 20, 62 + i * 7, 220, 82 + i * 4.4, 420, 62 + i * 7);
          b.fade(20, 56, 400, 50, 'rgba(255,240,200,0.24)', 'rgba(30,8,0,0.4)');
        });
        b.bend('#f0c684', 3, 22, 56, 60, 78, 220, 82, 380, 78, 418, 56);
      }
    }
    for (let i = 0; i < 6; i++) b.turn(24 + (i % 3) * 10 + (i > 2 ? 372 : 0), 302, (i % 3) * 0.03 - 0.03, 1, () => paddle(b, 196 - (i % 3) * 14, 19, CLUB[(i * 3 + 1) % 8], CLUB[(i * 5 + 3) % 8], i % 5));
    b.solid(150, 284, 14, 290, FLOOR, 60, '#7c5432');
    for (let i = 0; i < 4; i++) {
      const x = 168 + i * 34;
      b.blob(CLUB[(i * 2) % 8], x - 13, 284, x - 13, 268, x, 262, x + 13, 268, x + 13, 284);
      for (const d of [-5, 0, 5]) b.oval(x + d, 270, 1.4, 4, '#17191c');
    }
    for (const x of [110, 220, 330]) b.pendant(x, 38, 50, 16, '#1f8f96');
  } else {
    // Regatta week: the eight's oars, the cups, the flags, a shell slung under the joists.
    for (const [x0, y0, x1] of [[0, 62, 220], [220, 62, 440]]) {
      b.bend('#f6eedc', 1, x0, y0 - 12, (x0 + x1) / 2, y0 + 20, x1, y0 - 12);
      for (let i = 0; i < 9; i++) {
        const q = (i + 0.5) / 9;
        const [x, y] = [x0 + (x1 - x0) * q, y0 - 12 + 64 * q * (1 - q)];
        b.poly(CLUB[(i * 3 + (x0 ? 1 : 0)) % 8], x - 8, y, x + 8, y, x, y + 18);
      }
    }
    for (const x of [92, 336]) {
      b.line('#22282a', 2, x - 8, 0, x - 10, 34);
      b.line('#22282a', 2, x + 8, 0, x + 10, 34);
    }
    b.blob('#f6eedc', 6, 32, 6, 32, 110, 26, 330, 26, 434, 32, 434, 32, 330, 43, 110, 43);
    b.blob('#2a559a', 6, 32, 6, 32, 110, 34, 330, 34, 434, 32, 434, 32, 330, 43, 110, 43);
    for (let i = 0; i < 8; i++) {
      const x = 92 + i * 36.5;
      b.rect(x - 6, 214, 12, 4, '#6d4a2c');
      b.turn(x, 256, 0, 1, () => paddle(b, 170, 22, CLUB[i], CLUB[(i + 3) % 8], (i * 2) % 5));
    }
    b.solid(80, 232, 70, 366, FLOOR, 150, '#7c5432');
    for (const [i, [x, h]] of ([[112, 36], [152, 26], [286, 28], [330, 40]] as const).entries()) {
      const metal = i % 2 ? '#c9ced0' : '#e2ae3e';
      for (const s of [-1, 1]) b.ring(x + s * h * 0.34, 234 - h * 0.7, h * 0.17, 2, metal);
      b.turned(x, 238, h, [[0, 0.36], [0.4, 0.34], [0.56, 0.08], [0.78, 0.07], [0.86, 0.26], [1, 0.3]], metal);
      b.rect(x - h * 0.34, 236, h * 0.68, 5, '#22181a');
    }
    b.maker(220, 236, 23, { coat: '#1f8f96', skin: '#8a583c', hair: '#17110f', legs: '#26344e', hands: [196, 172, 246, 214], hat: '#f6eedc', look: 0.4 });
    b.rect(202, 205, 36, 5, '#f6eedc');
    b.turn(196, 306, 0, 1, () => paddle(b, 226, 24, '#e2482e', '#f6eedc', 1));
    b.line('#8a583c', 6, 191, 172, 201, 172);
    for (const [i, x] of [34, 404].entries()) {
      jacket(b, x, 112, 34, ['#e2482e', '#5aa04c'][i]);
      jacket(b, x, 186, 34, ['#f2b52e', '#2a559a'][i]);
    }
    for (const x of [140, 306]) b.pendant(x, 52, 60, 14, '#e2482e');
    b.light(220, 170, 190, '255,232,200', 0.5);
  }
}

// ---------------------------------------------------------------------------
// The sheet

/** Each trade's three windows; what is left of its room's colours when its lamps do not reach; and its glazing bars. */
interface Trade {
  paint: (b: Brush, variant: number) => void;
  dark: string;
  bars: readonly number[];
  transom: number;
}
const trade = (paint: Trade['paint'], dark: string, bars: readonly number[], transom: number): Trade => ({ paint, dark, bars, transom });
/** In WORKSHOPS' order (world/country/inlet.ts). */
const SHOPS: readonly Trade[] = [
  trade(kilnShop, '#6b5650', [147, 293], 45),
  trade(glassShop, '#4a5a6c', [220], 24),
  trade(printShop, '#6e665c', [110, 330], 38),
  trade(clayShop, '#6a6a60', [147, 293], 34),
  trade(nightShop, '#544a70', [110, 330], 28),
  trade(hullShop, '#6c5e50', [147, 293], 36),
  trade(sailShop, '#6c6a68', [110, 330], 28),
  trade(marineShop, '#56626a', [147, 293], 46),
  trade(oarShop, '#68645a', [110, 330], 28),
];

const place = (i: number): Pt => [(i % COLS) * CELL.w, Math.floor(i / COLS) * CELL.h];

/** Paints in window `i`'s centimetres on a canvas `scale` times the sheet's size. */
function inWindow(c: CanvasRenderingContext2D, scale: number, i: number, draw: () => void): void {
  const [x, y] = place(i);
  c.save();
  c.scale(scale, scale);
  c.translate(x + PAD, y + PAD);
  c.scale((CELL.w - PAD * 2) / W, (CELL.h - PAD * 2) / H);
  c.beginPath();
  c.rect(0, 0, W, H);
  c.clip();
  draw();
  c.restore();
}

/** The steel round the panes and between them: thin, and clear of the middle but for the small panes over the transom. */
function glaze(c: CanvasRenderingContext2D, { bars, transom }: Trade, lit: boolean): void {
  if (!lit) {
    // The sky in the glass, thin enough to see the work through.
    const g = c.createLinearGradient(0, 0, 60, H);
    g.addColorStop(0, 'rgba(202,226,238,0.2)');
    g.addColorStop(0.45, 'rgba(202,226,238,0.05)');
    g.addColorStop(1, 'rgba(202,226,238,0)');
    c.fillStyle = g;
    c.fillRect(0, 0, W, H);
    for (const [x, w, a] of [[74, 40, 0.07], [126, 9, 0.08], [330, 58, 0.05]]) {
      c.fillStyle = `rgba(255,255,255,${a})`;
      c.beginPath();
      c.moveTo(x, 0);
      c.lineTo(x + w, 0);
      c.lineTo(x + w - 92, H);
      c.lineTo(x - 92, H);
      c.fill();
    }
  }
  const bar = (x: number, y: number, w: number, h: number): void => {
    c.fillStyle = lit ? '#000' : FRAME;
    c.fillRect(x, y, w, h);
    if (lit) return;
    c.fillStyle = 'rgba(196,214,218,0.36)';
    if (w > h) c.fillRect(x, y, w, 0.7);
    else c.fillRect(x, y, 0.7, h);
  };
  for (const x of bars) bar(x - 1.2, 0, 2.4, bars.length === 1 ? transom : H);
  // The small panes along the top.
  for (let x = W / 6; x < W - 1; x += W / 6) if (!bars.some((q) => Math.abs(q - x) < 12)) bar(x - 0.8, 0, 1.6, transom);
  bar(0, transom - 1.4, W, 2.8);
  bar(0, 0, W, 4);
  bar(0, H - 5, W, 5);
  bar(0, 0, 4, H);
  bar(W - 4, 0, 4, H);
}

/** Window `variant` (0 to 2, and round again) of workshop `id` (0 to 8): its corners from the bottom left, anticlockwise. */
function panel(id: number, variant: number): number[] {
  const [x, y] = place(id * VARIANTS + (((variant % VARIANTS) + VARIANTS) % VARIANTS));
  const [u0, u1] = [(x + PAD) / SHEET.w, (x + CELL.w - PAD) / SHEET.w];
  const [v0, v1] = [1 - (y + CELL.h - PAD) / SHEET.h, 1 - (y + PAD) / SHEET.h];
  return [u0, v0, u1, v0, u1, v1, u0, v1];
}

/**
 * Paints the windows and what is seen of them after dark, both at half size for a software renderer. The glow is made of the
 * picture itself, scaled down and multiplied by the light its lamps throw, so the two cannot come apart; its frames are black.
 */
export function workshopSheet(software: boolean): { map: THREE.Texture; glow: THREE.CanvasTexture; panel: (id: number, variant: number) => number[] } {
  const k = software ? 0.5 : 1;
  const dim = k / GLOW_SHRINK;
  const [sheet, c] = canvas(SHEET.w * k, SHEET.h * k);
  const [night, n] = canvas(SHEET.w * dim, SHEET.h * dim);
  const [mask, m] = canvas(night.width, night.height);
  c.fillStyle = FRAME;
  c.fillRect(0, 0, sheet.width, sheet.height);
  m.fillStyle = '#000';
  m.fillRect(0, 0, mask.width, mask.height);

  const brushes = Array.from({ length: TRADES * VARIANTS }, (_, i) => new Brush(c, new Rng(6200 + i)));
  brushes.forEach((b, i) => {
    const shop = SHOPS[Math.floor(i / VARIANTS)];
    inWindow(c, k, i, () => shop.paint(b, i % VARIANTS));
    inWindow(m, dim, i, () => {
      m.fillStyle = shop.dark;
      m.fillRect(0, 0, W, H);
      for (const l of b.lights) shine(m, l);
    });
  });

  n.drawImage(sheet, 0, 0, night.width, night.height);
  n.globalCompositeOperation = 'multiply';
  n.drawImage(mask, 0, 0);
  n.globalCompositeOperation = 'source-over';
  brushes.forEach((b, i) => {
    const shop = SHOPS[Math.floor(i / VARIANTS)];
    inWindow(n, dim, i, () => {
      for (const f of b.fires) shine(n, { ...f, a: f.a * 0.6 });
      glaze(n, shop, true);
    });
    inWindow(c, k, i, () => glaze(c, shop, false));
  });
  // Only the two textures need keep their pixels.
  mask.width = mask.height = 0;
  return { map: software ? toTexture(sheet, true, false) : bakedSheet(sheet), glow: toTexture(night, true, false), panel };
}
