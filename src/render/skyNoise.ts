// The sky's noise: one tileable RGBA tile the sky shader reads for its clouds, its hills and the stars' band. Each
// channel is a whole fractal already (several octaves baked in), so a cloud costs one texture read where an fbm cost
// one per octave. Built in arithmetic from hashes of the lattice (no canvas, no Math.random), so every client, tier
// and Node test has the same texels.

import * as THREE from 'three';

/** Texels across the tile. */
export const SKY_NOISE_SIZE = 256;

/** A hash of an integer lattice point and a seed, 0..1. */
function hash(x: number, y: number, seed: number): number {
  let h = (Math.imul(x | 0, 0x27d4eb2d) ^ Math.imul(y | 0, 0x165667b1) ^ Math.imul(seed | 0, 0x9e3779b1)) | 0;
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

const wrap = (i: number, n: number): number => ((i % n) + n) % n;
const fade = (t: number): number => t * t * t * (t * (t * 6 - 15) + 10);

/** Gradient noise at (u, v) lattice units, tiling every `n` cells: about -0.7..0.7. */
function perlin(u: number, v: number, n: number, seed: number): number {
  const ix = Math.floor(u);
  const iy = Math.floor(v);
  const fx = u - ix;
  const fy = v - iy;
  const g = (cx: number, cy: number, dx: number, dy: number): number => {
    const a = hash(wrap(cx, n), wrap(cy, n), seed) * Math.PI * 2;
    return Math.cos(a) * dx + Math.sin(a) * dy;
  };
  const a = g(ix, iy, fx, fy);
  const b = g(ix + 1, iy, fx - 1, fy);
  const c = g(ix, iy + 1, fx, fy - 1);
  const d = g(ix + 1, iy + 1, fx - 1, fy - 1);
  const sx = fade(fx);
  const sy = fade(fy);
  return a + (b - a) * sx + (c - a + (a - b + d - c) * sx) * sy;
}

/** Distance (cells) from (u, v) to the nearest of one jittered point per cell, tiling every `n` cells: 0..about 1. */
function worley(u: number, v: number, n: number, seed: number): number {
  const ix = Math.floor(u);
  const iy = Math.floor(v);
  let best = 9;
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      const cx = ix + dx;
      const cy = iy + dy;
      const px = cx + hash(wrap(cx, n), wrap(cy, n), seed);
      const py = cy + hash(wrap(cx, n), wrap(cy, n), seed + 101);
      best = Math.min(best, (px - u) ** 2 + (py - v) ** 2);
    }
  }
  return Math.sqrt(best);
}

/** Sum of `octaves` of gradient noise from `cells` cells across the tile, each twice as fine and half as strong: -1..1 about. */
function perlinFbm(x: number, y: number, cells: number, octaves: number, seed: number): number {
  let s = 0;
  let a = 1;
  let n = 0;
  for (let o = 0; o < octaves; o++) {
    const c = cells << o;
    s += a * perlin(x * c, y * c, c, seed + o * 7);
    n += a;
    a *= 0.5;
  }
  return s / n / 0.7;
}

/** Billows: one minus the Worley distance, summed over `octaves` from `cells` cells across, 0..1 about. */
function billowFbm(x: number, y: number, cells: number, octaves: number, seed: number, gain = 0.45): number {
  let s = 0;
  let a = 1;
  let n = 0;
  for (let o = 0; o < octaves; o++) {
    const c = cells << o;
    s += a * (1 - Math.min(1, worley(x * c, y * c, c, seed + o * 13)));
    n += a;
    a *= gain;
  }
  return s / n;
}

/** Stretches a channel over 0..255 by its own extremes, so every channel uses the whole byte. */
function normalise(v: Float32Array): Uint8Array {
  let lo = Infinity;
  let hi = -Infinity;
  for (const x of v) {
    lo = Math.min(lo, x);
    hi = Math.max(hi, x);
  }
  const out = new Uint8Array(v.length);
  for (let i = 0; i < v.length; i++) out[i] = Math.round(((v[i]! - lo) / (hi - lo)) * 255);
  return out;
}

