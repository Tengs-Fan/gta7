// Southbank's raised walks and reclaimed waterfront. Keep the streets and every crossing
// continuous with the survey, including the level crossings through Rivet Yard.
import * as THREE from 'three';
import { Rng } from '../../core/rng';
import { CURB_H, SEABED_Y, WATER_Y } from '../../world/constants';
import { PASS_ROCK_VARIANTS, type PassRock } from '../../world/country/hills';
import {
  WEST_BANK, WEST_KERBS, WEST_EDGE, WEST_JUNCTIONS, WEST_PARKING, WEST_RIM, westRoadDistance,
} from '../../world/country/westCity';
import { BEACH_NORTH, BEACH_SOUTH } from '../../world/country/alderBeach';
import { YARD_LINE } from '../../world/country/inletRoads';
import { reversed } from '../../world/outline';
import { SOUTH_LOOKOUTS } from '../../world/country/westSeawall';
import { localX, localZ } from '../../world/frame';
import { prism } from '../city/rooftops';
import { GeoBuilder, type RGB } from '../geo';
import { boulders, rockMaterial } from './hills';
import type { CountryView } from './index';
import { boxC, face, type V } from './parts';
import { buildAlderBeach } from './alderBeach';
import { buildWestSeawall } from './westSeawall';

const TILE = { kind: 'world', scale: 4 } as const;
const IRON: RGB = [0.048, 0.066, 0.071];
const HONEY: RGB = [0.88, 0.43, 0.061];
const BARNACLES: RGB = [0.1, 0.132, 0.104];
const STONE: RGB = [0.365, 0.341, 0.295];

function slab(g: GeoBuilder, outline: ArrayLike<number>, y: number): void {
  const points = (p: ArrayLike<number>) => Array.from({ length: p.length / 2 }, (_, i) => new THREE.Vector2(p[2 * i], p[2 * i + 1]));
  const all = points(outline);
  // Clockwise from above. Earcut emits the opposite winding in the x,z plane.
  for (const ids of THREE.ShapeUtils.triangulateShape(all, [])) {
    const a = all[ids[0]!]!, b = all[ids[2]!]!, c = all[ids[1]!]!;
    g.tri(a.x, y, a.y, b.x, y, b.y, c.x, y, c.y, [a.x / 4, -a.y / 4, b.x / 4, -b.y / 4, c.x / 4, -c.y / 4]);
  }
}

function wall(g: GeoBuilder, p: ArrayLike<number>, y: number, inside = false, closed = true): void {
  let s = 0;
  for (let i = 0; i < p.length - (closed ? 0 : 2); i += 2) {
    const k = inside ? i : p.length - 2 - i;
    const j = (k + (inside ? 2 : -2) + p.length) % p.length;
    g.wall(p[k]!, p[k + 1]!, p[j]!, p[j + 1]!, y, CURB_H, TILE, undefined, s);
    s += Math.hypot(p[k]! - p[j]!, p[k + 1]! - p[j + 1]!);
  }
}

export function westSurfaces(): { base: THREE.BufferGeometry; pavement: THREE.BufferGeometry } {
  const base = new GeoBuilder(), walk = new GeoBuilder();
  slab(base, WEST_EDGE, 0);
  wall(base, WEST_EDGE, SEABED_Y, false, false);
  // One strip round the perimeter from the east shore to the western
  // end of the yard. There is no kerb across either through street.
  slab(walk, [...WEST_EDGE, ...reversed(WEST_RIM)], CURB_H);
  wall(walk, WEST_RIM, 0, true, false);
  for (const kerb of WEST_KERBS) {
    slab(walk, kerb, CURB_H);
    wall(walk, kerb, 0, false, kerb[1] !== YARD_LINE.z);
  }
  return { base: base.build(), pavement: walk.build() };
}

