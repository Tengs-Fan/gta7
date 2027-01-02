// What of a vehicle stops a round or a look (with sim.streetCrime.gunfights): a car is its body up to the waist for its whole
// length and a cabin over the middle of it, so that one can fire across a bonnet or a boot, and has to aim at the head of
// someone who leans on it. Vans, buses, bikes and boats stay the plain box they were.

import { rayObb3, type OBB } from '../core/collision';
import type { Vehicle } from './entities';
import { vehicleObb } from './vehiclePhysics';

/** How high a car's bonnet and boot are, as a share of its height. */
const WAIST = 0.66;
/** The cabin: half its length as a share of half the car's, and how far behind the middle it sits. */
const CABIN = 0.52;
const CABIN_BACK = 0.1;
/** Vehicles taller than this (m) are vans and lorries: as tall in front as in the middle. */
const SALOON = 1.7;
/** A hand's breadth under the sill is open to the road. */
const SILL = 0.15;

const obb: OBB = { x: 0, z: 0, hw: 0, hl: 0, h: 0 };

export function hasBonnet(v: Vehicle): boolean {
  return v.spec.class === 'car' && v.spec.height < SALOON && v.spec.length > 3.5;
}

/** How high (m over its wheels) a car hides whoever is behind its bonnet or boot. */
export function waistOf(v: Vehicle): number {
  return hasBonnet(v) ? v.spec.height * WAIST : v.spec.height;
}

/** Where a ray enters a vehicle (in direction units), or -1. `pad` widens it by so much (m). */
export function rayVehicle(v: Vehicle, ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, maxT: number, pad = 0): number {
  vehicleObb(v, obb);
  obb.hw += pad;
  obb.hl += pad;
  const y0 = v.pos.y + SILL;
  if (!hasBonnet(v)) return rayObb3(ox, oy, oz, dx, dy, dz, obb, y0, v.pos.y + v.spec.height + pad, maxT);
  const t = rayObb3(ox, oy, oz, dx, dy, dz, obb, y0, v.pos.y + v.spec.height * WAIST + pad, maxT);
  const back = CABIN_BACK * v.halfL;
  obb.x -= Math.sin(obb.h) * back;
  obb.z -= Math.cos(obb.h) * back;
  obb.hl = CABIN * v.halfL + pad;
  const u = rayObb3(ox, oy, oz, dx, dy, dz, obb, y0, v.pos.y + v.spec.height + pad, maxT);
  return t < 0 ? u : u < 0 ? t : Math.min(t, u);
}
