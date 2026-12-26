// Shared paper relief and radar bands for the western mountain surveys.
import { lerp, smoothstep } from '../core/math';
import { Rng } from '../core/rng';
import { WATER_Y } from '../world/constants';
import type { Rect } from '../world/layout';
import { offsetLine } from '../world/outline';
import type { Ctx } from './cityMap';

type Ground = (x: number, z: number) => number;
type Snow = (depth: number, up: number, grit: number) => number;
const drifts: Snow = (depth, up) => smoothstep(0.36, 0.74, depth) * smoothstep(0.45, 0.86, up);

interface Mainland {
  edge: ArrayLike<number>[];
  land: string;
}

function outline(ctx: Ctx, loops: ArrayLike<number>[]): void {
  ctx.beginPath();
  for (const loop of loops) {
    ctx.moveTo(loop[0]!, loop[1]!);
    for (let i = 2; i < loop.length; i += 2) ctx.lineTo(loop[i]!, loop[i + 1]!);
    ctx.closePath();
  }
}

// Two metres per sample, same as the terrain. Use a central difference for the local
// slope and a wider one for the light across a whole shoulder. The light comes from NW.
function survey(bounds: Rect, step: number, ground: Ground, coast: Float64Array[], snow: Snow) {
  const { minX, minZ, maxX, maxZ } = bounds;
  const sheet = document.createElement('canvas');
  const w = sheet.width = (maxX - minX) / step;
  const h = sheet.height = (maxZ - minZ) / step;
  const ctx = sheet.getContext('2d')!;
  const wash = ctx.createImageData(w, h);
  const stride = w + 8;
  const a = new Float32Array(stride * (h + 8));
  for (let j = -4; j < h + 4; j++) for (let i = -4; i < w + 4; i++) {
    a[(j + 4) * stride + i + 4] = ground(minX + (i + 0.5) * step, minZ + (j + 0.5) * step);
  }
  const rng = new Rng(931);
  const strokes: number[] = [];
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const p = (j + 4) * stride + i + 4;
    const y = a[p]!;
    if (y < WATER_Y) continue;
    const dx = (a[p + 1]! - a[p - 1]!) / (2 * step);
    const dz = (a[p + stride]! - a[p - stride]!) / (2 * step);
    const slope = Math.sqrt(dx * dx + dz * dz);
    const up = 1 / Math.sqrt(1 + slope * slope);
    const broad = (a[p + 4]! - a[p - 4]! + a[p + stride * 4]! - a[p - stride * 4]!) / (8 * step);
    const light = (dx + dz) * up * 0.45 + 0.42 * broad / Math.sqrt(1 + broad * broad);
    const grit = rng.next() - 0.5;
    const stone = 1 - smoothstep(0.63, 0.94, up) * (1 - smoothstep(83, 134, y));
    // As on the mountain, upward and north-facing shelves hold snow longest.
    const depth = (y - 117) * 0.037 + (up - 0.9) * 1.65 + dz * up * 0.52 + 0.36 + grit * 0.3;
    const frost = snow(depth, up, grit);
    const q = (j * w + i) * 4;
    const contrast = 59 * light + 14 * grit;
    wash.data[q] = lerp(lerp(154, 173, stone), 238, frost) + contrast;
    wash.data[q + 1] = lerp(lerp(184, 168, stone), 243, frost) + 0.85 * contrast;
    wash.data[q + 2] = lerp(lerp(136, 157, stone), 241, frost) + 0.65 * contrast - 7 * light;
    wash.data[q + 3] = 255 * smoothstep(WATER_Y, 6, y);
    if (slope < 0.44 || y < 8 || rng.next() > 0.13) continue;
    // Short tapered hachures follow the fall line. Steeper cuts get the boldest ink.
    const x = minX + (i + rng.next()) * step;
    const z = minZ + (j + rng.next()) * step;
    const run = rng.range(2.4, 8.8) / slope;
    const width = Math.min(0.4, 0.12 + slope * 0.13) / slope;
    strokes.push(x - dz * width, z + dx * width, x - dx * run, z - dz * run, x + dz * width, z - dx * width);
  }
  ctx.putImageData(wash, 0, 0);
  const breakers = coast.map(p => offsetLine(p, -3.1, true));
  return { sheet, strokes, breakers };
}