/**
 * The four channels (each SKY_NOISE_SIZE square, row-major, 0..255):
 * - `base`, the cumulus: billows of three sizes (four, eight and sixteen across the tile) carved by gradient noise
 *   three to twenty-four across, so puffs of every size gather in fields and leave clear lanes between;
 * - `fbm`, plain gradient noise four to thirty-two across (an overcast deck's lighter and darker patches, the hills, the
 *   stars' band);
 * - `detail`, small billows eight to thirty-two across, which eat into a cloud's edge;
 * - `fibre`, ridged gradient noise (one minus its magnitude), the thread of cirrus once stretched along the wind.
 */
export function skyNoiseChannels(): { base: Uint8Array; fbm: Uint8Array; detail: Uint8Array; fibre: Uint8Array } {
  const S = SKY_NOISE_SIZE;
  const base = new Float32Array(S * S);
  const fbm = new Float32Array(S * S);
  const detail = new Float32Array(S * S);
  const fibre = new Float32Array(S * S);
  for (let j = 0; j < S; j++) {
    for (let i = 0; i < S; i++) {
      const x = (i + 0.5) / S;
      const y = (j + 0.5) / S;
      const k = j * S + i;
      const p = perlinFbm(x, y, 3, 4, 11);
      const w = billowFbm(x, y, 4, 3, 23, 0.5);
      // Billows where the broad noise allows them: the noise lifts or sinks the billows' field.
      base[k] = w + 0.55 * p;
      fbm[k] = perlinFbm(x, y, 4, 4, 37);
      detail[k] = billowFbm(x, y, 8, 3, 41, 0.5);
      let r = 0;
      let a = 1;
      let n = 0;
      for (let o = 0; o < 4; o++) {
        const c = 4 << o;
        r += a * (1 - Math.abs(perlin(x * c, y * c, c, 53 + o * 5)) / 0.7);
        n += a;
        a *= 0.55;
      }
      fibre[k] = (r / n) ** 3;
    }
  }
  return { base: normalise(base), fbm: normalise(fbm), detail: normalise(detail), fibre: normalise(fibre) };
}

let channels: ReturnType<typeof skyNoiseChannels> | null = null;
let quantiles: Float64Array | null = null;

/** The channels, built once per page (about 0.1 s). */
export function skyNoise(): ReturnType<typeof skyNoiseChannels> {
  return (channels ??= skyNoiseChannels());
}

/**
 * How far the broad noise (`fbm`, read on a tile of its own that shares no period with the cumulus's) lifts or sinks the
 * cumulus field. It makes some fields full and leaves others bare, and because the two tiles never line up again within
 * sight, the same cloud does not come back at the next tile.
 */
export const FIELD_SWAY = 0.55;

/**
 * The field value (`base` + FIELD_SWAY x (`fbm` - 0.5)) that a share `cover` of the sky exceeds: the clouds' threshold
 * for a cover, read off the two channels' own histograms (their reads are independent, so the sum's is their
 * convolution). The shader's clouds cover that share of the sky.
 */
export function fieldThreshold(cover: number): number {
  const N = 512;
  const LO = -FIELD_SWAY / 2;
  const HI = 1 + FIELD_SWAY / 2;
  if (!quantiles) {
    const { base, fbm } = skyNoise();
    const hb = new Float64Array(256);
    const hf = new Float64Array(256);
    for (const v of base) hb[v]!++;
    for (const v of fbm) hf[v]!++;
    const pdf = new Float64Array(N);
    for (let a = 0; a < 256; a++) {
      for (let b = 0; b < 256; b++) {
        const v = a / 255 + FIELD_SWAY * (b / 255 - 0.5);
        const i = Math.min(N - 1, Math.floor(((v - LO) / (HI - LO)) * N));
        pdf[i]! += (hb[a]! * hf[b]!) / (base.length * fbm.length);
      }
    }
    // quantiles[i]: the share above the bin's lower edge.
    quantiles = new Float64Array(N + 1);
    for (let i = N - 1; i >= 0; i--) quantiles[i] = quantiles[i + 1]! + pdf[i]!;
  }
  const c = Math.min(Math.max(cover, 0), 1);
  let i = 0;
  while (i < N && quantiles[i + 1]! > c) i++;
  const hi = quantiles[i]!;
  const lo = quantiles[Math.min(i + 1, N)]!;
  return LO + ((i + (hi > lo ? (hi - c) / (hi - lo) : 0)) / N) * (HI - LO);
}

