// The meadow's sheet (meadow.ts): the scan's clumps, green in the first row and dry in the second, and under them two rows of what
// else grows in a field, drawn once at start: broad-leaved weeds, then flowers and seed heads over a scanned clump.

import * as THREE from 'three';
import { Rng } from '../../core/rng';
import { canvas } from '../textures/misc';

/** The sheet's columns, and its rows: green clumps, dry clumps, weeds, flowers. */
export const COLUMNS = 5;
export const ROWS = 4;
/** What stands in each column of the last two rows. */
export const WEEDS = ['dock', 'plantain', 'nettle', 'thistle', 'clover'] as const;
export const FLOWERS = ['oats', 'yarrow', 'buttercup', 'poppy', 'mustard'] as const;
const S = 256;

type Ctx = CanvasRenderingContext2D;

/** A leaf from (x, y) at angle `a` from upright, `l` px long and `w` wide, with a pale rib. */
function blade(ctx: Ctx, x: number, y: number, a: number, l: number, w: number, tone: string, rib: string): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(a);
  ctx.fillStyle = tone;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.bezierCurveTo(-w, -l * 0.3, -w * 0.8, -l * 0.75, 0, -l);
  ctx.bezierCurveTo(w * 0.8, -l * 0.75, w, -l * 0.3, 0, 0);
  ctx.fill();
  // One half in its own shade.
  ctx.fillStyle = 'rgba(0,0,0,0.16)';
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.bezierCurveTo(w, -l * 0.3, w * 0.8, -l * 0.75, 0, -l);
  ctx.fill();
  ctx.strokeStyle = rib;
  ctx.lineWidth = Math.max(1, w * 0.12);
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(0, -l * 0.94);
  ctx.stroke();
  ctx.restore();
}

function stem(ctx: Ctx, x0: number, y0: number, x1: number, y1: number, w: number, tone: string): void {
  ctx.strokeStyle = tone;
  ctx.lineWidth = w;
  ctx.beginPath();
  ctx.moveTo(x0, y0);
  ctx.quadraticCurveTo(x0 + (x1 - x0) * 0.25, (y0 + y1) / 2, x1, y1);
  ctx.stroke();
}

const green = (rng: Rng, dark = 0) => `rgb(${rng.int(52, 84) - dark},${rng.int(82, 112) - dark},${rng.int(30, 48) - dark * 0.5})`;

function weed(ctx: Ctx, kind: (typeof WEEDS)[number], rng: Rng): void {
  const rib = 'rgba(175,185,120,0.55)';
  if (kind === 'dock' || kind === 'plantain') {
    const wide = kind === 'dock' ? 17 : 11;
    for (let k = 0; k < 15; k++) blade(ctx, S / 2 + rng.range(-10, 10), S, rng.range(-1.35, 1.35), rng.range(70, 125), wide * rng.range(0.7, 1.1), green(rng, k < 7 ? 22 : 0), rib);
    for (let k = 0; k < 3; k++) {
      const [x, y] = [S / 2 + rng.range(-46, 46), rng.range(28, 90)];
      stem(ctx, S / 2 + rng.range(-8, 8), S, x, y, 3, '#7a6a3c');
      // Rust-brown seed down the upper half.
      for (let q = 0; q < 46; q++) {
        ctx.fillStyle = kind === 'dock' ? ['#4e3423', '#61422c', '#43301f'][q % 3]! : ['#6e6440', '#857a52', '#5a5236'][q % 3]!;
        ctx.beginPath();
        ctx.ellipse(x + rng.range(-5, 5), y + rng.range(0, kind === 'dock' ? 72 : 30), 3.2, 2.6, 0, 0, 6.29);
        ctx.fill();
      }
    }
    return;
  }
  if (kind === 'clover') {
    for (let k = 0; k < 60; k++) {
      const [x, y] = [S / 2 + rng.range(-112, 112), S - rng.range(4, 62)];
      stem(ctx, x + rng.range(-8, 8), S, x, y, 1.6, '#5d7038');
      const tone = green(rng, k < 26 ? 18 : -6);
      for (const a of [-2.1, 0, 2.1]) blade(ctx, x, y, a + rng.range(-0.3, 0.3), 12, 8, tone, 'rgba(190,205,160,0.5)');
      if (k % 9 === 0) for (let q = 0; q < 16; q++) {
        ctx.fillStyle = ['#d9c7d2', '#c99bb8', '#e6dce0'][q % 3]!;
        ctx.beginPath();
        ctx.arc(x + rng.range(-6, 6), y - 9 + rng.range(-5, 5), 2.3, 0, 6.29);
        ctx.fill();
      }
    }
    return;
  }
  // Tall and leafy: nettles in a clump, a thistle by itself.
  const n = kind === 'nettle' ? 8 : 3;
  for (let k = 0; k < n; k++) {
    const [x0, x1, top] = [S / 2 + rng.range(-54, 54) * (n / 8), S / 2 + rng.range(-84, 84) * (n / 8), rng.range(24, 110)];
    stem(ctx, x0, S, x1, top, 3.4, '#5c6a38');
    const pairs = Math.round((S - top) / 19);
    for (let q = 0; q < pairs; q++) {
      const t = q / pairs;
      const x = x0 + (x1 - x0) * (0.25 * 2 * t * (1 - t) + t * t);
      const y = S + (top - S) * t;
      const l = (kind === 'nettle' ? 31 : 40) * (1 - 0.55 * t);
      for (const side of [-1, 1]) blade(ctx, x, y, side * rng.range(1.0, 1.5), l * rng.range(0.8, 1.15), l * (kind === 'nettle' ? 0.27 : 0.16), kind === 'nettle' ? green(rng, 10) : `rgb(${rng.int(84, 108)},${rng.int(104, 124)},${rng.int(74, 88)})`, rib);
    }
    if (kind === 'thistle') {
      ctx.fillStyle = '#5a6a44';
      ctx.beginPath();
      ctx.ellipse(x1, top, 8, 10, 0, 0, 6.29);
      ctx.fill();
      for (let q = 0; q < 22; q++) stem(ctx, x1, top - 6, x1 + rng.range(-13, 13), top - rng.range(14, 22), 1.6, ['#8a4a92', '#a765ae', '#74397c'][q % 3]!);
    }
  }
}

