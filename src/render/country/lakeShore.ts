// What grows and lies round Lake Collines: the reed beds (clumps of long arching leaves, dead ones among the green, with
// cattails' brown heads in some beds and feathery plumes in the others), sedge in the trodden grass above the mud, a few
// drift logs along the waterline and the landing by the dock where boats are pulled up. The reeds are drawn whole near the
// camera and as a few broad blades beyond (city/kitLod.ts), swaying on the wind: a vertex's uv.y is how far up its leaf it is.

import * as THREE from 'three';
import { Rng } from '../../core/rng';
import { IDENTITY } from '../../world/frame';
import { WATER_Y } from '../../world/constants';
import type { CountyLakeland, Reed } from '../../world/country/lakeland';
import { LodBatch } from '../city/kitLod';
import { scaleRgb, type GeoBuilder, type RGB } from '../geo';
import type { WindUniforms } from '../props';
import type { CountryView } from './index';
import { SHORE_REACH, shoreMap } from './land';
import type { V } from './parts';

const GREENS: readonly RGB[] = [[0.16, 0.2, 0.055], [0.2, 0.23, 0.07], [0.125, 0.17, 0.055], [0.26, 0.255, 0.095]];
const DEAD: readonly RGB[] = [[0.42, 0.33, 0.18], [0.36, 0.27, 0.15], [0.5, 0.41, 0.25]];
const mix = (a: RGB, b: RGB, k: number): RGB => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];

/** A leaf from its foot (x, y, z), `h` m long and `w` m wide at most, arching out along `a` by `out` of its height, in `n` pieces. */
export function leaf(g: GeoBuilder, x: number, y: number, z: number, h: number, w: number, a: number, out: number, n: number, c: RGB, tip: RGB): void {
  const [ox, oz] = [Math.cos(a), Math.sin(a)];
  const at = (t: number, side: number): V => {
    const o = out * h * t ** 2.3;
    const half = side * w * 0.5 * (t < 0.25 ? 0.7 + 1.2 * t : 1 - ((t - 0.25) / 0.75) ** 1.7);
    // Past its bend a long leaf hangs over.
    return [x + ox * o - oz * half, y + h * (t - 0.42 * out * t ** 3), z + oz * o + ox * half];
  };
  for (let i = 0; i < n; i++) {
    const [t0, t1] = [i / n, (i + 1) / n];
    const tone = mix(c, tip, ((t0 + t1) / 2) ** 2);
    if (i === n - 1) g.tri(...at(t0, -1), ...at(t0, 1), ...at(1, 0), [0, t0, 1, t0, 0.5, 1], tone);
    else g.quad(...at(t0, -1), ...at(t0, 1), ...at(t1, 1), ...at(t1, -1), [0, t0, 1, t0, 1, t1, 0, t1], tone);
  }
}

/** A tube between two points with a radius at each, open at its ends; `s0` and `s1`: how far up the plant they are. */
export function tube(g: GeoBuilder, a: V, b: V, ra: number, rb: number, n: number, c: RGB, s0: number, s1: number): void {
  for (let i = 0; i < n; i++) {
    const [p, q] = [(i / n) * Math.PI * 2, ((i + 1) / n) * Math.PI * 2];
    const on = (o: V, r: number, t: number): V => [o[0] + Math.cos(t) * r, o[1], o[2] + Math.sin(t) * r];
    g.quad(...on(a, ra, q), ...on(a, ra, p), ...on(b, rb, p), ...on(b, rb, q), [0, s0, 1, s0, 1, s1, 0, s1], scaleRgb(c, 0.85 + 0.3 * ((i * 7) % n) / n));
  }
}

/** The reed beds and the sedge above them. */
export function reedBatch(view: CountryView, land: CountyLakeland): LodBatch {
  const batch = new LodBatch();
  const rng = new Rng(8113);
  const { near } = batch;
  reedClumps(batch, land.reeds, rng);
  // Sedge: low tufts between the mud and the grass.
  const shore = shoreMap(view);
  for (let k = 0; k < 5200; k++) {
    const [i, j] = [rng.int(0, shore.w - 1), rng.int(0, shore.h - 1)];
    const off = (shore.data[j * shore.w + i]! / 255) * SHORE_REACH;
    const patch = Math.sin(i * 0.21) + Math.cos(j * 0.17 + i * 0.05);
    if (off < 2.5 || off > 13 || patch < off * 0.12 - 0.5) continue;
    const [x, z] = [shore.box.minX + i + rng.next(), shore.box.minZ + j + rng.next()];
    if (kept(land, x, z)) continue;
    batch.open(x, z);
    const y = view.world.groundHeight(x, z) - 0.06;
    const h = rng.range(0.28, 0.75);
    const c = rng.chance(0.55) ? rng.pick(DEAD) : rng.pick(GREENS);
    for (let q = 0; q < 9; q++) leaf(near, x + rng.range(-0.1, 0.1), y, z + rng.range(-0.1, 0.1), h * rng.range(0.6, 1), 0.016, q * 2.4, rng.range(0.25, 0.8), 2, scaleRgb(c, 0.7 * rng.range(0.8, 1.2)), c);
  }
  return batch;
}

