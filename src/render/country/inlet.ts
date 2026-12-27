// The reclaimed ground, seawalls and public walks at the industrial end of Cedar Harbour.
import * as THREE from 'three';
import { Rng } from '../../core/rng';
import { CURB_H, SEABED_Y, WATER_Y } from '../../world/constants';
import { PASS_ROCK_VARIANTS, type PassRock } from '../../world/country/hills';
import {
  INLET_BANK, INLET_BOX, INLET_EDGE, INLET_JUNCTIONS, INLET_LAND, INLET_PROMENADE, INLET_SHORES,
  INLET_SLIPS, inletKerbs, inletLawn, SILOS, TIDEGLASS,
} from '../../world/country/inlet';
import { YARD_LINE } from '../../world/country/inletRoads';
import { reversed } from '../../world/outline';
import { prism } from '../city/rooftops';
import { GeoBuilder, type RGB } from '../geo';
import { boulders, rockMaterial } from './hills';
import type { CountryView } from './index';
import { boxC, face, type V } from './parts';
import { buildTideglass } from './tideglass';
import { lightPark, lightPlaza } from './tideglassLight';
import { buildKilnYard } from './kilnYard';
import { buildWorkshops } from './workshops';
import { buildMuralSilos } from './muralSilos';

const PAVING = { kind: 'world', scale: 4 } as const;
const UP = [0, 1, 0] as const;
const IRON: RGB = [0.07, 0.09, 0.086];
const GOLD: RGB = [0.83, 0.39, 0.059];
const SHELL: RGB = [0.76, 0.69, 0.55];
const FOAM: RGB = [0.34, 0.58, 0.54];
const SEA: RGB = [0.06, 0.18, 0.2];

// Earcut returns CCW in x,z. Seen from above in the game, that's the back face.
function pave(g: GeoBuilder, outline: ArrayLike<number>, y: number): void {
  const v = Array.from({ length: outline.length / 2 }, (_, i) => new THREE.Vector2(outline[i * 2], outline[2 * i + 1]));
  for (const ids of THREE.ShapeUtils.triangulateShape(v, [])) {
    const a = v[ids[0]!]!, b = v[ids[2]!]!, c = v[ids[1]!]!;
    g.tri(a.x, y, a.y, b.x, y, b.y, c.x, y, c.y, [a.x / 4, -a.y / 4, b.x / 4, -b.y / 4, c.x / 4, -c.y / 4]);
  }
}

function wall(g: GeoBuilder, points: ArrayLike<number>, low: number): void {
  let s = 0;
  for (let i = 2; i < points.length; i += 2) {
    const x = points[i - 2]!, z = points[i - 1]!, bx = points[i]!, bz = points[i + 1]!;
    g.wall(x, z, bx, bz, low, CURB_H, PAVING, undefined, s);
    s += Math.hypot(bx - x, bz - z);
  }
}

/** Low slab under the roads. One raised waterfront either side of Fir Street and three raised city blocks. */
export function inletSurfaces(): { base: THREE.BufferGeometry; pavement: THREE.BufferGeometry } {
  const base = new GeoBuilder();
  pave(base, INLET_LAND, 0);
  for (const shore of INLET_SHORES) wall(base, shore, SEABED_Y);
  const sidewalk = new GeoBuilder();
  const { outer, blocks } = inletKerbs(5);
  // Splitting at the four through kerbs keeps both roads open across
  // the join. The middle strip continues between the two yard streets.
  const a = outer.indexOf(YARD_LINE.z) + 1, b = outer.lastIndexOf(YARD_LINE.z) - 1;
  const west = [-3313, 256, ...outer.slice(0, a)], east = [...outer.slice(b), -3303, 256];
  const middle = outer.slice(a, b);
  pave(sidewalk, [...INLET_SHORES[0]!, ...reversed(west), -3658, 256], CURB_H);
  pave(sidewalk, [...INLET_SHORES[1]!, -3268, 256, ...reversed(east)], CURB_H);
  pave(sidewalk, middle, CURB_H);
  for (const rim of [west, middle, east]) wall(sidewalk, reversed(rim), 0);
  for (const p of blocks) {
    pave(sidewalk, p, CURB_H);
    wall(sidewalk, [...p, p[0]!, p[1]!], 0);
  }
  return { base: base.build(), pavement: sidewalk.build() };
}

function mooring(g: GeoBuilder, x: number, z: number): void {
  prism(g, x, z, 0.23, 0.2, CURB_H, CURB_H + 0.08, 8, IRON);
  prism(g, x, z, 0.12, 0.12, CURB_H + 0.08, CURB_H + 0.34, 8, IRON, false);
  prism(g, x, z, 0.17, 0.2, CURB_H + 0.34, CURB_H + 0.43, 8, GOLD);
}