/** The radar just needs contour bands. Defer the illustrated sheet to the first paper view. */
export function mountainRelief(bounds: Rect, step: number, ground: Ground, contours: (radar: boolean) => Float64Array[][], snow: Snow = drifts) {
  let relief: ReturnType<typeof survey> | undefined;
  const { minX, minZ, maxX, maxZ } = bounds;
  return (ctx: Ctx, k: number, radar: boolean, mainland?: Mainland): void => {
    ctx.save();
    const levels = contours(radar);
    const coast = levels[0]!;
    const art = radar ? null : (relief ??= survey(bounds, step, ground, coast, snow));
    const base = mainland?.land ?? (radar ? '#1c403d' : '#d8c394');
    outline(ctx, coast);
    ctx.fillStyle = base;
    ctx.fill('evenodd');
    ctx.save();
    if (mainland) {
      // Where two surveys meet, cover the old beach (up to 26 m of sand).
      // Only the seaward parts of the outline get breakers and a tide line.
      ctx.save();
      outline(ctx, mainland.edge);
      ctx.clip('evenodd');
      outline(ctx, coast);
      ctx.strokeStyle = base;
      ctx.lineWidth = 52;
      ctx.stroke();
      ctx.restore();
      outline(ctx, mainland.edge);
      ctx.rect(minX - 28, minZ - 28, maxX - minX + 56, maxZ - minZ + 56);
      ctx.clip('evenodd');
      outline(ctx, coast);
    }
    ctx.strokeStyle = radar ? '#457e8a' : '#daf5e5';
    ctx.lineWidth = Math.min(4.6, 3.4 / k);
    ctx.stroke();
    if (art) {
      ctx.lineWidth = Math.min(1.4, 0.95 / k);
      ctx.strokeStyle = '#536b6f';
      ctx.stroke();
      if (k > 0.6) {
        outline(ctx, art.breakers);
        ctx.setLineDash([11, 5, 3, 17, 22, 7]);
        ctx.lineWidth = Math.min(1.6, 1.32 / k);
        ctx.strokeStyle = '#e1fbf491';
        ctx.stroke();
        ctx.setLineDash([]);
      }
    }
    ctx.restore();
    if (art) {
      const { sheet, strokes } = art;
      ctx.save();
      outline(ctx, coast);
      ctx.clip('evenodd');
      ctx.drawImage(sheet, minX, minZ, maxX - minX, maxZ - minZ);
      if (k > 0.66) {
        ctx.beginPath();
        for (let i = 0; i < strokes.length; i += 6) {
          ctx.moveTo(strokes[i]!, strokes[i + 1]!);
          ctx.lineTo(strokes[i + 2]!, strokes[i + 3]!);
          ctx.lineTo(strokes[i + 4]!, strokes[i + 5]!);
        }
        ctx.fillStyle = '#463c364f';
        ctx.fill();
      }
      ctx.restore();
    }
    for (let i = 1; i < levels.length; i++) {
      const index = i % 2 === 0;
      if (!index && (radar || k < 0.55)) continue;
      outline(ctx, levels[i]!);
      if (radar) {
        ctx.fillStyle = i >= 6 ? '#aac2d32e' : '#567f8729';
        ctx.fill('evenodd');
      }
      ctx.strokeStyle = radar ? '#577f80' : index ? '#654e40a1' : '#6e5d4673';
      ctx.lineWidth = Math.min(1.35, (index ? 0.91 : 0.65) / k);
      ctx.stroke();
    }
    ctx.restore();
  };
}

export function summitMark(ctx: Ctx, k: number, radar: boolean, point: { x: number; z: number }): void {
  const r = Math.max(5, 5 / k);
  ctx.beginPath();
  ctx.moveTo(point.x, point.z - r);
  ctx.lineTo(point.x + r, point.z + r * 0.7);
  ctx.lineTo(point.x - r, point.z + r * 0.7);
  ctx.closePath();
  ctx.fillStyle = radar ? '#ccd5d1' : '#453a32';
  ctx.fill();
  ctx.strokeStyle = radar ? '#1d3b41' : '#fffbed';
  ctx.lineWidth = Math.min(2, 1.2 / k);
  ctx.stroke();
}
