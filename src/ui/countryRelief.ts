// Extra inks for the western part of the paper map. Geometry stays in metres,
// even for the small, reusable slope tints. No full-size world texture.
import { Rng } from '../core/rng';
import { ShoreField } from '../world/country/coast';
import { passRocks, type PassRock } from '../world/country/hills';
import { INLET_BOX } from '../world/country/inlet';
import { bankEdge, RAVEN_BOX, ravenContours, ravenGround } from '../world/country/raven';
import type { CityLayout, Rect } from '../world/layout';
import { TURBINE_HUB, TURBINE_ROTOR } from '../world/offshore';
import { traceField } from '../world/outline';
import { riseAt } from '../world/terrain';
import type { Ctx } from './cityMap';

function outlines(ctx: Ctx, loops: Float64Array[]): void {
  ctx.beginPath();
  for (const p of loops) {
    ctx.moveTo(p[0]!, p[1]!);
    for (let i = 2; i < p.length; i += 2) ctx.lineTo(p[i]!, p[i + 1]!);
    ctx.closePath();
  }
}

interface Banks {
  edge: Float64Array[];
  turf: Float64Array[];
}

const shores = new WeakMap<CityLayout, Banks>();

/** Follow the playable tide line, including the five marsh islets. The other
 * boundary is where the grass starts, up to 26 m inland on a sandy beach. */
export function countyBanks(layout: CityLayout): Banks {
  let banks = shores.get(layout);
  if (!banks) {
    const { shore, bounds: b } = layout.country;
    const sample = (f: (x: number, z: number) => number) => traceField(f, b.minX, b.minZ, b.maxX, b.maxZ, 5);
    banks = {
      edge: sample((x, z) => ShoreField.waterline(shore!.sandy(x, z)) - shore!.at(x, z)),
      turf: sample((x, z) => -shore!.sand(x, z)),
    };
    shores.set(layout, banks);
  }
  return banks;
}

let head: Banks | undefined;
export function ravenBanks(): Banks {
  const b = RAVEN_BOX;
  return head ??= {
    edge: ravenContours()[0]!,
    turf: traceField(bankEdge, b.minX, b.minZ, b.maxX, b.maxZ + 4, 3),
  };
}

// A small repeatable grain at ground scale. The four translucent washes keep
// empty pasture and shore from reading like solid swatches when zoomed in.
let paper: HTMLCanvasElement | undefined;
function mottling(): HTMLCanvasElement {
  const tile = document.createElement('canvas');
  const size = 512;
  tile.width = tile.height = size;
  const ink = tile.getContext('2d')!;
  const rng = new Rng(626);
  const source = document.createElement('canvas');
  for (const n of [8, 24, 96, size]) {
    source.width = source.height = n + 1;
    const c = source.getContext('2d')!;
    const image = c.createImageData(n + 1, n + 1);
    const rgba = new Uint32Array(image.data.buffer);
    for (let z = 0; z <= n; z++) for (let x = 0; x <= n; x++) {
      const i = z * (n + 1) + x;
      if (x === n || z === n) rgba[i] = rgba[(z % n) * (n + 1) + x % n]!;
      else {
        const warm = rng.next();
        const j = i * 4;
        image.data[j] = warm < 0.5 ? 67 : 255;
        image.data[j + 1] = warm < 0.5 ? 100 : 244;
        image.data[j + 2] = warm < 0.5 ? 59 : 172;
        image.data[j + 3] = Math.abs(warm - 0.5) * (n < 32 ? 44 : 23);
      }
    }
    c.putImageData(image, 0, 0);
    ink.drawImage(source, 0.5, 0.5, n, n, 0, 0, size, size);
  }
  return tile;
}

export function paintBanks(ctx: Ctx, banks: Banks, land: string, k: number): void {
  ctx.save();
  outlines(ctx, banks.edge);
  ctx.fillStyle = '#ecd39a';
  ctx.fill();
  ctx.strokeStyle = '#d0eee0a8';
  ctx.lineWidth = Math.min(4, 2.4 / k);
  ctx.stroke();
  ctx.strokeStyle = '#536f6dcc';
  ctx.lineWidth = Math.min(1.6, 0.92 / k);
  ctx.stroke();
  ctx.clip();
  ctx.strokeStyle = '#a7825166';
  ctx.lineWidth = 7;
  ctx.stroke();
  outlines(ctx, banks.turf);
  ctx.strokeStyle = '#9379414d';
  ctx.lineWidth = 4;
  ctx.stroke();
  ctx.fillStyle = land;
  ctx.fill();
  ctx.fillStyle = ctx.createPattern(paper ??= mottling(), 'repeat')!;
  ctx.fill();
  ctx.restore();
}