// A tide clock set in the pavement. Large and small bronze marks spaced in hours
// surround three inlaid bands that swell as they pass the western entrance.
function tideClock(g: GeoBuilder): void {
  const { x, z } = TIDEGLASS;
  const tile = (a: number, b: number, r: number, outer: number, c: RGB, wave = 0) => {
    const at = (t: number, d: number): V => {
      const radius = d + wave * (Math.sin(4 * t) + 0.58 * Math.cos(7 * t));
      return [x + radius * Math.cos(t), CURB_H + 0.013, z + radius * Math.sin(t)];
    };
    face(g, at(a, r), at(a, outer), at(b, outer), at(b, r), UP, c);
  };
  const step = Math.PI / 120;
  for (let j = 0; j < 240; j++) {
    const a = j * step, b = (j + 1) * step;
    tile(a, b, 25.1, 25.95, SEA);
    tile(a, b, 28, 28.2, GOLD);
    tile(a, b, 30, 30.9, FOAM, 1.05);
    tile(a, b, 31.3, 31.8, SEA, 1.25);
    tile(a, b, 32.2, 32.4, FOAM, 1.45);
    tile(a, b, 38.45, 39.2, SEA);
    tile(a, b, 40.1, 40.27, GOLD);
    if (j % 4 === 0) tile(a - 0.003, a + 0.003, j % 20 === 0 ? 35.3 : 37.7, 38.43, j % 20 ? SEA : GOLD);
  }
}

function banks(g: GeoBuilder): PassRock[] {
  const rng = new Rng(31128);
  const rocks: PassRock[] = [];
  const p = INLET_EDGE;
  let along = 0, next = 0;
  for (let i = 2; i < p.length; i += 2) {
    const x = p[i - 2]!, z = p[i - 1]!, bx = p[i]!, bz = p[i + 1]!;
    if (z === YARD_LINE.z && bz === YARD_LINE.z) continue;
    const len = Math.hypot(bx - x, bz - z);
    const dx = (bx - x) / len, dz = (bz - z) / len;
    const cliff = INLET_BANK[i / 2 - 1] === 'rock';
    for (; next < along + len; next += cliff ? rng.range(2.1, 4.4) : 13) {
      const xx = x + (next - along) * dx, zz = z + (next - along) * dz;
      if (cliff) {
        rocks.push({ x: xx - dz * 0.68, z: zz + dx * 0.68, y: -0.42, size: rng.range(1.32, 2.35),
          variant: rng.int(0, PASS_ROCK_VARIANTS - 1), yaw: rng.range(0, Math.PI * 2), tint: rng.next() });
      } else {
        if (INLET_SLIPS.some(s => xx >= s.minX - 0.5 && xx <= s.maxX + 0.5 && zz >= s.minZ && zz <= s.maxZ)) continue;
        boxC(g, xx - 0.18, WATER_Y - 0.8, zz - 0.18, xx + 0.18, CURB_H, zz + 0.18, IRON);
        mooring(g, xx + dz * 0.66, zz - dx * 0.66);
      }
    }
    along += len;
  }
  for (const s of INLET_SLIPS) for (const x of [s.minX + 0.36, s.maxX - 0.36]) {
    for (const z of [s.minZ + 0.45, s.minZ + 8]) mooring(g, x, z);
  }
  return rocks;
}

export function buildInlet(view: CountryView): void {
  const { base, pavement } = inletSurfaces();
  view.add(base, view.city.wet.patch(view.city.surface('concrete')), { name: 'inlet-base', split: false });
  view.add(pavement, lightPlaza(view.city.wet.patch(view.city.surface('sidewalk'))), { name: 'inlet-pavements', split: false });

  const lawn = new GeoBuilder();
  const { minX, minZ, maxX, maxZ } = INLET_BOX;
  lawn.heightGridWhere(minX, minZ, maxX, maxZ, 4, () => CURB_H + 0.012, inletLawn, 5);
  view.add(lawn.build(), lightPark(view), { name: 'inlet-park' });

  const planks = new GeoBuilder();
  const board = INLET_PROMENADE;
  planks.flat(board.minX, board.minZ, board.maxX, board.maxZ, CURB_H + 0.009, { kind: 'world', scale: 3 });
  view.add(planks.build(), view.city.wet.patch(view.city.surface('wood')), { name: 'inlet-boardwalk', split: false });

  const trim = new GeoBuilder(true);
  for (const { x, z, north } of INLET_JUNCTIONS) {
    for (let j = -4.6; j < 4.6; j++) {
      for (const offset of [-8.5, 5.5]) trim.flat(x + offset, z + j, x + offset + 3, z + j + 0.49, 0.03, PAVING, SHELL);
      const a = north ? -8.5 : 5.5;
      trim.flat(x + j, z + a, x + j + 0.49, z + a + 3, 0.03, PAVING, SHELL);
      if (z > 490) trim.flat(x + j, z + 5.5, x + j + 0.49, z + 8.5, 0.03, PAVING, SHELL);
    }
  }
  const rocks = banks(trim);
  tideClock(trim);
  buildKilnYard(view, trim);
  buildTideglass(view, TIDEGLASS.x, TIDEGLASS.z, CURB_H);
  buildWorkshops(view);
  buildMuralSilos(view, SILOS.x, SILOS.z, CURB_H);
  const paint = view.city.wet.patch(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.77, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
  view.add(trim.build(), lightPlaza(paint), { name: 'inlet-trim' });
  view.add(boulders(rocks, 1), rockMaterial(view), { name: 'inlet-rocks' });
}
