// The reclaimed ground, seawalls and public walks at the industrial end of Cedar Harbour.
import * as THREE from 'three';
import { Rng } from '../../core/rng';
import { CURB_H, SEABED_Y, WATER_Y } from '../../world/constants';
import { PASS_ROCK_VARIANTS, type PassRock } from '../../world/country/hills';
import {
  INLET_BANK, INLET_BOX, INLET_EDGE, INLET_JUNCTIONS, INLET_LAND, INLET_PROMENADE, INLET_SHORES,
  INLET_KERBS, INLET_SLIPS, WORKBOAT_PIER, WORKBOATS, inletRoadDistance, inletLawn, SILOS, TIDEGLASS,
} from '../../world/country/inlet';
import { YARD_LINE } from '../../world/country/inletRoads';
import { slab, wall } from './quaySlabs';
import { tube } from '../city/parks';
import { prism } from '../city/rooftops';
import { GeoBuilder, type RGB } from '../geo';
import { boulders, rockMaterial } from './hills';
import type { CountryView } from './index';
import { boxC, face, tri, type V } from './parts';
import { buildTideglass } from './tideglass';
import { lightPark, lightPlaza } from './tideglassLight';
import { buildCreekSpans } from './creekBridges';
import { creekSigns } from './creekSigns';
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

/** Level paving under both bridges and the raised kerbs of the mill and Expo blocks. */
export function inletSurfaces(): { base: THREE.BufferGeometry; pavement: THREE.BufferGeometry } {
  const base = new GeoBuilder();
  slab(base, INLET_LAND, 0);
  for (const shore of INLET_SHORES) wall(base, shore, SEABED_Y, true, false);
  const sidewalk = new GeoBuilder();
  for (const p of INLET_KERBS.paving) slab(sidewalk, p, CURB_H);
  for (const kerb of INLET_KERBS.walls) wall(sidewalk, kerb, 0, false, false);
  return { base: base.build(), pavement: sidewalk.build() };
}

function mooring(g: GeoBuilder, x: number, z: number): void {
  prism(g, x, z, 0.23, 0.2, CURB_H, CURB_H + 0.08, 8, IRON);
  prism(g, x, z, 0.12, 0.12, CURB_H + 0.08, CURB_H + 0.34, 8, IRON, false);
  prism(g, x, z, 0.17, 0.2, CURB_H + 0.34, CURB_H + 0.43, 8, GOLD);
}

// The cruisers at the service pontoon have their masts stepped on the
// cabin roofs. Bow and stern lines run out to the same cleats as the chart.
function rigging(g: GeoBuilder): void {
  const pole: RGB = [0.63, 0.72, 0.73];
  for (const [i, { x, z }] of WORKBOATS.entries()) {
    const d = i === 0 ? 1 : -1, mast = z + 0.74, top = i === 0 ? 9.42 : 7.61;
    tube(g, [x, 1.34, mast], [x, top, mast], 0.105, 0.054, 7, pole);
    tube(g, [x, top - 0.08, mast], [x, 0.72, z - 5.25], 0.028, 0.026, 4, IRON);
    tube(g, [x, top - 0.15, mast], [x, 0.32, z + 4.35], 0.028, 0.026, 4, IRON);
    for (const side of [-1, 1]) {
      tube(g, [x + 0.91 * side, 0.33, z + 2.1], [x, top * 0.73, mast], 0.029, 0.029, 4, IRON);
      tube(g, [x + 0.92 * d, 0.12, z + side * 4.14], [x + 3.36 * d, 0.47, side > 0 ? 290 : 280], 0.047, 0.047, 5, GOLD);
      tri(g, [x, top - 1.02, mast], [x, top - 0.12, mast], [x + 0.83, top - 0.64, mast + 1.59],
        [side, 0, 0], i ? FOAM : [0.84, 0.13, 0.047]);
    }
    boxC(g, x - 1.03, top * 0.64, mast - 0.064, x + 1.03, top * 0.64 + 0.08, mast + 0.064, pole, true);
    for (const a of [-2.5, 0, 2.3]) prism(g, x + d * 1.38, z + a, 0.175, 0.172, -0.71, 0.08, 7, SHELL);
  }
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
  const docks = [...INLET_SLIPS, WORKBOAT_PIER];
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
        if (docks.some(s => xx >= s.minX - 0.5 && xx <= s.maxX + 0.5 && zz >= s.minZ && zz <= s.maxZ)) continue;
        boxC(g, xx - 0.18, WATER_Y - 0.8, zz - 0.18, xx + 0.18, CURB_H, zz + 0.18, IRON);
        mooring(g, xx + dz * 0.66, zz - dx * 0.66);
      }
    }
    along += len;
  }
  for (const s of docks) for (const x of [s.minX + 0.36, s.maxX - 0.36]) {
    const ends = s === WORKBOAT_PIER ? [s.maxZ - 0.45, s.maxZ - 8, s.maxZ - 18] : [s.minZ + 0.45, s.minZ + 8];
    for (const z of ends) mooring(g, x, z);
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
  for (const board of INLET_PROMENADE) {
    planks.flat(board.minX, board.minZ, board.maxX, board.maxZ, CURB_H + 0.009, { kind: 'world', scale: 3 });
  }
  view.add(planks.build(), view.city.wet.patch(view.city.surface('wood')), { name: 'inlet-boardwalk', split: false });

  const trim = new GeoBuilder(true);
  for (const { x, z } of INLET_JUNCTIONS) for (const side of [-1, 1]) {
    const a = side < 0 ? -8.5 : 5.5;
    const east = inletRoadDistance(x + side * 7.5, z) < 0.1;
    const south = inletRoadDistance(x, z + side * 7.5) < 0.1;
    for (let j = -4.6; j < 4.6; j++) {
      if (east) trim.flat(x + a, z + j, x + a + 3, z + j + 0.49, 0.03, PAVING, SHELL);
      if (south) trim.flat(x + j, z + a, x + j + 0.49, z + a + 3, 0.03, PAVING, SHELL);
    }
  }
  const rocks = banks(trim);
  tideClock(trim);
  rigging(trim);
  const art = creekSigns(view);
  buildCreekSpans(view, art);
  buildKilnYard(view, trim, art);
  art.finish();
  buildTideglass(view, TIDEGLASS.x, TIDEGLASS.z, CURB_H);
  buildWorkshops(view);
  buildMuralSilos(view, SILOS.x, SILOS.z, CURB_H);
  const paint = view.city.wet.patch(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.77, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
  view.add(trim.build(), lightPlaza(paint), { name: 'inlet-trim' });
  view.add(boulders(rocks, 1), rockMaterial(view), { name: 'inlet-rocks' });
}
