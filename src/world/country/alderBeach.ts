// Alder Beach follows the outside of Southbank's seawall. The inner edge uses
// the pavement's vertices. Swimmers, the boat draft, sand and chart all read
// the same cross sections out to the drop-off in the Beacon Run channel.
import { lerp, smoothstep } from '../../core/math';
import { Rng } from '../../core/rng';
import type { StaticGrid } from '../colliders';
import { CURB_H, SEABED_Y, WATER_Y } from '../constants';
import { frameAt, worldX, worldZ } from '../frame';
import { addProp, mkRect, type CityLayout } from '../layout';
import { SEAWALL_WALK } from './westSeawall';
import { WEST_EDGE } from './westCoast';

export const BEACH_NAME = 'Alder Beach';
const edge: { x: number; z: number }[] = [];
for (let i = WEST_EDGE.length - 2; i >= 0; i -= 2) {
  const x = WEST_EDGE[i]!, z = WEST_EDGE[i + 1]!;
  if (x < -3710 && z > 756 && z < 1042) edge.push({ x, z });
}
export const BEACH_NORTH = edge[0]!.z;
export const BEACH_SOUTH = edge.at(-1)!.z;

export const BEACH_SECTIONS = edge.map(({ x, z }) => {
  const end = smoothstep(0, 30, Math.min(z - BEACH_NORTH, BEACH_SOUTH - z));
  const bay = Math.exp(-(((z - 923) / 44) ** 2));
  const width = end * (12.6 + 13.6 * bay + 1.5 * Math.sin(z * 0.082) + 0.83 * Math.sin(z * 0.21));
  return { x, z, tide: x - width };
});
export const ALDER_TIDE = Float64Array.from(BEACH_SECTIONS.flatMap(s => [s.tide, s.z]));

export function beachSection(z: number) {
  let lo = 0, hi = BEACH_SECTIONS.length - 1;
  while (hi > lo + 1) {
    const mid = (lo + hi) >> 1;
    if (BEACH_SECTIONS[mid]!.z < z) lo = mid;
    else hi = mid;
  }
  const a = BEACH_SECTIONS[lo]!, b = BEACH_SECTIONS[hi]!;
  const t = (z - a.z) / (b.z - a.z);
  return { x: lerp(a.x, b.x, t), tide: lerp(a.tide, b.tide, t) };
}

export function sandLevel(distance: number, width: number): number {
  if (distance <= 0) return CURB_H;
  if (distance < width) {
    const t = distance / width;
    return lerp(CURB_H, WATER_Y, t * (0.66 + 0.34 * t));
  }
  const depth = distance - width;
  return Math.max(SEABED_Y, WATER_Y - 0.17 * depth - 0.52 * Math.max(depth - 5, 0));
}

export function alderGround(x: number, z: number): number {
  const s = beachSection(z);
  return sandLevel(s.x - x, s.x - s.tide);
}

// The rescue stands and slatted beach access mats leave a straight run from
// the seawall to the water. Each stand looks west across the anchorage.
export const ALDER_STANDS = [817, 963].map((z, i) => {
  const x = beachSection(z).x - 3.2;
  return { x, z, y: alderGround(x, z), number: 4 + i };
});
export const BEACH_SIGNS = [{ x: -3724.5, z: 844 }, { x: -3711.9, z: 995 }];
export const BEACH_MATS = [790, 850, 908, 997, 1016];

export function onAlderSand(x: number, z: number): boolean {
  if (x > -3710 || z < BEACH_NORTH || z > BEACH_SOUTH) return false;
  const s = beachSection(z);
  return x < s.x && x >= s.tide;
}

/** Follow the firm strip between the driftwood and the wash. Each mat
 * leads to a real vertex on the seaward side of the walking path. */