// Wash light from the NW across the slopes. The textured paper is most visible
// on steep ground. A single two-metre sample grid supplies both derivatives.
interface Hill {
  tint: HTMLCanvasElement;
  bounds: Rect;
  levels: Float64Array[][];
  hachures: number[];
}

const hills = new WeakMap<CityLayout, Hill[]>();
let bluff: Hill | undefined;
const STEP = 2;

function hill(bounds: Rect, height: (x: number, z: number) => number, levels: Float64Array[][]): Hill {
  const { minX, maxX, minZ, maxZ } = bounds;
  const w = Math.ceil((maxX - minX) / STEP);
  const h = Math.ceil((maxZ - minZ) / STEP);
  const stride = w + 2;
  const samples = new Float32Array(stride * (h + 2));
  for (let j = -1; j <= h; j++) for (let i = -1; i <= w; i++) {
    samples[(j + 1) * stride + i + 1] = height(minX + (i + 0.5) * STEP, minZ + (j + 0.5) * STEP);
  }

  const tint = document.createElement('canvas');
  tint.width = w;
  tint.height = h;
  const ctx = tint.getContext('2d')!;
  const image = ctx.createImageData(w, h);
  const hachures: number[] = [];
  const rng = new Rng(613);
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const q = (j + 1) * stride + i + 1;
    const y = samples[q]!;
    if (y <= 0) continue;
    const x = (samples[q + 1]! - samples[q - 1]!) / (2 * STEP);
    const z = (samples[q + stride]! - samples[q - stride]!) / (2 * STEP);
    const slope = Math.min(1, 3 * Math.hypot(x, z));
    const light = Math.max(-1, Math.min(1, (x + z) * 2.35));
    const sun = Math.max(0, light);
    const shade = Math.max(0, -light);
    const dry = Math.min(1, y / 23);
    const grain = rng.range(-9, 9);
    // Broken pen strokes across the steep contours, pointing downhill.
    if (slope > 0.52 && rng.next() < 0.052 * slope) {
      const a = minX + i * STEP + rng.next() * STEP;
      const b = minZ + j * STEP + rng.next() * STEP;
      const run = rng.range(15, 44) / Math.max(1, Math.hypot(x, z) * 3);
      hachures.push(a, b, a - x * run, b - z * run);
    }
    const p = 4 * (j * w + i);
    image.data[p] = 142 + dry * 73 + sun * 50 - shade * 105 + grain;
    image.data[p + 1] = 171 + dry * 25 + sun * 53 - shade * 68 + grain;
    image.data[p + 2] = 107 + dry * 36 + sun * 53 - shade * 20 + grain;
    image.data[p + 3] = 117 * slope + 110 * dry;
  }
  ctx.putImageData(image, 0, 0);
  return { tint, bounds, levels, hachures };
}

function drawHill(ctx: Ctx, { tint, bounds, levels, hachures }: Hill, k: number): void {
  ctx.drawImage(tint, bounds.minX, bounds.minZ, tint.width * STEP, tint.height * STEP);
  if (k > 0.56 && hachures.length) {
    ctx.beginPath();
    for (let i = 0; i < hachures.length; i += 4) {
      ctx.moveTo(hachures[i]!, hachures[i + 1]!);
      ctx.lineTo(hachures[i + 2]!, hachures[i + 3]!);
    }
    ctx.lineWidth = Math.min(1.2, 0.84 / k);
    ctx.strokeStyle = '#67563839';
    ctx.stroke();
  }
  for (let i = 0; i < levels.length; i++) {
    const index = i % 2 === 1;
    if (!index && k < 0.4) continue;
    outlines(ctx, levels[i]!);
    ctx.lineWidth = Math.min(index ? 1.9 : 1.25, (index ? 0.92 : 0.67) / k);
    ctx.strokeStyle = index ? '#70532b75' : '#71582c4c';
    ctx.stroke();
  }
}

