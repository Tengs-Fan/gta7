// The county's drawn coast, dressed (world/country/shoreThings.ts): the boulders and stones of its rocky headlands, in the
// pass's rock, and the reeds of its marsh and the river's mouth, the lake's own. Both are whole near the camera and a few
// facets or blades beyond (city/kitLod.ts). The scrub on its earth banks is the props' (PropsView).

import * as THREE from 'three';
import { smoothstep } from '../../core/math';
import { Rng } from '../../core/rng';
import { WATER_Y } from '../../world/constants';
import { OPAL_BASIN } from '../../world/country/crown';
import { IDENTITY } from '../../world/frame';
import { rectContains } from '../../world/layout';
import { PASS_ROCK_VARIANTS, type PassRock } from '../../world/country/hills';
import { boulder } from '../city/coast';
import { LodBatch } from '../city/kitLod';
import type { GeoBuilder, RGB } from '../geo';
import type { WindUniforms } from '../props';
import { ROCK, ROCK_DARK, rockMaterial } from './hills';
import type { CountryView } from './index';
import { reedClumps, reedMaterial } from './lakeShore';

/** A lump's triangles: nine numbers each. */
function lump(seed: number, detail: number): Float32Array {
  const g = boulder(seed, detail);
  const flat = g.index ? g.toNonIndexed() : g;
  return flat.attributes.position!.array as Float32Array;
}

function lay(g: GeoBuilder, shape: Float32Array, r: PassRock, c: RGB): void {
  const [cos, sin] = [Math.cos(r.yaw) * r.size, Math.sin(r.yaw) * r.size];
  // Some lie flat, some stand.
  const tall = 1.05 + 0.55 * ((r.tint * 7) % 1);
  const at = (k: number): [number, number, number] => {
    const [x, y, z] = [shape[k]!, shape[k + 1]!, shape[k + 2]!];
    return [r.x + x * cos + z * sin, r.y + (y * tall - 0.2) * r.size, r.z - x * sin + z * cos];
  };
  for (let k = 0; k < shape.length; k += 9) g.tri(...at(k), ...at(k + 3), ...at(k + 6), [0, 0, 1, 0, 0, 1], c);
}

export function buildShoreThings(view: CountryView, wind: WindUniforms): void {
  const { rocks, stones, reeds } = view.world.layout.country.shoreThings;
  if (!rocks.length) return;
  const shapes = [2, 1, 0].map((detail) => Array.from({ length: PASS_ROCK_VARIANTS }, (_, v) => lump(41 + v, detail)));
  const [pale, dark, tone] = [new THREE.Color(ROCK), new THREE.Color(ROCK_DARK), new THREE.Color()];
  const batch = new LodBatch('no-uv');
  for (const r of [...rocks, ...stones]) {
    const big = r.size >= 0.9;
    batch.open(r.x, r.z);
    tone.copy(pale).lerp(dark, r.tint);
    // Wet, broken granite at the foot of the Crown cliffs.
    if (r.y < WATER_Y + 4 && rectContains(OPAL_BASIN, r.x, r.z)) {
      const wet = 1 - smoothstep(0, 4, r.y - WATER_Y);
      tone.r *= 1 - 0.65 * wet;
      tone.g *= 1 - 0.5 * wet;
      tone.b *= 1 - 0.33 * wet;
    }
    const c: RGB = [tone.r, tone.g, tone.b];
    lay(batch.near, shapes[big ? 0 : 1]![r.variant]!, r, c);
    if (big) lay(batch.far, shapes[2]![r.variant]!, r, c);
    // Rock vertices are already in world space. Pack completed headlands as we go.
    batch.stand(IDENTITY);
  }
  view.addLod(batch, rockMaterial(view), 'shore-rocks', true);
  const beds = new LodBatch();
  reedClumps(beds, reeds, new Rng(8117));
  view.addLod(beds, reedMaterial(wind), 'shore-reeds');
}