export function layBeachWalks(layout: CityLayout): void {
  const row = (z: number) => {
    const s = beachSection(z);
    return { x: lerp(s.x, s.tide, 0.79), z };
  };
  const links = layout.country.walks;
  let p = row(BEACH_MATS[0]!);
  for (const mat of BEACH_MATS) {
    while (p.z < mat) {
      const q = row(Math.min(p.z + 4, mat));
      links.push({ ax: p.x, az: p.z, bx: q.x, bz: q.z, spawn: true });
      p = q;
    }
    let best = Infinity, index = 0;
    const x = beachSection(mat).x;
    for (let i = 0; i < SEAWALL_WALK.length; i += 2) {
      const d = (x - SEAWALL_WALK[i]!) ** 2 + (mat - SEAWALL_WALK[i + 1]!) ** 2;
      if (d < best) { best = d; index = i; }
    }
    links.push({ ax: SEAWALL_WALK[index]!, az: SEAWALL_WALK[index + 1]!, bx: p.x, bz: p.z, spawn: true });
  }
}

function beachLogs() {
  const rng = new Rng(909);
  const logs = [];
  for (const row of [0.24, 0.56]) {
    for (let z = 785 + rng.range(-2, 6); z < 1021; z += rng.range(7.1, 12.3)) {
      if (ALDER_STANDS.some(s => Math.abs(s.z - z) < 6) || BEACH_MATS.some(v => Math.abs(v - z) < 5)) continue;
      const section = beachSection(z);
      const offset = row + rng.range(-0.045, 0.045);
      const x = lerp(section.x, section.tide, offset);
      const direction = (beachSection(z + 2).x - beachSection(z - 2).x) / 4;
      const f = frameAt(0, 0, x, z, Math.atan(direction) + rng.range(-0.18, 0.18));
      const half = rng.range(1.52, 2.92), r = row > 0.5 ? rng.range(0.25, 0.282) : rng.range(0.17, 0.325);
      const ends = [-half, half].map(d => alderGround(worldX(f, 0, d), worldZ(f, 0, d)) + r * 0.72);
      logs.push({ f, half, r, seat: row > 0.5, a: ends[0]!, b: ends[1]! });
    }
  }
  return logs;
}
export const ALDER_LOGS = beachLogs();

export function addAlderColliders(grid: StaticGrid): void {
  for (const { x, z } of BEACH_SIGNS) grid.addBox(x - 0.12, z - 1.45, x + 0.12, z + 1.45, CURB_H, 2.04, 'wall');
  for (const { x, z, y } of ALDER_STANDS) grid.addBox(x - 1.01, z - 1.09, x + 1.94, z + 1.09, y - 0.32, y + 3.89, 'wall');
  for (const { f, half, r, a, b } of ALDER_LOGS) {
    grid.addPlanBox(f, mkRect(-r, -half, r, half), Math.min(a, b) - r, Math.max(a, b) + r, 'bench');
  }
}

export function addAlderProps(layout: CityLayout): void {
  for (const [x, z, angle, size] of [
    [-3718.8, 825.5, 3.6, 0.81], [-3719.2, 830.2, 1.4, 0.91], [-3722.4, 837, 4.75, 0.84],
    [-3712.9, 1001.3, 3.9, 0.77], [-3714.9, 1006.7, 2.22, 0.85], [-3711.7, 1012.6, 5.6, 0.82],
  ] as const) addProp(layout, 'palm', x, z, angle, size, CURB_H);
  for (const [x, z] of [[-3725, 823], [-3725, 829], [-3709.6, 956], [-3722, 1005], [-3720, 1011]] as const) {
    addProp(layout, 'bench', x, z, -Math.PI / 2, 1, CURB_H);
  }
  for (const [x, z] of [[-3727, 813], [-3731, 841], [-3715, 886], [-3707.4, 916], [-3709.1, 949], [-3726, 975], [-3728, 1006], [-3717, 1026]] as const) {
    addProp(layout, 'lamp', x, z, -Math.PI / 2, 1, CURB_H);
  }
}