export function countyRelief(ctx: Ctx, layout: CityLayout, k: number): void {
  let tints = hills.get(layout);
  if (!tints) {
    tints = layout.country.rises.map(r => {
      const { minX, maxX, minZ, maxZ } = r.bounds;
      const single = [r];
      const height = (x: number, z: number) => riseAt(single, x, z);
      const levels = [];
      // Vineyard trellises already trace this hill, in much finer steps.
      if (r.name !== 'Vineyard Rise') {
        for (let h = 4; h < r.height; h += 4) {
          levels.push(traceField((x, z) => height(x, z) - h, minX - 6, minZ - 6, maxX + 6, maxZ + 6, 6));
        }
      }
      return hill(r.bounds, height, levels);
    });
    hills.set(layout, tints);
  }
  for (const h of tints) drawHill(ctx, h, k);
}

export function ravenRelief(ctx: Ctx, k: number): void {
  bluff ??= hill(RAVEN_BOX, ravenGround, ravenContours().slice(1).map(loops => loops.filter(p => p.length > 30)));
  drawHill(ctx, bluff, k);
}

const rocks = new WeakMap<CityLayout, PassRock[]>();

/** Granite on the tide line and the exposed rock cut on either side of the pass. */
export function shorelineDetails(ctx: Ctx, layout: CityLayout, k: number, west: boolean): void {
  if (k < 0.37) return;
  const { country } = layout;
  let stones = rocks.get(layout);
  if (!stones) {
    stones = [...country.shoreThings.rocks, ...country.lakeland.boulders, ...passRocks(country)].filter(r => r.x < country.bounds.maxX);
    rocks.set(layout, stones);
  }
  for (const lit of [false, true]) {
    ctx.beginPath();
    for (const { x, z, size: r, variant } of stones) {
      if ((x < INLET_BOX.maxX) !== west || r * k < 0.79) continue;
      const s = (variant - 1) * 0.46 * r;
      ctx.moveTo(x - r, z + s);
      ctx.lineTo(x + s, z - r);
      ctx.lineTo(x + r, z - s);
      if (!lit) ctx.lineTo(x - s, z + r);
      ctx.closePath();
    }
    ctx.fillStyle = lit ? '#f2eacf96' : '#585449b8';
    ctx.fill();
  }
  if (west) return;
  ctx.beginPath();
  for (const reeds of [country.lakeland.reeds, country.shoreThings.reeds]) {
    for (const { x, z, h } of reeds) {
      if (x > country.bounds.maxX) continue;
      ctx.moveTo(x, z);
      ctx.lineTo(x - 0.6, z - h);
    }
  }
  ctx.lineWidth = 1.4;
  ctx.strokeStyle = '#537145a1';
  ctx.stroke();
}

// The turbine foundations are drawn with all the towers in cityMap. Put a
// narrow shadow down the eastern shoulder to convey the scale of this ridge.
export function windFarm(ctx: Ctx, layout: CityLayout, k: number): void {
  if (k < 0.41) return;
  ctx.beginPath();
  for (let i = layout.country.firstProp; i < layout.props.length; i++) {
    const p = layout.props[i]!;
    if (p.kind !== 'turbine' || p.x > layout.country.bounds.maxX) continue;
    const dx = 0.26, dz = 0.33;
    const hx = p.x + dx * TURBINE_HUB, hz = p.z + dz * TURBINE_HUB;
    ctx.moveTo(p.x - 1.5, p.z + 1.3);
    ctx.lineTo(hx - 0.7, hz + 0.7);
    ctx.lineTo(hx + 0.7, hz - 0.7);
    ctx.lineTo(p.x + 1.5, p.z - 1.3);
    ctx.moveTo(hx + 1.5, hz);
    ctx.arc(hx, hz, 1.5, 0, 2 * Math.PI);
    for (let j = 0; j < 3; j++) {
      const phase = p.z + j * Math.PI * 2 / 3;
      const u = Math.cos(phase), v = Math.sin(phase);
      const x = (u + dx * v) * TURBINE_ROTOR, z = dz * v * TURBINE_ROTOR;
      ctx.moveTo(hx, hz);
      ctx.lineTo(hx + 0.28 * x - v * 1.4, hz + 0.28 * z + u);
      ctx.lineTo(hx + x, hz + z);
      ctx.lineTo(hx + 0.28 * x + v * 1.4, hz + 0.28 * z - u);
    }
  }
  ctx.fillStyle = '#55462360';
  ctx.fill();
}