/** Clumps of reeds, whole and as a few broad blades. */
export function reedClumps(batch: LodBatch, reeds: readonly Reed[], rng: Rng): void {
  const { near, far } = batch;
  for (const r of reeds) {
    batch.open(r.x, r.z);
    const y = r.y - 0.1;
    // A bed is of one kind, some 30 m across.
    const cattails = Math.sin(r.x * 0.045 + 1.3) * Math.cos(r.z * 0.05) > 0;
    const old = rng.next() ** 2;
    const n = r.blades * 2 + 3;
    for (let k = 0; k < n; k++) {
      const a = (k / n) * Math.PI * 2 * 1.618 * 3 + rng.range(-0.4, 0.4);
      const d = 0.34 * Math.sqrt(rng.next());
      const dead = rng.chance(0.14 + 0.3 * old);
      const c = scaleRgb(dead ? rng.pick(DEAD) : rng.pick(GREENS), rng.range(0.8, 1.15));
      const h = r.h * (dead ? rng.range(0.45, 0.8) : rng.range(0.6, 1));
      leaf(near, r.x + Math.cos(a) * d, y, r.z + Math.sin(a) * d, h, rng.range(0.022, 0.04), a, rng.range(0.1, 0.42) + (dead ? 0.35 : 0), 4, scaleRgb(c, 0.75), mix(c, DEAD[0]!, 0.35));
    }
    for (let k = 0; k < 4; k++) leaf(far, r.x + rng.range(-0.3, 0.3), y, r.z + rng.range(-0.3, 0.3), r.h * rng.range(0.75, 1), 0.09, k * 1.7, 0.18, 1, scaleRgb(GREENS[k]!, 0.95), DEAD[0]!);
    for (let k = 0, m = rng.int(0, 3); k < m; k++) {
      const [x, z] = [r.x + rng.range(-0.3, 0.3), r.z + rng.range(-0.3, 0.3)];
      const h = r.h * rng.range(0.92, 1.1);
      const [lx, lz] = [rng.range(-0.12, 0.12) * h, rng.range(-0.12, 0.12) * h];
      const up = (t: number): V => [x + lx * t * t, y + h * t, z + lz * t * t];
      tube(near, up(0), up(0.5), 0.008, 0.006, 3, [0.24, 0.24, 0.1], 0, 0.5);
      tube(near, up(0.5), up(1), 0.006, 0.003, 3, [0.32, 0.28, 0.14], 0.5, 1);
      if (cattails) {
        const [t0, t1] = [0.84, 0.84 + 0.17 / h];
        for (const g of [near, far]) {
          tube(g, up(t0), up(t1), 0.013, 0.014, g === near ? 6 : 3, [0.125, 0.06, 0.028], t0, t1);
          if (g === near) tube(g, up(t1), up(t1 + 0.004), 0.014, 0.003, 6, [0.17, 0.1, 0.05], t1, t1);
        }
      } else {
        // A plume: sprays off the stem's last third, thinning upwards, all blown the same way.
        const blown = 0.8 + rng.range(-0.5, 0.5);
        for (let j = 0; j < 9; j++) {
          const t = 0.72 + 0.03 * j;
          const [px, py, pz] = up(t);
          const c = scaleRgb([0.4, 0.31, 0.22], rng.range(0.8, 1.2));
          leaf(near, px, py, pz, 0.24 * (1.15 - 0.08 * j), 0.05, blown + (j % 2 ? 1.5 : -1.5) * (1 - j / 10), 0.75, 2, c, scaleRgb(c, 1.25));
        }
        leaf(far, ...up(0.74), h * 0.3, 0.09, blown, 0.5, 1, [0.4, 0.31, 0.22], [0.5, 0.4, 0.3]);
      }
    }
    batch.stand(IDENTITY);
  }
}

