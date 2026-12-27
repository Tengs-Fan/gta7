// Shared survey for the breakaway highway hardware. The layout owns prop IDs only.
// Each world's collision grid owns its own break state, as with streetcar poles.
import { CROSSWALK_W } from '../constants';
import { addProp, rectContains, type CityLayout } from '../layout';
import type { StaticWorld } from '../staticWorld';
import { onCountyLand, PASS_Z, plotAt } from './index';
import { MAST } from './passWatch';
import { BOARD, wayfinding } from './wayfinding';
import { crownRoadside } from './crownSafety';
import { FIRE_ROAD } from './hills';
import { kestrelRoadside } from './kestrelSafety';
import { SIGN_SIZES, signPosts, type Roadside } from './mountainSafety';

export const POST_GAP = 25;
const POST_OUT = 1.4;
export const POST_H = 1.05;

/** A reflector post: its foot, and the road's direction there (its reflectors face both ways along it). */
export interface ReflectorPost {
  prop?: number;
  x: number;
  y: number;
  z: number;
  dx: number;
  dz: number;
}

/** Where the posts stand: both edges of every county road, on the county's land, clear of junctions, the turn-off, the drives and the town. */
export function reflectorPosts(world: StaticWorld): ReflectorPost[] {
  const roads = world.roads;
  const country = world.layout.country;
  const signs = world.layout.plan.name === 'lakefront' ? wayfinding(country.roads) : [];
  const clearance = BOARD.width / 2 + 0.6;
  const junctions = roads.nodes.slice(roads.gridNodeCount).filter((n) => !roads.isBend(n));
  // The fire road's turn-off, and where it crosses the Pass Road.
  const fire = [FIRE_ROAD[0]!, [FIRE_ROAD[1]![0], PASS_Z]] as const;
  const drives = [country.places.driveIn.drive, country.places.track.drive, ...country.valley.drives];
  const out: ReflectorPost[] = [];
  for (const { road } of roads.outerRoads) {
    let next = POST_GAP / 2;
    let s = 0;
    for (let k = 2; k < road.pts.length; k += 2) {
      const ax = road.pts[k - 2]!;
      const az = road.pts[k - 1]!;
      const bx = road.pts[k]!;
      const bz = road.pts[k + 1]!;
      const len = Math.hypot(bx - ax, bz - az);
      const dx = (bx - ax) / len;
      const dz = (bz - az) / len;
      for (; next <= s + len; next += POST_GAP) {
        const t = next - s;
        for (const side of [-1, 1]) {
          const o = road.width / 2 + POST_OUT;
          const x = ax + dx * t - dz * o * side;
          const z = az + dz * t + dx * o * side;
          if (!onCountyLand(country, x, z) || x >= world.bounds.landMinX || plotAt(country, x, z)?.kind === 'town') continue;
          if (junctions.some((n) => Math.hypot(n.x - x, n.z - z) < n.halfX + CROSSWALK_W + 6)) continue;
          if (fire.some(([fx, fz]) => Math.hypot(fx - x, fz - z) < 12)) continue;
          // Gravel Gulch's drive stops short of the kerb, so its mouth is the 2 m before it.
          // Keep the flexible posts clear of the rigid overhead guide boards.
          if (signs.some(({frame}) => Math.abs(frame.x - x) < clearance && Math.abs(frame.z - z) < clearance)) continue;
          // The maintenance van pulls up under the mast from the east.
          // Keep the entry taper and its walking approach on the north shoulder open.
          if (az === PASS_Z && bz === PASS_Z && z < PASS_Z && x > MAST.x - 12 && x < MAST.x + 50) continue;
          if (drives.some((d) => rectContains(d, x, z, 2))) continue;
          out.push({ x, y: world.groundHeight(x, z), z, dx, dz });
        }
      }
      s += len;
    }
  }
  return out;
}

export interface RoadPosts {
  kestrel: Roadside;
  crown: Roadside;
  county: ReflectorPost[];
  firstPost: number;
  end: number;
}

const surveys = new WeakMap<CityLayout, RoadPosts>();

/** Append after the streetcar so existing prop numbers, including network IDs, stay unchanged. */
export function roadPosts(world: StaticWorld): RoadPosts {
  const { layout } = world;
  const existing = surveys.get(layout);
  if (existing) return existing;
  const kestrel = kestrelRoadside(), crown = crownRoadside(), county = reflectorPosts(world);
  for (const road of [kestrel, crown]) for (const sign of road.signs) {
    if (signPosts(sign.face).length !== 1) continue;
    const { height, bottom, width } = SIGN_SIZES[sign.face];
    const { x, z, rot } = sign.frame;
    sign.prop = layout.props.length;
    const p = addProp(layout, 'roadSign', x, z, rot, 1, sign.y);
    p.h = bottom + height;
    p.w = width;
  }
  const firstPost = layout.props.length;
  for (const p of [...kestrel.delineators, ...crown.delineators, ...county]) {
    p.prop = layout.props.length;
    const heading = 'heading' in p ? p.heading : Math.atan2(p.dx, p.dz);
    addProp(layout, 'delineator', p.x, p.z, heading, 1, p.y).h = POST_H;
  }
  const result = { kestrel, crown, county, firstPost, end: layout.props.length };
  surveys.set(layout, result);
  return result;
}