/** Texels along each edge of the billows' cube. */
export const BILLOW_SIZE = 64;
let billows: Uint8Array | null = null;

/**
 * A cube of billows (tileable, BILLOW_SIZE each way): one minus the distance to the nearest of one jittered point per
 * cell, in three octaves of 4, 8 and 16 cells across. Read in three dimensions it lays the round heads of a cumulus over
 * its flat plan. The points are drawn once per octave, so the cube takes about 0.1 s where hashing them per texel took 2.
 */
export function billowCube(): Uint8Array {
  if (billows) return billows;
  const S = BILLOW_SIZE;
  const sum = new Float32Array(S * S * S);
  const octaves = [
    { cells: 4, gain: 1 },
    { cells: 8, gain: 0.5 },
    { cells: 16, gain: 0.25 },
  ];
  for (const { cells: n, gain } of octaves) {
    const pts = new Float32Array(n * n * n * 3);
    for (let i = 0; i < n * n * n; i++) for (let c = 0; c < 3; c++) pts[i * 3 + c] = hash(i, c, 71 + n);
    // Per axis and texel: the three cells whose points may be nearest, and the texel's place in its own cell.
    const near = new Int32Array(S * 3);
    const frac = new Float32Array(S);
    for (let i = 0; i < S; i++) {
      const u = ((i + 0.5) / S) * n;
      const cell = Math.floor(u);
      frac[i] = u - cell;
      for (let d = 0; d < 3; d++) near[i * 3 + d] = wrap(cell + d - 1, n);
    }
    for (let z = 0; z < S; z++) {
      for (let y = 0; y < S; y++) {
        for (let x = 0; x < S; x++) {
          let best = 9;
          for (let dz = 0; dz < 3; dz++) {
            for (let dy = 0; dy < 3; dy++) {
              const row = (near[z * 3 + dz]! * n + near[y * 3 + dy]!) * n;
              for (let dx = 0; dx < 3; dx++) {
                const k = (row + near[x * 3 + dx]!) * 3;
                const ax = dx - 1 + pts[k]! - frac[x]!;
                const ay = dy - 1 + pts[k + 1]! - frac[y]!;
                const az = dz - 1 + pts[k + 2]! - frac[z]!;
                const r = ax * ax + ay * ay + az * az;
                if (r < best) best = r;
              }
            }
          }
          const at = (z * S + y) * S + x;
          sum[at] = sum[at]! + gain * (1 - Math.min(1, Math.sqrt(best)));
        }
      }
    }
  }
  return (billows = normalise(sum));
}

/** The billows' cube as a repeating, mipmapped one-channel texture. */
export function billowTexture(): THREE.Data3DTexture {
  const S = BILLOW_SIZE;
  const t = new THREE.Data3DTexture(billowCube(), S, S, S);
  t.format = THREE.RedFormat;
  t.type = THREE.UnsignedByteType;
  t.wrapS = THREE.RepeatWrapping;
  t.wrapT = THREE.RepeatWrapping;
  t.wrapR = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.unpackAlignment = 1;
  t.colorSpace = THREE.NoColorSpace;
  t.name = 'sky-billows';
  t.needsUpdate = true;
  return t;
}

/** The tile as a repeating, mipmapped RGBA texture (base, fbm, detail, fibre). */
export function skyNoiseTexture(): THREE.DataTexture {
  const { base, fbm, detail, fibre } = skyNoise();
  const S = SKY_NOISE_SIZE;
  const data = new Uint8Array(S * S * 4);
  for (let k = 0; k < S * S; k++) {
    data[k * 4] = base[k]!;
    data[k * 4 + 1] = fbm[k]!;
    data[k * 4 + 2] = detail[k]!;
    data[k * 4 + 3] = fibre[k]!;
  }
  const t = new THREE.DataTexture(data, S, S, THREE.RGBAFormat, THREE.UnsignedByteType);
  t.wrapS = THREE.RepeatWrapping;
  t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.colorSpace = THREE.NoColorSpace;
  t.name = 'sky-noise';
  t.needsUpdate = true;
  return t;
}