/** Whether something of the lake's own stands or people walk at (x, z). */
function kept(land: CountyLakeland, x: number, z: number): boolean {
  const near = (q: { x: number; z: number }, r: number) => Math.hypot(q.x - x, q.z - z) < r;
  const inside = (r: { minX: number; minZ: number; maxX: number; maxZ: number }, by: number) => x > r.minX - by && x < r.maxX + by && z > r.minZ - by && z < r.maxZ + by;
  return near(land.rowboat, 7) || land.tables.some((t) => near(t, 2)) || land.pads.some((r) => inside(r, 1)) || inside(land.dock.walk, 2.5) || inside(land.dock.head, 2) || land.cabins.some((c) => inside(c.rect, 3));
}

/** The reeds' material: soft leaves that take the light of the sky whichever way they are turned, swaying from the foot up. */
export function reedMaterial(wind: WindUniforms): THREE.MeshStandardMaterial {
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.75, side: THREE.DoubleSide });
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, wind);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uWindTime;\nuniform float uWindAmp;\nuniform vec2 uWindDir;')
      .replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\nobjectNormal = normalize( objectNormal * 0.55 + vec3( 0.0, 0.8, 0.0 ) );')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
{
  float ph = position.x * 0.71 + position.z * 0.53;
  float gust = sin( uWindTime * 1.9 + ph ) * 0.6 + sin( uWindTime * 3.3 + ph * 1.7 ) * 0.4;
  float amp = ( 0.35 + uWindAmp * 2.4 ) * uv.y * uv.y;
  transformed.xz += uWindDir * gust * amp * 0.12 + vec2( sin( ph ), cos( ph ) ) * amp * 0.03;
}`);
    shader.fragmentShader = shader.fragmentShader.replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nnormal = normalize( vNormal );');
  };
  mat.customProgramCacheKey = () => 'gta7-reeds';
  return mat;
}

/** Drift logs along the waterline, and the landing: the posts boats are tied to and boards laid over the mud. */
export function drawDrift(g: GeoBuilder, view: CountryView, land: CountyLakeland): number {
  const rng = new Rng(8120);
  const shore = shoreMap(view);
  const off = (x: number, z: number): number => {
    const [i, j] = [Math.floor(x - shore.box.minX), Math.floor(z - shore.box.minZ)];
    return i < 0 || j < 0 || i >= shore.w || j >= shore.h ? SHORE_REACH : (shore.data[j * shore.w + i]! / 255) * SHORE_REACH;
  };
  const placed: Array<{ x: number; z: number }> = [];
  // The first where the landing is seen from, the rest wherever the shore is clear.
  for (let k = 0; k < 9000 && placed.length < 11; k++) {
    const x = rng.range(shore.box.minX, shore.box.maxX);
    const z = rng.range(shore.box.minZ, shore.box.maxZ);
    const o = off(x, z);
    if (o < 0.6 || o > 2.6 || kept(land, x, z) || placed.some((p) => Math.hypot(p.x - x, p.z - z) < 26)) continue;
    placed.push({ x, z });
    const slope = Math.atan2(off(x, z + 3) - off(x, z - 3), off(x + 3, z) - off(x - 3, z));
    log(g, x, view.world.groundHeight(x, z), z, slope + Math.PI / 2 + rng.range(-0.5, 0.5), rng.range(2.6, 5.4), rng.range(0.13, 0.24), rng, view);
  }
  const b = land.rowboat;
  const ground = (x: number, z: number) => view.world.groundHeight(x, z);
  for (const [dx, dz, h] of [[-3.4, 2.6, 0.75], [-3.1, -2.9, 0.6], [2.7, 3.1, 0.7]] as const) {
    const [x, z] = [b.x + dx, b.z + dz];
    const y = ground(x, z);
    tube(g, [x, y - 0.3, z], [x + 0.03, y + h, z + 0.02], 0.085, 0.075, 8, [0.3, 0.26, 0.21], 0, 0);
    tube(g, [x + 0.03, y + h, z + 0.02], [x + 0.03, y + h + 0.01, z + 0.02], 0.075, 0, 8, [0.42, 0.37, 0.3], 0, 0);
    for (const q of [0.55, 0.62]) tube(g, [x, y + h * q, z], [x, y + h * q + 0.035, z], 0.105, 0.105, 8, [0.5, 0.44, 0.32], 0, 0);
  }
  for (let k = 0; k < 9; k++) {
    // Boards end to end over the soft ground, each its own way askew.
    const x = b.x - 3.2 + rng.range(-0.05, 0.05);
    const z = b.z - 2 + k * 0.34;
    const y = Math.max(ground(x - 0.8, z), ground(x + 0.8, z), WATER_Y - 0.1) + 0.03;
    const [t, w] = [rng.range(-0.05, 0.05), rng.range(0.11, 0.14)];
    const c = scaleRgb([0.34, 0.3, 0.25], rng.range(0.75, 1.2));
    const p = (s: number, o: number, up: number): V => [x + s * Math.cos(t) - o * Math.sin(t), y + up, z + s * Math.sin(t) + o * Math.cos(t)];
    const L = rng.range(0.85, 1.05);
    g.quad(...p(-L, w, 0.04), ...p(L, w, 0.04), ...p(L, -w, 0.04), ...p(-L, -w, 0.04), [0, 0, 1, 0, 1, 1, 0, 1], c);
    g.quad(...p(-L, w, -0.06), ...p(L, w, -0.06), ...p(L, w, 0.04), ...p(-L, w, 0.04), [0, 0, 1, 0, 1, 1, 0, 1], scaleRgb(c, 0.6));
    g.quad(...p(L, -w, -0.06), ...p(-L, -w, -0.06), ...p(-L, -w, 0.04), ...p(L, -w, 0.04), [0, 0, 1, 0, 1, 1, 0, 1], scaleRgb(c, 0.6));
  }
  return placed.length;
}

/** A log washed grey, `len` m long, bent a little, sunk a third in, with the stubs of its boughs and a torn end. */
function log(g: GeoBuilder, x: number, y: number, z: number, a: number, len: number, r: number, rng: Rng, view: CountryView): void {
  const [ux, uz] = [Math.cos(a), Math.sin(a)];
  const [n, m] = [10, 7];
  const bend = rng.range(-0.25, 0.25);
  const tones = Array.from({ length: n }, () => scaleRgb(rng.pick([[0.36, 0.32, 0.27], [0.28, 0.24, 0.2], [0.44, 0.4, 0.34]] as const), rng.range(0.8, 1.15)));
  const rough = Array.from({ length: (m + 1) * n }, () => rng.range(0.86, 1.12));
  const heart = (i: number): V => {
    const t = i / m - 0.5;
    const o = bend * (1 - 4 * t * t);
    const [px, pz] = [x + ux * t * len - uz * o, z + uz * t * len + ux * o];
    return [px, Math.max(view.world.groundHeight(px, pz), y - 0.25) + r * 0.35, pz];
  };
  const at = (i: number, k: number): V => {
    const [hx, hy, hz] = heart(i);
    const t = ((k % n) / n) * Math.PI * 2;
    const q = r * (1 - 0.35 * (i / m)) * rough[i * n + (k % n)]!;
    return [hx - uz * Math.cos(t) * q, hy + Math.sin(t) * q, hz + ux * Math.cos(t) * q];
  };
  for (let i = 0; i < m; i++) for (let k = 0; k < n; k++) g.quad(...at(i, k + 1), ...at(i, k), ...at(i + 1, k), ...at(i + 1, k + 1), [0, 0, 1, 0, 1, 1, 0, 1], scaleRgb(tones[k]!, 0.9 + 0.2 * ((i * 3) % 4) / 4));
  for (const [i, out] of [[0, -0.12], [m, 0.2]] as const) {
    const [hx, hy, hz] = heart(i);
    for (let k = 0; k < n; k++) {
      const [p, q] = i ? [at(i, k + 1), at(i, k)] : [at(i, k), at(i, k + 1)];
      g.tri(...p, ...q, hx + ux * out, hy, hz + uz * out, [0, 0, 1, 0, 0.5, 1], [0.5, 0.42, 0.31]);
    }
  }
  for (let k = 0; k < 4; k++) {
    const h = heart(1 + k * 1.5);
    const [s, t] = [k % 2 ? 1 : -1, rng.range(0.25, 0.6)];
    tube(g, h, [h[0] - uz * s * t * 0.7 + ux * t * 0.5, h[1] + t, h[2] + ux * s * t * 0.7 + uz * t * 0.5], r * 0.28, r * 0.1, 5, tones[k]!, 0, 0);
  }
}