// Draw into the roads' existing white paint layer to share its wear, wet sheen and culling.
export function southbankPaint(g: GeoBuilder): void {
  for (const [x, z] of WEST_JUNCTIONS) for (const side of [-1, 1]) {
    const east = westRoadDistance(x + side * 7.5, z) < 0.1;
    const south = westRoadDistance(x, z + side * 7.5) < 0.1;
    const a = side < 0 ? -8.55 : 5.65;
    for (let j = -4.43; j < 4.4; j += 1.08) {
      if (east) g.flat(x + a, z + j, x + a + 2.9, z + j + 0.56, 0.024, TILE);
      if (south) g.flat(x + j, z + a, x + j + 0.56, z + a + 2.9, 0.024, TILE);
    }
  }
  for (const { x, z, heading } of WEST_PARKING) {
    const edge = z + Math.sign(heading) * 1.38;
    const y = CURB_H + 0.008;
    g.flat(x - 3.6, edge - 0.05, x + 3.6, edge + 0.05, y, TILE);
    for (const end of [x - 3.52, x + 3.52]) g.flat(end - 0.045, z - 1.31, end + 0.045, z + 1.31, y, TILE);
  }
}

/** Dark intertidal band, pale coping, paired yellow moorings over rubber fenders on the
 * working faces. Break the wall with angular riprap where it turns back to open water. */
function wharf(g: GeoBuilder): PassRock[] {
  const rng = new Rng(5493), rocks: PassRock[] = [];
  let next = 0;
  const p = WEST_EDGE;
  for (let i = 2; i < p.length; i += 2) {
    const x = p[i - 2]!, z = p[i - 1]!, ux = p[i]! - x, uz = p[i + 1]! - z;
    const length = Math.hypot(ux, uz), dx = ux / length, dz = uz / length;
    if (x < -3710 && z <= BEACH_SOUTH && z + uz >= BEACH_NORTH) continue;
    const bank = WEST_BANK[i / 2 - 1] === 'rock';
    const q = (s: number, d: number, y: number): V => [x + dx * s + dz * d, y, z + dz * s - dx * d];
    const water = WATER_Y + rng.range(0.25, 0.37);
    const out: V = [dz, 0, -dx];
    face(g, q(0, 0.018, WATER_Y - 0.7), q(length, 0.018, WATER_Y - 0.7), q(length, 0.018, water), q(0, 0.018, water), out, BARNACLES);
    if (!bank) {
      face(g, q(0, 0.055, -0.08), q(length, 0.055, -0.08), q(length, 0.055, 0.17), q(0, 0.055, 0.17), out, STONE);
      face(g, q(0, 0.055, 0.17), q(length, 0.055, 0.17), q(length, -0.48, 0.17), q(0, -0.48, 0.17), [0, 1, 0], STONE);
    }
    for (; next < length; next += bank ? rng.range(2.1, 4.1) : 16) {
      const [a, , b] = q(next, bank ? 0.76 : 0.12, 0);
      if (bank) {
        rocks.push({ x: a, z: b, y: -0.47, size: rng.range(1.51, 2.6), variant: rng.int(0, PASS_ROCK_VARIANTS - 1),
          yaw: rng.range(0, Math.PI * 2), tint: rng.next() });
        continue;
      }
      boxC(g, a - 0.24, WATER_Y - 0.62, b - 0.24, a + 0.24, 0.03, b + 0.24, IRON);
      if (SOUTH_LOOKOUTS.some(({ f, half }) => Math.abs(localX(f, a, b)) < half + 1 && Math.abs(localZ(f, a, b)) < 1)) continue;
      const [mx, , mz] = q(next, -0.71, 0);
      boxC(g, mx - 0.32, CURB_H, mz - 0.32, mx + 0.32, 0.24, mz + 0.32, IRON);
      for (const t of [-0.157, 0.157]) {
        const ax = mx + dx * t, az = mz + dz * t;
        prism(g, ax, az, 0.096, 0.096, 0.24, 0.48, 6, IRON, false);
        prism(g, ax, az, 0.138, 0.138, 0.48, 0.57, 6, HONEY);
      }
    }
    next -= length;
  }
  return rocks;
}

export function buildWestCity(view: CountryView): void {
  const { base, pavement } = westSurfaces();
  view.add(base, view.city.wet.patch(view.city.surface('concrete')), { name: 'southbank-base', split: false });
  view.add(pavement, view.city.wet.patch(view.city.surface('sidewalk')), { name: 'southbank-pavements', split: false });
  const trim = new GeoBuilder(true);
  const rocks = wharf(trim);
  view.add(trim.build(), view.city.wet.patch(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.81 })), { name: 'southbank-wharves' });
  view.add(boulders(rocks, 1), rockMaterial(view), { name: 'southbank-riprap' });
  buildWestSeawall(view);
  buildAlderBeach(view);
}