function flower(ctx: Ctx, kind: (typeof FLOWERS)[number], rng: Rng): void {
  const many = kind === 'oats' ? 26 : 17;
  for (let k = 0; k < many; k++) {
    const [x, y] = [S / 2 + rng.range(-104, 104), rng.range(18, 130)];
    stem(ctx, S / 2 + (x - S / 2) * 0.55 + rng.range(-10, 10), S, x, y, kind === 'oats' ? 1.5 : 2, kind === 'oats' ? '#a8955c' : '#68763e');
    if (kind === 'oats') {
      // Nodding spikelets down the top of each stem.
      for (let q = 0; q < 13; q++) blade(ctx, x + rng.range(-3, 3), y + q * 4.4, (q % 2 ? 1 : -1) * rng.range(1.9, 2.7), 12, 2.6, ['#a3925f', '#8f7d4c', '#b3a375'][q % 3]!, 'rgba(255,240,200,0.3)');
    } else if (kind === 'yarrow') {
      for (let q = 0; q < 34; q++) {
        ctx.fillStyle = ['#cbc6b6', '#b3ac98', '#dad6ca'][q % 3]!;
        ctx.beginPath();
        ctx.ellipse(x + rng.range(-16, 16), y + rng.range(-4, 4), 2.5, 1.9, 0, 0, 6.29);
        ctx.fill();
      }
    } else if (kind === 'mustard') {
      for (let q = 0; q < 24; q++) {
        ctx.fillStyle = ['#bda022', '#a58914', '#ccb443'][q % 3]!;
        ctx.beginPath();
        ctx.arc(x + rng.range(-9, 9) * (0.4 + q / 24), y + q * 1.5, 2.3, 0, 6.29);
        ctx.fill();
      }
    } else {
      const tones = kind === 'poppy' ? ['#b4501f', '#c46a30', '#933c14'] : ['#c2a21a', '#d0b63c', '#a5820f'];
      const r = (kind === 'poppy' ? 6.4 : 4.4) * rng.range(0.7, 1.15);
      for (let q = 0; q < 5; q++) {
        const a = (q / 5) * 6.283;
        ctx.fillStyle = tones[q % 3]!;
        ctx.beginPath();
        ctx.ellipse(x + Math.cos(a) * r * 0.6, y + Math.sin(a) * r * 0.42, r * 0.62, r * 0.45, a, 0, 6.29);
        ctx.fill();
      }
      ctx.fillStyle = kind === 'poppy' ? '#4a2410' : '#7d6410';
      ctx.beginPath();
      ctx.arc(x, y, r * 0.24, 0, 6.29);
      ctx.fill();
    }
  }
}

/** Draws the sheet over the scan's (`clumps`, upright: COLUMNS by 2 cells). */
export function meadowSheet(clumps: CanvasImageSource & { width: number; height: number }): THREE.DataTexture {
  const [c, ctx] = canvas(S * COLUMNS, S * ROWS);
  ctx.clearRect(0, 0, c.width, c.height);
  ctx.drawImage(clumps, 0, 0, S * COLUMNS, S * 2);
  const cell = clumps.height / 2;
  const rng = new Rng(6107);
  const into = (i: number, j: number, draw: () => void) => {
    ctx.save();
    ctx.translate(i * S, j * S);
    ctx.beginPath();
    ctx.rect(2, 0, S - 4, S);
    ctx.clip();
    draw();
    ctx.restore();
  };
  WEEDS.forEach((k, i) => into(i, 2, () => weed(ctx, k, rng)));
  FLOWERS.forEach((k, i) => into(i, 3, () => {
    ctx.drawImage(clumps, (i % 5) * cell, k === 'oats' ? cell : 0, cell, cell, 0, 0, S, S);
    flower(ctx, k, rng);
  }));
  const data = new Uint8Array(ctx.getImageData(0, 0, c.width, c.height).data);
  // What is clear takes its cell's mean colour, or the small mips would have a black rim.
  for (let j = 0; j < ROWS; j++) for (let i = 0; i < COLUMNS; i++) {
    const sum = [0, 0, 0, 0];
    const each = (f: (k: number) => void) => {
      for (let y = j * S; y < (j + 1) * S; y++) for (let x = i * S; x < (i + 1) * S; x++) f((y * c.width + x) * 4);
    };
    each((k) => {
      if (data[k + 3]! < 128) return;
      for (let q = 0; q < 3; q++) sum[q]! += data[k + q]!;
      sum[3]!++;
    });
    if (sum[3]) each((k) => {
      if (data[k + 3]! < 40) for (let q = 0; q < 3; q++) data[k + q] = sum[q]! / sum[3]!;
    });
  }
  const t = new THREE.DataTexture(data, c.width, c.height, THREE.RGBAFormat);
  t.colorSpace = THREE.SRGBColorSpace;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 4;
  t.needsUpdate = true;
  return t;
}
