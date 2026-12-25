// Washing on the yards' lines (courts.ts): sheets, towels and shirts, pegged at their corners, in soft folds; the wind that
// moves the trees swings them. They are part of the buildings' trim, so they add no draw.

import * as THREE from 'three';
import type { Rng } from '../../core/rng';
import { scaleRgb, type GeoBuilder, type RGB } from '../geo';
import type { WindUniforms } from '../props';

/** A shirt pegged by its hem: how wide it is (1: its hem) so far down (0..1): body, sleeves, shoulders. */
const SHIRT: ReadonlyArray<readonly [down: number, wide: number]> = [[0, 1], [0.3, 0.97], [0.58, 0.95], [0.62, 1.62], [0.86, 1.5], [0.94, 0.9], [1, 0.42]];

/** One piece from x0 on, w wide and h long, under the line (its height at x is `line`) at z. */
export function hangCloth(g: GeoBuilder, kind: 'sheet' | 'towel' | 'shirt', x0: number, w: number, h: number, line: (x: number) => number, z: number, rng: Rng, tone: RGB): void {
  const sheet = kind === 'sheet';
  const n = sheet ? 14 : 6;
  const rows = kind === 'shirt' ? SHIRT : ([0, 0.25, 0.6, 1] as const).map((v) => [v, 1 - 0.05 * v] as const);
  // A peg at each end, a sheet's third in its middle; between them the edge sags, and the folds run down from there.
  const spans = sheet ? 2 : 1;
  const [phase, lean, folds] = [rng.range(0, 6.28), rng.range(-0.06, 0.06), sheet ? 3.5 : 1.5];
  const mid = x0 + w / 2;
  g.seed = -(line(mid));
  g.cloth(rows.map(([v, wide]) => Array.from({ length: n + 1 }, (_, i) => {
    const u = i / n;
    const x = x0 + w * u;
    const sag = Math.abs(Math.sin(Math.PI * u * spans)) * (sheet ? 0.07 : 0.035);
    const fold = Math.sin(2 * Math.PI * folds * u + phase) * 0.7 + Math.sin(2 * Math.PI * folds * 2.3 * u + phase * 1.7) * 0.3;
    return [mid + (x - mid) * wide, line(x) - sag * (1 - 0.6 * v) - h * v, z + lean * v + fold * (sheet ? 0.055 : 0.03) * (0.2 + 0.8 * v)] as const;
  })), scaleRgb(tone, rng.range(0.9, 1)));
  g.seed = 0;
}

/** What swings: a vertex with a negative seed hangs from that height and gives way to the wind the more the lower it is. */
const SWING = /* glsl */ `#include <begin_vertex>
if (aSeed < 0.0) {
  float hang = clamp(-aSeed - position.y, 0.0, 2.0);
  float ph = dot(position.xz, vec2(1.7, 1.3));
  float swing = 2.0 + 1.5 * sin(uWindTime * 1.3 + ph * 0.25) + 0.7 * sin(uWindTime * 4.3 - ph * 2.0 + hang * 2.5);
  transformed.xz += uWindDir * uWindAmp * swing * hang;
}`;

/** The trim's material, or its shadows', with washing in it. The wind is read when the program is built, for it is set after the city. */
export function swingWashing<T extends THREE.Material>(mat: T, view: { readonly wind: WindUniforms }, seeded = false): T {
  const prev = mat.onBeforeCompile.bind(mat);
  const prevKey = mat.customProgramCacheKey.bind(mat);
  mat.onBeforeCompile = (shader, renderer) => {
    prev(shader, renderer);
    Object.assign(shader.uniforms, view.wind);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n${seeded ? '' : 'attribute float aSeed;\n'}uniform float uWindTime;\nuniform float uWindAmp;\nuniform vec2 uWindDir;`)
      .replace('#include <begin_vertex>', SWING);
  };
  mat.customProgramCacheKey = () => `${prevKey()}|gta7-washing`;
  return mat;
}
